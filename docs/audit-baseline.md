# Audit baseline

Captured 2026-09-04 before implementation.

## Preserved worktree state

- Branch: `main`, tracking `origin/main`.
- Pre-existing changes: `README.md` modified and `PLAN.md` untracked.
- `README.md` is an encoding-sensitive binary Git diff. Its complete pre-build patch SHA-256 is `3da41230c4655b1c004013979d1e3541e49247d60dec5d35c78c2c095ac1d7ce`.
- The build must retain the user's README content and must not commit, push, or deploy without separate approval.

## Supabase baseline

- Configured host: `xobkoeuvaglnfbzmqpss.supabase.co`.
- `Resolve-DnsName xobkoeuvaglnfbzmqpss.supabase.co`: exit 0; two addresses returned.
- Authenticated `GET /rest/v1/`: HTTP 200.
- Exposed REST relations: none.
- Probes for legacy `rooms`, `players`, and `game_actions`: HTTP 404.
- Local `supabase/schema.sql` describes the prototype `rooms`, `players`, and `actions` tables, but those relations are not exposed by the configured remote project.
- No Supabase CLI executable was present on PATH.

No keys, tokens, cards, names, or participant identifiers are recorded here.

## Baseline command log

| Command | Exit | Useful result |
| --- | ---: | --- |
| `git status --short --branch` | 0 | `main...origin/main`; `README.md` modified; `PLAN.md` untracked. |
| `npm ls --depth=0` | 0 | Declared dependencies present; five transitive packages reported extraneous in the existing install. |
| `npx tsc --noEmit` | 0 | TypeScript baseline passed. |
| `npm run lint` | 1 | Reproduced 6 errors and 6 warnings in the home page, room page, showdown/community components, and legacy engine. |
| `npm run build` | 0 | Next.js 16.2.4 production build passed; `/`, `/create`, `/join`, and `/room/[id]` built. |
| `npm audit --omit=dev` | 1 | Five high-severity findings affecting `nanoid`, Next.js, PostCSS, Sharp, and `ws`; audit suggested dependency upgrades. |

Baseline failures are evidence to fix in the owning plan steps, not waived checks.

## Phase 0 and pure-engine verification

| Command | Exit | Useful result |
| --- | ---: | --- |
| `npm ci` | 0 | Installed exactly 751 locked packages. |
| `npm run lint` | 0 | Zero errors and zero warnings after behavior-neutral baseline cleanup. |
| `npm run typecheck` | 0 | New test spine and pure engine typechecked. |
| `npm test -- --run` | 0 | 13 files and 73 tests passed, including all eight pre-change regression reproductions. |
| `npm run test:unit -- property --reporter=verbose` | 0 | 500 complete hands for each size 2–6 and 10,000 invalid commands passed with invariants and no mutation counterexample. |
| `npm run test:poker-exhaustive` | 0 | All 2,598,960 five-card combinations matched canonical category counts in 70.90 seconds. |
| `npm run build` | 0 | Next.js production build passed after the test and engine additions. |

## Phase 2 environment note

- The project-local Supabase CLI is version 2.116.0.
- Docker Desktop 4.68.0 was started for a disposable Supabase database but crashed before its engine became available. Its host log reports an inference-manager failure involving the `dockerInference` runtime endpoint.
- Docker AI was temporarily disabled in `settings-store.json` as a narrow diagnostic, Docker was restarted, and the same crash recurred. The setting was restored to its exact original value (`true`). No factory reset, update, container deletion, or Docker data deletion was attempted.
- The resumed remote Supabase dashboard reports the `Poker` project healthy in West EU (Ireland), with no migrations recorded. The migration is prepared but has not been run.

## Resolution of the README note (8 September 2026)

The "encoding-sensitive binary Git diff" recorded above was a stray
`#   p u b - p o k e r` line in UTF-16, written by a PowerShell redirect at the
time the repository was created. The working copy had already removed it, which
is what made the diff binary. The rest of the file was the untouched
`create-next-app` template, so there was no user content to preserve.

`README.md` now carries real documentation: setup, the commands, how to play,
the architecture in outline, and the retention policy. `docs/release-checklist.md`
records this decision alongside the rest of the release gate.
