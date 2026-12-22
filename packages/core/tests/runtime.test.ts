import { describe, expect, it } from 'vitest';
import {
  parse,
  tokenize,
  type Expression,
  booleanValue,
  isTruthy,
  literalValue,
  NIL,
  numberValue,
  runtimeType,
  stringValue,
  valuesEqual,
  evaluateExpression,
  ViperRuntimeError,
} from '../src/index.js';

function expression(source: string): Expression {
  const lexed = tokenize(source);
  expect(lexed.errors).toEqual([]);
  const parsed = parse(lexed.tokens);
  expect(parsed.errors).toEqual([]);
  const statement = parsed.program.body[0];
  if (
    parsed.program.body.length !== 1 ||
    statement?.type !== 'ExpressionStatement'
  ) {
    throw new Error('Expected one expression');
  }
  return statement.expression;
}

function evaluate(source: string) {
  return evaluateExpression(expression(source));
}

describe('runtime values', () => {
  it('constructs and identifies primitive values', () => {
    expect(
      [numberValue(2), stringValue('x'), booleanValue(false), NIL].map(
        runtimeType,
      ),
    ).toEqual(['number', 'string', 'boolean', 'nil']);
    expect(literalValue(null)).toBe(NIL);
    expect(valuesEqual(numberValue(0), numberValue(-0))).toBe(true);
    expect(valuesEqual(numberValue(NaN), numberValue(NaN))).toBe(false);
    expect(valuesEqual(numberValue(1), stringValue('1'))).toBe(false);
  });

  it('treats only false and nil as falsy', () => {
    expect(
      [
        NIL,
        booleanValue(false),
        numberValue(0),
        stringValue(''),
        booleanValue(true),
      ].map(isTruthy),
    ).toEqual([false, false, true, true, true]);
  });
});

describe('primitive expression evaluation', () => {
  it.each([
    ['42', numberValue(42)],
    ['99.5', numberValue(99.5)],
    ['"Viper"', stringValue('Viper')],
    ['true', booleanValue(true)],
    ['false', booleanValue(false)],
    ['nil', NIL],
    ['(1 + 2) * 3', numberValue(9)],
    ['1 + 2 * 3', numberValue(7)],
    ['2 ** 3 ** 2', numberValue(512)],
    ['-2 ** 2', numberValue(-4)],
    ['8 - 3 - 1', numberValue(4)],
    ['-5', numberValue(-5)],
    ['not nil', booleanValue(true)],
    ['!0', booleanValue(false)],
    ['"Hello, " + "Viper"', stringValue('Hello, Viper')],
    ['1 < 2', booleanValue(true)],
    ['2 >= 3', booleanValue(false)],
    ['1 == 1', booleanValue(true)],
    ['1 != "1"', booleanValue(true)],
    ['nil == nil', booleanValue(true)],
    ['false and missing', booleanValue(false)],
    ['true or missing', booleanValue(true)],
    ['0 and "yes"', stringValue('yes')],
    ['nil or 42', numberValue(42)],
    ['"" or 42', stringValue('')],
  ])('evaluates %s', (source, expected) => {
    expect(evaluate(source)).toEqual(expected);
  });

  it.each(['-"x"', '1 + "x"', 'true * 2', 'nil - 2'])(
    'reports operand types for %s',
    (source) => {
      try {
        evaluate(source);
        throw new Error('Expected runtime error');
      } catch (error) {
        expect(error).toBeInstanceOf(ViperRuntimeError);
        expect(error).toMatchObject({
          category: 'TypeError',
          location: { start: { line: 1, column: 1 } },
        });
      }
    },
  );

  it.each(['name', 'x = 1', 'f()', 'a.b', 'a[0]', '[1]', 'fn() {}', '1 |> f'])(
    'rejects out-of-phase expression %s',
    (source) => {
      expect(() => evaluate(source)).toThrow(ViperRuntimeError);
    },
  );

  it('reports source locations and enforces the instruction budget', () => {
    const node = expression('\n  1 + "x"');
    try {
      evaluateExpression(node);
      throw new Error('Expected runtime error');
    } catch (error) {
      expect(error).toMatchObject({
        category: 'TypeError',
        location: {
          start: { line: 2, column: 3 },
          end: { line: 2, column: 10 },
        },
      });
    }
    expect(
      evaluateExpression(expression('false and missing'), {
        maxInstructions: 2,
      }),
    ).toEqual(booleanValue(false));
    expect(() =>
      evaluateExpression(expression('1 + 2'), { maxInstructions: 2 }),
    ).toThrow(ViperRuntimeError);
    expect(() =>
      evaluateExpression(expression('1'), { maxInstructions: -1 }),
    ).toThrow(RangeError);
  });

  it('evaluates long left-associated expressions without using the host call stack', () => {
    expect(evaluate(Array(5000).fill('1').join(' + '))).toEqual(
      numberValue(5000),
    );
  });
});

describe('approved numeric edge cases', () => {
  it.each([
    ['6 / 2', 3],
    ['-6 / 2', -3],
    ['0 / 2', 0],
    ['1 / 0', Infinity],
    ['-1 / 0', -Infinity],
    ['1 / -0', -Infinity],
    ['0 / 0', NaN],
    ['(1 / 0) / (1 / 0)', NaN],
    ['7 % 3', 1],
    ['-7 % 3', -1],
    ['7 % -3', 1],
    ['-7 % -3', -1],
    ['0 % 3', 0],
    ['-6 % 3', -0],
    ['1 % 0', NaN],
    ['(1 / 0) % 2', NaN],
    ['5 % (1 / 0)', 5],
  ])('evaluates %s', (source, expected) => {
    expect(evaluate(source)).toEqual(numberValue(expected));
  });

  it.each([
    ['-2 < 0', true],
    ['2 > -1', true],
    ['0 <= 0', true],
    ['0 >= 0', true],
    ['(1 / 0) > 100', true],
    ['(-1 / 0) < -100', true],
    ['(0 / 0) < 1', false],
    ['(0 / 0) <= 1', false],
    ['(0 / 0) > 1', false],
    ['(0 / 0) >= 1', false],
    ['(0 / 0) == (0 / 0)', false],
    ['(0 / 0) != (0 / 0)', true],
    ['0 == -0', true],
    ['(1 / 0) == (1 / 0)', true],
  ])('compares %s', (source, expected) => {
    expect(evaluate(source)).toEqual(booleanValue(expected));
  });

  it.each(['"a" < "b"', 'true >= 1', '"x" / 2', '2 % nil'])(
    'rejects nonnumeric operands in %s',
    (source) => {
      expect(() => evaluate(source)).toThrow(ViperRuntimeError);
      try {
        evaluate(source);
      } catch (error) {
        expect(error).toMatchObject({
          category: 'TypeError',
          location: { start: { line: 1, column: 1 } },
        });
      }
    },
  );

  it('reports the full expression span for an invalid numeric operand', () => {
    try {
      evaluate('\n  1 / "x"');
      throw new Error('Expected runtime error');
    } catch (error) {
      expect(error).toMatchObject({
        category: 'TypeError',
        location: {
          start: { line: 2, column: 3 },
          end: { line: 2, column: 10 },
        },
      });
    }
  });
});
