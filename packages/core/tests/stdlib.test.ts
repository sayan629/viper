import { describe, expect, it } from 'vitest';
import {
  executeProgram,
  tokenize,
  parse,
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
function failure(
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
      location: {
        start: { line: expect.any(Number), column: expect.any(Number) },
      },
    });
  }
}

describe('collections', () => {
  it('evaluates, mutates and compares mixed nested lists by identity', () => {
    const { globals, output } = run(
      'let a = [1, "x", true, nil, [2]]\nlet b = a\na[0] += 3\na[4][0] = 9\nlet same = a == b\nlet different = a != [1]\nprint(a, len(a))',
    );
    expect(globals.get('same')).toEqual(booleanValue(true));
    expect(globals.get('different')).toEqual(booleanValue(true));
    expect(output).toEqual(['[4, "x", true, nil, [9]] 5\n']);
  });

  it('handles maps, duplicate keys, missing keys and property aliases', () => {
    const { globals, output } = run(
      'let m = {a: 1, a: 2, nested: {name: "V"}}\nlet missing = m.nope\nm["new"] = 3\nm.nested.name = "X"\nlet same = m == m\nlet other = m != {}\nprint(m, len(m))',
    );
    expect(globals.get('missing')).toEqual(NIL);
    expect(globals.get('same')).toEqual(booleanValue(true));
    expect(globals.get('other')).toEqual(booleanValue(true));
    expect(output).toEqual(['{a: 2, nested: {name: "X"}, new: 3} 3\n']);
  });

  it.each(['let a = [1]\na[-1]', 'let a = [1]\na[1] = 2'])(
    'rejects out-of-bounds access %s',
    (source) => failure(source, 'RuntimeError', 'out of bounds'),
  );
  it.each(['[1][0.5]', '[1][nil]', 'let m = {}\nm[1]', '[1].x', '1[0]'])(
    'rejects invalid access %s',
    (source) => failure(source, 'TypeError', ''),
  );
  it('evaluates assignment receivers and indexes once and rechecks bounds after RHS', () => {
    const { globals } = run(
      'let n = 0\nlet a = [1]\nfn index() { n += 1\nreturn 0 }\na[index()] += 2',
    );
    expect(globals.get('n')).toEqual(numberValue(1));
    failure('let a = [1]\na[0] = pop(a)', 'RuntimeError', 'out of bounds');
  });

  it('supports mutation returns, empty collections and cycles', () => {
    const { globals, output } = run(
      'let a = []\nlet p = push(a, 3)\nlet x = pop(a)\nlet empty = pop(a)\npush(a, a)\nprint(a)\nlet m = {}\nm.self = m\nprint(m)',
    );
    expect(globals.get('p')).toEqual(NIL);
    expect(globals.get('x')).toEqual(numberValue(3));
    expect(globals.get('empty')).toEqual(NIL);
    expect(output).toEqual(['[<cycle>]\n', '{self: <cycle>}\n']);
  });
});

describe('standard library', () => {
  it('prints and converts values and exposes native functions as callables', () => {
    const { globals, output } = run(
      'print("hello", 42, false, nil, {x: "a"})\nprint()\nlet a = len("Viper")\nlet b = type([])\nlet c = type(print)\nlet d = str([1, "x"])\nlet e = number("  -4.5e1  ")\nlet f = number(7)',
    );
    expect(output).toEqual(['hello 42 false nil {x: "a"}\n', '\n']);
    expect(globals.get('a')).toEqual(numberValue(5));
    expect(globals.get('b')).toEqual(stringValue('list'));
    expect(globals.get('c')).toEqual(stringValue('function'));
    expect(globals.get('d')).toEqual(stringValue('[1, "x"]'));
    expect(globals.get('e')).toEqual(numberValue(-45));
    expect(globals.get('f')).toEqual(numberValue(7));
    expect(run('let len = 5\nlet x = len').globals.get('x')).toEqual(
      numberValue(5),
    );
    failure('print = nil', 'RuntimeError', 'Cannot assign');
  });

  it.each([
    'number("")',
    'number("no")',
    'number(nil)',
    'len(1)',
    'push({}, 1)',
    'pop()',
    'type(1, 2)',
    'range("3")',
    'map([], 1)',
  ])('rejects invalid arguments %s', (source) =>
    failure(source, 'TypeError', ''),
  );

  it('generates bounded end-exclusive ranges in both directions', () => {
    const { output } = run(
      'print(range(4), range(2, 6), range(5, 0, -2), range(3, 0))',
    );
    expect(output).toEqual(['[0, 1, 2, 3] [2, 3, 4, 5] [5, 3, 1] []\n']);
    failure('range(0, 2, 0)', 'RuntimeError', 'zero');
    failure('range(1 / 0)', 'TypeError', 'finite');
  });

  it('uses closures and the normal call mechanism for callbacks and pipes', () => {
    const { output } = run(
      'fn scale(n) { return fn(x) { return x * n } }\nlet twice = scale(2)\nfn add(a, b) { return a + b }\nlet result = range(5) |> map(twice) |> filter(fn(x) { return x > 3 }) |> reduce(add, 0)\nprint(result)',
    );
    expect(output).toEqual(['18\n']);
    failure('map([1], fn(x, y) { return x })', 'TypeError', 'Expected 2');
    failure(
      'map([1], fn(x) { return missing })',
      'ReferenceError',
      'Undefined variable',
    );
  });

  it('iterates snapshots when callbacks mutate their input', () => {
    const { output } = run(
      'let a = [1, 2]\nlet b = map(a, fn(x) { push(a, 9)\nreturn x * 2 })\nprint(a, b)',
    );
    expect(output).toEqual(['[1, 2, 9, 9] [2, 4]\n']);
  });

  it('enforces collection, range, output, nesting and execution limits', () => {
    failure('[1, 2, 3]', 'ExecutionLimitError', 'Collection size', {
      maxCollectionSize: 2,
    });
    failure(
      'let a = [1]\npush(a, 2)',
      'ExecutionLimitError',
      'Collection size',
      { maxCollectionSize: 1 },
    );
    failure(
      'let m = {a: 1}\nm.b = 2',
      'ExecutionLimitError',
      'Collection size',
      { maxCollectionSize: 1 },
    );
    failure('range(5)', 'ExecutionLimitError', 'Range size', {
      maxRangeSize: 4,
    });
    failure('print("abcd")', 'ExecutionLimitError', 'size limit', {
      maxOutputSize: 4,
    });
    failure('print("a")\nprint("b")', 'ExecutionLimitError', 'size limit', {
      maxOutputSize: 3,
    });
    failure('[[[1]]]', 'ExecutionLimitError', 'nesting', {
      maxNestingDepth: 2,
    });
    failure(
      'let a = []\nlet b = [a]\npush(a, [1])',
      'ExecutionLimitError',
      'nesting',
      { maxNestingDepth: 2 },
    );
    failure(
      'map(range(20), fn(x) { return x })',
      'ExecutionLimitError',
      'Instruction limit',
      { maxInstructions: 25 },
    );
    failure(
      'fn f(x) { return map([x], f) }\nf(1)',
      'StackOverflowError',
      'call depth',
      { maxCallDepth: 5 },
    );
    failure('let x = "abc"\nx += x', 'ExecutionLimitError', 'String size', {
      maxStringSize: 5,
    });
    expect(() => run('', { maxCollectionSize: -1 })).toThrow(RangeError);
  });

  it('isolates output and state across executions', () => {
    expect(run('print(1)').output).toEqual(['1\n']);
    expect(run('').output).toEqual([]);
    expect(run('let x = 2').globals.get('x')).toEqual(numberValue(2));
  });
});
