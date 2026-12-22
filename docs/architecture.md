# Architecture

## Package boundaries

- `@viper/core` will contain lexical analysis, parsing, AST definitions, resolution,
  interpretation, diagnostics and the standard library. It has no runtime
  dependencies and uses neither Node.js nor browser APIs.
- `@viper/cli` depends on core. It handles file execution,
  the REPL, terminal diagnostics and exit codes.
- `@viper/playground` provides the React and Vite interface and CodeMirror editor.
  Execution uses core in a Web Worker. Cancellation terminates the worker.

Both interfaces use the same language engine. Viper source must never be
translated to JavaScript or executed with eval or new Function. The interpreter
enforces instruction, call-depth, collection and output limits.

## Phase 1

Only package infrastructure and the editable browser shell exist. The core
entry point exports the target language version. The CLI entry point re-exports
that version to verify workspace resolution. No program execution is available.

## Phase 2

Core exports `tokenize(source)`, `TokenType`, token and position types, and
`LexicalError`. The lexer scans source without host APIs. Comments and
whitespace are skipped. Token positions allow a later parser to detect line
breaks between tokens without inserting semicolons in the lexer.

The result contains `tokens` and `errors`. EOF is always the final token.
Each token has its original `lexeme`, an optional decoded `literal`, and
`start` and exclusive `end` positions. Positions use one-based lines and
columns and zero-based UTF-16 offsets. CRLF counts as one newline, as do
standalone CR and LF. A tab advances one column, and each UTF-16 code unit
advances one column.

Errors have category `LexicalError`, a message and a `position`. Invalid
escapes point to the initiating backslash. The scanner skips invalid strings
through their closing quote or the next line break, and continues after
unexpected characters. Unterminated block comments consume the remaining
source. Invalid literals are omitted from the token stream. Consumers must
check `errors` before using the tokens as a valid program.

Number literals follow the decimal grammar. Unsupported numeric suffixes and
malformed decimal forms are reported as errors. A dot followed by an
identifier remains a property-access token.

Token categories include punctuation, operators, numbers, strings, identifiers,
the exact case-sensitive Viper keywords and EOF. Native names such as `print`
remain identifiers.

## Phase 3

The core exports parse(tokens), returning a Program and ParserError array.
Pass the complete lexer token stream including EOF and check lexer errors
first. An invalid token stream without exactly one final EOF is an API
contract violation and throws TypeError.

The AST uses discriminated unions for declarations, statements and
expressions. Every node has a location with inclusive start and exclusive
end positions. The program spans the entire source. Grouping expressions
preserve parentheses, and pipes retain their own left-associated nodes.
Binary nodes represent arithmetic, comparison and short-circuit operators
using the lexer token type.

Recursive descent follows the precedence levels in the language specification.
The parser consumes continuing operators and call suffixes across lines.
Statement terminators use token line positions, closing braces and EOF.
A newline after return always ends that statement.

Parser errors carry a SyntaxError category, message, token, line and column.
Recovery skips malformed statements to a boundary and resumes where possible,
including inside blocks. The returned tree may be partial when errors exist.
Recursive nesting is bounded to protect the host stack. Callable checks,
scope checks and execution remain the responsibility of later phases.

## Phase 4

Core provides tagged primitive values, ViperRuntimeError diagnostics and
evaluateExpression(expression, options). The evaluator walks the existing AST
using an explicit frame stack. Each visited expression consumes one instruction
from the configurable maxInstructions budget, which defaults to 100,000.
Short-circuited operands consume no instructions.

This API evaluates primitive expressions only. Identifiers, assignments,
calls, access expressions, collections, functions and pipes report an explicit
runtime error if evaluated. No statement execution or environment is provided.
Numbers use JavaScript double arithmetic, including infinities and NaN
for division by zero. Remainder uses truncation toward zero, preserving the
dividend's sign. Ordering comparisons require two numbers. Addition accepts
two numbers or two strings. Equality compares primitive values without
coercion; NaN is unequal to itself and signed zeros compare equal.

## Phase 5

executeProgram(program, options) executes a parsed program in a fresh
environment and returns a snapshot of its global bindings. Each environment
owns its bindings and resolves names through its parent. Blocks create child
scopes; a for loop creates a scope for its initializer and clauses. Declarations
in a block remain local to that block.

A let declaration without an initializer starts at nil. A const declaration
requires an initializer at execution time. Duplicate declarations, writes to
constants and loop control outside a loop produce runtime diagnostics.
Undefined names produce ReferenceError.

The statement interpreter shares an instruction budget with expression
evaluation. Loop iterations consume instructions even when their bodies are
empty. Break exits the nearest loop, and continue runs the increment of a
for loop before the next condition check. Functions, returns, collections,
calls and pipes were deferred at that phase.

## Phase 6

Named functions are registered when their declarations execute and have
immutable bindings. Anonymous functions and named declarations create
first-class function values that retain the defining environment. Calls
create a child of that environment, bind mutable parameters and execute the
body. Closures share captured bindings and separate calls create separate
scopes. Functions without a return produce nil.

The statement interpreter propagates a dedicated return flow through blocks
and loops. Each invocation consumes its own return flow and has its own loop
depth. The expression evaluator yields call requests to an explicit runtime
call stack. This keeps Viper recursion independent of the host call stack.
The configurable maxCallDepth defaults to 256 and all calls share the
execution budget.

Pipes evaluate the left operand first and once. A call-shaped right operand
supplies the callable and explicit arguments, with the left value inserted
first. Other right operands are evaluated as callable values. Chained pipes
follow the left-associated AST.

## Phase 7

Lists and maps retain private mutable storage and use reference identity.
Index and property access share validation and assignment logic. The runtime
tracks collection references to validate nesting after mutations, including
mutations to collections held by other collections. Cycles are supported
and appear as <cycle> during formatting.

Native functions are immutable bindings in a parent environment. They use
the same call stack as Viper functions, and functional utilities yield
callback requests through that stack. Callback iteration uses a snapshot.
Each execution captures print output in the result's output array.

Execution options configure maxCollectionSize (10,000), maxRangeSize
(10,000), maxOutputSize (100,000 UTF-16 code units), maxStringSize
(1,000,000), and maxNestingDepth (128, maximum 256). Instruction and call-depth
limits also apply to native work and callbacks. Collection traversal and
range generation consume instructions.

## Phase 8

The CLI reads UTF-8 files and passes source through the core lexer, parser
and interpreter. It formats core diagnostics with one-based source locations
and a caret. Terminal formatting and process exit codes stay in the CLI.

The REPL uses createExecutionSession to retain a lexical environment between
submissions. Each submission receives a fresh instruction and output budget,
while collection tracking persists for the session. Source positions are
associated with their original submissions so errors in earlier closures
can show the correct context. Submissions are single-line and do not echo
expression results. Execution before a runtime error may retain changes.

The CLI uses exit codes 0 for success, 64 for usage, 65 for lexical or syntax
errors, 66 for file access and 70 for runtime errors.

## Phase 9

The React playground owns editor and output state. CodeMirror provides
editing, highlighting, history and diagnostic navigation. An execution
controller creates a dedicated module worker for each run. The worker calls
the same core lexer, parser and interpreter used by the CLI and returns
structured diagnostics and captured output. Stopping or replacing a run
terminates the worker; late messages are ignored.

The worker bounds source size and caps requested execution options at the
playground limits. The UI loads bundled examples, opens and downloads source
files, and encodes shared programs in a bounded URL fragment. Shared source
is treated as untrusted and requires an explicit run.

## Phase 10

The editor loads as a separate JavaScript chunk. The Pages build uses the
`/viper/` base path, including for the worker and its assets. Local development
uses the root path. CI validates the workspace on Linux and Windows.

The Pages workflow validates and builds before deploying. It runs only when
manually dispatched from main with confirmation. See [release preparation](release.md)
for configuration and approval steps.
