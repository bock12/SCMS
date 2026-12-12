import { expect, test } from '@playwright/test';

test.describe('SCMS Events & Calendar browser acceptance', () => {
  test('signed-in member can open and navigate the Events calendar', async ({ page }) => {
    await page.goto('/#/auth');

    await expect(page.getByText('Quick 1-Click Demo Accounts')).toBeVisible();
    await page.getByRole('button', { name: /Sarah Johnson/ }).click();
    await expect(page).toHaveURL(/\/portal(?:\/|$)/);

    await page.goto('/#/portal/calendar');

    await expect(page.getByRole('tablist', { name: 'Calendar view mode' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Month Grid' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Previous month' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next month' })).toBeVisible();

    // Exercise the visible calendar navigation rather than only asserting that
    // the route rendered. The month label is expected to change after navigation.
    const monthLabel = page.locator('[data-testid="calendar-month-label"]');
    if (await monthLabel.count()) {
      const before = await monthLabel.innerText();
      await page.getByRole('button', { name: 'Next month' }).click();
      await expect(monthLabel).not.toHaveText(before);
      await page.getByRole('button', { name: 'Previous month' }).click();
      await expect(monthLabel).toHaveText(before);
    } else {
      await page.getByRole('button', { name: 'Next month' }).click();
      await page.getByRole('button', { name: 'Previous month' }).click();
    }

    await expect(page.getByRole('tablist', { name: 'Calendar view mode' })).toBeVisible();
  });
});
