'use client';

import { toUserFacingError } from '@/lib/errors';
import type { RepositoryError } from '@/lib/persistence/game-repository';

interface Props {
  error: RepositoryError;
  onRetry?: () => void;
  onRejoin?: () => void;
  onHome?: () => void;
  onRefresh?: () => void;
  /** Full page when the room cannot be shown at all, inline when play continues. */
  variant?: 'page' | 'inline';
}

const ACTION_LABEL = {
  retry: 'Try again',
  rejoin: 'Rejoin the game',
  home: 'Go home',
  refresh: 'Reload the table',
} as const;

/**
 * One error surface for the whole room.
 *
 * Every code carries its own copy and its own recovery action, so a service
 * failure never reads as "Room not found". The copy comes from lib/errors.ts,
 * which is the single place those strings live.
 */
export default function ErrorState({ error, onRetry, onRejoin, onHome, onRefresh, variant = 'inline' }: Props) {
  const copy = toUserFacingError(error);
  const handler = { retry: onRetry, rejoin: onRejoin, home: onHome, refresh: onRefresh }[copy.action];

  const body = (
    <div
      role="alert"
      className="w-full rounded-2xl border border-red-800 bg-red-950/60 p-4 text-left"
      data-error-code={error.code}
    >
      <p className="text-sm font-semibold text-red-200">{copy.title}</p>
      <p className="mt-1 text-sm leading-relaxed text-red-100/80">{copy.message}</p>
      {handler && (
        <button
          type="button"
          onClick={handler}
          className="mt-3 rounded-xl bg-red-800 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 active:bg-red-900"
        >
          {ACTION_LABEL[copy.action]}
        </button>
      )}
    </div>
  );

  if (variant === 'inline') return body;
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6">
      <div className="w-full max-w-md">{body}</div>
    </div>
  );
}
