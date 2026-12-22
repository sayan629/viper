# VIPER — Product Requirements Document

**Project:** Viper Programming Language and Web Playground  
**Extension:** `.vpr`  
**Version:** 1.0  
**Implementation:** TypeScript  
**Architecture:** Language Core + CLI + Web Playground  
**License:** MIT

## 1. Product Vision

Viper is a lightweight, dynamically typed, general-purpose interpreted programming language designed to provide expressive syntax and a developer-friendly programming experience.

Its defining feature is a native pipe operator (`|>`) that enables readable function composition and data transformation.

The project will include:
- A custom lexer and parser.
- A custom Abstract Syntax Tree.
- A tree-walking interpreter.
- Lexical environments and closures.
- A built-in standard library.
- A terminal-based CLI.
- A browser-based interactive playground.
- Syntax highlighting and useful error diagnostics.
- Automated tests and continuous integration.

## 2. Objectives

1. Design a programming language with a distinct identity.
2. Implement a complete language execution pipeline.
3. Support variables, expressions, functions, closures and control flow.
4. Implement the pipe operator as a first-class language feature.
5. Build a safe browser execution environment.
6. Provide a CLI for executing `.vpr` files.
7. Create an accessible and responsive web playground.
8. Maintain a dependency-light, testable architecture.

## 3. Target Users

- Programming language learners.
- Developers interested in compiler and interpreter design.
- Students learning programming language fundamentals.
- Developers experimenting with functional programming.
- Users who want to experiment with Viper through a browser.

## 4. Functional Requirements

### FR-01: Language Syntax
Support:
- Variables using `let` and `const`.
- Numbers, strings, booleans and nil.
- Arithmetic and comparison operations.
- Logical operators.
- Lists and maps.
- Functions and return statements.
- If/else conditions.
- While and for loops.
- Lexical scopes.
- Closures.
- Comments.
- Native pipe operator.

### FR-02: Lexer
- Tokenize all supported syntax.
- Track line and column information.
- Support string escape sequences.
- Handle comments.
- Report invalid characters and unterminated strings.

### FR-03: Parser
- Build an AST from tokens.
- Implement correct operator precedence.
- Support expression and statement parsing.
- Provide multiple syntax diagnostics where possible.
- Recover from suitable syntax errors.

### FR-04: Interpreter
- Evaluate AST nodes.
- Manage environments and variable scopes.
- Support function calls and closures.
- Enforce runtime type rules.
- Produce predictable runtime errors.
- Enforce execution and recursion limits.

### FR-05: Pipe Operator
- Implement `|>` with clearly defined precedence and evaluation order.
- Pass the left-hand value as the first argument to the right-hand function call.
- Support chaining.
- Preserve source locations for diagnostics.

### FR-06: Standard Library
Provide:
- print
- len
- type
- range
- map
- filter
- reduce
- push
- pop
- str
- number

### FR-07: CLI
- Run `.vpr` files.
- Support an interactive REPL.
- Display program output.
- Report lexical, syntax and runtime errors.
- Return appropriate process exit codes.

### FR-08: Web Playground
- Code editor.
- Run button.
- Stop button.
- Output console.
- Error display.
- Example program selector.
- Clear output.
- Reset editor.
- Shareable program URL.
- Syntax highlighting.
- Responsive layout.

### FR-09: Execution Safety
- Execute programs inside a Web Worker.
- Enforce instruction limits.
- Enforce call-depth limits.
- Support cancellation by terminating the worker.
- Never expose browser or Node.js APIs to Viper programs.
- Prevent access to the host environment.

### FR-10: Testing
- Unit tests for lexer and parser.
- Interpreter tests.
- Standard library tests.
- Pipe operator tests.
- CLI integration tests.
- Playground execution tests.

## 5. Non-Functional Requirements

- TypeScript strict mode.
- Modular architecture.
- No runtime dependencies in the core package.
- Deterministic execution within configured limits.
- Useful source-location diagnostics.
- No database.
- No paid infrastructure.
- Build and test through GitHub Actions.
- Maintainable documentation.

## 6. Technical Architecture

Three principal packages:

1. `packages/core` — language implementation.
2. `packages/cli` — terminal execution interface.
3. `packages/playground` — browser interface.

The core package must remain independent of browser APIs.

## 7. Out of Scope for Version 1

- Static type checking.
- Bytecode compilation.
- Native machine-code compilation.
- Networking and filesystem access from Viper programs.
- Database integration.
- Package registry.
- Multi-user collaboration.
- AI-generated code features.
- Production server-side execution.

## 8. Success Criteria

Viper 1.0 is successful when:
- Valid `.vpr` programs execute correctly.
- Invalid programs produce useful diagnostics.
- Variables and lexical scopes work correctly.
- Functions and closures work correctly.
- Pipe expressions evaluate correctly.
- Standard library functions pass tests.
- CLI execution works.
- Browser execution works without freezing the page.
- Example programs pass automated tests.
- The playground builds and deploys successfully.

## 9. Release Strategy

**Version 0.1:** Lexer and parser.

**Version 0.2:** Interpreter and expressions.

**Version 0.3:** Variables, control flow and functions.

**Version 0.4:** Pipe operator and standard library.

**Version 0.5:** CLI.

**Version 1.0:** Complete browser playground and stable documented language specification.