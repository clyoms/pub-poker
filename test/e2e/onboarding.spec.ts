import { expect, test } from '@playwright/test';
import { createRoom } from './helpers';

/**
 * One real create-and-join journey against the live project.
 *
 * The unit tests mock the repository, so they prove the screens behave. Only
 * this proves the three steps, the atomic create and the atomic join actually
 * work together in a browser. The room code is read off the page rather than
 * guessed, because the client generates it.
 */

test.describe('onboarding', () => {
  test('the home page says what the app is and what it is not', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Pub Poker');
    await expect(page.getByText('Virtual chips only. No account, no sign-up, and no real money.')).toBeVisible();

    await page.getByRole('button', { name: 'How this game works' }).click();
    await expect(page.getByText('Everyone at the table is trusted. There is no anti-cheat and none is claimed.')).toBeVisible();
  });

  test('creates a room, then joins it from the shared link as a second player', async ({ page, browser }) => {
    const code = await createRoom(page, 'Liam');
    await expect(page.getByText(code).first()).toBeVisible();

    // A second browser context, so the guest gets its own localStorage and is
    // genuinely a second identity rather than the host in another tab.
    const guestContext = await browser.newContext();
    const guest = await guestContext.newPage();
    await guest.goto(`/join?code=${code}`);
    await expect(guest.getByLabel('Room code')).toHaveValue(code);
    await guest.getByLabel('Your name').fill('Ciarán');
    await guest.getByRole('button', { name: 'Join Room' }).click();

    await guest.waitForURL(`**/room/${code}`);
    await expect(guest.getByText('Ciarán').first()).toBeVisible();
    await expect(page.getByText('Ciarán').first()).toBeVisible({ timeout: 15_000 });
    await guestContext.close();
  });

  test('names the field and the rule instead of failing silently', async ({ page }) => {
    await page.goto('/create');
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByText('Enter the name the table will see.')).toBeVisible();

    await page.getByLabel('Your name').fill('Liam');
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.getByLabel('Buy-in (€)').fill('0.50');
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByText('Buy-in must be between €1.00 and €10,000.00')).toBeVisible();
    await expect(page.getByText('Step 2 of 3')).toBeVisible();
  });

  test('accepts a buy-in no chip set can build exactly', async ({ page }) => {
    // The chip suggestion cannot build 1.23 exactly. The old screen disabled
    // Create Room whenever that happened; the stack is the buy-in regardless.
    const code = await createRoom(page, 'Liam', '1.23');
    expect(code).toMatch(/^[A-Z0-9]{5}$/);
    await expect(page.getByText(code).first()).toBeVisible();
  });
});
