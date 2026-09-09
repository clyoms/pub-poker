'use client';

import { Component, type ReactNode } from 'react';
import Link from 'next/link';
import { useReportWebVitals } from 'next/web-vitals';
import { reportError, reportWebVital } from '@/lib/telemetry';

/**
 * Web Vitals, reported through the same redacting path as errors.
 *
 * It lives here rather than in its own file because it is two lines and it
 * belongs to the same job: telling the operator that something is wrong,
 * without telling them anything about the players.
 */
export function WebVitalsReporter() {
  useReportWebVitals((metric) => {
    reportWebVital(metric, { route: typeof window === 'undefined' ? undefined : window.location.pathname });
  });
  return null;
}

interface Props {
  children: ReactNode;
}

interface State {
  failed: boolean;
  message: string | null;
}

/**
 * The last line of defence.
 *
 * A React render error normally leaves a white page and no way back. Here it
 * leaves the room code visible, one button that reloads and one that goes
 * home, so nobody is stranded mid-game. The error is reported through
 * lib/telemetry.ts, which strips names and cards before anything is sent.
 */
export default class GlobalErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, message: null };

  static getDerivedStateFromError(error: unknown): State {
    return { failed: true, message: error instanceof Error ? error.message : 'Something went wrong' };
  }

  componentDidCatch(error: unknown): void {
    reportError(error, { route: typeof window === 'undefined' ? undefined : window.location.pathname });
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6">
        <div role="alert" data-error-code="RENDER_FAILED" className="w-full max-w-md rounded-2xl border border-red-800 bg-red-950/60 p-4">
          <p className="text-sm font-semibold text-red-200">This screen stopped working</p>
          <p className="mt-1 text-sm leading-relaxed text-red-100/80">
            The table is still on the server. Reload to pick it back up. Your seat and your chips are not held in this page.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-xl bg-red-800 px-4 py-2 text-sm font-semibold text-white"
            >
              Reload the table
            </button>
            {/*
              A link, not a router push from an event handler. The React tree
              has already failed, so the less this screen asks of it the
              better.
            */}
            <Link
              href="/"
              className="inline-flex items-center rounded-xl border border-red-800 px-4 py-2 text-sm font-semibold text-red-100"
            >
              Go home
            </Link>
          </div>
        </div>
      </div>
    );
  }
}
