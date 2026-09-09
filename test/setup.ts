import '@testing-library/jest-dom/vitest';

// jsdom exposes a window.localStorage here whose methods are missing, so any
// component that saves a participant session throws "setItem is not a
// function". Back it with a plain map instead. Real browsers are unaffected;
// this file is loaded by the unit runner only.
if (typeof window !== 'undefined') {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      get length() { return store.size; },
      key: (index: number) => [...store.keys()][index] ?? null,
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, String(value)); },
      removeItem: (key: string) => { store.delete(key); },
      clear: () => { store.clear(); },
    },
  });
}
