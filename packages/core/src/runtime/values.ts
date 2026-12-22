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
  readonly value: {
    readonly name: string | null;
    readonly parameters: readonly string[];
    readonly body: BlockStatement;
    readonly closure: Environment;
  };
};
export type RuntimeValue =
  NumberValue | StringValue | BooleanValue | NilValue | FunctionValue;

export function functionValue(
  name: string | null,
  parameters: readonly string[],
  body: BlockStatement,
  closure: Environment,
): FunctionValue {
  return { type: 'function', value: { name, parameters, body, closure } };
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
  return left.type === right.type && left.value === right.value;
}
