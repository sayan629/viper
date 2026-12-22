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
- `packages/cli` depends on core and will provide the terminal interface.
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
