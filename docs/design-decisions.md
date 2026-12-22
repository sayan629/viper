# Design decisions

- Use TypeScript strict mode and npm workspaces for the three packages.
- Keep core independent of host APIs and runtime dependencies.
- Use React, Vite, CodeMirror 6 and Tailwind CSS for the playground.
- Use Vitest, ESLint and Prettier for tests, linting and formatting.
- Use GitHub Actions for verification. Deployment is reserved for Phase 10.
- Keep language decisions in the language specification and formal grammar.
