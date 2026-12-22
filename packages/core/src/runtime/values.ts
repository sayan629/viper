import type { Environment } from './environment.js';
import type { BlockStatement, LiteralExpression } from '../parser/ast.js';

export type NumberValue = { readonly type: 'number'; readonly value: number };
export type StringValue = { readonly type: 'string'; readonly value: string };
export type BooleanValue = {
  readonly type: 'boolean';
  readonly value: boolean;
};
export type NilValue = { readonly type: 'nil'; readonly value: null };
export type FunctionValue = {
  readonly type: 'function';
  readonly value: ViperFunction | NativeFunction;
};
export interface ViperFunction {
  readonly kind: 'viper';
  readonly name: string | null;
  readonly parameters: readonly string[];
  readonly body: BlockStatement;
  readonly closure: Environment;
}
export interface NativeFunction {
  readonly kind: 'native';
  readonly name: string;
}
export type RuntimeValue =
  | NumberValue
  | StringValue
  | BooleanValue
  | NilValue
  | FunctionValue
  | ListValue
  | MapValue;

/** Collections keep their storage private. Iteration returns snapshots. */
export class ListValue {
  readonly type = 'list';
  readonly #items: RuntimeValue[];
  constructor(items: readonly RuntimeValue[]) {
    this.#items = [...items];
  }
  get length(): number {
    return this.#items.length;
  }
  get(index: number): RuntimeValue {
    return this.#items[index]!;
  }
  set(index: number, value: RuntimeValue): void {
    this.#items[index] = value;
  }
  push(value: RuntimeValue): void {
    this.#items.push(value);
  }
  pop(): RuntimeValue {
    return this.#items.pop() ?? NIL;
  }
  snapshot(): RuntimeValue[] {
    return [...this.#items];
  }
}
export class MapValue {
  readonly type = 'map';
  readonly #items: Map<string, RuntimeValue>;
  constructor(entries: readonly (readonly [string, RuntimeValue])[]) {
    this.#items = new Map(entries);
  }
  get size(): number {
    return this.#items.size;
  }
  has(key: string): boolean {
    return this.#items.has(key);
  }
  get(key: string): RuntimeValue {
    return this.#items.get(key) ?? NIL;
  }
  set(key: string, value: RuntimeValue): void {
    this.#items.set(key, value);
  }
  delete(key: string): void {
    this.#items.delete(key);
  }
  entries(): [string, RuntimeValue][] {
    return [...this.#items];
  }
}

export function functionValue(
  name: string | null,
  parameters: readonly string[],
  body: BlockStatement,
  closure: Environment,
): FunctionValue {
  return {
    type: 'function',
    value: { kind: 'viper', name, parameters, body, closure },
  };
}
export type RuntimeType = RuntimeValue['type'];

export const NIL: NilValue = Object.freeze({ type: 'nil', value: null });
export const TRUE: BooleanValue = Object.freeze({
  type: 'boolean',
  value: true,
});
export const FALSE: BooleanValue = Object.freeze({
  type: 'boolean',
  value: false,
});

export function numberValue(value: number): NumberValue {
  return { type: 'number', value };
}

export function stringValue(value: string): StringValue {
  return { type: 'string', value };
}

export function booleanValue(value: boolean): BooleanValue {
  return value ? TRUE : FALSE;
}

export function literalValue(value: LiteralExpression['value']): RuntimeValue {
  if (value === null) return NIL;
  if (typeof value === 'number') return numberValue(value);
  if (typeof value === 'string') return stringValue(value);
  return booleanValue(value);
}

export function runtimeType(value: RuntimeValue): RuntimeType {
  return value.type;
}

export function isTruthy(value: RuntimeValue): boolean {
  return value.type !== 'nil' && !(value.type === 'boolean' && !value.value);
}

export function valuesEqual(left: RuntimeValue, right: RuntimeValue): boolean {
  if (left.type === 'list' || left.type === 'map') return left === right;
  if (right.type === 'list' || right.type === 'map') return false;
  return left.type === right.type && left.value === right.value;
}
