import type { SourceLocation } from '../parser/ast.js';

export type RuntimeErrorCategory =
  | 'RuntimeError'
  | 'TypeError'
  | 'ReferenceError'
  | 'ExecutionLimitError'
  | 'StackOverflowError';

export class ViperRuntimeError extends Error {
  constructor(
    readonly category: RuntimeErrorCategory,
    message: string,
    readonly location: SourceLocation,
  ) {
    super(message);
    this.name = category;
  }
}
