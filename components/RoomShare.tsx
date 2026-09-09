'use client';

import { useState, useSyncExternalStore } from 'react';
import QRCodeDisplay from '@/components/QRCodeDisplay';

/**
 * The share panel: a code, a QR image and a link that opens the join form
 * already filled in.
 *
 * The URL needs `window.location.origin`, which does not exist while the page
 * is rendered on the server. Reading it through useSyncExternalStore gives the
 * server an empty string and the browser the real value, so the link is simply
 * absent until the origin is known and no hydration mismatch is possible.
 */
const NO_SUBSCRIPTION = () => () => {};

export default function RoomShare({ roomId }: { roomId: string }) {
  const origin = useSyncExternalStore(NO_SUBSCRIPTION, () => window.location.origin, () => '');
  const url = origin ? `${origin}/join?code=${roomId}` : '';
  const [copied, setCopied] = useState(false);

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2_000);
    } catch {
      // A browser can refuse the clipboard without any way to ask again. The
      // link stays on screen and selectable, so nobody is stuck.
      setCopied(false);
    }
  }

  return (
    <section aria-label="Share this room" className="flex flex-col items-center gap-3">
      <QRCodeDisplay roomId={roomId} />
      {url && (
        <>
          <p className="w-full break-all rounded-xl bg-gray-800 px-3 py-2 text-center text-xs text-gray-400">{url}</p>
          <button
            type="button"
            onClick={() => void copy()}
            className="rounded-xl bg-gray-700 px-4 py-2 text-sm font-semibold text-gray-100"
          >
            {copied ? 'Link copied' : 'Copy the join link'}
          </button>
        </>
      )}
    </section>
  );
}
