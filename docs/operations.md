# Operations

## Environment

Two variables are required and safe in the browser; two more are optional.
Create them in an ignored `.env.local` for development and in the Vercel
project settings for deployments.

| Variable | Required | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Publishable anon key |
| `NEXT_PUBLIC_TELEMETRY_URL` | No | With none set, nothing is sent |
| `NEXT_PUBLIC_POKER_TEST_MODE` | No | Tests only. Never set it in production |

The app fails loudly at first use with a missing variable rather than
half-working: `getClient()` throws and names both variables.

## Migrations

Apply everything in `supabase/migrations/`, oldest first, through the Supabase
SQL editor or `supabase db push`. Each file is written to be safe to run twice.

| File | What it does |
| --- | --- |
| `202609040001_game_state.sql` | The revisioned schema and its functions |
| `202609071400_sync_participant_rows.sql` | `sync_room_from_snapshot`, called inside `commit_game_command` |
| `202609040002_retention.sql` | `delete_expired_rooms` and the daily job |

`supabase/rollback/` holds the previous body of each replaced function. To roll
one back, run the matching file: every one is a `create or replace function`,
so it swaps the body without touching data.

### Adding a field the SQL reads

If you add a field to the snapshot that any SQL function reads, add it to
`sync_room_from_snapshot` as well. `game_rooms.settings` and
`game_rooms.host_id` both drifted for exactly this reason: the snapshot changed
and the column the SQL read did not.

## Retention

`delete_expired_rooms()` deletes every room past its `expires_at`, which is
seven days after the room's last activity. Deletion cascades to players,
commands, hands and events, so there is one statement and one place to forget a
table.

The migration schedules it daily at 04:17 UTC through `pg_cron`. If `pg_cron`
is not available on the plan, the migration says so in a notice and installs
the function anyway. Call it from any external scheduler:

```sql
select public.delete_expired_rooms();
```

To check what is waiting to go:

```sql
select count(*) from public.game_rooms where expires_at < now();
```

## Deployment

The app is a standard Next.js 16 build and deploys to Vercel unchanged.

1. Set both Supabase variables in the Vercel project.
2. Deploy a preview and run the smoke checklist below.
3. Run `npm run test:lighthouse` with `LHCI_URL` set to the preview origin and
   `LHCI_ROOM_URL` set to the full URL of a live room created on that preview.
   `LHCI_URL` targets the public home/create/join routes; `LHCI_ROOM_URL` adds
   the room-code game route required by the performance
   contract.
   Never run it against `next dev`: the development server ships unminified
   code and its own overlay, so its numbers mean nothing.
4. Promote to production only after `docs/release-checklist.md` is complete.

### Smoke checklist for a preview

- `/` loads over HTTPS and states what the app is and is not.
- Create a room. The default €20 table creates a €20.00 stack.
- Join from a second device using the QR code.
- Play one hand to a result. The winner panel names the pot and the winner.
- Open `/room/<code>/results`. The net total reads `€0.00`.
- Reload mid-hand. The seat, the stack and the turn all survive.
- Open `?display=table` and `?spectate=1`. Neither takes a seat.

### Rolling back

Vercel keeps every previous deployment. Promote the last good one from the
dashboard; it takes effect immediately and needs no rebuild.

Database migrations do not roll back with it. Function bodies can be reverted
from `supabase/rollback/`. Nothing in the current migration set drops a column
or moves data, so a code rollback alone is safe.

## Telemetry

`lib/telemetry.ts` sends nothing unless `NEXT_PUBLIC_TELEMETRY_URL` is set.
When it is:

- Room codes are hashed. The hash cannot be turned back into a code.
- Names, participant ids, hole cards, the deck and the board are replaced with
  `[redacted]` by key name, before anything is serialised.
- Only two kinds of event exist: a caught render error, and a Web Vital.
- Failures to send are swallowed. Telemetry never stops a hand.

`components/GlobalErrorBoundary.tsx` catches a render failure, reports it, and
shows a screen with a reload and a home button rather than a white page.

## When something breaks

| What you see | Where to look |
| --- | --- |
| Everyone stuck on an old hand | Realtime. The five-second read should mask it; check the Supabase Realtime logs |
| "Service unavailable" on join | The project is paused or the URL is wrong. `getRoom` maps DNS and network faults to their own code |
| "Game moved on" after a tap | Normal. Two people acted at once, and the loser's client reloaded |
| A request that never returns | Every call carries an eight-second `AbortSignal`, which surfaces as `REQUEST_TIMEOUT` |
| Chips do not add up | They cannot: the engine refuses to store a state that breaks conservation. Capture the room code and the revision and open an issue |

## Security posture

`next.config.ts` sets `X-Frame-Options: DENY`, `nosniff`, a strict referrer
policy, an empty permissions policy and HSTS. These stop another site framing
the app or reading a room code out of a referrer.

They do not make the room code a database authorisation boundary. The current
anonymous read policy permits an anon-key API caller to enumerate every active
room snapshot, including the deck and player hole cards. That is an accepted
residual risk of the trusted-friends, no-anti-cheat model. The 10 September
privilege-hardening migration separately restricts the internal snapshot
synchroniser to the database owner and retention cleanup to the database owner
and service role.

The service-role key is used only by the retention integration cases on a
`main` push or a manual CI run of `main`. Store it as the GitHub Actions secret
`SUPABASE_TEST_SERVICE_ROLE_KEY`; never expose it to pull-request or
other-branch code, prefix it with `NEXT_PUBLIC_`, put it in Vercel's browser
environment, or print it.
