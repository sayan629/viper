import type { SourceLocation } from '../parser/ast.js';
import type { Evaluation } from './calls.js';
import type { Environment } from './environment.js';
import { ViperRuntimeError } from './errors.js';
import type { Resources } from './resources.js';
import {
  isTruthy,
  ListValue,
  NIL,
  numberValue,
  runtimeType,
  stringValue,
  type RuntimeValue,
} from './values.js';

const names = [
  'print',
  'len',
  'type',
  'str',
  'number',
  'push',
  'pop',
  'range',
  'map',
  'filter',
  'reduce',
] as const;

export function installBuiltins(
  environment: Environment,
  location: SourceLocation,
): void {
  for (const name of names) {
    environment.declare(
      name,
      { type: 'function', value: { kind: 'native', name } },
      false,
      location,
    );
  }
}

function typeError(message: string, location: SourceLocation): never {
  throw new ViperRuntimeError('TypeError', message, location);
}

function format(
  value: RuntimeValue,
  resources: Resources,
  location: SourceLocation,
  limit: number,
): string {
  const chunks: string[] = [];
  const path = new Set<RuntimeValue>();
  let size = 0;
  const append = (text: string) => {
    if (text.length > limit - size)
      resources.fail('Formatted value size limit exceeded', location);
    size += text.length;
    chunks.push(text);
  };
  const visit = (item: RuntimeValue, depth: number): void => {
    resources.budget.tick(location);
    switch (item.type) {
      case 'nil':
        append('nil');
        return;
      case 'boolean':
      case 'number':
        append(String(item.value));
        return;
      case 'string':
        append(depth === 0 ? item.value : JSON.stringify(item.value));
        return;
      case 'function':
        append('<fn ' + (item.value.name ?? 'anonymous') + '>');
        return;
      case 'list':
      case 'map': {
        if (path.has(item)) {
          append('<cycle>');
          return;
        }
        if (depth >= resources.nesting)
          resources.fail('Collection nesting limit exceeded', location);
        path.add(item);
        if (item.type === 'list') {
          append('[');
          item.snapshot().forEach((child, index) => {
            if (index > 0) append(', ');
            visit(child, depth + 1);
          });
          append(']');
        } else {
          append('{');
          item.entries().forEach(([key, child], index) => {
            if (index > 0) append(', ');
            append(
              /^[a-zA-Z_][a-zA-Z_0-9]*$/.test(key) ? key : JSON.stringify(key),
            );
            append(': ');
            visit(child, depth + 1);
          });
          append('}');
        }
        path.delete(item);
      }
    }
  };
  visit(value, 0);
  return chunks.join('');
}

export function* invokeNative(
  name: string,
  args: readonly RuntimeValue[],
  location: SourceLocation,
  resources: Resources,
): Evaluation<RuntimeValue> {
  const arity = (min: number, max = min) => {
    if (args.length < min || args.length > max) {
      typeError(
        name +
          ' expects ' +
          (min === max ? String(min) : min + ' to ' + max) +
          ' arguments, got ' +
          args.length,
        location,
      );
    }
  };
  const list = (value: RuntimeValue | undefined): ListValue => {
    if (value?.type !== 'list')
      return typeError(name + ' requires a list', location);
    return value;
  };
  const number = (value: RuntimeValue | undefined): number => {
    if (value?.type !== 'number' || !Number.isFinite(value.value))
      return typeError(name + ' requires finite numbers', location);
    return value.value;
  };
  switch (name) {
    case 'print': {
      const remaining = resources.remainingOutput;
      let line = '';
      for (const [index, value] of args.entries()) {
        const separator = index === 0 ? '' : ' ';
        if (line.length + separator.length + 1 > remaining)
          resources.fail('Output size limit exceeded', location);
        line +=
          separator +
          format(
            value,
            resources,
            location,
            remaining - line.length - separator.length - 1,
          );
      }
      resources.write(line + '\n', location);
      return NIL;
    }
    case 'len': {
      arity(1);
      const value = args[0]!;
      if (value.type === 'list') return numberValue(value.length);
      if (value.type === 'map') return numberValue(value.size);
      if (value.type === 'string') return numberValue(value.value.length);
      return typeError('len requires a list, map or string', location);
    }
    case 'type':
      arity(1);
      return stringValue(runtimeType(args[0]!));
    case 'str':
      arity(1);
      return stringValue(
        format(args[0]!, resources, location, resources.stringLimit),
      );
    case 'number': {
      arity(1);
      const value = args[0]!;
      if (value.type === 'number') return value;
      if (value.type === 'string') {
        const text = value.value.trim();
        if (
          /^[+-]?(?:(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|Infinity)$/.test(
            text,
          )
        )
          return numberValue(Number(text));
      }
      return typeError('number requires a number or numeric string', location);
    }
    case 'push': {
      arity(2);
      const items = list(args[0]);
      resources.checkSize(items.length + 1, location);
      items.push(args[1]!);
      try {
        resources.validateCollection(items, location);
      } catch (error) {
        items.pop();
        throw error;
      }
      return NIL;
    }
    case 'pop': {
      arity(1);
      const items = list(args[0]);
      const result = items.pop();
      resources.refresh(items);
      return result;
    }
    case 'range': {
      arity(1, 3);
      const start = args.length === 1 ? 0 : number(args[0]);
      const stop = number(args.length === 1 ? args[0] : args[1]);
      const step = args.length === 3 ? number(args[2]) : 1;
      if (step === 0)
        throw new ViperRuntimeError(
          'RuntimeError',
          'range step cannot be zero',
          location,
        );
      const count = Math.max(0, Math.ceil((stop - start) / step));
      if (!Number.isFinite(count) || count > resources.range)
        resources.fail('Range size limit exceeded', location);
      resources.checkSize(count, location);
      const items: RuntimeValue[] = [];
      for (let i = 0; i < count; i++) {
        resources.budget.tick(location);
        items.push(numberValue(start + i * step));
      }
      const result = new ListValue(items);
      resources.validateCollection(result, location);
      return result;
    }
    case 'map':
    case 'filter':
    case 'reduce': {
      arity(name === 'reduce' ? 3 : 2);
      const items = list(args[0]).snapshot();
      const callback = args[1]!;
      if (callback.type !== 'function')
        return typeError(name + ' requires a callable', location);
      const result: RuntimeValue[] = [];
      let accumulator = args[2] ?? NIL;
      for (const item of items) {
        resources.budget.tick(location);
        const next = yield {
          callee: callback,
          arguments: name === 'reduce' ? [accumulator, item] : [item],
          location,
        };
        if (name === 'reduce') accumulator = next;
        else if (name === 'map') result.push(next);
        else if (isTruthy(next)) result.push(item);
      }
      if (name === 'reduce') return accumulator;
      const collection = new ListValue(result);
      resources.validateCollection(collection, location);
      return collection;
    }
    default:
      throw new ViperRuntimeError(
        'RuntimeError',
        'Unknown native function',
        location,
      );
  }
}
