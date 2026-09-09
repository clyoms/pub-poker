'use client';

import type { PresenceConnection } from '@/hooks/usePresence';

interface Props {
  connection: PresenceConnection;
  /** True while a command is in flight, so the table can say why it is busy. */
  committing?: boolean;
}

const COPY: Record<PresenceConnection, { text: string; tone: string } | null> = {
  // A healthy connection says nothing. A banner that is always there is furniture.
  connected: null,
  connecting: { text: 'Connecting to the table…', tone: 'bg-gray-800 text-gray-300 border-gray-700' },
  offline: { text: 'You are offline. Actions are paused until you reconnect.', tone: 'bg-amber-950 text-amber-200 border-amber-800' },
  error: { text: 'The table cannot be reached. Your seat is held.', tone: 'bg-red-950 text-red-200 border-red-800' },
};

/**
 * States the connection plainly, and only when it is not healthy.
 *
 * The old page could not tell a dropped connection from an empty room, so a
 * network fault read as "Room not found". This is the one place that answers
 * "is it me or is it the game".
 */
export default function ConnectionBanner({ connection, committing = false }: Props) {
  const copy = COPY[connection];
  if (!copy && !committing) return null;

  const shown = copy ?? { text: 'Saving your action…', tone: 'bg-gray-800 text-gray-300 border-gray-700' };
  return (
    <div
      role="status"
      aria-live="polite"
      data-connection={connection}
      className={`mb-3 w-full rounded-xl border px-3 py-2 text-center text-xs ${shown.tone}`}
    >
      {shown.text}
    </div>
  );
}
