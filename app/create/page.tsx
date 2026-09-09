'use client';

export const dynamic = 'force-dynamic';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { generateRoomCode, getGameRepository } from '@/lib/supabase';
import { createInitialGameState } from '@/lib/poker/engine';
import { asChipAmount, formatMoney } from '@/lib/poker/money';
import { breakdownTotal, defaultChipBreakdown, type ChipBreakdown as Breakdown } from '@/lib/poker/settings';
import { createParticipantSession, saveParticipantSession } from '@/lib/session/participant-session';
import type { HandPlayer, TableSettings } from '@/lib/poker/types';
import type { RepositoryError } from '@/lib/persistence/game-repository';
import ChipBreakdown from '@/components/ChipBreakdown';
import ErrorState from '@/components/ErrorState';
import RulesDisclosure from '@/components/RulesDisclosure';
import TableSettingsForm, {
  draftFromBuyIn,
  settingsFromDraft,
  type SettingsErrors,
  type TableSettingsDraft,
} from '@/components/TableSettingsForm';

function hostPlayer(id: string, name: string, buyIn: number): HandPlayer {
  return {
    id,
    name,
    seat: 0,
    stack: asChipAmount(buyIn),
    buyIns: 1,
    totalBuyIn: asChipAmount(buyIn),
    status: 'active',
    // Seated means ready. The opt-out toggle is Step 12.
    ready: true,
    connected: true,
    lastSeenAt: new Date().toISOString(),
    holeCards: [],
    streetContribution: asChipAmount(0),
    handContribution: asChipAmount(0),
    lastActedBet: null,
  };
}

const STEPS = ['you', 'table', 'review'] as const;
type Step = (typeof STEPS)[number];

const STEP_TITLE: Record<Step, string> = {
  you: 'Who is dealing?',
  table: 'Set the table',
  review: 'Check it over',
};

export default function CreateRoom() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('you');
  // Keyboard focus has to follow the step. Without this the whole form is
  // replaced under the person's hands and focus falls back to the document,
  // so the next Tab starts again at the top of the page.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    headingRef.current?.focus();
  }, [step]);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [draft, setDraft] = useState<TableSettingsDraft>(() => draftFromBuyIn('20.00'));
  const [errors, setErrors] = useState<SettingsErrors>({});
  const [breakdown, setBreakdown] = useState<Breakdown>(() => defaultChipBreakdown(2_000));
  const [creating, setCreating] = useState(false);
  const [failure, setFailure] = useState<RepositoryError | null>(null);

  const parsed = settingsFromDraft(draft);
  const index = STEPS.indexOf(step);

  function goToTable() {
    if (!name.trim()) {
      setNameError('Enter the name the table will see.');
      return;
    }
    setNameError('');
    setStep('table');
  }

  function goToReview() {
    setErrors(parsed.errors);
    if (!parsed.settings) return;
    // The chip suggestion follows the buy-in unless the host has already
    // shaped it themselves. It is presentation only either way.
    if (breakdownTotal(breakdown) !== parsed.settings.buyIn) {
      setBreakdown(defaultChipBreakdown(parsed.settings.buyIn));
    }
    setStep('review');
  }

  function changeCount(at: number, delta: number) {
    setBreakdown({
      ...breakdown,
      counts: breakdown.counts.map((count, position) => (position === at ? Math.max(0, count + delta) : count)),
    });
  }

  async function create(settings: TableSettings) {
    setCreating(true);
    setFailure(null);
    // One atomic call creates the room and seats the host. The old flow used
    // two separate inserts, so a failure on the second left an empty room.
    const roomId = generateRoomCode();
    const session = createParticipantSession(roomId, name.trim());
    const result = await getGameRepository().createRoom({
      roomId,
      name: session.name,
      participantId: session.participantId,
      settings,
      initialState: createInitialGameState({
        roomId,
        hostId: session.participantId,
        settings,
        players: [hostPlayer(session.participantId, session.name, settings.buyIn)],
      }),
    });
    if (!result.ok) {
      // Nothing entered is cleared. A failed create used to be indistinguishable
      // from starting again from an empty form.
      setFailure(result.error);
      setCreating(false);
      return;
    }
    // Identity is saved only once the seat exists, and in localStorage, so a
    // refresh or a browser restart comes back to the same seat.
    saveParticipantSession(session);
    router.push(`/room/${roomId}`);
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 py-10">
      <button
        type="button"
        onClick={() => (index === 0 ? router.back() : setStep(STEPS[index - 1]))}
        className="text-left text-sm text-gray-400"
      >
        ← Back
      </button>

      <div>
        {/* gray-500 on the page background measures 4.0:1, under the 4.5:1
            the contract requires. gray-400 clears it. */}
        <p className="text-xs uppercase tracking-widest text-gray-400">Step {index + 1} of {STEPS.length}</p>
        <h1 ref={headingRef} tabIndex={-1} className="mt-1 text-2xl font-bold text-gray-100">{STEP_TITLE[step]}</h1>
      </div>

      {step === 'you' && (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => { event.preventDefault(); goToTable(); }}
        >
          <div className="flex flex-col gap-1">
            <label htmlFor="host-name" className="text-sm text-gray-400">Your name</label>
            <input
              id="host-name"
              className="rounded-xl bg-gray-800 px-4 py-3 text-base text-white outline-none focus:ring-2 focus:ring-green-500"
              placeholder="e.g. Liam"
              value={name}
              maxLength={20}
              aria-invalid={Boolean(nameError)}
              onChange={(event) => setName(event.target.value)}
            />
            {nameError && <p className="text-sm text-red-400">{nameError}</p>}
          </div>
          <RulesDisclosure />
          <button type="submit" className="rounded-2xl bg-green-700 py-4 text-lg font-semibold text-white">
            Next
          </button>
        </form>
      )}

      {step === 'table' && (
        <form
          className="flex flex-col gap-6"
          onSubmit={(event) => { event.preventDefault(); goToReview(); }}
        >
          <TableSettingsForm draft={draft} errors={errors} onChange={setDraft} />
          <button type="submit" className="rounded-2xl bg-green-700 py-4 text-lg font-semibold text-white">
            Next
          </button>
        </form>
      )}

      {step === 'review' && parsed.settings && (
        <form
          className="flex flex-col gap-6"
          onSubmit={(event) => { event.preventDefault(); void create(parsed.settings as TableSettings); }}
        >
          <dl className="flex flex-col gap-2 rounded-2xl border border-gray-700 bg-gray-900/60 p-4 text-sm">
            {[
              ['Every player starts on', formatMoney(parsed.settings.buyIn)],
              ['Blinds', `${formatMoney(parsed.settings.smallBlind)} / ${formatMoney(parsed.settings.bigBlind)}`],
              ['Ante', parsed.settings.ante > 0 ? formatMoney(parsed.settings.ante) : 'None'],
              ['Rebuys', parsed.settings.rebuyPolicy === 'open' ? 'Allowed between hands' : 'Not allowed'],
              ['Turn timer', parsed.settings.turnTimerSeconds ? `${parsed.settings.turnTimerSeconds} seconds` : 'None'],
              ['Blind schedule', parsed.settings.blindSchedule.length > 0 ? `${parsed.settings.blindSchedule.length} levels` : 'Fixed blinds'],
            ].map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-4">
                <dt className="text-gray-400">{label}</dt>
                <dd className="font-semibold text-gray-100">{value}</dd>
              </div>
            ))}
          </dl>

          <ChipBreakdown buyIn={parsed.settings.buyIn} breakdown={breakdown} onChangeCount={changeCount} />

          <RulesDisclosure open />

          {failure && (
            <ErrorState error={failure} onRetry={() => setFailure(null)} onHome={() => router.push('/')} />
          )}

          <button
            type="submit"
            disabled={creating}
            className="rounded-2xl bg-green-700 py-4 text-lg font-semibold text-white disabled:opacity-40"
          >
            {creating ? 'Creating the room…' : 'Create room'}
          </button>
        </form>
      )}
    </main>
  );
}
