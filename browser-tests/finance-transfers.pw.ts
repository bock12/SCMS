import { expect, test } from '@playwright/test';

async function seedCrossBranchTransfer(page: any) {
  await page.goto('/');
  // The public website now links to the dedicated portal sign-in route.
  await page.goto('/#/auth');
  await expect(page.getByText('Quick 1-Click Demo Accounts')).toBeVisible();
  await page.getByRole('button', { name: /Sarah Johnson/ }).click();
  await expect(page).toHaveURL(/\/portal(?:\/|$)/);

  const identities = await page.evaluate(() => {
    const databaseKey = 'faithconnect_db_v2';
    const sessionKey = 'faithconnect_auth_session_v2';
    const database = JSON.parse(localStorage.getItem(databaseKey) || '{}');
    const session = JSON.parse(localStorage.getItem(sessionKey) || '{}');
    const profiles = database.profiles || [];
    const submitter = profiles.find((profile: any) =>
      profile.auth_user_id === session.user?.id || profile.id === session.user?.id
    );
    if (!submitter?.branch_id) throw new Error('The signed-in transfer creator has no branch assignment.');

    const candidates = profiles.filter((profile: any) =>
      profile.id !== submitter.id && profile.auth_user_id &&
      !['suspended', 'archived'].includes(profile.status)
    );
    if (candidates.length < 2) throw new Error('Two additional active demo profiles are required for branch approvals.');

    const sourceApprover = candidates[0];
    const destinationApprover = candidates[1];
    const sourceBranchId = submitter.branch_id;
    const destinationBranchId = 'pw-transfer-destination-branch';

    database.church_branches = Array.isArray(database.church_branches) ? database.church_branches : [];
    const sourceBranch = database.church_branches.find((branch: any) => branch.id === sourceBranchId);
    const sourceDistrictId = sourceBranch?.district_id ?? null;
    const existingDestination = database.church_branches.find((branch: any) => branch.id === destinationBranchId);
    const destinationBranch = {
      ...(existingDestination || {}),
      id: destinationBranchId,
      name: 'Browser Transfer Receiving Branch',
      status: 'active',
      district_id: null
    };
    if (existingDestination) Object.assign(existingDestination, destinationBranch);
    else database.church_branches.push(destinationBranch);

    destinationApprover.branch_id = destinationBranchId;
    const roleIds = { manager: 'pw-transfer-manager-role', approver: 'pw-transfer-approver-role' };
    database.roles = Array.isArray(database.roles) ? database.roles : [];
    database.permissions = Array.isArray(database.permissions) ? database.permissions : [];
    database.role_permissions = Array.isArray(database.role_permissions) ? database.role_permissions : [];
    database.profile_role_assignments = Array.isArray(database.profile_role_assignments)
      ? database.profile_role_assignments : [];

    const ensureRole = (id: string, name: string) => {
      let role = database.roles.find((item: any) => item.id === id);
      if (!role) {
        role = { id, name, is_active: true };
        database.roles.push(role);
      }
      role.is_active = true;
      return role;
    };
    const managerRole = ensureRole(roleIds.manager, 'pw_transfer_manager');
    const approverRole = ensureRole(roleIds.approver, 'pw_transfer_approver');
    const ensurePermission = (key: string) => {
      let permission = database.permissions.find((item: any) => item.key === key);
      if (!permission) {
        permission = { id: `pw-transfer-${key}`, key, module: 'finance' };
        database.permissions.push(permission);
      }
      return permission;
    };
    const linkPermissions = (roleId: string, keys: string[]) => {
      for (const key of keys) {
        const permission = ensurePermission(key);
        if (!database.role_permissions.some((link: any) =>
          link.role_id === roleId && link.permission_id === permission.id
        )) database.role_permissions.push({ role_id: roleId, permission_id: permission.id });
      }
    };
    linkPermissions(managerRole.id, ['view_finances', 'manage_finances', 'post_journals']);
    linkPermissions(approverRole.id, ['view_finances', 'approve_finances']);

    database.profile_role_assignments = database.profile_role_assignments.filter((item: any) =>
      !['pw-transfer-submitter-a', 'pw-transfer-submitter-b', 'pw-transfer-source-approver', 'pw-transfer-destination-approver'].includes(item.id)
    );
    const assign = (id: string, profileId: string, roleId: string, branchId: string) => {
      database.profile_role_assignments.push({
        id, profile_id: profileId, role_id: roleId, scope_type: 'branch',
        branch_id: branchId, district_id: null, assigned_by_profile_id: submitter.id,
        assigned_at: new Date(Date.now() - 1000).toISOString(), expires_at: null, is_active: true
      });
    };
    assign('pw-transfer-submitter-a', submitter.id, managerRole.id, sourceBranchId);
    assign('pw-transfer-submitter-b', submitter.id, managerRole.id, destinationBranchId);
    assign('pw-transfer-source-approver', sourceApprover.id, approverRole.id, sourceBranchId);
    assign('pw-transfer-destination-approver', destinationApprover.id, approverRole.id, destinationBranchId);
    localStorage.setItem(databaseKey, JSON.stringify(database));

    const financeProfiles = profiles.map((profile: any) => ({
      id: profile.id,
      auth_user_id: profile.auth_user_id || null,
      status: profile.status || 'active',
      branch_id: profile.branch_id || null,
      first_name: profile.first_name,
      last_name: profile.last_name
    }));
    const financeState = {
      profiles: financeProfiles,
      permissions: [
        ...['view_finances', 'manage_finances', 'post_journals'].flatMap(permission => [
          { profile_id: submitter.id, permission, branch_id: sourceBranchId },
          { profile_id: submitter.id, permission, branch_id: destinationBranchId }
        ]),
        { profile_id: sourceApprover.id, permission: 'view_finances', branch_id: sourceBranchId },
        { profile_id: sourceApprover.id, permission: 'approve_finances', branch_id: sourceBranchId },
        { profile_id: destinationApprover.id, permission: 'view_finances', branch_id: destinationBranchId },
        { profile_id: destinationApprover.id, permission: 'approve_finances', branch_id: destinationBranchId }
      ],
      branches: [
        { id: sourceBranchId, name: 'Browser Transfer Sending Branch', district_id: null, status: 'active' },
        { id: destinationBranchId, name: 'Browser Transfer Receiving Branch', district_id: null, status: 'active' }
      ],
      districts: [], ministries: [], requisitions: [], requisitionItems: [],
      currencies: ['SLL'], baseCurrencyCode: 'SLL',
      financialAccounts: [
        { id: 'pw-transfer-source-account', branch_id: sourceBranchId, district_id: sourceDistrictId, name: 'Sending Branch Cash', account_type: 'cash', currency_code: 'SLL', is_active: true, chart_account_id: 'pw-transfer-source-cash-chart' },
        { id: 'pw-transfer-destination-account', branch_id: destinationBranchId, district_id: null, name: 'Receiving Branch Bank', account_type: 'bank', currency_code: 'SLL', is_active: true, chart_account_id: 'pw-transfer-destination-bank-chart' }
      ],
      chartAccounts: [
        { id: 'pw-transfer-source-cash-chart', code: '1100', name: 'Sending Cash', account_type: 'asset', is_active: true, is_control_account: false },
        { id: 'pw-transfer-destination-bank-chart', code: '1110', name: 'Receiving Bank', account_type: 'asset', is_active: true, is_control_account: false },
        { id: 'pw-transfer-due-from-a', code: '1200', name: 'Due from Receiving Branch', account_type: 'asset', is_active: true, is_control_account: false },
        { id: 'pw-transfer-due-to-a', code: '2200', name: 'Due to Receiving Branch', account_type: 'liability', is_active: true, is_control_account: false },
        { id: 'pw-transfer-due-from-b', code: '1210', name: 'Due from Sending Branch', account_type: 'asset', is_active: true, is_control_account: false },
        { id: 'pw-transfer-due-to-b', code: '2210', name: 'Due to Sending Branch', account_type: 'liability', is_active: true, is_control_account: false }
      ],
      funds: [],
      financialYears: [{ id: 'pw-transfer-year', year_number: 2026, start_date: '2026-01-01', end_date: '2026-12-31', status: 'open' }],
      periods: [{ id: 'pw-transfer-period', financial_year_id: 'pw-transfer-year', name: '2026', start_date: '2026-01-01', end_date: '2026-12-31', status: 'open', year_status: 'open' }],
      approvalPolicies: [
        { id: 'pw-transfer-policy-a', name: 'Sending Branch Transfer Approval', transaction_type: 'financial_transfer', branch_id: sourceBranchId, district_id: sourceDistrictId, version: 1, effective_from: '2026-01-01', is_active: true },
        { id: 'pw-transfer-policy-b', name: 'Receiving Branch Transfer Approval', transaction_type: 'financial_transfer', branch_id: destinationBranchId, district_id: null, version: 1, effective_from: '2026-01-01', is_active: true }
      ],
      approvalPolicyBands: [
        { id: 'pw-transfer-band-a', policy_id: 'pw-transfer-policy-a', min_amount_base: 0, max_amount_base: null },
        { id: 'pw-transfer-band-b', policy_id: 'pw-transfer-policy-b', min_amount_base: 0, max_amount_base: null }
      ],
      approvalPolicySteps: [
        { id: 'pw-transfer-step-a', band_id: 'pw-transfer-band-a', step_number: 1, required_permission_key: 'approve_finances', required_approvals: 1, prohibit_submitter_approval: true },
        { id: 'pw-transfer-step-b', band_id: 'pw-transfer-band-b', step_number: 1, required_permission_key: 'approve_finances', required_approvals: 1, prohibit_submitter_approval: true }
      ],
      branchClearingAccounts: [
        { branch_id: sourceBranchId, due_from_chart_account_id: 'pw-transfer-due-from-a', due_to_chart_account_id: 'pw-transfer-due-to-a', is_active: true },
        { branch_id: destinationBranchId, due_from_chart_account_id: 'pw-transfer-due-from-b', due_to_chart_account_id: 'pw-transfer-due-to-b', is_active: true }
      ],
      events: [], budgets: [], budgetLines: [], documents: [], transfers: [],
      journals: [], journalLines: [], approvalRequests: [], approvalSteps: [], approvalDecisions: [], nextId: 1
    };
    localStorage.setItem('scms_mock_finance_v2', JSON.stringify(financeState));
    return {
      sourceBranchId, destinationBranchId,
      submitter: { profileId: submitter.id, authUserId: submitter.auth_user_id },
      sourceApprover: { profileId: sourceApprover.id, authUserId: sourceApprover.auth_user_id },
      destinationApprover: { profileId: destinationApprover.id, authUserId: destinationApprover.auth_user_id }
    };
  });

  await page.reload();
  return identities;
}

async function switchUserAndOpenTransfers(page: any, authUserId: string, branchId: string) {
  await page.evaluate((id: string) => {
    const key = 'faithconnect_auth_session_v2';
    const session = JSON.parse(localStorage.getItem(key) || '{}');
    session.user = { ...(session.user || {}), id };
    localStorage.setItem(key, JSON.stringify(session));
  }, authUserId);
  await page.reload();
  await page.goto('/#/portal/finance?tab=transfers');
  const scope = page.getByLabel('Finance configuration scope');
  await expect(scope).toBeVisible();
  await expect(scope).not.toHaveValue('');
  if ((await scope.inputValue()) !== `branch:${branchId}`) {
    await scope.selectOption(`branch:${branchId}`);
  }
  await expect(scope).toHaveValue(`branch:${branchId}`);
  await expect(page.getByText('Internal financial transfers')).toBeVisible();
}

test('cross-branch transfer requires both branch approvals and posts both journals atomically', async ({ page }) => {
  const ids = await seedCrossBranchTransfer(page);
  await page.goto('/#/portal/finance?tab=transfers');
  await expect(page.getByText('Internal financial transfers')).toBeVisible();

  const initialScope = page.getByLabel('Finance configuration scope');
  await expect(initialScope).not.toHaveValue('');
  if ((await initialScope.inputValue()) !== `branch:${ids.sourceBranchId}`) {
    await initialScope.selectOption(`branch:${ids.sourceBranchId}`);
  }
  await page.getByLabel('Receiving branch').selectOption(ids.destinationBranchId);
  await page.getByLabel('Source account').selectOption('pw-transfer-source-account');
  await page.getByLabel('Destination account').selectOption('pw-transfer-destination-account');
  await page.getByLabel(/Amount/).fill('275');
  await page.getByPlaceholder('Reason for the internal transfer').fill('Browser cross-branch transfer acceptance');
  await page.getByRole('button', { name: 'Submit transfer', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Transfer submitted.' })).toBeVisible();

  const submitted = await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('scms_mock_finance_v2') || '{}');
    return {
      transfer: state.transfers?.[0],
      journals: state.journals || [],
      journalLines: state.journalLines || [],
      requests: state.approvalRequests || []
    };
  });
  expect(submitted.transfer.status).toBe('pending_approval');
  expect(submitted.transfer.destination_journal_entry_id).toBeTruthy();
  expect(submitted.journals).toHaveLength(2);
  expect(submitted.journals.every((journal: any) => journal.status === 'draft')).toBe(true);
  expect(submitted.requests).toHaveLength(2);
  expect(submitted.requests.every((request: any) => request.status === 'pending')).toBe(true);
  expect(submitted.journalLines).toHaveLength(4);

  // The sending branch must approve its own side first; this cannot release the transfer.
  await switchUserAndOpenTransfers(page, ids.sourceApprover.authUserId, ids.sourceBranchId);
  const sendingCard = page.locator('article').filter({ hasText: 'Browser cross-branch transfer acceptance' }).first();
  await expect(sendingCard.getByRole('button', { name: 'Approve sending branch', exact: true })).toBeVisible();
  await sendingCard.getByRole('button', { name: 'Approve sending branch', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Branch transfer approval recorded.' })).toBeVisible();
  const afterSendingApproval = await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('scms_mock_finance_v2') || '{}');
    return { transfer: state.transfers[0], journals: state.journals };
  });
  expect(afterSendingApproval.transfer.status).toBe('pending_approval');
  expect(afterSendingApproval.journals.every((journal: any) => journal.status === 'draft')).toBe(true);

  // The receiving branch approver sees only their branch's approval action.
  await switchUserAndOpenTransfers(page, ids.destinationApprover.authUserId, ids.destinationBranchId);
  const receivingCard = page.locator('article').filter({ hasText: 'Browser cross-branch transfer acceptance' }).first();
  await expect(receivingCard.getByRole('button', { name: 'Approve receiving branch', exact: true })).toBeVisible();
  await receivingCard.getByRole('button', { name: 'Approve receiving branch', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Branch transfer approval recorded.' })).toBeVisible();
  const afterBothApprovals = await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('scms_mock_finance_v2') || '{}');
    return { transfer: state.transfers[0], journals: state.journals };
  });
  expect(afterBothApprovals.transfer.status).toBe('approved');
  expect(afterBothApprovals.journals.every((journal: any) => journal.status === 'draft' && journal.approved_at)).toBe(true);

  // Posting is deliberately separate from approval and changes both journals together.
  await switchUserAndOpenTransfers(page, ids.submitter.authUserId, ids.sourceBranchId);
  const approvedCard = page.locator('article').filter({ hasText: 'Browser cross-branch transfer acceptance' }).first();
  await expect(approvedCard.getByRole('button', { name: 'Post transfer atomically', exact: true })).toBeVisible();
  await approvedCard.getByRole('button', { name: 'Post transfer atomically', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Transfer posted. All branch journals were posted together.' })).toBeVisible();

  const posted = await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('scms_mock_finance_v2') || '{}');
    const transfer = state.transfers[0];
    const journals = state.journals.filter((journal: any) => journal.source_id === transfer.id);
    const lines = state.journalLines.filter((line: any) => journals.some((journal: any) => journal.id === line.journal_entry_id));
    return { transfer, journals, lines };
  });
  expect(posted.transfer.status).toBe('posted');
  expect(posted.journals).toHaveLength(2);
  expect(posted.journals.every((journal: any) => journal.status === 'posted')).toBe(true);
  expect(posted.journals.map((journal: any) => journal.branch_id).sort()).toEqual([ids.sourceBranchId, ids.destinationBranchId].sort());
  expect(posted.lines).toHaveLength(4);
  for (const journal of posted.journals) {
    const lines = posted.lines.filter((line: any) => line.journal_entry_id === journal.id);
    expect(lines.reduce((sum: number, line: any) => sum + Number(line.debit_amount || 0), 0)).toBe(275);
    expect(lines.reduce((sum: number, line: any) => sum + Number(line.credit_amount || 0), 0)).toBe(275);
  }
});
