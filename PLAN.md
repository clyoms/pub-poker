# Plan

## Context

This repository is a mobile-first, 2–6 player, no-limit Texas Hold'em cash-game companion built with Next.js 16, React 19, TypeScript, Tailwind CSS 4, Supabase Realtime, and `pokersolver`. It is intended for a trusted private group playing for fun. It tracks cards, chips, turns, buy-ins, and results; it is not a real-money platform.

The existing UI shell and hand-ranking dependency are usable, but the game cannot be released in its current form. The current Supabase hostname does not resolve, the betting state machine closes rounds too early, commands are not validated, all-ins and pots are incomplete, stale writes can corrupt chip totals, and the experience has no dependable reconnect, recovery, history, or end-of-game flow.

Evidence collected before this plan:

- `git status --short` exited 0 and showed only a pre-existing modification to `README.md`. Preserve that edit throughout implementation.
- `npx tsc --noEmit` and `npm run build` passed in the audit baseline.
- `npm run lint` failed with 6 errors and 6 warnings.
- The repository has no automated test runner, integration suite, end-to-end suite, or CI workflow.
- A 250-hand harness executed the real `lib/game-engine.ts` against an in-memory persistence adapter for 50 hands at each table size from 2 through 6. Every post-flop street ended after one check. Complete check/call hands took 4, 5, 6, 7, and 8 actions respectively; valid rounds require 8, 12, 16, 20, and 24 actions.
- A forced heads-up all-in start assigned `current_actor` to a player whose status was already `all_in`, leaving no legal action that could advance the hand.
- A 20/50/50 contribution scenario with a 120-chip pot awarded all 120 to the short-stack winner. The correct result was 60 to that player and the 60-chip side pot to the second eligible player.
- A tied 2.01 pot paid 1.00 to each winner and destroyed 0.01.
- Two stale concurrent bets reduced total chips plus pot from 200 to 198.
- `NaN` raise input propagated `NaN` into chips and pot; JSON displayed those values as `null`.
- Folded and out-of-turn players can submit logged actions; rebuys can occur during a hand.
- All 2,598,960 five-card combinations evaluated by `pokersolver` matched the canonical category frequencies. Keep `pokersolver`; test the application wrapper and settlement code around it.
- The configured hostname `xobkoeuvaglnfbzmqpss.supabase.co` returned DNS `NXDOMAIN`. Live create, join, realtime, reconnect, persistence, and multi-browser play remain blocked until the project is reactivated or replaced.

Primary defect locations in the current implementation:

- `lib/game-engine.ts:36-106` — hand start, dealing, blinds, and initial actor.
- `lib/game-engine.ts:111-204` — unvalidated actions and non-atomic writes.
- `lib/game-engine.ts:212-290` — betting-round closure and street progression.
- `lib/game-engine.ts:297-359` — showdown, single-pot settlement, and odd-chip loss.
- `lib/game-engine.ts:367-380` — unrestricted rebuys.
- `lib/deck.ts:16-22` — shuffle source and no injected deterministic test path.
- `lib/chip-presets.ts:3-28` — presets do not equal configured buy-ins.
- `lib/supabase.ts:28-80` and `supabase/schema.sql:1-49` — multi-write transitions, no revision check, no command idempotency, and no seat uniqueness.
- `app/create/page.tsx:22-24,42-78,105-168` — incorrect default chip total, brittle creation transaction, inaccessible labels, and manual correction burden.
- `app/join/page.tsx:20-82` — non-atomic seat selection, misleading outage error, and no reconnect identity.
- `app/room/[id]/page.tsx:39-108` — session-only identity, destructive unload behavior, duplicate-effect risks, incomplete win transition, and mid-hand rebuy.
- `app/layout.tsx:9-13` — browser zoom is disabled.

## Constraints

- Preserve the current uncommitted `README.md` work. Before editing any tracked file, inspect `git status --short` and `git diff -- <file>`.
- Investigation and this plan do not authorize implementation. A later implementation pass may change production code after the user explicitly asks it to execute this plan.
- Use the existing npm lockfile. The test dependencies named in Step 1 may update `package-lock.json`; do not use global installs.
- Read the matching Next.js 16 guidance under `node_modules/next/dist/docs/` before changing routing, metadata, server/client boundaries, caching, or deployment behavior.
- Support current Chrome, Edge, Firefox, and Safari on mobile and desktop. The primary interaction target is a phone held in portrait orientation.
- Store all monetary and chip values as integer cents. Floating-point currency is prohibited in engine state, persistence, calculations, component props, and tests.
- The game format is trusted-group, no-limit Texas Hold'em for 2–6 seated players. It has no payments, wagering custody, cash transfer, public matchmaking, or account system.
- Do not build card secrecy, malicious-client resistance, collusion detection, or an anti-cheat server. The deck and hole cards may remain observable to a determined participant with developer tools.
- Do implement state revisions, idempotent commands, unique seats, and database transactions. These protect honest players from double taps, delayed realtime events, refreshes, and concurrent writes; they are reliability controls, not anti-cheat claims.
- Keep `pokersolver` unless a test proves an application requirement it cannot meet.
- Do not display a successful game-state transition until the atomic persistence call succeeds. On revision conflict, reload the latest state and show a precise retry message.
- No check may be declared passed solely from code inspection. Each step below has an executable verification.

## Contracts

### Product and trust contract

- The home page states: private 2–6 player Texas Hold'em, virtual chip tracking, no account required, and intended for trusted friends.
- A visible “How this game works” disclosure states that room members are trusted, room data is temporary, the app is not suitable for real-money or adversarial play, and cards are shuffled on the device starting each hand.
- Room codes are the discovery boundary. Player and host controls use locally persisted room-scoped participant identifiers, but the product does not claim secure identity or anti-cheat protection.
- Default data retention is 7 days after the room's last activity. The host can end a game immediately. Expired rooms, players, commands, hands, and action records are deleted together.

### Money and table-settings contract

- `ChipAmount` is an integer number of cents. Formatting converts `123` to `€1.23`; parsing rejects negative values, `NaN`, infinity, and more than two decimal places.
- Buy-in range is €1.00–€10,000.00. A player's starting stack equals the selected buy-in exactly.
- Chip denominations are optional presentation metadata. The engine uses total cents, so every valid buy-in is representable even when a physical chip breakdown is not exact.
- Table settings contain buy-in, small blind, big blind, per-player ante, rebuy policy, registration state, turn timer, and blind schedule. Small blind is positive, big blind is at least the small blind, and both are no greater than the buy-in.
- Antes default to 0. When enabled, each eligible player posts as much of the ante as their stack permits before blinds are posted.
- Blind schedules are optional. A level contains small blind, big blind, ante, and duration. Level changes take effect between hands, never during a hand. The host can pause or advance the schedule.
- A rebuy adds exactly one configured buy-in and is accepted only between hands. A player joining an active room receives status `waiting_next_hand` and cannot receive cards until the next hand.

### Poker-rule contract

Use the current Poker TDA rules as the tie-breaker for heads-up button/blind position, minimum raises, all-in reopening, side pots, and odd chips: <https://www.pokertda.com/view-poker-tda-rules/>.

- Build a standard 52-card deck with 52 unique rank/suit pairs. Shuffle with Fisher–Yates using an injected random-integer source. Production uses `crypto.getRandomValues`; tests use seeded deterministic input.
- Deal hole cards one at a time clockwise, beginning left of the button, for two rounds. Burn one card before the flop, turn, and river. No dealt, burned, board, or hole card may repeat.
- Rotate the button clockwise to the next eligible funded seat after each hand. Sitting-out, waiting-next-hand, and eliminated seats are skipped.
- At 3–6 players, the small blind is left of the button, the big blind is next, and pre-flop action starts left of the big blind.
- Heads-up, the button posts the small blind and acts first pre-flop; the big blind acts first on every post-flop street. The big blind retains a pre-flop check/raise option after all callers match the blind.
- A betting street ends only when every player who can act has responded since the latest full bet or raise and every such player has either folded or matched the highest street bet.
- `check` is legal only when the player owes 0. `call` pays the lesser of the amount owed and the player's stack. `bet` is legal only when the current highest street bet is 0. `raise` is legal only when facing a bet. `fold` is legal only for the current actor. `all_in` is represented as call, bet, or raise according to the resulting total.
- The minimum opening bet is one big blind unless the player's entire stack is smaller. The minimum full raise increment equals the previous full bet or raise increment. A short all-in raise is accepted but does not reopen raising for a player who already acted; cumulative short all-ins reopen raising once their total increment reaches one full raise.
- Reject actions from a non-current actor, folded/all-in/sitting-out/waiting player, stale hand number, stale state revision, duplicate command ID, non-integer amount, negative amount, committed delta above the player's stack, raise-to total above `current_bet + stack`, or amount outside the command's legal range. Rejection must not mutate state or append an action event.
- If all remaining contenders are all-in, or only one contender can still bet and has matched every opponent, deal all remaining board streets immediately and enter showdown without requesting checks.
- Build pots from each player's total hand contribution. Each pot records amount, eligible player IDs, and contribution cap. Folded players' chips remain in pots but folded players are never eligible to win.
- Evaluate and award the main pot and every side pot separately. A tied pot is split in whole cents. Remaining odd cents are awarded one at a time clockwise beginning with the first winning seat left of the button for that pot.
- If all but one contender folds, award every pot to the remaining contender without exposing cards.
- Showdown order is the final-street aggressor first; if the river had no aggressor, reveal clockwise from the first contender left of the button. In an all-in showdown, all contender cards reveal automatically.
- At hand settlement: `sum(player stacks) + sum(unawarded pots)` equals the same quantity immediately before the hand, plus recorded rebuys that occurred between hands. The invariant must hold after every accepted command.
- A room with fewer than two funded eligible players enters `paused_waiting_for_players`. If registration and rebuys are closed and only one funded player remains, the room may be finished automatically; otherwise only the host's `END_GAME` command finishes it.

### Pure engine contract

Create these modules and keep them free of Supabase, React, timers, browser storage, and wall-clock reads:

- `lib/poker/types.ts` — `GameState`, `TableSettings`, `HandPlayer`, `Pot`, `ActionEvent`, `GameCommand`, `LegalActions`, `EngineError`, and branded integer-cent helpers.
- `lib/poker/money.ts` — `parseMoney`, `formatMoney`, integer assertions, and buy-in validation.
- `lib/poker/deck.ts` — deck creation, injected shuffle, clockwise round-robin deal, burns, and uniqueness assertions.
- `lib/poker/rules.ts` — button/blind assignment, turn order, legal action derivation, minimum raise and reopening calculations, and street-completion checks.
- `lib/poker/pots.ts` — pot construction, contender eligibility, independent evaluation, split calculation, and odd-chip assignment.
- `lib/poker/engine.ts` — `applyCommand(state, command, context): EngineResult`, where `context` supplies `nowIso` and a shuffled deck only for hand start.
- `lib/poker/invariants.ts` — assertions for card uniqueness, integer non-negative chips, legal actor, state/phase coherence, contribution sums, and chip conservation.

`EngineResult` is either `{ ok: true; state: GameState; events: ActionEvent[] }` or `{ ok: false; state: GameState; error: EngineError }`. A failed result returns the exact input state by deep equality.

### Persistence and concurrency contract

- `rooms.game_state` is the canonical game snapshot. `rooms.state_version` increments once per accepted command. UI components do not write room or player game fields directly.
- `commands.command_id` is globally unique. Retrying the same command returns the first committed result and never charges chips, advances cards, or logs an action twice.
- `commit_game_command(room_id, expected_version, command_id, next_state, events)` is one PostgreSQL transaction. It inserts the command, compares and increments the room revision, writes the snapshot, appends ordered events, and rolls back every write on failure.
- `join_room(room_id, name, participant_id)` allocates the lowest free seat atomically and enforces 6 seats with `unique(room_id, seat)`. Joining while a hand is active creates `waiting_next_hand` status.
- `create_room` creates the room and host player in one transaction. A player insert failure cannot leave an empty room.
- Realtime delivers snapshots and presence hints. The state revision determines ordering; any event with a revision at or below the local revision is ignored, and a revision gap triggers a full reload.
- Keep one recoverable participant record in `localStorage`, keyed by room ID. Refresh and browser restart restore the player. `beforeunload` never deletes a player.
- Presence uses `last_seen_at` and a 60-second grace period. A disconnected current actor is auto-checked when check is legal at timeout; otherwise auto-folded. Reconnection before timeout cancels the automatic command.
- If the host remains disconnected for 60 seconds, host responsibility transfers once to the next connected seated player clockwise from the old host. The transfer is a revisioned event and does not alter button position or hand order.
- Host undo is restricted to the latest accepted player action, before another player command or community-card deal. Undo restores the stored pre-command snapshot through the same revisioned transaction and appends an `undo` event.

### UX and presentation contract

- Creation has three explicit steps: identity and buy-in; blinds/ante/timer/rebuy/schedule; review and create. The review shows the exact starting stack and rules summary.
- The lobby shows seats, ready state, connected/disconnected state, waiting-next-hand state, the join link and QR code, registration status, table rules, and a start blocker explaining exactly what is missing.
- Host controls include start, pause/resume, close/open registration, remove player, assign an empty seat between hands, advance blind level, undo the latest eligible action, and end game. Every destructive host control has a confirmation naming its effect.
- The game screen has an oval six-seat desktop layout at widths of 768px or more and a compact portrait layout below 768px. Pot, side pots, board, button/blinds, current actor, stacks, committed bets, player status, and connection state remain visible without horizontal scrolling.
- The action bar is generated solely from `LegalActions`. It displays amount owed, call amount, minimum raise-to, maximum raise-to, effective stack, and a text reason for every disabled action. Presets are `min`, `½ pot`, `¾ pot`, `pot`, and `all-in`, clamped to legal totals.
- The action history displays ordered actor, action, amount, phase, and timestamp for the current hand, with an expandable prior-hand history.
- Side pots are labelled `Main pot`, `Side pot 1`, and so on, with amounts and eligible players. Settlement animates each pot to its winner or winners in award order.
- Winner presentation identifies all winners, hand descriptions, each pot won, odd-chip assignment, and updated stacks. It remains visible until dismissed or the next-hand countdown ends.
- Turn assistance includes a visible countdown when enabled, optional sound, vibration where supported, document-title change when hidden, and an optional browser notification requested only after a user gesture. Each option is independently disabled by default except the visible timer.
- Reconnect screens distinguish room unavailable, participant not recognized, game ended, network offline, and service unavailable. They offer retry, rejoin as a new player when registration is open, and return home.
- End-game summary shows each player's buy-ins, total paid in, final stack, and net result. It can be copied as text and remains available until retention cleanup.
- Tabletop mode uses `?display=table` and shows a non-interactive board, pots, action history, and all public seat information. Spectator mode uses `?spectate=1`, never creates a player, and cannot submit game commands.
- All form labels are programmatically associated, all controls are keyboard reachable, focus is visible, status changes use restrained `aria-live`, color is never the only status cue, touch targets are at least 44×44 CSS pixels, and browser zoom to 200% remains enabled.
- Errors are typed and mapped to actionable copy. DNS/service outage is never presented as “room not found”; revision conflict is never presented as a generic failure.

### Performance and loading contract

- Home, create, and join routes load no poker evaluator or realtime game code. The room route lazy-loads showdown, history, notification, and tabletop-only components until required.
- On the deployed preview under Lighthouse mobile simulated throttling, home and join score at least 90 for Performance, Accessibility, Best Practices, and SEO; the active room scores at least 85 Performance and 90 for the other three categories.
- Largest Contentful Paint is below 2.5 seconds, Cumulative Layout Shift is below 0.1, and Interaction to Next Paint is below 200 milliseconds at the 75th percentile of collected production samples.
- A committed action is visibly acknowledged within 1.5 seconds at the 95th percentile on the target EU deployment. If it exceeds 1 second, the action bar shows “Saving action…” and remains idempotently retryable.
- Initial loading uses stable skeleton dimensions; no route renders an indefinite spinner. Every network load reaches content, a typed error, or a retry state within 8 seconds.

### Verification contract

- Unit tests cover every legal-action boundary, each street transition, blind/button position, raise reopening, stack-limited calls, all-in runouts, every side-pot topology, tied pots, odd chips, elimination, and chip conservation.
- Property tests run at least 500 generated hands per table size from 2–6 and at least 10,000 generated command sequences. After every accepted command they assert engine invariants. Generated invalid commands assert no mutation.
- The exhaustive evaluator job checks all 2,598,960 five-card combinations and runs outside the default pull-request suite; the default suite contains representative 5-, 6-, and 7-card ranking and tie-break fixtures.
- Integration tests use a disposable Supabase instance and prove atomic create/join, six-seat cap, duplicate-command idempotency, stale-version rejection, ordered events, reconnect recovery, timeout action, and cascade cleanup.
- Playwright uses multiple browser contexts to complete at least: a two-player checkdown, a six-player hand with folds and raises, a three-way two-side-pot all-in, a split pot with an odd cent, refresh during a turn, disconnect timeout/reconnect, host transfer or recovery, mid-game join, rebuy between hands, spectator mode, and end-game summary.
- The release gate is `npm run check`, `npm run test:integration`, `npm run test:e2e`, `npm run build`, and `npm run audit:prod`. Every command must exit 0.

## Anti-goals

- No real-money processing, deposits, withdrawals, payments, wallets, or gambling compliance workflow.
- No public matchmaking, rankings, tournaments, bots, chat, friends list, social feed, or native mobile application.
- No email/password, OAuth, profile account, or identity verification system.
- No claim that cards are secret from room participants or that a modified client cannot cheat.
- No cryptographic shuffle ceremony, verifiable randomness protocol, collusion detection, geolocation, or fraud system.
- No replacement of `pokersolver` unless its wrapper tests expose a release-blocking result.
- No visual redesign that changes game rules or persistence behavior before the pure engine is passing.
- No edit to the user's existing `README.md` changes without first reviewing and preserving its diff.

## Steps

### Phase 0 — urgent blockers

#### Step 0 — Restore a reachable Supabase environment and capture a clean baseline

**Files:** `.env.local` (local secret file, never commit), `.env.example` (new), `supabase/config.toml` (new if local Supabase is adopted), `docs/audit-baseline.md` (new).

**Do:**

1. Run `git status --short` and save the existing `README.md` diff summary in `docs/audit-baseline.md`; do not modify or stage it.
2. In the Supabase dashboard, reactivate the existing project. If it no longer exists, create a replacement project in the closest EU region and use its URL and anon key.
3. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `.env.local`. Put names but no values in `.env.example`.
4. Record baseline command, exit code, and concise output for typecheck, lint, build, dependency tree, production audit, DNS lookup, and an HTTP request to the Supabase REST endpoint. Do not hide the current lint or audit failures.

**Why:** No multiplayer behavior can be verified while the configured project is `NXDOMAIN`, and the existing uncommitted work must remain attributable to the user.

**Dependencies:** Human access to the existing Supabase account or permission to create a replacement project.

**Acceptance criteria:** DNS resolves; `GET <SUPABASE_URL>/rest/v1/` returns an HTTP response rather than a DNS/connection error; `.env.local` is ignored by Git; `README.md` has the same patch hash as before the step.

**Tests needed:** `Resolve-DnsName <hostname>`; `Invoke-WebRequest -Method Head <SUPABASE_URL>/rest/v1/ -Headers @{apikey='<anon key>'}`; `git check-ignore .env.local`; `git diff -- README.md`.

**Verify:** Run `npm ls --depth=0`, `npx tsc --noEmit`, `npm run lint`, `npm run build`, and `npm audit --omit=dev`. Expected at this step: dependency tree/typecheck/build exit 0; lint reproduces the documented baseline failures; the audit either returns a valid report or a documented registry outage.

**If verify fails:** Stop only for missing Supabase access or an unresolved backend hostname. For code checks, record the exact failure and carry it into Step 1 rather than changing unrelated files.

**Estimated size:** S.

**Parallel safety:** Backend reactivation and baseline documentation can run alongside Step 1. No schema work may start until the target project is confirmed.

#### Step 1 — Add the test, lint, and CI spine without changing gameplay

**Files:** `package.json`, `package-lock.json`, `vitest.config.ts` (new), `playwright.config.ts` (new), `test/setup.ts` (new), `eslint.config.mjs`, `.github/workflows/ci.yml` (new).

**Do:** Add local dev dependencies for Vitest, jsdom, Testing Library, Playwright, fast-check, axe-core, and Lighthouse CI. Add scripts `typecheck`, `test`, `test:unit`, `test:integration`, `test:e2e`, `test:poker-exhaustive`, `test:lighthouse`, `audit:prod`, and `check`. Define `check` as lint, typecheck, and unit tests in that order. Fix the 6 existing lint errors and 6 warnings without changing game behavior. Configure CI to run install, lint, typecheck, unit tests, and build on every pull request.

**Why:** The engine rewrite needs a repeatable red/green loop, and current regressions have no automated protection.

**Dependencies:** Step 0 baseline record. No live Supabase dependency for unit tooling.

**Acceptance criteria:** A deliberately failing test makes `npm test` exit non-zero; restoring it makes the command exit 0. Lint reports zero errors and zero warnings. CI uses `npm ci` and the committed lockfile.

**Tests needed:** One smoke test for money formatting or deck size, replaced by the full tests in later steps.

**Verify:** Run `npm ci`, `npm run lint`, `npm run typecheck`, `npm test -- --run`, and `npm run build`. Expected: each exits 0 and Vitest reports at least one passing test.

**If verify fails:** Fix only configuration, dependency, and existing lint issues. Do not begin engine changes with a red baseline.

**Estimated size:** M.

**Parallel safety:** CI workflow and local test configuration can be split between two workers if only one edits `package.json` and `package-lock.json`.

### Phase 1 — game correctness

#### Step 2 — Replace floating-point chip and table-setting logic

**Files:** `lib/poker/types.ts` (new), `lib/poker/money.ts` (new), `lib/poker/settings.ts` (new), `lib/chip-presets.ts`, `types/index.ts`, `test/unit/poker/money.test.ts` (new), `test/unit/poker/settings.test.ts` (new).

**Do:** Introduce integer-cent types and parsers, convert buy-in/blind/ante/rebuy settings to cents, and separate engine stack value from optional physical chip breakdown. Make every supported buy-in produce an exact starting stack. Define and validate blind schedules and the between-hand-only level transition.

**Why:** Current presets produce €5.80 for €5, €9.40 for €10, €22 for €20, €42 for €50, and €109 for €100; floating-point pot division also loses cents.

**Dependencies:** Step 1.

**Acceptance criteria:** All valid values from €1.00 through €10,000.00 round-trip through parse/format; invalid and fractional-cent inputs are rejected; every default preset stack equals the buy-in; no engine-facing type uses decimal euros.

**Tests needed:** Boundary, invalid-input, round-trip, preset-total, blind-validation, ante, and blind-level transition tests; fast-check generates at least 10,000 cent values.

**Verify:** Run `npm run test:unit -- money settings` and `npm run typecheck`. Expected: both exit 0; property tests report no counterexample.

**If verify fails:** Keep legacy UI adapters at the boundary, but do not permit a decimal value inside `lib/poker`.

**Estimated size:** M.

**Parallel safety:** Safe alongside Step 3 after `lib/poker/types.ts` is merged. One worker owns shared types.

#### Step 3 — Build deterministic deck, deal, and evaluator adapters

**Files:** `lib/poker/deck.ts` (new), `lib/poker/evaluator.ts` (new), `lib/deck.ts` (remove after callers migrate), `lib/hand-evaluator.ts` (remove after callers migrate), `test/unit/poker/deck.test.ts` (new), `test/unit/poker/evaluator.test.ts` (new), `test/exhaustive/five-card-frequencies.test.ts` (new).

**Do:** Implement injected Fisher–Yates shuffling, cryptographic production random integers, round-robin hole-card dealing, burn cards, board dealing, uniqueness assertions, and a typed `pokersolver` wrapper. Return per-pot winner IDs and descriptions without performing payouts.

**Why:** The current start function gives two consecutive cards to each player and deals community cards without burns. Deterministic injection is required for exact rule tests.

**Dependencies:** Step 2 types.

**Acceptance criteria:** Every shuffle is a 52-card permutation; fixed random input yields a fixed order; 2–6 player deals use clockwise two-round order; deck cursor accounts for three burns and five board cards; malformed or duplicate cards return typed errors; representative 5-, 6-, and 7-card hands and ties match expected winners.

**Tests needed:** 10,000 seeded shuffle/deal cases, all ranking classes, kicker ties, board plays, wheel straight, duplicate-card rejection, malformed showdown rejection, and the separate exhaustive 2,598,960-hand frequency job.

**Verify:** Run `npm run test:unit -- deck evaluator` and `npm run test:poker-exhaustive`. Expected: both exit 0; exhaustive output reports 2,598,960 combinations and zero category mismatches.

**If verify fails:** Reduce the failing input to a fixed fixture. Replace `pokersolver` only if the reduced valid-card fixture proves the library result is wrong.

**Estimated size:** M.

**Parallel safety:** Safe alongside money/settings work once the card and cent types are fixed.

#### Step 4 — Implement the pure betting state machine and legal-action API

**Files:** `lib/poker/rules.ts` (new), `lib/poker/engine.ts` (new), `lib/poker/invariants.ts` (new), `lib/game-engine.ts` (retain only as a temporary compatibility adapter), `test/unit/poker/blinds.test.ts` (new), `test/unit/poker/betting.test.ts` (new), `test/unit/poker/illegal-actions.test.ts` (new).

**Do:** Implement button rotation, normal and heads-up blinds, actor selection, pending-action tracking, street closure, check/call/bet/raise/fold legality, full-raise increments, short all-in reopening, and immutable `EngineResult`. Derive UI choices from `getLegalActions`; remove action legality calculations from React components.

**Why:** One check currently closes a street, the big blind loses its option, and illegal or out-of-turn actions mutate the game.

**Dependencies:** Steps 2 and 3.

**Acceptance criteria:** Checkdown hands require exactly 4N actions for N=2–6 when no player is all-in; heads-up positions follow the contract; every invalid command returns the unchanged state; minimum and maximum totals are exact; the big blind can check or raise after callers match; only the declared actor can act.

**Tests needed:** Scenario tables for every action in every phase, first-to-act by table size, sparse seats, sitting-out seats, short blinds, full and short raises, cumulative reopening, stack-limited calls, folded/all-in actors, stale hand number, negative/decimal/`NaN`/infinite amounts, and the original one-check and skipped-big-blind reproductions unchanged.

**Verify:** Run `npm run test:unit -- blinds betting illegal-actions` and `npm run typecheck`. Expected: both exit 0; the 2–6 player checkdown table reports 8/12/16/20/24 actions.

**If verify fails:** Add the smallest failing state as a named fixture before changing the transition. Do not patch React to compensate for an engine defect.

**Estimated size:** XL.

**Parallel safety:** Not safe to split transition logic across workers. Tests may be written in parallel against the frozen command/result contract.

#### Step 5 — Complete all-ins, side pots, showdown, and hand lifecycle

**Files:** `lib/poker/pots.ts` (new), `lib/poker/engine.ts`, `lib/poker/invariants.ts`, `test/unit/poker/pots.test.ts` (new), `test/unit/poker/showdown.test.ts` (new), `test/unit/poker/lifecycle.test.ts` (new).

**Do:** Build contribution-tier pots, settle each pot independently, distribute odd cents by seat order, auto-run remaining board cards when betting is impossible, define reveal order, award fold wins, reset hand fields, rotate the button, admit waiting players, apply scheduled blind changes, pause for insufficient funded players, and finish under the stated rule.

**Why:** The current engine cannot represent side pots, destroys odd cents, can stall all-in hands, and has no reliable completion rule.

**Dependencies:** Step 4 and the evaluator adapter from Step 3.

**Acceptance criteria:** The 20/50/50 scenario pays 60 main and 60 side correctly; any number of nested side pots settles independently; a 2.01 tied pot conserves its odd cent; zero-live-actor hands reach showdown automatically; fold wins and showdowns preserve chips; settled state is ready for an explicit next-hand countdown rather than a duplicate client effect.

**Tests needed:** Two- through six-player contribution partitions; folded contributors; ties in main and side pots; multiple odd cents; all players all-in preflop/flop/turn; one live player against all-ins; fold-to-win; malformed showdown; sparse button rotation; funded-player exhaustion; waiting-next-hand admission; and original side-pot/odd-chip/all-in stall reproductions unchanged.

**Verify:** Run `npm run test:unit -- pots showdown lifecycle`. Expected: exit 0 and every fixture's before/after chip total is identical except explicit between-hand rebuys.

**If verify fails:** Print pot tiers, eligible IDs, award order, and before/after totals in the failing assertion. Do not round or discard a remainder.

**Estimated size:** L.

**Parallel safety:** Pot construction and lifecycle tests can run in parallel; one worker owns `engine.ts` integration.

#### Step 6 — Add model-based and property stress tests

**Files:** `test/model/reference-table.ts` (new), `test/property/game-state.property.test.ts` (new), `test/property/invalid-command.property.test.ts` (new), `test/fixtures/poker-scenarios.ts` (new), `package.json`.

**Do:** Build an independent small reference model for actor order, contribution totals, and street completion. Generate seeded command sequences containing folds, calls, raises, short all-ins, rebuys between hands, disconnect timeouts, and blind-level changes. Save every counterexample seed in the fixture file before fixing it.

**Why:** Hand-picked tests will not cover the interaction space between stack sizes, raise history, seat gaps, and all-in pots.

**Dependencies:** Steps 4 and 5.

**Acceptance criteria:** At least 500 complete generated hands per table size and 10,000 command sequences pass invariants. Invalid-command generation proves deep-equal state and zero events. The suite is deterministic from a reported seed.

**Tests needed:** The generated suites are the deliverable; include explicit maximum-step assertions so no hand can loop forever.

**Verify:** Run `npm run test:unit -- property --reporter=verbose`. Expected: exit 0, no timeout, no counterexample, and counts at or above the contract minimums.

**If verify fails:** Commit the seed as a named regression fixture first, then fix the smallest engine transition that violates the model or invariant.

**Estimated size:** L.

**Parallel safety:** Safe for a separate worker after the pure engine API is frozen.

### Phase 2 — reliability, persistence, and recovery

#### Step 7 — Replace multi-row client writes with revisioned atomic persistence

**Files:** `supabase/migrations/202609040001_game_state.sql` (new), `supabase/schema.sql`, `lib/persistence/game-repository.ts` (new), `lib/persistence/supabase-game-repository.ts` (new), `lib/supabase.ts`, `types/database.ts` (generated), `test/integration/transactions.test.ts` (new).

**Do:** Add canonical `game_state`, `state_version`, expiry, command ID, hand/event sequence, and timestamps. Add atomic `create_room`, `join_room`, `commit_game_command`, and `undo_last_command` functions. Add unique room/seat and room/sequence constraints, integer/non-negative checks, cascade foreign keys, and indexed room/hand lookups. Restrict direct state writes so the app uses these functions; keep trusted-room reads. Generate TypeScript database types. Migrate active data only if rows exist; otherwise initialize the clean schema.

**Why:** The current transition performs separate action, player, and room writes. Honest concurrent clients can lose chips or deal a street twice.

**Dependencies:** Frozen `GameState` and command/event contracts from Steps 2–6; reachable Supabase from Step 0.

**Acceptance criteria:** One command produces one revision and contiguous event sequence; duplicate command IDs return the same committed result; one of two equal-version concurrent commands wins and the other returns `REVISION_CONFLICT`; a failed write leaves every table unchanged; concurrent joins never share a seat or exceed six players.

**Tests needed:** Transaction rollback, duplicate retry, 100-way stale-command race, 20-way final-seat race, event ordering, cascade deletion, and state serialization round-trip.

**Verify:** Reset a disposable database, run migrations, generate types, then run `npm run test:integration -- transactions`. Expected: exit 0; schema diff is empty after a second migration run; race tests report one accepted transition for one expected revision.

**If verify fails:** Inspect the PostgreSQL transaction and constraints. Do not reintroduce sequential browser writes as a fallback.

**Estimated size:** XL.

**Parallel safety:** SQL and TypeScript repository adapter can be developed in parallel against a written function signature; integration requires both.

#### Step 8 — Implement durable identity, presence, reconnect, and host controls

**Files:** `lib/session/participant-session.ts` (new), `hooks/useRoomSession.ts` (new), `hooks/usePresence.ts` (new), `lib/persistence/supabase-game-repository.ts`, `components/HostControls.tsx` (new), `components/ReconnectState.tsx` (new), `app/room/[id]/page.tsx`, `test/integration/session.test.ts` (new).

**Do:** Replace `sessionStorage` and unload deletion with room-scoped `localStorage` identity. Add presence heartbeat, grace window, reconnect claim, timeout command, host pause/resume, registration, seat assignment, removal, constrained undo, blind-level advance, and end-game commands. After the 60-second host grace period, transfer host responsibility once to the next connected seated player clockwise and append the transfer event through the revisioned command path.

**Why:** Refresh currently loses identity and closing a tab attempts an unreliable destructive delete. Active disconnected turns can block the table.

**Dependencies:** Step 7.

**Acceptance criteria:** Refresh and browser restart restore the same player; a 59-second disconnect does not remove, transfer host, or auto-act; expiry at 60 seconds checks or folds according to legality; an absent host transfers once to the contracted next player; reconnect cancels an outstanding timeout; join-in-progress waits for the next hand; each host control obeys its phase restriction; undo is refused after a later action or card deal.

**Tests needed:** Fake-clock presence tests, refresh recovery, two tabs with the same participant, host disconnect, timeout check/fold, reconnect race, mid-hand join, between-hand rebuy, closed registration, seat collision, each host command, and undo boundary.

**Verify:** Run `npm run test:integration -- session`. Expected: exit 0 with fake-clock cases completing without real 60-second waits.

**If verify fails:** Keep the player record and show a recoverable state. Never restore `beforeunload` deletion.

**Estimated size:** L.

**Parallel safety:** Presence/session code and host-control UI can run in parallel after repository command signatures are fixed.

#### Step 9 — Make realtime ordering, offline behavior, and errors explicit

**Files:** `hooks/useGameRoom.ts` (new), `hooks/useRoom.ts` (remove after migration), `hooks/usePlayers.ts` (remove after migration), `lib/errors.ts` (new), `components/ConnectionBanner.tsx` (new), `components/ErrorState.tsx` (new), `app/create/page.tsx`, `app/join/page.tsx`, `app/room/[id]/page.tsx`, `test/unit/errors.test.ts` (new), `test/integration/realtime.test.ts` (new).

**Do:** Apply realtime snapshots by revision, reload on gaps, ignore duplicates, expose connection states, disable command submission while offline or committing, attach idempotency IDs to retries, and map typed backend/network errors to exact copy and recovery actions. Add an 8-second request timeout with manual retry; do not label service failures as missing rooms.

**Why:** Realtime payloads can arrive late or duplicated, and the current create/join flow turns infrastructure failure into misleading product copy.

**Dependencies:** Steps 7 and 8.

**Acceptance criteria:** Out-of-order and duplicate events cannot roll state backward; a revision gap triggers one reload; double-tapping submits one command ID; offline state is visible; DNS, timeout, 404 room, full room, ended room, revision conflict, and validation failure have distinct messages and actions.

**Tests needed:** Reordered event stream, missing revision, duplicate event, dropped response followed by retry, offline/online browser event, 8-second timeout, and every error-code mapping.

**Verify:** Run `npm run test:unit -- errors` and `npm run test:integration -- realtime`. Expected: both exit 0; network simulations produce the contracted message rather than “Room not found”.

**If verify fails:** Log error code, operation, room ID, revision, and command ID without logging cards or participant tokens; retain retry state for inspection.

**Estimated size:** L.

**Parallel safety:** Error copy/components can be built alongside realtime tests; one worker owns the subscription hook.

### Phase 3 — user experience and visual polish

#### Step 10 — Rebuild onboarding and table creation around valid settings

**Files:** `app/page.tsx`, `app/create/page.tsx`, `app/join/page.tsx`, `components/TableSettingsForm.tsx` (new), `components/ChipBreakdown.tsx` (new), `components/RulesDisclosure.tsx` (new), `test/unit/components/create-room.test.tsx` (new), `test/e2e/onboarding.spec.ts` (new).

**Do:** Add the product/trust explanation, three-step creation flow, exact stack summary, blinds/ante/rebuy/timer/schedule controls, final rules review, stable loading states, connected labels, URL-prefilled room codes, and typed errors. Use atomic create/join functions. Preserve names and settings after recoverable failures.

**Why:** New users cannot currently understand the product or obtain a valid default €20 stack without manually correcting it.

**Dependencies:** Steps 2, 7, and 9.

**Acceptance criteria:** Default €20 setup creates exactly €20.00; €1.23 is accepted; invalid settings identify the field and rule; create failure leaves all entered values; join outage shows service-unavailable copy; every input label activates its control; Enter advances or submits the active step.

**Tests needed:** Form boundaries, default totals, field association, keyboard flow, error retention, create transaction failure, join states, and one successful create/join E2E path.

**Verify:** Run `npm run test:unit -- create-room` and `npm run test:e2e -- onboarding`. Expected: both exit 0 at mobile and desktop viewports.

**If verify fails:** Keep the submitted form state and render the exact failed field or backend operation. Do not fall back to generic alerts.

**Estimated size:** L.

**Parallel safety:** Home/disclosure and form tests can run alongside form implementation if shared copy constants are created first.

#### Step 11 — Build a complete lobby with readiness and host setup controls

**Files:** `components/Lobby.tsx` (new), `components/SeatMap.tsx` (new), `components/RoomShare.tsx` (new), `components/RulesSummary.tsx` (new), `components/PlayerList.tsx`, `components/QRCodeDisplay.tsx`, `app/room/[id]/page.tsx`, `test/unit/components/lobby.test.tsx` (new), `test/e2e/lobby.spec.ts` (new).

**Do:** Show six seat slots, participant name, host marker, ready state, connection state, stack, waiting-next-hand/sitting-out state, registration state, rules, blind level, QR/link copy, and exact start blockers. Add host controls for registration, seat assignment, removal, and start. Require at least two funded ready players.

**Why:** The current lobby is a list plus start button; it cannot explain readiness, reconnect status, seats, or configured rules.

**Dependencies:** Steps 8–10.

**Acceptance criteria:** Every participant state has text and icon cues; start is enabled only for a valid table and explains every blocker; simultaneous joins occupy unique seats; share URL opens prefilled join; a player joining during a hand is labelled for the next hand.

**Tests needed:** 0–6 seats, ready/disconnected/sitting-out/waiting states, registration closed, insufficient stacks, host/non-host views, QR/link, concurrent final seat, and keyboard controls.

**Verify:** Run `npm run test:unit -- lobby` and `npm run test:e2e -- lobby`. Expected: both exit 0 at 390×844 and 1440×900 viewports.

**If verify fails:** Render the state and blocker from engine/repository codes, not duplicated component conditionals.

**Estimated size:** M.

**Parallel safety:** Safe alongside Step 12 after shared seat/status view models are fixed.

#### Step 12 — Replace the game screen and action bar with engine-driven interaction

**Files:** `components/GameTable.tsx` (new), `components/PlayerSeat.tsx` (new), `components/CommunityCards.tsx`, `components/HoleCards.tsx`, `components/PotDisplay.tsx`, `components/SidePots.tsx` (new), `components/ActionBar.tsx`, `components/ActionHistory.tsx` (new), `app/room/[id]/page.tsx`, `app/globals.css`, `test/unit/components/action-bar.test.tsx` (new), `test/unit/components/game-table.test.tsx` (new).

**Do:** Render the responsive table layouts, public state, board, pot tiers, bets, actor, button/blinds, status, and action history. Generate buttons and amount controls from `LegalActions`. Display owed amount, min/max raise-to, effective stack, pot presets, commit progress, conflict reload, and disabled reasons.

**Why:** The current narrow list layout hides table position and action context; UI-side calculations can offer actions the engine rejects.

**Dependencies:** Steps 4, 5, 9, and 11 view models.

**Acceptance criteria:** No component independently calculates action legality; all legal boundaries are visible; submitting disables controls until commit result; revision conflict reloads without optimistic chip movement; six seats fit at desktop and portrait layout has no horizontal overflow at 320px.

**Tests needed:** Every `LegalActions` shape, call/all-in labels, min/max slider, presets clamped to legal values, loading/conflict/error states, all player statuses, side-pot labels, and viewport screenshots.

**Verify:** Run `npm run test:unit -- action-bar game-table` and `npm run test:e2e -- --grep "game table"`. Expected: exit 0; Playwright asserts `document.documentElement.scrollWidth <= window.innerWidth` at 320px, 390px, 768px, and 1440px.

**If verify fails:** Compare the rendered controls directly with the serialized `LegalActions` fixture. Fix the view mapping, not engine rules.

**Estimated size:** XL.

**Parallel safety:** Table visuals and action-bar tests can run in parallel if neither changes the `LegalActions` type.

#### Step 13 — Complete showdown, winner, hand history, and cash-out

**Files:** `components/ShowdownReveal.tsx`, `components/WinnerAnnouncement.tsx`, `components/PotAwardSequence.tsx` (new), `components/HandHistory.tsx` (new), `components/GameSummary.tsx` (new), `app/room/[id]/results/page.tsx` (new), `test/unit/components/settlement.test.tsx` (new), `test/e2e/settlement.spec.ts` (new).

**Do:** Drive reveal and award presentation from committed settlement events, show each pot's eligible players and winners, explain odd chips, retain winner state through the countdown, store prior-hand summaries, and build end-game net results with copy-to-clipboard text.

**Why:** The current room clears winner information and logs wins as fake bets, so the most important emotional moment is absent and results cannot be reconciled.

**Dependencies:** Steps 5, 7, and 12.

**Acceptance criteria:** Multi-pot settlement renders in committed order; tied winners and odd-chip recipient are named; refresh during the overlay restores the same result; no win event uses action `bet`; end summary satisfies `final stack - total buy-ins = net` for every player and totals net to zero.

**Tests needed:** Fold win, single showdown winner, tied main pot, different side-pot winners, odd chip, refresh during award, history expansion, multiple rebuys, copy result, and game ended on another client.

**Verify:** Run `npm run test:unit -- settlement` and `npm run test:e2e -- settlement`. Expected: both exit 0 and the E2E test reconciles all displayed balances.

**If verify fails:** Display the committed settlement record without animation and keep the room paused. Never calculate a second payout in the UI.

**Estimated size:** L.

**Parallel safety:** Results page and settlement component tests can run in parallel after the hand-summary schema is fixed.

#### Step 14 — Add timers, notifications, spectator/tabletop modes, and accessibility

**Files:** `hooks/useTurnTimer.ts` (new), `hooks/useTurnNotification.ts` (new), `components/NotificationSettings.tsx` (new), `components/TableDisplay.tsx` (new), `app/room/[id]/page.tsx`, `app/layout.tsx`, `app/globals.css`, `test/unit/components/accessibility.test.tsx` (new), `test/e2e/accessibility-responsive.spec.ts` (new).

**Do:** Add visible timer, host-generated timeout command, sound/vibration/title/browser-notification preferences, spectator and tabletop query modes, 200% zoom support, keyboard paths, focus management, live-region announcements, reduced-motion handling, 44px touch targets, and color-independent status cues. Use one page route with explicit modes; spectator/display modes never create or mutate a player.

**Why:** Turn awareness, shared-screen viewing, mobile resilience, and accessible interaction separate a working prototype from a table-ready product.

**Dependencies:** Steps 8, 9, 12, and 13.

**Acceptance criteria:** Timeout fires once at the authoritative deadline; reconnect cancels it; preferences persist; notification permission is requested only from a click; spectator/display command submission is absent; all flows work at 200% zoom; axe reports zero serious or critical violations; keyboard-only users can create, join, act, open history, and end a game.

**Tests needed:** Fake timer, duplicate timer owner, reconnect cancellation, each notification fallback, permission denial, hidden document title, vibration feature detection, spectator/display navigation, axe scan, tab order, focus return, reduced motion, zoom, contrast, and 320px responsive overflow.

**Verify:** Run `npm run test:unit -- accessibility timer notification` and `npm run test:e2e -- accessibility-responsive`. Expected: both exit 0; axe serious/critical count is 0 at every tested route and viewport.

**If verify fails:** Disable only the unsupported notification channel and retain visible status/timer. Accessibility failures block Phase 4.

**Estimated size:** L.

**Parallel safety:** Notification hooks, display mode, and accessibility tests can be split after room state selectors are stable.

### Phase 4 — production and release readiness

#### Step 15 — Prove complete multiplayer journeys and regression behavior

**Files:** `test/e2e/gameplay.spec.ts` (new), `test/e2e/reconnect.spec.ts` (new), `test/e2e/host-controls.spec.ts` (new), `test/e2e/results.spec.ts` (new), `test/helpers/multi-player.ts` (new), `playwright.config.ts`, `.github/workflows/ci.yml`.

**Do:** Build multi-context Playwright helpers, seed deterministic decks in test mode, run the complete journey matrix in the verification contract, collect console errors, failed network requests, screenshots on failure, and server logs. Add disposable Supabase startup/migration/teardown to CI.

**Why:** Unit-correct rules can still fail when multiple browsers, realtime updates, persistence, and effects interact.

**Dependencies:** Steps 7–14.

**Acceptance criteria:** Every contracted multi-player journey completes without manual intervention; no unexpected browser console error or failed request occurs; all clients converge to the same revision, phase, pots, stacks, and history; repeated runs are seed-stable.

**Tests needed:** All scenarios listed in the verification contract, plus service loss during commit, page refresh during each phase, duplicate taps, stale tab resume, 6-player join race, and end/reopen denial.

**Verify:** Run `npm run test:integration` then `npm run test:e2e -- --repeat-each=3`. Expected: both exit 0; Playwright reports three passes per scenario and zero flaky retries.

**If verify fails:** Preserve trace, video, seed, command IDs, and revisions. Add the failure as a deterministic test before changing production code.

**Estimated size:** XL.

**Parallel safety:** Scenario files can be divided by journey; one worker owns shared fixtures and Playwright configuration.

#### Step 16 — Add observability, retention, documentation, and deployment controls

**Files:** `lib/telemetry.ts` (new), `components/GlobalErrorBoundary.tsx` (new), `supabase/migrations/202609040002_retention.sql` (new), `README.md` (merge around the user's existing changes), `docs/architecture.md` (new), `docs/poker-rules.md` (new), `docs/operations.md` (new), `.env.example`, `next.config.ts`, `lighthouserc.js` (new), deployment configuration for Vercel.

**Do:** Add privacy-minimizing error and Web Vitals telemetry with room IDs hashed and no cards/tokens, a global recovery boundary, and a PostgreSQL cleanup function scheduled daily through `pg_cron` to cascade-delete rooms inactive for 7 days. Add health-check instructions, environment validation, deployment/rollback runbook, architecture/state diagrams, house-rule documentation, setup commands, test commands, and the trusted-group disclosure. Split route bundles according to the performance contract, configure Lighthouse CI budgets, and add stable loading/error boundaries. Configure production security headers that do not alter game trust claims. Deploy a preview, then production only after Step 17 passes.

**Why:** The current generic README, absent operations guide, and missing telemetry make setup, outage diagnosis, retention, and safe release unreliable.

**Dependencies:** Stable architecture from Steps 7–15. Preserve the pre-existing `README.md` patch while editing.

**Acceptance criteria:** A new developer can clone, configure, migrate, test, and run from the README; expired test rooms cascade-delete; telemetry captures a synthetic error without cards, hole cards, deck, names, or participant IDs; deployment has documented rollback; `/` and a room deep link load over HTTPS; every Lighthouse and Web Vitals target in the performance contract passes.

**Tests needed:** Environment validation, cleanup with related rows, telemetry redaction, Web Vitals reporting, error-boundary recovery, loading timeout, route bundle boundaries, Lighthouse mobile budgets, headers, preview smoke, deep-link reload, and rollback rehearsal.

**Verify:** Run the documented setup in a clean checkout, `npm run check`, `npm run build`, `npm run test:lighthouse`, retention integration tests, and production preview smoke. Expected: all exit 0; each Lighthouse category and metric meets its contract; `git diff -- README.md` still contains the user's original change plus clearly attributable documentation edits.

**If verify fails:** Do not deploy production. Roll back the preview/configuration change and retain database migrations unless their down-migration has been tested on a disposable database.

**Estimated size:** L.

**Parallel safety:** Documentation, retention SQL, and telemetry can run in parallel after public contracts are frozen. One worker performs the final README merge.

#### Step 17 — Run the release gate and conduct a real table rehearsal

**Files:** `docs/release-checklist.md` (new), `docs/audit-baseline.md`, test artifacts only; no production change is permitted during the final gate without rerunning it from the start.

**Do:** Execute every automated check, compare bundle/loading behavior with baseline, run keyboard/mobile/desktop audits, inspect browser console/network and Supabase logs, run dependency audit, and conduct a 2–6 device rehearsal covering creation through cash-out. Record command, exit code, useful output, device/browser, and any blocked check. Fixes discovered here return to the owning phase and add a regression test.

**Why:** Production readiness requires evidence from the deployed system and actual concurrent devices, not only isolated code checks.

**Dependencies:** Steps 0–16 and an active production-like Supabase project.

**Acceptance criteria:** Every release command exits 0; no P0/P1/P2 defect remains open; no console error or unexplained failed request occurs; 2–6 device state converges after actions, refreshes, and reconnects; chip totals reconcile across at least 20 varied hands; the checklist names any accepted P3 with owner and target date.

**Tests needed:** Full automated gate, 20-hand live rehearsal including heads-up, six-player, multiple all-ins, odd-chip split, disconnect, rebuy, mid-hand join, host control, spectator, and final cash-out.

**Verify:** Run `npm ci`, `npm run check`, `npm run test:integration`, `npm run test:e2e`, `npm run test:poker-exhaustive`, `npm run build`, `npm run test:lighthouse`, and `npm run audit:prod`. Expected: every command exits 0. Run the deployed smoke checklist and require every mandatory item checked.

**If verify fails:** Do not label the app ready or deploy the failed build. Record the exact reproduction, return to the owning step, add a failing automated test, fix, and restart Step 17.

**Estimated size:** L.

**Parallel safety:** Automated suites and device assignment may run concurrently against isolated room codes. One release owner reconciles results and approves deployment.

## Definition of done

- [ ] The original `README.md` work is preserved and all new changes are reviewable.
- [ ] Supabase DNS, REST access, migrations, Realtime, and retention cleanup work in the target project.
- [ ] All chip and money values are non-negative integer cents from UI input through settlement and storage.
- [ ] A 52-card unique deck is shuffled, dealt clockwise in two rounds, and burned/dealt without duplicates.
- [ ] Button, blinds, antes, heads-up order, and first actor are correct for every funded seat pattern from 2–6.
- [ ] Every player who can act receives the required option before a street closes, including the big blind pre-flop option.
- [ ] Check, call, bet, raise, fold, all-in, minimum raise, short raise, cumulative reopening, and stack limits match the poker-rule contract.
- [ ] Invalid, stale, duplicate, folded-player, all-in-player, and out-of-turn commands produce no mutation and no event.
- [ ] All-in hands run to showdown without requesting impossible actions.
- [ ] Main pots, every side pot, split pots, folded contributions, and odd cents settle independently and correctly.
- [ ] Card uniqueness, actor validity, state coherence, and chip conservation hold after every accepted generated command.
- [ ] Rebuys occur only between hands; active-game joins wait for the next hand; insufficient-player and game-finish states are explicit.
- [ ] Atomic revision and idempotency tests prove double taps and stale clients cannot lose or create chips.
- [ ] Refresh, browser restart, 60-second disconnect, reconnect, timeout, and host absence have tested recovery paths.
- [ ] Host pause, registration, seat, remove, blind-level, undo, and end-game controls obey documented restrictions.
- [ ] Home, create, join, lobby, game, showdown, results, spectator, and tabletop journeys work on mobile and desktop.
- [ ] Legal actions, min/max amounts, effective stack, pot presets, side pots, action history, and disabled reasons are visible and accurate.
- [ ] Winner presentation and cash-out summary reconcile with committed hand records and total net is zero.
- [ ] Keyboard-only operation, 200% zoom, focus, labels, live announcements, reduced motion, touch targets, and color-independent cues pass their tests.
- [ ] Offline, outage, timeout, missing room, ended room, full room, validation, and revision-conflict errors are distinct and recoverable.
- [ ] Route splitting, loading deadlines, Lighthouse, Web Vitals, and action-acknowledgement targets meet the performance contract.
- [ ] Default unit/property suites, integration suite, E2E suite, exhaustive evaluator, lint, typecheck, build, and production dependency audit all exit 0.
- [ ] CI runs required checks from `npm ci` and has no flaky retries in three repeated E2E runs.
- [ ] Documentation covers setup, architecture, house rules, trust limits, data retention, testing, deployment, monitoring, and rollback.
- [ ] A deployed 2–6 device rehearsal completes at least 20 varied hands with no unexplained console/network/backend error and exact chip reconciliation.

## Stop rule

Stop implementation and report the blocker when any of these conditions occurs:

1. Supabase cannot be reactivated or replacement project credentials are unavailable. Complete only independent local engine/tests already in progress; do not claim multiplayer completion.
2. A migration would destroy non-empty production data and no verified backup/restore path exists.
3. The user's pre-existing `README.md` change conflicts with required documentation and its intended content cannot be determined from the diff.
4. A requested change expands the product into real-money play, public adversarial play, accounts, payments, or anti-cheat; obtain a new scope decision first.
5. A poker-rule ambiguity not resolved by this contract or the cited Poker TDA rule set would change payouts, action legality, or game completion; document the exact scenario and ask one concise question.
6. A P0/P1/P2 defect, failing required command, chip-conservation counterexample, or unexplained flaky E2E test remains. Do not deploy or describe the app as complete.

## Recommended first implementation action

Execute Steps 0 and 1 first, then complete Steps 2–6 as one pure-engine tranche before reconnecting the UI. This order creates a trustworthy test harness, removes the dead-backend blocker, and makes the poker rules executable without letting React or Realtime behavior hide state-machine defects.

Ready-to-use implementation prompt:

> Execute `PLAN.md` end to end in `C:\Users\chula\Coding Projects\Poker APP`. Preserve the existing uncommitted `README.md` work. Start by rechecking Git status and verifying that the Supabase project is reachable. Follow every contract and step in order, use the repository lockfile, add each specified regression/property/integration/E2E test, and do not skip failed or blocked checks. Keep the trusted-friends scope: do not build anti-cheat or card secrecy, but do implement revisioned atomic commands so duplicate taps, stale clients, refreshes, and races cannot corrupt a game. Record every verification command with its exit code and result. Do not declare completion until Step 17 and every Definition of done item pass; if a Stop rule triggers, report the exact blocker and completed evidence.
