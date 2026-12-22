import { describe, expect, it } from 'vitest';
import { runViper } from '../src/execution';
import {
  ExecutionController,
  type ExecutionEvent,
  type ExecutionWorker,
} from '../src/execution-controller';
import { MAX_SOURCE_LENGTH, type ExecutionRequest } from '../src/protocol';
import { decodeShare, encodeShare } from '../src/share';
import { examples } from '../src/examples';

describe('worker execution', () => {
  it('runs core programs with captured output and closures', () => {
    const result = runViper({
      source: 'fn twice(x) { return x * 2 }\nprint(range(3) |> map(twice))',
    });
    expect(result).toEqual({ output: ['[0, 2, 4]\n'], diagnostics: [] });
  });

  it.each([
    ['"bad\\q"', 'LexicalError', 1, 5],
    ['let x = ;', 'SyntaxError', 1, 9],
    ['let x = 1\nprint(missing)', 'ReferenceError', 2, 7],
    ['1 + "x"', 'TypeError', 1, 1],
  ])(
    'returns structured diagnostics for %s',
    (source, category, line, column) => {
      const result = runViper({ source });
      expect(result.diagnostics[0]).toMatchObject({ category, line, column });
    },
  );

  it('retains output before a runtime error', () => {
    const result = runViper({ source: 'print(1)\nmissing' });
    expect(result.output).toEqual(['1\n']);
    expect(result.diagnostics[0]?.category).toBe('ReferenceError');
  });

  it('enforces source and execution limits', () => {
    expect(
      runViper({ source: 'x'.repeat(MAX_SOURCE_LENGTH + 1) }).diagnostics[0]
        ?.category,
    ).toBe('ExecutionLimitError');
    expect(
      runViper({ source: 'while (true) {}', options: { maxInstructions: 10 } })
        .diagnostics[0]?.category,
    ).toBe('ExecutionLimitError');
    expect(
      runViper({ source: 'range(4)', options: { maxRangeSize: 3 } })
        .diagnostics[0]?.category,
    ).toBe('ExecutionLimitError');
    expect(
      runViper({ source: 'print("long")', options: { maxOutputSize: 2 } })
        .diagnostics[0]?.category,
    ).toBe('ExecutionLimitError');
  });

  it('runs all bundled examples', () => {
    expect(examples).toHaveLength(9);
    for (const example of examples)
      expect(
        runViper({ source: example.source }).diagnostics,
        example.id,
      ).toEqual([]);
  });
});

class FakeWorker implements ExecutionWorker {
  onmessage: ExecutionWorker['onmessage'] = null;
  onerror: ExecutionWorker['onerror'] = null;
  sent: ExecutionRequest[] = [];
  terminated = false;
  postMessage(message: ExecutionRequest) {
    this.sent.push(message);
  }
  terminate() {
    this.terminated = true;
  }
}

describe('execution controller', () => {
  it('terminates stopped workers and ignores late messages', () => {
    const events: ExecutionEvent[] = [];
    const workers: FakeWorker[] = [];
    const controller = new ExecutionController(
      (event) => events.push(event),
      () => {
        const worker = new FakeWorker();
        workers.push(worker);
        return worker;
      },
    );
    controller.run({ source: 'while (true) {}' });
    const old = workers[0]!;
    const late = old.onmessage!;
    controller.stop();
    expect(old.terminated).toBe(true);
    controller.run({ source: 'print(1)' });
    late({ data: { output: ['stale'], diagnostics: [] } } as MessageEvent);
    workers[1]!.onmessage!({
      data: { output: ['1\n'], diagnostics: [] },
    } as MessageEvent);
    expect(events.map((event) => event.type)).toEqual([
      'running',
      'stopped',
      'running',
      'finished',
    ]);
    expect(workers[1]!.terminated).toBe(true);
  });

  it('cleans up worker failures', () => {
    const events: ExecutionEvent[] = [];
    const worker = new FakeWorker();
    const controller = new ExecutionController(
      (event) => events.push(event),
      () => worker,
    );
    controller.run({ source: '' });
    worker.onerror!({} as ErrorEvent);
    expect(worker.terminated).toBe(true);
    expect(events.at(-1)?.type).toBe('failed');
    const unavailable = new ExecutionController(
      (event) => events.push(event),
      () => {
        throw new Error();
      },
    );
    unavailable.run({ source: '' });
    expect(events.at(-1)?.type).toBe('failed');
  });
});

describe('shared programs', () => {
  it('round-trips Unicode without executing it', () => {
    const source = 'print("\u4e16\u754c \ud83d\udc0d")\n';
    expect(decodeShare(encodeShare(source))).toBe(source);
    expect(decodeShare('#other')).toBeNull();
  });

  it('rejects malformed and oversized links', () => {
    expect(() => decodeShare('#code=%%%')).toThrow();
    expect(() => decodeShare('#code=_w')).toThrow();
    expect(() => encodeShare('x'.repeat(12_001))).toThrow();
  });
});
