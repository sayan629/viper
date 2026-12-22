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
