import { describe, expect, it } from 'vitest';
import { createExecutionSession, parse, tokenize } from '../src/index.js';

function program(source: string) {
  const lexed = tokenize(source);
  expect(lexed.errors).toEqual([]);
  const parsed = parse(lexed.tokens);
  expect(parsed.errors).toEqual([]);
  return parsed.program;
}

describe('execution sessions', () => {
  it('retains bindings and isolates sessions with fresh output per submission', () => {
    const session = createExecutionSession({ maxOutputSize: 3 });
    session.execute(program('let x = 1\nprint(x)'));
    expect(session.output).toEqual(['1\n']);
    expect(session.execute(program('x += 1\nprint(x)')).output).toEqual([
      '2\n',
    ]);
    expect(() => createExecutionSession().execute(program('x'))).toThrow();
  });

  it('retains output before errors and resets the instruction budget', () => {
    const session = createExecutionSession({ maxInstructions: 20 });
    expect(() => session.execute(program('print(1)\nmissing'))).toThrow();
    expect(session.output).toEqual(['1\n']);
    expect(session.execute(program('print(2)')).output).toEqual(['2\n']);
  });

  it('enforces nesting limits across submissions', () => {
    const session = createExecutionSession({ maxNestingDepth: 2 });
    session.execute(program('let a = []\nlet b = [a]'));
    expect(() => session.execute(program('push(a, [1])'))).toThrow('nesting');
  });
});
