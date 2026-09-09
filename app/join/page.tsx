'use client';

export const dynamic = 'force-dynamic';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { getGameRepository } from '@/lib/supabase';
import { createParticipantSession, saveParticipantSession } from '@/lib/session/participant-session';
import type { RepositoryError } from '@/lib/persistence/game-repository';
import ErrorState from '@/components/ErrorState';
import RulesDisclosure from '@/components/RulesDisclosure';

const INPUT = 'rounded-xl bg-gray-800 px-4 py-3 text-base text-white outline-none focus:ring-2 focus:ring-green-500';

function JoinForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // A shared link carries the code, so the only thing left to type is a name.
  const [code, setCode] = useState(searchParams.get('code')?.toUpperCase() ?? '');
  const [name, setName] = useState('');
  const [joining, setJoining] = useState(false);
  const [failure, setFailure] = useState<RepositoryError | null>(null);

  async function join() {
    if (!name.trim()) {
      setFailure({ code: 'VALIDATION_ERROR', message: 'Enter the name the table will see.' });
      return;
    }
    if (code.trim().length !== 5) {
      setFailure({ code: 'VALIDATION_ERROR', message: 'A room code is five characters.' });
      return;
    }

    setJoining(true);
    setFailure(null);
    // One atomic call takes a seat. The old flow read the seats, picked a free
    // one, then inserted, so two people joining at once could collide.
    const roomId = code.trim().toUpperCase();
    const session = createParticipantSession(roomId, name.trim());
    const result = await getGameRepository().joinRoom({
      roomId,
      name: session.name,
      participantId: session.participantId,
    });
    if (!result.ok) {
      // The typed code decides the copy. An outage used to read "Room not
      // found", which sent people hunting for a room that was there all along.
      setFailure(result.error);
      setJoining(false);
      return;
    }
    saveParticipantSession(session);
    router.push(`/room/${roomId}`);
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 py-10">
      <button type="button" onClick={() => router.back()} className="text-left text-sm text-gray-400">
        ← Back
      </button>

      <h1 className="text-2xl font-bold text-gray-100">Join a Room</h1>

      <p className="rounded-xl bg-gray-800 px-4 py-3 text-xs text-gray-400">
        Your seat and chips are kept if you close this tab. Open the same link to come back.
      </p>

      <form className="flex flex-col gap-5" onSubmit={(event) => { event.preventDefault(); void join(); }}>
        <div className="flex flex-col gap-1">
          <label htmlFor="join-name" className="text-sm text-gray-400">Your name</label>
          <input
            id="join-name" className={INPUT} placeholder="e.g. Ciarán" value={name} maxLength={20}
            onChange={(event) => setName(event.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="room-code" className="text-sm text-gray-400">Room code</label>
          <input
            id="room-code" className={`${INPUT} uppercase tracking-widest`} placeholder="XXXXX" value={code}
            maxLength={5}
            onChange={(event) => setCode(event.target.value.toUpperCase().slice(0, 5))}
          />
        </div>

        {failure && (
          <ErrorState error={failure} onRetry={() => setFailure(null)} onHome={() => router.push('/')} />
        )}

        <button
          type="submit"
          disabled={joining}
          className="rounded-2xl bg-green-700 py-4 text-lg font-semibold text-white disabled:opacity-50"
        >
          {joining ? 'Taking a seat…' : 'Join Room'}
        </button>
      </form>

      <RulesDisclosure />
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
