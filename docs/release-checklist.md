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

The one skipped integration test is the retention suite, which needs
`SUPABASE_TEST_SERVICE_ROLE_KEY`. Retention was instead verified by hand
against the live project, recorded below.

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
| Lighthouse budgets | A deployed preview. `next dev` numbers are meaningless, so the run is deliberately not attempted locally. Set `LHCI_URL` to the preview origin and run `npm run test:lighthouse` |
| Web Vitals against real traffic | The same preview, plus `NEXT_PUBLIC_TELEMETRY_URL` if a collector is wanted |
| The 2-6 device rehearsal | Real phones and real people. See below |
| Production deployment | Chulainn's decision. Nothing has been deployed |
| `SUPABASE_TEST_SERVICE_ROLE_KEY` in CI | Would turn the retention integration suite on |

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

None. No P0, P1, P2 or P3 defect is open.
