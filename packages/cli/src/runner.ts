import {
  createExecutionSession,
  parse,
  tokenize,
  ViperRuntimeError,
} from '@viper/core';
import {
  formatDiagnostic,
  rememberSource,
  type SourceDocument,
} from './diagnostics.js';

export const ExitCode = {
  success: 0,
  usage: 64,
  language: 65,
  file: 66,
  runtime: 70,
} as const;

export interface RunResult {
  readonly code: number;
  readonly output: string;
  readonly diagnostics: string;
}

export function runSource(
  document: SourceDocument,
  session?: ReturnType<typeof createExecutionSession>,
  sources = new WeakMap<object, SourceDocument>(),
): RunResult {
  const lexed = tokenize(document.source);
  if (lexed.errors.length) {
    return {
      code: ExitCode.language,
      output: '',
      diagnostics: lexed.errors
        .map((error) =>
          formatDiagnostic({
            category: error.category,
            message: error.message,
            position: error.position,
            document,
          }),
        )
        .join(''),
    };
  }
  const parsed = parse(lexed.tokens);
  if (parsed.errors.length) {
    return {
      code: ExitCode.language,
      output: '',
      diagnostics: parsed.errors
        .map((error) =>
          formatDiagnostic({
            category: error.category,
            message: error.message,
            location: { start: error.token.start, end: error.token.end },
            document,
          }),
        )
        .join(''),
    };
  }
  if (session) rememberSource(parsed.program, document, sources);
  const execution = session ?? createExecutionSession();
  try {
    const result = execution.execute(parsed.program);
    return {
      code: ExitCode.success,
      output: result.output.join(''),
      diagnostics: '',
    };
  } catch (error) {
    if (!(error instanceof ViperRuntimeError)) throw error;
    const origin = session
      ? (sources.get(error.location.start) ?? document)
      : document;
    return {
      code: ExitCode.runtime,
      output: execution.output.join(''),
      diagnostics: formatDiagnostic({
        category: error.category,
        message: error.message,
        location: error.location,
        document: origin,
      }),
    };
  }
}
