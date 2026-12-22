import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { LexicalError, tokenize, TokenType as T } from '../src/index.js';

const slash = String.fromCharCode(92);

describe('tokenization', () => {
  it('recognizes every punctuation and operator token', () => {
    const lexemes = [
      '(',
      ')',
      '{',
      '}',
      '[',
      ']',
      ',',
      '.',
      ':',
      ';',
      '+',
      '-',
      '*',
      '/',
      '%',
      '!',
      '<',
      '>',
      '=',
      '==',
      '!=',
      '<=',
      '>=',
      '+=',
      '-=',
      '*=',
      '/=',
      '**',
      '|>',
    ];
    const types = [
      T.LeftParen,
      T.RightParen,
      T.LeftBrace,
      T.RightBrace,
      T.LeftBracket,
      T.RightBracket,
      T.Comma,
      T.Dot,
      T.Colon,
      T.Semicolon,
      T.Plus,
      T.Minus,
      T.Star,
      T.Slash,
      T.Percent,
      T.Bang,
      T.Less,
      T.Greater,
      T.Equal,
      T.EqualEqual,
      T.BangEqual,
      T.LessEqual,
      T.GreaterEqual,
      T.PlusEqual,
      T.MinusEqual,
      T.StarEqual,
      T.SlashEqual,
      T.Power,
      T.Pipe,
    ];
    const result = tokenize(lexemes.join(' '));
    expect(result.errors).toEqual([]);
    expect(result.tokens.map((t) => t.type)).toEqual([...types, T.EOF]);
    expect(result.tokens.map((t) => t.lexeme)).toEqual([...lexemes, '']);
  });

  it('uses exact case-sensitive keywords and supports identifiers', () => {
    const result = tokenize(
      'let const fn return if else while for true false nil and or not break continue Let _x2 letx print constructor',
    );
    expect(result.errors).toEqual([]);
    expect(result.tokens.map((t) => t.type)).toEqual([
      T.Let,
      T.Const,
      T.Fn,
      T.Return,
      T.If,
      T.Else,
      T.While,
      T.For,
      T.True,
      T.False,
      T.Nil,
      T.And,
      T.Or,
      T.Not,
      T.Break,
      T.Continue,
      T.Identifier,
      T.Identifier,
      T.Identifier,
      T.Identifier,
      T.Identifier,
      T.EOF,
    ]);
    expect(result.tokens.slice(8, 11).map((t) => t.literal)).toEqual([
      true,
      false,
      null,
    ]);
  });

  it('parses decimal literals and leaves property access intact', () => {
    const result = tokenize('10 0 12345 99.50 0.25 -42 1.name');
    expect(result.errors).toEqual([]);
    expect(
      result.tokens.filter((t) => t.type === T.Number).map((t) => t.literal),
    ).toEqual([10, 0, 12345, 99.5, 0.25, 42, 1]);
    expect(result.tokens.slice(-4).map((t) => t.type)).toEqual([
      T.Number,
      T.Dot,
      T.Identifier,
      T.EOF,
    ]);
  });

  it('decodes all six escapes in both quote styles', () => {
    const encoded = ['n', 't', 'r', slash, '"', "'"]
      .map((c) => slash + c)
      .join('');
    for (const quote of ['"', "'"]) {
      const source = quote + encoded + quote;
      const result = tokenize(source);
      expect(result.errors).toEqual([]);
      expect(result.tokens[0]?.lexeme).toBe(source);
      expect(result.tokens[0]?.literal).toBe('\n\t\r' + slash + '"' + "'");
    }
  });

  it('supports empty and ordinary strings', () => {
    const result = tokenize('"" \'\' "Hello" \'Hello\'');
    expect(result.errors).toEqual([]);
    expect(result.tokens.slice(0, -1).map((t) => t.literal)).toEqual([
      '',
      '',
      'Hello',
      'Hello',
    ]);
  });

  it('skips comments without interpreting their contents', () => {
    const result = tokenize('let // " |> @\n/* \n " // += @ \n */ x /= 2');
    expect(result.errors).toEqual([]);
    expect(result.tokens.map((t) => t.type)).toEqual([
      T.Let,
      T.Identifier,
      T.SlashEqual,
      T.Number,
      T.EOF,
    ]);
    expect(result.tokens[1]?.start.line).toBe(4);
    expect(tokenize('"/* // */"').tokens[0]?.literal).toBe('/* // */');
  });

  it('ends a block comment at the first closing delimiter without nesting', () => {
    const result = tokenize('/* outer /* inner */ x */');
    expect(result.errors).toEqual([]);
    expect(result.tokens.map((t) => t.type)).toEqual([
      T.Identifier,
      T.Star,
      T.Slash,
      T.EOF,
    ]);
  });

  it('tracks exclusive ends, CRLF, bare CR, LF and tabs', () => {
    const result = tokenize('\tlet\r\n  x\ry\n99.5');
    expect(result.errors).toEqual([]);
    expect(result.tokens.map((t) => [t.start, t.end])).toEqual([
      [
        { offset: 1, line: 1, column: 2 },
        { offset: 4, line: 1, column: 5 },
      ],
      [
        { offset: 8, line: 2, column: 3 },
        { offset: 9, line: 2, column: 4 },
      ],
      [
        { offset: 10, line: 3, column: 1 },
        { offset: 11, line: 3, column: 2 },
      ],
      [
        { offset: 12, line: 4, column: 1 },
        { offset: 16, line: 4, column: 5 },
      ],
      [
        { offset: 16, line: 4, column: 5 },
        { offset: 16, line: 4, column: 5 },
      ],
    ]);
  });

  it('always emits EOF even for empty input and errors', () => {
    expect(tokenize('').tokens).toEqual([
      {
        type: T.EOF,
        lexeme: '',
        start: { offset: 0, line: 1, column: 1 },
        end: { offset: 0, line: 1, column: 1 },
      },
    ]);
    const result = tokenize('@ # x');
    expect(result.errors).toHaveLength(2);
    expect(result.errors[0]).toBeInstanceOf(LexicalError);
    expect(result.errors[0]?.category).toBe('LexicalError');
    expect(result.errors[0]?.position).toEqual({
      offset: 0,
      line: 1,
      column: 1,
    });
    expect(result.tokens.map((t) => t.type)).toEqual([T.Identifier, T.EOF]);
  });

  it('reports unterminated strings and comments at their opening delimiter', () => {
    for (const source of ['"abc', "'abc\nlet x", '/* abc\n']) {
      const result = tokenize(source);
      expect(result.errors[0]?.message).toMatch(/Unterminated/);
      expect(result.errors[0]?.position).toEqual({
        offset: 0,
        line: 1,
        column: 1,
      });
      expect(result.tokens.at(-1)?.type).toBe(T.EOF);
    }
  });

  it('reports invalid and incomplete escapes at the backslash and recovers', () => {
    const source = '"ok' + slash + 'q" @ let';
    const result = tokenize(source);
    expect(result.errors).toHaveLength(2);
    expect(result.errors[0]?.message).toContain('Unknown escape');
    expect(result.errors[0]?.position).toEqual({
      offset: 3,
      line: 1,
      column: 4,
    });
    expect(result.tokens.map((t) => t.type)).toEqual([T.Let, T.EOF]);
    for (const suffix of ['', '\n']) {
      const incomplete = tokenize("'x" + slash + suffix);
      expect(incomplete.errors[0]?.message).toContain('Incomplete');
      expect(incomplete.errors[0]?.position.column).toBe(3);
    }
  });

  it.each(['.5', '1.', '1.2.3', '1e3', '0x10', '0b10', '12abc'])(
    'rejects malformed number %s',
    (source) => {
      const result = tokenize(source);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]?.message).toContain('Malformed number');
      expect(result.tokens.map((t) => t.type)).toEqual([T.EOF]);
    },
  );
});

describe('documented examples', () => {
  const directory = new URL('../../../docs/examples/', import.meta.url);
  const examples = readdirSync(directory)
    .filter((name) => name.endsWith('.vpr'))
    .sort();
  it('contains nine examples', () => expect(examples).toHaveLength(9));
  it.each(examples)('tokenizes %s', (name) => {
    const source = readFileSync(new URL(name, directory), 'utf8');
    const result = tokenize(source);
    expect(result.errors).toEqual([]);
    expect(result.tokens.length).toBeGreaterThan(1);
    expect(result.tokens.at(-1)?.type).toBe(T.EOF);
  });
});
