'use client';

export const dynamic = 'force-dynamic';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { getGameRepository } from '@/lib/supabase';
import type { RepositoryError, RoomSnapshot } from '@/lib/persistence/game-repository';
import ErrorState from '@/components/ErrorState';
import GameSummary from '@/components/GameSummary';
import HandHistory from '@/components/HandHistory';

/**
 * The cash-out page.
 *
 * Read only. It never submits a command, so opening it cannot disturb a table
 * that is still running, and it stays reachable until retention cleanup
 * removes the room.
 */
export default function ResultsPage() {
  const { id } = useParams<{ id: string }>();
  const roomId = (id ?? '').toUpperCase();
  const router = useRouter();
  const repository = useMemo(() => getGameRepository(), []);
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [error, setError] = useState<RepositoryError | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void repository.getRoom(roomId).then((result) => {
      if (!active) return;
      if (result.ok) setSnapshot(result.value);
      else setError(result.error);
      setLoading(false);
    });
    return () => { active = false; };
  }, [repository, roomId]);

  if (loading) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6">
        <p className="text-center text-gray-400">Loading the result…</p>
      </main>
    );
  }

  if (!snapshot) {
    return (
      <ErrorState
        variant="page"
        error={error ?? { code: 'ROOM_NOT_FOUND', message: 'This result could not be loaded.' }}
        onRetry={() => window.location.reload()}
        onRefresh={() => window.location.reload()}
        onHome={() => router.push('/')}
      />
    );
  }

  const state = snapshot.state;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 px-4 py-6">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-lg font-semibold text-gray-100">Table {state.roomId}</h1>
        <p className="text-xs text-gray-400">
          {state.status === 'finished' ? 'Game ended' : 'Game still running'} · {state.handNumber} hand
          {state.handNumber === 1 ? '' : 's'}
        </p>
      </header>

      <GameSummary state={state} />

      <section aria-label="Hands played" className="flex flex-col gap-2">
        <h2 className="text-xs uppercase tracking-widest text-gray-400">Hands played</h2>
        <HandHistory state={state} />
      </section>

      <nav className="flex gap-3 text-sm">
        <Link href={`/room/${state.roomId}`} className="rounded-xl bg-gray-700 px-4 py-2 font-semibold text-gray-100">
          Back to the table
        </Link>
        <Link href="/" className="rounded-xl border border-gray-700 px-4 py-2 font-semibold text-gray-300">
          Home
        </Link>
      </nav>
    </main>
  );
}
