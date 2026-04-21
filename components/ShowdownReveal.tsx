'use client';

import { useEffect, useState } from 'react';
import { Player, Room } from '@/types';
import { updatePlayer } from '@/lib/supabase';
import { resolveShowdown } from '@/lib/game-engine';
import HoleCards from './HoleCards';

interface Props {
  room: Room;
  players: Player[];
  myId: string;
  isHost: boolean;
}

export default function ShowdownReveal({ room, players, myId, isHost }: Props) {
  const [countdown, setCountdown] = useState(5);
  const [resolving, setResolving] = useState(false);

  const me = players.find((p) => p.id === myId);
  const allRevealed = players
    .filter((p) => p.status === 'active' || p.status === 'all_in')
    .every((p) => p.revealed);

  // Countdown timer
  useEffect(() => {
    if (countdown <= 0) return;
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown]);

  // Auto-reveal this player when countdown hits 0
  useEffect(() => {
    if (countdown === 0 && me && !me.revealed) {
      updatePlayer(me.id, { revealed: true });
    }
  }, [countdown, me]);

  // Resolve showdown once all players are revealed (host triggers)
  useEffect(() => {
    if (allRevealed && isHost && !resolving) {
      setResolving(true);
      resolveShowdown(room, players).finally(() => setResolving(false));
    }
  }, [allRevealed, isHost, resolving, room, players]);

  function handleReveal() {
    if (me) updatePlayer(me.id, { revealed: true });
  }

  // Determine reveal order: last aggressor first, then clockwise; if no aggressor, left of dealer
  const active = players.filter((p) => p.status === 'active' || p.status === 'all_in');
  const sorted = [...active].sort((a, b) => a.seat - b.seat);
  const aggressorSeat = players.find((p) => p.id === room.last_aggressor)?.seat ?? room.dealer_seat;
  const afterAgg = sorted.filter((p) => p.seat > aggressorSeat);
  const wrapAgg  = sorted.filter((p) => p.seat <= aggressorSeat);
  const revealOrder = [...afterAgg, ...wrapAgg];

  return (
    <div className="flex flex-col items-center gap-6 px-4">
      <div className="text-center">
        <p className="text-lg font-bold text-yellow-300">Showdown!</p>
        {countdown > 0 ? (
          <p className="text-4xl font-bold mt-1">{countdown}</p>
        ) : (
          <p className="text-sm text-gray-400 mt-1">Tap your cards to reveal</p>
        )}
      </div>

      <div className="flex flex-col gap-4 w-full max-w-sm">
        {revealOrder.map((p) => (
          <div key={p.id} className="flex items-center justify-between bg-gray-800 rounded-xl px-4 py-3">
            <span className={`font-semibold ${p.id === myId ? 'text-green-400' : 'text-white'}`}>
              {p.name}
            </span>
            <HoleCards
              cards={p.hole_cards}
              revealed={p.revealed}
              isShowdown={true}
              onReveal={p.id === myId ? handleReveal : undefined}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
