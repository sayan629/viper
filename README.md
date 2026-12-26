# Viper

Viper is a dynamically typed, interpreted programming language with a native pipe operator. It includes a terminal CLI and a browser playground powered by the same language engine.

## Getting started

Install Node.js 24 and npm, then clone the repository.

```sh
git clone https://github.com/sayan629/viper.git
cd viper
npm ci
npm run build
```

Run a program from the repository root.

```sh
node packages/cli/bin/viper.js run docs/examples/hello-world.vpr
node packages/cli/bin/viper.js --help
node packages/cli/bin/viper.js --version
```

The workspace command `npm run viper -- run docs/examples/hello-world.vpr` builds the engine and CLI before running. The CLI and core are prepared as separate npm packages. They have not been published. Publishing requires access to the `@viper` scope and explicit release approval.

## REPL

Run `node packages/cli/bin/viper.js repl` after building. Enter one statement per line. Bindings and functions persist between submissions. Use `print` to display a value and `:exit` or `:quit` to leave. Multiline submissions are not supported.

## Playground

Run `npm run dev` and open the URL printed by Vite. The editor and output appear side by side on desktop and stack on smaller screens. Drag the divider or use its arrow keys to resize the panes.

Choose an example above the editor, run with Ctrl/Cmd+Enter, or stop an active run. Select a diagnostic to navigate to its location. The menu above the output contains file, reset and clear actions. Use the share button to create a bounded URL fragment. Shared programs never run automatically.

Execution happens in a dedicated Web Worker. Output is returned when execution finishes or encounters a runtime error. Stopping terminates the worker. The playground requires no backend.

## Language overview

Viper supports numbers, strings, booleans, nil, mutable lists and maps, lexical scopes, functions, closures, conditionals and loops.

```viper
let numbers = [1, 2, 3, 4]
const factor = 2
let result = numbers
    |> map(fn(x) { return x * factor })
    |> filter(fn(x) { return x > 4 })
print(result)
```

The pipe evaluates its left operand once and passes it as the first argument to the callable on the right. For example, `5 |> add(10)` calls `add(5, 10)`.

```viper
fn counter() {
    let count = 0
    return fn() {
        count += 1
        return count
    }
}
let next = counter()
print(next(), next())
let user = {name: "Viper", active: true}
print(user.name)
```

See the [language specification](docs/language-spec.md), [formal grammar](docs/grammar.ebnf) and [nine example programs](docs/examples).

## Standard library

| Function                                  | Behavior                                                 |
| ----------------------------------------- | -------------------------------------------------------- |
| `print(...)`                              | Writes space-separated values and a newline, returns nil |
| `len(value)`                              | Length of a list, map or string                          |
| `type(value)`                             | Runtime type name                                        |
| `str(value)`                              | String representation                                    |
| `number(value)`                           | Number or conversion from a numeric string               |
| `range(stop)`, `range(start, stop, step)` | End-exclusive list of numbers, with default step 1       |
| `push(list, value)`, `pop(list)`          | Append or remove the last item                           |
| `map(list, fn)`, `filter(list, fn)`       | Transform or select items                                |
| `reduce(list, fn, initial)`               | Fold items into an accumulator                           |

`range(start, stop)` is also supported. Callbacks iterate over a snapshot of the input list. Built-ins can be shadowed by local declarations.

## Safety and diagnostics

The interpreter enforces configurable instruction, call-depth, collection, range, nesting, string and output limits. The playground caps these limits and source size. Viper programs have no filesystem or network access. The CLI reports source locations to stderr and uses exit codes 0 for success, 64 for usage, 65 for lexical or syntax errors, 66 for file errors and 70 for runtime errors.

## Development

```sh
npm test
npm run lint
npm run build
```

The core has no runtime dependencies and contains the lexer, parser, AST and interpreter. The CLI handles terminal I/O and diagnostics. The playground uses React, Vite, Tailwind CSS and CodeMirror 6, and runs core in a worker. See [architecture](docs/architecture.md) and [design decisions](docs/design-decisions.md).

Contribute through a feature branch and pull request. Add tests for behavior changes, keep the specification authoritative, and run the validation commands above.

## License

[MIT](LICENSE)
