import { expect, test } from '@playwright/test';

async function seedMemberGivingWorkflow(page: any) {
  await page.goto('/');
  // The public website now links to the dedicated portal sign-in route.
  await page.goto('/#/auth');
  await expect(page.getByText('Quick 1-Click Demo Accounts')).toBeVisible();
  await page.getByRole('button', { name: /Grace Campbell/ }).click();
  await expect(page).toHaveURL(/\/portal(?:\/|$)/);

  const identities = await page.evaluate(() => {
    const databaseKey = 'faithconnect_db_v2';
    const sessionKey = 'faithconnect_auth_session_v2';
    const rawDatabase = localStorage.getItem(databaseKey);
    const rawSession = localStorage.getItem(sessionKey);
    if (!rawDatabase || !rawSession) {
      throw new Error('Mock database or auth session was not initialized.');
    }
    const database = JSON.parse(rawDatabase);
    const session = JSON.parse(rawSession);

    const member = (database.profiles || []).find((profile: any) =>
      profile.auth_user_id === session.user?.id || profile.id === session.user?.id
    );
    if (!member) throw new Error('Signed-in member profile was not found.');
    const branchId = member.branch_id || 'branch-1';
    member.branch_id = branchId;
    member.status = 'active';
    member.membership_status = 'active';
    member.record_status = 'active';
    member.portal_access_status = 'active';

    let financeOfficer = (database.profiles || []).find((profile: any) =>
      profile.email === 'finance@faithconnect.church' || profile.id === 'usr-finance-1'
    );
    if (!financeOfficer) {
      financeOfficer = {
        id: 'usr-finance-1',
        auth_user_id: 'usr-finance-1',
        first_name: 'Esther',
        last_name: 'Kamara',
        email: 'finance@faithconnect.church',
        primary_role: 'finance_officer'
      };
      database.profiles.push(financeOfficer);
    }
    financeOfficer.auth_user_id = financeOfficer.auth_user_id || 'usr-finance-1';
    financeOfficer.branch_id = branchId;
    financeOfficer.status = 'active';
    financeOfficer.membership_status = 'active';
    financeOfficer.record_status = 'active';
    financeOfficer.portal_access_status = 'active';

    database.church_branches = Array.isArray(database.church_branches) ? database.church_branches : [];
    const existingBranch = database.church_branches.find((b: any) => b.id === branchId);
    if (existingBranch) {
      existingBranch.status = 'active';
      existingBranch.name = existingBranch.name || 'Main Branch';
    } else {
      database.church_branches.push({
        id: branchId,
        district_id: null,
        name: 'Main Branch',
        status: 'active'
      });
    }

    database.roles = Array.isArray(database.roles) ? database.roles : [];
    database.permissions = Array.isArray(database.permissions) ? database.permissions : [];
    database.role_permissions = Array.isArray(database.role_permissions) ? database.role_permissions : [];
    database.profile_role_assignments = Array.isArray(database.profile_role_assignments)
      ? database.profile_role_assignments
      : [];

    let financeRole = database.roles.find((role: any) => role.name === 'finance_officer');
    if (!financeRole) {
      financeRole = { id: 'pw-giving-finance-role', name: 'finance_officer', is_active: true };
      database.roles.push(financeRole);
    }
    financeRole.is_active = true;

    for (const key of ['view_finances', 'manage_finances', 'approve_finances', 'post_journals']) {
      let permission = database.permissions.find((item: any) => item.key === key);
      if (!permission) {
        permission = { id: `pw-giving-${key}`, key, module: 'finance' };
        database.permissions.push(permission);
      }
      if (!database.role_permissions.some((link: any) =>
        link.role_id === financeRole.id && link.permission_id === permission.id
      )) {
        database.role_permissions.push({ role_id: financeRole.id, permission_id: permission.id });
      }
    }

    database.profile_role_assignments = database.profile_role_assignments.filter(
      (item: any) => item.id !== 'pw-giving-finance-assignment'
    );
    database.profile_role_assignments.push({
      id: 'pw-giving-finance-assignment',
      profile_id: financeOfficer.id,
      role_id: financeRole.id,
      scope_type: 'branch',
      branch_id: branchId,
      district_id: null,
      assigned_by_profile_id: financeOfficer.id,
      assigned_at: new Date(Date.now() - 1000).toISOString(),
      expires_at: null,
      is_active: true
    });
    localStorage.setItem(databaseKey, JSON.stringify(database));

    const currentYear = new Date().getFullYear();
    const financeState = {
      profiles: [],
      permissions: [],
      ministries: [],
      branches: [],
      districts: [],
      requisitions: [],
      requisitionItems: [],
      currencies: ['SLL'],
      baseCurrencyCode: 'SLL',
      financialAccounts: [
        {
          id: 'pw-giving-momo-account',
          branch_id: branchId,
          district_id: null,
          name: 'Orange Money Collection',
          account_type: 'mobile_money',
          currency_code: 'SLL',
          is_active: true,
          chart_account_id: 'pw-giving-momo-chart'
        },
        {
          id: 'pw-giving-bank-account',
          branch_id: branchId,
          district_id: null,
          name: 'SLCB Main Bank',
          account_type: 'bank',
          currency_code: 'SLL',
          is_active: true,
          chart_account_id: 'pw-giving-bank-chart'
        }
      ],
      chartAccounts: [
        { id: 'pw-giving-momo-chart', code: '1010', name: 'Mobile Money Clearing', account_type: 'asset', normal_balance: 'debit', is_active: true, is_control_account: false },
        { id: 'pw-giving-bank-chart', code: '1020', name: 'Main Bank Account', account_type: 'asset', normal_balance: 'debit', is_active: true, is_control_account: false },
        { id: 'pw-giving-income-chart', code: '4000', name: 'Offering & Tithe Income', account_type: 'income', normal_balance: 'credit', is_active: true, is_control_account: false }
      ],
      funds: [
        {
          id: 'pw-giving-offering-fund',
          name: 'General Offering',
          code: 'OFFER',
          description: 'Regular church worship offering',
          fund_type: 'unrestricted',
          branch_id: branchId,
          district_id: null,
          is_active: true,
          is_default: true
        }
      ],
      paymentChannels: [
        {
          id: 'pw-giving-momo-channel',
          branch_id: branchId,
          district_id: null,
          channel_type: 'mobile_money',
          provider_name: 'Orange Money SL',
          account_name: 'Grace Cathedral Treasury',
          account_number_or_code: '076555000',
          branch_or_swift_code: '*144#',
          instructions: 'Send offering and enter your SMS confirmation code.',
          financial_account_id: 'pw-giving-momo-account',
          default_fund_id: 'pw-giving-offering-fund',
          is_active: true,
          verification_mode: 'manual_proof',
          display_order: 1
        },
        {
          id: 'pw-giving-bank-channel',
          branch_id: branchId,
          district_id: null,
          channel_type: 'bank_transfer',
          provider_name: 'SLCB Treasury Bank',
          account_name: 'Grace Cathedral Main',
          account_number_or_code: '0011223344',
          branch_or_swift_code: 'SLCBSLFR',
          instructions: 'Include your full name and enter the transfer reference.',
          financial_account_id: 'pw-giving-bank-account',
          default_fund_id: 'pw-giving-offering-fund',
          is_active: true,
          verification_mode: 'manual_proof',
          display_order: 2
        }
      ],
      givingSubmissions: [],
      givingRecords: [],
      financialYears: [
        {
          id: 'pw-giving-year',
          year_number: currentYear,
          start_date: `${currentYear}-01-01`,
          end_date: `${currentYear}-12-31`,
          status: 'open'
        }
      ],
      periods: [
        {
          id: 'pw-giving-period',
          financial_year_id: 'pw-giving-year',
          name: String(currentYear),
          start_date: `${currentYear}-01-01`,
          end_date: `${currentYear}-12-31`,
          status: 'open',
          year_status: 'open'
        }
      ],
      approvalPolicies: [],
      approvalPolicyBands: [],
      approvalPolicySteps: [],
      events: [],
      budgets: [],
      budgetLines: [],
      documents: [],
      transfers: [],
      branchClearingAccounts: [],
      journals: [],
      journalLines: [],
      approvalRequests: [],
      approvalSteps: [],
      approvalDecisions: [],
      nextId: 1
    };
    localStorage.setItem('scms_mock_finance_v2', JSON.stringify(financeState));

    return {
      branchId,
      memberAuthUserId: member.auth_user_id,
      memberName: `${member.first_name} ${member.last_name}`.trim(),
      financeAuthUserId: financeOfficer.auth_user_id
    };
  });

  await page.reload();
  return identities;
}

async function switchAuthUser(page: any, authUserId: string) {
  await page.evaluate((id: string) => {
    const key = 'faithconnect_auth_session_v2';
    const session = JSON.parse(localStorage.getItem(key) || '{}');
    session.user = { ...(session.user || {}), id };
    localStorage.setItem(key, JSON.stringify(session));
  }, authUserId);
  await page.reload();
}

test.describe('SCMS member giving workflow', () => {
  test('member submission stays pending until verified into a draft journal, posted separately, and rejected submissions create no receipt', async ({ page }) => {
    const ids = await seedMemberGivingWorkflow(page);

    // 1. Member submits a contribution with a mobile-money reference.
    await page.goto('/#/portal/giving');
    await expect(page.getByRole('heading', { name: 'Giving, Tithes & Offerings' })).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: /General Offering/ })).toBeVisible();
    await page.getByRole('button', { name: /General Offering/ }).click();
    await page.getByRole('button', { name: 'SLL 250', exact: true }).click();
    await page.getByRole('button', { name: /Mobile Money/ }).click();
    await expect(page.getByText('Orange Money SL (SLL)')).toBeVisible();

    await page.getByPlaceholder('Enter sender mobile number').fill('077123456');
    await page.getByPlaceholder('Enter provider SMS reference').fill('MOMO-E2E-101');
    await page.getByRole('button', { name: /Submit Giving for Verification/ }).click();

    // 2. The submission appears as Pending Verification, not as an accounting receipt.
    await expect(page.getByRole('heading', { name: 'Giving Submission Received' })).toBeVisible();
    await expect(page.getByText('Your submission is recorded for finance-team verification. It is not an official receipt yet.')).toBeVisible();
    await expect(page.getByText('Pending verification').first()).toBeVisible();

    // Submit a second, bank-transfer contribution before changing identities.
    // This keeps both payment-method submissions in the same member session.
    await page.getByRole('button', { name: 'Make Another Contribution' }).click();
    await page.getByRole('button', { name: 'SLL 500', exact: true }).click();
    await page.getByRole('button', { name: /Bank Wire \/ ACH/ }).click();
    await expect(page.getByText('SLCB Treasury Bank', { exact: true })).toBeVisible();
    await expect(page.getByText('Currency:', { exact: true })).toBeVisible();
    await expect(page.getByText('SLL', { exact: true }).last()).toBeVisible();
    await page.getByPlaceholder('Enter bank transfer reference or slip ID').fill('WIRE-REJECT-202');
    await page.getByRole('button', { name: /Submit Giving for Verification/ }).click();
    await expect(page.getByRole('heading', { name: 'Giving Submission Received' })).toBeVisible();
    await expect(page.getByText('Pending verification', { exact: true }).first()).toBeVisible();

    const afterSubmitState = await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('scms_mock_finance_v2') || '{}');
      return {
        submissions: state.givingSubmissions || [],
        documents: state.documents || [],
        journals: state.journals || [],
        givingRecords: state.givingRecords || []
      };
    });
    expect(afterSubmitState.submissions).toHaveLength(2);
    expect(afterSubmitState.submissions.every((item: any) => item.status === 'pending_verification')).toBe(true);
    expect(afterSubmitState.submissions.find((item: any) => item.payment_reference === 'MOMO-E2E-101')?.financial_document_id).toBeNull();
    expect(afterSubmitState.submissions.find((item: any) => item.payment_reference === 'WIRE-REJECT-202')?.financial_document_id).toBeNull();
    expect(afterSubmitState.documents).toHaveLength(0);
    expect(afterSubmitState.journals).toHaveLength(0);
    expect(afterSubmitState.givingRecords).toHaveLength(0);

    // 3. Finance officer in the permitted scope reviews and verifies it.
    await switchAuthUser(page, ids.financeAuthUserId);
    await page.goto('/#/portal/finance?tab=giving');
    await expect(page.getByRole('heading', { name: 'Member Giving Verification' })).toBeVisible({ timeout: 15000 });

    const scopeSelect = page.getByLabel('Finance configuration scope');
    await expect(scopeSelect).toBeVisible();
    await expect(scopeSelect).not.toHaveValue('');
    if ((await scopeSelect.inputValue()) !== `branch:${ids.branchId}`) {
      await scopeSelect.selectOption(`branch:${ids.branchId}`);
    }

    const pendingArticle = page.locator('article').filter({ hasText: 'MOMO-E2E-101' }).first();
    await expect(pendingArticle).toBeVisible();
    await expect(pendingArticle).toContainText(ids.memberName);
    await pendingArticle.getByLabel('Deposit / Cash Account').selectOption('pw-giving-momo-account');
    await pendingArticle.getByLabel('Giving Income Account').selectOption('pw-giving-income-chart');
    await pendingArticle.getByLabel('Review note').fill('Confirmed Orange Money SMS settlement MOMO-E2E-101');
    await pendingArticle.getByRole('button', { name: 'Verify & Create Receipt' }).click();

    await expect(page.getByRole('status').filter({ hasText: /Giving verified and linked to receipt/ })).toBeVisible();

    // 4. Verification creates a canonical receipt and draft journal (not yet posted).
    const afterVerifyState = await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('scms_mock_finance_v2') || '{}');
      return {
        submissions: state.givingSubmissions || [],
        documents: state.documents || [],
        journals: state.journals || [],
        journalLines: state.journalLines || [],
        givingRecords: state.givingRecords || []
      };
    });
    expect(afterVerifyState.submissions.find((item: any) => item.payment_reference === 'MOMO-E2E-101')?.status).toBe('verified');
    expect(afterVerifyState.submissions.find((item: any) => item.payment_reference === 'WIRE-REJECT-202')?.status).toBe('pending_verification');
    expect(afterVerifyState.documents).toHaveLength(1);
    expect(afterVerifyState.documents[0].document_type).toBe('receipt');
    expect(afterVerifyState.documents[0].status).toBe('approved');
    expect(afterVerifyState.documents[0].external_reference).toBe('MOMO-E2E-101');
    expect(afterVerifyState.documents[0].amount).toBe(250);
    expect(afterVerifyState.submissions.find((item: any) => item.payment_reference === 'MOMO-E2E-101')?.financial_document_id).toBe(afterVerifyState.documents[0].id);
    expect(afterVerifyState.journals).toHaveLength(1);
    expect(afterVerifyState.journals[0].source_type).toBe('financial_document');
    expect(afterVerifyState.journals[0].source_id).toBe(afterVerifyState.documents[0].id);
    expect(afterVerifyState.journals[0].status).toBe('draft');
    expect(afterVerifyState.journals[0].posted_at ?? null).toBeNull();
    expect(afterVerifyState.journalLines).toHaveLength(2);
    expect(afterVerifyState.givingRecords).toHaveLength(1);
    expect(afterVerifyState.givingRecords[0].financial_document_id).toBe(afterVerifyState.documents[0].id);

    // 5. The journal remains unposted until the normal posting controls are used.
    await page.goto('/#/portal/finance?tab=ledger');
    const journalCard = page.locator('article').filter({ hasText: 'MOMO-E2E-101' }).first();
    await expect(journalCard).toBeVisible({ timeout: 15000 });
    await expect(journalCard.getByText('Approved — awaiting posting')).toBeVisible();
    const postButton = journalCard.getByRole('button', { name: 'Post journal', exact: true });
    await expect(postButton).toBeVisible();
    await postButton.click();

    await expect(page.getByRole('status').filter({ hasText: 'Journal posted successfully.' })).toBeVisible();
    await expect(journalCard.getByText('Posted', { exact: true })).toBeVisible();
    await expect(journalCard.getByRole('button', { name: 'Post journal', exact: true })).toHaveCount(0);

    const afterPostState = await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('scms_mock_finance_v2') || '{}');
      return state.journals || [];
    });
    expect(afterPostState).toHaveLength(1);
    expect(afterPostState[0].status).toBe('posted');
    expect(afterPostState[0].posted_at).toBeTruthy();

    // 6. The member sees the verified status in their own giving history.
    await switchAuthUser(page, ids.memberAuthUserId);
    await page.goto('/#/portal/giving');
    await expect(page.getByRole('heading', { name: 'Giving, Tithes & Offerings' })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Verified', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Pending verification', { exact: true }).first()).toBeVisible();

    // 7. A rejected bank-transfer submission creates no accounting receipt.
    await switchAuthUser(page, ids.financeAuthUserId);
    await page.goto('/#/portal/finance?tab=giving');
    await expect(page.getByRole('heading', { name: 'Member Giving Verification' })).toBeVisible({ timeout: 15000 });

    const rejectArticle = page.locator('article').filter({ hasText: 'WIRE-REJECT-202' }).first();
    await expect(rejectArticle).toBeVisible();
    await rejectArticle.getByLabel('Review note').fill('Bank wire slip WIRE-REJECT-202 was not found on bank statement');
    await rejectArticle.getByRole('button', { name: 'Reject', exact: true }).click();

    await expect(page.getByRole('status').filter({ hasText: 'Giving submission rejected. No accounting receipt was created.' })).toBeVisible();

    const afterRejectState = await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('scms_mock_finance_v2') || '{}');
      return {
        submissions: state.givingSubmissions || [],
        documents: state.documents || [],
        journals: state.journals || [],
        givingRecords: state.givingRecords || []
      };
    });
    expect(afterRejectState.submissions).toHaveLength(2);
    const rejectedSubmission = afterRejectState.submissions.find(
      (item: any) => item.payment_reference === 'WIRE-REJECT-202'
    );
    expect(rejectedSubmission).toBeTruthy();
    expect(rejectedSubmission.status).toBe('rejected');
    expect(rejectedSubmission.financial_document_id).toBeNull();
    expect(afterRejectState.documents).toHaveLength(1);
    expect(afterRejectState.journals).toHaveLength(1);
    expect(afterRejectState.givingRecords).toHaveLength(1);

    await switchAuthUser(page, ids.memberAuthUserId);
    await page.goto('/#/portal/giving');
    await expect(page.getByRole('heading', { name: 'Giving, Tithes & Offerings' })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Rejected', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Verified', { exact: true }).first()).toBeVisible();
  });
});
