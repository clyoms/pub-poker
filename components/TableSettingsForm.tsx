'use client';

import { MoneyError, parseMoney } from '@/lib/poker/money';
import { defaultBlindsFor, validateTableSettings } from '@/lib/poker/settings';
import type { BlindLevel, TableSettings } from '@/lib/poker/types';

/**
 * The form's own shape.
 *
 * Money is held as the text the host typed, not as cents. Parse on every
 * keystroke and a half-finished "1." is thrown away under their fingers, and a
 * rejected submission hands back a cleaned-up value they never entered.
 */
export interface TableSettingsDraft {
  buyIn: string;
  smallBlind: string;
  bigBlind: string;
  ante: string;
  rebuyPolicy: 'open' | 'closed';
  turnTimerSeconds: string;
  blindSchedule: BlindLevel[];
}

export type SettingsErrors = Partial<Record<keyof TableSettingsDraft, string>>;

export function draftFromBuyIn(buyIn: string): TableSettingsDraft {
  let blinds = { smallBlind: 25, bigBlind: 50 };
  try {
    blinds = defaultBlindsFor(parseMoney(buyIn));
  } catch {
    // An unparseable buy-in keeps the standard 25c/50c blinds. The buy-in field
    // reports its own problem; the blinds must not report a second one.
  }
  return {
    buyIn,
    smallBlind: (blinds.smallBlind / 100).toFixed(2),
    bigBlind: (blinds.bigBlind / 100).toFixed(2),
    ante: '0.00',
    rebuyPolicy: 'open',
    turnTimerSeconds: '60',
    blindSchedule: [],
  };
}

/** Turn the typed draft into settings, or into the exact field that is wrong. */
export function settingsFromDraft(draft: TableSettingsDraft): {
  settings: TableSettings | null;
  errors: SettingsErrors;
} {
  const errors: SettingsErrors = {};
  const money: Partial<Record<'buyIn' | 'smallBlind' | 'bigBlind' | 'ante', number>> = {};

  for (const field of ['buyIn', 'smallBlind', 'bigBlind', 'ante'] as const) {
    try {
      money[field] = parseMoney(draft[field]);
    } catch (error) {
      errors[field] = error instanceof MoneyError ? error.message : 'Enter an amount in euro and cents';
    }
  }

  const timer = draft.turnTimerSeconds.trim();
  let turnTimerSeconds: number | null = null;
  if (timer !== '' && timer !== 'off') {
    const parsed = Number(timer);
    if (!Number.isSafeInteger(parsed)) errors.turnTimerSeconds = 'Turn timer must be a whole number of seconds';
    else turnTimerSeconds = parsed;
  }

  if (Object.keys(errors).length > 0) return { settings: null, errors };

  const settings: TableSettings = {
    buyIn: money.buyIn as TableSettings['buyIn'],
    smallBlind: money.smallBlind as TableSettings['smallBlind'],
    bigBlind: money.bigBlind as TableSettings['bigBlind'],
    ante: money.ante as TableSettings['ante'],
    rebuyPolicy: draft.rebuyPolicy,
    registrationOpen: true,
    turnTimerSeconds,
    blindSchedule: draft.blindSchedule,
  };

  const validation = validateTableSettings(settings);
  if (!validation.valid) {
    for (const [field, message] of Object.entries(validation.errors)) {
      errors[field as keyof TableSettingsDraft] = message;
    }
    return { settings: null, errors };
  }
  return { settings, errors };
}

interface Props {
  draft: TableSettingsDraft;
  errors: SettingsErrors;
  onChange: (draft: TableSettingsDraft) => void;
}

function Field({ id, label, hint, error, children }: {
  id: string; label: string; hint?: string; error?: string; children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm text-gray-400">{label}</label>
      {children}
      {hint && !error && <p className="text-xs text-gray-400">{hint}</p>}
      {error && <p id={`${id}-error`} className="text-sm text-red-400">{error}</p>}
    </div>
  );
}

const INPUT = 'rounded-xl bg-gray-800 px-4 py-3 text-base text-white outline-none focus:ring-2 focus:ring-green-500';

export default function TableSettingsForm({ draft, errors, onChange }: Props) {
  const set = (patch: Partial<TableSettingsDraft>) => onChange({ ...draft, ...patch });

  const addLevel = () => set({
    blindSchedule: [
      ...draft.blindSchedule,
      { smallBlind: 25, bigBlind: 50, ante: 0, durationMinutes: 20 } as BlindLevel,
    ],
  });

  const editLevel = (index: number, patch: Partial<BlindLevel>) => set({
    blindSchedule: draft.blindSchedule.map((level, at) => (at === index ? { ...level, ...patch } : level)),
  });

  return (
    <div className="flex flex-col gap-5">
      <Field id="buy-in" label="Buy-in (€)" error={errors.buyIn} hint="Between €1.00 and €10,000.00.">
        <input
          id="buy-in" className={INPUT} inputMode="decimal" placeholder="20.00" value={draft.buyIn}
          aria-invalid={Boolean(errors.buyIn)} aria-describedby={errors.buyIn ? 'buy-in-error' : undefined}
          onChange={(event) => set({ buyIn: event.target.value })}
        />
      </Field>

      <div className="grid grid-cols-2 gap-4">
        <Field id="small-blind" label="Small blind (€)" error={errors.smallBlind}>
          <input
            id="small-blind" className={INPUT} inputMode="decimal" value={draft.smallBlind}
            aria-invalid={Boolean(errors.smallBlind)}
            onChange={(event) => set({ smallBlind: event.target.value })}
          />
        </Field>
        <Field id="big-blind" label="Big blind (€)" error={errors.bigBlind}>
          <input
            id="big-blind" className={INPUT} inputMode="decimal" value={draft.bigBlind}
            aria-invalid={Boolean(errors.bigBlind)}
            onChange={(event) => set({ bigBlind: event.target.value })}
          />
        </Field>
      </div>

      <Field id="ante" label="Ante (€)" error={errors.ante} hint="Zero for no ante. Each player posts it before the blinds.">
        <input
          id="ante" className={INPUT} inputMode="decimal" value={draft.ante}
          aria-invalid={Boolean(errors.ante)}
          onChange={(event) => set({ ante: event.target.value })}
        />
      </Field>

      <Field id="rebuy-policy" label="Rebuys">
        <select
          id="rebuy-policy" className={INPUT} value={draft.rebuyPolicy}
          onChange={(event) => set({ rebuyPolicy: event.target.value === 'closed' ? 'closed' : 'open' })}
        >
          <option value="open">Allowed between hands</option>
          <option value="closed">Not allowed</option>
        </select>
      </Field>

      <Field
        id="turn-timer" label="Turn timer (seconds)" error={errors.turnTimerSeconds}
        hint="Between 10 and 300, or leave empty for no timer."
      >
        <input
          id="turn-timer" className={INPUT} inputMode="numeric" placeholder="60" value={draft.turnTimerSeconds}
          aria-invalid={Boolean(errors.turnTimerSeconds)}
          onChange={(event) => set({ turnTimerSeconds: event.target.value })}
        />
      </Field>

      <div className="flex flex-col gap-3">
        <p className="text-sm text-gray-400">Blind schedule</p>
        {draft.blindSchedule.length === 0 && (
          <p className="text-xs text-gray-400">No schedule. The blinds stay where you set them above.</p>
        )}
        {errors.blindSchedule && <p className="text-sm text-red-400">{errors.blindSchedule}</p>}
        {draft.blindSchedule.map((level, index) => (
          <div key={index} className="grid grid-cols-4 gap-2 rounded-xl bg-gray-800 p-3">
            <Field id={`level-${index}-small`} label="Small (cents)">
              <input
                id={`level-${index}-small`} className={INPUT} inputMode="numeric" value={level.smallBlind}
                onChange={(event) => editLevel(index, { smallBlind: Number(event.target.value) as BlindLevel['smallBlind'] })}
              />
            </Field>
            <Field id={`level-${index}-big`} label="Big (cents)">
              <input
                id={`level-${index}-big`} className={INPUT} inputMode="numeric" value={level.bigBlind}
                onChange={(event) => editLevel(index, { bigBlind: Number(event.target.value) as BlindLevel['bigBlind'] })}
              />
            </Field>
            <Field id={`level-${index}-ante`} label="Ante (cents)">
              <input
                id={`level-${index}-ante`} className={INPUT} inputMode="numeric" value={level.ante}
                onChange={(event) => editLevel(index, { ante: Number(event.target.value) as BlindLevel['ante'] })}
              />
            </Field>
            <Field id={`level-${index}-minutes`} label="Minutes">
              <input
                id={`level-${index}-minutes`} className={INPUT} inputMode="numeric" value={level.durationMinutes}
                onChange={(event) => editLevel(index, { durationMinutes: Number(event.target.value) })}
              />
            </Field>
          </div>
        ))}
        <button
          type="button" onClick={addLevel}
          className="rounded-xl border border-gray-700 py-2 text-sm text-gray-300"
        >
          Add a blind level
        </button>
      </div>
    </div>
  );
}
