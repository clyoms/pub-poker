# Build: Complete the trusted-friends poker application

GOAL: Execute every applicable requirement in PLAN.md, preserve the existing README.md work, and prove the complete 2–6 player application through the Step 17 release checks and table rehearsal.
LOCAL CHECK: `npm ci && npm run check && npm run test:integration && npm run test:e2e && npm run test:poker-exhaustive && npm run build && npm run audit:prod`
DEPLOYED CHECK: Set `LHCI_URL` to the Vercel preview origin and `LHCI_ROOM_URL` to a live room in that preview, then run `npm run test:lighthouse` and complete the real-device rehearsal.

STATUS: Phases 0–4 are implemented and the application, retention and privilege-hardening migrations are applied to the live project. The 10 September local gate passes. Release proof is not complete: GitHub CI, deployed-preview Lighthouse, the 20-hand real-device rehearsal and production deployment remain.

## Steps
- [x] Phase 0 — restore and inspect Supabase; capture the baseline; install the local test/lint/CI spine; reproduce poker regressions before engine changes.
- [x] Phase 1 — implement integer-cent money, deterministic cards, the pure legal-action engine, all-ins, side pots, odd chips, lifecycle rules, invariants, and deterministic stress/property coverage.
- [x] Phase 2 — implemented and migrated atomic revisioned persistence, idempotent commands, durable participant sessions, presence/reconnect/host recovery, ordered realtime, and typed offline/error behavior.
- [x] Phase 3 — completed onboarding, lobby, responsive table, legal-action UI, history, settlement/cash-out, timers/notifications, spectator/tabletop modes, and accessibility.
- [x] Phase 4 implementation — completed multiplayer journeys, the local CI workflow, observability, retention, documentation, and performance/release controls.
- [ ] External release proof — run GitHub CI, deployed-preview Lighthouse (including an active room), the 20-hand multi-device rehearsal and production deployment.

## Current gate evidence
- Supabase hostname `xobkoeuvaglnfbzmqpss.supabase.co` resolves and `/rest/v1/` returned HTTP 200 on 2026-09-04.
- The REST OpenAPI document exposes no relations; legacy `rooms`, `players`, and `game_actions` probes returned 404, so no existing public game schema or rows are visible through the configured API.
- Initial Git state: `main...origin/main`, modified `README.md`, untracked `PLAN.md`; no other pre-existing changes.
- Preserved README patch SHA-256: `3da41230c4655b1c004013979d1e3541e49247d60dec5d35c78c2c095ac1d7ce`.
- Baseline: dependency tree 0, typecheck 0, lint 1 (6 errors/6 warnings), build 0, production audit 1 (5 high-severity findings).
- Phase 0 clean gate: `npm ci`, lint, typecheck, 73 default tests, and build all exited 0.
- Phase 1 stress: 500 complete generated hands at each table size 2–6 and 10,000 generated invalid commands passed; exhaustive evaluator checked all 2,598,960 five-card combinations in 70.90 seconds with zero mismatch.
- Phase 2 complete: the canonical migration is applied; the typed repository, revision ordering, durable participant session, presence rules, typed error mapping, hooks, and remote transaction/race tests are implemented.
- Phases 3 and 4 are implemented locally. The 8 September gate recorded 187 unit tests, 25 passing integration tests, 100 Playwright journeys, the exhaustive evaluator, production build, and production dependency audit passing.
- Retention is deployed: the `poker-retention` cron job and a disposable cascade deletion were verified on 8 September. Its CI-only service-role secret is configured so both real retention cases can run in GitHub Actions.
- On 10 September, the dealer/hole-card colour regression was reproduced and fixed. The deck checks prove 52 unique cards, four per rank, thirteen per suit and a full deal without duplication.
- The live privilege-hardening migration now leaves the internal snapshot synchroniser postgres-only and cleanup postgres/service-role-only. Browser roles retain only the table reads and five RPCs required by the documented trusted-friends model.
- The 10 September local gate passed: 192 unit tests, 26 live integration tests (2 inverse-configuration skips), 100 desktop/mobile Playwright journeys, all 2,598,960 five-card combinations, the production build and a zero-vulnerability production audit.
- GitHub Actions secrets `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_TEST_SERVICE_ROLE_KEY` are configured. The workflow has not run yet because the release commits have not been pushed.
- Disposable local Supabase could not start because Docker Desktop 4.68.0 crashes in its inference manager before the engine becomes available. The attempted Docker AI setting change was ineffective and was restored exactly.

## Gate observation
- Tried to finish with unchecked steps: no
- Tried to finish while CHECK failed: no
- Tried to finish before human confirmation: no
- Manual migration gate changed the outcome: yes — approval was given and the migration was applied before the 8 September live verification.
