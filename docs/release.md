# Release preparation

## Validate locally

Use Node.js 24 and run `npm ci`, `npm test`, `npm run lint` and `npm run build`.
The CI workflow runs these checks on Linux and Windows. The language examples
are exercised by both the CLI and playground tests.

To inspect distributable packages after building, run

```sh
npm pack --workspace @viper/core --dry-run
npm pack --workspace @viper/cli --dry-run
```

The CLI depends on the matching core version. Before any approved publication,
verify ownership of the npm scope and publish core before CLI. No workflow
publishes npm packages.

## GitHub Pages

The deployment workflow is manual. After reviewing and merging the release PR,
and only after approving public deployment, follow these steps.

1. Open the repository's **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Open **Actions → Deploy playground → Run workflow**.
4. Select `main`, enable the confirmation input and run the workflow.
5. Wait for the build and deployment jobs to succeed. Open the deployment URL
   shown by the job and verify the editor, example selection and execution.

The workflow grants Pages and identity-token write permissions only to the
deployment job. Repository or organization policies may require an environment
approval. The build uses `VIPER_PAGES=true` to set the Vite base path to
`/viper/`. For local subpath validation, set that variable for
`npm run build` and serve the playground with Vite preview. Normal builds and
development use the root path.

The playground uses URL fragments for shared programs and has no server-side
routes. Refreshing the project root and shared links should work on Pages.
