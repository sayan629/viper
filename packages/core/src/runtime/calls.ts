import type { SourceLocation } from '../parser/ast.js';
import type { FunctionValue, RuntimeValue } from './values.js';

export interface CallRequest {
  readonly callee: FunctionValue;
  readonly arguments: readonly RuntimeValue[];
  readonly location: SourceLocation;
}

export type Evaluation<T> = Generator<CallRequest, T, RuntimeValue>;
