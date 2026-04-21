'use client';

import { useRouter } from 'next/navigation';

export default function Home() {
  const router = useRouter();

  return (
    <main className="flex flex-col items-center justify-center min-h-dvh gap-6 px-6">
      <div className="text-center mb-4">
        <h1 className="text-4xl font-bold mb-2">🃏 Pub Poker</h1>
        <p className="text-gray-400 text-sm">Texas Hold'em — no chips, no cards, no problem.</p>
      </div>

      <button
        onClick={() => router.push('/create')}
        className="w-full max-w-xs bg-green-600 hover:bg-green-500 active:bg-green-700 text-white font-semibold text-lg py-4 rounded-2xl transition-colors"
      >
        Create Room
      </button>

      <button
        onClick={() => router.push('/join')}
        className="w-full max-w-xs bg-gray-700 hover:bg-gray-600 active:bg-gray-800 text-white font-semibold text-lg py-4 rounded-2xl transition-colors"
      >
        Join Room
      </button>
    </main>
  );
}
