import { expect, test } from '@playwright/test';
import { actAsCurrent, seatTable, startHand, waitForResult, SLOW } from '../helpers/multi-player';

/**
 * The host's controls, against a live table.
 *
 * Every one of them stays on screen and says what it is waiting for, so this
 * checks the restriction as well as the action: a control that is refused has
 * to explain itself rather than vanish.
 */
test.describe('host controls', () => {
  test('only the host sees them', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    await expect(page.getByRole('region', { name: 'Host controls' })).toBeVisible();
    await expect(table.guests[0].getByRole('region', { name: 'Host controls' })).toHaveCount(0);
    await expect(table.guests[0].getByText('Waiting for the host…')).toBeVisible();
    await table.close();
  });

  test('pause stops the game and resume restarts it', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);

    await page.locator('button[data-host-action="PAUSE_GAME"]').click();
    await expect(page.locator('button[data-host-action="RESUME_GAME"]')).toBeVisible({ timeout: SLOW });
    await expect(page.getByRole('region', { name: 'Why the game has not started' }))
      .toContainText('The game is paused. Resume it first.');

    await page.locator('button[data-host-action="RESUME_GAME"]').click();
    await expect(page.locator('button[data-host-action="PAUSE_GAME"]')).toBeVisible({ timeout: SLOW });
    await table.close();
  });

  test('the blind level control explains why it is unavailable', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    const control = page.locator('button[data-host-action="ADVANCE_BLIND_LEVEL"]');
    await expect(control).toBeDisabled();
    await expect(page.getByText('This table has no blind schedule.')).toBeVisible();
    await table.close();
  });

  test('undo puts the last action back', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    await startHand(table);

    const actor = await actAsCurrent(table.everyone, 'call');
    await expect(page.getByRole('region', { name: 'Action history' })).toContainText('called', { timeout: SLOW });

    // Mid-hand the controls live behind Options, because the lobby is gone.
    await page.getByRole('button', { name: 'Options' }).click();
    const undo = page.locator('button[data-host-action="UNDO"]');
    await expect(undo).toBeEnabled({ timeout: SLOW });
    await undo.click();
    // The call is gone, so somebody is being asked to act again.
    await expect(actor.locator('button[data-action="fold"]')).toBeEnabled({ timeout: SLOW });
    await table.close();
  });

  test('ending the game closes the table and opens the result', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    await startHand(table);
    await actAsCurrent(table.everyone, 'fold');
    await waitForResult(page);

    await page.locator('button[data-host-action="END_GAME"]').click();
    await expect(page.getByText('This game has ended.')).toBeVisible({ timeout: SLOW });
    await expect(table.guests[0].getByText('This game has ended.')).toBeVisible({ timeout: SLOW });

    await page.getByRole('link', { name: 'See the final result' }).click();
    await page.waitForURL(`**/room/${table.code}/results`);
    await expect(page.getByText('Game ended')).toBeVisible({ timeout: SLOW });
    await table.close();
  });
});
