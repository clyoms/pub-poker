# Architecture

## The one rule everything else follows

There is exactly one canonical game state, it lives in `game_rooms.game_state`,
and it changes only through `commit_game_command`. Nothing else writes a chip.

A change is a command. A command carries the revision the client believed it
was acting on. The database compares that revision, applies the change and
increments it inside one transaction, or refuses the whole thing. That single
rule is what stops two honest players double-tapping a call and taking the pot
to a number nobody put in.

## The layers

```
app/            screens and routing
components/     views. They read state and submit commands. No rules.
hooks/          realtime, presence, session, turn clock
lib/poker/      the rules. Pure: no database, no React, no clock, no randomness
lib/persistence/the only door to Supabase
lib/session/    who you are, and who is still here
supabase/       schema, migrations, rollbacks
```

### `lib/poker` is pure on purpose

`engine.ts` exports one function:

```
applyCommand(state, command, context) -> { ok: true, state, events }
                                       | { ok: false, state, error }
```

`context` supplies the current time and, for a new hand, a shuffled deck.
Nothing inside reads a clock or a random source. That is why the same command
replays identically in a test, in the browser and in a property run of ten
thousand generated sequences.

A failed result returns the exact state it was given. No half-applied command
exists at any point.

| Module | Holds |
| --- | --- |
| `types.ts` | Every shape, including `ChipAmount`, which is whole cents |
| `money.ts` | Parsing, formatting, buy-in validation |
| `deck.ts` | 52 unique cards, Fisher-Yates with an injected random source |
| `rules.ts` | Positions, turn order, `getLegalActions`, `startBlockers` |
| `pots.ts` | Pot tiers, eligibility, splits, odd cents |
| `engine.ts` | `applyCommand` |
| `invariants.ts` | Chip conservation, card uniqueness, actor validity |

`getLegalActions` is the seam between the rules and the screen. The action bar
renders from it and only from it, so a button can never offer something the
engine will refuse. Every disabled action carries the engine's own sentence.

### Money is always whole cents

`ChipAmount` is a branded integer. There is no floating-point euro anywhere in
state, storage, props or tests. `formatMoney(123)` is `€1.23`. A €1.23 buy-in
gives a €1.23 stack even when no chip denomination can build it, and the
breakdown says so.

## How a hand moves

1. The host sends `START_HAND` with a freshly shuffled deck.
2. The engine seats the button, posts antes and blinds, deals two rounds
   clockwise from the button, and sets the first actor.
3. Each `PLAYER_ACTION` is validated against `getLegalActions`, applied, and
   the pending-actor list is rebuilt. A full raise reopens the action; a short
   all-in does not.
4. When nobody is left to act, the next street is burned and dealt. If every
   contender is all in, the rest of the board runs out at once.
5. At the river, or when only one contender is left, the hand settles. Pots are
   built from each player's total contribution, evaluated separately, split in
   whole cents, and odd cents go clockwise from the button.
6. The settlement records the winners, the contenders, and the reveal order,
   so every device shows the same showdown in the same order.

`showdown` is never a resting phase. The engine settles as soon as the river
betting closes, so the committed state goes straight from `river` to `settled`.
The reveal is driven from `settlement.revealOrder`, not from the phase.

## Persistence and concurrency

| Function | Guarantee |
| --- | --- |
| `create_room` | Room and host player in one transaction |
| `join_room` | Lowest free seat, atomically, six-seat cap enforced by a unique index |
| `commit_game_command` | Command insert, revision check, snapshot write and ordered events, all or nothing |
| `undo_last_command` | Only the latest player action, only before the next deal |
| `sync_room_from_snapshot` | Copies snapshot fields the SQL functions read back into their own columns |

That last one matters more than it looks. `join_room` reads
`game_rooms.settings`, and nothing used to write it after `create_room`, so
closing registration changed the snapshot and left the door wide open. If you
add a field any SQL function reads, add it to `sync_room_from_snapshot` too.

## Staying in step

Three mechanisms, in order of speed:

1. **Realtime.** A Postgres change pushes the new row. `reconcileRevision`
   drops anything at or below the local revision, applies exactly the next one,
   and asks for a full read on a gap.
2. **A five-second read.** The socket can drop, error, or hand over a record it
   could not deliver. A table frozen on an old revision is the worst failure
   this app has, so `useGameRoom` also reads the room every five seconds and
   publishes anything newer.
3. **A participant poll.** Presence lives in `game_players`, never in the
   snapshot, because a heartbeat must not bump the revision. `usePresence`
   reads the roster every ten seconds.

A realtime payload without `game_state` is treated as a reason to read, never
as a new state. Publishing one blanked the table and crashed every reader.

## Absence and the clock

Two watchdogs run on a two-second tick, and only one client runs them: the
lowest connected seat proposes, so several tabs cannot all submit the same
automatic action and hand everybody else a revision conflict.

- **The turn clock.** `turnDeadlineAt` is set by the engine from the command
  timestamp, so every device counts to the same instant and a refresh does not
  give the current player a fresh minute. Past it, they are checked if they owe
  nothing and folded if they do not.
- **The host.** Sixty seconds after the host was last seen, host responsibility
  passes clockwise to the next connected seat. It is a revisioned event and it
  does not move the button.

## Identity

One participant record per room in `localStorage`, keyed by room code. Refresh
and browser restart come back to the same seat. `beforeunload` never deletes a
player. There are no accounts, so there is nothing to sign in to and nothing to
recover.

## Testing shape

| Suite | What it can prove |
| --- | --- |
| `test/unit/poker` | Every rule boundary |
| `test/property` | Invariants hold after thousands of generated commands |
| `test/unit/components` | Screens render committed state, and an axe scan |
| `test/integration` | The SQL functions, against a real project |
| `test/e2e` | Several browsers at one table, plus a real axe and layout scan |
| `test/exhaustive` | All 2,598,960 five-card hands |

The end-to-end suite is where integration defects actually surface. A realtime
payload with no record, a socket that drops, a control rendered in only one
phase: none of those are visible to a component test.
