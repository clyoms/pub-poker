# Release checklist

Last run: 8 September 2026, on Windows 11, Node 22, against Supabase project
`xobkoeuvaglnfbzmqpss`. Nothing was committed, pushed or deployed.

## The automated gate

| Command | Exit code | Result |
| --- | --- | --- |
| `npm ci` | 0 | Clean install from the lockfile |
| `npm run check` | 0 | Lint clean, types clean, 187 tests in 22 files |
| `npm run test:integration` | 0 | 25 passed, 1 skipped |
| `npm run test:e2e` | 0 | 100 passed across desktop 1440x900 and mobile 390x844 |
| `npm run test:poker-exhaustive` | 0 | All 2,598,960 five-card hands, 71 seconds |
| `npm run build` | 0 | 6 routes, 2 static and 4 built on demand |
| `npm run audit:prod` | 0 | 0 vulnerabilities |
| `npm run test:lighthouse` | not run | Needs a deployed preview. See below |

The retention file has two real cleanup cases and one inverse configuration
case. Without `SUPABASE_TEST_SERVICE_ROLE_KEY`, the two real cases are skipped
and the missing-key case runs. With the key set, both real cases run and only
the missing-key case is skipped. The 8 September command did not have the key,
so retention was instead verified by hand against the live project, recorded
below.

The workflow in `.github/workflows/ci.yml` exists only in the local release
commit. GitHub's default branch is still at `3189a79` and has no Actions
workflow or run history, so none of the results above is a GitHub CI result.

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
| Supabase function privileges | A new migration must revoke default `PUBLIC` execution on every public function, explicitly regrant only the five client RPCs to `anon`/`authenticated`, keep `delete_expired_rooms` service-role-only, and make `sync_room_from_snapshot` internal. Source evidence is below |
| Lighthouse budgets | A deployed preview. `next dev` numbers are meaningless. Set `LHCI_URL` to the preview origin and `LHCI_ROOM_URL` to a live room URL, then run `npm run test:lighthouse` |
| Web Vitals against real traffic | The same preview, plus `NEXT_PUBLIC_TELEMETRY_URL` if a collector is wanted |
| The 2-6 device rehearsal | Real phones and real people. See below |
| Production deployment | Chulainn's decision. Nothing has been deployed |
| GitHub CI | The workflow has not reached the default branch and GitHub reports no workflow runs |
| `SUPABASE_TEST_SERVICE_ROLE_KEY` in CI | Add it as a GitHub Actions secret. It is referenced only by the integration step on `main` pushes or manual runs of `main`, never by a pull-request/other-branch step, and must never be prefixed `NEXT_PUBLIC_` |

## Supabase source audit

Verdict: **do not ship the current SQL boundary to production**. This is a
source-based finding; no live privilege probe or database mutation was run.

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
- Every client RPC is `SECURITY DEFINER` and explicitly granted at lines
  342-346, but the migration never revokes PostgreSQL's default `EXECUTE` from
  `PUBLIC`. The grants therefore do not define an exclusive allow-list.
- `202609071400_sync_participant_rows.sql:27-61` creates the internal
  `SECURITY DEFINER` helper `sync_room_from_snapshot` in `public` without any
  revoke. A direct caller can change the host/settings, delete participant
  rows, and reseat players for a supplied room.
- `202609040002_retention.sql:13-36` grants
  `delete_expired_rooms()` to `service_role` but does not revoke `PUBLIC`, so
  source alone does not make it service-role-only. A clean project using the
  new explicit-grant defaults also needs `UPDATE` on `game_rooms` for the
  retention test's direct service-role backdate.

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
