import type { Token } from '../lexer/token.js';

export class ParserError extends Error {
  readonly category = 'SyntaxError';
  readonly line: number;
  readonly column: number;

  constructor(
    message: string,
    readonly token: Token,
  ) {
    super(message);
    this.name = 'ParserError';
    this.line = token.start.line;
    this.column = token.start.column;
  }
}
