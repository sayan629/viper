import type { ExecutionOptions } from '@viper/core';

export interface PlaygroundDiagnostic {
  readonly category: string;
  readonly message: string;
  readonly line: number;
  readonly column: number;
  readonly endLine: number;
  readonly endColumn: number;
}

export interface ExecutionRequest {
  readonly source: string;
  readonly options?: ExecutionOptions;
}

export interface ExecutionResponse {
  readonly output: readonly string[];
  readonly diagnostics: readonly PlaygroundDiagnostic[];
}

export const MAX_SOURCE_LENGTH = 100_000;
export const PLAYGROUND_LIMITS: Readonly<ExecutionOptions> = Object.freeze({
  maxInstructions: 100_000,
  maxCallDepth: 256,
  maxCollectionSize: 10_000,
  maxRangeSize: 10_000,
  maxOutputSize: 100_000,
  maxStringSize: 1_000_000,
  maxNestingDepth: 128,
});
