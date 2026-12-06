import { useEffect, useState } from 'react';
import { loadBranchNameById } from './headerSubtitleService';

export function useBranchName(branchId?: string | null): string | null {
  const [branchName, setBranchName] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleRefresh = () => setRefreshTick(tick => tick + 1);
    window.addEventListener('church_branches_updated', handleRefresh);
    window.addEventListener('profile-updated', handleRefresh);
    return () => {
      window.removeEventListener('church_branches_updated', handleRefresh);
      window.removeEventListener('profile-updated', handleRefresh);
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!branchId) {
      setBranchName(null);
      return () => {
        active = false;
      };
    }

    loadBranchNameById(branchId)
      .then(name => {
        if (active) setBranchName(name);
      })
      .catch(() => {
        if (active) setBranchName(null);
      });

    return () => {
      active = false;
    };
  }, [branchId, refreshTick]);

  return branchName;
}
