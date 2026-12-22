import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const main = resolve('packages/cli/dist/main.js');
let directory: string;

beforeAll(() => {
  const tsc = require.resolve('typescript/bin/tsc');
  execFileSync(process.execPath, [tsc, '-p', 'packages/core/tsconfig.json']);
  execFileSync(process.execPath, [tsc, '-p', 'packages/cli/tsconfig.json']);
  directory = mkdtempSync(join(tmpdir(), 'viper-cli-'));
}, 60_000);

afterAll(() => {
  if (directory) rmSync(directory, { recursive: true, force: true });
});

function cli(args: string[], input = '') {
  return spawnSync(process.execPath, [main, ...args], {
    encoding: 'utf8',
    input,
    cwd: directory,
  });
}
function file(source: string) {
  const path = join(directory, 'program.vpr');
  writeFileSync(path, source, 'utf8');
  return path;
}

describe('CLI commands', () => {
  it('shows help and the package version', () => {
    expect(cli(['--help'])).toMatchObject({
      status: 0,
      stdout: expect.stringContaining('viper run'),
    });
    const pkg = require('../package.json') as { version: string };
    expect(cli(['--version'])).toMatchObject({
      status: 0,
      stdout: pkg.version + '\n',
    });
  });

  it.each([['unknown'], ['run'], ['run', 'x.txt'], ['--help', 'extra']])(
    'rejects invalid arguments %s',
    (...args) => {
      const result = cli(args);
      expect(result.status).toBe(64);
      expect(result.stderr).toContain('UsageError');
    },
  );

  it('reports file access failures separately', () => {
    const result = cli(['run', 'missing.vpr']);
    expect(result.status).toBe(66);
    expect(result.stderr).toContain('FileError');
    expect(result.stderr).toContain('missing.vpr');
  });
});

describe('file execution', () => {
  it('runs all nine documented examples', () => {
    const examples = resolve('docs/examples');
    const files = readdirSync(examples).filter((name) => name.endsWith('.vpr'));
    expect(files).toHaveLength(9);
    for (const name of files) {
      const result = cli(['run', join(examples, name)]);
      expect(result.status, name).toBe(0);
      expect(result.stderr, name).toBe('');
      expect(result.stdout, name).not.toBe('');
    }
  });

  it('runs empty and Unicode files', () => {
    expect(cli(['run', file('')])).toMatchObject({
      status: 0,
      stdout: '',
      stderr: '',
    });
    expect(cli(['run', file('print("Hello, \u4e16\u754c")')])).toMatchObject({
      status: 0,
      stdout: 'Hello, \u4e16\u754c\n',
      stderr: '',
    });
  });

  it('runs scopes, closures, pipes, collections and standard library', () => {
    const result = cli([
      'run',
      file(
        'fn make(n) { return fn(x) { return x + n } }\nlet add = make(2)\nlet xs = range(3) |> map(add)\nlet m = {items: xs}\nprint(m.items, len(xs))',
      ),
    ]);
    expect(result).toMatchObject({
      status: 0,
      stdout: '[2, 3, 4] 3\n',
      stderr: '',
    });
  });

  it('reports lexical and syntax errors with source context', () => {
    const lexical = cli(['run', file('let x = "bad\\q"')]);
    expect(lexical.status).toBe(65);
    expect(lexical.stderr).toContain('LexicalError');
    expect(lexical.stderr).toContain('program.vpr:1:13');
    expect(lexical.stderr).toContain('^');
    const syntax = cli(['run', file('let x = ;')]);
    expect(syntax.status).toBe(65);
    expect(syntax.stderr).toContain('SyntaxError');
    expect(syntax.stderr).toContain('let x = ;');
  });

  it.each([
    ['print(total)', 'ReferenceError'],
    ['const x = 1\nx = 2', 'RuntimeError'],
    ['1 + "x"', 'TypeError'],
    ['fn f(x) {}\nf()', 'TypeError'],
    ['let a = [1]\na[2]', 'RuntimeError'],
    ['while (true) {}', 'ExecutionLimitError'],
    ['fn f() { return f() }\nf()', 'StackOverflowError'],
  ])('reports runtime errors for %s', (source, category) => {
    const result = cli(['run', file(source)]);
    expect(result.status).toBe(70);
    expect(result.stderr).toContain(category);
    expect(result.stderr).toContain('program.vpr:');
    expect(result.stderr).toContain('^');
    expect(result.stderr).not.toContain('at Object.');
  });

  it('preserves output emitted before a runtime error', () => {
    const result = cli(['run', file('print("before")\nmissing')]);
    expect(result.status).toBe(70);
    expect(result.stdout).toBe('before\n');
    expect(result.stderr).toContain('ReferenceError');
  });

  it('preserves precise runtime spans', () => {
    const result = cli(['run', file('let x = 1\r\n  print(total)')]);
    expect(result.stderr).toContain('program.vpr:2:9');
    expect(result.stderr).toContain('^^^^^');
  });
});

describe('REPL', () => {
  it('persists bindings and closures, recovers from errors and exits', () => {
    const result = cli(
      ['repl'],
      'let x = 2\nfn f(n) { return x + n }\nprint(f(3))\nmissing\nx = 7\nprint(f(1))\n:exit\nprint(99)\n',
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('5\n8\n');
    expect(result.stderr).toContain('ReferenceError');
  });

  it('highlights the original submission for errors inside a closure', () => {
    const result = cli([], 'fn f() { return missing }\nf()\n');
    expect(result.status).toBe(0);
    expect(result.stderr).toContain('<repl:1>:1:');
    expect(result.stderr).toContain('fn f() { return missing }');
  });
});
