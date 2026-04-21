'use client';

export const dynamic = 'force-dynamic';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { getClient } from '@/lib/supabase';
import { chipsFromPreset } from '@/lib/chip-presets';
import { Room } from '@/types';
import { Suspense } from 'react';

function JoinForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [code, setCode] = useState(searchParams.get('code')?.toUpperCase() ?? '');
  const [name, setName] = useState('');
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');

  async function handleJoin() {
    if (!name.trim()) { setError('Enter your name'); return; }
    if (code.length !== 5) { setError('Enter a 5-character room code'); return; }

    setJoining(true);
    setError('');

    try {
      const { data: roomData, error: roomError } = await getClient()
        .from('rooms')
        .select('*')
        .eq('id', code.toUpperCase())
        .single();

      if (roomError || !roomData) {
        setError('Room not found. Check the code and try again.');
        setJoining(false);
        return;
      }

      const room = roomData as Room;

      if (room.status === 'finished') {
        setError('This game has ended.');
        setJoining(false);
        return;
      }

      const { data: existingPlayers } = await getClient()
        .from('players')
        .select('seat')
        .eq('room_id', code);

      const takenSeats = (existingPlayers ?? []).map((p: { seat: number }) => p.seat);
      if (takenSeats.length >= 6) {
        setError('Room is full (max 6 players).');
        setJoining(false);
        return;
      }

      // Find the next available seat
      let seat = 0;
      while (takenSeats.includes(seat)) seat++;

      const playerId = crypto.randomUUID();
      const chips = chipsFromPreset(room.preset);

      const { error: insertError } = await getClient().from('players').insert({
        id: playerId,
        room_id: room.id,
        name: name.trim(),
        seat,
        chips,
        buy_ins: 1,
        hole_cards: [],
        current_bet: 0,
        total_bet_this_hand: 0,
        status: 'active',
        revealed: false,
      });

      if (insertError) throw insertError;

      sessionStorage.setItem(`player:${room.id}`, playerId);
      router.push(`/room/${room.id}`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to join room');
      setJoining(false);
    }
  }

  return (
    <main className="flex flex-col min-h-dvh px-6 py-10 max-w-md mx-auto">
      <button onClick={() => router.back()} className="text-gray-400 text-sm mb-8 text-left">
        ← Back
      </button>

      <h1 className="text-2xl font-bold mb-8">Join a Room</h1>

      <p className="text-xs text-yellow-400 bg-yellow-900/30 rounded-xl px-4 py-3 mb-6">
        ⚠️ Closing this tab will remove you from the game permanently.
      </p>

      <label className="text-sm text-gray-400 mb-1">Your name</label>
      <input
        className="bg-gray-800 rounded-xl px-4 py-3 text-white text-base mb-5 outline-none focus:ring-2 focus:ring-green-500"
        placeholder="e.g. Ciarán"
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={20}
      />

      <label className="text-sm text-gray-400 mb-1">Room code</label>
      <input
        className="bg-gray-800 rounded-xl px-4 py-3 text-white text-base uppercase tracking-widest mb-5 outline-none focus:ring-2 focus:ring-green-500"
        placeholder="XXXXX"
        value={code}
        onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 5))}
        maxLength={5}
      />

      {error && <p className="text-red-400 text-sm mb-4">{error}</p>}

      <button
        onClick={handleJoin}
        disabled={joining}
        className="mt-2 bg-green-600 hover:bg-green-500 active:bg-green-700 disabled:opacity-50 text-white font-semibold text-lg py-4 rounded-2xl transition-colors"
      >
        {joining ? 'Joining…' : 'Join Room'}
      </button>
    </main>
  );
}

export default function JoinPage() {
  return (
    <Suspense>
      <JoinForm />
    </Suspense>
  );
}
