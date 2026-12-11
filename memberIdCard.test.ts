import { describe, expect, test } from 'bun:test';
import {
  buildBarcodeModules,
  buildMemberCardNumber,
  buildMemberIdCardPrintHtml,
  buildMemberIdCardViewModel,
  CR80_DIMENSIONS,
  escapeHtml,
  sanitizeCardImageUrl
} from './memberIdCard';
import type { ChurchBranch, ChurchProfile, District, Profile } from './types';

const sampleChurchProfile: ChurchProfile = {
  name: 'Faith Harvest Bible Church',
  subtle_title: 'Faith Harvest Sanctuary',
  senior_pastor: 'Rev. Samuel Kamara',
  phone: '+232 76 555 010',
  email: 'office@faithharvest.org',
  address: '14 Sanctuary Road',
  city: 'Freetown',
  state_country: 'Western Area, Sierra Leone',
  logo_url: 'https://cdn.example.org/logo.png',
  latitude: 8.48,
  longitude: -13.23,
  service_times: ['Sunday 9:00 AM']
};

const sampleDistrict: District = {
  id: 'dist-west',
  name: 'Western Urban District',
  region: 'Western Area',
  country: 'Sierra Leone'
};

const sampleBranch: ChurchBranch = {
  id: 'br-central',
  district_id: 'dist-west',
  name: 'Central Cathedral Branch',
  code: 'CCB-01',
  address: '14 Sanctuary Road',
  city: 'Freetown',
  state: 'Western Area',
  phone: '+232 76 555 011',
  email: 'central@faithharvest.org',
  pastor_name: 'Pastor Grace Conteh',
  is_main_branch: true
};

const sampleProfile: Profile = {
  id: 'usr-98ab12cd-0001',
  branch_id: 'br-central',
  first_name: 'Miriam',
  last_name: 'Koroma',
  email: 'miriam.koroma@example.org',
  phone: '+232 78 123 456',
  primary_role: 'leader',
  membership_status: 'active',
  membership_date: '2021-04-12',
  created_at: '2021-04-12T08:00:00Z',
  is_baptized: true,
  baptism_date: '2021-06-20',
  avatar_url: 'https://cdn.example.org/miriam.jpg'
};

describe('CR80 Standard Member ID Card', () => {
  test('enforces ISO/IEC 7810 ID-1 (CR80) physical dimensions and aspect ratios', () => {
    expect(CR80_DIMENSIONS.widthMm).toBe(85.6);
    expect(CR80_DIMENSIONS.heightMm).toBe(53.98);
    expect(CR80_DIMENSIONS.widthInches).toBe(3.375);
    expect(CR80_DIMENSIONS.heightInches).toBe(2.125);
    expect(CR80_DIMENSIONS.landscapeAspectRatio).toBeCloseTo(1.58577, 4);
    expect(CR80_DIMENSIONS.portraitAspectRatio).toBeCloseTo(0.6306, 4);
  });

  test('builds complete Front & Back view model with real church, branch, district, and milestone details', () => {
    const card = buildMemberIdCardViewModel({
      profile: sampleProfile,
      churchProfile: sampleChurchProfile,
      branch: sampleBranch,
      district: sampleDistrict,
      departments: ['Choir & Worship (Leader)', 'Hospitality Team'],
      now: new Date('2026-12-11T10:00:00Z')
    });

    expect(card.fullName).toBe('Miriam Koroma');
    expect(card.initials).toBe('MK');
    expect(card.memberIdCode).toBe(buildMemberCardNumber(sampleChurchProfile.name, sampleProfile.id));
    expect(card.memberIdCode).toMatch(/^FHBC-MEM-/);
    expect(card.branchName).toBe('Central Cathedral Branch');
    expect(card.branchCode).toBe('CCB-01');
    expect(card.districtName).toBe('Western Urban District');
    expect(card.roleLabel).toBe('Leader');
    expect(card.statusLabel).toBe('Active');
    expect(card.isActiveMember).toBe(true);
    expect(card.primaryMinistry).toBe('Choir & Worship (Leader)');
    expect(card.allMinistriesLabel).toBe('Choir & Worship (Leader), Hospitality Team');
    expect(card.baptismLabel).toContain('Baptized');
    expect(card.authorizedSignatory).toBe('Pastor Grace Conteh');
    expect(card.validThruLabel).toBe('Dec 2028');
    expect(card.verificationUrl).toContain(encodeURIComponent(sampleProfile.id));
  });

  test('never falls back to hardcoded placeholder emails when profile contact fields are absent', () => {
    const minimalProfile: Profile = {
      ...sampleProfile,
      email: '',
      phone: '',
      is_baptized: false,
      baptism_date: undefined
    };
    const card = buildMemberIdCardViewModel({
      profile: minimalProfile,
      churchProfile: sampleChurchProfile
    });

    expect(card.memberEmail).toBe('Not recorded');
    expect(card.memberPhone).toBe('Not recorded');
    expect(card.baptismLabel).toBe('Not recorded');
    expect(card.primaryMinistry).toBe('General Congregation');
  });

  test('sanitizes unsafe URLs and escapes HTML special characters for print output', () => {
    expect(sanitizeCardImageUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeCardImageUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeCardImageUrl('https://cdn.example.org/photo.jpg')).toBe('https://cdn.example.org/photo.jpg');
    expect(sanitizeCardImageUrl('/assets/church.png')).toBe('/assets/church.png');
    expect(escapeHtml('<script>alert("xss")</script>')).toBe('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
  });

  test('generates deterministic barcode modules from member card number', () => {
    const a = buildBarcodeModules('FHBC-MEM-1234ABCD');
    const b = buildBarcodeModules('FHBC-MEM-1234ABCD');
    const c = buildBarcodeModules('FHBC-MEM-9999ZZZZ');
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(10);
    expect(a).not.toEqual(c);
  });

  test('renders exact CR80 physical dimensions for both Landscape and Portrait print modes', () => {
    const card = buildMemberIdCardViewModel({
      profile: {
        ...sampleProfile,
        first_name: 'Miriam <Admin>'
      },
      churchProfile: sampleChurchProfile,
      branch: sampleBranch,
      district: sampleDistrict,
      departments: ['Choir']
    });

    const landscapePrint = buildMemberIdCardPrintHtml({
      card,
      orientation: 'landscape',
      printMode: 'cr80_card',
      qrSvgMarkup: '<svg viewBox="0 0 21 21"><rect width="21" height="21"/></svg>'
    });
    expect(landscapePrint).toContain('@page { size: 85.6mm 53.98mm; margin: 0; }');
    expect(landscapePrint).toContain('width: 85.6mm');
    expect(landscapePrint).toContain('height: 53.98mm');
    expect(landscapePrint).toContain('cr80-front cr80-landscape');
    expect(landscapePrint).toContain('cr80-back cr80-landscape');
    expect(landscapePrint).toContain('Miriam &lt;Admin&gt; Koroma');
    expect(landscapePrint).not.toContain('Miriam <Admin>');

    const portraitPrint = buildMemberIdCardPrintHtml({
      card,
      orientation: 'portrait',
      printMode: 'cr80_card',
      qrSvgMarkup: '<svg viewBox="0 0 21 21"><script>evil()</script><rect width="21" height="21"/></svg>'
    });
    expect(portraitPrint).toContain('@page { size: 53.98mm 85.6mm; margin: 0; }');
    expect(portraitPrint).toContain('width: 53.98mm');
    expect(portraitPrint).toContain('height: 85.6mm');
    expect(portraitPrint).toContain('cr80-front cr80-portrait');
    expect(portraitPrint).toContain('cr80-back cr80-portrait');
    expect(portraitPrint).not.toContain('<script>evil()</script>');

    const cutoutPrint = buildMemberIdCardPrintHtml({
      card,
      orientation: 'portrait',
      printMode: 'a4_cutout'
    });
    expect(cutoutPrint).toContain('@page { size: A4 portrait; margin: 12mm; }');
    expect(cutoutPrint).toContain('FRONT SIDE (53.98 × 85.6 mm)');
    expect(cutoutPrint).toContain('BACK SIDE (53.98 × 85.6 mm)');
  });
});
