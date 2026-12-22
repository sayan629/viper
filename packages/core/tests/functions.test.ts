import { describe, expect, it } from 'vitest';
import {
  executeProgram,
  tokenize,
  parse,
  numberValue,
  NIL,
  ViperRuntimeError,
  type ExecutionOptions,
} from '../src/index.js';

function run(source: string, options?: ExecutionOptions) {
  const lexed = tokenize(source);
  expect(lexed.errors).toEqual([]);
  const parsed = parse(lexed.tokens);
  expect(parsed.errors).toEqual([]);
  return executeProgram(parsed.program, options).globals;
}

function expectFailure(
  source: string,
  category: string,
  message: string,
  options?: ExecutionOptions,
) {
  try {
    run(source, options);
    throw new Error('Expected runtime error');
  } catch (error) {
    expect(error).toBeInstanceOf(ViperRuntimeError);
    expect(error).toMatchObject({
      category,
      message: expect.stringContaining(message),
    });
  }
}

describe('functions and closures', () => {
  it('supports named and anonymous functions as first-class values', () => {
    const globals = run(
      'fn add(a, b) { return a + b }\nfn apply(f, x) { return f(x) }\nlet twice = fn(x) { return x * 2 }\nlet a = add(2, 3)\nlet b = apply(twice, 4)\nlet c = fn() { return 9 }()\nfn empty() {}\nlet d = empty()',
    );
    expect(globals.get('a')).toEqual(numberValue(5));
    expect(globals.get('b')).toEqual(numberValue(8));
    expect(globals.get('c')).toEqual(numberValue(9));
    expect(globals.get('d')).toEqual(NIL);
    expect(globals.get('twice')).toMatchObject({ type: 'function' });
  });

  it('captures mutable lexical bindings independently and respects shadowing', () => {
    const globals = run(
      'fn counter(start) { let n = start\nreturn fn() { n += 1\nreturn n } }\nlet a = counter(0)\nlet b = counter(10)\nlet x = a()\nlet y = b()\nlet z = a()\nlet n = 100',
    );
    expect(globals.get('x')).toEqual(numberValue(1));
    expect(globals.get('y')).toEqual(numberValue(11));
    expect(globals.get('z')).toEqual(numberValue(2));
    expect(globals.get('n')).toEqual(numberValue(100));
    expect(
      run(
        'let x = 1\nfn f() { return x }\nfn g() { let x = 2\nreturn f() }\nlet result = g()',
      ).get('result'),
    ).toEqual(numberValue(1));
  });

  it('supports recursion and mutual recursion after declarations execute', () => {
    const globals = run(
      'fn fact(n) { if (n <= 1) return 1\nreturn n * fact(n - 1) }\nfn even(n) { if (n == 0) return true\nreturn odd(n - 1) }\nfn odd(n) { if (n == 0) return false\nreturn even(n - 1) }\nlet a = fact(6)\nlet b = even(8)',
    );
    expect(globals.get('a')).toEqual(numberValue(720));
    expect(globals.get('b')).toEqual({ type: 'boolean', value: true });
    expectFailure('f()\nfn f() {}', 'ReferenceError', 'Undefined variable');
  });

  it('rejects duplicate and reassigned named functions', () => {
    expectFailure(
      'fn f() {}\nfn f() {}',
      'RuntimeError',
      'Duplicate declaration',
    );
    expectFailure('fn f() {}\nf = nil', 'RuntimeError', 'Cannot assign');
    expectFailure(
      'fn f(x, x) {}\nf(1, 2)',
      'RuntimeError',
      'Duplicate declaration',
    );
    expect(
      run('let f = fn() { return 1 }\nf = fn() { return 2 }\nlet x = f()').get(
        'x',
      ),
    ).toEqual(numberValue(2));
  });

  it('propagates returns through blocks and loops and isolates nested calls', () => {
    const globals = run(
      'fn inner() { return 3 }\nfn outer() { for (let i = 0; i < 5; i += 1) { if (i == 2) { return inner() + i } } return 0 }\nfn blank() { while (true) { return } }\nlet a = outer()\nlet b = blank()',
    );
    expect(globals.get('a')).toEqual(numberValue(5));
    expect(globals.get('b')).toEqual(NIL);
    expectFailure('return 1', 'RuntimeError', 'outside a function');
    expectFailure(
      'fn f() { break }\nwhile (true) { f() }',
      'RuntimeError',
      'outside a loop',
    );
    expect(
      run(
        'fn f() { let n = 0\nfor (let i = 0; i < 5; i += 1) { if (i == 1) continue\nif (i == 3) break\nn += i } return n }\nlet x = f()',
      ).get('x'),
    ).toEqual(numberValue(2));
  });

  it('reports arity and non-callable errors with locations', () => {
    expectFailure('fn f(a) {}\nf()', 'TypeError', 'Expected 1 arguments');
    expectFailure('fn f() {}\nf(1)', 'TypeError', 'got 1');
    expectFailure('let x = 1\nx()', 'TypeError', 'not callable');
    try {
      run('let x = 1\n  x()');
      throw new Error('Expected error');
    } catch (error) {
      expect(error).toMatchObject({
        category: 'TypeError',
        location: { start: { line: 2, column: 3 } },
      });
    }
  });

  it('enforces depth and shared instruction limits without leaking state', () => {
    expectFailure(
      'fn f() { return f() }\nf()',
      'StackOverflowError',
      'call depth',
    );
    expectFailure(
      'fn f() { return f() }\nf()',
      'StackOverflowError',
      'call depth',
      { maxCallDepth: 4 },
    );
    expectFailure(
      'fn f() { while (true) {} }\nf()',
      'ExecutionLimitError',
      'Instruction limit',
      { maxInstructions: 20 },
    );
    expect(() => run('', { maxCallDepth: -1 })).toThrow(RangeError);
    expect(run('fn f() { return 7 }\nlet x = f()').get('x')).toEqual(
      numberValue(7),
    );
    expectFailure('f()', 'ReferenceError', 'Undefined variable');
  });

  it('handles deep calls using the configured limit', () => {
    expect(
      run(
        'fn f(n) { if (n == 0) return 0\nreturn f(n - 1) }\nlet x = f(1500)',
        { maxCallDepth: 1600 },
      ).get('x'),
    ).toEqual(numberValue(0));
  });
});

describe('pipes', () => {
  it('inserts the left value before explicit arguments and chains left to right', () => {
    const globals = run(
      'fn double(x) { return x * 2 }\nfn add(x, y) { return x + y }\nlet a = 5 |> double\nlet b = 5 |> add(3)\nlet c = 5 |> double |> double\nlet d = 5 |> double()\nlet e = 2 |> add(3) |> double',
    );
    for (const [name, value] of [
      ['a', 10],
      ['b', 8],
      ['c', 20],
      ['d', 10],
      ['e', 10],
    ] as const) {
      expect(globals.get(name)).toEqual(numberValue(value));
    }
  });

  it('evaluates the left operand once before the callable and arguments', () => {
    const globals = run(
      'let n = 0\nfn left() { n += 1\nreturn n }\nfn add(x, y) { return x + y }\nfn target() { n += 10\nreturn add }\nfn arg() { n += 100\nreturn n }\nlet result = left() |> target()(arg())',
    );
    expect(globals.get('n')).toEqual(numberValue(111));
    expect(globals.get('result')).toEqual(numberValue(112));
  });

  it('reports invalid pipe targets and argument counts at the pipe target', () => {
    expectFailure('1 |> 2', 'TypeError', 'not callable');
    expectFailure('fn f(a, b) {}\n1 |> f', 'TypeError', 'Expected 2 arguments');
    expectFailure('fn f() {}\n1 |> f(2)', 'TypeError', 'got 2');
    expectFailure(
      'fn f(x) { return x |> f }\n1 |> f',
      'StackOverflowError',
      'call depth',
    );
    try {
      run('let x = 1\n2 |> x');
      throw new Error('Expected error');
    } catch (error) {
      expect(error).toMatchObject({
        category: 'TypeError',
        location: { start: { line: 2, column: 6 } },
      });
    }
  });
});
