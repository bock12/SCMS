import { expect, test } from '@playwright/test';

test.describe('SCMS Ministries, Teams & Cells Browser Acceptance', () => {
  test('member sees assigned Cell & Home Fellowship and can submit/withdraw a ministry join application', async ({ page }) => {
    await page.goto('/#/auth');
    await expect(page.getByText('Quick 1-Click Demo Accounts')).toBeVisible();
    await page.getByRole('button', { name: /Grace Campbell/ }).click();
    await expect(page).toHaveURL(/\/portal(?:\/|$)/);

    await page.goto('/#/portal/ministries');

    // Member sees their assigned seeded cell card
    await expect(page.getByRole('heading', { name: 'My Cell & Home Fellowship' })).toBeVisible();
    await expect(page.getByText('Midtown Faith Cell')).toBeVisible();
    await expect(page.getByText('Midtown Community Room, 4th Ave')).toBeVisible();

    // Submit a ministry interest application
    const joinBtn = page.getByRole('button', { name: /Express Interest & (Join Team|Re-apply)/ }).first();
    await expect(joinBtn).toBeVisible();
    await joinBtn.click();

    await page.locator('#join-phone-input').fill('+1 555 204 8810');
    await page.getByRole('button', { name: 'Sunday 1st Service' }).click();
    await page.getByRole('button', { name: 'Submit Interest' }).click();

    await expect(page.getByText('Request Submitted!')).toBeVisible();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByRole('button', { name: 'Withdraw' }).first()).toBeVisible();

    // Withdraw and confirm withdrawal feedback
    await page.getByRole('button', { name: 'Withdraw' }).first().click();
    await expect(page.getByText(/Withdrew your pending request/i)).toBeVisible();
  });

  test('admin can create a Cell group, assign an available branch member, and persist across reload', async ({ page }) => {
    await page.goto('/#/auth');
    await expect(page.getByText('Quick 1-Click Demo Accounts')).toBeVisible();
    await page.getByRole('button', { name: /David Miller/ }).click();
    await expect(page).toHaveURL(/\/portal(?:\/|$)/);

    await page.goto('/#/portal/admin?tab=ministries');

    await expect(page.getByRole('button', { name: 'Cells & Home Groups' })).toBeVisible();
    await page.getByRole('button', { name: 'Cells & Home Groups' }).click();

    await expect(page.getByRole('heading', { name: 'Cells & Home Fellowship Groups' })).toBeVisible();
    await expect(page.getByText('Midtown Faith Cell')).toBeVisible();

    // Create a new Cell Group under Grace Cathedral (Branch 1)
    await page.getByRole('button', { name: 'Add Cell Group' }).click();
    await page.locator('#cell-form-name').fill('Upper East Fellowship Cell');
    await page.locator('#cell-form-day').fill('Tuesdays');
    await page.locator('#cell-form-time').fill('7:00 PM');
    await page.locator('#cell-form-location').fill('92nd Street Parish Room');
    await page.getByRole('button', { name: 'Create Cell Group' }).click();

    await expect(page.getByText(/Created cell group "Upper East Fellowship Cell"/i)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Upper East Fellowship Cell' })).toBeVisible();

    // Open Manage Roster on the newly created cell
    const newCellCard = page
      .locator('div.bg-white.rounded-2xl')
      .filter({ has: page.getByRole('heading', { name: 'Upper East Fellowship Cell' }) });
    await newCellCard.getByRole('button', { name: 'Manage Roster' }).click();

    await expect(page.getByRole('heading', { name: /Upper East Fellowship Cell — Roster/i })).toBeVisible();

    // Assign David Miller (admin/member in branch-1 not yet in any cell) as Assistant Leader
    const memberSelect = page.getByLabel('Select member to assign to cell');
    await memberSelect.selectOption('usr-admin-1');
    await page.getByLabel('Select cell member role').selectOption('assistant_leader');
    await page.getByRole('button', { name: 'Assign Member' }).click();

    await expect(page.getByText(/Added David Miller to Upper East Fellowship Cell/i)).toBeVisible();
    await page.getByRole('button', { name: 'Close cell roster' }).click();

    // Reload and navigate back to confirm persistence
    await page.reload();
    await expect(page.getByRole('button', { name: 'Cells & Home Groups' })).toBeVisible();
    await page.getByRole('button', { name: 'Cells & Home Groups' }).click();
    await expect(page.getByRole('heading', { name: 'Upper East Fellowship Cell' })).toBeVisible();
  });
});
