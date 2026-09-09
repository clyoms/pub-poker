'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

export interface TurnAlertPreferences {
  sound: boolean;
  vibration: boolean;
  documentTitle: boolean;
  browserNotification: boolean;
}

/**
 * Every channel is off by default.
 *
 * The visible timer is the only turn cue nobody has to opt into. Sound,
 * vibration, a changed tab title and a system notification are all things a
 * person may not want in a pub, so none of them start switched on.
 */
export const DEFAULT_TURN_ALERTS: TurnAlertPreferences = {
  sound: false,
  vibration: false,
  documentTitle: false,
  browserNotification: false,
};

const STORAGE_KEY = 'poker:turn-alerts';

export function loadTurnAlerts(): TurnAlertPreferences {
  if (typeof window === 'undefined') return DEFAULT_TURN_ALERTS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_TURN_ALERTS;
    const parsed = JSON.parse(raw) as Partial<TurnAlertPreferences>;
    return {
      sound: Boolean(parsed.sound),
      vibration: Boolean(parsed.vibration),
      documentTitle: Boolean(parsed.documentTitle),
      browserNotification: Boolean(parsed.browserNotification),
    };
  } catch {
    return DEFAULT_TURN_ALERTS;
  }
}

/*
 * Preferences live in localStorage, which is an external store, so React reads
 * them through `useSyncExternalStore` rather than copying them into state in
 * an effect. That keeps the server render and the first client render honest,
 * and a change made in one open tab reaches the others.
 */
let cache: TurnAlertPreferences | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent): void {
  if (event.key !== STORAGE_KEY) return;
  cache = null;
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1 && typeof window !== 'undefined') window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
  };
}

function getSnapshot(): TurnAlertPreferences {
  cache ??= loadTurnAlerts();
  return cache;
}

function getServerSnapshot(): TurnAlertPreferences {
  return DEFAULT_TURN_ALERTS;
}

export function saveTurnAlerts(preferences: TurnAlertPreferences): void {
  cache = preferences;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      // A refused storage quota must not take the game down with it.
    }
  }
  emit();
}

/** A short tone with no asset to download, so nothing blocks the room route. */
function playTone(): void {
  type AudioContextConstructor = new () => AudioContext;
  const scope = window as unknown as {
    AudioContext?: AudioContextConstructor;
    webkitAudioContext?: AudioContextConstructor;
  };
  const Context = scope.AudioContext ?? scope.webkitAudioContext;
  if (!Context) return;
  try {
    const context = new Context();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = 880;
    gain.gain.value = 0.05;
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.15);
    oscillator.onended = () => void context.close();
  } catch {
    // Audio can be blocked before a gesture. Silence is an acceptable result.
  }
}

export function currentPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export interface UseTurnNotification {
  preferences: TurnAlertPreferences;
  setPreferences: (next: TurnAlertPreferences) => void;
  permission: NotificationPermission | 'unsupported';
  /** Must be called from a click. Browsers refuse a permission prompt otherwise. */
  requestPermission: () => Promise<void>;
}

/**
 * Tell the player their turn has arrived, through whichever channels they
 * switched on, and only on the change from not-their-turn to their-turn.
 */
export function useTurnNotification(isMyTurn: boolean, baseTitle = 'Pub Poker'): UseTurnNotification {
  const preferences = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(currentPermission);
  const wasMyTurn = useRef(false);

  const requestPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    const result = await Notification.requestPermission();
    setPermission(result);
  }, []);

  useEffect(() => {
    const became = isMyTurn && !wasMyTurn.current;
    wasMyTurn.current = isMyTurn;
    if (typeof document === 'undefined') return;

    if (preferences.documentTitle) {
      document.title = isMyTurn && document.hidden ? 'Your turn — Pub Poker' : baseTitle;
    }
    if (!became) return;
    if (preferences.sound) playTone();
    if (preferences.vibration && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(200);
    }
    if (preferences.browserNotification && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification('Your turn', { body: 'The table is waiting on you.' });
      } catch {
        // Some browsers only allow this from a service worker. Ignore and
        // leave the visible timer as the cue.
      }
    }
  }, [baseTitle, isMyTurn, preferences]);

  return { preferences, setPreferences: saveTurnAlerts, permission, requestPermission };
}
