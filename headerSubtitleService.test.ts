import { beforeEach, describe, expect, test } from 'bun:test';

const values = new Map<string, string>();
const memoryStorage = {
  getItem(key: string) { return values.get(key) ?? null; },
  setItem(key: string, value: string) { values.set(key, String(value)); },
  removeItem(key: string) { values.delete(key); },
  clear() { values.clear(); },
  key(index: number) { return [...values.keys()][index] ?? null; },
  get length() { return values.size; }
};

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: memoryStorage
});

const { resolveHeaderSubtle, loadBranchNameById } = await import('./headerSubtitleService');

beforeEach(() => {
  memoryStorage.clear();
});

describe('resolveHeaderSubtle', () => {
  test('returns branch name for member portal users when branch is assigned', () => {
    expect(
      resolveHeaderSubtle({
        churchSubtleTitle: 'Grace Cathedral',
        branchName: 'Living Waters Sanctuary',
        activeConsole: 'member',
        inPortal: true,
        isAuthenticated: true,
        isSuperAdmin: false
      })
    ).toBe('Living Waters Sanctuary');
  });

  test('returns branch name for super admin while browsing the member portal', () => {
    expect(
      resolveHeaderSubtle({
        churchSubtleTitle: 'Grace Cathedral',
        branchName: 'Grace Cathedral (Main Campus)',
        activeConsole: 'member',
        inPortal: true,
        isAuthenticated: true,
        isSuperAdmin: true
      })
    ).toBe('Grace Cathedral (Main Campus)');
  });

  test('returns branch name for branch admins across admin, finance, and leader consoles', () => {
    for (const activeConsole of ['admin', 'finance', 'leader'] as const) {
      expect(
        resolveHeaderSubtle({
          churchSubtleTitle: 'Grace Cathedral',
          branchName: 'New Hope Community Chapel',
          activeConsole,
          inPortal: true,
          isAuthenticated: true,
          isSuperAdmin: false
        })
      ).toBe('New Hope Community Chapel');
    }
  });

  test('preserves church-wide subtle title for super admin outside member portal', () => {
    for (const activeConsole of ['admin', 'finance', 'leader'] as const) {
      expect(
        resolveHeaderSubtle({
          churchSubtleTitle: 'Grace Cathedral HQ',
          branchName: 'Grace Cathedral (Main Campus)',
          activeConsole,
          inPortal: true,
          isAuthenticated: true,
          isSuperAdmin: true
        })
      ).toBe('Grace Cathedral HQ');
    }

    expect(
      resolveHeaderSubtle({
        churchSubtleTitle: 'Grace Cathedral HQ',
        branchName: 'Grace Cathedral (Main Campus)',
        activeConsole: 'member',
        inPortal: false,
        isAuthenticated: true,
        isSuperAdmin: true
      })
    ).toBe('Grace Cathedral HQ');
  });

  test('falls back to church subtle title when unauthenticated or branch name is missing', () => {
    expect(
      resolveHeaderSubtle({
        churchSubtleTitle: 'Grace Cathedral',
        branchName: 'Living Waters Sanctuary',
        activeConsole: 'member',
        inPortal: false,
        isAuthenticated: false,
        isSuperAdmin: false
      })
    ).toBe('Grace Cathedral');

    expect(
      resolveHeaderSubtle({
        churchSubtleTitle: 'Grace Cathedral',
        branchName: null,
        activeConsole: 'admin',
        inPortal: true,
        isAuthenticated: true,
        isSuperAdmin: false
      })
    ).toBe('Grace Cathedral');
  });
});

describe('loadBranchNameById', () => {
  test('loads matching branch name from church_branches and returns null for missing ids', async () => {
    expect(await loadBranchNameById('branch-2')).toBe('Living Waters Sanctuary');
    expect(await loadBranchNameById('non-existent-branch')).toBeNull();
    expect(await loadBranchNameById('')).toBeNull();
  });
});
