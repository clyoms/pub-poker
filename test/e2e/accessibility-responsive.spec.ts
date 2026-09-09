import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { assertNoHorizontalOverflow, seatTable, startHand, SLOW } from '../helpers/multi-player';

/**
 * Accessibility and layout, in a real browser.
 *
 * The jsdom scan in the unit suite cannot measure contrast or layout, because
 * jsdom does not lay anything out. This one can, so it is the scan that counts
 * for the release gate.
 */
async function seriousViolations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    // The Next.js development overlay injects its own button into every page
    // and it is not part of a production build, so scanning it only reports
    // faults nobody can fix or ship.
    .exclude('nextjs-portal')
    .analyze();
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => `${violation.id}: ${violation.help} at ${violation.nodes.map((node) => node.target.join(' ')).join(' | ')}`);
}

test.describe('accessibility and responsive', () => {
  test('the home page passes a real scan and fits a 320px phone', async ({ page }) => {
    await page.goto('/');
    expect(await seriousViolations(page)).toEqual([]);
    await assertNoHorizontalOverflow(page, [320, 390, 768, 1440]);
  });

  test('the create flow passes a real scan', async ({ page }) => {
    await page.goto('/create');
    expect(await seriousViolations(page)).toEqual([]);
    await assertNoHorizontalOverflow(page, [320, 1440]);
  });

  test('the join page passes a real scan', async ({ page }) => {
    await page.goto('/join');
    expect(await seriousViolations(page)).toEqual([]);
    await assertNoHorizontalOverflow(page, [320, 1440]);
  });

  test('the lobby and the live table pass a real scan', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    expect(await seriousViolations(page)).toEqual([]);

    await startHand(table);
    expect(await seriousViolations(page)).toEqual([]);
    await assertNoHorizontalOverflow(page, [320, 390, 768, 1440]);
    await table.close();
  });

  test('everything still fits when the page is zoomed to 200%', async ({ page, browser }) => {
    const table = await seatTable(browser, page, ['Liam', 'Ciarán']);
    await startHand(table);

    // Zooming to 200% halves the usable CSS width. A 1280px laptop becomes
    // 640px, so this is the same test the browser's own zoom would run.
    await page.setViewportSize({ width: 640, height: 720 });
    await page.waitForTimeout(200);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(overflow).toBe(true);
    await expect(page.getByRole('region', { name: 'Your action' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Table' })).toBeVisible();
    await table.close();
  });

  test('a keyboard alone can create a room', async ({ page }) => {
    await page.goto('/create');
    await page.getByLabel('Your name').focus();
    await page.keyboard.type('Liam');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Step 2 of 3')).toBeVisible({ timeout: SLOW });

    // Focus has to be somewhere useful on the new step, not lost on the body.
    const parked = await page.evaluate(() => document.activeElement?.tagName.toLowerCase() ?? 'none');
    expect(parked).not.toBe('body');
  });

  test('reduced motion is respected', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const durations = await page.evaluate(() => [...document.querySelectorAll('*')]
      .map((node) => getComputedStyle(node).transitionDuration)
      .filter((duration) => duration && duration !== '0s'));
    // Every remaining transition has been cut to effectively nothing.
    for (const duration of durations) expect(Number.parseFloat(duration)).toBeLessThan(0.05);
  });
});
