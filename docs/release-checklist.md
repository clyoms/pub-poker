# Release checklist

Last run: 10 September 2026, on Windows 11, against Supabase project
`xobkoeuvaglnfbzmqpss`. The release is committed locally but not yet pushed or
deployed.

## The automated gate

| Command | Exit code | Result |
| --- | --- | --- |
| `npm ci` | 0 | Clean install from the lockfile |
| `npm run check` | 0 | Lint clean, types clean, 192 tests in 22 files |
| `npm run test:integration` | 0 | 26 passed, 2 inverse-configuration cases skipped |
| `npm run test:e2e` | 0 | 100 passed across desktop 1440x900 and mobile 390x844 in 3.8 minutes |
| `npm run test:poker-exhaustive` | 0 | All 2,598,960 five-card hands, 29 seconds |
| `npm run build` | 0 | 6 routes, 4 static and 2 built on demand |
| `npm run audit:prod` | 0 | 0 vulnerabilities |
| `npm run test:lighthouse` | not run | Needs a deployed preview. See below |

The retention file has two real cleanup cases and one inverse configuration
case. Without `SUPABASE_TEST_SERVICE_ROLE_KEY`, the two real cases are skipped
and the missing-key case runs. With the key set, both real cases run and only
the missing-key case is skipped. The 10 September command had both the
anonymous and service-role keys, so the two live retention cases and the
anonymous privilege regression ran.

The workflow and its three required secrets are configured, but it exists only
in the local release commits. GitHub's default branch is still at `3189a79`
and has no Actions run history, so none of the results above is a GitHub CI
result yet.

## Verified against the live project

- The retention migration is applied. `cron.job` holds `poker-retention` at
  `17 4 * * *`, active.
- A disposable room `ZZTOP` was created, backdated past its expiry and removed
  by `delete_expired_rooms()`. Its `game_players` row went with it, so the
  cascade works.
- Nothing else was touched: 456 rooms before and after, and the legacy `rooms`,
  `players` and `actions` tables still hold 18, 42 and 919 rows.
- No room is expired yet. The earliest expiry is 13 September 2026, so the
  first real deletion is that night.

## Defects found and fixed during this gate

| What | Why it mattered |
| --- | --- |
| A realtime payload could arrive with no `game_state` | The client published it as a table, blanking the room and throwing `Cannot read properties of undefined (reading 'players')` every two seconds |
| Realtime alone was not reliable enough | A guest could join and the host would sit on the old revision indefinitely. `useGameRoom` now also reads the room every five seconds |
| Host controls were rendered only between hands | Undo and End game were unreachable during a hand. They now also appear behind Options |
| White on `bg-green-600` measured about 3:1 | Under the 4.5:1 the contract requires. Every primary green moved to `green-700` |
| `text-gray-500` on the page background measured about 4:1 | Same failure. Replaced with `text-gray-400` across `app/` and `components/` |
| The QR code SVG had an `img` role and no title | A serious axe violation on every lobby |
| The create flow dropped keyboard focus to the body on each step | Focus now moves to the step heading |
| `next` 16.2.4 carried one critical and several high advisories | Bumped to 16.3.4 with `eslint-config-next` to match. `npm run audit:prod` now reports zero |

## Still open, and why

| Item | Blocked on |
| --- | --- |
| Lighthouse budgets | A deployed preview. `next dev` numbers are meaningless. Set `LHCI_URL` to the preview origin and `LHCI_ROOM_URL` to a live room URL, then run `npm run test:lighthouse` |
| Web Vitals against real traffic | The same preview, plus `NEXT_PUBLIC_TELEMETRY_URL` if a collector is wanted |
| The 2-6 device rehearsal | Real phones and real people. See below |
| Production deployment | Preview, Lighthouse and the hardware rehearsal must pass first |
| GitHub CI | The workflow has not reached the default branch and GitHub reports no workflow runs |

## Supabase source audit

Verdict: **the unintended function boundary is fixed**. The live project and
the checked-in migration were verified on 10 September.

- All five `game_*` tables enable RLS in
  `202609040001_game_state.sql:73-77`. Rooms, players, events and hands have
  explicit `SELECT` grants at line 85, so those reads do not depend on the
  public-table auto-grants that Supabase removes on 30 October 2026.
  `game_commands` deliberately has no read policy or explicit `SELECT` grant.
- The four read policies at lines 79-82 use `using (true)`, so any anonymous
  API caller can enumerate every row. `game_rooms.game_state` stores player
  hole cards and the remaining deck. This is the accepted trusted-friends,
  no-anti-cheat product limitation, but remains a privacy and discovery risk.
- `commit_game_command` at lines 206-285 accepts the client-produced next
  snapshot. It enforces revision and idempotency, but deliberately does not
  reproduce actor authorisation or poker rules in SQL. That is the accepted
  trusted-client limitation, not an adversarial security control.
- `20260909233447_harden_game_privileges.sql` revokes default `PUBLIC`
  function execution, explicitly regrants only the five client RPCs, leaves
  `sync_room_from_snapshot` postgres-only, and leaves
  `delete_expired_rooms` available only to postgres and `service_role`.
- Browser roles now have only `SELECT` on rooms, players, events and hands and
  no table privilege on `game_commands`. The same anonymous helper-call test
  failed before the live migration and passed afterward with PostgreSQL code
  `42501`. Supabase's post-migration security advisor no longer reports either
  internal function.
- The remaining advisor warnings are the five intentional browser RPCs and
  policyless `game_commands`, plus unrelated blocked legacy tables. Performance
  notices concern only unindexed foreign keys on the legacy schema.

## The device rehearsal

The contract asks for at least 20 varied hands across 2 to 6 real devices,
covering heads-up, six-handed, multiple all-ins, an odd-cent split, a
disconnect, a rebuy, a mid-hand join, a host control, spectator mode and a
final cash-out, with chip totals reconciling. That cannot be automated and has
not been done. The automated suite covers every one of those journeys in
browser contexts on one machine.

## The README

The committed `README.md` carried a stray `#   p u b - p o k e r` line, written
by a shell redirect in UTF-16, and the working copy had already removed it.
There was no other user content in the file: it was otherwise the untouched
`create-next-app` template. It has been replaced with real documentation. The
audit baseline recorded the file as encoding-sensitive, which it was, and this
is the resolution of that note.

## Accepted, with no fix planned

- Anonymous enumeration of room snapshots and caller-supplied game commands
  are accepted residual risks for the explicitly trusted-friends,
  no-anti-cheat product. They must not be described as private or adversarially
  secure.
