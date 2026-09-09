import { expect, test } from '@playwright/test';
import {
  assertNoHorizontalOverflow,
  playUntilResult,
  seatTable,
  startHand,
  waitForResult,
  SLOW,
} from '../helpers/multi-player';

/**
 * The cash-out page.
 *
 * One number decides whether a night of poker was tracked properly: the nets
 * have to come to nothing. Everything else on this page is there so people can
 * see how they got there.
 */
test.describe('results', () => {
  test('reconciles every player and totals to nothing', async ({ page, browser }) => {
    // Three browsers joining one live room, playing a hand and settling it is
    // the slowest journey in the suite, and it has run over the standard
    // budget on a cold dev server.
    test.slow();
    const table = await seatTable(browser, page, ['Liam', 'Ciarán', 'Aoife']);
    await startHand(table);
    await playUntilResult(table);
    await waitForResult(page);

    await page.goto(`/room/${table.code}/results`);
    await expect(page.getByRole('region', { name: 'Cash out' })).toBeVisible({ timeout: SLOW });
    for (const name of ['Liam', 'Ciarán', 'Aoife']) {
      await expect(page.getByRole('rowheader', { name })).toBeVisible();
    }
    await expect(page.locator('[data-net-total]')).toHaveText('€0.00');
    await table.close();
  });

  test('lists the hands that were played', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    await startHand(table);
    await playUntilResult(table);
    await waitForResult(page);

    await page.goto(`/room/${table.code}/results`);
    await expect(page.getByRole('list', { name: 'Hand history' }).locator('> li')).toHaveCount(1, { timeout: SLOW });
    await expect(page.getByText('Hand 1')).toBeVisible();
    await table.close();
  });

  test('offers the result as text anybody can paste', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    await startHand(table);
    await playUntilResult(table);
    await waitForResult(page);

    await page.goto(`/room/${table.code}/results`);
    await page.getByText('Show the text').click();
    await expect(page.locator('pre')).toContainText('paid in');
    await expect(page.locator('pre')).toContainText(`Table ${table.code}`);
    await table.close();
  });

  test('reads on a phone without scrolling sideways', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    await startHand(table);
    await playUntilResult(table);
    await waitForResult(page);

    await page.goto(`/room/${table.code}/results`);
    await expect(page.getByRole('region', { name: 'Cash out' })).toBeVisible({ timeout: SLOW });
    await assertNoHorizontalOverflow(page, [320, 390, 768, 1440]);
    await table.close();
  });

  test('a room that never existed says so instead of showing an empty table', async ({ page }) => {
    await page.goto('/room/ZZZZZ/results');
    await expect(page.locator('[data-error-code="ROOM_NOT_FOUND"]')).toBeVisible({ timeout: SLOW });
  });
});
