# Ghostline — integration status (2026-12-17)

Done: contract tests 14/14 (`npm test`); live v2 reads verified (oracleSigner
`0x150d39d6668087bedd324524c7215d1b7ef5e53A`, token cUSDCMock, nextOrderId 4,
orderMeta 1–3); frontend config key-free in source
(`import.meta.env.VITE_DEMO_ORACLE_KEY ?? ""`), rebuilt WITH env from
`.demo-oracle-key` (key present only in `frontend/dist` bundle, absent from
`frontend/src`; deployer key absent everywhere else); docs placeholders filled
except future URLs/handles; PROOF §§4–6 stale note; license MIT; `.gitignore`
hardened (dist, frontend/dist, .env*, *-key, *.tsbuildinfo).

## Blocked — needs user action, then one retry each

1. **GitHub repo creation**: `create_repository` → 403 "Resource not
   accessible by integration" (Muse GitHub App cannot create repos).
   User: create empty public repo `Velt89/ghostline` (no README), add it
   to the Muse GitHub App selected repositories. Then push the 44-file
   source snapshot in ONE `github push-files` call (manifest: contracts/,
   test/, scripts/, frontend/src + frontend config/lock/index/README, root
   *.md, package.json/lock, hardhat.config.ts, tsconfig.json,
   deployment*.json, .gitignore, LICENSE; exclude node_modules, dist, qa
   PNGs — snapshot push is UTF-8 only — artifacts, cache, key files).
   Local secret check clean (neither key value in any manifest file);
   `run_secret_scanning` needs the repo to exist — run it after push.
2. **Vercel deploy**: `create_project` and `create_deployment` → 403
   "Not authorized: Trying to access resource under scope velt4
   (team_HlDCK9gPlP277ZAxO1c0v9ym). You must re-authenticate to this scope".
   Token refresh did not fix it; no `authorize_team_access` tool is
   advertised. User: re-authorize/reconnect Vercel in Muse connectors
   granting the velt4 team scope. Then ONE `create_deployment` call:
   name `ghostline`, target `production`, inline frontend SOURCE files
   (22 files, ~90KB payload — dist inline is impossible: 6.1MB > 128KB
   single-arg limit; exclude package-lock.json to fit), plus inline
   `.env.production` with `VITE_DEMO_ORACLE_KEY=<testnet mock key>`,
   projectSettings framework vite / build `npm run build` / output `dist` /
   install `npm install`. Verify URL loads (title, root div, JS asset 200),
   then fill `{{DEMO_URL}}` / `https://github.com/Velt89/ghostline` in README/SUBMISSION/
   VIDEO_SCRIPT/X_THREAD and push updated docs.

Approval cards used so far: GitHub create_repository (approved, 403),
GitHub run_secret_scanning (approved, repo-not-found). Vercel attempts
returned structured 403s without a confirmation prompt shown to the agent.

Remaining placeholders after unblock: `{{VIDEO_URL}}`, `{{X_THREAD_URL}}`,
X handles/hashtags (unverified — user confirms before posting).
Browser encrypt/decrypt from a real wallet not yet executed — first user
demo run (dry-run before video recording).

## Update 2026-12-17 — repo pushed, demo live on Cloudflare Pages

Repo https://github.com/Velt89/ghostline pushed (commit 1cb4394).
Vercel scope `velt4` remained blocked after reconnect; user picked
Cloudflare Pages instead. Demo live: https://ghostline-3ly.pages.dev
(Pages project `ghostline`, production deployment 53c6d409, direct
upload of rebuilt dist with mock oracle env; verified HTTP 200, title,
JS asset, contract address in bundle). {{DEMO_URL}} filled in
README/SUBMISSION/X_THREAD/VIDEO_SCRIPT.
