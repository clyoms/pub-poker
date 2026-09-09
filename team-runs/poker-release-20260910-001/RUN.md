# Forge run: poker-release-20260910-001

- Team: Forge
- Launching app: Codex
- Project: `C:\Users\chula\Coding Projects\Poker APP`
- Control Room task: `01a08877-9b27-7a34-a967-9a78947e30d4`
- Control Room attempt: `01a08877-ab0a-7bfc-9fde-f70413125006`
- User outcome: finish the recorded poker release steps, prove standard-deck multiplicity, and fix white dealer-card suit symbols.
- Starting revision: `3189a79b0b9a688aaee8e94995bcba12c0ce1600` plus the preserved uncommitted implementation from Phases 0–4.
- Integration workspace: the user's checkout above; Codex is the sole integrator.
- Source baseline: pending a reviewed checkpoint commit before worker dispatch.
- Usage/time cap: not specified.
- Concurrency: coordinator plus at most two native workers.
- Attempts: at most three per lane.

## Permissions and exclusions

- Authorised: source edits, tests, Git commit and push, GitHub Actions configuration, preview deployment, Lighthouse, and production deployment after release gates pass.
- Preserve live legacy Supabase data and keep the service-role key out of browser bundles and Git.
- Do not weaken tests, rewrite Git history, force-push, purchase services, or claim a real-phone rehearsal without real devices.
- Workers do not deploy, push, change live Supabase data, modify shared manifests, or delegate.

## Frozen acceptance checks

1. Preserve an unchanged failing reproduction for the dealer-card suit-symbol colour, then make it pass.
2. Prove a 52-card deck has no duplicates, exactly four cards per rank, exactly thirteen per suit, and never deals duplicate physical cards.
3. `git diff --check`, `npm run check`, `npm run test:integration`, `npm run test:e2e`, `npm run test:poker-exhaustive`, `npm run build`, `npm run test:lighthouse`, and `npm run audit:prod` pass where their required environment exists.
4. Security review finds no committed secret or browser-exposed service-role key; Supabase exposed tables have the intended grants and RLS.
5. GitHub CI passes on the pushed branch. Preview and production URLs load the six application routes.
6. The build tracker and release checklist state the truth, including any hardware-only test that still needs Chulainn.

## Lane map

| Lane | Objective | Ownership | Status | Attempts |
| --- | --- | --- | --- | --- |
| `visual-cards` | Reproduce and fix dealer-card suit-symbol colour; strengthen deck/card multiplicity coverage | Dedicated worktree; card-rendering components and focused tests only | Prepared | 0/3 |
| `release-audit` | Audit release records, CI/deployment configuration, Supabase/security boundaries and propose exact corrections | Dedicated worktree; tracker/docs/CI/config tests only | Prepared | 0/3 |

## Shared interfaces

- `Card` identity remains rank plus suit from `lib/poker/types.ts`.
- Card legality remains owned by `lib/poker/deck.ts` and the deterministic engine; UI styling must not alter card values.
- Frontend Supabase access uses only `NEXT_PUBLIC_SUPABASE_URL` and the anon/publishable key.
- `SUPABASE_TEST_SERVICE_ROLE_KEY` is test/administration-only and must never be referenced by client code.
- The coordinator alone owns `package.json`, `package-lock.json`, Git integration, remote pushes, CI reruns, and deployments.

## Coordinator milestones

- Preflight security scan: working tree and Git history contain no secret values; `.env.local` is ignored and untracked.
- Supabase changelog scanned on 10 September 2026. The relevant upcoming Data API change requires explicit grants for public-schema tables; the release audit will verify the existing migration does that alongside RLS.
