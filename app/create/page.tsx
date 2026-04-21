'use client';

export const dynamic = 'force-dynamic';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { generatePresets, chipsFromPreset } from '@/lib/chip-presets';
import { generateRoomCode, getClient } from '@/lib/supabase';
import { ChipPreset } from '@/types';

type Step = 'details' | 'preset';

export default function CreateRoom() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('details');
  const [name, setName] = useState('');
  const [buyIn, setBuyIn] = useState('');
  const [presets, setPresets] = useState<ChipPreset[]>([]);
  const [selectedPreset, setSelectedPreset] = useState<ChipPreset | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  function handleBuyInNext() {
    const amount = parseFloat(buyIn);
    if (!name.trim()) { setError('Enter your name'); return; }
    if (isNaN(amount) || amount <= 0) { setError('Enter a valid buy-in'); return; }
    setError('');
    const generated = generatePresets(amount);
    setPresets(generated);
    setSelectedPreset(generated[1]); // default to Balanced
    setStep('preset');
  }

  async function handleCreate() {
    if (!selectedPreset) return;
    setCreating(true);
    setError('');

    try {
      const roomId = generateRoomCode();
      const playerId = crypto.randomUUID();
      const chips = chipsFromPreset(selectedPreset);

      const { error: roomError } = await getClient().from('rooms').insert({
        id: roomId,
        host_id: playerId,
        buy_in: parseFloat(buyIn),
        preset: selectedPreset,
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

      // Store identity in sessionStorage
      sessionStorage.setItem(`player:${roomId}`, playerId);

      router.push(`/room/${roomId}`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to create room');
      setCreating(false);
    }
  }

  return (
    <main className="flex flex-col min-h-dvh px-6 py-10 max-w-md mx-auto">
      <button onClick={() => step === 'preset' ? setStep('details') : router.back()} className="text-gray-400 text-sm mb-8 text-left">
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
            Next — Pick Chips
          </button>
        </>
      )}

      {step === 'preset' && (
        <>
          <h1 className="text-2xl font-bold mb-2">Choose Chip Setup</h1>
          <p className="text-gray-400 text-sm mb-6">
            Buy-in: €{parseFloat(buyIn).toFixed(2)} · Blinds: {selectedPreset?.smallBlind}/{selectedPreset?.bigBlind}
          </p>

          <div className="flex flex-col gap-4 mb-8">
            {presets.map((preset) => (
              <button
                key={preset.name}
                onClick={() => setSelectedPreset(preset)}
                className={`rounded-2xl p-4 text-left border-2 transition-colors ${
                  selectedPreset?.name === preset.name
                    ? 'border-green-500 bg-green-950'
                    : 'border-gray-700 bg-gray-800'
                }`}
              >
                <p className="font-semibold text-base mb-2">{preset.name}</p>
                <div className="flex flex-wrap gap-2">
                  {preset.denominations.map((d, i) => (
                    <span key={d} className="text-xs bg-gray-700 rounded-full px-2 py-1">
                      {preset.counts[i]}× €{d % 1 === 0 ? d : d.toFixed(2)}
                    </span>
                  ))}
                </div>
              </button>
            ))}
          </div>

          {error && <p className="text-red-400 text-sm mb-4">{error}</p>}

          <button
            onClick={handleCreate}
            disabled={creating}
            className="bg-green-600 hover:bg-green-500 active:bg-green-700 disabled:opacity-50 text-white font-semibold text-lg py-4 rounded-2xl transition-colors"
          >
            {creating ? 'Creating…' : 'Create Room'}
          </button>
        </>
      )}
    </main>
  );
}
