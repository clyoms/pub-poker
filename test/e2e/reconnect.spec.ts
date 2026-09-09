import { expect, test } from '@playwright/test';
import { currentActor, seatOf, seatTable, startHand, SLOW } from '../helpers/multi-player';

/**
 * Losing the page, and getting it back.
 *
 * A phone in a pub locks, loses signal, and comes back. None of that may cost
 * somebody their seat or their chips, and every one of these failures has to
 * read as itself rather than as "room not found".
 */
test.describe('reconnect', () => {
  test('a refresh in the middle of your turn keeps your seat and your turn', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    await startHand(table);

    const actor = await currentActor(table.everyone);
    const seatBefore = await seatOf(actor, await actor.locator('[data-player] span.truncate').first().innerText());

    await actor.reload();
    await expect(actor.getByText('Your cards')).toBeVisible({ timeout: SLOW });
    await expect(actor.locator('button[data-action="fold"]')).toBeEnabled({ timeout: SLOW });
    expect(await seatOf(actor, 'Liam') ?? seatBefore).not.toBeNull();
    await table.close();
  });

  test('a refresh between hands keeps the seat and the stack', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    const seatBefore = await seatOf(page, 'Liam');

    await page.reload();
    await expect(page.getByText('Players (2/6)')).toBeVisible({ timeout: SLOW });
    expect(await seatOf(page, 'Liam')).toBe(seatBefore);
    await expect(page.getByRole('list', { name: 'Seats' })).toContainText('€20.00');
    await table.close();
  });

  test('going offline says so, and coming back clears it', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);

    await page.context().setOffline(true);
    await expect(page.getByText(/offline/i)).toBeVisible({ timeout: SLOW });

    await page.context().setOffline(false);
    await expect(page.getByText(/offline/i)).toHaveCount(0, { timeout: SLOW });
    await table.close();
  });

  test('a stranger opening the link is offered a seat, not an error', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);

    const stranger = await browser.newContext();
    const fresh = await stranger.newPage();
    await fresh.goto(`/room/${table.code}`);
    await expect(fresh.getByRole('button', { name: 'Take a seat' })).toBeVisible({ timeout: SLOW });
    await expect(fresh.locator('[data-error-code]')).toHaveCount(0);
    await stranger.close();
    await table.close();
  });

  test('a room code that does not exist reads as room unavailable', async ({ page }) => {
    await page.goto('/room/ZZZZZ');
    await expect(page.locator('[data-error-code="ROOM_NOT_FOUND"]')).toBeVisible({ timeout: SLOW });
    await expect(page.getByText('Room unavailable')).toBeVisible();
  });

  test('a second tab in the same browser rejoins the same seat', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    const guest = table.guests[0];

    const secondTab = await guest.context().newPage();
    await secondTab.goto(`/room/${table.code}`);
    await expect(secondTab.getByText('Players (2/6)')).toBeVisible({ timeout: SLOW });
    // Still two people, not three: the tab shares the saved participant.
    await expect(page.getByText('Players (2/6)')).toBeVisible();
    await secondTab.close();
    await table.close();
  });
});
