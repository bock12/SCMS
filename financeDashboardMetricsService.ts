import { getMyFinanceScopes } from './financeConfigurationService';
import type { FinanceOwnershipScope } from './financeConfigurationService';
import { getScopedFinanceJournalLedger } from './financeJournalService';
import { buildPostedFinanceReport } from './financeReportService';

type FinanceReadError = { message: string; code?: string };

/**
 * Returns current-month giving from posted canonical journals only.
 * The widest available authorized scope is selected to avoid counting the
 * same branch more than once when a user has overlapping scope assignments.
 */
export async function getMonthToDatePostedGivingTotal(
  now = new Date()
): Promise<{ data: number | null; error: FinanceReadError | null }> {
  const scopesResult = await getMyFinanceScopes();
  if (scopesResult.error) return { data: null, error: scopesResult.error };

  const scopes = scopesResult.data || [];
  const churchScope = scopes.find(scope => scope.scope_type === 'church');
  const districtScopes = scopes.filter(scope => scope.scope_type === 'district');
  const branchScopes = scopes.filter(scope => scope.scope_type === 'branch');
  const selectedScopes = churchScope
    ? [churchScope]
    : districtScopes.length > 0
      ? districtScopes
      : branchScopes;

  if (selectedScopes.length === 0) {
    return { data: null, error: { message: 'No authorized finance scope is available for giving metrics.' } };
  }

  const ledgers = await Promise.all(selectedScopes.map(scope => {
    const financeScope: FinanceOwnershipScope = { type: scope.scope_type, id: scope.scope_id };
    return getScopedFinanceJournalLedger(financeScope);
  }));
  const failed = ledgers.find(result => result.error);
  if (failed?.error) return { data: null, error: failed.error };

  const total = ledgers.reduce((sum, result) => {
    if (!result.data) return sum;
    const report = buildPostedFinanceReport(result.data, 'month', now);
    return sum + report.currency_summaries.reduce((currencyTotal, item) => currencyTotal + item.revenue, 0);
  }, 0);

  return { data: total, error: null };
}
