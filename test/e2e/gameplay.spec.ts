import { expect, test } from '@playwright/test';
import {
  actAsCurrent,
  currentActor,
  playUntilResult,
  seatTable,
  startHand,
  waitForResult,
  SLOW,
} from '../helpers/multi-player';

/**
 * Whole hands, played by separate browsers against the live project.
 *
 * The engine tests prove the rules. These prove that several people pressing
 * buttons at the same time still end up looking at the same table, with the
 * chips adding up.
 */
test.describe('gameplay', () => {
  test('two players check a hand down and the chips still reconcile', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    await startHand(table);
    await playUntilResult(table);

    await waitForResult(page);
    await expect(page.getByRole('list', { name: 'Pot awards' })).toBeVisible();

    // The strongest single check there is: after settlement every euro is
    // accounted for, so the nets across the table come to nothing.
    await page.goto(`/room/${table.code}/results`);
    await expect(page.locator('[data-net-total]')).toHaveText('€0.00', { timeout: SLOW });
    await table.close();
  });

  test('three players, a raise and a fold, still balance', async ({ page, browser }) => {
    test.slow();
    const table = await seatTable(browser, page, ['Liam', 'Ciarán', 'Aoife']);
    await startHand(table);

    await actAsCurrent(table.everyone, 'raise');
    await actAsCurrent(table.everyone, 'fold');
    // Somebody folded, so the hand either runs to a showdown or ends early.
    // Either way it must reconcile.
    await playUntilResult(table);
    await waitForResult(page);
    await page.goto(`/room/${table.code}/results`);
    await expect(page.locator('[data-net-total]')).toHaveText('€0.00', { timeout: SLOW });
    await table.close();
  });

  test('a folded player is offered nothing and told why', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán', 'Aoife']);
    await startHand(table);

    const folded = await actAsCurrent(table.everyone, 'fold');
    await expect(folded.getByRole('region', { name: 'Your action' })).toBeVisible();
    await expect(folded.locator('button[data-action]')).toHaveCount(0);
    await expect(folded.locator('[data-player][data-actor]').filter({ hasText: 'Folded' }).first())
      .toBeVisible({ timeout: SLOW });
    await table.close();
  });

  test('a double tap cannot pay twice', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    await startHand(table);

    const actor = await currentActor(table.everyone);
    const call = actor.locator('button[data-action="call"]');
    // Two taps as fast as a thumb can manage. The bar disables on the first,
    // and the command identifier makes a second commit a no-op anyway.
    await call.click();
    await call.click({ force: true, timeout: 2_000 }).catch(() => undefined);

    await playUntilResult(table);
    await waitForResult(page);
    await page.goto(`/room/${table.code}/results`);
    await expect(page.locator('[data-net-total]')).toHaveText('€0.00', { timeout: SLOW });
    await table.close();
  });

  test('everyone sees the same revision after the hand', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    await startHand(table);
    await playUntilResult(table);
    await waitForResult(page);

    const results = await Promise.all(table.everyone.map(async (client) => {
      await expect(client.getByRole('region', { name: 'Hand result' })).toBeVisible({ timeout: SLOW });
      return client.locator('[data-settlement]').getAttribute('data-settlement');
    }));
    expect(new Set(results).size).toBe(1);
    await table.close();
  });

  test('the host can deal the next hand once the last one is settled', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    await startHand(table);
    await actAsCurrent(table.everyone, 'fold');
    await waitForResult(page);

    const deal = page.getByRole('button', { name: 'Deal the next hand' });
    await expect(deal).toBeEnabled({ timeout: SLOW });
    await deal.click();
    await expect(page.getByText('This hand (hand 2)')).toBeVisible({ timeout: SLOW });
    await table.close();
  });
});
