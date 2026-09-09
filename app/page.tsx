'use client';

import { useRouter } from 'next/navigation';
import RulesDisclosure from '@/components/RulesDisclosure';

export default function Home() {
  const router = useRouter();

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-6 py-10">
      <div className="text-center">
        <h1 className="mb-2 text-4xl font-bold">🃏 Pub Poker</h1>
        <p className="text-sm text-gray-300">
          Private Texas Hold&apos;em for two to six friends. It keeps the chips, the cards and the turn order, so you
          do not have to.
        </p>
        <p className="mt-2 text-sm text-gray-400">
          Virtual chips only. No account, no sign-up, and no real money.
        </p>
      </div>

      <button
        onClick={() => router.push('/create')}
        className="rounded-2xl bg-green-700 py-4 text-lg font-semibold text-white transition-colors hover:bg-green-800 active:bg-green-800"
      >
        Create Room
      </button>

      <button
        onClick={() => router.push('/join')}
        className="rounded-2xl bg-gray-700 py-4 text-lg font-semibold text-white transition-colors hover:bg-gray-600 active:bg-gray-800"
      >
        Join Room
      </button>

      <RulesDisclosure />
    </main>
  );
}
