import { expect, test } from '@playwright/test';

test.describe('SCMS Welfare Passbooks & Department Welfare Browser Acceptance', () => {
  test('member sees only their own digital welfare passbooks and can switch scope filters', async ({ page }) => {
    await page.goto('/#/auth');
    await expect(page.getByText('Quick 1-Click Demo Accounts')).toBeVisible();
    await page.getByRole('button', { name: /Grace Campbell/ }).click();
    await expect(page).toHaveURL(/\/portal(?:\/|$)/);

    await page.goto('/#/portal/passbook');

    await expect(page.getByRole('heading', { name: 'My Digital Welfare Passbooks' })).toBeVisible();
    await expect(page.getByRole('tablist', { name: 'Passbook scope filter' })).toBeVisible();

    const allTab = page.getByRole('tab', { name: /^All Passbooks \(\d+\)$/ });
    const generalTab = page.getByRole('tab', { name: /^Church, District & Branch \(\d+\)$/ });
    const ministryTab = page.getByRole('tab', { name: /^Ministries & Teams \(\d+\)$/ });

    await expect(allTab).toBeVisible();
    await expect(generalTab).toBeVisible();
    await expect(ministryTab).toBeVisible();

    // Ensure another member's private identity does not appear in Grace Campbell's passbook portal
    await expect(page.getByText('David Miller')).toHaveCount(0);

    await generalTab.click();
    await expect(generalTab).toHaveAttribute('aria-selected', 'true');

    await ministryTab.click();
    await expect(ministryTab).toHaveAttribute('aria-selected', 'true');

    await allTab.click();
    await expect(allTab).toHaveAttribute('aria-selected', 'true');

    const openPassbookBtn = page.getByRole('button', { name: 'Open Passbook' }).first();
    if (await openPassbookBtn.isVisible().catch(() => false)) {
      await openPassbookBtn.click();
      await expect(page.getByRole('button', { name: /CSV Statement/i }).first()).toBeVisible();
    }
  });

  test('leader can launch a ministry welfare drive, log a member contribution, and persist across reload', async ({ page }) => {
    await page.goto('/#/auth');
    await expect(page.getByText('Quick 1-Click Demo Accounts')).toBeVisible();
    await page.getByRole('button', { name: /David Miller/ }).click();
    await expect(page).toHaveURL(/\/portal(?:\/|$)/);

    await page.goto('/#/portal/leader?tab=welfare');

    await expect(page.getByRole('button', { name: /^Welfare Drives \(\d+\)$/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Monthly Dues' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Passbook Cards' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'All Ledgers' })).toBeVisible();

    // Launch a member welfare drive
    await page.getByRole('button', { name: 'Launch Member Drive' }).click();
    const launchDialog = page.locator('form').filter({ has: page.getByRole('button', { name: 'Launch Drive' }) });
    await expect(launchDialog).toBeVisible();

    const beneficiarySelect = launchDialog.locator('select').first();
    await expect(beneficiarySelect).toBeVisible();
    const beneficiaryOptions = beneficiarySelect.locator('option');
    const beneficiaryCount = await beneficiaryOptions.count();
    expect(beneficiaryCount).toBeGreaterThan(1);

    const beneficiaryValue = await beneficiaryOptions.nth(1).getAttribute('value');
    expect(beneficiaryValue).toBeTruthy();
    await beneficiarySelect.selectOption(beneficiaryValue!);

    const driveTitle = 'Playwright Community Support Drive';
    await launchDialog.getByPlaceholder(/Wedding Welfare Drive/i).fill(driveTitle);
    await launchDialog.locator('input[type="number"]').first().fill('150');
    await launchDialog.locator('input[type="date"]').fill('2026-12-30');
    await launchDialog.getByRole('button', { name: 'Launch Drive' }).click();

    await expect(page.getByRole('heading', { name: driveTitle, exact: true })).toBeVisible();

    // Log a contribution for a roster member
    await page.getByRole('button', { name: 'Log Payment' }).first().click();
    const contribDialog = page.locator('form').filter({ has: page.getByRole('button', { name: 'Save Contribution' }) });
    await expect(contribDialog).toBeVisible();

    const memberSelect = contribDialog.locator('select').first();
    const memberOptions = memberSelect.locator('option');
    expect(await memberOptions.count()).toBeGreaterThan(1);
    const memberValue = await memberOptions.nth(1).getAttribute('value');
    expect(memberValue).toBeTruthy();
    await memberSelect.selectOption(memberValue!);

    await contribDialog.locator('input[type="number"]').first().fill('150');
    await contribDialog.getByPlaceholder(/MM-881299/i).fill('PW-WEL-1001');
    await contribDialog.getByRole('button', { name: 'Save Contribution' }).click();

    await expect(contribDialog).toBeHidden();

    // Reload and confirm the drive persists
    await page.reload();
    await expect(page.getByRole('button', { name: /^Welfare Drives \(\d+\)$/ })).toBeVisible();
    await expect(page.getByText(driveTitle)).toBeVisible();
  });
});
