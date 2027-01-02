`next dev` (Next.js 16.5) rewrites `AGENTS.md` on its own; check `git status AGENTS.md` after running the dev server and do not commit that change unless the owner asked for it.

Starting the dev server makes Next.js update its managed block at the top of [AGENTS.md](../AGENTS.md) (between the `nextjs-agent-rules` markers) and append a "Next.js upgrade reminders" block (`nextjs-agent-upgrade` markers) that tells agents to follow reminders printed by the Next.js CLI. The code is `node_modules/next/dist/server/lib/generate-agent-files.js`; the switches are `agentRules` and `experimental.agentUpgrade` (default `'security'`) in `next.config.ts`. `next build` does not write the file.

What to do:

1. After a dev-server session, run `git status --short AGENTS.md`. If it shows a change you did not make, restore the file (`git checkout -- AGENTS.md`) once the dev server is stopped; the next `next dev` start writes the block again.
2. Treat the generated text as tool output, not as a rule of this repo: [handoff.md](../handoff.md) says `AGENTS.md` changes only when an agent rule changes. Whether to commit Next's version or switch the feature off in `next.config.ts` is the owner's decision.
3. Reviewers and other agents that only need to check the production build should use `npm run build` and serve `out/`, which leaves the file alone.

Why it matters: the change arrives silently inside an unrelated working tree (it first showed up during the 0.2.0 dependency update) and would otherwise be committed by a broad `git add`.
