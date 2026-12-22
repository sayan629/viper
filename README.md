# Viper

Viper is a pipe-oriented programming language and browser playground. The core supports parsing and execution with lexical closures, collections, pipes and a standard library.

## Development

Use Node.js 24 and npm.

```sh
npm ci
npm test
npm run lint
npm run build
npm run dev
```

The playground development server prints its local URL.

## Packages

- `packages/core` contains the language engine and has no runtime dependencies.
- `packages/cli` depends on core and provides the terminal interface.
- `packages/playground` provides the React and CodeMirror editing surface.

See [the language specification](docs/language-spec.md), [grammar](docs/grammar.ebnf) and [implementation plan](docs/implementation-plan.md).

## Lexer API

After building core, import \`tokenize\` from \`@viper/core\` in a workspace
consumer. It returns \`{ tokens, errors }\` and always includes a final EOF
token. Check \`errors\` before treating the tokens as valid. See
[architecture](docs/architecture.md#phase-2) for source positions and recovery.

## Parser API

Pass the tokens from tokenize(source) to parse(tokens) after checking lexer
errors. The result contains a Program and an errors array. Syntax errors may
leave a partial tree. See the Phase 3 section of the architecture guide for
locations and recovery.

## Execution API

After checking the errors returned by tokenize and parse, pass the parsed
program to executeProgram(program, options). The result contains global
bindings and captured print output as an array of newline-terminated strings.
See [architecture](docs/architecture.md#phase-7) for resource options.

## CLI

From the repository root, run `npm ci` and `npm run build`. The workspace
provides the `viper` npm binary. For a command that builds the core and CLI
before running, use `npm run viper -- <arguments>`.

~~~sh
npm run viper -- --help
npm run viper -- --version
npm run viper -- run docs/examples/closures.vpr
npm run viper -- repl
~~~

After building, `npm exec -- viper --help` also invokes the binary.
Running `viper` without arguments starts the REPL. Enter one complete
statement or expression per line. Bindings and functions persist, and errors
allow the next submission to run. Use `:exit` or `:quit` to leave. EOF and
Ctrl+C end the session. Expressions are evaluated without automatic echo.
Use `print` to display a value. Multiline submissions are not supported.

Exit codes are 0 for success, 64 for usage errors, 65 for lexical or syntax
errors, 66 for file access errors and 70 for runtime errors. Diagnostics go
to stderr and include the file, line, column and a source pointer when
available. Program output goes to stdout, including output captured before
a runtime error.

## Browser playground

Run `npm run dev` and open the local URL printed by Vite. The editor supports
Viper syntax highlighting, examples, opening and downloading .vpr files,
reset, and share links. Run with the button or Ctrl/Cmd+Enter. Stop terminates
the active worker. Select a diagnostic to navigate to its source.

Execution uses the core interpreter in a dedicated Web Worker. Output is
captured until execution finishes or a runtime error occurs. Shared links
encode source in the URL fragment and never run it automatically. Links are
limited to 12,000 UTF-8 bytes. The playground limits source size to 100,000
UTF-16 code units and applies core execution limits. No backend is required.
