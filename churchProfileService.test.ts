import { beforeEach, describe, expect, test } from 'bun:test';

const values = new Map<string, string>();
let forceQuotaError = false;

const memoryStorage = {
  getItem(key: string) {
    return values.get(key) ?? null;
  },
  setItem(key: string, value: string) {
    if (forceQuotaError) {
      const err: any = new Error('Storage quota exceeded');
      err.name = 'QuotaExceededError';
      throw err;
    }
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

const {
  DEFAULT_CHURCH_PROFILE,
  getChurchProfile,
  optimizeChurchLogoFile,
  sanitizeChurchLogoUrl,
  sanitizeSvgDataUrl,
  saveChurchProfile
} = await import('./churchProfileService');

beforeEach(() => {
  forceQuotaError = false;
  memoryStorage.clear();
});

describe('churchProfileService logo upload and persistence', () => {
  test('sanitizeChurchLogoUrl accepts https, relative paths, and image data URLs while rejecting unsafe schemes', () => {
    expect(sanitizeChurchLogoUrl('https://example.org/logo.png')).toBe('https://example.org/logo.png');
    expect(sanitizeChurchLogoUrl('/assets/logo.png')).toBe('/assets/logo.png');
    expect(sanitizeChurchLogoUrl('data:image/png;base64,iVBORw0KGgo=')).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(sanitizeChurchLogoUrl('javascript:alert(1)')).toBe('');
    expect(sanitizeChurchLogoUrl('data:text/html;base64,PGgxPkZha2U8L2gxPg==')).toBe('');
  });

  test('sanitizeSvgDataUrl strips scripts and event handlers cleanly', () => {
    const dirtySvg =
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><circle cx="10" cy="10" r="8"/></svg>';
    const encoded = sanitizeSvgDataUrl(dirtySvg);
    expect(encoded.startsWith('data:image/svg+xml;base64,')).toBe(true);
    const decoded = Buffer.from(encoded.slice('data:image/svg+xml;base64,'.length), 'base64').toString('utf8');
    expect(decoded).toContain('<circle');
    expect(decoded.toLowerCase()).not.toContain('<script');
    expect(decoded.toLowerCase()).not.toContain('onload');
  });

  test('optimizeChurchLogoFile rejects invalid or oversized files and processes valid PNG/SVG uploads', async () => {
    const badFile = new File(['plain text'], 'notes.txt', { type: 'text/plain' });
    await expect(optimizeChurchLogoFile(badFile)).rejects.toThrow(/valid image file/i);

    const bigBytes = new Uint8Array(10 * 1024 * 1024 + 10);
    const oversizedFile = new File([bigBytes], 'huge.png', { type: 'image/png' });
    await expect(optimizeChurchLogoFile(oversizedFile)).rejects.toThrow(/less than 10MB/i);

    const svgFile = new File(
      ['<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64"/></svg>'],
      'logo.svg',
      { type: 'image/svg+xml' }
    );
    const svgResult = await optimizeChurchLogoFile(svgFile);
    expect(svgResult.dataUrl.startsWith('data:image/svg+xml;base64,')).toBe(true);

    const tinyPng = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'logo.png', {
      type: 'image/png'
    });
    const pngResult = await optimizeChurchLogoFile(tinyPng);
    expect(pngResult.dataUrl.startsWith('data:image/png;base64,')).toBe(true);
  });

  test('saveChurchProfile persists uploaded logo and throws explicit QuotaExceededError instead of failing silently', () => {
    const dataLogo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    saveChurchProfile({
      ...DEFAULT_CHURCH_PROFILE,
      logo_url: dataLogo
    });

    const loaded = getChurchProfile();
    expect(loaded.logo_url).toBe(dataLogo);

    forceQuotaError = true;
    expect(() =>
      saveChurchProfile({
        ...DEFAULT_CHURCH_PROFILE,
        logo_url: dataLogo
      })
    ).toThrow(/storage is full/i);
  });
});
