'use client';

import { QRCodeSVG } from 'qrcode.react';

interface Props {
  roomId: string;
}

export default function QRCodeDisplay({ roomId }: Props) {
  const url = typeof window !== 'undefined'
    ? `${window.location.origin}/join?code=${roomId}`
    : '';

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="bg-white p-3 rounded-xl">
        <QRCodeSVG value={url} size={160} />
      </div>
      <p className="text-3xl font-bold tracking-[0.3em] text-green-400">{roomId}</p>
      <p className="text-gray-400 text-xs">Scan or share the code above</p>
    </div>
  );
}
