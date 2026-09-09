# House rules

No-limit Texas Hold'em, two to six players, virtual chips. Where a situation is
not settled below, the [Poker TDA rules](https://www.pokertda.com/view-poker-tda-rules/)
decide it.

## Money

- Every amount is a whole number of cents. `€1.23` is `123`.
- Buy-in range is €1.00 to €10,000.00. Your starting stack is the buy-in
  exactly.
- Chip denominations are decoration. The engine counts cents, so any valid
  buy-in works even when no set of chips can build it. The breakdown says how
  much it could not represent.
- A rebuy adds exactly one buy-in, and only between hands.

## Seats, button and blinds

- Six seats. A seat is taken atomically, so two people joining at once always
  get different ones.
- After each hand the button moves clockwise to the next funded, ready seat.
  Sitting-out, waiting and eliminated seats are skipped.
- Three to six players: small blind left of the button, big blind next, and
  the first action pre-flop is left of the big blind.
- Heads up: the button posts the small blind and acts first pre-flop. The big
  blind acts first on every later street, and keeps the option to check or
  raise pre-flop once everybody has matched the blind.
- Antes are off by default. When on, each player posts as much as their stack
  allows, before the blinds.
- A blind schedule is optional. Levels change between hands, never during one.

## Dealing

- A standard 52-card deck, shuffled with Fisher-Yates from
  `crypto.getRandomValues`.
- Two rounds, one card at a time, clockwise from the seat left of the button.
- One card burned before the flop, the turn and the river.
- No card is ever dealt twice. The engine asserts it after every command.

## Betting

- A street ends only when everybody who can act has responded since the last
  full bet or raise, and each of them has folded or matched the highest bet.
- **Check** only when you owe nothing.
- **Call** pays the lesser of what you owe and your whole stack.
- **Bet** only when nobody has bet this street. The minimum is one big blind,
  unless your stack is smaller.
- **Raise** only when facing a bet. A full raise is at least the size of the
  previous full bet or raise.
- **All in** is treated as a call, a bet or a raise, depending on the total.
- A short all-in raise is accepted, but it does not reopen the betting for
  anybody who has already acted. Several short all-ins together do reopen it
  once they add up to one full raise.
- If everybody left is all in, or one player can still bet and has matched
  everybody, the rest of the board is dealt at once and the hand goes to a
  showdown. Nobody is asked to check into an empty street.

## What is refused

An action is refused, with no change to the game and no entry in the history,
when it comes from somebody who is not the current actor, from a player who is
folded, all in, sitting out or waiting, when the hand number is stale, when the
revision is stale, when the command has already been processed, or when the
amount is not a whole non-negative number of cents inside the legal range.

## Pots and settlement

- Pots are built from each player's total contribution across the hand. Every
  distinct contribution level makes a tier.
- A folded player's chips stay in the pot. A folded player never wins one.
- Each pot is evaluated on its own, among the players eligible for it.
- A tied pot splits in whole cents. Any odd cents go one at a time, clockwise,
  starting with the first winning seat left of the button.
- If everybody else folds, the last player left takes every pot without showing
  a card.
- At a showdown the final-street aggressor shows first. With no river
  aggressor, it goes clockwise from the first contender left of the button.
  Every contender's cards are exposed automatically, so nobody can stall.

After every hand `sum(stacks) + sum(unawarded pots)` equals what it was before,
plus any rebuys taken between hands. The engine checks this after every
accepted command and refuses to store a state that breaks it.

## Absence

- Sixty seconds without a heartbeat and you are away. If it is your turn, you
  are checked when you owe nothing and folded when you do.
- The turn clock, when enabled, does the same at its deadline.
- Sixty seconds without the host and host responsibility passes clockwise to
  the next connected seat. The button does not move.

## Ending

- Fewer than two funded, ready players and the table waits.
- Only the host ends the game. The cash-out summary stays available until the
  seven-day retention cleanup removes the room.

## What this is not

There is no anti-cheat and none is claimed. Everyone at the table is trusted.
Cards are shuffled in the browser and a determined player with developer tools
can see the deck. The revision checks, unique seats and single-transaction
commands exist to protect honest players from double taps, refreshes and slow
connections, not from each other.
