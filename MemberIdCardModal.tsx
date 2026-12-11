import React, { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Church,
  CreditCard,
  Printer,
  RectangleHorizontal,
  RectangleVertical,
  Scissors,
  ShieldCheck,
  X
} from 'lucide-react';
import { supabase } from './supabaseClient';
import { resolveMemberDataClient } from './supabaseIntegration';
import { getMemberMinistryAffiliations } from './ministryMemberService';
import type { ChurchBranch, ChurchProfile, District, Profile } from './types';
import {
  buildBarcodeModules,
  buildMemberIdCardPrintHtml,
  buildMemberIdCardViewModel,
  CR80_DIMENSIONS,
  type IdCardOrientation,
  type IdCardPrintMode
} from './memberIdCard';

export interface MemberIdCardModalProps {
  open: boolean;
  onClose: () => void;
  profile: Profile | null;
  churchProfile: ChurchProfile;
  departments?: string[];
  branch?: ChurchBranch | null;
  district?: District | null;
  onPrintDocument: (html: string) => void;
}

type CardSideView = 'both' | 'front' | 'back';

const CardBarcode = ({ code, className = '' }: { code: string; className?: string }) => {
  const modules = useMemo(() => buildBarcodeModules(code), [code]);
  const last = modules[modules.length - 1];
  const totalWidth = last ? last.x + last.width : 100;

  return (
    <svg
      viewBox={`0 0 ${totalWidth} 24`}
      preserveAspectRatio="none"
      className={className}
      aria-hidden="true"
    >
      {modules.map((bar, idx) => (
        <rect key={idx} x={bar.x} y={0} width={bar.width} height={24} fill="currentColor" />
      ))}
    </svg>
  );
};

export const MemberIdCardModal: React.FC<MemberIdCardModalProps> = ({
  open,
  onClose,
  profile,
  churchProfile,
  departments,
  branch: providedBranch,
  district: providedDistrict,
  onPrintDocument
}) => {
  const [orientation, setOrientation] = useState<IdCardOrientation>('landscape');
  const [sideView, setSideView] = useState<CardSideView>('both');
  const [resolvedBranch, setResolvedBranch] = useState<ChurchBranch | null>(providedBranch ?? null);
  const [resolvedDistrict, setResolvedDistrict] = useState<District | null>(providedDistrict ?? null);
  const [resolvedDepartments, setResolvedDepartments] = useState<string[]>(departments ?? []);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  const qrSvgContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setAvatarFailed(false);
    setLogoFailed(false);
  }, [profile?.avatar_url, churchProfile.logo_url, open]);

  useEffect(() => {
    if (!open) return;
    let active = true;

    setResolvedBranch(providedBranch ?? null);
    setResolvedDistrict(providedDistrict ?? null);
    if (departments) {
      setResolvedDepartments(departments);
    }

    const loadContext = async () => {
      const client = resolveMemberDataClient(supabase);
      let loadedBranch = providedBranch ?? null;

      if (!loadedBranch && profile?.branch_id) {
        const { data } = await client
          .from('church_branches')
          .select('*')
          .eq('id', profile.branch_id)
          .maybeSingle();
        if (active && data) {
          loadedBranch = data as ChurchBranch;
          setResolvedBranch(loadedBranch);
        }
      }

      const districtId = loadedBranch?.district_id;
      if (!providedDistrict && districtId) {
        const { data } = await client
          .from('districts')
          .select('*')
          .eq('id', districtId)
          .maybeSingle();
        if (active && data) {
          setResolvedDistrict(data as District);
        }
      }

      if ((!departments || departments.length === 0) && profile?.id) {
        try {
          const byMember = await getMemberMinistryAffiliations();
          const list = byMember[profile.id] || [];
          if (active) {
            setResolvedDepartments(
              list.map(item => (item.is_leader ? `${item.ministry_name} (Leader)` : item.ministry_name))
            );
          }
        } catch {
          // Keep empty fallback
        }
      }
    };

    void loadContext();

    return () => {
      active = false;
    };
  }, [open, profile?.id, profile?.branch_id, providedBranch, providedDistrict, departments]);

  const card = useMemo(
    () =>
      buildMemberIdCardViewModel({
        profile,
        churchProfile,
        branch: resolvedBranch,
        district: resolvedDistrict,
        departments: resolvedDepartments
      }),
    [profile, churchProfile, resolvedBranch, resolvedDistrict, resolvedDepartments]
  );

  if (!open) return null;

  const isPortrait = orientation === 'portrait';
  const showFront = sideView === 'both' || sideView === 'front';
  const showBack = sideView === 'both' || sideView === 'back';

  const handlePrint = (printMode: IdCardPrintMode) => {
    const qrSvg = qrSvgContainerRef.current?.querySelector('svg')?.outerHTML || null;
    const html = buildMemberIdCardPrintHtml({
      card,
      orientation,
      printMode,
      qrSvgMarkup: qrSvg
    });
    onPrintDocument(html);
  };

  const dimensionLabel = isPortrait
    ? `${CR80_DIMENSIONS.heightMm} × ${CR80_DIMENSIONS.widthMm} mm (2.125" × 3.375")`
    : `${CR80_DIMENSIONS.widthMm} × ${CR80_DIMENSIONS.heightMm} mm (3.375" × 2.125")`;

  const renderChurchLogo = (sizeClass: string) => (
    <div
      className={`${sizeClass} rounded-md bg-white/10 border border-[#c9984c]/60 overflow-hidden flex items-center justify-center shrink-0`}
    >
      {card.churchLogoUrl && !logoFailed ? (
        <img
          src={card.churchLogoUrl}
          alt={card.churchName}
          referrerPolicy="no-referrer"
          onError={() => setLogoFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <Church size={14} className="text-[#e8c682]" aria-hidden="true" />
      )}
    </div>
  );

  const renderMemberPhoto = (frameClass: string) => (
    <div
      className={`${frameClass} rounded-md bg-slate-200 border border-[#c9984c]/70 overflow-hidden flex items-center justify-center shrink-0`}
    >
      {card.avatarUrl && !avatarFailed ? (
        <img
          src={card.avatarUrl}
          alt={card.fullName}
          referrerPolicy="no-referrer"
          onError={() => setAvatarFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span className="font-extrabold text-[#102c55] text-lg sm:text-xl tracking-tight">
          {card.initials}
        </span>
      )}
    </div>
  );

  const renderLandscapeFront = () => (
    <div
      className="w-full max-w-[440px] aspect-[85.6/53.98] rounded-[13px] overflow-hidden bg-white border border-slate-300 shadow-[0_14px_34px_rgba(9,29,56,0.14)] flex flex-col justify-between select-none"
      aria-label="Member ID Card Front (CR80 Landscape)"
    >
      {/* Top institutional navy band */}
      <div className="bg-gradient-to-r from-[#091d38] to-[#102c55] border-b-[2.5px] border-[#c9984c] px-3 sm:px-4 py-1.5 sm:py-2.5 text-white flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
          {renderChurchLogo('w-6 h-6 sm:w-8 sm:h-8')}
          <div className="min-w-0">
            <h4 className="text-[10px] sm:text-xs font-extrabold uppercase tracking-wide text-white truncate leading-tight">
              {card.churchName}
            </h4>
            <p className="text-[8.5px] sm:text-[10px] text-slate-300 truncate leading-tight mt-0.5">
              {card.branchName} · {card.districtName}
            </p>
          </div>
        </div>
        <span className="text-[8px] sm:text-[9px] font-extrabold tracking-[0.14em] uppercase text-[#e8c682] shrink-0 whitespace-nowrap">
          Member ID
        </span>
      </div>

      {/* Main identity zone */}
      <div className="flex-1 min-h-0 px-3 sm:px-4 py-1.5 sm:py-2.5 bg-gradient-to-b from-white to-slate-50/90 flex items-stretch gap-2.5 sm:gap-3.5">
        <div className="w-[58px] sm:w-[88px] shrink-0 flex flex-col items-center justify-center gap-0.5 sm:gap-1">
          {renderMemberPhoto('w-[58px] h-[70px] sm:w-[86px] sm:h-[104px]')}
          <span
            className={`text-[7.5px] sm:text-[8.5px] font-extrabold uppercase tracking-wider text-center whitespace-nowrap ${
              card.isActiveMember ? 'text-emerald-700' : 'text-amber-700'
            }`}
          >
            {card.statusLabel}
          </span>
        </div>

        <div className="flex-1 min-w-0 flex flex-col justify-center">
          <p className="text-[8px] sm:text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-[#961a26] truncate">
            {card.roleLabel}
          </p>
          <h3 className="text-[13.5px] sm:text-[18px] font-extrabold text-[#091d38] leading-tight truncate mt-0.5 mb-1 sm:mb-2">
            {card.fullName}
          </h3>

          <div className="grid grid-cols-2 gap-x-2 sm:gap-x-2.5 gap-y-1 sm:gap-y-1.5 border-t border-slate-200 pt-1 sm:pt-2">
            <div className="min-w-0">
              <span className="block text-[7px] sm:text-[8px] font-bold uppercase tracking-wider text-slate-500">
                Member ID No.
              </span>
              <span className="block font-mono text-[8.5px] sm:text-[10.5px] font-bold text-[#091d38] truncate tabular-nums">
                {card.memberIdCode}
              </span>
            </div>
            <div className="min-w-0">
              <span className="block text-[7px] sm:text-[8px] font-bold uppercase tracking-wider text-slate-500">
                Member Since
              </span>
              <span className="block text-[8.5px] sm:text-[10.5px] font-bold text-slate-900 truncate tabular-nums">
                {card.memberSinceLabel}
              </span>
            </div>
            <div className="min-w-0">
              <span className="block text-[7px] sm:text-[8px] font-bold uppercase tracking-wider text-slate-500">
                Ministry / Dept
              </span>
              <span className="block text-[8.5px] sm:text-[10.5px] font-bold text-slate-900 truncate">
                {card.primaryMinistry}
              </span>
            </div>
            <div className="min-w-0">
              <span className="block text-[7px] sm:text-[8px] font-bold uppercase tracking-wider text-slate-500">
                Valid Thru
              </span>
              <span className="block text-[8.5px] sm:text-[10.5px] font-bold text-slate-900 truncate tabular-nums">
                {card.validThruLabel}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom strip */}
      <div className="bg-[#091d38] text-slate-300 px-3 sm:px-4 py-1 sm:py-1.5 flex items-center justify-between gap-2 text-[8px] sm:text-[9.5px] font-semibold tabular-nums shrink-0">
        <span className="truncate">
          {card.branchCode ? `Branch Code: ${card.branchCode}` : card.branchName}
        </span>
        <span className="text-[#e8c682] shrink-0">Issued {card.issuedLabel}</span>
      </div>
    </div>
  );

  const renderLandscapeBack = () => (
    <div
      className="w-full max-w-[440px] aspect-[85.6/53.98] rounded-[13px] overflow-hidden bg-white border border-slate-300 shadow-[0_14px_34px_rgba(9,29,56,0.14)] flex flex-col justify-between select-none"
      aria-label="Member ID Card Back (CR80 Landscape)"
    >
      {/* Verification Barcode Strip */}
      <div className="bg-[#091d38] px-3 sm:px-4 py-1 sm:py-1.5 flex items-center justify-between gap-2 sm:gap-3 shrink-0">
        <span className="text-[7.5px] sm:text-[9px] font-extrabold tracking-[0.12em] uppercase text-[#e8c682] truncate">
          Covenant Credential · Verify
        </span>
        <div className="bg-white text-[#091d38] px-1.5 py-0.5 rounded w-[96px] sm:w-[136px] h-[16px] sm:h-[20px] shrink-0 flex items-center">
          <CardBarcode code={card.memberIdCode} className="w-full h-full" />
        </div>
      </div>

      {/* Back Body: Records + QR */}
      <div className="flex-1 min-h-0 px-3 sm:px-4 py-1.5 sm:py-2 grid grid-cols-[minmax(0,1fr)_68px] sm:grid-cols-[minmax(0,1fr)_94px] gap-2.5 sm:gap-3 items-center">
        <div className="min-w-0 divide-y divide-slate-100">
          <div className="py-0.5 sm:py-1 min-w-0">
            <span className="block text-[6.5px] sm:text-[7.5px] font-extrabold uppercase tracking-wider text-slate-500">
              Water Baptism
            </span>
            <span className="block text-[8px] sm:text-[10px] font-semibold text-slate-900 truncate tabular-nums">
              {card.baptismLabel}
            </span>
          </div>
          <div className="py-0.5 sm:py-1 min-w-0">
            <span className="block text-[6.5px] sm:text-[7.5px] font-extrabold uppercase tracking-wider text-slate-500">
              Ministries &amp; Teams
            </span>
            <span className="block text-[8px] sm:text-[10px] font-semibold text-slate-900 truncate">
              {card.allMinistriesLabel}
            </span>
          </div>
          <div className="py-0.5 sm:py-1 min-w-0">
            <span className="block text-[6.5px] sm:text-[7.5px] font-extrabold uppercase tracking-wider text-slate-500">
              Member Contact
            </span>
            <span className="block text-[7.5px] sm:text-[9.5px] font-mono text-slate-800 truncate tabular-nums">
              {card.memberPhone} · {card.memberEmail}
            </span>
          </div>
          <div className="py-0.5 sm:py-1 min-w-0">
            <span className="block text-[6.5px] sm:text-[7.5px] font-extrabold uppercase tracking-wider text-slate-500">
              Church Office &amp; Hotline
            </span>
            <span className="block text-[7.5px] sm:text-[9.5px] text-slate-800 truncate">
              {card.churchAddress}
            </span>
            <span className="block text-[7px] sm:text-[9px] font-mono text-slate-600 truncate tabular-nums">
              {card.churchPhone} · {card.churchEmail}
            </span>
          </div>
        </div>

        <div className="flex flex-col items-center justify-center text-center shrink-0">
          <div className="p-1 sm:p-1.5 bg-white border border-slate-300 rounded-lg shadow-xs [&>svg]:w-12 [&>svg]:h-12 sm:[&>svg]:w-16 sm:[&>svg]:h-16">
            <QRCodeSVG value={card.verificationUrl} size={64} level="M" />
          </div>
          <span className="text-[7px] sm:text-[8px] font-extrabold text-[#091d38] mt-0.5 sm:mt-1">Scan to verify</span>
          <span className="text-[6.5px] sm:text-[7.5px] font-mono text-slate-500 truncate max-w-full tabular-nums">
            {card.memberIdCode}
          </span>
        </div>
      </div>

      {/* Back Footer: Authorized Signatory + Return Notice */}
      <div className="bg-slate-50 border-t border-slate-200 px-3 sm:px-4 py-1 sm:py-1.5 grid grid-cols-[96px_minmax(0,1fr)] sm:grid-cols-[126px_minmax(0,1fr)] gap-2.5 sm:gap-3 items-center shrink-0">
        <div className="min-w-0">
          <p className="font-serif italic text-[9px] sm:text-[11px] text-[#091d38] border-b border-slate-400 pb-0.5 truncate">
            {card.authorizedSignatory}
          </p>
          <span className="block text-[6.5px] sm:text-[7px] font-bold uppercase tracking-wider text-slate-500 mt-0.5">
            Authorized Signatory
          </span>
        </div>
        <p className="text-[6.5px] sm:text-[8px] leading-tight sm:leading-snug text-slate-600">
          Official property of {card.churchName}. Present for sanctuary entry, communion &amp; governance. If found, return to church office.
        </p>
      </div>
    </div>
  );

  const renderPortraitFront = () => (
    <div
      className="w-full max-w-[292px] aspect-[53.98/85.6] rounded-[13px] overflow-hidden bg-white border border-slate-300 shadow-[0_14px_34px_rgba(9,29,56,0.14)] flex flex-col justify-between select-none"
      aria-label="Member ID Card Front (CR80 Portrait)"
    >
      {/* Header */}
      <div className="bg-gradient-to-b from-[#091d38] to-[#102c55] border-b-[2.5px] border-[#c9984c] px-4 py-3 text-center text-white flex flex-col items-center shrink-0">
        {renderChurchLogo('w-8 h-8 mb-1.5')}
        <h4 className="text-[11.5px] font-extrabold uppercase tracking-wide leading-tight line-clamp-1">
          {card.churchName}
        </h4>
        <p className="text-[9px] text-slate-300 truncate max-w-full mt-0.5">
          {card.branchName} · {card.districtName}
        </p>
        <span className="text-[8px] font-extrabold tracking-[0.16em] uppercase text-[#e8c682] mt-1">
          Official Member Credential
        </span>
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 px-4 py-3 bg-gradient-to-b from-white to-slate-50 flex flex-col items-center text-center">
        {renderMemberPhoto('w-[94px] h-[112px] mb-2')}
        <p className="text-[9px] font-extrabold uppercase tracking-[0.1em] text-[#961a26] truncate max-w-full">
          {card.roleLabel}
        </p>
        <h3 className="text-[16px] font-extrabold text-[#091d38] leading-tight truncate max-w-full mt-0.5">
          {card.fullName}
        </h3>
        <span
          className={`text-[8.5px] font-extrabold uppercase tracking-wider mt-0.5 mb-2.5 ${
            card.isActiveMember ? 'text-emerald-700' : 'text-amber-700'
          }`}
        >
          {card.statusLabel} Standing
        </span>

        <div className="w-full grid grid-cols-2 gap-x-3 gap-y-2 text-left border-t border-slate-200 pt-2.5">
          <div className="min-w-0">
            <span className="block text-[7.5px] font-bold uppercase tracking-wider text-slate-500">
              Member ID
            </span>
            <span className="block font-mono text-[9.5px] font-bold text-[#091d38] truncate tabular-nums">
              {card.memberIdCode}
            </span>
          </div>
          <div className="min-w-0">
            <span className="block text-[7.5px] font-bold uppercase tracking-wider text-slate-500">
              Member Since
            </span>
            <span className="block text-[9.5px] font-bold text-slate-900 truncate tabular-nums">
              {card.memberSinceLabel}
            </span>
          </div>
          <div className="min-w-0">
            <span className="block text-[7.5px] font-bold uppercase tracking-wider text-slate-500">
              Ministry / Dept
            </span>
            <span className="block text-[9.5px] font-bold text-slate-900 truncate">
              {card.primaryMinistry}
            </span>
          </div>
          <div className="min-w-0">
            <span className="block text-[7.5px] font-bold uppercase tracking-wider text-slate-500">
              Valid Thru
            </span>
            <span className="block text-[9.5px] font-bold text-slate-900 truncate tabular-nums">
              {card.validThruLabel}
            </span>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="bg-[#091d38] text-slate-300 px-3.5 py-2 flex items-center justify-between gap-2 text-[8.5px] font-semibold tabular-nums shrink-0">
        <span className="truncate">{card.branchCode ? `Code: ${card.branchCode}` : card.branchName}</span>
        <span className="text-[#e8c682] shrink-0">Issued {card.issuedLabel}</span>
      </div>
    </div>
  );

  const renderPortraitBack = () => (
    <div
      className="w-full max-w-[292px] aspect-[53.98/85.6] rounded-[13px] overflow-hidden bg-white border border-slate-300 shadow-[0_14px_34px_rgba(9,29,56,0.14)] flex flex-col justify-between select-none"
      aria-label="Member ID Card Back (CR80 Portrait)"
    >
      {/* Top Barcode Strip */}
      <div className="bg-[#091d38] px-3.5 py-2 flex flex-col items-center gap-1 shrink-0">
        <div className="bg-white text-[#091d38] px-2 py-0.5 rounded w-full h-[22px] flex items-center">
          <CardBarcode code={card.memberIdCode} className="w-full h-full" />
        </div>
        <span className="font-mono text-[8.5px] tracking-[0.14em] text-slate-200 tabular-nums">
          {card.memberIdCode}
        </span>
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 px-3.5 py-2.5 flex flex-col justify-between">
        <div className="grid grid-cols-[72px_minmax(0,1fr)] gap-2.5 items-center pb-2 border-b border-slate-200">
          <div className="p-1 bg-white border border-slate-300 rounded-md flex items-center justify-center">
            <QRCodeSVG value={card.verificationUrl} size={62} level="M" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-[10px] font-extrabold text-[#091d38]">Verification Scan</p>
            <p className="text-[8px] leading-snug text-slate-600">
              Scan QR to confirm active covenant membership &amp; ministry standing.
            </p>
            <p className="text-[8.5px] text-slate-900 truncate pt-0.5 tabular-nums">
              <strong>Baptism:</strong> {card.baptismLabel}
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-100 my-1">
          <div className="py-1 min-w-0">
            <span className="block text-[7.5px] font-extrabold uppercase tracking-wider text-slate-500">
              Ministries &amp; Teams
            </span>
            <span className="block text-[9.5px] font-semibold text-slate-900 truncate">
              {card.allMinistriesLabel}
            </span>
          </div>
          <div className="py-1 min-w-0">
            <span className="block text-[7.5px] font-extrabold uppercase tracking-wider text-slate-500">
              Member Phone &amp; Email
            </span>
            <span className="block text-[8.5px] font-mono text-slate-800 truncate tabular-nums">
              {card.memberPhone} · {card.memberEmail}
            </span>
          </div>
          <div className="py-1 min-w-0">
            <span className="block text-[7.5px] font-extrabold uppercase tracking-wider text-slate-500">
              Church Address
            </span>
            <span className="block text-[9px] text-slate-800 truncate">{card.churchAddress}</span>
          </div>
          <div className="py-1 min-w-0">
            <span className="block text-[7.5px] font-extrabold uppercase tracking-wider text-slate-500">
              Sanctuary Office
            </span>
            <span className="block text-[8.5px] font-mono text-slate-700 truncate tabular-nums">
              {card.churchPhone} · {card.churchEmail}
            </span>
          </div>
        </div>

        <div className="border-t border-slate-200 pt-2 space-y-1.5">
          <div className="max-w-[160px]">
            <p className="font-serif italic text-[11px] text-[#091d38] border-b border-slate-400 pb-0.5 truncate">
              {card.authorizedSignatory}
            </p>
            <span className="block text-[7px] font-bold uppercase tracking-wider text-slate-500 mt-0.5">
              Authorized Signatory
            </span>
          </div>
          <p className="text-[7.5px] leading-snug text-slate-600">
            Property of {card.churchName}. Present for sanctuary check-in, communion &amp; governance. If found, return to church office.
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[100] flex items-start sm:items-center justify-center p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cr80-id-card-modal-title"
    >
      {/* Hidden dedicated QR vector node for crisp physical CR80 printing regardless of active preview tab */}
      <div ref={qrSvgContainerRef} className="hidden" aria-hidden="true">
        <QRCodeSVG value={card.verificationUrl} size={120} level="M" />
      </div>

      <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 lg:p-7 max-w-5xl w-full shadow-2xl border border-slate-200 space-y-5 my-auto">
        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
              <CreditCard size={18} />
            </div>
            <div className="min-w-0">
              <h3
                id="cr80-id-card-modal-title"
                className="font-black text-slate-900 text-base sm:text-lg truncate"
              >
                Official Church Member ID Card (CR80)
              </h3>
              <p className="text-xs text-slate-500 font-medium tabular-nums truncate">
                ISO/IEC 7810 ID-1 Standard · {dimensionLabel}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="self-end sm:self-center min-h-[40px] min-w-[40px] p-2 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer inline-flex items-center justify-center shrink-0"
            aria-label="Close ID card preview"
          >
            <X size={20} />
          </button>
        </div>

        {/* Orientation & Side Toolbar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-2xl p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 px-1">
              Orientation
            </span>
            <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1 gap-1">
              <button
                type="button"
                onClick={() => setOrientation('landscape')}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  orientation === 'landscape'
                    ? 'bg-[#091d38] text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <RectangleHorizontal size={14} />
                <span>Landscape</span>
              </button>
              <button
                type="button"
                onClick={() => setOrientation('portrait')}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  orientation === 'portrait'
                    ? 'bg-[#091d38] text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <RectangleVertical size={14} />
                <span>Portrait</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 px-1">
              Preview
            </span>
            <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1 gap-1">
              {(
                [
                  { id: 'both', label: 'Front & Back' },
                  { id: 'front', label: 'Front Only' },
                  { id: 'back', label: 'Back Only' }
                ] as const
              ).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSideView(tab.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    sideView === tab.id
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* CR80 Preview Canvas */}
        <div className="bg-slate-100/80 border border-slate-200 rounded-2xl p-4 sm:p-6">
          <div
            className={`grid gap-6 justify-items-center ${
              sideView === 'both'
                ? isPortrait
                  ? 'grid-cols-1 sm:grid-cols-2 max-w-3xl mx-auto'
                  : 'grid-cols-1 xl:grid-cols-2'
                : 'grid-cols-1'
            }`}
          >
            {showFront && (
              <div className="w-full flex flex-col items-center gap-2.5">
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  <ShieldCheck size={14} className="text-indigo-600" />
                  <span>Front Side · {isPortrait ? 'Portrait CR80' : 'Landscape CR80'}</span>
                </div>
                {isPortrait ? renderPortraitFront() : renderLandscapeFront()}
              </div>
            )}

            {showBack && (
              <div className="w-full flex flex-col items-center gap-2.5">
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  <ShieldCheck size={14} className="text-indigo-600" />
                  <span>Back Side · Verification &amp; Authority</span>
                </div>
                {isPortrait ? renderPortraitBack() : renderLandscapeBack()}
              </div>
            )}
          </div>
        </div>

        {/* Action Footer */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto min-h-[42px] px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
          >
            Close
          </button>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <button
              type="button"
              onClick={() => handlePrint('a4_cutout')}
              className="min-h-[42px] px-4 py-2.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-xl text-xs font-bold transition-colors inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Scissors size={15} className="text-slate-600 shrink-0" />
              <span>Print A4 Cutout Sheet</span>
            </button>
            <button
              type="button"
              onClick={() => handlePrint('cr80_card')}
              className="min-h-[42px] px-5 py-2.5 bg-[#091d38] hover:bg-[#102c55] text-white rounded-xl text-xs font-bold transition-colors inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Printer size={15} className="shrink-0" />
              <span>Print Exact CR80 ({isPortrait ? 'Portrait' : 'Landscape'})</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MemberIdCardModal;
