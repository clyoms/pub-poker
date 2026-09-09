import { expect, test } from '@playwright/test';
import { createRoom, joinAs, seatOf } from './helpers';

/**
 * The lobby, with real people arriving over realtime.
 *
 * The unit tests render one state object and check the copy. Only this proves
 * that two browsers arriving at once take different seats, that a host control
 * reaches the other player's screen, and that the start blockers on screen
 * match what the engine will actually refuse.
 */

test.describe('lobby', () => {
  test('shows six seats and the exact reason the game is not starting', async ({ page }) => {
    await createRoom(page, 'Liam');

    await expect(page.getByRole('list', { name: 'Seats' }).locator('li')).toHaveCount(6);
    await expect(page.getByText('Players (1/6)')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start the game' })).toBeDisabled();
    await expect(page.getByRole('region', { name: 'Why the game has not started' }))
      .toContainText('Two players must be ready and funded. 1 of 1 can play.');
  });

  test('the shared link opens a prefilled join and seats the guest next door', async ({ page, browser }) => {
    const code = await createRoom(page, 'Liam');
    await expect(page.getByRole('button', { name: 'Copy the join link' })).toBeVisible();

    const guest = await joinAs(browser, code, 'Ciarán');
    await guest.waitForURL(`**/room/${code}`);

    await expect(page.getByText('Players (2/6)')).toBeVisible({ timeout: 15_000 });
    expect(await seatOf(page, 'Liam')).toBe('0');
    expect(await seatOf(page, 'Ciarán')).toBe('1');
    await expect(page.getByRole('button', { name: 'Start the game' })).toBeEnabled();
    await guest.context().close();
  });

  test('two guests arriving together never share a seat', async ({ page, browser }) => {
    const code = await createRoom(page, 'Liam');
    const [first, second] = await Promise.all([
      joinAs(browser, code, 'Ciarán'),
      joinAs(browser, code, 'Aoife'),
    ]);
    await Promise.all([
      first.waitForURL(`**/room/${code}`),
      second.waitForURL(`**/room/${code}`),
    ]);

    await expect(page.getByText('Players (3/6)')).toBeVisible({ timeout: 15_000 });
    const seats = await Promise.all([seatOf(page, 'Liam'), seatOf(page, 'Ciarán'), seatOf(page, 'Aoife')]);
    expect(new Set(seats).size).toBe(3);
    await Promise.all([first.context().close(), second.context().close()]);
  });

  test('a player who stands down blocks the start, and the reason says so', async ({ page, browser }) => {
    const code = await createRoom(page, 'Liam');
    const guest = await joinAs(browser, code, 'Ciarán');
    await guest.waitForURL(`**/room/${code}`);
    await expect(page.getByText('Players (2/6)')).toBeVisible({ timeout: 15_000 });

    await guest.getByRole('button', { name: 'Sit this one out' }).click();
    await expect(page.getByRole('region', { name: 'Why the game has not started' }))
      .toContainText('1 has not said they are ready.', { timeout: 15_000 });
    await expect(page.getByRole('button', { name: 'Start the game' })).toBeDisabled();

    await guest.getByRole('button', { name: 'I am ready' }).click();
    await expect(page.getByRole('button', { name: 'Start the game' })).toBeEnabled({ timeout: 15_000 });
    await guest.context().close();
  });

  test('the host moves a player, removes another, and shuts the door', async ({ page, browser }) => {
    const code = await createRoom(page, 'Liam');
    const guest = await joinAs(browser, code, 'Ciarán');
    await guest.waitForURL(`**/room/${code}`);
    await expect(page.getByText('Players (2/6)')).toBeVisible({ timeout: 15_000 });

    const guestRow = page.getByRole('list', { name: 'Seats' }).locator('li').filter({ hasText: 'Ciarán' }).first();
    // The map counts seats from one for people and from zero in the data, so
    // the option labelled 5 is seat index 4.
    await guestRow.getByLabel('Move to').selectOption({ label: '5' });
    await expect.poll(() => seatOf(page, 'Ciarán'), { timeout: 15_000 }).toBe('4');

    await page.getByRole('button', { name: 'Close registration' }).click();
    await expect(page.getByText('registration closed')).toBeVisible({ timeout: 15_000 });

    // A third player is now turned away with the registration copy, not with a
    // missing-room message.
    const latecomer = await browser.newContext();
    const shut = await latecomer.newPage();
    await shut.goto(`/join?code=${code}`);
    await shut.getByLabel('Your name').fill('Aoife');
    await shut.getByRole('button', { name: 'Join Room' }).click();
    await expect(shut.locator('[data-error-code="REGISTRATION_CLOSED"]')).toBeVisible();
    await latecomer.close();

    await page.getByRole('list', { name: 'Seats' }).locator('li').filter({ hasText: 'Ciarán' }).first()
      .getByRole('button', { name: 'Remove Ciarán' }).click();
    await expect(page.getByText('Players (1/6)')).toBeVisible({ timeout: 15_000 });
    await guest.context().close();
  });

  test('somebody arriving mid-hand is labelled for the next hand', async ({ page, browser }) => {
    const code = await createRoom(page, 'Liam');
    const guest = await joinAs(browser, code, 'Ciarán');
    await guest.waitForURL(`**/room/${code}`);
    await expect(page.getByRole('button', { name: 'Start the game' })).toBeEnabled({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Start the game' }).click();
    await expect(page.getByText('Your cards')).toBeVisible({ timeout: 15_000 });

    const latecomer = await joinAs(browser, code, 'Aoife');
    await latecomer.waitForURL(`**/room/${code}`);
    // Told to the latecomer on their own screen, and shown to the table beside
    // their seat, so nobody wonders why a seated player is not acting.
    await expect(latecomer.getByText('You will be dealt in on the next hand.')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('li').filter({ hasText: 'Aoife' }).first()).toContainText('Next hand', { timeout: 15_000 });
    await Promise.all([guest.context().close(), latecomer.context().close()]);
  });
});
