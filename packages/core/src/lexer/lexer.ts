import { TokenType, type SourcePosition, type Token } from './token.js';

export class LexicalError extends Error {
  readonly category = 'LexicalError';

  constructor(
    message: string,
    readonly position: SourcePosition,
  ) {
    super(message);
    this.name = 'LexicalError';
  }
}

export interface LexerResult {
  readonly tokens: Token[];
  readonly errors: LexicalError[];
}

const keywords = new Map<string, TokenType>([
  ['let', TokenType.Let],
  ['const', TokenType.Const],
  ['fn', TokenType.Fn],
  ['return', TokenType.Return],
  ['if', TokenType.If],
  ['else', TokenType.Else],
  ['while', TokenType.While],
  ['for', TokenType.For],
  ['true', TokenType.True],
  ['false', TokenType.False],
  ['nil', TokenType.Nil],
  ['and', TokenType.And],
  ['or', TokenType.Or],
  ['not', TokenType.Not],
  ['break', TokenType.Break],
  ['continue', TokenType.Continue],
]);

const singleTokens = new Map<string, TokenType>([
  ['(', TokenType.LeftParen],
  [')', TokenType.RightParen],
  ['{', TokenType.LeftBrace],
  ['}', TokenType.RightBrace],
  ['[', TokenType.LeftBracket],
  [']', TokenType.RightBracket],
  [',', TokenType.Comma],
  ['.', TokenType.Dot],
  [':', TokenType.Colon],
  [';', TokenType.Semicolon],
  ['+', TokenType.Plus],
  ['-', TokenType.Minus],
  ['*', TokenType.Star],
  ['/', TokenType.Slash],
  ['%', TokenType.Percent],
  ['!', TokenType.Bang],
  ['<', TokenType.Less],
  ['>', TokenType.Greater],
  ['=', TokenType.Equal],
]);

const doubleTokens = new Map<string, TokenType>([
  ['==', TokenType.EqualEqual],
  ['!=', TokenType.BangEqual],
  ['<=', TokenType.LessEqual],
  ['>=', TokenType.GreaterEqual],
  ['+=', TokenType.PlusEqual],
  ['-=', TokenType.MinusEqual],
  ['*=', TokenType.StarEqual],
  ['/=', TokenType.SlashEqual],
  ['**', TokenType.Power],
  ['|>', TokenType.Pipe],
]);

const escapes = new Map<string, string>([
  ['n', '\n'],
  ['t', '\t'],
  ['r', '\r'],
  ['\\', '\\'],
  ['"', '"'],
  ["'", "'"],
]);

function isDigit(char: string): boolean {
  return char >= '0' && char <= '9';
}

function isLetter(char: string): boolean {
  return (
    (char >= 'a' && char <= 'z') || (char >= 'A' && char <= 'Z') || char === '_'
  );
}

function isNewline(char: string): boolean {
  return char === '\n' || char === '\r';
}

class Lexer {
  private offset = 0;
  private line = 1;
  private column = 1;
  private readonly tokens: Token[] = [];
  private readonly errors: LexicalError[] = [];

  constructor(private readonly source: string) {}

  scan(): LexerResult {
    while (!this.atEnd()) {
      const start = this.position();
      const char = this.peek();

      if (char === ' ' || char === '\t' || isNewline(char)) {
        this.advance();
      } else if (char === '/' && this.peek(1) === '/') {
        this.advance();
        this.advance();
        while (!this.atEnd() && !isNewline(this.peek())) this.advance();
      } else if (char === '/' && this.peek(1) === '*') {
        this.blockComment(start);
      } else if (char === '"' || char === "'") {
        this.string(start);
      } else if (isDigit(char)) {
        this.number(start);
      } else if (isLetter(char)) {
        this.identifier(start);
      } else if (char === '.' && isDigit(this.peek(1))) {
        this.advance();
        while (isDigit(this.peek())) this.advance();
        this.error(
          start,
          'Malformed number: expected a digit before the decimal point',
        );
      } else {
        this.operatorOrError(start);
      }
    }
    const end = this.position();
    this.tokens.push({ type: TokenType.EOF, lexeme: '', start: end, end });
    return { tokens: this.tokens, errors: this.errors };
  }

  private position(): SourcePosition {
    return { offset: this.offset, line: this.line, column: this.column };
  }

  private atEnd(): boolean {
    return this.offset >= this.source.length;
  }

  private peek(ahead = 0): string {
    return this.source[this.offset + ahead] ?? '';
  }

  // CRLF is one newline. Tabs and UTF-16 code units each advance one column.
  private advance(): string {
    const char = this.source[this.offset++] ?? '';
    if (char === '\r') {
      if (this.peek() === '\n') this.offset++;
      this.line++;
      this.column = 1;
    } else if (char === '\n') {
      this.line++;
      this.column = 1;
    } else {
      this.column++;
    }
    return char;
  }

  private emit(
    type: TokenType,
    start: SourcePosition,
    literal?: Token['literal'],
  ): void {
    const token = {
      type,
      lexeme: this.source.slice(start.offset, this.offset),
      start,
      end: this.position(),
    };
    this.tokens.push(literal === undefined ? token : { ...token, literal });
  }

  private error(position: SourcePosition, message: string): void {
    this.errors.push(new LexicalError(message, position));
  }

  private blockComment(start: SourcePosition): void {
    this.advance();
    this.advance();
    while (!this.atEnd()) {
      if (this.peek() === '*' && this.peek(1) === '/') {
        this.advance();
        this.advance();
        return;
      }
      this.advance();
    }
    this.error(start, 'Unterminated block comment');
  }

  private string(start: SourcePosition): void {
    const delimiter = this.advance();
    let value = '';
    let valid = true;
    while (!this.atEnd() && !isNewline(this.peek())) {
      if (this.peek() === delimiter) {
        this.advance();
        if (valid) this.emit(TokenType.String, start, value);
        return;
      }
      if (this.peek() === '\\') {
        const escapeStart = this.position();
        this.advance();
        if (this.atEnd() || isNewline(this.peek())) {
          this.error(escapeStart, 'Incomplete string escape');
          return;
        }
        const escaped = this.advance();
        const decoded = escapes.get(escaped);
        if (decoded === undefined) {
          this.error(escapeStart, `Unknown escape sequence '\\${escaped}'`);
          valid = false;
        } else {
          value += decoded;
        }
      } else {
        value += this.advance();
      }
    }
    this.error(start, 'Unterminated string');
  }

  private number(start: SourcePosition): void {
    while (isDigit(this.peek())) this.advance();
    if (this.peek() === '.' && isDigit(this.peek(1))) {
      this.advance();
      while (isDigit(this.peek())) this.advance();
    }
    // A dot before an identifier remains a property-access token.
    // Reject malformed decimal tails and unsupported numeric formats.
    if (
      isLetter(this.peek()) ||
      (this.peek() === '.' && !isLetter(this.peek(1)))
    ) {
      while (
        isLetter(this.peek()) ||
        isDigit(this.peek()) ||
        this.peek() === '.'
      ) {
        this.advance();
      }
      this.error(start, 'Malformed number');
      return;
    }
    this.emit(
      TokenType.Number,
      start,
      Number(this.source.slice(start.offset, this.offset)),
    );
  }

  private identifier(start: SourcePosition): void {
    while (isLetter(this.peek()) || isDigit(this.peek())) this.advance();
    const word = this.source.slice(start.offset, this.offset);
    const type = keywords.get(word) ?? TokenType.Identifier;
    const literal =
      type === TokenType.True
        ? true
        : type === TokenType.False
          ? false
          : type === TokenType.Nil
            ? null
            : undefined;
    this.emit(type, start, literal);
  }

  private operatorOrError(start: SourcePosition): void {
    const pair = this.peek() + this.peek(1);
    const double = doubleTokens.get(pair);
    if (double !== undefined) {
      this.advance();
      this.advance();
      this.emit(double, start);
      return;
    }
    const char = this.advance();
    const single = singleTokens.get(char);
    if (single !== undefined) {
      this.emit(single, start);
      return;
    }
    // Report a supplementary Unicode character once, spanning both code units.
    const code = char.charCodeAt(0);
    let unexpected = char;
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = this.peek().charCodeAt(0);
      if (next >= 0xdc00 && next <= 0xdfff) unexpected += this.advance();
    }
    this.error(start, `Unexpected character '${unexpected}'`);
  }
}

/** Tokenize source without executing it. EOF is always present, even on errors. */
export function tokenize(source: string): LexerResult {
  return new Lexer(source).scan();
}
