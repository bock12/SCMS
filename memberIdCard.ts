import type { ChurchBranch, ChurchProfile, District, Profile } from './types';

export type IdCardOrientation = 'landscape' | 'portrait';
export type IdCardPrintMode = 'cr80_card' | 'a4_cutout';

export const CR80_DIMENSIONS = {
  widthMm: 85.6,
  heightMm: 53.98,
  widthInches: 3.375,
  heightInches: 2.125,
  cornerRadiusMm: 3.18,
  landscapeAspectRatio: 85.6 / 53.98,
  portraitAspectRatio: 53.98 / 85.6
} as const;

export interface MemberIdCardViewModel {
  memberIdCode: string;
  fullName: string;
  initials: string;
  roleLabel: string;
  statusLabel: string;
  isActiveMember: boolean;
  avatarUrl: string | null;
  churchName: string;
  churchSubtitle: string;
  churchLogoUrl: string | null;
  branchName: string;
  branchCode: string | null;
  districtName: string;
  memberSinceLabel: string;
  issuedLabel: string;
  validThruLabel: string;
  primaryMinistry: string;
  allMinistriesLabel: string;
  baptismLabel: string;
  memberPhone: string;
  memberEmail: string;
  churchAddress: string;
  churchPhone: string;
  churchEmail: string;
  churchWebsite: string;
  authorizedSignatory: string;
  verificationUrl: string;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeCardImageUrl(url?: string | null): string | null {
  const trimmed = typeof url === 'string' ? url.trim() : '';
  if (!trimmed) return null;
  if (/^(https?:\/\/|\/(?!\/)|data:image\/(?:png|jpeg|jpg|webp|gif);base64,)/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function buildChurchPrefix(churchName?: string | null): string {
  const words = (churchName || 'FaithConnect')
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) {
    return words
      .slice(0, 4)
      .map(w => w[0].toUpperCase())
      .join('');
  }
  const single = (words[0] || 'FC').toUpperCase();
  return single.slice(0, 4) || 'FC';
}

export function buildMemberCardNumber(churchName?: string | null, profileId?: string | null): string {
  const prefix = buildChurchPrefix(churchName);
  const cleanId = (profileId || '10240000')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase();
  const suffix = (cleanId.slice(0, 8) || '10240000').padEnd(6, '0');
  return `${prefix}-MEM-${suffix}`;
}

export function formatCardDate(rawDate?: string | null, fallback = 'Not recorded'): string {
  const trimmed = typeof rawDate === 'string' ? rawDate.trim() : '';
  if (!trimmed) return fallback;
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return trimmed;
  return new Date(parsed).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}

export function buildMemberIdCardViewModel(params: {
  profile: Profile | null;
  churchProfile: ChurchProfile;
  branch?: ChurchBranch | null;
  district?: District | null;
  departments?: string[];
  now?: Date;
}): MemberIdCardViewModel {
  const { profile, churchProfile, branch, district, departments = [], now = new Date() } = params;

  const firstName = (profile?.first_name || 'Church').trim();
  const lastName = (profile?.last_name || 'Member').trim();
  const fullName = `${firstName} ${lastName}`.trim();
  const initials = `${firstName[0] || 'C'}${lastName[0] || 'M'}`.toUpperCase();

  const churchName = (churchProfile.name || churchProfile.subtle_title || 'Faith Harvest Bible Church').trim();
  const churchSubtitle = (churchProfile.subtle_title || 'Official Membership Credential').trim();
  const branchName = (branch?.name || churchProfile.subtle_title || churchName).trim();
  const districtName = (district?.name || branch?.district_name || 'General Assembly').trim();

  const rawRole = (profile?.primary_role || 'member').replace(/_/g, ' ').trim();
  const roleLabel =
    rawRole.toLowerCase() === 'member'
      ? 'Covenant Member'
      : rawRole.replace(/\b\w/g, ch => ch.toUpperCase());

  const rawStatus = (profile?.membership_status || 'active').toLowerCase();
  const isActiveMember = rawStatus === 'active';
  const statusLabel = rawStatus.replace(/_/g, ' ').replace(/\b\w/g, ch => ch.toUpperCase());

  const memberIdCode = buildMemberCardNumber(churchName, profile?.id);

  const rawJoinedDate = profile?.membership_date || (profile?.created_at ? profile.created_at.slice(0, 10) : '');
  const memberSinceLabel = formatCardDate(rawJoinedDate, String(now.getFullYear()));

  const issuedYear = now.getFullYear();
  const issuedMonth = now.toLocaleDateString('en-US', { month: 'short' });
  const issuedLabel = `${issuedMonth} ${issuedYear}`;
  const validThruLabel = `Dec ${issuedYear + 2}`;

  const cleanDepartments = departments.map(d => d.trim()).filter(Boolean);
  const primaryMinistry = cleanDepartments[0] || 'General Congregation';
  const allMinistriesLabel =
    cleanDepartments.length > 0 ? cleanDepartments.slice(0, 3).join(', ') : 'General Congregation';

  const baptismLabel = profile?.is_baptized
    ? profile.baptism_date
      ? `Baptized (${formatCardDate(profile.baptism_date)})`
      : 'Baptized'
    : 'Not recorded';

  const branchAddressParts = [branch?.address, branch?.city, branch?.state_or_region || branch?.state]
    .map(p => (p || '').trim())
    .filter(Boolean);
  const churchAddressParts = [churchProfile.address, churchProfile.city, churchProfile.state_country]
    .map(p => (p || '').trim())
    .filter(Boolean);
  const churchAddress =
    (branchAddressParts.length > 0 ? branchAddressParts : churchAddressParts).join(', ') ||
    'Main Sanctuary Office';

  const churchPhone = (branch?.phone || churchProfile.phone || 'Contact Church Office').trim();
  const churchEmail = (branch?.email || churchProfile.email || 'office@church.org').trim();
  const churchWebsite = (churchProfile.website || '').trim();
  const authorizedSignatory = (branch?.pastor_name || churchProfile.senior_pastor || 'Senior Pastor').trim();

  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://faithconnect.church';
  const verificationUrl = `${origin}/#/verify-member?id=${encodeURIComponent(profile?.id || memberIdCode)}&code=${encodeURIComponent(memberIdCode)}`;

  return {
    memberIdCode,
    fullName,
    initials,
    roleLabel,
    statusLabel,
    isActiveMember,
    avatarUrl: sanitizeCardImageUrl(profile?.avatar_url),
    churchName,
    churchSubtitle,
    churchLogoUrl: sanitizeCardImageUrl(churchProfile.logo_url),
    branchName,
    branchCode: branch?.code ? branch.code.trim().toUpperCase() : null,
    districtName,
    memberSinceLabel,
    issuedLabel,
    validThruLabel,
    primaryMinistry,
    allMinistriesLabel,
    baptismLabel,
    memberPhone: (profile?.phone || '').trim() || 'Not recorded',
    memberEmail: (profile?.email || '').trim() || 'Not recorded',
    churchAddress,
    churchPhone,
    churchEmail,
    churchWebsite,
    authorizedSignatory,
    verificationUrl
  };
}

/**
 * Generates deterministic bar widths for a Code-128-style verification barcode SVG.
 */
export function buildBarcodeModules(code: string): Array<{ x: number; width: number }> {
  const normalized = (code || 'FHBC-MEM-0000').toUpperCase();
  const bars: Array<{ x: number; width: number }> = [];
  let cursor = 0;

  // Start guard pattern
  bars.push({ x: cursor, width: 2 });
  cursor += 3;
  bars.push({ x: cursor, width: 1 });
  cursor += 3;

  for (let i = 0; i < normalized.length; i += 1) {
    const charCode = normalized.charCodeAt(i);
    const w1 = (charCode % 3) + 1;
    const g1 = ((charCode >> 2) % 2) + 1;
    const w2 = ((charCode >> 3) % 3) + 1;
    const g2 = ((charCode >> 5) % 2) + 1;
    bars.push({ x: cursor, width: w1 });
    cursor += w1 + g1;
    bars.push({ x: cursor, width: w2 });
    cursor += w2 + g2;
  }

  // Stop guard pattern
  bars.push({ x: cursor, width: 1 });
  cursor += 2;
  bars.push({ x: cursor, width: 2 });

  return bars;
}

export function buildBarcodeSvgMarkup(code: string, className = ''): string {
  const bars = buildBarcodeModules(code);
  const last = bars[bars.length - 1];
  const totalWidth = last ? last.x + last.width : 100;
  const rects = bars
    .map(bar => `<rect x="${bar.x}" y="0" width="${bar.width}" height="24" fill="currentColor" />`)
    .join('');
  return `<svg viewBox="0 0 ${totalWidth} 24" preserveAspectRatio="none" class="${escapeHtml(className)}" aria-hidden="true">${rects}</svg>`;
}

export function buildMemberIdCardPrintHtml(params: {
  card: MemberIdCardViewModel;
  orientation: IdCardOrientation;
  printMode: IdCardPrintMode;
  qrSvgMarkup?: string | null;
}): string {
  const { card, orientation, printMode, qrSvgMarkup } = params;
  const isPortrait = orientation === 'portrait';
  const widthMm = isPortrait ? CR80_DIMENSIONS.heightMm : CR80_DIMENSIONS.widthMm;
  const heightMm = isPortrait ? CR80_DIMENSIONS.widthMm : CR80_DIMENSIONS.heightMm;

  const pageCss =
    printMode === 'cr80_card'
      ? `@page { size: ${widthMm}mm ${heightMm}mm; margin: 0; }`
      : `@page { size: A4 portrait; margin: 12mm; }`;

  const safeQrHtml =
    qrSvgMarkup && qrSvgMarkup.trim().startsWith('<svg')
      ? qrSvgMarkup.replace(/<script[\s\S]*?<\/script>/gi, '')
      : `<div style="font-family:monospace;font-size:5.5pt;font-weight:700;text-align:center;color:#091d38;padding:1mm;">${escapeHtml(card.memberIdCode)}</div>`;

  const barcodeSvg = buildBarcodeSvgMarkup(card.memberIdCode, 'barcode-svg');

  const frontLogoHtml = card.churchLogoUrl
    ? `<img src="${escapeHtml(card.churchLogoUrl)}" alt="" />`
    : `<span class="logo-fallback">${escapeHtml(buildChurchPrefix(card.churchName).slice(0, 2))}</span>`;

  const avatarHtml = card.avatarUrl
    ? `<img src="${escapeHtml(card.avatarUrl)}" alt="${escapeHtml(card.fullName)}" />`
    : `<span class="avatar-initials">${escapeHtml(card.initials)}</span>`;

  const statusPillColor = card.isActiveMember ? '#34d399' : '#fbbf24';

  const landscapeFrontHtml = `
    <div class="cr80-card cr80-front cr80-landscape">
      <div class="l-front-header">
        <div class="header-brand">
          <div class="church-logo">${frontLogoHtml}</div>
          <div class="brand-text">
            <div class="church-title">${escapeHtml(card.churchName)}</div>
            <div class="church-branch">${escapeHtml(card.branchName)} · ${escapeHtml(card.districtName)}</div>
          </div>
        </div>
        <div class="credential-badge">MEMBER ID</div>
      </div>

      <div class="l-front-body">
        <div class="l-photo-col">
          <div class="photo-frame">${avatarHtml}</div>
          <div class="standing-line" style="color:${card.isActiveMember ? '#047857' : '#b45309'}">
            ${escapeHtml(card.statusLabel)}
          </div>
        </div>
        <div class="l-info-col">
          <div class="role-kicker">${escapeHtml(card.roleLabel)}</div>
          <div class="member-name">${escapeHtml(card.fullName)}</div>
          <div class="spec-grid">
            <div class="spec-cell">
              <span class="spec-label">Member ID No.</span>
              <span class="spec-val mono">${escapeHtml(card.memberIdCode)}</span>
            </div>
            <div class="spec-cell">
              <span class="spec-label">Member Since</span>
              <span class="spec-val">${escapeHtml(card.memberSinceLabel)}</span>
            </div>
            <div class="spec-cell">
              <span class="spec-label">Ministry / Dept</span>
              <span class="spec-val">${escapeHtml(card.primaryMinistry)}</span>
            </div>
            <div class="spec-cell">
              <span class="spec-label">Valid Thru</span>
              <span class="spec-val">${escapeHtml(card.validThruLabel)}</span>
            </div>
          </div>
        </div>
      </div>

      <div class="l-front-footer">
        <span>${escapeHtml(card.branchCode ? `Branch Code: ${card.branchCode}` : card.branchName)}</span>
        <span>Issued ${escapeHtml(card.issuedLabel)}</span>
      </div>
    </div>
  `;

  const landscapeBackHtml = `
    <div class="cr80-card cr80-back cr80-landscape">
      <div class="back-strip">
        <span class="back-strip-label">COVENANT CREDENTIAL · VERIFY</span>
        <div class="back-strip-barcode">${barcodeSvg}</div>
      </div>

      <div class="l-back-body">
        <div class="l-back-details">
          <div class="back-row">
            <span class="back-lbl">Water Baptism</span>
            <span class="back-val">${escapeHtml(card.baptismLabel)}</span>
          </div>
          <div class="back-row">
            <span class="back-lbl">Ministries</span>
            <span class="back-val">${escapeHtml(card.allMinistriesLabel)}</span>
          </div>
          <div class="back-row">
            <span class="back-lbl">Member Contact</span>
            <span class="back-val mono">${escapeHtml(card.memberPhone)} · ${escapeHtml(card.memberEmail)}</span>
          </div>
          <div class="back-row">
            <span class="back-lbl">Church Office</span>
            <span class="back-val">${escapeHtml(card.churchAddress)}</span>
          </div>
          <div class="back-row">
            <span class="back-lbl">Hotline &amp; Email</span>
            <span class="back-val mono">${escapeHtml(card.churchPhone)} · ${escapeHtml(card.churchEmail)}</span>
          </div>
        </div>
        <div class="l-back-qr">
          <div class="qr-box">${safeQrHtml}</div>
          <div class="qr-caption">Scan to verify</div>
          <div class="qr-serial">${escapeHtml(card.memberIdCode)}</div>
        </div>
      </div>

      <div class="l-back-footer">
        <div class="sig-block">
          <div class="sig-name">${escapeHtml(card.authorizedSignatory)}</div>
          <div class="sig-role">Authorized Signatory</div>
        </div>
        <div class="return-notice">
          Official property of ${escapeHtml(card.churchName)}. Present for sanctuary entry, communion &amp; governance. If found, please return to the church office.
        </div>
      </div>
    </div>
  `;

  const portraitFrontHtml = `
    <div class="cr80-card cr80-front cr80-portrait">
      <div class="p-front-header">
        <div class="church-logo p-logo">${frontLogoHtml}</div>
        <div class="p-church-title">${escapeHtml(card.churchName)}</div>
        <div class="p-church-branch">${escapeHtml(card.branchName)} · ${escapeHtml(card.districtName)}</div>
        <div class="p-cred-tag">OFFICIAL MEMBER CREDENTIAL</div>
      </div>

      <div class="p-front-body">
        <div class="p-photo-frame">${avatarHtml}</div>
        <div class="p-role-kicker">${escapeHtml(card.roleLabel)}</div>
        <div class="p-member-name">${escapeHtml(card.fullName)}</div>
        <div class="p-standing" style="color:${card.isActiveMember ? '#047857' : '#b45309'}">
          ● ${escapeHtml(card.statusLabel)} Standing
        </div>

        <div class="p-spec-grid">
          <div class="spec-cell">
            <span class="spec-label">Member ID</span>
            <span class="spec-val mono">${escapeHtml(card.memberIdCode)}</span>
          </div>
          <div class="spec-cell">
            <span class="spec-label">Member Since</span>
            <span class="spec-val">${escapeHtml(card.memberSinceLabel)}</span>
          </div>
          <div class="spec-cell">
            <span class="spec-label">Ministry / Dept</span>
            <span class="spec-val">${escapeHtml(card.primaryMinistry)}</span>
          </div>
          <div class="spec-cell">
            <span class="spec-label">Valid Thru</span>
            <span class="spec-val">${escapeHtml(card.validThruLabel)}</span>
          </div>
        </div>
      </div>

      <div class="p-front-footer">
        <span>${escapeHtml(card.branchCode ? `Code: ${card.branchCode}` : card.branchName)}</span>
        <span style="color:${statusPillColor}">Issued ${escapeHtml(card.issuedLabel)}</span>
      </div>
    </div>
  `;

  const portraitBackHtml = `
    <div class="cr80-card cr80-back cr80-portrait">
      <div class="back-strip p-strip">
        <div class="back-strip-barcode p-barcode">${barcodeSvg}</div>
        <span class="p-barcode-num">${escapeHtml(card.memberIdCode)}</span>
      </div>

      <div class="p-back-body">
        <div class="p-qr-row">
          <div class="qr-box p-qr-box">${safeQrHtml}</div>
          <div class="p-qr-meta">
            <div class="p-qr-head">Verification Scan</div>
            <div class="p-qr-sub">Scan QR to confirm active covenant membership &amp; ministry standing.</div>
            <div class="p-qr-baptism"><strong>Baptism:</strong> ${escapeHtml(card.baptismLabel)}</div>
          </div>
        </div>

        <div class="p-back-rows">
          <div class="back-row">
            <span class="back-lbl">Ministries</span>
            <span class="back-val">${escapeHtml(card.allMinistriesLabel)}</span>
          </div>
          <div class="back-row">
            <span class="back-lbl">Phone &amp; Email</span>
            <span class="back-val mono">${escapeHtml(card.memberPhone)} · ${escapeHtml(card.memberEmail)}</span>
          </div>
          <div class="back-row">
            <span class="back-lbl">Church Address</span>
            <span class="back-val">${escapeHtml(card.churchAddress)}</span>
          </div>
          <div class="back-row">
            <span class="back-lbl">Sanctuary Office</span>
            <span class="back-val mono">${escapeHtml(card.churchPhone)} · ${escapeHtml(card.churchEmail)}</span>
          </div>
        </div>

        <div class="p-back-footer">
          <div class="sig-block p-sig">
            <div class="sig-name">${escapeHtml(card.authorizedSignatory)}</div>
            <div class="sig-role">Authorized Signatory</div>
          </div>
          <div class="return-notice p-notice">
            Property of ${escapeHtml(card.churchName)}. Present for sanctuary check-in &amp; communion. If found, return to church office.
          </div>
        </div>
      </div>
    </div>
  `;

  const frontCard = isPortrait ? portraitFrontHtml : landscapeFrontHtml;
  const backCard = isPortrait ? portraitBackHtml : landscapeBackHtml;

  const contentMarkup =
    printMode === 'cr80_card'
      ? `<div class="cr80-page">${frontCard}</div><div class="cr80-page">${backCard}</div>`
      : `
        <div class="cutout-header">
          <strong>${escapeHtml(card.churchName)} — CR80 Member Credential Cutout Sheet</strong>
          <span>Standard ISO/IEC 7810 ID-1 (${widthMm} × ${heightMm} mm) · ${escapeHtml(card.fullName)}</span>
        </div>
        <div class="cutout-grid ${isPortrait ? 'cutout-portrait' : 'cutout-landscape'}">
          <div class="cutout-slot">
            <div class="cutout-label">FRONT SIDE (${widthMm} × ${heightMm} mm)</div>
            <div class="crop-frame">${frontCard}</div>
          </div>
          <div class="cutout-slot">
            <div class="cutout-label">BACK SIDE (${widthMm} × ${heightMm} mm)</div>
            <div class="crop-frame">${backCard}</div>
          </div>
        </div>
      `;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>CR80 Member ID Card - ${escapeHtml(card.fullName)}</title>
  <style>
    ${pageCss}
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body {
      margin: 0;
      padding: ${printMode === 'cr80_card' ? '0' : '4mm'};
      font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background: #ffffff;
      color: #0f172a;
    }
    .cr80-page {
      width: ${widthMm}mm;
      height: ${heightMm}mm;
      page-break-after: always;
      break-after: page;
      overflow: hidden;
    }
    .cr80-page:last-child { page-break-after: auto; break-after: auto; }
    .cutout-header {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      border-bottom: 0.3mm solid #cbd5e1;
      padding-bottom: 2.5mm;
      margin-bottom: 6mm;
      font-size: 8.5pt;
      color: #334155;
    }
    .cutout-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 10mm;
      justify-content: center;
      align-items: flex-start;
    }
    .cutout-slot { display: flex; flex-direction: column; align-items: center; gap: 2mm; }
    .cutout-label { font-size: 7pt; font-weight: 700; letter-spacing: 0.08em; color: #475569; text-transform: uppercase; }
    .crop-frame {
      padding: 1.5mm;
      border: 0.25mm dashed #94a3b8;
      border-radius: ${CR80_DIMENSIONS.cornerRadiusMm + 1}mm;
    }

    .cr80-card {
      width: ${widthMm}mm;
      height: ${heightMm}mm;
      border-radius: ${printMode === 'cr80_card' ? '0' : `${CR80_DIMENSIONS.cornerRadiusMm}mm`};
      overflow: hidden;
      background: #ffffff;
      border: ${printMode === 'cr80_card' ? '0' : '0.25mm solid #cbd5e1'};
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      position: relative;
    }

    .l-front-header {
      background: linear-gradient(135deg, #091d38 0%, #102c55 100%);
      border-bottom: 0.65mm solid #c9984c;
      color: #ffffff;
      padding: 2.4mm 3.4mm;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 2mm;
    }
    .header-brand { display: flex; align-items: center; gap: 2.2mm; min-width: 0; }
    .church-logo {
      width: 6.8mm;
      height: 6.8mm;
      border-radius: 1.4mm;
      background: rgba(255,255,255,0.12);
      border: 0.25mm solid rgba(201,152,76,0.65);
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .church-logo img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .logo-fallback { color: #e8c682; font-size: 6.5pt; font-weight: 800; }
    .brand-text { min-width: 0; }
    .church-title { font-size: 7.4pt; font-weight: 800; letter-spacing: 0.02em; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .church-branch { font-size: 5.5pt; color: #cbd5e1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 0.2mm; }
    .credential-badge { font-size: 5.4pt; font-weight: 800; letter-spacing: 0.1em; color: #e8c682; white-space: nowrap; flex-shrink: 0; }

    .l-front-body {
      flex: 1;
      padding: 2.6mm 3.4mm 2mm;
      display: flex;
      gap: 3mm;
      align-items: stretch;
      background: linear-gradient(180deg, #ffffff 0%, #f8fafc 100%);
      min-height: 0;
    }
    .l-photo-col { width: 18.5mm; flex-shrink: 0; display: flex; flex-direction: column; align-items: center; gap: 1mm; }
    .photo-frame {
      width: 18.5mm;
      height: 22.5mm;
      border-radius: 1.5mm;
      border: 0.35mm solid #cbd5e1;
      background: #e2e8f0;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .photo-frame img, .p-photo-frame img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .avatar-initials { font-size: 11pt; font-weight: 800; color: #102c55; }
    .standing-line { font-size: 5.2pt; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; text-align: center; }

    .l-info-col { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center; }
    .role-kicker { font-size: 5.6pt; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: #961a26; }
    .member-name { font-size: 10pt; font-weight: 800; color: #091d38; line-height: 1.15; margin: 0.4mm 0 1.6mm; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

    .spec-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 1.3mm 2.2mm;
      border-top: 0.2mm solid #e2e8f0;
      padding-top: 1.4mm;
    }
    .spec-cell { display: flex; flex-direction: column; min-width: 0; }
    .spec-label { font-size: 4.7pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; }
    .spec-val { font-size: 5.9pt; font-weight: 700; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }

    .l-front-footer {
      background: #091d38;
      color: #cbd5e1;
      padding: 1.5mm 3.4mm;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 5.2pt;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }

    .back-strip {
      background: #091d38;
      color: #e8c682;
      padding: 1.6mm 3.4mm;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 2mm;
    }
    .back-strip-label { font-size: 5pt; font-weight: 800; letter-spacing: 0.09em; white-space: nowrap; }
    .back-strip-barcode {
      background: #ffffff;
      color: #091d38;
      padding: 0.7mm 1.5mm;
      border-radius: 0.7mm;
      height: 5.2mm;
      width: 34mm;
      display: flex;
      align-items: center;
    }
    .barcode-svg { width: 100%; height: 100%; display: block; }

    .l-back-body {
      flex: 1;
      padding: 2mm 3.4mm 1.4mm;
      display: grid;
      grid-template-columns: minmax(0, 1fr) 18.5mm;
      gap: 2.5mm;
      align-items: center;
      min-height: 0;
    }
    .l-back-details { display: flex; flex-direction: column; gap: 0.9mm; min-width: 0; }
    .back-row { display: flex; flex-direction: column; border-bottom: 0.15mm solid #edf2f7; padding-bottom: 0.6mm; min-width: 0; }
    .back-row:last-child { border-bottom: 0; padding-bottom: 0; }
    .back-lbl { font-size: 4.5pt; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; }
    .back-val { font-size: 5.4pt; font-weight: 600; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }

    .l-back-qr { display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
    .qr-box {
      width: 15.5mm;
      height: 15.5mm;
      padding: 0.9mm;
      background: #ffffff;
      border: 0.25mm solid #cbd5e1;
      border-radius: 1.2mm;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .qr-box svg { width: 100%; height: 100%; display: block; }
    .qr-caption { font-size: 4.7pt; font-weight: 700; color: #091d38; margin-top: 0.7mm; }
    .qr-serial { font-family: ui-monospace, monospace; font-size: 4.5pt; color: #475569; margin-top: 0.2mm; }

    .l-back-footer {
      background: #f8fafc;
      border-top: 0.2mm solid #e2e8f0;
      padding: 1.4mm 3.4mm;
      display: grid;
      grid-template-columns: 24mm minmax(0, 1fr);
      gap: 2.6mm;
      align-items: center;
    }
    .sig-block { display: flex; flex-direction: column; }
    .sig-name { font-family: Georgia, serif; font-style: italic; font-size: 6pt; color: #091d38; border-bottom: 0.2mm solid #94a3b8; padding-bottom: 0.3mm; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sig-role { font-size: 4.3pt; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; margin-top: 0.3mm; font-weight: 700; }
    .return-notice { font-size: 4.4pt; line-height: 1.28; color: #475569; }

    /* Portrait styles (53.98mm x 85.6mm) */
    .p-front-header {
      background: linear-gradient(155deg, #091d38 0%, #102c55 100%);
      border-bottom: 0.65mm solid #c9984c;
      color: #ffffff;
      padding: 2.8mm 3mm 2.4mm;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .p-logo { width: 7.4mm; height: 7.4mm; margin-bottom: 1.2mm; }
    .p-church-title { font-size: 7.2pt; font-weight: 800; text-transform: uppercase; letter-spacing: 0.02em; line-height: 1.15; }
    .p-church-branch { font-size: 5.2pt; color: #cbd5e1; margin-top: 0.4mm; }
    .p-cred-tag { font-size: 4.8pt; font-weight: 800; letter-spacing: 0.12em; color: #e8c682; margin-top: 1mm; }

    .p-front-body {
      flex: 1;
      padding: 2.8mm 3.4mm 2.2mm;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      background: linear-gradient(180deg, #ffffff 0%, #f8fafc 100%);
      min-height: 0;
    }
    .p-photo-frame {
      width: 21mm;
      height: 25mm;
      border-radius: 1.8mm;
      border: 0.4mm solid #c9984c;
      background: #e2e8f0;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 1.8mm;
    }
    .p-role-kicker { font-size: 5.4pt; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: #961a26; }
    .p-member-name { font-size: 9.5pt; font-weight: 800; color: #091d38; line-height: 1.15; margin: 0.5mm 0 0.7mm; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .p-standing { font-size: 5pt; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; margin-bottom: 2mm; }
    .p-spec-grid {
      width: 100%;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 1.6mm 2mm;
      text-align: left;
      border-top: 0.2mm solid #e2e8f0;
      padding-top: 1.8mm;
    }
    .p-front-footer {
      background: #091d38;
      color: #cbd5e1;
      padding: 1.7mm 3.2mm;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 5pt;
      font-weight: 600;
    }

    .p-strip { flex-direction: column; align-items: stretch; gap: 0.8mm; padding: 2mm 3.2mm 1.4mm; }
    .p-barcode { width: 100%; height: 5.5mm; }
    .p-barcode-num { font-family: ui-monospace, monospace; font-size: 4.8pt; text-align: center; color: #e2e8f0; letter-spacing: 0.1em; }
    .p-back-body {
      flex: 1;
      padding: 2.4mm 3.2mm 2.2mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      min-height: 0;
    }
    .p-qr-row {
      display: grid;
      grid-template-columns: 16.5mm minmax(0, 1fr);
      gap: 2.2mm;
      align-items: center;
      padding-bottom: 1.8mm;
      border-bottom: 0.2mm solid #e2e8f0;
    }
    .p-qr-box { width: 16.5mm; height: 16.5mm; }
    .p-qr-meta { display: flex; flex-direction: column; gap: 0.5mm; min-width: 0; }
    .p-qr-head { font-size: 6pt; font-weight: 800; color: #091d38; }
    .p-qr-sub { font-size: 4.8pt; line-height: 1.25; color: #475569; }
    .p-qr-baptism { font-size: 5pt; color: #0f172a; margin-top: 0.3mm; }
    .p-back-rows { display: flex; flex-direction: column; gap: 1.2mm; margin: 1.6mm 0; }
    .p-back-footer {
      border-top: 0.2mm solid #e2e8f0;
      padding-top: 1.6mm;
      display: flex;
      flex-direction: column;
      gap: 1.4mm;
    }
    .p-sig { max-width: 34mm; }
    .p-notice { font-size: 4.6pt; line-height: 1.3; }
  </style>
</head>
<body>
  ${contentMarkup}
</body>
</html>`;
}
