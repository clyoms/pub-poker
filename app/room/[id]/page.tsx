'use client';

export const dynamic = 'force-dynamic';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useRoom } from '@/hooks/useRoom';
import { usePlayers } from '@/hooks/usePlayers';
import { useMyTurn } from '@/hooks/useMyTurn';
import { startHand, transferHostIfNeeded } from '@/lib/game-engine';
import { removePlayer, updatePlayer } from '@/lib/supabase';
import { processBuy } from '@/lib/game-engine';
import PlayerList from '@/components/PlayerList';
import CommunityCards from '@/components/CommunityCards';
import HoleCards from '@/components/HoleCards';
import PotDisplay from '@/components/PotDisplay';
import ActionBar from '@/components/ActionBar';
import QRCodeDisplay from '@/components/QRCodeDisplay';
import ShowdownReveal from '@/components/ShowdownReveal';
import WinnerAnnouncement from '@/components/WinnerAnnouncement';
import { Player } from '@/types';

interface WinInfo {
  winners: Player[];
  handName: string;
  potAmount: number;
}

export default function RoomPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { room, loading: roomLoading } = useRoom(id);
  const { players, loading: playersLoading } = usePlayers(id);
  const [myId, setMyId] = useState<string | null>(null);
  const [winInfo, setWinInfo] = useState<WinInfo | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const prevPhaseRef = useRef<string | null>(null);

  // Load player identity from sessionStorage
  useEffect(() => {
    const stored = sessionStorage.getItem(`player:${id}`);
    if (!stored) { router.replace('/'); return; }
    setMyId(stored);
  }, [id, router]);

  const me = players.find((p) => p.id === myId) ?? null;
  const isMyTurn = useMyTurn(room, me);
  const isHost = room?.host_id === myId;

  // Remove player on tab close / unload
  useEffect(() => {
    if (!myId || !room) return;

    const handleUnload = () => {
      // Best-effort: beacon API or synchronous XHR would be more reliable,
      // but for a pub game this is fine
      if (room && me) {
        transferHostIfNeeded(room, players, myId);
        removePlayer(myId);
      }
    };

    window.addEventListener('beforeunload', handleUnload);
    return () => window.removeEventListener('beforeunload', handleUnload);
  }, [myId, room, players, me]);

  // Detect phase transition back to 'waiting' → show winner announcement (host only)
  // The last action log contains winner info — for simplicity we derive from chips delta
  useEffect(() => {
    if (!room) return;
    if (prevPhaseRef.current === 'showdown' && room.current_phase === 'waiting') {
      // Find who gained chips vs previous snapshot — simplest heuristic is who has the most chips
      // since we just awarded the pot. In practice: just dismiss any previous win info.
    }
    prevPhaseRef.current = room.current_phase;
  }, [room]);

  // Host auto-starts next hand after a delay when phase returns to 'waiting'
  const handStartedRef = useRef(false);
  useEffect(() => {
    if (!room || !isHost || room.current_phase !== 'waiting' || room.status !== 'active') return;
    if (handStartedRef.current) return;

    handStartedRef.current = true;
    const t = setTimeout(async () => {
      handStartedRef.current = false;
      await startHand(room, players);
    }, 3500);
    return () => { clearTimeout(t); handStartedRef.current = false; };
  }, [room, isHost, players]);

  const handleStartGame = useCallback(async () => {
    if (!room || !isHost) return;
    await startHand(room, players);
  }, [room, isHost, players]);

  const handleRebuy = useCallback(async () => {
    if (!room || !me) return;
    await processBuy(room, me);
    setShowSettings(false);
  }, [room, me]);

  const handleReveal = useCallback(async () => {
    if (!me) return;
    await updatePlayer(me.id, { revealed: true });
  }, [me]);

  if (roomLoading || playersLoading || !myId) {
    return (
      <div className="flex items-center justify-center min-h-dvh">
        <p className="text-gray-400">Loading…</p>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="flex flex-col items-center justify-center min-h-dvh gap-4 px-6">
        <p className="text-gray-300">Room not found or has ended.</p>
        <button onClick={() => router.push('/')} className="text-green-400 underline">Go home</button>
      </div>
    );
  }

  if (!me) {
    return (
      <div className="flex flex-col items-center justify-center min-h-dvh gap-4 px-6">
        <p className="text-gray-300">You've been removed from this game.</p>
        <button onClick={() => router.push('/')} className="text-green-400 underline">Go home</button>
      </div>
    );
  }

  const isShowdown = room.current_phase === 'showdown';
  const isWaiting = room.status === 'waiting';

  return (
    <main className="flex flex-col min-h-dvh pb-48 px-4 pt-4 max-w-md mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <p className="text-gray-400 text-sm font-mono">{room.id}</p>
        <button
          onClick={() => setShowSettings(!showSettings)}
          className="text-gray-400 text-2xl px-2"
          aria-label="Settings"
        >
          ⋯
        </button>
      </div>

      {/* Settings drawer */}
      {showSettings && (
        <div className="bg-gray-800 rounded-2xl p-4 mb-4 border border-gray-700">
          <p className="text-sm text-gray-400 mb-3">Options</p>
          <button
            onClick={handleRebuy}
            className="w-full bg-yellow-700 hover:bg-yellow-600 text-white font-semibold py-3 rounded-xl text-sm"
          >
            Rebuy (€{room.buy_in.toFixed(2)})
          </button>
          <p className="text-xs text-gray-500 mt-2 text-center">
            Adds €{room.buy_in.toFixed(2)} in chips to your stack
          </p>
        </div>
      )}

      {/* Waiting lobby */}
      {isWaiting && (
        <div className="flex flex-col items-center gap-6 py-6">
          <QRCodeDisplay roomId={room.id} />

          <div className="w-full">
            <p className="text-xs text-gray-400 uppercase tracking-widest mb-3 text-center">
              Players ({players.length}/6)
            </p>
            <PlayerList players={players} room={room} myId={myId} />
          </div>

          {isHost && players.length >= 2 && (
            <button
              onClick={handleStartGame}
              className="w-full bg-green-600 hover:bg-green-500 active:bg-green-700 text-white font-bold text-lg py-4 rounded-2xl"
            >
              Start Game
            </button>
          )}
          {isHost && players.length < 2 && (
            <p className="text-gray-500 text-sm text-center">Waiting for at least 2 players…</p>
          )}
          {!isHost && (
            <p className="text-gray-500 text-sm text-center">Waiting for the host to start…</p>
          )}
        </div>
      )}

      {/* Active game */}
      {!isWaiting && !isShowdown && (
        <>
          <div className="flex flex-col gap-5">
            <PotDisplay pot={room.pot} />

            <CommunityCards cards={room.community_cards} phase={room.current_phase} />

            <div className="flex flex-col items-center gap-2">
              <p className="text-xs text-gray-400 uppercase tracking-widest">Your cards</p>
              <HoleCards
                cards={me.hole_cards}
                revealed={true}
                isShowdown={false}
                large
              />
              <p className="text-sm text-gray-400">
                Stack: <span className="text-green-300 font-mono">€{me.chips.toFixed(2)}</span>
              </p>
            </div>

            <PlayerList players={players} room={room} myId={myId} />

            {room.current_actor && (
              <p className="text-center text-sm text-yellow-300">
                {room.current_actor === myId
                  ? "Your turn"
                  : `${players.find((p) => p.id === room.current_actor)?.name}'s turn`}
              </p>
            )}
          </div>

          {isMyTurn && (
            <ActionBar room={room} players={players} me={me} />
          )}
        </>
      )}

      {/* Showdown */}
      {isShowdown && (
        <ShowdownReveal
          room={room}
          players={players}
          myId={myId}
          isHost={isHost}
        />
      )}

      {/* Winner announcement overlay */}
      {winInfo && (
        <WinnerAnnouncement
          winners={winInfo.winners}
          handName={winInfo.handName}
          potAmount={winInfo.potAmount}
          onDismiss={() => setWinInfo(null)}
        />
      )}
    </main>
  );
}
