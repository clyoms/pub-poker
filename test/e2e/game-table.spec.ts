import { expect, test } from '@playwright/test';
import { assertNoHorizontalOverflow, seatTable, startHand, SLOW } from '../helpers/multi-player';

/**
 * The game table, in a real browser.
 *
 * The unit tests render one state object and read the markup. Only this can
 * prove the layout actually fits a 320-pixel phone, that the same list of
 * seats becomes an oval on a laptop, and that the action bar's boundaries are
 * the ones the engine handed it.
 */
test.describe('game table', () => {
  test('never scrolls sideways, at any width the contract names', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    await startHand(table);

    // Per test, because the config pins one viewport per project and the
    // contract asks for four specific widths.
    await assertNoHorizontalOverflow(page, [320, 390, 768, 1440]);
    await table.close();
  });

  test('shows the pot, the board, the seats and every stack without hunting', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán', 'Aoife']);
    await startHand(table);

    await expect(page.getByRole('region', { name: 'Table' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Pots' })).toBeVisible();
    await expect(page.locator('[data-total-pot]')).toContainText('€');
    await expect(page.getByRole('group', { name: /Community cards/ })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Seats' }).locator('li')).toHaveCount(3);
    await expect(page.locator('[data-actor="true"]')).toHaveCount(1);
    await expect(page.getByRole('region', { name: 'Action history' })).toBeVisible();
    await table.close();
  });

  test('offers only the actions the engine allows, with its own numbers', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    await startHand(table);

    // Heads up the button acts first pre-flop, and the button is the host.
    const bar = page.getByRole('region', { name: 'Your action' });
    await expect(bar).toBeVisible({ timeout: SLOW });
    await expect(page.locator('button[data-action="fold"]')).toBeEnabled();
    // Facing the big blind, so check is never offered and call always is.
    await expect(page.locator('button[data-action="check"]')).toHaveCount(0);
    await expect(page.locator('button[data-action="call"]')).toBeEnabled();
    await expect(page.locator('[data-owed]')).toContainText('€');
    await expect(page.locator('[data-call]')).toContainText('€');
    await expect(page.locator('[data-stack]')).toContainText('€');
    await expect(page.locator('[data-preset="min"]')).toBeVisible();
    await expect(page.locator('[data-preset="pot"]')).toBeVisible();
    await table.close();
  });

  test('shows the turn clock counting down to the table deadline', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    await startHand(table);

    const clock = page.locator('[data-timer-seconds]');
    await expect(clock).toBeVisible({ timeout: SLOW });
    const first = Number((await clock.textContent())?.replace('s', ''));
    await page.waitForTimeout(2_500);
    const second = Number((await clock.textContent())?.replace('s', ''));
    expect(second).toBeLessThan(first);
    await table.close();
  });

  test('keeps a spectator out of the game and away from the cards', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    await startHand(table);

    const watcher = await browser.newContext();
    const watching = await watcher.newPage();
    await watching.goto(`/room/${table.code}?spectate=1`);

    await expect(watching.getByText('Spectating')).toBeVisible({ timeout: SLOW });
    await expect(watching.locator('button[data-action]')).toHaveCount(0);
    await expect(watching.locator('[data-hole-cards="revealed"]')).toHaveCount(0);
    await assertNoHorizontalOverflow(watching, [320, 1440]);

    await watcher.close();
    await table.close();
  });

  test('shows the tabletop display without a seat or a private card', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    await startHand(table);

    const shared = await browser.newContext();
    const screen = await shared.newPage();
    await screen.goto(`/room/${table.code}?display=table`);

    await expect(screen.getByText('Tabletop display')).toBeVisible({ timeout: SLOW });
    await expect(screen.locator('button[data-action]')).toHaveCount(0);
    await expect(screen.locator('[data-hole-cards="revealed"]')).toHaveCount(0);
    // Nobody new sat down just because the shared screen opened.
    await expect(page.getByRole('list', { name: 'Seats' }).locator('li')).toHaveCount(2);

    await shared.close();
    await table.close();
  });
});
