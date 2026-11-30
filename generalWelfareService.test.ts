import { beforeEach, describe, expect, test } from 'bun:test';

const values = new Map<string, string>();
const memoryStorage = {
  getItem(key: string) {
    return values.get(key) ?? null;
  },
  setItem(key: string, value: string) {
    values.set(key, String(value));
  },
  removeItem(key: string) {
    values.delete(key);
  },
  clear() {
    values.clear();
  },
  key(index: number) {
    return [...values.keys()][index] ?? null;
  },
  get length() {
    return values.size;
  }
};

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: memoryStorage
});

if (typeof (globalThis as any).window === 'undefined') {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      dispatchEvent: () => true,
      location: { reload: () => {} }
    }
  });
}

const { supabase, resetLocalDatabase } = await import('./supabaseClient');
const {
  getMyWelfareScopes,
  loadGeneralWelfareWorkspaceData,
  saveGeneralWelfareCampaign,
  recordGeneralWelfareEntry,
  computeBranchQuotaProgress,
  computeCampaignProgressSummary,
  computePledgeCommitments,
  getGeneralMemberPassbookDetails,
  getAllGeneralPassbooksForMember,
  buildGeneralWelfareLedgerCsv,
  generateGeneralWelfareCardNumber
} = await import('./generalWelfareService');

beforeEach(async () => {
  memoryStorage.clear();
  resetLocalDatabase();
  await supabase.auth.signInWithPassword({
    email: 'admin@faithconnect.church',
    password: 'password123'
  });
});

describe('General Church, District, and Branch Welfare & Quotas', () => {
  test('discovers church, district, and branch scopes for authorized leaders', async () => {
    const res = await getMyWelfareScopes();
    expect(res.error).toBeNull();
    expect(res.data.some(s => s.scope_type === 'church')).toBe(true);
    expect(res.data.some(s => s.scope_type === 'district' && s.scope_id === 'dist-1')).toBe(true);
    expect(res.data.some(s => s.scope_type === 'branch' && s.scope_id === 'branch-1')).toBe(true);
    expect(res.data.some(s => s.scope_type === 'branch' && s.scope_id === 'branch-2')).toBe(true);
  });

  test('supports branch wedding welfare drive with member levy, sister-branch quota (cotter), and quota remittance enforcement', async () => {
    // 1. Grace Cathedral (branch-1) launches wedding drive with member task SLE 200 and sister branch (branch-2) quota SLE 1,500
    const created = await saveGeneralWelfareCampaign({
      scope_type: 'branch',
      scope_id: 'branch-1',
      campaign_kind: 'welfare_drive',
      welfare_reason: 'marriage',
      campaign_name: 'Bro. Samuel Wedding Celebration Drive',
      beneficiary_member_id: 'mem-8',
      beneficiary: 'Samuel Okonkwo',
      purpose: 'Wedding welfare support across Metropolitan Central District',
      expected_contribution: 200,
      target_amount: 4500,
      currency_code: 'SLE',
      deadline: '2026-12-20',
      task_target_scope: 'all_assigned_branches',
      branch_quotas: [
        { branch_id: 'branch-2', quota_amount: 1500, notes: 'District sister-branch quota' }
      ]
    });

    expect(created.error).toBeNull();
    const campaignId = created.data.id as string;
    expect(created.data.branch_quotas).toHaveLength(1);
    expect(created.data.branch_quotas[0].quota_amount).toBe(1500);

    // 2. Sister branch (branch-2) sees incoming quota campaign in workspace loader
    const branch2Ws = await loadGeneralWelfareWorkspaceData({
      scope_type: 'branch',
      scope_id: 'branch-2',
      scope_name: 'Living Waters Sanctuary',
      district_id: 'dist-1',
      branch_id: 'branch-2'
    });
    expect(branch2Ws.error).toBeNull();
    expect(branch2Ws.data?.incomingQuotaCampaigns.some(c => c.id === campaignId)).toBe(true);

    // 3. Record a direct member contribution from branch-1 AND a direct member contribution from branch-2
    const branch1MemberPay = await recordGeneralWelfareEntry({
      scope_type: 'branch',
      scope_id: 'branch-1',
      campaign_id: campaignId,
      member_id: 'usr-pastor-1',
      member_name: 'Sarah Johnson',
      entry_source: 'member_contribution',
      category: 'welfare',
      welfare_reason: 'marriage',
      amount: 200,
      payment_method: 'mobile_money',
      transaction_ref: 'MM-WED-101'
    });
    expect(branch1MemberPay.error).toBeNull();

    // Provision a member in branch-2 and pay SLE 300 toward the campaign
    const rawDb = JSON.parse(memoryStorage.getItem('faithconnect_db_v2') || '{}');
    rawDb.profiles.push({
      id: 'mem-branch2-1',
      auth_user_id: null,
      branch_id: 'branch-2',
      first_name: 'Daniel',
      last_name: 'Sesay',
      email: 'dsesay@faithconnect.church',
      primary_role: 'member',
      status: 'active',
      membership_status: 'active',
      created_at: new Date().toISOString()
    });
    // Also add a branch-2 welfare officer and a branch-3 welfare officer to test RBAC isolation
    rawDb.profiles.push(
      {
        id: 'usr-welfare-b2',
        auth_user_id: 'usr-welfare-b2',
        branch_id: 'branch-2',
        first_name: 'Esther',
        last_name: 'Koroma',
        email: 'welfare.b2@faithconnect.church',
        primary_role: 'pastor',
        status: 'active',
        membership_status: 'active',
        created_at: new Date().toISOString()
      },
      {
        id: 'usr-welfare-b3',
        auth_user_id: 'usr-welfare-b3',
        branch_id: 'branch-3',
        first_name: 'Mark',
        last_name: 'Cole',
        email: 'welfare.b3@faithconnect.church',
        primary_role: 'pastor',
        status: 'active',
        membership_status: 'active',
        created_at: new Date().toISOString()
      }
    );
    rawDb.profile_role_assignments.push(
      {
        id: 'assign-welfare-b2',
        profile_id: 'usr-welfare-b2',
        role_id: 'mock-role-pastor',
        scope_type: 'branch',
        branch_id: 'branch-2',
        district_id: null,
        assigned_at: '2024-01-01T00:00:00.000Z',
        expires_at: null,
        is_active: true
      },
      {
        id: 'assign-welfare-b3',
        profile_id: 'usr-welfare-b3',
        role_id: 'mock-role-pastor',
        scope_type: 'branch',
        branch_id: 'branch-3',
        district_id: null,
        assigned_at: '2024-01-01T00:00:00.000Z',
        expires_at: null,
        is_active: true
      }
    );
    memoryStorage.setItem('faithconnect_db_v2', JSON.stringify(rawDb));

    const branch2MemberPay = await recordGeneralWelfareEntry({
      scope_type: 'branch',
      scope_id: 'branch-1',
      campaign_id: campaignId,
      quota_branch_id: 'branch-2',
      member_id: 'mem-branch2-1',
      member_name: 'Daniel Sesay',
      entry_source: 'member_contribution',
      category: 'welfare',
      welfare_reason: 'marriage',
      amount: 300,
      payment_method: 'cash'
    });
    expect(branch2MemberPay.error).toBeNull();

    // 4. Switch session to branch-3 officer (NOT tasked!) -> must be rejected
    const storedUsers = JSON.parse(memoryStorage.getItem('faithconnect_auth_users_v2') || '{}');
    storedUsers['welfare.b2@faithconnect.church'] = {
      id: 'usr-welfare-b2',
      email: 'welfare.b2@faithconnect.church',
      password: 'password123'
    };
    storedUsers['welfare.b3@faithconnect.church'] = {
      id: 'usr-welfare-b3',
      email: 'welfare.b3@faithconnect.church',
      password: 'password123'
    };
    memoryStorage.setItem('faithconnect_auth_users_v2', JSON.stringify(storedUsers));

    await supabase.auth.signInWithPassword({
      email: 'welfare.b3@faithconnect.church',
      password: 'password123'
    });

    const unauthorizedRemit = await recordGeneralWelfareEntry({
      scope_type: 'branch',
      scope_id: 'branch-1',
      campaign_id: campaignId,
      quota_branch_id: 'branch-2',
      member_name: 'Living Waters Sanctuary Quota Remittance',
      entry_source: 'branch_quota_remittance',
      category: 'welfare',
      amount: 1200,
      payment_method: 'bank_transfer'
    });
    expect(unauthorizedRemit.error).not.toBeNull();

    // 5. Switch session to branch-2 officer -> allowed to remit their branch's quota!
    await supabase.auth.signInWithPassword({
      email: 'welfare.b2@faithconnect.church',
      password: 'password123'
    });

    const authorizedRemit = await recordGeneralWelfareEntry({
      scope_type: 'branch',
      scope_id: 'branch-1',
      campaign_id: campaignId,
      quota_branch_id: 'branch-2',
      member_name: 'Living Waters Sanctuary Quota Remittance',
      entry_source: 'branch_quota_remittance',
      category: 'welfare',
      amount: 1200,
      payment_method: 'bank_transfer',
      transaction_ref: 'TRF-B2-554'
    });
    expect(authorizedRemit.error).toBeNull();

    // 6. Verify branch-2 quota is 100% fulfilled (300 member + 1200 branch remittance = 1500)
    await supabase.auth.signInWithPassword({
      email: 'admin@faithconnect.church',
      password: 'password123'
    });
    const branch1Ws = await loadGeneralWelfareWorkspaceData({
      scope_type: 'branch',
      scope_id: 'branch-1',
      scope_name: 'Grace Cathedral (Main Campus)',
      district_id: 'dist-1',
      branch_id: 'branch-1'
    });
    const savedCampaign = branch1Ws.data!.campaignsInScope.find(c => c.id === campaignId)!;
    const quotaProgress = computeBranchQuotaProgress(
      savedCampaign,
      branch1Ws.data!.allEntries,
      branch1Ws.data!.allMembers
    );
    expect(quotaProgress[0].memberContributedAmount).toBe(300);
    expect(quotaProgress[0].remittedByBranchAmount).toBe(1200);
    expect(quotaProgress[0].totalFulfilledAmount).toBe(1500);
    expect(quotaProgress[0].remainingAmount).toBe(0);
    expect(quotaProgress[0].status).toBe('fulfilled');

    const campaignSummary = computeCampaignProgressSummary(
      savedCampaign,
      branch1Ws.data!.allEntries,
      branch1Ws.data!.allMembers
    );
    expect(campaignSummary.totalRaised).toBe(1700);
    expect(campaignSummary.memberContributorsCount).toBe(2);
  });

  test('tracks partial pledges, unified church/district/branch member passbooks, and sanitizes CSV export', async () => {
    // Church-wide pledge commitment with partial installment
    const pledgeRes = await recordGeneralWelfareEntry({
      scope_type: 'church',
      scope_id: null,
      member_id: 'usr-pastor-1',
      member_name: 'Sarah Johnson',
      entry_source: 'member_contribution',
      category: 'pledge',
      special_support_purpose: 'Convention Sanctuary Pledge',
      pledged_amount: 1000,
      amount: 400,
      payment_method: 'bank_transfer',
      transaction_ref: '=CMD("evil")',
      notes: '@formula'
    });
    expect(pledgeRes.error).toBeNull();

    // District monthly dues
    const duesRes = await recordGeneralWelfareEntry({
      scope_type: 'district',
      scope_id: 'dist-1',
      member_id: 'usr-pastor-1',
      member_name: 'Sarah Johnson',
      entry_source: 'member_contribution',
      category: 'monthly_dues',
      period_month_year: '2026-11',
      amount: 200,
      payment_method: 'cash'
    });
    expect(duesRes.error).toBeNull();

    const churchWs = await loadGeneralWelfareWorkspaceData({
      scope_type: 'church',
      scope_id: null,
      scope_name: 'General Church (Church-wide)',
      district_id: null,
      branch_id: null
    });

    const pledges = computePledgeCommitments(churchWs.data!.entriesInScope, 'SLE');
    expect(pledges).toHaveLength(1);
    expect(pledges[0].pledgedAmount).toBe(1000);
    expect(pledges[0].totalPaid).toBe(400);
    expect(pledges[0].remainingBalance).toBe(600);
    expect(pledges[0].status).toBe('partial');

    const pastorProfile = churchWs.data!.allMembers.find(m => m.id === 'usr-pastor-1')!;
    const bundles = getAllGeneralPassbooksForMember(
      pastorProfile,
      churchWs.data!.branches,
      churchWs.data!.districts,
      churchWs.data!.allCampaigns,
      churchWs.data!.allEntries,
      {
        churchName: 'Grace Cathedral',
        currency: 'SLE',
        currentCycle: '2026-11',
        expectedMonthlyDues: 200
      }
    );

    // Should produce Church-wide, District (dist-1), and Branch (branch-1) passbooks
    expect(bundles.map(b => b.scopeType)).toEqual(['church', 'district', 'branch']);
    expect(bundles[0].detail.card.card_number).toMatch(/^WEL-CH-/);
    expect(bundles[0].detail.card.total_pledge_paid).toBe(400);
    expect(bundles[0].pledgeBalance).toBe(600);
    expect(bundles[1].detail.card.card_number).toMatch(/^WEL-DIST-/);
    expect(bundles[1].detail.card.status).toBe('Good Standing');

    // CSV formula injection must be neutralized
    const csv = buildGeneralWelfareLedgerCsv(
      churchWs.data!.entriesInScope,
      churchWs.data!.allCampaigns
    );
    expect(csv).toContain(`"'=CMD(""evil"")"`);
    expect(csv).toContain(`"'@formula"`);

    // Direct single-scope detail call check
    const singleDetail = getGeneralMemberPassbookDetails(
      pastorProfile,
      { scope_type: 'district', scope_id: 'dist-1', scope_name: 'Metropolitan Central District' },
      churchWs.data!.allCampaigns,
      churchWs.data!.allEntries,
      { currentCycle: '2026-11', expectedMonthlyDues: 200 }
    );
    expect(singleDetail.card.verification_code).toMatch(/^FC-PB-[0-9A-F]{8}$/);

    // Card numbers strip non-alphanumeric chars and avoid collisions on shared ID suffixes
    const cardAdmin = generateGeneralWelfareCardNumber('branch', 'Grace Cathedral (Main Campus)', 'usr-admin-1', 2026);
    const cardDistrictAdmin = generateGeneralWelfareCardNumber('branch', 'Grace Cathedral (Main Campus)', 'usr-district-admin-1', 2026);
    expect(cardAdmin).toMatch(/^WEL-BR-GCMC-2026-[0-9A-Z]{6}$/);
    expect(cardDistrictAdmin).toMatch(/^WEL-BR-GCMC-2026-[0-9A-Z]{6}$/);
    expect(cardAdmin).not.toBe(cardDistrictAdmin);
  });
});
