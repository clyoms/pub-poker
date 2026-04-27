'use client';

export const dynamic = 'force-dynamic';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { getDefaultChipSetup, chipsFromPreset } from '@/lib/chip-presets';
import { generateRoomCode, getClient } from '@/lib/supabase';
import { ChipPreset } from '@/types';

type Step = 'details' | 'chips';

export default function CreateRoom() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('details');
  const [name, setName] = useState('');
  const [buyIn, setBuyIn] = useState('');
  const [chipSetup, setChipSetup] = useState<ChipPreset | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  const buyInAmount = parseFloat(buyIn) || 0;
  const total = chipSetup ? chipsFromPreset(chipSetup) : 0;
  const isExact = chipSetup !== null && Math.abs(total - buyInAmount) < 0.001;

  function handleBuyInNext() {
    const amount = parseFloat(buyIn);
    if (!name.trim()) { setError('Enter your name'); return; }
    if (isNaN(amount) || amount <= 0) { setError('Enter a valid buy-in'); return; }
    setError('');
    setChipSetup(getDefaultChipSetup(amount));
    setStep('chips');
  }

  function adjustCount(i: number, delta: number) {
    if (!chipSetup) return;
    const counts = [...chipSetup.counts];
    counts[i] = Math.max(0, counts[i] + delta);
    setChipSetup({ ...chipSetup, counts });
  }

  async function handleCreate() {
    if (!chipSetup || !isExact) return;
    setCreating(true);
    setError('');

    try {
      const roomId = generateRoomCode();
      const playerId = crypto.randomUUID();
      const chips = chipsFromPreset(chipSetup);

      const { error: roomError } = await getClient().from('rooms').insert({
        id: roomId,
        host_id: playerId,
        buy_in: buyInAmount,
        preset: chipSetup,
        status: 'waiting',
        dealer_seat: 0,
        pot: 0,
        community_cards: [],
        current_phase: 'waiting',
        current_actor: null,
        last_aggressor: null,
        deck: [],
        deck_index: 0,
      });
      if (roomError) throw roomError;

      const { error: playerError } = await getClient().from('players').insert({
        id: playerId,
        room_id: roomId,
        name: name.trim(),
        seat: 0,
        chips,
        buy_ins: 1,
        hole_cards: [],
        current_bet: 0,
        total_bet_this_hand: 0,
        status: 'active',
        revealed: false,
      });
      if (playerError) throw playerError;

      sessionStorage.setItem(`player:${roomId}`, playerId);
      router.push(`/room/${roomId}`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to create room');
      setCreating(false);
    }
  }

  return (
    <main className="flex flex-col min-h-dvh px-6 py-10 max-w-md mx-auto">
      <button
        onClick={() => step === 'chips' ? setStep('details') : router.back()}
        className="text-gray-400 text-sm mb-8 text-left"
      >
        ← Back
      </button>

      {step === 'details' && (
        <>
          <h1 className="text-2xl font-bold mb-8">Create a Room</h1>

          <label className="text-sm text-gray-400 mb-1">Your name</label>
          <input
            className="bg-gray-800 rounded-xl px-4 py-3 text-white text-base mb-5 outline-none focus:ring-2 focus:ring-green-500"
            placeholder="e.g. Liam"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={20}
          />

          <label className="text-sm text-gray-400 mb-1">Buy-in amount (€)</label>
          <input
            className="bg-gray-800 rounded-xl px-4 py-3 text-white text-base mb-2 outline-none focus:ring-2 focus:ring-green-500"
            placeholder="e.g. 20"
            type="number"
            min="1"
            value={buyIn}
            onChange={(e) => setBuyIn(e.target.value)}
          />

          {error && <p className="text-red-400 text-sm mb-4">{error}</p>}

          <button
            onClick={handleBuyInNext}
            className="mt-4 bg-green-600 hover:bg-green-500 active:bg-green-700 text-white font-semibold text-lg py-4 rounded-2xl transition-colors"
          >
            Next — Set Up Chips
          </button>
        </>
      )}

      {step === 'chips' && chipSetup && (
        <>
          <h1 className="text-2xl font-bold mb-2">Set Up Chips</h1>
          <p className="text-gray-400 text-sm mb-6">
            Every player who joins gets this exact stack.
          </p>

          <div className="flex flex-col gap-3 mb-6">
            {chipSetup.denominations.map((d, i) => (
              <div key={d} className="flex items-center bg-gray-800 rounded-xl px-4 py-3 gap-3">
                <span className="text-white font-medium w-14 shrink-0">
                  €{d % 1 === 0 ? d : d.toFixed(2)}
                </span>
                <div className="flex items-center gap-3 flex-1 justify-center">
                  <button
                    onClick={() => adjustCount(i, -1)}
                    className="w-9 h-9 rounded-full bg-gray-700 text-white font-bold text-xl leading-none flex items-center justify-center active:bg-gray-600 transition-colors"
                  >
                    −
                  </button>
                  <span className="w-8 text-center text-white font-semibold text-lg tabular-nums">
                    {chipSetup.counts[i]}
                  </span>
                  <button
                    onClick={() => adjustCount(i, 1)}
                    className="w-9 h-9 rounded-full bg-gray-700 text-white font-bold text-xl leading-none flex items-center justify-center active:bg-gray-600 transition-colors"
                  >
                    +
                  </button>
                </div>
                <span className="text-gray-400 text-sm w-16 text-right shrink-0">
                  €{(d * chipSetup.counts[i]).toFixed(2)}
                </span>
              </div>
            ))}
          </div>

          <div className={`flex items-center justify-between rounded-xl px-4 py-3 mb-2 transition-colors ${isExact ? 'bg-green-900' : 'bg-gray-800'}`}>
            <span className="font-medium text-gray-300">Total</span>
            <div className="flex items-baseline gap-1">
              <span className={`font-bold text-xl tabular-nums ${isExact ? 'text-green-300' : total > buyInAmount ? 'text-red-400' : 'text-yellow-300'}`}>
                €{total.toFixed(2)}
              </span>
              <span className="text-gray-500 text-sm">/ €{buyInAmount.toFixed(2)}</span>
            </div>
          </div>

          {!isExact && (
            <p className="text-sm text-gray-500 text-center mb-4">
              {total < buyInAmount
                ? `€${(buyInAmount - total).toFixed(2)} short of buy-in`
                : `€${(total - buyInAmount).toFixed(2)} over buy-in`}
            </p>
          )}

          {isExact && <div className="mb-4" />}

          {error && <p className="text-red-400 text-sm mb-4">{error}</p>}

          <button
            onClick={handleCreate}
            disabled={!isExact || creating}
            className="bg-green-600 hover:bg-green-500 active:bg-green-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold text-lg py-4 rounded-2xl transition-colors"
          >
            {creating ? 'Creating…' : 'Create Room'}
          </button>
        </>
      )}
    </main>
  );
}
