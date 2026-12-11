import { expect, test } from '@playwright/test';

const eventFinanceId = '8f000000-0000-4000-8000-000000000003';

async function signInAndSeed(page: any) {
  await page.goto('/');
  // The public website now links to the dedicated portal sign-in route.
  await page.goto('/#/auth');
  await expect(page.getByText('Quick 1-Click Demo Accounts')).toBeVisible();
  await page.getByRole('button', { name: /Sarah Johnson/ }).click();
  await expect(page).toHaveURL(/\/portal(?:\/|$)/);

  const identities = await page.evaluate(({ eventFinanceId }: any) => {
    const databaseKey = 'faithconnect_db_v2';
    const sessionKey = 'faithconnect_auth_session_v2';
    const raw = localStorage.getItem(databaseKey);
    const sessionRaw = localStorage.getItem(sessionKey);
    if (!raw || !sessionRaw) throw new Error('Mock database/session was not initialized.');
    const database = JSON.parse(raw);
    const session = JSON.parse(sessionRaw);
    const actor = (database.profiles || []).find((profile: any) =>
      profile.auth_user_id === session.user?.id || profile.id === session.user?.id
    );
    if (!actor?.branch_id) throw new Error('Signed-in Finance Officer has no branch assignment.');
    actor.assigned_department = 'Media & IT Ministry';
    actor.membership_status = 'active';
    actor.record_status = 'active';

    database.roles = Array.isArray(database.roles) ? database.roles : [];
    database.permissions = Array.isArray(database.permissions) ? database.permissions : [];
    database.role_permissions = Array.isArray(database.role_permissions) ? database.role_permissions : [];
    database.profile_role_assignments = Array.isArray(database.profile_role_assignments)
      ? database.profile_role_assignments : [];

    let financeRole = database.roles.find((role: any) => role.name === 'finance_officer');
    if (!financeRole) {
      financeRole = { id: 'pw-source-finance-role', name: 'finance_officer', is_active: true };
      database.roles.push(financeRole);
    }
    financeRole.is_active = true;

    const permissionKeys = [
      'view_finances', 'manage_finances', 'approve_finances', 'post_journals',
      'manage_events', 'submit_event_budgets', 'submit_requisitions', 'approve_requisitions'
    ];
    const permissionByKey = new Map<string, any>();
    for (const key of permissionKeys) {
      let permission = database.permissions.find((item: any) => item.key === key);
      if (!permission) {
        permission = { id: `pw-source-${key}`, key };
        database.permissions.push(permission);
      }
      permissionByKey.set(key, permission);
      if (!database.role_permissions.some((link: any) =>
        link.role_id === financeRole.id && link.permission_id === permission.id
      )) database.role_permissions.push({ role_id: financeRole.id, permission_id: permission.id });
    }

    const candidates = (database.profiles || []).filter((profile: any) =>
      profile.id !== actor.id && profile.auth_user_id && profile.branch_id === actor.branch_id &&
      !['suspended', 'archived'].includes(profile.status)
    );
    if (candidates.length < 2) throw new Error('Two active branch approvers are required.');

    const addAssignment = (profileId: string, id: string) => {
      database.profile_role_assignments = database.profile_role_assignments.filter((item: any) => item.id !== id);
      database.profile_role_assignments.push({
        id, profile_id: profileId, role_id: financeRole.id,
        scope_type: 'branch', branch_id: actor.branch_id, district_id: null,
        assigned_by_profile_id: actor.id,
        assigned_at: new Date(Date.now() - 1000).toISOString(),
        expires_at: null, is_active: true
      });
    };
    addAssignment(actor.id, 'pw-source-submit-assignment');
    for (const [index, profile] of candidates.slice(0, 2).entries()) {
      addAssignment(profile.id, `pw-source-approver-${index + 1}`);
    }

    database.events = Array.isArray(database.events) ? database.events : [];
    database.events = database.events.filter((event: any) => event.id !== 'pw-source-event');
    database.events.push({
      id: 'pw-source-event',
      finance_event_id: eventFinanceId,
      branch_id: actor.branch_id,
      title: 'Browser Source Payment Event',
      start_time: '2026-11-29T10:00:00.000Z',
      end_time: '2026-11-29T12:00:00.000Z',
      status: 'upcoming',
      created_by_profile_id: actor.id
    });
    localStorage.setItem(databaseKey, JSON.stringify(database));

    const financeState = {
      profiles: [], permissions: [], ministries: [], branches: [], districts: [],
      requisitions: [],
      requisitionItems: [],
      currencies: ['SLL'],
      baseCurrencyCode: 'SLL',
      financialAccounts: [{
        id: 'pw-source-cash-account',
        branch_id: actor.branch_id,
        district_id: (database.church_branches || []).find((branch: any) => branch.id === actor.branch_id)?.district_id ?? null,
        name: 'Browser Source Cash',
        account_type: 'cash',
        currency_code: 'SLL',
        is_active: true,
        chart_account_id: 'pw-source-cash-chart'
      }],
      chartAccounts: [
        { id: 'pw-source-cash-chart', code: '1000', name: 'Cash', account_type: 'asset', normal_balance: 'debit', is_active: true, is_control_account: false },
        { id: 'pw-source-income-chart', code: '4000', name: 'Offering Income', account_type: 'income', normal_balance: 'credit', is_active: true, is_control_account: false },
        { id: 'pw-source-expense-chart', code: '5000', name: 'Ministry and Event Expenses', account_type: 'expense', normal_balance: 'debit', is_active: true, is_control_account: false }
      ],
      funds: [],
      financialYears: [{ id: 'pw-source-year', year_number: 2026, start_date: '2026-01-01', end_date: '2026-12-31', status: 'open' }],
      periods: [{ id: 'pw-source-period', financial_year_id: 'pw-source-year', name: '2026', start_date: '2026-01-01', end_date: '2026-12-31', status: 'open', year_status: 'open' }],
      approvalPolicies: [
        { id: 'pw-source-document-policy', name: 'Source Payment Approval', transaction_type: 'financial_document', branch_id: actor.branch_id, district_id: null, version: 1, effective_from: '2026-01-01', is_active: true, min_amount: 0, max_amount: null },
        { id: 'pw-source-budget-policy', name: 'Source Event Budget Approval', transaction_type: 'budget', branch_id: actor.branch_id, district_id: null, version: 1, effective_from: '2026-01-01', is_active: true, min_amount: 0, max_amount: null },
        { id: 'pw-source-requisition-policy', name: 'Source Requisition Approval', transaction_type: 'requisition', branch_id: actor.branch_id, district_id: null, version: 1, effective_from: '2026-01-01', is_active: true, min_amount: 0, max_amount: null }
      ],
      approvalPolicyBands: [
        { id: 'pw-source-document-band', policy_id: 'pw-source-document-policy', min_amount_base: 0, max_amount_base: null },
        { id: 'pw-source-budget-band', policy_id: 'pw-source-budget-policy', min_amount_base: 0, max_amount_base: null },
        { id: 'pw-source-requisition-band', policy_id: 'pw-source-requisition-policy', min_amount_base: 0, max_amount_base: null }
      ],
      approvalPolicySteps: [
        { id: 'pw-source-document-step-1', band_id: 'pw-source-document-band', step_number: 1, required_permission_key: 'approve_finances', required_approvals: 1, prohibit_submitter_approval: true },
        { id: 'pw-source-document-step-2', band_id: 'pw-source-document-band', step_number: 2, required_permission_key: 'approve_finances', required_approvals: 1, prohibit_submitter_approval: true },
        { id: 'pw-source-budget-step', band_id: 'pw-source-budget-band', step_number: 1, required_permission_key: 'approve_finances', required_approvals: 1, prohibit_submitter_approval: true },
        { id: 'pw-source-requisition-step', band_id: 'pw-source-requisition-band', step_number: 1, required_permission_key: 'approve_requisitions', required_approvals: 1, prohibit_submitter_approval: true }
      ],
      events: [], budgets: [], budgetLines: [], documents: [], transfers: [],
      branchClearingAccounts: [], journals: [], journalLines: [],
      approvalRequests: [],
      approvalSteps: [],
      approvalDecisions: [],
      nextId: 1
    };
    localStorage.setItem('scms_mock_finance_v2', JSON.stringify(financeState));
    return {
      submitter: { profileId: actor.id, authUserId: actor.auth_user_id, branchId: actor.branch_id },
      approvers: candidates.slice(0, 2).map((profile: any) => ({
        profileId: profile.id, authUserId: profile.auth_user_id
      }))
    };
  }, { eventFinanceId });

  await page.reload();
  await page.goto('/#/portal/finance?tab=ledger');
  await expect(page.getByText('Journal register & posted ledger balances')).toBeVisible();
  return identities;
}

async function switchUser(page: any, authUserId: string, tab: string) {
  await page.evaluate((id: string) => {
    const key = 'faithconnect_auth_session_v2';
    const session = JSON.parse(localStorage.getItem(key) || '{}');
    session.user = { ...(session.user || {}), id };
    localStorage.setItem(key, JSON.stringify(session));
  }, authUserId);
  await page.reload();
  await page.goto(`/#/portal/finance?tab=${tab}`);
}

async function approvePayment(page: any, partyName: string, approvers: Array<{ authUserId: string }>) {
  for (let index = 0; index < approvers.length; index++) {
    await switchUser(page, approvers[index].authUserId, 'documents');
    await expect(page.getByText('Financial documents & approvals')).toBeVisible();
    const card = page.locator('article').filter({ hasText: partyName }).first();
    await expect(card.getByRole('button', { name: 'Approve', exact: true })).toBeVisible();
    await card.getByRole('button', { name: 'Approve', exact: true }).click();
    if (index === 0) {
      await expect(page.getByRole('status').filter({ hasText: 'Approval decision recorded' })).toBeVisible();
    } else {
      await expect(page.getByRole('status').filter({ hasText: 'Document approved' })).toBeVisible();
    }
  }
}

async function postJournal(page: any, submitterAuthId: string) {
  await switchUser(page, submitterAuthId, 'ledger');
  await expect(page.getByText('Journal register & posted ledger balances')).toBeVisible();
  await page.getByRole('button', { name: 'Post journal', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Journal posted successfully' })).toBeVisible();
}

test.describe('SCMS source-linked finance browser acceptance', () => {
  test('event budget submission, approval, payment and posted actuals use canonical journals', async ({ page }) => {
    const identities = await signInAndSeed(page);
    await page.goto('/#/portal/finance?tab=event_budgets');
    await expect(page.getByText('Canonical event budget workflow')).toBeVisible();

    await page.getByRole('button', { name: 'Submit budget', exact: true }).click();
    await page.getByLabel('Church event').selectOption('pw-source-event');
    await page.getByLabel('Budget name').fill('Browser Event Budget');
    await page.getByLabel('Financial period').selectOption('pw-source-period');
    await page.getByLabel('Currency').selectOption('SLL');
    await page.getByLabel('Exchange rate to base').fill('1');
    await page.getByLabel('Budget amount').fill('200');
    await page.getByLabel('Expense account').selectOption('pw-source-expense-chart');
    await page.getByLabel('Fund').selectOption('');
    await page.getByLabel('Budget line description').fill('Browser event venue and logistics');
    await page.getByRole('button', { name: 'Submit for approval', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Event budget submitted into the canonical approval workflow' })).toBeVisible();

    // Submitter must not see Approve budget on their own submitted budget.
    const submitterBudgetCard = page.locator('article').filter({ hasText: 'Browser Event Budget' }).first();
    await expect(submitterBudgetCard).toBeVisible();
    await expect(submitterBudgetCard.getByRole('button', { name: 'Approve budget', exact: true })).toHaveCount(0);

    await switchUser(page, identities.approvers[0].authUserId, 'event_budgets');
    await expect(page.getByText('Canonical event budget workflow')).toBeVisible();
    const budgetCard = page.locator('article').filter({ hasText: 'Browser Event Budget' }).first();
    await expect(budgetCard.getByRole('button', { name: 'Approve budget', exact: true })).toBeVisible();
    await budgetCard.getByLabel('Approval note or rejection reason').fill('Approved for branch event');
    await budgetCard.getByRole('button', { name: 'Approve budget', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Event budget approved successfully' })).toBeVisible();

    await switchUser(page, identities.submitter.authUserId, 'event_budgets');
    const approvedBudget = page.locator('article').filter({ hasText: 'Browser Event Budget' }).first();
    await expect(approvedBudget.getByRole('button', { name: 'Create canonical payment' })).toBeVisible();
    await approvedBudget.getByRole('button', { name: 'Create canonical payment' }).click();
    await expect(page.getByRole('heading', { name: 'Create canonical event payment' })).toBeVisible();
    await page.getByLabel('Payee / supplier').fill('Browser Event Supplier');
    await page.getByLabel('Amount (SLL)').fill('200');
    await page.getByLabel('Financial account').selectOption('pw-source-cash-account');
    await page.getByLabel('Approved expense line').selectOption('pw-source-expense-chart');
    await page.getByLabel('Description').fill('Canonical event budget payment');
    await page.getByRole('button', { name: 'Create payment', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Canonical payment created and linked to the approved event budget' })).toBeVisible();

    const linkedEventPayment = await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('scms_mock_finance_v2') || '{}');
      return {
        budget: state.budgets?.[0],
        document: state.documents?.find((item: any) => item.source_budget_id),
        journal: state.journals?.[0]
      };
    });
    expect(linkedEventPayment.document.source_budget_id).toBe(linkedEventPayment.budget.id);
    expect(linkedEventPayment.document.status).toBe('pending_approval');
    expect(linkedEventPayment.journal.status).toBe('draft');

    await approvePayment(page, 'Browser Event Supplier', identities.approvers);
    await postJournal(page, identities.submitter.authUserId);
    await switchUser(page, identities.submitter.authUserId, 'event_budgets');
    const eventCard = page.locator('article').filter({ hasText: 'Browser Event Budget' }).first();
    await expect(eventCard.getByText('Actual posted').locator('..').getByText('SLL 200', { exact: true })).toBeVisible();
    await expect(eventCard.getByText('posted', { exact: true })).toBeVisible();

    const postedEventPayment = await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('scms_mock_finance_v2') || '{}');
      const document = state.documents.find((item: any) => item.source_budget_id);
      const journal = state.journals.find((item: any) => item.id === document.journal_entry_id);
      return { document, journal, budget: state.budgets.find((item: any) => item.id === document.source_budget_id) };
    });
    expect(postedEventPayment.document.status).toBe('posted');
    expect(postedEventPayment.journal.status).toBe('posted');
    expect(postedEventPayment.budget.payment_document_id).toBe(postedEventPayment.document.id);
  });

  test('event budget rejection requires a reason and prevents canonical payment', async ({ page }) => {
    const identities = await signInAndSeed(page);
    await page.goto('/#/portal/finance?tab=event_budgets');
    await expect(page.getByText('Canonical event budget workflow')).toBeVisible();

    await page.getByRole('button', { name: 'Submit budget', exact: true }).click();
    await page.getByLabel('Church event').selectOption('pw-source-event');
    await page.getByLabel('Budget name').fill('Rejected Event Budget');
    await page.getByLabel('Financial period').selectOption('pw-source-period');
    await page.getByLabel('Currency').selectOption('SLL');
    await page.getByLabel('Exchange rate to base').fill('1');
    await page.getByLabel('Budget amount').fill('150');
    await page.getByLabel('Expense account').selectOption('pw-source-expense-chart');
    await page.getByLabel('Budget line description').fill('Unapproved venue upgrade');
    await page.getByRole('button', { name: 'Submit for approval', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Event budget submitted into the canonical approval workflow' })).toBeVisible();

    await switchUser(page, identities.approvers[0].authUserId, 'event_budgets');
    const budgetCard = page.locator('article').filter({ hasText: 'Rejected Event Budget' }).first();
    await expect(budgetCard.getByRole('button', { name: 'Reject budget', exact: true })).toBeVisible();
    await budgetCard.getByRole('button', { name: 'Reject budget', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('Enter a rejection reason before rejecting this event budget.');

    await budgetCard.getByLabel('Approval note or rejection reason').fill('Exceeds quarterly allocation');
    await budgetCard.getByRole('button', { name: 'Reject budget', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Event budget rejected successfully' })).toBeVisible();
    await expect(budgetCard.getByText('rejected', { exact: true })).toBeVisible();
    await expect(budgetCard.getByRole('button', { name: 'Create canonical payment' })).toHaveCount(0);
  });

  test('event budget scopes isolate church, district, branch and read-only finance permissions', async ({ page }) => {
    const identities = await signInAndSeed(page);

    const scopeFixture = await page.evaluate(({ submitter }: any) => {
      const databaseKey = 'faithconnect_db_v2';
      const database = JSON.parse(localStorage.getItem(databaseKey) || '{}');
      const financeState = JSON.parse(localStorage.getItem('scms_mock_finance_v2') || '{}');

      const districtA = { id: 'pw-dist-a', name: 'District A', status: 'active' };
      const districtB = { id: 'pw-dist-b', name: 'District B', status: 'active' };
      const branchA = { id: submitter.branchId, district_id: districtA.id, name: 'Branch A1', code: 'PW-A1', status: 'active' };
      const branchB = { id: 'pw-branch-b1', district_id: districtB.id, name: 'Branch B1', code: 'PW-B1', status: 'active' };

      database.districts = [districtA, districtB];
      database.church_branches = [branchA, branchB];

      const profiles = (database.profiles || []).filter((p: any) => p.auth_user_id && !['suspended', 'archived'].includes(p.status));
      const viewer = profiles.find((p: any) => p.id !== submitter.profileId && p.branch_id === submitter.branchId);
      const otherUsers = profiles.filter((p: any) => p.id !== submitter.profileId && p.id !== viewer?.id);
      if (!viewer || otherUsers.length < 2) {
        throw new Error('Need viewer + district/church test profiles in local mock DB.');
      }
      const districtOfficer = otherUsers[0];
      const churchOfficer = otherUsers[1];
      districtOfficer.branch_id = submitter.branchId;
      churchOfficer.branch_id = null;

      let viewerRole = (database.roles || []).find((r: any) => r.name === 'pw_finance_viewer');
      if (!viewerRole) {
        viewerRole = { id: 'pw-finance-viewer-role', name: 'pw_finance_viewer', is_active: true };
        database.roles.push(viewerRole);
      }
      let viewPerm = (database.permissions || []).find((p: any) => p.key === 'view_finances');
      if (!viewPerm) {
        viewPerm = { id: 'pw-source-view_finances', key: 'view_finances' };
        database.permissions.push(viewPerm);
      }
      database.role_permissions = (database.role_permissions || []).filter((l: any) => l.role_id !== viewerRole.id);
      database.role_permissions.push({ role_id: viewerRole.id, permission_id: viewPerm.id });

      const financeRole = (database.roles || []).find((r: any) => r.name === 'finance_officer');
      database.profile_role_assignments = (database.profile_role_assignments || []).filter((a: any) =>
        ![viewer.id, districtOfficer.id, churchOfficer.id].includes(a.profile_id)
      );
      database.profile_role_assignments.push(
        {
          id: 'pw-scope-viewer', profile_id: viewer.id, role_id: viewerRole.id,
          scope_type: 'branch', branch_id: submitter.branchId, district_id: null,
          assigned_by_profile_id: submitter.profileId, assigned_at: new Date(Date.now() - 1000).toISOString(),
          expires_at: null, is_active: true
        },
        {
          id: 'pw-scope-district', profile_id: districtOfficer.id, role_id: financeRole.id,
          scope_type: 'district', branch_id: null, district_id: districtA.id,
          assigned_by_profile_id: submitter.profileId, assigned_at: new Date(Date.now() - 1000).toISOString(),
          expires_at: null, is_active: true
        },
        {
          id: 'pw-scope-church', profile_id: churchOfficer.id, role_id: financeRole.id,
          scope_type: 'church', branch_id: null, district_id: null,
          assigned_by_profile_id: submitter.profileId, assigned_at: new Date(Date.now() - 1000).toISOString(),
          expires_at: null, is_active: true
        }
      );

      database.events = (database.events || []).filter((e: any) => e.id !== 'pw-scope-event-b1');
      database.events.push({
        id: 'pw-scope-event-b1',
        finance_event_id: '8f000000-0000-4000-8000-000000000099',
        branch_id: branchB.id,
        title: 'District B Event',
        start_time: '2026-11-29T10:00:00.000Z',
        end_time: '2026-11-29T12:00:00.000Z',
        status: 'upcoming',
        created_by_profile_id: submitter.profileId
      });
      localStorage.setItem(databaseKey, JSON.stringify(database));

      financeState.budgets.push({
        id: 'pw-budget-b1',
        name: 'District B Isolated Budget',
        budget_type: 'event',
        branch_id: branchB.id,
        event_id: '8f000000-0000-4000-8000-000000000099',
        period_id: 'pw-source-period',
        currency_code: 'SLL',
        exchange_rate_to_base: 1,
        base_currency_code: 'SLL',
        status: 'pending_approval',
        submitted_by_profile_id: submitter.profileId,
        approval_request_id: 'pw-req-b1',
        total_budget: 450,
        approved_at: null,
        payment_document_id: null,
        created_at: new Date().toISOString()
      });
      financeState.budgetLines.push({
        id: 'pw-budget-line-b1',
        budget_id: 'pw-budget-b1',
        account_id: 'pw-source-expense-chart',
        fund_id: null,
        description: 'District B stage setup',
        allocated_amount: 450
      });
      financeState.approvalRequests.push({
        id: 'pw-req-b1', transaction_type: 'budget', target_id: 'pw-budget-b1',
        branch_id: branchB.id, status: 'pending', policy_id: 'pw-source-budget-policy',
        submitted_by_profile_id: submitter.profileId, amount_base: 450
      });
      financeState.approvalSteps.push({
        id: 'pw-step-b1', approval_request_id: 'pw-req-b1', step_order: 1,
        required_permission_key: 'approve_finances', required_approvals: 1,
        prohibit_submitter_approval: true, status: 'pending'
      });
      localStorage.setItem('scms_mock_finance_v2', JSON.stringify(financeState));

      return {
        viewerAuthId: viewer.auth_user_id,
        districtAuthId: districtOfficer.auth_user_id,
        churchAuthId: churchOfficer.auth_user_id,
        districtId: districtA.id
      };
    }, { submitter: identities.submitter });

    // Submit a Branch A1 budget as the branch officer.
    await page.goto('/#/portal/finance?tab=event_budgets');
    await page.getByRole('button', { name: 'Submit budget', exact: true }).click();
    await page.getByLabel('Church event').selectOption('pw-source-event');
    await page.getByLabel('Budget name').fill('District A Scoped Budget');
    await page.getByLabel('Financial period').selectOption('pw-source-period');
    await page.getByLabel('Budget amount').fill('250');
    await page.getByLabel('Expense account').selectOption('pw-source-expense-chart');
    await page.getByLabel('Budget line description').fill('Branch A1 sound system');
    await page.getByRole('button', { name: 'Submit for approval', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Event budget submitted into the canonical approval workflow' })).toBeVisible();

    // Branch A1 view-only user sees Branch A1 budget only, without Approve/Reject/Pay buttons.
    await switchUser(page, scopeFixture.viewerAuthId, 'event_budgets');
    await expect(page.getByText('District A Scoped Budget')).toBeVisible();
    await expect(page.getByText('District B Isolated Budget')).toHaveCount(0);
    const viewerCard = page.locator('article').filter({ hasText: 'District A Scoped Budget' }).first();
    await expect(viewerCard.getByRole('button', { name: 'Approve budget', exact: true })).toHaveCount(0);
    await expect(viewerCard.getByRole('button', { name: 'Create canonical payment' })).toHaveCount(0);

    // District A officer switches to District A scope, sees Branch A1 (not District B), and approves.
    await switchUser(page, scopeFixture.districtAuthId, 'event_budgets');
    await page.getByLabel('Finance configuration scope').selectOption(`district:${scopeFixture.districtId}`);
    await expect(page.getByText('District A Scoped Budget')).toBeVisible();
    await expect(page.getByText('District B Isolated Budget')).toHaveCount(0);
    const districtCard = page.locator('article').filter({ hasText: 'District A Scoped Budget' }).first();
    await expect(districtCard.getByRole('button', { name: 'Approve budget', exact: true })).toBeVisible();
    await districtCard.getByRole('button', { name: 'Approve budget', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Event budget approved successfully' })).toBeVisible();

    // District A officer can create canonical payment using Branch A1's financial account.
    await expect(districtCard.getByRole('button', { name: 'Create canonical payment' })).toBeVisible();
    await districtCard.getByRole('button', { name: 'Create canonical payment' }).click();
    await page.getByLabel('Financial account').selectOption('pw-source-cash-account');
    await page.getByRole('button', { name: 'Create payment', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Canonical payment created' })).toBeVisible();

    // View-only user confirms pending payment does NOT update Actual posted.
    await switchUser(page, scopeFixture.viewerAuthId, 'event_budgets');
    const pendingViewerCard = page.locator('article').filter({ hasText: 'District A Scoped Budget' }).first();
    await expect(pendingViewerCard.getByText('Actual posted').locator('..').getByText('SLL 0', { exact: true })).toBeVisible();

    // Church-wide officer sees both Branch A1 and District B budgets at Church-wide scope and approves District B.
    await switchUser(page, scopeFixture.churchAuthId, 'event_budgets');
    await page.getByLabel('Finance configuration scope').selectOption('church:church');
    await expect(page.getByText('District A Scoped Budget')).toBeVisible();
    await expect(page.getByText('District B Isolated Budget')).toBeVisible();
    const churchBCard = page.locator('article').filter({ hasText: 'District B Isolated Budget' }).first();
    await expect(churchBCard.getByRole('button', { name: 'Approve budget', exact: true })).toBeVisible();
    await churchBCard.getByRole('button', { name: 'Approve budget', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Event budget approved successfully' })).toBeVisible();
  });

  test('department requisition submission, approval, partial payments and posting stay source-linked', async ({ page }) => {
    const identities = await signInAndSeed(page);

    // Submit through the Department Leader Console, not a pre-approved database fixture.
    await page.goto('/#/portal/leader?tab=finance');
    await page.getByRole('button', { name: /Draft Funding Proposal/ }).first().click();
    await expect(page.getByRole('heading', { name: 'Draft Equipment Funding Proposal' })).toBeVisible();
    const proposalForm = page.locator('form').last();
    await proposalForm.getByPlaceholder('e.g. Purchase 2x Sony Cinema Cameras & High-Speed SDI Cables')
      .fill('Browser Submitted Requisition');
    await proposalForm.getByPlaceholder('e.g. Sony FX3 Cinema Camera Body or SDI Cable')
      .fill('Approved ministry supplies');
    await proposalForm.locator('input[type="number"]').nth(1).fill('150');
    await proposalForm.getByRole('button', { name: 'Submit Proposal', exact: true }).click();
    await expect(page.getByText(/submitted for the configured approval workflow/)).toBeVisible();

    const submission = await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('scms_mock_finance_v2') || '{}');
      const requisition = state.requisitions.find((item: any) => item.title === 'Browser Submitted Requisition');
      if (!requisition) throw new Error('The requisition submission was not persisted in canonical mock finance state.');
      const approvalRequest = state.approvalRequests.find((item: any) => item.id === requisition.approval_request_id);
      const approvalStep = state.approvalSteps.find((item: any) => item.approval_request_id === requisition.approval_request_id);
      return { requisition, approvalRequest, approvalStep, items: state.requisitionItems.filter((item: any) => item.requisition_id === requisition.id) };
    });
    expect(submission.requisition.status).toBe('pending_approval');
    expect(submission.approvalRequest.status).toBe('pending');
    expect(submission.approvalStep.status).toBe('pending');
    expect(submission.requisition.requested_amount).toBe(150);
    expect(submission.items).toHaveLength(1);
    const requisitionId = submission.requisition.id;
    const requisitionNumber = submission.requisition.requisition_number;

    // The submitter must not be allowed to approve their own requisition.
    await page.goto('/#/portal/finance?tab=requisitions');
    const submitterCard = page.locator('article').filter({ hasText: requisitionNumber }).first();
    await expect(submitterCard.getByRole('button', { name: /Approve Step/ })).toHaveCount(0);

    // A different authorized branch approver completes the requisition approval.
    await switchUser(page, identities.approvers[0].authUserId, 'requisitions');
    const approvalCard = page.locator('article').filter({ hasText: requisitionNumber }).first();
    await expect(approvalCard.getByRole('button', { name: 'Approve Step 1', exact: true })).toBeVisible();
    await approvalCard.getByRole('button', { name: 'Approve Step 1', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'fully approved' })).toBeVisible();
    const approvedState = await page.evaluate((id: string) => {
      const state = JSON.parse(localStorage.getItem('scms_mock_finance_v2') || '{}');
      return state.requisitions.find((item: any) => item.id === id);
    }, requisitionId);
    expect(approvedState.status).toBe('approved');

    await switchUser(page, identities.submitter.authUserId, 'requisitions');
    await expect(page.getByText('Record payment against approved proposal')).toBeVisible();

    const paymentWorkspace = page.locator('#requisition-payment-workspace');
    await expect(paymentWorkspace.getByLabel('Approved proposal')).toBeVisible();
    await paymentWorkspace.getByPlaceholder('Supplier or payee name').fill('Browser Requisition Supplier');
    await paymentWorkspace.locator('input[type="number"]').fill('60');
    await paymentWorkspace.getByText('Pay from account').locator('..').locator('select').selectOption('pw-source-cash-account');
    await paymentWorkspace.getByText('Expense category').locator('..').locator('select').selectOption('pw-source-expense-chart');
    await paymentWorkspace.getByText('Description').locator('..').locator('input').fill('First partial requisition payment');
    await paymentWorkspace.getByRole('button', { name: 'Create canonical payment', exact: true }).click();
    await expect(paymentWorkspace.getByRole('status').filter({ hasText: `Canonical payment created for ${requisitionNumber}` })).toBeVisible();

    const firstPayment = await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('scms_mock_finance_v2') || '{}');
      const document = state.documents.find((item: any) => item.source_requisition_id);
      return { document, journal: state.journals.find((item: any) => item.source_id === document.id) };
    });
    expect(firstPayment.document.source_requisition_id).toBe(requisitionId);
    expect(firstPayment.document.status).toBe('pending_approval');
    expect(firstPayment.journal.status).toBe('draft');

    const retry = await page.evaluate(async ({ requisitionId, document }: any) => {
      const service = await import('/requisitionService.ts');
      return service.createDatabaseRequisitionPayment({
        requisitionId,
        transactionDate: document.transaction_date,
        partyName: document.payee_or_payer_name,
        amount: Number(document.amount),
        paymentMethod: document.payment_method,
        financialAccountId: document.financial_account_id,
        categoryAccountId: document.category_account_id,
        fundId: document.fund_id,
        externalReference: document.external_reference,
        description: document.description,
        requestKey: document.source_request_key
      });
    }, { requisitionId, document: firstPayment.document });
    expect(retry.error).toBeNull();
    expect(retry.data.already_exists).toBe(true);
    expect(retry.data.document_id).toBe(firstPayment.document.id);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('scms_mock_finance_v2') || '{}').documents.filter((item: any) => item.source_requisition_id).length)).toBe(1);

    await approvePayment(page, 'Browser Requisition Supplier', identities.approvers);
    await postJournal(page, identities.submitter.authUserId);
    await switchUser(page, identities.submitter.authUserId, 'requisitions');
    await expect(paymentWorkspace.getByText('Paid: 60')).toBeVisible();
    await expect(paymentWorkspace.locator('div.text-lg.font-black')).toHaveText('SLL 90');

    await paymentWorkspace.getByPlaceholder('Supplier or payee name').fill('Browser Requisition Rejected Supplier');
    await paymentWorkspace.locator('input[type="number"]').fill('90');
    await paymentWorkspace.getByText('Description').locator('..').locator('input').fill('Payment attempt that will be rejected');
    await paymentWorkspace.getByRole('button', { name: 'Create canonical payment', exact: true }).click();
    await expect(paymentWorkspace.getByRole('status').filter({ hasText: `Canonical payment created for ${requisitionNumber}` })).toBeVisible();

    await switchUser(page, identities.approvers[0].authUserId, 'documents');
    const rejectedCard = page.locator('article').filter({ hasText: 'Browser Requisition Rejected Supplier' }).first();
    await expect(rejectedCard.getByRole('button', { name: 'Reject', exact: true })).toBeVisible();
    await rejectedCard.getByRole('button', { name: 'Reject', exact: true }).click();
    await expect(rejectedCard.getByRole('alert')).toHaveText('Enter a rejection reason before rejecting this transaction.');
    await rejectedCard.getByPlaceholder('Enter your approval note or rejection reason…').fill('Supplier invoice was incomplete');
    await rejectedCard.getByRole('button', { name: 'Reject', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Document rejected' })).toBeVisible();

    await switchUser(page, identities.submitter.authUserId, 'requisitions');
    await expect(paymentWorkspace.getByText('Paid: 60')).toBeVisible();
    await expect(paymentWorkspace.getByText('Reserved: 0')).toBeVisible();
    await expect(paymentWorkspace.locator('div.text-lg.font-black')).toHaveText('SLL 90');

    await paymentWorkspace.getByPlaceholder('Supplier or payee name').fill('Browser Requisition Replacement Supplier');
    await paymentWorkspace.locator('input[type="number"]').fill('90');
    await paymentWorkspace.getByText('Description').locator('..').locator('input').fill('Replacement partial payment after rejection');
    await paymentWorkspace.getByRole('button', { name: 'Create canonical payment', exact: true }).click();
    await expect(paymentWorkspace.getByRole('status').filter({ hasText: `Canonical payment created for ${requisitionNumber}` })).toBeVisible();

    await approvePayment(page, 'Browser Requisition Replacement Supplier', identities.approvers);
    await postJournal(page, identities.submitter.authUserId);
    await switchUser(page, identities.submitter.authUserId, 'requisitions');
    await expect(paymentWorkspace.getByText('Paid: 150')).toBeVisible();
    await expect(paymentWorkspace.getByText('Reserved: 0')).toBeVisible();
    await expect(paymentWorkspace.getByText('paid', { exact: true })).toBeVisible();

    const finalState = await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('scms_mock_finance_v2') || '{}');
      return {
        documents: state.documents.filter((item: any) => item.source_requisition_id),
        journals: state.journals
      };
    });
    expect(finalState.documents).toHaveLength(3);
    expect(finalState.documents.filter((item: any) => item.status === 'posted')).toHaveLength(2);
    expect(finalState.documents.filter((item: any) => item.status === 'rejected')).toHaveLength(1);
    expect(finalState.documents.every((item: any) => item.source_requisition_id === requisitionId)).toBe(true);
  });


  test('requisition-only approver cannot enter finance ledger, setup or event-budget workspaces', async ({ page }) => {
    const identities = await signInAndSeed(page);

    await page.evaluate((authUserId: string) => {
      const databaseKey = 'faithconnect_db_v2';
      const sessionKey = 'faithconnect_auth_session_v2';
      const database = JSON.parse(localStorage.getItem(databaseKey) || '{}');
      const session = JSON.parse(localStorage.getItem(sessionKey) || '{}');
      const actor = (database.profiles || []).find((profile: any) => profile.auth_user_id === authUserId);
      if (!actor?.branch_id) throw new Error('Requisition-only test actor has no branch assignment.');

      database.roles = Array.isArray(database.roles) ? database.roles : [];
      database.permissions = Array.isArray(database.permissions) ? database.permissions : [];
      database.role_permissions = Array.isArray(database.role_permissions) ? database.role_permissions : [];
      database.profile_role_assignments = Array.isArray(database.profile_role_assignments)
        ? database.profile_role_assignments : [];

      const roleId = 'pw-requisition-only-role';
      let role = database.roles.find((item: any) => item.id === roleId);
      if (!role) {
        role = { id: roleId, name: 'requisition_approver', is_active: true };
        database.roles.push(role);
      }
      role.is_active = true;

      let permission = database.permissions.find((item: any) => item.key === 'approve_requisitions');
      if (!permission) {
        permission = { id: 'pw-requisition-only-approve', key: 'approve_requisitions', module: 'finance' };
        database.permissions.push(permission);
      }

      database.profile_role_assignments = database.profile_role_assignments.filter(
        (item: any) => item.profile_id !== actor.id
      );
      database.role_permissions = database.role_permissions.filter((item: any) => item.role_id !== roleId);
      database.role_permissions.push({ role_id: roleId, permission_id: permission.id });
      database.profile_role_assignments.push({
        id: 'pw-requisition-only-assignment',
        profile_id: actor.id,
        role_id: roleId,
        scope_type: 'branch',
        branch_id: actor.branch_id,
        district_id: null,
        assigned_by_profile_id: actor.id,
        assigned_at: new Date(Date.now() - 1000).toISOString(),
        expires_at: null,
        is_active: true
      });

      session.user = { ...(session.user || {}), id: authUserId };
      localStorage.setItem(databaseKey, JSON.stringify(database));
      localStorage.setItem(sessionKey, JSON.stringify(session));
    }, identities.submitter.authUserId);

    await page.reload();
    await page.goto('/#/portal/finance?tab=setup');
    await expect(page.getByRole('heading', { name: 'Requisition Approvals' })).toBeVisible();
    await expect(page.getByText('Requisition Approval Console')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Requisition Approvals' })).toBeVisible();
    await expect(page.getByLabel('Finance organizational scope')).toHaveCount(0);
    await expect(page.getByText('Journal Ledger', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Accounting Setup', exact: true })).toHaveCount(0);
    await expect(page.getByText('Event Budgets', { exact: true })).toHaveCount(0);

    for (const restrictedTab of ['ledger', 'documents', 'setup', 'event_budgets', 'gateways', 'transfers']) {
      await page.goto(`/#/portal/finance?tab=${restrictedTab}`);
      await expect(page.getByRole('heading', { name: 'Requisition Approvals' })).toBeVisible();
      await expect(page.getByLabel('Finance organizational scope')).toHaveCount(0);
    }
  });



  test('event-budget submitter cannot enter finance-only setup or payment approval screens', async ({ page }) => {
    const identities = await signInAndSeed(page);

    await page.evaluate((authUserId: string) => {
      const databaseKey = 'faithconnect_db_v2';
      const sessionKey = 'faithconnect_auth_session_v2';
      const database = JSON.parse(localStorage.getItem(databaseKey) || '{}');
      const session = JSON.parse(localStorage.getItem(sessionKey) || '{}');
      const actor = (database.profiles || []).find((profile: any) => profile.auth_user_id === authUserId);
      if (!actor?.branch_id) throw new Error('Event-budget submitter test actor has no branch assignment.');

      database.roles = Array.isArray(database.roles) ? database.roles : [];
      database.permissions = Array.isArray(database.permissions) ? database.permissions : [];
      database.role_permissions = Array.isArray(database.role_permissions) ? database.role_permissions : [];
      database.profile_role_assignments = Array.isArray(database.profile_role_assignments)
        ? database.profile_role_assignments : [];

      const roleId = 'pw-event-budget-submitter-role';
      let role = database.roles.find((item: any) => item.id === roleId);
      if (!role) {
        role = { id: roleId, name: 'event_budget_submitter', is_active: true };
        database.roles.push(role);
      }
      role.is_active = true;

      let permission = database.permissions.find((item: any) => item.key === 'submit_event_budgets');
      if (!permission) {
        permission = { id: 'pw-event-budget-submit-only', key: 'submit_event_budgets', module: 'events' };
        database.permissions.push(permission);
      }

      database.profile_role_assignments = database.profile_role_assignments.filter(
        (item: any) => item.profile_id !== actor.id
      );
      database.role_permissions = database.role_permissions.filter((item: any) => item.role_id !== roleId);
      database.role_permissions.push({ role_id: roleId, permission_id: permission.id });
      database.profile_role_assignments.push({
        id: 'pw-event-budget-submit-only-assignment',
        profile_id: actor.id,
        role_id: roleId,
        scope_type: 'branch',
        branch_id: actor.branch_id,
        district_id: null,
        assigned_by_profile_id: actor.id,
        assigned_at: new Date(Date.now() - 1000).toISOString(),
        expires_at: null,
        is_active: true
      });

      session.user = { ...(session.user || {}), id: authUserId };
      localStorage.setItem(databaseKey, JSON.stringify(database));
      localStorage.setItem(sessionKey, JSON.stringify(session));
    }, identities.submitter.authUserId);

    await page.reload();
    for (const restrictedTab of ['setup', 'documents', 'ledger', 'event_budgets']) {
      await page.goto(`/#/portal/finance?tab=${restrictedTab}`);
      await expect(page.getByText('Access denied. Your active role assignments do not grant finance access.')).toBeVisible();
      await expect(page.getByLabel('Finance organizational scope')).toHaveCount(0);
    }
  });


  test('branch-scoped Finance Officer sees only the assigned branch as an available finance scope', async ({ page }) => {
    const identities = await signInAndSeed(page);
    await page.evaluate(({ profileId, branchId }: any) => {
      const key = 'faithconnect_db_v2';
      const database = JSON.parse(localStorage.getItem(key) || '{}');
      const actor = (database.profiles || []).find((profile: any) => profile.id === profileId);
      const financeRole = (database.roles || []).find((role: any) => role.name === 'finance_officer' && role.is_active);
      if (!actor || !financeRole || actor.branch_id !== branchId) {
        throw new Error('Could not establish the branch-scoped Finance Officer fixture.');
      }
      database.profile_role_assignments = (database.profile_role_assignments || [])
        .filter((assignment: any) => assignment.profile_id !== profileId);
      database.profile_role_assignments.push({
        id: 'pw-branch-only-finance-assignment',
        profile_id: profileId,
        role_id: financeRole.id,
        scope_type: 'branch',
        branch_id: branchId,
        district_id: null,
        assigned_by_profile_id: profileId,
        assigned_at: new Date(Date.now() - 1000).toISOString(),
        expires_at: null,
        is_active: true
      });
      localStorage.setItem(key, JSON.stringify(database));
    }, { profileId: identities.submitter.profileId, branchId: identities.submitter.branchId });

    await page.reload();
    await page.goto('/#/portal/finance?tab=ledger');

    const scopeSelector = page.getByLabel('Finance configuration scope');
    await expect(scopeSelector).toBeVisible();
    await expect(scopeSelector).toBeDisabled();
    await expect(scopeSelector.locator('option')).toHaveCount(1);

    const visibleScope = await scopeSelector.locator('option').first().textContent();
    expect(visibleScope).toContain('Branch');
    expect(visibleScope).not.toContain('Church-wide');
    expect(visibleScope).not.toContain('District');

    const selectedScope = await scopeSelector.inputValue();
    expect(selectedScope).toBe(`branch:${identities.submitter.branchId}`);
  });

});
