# Pub Poker

Private Texas Hold'em for two to six friends. It keeps the chips, the cards and
the turn order, so nobody has to. Virtual chips only: no account, no sign-up,
and no real money.

It is built for a group of people who already trust each other. A determined
player with the developer tools open can see the deck. That is a deliberate
limit, not an oversight, and it is stated on the home page as well as here.

## What you need

- Node 22 or later, and npm.
- A Supabase project. The free tier is enough.

## Setting it up

```bash
npm ci
```

Create an ignored `.env.local` and fill it in from
**Supabase → Project Settings → API**:

| Variable | Where it comes from |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Publishable anon key |

Then apply the migrations in `supabase/migrations/`, oldest first, through the
Supabase SQL editor or the CLI. Each one is safe to run twice.

```bash
npm run dev
```

Open <http://localhost:3000>.

## Playing

1. **Create room** walks through three steps: your name, the table settings,
   then a review that shows the exact starting stack.
2. Share the room code, the link or the QR code. Up to six people can sit down.
3. Everyone presses **I am ready**. The host presses **Start the game**.
4. Between hands the host can pause, close registration, move somebody to a
   free seat, remove a player, advance the blinds, undo the last action or end
   the game. During a hand those controls live behind **Options**.
5. **Results and cash out** shows what everybody paid in, what they finished
   on, and the net. The nets always come to zero.

Two extra views, neither of which takes a seat or can change the game:

- `?display=table` — a shared screen for the middle of the table.
- `?spectate=1` — watching without playing.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run check` | Lint, types and the unit suite |
| `npm run test:unit` | Unit and property tests |
| `npm run test:integration` | Against a real Supabase project |
| `npm run test:e2e` | Playwright, several browsers at one table |
| `npm run test:poker-exhaustive` | All 2,598,960 five-card hands |
| `npm run test:lighthouse` | Performance budgets, needs a deployed preview |
| `npm run audit:prod` | Production dependency audit |

The local release gate is `npm run check`, `npm run test:integration`,
`npm run test:e2e`, `npm run test:poker-exhaustive`, `npm run build` and
`npm run audit:prod`. A deployed preview must also pass Lighthouse with both
`LHCI_URL` and a live `LHCI_ROOM_URL`. `docs/release-checklist.md` records the
last run and the security work still required before production.

## How it is put together

Every change to a game is one command against one canonical state, committed in
a single database transaction with a revision check. Two people tapping at once
cannot lose or create chips.

- `lib/poker/` — the rules. No database, no React, no clock. `engine.ts` takes
  a state and a command and returns the next state or an error.
- `lib/persistence/` — the only door to Supabase, through revisioned SQL
  functions.
- `hooks/` — realtime, presence, session and the turn clock.
- `components/`, `app/` — the screens. They read `getLegalActions` and never
  decide what is legal themselves.

`docs/architecture.md` has the detail. `docs/poker-rules.md` is the house
rules. `docs/operations.md` covers deployment, retention and what to do when
something breaks.

## Data and retention

Rooms, players, commands, hands and events are deleted seven days after a
room's last activity, all together. The host can end a game at any time. No
email address, password or account exists to delete.

The trusted-friends limit applies to the database as well as the UI: an
anon-key API caller can enumerate active room snapshots, including cards. This
is an accepted no-anti-cheat limitation, not private-card security. Do not
treat a room code as database authorisation. The maintenance functions are
separately restricted by `20260909233447_harden_game_privileges.sql`.
