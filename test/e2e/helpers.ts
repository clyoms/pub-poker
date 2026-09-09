/**
 * The shared journeys now live in test/helpers/multi-player.ts, which is where
 * the plan puts them. This file stays so the specs written before that move
 * keep their imports.
 */
export {
  actAsCurrent,
  assertNoHorizontalOverflow,
  checkOrCall,
  closeAll,
  createRoom,
  currentActor,
  joinAs,
  seatOf,
  seatTable,
  stacks,
  startHand,
  waitForResult,
  watchForBrowserProblems,
  SLOW,
  type Table,
} from '../helpers/multi-player';
