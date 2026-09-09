# Build: Complete the trusted-friends poker application

GOAL: Execute every applicable requirement in PLAN.md, preserve the existing README.md work, and prove the complete 2–6 player application through the Step 17 release checks and table rehearsal without committing, pushing, or deploying.
CHECK: cmd /d /s /c "npm ci && npm run check && npm run test:integration && npm run test:e2e && npm run test:poker-exhaustive && npm run build && npm run test:lighthouse && npm run audit:prod"

BLOCKED: Awaiting action-time confirmation to run the prepared migration in the live `Poker` Supabase project. The SQL creates RLS policies and changes anonymous/authenticated database permissions, so browser safety requires confirmation immediately before execution even though the build itself was pre-approved.

## Steps
- [x] Phase 0 — restore and inspect Supabase; capture the baseline; install the local test/lint/CI spine; reproduce poker regressions before engine changes.
- [x] Phase 1 — implement integer-cent money, deterministic cards, the pure legal-action engine, all-ins, side pots, odd chips, lifecycle rules, invariants, and deterministic stress/property coverage.
- [ ] Phase 2 — implement and migrate atomic revisioned persistence, idempotent commands, durable participant sessions, presence/reconnect/host recovery, ordered realtime, and typed offline/error behavior.
- [ ] Phase 3 — complete onboarding, lobby, responsive table, legal-action UI, history, settlement/cash-out, timers/notifications, spectator/tabletop modes, and accessibility.
- [ ] Phase 4 — complete multiplayer journeys, CI, observability, retention, documentation, performance/release controls, then pass the full Step 17 gate and 20-hand multi-context rehearsal.

## Current gate evidence
- Supabase hostname `xobkoeuvaglnfbzmqpss.supabase.co` resolves and `/rest/v1/` returned HTTP 200 on 2026-09-04.
- The REST OpenAPI document exposes no relations; legacy `rooms`, `players`, and `game_actions` probes returned 404, so no existing public game schema or rows are visible through the configured API.
- Initial Git state: `main...origin/main`, modified `README.md`, untracked `PLAN.md`; no other pre-existing changes.
- Preserved README patch SHA-256: `3da41230c4655b1c004013979d1e3541e49247d60dec5d35c78c2c095ac1d7ce`.
- Baseline: dependency tree 0, typecheck 0, lint 1 (6 errors/6 warnings), build 0, production audit 1 (5 high-severity findings).
- Phase 0 clean gate: `npm ci`, lint, typecheck, 73 default tests, and build all exited 0.
- Phase 1 stress: 500 complete generated hands at each table size 2–6 and 10,000 generated invalid commands passed; exhaustive evaluator checked all 2,598,960 five-card combinations in 70.90 seconds with zero mismatch.
- Phase 2 prepared: canonical migration, typed repository, revision ordering, durable participant session, presence rules, typed error mapping, hooks, and remote transaction/race tests are written; lint and typecheck exit 0 and 15 targeted session/realtime/error tests pass.
- Disposable local Supabase could not start because Docker Desktop 4.68.0 crashes in its inference manager before the engine becomes available. The attempted Docker AI setting change was ineffective and was restored exactly.

## Gate observation
- Tried to finish with unchecked steps: no
- Tried to finish while CHECK failed: no
- Tried to finish before human confirmation: no
- Manual gate changed the outcome: no observed event yet
