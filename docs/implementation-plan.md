# Implementation plan

Work one approved phase at a time. Each phase requires tests, lint and build
validation before completion. Approval is required before starting the next
phase.

1. Project foundation and monorepo setup.
2. Lexer and tokenization.
3. Parser and AST.
4. Expression evaluation.
5. Variables, scope and control flow.
6. Functions, closures and pipe execution.
7. Data structures and standard library.
8. CLI and REPL.
9. Browser execution and playground features.
10. Deployment and release validation.

The language specification and grammar govern syntax. Later phases must preserve
the shared core and execution safety requirements. Phase 5 does not authorize
work on any later phase.

Phase 10 prepares release packaging and a manually triggered Pages deployment. Public deployment and npm publication require explicit approval.
