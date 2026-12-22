#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { createInterface } from 'node:readline';
import { createExecutionSession } from '@viper/core';
import { formatDiagnostic, type SourceDocument } from './diagnostics.js';
import { ExitCode, runSource } from './runner.js';

const help = `Viper command line

Usage
  viper run <file.vpr>  Execute a Viper program
  viper repl            Start an interactive session
  viper --help          Show this help
  viper --version       Show the CLI version

Run without arguments to start the REPL. Enter :exit to leave.
`;

async function repl(): Promise<number> {
  const session = createExecutionSession();
  const sources = new WeakMap<object, SourceDocument>();
  const terminal = Boolean(process.stdin.isTTY && process.stdout.isTTY);
  const input = createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal,
  });
  let submission = 0;
  input.on('SIGINT', () => {
    if (terminal) process.stdout.write('\n');
    input.close();
  });
  if (terminal) {
    input.setPrompt('viper> ');
    input.prompt();
  }
  try {
    for await (const line of input) {
      if (line.trim() === ':exit' || line.trim() === ':quit') break;
      if (line.trim()) {
        const result = runSource(
          { name: '<repl:' + ++submission + '>', source: line },
          session,
          sources,
        );
        if (result.output) process.stdout.write(result.output);
        if (result.diagnostics) process.stderr.write(result.diagnostics);
      }
      if (terminal) input.prompt();
    }
  } finally {
    input.close();
  }
  return ExitCode.success;
}

async function main(args: string[]): Promise<number> {
  if (args.length === 0 || (args.length === 1 && args[0] === 'repl'))
    return repl();
  if (args.length === 1 && args[0] === '--help') {
    process.stdout.write(help);
    return ExitCode.success;
  }
  if (args.length === 1 && args[0] === '--version') {
    const pkg = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { version: string };
    process.stdout.write(pkg.version + '\n');
    return ExitCode.success;
  }
  if (
    args.length !== 2 ||
    args[0] !== 'run' ||
    extname(args[1] ?? '') !== '.vpr'
  ) {
    process.stderr.write(
      'error: UsageError: Expected viper run <file.vpr>, viper repl, --help or --version\n',
    );
    return ExitCode.usage;
  }
  const name = args[1]!;
  let source: string;
  try {
    source = await readFile(name, 'utf8');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(formatDiagnostic({ category: 'FileError', message }));
    return ExitCode.file;
  }
  const result = runSource({ name, source });
  if (result.output) process.stdout.write(result.output);
  if (result.diagnostics) process.stderr.write(result.diagnostics);
  return result.code;
}

process.exitCode = await main(process.argv.slice(2));
