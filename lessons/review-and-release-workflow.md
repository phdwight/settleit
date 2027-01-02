# Always run independent review until accepted, then commit on `develop`, PR into `main`, merge, and tag the release

Whenever a change is ready to ship in this repo, do not stop at local checks or ask before reviewing:

1. **Independent review loop:** Spawn a fresh read-only reviewer subagent to audit the diff (and compiled CSS/HTML output when UI or styling changes). Fix every confirmed finding — critical, moderate, or minor — re-verify (`node --check public/sw.js`, `npm test`, `npm run lint`, `npm run build`), and spawn a fresh reviewer until it explicitly returns **Accept** with zero remaining confirmed issues.
2. **Release via `develop` → `main`:** Fast-forward `develop` to `main` (without losing working-tree changes), commit on `develop`, push `develop`, open a pull request from `develop` into `main`, and merge it with `--merge` (never delete `develop` — it is permanent). Then fast-forward local `main` to `origin/main` and check the triggered GitHub Pages deploy run (see [deploy-github-pages-ci.md](deploy-github-pages-ci.md) for the CI and static-export details).
3. **Cut the release:** once the deploy has succeeded, tag the merge commit on `main` as `vX.Y.Z` (the `version` in `package.json`, bumped in the change per the README's Versioning section), push the tag, and publish a GitHub release with the same name.

Why it matters: independent reviews repeatedly caught real bugs that passed Jest and ESLint (undefined CSS tokens, Tailwind v4 cascade overrides, LightningCSS `color-mix()` fallbacks, contrast dips, and state-machine edge cases), and the repo ships directly from `main` via PRs from `develop` rather than a separate `release` branch.
