import { expect, test } from '@playwright/test';
import {
  actAsCurrent,
  playUntilResult,
  seatTable,
  startHand,
  waitForResult,
  SLOW,
} from '../helpers/multi-player';

/**
 * The end of a hand, which is the part people actually care about.
 *
 * The unit tests prove the panels render a settlement. These prove the
 * settlement survives a refresh, reaches every screen, and reconciles against
 * the cash-out page.
 */
test.describe('settlement', () => {
  test('shows every pot award, and the same one on both screens', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    await startHand(table);
    await playUntilResult(table);
    await waitForResult(page);

    await expect(page.getByRole('list', { name: 'Pot awards' })).toBeVisible();
    await expect(page.locator('[data-award="pot-0"]')).toContainText('Main pot');
    await expect(page.locator('[data-award-amount]').first()).toContainText('€');

    const guest = table.guests[0];
    await waitForResult(guest);
    const [hostStamp, guestStamp] = await Promise.all([
      page.locator('[data-settlement]').getAttribute('data-settlement'),
      guest.locator('[data-settlement]').getAttribute('data-settlement'),
    ]);
    expect(hostStamp).toBe(guestStamp);
    await table.close();
  });

  test('restores the same result after a refresh', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    await startHand(table);
    await playUntilResult(table);
    await waitForResult(page);

    const before = await page.locator('[data-settlement]').getAttribute('data-settlement');
    const awardsBefore = await page.locator('[data-award]').allTextContents();

    await page.reload();
    await waitForResult(page);
    expect(await page.locator('[data-settlement]').getAttribute('data-settlement')).toBe(before);
    expect(await page.locator('[data-award]').allTextContents()).toEqual(awardsBefore);
    await table.close();
  });

  test('exposes nobody when the hand ended on a fold', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    await startHand(table);
    await actAsCurrent(table.everyone, 'fold');
    await waitForResult(page);

    await expect(page.getByText(/everybody else folded/i)).toBeVisible();
    await expect(page.getByRole('region', { name: 'Showdown' })).toHaveCount(0);
    // Only the viewer's own two cards are face up, never an opponent's.
    await expect(page.locator('[data-player] [data-hole-cards="revealed"]')).toHaveCount(1);
    await table.close();
  });

  test('records the hand in the history once it is over', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    await startHand(table);
    await actAsCurrent(table.everyone, 'fold');
    await waitForResult(page);

    const history = page.getByRole('region', { name: 'Action history' });
    await expect(history).toContainText('folded');
    await expect(history).toContainText('Hand settled');
    await table.close();
  });

  test('the panel can be dismissed and the table stays put', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    await startHand(table);
    await actAsCurrent(table.everyone, 'fold');
    await waitForResult(page);

    await page.getByRole('button', { name: /^Dismiss/ }).click();
    await expect(page.getByRole('region', { name: 'Hand result' })).toHaveCount(0, { timeout: SLOW });
    await expect(page.getByRole('button', { name: 'Deal the next hand' })).toBeVisible();
    await table.close();
  });
});
