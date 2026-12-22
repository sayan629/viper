import type { SourceLocation } from '../parser/ast.js';
import { ViperRuntimeError } from './errors.js';

export class ExecutionBudget {
  private used = 0;
  private readonly limit: number;

  constructor(limit = 100_000) {
    if (!Number.isSafeInteger(limit) || limit < 0) {
      throw new RangeError(
        'maxInstructions must be a nonnegative safe integer',
      );
    }
    this.limit = limit;
  }

  reset(): void {
    this.used = 0;
  }

  tick(location: SourceLocation): void {
    if (this.used >= this.limit) {
      throw new ViperRuntimeError(
        'ExecutionLimitError',
        'Instruction limit exceeded',
        location,
      );
    }
    this.used++;
  }
}
