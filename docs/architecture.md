# Architecture

## Package boundaries

- `@viper/core` will contain lexical analysis, parsing, AST definitions, resolution,
  interpretation, diagnostics and the standard library. It has no runtime
  dependencies and uses neither Node.js nor browser APIs.
- `@viper/cli` depends on core. Its future responsibilities include file execution,
  the REPL, terminal diagnostics and exit codes.
- `@viper/playground` provides the React and Vite interface and CodeMirror editor.
  Future execution will use core in a Web Worker. Cancellation will terminate
  the worker.

Both interfaces will use the same language engine. Viper source must never be
translated to JavaScript or executed with eval or new Function. The interpreter
will enforce instruction, call-depth, collection and output limits.

## Phase 1

Only package infrastructure and the editable browser shell exist. The core
entry point exports the target language version. The CLI entry point re-exports
that version to verify workspace resolution. No program execution is available.
