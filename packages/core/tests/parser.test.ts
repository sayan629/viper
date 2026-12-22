import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import {
  parse,
  tokenize,
  ParserError,
  TokenType as T,
  type Declaration,
  type Expression,
} from '../src/index.js';

function parseSource(source: string) {
  const lexed = tokenize(source);
  expect(lexed.errors).toEqual([]);
  return parse(lexed.tokens);
}

function valid(source: string): Declaration[] {
  const result = parseSource(source);
  expect(result.errors).toEqual([]);
  return result.program.body;
}

function expression(source: string): Expression {
  const body = valid(source);
  const first = body[0];
  if (body.length !== 1 || first?.type !== 'ExpressionStatement') {
    throw new Error('Expected one expression statement');
  }
  return first.expression;
}

describe('statements and locations', () => {
  it('creates a program with declarations and exclusive source spans', () => {
    const result = parseSource('let x = 10;\nconst y = x');
    expect(result.errors).toEqual([]);
    expect(result.program.type).toBe('Program');
    expect(result.program.body.map((n) => n.type)).toEqual([
      'VariableDeclaration',
      'VariableDeclaration',
    ]);
    expect(result.program.body[0]?.location).toEqual({
      start: { offset: 0, line: 1, column: 1 },
      end: { offset: 11, line: 1, column: 12 },
    });
    expect(result.program.location.end).toEqual({
      offset: 23,
      line: 2,
      column: 12,
    });
  });

  it('parses optional initializers and function declarations', () => {
    const body = valid(
      'let x\nconst y = 2\nfn add(a, b) { return a + b }\nfn empty() {}',
    );
    expect(body[0]).toMatchObject({
      type: 'VariableDeclaration',
      kind: 'let',
      name: 'x',
      initializer: null,
    });
    expect(body[1]).toMatchObject({
      type: 'VariableDeclaration',
      kind: 'const',
      name: 'y',
    });
    expect(body[2]).toMatchObject({
      type: 'FunctionDeclaration',
      name: 'add',
      parameters: ['a', 'b'],
      body: { type: 'BlockStatement', body: [{ type: 'ReturnStatement' }] },
    });
    expect(body[3]).toMatchObject({
      type: 'FunctionDeclaration',
      parameters: [],
    });
  });

  it('attaches else to the nearest unmatched if', () => {
    const body = valid('if (a) if (b) x(); else y();');
    expect(body[0]).toMatchObject({
      type: 'IfStatement',
      alternate: null,
      consequent: {
        type: 'IfStatement',
        alternate: { type: 'ExpressionStatement' },
      },
    });
    expect(valid('if (a) { if (b) x(); } else y();')[0]).toMatchObject({
      type: 'IfStatement',
      alternate: { type: 'ExpressionStatement' },
    });
  });

  it('parses loops and control flow without semantic context checks', () => {
    const body = valid(
      'while (x) { break\ncontinue }\nfor (let i = 0; i < 5; i += 1) f(i);\nfor (x = 1;;) {}',
    );
    expect(body[0]).toMatchObject({
      type: 'WhileStatement',
      body: {
        type: 'BlockStatement',
        body: [{ type: 'BreakStatement' }, { type: 'ContinueStatement' }],
      },
    });
    expect(body[1]).toMatchObject({
      type: 'ForStatement',
      initializer: { type: 'VariableDeclaration', name: 'i' },
      condition: { type: 'BinaryExpression', operator: T.Less },
      increment: { type: 'AssignmentExpression' },
      body: { type: 'ExpressionStatement' },
    });
    expect(body[2]).toMatchObject({
      type: 'ForStatement',
      initializer: { type: 'AssignmentExpression' },
      condition: null,
      increment: null,
    });
    expect(valid('for (;;) break;')[0]).toMatchObject({
      type: 'ForStatement',
      initializer: null,
      condition: null,
      increment: null,
    });
    expect(valid('return 1; break; continue;').map((n) => n.type)).toEqual([
      'ReturnStatement',
      'BreakStatement',
      'ContinueStatement',
    ]);
  });

  it('returns nil immediately at a newline, including inside comments', () => {
    for (const separator of ['\n', '\r\n', ' /*\n*/ ']) {
      const body = valid('fn example() { return' + separator + '100 }');
      expect(body[0]).toMatchObject({
        type: 'FunctionDeclaration',
        body: {
          body: [
            { type: 'ReturnStatement', value: null },
            {
              type: 'ExpressionStatement',
              expression: { type: 'LiteralExpression', value: 100 },
            },
          ],
        },
      });
    }
    expect(valid('return value')[0]).toMatchObject({
      type: 'ReturnStatement',
      value: { type: 'IdentifierExpression', name: 'value' },
    });
  });

  it('handles newline continuations, nested delimiters and block boundaries', () => {
    const body = valid(
      'let x = 10 +\n20\nlet y = x\n  |> double\n  |> square\nlet z = (1\n + 2)\n{ x }',
    );
    expect(body.map((n) => n.type)).toEqual([
      'VariableDeclaration',
      'VariableDeclaration',
      'VariableDeclaration',
      'BlockStatement',
    ]);
    expect(body[1]).toMatchObject({ initializer: { type: 'PipeExpression' } });
    expect(valid('a\n(b)')[0]).toMatchObject({
      expression: { type: 'CallExpression' },
    });
    expect(valid('let x = 1\nlet y = 2')).toHaveLength(2);
    expect(valid('fn f() { return 1 }')).toHaveLength(1);
  });
});

describe('expressions and precedence', () => {
  it('parses literals, identifiers and unary expressions', () => {
    for (const [source, value] of [
      ['10', 10],
      ['99.50', 99.5],
      ['"Viper"', 'Viper'],
      ["'Language'", 'Language'],
      ['true', true],
      ['false', false],
      ['nil', null],
    ] as const) {
      expect(expression(source)).toMatchObject({
        type: 'LiteralExpression',
        value,
      });
    }
    expect(expression('name')).toMatchObject({
      type: 'IdentifierExpression',
      name: 'name',
    });
    expect(expression('not !-x')).toMatchObject({
      type: 'UnaryExpression',
      operator: T.Not,
      operand: {
        type: 'UnaryExpression',
        operator: T.Bang,
        operand: { type: 'UnaryExpression', operator: T.Minus },
      },
    });
  });

  it('honors arithmetic, power, comparison and logical precedence', () => {
    expect(expression('1 + 2 * 3')).toMatchObject({
      type: 'BinaryExpression',
      operator: T.Plus,
      right: { type: 'BinaryExpression', operator: T.Star },
    });
    expect(expression('2 ** 3 ** 2')).toMatchObject({
      operator: T.Power,
      right: { type: 'BinaryExpression', operator: T.Power },
    });
    expect(expression('-2 ** 2')).toMatchObject({
      type: 'UnaryExpression',
      operand: { type: 'BinaryExpression', operator: T.Power },
    });
    expect(expression('2 ** -3')).toMatchObject({
      operator: T.Power,
      right: { type: 'UnaryExpression', operator: T.Minus },
    });
    expect(expression('a or b and c')).toMatchObject({
      operator: T.Or,
      right: { type: 'BinaryExpression', operator: T.And },
    });
    expect(expression('a < b == c')).toMatchObject({
      operator: T.EqualEqual,
      left: { type: 'BinaryExpression', operator: T.Less },
    });
    expect(expression('8 - 3 - 1')).toMatchObject({
      operator: T.Minus,
      left: { type: 'BinaryExpression', operator: T.Minus },
    });
  });

  it('parses right-associative assignments and valid targets', () => {
    expect(expression('x = y = 10')).toMatchObject({
      type: 'AssignmentExpression',
      target: { name: 'x' },
      value: { type: 'AssignmentExpression', target: { name: 'y' } },
    });
    for (const op of ['+=', '-=', '*=', '/=']) {
      expect(expression('obj.name ' + op + ' 1')).toMatchObject({
        type: 'AssignmentExpression',
        target: { type: 'PropertyAccessExpression' },
      });
    }
    expect(expression('a[0] = 1')).toMatchObject({
      target: { type: 'IndexExpression' },
    });
  });

  it('parses calls, access, grouping, lists, maps and functions', () => {
    expect(expression('f(1, g()).name[0]')).toMatchObject({
      type: 'IndexExpression',
      object: {
        type: 'PropertyAccessExpression',
        object: {
          type: 'CallExpression',
          arguments: [
            { type: 'LiteralExpression' },
            { type: 'CallExpression' },
          ],
        },
      },
    });
    expect(expression('(1 + 2) * 3')).toMatchObject({
      operator: T.Star,
      left: { type: 'GroupingExpression' },
    });
    expect(expression('[1, [], {name: "Viper", "x": true}]')).toMatchObject({
      type: 'ListExpression',
      elements: [
        { type: 'LiteralExpression' },
        { type: 'ListExpression' },
        { type: 'MapExpression', entries: [{ key: 'name' }, { key: 'x' }] },
      ],
    });
    expect(expression('fn(a, b) { return a + b }')).toMatchObject({
      type: 'FunctionExpression',
      parameters: ['a', 'b'],
      body: { type: 'BlockStatement' },
    });
    expect(expression('fn() {}')).toMatchObject({
      type: 'FunctionExpression',
      parameters: [],
    });
    expect(valid('let m = {}')[0]).toMatchObject({
      initializer: { type: 'MapExpression', entries: [] },
    });
  });

  it('preserves left-associated pipes and call targets without executing them', () => {
    expect(expression('a |> double |> add(2)')).toMatchObject({
      type: 'PipeExpression',
      left: {
        type: 'PipeExpression',
        left: { name: 'a' },
        right: { name: 'double' },
      },
      right: {
        type: 'CallExpression',
        callee: { name: 'add' },
        arguments: [{ value: 2 }],
      },
    });
    expect(expression('x = a or b |> f')).toMatchObject({
      type: 'AssignmentExpression',
      value: {
        type: 'PipeExpression',
        left: { type: 'BinaryExpression', operator: T.Or },
      },
    });
  });
});

describe('diagnostics and recovery', () => {
  it.each([
    ['(1 + 2', "Expected ')'"],
    ['fn f(a, ) {}', 'Expected parameter'],
    ['let x =', 'Expected expression'],
    ['1 = 2', 'Invalid assignment target'],
    ['f(1 2)', "Expected ')'"],
    ['[1 2]', "Expected ']'"],
    ['let m = {a 1}', "Expected ':'"],
    ['a |> |> b', 'Expected expression'],
    ['a |>', 'Expected expression'],
    ['a + b = 1', 'Invalid assignment target'],
    ['{ let x = 1', "Expected '}'"],
  ])('reports %s', (source, message) => {
    const result = parseSource(source);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors[0]).toBeInstanceOf(ParserError);
    expect(result.errors[0]?.category).toBe('SyntaxError');
    expect(result.errors[0]?.message).toContain(message);
  });

  it('reports accurate token positions and recovers independent statements', () => {
    const result = parseSource(
      'let a = ;\nlet good = 2\nlet b = ;\nlet end = 3',
    );
    expect(result.errors).toHaveLength(2);
    expect(result.errors.map((e) => [e.line, e.column, e.token.type])).toEqual([
      [1, 9, T.Semicolon],
      [3, 9, T.Semicolon],
    ]);
    expect(result.program.body).toMatchObject([
      { type: 'VariableDeclaration', name: 'good' },
      { type: 'VariableDeclaration', name: 'end' },
    ]);
  });

  it('recovers inside blocks and handles stray closing tokens and EOF', () => {
    const result = parseSource('fn f() { let x = ;\nlet y = 2 }\n}\nlet z = 3');
    expect(result.errors).toHaveLength(2);
    expect(result.program.body).toMatchObject([
      { type: 'FunctionDeclaration', body: { body: [{ name: 'y' }] } },
      { type: 'VariableDeclaration', name: 'z' },
    ]);
    expect(valid('')).toEqual([]);
    expect(() => parse([])).toThrow(TypeError);
    expect(() =>
      parse([tokenize('').tokens[0]!, tokenize('').tokens[0]!]),
    ).toThrow(TypeError);
  });

  it('bounds recursive nesting and terminates on malformed input', () => {
    for (const source of [
      '('.repeat(2000) + '1' + ')'.repeat(2000),
      '!'.repeat(2000) + 'x',
      'x='.repeat(2000) + '1',
      'if (x) '.repeat(1000) + '{}',
      '}'.repeat(2000),
    ]) {
      expect(parseSource(source).errors.length).toBeGreaterThan(0);
    }
  });
});

describe('documented examples', () => {
  const directory = new URL('../../../docs/examples/', import.meta.url);
  const examples = readdirSync(directory)
    .filter((name) => name.endsWith('.vpr'))
    .sort();
  it('contains nine examples', () => expect(examples).toHaveLength(9));
  it.each(examples)('parses %s', (name) => {
    const result = parseSource(readFileSync(new URL(name, directory), 'utf8'));
    expect(result.errors).toEqual([]);
    expect(result.program.type).toBe('Program');
    expect(result.program.body.length).toBeGreaterThan(0);
  });
});
