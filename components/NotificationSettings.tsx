'use client';

import type { TurnAlertPreferences } from '@/hooks/useTurnNotification';

interface Props {
  preferences: TurnAlertPreferences;
  permission: NotificationPermission | 'unsupported';
  onChange: (next: TurnAlertPreferences) => void;
  onRequestPermission: () => void;
}

const OPTIONS: { key: keyof TurnAlertPreferences; label: string; hint: string }[] = [
  { key: 'sound', label: 'Play a sound', hint: 'A short tone when the action reaches you.' },
  { key: 'vibration', label: 'Vibrate', hint: 'Phones only, and only where the browser allows it.' },
  { key: 'documentTitle', label: 'Change the tab title', hint: 'Useful when the game is in a background tab.' },
  { key: 'browserNotification', label: 'Browser notification', hint: 'Needs your permission, asked for below.' },
];

/**
 * Turn alerts, each one independent and each one off to begin with.
 *
 * The permission prompt is behind its own button because browsers refuse a
 * request that did not come from a click, and because being asked for system
 * notifications the moment you sit down is unpleasant.
 */
export default function NotificationSettings({ preferences, permission, onChange, onRequestPermission }: Props) {
  return (
    <section aria-label="Turn alerts" className="flex flex-col gap-3 rounded-2xl border border-gray-700 bg-gray-800 p-4">
      <p className="text-xs uppercase tracking-widest text-gray-400">Turn alerts</p>
      <ul className="flex flex-col gap-2">
        {OPTIONS.map((option) => (
          <li key={option.key}>
            <label className="flex items-start gap-3 text-sm text-gray-200">
              <input
                type="checkbox"
                checked={preferences[option.key]}
                onChange={(event) => onChange({ ...preferences, [option.key]: event.target.checked })}
                className="mt-1 h-5 w-5"
              />
              <span>
                {option.label}
                <span className="block text-[11px] text-gray-400">{option.hint}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>

      {permission === 'unsupported' && (
        <p className="text-[11px] text-gray-400">This browser does not offer notifications. The visible timer still works.</p>
      )}
      {permission === 'default' && (
        <button
          type="button"
          onClick={onRequestPermission}
          className="rounded-xl bg-gray-700 py-2 text-sm font-semibold text-gray-100"
        >
          Allow notifications
        </button>
      )}
      {permission === 'denied' && (
        <p className="text-[11px] text-gray-400">
          Notifications are blocked for this site. Change that in the browser settings, or use the sound or title alert instead.
        </p>
      )}
    </section>
  );
}
