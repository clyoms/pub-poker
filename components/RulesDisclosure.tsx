'use client';

import { useId, useState } from 'react';

/**
 * The trusted-group disclosure from the product contract.
 *
 * It is not decoration. The app tracks money-shaped numbers between friends
 * and makes no claim to secure identity, so anyone about to sit down is told
 * exactly what it is and what it is not.
 */
export default function RulesDisclosure({ open: initiallyOpen = false }: { open?: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  const panelId = useId();

  return (
    <section className="w-full rounded-2xl border border-gray-700 bg-gray-900/60">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold text-gray-200"
      >
        How this game works
        <span aria-hidden="true" className="text-gray-400">{open ? '−' : '+'}</span>
      </button>
      <div id={panelId} hidden={!open} className="border-t border-gray-800 px-4 py-3">
        <ul className="flex list-disc flex-col gap-2 pl-4 text-sm text-gray-400">
          <li>Two to six friends, one private table, no account and no sign-up.</li>
          <li>Chips are virtual. No real money moves through this app, ever.</li>
          <li>Everyone at the table is trusted. There is no anti-cheat and none is claimed.</li>
          <li>Cards are shuffled on the device that starts each hand.</li>
          <li>A determined player with developer tools could read the deck. Play with people you know.</li>
          <li>Room data is temporary and is deleted seven days after the last activity.</li>
          <li>The room code is the only thing keeping strangers out. Share it carefully.</li>
        </ul>
      </div>
    </section>
  );
}
