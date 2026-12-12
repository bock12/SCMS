import { expect, test } from '@playwright/test';

test.describe('SCMS Attendance Tracking workflow browser acceptance', () => {
  test('administrator can create a session, record statuses, lock/correct with reason, reopen, and retain state after reload', async ({ page }) => {
    await page.goto('/#/auth');
    await expect(page.getByText('Quick 1-Click Demo Accounts')).toBeVisible();
    await page.getByRole('button', { name: /David Miller/ }).click();
    await expect(page).toHaveURL(/\/portal(?:\/|$)/);

    await page.goto('/#/portal/admin?tab=attendance');
    await expect(page.getByRole('heading', { name: 'Attendance Tracking' })).toBeVisible();
    await expect(page.getByText('Congregation & Event Attendance')).toBeVisible();

    // 1. Create a branch-scoped attendance session
    await page.getByRole('button', { name: /New Session/i }).click();
    const createDialog = page.getByRole('dialog', { name: 'New Attendance Session' });
    await expect(createDialog).toBeVisible();

    await createDialog.getByLabel('Branch').selectOption('branch-1');
    await createDialog.getByLabel('Session Title').fill('Sunday Sanctuary E2E Roll');
    await createDialog.getByLabel('Session Type').selectOption('service');
    await createDialog.getByLabel('Session Notes (Optional)').fill('Automated E2E verification roll');
    await createDialog.getByRole('button', { name: 'Create Session' }).click();

    await expect(createDialog).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Sunday Sanctuary E2E Roll' })).toBeVisible();

    // 2. Mark active branch members
    const graceRow = page.getByTestId('attendance-member-row-usr-member-1');
    await expect(graceRow).toBeVisible();
    await graceRow.getByRole('button', { name: 'Present', exact: true }).click();
    await expect(graceRow.getByText('Present', { exact: true }).first()).toBeVisible();

    const sarahRow = page.getByTestId('attendance-member-row-usr-pastor-1');
    await expect(sarahRow).toBeVisible();
    await sarahRow.getByRole('button', { name: 'Late', exact: true }).click();
    await expect(sarahRow.getByText('Late', { exact: true }).first()).toBeVisible();

    // 3. Close session, confirm quick buttons lock, apply audited correction with required reason
    await page.getByRole('button', { name: 'Close Session' }).click();
    await expect(page.getByText('Closed Session')).toBeVisible();
    await expect(graceRow.getByRole('button', { name: 'Present', exact: true })).toHaveCount(0);

    await sarahRow.getByRole('button', { name: 'Correct' }).click();
    const correctionDialog = page.getByRole('dialog', { name: 'Audited Attendance Correction' });
    await expect(correctionDialog).toBeVisible();
    await correctionDialog.getByLabel('Corrected Status').selectOption('excused');
    await correctionDialog
      .getByLabel('Reason for Correction (Required for Audit Trail)')
      .fill('Approved pastoral duty schedule conflict');
    await correctionDialog.getByRole('button', { name: 'Apply Correction' }).click();

    await expect(correctionDialog).toBeHidden();
    await expect(sarahRow.getByText('Correction note: Approved pastoral duty schedule conflict')).toBeVisible();
    await expect(page.getByText('Audited Correction', { exact: true }).first()).toBeVisible();

    // 4. Reopen session and verify persistence across full reload
    await page.getByRole('button', { name: 'Reopen Session' }).click();
    await expect(page.getByText('Open Session')).toBeVisible();

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Sunday Sanctuary E2E Roll' })).toBeVisible();
    const reloadedSarahRow = page.getByTestId('attendance-member-row-usr-pastor-1');
    await expect(reloadedSarahRow.getByText('Correction note: Approved pastoral duty schedule conflict')).toBeVisible();
  });
});
