import { describe, expect, it } from 'vitest';
import {
  executeProgram,
  parse,
  tokenize,
  numberValue,
  stringValue,
  booleanValue,
  NIL,
  ViperRuntimeError,
  type ExecutionOptions,
} from '../src/index.js';

function run(source: string, options?: ExecutionOptions) {
  const lexed = tokenize(source);
  expect(lexed.errors).toEqual([]);
  const parsed = parse(lexed.tokens);
  expect(parsed.errors).toEqual([]);
  return executeProgram(parsed.program, options);
}

function expectError(source: string, category: string, message: string) {
  try {
    run(source);
    throw new Error('Expected runtime error');
  } catch (error) {
    expect(error).toBeInstanceOf(ViperRuntimeError);
    expect(error).toMatchObject({
      category,
      message: expect.stringContaining(message),
    });
  }
}

describe('variables and lexical scopes', () => {
  it('initializes and looks up mutable and immutable bindings', () => {
    const { globals } = run(
      'let empty\nlet x = 2\nconst label = "Viper"\nlet y = x + 3',
    );
    expect(globals.get('empty')).toEqual(NIL);
    expect(globals.get('x')).toEqual(numberValue(2));
    expect(globals.get('label')).toEqual(stringValue('Viper'));
    expect(globals.get('y')).toEqual(numberValue(5));
  });

  it('requires a const initializer and rejects duplicate declarations', () => {
    expectError('const x', 'RuntimeError', 'requires an initializer');
    expectError(
      'let x = 1\nconst x = 2',
      'RuntimeError',
      'Duplicate declaration',
    );
    expectError(
      '{ let x = 1\nlet x = 2 }',
      'RuntimeError',
      'Duplicate declaration',
    );
  });

  it('reports undefined reads and writes and rejects const reassignment', () => {
    for (const source of ['missing', 'missing = 1', 'missing += 1']) {
      expectError(source, 'ReferenceError', 'Undefined variable');
    }
    for (const op of ['=', '+=', '-=', '*=', '/=']) {
      expectError(
        'const x = 1\nx ' + op + ' 2',
        'RuntimeError',
        'Cannot assign to const',
      );
    }
  });

  it('supports assignment expressions and all compound operators', () => {
    const { globals } = run(
      'let x = 10\nx += 5\nx -= 3\nx *= 2\nx /= 4\nlet y = x = 7',
    );
    expect(globals.get('x')).toEqual(numberValue(7));
    expect(globals.get('y')).toEqual(numberValue(7));
    expect(run('let s = "a"\ns += "b"').globals.get('s')).toEqual(
      stringValue('ab'),
    );
    expect(run('let x = 4\nx /= 0').globals.get('x')).toEqual(
      numberValue(Infinity),
    );
    expectError('let x = 1\nx += "a"', 'TypeError', 'Addition requires');
  });

  it('shadows bindings, restores scope and updates enclosing bindings', () => {
    const { globals } = run(
      'let x = 1\nlet total = 0\n{ let x = 2\n{ const x = 3\ntotal += x }\ntotal += x }\ntotal += x',
    );
    expect(globals.get('x')).toEqual(numberValue(1));
    expect(globals.get('total')).toEqual(numberValue(6));
    expectError(
      '{ let hidden = 1 }\nhidden',
      'ReferenceError',
      'Undefined variable',
    );
    expect(run('const x = 1\n{ let x = 2\nx = 3 }').globals.get('x')).toEqual(
      numberValue(1),
    );
  });

  it('isolates independent executions, including after errors', () => {
    const first = run('let x = 1');
    expectError('x', 'ReferenceError', 'Undefined variable');
    expect(run('let x = 2').globals.get('x')).toEqual(numberValue(2));
    expect(first.globals.get('x')).toEqual(numberValue(1));
  });
});

describe('control flow', () => {
  it('uses Viper truthiness for if and else', () => {
    const { globals } = run(
      'let x = 0\nif (nil) x = 1; else x = 2;\nif (0) { x += 3 }\nif (false) x = 99;',
    );
    expect(globals.get('x')).toEqual(numberValue(5));
  });

  it('runs while loops with break and continue', () => {
    const { globals } = run(
      'let i = 0\nlet sum = 0\nwhile (i < 8) {\ni += 1\nif (i == 3) continue\nif (i == 6) break\nsum += i\n}',
    );
    expect(globals.get('i')).toEqual(numberValue(6));
    expect(globals.get('sum')).toEqual(numberValue(12));
  });

  it('runs for increments after continue and scopes the initializer', () => {
    const { globals } = run(
      'let sum = 0\nfor (let i = 0; i < 5; i += 1) {\nif (i == 2) continue\nsum += i\n}',
    );
    expect(globals.get('sum')).toEqual(numberValue(8));
    expect(globals.has('i')).toBe(false);
    expectError(
      'for (let i = 0; i < 1; i += 1) {}\ni',
      'ReferenceError',
      'Undefined variable',
    );
    expect(
      run('let i = 0\nfor (i = 1; i < 4; i += 1) {}').globals.get('i'),
    ).toEqual(numberValue(4));
  });

  it('handles nested loops and fresh block scopes each iteration', () => {
    const { globals } = run(
      'let total = 0\nfor (let i = 0; i < 3; i += 1) {\nlet local = i\nlet j = 0\nwhile (j < 4) {\nj += 1\nif (j == 2) continue\nif (j == 4) break\ntotal += local + j\n}\n}',
    );
    expect(globals.get('total')).toEqual(numberValue(18));
    expect(globals.has('local')).toBe(false);
  });

  it.each(['break', 'continue', '{ break }', 'if (true) continue;'])(
    'rejects loop control outside loops: %s',
    (source) => {
      expectError(source, 'RuntimeError', 'outside a loop');
    },
  );

  it('enforces a shared instruction budget even for empty infinite loops', () => {
    for (const source of ['while (true) {}', 'for (;;) {}']) {
      try {
        run(source, { maxInstructions: 20 });
        throw new Error('Expected limit error');
      } catch (error) {
        expect(error).toMatchObject({ category: 'ExecutionLimitError' });
      }
    }
    expect(() => run('let x = 1', { maxInstructions: -1 })).toThrow(RangeError);
    expect(() => run('let x = 1\nx += 2', { maxInstructions: 3 })).toThrow(
      ViperRuntimeError,
    );
  });
});

describe('integration and diagnostics', () => {
  it('preserves short-circuiting and numeric semantics with bindings', () => {
    const { globals } = run(
      'let x = 0\nfalse and (x = 1)\ntrue or missing\nlet n = 1 / 0\nlet z = 0 / 0\nlet r = -7 % 3',
    );
    expect(globals.get('x')).toEqual(numberValue(0));
    expect(globals.get('n')).toEqual(numberValue(Infinity));
    expect(globals.get('z')).toEqual(numberValue(NaN));
    expect(globals.get('r')).toEqual(numberValue(-1));
    expect(run('let b = 0 or false').globals.get('b')).toEqual(numberValue(0));
    expect(run('let b = not nil').globals.get('b')).toEqual(booleanValue(true));
  });

  it('reports source locations for undefined names and invalid operands', () => {
    try {
      run('let x = 1\n  missing + x');
      throw new Error('Expected runtime error');
    } catch (error) {
      expect(error).toMatchObject({
        category: 'ReferenceError',
        location: {
          start: { line: 2, column: 3 },
          end: { line: 2, column: 10 },
        },
      });
    }
    try {
      run('let x = 1\nx += "a"');
      throw new Error('Expected runtime error');
    } catch (error) {
      expect(error).toMatchObject({
        category: 'TypeError',
        location: { start: { line: 2, column: 1 } },
      });
    }
  });

  it.each([
    'fn f() {}',
    'f()',
    'fn() {}',
    '[1]',
    'let x = {}',
    '1 |> f',
    'return 1',
  ])('rejects deferred functionality: %s', (source) => {
    expectError(source, 'RuntimeError', 'not supported');
  });
});
