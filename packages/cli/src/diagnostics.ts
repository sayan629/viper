import type { SourceLocation, SourcePosition } from '@viper/core';

export interface SourceDocument {
  readonly name: string;
  readonly source: string;
}

export interface Diagnostic {
  readonly category: string;
  readonly message: string;
  readonly location?: SourceLocation;
  readonly position?: SourcePosition;
  readonly document?: SourceDocument;
}

export function formatDiagnostic(diagnostic: Diagnostic): string {
  const { category, message, document, location, position } = diagnostic;
  const start = location?.start ?? position;
  let text = 'error: ' + category + ': ' + message + '\n';
  if (!start) return text;
  text +=
    ' --> ' +
    (document?.name ?? '<source>') +
    ':' +
    start.line +
    ':' +
    start.column +
    '\n';
  if (!document) return text;
  const line = document.source.split(/\r\n|\n|\r/)[start.line - 1];
  if (line === undefined) return text;
  const gutter = ' '.repeat(String(start.line).length);
  const display = line.replace(/[\s\S]/g, (character) => {
    const code = character.charCodeAt(0);
    if (code === 9) return ' ';
    return code < 32 || code === 127 ? '\uFFFD' : character;
  });
  const span =
    location && location.end.line === start.line
      ? Math.max(1, location.end.column - start.column)
      : 1;
  const count = Math.max(
    1,
    Math.min(span, Math.max(1, display.length - start.column + 1)),
  );
  text += gutter + ' |\n' + start.line + ' | ' + display + '\n';
  text +=
    gutter +
    ' | ' +
    ' '.repeat(Math.max(0, start.column - 1)) +
    '^'.repeat(count) +
    '\n';
  return text;
}

/** Associate AST positions with their original submission for closure errors. */
export function rememberSource(
  root: object,
  document: SourceDocument,
  sources: WeakMap<object, SourceDocument>,
): void {
  const pending: unknown[] = [root];
  while (pending.length) {
    const item = pending.pop();
    if (typeof item !== 'object' || item === null) continue;
    if ('location' in item) {
      const location = item.location as SourceLocation;
      sources.set(location.start, document);
    }
    if (Array.isArray(item)) {
      for (const value of item) pending.push(value);
    } else
      for (const [key, value] of Object.entries(item)) {
        if (key !== 'location' && typeof value === 'object')
          pending.push(value);
      }
  }
}
