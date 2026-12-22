# Viper

Viper is a pipe-oriented programming language and browser playground. Phase 1 provides the workspace foundation and an editable source surface. Program execution is planned for later phases.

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

- `packages/core` contains the future language engine and has no runtime dependencies.
- `packages/cli` depends on core and will provide the terminal interface.
- `packages/playground` provides the React and CodeMirror editing surface.

See [the language specification](docs/language-spec.md), [grammar](docs/grammar.ebnf) and [implementation plan](docs/implementation-plan.md).
