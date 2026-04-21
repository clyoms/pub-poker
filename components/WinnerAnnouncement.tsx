'use client';

import { useEffect, useState } from 'react';
import { Player } from '@/types';

interface Props {
  winners: Player[];
  handName: string;
  potAmount: number;
  onDismiss: () => void;
}

export default function WinnerAnnouncement({ winners, handName, potAmount, onDismiss }: Props) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => {
      setVisible(false);
      onDismiss();
    }, 4000);
    return () => clearTimeout(t);
  }, [onDismiss]);

  if (!visible) return null;

  const share = potAmount / winners.length;
  const isSplit = winners.length > 1;

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 px-6">
      <div className="bg-gray-900 border border-yellow-500 rounded-2xl p-6 text-center w-full max-w-sm shadow-2xl">
        <p className="text-yellow-400 text-3xl mb-2">🏆</p>
        {isSplit ? (
          <p className="text-xl font-bold mb-1">Split Pot!</p>
        ) : (
          <p className="text-xl font-bold mb-1">{winners[0].name} wins!</p>
        )}
        <p className="text-gray-300 text-sm mb-3">{handName}</p>
        {isSplit ? (
          <>
            <p className="text-green-400 text-lg font-bold">€{share.toFixed(2)} each</p>
            <p className="text-gray-400 text-sm">{winners.map((w) => w.name).join(' & ')}</p>
          </>
        ) : (
          <p className="text-green-400 text-lg font-bold">€{potAmount.toFixed(2)}</p>
        )}
      </div>
    </div>
  );
}
