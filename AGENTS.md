# Viper Programming Language

- Use TypeScript strict mode and npm workspaces.
- Maintain the core, CLI and playground packages.
- Core has zero runtime dependencies and cannot import browser or Node.js APIs.
- The language specification is the source of truth.
- Test every language change.
- Never use JavaScript eval or new Function for Viper execution.
- Follow the approved 10-phase implementation plan, one approved phase at a time.
- Do not change language syntax without approval.
- Never introduce paid services.
- Preserve existing user files and unrelated changes.
- Report actual test and build results.
- Run npm test, npm run lint and npm run build before completing a phase.
- Do not commit, push or deploy without explicit authorization.

## Git workflow

- After each completed, verified update, commit and push to origin.
- Use short, natural commit messages describing the actual change.
- Avoid conventional commit prefixes and automated or AI attribution.
- Keep commits meaningful and never manufacture activity for achievements.
