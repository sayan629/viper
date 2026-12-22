import {
  createExecutionSession,
  parse,
  tokenize,
  ViperRuntimeError,
  type ExecutionOptions,
} from '@viper/core';

import {
  MAX_SOURCE_LENGTH,
  PLAYGROUND_LIMITS,
  type ExecutionRequest,
  type ExecutionResponse,
} from './protocol';

/** Bound caller-supplied limits as well as source size inside the worker. */
export function runViper(request: ExecutionRequest): ExecutionResponse {
  const { source } = request;
  if (typeof source !== 'string' || source.length > MAX_SOURCE_LENGTH) {
    return {
      output: [],
      diagnostics: [
        {
          category: 'ExecutionLimitError',
          message: 'Source size limit exceeded',
          line: 1,
          column: 1,
          endLine: 1,
          endColumn: 2,
        },
      ],
    };
  }
  const options: Record<string, number> = {};
  for (const [key, maximum] of Object.entries(PLAYGROUND_LIMITS)) {
    const requested = request.options?.[key as keyof ExecutionOptions];
    options[key] =
      requested === undefined
        ? maximum
        : Number.isSafeInteger(requested) && requested >= 0
          ? Math.min(requested, maximum)
          : maximum;
  }
  const lexed = tokenize(source);
  if (lexed.errors.length) {
    return {
      output: [],
      diagnostics: lexed.errors
        .slice(0, 100)
        .map(({ category, message, position }) => ({
          category,
          message,
          line: position.line,
          column: position.column,
          endLine: position.line,
          endColumn: position.column + 1,
        })),
    };
  }
  const parsed = parse(lexed.tokens);
  if (parsed.errors.length) {
    return {
      output: [],
      diagnostics: parsed.errors
        .slice(0, 100)
        .map(({ category, message, token }) => ({
          category,
          message,
          line: token.start.line,
          column: token.start.column,
          endLine: token.end.line,
          endColumn: token.end.column,
        })),
    };
  }
  const session = createExecutionSession(options);
  try {
    const result = session.execute(parsed.program);
    return { output: result.output, diagnostics: [] };
  } catch (error) {
    if (!(error instanceof ViperRuntimeError)) throw error;
    const { start, end } = error.location;
    return {
      output: session.output,
      diagnostics: [
        {
          category: error.category,
          message: error.message,
          line: start.line,
          column: start.column,
          endLine: end.line,
          endColumn: end.column,
        },
      ],
    };
  }
}
