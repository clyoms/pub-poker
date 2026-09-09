'use client';

export const dynamic = 'force-dynamic';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { getGameRepository } from '@/lib/supabase';
import { useGameRoom } from '@/hooks/useGameRoom';
import { usePresence } from '@/hooks/usePresence';
import { useRoomSession } from '@/hooks/useRoomSession';
import { useTurnNotification } from '@/hooks/useTurnNotification';
import { useTurnTimer } from '@/hooks/useTurnTimer';
import { formatMoney } from '@/lib/poker/money';
import type { RepositoryError } from '@/lib/persistence/game-repository';
import { createParticipantSession } from '@/lib/session/participant-session';
import {
  isTimeoutProposer,
  nextHostAfterGrace,
  timeoutActionForCurrentActor,
  turnTimeoutAction,
  withPresence,
} from '@/lib/session/presence';
import type { GameCommand, PlayerAction } from '@/lib/poker/types';
import ActionBar from '@/components/ActionBar';
import ActionHistory from '@/components/ActionHistory';
import ConnectionBanner from '@/components/ConnectionBanner';
import ErrorState from '@/components/ErrorState';
import GameTable from '@/components/GameTable';
import HostControls, { type HostAction } from '@/components/HostControls';
import Lobby from '@/components/Lobby';
import NotificationSettings from '@/components/NotificationSettings';
import ReconnectState from '@/components/ReconnectState';
import type { SeatAction } from '@/components/SeatMap';
import ShowdownReveal from '@/components/ShowdownReveal';
import TableDisplay from '@/components/TableDisplay';
import WinnerAnnouncement from '@/components/WinnerAnnouncement';

const IN_HAND = ['preflop', 'flop', 'turn', 'river', 'showdown'];

/**
 * The room, on the revisioned command path.
 *
 * Every change goes through one atomic command against the canonical game
 * state, so two honest clients can no longer lose chips or deal a street
 * twice. The page holds no game rules of its own: it reads state, renders it,
 * and submits commands. Legality comes from `getLegalActions` inside the
 * action bar, which is the same function the engine consults.
 */
function RoomView() {
  const { id } = useParams<{ id: string }>();
  const roomId = (id ?? '').toUpperCase();
  const router = useRouter();
  const searchParams = useSearchParams();
  const repository = useMemo(() => getGameRepository(), []);

  // The two read-only modes. Neither creates a participant, and neither can
  // submit a command, so a shared screen cannot fold somebody by accident.
  const mode: 'play' | 'table' | 'spectate' = searchParams.get('display') === 'table'
    ? 'table'
    : searchParams.get('spectate') === '1'
      ? 'spectate'
      : 'play';

  const { session, adopt, clear } = useRoomSession(roomId);
  const activeSession = mode === 'play' ? session : null;
  const { snapshot, loading, committing, error, reload, submit } = useGameRoom(repository, roomId);
  const { connection, participants } = usePresence(repository, activeSession);

  const [joinName, setJoinName] = useState('');
  const [joinError, setJoinError] = useState<RepositoryError | null>(null);
  const [joining, setJoining] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [dismissedSettlement, setDismissedSettlement] = useState<string | null>(null);

  const state = snapshot?.state ?? null;
  const me = state && activeSession
    ? state.players.find((player) => player.id === activeSession.participantId) ?? null
    : null;
  const isHost = Boolean(state && activeSession && state.hostId === activeSession.participantId);
  const busy = committing || joining;

  const timer = useTurnTimer(state);
  const isMyTurn = Boolean(state && me && state.currentActorId === me.id);
  const alerts = useTurnNotification(isMyTurn);

  // The table watchdog. Presence lives in the participant rows, never in the
  // snapshot, so the live rows are merged in before any question is asked.
  // Without this a player who walks away blocks the hand for ever and an
  // absent host leaves nobody able to deal. One client proposes, chosen by
  // lowest connected seat, so the rest are not shown a revision conflict they
  // did nothing to cause.
  useEffect(() => {
    if (!snapshot?.state || !activeSession) return;
    const tick = () => {
      const live = withPresence(snapshot.state, participants);
      if (!isTimeoutProposer(live, activeSession.participantId)) return;
      const envelope = { commandId: crypto.randomUUID(), expectedVersion: snapshot.stateVersion };
      const heir = nextHostAfterGrace(live, Date.now());
      if (heir) {
        void submit({ ...envelope, type: 'TRANSFER_HOST', playerId: heir });
        return;
      }
      // Absence first, then the turn clock. Both end in the same command, and
      // the deadline in the state is what makes it fire once, at one instant,
      // however many tabs are open.
      const action = timeoutActionForCurrentActor(live, Date.now()) ?? turnTimeoutAction(live, Date.now());
      if (action && live.currentActorId) {
        void submit({
          ...envelope,
          type: 'PLAYER_ACTION',
          playerId: live.currentActorId,
          handNumber: live.handNumber,
          action,
        });
      }
    };
    const interval = window.setInterval(tick, 2_000);
    return () => window.clearInterval(interval);
  }, [activeSession, participants, snapshot, submit]);

  const nextCommand = useCallback(() => ({
    commandId: crypto.randomUUID(),
    expectedVersion: snapshot?.stateVersion ?? 0,
  }), [snapshot?.stateVersion]);

  const handleJoin = useCallback(async () => {
    const name = joinName.trim();
    if (!name) {
      setJoinError({ code: 'VALIDATION_ERROR', message: 'Enter the name the table will see.' });
      return;
    }
    setJoining(true);
    setJoinError(null);
    // Build the identity, take the seat, and only then adopt it. Adopting
    // first starts the presence heartbeat for somebody who is not seated, and
    // the table answers PARTICIPANT_NOT_RECOGNIZED to every beat.
    const candidate = createParticipantSession(roomId, name);
    const result = await repository.joinRoom({ roomId, name, participantId: candidate.participantId });
    setJoining(false);
    if (!result.ok) {
      setJoinError(result.error);
      return;
    }
    adopt(candidate);
    await reload();
  }, [adopt, joinName, reload, repository, roomId]);

  const handleAction = useCallback((action: PlayerAction, amount?: number) => {
    if (!state || !activeSession) return;
    void submit({
      ...nextCommand(),
      type: 'PLAYER_ACTION',
      playerId: activeSession.participantId,
      handNumber: state.handNumber,
      action,
      amount,
    });
  }, [activeSession, nextCommand, state, submit]);

  const handleHostAction = useCallback(async (action: HostAction) => {
    if (!state || !activeSession || !snapshot) return;
    if (action === 'UNDO') {
      const result = await repository.undoLastCommand({
        roomId,
        expectedVersion: snapshot.stateVersion,
        commandId: crypto.randomUUID(),
        playerId: activeSession.participantId,
      });
      if (result.ok) await reload();
      return;
    }
    const envelope = nextCommand();
    const playerId = activeSession.participantId;
    // The buttons name what the host sees. The engine names what it does, so
    // the two registration buttons collapse into one command with a flag.
    const command: GameCommand = action === 'START_HAND' || action === 'NEXT_HAND'
      ? { ...envelope, type: action }
      : action === 'OPEN_REGISTRATION' || action === 'CLOSE_REGISTRATION'
        ? { ...envelope, type: 'SET_REGISTRATION', playerId, open: action === 'OPEN_REGISTRATION' }
        : { ...envelope, type: action, playerId };
    void submit(command);
  }, [activeSession, nextCommand, reload, repository, roomId, snapshot, state, submit]);

  const handleSeatAction = useCallback((action: SeatAction) => {
    if (!activeSession) return;
    const envelope = nextCommand();
    void submit(action.type === 'REMOVE'
      ? { ...envelope, type: 'REMOVE_PLAYER', playerId: activeSession.participantId, targetPlayerId: action.playerId }
      : {
        ...envelope, type: 'ASSIGN_SEAT', playerId: activeSession.participantId,
        targetPlayerId: action.playerId, seat: action.seat ?? 0,
      });
  }, [activeSession, nextCommand, submit]);

  const handleReady = useCallback((ready: boolean) => {
    if (!activeSession) return;
    void submit({ ...nextCommand(), type: 'SET_READY', playerId: activeSession.participantId, ready });
  }, [activeSession, nextCommand, submit]);

  const handleRebuy = useCallback(() => {
    if (!activeSession) return;
    setShowOptions(false);
    void submit({ ...nextCommand(), type: 'REBUY', playerId: activeSession.participantId });
  }, [activeSession, nextCommand, submit]);

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <p className="text-gray-400">Loading the table…</p>
      </div>
    );
  }

  // A failure with no table to show is the only full-page error. Anything that
  // happens mid-hand stays inline, so the game never disappears under a banner.
  if (!snapshot || !state) {
    return (
      <ErrorState
        variant="page"
        error={error ?? { code: 'ROOM_NOT_FOUND', message: 'This room could not be loaded.' }}
        onRetry={() => void reload()}
        onRefresh={() => void reload()}
        onHome={() => router.push('/')}
      />
    );
  }

  if (mode !== 'play') return <TableDisplay state={state} mode={mode} />;

  if (!activeSession || !me) {
    const full = state.players.length >= 6;
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-6">
        <h1 className="text-center text-lg font-semibold text-gray-100">Table {state.roomId}</h1>
        <p className="text-center text-sm text-gray-400">
          {state.players.length} of 6 seated{state.status === 'active' ? ', a hand is in progress' : ''}
        </p>
        {joinError && <ErrorState error={joinError} onRetry={() => setJoinError(null)} onHome={() => router.push('/')} />}
        {activeSession && !me && <ReconnectState state={state} me={null} onRejoin={() => clear()} />}
        <label className="text-sm text-gray-400" htmlFor="join-name">Your name</label>
        <input
          id="join-name"
          value={joinName}
          onChange={(event) => setJoinName(event.target.value)}
          maxLength={40}
          disabled={busy || full}
          className="rounded-xl border border-gray-700 bg-gray-900 px-4 py-3 text-gray-100"
        />
        <button
          type="button"
          onClick={() => void handleJoin()}
          disabled={busy || full}
          className="rounded-2xl bg-green-700 py-4 font-bold text-white disabled:opacity-40"
        >
          {full ? 'This table is full' : joining ? 'Taking a seat…' : 'Take a seat'}
        </button>
        {state.status === 'active' && !full && (
          <p className="text-center text-xs text-gray-400">You will be dealt in on the next hand.</p>
        )}
        <Link href={`/room/${state.roomId}?spectate=1`} className="text-center text-xs text-gray-400 underline">
          Watch without taking a seat
        </Link>
      </main>
    );
  }

  const inHand = IN_HAND.includes(state.phase);
  const showSettlement: boolean = state.phase === 'settled'
    && state.settlement !== null
    && dismissedSettlement !== state.settlement.settledAt;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col gap-4 px-4 pb-10 pt-4">
      <div className="flex items-center justify-between">
        <p className="font-mono text-sm text-gray-400">{state.roomId}</p>
        <button
          type="button"
          onClick={() => setShowOptions(!showOptions)}
          aria-label="Options"
          aria-expanded={showOptions}
          className="px-3 text-2xl text-gray-400"
        >
          ⋯
        </button>
      </div>

      <ConnectionBanner connection={connection} committing={committing} />
      <ReconnectState state={state} me={me} />
      {me.status === 'waiting_next_hand' && (
        <p className="rounded-xl border border-gray-700 bg-gray-800 px-4 py-2 text-center text-sm text-gray-300">
          You will be dealt in on the next hand.
        </p>
      )}
      {error && (
        <ErrorState error={error} onRetry={() => void reload()} onRefresh={() => void reload()} onHome={() => router.push('/')} />
      )}

      {showOptions && (
        <div className="flex flex-col gap-3 rounded-2xl border border-gray-700 bg-gray-800 p-4">
          <button
            type="button"
            onClick={handleRebuy}
            disabled={busy || state.settings.rebuyPolicy !== 'open'}
            className="rounded-xl bg-yellow-700 py-3 text-sm font-semibold text-white disabled:opacity-40"
          >
            Rebuy {formatMoney(state.settings.buyIn)}
          </button>
          {state.settings.rebuyPolicy !== 'open' && (
            <p className="text-center text-xs text-gray-400">This table does not allow rebuys.</p>
          )}
          <NotificationSettings
            preferences={alerts.preferences}
            permission={alerts.permission}
            onChange={alerts.setPreferences}
            onRequestPermission={() => void alerts.requestPermission()}
          />
          {/*
            Undo and end game are needed most in the middle of a hand, and the
            lobby is gone then. The options panel is where they live while the
            cards are out, so no host control is ever out of reach.
          */}
          {isHost && inHand && (
            <HostControls
              state={state}
              isHost={isHost}
              busy={busy}
              onAction={(action) => void handleHostAction(action)}
            />
          )}
          <div className="flex flex-wrap gap-2 text-xs">
            <Link href={`/room/${state.roomId}/results`} className="rounded-xl bg-gray-700 px-3 py-2 font-semibold text-gray-100">
              Results and cash out
            </Link>
            <Link href={`/room/${state.roomId}?display=table`} className="rounded-xl border border-gray-600 px-3 py-2 font-semibold text-gray-300">
              Open the tabletop display
            </Link>
          </div>
        </div>
      )}

      {inHand && timer.secondsRemaining !== null && (
        <div
          role="status"
          aria-live="off"
          className="flex items-center gap-2 rounded-xl border border-gray-700 bg-gray-900 px-3 py-2"
        >
          <span className="text-[11px] uppercase tracking-widest text-gray-400">
            {isMyTurn ? 'Your turn' : 'Turn clock'}
          </span>
          <span className="h-1.5 flex-1 overflow-hidden rounded bg-gray-800">
            <span
              data-timer-bar
              className={`block h-full ${timer.fraction < 0.25 ? 'bg-red-500' : 'bg-green-500'}`}
              style={{ width: `${Math.round(timer.fraction * 100)}%` }}
            />
          </span>
          <span data-timer-seconds className="w-8 text-right font-mono text-sm text-gray-200">
            {timer.secondsRemaining}s
          </span>
        </div>
      )}

      {(inHand || state.phase === 'settled') && <GameTable state={state} viewerId={me.id} />}

      {state.settlement?.reason === 'showdown' && state.phase === 'settled' && <ShowdownReveal state={state} />}

      {showSettlement && state.settlement && (
        <WinnerAnnouncement
          key={state.settlement.settledAt}
          state={state}
          onDismiss={() => setDismissedSettlement(state.settlement?.settledAt ?? null)}
        />
      )}

      {inHand && <ActionBar state={state} playerId={me.id} busy={busy} onAct={handleAction} />}

      {!inHand && (
        <Lobby
          state={state}
          myId={me.id}
          isHost={isHost}
          busy={busy}
          onHostAction={(action) => void handleHostAction(action)}
          onSeatAction={handleSeatAction}
          onReady={handleReady}
        />
      )}

      {state.status === 'finished' && (
        <Link
          href={`/room/${state.roomId}/results`}
          className="rounded-2xl bg-green-700 py-3 text-center text-sm font-bold text-white"
        >
          See the final result
        </Link>
      )}

      <ActionHistory state={state} />
    </main>
  );
}

export default function RoomPage() {
  return (
    <Suspense fallback={<div className="flex min-h-dvh items-center justify-center"><p className="text-gray-400">Loading the table…</p></div>}>
      <RoomView />
    </Suspense>
  );
}
