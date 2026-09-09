import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

/**
 * Shared browser journeys for the end-to-end suite.
 *
 * Every player needs their own browser context. Two tabs of one context share
 * localStorage, so the second tab is the same participant and quietly
 * reconnects to the first one's seat instead of taking a new one.
 *
 * This file is not a spec. Playwright collects `**\/*.@(spec|test).*` only, and
 * it lives outside `test/e2e` so nothing tries to run it.
 */

export const SLOW = 25_000;

/** Walk the three creation steps and return the room code the client made. */
export async function createRoom(page: Page, hostName: string, buyIn = '20.00'): Promise<string> {
  await page.goto('/create');
  await expect(page.getByText('Step 1 of 3')).toBeVisible();
  await page.getByLabel('Your name').fill(hostName);
  await page.getByRole('button', { name: 'Next', exact: true }).click();

  await expect(page.getByText('Step 2 of 3')).toBeVisible();
  await page.getByLabel('Buy-in (€)').fill(buyIn);
  await page.getByRole('button', { name: 'Next', exact: true }).click();

  await expect(page.getByText('Step 3 of 3')).toBeVisible();
  await expect(page.getByText('Every player starts on').locator('..')).toContainText('€' + buyIn);
  await page.getByRole('button', { name: 'Create room' }).click();
  await page.waitForURL(/\/room\/[A-Z0-9]{5}$/);
  return page.url().split('/').pop() as string;
}

/** A second player in their own browser context. */
export async function joinAs(browser: Browser, code: string, name: string): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`/join?code=${code}`);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Join Room' }).click();
  await page.waitForURL(`**/room/${code}`);
  return page;
}

export interface Table {
  code: string;
  host: Page;
  guests: Page[];
  everyone: Page[];
  close: () => Promise<void>;
}

/** A host plus however many guests, all seated, nobody dealt in yet. */
export async function seatTable(
  browser: Browser,
  host: Page,
  names: string[],
  buyIn = '20.00',
): Promise<Table> {
  const code = await createRoom(host, names[0], buyIn);
  const guests: Page[] = [];
  for (const name of names.slice(1)) {
    guests.push(await joinAs(browser, code, name));
  }
  await expect(host.getByText(`Players (${names.length}/6)`)).toBeVisible({ timeout: SLOW });
  return {
    code,
    host,
    guests,
    everyone: [host, ...guests],
    close: async () => {
      for (const guest of guests) await guest.context().close();
    },
  };
}

/** Deal the first hand and wait until every player can see their own cards. */
export async function startHand(table: Table): Promise<void> {
  const start = table.host.getByRole('button', { name: /^(Start the game|Deal the next hand)$/ });
  await expect(start).toBeEnabled({ timeout: SLOW });
  await start.click();
  for (const page of table.everyone) {
    await expect(page.getByText('Your cards')).toBeVisible({ timeout: SLOW });
  }
}

/** The page whose action bar is live, or null if nobody is being asked to act. */
export async function findActor(pages: Page[], timeoutMs = SLOW): Promise<Page | null> {
  const deadline = Date.now() + timeoutMs;
  do {
    for (const page of pages) {
      if (await page.locator('button[data-action="fold"]:not([disabled])').count() > 0) return page;
    }
    await pages[0].waitForTimeout(400);
  } while (Date.now() < deadline);
  return null;
}

/** The page whose action bar is live, which is the current actor's. */
export async function currentActor(pages: Page[]): Promise<Page> {
  const actor = await findActor(pages);
  if (!actor) throw new Error('No player was offered an action in time');
  return actor;
}

/**
 * Play a hand out with the cheapest legal action until it settles.
 *
 * The loop has to ask both questions each time round. Waiting only for an
 * actor hangs when the hand has already ended, and looking only for the result
 * acts too early while the settlement is still committing.
 */
export async function playUntilResult(table: Table, limit = 24): Promise<void> {
  for (let step = 0; step < limit; step += 1) {
    if (await table.host.getByRole('region', { name: 'Hand result' }).count() > 0) return;
    const actor = await findActor(table.everyone, 4_000);
    if (!actor) continue;
    const check = actor.locator('button[data-action="check"]');
    const action = await check.count() > 0 ? check : actor.locator('button[data-action="call"]');
    if (await action.count() === 0) continue;
    await action.click();
  }
  await waitForResult(table.host);
}

/** Take one action as whoever is up, and return the page that acted. */
export async function actAsCurrent(
  pages: Page[],
  action: 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'all_in',
): Promise<Page> {
  const page = await currentActor(pages);
  const button = page.locator(`button[data-action="${action}"]`);
  await expect(button).toBeEnabled({ timeout: SLOW });
  await button.click();
  return page;
}

/** Check when nothing is owed, call when something is. Used to run a hand out. */
export async function checkOrCall(pages: Page[]): Promise<void> {
  const page = await currentActor(pages);
  const check = page.locator('button[data-action="check"]');
  const action = await check.count() > 0 ? check : page.locator('button[data-action="call"]');
  await expect(action).toBeEnabled({ timeout: SLOW });
  await action.click();
}

/** True once the hand has settled and the result panel is on screen. */
export async function waitForResult(page: Page): Promise<void> {
  await expect(page.getByRole('region', { name: 'Hand result' })).toBeVisible({ timeout: SLOW });
}

/** The seat a named player occupies, zero-based as the data carries it. */
export async function seatOf(page: Page, name: string): Promise<string | null> {
  const row = page.getByRole('list', { name: 'Seats' }).locator('li').filter({ hasText: name }).first();
  return row.getAttribute('data-seat');
}

/** Every stack on the table, keyed by player name, in cents. */
export async function stacks(page: Page): Promise<Record<string, number>> {
  return page.evaluate(() => {
    const result: Record<string, number> = {};
    for (const seat of document.querySelectorAll('[data-player]')) {
      const name = seat.querySelector('span.truncate')?.textContent?.replace(' (you)', '').trim();
      const money = [...seat.querySelectorAll('span')]
        .map((node) => node.textContent ?? '')
        .find((text) => /^€\d/.test(text.trim()));
      if (name && money) result[name] = Math.round(Number(money.replace('€', '')) * 100);
    }
    return result;
  });
}

/** Nothing on the page may scroll sideways, at any width the contract names. */
export async function assertNoHorizontalOverflow(page: Page, widths: number[]): Promise<void> {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    await page.waitForTimeout(150);
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(
      overflow.scrollWidth,
      `horizontal overflow at ${width}px: ${overflow.scrollWidth} > ${overflow.innerWidth}`,
    ).toBeLessThanOrEqual(overflow.innerWidth);
  }
}

/** Console errors and failed requests, collected for the whole test. */
export function watchForBrowserProblems(page: Page): { problems: string[] } {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('requestfailed', (request) => {
    const failure = request.failure()?.errorText ?? 'unknown';
    // A cancelled realtime poll during teardown is noise, not a defect.
    if (failure.includes('ERR_ABORTED')) return;
    problems.push(`request: ${request.url()} ${failure}`);
  });
  return { problems };
}

export async function closeAll(contexts: BrowserContext[]): Promise<void> {
  for (const context of contexts) await context.close();
}
