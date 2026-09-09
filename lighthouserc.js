/**
 * Lighthouse budgets, from the performance contract in PLAN.md.
 *
 * Run against a deployed preview, never against `next dev`: the development
 * server ships unminified code and its own overlay, so the numbers it gives
 * are meaningless. Set LHCI_URL to the preview origin and LHCI_ROOM_URL to a
 * live room in that preview before running `npm run test:lighthouse`.
 */
const origin = (process.env.LHCI_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
const room = process.env.LHCI_ROOM_URL?.replace(/\/+$/, '');
const urls = [origin, `${origin}/create`, `${origin}/join`];
if (room) urls.push(room);

export const ci = {
  collect: {
    url: urls,
    numberOfRuns: 3,
    settings: { preset: 'perf', formFactor: 'mobile', throttlingMethod: 'simulate' },
  },
  assert: {
    assertions: {
      'categories:performance': ['error', { minScore: 0.9 }],
      'categories:accessibility': ['error', { minScore: 0.9 }],
      'categories:best-practices': ['error', { minScore: 0.9 }],
      'categories:seo': ['error', { minScore: 0.9 }],
      'largest-contentful-paint': ['error', { maxNumericValue: 2500 }],
      'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
      'total-blocking-time': ['warn', { maxNumericValue: 200 }],
    },
  },
  upload: { target: 'temporary-public-storage' },
};
