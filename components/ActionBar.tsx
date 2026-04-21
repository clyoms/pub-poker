'use client';

import { useState } from 'react';
import { Room, Player } from '@/types';
import { processAction } from '@/lib/game-engine';
import ChipSelector from './ChipSelector';

interface Props {
  room: Room;
  players: Player[];
  me: Player;
}

export default function ActionBar({ room, players, me }: Props) {
  const [pendingBet, setPendingBet] = useState(0);
  const [loading, setLoading] = useState(false);

  const maxBet = Math.max(0, ...players.map((p) => p.current_bet));
  const toCall = Math.min(maxBet - me.current_bet, me.chips);
  const canCheck = me.current_bet >= maxBet;

  async function act(action: Parameters<typeof processAction>[3], amount?: number) {
    if (loading) return;
    setLoading(true);
    try {
      await processAction(room, players, me, action, amount);
      setPendingBet(0);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed bottom-0 left-0 right-0 bg-gray-900 border-t border-gray-700 p-4 pb-safe">
      <ChipSelector
        preset={room.preset}
        pendingBet={pendingBet}
        onAdd={(d) => setPendingBet((prev) => parseFloat((prev + d).toFixed(2)))}
        onClear={() => setPendingBet(0)}
      />

      <div className="flex gap-2 mt-4">
        <button
          onClick={() => act('fold')}
          disabled={loading}
          className="flex-1 bg-red-700 hover:bg-red-600 active:bg-red-800 disabled:opacity-50 text-white font-semibold py-4 rounded-xl text-sm"
        >
          Fold
        </button>

        {canCheck ? (
          <button
            onClick={() => act('check')}
            disabled={loading}
            className="flex-1 bg-gray-600 hover:bg-gray-500 active:bg-gray-700 disabled:opacity-50 text-white font-semibold py-4 rounded-xl text-sm"
          >
            Check
          </button>
        ) : (
          <button
            onClick={() => act('call')}
            disabled={loading}
            className="flex-1 bg-blue-600 hover:bg-blue-500 active:bg-blue-700 disabled:opacity-50 text-white font-semibold py-4 rounded-xl text-sm"
          >
            Call €{toCall.toFixed(2)}
          </button>
        )}

        {pendingBet > 0 ? (
          <button
            onClick={() => act(maxBet > 0 ? 'raise' : 'bet', me.current_bet + pendingBet)}
            disabled={loading || me.current_bet + pendingBet <= maxBet}
            className="flex-1 bg-green-600 hover:bg-green-500 active:bg-green-700 disabled:opacity-50 text-white font-semibold py-4 rounded-xl text-sm"
          >
            {maxBet > 0 ? 'Raise' : 'Bet'} €{(me.current_bet + pendingBet).toFixed(2)}
          </button>
        ) : (
          <button
            onClick={() => act('all_in')}
            disabled={loading}
            className="flex-1 bg-yellow-600 hover:bg-yellow-500 active:bg-yellow-700 disabled:opacity-50 text-white font-semibold py-4 rounded-xl text-sm"
          >
            All In
          </button>
        )}
      </div>
    </div>
  );
}
