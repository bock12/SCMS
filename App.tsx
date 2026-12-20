import React, { useEffect, useRef, useState } from 'react';
import { HashRouter, Routes, Route, Navigate, Link, useNavigate, useLocation, useInRouterContext } from 'react-router-dom';
import { 
  Home, Users, Calendar, DollarSign, Video, Settings, 
  Menu, X, Bell, User, LogOut, LayoutDashboard,
  ShieldCheck, MapPin, Share2, ClipboardList, AlertCircle, Search, Filter, Plus, 
  CheckCircle2, Clock, Play, Radio, MessageSquare, Send, BookOpen, Heart, Sparkles, ChevronRight, ChevronLeft, ChevronDown, ArrowRight,
  Building2, Layers, Church, Gift, FileText, Download, Check, ShieldAlert, Award, Trophy, Star,
  Printer, Upload, UserCheck, UserPlus, UserMinus, Trash2, Edit, Eye, Key, QrCode, Landmark, ShoppingCart, FileCode, CreditCard, Camera, ArrowRightLeft, ExternalLink, WifiOff, Globe, Mail
} from 'lucide-react';
import { supabase, resetLocalDatabase } from './supabaseClient';
import {
  isSupabaseConfigured,
  isSupabaseMockMode,
  isSupabaseUnconfigured,
  resolveMemberDataClient,
  supabaseAuthEnabled,
  supabaseDataClient,
  supabaseIntegrationEnabled
} from './supabaseIntegration';
import { SupabaseConfigurationGate } from './SupabaseConfigurationGate';
import { ChurchOnboardingWizard } from './ChurchOnboardingWizard';
import {
  getInitialSetupStatus,
  isMissingSetupRpcError,
  syncChurchSettingsFromDatabase,
  type InitialSetupStatus
} from './initialSetupService';
import { getMemberTransfers } from './memberTransferService';
import type { Profile, ChurchBranch, District, MemberTransfer, Stream, StreamRecording, ChatMessage, Ministry, MinistryJoinRequest, MinistryMember, FinancialRecord, PrayerRequest, ChurchEvent, GivingConfig, DepartmentRequisition, RequisitionItem, MembershipStatus, PortalAccountStatus, AppRole } from './types';
import AdminDashboard, { StreamDetailsPage } from './AdminDashboard';
import PublicChurchWebsite from './PublicChurchWebsite';
import { MemberIdCardModal } from './MemberIdCardModal';
import {
  formatStreamDuration,
  incrementStreamViewCount,
  listStreamChatMessages,
  listStreamRecordings,
  listStreams,
  parseBroadcastMediaUrl,
  STREAM_RECORDINGS_UPDATED_EVENT,
  STREAMS_UPDATED_EVENT,
  subscribeToStreamChannel,
  subscribeToStreamRecordings,
  subscribeToStreamsFeed
} from './liveBroadcastService';
import { LiveStreamChatPanel } from './LiveStreamChatPanel';
import { StreamSanctuaryInteractivePanel } from './StreamSanctuaryInteractivePanel';
import {
  getActiveConsoleForRoute,
  HeaderNotificationBell,
  HeaderUserMenu,
  useSystemNotifications,
  type ConsoleKey
} from './HeaderControls';
import { FinanceOfficerWorkspace } from './FinanceOfficerWorkspace';
import { MemberResourcesPage } from './MemberResourcesPage';
import { MemberEventSurveysPage } from './MemberEventSurveysPage';
import { CalendarPage } from './CalendarPage';
import { formatLocalDateKey, generateEventOccurrences, resolveOccurrencePreemption, syncPastRecurringEventsAutomatically } from './eventAccountService';
import { getGivingConfig } from './givingConfig';
import { getMemberGivingChannels, type MemberGivingChannelsPayload } from './paymentChannelService';
import { getMyGivingSubmissions, submitMemberGiving } from './memberGivingService';
import { getRequisitions, saveRequisitions, getDepartmentFinancialStanding, getDatabaseRequisitions, getDepartmentRequisitionSubmissionOptions, submitDatabaseRequisition, getRequisitionRejectionReason } from './requisitionService';
import { getDepartmentLedgerRecords, saveDepartmentLedgerRecord, deleteDepartmentLedgerRecord, getDepartmentLedgerSummary } from './departmentLedgerService';
import { ReceiptDocumentScanner } from './ReceiptDocumentScanner';
import type { DepartmentLedgerRecord } from './types';
import { getChurchProfile } from './churchProfileService';
import { getMembers, getMembersPage, hasPortalAccess, registerUnifiedMember, updateSelfProfile, updateUnifiedMember, updateMembershipStatus, updatePortalAccountStatus, enablePortalAccess, resendPortalInvitation, disablePortalAccess, type PortalInvitationInfo } from './memberService';
import { MemberWelfarePassbookModal } from './MemberWelfarePassbookModal';
import { MemberWelfarePassbookPortalPage } from './MemberWelfarePassbookPortalPage';
import {
  DEPT_WELFARE_UPDATED_EVENT,
  loadDepartmentWelfareData,
  createDepartmentWelfareCampaign,
  recordDepartmentWelfareContribution,
  doesContributionMatchMember,
  getCurrentBillingCycle,
  getMemberWelfareCard,
  getMemberPassbookDetails,
  matchesWelfareCardSearch,
  getDeptWelfareSummary,
  getWelfareReasonLabel,
  getCategoryBadgeColor,
  generateWelfareCardNumber,
  getMemberReciprocityRating,
  getMemberActionableTasks
} from './welfareContributionService';
import type { MemberContribution, WelfareCampaignDrive, ContributionCategory, WelfareReason } from './types';
import {
  getDepartmentNotifications,
  sendInAppNotification,
  sendDriveReminderToPendingMembers,
  sendMonthlyDuesReminderToPendingMembers,
  markNotificationAsRead,
  markAllDeptNotificationsAsRead,
  deleteNotification
} from './inAppNotificationService';
import type { InAppNotification } from './inAppNotificationService';
import {
  hasEffectivePermission,
  hasAnyEffectivePermission,
  ADMIN_CONSOLE_PERMISSION_KEYS,
  LEADER_CONSOLE_PERMISSION_KEYS,
  FINANCE_CONSOLE_PERMISSION_KEYS,
  MEMBER_ADMIN_PERMISSION_KEYS
} from './permissionResolutionService';
import { usePermissionResolution } from './usePermissionResolution';
import { resolveHeaderSubtle } from './headerSubtitleService';
import { useBranchName } from './useBranchName';
import {
  getMinistriesList,
  getMinistryRoster,
  getMemberMinistryAffiliations,
  addMinistryMember,
  updateMinistryMember,
  removeMinistryMember,
  resolveMemberMinistryStatus,
  isMemberEligibleForRoster,
  isMemberCompatibleWithMinistryBranch,
  type MemberMinistryAffiliation,
  type ResolvedMinistryMembership
} from './ministryMemberService';
import {
  approveMinistryJoinRequest,
  declineMinistryJoinRequest,
  getJoinRequestsForMember,
  getJoinRequestsForMinistry,
  leaveMinistryTeam,
  MINISTRY_JOIN_REQUESTS_UPDATED_EVENT,
  reopenMinistryJoinRequest,
  submitMinistryJoinRequest,
  withdrawMinistryJoinRequest
} from './ministryJoinRequestService';
import {
  CELLS_UPDATED_EVENT,
  getCellsList,
  getMemberCellAffiliations,
  type CellGroupWithStats,
  type MemberCellAffiliation
} from './cellService';

type DevelopmentDemoAccount = {
  email: string;
  name: string;
  role: string;
  password: string;
};

const DEVELOPMENT_DEMO_ACCOUNTS_SESSION_KEY = 'scms_dev_demo_accounts';

const renderStyledMainTitle = (titleStr?: string) => {
  const title = (titleStr || 'FaithConnect').trim();
  if (title === 'FaithConnect') {
    return <>Faith<span className="text-indigo-600">Connect</span></>;
  }

  const camelMatch = title.match(/^([A-Z][a-z0-9]+)([A-Z][a-zA-Z0-9]+)$/);
  if (camelMatch) {
    return <>{camelMatch[1]}<span className="text-indigo-600">{camelMatch[2]}</span></>;
  }

  const parts = title.split(' ');
  if (parts.length > 1) {
    const firstPart = parts.slice(0, -1).join(' ');
    const lastPart = parts[parts.length - 1];
    return <>{firstPart} <span className="text-indigo-600">{lastPart}</span></>;
  }

  return title;
};

const getPortalPageMeta = (pathname: string, search: string): { section: string; title: string } => {
  if (pathname.startsWith('/portal/admin/streaming')) {
    return { section: 'Pastoral & Admin', title: 'Stream Broadcast Studio' };
  }
  if (pathname === '/portal/admin') {
    const tab = new URLSearchParams(search).get('tab') || 'overview';
    const tabTitles: Record<string, string> = {
      overview: 'Admin Overview',
      events: 'Events & Calendar',
      resources: 'Church Resources',
      surveys: 'Post-Event Surveys',
      users: 'Congregation Roster',
      roles: 'Roles & Governance',
      ministries: 'Departments & Teams',
      welfare: 'Church Welfare & Quotas',
      financials: 'Tithes & Giving Ledger',
      streaming: 'Broadcast Studio',
      multitenant: 'Branches & Districts',
      inquiries: 'Contact Enquiries',
      audit: 'Governance Audit Logs',
      cms: 'Website CMS',
      settings: 'Church Settings'
    };
    return {
      section: tab === 'financials' ? 'Finance & Treasury' : 'Pastoral & Admin',
      title: tabTitles[tab] || 'Admin Dashboard'
    };
  }
  if (pathname === '/portal/finance') {
    const tab = new URLSearchParams(search).get('tab') || 'ledger';
    const financeTabTitles: Record<string, string> = {
      ledger: 'Financial Ledger',
      documents: 'Documents & Approvals',
      giving: 'Member Giving Verification',
      transfers: 'Internal Transfers',
      requisitions: 'Ministry Proposals',
      event_budgets: 'Event Budgets',
      welfare: 'Church Welfare & Quotas',
      setup: 'Accounting Setup',
      gateways: 'Payment Channels'
    };
    return {
      section: 'Finance & Treasury',
      title: financeTabTitles[tab] || 'Financial Officer Console'
    };
  }
  if (pathname === '/portal/leader') {
    const tab = new URLSearchParams(search).get('tab') || 'finance';
    const leaderTabTitles: Record<string, string> = {
      finance: 'Department Financials',
      roster: 'Team Roster',
      welfare: 'Welfare & Dues'
    };
    return {
      section: 'Department Leadership',
      title: leaderTabTitles[tab] || 'Ministry Leader Console'
    };
  }
  const routeTitles: Record<string, { section: string; title: string }> = {
    '/portal': { section: 'Member Portal', title: 'Church Overview' },
    '/portal/directory': { section: 'Member Portal', title: 'Member Directory' },
    '/portal/ministries': { section: 'Member Portal', title: 'Ministries & Teams' },
    '/portal/calendar': { section: 'Member Portal', title: 'Events & Calendar' },
    '/portal/resources': { section: 'Member Portal', title: 'Church Resources' },
    '/portal/surveys': { section: 'Member Portal', title: 'Event Feedback' },
    '/portal/streaming': { section: 'Member Portal', title: 'Live Sanctuary' },
    '/portal/giving': { section: 'Member Portal', title: 'Giving & Tithes' },
    '/portal/passbook': { section: 'Member Portal', title: 'Welfare Passbook' },
    '/portal/prayer': { section: 'Member Portal', title: 'Prayer Wall' },
    '/portal/profile': { section: 'Member Portal', title: 'My Profile' }
  };
  return routeTitles[pathname] || { section: 'Portal', title: 'FaithConnect' };
};

// --- Global Navbar ---

const Navbar = ({ 
  profile, 
  onOpenAuth,
  onToggleMobileMenu,
  inPortal = false,
  activeConsole,
  onSelectConsole
}: { 
  profile: Profile | null;
  onOpenAuth?: (isSignUp?: boolean) => void;
  onToggleMobileMenu?: () => void;
  inPortal?: boolean;
  activeConsole?: ConsoleKey;
  onSelectConsole?: (consoleKey: ConsoleKey) => void;
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [churchProfile, setChurchProfile] = useState(() => getChurchProfile());
  const [activeMenu, setActiveMenu] = useState<'notifications' | 'user' | null>(null);
  const [preparingDemoAccounts, setPreparingDemoAccounts] = useState(false);
  const [demoProvisionNotice, setDemoProvisionNotice] = useState<string | null>(null);
  const menusContainerRef = useRef<HTMLDivElement>(null);
  const portalMeta = getPortalPageMeta(location.pathname, location.search);
  const resolvedConsole = activeConsole ?? getActiveConsoleForRoute(location.pathname, location.search);
  const { resolution } = usePermissionResolution(profile?.id, profile?.branch_id);
  const branchName = useBranchName(profile?.branch_id);
  const headerSubtle = resolveHeaderSubtle({
    churchSubtleTitle: churchProfile.subtle_title,
    branchName,
    activeConsole: resolvedConsole,
    inPortal,
    isAuthenticated: Boolean(profile?.id),
    isSuperAdmin: resolution ? Boolean(resolution.isSuperAdmin) : null
  });
  const { notifications, unreadCount, loading: notificationsLoading, refresh: refreshNotifications } =
    useSystemNotifications(profile);

  useEffect(() => {
    const handleUpdate = (e: any) => {
      if (e.detail) setChurchProfile(e.detail);
      else setChurchProfile(getChurchProfile());
    };
    window.addEventListener('church-profile-updated', handleUpdate);
    return () => window.removeEventListener('church-profile-updated', handleUpdate);
  }, []);

  useEffect(() => {
    setActiveMenu(null);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!activeMenu) return;
    const handleOutside = (event: MouseEvent) => {
      if (menusContainerRef.current && !menusContainerRef.current.contains(event.target as Node)) {
        setActiveMenu(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActiveMenu(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeMenu]);

  const handleSignOut = async () => {
    try {
      setActiveMenu(null);
      await supabase.auth.signOut();
      navigate('/');
    } catch (e) {
      console.error(e);
    }
  };

  const handlePrepareDemoAccounts = async () => {
    if (!import.meta.env.DEV || !supabaseAuthEnabled || profile?.primary_role !== 'super_admin') return;
    setPreparingDemoAccounts(true);
    setDemoProvisionNotice(null);
    try {
      if (!supabaseDataClient) throw new Error('Supabase is not configured for this development environment.');
      const { data, error } = await supabaseDataClient.functions.invoke('scms-dev-demo-accounts', { body: {} });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      const accounts = Array.isArray(data?.accounts) ? data.accounts : [];
      if (accounts.length === 0) throw new Error('The provisioner did not return any demo accounts.');
      sessionStorage.setItem(DEVELOPMENT_DEMO_ACCOUNTS_SESSION_KEY, JSON.stringify(accounts));
      setDemoProvisionNotice(`${accounts.length} Supabase demo accounts are ready. Sign out to switch users.`);
    } catch (error) {
      setDemoProvisionNotice(error instanceof Error ? error.message : 'Unable to prepare development demo accounts.');
    } finally {
      setPreparingDemoAccounts(false);
    }
  };

  return (
    <nav
      className={`${
        inPortal
          ? 'sticky top-0 z-30 w-full'
          : 'fixed top-0 inset-x-0 z-40 shadow-sm'
      } h-16 bg-white/95 backdrop-blur-md border-b border-slate-200 flex items-center justify-between gap-2 sm:gap-3 px-3 sm:px-6`}
    >
      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
        {/* Mobile Hamburger Menu Toggle (Portal only) */}
        {inPortal && profile && onToggleMobileMenu && (
          <button
            type="button"
            onClick={onToggleMobileMenu}
            className="md:hidden p-2 -ml-1 text-slate-600 hover:text-indigo-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0"
            aria-label="Toggle navigation menu"
          >
            <Menu size={22} />
          </button>
        )}

        {/* Brand Logo & Title: Always shown on public Navbar, and on mobile (< md) in Portal */}
        <div className={`flex items-center gap-2 sm:gap-2.5 min-w-0 ${inPortal ? 'md:hidden' : ''}`}>
          <Link to="/" className="w-9 h-9 sm:w-10 sm:h-10 bg-indigo-600 rounded-xl flex items-center justify-center text-white font-extrabold shadow-md shadow-indigo-100 hover:bg-indigo-700 transition-colors overflow-hidden shrink-0">
            {churchProfile.logo_url ? (
              <img src={churchProfile.logo_url} alt="Logo" className="w-full h-full object-cover" />
            ) : (
              'FC'
            )}
          </Link>
          <div className="flex flex-col min-w-0">
            <Link to="/" className="text-base sm:text-xl font-black text-slate-900 leading-none tracking-tight truncate">
              {renderStyledMainTitle(churchProfile.main_title || 'FaithConnect')}
            </Link>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="text-[10px] font-bold text-slate-600 uppercase tracking-tight truncate max-w-[130px] sm:max-w-[240px]">
                {headerSubtle}
              </span>
            </div>
          </div>
        </div>

        {/* Desktop Portal Contextual Header (Merged seamlessly beside Sidebar) */}
        {inPortal && (
          <div className="hidden md:flex items-center gap-2.5 min-w-0">
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-extrabold uppercase tracking-wider shrink-0">
              {portalMeta.section}
            </span>
            <ChevronRight size={14} className="text-slate-300 shrink-0" />
            <span className="text-sm font-black text-slate-900 truncate">
              {portalMeta.title}
            </span>
          </div>
        )}
      </div>
      
      <div ref={menusContainerRef} className="flex items-center gap-2 sm:gap-3 shrink-0">
        {profile ? (
          <>
            {!inPortal && (
              <Link 
                to="/portal" 
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 text-indigo-700 rounded-lg text-xs font-bold hover:bg-indigo-100 transition-colors whitespace-nowrap shrink-0"
              >
                <LayoutDashboard size={14} />
                <span>Open Portal</span>
              </Link>
            )}

            <HeaderNotificationBell
              profile={profile}
              notifications={notifications}
              unreadCount={unreadCount}
              loading={notificationsLoading}
              isOpen={activeMenu === 'notifications'}
              onToggle={() => {
                setActiveMenu(prev => {
                  const next = prev === 'notifications' ? null : 'notifications';
                  if (next === 'notifications') refreshNotifications();
                  return next;
                });
              }}
              onClose={() => setActiveMenu(null)}
              onRefresh={refreshNotifications}
            />

            {false && import.meta.env.DEV && supabaseAuthEnabled && profile.primary_role === 'super_admin' && (
              <div className="flex flex-col items-end gap-1">
                <button
                  type="button"
                  onClick={handlePrepareDemoAccounts}
                  disabled={preparingDemoAccounts}
                  className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-2 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-extrabold hover:bg-amber-100 disabled:opacity-50"
                  title="Provision real Supabase demo users for this development project"
                >
                  <UserPlus size={14} />
                  {preparingDemoAccounts ? <span className="hidden sm:inline">Preparing demos…</span> : <span className="hidden sm:inline">Prepare demo accounts</span>}
                </button>
                {demoProvisionNotice && (
                  <span role="status" className="max-w-64 text-[10px] font-semibold text-slate-500 text-right">
                    {demoProvisionNotice}
                  </span>
                )}
              </div>
            )}

            <HeaderUserMenu
              profile={profile}
              unreadCount={unreadCount}
              activeConsole={resolvedConsole}
              onSelectConsole={(consoleKey) => onSelectConsole?.(consoleKey)}
              isOpen={activeMenu === 'user'}
              onToggle={() => setActiveMenu(prev => (prev === 'user' ? null : 'user'))}
              onClose={() => setActiveMenu(null)}
              onOpenNotifications={() => {
                refreshNotifications();
                setActiveMenu('notifications');
              }}
              onSignOut={handleSignOut}
            />
          </>
        ) : (
          <div className="flex items-center gap-2">
            <button 
              type="button"
              onClick={() => onOpenAuth ? onOpenAuth(false) : navigate('/auth')} 
              className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-bold hover:bg-indigo-700 transition-all shadow-md shadow-indigo-100 cursor-pointer whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
          </div>
        )}
      </div>
    </nav>
  );
};

// --- Portal Sidebar (Desktop & Mobile Slide-Over Drawer with Collapsible Role Categories) ---

interface SidebarProps {
  role: string;
  profile?: Profile | null;
  activeConsole: ConsoleKey;
  mobileOpen?: boolean;
  onClose?: () => void;
  desktopCollapsed?: boolean;
  onToggleDesktopCollapse?: () => void;
}

const Sidebar: React.FC<SidebarProps> = ({
  role,
  profile,
  activeConsole,
  mobileOpen = false,
  onClose,
  desktopCollapsed = false,
  onToggleDesktopCollapse
}) => {
  const location = useLocation();
  const [churchProfile, setChurchProfile] = useState(() => getChurchProfile());
  const { resolution } = usePermissionResolution(profile?.id, profile?.branch_id);
  const branchName = useBranchName(profile?.branch_id);
  const can = (key: string) => hasEffectivePermission(resolution, key);

  useEffect(() => {
    const handleUpdate = (e: any) => {
      if (e.detail) setChurchProfile(e.detail);
      else setChurchProfile(getChurchProfile());
    };
    window.addEventListener('church-profile-updated', handleUpdate);
    return () => window.removeEventListener('church-profile-updated', handleUpdate);
  }, []);

  const isLeaderOrStaff = hasAnyEffectivePermission(resolution, LEADER_CONSOLE_PERMISSION_KEYS);
  const isAdminOrPastor = hasAnyEffectivePermission(resolution, ADMIN_CONSOLE_PERMISSION_KEYS);
  const canAccessFinance = hasAnyEffectivePermission(resolution, FINANCE_CONSOLE_PERMISSION_KEYS);

  const effectiveConsole: ConsoleKey =
    activeConsole === 'admin' && isAdminOrPastor
      ? 'admin'
      : activeConsole === 'finance' && canAccessFinance
      ? 'finance'
      : activeConsole === 'leader' && isLeaderOrStaff
      ? 'leader'
      : 'member';

  const headerSubtle = resolveHeaderSubtle({
    churchSubtleTitle: churchProfile.subtle_title,
    branchName,
    activeConsole: effectiveConsole,
    inPortal: true,
    isAuthenticated: Boolean(profile?.id),
    isSuperAdmin: resolution ? Boolean(resolution.isSuperAdmin) : null
  });

  const churchLifeLinks = [
    { to: '/portal', icon: Home, label: 'Church Overview', isDefault: false },
    { to: '/portal/directory', icon: Users, label: 'Member Directory', isDefault: false },
    { to: '/portal/ministries', icon: Building2, label: 'Ministries & Teams', isDefault: false },
    { to: '/portal/calendar', icon: Calendar, label: 'Events & Calendar', isDefault: false },
    { to: '/portal/resources', icon: BookOpen, label: 'Church Resources', isDefault: false },
    { to: '/portal/surveys', icon: ClipboardList, label: 'Event Feedback', isDefault: false },
    { to: '/portal/streaming', icon: Video, label: 'Live Sanctuary', isDefault: false },
    { to: '/portal/giving', icon: DollarSign, label: 'Giving & Tithes', isDefault: false },
    { to: '/portal/passbook', icon: CreditCard, label: 'Welfare Passbook', isDefault: false },
    { to: '/portal/prayer', icon: Heart, label: 'Prayer Wall', isDefault: false },
    { to: '/portal/profile', icon: User, label: 'My Profile', isDefault: false }
  ];

  const canAccessLeaderFinance =
    can('manage_ministries') ||
    can('submit_requisitions') ||
    can('manage_finances') ||
    can('view_finances');
  const canAccessLeaderWelfare =
    can('manage_ministries') ||
    can('manage_welfare') ||
    can('submit_requisitions');

  const leaderLinks = [
    ...(canAccessLeaderFinance
      ? [{ to: '/portal/leader?tab=finance', icon: Landmark, label: 'Department Financials', isDefault: true }]
      : []),
    { to: '/portal/leader?tab=roster', icon: Users, label: 'Team Roster', isDefault: !canAccessLeaderFinance },
    ...(canAccessLeaderWelfare
      ? [{ to: '/portal/leader?tab=welfare', icon: Heart, label: 'Welfare & Dues', isDefault: false }]
      : [])
  ];

  const canViewFinanceConsole = can('manage_finances') || can('view_finances');
  const financeLinks = [
    ...(canViewFinanceConsole ? [
      { to: '/portal/finance?tab=ledger', icon: Landmark, label: 'Financial Ledger', isDefault: true },
      { to: '/portal/finance?tab=documents', icon: ShieldCheck, label: 'Documents & Approvals', isDefault: false },
      { to: '/portal/finance?tab=transfers', icon: ArrowRightLeft, label: 'Internal Transfers', isDefault: false }
    ] : []),
    ...(canViewFinanceConsole || can('approve_requisitions')
      ? [{ to: '/portal/finance?tab=requisitions', icon: ShoppingCart, label: 'Ministry Proposals', isDefault: !canViewFinanceConsole }]
      : []),
    ...(canViewFinanceConsole ? [
      { to: '/portal/finance?tab=event_budgets', icon: Calendar, label: 'Event Budgets', isDefault: false }
    ] : []),
    ...(canViewFinanceConsole || can('manage_welfare')
      ? [{ to: '/portal/finance?tab=welfare', icon: Heart, label: 'Church Welfare & Quotas', isDefault: !canViewFinanceConsole && !can('approve_requisitions') }]
      : []),
    ...(canViewFinanceConsole ? [
      { to: '/portal/finance?tab=setup', icon: Settings, label: 'Accounting Setup', isDefault: false },
      { to: '/portal/finance?tab=gateways', icon: CreditCard, label: 'Payment Channels', isDefault: false },
      ...(can('manage_finances') || can('view_finances')
        ? [{ to: '/portal/admin?tab=financials', icon: DollarSign, label: 'Tithes & Giving Ledger', isDefault: false }]
        : [])
    ] : [])
  ];

  const allAdminLinks: Array<{ to: string; icon: any; label: string; isDefault: boolean; permission?: string; permissions?: string[]; superAdminOnly?: boolean }> = [
    { to: '/portal/admin?tab=overview', icon: LayoutDashboard, label: 'Admin Overview', isDefault: true },
    { to: '/portal/admin?tab=events', icon: Calendar, label: 'Events & Calendar', isDefault: false, permission: 'manage_events' },
    { to: '/portal/admin?tab=attendance', icon: UserCheck, label: 'Attendance Tracking', isDefault: false, permissions: ['manage_attendance', 'view_attendance'] },
    { to: '/portal/admin?tab=resources', icon: FileText, label: 'Church Resources', isDefault: false, permission: 'manage_resources' },
    { to: '/portal/admin?tab=surveys', icon: ClipboardList, label: 'Post-Event Surveys', isDefault: false, permission: 'manage_surveys' },
    { to: '/portal/admin?tab=users', icon: Users, label: 'Congregation Roster', isDefault: false, permission: 'manage_members' },
    { to: '/portal/admin?tab=roles', icon: ShieldCheck, label: 'Roles & Governance', isDefault: false, permission: 'manage_roles' },
    { to: '/portal/admin?tab=ministries', icon: Building2, label: 'Departments & Teams', isDefault: false, permission: 'manage_ministries' },
    { to: '/portal/admin?tab=welfare', icon: Heart, label: 'Church Welfare & Quotas', isDefault: false, permissions: ['manage_welfare', 'manage_finances', 'view_finances'] },
    { to: '/portal/admin?tab=streaming', icon: Video, label: 'Broadcast Studio', isDefault: false, permission: 'manage_streams' },
    { to: '/portal/admin?tab=multitenant', icon: Layers, label: 'Branches & Districts', isDefault: false, permission: 'manage_branches' },
    { to: '/portal/admin?tab=inquiries', icon: Mail, label: 'Contact Enquiries', isDefault: false, permissions: ['manage_members', 'manage_branches', 'view_members'] },
    { to: '/portal/admin?tab=audit', icon: ClipboardList, label: 'Audit Logs', isDefault: false, permission: 'view_audit_logs' },
    { to: '/portal/admin?tab=cms', icon: Globe, label: 'Website CMS', isDefault: false, superAdminOnly: true },
    { to: '/portal/admin?tab=settings', icon: Settings, label: 'Church Settings', isDefault: false, permission: 'manage_branches' }
  ];
  const adminLinks = allAdminLinks.filter(link =>
    (!link.superAdminOnly || Boolean(resolution?.isSuperAdmin)) &&
    (link.permissions ? link.permissions.some(p => can(p)) : !link.permission || can(link.permission))
  );

  const consoleConfig: Record<
    ConsoleKey,
    {
      label: string;
      headerTextClass: string;
      activeLinkClass: string;
      hoverLinkClass: string;
      links: typeof churchLifeLinks;
      basePath: string;
    }
  > = {
    member: {
      label: 'Member Portal',
      headerTextClass: 'text-slate-500',
      activeLinkClass: 'bg-indigo-600 text-white shadow-md shadow-indigo-100',
      hoverLinkClass: 'text-slate-600 hover:bg-slate-100 hover:text-indigo-600',
      links: churchLifeLinks,
      basePath: '/portal'
    },
    admin: {
      label: 'Pastoral & Admin',
      headerTextClass: 'text-indigo-700',
      activeLinkClass: 'bg-indigo-600 text-white shadow-md shadow-indigo-100',
      hoverLinkClass: 'text-slate-600 hover:bg-slate-100 hover:text-indigo-600',
      links: adminLinks,
      basePath: '/portal/admin'
    },
    finance: {
      label: 'Finance & Treasury',
      headerTextClass: 'text-emerald-700',
      activeLinkClass: 'bg-emerald-600 text-white shadow-md shadow-emerald-100',
      hoverLinkClass: 'text-slate-600 hover:bg-emerald-50 hover:text-emerald-700',
      links: financeLinks,
      basePath: '/portal/finance'
    },
    leader: {
      label: 'Department Leadership',
      headerTextClass: 'text-amber-700',
      activeLinkClass: 'bg-amber-600 text-white shadow-md shadow-amber-100',
      hoverLinkClass: 'text-slate-600 hover:bg-amber-50 hover:text-amber-700',
      links: leaderLinks,
      basePath: '/portal/leader'
    }
  };

  const activeConfig = consoleConfig[effectiveConsole];

  const renderContent = (isCollapsed: boolean) => (
    <div className="flex flex-col h-full bg-white">
      {/* Unified Top Brand Row (Exact h-16 height to merge seamlessly with Portal Header) */}
      <div className={`${isCollapsed ? 'px-2 justify-center gap-1' : 'px-4 justify-between gap-2'} h-16 shrink-0 border-b border-slate-200 flex items-center`}>
        <Link
          to={activeConfig.basePath}
          onClick={onClose}
          title={churchProfile.main_title || 'FaithConnect'}
          className="flex items-center gap-2.5 min-w-0"
        >
          <div className={`${isCollapsed ? 'w-8 h-8 text-xs' : 'w-9 h-9 text-sm'} bg-indigo-600 rounded-xl flex items-center justify-center text-white font-extrabold shadow-sm shadow-indigo-100 hover:bg-indigo-700 transition-colors overflow-hidden shrink-0`}>
            {churchProfile.logo_url ? (
              <img src={churchProfile.logo_url} alt="Logo" className="w-full h-full object-cover" />
            ) : (
              'FC'
            )}
          </div>
          {!isCollapsed && (
            <div className="min-w-0 flex flex-col">
              <span className="text-base font-black text-slate-900 leading-none tracking-tight truncate">
                {renderStyledMainTitle(churchProfile.main_title || 'FaithConnect')}
              </span>
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-tight truncate mt-0.5">
                {headerSubtle}
              </span>
            </div>
          )}
        </Link>

        {onToggleDesktopCollapse && (
          <button
            type="button"
            onClick={onToggleDesktopCollapse}
            className="hidden md:inline-flex p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-slate-100 cursor-pointer shrink-0 transition-colors"
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {isCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={18} />}
          </button>
        )}

        {onClose && !isCollapsed && (
          <button 
            type="button"
            onClick={onClose} 
            className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
            aria-label="Close sidebar"
          >
            <X size={18} />
          </button>
        )}
      </div>

      {/* Single Active Console Menu List */}
      <div className={`${isCollapsed ? 'p-2.5' : 'p-3.5'} flex-1 overflow-y-auto`}>
        {!isCollapsed && (
          <p className={`px-3 text-[10px] font-extrabold uppercase tracking-widest mb-2 ${activeConfig.headerTextClass}`}>
            {activeConfig.label}
          </p>
        )}
        <div className="space-y-1">
          {activeConfig.links.map((link) => {
            const currentFull = location.pathname + location.search;
            const hasQuery = link.to.includes('?');
            const isActive = hasQuery
              ? currentFull === link.to || (link.isDefault && location.pathname === activeConfig.basePath && !location.search)
              : location.pathname === link.to && !location.search;
            return (
              <Link
                key={link.to}
                to={link.to}
                onClick={onClose}
                title={isCollapsed ? link.label : undefined}
                aria-label={link.label}
                className={`flex items-center ${isCollapsed ? 'justify-center p-2.5' : 'gap-3 px-3.5 py-2'} rounded-xl text-xs font-bold transition-all ${
                  isActive ? activeConfig.activeLinkClass : activeConfig.hoverLinkClass
                }`}
              >
                <link.icon size={isCollapsed ? 18 : 16} className="shrink-0" />
                {!isCollapsed && <span className="truncate">{link.label}</span>}
              </Link>
            );
          })}
        </div>
      </div>

      {/* Inspirational Footer */}
      {!isCollapsed && (
        <div className="p-4 border-t border-slate-100 bg-slate-50/50 shrink-0">
          <div className="p-3 bg-white rounded-2xl border border-slate-200 shadow-sm">
            <p className="text-[11px] text-slate-700 italic font-serif leading-relaxed">
              "For where two or three gather in my name, there am I with them."
            </p>
            <p className="text-[10px] font-bold text-indigo-600 mt-1 text-right">— Matthew 18:20</p>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop Persistent Collapsible Sidebar (Full-height sticky shell seamlessly merged with header) */}
      <aside
        className={`hidden md:flex md:flex-col md:sticky md:top-0 md:h-screen shrink-0 ${
          desktopCollapsed ? 'w-20' : 'w-64'
        } bg-white border-r border-slate-200 z-30 transition-[width] duration-200`}
      >
        {renderContent(desktopCollapsed)}
      </aside>

      {/* Mobile Slide-Over Drawer with Backdrop */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[98] md:hidden flex">
          <div 
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm transition-opacity" 
            onClick={onClose} 
          />
          <aside className="relative w-72 max-w-[85vw] h-full bg-white shadow-2xl flex flex-col z-10 animate-in slide-in-from-left duration-200">
            {renderContent(false)}
          </aside>
        </div>
      )}
    </>
  );
};

// --- Auth Modal & Page with the "X" Close Button ---

interface AuthCardProps {
  initialSignUp?: boolean;
  initialSetupToken?: string;
  initialEmail?: string;
  externalError?: string | null;
  onClearExternalError?: () => void;
  onClose?: () => void;
}

export const AuthCard: React.FC<AuthCardProps> = ({
  initialSignUp = false,
  initialSetupToken = '',
  initialEmail = '',
  externalError = null,
  onClearExternalError,
  onClose
}) => {
  const authClient: any = supabase;
  const [isSetupMode, setIsSetupMode] = useState(Boolean(initialSetupToken) && isSupabaseMockMode);
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [setupToken, setSetupToken] = useState(initialSetupToken);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    initialSignUp && !initialSetupToken
      ? 'Public self-registration is disabled. Please ask a church administrator to add you to the member directory and provision portal access.'
      : null
  );
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [developmentDemoAccounts] = useState<DevelopmentDemoAccount[]>(() => {
    if (!supabaseAuthEnabled || !import.meta.env.DEV || typeof window === 'undefined') return [];
    try {
      const parsed = JSON.parse(window.sessionStorage.getItem(DEVELOPMENT_DEMO_ACCOUNTS_SESSION_KEY) || '[]');
      return Array.isArray(parsed)
        ? parsed.filter((account: any) =>
            typeof account?.email === 'string' &&
            typeof account?.password === 'string' &&
            typeof account?.name === 'string' &&
            typeof account?.role === 'string'
          )
        : [];
    } catch {
      return [];
    }
  });

  const navigate = useNavigate();

  useEffect(() => {
    if (initialSetupToken && isSupabaseMockMode) {
      setIsSetupMode(true);
      setSetupToken(initialSetupToken);
      if (initialEmail) setEmail(initialEmail);
      setError(null);
    } else if (initialSignUp) {
      setError('Public self-registration is disabled. Please ask a church administrator to add you to the member directory and provision portal access.');
    }
  }, [initialSignUp, initialSetupToken, initialEmail]);

  const handleClose = () => {
    if (onClose) {
      onClose();
    } else {
      navigate('/');
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    onClearExternalError?.();
    setSuccessMsg(null);

    try {
      if (isSetupMode && !isSupabaseMockMode) {
        throw new Error('Portal activation is managed by an administrator. Ask an administrator to provision your account and send a secure sign-in link.');
      } else if (isSetupMode && typeof supabase.auth.completePasswordSetup === 'function') {
        const { error: setupErr } = await supabase.auth.completePasswordSetup({
          email: email.trim(),
          setupToken: setupToken.trim(),
          newPassword: password
        });
        if (setupErr) throw setupErr;

        setSuccessMsg("Portal access activated! Redirecting to your portal...");
        setTimeout(() => {
          if (onClose) onClose();
          navigate('/portal');
        }, 700);
      } else if (isSupabaseConfigured && !password.trim()) {
        const redirectUrl = `${window.location.origin}${window.location.pathname}`;
        const { error: otpErr } = await authClient.auth.signInWithOtp({
          email: email.trim(),
          options: {
            shouldCreateUser: false,
            emailRedirectTo: redirectUrl
          }
        });
        if (otpErr) throw otpErr;
        setSuccessMsg('If this email belongs to a provisioned portal account, a secure sign-in link has been sent. Open it in this browser to continue.');
      } else {
        const { error: signInErr } = await authClient.auth.signInWithPassword({
          email: email.trim(),
          password
        });

        if (signInErr) throw signInErr;

        setSuccessMsg("Login successful! Redirecting...");
        setTimeout(() => {
          if (onClose) onClose();
          navigate('/portal');
        }, 500);
      }
    } catch (err: any) {
      setError(err?.message || "An authentication error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // Quick 1-click Demo Login
  const handleQuickDemo = async (demoEmail: string, demoPassword?: string) => {
    if (!isSupabaseMockMode && (!import.meta.env.DEV || !demoPassword)) {
      setError('Live demo accounts are available only in development after a Super Admin provisions them.');
      return;
    }
    setLoading(true);
    setError(null);
    onClearExternalError?.();
    try {
      const { error: demoErr } = await authClient.auth.signInWithPassword({
        email: demoEmail,
        password: isSupabaseMockMode ? 'password123' : demoPassword
      });
      if (demoErr) throw demoErr;
      if (onClose) onClose();
      navigate('/portal');
    } catch (err: any) {
      setError(err?.message || "Demo login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
      {/* Prominent 'X' Close Button */}
      <button 
        type="button"
        onClick={handleClose}
        aria-label="Close dialog"
        title="Close form"
        className="absolute top-4 right-4 w-9 h-9 rounded-full bg-black/20 hover:bg-black/40 text-white flex items-center justify-center transition-all cursor-pointer z-30 focus:outline-none focus:ring-2 focus:ring-white"
      >
        <X size={20} />
      </button>

      {/* Header Banner */}
      <div className="p-8 text-center bg-gradient-to-br from-indigo-600 via-indigo-700 to-indigo-800 text-white relative">
        <div className="w-12 h-12 bg-white/15 rounded-2xl flex items-center justify-center mx-auto mb-3 backdrop-blur-md shadow-inner">
          <ShieldCheck size={28} className="text-white" />
        </div>
        <h2 className="text-2xl font-black tracking-tight">FaithConnect</h2>
        <p className="text-indigo-100 text-xs mt-1">
          {isSetupMode
            ? 'Activate Your Portal Invitation & Set Password'
            : 'Welcome back to Grace Cathedral Portal'}
        </p>
      </div>

      {/* Form Content */}
      <form onSubmit={handleAuth} className="p-6 sm:p-8 space-y-4 max-h-[75vh] overflow-y-auto">
        {(error || externalError) && (
          <div role="alert" className="p-3.5 text-sm font-semibold rounded-xl border bg-rose-50 text-rose-700 border-rose-200 flex items-start gap-2.5">
            <AlertCircle size={18} className="flex-shrink-0 mt-0.5" />
            <span>{error || externalError}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-3.5 text-sm font-semibold rounded-xl border bg-emerald-50 text-emerald-700 border-emerald-200 flex items-center gap-2.5">
            <CheckCircle2 size={18} className="flex-shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="space-y-1">
          <label className="text-xs font-bold text-slate-600 uppercase">Email Address</label>
          <input 
            type="email" 
            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:bg-white outline-none text-sm font-medium transition-all"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="yourname@domain.com"
            required
          />
        </div>

        {isSetupMode && (
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-600 uppercase">Activation Token</label>
            <input 
              type="text" 
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:bg-white outline-none text-xs font-mono transition-all"
              value={setupToken}
              onChange={(e) => setSetupToken(e.target.value)}
              placeholder="setup_..."
              required
            />
          </div>
        )}

        <div className="space-y-1">
          <label className="text-xs font-bold text-slate-600 uppercase">
            {isSetupMode ? 'Choose New Password (min 6 characters)' : supabaseAuthEnabled ? 'Password (leave blank for a secure email link)' : 'Password'}
          </label>
          <input 
            type="password" 
            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:bg-white outline-none text-sm font-medium transition-all"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            required={!supabaseAuthEnabled}
          />
        </div>

        <button 
          type="submit" 
          disabled={loading}
          className="w-full py-3.5 mt-2 bg-indigo-600 text-white font-bold rounded-xl hover:bg-indigo-700 disabled:opacity-50 transition-all shadow-md shadow-indigo-100 flex items-center justify-center gap-2 cursor-pointer"
        >
          {loading ? (
            <span>Processing...</span>
          ) : (
            <span>
              {isSetupMode
                ? 'Activate Portal & Sign In'
                : 'Sign In to Portal'}
            </span>
          )}
        </button>

        <div className="pt-2 text-center space-y-1.5">
          <p className="text-[11px] text-slate-500">
            Member accounts are provisioned by your church branch administrator.
          </p>
          {isSupabaseMockMode && <button
            type="button"
            onClick={() => {
              setIsSetupMode(!isSetupMode);
              setError(null);
            }}
            className="text-[11px] font-semibold text-slate-500 hover:text-indigo-600 transition-colors cursor-pointer block mx-auto"
          >
            {isSetupMode ? 'Back to Standard Sign In' : 'Have an invitation token? Activate Portal Access'}
          </button>}
        </div>

        {/* Mock-only demo accounts; never authenticate against the live database. */}
        {isSupabaseMockMode && <div className="pt-3 border-t border-slate-100">
          <p className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mb-2.5 text-center">
            Development mock authentication active (non-production local mode)
          </p>
          <p className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider mb-2 text-center">
            ⚡ Quick 1-Click Demo Accounts
          </p>
          <div className="grid grid-cols-2 gap-2">
            {[
              { email: 'admin@faithconnect.church', name: 'David Miller', role: 'Super Admin' },
              { email: 'churchadmin@faithconnect.church', name: 'Daniel Williams', role: 'Admin' },
              { email: 'bishop@faithconnect.church', name: 'Michael Thomas', role: 'District Admin' },
              { email: 'pastor@faithconnect.church', name: 'Sarah Johnson', role: 'Pastor' },
              { email: 'finance@faithconnect.church', name: 'Esther Kamara', role: 'Finance Officer' },
              { email: 'worship@faithconnect.church', name: 'Hannah Adams', role: 'Leader' },
              { email: 'worker@faithconnect.church', name: 'Joseph Conteh', role: 'Worker' },
              { email: 'member@faithconnect.church', name: 'Grace Campbell', role: 'Member' }
            ].map(account => (
              <button
                key={account.email}
                type="button"
                onClick={() => handleQuickDemo(account.email)}
                className="p-2 text-left bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 rounded-xl transition-all group cursor-pointer"
              >
                <div className="text-xs font-bold text-slate-800 group-hover:text-indigo-600">{account.name}</div>
                <div className="text-[10px] text-slate-400 font-semibold">{account.role}</div>
              </button>
            ))}
          </div>
        </div>}

        {false && supabaseAuthEnabled && import.meta.env.DEV && (
          <div className="pt-3 border-t border-slate-100">
            <p className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider mb-2 text-center">
              Development Supabase Demo Accounts
            </p>
            {developmentDemoAccounts.length > 0 ? (
              <div className="grid grid-cols-2 gap-2">
                {developmentDemoAccounts.map(account => (
                  <button
                    key={account.email}
                    type="button"
                    disabled={loading}
                    onClick={() => handleQuickDemo(account.email, account.password)}
                    className="p-2 text-left bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-xl transition-all disabled:opacity-50"
                  >
                    <div className="text-xs font-bold text-slate-800">{account.name}</div>
                    <div className="text-[10px] text-slate-500 font-semibold capitalize">{account.role.replace(/_/g, ' ')}</div>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[11px] leading-relaxed text-slate-500 text-center">
                Sign in with the development Super Admin account, then choose <strong>Prepare demo accounts</strong> in the portal header. The accounts will be available here for this browser session.
              </p>
            )}
          </div>
        )}

        {/* Back to Home Link */}
        <div className="text-center pt-2">
          <button 
            type="button" 
            onClick={handleClose} 
            className="text-xs text-slate-400 hover:text-slate-600 flex items-center justify-center gap-1 mx-auto cursor-pointer"
          >
            <X size={14} /> Close and return to home
          </button>
        </div>
      </form>
    </div>
  );
};

// --- Direct /auth route wrapper ---
const AuthRoutePage = ({
  profile,
  session,
  authError,
  onClearAuthError
}: {
  profile: Profile | null;
  session: any;
  authError?: string | null;
  onClearAuthError?: () => void;
}) => {
  const location = useLocation();
  const fallbackSearch = typeof window !== 'undefined' ? window.location.search : '';
  const searchParams = new URLSearchParams(location.search || fallbackSearch);
  const initialSignUp = searchParams.get('signup') === 'true';
  const initialSetupToken = searchParams.get('setup') || '';
  const initialEmail = searchParams.get('email') || '';
  const navigate = useNavigate();

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4 md:p-6">
      <div className="w-full max-w-md space-y-3">
        {session && profile && (
          <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 flex items-center justify-between text-xs">
            <div>
              <p className="font-bold text-indigo-900">Signed in as {profile.first_name} {profile.last_name}</p>
              <p className="text-indigo-600 capitalize">{profile.primary_role?.replace('_', ' ')}</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/portal')}
              className="px-3.5 py-1.5 bg-indigo-600 text-white font-bold rounded-xl hover:bg-indigo-700 transition-colors shadow-sm cursor-pointer"
            >
              Enter Portal &rarr;
            </button>
          </div>
        )}
        <AuthCard
          initialSignUp={initialSignUp}
          initialSetupToken={initialSetupToken}
          initialEmail={initialEmail}
          externalError={authError}
          onClearExternalError={onClearAuthError}
          onClose={() => navigate('/')}
        />
      </div>
    </div>
  );
};

// --- Portal Overview Page (Single Church Focus) ---

const OverviewPage = ({ profile }: { profile: Profile | null }) => {
  const [churchProfile, setChurchProfile] = useState(() => getChurchProfile());
  const branchName = useBranchName(profile?.branch_id);
  const [liveStream, setLiveStream] = useState<Stream | null>(null);
  const [upcomingEvents, setUpcomingEvents] = useState<{ event: ChurchEvent; nextStartTime: string; nextLocation: string }[]>([]);
  const [blessingClaimed, setBlessingClaimed] = useState<Record<string, boolean>>({});
  const [showCelebrationToast, setShowCelebrationToast] = useState(true);

  const [celebrations, setCelebrations] = useState<{
    id: string;
    type: 'birthday' | 'baptism' | 'marriage';
    title: string;
    description: string;
    dateLabel: string;
    years?: number;
    isToday?: boolean;
  }[]>([]);

  useEffect(() => {
    const handleChurchUpdate = () => setChurchProfile(getChurchProfile());
    window.addEventListener('church-profile-updated', handleChurchUpdate);
    return () => window.removeEventListener('church-profile-updated', handleChurchUpdate);
  }, []);

  useEffect(() => {
    let active = true;
    const loadData = async () => {
      try {
        const [allStreams, { data: evData }] = await Promise.all([
          listStreams().catch(() => [] as Stream[]),
          supabase.from('events').select('*').order('start_time', { ascending: true })
        ]);
        if (!active) return;
        const activeLive = allStreams.find(s => s.status === 'live') || null;
        setLiveStream(activeLive);
        if (evData && Array.isArray(evData)) {
          const syncedEvents = await syncPastRecurringEventsAutomatically(evData as ChurchEvent[]);
          if (!active) return;
          const allEvents = syncedEvents.filter(ev => ev.status !== 'cancelled');
          const now = new Date();
          const nowTime = now.getTime();
          const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
          const horizonEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 180, 23, 59, 59, 999);

          const rawOccurrences = allEvents.flatMap(ev =>
            generateEventOccurrences(ev, startOfToday, horizonEnd)
          );
          const resolvedOccurrences = resolveOccurrencePreemption(rawOccurrences).filter(
            occ => occ.status !== 'cancelled' && new Date(occ.end_time || occ.start_time).getTime() >= nowTime
          );

          const eventMap = new Map(allEvents.map(ev => [ev.id, ev]));
          const soonestByEventId = new Map<string, { event: ChurchEvent; nextStartTime: string; nextLocation: string }>();

          resolvedOccurrences.forEach(occ => {
            const parent = eventMap.get(occ.event_id);
            if (!parent) return;
            const prev = soonestByEventId.get(occ.event_id);
            if (!prev || new Date(occ.start_time).getTime() < new Date(prev.nextStartTime).getTime()) {
              soonestByEventId.set(occ.event_id, {
                event: parent,
                nextStartTime: occ.start_time,
                nextLocation: occ.override_location || occ.location || parent.location
              });
            }
          });

          // Include upcoming one-time/annual events beyond the 180-day horizon if fewer than 3 found
          allEvents.forEach(ev => {
            if (soonestByEventId.has(ev.id)) return;
            const endDt = new Date(ev.end_time || ev.start_time);
            if (!Number.isNaN(endDt.getTime()) && endDt.getTime() >= nowTime) {
              soonestByEventId.set(ev.id, {
                event: ev,
                nextStartTime: ev.start_time,
                nextLocation: ev.location
              });
            }
          });

          const topUpcoming = Array.from(soonestByEventId.values())
            .sort((a, b) => new Date(a.nextStartTime).getTime() - new Date(b.nextStartTime).getTime())
            .slice(0, 3);

          setUpcomingEvents(topUpcoming);
        }
      } catch (err) {
        console.warn('Unable to load overview highlights:', err);
      }
    };
    loadData();

    const handleEventsSync = () => {
      loadData();
    };
    const handleStorageSync = (e: StorageEvent) => {
      if (
        e.key === 'faithconnect_db_v2' ||
        e.key === 'faithconnect_occurrence_overrides_v1' ||
        e.key === 'faithconnect_event_accounts_v1'
      ) {
        loadData();
      }
    };

    window.addEventListener('church_events_updated', handleEventsSync);
    window.addEventListener(STREAMS_UPDATED_EVENT, handleEventsSync);
    window.addEventListener('storage', handleStorageSync);
    const unsubscribeStreams = subscribeToStreamsFeed({
      onStreamChanged: () => {
        loadData();
      }
    });
    return () => {
      active = false;
      unsubscribeStreams();
      window.removeEventListener('church_events_updated', handleEventsSync);
      window.removeEventListener(STREAMS_UPDATED_EVENT, handleEventsSync);
      window.removeEventListener('storage', handleStorageSync);
    };
  }, []);

  useEffect(() => {
    if (!profile) return;

    const today = new Date();
    const curMonth = today.getMonth();
    const curDay = today.getDate();
    const curYear = today.getFullYear();

    const activeList: {
      id: string;
      type: 'birthday' | 'baptism' | 'marriage';
      title: string;
      description: string;
      dateLabel: string;
      years?: number;
      isToday?: boolean;
    }[] = [];

    // 1. Scan Birthday
    const dob = profile.date_of_birth;
    if (dob) {
      const d = new Date(dob);
      if (!Number.isNaN(d.getTime()) && d.getMonth() === curMonth) {
        const isToday = d.getDate() === curDay;
        activeList.push({
          id: 'bday',
          type: 'birthday',
          title: isToday ? `Happy Birthday, ${profile.first_name}` : `Birthday Month Celebration`,
          description: isToday
            ? `Your church family rejoices with you today. "The Lord bless you and keep you." (Numbers 6:24)`
            : `Celebrating your birthday this month (${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}). May God's favor surround you.`,
          dateLabel: d.toLocaleDateString([], { month: 'short', day: 'numeric' }),
          isToday
        });
      }
    }

    // 2. Scan Water Baptism Anniversary
    const bapDate = profile.baptism_date;
    if (bapDate) {
      const bd = new Date(bapDate);
      if (!Number.isNaN(bd.getTime()) && bd.getMonth() === curMonth) {
        const years = Math.max(1, curYear - bd.getFullYear());
        const isToday = bd.getDate() === curDay;
        activeList.push({
          id: 'baptism',
          type: 'baptism',
          title: `${years}-Year Water Baptism Anniversary`,
          description: isToday
            ? `Today marks ${years} years since your water baptism. "The new creation has come." (2 Cor 5:17)`
            : `Commemorating ${years} years since your water baptism (${bd.toLocaleDateString([], { month: 'short', day: 'numeric' })}).`,
          dateLabel: bd.toLocaleDateString([], { month: 'short', day: 'numeric' }),
          years,
          isToday
        });
      }
    }

    // 3. Scan Wedding / Marriage Anniversary (only when married with a recorded date)
    if (profile.marital_status === 'Married' && profile.marriage_date) {
      const md = new Date(profile.marriage_date);
      if (!Number.isNaN(md.getTime()) && md.getMonth() === curMonth) {
        const years = Math.max(1, curYear - md.getFullYear());
        const isToday = md.getDate() === curDay;
        activeList.push({
          id: 'marriage',
          type: 'marriage',
          title: `${years}-Year Wedding Anniversary`,
          description: isToday
            ? `Happy Wedding Anniversary today. May your home be filled with peace and abundant grace.`
            : `Celebrating ${years} years of Holy Matrimony (${md.toLocaleDateString([], { month: 'short', day: 'numeric' })}).`,
          dateLabel: md.toLocaleDateString([], { month: 'short', day: 'numeric' }),
          years,
          isToday
        });
      }
    }

    setCelebrations(activeList);
  }, [profile]);

  const campusLabel = branchName || churchProfile.subtle_title || churchProfile.name || 'Grace Cathedral';
  const mainBrandTitle = churchProfile.main_title || 'FaithConnect';
  const formattedRole = (profile?.primary_role || 'member').replace(/_/g, ' ');
  const departmentLabel = profile?.assigned_department || profile?.department_name || 'General Congregation';

  const serviceGatherings = churchProfile.service_times?.length
    ? churchProfile.service_times.map((slot, idx) => ({
        title: slot.includes(':') ? slot.split(':')[0].trim() : `Weekly Gathering ${idx + 1}`,
        time: slot.includes(':') ? slot.split(':').slice(1).join(':').trim() : slot,
        location: `${campusLabel} Main Sanctuary`,
        category: idx === 0 ? 'Main Worship' : 'Weekly Service'
      }))
    : [
        {
          title: 'Sunday Worship Service',
          time: 'Sundays · 9:00 AM & 11:30 AM',
          location: 'Main Sanctuary & Live Broadcast',
          category: 'Main Worship'
        },
        {
          title: 'Midweek Bible Study & Communion',
          time: 'Wednesdays · 7:00 PM',
          location: 'Fellowship Hall & Live Stream',
          category: 'Word & Prayer'
        },
        {
          title: 'Friday Intercessory Prayer Vigil',
          time: 'Fridays · 9:00 PM',
          location: 'Main Sanctuary',
          category: 'Prayer'
        }
      ];

  const familyMilestones = [
    { name: 'Grace Campbell', initials: 'GC', bDate: 'Oct 17, 2022', years: 4, role: 'Active Member' },
    { name: 'Min. Samuel Okonkwo', initials: 'SO', bDate: 'Oct 28, 2021', years: 5, role: 'Youth Leader' },
    { name: 'Elijah Wright', initials: 'EW', bDate: 'Oct 10, 2020', years: 6, role: 'Worship Worker' },
    { name: 'Rebecca Foster', initials: 'RF', bDate: 'Oct 22, 2023', years: 3, role: 'Communion Servant' }
  ];

  const quickActions = [
    {
      to: '/portal/streaming',
      title: 'Live Sanctuary',
      description: 'Join services online and worship together.',
      icon: Video,
      iconClasses: 'bg-rose-50 text-rose-600 group-hover:bg-rose-600 group-hover:text-white'
    },
    {
      to: '/portal/giving',
      title: 'Giving & Tithes',
      description: 'Contribute tithes, offerings, and special funds.',
      icon: DollarSign,
      iconClasses: 'bg-emerald-50 text-emerald-600 group-hover:bg-emerald-600 group-hover:text-white'
    },
    {
      to: '/portal/ministries',
      title: 'Ministries & Teams',
      description: 'Serve with choir, ushers, media, or outreach.',
      icon: Building2,
      iconClasses: 'bg-indigo-50 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white'
    },
    {
      to: '/portal/prayer',
      title: 'Prayer Wall',
      description: 'Share requests and pray for church family.',
      icon: Heart,
      iconClasses: 'bg-amber-50 text-amber-600 group-hover:bg-amber-600 group-hover:text-white'
    }
  ];

  return (
    <div className="space-y-4 sm:space-y-6 pb-8 sm:pb-12">
      {/* Primary Church Welcome & Broadcast Focal Hero */}
      <section className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-4 sm:p-7 lg:p-8 text-white">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-6">
          <div className="space-y-2 sm:space-y-2.5 max-w-2xl min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] sm:text-xs text-indigo-200 font-semibold">
              <span className="text-amber-300 font-bold">{mainBrandTitle}</span>
              <span aria-hidden="true">·</span>
              <span>{campusLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{formattedRole}</span>
            </div>

            <h1 className="text-xl sm:text-3xl font-black tracking-tight text-white leading-tight break-words">
              Welcome, {profile?.first_name || 'Beloved'}
            </h1>

            <p className="text-xs sm:text-sm text-indigo-100/90 leading-relaxed max-w-xl">
              {churchProfile.mission_statement || 'Engage with weekly worship services, stay connected with your ministry team, steward your giving, and submit prayer requests.'}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-stretch sm:items-center lg:items-stretch xl:items-center gap-2.5 shrink-0">
            {liveStream ? (
              <Link
                to="/portal/streaming"
                className="min-h-[44px] sm:min-h-[42px] px-5 py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Radio size={15} className="shrink-0" />
                <span>Join Live Stream ({liveStream.view_count || 148})</span>
              </Link>
            ) : (
              <Link
                to="/portal/streaming"
                className="min-h-[44px] sm:min-h-[42px] px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Play size={15} className="shrink-0" />
                <span>Watch Worship Stream</span>
              </Link>
            )}

            <Link
              to="/portal/giving"
              className="min-h-[44px] sm:min-h-[42px] px-4 py-2.5 bg-white/10 hover:bg-white/15 border border-white/15 text-white rounded-xl text-xs font-bold transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <DollarSign size={15} className="shrink-0 text-emerald-300" />
              <span>Give Tithe & Offering</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Live Broadcast Alert Strip (shown only during active stream) */}
      {liveStream && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-start sm:items-center gap-3 sm:gap-3.5 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 bg-rose-600 text-white rounded-xl flex items-center justify-center shrink-0">
              <Radio size={18} className="sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] sm:text-xs">
                <span className="font-black text-rose-700 uppercase tracking-wide">Live Sanctuary Broadcast</span>
                <span aria-hidden="true" className="text-rose-300">·</span>
                <span className="font-bold text-rose-700 tabular-nums">{liveStream.view_count || 148} worshipping online</span>
              </div>
              <h3 className="text-sm sm:text-base font-black text-slate-900 mt-0.5 line-clamp-2 sm:truncate">{liveStream.title}</h3>
              {liveStream.description && (
                <p className="text-xs text-slate-600 line-clamp-1">{liveStream.description}</p>
              )}
            </div>
          </div>

          <Link
            to="/portal/streaming"
            className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            <Play size={14} fill="currentColor" />
            <span>Open Broadcast</span>
          </Link>
        </div>
      )}

      {/* Compact Milestone Celebrations Strip (when applicable) */}
      {showCelebrationToast && celebrations.length > 0 && (
        <section className="bg-amber-50/70 border border-amber-200 rounded-2xl p-3.5 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2.5 sm:gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles size={16} className="text-amber-700 shrink-0" />
              <h2 className="text-sm font-black text-slate-900 truncate">Personal Milestone Celebrations</h2>
            </div>
            <button
              type="button"
              onClick={() => setShowCelebrationToast(false)}
              className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-1.5 text-slate-500 hover:text-slate-800 hover:bg-amber-100 rounded-lg transition-colors cursor-pointer shrink-0 flex items-center justify-center"
              aria-label="Dismiss celebrations"
            >
              <X size={16} />
            </button>
          </div>

          <div className={`grid grid-cols-1 ${celebrations.length > 1 ? 'md:grid-cols-2' : ''} gap-3`}>
            {celebrations.map((item) => {
              const claimed = Boolean(blessingClaimed[item.id]);
              return (
                <div
                  key={item.id}
                  className="bg-white border border-amber-200/80 rounded-xl p-3.5 sm:p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 text-[11px] font-bold text-amber-800">
                      <span>{item.isToday ? 'Today' : 'This Month'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{item.dateLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{campusLabel}</span>
                    </div>
                    <h3 className="text-sm font-black text-slate-900 break-words">{item.title}</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{item.description}</p>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 pt-1">
                    {item.type === 'baptism' && (
                      <Link
                        to="/portal/profile"
                        className="w-full sm:w-auto min-h-[44px] sm:min-h-[36px] px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-lg text-xs font-bold transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Award size={14} className="text-amber-700 shrink-0" />
                        <span>View Certificate</span>
                      </Link>
                    )}

                    <button
                      type="button"
                      onClick={() => setBlessingClaimed(prev => ({ ...prev, [item.id]: true }))}
                      disabled={claimed}
                      className={`w-full sm:w-auto min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                        claimed
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 cursor-default'
                          : 'bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer'
                      }`}
                    >
                      {claimed ? <CheckCircle2 size={14} /> : <Heart size={14} />}
                      <span>{claimed ? 'Pastoral Blessing Received' : 'Receive Pastoral Blessing'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Quick Action Navigation Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {quickActions.map((action) => {
          const IconComp = action.icon;
          return (
            <Link
              key={action.to}
              to={action.to}
              className="bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200 hover:border-indigo-300 transition-colors group flex items-center sm:items-start gap-3 sm:gap-3.5 min-w-0 min-h-[68px]"
            >
              <div className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center shrink-0 transition-colors ${action.iconClasses}`}>
                <IconComp size={19} className="sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-bold text-slate-900 text-sm truncate">{action.title}</h3>
                  <ChevronRight size={15} className="text-slate-400 group-hover:text-indigo-600 shrink-0 transition-colors" />
                </div>
                <p className="text-xs text-slate-500 mt-0.5 sm:mt-1 leading-relaxed line-clamp-2 sm:line-clamp-none">{action.description}</p>
              </div>
            </Link>
          );
        })}
      </section>

      {/* Main 12-Column Overview Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-6 items-start">
        {/* LEFT COLUMN (8 cols on xl+): Weekly Gatherings, Upcoming Events & Family Milestones */}
        <div className="xl:col-span-8 space-y-4 sm:space-y-6 min-w-0">
          {/* Weekly Service Schedule */}
          <section className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-6 space-y-3.5 sm:space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-2 border-b border-slate-100 pb-3">
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-black text-slate-900">Weekly Service Schedule</h2>
                <p className="text-xs text-slate-500 mt-0.5">{campusLabel} regular worship times and sanctuary gatherings</p>
              </div>
              <Link
                to="/portal/calendar"
                className="self-start sm:self-center min-h-[40px] sm:min-h-[36px] px-3 py-1.5 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-xl transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <span>View Calendar</span>
                <ChevronRight size={14} />
              </Link>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {serviceGatherings.map((item, idx) => (
                <div
                  key={idx}
                  className="p-3.5 sm:p-4 bg-white hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-100 text-indigo-700 font-black flex items-center justify-center shrink-0 text-xs tabular-nums">
                      {idx + 1}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <h3 className="font-bold text-slate-900 text-sm break-words">{item.title}</h3>
                        <span className="text-[11px] font-semibold text-indigo-700">{item.category}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock size={12} className="shrink-0 text-slate-400" />
                          <span>{item.time}</span>
                        </span>
                        <span className="inline-flex items-center gap-1 min-w-0">
                          <MapPin size={12} className="shrink-0 text-slate-400" />
                          <span className="break-words">{item.location}</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  <Link
                    to="/portal/streaming"
                    className="w-full sm:w-auto sm:self-center min-h-[44px] sm:min-h-[36px] px-3.5 py-2 sm:py-1.5 text-xs font-bold text-slate-700 bg-slate-50 border border-slate-200 rounded-xl hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 transition-colors inline-flex items-center justify-center whitespace-nowrap shrink-0"
                  >
                    Join Stream
                  </Link>
                </div>
              ))}
            </div>

            {upcomingEvents.length > 0 && (
              <div className="pt-1 sm:pt-2 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-extrabold text-slate-500 uppercase tracking-wider">Upcoming Church Events</h3>
                  <Link to="/portal/calendar" className="text-xs font-bold text-indigo-600 hover:text-indigo-800 whitespace-nowrap py-1">
                    All Events
                  </Link>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
                  {upcomingEvents.map(({ event: ev, nextStartTime, nextLocation }) => {
                    const nextDateObj = new Date(nextStartTime);
                    const dateParam = !Number.isNaN(nextDateObj.getTime()) ? formatLocalDateKey(nextDateObj) : '';
                    const targetUrl = dateParam
                      ? `/portal/calendar?event=${encodeURIComponent(ev.id)}&date=${encodeURIComponent(dateParam)}`
                      : `/portal/calendar?event=${encodeURIComponent(ev.id)}`;
                    return (
                      <Link
                        key={ev.id}
                        to={targetUrl}
                        className="p-3 sm:p-3.5 rounded-xl bg-slate-50/70 border border-slate-200 hover:border-indigo-300 transition-colors space-y-1 min-w-0 block"
                      >
                        <p className="text-[11px] font-bold text-indigo-700 tabular-nums truncate">
                          {nextDateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                        </p>
                        <h4 className="font-bold text-slate-900 text-xs line-clamp-2 sm:truncate">{ev.title}</h4>
                        <p className="text-[11px] text-slate-500 truncate">{nextLocation || campusLabel}</p>
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Church Family Baptism Anniversaries */}
          <section className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-6 space-y-3.5 sm:space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-2 pb-3 border-b border-slate-100">
              <div className="min-w-0">
                <h2 className="font-black text-slate-900 text-base">Church Family Baptism Anniversaries</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Celebrate water baptism milestones with {campusLabel} brothers and sisters this month
                </p>
              </div>
              <Link
                to="/portal/profile"
                className="self-start sm:self-center min-h-[40px] sm:min-h-[36px] px-3 py-1.5 text-xs font-bold text-amber-800 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 rounded-xl border border-amber-200 transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <span>My Milestones</span>
                <ChevronRight size={14} />
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
              {familyMilestones.map((item, idx) => (
                <div
                  key={idx}
                  className="p-3 sm:p-3.5 bg-slate-50/70 rounded-xl border border-slate-200 flex items-center justify-between gap-2.5 sm:gap-3 min-w-0"
                >
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                    <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-amber-100 border border-amber-200 text-amber-800 font-black text-xs flex items-center justify-center shrink-0">
                      {item.initials}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-bold text-slate-900 text-xs truncate">{item.name}</h3>
                      <p className="text-[11px] text-slate-500 truncate">{item.role}</p>
                      <span className="text-[11px] font-semibold text-amber-800 tabular-nums block">{item.bDate}</span>
                    </div>
                  </div>
                  <span className="text-xs font-black text-amber-800 tabular-nums whitespace-nowrap shrink-0">
                    {item.years} Yrs
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* RIGHT SIDEBAR COLUMN (4 cols on xl+): 2-Col Side-by-Side on Tablet/Laptop (md-lg), Stacked Sidebar on xl+ */}
        <aside className="xl:col-span-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 gap-4 sm:gap-6 min-w-0">
          {/* Our Church Home Card */}
          <section className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-6 space-y-3.5 sm:space-y-4 flex flex-col justify-between min-w-0">
            <div className="space-y-3.5 sm:space-y-4 min-w-0">
              <div className="flex items-start gap-3 border-b border-slate-100 pb-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-700 flex items-center justify-center shrink-0 overflow-hidden">
                  {churchProfile.logo_url ? (
                    <img src={churchProfile.logo_url} alt={churchProfile.name} className="w-full h-full object-cover" />
                  ) : (
                    <Church size={18} />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold text-indigo-700 truncate">{mainBrandTitle}</p>
                  <h2 className="text-base font-black text-slate-900 truncate">Our Church Home</h2>
                  <p className="text-xs text-slate-500 break-words mt-0.5">
                    {churchProfile.address}, {churchProfile.city} · {churchProfile.phone}
                  </p>
                </div>
              </div>

              <dl className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden text-xs">
                <div className="px-3 sm:px-3.5 py-2.5 flex items-center justify-between gap-2 bg-slate-50/50 min-w-0">
                  <dt className="text-slate-500 font-semibold shrink-0">Senior Pastor</dt>
                  <dd className="font-bold text-slate-900 text-right truncate min-w-0">{churchProfile.senior_pastor || 'Rev. Sarah Johnson'}</dd>
                </div>
                <div className="px-3 sm:px-3.5 py-2.5 flex items-center justify-between gap-2 min-w-0">
                  <dt className="text-slate-500 font-semibold shrink-0">Your Status</dt>
                  <dd className="font-bold text-emerald-700 inline-flex items-center gap-1 shrink-0">
                    <CheckCircle2 size={13} />
                    <span>Active Member</span>
                  </dd>
                </div>
                <div className="px-3 sm:px-3.5 py-2.5 flex items-center justify-between gap-2 bg-slate-50/50 min-w-0">
                  <dt className="text-slate-500 font-semibold shrink-0">Department</dt>
                  <dd className="font-bold text-slate-800 text-right truncate min-w-0">{departmentLabel}</dd>
                </div>
                <div className="px-3 sm:px-3.5 py-2.5 flex items-center justify-between gap-2 min-w-0">
                  <dt className="text-slate-500 font-semibold shrink-0">Portal Role</dt>
                  <dd className="font-bold text-indigo-700 uppercase text-[11px] truncate min-w-0 text-right">{formattedRole}</dd>
                </div>
              </dl>
            </div>

            <Link
              to="/portal/directory"
              className="w-full min-h-[44px] sm:min-h-[40px] px-4 py-2 bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-slate-800 text-xs font-bold rounded-xl flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <span>Browse Member Directory</span>
              <ChevronRight size={14} />
            </Link>
          </section>

          {/* Member Quick Links & Pastoral Care */}
          <section className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-6 space-y-3.5 sm:space-y-4 min-w-0">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-base font-black text-slate-900">Fellowship & Next Steps</h2>
              <p className="text-xs text-slate-500 mt-0.5">Quick access to spiritual records, sermons, and surveys.</p>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden text-xs">
              <Link
                to="/portal/profile"
                className="px-3 sm:px-3.5 py-3 min-h-[44px] bg-white hover:bg-slate-50 flex items-center justify-between gap-3 transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <CreditCard size={15} className="text-indigo-600 shrink-0" />
                  <span className="font-bold text-slate-800 truncate">Digital Member ID & Milestones</span>
                </div>
                <ChevronRight size={14} className="text-slate-400 shrink-0" />
              </Link>

              <Link
                to="/portal/streaming?tab=past"
                className="px-3 sm:px-3.5 py-3 min-h-[44px] bg-white hover:bg-slate-50 flex items-center justify-between gap-3 transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Play size={15} className="text-rose-600 shrink-0" />
                  <span className="font-bold text-slate-800 truncate">Past Videos &amp; Sermon Library</span>
                </div>
                <ChevronRight size={14} className="text-slate-400 shrink-0" />
              </Link>

              <Link
                to="/portal/resources"
                className="px-3 sm:px-3.5 py-3 min-h-[44px] bg-white hover:bg-slate-50 flex items-center justify-between gap-3 transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <BookOpen size={15} className="text-amber-600 shrink-0" />
                  <span className="font-bold text-slate-800 truncate">Church Resources & Study Guides</span>
                </div>
                <ChevronRight size={14} className="text-slate-400 shrink-0" />
              </Link>

              <Link
                to="/portal/surveys"
                className="px-3 sm:px-3.5 py-3 min-h-[44px] bg-white hover:bg-slate-50 flex items-center justify-between gap-3 transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <ClipboardList size={15} className="text-emerald-600 shrink-0" />
                  <span className="font-bold text-slate-800 truncate">Post-Event Feedback Surveys</span>
                </div>
                <ChevronRight size={14} className="text-slate-400 shrink-0" />
              </Link>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
};

// --- Church Member Directory Page with Admin CRUD, Suspend, Soft Delete & Pic Upload ---

const DirectoryPage = ({ profile }: { profile: Profile | null }) => {
  const { resolution: directoryPermissions, loading: permissionsLoading } = usePermissionResolution(profile?.id, profile?.branch_id);
  const canDirectory = (key: string) => hasEffectivePermission(directoryPermissions, key);
  const isSuperAdmin = Boolean(directoryPermissions?.isSuperAdmin);
  const [members, setMembers] = useState<Profile[]>([]);
  const [branches, setBranches] = useState<ChurchBranch[]>([]);
  const [districts, setDistricts] = useState<District[]>([]);
  const [selectedRole, setSelectedRole] = useState<string>('all');
  const [selectedDistrictId, setSelectedDistrictId] = useState<string>('all');
  const [selectedBranchId, setSelectedBranchId] = useState<string>('all');
  const [membershipStatusFilter, setMembershipStatusFilter] = useState<string>('all');
  const [portalAccessFilter, setPortalAccessFilter] = useState<string>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const pageSize = 24;
  const [totalCount, setTotalCount] = useState(0);
  const [visibleTotal, setVisibleTotal] = useState(0);
  const [portalEnabledTotal, setPortalEnabledTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [affiliationsByMemberId, setAffiliationsByMemberId] = useState<Record<string, MemberMinistryAffiliation[]>>({});
  const [viewingPersonTransfers, setViewingPersonTransfers] = useState<MemberTransfer[]>([]);
  const [actionFeedback, setActionFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Unified Modals State
  const [viewingPerson, setViewingPerson] = useState<Profile | null>(null);
  const [memberModalMode, setMemberModalMode] = useState<'add' | 'edit' | null>(null);
  const [editingPerson, setEditingPerson] = useState<Profile | null>(null);
  const [formError, setFormError] = useState('');
  const [formSaving, setFormSaving] = useState(false);

  // Unified 3-Section Form State
  const [formFirstName, setFormFirstName] = useState('');
  const [formLastName, setFormLastName] = useState('');
  const [formGender, setFormGender] = useState<'male' | 'female' | 'other'>('other');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formAvatar, setFormAvatar] = useState('');
  const [formDob, setFormDob] = useState('');
  const [formMaritalStatus, setFormMaritalStatus] = useState<'Single' | 'Married' | 'Widowed' | 'Divorced'>('Single');
  const [formMarriageDate, setFormMarriageDate] = useState('');

  // Section 2: Church Membership Information
  const [formBranchId, setFormBranchId] = useState('');
  const [formMembershipStatus, setFormMembershipStatus] = useState<MembershipStatus>('active');
  const [formMembershipReason, setFormMembershipReason] = useState('');
  const [formMembershipEffectiveDate, setFormMembershipEffectiveDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [formMembershipDate, setFormMembershipDate] = useState(new Date().toISOString().slice(0, 10));
  const [formIsBaptized, setFormIsBaptized] = useState(false);
  const [formBaptismDate, setFormBaptismDate] = useState('');
  const [formBaptizedBy, setFormBaptizedBy] = useState('');

  // Section 3: Portal Account (Optional)
  const [formEnablePortal, setFormEnablePortal] = useState(false);
  const [formPortalStatus, setFormPortalStatus] = useState<PortalAccountStatus>('active');

  // Membership Archive / Restore Modal
  const [lifecycleTarget, setLifecycleTarget] = useState<Profile | null>(null);
  const [lifecycleNextStatus, setLifecycleNextStatus] = useState<MembershipStatus>('archived');
  const [lifecycleReason, setLifecycleReason] = useState('');
  const [lifecycleEffectiveDate, setLifecycleEffectiveDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [lifecycleError, setLifecycleError] = useState('');
  const [lifecycleSaving, setLifecycleSaving] = useState(false);

  // Portal Invitation / Activation Modal (No plaintext password stored on profile)
  const [portalInviteModal, setPortalInviteModal] = useState<{
    name: string;
    invite: PortalInvitationInfo;
  } | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [idCardPerson, setIdCardPerson] = useState<Profile | null>(null);

  const isAdminOrPastor = hasAnyEffectivePermission(directoryPermissions, MEMBER_ADMIN_PERMISSION_KEYS);

  const loadDirectoryMetadata = async () => {
    try {
      const branchClient: any = resolveMemberDataClient(supabase);
      const [branchRes, districtRes, affiliations] = await Promise.all([
        branchClient.from('church_branches').select('*').order('name', { ascending: true }),
        branchClient.from('districts').select('*').order('name', { ascending: true }),
        getMemberMinistryAffiliations().catch(() => ({} as Record<string, MemberMinistryAffiliation[]>))
      ]);
      setAffiliationsByMemberId(affiliations);
      if (branchRes.data) setBranches(branchRes.data as ChurchBranch[]);
      if (districtRes.data) setDistricts(districtRes.data as District[]);
    } catch (error) {
      console.warn('Unable to load branch metadata for directory:', error);
    }
  };

  const loadDirectoryPage = async (targetPage = page) => {
    if (permissionsLoading) return;
    setLoading(true);
    setLoadError(null);
    try {
      const isStandaloneOnly = isSuperAdmin && selectedDistrictId === 'standalone';
      const districtId = isSuperAdmin && selectedDistrictId !== 'all' && selectedDistrictId !== 'standalone'
        ? selectedDistrictId
        : null;
      const branchId = isSuperAdmin
        ? (selectedBranchId !== 'all' ? selectedBranchId : null)
        : (profile?.branch_id || null);
      const result = await getMembersPage({
        search: search.trim() || undefined,
        membership_status: membershipStatusFilter as MembershipStatus | 'all',
        portal_access: portalAccessFilter as 'all' | 'enabled' | 'disabled',
        role_name: selectedRole as AppRole | 'all',
        branch_id: branchId,
        district_id: districtId,
        standalone_only: isStandaloneOnly,
        show_archived: showArchived,
        limit: pageSize,
        offset: targetPage * pageSize
      });
      setMembers(result.items);
      setTotalCount(result.totalCount);
      setVisibleTotal(result.visibleTotal);
      setPortalEnabledTotal(result.portalEnabledTotal);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Unable to load the church member directory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDirectoryMetadata();
    const handleRosterSync = () => {
      getMemberMinistryAffiliations()
        .then(setAffiliationsByMemberId)
        .catch(() => {});
    };
    window.addEventListener(MINISTRY_JOIN_REQUESTS_UPDATED_EVENT, handleRosterSync);
    window.addEventListener('storage', handleRosterSync);
    return () => {
      window.removeEventListener(MINISTRY_JOIN_REQUESTS_UPDATED_EVENT, handleRosterSync);
      window.removeEventListener('storage', handleRosterSync);
    };
  }, []);

  useEffect(() => {
    setPage(0);
  }, [search, selectedRole, selectedDistrictId, selectedBranchId, membershipStatusFilter, portalAccessFilter, showArchived, isSuperAdmin, profile?.branch_id]);

  useEffect(() => {
    if (permissionsLoading) return;
    const timer = setTimeout(() => {
      void loadDirectoryPage(page);
    }, search.trim() ? 180 : 0);
    return () => clearTimeout(timer);
  }, [page, search, selectedRole, selectedDistrictId, selectedBranchId, membershipStatusFilter, portalAccessFilter, showArchived, permissionsLoading, isSuperAdmin, profile?.branch_id]);

  useEffect(() => {
    if (!viewingPerson) {
      setViewingPersonTransfers([]);
      return;
    }
    let cancelled = false;
    getMemberTransfers()
      .then(rows => {
        if (!cancelled) {
          setViewingPersonTransfers(rows.filter(t => t.member_id === viewingPerson.id));
        }
      })
      .catch(() => {
        if (!cancelled) setViewingPersonTransfers([]);
      });
    return () => {
      cancelled = true;
    };
  }, [viewingPerson]);

  const showToast = (type: 'success' | 'error', message: string) => {
    setActionFeedback({ type, message });
    setTimeout(() => setActionFeedback(null), 4500);
  };

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setFormAvatar(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const activeBranches = branches.filter(b => (b.status || 'active') === 'active');

  const openAddModal = () => {
    setFormError('');
    setEditingPerson(null);
    setFormFirstName('');
    setFormLastName('');
    setFormGender('other');
    setFormEmail('');
    setFormPhone('');
    setFormAvatar('');
    setFormDob('');
    setFormMaritalStatus('Single');
    setFormMarriageDate('');

    const activeActorBranch = profile?.branch_id && activeBranches.some(b => b.id === profile.branch_id)
      ? profile.branch_id
      : '';
    setFormBranchId(activeActorBranch || activeBranches[0]?.id || '');
    setFormMembershipStatus('active');
    setFormMembershipReason('');
    setFormMembershipEffectiveDate(new Date().toISOString().slice(0, 10));
    setFormMembershipDate(new Date().toISOString().slice(0, 10));
    setFormIsBaptized(false);
    setFormBaptismDate('');
    setFormBaptizedBy('');

    setFormEnablePortal(false);
    setFormPortalStatus('active');
    setMemberModalMode('add');
  };

  const openEditModal = (p: Profile) => {
    setFormError('');
    setEditingPerson(p);
    setFormFirstName(p.first_name || '');
    setFormLastName(p.last_name || '');
    setFormGender(p.gender || 'other');
    setFormEmail(p.email || '');
    setFormPhone(p.phone || '');
    setFormAvatar(p.avatar_url || '');
    setFormDob(p.date_of_birth || '');
    setFormMaritalStatus(p.marital_status || 'Single');
    setFormMarriageDate(p.marriage_date || '');

    setFormBranchId(p.branch_id || '');
    setFormMembershipStatus(p.membership_status || 'active');
    setFormMembershipReason('');
    setFormMembershipEffectiveDate(new Date().toISOString().slice(0, 10));
    setFormMembershipDate(p.membership_date || (p.created_at ? p.created_at.slice(0, 10) : new Date().toISOString().slice(0, 10)));
    setFormIsBaptized(Boolean(p.is_baptized));
    setFormBaptismDate(p.baptism_date || '');
    setFormBaptizedBy(p.baptized_by || '');

    setFormEnablePortal(hasPortalAccess(p));
    setFormPortalStatus(p.portal_access_status === 'suspended' || p.status === 'suspended' ? 'suspended' : 'active');
    setMemberModalMode('edit');
  };

  const handleUnifiedSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormSaving(true);
    setFormError('');

    try {
      if (memberModalMode === 'add') {
        const result = await registerUnifiedMember({
          first_name: formFirstName,
          last_name: formLastName,
          branch_id: formBranchId,
          membership_date: formMembershipDate,
          membership_status: formMembershipStatus,
          gender: formGender,
          email: formEmail,
          phone: formPhone,
          avatar_url: formAvatar || undefined,
          is_baptized: formIsBaptized,
          baptism_date: formIsBaptized ? formBaptismDate : undefined,
          baptized_by: formIsBaptized ? formBaptizedBy : undefined,
          date_of_birth: formDob || undefined,
          marital_status: formMaritalStatus,
          marriage_date: formMaritalStatus === 'Married' ? formMarriageDate : undefined,
          enable_portal_access: formEnablePortal,
          ...(formEnablePortal ? { portal_status: formPortalStatus } : {})
        });

        setMemberModalMode(null);
        await loadDirectoryPage(0);
        setPage(0);
        showToast('success', `${result.profile.first_name} ${result.profile.last_name} added to the Member Directory.`);

        if (result.portalInvite) {
          setPortalInviteModal({
            name: `${result.profile.first_name} ${result.profile.last_name}`,
            invite: result.portalInvite
          });
        }
      } else if (memberModalMode === 'edit' && editingPerson) {
        const statusChanged = formMembershipStatus !== (editingPerson.membership_status || 'active');
        const result = await updateUnifiedMember(editingPerson.id, {
          first_name: formFirstName,
          last_name: formLastName,
          ...(editingPerson.branch_id === null && formBranchId ? { branch_id: formBranchId } : {}),
          gender: formGender,
          email: formEmail,
          phone: formPhone,
          avatar_url: formAvatar || editingPerson.avatar_url,
          membership_status: formMembershipStatus,
          ...(statusChanged ? {
            membership_status_reason: formMembershipReason.trim() || undefined,
            membership_status_effective_date: formMembershipEffectiveDate || undefined
          } : {}),
          membership_date: formMembershipDate,
          is_baptized: formIsBaptized,
          baptism_date: formIsBaptized ? formBaptismDate : undefined,
          baptized_by: formIsBaptized ? formBaptizedBy : undefined,
          date_of_birth: formDob || undefined,
          marital_status: formMaritalStatus,
          marriage_date: formMaritalStatus === 'Married' ? formMarriageDate : undefined,
          ...(editingPerson.portal_access_status === 'invited'
            ? (formPortalStatus !== 'active' ? { portal_status: formPortalStatus } : {})
            : (hasPortalAccess(editingPerson) || formEnablePortal ? { portal_status: formPortalStatus } : {})),
          enable_portal_access: formEnablePortal
        });

        window.dispatchEvent(new CustomEvent('profile-updated', { detail: result.profile }));
        setMemberModalMode(null);
        setEditingPerson(null);
        await loadDirectoryPage(page);
        showToast('success', `Updated ${result.profile.first_name} ${result.profile.last_name}'s directory record.`);

        if (result.portalInvite) {
          setPortalInviteModal({
            name: `${result.profile.first_name} ${result.profile.last_name}`,
            invite: result.portalInvite
          });
        }
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save member record.');
    } finally {
      setFormSaving(false);
    }
  };

  const handleTogglePortalSuspend = async (person: Profile) => {
    const currentStatus = person.portal_access_status === 'suspended' || person.status === 'suspended' ? 'suspended' : 'active';
    const nextStatus: PortalAccountStatus = currentStatus === 'suspended' ? 'active' : 'suspended';
    try {
      await updatePortalAccountStatus(person.id, nextStatus);
      await loadDirectoryPage(page);
      showToast(
        'success',
        nextStatus === 'suspended'
          ? `Portal login suspended for ${person.first_name} ${person.last_name} (church membership remains ${person.membership_status || 'active'}).`
          : `Portal login restored for ${person.first_name} ${person.last_name}.`
      );
    } catch (error) {
      showToast('error', error instanceof Error ? error.message : 'Unable to update portal account status.');
    }
  };

  const openLifecycleModal = (person: Profile, nextStatus: MembershipStatus) => {
    setLifecycleTarget(person);
    setLifecycleNextStatus(nextStatus);
    setLifecycleReason('');
    setLifecycleEffectiveDate(new Date().toISOString().slice(0, 10));
    setLifecycleError('');
  };

  const handleConfirmLifecycleTransition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lifecycleTarget) return;
    setLifecycleError('');
    setLifecycleSaving(true);
    try {
      await updateMembershipStatus(lifecycleTarget.id, lifecycleNextStatus, {
        reason: lifecycleReason.trim() || undefined,
        effectiveDate: lifecycleEffectiveDate || undefined
      });
      const targetName = `${lifecycleTarget.first_name} ${lifecycleTarget.last_name}`;
      const nextStatus = lifecycleNextStatus;
      setLifecycleTarget(null);
      await loadDirectoryPage(page);
      showToast(
        'success',
        nextStatus === 'archived'
          ? `Archived ${targetName}'s membership record.`
          : `Restored ${targetName} to ${nextStatus} church membership.`
      );
    } catch (error) {
      setLifecycleError(error instanceof Error ? error.message : 'Unable to update membership status.');
    } finally {
      setLifecycleSaving(false);
    }
  };

  const handleEnablePortalFromCard = async (person: Profile) => {
    if (!person.email?.trim()) {
      openEditModal(person);
      setFormEnablePortal(true);
      setFormError('Add an email address below to enable portal access for this member.');
      return;
    }
    try {
      const result = await enablePortalAccess(person.id);
      await loadDirectoryPage(page);
      if (result.portalInvite) {
        setPortalInviteModal({
          name: `${person.first_name} ${person.last_name}`,
          invite: result.portalInvite
        });
      }
      showToast('success', `Portal access enabled for ${person.first_name} ${person.last_name}.`);
    } catch (error) {
      showToast('error', error instanceof Error ? error.message : 'Unable to enable portal access.');
    }
  };

  const handleDisablePortalFromCard = async (person: Profile) => {
    try {
      await disablePortalAccess(person.id);
      await loadDirectoryPage(page);
      showToast(
        'success',
        `Revoked portal login for ${person.first_name} ${person.last_name}. Church membership record was preserved.`
      );
    } catch (error) {
      showToast('error', error instanceof Error ? error.message : 'Unable to disable portal access.');
    }
  };

  const handleResendPortalInvite = async (person: Profile, emailOverride?: string) => {
    try {
      const targetEmail = emailOverride?.trim() || undefined;
      const result = await resendPortalInvitation(person.id, targetEmail ? { email: targetEmail } : undefined);
      await loadDirectoryPage(page);
      if (editingPerson?.id === person.id) {
        setEditingPerson(result.profile);
        setFormEmail(result.profile.email || '');
      }
      if (viewingPerson?.id === person.id) {
        setViewingPerson(result.profile);
      }
      if (result.portalInvite) {
        setPortalInviteModal({
          name: `${result.profile.first_name} ${result.profile.last_name}`,
          invite: result.portalInvite
        });
      }
      showToast(
        'success',
        result.portalInvite?.delivery_method === 'email'
          ? `Resent portal invitation email to ${result.profile.email || person.first_name}.`
          : `Regenerated portal activation link for ${result.profile.first_name} ${result.profile.last_name}.`
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to resend portal invitation.';
      if (memberModalMode === 'edit' && editingPerson?.id === person.id) {
        setFormError(message);
      } else {
        showToast('error', message);
      }
    }
  };

  const branchById = new Map<string, ChurchBranch>(branches.map(b => [b.id, b]));
  const branchNameById = new Map<string, string>(branches.map(b => [b.id, b.name]));
  const districtById = new Map<string, District>(districts.map(d => [d.id, d]));
  const districtNameById = new Map<string, string>(districts.map(d => [d.id, d.name]));
  const getBranchDistrictLabel = (branchIdValue?: string | null): string => {
    if (!branchIdValue) return 'Unassigned Branch';
    const branch = branchById.get(branchIdValue);
    if (!branch) return 'Standalone / Church-Wide';
    return branch.district_id
      ? branch.district_name || districtNameById.get(branch.district_id) || 'Assigned District'
      : 'Standalone (No District)';
  };
  const hasStandaloneBranches = branches.some(b => !b.district_id);
  const branchesForSelectedDistrict = selectedDistrictId === 'standalone'
    ? branches.filter(b => !b.district_id)
    : selectedDistrictId !== 'all'
      ? branches.filter(b => b.district_id === selectedDistrictId)
      : branches;
  const handleDistrictChange = (nextDistrictId: string) => {
    setSelectedDistrictId(nextDistrictId);
    if (selectedBranchId === 'all') return;
    const chosen = branchById.get(selectedBranchId);
    const matchesDistrict =
      nextDistrictId === 'all' ||
      (nextDistrictId === 'standalone' ? Boolean(chosen && !chosen.district_id) : chosen?.district_id === nextDistrictId);
    if (!matchesDistrict) {
      setSelectedBranchId('all');
    }
  };
  const filtered = members;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const rangeStart = totalCount === 0 ? 0 : page * pageSize + 1;
  const rangeEnd = Math.min(totalCount, page * pageSize + filtered.length);

  return (
    <div className="space-y-4 sm:space-y-6 pb-8 sm:pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">Church Member Directory</h2>
          <p className="text-slate-500 text-xs sm:text-sm mt-0.5">
            Unified congregation directory for all members—with or without online portal access.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <div className="text-xs font-bold px-3 py-1.5 bg-indigo-50 text-indigo-700 rounded-xl border border-indigo-100 tabular-nums">
            {totalCount} Matching{visibleTotal ? ` · ${visibleTotal} Total` : ''} · {portalEnabledTotal} Portal Enabled
          </div>
          {isAdminOrPastor && (
            <button
              type="button"
              onClick={openAddModal}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-100 flex items-center justify-center gap-1.5 transition-all cursor-pointer"
            >
              <UserPlus size={16} /> Add New Member
            </button>
          )}
        </div>
      </div>

      {actionFeedback && (
        <div
          role="status"
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between gap-2 ${
            actionFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="min-w-0 break-words">{actionFeedback.message}</span>
          <button type="button" onClick={() => setActionFeedback(null)} className="opacity-60 hover:opacity-100 cursor-pointer shrink-0 p-1">
            <X size={15} />
          </button>
        </div>
      )}

      {/* Search & Unified Filter Bar */}
      <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col lg:flex-row items-stretch lg:items-center gap-2.5 sm:gap-3">
        <div className="relative flex-1 w-full min-w-0">
          <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input 
            type="text" 
            placeholder="Search church family by name, email or phone..." 
            className="w-full min-h-[42px] sm:min-h-0 pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <select
            aria-label="Filter by membership status"
            className="w-full sm:w-auto min-w-0 min-h-[42px] sm:min-h-0 px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 outline-none cursor-pointer truncate"
            value={membershipStatusFilter}
            onChange={e => setMembershipStatusFilter(e.target.value)}
          >
            <option value="all">Membership: All</option>
            <option value="active">Active Members</option>
            <option value="inactive">Inactive</option>
            <option value="suspended">Suspended Membership</option>
            <option value="transferred">Transferred</option>
            <option value="archived">Archived</option>
          </select>

          <select
            aria-label="Filter by portal access"
            className="w-full sm:w-auto min-w-0 min-h-[42px] sm:min-h-0 px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 outline-none cursor-pointer truncate"
            value={portalAccessFilter}
            onChange={e => setPortalAccessFilter(e.target.value)}
          >
            <option value="all">Portal Access: All</option>
            <option value="enabled">Portal Enabled</option>
            <option value="disabled">Directory Only (No Login)</option>
          </select>

          <select 
            aria-label="Filter by role"
            className="w-full sm:w-auto min-w-0 min-h-[42px] sm:min-h-0 px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 outline-none cursor-pointer truncate"
            value={selectedRole}
            onChange={(e) => setSelectedRole(e.target.value)}
          >
            <option value="all">All Roles</option>
            <option value="super_admin">Senior Pastors & Admins</option>
            <option value="pastor">Pastors</option>
            <option value="leader">Ministry Leaders</option>
            <option value="worker">Volunteers & Workers</option>
            <option value="member">Members</option>
          </select>

          {isSuperAdmin ? (
            <>
              {(districts.length > 0 || hasStandaloneBranches) && (
                <select
                  aria-label="Filter by district"
                  className="w-full sm:w-auto min-w-0 min-h-[42px] sm:min-h-0 px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 outline-none cursor-pointer truncate"
                  value={selectedDistrictId}
                  onChange={(e) => handleDistrictChange(e.target.value)}
                >
                  <option value="all">All Districts</option>
                  {districts.map(d => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                  {hasStandaloneBranches && (
                    <option value="standalone">Standalone (No District)</option>
                  )}
                </select>
              )}

              {branchesForSelectedDistrict.length > 0 && (
                <select
                  aria-label="Filter by branch"
                  className="w-full sm:w-auto min-w-0 min-h-[42px] sm:min-h-0 px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 outline-none cursor-pointer truncate"
                  value={selectedBranchId}
                  onChange={(e) => setSelectedBranchId(e.target.value)}
                >
                  <option value="all">
                    {selectedDistrictId === 'all' ? 'All Branches' : 'All Branches in District'}
                  </option>
                  {branchesForSelectedDistrict.map(b => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              )}
            </>
          ) : (
            profile?.branch_id && (
              <div className="px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold text-slate-600 truncate">
                Branch: {branchNameById.get(profile.branch_id) || 'Assigned Branch'}
              </div>
            )
          )}

          {isAdminOrPastor && (
            <button
              type="button"
              onClick={() => setShowArchived(!showArchived)}
              className={`col-span-2 sm:col-span-1 w-full sm:w-auto min-h-[42px] sm:min-h-0 px-3.5 py-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer text-center ${
                showArchived ? 'bg-amber-100 text-amber-800 border-amber-300' : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {showArchived ? 'Viewing Archived' : 'View Archived'}
            </button>
          )}
        </div>
      </div>

      {/* Unified Member Cards Grid */}
      {loadError ? (
        <div className="bg-rose-50 rounded-2xl border border-rose-200 p-6 text-center space-y-3">
          <p className="text-sm font-bold text-rose-800">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadDirectoryPage(page)}
            className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold cursor-pointer"
          >
            Retry Loading Directory
          </button>
        </div>
      ) : loading ? (
        <div className="p-12 text-center text-slate-400 font-semibold">Loading church directory...</div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 p-8 sm:p-10 text-center space-y-2">
          <p className="text-sm font-bold text-slate-700">No members match your search or filter criteria.</p>
          <p className="text-xs text-slate-400">Adjust filters or add a new member to the directory.</p>
        </div>
      ) : (
        <>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3.5 sm:gap-5">
          {filtered.map(person => {
            const portalStatus = person.status || 'active';
            const membershipStatus = person.membership_status || 'active';
            const isPortalSuspended = portalStatus === 'suspended';
            const isMembershipArchived = membershipStatus === 'archived';
            const isBaptized = Boolean(person.is_baptized);
            const bDate = person.baptism_date;
            const portalEnabled = hasPortalAccess(person);

            return (
              <div 
                key={person.id}
                className={`bg-white rounded-2xl sm:rounded-3xl border p-4 sm:p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between relative overflow-hidden min-w-0 ${
                  isPortalSuspended ? 'border-rose-300 bg-rose-50/20' : isMembershipArchived ? 'border-amber-300 bg-amber-50/20 opacity-80' : 'border-slate-200'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-start justify-between gap-2.5 sm:gap-3 mb-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full overflow-hidden bg-slate-100 border-2 border-indigo-100 flex-shrink-0">
                        <img 
                          src={person.avatar_url || `https://picsum.photos/seed/${person.id}/100/100`} 
                          alt="" 
                          className="w-full h-full object-cover" 
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="font-bold text-slate-900 text-sm sm:text-base leading-tight truncate">
                          {person.first_name} {person.last_name}
                        </h4>
                        <div className="flex flex-wrap items-center gap-1 mt-1">
                          <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-100">
                            {person.primary_role?.replace('_', ' ')}
                          </span>
                          <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${
                            membershipStatus === 'active'
                              ? 'bg-emerald-50 text-emerald-700'
                              : membershipStatus === 'transferred'
                              ? 'bg-sky-50 text-sky-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}>
                            {membershipStatus}
                          </span>
                          {portalEnabled && isPortalSuspended && (
                            <span className="px-2 py-0.5 rounded text-[9px] font-black uppercase bg-rose-100 text-rose-700">
                              Portal Suspended
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setViewingPerson(person)}
                      title="View Member Details"
                      aria-label={`View ${person.first_name} ${person.last_name} record`}
                      className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0 flex items-center justify-center"
                    >
                      <Eye size={18} />
                    </button>
                  </div>

                  {/* Baptism & Portal Access Badges */}
                  <div className="flex flex-wrap items-center gap-1.5 my-2.5">
                    {isBaptized ? (
                      <span className="px-2.5 py-1 bg-amber-50 text-amber-800 text-[10px] font-bold rounded-lg border border-amber-200 flex items-center gap-1">
                        <Sparkles size={11} className="text-amber-600 shrink-0" />
                        Baptized {bDate ? `(${new Date(bDate).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })})` : ''}
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 bg-slate-100 text-slate-500 text-[10px] font-bold rounded-lg">
                        Unbaptized
                      </span>
                    )}

                    {portalEnabled ? (
                      <span
                        className={`px-2.5 py-1 text-[10px] font-bold rounded-lg border flex items-center gap-1 ${
                          isPortalSuspended
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : person.portal_access_status === 'invited'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        <Key size={11} className="shrink-0" />
                        {isPortalSuspended
                          ? 'Portal Suspended'
                          : person.portal_access_status === 'invited'
                          ? 'Invitation Pending'
                          : 'Portal Active'}
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 bg-slate-100 text-slate-600 text-[10px] font-bold rounded-lg border border-slate-200">
                        No Portal Access
                      </span>
                    )}
                  </div>

                  <div className="space-y-1.5 text-xs text-slate-500 min-w-0">
                    <p className="flex items-center gap-2 min-w-0">
                      <span className="text-slate-400 font-semibold w-14 shrink-0">Email:</span>
                      <span className="font-mono text-slate-700 truncate min-w-0">{person.email || 'Not recorded'}</span>
                    </p>
                    <p className="flex items-center gap-2 min-w-0">
                      <span className="text-slate-400 font-semibold w-14 shrink-0">Phone:</span>
                      <span className="text-slate-700 truncate min-w-0 tabular-nums">{person.phone || 'Not listed'}</span>
                    </p>
                    <p className="flex items-center gap-2 min-w-0">
                      <span className="text-slate-400 font-semibold w-14 shrink-0">Branch:</span>
                      <span className="text-slate-700 truncate min-w-0">
                        {branchNameById.get(person.branch_id || '') || (person.branch_id ? 'Assigned Branch' : 'Unassigned Branch')} · {getBranchDistrictLabel(person.branch_id)}
                      </span>
                    </p>
                    {(affiliationsByMemberId[person.id] || []).length > 0 && (
                      <p className="flex items-center gap-2 min-w-0">
                        <span className="text-slate-400 font-semibold w-14 shrink-0">Teams:</span>
                        <span className="text-indigo-700 font-semibold truncate min-w-0">
                          {(affiliationsByMemberId[person.id] || [])
                            .map(a => (a.is_leader ? `${a.ministry_name} (Leader)` : a.ministry_name))
                            .join(' · ')}
                        </span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Member Action Controls */}
                <div className="pt-3 mt-3 border-t border-slate-100 flex flex-wrap sm:flex-nowrap items-center gap-1.5">
                  {person.email ? (
                    <a 
                      href={`mailto:${person.email}`}
                      className="flex-1 min-w-[110px] min-h-[40px] sm:min-h-0 py-2 px-3 flex items-center justify-center text-center text-xs font-bold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-xl transition-colors whitespace-nowrap"
                    >
                      Send Email
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setViewingPerson(person)}
                      className="flex-1 min-w-[110px] min-h-[40px] sm:min-h-0 py-2 px-3 flex items-center justify-center text-center text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                    >
                      View Record
                    </button>
                  )}

                  {isAdminOrPastor && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => (portalEnabled ? handleDisablePortalFromCard(person) : handleEnablePortalFromCard(person))}
                        title={portalEnabled ? 'Disable Portal Access (Keep Membership)' : 'Enable Portal Access'}
                        aria-label={portalEnabled ? 'Disable Portal Access' : 'Enable Portal Access'}
                        className={`min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2 rounded-xl transition-colors cursor-pointer flex items-center justify-center ${
                          portalEnabled
                            ? 'bg-emerald-50 hover:bg-amber-50 text-emerald-700 hover:text-amber-700'
                            : 'bg-slate-100 hover:bg-indigo-50 text-slate-600 hover:text-indigo-700'
                        }`}
                      >
                        <Key size={16} />
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditModal(person)}
                        title="Edit Member Record"
                        aria-label="Edit Member Record"
                        className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2 bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-600 rounded-xl transition-colors cursor-pointer flex items-center justify-center"
                      >
                        <Edit size={16} />
                      </button>

                      {portalEnabled && person.portal_access_status === 'invited' && !isMembershipArchived && (
                        <button
                          type="button"
                          onClick={() => void handleResendPortalInvite(person)}
                          title="Resend Portal Invitation"
                          aria-label="Resend Portal Invitation"
                          className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2 bg-amber-50 hover:bg-amber-100 text-amber-700 rounded-xl transition-colors cursor-pointer flex items-center justify-center"
                        >
                          <Send size={15} />
                        </button>
                      )}

                      {portalEnabled && person.portal_access_status !== 'invited' && (
                        <button
                          type="button"
                          onClick={() => handleTogglePortalSuspend(person)}
                          title={isPortalSuspended ? 'Restore Portal Login' : 'Suspend Portal Login'}
                          aria-label={isPortalSuspended ? 'Restore Portal Login' : 'Suspend Portal Login'}
                          className={`min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2 rounded-xl transition-colors cursor-pointer flex items-center justify-center ${
                            isPortalSuspended ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-600'
                          }`}
                        >
                          <UserMinus size={16} />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => openLifecycleModal(person, isMembershipArchived ? 'active' : 'archived')}
                        title={isMembershipArchived ? 'Restore Membership Record' : 'Archive Membership Record'}
                        aria-label={isMembershipArchived ? 'Restore Membership Record' : 'Archive Membership Record'}
                        className={`min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2 rounded-xl transition-colors cursor-pointer flex items-center justify-center ${
                          isMembershipArchived ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 hover:bg-amber-50 text-slate-700 hover:text-amber-700'
                        }`}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {totalCount > 0 && (
          <div className="bg-white px-4 py-3 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <span className="text-slate-600 font-semibold tabular-nums">
              Showing {rangeStart}–{rangeEnd} of {totalCount} matching {totalCount === 1 ? 'member' : 'members'} (Page {page + 1} of {totalPages})
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page === 0 || loading}
                onClick={() => setPage(prev => Math.max(0, prev - 1))}
                className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 font-bold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft size={14} /> Previous
              </button>
              <button
                type="button"
                disabled={page + 1 >= totalPages || loading}
                onClick={() => setPage(prev => prev + 1)}
                className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 font-bold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
              >
                Next <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
        </>
      )}

      {/* --- View Member Details Modal --- */}
      {viewingPerson && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setViewingPerson(null);
          }}
        >
          <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-8 max-w-md w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 space-y-4 sm:space-y-5 my-auto">
            <div className="flex justify-between items-center pb-3 border-b border-slate-100 gap-3">
              <h3 className="font-extrabold text-slate-900 text-base sm:text-lg truncate">Member Directory Record</h3>
              <button
                type="button"
                aria-label="Close member record"
                onClick={() => setViewingPerson(null)}
                className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 cursor-pointer flex items-center justify-center shrink-0"
              >
                <X size={20} />
              </button>
            </div>

            <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl overflow-hidden bg-slate-100 border-2 border-indigo-200 flex-shrink-0">
                <img src={viewingPerson.avatar_url || `https://picsum.photos/seed/${viewingPerson.id}/200`} alt="" className="w-full h-full object-cover" />
              </div>
              <div className="min-w-0 flex-1">
                <h4 className="text-lg sm:text-xl font-bold text-slate-900 break-words">{viewingPerson.first_name} {viewingPerson.last_name}</h4>
                <p className="text-xs text-slate-500 font-mono break-all mt-0.5">{viewingPerson.email || 'No email recorded'}</p>
                <div className="flex flex-wrap gap-1 mt-1.5">
                  <span className="px-2.5 py-0.5 rounded text-[10px] font-black uppercase bg-indigo-50 text-indigo-700">
                    {viewingPerson.primary_role?.replace('_', ' ')}
                  </span>
                  <span className="px-2.5 py-0.5 rounded text-[10px] font-black uppercase bg-emerald-50 text-emerald-700">
                    {viewingPerson.membership_status || 'active'}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2.5 p-3.5 sm:p-4 bg-slate-50 rounded-2xl border border-slate-100 text-xs text-slate-700">
              <div className="flex justify-between items-start gap-3"><span className="text-slate-400 shrink-0">Phone:</span> <span className="font-bold text-right break-words min-w-0 tabular-nums">{viewingPerson.phone || 'N/A'}</span></div>
              <div className="flex justify-between items-start gap-3"><span className="text-slate-400 shrink-0">Gender:</span> <span className="font-bold capitalize text-right break-words min-w-0">{viewingPerson.gender || 'Not specified'}</span></div>
              <div className="flex justify-between items-start gap-3">
                <span className="text-slate-400 shrink-0">Date of Birth:</span> 
                <span className="font-bold text-purple-700 text-right min-w-0 tabular-nums">
                  {viewingPerson.date_of_birth ? new Date(viewingPerson.date_of_birth).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : 'Not set'}
                </span>
              </div>
              <div className="flex justify-between items-start gap-3"><span className="text-slate-400 shrink-0">Marital Status:</span> <span className="font-bold text-right min-w-0">{viewingPerson.marital_status || 'Single'}</span></div>
              {viewingPerson.marital_status === 'Married' && (
                <div className="flex justify-between items-start gap-3">
                  <span className="text-slate-400 shrink-0">Marriage Anniversary:</span> 
                  <span className="font-bold text-purple-800 text-right min-w-0 tabular-nums">
                    {viewingPerson.marriage_date ? new Date(viewingPerson.marriage_date).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : 'N/A'}
                  </span>
                </div>
              )}
              <div className="flex justify-between items-start gap-3"><span className="text-slate-400 shrink-0">Church Branch:</span> <span className="font-bold text-right break-words min-w-0">{branchNameById.get(viewingPerson.branch_id) || 'Grace Cathedral'}</span></div>
              <div className="flex justify-between items-start gap-3"><span className="text-slate-400 shrink-0">District (Derived):</span> <span className="font-bold text-right break-words min-w-0">{getBranchDistrictLabel(viewingPerson.branch_id)}</span></div>
              <div className="flex justify-between items-start gap-3">
                <span className="text-slate-400 shrink-0">Water Baptism:</span> 
                <span className="font-bold text-amber-700 text-right break-words min-w-0">
                  {viewingPerson.is_baptized ? `Baptized (${viewingPerson.baptism_date || 'Date logged'})` : 'Not Baptized'}
                </span>
              </div>
              <div className="flex justify-between items-start gap-3">
                <span className="text-slate-400 shrink-0">Portal Access:</span>
                <span className={`font-bold text-right break-words min-w-0 ${hasPortalAccess(viewingPerson) ? (viewingPerson.portal_access_status === 'suspended' ? 'text-rose-600' : viewingPerson.portal_access_status === 'invited' ? 'text-amber-700' : 'text-emerald-600') : 'text-slate-500'}`}>
                  {hasPortalAccess(viewingPerson)
                    ? viewingPerson.portal_access_status === 'invited'
                      ? 'Invitation Pending (awaiting member setup)'
                      : viewingPerson.portal_access_status === 'suspended' || viewingPerson.status === 'suspended'
                      ? 'Suspended'
                      : 'Active'
                    : 'Directory Only (No Login)'}
                </span>
              </div>
              <div className="flex justify-between items-start gap-3"><span className="text-slate-400 shrink-0">Membership Since:</span> <span className="font-bold text-right min-w-0 tabular-nums">{viewingPerson.membership_date || new Date(viewingPerson.created_at).toLocaleDateString()}</span></div>
            </div>

            <div className="p-3.5 sm:p-4 bg-indigo-50/50 rounded-2xl border border-indigo-100 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold text-indigo-950 uppercase tracking-wider text-[10px]">
                  Ministries &amp; Appointments
                </span>
                <span className="text-[10px] font-semibold text-indigo-700 shrink-0 tabular-nums">
                  {(affiliationsByMemberId[viewingPerson.id] || []).length} Active
                </span>
              </div>
              {(affiliationsByMemberId[viewingPerson.id] || []).length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  No active ministry or department roster assignments yet.
                </p>
              ) : (
                <div className="divide-y divide-indigo-100">
                  {affiliationsByMemberId[viewingPerson.id].map(aff => (
                    <div key={aff.assignment_id} className="py-1.5 flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-slate-900 truncate">{aff.ministry_name}</p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {aff.role_title}{aff.duty ? ` · ${aff.duty}` : ''}
                        </p>
                      </div>
                      <span className="text-[10px] font-extrabold uppercase text-indigo-700 whitespace-nowrap shrink-0">
                        {aff.is_leader ? 'Leader' : aff.status.replace('_', ' ')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {viewingPersonTransfers.length > 0 && (
              <div className="p-3.5 sm:p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-slate-800 uppercase tracking-wider text-[10px]">
                    Transfer History
                  </span>
                  <span className="text-[10px] font-semibold text-slate-500 shrink-0 tabular-nums">
                    {viewingPersonTransfers.length} Record(s)
                  </span>
                </div>
                <div className="divide-y divide-slate-200">
                  {viewingPersonTransfers.map(transfer => (
                    <div key={transfer.id} className="py-1.5 flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-slate-800 truncate">
                          {branchNameById.get(transfer.from_branch_id || '') || 'Prior Branch'} →{' '}
                          {branchNameById.get(transfer.to_branch_id) || 'Destination Branch'}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {new Date(transfer.requested_at).toLocaleDateString()}
                        </p>
                      </div>
                      <span className="text-[10px] font-extrabold uppercase text-slate-700 whitespace-nowrap shrink-0">
                        {transfer.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-2 flex flex-col-reverse sm:flex-row justify-end gap-2">
              <button
                type="button"
                onClick={() => { const target = viewingPerson; setViewingPerson(null); setIdCardPerson(target); }}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2.5 bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold rounded-xl text-xs hover:bg-indigo-100 cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <CreditCard size={14} />
                <span>Member ID Card</span>
              </button>
              {isAdminOrPastor && hasPortalAccess(viewingPerson) && viewingPerson.portal_access_status === 'invited' && viewingPerson.membership_status !== 'archived' && (
                <button
                  type="button"
                  onClick={() => void handleResendPortalInvite(viewingPerson)}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2.5 bg-amber-100 text-amber-900 font-bold rounded-xl text-xs hover:bg-amber-200 cursor-pointer text-center"
                >
                  Resend Invite
                </button>
              )}
              {isAdminOrPastor && (
                <button
                  type="button"
                  onClick={() => { const target = viewingPerson; setViewingPerson(null); openEditModal(target); }}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2.5 bg-slate-100 text-slate-700 font-bold rounded-xl text-xs hover:bg-slate-200 cursor-pointer text-center"
                >
                  Edit Member
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewingPerson(null)}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-5 py-2.5 bg-indigo-600 text-white font-bold rounded-xl text-xs hover:bg-indigo-700 cursor-pointer text-center"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {idCardPerson && (
        <MemberIdCardModal
          open={Boolean(idCardPerson)}
          onClose={() => setIdCardPerson(null)}
          profile={idCardPerson}
          churchProfile={getChurchProfile()}
          branch={idCardPerson.branch_id ? (branchById.get(idCardPerson.branch_id) || null) : null}
          district={
            idCardPerson.branch_id && branchById.get(idCardPerson.branch_id)?.district_id
              ? (districtById.get(branchById.get(idCardPerson.branch_id)!.district_id!) || null)
              : null
          }
          departments={(affiliationsByMemberId[idCardPerson.id] || []).map(aff =>
            aff.is_leader ? `${aff.ministry_name} (Leader)` : aff.ministry_name
          )}
          onPrintDocument={printHtmlDocument}
        />
      )}

      {/* --- Portal Invitation / Activation Modal (Zero Plaintext Passwords) --- */}
      {portalInviteModal && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-8 max-w-md w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-emerald-200 space-y-4 sm:space-y-5 my-auto">
            <div className="flex justify-between items-center pb-2 border-b border-slate-100 gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Key className="text-emerald-600 shrink-0" size={20} />
                <h3 className="font-extrabold text-slate-900 text-base truncate">Portal Access Provisioned</h3>
              </div>
              <button
                type="button"
                aria-label="Close portal invitation"
                onClick={() => { setPortalInviteModal(null); setCopiedInvite(false); }}
                className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-1 text-slate-400 hover:text-slate-600 cursor-pointer flex items-center justify-center shrink-0"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-3.5 sm:p-4 bg-emerald-50 rounded-2xl border border-emerald-200 text-xs space-y-1.5">
              <p className="font-bold text-emerald-900">
                {portalInviteModal.invite.delivery_method === 'email'
                  ? `Portal invitation sent to ${portalInviteModal.name}`
                  : `Portal invitation ready for ${portalInviteModal.name}`}
              </p>
              <p className="text-emerald-700">
                {portalInviteModal.invite.delivery_method === 'email'
                  ? 'No password is stored in the directory. Supabase Auth emailed a one-time invitation link so the member can set their own password.'
                  : 'No password is stored in the directory. Share this activation link so the member can set their own password (mock local development mode).'}
              </p>
            </div>

            <div className="space-y-3 bg-slate-50 p-3.5 sm:p-4 rounded-2xl border border-slate-200 text-xs">
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Portal Email</span>
                <p className="text-slate-900 font-bold font-mono break-all">{portalInviteModal.invite.email}</p>
              </div>
              {portalInviteModal.invite.delivery_method !== 'email' && (
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Activation Link</span>
                  <p className="text-indigo-600 font-mono text-[11px] break-all">{portalInviteModal.invite.setupUrl}</p>
                </div>
              )}
            </div>

            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2">
              {portalInviteModal.invite.delivery_method !== 'email' && (
                <button 
                  type="button"
                  onClick={() => {
                    const normalizedPath = portalInviteModal.invite.setupUrl.startsWith('/') && !portalInviteModal.invite.setupUrl.startsWith('/#')
                      ? `/#${portalInviteModal.invite.setupUrl}`
                      : portalInviteModal.invite.setupUrl;
                    const fullUrl = `${window.location.origin}${normalizedPath}`;
                    navigator.clipboard?.writeText(fullUrl);
                    setCopiedInvite(true);
                    setTimeout(() => setCopiedInvite(false), 2500);
                  }}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2.5 bg-emerald-100 text-emerald-800 font-bold rounded-xl text-xs hover:bg-emerald-200 cursor-pointer text-center"
                >
                  {copiedInvite ? 'Copied Link!' : 'Copy Activation Link'}
                </button>
              )}
              <button 
                type="button" 
                onClick={() => { setPortalInviteModal(null); setCopiedInvite(false); }} 
                className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-5 py-2.5 bg-indigo-600 text-white font-bold rounded-xl text-xs hover:bg-indigo-700 cursor-pointer text-center"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- Unified 3-Section Add / Edit Member Modal --- */}
      {memberModalMode && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] flex items-start justify-center p-3 sm:p-6 pt-4 sm:pt-20 pb-8 sm:pb-12 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 md:p-8 max-w-2xl w-full shadow-2xl border border-slate-200 space-y-4 my-auto">
            <div className="flex justify-between items-start sm:items-center pb-3 border-b border-slate-100 gap-3">
              <div className="min-w-0">
                <h3 className="font-bold text-slate-900 text-base sm:text-lg">
                  {memberModalMode === 'add' ? 'Add New Member' : 'Edit Member Record'}
                </h3>
                <p className="text-xs text-slate-500">
                  One canonical church directory record—portal login access is optional.
                </p>
              </div>
              <button
                type="button"
                disabled={formSaving}
                aria-label="Close member form"
                onClick={() => { setMemberModalMode(null); setEditingPerson(null); }}
                className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 cursor-pointer flex items-center justify-center shrink-0"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleUnifiedSubmit} className="space-y-4 sm:space-y-5 text-xs">
              {formError && (
                <div role="alert" className="p-3 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 font-semibold flex items-start gap-2">
                  <AlertCircle size={16} className="shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Section 1: Personal Information */}
              <div className="p-3.5 sm:p-4 bg-slate-50/80 rounded-2xl border border-slate-200 space-y-3">
                <h4 className="font-extrabold text-slate-900 uppercase tracking-wider text-[11px]">
                  1. Personal Information
                </h4>

                <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 bg-white border border-dashed border-slate-300 rounded-xl">
                  {formAvatar ? (
                    <img src={formAvatar} alt="Preview" className="w-12 h-12 rounded-full object-cover border shrink-0" />
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
                      <Upload size={20} />
                    </div>
                  )}
                  <input type="file" accept="image/*" onChange={handleImageFileChange} className="w-full min-w-0 text-xs text-slate-500 cursor-pointer" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-600 uppercase block mb-1">First Name *</label>
                    <input type="text" required value={formFirstName} onChange={e => setFormFirstName(e.target.value)} placeholder="e.g. Samuel" className="w-full min-h-[42px] sm:min-h-0 p-2.5 bg-white border border-slate-200 rounded-xl outline-none" />
                  </div>
                  <div>
                    <label className="font-bold text-slate-600 uppercase block mb-1">Last Name *</label>
                    <input type="text" required value={formLastName} onChange={e => setFormLastName(e.target.value)} placeholder="e.g. Kamara" className="w-full min-h-[42px] sm:min-h-0 p-2.5 bg-white border border-slate-200 rounded-xl outline-none" />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-bold text-slate-600 uppercase block mb-1">Gender</label>
                    <select value={formGender} onChange={e => setFormGender(e.target.value as 'male' | 'female' | 'other')} className="w-full min-h-[42px] sm:min-h-0 p-2.5 bg-white border border-slate-200 rounded-xl outline-none font-semibold">
                      <option value="other">Not specified</option>
                      <option value="female">Female</option>
                      <option value="male">Male</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-600 uppercase block mb-1">Date of Birth</label>
                    <input type="date" value={formDob} onChange={e => setFormDob(e.target.value)} className="w-full min-h-[42px] sm:min-h-0 p-2.5 bg-white border border-slate-200 rounded-xl outline-none" />
                  </div>
                  <div>
                    <label className="font-bold text-slate-600 uppercase block mb-1">Marital Status</label>
                    <select value={formMaritalStatus} onChange={e => setFormMaritalStatus(e.target.value as any)} className="w-full min-h-[42px] sm:min-h-0 p-2.5 bg-white border border-slate-200 rounded-xl outline-none font-semibold">
                      <option value="Single">Single</option>
                      <option value="Married">Married</option>
                      <option value="Widowed">Widowed</option>
                      <option value="Divorced">Divorced</option>
                    </select>
                  </div>
                </div>

                {formMaritalStatus === 'Married' && (
                  <div>
                    <label className="font-bold text-slate-600 uppercase block mb-1">Marriage Anniversary Date</label>
                    <input type="date" value={formMarriageDate} onChange={e => setFormMarriageDate(e.target.value)} className="w-full min-h-[42px] sm:min-h-0 p-2.5 bg-white border border-slate-200 rounded-xl outline-none" />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-600 uppercase block mb-1">Phone Number</label>
                    <input type="text" value={formPhone} onChange={e => setFormPhone(e.target.value)} placeholder="+1 (555) 000-0000" className="w-full min-h-[42px] sm:min-h-0 p-2.5 bg-white border border-slate-200 rounded-xl outline-none" />
                  </div>
                  <div>
                    <label className="font-bold text-slate-600 uppercase block mb-1">
                      Email Address {formEnablePortal ? '*' : '(Optional)'}
                    </label>
                    <input
                      type="email"
                      required={formEnablePortal}
                      value={formEmail}
                      onChange={e => setFormEmail(e.target.value)}
                      placeholder={formEnablePortal ? 'member@domain.com' : 'Optional unless enabling portal'}
                      className="w-full min-h-[42px] sm:min-h-0 p-2.5 bg-white border border-slate-200 rounded-xl outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Church Membership Information */}
              <div className="p-3.5 sm:p-4 bg-amber-50/40 rounded-2xl border border-amber-200 space-y-3">
                <h4 className="font-extrabold text-amber-950 uppercase tracking-wider text-[11px]">
                  2. Church Membership Information
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-bold text-slate-600 uppercase block mb-1">Branch *</label>
                    {(() => {
                      const branchLockedByScope = !isSuperAdmin && Boolean(profile?.branch_id);
                      const isEditingAssignedBranch = memberModalMode === 'edit' && editingPerson?.branch_id !== null;
                      const allowBranchSelection = !branchLockedByScope && (memberModalMode === 'add' || (memberModalMode === 'edit' && editingPerson?.branch_id === null));
                      const baseBranchOptions = allowBranchSelection ? activeBranches : branches;
                      const branchOptions = branchLockedByScope
                        ? baseBranchOptions.filter(b => b.id === profile?.branch_id)
                        : baseBranchOptions;
                      return (
                        <select
                          disabled={isEditingAssignedBranch || branchLockedByScope}
                          required={allowBranchSelection}
                          value={branchLockedByScope ? (profile?.branch_id || formBranchId) : formBranchId}
                          onChange={e => setFormBranchId(e.target.value)}
                          className="w-full min-h-[42px] sm:min-h-0 p-2.5 bg-white border border-amber-200 rounded-xl outline-none font-semibold disabled:opacity-50"
                        >
                          {branchOptions.length === 0 ? (
                            <option value="">No active branches available</option>
                          ) : (
                            <>
                              {!formBranchId && !branchLockedByScope && <option value="">Select a branch...</option>}
                              {branchOptions.map(branch => (
                                <option key={branch.id} value={branch.id}>
                                  {branch.name} ({branch.district_id ? districtNameById.get(branch.district_id) || branch.district_name || 'District' : 'Standalone'})
                                </option>
                              ))}
                            </>
                          )}
                        </select>
                      );
                    })()}
                    <p className="text-[10px] text-slate-500 mt-1">
                      Derived district: {getBranchDistrictLabel(!isSuperAdmin && profile?.branch_id ? profile.branch_id : formBranchId)}
                      {memberModalMode === 'edit' && editingPerson?.branch_id !== null
                        ? ' · Branch changes use the Member Transfer workflow.'
                        : !isSuperAdmin && profile?.branch_id
                          ? ' · Locked to your assigned branch.'
                          : memberModalMode === 'edit' && editingPerson?.branch_id === null
                            ? ' · Assigning initial home branch.'
                            : ''}
                    </p>
                  </div>
                  <div>
                    <label className="font-bold text-slate-600 uppercase block mb-1">Membership Status</label>
                    <select value={formMembershipStatus} onChange={e => setFormMembershipStatus(e.target.value as MembershipStatus)} className="w-full min-h-[42px] sm:min-h-0 p-2.5 bg-white border border-amber-200 rounded-xl outline-none font-semibold">
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                      <option value="suspended" disabled={memberModalMode === 'edit' && editingPerson?.membership_status === 'archived'}>
                        Suspended{memberModalMode === 'edit' && editingPerson?.membership_status === 'archived' ? ' (Restore first)' : ''}
                      </option>
                      <option value="transferred" disabled={memberModalMode === 'add' || editingPerson?.membership_status !== 'transferred'}>Transferred (use Transfer workflow)</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-600 uppercase block mb-1">Membership Date *</label>
                    <input type="date" required value={formMembershipDate} onChange={e => setFormMembershipDate(e.target.value)} className="w-full min-h-[42px] sm:min-h-0 p-2.5 bg-white border border-amber-200 rounded-xl outline-none" />
                  </div>
                </div>

                {memberModalMode === 'edit' && editingPerson && formMembershipStatus !== (editingPerson.membership_status || 'active') && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-amber-200/70">
                    <div>
                      <label className="font-bold text-slate-600 uppercase block mb-1">
                        Status Change Reason {formMembershipStatus === 'suspended' || formMembershipStatus === 'archived' || editingPerson.membership_status === 'archived' ? '*' : '(Optional)'}
                      </label>
                      <input
                        type="text"
                        required={formMembershipStatus === 'suspended' || formMembershipStatus === 'archived' || editingPerson.membership_status === 'archived'}
                        maxLength={500}
                        value={formMembershipReason}
                        onChange={e => setFormMembershipReason(e.target.value)}
                        placeholder="Reason recorded to audit trail"
                        className="w-full min-h-[42px] sm:min-h-0 p-2.5 bg-white border border-amber-200 rounded-xl outline-none"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600 uppercase block mb-1">Effective Date</label>
                      <input
                        type="date"
                        max={new Date().toISOString().slice(0, 10)}
                        value={formMembershipEffectiveDate}
                        onChange={e => setFormMembershipEffectiveDate(e.target.value)}
                        className="w-full min-h-[42px] sm:min-h-0 p-2.5 bg-white border border-amber-200 rounded-xl outline-none"
                      />
                    </div>
                  </div>
                )}

                <p className="text-[11px] text-slate-500">
                  Ministry and department appointments are managed separately in the Ministries workspace.
                </p>

                <label className="flex items-center gap-2 cursor-pointer font-bold text-amber-900 pt-1 min-h-[36px]">
                  <input 
                    type="checkbox" 
                    checked={formIsBaptized} 
                    onChange={e => setFormIsBaptized(e.target.checked)} 
                    className="w-4 h-4 text-amber-600 rounded"
                  />
                  <span>Member is Water Baptized</span>
                </label>

                {formIsBaptized && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="font-bold text-slate-600 block mb-0.5">Baptism Date</label>
                      <input type="date" value={formBaptismDate} onChange={e => setFormBaptismDate(e.target.value)} className="w-full min-h-[42px] sm:min-h-0 p-2.5 bg-white border border-amber-200 rounded-xl outline-none" />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600 block mb-0.5">Officiating Minister</label>
                      <input type="text" value={formBaptizedBy} onChange={e => setFormBaptizedBy(e.target.value)} placeholder="Officiating minister's name" className="w-full min-h-[42px] sm:min-h-0 p-2.5 bg-white border border-amber-200 rounded-xl outline-none" />
                    </div>
                  </div>
                )}
              </div>

              {/* Section 3: Portal Account (Optional) */}
              <div className="p-3.5 sm:p-4 bg-indigo-50/60 rounded-2xl border border-indigo-200 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
                  <div>
                    <h4 className="font-extrabold text-indigo-950 uppercase tracking-wider text-[11px]">
                      3. Portal Account (Optional)
                    </h4>
                    <p className="text-[11px] text-indigo-700 mt-0.5">
                      {formEnablePortal
                        ? 'Portal login will be linked via an activation invite (no password stored on profile).'
                        : 'Directory record only—no portal login or auth user will be created.'}
                    </p>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer font-bold text-indigo-950 shrink-0 min-h-[36px]">
                    <input 
                      type="checkbox" 
                      checked={formEnablePortal} 
                      onChange={e => setFormEnablePortal(e.target.checked)} 
                      className="w-4 h-4 text-indigo-600 rounded"
                    />
                    <span>Enable Portal Access</span>
                  </label>
                </div>

                {formEnablePortal && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="font-bold text-slate-600 uppercase block mb-1">Portal Account Status</label>
                      <select
                        value={formPortalStatus}
                        onChange={e => setFormPortalStatus(e.target.value as PortalAccountStatus)}
                        className="w-full min-h-[42px] sm:min-h-0 p-2.5 bg-white border border-indigo-200 rounded-xl outline-none font-semibold"
                      >
                        <option value="active">
                          {editingPerson?.portal_access_status === 'invited'
                            ? 'Invitation Pending (Member activates via link)'
                            : 'Active'}
                        </option>
                        <option value="suspended">Suspended</option>
                        <option value="archived">Revoke Portal Login</option>
                      </select>
                      {memberModalMode === 'edit' && editingPerson?.portal_access_status === 'invited' && editingPerson.membership_status !== 'archived' && (
                        <button
                          type="button"
                          onClick={() => void handleResendPortalInvite(editingPerson, formEmail.trim() || undefined)}
                          className="mt-2 w-full px-3 py-2 bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold rounded-xl text-[11px] transition-colors cursor-pointer"
                        >
                          Resend Portal Invitation{formEmail.trim() && formEmail.trim().toLowerCase() !== (editingPerson.email || '').toLowerCase() ? ` to ${formEmail.trim()}` : ''}
                        </button>
                      )}
                    </div>
                    <div className="flex items-center text-[11px] text-indigo-800 bg-white/70 border border-indigo-200/70 rounded-xl p-2.5">
                      System roles and permissions are assigned separately in Governance Roles &amp; Permissions.
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={formSaving}
                  onClick={() => { setMemberModalMode(null); setEditingPerson(null); }}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2.5 font-bold text-slate-600 bg-slate-100 sm:bg-transparent hover:bg-slate-200 sm:hover:bg-slate-100 rounded-xl cursor-pointer text-center"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSaving}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-5 py-2.5 bg-indigo-600 disabled:opacity-50 text-white font-bold rounded-xl hover:bg-indigo-700 cursor-pointer text-center"
                >
                  {formSaving ? 'Saving…' : memberModalMode === 'add' ? 'Save Member' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- Archive / Restore Membership Confirmation Modal --- */}
      {lifecycleTarget && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[105] flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 max-w-md w-full shadow-2xl border border-slate-200 space-y-4 my-auto">
            <div className="flex justify-between items-start gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-extrabold text-slate-900 text-base sm:text-lg">
                  {lifecycleNextStatus === 'archived' ? 'Archive Membership Record' : 'Restore Membership Record'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {lifecycleTarget.first_name} {lifecycleTarget.last_name} · Dependent history and portal status remain separate.
                </p>
              </div>
              <button
                type="button"
                disabled={lifecycleSaving}
                aria-label="Close lifecycle dialog"
                onClick={() => setLifecycleTarget(null)}
                className="min-w-[36px] min-h-[36px] p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 cursor-pointer flex items-center justify-center shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleConfirmLifecycleTransition} className="space-y-3.5 text-xs">
              {lifecycleError && (
                <div role="alert" className="p-3 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 font-semibold flex items-start gap-2">
                  <AlertCircle size={16} className="shrink-0 mt-0.5" />
                  <span>{lifecycleError}</span>
                </div>
              )}

              <div>
                <label className="font-bold text-slate-600 uppercase block mb-1">Reason *</label>
                <textarea
                  required
                  rows={3}
                  maxLength={500}
                  value={lifecycleReason}
                  onChange={(e) => setLifecycleReason(e.target.value)}
                  placeholder={lifecycleNextStatus === 'archived'
                    ? 'e.g. Merged duplicate directory entry or member moved away'
                    : 'e.g. Member returned to active congregation'}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="font-bold text-slate-600 uppercase block mb-1">Effective Date</label>
                <input
                  type="date"
                  max={new Date().toISOString().slice(0, 10)}
                  value={lifecycleEffectiveDate}
                  onChange={(e) => setLifecycleEffectiveDate(e.target.value)}
                  className="w-full min-h-[42px] sm:min-h-0 p-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={lifecycleSaving}
                  onClick={() => setLifecycleTarget(null)}
                  className="w-full sm:w-auto min-h-[42px] sm:min-h-0 px-4 py-2 font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={lifecycleSaving}
                  className={`w-full sm:w-auto min-h-[42px] sm:min-h-0 px-5 py-2 text-white font-bold rounded-xl cursor-pointer disabled:opacity-50 ${
                    lifecycleNextStatus === 'archived' ? 'bg-amber-600 hover:bg-amber-700' : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {lifecycleSaving
                    ? 'Saving…'
                    : lifecycleNextStatus === 'archived'
                      ? 'Archive Membership'
                      : 'Restore Active Membership'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// --- Ministries & Teams Congregation Page ---

const AVAILABILITY_PRESETS = [
  'Sunday 1st Service',
  'Sunday 2nd Service',
  'Midweek Services',
  'Saturdays / Rehearsals',
  'Flexible / Anytime'
];

const MinistriesPage = ({ profile }: { profile: Profile | null }) => {
  const { resolution: ministryPermissions } = usePermissionResolution(profile?.id, profile?.branch_id);
  const canMinistry = (key: string) => hasEffectivePermission(ministryPermissions, key);
  const [ministries, setMinistries] = useState<Ministry[]>([]);
  const [allActiveMemberships, setAllActiveMemberships] = useState<MinistryMember[]>([]);
  const [myJoinRequests, setMyJoinRequests] = useState<MinistryJoinRequest[]>([]);
  const [myCells, setMyCells] = useState<MemberCellAffiliation[]>([]);
  const [branchCells, setBranchCells] = useState<CellGroupWithStats[]>([]);
  const [loadingMinistries, setLoadingMinistries] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedType, setSelectedType] = useState<'All' | 'social_fellowship' | 'service_department'>('All');
  const [viewScope, setViewScope] = useState<'all' | 'available' | 'my_teams' | 'pending'>('all');

  const [selectedMinistry, setSelectedMinistry] = useState<Ministry | null>(null);
  const [preferredRoles, setPreferredRoles] = useState<string[]>([]);
  const [selectedAvailabilityChips, setSelectedAvailabilityChips] = useState<string[]>([]);
  const [customAvailability, setCustomAvailability] = useState('');
  const [applicantPhone, setApplicantPhone] = useState('');
  const [interestNote, setInterestNote] = useState('');
  const [submittingInterest, setSubmittingInterest] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [interestSubmitted, setInterestSubmitted] = useState(false);
  const [pageBanner, setPageBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showAllApplications, setShowAllApplications] = useState(false);
  const [freshProfile, setFreshProfile] = useState<Profile | null>(profile);
  const [activeTeamModal, setActiveTeamModal] = useState<{
    ministry: Ministry;
    membership: MinistryMember;
    isLeader: boolean;
    source: ResolvedMinistryMembership['source'];
  } | null>(null);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [leaveReason, setLeaveReason] = useState('');
  const [leavingTeam, setLeavingTeam] = useState(false);

  const effectiveProfile = freshProfile || profile;

  const closeTimerRef = useRef<number | null>(null);
  const navigate = useNavigate();

  const isLeader = hasAnyEffectivePermission(ministryPermissions, LEADER_CONSOLE_PERMISSION_KEYS);
  const isAdmin = hasAnyEffectivePermission(ministryPermissions, MEMBER_ADMIN_PERMISSION_KEYS);

  const loadMinistriesAndStatus = async () => {
    setLoadingMinistries(true);
    setLoadError(null);
    try {
      const readClient: any = resolveMemberDataClient(supabase);
      const activeBranchId = profile?.branch_id || undefined;
      const [minList, { data: mmData, error: mmErr }, joinRequests, cellAffiliationsMap, activeCells] = await Promise.all([
        getMinistriesList(),
        readClient.from('ministry_members').select('*'),
        profile?.id ? getJoinRequestsForMember(profile.id) : Promise.resolve([]),
        profile?.id ? getMemberCellAffiliations().catch(() => ({})) : Promise.resolve({}),
        getCellsList({ branchId: activeBranchId }).catch(() => [])
      ]);
      if (mmErr) throw mmErr;
      setMinistries(minList);
      if (Array.isArray(mmData)) {
        setAllActiveMemberships((mmData as MinistryMember[]).filter(m => m.status !== 'inactive'));
      }
      setMyJoinRequests(joinRequests);
      if (profile?.id) {
        const affiliations = (cellAffiliationsMap as Record<string, MemberCellAffiliation[]>)[profile.id] || [];
        setMyCells(affiliations);
      } else {
        setMyCells([]);
      }
      setBranchCells(activeCells);
    } catch (err: any) {
      console.error('Failed to load ministries:', err);
      setLoadError(err?.message || 'Unable to load ministries right now.');
    } finally {
      setLoadingMinistries(false);
    }
  };

  useEffect(() => {
    setFreshProfile(profile);
  }, [profile]);

  const syncFreshProfile = async (memberId?: string) => {
    if (!memberId) return;
    try {
      const readClient: any = resolveMemberDataClient(supabase);
      const { data } = await readClient.from('profiles').select('*').eq('id', memberId).maybeSingle();
      if (data) setFreshProfile(data as Profile);
    } catch {
      // Keep current profile snapshot
    }
  };

  useEffect(() => {
    loadMinistriesAndStatus();
    if (profile?.id) {
      syncFreshProfile(profile.id);
    }
  }, [profile?.id]);

  useEffect(() => {
    const handleSync = () => {
      const readClient: any = resolveMemberDataClient(supabase);
      if (profile?.id) {
        getJoinRequestsForMember(profile.id).then(setMyJoinRequests).catch(() => {});
        getMemberCellAffiliations()
          .then(map => setMyCells(map[profile.id] || []))
          .catch(() => {});
        syncFreshProfile(profile.id);
      }
      getCellsList({ branchId: profile?.branch_id || undefined })
        .then(setBranchCells)
        .catch(() => {});
      readClient
        .from('ministry_members')
        .select('*')
        .then(({ data }: any) => {
          if (Array.isArray(data)) {
            setAllActiveMemberships((data as MinistryMember[]).filter(m => m.status !== 'inactive'));
          }
        });
      getMinistriesList()
        .then(setMinistries)
        .catch(() => {});
    };
    window.addEventListener(MINISTRY_JOIN_REQUESTS_UPDATED_EVENT, handleSync);
    window.addEventListener(CELLS_UPDATED_EVENT, handleSync);
    window.addEventListener('profile-updated', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener(MINISTRY_JOIN_REQUESTS_UPDATED_EVENT, handleSync);
      window.removeEventListener(CELLS_UPDATED_EVENT, handleSync);
      window.removeEventListener('profile-updated', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, [profile?.id, profile?.branch_id]);

  const closeInterestModal = () => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setSelectedMinistry(null);
    setInterestSubmitted(false);
    setSubmittingInterest(false);
    setSubmitError(null);
    setPreferredRoles([]);
    setSelectedAvailabilityChips([]);
    setCustomAvailability('');
    setInterestNote('');
  };

  useEffect(() => {
    if (!selectedMinistry) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeInterestModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedMinistry]);

  useEffect(() => {
    if (!activeTeamModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !leavingTeam) {
        setActiveTeamModal(null);
        setLeaveConfirmOpen(false);
        setLeaveReason('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTeamModal, leavingTeam]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const myResolvedStatusByMinistryId = new Map<string, ResolvedMinistryMembership>();
  if (effectiveProfile) {
    ministries.forEach(min => {
      const resolved = resolveMemberMinistryStatus({
        ministry: min,
        profile: effectiveProfile,
        activeMemberships: allActiveMemberships
      });
      if (resolved) {
        myResolvedStatusByMinistryId.set(min.id, resolved);
      }
    });
  }

  // Client-side filter excluding ministries the user is already a member or leader of
  const availableMinistriesToJoin = ministries.filter(min => {
    if (myResolvedStatusByMinistryId.has(min.id)) return false;
    if (effectiveProfile?.id) {
      const existsInTable = allActiveMemberships.some(
        entry =>
          entry.ministry_id === min.id &&
          entry.status !== 'inactive' &&
          (entry.member_id === effectiveProfile.id ||
            (Boolean(effectiveProfile.auth_user_id) && entry.member_id === effectiveProfile.auth_user_id))
      );
      if (existsInTable) return false;
    }
    return true;
  });

  useEffect(() => {
    if (!selectedMinistry) return;
    const isStillJoinable = availableMinistriesToJoin.some(m => m.id === selectedMinistry.id);
    if (!isStillJoinable) {
      const resolved = myResolvedStatusByMinistryId.get(selectedMinistry.id);
      const blockedName = selectedMinistry.name;
      closeInterestModal();
      setPageBanner({
        type: 'error',
        text: resolved?.isLeader
          ? `You are already the leader of ${blockedName}.`
          : `You are already a member of ${blockedName}. Use Manage on the ministry card to view your team details.`
      });
    }
  }, [selectedMinistry, allActiveMemberships, ministries, effectiveProfile?.id]);

  const openInterestModal = (ministry: Ministry) => {
    // Client-side guard: filter out already-joined ministries before opening Express Interest modal
    const isEligibleToJoin = availableMinistriesToJoin.some(m => m.id === ministry.id);
    const existingStatus =
      myResolvedStatusByMinistryId.get(ministry.id) ||
      (effectiveProfile
        ? resolveMemberMinistryStatus({
            ministry,
            profile: effectiveProfile,
            activeMemberships: allActiveMemberships
          })
        : null);

    if (!isEligibleToJoin || existingStatus) {
      setPageBanner({
        type: 'error',
        text: existingStatus?.isLeader
          ? `You are already leading ${ministry.name} (${existingStatus.membership.role_title}).`
          : `You are already a member of ${ministry.name} (${existingStatus?.membership.role_title || 'Active Member'}).`
      });
      return;
    }

    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setSelectedMinistry(ministry);
    setPreferredRoles([]);
    setSelectedAvailabilityChips([]);
    setCustomAvailability('');
    setApplicantPhone(effectiveProfile?.phone || '');
    setInterestNote('');
    setSubmitError(null);
    setInterestSubmitted(false);
  };

  const togglePreferredRole = (role: string) => {
    setPreferredRoles(prev =>
      prev.includes(role) ? prev.filter(r => r !== role) : [...prev, role]
    );
  };

  const toggleAvailabilityChip = (chip: string) => {
    setSelectedAvailabilityChips(prev =>
      prev.includes(chip) ? prev.filter(c => c !== chip) : [...prev, chip]
    );
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMinistry) return;
    if (!effectiveProfile) {
      setSubmitError('Please sign in with your church member account to express interest.');
      return;
    }

    // Double-check against client-side joinable filter before submitting
    if (!availableMinistriesToJoin.some(m => m.id === selectedMinistry.id) || myResolvedStatusByMinistryId.has(selectedMinistry.id)) {
      setSubmitError(`You are already a member of ${selectedMinistry.name}. Duplicate join requests are not permitted.`);
      return;
    }

    const combinedAvailability = [
      ...selectedAvailabilityChips,
      customAvailability.trim()
    ]
      .filter(Boolean)
      .join(' · ');

    if (!combinedAvailability) {
      setSubmitError('Select at least one availability option or enter your schedule.');
      return;
    }

    setSubmittingInterest(true);
    setSubmitError(null);
    try {
      await submitMinistryJoinRequest({
        ministry: selectedMinistry,
        profile: effectiveProfile,
        preferredRoles,
        availability: combinedAvailability,
        note: interestNote,
        phoneOverride: applicantPhone
      });
      setMyJoinRequests(await getJoinRequestsForMember(effectiveProfile.id));
      setInterestSubmitted(true);
      setPageBanner({
        type: 'success',
        text: `Your interest in ${selectedMinistry.name} was submitted and ${selectedMinistry.leader_name} has been notified.`
      });
    } catch (err: any) {
      setSubmitError(err?.message || 'Unable to submit your request. Please try again.');
    } finally {
      setSubmittingInterest(false);
    }
  };

  const handleWithdrawRequest = async (req: MinistryJoinRequest) => {
    if (!profile?.id) return;
    try {
      await withdrawMinistryJoinRequest(req.id, profile.id);
      setMyJoinRequests(await getJoinRequestsForMember(profile.id));
      setPageBanner({
        type: 'success',
        text: `Withdrew your pending request for ${req.ministry_name}.`
      });
    } catch (err: any) {
      setPageBanner({
        type: 'error',
        text: err?.message || 'Could not withdraw request.'
      });
    }
  };

  const handleLeaveTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeamModal || !effectiveProfile) return;
    setLeavingTeam(true);
    try {
      await leaveMinistryTeam({
        ministry: activeTeamModal.ministry,
        profile: effectiveProfile,
        membershipId: activeTeamModal.membership.id,
        reason: leaveReason
      });
      const leftName = activeTeamModal.ministry.name;
      setActiveTeamModal(null);
      setLeaveConfirmOpen(false);
      setLeaveReason('');
      await loadMinistriesAndStatus();
      setPageBanner({
        type: 'success',
        text: `You have stepped down from ${leftName}. Your team leader has been notified.`
      });
    } catch (err: any) {
      setPageBanner({
        type: 'error',
        text: err?.message || 'Unable to update your team membership.'
      });
    } finally {
      setLeavingTeam(false);
    }
  };

  // Derive categories from data + default list including Men & Women
  const categoriesInDb: string[] = Array.from(new Set(ministries.map(m => String(m.category || '')))).filter(Boolean) as string[];
  const defaultCategories: string[] = ['Worship', 'Youth', 'Children', 'Men', 'Women', 'Hospitality', 'Prayer', 'Production', 'Outreach'];
  const categoriesList: string[] = Array.from(new Set([...defaultCategories, ...categoriesInDb])) as string[];

  const latestRequestByMinistryId = new Map<string, MinistryJoinRequest>();
  myJoinRequests.forEach(req => {
    if (!latestRequestByMinistryId.has(req.ministry_id)) {
      latestRequestByMinistryId.set(req.ministry_id, req);
    }
  });

  const pendingMyRequests = myJoinRequests.filter(
    r => r.status === 'pending' && !myResolvedStatusByMinistryId.has(r.ministry_id)
  );
  const myTeamsCount = myResolvedStatusByMinistryId.size;

  const socialCount = ministries.filter(m => m.type === 'social_fellowship').length;
  const serviceCount = ministries.filter(m => (m.type || 'service_department') === 'service_department').length;

  const filteredMinistries = ministries.filter(m => {
    const matchesCat = selectedCategory === 'All' || m.category.toLowerCase() === selectedCategory.toLowerCase();
    const itemType = m.type || 'service_department';
    const matchesType = selectedType === 'All' || itemType === selectedType;

    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      m.name.toLowerCase().includes(q) ||
      (m.description || '').toLowerCase().includes(q) ||
      (m.leader_name || '').toLowerCase().includes(q) ||
      (m.roles_and_responsibilities || []).some(r => r.toLowerCase().includes(q));

    const isMyTeam = myResolvedStatusByMinistryId.has(m.id);
    const isAvailable = availableMinistriesToJoin.some(item => item.id === m.id);
    const hasPending = !isMyTeam && latestRequestByMinistryId.get(m.id)?.status === 'pending';
    const matchesScope =
      viewScope === 'all' ||
      (viewScope === 'available' && isAvailable) ||
      (viewScope === 'my_teams' && isMyTeam) ||
      (viewScope === 'pending' && hasPending);

    return matchesCat && matchesType && matchesSearch && matchesScope;
  });

  const resetAllFilters = () => {
    setSearchQuery('');
    setSelectedCategory('All');
    setSelectedType('All');
    setViewScope('all');
  };

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2 mb-1 text-xs text-slate-500 font-semibold">
            <span className="text-indigo-700 font-bold">Grace Cathedral Groups &amp; Departments</span>
            <span aria-hidden="true">·</span>
            <span>{ministries.length} Active Ministries</span>
          </div>
          <h2 className="text-3xl font-black text-slate-900 tracking-tight">Ministries &amp; Service Teams</h2>
          <p className="text-slate-500 text-sm mt-0.5">Explore Social Fellowships (Women's, Youth, Men's) and Service Departments (Media, Choir, Ushers, Prayer).</p>
        </div>

        <div className="flex flex-row flex-wrap items-center gap-2.5 w-full sm:w-auto">
          {isLeader && (
            <button
              type="button"
              onClick={() => navigate('/portal/leader?tab=roster')}
              className="px-3.5 sm:px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold shadow-sm transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Award size={14} /> Leader Console
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={() => navigate('/portal/admin?tab=ministries')}
              className="px-3.5 sm:px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-sm transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              + Manage Departments
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {pageBanner && (
        <div
          className={`p-4 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            pageBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {pageBanner.type === 'success' ? (
              <CheckCircle2 size={17} className="text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle size={17} className="text-rose-600 shrink-0" />
            )}
            <span>{pageBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setPageBanner(null)}
            className="text-slate-400 hover:text-slate-700 cursor-pointer p-1"
            aria-label="Dismiss notification"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* My Ministry Memberships & Applications Strip */}
      {profile && (myTeamsCount > 0 || myJoinRequests.length > 0) && (
        <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-3 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-slate-900">My Teams &amp; Ministry Applications</h3>
              <p className="text-xs text-slate-500">
                Track ministries you serve in and review the status of your interest submissions.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200 self-start sm:self-auto">
              {[
                { id: 'all', label: `All (${ministries.length})` },
                { id: 'available', label: `Open to Join (${availableMinistriesToJoin.length})` },
                { id: 'my_teams', label: `My Teams (${myTeamsCount})` },
                { id: 'pending', label: `Pending (${pendingMyRequests.length})` }
              ].map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setViewScope(tab.id as any)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                    viewScope === tab.id
                      ? 'bg-white text-indigo-900 shadow-xs font-black'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {myTeamsCount > 0 && (
            <div className="space-y-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800 block">
                Active Ministry Teams &amp; Leadership ({myTeamsCount})
              </span>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {Array.from(myResolvedStatusByMinistryId.entries()).map(([minId, resolved]) => {
                  const minObj = ministries.find(m => m.id === minId);
                  if (!minObj) return null;
                  const mem = resolved.membership;
                  return (
                    <div
                      key={mem.id}
                      className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 text-xs ${
                        resolved.isLeader
                          ? 'bg-amber-50/70 border-amber-200'
                          : 'bg-emerald-50/70 border-emerald-200'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          {resolved.isLeader ? (
                            <Award size={14} className="text-amber-600 shrink-0" />
                          ) : (
                            <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                          )}
                          <span className="font-extrabold text-slate-900 truncate">{minObj.name}</span>
                        </div>
                        <p className={`text-[11px] font-bold truncate ${resolved.isLeader ? 'text-amber-900' : 'text-emerald-900'}`}>
                          {mem.role_title} · <span className="capitalize font-semibold">{mem.status.replace('_', ' ')}</span>
                        </p>
                        <p className="text-[10px] text-slate-500 truncate">{mem.duty || minObj.meeting_time}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setLeaveConfirmOpen(false);
                          setLeaveReason('');
                          setActiveTeamModal({
                            ministry: minObj,
                            membership: mem,
                            isLeader: resolved.isLeader,
                            source: resolved.source
                          });
                        }}
                        className={`px-2.5 py-1.5 bg-white border font-bold rounded-lg text-[11px] cursor-pointer shrink-0 transition-colors ${
                          resolved.isLeader
                            ? 'hover:bg-amber-600 hover:text-white border-amber-200 text-amber-800'
                            : 'hover:bg-emerald-600 hover:text-white border-emerald-200 text-emerald-800'
                        }`}
                      >
                        Team Details
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {myJoinRequests.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Interest Applications ({myJoinRequests.length})
                </span>
                {myJoinRequests.length > 4 && (
                  <button
                    type="button"
                    onClick={() => setShowAllApplications(prev => !prev)}
                    className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                  >
                    {showAllApplications ? 'Show fewer' : `Show all (${myJoinRequests.length})`}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {(showAllApplications ? myJoinRequests : myJoinRequests.slice(0, 4)).map(req => (
                  <div
                    key={req.id}
                    className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-extrabold text-slate-900 truncate">{req.ministry_name}</span>
                        <span
                          className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md ${
                            req.status === 'approved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : req.status === 'pending'
                              ? 'bg-amber-100 text-amber-900'
                              : req.status === 'declined'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {req.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 truncate">
                        Interest: {req.preferred_roles.join(', ')}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Submitted {new Date(req.created_at).toLocaleDateString()} · Availability: {req.availability}
                      </p>
                      {req.status === 'approved' && req.assigned_role_title && (
                        <p className="text-[11px] font-bold text-emerald-700">
                          Appointed: {req.assigned_role_title} ({req.assigned_duty})
                        </p>
                      )}
                      {req.review_note && (
                        <p className="text-[11px] italic text-slate-600">Leader note: &ldquo;{req.review_note}&rdquo;</p>
                      )}
                    </div>
                    {req.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => handleWithdrawRequest(req)}
                        className="px-2.5 py-1.5 text-[11px] font-bold text-slate-600 hover:text-rose-700 bg-white border border-slate-200 hover:border-rose-200 rounded-lg cursor-pointer shrink-0 transition-colors"
                      >
                        Withdraw
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* My Cell & Home Fellowship Section */}
      {effectiveProfile && (myCells.length > 0 || branchCells.length > 0) && (
        <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-3 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-slate-900">My Cell &amp; Home Fellowship</h3>
              <p className="text-xs text-slate-500">
                Neighborhood fellowship care group within your home church branch.
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-500 tabular-nums">
              {myCells.length > 0 ? `${myCells.length} Assigned Cell` : `${branchCells.length} Active Branch Cells`}
            </span>
          </div>

          {myCells.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {myCells.map(cell => (
                <div
                  key={cell.assignment_id}
                  className="p-4 rounded-2xl border border-indigo-200 bg-indigo-50/50 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-black text-slate-900 text-sm truncate">{cell.cell_name}</span>
                    <span className="font-bold text-indigo-800 shrink-0">
                      {cell.role === 'leader' ? 'Cell Leader' : cell.role === 'assistant_leader' ? 'Assistant Leader' : 'Cell Member'}
                    </span>
                  </div>
                  <p className="text-slate-600">
                    {[cell.meeting_day, cell.meeting_time].filter(Boolean).join(' · ') || 'Weekly fellowship schedule TBD'}
                  </p>
                  {cell.location && (
                    <p className="text-slate-500 flex items-center gap-1.5">
                      <MapPin size={12} className="shrink-0 text-slate-400" />
                      <span>{cell.location}</span>
                    </p>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {branchCells.slice(0, 4).map(cell => (
                <div
                  key={cell.id}
                  className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-1 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-slate-900 truncate">{cell.name}</span>
                    <span className="text-slate-500 tabular-nums shrink-0">{cell.member_count} Members</span>
                  </div>
                  <p className="text-slate-600 truncate">
                    {[cell.meeting_day, cell.meeting_time, cell.location].filter(Boolean).join(' · ') || 'Contact pastor for schedule'}
                  </p>
                  {cell.leader_name && (
                    <p className="text-[11px] text-slate-500">Leader: {cell.leader_name}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Search, Category Filter & Ministry Type Segmented Tabs */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3.5 top-3 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ministries, serving roles, or department leaders..."
              className="w-full pl-10 pr-9 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer p-0.5"
                aria-label="Clear search"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 bg-white border border-slate-200 px-3.5 py-2.5 rounded-xl text-xs font-bold text-slate-700 shadow-2xs sm:min-w-[220px]">
            <Filter size={15} className="text-slate-400 shrink-0" />
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="bg-transparent font-bold text-xs text-slate-800 outline-none cursor-pointer w-full pr-1 truncate"
            >
              <option value="All">All Categories ({ministries.length})</option>
              {categoriesList.map((cat: string) => {
                const count = ministries.filter(m => (m.category || '').toLowerCase() === cat.toLowerCase()).length;
                return (
                  <option key={cat} value={cat}>
                    {cat} ({count})
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5 sm:gap-2 bg-slate-100/80 p-1.5 rounded-2xl border border-slate-200/80">
          <button
            type="button"
            onClick={() => setSelectedType('All')}
            className={`px-2 sm:px-4 py-2 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 sm:gap-1.5 truncate ${
              selectedType === 'All'
                ? 'bg-white text-slate-900 shadow-sm font-black'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
            }`}
          >
            <Building2 size={14} className={`shrink-0 ${selectedType === 'All' ? 'text-indigo-600' : 'text-slate-400'}`} />
            <span className="truncate">All Ministries ({ministries.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedType('social_fellowship')}
            className={`px-2 sm:px-4 py-2 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 sm:gap-1.5 truncate ${
              selectedType === 'social_fellowship'
                ? 'bg-amber-600 text-white shadow-md shadow-amber-100 font-black'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
            }`}
          >
            <Users size={14} className={`shrink-0 ${selectedType === 'social_fellowship' ? 'text-white' : 'text-amber-600'}`} />
            <span className="truncate">Social Fellowships ({socialCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedType('service_department')}
            className={`px-2 sm:px-4 py-2 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 sm:gap-1.5 truncate ${
              selectedType === 'service_department'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-100 font-black'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
            }`}
          >
            <Building2 size={14} className={`shrink-0 ${selectedType === 'service_department' ? 'text-white' : 'text-indigo-600'}`} />
            <span className="truncate">Service Departments ({serviceCount})</span>
          </button>
        </div>
      </div>

      {/* Loading / Error / Empty States */}
      {loadError && (
        <div className="p-6 bg-rose-50 border border-rose-200 rounded-3xl text-center space-y-3">
          <p className="text-xs font-bold text-rose-800">{loadError}</p>
          <button
            type="button"
            onClick={loadMinistriesAndStatus}
            className="px-4 py-2 bg-rose-600 text-white rounded-xl text-xs font-bold cursor-pointer hover:bg-rose-700"
          >
            Retry Loading Ministries
          </button>
        </div>
      )}

      {loadingMinistries ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-6">
          {[1, 2, 3].map(n => (
            <div key={n} className="bg-white rounded-3xl border border-slate-200 p-6 h-64 animate-pulse space-y-4">
              <div className="h-4 bg-slate-100 rounded w-1/2" />
              <div className="h-6 bg-slate-100 rounded w-3/4" />
              <div className="h-12 bg-slate-100 rounded" />
              <div className="h-10 bg-slate-100 rounded mt-auto" />
            </div>
          ))}
        </div>
      ) : filteredMinistries.length === 0 ? (
        <div className="bg-white rounded-3xl border border-dashed border-slate-300 p-10 text-center space-y-3">
          <Building2 size={32} className="mx-auto text-slate-300" />
          <h3 className="text-base font-extrabold text-slate-900">No Ministries Match Your Filters</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Try clearing your search query or switching back to all ministry types and categories.
          </p>
          <button
            type="button"
            onClick={resetAllFilters}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold cursor-pointer"
          >
            Reset All Filters
          </button>
        </div>
      ) : (
        /* Ministries Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-6">
          {filteredMinistries.map((m) => {
            const roles = m.roles_and_responsibilities || [];
            const isSocial = m.type === 'social_fellowship';
            const rosterCount = allActiveMemberships.filter(entry => entry.ministry_id === m.id).length;
            const displayedServantCount = rosterCount > 0 ? Math.max(rosterCount, m.member_count || 0) : m.member_count;
            const resolvedMembership = myResolvedStatusByMinistryId.get(m.id);
            const isInMinistryMembersTable = Boolean(
              effectiveProfile &&
                allActiveMemberships.some(
                  entry =>
                    entry.ministry_id === m.id &&
                    entry.status !== 'inactive' &&
                    (entry.member_id === effectiveProfile.id ||
                      (Boolean(effectiveProfile.auth_user_id) && entry.member_id === effectiveProfile.auth_user_id))
                )
            );
            const isAlreadyMember = Boolean(resolvedMembership || isInMinistryMembersTable);
            const myRequest = latestRequestByMinistryId.get(m.id);
            const isPending = !isAlreadyMember && myRequest?.status === 'pending';

            return (
              <div
                key={m.id}
                className={`bg-white rounded-3xl border p-6 shadow-xs hover:shadow-md transition-all flex flex-col justify-between space-y-4 ${
                  resolvedMembership?.isLeader
                    ? 'border-amber-200 ring-1 ring-amber-100/80'
                    : isAlreadyMember
                    ? 'border-emerald-200 ring-1 ring-emerald-100/80'
                    : 'border-slate-200'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2 text-[11px] font-semibold text-slate-500 flex-wrap">
                    <span className={isSocial ? 'text-amber-700 font-bold' : 'text-indigo-700 font-bold'}>
                      {isSocial ? 'Social Fellowship' : 'Service Department'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{m.category}</span>
                    <span className="ml-auto tabular-nums font-bold text-slate-600">
                      {displayedServantCount} Servants
                    </span>
                  </div>

                  {isAlreadyMember && (
                    <div
                      className={`flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl text-[11px] font-extrabold mb-2.5 border ${
                        resolvedMembership?.isLeader
                          ? 'bg-amber-50 text-amber-900 border-amber-200'
                          : 'bg-emerald-50 text-emerald-900 border-emerald-200'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {resolvedMembership?.isLeader ? (
                          <Award size={13} className="text-amber-600 shrink-0" />
                        ) : (
                          <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
                        )}
                        <span>{resolvedMembership?.isLeader ? 'Joined · Team Leader' : 'Joined'}</span>
                      </span>
                      <span
                        className={`text-[10px] font-bold ${
                          resolvedMembership?.isLeader ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        Already a Member
                      </span>
                    </div>
                  )}

                  <h3 className="text-xl font-bold text-slate-900 mb-2">{m.name}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed mb-4">{m.description}</p>

                  {/* Roles & Positions list */}
                  {roles.length > 0 && (
                    <div className="space-y-1.5 bg-slate-50 p-3 rounded-2xl border border-slate-100">
                      <span className="text-[11px] font-bold text-slate-500 block">
                        Serving Opportunities &amp; Roles
                      </span>
                      <ul className="text-[11px] text-slate-700 font-medium space-y-1 list-disc pl-4">
                        {roles.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                <div className="space-y-3 pt-3 border-t border-slate-100">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-400">Department Leader:</span>
                    <span className="font-bold text-slate-800">{m.leader_name}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-400">Gathering Schedule:</span>
                    <span className="font-bold text-indigo-600">{m.meeting_time}</span>
                  </div>

                  {resolvedMembership ? (
                    <div
                      className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                        resolvedMembership.isLeader
                          ? 'bg-amber-50 border-amber-200'
                          : 'bg-emerald-50 border-emerald-200'
                      }`}
                    >
                      <div
                        className={`flex items-center gap-1.5 font-bold min-w-0 ${
                          resolvedMembership.isLeader ? 'text-amber-900' : 'text-emerald-900'
                        }`}
                      >
                        {resolvedMembership.isLeader ? (
                          <Award size={15} className="text-amber-600 shrink-0" />
                        ) : (
                          <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                        )}
                        <span className="truncate">
                          {resolvedMembership.isLeader
                            ? `Leading Team · ${resolvedMembership.membership.role_title}`
                            : `Joined · ${resolvedMembership.membership.role_title}`}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setLeaveConfirmOpen(false);
                          setLeaveReason('');
                          setActiveTeamModal({
                            ministry: m,
                            membership: resolvedMembership.membership,
                            isLeader: resolvedMembership.isLeader,
                            source: resolvedMembership.source
                          });
                        }}
                        className={`px-2.5 py-1 bg-white border rounded-lg text-[10px] font-extrabold cursor-pointer shrink-0 transition-colors ${
                          resolvedMembership.isLeader
                            ? 'hover:bg-amber-600 hover:text-white border-amber-200 text-amber-800'
                            : 'hover:bg-emerald-600 hover:text-white border-emerald-200 text-emerald-800'
                        }`}
                      >
                        Manage
                      </button>
                    </div>
                  ) : isPending && myRequest ? (
                    <div className="flex items-center gap-2">
                      <div className="flex-1 py-2.5 px-3 bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5">
                        <Clock size={14} className="text-amber-600 shrink-0" />
                        <span>Request Pending Review</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleWithdrawRequest(myRequest)}
                        className="py-2.5 px-3 bg-white border border-slate-200 hover:border-rose-300 text-slate-600 hover:text-rose-700 text-xs font-bold rounded-xl transition-colors cursor-pointer shrink-0"
                      >
                        Withdraw
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {myRequest && (myRequest.status === 'declined' || myRequest.status === 'withdrawn') && (
                        <p className="text-[11px] text-slate-500 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
                          Previous request {myRequest.status} ({new Date(myRequest.updated_at || myRequest.created_at).toLocaleDateString()})
                          {myRequest.review_note ? ` · "${myRequest.review_note}"` : ''}
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() => openInterestModal(m)}
                        className="w-full py-2.5 bg-indigo-50 hover:bg-indigo-600 hover:text-white text-indigo-700 text-xs font-bold rounded-xl transition-all cursor-pointer shadow-xs"
                      >
                        {myRequest && (myRequest.status === 'declined' || myRequest.status === 'withdrawn')
                          ? 'Express Interest & Re-apply'
                          : 'Express Interest & Join Team'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Express Interest Modal */}
      {selectedMinistry && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeInterestModal();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="join-ministry-title"
            className="bg-white rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl border border-slate-200 space-y-4 my-auto"
          >
            <div className="flex justify-between items-start pb-3 border-b border-slate-100">
              <div>
                <span className="text-xs font-bold text-indigo-700">
                  {selectedMinistry.category} · {selectedMinistry.meeting_time}
                </span>
                <h3 id="join-ministry-title" className="text-lg font-bold text-slate-900 mt-0.5">
                  Join {selectedMinistry.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={closeInterestModal}
                aria-label="Close modal"
                className="text-slate-400 hover:text-slate-600 cursor-pointer p-1 rounded-full hover:bg-slate-100"
              >
                <X size={20} />
              </button>
            </div>

            {interestSubmitted ? (
              <div className="py-5 text-center space-y-3">
                <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-2xl flex items-center justify-center mx-auto">
                  <CheckCircle2 size={24} />
                </div>
                <h4 className="font-bold text-slate-900 text-base">Request Submitted!</h4>
                <p className="text-xs text-slate-600 max-w-sm mx-auto leading-relaxed">
                  Your interest in <strong className="text-slate-900">{selectedMinistry.name}</strong> has been saved and{' '}
                  <strong className="text-slate-900">{selectedMinistry.leader_name}</strong> has been notified for review.
                </p>
                <div className="pt-2 flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={closeInterestModal}
                    className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleJoin} className="space-y-4 text-xs">
                <p className="text-xs text-slate-600">
                  Let <strong className="text-slate-800">{selectedMinistry.leader_name}</strong> know how you would like to serve in {selectedMinistry.name}.
                </p>

                <div className="grid grid-cols-3 gap-2 p-2.5 bg-indigo-50/70 border border-indigo-100 rounded-2xl text-[10px] font-bold text-indigo-900 text-center">
                  <div>1. Submit Interest</div>
                  <div className="border-x border-indigo-200/80">2. Leader Review</div>
                  <div>3. Team Onboarding</div>
                </div>

                {submitError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-semibold flex items-start gap-2">
                    <AlertCircle size={15} className="text-rose-600 shrink-0 mt-0.5" />
                    <span>{submitError}</span>
                  </div>
                )}

                {profile && (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <span className="text-[11px] font-bold text-slate-500 block">Applicant</span>
                      <span className="font-bold text-slate-900">{profile.first_name} {profile.last_name}</span>
                      <span className="text-[11px] text-slate-500 block truncate">{profile.email}</span>
                    </div>
                    <div>
                      <label htmlFor="join-phone-input" className="text-[11px] font-bold text-slate-500 block mb-1">
                        Contact Phone *
                      </label>
                      <input
                        id="join-phone-input"
                        type="tel"
                        required
                        value={applicantPhone}
                        onChange={(e) => setApplicantPhone(e.target.value)}
                        placeholder="+232 76 000000"
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>
                )}

                {(selectedMinistry.roles_and_responsibilities || []).length > 0 && (
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-700 block">
                      Preferred Serving Roles (select one or more)
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {(selectedMinistry.roles_and_responsibilities || []).map((role) => {
                        const selected = preferredRoles.includes(role);
                        return (
                          <button
                            key={role}
                            type="button"
                            onClick={() => togglePreferredRole(role)}
                            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer flex items-center gap-1.5 ${
                              selected
                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-indigo-300'
                            }`}
                          >
                            {selected && <Check size={12} />}
                            <span>{role}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-700 block">
                    Your Availability *
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {AVAILABILITY_PRESETS.map((slot) => {
                      const active = selectedAvailabilityChips.includes(slot);
                      return (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => toggleAvailabilityChip(slot)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer ${
                            active
                              ? 'bg-indigo-50 text-indigo-800 border-indigo-400 font-bold'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {slot}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="text"
                    value={customAvailability}
                    onChange={(e) => setCustomAvailability(e.target.value)}
                    placeholder="Additional schedule notes (e.g. Available 1st & 3rd Sundays)"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label htmlFor="join-note-input" className="text-xs font-bold text-slate-700 block mb-1">
                    Brief Note / Spiritual Gifts
                  </label>
                  <textarea
                    id="join-note-input"
                    rows={3}
                    value={interestNote}
                    onChange={(e) => setInterestNote(e.target.value)}
                    placeholder="Tell us about previous experience, gifts, or your desire to serve..."
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={closeInterestModal}
                    className="px-4 py-2.5 text-slate-600 font-bold hover:bg-slate-100 rounded-xl cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingInterest}
                    className="px-5 py-2.5 bg-indigo-600 text-white rounded-xl font-extrabold hover:bg-indigo-700 disabled:bg-slate-400 shadow-md shadow-indigo-100 cursor-pointer"
                  >
                    {submittingInterest ? 'Submitting...' : 'Submit Interest'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Active Team Workspace & Step-Down Modal */}
      {activeTeamModal && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[105] flex items-center justify-center p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget && !leavingTeam) {
              setActiveTeamModal(null);
              setLeaveConfirmOpen(false);
              setLeaveReason('');
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="my-team-modal-title"
            className="bg-white rounded-3xl p-6 sm:p-7 max-w-lg w-full shadow-2xl border border-slate-200 space-y-5 my-auto text-xs"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <span
                  className={`text-[11px] font-extrabold uppercase tracking-wider ${
                    activeTeamModal.isLeader ? 'text-amber-700' : 'text-emerald-700'
                  }`}
                >
                  {activeTeamModal.isLeader ? 'Department Leadership Role' : 'Active Ministry Team'}
                </span>
                <h3 id="my-team-modal-title" className="text-lg font-black text-slate-900 mt-0.5">
                  {activeTeamModal.ministry.name}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Leader: {activeTeamModal.ministry.leader_name} · {activeTeamModal.ministry.meeting_time}
                </p>
              </div>
              <button
                type="button"
                disabled={leavingTeam}
                onClick={() => {
                  setActiveTeamModal(null);
                  setLeaveConfirmOpen(false);
                  setLeaveReason('');
                }}
                aria-label="Close team details"
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full cursor-pointer disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-500">Appointed Role</span>
                <span className="font-extrabold text-slate-900">{activeTeamModal.membership.role_title}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-500">Service Duty</span>
                <span className="font-semibold text-slate-800 text-right">{activeTeamModal.membership.duty || 'Department Service'}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-500">Roster Status</span>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-100 text-emerald-800">
                  {activeTeamModal.membership.status.replace('_', ' ')}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-500">Joined Date</span>
                <span className="font-semibold text-slate-700">
                  {new Date(activeTeamModal.membership.joined_at).toLocaleDateString()}
                </span>
              </div>
            </div>

            <div className="p-4 bg-indigo-50/60 border border-indigo-100 rounded-2xl space-y-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-900 block">
                Onboarding &amp; Service Readiness
              </span>
              <ul className="space-y-1.5 text-[11px] text-slate-700">
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                  <span>Roster appointment confirmed ({activeTeamModal.membership.role_title})</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                  <span>
                    {activeTeamModal.membership.status === 'in_training'
                      ? `Attend orientation with ${activeTeamModal.ministry.leader_name}`
                      : `Connected with ${activeTeamModal.ministry.leader_name}`}
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  <Clock size={14} className="text-indigo-600 shrink-0" />
                  <span>Next gathering: {activeTeamModal.ministry.meeting_time}</span>
                </li>
              </ul>
            </div>

            {leaveConfirmOpen && !activeTeamModal.isLeader ? (
              <form onSubmit={handleLeaveTeam} className="p-4 bg-rose-50/70 border border-rose-200 rounded-2xl space-y-3">
                <div className="space-y-1">
                  <h4 className="font-extrabold text-rose-900">Step Down From {activeTeamModal.ministry.name}?</h4>
                  <p className="text-[11px] text-rose-800">
                    This removes you from the active team roster and notifies {activeTeamModal.ministry.leader_name}. You can re-apply anytime.
                  </p>
                </div>
                <textarea
                  rows={2}
                  value={leaveReason}
                  onChange={e => setLeaveReason(e.target.value)}
                  placeholder="Optional note for your team leader (e.g. stepping back for a season or transferring teams)..."
                  className="w-full p-2.5 bg-white border border-rose-200 rounded-xl text-xs text-slate-800 outline-none focus:ring-2 focus:ring-rose-500 resize-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={leavingTeam}
                    onClick={() => setLeaveConfirmOpen(false)}
                    className="px-3.5 py-2 bg-white border border-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer"
                  >
                    Keep Membership
                  </button>
                  <button
                    type="submit"
                    disabled={leavingTeam}
                    className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-extrabold rounded-xl cursor-pointer disabled:opacity-60"
                  >
                    {leavingTeam ? 'Updating...' : 'Confirm Step Down'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                {activeTeamModal.isLeader ? (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTeamModal(null);
                      navigate('/portal/leader?tab=roster');
                    }}
                    className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl cursor-pointer transition-colors flex items-center gap-1.5"
                  >
                    <Award size={14} /> Open Leader Console
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setLeaveConfirmOpen(true)}
                    className="px-3.5 py-2 text-rose-700 hover:bg-rose-50 border border-rose-200 font-bold rounded-xl cursor-pointer transition-colors"
                  >
                    Step Down / Leave Team
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTeamModal(null);
                    setLeaveConfirmOpen(false);
                    setLeaveReason('');
                  }}
                  className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-extrabold rounded-xl cursor-pointer"
                >
                  Close
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// --- Leader & Worker Department Console ---

const LeaderConsolePage = ({ profile }: { profile: Profile | null }) => {
  const { resolution: leaderPermissions } = usePermissionResolution(profile?.id, profile?.branch_id);
  const branchName = useBranchName(profile?.branch_id);
  const leaderSubtle = resolveHeaderSubtle({
    churchSubtleTitle: getChurchProfile().subtle_title,
    branchName,
    activeConsole: 'leader',
    inPortal: true,
    isAuthenticated: Boolean(profile?.id),
    isSuperAdmin: leaderPermissions ? Boolean(leaderPermissions.isSuperAdmin) : null
  });
  const canLeader = (key: string) => hasEffectivePermission(leaderPermissions, key);
  const isLeaderOrStaff = hasAnyEffectivePermission(leaderPermissions, LEADER_CONSOLE_PERMISSION_KEYS);
  const navigate = useNavigate();
  const location = useLocation();

  const canLeaderFinance =
    canLeader('manage_ministries') ||
    canLeader('submit_requisitions') ||
    canLeader('manage_finances') ||
    canLeader('view_finances');
  const canLeaderWelfare =
    canLeader('manage_ministries') ||
    canLeader('manage_welfare') ||
    canLeader('submit_requisitions');

  // Cross-department administration requires an explicit database permission.
  const canSwitchDepts = hasAnyEffectivePermission(leaderPermissions, MEMBER_ADMIN_PERMISSION_KEYS);
  
  // User's specifically assigned department
  const userAssignedDept = (profile as any)?.assigned_department || (profile as any)?.department_name || 'Media & IT Ministry';

  const resolveLeaderTab = (search: string): 'finance' | 'roster' | 'welfare' => {
    const raw = new URLSearchParams(search).get('tab');
    if (raw === 'roster') return 'roster';
    if (raw === 'welfare' && canLeaderWelfare) return 'welfare';
    if (raw === 'finance' && canLeaderFinance) return 'finance';
    return canLeaderFinance ? 'finance' : 'roster';
  };

  const [activeDept, setActiveDept] = useState(canSwitchDepts ? 'Media & IT Ministry' : userAssignedDept);
  const [leaderConsoleSubTab, setLeaderConsoleSubTabState] = useState<'finance' | 'roster' | 'welfare'>(() =>
    resolveLeaderTab(location.search)
  );

  useEffect(() => {
    const nextTab = resolveLeaderTab(location.search);
    setLeaderConsoleSubTabState(prev => (prev === nextTab ? prev : nextTab));
  }, [location.search, canLeaderFinance, canLeaderWelfare]);

  const setLeaderConsoleSubTab = (tab: 'finance' | 'roster' | 'welfare') => {
    if (tab === 'finance' && !canLeaderFinance) return;
    if (tab === 'welfare' && !canLeaderWelfare) return;
    setLeaderConsoleSubTabState(tab);
    navigate(`/portal/leader?tab=${tab}`, { replace: true });
  };
  const [financeSectionFilter, setFinanceSectionFilter] = useState<'all' | 'proposals' | 'ledger'>('all');

  // Member Welfare & Contributions Module State (protected database records)
  const [memberContributions, setMemberContributions] = useState<MemberContribution[]>([]);
  const [welfareCampaigns, setWelfareCampaigns] = useState<WelfareCampaignDrive[]>([]);
  const [welfareLoading, setWelfareLoading] = useState(false);
  const [welfareSaving, setWelfareSaving] = useState(false);
  const [welfareActionError, setWelfareActionError] = useState<string | null>(null);
  const [selectedDuesCycle, setSelectedDuesCycle] = useState<string>(() => getCurrentBillingCycle());
  const [activeWelfareTab, setActiveWelfareTab] = useState<'drives' | 'monthly_dues' | 'cards' | 'ledger'>('drives');
  const [selectedCampaignDriveId, setSelectedCampaignDriveId] = useState<string>('');
  const [welfareFilterCategory, setWelfareFilterCategory] = useState<string>('all');
  const [welfareSearchQuery, setWelfareSearchQuery] = useState<string>('');

  // Launch Dedicated Welfare Campaign Drive Modal State
  const [showLaunchCampaignModal, setShowLaunchCampaignModal] = useState(false);
  const [campBeneficiaryId, setCampBeneficiaryId] = useState('');
  const [campBeneficiaryName, setCampBeneficiaryName] = useState('');
  const [campReason, setCampReason] = useState<WelfareReason>('marriage');
  const [campTitle, setCampTitle] = useState('');
  const [campDesc, setCampDesc] = useState('');
  const [campExpectedPerMember, setCampExpectedPerMember] = useState<string | number>(200);
  const [campTargetTotal, setCampTargetTotal] = useState<string | number>(2000);
  const [campDeadline, setCampDeadline] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });

  // Record Member Contribution Modal State
  const [showRecordContribModal, setShowRecordContribModal] = useState(false);
  const [contribCampaignId, setContribCampaignId] = useState('');
  const [contribMemberId, setContribMemberId] = useState('');
  const [contribMemberName, setContribMemberName] = useState('');
  const [contribCategory, setContribCategory] = useState<ContributionCategory>('welfare');
  const [contribWelfareReason, setContribWelfareReason] = useState<WelfareReason>('marriage');
  const [contribSpecialPurpose, setContribSpecialPurpose] = useState('');
  const [contribMonthYear, setContribMonthYear] = useState(() => getCurrentBillingCycle());
  const [contribAmount, setContribAmount] = useState<string | number>('');
  const [contribPaymentMethod, setContribPaymentMethod] = useState<'cash' | 'mobile_money' | 'bank_transfer'>('mobile_money');
  const [contribRef, setContribRef] = useState('');
  const [contribNotes, setContribNotes] = useState('');

  // Member Welfare Passbook Card Modal State
  const [showWelfareCardModal, setShowWelfareCardModal] = useState(false);
  const [selectedPassbookTarget, setSelectedPassbookTarget] = useState<{ id: string; name: string } | null>(null);

  // In-App Reminders & Notifications Modal State
  const [deptNotifications, setDeptNotifications] = useState<InAppNotification[]>(() => getDepartmentNotifications(activeDept));
  const [showInAppNotifModal, setShowInAppNotifModal] = useState(false);

  // Member Tasks Widget State
  const [memberTaskFilter, setMemberTaskFilter] = useState<'all' | 'pending_contrib' | 'duty' | 'profile'>('all');
  const [dismissedTaskIds, setDismissedTaskIds] = useState<string[]>([]);

  const handleSaveWelfareCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setWelfareActionError(null);
    if (!activeMinistryObj?.id) {
      setWelfareActionError('Select a linked ministry record before launching a welfare drive.');
      return;
    }
    const rosterBeneficiary = deptRoster.find(r => r.id === campBeneficiaryId);
    if (!rosterBeneficiary || !campTitle.trim() || !campExpectedPerMember || Number(campExpectedPerMember) <= 0) {
      setWelfareActionError('Select a beneficiary from the ministry roster and enter valid drive details.');
      return;
    }

    setWelfareSaving(true);
    try {
      const result = await createDepartmentWelfareCampaign({
        ministry_id: activeMinistryObj.id,
        department_name: activeMinistryObj.name || activeDept,
        beneficiary_member_id: rosterBeneficiary.id,
        reason: campReason,
        title: campTitle.trim(),
        description: campDesc.trim() || undefined,
        expected_amount_per_member: Number(campExpectedPerMember),
        target_total_amount:
          Number(campTargetTotal) || Number(campExpectedPerMember) * Math.max(1, deptRoster.length),
        currency_code: passbookCurrency,
        deadline: campDeadline || null,
        status: 'active'
      });

      if (result.error || !result.data) {
        setWelfareActionError(result.error?.message || 'Unable to launch welfare drive.');
        return;
      }

      const refreshed = await loadDepartmentWelfareData(activeMinistryObj.id, activeMinistryObj.name || activeDept);
      if (!refreshed.error) {
        setMemberContributions(refreshed.contributions);
        setWelfareCampaigns(refreshed.campaigns);
      }
      setShowLaunchCampaignModal(false);
      setProposalSuccessToast(`Launched Dedicated Welfare Support Drive: "${result.data.title}"`);
      setTimeout(() => setProposalSuccessToast(null), 4000);
    } finally {
      setWelfareSaving(false);
    }
  };

  const handleSaveMemberContribution = async (e: React.FormEvent) => {
    e.preventDefault();
    setWelfareActionError(null);
    if (!activeMinistryObj?.id) {
      setWelfareActionError('Select a linked ministry record before recording contributions.');
      return;
    }
    const rosterMember = deptRoster.find(r => r.id === contribMemberId);
    if (!rosterMember || !contribAmount || Number(contribAmount) <= 0) {
      setWelfareActionError('Select a member from the ministry roster and enter a positive contribution amount.');
      return;
    }

    setWelfareSaving(true);
    try {
      const cardNumber = generateWelfareCardNumber(activeMinistryObj.name || activeDept, rosterMember.id);
      const result = await recordDepartmentWelfareContribution({
        ministry_id: activeMinistryObj.id,
        department_name: activeMinistryObj.name || activeDept,
        member_id: rosterMember.id,
        campaign_id: contribCategory === 'welfare' && contribCampaignId ? contribCampaignId : null,
        category: contribCategory,
        welfare_reason: contribCategory === 'welfare' ? contribWelfareReason : null,
        special_support_purpose:
          contribCategory === 'special_support'
            ? contribSpecialPurpose.trim() || 'Special Support Task'
            : null,
        period_month_year:
          contribCategory === 'monthly_dues' ? (contribMonthYear || selectedDuesCycle).trim() : null,
        amount: Number(contribAmount),
        currency_code: passbookCurrency,
        payment_method: contribPaymentMethod,
        transaction_ref: contribRef.trim() || null,
        notes: contribNotes.trim() || null,
        welfare_card_number: cardNumber
      });

      if (result.error || !result.data) {
        setWelfareActionError(result.error?.message || 'Unable to record contribution.');
        return;
      }

      const refreshed = await loadDepartmentWelfareData(activeMinistryObj.id, activeMinistryObj.name || activeDept);
      if (!refreshed.error) {
        setMemberContributions(refreshed.contributions);
        setWelfareCampaigns(refreshed.campaigns);
      }
      setShowRecordContribModal(false);
      setProposalSuccessToast(
        `Recorded ${passbookCurrency} ${result.data.amount.toLocaleString()} contribution for ${rosterMember.name}!`
      );
      setTimeout(() => setProposalSuccessToast(null), 4000);
    } finally {
      setWelfareSaving(false);
    }
  };

  const openRecordContribForMember = (member: any) => {
    setWelfareActionError(null);
    setContribCampaignId('');
    setContribMemberId(member.id);
    setContribMemberName(member.name);
    setContribCategory('welfare');
    setContribWelfareReason('marriage');
    setContribSpecialPurpose('');
    setContribMonthYear(selectedDuesCycle);
    setContribAmount('');
    setContribPaymentMethod('mobile_money');
    setContribRef('');
    setContribNotes('');
    setShowRecordContribModal(true);
  };

  const openViewWelfareCard = (member: any) => {
    setSelectedPassbookTarget({ id: member.id, name: member.name });
    setShowWelfareCardModal(true);
  };

  const passbookCurrency = getGivingConfig().currency_code || 'SLE';
  const passbookChurchName = `FaithConnect · ${getChurchProfile().name || 'Grace Cathedral'}`;
  const selectedPassbookDetail =
    showWelfareCardModal && selectedPassbookTarget
      ? getMemberPassbookDetails(
          selectedPassbookTarget.id,
          selectedPassbookTarget.name,
          activeDept,
          memberContributions,
          welfareCampaigns,
          {
            currency: passbookCurrency,
            currentCycle: selectedDuesCycle
          }
        )
      : null;

  // Enforce department console isolation for assigned Department Leaders
  useEffect(() => {
    if (!canSwitchDepts && activeDept !== userAssignedDept) {
      setActiveDept(userAssignedDept);
    }
  }, [profile, canSwitchDepts, userAssignedDept, activeDept]);

  // Department Local Income & Expense Ledger State
  const [deptLedgerRecords, setDeptLedgerRecords] = useState<DepartmentLedgerRecord[]>([]);
  const [showDeptRecordModal, setShowDeptRecordModal] = useState(false);
  const [deptRecordType, setDeptRecordType] = useState<'income' | 'expense'>('expense');
  const [deptRecordCategory, setDeptRecordCategory] = useState('Equipment Maintenance & Supplies');
  const [deptRecordDesc, setDeptRecordDesc] = useState('');
  const [deptRecordAmount, setDeptRecordAmount] = useState('');
  const [deptRecordVendor, setDeptRecordVendor] = useState('');
  const [deptRecordMethod, setDeptRecordMethod] = useState<'cash' | 'mobile_money' | 'bank_transfer'>('cash');
  const [deptRecordNotes, setDeptRecordNotes] = useState('');

  // Document Scanner Modal State
  const [showDocumentScanner, setShowDocumentScanner] = useState(false);
  const [scannedReceiptUrl, setScannedReceiptUrl] = useState<string | null>(null);
  const [inspectingReceiptUrl, setInspectingReceiptUrl] = useState<string | null>(null);
  const [scannerContext, setScannerContext] = useState<'reconciliation' | 'ledger'>('reconciliation');

  // Report Generator Modal State (Income & Expense Module)
  const [showReportGeneratorModal, setShowReportGeneratorModal] = useState(false);
  const [reportFilterType, setReportFilterType] = useState<'all' | 'income' | 'expense'>('all');
  const [reportDateRange, setReportDateRange] = useState<'all' | 'this_month' | 'this_quarter' | 'this_year'>('all');

  useEffect(() => {
    setDeptLedgerRecords(getDepartmentLedgerRecords(activeDept));
    const handleDeptUpd = (e: any) => {
      if (!e.detail || e.detail.department === activeDept) {
        setDeptLedgerRecords(getDepartmentLedgerRecords(activeDept));
      }
    };
    window.addEventListener('dept_ledger_updated', handleDeptUpd);
    return () => window.removeEventListener('dept_ledger_updated', handleDeptUpd);
  }, [activeDept]);
  
  const [requisitions, setRequisitions] = useState<DepartmentRequisition[]>([]);
  const [localRequisitionDrafts, setLocalRequisitionDrafts] = useState<DepartmentRequisition[]>(() => getRequisitions().filter(item => item.status === 'draft'));
  const [showProposalModal, setShowProposalModal] = useState(false);
  const [proposalSuccessToast, setProposalSuccessToast] = useState<string | null>(null);
  const [editingReqId, setEditingReqId] = useState<string | null>(null);
  const [editingReqNum, setEditingReqNum] = useState<string | null>(null);
  const [resubmittingRejectionContext, setResubmittingRejectionContext] = useState<{
    sourceNumber: string;
    reason: string | null;
  } | null>(null);

  // Proposal & Proforma Invoice Preview / Edit Modal State
  const [showProposalPreviewModal, setShowProposalPreviewModal] = useState(false);
  const [previewProposal, setPreviewProposal] = useState<DepartmentRequisition | null>(null);
  const [previewTab, setPreviewTab] = useState<'invoice' | 'edit'>('invoice');

  const handleSaveAndSubmitEditedProposal = async (updatedReq: DepartmentRequisition) => {
    const totalAmount = updatedReq.items.reduce((sum, item) => sum + (Number(item.quantity || 1) * Number(item.unit_price || 0)), 0);
    const finalReq: DepartmentRequisition = {
      ...updatedReq,
      requested_amount: totalAmount > 0 ? totalAmount : updatedReq.requested_amount,
      items: updatedReq.items.map(item => ({
        ...item,
        total_price: Number(item.quantity || 1) * Number(item.unit_price || 0)
      }))
    };

    setShowProposalPreviewModal(false);
    setShowProposalModal(false);
    setPreviewProposal(null);

    if (finalReq.status === 'draft') {
      const updatedDrafts = [finalReq, ...localRequisitionDrafts.filter(item => item.id !== finalReq.id)];
      setLocalRequisitionDrafts(updatedDrafts);
      saveRequisitions(updatedDrafts);
      setRequisitions(current => [finalReq, ...current.filter(item => item.id !== finalReq.id)]);
      setProposalSuccessToast(`Proposal saved locally as draft (${finalReq.requisition_number}). It has not been submitted for approval.`);
      setTimeout(() => setProposalSuccessToast(null), 6000);
      return;
    }

    try {
      const submitted = await submitRequisitionToDatabase(finalReq);
      setProposalSuccessToast(`Requisition ${submitted.requisition_number} submitted for the configured approval workflow.`);
    } catch (error: any) {
      setProposalSuccessToast(error?.message || 'Unable to submit the requisition.');
    }
    setTimeout(() => setProposalSuccessToast(null), 6000);
  };

  const handlePrintProformaInvoicePDF = (req: DepartmentRequisition) => {
    const printWin = window.open('', '_blank');
    if (!printWin) return;
    const cp = getChurchProfile();
    const totalAmount = req.items.reduce((s, i) => s + (i.total_price || (i.quantity * i.unit_price)), 0);

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>${cp.name} - Requisition Summary ${req.requisition_number}</title>
          <style>
            body { font-family: system-ui, -apple-system, sans-serif; padding: 40px; color: #0f172a; }
            .header { border-bottom: 3px solid #4338ca; padding-bottom: 15px; margin-bottom: 25px; display: flex; justify-content: space-between; align-items: flex-start; }
            .logo { font-size: 24px; font-weight: 900; color: #4338ca; }
            .sub { font-size: 11px; color: #64748b; font-weight: 600; margin-top: 2px; }
            .badge { display: inline-block; padding: 4px 10px; background: #e0e7ff; color: #3730a3; font-size: 10px; font-weight: 800; border-radius: 6px; text-transform: uppercase; }
            .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 25px; background: #f8fafc; padding: 15px; border-radius: 12px; font-size: 12px; border: 1px solid #e2e8f0; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 25px; font-size: 12px; }
            th { background: #f1f5f9; text-align: left; padding: 10px; font-size: 10px; text-transform: uppercase; color: #475569; border-bottom: 2px solid #cbd5e1; font-weight: 800; }
            td { padding: 10px; border-bottom: 1px solid #e2e8f0; }
            .total-box { text-align: right; font-size: 18px; font-weight: 900; color: #4338ca; padding: 15px; background: #e0e7ff; border-radius: 12px; margin-bottom: 30px; }
            .signatures { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 20px; margin-top: 50px; border-top: 2px dashed #cbd5e1; padding-top: 20px; font-size: 11px; }
            .sig-line { border-bottom: 1px solid #94a3b8; height: 35px; margin-bottom: 6px; }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <div class="logo">${cp.name.toUpperCase()}</div>
              <div class="sub">${req.department_name} • Department Funding Requisition</div>
              <div style="margin-top: 6px;"><span class="badge">Status: ${req.status.replace(/_/g, ' ').toUpperCase()} | Priority: ${req.priority.toUpperCase()}</span></div>
            </div>
            <div style="text-align: right;">
              <div class="sub">Invoice Ref: ${req.requisition_number}</div>
              <div class="sub">Date: ${new Date(req.created_at).toLocaleDateString()}</div>
              <div class="sub">Needed By: ${req.needed_by_date || 'Urgent'}</div>
            </div>
          </div>

          <h2 style="font-size: 16px; margin-bottom: 4px; font-weight: 900;">${req.title.toUpperCase()}</h2>
          <p style="font-size: 11px; color: #64748b; margin-top: 0; margin-bottom: 20px;">${req.description}</p>

          <div class="grid">
            <div>
              <strong style="color: #475569; font-size: 10px; text-transform: uppercase;">Applicant Leader:</strong><br/>
              <span style="font-weight: 800; color: #0f172a;">${req.applicant_name} (${req.applicant_role || 'Ministry Lead'})</span>
            </div>
            <div>
              <strong style="color: #475569; font-size: 10px; text-transform: uppercase;">Payment Status:</strong><br/>
              <span style="font-weight: 800; color: #0f172a;">Not created. Finance will arrange payment after approval.</span>
            </div>
          </div>

          <h3 style="font-size: 13px; margin-bottom: 10px; font-weight: 800;">Itemized Quotation Breakdown</h3>
          <table>
            <thead>
              <tr>
                <th>Item Name & Specifications</th>
                <th style="text-align: center;">Quantity</th>
                <th style="text-align: right;">Unit Price (${req.currency || 'SLE'})</th>
                <th style="text-align: right;">Line Total (${req.currency || 'SLE'})</th>
              </tr>
            </thead>
            <tbody>
              ${req.items.map(i => `
                <tr>
                  <td><strong>${i.item_name}</strong></td>
                  <td style="text-align: center;">${i.quantity}</td>
                  <td style="text-align: right; font-family: monospace;">${i.unit_price.toLocaleString()}</td>
                  <td style="text-align: right; font-weight: 900; font-family: monospace; color: #4338ca;">
                    ${(i.quantity * i.unit_price).toLocaleString()}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>

          <div class="total-box">
            TOTAL REQUESTED AMOUNT: ${req.currency || 'SLE'} ${totalAmount.toLocaleString()}
          </div>

          <div class="signatures">
            <div>
              <div class="sig-line"></div>
              <strong>Submitted By</strong><br/>
              ${req.applicant_name}
            </div>
            <div>
              <div class="sig-line"></div>
              <strong>Senior Pastor Authorization</strong><br/>
              Rev. Sarah Johnson
            </div>
            <div>
              <div class="sig-line"></div>
              <strong>Financial Officer Audit</strong><br/>
              Sahr Sesay (Financial Controller)
            </div>
          </div>

          <script>window.onload = function() { window.print(); }</script>
        </body>
      </html>
    `;

    printWin.document.write(html);
    printWin.document.close();
  };

  // Expenditure & Receipt Upload Modal State
  const [reconcileReq, setReconcileReq] = useState<DepartmentRequisition | null>(null);
  const [actualSpentInput, setActualSpentInput] = useState<string>('');
  const [receiptProofInput, setReceiptProofInput] = useState<string>('');
  const [receiptNotesInput, setReceiptNotesInput] = useState<string>('');

  const openReconcileModal = (req: DepartmentRequisition) => {
    setReconcileReq(req);
    setActualSpentInput(String(req.requested_amount));
    setReceiptProofInput(req.vendor_quote_url || 'Vendor_Tax_Receipt_Signed.pdf');
    setReceiptNotesInput(`Purchased ${req.title}. All items received and verified.`);
    setScannedReceiptUrl(null);
  };

  const handleConfirmReconciliation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reconcileReq) return;
    const spent = Number(actualSpentInput) || 0;
    const unspent = Math.max(0, reconcileReq.requested_amount - spent);

    const updated = requisitions.map(r => r.id === reconcileReq.id ? {
      ...r,
      status: 'reconciled' as const,
      actual_amount_spent: spent,
      unspent_balance_returned: unspent,
      receipt_proof_url: scannedReceiptUrl || receiptProofInput.trim() || 'Vendor_Tax_Receipt_Signed.pdf',
      receipt_notes: receiptNotesInput.trim(),
      reconciled_at: new Date().toISOString(),
      reconciled_by: profile ? `${profile.first_name} ${profile.last_name}` : 'Ministry Lead'
    } : r);

    setRequisitions(updated);
    saveRequisitions(updated);
    setReconcileReq(null);
    setScannedReceiptUrl(null);
    setProposalSuccessToast(`Receipt & Expenditure Report submitted for ${reconcileReq.requisition_number}! The Finance Officer has been notified to audit & settle in Good Standing.`);
    setTimeout(() => setProposalSuccessToast(null), 6000);
  };

  const handleSaveDeptRecord = (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptRecordAmount || Number(deptRecordAmount) <= 0) return;

    const newRecord: DepartmentLedgerRecord = {
      id: `drec-${Date.now()}`,
      department_name: activeDept,
      type: deptRecordType,
      category: deptRecordCategory,
      description: deptRecordDesc.trim() || `${deptRecordType.toUpperCase()} Entry`,
      amount: Number(deptRecordAmount),
      currency: 'SLE',
      date: new Date().toISOString(),
      recorded_by: profile ? `${profile.first_name} ${profile.last_name}` : 'Ministry Lead',
      vendor_name: deptRecordVendor.trim() || undefined,
      payment_method: deptRecordMethod,
      notes: deptRecordNotes.trim() || undefined,
      receipt_image_url: scannedReceiptUrl || undefined
    };

    saveDepartmentLedgerRecord(newRecord);
    setDeptLedgerRecords(getDepartmentLedgerRecords(activeDept));
    setShowDeptRecordModal(false);
    setDeptRecordDesc('');
    setDeptRecordAmount('');
    setDeptRecordVendor('');
    setDeptRecordNotes('');
    setScannedReceiptUrl(null);
    setProposalSuccessToast(`Department ${deptRecordType} entry of SLE ${Number(deptRecordAmount).toLocaleString()} recorded successfully!`);
    setTimeout(() => setProposalSuccessToast(null), 5000);
  };

  const handleGenerateDeptFinancialPDFReport = (
    deptName: string, 
    filterType: 'all' | 'income' | 'expense' = 'all', 
    dateRange: string = 'all'
  ) => {
    const printWin = window.open('', '_blank');
    if (!printWin) return;
    const cp = getChurchProfile();
    const summary = getDepartmentLedgerSummary(deptName);

    // Filter records based on selected filterType and dateRange
    let filteredRecords = summary.records;
    if (filterType === 'income') {
      filteredRecords = filteredRecords.filter(r => r.type === 'income');
    } else if (filterType === 'expense') {
      filteredRecords = filteredRecords.filter(r => r.type === 'expense');
    }

    const now = new Date();
    if (dateRange === 'this_month') {
      filteredRecords = filteredRecords.filter(r => {
        const d = new Date(r.date);
        return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
      });
    } else if (dateRange === 'this_quarter') {
      const q = Math.floor(now.getMonth() / 3);
      filteredRecords = filteredRecords.filter(r => {
        const d = new Date(r.date);
        return Math.floor(d.getMonth() / 3) === q && d.getFullYear() === now.getFullYear();
      });
    } else if (dateRange === 'this_year') {
      filteredRecords = filteredRecords.filter(r => new Date(r.date).getFullYear() === now.getFullYear());
    }

    const totalInc = filteredRecords.filter(r => r.type === 'income').reduce((s, r) => s + r.amount, 0);
    const totalExp = filteredRecords.filter(r => r.type === 'expense').reduce((s, r) => s + r.amount, 0);
    const netBal = totalInc - totalExp;

    const reportTitle = filterType === 'income' 
      ? 'DEPARTMENT INCOME & REVENUE STATEMENT' 
      : filterType === 'expense' 
      ? 'DEPARTMENT EXPENDITURE & EXPENSE REPORT' 
      : 'DEPARTMENT FINANCIAL OPERATIONS STATEMENT';

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>${cp.name} - ${deptName} ${reportTitle}</title>
          <style>
            body { font-family: system-ui, -apple-system, sans-serif; padding: 40px; color: #0f172a; }
            .header { border-bottom: 3px solid #1e1b4b; padding-bottom: 15px; margin-bottom: 25px; display: flex; justify-content: space-between; align-items: flex-start; }
            .logo { font-size: 22px; font-weight: 900; color: #1e1b4b; letter-spacing: -0.5px; }
            .sub { font-size: 11px; color: #64748b; font-weight: 600; margin-top: 2px; }
            .badge { display: inline-block; padding: 4px 10px; background: #e0e7ff; color: #3730a3; font-size: 10px; font-weight: 800; border-radius: 6px; text-transform: uppercase; }
            .grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 15px; margin-bottom: 25px; background: #f8fafc; padding: 15px; border-radius: 12px; font-size: 12px; border: 1px solid #e2e8f0; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 25px; font-size: 12px; }
            th { background: #f1f5f9; text-align: left; padding: 10px; font-size: 10px; text-transform: uppercase; color: #475569; border-bottom: 2px solid #cbd5e1; font-weight: 800; }
            td { padding: 10px; border-bottom: 1px solid #e2e8f0; }
            .signatures { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 20px; margin-top: 50px; border-top: 2px dashed #cbd5e1; padding-top: 20px; font-size: 11px; }
            .sig-line { border-bottom: 1px solid #94a3b8; height: 35px; margin-bottom: 6px; }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <div class="logo">${cp.name.toUpperCase()}</div>
              <div class="sub">${deptName} • Income & Expense Module Report</div>
              <div style="margin-top: 6px;"><span class="badge">Scope: ${filterType.toUpperCase()} | Period: ${dateRange.replace('_', ' ').toUpperCase()}</span></div>
            </div>
            <div style="text-align: right;">
              <div class="sub">Generated: ${new Date().toLocaleString()}</div>
              <div class="sub">Doc Ref: RPT-${Date.now().toString().slice(-6)}</div>
              <div class="sub">Currency: SLE</div>
            </div>
          </div>

          <h2 style="font-size: 16px; margin-bottom: 4px; font-weight: 900; color: #0f172a;">${reportTitle}</h2>
          <p style="font-size: 11px; color: #64748b; margin-top: 0; margin-bottom: 20px;">Official financial audit statement generated exclusively from the Department Income & Expense Ledger.</p>

          <div class="grid">
            <div>
              <strong style="color: #475569; font-size: 10px; text-transform: uppercase;">Total Income:</strong><br/>
              <span style="font-size: 16px; font-weight: 900; color: #059669;">SLE ${totalInc.toLocaleString()}</span>
            </div>
            <div>
              <strong style="color: #475569; font-size: 10px; text-transform: uppercase;">Total Expenses:</strong><br/>
              <span style="font-size: 16px; font-weight: 900; color: #e11d48;">SLE ${totalExp.toLocaleString()}</span>
            </div>
            <div>
              <strong style="color: #475569; font-size: 10px; text-transform: uppercase;">Net Operating Position:</strong><br/>
              <span style="font-size: 16px; font-weight: 900; color: ${netBal >= 0 ? '#4338ca' : '#e11d48'};">SLE ${netBal.toLocaleString()}</span>
            </div>
          </div>

          <h3 style="font-size: 13px; margin-bottom: 10px; font-weight: 800;">Itemized Income & Expense Ledger (${filteredRecords.length} Entries)</h3>
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Category & Description</th>
                <th>Vendor / Payer</th>
                <th>Payment Method</th>
                <th style="text-align: right;">Amount (SLE)</th>
              </tr>
            </thead>
            <tbody>
              ${filteredRecords.length === 0 ? `
                <tr><td colspan="6" style="text-align: center; color: #94a3b8; padding: 20px;">No transactions recorded for this selected scope and period.</td></tr>
              ` : filteredRecords.map(r => `
                <tr>
                  <td>${new Date(r.date).toLocaleDateString()}</td>
                  <td style="font-weight: 800; text-transform: uppercase; color: ${r.type === 'expense' ? '#e11d48' : '#059669'};">${r.type}</td>
                  <td><strong>${r.category}</strong><br/><span style="color: #64748b; font-size: 11px;">${r.description}</span></td>
                  <td>${r.vendor_name || 'Department Internal'}</td>
                  <td style="font-family: monospace; text-transform: uppercase; font-size: 10px; color: #64748b;">${r.payment_method ? r.payment_method.replace('_', ' ') : 'CASH'}</td>
                  <td style="text-align: right; font-weight: 900; color: ${r.type === 'expense' ? '#e11d48' : '#059669'}">
                    ${r.type === 'expense' ? '-' : '+'}${r.amount.toLocaleString()}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>

          <div class="signatures">
            <div>
              <div class="sig-line"></div>
              <strong>Department Leader Sign-off</strong><br/>
              ${profile ? `${profile.first_name} ${profile.last_name}` : 'Ministry Leader'}
            </div>
            <div>
              <div class="sig-line"></div>
              <strong>Finance Officer Verification</strong><br/>
              Sahr Sesay (Financial Controller)
            </div>
            <div>
              <div class="sig-line"></div>
              <strong>Senior Pastor Sign-off</strong><br/>
              Rev. Sarah Johnson
            </div>
          </div>

          <script>window.onload = function() { window.print(); }</script>
        </body>
      </html>
    `;

    printWin.document.write(html);
    printWin.document.close();
  };

  // Proposal Form State
  const [reqDept, setReqDept] = useState('Media & IT Ministry');
  const [reqApplicantName, setReqApplicantName] = useState(profile ? `${profile.first_name} ${profile.last_name}` : 'Ministry Leader');
  const [reqApplicantRole, setReqApplicantRole] = useState('Department Head');
  const [reqTitle, setReqTitle] = useState('');
  const [reqDesc, setReqDesc] = useState('');
  const [reqPriority, setReqPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('high');
  const [reqNeededDate, setReqNeededDate] = useState('');
  const [reqVendorQuote, setReqVendorQuote] = useState('');
  const [reqBaseCurrency, setReqBaseCurrency] = useState('SLE');
  const [reqOptionsLoading, setReqOptionsLoading] = useState(false);
  const [reqSubmitting, setReqSubmitting] = useState(false);
  const [reqSubmissionError, setReqSubmissionError] = useState<string | null>(null);
  const [reqDisbMethod, setReqDisbMethod] = useState<'bank_transfer' | 'mobile_money' | 'cash'>('bank_transfer');
  const [reqDisbInfo, setReqDisbInfo] = useState('');
  const [reqItems, setReqItems] = useState<{ item_name: string; quantity: number; unit_price: number }[]>([
    { item_name: 'Apple MacBook Pro M3 Max (Editing Station)', quantity: 2, unit_price: 12500 },
    { item_name: 'Sony FX3 4K Cinema Camera System', quantity: 1, unit_price: 8000 },
    { item_name: 'Heavy-Duty Fluid Head Tripod & SDI Cables', quantity: 2, unit_price: 1000 }
  ]);

  const [dbMinistries, setDbMinistries] = useState<Ministry[]>([]);
  const [pendingJoinRequests, setPendingJoinRequests] = useState<MinistryJoinRequest[]>([]);
  const [historyJoinRequests, setHistoryJoinRequests] = useState<MinistryJoinRequest[]>([]);
  const [joinRequestTab, setJoinRequestTab] = useState<'pending' | 'history'>('pending');
  const [reviewingJoinReq, setReviewingJoinReq] = useState<{
    mode: 'approve' | 'decline';
    req: MinistryJoinRequest;
  } | null>(null);
  const [reviewRoleTitle, setReviewRoleTitle] = useState('');
  const [reviewDuty, setReviewDuty] = useState('');
  const [reviewMemberStatus, setReviewMemberStatus] = useState<'active' | 'in_training' | 'on_leave'>('active');
  const [reviewNote, setReviewNote] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);

  const [notices, setNotices] = useState<any[]>([
    { id: 'n-1', dept: 'Media & IT Ministry', author: 'David Koroma', text: 'Multi-camera broadcast rehearsal for Easter Sunday streaming session on Friday 5 PM.', date: new Date().toISOString() },
    { id: 'n-2', dept: 'Voices of Grace Choir', author: 'Hannah Adams', text: 'Robes for Sunday 1st Service will be Royal Blue.', date: new Date(Date.now() - 86400000).toISOString() }
  ]);
  const [newNoticeText, setNewNoticeText] = useState('');

  useEffect(() => {
    getMinistriesList()
      .then(list => {
        setDbMinistries(list);
        if (
          !canSwitchDepts &&
          profile &&
          !(profile as any)?.assigned_department &&
          !(profile as any)?.department_name
        ) {
          const fullName = `${profile.first_name || ''} ${profile.last_name || ''}`.trim().toLowerCase();
          const ledMinistry = list.find(
            m =>
              (m.leader_id && m.leader_id === profile.id) ||
              (fullName && (m.leader_name || '').trim().toLowerCase() === fullName)
          );
          if (ledMinistry?.name) {
            setActiveDept(ledMinistry.name);
          }
        }
      })
      .catch(err => {
        console.error('Unable to load ministries for Leader Console:', err);
      });
  }, [canSwitchDepts, profile?.id]);

  const findMatchingMinistry = (list: Ministry[], deptName: string): Ministry | undefined => {
    const clean = (deptName || '').trim().toLowerCase();
    if (!clean || list.length === 0) return undefined;
    const exact = list.find(m => m.name.trim().toLowerCase() === clean);
    if (exact) return exact;
    const keywords = ['media', 'choir', 'voices', 'youth', 'children', 'usher', 'hospitality', 'prayer', 'women', 'men'];
    const matchedKeyword = keywords.find(k => clean.includes(k));
    if (matchedKeyword) {
      return list.find(m => m.name.toLowerCase().includes(matchedKeyword));
    }
    return undefined;
  };

  const activeMinistryObj = findMatchingMinistry(dbMinistries, activeDept);

  useEffect(() => {
    const syncDeptNotifications = () => {
      setDeptNotifications(getDepartmentNotifications(activeDept, activeMinistryObj?.name));
    };
    syncDeptNotifications();
    window.addEventListener('dept_notification_sent', syncDeptNotifications);
    window.addEventListener(DEPT_WELFARE_UPDATED_EVENT, syncDeptNotifications);
    window.addEventListener(MINISTRY_JOIN_REQUESTS_UPDATED_EVENT, syncDeptNotifications);
    return () => {
      window.removeEventListener('dept_notification_sent', syncDeptNotifications);
      window.removeEventListener(DEPT_WELFARE_UPDATED_EVENT, syncDeptNotifications);
      window.removeEventListener(MINISTRY_JOIN_REQUESTS_UPDATED_EVENT, syncDeptNotifications);
    };
  }, [activeDept, activeMinistryObj?.id, activeMinistryObj?.name]);

  // Load department welfare campaigns and contributions from protected database APIs
  useEffect(() => {
    let cancelled = false;
    const loadWelfare = async () => {
      if (!activeMinistryObj?.id) {
        setMemberContributions([]);
        setWelfareCampaigns([]);
        setWelfareActionError(null);
        setWelfareLoading(false);
        return;
      }
      setWelfareLoading(true);
      setWelfareActionError(null);
      const res = await loadDepartmentWelfareData(activeMinistryObj.id, activeMinistryObj.name || activeDept);
      if (cancelled) return;
      if (res.error) {
        setMemberContributions([]);
        setWelfareCampaigns([]);
        setWelfareActionError(res.error.message);
      } else {
        setMemberContributions(res.contributions);
        setWelfareCampaigns(res.campaigns);
      }
      setWelfareLoading(false);
    };

    void loadWelfare();
    const handleWelfareUpd = (e: Event) => {
      const detail = (e as CustomEvent<{ ministry_id?: string; department?: string }>).detail;
      if (!detail || detail.ministry_id === activeMinistryObj?.id || detail.department === activeDept) {
        void loadWelfare();
      }
    };
    window.addEventListener(DEPT_WELFARE_UPDATED_EVENT, handleWelfareUpd);
    return () => {
      cancelled = true;
      window.removeEventListener(DEPT_WELFARE_UPDATED_EVENT, handleWelfareUpd);
    };
  }, [activeDept, activeMinistryObj?.id, activeMinistryObj?.name]);

  // Department Roster State — strictly sourced from canonical `ministry_members` + `profiles`
  const [deptRoster, setDeptRoster] = useState<any[]>([]);
  const [rosterActionError, setRosterActionError] = useState<string | null>(null);

  const formatRosterStatusLabel = (status: string): 'Active' | 'On Leave' | 'In Training' => {
    if (status === 'on_leave' || status === 'On Leave') return 'On Leave';
    if (status === 'in_training' || status === 'In Training') return 'In Training';
    return 'Active';
  };

  const loadSyncedDeptRoster = async () => {
    if (!activeMinistryObj?.id) {
      setDeptRoster([]);
      return;
    }
    try {
      setRosterActionError(null);
      const persisted = await getMinistryRoster(activeMinistryObj.id);
      const mappedPersisted = persisted
        .filter(entry => entry.status !== 'inactive')
        .map(entry => ({
          id: entry.member_id,
          assignment_id: entry.id,
          member_id: entry.member_id,
          name: `${entry.member.first_name} ${entry.member.last_name}`.trim(),
          role: entry.role_title,
          status: formatRosterStatusLabel(entry.status),
          duty: entry.duty || 'Department Member',
          email: entry.member.email || '',
          phone: entry.member.phone || '',
          branch_id: entry.member.branch_id,
          membership_status: entry.member.membership_status || 'active',
          portal_enabled: hasPortalAccess(entry.member),
          joined_date: (entry.joined_at || '').slice(0, 10)
        }));
      setDeptRoster(mappedPersisted);
    } catch (err: any) {
      console.error('Unable to load ministry_members roster:', err);
      setRosterActionError(err?.message || 'Unable to load the department roster from the database.');
      setDeptRoster([]);
    }
  };

  useEffect(() => {
    loadSyncedDeptRoster();
  }, [activeDept, activeMinistryObj?.id]);

  const refreshPendingJoinRequests = async (isCancelled?: () => boolean) => {
    try {
      const allForDept = await getJoinRequestsForMinistry({
        ministryId: activeMinistryObj?.id,
        ministryName: activeDept,
        status: 'all'
      });
      if (isCancelled?.()) return;
      setPendingJoinRequests(allForDept.filter(r => r.status === 'pending'));
      setHistoryJoinRequests(allForDept.filter(r => r.status !== 'pending'));
    } catch (err) {
      if (isCancelled?.()) return;
      console.error('Unable to load ministry join requests:', err);
      setPendingJoinRequests([]);
      setHistoryJoinRequests([]);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const isCancelled = () => cancelled;
    void refreshPendingJoinRequests(isCancelled);
    const handleReqUpdate = () => {
      void refreshPendingJoinRequests(isCancelled);
      void loadSyncedDeptRoster();
    };
    window.addEventListener(MINISTRY_JOIN_REQUESTS_UPDATED_EVENT, handleReqUpdate);
    window.addEventListener('storage', handleReqUpdate);
    return () => {
      cancelled = true;
      window.removeEventListener(MINISTRY_JOIN_REQUESTS_UPDATED_EVENT, handleReqUpdate);
      window.removeEventListener('storage', handleReqUpdate);
    };
  }, [activeDept, activeMinistryObj?.id]);

  useEffect(() => {
    if (!reviewingJoinReq) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !reviewSubmitting) {
        setReviewingJoinReq(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [reviewingJoinReq, reviewSubmitting]);

  // View Member Modal state
  const [viewingRosterMember, setViewingRosterMember] = useState<any | null>(null);

  // Edit Member Modal state
  const [editingRosterMember, setEditingRosterMember] = useState<any | null>(null);
  const [editRosterName, setEditRosterName] = useState('');
  const [editRosterRole, setEditRosterRole] = useState('');
  const [editRosterDuty, setEditRosterDuty] = useState('');
  const [editRosterStatus, setEditRosterStatus] = useState<'Active' | 'On Leave' | 'In Training'>('Active');
  const [editRosterEmail, setEditRosterEmail] = useState('');
  const [editRosterPhone, setEditRosterPhone] = useState('');
  const [editRosterError, setEditRosterError] = useState<string | null>(null);

  // Add/Appoint Member Modal state
  const [showAddRosterModal, setShowAddRosterModal] = useState(false);
  const [addRosterName, setAddRosterName] = useState('');
  const [addRosterRole, setAddRosterRole] = useState('');
  const [addRosterDuty, setAddRosterDuty] = useState('');
  const [addRosterStatus, setAddRosterStatus] = useState<'Active' | 'On Leave' | 'In Training'>('Active');
  const [addRosterEmail, setAddRosterEmail] = useState('');
  const [addRosterPhone, setAddRosterPhone] = useState('');
  const [addRosterError, setAddRosterError] = useState<string | null>(null);

  // Registered Congregation Members Directory
  const [congregationMembers, setCongregationMembers] = useState<Profile[]>([]);
  const [selectedCongregationMemberId, setSelectedCongregationMemberId] = useState('');

  useEffect(() => {
    let isMounted = true;
    getMembers()
      .then(data => {
        if (isMounted) setCongregationMembers(data);
      })
      .catch(error => {
        console.error('Unable to load church membership records:', error);
        if (isMounted) setCongregationMembers([]);
      });
    return () => { isMounted = false; };
  }, []);

  const eligibleCongregationMembers = congregationMembers.filter(
    member =>
      isMemberEligibleForRoster(member) &&
      isMemberCompatibleWithMinistryBranch(member, activeMinistryObj) &&
      !deptRoster.some(entry => entry.member_id === member.id)
  );

  const openEditRosterMember = (member: any) => {
    setEditRosterError(null);
    setEditingRosterMember(member);
    setEditRosterName(member.name || '');
    setEditRosterRole(member.role || '');
    setEditRosterDuty(member.duty || '');
    setEditRosterStatus(member.status || 'Active');
    setEditRosterEmail(member.email || '');
    setEditRosterPhone(member.phone || '');
  };

  const mapUiStatusToDb = (status: 'Active' | 'On Leave' | 'In Training'): 'active' | 'on_leave' | 'in_training' => {
    if (status === 'On Leave') return 'on_leave';
    if (status === 'In Training') return 'in_training';
    return 'active';
  };

  const handleSaveRosterEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRosterMember) return;
    if (!editingRosterMember.assignment_id) {
      setEditRosterError('This roster entry is missing its persisted assignment identifier.');
      return;
    }

    setEditRosterError(null);
    try {
      await updateMinistryMember(editingRosterMember.assignment_id, {
        role_title: editRosterRole.trim() || 'Team Member',
        duty: editRosterDuty.trim() || 'Sunday Duty',
        status: mapUiStatusToDb(editRosterStatus)
      });
      await loadSyncedDeptRoster();
      window.dispatchEvent(new CustomEvent(MINISTRY_JOIN_REQUESTS_UPDATED_EVENT));
      setEditingRosterMember(null);
      setProposalSuccessToast(`Updated roster role & details for ${editRosterName.trim() || editingRosterMember.name}`);
      setTimeout(() => setProposalSuccessToast(null), 4000);
    } catch (err: any) {
      setEditRosterError(err?.message || 'Unable to update this ministry roster assignment.');
    }
  };

  // Delete Member Modal state
  const [deletingRosterMember, setDeletingRosterMember] = useState<any | null>(null);

  const handleDeleteRosterMember = (member: any) => {
    setRosterActionError(null);
    setDeletingRosterMember(member);
  };

  const confirmDeleteRosterMember = async () => {
    if (!deletingRosterMember) return;
    const memberId = deletingRosterMember.id;
    const memberName = deletingRosterMember.name;
    if (!deletingRosterMember.assignment_id) {
      setRosterActionError('Cannot remove an unpersisted roster item.');
      setDeletingRosterMember(null);
      return;
    }

    try {
      await removeMinistryMember(deletingRosterMember.assignment_id);
      await loadSyncedDeptRoster();
      window.dispatchEvent(new CustomEvent(MINISTRY_JOIN_REQUESTS_UPDATED_EVENT));
      if (viewingRosterMember?.id === memberId) setViewingRosterMember(null);
      if (editingRosterMember?.id === memberId) setEditingRosterMember(null);
      setDeletingRosterMember(null);
      setProposalSuccessToast(`Removed ${memberName} from ${activeDept} roster.`);
      setTimeout(() => setProposalSuccessToast(null), 4000);
    } catch (err: any) {
      setRosterActionError(err?.message || `Unable to remove ${memberName} from ${activeDept}.`);
      setDeletingRosterMember(null);
    }
  };

  const openAddRosterModal = () => {
    setAddRosterError(null);
    setSelectedCongregationMemberId('');
    setAddRosterName('');
    setAddRosterRole('');
    setAddRosterDuty('');
    setAddRosterStatus('Active');
    setAddRosterEmail('');
    setAddRosterPhone('');
    setShowAddRosterModal(true);
  };

  const handleAddRosterMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddRosterError(null);

    if (!activeMinistryObj?.id) {
      setAddRosterError('No active ministry record matches this department yet. Create or select a ministry in Admin first.');
      return;
    }
    if (!selectedCongregationMemberId) {
      setAddRosterError('Select a registered church member from the Member Directory.');
      return;
    }

    const chosenMember = congregationMembers.find(p => p.id === selectedCongregationMemberId);
    if (!chosenMember || !isMemberEligibleForRoster(chosenMember)) {
      setAddRosterError('Only active congregation members can be appointed to a ministry roster.');
      return;
    }
    if (!isMemberCompatibleWithMinistryBranch(chosenMember, activeMinistryObj)) {
      setAddRosterError('This member belongs to a different branch than the selected ministry.');
      return;
    }

    const roleTitle = addRosterRole.trim() || 'Team Member';
    const dutyText = addRosterDuty.trim() || 'General Ministry Duty';

    try {
      await addMinistryMember({
        ministry_id: activeMinistryObj.id,
        member_id: chosenMember.id,
        role_title: roleTitle,
        duty: dutyText,
        status: mapUiStatusToDb(addRosterStatus),
        created_by: profile?.id
      });
      await loadSyncedDeptRoster();
      window.dispatchEvent(new CustomEvent(MINISTRY_JOIN_REQUESTS_UPDATED_EVENT));
      setShowAddRosterModal(false);
      setProposalSuccessToast(`Appointed ${chosenMember.first_name} ${chosenMember.last_name} as ${roleTitle} in ${activeDept}!`);
      setTimeout(() => setProposalSuccessToast(null), 4000);
    } catch (err: any) {
      setAddRosterError(err?.message || 'Unable to appoint this church member to the ministry roster.');
    }
  };

  const reloadReqs = async () => {
    const branchId = profile?.branch_id;
    if (!branchId) {
      setRequisitions(localRequisitionDrafts);
      return;
    }
    const result = await getDatabaseRequisitions(branchId);
    if (result.error) {
      setProposalSuccessToast(result.error.message);
      setRequisitions(localRequisitionDrafts);
      return;
    }
    setRequisitions([...(result.data || []), ...localRequisitionDrafts]);
  };

  useEffect(() => {
    void reloadReqs();
    const handleUpd = () => { void reloadReqs(); };
    window.addEventListener('requisitions_updated', handleUpd);
    return () => window.removeEventListener('requisitions_updated', handleUpd);
  }, [profile?.branch_id, activeMinistryObj?.id, localRequisitionDrafts]);

  if (!isLeaderOrStaff) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center max-w-xl mx-auto my-12 space-y-4 shadow-sm">
        <div className="w-16 h-16 bg-amber-100 text-amber-600 rounded-2xl flex items-center justify-center mx-auto">
          <ShieldAlert size={36} />
        </div>
        <h2 className="text-2xl font-black text-slate-900">Ministry Leader Access Only</h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          The Leader Console is reserved for Grace Cathedral Department Leaders and Church Workers. As a congregation member, you can express interest in serving on the Ministries & Teams page!
        </p>
        <div className="pt-2 flex flex-col sm:flex-row gap-3 justify-center">
          <button
            type="button"
            onClick={() => navigate('/portal/ministries')}
            className="px-5 py-2.5 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 transition-colors cursor-pointer"
          >
            Explore Ministries & Join
          </button>
          <button
            type="button"
            onClick={() => navigate('/portal')}
            className="px-5 py-2.5 bg-slate-100 text-slate-700 rounded-xl text-xs font-bold hover:bg-slate-200 transition-colors cursor-pointer"
          >
            Return to Overview
          </button>
        </div>
      </div>
    );
  }

  const openApproveJoinModal = (req: MinistryJoinRequest) => {
    const firstPreferred =
      req.preferred_roles.find(r => r && !r.toLowerCase().startsWith('open to')) || 'Team Member';
    setReviewRoleTitle(firstPreferred);
    setReviewDuty(req.availability || 'Sunday & Ministry Service Duty');
    setReviewMemberStatus('active');
    setReviewNote('');
    setReviewingJoinReq({ mode: 'approve', req });
  };

  const openDeclineJoinModal = (req: MinistryJoinRequest) => {
    setReviewNote('');
    setReviewingJoinReq({ mode: 'decline', req });
  };

  const handleConfirmJoinReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingJoinReq) return;
    setReviewSubmitting(true);
    try {
      if (reviewingJoinReq.mode === 'approve') {
        const result = await approveMinistryJoinRequest({
          requestId: reviewingJoinReq.req.id,
          reviewerProfile: profile,
          roleTitle: reviewRoleTitle,
          duty: reviewDuty,
          memberStatus: reviewMemberStatus,
          reviewNote
        });
        await loadSyncedDeptRoster();
        await refreshPendingJoinRequests();
        setProposalSuccessToast(
          `Approved ${reviewingJoinReq.req.applicant_name} as ${result.request.assigned_role_title} in ${reviewingJoinReq.req.ministry_name} and sent notification!`
        );
      } else {
        await declineMinistryJoinRequest({
          requestId: reviewingJoinReq.req.id,
          reviewerProfile: profile,
          reviewNote
        });
        await refreshPendingJoinRequests();
        setProposalSuccessToast(
          `Updated request for ${reviewingJoinReq.req.applicant_name} and sent notification.`
        );
      }
      setReviewingJoinReq(null);
      setTimeout(() => setProposalSuccessToast(null), 5000);
    } catch (err: any) {
      setProposalSuccessToast(err?.message || 'Unable to process join request.');
      setTimeout(() => setProposalSuccessToast(null), 5000);
    } finally {
      setReviewSubmitting(false);
    }
  };

  const handleReopenJoinRequest = async (req: MinistryJoinRequest) => {
    try {
      await reopenMinistryJoinRequest(req.id, profile);
      await refreshPendingJoinRequests();
      setJoinRequestTab('pending');
      setProposalSuccessToast(`Re-opened ${req.applicant_name}'s request for review.`);
      setTimeout(() => setProposalSuccessToast(null), 4000);
    } catch (err: any) {
      setProposalSuccessToast(err?.message || 'Could not re-open request.');
      setTimeout(() => setProposalSuccessToast(null), 4000);
    }
  };

  const handleAddNotice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNoticeText.trim()) return;
    setNotices(prev => [
      {
        id: `n_${Date.now()}`,
        dept: activeDept,
        author: `${profile?.first_name} ${profile?.last_name}`,
        text: newNoticeText.trim(),
        date: new Date().toISOString()
      },
      ...prev
    ]);
    setNewNoticeText('');
  };

  // Proposal Form Helpers & Submission Actions

  const openNewProposalModal = () => {
    if (!canLeader('submit_requisitions')) {
      setProposalSuccessToast('Your account does not have permission to submit department requisitions.');
      return;
    }
    if (!profile?.branch_id || !activeMinistryObj?.id) {
      setProposalSuccessToast('Your account must be linked to an active branch ministry before submitting a requisition.');
      return;
    }
    setReqSubmissionError(null);
    setEditingReqId(null);
    setEditingReqNum(null);
    setResubmittingRejectionContext(null);
    setReqBaseCurrency('SLE');
    setReqDept(activeDept);
    setReqApplicantName(profile ? `${profile.first_name} ${profile.last_name}` : 'Ministry Leader');
    setReqApplicantRole('Department Head');
    setReqTitle('');
    setReqDesc('');
    setReqPriority('high');
    setReqNeededDate('');
    setReqVendorQuote('');
    setReqDisbMethod('bank_transfer');
    setReqDisbInfo('');
    setReqItems([
      { item_name: 'Equipment / Service Quotation Item', quantity: 1, unit_price: 1500 }
    ]);
    setShowProposalModal(true);
    if (profile?.branch_id && activeMinistryObj?.id) {
      setReqOptionsLoading(true);
      void getDepartmentRequisitionSubmissionOptions(profile.branch_id, activeMinistryObj.id)
        .then(result => {
          if (result.error || !result.data) setProposalSuccessToast(result.error?.message || 'Unable to load requisition currency options.');
          else setReqBaseCurrency(result.data.base_currency_code);
        })
        .finally(() => setReqOptionsLoading(false));
    }
  };

  const handleEditExistingProposal = (req: DepartmentRequisition) => {
    setEditingReqId(req.id);
    setEditingReqNum(req.requisition_number);
    setResubmittingRejectionContext(null);
    setReqDept(req.department_name);
    setReqApplicantName(req.applicant_name);
    setReqApplicantRole(req.applicant_role || 'Ministry Lead');
    setReqTitle(req.title);
    setReqDesc(req.description || '');
    setReqPriority(req.priority);
    setReqNeededDate(req.needed_by_date || '');
    setReqVendorQuote(req.vendor_quote_url || '');
    setReqDisbMethod(req.disbursement_method || 'bank_transfer');
    setReqDisbInfo(req.disbursement_account_info || '');
    setReqBaseCurrency(req.currency || 'SLE');
    setReqItems(req.items.map(i => ({ item_name: i.item_name, quantity: i.quantity, unit_price: i.unit_price })));
    setShowProposalModal(true);
  };

  const handleResubmitRejectedProposal = (req: DepartmentRequisition) => {
    setEditingReqId(null);
    setEditingReqNum(null);
    setResubmittingRejectionContext({
      sourceNumber: req.requisition_number,
      reason: getRequisitionRejectionReason(req)
    });
    setReqDept(req.department_name);
    setReqApplicantName(req.applicant_name);
    setReqApplicantRole(req.applicant_role || 'Ministry Lead');
    setReqTitle(req.title);
    setReqDesc(req.description || '');
    setReqPriority(req.priority);
    setReqNeededDate(req.needed_by_date || '');
    setReqVendorQuote(req.vendor_quote_reference || req.vendor_quote_url || '');
    setReqDisbMethod(req.disbursement_method || 'bank_transfer');
    setReqDisbInfo(req.disbursement_account_info || '');
    setReqBaseCurrency(req.currency || 'SLE');
    setReqItems(
      req.items.length > 0
        ? req.items.map(i => ({ item_name: i.item_name, quantity: i.quantity, unit_price: i.unit_price }))
        : [{ item_name: 'Equipment / Service Quotation Item', quantity: 1, unit_price: req.requested_amount || 0 }]
    );
    setShowProposalModal(true);
    if (profile?.branch_id && activeMinistryObj?.id) {
      setReqOptionsLoading(true);
      void getDepartmentRequisitionSubmissionOptions(profile.branch_id, activeMinistryObj.id)
        .then(result => {
          if (!result.error && result.data) {
            setReqBaseCurrency(result.data.base_currency_code);
          }
        })
        .finally(() => setReqOptionsLoading(false));
    }
  };

  const submitRequisitionToDatabase = async (requisition: DepartmentRequisition) => {
    if (!canLeader('submit_requisitions')) {
      throw new Error('Your account does not have permission to submit department requisitions.');
    }
    if (!profile?.branch_id || !activeMinistryObj?.id) {
      throw new Error('Your account must be linked to an active branch ministry before submitting a requisition.');
    }
    const options = await getDepartmentRequisitionSubmissionOptions(profile.branch_id, activeMinistryObj.id);
    if (options.error || !options.data) {
      throw new Error(options.error?.message || 'Unable to load requisition submission options.');
    }
    if (options.data.branch_id !== profile.branch_id || options.data.ministry_id !== activeMinistryObj.id ||
        options.data.ministry_name !== activeMinistryObj.name) {
      throw new Error('The selected ministry does not match the authorized branch submission options. Reopen the form and try again.');
    }
    if (requisition.department_name && requisition.department_name !== options.data.ministry_name) {
      throw new Error('The proposal department changed. Reopen the requisition under the correct ministry before submitting it.');
    }
    const currencyCode = options.data.base_currency_code;
    if (requisition.currency && requisition.currency !== currencyCode) {
      throw new Error(`The church base currency is now ${currencyCode}. Reopen the requisition before submitting it.`);
    }
    if (!currencyCode || !options.data.currencies.includes(currencyCode)) {
      throw new Error('The church base currency is not active. Ask Finance to correct the currency configuration.');
    }
    const result = await submitDatabaseRequisition({
      branchId: profile.branch_id,
      ministryId: activeMinistryObj.id,
      title: requisition.title,
      description: requisition.description,
      requestedAmount: requisition.requested_amount,
      currencyCode,
      exchangeRateToBase: 1,
      priority: requisition.priority,
      neededByDate: requisition.needed_by_date,
      vendorQuoteReference: requisition.vendor_quote_reference || requisition.vendor_quote_url,
      items: requisition.items.map(item => ({
        item_name: item.item_name,
        quantity: Number(item.quantity),
        unit_price: Number(item.unit_price)
      }))
    });
    if (result.error || !result.data) {
      throw new Error(result.error?.message || 'Requisition submission did not return a confirmation.');
    }
    const remainingDrafts = localRequisitionDrafts.filter(item => item.id !== requisition.id);
    setLocalRequisitionDrafts(remainingDrafts);
    saveRequisitions(remainingDrafts);
    await reloadReqs();
    return result.data;
  };

  // Requisition Proposal Handlers
  const handleAddReqItemRow = () => {
    setReqItems(prev => [...prev, { item_name: '', quantity: 1, unit_price: 0 }]);
  };

  const handleRemoveReqItemRow = (index: number) => {
    setReqItems(prev => prev.filter((_, idx) => idx !== index));
  };

  const handleUpdateReqItemRow = (index: number, field: string, val: any) => {
    setReqItems(prev => prev.map((item, idx) => idx === index ? { ...item, [field]: val } : item));
  };

  const handleSaveFundingProposal = async (isDraft: boolean) => {
    if (!reqTitle.trim() || reqSubmitting || (!isDraft && reqOptionsLoading)) return;
    if (!isDraft && !canLeader('submit_requisitions')) {
      setReqSubmissionError('Your account does not have permission to submit department requisitions.');
      return;
    }
    if (!isDraft && (!profile?.branch_id || !activeMinistryObj?.id)) {
      setReqSubmissionError('Your account must be linked to an active branch ministry before submitting a requisition.');
      return;
    }

    const formattedItems: RequisitionItem[] = reqItems.map((item, idx) => ({
      id: `item-${Date.now()}-${idx}`,
      item_name: String(item.item_name || '').trim(),
      quantity: Number(item.quantity),
      unit_price: Number(item.unit_price),
      total_price: Number(item.quantity) * Number(item.unit_price)
    }));
    if (formattedItems.length === 0 || formattedItems.some(item =>
      !item.item_name || !Number.isFinite(item.quantity) || item.quantity <= 0 ||
      !Number.isFinite(item.unit_price) || item.unit_price < 0
    )) {
      setReqSubmissionError('Add at least one valid item with a description, positive quantity and non-negative unit price.');
      return;
    }
    const totalReqAmount = formattedItems.reduce((sum, item) => sum + item.total_price, 0);
    if (!Number.isFinite(totalReqAmount) || totalReqAmount <= 0) {
      setReqSubmissionError('The total requisition amount must be greater than zero.');
      return;
    }
    if (!reqBaseCurrency || reqOptionsLoading) {
      setReqSubmissionError('Wait for the branch currency configuration to finish loading before submitting.');
      return;
    }

    const targetReq: DepartmentRequisition = {
      id: editingReqId || `req-${Date.now()}`,
      requisition_number: editingReqNum || 'New requisition',
      department_name: activeMinistryObj?.name || reqDept,
      applicant_name: `${profile?.first_name || ''} ${profile?.last_name || ''}`.trim(),
      applicant_role: reqApplicantRole.trim() || 'Ministry Leader',
      title: reqTitle.trim(),
      description: reqDesc.trim(),
      requested_amount: totalReqAmount,
      currency: reqBaseCurrency,
      priority: reqPriority,
      status: isDraft ? 'draft' : 'pending_approval',
      created_at: new Date().toISOString(),
      needed_by_date: reqNeededDate || new Date(Date.now() + 86400000 * 14).toISOString().slice(0, 10),
      vendor_quote_url: reqVendorQuote.trim() || undefined,
      items: formattedItems
    };

    setReqSubmissionError(null);
    if (isDraft) {
      const updatedDrafts = [targetReq, ...localRequisitionDrafts.filter(item => item.id !== targetReq.id)];
      setLocalRequisitionDrafts(updatedDrafts);
      saveRequisitions(updatedDrafts);
      setRequisitions(current => [targetReq, ...current.filter(item => item.id !== targetReq.id)]);
      setShowProposalModal(false);
      setEditingReqId(null);
      setEditingReqNum(null);
      setReqTitle('');
      setReqDesc('');
      setReqVendorQuote('');
      setReqDisbInfo('');
      setProposalSuccessToast(`Proposal saved locally as draft (${targetReq.requisition_number}). It has not been submitted for approval.`);
      setTimeout(() => setProposalSuccessToast(null), 6000);
      return;
    }

    setReqSubmitting(true);
    try {
      const submitted = await submitRequisitionToDatabase(targetReq);
      setShowProposalModal(false);
      setEditingReqId(null);
      setEditingReqNum(null);
      setReqTitle('');
      setReqDesc('');
      setReqVendorQuote('');
      setReqDisbInfo('');
      setProposalSuccessToast(`Requisition ${submitted.requisition_number} submitted for the configured approval workflow.`);
      setTimeout(() => setProposalSuccessToast(null), 6000);
    } catch (error: any) {
      setReqSubmissionError(error?.message || 'Unable to submit the requisition. Your entered details have been kept so you can retry.');
    } finally {
      setReqSubmitting(false);
    }
  };

  const handlePromoteDraftToSubmit = async (reqId: string) => {
    const target = localRequisitionDrafts.find(item => item.id === reqId);
    if (!target) return;
    try {
      const submitted = await submitRequisitionToDatabase(target);
      setProposalSuccessToast(`Draft ${submitted.requisition_number} submitted for the configured approval workflow.`);
    } catch (error: any) {
      setProposalSuccessToast(error?.message || 'Unable to submit the draft requisition.');
    }
    setTimeout(() => setProposalSuccessToast(null), 6000);
  };

  const handleDeleteProposal = (reqId: string) => {
    const updatedDrafts = localRequisitionDrafts.filter(item => item.id !== reqId);
    setLocalRequisitionDrafts(updatedDrafts);
    saveRequisitions(updatedDrafts);
    setRequisitions(current => current.filter(item => item.id !== reqId));
    setProposalSuccessToast('Draft proposal removed.');
    setTimeout(() => setProposalSuccessToast(null), 4000);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 flex items-center gap-1">
              <Award size={12} className="text-amber-700" />
              Department Leader Console
            </span>
            <span className="text-xs text-slate-400 font-semibold">• {leaderSubtle} Ministry Hub</span>
          </div>
          <h1 className="text-3xl font-black text-slate-900 tracking-tight">Ministry Leader Console</h1>
          <p className="text-slate-500 text-sm mt-0.5">
            Submit equipment funding proposals directly to finance, manage volunteer rosters, and post team announcements.
          </p>
        </div>

        {/* Action Button & Dept Selector / Restrict Badge */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={openAddRosterModal}
            className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold rounded-xl text-xs shadow-md shadow-indigo-100 flex items-center gap-2 cursor-pointer transition-all shrink-0"
          >
            <UserPlus size={16} /> {
              (() => {
                const lower = (activeDept || '').toLowerCase();
                const isSocial = lower.includes('youth') || lower.includes('women') || lower.includes('men') || lower.includes('children') || lower.includes('fellowship') || lower.includes('social');
                return isSocial ? 'Add Member' : 'Add Volunteer';
              })()
            }
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowInAppNotifModal(true)}
              className="relative p-2 sm:px-3 sm:py-2 bg-purple-50 hover:bg-purple-100 border border-purple-200 text-purple-900 rounded-xl font-extrabold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs transition-all"
              title="View Department Notifications & Join Requests"
            >
              <Bell size={15} className="text-purple-700 shrink-0" />
              <span className="hidden sm:inline font-bold">Notifications</span>
              {deptNotifications.filter(n => !n.is_read).length > 0 && (
                <span className="w-5 h-5 bg-rose-500 text-white rounded-full text-[10px] font-black flex items-center justify-center animate-pulse">
                  {deptNotifications.filter(n => !n.is_read).length}
                </span>
              )}
            </button>

            {canSwitchDepts ? (
              <div className="flex items-center gap-2 bg-slate-50 p-1.5 rounded-xl border border-slate-200">
                <span className="text-[10px] font-black uppercase text-indigo-700 tracking-wider px-2 flex items-center gap-1 shrink-0">
                  👑 Admin Access:
                </span>
                <select 
                  value={activeDept}
                  onChange={(e) => {
                    setActiveDept(e.target.value);
                    setReqDept(e.target.value);
                  }}
                  className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer shadow-xs"
                >
                  <option value="Media & IT Ministry">Media & IT Ministry</option>
                  <option value="Voices of Grace Choir">Voices of Grace Choir</option>
                  <option value="Kingdom Youth Ministry">Kingdom Youth Ministry</option>
                  <option value="Children Ministry">Children Ministry</option>
                  <option value="Outreach & Evangelism">Outreach & Evangelism</option>
                  <option value="Ushers & Hospitality">Ushers & Hospitality</option>
                  <option value="Intercessory Prayer Team">Intercessory Prayer Team</option>
                  <option value="Men of Honor Fellowship">Men of Honor Fellowship</option>
                  <option value="Women of Grace Guild">Women of Grace Guild</option>
                  {dbMinistries
                    .filter(
                      m =>
                        ![
                          'Media & IT Ministry',
                          'Voices of Grace Choir',
                          'Kingdom Youth Ministry',
                          'Children Ministry',
                          'Outreach & Evangelism',
                          'Ushers & Hospitality',
                          'Intercessory Prayer Team',
                          'Men of Honor Fellowship',
                          'Women of Grace Guild'
                        ].some(n => n.toLowerCase() === m.name.toLowerCase())
                    )
                    .map(m => (
                      <option key={m.id} value={m.name}>
                        {m.name}
                      </option>
                    ))}
                </select>
              </div>
            ) : (
              <div className="px-3.5 py-2 bg-indigo-50 border border-indigo-200 rounded-xl flex items-center gap-2 text-xs font-extrabold text-indigo-900 shadow-xs">
                <span className="w-2 h-2 rounded-full bg-indigo-600 animate-pulse"></span>
                <span>🔒 {activeDept} Console</span>
                <span className="text-[10px] font-normal text-indigo-600 font-mono">(Assigned Leader View)</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Console Sub-Tab Switcher - Fits 1 line with zero scrollbar */}
      {(() => {
        const visibleTabCount = 1 + (canLeaderFinance ? 1 : 0) + (canLeaderWelfare ? 1 : 0);
        const gridClass = visibleTabCount === 3 ? 'grid-cols-3' : visibleTabCount === 2 ? 'grid-cols-2' : 'grid-cols-1';
        return (
          <div className={`grid ${gridClass} gap-1.5 sm:gap-2 bg-slate-100 p-1.5 rounded-2xl border border-slate-200`}>
            {canLeaderFinance && (
              <button
                type="button"
                onClick={() => setLeaderConsoleSubTab('finance')}
                className={`py-2.5 px-1.5 sm:px-4 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1 sm:gap-2 truncate ${
                  leaderConsoleSubTab === 'finance'
                    ? 'bg-white text-indigo-700 shadow-xs font-black'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Landmark size={16} className="shrink-0 text-indigo-600" />
                <span className="truncate">💳 Financials</span>
                <span className="hidden lg:inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 shrink-0">
                  {requisitions.length + deptLedgerRecords.length}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setLeaderConsoleSubTab('roster')}
              className={`py-2.5 px-1.5 sm:px-4 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1 sm:gap-2 truncate ${
                leaderConsoleSubTab === 'roster'
                  ? 'bg-white text-indigo-700 shadow-xs font-black'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users size={16} className="shrink-0 text-indigo-600" />
              <span className="truncate">👥 Team Roster</span>
              <span className="hidden lg:inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-800 shrink-0">
                {deptRoster.length} Active
              </span>
              {pendingJoinRequests.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-amber-500 text-white shrink-0">
                  {pendingJoinRequests.length}
                </span>
              )}
            </button>

            {canLeaderWelfare && (
              <button
                type="button"
                onClick={() => setLeaderConsoleSubTab('welfare')}
                className={`py-2.5 px-1.5 sm:px-4 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1 sm:gap-2 truncate ${
                  leaderConsoleSubTab === 'welfare'
                    ? 'bg-white text-purple-700 shadow-xs font-black'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Heart size={16} className="shrink-0 text-purple-600" />
                <span className="truncate">🤝 Welfare & Dues</span>
                <span className="hidden lg:inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 shrink-0">
                  {memberContributions.length} Records
                </span>
              </button>
            )}
          </div>
        );
      })()}

      {/* MEMBER TASKS & ACTION ITEMS WIDGET */}
      {(() => {
        const mappedJoinVolunteers = pendingJoinRequests.map(req => ({
          id: req.id,
          name: req.applicant_name,
          note: req.note || `Preferred: ${req.preferred_roles.join(', ')} (${req.availability})`
        }));
        const allTasks = getMemberActionableTasks(
          deptRoster,
          memberContributions,
          welfareCampaigns,
          mappedJoinVolunteers,
          { currentCycle: selectedDuesCycle, currency: passbookCurrency }
        )
          .filter(t => !dismissedTaskIds.includes(t.id));
        const urgentCount = allTasks.filter(t => t.priority === 'urgent' || t.priority === 'high').length;

        const filteredTasks = allTasks.filter(t => {
          if (memberTaskFilter === 'pending_contrib') return t.task_type === 'pending_contribution';
          if (memberTaskFilter === 'duty') return t.task_type === 'duty_reminder';
          if (memberTaskFilter === 'profile') return t.task_type === 'profile_completion' || t.task_type === 'volunteer_assignment';
          return true;
        });

        return (
          <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 bg-indigo-50 text-indigo-600 rounded-2xl flex items-center justify-center font-bold shrink-0">
                  <ClipboardList size={20} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base sm:text-lg font-black text-slate-900">Member Tasks & Action Items</h3>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-indigo-100 text-indigo-900">
                      {allTasks.length} Pending
                    </span>
                    {urgentCount > 0 && (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-rose-100 text-rose-800 animate-pulse">
                        {urgentCount} Urgent / Past Due
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Aggregated pending action items per member across contributions, roster duties, and profile completions.
                  </p>
                </div>
              </div>

              {/* Task Filter Pills */}
              <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
                {[
                  { id: 'all', label: `All (${allTasks.length})` },
                  { id: 'pending_contrib', label: 'Contributions & Dues' },
                  { id: 'duty', label: 'Duty Reminders' },
                  { id: 'profile', label: 'Profiles & Volunteers' }
                ].map(f => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setMemberTaskFilter(f.id as any)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer transition-all ${
                      memberTaskFilter === f.id ? 'bg-white text-indigo-900 shadow-2xs font-black' : 'text-slate-600'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Tasks List */}
            {filteredTasks.length === 0 ? (
              <div className="p-6 text-center text-slate-400 font-bold bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-xs">
                🎉 All member action items up to date for {activeDept}! No pending tasks requiring leader attention.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-80 overflow-y-auto pr-1">
                {filteredTasks.map(task => (
                  <div
                    key={task.id}
                    className="p-3.5 bg-slate-50 hover:bg-white hover:shadow-xs transition-all rounded-2xl border border-slate-200 space-y-2 text-xs flex flex-col justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="w-7 h-7 rounded-full bg-indigo-600 text-white font-bold flex items-center justify-center text-xs shrink-0">
                            {task.member_name[0]}
                          </span>
                          <div>
                            <h4 className="font-extrabold text-slate-900 text-xs">{task.member_name}</h4>
                            <span className={`inline-block px-2 py-0.2 rounded-full text-[9px] font-extrabold uppercase border ${task.badge_color}`}>
                              {task.priority.toUpperCase()} • {task.task_type.replace('_', ' ')}
                            </span>
                          </div>
                        </div>

                        {task.due_date && (
                          <span className="text-[10px] font-mono text-slate-500 bg-white px-2 py-0.5 rounded-md border border-slate-200">
                            Due: {task.due_date}
                          </span>
                        )}
                      </div>

                      <div className="pt-1">
                        <h5 className="font-bold text-slate-800 text-xs">{task.title}</h5>
                        <p className="text-slate-500 text-[11px] leading-tight mt-0.5">{task.description}</p>
                      </div>
                    </div>

                    {/* Action Controls */}
                    <div className="flex items-center justify-between pt-2 border-t border-slate-200/60">
                      <div className="flex items-center gap-1.5">
                        {task.task_type === 'pending_contribution' && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                sendInAppNotification({
                                  department_name: activeDept,
                                  recipient_member_id: task.member_id,
                                  recipient_member_name: task.member_name,
                                  type: 'welfare_reminder',
                                  title: task.title,
                                  message: task.description,
                                  sent_by: profile ? `${profile.first_name} ${profile.last_name}` : 'Ministry Leader'
                                });
                                setProposalSuccessToast(`🔔 Sent in-app reminder to ${task.member_name}`);
                                setTimeout(() => setProposalSuccessToast(null), 3000);
                              }}
                              className="px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-white font-extrabold rounded-lg text-[10px] flex items-center gap-1 cursor-pointer shadow-2xs"
                            >
                              <Bell size={11} /> Remind
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setContribMemberId(task.member_id);
                                setContribMemberName(task.member_name);
                                setContribAmount(task.amount || '');
                                setShowRecordContribModal(true);
                              }}
                              className="px-2.5 py-1 bg-purple-600 hover:bg-purple-700 text-white font-extrabold rounded-lg text-[10px] flex items-center gap-1 cursor-pointer shadow-2xs"
                            >
                              <Plus size={11} /> Log Payment
                            </button>
                          </>
                        )}

                        {task.task_type === 'duty_reminder' && (
                          <button
                            type="button"
                            onClick={() => {
                              sendInAppNotification({
                                department_name: activeDept,
                                recipient_member_id: task.member_id,
                                recipient_member_name: task.member_name,
                                type: 'general_notice',
                                title: task.title,
                                message: `Friendly reminder for ${task.member_name}: You have been assigned for roster duty: ${task.description}. Thank you for your faithful service!`,
                                sent_by: profile ? `${profile.first_name} ${profile.last_name}` : 'Ministry Leader'
                              });
                              setProposalSuccessToast(`🔔 Duty reminder sent to ${task.member_name}`);
                              setTimeout(() => setProposalSuccessToast(null), 3000);
                            }}
                            className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold rounded-lg text-[10px] flex items-center gap-1 cursor-pointer shadow-2xs"
                          >
                            <Bell size={11} /> Remind Duty
                          </button>
                        )}

                        {task.task_type === 'volunteer_assignment' && (
                          <button
                            type="button"
                            onClick={() => {
                              const matched = pendingJoinRequests.find(r => r.id === task.member_id);
                              if (matched) {
                                openApproveJoinModal(matched);
                              }
                            }}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-lg text-[10px] flex items-center gap-1 cursor-pointer shadow-2xs"
                          >
                            <Check size={11} /> Review &amp; Appoint
                          </button>
                        )}

                        {task.task_type === 'profile_completion' && (
                          <button
                            type="button"
                            onClick={() => {
                              const found = deptRoster.find(r => r.id === task.member_id);
                              if (found) openEditRosterMember(found);
                            }}
                            className="px-2.5 py-1 bg-slate-800 hover:bg-slate-900 text-white font-extrabold rounded-lg text-[10px] flex items-center gap-1 cursor-pointer shadow-2xs"
                          >
                            <Edit size={11} /> Update Profile
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setDismissedTaskIds(prev => [...prev, task.id])}
                        className="text-[10px] text-slate-400 hover:text-slate-600 cursor-pointer font-extrabold"
                        title="Dismiss Task"
                      >
                        ✓ Mark Done
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* Success Notification Banner */}
      {proposalSuccessToast && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl text-xs font-bold flex items-center justify-between shadow-xs animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
            <span>{proposalSuccessToast}</span>
          </div>
          <button onClick={() => setProposalSuccessToast(null)} className="text-emerald-500 hover:text-emerald-700">
            <X size={16} />
          </button>
        </div>
      )}

      {/* UNIFIED MODULE: DEPARTMENT FINANCIALS, PROPOSALS & LEDGER */}
      {leaderConsoleSubTab === 'finance' ? (
        <div className="space-y-6">
          {/* Summary KPIs & Governance Status Bar */}
          {(() => {
            const summary = getDepartmentLedgerSummary(activeDept);
            const activeDeptStanding = getDepartmentFinancialStanding(activeDept, requisitions);
            return (
              <div className="space-y-3">
                {/* 3 Summary KPI Cards */}
                <div className="grid grid-cols-3 gap-2 sm:gap-4">
                  <div className="bg-white p-3 sm:p-5 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs space-y-1 flex flex-col justify-between">
                    <div className="flex justify-between items-start gap-1">
                      <span className="text-[9px] sm:text-xs font-black uppercase text-slate-500 tracking-tight leading-tight">
                        REVENUE
                      </span>
                      <span className="w-6 h-6 sm:w-8 sm:h-8 bg-emerald-50 text-emerald-600 rounded-lg sm:rounded-xl flex items-center justify-center font-black shrink-0">
                        <DollarSign size={14} className="sm:w-4 sm:h-4" />
                      </span>
                    </div>
                    <div className="text-sm sm:text-2xl font-black text-emerald-600 font-mono tracking-tight my-0.5">
                      SLE {summary.totalIncome.toLocaleString()}
                    </div>
                    <p className="text-[9px] sm:text-[11px] text-slate-400 line-clamp-1">Offerings & Grants</p>
                  </div>

                  <div className="bg-white p-3 sm:p-5 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs space-y-1 flex flex-col justify-between">
                    <div className="flex justify-between items-start gap-1">
                      <span className="text-[9px] sm:text-xs font-black uppercase text-slate-500 tracking-tight leading-tight">
                        EXPENSES
                      </span>
                      <span className="w-6 h-6 sm:w-8 sm:h-8 bg-rose-50 text-rose-600 rounded-lg sm:rounded-xl flex items-center justify-center font-black shrink-0">
                        <ShoppingCart size={14} className="sm:w-4 sm:h-4" />
                      </span>
                    </div>
                    <div className="text-sm sm:text-2xl font-black text-rose-600 font-mono tracking-tight my-0.5">
                      SLE {summary.totalExpenses.toLocaleString()}
                    </div>
                    <p className="text-[9px] sm:text-[11px] text-slate-400 line-clamp-1">Supplies & Repairs</p>
                  </div>

                  <div className="bg-white p-3 sm:p-5 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs space-y-1 flex flex-col justify-between">
                    <div className="flex justify-between items-start gap-1">
                      <span className="text-[9px] sm:text-xs font-black uppercase text-slate-500 tracking-tight leading-tight">
                        NET BALANCE
                      </span>
                      <span className="w-6 h-6 sm:w-8 sm:h-8 bg-indigo-50 text-indigo-600 rounded-lg sm:rounded-xl flex items-center justify-center font-black shrink-0">
                        <Landmark size={14} className="sm:w-4 sm:h-4" />
                      </span>
                    </div>
                    <div className={`text-sm sm:text-2xl font-black font-mono tracking-tight my-0.5 ${summary.netBalance >= 0 ? 'text-indigo-700' : 'text-rose-600'}`}>
                      SLE {summary.netBalance.toLocaleString()}
                    </div>
                    <p className="text-[9px] sm:text-[11px] text-slate-400 line-clamp-1">Treasury Liquidity</p>
                  </div>
                </div>

                {/* Governance Bar */}
                <div className="bg-slate-900 text-white px-4 py-2.5 rounded-2xl flex items-center justify-between text-xs font-medium">
                  <div className="flex items-center gap-2">
                    <ShieldCheck size={16} className="text-emerald-400 shrink-0" />
                    <span>Standing: <strong className="text-emerald-300 font-black">{activeDeptStanding.standing_status}</strong> ({activeDept})</span>
                  </div>
                  <div className="flex items-center gap-3 font-mono text-[11px]">
                    <span className="text-slate-300">Compliance: <strong className="text-emerald-400">{activeDeptStanding.reconciliation_compliance_rate}%</strong></span>
                    <span className="hidden sm:inline-block text-slate-400">•</span>
                    <span className="hidden sm:inline-block text-slate-300">Disbursed: <strong>SLE {activeDeptStanding.total_disbursed_amount.toLocaleString()}</strong></span>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Inner Section Switcher Card */}
          <div className="bg-white p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              {/* Clean 2-Option Switcher */}
              <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 max-w-sm w-full">
                <button
                  type="button"
                  onClick={() => setFinanceSectionFilter('proposals')}
                  className={`py-2 px-3 rounded-lg text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5 truncate ${
                    financeSectionFilter !== 'ledger'
                      ? 'bg-white text-indigo-900 shadow-xs font-black'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ShoppingCart size={14} className="text-indigo-600 shrink-0" />
                  <span className="truncate">Budget Proposals ({requisitions.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setFinanceSectionFilter('ledger')}
                  className={`py-2 px-3 rounded-lg text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5 truncate ${
                    financeSectionFilter === 'ledger'
                      ? 'bg-white text-indigo-900 shadow-xs font-black'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Landmark size={14} className="text-emerald-600 shrink-0" />
                  <span className="truncate">Income & Expense ({deptLedgerRecords.length})</span>
                </button>
              </div>

              {/* View-Specific Actions */}
              {financeSectionFilter !== 'ledger' && canLeader('submit_requisitions') && (
                <button
                  type="button"
                  onClick={openNewProposalModal}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold rounded-xl text-xs shadow-xs flex items-center gap-1.5 cursor-pointer transition-all self-start sm:self-auto"
                >
                  <Plus size={15} /> Draft Funding Proposal
                </button>
              )}
            </div>

            {/* SECTION 1: INTERNAL FUNDING PROPOSALS & INVOICES */}
            {financeSectionFilter !== 'ledger' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <h4 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                    <ShoppingCart size={16} className="text-indigo-600" />
                    Department Funding Requisitions ({requisitions.length})
                  </h4>
                  {canLeader('submit_requisitions') && (
                    <button
                      type="button"
                      onClick={openNewProposalModal}
                      className="text-xs font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                    >
                      + Draft New Proposal
                    </button>
                  )}
                </div>

            {/* List of Funding Proposals */}
            <div className="space-y-4 pt-1">
              {requisitions.length === 0 ? (
                <div className="p-12 text-center text-slate-400 font-bold bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                  No funding proposals submitted yet. Click "Draft New Proposal" to request budget for your ministry!
                </div>
              ) : (
                requisitions.map(req => {
                  const isUrgent = req.priority === 'urgent' || req.priority === 'high';
                  return (
                    <div key={req.id} className="bg-slate-50 rounded-3xl border border-slate-200 p-6 space-y-4 hover:bg-white hover:shadow-sm transition-all">
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-200/80">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-100 text-indigo-800">
                              {req.requisition_number}
                            </span>
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-purple-100 text-purple-900">
                              {req.department_name}
                            </span>
                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                              isUrgent ? 'bg-rose-100 text-rose-800' : 'bg-slate-200 text-slate-700'
                            }`}>
                              Priority: {req.priority}
                            </span>
                          </div>
                          <h4 className="text-xl font-black text-slate-900">{req.title}</h4>
                          <p className="text-xs text-slate-600 mt-0.5 max-w-2xl">{req.description}</p>
                        </div>

                        <div className="text-left md:text-right shrink-0">
                          <span className="text-[10px] font-extrabold uppercase text-slate-400">Total Requested Amount</span>
                          <div className="text-2xl font-black text-indigo-700">
                            {req.currency || 'SLE'} {req.requested_amount.toLocaleString()}
                          </div>
                          <span className={`inline-block mt-1 px-3 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                            req.status === 'draft' ? 'bg-amber-100 text-amber-900 border border-amber-300 font-extrabold' :
                            req.status === 'pending_pastor_approval' ? 'bg-amber-100 text-amber-800 animate-pulse' :
                            req.status === 'pastor_approved' ? 'bg-purple-600 text-white font-bold' :
                            req.status === 'pending_approval' ? 'bg-amber-100 text-amber-800 animate-pulse' :
                            req.status === 'submitted_to_board' ? 'bg-purple-100 text-purple-800 animate-bounce' :
                            req.status === 'approved' ? 'bg-indigo-100 text-indigo-800 font-bold' :
                            req.status === 'rejected' ? 'bg-rose-100 text-rose-800 font-bold' :
                            req.status === 'disbursed' ? 'bg-emerald-100 text-emerald-800 font-bold' :
                            req.status === 'reconciled' ? 'bg-teal-100 text-teal-800 font-bold' :
                            req.status === 'settled' ? 'bg-emerald-800 text-white font-bold' :
                            'bg-rose-100 text-rose-800'
                          }`}>
                            {req.status === 'draft' ? '📝 Draft (Saved — Not Submitted)' :
                             req.status === 'pending_pastor_approval' ? 'Step 1: Awaiting Senior Pastor Approval' :
                             req.status === 'pastor_approved' ? 'Step 2: Approved by Senior Pastor — Sent to Finance' :
                             req.status === 'pending_approval' ? 'Awaiting Configured Approval Steps' : 
                             req.status === 'submitted_to_board' ? 'Escalated to Executive Board' :
                             req.status === 'approved' ? 'Approved — Payment Not Created' :
                             req.status === 'rejected' ? 'Rejected' :
                             req.status === 'disbursed' ? 'Disbursed (Awaiting Receipts)' :
                             req.status === 'reconciled' ? 'Receipts Uploaded (Under Audit)' :
                             req.status === 'settled' ? 'Audited & Settled in Good Standing' :
                             req.status}
                          </span>
                        </div>
                      </div>

                      {/* Equipment Items Itemization */}
                      <div className="p-3 bg-white rounded-2xl border border-slate-200/80 text-xs">
                        <div className="font-extrabold text-slate-700 mb-2 flex items-center justify-between">
                          <span>Itemized Equipment Breakdown ({req.items.length} Items):</span>
                          <span className="text-slate-400 text-[11px]">Submitted By: {req.applicant_name} ({req.applicant_role || 'Lead'})</span>
                        </div>
                        <div className="divide-y divide-slate-100">
                          {req.items.map(i => (
                            <div key={i.id} className="py-1.5 flex justify-between items-center text-slate-800">
                              <span>{i.item_name} <strong className="text-slate-400 font-normal">x{i.quantity}</strong></span>
                              <strong className="font-mono text-slate-900">{req.currency || 'SLE'} {i.total_price.toLocaleString()}</strong>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Approval Step Progress & Rejection Feedback */}
                      {req.approval_steps && req.approval_steps.length > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-600">
                          <span className="font-semibold text-slate-700">
                            Approval progress:{' '}
                            <span className="tabular-nums">
                              {req.approval_steps.filter(step => step.status === 'approved').length}/{req.approval_steps.length} steps approved
                            </span>
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {req.approval_steps.map(step => (
                              <span key={step.id} className="text-[11px] font-medium text-slate-600">
                                Step {step.step_number}: <strong className="capitalize">{step.status}</strong>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {req.status === 'rejected' && (() => {
                        const reason = getRequisitionRejectionReason(req);
                        return (
                          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900">
                            <strong>Rejection reason:</strong>{' '}
                            {reason || 'This proposal was rejected. Revise the scope or pricing and resubmit.'}
                          </div>
                        );
                      })()}

                      {/* Submitted Receipts & Reconciliation Preview */}
                      {(req.status === 'reconciled' || req.status === 'settled') && (
                        <div className="p-3.5 bg-teal-50 border border-teal-200 rounded-2xl text-xs space-y-1.5 text-teal-950">
                          <div className="flex justify-between font-black">
                            <span className="flex items-center gap-1 text-teal-800">
                              <CheckCircle2 size={15} className="text-teal-600" />
                              Expenditure Report & Vendor Tax Receipt Submitted
                            </span>
                            <span className="font-mono">Spent: {req.currency || 'SLE'} {(req.actual_amount_spent || req.requested_amount).toLocaleString()}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 pt-0.5">
                            <span>Receipt Proof: <strong className="text-indigo-700 font-mono">{req.receipt_proof_url}</strong></span>
                            <span>Unspent Returned: <strong className="text-emerald-700 font-mono">{req.currency || 'SLE'} {(req.unspent_balance_returned || 0).toLocaleString()}</strong></span>
                          </div>
                          {req.receipt_notes && <p className="italic text-slate-600 text-[11px]">"{req.receipt_notes}"</p>}
                        </div>
                      )}

                      <div className="text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="text-[11px] text-slate-500">Payment details are arranged by Finance after approval.</div>

                        <div className="flex flex-wrap items-center gap-2">
                          {req.status === 'draft' ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleEditExistingProposal(req)}
                                className="px-3.5 py-1.5 bg-amber-100 hover:bg-amber-200 text-amber-900 font-extrabold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer border border-amber-300"
                              >
                                <Edit size={14} /> Edit Draft
                              </button>

                              <button
                                type="button"
                                onClick={() => handlePromoteDraftToSubmit(req.id)}
                                className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
                              >
                                <Send size={14} /> Submit for Approval
                              </button>

                              <button
                                type="button"
                                onClick={() => handleDeleteProposal(req.id)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer transition-colors"
                                title="Delete Draft"
                              >
                                <Trash2 size={14} />
                              </button>
                            </>
                          ) : (
                            <>
                              {req.status === 'rejected' && (
                                <button
                                  type="button"
                                  onClick={() => handleResubmitRejectedProposal(req)}
                                  className="px-3.5 py-1.5 bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-950 font-extrabold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition-all"
                                >
                                  <Edit size={14} /> Edit &amp; Resubmit
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setPreviewProposal({ ...req, items: req.items.map(i => ({ ...i })) });
                                  setShowProposalPreviewModal(true);
                                }}
                                className="px-3.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 font-extrabold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer shadow-xs transition-all"
                              >
                                <FileText size={14} /> View Requisition
                              </button>
                            </>
                          )}

                          {req.status === 'disbursed' && (
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] text-emerald-700 font-semibold">Ref: {req.transaction_ref}</span>
                              <button
                                type="button"
                                onClick={() => openReconcileModal(req)}
                                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-xs shadow-md shadow-emerald-100 flex items-center gap-1.5 cursor-pointer transition-all"
                              >
                                <Upload size={14} /> Reconcile Spending & Upload Receipts
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
          )}

          {/* SECTION 2: DEPARTMENT INCOME & EXPENSE LEDGER */}
          {(financeSectionFilter === 'all' || financeSectionFilter === 'ledger') && (
            <div className="bg-white p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800">
                    Treasury Ledger
                  </span>
                  <h4 className="text-lg sm:text-xl font-black text-slate-900 mt-1 flex items-center gap-2">
                    <Landmark size={18} className="text-emerald-600" />
                    Department Income & Expense Ledger ({deptLedgerRecords.length} Entries)
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5 max-w-xl">
                    Track and record ministry offerings, event collections, equipment repairs, and physical vendor receipts.
                  </p>
                </div>

                <div className="grid grid-cols-4 gap-1.5 sm:flex sm:items-center sm:gap-2 w-full sm:w-auto shrink-0 mt-2 sm:mt-0">
                  <button
                    type="button"
                    onClick={() => {
                      setDeptRecordType('income');
                      setDeptRecordCategory('Ministry Offering & Grants');
                      setShowDeptRecordModal(true);
                    }}
                    className="px-2 sm:px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-xl text-xs flex items-center justify-center gap-1 cursor-pointer shadow-xs transition-all whitespace-nowrap"
                  >
                    <Plus size={14} className="shrink-0" />
                    <span className="hidden sm:inline">Record </span>Income
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDeptRecordType('expense');
                      setDeptRecordCategory('Equipment Maintenance & Supplies');
                      setShowDeptRecordModal(true);
                    }}
                    className="px-2 sm:px-3 py-2 bg-rose-600 hover:bg-rose-700 text-white font-extrabold rounded-xl text-xs flex items-center justify-center gap-1 cursor-pointer shadow-xs transition-all whitespace-nowrap"
                  >
                    <Plus size={14} className="shrink-0" />
                    <span className="hidden sm:inline">Record </span>Expense
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setScannerContext('ledger');
                      setShowDocumentScanner(true);
                    }}
                    className="px-2 sm:px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white font-extrabold rounded-xl text-xs flex items-center justify-center gap-1 cursor-pointer shadow-xs transition-all whitespace-nowrap"
                    title="Scan Receipt Photo"
                  >
                    <Camera size={14} className="shrink-0" />
                    <span className="hidden sm:inline">Scan </span>Receipt
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowReportGeneratorModal(true)}
                    className="px-2 sm:px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold rounded-xl text-xs flex items-center justify-center gap-1 cursor-pointer shadow-xs transition-all whitespace-nowrap"
                    title="Generate PDF Audit Report"
                  >
                    <Printer size={14} className="shrink-0" />
                    <span className="hidden sm:inline">Audit </span>Report
                  </button>
                </div>
              </div>

            {/* Department Ledger Records List */}
            {deptLedgerRecords.length === 0 ? (
              <div className="p-8 sm:p-12 text-center text-slate-400 font-bold bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-xs">
                No ledger records found for {activeDept}. Click "+ Record Income" or "+ Record Expense" to log transactions!
              </div>
            ) : (
              <div>
                {/* Desktop View Table (hidden on mobile, visible on md+) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-[10px] font-black uppercase text-slate-400 bg-slate-50/50">
                        <th className="p-3">Date</th>
                        <th className="p-3">Type</th>
                        <th className="p-3">Category & Description</th>
                        <th className="p-3">Vendor / Payer</th>
                        <th className="p-3">Method</th>
                        <th className="p-3">Receipt Proof</th>
                        <th className="p-3 text-right">Amount (SLE)</th>
                        <th className="p-3 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {deptLedgerRecords.map(rec => (
                        <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="p-3 font-semibold text-slate-600">
                            {new Date(rec.date).toLocaleDateString()}
                          </td>
                          <td className="p-3">
                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                              rec.type === 'income' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                            }`}>
                              {rec.type}
                            </span>
                          </td>
                          <td className="p-3">
                            <div className="font-extrabold text-slate-900">{rec.category}</div>
                            <div className="text-slate-500 text-[11px]">{rec.description}</div>
                          </td>
                          <td className="p-3 font-medium text-slate-700">
                            {rec.vendor_name || '—'}
                          </td>
                          <td className="p-3 font-mono uppercase text-slate-500 text-[10px]">
                            {rec.payment_method?.replace('_', ' ')}
                          </td>
                          <td className="p-3">
                            {rec.receipt_image_url ? (
                              <button
                                type="button"
                                onClick={() => setInspectingReceiptUrl(rec.receipt_image_url!)}
                                className="px-2.5 py-1 bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 rounded-lg font-bold text-[10px] flex items-center gap-1 cursor-pointer"
                              >
                                <Eye size={12} /> View Proof
                              </button>
                            ) : (
                              <span className="text-slate-400 italic text-[10px]">No Attachment</span>
                            )}
                          </td>
                          <td className="p-3 text-right font-black font-mono">
                            <span className={rec.type === 'income' ? 'text-emerald-600' : 'text-rose-600'}>
                              {rec.type === 'income' ? '+' : '-'}{rec.amount.toLocaleString()}
                            </span>
                          </td>
                          <td className="p-3 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                deleteDepartmentLedgerRecord(rec.id, activeDept);
                                setDeptLedgerRecords(getDepartmentLedgerRecords(activeDept));
                              }}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                              title="Delete Ledger Entry"
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile / Tablet Card View (visible on mobile, hidden on md+) */}
                <div className="md:hidden space-y-3">
                  {deptLedgerRecords.map(rec => (
                    <div key={rec.id} className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between pb-2 border-b border-slate-200/60">
                        <div className="flex items-center gap-2">
                          <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${
                            rec.type === 'income' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                          }`}>
                            {rec.type}
                          </span>
                          <span className="text-[10px] font-semibold text-slate-500">
                            {new Date(rec.date).toLocaleDateString()}
                          </span>
                        </div>
                        <div className="font-black font-mono text-sm">
                          <span className={rec.type === 'income' ? 'text-emerald-600' : 'text-rose-600'}>
                            {rec.type === 'income' ? '+' : '-'}{rec.amount.toLocaleString()} SLE
                          </span>
                        </div>
                      </div>

                      <div>
                        <div className="font-extrabold text-slate-900">{rec.category}</div>
                        <div className="text-slate-600 text-[11px] mt-0.5">{rec.description}</div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
                        <div>
                          <span>Vendor/Payer: <strong className="text-slate-800">{rec.vendor_name || '—'}</strong></span>
                          <span className="ml-2 font-mono uppercase text-[9px] text-slate-400">({rec.payment_method?.replace('_', ' ')})</span>
                        </div>

                        <div className="flex items-center gap-2">
                          {rec.receipt_image_url && (
                            <button
                              type="button"
                              onClick={() => setInspectingReceiptUrl(rec.receipt_image_url!)}
                              className="px-2 py-1 bg-indigo-50 border border-indigo-200 text-indigo-700 rounded-lg font-bold text-[10px] flex items-center gap-1 cursor-pointer"
                            >
                              <Eye size={12} /> Proof
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              deleteDepartmentLedgerRecord(rec.id, activeDept);
                              setDeptLedgerRecords(getDepartmentLedgerRecords(activeDept));
                            }}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                            title="Delete Ledger Entry"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          )}
        </div>
      </div>
      ) : leaderConsoleSubTab === 'roster' ? (
        /* MODULE 3: ROSTER & ANNOUNCEMENTS VIEW */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Department Roster and Duty Assignments */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-100 text-indigo-800">
                      Team Roster
                    </span>
                    <span className="text-xs text-slate-400 font-semibold">• {deptRoster.length} Appointed Members</span>
                  </div>
                  <h3 className="font-extrabold text-slate-900 text-lg">{activeDept} Roster & Duties</h3>
                </div>

                <button
                  type="button"
                  onClick={openAddRosterModal}
                  className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition-all self-start sm:self-auto"
                >
                  <UserPlus size={15} /> Appoint Team Member
                </button>
              </div>

              {rosterActionError && (
                <div role="alert" className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center justify-between gap-2">
                  <span>{rosterActionError}</span>
                  <button type="button" onClick={() => setRosterActionError(null)} className="text-rose-600 hover:text-rose-800 cursor-pointer">
                    <X size={14} />
                  </button>
                </div>
              )}

              {deptRoster.length === 0 ? (
                <div className="p-8 text-center text-slate-400 font-bold bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-xs">
                  No appointed team members found for {activeDept}. Click &ldquo;Appoint Team Member&rdquo; to assign an active congregation member.
                </div>
              ) : (
                <div className="space-y-3">
                  {deptRoster.map(member => (
                    <div key={member.id} className="p-4 bg-slate-50 hover:bg-white hover:shadow-xs transition-all rounded-2xl border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 text-white font-black flex items-center justify-center text-sm shadow-xs shrink-0">
                          {member.name ? member.name[0].toUpperCase() : 'M'}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="font-extrabold text-slate-900 text-sm">{member.name}</h4>
                            <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${
                              member.status === 'Active' ? 'bg-emerald-100 text-emerald-800' :
                              member.status === 'On Leave' ? 'bg-amber-100 text-amber-800' :
                              'bg-indigo-100 text-indigo-800'
                            }`}>
                              {member.status}
                            </span>
                          </div>
                          <p className="text-[11px] text-indigo-700 font-bold">{member.role}</p>
                          {(member.email || member.phone) && (
                            <p className="text-[10px] text-slate-400 mt-0.5">
                              {member.email && <span>{member.email}</span>}
                              {member.email && member.phone && <span> • </span>}
                              {member.phone && <span>{member.phone}</span>}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200/60">
                        <div className="text-left sm:text-right">
                          <span className="text-[10px] uppercase font-bold text-slate-400 block">Assigned Duty</span>
                          <span className="font-bold text-slate-800">{member.duty}</span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 pl-2">
                          <button
                            type="button"
                            onClick={() => openViewWelfareCard(member)}
                            className="p-1.5 bg-white border border-purple-200 text-purple-700 hover:bg-purple-50 rounded-lg cursor-pointer transition-colors shadow-2xs"
                            title="View Member Digital Welfare Passbook"
                          >
                            <CreditCard size={14} />
                          </button>

                          <button
                            type="button"
                            onClick={() => openRecordContribForMember(member)}
                            className="p-1.5 bg-white border border-purple-200 text-purple-700 hover:bg-purple-50 rounded-lg cursor-pointer transition-colors shadow-2xs"
                            title="Log Welfare, Dues or Task Contribution"
                          >
                            <Plus size={14} />
                          </button>

                          <button
                            type="button"
                            onClick={() => setViewingRosterMember(member)}
                            className="p-1.5 bg-white border border-slate-200 text-slate-600 hover:text-indigo-600 hover:border-indigo-200 rounded-lg cursor-pointer transition-colors shadow-2xs"
                            title="View Member Profile & Duty Details"
                          >
                            <Eye size={14} />
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditRosterMember(member)}
                            className="p-1.5 bg-white border border-slate-200 text-slate-600 hover:text-amber-600 hover:border-amber-200 rounded-lg cursor-pointer transition-colors shadow-2xs"
                            title="Edit Role Title & Duty Assignment"
                          >
                            <Edit size={14} />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteRosterMember(member)}
                            className="p-1.5 bg-white border border-slate-200 text-slate-600 hover:text-rose-600 hover:border-rose-200 rounded-lg cursor-pointer transition-colors shadow-2xs"
                            title="Remove Member from Roster"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Volunteer / Team Join Inquiries */}
            <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <h3 className="font-extrabold text-slate-900 text-base">
                    Team Join Requests &amp; Review Log
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Submissions from Ministries &amp; Service Teams for {activeMinistryObj?.name || activeDept}.
                  </p>
                </div>
                <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setJoinRequestTab('pending')}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
                      joinRequestTab === 'pending'
                        ? 'bg-white text-indigo-900 shadow-xs font-black'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Pending ({pendingJoinRequests.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setJoinRequestTab('history')}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
                      joinRequestTab === 'history'
                        ? 'bg-white text-indigo-900 shadow-xs font-black'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Processed History ({historyJoinRequests.length})
                  </button>
                </div>
              </div>

              {joinRequestTab === 'pending' ? (
                pendingJoinRequests.length === 0 ? (
                  <p className="text-xs text-slate-400 italic py-4 text-center">
                    No pending join requests for {activeMinistryObj?.name || activeDept}.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {pendingJoinRequests.map(req => (
                      <div key={req.id} className="p-4 bg-indigo-50/40 rounded-2xl border border-indigo-100 space-y-2.5 text-xs">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                          <div className="space-y-0.5">
                            <h4 className="font-bold text-slate-900 text-sm">{req.applicant_name}</h4>
                            <p className="text-slate-500 text-[11px]">
                              {req.applicant_email} · {req.applicant_phone}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Submitted {new Date(req.created_at).toLocaleDateString()}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => openDeclineJoinModal(req)}
                              className="px-3 py-1.5 bg-white border border-slate-200 hover:border-rose-300 text-slate-700 hover:text-rose-700 font-bold rounded-lg transition-colors cursor-pointer"
                            >
                              Decline
                            </button>
                            <button
                              type="button"
                              onClick={() => openApproveJoinModal(req)}
                              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition-colors cursor-pointer shadow-xs"
                            >
                              Approve &amp; Appoint
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px]">
                          <div className="bg-white p-2.5 rounded-xl border border-slate-200/80">
                            <span className="font-bold text-slate-500 block mb-0.5">Preferred Role(s)</span>
                            <span className="font-semibold text-indigo-900">{req.preferred_roles.join(', ')}</span>
                          </div>
                          <div className="bg-white p-2.5 rounded-xl border border-slate-200/80">
                            <span className="font-bold text-slate-500 block mb-0.5">Availability</span>
                            <span className="font-semibold text-slate-800">{req.availability}</span>
                          </div>
                        </div>

                        {req.note && (
                          <p className="text-slate-600 italic bg-white p-2.5 rounded-xl border border-slate-200">
                            &ldquo;{req.note}&rdquo;
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )
              ) : historyJoinRequests.length === 0 ? (
                <p className="text-xs text-slate-400 italic py-4 text-center">
                  No processed join requests yet for {activeMinistryObj?.name || activeDept}.
                </p>
              ) : (
                <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                  {historyJoinRequests.map(req => (
                    <div key={req.id} className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-1.5 text-xs">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-extrabold text-slate-900">{req.applicant_name}</span>
                          <span
                            className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md ${
                              req.status === 'approved'
                                ? 'bg-emerald-100 text-emerald-800'
                                : req.status === 'declined'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {req.status}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-slate-500">
                            {req.reviewed_by_name ? `Reviewed by ${req.reviewed_by_name}` : 'Member update'} · {new Date(req.reviewed_at || req.updated_at || req.created_at).toLocaleDateString()}
                          </span>
                          {(req.status === 'declined' || req.status === 'withdrawn') && (
                            <button
                              type="button"
                              onClick={() => handleReopenJoinRequest(req)}
                              className="px-2.5 py-1 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg text-[10px] font-bold cursor-pointer"
                            >
                              Re-open
                            </button>
                          )}
                        </div>
                      </div>
                      {req.assigned_role_title && (
                        <p className="text-[11px] font-bold text-emerald-800">
                          Appointed: {req.assigned_role_title} ({req.assigned_duty})
                        </p>
                      )}
                      {req.review_note && (
                        <p className="text-[11px] italic text-slate-600">&ldquo;{req.review_note}&rdquo;</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Notices & Department Announcements */}
          <div className="space-y-6">
            <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
              <h3 className="font-extrabold text-slate-900 text-base">Post Department Notice</h3>
              <form onSubmit={handleAddNotice} className="space-y-3">
                <textarea
                  rows={3}
                  required
                  placeholder={`Broadcast announcement to ${activeDept} members...`}
                  value={newNoticeText}
                  onChange={(e) => setNewNoticeText(e.target.value)}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="submit"
                  disabled={!newNoticeText.trim()}
                  className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
                >
                  Post Team Notice
                </button>
              </form>

              <div className="pt-4 border-t border-slate-100 space-y-3">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Recent Announcements</h4>
                {notices.map(notice => (
                  <div key={notice.id} className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100 text-xs space-y-1">
                    <div className="flex justify-between font-bold text-slate-900">
                      <span>{notice.author}</span>
                      <span className="text-[10px] text-slate-400">{new Date(notice.date).toLocaleDateString()}</span>
                    </div>
                    <p className="text-slate-600 leading-relaxed">{notice.text}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : leaderConsoleSubTab === 'welfare' ? (
        /* MODULE 4: WELFARE, DUES & MEMBER PASSBOOKS VIEW */
        <div className="space-y-6">
          {welfareActionError && (
            <div role="alert" className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
              {welfareActionError}
            </div>
          )}
          {welfareLoading && (
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-slate-600 text-xs font-semibold">
              Loading department welfare records…
            </div>
          )}
          {/* Top Welfare Header KPI Summary */}
          {(() => {
            const summary = getDeptWelfareSummary(memberContributions, welfareCampaigns);
            return (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-2 sm:gap-4">
                  <div className="bg-white p-3 sm:p-5 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs space-y-1 flex flex-col justify-between">
                    <div className="flex justify-between items-start gap-1">
                      <span className="text-[9px] sm:text-xs font-black uppercase text-purple-700 tracking-tight leading-tight">
                        WELFARE DRIVES
                      </span>
                      <span className="w-6 h-6 sm:w-8 sm:h-8 bg-purple-50 text-purple-600 rounded-lg sm:rounded-xl flex items-center justify-center font-black shrink-0">
                        <Heart size={14} className="sm:w-4 sm:h-4" />
                      </span>
                    </div>
                    <div className="text-sm sm:text-2xl font-black text-purple-900 font-mono tracking-tight my-0.5">
                      SLE {summary.totalWelfare.toLocaleString()}
                    </div>
                    <p className="text-[9px] sm:text-[11px] text-slate-400 line-clamp-1">{summary.activeCampaignsCount} Active Drives</p>
                  </div>

                  <div className="bg-white p-3 sm:p-5 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs space-y-1 flex flex-col justify-between">
                    <div className="flex justify-between items-start gap-1">
                      <span className="text-[9px] sm:text-xs font-black uppercase text-emerald-700 tracking-tight leading-tight">
                        MONTHLY DUES
                      </span>
                      <span className="w-6 h-6 sm:w-8 sm:h-8 bg-emerald-50 text-emerald-600 rounded-lg sm:rounded-xl flex items-center justify-center font-black shrink-0">
                        <Landmark size={14} className="sm:w-4 sm:h-4" />
                      </span>
                    </div>
                    <div className="text-sm sm:text-2xl font-black text-emerald-900 font-mono tracking-tight my-0.5">
                      SLE {summary.totalMonthlyDues.toLocaleString()}
                    </div>
                    <p className="text-[9px] sm:text-[11px] text-slate-400 line-clamp-1">Regular Dues Fund</p>
                  </div>

                  <div className="bg-white p-3 sm:p-5 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs space-y-1 flex flex-col justify-between">
                    <div className="flex justify-between items-start gap-1">
                      <span className="text-[9px] sm:text-xs font-black uppercase text-blue-700 tracking-tight leading-tight">
                        PLEDGES & TASKS
                      </span>
                      <span className="w-6 h-6 sm:w-8 sm:h-8 bg-blue-50 text-blue-600 rounded-lg sm:rounded-xl flex items-center justify-center font-black shrink-0">
                        <Trophy size={14} className="sm:w-4 sm:h-4" />
                      </span>
                    </div>
                    <div className="text-sm sm:text-2xl font-black text-blue-900 font-mono tracking-tight my-0.5">
                      SLE {summary.totalSpecialSupport.toLocaleString()}
                    </div>
                    <p className="text-[9px] sm:text-[11px] text-slate-400 line-clamp-1">Equipment & Pledges</p>
                  </div>
                </div>

                {/* Sub-Tab Navigation Bar */}
                <div className="bg-white p-2 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-2">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveWelfareTab('drives');
                        setSelectedCampaignDriveId('');
                      }}
                      className={`px-3 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition-all flex items-center justify-center gap-1.5 truncate ${
                        activeWelfareTab === 'drives' ? 'bg-purple-600 text-white shadow-xs font-black' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Heart size={14} className="shrink-0" />
                      <span className="truncate">Welfare Drives ({welfareCampaigns.length})</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveWelfareTab('monthly_dues')}
                      className={`px-3 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition-all flex items-center justify-center gap-1.5 truncate ${
                        activeWelfareTab === 'monthly_dues' ? 'bg-emerald-600 text-white shadow-xs font-black' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Landmark size={14} className="shrink-0" />
                      <span className="truncate">Monthly Dues</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveWelfareTab('cards')}
                      className={`px-3 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition-all flex items-center justify-center gap-1.5 truncate ${
                        activeWelfareTab === 'cards' ? 'bg-indigo-600 text-white shadow-xs font-black' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <CreditCard size={14} className="shrink-0" />
                      <span className="truncate">Passbook Cards</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveWelfareTab('ledger')}
                      className={`px-3 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition-all flex items-center justify-center gap-1.5 truncate ${
                        activeWelfareTab === 'ledger' ? 'bg-slate-900 text-white shadow-xs font-black' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <ClipboardList size={14} className="shrink-0" />
                      <span className="truncate">All Ledgers</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto justify-end pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        setCampBeneficiaryId('');
                        setCampBeneficiaryName('');
                        setCampReason('marriage');
                        setCampTitle('');
                        setCampDesc('');
                        setCampExpectedPerMember(200);
                        setCampTargetTotal(2000);
                        setCampDeadline('2026-11-28');
                        setShowLaunchCampaignModal(true);
                      }}
                      className="px-3 py-2 bg-purple-100 hover:bg-purple-200 text-purple-950 font-extrabold rounded-xl text-xs flex items-center gap-1 cursor-pointer transition-all"
                    >
                      <Plus size={14} /> Launch Member Drive
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setContribCampaignId('');
                        setContribMemberId('');
                        setContribMemberName('');
                        setContribCategory('welfare');
                        setContribWelfareReason('marriage');
                        setContribSpecialPurpose('');
                        setContribMonthYear('2026-11');
                        setContribAmount('');
                        setContribPaymentMethod('mobile_money');
                        setContribRef('');
                        setContribNotes('');
                        setShowRecordContribModal(true);
                      }}
                      className="px-3.5 py-2 bg-purple-600 hover:bg-purple-700 text-white font-extrabold rounded-xl text-xs shadow-xs flex items-center gap-1.5 cursor-pointer transition-all shrink-0"
                    >
                      <Plus size={14} /> Log Payment
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* TAB 1: DEDICATED WELFARE CAMPAIGN DRIVES & MEMBER LEDGERS */}
          {activeWelfareTab === 'drives' && (
            <div className="space-y-6">
              {/* Drives Header */}
              <div className="bg-white p-4 sm:p-6 rounded-3xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-extrabold text-slate-900 text-lg flex items-center gap-2">
                    <Heart size={20} className="text-purple-600" />
                    Dedicated Member Welfare Support Drives
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 max-w-2xl">
                    Dedicated ledgers for specific member needs (marriage, bereavement, medical, naming) specifying target per member & deadline.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setShowLaunchCampaignModal(true)}
                  className="px-4 py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-extrabold rounded-xl text-xs shadow-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all self-start sm:self-auto"
                >
                  <Plus size={15} /> Launch Member Welfare Drive
                </button>
              </div>

              {/* List of Dedicated Welfare Campaign Drives */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {welfareCampaigns.map(camp => {
                  const campContribs = memberContributions.filter(c => c.campaign_id === camp.id);
                  const totalRaised = campContribs.reduce((s, c) => s + Number(c.amount), 0);
                  const progressPct = Math.min(100, Math.round((totalRaised / (camp.target_total_amount || 1)) * 100));
                  const isSelected = selectedCampaignDriveId === camp.id;

                  return (
                    <div 
                      key={camp.id} 
                      className={`p-5 rounded-3xl border transition-all space-y-4 ${
                        isSelected 
                          ? 'bg-purple-50/70 border-purple-400 shadow-md ring-2 ring-purple-500/20' 
                          : 'bg-white border-slate-200 shadow-xs hover:border-purple-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-purple-100 text-purple-900">
                              {getWelfareReasonLabel(camp.reason)}
                            </span>
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                              Deadline: {camp.deadline}
                            </span>
                          </div>
                          <h4 className="font-extrabold text-slate-900 text-base">{camp.title}</h4>
                          <p className="text-xs text-slate-600 mt-0.5">Beneficiary: <strong className="text-purple-900 font-bold">{camp.beneficiary_member_name}</strong></p>
                        </div>
                      </div>

                      {camp.description && (
                        <p className="text-xs text-slate-500 italic bg-slate-50 p-2.5 rounded-xl border border-slate-200/70">
                          "{camp.description}"
                        </p>
                      )}

                      {/* Progress Bar & Target Financials */}
                      <div className="space-y-1.5 p-3 bg-slate-50 rounded-2xl border border-slate-200/80">
                        <div className="flex justify-between items-center text-xs font-extrabold">
                          <span className="text-slate-600">Progress: <strong className="text-purple-900 font-mono">SLE {totalRaised.toLocaleString()}</strong> raised</span>
                          <span className="text-slate-400 font-mono">Goal: SLE {camp.target_total_amount.toLocaleString()} ({progressPct}%)</span>
                        </div>
                        <div className="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden">
                          <div className="bg-purple-600 h-full transition-all duration-500 rounded-full" style={{ width: `${progressPct}%` }}></div>
                        </div>
                        <div className="flex justify-between items-center text-[10px] text-slate-500 pt-0.5">
                          <span>Target Per Member: <strong className="text-slate-800 font-mono font-bold">SLE {camp.expected_amount_per_member.toLocaleString()}</strong></span>
                          <span>{new Set(campContribs.map(c => c.member_id).filter(Boolean)).size} Donors Participated</span>
                        </div>
                      </div>

                      {/* Card Actions */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setSelectedCampaignDriveId(isSelected ? '' : camp.id)}
                          className={`flex-1 py-2 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                            isSelected ? 'bg-purple-900 text-white shadow-xs' : 'bg-purple-50 hover:bg-purple-100 text-purple-900 border border-purple-200'
                          }`}
                        >
                          <ClipboardList size={14} /> {isSelected ? 'Hide Drive Ledger' : 'View Member Drive Ledger'}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const pendingList = deptRoster.filter(m => {
                              const paidSum = campContribs.filter(c => doesContributionMatchMember(c, m.id)).reduce((s, c) => s + Number(c.amount), 0);
                              return paidSum < camp.expected_amount_per_member;
                            });
                            const count = sendDriveReminderToPendingMembers(activeDept, camp, pendingList, profile ? `${profile.first_name} ${profile.last_name}` : 'Ministry Leader');
                            setProposalSuccessToast(`🔔 Sent in-app reminders to ${count} pending member(s) for "${camp.title}"`);
                            setTimeout(() => setProposalSuccessToast(null), 4000);
                          }}
                          className="py-2 px-3 bg-amber-500 hover:bg-amber-600 text-white font-extrabold rounded-xl text-xs flex items-center justify-center gap-1 cursor-pointer shadow-xs transition-all"
                          title="Send In-App Notification Reminder to all pending members"
                        >
                          <Bell size={14} /> Remind Pending
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setContribCampaignId(camp.id);
                            setContribCategory('welfare');
                            setContribWelfareReason(camp.reason);
                            setContribAmount(camp.expected_amount_per_member);
                            setContribNotes(`Contribution towards ${camp.title}`);
                            setShowRecordContribModal(true);
                          }}
                          className="py-2 px-3 bg-purple-600 hover:bg-purple-700 text-white font-extrabold rounded-xl text-xs flex items-center justify-center gap-1 cursor-pointer shadow-xs transition-all"
                        >
                          <Plus size={14} /> Record Payment
                        </button>
                      </div>

                      {/* Dedicated Member Assessment Ledger (Expanded when selected) */}
                      {isSelected && (
                        <div className="pt-4 border-t border-purple-200 space-y-3 animate-in fade-in">
                          <div className="flex items-center justify-between">
                            <h5 className="font-extrabold text-slate-900 text-xs uppercase tracking-wider flex items-center gap-1.5">
                              <Users size={14} className="text-purple-600" />
                              Dedicated Member Ledger for {camp.beneficiary_member_name}
                            </h5>
                            <span className="text-[10px] text-purple-700 font-bold bg-purple-100 px-2 py-0.5 rounded-full">
                              Expected: SLE {camp.expected_amount_per_member} / member
                            </span>
                          </div>

                          <div className="space-y-2">
                            {deptRoster.map(m => {
                              const paidList = campContribs.filter(c => doesContributionMatchMember(c, m.id));
                              const paidSum = paidList.reduce((s, c) => s + Number(c.amount), 0);
                              const isFull = paidSum >= camp.expected_amount_per_member;
                              const isPartial = paidSum > 0 && paidSum < camp.expected_amount_per_member;

                              return (
                                <div key={m.id} className="p-3 bg-white rounded-2xl border border-slate-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs shadow-2xs">
                                  <div className="flex items-center gap-2.5">
                                    <div className="w-8 h-8 rounded-full bg-slate-100 font-bold text-slate-700 flex items-center justify-center shrink-0 text-xs">
                                      {m.name[0]}
                                    </div>
                                    <div>
                                      <div className="flex items-center gap-1.5">
                                        <span className="font-extrabold text-slate-900">{m.name}</span>
                                        {(() => {
                                          const standing = getMemberReciprocityRating(m.id, m.name, memberContributions, welfareCampaigns);
                                          return (
                                            <span 
                                              className={`px-1.5 py-0.2 rounded-full text-[8px] font-black border uppercase ${standing.badge_color}`}
                                              title={`Lifetime Drive Reciprocity: ${standing.standing_label} — ${standing.welfare_eligibility_note}`}
                                            >
                                              {standing.standing_label}
                                            </span>
                                          );
                                        })()}
                                      </div>
                                      <span className="text-[10px] text-slate-400 block">{m.role}</span>
                                    </div>
                                  </div>

                                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-black ${
                                      isFull ? 'bg-emerald-100 text-emerald-800' :
                                      isPartial ? 'bg-amber-100 text-amber-800' :
                                      'bg-slate-100 text-slate-500'
                                    }`}>
                                      {isFull ? `Paid SLE ${paidSum.toLocaleString()} ✓` :
                                       isPartial ? `Partial SLE ${paidSum.toLocaleString()} / ${camp.expected_amount_per_member}` :
                                       `Pending SLE 0 / ${camp.expected_amount_per_member}`}
                                    </span>

                                    {!isFull && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          sendInAppNotification({
                                            department_name: activeDept,
                                            recipient_member_id: m.id,
                                            recipient_member_name: m.name,
                                            type: 'welfare_reminder',
                                            title: `🔔 Contribution Reminder: ${camp.title}`,
                                            message: `Friendly reminder for ${m.name}: Target contribution is SLE ${camp.expected_amount_per_member.toLocaleString()} towards ${camp.beneficiary_member_name}'s welfare drive. Deadline: ${camp.deadline}.`,
                                            campaign_id: camp.id,
                                            expected_amount: camp.expected_amount_per_member,
                                            deadline: camp.deadline,
                                            sent_by: profile ? `${profile.first_name} ${profile.last_name}` : 'Ministry Leader'
                                          });
                                          setProposalSuccessToast(`🔔 Sent in-app reminder to ${m.name}`);
                                          setTimeout(() => setProposalSuccessToast(null), 3000);
                                        }}
                                        className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold rounded-lg text-[10px] border border-amber-200 cursor-pointer flex items-center gap-1"
                                        title="Send In-App Reminder to this member"
                                      >
                                        <Bell size={11} /> Remind
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      onClick={() => {
                                        setContribCampaignId(camp.id);
                                        setContribMemberId(m.id);
                                        setContribMemberName(m.name);
                                        setContribCategory('welfare');
                                        setContribWelfareReason(camp.reason);
                                        setContribAmount(camp.expected_amount_per_member - paidSum > 0 ? camp.expected_amount_per_member - paidSum : camp.expected_amount_per_member);
                                        setShowRecordContribModal(true);
                                      }}
                                      className="px-2.5 py-1 bg-purple-50 hover:bg-purple-100 text-purple-900 font-bold rounded-lg text-[10px] border border-purple-200 cursor-pointer"
                                    >
                                      + Log
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2: MONTHLY MEMBERSHIP DUES LEDGER */}
          {activeWelfareTab === 'monthly_dues' && (
            <div className="bg-white p-4 sm:p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <h4 className="font-extrabold text-slate-900 text-base flex items-center gap-2">
                    <Landmark size={18} className="text-emerald-600" />
                    Monthly Membership Dues Ledger
                  </h4>
                  <p className="text-xs text-slate-500">
                    Track regular monthly dues payments per billing cycle for all department members.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const pendingMembers = deptRoster.filter(m => {
                        const paidSum = memberContributions
                          .filter(
                            c =>
                              c.category === 'monthly_dues' &&
                              doesContributionMatchMember(c, m.id) &&
                              (c.period_month_year || c.date.slice(0, 7)) === selectedDuesCycle
                          )
                          .reduce((s, c) => s + Number(c.amount), 0);
                        return paidSum <= 0;
                      });
                      const count = sendMonthlyDuesReminderToPendingMembers(
                        activeDept,
                        pendingMembers,
                        selectedDuesCycle,
                        200,
                        profile ? `${profile.first_name} ${profile.last_name}` : 'Ministry Leader'
                      );
                      setProposalSuccessToast(`🔔 Sent in-app monthly dues reminder to ${count} pending member(s)!`);
                      setTimeout(() => setProposalSuccessToast(null), 4000);
                    }}
                    className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white font-extrabold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer shadow-xs transition-all"
                    title="Send in-app dues reminder to all pending members"
                  >
                    <Bell size={13} /> Remind Pending
                  </button>

                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-slate-500">Cycle:</span>
                    <select
                      className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold text-xs outline-none cursor-pointer"
                      value={selectedDuesCycle}
                      onChange={e => setSelectedDuesCycle(e.target.value)}
                    >
                      {Array.from(new Set([getCurrentBillingCycle(), selectedDuesCycle, '2026-12', '2026-11', '2026-10', '2026-09']))
                        .sort()
                        .reverse()
                        .map(cycle => (
                          <option key={cycle} value={cycle}>
                            {cycle}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {deptRoster.map(m => {
                  const duesContribs = memberContributions.filter(
                    c =>
                      c.category === 'monthly_dues' &&
                      doesContributionMatchMember(c, m.id) &&
                      (c.period_month_year || c.date.slice(0, 7)) === selectedDuesCycle
                  );
                  const totalPaid = duesContribs.reduce((s, c) => s + Number(c.amount), 0);
                  const isPaid = totalPaid > 0;

                  return (
                    <div key={m.id} className="p-4 bg-slate-50/80 rounded-2xl border border-slate-200/80 flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-emerald-600 text-white font-bold flex items-center justify-center text-xs shrink-0">
                          {m.name[0]}
                        </div>
                        <div>
                          <h5 className="font-extrabold text-slate-900">{m.name}</h5>
                          <span className="text-[10px] text-slate-400">{m.role}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                            isPaid ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                          }`}>
                            {isPaid ? `Paid SLE ${totalPaid}` : 'Dues Pending'}
                          </span>
                        </div>

                        {!isPaid && (
                          <button
                            type="button"
                            onClick={() => {
                              sendInAppNotification({
                                department_name: activeDept,
                                recipient_member_id: m.id,
                                recipient_member_name: m.name,
                                type: 'dues_reminder',
                                title: `📅 Monthly Dues Reminder (November 2026)`,
                                message: `Friendly reminder for ${m.name}: Regular monthly membership dues of SLE 200 for November 2026 are currently due.`,
                                expected_amount: 200,
                                sent_by: profile ? `${profile.first_name} ${profile.last_name}` : 'Ministry Leader'
                              });
                              setProposalSuccessToast(`🔔 Sent in-app monthly dues reminder to ${m.name}`);
                              setTimeout(() => setProposalSuccessToast(null), 3000);
                            }}
                            className="p-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-xl font-extrabold text-[11px] cursor-pointer"
                            title="Send In-App Dues Reminder"
                          >
                            <Bell size={13} />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setContribMemberId(m.id);
                            setContribMemberName(m.name);
                            setContribCategory('monthly_dues');
                            setContribMonthYear(selectedDuesCycle);
                            setContribAmount(200);
                            setWelfareActionError(null);
                            setShowRecordContribModal(true);
                          }}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-xl text-[11px] shadow-2xs cursor-pointer"
                        >
                          + Log Dues
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: MEMBER DIGITAL WELFARE PASSBOOK CARDS */}
          {activeWelfareTab === 'cards' && (
            <div className="bg-white p-4 sm:p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <h4 className="font-extrabold text-slate-900 text-base flex items-center gap-2">
                    <CreditCard size={18} className="text-indigo-600" />
                    Member Digital Welfare Cards ({deptRoster.length})
                  </h4>
                  <p className="text-xs text-slate-500">
                    Official welfare passbooks for all assigned ministry members.
                  </p>
                </div>

                <div className="relative max-w-xs w-full">
                  <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search member name or card #..."
                    value={welfareSearchQuery}
                    onChange={(e) => setWelfareSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-purple-500 font-medium"
                  />
                </div>
              </div>

              {(() => {
                const matchingPassbooks = deptRoster
                  .map(member => ({
                    member,
                    card: getMemberWelfareCard(
                      member.id,
                      member.name,
                      activeDept,
                      memberContributions,
                      welfareCampaigns,
                      { currency: passbookCurrency, currentCycle: selectedDuesCycle }
                    )
                  }))
                  .filter(({ member, card }) => matchesWelfareCardSearch(member.name, card, welfareSearchQuery));

                if (matchingPassbooks.length === 0) {
                  return (
                    <div className="p-8 text-center border border-dashed border-slate-200 rounded-2xl text-xs text-slate-500">
                      No welfare passbooks matched &ldquo;{welfareSearchQuery.trim()}&rdquo;. Search by member name, card number, or verification seal.
                    </div>
                  );
                }

                return (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {matchingPassbooks.map(({ member, card }) => {
                      const cardCurrency = card.currency || passbookCurrency;
                      const standingColorClass =
                        card.status === 'Good Standing'
                          ? 'text-emerald-700'
                          : card.status === 'Restricted Standing'
                          ? 'text-rose-700'
                          : 'text-amber-700';

                      return (
                        <div key={member.id} className="p-4 bg-white rounded-2xl border border-slate-200 space-y-3 hover:border-indigo-300 transition-colors">
                          <div className="flex justify-between items-start gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-10 h-10 rounded-xl bg-slate-900 text-white font-black flex items-center justify-center text-sm shrink-0">
                                {member.name ? member.name[0].toUpperCase() : 'M'}
                              </div>
                              <div className="min-w-0">
                                <h4 className="font-extrabold text-slate-900 text-sm leading-tight truncate">{member.name}</h4>
                                <p className="text-[11px] font-mono text-indigo-700 font-bold mt-0.5 truncate">{card.card_number}</p>
                              </div>
                            </div>
                            <span className={`inline-flex items-center gap-1 text-[11px] font-bold shrink-0 whitespace-nowrap ${standingColorClass}`}>
                              {card.status === 'Good Standing' ? (
                                <CheckCircle2 size={13} />
                              ) : card.status === 'Restricted Standing' ? (
                                <AlertCircle size={13} />
                              ) : (
                                <Clock size={13} />
                              )}
                              <span>{card.status}</span>
                            </span>
                          </div>

                          <div className="grid grid-cols-3 gap-1.5 p-2.5 bg-slate-50 rounded-xl border border-slate-200/80 text-[11px]">
                            <div>
                              <span className="text-slate-500 font-medium block">Welfare</span>
                              <strong className="font-mono text-slate-900 tabular-nums">{cardCurrency} {card.total_welfare_paid.toLocaleString()}</strong>
                            </div>
                            <div>
                              <span className="text-slate-500 font-medium block">Dues</span>
                              <strong className="font-mono text-emerald-800 tabular-nums">{cardCurrency} {card.total_dues_paid.toLocaleString()}</strong>
                            </div>
                            <div>
                              <span className="text-slate-500 font-medium block">Support</span>
                              <strong className="font-mono text-indigo-800 tabular-nums">{cardCurrency} {card.total_support_paid.toLocaleString()}</strong>
                            </div>
                          </div>

                          <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                            <span>{card.entry_count ?? 0} {(card.entry_count ?? 0) === 1 ? 'entry' : 'entries'} · Seal {card.verification_code}</span>
                            <span className="font-semibold text-slate-700">Reciprocity {card.reciprocity_rate ?? 100}%</span>
                          </div>

                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => openViewWelfareCard(member)}
                              className="flex-1 min-h-[38px] py-1.5 px-2.5 bg-white border border-indigo-200 hover:bg-indigo-50 text-indigo-800 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <CreditCard size={13} /> View Passbook
                            </button>
                            <button
                              type="button"
                              onClick={() => openRecordContribForMember(member)}
                              className="min-h-[38px] py-1.5 px-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1 transition-colors cursor-pointer"
                            >
                              <Plus size={13} /> Log
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}

          {/* TAB 4: ALL ITEMIZED CONTRIBUTIONS LEDGER (MOBILE & TABLET RESPONSIVE) */}
          {activeWelfareTab === 'ledger' && (
            <div className="bg-white p-4 sm:p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <h4 className="font-extrabold text-slate-900 text-base flex items-center gap-2">
                    <ClipboardList size={18} className="text-purple-600" />
                    Itemized Member Contribution Ledger ({memberContributions.length})
                  </h4>
                  <p className="text-xs text-slate-500">
                    Complete breakdown of all member welfare gifts, monthly dues, and special support entries.
                  </p>
                </div>

                {/* Filter Switcher */}
                <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
                  {['all', 'welfare', 'monthly_dues', 'special_support'].map(cat => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setWelfareFilterCategory(cat)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-extrabold cursor-pointer transition-all capitalize ${
                        welfareFilterCategory === cat ? 'bg-white text-purple-900 shadow-xs font-black' : 'text-slate-600'
                      }`}
                    >
                      {cat === 'all' ? 'All Types' : cat.replace('_', ' ')}
                    </button>
                  ))}
                </div>
              </div>

              {memberContributions.length === 0 ? (
                <div className="p-8 text-center text-slate-400 font-bold bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-xs">
                  No member contribution records found for {activeDept}. Click "+ Log Member Contribution" to record welfare or monthly dues!
                </div>
              ) : (
                <>
                  {/* MOBILE & TABLET RESPONSIVE CARDS VIEW (visible on small/medium screens) */}
                  <div className="block md:hidden space-y-3">
                    {memberContributions
                      .filter(c => welfareFilterCategory === 'all' || c.category === welfareFilterCategory)
                      .map(contrib => (
                        <div key={contrib.id} className="p-4 bg-slate-50/90 rounded-2xl border border-slate-200 space-y-2 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h5 className="font-extrabold text-slate-900 text-sm">{contrib.member_name}</h5>
                              <span className="font-mono text-[10px] text-purple-700 font-bold block">{contrib.welfare_card_number || 'N/A'}</span>
                            </div>
                            <span className="font-mono font-black text-sm text-purple-900">
                              SLE {contrib.amount.toLocaleString()}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase border ${getCategoryBadgeColor(contrib.category)}`}>
                              {contrib.category.replace('_', ' ')}
                            </span>
                            <span className="text-[11px] text-slate-700 font-medium">
                              {contrib.category === 'welfare' ? getWelfareReasonLabel(contrib.welfare_reason) :
                               contrib.category === 'monthly_dues' ? `Period: ${contrib.period_month_year || 'Current Month'}` :
                               contrib.special_support_purpose || 'Task Support'}
                            </span>
                          </div>

                          <div className="pt-2 border-t border-slate-200/60 flex justify-between items-center text-[10px] text-slate-500 font-mono">
                            <span>{new Date(contrib.date).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })} • {contrib.payment_method.toUpperCase()}</span>
                            <span>By: {contrib.recorded_by}</span>
                          </div>
                        </div>
                      ))}
                  </div>

                  {/* DESKTOP VIEW TABLE (hidden on mobile, visible on md+) */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-[10px] font-black uppercase text-slate-400 bg-slate-50/50">
                          <th className="p-3">Date</th>
                          <th className="p-3">Member Name</th>
                          <th className="p-3">Welfare Card #</th>
                          <th className="p-3">Category & Reason</th>
                          <th className="p-3">Method & Ref</th>
                          <th className="p-3 text-right">Amount (SLE)</th>
                          <th className="p-3">Recorded By</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {memberContributions
                          .filter(c => welfareFilterCategory === 'all' || c.category === welfareFilterCategory)
                          .map(contrib => (
                            <tr key={contrib.id} className="hover:bg-slate-50/70 transition-colors">
                              <td className="p-3 font-mono text-[11px] text-slate-500">
                                {new Date(contrib.date).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}
                              </td>
                              <td className="p-3 font-bold text-slate-900">
                                {contrib.member_name}
                              </td>
                              <td className="p-3 font-mono text-[11px] text-purple-700 font-bold">
                                {contrib.welfare_card_number || 'N/A'}
                              </td>
                              <td className="p-3">
                                <span className={`inline-block px-2 py-0.5 rounded-full text-[9px] font-black uppercase border ${getCategoryBadgeColor(contrib.category)}`}>
                                  {contrib.category.replace('_', ' ')}
                                </span>
                                <div className="text-[11px] text-slate-700 font-medium mt-0.5">
                                  {contrib.category === 'welfare' ? getWelfareReasonLabel(contrib.welfare_reason) :
                                   contrib.category === 'monthly_dues' ? `Period: ${contrib.period_month_year || 'Current Month'}` :
                                   contrib.special_support_purpose || 'Task Support'}
                                </div>
                              </td>
                              <td className="p-3 font-mono text-[11px] text-slate-600">
                                <span className="uppercase font-bold">{contrib.payment_method}</span>
                                {contrib.transaction_ref && <span className="text-slate-400 block text-[10px]">Ref: {contrib.transaction_ref}</span>}
                              </td>
                              <td className="p-3 text-right font-mono font-black text-sm text-purple-900">
                                SLE {contrib.amount.toLocaleString()}
                              </td>
                              <td className="p-3 text-slate-500 text-[11px]">
                                {contrib.recorded_by}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      ) : null}

      {/* --- PROPOSAL CREATOR & EDITOR MODAL --- */}
      {showProposalModal && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-[100] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-3xl w-full shadow-2xl border border-slate-200 space-y-6 my-auto">
            {/* Modal Header */}
            <div className="flex justify-between items-start pb-4 border-b border-slate-100">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-100 text-indigo-800">
                    {editingReqNum ? `Edit Proposal: ${editingReqNum}` : 'Draft New Proposal'}
                  </span>
                  <span className="text-xs text-slate-400 font-semibold">• {reqDept}</span>
                </div>
                <h3 className="text-2xl font-black text-slate-900 tracking-tight">
                  {editingReqNum ? 'Modify Procurement Proposal' : 'Draft Equipment Funding Proposal'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Build your itemized department request. You can save a local draft or submit it into the branch's configured requisition approval workflow.
                </p>
              </div>
              <button onClick={() => { setShowProposalModal(false); setResubmittingRejectionContext(null); }} className="text-slate-400 hover:text-slate-600 cursor-pointer p-1">
                <X size={22} />
              </button>
            </div>

            {reqSubmissionError && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">
                {reqSubmissionError}
              </div>
            )}

            {resubmittingRejectionContext && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex items-start justify-between gap-3">
                <div>
                  <strong>Resubmitting rejected proposal ({resubmittingRejectionContext.sourceNumber}):</strong>{' '}
                  {resubmittingRejectionContext.reason
                    ? `Feedback — “${resubmittingRejectionContext.reason}”`
                    : 'Update the details or item totals below and submit as a new proposal.'}
                </div>
                <button
                  type="button"
                  onClick={() => setResubmittingRejectionContext(null)}
                  className="text-amber-800 hover:text-amber-950 font-bold shrink-0 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            <form onSubmit={e => { e.preventDefault(); handleSaveFundingProposal(false); }} className="space-y-6 text-xs">
              {/* SECTION 1: PROPOSAL ESSENTIALS */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-4">
                <div className="flex items-center gap-2 font-black text-slate-900 text-sm">
                  <span className="w-6 h-6 rounded-lg bg-indigo-600 text-white flex items-center justify-center text-xs">1</span>
                  <span>Proposal Essentials & Target Ministry</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-extrabold text-slate-700 block mb-1">Target Department *</label>
                    <input
                      type="text"
                      aria-label="Target Department"
                      value={activeMinistryObj?.name || reqDept}
                      readOnly
                      className="w-full p-2.5 bg-slate-100 border border-slate-200 rounded-xl font-bold text-slate-700"
                    />
                  </div>

                  <div>
                    <label className="font-extrabold text-slate-700 block mb-1">Applicant Leader Name *</label>
                    <input
                      type="text"
                      required
                      value={`${profile?.first_name || ''} ${profile?.last_name || ''}`.trim()}
                      readOnly
                      className="w-full p-2.5 bg-slate-100 border border-slate-200 rounded-xl font-bold text-slate-700"
                    />
                  </div>

                  <div>
                    <label className="font-extrabold text-slate-700 block mb-1">Priority Level</label>
                    <select
                      value={reqPriority}
                      onChange={e => setReqPriority(e.target.value as any)}
                      className="w-full p-2.5 bg-white border border-slate-200 rounded-xl font-bold cursor-pointer"
                    >
                      <option value="low">Low Priority</option>
                      <option value="medium">Medium Priority</option>
                      <option value="high">High Priority</option>
                      <option value="urgent">Urgent Priority</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="font-extrabold text-slate-700 block mb-1">Proposal Title & Equipment Objective *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Purchase 2x Sony Cinema Cameras & High-Speed SDI Cables"
                    value={reqTitle}
                    onChange={e => setReqTitle(e.target.value)}
                    className="w-full p-2.5 bg-white border border-slate-200 rounded-xl font-bold text-slate-900"
                  />
                </div>

                <div>
                  <label className="font-extrabold text-slate-700 block mb-1">Justification & Ministry Purpose</label>
                  <textarea
                    rows={2}
                    placeholder="Describe how this equipment supports Sunday services or ministry operations..."
                    value={reqDesc}
                    onChange={e => setReqDesc(e.target.value)}
                    className="w-full p-2.5 bg-white border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              {/* SECTION 2: ITEMIZED PRICE QUOTATION BUILDER */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-3.5">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 pb-2 border-b border-slate-200/80">
                  <div className="flex items-center gap-2 font-black text-slate-900 text-sm">
                    <span className="w-6 h-6 rounded-lg bg-indigo-600 text-white flex items-center justify-center text-xs shadow-xs">2</span>
                    <span>Itemized Price Quotation Breakdown</span>
                  </div>
                  <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                    <button
                      type="button"
                      onClick={handleAddReqItemRow}
                      className="text-xs font-extrabold text-indigo-700 hover:text-indigo-900 flex items-center gap-1 cursor-pointer bg-white px-3 py-1.5 rounded-xl border border-indigo-200 shadow-xs hover:border-indigo-300 transition-all"
                    >
                      <Plus size={14} /> Add Line Item
                    </button>
                  </div>
                </div>

                {/* Quick Presets Bar */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-[11px]">
                  <span className="font-extrabold text-slate-400 shrink-0 text-[10px] uppercase tracking-wider">Quick Presets:</span>
                  {[
                    { name: 'SDI High-Speed Video Cable (10m)', price: 450, qty: 2 },
                    { name: 'Wireless UHF Lapel Microphone Kit', price: 1850, qty: 1 },
                    { name: 'Heavy-Duty Aluminum Camera Tripod', price: 1200, qty: 1 },
                    { name: 'Studio LED Stage Light Panel 60W', price: 2500, qty: 2 },
                    { name: 'Power Extension Reel & Surge Strip', price: 350, qty: 2 }
                  ].map((preset, pIdx) => (
                    <button
                      key={pIdx}
                      type="button"
                      onClick={() => {
                        const newItems = [...reqItems, { item_name: preset.name, quantity: preset.qty, unit_price: preset.price }];
                        setReqItems(newItems);
                      }}
                      className="px-2.5 py-1 bg-white hover:bg-indigo-50 text-slate-700 hover:text-indigo-800 rounded-lg border border-slate-200 font-semibold cursor-pointer shrink-0 transition-colors"
                    >
                      + {preset.name} (SLE {preset.price.toLocaleString()})
                    </button>
                  ))}
                </div>

                {/* Itemized Table Header */}
                <div className="hidden sm:grid grid-cols-12 gap-2 px-3 py-2 bg-slate-200/70 rounded-xl font-extrabold text-[11px] text-slate-700 uppercase tracking-wider">
                  <div className="col-span-5">Item Description & Specification</div>
                  <div className="col-span-2 text-center">Quantity</div>
                  <div className="col-span-2 text-right">Unit Price ({reqBaseCurrency})</div>
                  <div className="col-span-2 text-right">Line Subtotal</div>
                  <div className="col-span-1 text-center">Action</div>
                </div>

                {/* Itemized Rows */}
                <div className="space-y-2">
                  {reqItems.map((item, idx) => {
                    const lineSubtotal = (Number(item.quantity || 1) * Number(item.unit_price || 0));
                    return (
                      <div key={idx} className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs space-y-2 sm:space-y-0 transition-all hover:border-slate-300">
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                          {/* Item Name */}
                          <div className="sm:col-span-5">
                            <label className="sm:hidden text-[10px] font-bold text-slate-400 block mb-0.5">Item Specification</label>
                            <input
                              type="text"
                              required
                              placeholder="e.g. Sony FX3 Cinema Camera Body or SDI Cable"
                              value={item.item_name}
                              onChange={e => handleUpdateReqItemRow(idx, 'item_name', e.target.value)}
                              className="w-full p-2 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-900 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                            />
                          </div>

                          {/* Quantity */}
                          <div className="sm:col-span-2">
                            <label className="sm:hidden text-[10px] font-bold text-slate-400 block mb-0.5">Quantity</label>
                            <div className="flex items-center justify-center bg-slate-50 border border-slate-200 rounded-lg p-0.5">
                              <button
                                type="button"
                                onClick={() => handleUpdateReqItemRow(idx, 'quantity', Math.max(1, Number(item.quantity || 1) - 1))}
                                className="w-6 h-6 rounded flex items-center justify-center font-black text-slate-600 hover:bg-slate-200 cursor-pointer"
                              >
                                -
                              </button>
                              <input
                                type="number"
                                min={1}
                                required
                                value={item.quantity}
                                onChange={e => handleUpdateReqItemRow(idx, 'quantity', e.target.value)}
                                className="w-12 text-center bg-transparent text-xs font-black text-slate-900 font-mono focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleUpdateReqItemRow(idx, 'quantity', Number(item.quantity || 1) + 1)}
                                className="w-6 h-6 rounded flex items-center justify-center font-black text-slate-600 hover:bg-slate-200 cursor-pointer"
                              >
                                +
                              </button>
                            </div>
                          </div>

                          {/* Unit Price */}
                          <div className="sm:col-span-2">
                            <label className="sm:hidden text-[10px] font-bold text-slate-400 block mb-0.5">Unit Price ({reqBaseCurrency})</label>
                            <div className="relative">
                              <span className="absolute left-2.5 top-2 text-[10px] font-bold text-slate-400 font-mono">{reqBaseCurrency}</span>
                              <input
                                type="number"
                                min={0}
                                required
                                placeholder="0.00"
                                value={item.unit_price}
                                onChange={e => handleUpdateReqItemRow(idx, 'unit_price', e.target.value)}
                                className="w-full pl-9 pr-2 py-2 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-xs font-black font-mono text-slate-900 text-right focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                              />
                            </div>
                          </div>

                          {/* Line Total */}
                          <div className="sm:col-span-2 text-right">
                            <label className="sm:hidden text-[10px] font-bold text-slate-400 block mb-0.5">Line Total</label>
                            <div className="py-2 px-2.5 bg-indigo-50/70 border border-indigo-100 rounded-lg font-black text-indigo-900 font-mono text-xs text-right">
                              {reqBaseCurrency} {lineSubtotal.toLocaleString()}
                            </div>
                          </div>

                          {/* Action */}
                          <div className="sm:col-span-1 flex justify-center">
                            {reqItems.length > 1 ? (
                              <button
                                type="button"
                                onClick={() => handleRemoveReqItemRow(idx)}
                                className="p-2 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer transition-colors"
                                title="Remove line item"
                              >
                                <X size={16} />
                              </button>
                            ) : (
                              <span className="text-[10px] text-slate-300 font-mono">1 item min</span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Calculation Summary Footer Bar */}
                <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-indigo-900 text-white p-3.5 rounded-xl shadow-md">
                  <div className="flex items-center gap-4 text-xs">
                    <div>
                      <span className="text-indigo-300 block text-[10px] uppercase font-bold tracking-wider">Line Items</span>
                      <span className="font-black font-mono text-sm">{reqItems.length} items</span>
                    </div>
                    <div className="h-6 w-px bg-indigo-700"></div>
                    <div>
                      <span className="text-indigo-300 block text-[10px] uppercase font-bold tracking-wider">Total Quantity</span>
                      <span className="font-black font-mono text-sm">
                        {reqItems.reduce((sum, item) => sum + Number(item.quantity || 1), 0)} units
                      </span>
                    </div>
                  </div>

                  <div className="text-left sm:text-right w-full sm:w-auto border-t sm:border-t-0 border-indigo-800 pt-2 sm:pt-0">
                    <span className="text-indigo-300 block text-[10px] uppercase font-extrabold tracking-wider">Calculated Total Requested Budget</span>
                    <span className="text-emerald-400 font-mono font-black text-xl tracking-tight">
                      {reqBaseCurrency} {reqItems.reduce((sum, item) => sum + (Number(item.quantity || 1) * Number(item.unit_price || 0)), 0).toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>

              {/* SECTION 3: VENDOR QUOTE REFERENCE */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-3">
                <div className="flex items-center gap-2 font-black text-slate-900 text-sm">
                  <span className="w-6 h-6 rounded-lg bg-indigo-600 text-white flex items-center justify-center text-xs">3</span>
                  <span>Vendor Quote Reference</span>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-600">
                  Finance selects the payment channel and beneficiary only after the requisition has completed its approval workflow. Do not include bank or mobile-money account details in this request.
                </p>
                <div>
                  <label className="font-extrabold text-slate-700 block mb-1">Vendor Proforma Reference / Link</label>
                  <input
                    type="text"
                    placeholder="e.g. Proforma #TECH-SL-9912"
                    value={reqVendorQuote}
                    onChange={e => setReqVendorQuote(e.target.value)}
                    className="w-full p-2.5 bg-white border border-slate-200 rounded-xl"
                  />
                </div>
                <p className="text-[10px] text-slate-500">Amounts are entered in the church base currency: {reqBaseCurrency}{reqOptionsLoading ? ' (loading currency setup…)' : ''}.</p>
              </div>

              {/* SECTION 4: FORM ACTIONS BAR */}
              <div className="flex flex-col sm:flex-row justify-between items-center gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    const formattedItems: RequisitionItem[] = reqItems.map((item, idx) => ({
                      id: `item-${Date.now()}-${idx}`,
                      item_name: item.item_name || 'Equipment Item',
                      quantity: Number(item.quantity) || 1,
                      unit_price: Number(item.unit_price) || 0,
                      total_price: (Number(item.quantity) || 1) * (Number(item.unit_price) || 0)
                    }));
                    const totalReqAmount = formattedItems.reduce((sum, item) => sum + item.total_price, 0);

                    const draftReq: DepartmentRequisition = {
                      id: editingReqId || `req-${Date.now()}`,
                      requisition_number: editingReqNum || `REQ-2026-00${requisitions.length + 1}`,
                      department_name: reqDept,
                      applicant_name: reqApplicantName.trim() || `${profile?.first_name} ${profile?.last_name}`,
                      applicant_role: reqApplicantRole.trim() || 'Ministry Leader',
                      title: reqTitle.trim() || 'Equipment Procurement Request',
                      description: reqDesc.trim(),
                      requested_amount: totalReqAmount > 0 ? totalReqAmount : 5000,
                      currency: reqBaseCurrency,
                      priority: reqPriority,
                      status: 'draft',
                      created_at: new Date().toISOString(),
                      needed_by_date: reqNeededDate || new Date(Date.now() + 86400000 * 14).toISOString().slice(0, 10),
                      vendor_quote_url: reqVendorQuote.trim() || undefined,
                      items: formattedItems
                    };

                    setPreviewProposal(draftReq);
                    setShowProposalPreviewModal(true);
                  }}
                  className="w-full sm:w-auto px-4 py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-extrabold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer border border-indigo-200"
                >
                  <Eye size={15} /> Preview Requisition
                </button>

                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
                  <button
                    type="button"
                    disabled={reqSubmitting}
                    onClick={() => setShowProposalModal(false)}
                    className="px-4 py-2.5 text-slate-500 font-bold hover:bg-slate-100 rounded-xl cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>

                  <button
                    type="button"
                    disabled={reqSubmitting}
                    onClick={() => handleSaveFundingProposal(true)}
                    className="px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-xl text-xs flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50"
                  >
                    <Clock size={15} /> Save as Draft
                  </button>

                  <button
                    type="submit"
                    disabled={reqOptionsLoading || reqSubmitting || !canLeader('submit_requisitions')}
                    className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-xl text-xs shadow-md shadow-indigo-100 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Send size={15} /> {reqSubmitting ? 'Submitting…' : 'Submit Proposal'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- EXPENDITURE RECONCILIATION & RECEIPT UPLOAD MODAL --- */}
      {reconcileReq && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[100] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 space-y-4 my-auto">
            <div className="flex justify-between items-center pb-3 border-b border-slate-100">
              <div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-teal-100 text-teal-800">
                  Post-Disbursement Audit Governance
                </span>
                <h3 className="text-lg font-black text-slate-900 mt-0.5">Expenditure Report & Receipt Upload</h3>
              </div>
              <button onClick={() => setReconcileReq(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X size={20} />
              </button>
            </div>

            {/* Explanatory Banner: What is Reconcile Spending? */}
            <div className="p-3.5 bg-indigo-50/80 border border-indigo-200 rounded-2xl text-xs space-y-1 text-indigo-950">
              <div className="font-extrabold flex items-center gap-1.5 text-indigo-900">
                <AlertCircle size={15} className="text-indigo-600 shrink-0" />
                What is Reconcile Spending & Upload Receipt?
              </div>
              <p className="text-[11px] leading-relaxed text-indigo-900/80">
                This is the post-disbursement audit step in church financial governance. After Finance disburses budget to your department, you spend it with vendors and then upload/scan the physical tax receipt proof here. You also report the actual amount spent and return any unspent balance to treasury. Completing this keeps your ministry in <strong>Good Standing</strong> for future funding!
              </p>
            </div>

            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-400">Proposal ID:</span>
                <strong className="text-indigo-600 font-mono">{reconcileReq.requisition_number}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Department:</span>
                <strong className="text-slate-800">{reconcileReq.department_name}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Title:</span>
                <span className="font-bold text-slate-900">{reconcileReq.title}</span>
              </div>
              <div className="flex justify-between pt-1 border-t border-slate-200">
                <span className="text-slate-400">Disbursed Amount:</span>
                <strong className="text-emerald-700 font-black text-sm">{reconcileReq.currency || 'SLE'} {reconcileReq.requested_amount.toLocaleString()}</strong>
              </div>
            </div>

            <form onSubmit={handleConfirmReconciliation} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-extrabold text-slate-700 block mb-1">Actual Amount Spent ({reconcileReq.currency || 'SLE'}) *</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={actualSpentInput}
                    onChange={e => setActualSpentInput(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold font-mono text-slate-900"
                  />
                </div>

                <div>
                  <label className="font-extrabold text-slate-700 block mb-1">Unspent Returned ({reconcileReq.currency || 'SLE'})</label>
                  <input
                    type="number"
                    readOnly
                    value={Math.max(0, reconcileReq.requested_amount - (Number(actualSpentInput) || 0))}
                    className="w-full p-2.5 bg-slate-100 border border-slate-200 rounded-xl font-bold font-mono text-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="font-extrabold text-slate-700 block mb-1">Vendor Tax Receipt Proof Ref / File Name *</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    placeholder="e.g. Freetown_TechZone_Tax_Receipt_Signed.pdf"
                    value={receiptProofInput}
                    onChange={e => setReceiptProofInput(e.target.value)}
                    className="flex-1 p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold font-mono text-indigo-700"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setScannerContext('reconciliation');
                      setShowDocumentScanner(true);
                    }}
                    className="px-3.5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 shadow-xs"
                  >
                    <Camera size={14} /> Scan Photo
                  </button>
                </div>
              </div>

              {scannedReceiptUrl && (
                <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between text-xs">
                  <span className="font-bold text-emerald-800 flex items-center gap-1.5">
                    <CheckCircle2 size={14} className="text-emerald-600" /> Scanned Receipt Photo Attached
                  </span>
                  <button
                    type="button"
                    onClick={() => setInspectingReceiptUrl(scannedReceiptUrl)}
                    className="text-indigo-600 hover:text-indigo-800 font-bold text-[11px] underline"
                  >
                    Preview
                  </button>
                </div>
              )}

              <div>
                <label className="font-extrabold text-slate-700 block mb-1">Itemized Spending Report & Explanations *</label>
                <textarea
                  rows={3}
                  required
                  placeholder="Summarize how the funds were disbursed, vendor invoice details, and item condition..."
                  value={receiptNotesInput}
                  onChange={e => setReceiptNotesInput(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setReconcileReq(null)} className="px-4 py-2 text-slate-500 font-bold">
                  Cancel
                </button>
                <button type="submit" className="px-6 py-2.5 bg-teal-700 hover:bg-teal-800 text-white font-black rounded-xl shadow-md cursor-pointer flex items-center gap-1.5">
                  <CheckCircle2 size={16} /> Submit Receipt & Reconcile Spending
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- RECORD DEPARTMENT LEDGER ENTRY MODAL --- */}
      {showDeptRecordModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[100] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl border border-slate-200 space-y-4 my-auto">
            <div className="flex justify-between items-center pb-3 border-b border-slate-100">
              <div>
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                  deptRecordType === 'income' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                }`}>
                  {activeDept} Treasury
                </span>
                <h3 className="text-lg font-black text-slate-900 mt-0.5">
                  Record Department {deptRecordType === 'income' ? 'Income' : 'Expense'}
                </h3>
              </div>
              <button onClick={() => setShowDeptRecordModal(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveDeptRecord} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setDeptRecordType('income');
                    setDeptRecordCategory('Ministry Offering & Grants');
                  }}
                  className={`py-2 rounded-lg font-black transition-all cursor-pointer ${
                    deptRecordType === 'income' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600'
                  }`}
                >
                  + Income Entry
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeptRecordType('expense');
                    setDeptRecordCategory('Equipment Maintenance & Supplies');
                  }}
                  className={`py-2 rounded-lg font-black transition-all cursor-pointer ${
                    deptRecordType === 'expense' ? 'bg-rose-600 text-white shadow-xs' : 'text-slate-600'
                  }`}
                >
                  - Expense Entry
                </button>
              </div>

              <div>
                <label className="font-extrabold text-slate-700 block mb-1">Category *</label>
                <select
                  value={deptRecordCategory}
                  onChange={e => setDeptRecordCategory(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold cursor-pointer"
                >
                  {deptRecordType === 'income' ? (
                    <>
                      <option value="Ministry Offering & Grants">Ministry Offering & Grants</option>
                      <option value="Event Registration Collections">Event Registration Collections</option>
                      <option value="Special Ministry Sponsorship">Special Ministry Sponsorship</option>
                      <option value="Internal Department Allocation">Internal Department Allocation</option>
                    </>
                  ) : (
                    <>
                      <option value="Equipment Maintenance & Supplies">Equipment Maintenance & Supplies</option>
                      <option value="Event Refreshments & Catering">Event Refreshments & Catering</option>
                      <option value="Logistics & Transportation">Logistics & Transportation</option>
                      <option value="Software Subscriptions & Cloud Media">Software Subscriptions & Cloud Media</option>
                      <option value="Honorarium & Guest Speakers">Honorarium & Guest Speakers</option>
                    </>
                  )}
                </select>
              </div>

              <div>
                <label className="font-extrabold text-slate-700 block mb-1">Description / Purpose *</label>
                <input
                  type="text"
                  required
                  placeholder={deptRecordType === 'income' ? 'e.g. Sunday Service Youth Offering Collection' : 'e.g. Replacement SDI cables and tripod mounting plates'}
                  value={deptRecordDesc}
                  onChange={e => setDeptRecordDesc(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-extrabold text-slate-700 block mb-1">Amount (SLE) *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    placeholder="0.00"
                    value={deptRecordAmount}
                    onChange={e => setDeptRecordAmount(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold font-mono text-slate-900"
                  />
                </div>

                <div>
                  <label className="font-extrabold text-slate-700 block mb-1">Vendor / Payer</label>
                  <input
                    type="text"
                    placeholder={deptRecordType === 'income' ? 'e.g. Congregation' : 'e.g. Freetown TechZone'}
                    value={deptRecordVendor}
                    onChange={e => setDeptRecordVendor(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-extrabold text-slate-700 block mb-1">Payment Method</label>
                  <select
                    value={deptRecordMethod}
                    onChange={e => setDeptRecordMethod(e.target.value as any)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold cursor-pointer"
                  >
                    <option value="cash">Petty Cash</option>
                    <option value="mobile_money">Mobile Money</option>
                    <option value="bank_transfer">Bank Wire</option>
                  </select>
                </div>

                <div>
                  <label className="font-extrabold text-slate-700 block mb-1">Receipt Attachment</label>
                  <button
                    type="button"
                    onClick={() => {
                      setScannerContext('ledger');
                      setShowDocumentScanner(true);
                    }}
                    className="w-full p-2.5 bg-indigo-50 border border-indigo-200 text-indigo-700 rounded-xl font-bold hover:bg-indigo-100 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Camera size={14} /> {scannedReceiptUrl ? 'Receipt Attached ✓' : 'Scan Receipt'}
                  </button>
                </div>
              </div>

              {scannedReceiptUrl && (
                <div className="p-2 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between text-[11px]">
                  <span className="font-bold text-emerald-800">Scanned Receipt Proof Attached</span>
                  <button type="button" onClick={() => setScannedReceiptUrl(null)} className="text-emerald-700 hover:text-emerald-900">
                    <X size={14} />
                  </button>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setShowDeptRecordModal(false)} className="px-4 py-2 text-slate-500 font-bold">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-xl shadow-md cursor-pointer">
                  Save Ledger Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- DOCUMENT SCANNER UI MODAL --- */}
      {showDocumentScanner && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-xs z-[110] flex items-center justify-center p-4 overflow-y-auto">
          <ReceiptDocumentScanner
            initialImage={scannedReceiptUrl || undefined}
            onCaptureReceipt={(imgUrl, detectedVendor, detectedAmount) => {
              setScannedReceiptUrl(imgUrl);
              setShowDocumentScanner(false);
              if (scannerContext === 'ledger' && showDeptRecordModal) {
                if (detectedVendor && !deptRecordVendor) setDeptRecordVendor(detectedVendor);
                if (detectedAmount && !deptRecordAmount) setDeptRecordAmount(String(detectedAmount));
              } else if (scannerContext === 'reconciliation' && reconcileReq) {
                if (detectedAmount && !actualSpentInput) setActualSpentInput(String(detectedAmount));
              }
            }}
            onCancel={() => setShowDocumentScanner(false)}
          />
        </div>
      )}

      {/* --- FULL RESOLUTION RECEIPT PROOF INSPECTOR MODAL --- */}
      {inspectingReceiptUrl && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-[120] flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl p-4 max-w-xl w-full space-y-3 shadow-2xl">
            <div className="flex justify-between items-center text-white pb-2 border-b border-slate-800">
              <span className="text-xs font-black uppercase text-indigo-400 flex items-center gap-1.5">
                <Eye size={14} /> Scanned Receipt Proof Inspector
              </span>
              <button onClick={() => setInspectingReceiptUrl(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X size={18} />
              </button>
            </div>
            <div className="bg-slate-950 p-2 rounded-2xl flex items-center justify-center max-h-[70vh] overflow-auto">
              <img src={inspectingReceiptUrl} alt="Receipt Proof" className="max-w-full max-h-[65vh] object-contain rounded-xl bg-white" />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setInspectingReceiptUrl(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- INCOME & EXPENSE REPORT GENERATOR MODAL --- */}
      {showReportGeneratorModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[100] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 space-y-4 my-auto">
            <div className="flex justify-between items-center pb-3 border-b border-slate-100">
              <div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-100 text-indigo-800">
                  Income & Expense Module Reports
                </span>
                <h3 className="text-lg font-black text-slate-900 mt-0.5">Generate Financial Operations Report</h3>
              </div>
              <button onClick={() => setShowReportGeneratorModal(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X size={20} />
              </button>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-600 leading-relaxed">
              Generate official financial audit statements and itemized transaction sheets derived exclusively from the <strong className="text-slate-900">{activeDept}</strong> Income & Expense Treasury Ledger.
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="font-extrabold text-slate-700 block mb-1.5">1. Select Report Scope *</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setReportFilterType('all')}
                    className={`p-3 rounded-xl border text-center font-extrabold transition-all cursor-pointer ${
                      reportFilterType === 'all'
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Combined (Income & Expense)
                  </button>

                  <button
                    type="button"
                    onClick={() => setReportFilterType('income')}
                    className={`p-3 rounded-xl border text-center font-extrabold transition-all cursor-pointer ${
                      reportFilterType === 'income'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Income & Offerings Only
                  </button>

                  <button
                    type="button"
                    onClick={() => setReportFilterType('expense')}
                    className={`p-3 rounded-xl border text-center font-extrabold transition-all cursor-pointer ${
                      reportFilterType === 'expense'
                        ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Expenses & Spending Only
                  </button>
                </div>
              </div>

              <div>
                <label className="font-extrabold text-slate-700 block mb-1.5">2. Select Accounting Timeframe *</label>
                <select
                  value={reportDateRange}
                  onChange={e => setReportDateRange(e.target.value as any)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold cursor-pointer"
                >
                  <option value="all">All-Time Cumulative Ledger Records</option>
                  <option value="this_month">Current Month (30-Day Activity)</option>
                  <option value="this_quarter">Current Financial Quarter</option>
                  <option value="this_year">Current Fiscal Year (2026)</option>
                </select>
              </div>

              <div className="p-3 bg-indigo-50/60 border border-indigo-100 rounded-2xl flex justify-between items-center text-xs">
                <div>
                  <span className="font-bold text-slate-900 block">Report Target Ministry:</span>
                  <span className="text-indigo-700 font-extrabold">{activeDept}</span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-slate-500 font-semibold block">Source Ledger:</span>
                  <span className="text-xs font-mono font-black text-emerald-700">Income & Expense Module</span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    handleGenerateDeptFinancialPDFReport(activeDept, reportFilterType, reportDateRange);
                    setShowReportGeneratorModal(false);
                  }}
                  className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-md"
                >
                  <Printer size={15} /> Print / Download PDF Report
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowReportGeneratorModal(false);
                    setProposalSuccessToast(`Official ${reportFilterType.toUpperCase()} Financial Report for ${activeDept} submitted to Finance Officer Sahr Sesay & Pastoral Board for formal review!`);
                    setTimeout(() => setProposalSuccessToast(null), 6000);
                  }}
                  className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-md"
                >
                  <Send size={15} /> Submit Report to Finance
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* --- PROPOSAL & PROFORMA INVOICE PREVIEW / EDIT MODAL --- */}
      {showProposalPreviewModal && previewProposal && (
        <div className="fixed inset-0 bg-slate-900/75 backdrop-blur-xs z-[110] flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-slate-100 rounded-3xl p-4 sm:p-6 max-w-4xl w-full shadow-2xl border border-slate-300 space-y-4 my-auto">
            {/* Top Modal Navigation & View Mode Switcher */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-3 border-b border-slate-300">
              <div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-100 text-indigo-900">
                  Official Church Financial Document
                </span>
                <h3 className="text-xl font-black text-slate-900 tracking-tight mt-0.5">
                  Funding Requisition Preview
                </h3>
              </div>

              {/* View Selector Tabs */}
              <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
                <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-300 shadow-xs">
                  <button
                    type="button"
                    onClick={() => setPreviewTab('invoice')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
                      previewTab === 'invoice'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <Eye size={14} /> Invoice View
                  </button>

                  <button
                    type="button"
                    onClick={() => setPreviewTab('edit')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
                      previewTab === 'edit'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <Plus size={14} /> Edit Invoice Data
                  </button>
                </div>

                <button
                  onClick={() => setShowProposalPreviewModal(false)}
                  className="text-slate-400 hover:text-slate-600 cursor-pointer p-1.5 rounded-lg hover:bg-slate-200"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* TAB 1: AUTHENTIC INVOICE DOCUMENT DESIGN */}
            {previewTab === 'invoice' && (
              <div className="bg-white rounded-2xl p-6 sm:p-8 border border-slate-300 shadow-lg space-y-6 text-slate-900 font-sans relative overflow-hidden">
                {/* Watermark Status Stamp */}
                <div className="absolute top-6 right-6 opacity-15 pointer-events-none transform rotate-[-12deg] select-none text-right">
                  <div className="text-4xl sm:text-5xl font-black uppercase tracking-widest text-indigo-900 border-4 border-indigo-900 p-2 rounded-xl">
                    {previewProposal.status === 'draft' ? 'DRAFT' : previewProposal.status.replace(/_/g, ' ')}
                  </div>
                </div>

                {/* Invoice Document Header */}
                <div className="flex flex-col sm:flex-row justify-between items-start gap-4 pb-6 border-b-2 border-indigo-950">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <div className="w-8 h-8 rounded-lg bg-indigo-900 text-white font-black flex items-center justify-center text-sm shadow-xs">
                        GC
                      </div>
                      <div>
                        <h2 className="text-sm font-black uppercase tracking-wider text-indigo-950">
                          Grace Cathedral International
                        </h2>
                        <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block">
                          Office of General Treasury & Procurement
                        </span>
                      </div>
                    </div>
                    <div className="mt-3">
                      <h1 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-slate-950">
                        Funding Requisition
                      </h1>
                      <p className="text-xs text-slate-500 font-medium mt-0.5">
                        Official document for ministry equipment acquisition & budget allocation.
                      </p>
                    </div>
                  </div>

                  <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 text-right w-full sm:w-auto font-mono text-xs space-y-1 shrink-0">
                    <div>
                      <span className="text-[10px] font-extrabold uppercase text-slate-400 block tracking-wider">Invoice No.</span>
                      <strong className="text-indigo-900 text-sm font-black">{previewProposal.requisition_number}</strong>
                    </div>
                    <div className="pt-1 border-t border-slate-200">
                      <span className="text-slate-500">Date Issued:</span>{' '}
                      <strong className="text-slate-800">{new Date(previewProposal.created_at).toLocaleDateString()}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Needed By:</span>{' '}
                      <strong className="text-amber-700">{previewProposal.needed_by_date || 'Within 14 Days'}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Priority:</span>{' '}
                      <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 font-black text-[10px] uppercase">
                        {previewProposal.priority}
                      </span>
                    </div>
                  </div>
                </div>

                {/* From / To Entities Section */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/90 space-y-1">
                    <span className="text-[10px] font-black uppercase tracking-wider text-indigo-600 block">
                      ISSUED BY (REQUESTING MINISTRY):
                    </span>
                    <h3 className="font-black text-slate-900 text-sm">{previewProposal.department_name}</h3>
                    <p className="text-slate-600 font-semibold">
                      Leader: <strong>{previewProposal.applicant_name}</strong> ({previewProposal.applicant_role || 'Ministry Lead'})
                    </p>
                    <p className="text-slate-400 text-[11px]">Grace Cathedral Main Campus • Freetown, Sierra Leone</p>
                  </div>

                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/90 space-y-1">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block">
                      SUBMITTED FOR APPROVAL:
                    </span>
                    <h3 className="font-black text-slate-900 text-sm">Configured Requisition Approvers</h3>
                    <p className="text-slate-600 font-semibold">
                      Attention: <strong>Configured Requisition Approvers</strong>
                    </p>
                    <p className="text-slate-400 text-[11px]">Payment channel and beneficiary are selected by Finance after requisition approval.</p>
                  </div>
                </div>

                {/* Subject & Purpose */}
                <div className="p-3.5 bg-indigo-50/60 rounded-2xl border border-indigo-100 text-xs space-y-1">
                  <span className="text-[10px] font-black uppercase tracking-wider text-indigo-800 block">
                    PROPOSAL SUBJECT & EXECUTIVE PURPOSE:
                  </span>
                  <div className="font-black text-slate-900 text-sm">{previewProposal.title}</div>
                  <p className="text-slate-600 leading-relaxed italic">{previewProposal.description || 'No detailed justification provided.'}</p>
                </div>

                {/* Itemized Purchase Table */}
                <div className="space-y-2">
                  <h4 className="text-xs font-black uppercase text-slate-700 tracking-wider">
                    Itemized Procurement Breakdown
                  </h4>
                  <div className="border border-slate-200 rounded-2xl overflow-hidden">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-900 text-white font-extrabold text-[11px] uppercase tracking-wider">
                          <th className="py-2.5 px-3 text-center w-10">#</th>
                          <th className="py-2.5 px-4">Item Description & Specifications</th>
                          <th className="py-2.5 px-3 text-center w-16">Qty</th>
                          <th className="py-2.5 px-4 text-right">Unit Price ({previewProposal.currency || reqBaseCurrency})</th>
                          <th className="py-2.5 px-4 text-right">Line Subtotal ({previewProposal.currency || reqBaseCurrency})</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {previewProposal.items.map((item, idx) => {
                          const lineTotal = (Number(item.quantity || 1) * Number(item.unit_price || 0));
                          return (
                            <tr key={idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/60'}>
                              <td className="py-3 px-3 text-center font-mono font-bold text-slate-400">{idx + 1}</td>
                              <td className="py-3 px-4 font-bold text-slate-900">{item.item_name}</td>
                              <td className="py-3 px-3 text-center font-mono font-bold text-slate-700">{item.quantity}</td>
                              <td className="py-3 px-4 text-right font-mono text-slate-700">{item.unit_price.toLocaleString()}</td>
                              <td className="py-3 px-4 text-right font-mono font-black text-indigo-950">
                                {lineTotal.toLocaleString()}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Requisition Totals & Summary Block */}
                <div className="flex flex-col sm:flex-row justify-between items-start gap-4 pt-2">
                  <div className="w-full sm:w-1/2 p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-1.5 text-xs">
                    <span className="font-extrabold text-slate-700 block">Vendor Quote & Payment Workflow</span>
                    <p className="text-[11px] text-slate-500">
                      This requisition does not create or authorize a payment. Finance will select the payment account and method after all approval steps are complete.
                    </p>
                    {previewProposal.vendor_quote_url && (
                      <p className="text-[11px] text-slate-500">
                        Vendor Quote Ref: <strong className="text-indigo-700 font-mono">{previewProposal.vendor_quote_url}</strong>
                      </p>
                    )}
                  </div>

                  <div className="w-full sm:w-1/2 bg-slate-900 text-white p-4 rounded-2xl space-y-2 text-xs font-mono">
                    <div className="flex justify-between text-slate-300">
                      <span>Items Subtotal:</span>
                      <span>
                        {previewProposal.currency || reqBaseCurrency} {previewProposal.items.reduce((s, i) => s + (Number(i.quantity || 1) * Number(i.unit_price || 0)), 0).toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-400 text-[11px]">
                      <span>Tax / Import Duty (0% Exempt):</span>
                      <span>{previewProposal.currency || reqBaseCurrency} 0.00</span>
                    </div>
                    <div className="pt-2 border-t border-slate-700 flex justify-between items-center text-sm font-black">
                      <span className="text-amber-400 uppercase font-sans">Total Requested Budget:</span>
                      <span className="text-emerald-400 text-lg">
                        {previewProposal.currency || reqBaseCurrency} {previewProposal.items.reduce((s, i) => s + (Number(i.quantity || 1) * Number(i.unit_price || 0)), 0).toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Official Signature Lines */}
                <div className="pt-6 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4 text-center text-xs">
                  <div className="space-y-2">
                    <div className="h-10 border-b border-slate-400 flex items-end justify-center pb-1">
                      <span className="font-serif italic font-bold text-indigo-900 text-sm">{previewProposal.applicant_name}</span>
                    </div>
                    <div>
                      <strong className="block text-slate-900">{previewProposal.applicant_name}</strong>
                      <span className="text-[10px] text-slate-400 block font-semibold">Department Leader Signatory</span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="h-10 border-b border-slate-300 flex items-end justify-center pb-1">
                      <span className="text-[10px] font-bold text-slate-400 uppercase">
                        {previewProposal.status === 'draft' ? '[ Pending Pastoral Review ]' : 'Pastor Approved ✓'}
                      </span>
                    </div>
                    <div>
                      <strong className="block text-slate-900">Senior Pastor Board</strong>
                      <span className="text-[10px] text-slate-400 block font-semibold">Ecclesiastical Approval</span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="h-10 border-b border-slate-300 flex items-end justify-center pb-1">
                      <span className="text-[10px] font-bold text-slate-400 uppercase">
                        {['disbursed', 'reconciled', 'settled'].includes(previewProposal.status) ? 'Disbursed ✓' : '[ Pending Treasury Wire ]'}
                      </span>
                    </div>
                    <div>
                      <strong className="block text-slate-900">Finance Officer Sahr Sesay</strong>
                      <span className="text-[10px] text-slate-400 block font-semibold">Disbursement & Audit</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: INTERACTIVE EDIT PROPOSAL DATA */}
            {previewTab === 'edit' && (
              <div className="bg-white rounded-2xl p-6 border border-slate-300 shadow-sm space-y-4 text-xs">
                <div className="flex justify-between items-center pb-2 border-b border-slate-100">
                  <h4 className="font-black text-slate-900 text-sm">Edit Invoice Metadata & Items</h4>
                  <span className="text-[11px] text-indigo-600 font-bold">Changes update invoice preview immediately</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-extrabold text-slate-700 block mb-1">Proposal Title *</label>
                    <input
                      type="text"
                      value={previewProposal.title}
                      onChange={e => setPreviewProposal({ ...previewProposal, title: e.target.value })}
                      className="w-full p-2.5 bg-slate-50 focus:bg-white border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-extrabold text-slate-700 block mb-1">Priority Level</label>
                    <select
                      value={previewProposal.priority}
                      onChange={e => setPreviewProposal({ ...previewProposal, priority: e.target.value as any })}
                      className="w-full p-2.5 bg-slate-50 focus:bg-white border border-slate-200 rounded-xl font-bold cursor-pointer"
                    >
                      <option value="low">Low Priority</option>
                      <option value="medium">Medium Priority</option>
                      <option value="high">High Priority</option>
                      <option value="urgent">Urgent Priority</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="font-extrabold text-slate-700 block mb-1">Justification & Context</label>
                  <textarea
                    rows={2}
                    value={previewProposal.description}
                    onChange={e => setPreviewProposal({ ...previewProposal, description: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 focus:bg-white border border-slate-200 rounded-xl"
                  />
                </div>

                {/* Editable Items */}
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex justify-between items-center pb-1">
                    <span className="font-extrabold text-slate-800 text-xs">Itemized Invoice Items</span>
                    <button
                      type="button"
                      onClick={() => {
                        const newItems = [
                          ...previewProposal.items,
                          { id: `item-${Date.now()}`, item_name: 'New Equipment Spec', quantity: 1, unit_price: 500, total_price: 500 }
                        ];
                        setPreviewProposal({ ...previewProposal, items: newItems });
                      }}
                      className="text-xs font-black text-indigo-600 hover:text-indigo-800 flex items-center gap-1 cursor-pointer"
                    >
                      <Plus size={14} /> Add Line Item
                    </button>
                  </div>

                  <div className="space-y-2">
                    {previewProposal.items.map((item, idx) => (
                      <div key={idx} className="flex flex-col sm:flex-row items-center gap-2 bg-white p-2 rounded-lg border border-slate-200">
                        <input
                          type="text"
                          value={item.item_name}
                          onChange={e => {
                            const newItems = [...previewProposal.items];
                            newItems[idx].item_name = e.target.value;
                            setPreviewProposal({ ...previewProposal, items: newItems });
                          }}
                          className="flex-1 p-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold"
                        />
                        <div className="flex items-center gap-2 w-full sm:w-auto">
                          <input
                            type="number"
                            min={1}
                            value={item.quantity}
                            onChange={e => {
                              const newItems = [...previewProposal.items];
                              const qty = Number(e.target.value) || 1;
                              newItems[idx].quantity = qty;
                              newItems[idx].total_price = qty * (newItems[idx].unit_price || 0);
                              setPreviewProposal({ ...previewProposal, items: newItems });
                            }}
                            className="w-16 p-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-center font-bold"
                          />
                          <input
                            type="number"
                            min={0}
                            value={item.unit_price}
                            onChange={e => {
                              const newItems = [...previewProposal.items];
                              const price = Number(e.target.value) || 0;
                              newItems[idx].unit_price = price;
                              newItems[idx].total_price = (newItems[idx].quantity || 1) * price;
                              setPreviewProposal({ ...previewProposal, items: newItems });
                            }}
                            className="w-28 p-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold font-mono text-right"
                          />
                          <span className="text-xs font-black text-indigo-700 w-24 text-right font-mono">
                            {previewProposal.currency || reqBaseCurrency} {(Number(item.quantity || 1) * Number(item.unit_price || 0)).toLocaleString()}
                          </span>
                          {previewProposal.items.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const newItems = previewProposal.items.filter((_, i) => i !== idx);
                                setPreviewProposal({ ...previewProposal, items: newItems });
                              }}
                              className="text-rose-500 p-1 cursor-pointer"
                            >
                              <X size={16} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="pt-2 border-t border-slate-200 flex justify-between items-center font-black">
                    <span className="text-slate-700">Calculated Proposal Total:</span>
                    <span className="text-indigo-700 font-mono text-sm">
                      SLE {previewProposal.items.reduce((s, i) => s + (Number(i.quantity || 1) * Number(i.unit_price || 0)), 0).toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Modal Actions Footer Bar */}
            <div className="flex flex-col sm:flex-row justify-between items-center gap-3 pt-3 border-t border-slate-300">
              <button
                type="button"
                onClick={() => handlePrintProformaInvoicePDF(previewProposal)}
                className="w-full sm:w-auto px-4 py-2.5 bg-slate-800 hover:bg-slate-900 text-white font-extrabold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Printer size={15} /> Print / Download PDF Invoice
              </button>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={() => setShowProposalPreviewModal(false)}
                  className="px-4 py-2.5 text-slate-500 font-bold hover:bg-slate-200 rounded-xl cursor-pointer"
                >
                  Close
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const draft: DepartmentRequisition = { ...previewProposal, status: 'draft' };
                    handleSaveAndSubmitEditedProposal(draft);
                    setShowProposalPreviewModal(false);
                    setProposalSuccessToast(`Proposal ${draft.requisition_number} updated and saved as Draft.`);
                    setTimeout(() => setProposalSuccessToast(null), 5000);
                  }}
                  className="px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-xl text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Clock size={15} /> Save as Draft
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const submitted: DepartmentRequisition = { ...previewProposal, status: 'pending_pastor_approval' };
                    handleSaveAndSubmitEditedProposal(submitted);
                    setShowProposalPreviewModal(false);
                  }}
                  className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-xl text-xs shadow-md shadow-indigo-100 flex items-center gap-1.5 cursor-pointer"
                >
                  <Send size={15} /> Submit for Approval
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* --- VIEW ROSTER MEMBER MODAL --- */}
      {viewingRosterMember && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl border border-slate-200 space-y-6">
            <div className="flex justify-between items-start pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white font-black text-lg flex items-center justify-center shadow-md">
                  {viewingRosterMember.name ? viewingRosterMember.name[0].toUpperCase() : 'M'}
                </div>
                <div>
                  <h3 className="text-xl font-black text-slate-900">{viewingRosterMember.name}</h3>
                  <span className="text-xs text-indigo-700 font-bold">{viewingRosterMember.role}</span>
                </div>
              </div>
              <button onClick={() => setViewingRosterMember(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer p-1">
                <X size={20} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-1">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Department & Role Title</span>
                <div className="font-extrabold text-slate-900">{activeDept} • {viewingRosterMember.role}</div>
              </div>

              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-1">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Assigned Service / Sunday Duty</span>
                <div className="font-bold text-indigo-700">{viewingRosterMember.duty}</div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-1">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Current Status</span>
                  <div>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                      viewingRosterMember.status === 'Active' ? 'bg-emerald-100 text-emerald-800' :
                      viewingRosterMember.status === 'On Leave' ? 'bg-amber-100 text-amber-800' :
                      'bg-indigo-100 text-indigo-800'
                    }`}>
                      {viewingRosterMember.status}
                    </span>
                  </div>
                </div>

                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-1">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Appointed Since</span>
                  <div className="font-bold text-slate-700">{viewingRosterMember.joined_date || '2023-01-15'}</div>
                </div>
              </div>

              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Contact Information</span>
                <div className="space-y-1 text-slate-700 font-medium">
                  <div>📧 {viewingRosterMember.email || 'No email registered'}</div>
                  <div>📞 {viewingRosterMember.phone || 'No phone registered'}</div>
                </div>
              </div>
            </div>

            <div className="pt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  const m = viewingRosterMember;
                  setViewingRosterMember(null);
                  openEditRosterMember(m);
                }}
                className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-600 text-white font-extrabold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Edit size={14} /> Edit Role & Duty
              </button>

              <button
                type="button"
                onClick={() => setViewingRosterMember(null)}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold rounded-xl text-xs cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- EDIT ROSTER MEMBER MODAL --- */}
      {editingRosterMember && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl border border-slate-200 space-y-6">
            <div className="flex justify-between items-start pb-4 border-b border-slate-100">
              <div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-900">
                  Edit Appointed Roster Role
                </span>
                <h3 className="text-xl font-black text-slate-900 mt-1">Modify Role Title & Duty</h3>
                <p className="text-xs text-slate-500">Update appointed title and service responsibilities for {activeDept}.</p>
              </div>
              <button onClick={() => setEditingRosterMember(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer p-1">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveRosterEdit} className="space-y-4 text-xs">
              {editRosterError && (
                <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">
                  {editRosterError}
                </div>
              )}
              <div>
                <label className="font-extrabold text-slate-700 block mb-1">Congregation Member</label>
                <input
                  type="text"
                  readOnly
                  value={editRosterName}
                  className="w-full p-2.5 bg-slate-100 border border-slate-200 rounded-xl font-bold text-slate-700 outline-none"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  Personal contact details are managed on the central Member Directory record.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-extrabold text-slate-700 block mb-1">Appointed Role Title *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Media Lead / Tenor Singer"
                    value={editRosterRole}
                    onChange={e => setEditRosterRole(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="font-extrabold text-slate-700 block mb-1">Member Status *</label>
                  <select
                    value={editRosterStatus}
                    onChange={e => setEditRosterStatus(e.target.value as any)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="Active">Active</option>
                    <option value="On Leave">On Leave</option>
                    <option value="In Training">In Training</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-extrabold text-slate-700 block mb-1">Assigned Sunday / Service Duty *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Sanctuary Main Stream Switcher"
                  value={editRosterDuty}
                  onChange={e => setEditRosterDuty(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingRosterMember(null)}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-white font-extrabold rounded-xl shadow-xs cursor-pointer"
                >
                  Save Role Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- APPOINT NEW ROSTER MEMBER MODAL --- */}
      {showAddRosterModal && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl border border-slate-200 space-y-6">
            <div className="flex justify-between items-start pb-4 border-b border-slate-100">
              <div>
                {(() => {
                  const lower = (activeDept || '').toLowerCase();
                  const isSocial = lower.includes('youth') || lower.includes('women') || lower.includes('men') || lower.includes('children') || lower.includes('fellowship') || lower.includes('social');
                  return (
                    <>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-100 text-indigo-800">
                        {isSocial ? 'Social Fellowship Member' : 'Service Department Volunteer'}
                      </span>
                      <h3 className="text-xl font-black text-slate-900 mt-1">
                        {isSocial ? `Add Member to ${activeDept}` : `Add Volunteer to ${activeDept}`}
                      </h3>
                      <p className="text-xs text-slate-500">
                        Appoint an active congregation member from the Member Directory (portal access optional).
                      </p>
                    </>
                  );
                })()}
              </div>
              <button onClick={() => setShowAddRosterModal(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer p-1">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleAddRosterMember} className="space-y-4 text-xs">
              {addRosterError && (
                <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">
                  {addRosterError}
                </div>
              )}

              <div className="p-3 bg-indigo-50/70 border border-indigo-200 rounded-2xl space-y-2">
                <label className="font-extrabold text-indigo-900 block">
                  Select Registered Congregation Member *
                </label>
                <select
                  required
                  value={selectedCongregationMemberId}
                  onChange={e => {
                    const mId = e.target.value;
                    setSelectedCongregationMemberId(mId);
                    const found = congregationMembers.find(m => m.id === mId);
                    if (found) {
                      setAddRosterName(`${found.first_name} ${found.last_name}`);
                      setAddRosterEmail(found.email || '');
                      setAddRosterPhone(found.phone || '');
                    } else {
                      setAddRosterName('');
                      setAddRosterEmail('');
                      setAddRosterPhone('');
                    }
                  }}
                  className="w-full p-2.5 bg-white border border-indigo-200 rounded-xl font-bold text-xs text-slate-800 outline-none cursor-pointer"
                >
                  <option value="">-- Choose active congregation member --</option>
                  {eligibleCongregationMembers.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.first_name} {m.last_name} ({hasPortalAccess(m) ? 'Portal enabled' : 'Directory only'})
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-indigo-700 font-medium">
                  Only active members in compatible branches appear here. Both portal-enabled and directory-only members are eligible.
                </p>
              </div>

              {selectedCongregationMemberId && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-slate-900">{addRosterName}</p>
                    <p className="text-[11px] text-slate-500">
                      {[addRosterEmail || 'No email', addRosterPhone || 'No phone'].join(' · ')}
                    </p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-extrabold text-slate-700 block mb-1">Appointed Role Title *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Sound Engineer / Soprano Lead"
                    value={addRosterRole}
                    onChange={e => setAddRosterRole(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="font-extrabold text-slate-700 block mb-1">Initial Status *</label>
                  <select
                    value={addRosterStatus}
                    onChange={e => setAddRosterStatus(e.target.value as any)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="Active">Active</option>
                    <option value="In Training">In Training</option>
                    <option value="On Leave">On Leave</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-extrabold text-slate-700 block mb-1">Assigned Sunday / Service Duty *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Sunday 1st Service Lead"
                  value={addRosterDuty}
                  onChange={e => setAddRosterDuty(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddRosterModal(false)}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!selectedCongregationMemberId}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-extrabold rounded-xl shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <UserPlus size={15} /> Confirm Appointment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- CONFIRM DELETE ROSTER MEMBER MODAL --- */}
      {deletingRosterMember && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-[120] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl border border-slate-200 space-y-5 text-xs animate-in fade-in">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="w-11 h-11 rounded-2xl bg-rose-100 flex items-center justify-center shrink-0">
                <Trash2 size={22} />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900">Remove Roster Member?</h3>
                <p className="text-slate-500 text-xs">Confirm removal from {activeDept}</p>
              </div>
            </div>

            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-1">
              <div className="font-extrabold text-slate-900 text-sm">{deletingRosterMember.name}</div>
              <div className="text-indigo-700 font-bold text-[11px]">{deletingRosterMember.role} • {deletingRosterMember.duty}</div>
              {deletingRosterMember.email && <div className="text-slate-500 text-[10px]">{deletingRosterMember.email}</div>}
            </div>

            <p className="text-slate-600 leading-relaxed font-medium">
              Are you sure you want to remove <strong>{deletingRosterMember.name}</strong> from the active {activeDept} roster?
            </p>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDeletingRosterMember(null)}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteRosterMember}
                className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-extrabold rounded-xl shadow-sm cursor-pointer"
              >
                Confirm Removal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- LAUNCH MEMBER WELFARE CAMPAIGN DRIVE MODAL --- */}
      {showLaunchCampaignModal && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl border border-slate-200 space-y-6">
            <div className="flex justify-between items-start pb-4 border-b border-slate-100">
              <div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-purple-100 text-purple-900">
                  New Member Drive Setup
                </span>
                <h3 className="text-xl font-black text-slate-900 mt-1">Launch Member Welfare Drive</h3>
                <p className="text-xs text-slate-500">Create a dedicated welfare assessment drive for a member in need.</p>
              </div>
              <button onClick={() => setShowLaunchCampaignModal(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer p-1">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveWelfareCampaign} className="space-y-4 text-xs">
              {welfareActionError && (
                <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  {welfareActionError}
                </div>
              )}
              {(!activeMinistryObj?.id || deptRoster.length === 0) && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                  Add at least one member to this ministry roster before launching a welfare drive.
                </div>
              )}
              <div>
                <label className="font-extrabold text-slate-700 block mb-1">Select Beneficiary Member *</label>
                <select
                  required
                  value={campBeneficiaryId}
                  onChange={e => {
                    const mId = e.target.value;
                    setCampBeneficiaryId(mId);
                    const found = deptRoster.find(r => r.id === mId);
                    if (found) {
                      setCampBeneficiaryName(found.name);
                      setCampTitle(`${found.name}'s Welfare Support Drive`);
                    } else {
                      setCampBeneficiaryName('');
                    }
                  }}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold outline-none focus:ring-2 focus:ring-purple-500"
                >
                  <option value="">-- Choose Member from Roster --</option>
                  {deptRoster.map(m => (
                    <option key={m.id} value={m.id}>
                      👤 {m.name} ({m.role})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-extrabold text-slate-700 block mb-1">Support Category / Event *</label>
                  <select
                    value={campReason}
                    onChange={e => setCampReason(e.target.value as WelfareReason)}
                    className="w-full p-2.5 bg-purple-50 border border-purple-200 text-purple-950 font-bold rounded-xl outline-none focus:ring-2 focus:ring-purple-500"
                  >
                    <option value="marriage">💍 Marriage / Wedding</option>
                    <option value="burial_bereavement">🕊️ Burial & Bereavement</option>
                    <option value="sickness_medical">🏥 Sickness & Medical Relief</option>
                    <option value="naming_ceremony">👶 Child Naming Ceremony</option>
                    <option value="emergency_hardship">🚨 Emergency Hardship Support</option>
                    <option value="general_welfare">🤝 General Welfare Support</option>
                  </select>
                </div>

                <div>
                  <label className="font-extrabold text-slate-700 block mb-1">Target Contribution / Member (SLE) *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    placeholder="200"
                    value={campExpectedPerMember}
                    onChange={e => {
                      const val = e.target.value;
                      setCampExpectedPerMember(val);
                      if (val && Number(val) > 0) {
                        setCampTargetTotal(Number(val) * Math.max(1, deptRoster.length));
                      }
                    }}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold font-mono outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>
              </div>

              <div>
                <label className="font-extrabold text-slate-700 block mb-1">Drive Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. David Koroma Wedding Welfare Drive"
                  value={campTitle}
                  onChange={e => setCampTitle(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-extrabold text-slate-700 block mb-1">Total Target Goal (SLE) *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    placeholder="2000"
                    value={campTargetTotal}
                    onChange={e => setCampTargetTotal(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold font-mono outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>

                <div>
                  <label className="font-extrabold text-slate-700 block mb-1">Contribution Deadline *</label>
                  <input
                    type="date"
                    required
                    value={campDeadline}
                    onChange={e => setCampDeadline(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold font-mono outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>
              </div>

              <div>
                <label className="font-extrabold text-slate-700 block mb-1">Drive Description / Notes (Optional)</label>
                <textarea
                  rows={2}
                  placeholder="Details regarding the support drive..."
                  value={campDesc}
                  onChange={e => setCampDesc(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowLaunchCampaignModal(false)}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={welfareSaving || !activeMinistryObj?.id || !campBeneficiaryId}
                  className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-extrabold rounded-xl shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <Heart size={16} /> {welfareSaving ? 'Launching…' : 'Launch Drive'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- LOG MEMBER CONTRIBUTION MODAL --- */}
      {showRecordContribModal && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl border border-slate-200 space-y-6">
            <div className="flex justify-between items-start pb-4 border-b border-slate-100">
              <div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-purple-100 text-purple-900">
                  Treasury Contribution Entry
                </span>
                <h3 className="text-xl font-black text-slate-900 mt-1">Log Contribution for {activeDept}</h3>
                <p className="text-xs text-slate-500">Record member welfare funds, monthly dues, or project pledges.</p>
              </div>
              <button onClick={() => setShowRecordContribModal(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer p-1">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveMemberContribution} className="space-y-4 text-xs">
              {welfareActionError && (
                <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  {welfareActionError}
                </div>
              )}
              {(!activeMinistryObj?.id || deptRoster.length === 0) && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                  Add at least one member to this ministry roster before recording contributions.
                </div>
              )}
              <div>
                <label className="font-extrabold text-slate-700 block mb-1">Select Member from Roster *</label>
                <select
                  required
                  value={contribMemberId}
                  onChange={e => {
                    const mId = e.target.value;
                    setContribMemberId(mId);
                    const found = deptRoster.find(r => r.id === mId);
                    setContribMemberName(found ? found.name : '');
                  }}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold outline-none focus:ring-2 focus:ring-purple-500"
                >
                  <option value="">-- Choose Roster Member --</option>
                  {deptRoster.map(m => (
                    <option key={m.id} value={m.id}>
                      👤 {m.name} ({m.role})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-extrabold text-slate-700 block mb-1">Contribution Category *</label>
                  <select
                    value={contribCategory}
                    onChange={e => setContribCategory(e.target.value as any)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold outline-none focus:ring-2 focus:ring-purple-500"
                  >
                    <option value="welfare">🤝 Welfare Contribution</option>
                    <option value="monthly_dues">📅 Monthly Membership Dues</option>
                    <option value="special_support">🎯 Special Support / Pledge</option>
                  </select>
                </div>

                {contribCategory === 'welfare' && (
                  <div>
                    <label className="font-extrabold text-slate-700 block mb-1">Welfare Reason / Event *</label>
                    <select
                      value={contribWelfareReason}
                      onChange={e => setContribWelfareReason(e.target.value as any)}
                      className="w-full p-2.5 bg-purple-50 border border-purple-200 text-purple-950 font-bold rounded-xl outline-none focus:ring-2 focus:ring-purple-500"
                    >
                      <option value="marriage">💍 Wedding & Marriage</option>
                      <option value="burial_bereavement">🕊️ Burial & Bereavement</option>
                      <option value="sickness_medical">🏥 Sickness & Medical Relief</option>
                      <option value="naming_ceremony">👶 Child Naming Ceremony</option>
                      <option value="emergency_hardship">🚨 Emergency Hardship Relief</option>
                      <option value="general_welfare">🤝 General Welfare Fund</option>
                    </select>
                  </div>
                )}

                {contribCategory === 'monthly_dues' && (
                  <div>
                    <label className="font-extrabold text-slate-700 block mb-1">Period (Month & Year) *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. 2026-11 (November 2026)"
                      value={contribMonthYear}
                      onChange={e => setContribMonthYear(e.target.value)}
                      className="w-full p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl font-bold outline-none focus:ring-2 focus:ring-emerald-500 text-emerald-950"
                    />
                  </div>
                )}

                {contribCategory === 'special_support' && (
                  <div>
                    <label className="font-extrabold text-slate-700 block mb-1">Pledge / Task Purpose *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Choir Robes / Audio Switcher"
                      value={contribSpecialPurpose}
                      onChange={e => setContribSpecialPurpose(e.target.value)}
                      className="w-full p-2.5 bg-blue-50 border border-blue-200 rounded-xl font-bold outline-none focus:ring-2 focus:ring-blue-500 text-blue-950"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-extrabold text-slate-700 block mb-1">Amount (SLE) *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    placeholder="e.g. 350"
                    value={contribAmount}
                    onChange={e => setContribAmount(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold font-mono outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>

                <div>
                  <label className="font-extrabold text-slate-700 block mb-1">Payment Channel *</label>
                  <select
                    value={contribPaymentMethod}
                    onChange={e => setContribPaymentMethod(e.target.value as any)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold outline-none focus:ring-2 focus:ring-purple-500"
                  >
                    <option value="mobile_money">📱 Mobile Money (Afrimoney/Orange)</option>
                    <option value="cash">💵 Cash Handover</option>
                    <option value="bank_transfer">🏦 Bank Wire Transfer</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-extrabold text-slate-700 block mb-1">Transaction Ref / Receipt # (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. MM-881299"
                  value={contribRef}
                  onChange={e => setContribRef(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium font-mono outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>

              <div>
                <label className="font-extrabold text-slate-700 block mb-1">Additional Notes</label>
                <input
                  type="text"
                  placeholder="Optional details or instructions..."
                  value={contribNotes}
                  onChange={e => setContribNotes(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowRecordContribModal(false)}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={welfareSaving || !activeMinistryObj?.id || !contribMemberId}
                  className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-extrabold rounded-xl shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <Check size={16} /> {welfareSaving ? 'Saving…' : 'Save Contribution'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- DIGITAL MEMBER WELFARE PASSBOOK CARD MODAL --- */}
      {selectedPassbookDetail && (
        <MemberWelfarePassbookModal
          detail={selectedPassbookDetail}
          churchName={passbookChurchName}
          onClose={() => {
            setShowWelfareCardModal(false);
            setSelectedPassbookTarget(null);
          }}
          onRecordContribution={(member) => openRecordContribForMember(member)}
        />
      )}

      {/* --- IN-APP REMINDERS & NOTIFICATIONS MODAL --- */}
      {showInAppNotifModal && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm z-[120] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-xl w-full shadow-2xl border border-slate-200 space-y-5 max-h-[85vh] flex flex-col">
            <div className="flex justify-between items-start pb-3 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 bg-purple-100 text-purple-700 rounded-2xl flex items-center justify-center font-bold shrink-0">
                  <Bell size={20} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-black text-slate-900">Department Notifications</h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-purple-100 text-purple-800">
                      {activeDept}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">Dispatch log for team join requests and member contribution reminders.</p>
                </div>
              </div>

              <button 
                onClick={() => setShowInAppNotifModal(false)} 
                className="text-slate-400 hover:text-slate-600 cursor-pointer p-1 rounded-lg"
              >
                <X size={20} />
              </button>
            </div>

            {/* Quick Actions Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-purple-50/70 rounded-2xl border border-purple-100 text-xs shrink-0">
              <div className="flex items-center gap-2 text-purple-900 font-bold">
                <span>Total Dispatched: <strong>{deptNotifications.length}</strong></span>
                <span>•</span>
                <span className="text-rose-700 font-extrabold">Unread: {deptNotifications.filter(n => !n.is_read).length}</span>
              </div>

              <button
                type="button"
                onClick={() => {
                  markAllDeptNotificationsAsRead(activeDept, activeMinistryObj?.name);
                  setDeptNotifications(getDepartmentNotifications(activeDept, activeMinistryObj?.name));
                  setProposalSuccessToast('All department notifications marked as read');
                  setTimeout(() => setProposalSuccessToast(null), 3000);
                }}
                className="px-3 py-1 bg-purple-600 hover:bg-purple-700 text-white font-extrabold rounded-xl text-[11px] shadow-xs cursor-pointer transition-all"
              >
                ✓ Mark All Read
              </button>
            </div>

            {/* List of In-App Notifications */}
            <div className="space-y-3 overflow-y-auto pr-1 flex-1 text-xs">
              {deptNotifications.length === 0 ? (
                <div className="p-8 text-center text-slate-400 font-bold bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-xs">
                  No notifications dispatched yet for {activeDept}. Join requests and welfare reminders will appear here!
                </div>
              ) : (
                deptNotifications.map(notif => (
                  <div 
                    key={notif.id} 
                    className={`p-4 rounded-2xl border transition-all space-y-2 relative ${
                      notif.is_read ? 'bg-slate-50/70 border-slate-200 opacity-80' : 'bg-purple-50/50 border-purple-300 shadow-xs'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${
                            notif.type === 'welfare_reminder' ? 'bg-purple-200 text-purple-900' :
                            notif.type === 'dues_reminder' ? 'bg-emerald-200 text-emerald-900' :
                            notif.type === 'ministry_join_request' ? 'bg-amber-200 text-amber-900' :
                            'bg-indigo-200 text-indigo-900'
                          }`}>
                            {notif.type.replace(/_/g, ' ')}
                          </span>
                          <span className="font-extrabold text-slate-900 text-xs">{notif.title}</span>
                        </div>
                        <p className="text-[11px] text-purple-900 font-semibold">
                          Recipient: <strong className="text-slate-900">{notif.recipient_member_name || 'All Members'}</strong>
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            deleteNotification(notif.id);
                            setDeptNotifications(getDepartmentNotifications(activeDept, activeMinistryObj?.name));
                          }}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer transition-colors"
                          title="Delete Notification"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    <p className="text-slate-700 leading-relaxed text-[11px] bg-white p-2.5 rounded-xl border border-slate-200/80">
                      "{notif.message}"
                    </p>

                    <div className="flex items-center justify-between gap-2 pt-1 text-[10px] text-slate-400 font-mono">
                      <span>Sent by: {notif.sent_by} • {new Date(notif.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      <div className="flex items-center gap-3">
                        {notif.type === 'ministry_join_request' && (
                          <button
                            type="button"
                            onClick={() => {
                              if (!notif.is_read) {
                                markNotificationAsRead(notif.id);
                                setDeptNotifications(getDepartmentNotifications(activeDept, activeMinistryObj?.name));
                              }
                              setShowInAppNotifModal(false);
                              setJoinRequestTab('pending');
                              setLeaderConsoleSubTab('roster');
                            }}
                            className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-sans font-extrabold text-[11px] cursor-pointer transition-colors"
                          >
                            Review Request
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (!notif.is_read) {
                              markNotificationAsRead(notif.id);
                              setDeptNotifications(getDepartmentNotifications(activeDept, activeMinistryObj?.name));
                            }
                          }}
                          className={`font-extrabold cursor-pointer ${notif.is_read ? 'text-emerald-700' : 'text-purple-700 hover:underline'}`}
                        >
                          {notif.is_read ? 'Read ✓' : 'Mark Read'}
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Modal Footer */}
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between shrink-0 text-xs">
              <span className="text-[11px] text-slate-400 font-medium">Auto-synced with member passbooks</span>
              <button
                type="button"
                onClick={() => setShowInAppNotifModal(false)}
                className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-extrabold rounded-xl shadow-xs cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- APPROVE / DECLINE MINISTRY JOIN REQUEST MODAL --- */}
      {reviewingJoinReq && (
        <div
          className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm z-[125] flex items-center justify-center p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget && !reviewSubmitting) {
              setReviewingJoinReq(null);
            }
          }}
        >
          <div className="bg-white rounded-3xl p-6 sm:p-7 max-w-lg w-full shadow-2xl border border-slate-200 space-y-5 my-auto text-xs animate-in fade-in">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="min-w-0">
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                  reviewingJoinReq.mode === 'approve'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-rose-100 text-rose-800'
                }`}>
                  {reviewingJoinReq.mode === 'approve' ? 'Approve & Appoint to Roster' : 'Decline Join Request'}
                </span>
                <h3 className="text-lg font-black text-slate-900 mt-1 truncate">
                  {reviewingJoinReq.req.applicant_name}
                </h3>
                <p className="text-[11px] text-slate-500 font-medium truncate">
                  {reviewingJoinReq.req.ministry_name} · Submitted {new Date(reviewingJoinReq.req.created_at).toLocaleDateString()}
                </p>
              </div>
              <button
                type="button"
                disabled={reviewSubmitting}
                onClick={() => setReviewingJoinReq(null)}
                aria-label="Close review dialog"
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full cursor-pointer shrink-0 disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
                <span><strong className="text-slate-800">Email:</strong> {reviewingJoinReq.req.applicant_email || '—'}</span>
                <span><strong className="text-slate-800">Phone:</strong> {reviewingJoinReq.req.applicant_phone || '—'}</span>
              </div>
              <div className="text-[11px] text-slate-600">
                <strong className="text-slate-800">Availability:</strong> {reviewingJoinReq.req.availability || 'Not specified'}
              </div>
              {reviewingJoinReq.req.preferred_roles.length > 0 && (
                <div className="space-y-1">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block">
                    Preferred Roles {reviewingJoinReq.mode === 'approve' ? '(click to select)' : ''}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {reviewingJoinReq.req.preferred_roles.map((roleOpt, idx) => (
                      <button
                        key={idx}
                        type="button"
                        disabled={reviewingJoinReq.mode !== 'approve'}
                        onClick={() => {
                          if (reviewingJoinReq.mode === 'approve') {
                            setReviewRoleTitle(roleOpt);
                          }
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                          reviewingJoinReq.mode === 'approve' && reviewRoleTitle === roleOpt
                            ? 'bg-indigo-600 text-white border-indigo-600 cursor-pointer'
                            : 'bg-white text-slate-700 border-slate-200 ' + (reviewingJoinReq.mode === 'approve' ? 'hover:border-indigo-300 cursor-pointer' : 'cursor-default')
                        }`}
                      >
                        {roleOpt}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {reviewingJoinReq.req.note && (
                <p className="text-[11px] text-slate-600 italic bg-white p-2.5 rounded-xl border border-slate-200">
                  &ldquo;{reviewingJoinReq.req.note}&rdquo;
                </p>
              )}
            </div>

            <form onSubmit={handleConfirmJoinReview} className="space-y-4">
              {reviewingJoinReq.mode === 'approve' && (
                <>
                  <div>
                    <label className="font-extrabold text-slate-700 block mb-1">Appointed Team Role *</label>
                    <input
                      type="text"
                      required
                      value={reviewRoleTitle}
                      onChange={e => setReviewRoleTitle(e.target.value)}
                      placeholder="e.g. Camera Operator, Soprano Vocalist"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    {(activeMinistryObj?.roles_and_responsibilities || []).length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {(activeMinistryObj?.roles_and_responsibilities || []).slice(0, 6).map((roleChip, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setReviewRoleTitle(roleChip)}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer transition-colors ${
                              reviewRoleTitle === roleChip
                                ? 'bg-indigo-100 text-indigo-800 border-indigo-300'
                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            + {roleChip}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-extrabold text-slate-700 block mb-1">Assigned Service Duty *</label>
                      <input
                        type="text"
                        required
                        value={reviewDuty}
                        onChange={e => setReviewDuty(e.target.value)}
                        placeholder="e.g. Sunday 1st Service Camera"
                        className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="font-extrabold text-slate-700 block mb-1">Initial Roster Status</label>
                      <select
                        value={reviewMemberStatus}
                        onChange={e => setReviewMemberStatus(e.target.value as 'active' | 'in_training' | 'on_leave')}
                        className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                      >
                        <option value="active">Active Team Member</option>
                        <option value="in_training">In Training / Onboarding</option>
                        <option value="on_leave">On Leave</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              <div>
                <label className="font-extrabold text-slate-700 block mb-1">
                  {reviewingJoinReq.mode === 'approve'
                    ? 'Welcome / Onboarding Note (Optional)'
                    : 'Reason or Next-Step Note (Optional)'}
                </label>
                <textarea
                  rows={2}
                  value={reviewNote}
                  onChange={e => setReviewNote(e.target.value)}
                  placeholder={
                    reviewingJoinReq.mode === 'approve'
                      ? 'Welcome to the team! Rehearsal starts this Saturday at 4:00 PM.'
                      : 'Thank you for volunteering. Our onboarding cohort opens next month, or check out Hospitality.'
                  }
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                />
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={reviewSubmitting}
                  onClick={() => setReviewingJoinReq(null)}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold rounded-xl cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reviewSubmitting}
                  className={`px-5 py-2.5 text-white font-extrabold rounded-xl shadow-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-60 ${
                    reviewingJoinReq.mode === 'approve'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {reviewingJoinReq.mode === 'approve' ? (
                    <>
                      <CheckCircle2 size={15} />
                      <span>{reviewSubmitting ? 'Appointing...' : 'Confirm & Add to Roster'}</span>
                    </>
                  ) : (
                    <>
                      <X size={15} />
                      <span>{reviewSubmitting ? 'Updating...' : 'Confirm Decline'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// --- Giving & Tithes Portal ---

const GivingPage = ({ profile }: { profile: Profile | null }) => {
  const { resolution: givingPermissions } = usePermissionResolution(profile?.id, profile?.branch_id);
  const canGiving = (key: string) => hasEffectivePermission(givingPermissions, key);
  const [givingConfig, setGivingConfig] = useState<GivingConfig>(getGivingConfig());
  const [channelsPayload, setChannelsPayload] = useState<MemberGivingChannelsPayload | null>(null);
  const [channelsLoading, setChannelsLoading] = useState(true);
  const [channelsError, setChannelsError] = useState<string | null>(null);
  const [selectedAmount, setSelectedAmount] = useState<number | string>(100);
  const [customAmount, setCustomAmount] = useState('');
  
  // Frequency Selection (Recurring Contributions)
  const [frequency, setFrequency] = useState<'one_time' | 'weekly' | 'biweekly' | 'monthly' | 'yearly'>('one_time');

  // Fund selection
  const [selectedFundId, setSelectedFundId] = useState<string>('');
  const [customFundName, setCustomFundName] = useState('');

  // Payment Method
  const [method, setMethod] = useState<'card' | 'bank_transfer' | 'mobile_money'>('card');
  
  // Card Form State
  const [cardNumber, setCardNumber] = useState('');
  const [cardHolder, setCardHolder] = useState(profile ? `${profile.first_name} ${profile.last_name}` : '');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvc, setCardCvc] = useState('');

  // Mobile Money Form State
  const [selectedMobileChannelId, setSelectedMobileChannelId] = useState<string>('');
  const [mobileSenderPhone, setMobileSenderPhone] = useState(profile?.phone || '');
  const [mobileTxnId, setMobileTxnId] = useState('');
  const [mobileTxnDate, setMobileTxnDate] = useState(new Date().toISOString().slice(0, 10));

  // Bank Wire Proof Form State
  const [selectedBankChannelId, setSelectedBankChannelId] = useState<string>('');
  const [bankWireRef, setBankWireRef] = useState('');

  const [givingSuccess, setGivingSuccess] = useState(false);
  const [latestReceipt, setLatestReceipt] = useState<any>(null);
  const [history, setHistory] = useState<FinancialRecord[]>([]);
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const [submittingGiving, setSubmittingGiving] = useState(false);

  const isStaff = hasAnyEffectivePermission(givingPermissions, FINANCE_CONSOLE_PERMISSION_KEYS);
  const userFullName = profile ? `${profile.first_name} ${profile.last_name}` : 'Grace Cathedral Member';

  const loadGivingChannels = async () => {
    setChannelsLoading(true);
    setChannelsError(null);
    const result = await getMemberGivingChannels(profile?.branch_id ?? null);
    if (result.error) {
      setChannelsPayload(null);
      setChannelsError(result.error.message || 'Unable to load verified church payment channels.');
    } else {
      setChannelsPayload(result.data || null);
    }
    setChannelsLoading(false);
  };

  useEffect(() => {
    setGivingConfig(getGivingConfig());
    const fetchHistory = async () => {
      const result = await getMyGivingSubmissions();
      if (result.error) {
        setSubmissionError(result.error.message);
        return;
      }
      const rows = result.data?.submissions || [];
      setHistory(rows.map(item => ({
        id: item.id, contributor_name: userFullName, user_id: profile?.id,
        type: 'income', amount: item.amount, currency: item.currency_code,
        category: item.giving_type, payment_method: item.payment_method,
        status: item.status === 'verified' ? 'completed' : item.status,
        date: item.submitted_at, notes: item.review_note || item.member_note || '',
        transaction_id: item.payment_reference || undefined
      })) as FinancialRecord[]);
    };
    void fetchHistory();
    void loadGivingChannels();
    const handleChannelRefresh = () => {
      void loadGivingChannels();
    };
    window.addEventListener('finance_payment_channels_updated', handleChannelRefresh);
    window.addEventListener('finance_configuration_updated', handleChannelRefresh);
    return () => {
      window.removeEventListener('finance_payment_channels_updated', handleChannelRefresh);
      window.removeEventListener('finance_configuration_updated', handleChannelRefresh);
    };
  }, [profile?.branch_id]);

  const activeCurrency = channelsPayload?.baseCurrencyCode || givingConfig.currency_symbol || 'SLE';
  const persistedFunds = channelsPayload?.funds || [];
  const mobileChannels = (channelsPayload?.channels || []).filter(c => c.channel_type === 'mobile_money');
  const bankChannels = (channelsPayload?.channels || []).filter(c => c.channel_type === 'bank_transfer');
  const currentMobileChannel = mobileChannels.find(c => c.id === selectedMobileChannelId) || mobileChannels[0] || null;
  const currentBankChannel = bankChannels.find(c => c.id === selectedBankChannelId) || bankChannels[0] || null;

  useEffect(() => {
    if (persistedFunds.length > 0) {
      if (selectedFundId !== 'custom_fund' && !persistedFunds.some(f => f.id === selectedFundId)) {
        const def = persistedFunds.find(f => f.is_default) || persistedFunds[0];
        setSelectedFundId(def.id);
      }
    } else if (!selectedFundId && givingConfig.allow_custom_funds) {
      setSelectedFundId('custom_fund');
    }
  }, [persistedFunds, selectedFundId, givingConfig.allow_custom_funds]);

  useEffect(() => {
    if (mobileChannels.length > 0 && !mobileChannels.some(c => c.id === selectedMobileChannelId)) {
      setSelectedMobileChannelId(mobileChannels[0].id);
    }
  }, [mobileChannels, selectedMobileChannelId]);

  useEffect(() => {
    if (bankChannels.length > 0 && !bankChannels.some(c => c.id === selectedBankChannelId)) {
      setSelectedBankChannelId(bankChannels[0].id);
    }
  }, [bankChannels, selectedBankChannelId]);

  const handleGive = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmissionError(null);
    const finalAmount = selectedAmount === 'custom' ? Number(customAmount) : Number(selectedAmount);
    if (!Number.isFinite(finalAmount) || finalAmount <= 0) {
      setSubmissionError('Enter a valid contribution amount.');
      return;
    }
    if (frequency !== 'one_time') {
      setSubmissionError('Recurring giving is not enabled yet. Please submit a one-time contribution.');
      return;
    }
    if (method === 'card') {
      setSubmissionError('Card payments are not connected to a payment provider yet. Please use bank transfer or mobile money.');
      return;
    }
    if (selectedFundId === 'custom_fund') {
      setSubmissionError('Please select a configured giving fund. Custom funds must first be created by Finance.');
      return;
    }
    if (method === 'bank_transfer' && (!currentBankChannel || !bankWireRef.trim())) {
      setSubmissionError('Select a bank channel and enter the bank transfer reference.');
      return;
    }
    if (method === 'mobile_money' && (!currentMobileChannel || !mobileTxnId.trim() || !mobileSenderPhone.trim())) {
      setSubmissionError('Enter the sender mobile number and provider transaction reference.');
      return;
    }

    const selectedFund = persistedFunds.find(fund => fund.id === selectedFundId);
    const fundLabel = selectedFund?.name.toLowerCase() || '';
    const givingType = fundLabel.includes('tithe') ? 'tithe' :
      fundLabel.includes('offering') ? 'offering' : 'donation';
    const paymentReference = method === 'bank_transfer' ? bankWireRef.trim() : mobileTxnId.trim();
    const memberNote = method === 'mobile_money'
      ? `Sender: ${mobileSenderPhone.trim()}; transfer date: ${mobileTxnDate}`
      : `Submitted through ${currentBankChannel?.provider_name || 'bank transfer'}`;
    const idempotencyKey = typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `giving-${Date.now()}-${Math.random().toString(36).slice(2)}`;

    setSubmittingGiving(true);
    try {
      const result = await submitMemberGiving({
        givingType, amount: finalAmount, currencyCode: activeCurrency,
        paymentMethod: method, paymentReference, fundId: selectedFundId || null,
        memberNote, idempotencyKey
      });
      if (result.error || !result.data) {
        setSubmissionError(result.error?.message || 'Unable to submit your giving details.');
        return;
      }

      const submission = {
        id: result.data.submission_id, contributor_name: userFullName, user_id: profile?.id,
        type: 'income', amount: finalAmount, currency: activeCurrency,
        category: selectedFund?.name || givingType, payment_method: method,
        status: 'pending_verification', date: result.data.submitted_at,
        notes: memberNote, transaction_id: paymentReference
      } as FinancialRecord;
      setLatestReceipt(submission);
      setGivingSuccess(true);
      const historyResult = await getMyGivingSubmissions();
      if (!historyResult.error && historyResult.data) {
        setHistory(historyResult.data.submissions.map(item => ({
          id: item.id, contributor_name: userFullName, user_id: profile?.id,
          type: 'income', amount: item.amount, currency: item.currency_code,
          category: item.giving_type, payment_method: item.payment_method,
          status: item.status === 'verified' ? 'completed' : item.status,
          date: item.submitted_at, notes: item.review_note || item.member_note || '',
          transaction_id: item.payment_reference || undefined
        })) as FinancialRecord[]);
      }
      setCustomAmount('');
      setCustomFundName('');
      setBankWireRef('');
      setMobileTxnId('');
    } finally {
      setSubmittingGiving(false);
    }
  };

  // RBAC Filtering: Standard members view personal records, staff view ledger
  const filteredHistory = history;

  // --- CSV Export Function for Personal Statement ---
  const downloadCSVStatement = () => {
    if (filteredHistory.length === 0) return;
    const headers = ["Submission ID", "Submitted Date", "Contributor", "Giving Type", "Amount", "Frequency", "Payment Method", "Verification Status", "Payment Reference"];
    const rows = filteredHistory.map(r => [
      r.id,
      new Date(r.date).toLocaleDateString(),
      `"${r.contributor_name}"`,
      `"${r.category}"`,
      r.amount,
      r.frequency || 'one_time',
      r.payment_method,
      r.status || 'completed',
      r.transaction_id || r.card_last4 || 'N/A'
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `grace_cathedral_giving_statement_${new Date().getFullYear()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // --- PDF / Print Tax Statement Window ---
  const downloadPDFTaxStatement = () => {
    const verifiedHistory = filteredHistory.filter(r => r.status === 'completed');
    const totalGiving = verifiedHistory.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;
    const cp = getChurchProfile();

    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Verified Giving Statement - ${cp.name}</title>
          <style>
            body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 40px; color: #1e293b; background: #fff; }
            .header { border-bottom: 2px solid #6366f1; padding-bottom: 20px; margin-bottom: 30px; display: flex; justify-content: space-between; align-items: flex-start; }
            .logo { font-size: 24px; font-weight: 900; color: #4338ca; letter-spacing: -0.5px; }
            .subtitle { font-size: 12px; color: #64748b; margin-top: 4px; }
            .tax-badge { background: #e0e7ff; color: #3730a3; padding: 6px 12px; border-radius: 8px; font-size: 11px; font-weight: 800; text-transform: uppercase; }
            .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 30px; font-size: 13px; background: #f8fafc; padding: 20px; border-radius: 12px; border: 1px solid #e2e8f0; }
            .meta-grid strong { color: #0f172a; }
            table { w-full; width: 100%; border-collapse: collapse; margin-bottom: 30px; font-size: 12px; }
            th { background: #f1f5f9; text-align: left; padding: 10px 12px; font-size: 11px; font-weight: 800; text-transform: uppercase; color: #475569; border-bottom: 1px solid #cbd5e1; }
            td { padding: 12px; border-bottom: 1px solid #f1f5f9; }
            .total-box { background: #ecfdf5; border: 1px solid #a7f3d0; padding: 20px; border-radius: 12px; text-align: right; margin-bottom: 30px; }
            .total-amount { font-size: 24px; font-weight: 900; color: #059669; }
            .footer { margin-top: 50px; border-top: 1px solid #e2e8f0; pt-20; padding-top: 20px; font-size: 11px; color: #94a3b8; text-align: center; }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <div class="logo">${cp.name}</div>
              <div class="subtitle">Official Annual Contribution & Tax Statement • Year ${new Date().getFullYear()}</div>
            </div>
            <div class="tax-badge">Verified Contributions</div>
          </div>

          <div class="meta-grid">
            <div>
              <p><strong>Member Name:</strong> ${userFullName}</p>
              <p><strong>Email Address:</strong> ${profile?.email || 'N/A'}</p>
              <p><strong>Phone:</strong> ${profile?.phone || 'N/A'}</p>
            </div>
            <div>
              <p><strong>Tax Year:</strong> ${new Date().getFullYear()}</p>
              <p><strong>Currency:</strong> ${activeCurrency}</p>
              <p><strong>Date Issued:</strong> ${new Date().toLocaleDateString()}</p>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Category / Fund</th>
                <th>Frequency</th>
                <th>Payment Method</th>
                <th style="text-align: right;">Amount (${activeCurrency})</th>
              </tr>
            </thead>
            <tbody>
              ${verifiedHistory.map(r => `
                <tr>
                  <td>${new Date(r.date).toLocaleDateString()}</td>
                  <td><strong>${r.category}</strong></td>
                  <td>${r.frequency || 'one_time'}</td>
                  <td style="text-transform: capitalize;">${r.payment_method.replace('_', ' ')}</td>
                  <td style="text-align: right; font-weight: bold; color: #059669;">${r.currency || activeCurrency} ${Number(r.amount).toLocaleString()}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>

          <div class="total-box">
            <div style="font-size: 12px; color: #047857; font-weight: 800; text-transform: uppercase;">Total Verified Giving (${new Date().getFullYear()})</div>
            <div class="total-amount">${activeCurrency} ${totalGiving.toLocaleString()}</div>
          </div>

          <div class="footer">
            ${cp.name} Treasury • "God loves a cheerful giver." (2 Corinthians 9:7)<br/>
            This statement lists contributions that have been verified and recorded by the church finance team.
          </div>

          <script>
            window.onload = function() { window.print(); }
          </script>
        </body>
      </html>
    `;

    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800">
            {activeCurrency} Stewardship
          </span>
          <span className="text-xs text-slate-400 font-semibold">• FaithConnect Grace Cathedral</span>
        </div>
        <h2 className="text-3xl font-black text-slate-900 tracking-tight">Giving, Tithes & Offerings</h2>
        <p className="text-slate-500 text-sm">Honoring God through cheerful, faithful stewardship and recurring pledges at Grace Cathedral.</p>
      </div>

      {/* Pastoral/Admin RBAC Banner */}
      {isStaff && (
        <div className="p-4 bg-indigo-50 border border-indigo-200 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
          <div>
            <p className="font-bold text-indigo-900 flex items-center gap-1.5">
              <ShieldCheck size={16} className="text-indigo-600" /> Financial Officer & Leadership Access
            </p>
            <p className="text-indigo-700 mt-0.5">As a financial officer or administrator, you can manage giving funds, verify mobile/bank transfers, and audit the financial ledger.</p>
          </div>
          <Link
            to="/portal/admin?tab=financials"
            className="px-3.5 py-2 bg-indigo-600 text-white font-bold rounded-xl hover:bg-indigo-700 transition-colors whitespace-nowrap shadow-xs"
          >
            Manage Tithes Ledger &rarr;
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Giving Form Card */}
        <div className="lg:col-span-2 bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-6">
          {givingSuccess && latestReceipt ? (
            <div className="p-6 bg-emerald-50 border border-emerald-200 rounded-3xl space-y-4 text-center animate-in fade-in">
              <div className="w-14 h-14 bg-emerald-600 text-white rounded-2xl flex items-center justify-center mx-auto shadow-md">
                <Check size={28} />
              </div>
              <h3 className="text-2xl font-black text-slate-900">Giving Submission Received</h3>
              <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
                Your submission is recorded for finance-team verification. It is not an official receipt yet.
              </p>

              {/* Receipt Box */}
              <div className="p-4 bg-white rounded-2xl border border-emerald-100 text-left text-xs space-y-2 max-w-sm mx-auto shadow-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Submission ID:</span>
                  <span className="font-mono font-bold text-slate-800">{latestReceipt.id}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Amount:</span>
                  <span className="font-extrabold text-emerald-600 text-base">{latestReceipt.currency || 'SLE'} {latestReceipt.amount.toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Giving Fund:</span>
                  <span className="font-extrabold text-slate-900">{latestReceipt.category}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Frequency:</span>
                  <span className="font-bold text-indigo-600 capitalize">{latestReceipt.frequency || 'one_time'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Payment Method:</span>
                  <span className="font-bold text-slate-800 capitalize">{latestReceipt.payment_method.replace('_', ' ')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Status:</span>
                  <span className={`font-black uppercase px-2 py-0.5 rounded text-[9px] ${
                    latestReceipt.status === 'completed' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                  }`}>
                    {latestReceipt.status === 'completed' ? '✓ Verified' : '⏳ Pending Verification'}
                  </span>
                </div>
                <div className="flex justify-between pt-1 border-t border-slate-100 text-[11px]">
                  <span className="text-slate-400">Date:</span>
                  <span className="text-slate-600 font-medium">{new Date(latestReceipt.date).toLocaleString()}</span>
                </div>
              </div>

              <button 
                type="button" 
                onClick={() => setGivingSuccess(false)}
                className="px-6 py-2.5 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 transition-all cursor-pointer shadow-md"
              >
                Make Another Contribution
              </button>
            </div>
          ) : (
            <form onSubmit={handleGive} className="space-y-6">
              
              {/* Category / Giving Funds Pills & Custom Fund */}
              <div>
                <div className="flex justify-between items-center mb-2">
                  <label className="text-xs font-extrabold text-slate-700 uppercase tracking-wider">
                    Select Giving Fund Category *
                  </label>
                  <span className="text-[10px] text-indigo-600 font-bold">Configured Church Funds</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {persistedFunds.map(fund => (
                    <button
                      key={fund.id}
                      type="button"
                      onClick={() => setSelectedFundId(fund.id)}
                      className={`py-3 px-3 rounded-2xl text-xs font-extrabold border transition-all cursor-pointer text-left flex flex-col justify-between ${
                        selectedFundId === fund.id 
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-md ring-2 ring-indigo-200' 
                          : 'bg-slate-50 border-slate-200 text-slate-800 hover:border-indigo-300'
                      }`}
                    >
                      <span>{fund.name}</span>
                      {fund.description && (
                        <span className={`text-[9px] font-normal truncate mt-1 ${selectedFundId === fund.id ? 'text-indigo-100' : 'text-slate-400'}`}>
                          {fund.description}
                        </span>
                      )}
                    </button>
                  ))}

                  {givingConfig.allow_custom_funds && (
                    <button
                      type="button"
                      onClick={() => setSelectedFundId('custom_fund')}
                      className={`py-3 px-3 rounded-2xl text-xs font-extrabold border transition-all cursor-pointer text-left flex flex-col justify-between ${
                        selectedFundId === 'custom_fund' 
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-md ring-2 ring-indigo-200' 
                          : 'bg-indigo-50/60 border-indigo-200 text-indigo-900 hover:bg-indigo-100'
                      }`}
                    >
                      <span>✍️ Enter Custom Given Fund</span>
                      <span className={`text-[9px] font-normal truncate mt-1 ${selectedFundId === 'custom_fund' ? 'text-indigo-100' : 'text-indigo-600'}`}>
                        Specify custom cause / project
                      </span>
                    </button>
                  )}
                </div>

                {!channelsLoading && persistedFunds.length === 0 && (
                  <p className="mt-2 text-xs text-slate-500">
                    No active designated funds are configured in Accounting Setup yet.
                  </p>
                )}

                {/* Custom Given Fund Input */}
                {selectedFundId === 'custom_fund' && (
                  <div className="mt-3 p-3 bg-indigo-50/80 border border-indigo-200 rounded-2xl space-y-1.5 animate-in fade-in">
                    <label className="text-[10px] font-extrabold uppercase text-indigo-950 tracking-wider block">
                      Custom Given Fund Name / Project Title *
                    </label>
                    <input 
                      type="text" 
                      required
                      placeholder="e.g. Youth Retreat Sponsorship or Instrument Upgrade"
                      value={customFundName}
                      onChange={(e) => setCustomFundName(e.target.value)}
                      className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                )}
              </div>

              {/* Amount Buttons */}
              <div>
                <label className="text-xs font-extrabold text-slate-700 uppercase tracking-wider block mb-2">
                  Contribution Amount ({activeCurrency}) *
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {[100, 250, 500, 1000, 2500].map(amt => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setSelectedAmount(amt)}
                      className={`py-3 rounded-2xl text-xs font-black border transition-all cursor-pointer tabular-nums ${
                        selectedAmount === amt 
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-md' 
                          : 'bg-slate-50 border-slate-200 text-slate-800 hover:border-indigo-300'
                      }`}
                    >
                      {activeCurrency} {amt}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setSelectedAmount('custom')}
                    className={`py-3 rounded-2xl text-xs font-bold border transition-all cursor-pointer ${
                      selectedAmount === 'custom' 
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-md' 
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-indigo-300'
                    }`}
                  >
                    Custom
                  </button>
                </div>

                {selectedAmount === 'custom' && (
                  <div className="mt-3">
                    <input 
                      type="number" 
                      required
                      min={1}
                      placeholder={`Enter custom amount in ${activeCurrency}...`}
                      value={customAmount}
                      onChange={(e) => setCustomAmount(e.target.value)}
                      className="w-full p-3 bg-slate-50 border border-slate-200 rounded-2xl text-base font-bold outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                )}
              </div>

              {/* --- RECURRING CONTRIBUTION FREQUENCY --- */}
              <div>
                <label className="text-xs font-extrabold text-slate-700 uppercase tracking-wider block mb-2">
                  Contribution Frequency & Recurring Schedule *
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: 'one_time', label: '⚡ One-Time' },
                    { id: 'weekly', label: '📅 Weekly' },
                    { id: 'biweekly', label: '📆 Bi-Weekly' },
                    { id: 'monthly', label: '🔄 Monthly' }
                  ].map(freq => (
                    <button
                      key={freq.id}
                      type="button"
                      onClick={() => setFrequency(freq.id as any)}
                      className={`py-2.5 px-3 rounded-2xl text-xs font-bold border transition-all cursor-pointer text-center ${
                        frequency === freq.id 
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-md font-black' 
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-indigo-300'
                      }`}
                    >
                      {freq.label}
                    </button>
                  ))}
                </div>
                {frequency !== 'one_time' && (
                  <p className="text-[11px] text-indigo-600 font-bold mt-2 bg-indigo-50 p-2 rounded-xl border border-indigo-100">
                    🔄 Automatically schedule this {frequency} contribution for your covenant tithe or pledge.
                  </p>
                )}
              </div>

              {/* Payment Method Selector */}
              <div>
                <label className="text-xs font-extrabold text-slate-700 uppercase tracking-wider block mb-2">
                  Payment Method *
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'card', label: '💳 Credit / Debit Card' },
                    { id: 'bank_transfer', label: '🏛️ Bank Wire / ACH' },
                    { id: 'mobile_money', label: '📱 Mobile Money (SLE)' }
                  ].map(m => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMethod(m.id as any)}
                      className={`p-3 rounded-2xl text-xs font-bold border text-center transition-all cursor-pointer ${
                        method === m.id 
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-md font-black' 
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-indigo-300'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* --- METHOD 1: CREDIT / DEBIT CARD INPUTS --- */}
              {method === 'card' && (
                <div className="p-4 bg-slate-50/80 rounded-2xl border border-slate-200 space-y-3 animate-in fade-in">
                  <div className="flex items-center justify-between border-b pb-2">
                    <span className="font-extrabold text-slate-800 text-xs flex items-center gap-1.5">
                      💳 Card Payment Details
                    </span>
                    <span className="text-[10px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded font-black uppercase">256-Bit Encrypted</span>
                  </div>

                  <div className="space-y-2">
                    <div>
                      <label className="font-bold text-slate-600 text-[11px] block mb-0.5">Cardholder Name *</label>
                      <input 
                        type="text" 
                        required
                        placeholder="John Doe"
                        value={cardHolder}
                        onChange={e => setCardHolder(e.target.value)}
                        className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:border-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="font-bold text-slate-600 text-[11px] block mb-0.5">Card Number *</label>
                      <input 
                        type="text" 
                        required
                        maxLength={19}
                        placeholder="4000 1234 5678 9010"
                        value={cardNumber}
                        onChange={e => setCardNumber(e.target.value.replace(/\D/g, '').replace(/(.{4})/g, '$1 ').trim())}
                        className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs font-mono font-bold outline-none focus:border-indigo-500"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="font-bold text-slate-600 text-[11px] block mb-0.5">Expiry Date *</label>
                        <input 
                          type="text" 
                          required
                          placeholder="MM/YY"
                          maxLength={5}
                          value={cardExpiry}
                          onChange={e => setCardExpiry(e.target.value)}
                          className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs font-mono text-center font-bold outline-none focus:border-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-slate-600 text-[11px] block mb-0.5">CVV / CVC *</label>
                        <input 
                          type="password" 
                          required
                          maxLength={4}
                          placeholder="123"
                          value={cardCvc}
                          onChange={e => setCardCvc(e.target.value)}
                          className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs font-mono text-center font-bold outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* --- METHOD 2: BANK WIRE / TRANSFER DETAILS & PROOF --- */}
              {method === 'bank_transfer' && (
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3.5 animate-in fade-in">
                  <div className="flex items-center justify-between border-b pb-2">
                    <span className="font-extrabold text-slate-900 text-xs flex items-center gap-1.5">
                      🏛️ Verified Church Bank Transfer Accounts
                    </span>
                    <span className="text-[10px] bg-indigo-100 text-indigo-800 px-2 py-0.5 rounded font-bold uppercase">Direct Transfer</span>
                  </div>

                  {channelsLoading ? (
                    <p className="text-xs text-slate-600">Loading verified church bank transfer instructions…</p>
                  ) : channelsError ? (
                    <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                      {channelsError}
                    </div>
                  ) : !currentBankChannel ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-1">
                      <p className="font-bold">No verified church bank-transfer instructions are configured yet.</p>
                      <p className="text-amber-900">Treasury has not published a verified bank transfer channel for this scope. Please choose another payment method or contact church treasury.</p>
                    </div>
                  ) : (
                    <>
                      {bankChannels.length > 1 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {bankChannels.map(channel => (
                            <button
                              key={channel.id}
                              type="button"
                              onClick={() => setSelectedBankChannelId(channel.id)}
                              className={`p-2.5 rounded-xl text-xs font-bold border text-left transition-all cursor-pointer ${
                                currentBankChannel.id === channel.id
                                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                                  : 'bg-white border-slate-200 text-slate-800 hover:border-indigo-300'
                              }`}
                            >
                              {channel.provider_name} ({channel.currency_code})
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1.5 text-xs text-slate-800 font-medium">
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400">Bank Name:</span>
                          <strong className="text-indigo-900 font-extrabold text-right">{currentBankChannel.provider_name}</strong>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400">Account Name:</span>
                          <strong className="text-right">{currentBankChannel.account_name}</strong>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400">Account Number:</span>
                          <strong className="font-mono bg-slate-100 px-2 py-0.5 rounded text-indigo-700 tabular-nums">{currentBankChannel.account_number_or_code}</strong>
                        </div>
                        {currentBankChannel.branch_or_swift_code && (
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-400">SWIFT / Branch Code:</span>
                            <strong className="font-mono">{currentBankChannel.branch_or_swift_code}</strong>
                          </div>
                        )}
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400">Currency:</span>
                          <strong className="font-mono">{currentBankChannel.currency_code}</strong>
                        </div>
                        {currentBankChannel.instructions && (
                          <p className="text-[11px] text-slate-600 pt-1.5 border-t border-slate-100">
                            {currentBankChannel.instructions}
                          </p>
                        )}
                      </div>

                      {/* Wire Proof Form Input */}
                      <div className="space-y-1.5 pt-1">
                        <label className="font-extrabold text-slate-800 text-xs block">
                          Provide Bank Wire Reference / Receipt Proof *
                        </label>
                        <input 
                          type="text" 
                          required
                          placeholder="Enter bank transfer reference or slip ID"
                          value={bankWireRef}
                          onChange={e => setBankWireRef(e.target.value)}
                          className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                        <p className="text-[10px] text-slate-400">Our financial officer will verify your bank wire reference and confirm your giving ledger entry.</p>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* --- METHOD 3: MOBILE MONEY (PERSISTED PAYMENT CHANNELS) --- */}
              {method === 'mobile_money' && (
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-4 animate-in fade-in">
                  <div className="flex items-center justify-between border-b pb-2">
                    <span className="font-extrabold text-slate-900 text-xs flex items-center gap-1.5">
                      📱 Regional Mobile Money Payment ({activeCurrency})
                    </span>
                    <span className="text-[10px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded font-black uppercase">Verified Channel</span>
                  </div>

                  {channelsLoading ? (
                    <p className="text-xs text-slate-600">Loading verified mobile-money channels…</p>
                  ) : channelsError ? (
                    <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                      {channelsError}
                    </div>
                  ) : mobileChannels.length === 0 ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-1">
                      <p className="font-bold">No verified mobile-money channels are configured yet.</p>
                      <p className="text-amber-900">Treasury can publish verified mobile-money merchant codes and USSD instructions under Finance Operations &rarr; Payment Channels.</p>
                    </div>
                  ) : (
                    <>
                      {/* Provider Choice */}
                      <div>
                        <label className="font-bold text-slate-700 text-xs block mb-1">Select Mobile Money Provider *</label>
                        <div className="grid grid-cols-2 gap-2">
                          {mobileChannels.map(channel => (
                            <button
                              key={channel.id}
                              type="button"
                              onClick={() => setSelectedMobileChannelId(channel.id)}
                              className={`p-2.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                                currentMobileChannel?.id === channel.id 
                                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm' 
                                  : 'bg-white border-slate-200 text-slate-800 hover:border-indigo-300'
                              }`}
                            >
                              {channel.provider_name} ({channel.currency_code})
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Payment Instructions Banner */}
                      {currentMobileChannel && (
                        <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-2xl space-y-1.5 text-xs text-amber-950">
                          <div className="flex flex-wrap justify-between gap-2 font-bold">
                            <span>Account Title: <strong>{currentMobileChannel.account_name}</strong></span>
                            <span className="font-mono bg-amber-200/60 px-2 py-0.5 rounded text-amber-900 tabular-nums">{currentMobileChannel.account_number_or_code}</span>
                          </div>
                          {currentMobileChannel.branch_or_swift_code && (
                            <p className="text-[11px] font-mono text-amber-900">
                              USSD / Shortcode: <strong>{currentMobileChannel.branch_or_swift_code}</strong>
                            </p>
                          )}
                          {currentMobileChannel.instructions && (
                            <p className="text-[11px] leading-relaxed text-amber-900">
                              <strong>Payment Instructions:</strong> {currentMobileChannel.instructions}
                            </p>
                          )}
                        </div>
                      )}

                      {/* Mobile Payment Proof Fields */}
                      <div className="p-3 bg-white rounded-2xl border border-slate-200 space-y-3">
                        <span className="font-extrabold text-slate-900 text-xs block border-b pb-1">
                          ✍️ Submit Payment Proof Details
                        </span>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          <div>
                            <label className="font-bold text-slate-600 block mb-0.5">Sender Mobile Number *</label>
                            <input 
                              type="text" 
                              required
                              placeholder="Enter sender mobile number"
                              value={mobileSenderPhone}
                              onChange={e => setMobileSenderPhone(e.target.value)}
                              className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl font-medium outline-none focus:border-indigo-500"
                            />
                          </div>

                          <div>
                            <label className="font-bold text-slate-600 block mb-0.5">Transaction ID / SMS Code *</label>
                            <input 
                              type="text" 
                              required
                              placeholder="Enter provider SMS reference"
                              value={mobileTxnId}
                              onChange={e => setMobileTxnId(e.target.value)}
                              className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl font-bold font-mono outline-none focus:border-indigo-500"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="font-bold text-slate-600 block mb-0.5 text-xs">Date of Transfer *</label>
                          <input 
                            type="date" 
                            required
                            value={mobileTxnDate}
                            onChange={e => setMobileTxnDate(e.target.value)}
                            className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-indigo-500"
                          />
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              {submissionError && <p role="alert" className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">{submissionError}</p>}
              <button 
                type="submit" 
                disabled={submittingGiving || (method === 'bank_transfer' && !currentBankChannel) || (method === 'mobile_money' && !currentMobileChannel)}
                className="w-full py-4 bg-indigo-600 text-white rounded-2xl text-base font-black hover:bg-indigo-700 shadow-lg shadow-indigo-100 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Gift size={18} /> {submittingGiving ? 'Submitting…' : 'Submit Giving for Verification'}
              </button>
            </form>
          )}
        </div>

        {/* Giving History Panel & Statement Export */}
        <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <h3 className="font-bold text-slate-900 text-base">
                'My Giving Submissions'
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={downloadCSVStatement}
                  title="Export giving submission history as CSV File"
                  className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-[10px] font-bold transition-all cursor-pointer flex items-center gap-1"
                >
                  <Download size={12} /> CSV
                </button>
                <button
                  type="button"
                  onClick={downloadPDFTaxStatement}
                  title="Download verified giving statement PDF"
                  className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl text-[10px] font-black transition-all cursor-pointer flex items-center gap-1"
                >
                  <Printer size={12} /> Tax PDF
                </button>
              </div>
            </div>
            <p className="text-xs text-slate-400 mb-4">
              'Your submitted giving details and verification status'
            </p>

            {filteredHistory.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs italic">
                No giving submissions yet. Submit your first contribution above.
              </div>
            ) : (
              <div className="space-y-3 overflow-y-auto max-h-[380px] pr-1">
                {filteredHistory.map(item => (
                  <div key={item.id} className="p-3 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold text-slate-800">{item.contributor_name}</div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-[10px] text-slate-500 uppercase font-semibold">{item.category.replace('_', ' ')}</span>
                        {item.frequency && item.frequency !== 'one_time' && (
                          <span className="text-[9px] font-black uppercase bg-indigo-100 text-indigo-800 px-1.5 py-0.2 rounded">
                            {item.frequency}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-black text-slate-900">{item.currency || 'SLE'} {Number(item.amount).toLocaleString()}</div>
                      <div className={`text-[9px] font-bold uppercase ${item.status === 'completed' ? 'text-emerald-700' : item.status === 'rejected' ? 'text-rose-700' : 'text-amber-700'}`}>
                        {item.status === 'completed' ? 'Verified' : item.status === 'rejected' ? 'Rejected' : 'Pending verification'}
                      </div>
                      <div className="text-[10px] text-slate-400">{new Date(item.date).toLocaleDateString()}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 flex flex-col gap-2">
            <button
              onClick={downloadPDFTaxStatement}
              className="w-full py-2.5 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Printer size={14} /> Download Verified Giving Statement (PDF)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// --- Prayer Wall Page ---

const PrayerPage = ({ profile }: { profile: Profile | null }) => {
  const [prayers, setPrayers] = useState<PrayerRequest[]>([]);
  const [newRequest, setNewRequest] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [prayerError, setPrayerError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadPrayers = async () => {
      setPrayerError(null);
      if (isSupabaseConfigured) {
        const { data, error } = await supabase.rpc('list_prayer_requests');
        if (!active) return;
        if (error) {
          setPrayerError(error.message || 'Unable to load prayer requests right now.');
          return;
        }
        if (Array.isArray(data)) setPrayers(data as PrayerRequest[]);
        return;
      }
      const { data, error } = await supabase.from('prayer_requests').select('*').order('date', { ascending: false });
      if (!active) return;
      if (error) {
        setPrayerError(error.message || 'Unable to load prayer requests right now.');
        return;
      }
      if (data) setPrayers(data as PrayerRequest[]);
    };
    void loadPrayers();
    return () => { active = false; };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newRequest.trim();
    if (!trimmed) return;
    setSubmitting(true);
    setPrayerError(null);

    try {
      if (isSupabaseConfigured) {
        const { data, error } = await supabase.rpc('submit_prayer_request', {
          p_request: trimmed,
          p_is_anonymous: isAnonymous
        });
        if (error) throw error;
        if (data) setPrayers(prev => [data as PrayerRequest, ...prev]);
        setNewRequest('');
        return;
      }

      const prayer: PrayerRequest = {
        id: typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `pray_${Date.now()}`,
        member_name: isAnonymous ? 'Anonymous Member' : `${profile?.first_name || 'Faithful'} ${profile?.last_name || 'Member'}`,
        request: trimmed,
        date: new Date().toISOString(),
        is_anonymous: isAnonymous,
        prayed_count: 1
      };

      const { error } = await supabase.from('prayer_requests').insert(prayer);
      if (error) throw error;
      setPrayers(prev => [prayer, ...prev]);
      setNewRequest('');
    } catch (err: any) {
      setPrayerError(err?.message || 'Unable to submit prayer request right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const incrementPrayer = async (id: string) => {
    if (isSupabaseConfigured) {
      const { data, error } = await supabase.rpc('increment_prayer_request_count', {
        p_prayer_request_id: id
      });
      if (error) {
        setPrayerError(error.message || 'Unable to record prayer right now.');
        return;
      }
      if (typeof data === 'number') {
        setPrayers(prev => prev.map(p => p.id === id ? { ...p, prayed_count: data } : p));
      }
      return;
    }
    setPrayers(prev => prev.map(p => p.id === id ? { ...p, prayed_count: p.prayed_count + 1 } : p));
  };

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      <div>
        <h2 className="text-3xl font-black text-slate-900 tracking-tight">Church Prayer Wall</h2>
        <p className="text-slate-500 text-sm">"Bear one another's burdens, and so fulfill the law of Christ." — Galatians 6:2</p>
      </div>

      {prayerError && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm font-semibold text-rose-700">
          {prayerError}
        </div>
      )}

      {/* Submit Prayer Box */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
        <h3 className="font-bold text-slate-900 text-base">Submit a Prayer Request</h3>
        <form onSubmit={handleSubmit} className="space-y-3">
          <textarea 
            rows={3}
            required
            placeholder="Share your prayer need, family petition, healing request, or praise report..."
            value={newRequest}
            onChange={(e) => setNewRequest(e.target.value)}
            className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs sm:text-sm outline-none focus:ring-2 focus:ring-indigo-500"
          />

          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer">
              <input 
                type="checkbox" 
                checked={isAnonymous}
                onChange={(e) => setIsAnonymous(e.target.checked)}
                className="w-4 h-4 rounded text-indigo-600"
              />
              <span>Post Anonymously</span>
            </label>

            <button 
              type="submit" 
              disabled={submitting || !newRequest.trim()}
              className="px-6 py-2.5 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 disabled:opacity-40 transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Send size={14} /> Submit to Prayer Wall
            </button>
          </div>
        </form>
      </div>

      {/* Prayer Feed */}
      <div className="space-y-4">
        {prayers.map(p => (
          <div key={p.id} className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center text-xs">
                  {p.member_name[0]}
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 text-sm">{p.member_name}</h4>
                  <p className="text-[10px] text-slate-400">{new Date(p.date).toLocaleDateString()}</p>
                </div>
              </div>
              <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded">Grace Cathedral</span>
            </div>

            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed bg-slate-50 p-4 rounded-2xl border border-slate-100">
              {p.request}
            </p>

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs font-bold text-slate-400">
                {p.prayed_count} Believers Prayed
              </span>
              <button 
                type="button"
                onClick={() => void incrementPrayer(p.id)}
                className="px-4 py-2 bg-rose-50 text-rose-600 hover:bg-rose-100 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Heart size={14} fill="currentColor" /> I Prayed For This
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// --- Congregation Live Sanctuary & On-Demand Past Videos (Option 1: External Embeds) ---

const StreamingPage = ({ profile }: { profile: Profile | null }) => {
  const location = useLocation();
  const initialTab = new URLSearchParams(location.search).get('tab') === 'past' ? 'past' : 'live';
  const [viewTab, setViewTab] = useState<'live' | 'past'>(initialTab);
  const [streams, setStreams] = useState<Stream[]>([]);
  const [publishedRecordings, setPublishedRecordings] = useState<StreamRecording[]>([]);
  const [selectedLiveId, setSelectedLiveId] = useState<string | null>(null);
  const [selectedPastId, setSelectedPastId] = useState<string | null>(null);
  const [selectedRecordingId, setSelectedRecordingId] = useState<string | null>(null);
  const [pastSearch, setPastSearch] = useState('');
  const [thumbErrors, setThumbErrors] = useState<Record<string, boolean>>({});
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewerCount, setViewerCount] = useState(1);
  const [isNetworkOnline, setIsNetworkOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine !== false
  );
  const countedStreamsRef = useRef<Set<string>>(new Set());
  const selectedLiveIdRef = useRef<string | null>(null);

  useEffect(() => {
    const requestedTab = new URLSearchParams(location.search).get('tab');
    if (requestedTab === 'past' || requestedTab === 'live') {
      setViewTab(requestedTab);
    }
  }, [location.search]);

  useEffect(() => {
    selectedLiveIdRef.current = selectedLiveId;
  }, [selectedLiveId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => setIsNetworkOnline(true);
    const handleOffline = () => setIsNetworkOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const filterVisibleStreams = (rows: Stream[]) =>
    rows.filter(
      s =>
        s.status !== 'cancelled' &&
        s.privacy !== 'private' &&
        (s.privacy === 'public' || Boolean(profile?.id))
    );

  const loadSanctuaryStreams = async (preferredLiveId?: string | null) => {
    try {
      const [rawStreams, rawRecordings] = await Promise.all([
        listStreams(),
        listStreamRecordings(null).catch(() => [] as StreamRecording[])
      ]);
      const visible = filterVisibleStreams(rawStreams);
      setStreams(visible);
      setPublishedRecordings(rawRecordings);

      const recordingsByStream: Record<string, StreamRecording[]> = {};
      for (const rec of rawRecordings) {
        if (!rec.is_published || (rec.status !== 'ready' && rec.status !== 'archived')) continue;
        recordingsByStream[rec.stream_id] = recordingsByStream[rec.stream_id] || [];
        recordingsByStream[rec.stream_id].push(rec);
      }

      const liveOrScheduled = visible.filter(s => s.status === 'live' || s.status === 'scheduled');
      const archivedOnly = visible.filter(
        s => s.status === 'archived' || (s.status === 'ended' && (recordingsByStream[s.id]?.length || 0) > 0)
      );
      const endedOnly = visible.filter(s => s.status === 'ended');

      setSelectedLiveId(prevId => {
        const keepId = preferredLiveId ?? prevId;
        if (keepId && visible.some(s => s.id === keepId && s.status !== 'archived')) {
          return keepId;
        }
        return liveOrScheduled.find(s => s.status === 'live')?.id
          || liveOrScheduled[0]?.id
          || endedOnly[0]?.id
          || null;
      });

      setSelectedPastId(prevId => {
        if (prevId && archivedOnly.some(s => s.id === prevId)) return prevId;
        return archivedOnly[0]?.id || null;
      });
    } catch {
      setStreams([]);
      setPublishedRecordings([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSanctuaryStreams(selectedLiveIdRef.current);

    const handleSync = () => {
      void loadSanctuaryStreams(selectedLiveIdRef.current);
    };
    const handleStorageSync = (e: StorageEvent) => {
      if (e.key === 'faithconnect_db_v2') {
        void loadSanctuaryStreams(selectedLiveIdRef.current);
      }
    };

    const unsubscribeFeed = subscribeToStreamsFeed({
      onStreamChanged: (eventType, updatedStream, oldId) => {
        setStreams(prev => {
          if (eventType === 'DELETE') {
            return prev.filter(item => item.id !== oldId);
          }
          if (!updatedStream) return prev;
          const isVisible =
            updatedStream.status !== 'cancelled' &&
            updatedStream.privacy !== 'private' &&
            (updatedStream.privacy === 'public' || Boolean(profile?.id));

          if (!isVisible) {
            if (selectedLiveIdRef.current === updatedStream.id && updatedStream.status === 'cancelled') {
              return prev.map(item => (item.id === updatedStream.id ? updatedStream : item));
            }
            return prev.filter(item => item.id !== updatedStream.id);
          }

          const exists = prev.some(item => item.id === updatedStream.id);
          if (exists) {
            return prev.map(item => (item.id === updatedStream.id ? updatedStream : item));
          }
          return [updatedStream, ...prev];
        });

        if (eventType === 'INSERT' && updatedStream && updatedStream.status === 'live') {
          setSelectedLiveId(prevId => prevId || updatedStream.id);
        }
      }
    });

    const unsubscribeRecordings = subscribeToStreamRecordings(null, () => {
      void loadSanctuaryStreams(selectedLiveIdRef.current);
    });

    window.addEventListener(STREAMS_UPDATED_EVENT, handleSync);
    window.addEventListener(STREAM_RECORDINGS_UPDATED_EVENT, handleSync);
    window.addEventListener('storage', handleStorageSync);
    return () => {
      unsubscribeFeed();
      unsubscribeRecordings();
      window.removeEventListener(STREAMS_UPDATED_EVENT, handleSync);
      window.removeEventListener(STREAM_RECORDINGS_UPDATED_EVENT, handleSync);
      window.removeEventListener('storage', handleStorageSync);
    };
  }, [profile?.id]);

  const liveOrScheduledStreams = streams.filter(
    s =>
      s.status === 'live' ||
      s.status === 'scheduled' ||
      (s.id === selectedLiveId && (s.status === 'ended' || s.status === 'cancelled'))
  );
  const recentEndedStream = streams.find(s => s.status === 'ended') || null;
  const activeLiveStream =
    liveOrScheduledStreams.find(s => s.id === selectedLiveId) ||
    liveOrScheduledStreams.find(s => s.status === 'live') ||
    liveOrScheduledStreams[0] ||
    recentEndedStream ||
    null;

  const publishedRecordingsByStream: Record<string, StreamRecording[]> = {};
  for (const rec of publishedRecordings) {
    if (!rec.is_published || (rec.status !== 'ready' && rec.status !== 'archived')) continue;
    publishedRecordingsByStream[rec.stream_id] = publishedRecordingsByStream[rec.stream_id] || [];
    publishedRecordingsByStream[rec.stream_id].push(rec);
  }

  const pastVideos = streams.filter(
    s => s.status === 'archived' || (s.status === 'ended' && (publishedRecordingsByStream[s.id]?.length || 0) > 0)
  );
  const filteredPastVideos = pastVideos.filter(video => {
    const q = pastSearch.trim().toLowerCase();
    if (!q) return true;
    const attachedTitles = (publishedRecordingsByStream[video.id] || [])
      .map(rec => rec.recording_title || '')
      .join(' ')
      .toLowerCase();
    return (
      (video.title || '').toLowerCase().includes(q) ||
      (video.description || '').toLowerCase().includes(q) ||
      (video.platform || '').toLowerCase().includes(q) ||
      attachedTitles.includes(q)
    );
  });
  const activePastVideo =
    pastVideos.find(v => v.id === selectedPastId) ||
    filteredPastVideos[0] ||
    pastVideos[0] ||
    null;
  const activePastRecordings = activePastVideo ? (publishedRecordingsByStream[activePastVideo.id] || []) : [];
  const activePastRecording =
    activePastRecordings.find(rec => rec.id === selectedRecordingId) ||
    activePastRecordings[0] ||
    null;

  const displayedStream = viewTab === 'past' ? activePastVideo : activeLiveStream;

  useEffect(() => {
    if (!activeLiveStream) {
      setMessages([]);
      return;
    }

    let mounted = true;
    const streamId = activeLiveStream.id;

    const loadChat = async () => {
      try {
        const loaded = await listStreamChatMessages(streamId);
        if (mounted) setMessages(loaded);
      } catch {
        if (mounted) setMessages([]);
      }
    };
    void loadChat();

    if (activeLiveStream.status === 'live' && !countedStreamsRef.current.has(streamId)) {
      countedStreamsRef.current.add(streamId);
      void incrementStreamViewCount(streamId).then(updatedCount => {
        if (mounted && typeof updatedCount === 'number' && updatedCount > 0) {
          setStreams(prev => prev.map(s => (s.id === streamId ? { ...s, view_count: updatedCount } : s)));
        }
      });
    }

    const unsubscribe = subscribeToStreamChannel(streamId, profile, {
      onMessageInserted: incoming => {
        if (incoming.status && incoming.status !== 'visible') return;
        setMessages(prev => (prev.some(m => m.id === incoming.id) ? prev : [...prev, incoming]));
      },
      onMessageUpdated: updated => {
        if (updated.status && updated.status !== 'visible') {
          setMessages(prev => prev.filter(m => m.id !== updated.id));
        } else {
          setMessages(prev =>
            prev.map(m =>
              m.id === updated.id
                ? { ...m, ...updated, profile: updated.profile || m.profile }
                : m
            )
          );
        }
      },
      onPresenceCountChange: count => {
        setViewerCount(count);
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [activeLiveStream?.id, activeLiveStream?.status, profile?.id]);

  useEffect(() => {
    if (viewTab !== 'past' || !activePastVideo) return;
    let mounted = true;
    const streamId = activePastVideo.id;
    if (!countedStreamsRef.current.has(streamId)) {
      countedStreamsRef.current.add(streamId);
      void incrementStreamViewCount(streamId).then(updatedCount => {
        if (mounted && typeof updatedCount === 'number' && updatedCount > 0) {
          setStreams(prev => prev.map(s => (s.id === streamId ? { ...s, view_count: updatedCount } : s)));
        }
      });
    }
    return () => {
      mounted = false;
    };
  }, [viewTab, activePastVideo?.id]);

  const isStreamCurrentlyLive = activeLiveStream?.status === 'live';
  const isLiveBroadcastEnded = activeLiveStream?.status === 'ended' || activeLiveStream?.status === 'cancelled';

  const liveMedia = activeLiveStream
    ? parseBroadcastMediaUrl(activeLiveStream.stream_url || activeLiveStream.embed_url, activeLiveStream.platform)
    : null;
  const activePastPlaybackUrl = activePastRecording?.playback_url || activePastVideo?.stream_url || activePastVideo?.embed_url || '';
  const isDirectVideoFile = /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(activePastPlaybackUrl);
  const pastMedia = activePastVideo
    ? parseBroadcastMediaUrl(activePastPlaybackUrl, activePastVideo.platform)
    : null;
  const displayedDurationSeconds = activePastRecording?.duration_seconds ?? null;

  return (
    <div className="space-y-4 sm:space-y-6 min-w-0">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-500">
            {isStreamCurrentlyLive && (
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0" />
            )}
            <span className={isStreamCurrentlyLive ? 'text-rose-600 uppercase tracking-wider font-black' : 'text-indigo-700'}>
              {isStreamCurrentlyLive ? 'Live Sanctuary Broadcast' : 'Sanctuary Media & Broadcasts'}
            </span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-1">Live Sanctuary &amp; Past Videos</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setViewTab('live')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                viewTab === 'live' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Radio size={13} className={isStreamCurrentlyLive ? 'text-rose-600' : ''} />
              <span>Live Broadcast</span>
            </button>
            <button
              type="button"
              onClick={() => setViewTab('past')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                viewTab === 'past' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Play size={13} />
              <span className="tabular-nums">Past Videos ({pastVideos.length})</span>
            </button>
          </div>

          {viewTab === 'live' && isStreamCurrentlyLive && (
            <span className="px-3.5 py-2 bg-rose-50 text-rose-700 text-xs font-bold rounded-xl inline-flex items-center gap-1.5 tabular-nums">
              <Radio size={14} className="animate-pulse" />
              <span>{viewerCount} Watching</span>
            </span>
          )}
          {displayedStream && (
            <span className="px-3 py-2 bg-slate-100 text-slate-700 text-xs font-bold rounded-xl inline-flex items-center gap-1.5 tabular-nums">
              <Eye size={14} className="text-slate-500" />
              <span>{(displayedStream.view_count ?? 0).toLocaleString()} views</span>
            </span>
          )}
        </div>
      </div>

      {!isNetworkOnline && (
        <div className="p-3.5 rounded-2xl border border-amber-200 bg-amber-50 text-amber-900 text-xs font-semibold flex items-center gap-2">
          <WifiOff size={15} className="text-amber-600 shrink-0" />
          <span>Your internet connection dropped. Live Sanctuary will synchronize automatically once you are back online.</span>
        </div>
      )}

      {loading ? (
        <div className="p-12 text-center text-slate-400 text-sm">Loading sanctuary media…</div>
      ) : viewTab === 'past' ? (
        <div className="space-y-6 min-w-0">
          {activePastVideo ? (
            <div className="space-y-4 min-w-0">
              <div className="aspect-video w-full bg-slate-950 rounded-2xl sm:rounded-3xl overflow-hidden shadow-xl relative border border-slate-800">
                {isDirectVideoFile && activePastPlaybackUrl ? (
                  <video
                    key={activePastRecording?.id || activePastVideo.id}
                    src={activePastPlaybackUrl}
                    poster={activePastVideo.thumbnail_url || undefined}
                    controls
                    playsInline
                    className="w-full h-full bg-black"
                  />
                ) : pastMedia?.valid && pastMedia.embedUrl ? (
                  <iframe
                    key={activePastRecording?.id || activePastVideo.id}
                    src={pastMedia.embedUrl}
                    className="w-full h-full"
                    title={activePastRecording?.recording_title || activePastVideo.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-center p-6 text-white bg-slate-900">
                    <Video size={36} className="text-indigo-400 mb-3" />
                    <h3 className="text-lg font-black">{activePastRecording?.recording_title || activePastVideo.title}</h3>
                    <p className="text-xs text-slate-300 mt-1 max-w-md">
                      This archived entry does not have a playable replay URL yet.
                    </p>
                  </div>
                )}
              </div>

              {activePastRecordings.length > 1 && (
                <div className="flex flex-wrap items-center gap-2">
                  {activePastRecordings.map(rec => {
                    const isSelectedRec = activePastRecording?.id === rec.id;
                    return (
                      <button
                        key={rec.id}
                        type="button"
                        onClick={() => setSelectedRecordingId(rec.id)}
                        className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ${
                          isSelectedRec
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <Play size={12} />
                        <span>{rec.recording_title}</span>
                        {rec.duration_seconds ? (
                          <span className="tabular-nums opacity-80">({formatStreamDuration(rec.duration_seconds)})</span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-start justify-between gap-4 min-w-0">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-medium">
                    <span className="font-bold text-indigo-700">
                      {activePastRecording ? 'Published Recording Replay' : 'On-Demand Sermon Replay'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="uppercase">{activePastVideo.platform}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {new Date(activePastVideo.scheduled_start).toLocaleDateString([], { dateStyle: 'medium' })}
                    </span>
                    {displayedDurationSeconds ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{formatStreamDuration(displayedDurationSeconds)}</span>
                      </>
                    ) : null}
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{(activePastVideo.view_count ?? 0).toLocaleString()} views</span>
                  </div>
                  <h3 className="text-xl sm:text-2xl font-black text-slate-900 break-words">
                    {activePastRecording?.recording_title || activePastVideo.title}
                  </h3>
                  {activePastVideo.description && (
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-3xl">{activePastVideo.description}</p>
                  )}
                </div>

                {(pastMedia?.valid && pastMedia.watchUrl) || (isDirectVideoFile && activePastPlaybackUrl) ? (
                  <a
                    href={(pastMedia?.watchUrl || activePastPlaybackUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <span>Open Source</span>
                    <ExternalLink size={13} />
                  </a>
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="space-y-4 min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base sm:text-lg font-black text-slate-900">Past Videos Library</h3>
                <p className="text-xs text-slate-500">
                  Published sermons and recorded services available to watch anytime at your own pace.
                </p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={pastSearch}
                  onChange={e => setPastSearch(e.target.value)}
                  placeholder="Search past sermons..."
                  className="w-full min-h-[40px] pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            {filteredPastVideos.length === 0 ? (
              <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-2">
                <Video size={28} className="mx-auto text-slate-300" />
                <p className="text-sm font-bold text-slate-800">No past videos available</p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {pastVideos.length === 0
                    ? 'Recorded sermons and replays published by your church media team will appear here for anytime viewing.'
                    : 'Try clearing your search filter to see all published videos.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4">
                {filteredPastVideos.map(video => {
                  const attached = publishedRecordingsByStream[video.id] || [];
                  const primaryRec = attached[0] || null;
                  const media = parseBroadcastMediaUrl(primaryRec?.playback_url || video.stream_url || video.embed_url, video.platform);
                  const thumbSrc = video.thumbnail_url || media.suggestedThumbnailUrl || '';
                  const showThumb = Boolean(thumbSrc) && !thumbErrors[video.id];
                  const isSelected = activePastVideo?.id === video.id;
                  const cardDuration = primaryRec?.duration_seconds ?? null;

                  return (
                    <button
                      key={video.id}
                      type="button"
                      onClick={() => {
                        setSelectedPastId(video.id);
                        setSelectedRecordingId(primaryRec?.id || null);
                      }}
                      className={`text-left bg-white rounded-2xl border overflow-hidden transition-colors cursor-pointer flex flex-col ${
                        isSelected ? 'border-indigo-600 ring-2 ring-indigo-600/20' : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="aspect-video w-full bg-slate-900 relative overflow-hidden">
                        {showThumb ? (
                          <img
                            src={thumbSrc}
                            alt={video.title}
                            referrerPolicy="no-referrer"
                            onError={() => setThumbErrors(prev => ({ ...prev, [video.id]: true }))}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 flex flex-col items-center justify-center p-4 text-center">
                            <Video size={28} className="text-indigo-300 mb-1.5" />
                            <span className="text-[11px] font-bold text-indigo-100 line-clamp-1">{video.title}</span>
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent flex items-end justify-between p-3">
                          <span className="inline-flex items-center gap-1.5 text-white text-xs font-bold">
                            <Play size={13} fill="currentColor" />
                            <span>{isSelected ? 'Playing' : 'Watch Replay'}</span>
                          </span>
                          {cardDuration ? (
                            <span className="text-white/90 text-[11px] font-semibold tabular-nums">
                              {formatStreamDuration(cardDuration)}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="p-4 space-y-1.5 flex-1 flex flex-col justify-between min-w-0">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 font-medium">
                            <span className="uppercase">{video.platform}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {new Date(video.scheduled_start).toLocaleDateString([], { dateStyle: 'medium' })}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{(video.view_count ?? 0).toLocaleString()} views</span>
                            {attached.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-indigo-700 font-semibold tabular-nums">
                                  {attached.length} recording{attached.length === 1 ? '' : 's'}
                                </span>
                              </>
                            )}
                          </div>
                          <h4 className="text-sm font-black text-slate-900 line-clamp-2 break-words">{video.title}</h4>
                        </div>
                        {video.description && (
                          <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">{video.description}</p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Live & Scheduled Broadcast Selector Strip */}
          {liveOrScheduledStreams.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {liveOrScheduledStreams.map(item => {
                const isSelected = activeLiveStream?.id === item.id;
                const isLive = item.status === 'live';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedLiveId(item.id)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-bold whitespace-nowrap inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0 ${
                      isSelected
                        ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {isLive && (
                      <span className={`w-2 h-2 rounded-full ${isSelected ? 'bg-white' : 'bg-rose-500'} animate-pulse`} />
                    )}
                    <span className="max-w-[200px] truncate">{item.title}</span>
                    <span className={`text-[10px] uppercase px-1.5 py-0.5 rounded ${
                      isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                    }`}>
                      {item.status}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {activeLiveStream ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 2xl:grid-cols-12 gap-4 sm:gap-6">
              <div className="lg:col-span-2 2xl:col-span-8 space-y-4 min-w-0">
                <div className="aspect-video w-full bg-slate-950 rounded-2xl sm:rounded-3xl overflow-hidden shadow-2xl relative border border-slate-800">
                  {isStreamCurrentlyLive && liveMedia?.valid && liveMedia.embedUrl ? (
                    <iframe
                      key={`${activeLiveStream.id}-live`}
                      src={liveMedia.embedUrl}
                      className="w-full h-full"
                      title={activeLiveStream.title}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  ) : isLiveBroadcastEnded ? (
                    <div className="w-full h-full flex flex-col items-center justify-center text-center p-6 sm:p-8 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 text-white">
                      <div className="w-14 h-14 rounded-2xl bg-slate-800 border border-slate-700 flex items-center justify-center mb-4">
                        <Radio size={28} className="text-slate-300" />
                      </div>
                      <h3 className="text-lg sm:text-2xl font-black mb-2">This Live Broadcast Has Ended</h3>
                      <p className="text-slate-300 text-xs sm:text-sm max-w-md mb-5 leading-relaxed">
                        The church media team has concluded <span className="font-bold text-white">{activeLiveStream.title}</span>. Live playback and chat are now closed.
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2.5">
                        {activeLiveStream.ended_at && (
                          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/10 text-xs font-semibold tabular-nums">
                            <Clock size={14} />
                            <span>Ended {new Date(activeLiveStream.ended_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
                          </div>
                        )}
                        {pastVideos.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setViewTab('past')}
                            className="min-h-[38px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Play size={13} />
                            <span>Browse Past Videos</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-center p-6 sm:p-8 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white">
                      <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-indigo-600/30 border border-indigo-400/30 flex items-center justify-center mb-3 sm:mb-4">
                        <Video size={32} className="text-indigo-400" />
                      </div>
                      <h3 className="text-lg sm:text-2xl font-black mb-2">{activeLiveStream.title}</h3>
                      <p className="text-indigo-200 text-xs sm:text-sm max-w-md mb-5">
                        {activeLiveStream.description || 'The broadcast will begin as soon as your church media team goes live.'}
                      </p>
                      <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 backdrop-blur-md text-xs font-bold tabular-nums">
                        <Clock size={14} /> Scheduled: {new Date(activeLiveStream.scheduled_start).toLocaleString()}
                      </div>
                    </div>
                  )}
                </div>

                <div className="bg-white p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-sm space-y-2.5 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-medium">
                      <span className={`font-black uppercase tracking-wider ${
                        isStreamCurrentlyLive
                          ? 'text-rose-600'
                          : isLiveBroadcastEnded
                            ? 'text-slate-600'
                            : 'text-indigo-700'
                      }`}>
                        {isStreamCurrentlyLive ? 'Live Now' : isLiveBroadcastEnded ? 'Broadcast Ended' : 'Scheduled'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="uppercase">{activeLiveStream.platform}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {new Date(activeLiveStream.scheduled_start).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                      </span>
                    </div>

                    {isStreamCurrentlyLive && liveMedia?.valid && liveMedia.watchUrl && (
                      <a
                        href={liveMedia.watchUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[34px] px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <span>Open External</span>
                        <ExternalLink size={12} />
                      </a>
                    )}
                  </div>
                  <h3 className="text-xl sm:text-2xl font-black text-slate-900 break-words">{activeLiveStream.title}</h3>
                  {activeLiveStream.description && (
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{activeLiveStream.description}</p>
                  )}
                </div>

                <StreamSanctuaryInteractivePanel
                  stream={activeLiveStream}
                  currentProfile={profile}
                />
              </div>

              {/* Interactive Live Chat Panel */}
              <div className="lg:col-span-1 2xl:col-span-4 min-w-0">
                <LiveStreamChatPanel
                  streamId={activeLiveStream.id}
                  streamStatus={activeLiveStream.status}
                  currentProfile={profile}
                  messages={messages}
                  onMessagesChange={setMessages}
                  heightClassName="h-[480px] lg:h-[600px] 2xl:h-[660px]"
                />
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 sm:p-12 text-center space-y-3">
              <Video size={32} className="mx-auto text-slate-300" />
              <div className="space-y-1">
                <h3 className="text-base font-black text-slate-900">No Live or Scheduled Broadcasts</h3>
                <p className="text-slate-500 text-xs sm:text-sm max-w-md mx-auto">
                  No service is streaming live right now. You can watch published sermon replays anytime in Past Videos.
                </p>
              </div>
              {pastVideos.length > 0 && (
                <button
                  type="button"
                  onClick={() => setViewTab('past')}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Play size={14} />
                  <span>Browse Past Videos ({pastVideos.length})</span>
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};

// --- Member Profile & Account Settings Page with Spiritual Milestones ---

const printHtmlDocument = (htmlContent: string) => {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(htmlContent);
  doc.close();

  const triggerPrint = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 1500);
    }
  };

  if (doc.readyState === 'complete') {
    setTimeout(triggerPrint, 120);
  } else {
    iframe.onload = () => setTimeout(triggerPrint, 120);
  }
};

const ProfilePage = ({ profile }: { profile: Profile | null }) => {
  const [churchProfile, setChurchProfile] = useState(() => getChurchProfile());

  useEffect(() => {
    const handleProfileUpdate = () => setChurchProfile(getChurchProfile());
    window.addEventListener('church-profile-updated', handleProfileUpdate);
    return () => window.removeEventListener('church-profile-updated', handleProfileUpdate);
  }, []);

  const [firstName, setFirstName] = useState(profile?.first_name || '');
  const [lastName, setLastName] = useState(profile?.last_name || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [genderInput, setGenderInput] = useState<'male' | 'female' | 'other'>(profile?.gender || 'other');
  const [dobInput, setDobInput] = useState(profile?.date_of_birth || '');
  const [maritalStatusInput, setMaritalStatusInput] = useState<'Single' | 'Married' | 'Widowed' | 'Divorced'>(profile?.marital_status || 'Single');
  const [marriageDateInput, setMarriageDateInput] = useState(profile?.marriage_date || '');
  const [memberDepartments, setMemberDepartments] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState(false);
  const [confirmResetData, setConfirmResetData] = useState(false);

  const [certificateModal, setCertificateModal] = useState(false);
  const [idCardModal, setIdCardModal] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setFirstName(profile.first_name || '');
    setLastName(profile.last_name || '');
    setPhone(profile.phone || '');
    setGenderInput(profile.gender || 'other');
    setDobInput(profile.date_of_birth || '');
    setMaritalStatusInput(profile.marital_status || 'Single');
    setMarriageDateInput(profile.marriage_date || '');
    setAvatarError(false);

    const loadAffiliations = () => {
      getMemberMinistryAffiliations()
        .then(byMember => {
          const list = byMember[profile.id] || [];
          setMemberDepartments(
            list.map(item => (item.is_leader ? `${item.ministry_name} (Leader)` : item.ministry_name))
          );
        })
        .catch(() => setMemberDepartments([]));
    };
    loadAffiliations();
    window.addEventListener(MINISTRY_JOIN_REQUESTS_UPDATED_EVENT, loadAffiliations);
    return () => window.removeEventListener(MINISTRY_JOIN_REQUESTS_UPDATED_EVENT, loadAffiliations);
  }, [profile]);

  const isBaptized = Boolean(profile?.is_baptized);
  const rawBaptismDate = profile?.baptism_date || '';
  const baptizedByName = profile?.baptized_by || '';
  const rawMembershipDate = profile?.membership_date || (profile?.created_at ? profile.created_at.slice(0, 10) : '');

  const achievements = [
    ...(isBaptized ? [{
      id: 'm1',
      title: 'Water Baptism Milestone',
      date: rawBaptismDate || 'Recorded',
      icon: Sparkles,
      badgeColor: 'bg-indigo-100 text-indigo-700 border-indigo-200'
    }] : []),
    ...(rawMembershipDate ? [{
      id: 'm2',
      title: 'Covenant Church Membership',
      date: rawMembershipDate,
      icon: ShieldCheck,
      badgeColor: 'bg-emerald-100 text-emerald-700 border-emerald-200'
    }] : [])
  ];

  const displayFirstName = firstName || profile?.first_name || 'Faithful';
  const displayLastName = lastName || profile?.last_name || 'Member';
  const displayInitials = `${displayFirstName[0] || 'F'}${displayLastName[0] || 'M'}`.toUpperCase();
  const formattedRole = (profile?.primary_role || 'member').replace(/_/g, ' ');
  const campusLabel = churchProfile.subtle_title || churchProfile.name || 'Grace Cathedral';

  // Dedicated Print Function for Baptism Certificate
  const handlePrintCertificate = () => {
    if (!isBaptized) return;
    const cp = churchProfile;
    const formattedBaptismDate =
      rawBaptismDate && !Number.isNaN(Date.parse(rawBaptismDate))
        ? new Date(rawBaptismDate).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
        : 'Recorded Date';
    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Certificate of Holy Baptism - ${displayFirstName} ${displayLastName}</title>
          <style>
            @page { size: A4 landscape; margin: 15mm; }
            body {
              font-family: Georgia, serif;
              margin: 0; padding: 0;
              background: #ffffff; color: #1e293b;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            .cert-card {
              border: 10px double #b45309;
              padding: 40px;
              background: #fffbeb;
              text-align: center;
              border-radius: 12px;
              box-sizing: border-box;
              min-height: 85vh;
              position: relative;
              display: flex; flex-direction: column; justify-content: space-between;
            }
            .logo-top-left {
              position: absolute;
              top: 25px;
              left: 25px;
              width: 60px;
              height: 60px;
              border-radius: 50%;
              border: 2px solid #d97706;
              overflow: hidden;
              background: #ffffff;
              display: flex; align-items: center; justify-content: center;
              font-size: 24px; color: #b45309;
            }
            .logo-top-right {
              position: absolute;
              top: 25px;
              right: 25px;
              width: 60px;
              height: 60px;
              border-radius: 50%;
              border: 2px solid #d97706;
              overflow: hidden;
              background: #ffffff;
              display: flex; align-items: center; justify-content: center;
              font-size: 24px; color: #b45309;
            }
            .header-title { font-size: 26px; font-weight: bold; text-transform: uppercase; color: #78350f; font-family: system-ui, sans-serif; }
            .subtitle { font-size: 11px; color: #92400e; text-transform: uppercase; letter-spacing: 2px; font-family: system-ui, sans-serif; margin-top: 4px; }
            .cert-title { font-size: 38px; font-weight: 900; color: #78350f; margin: 20px 0 10px 0; border-bottom: 2px solid #fde68a; display: inline-block; padding-bottom: 5px; }
            .scripture { font-style: italic; color: #475569; font-size: 13px; max-width: 600px; margin: 10px auto; line-height: 1.6; }
            .cert-name { font-size: 38px; font-weight: bold; color: #0f172a; margin: 18px 0; border-bottom: 2px solid #f59e0b; display: inline-block; padding: 0 40px; }
            .details { font-size: 13px; color: #334155; margin: 10px 0; }
            .date { font-size: 18px; font-weight: bold; color: #78350f; margin-top: 5px; }
            .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 60px; margin-top: 40px; border-top: 1px solid #fde68a; padding-top: 25px; }
            .sig-box { text-align: center; font-family: system-ui, sans-serif; }
            .sig-line { border-bottom: 1px solid #64748b; height: 30px; margin-bottom: 6px; font-style: italic; font-size: 16px; font-family: Georgia, serif; }
            .sig-label { font-size: 10px; text-transform: uppercase; font-weight: bold; color: #64748b; }
          </style>
        </head>
        <body>
          <div class="cert-card">
            <div class="logo-top-left">
              ${cp.logo_url ? `<img src="${cp.logo_url}" alt="Church Logo" style="width:100%;height:100%;object-fit:cover;border-radius:50%;" />` : 'FC'}
            </div>
            <div class="logo-top-right">
              ${cp.logo_url ? `<img src="${cp.logo_url}" alt="Church Logo" style="width:100%;height:100%;object-fit:cover;border-radius:50%;" />` : 'FC'}
            </div>

            <div>
              <div class="header-title">${cp.subtle_title || cp.name}</div>
              <div class="subtitle">Church of Faith & Christian Fellowship</div>
              <h1 class="cert-title">Certificate of Holy Baptism</h1>
              <p class="scripture">
                "Therefore we are buried with Him by baptism into death: that like as Christ was raised up from the dead by the glory of the Father, even so we also should walk in newness of life."
                <br><strong>— Romans 6:4</strong>
              </p>
              <p style="font-size: 12px; text-transform: uppercase; letter-spacing: 2px; color: #64748b; margin-top: 20px;">This certifies that</p>
              <div class="cert-name">${displayFirstName} ${displayLastName}</div>
              <p class="details">Having publicly professed faith in our Lord and Savior Jesus Christ, was baptized by immersion on</p>
              <div class="date">${formattedBaptismDate}</div>
            </div>

            <div class="signatures">
              <div class="sig-box">
                <div class="sig-line">${baptizedByName || 'Officiating Minister'}</div>
                <div class="sig-label">Officiating Minister</div>
              </div>
              <div class="sig-box">
                <div class="sig-line">${cp.senior_pastor || 'Senior Pastor'}</div>
                <div class="sig-label">Senior Pastor, ${cp.subtle_title || cp.name}</div>
              </div>
            </div>
          </div>
        </body>
      </html>
    `;
    printHtmlDocument(htmlContent);
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!firstName.trim() || !lastName.trim()) {
      setSaveError('First name and last name are required.');
      return;
    }

    setSaving(true);
    setSaveSuccess(false);
    setSaveError(null);

    try {
      const saved = await updateSelfProfile(profile.id, {
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        phone: phone.trim(),
        gender: genderInput,
        date_of_birth: dobInput || null,
        marital_status: maritalStatusInput,
        marriage_date: maritalStatusInput === 'Married' ? (marriageDateInput || null) : null
      });

      window.dispatchEvent(new CustomEvent('profile-updated', {
        detail: { ...saved, primary_role: profile.primary_role }
      }));
      setSaving(false);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3500);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Unable to update your profile.');
      setSaving(false);
    }
  };

  // Calculate membership years safely
  const parsedJoinYear = rawMembershipDate ? new Date(rawMembershipDate).getFullYear() : Number.NaN;
  const joinYear = Number.isNaN(parsedJoinYear) ? new Date().getFullYear() : parsedJoinYear;
  const currentYear = new Date().getFullYear();
  const yearsInFellowship = rawMembershipDate ? Math.max(1, currentYear - joinYear) : 0;
  const formattedBaptismDate = !isBaptized
    ? 'Not baptized'
    : !rawBaptismDate
      ? 'Date not recorded'
      : Number.isNaN(Date.parse(rawBaptismDate))
        ? rawBaptismDate
        : new Date(rawBaptismDate).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const formattedMembershipDate = !rawMembershipDate
    ? 'Not recorded'
    : Number.isNaN(Date.parse(rawMembershipDate))
      ? rawMembershipDate
      : new Date(rawMembershipDate).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

  const discipleshipPillars = [
    { label: 'Water Baptism', status: isBaptized ? 'Completed' : 'Pending', pct: isBaptized ? 100 : 0, barClass: isBaptized ? 'bg-emerald-400' : 'bg-slate-600', textClass: isBaptized ? 'text-emerald-300' : 'text-slate-300', icon: CheckCircle2 },
    { label: 'Covenant Membership', status: (profile?.membership_status || 'active') === 'active' ? 'Confirmed' : (profile?.membership_status || 'Pending'), pct: (profile?.membership_status || 'active') === 'active' ? 100 : 50, barClass: 'bg-emerald-400', textClass: 'text-emerald-300', icon: ShieldCheck },
    { label: 'Discipleship & Communion', status: 'Active Learner', pct: 75, barClass: 'bg-amber-400', textClass: 'text-amber-300', icon: BookOpen },
    { label: 'Ministry Involvement', status: memberDepartments.length > 0 ? 'Serving' : 'Open to Serve', pct: memberDepartments.length > 0 ? 100 : 25, barClass: 'bg-indigo-400', textClass: 'text-indigo-200', icon: Sparkles }
  ];
  const overallSpiritualGrowth = Math.round(
    discipleshipPillars.reduce((sum, item) => sum + item.pct, 0) / discipleshipPillars.length
  );

  return (
    <div className="space-y-5 sm:space-y-6 pb-20 md:pb-12">
      {/* Unified Member Identity Header & Credential Actions */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 min-w-0">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-indigo-50 border border-indigo-200 overflow-hidden flex items-center justify-center text-indigo-700 font-black text-xl sm:text-2xl shrink-0">
              {profile?.avatar_url && !avatarError ? (
                <img
                  src={profile.avatar_url}
                  alt={`${displayFirstName} ${displayLastName}`}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span>{displayInitials}</span>
              )}
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 font-semibold">
                <span className="text-indigo-700 font-bold">Member Account</span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{formattedRole}</span>
                {yearsInFellowship > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{yearsInFellowship} {yearsInFellowship === 1 ? 'Year' : 'Years'} Covenant Member</span>
                  </>
                )}
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight truncate">
                My Profile & Spiritual Journey
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 max-w-2xl leading-relaxed">
                Manage your personal contact information and view your pastorally verified church milestones at {campusLabel}.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIdCardModal(true)}
              className="min-h-[40px] px-4 py-2 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200/70 text-xs font-bold rounded-xl transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <CreditCard size={15} className="shrink-0" />
              <span>Member ID Card</span>
            </button>

            <button
              type="button"
              disabled={!isBaptized}
              title={isBaptized ? 'View Baptism Certificate' : 'Available once baptism is recorded by church leadership'}
              onClick={() => setCertificateModal(true)}
              className="min-h-[40px] px-4 py-2 bg-amber-50 text-amber-800 hover:bg-amber-100 disabled:opacity-40 disabled:cursor-not-allowed border border-amber-200/70 text-xs font-bold rounded-xl transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Printer size={15} className="shrink-0" />
              <span>Baptism Certificate</span>
            </button>
          </div>
        </div>
      </div>

      {saveSuccess && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold rounded-xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            <span>Profile details updated successfully.</span>
          </div>
          <button
            type="button"
            onClick={() => setSaveSuccess(false)}
            className="p-1 text-emerald-700 hover:text-emerald-900 cursor-pointer shrink-0"
            aria-label="Dismiss confirmation"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {saveError && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-900 text-xs font-bold rounded-xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle size={16} className="text-rose-600 shrink-0" />
            <span>{saveError}</span>
          </div>
          <button
            type="button"
            onClick={() => setSaveError(null)}
            className="p-1 text-rose-700 hover:text-rose-900 cursor-pointer shrink-0"
            aria-label="Dismiss error"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Multi-Breakpoint Workspace: 1-Col Mobile -> Tablet 2-Col Side Cards -> Desktop 12-Col Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6 items-start">
        {/* LEFT PRIMARY COLUMN (7 cols on xl+): Personal Details Form + Service Recognitions */}
        <div className="xl:col-span-7 space-y-5 sm:space-y-6 min-w-0">
          <form
            onSubmit={handleUpdate}
            className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-6 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <User className="text-indigo-600 shrink-0" size={19} />
                <div className="min-w-0">
                  <h3 className="text-base font-black text-slate-900">Personal & Contact Information</h3>
                  <p className="text-xs text-slate-500">Keep your directory name, phone, birthday, and marital details current.</p>
                </div>
              </div>
              <span className="text-[11px] font-mono text-slate-500 truncate max-w-full">
                {profile?.email || 'No email recorded'}
              </span>
            </div>

            {/* Identity & Contact Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="font-bold text-slate-700 block mb-1.5">First Name *</label>
                <input
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs font-bold text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1.5">Last Name *</label>
                <input
                  type="text"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs font-bold text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1.5">Phone Number</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+232 76 000 000"
                  className="w-full min-h-[42px] px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs font-bold text-slate-900 tabular-nums focus:bg-white focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1.5">Portal Email</label>
                <input
                  type="email"
                  disabled
                  value={profile?.email || ''}
                  className="w-full min-h-[42px] px-3.5 py-2.5 bg-slate-100 border border-slate-200 rounded-xl text-sm sm:text-xs font-mono text-slate-500 cursor-not-allowed"
                />
              </div>
            </div>

            {/* Household & Life Dates */}
            <div className="pt-5 border-t border-slate-100 space-y-4">
              <div>
                <h4 className="text-sm font-black text-slate-900">Birth Date & Marital Details</h4>
                <p className="text-[11px] text-slate-500 mt-0.5">Used for pastoral care, birthday greetings, and family anniversary prayers.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-slate-700 block mb-1.5">Date of Birth</label>
                  <input
                    type="date"
                    value={dobInput}
                    onChange={(e) => setDobInput(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs font-bold text-slate-900 tabular-nums focus:bg-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1.5">Gender</label>
                  <select
                    value={genderInput}
                    onChange={(e) => setGenderInput(e.target.value as 'male' | 'female' | 'other')}
                    className="w-full min-h-[42px] px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs font-bold text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none cursor-pointer"
                  >
                    <option value="female">Female</option>
                    <option value="male">Male</option>
                    <option value="other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1.5">Marital Status</label>
                  <select
                    value={maritalStatusInput}
                    onChange={(e) => setMaritalStatusInput(e.target.value as 'Single' | 'Married' | 'Widowed' | 'Divorced')}
                    className="w-full min-h-[42px] px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs font-bold text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none cursor-pointer"
                  >
                    <option value="Single">Single</option>
                    <option value="Married">Married</option>
                    <option value="Widowed">Widowed</option>
                    <option value="Divorced">Divorced</option>
                  </select>
                </div>

                {maritalStatusInput === 'Married' && (
                  <div className="sm:col-span-2">
                    <label className="font-bold text-slate-700 block mb-1.5">Wedding / Marriage Anniversary Date</label>
                    <input
                      type="date"
                      value={marriageDateInput}
                      onChange={(e) => setMarriageDateInput(e.target.value)}
                      className="w-full min-h-[42px] px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs font-bold text-slate-900 tabular-nums focus:bg-white focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Portal Role & Ministry Assignment */}
            <div className="pt-5 border-t border-slate-100 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-slate-700 block mb-1.5">Assigned System Role</label>
                  <input
                    type="text"
                    disabled
                    value={formattedRole.toUpperCase()}
                    className="w-full min-h-[42px] px-3.5 py-2.5 bg-slate-100 border border-slate-200 rounded-xl text-sm sm:text-xs font-bold text-slate-500 cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1.5">Ministry Affiliations</label>
                  <input
                    type="text"
                    disabled
                    value={memberDepartments.length > 0 ? memberDepartments.join(', ') : 'General Congregation'}
                    className="w-full min-h-[42px] px-3.5 py-2.5 bg-slate-100 border border-slate-200 rounded-xl text-sm sm:text-xs font-bold text-slate-500 cursor-not-allowed"
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-400">
                System permissions, department memberships, and membership milestones are managed by your Lead Pastor or Church Admin.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-100">
              <span className="text-[11px] text-slate-500">
                Changes sync across your directory profile and digital credentials.
              </span>
              <button
                type="submit"
                disabled={saving}
                className="w-full sm:w-auto min-h-[42px] px-6 py-2.5 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 disabled:opacity-60 transition-colors cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                <Check size={15} />
                <span>{saving ? 'Saving Changes...' : 'Save Profile Changes'}</span>
              </button>
            </div>
          </form>

          {/* Service Recognitions & Covenant Badges */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900">Recorded Covenant Milestones</h3>
                <p className="text-xs text-slate-500">Verified church milestones recorded on your membership file.</p>
              </div>
              <span className="text-xs font-bold text-slate-500 tabular-nums shrink-0">
                {achievements.length} recorded
              </span>
            </div>

            {achievements.length === 0 ? (
              <p className="text-xs text-slate-500">No milestone dates are currently recorded on your membership file.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {achievements.map(ach => (
                  <div key={ach.id} className="p-3.5 bg-slate-50/70 rounded-xl border border-slate-200 flex items-center gap-3 min-w-0">
                    <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${ach.badgeColor}`}>
                      <ach.icon size={18} />
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-bold text-slate-900 text-xs truncate">{ach.title}</h4>
                      <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">Recorded {ach.date}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT SIDE COLUMN (5 cols on xl+): 2-Col Side-by-Side on Tablet/Laptop (md–lg), Stacked Sidebar on xl+ */}
        <div className="xl:col-span-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 gap-5 sm:gap-6 min-w-0">
          {/* Spiritual Progression Matrix */}
          <div className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-5 sm:p-6 text-white space-y-5 relative overflow-hidden">
            <div className="flex flex-col sm:flex-row md:flex-col 2xl:flex-row items-center sm:items-start md:items-center 2xl:items-start gap-5">
              {/* SVG Donut Chart */}
              <div className="relative w-36 h-36 sm:w-40 sm:h-40 shrink-0 flex items-center justify-center">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                  <path
                    className="text-indigo-950/80"
                    strokeWidth="3.8"
                    stroke="currentColor"
                    fill="none"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                  <path
                    className="text-amber-400 transition-all duration-700 ease-out"
                    strokeDasharray={`${overallSpiritualGrowth}, 100`}
                    strokeWidth="3.8"
                    strokeLinecap="round"
                    stroke="currentColor"
                    fill="none"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                </svg>
                <div className="absolute flex flex-col items-center text-center">
                  <span className="text-3xl font-black text-amber-300 tracking-tight tabular-nums">{overallSpiritualGrowth}%</span>
                  <span className="text-[10px] font-bold tracking-wider text-indigo-200 uppercase">Growth</span>
                </div>
              </div>

              <div className="min-w-0 space-y-1.5 text-center sm:text-left md:text-center 2xl:text-left">
                <p className="text-[11px] font-bold text-amber-300 tracking-wide">Discipleship Journey</p>
                <h3 className="text-lg sm:text-xl font-black text-white">Spiritual Progression Matrix</h3>
                <p className="text-xs text-indigo-200 leading-relaxed">
                  Your Christian growth milestones mapped across core discipleship pillars at {campusLabel}.
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-1 border-t border-white/10">
              {discipleshipPillars.map((pillar) => {
                const IconComp = pillar.icon;
                return (
                  <div key={pillar.label} className="pt-2 first:pt-3">
                    <div className="flex items-center justify-between gap-2 text-xs font-bold mb-1.5">
                      <span className="text-indigo-100 flex items-center gap-1.5 min-w-0 truncate">
                        <IconComp size={13} className="shrink-0 opacity-90" />
                        <span className="truncate">{pillar.label}</span>
                      </span>
                      <span className={`${pillar.textClass} tabular-nums whitespace-nowrap shrink-0`}>
                        {pillar.pct}% ({pillar.status})
                      </span>
                    </div>
                    <div className="w-full bg-indigo-950/90 h-2 rounded-full overflow-hidden">
                      <div className={`${pillar.barClass} h-full rounded-full`} style={{ width: `${pillar.pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Spiritual Milestones & Credentials */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 min-w-0">
                <Trophy size={19} className="text-amber-500 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-base font-black text-slate-900">Milestones & Credentials</h3>
                  <p className="text-xs text-slate-500">Pastorally managed baptism and membership records.</p>
                </div>
              </div>
              <span className="px-2.5 py-1 bg-slate-100 text-slate-600 text-[10px] font-bold rounded-lg whitespace-nowrap shrink-0">
                Staff Verified
              </span>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-4 bg-white space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-500">Water Baptism</span>
                  <span className={`text-xs font-bold ${isBaptized ? 'text-emerald-700' : 'text-slate-500'}`}>
                    {isBaptized ? 'Completed' : 'Not Recorded'}
                  </span>
                </div>
                <div>
                  <p className="text-base font-black text-slate-900 tabular-nums">{formattedBaptismDate}</p>
                  {isBaptized && (
                    <p className="text-xs text-slate-500 mt-0.5">
                      Officiated by <strong className="text-slate-700">{baptizedByName || 'Pastor / Admin'}</strong>
                    </p>
                  )}
                </div>
                {isBaptized && (
                  <button
                    type="button"
                    onClick={() => setCertificateModal(true)}
                    className="w-full min-h-[40px] px-3.5 py-2 bg-amber-50 border border-amber-200/80 text-amber-800 hover:bg-amber-100 text-xs font-bold rounded-xl transition-colors cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    <FileText size={14} className="shrink-0" />
                    <span>View & Download Certificate</span>
                  </button>
                )}
              </div>

              <div className="p-4 bg-white space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-500">Church Membership</span>
                  <span className="text-xs font-bold text-indigo-700 tabular-nums">
                    {yearsInFellowship > 0 ? `${yearsInFellowship} ${yearsInFellowship === 1 ? 'Year' : 'Years'} Active` : (profile?.membership_status || 'Active')}
                  </span>
                </div>
                <div>
                  <p className="text-base font-black text-slate-900 tabular-nums">{formattedMembershipDate}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{campusLabel} Covenant Member</p>
                </div>
                <button
                  type="button"
                  onClick={() => setIdCardModal(true)}
                  className="w-full min-h-[40px] px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <CreditCard size={14} className="shrink-0" />
                  <span>View & Print Digital Member ID</span>
                </button>
              </div>
            </div>
            <p className="text-[11px] text-slate-400">
              Need a correction to your baptism or membership date? Please contact your branch pastor or church administrator.
            </p>
          </div>
        </div>
      </div>

      {/* Formal Baptism Certificate Modal */}
      {certificateModal && isBaptized && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[100] flex items-start justify-center p-3 sm:p-6 pt-16 sm:pt-20 pb-12 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-8 max-w-2xl w-full shadow-2xl border border-amber-200 my-auto space-y-5 sm:space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
              <div className="flex items-center gap-2 min-w-0">
                <Award size={22} className="text-amber-600 shrink-0" />
                <h3 className="font-black text-slate-900 text-base sm:text-lg truncate">Official Church Baptism Certificate</h3>
              </div>
              <div className="flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handlePrintCertificate}
                  className="min-h-[40px] px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Printer size={14} /> Print / Save as PDF
                </button>
                <button
                  type="button"
                  onClick={() => setCertificateModal(false)}
                  className="min-h-[40px] min-w-[40px] p-2 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer inline-flex items-center justify-center"
                  aria-label="Close certificate preview"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Certificate Preview Modal Area */}
            <div id="printable-certificate" className="border-4 sm:border-8 border-double border-amber-600/70 bg-gradient-to-b from-amber-50/40 via-white to-amber-50/30 p-5 sm:p-10 rounded-2xl text-center space-y-5 relative font-serif shadow-inner">
              <div className="hidden sm:block absolute top-4 left-4 w-10 h-10 border-t-2 border-l-2 border-amber-600/60 pointer-events-none" />
              <div className="hidden sm:block absolute top-4 right-4 w-10 h-10 border-t-2 border-r-2 border-amber-600/60 pointer-events-none" />
              <div className="hidden sm:block absolute bottom-4 left-4 w-10 h-10 border-b-2 border-l-2 border-amber-600/60 pointer-events-none" />
              <div className="hidden sm:block absolute bottom-4 right-4 w-10 h-10 border-b-2 border-r-2 border-amber-600/60 pointer-events-none" />

              {/* Church Seal / Branding */}
              <div className="flex flex-col items-center">
                <div className="w-14 h-14 sm:w-16 sm:h-16 bg-amber-100 rounded-full border-2 border-amber-500/80 flex items-center justify-center text-amber-800 shadow-md mb-2 overflow-hidden">
                  {churchProfile.logo_url ? (
                    <img src={churchProfile.logo_url} alt="Logo" className="w-full h-full object-cover rounded-full" />
                  ) : (
                    <Church size={28} />
                  )}
                </div>
                <h2 className="text-lg sm:text-2xl font-black text-slate-900 tracking-wider uppercase font-sans">
                  {campusLabel}
                </h2>
                <p className="text-[11px] sm:text-xs uppercase font-bold text-amber-800 tracking-widest font-sans mt-0.5">
                  Church of Faith & Christian Fellowship
                </p>
              </div>

              <div className="py-1">
                <h1 className="text-xl sm:text-3xl font-extrabold text-amber-900 font-serif tracking-tight border-b-2 border-amber-300 inline-block pb-1 px-4 sm:px-6">
                  Certificate of Holy Baptism
                </h1>
              </div>

              <p className="text-xs sm:text-sm italic text-slate-600 max-w-md mx-auto leading-relaxed">
                "Therefore we are buried with Him by baptism into death: that like as Christ was raised up from the dead by the glory of the Father, even so we also should walk in newness of life."
                <span className="block font-bold text-amber-800 not-italic text-xs mt-1">— Romans 6:4</span>
              </p>

              <div className="py-2 sm:py-3 space-y-2.5">
                <p className="text-xs font-sans uppercase tracking-widest text-slate-500">This certifies that</p>
                <p className="text-2xl sm:text-4xl font-extrabold text-slate-900 font-serif border-b border-amber-400/80 inline-block px-4 sm:px-8 py-1 break-words max-w-full">
                  {displayFirstName} {displayLastName}
                </p>
                <p className="text-xs text-slate-600 max-w-md mx-auto pt-1">
                  Having publicly professed faith in our Lord and Savior Jesus Christ, was baptized by immersion on
                </p>
                <p className="text-base sm:text-lg font-bold text-amber-900 font-sans tabular-nums">
                  {formattedBaptismDate}
                </p>
              </div>

              {/* Signatures */}
              <div className="pt-6 border-t border-amber-200/80 grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-8 text-center font-sans">
                <div>
                  <div className="border-b border-slate-400 pb-1 font-serif italic text-slate-800 text-sm">
                    {baptizedByName || 'Officiating Minister'}
                  </div>
                  <p className="text-[10px] uppercase font-bold text-slate-500 tracking-wider mt-1">Officiating Minister</p>
                </div>
                <div>
                  <div className="border-b border-slate-400 pb-1 font-serif italic text-slate-800 text-sm">
                    {churchProfile.senior_pastor || 'Senior Pastor'}
                  </div>
                  <p className="text-[10px] uppercase font-bold text-slate-500 tracking-wider mt-1">Senior Pastor, {campusLabel}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Official Member ID Card Modal (CR80 Landscape & Portrait) */}
      <MemberIdCardModal
        open={idCardModal}
        onClose={() => setIdCardModal(false)}
        profile={
          profile
            ? {
                ...profile,
                first_name: displayFirstName,
                last_name: displayLastName,
                phone: phone || profile.phone
              }
            : null
        }
        churchProfile={churchProfile}
        departments={memberDepartments}
        onPrintDocument={printHtmlDocument}
      />

      {/* Official Member ID Card modal closes above */}

      {/* Inline Sample Data Reset Control (mock mode only) */}
      {isSupabaseMockMode && <div className="pt-2 flex flex-wrap items-center justify-center gap-2 text-xs">
        {confirmResetData ? (
          <>
            <span className="text-slate-600 font-semibold">Reset local sample data and reload?</span>
            <button
              type="button"
              onClick={() => resetLocalDatabase()}
              className="min-h-[36px] px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-lg cursor-pointer"
            >
              Confirm Reset
            </button>
            <button
              type="button"
              onClick={() => setConfirmResetData(false)}
              className="min-h-[36px] px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg cursor-pointer"
            >
              Cancel
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmResetData(true)}
            className="min-h-[36px] px-3 py-1.5 text-xs text-rose-600 hover:text-rose-800 hover:bg-rose-50 rounded-lg font-bold cursor-pointer transition-colors"
          >
            Reset Sample Data & Reload
          </button>
        )}
      </div>}
    </div>
  );
};

// --- Landing Page ---

const LandingPage = ({ 
  profile, 
  session 
}: { 
  profile: Profile | null; 
  session: any;
}) => {
  const [showAuthModal, setShowAuthModal] = useState(false);
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-white">
      <Navbar 
        profile={profile} 
        onOpenAuth={() => setShowAuthModal(true)} 
      />

      {/* Hero Section */}
      <div className="pt-32 pb-20 px-6 max-w-7xl mx-auto text-center">
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-bold uppercase tracking-wider mb-8">
          <Sparkles size={14} /> FaithConnect Grace Cathedral • Single Church Edition
        </div>

        <h1 className="text-4xl sm:text-6xl font-black text-slate-900 tracking-tight max-w-4xl mx-auto leading-tight">
          Connecting Congregations Through <span className="text-indigo-600">Faith, Fellowship & Ministry</span>
        </h1>

        <p className="text-lg sm:text-xl text-slate-600 mt-6 max-w-2xl mx-auto leading-relaxed">
          The all-in-one platform for Grace Cathedral: manage membership, ministries & teams, tithes & offerings, and live sanctuary streaming.
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mt-10">
          {session ? (
            <>
              <button 
                type="button"
                onClick={() => navigate('/portal')} 
                className="w-full sm:w-auto px-8 py-4 bg-indigo-600 text-white rounded-2xl text-lg font-black hover:bg-indigo-700 transition-all shadow-xl shadow-indigo-100 flex items-center justify-center gap-2 cursor-pointer"
              >
                Launch Member Portal <ArrowRight size={20} />
              </button>
              <button 
                type="button"
                onClick={() => navigate('/portal/streaming')} 
                className="w-full sm:w-auto px-8 py-4 bg-slate-100 text-slate-800 rounded-2xl text-lg font-bold hover:bg-slate-200 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                Watch Sanctuary Live
              </button>
            </>
          ) : (
            <button 
              type="button"
              onClick={() => setShowAuthModal(true)} 
              className="w-full sm:w-auto px-8 py-4 bg-indigo-600 text-white rounded-2xl text-lg font-black hover:bg-indigo-700 transition-all shadow-xl shadow-indigo-100 flex items-center justify-center gap-2 cursor-pointer"
            >
              Launch Member Portal <ArrowRight size={20} />
            </button>
          )}
        </div>

        {/* Feature Highlights Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mt-24 text-left">
          <div className="p-8 rounded-3xl bg-slate-50 border border-slate-200">
            <div className="w-12 h-12 bg-indigo-100 text-indigo-600 rounded-2xl flex items-center justify-center mb-6">
              <Users size={24} />
            </div>
            <h3 className="text-xl font-bold text-slate-900 mb-2">Congregation & Ministries</h3>
            <p className="text-slate-600 text-sm leading-relaxed">
              Complete member directory, department leadership (Choir, Youth, Ushers, Media), and pastoral care tools.
            </p>
          </div>

          <div className="p-8 rounded-3xl bg-slate-50 border border-slate-200">
            <div className="w-12 h-12 bg-rose-100 text-rose-600 rounded-2xl flex items-center justify-center mb-6">
              <Radio size={24} />
            </div>
            <h3 className="text-xl font-bold text-slate-900 mb-2">Live Sanctuary Streaming</h3>
            <p className="text-slate-600 text-sm leading-relaxed">
              Broadcast Sunday services with live viewer count, RTMP encoder management, and real-time congregation chat.
            </p>
          </div>

          <div className="p-8 rounded-3xl bg-slate-50 border border-slate-200">
            <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-2xl flex items-center justify-center mb-6">
              <DollarSign size={24} />
            </div>
            <h3 className="text-xl font-bold text-slate-900 mb-2">Giving & Stewardship</h3>
            <p className="text-slate-600 text-sm leading-relaxed">
              Member giving portal for tithes, offerings, and building funds with instant receipts and financial ledger tracking.
            </p>
          </div>
        </div>
      </div>

      {/* In-page interactive modal */}
      {showAuthModal && (
        <div 
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 md:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAuthModal(false);
          }}
        >
          <AuthCard 
            initialSignUp={false} 
            onClose={() => setShowAuthModal(false)} 
          />
        </div>
      )}
    </div>
  );
};

// --- Main App Root ---

const ROLE_DISPLAY_PRIORITY: Record<string, number> = {
  super_admin: 8,
  admin: 7,
  district_admin: 6,
  pastor: 5,
  finance_officer: 4,
  leader: 3,
  worker: 2,
  member: 1
};

const AppShell = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [session, setSession] = useState<any>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [setupStatus, setSetupStatus] = useState<InitialSetupStatus | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!isSupabaseUnconfigured);
  const activeAuthUserIdRef = useRef<string | null>(null);
  const activeProfileRef = useRef<Profile | null>(null);
  const activeSetupStatusRef = useRef<InitialSetupStatus | null>(null);
  const inFlightAuthUserIdRef = useRef<string | null>(null);
  const requiresBootstrapOnboarding = Boolean(
    session && setupStatus && setupStatus.isBootstrapAdmin && !setupStatus.isCompleted
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedConsole, setSelectedConsole] = useState<ConsoleKey>(() =>
    getActiveConsoleForRoute(location.pathname, location.search)
  );
  const [desktopSidebarCollapsed, setDesktopSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('fc_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const activeConsole: ConsoleKey = location.pathname.startsWith('/portal')
    ? getActiveConsoleForRoute(location.pathname, location.search)
    : selectedConsole;

  useEffect(() => {
    if (location.pathname.startsWith('/portal')) {
      setSelectedConsole(getActiveConsoleForRoute(location.pathname, location.search));
    }
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.pathname === '/auth' && window.location.search && !window.location.hash) {
      navigate(`/auth${window.location.search}`, { replace: true });
    }
  }, [navigate]);

  const handleToggleDesktopSidebar = () => {
    setDesktopSidebarCollapsed(prev => {
      const next = !prev;
      try {
        localStorage.setItem('fc_sidebar_collapsed', String(next));
      } catch {
        // Ignore storage write failure in restricted contexts
      }
      return next;
    });
  };

  const fetchProfile = async (userId: string) => {
    inFlightAuthUserIdRef.current = userId;
    const clearSessionState = () => {
      setSession(null);
      setProfile(null);
      setSetupStatus(null);
      activeProfileRef.current = null;
      activeSetupStatusRef.current = null;
      activeAuthUserIdRef.current = null;
    };
    try {
      if (isSupabaseConfigured) {
        let currentSetupStatus: InitialSetupStatus | null = null;
        try {
          currentSetupStatus = await getInitialSetupStatus();
        } catch (setupErr: any) {
          if (isMissingSetupRpcError(setupErr)) {
            console.warn('Initial setup RPC not installed on this database; continuing with standard profile check.');
          } else {
            setAuthError(setupErr?.message || 'Unable to verify initial church setup status.');
            await supabase.auth.signOut();
            clearSessionState();
            return;
          }
        }
        if (currentSetupStatus) {
          setSetupStatus(currentSetupStatus);
          activeSetupStatusRef.current = currentSetupStatus;
          if (!currentSetupStatus.isCompleted) {
            if (currentSetupStatus.isBootstrapAdmin) {
              setAuthError(null);
              setProfile(null);
              activeProfileRef.current = null;
              activeAuthUserIdRef.current = userId;
              return;
            }
            setAuthError('Initial church setup is pending completion by the provisioned installation administrator.');
            await supabase.auth.signOut();
            clearSessionState();
            return;
          }
        }
        const { data, error } = await supabase
          .from('profiles')
          .select('id,auth_user_id,branch_id,first_name,last_name,email,phone,gender,avatar_url,portal_access_status,record_status,membership_status,membership_date,created_at,is_baptized,baptism_date,baptized_by_profile_id,baptized_by_name_snapshot,date_of_birth,marital_status,marriage_date')
          .eq('auth_user_id', userId)
          .maybeSingle();
        if (error) throw error;
        if (!data) {
          setAuthError('This account is not linked to a church profile. Ask a church administrator to provision portal access; matching email addresses alone do not grant access.');
          await supabase.auth.signOut();
          clearSessionState();
          return;
        }
        if (data.portal_access_status !== 'active' || data.record_status !== 'active') {
          setAuthError('Your linked church profile is not currently active for portal access. Contact a church administrator.');
          await supabase.auth.signOut();
          clearSessionState();
          return;
        }
        const { data: assignments, error: roleError } = await supabase
          .from('profile_role_assignments')
          .select('assigned_at,expires_at,is_active,roles(name,is_active)')
          .eq('profile_id', data.id)
          .eq('is_active', true);
        if (roleError) console.warn('Could not load database role assignments', roleError);
        const nowMs = Date.now();
        const activeRoleNames = (assignments || [])
          .filter((item: any) => {
            if (item?.is_active === false) return false;
            const roleObj = Array.isArray(item.roles) ? item.roles[0] : item.roles;
            if (!roleObj?.name || roleObj.is_active === false) return false;
            const startsAt = item.assigned_at ? Date.parse(item.assigned_at) : Number.NaN;
            if (!Number.isNaN(startsAt) && startsAt > nowMs) return false;
            const expiresAt = item.expires_at ? Date.parse(item.expires_at) : Number.NaN;
            if (!Number.isNaN(expiresAt) && expiresAt <= nowMs) return false;
            return true;
          })
          .map((item: any) => {
            const roleObj = Array.isArray(item.roles) ? item.roles[0] : item.roles;
            return String(roleObj.name);
          })
          .sort((a: string, b: string) => (ROLE_DISPLAY_PRIORITY[b] ?? 0) - (ROLE_DISPLAY_PRIORITY[a] ?? 0));
        const assignedRole = activeRoleNames[0];
        const resolvedProfile = {
          ...data,
          email: data.email || '',
          phone: data.phone || '',
          gender: data.gender === 'male' || data.gender === 'female' || data.gender === 'other' ? data.gender : undefined,
          baptized_by: data.baptized_by_name_snapshot ?? undefined,
          baptized_by_profile_id: data.baptized_by_profile_id,
          primary_role: assignedRole || 'member',
          status: data.portal_access_status === 'active' ? 'active' : data.portal_access_status,
        } as Profile;
        setAuthError(null);
        setProfile(resolvedProfile);
        activeProfileRef.current = resolvedProfile;
        activeAuthUserIdRef.current = userId;
        void syncChurchSettingsFromDatabase();
        return;
      }

      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('auth_user_id', userId)
        .maybeSingle();
      if (error) throw error;
      const isBlocked =
        !data ||
        data.record_status === 'archived' ||
        data.membership_status === 'archived' ||
        data.status === 'suspended' ||
        data.status === 'archived' ||
        (data.portal_access_status && data.portal_access_status !== 'active');
      if (isBlocked) {
        await supabase.auth.signOut();
        setSession(null);
        setProfile(null);
        return;
      }
      setAuthError(null);
      setProfile(data);
    } catch (e: any) {
      console.warn('Profile fetch issue', e);
      setAuthError(e?.message || 'Unable to load your church profile from the database.');
      setProfile(null);
    } finally {
      if (inFlightAuthUserIdRef.current === userId) {
        inFlightAuthUserIdRef.current = null;
      }
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isSupabaseUnconfigured) {
      setLoading(false);
      return;
    }
    let active = true;
    const initializeAuth = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (!active) return;
        setSession(data?.session || null);
        if (data?.session) await fetchProfile(data.session.user.id);
        else setLoading(false);
      } catch (err) {
        console.warn('Authentication initialization failed', err);
        if (active) setLoading(false);
      }
    };

    void initializeAuth();

    const handleProfileSync = (e: any) => {
      if (e.detail) {
        setProfile(prev => {
          if (!prev) return e.detail;
          if (e.detail.id && e.detail.id !== prev.id) return prev;
          return { ...prev, ...e.detail };
        });
      }
    };
    window.addEventListener('profile-updated', handleProfileSync);

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event: string, currentSession: any) => {
      if (!active) return;
      setSession(currentSession);
      if (currentSession) {
        const nextUserId = typeof currentSession.user?.id === 'string' ? currentSession.user.id : null;
        if (!nextUserId) return;
        const alreadyLoadedSameUser =
          activeAuthUserIdRef.current === nextUserId &&
          (activeProfileRef.current?.auth_user_id === nextUserId ||
            Boolean(activeSetupStatusRef.current?.isBootstrapAdmin && !activeSetupStatusRef.current?.isCompleted));
        if (event === 'TOKEN_REFRESHED' && alreadyLoadedSameUser) {
          return;
        }
        if (event === 'INITIAL_SESSION' && (inFlightAuthUserIdRef.current === nextUserId || alreadyLoadedSameUser)) {
          return;
        }
        if (!alreadyLoadedSameUser) {
          setLoading(true);
        }
        setTimeout(() => {
          if (active) void fetchProfile(nextUserId);
        }, 0);
      } else {
        setProfile(null);
        setSetupStatus(null);
        activeProfileRef.current = null;
        activeSetupStatusRef.current = null;
        activeAuthUserIdRef.current = null;
        inFlightAuthUserIdRef.current = null;
        setLoading(false);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
      window.removeEventListener('profile-updated', handleProfileSync);
    };
  }, []);

  if (isSupabaseUnconfigured) {
    return <SupabaseConfigurationGate />;
  }

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50">
        <div className="w-16 h-16 bg-indigo-600 rounded-2xl flex items-center justify-center text-white font-extrabold text-2xl shadow-xl shadow-indigo-100 animate-pulse mb-4">
          FC
        </div>
        <p className="font-bold text-slate-400 uppercase tracking-widest text-xs">
          Loading FaithConnect...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans">
      <Routes>
        <Route path="/" element={<PublicChurchWebsite />} />
        <Route path="/about" element={<PublicChurchWebsite />} />
        <Route path="/leadership" element={<PublicChurchWebsite />} />
        <Route path="/locations" element={<PublicChurchWebsite />} />
        <Route path="/locations/:branchId" element={<PublicChurchWebsite />} />
        <Route path="/branches/:branchId" element={<PublicChurchWebsite />} />
        <Route path="/ministries" element={<PublicChurchWebsite />} />
        <Route path="/events" element={<PublicChurchWebsite />} />
        <Route path="/media" element={<PublicChurchWebsite />} />
        <Route path="/news" element={<PublicChurchWebsite />} />
        <Route path="/contact" element={<PublicChurchWebsite />} />
        <Route path="/give" element={<PublicChurchWebsite />} />
        
        {/* Initial Church Onboarding Wizard (ADR-0003) */}
        <Route
          path="/setup"
          element={
            requiresBootstrapOnboarding && setupStatus ? (
              <ChurchOnboardingWizard
                initialStatus={setupStatus}
                onSignOut={async () => {
                  await supabase.auth.signOut();
                  setSession(null);
                  setProfile(null);
                  setSetupStatus(null);
                  activeProfileRef.current = null;
                  activeSetupStatusRef.current = null;
                  activeAuthUserIdRef.current = null;
                  navigate('/auth', { replace: true });
                }}
                onEnterDashboard={async () => {
                  if (!session?.user?.id) {
                    navigate('/auth', { replace: true });
                    return;
                  }
                  setLoading(true);
                  setSetupStatus(null);
                  activeSetupStatusRef.current = null;
                  await fetchProfile(session.user.id);
                  await syncChurchSettingsFromDatabase();
                  navigate('/portal', { replace: true });
                }}
              />
            ) : session && profile ? (
              <Navigate to="/portal" replace />
            ) : (
              <Navigate to="/auth" replace />
            )
          }
        />

        {/* Auth Route Page */}
        <Route
          path="/auth"
          element={
            requiresBootstrapOnboarding ? (
              <Navigate to="/setup" replace />
            ) : (
              <AuthRoutePage
                profile={profile}
                session={session}
                authError={authError}
                onClearAuthError={() => setAuthError(null)}
              />
            )
          }
        />
        
        {/* Authenticated Member & Admin Portal */}
        <Route path="/portal/*" element={
          requiresBootstrapOnboarding ? (
            <Navigate to="/setup" replace />
          ) : session && (profile || !isSupabaseConfigured) ? (
            <div className="min-h-screen flex bg-slate-50">
              <Sidebar 
                role={profile?.primary_role || 'member'} 
                profile={profile}
                activeConsole={activeConsole}
                mobileOpen={mobileMenuOpen}
                onClose={() => setMobileMenuOpen(false)}
                desktopCollapsed={desktopSidebarCollapsed}
                onToggleDesktopCollapse={handleToggleDesktopSidebar}
              />
              <div className="flex-1 min-w-0 flex flex-col">
                <Navbar 
                  profile={profile} 
                  inPortal
                  activeConsole={activeConsole}
                  onSelectConsole={setSelectedConsole}
                  onToggleMobileMenu={() => setMobileMenuOpen(prev => !prev)}
                />
                <main className="flex-1 min-w-0 w-full px-3 py-4 sm:px-6 sm:py-5 lg:px-8 2xl:px-10 min-[1920px]:px-12">
                  <div className="max-w-7xl xl:max-w-[1440px] 2xl:max-w-[1680px] min-[1920px]:max-w-[1920px] min-[2400px]:max-w-[2160px] mx-auto w-full min-w-0">
                    <Routes>
                      <Route index element={<OverviewPage profile={profile} />} />
                      <Route path="directory" element={<DirectoryPage profile={profile} />} />
                      <Route path="ministries" element={<MinistriesPage profile={profile} />} />
                      <Route path="giving" element={<GivingPage profile={profile} />} />
                      <Route path="passbook" element={<MemberWelfarePassbookPortalPage profile={profile} />} />
                      <Route path="prayer" element={<PrayerPage profile={profile} />} />
                      <Route path="calendar" element={<CalendarPage profile={profile} />} />
                      <Route path="resources" element={<MemberResourcesPage />} />
                      <Route path="surveys" element={<MemberEventSurveysPage profile={profile} />} />
                      <Route path="streaming" element={<StreamingPage profile={profile} />} />
                      <Route path="profile" element={<ProfilePage profile={profile} />} />
                      <Route path="leader" element={<LeaderConsolePage profile={profile} />} />
                      <Route path="finance" element={<FinanceOfficerWorkspace profile={profile} />} />
                      <Route path="admin" element={<AdminDashboard profile={profile} />} />
                      <Route path="admin/streaming/:streamId" element={<StreamDetailsPage profile={profile} />} />
                      <Route path="*" element={<Navigate to="/portal" />} />
                    </Routes>
                  </div>
                </main>
              </div>
            </div>
          ) : <Navigate to="/auth" replace />
        } />

        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </div>
  );
};

const App = () => {
  const inRouter = useInRouterContext();
  return inRouter ? (
    <AppShell />
  ) : (
    <HashRouter>
      <AppShell />
    </HashRouter>
  );
};

export default App;
