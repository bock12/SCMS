import React, { useEffect, useState, useRef } from 'react';
import { useParams, useNavigate, Link, useSearchParams } from 'react-router-dom';
import { supabase } from './supabaseClient';
import { supabaseDataClient, supabaseIntegrationEnabled, supabaseAuthEnabled, resolveMemberDataClient, isSupabaseMockMode } from './supabaseIntegration';
import { normalizeChurchBranch } from './branchManagementService';
import {
  formatBranchAddress,
  getValidCoordinatePair,
  resolveEventLocation,
  validateOptionalCoordinatePair
} from './branchLocationService';
import { Profile, ChurchBranch, District, MemberTransfer, Stream, StreamAnalyticsSummary, StreamDestination, ChatMessage, Ministry, MinistryJoinRequest, FinancialRecord, ChurchEvent, EventRegistration, EventCategory, EventLevel, EventTargetAudience, GivingConfig, EventRecurrence, EventOccurrence, OccurrenceOverride, EventRecurrenceRuleConfig, MonthRecurrenceOverride, ChurchProfile, MembershipStatus, PortalAccountStatus } from './types';
import { EventWorkspaceModal } from './EventWorkspaceModal';
import { MemberTransfersAdminTab } from './MemberTransfersAdminTab';
import { registerEventMember, registerEventGuest, cancelEventRegistration } from './eventRegistrationService';
import { createChurchEvent, updateChurchEvent, cancelChurchEvent } from './eventManagementService';
import { getGivingConfig } from './givingConfig';
import { getMonthToDatePostedGivingTotal } from './financeDashboardMetricsService';
import { PaymentChannelsWorkspace } from './PaymentChannelsWorkspace';
import { getMyFinanceScopes, type FinanceOwnershipScope, type FinanceScopeOption } from './financeConfigurationService';
import { getRequisitions, saveRequisitions, getDepartmentFinancialStanding } from './requisitionService';
import { RolesAndPermissionsTab } from './RolesAndPermissionsTab';
import { ResourcesAdminTab } from './ResourcesAdminTab';
import { EventSurveysAdminTab } from './EventSurveysAdminTab';
import { BranchesAndDistrictsTab } from './BranchesAndDistrictsTab';
import { AttendanceAdminTab } from './AttendanceAdminTab';
import { CellsManagementSection } from './CellsManagementSection';
import { AuditLogsAdminTab } from './AuditLogsAdminTab';
import { ChurchWelfareWorkspace } from './ChurchWelfareWorkspace';
import { WebsiteCmsAdminTab } from './WebsiteCmsAdminTab';
import { ContactInquiriesAdminTab } from './ContactInquiriesAdminTab';
import { NotificationsAdminTab } from './NotificationsAdminTab';
import { syncChurchSettingsLogoToWebsiteCms } from './websiteCmsService';
import { saveChurchProfileToDatabase, syncChurchSettingsFromDatabase, uploadChurchBrandingLogo } from './initialSetupService';
import {
  buildStreamPrefillFromEvent,
  deleteChurchStream,
  DESTINATION_PROVIDER_META,
  formatStreamDuration,
  getStreamById,
  listLinkableEvents,
  listStreamChatMessages,
  listStreamDestinationsSummaryMap,
  listStreamOperationalSummaries,
  listStreams,
  parseBroadcastMediaUrl,
  saveChurchStream,
  setChurchStreamStatus,
  setStreamEngagementSettings,
  STREAMS_UPDATED_EVENT,
  subscribeToStreamChannel,
  subscribeToStreamsFeed,
  toLocalDateTimeInputValue
} from './liveBroadcastService';
import { LiveStreamChatPanel } from './LiveStreamChatPanel';
import { StreamDestinationsPanel } from './StreamDestinationsPanel';
import { StreamStageAndPrayerModerationPanel } from './StreamStageAndPrayerModerationPanel';
import { StreamReliabilityAndHistoryPanel } from './StreamReliabilityAndHistoryPanel';
import { getCustomRoles, getRoleAssignments } from './roleService';
import { hasEffectivePermission, hasAnyEffectivePermission, loadPermissionDirectoryScope, ADMIN_DASHBOARD_PERMISSION_KEYS, PERMISSION_LABELS, type PermissionDirectoryScope, type PermissionResolution } from './permissionResolutionService';
import { usePermissionResolution } from './usePermissionResolution';
import { resolveHeaderSubtle } from './headerSubtitleService';
import { useBranchName } from './useBranchName';
import { getRecurrenceBadge, getEventAccount, getAllEventAccounts, calculateNextRecurrenceDate, syncPastRecurringEventsAutomatically, detectScheduleConflicts, generateEventOccurrences, saveOccurrenceOverride, saveOccurrenceAttendance, resolveOccurrencePreemption, getEventTemporalStatus, resolveEventLevel, getEventLevelMeta } from './eventAccountService';
import { LocationMap } from './LocationMap';
import {
  getChurchProfile,
  saveChurchProfile,
  PRESET_CHURCH_LOGOS,
  PRESET_GPS_LOCATIONS,
  PRESET_COLOR_THEMES,
  getCurrentGpsLocation,
  getNetworkApproximateLocation,
  GpsAccessError,
  searchLocationByQuery,
  parseCoordinatesInput,
  MIN_GEOFENCE_RADIUS_METERS,
  MAX_GEOFENCE_RADIUS_METERS,
  DEFAULT_GEOFENCE_RADIUS_METERS,
  normalizeGeofenceRadius,
  optimizeChurchLogoFile,
  sanitizeChurchLogoUrl,
  type PlaceSearchResult
} from './churchProfileService';
import { getMembers, getMembersPage, hasPortalAccess, registerUnifiedMember, updateUnifiedMember, updateMembershipStatus, updatePortalAccountStatus, enablePortalAccess, resendPortalInvitation, type PortalInvitationInfo } from './memberService';
import { getProfileRoleData, assignProfileRole, deactivateProfileRoleAssignment, type SystemRole, type ProfileRoleAssignment } from './profileRoleAssignmentService';
import {
  getMinistriesList,
  getMinistryRoster,
  addMinistryMember,
  updateMinistryMember,
  removeMinistryMember,
  isMemberEligibleForRoster,
  isMemberCompatibleWithMinistryBranch
} from './ministryMemberService';
import {
  createMinistryDefinition,
  updateMinistryDefinition,
  archiveMinistryDefinition,
  setMinistryImageUrl
} from './ministryDefinitionService';
import {
  fetchAllJoinRequests,
  approveMinistryJoinRequest,
  declineMinistryJoinRequest,
  reopenMinistryJoinRequest,
  MINISTRY_JOIN_REQUESTS_UPDATED_EVENT
} from './ministryJoinRequestService';
import { 
  Users, Building2, Map as MapIcon, MapPin, Radio, Activity, Plus, Search, 
  Trash2, ShieldAlert, Check, X, MoreHorizontal, ArrowRightLeft,
  Clock, AlertCircle, ChevronDown, ChevronRight, ChevronLeft, Video, Calendar as CalendarIcon, Play, Key, RefreshCw, ArrowLeft, Settings, Square, Send, MessageSquare, Eye,
  DollarSign, Heart, Sparkles, ShieldCheck, Download, CheckCircle2, Layers, Church,
  UserPlus, UserMinus, UserCheck, Filter, Edit, Copy, FileText, ClipboardList, LayoutGrid, List, Phone, Mail, Shield, Upload,
  Printer, ExternalLink, Share2, CreditCard, Landmark, Smartphone, Sliders, Compass, Globe, Image as ImageIcon, Palette, Award, LocateFixed, Bell
} from 'lucide-react';

const PermissionRestrictedCard = ({ requiredPermission, profile, resolution }: { requiredPermission: string; profile: Profile | null; resolution: PermissionResolution | null }) => {
  const permLabel = PERMISSION_LABELS[requiredPermission] || requiredPermission;
  const userPerms = resolution?.permissions || [];

  return (
    <div className="bg-white rounded-3xl border border-rose-200 p-8 sm:p-12 shadow-md text-center max-w-2xl mx-auto my-8 space-y-6 animate-in fade-in">
      <div className="w-16 h-16 bg-rose-100 text-rose-600 rounded-3xl flex items-center justify-center mx-auto shadow-inner">
        <ShieldAlert size={32} />
      </div>
      <div className="space-y-2">
        <span className="px-3 py-1 bg-rose-100 text-rose-800 rounded-full text-xs font-black uppercase tracking-wider">
          Permission Restricted
        </span>
        <h3 className="text-2xl font-black text-slate-900 tracking-tight">System Role Permission Enforcement</h3>
        <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
          Your active role assignments do not grant the required permission for this branch or church scope.
        </p>
      </div>

      <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl text-left text-xs space-y-1.5 max-w-md mx-auto">
        <div className="font-extrabold text-indigo-700 uppercase tracking-wider text-[10px]">Required System Permission:</div>
        <div className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
          <Key size={14} className="text-indigo-600" />
          <span>{permLabel}</span>
        </div>
      </div>

      <div className="p-4 bg-amber-50/70 border border-amber-200 rounded-2xl text-left text-xs space-y-2 max-w-md mx-auto">
        <span className="font-extrabold text-amber-800 text-[10px] uppercase tracking-wider block">Granted System Permissions For Your Profile:</span>
        <div className="flex flex-wrap gap-1.5">
          {userPerms.map(pKey => (
            <span key={pKey} className="px-2 py-1 bg-white border border-amber-300 text-amber-900 rounded-lg font-bold text-[10px] flex items-center gap-1">
              <Check size={12} className="text-amber-600" />
              <span>{PERMISSION_LABELS[pKey] || pKey}</span>
            </span>
          ))}
          {userPerms.length === 0 && (
            <span className="text-slate-400 italic">No administrative permissions granted yet.</span>
          )}
        </div>
      </div>

      <p className="text-xs text-slate-400 italic max-w-md mx-auto">
        Contact Grace Cathedral's Lead Pastor or Church Administrator to appoint your profile to a custom leadership role definition in Governance.
      </p>
    </div>
  );
};

interface AdminDashboardProps {
  profile: Profile;
}

const AdminDashboard: React.FC<AdminDashboardProps> = ({ profile }) => {
  const { resolution, loading: permissionsLoading, error: permissionError } = usePermissionResolution(profile?.id, profile?.branch_id);
  const branchName = useBranchName(profile?.branch_id);
  const can = (permissionKey: string) => hasEffectivePermission(resolution, permissionKey);
  const [searchParams, setSearchParams] = useSearchParams();
  const currentTab = (searchParams.get('tab') as any) || 'overview';
  const [showMobileMoreMenu, setShowMobileMoreMenu] = useState(false);
  const [churchProfile, setChurchProfile] = useState(() => getChurchProfile());
  const [rolesRefreshTick, setRolesRefreshTick] = useState(0);
  const [rolesRefreshing, setRolesRefreshing] = useState(false);
  const [transfersRefreshTick, setTransfersRefreshTick] = useState(0);
  const [transfersRefreshing, setTransfersRefreshing] = useState(false);
  const [branchesRefreshTick, setBranchesRefreshTick] = useState(0);
  const [branchesRefreshing, setBranchesRefreshing] = useState(false);
  const [auditRefreshTick, setAuditRefreshTick] = useState(0);
  const [auditRefreshing, setAuditRefreshing] = useState(false);
  const [attendanceRefreshTick, setAttendanceRefreshTick] = useState(0);
  const [attendanceRefreshing, setAttendanceRefreshing] = useState(false);

  useEffect(() => {
    const handleUpdate = (e: any) => {
      if (e.detail) setChurchProfile(e.detail);
      else setChurchProfile(getChurchProfile());
    };
    window.addEventListener('church-profile-updated', handleUpdate);
    return () => window.removeEventListener('church-profile-updated', handleUpdate);
  }, []);

  if (permissionsLoading) {
    return <div className="flex items-center justify-center h-96 text-slate-500">Loading your role permissions…</div>;
  }

  const canOpenAdmin = hasAnyEffectivePermission(resolution, ADMIN_DASHBOARD_PERMISSION_KEYS);

  if (!profile || permissionError || !canOpenAdmin) {
    return (
      <div className="flex flex-col items-center justify-center h-96 text-center">
        <ShieldAlert size={64} className="text-red-500 mb-4" />
        <h2 className="text-2xl font-bold text-slate-800">Access Denied</h2>
        <p className="text-slate-500">{permissionError || 'Your active role assignments do not grant access to this administrative area.'}</p>
      </div>
    );
  }

  const setTab = (tab: string) => {
    setSearchParams({ tab });
    setShowMobileMoreMenu(false);
  };

  const allTabs: Array<{
    id: string;
    label: string;
    icon: any;
    shortLabel: string;
    permission?: string | null;
    permissions?: string[];
    superAdminOnly?: boolean;
  }> = [
    { id: 'overview', label: 'Church Overview', icon: Activity, shortLabel: 'Overview', permission: null },
    { id: 'events', label: 'Events & Calendar', icon: CalendarIcon, shortLabel: 'Events', permission: 'manage_events' },
    {
      id: 'attendance',
      label: 'Attendance Tracking',
      icon: UserCheck,
      shortLabel: 'Attendance',
      permissions: ['manage_attendance', 'view_attendance']
    },
    { id: 'resources', label: 'Church Resources', icon: FileText, shortLabel: 'Resources', permission: 'manage_resources' },
    { id: 'surveys', label: 'Post-Event Surveys', icon: ClipboardList, shortLabel: 'Surveys', permission: 'manage_surveys' },
    { id: 'users', label: 'Congregation Roster', icon: Users, shortLabel: 'Roster', permission: 'manage_members' },
    { id: 'transfers', label: 'Member Transfers', icon: ArrowRightLeft, shortLabel: 'Transfers', permission: 'manage_member_transfers' },
    { id: 'roles', label: 'Roles & Governance', icon: ShieldCheck, shortLabel: 'Roles', permission: 'manage_roles' },
    { id: 'ministries', label: 'Ministries & Teams', icon: Building2, shortLabel: 'Ministries', permission: 'manage_ministries' },
    {
      id: 'welfare',
      label: 'Church Welfare & Quotas',
      icon: Heart,
      shortLabel: 'Welfare',
      permissions: ['manage_welfare', 'manage_finances', 'view_finances']
    },
    { id: 'financials', label: 'Tithes & Giving', icon: DollarSign, shortLabel: 'Giving', permission: 'manage_finances' },
    { id: 'streaming', label: 'Live Broadcasts', icon: Video, shortLabel: 'Streams', permission: 'manage_streams' },
    { id: 'multitenant', label: 'Branches & Districts', icon: Layers, shortLabel: 'Branches', permission: 'manage_branches' },
    { id: 'inquiries', label: 'Contact Enquiries', icon: Mail, shortLabel: 'Enquiries', permissions: ['manage_members', 'manage_branches', 'view_members', 'view_private_prayer_requests'] },
    { id: 'notifications', label: 'Announcements', icon: Bell, shortLabel: 'Comms', permission: 'manage_notifications' },
    { id: 'audit', label: 'Governance Audit Logs', icon: ClipboardList, shortLabel: 'Audit', permission: 'view_audit_logs' },
    { id: 'cms', label: 'Website CMS', icon: Globe, shortLabel: 'CMS', permission: null, superAdminOnly: true },
    { id: 'settings', label: 'Church Settings', icon: Settings, shortLabel: 'Settings', permission: 'manage_branches' }
  ];

  const tabs = allTabs.filter(t =>
    (!t.superAdminOnly || Boolean(resolution?.isSuperAdmin)) &&
    (t.permissions ? t.permissions.some(p => can(p)) : !t.permission || can(t.permission))
  );

  // Phone (< sm) shows 4 primary tabs + More = 5 uncluttered slots; tablet (sm..<md) retains 6 primary tabs + More
  const phonePrimaryTabs = ['overview', 'events', 'users', 'financials'];
  const primaryMobileTabs = ['overview', 'events', 'users', 'financials', 'roles', 'ministries'];

  const activeTabInfo = allTabs.find(t => t.id === currentTab) || tabs[0] || allTabs[0];

  return (
    <div className="min-h-screen pb-24 md:pb-12 space-y-4 sm:space-y-6">
      {/* Unified Page Header (Navigation handled by main portal Sidebar) */}
      <div className={`relative bg-white p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs flex flex-col sm:flex-row justify-between gap-2.5 sm:gap-3 ${
        currentTab === 'roles' || currentTab === 'transfers' || currentTab === 'multitenant' || currentTab === 'audit' || currentTab === 'attendance'
          ? 'sm:items-start'
          : 'sm:items-center'
      }`}>
        <div className={`flex items-center gap-3 min-w-0 ${
          (currentTab === 'roles' && can('manage_roles')) ||
          (currentTab === 'transfers' && can('manage_member_transfers')) ||
          (currentTab === 'multitenant' && can('manage_branches')) ||
          (currentTab === 'audit' && can('view_audit_logs')) ||
          (currentTab === 'attendance' && (can('manage_attendance') || can('view_attendance')))
            ? 'pr-12 sm:pr-0'
            : ''
        }`}>
          <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center font-black shadow-md shadow-indigo-100 shrink-0">
            <Church size={20} />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight truncate">
              {activeTabInfo.label}
            </h1>
            <span className="text-xs text-slate-500 font-semibold block truncate">
              Pastoral & Admin • {resolveHeaderSubtle({
                churchSubtleTitle: churchProfile.name || 'FaithConnect Grace Cathedral',
                branchName,
                activeConsole: 'admin',
                inPortal: true,
                isAuthenticated: Boolean(profile?.id),
                isSuperAdmin: resolution ? Boolean(resolution.isSuperAdmin) : null,
                fallback: 'FaithConnect Grace Cathedral'
              })}
            </span>
          </div>
        </div>

        {((currentTab === 'roles' && can('manage_roles')) ||
          (currentTab === 'transfers' && can('manage_member_transfers')) ||
          (currentTab === 'multitenant' && can('manage_branches')) ||
          (currentTab === 'audit' && can('view_audit_logs')) ||
          (currentTab === 'attendance' && (can('manage_attendance') || can('view_attendance')))) && (
          <div className="flex items-center gap-2.5 shrink-0">
            {currentTab === 'roles' && can('manage_roles') && (
              <button
                type="button"
                onClick={() => setRolesRefreshTick(tick => tick + 1)}
                disabled={rolesRefreshing}
                aria-label="Refresh roles and permissions"
                title="Refresh roles and permissions"
                className="absolute top-3.5 right-3.5 sm:static w-10 h-10 sm:w-11 sm:h-11 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50 transition-colors"
              >
                <RefreshCw size={16} className={rolesRefreshing ? 'animate-spin text-indigo-600' : ''} />
              </button>
            )}
            {currentTab === 'transfers' && can('manage_member_transfers') && (
              <button
                type="button"
                onClick={() => setTransfersRefreshTick(tick => tick + 1)}
                disabled={transfersRefreshing}
                aria-label="Refresh member transfers"
                title="Refresh member transfers"
                className="absolute top-3.5 right-3.5 sm:static w-10 h-10 sm:w-11 sm:h-11 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50 transition-colors"
              >
                <RefreshCw size={16} className={transfersRefreshing ? 'animate-spin text-indigo-600' : ''} />
              </button>
            )}
            {currentTab === 'multitenant' && can('manage_branches') && (
              <button
                type="button"
                onClick={() => setBranchesRefreshTick(tick => tick + 1)}
                disabled={branchesRefreshing}
                aria-label="Refresh branches and districts"
                title="Refresh branches and districts"
                className="absolute top-3.5 right-3.5 sm:static w-10 h-10 sm:w-11 sm:h-11 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50 transition-colors"
              >
                <RefreshCw size={16} className={branchesRefreshing ? 'animate-spin text-indigo-600' : ''} />
              </button>
            )}
            {currentTab === 'audit' && can('view_audit_logs') && (
              <button
                type="button"
                onClick={() => setAuditRefreshTick(tick => tick + 1)}
                disabled={auditRefreshing}
                aria-label="Refresh governance audit logs"
                title="Refresh governance audit logs"
                className="absolute top-3.5 right-3.5 sm:static w-10 h-10 sm:w-11 sm:h-11 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50 transition-colors"
              >
                <RefreshCw size={16} className={auditRefreshing ? 'animate-spin text-indigo-600' : ''} />
              </button>
            )}
            {currentTab === 'attendance' && (can('manage_attendance') || can('view_attendance')) && (
              <button
                type="button"
                onClick={() => setAttendanceRefreshTick(tick => tick + 1)}
                disabled={attendanceRefreshing}
                aria-label="Refresh attendance sessions"
                title="Refresh attendance sessions"
                className="absolute top-3.5 right-3.5 sm:static w-10 h-10 sm:w-11 sm:h-11 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50 transition-colors"
              >
                <RefreshCw size={16} className={attendanceRefreshing ? 'animate-spin text-indigo-600' : ''} />
              </button>
            )}
          </div>
        )}
      </div>

      {/* MAIN CONTENT AREA */}
      <div className="min-w-0 space-y-6 w-full">

          {/* Active Tab Content Render with Permission Enforcement */}
          {currentTab === 'overview' && <OverviewTab onSwitchTab={setTab} />}
          {currentTab === 'events' && (
            can('manage_events') 
              ? <EventsAdminTab profile={profile} /> 
              : <PermissionRestrictedCard requiredPermission="manage_events" profile={profile} resolution={resolution} />
          )}
          {currentTab === 'attendance' && (
            can('manage_attendance') || can('view_attendance')
              ? <AttendanceAdminTab profile={profile} refreshTrigger={attendanceRefreshTick} onRefreshingChange={setAttendanceRefreshing} />
              : <PermissionRestrictedCard requiredPermission="manage_attendance" profile={profile} resolution={resolution} />
          )}
          {currentTab === 'resources' && (
            can('manage_resources')
              ? <ResourcesAdminTab profile={profile} />
              : <PermissionRestrictedCard requiredPermission="manage_surveys" profile={profile} resolution={resolution} />
          )}
          {currentTab === 'surveys' && (
            can('manage_surveys')
              ? <EventSurveysAdminTab profile={profile} />
              : <PermissionRestrictedCard requiredPermission="manage_events" profile={profile} resolution={resolution} />
          )}
          {currentTab === 'transfers' && (
            can('manage_member_transfers')
              ? <MemberTransfersAdminTab profile={profile} refreshTrigger={transfersRefreshTick} onRefreshingChange={setTransfersRefreshing} />
              : <PermissionRestrictedCard requiredPermission="manage_member_transfers" profile={profile} resolution={resolution} />
          )}
          {currentTab === 'users' && (
            can('manage_members') 
              ? <UsersTab
                  canManageRoles={can('manage_roles')}
                  isSuperAdmin={Boolean(resolution?.isSuperAdmin)}
                  actorProfileId={profile?.id || null}
                  actorBranchId={profile?.branch_id || null}
                /> 
              : <PermissionRestrictedCard requiredPermission="manage_members" profile={profile} resolution={resolution} />
          )}
          {currentTab === 'roles' && (
            can('manage_roles') 
              ? <RolesAndPermissionsTab profile={profile} refreshTrigger={rolesRefreshTick} onRefreshingChange={setRolesRefreshing} /> 
              : <PermissionRestrictedCard requiredPermission="manage_roles" profile={profile} resolution={resolution} />
          )}
          {currentTab === 'ministries' && (
            can('manage_ministries') 
              ? <MinistriesAdminTab profile={profile} /> 
              : <PermissionRestrictedCard requiredPermission="manage_ministries" profile={profile} resolution={resolution} />
          )}
          {currentTab === 'welfare' && (
            can('manage_welfare') || can('manage_finances') || can('view_finances')
              ? <ChurchWelfareWorkspace profile={profile} />
              : <PermissionRestrictedCard requiredPermission="manage_welfare" profile={profile} resolution={resolution} />
          )}
          {currentTab === 'financials' && (
            can('manage_finances') 
              ? <FinancialsAdminTab /> 
              : <PermissionRestrictedCard requiredPermission="manage_finances" profile={profile} resolution={resolution} />
          )}
          {currentTab === 'streaming' && (
            can('manage_streams') 
              ? <StreamingTab profile={profile} /> 
              : <PermissionRestrictedCard requiredPermission="manage_streams" profile={profile} resolution={resolution} />
          )}
          {currentTab === 'multitenant' && (
            can('manage_branches')
              ? <BranchesAndDistrictsTab profile={profile} refreshTrigger={branchesRefreshTick} onRefreshingChange={setBranchesRefreshing} />
              : <PermissionRestrictedCard requiredPermission="manage_branches" profile={profile} resolution={resolution} />
          )}
          {currentTab === 'inquiries' && (
            can('manage_members') || can('manage_branches') || can('view_members') || can('view_private_prayer_requests') || Boolean(resolution?.isSuperAdmin)
              ? (
                <ContactInquiriesAdminTab
                  profile={profile}
                  canUpdate={Boolean(resolution?.isSuperAdmin || can('manage_members') || can('manage_branches') || can('view_private_prayer_requests'))}
                  canDelete={Boolean(resolution?.isSuperAdmin)}
                  canViewConfidentialPastoral={Boolean(resolution?.isSuperAdmin || can('view_private_prayer_requests'))}
                />
              )
              : <PermissionRestrictedCard requiredPermission="manage_members" profile={profile} resolution={resolution} />
          )}
          {currentTab === 'notifications' && (
            can('manage_notifications')
              ? <NotificationsAdminTab profile={profile} />
              : <PermissionRestrictedCard requiredPermission="manage_notifications" profile={profile} resolution={resolution} />
          )}
          {currentTab === 'audit' && (
            can('view_audit_logs')
              ? <AuditLogsAdminTab refreshTrigger={auditRefreshTick} onRefreshingChange={setAuditRefreshing} />
              : <PermissionRestrictedCard requiredPermission="view_audit_logs" profile={profile} resolution={resolution} />
          )}
          {currentTab === 'cms' && (
            <WebsiteCmsAdminTab
              profile={profile}
              isSuperAdmin={Boolean(resolution?.isSuperAdmin)}
              onOpenMinistries={() => setTab('ministries')}
              onOpenLocations={() => setTab('multitenant')}
              onOpenEvents={() => setTab('events')}
              onOpenStreaming={() => setTab('streaming')}
              onOpenInquiries={() => setTab('inquiries')}
            />
          )}
          {currentTab === 'settings' && (
            can('manage_branches') ? <ChurchSettingsTab /> : <PermissionRestrictedCard requiredPermission="manage_branches" profile={profile} resolution={resolution} />
          )}
      </div>

      {/* MOBILE BOTTOM NAVIGATION BAR (Fixed at bottom on < md screens) */}
      <nav
        aria-label="Mobile admin navigation"
        className="block md:hidden fixed bottom-0 inset-x-0 z-20 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-2xl px-1.5 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]"
      >
        <div className="flex items-stretch justify-between gap-0.5 sm:gap-1 max-w-xl mx-auto">
          {tabs.filter(t => primaryMobileTabs.includes(t.id)).map(t => {
            const Icon = t.icon;
            const isActive = currentTab === t.id;
            const isPhoneHidden = !phonePrimaryTabs.includes(t.id);
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`${
                  isPhoneHidden ? 'hidden sm:flex' : 'flex'
                } flex-1 min-w-0 flex-col items-center justify-center min-h-[48px] py-1.5 px-0.5 sm:px-1.5 rounded-xl transition-colors cursor-pointer ${
                  isActive ? 'bg-indigo-50 text-indigo-700 font-black' : 'text-slate-500 hover:text-slate-700 hover:bg-slate-50 font-semibold'
                }`}
              >
                <Icon size={18} className="shrink-0" />
                <span className="text-[10px] leading-tight mt-1 truncate w-full text-center">{t.shortLabel}</span>
              </button>
            );
          })}

          {/* "More Menu" Toggle Button */}
          <button
            type="button"
            onClick={() => setShowMobileMoreMenu(!showMobileMoreMenu)}
            aria-expanded={showMobileMoreMenu}
            aria-label="More administration sections"
            className={`flex flex-1 min-w-0 flex-col items-center justify-center min-h-[48px] py-1.5 px-0.5 sm:px-1.5 rounded-xl transition-colors cursor-pointer ${
              showMobileMoreMenu || !primaryMobileTabs.includes(currentTab)
                ? 'bg-indigo-50 text-indigo-700 font-black'
                : !phonePrimaryTabs.includes(currentTab)
                ? 'max-sm:bg-indigo-50 max-sm:text-indigo-700 max-sm:font-black text-slate-500 hover:text-slate-700 hover:bg-slate-50 font-semibold'
                : 'text-slate-500 hover:text-slate-700 hover:bg-slate-50 font-semibold'
            }`}
          >
            <Sliders size={18} className="shrink-0" />
            <span className="text-[10px] leading-tight mt-1 truncate w-full text-center">More</span>
          </button>
        </div>
      </nav>

      {/* MOBILE "MORE TABS" SLIDE-UP DRAWER SHEET */}
      {showMobileMoreMenu && (
        <div
          className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-xs flex items-end justify-center p-0 md:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowMobileMoreMenu(false);
          }}
        >
          <div className="bg-white rounded-t-3xl border-t border-slate-200 w-full max-w-lg p-4 sm:p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl space-y-4 animate-in slide-in-from-bottom duration-300">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold shrink-0">
                  <Church size={18} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-black text-slate-900 truncate">Additional Administration Modules</h3>
                  <p className="text-[11px] text-slate-500 truncate">Tap any section to navigate immediately</p>
                </div>
              </div>
              <button 
                type="button"
                aria-label="Close more menu"
                onClick={() => setShowMobileMoreMenu(false)}
                className="min-w-[40px] min-h-[40px] p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 cursor-pointer flex items-center justify-center shrink-0"
              >
                <X size={20} />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 max-h-[60vh] overflow-y-auto pr-1">
              {tabs.filter(t => !phonePrimaryTabs.includes(t.id)).map(t => {
                const Icon = t.icon;
                const isActive = currentTab === t.id;
                const hiddenOnTablet = primaryMobileTabs.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`${hiddenOnTablet ? 'sm:hidden ' : ''}min-h-[46px] p-3 rounded-2xl border text-left flex items-center gap-3 transition-all cursor-pointer ${
                      isActive 
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm font-black' 
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 font-bold'
                    }`}
                  >
                    <Icon size={18} className={`shrink-0 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                    <div className="min-w-0 flex-1">
                      <span className="text-xs block truncate">{t.label}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// --- Sub Components ---

const StatsCard = ({ title, value, icon: Icon, color, subtitle, compact = false }: any) => (
  <div
    className={`bg-white border border-slate-200 shadow-sm hover:shadow-md transition-shadow h-full min-w-0 ${
      compact
        ? 'p-3.5 sm:p-4 lg:p-6 rounded-2xl lg:rounded-3xl flex flex-row sm:flex-col items-center sm:items-stretch justify-between gap-3 sm:gap-0'
        : 'p-3.5 sm:p-5 lg:p-6 rounded-2xl sm:rounded-3xl flex flex-col justify-between'
    }`}
  >
    <div
      className={`flex items-center justify-between ${
        compact ? 'sm:mb-3 lg:mb-4 gap-3 sm:gap-0 min-w-0 flex-1 sm:flex-initial' : 'mb-2.5 sm:mb-4'
      }`}
    >
      <div
        className={`flex items-center justify-center ${color} text-white shadow-sm shrink-0 ${
          compact
            ? 'w-9 h-9 sm:w-10 sm:h-10 lg:w-12 lg:h-12 rounded-xl lg:rounded-2xl'
            : 'w-9 h-9 sm:w-11 sm:h-11 lg:w-12 lg:h-12 rounded-xl sm:rounded-2xl'
        }`}
      >
        <Icon className={compact ? 'w-4 h-4 sm:w-5 sm:h-5 lg:w-6 lg:h-6' : 'w-4 h-4 sm:w-5 sm:h-5 lg:w-6 lg:h-6'} />
      </div>
      {compact && (
        <div className="min-w-0 flex-1 sm:hidden">
          <div className="font-bold text-slate-800 text-xs leading-snug truncate">{title}</div>
          {subtitle && (
            <p className="text-[11px] text-slate-400 leading-tight truncate mt-0.5">{subtitle}</p>
          )}
        </div>
      )}
      <span className="hidden sm:inline font-black text-slate-400 uppercase tracking-wider text-[10px]">
        Metrics
      </span>
    </div>
    <div className={compact ? 'shrink-0 sm:shrink text-right sm:text-left' : 'min-w-0'}>
      <div
        className={`font-black text-slate-900 tracking-tight tabular-nums leading-none break-words ${
          compact ? 'text-xl sm:text-2xl lg:text-3xl' : 'text-xl sm:text-2xl lg:text-3xl'
        }`}
      >
        {value}
      </div>
      <div
        className={`font-bold text-slate-700 leading-snug ${
          compact ? 'hidden sm:block text-xs lg:text-sm mt-1.5' : 'text-xs sm:text-sm mt-1.5'
        }`}
      >
        {title}
      </div>
      {subtitle && (
        <p
          className={`text-slate-400 mt-0.5 leading-tight ${
            compact ? 'hidden sm:block text-[11px] lg:text-xs' : 'text-[11px] sm:text-xs line-clamp-2 sm:line-clamp-none'
          }`}
        >
          {subtitle}
        </p>
      )}
    </div>
  </div>
);

const OverviewTab = ({ onSwitchTab }: { onSwitchTab: (tab: string) => void }) => {
  const [stats, setStats] = useState<{ members: number; ministries: number; streams: number; donations: number | null; resources: number; publishedSurveys: number; surveyResponses: number }>({ members: 0, ministries: 6, streams: 0, donations: null, resources: 0, publishedSurveys: 0, surveyResponses: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchStats = async () => {
      const [membersPage, streams, giving, resources, surveys, surveyResponses] = await Promise.all([
        getMembersPage({ membership_status: 'active', limit: 1, offset: 0 }).catch(() => ({ totalCount: 0 })),
        supabase.from('streams').select('*', { count: 'exact', head: true }),
        getMonthToDatePostedGivingTotal(),
        supabase.from('church_resources').select('*', { count: 'exact', head: true }).eq('status', 'published'),
        supabase.from('event_surveys').select('*', { count: 'exact', head: true }).in('status', ['active', 'published']),
        supabase.from('event_survey_responses').select('*', { count: 'exact', head: true })
      ]);
      
      setStats({
        members: membersPage.totalCount ?? 0,
        ministries: 6,
        streams: streams.count || 4,
        donations: giving.error ? null : giving.data,
        resources: resources.count ?? 0,
        publishedSurveys: surveys.count ?? 0,
        surveyResponses: surveyResponses.count ?? 0
      });
      setLoading(false);
    };
    fetchStats();
  }, []);

  if (loading) return <div className="p-10 text-center text-slate-400">Loading church metrics...</div>;

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-5">
        <StatsCard title="Active Congregants" value={stats.members} subtitle="Registered church members" icon={Users} color="bg-indigo-600" />
        <StatsCard title="Active Ministries" value={stats.ministries} subtitle="Worship, Youth, Media, Ushers" icon={Building2} color="bg-emerald-600" />
        <StatsCard title="Month-To-Date Giving" value={stats.donations === null ? '—' : stats.donations.toLocaleString()} subtitle={stats.donations === null ? 'Finance scope unavailable' : 'Posted income only'} icon={DollarSign} color="bg-amber-600" />
        <StatsCard title="Sanctuary Broadcasts" value={stats.streams} subtitle="Live and scheduled services" icon={Video} color="bg-rose-600" />
      </div>

      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">Resources & Event Feedback</h3>
          <p className="text-xs text-slate-500 mt-1">Live totals from the local development database</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-4 lg:gap-5">
          <button type="button" onClick={() => onSwitchTab('resources')} className="text-left h-full w-full min-w-0 cursor-pointer">
            <StatsCard compact title="Published Resources" value={stats.resources} subtitle="Available in the member portal" icon={FileText} color="bg-cyan-600" />
          </button>
          <button type="button" onClick={() => onSwitchTab('surveys')} className="text-left h-full w-full min-w-0 cursor-pointer">
            <StatsCard compact title="Published Surveys" value={stats.publishedSurveys} subtitle="Available for member feedback" icon={ClipboardList} color="bg-violet-600" />
          </button>
          <button type="button" onClick={() => onSwitchTab('surveys')} className="text-left h-full w-full min-w-0 cursor-pointer">
            <StatsCard compact title="Survey Responses" value={stats.surveyResponses} subtitle="Submissions received" icon={MessageSquare} color="bg-rose-600" />
          </button>
        </div>
      </section>

      {/* Quick Administration Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
        <div className="lg:col-span-2 bg-white rounded-2xl sm:rounded-3xl border border-slate-200 p-4 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="min-w-0">
              <h3 className="font-bold text-slate-900 text-base sm:text-lg">Weekly Ministry Snapshot</h3>
              <p className="text-xs text-slate-500">Key benchmarks for Grace Cathedral this week</p>
            </div>
            <button 
              type="button"
              onClick={() => onSwitchTab('financials')}
              className="self-start sm:self-center text-xs font-bold text-indigo-600 hover:text-indigo-800 whitespace-nowrap py-1 cursor-pointer"
            >
              View Giving Ledger &rarr;
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-4">
            <div className="p-3.5 sm:p-4 bg-slate-50 rounded-2xl border border-slate-100 min-w-0">
              <span className="text-[11px] sm:text-xs font-bold text-slate-400 uppercase block">Average Attendance</span>
              <div className="text-xl sm:text-2xl font-black text-slate-900 mt-1 tabular-nums">285 Worshippers</div>
              <p className="text-xs text-emerald-600 font-semibold mt-1">&uarr; +12% from last Sunday</p>
            </div>
            <div className="p-3.5 sm:p-4 bg-slate-50 rounded-2xl border border-slate-100 min-w-0">
              <span className="text-[11px] sm:text-xs font-bold text-slate-400 uppercase block">Online Stream Reach</span>
              <div className="text-xl sm:text-2xl font-black text-slate-900 mt-1 tabular-nums">1,450 Views</div>
              <p className="text-xs text-indigo-600 font-semibold mt-1">YouTube & Sanctuary Stream</p>
            </div>
            <div className="p-3.5 sm:p-4 bg-slate-50 rounded-2xl border border-slate-100 min-w-0">
              <span className="text-[11px] sm:text-xs font-bold text-slate-400 uppercase block">Prayer Requests Received</span>
              <div className="text-xl sm:text-2xl font-black text-slate-900 mt-1 tabular-nums">18 Petitions</div>
              <p className="text-xs text-slate-500 font-semibold mt-1">Handled by Intercessory Team</p>
            </div>
            <div className="p-3.5 sm:p-4 bg-slate-50 rounded-2xl border border-slate-100 min-w-0">
              <span className="text-[11px] sm:text-xs font-bold text-slate-400 uppercase block">Volunteer Workers</span>
              <div className="text-xl sm:text-2xl font-black text-slate-900 mt-1 tabular-nums">68 Servants</div>
              <p className="text-xs text-emerald-600 font-semibold mt-1">Active across 6 departments</p>
            </div>
          </div>
        </div>

        {/* Quick Launch Panel */}
        <div className="bg-gradient-to-br from-indigo-700 to-indigo-900 rounded-2xl sm:rounded-3xl p-4 sm:p-6 text-white shadow-lg flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-white/20 rounded-full text-xs font-bold uppercase tracking-wider mb-3 sm:mb-4">
              <Sparkles size={14} /> Quick Pastoral Tools
            </div>
            <h3 className="text-lg sm:text-xl font-black mb-2">Pastoral Management</h3>
            <p className="text-indigo-200 text-xs leading-relaxed mb-5 sm:mb-6">
              Manage your local congregation with ease. Elevate team roles, record Sunday offerings, schedule livestream broadcasts, or prepare for multi-tenant branch expansion.
            </p>
          </div>

          <div className="space-y-2">
            <button 
              type="button"
              onClick={() => onSwitchTab('financials')}
              className="w-full min-h-[44px] sm:min-h-[40px] py-2.5 bg-white text-indigo-950 font-bold text-xs rounded-xl hover:bg-indigo-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <DollarSign size={16} /> Record Tithes & Offerings
            </button>
            <button 
              type="button"
              onClick={() => onSwitchTab('streaming')}
              className="w-full min-h-[44px] sm:min-h-[40px] py-2.5 bg-indigo-800 text-white font-bold text-xs rounded-xl hover:bg-indigo-600 transition-colors flex items-center justify-center gap-2 cursor-pointer border border-indigo-500/50"
            >
              <Video size={16} /> Schedule Live Broadcast
            </button>
          </div>
        </div>
      </div>

      {/* Upcoming Birthdays (Next 30 Days) Widget */}
      <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 p-4 sm:p-6 shadow-sm space-y-3.5 sm:space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 bg-rose-100 text-rose-600 rounded-2xl flex items-center justify-center font-black text-lg shrink-0">
              🎂
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-slate-900 text-sm sm:text-base truncate">Upcoming Birthdays (Next 30 Days)</h3>
              <p className="text-xs text-slate-500">Grace Cathedral congregants celebrating milestone birthdays soon</p>
            </div>
          </div>
          <span className="text-xs font-extrabold px-3 py-1 bg-rose-50 text-rose-700 rounded-full border border-rose-100 self-start sm:self-auto whitespace-nowrap shrink-0">
            3 Birthdays Coming Up
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
          {[
            { name: "Grace Campbell", role: "Active Member", date: "Nov 5", daysLeft: 7, email: "member@faithconnect.church", avatar: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=100&q=80" },
            { name: "Hannah Adams", role: "Worship Leader", date: "Nov 14", daysLeft: 16, email: "worship@faithconnect.church", avatar: "https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=100&q=80" },
            { name: "Min. Samuel Okonkwo", role: "Youth Leader", date: "Nov 22", daysLeft: 24, email: "youth@faithconnect.church", avatar: "https://picsum.photos/seed/samuel/100/100" }
          ].map((bday, idx) => (
            <div key={idx} className="p-3 sm:p-4 bg-slate-50 hover:bg-rose-50/50 rounded-2xl border border-slate-100 hover:border-rose-200 transition-all flex items-center justify-between gap-2.5 min-w-0">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full overflow-hidden border-2 border-rose-200 flex-shrink-0">
                  <img src={bday.avatar} alt="" className="w-full h-full object-cover" />
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="font-bold text-slate-900 text-xs truncate">{bday.name}</h4>
                  <p className="text-[10px] text-indigo-600 font-semibold truncate">{bday.role}</p>
                  <a href={`mailto:${bday.email}`} className="text-[10px] text-slate-400 hover:underline block truncate">Send Blessing</a>
                </div>
              </div>
              <div className="text-right shrink-0">
                <span className="font-black text-rose-600 text-sm block tabular-nums">{bday.date}</span>
                <span className="text-[10px] font-bold px-2 py-0.5 bg-rose-100 text-rose-800 rounded-full whitespace-nowrap">
                  in {bday.daysLeft} days
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Upcoming Baptism Anniversaries (This Month) Widget */}
      <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 p-4 sm:p-6 shadow-sm space-y-3.5 sm:space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 bg-amber-100 text-amber-700 rounded-2xl flex items-center justify-center font-black text-lg shrink-0">
              🌊
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-slate-900 text-sm sm:text-base truncate">Upcoming Baptism Anniversaries (This Month)</h3>
              <p className="text-xs text-slate-500">Grace Cathedral congregants celebrating water baptism milestones stored in user profiles</p>
            </div>
          </div>
          <span className="text-xs font-extrabold px-3 py-1 bg-amber-50 text-amber-800 rounded-full border border-amber-200 self-start sm:self-auto whitespace-nowrap shrink-0">
            4 Anniversaries This Month
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[
            { name: "Grace Campbell", role: "Active Member", bDate: "Oct 17, 2022", years: 4, officiant: "Rev. Sarah Johnson", email: "member@faithconnect.church", avatar: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=100&q=80" },
            { name: "Min. Samuel Okonkwo", role: "Youth Leader", bDate: "Oct 28, 2021", years: 5, officiant: "Bishop Marcus Vance", email: "youth@faithconnect.church", avatar: "https://picsum.photos/seed/samuel/100/100" },
            { name: "Elijah Wright", role: "Worship Worker", bDate: "Oct 10, 2020", years: 6, officiant: "Rev. Sarah Johnson", email: "ewright@gmail.com", avatar: "https://picsum.photos/seed/elijah/100/100" },
            { name: "Rebecca Foster", role: "Communion Servant", bDate: "Oct 22, 2023", years: 3, officiant: "Pastor David Miller", email: "rfoster@gmail.com", avatar: "https://picsum.photos/seed/rebecca/200/200" }
          ].map((ann, idx) => (
            <div key={idx} className="p-3 sm:p-4 bg-slate-50 hover:bg-amber-50/50 rounded-2xl border border-slate-100 hover:border-amber-200 transition-all flex flex-col justify-between space-y-3 min-w-0">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full overflow-hidden border-2 border-amber-300 flex-shrink-0">
                  <img src={ann.avatar} alt="" className="w-full h-full object-cover" />
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="font-bold text-slate-900 text-xs truncate">{ann.name}</h4>
                  <p className="text-[10px] text-indigo-600 font-semibold truncate">{ann.role}</p>
                  <p className="text-[10px] text-slate-400 truncate">By {ann.officiant}</p>
                </div>
              </div>
              <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Baptized</span>
                  <span className="text-xs font-black text-amber-900 tabular-nums">{ann.bDate}</span>
                </div>
                <span className="px-2 py-1 bg-amber-100 text-amber-800 rounded-lg text-[10px] font-extrabold whitespace-nowrap shrink-0 tabular-nums">
                  {ann.years} Years in Christ
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// --- Congregation Users Tab ---

const UsersTab = ({
  canManageRoles,
  isSuperAdmin = false,
  actorProfileId = null,
  actorBranchId = null
}: {
  canManageRoles: boolean;
  isSuperAdmin?: boolean;
  actorProfileId?: string | null;
  actorBranchId?: string | null;
}) => {
  const [users, setUsers] = useState<Profile[]>([]);
  const [branches, setBranches] = useState<ChurchBranch[]>([]);
  const [districts, setDistricts] = useState<District[]>([]);
  const [memberScope, setMemberScope] = useState<PermissionDirectoryScope>(() => ({
    hasChurchScope: isSuperAdmin,
    districtIds: [],
    branchIds: []
  }));
  const [systemRoles, setSystemRoles] = useState<SystemRole[]>([]);
  const [roleAssignments, setRoleAssignments] = useState<ProfileRoleAssignment[]>([]);
  const [roleSelections, setRoleSelections] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [selectedRole, setSelectedRole] = useState('all');
  const [selectedDistrictId, setSelectedDistrictId] = useState('all');
  const [selectedBranchId, setSelectedBranchId] = useState('all');
  const [statusFilter, setStatusFilter] = useState<MembershipStatus | 'all'>('active');
  const [baptismFilter, setBaptismFilter] = useState<'all' | 'baptized' | 'unbaptized'>('all');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [userTabSubView, setUserTabSubView] = useState<'roster' | 'assign_roles'>('roster');
  const [roleSuccessToast, setRoleSuccessToast] = useState<string | null>(null);
  const pageSize = 25;
  const [page, setPage] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [visibleTotal, setVisibleTotal] = useState(0);
  const [portalEnabledTotal, setPortalEnabledTotal] = useState(0);
  const [baptizedTotal, setBaptizedTotal] = useState(0);

  // Modal States
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingUser, setEditingUser] = useState<Profile | null>(null);
  const [viewingUser, setViewingUser] = useState<Profile | null>(null);
  const [portalInviteModal, setPortalInviteModal] = useState<{ name: string; invite: PortalInvitationInfo } | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [lifecycleTarget, setLifecycleTarget] = useState<Profile | null>(null);
  const [lifecycleNextStatus, setLifecycleNextStatus] = useState<MembershipStatus>('archived');
  const [lifecycleReason, setLifecycleReason] = useState('');
  const [lifecycleEffectiveDate, setLifecycleEffectiveDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [lifecycleError, setLifecycleError] = useState<string | null>(null);
  const [lifecycleSaving, setLifecycleSaving] = useState(false);

  // Form Fields State
  const [formFirstName, setFormFirstName] = useState('');
  const [formLastName, setFormLastName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formGender, setFormGender] = useState<'male' | 'female' | 'other'>('female');
  const [formBranchId, setFormBranchId] = useState('');
  const [formMembershipDate, setFormMembershipDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [formMembershipStatus, setFormMembershipStatus] = useState<MembershipStatus>('active');
  const [formMembershipReason, setFormMembershipReason] = useState('');
  const [formMembershipEffectiveDate, setFormMembershipEffectiveDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [formStatus, setFormStatus] = useState<PortalAccountStatus>('active');
  const [formAvatar, setFormAvatar] = useState('');
  const [formIsBaptized, setFormIsBaptized] = useState(false);
  const [formBaptismDate, setFormBaptismDate] = useState('');
  const [formBaptizedBy, setFormBaptizedBy] = useState('');
  const [formDob, setFormDob] = useState('');
  const [formMaritalStatus, setFormMaritalStatus] = useState<'Single' | 'Married' | 'Widowed' | 'Divorced'>('Single');
  const [formMarriageDate, setFormMarriageDate] = useState('');
  const [formCreateCredentials, setFormCreateCredentials] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const presetAvatars = [
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80',
    'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=200&q=80',
    'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=200&q=80',
    'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=200&q=80',
    'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=200&q=80',
    'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=200&q=80'
  ];

  const hasChurchMemberScope = isSuperAdmin || memberScope.hasChurchScope;
  const hasDistrictMemberScope = !hasChurchMemberScope && memberScope.districtIds.length > 0;
  const authorizedDistricts = hasChurchMemberScope
    ? districts
    : districts.filter(district => memberScope.districtIds.includes(district.id));
  const authorizedBranches = hasChurchMemberScope
    ? branches
    : hasDistrictMemberScope
      ? branches.filter(branch =>
          (branch.district_id !== null && memberScope.districtIds.includes(branch.district_id)) ||
          memberScope.branchIds.includes(branch.id)
        )
      : memberScope.branchIds.length > 0
        ? branches.filter(branch => memberScope.branchIds.includes(branch.id))
        : actorBranchId
          ? branches.filter(branch => branch.id === actorBranchId)
          : [];
  const activeBranches = authorizedBranches.filter(branch => (branch.status || 'active') === 'active');
  const hasStandaloneBranches = hasChurchMemberScope && branches.some(branch => !branch.district_id);
  const singleAssignedDistrictId =
    hasDistrictMemberScope && memberScope.districtIds.length === 1 && memberScope.branchIds.length === 0
      ? memberScope.districtIds[0]
      : null;
  const effectiveDistrictFilter = hasChurchMemberScope
    ? selectedDistrictId
    : singleAssignedDistrictId || selectedDistrictId;
  const branchesForSelectedDistrict = effectiveDistrictFilter === 'standalone'
    ? authorizedBranches.filter(branch => !branch.district_id)
    : effectiveDistrictFilter !== 'all'
      ? authorizedBranches.filter(branch => branch.district_id === effectiveDistrictFilter)
      : authorizedBranches;
  const lockedBranchId = !hasChurchMemberScope && !hasDistrictMemberScope
    ? (memberScope.branchIds.length === 1
        ? memberScope.branchIds[0]
        : (memberScope.branchIds.length === 0 ? actorBranchId : null))
    : null;
  const canSelectMultipleBranches = hasChurchMemberScope || authorizedBranches.length > 1;
  const branchLockedByScope = !hasChurchMemberScope && (Boolean(lockedBranchId) || activeBranches.length === 1);
  const actorBranchLabel = lockedBranchId
    ? (branches.find(branch => branch.id === lockedBranchId)?.name || 'Assigned Branch')
    : null;
  const singleDistrictLabel = singleAssignedDistrictId
    ? (districts.find(district => district.id === singleAssignedDistrictId)?.name || 'Assigned District')
    : null;

  const handleDistrictChange = (nextDistrictId: string) => {
    setSelectedDistrictId(nextDistrictId);
    if (selectedBranchId === 'all') return;
    const chosen = authorizedBranches.find(branch => branch.id === selectedBranchId);
    const matchesDistrict =
      nextDistrictId === 'all' ||
      (nextDistrictId === 'standalone' ? Boolean(chosen && !chosen.district_id) : chosen?.district_id === nextDistrictId);
    if (!matchesDistrict) {
      setSelectedBranchId('all');
    }
  };

  const loadMetadata = async () => {
    try {
      const branchClient: any = supabaseIntegrationEnabled && supabaseAuthEnabled && supabaseDataClient
        ? supabaseDataClient
        : supabase;
      const [branchesRes, districtsRes, resolvedScope] = await Promise.all([
        branchClient.from('church_branches').select('*').order('name', { ascending: true }),
        branchClient.from('districts').select('*').order('name', { ascending: true }),
        actorProfileId
          ? loadPermissionDirectoryScope(actorProfileId, ['manage_members'], isSuperAdmin).catch(() => ({
              hasChurchScope: isSuperAdmin,
              districtIds: [],
              branchIds: actorBranchId ? [actorBranchId] : []
            }))
          : Promise.resolve({
              hasChurchScope: isSuperAdmin,
              districtIds: [],
              branchIds: actorBranchId ? [actorBranchId] : []
            })
      ]);
      if (branchesRes.data) {
        setBranches(branchesRes.data as ChurchBranch[]);
      }
      if (districtsRes.data) {
        setDistricts(districtsRes.data as District[]);
      }
      setMemberScope(resolvedScope);
    } catch (error) {
      console.error('Unable to load church branches and districts:', error);
    }

    if (canManageRoles) {
      try {
        const roleData = await getProfileRoleData();
        setSystemRoles(roleData.roles);
        setRoleAssignments(roleData.assignments);
      } catch (error) {
        console.error('Unable to load system role assignments:', error);
        setSystemRoles([]);
        setRoleAssignments([]);
      }
    } else {
      setSystemRoles([]);
      setRoleAssignments([]);
    }
  };

  const fetchUsers = async (targetPage = page) => {
    setLoading(true);
    setLoadError(null);
    try {
      const districtFilter = hasChurchMemberScope
        ? (selectedDistrictId !== 'all' && selectedDistrictId !== 'standalone' ? selectedDistrictId : null)
        : hasDistrictMemberScope
          ? (singleAssignedDistrictId || (selectedDistrictId !== 'all' ? selectedDistrictId : null))
          : null;
      const branchFilter = canSelectMultipleBranches
        ? (selectedBranchId !== 'all' ? selectedBranchId : null)
        : (lockedBranchId || null);
      const result = await getMembersPage({
        search: search.trim() || undefined,
        membership_status: statusFilter,
        baptism_filter: baptismFilter,
        role_id: selectedRole !== 'all' ? selectedRole : null,
        district_id: districtFilter,
        standalone_only: hasChurchMemberScope && selectedDistrictId === 'standalone',
        branch_id: branchFilter,
        show_archived: statusFilter === 'archived',
        limit: pageSize,
        offset: targetPage * pageSize
      });
      setUsers(result.items);
      setTotalCount(result.totalCount);
      setVisibleTotal(result.visibleTotal);
      setPortalEnabledTotal(result.portalEnabledTotal);
      setBaptizedTotal(result.baptizedTotal);
    } catch (error: any) {
      setLoadError(error?.message || 'Unable to load the congregation directory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMetadata();
  }, [canManageRoles, actorProfileId, isSuperAdmin, actorBranchId]);

  const scopeDepsKey = `${hasChurchMemberScope}:${memberScope.districtIds.join(',')}:${memberScope.branchIds.join(',')}:${lockedBranchId || ''}`;

  useEffect(() => {
    setPage(0);
  }, [search, selectedRole, selectedDistrictId, selectedBranchId, statusFilter, baptismFilter, scopeDepsKey]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchUsers(page);
    }, search.trim() ? 180 : 0);
    return () => clearTimeout(timer);
  }, [page, search, selectedRole, selectedDistrictId, selectedBranchId, statusFilter, baptismFilter, scopeDepsKey]);

  const getActiveRoleAssignments = (profileId: string) => roleAssignments.filter(item => item.profile_id === profileId && item.is_active && (!item.expires_at || new Date(item.expires_at).getTime() > Date.now()) && systemRoles.some(role => role.id === item.role_id && role.is_active));
  const getAssignedRoleNames = (profileId: string) => getActiveRoleAssignments(profileId).map(item => systemRoles.find(role => role.id === item.role_id)?.name || 'Unknown role');
  const renderAssignedRoleBadges = (profileId: string) => {
    const assignments = getActiveRoleAssignments(profileId);
    if (!assignments.length) return <span className="text-[10px] text-slate-400 italic">No system role assigned</span>;
    return <div className="flex flex-wrap items-center gap-1.5">{assignments.map(item => {
      const role = systemRoles.find(candidate => candidate.id === item.role_id);
      return <span key={item.id} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-100 text-[10px] font-extrabold uppercase">{role?.name.replace(/_/g, ' ') || 'Unknown role'}{canManageRoles && <button type="button" title="Remove role assignment" onClick={() => handleRemoveRoleAssignment(item)} className="text-indigo-400 hover:text-rose-600"><X size={11} /></button>}</span>;
    })}</div>;
  };

  const resetForm = () => {
    setFormFirstName('');
    setFormLastName('');
    setFormEmail('');
    setFormPhone('');
    setFormGender('female');
    setFormBranchId(branchLockedByScope ? (lockedBranchId || activeBranches[0]?.id || '') : (activeBranches[0]?.id || ''));
    setFormMembershipDate(new Date().toISOString().slice(0, 10));
    setFormMembershipStatus('active');
    setFormMembershipReason('');
    setFormMembershipEffectiveDate(new Date().toISOString().slice(0, 10));
    setFormStatus('active');
    setFormAvatar('');
    setFormIsBaptized(false);
    setFormBaptismDate('');
    setFormBaptizedBy('');
    setFormDob('');
    setFormMaritalStatus('Single');
    setFormMarriageDate('');
    setFormCreateCredentials(false);
    setFormError(null);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      setFormError('Profile photo file size must be less than 5MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFormAvatar(reader.result);
        setFormError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const openAddModal = () => {
    resetForm();
    setShowAddModal(true);
  };

  const openEditModal = (user: Profile) => {
    setEditingUser(user);
    setFormError(null);
    setFormFirstName(user.first_name || '');
    setFormLastName(user.last_name || '');
    setFormEmail(user.email || '');
    setFormPhone(user.phone || '');
    setFormGender(user.gender || 'other');
    setFormBranchId(user.branch_id || '');
    setFormMembershipDate(user.membership_date || (user.created_at ? user.created_at.slice(0, 10) : new Date().toISOString().slice(0, 10)));
    setFormMembershipStatus(user.membership_status || 'active');
    setFormMembershipReason('');
    setFormMembershipEffectiveDate(new Date().toISOString().slice(0, 10));
    setFormStatus(user.portal_access_status === 'suspended' || user.status === 'suspended' ? 'suspended' : 'active');
    setFormAvatar(user.avatar_url || '');
    setFormIsBaptized(Boolean(user.is_baptized));
    setFormBaptismDate(user.baptism_date || '');
    setFormBaptizedBy(user.baptized_by || '');
    setFormDob(user.date_of_birth || '');
    setFormMaritalStatus(user.marital_status || 'Single');
    setFormMarriageDate(user.marriage_date || '');
    setFormCreateCredentials(hasPortalAccess(user));
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const targetBranchId = formBranchId || activeBranches[0]?.id || '';
      if (!targetBranchId) {
        setFormError('Select an active church branch before adding a member.');
        setSaving(false);
        return;
      }

      const result = await registerUnifiedMember({
        first_name: formFirstName,
        last_name: formLastName,
        branch_id: targetBranchId,
        membership_date: formMembershipDate,
        membership_status: formMembershipStatus,
        gender: formGender,
        email: formEmail,
        phone: formPhone,
        avatar_url: formAvatar || undefined,
        is_baptized: formIsBaptized,
        baptism_date: formBaptismDate || undefined,
        baptized_by: formBaptizedBy || undefined,
        date_of_birth: formDob || undefined,
        marital_status: formMaritalStatus,
        marriage_date: formMaritalStatus === 'Married' ? (formMarriageDate || undefined) : undefined,
        enable_portal_access: formCreateCredentials,
        portal_status: formCreateCredentials ? formStatus : undefined
      });

      setShowAddModal(false);
      await fetchUsers(0);
      setPage(0);

      if (result.portalInvite) {
        setPortalInviteModal({
          name: `${result.profile.first_name} ${result.profile.last_name}`,
          invite: result.portalInvite
        });
      }
    } catch (err: any) {
      setFormError(err?.message || 'Unable to register member.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setFormError(null);
    setSaving(true);
    try {
      const statusChanged = formMembershipStatus !== (editingUser.membership_status || 'active');
      const result = await updateUnifiedMember(editingUser.id, {
        first_name: formFirstName,
        last_name: formLastName,
        branch_id: editingUser.branch_id === null ? (formBranchId || undefined) : editingUser.branch_id,
        gender: formGender,
        email: formEmail,
        phone: formPhone,
        avatar_url: formAvatar || editingUser.avatar_url,
        membership_status: formMembershipStatus,
        ...(statusChanged ? {
          membership_status_reason: formMembershipReason.trim() || undefined,
          membership_status_effective_date: formMembershipEffectiveDate || undefined
        } : {}),
        membership_date: formMembershipDate,
        portal_status: editingUser.portal_access_status === 'invited'
          ? (formStatus !== 'active' ? formStatus : undefined)
          : (hasPortalAccess(editingUser) ? formStatus : undefined),
        is_baptized: formIsBaptized,
        baptism_date: formBaptismDate || undefined,
        baptized_by: formBaptizedBy || undefined,
        date_of_birth: formDob || undefined,
        marital_status: formMaritalStatus,
        marriage_date: formMaritalStatus === 'Married' ? (formMarriageDate || undefined) : undefined,
        enable_portal_access: formCreateCredentials
      });

      window.dispatchEvent(new CustomEvent('profile-updated', { detail: result.profile }));
      setEditingUser(null);
      await fetchUsers(page);

      if (result.portalInvite) {
        setPortalInviteModal({
          name: `${result.profile.first_name} ${result.profile.last_name}`,
          invite: result.portalInvite
        });
      }
    } catch (err: any) {
      setFormError(err?.message || 'The member profile could not be saved. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSuspend = async (user: Profile) => {
    setLoadError(null);
    try {
      const isSuspended = user.portal_access_status === 'suspended' || user.status === 'suspended';
      const newStatus: PortalAccountStatus = isSuspended ? 'active' : 'suspended';
      await updatePortalAccountStatus(user.id, newStatus);
      await fetchUsers(page);
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to update portal access status.');
    }
  };

  const openLifecycleModal = (user: Profile, nextStatus: MembershipStatus) => {
    setLifecycleTarget(user);
    setLifecycleNextStatus(nextStatus);
    setLifecycleReason('');
    setLifecycleEffectiveDate(new Date().toISOString().slice(0, 10));
    setLifecycleError(null);
  };

  const handleConfirmLifecycleTransition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lifecycleTarget) return;
    setLifecycleError(null);
    setLifecycleSaving(true);
    try {
      await updateMembershipStatus(lifecycleTarget.id, lifecycleNextStatus, {
        reason: lifecycleReason.trim() || undefined,
        effectiveDate: lifecycleEffectiveDate || undefined
      });
      setLifecycleTarget(null);
      await fetchUsers(page);
    } catch (err: any) {
      setLifecycleError(err?.message || 'Unable to update church membership status.');
    } finally {
      setLifecycleSaving(false);
    }
  };

  const handleRoleChange = async (userId: string, roleId: string) => {
    if (!canManageRoles || !roleId) return;
    const selectedSystemRole = systemRoles.find(role => role.id === roleId);
    if (!selectedSystemRole) return;
    try {
      const assignment = await assignProfileRole({ profile_id: userId, role_id: roleId, scope_type: 'church' });
      setRoleAssignments(prev => [assignment, ...prev.filter(item => item.id !== assignment.id)]);
      setRoleSelections(prev => ({ ...prev, [userId]: '' }));
      const target = users.find(user => user.id === userId);
      setRoleSuccessToast(`Assigned ${selectedSystemRole.name.replace(/_/g, ' ')} to ${target ? `${target.first_name} ${target.last_name}` : 'Member'}.`);
    } catch (error: any) { setRoleSuccessToast(error?.message || 'Unable to assign this role. Please try again.'); }
    setTimeout(() => setRoleSuccessToast(null), 4000);
  };

  const handleRemoveRoleAssignment = async (assignment: ProfileRoleAssignment) => {
    if (!canManageRoles) return;
    try {
      await deactivateProfileRoleAssignment(assignment.id);
      setRoleAssignments(prev => prev.filter(item => item.id !== assignment.id));
      setRoleSuccessToast('Role assignment removed.');
    } catch (error: any) { setRoleSuccessToast(error?.message || 'Unable to remove this role assignment.'); }
    setTimeout(() => setRoleSuccessToast(null), 4000);
  };

  const handleCreateCredentialsForUser = async (user: Profile) => {
    if (!user.email?.trim()) {
      openEditModal(user);
      setFormCreateCredentials(true);
      setFormError('Enter a valid email address before enabling portal access.');
      return;
    }
    try {
      const result = await enablePortalAccess(user.id);
      await fetchUsers(page);
      if (result.portalInvite) {
        setPortalInviteModal({
          name: `${result.profile.first_name} ${result.profile.last_name}`,
          invite: result.portalInvite
        });
      }
    } catch (err: any) {
      openEditModal(user);
      setFormCreateCredentials(true);
      setFormError(err?.message || 'Unable to enable portal access.');
    }
  };

  const handleResendInvite = async (user: Profile, emailOverride?: string) => {
    setLoadError(null);
    try {
      const targetEmail = emailOverride?.trim() || undefined;
      const result = await resendPortalInvitation(user.id, targetEmail ? { email: targetEmail } : undefined);
      await fetchUsers(page);
      if (editingUser?.id === user.id) {
        setEditingUser(result.profile);
        setFormEmail(result.profile.email || '');
      }
      if (viewingUser?.id === user.id) {
        setViewingUser(result.profile);
      }
      if (result.portalInvite) {
        setPortalInviteModal({
          name: `${result.profile.first_name} ${result.profile.last_name}`,
          invite: result.portalInvite
        });
      }
      setRoleSuccessToast(
        result.portalInvite?.delivery_method === 'email'
          ? `Resent invitation email to ${result.profile.email || user.first_name}.`
          : `Regenerated portal activation link for ${result.profile.first_name} ${result.profile.last_name}.`
      );
      setTimeout(() => setRoleSuccessToast(null), 4000);
    } catch (err: any) {
      const message = err?.message || 'Unable to resend portal invitation.';
      if (editingUser?.id === user.id) {
        setFormError(message);
      } else {
        setLoadError(message);
      }
    }
  };

  const renderMemberCards = (userList: Profile[]) => (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3.5 sm:gap-5">
      {userList.map((user) => {
        const isSuspended = user.portal_access_status === 'suspended' || user.status === 'suspended';
        const membershipStatus = user.membership_status || 'active';
        const isArchived = membershipStatus === 'archived';
        const isBaptized = Boolean(user.is_baptized);
        const bDate = user.baptism_date;
        const hasLogin = hasPortalAccess(user);

        return (
          <div
            key={user.id}
            className={`bg-white rounded-2xl sm:rounded-3xl border p-4 sm:p-5 shadow-xs hover:shadow-md transition-all flex flex-col justify-between space-y-3.5 sm:space-y-4 min-w-0 ${
              isSuspended ? 'border-rose-300 bg-rose-50/20' : isArchived ? 'border-amber-300 bg-amber-50/20' : 'border-slate-200'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-start justify-between gap-2.5 sm:gap-3 mb-3">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                    <img 
                      src={user.avatar_url || `https://picsum.photos/seed/${user.id}/100/100`} 
                      alt="" 
                      className="w-full h-full object-cover" 
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="font-black text-slate-900 text-sm sm:text-base leading-tight truncate">
                      {user.first_name} {user.last_name}
                    </h4>
                    <div className="flex flex-wrap items-center gap-1 mt-1">
                      <span className="px-2 py-0.5 rounded text-[10px] font-extrabold uppercase bg-indigo-50 text-indigo-700 border border-indigo-100">
                        {getAssignedRoleNames(user.id).join(', ') || 'No system role assigned'}
                      </span>
                      {membershipStatus !== 'active' && (
                        <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${
                          membershipStatus === 'suspended'
                            ? 'bg-rose-100 text-rose-700'
                            : membershipStatus === 'transferred'
                              ? 'bg-sky-100 text-sky-700'
                              : 'bg-amber-100 text-amber-800'
                        }`}>
                          Membership: {membershipStatus}
                        </span>
                      )}
                      {hasLogin && isSuspended && (
                        <span className="px-2 py-0.5 rounded text-[9px] font-black uppercase bg-rose-100 text-rose-700">
                          Portal Suspended
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setViewingUser(user)}
                  aria-label={`View ${user.first_name} ${user.last_name} record`}
                  className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2 text-slate-400 hover:text-indigo-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0 flex items-center justify-center"
                >
                  <Eye size={18} />
                </button>
              </div>

              {/* Badges Bar */}
              <div className="flex flex-wrap items-center gap-1.5 my-2.5 sm:my-3">
                {isBaptized ? (
                  <span className="px-2.5 py-1 bg-amber-50 text-amber-900 text-[10px] font-extrabold rounded-lg border border-amber-200 flex items-center gap-1">
                    <Sparkles size={11} className="text-amber-600 shrink-0" />
                    Baptized {bDate ? `(${new Date(bDate).toLocaleDateString([], { month: 'short', year: 'numeric' })})` : ''}
                  </span>
                ) : (
                  <span className="px-2.5 py-1 bg-slate-100 text-slate-500 text-[10px] font-bold rounded-lg">
                    Unbaptized
                  </span>
                )}

                {hasLogin ? (
                  <span className={`px-2.5 py-1 text-[10px] font-extrabold rounded-lg border flex items-center gap-1 ${
                    user.portal_access_status === 'suspended'
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : user.portal_access_status === 'invited'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}>
                    <Key size={11} className="shrink-0" />
                    {user.portal_access_status === 'suspended'
                      ? 'Portal Suspended'
                      : user.portal_access_status === 'invited'
                        ? 'Invitation Pending'
                        : 'Portal Active'}
                  </span>
                ) : (
                  <span className="px-2.5 py-1 bg-slate-100 text-slate-600 text-[10px] font-bold rounded-lg">
                    Directory Only
                  </span>
                )}
              </div>

              {/* Contact Info */}
              <div className="space-y-1.5 text-xs text-slate-600 pt-2 border-t border-slate-100 min-w-0">
                <p className="flex items-center gap-2 min-w-0">
                  <Mail size={14} className="text-slate-400 shrink-0" />
                  <span className="font-mono text-slate-800 truncate min-w-0">{user.email || 'No email recorded'}</span>
                </p>
                <p className="flex items-center gap-2 min-w-0">
                  <Phone size={14} className="text-slate-400 shrink-0" />
                  <span className="truncate min-w-0 tabular-nums">{user.phone || 'No phone recorded'}</span>
                </p>
              </div>
            </div>

            {/* Card Action Controls */}
            <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-2">
              <div className="min-w-0 flex-1">{renderAssignedRoleBadges(user.id)}</div>

              <div className="flex items-center gap-1.5 sm:gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => openEditModal(user)}
                  className="flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 sm:py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg text-xs transition-colors cursor-pointer text-center"
                >
                  Edit
                </button>
                {hasLogin && user.portal_access_status === 'invited' && !isArchived && (
                  <button
                    type="button"
                    onClick={() => void handleResendInvite(user)}
                    title="Resend Portal Invitation"
                    className="flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 sm:py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold rounded-lg text-xs transition-colors cursor-pointer text-center"
                  >
                    Resend Invite
                  </button>
                )}
                {hasLogin && user.portal_access_status !== 'invited' && (
                  <button
                    type="button"
                    onClick={() => handleToggleSuspend(user)}
                    title={isSuspended ? 'Restore Portal Login' : 'Suspend Portal Login'}
                    className={`flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 sm:py-1 font-bold rounded-lg text-xs transition-colors cursor-pointer text-center ${
                      isSuspended ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                    }`}
                  >
                    {isSuspended ? 'Restore Login' : 'Suspend Login'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openLifecycleModal(user, isArchived ? 'active' : 'archived')}
                  title={isArchived ? 'Restore Membership Record' : 'Archive Membership Record'}
                  className={`flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 sm:py-1 font-bold rounded-lg text-xs transition-colors cursor-pointer text-center ${
                    isArchived ? 'bg-amber-100 text-amber-900 hover:bg-amber-200' : 'bg-slate-100 text-slate-700 hover:bg-amber-50 hover:text-amber-800'
                  }`}
                >
                  {isArchived ? 'Restore' : 'Archive'}
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );

  // Server-paginated Users List
  const filteredUsers = users;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const showingFrom = totalCount === 0 ? 0 : page * pageSize + 1;
  const showingTo = totalCount === 0 ? 0 : Math.min(totalCount, page * pageSize + filteredUsers.length);

  // Metrics across visible roster
  const leadershipRoleIds = new Set(systemRoles.filter(role => ['pastor', 'leader', 'worker', 'admin', 'super_admin', 'district_admin', 'finance_officer'].includes(role.name)).map(role => role.id));
  const leadershipCount = new Set(
    roleAssignments
      .filter(item =>
        item.is_active &&
        (!item.expires_at || new Date(item.expires_at).getTime() > Date.now()) &&
        leadershipRoleIds.has(item.role_id)
      )
      .map(item => item.profile_id)
  ).size;

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Overview Metrics Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bg-white p-3 sm:p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center flex-shrink-0">
            <Users size={18} className="sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block truncate">Total Roster</span>
            <span className="text-lg sm:text-xl font-black text-slate-900 tabular-nums">{visibleTotal}</span>
          </div>
        </div>

        <div className="bg-white p-3 sm:p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0">
            <Sparkles size={18} className="sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block truncate">Water Baptized</span>
            <span className="text-lg sm:text-xl font-black text-slate-900 tabular-nums">{baptizedTotal}</span>
          </div>
        </div>

        <div className="bg-white p-3 sm:p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center flex-shrink-0">
            <ShieldCheck size={18} className="sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block truncate">Ministers &amp; Workers</span>
            <span className="text-lg sm:text-xl font-black text-slate-900 tabular-nums">{leadershipCount}</span>
          </div>
        </div>

        <div className="bg-white p-3 sm:p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center flex-shrink-0">
            <Key size={18} className="sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block truncate">Portal Logins</span>
            <span className="text-lg sm:text-xl font-black text-slate-900 tabular-nums">{portalEnabledTotal}</span>
          </div>
        </div>
      </div>

      {/* Sub Tab Switcher: Directory Roster vs Assign Roles */}
      <div className="bg-slate-100 p-1.5 rounded-2xl border border-slate-200 w-full">
        <div className="grid grid-cols-2 gap-1.5 w-full">
          <button
            type="button"
            onClick={() => setUserTabSubView('roster')}
            className={`px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 text-center ${
              userTabSubView === 'roster'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users size={14} className="shrink-0" />
            <span className="truncate">Directory ({visibleTotal})</span>
          </button>

          {canManageRoles && <button
            type="button"
            onClick={() => setUserTabSubView('assign_roles')}
            className={`px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 text-center ${
              userTabSubView === 'assign_roles'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShieldCheck size={14} className="text-emerald-600 shrink-0" />
            <span className="truncate">Assign Roles</span>
          </button>}
        </div>
      </div>

      {/* Directory Load Error Alert */}
      {loadError && (
        <div role="alert" className="p-4 bg-rose-50 border border-rose-200 text-rose-900 rounded-2xl text-xs font-bold flex items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2">
            <AlertCircle size={18} className="text-rose-600 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void fetchUsers(page)}
            className="px-3 py-1.5 bg-white border border-rose-200 hover:bg-rose-100 text-rose-800 rounded-xl text-xs font-extrabold cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Role Success Toast Alert */}
      {roleSuccessToast && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl text-xs font-bold flex items-center justify-between shadow-xs animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
            <span>{roleSuccessToast}</span>
          </div>
          <button onClick={() => setRoleSuccessToast(null)} className="text-emerald-500 hover:text-emerald-700">
            <X size={16} />
          </button>
        </div>
      )}

      {canManageRoles && userTabSubView === 'assign_roles' ? (
        /* DEDICATED ASSIGN ROLES SECTION */
        <div className="space-y-4 sm:space-y-6">
          <div className="bg-white p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4 pb-4 border-b border-slate-100">
              <div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-100 text-indigo-800 flex items-center gap-1.5 w-fit mb-2">
                  <Shield size={12} className="text-indigo-600" />
                  Governance & Access Matrix
                </span>
                <h3 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">Assign Member Roles</h3>
                <p className="text-xs text-slate-500 mt-1 max-w-2xl">
                  Assign one or more system roles through <code className="bg-slate-100 px-1 py-0.5 rounded text-indigo-700 font-mono">profile_role_assignments</code>. Role definitions are maintained separately from member profile data.
                </p>
              </div>

              {/* Quick Search */}
              <div className="relative w-full lg:w-72">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                <input
                  type="text"
                  placeholder="Filter members by name or email..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full min-h-[42px] sm:min-h-0 pl-9 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                />
                {search && (
                  <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>

            {/* Role Privilege Descriptions Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 pt-1">
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200/60">
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-amber-100 text-amber-800">finance_officer</span>
                <p className="text-xs font-bold text-slate-800 mt-1.5">Finance Officer / Treasury</p>
                <p className="text-[11px] text-slate-500 mt-0.5">Manages all income/expenses, approves department budget requisitions & issues financial reports.</p>
              </div>
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200/60">
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-indigo-100 text-indigo-800">leader</span>
                <p className="text-xs font-bold text-slate-800 mt-1.5">Ministry Leader</p>
                <p className="text-[11px] text-slate-500 mt-0.5">Leads department teams (e.g., Media, Worship Choir) and submits funding requisitions.</p>
              </div>
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200/60">
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-purple-100 text-purple-800">pastor / admin</span>
                <p className="text-xs font-bold text-slate-800 mt-1.5">Pastor & Administrator</p>
                <p className="text-[11px] text-slate-500 mt-0.5">Full church administration, member management, events, broadcasts & governance.</p>
              </div>
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200/60">
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">worker / member</span>
                <p className="text-xs font-bold text-slate-800 mt-1.5">Worker & Member</p>
                <p className="text-[11px] text-slate-500 mt-0.5">Volunteers at church events, submits tithes/giving, views live broadcasts & event workspaces.</p>
              </div>
            </div>
          </div>

          {/* Members Role Selection List (Cards on Phone < md; Table on Tablet/Desktop md+) */}
          <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-3.5 sm:p-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
              <h4 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                <span>Member Governance List</span>
                <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold border border-indigo-100 tabular-nums">
                  {totalCount} Matches
                </span>
              </h4>
              <span className="text-[11px] sm:text-xs text-slate-500 font-medium">Assignments are saved separately from member profile data</span>
            </div>

            <div className="md:hidden divide-y divide-slate-100">
              {filteredUsers.map((user) => (
                <div key={user.id} className="p-3.5 space-y-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                      <img src={user.avatar_url || `https://picsum.photos/seed/${user.id}/100/100`} alt="" className="w-full h-full object-cover" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-extrabold text-slate-900 text-sm truncate">
                        {user.first_name} {user.last_name}
                      </div>
                      <p className="text-[11px] font-mono text-slate-600 truncate">{user.email || 'No email'}</p>
                      <p className="text-[10px] text-slate-400 font-mono truncate">{user.phone || 'No phone recorded'}</p>
                    </div>
                  </div>
                  <div>{renderAssignedRoleBadges(user.id)}</div>
                  {canManageRoles && (
                    <select
                      value={roleSelections[user.id] || ''}
                      onChange={(e) => {
                        const roleId = e.target.value;
                        setRoleSelections(prev => ({ ...prev, [user.id]: roleId }));
                        if (roleId) handleRoleChange(user.id, roleId);
                      }}
                      className="w-full min-h-[42px] px-3 py-2 bg-slate-50 hover:bg-slate-100 border border-indigo-200 rounded-xl font-extrabold text-xs text-indigo-800 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                    >
                      <option value="">Assign a system role...</option>
                      {systemRoles.map(role => <option key={role.id} value={role.id}>{role.name.replace(/_/g, ' ')}</option>)}
                    </select>
                  )}
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100/70 text-slate-500 font-bold border-b border-slate-200 uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="px-5 py-3">Member Name & Details</th>
                    <th className="px-5 py-3">Email Address</th>
                    <th className="px-5 py-3">Assigned System Roles</th>
                    <th className="px-5 py-3">Assign Additional Role</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.map((user) => (
                    <tr key={user.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                            <img src={user.avatar_url || `https://picsum.photos/seed/${user.id}/100/100`} alt="" className="w-full h-full object-cover" />
                          </div>
                          <div>
                            <div className="font-extrabold text-slate-900 text-sm">
                              {user.first_name} {user.last_name}
                            </div>
                            <span className="text-[10px] text-slate-400 font-mono">{user.phone || 'No phone recorded'}</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-slate-700">
                        {user.email}
                      </td>
                      <td className="px-5 py-3.5">{renderAssignedRoleBadges(user.id)}</td>
                      <td className="px-5 py-3.5">
                        {canManageRoles && <select value={roleSelections[user.id] || ''} onChange={(e) => { const roleId = e.target.value; setRoleSelections(prev => ({ ...prev, [user.id]: roleId })); if (roleId) handleRoleChange(user.id, roleId); }} className="max-w-full px-3 py-1.5 bg-slate-50 hover:bg-slate-100 border border-indigo-200 rounded-xl font-extrabold text-xs text-indigo-800 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer shadow-2xs">
                          <option value="">Assign a system role...</option>
                          {systemRoles.map(role => <option key={role.id} value={role.id}>{role.name.replace(/_/g, ' ')}</option>)}
                        </select>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <>
      {/* Control Header & Add Member Button */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 bg-white p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs">
        <div className="min-w-0">
          <h3 className="font-extrabold text-slate-900 text-base sm:text-lg flex flex-wrap items-center gap-2">
            <span>Congregation Directory &amp; Roster</span>
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100 tabular-nums">
              {totalCount} Listed
            </span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Add members, record water baptism details, assign ministry roles, and manage portal access credentials.
          </p>
        </div>

        <div className="w-full md:w-auto grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5">
          {/* Membership Status Dropdown Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as MembershipStatus | 'all')}
            className="w-full sm:w-auto min-w-0 min-h-[42px] sm:min-h-0 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer shrink-0 truncate"
          >
            <option value="active">Membership: Active</option>
            <option value="inactive">Membership: Inactive</option>
            <option value="suspended">Membership: Suspended</option>
            <option value="transferred">Membership: Transferred</option>
            <option value="archived">Membership: Archived</option>
            <option value="all">Membership: All Active/Open</option>
          </select>

          {/* Baptism Dropdown Filter */}
          <select
            value={baptismFilter}
            onChange={(e) => setBaptismFilter(e.target.value as any)}
            className="w-full sm:w-auto min-w-0 min-h-[42px] sm:min-h-0 px-3 py-2 bg-amber-50/50 border border-amber-200/80 rounded-xl text-xs font-bold text-amber-900 outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer shrink-0 truncate"
          >
            <option value="all">Baptism: All</option>
            <option value="baptized">Water Baptized</option>
            <option value="unbaptized">Unbaptized</option>
          </select>

          {/* View Mode Toggle (Hidden on Mobile & Tablet) */}
          <div className="hidden lg:flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              title="Table View"
              className={`p-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                viewMode === 'table' ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <List size={16} />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              title="Cards View"
              className={`p-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                viewMode === 'cards' ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <LayoutGrid size={16} />
            </button>
          </div>

          <button
            type="button"
            onClick={openAddModal}
            className="col-span-2 sm:col-span-1 w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-100 flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            <UserPlus size={16} />
            <span>Add Member</span>
          </button>
        </div>
      </div>

      {/* Search Bar & Role Filter */}
      <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5 sm:gap-3">
          {/* Search Box */}
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="text"
              placeholder="Search by first name, last name, email, or phone..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full min-h-[42px] sm:min-h-0 pl-10 pr-9 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all"
            />
            {search && (
              <button 
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* District & Branch Filters (scoped to actor's authorized church, district, or branch member scope) */}
          {hasChurchMemberScope || hasDistrictMemberScope ? (
            <>
              {singleDistrictLabel ? (
                <div className="px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold text-slate-600 shrink-0 truncate">
                  District: {singleDistrictLabel}
                </div>
              ) : (authorizedDistricts.length > 0 || hasStandaloneBranches) && (
                <div className="w-full md:w-44 shrink-0">
                  <select
                    aria-label="Filter members by district"
                    value={selectedDistrictId}
                    onChange={(e) => handleDistrictChange(e.target.value)}
                    className="w-full min-h-[42px] sm:min-h-0 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <option value="all">{hasChurchMemberScope ? 'All Districts' : 'All Assigned Districts'}</option>
                    {authorizedDistricts.map(district => (
                      <option key={district.id} value={district.id}>
                        {district.name}
                      </option>
                    ))}
                    {hasStandaloneBranches && (
                      <option value="standalone">Standalone (No District)</option>
                    )}
                  </select>
                </div>
              )}

              {branchesForSelectedDistrict.length > 0 && (
                <div className="w-full md:w-48 shrink-0">
                  <select
                    aria-label="Filter members by branch"
                    value={selectedBranchId}
                    onChange={(e) => setSelectedBranchId(e.target.value)}
                    className="w-full min-h-[42px] sm:min-h-0 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <option value="all">
                      {effectiveDistrictFilter === 'all' ? 'All Branches' : 'All Branches in District'}
                    </option>
                    {branchesForSelectedDistrict.map(branch => (
                      <option key={branch.id} value={branch.id}>
                        {branch.name}{(branch.status || 'active') !== 'active' ? ` (${branch.status})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </>
          ) : canSelectMultipleBranches && authorizedBranches.length > 0 ? (
            <div className="w-full md:w-48 shrink-0">
              <select
                aria-label="Filter members by branch"
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="w-full min-h-[42px] sm:min-h-0 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
              >
                <option value="all">All Assigned Branches</option>
                {authorizedBranches.map(branch => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}{(branch.status || 'active') !== 'active' ? ` (${branch.status})` : ''}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            actorBranchLabel && (
              <div className="px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold text-slate-600 shrink-0 truncate">
                Branch: {actorBranchLabel}
              </div>
            )
          )}

          {/* Role Filter Dropdown */}
          <div className="w-full md:w-52 shrink-0">
            <select value={selectedRole} onChange={(e) => setSelectedRole(e.target.value)} className="w-full min-h-[42px] sm:min-h-0 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer">
              <option value="all">All Assigned Roles</option>
              {systemRoles.map(role => <option key={role.id} value={role.id}>{role.name.replace(/_/g, ' ')}</option>)}
            </select>
          </div>
        </div>
      </div>

      {/* Main Roster List (Table or Cards View) */}
      {loading ? (
        <div className="p-12 bg-white rounded-3xl border border-slate-200 text-center text-slate-400 text-xs font-bold">
          Loading congregation roster...
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="p-12 bg-white rounded-3xl border border-slate-200 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <Users size={24} />
          </div>
          <h4 className="font-bold text-slate-800 text-sm">No Members Match Search Criteria</h4>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Try resetting your filters, clearing the search query, or add a new congregant to the roster.
          </p>
          <button
            type="button"
            onClick={() => { setSearch(''); setSelectedRole('all'); setSelectedDistrictId('all'); setSelectedBranchId('all'); setStatusFilter('active'); setBaptismFilter('all'); }}
            className="px-4 py-2 bg-indigo-50 text-indigo-700 font-bold rounded-xl text-xs hover:bg-indigo-100 transition-colors cursor-pointer"
          >
            Clear All Filters
          </button>
        </div>
      ) : viewMode === 'table' ? (
        <>
          {/* Dense Table View - Desktop Only (hidden on mobile & tablet) */}
          <div className="hidden lg:block bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse min-w-[700px]">
                <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200 text-xs uppercase tracking-wider">
                  <tr>
                    <th className="px-5 py-3.5">Member Details</th>
                    <th className="px-5 py-3.5">Contact Info</th>
                    <th className="px-5 py-3.5">Baptism Milestone</th>
                    <th className="px-5 py-3.5">Role & Access</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.map((user) => {
                    const isSuspended = user.portal_access_status === 'suspended' || user.status === 'suspended';
                    const membershipStatus = user.membership_status || 'active';
                    const isArchived = membershipStatus === 'archived';
                    const isBaptized = Boolean(user.is_baptized);
                    const bDate = user.baptism_date;
                    const hasLogin = hasPortalAccess(user);

                    return (
                      <tr 
                        key={user.id} 
                        className={`hover:bg-slate-50/80 transition-colors ${
                          isSuspended ? 'bg-rose-50/20' : isArchived ? 'bg-amber-50/20' : ''
                        }`}
                      >
                        {/* Name & Avatar */}
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                              <img 
                                src={user.avatar_url || `https://picsum.photos/seed/${user.id}/100/100`} 
                                alt="" 
                                className="w-full h-full object-cover" 
                              />
                            </div>
                            <div>
                              <div className="font-extrabold text-slate-900 text-sm flex items-center gap-1.5">
                                {user.first_name} {user.last_name}
                                {hasLogin && isSuspended && (
                                  <span className="px-1.5 py-0.2 rounded text-[9px] font-black uppercase bg-rose-100 text-rose-700">
                                    Portal Suspended
                                  </span>
                                )}
                                {isArchived && (
                                  <span className="px-1.5 py-0.2 rounded text-[9px] font-black uppercase bg-amber-100 text-amber-800">
                                    Archived
                                  </span>
                                )}
                              </div>
                              <span className="text-[10px] text-indigo-600 font-bold uppercase tracking-wide">
                                Membership: {membershipStatus.toUpperCase()}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* Email & Phone */}
                        <td className="px-5 py-3.5 text-xs">
                          <div className="text-slate-800 font-mono">{user.email || 'No email recorded'}</div>
                          <div className="text-slate-400 text-[11px] mt-0.5">{user.phone || 'No phone recorded'}</div>
                        </td>

                        {/* Baptism Milestone */}
                        <td className="px-5 py-3.5 text-xs">
                          {isBaptized ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 font-bold text-[11px] border border-amber-200">
                              <Sparkles size={12} className="text-amber-600" />
                              Baptized {bDate ? `(${new Date(bDate).toLocaleDateString()})` : ''}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-500 font-medium text-[11px]">
                              Unbaptized
                            </span>
                          )}
                        </td>

                        {/* Role & Credential Status */}
                        <td className="px-5 py-3.5 space-y-1">
                          {renderAssignedRoleBadges(user.id)}
                          {canManageRoles && <select value={roleSelections[user.id] || ''} onChange={(e) => { const roleId = e.target.value; setRoleSelections(prev => ({ ...prev, [user.id]: roleId })); if (roleId) handleRoleChange(user.id, roleId); }} className="mt-1 max-w-full px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-bold text-indigo-700 bg-slate-50 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer">
                            <option value="">Assign role...</option>
                            {systemRoles.map(role => <option key={role.id} value={role.id}>{role.name.replace(/_/g, ' ')}</option>)}
                          </select>}

                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            {hasLogin ? (
                              <>
                                <span
                                  className={`text-[10px] font-bold flex items-center gap-1 ${
                                    isSuspended
                                      ? 'text-rose-700'
                                      : user.portal_access_status === 'invited'
                                      ? 'text-amber-700'
                                      : 'text-emerald-700'
                                  }`}
                                >
                                  <Key size={10} />{' '}
                                  {isSuspended
                                    ? 'Portal Suspended'
                                    : user.portal_access_status === 'invited'
                                    ? 'Invitation Pending'
                                    : 'Portal Active'}
                                </span>
                                {user.portal_access_status === 'invited' && !isArchived && (
                                  <button
                                    type="button"
                                    onClick={() => void handleResendInvite(user)}
                                    className="text-[10px] text-amber-800 hover:underline font-bold cursor-pointer"
                                  >
                                    Resend Invite
                                  </button>
                                )}
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleCreateCredentialsForUser(user)}
                                className="text-[10px] text-indigo-600 hover:underline font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Key size={10} /> Enable Portal Access
                              </button>
                            )}
                          </div>
                        </td>

                        {/* Actions */}
                        <td className="px-5 py-3.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setViewingUser(user)}
                              title="View Profile Details"
                              className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                            >
                              <Eye size={16} />
                            </button>

                            <button
                              type="button"
                              onClick={() => openEditModal(user)}
                              title="Edit Member Details"
                              className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                            >
                              <Edit size={16} />
                            </button>

                            {hasLogin && user.portal_access_status === 'invited' && !isArchived && (
                              <button
                                type="button"
                                onClick={() => void handleResendInvite(user)}
                                title="Resend Portal Invitation"
                                className="p-1.5 rounded-lg text-amber-700 bg-amber-50 hover:bg-amber-100 transition-colors cursor-pointer"
                              >
                                <Send size={15} />
                              </button>
                            )}

                            {hasLogin && user.portal_access_status !== 'invited' && (
                              <button
                                type="button"
                                onClick={() => handleToggleSuspend(user)}
                                title={isSuspended ? "Restore Portal Login" : "Suspend Portal Login"}
                                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                  isSuspended ? 'text-emerald-600 bg-emerald-50 hover:bg-emerald-100' : 'text-slate-400 hover:text-rose-600 hover:bg-slate-100'
                                }`}
                              >
                                <ShieldAlert size={16} />
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => openLifecycleModal(user, isArchived ? 'active' : 'archived')}
                              title={isArchived ? "Restore Membership Record" : "Archive Membership Record"}
                              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                isArchived ? 'text-amber-700 bg-amber-50 hover:bg-amber-100' : 'text-slate-400 hover:text-amber-700 hover:bg-slate-100'
                              }`}
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Cards/Grid View Fallback for Mobile & Tablet (< lg) */}
          <div className="lg:hidden">
            {renderMemberCards(filteredUsers)}
          </div>
        </>
      ) : (
        renderMemberCards(filteredUsers)
      )}
      </>
      )}

      {/* Server-side Pagination Controls */}
      {totalCount > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white px-4 py-3 rounded-2xl border border-slate-200 shadow-xs text-xs">
          <span className="font-semibold text-slate-600 tabular-nums">
            Showing {showingFrom}&ndash;{showingTo} of {totalCount} member{totalCount === 1 ? '' : 's'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page === 0 || loading}
              onClick={() => setPage(prev => Math.max(0, prev - 1))}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 font-bold rounded-xl transition-colors cursor-pointer disabled:cursor-not-allowed flex items-center gap-1"
            >
              <ChevronLeft size={14} />
              <span>Previous</span>
            </button>
            <span className="font-bold text-slate-700 tabular-nums px-2">
              Page {page + 1} of {totalPages}
            </span>
            <button
              type="button"
              disabled={page + 1 >= totalPages || loading}
              onClick={() => setPage(prev => prev + 1)}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 font-bold rounded-xl transition-colors cursor-pointer disabled:cursor-not-allowed flex items-center gap-1"
            >
              <span>Next</span>
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}

      {/* --- ADD / EDIT MEMBER MODAL --- */}
      {(showAddModal || editingUser) && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center p-3 sm:p-6 pt-4 sm:pt-20 pb-8 sm:pb-10 z-[100] overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 max-w-xl w-full p-4 sm:p-6 md:p-8 shadow-2xl my-auto space-y-4 sm:space-y-6">
            <div className="flex items-start justify-between pb-3 sm:pb-4 border-b border-slate-100 gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                  <UserPlus size={20} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base sm:text-xl font-black text-slate-900 tracking-tight truncate">
                    {editingUser ? 'Edit Congregant Profile' : 'Add New Church Member'}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-500">Record congregant personal details, baptism milestones, and portal access.</p>
                </div>
              </div>
              <button 
                type="button"
                aria-label="Close member form"
                onClick={() => { setShowAddModal(false); setEditingUser(null); }}
                className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-1.5 sm:p-2 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 cursor-pointer shrink-0 flex items-center justify-center"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={editingUser ? handleSaveEdit : handleAddMember} className="space-y-4 sm:space-y-5 text-xs">
              {/* Form Error Banner */}
              {formError && (
                <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl text-xs font-bold flex items-start gap-2.5 animate-in fade-in">
                  <AlertCircle size={18} className="text-rose-600 shrink-0 mt-0.5" />
                  <span className="flex-1 leading-relaxed">{formError}</span>
                </div>
              )}

              {/* Name Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block mb-1">
                    First Name *
                  </label>
                  <input 
                    type="text" 
                    required 
                    placeholder="e.g. Samuel"
                    value={formFirstName}
                    onChange={(e) => setFormFirstName(e.target.value)}
                    className="w-full p-2.5 sm:p-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block mb-1">
                    Last Name *
                  </label>
                  <input 
                    type="text" 
                    required 
                    placeholder="e.g. Okonkwo"
                    value={formLastName}
                    onChange={(e) => setFormLastName(e.target.value)}
                    className="w-full p-2.5 sm:p-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {/* Contact Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block mb-1">
                    Email Address {formCreateCredentials ? '(Required for Portal) *' : '(Optional)'}
                  </label>
                  <input 
                    type="email" 
                    required={formCreateCredentials}
                    placeholder="member@faithconnect.church"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    className="w-full p-2.5 sm:p-3 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block mb-1">
                    Phone Number (Unique)
                  </label>
                  <input 
                    type="text" 
                    placeholder="+1 (555) 000-0000"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    className="w-full p-2.5 sm:p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {/* Church Membership Info */}
              <div className="p-3.5 sm:p-4 bg-emerald-50/50 border border-emerald-200 rounded-2xl space-y-3">
                <span className="text-xs font-extrabold text-emerald-950 block">⛪ Church Membership Details</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <label className="text-[10px] font-extrabold uppercase text-emerald-800 tracking-wider block mb-1">
                      Branch
                    </label>
                    {(() => {
                      const isEditingAssignedBranch = Boolean(editingUser && editingUser.branch_id !== null);
                      const availableAddBranches = activeBranches;
                      const lockedAddBranchValue = lockedBranchId || availableAddBranches[0]?.id || formBranchId;
                      return (
                        <>
                          <select
                            value={branchLockedByScope ? lockedAddBranchValue : formBranchId}
                            disabled={isEditingAssignedBranch || branchLockedByScope}
                            onChange={(e) => setFormBranchId(e.target.value)}
                            className="w-full min-w-0 min-h-[42px] sm:min-h-0 p-2.5 bg-white disabled:bg-slate-100 disabled:text-slate-600 border border-emerald-200 rounded-xl font-bold text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer disabled:cursor-not-allowed truncate"
                          >
                            {isEditingAssignedBranch && editingUser ? (
                              <option value={editingUser.branch_id!}>
                                {branches.find(b => b.id === editingUser.branch_id)?.name || 'Assigned Branch'}
                              </option>
                            ) : availableAddBranches.length > 0 ? (
                              <>
                                {!branchLockedByScope && <option value="">Select active branch...</option>}
                                {availableAddBranches.map(b => (
                                  <option key={b.id} value={b.id}>{b.name}</option>
                                ))}
                              </>
                            ) : (
                              <option value="" disabled>No active branches available</option>
                            )}
                          </select>
                          {isEditingAssignedBranch ? (
                            <p className="text-[10px] text-emerald-800/80 mt-1">
                              Branch changes require the Member Transfers tab.
                            </p>
                          ) : branchLockedByScope ? (
                            <p className="text-[10px] text-emerald-800/80 mt-1">
                              Branch admins can add members only to their assigned branch.
                            </p>
                          ) : null}
                        </>
                      );
                    })()}
                  </div>
                  <div className="min-w-0">
                    <label className="text-[10px] font-extrabold uppercase text-emerald-800 tracking-wider block mb-1">
                      Gender
                    </label>
                    <select
                      value={formGender}
                      onChange={(e) => setFormGender(e.target.value as any)}
                      className="w-full min-w-0 min-h-[42px] sm:min-h-0 p-2.5 bg-white border border-emerald-200 rounded-xl font-bold text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                    >
                      <option value="female">Female</option>
                      <option value="male">Male</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <div className="min-w-0">
                    <label className="text-[10px] font-extrabold uppercase text-emerald-800 tracking-wider block mb-1">
                      Membership Date *
                    </label>
                    <input
                      type="date"
                      required
                      value={formMembershipDate}
                      onChange={(e) => setFormMembershipDate(e.target.value)}
                      className="w-full min-w-0 min-h-[42px] sm:min-h-0 p-2.5 bg-white border border-emerald-200 rounded-xl font-bold text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="text-[10px] font-extrabold uppercase text-emerald-800 tracking-wider block mb-1">
                      Church Membership Status
                    </label>
                    <select
                      value={formMembershipStatus}
                      onChange={(e) => setFormMembershipStatus(e.target.value as MembershipStatus)}
                      className="w-full min-w-0 min-h-[42px] sm:min-h-0 p-2.5 bg-white border border-emerald-200 rounded-xl font-bold text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                    >
                      <option value="active">Active Member</option>
                      <option value="inactive">Inactive</option>
                      <option value="suspended" disabled={Boolean(editingUser && editingUser.membership_status === 'archived')}>
                        Suspended{editingUser?.membership_status === 'archived' ? ' (Restore first)' : ''}
                      </option>
                      <option value="transferred" disabled={!editingUser || editingUser.membership_status !== 'transferred'}>
                        Transferred (use Transfer workflow)
                      </option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                </div>
                {editingUser && formMembershipStatus !== (editingUser.membership_status || 'active') && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-emerald-200/70">
                    <div>
                      <label className="text-[10px] font-extrabold uppercase text-emerald-800 tracking-wider block mb-1">
                        Status Change Reason {formMembershipStatus === 'suspended' || formMembershipStatus === 'archived' || editingUser.membership_status === 'archived' ? '*' : '(Optional)'}
                      </label>
                      <input
                        type="text"
                        required={formMembershipStatus === 'suspended' || formMembershipStatus === 'archived' || editingUser.membership_status === 'archived'}
                        maxLength={500}
                        placeholder="Record reason for membership status change"
                        value={formMembershipReason}
                        onChange={(e) => setFormMembershipReason(e.target.value)}
                        className="w-full min-h-[40px] sm:min-h-0 p-2.5 bg-white border border-emerald-200 rounded-xl text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-extrabold uppercase text-emerald-800 tracking-wider block mb-1">
                        Effective Date
                      </label>
                      <input
                        type="date"
                        max={new Date().toISOString().slice(0, 10)}
                        value={formMembershipEffectiveDate}
                        onChange={(e) => setFormMembershipEffectiveDate(e.target.value)}
                        className="w-full min-h-[40px] sm:min-h-0 p-2.5 bg-white border border-emerald-200 rounded-xl font-bold text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Avatar Selection & Photo Upload Section */}
              <div className="p-3.5 sm:p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                <label className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider block">
                  📸 Member Profile Image / Photo
                </label>

                <div className="flex flex-col sm:flex-row items-center gap-4">
                  {/* Avatar Preview Circle */}
                  <div className="relative w-16 h-16 rounded-full overflow-hidden border-2 border-indigo-500 shadow-xs shrink-0 bg-indigo-50 flex items-center justify-center text-indigo-700 font-extrabold text-xl">
                    {formAvatar ? (
                      <img src={formAvatar} alt="Profile preview" className="w-full h-full object-cover" />
                    ) : (
                      <span>{formFirstName ? formFirstName.charAt(0) : 'U'}</span>
                    )}
                  </div>

                  {/* Upload Actions */}
                  <div className="flex-1 space-y-2 text-center sm:text-left w-full">
                    <div className="flex flex-wrap items-center gap-2 justify-center sm:justify-start">
                      <label className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer transition-colors flex items-center gap-1.5 shrink-0">
                        <Upload size={14} />
                        <span>Upload Member Photo</span>
                        <input 
                          type="file" 
                          accept="image/*" 
                          className="hidden" 
                          onChange={handleImageUpload} 
                        />
                      </label>

                      {formAvatar && (
                        <button
                          type="button"
                          onClick={() => setFormAvatar('')}
                          className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0"
                        >
                          Remove Photo
                        </button>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-400">JPG, PNG or WEBP (Max 5MB). Photo updates automatically.</p>
                  </div>
                </div>

                {/* Preset Avatars & Image URL Alternative */}
                <div className="pt-2 border-t border-slate-200/60 space-y-2">
                  <span className="text-[10px] font-extrabold uppercase text-slate-400 block">Or Choose Preset Avatar:</span>
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {presetAvatars.map((url, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setFormAvatar(url)}
                        className={`w-8 h-8 rounded-full overflow-hidden border-2 transition-all cursor-pointer shrink-0 ${
                          formAvatar === url ? 'border-indigo-600 scale-110 shadow-xs' : 'border-transparent opacity-70 hover:opacity-100'
                        }`}
                      >
                        <img src={url} alt="" className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>

                  <input 
                    type="text" 
                    placeholder="Or paste external image URL..."
                    value={formAvatar}
                    onChange={(e) => setFormAvatar(e.target.value)}
                    className="w-full p-2 bg-white border border-slate-200 rounded-xl text-[10px] outline-none focus:ring-1 focus:ring-indigo-500 font-mono text-slate-600"
                  />
                </div>
              </div>

              {/* Date of Birth & Marital Status Box */}
              <div className="p-3.5 sm:p-4 bg-purple-50/70 border border-purple-200 rounded-2xl space-y-3">
                <span className="text-xs font-extrabold text-purple-900 block">🎂 Personal Birth Date & Marital Status</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-extrabold uppercase text-purple-800 tracking-wider block mb-1">
                      Date of Birth
                    </label>
                    <input 
                      type="date" 
                      value={formDob}
                      onChange={(e) => setFormDob(e.target.value)}
                      className="w-full p-2.5 bg-white border border-purple-200 rounded-xl font-bold text-slate-900 outline-none focus:ring-2 focus:ring-purple-500"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-extrabold uppercase text-purple-800 tracking-wider block mb-1">
                      Marital Status
                    </label>
                    <select 
                      value={formMaritalStatus}
                      onChange={(e) => setFormMaritalStatus(e.target.value as any)}
                      className="w-full p-2.5 bg-white border border-purple-200 rounded-xl font-bold text-slate-900 outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer"
                    >
                      <option value="Single">Single</option>
                      <option value="Married">Married</option>
                      <option value="Widowed">Widowed</option>
                      <option value="Divorced">Divorced</option>
                    </select>
                  </div>
                </div>

                {formMaritalStatus === 'Married' && (
                  <div>
                    <label className="text-[10px] font-extrabold uppercase text-purple-800 tracking-wider block mb-1">
                      Marriage / Wedding Anniversary Date
                    </label>
                    <input 
                      type="date" 
                      value={formMarriageDate}
                      onChange={(e) => setFormMarriageDate(e.target.value)}
                      className="w-full p-2.5 bg-white border border-purple-200 rounded-xl font-bold text-slate-900 outline-none focus:ring-2 focus:ring-purple-500"
                    />
                  </div>
                )}
              </div>

              {/* Water Baptism Details Box */}
              <div className="p-3.5 sm:p-4 bg-amber-50/70 border border-amber-200 rounded-2xl space-y-3">
                <label className="flex items-center gap-2 cursor-pointer font-extrabold text-amber-900 text-xs">
                  <input 
                    type="checkbox" 
                    checked={formIsBaptized}
                    onChange={(e) => setFormIsBaptized(e.target.checked)}
                    className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500"
                  />
                  <span>🌊 Member is Water Baptized</span>
                </label>

                {formIsBaptized && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                    <div>
                      <label className="text-[10px] font-extrabold uppercase text-amber-800 tracking-wider block mb-1">
                        Water Baptism Date
                      </label>
                      <input 
                        type="date" 
                        value={formBaptismDate}
                        onChange={(e) => setFormBaptismDate(e.target.value)}
                        className="w-full p-2.5 bg-white border border-amber-200 rounded-xl font-bold text-amber-900 outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-extrabold uppercase text-amber-800 tracking-wider block mb-1">
                        Officiating Pastor / Minister
                      </label>
                      <input 
                        type="text" 
                        placeholder="e.g. Officiating Pastor"
                        value={formBaptizedBy}
                        onChange={(e) => setFormBaptizedBy(e.target.value)}
                        className="w-full p-2.5 bg-white border border-amber-200 rounded-xl font-medium text-amber-900 outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Optional Portal Account Section */}
              <div className="p-3.5 sm:p-4 bg-indigo-50/70 border border-indigo-200 rounded-2xl space-y-3">
                <label className="flex items-center gap-2 cursor-pointer font-extrabold text-indigo-900 text-xs">
                  <input 
                    type="checkbox" 
                    checked={formCreateCredentials}
                    onChange={(e) => setFormCreateCredentials(e.target.checked)}
                    className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>🔑 Enable Online Portal Access (Optional)</span>
                </label>
                <p className="text-[11px] text-indigo-800/80">
                  Leave unchecked for members without portal login. When enabled, a valid email is required and an activation link lets the member set their own password.
                </p>

                {formCreateCredentials && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    
                    <div>
                      <label className="text-[10px] font-extrabold uppercase text-indigo-800 tracking-wider block mb-1">
                        Portal Account Status
                      </label>
                      <select
                        value={formStatus}
                        onChange={(e) => setFormStatus(e.target.value as PortalAccountStatus)}
                        className="w-full p-2.5 bg-white border border-indigo-200 rounded-xl font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                      >
                        <option value="active">
                          {editingUser?.portal_access_status === 'invited'
                            ? 'Invitation Pending (Member activates via link)'
                            : 'Active'}
                        </option>
                        <option value="suspended">Suspended</option>
                        <option value="archived">Revoke Portal Login</option>
                      </select>
                      {editingUser?.portal_access_status === 'invited' && editingUser.membership_status !== 'archived' && (
                        <button
                          type="button"
                          onClick={() => void handleResendInvite(editingUser, formEmail.trim() || undefined)}
                          className="mt-2 w-full py-2 px-3 bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold rounded-xl text-[11px] transition-colors cursor-pointer"
                        >
                          Resend Portal Invitation{formEmail.trim() && formEmail.trim().toLowerCase() !== (editingUser.email || '').toLowerCase() ? ` to ${formEmail.trim()}` : ''}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={() => { setShowAddModal(false); setEditingUser(null); }}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer text-center"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-xl text-xs font-black shadow-md shadow-indigo-100 transition-all cursor-pointer text-center"
                >
                  {saving ? 'Saving...' : editingUser ? 'Save Member Updates' : 'Add Member to Directory'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- VIEW MEMBER DETAILS MODAL --- */}
      {viewingUser && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-6 pt-4 sm:pt-20 pb-8 sm:pb-10 z-[100] overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setViewingUser(null);
          }}
        >
          <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 max-w-md w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6 shadow-2xl space-y-4 sm:space-y-5 my-auto">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full overflow-hidden border-2 border-indigo-200 shrink-0">
                  <img src={viewingUser.avatar_url || `https://picsum.photos/seed/${viewingUser.id}/100`} alt="" className="w-full h-full object-cover" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-black text-slate-900 text-base sm:text-lg leading-tight break-words">
                    {viewingUser.first_name} {viewingUser.last_name}
                  </h3>
                  <span className="inline-block px-2 py-0.5 mt-1 bg-indigo-50 text-indigo-700 font-extrabold text-[10px] rounded uppercase">
                    {getAssignedRoleNames(viewingUser.id).join(', ') || 'No system role assigned'}
                  </span>
                </div>
              </div>
              <button 
                type="button"
                aria-label="Close member profile"
                onClick={() => setViewingUser(null)}
                className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 cursor-pointer flex items-center justify-center shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-2.5 sm:space-y-3 text-xs bg-slate-50 p-3.5 sm:p-4 rounded-2xl border border-slate-100">
              <div className="flex justify-between items-start gap-3">
                <span className="text-slate-400 font-medium shrink-0">Email:</span>
                <span className="font-mono text-slate-800 font-bold text-right break-all min-w-0">{viewingUser.email || 'Not set'}</span>
              </div>
              <div className="flex justify-between items-start gap-3">
                <span className="text-slate-400 font-medium shrink-0">Phone:</span>
                <span className="text-slate-800 font-bold text-right break-words min-w-0 tabular-nums">{viewingUser.phone || 'N/A'}</span>
              </div>
              <div className="flex justify-between items-start gap-3">
                <span className="text-slate-400 font-medium shrink-0">Date of Birth:</span>
                <span className="text-purple-700 font-bold text-right min-w-0 tabular-nums">
                  {(viewingUser as any).date_of_birth ? new Date((viewingUser as any).date_of_birth).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : 'Not set'}
                </span>
              </div>
              <div className="flex justify-between items-start gap-3">
                <span className="text-slate-400 font-medium shrink-0">Marital Status:</span>
                <span className="text-slate-800 font-bold text-right min-w-0">{(viewingUser as any).marital_status || 'Single'}</span>
              </div>
              {(viewingUser as any).marital_status === 'Married' && (
                <div className="flex justify-between items-start gap-3">
                  <span className="text-slate-400 font-medium shrink-0">Marriage Anniversary:</span>
                  <span className="text-purple-800 font-bold text-right min-w-0 tabular-nums">
                    {(viewingUser as any).marriage_date ? new Date((viewingUser as any).marriage_date).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : 'N/A'}
                  </span>
                </div>
              )}
              <div className="flex justify-between items-start gap-3">
                <span className="text-slate-400 font-medium shrink-0">Water Baptized:</span>
                <span className="font-bold text-amber-800 text-right break-words min-w-0">
                  {(viewingUser as any).is_baptized ? `Yes (${(viewingUser as any).baptism_date || 'Date logged'})` : 'No'}
                </span>
              </div>
              {(viewingUser as any).is_baptized && (viewingUser as any).baptized_by && (
                <div className="flex justify-between items-start gap-3">
                  <span className="text-slate-400 font-medium shrink-0">Officiated By:</span>
                  <span className="text-slate-800 font-bold text-right break-words min-w-0">{(viewingUser as any).baptized_by}</span>
                </div>
              )}
              <div className="flex justify-between items-start gap-3">
                <span className="text-slate-400 font-medium shrink-0">Branch:</span>
                <span className="font-bold text-slate-800 text-right break-words min-w-0">
                  {branches.find(b => b.id === viewingUser.branch_id)?.name || 'Unassigned / Church-wide'}
                </span>
              </div>
              <div className="flex justify-between items-start gap-3">
                <span className="text-slate-400 font-medium shrink-0">Church Membership:</span>
                <span className="font-bold capitalize text-slate-800 text-right min-w-0">
                  {viewingUser.membership_status || 'active'}
                </span>
              </div>
              <div className="flex justify-between items-start gap-3">
                <span className="text-slate-400 font-medium shrink-0">Portal Access:</span>
                <span className={`font-bold text-right break-words min-w-0 ${hasPortalAccess(viewingUser) ? (viewingUser.portal_access_status === 'suspended' ? 'text-rose-700' : viewingUser.portal_access_status === 'invited' ? 'text-amber-700' : 'text-emerald-700') : 'text-slate-500'}`}>
                  {hasPortalAccess(viewingUser)
                    ? viewingUser.portal_access_status === 'invited'
                      ? 'Invitation Pending (awaiting member setup)'
                      : viewingUser.portal_access_status === 'suspended' || viewingUser.status === 'suspended'
                      ? 'Suspended'
                      : 'Active'
                    : 'Directory Only'}
                </span>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setViewingUser(null)}
                className="sm:hidden w-full min-h-[44px] px-4 py-2.5 bg-slate-100 text-slate-700 font-bold rounded-xl text-xs hover:bg-slate-200 cursor-pointer text-center"
              >
                Close
              </button>
              {hasPortalAccess(viewingUser) && viewingUser.portal_access_status === 'invited' && viewingUser.membership_status !== 'archived' && (
                <button
                  type="button"
                  onClick={() => void handleResendInvite(viewingUser)}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2.5 sm:py-2 bg-amber-100 text-amber-900 font-extrabold rounded-xl text-xs hover:bg-amber-200 cursor-pointer text-center"
                >
                  Resend Invitation
                </button>
              )}
              <button
                type="button"
                onClick={() => { const u = viewingUser; setViewingUser(null); openEditModal(u); }}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2.5 sm:py-2 bg-indigo-600 text-white font-extrabold rounded-xl text-xs hover:bg-indigo-700 cursor-pointer text-center"
              >
                Edit Member Profile
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- PORTAL ACTIVATION INVITATION MODAL (ZERO PLAINTEXT PASSWORDS) --- */}
      {portalInviteModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-6 pt-6 sm:pt-20 pb-8 sm:pb-10 z-[100] overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 max-w-md w-full p-4 sm:p-6 shadow-2xl space-y-4 my-auto text-center">
            <div className="w-12 h-12 bg-emerald-100 text-emerald-700 rounded-2xl flex items-center justify-center mx-auto">
              <Key size={24} />
            </div>
            <div>
              <h3 className="text-lg font-black text-slate-900">
                {portalInviteModal.invite.delivery_method === 'email' ? 'Invitation Email Sent' : 'Portal Access Provisioned'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {portalInviteModal.invite.delivery_method === 'email' ? (
                  <>Supabase Auth sent an invitation email to <strong className="text-slate-800">{portalInviteModal.name}</strong>. They can use the email link to set their password.</>
                ) : (
                  <>Share this one-time activation link with <strong className="text-slate-800">{portalInviteModal.name}</strong> so they can set their own password (mock local development mode).</>
                )}
              </p>
            </div>

            <div className="p-3.5 sm:p-4 bg-slate-50 rounded-2xl border border-slate-200 text-left space-y-2 text-xs">
              <div>
                <span className="text-slate-400 font-bold block">Portal Email:</span>
                <span className="font-mono text-slate-800 font-bold break-all">{portalInviteModal.invite.email}</span>
              </div>
              {portalInviteModal.invite.delivery_method === 'email' ? (
                <p className="text-emerald-700 font-semibold">
                  The invitation was sent by email. Ask the member to check their inbox and spam folder.
                </p>
              ) : (
                <div>
                  <span className="text-slate-400 font-bold block">Activation Link:</span>
                  <span className="font-mono text-indigo-600 font-bold text-[11px] break-all">{portalInviteModal.invite.setupUrl}</span>
                </div>
              )}
            </div>

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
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
                    setTimeout(() => setCopiedInvite(false), 2000);
                  }}
                  className="w-full sm:w-auto sm:flex-1 min-h-[44px] sm:min-h-0 py-2.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-bold rounded-xl text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Copy size={14} />
                  <span>{copiedInvite ? 'Copied Activation Link!' : 'Copy Activation Link'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => { setPortalInviteModal(null); setCopiedInvite(false); }}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-0 py-2.5 px-5 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-xl text-xs cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- MEMBERSHIP ARCHIVE / RESTORE MODAL --- */}
      {lifecycleTarget && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-6 pt-6 sm:pt-20 pb-8 sm:pb-10 z-[105] overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 max-w-md w-full p-4 sm:p-6 shadow-2xl space-y-4 my-auto">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base sm:text-lg font-black text-slate-900">
                  {lifecycleNextStatus === 'archived' ? 'Archive Membership Record' : 'Restore Membership Record'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {lifecycleTarget.first_name} {lifecycleTarget.last_name} · Historical transfers and portal history remain intact.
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
                <div role="alert" className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl font-semibold flex items-start gap-2">
                  <AlertCircle size={16} className="shrink-0 mt-0.5" />
                  <span>{lifecycleError}</span>
                </div>
              )}

              <div>
                <label className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider block mb-1">
                  Reason *
                </label>
                <textarea
                  required
                  rows={3}
                  maxLength={500}
                  value={lifecycleReason}
                  onChange={(e) => setLifecycleReason(e.target.value)}
                  placeholder={lifecycleNextStatus === 'archived'
                    ? 'e.g. Relocated, merged duplicate directory record, or requested removal'
                    : 'e.g. Returned to active congregation'}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider block mb-1">
                  Effective Date
                </label>
                <input
                  type="date"
                  max={new Date().toISOString().slice(0, 10)}
                  value={lifecycleEffectiveDate}
                  onChange={(e) => setLifecycleEffectiveDate(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={lifecycleSaving}
                  onClick={() => setLifecycleTarget(null)}
                  className="w-full sm:w-auto min-h-[42px] sm:min-h-0 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={lifecycleSaving}
                  className={`w-full sm:w-auto min-h-[42px] sm:min-h-0 px-5 py-2 text-white font-black rounded-xl cursor-pointer disabled:opacity-60 ${
                    lifecycleNextStatus === 'archived' ? 'bg-amber-600 hover:bg-amber-700' : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {lifecycleSaving
                    ? 'Saving...'
                    : lifecycleNextStatus === 'archived'
                      ? 'Archive Record'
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

// --- Ministries & Teams Admin Tab ---

const optimizeSocialGroupImageFile = async (file: File): Promise<string> => {
  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowedTypes.includes(file.type)) {
    throw new Error('Please choose a JPG, PNG or WebP image.');
  }
  const MAX_DATA_URL_LEN = 1_350_000;
  if (typeof document !== 'undefined' && typeof Image !== 'undefined') {
    const objectUrl =
      typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(file)
        : '';
    try {
      if (objectUrl) {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Unable to read image dimensions.'));
          el.src = objectUrl;
        });
        const maxDim = 1280;
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
        const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, width, height);
          const webp = canvas.toDataURL('image/webp', 0.84);
          if (webp.startsWith('data:image/webp') && webp.length <= MAX_DATA_URL_LEN) return webp;
          const jpeg = canvas.toDataURL('image/jpeg', 0.82);
          if (jpeg.startsWith('data:image/jpeg') && jpeg.length <= MAX_DATA_URL_LEN) return jpeg;
        }
      }
    } finally {
      if (objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(objectUrl);
      }
    }
  }
  const raw = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('Unable to read the selected image.'));
    reader.onerror = () => reject(new Error('Unable to read the selected image.'));
    reader.readAsDataURL(file);
  });
  if (raw.length > MAX_DATA_URL_LEN) {
    throw new Error('Image is too large even after compression. Try a smaller JPG, PNG or WebP file.');
  }
  return raw;
};

const readSocialGroupImage = (file: File, onLoaded: (value: string) => void, onError: (message: string) => void) => {
  void optimizeSocialGroupImageFile(file)
    .then(onLoaded)
    .catch(err => onError(err instanceof Error ? err.message : 'Unable to process image.'));
};

const MinistriesAdminTab = ({ profile }: { profile?: Profile | null }) => {
  const [workspaceView, setWorkspaceView] = useState<'ministries' | 'cells'>('ministries');
  const [ministries, setMinistries] = useState<Ministry[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [ministryBranches, setMinistryBranches] = useState<ChurchBranch[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedType, setSelectedType] = useState<'All' | 'social_fellowship' | 'service_department'>('All');
  
  // Custom categories state
  const [customCategories, setCustomCategories] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('fc_custom_categories');
      return saved ? JSON.parse(saved) : ['Men', 'Women'];
    } catch {
      return ['Men', 'Women'];
    }
  });

  // Modals state
  const [showAddMinistryModal, setShowAddMinistryModal] = useState(false);
  const [editingMinistry, setEditingMinistry] = useState<Ministry | null>(null);

  // Inline temporal category creation state inside forms
  const [showInlineCategoryAdd, setShowInlineCategoryAdd] = useState(false);
  const [inlineCategoryInput, setInlineCategoryInput] = useState('');

  // Add Ministry Form state
  const [newMinistry, setNewMinistry] = useState({
    branch_id: profile?.branch_id || '',
    name: '',
    description: '',
    image_url: '',
    leader_name: '',
    leader_id: '',
    meeting_time: '',
    category: 'Worship',
    type: 'service_department' as 'social_fellowship' | 'service_department',
    roles: ['Department Team Lead', 'Volunteer Coordinator', 'Service Duty Member']
  });
  const [newRoleInput, setNewRoleInput] = useState('');

  // Edit Ministry Form state inside modal
  const [editRoleInput, setEditRoleInput] = useState('');

  // Department Detail Modal Sub-tab state
  const [detailModalTab, setDetailModalTab] = useState<'members' | 'leadership' | 'settings'>('members');

  // Department Roster management state inside modal
  const [deptRoster, setDeptRoster] = useState<any[]>([]);
  const [churchMembers, setChurchMembers] = useState<Profile[]>([]);
  const [selectedRosterMemberId, setSelectedRosterMemberId] = useState('');
  const [addMemberDutyInput, setAddMemberDutyInput] = useState('');
  const [editingRosterItem, setEditingRosterItem] = useState<any | null>(null);
  const [editRosterDutyInput, setEditRosterDutyInput] = useState('');
  const [editRosterRoleInput, setEditRosterRoleInput] = useState('');
  const [editRosterStatusInput, setEditRosterStatusInput] = useState<'active' | 'in_training' | 'on_leave'>('active');
  const [rosterNotice, setRosterNotice] = useState<string | null>(null);
  const [rosterSuccessNotice, setRosterSuccessNotice] = useState<string | null>(null);
  const [ministryFormError, setMinistryFormError] = useState<string | null>(null);
  const [rosterBusy, setRosterBusy] = useState(false);

  // Join requests review state
  const [allJoinRequests, setAllJoinRequests] = useState<MinistryJoinRequest[]>([]);
  const [adminJoinTab, setAdminJoinTab] = useState<'pending' | 'history'>('pending');
  const [adminReviewingReq, setAdminReviewingReq] = useState<{
    mode: 'approve' | 'decline';
    req: MinistryJoinRequest;
  } | null>(null);
  const [adminReviewRole, setAdminReviewRole] = useState('');
  const [adminReviewDuty, setAdminReviewDuty] = useState('');
  const [adminReviewStatus, setAdminReviewStatus] = useState<'active' | 'in_training' | 'on_leave'>('active');
  const [adminReviewNote, setAdminReviewNote] = useState('');
  const [adminReviewBusy, setAdminReviewBusy] = useState(false);

  const refreshAllJoinRequests = async () => {
    const requests = await fetchAllJoinRequests();
    setAllJoinRequests(requests);
    return requests;
  };

  const fetchMinistriesAndProfiles = async () => {
    try {
      const client: any = resolveMemberDataClient(supabase);
      const [minList, memberResult, branchRes] = await Promise.all([
        getMinistriesList(),
        getMembers(),
        client.from('church_branches').select('*').order('name', { ascending: true })
      ]);
      setMinistries(minList);
      const eligible = memberResult.filter(isMemberEligibleForRoster);
      setProfiles(eligible);
      setChurchMembers(eligible);
      if (branchRes?.data) {
        setMinistryBranches(branchRes.data as ChurchBranch[]);
      }
    } catch (error: any) {
      console.error('Unable to load ministry membership directory:', error);
      setRosterNotice(error?.message || 'Unable to load ministries and member directory.');
    }
  };

  useEffect(() => {
    fetchMinistriesAndProfiles();
    const syncJoinRequests = () => {
      refreshAllJoinRequests().catch(error => {
        setRosterNotice(error?.message || 'Unable to load ministry join requests.');
      });
    };
    syncJoinRequests();
    window.addEventListener(MINISTRY_JOIN_REQUESTS_UPDATED_EVENT, syncJoinRequests);
    window.addEventListener('storage', syncJoinRequests);
    return () => {
      window.removeEventListener(MINISTRY_JOIN_REQUESTS_UPDATED_EVENT, syncJoinRequests);
      window.removeEventListener('storage', syncJoinRequests);
    };
  }, []);

  useEffect(() => {
    if (!adminReviewingReq) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !adminReviewBusy) {
        setAdminReviewingReq(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [adminReviewingReq, adminReviewBusy]);

  const mapRosterEntries = (entries: Awaited<ReturnType<typeof getMinistryRoster>>) =>
    entries.map(entry => ({
      id: entry.id,
      membership_assignment_id: entry.id,
      member_id: entry.member_id,
      name: `${entry.member.first_name} ${entry.member.last_name}`,
      duty: entry.duty,
      email: entry.member.email || '',
      phone: entry.member.phone || '',
      avatar_url: entry.member.avatar_url || '',
      role: entry.role_title,
      status: entry.status
    }));

  const loadDeptRoster = async (ministry: Ministry) => {
    const persistedRoster = await getMinistryRoster(ministry.id);
    return mapRosterEntries(persistedRoster);
  };

  const syncMockMemberCount = (ministry: Ministry, nextCount: number) => {
    const updatedMin = { ...ministry, member_count: nextCount };
    setEditingMinistry(prev => (prev && prev.id === ministry.id ? updatedMin : prev));
    setMinistries(prev => prev.map(item => (item.id === ministry.id ? updatedMin : item)));
  };

  const handleOpenDepartmentDetail = async (
    m: Ministry,
    initialTab: 'members' | 'leadership' | 'settings' = 'members'
  ) => {
    setShowInlineCategoryAdd(false);
    setInlineCategoryInput('');
    setRosterNotice(null);
    setRosterSuccessNotice(null);
    setEditingRosterItem(null);
    setAdminJoinTab('pending');
    setDetailModalTab(initialTab);
    setEditingMinistry({ ...m });
    setDeptRoster([]);
    setSelectedRosterMemberId('');
    setAddMemberDutyInput('');
    try {
      await refreshAllJoinRequests();
      setDeptRoster(await loadDeptRoster(m));
    } catch (error: any) {
      console.error('Unable to load department membership roster:', error);
      setRosterNotice(error?.message || 'Unable to load this ministry roster. Please try again.');
    }
  };

  const handleAdminReopenJoinRequest = async (req: MinistryJoinRequest) => {
    try {
      await reopenMinistryJoinRequest(req.id, profile || null);
      await refreshAllJoinRequests();
      setAdminJoinTab('pending');
      setRosterSuccessNotice(`Re-opened ${req.applicant_name}'s join request for review.`);
    } catch (error: any) {
      setRosterNotice(error?.message || 'Could not re-open request.');
    }
  };

  const openEditAdminRosterItem = (mem: any) => {
    setEditingRosterItem(mem);
    setEditRosterRoleInput(mem.role || 'Team Member');
    setEditRosterDutyInput(mem.duty || 'Department Member');
    const st = String(mem.status || 'active').toLowerCase();
    setEditRosterStatusInput(
      st === 'in_training' || st === 'in training'
        ? 'in_training'
        : st === 'on_leave' || st === 'on leave'
        ? 'on_leave'
        : 'active'
    );
  };

  const handleAddAdminRosterMember = async () => {
    if (!editingMinistry || !selectedRosterMemberId) return;
    const chosen = churchMembers.find(member => member.id === selectedRosterMemberId);
    if (!chosen) return;

    setRosterNotice(null);
    setRosterSuccessNotice(null);

    if (!isMemberEligibleForRoster(chosen)) {
      setRosterNotice('Only active church members can be assigned to a ministry roster.');
      return;
    }
    if (!isMemberCompatibleWithMinistryBranch(chosen, editingMinistry)) {
      setRosterNotice('Selected member belongs to a different branch than this ministry.');
      return;
    }
    if (deptRoster.some(item => item.member_id === chosen.id)) {
      setRosterNotice(`${chosen.first_name} ${chosen.last_name} is already on this department's roster.`);
      return;
    }

    setRosterBusy(true);
    try {
      await addMinistryMember({
        ministry_id: editingMinistry.id,
        member_id: chosen.id,
        role_title: 'Team Member',
        duty: addMemberDutyInput.trim() || 'Department Member',
        status: 'active',
        created_by: profile?.id
      });
      const reloaded = await loadDeptRoster(editingMinistry);
      setDeptRoster(reloaded);
      await syncMockMemberCount(editingMinistry, reloaded.filter(item => ['active', 'on_leave', 'in_training'].includes(item.status)).length);
      window.dispatchEvent(new CustomEvent(MINISTRY_JOIN_REQUESTS_UPDATED_EVENT, { detail: { ministryId: editingMinistry.id } }));
      setSelectedRosterMemberId('');
      setAddMemberDutyInput('');
      setRosterSuccessNotice(`Added ${chosen.first_name} ${chosen.last_name} to the ${editingMinistry.name} roster.`);
    } catch (error: any) {
      setRosterNotice(error?.message || 'Unable to add member to the ministry roster.');
    } finally {
      setRosterBusy(false);
    }
  };

  const handleSaveAdminRosterEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRosterItem || !editingMinistry) return;
    if (!editingRosterItem.membership_assignment_id) {
      setRosterNotice('This assignment cannot be edited because it lacks a persisted roster ID.');
      return;
    }
    setRosterNotice(null);
    setRosterSuccessNotice(null);
    setRosterBusy(true);
    try {
      await updateMinistryMember(editingRosterItem.membership_assignment_id, {
        role_title: editRosterRoleInput.trim() || editingRosterItem.role || 'Team Member',
        duty: editRosterDutyInput.trim() || editingRosterItem.duty || 'Department Member',
        status: editRosterStatusInput
      });
      const reloaded = await loadDeptRoster(editingMinistry);
      setDeptRoster(reloaded);
      window.dispatchEvent(new CustomEvent(MINISTRY_JOIN_REQUESTS_UPDATED_EVENT, { detail: { ministryId: editingMinistry.id } }));
      setRosterSuccessNotice(`Updated role & service assignment for ${editingRosterItem.name}.`);
      setEditingRosterItem(null);
    } catch (error: any) {
      setRosterNotice(error?.message || 'Unable to update ministry assignment.');
    } finally {
      setRosterBusy(false);
    }
  };

  const handleRemoveAdminRosterMember = async (mem: any) => {
    if (!editingMinistry) return;
    if (!mem?.membership_assignment_id) {
      setRosterNotice('This assignment cannot be removed because it lacks a persisted roster ID.');
      return;
    }
    setRosterNotice(null);
    setRosterSuccessNotice(null);
    setRosterBusy(true);
    try {
      await removeMinistryMember(mem.membership_assignment_id);
      const reloaded = await loadDeptRoster(editingMinistry);
      setDeptRoster(reloaded);
      await syncMockMemberCount(editingMinistry, reloaded.filter(item => ['active', 'on_leave', 'in_training'].includes(item.status)).length);
      window.dispatchEvent(new CustomEvent(MINISTRY_JOIN_REQUESTS_UPDATED_EVENT, { detail: { ministryId: editingMinistry.id } }));
      setRosterSuccessNotice(`Removed ${mem.name} from the ${editingMinistry.name} roster.`);
    } catch (error: any) {
      setRosterNotice(error?.message || 'Unable to remove member from the ministry roster.');
    } finally {
      setRosterBusy(false);
    }
  };

  const handleSaveLeaderAppointment = async () => {
    if (!editingMinistry) return;
    setRosterNotice(null);
    setRosterSuccessNotice(null);
    if (!editingMinistry.leader_id) {
      setRosterNotice('Select an eligible congregation member before saving a leader appointment.');
      return;
    }
    const chosen = profiles.find(p => p.id === editingMinistry.leader_id);
    if (!chosen || !isMemberEligibleForRoster(chosen)) {
      setRosterNotice('Only active church members can be appointed as a ministry leader.');
      return;
    }
    if (!isMemberCompatibleWithMinistryBranch(chosen, editingMinistry)) {
      setRosterNotice('The selected leader belongs to a different branch than this ministry.');
      return;
    }

    setRosterBusy(true);
    try {
      let updatedMin = await updateMinistryDefinition(editingMinistry.id, {
        name: editingMinistry.name,
        description: editingMinistry.description || '',
        category: editingMinistry.category || 'General',
        meeting_time: editingMinistry.meeting_time || 'Weekly Gathering',
        type: editingMinistry.type || 'service_department',
        roles_and_responsibilities: editingMinistry.roles_and_responsibilities || [],
        leader_id: chosen.id
      });
      const reloaded = await loadDeptRoster(updatedMin);
      setDeptRoster(reloaded);
      setEditingMinistry(updatedMin);
      setMinistries(prev => prev.map(item => (item.id === updatedMin.id ? updatedMin : item)));
      window.dispatchEvent(new CustomEvent(MINISTRY_JOIN_REQUESTS_UPDATED_EVENT, { detail: { ministryId: updatedMin.id } }));
      setRosterSuccessNotice(`Appointed ${chosen.first_name} ${chosen.last_name} as Department Leader.`);
    } catch (error: any) {
      setRosterNotice(error?.message || 'Unable to save ministry leadership appointment.');
    } finally {
      setRosterBusy(false);
    }
  };

  const openAdminApproveJoinModal = (req: MinistryJoinRequest) => {
    const firstPreferred =
      req.preferred_roles.find(r => r && !r.toLowerCase().startsWith('open to')) || 'Team Member';
    setAdminReviewRole(firstPreferred);
    setAdminReviewDuty(req.availability || 'Sunday & Ministry Service Duty');
    setAdminReviewStatus('active');
    setAdminReviewNote('');
    setAdminReviewingReq({ mode: 'approve', req });
  };

  const openAdminDeclineJoinModal = (req: MinistryJoinRequest) => {
    setAdminReviewNote('');
    setAdminReviewingReq({ mode: 'decline', req });
  };

  const handleAdminConfirmJoinReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminReviewingReq) return;
    setAdminReviewBusy(true);
    setRosterNotice(null);
    setRosterSuccessNotice(null);
    try {
      if (adminReviewingReq.mode === 'approve') {
        const result = await approveMinistryJoinRequest({
          requestId: adminReviewingReq.req.id,
          reviewerProfile: profile || null,
          roleTitle: adminReviewRole,
          duty: adminReviewDuty,
          memberStatus: adminReviewStatus,
          reviewNote: adminReviewNote
        });
        if (editingMinistry) {
          const reloaded = await loadDeptRoster(editingMinistry);
          setDeptRoster(reloaded);
          await syncMockMemberCount(editingMinistry, reloaded.filter(item => ['active', 'on_leave', 'in_training'].includes(item.status)).length);
        }
        await refreshAllJoinRequests();
        setRosterSuccessNotice(
          `Approved ${adminReviewingReq.req.applicant_name} as ${result.request.assigned_role_title} and notified the applicant.`
        );
      } else {
        await declineMinistryJoinRequest({
          requestId: adminReviewingReq.req.id,
          reviewerProfile: profile || null,
          reviewNote: adminReviewNote
        });
        await refreshAllJoinRequests();
        setRosterSuccessNotice(
          `Updated join request for ${adminReviewingReq.req.applicant_name} and sent notification.`
        );
      }
      setAdminReviewingReq(null);
    } catch (error: any) {
      setRosterNotice(error?.message || 'Unable to process this join request right now.');
    } finally {
      setAdminReviewBusy(false);
    }
  };

  const defaultCategories = ['Worship', 'Youth', 'Children', 'Men', 'Women', 'Hospitality', 'Prayer', 'Production', 'Outreach'];
  // Combine default categories with custom categories uniquely
  const allCategories = Array.from(new Set([...defaultCategories, ...customCategories]));

  const handleSaveInlineCategory = (targetForm: 'add' | 'edit') => {
    const trimmed = inlineCategoryInput.trim();
    if (!trimmed) {
      setShowInlineCategoryAdd(false);
      return;
    }

    if (!allCategories.some(c => c.toLowerCase() === trimmed.toLowerCase())) {
      const updated = [...customCategories, trimmed];
      setCustomCategories(updated);
      try {
        localStorage.setItem('fc_custom_categories', JSON.stringify(updated));
      } catch (err) {
        console.warn("Could not save custom category", err);
      }
    }

    if (targetForm === 'add') {
      setNewMinistry(prev => ({ ...prev, category: trimmed }));
    } else if (targetForm === 'edit' && editingMinistry) {
      setEditingMinistry(prev => prev ? ({ ...prev, category: trimmed }) : null);
    }

    setInlineCategoryInput('');
    setShowInlineCategoryAdd(false);
  };

  const handleCreateMinistry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMinistry.name.trim()) return;
    setMinistryFormError(null);

    const targetBranchId = newMinistry.branch_id ? newMinistry.branch_id : null;
    const leaderProfile = profiles.find(p => p.id === newMinistry.leader_id);
    if (leaderProfile && !isMemberEligibleForRoster(leaderProfile)) {
      setMinistryFormError('Only active church members can be appointed as ministry leader.');
      return;
    }
    if (leaderProfile && targetBranchId && leaderProfile.branch_id !== targetBranchId) {
      setMinistryFormError('The selected leader must belong to the selected branch.');
      return;
    }

    try {
      const createdMinistry = await createMinistryDefinition({
        branch_id: targetBranchId,
        name: newMinistry.name.trim(),
        description: newMinistry.description.trim(),
        category: newMinistry.category,
        meeting_time: newMinistry.meeting_time.trim() || 'Weekly Gathering',
        type: newMinistry.type,
        roles_and_responsibilities: newMinistry.roles.length > 0 ? newMinistry.roles : ['Department Member'],
        leader_id: leaderProfile?.id || null
      });
      if (newMinistry.image_url.trim()) await setMinistryImageUrl(createdMinistry.id, newMinistry.image_url.trim());
      window.dispatchEvent(new CustomEvent(MINISTRY_JOIN_REQUESTS_UPDATED_EVENT));
      setShowAddMinistryModal(false);
      setNewMinistry({
        branch_id: profile?.branch_id || '',
        name: '',
        description: '',
        image_url: '',
        leader_name: '',
        leader_id: '',
        meeting_time: '',
        category: 'Worship',
        type: 'service_department',
        roles: ['Department Team Lead', 'Volunteer Coordinator', 'Service Duty Member']
      });
      setRosterSuccessNotice(`Created "${createdMinistry.name}".`);
      await fetchMinistriesAndProfiles();
    } catch (error: any) {
      setMinistryFormError(error?.message || 'Unable to create department.');
    }
  };

  const handleSaveMinistryEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMinistry) return;
    setRosterNotice(null);
    setRosterSuccessNotice(null);

    const leaderProfile = profiles.find(p => p.id === editingMinistry.leader_id);
    if (leaderProfile && !isMemberEligibleForRoster(leaderProfile)) {
      setRosterNotice('Only active church members can be appointed as ministry leader.');
      return;
    }
    if (leaderProfile && !isMemberCompatibleWithMinistryBranch(leaderProfile, editingMinistry)) {
      setRosterNotice('The selected leader belongs to a different branch than this ministry.');
      return;
    }

    const originalMinistry = ministries.find(item => item.id === editingMinistry.id);
    const nextImageUrl = (editingMinistry.image_url || '').trim() || null;
    const prevImageUrl = (originalMinistry?.image_url || '').trim() || null;

    try {
      let updatedMin = await updateMinistryDefinition(editingMinistry.id, {
        name: editingMinistry.name,
        description: editingMinistry.description || '',
        category: editingMinistry.category || 'General',
        meeting_time: editingMinistry.meeting_time || 'Weekly Gathering',
        type: editingMinistry.type || 'service_department',
        roles_and_responsibilities: editingMinistry.roles_and_responsibilities || [],
        leader_id: editingMinistry.leader_id || null
      });
      if (nextImageUrl !== prevImageUrl) {
        updatedMin = await setMinistryImageUrl(updatedMin.id, nextImageUrl);
      }
      window.dispatchEvent(new CustomEvent(MINISTRY_JOIN_REQUESTS_UPDATED_EVENT, { detail: { ministryId: editingMinistry.id } }));
      setMinistries(prev => prev.map(item => item.id === updatedMin.id ? updatedMin : item));
      setRosterSuccessNotice(`Saved changes to "${updatedMin.name}".`);
      setEditingMinistry(null);
    } catch (error: any) {
      setRosterNotice(error?.message || 'Unable to save department changes.');
    }
  };

  const handleDeleteMinistry = async (minId: string) => {
    if (!confirm('Archive this ministry? Its roster history will be retained.')) return;
    try {
      await archiveMinistryDefinition(minId);
      window.dispatchEvent(new CustomEvent(MINISTRY_JOIN_REQUESTS_UPDATED_EVENT, { detail: { ministryId: minId } }));
      setMinistries(prev => prev.filter(ministry => ministry.id !== minId));
      setEditingMinistry(null);
      setRosterSuccessNotice('Ministry archived. Its roster history has been retained.');
    } catch (error: any) {
      setRosterNotice(error?.message || 'Unable to archive department.');
    }
  };

  const handleAddRoleToEditing = () => {
    if (!editRoleInput.trim() || !editingMinistry) return;
    const currentRoles = editingMinistry.roles_and_responsibilities || [];
    setEditingMinistry({
      ...editingMinistry,
      roles_and_responsibilities: [...currentRoles, editRoleInput.trim()]
    });
    setEditRoleInput('');
  };

  const handleRemoveRoleFromEditing = (index: number) => {
    if (!editingMinistry) return;
    const currentRoles = editingMinistry.roles_and_responsibilities || [];
    setEditingMinistry({
      ...editingMinistry,
      roles_and_responsibilities: currentRoles.filter((_, i) => i !== index)
    });
  };

  const socialCount = ministries.filter(m => m.type === 'social_fellowship').length;
  const serviceCount = ministries.filter(m => (m.type || 'service_department') === 'service_department').length;
  const totalPendingJoinCount = allJoinRequests.filter(r => r.status === 'pending').length;

  const filteredMinistries = ministries.filter(m => {
    const matchesCat = selectedCategory === 'All' || m.category.toLowerCase() === selectedCategory.toLowerCase();
    const itemType = m.type || 'service_department';
    const matchesType = selectedType === 'All' || itemType === selectedType;
    return matchesCat && matchesType;
  });

  return (
    <div className="space-y-4 sm:space-y-6 min-w-0">
      {/* Workspace Switcher: Ministries & Service Teams vs Cells & Home Groups */}
      <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-2xl border border-slate-200/80">
        <button
          type="button"
          onClick={() => setWorkspaceView('ministries')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
            workspaceView === 'ministries'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Ministries &amp; Service Teams
        </button>
        <button
          type="button"
          onClick={() => setWorkspaceView('cells')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
            workspaceView === 'cells'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Cells &amp; Home Groups
        </button>
      </div>

      {workspaceView === 'cells' ? (
        <CellsManagementSection profile={profile} />
      ) : (
        <>
      {/* Header & Main Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5 sm:gap-4 bg-white p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs min-w-0">
        <div className="min-w-0">
          <div className="flex items-center flex-wrap gap-1.5 sm:gap-2 mb-1.5">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-100 text-indigo-800 flex items-center gap-1 shrink-0">
              <Building2 size={12} />
              {ministries.length} Groups Active
            </span>
            {totalPendingJoinCount > 0 && (
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
                {totalPendingJoinCount} Pending Join {totalPendingJoinCount === 1 ? 'Request' : 'Requests'}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            Differentiate Social Fellowships (Women&apos;s, Youth, Men&apos;s) from Service Departments (Media, Choir, Ushers), assign leaders, and manage team roles.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full md:w-auto shrink-0">
          {/* Category Dropdown Filter */}
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 px-3 sm:px-3.5 py-2.5 rounded-xl text-xs font-bold text-slate-700 shadow-2xs flex-1 md:flex-initial min-w-0 sm:min-w-[220px] min-h-[44px] sm:min-h-0">
            <Filter size={15} className="text-slate-400 shrink-0" />
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="bg-transparent font-bold text-xs text-slate-800 outline-none cursor-pointer w-full min-w-0 pr-1 truncate"
            >
              <option value="All">All Categories ({ministries.length})</option>
              {allCategories.map(cat => {
                const count = ministries.filter(m => m.category.toLowerCase() === cat.toLowerCase()).length;
                return (
                  <option key={cat} value={cat}>
                    {cat} ({count})
                  </option>
                );
              })}
            </select>
          </div>

          {/* Add Ministry Button - Strictly on the Right of Dropdown on sm+ */}
          <button 
            type="button"
            onClick={() => {
              setShowInlineCategoryAdd(false);
              setInlineCategoryInput('');
              setShowAddMinistryModal(true);
            }} 
            className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 sm:px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-100 transition-all cursor-pointer flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0"
          >
            <Plus size={16} />
            <span>Add Ministry</span>
          </button>
        </div>
      </div>

      {/* Ministry Type Segmented Filter Tabs - Single Row Layout */}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2 bg-slate-100/80 p-1.5 rounded-2xl border border-slate-200/80">
        <button
          type="button"
          onClick={() => setSelectedType('All')}
          className={`min-h-[42px] sm:min-h-0 px-1.5 sm:px-4 py-2 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 ${
            selectedType === 'All'
              ? 'bg-white text-slate-900 shadow-sm font-black'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
          }`}
        >
          <Building2 size={14} className={`shrink-0 ${selectedType === 'All' ? 'text-indigo-600' : 'text-slate-400'}`} />
          <span className="sm:hidden truncate tabular-nums">All ({ministries.length})</span>
          <span className="hidden sm:inline truncate tabular-nums">All Types ({ministries.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSelectedType('social_fellowship')}
          className={`min-h-[42px] sm:min-h-0 px-1.5 sm:px-4 py-2 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 ${
            selectedType === 'social_fellowship'
              ? 'bg-amber-600 text-white shadow-md shadow-amber-100 font-black'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
          }`}
        >
          <Users size={14} className={`shrink-0 ${selectedType === 'social_fellowship' ? 'text-white' : 'text-amber-600'}`} />
          <span className="sm:hidden truncate tabular-nums">Fellowships ({socialCount})</span>
          <span className="hidden sm:inline truncate tabular-nums">👥 Social Fellowships ({socialCount})</span>
        </button>

        <button
          type="button"
          onClick={() => setSelectedType('service_department')}
          className={`min-h-[42px] sm:min-h-0 px-1.5 sm:px-4 py-2 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 ${
            selectedType === 'service_department'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-100 font-black'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
          }`}
        >
          <Building2 size={14} className={`shrink-0 ${selectedType === 'service_department' ? 'text-white' : 'text-indigo-600'}`} />
          <span className="sm:hidden truncate tabular-nums">Teams ({serviceCount})</span>
          <span className="hidden sm:inline truncate tabular-nums">🛠️ Service Departments ({serviceCount})</span>
        </button>
      </div>

      {/* Top-level success/error feedback banner */}
      {!editingMinistry && rosterSuccessNotice && (
        <div role="status" className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl text-xs font-bold flex items-center justify-between gap-2">
          <span>{rosterSuccessNotice}</span>
          <button type="button" onClick={() => setRosterSuccessNotice(null)} className="text-emerald-700 hover:text-emerald-900 p-1 cursor-pointer">
            <X size={14} />
          </button>
        </div>
      )}
      {!editingMinistry && rosterNotice && (
        <div role="alert" className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl text-xs font-bold flex items-center justify-between gap-2">
          <span>{rosterNotice}</span>
          <button type="button" onClick={() => setRosterNotice(null)} className="text-rose-600 hover:text-rose-800 p-1 cursor-pointer">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Ministries Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3.5 sm:gap-5">
        {filteredMinistries.map((m) => {
          const leaderProfile = profiles.find(p => p.id === m.leader_id);
          const branchLabel = m.branch_id
            ? ministryBranches.find(b => b.id === m.branch_id)?.name || 'Branch Scoped'
            : 'Church-Wide (All Branches)';
          const rolesList = m.roles_and_responsibilities || [];
          const isSocial = m.type === 'social_fellowship';
          const deptPendingCount = allJoinRequests.filter(r =>
            r.status === 'pending' &&
            (r.ministry_id === m.id || r.ministry_name.trim().toLowerCase() === m.name.trim().toLowerCase())
          ).length;

          return (
            <div key={m.id} className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 p-4 sm:p-6 shadow-xs hover:shadow-md transition-all flex flex-col justify-between space-y-4 min-w-0">
              <div className="min-w-0">
                <div className="flex items-center justify-between mb-3 flex-wrap gap-1.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {/* Ministry Type Badge */}
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border flex items-center gap-1 ${
                      isSocial 
                        ? 'bg-amber-100 text-amber-900 border-amber-300' 
                        : 'bg-indigo-100 text-indigo-900 border-indigo-200'
                    }`}>
                      {isSocial ? '👥 Social Fellowship' : '🛠️ Service Department'}
                    </span>
                    {/* Category Tag */}
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-slate-100 text-slate-700 border border-slate-200">
                      {m.category}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {deptPendingCount > 0 && (
                      <span className="text-[10px] font-black text-amber-800 bg-amber-100 border border-amber-200 px-2 py-0.5 rounded-full tabular-nums">
                        {deptPendingCount} Pending
                      </span>
                    )}
                    <span className="text-xs font-extrabold text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-full tabular-nums">
                      {m.member_count} Servants
                    </span>
                  </div>
                </div>

                <h4 className="font-extrabold text-slate-900 text-base sm:text-lg mb-1 leading-snug break-words">{m.name}</h4>
                <p className="text-xs text-slate-500 leading-relaxed mb-4">{m.description}</p>

                {/* Assigned Leader Card */}
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 flex items-center gap-3 mb-4 min-w-0">
                  <div className="w-10 h-10 rounded-full overflow-hidden bg-indigo-100 border border-indigo-200 shrink-0">
                    <img 
                      src={leaderProfile?.avatar_url || `https://picsum.photos/seed/${m.id}/100/100`} 
                      alt="" 
                      className="w-full h-full object-cover" 
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="text-[9px] font-black uppercase text-indigo-600 tracking-wider block">Department Leader</span>
                    <p className="font-extrabold text-slate-900 text-xs truncate">{m.leader_name}</p>
                    <p className="text-[10px] text-slate-400 truncate">{m.meeting_time}</p>
                  </div>
                </div>

                {/* Department-Specific Governance Roles & Appointed Leaders */}
                {(() => {
                  const allCustomRoles = getCustomRoles();
                  const allAssignments = getRoleAssignments();
                  const deptRoles = allCustomRoles.filter(r => 
                    (r.ministry_name && r.ministry_name.toLowerCase().includes(m.name.toLowerCase())) || 
                    (r.ministry_name && m.name.toLowerCase().includes(r.ministry_name.toLowerCase())) ||
                    r.category.toLowerCase() === m.category.toLowerCase()
                  );
                  const deptAssignments = allAssignments.filter(a => 
                    (a.ministry_name && a.ministry_name.toLowerCase().includes(m.name.toLowerCase())) ||
                    (a.ministry_name && m.name.toLowerCase().includes(a.ministry_name.toLowerCase()))
                  );

                  return (
                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                        <span>Department Roles ({deptRoles.length})</span>
                        <Link 
                          to="/portal/admin?tab=roles" 
                          className="text-indigo-600 hover:text-indigo-800 font-extrabold cursor-pointer"
                        >
                          Manage Roles &rarr;
                        </Link>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {deptRoles.map((r) => {
                          const assigned = deptAssignments.filter(a => a.role_id === r.id);
                          return (
                            <div key={r.id} className="px-2.5 py-1 bg-indigo-50 border border-indigo-100 text-indigo-900 text-[10px] font-bold rounded-lg flex items-center gap-1.5 max-w-full">
                              <ShieldCheck size={11} className="text-indigo-600 shrink-0" />
                              <span className="truncate">{r.name}</span>
                              {assigned.length > 0 && (
                                <span className="px-1.5 py-0.2 bg-indigo-600 text-white rounded-full text-[9px] font-black shrink-0 tabular-nums">
                                  {assigned.length}
                                </span>
                              )}
                            </div>
                          );
                        })}
                        {deptRoles.length === 0 && (
                          <span className="text-[11px] text-slate-400 italic">No department-scoped roles defined yet.</span>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Card Footer Actions */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                <button 
                  type="button"
                  onClick={() => handleOpenDepartmentDetail(m, 'members')}
                  className="flex-1 min-h-[44px] sm:min-h-0 py-2.5 px-3 bg-indigo-50 hover:bg-indigo-600 hover:text-white text-indigo-700 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Eye size={14} />
                  <span className="truncate">
                    {deptPendingCount > 0 ? `Manage (${deptPendingCount} Pending)` : 'Manage Roster'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenDepartmentDetail(m, 'settings')}
                  title={`Edit ${m.name}`}
                  className="min-h-[44px] sm:min-h-0 px-3.5 py-2.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Edit size={14} />
                  <span>Edit</span>
                </button>
              </div>
              <div className="text-[11px] text-slate-400 font-semibold truncate">
                Scope: {branchLabel}
              </div>
            </div>
          );
        })}
      </div>

      {/* --- ADD NEW MINISTRY MODAL --- */}
      {showAddMinistryModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-start justify-center p-0 sm:p-6 sm:pt-20 sm:pb-10 z-[100] overflow-y-auto">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 max-w-lg w-full p-4 sm:p-6 shadow-2xl space-y-4 sm:my-auto max-h-[94vh] sm:max-h-none overflow-y-auto">
            <div className="flex justify-between items-center gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold shrink-0">
                  <Building2 size={18} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base sm:text-lg font-black text-slate-900 tracking-tight truncate">Add New Department / Team</h3>
                  <p className="text-[11px] text-slate-500 leading-snug">Create a new ministry group and assign a team leader.</p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => {
                  setMinistryFormError(null);
                  setShowAddMinistryModal(false);
                }} 
                aria-label="Close modal"
                className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <X size={20} />
              </button>
            </div>

            {ministryFormError && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-bold flex items-start justify-between gap-2">
                <span className="min-w-0 break-words">{ministryFormError}</span>
                <button type="button" onClick={() => setMinistryFormError(null)} className="text-rose-500 hover:text-rose-700 cursor-pointer shrink-0 p-0.5">
                  <X size={14} />
                </button>
              </div>
            )}

            <form onSubmit={handleCreateMinistry} className="space-y-4 text-xs">
              {/* Ministry Name & Category */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block mb-1">
                    Ministry Name *
                  </label>
                  <input 
                    type="text" 
                    required
                    placeholder="e.g. Media & Sound Engineering"
                    value={newMinistry.name}
                    onChange={(e) => setNewMinistry({ ...newMinistry, name: e.target.value })}
                    className="w-full min-w-0 min-h-[44px] sm:min-h-0 p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="min-w-0">
                  <label className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block mb-1">
                    Category *
                  </label>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <select 
                      value={newMinistry.category}
                      onChange={(e) => setNewMinistry({ ...newMinistry, category: e.target.value })}
                      className="w-full min-w-0 truncate min-h-[44px] sm:min-h-0 p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-indigo-700 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                    >
                      {allCategories.map(cat => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setShowInlineCategoryAdd(prev => !prev)}
                      title="Add Custom Category"
                      className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 px-3 py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold rounded-xl border border-indigo-200 flex items-center justify-center gap-1 shrink-0 cursor-pointer transition-all text-xs"
                    >
                      <Plus size={15} />
                      <span className="hidden sm:inline">New</span>
                    </button>
                  </div>

                  {/* Temporal Inline Category Input Field */}
                  {showInlineCategoryAdd && (
                    <div className="mt-2.5 p-2.5 bg-indigo-50/80 border border-indigo-200 rounded-xl space-y-2 animate-in fade-in duration-150">
                      <label className="text-[10px] font-extrabold uppercase text-indigo-900 tracking-wider block">
                        Create & Select New Category
                      </label>
                      <div className="flex gap-1.5 min-w-0">
                        <input
                          type="text"
                          placeholder="e.g. Senior Saints, Evangelism"
                          value={inlineCategoryInput}
                          onChange={(e) => setInlineCategoryInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveInlineCategory('add');
                            }
                          }}
                          className="flex-1 min-w-0 min-h-[40px] sm:min-h-0 p-2 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveInlineCategory('add')}
                          className="min-h-[40px] sm:min-h-0 px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg text-xs cursor-pointer shadow-xs whitespace-nowrap shrink-0"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setInlineCategoryInput('');
                            setShowInlineCategoryAdd(false);
                          }}
                          aria-label="Cancel new category"
                          className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 flex items-center justify-center p-2 bg-slate-200 hover:bg-slate-300 text-slate-600 font-bold rounded-lg text-xs cursor-pointer shrink-0"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Branch Scope Selection for New Ministry */}
              {ministryBranches.length > 0 && (
                <div className="min-w-0">
                  <label className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block mb-1">
                    Branch Scope
                  </label>
                  <select
                    value={newMinistry.branch_id}
                    onChange={(e) => setNewMinistry({ ...newMinistry, branch_id: e.target.value })}
                    className="w-full min-w-0 truncate min-h-[44px] sm:min-h-0 p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <option value="">Church-Wide (All Branches)</option>
                    {ministryBranches.map(b => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Ministry Classification Type */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <label className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block">
                  Ministry Group Type *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewMinistry({ ...newMinistry, type: 'social_fellowship' })}
                    className={`p-2.5 min-h-[48px] sm:min-h-0 rounded-xl border text-left flex items-center gap-2.5 transition-all cursor-pointer min-w-0 ${
                      newMinistry.type === 'social_fellowship'
                        ? 'bg-amber-50 border-amber-400 text-amber-950 font-black shadow-xs'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100 font-bold'
                    }`}
                  >
                    <Users size={16} className={`shrink-0 ${newMinistry.type === 'social_fellowship' ? 'text-amber-600' : 'text-slate-400'}`} />
                    <div className="min-w-0">
                      <span className="block text-xs">👥 Social Fellowship</span>
                      <span className="block text-[9px] text-slate-400 font-normal">Women&apos;s, Youth, Men&apos;s, Children&apos;s</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setNewMinistry({ ...newMinistry, type: 'service_department' })}
                    className={`p-2.5 min-h-[48px] sm:min-h-0 rounded-xl border text-left flex items-center gap-2.5 transition-all cursor-pointer min-w-0 ${
                      newMinistry.type === 'service_department'
                        ? 'bg-indigo-50 border-indigo-400 text-indigo-950 font-black shadow-xs'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100 font-bold'
                    }`}
                  >
                    <Building2 size={16} className={`shrink-0 ${newMinistry.type === 'service_department' ? 'text-indigo-600' : 'text-slate-400'}`} />
                    <div className="min-w-0">
                      <span className="block text-xs">🛠️ Service Department</span>
                      <span className="block text-[9px] text-slate-400 font-normal">Media, Choir, Ushers, Prayer, etc.</span>
                    </div>
                  </button>
                </div>
              </div>

              {/* Department Leader Selection */}
              <div className="min-w-0">
                <label className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block mb-1">
                  Department Leader (From Member Roster)
                </label>
                <select 
                  value={newMinistry.leader_id}
                  onChange={(e) => {
                    const chosen = profiles.find(p => p.id === e.target.value);
                    setNewMinistry({
                      ...newMinistry,
                      leader_id: e.target.value,
                      leader_name: chosen ? `${chosen.first_name} ${chosen.last_name}` : ''
                    });
                  }}
                  className="w-full min-w-0 truncate min-h-[44px] sm:min-h-0 p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                >
                  <option value="">-- Select Member from Congregation Roster --</option>
                  {profiles.filter(isMemberEligibleForRoster).map(p => (
                    <option key={p.id} value={p.id}>
                      {p.first_name} {p.last_name}{hasPortalAccess(p) ? ` (Portal enabled · ${p.primary_role.replace('_', ' ')})` : ' (Directory only)'}
                    </option>
                  ))}
                </select>

                <p className="text-[10px] text-slate-500 mt-1">
                  Leadership appointments must reference a congregation member. You can leave this blank and appoint a leader later.
                </p>
              </div>

              {/* Schedule & Description */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block mb-1">
                    Meeting Schedule
                  </label>
                  <input 
                    type="text" 
                    placeholder="e.g. Saturdays at 4:00 PM"
                    value={newMinistry.meeting_time}
                    onChange={(e) => setNewMinistry({ ...newMinistry, meeting_time: e.target.value })}
                    className="w-full min-w-0 min-h-[44px] sm:min-h-0 p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="min-w-0">
                  <label className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block mb-1">
                    Description
                  </label>
                  <input 
                    type="text" 
                    placeholder="Brief department mission statement..."
                    value={newMinistry.description}
                    onChange={(e) => setNewMinistry({ ...newMinistry, description: e.target.value })}
                    className="w-full min-w-0 min-h-[44px] sm:min-h-0 p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="min-w-0">
                <label className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block mb-1">Social group photograph URL (HTTPS)</label>
                <input type="text" placeholder="Optional HTTPS image URL" value={newMinistry.image_url} onChange={(e) => setNewMinistry({ ...newMinistry, image_url: e.target.value })} className="w-full min-w-0 min-h-[44px] p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500" />
                <label className="block text-xs font-bold text-slate-600 mt-2">Or upload a photograph (JPG, PNG, WebP · max 1 MB)</label>
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { const file = e.target.files?.[0]; if (file) readSocialGroupImage(file, value => setNewMinistry(current => ({ ...current, image_url: value })), setMinistryFormError); e.currentTarget.value = ''; }} className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-2 file:font-bold file:text-indigo-700" />
                {newMinistry.image_url.startsWith('data:image/') && <img src={newMinistry.image_url} alt="Social group upload preview" className="mt-2 h-24 w-36 rounded-lg object-cover border border-slate-200" />}
                <p className="text-[10px] text-slate-400 mt-1">Optional. Used as the public tile photograph for social fellowships.</p>
              </div>

              {/* Roles & Responsibilities Section */}
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-2 min-w-0">
                <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block">
                  Assign Roles & Responsibilities
                </span>

                <div className="flex gap-2 min-w-0">
                  <input 
                    type="text" 
                    placeholder="e.g. Section Leader, Sound Engineer"
                    value={newRoleInput}
                    onChange={(e) => setNewRoleInput(e.target.value)}
                    className="flex-1 min-w-0 min-h-[44px] sm:min-h-0 p-2.5 sm:p-2 bg-white border border-slate-200 rounded-xl text-xs outline-none"
                  />
                  <button 
                    type="button" 
                    onClick={() => {
                      if (newRoleInput.trim()) {
                        setNewMinistry({ ...newMinistry, roles: [...newMinistry.roles, newRoleInput.trim()] });
                        setNewRoleInput('');
                      }
                    }}
                    className="min-h-[44px] sm:min-h-0 px-3.5 sm:px-3 py-2 bg-indigo-50 text-indigo-700 font-bold rounded-xl text-xs hover:bg-indigo-100 cursor-pointer shrink-0"
                  >
                    Add
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {newMinistry.roles.map((r, i) => (
                    <span key={i} className="px-2.5 py-1 bg-white border border-slate-200 text-slate-800 text-[10px] font-extrabold rounded-lg flex items-center gap-1">
                      {r}
                      <button 
                        type="button" 
                        onClick={() => setNewMinistry({ ...newMinistry, roles: newMinistry.roles.filter((_, idx) => idx !== i) })}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer ml-1"
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2 pt-2 border-t border-slate-100">
                <button 
                  type="button" 
                  onClick={() => setShowAddMinistryModal(false)} 
                  className="min-h-[44px] sm:min-h-0 px-4 py-2.5 bg-slate-100 text-slate-700 font-bold rounded-xl hover:bg-slate-200 cursor-pointer flex items-center justify-center"
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  className="min-h-[44px] sm:min-h-0 px-4 sm:px-6 py-2.5 bg-indigo-600 text-white font-black rounded-xl hover:bg-indigo-700 shadow-md shadow-indigo-100 cursor-pointer flex items-center justify-center"
                >
                  Create Department
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- DEPARTMENT DETAILS, MEMBERS & LEADERSHIP DIALOG --- */}
      {editingMinistry && (() => {
        const editingMinistryAllReqs = allJoinRequests.filter(r =>
          r.ministry_id === editingMinistry.id ||
          r.ministry_name.trim().toLowerCase() === editingMinistry.name.trim().toLowerCase()
        );
        const editingMinistryPendingReqs = editingMinistryAllReqs.filter(r => r.status === 'pending');
        const editingMinistryHistoryReqs = editingMinistryAllReqs.filter(r => r.status !== 'pending');

        return (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-start justify-center p-0 sm:p-6 sm:pt-16 sm:pb-10 z-[100] overflow-y-auto">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 max-w-3xl w-full p-4 sm:p-8 shadow-2xl space-y-5 sm:space-y-6 sm:my-auto max-h-[94vh] sm:max-h-none overflow-y-auto relative">
            
            {/* Top-Right Close Button */}
            <button 
              type="button"
              onClick={() => setEditingMinistry(null)}
              aria-label="Close dialog"
              title="Close Department Detail"
              className="absolute top-3.5 right-3.5 sm:top-6 sm:right-6 w-10 h-10 sm:w-9 sm:h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-900 flex items-center justify-center transition-all cursor-pointer z-30 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <X size={20} />
            </button>

            {/* Dialog Header */}
            <div className="pb-3.5 sm:pb-4 border-b border-slate-100 pr-12">
              <div className="flex items-start sm:items-center gap-3 min-w-0">
                <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-indigo-600 text-white flex items-center justify-center font-black shadow-md shadow-indigo-100 shrink-0">
                  <Building2 size={20} className="sm:w-6 sm:h-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border flex items-center gap-1 ${
                      editingMinistry.type === 'social_fellowship'
                        ? 'bg-amber-100 text-amber-900 border-amber-300'
                        : 'bg-indigo-100 text-indigo-900 border-indigo-200'
                    }`}>
                      {editingMinistry.type === 'social_fellowship' ? '👥 Social Fellowship' : '🛠️ Service Department'}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-slate-100 text-slate-700 border border-slate-200">
                      {editingMinistry.category}
                    </span>
                    <span className="text-[11px] sm:text-xs text-slate-400 font-bold">• Grace Cathedral</span>
                  </div>
                  <h3 className="text-lg sm:text-2xl font-black text-slate-900 tracking-tight mt-1 sm:mt-0.5 break-words">{editingMinistry.name}</h3>
                </div>
              </div>
            </div>

            {/* Sub-tab Navigation Bar */}
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2 bg-slate-100/90 p-1.5 rounded-2xl border border-slate-200">
              <button
                type="button"
                onClick={() => setDetailModalTab('members')}
                className={`min-h-[42px] sm:min-h-0 py-2 px-1.5 sm:px-3 rounded-xl text-[11px] sm:text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 ${
                  detailModalTab === 'members'
                    ? 'bg-white text-indigo-950 shadow-sm font-black'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                <Users size={14} className={`shrink-0 sm:w-[15px] sm:h-[15px] ${detailModalTab === 'members' ? 'text-indigo-600' : 'text-slate-400'}`} />
                <span className="sm:hidden truncate tabular-nums">Members ({deptRoster.length})</span>
                <span className="hidden sm:inline truncate tabular-nums">👥 Department Members ({deptRoster.length})</span>
                {editingMinistryPendingReqs.length > 0 && (
                  <span className="px-1.5 py-0.5 bg-amber-500 text-white rounded-full text-[9px] font-black shrink-0 tabular-nums">
                    +{editingMinistryPendingReqs.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setDetailModalTab('leadership')}
                className={`min-h-[42px] sm:min-h-0 py-2 px-1.5 sm:px-3 rounded-xl text-[11px] sm:text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 ${
                  detailModalTab === 'leadership'
                    ? 'bg-white text-indigo-950 shadow-sm font-black'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                <ShieldCheck size={14} className={`shrink-0 sm:w-[15px] sm:h-[15px] ${detailModalTab === 'leadership' ? 'text-indigo-600' : 'text-slate-400'}`} />
                <span className="sm:hidden truncate">Leadership</span>
                <span className="hidden sm:inline truncate">👑 Leadership Structure</span>
              </button>

              <button
                type="button"
                onClick={() => setDetailModalTab('settings')}
                className={`min-h-[42px] sm:min-h-0 py-2 px-1.5 sm:px-3 rounded-xl text-[11px] sm:text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 ${
                  detailModalTab === 'settings'
                    ? 'bg-white text-indigo-950 shadow-sm font-black'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                <Settings size={14} className={`shrink-0 sm:w-[15px] sm:h-[15px] ${detailModalTab === 'settings' ? 'text-indigo-600' : 'text-slate-400'}`} />
                <span className="sm:hidden truncate">Settings</span>
                <span className="hidden sm:inline truncate">📌 Department Settings</span>
              </button>
            </div>

            {/* TAB 1: MEMBERS & ROSTER */}
            {detailModalTab === 'members' && (
              <div className="space-y-4 sm:space-y-5 animate-in fade-in duration-150 min-w-0">
                {/* Add Member Box */}
                <div className="p-3.5 sm:p-4 bg-indigo-50/70 border border-indigo-200/80 rounded-2xl space-y-3 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-xs font-extrabold text-indigo-950 flex items-center gap-1.5 min-w-0">
                      <UserPlus size={16} className="text-indigo-600 shrink-0" />
                      <span className="break-words">Add Member to {editingMinistry.name} Roster</span>
                    </span>
                    <span className="text-[10px] text-indigo-700 font-bold shrink-0">Pick from Congregation Roster</span>
                  </div>

                  {rosterSuccessNotice && (
                    <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-bold flex items-start justify-between gap-2">
                      <span className="min-w-0 break-words">{rosterSuccessNotice}</span>
                      <button type="button" onClick={() => setRosterSuccessNotice(null)} className="text-emerald-600 hover:text-emerald-800 cursor-pointer shrink-0 p-0.5">
                        <X size={14} />
                      </button>
                    </div>
                  )}

                  {rosterNotice && (
                    <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-bold flex items-start justify-between gap-2">
                      <span className="min-w-0 break-words">{rosterNotice}</span>
                      <button type="button" onClick={() => setRosterNotice(null)} className="text-rose-500 hover:text-rose-700 cursor-pointer shrink-0 p-0.5">
                        <X size={14} />
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="min-w-0">
                      <label className="text-[10px] font-bold text-slate-500 block mb-1">
                        Select Member from Church Directory *
                      </label>
                      <select
                        value={selectedRosterMemberId}
                        onChange={(e) => setSelectedRosterMemberId(e.target.value)}
                        className="w-full min-w-0 truncate min-h-[44px] sm:min-h-0 p-2.5 bg-white border border-indigo-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                      >
                        <option value="">-- Choose Member --</option>
                        {churchMembers
                          .filter(member =>
                            isMemberEligibleForRoster(member) &&
                            isMemberCompatibleWithMinistryBranch(member, editingMinistry) &&
                            !deptRoster.some(item => item.member_id === member.id)
                          )
                          .map(member => (
                            <option key={member.id} value={member.id}>
                              {member.first_name} {member.last_name}{hasPortalAccess(member) ? ` (Portal enabled · ${member.primary_role.replace('_', ' ')})` : ' (Directory only)'}
                            </option>
                          ))}
                      </select>
                    </div>

                    <div className="min-w-0">
                      <label className="text-[10px] font-bold text-slate-500 block mb-1">
                        Assigned Position / Service Duty *
                      </label>
                      <input 
                        type="text"
                        placeholder="e.g. Soprano Section Lead, Sound Engineer"
                        value={addMemberDutyInput}
                        onChange={(e) => setAddMemberDutyInput(e.target.value)}
                        className="w-full min-w-0 min-h-[44px] sm:min-h-0 p-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={handleAddAdminRosterMember}
                      disabled={!selectedRosterMemberId || rosterBusy}
                      className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-bold rounded-xl text-xs transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-sm"
                    >
                      <UserPlus size={14} />
                      <span>Add Member to Roster</span>
                    </button>
                  </div>
                </div>

                {/* Join Requests & Review Log */}
                {(editingMinistryPendingReqs.length > 0 || editingMinistryHistoryReqs.length > 0) && (
                  <div className="p-3.5 sm:p-4 bg-amber-50/70 border border-amber-200 rounded-2xl space-y-3 min-w-0">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-xs font-extrabold text-amber-950 uppercase tracking-wider flex items-center gap-1.5">
                          <Clock size={14} className="text-amber-600 shrink-0" />
                          Join Requests &amp; Review Log
                        </span>
                        <span className="text-[10px] font-bold text-amber-800 block">
                          Approve to appoint directly onto this department roster or audit past decisions
                        </span>
                      </div>
                      <div className="flex items-center gap-1 bg-white/80 p-1 rounded-xl border border-amber-200 self-start sm:self-auto shrink-0">
                        <button
                          type="button"
                          onClick={() => setAdminJoinTab('pending')}
                          className={`min-h-[34px] sm:min-h-0 px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                            adminJoinTab === 'pending'
                              ? 'bg-amber-600 text-white shadow-2xs'
                              : 'text-amber-900 hover:bg-amber-100'
                          }`}
                        >
                          Pending ({editingMinistryPendingReqs.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setAdminJoinTab('history')}
                          className={`min-h-[34px] sm:min-h-0 px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                            adminJoinTab === 'history'
                              ? 'bg-slate-800 text-white shadow-2xs'
                              : 'text-amber-900 hover:bg-amber-100'
                          }`}
                        >
                          History ({editingMinistryHistoryReqs.length})
                        </button>
                      </div>
                    </div>

                    {adminJoinTab === 'pending' ? (
                      editingMinistryPendingReqs.length === 0 ? (
                        <p className="text-[11px] text-amber-900/70 italic py-2 text-center">
                          No pending join requests right now.
                        </p>
                      ) : (
                        <div className="space-y-2.5 max-h-72 overflow-y-auto pr-0.5 sm:pr-1">
                          {editingMinistryPendingReqs.map(req => (
                            <div key={req.id} className="p-3 sm:p-3.5 bg-white rounded-2xl border border-amber-200/80 space-y-2 min-w-0">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <h5 className="font-extrabold text-slate-900 text-xs truncate">{req.applicant_name}</h5>
                                  <p className="text-[10px] text-slate-500 font-medium truncate">
                                    {[req.applicant_email, req.applicant_phone].filter(Boolean).join(' · ') || 'Church Member'} · {new Date(req.created_at).toLocaleDateString()}
                                  </p>
                                </div>
                                <div className="grid grid-cols-2 sm:flex items-center gap-2 sm:gap-1.5 w-full sm:w-auto shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => openAdminDeclineJoinModal(req)}
                                    className="min-h-[40px] sm:min-h-0 px-3 py-1.5 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 font-bold rounded-xl text-[11px] cursor-pointer transition-colors flex items-center justify-center"
                                  >
                                    Decline
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openAdminApproveJoinModal(req)}
                                    className="min-h-[40px] sm:min-h-0 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-[11px] cursor-pointer flex items-center justify-center gap-1 shadow-2xs transition-colors"
                                  >
                                    <Check size={13} />
                                    <span>Approve &amp; Appoint</span>
                                  </button>
                                </div>
                              </div>

                              <div className="text-[11px] text-slate-600">
                                <strong className="text-slate-800">Availability:</strong> {req.availability}
                              </div>

                              {req.preferred_roles.length > 0 && (
                                <div className="flex flex-wrap gap-1">
                                  {req.preferred_roles.map((rTag, i) => (
                                    <span key={i} className="px-2 py-0.5 bg-indigo-50 text-indigo-800 border border-indigo-100 rounded-md text-[10px] font-bold">
                                      {rTag}
                                    </span>
                                  ))}
                                </div>
                              )}

                              {req.note && (
                                <p className="text-[11px] text-slate-600 italic bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-100">
                                  &ldquo;{req.note}&rdquo;
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )
                    ) : editingMinistryHistoryReqs.length === 0 ? (
                      <p className="text-[11px] text-amber-900/70 italic py-2 text-center">
                        No processed join requests yet.
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                        {editingMinistryHistoryReqs.map(req => (
                          <div key={req.id} className="p-3 bg-white rounded-2xl border border-slate-200 space-y-1 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="font-extrabold text-slate-900">{req.applicant_name}</span>
                                <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-md ${
                                  req.status === 'approved'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : req.status === 'declined'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-slate-200 text-slate-700'
                                }`}>
                                  {req.status}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] text-slate-400">
                                  {req.reviewed_by_name || 'Member'} · {new Date(req.reviewed_at || req.updated_at || req.created_at).toLocaleDateString()}
                                </span>
                                {(req.status === 'declined' || req.status === 'withdrawn') && (
                                  <button
                                    type="button"
                                    onClick={() => handleAdminReopenJoinRequest(req)}
                                    className="px-2 py-0.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold rounded-md text-[10px] cursor-pointer"
                                  >
                                    Re-open
                                  </button>
                                )}
                              </div>
                            </div>
                            {req.assigned_role_title && (
                              <p className="text-[10px] font-bold text-emerald-700">
                                Appointed: {req.assigned_role_title} ({req.assigned_duty})
                              </p>
                            )}
                            {req.review_note && (
                              <p className="text-[10px] italic text-slate-600">&ldquo;{req.review_note}&rdquo;</p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Inline Edit Roster Assignment Form */}
                {editingRosterItem && (
                  <form onSubmit={handleSaveAdminRosterEdit} className="p-3.5 sm:p-4 bg-slate-50 border border-indigo-200 rounded-2xl space-y-3 text-xs min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-slate-900 truncate">
                        Edit Assignment: {editingRosterItem.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingRosterItem(null)}
                        aria-label="Close edit assignment"
                        className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
                      >
                        <X size={15} />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div className="min-w-0">
                        <label className="text-[10px] font-bold text-slate-500 block mb-1">Role Title</label>
                        <input
                          type="text"
                          required
                          value={editRosterRoleInput}
                          onChange={e => setEditRosterRoleInput(e.target.value)}
                          className="w-full min-w-0 min-h-[44px] sm:min-h-0 p-2.5 sm:p-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <div className="min-w-0">
                        <label className="text-[10px] font-bold text-slate-500 block mb-1">Service Duty</label>
                        <input
                          type="text"
                          required
                          value={editRosterDutyInput}
                          onChange={e => setEditRosterDutyInput(e.target.value)}
                          className="w-full min-w-0 min-h-[44px] sm:min-h-0 p-2.5 sm:p-2 bg-white border border-slate-200 rounded-xl font-medium text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <div className="min-w-0">
                        <label className="text-[10px] font-bold text-slate-500 block mb-1">Status</label>
                        <select
                          value={editRosterStatusInput}
                          onChange={e => setEditRosterStatusInput(e.target.value as 'active' | 'in_training' | 'on_leave')}
                          className="w-full min-w-0 truncate min-h-[44px] sm:min-h-0 p-2.5 sm:p-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                        >
                          <option value="active">Active</option>
                          <option value="in_training">In Training</option>
                          <option value="on_leave">On Leave</option>
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingRosterItem(null)}
                        className="min-h-[40px] sm:min-h-0 px-3 py-1.5 bg-white border border-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer flex items-center justify-center"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="min-h-[40px] sm:min-h-0 px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl cursor-pointer flex items-center justify-center"
                      >
                        Save Assignment
                      </button>
                    </div>
                  </form>
                )}

                {/* Member Roster List */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">
                      Department Servants &amp; Volunteers ({deptRoster.length})
                    </span>
                    <span className="text-[10px] text-slate-400 font-semibold">Active Roster</span>
                  </div>

                  {deptRoster.length === 0 ? (
                    <div className="p-8 text-center bg-slate-50 rounded-2xl border border-slate-200 text-slate-400 space-y-1">
                      <Users size={32} className="mx-auto text-slate-300" />
                      <p className="font-bold text-xs">No members added to this department roster yet.</p>
                      <p className="text-[10px]">Use the selection panel above to assign church members to this team.</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 max-h-80 overflow-y-auto pr-0.5 sm:pr-1">
                      {deptRoster.map((mem) => (
                        <div key={mem.id} className="p-3 bg-white rounded-2xl border border-slate-200 hover:border-indigo-200 transition-all flex items-center justify-between gap-2 sm:gap-3 shadow-2xs min-w-0">
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <div className="w-10 h-10 rounded-full overflow-hidden bg-indigo-100 border border-indigo-200 shrink-0">
                              <img src={mem.avatar_url || `https://picsum.photos/seed/${mem.id}/100/100`} alt="" className="w-full h-full object-cover" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <h5 className="font-bold text-slate-900 text-xs truncate">{mem.name}</h5>
                                {mem.status && mem.status !== 'active' && (
                                  <span className="px-1.5 py-0.5 bg-amber-100 text-amber-800 rounded text-[8px] font-black uppercase shrink-0">
                                    {String(mem.status).replace('_', ' ')}
                                  </span>
                                )}
                              </div>
                              <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded text-[9px] font-extrabold block max-w-full w-fit truncate mt-0.5">
                                {mem.role || 'Member'} · {mem.duty}
                              </span>
                              <p className="text-[10px] text-slate-400 truncate mt-0.5">{mem.email || mem.phone || 'Congregant'}</p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditAdminRosterItem(mem)}
                              title="Edit role, duty & status"
                              aria-label="Edit role, duty and status"
                              className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1.5 text-slate-400 hover:text-indigo-600 rounded-lg hover:bg-indigo-50 cursor-pointer transition-colors"
                            >
                              <Edit size={15} />
                            </button>
                            <button
                              type="button"
                              disabled={rosterBusy}
                              onClick={() => handleRemoveAdminRosterMember(mem)}
                              title="Remove member from department"
                              aria-label="Remove member from department"
                              className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 cursor-pointer transition-colors disabled:opacity-50"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: LEADERSHIP STRUCTURE */}
            {detailModalTab === 'leadership' && (
              <div className="space-y-4 sm:space-y-5 animate-in fade-in duration-150 min-w-0">
                {rosterSuccessNotice && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-bold flex items-start justify-between gap-2">
                    <span className="min-w-0 break-words">{rosterSuccessNotice}</span>
                    <button type="button" onClick={() => setRosterSuccessNotice(null)} className="text-emerald-600 hover:text-emerald-800 cursor-pointer shrink-0 p-0.5">
                      <X size={14} />
                    </button>
                  </div>
                )}

                {rosterNotice && (
                  <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-bold flex items-start justify-between gap-2">
                    <span className="min-w-0 break-words">{rosterNotice}</span>
                    <button type="button" onClick={() => setRosterNotice(null)} className="text-rose-500 hover:text-rose-700 cursor-pointer shrink-0 p-0.5">
                      <X size={14} />
                    </button>
                  </div>
                )}

                {/* Primary Leader Panel */}
                <div className="p-3.5 sm:p-4 bg-amber-50/80 border border-amber-200 rounded-2xl space-y-3 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-xs font-extrabold text-amber-950 flex items-center gap-1.5">
                      <Award size={18} className="text-amber-600 shrink-0" />
                      Primary Department Head / Leader
                    </span>
                    <span className="text-[10px] text-amber-800 font-bold shrink-0">Ministry Roster Appointment</span>
                  </div>

                  {(() => {
                    const lProfile = profiles.find(p => p.id === editingMinistry.leader_id);
                    return (
                      <div className="p-3 bg-white rounded-xl border border-amber-200 flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-full overflow-hidden bg-amber-100 border-2 border-amber-300 shrink-0">
                          <img src={lProfile?.avatar_url || `https://picsum.photos/seed/${editingMinistry.id}/100/100`} alt="" className="w-full h-full object-cover" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h4 className="font-extrabold text-slate-900 text-sm truncate">{editingMinistry.leader_name}</h4>
                          <p className="text-[10px] text-amber-800 font-semibold truncate">{editingMinistry.meeting_time}</p>
                          <p className="text-[10px] text-slate-400 truncate">{lProfile?.email || 'Appointed Head'}</p>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="space-y-2 pt-1 min-w-0">
                    <label className="text-[10px] font-bold text-amber-900 block">Reassign Primary Leader from Registered Members:</label>
                    <div className="flex flex-col sm:flex-row gap-2 min-w-0">
                      <select 
                        value={editingMinistry.leader_id || ''}
                        onChange={(e) => {
                          const chosen = profiles.find(p => p.id === e.target.value);
                          setEditingMinistry({
                            ...editingMinistry,
                            leader_id: e.target.value,
                            leader_name: chosen ? `${chosen.first_name} ${chosen.last_name}` : editingMinistry.leader_name
                          });
                        }}
                        className="w-full sm:flex-1 min-w-0 truncate min-h-[44px] sm:min-h-0 p-2.5 bg-white border border-amber-200 rounded-xl font-bold text-xs text-slate-900 outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
                      >
                        <option value="">-- Select Leader from Congregation --</option>
                        {profiles
                          .filter(p => isMemberEligibleForRoster(p) && isMemberCompatibleWithMinistryBranch(p, editingMinistry))
                          .map(p => (
                            <option key={p.id} value={p.id}>
                              {p.first_name} {p.last_name}{hasPortalAccess(p) ? ` (Portal enabled · ${p.primary_role.replace('_', ' ')})` : ' (Directory only)'}
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        disabled={!editingMinistry.leader_id || rosterBusy}
                        onClick={handleSaveLeaderAppointment}
                        className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2.5 bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 text-white font-bold rounded-xl text-xs transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center justify-center"
                      >
                        Save Leader Appointment
                      </button>
                    </div>
                    <p className="text-[11px] text-amber-900/90 leading-relaxed">
                      Ministry leadership appointments are saved on the ministry roster and do not grant system or portal permissions. Manage system access in Roles &amp; Permissions.
                    </p>
                  </div>
                </div>

                {/* Governance Roles & Appointed Leaders */}
                <div className="space-y-3 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                      <ShieldCheck size={16} className="text-indigo-600 shrink-0" />
                      <span>Department Governance Roles &amp; Appointed Officers</span>
                    </span>
                    <Link 
                      to="/portal/admin?tab=roles"
                      className="text-xs text-indigo-600 hover:underline font-extrabold shrink-0"
                    >
                      Manage Governance Roles &rarr;
                    </Link>
                  </div>

                  {(() => {
                    const allCustomRoles = getCustomRoles();
                    const allAssignments = getRoleAssignments();
                    const deptRoles = allCustomRoles.filter(r => 
                      (r.ministry_name && r.ministry_name.toLowerCase().includes(editingMinistry.name.toLowerCase())) || 
                      (r.ministry_name && editingMinistry.name.toLowerCase().includes(r.ministry_name.toLowerCase())) ||
                      r.category.toLowerCase() === editingMinistry.category.toLowerCase()
                    );

                    if (deptRoles.length === 0) {
                      return (
                        <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 text-center space-y-1">
                          <ShieldAlert size={24} className="mx-auto text-slate-300" />
                          <p className="text-xs font-bold text-slate-600">No custom governance roles linked to {editingMinistry.name} yet.</p>
                          <p className="text-[10px] text-slate-400">You can define custom roles with specific administrative permissions in the Roles & Governance tab.</p>
                        </div>
                      );
                    }

                    return (
                      <div className="space-y-2.5">
                        {deptRoles.map((r) => {
                          const assigned = allAssignments.filter(a => a.role_id === r.id);
                          return (
                            <div key={r.id} className="p-3 bg-white rounded-2xl border border-slate-200 space-y-2">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 font-extrabold text-[10px] rounded border border-indigo-100">
                                    {r.category}
                                  </span>
                                  <h5 className="font-extrabold text-slate-900 text-xs">{r.name}</h5>
                                </div>
                                <span className="text-[10px] font-bold text-slate-400">
                                  {assigned.length} Appointed
                                </span>
                              </div>

                              <p className="text-[11px] text-slate-500 leading-relaxed">{r.description}</p>

                              {assigned.length > 0 && (
                                <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-100">
                                  {assigned.map(a => (
                                    <span key={a.id} className="px-2.5 py-1 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg text-[10px] font-bold flex items-center gap-1">
                                      <CheckCircle2 size={12} className="text-emerald-600" />
                                      {a.member_name}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}

            {/* TAB 3: DEPARTMENT SETTINGS */}
            {detailModalTab === 'settings' && (
              <form onSubmit={handleSaveMinistryEdit} className="space-y-4 sm:space-y-5 text-xs animate-in fade-in duration-150 min-w-0">
                {rosterNotice && (
                  <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-bold flex items-start justify-between gap-2">
                    <span className="min-w-0 break-words">{rosterNotice}</span>
                    <button type="button" onClick={() => setRosterNotice(null)} className="text-rose-500 hover:text-rose-700 cursor-pointer shrink-0 p-0.5">
                      <X size={14} />
                    </button>
                  </div>
                )}
                {/* Title & Category */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="min-w-0">
                    <label className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block mb-1">
                      Department Title *
                    </label>
                    <input 
                      type="text" 
                      required
                      value={editingMinistry.name}
                      onChange={(e) => setEditingMinistry({ ...editingMinistry, name: e.target.value })}
                      className="w-full min-w-0 min-h-[44px] sm:min-h-0 p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block mb-1">
                      Category *
                    </label>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <select 
                        value={editingMinistry.category}
                        onChange={(e) => setEditingMinistry({ ...editingMinistry, category: e.target.value })}
                        className="w-full min-w-0 truncate min-h-[44px] sm:min-h-0 p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-indigo-700 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                      >
                        {allCategories.map(cat => (
                          <option key={cat} value={cat}>{cat}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => setShowInlineCategoryAdd(prev => !prev)}
                        title="Add Custom Category"
                        className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 px-3 py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold rounded-xl border border-indigo-200 flex items-center justify-center gap-1 shrink-0 cursor-pointer transition-all text-xs"
                      >
                        <Plus size={15} />
                        <span className="hidden sm:inline">New</span>
                      </button>
                    </div>

                    {showInlineCategoryAdd && (
                      <div className="mt-2.5 p-2.5 bg-indigo-50/80 border border-indigo-200 rounded-xl space-y-2">
                        <label className="text-[10px] font-extrabold uppercase text-indigo-900 tracking-wider block">
                          Create Custom Category
                        </label>
                        <div className="flex gap-1.5 min-w-0">
                          <input
                            type="text"
                            placeholder="e.g. Outreach, Missions"
                            value={inlineCategoryInput}
                            onChange={(e) => setInlineCategoryInput(e.target.value)}
                            className="flex-1 min-w-0 min-h-[40px] sm:min-h-0 p-2 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-900 outline-none"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveInlineCategory('edit')}
                            className="min-h-[40px] sm:min-h-0 px-3 py-2 bg-indigo-600 text-white font-bold rounded-lg text-xs shrink-0"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="min-w-0">
                  <label className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block mb-1">Social group photograph URL (HTTPS)</label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input type="text" placeholder="Optional HTTPS image URL" value={editingMinistry.image_url || ''} onChange={(e) => setEditingMinistry({ ...editingMinistry, image_url: e.target.value })} className="flex-1 min-w-0 min-h-[44px] p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500" />
                    {editingMinistry.image_url && (
                      <button
                        type="button"
                        onClick={() => setEditingMinistry({ ...editingMinistry, image_url: '' })}
                        className="min-h-[44px] px-3 py-2 bg-white border border-slate-200 hover:bg-rose-50 hover:text-rose-700 text-slate-600 font-bold rounded-xl text-xs cursor-pointer shrink-0"
                      >
                        Remove Photo
                      </button>
                    )}
                  </div>
                  <label className="block text-xs font-bold text-slate-600 mt-2">Or upload a photograph (JPG, PNG, WebP · auto-optimized)</label>
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { const file = e.target.files?.[0]; if (file) readSocialGroupImage(file, value => setEditingMinistry(current => current ? ({ ...current, image_url: value }) : current), setRosterNotice); e.currentTarget.value = ''; }} className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-2 file:font-bold file:text-indigo-700" />
                  {editingMinistry.image_url && <img src={editingMinistry.image_url} alt="Social group preview" className="mt-2 h-24 w-36 rounded-lg object-cover border border-slate-200" />}
                  <p className="text-[10px] text-slate-400 mt-1">Optional. Clear the field to use the default public tile photograph.</p>
                </div>

                {/* Group Type */}
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                  <label className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block">
                    Ministry Group Classification *
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingMinistry({ ...editingMinistry, type: 'social_fellowship' })}
                      className={`p-2.5 min-h-[48px] sm:min-h-0 rounded-xl border text-left flex items-center gap-2.5 transition-all cursor-pointer min-w-0 ${
                        editingMinistry.type === 'social_fellowship'
                          ? 'bg-amber-50 border-amber-400 text-amber-950 font-black shadow-xs'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100 font-bold'
                      }`}
                    >
                      <Users size={16} className={`shrink-0 ${editingMinistry.type === 'social_fellowship' ? 'text-amber-600' : 'text-slate-400'}`} />
                      <div className="min-w-0">
                        <span className="block text-xs font-bold">👥 Social Fellowship</span>
                        <span className="block text-[9px] text-slate-400">Demographic groups</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setEditingMinistry({ ...editingMinistry, type: 'service_department' })}
                      className={`p-2.5 min-h-[48px] sm:min-h-0 rounded-xl border text-left flex items-center gap-2.5 transition-all cursor-pointer min-w-0 ${
                        (editingMinistry.type || 'service_department') === 'service_department'
                          ? 'bg-indigo-50 border-indigo-400 text-indigo-950 font-black shadow-xs'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100 font-bold'
                      }`}
                    >
                      <Building2 size={16} className={`shrink-0 ${(editingMinistry.type || 'service_department') === 'service_department' ? 'text-indigo-600' : 'text-slate-400'}`} />
                      <div className="min-w-0">
                        <span className="block text-xs font-bold">🛠️ Service Department</span>
                        <span className="block text-[9px] text-slate-400">Volunteer service teams</span>
                      </div>
                    </button>
                  </div>
                </div>

                {/* Schedule & Roster Count */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="min-w-0">
                    <label className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block mb-1">
                      Meeting Schedule
                    </label>
                    <input 
                      type="text" 
                      value={editingMinistry.meeting_time}
                      onChange={(e) => setEditingMinistry({ ...editingMinistry, meeting_time: e.target.value })}
                      className="w-full min-w-0 min-h-[44px] sm:min-h-0 p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 outline-none"
                    />
                  </div>

                  <div className="min-w-0">
                    <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block mb-1">
                      Active Roster Servants
                    </span>
                    <div className="min-h-[44px] sm:min-h-0 p-2.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 tabular-nums">{editingMinistry.member_count || deptRoster.length} Servants</span>
                      <span className="text-[10px] text-slate-400">Synced from roster</span>
                    </div>
                  </div>
                </div>

                <div className="min-w-0">
                  <label className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block mb-1">
                    Department Objectives &amp; Mission
                  </label>
                  <textarea 
                    rows={2}
                    value={editingMinistry.description}
                    onChange={(e) => setEditingMinistry({ ...editingMinistry, description: e.target.value })}
                    className="w-full min-w-0 p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                {/* Responsibilities Editor */}
                <div className="p-3 sm:p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-xs font-extrabold text-slate-900">Department Positions &amp; Duties</span>
                    <span className="text-[10px] font-bold text-slate-400 tabular-nums">{(editingMinistry.roles_and_responsibilities || []).length} Defined</span>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2 min-w-0">
                    <input 
                      type="text" 
                      placeholder="Add position e.g. Sound Engineer, Soloist"
                      value={editRoleInput}
                      onChange={(e) => setEditRoleInput(e.target.value)}
                      className="flex-1 min-w-0 min-h-[44px] sm:min-h-0 p-2.5 sm:p-2 bg-white border border-slate-200 rounded-xl text-xs outline-none"
                    />
                    <button 
                      type="button"
                      onClick={handleAddRoleToEditing}
                      className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-3 py-2 bg-indigo-600 text-white font-bold rounded-xl text-xs shrink-0 cursor-pointer"
                    >
                      Add Position
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(editingMinistry.roles_and_responsibilities || []).map((role, idx) => (
                      <span key={idx} className="px-2.5 py-1 bg-white border border-slate-200 text-slate-800 text-[10px] font-bold rounded-lg flex items-center gap-1">
                        • {role}
                        <button 
                          type="button" 
                          onClick={() => handleRemoveRoleFromEditing(idx)}
                          className="text-slate-400 hover:text-rose-600 cursor-pointer ml-1"
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Save / Delete Controls */}
                <div className="pt-3 border-t border-slate-100 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-2">
                  <button
                    type="button"
                    onClick={() => handleDeleteMinistry(editingMinistry.id)}
                    className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-xl text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 size={14} />
                    <span>Delete Department</span>
                  </button>

                  <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => setEditingMinistry(null)}
                      className="min-h-[44px] sm:min-h-0 px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl hover:bg-slate-200 text-xs flex items-center justify-center cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="min-h-[44px] sm:min-h-0 px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-xl text-xs shadow-md shadow-indigo-100 cursor-pointer flex items-center justify-center"
                    >
                      Save Changes
                    </button>
                  </div>
                </div>
              </form>
            )}

          </div>
        </div>
        );
      })()}

      {/* --- ADMIN APPROVE / DECLINE JOIN REQUEST MODAL --- */}
      {adminReviewingReq && (
        <div
          className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm z-[120] flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget && !adminReviewBusy) {
              setAdminReviewingReq(null);
            }
          }}
        >
          <div className="bg-white rounded-t-3xl sm:rounded-3xl p-4 sm:p-7 max-w-lg w-full shadow-2xl border border-slate-200 space-y-4 sm:space-y-5 sm:my-auto max-h-[94vh] sm:max-h-[92vh] overflow-y-auto text-xs animate-in fade-in">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="min-w-0">
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                  adminReviewingReq.mode === 'approve'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-rose-100 text-rose-800'
                }`}>
                  {adminReviewingReq.mode === 'approve' ? 'Approve & Appoint to Roster' : 'Decline Join Request'}
                </span>
                <h3 className="text-base sm:text-lg font-black text-slate-900 mt-1 truncate">
                  {adminReviewingReq.req.applicant_name}
                </h3>
                <p className="text-[11px] text-slate-500 font-medium truncate">
                  {adminReviewingReq.req.ministry_name} · Submitted {new Date(adminReviewingReq.req.created_at).toLocaleDateString()}
                </p>
              </div>
              <button
                type="button"
                disabled={adminReviewBusy}
                onClick={() => setAdminReviewingReq(null)}
                aria-label="Close review dialog"
                className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full cursor-pointer shrink-0 disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-3 sm:p-3.5 bg-slate-50 rounded-2xl border border-slate-200 space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
                <span className="break-all"><strong className="text-slate-800">Email:</strong> {adminReviewingReq.req.applicant_email || '—'}</span>
                <span><strong className="text-slate-800">Phone:</strong> {adminReviewingReq.req.applicant_phone || '—'}</span>
              </div>
              <div className="text-[11px] text-slate-600">
                <strong className="text-slate-800">Availability:</strong> {adminReviewingReq.req.availability || 'Not specified'}
              </div>
              {adminReviewingReq.req.preferred_roles.length > 0 && (
                <div className="space-y-1">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block">
                    Preferred Roles {adminReviewingReq.mode === 'approve' ? '(click to select)' : ''}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {adminReviewingReq.req.preferred_roles.map((roleOpt, idx) => (
                      <button
                        key={idx}
                        type="button"
                        disabled={adminReviewingReq.mode !== 'approve'}
                        onClick={() => {
                          if (adminReviewingReq.mode === 'approve') {
                            setAdminReviewRole(roleOpt);
                          }
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                          adminReviewingReq.mode === 'approve' && adminReviewRole === roleOpt
                            ? 'bg-indigo-600 text-white border-indigo-600 cursor-pointer'
                            : 'bg-white text-slate-700 border-slate-200 ' + (adminReviewingReq.mode === 'approve' ? 'hover:border-indigo-300 cursor-pointer' : 'cursor-default')
                        }`}
                      >
                        {roleOpt}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {adminReviewingReq.req.note && (
                <p className="text-[11px] text-slate-600 italic bg-white p-2.5 rounded-xl border border-slate-200 break-words">
                  &ldquo;{adminReviewingReq.req.note}&rdquo;
                </p>
              )}
            </div>

            <form onSubmit={handleAdminConfirmJoinReview} className="space-y-4">
              {adminReviewingReq.mode === 'approve' && (
                <>
                  <div className="min-w-0">
                    <label className="font-extrabold text-slate-700 block mb-1">Appointed Team Role *</label>
                    <input
                      type="text"
                      required
                      value={adminReviewRole}
                      onChange={e => setAdminReviewRole(e.target.value)}
                      placeholder="e.g. Camera Operator, Soprano Vocalist"
                      className="w-full min-w-0 min-h-[44px] sm:min-h-0 p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    {(editingMinistry?.roles_and_responsibilities || []).length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {(editingMinistry?.roles_and_responsibilities || []).slice(0, 6).map((roleChip, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setAdminReviewRole(roleChip)}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer transition-colors ${
                              adminReviewRole === roleChip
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
                    <div className="min-w-0">
                      <label className="font-extrabold text-slate-700 block mb-1">Assigned Service Duty *</label>
                      <input
                        type="text"
                        required
                        value={adminReviewDuty}
                        onChange={e => setAdminReviewDuty(e.target.value)}
                        placeholder="e.g. Sunday 1st Service Camera"
                        className="w-full min-w-0 min-h-[44px] sm:min-h-0 p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="font-extrabold text-slate-700 block mb-1">Initial Roster Status</label>
                      <select
                        value={adminReviewStatus}
                        onChange={e => setAdminReviewStatus(e.target.value as 'active' | 'in_training' | 'on_leave')}
                        className="w-full min-w-0 truncate min-h-[44px] sm:min-h-0 p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                      >
                        <option value="active">Active Team Member</option>
                        <option value="in_training">In Training / Onboarding</option>
                        <option value="on_leave">On Leave</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              <div className="min-w-0">
                <label className="font-extrabold text-slate-700 block mb-1">
                  {adminReviewingReq.mode === 'approve'
                    ? 'Welcome / Onboarding Note (Optional)'
                    : 'Reason or Next-Step Note (Optional)'}
                </label>
                <textarea
                  rows={2}
                  value={adminReviewNote}
                  onChange={e => setAdminReviewNote(e.target.value)}
                  placeholder={
                    adminReviewingReq.mode === 'approve'
                      ? 'Welcome to the team! Rehearsal starts this Saturday at 4:00 PM.'
                      : 'Thank you for volunteering. Our onboarding cohort opens next month, or check out Hospitality.'
                  }
                  className="w-full min-w-0 p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                />
              </div>

              <div className="pt-2 border-t border-slate-100 grid grid-cols-2 sm:flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={adminReviewBusy}
                  onClick={() => setAdminReviewingReq(null)}
                  className="min-h-[44px] sm:min-h-0 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold rounded-xl cursor-pointer disabled:opacity-50 flex items-center justify-center"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adminReviewBusy}
                  className={`min-h-[44px] sm:min-h-0 px-4 sm:px-5 py-2.5 text-white font-extrabold rounded-xl shadow-xs cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60 ${
                    adminReviewingReq.mode === 'approve'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {adminReviewingReq.mode === 'approve' ? (
                    <>
                      <CheckCircle2 size={15} />
                      <span>{adminReviewBusy ? 'Appointing...' : 'Confirm & Add to Roster'}</span>
                    </>
                  ) : (
                    <>
                      <X size={15} />
                      <span>{adminReviewBusy ? 'Updating...' : 'Confirm Decline'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
};

// --- Financials Admin Tab ---

const FinancialsAdminTab = () => (
  <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 space-y-4">
    <div className="flex items-start gap-3">
      <div className="rounded-xl bg-indigo-50 p-3 text-indigo-700">
        <Landmark size={22} />
      </div>
      <div>
        <h2 className="text-lg font-black text-slate-900">Finance &amp; Treasury</h2>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">
          Tithes, offerings, receipts, payments, approvals and financial reports are managed in the
          canonical Finance Officer Console. This legacy giving screen has been retired to prevent
          transactions from being recorded outside the accounting journal workflow.
        </p>
      </div>
    </div>
    <Link
      to="/portal/finance?tab=ledger"
      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-slate-800"
    >
      <Landmark size={16} />
      Open Finance Officer Console
    </Link>
  </section>
);

const MultiTenantTab = () => {
  return (
    <div className="space-y-6">
      <div className="bg-indigo-50 border border-indigo-200 rounded-3xl p-6 sm:p-8">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-md">
            <Layers size={22} />
          </div>
          <div>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-200 text-indigo-900">
              Future Roadmap
            </span>
            <h2 className="text-2xl font-black text-indigo-950 mt-0.5">Multi-Tenant Campus Architecture</h2>
          </div>
        </div>

        <p className="text-sm text-indigo-900/80 leading-relaxed max-w-3xl mb-6">
          FaithConnect is currently configured in <strong>Single Church Mode</strong> for Grace Cathedral. All underlying schemas (`districts`, `church_branches`, `member_transfers`) are already fully implemented in the database engine. When your church plants new campuses or forms a regional district, you can activate multi-tenancy with zero downtime.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-indigo-100">
            <h4 className="font-bold text-slate-900 text-sm mb-1 flex items-center gap-2">
              <Church size={16} className="text-indigo-600" /> Multi-Campus Ready
            </h4>
            <p className="text-xs text-slate-500">Each branch maintains its own pastor, worker roster, and local service schedules.</p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-indigo-100">
            <h4 className="font-bold text-slate-900 text-sm mb-1 flex items-center gap-2">
              <MapIcon size={16} className="text-emerald-600" /> District Hierarchy
            </h4>
            <p className="text-xs text-slate-500">Bishops and District Overseers can monitor aggregate growth across cities and regions.</p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-indigo-100">
            <h4 className="font-bold text-slate-900 text-sm mb-1 flex items-center gap-2">
              <ArrowRightLeft size={16} className="text-amber-600" /> Seamless Transfers
            </h4>
            <p className="text-xs text-slate-500">Transfer members relocating between campuses with 1-click pastoral approval.</p>
          </div>
        </div>
      </div>
    </div>
  );
};

// --- Church Settings Tab ---

const ChurchSettingsTab = () => {
  const navigate = useNavigate();
  const [settingsTab, setSettingsTab] = useState<'profile' | 'channels'>('profile');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Scoped Payment-Channel Settings API state
  const [availableFinanceScopes, setAvailableFinanceScopes] = useState<FinanceScopeOption[]>([]);
  const [selectedFinanceScope, setSelectedFinanceScope] = useState<FinanceOwnershipScope | null>(null);
  const [financeScopeLoading, setFinanceScopeLoading] = useState(true);
  const [financeScopeError, setFinanceScopeError] = useState<string | null>(null);

  // Church Profile State
  const [profileData, setProfileData] = useState<ChurchProfile>(() => getChurchProfile());
  const [newServiceTime, setNewServiceTime] = useState('');

  useEffect(() => {
    if (isSupabaseMockMode) return;
    let cancelled = false;
    void syncChurchSettingsFromDatabase().then((profile) => {
      if (!cancelled && profile) setProfileData(profile);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const [showPresetLogoPicker, setShowPresetLogoPicker] = useState(false);
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoPreviewError, setLogoPreviewError] = useState(false);
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [profileGpsStatus, setProfileGpsStatus] = useState<{
    tone: 'success' | 'warning' | 'error';
    message: string;
    sourceLabel?: string;
    canFallbackNetwork?: boolean;
    policyBlocked?: boolean;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setFinanceScopeLoading(true);
    setFinanceScopeError(null);
    getMyFinanceScopes().then(result => {
      if (cancelled) return;
      if (result.error) {
        setAvailableFinanceScopes([]);
        setSelectedFinanceScope(null);
        setFinanceScopeError(result.error.message);
        return;
      }
      const scopes = result.data || [];
      setAvailableFinanceScopes(scopes);
      const selected = scopes[0];
      setSelectedFinanceScope(
        selected ? ({ type: selected.scope_type, id: selected.scope_id } as FinanceOwnershipScope) : null
      );
      if (!selected) {
        setFinanceScopeError('Your authenticated account has no authorized finance scope for payment-channel settings.');
      }
    }).finally(() => {
      if (!cancelled) setFinanceScopeLoading(false);
    });
    return () => { cancelled = true; };
  }, []);

  const showToast = (msg: string) => {
    setErrorMsg(null);
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 4000);
  };

  const showError = (msg: string) => {
    setToastMsg(null);
    setErrorMsg(msg);
    setTimeout(() => setErrorMsg(null), 5000);
  };

  const handleSaveChurchProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedLogo = (profileData.logo_url || '').trim();
    const sanitizedLogo = trimmedLogo ? sanitizeChurchLogoUrl(trimmedLogo) : '';
    if (trimmedLogo && !sanitizedLogo) {
      showError('Logo URL must start with https://, http://, /, or be an uploaded image.');
      return;
    }
    const rawWebsite = (profileData.website || '').trim();
    const normalizedWebsite =
      rawWebsite && !/^[a-z][a-z0-9+.-]*:\/\//i.test(rawWebsite)
        ? `https://${rawWebsite}`
        : rawWebsite;
    const normalizedRadius = normalizeGeofenceRadius(profileData.geofence_radius_meters);
    const updatedProfile: ChurchProfile = {
      ...profileData,
      logo_url: sanitizedLogo,
      website: normalizedWebsite,
      geofence_radius_meters: normalizedRadius
    };
    try {
      if (!isSupabaseMockMode) {
        await saveChurchProfileToDatabase(updatedProfile);
      }
      // Browser storage is only a local presentation cache / mock-mode store.
      saveChurchProfile(updatedProfile);
      setProfileData(updatedProfile);
      void syncChurchSettingsLogoToWebsiteCms(updatedProfile.logo_url);
      showToast(`Church Profile, GPS Location & Geofence Radius (${normalizedRadius} m) saved.`);
    } catch (err: any) {
      showError(err?.message || 'Unable to save church profile settings.');
    }
  };

  const handleLogoFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    setLogoUploading(true);
    try {
      const logoUrl = isSupabaseMockMode
        ? (await optimizeChurchLogoFile(file)).dataUrl
        : await uploadChurchBrandingLogo(file);
      const updatedProfile: ChurchProfile = {
        ...profileData,
        logo_url: logoUrl,
        geofence_radius_meters: normalizeGeofenceRadius(profileData.geofence_radius_meters)
      };
      if (!isSupabaseMockMode) {
        await saveChurchProfileToDatabase(updatedProfile);
      }
      saveChurchProfile(updatedProfile);
      setProfileData(updatedProfile);
      setLogoPreviewError(false);
      void syncChurchSettingsLogoToWebsiteCms(logoUrl);
      showToast('Church logo uploaded, saved, and synced.');
    } catch (err: any) {
      showError(err?.message || 'Unable to upload the selected church logo.');
    } finally {
      input.value = '';
      setLogoUploading(false);
    }
  };

  const handleGetCurrentGps = async () => {
    setGpsLoading(true);
    setProfileGpsStatus(null);
    try {
      const loc = await getCurrentGpsLocation();
      setProfileData(prev => ({
        ...prev,
        latitude: loc.lat,
        longitude: loc.lng
      }));
      if (loc.source === 'device') {
        const msg = loc.accuracy
          ? `Device GPS locked (±${loc.accuracy}m accuracy). Map preview updated.`
          : 'Acquired exact GPS coordinates from your device.';
        setProfileGpsStatus({
          tone: 'success',
          message: msg,
          sourceLabel: loc.accuracy ? `Device GPS (±${loc.accuracy}m)` : 'Device GPS'
        });
        showToast(msg);
      } else {
        const msg = loc.warning || 'Acquired approximate network location.';
        setProfileGpsStatus({
          tone: 'warning',
          message: msg,
          sourceLabel: 'Network Location'
        });
        showToast(msg);
      }
    } catch (err: any) {
      const isDeniedOrPolicy =
        err instanceof GpsAccessError &&
        (err.code === 'PERMISSION_DENIED' || err.code === 'POLICY_BLOCKED');
      const isPolicyBlocked = err instanceof GpsAccessError && err.code === 'POLICY_BLOCKED';
      const msg = err?.message || 'Could not retrieve device GPS coordinates.';
      setProfileGpsStatus({
        tone: 'error',
        message: msg,
        canFallbackNetwork: isDeniedOrPolicy || err instanceof GpsAccessError,
        policyBlocked: isPolicyBlocked
      });
      showError(msg);
    } finally {
      setGpsLoading(false);
    }
  };

  const handleProfileNetworkFallback = async () => {
    setGpsLoading(true);
    try {
      const loc = await getNetworkApproximateLocation();
      setProfileData(prev => ({ ...prev, latitude: loc.lat, longitude: loc.lng }));
      setProfileGpsStatus({
        tone: 'warning',
        message: loc.warning || 'Using approximate network (IP) location.',
        sourceLabel: 'Network Location'
      });
      showToast('Applied approximate network location. Verify the pin on the map.');
    } catch (err: any) {
      const msg = err?.message || 'Network location fallback failed.';
      setProfileGpsStatus({ tone: 'error', message: msg });
      showError(msg);
    } finally {
      setGpsLoading(false);
    }
  };

  const handleAddServiceTime = () => {
    if (!newServiceTime.trim()) return;
    setProfileData(prev => ({
      ...prev,
      service_times: [...prev.service_times, newServiceTime.trim()]
    }));
    setNewServiceTime('');
  };

  const handleRemoveServiceTime = (idx: number) => {
    setProfileData(prev => ({
      ...prev,
      service_times: prev.service_times.filter((_, i) => i !== idx)
    }));
  };

  const selectedScopeOption = availableFinanceScopes.find(
    item => item.scope_type === selectedFinanceScope?.type && item.scope_id === selectedFinanceScope?.id
  );
  const selectedScopeLabel = selectedScopeOption
    ? (selectedScopeOption.scope_type === 'church'
      ? 'Church-wide'
      : `${selectedScopeOption.scope_type === 'district' ? 'District' : 'Branch'} — ${selectedScopeOption.scope_name}`)
    : undefined;

  return (
    <div className="space-y-4 sm:space-y-6 min-w-0 w-full">
      {/* Settings Workspace Controls & Responsive Segmented Switcher */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-6 space-y-3.5 sm:space-y-5 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 min-w-0">
          <div className="min-w-0">
            <p className="text-xs sm:text-sm text-slate-500 max-w-2xl leading-relaxed">
              Manage church branding, sanctuary GPS coordinates, weekly worship schedules, and database-backed payment channels.
            </p>
          </div>

          {settingsTab === 'profile' && (
            <button
              type="submit"
              form="church-profile-settings-form"
              className="w-full sm:w-auto min-h-[44px] sm:min-h-[42px] px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs transition-colors cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              <Check size={16} />
              <span>Save Profile &amp; GPS</span>
            </button>
          )}
        </div>

        {/* Sub-Navigation Segmented Control */}
        <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1.5 rounded-xl text-xs font-bold">
          <button
            type="button"
            onClick={() => setSettingsTab('profile')}
            className={`min-h-[42px] sm:min-h-[40px] px-2 sm:px-3 py-2 rounded-lg transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap min-w-0 ${
              settingsTab === 'profile'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Church size={15} className={`shrink-0 ${settingsTab === 'profile' ? 'text-indigo-600' : ''}`} />
            <span className="truncate">Profile &amp; GPS</span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsTab('channels')}
            className={`min-h-[42px] sm:min-h-[40px] px-2 sm:px-3 py-2 rounded-lg transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap min-w-0 ${
              settingsTab === 'channels'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Landmark size={15} className={`shrink-0 ${settingsTab === 'channels' ? 'text-indigo-600' : ''}`} />
            <span className="sm:hidden truncate">Payment Channels</span>
            <span className="hidden sm:inline truncate">Payment Channels &amp; Funds</span>
          </button>
        </div>
      </div>

      {toastMsg && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-bold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            <span className="break-words">{toastMsg}</span>
          </div>
          <button type="button" onClick={() => setToastMsg(null)} className="text-emerald-700 hover:text-emerald-900 cursor-pointer p-1 shrink-0" aria-label="Dismiss message">
            <X size={15} />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-900 rounded-xl text-xs font-bold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle size={16} className="text-rose-600 shrink-0" />
            <span className="break-words">{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)} className="text-rose-700 hover:text-rose-900 cursor-pointer p-1 shrink-0" aria-label="Dismiss error">
            <X size={15} />
          </button>
        </div>
      )}

      {/* TAB 1: CHURCH PROFILE, LOGO & GPS (Responsive Mobile 1-Col -> Tablet 2-Col Side Cards -> Desktop 12-Col Split) */}
      {settingsTab === 'profile' && (
        <form id="church-profile-settings-form" onSubmit={handleSaveChurchProfile} className="space-y-4 sm:space-y-6 text-xs min-w-0">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-6 items-start">
            {/* LEFT PRIMARY COLUMN (7 cols on xl+): General Info + Branding */}
            <div className="xl:col-span-7 space-y-4 sm:space-y-6 min-w-0">
              {/* SECTION 1: CHURCH IDENTITY & ADDRESS */}
              <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-6 space-y-4 sm:space-y-5 min-w-0">
                <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
                  <Church className="text-indigo-600 shrink-0" size={19} />
                  <div className="min-w-0">
                    <h3 className="text-base font-black text-slate-900">Church General Information</h3>
                    <p className="text-xs text-slate-500">Header branding, leadership contact details, and physical sanctuary address.</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                  <div className="min-w-0">
                    <label className="font-bold text-slate-700 block mb-1.5">Main Header Title *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. FaithConnect"
                      value={profileData.main_title || ''}
                      onChange={e => setProfileData(prev => ({ ...prev, main_title: e.target.value }))}
                      className="w-full min-w-0 min-h-[44px] sm:min-h-[42px] px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs font-bold text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
                    />
                    <span className="text-[11px] text-slate-400 mt-1 block">Displayed in the portal navigation header</span>
                  </div>

                  <div className="min-w-0">
                    <label className="font-bold text-slate-700 block mb-1.5">Subtle Subtitle Title *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Grace Cathedral"
                      value={profileData.subtle_title || ''}
                      onChange={e => setProfileData(prev => ({ ...prev, subtle_title: e.target.value }))}
                      className="w-full min-w-0 min-h-[44px] sm:min-h-[42px] px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs font-bold text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
                    />
                    <span className="text-[11px] text-slate-400 mt-1 block">Campus or cathedral tagline under main title</span>
                  </div>

                  <div className="sm:col-span-2 min-w-0">
                    <label className="font-bold text-slate-700 block mb-1.5">Full Church Legal Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. FaithConnect Grace Cathedral"
                      value={profileData.name}
                      onChange={e => setProfileData(prev => ({ ...prev, name: e.target.value }))}
                      className="w-full min-w-0 min-h-[44px] sm:min-h-[42px] px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs font-bold text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="font-bold text-slate-700 block mb-1.5">Senior Pastor(s) / Lead Minister *</label>
                    <input
                      type="text"
                      required
                      value={profileData.senior_pastor}
                      onChange={e => setProfileData(prev => ({ ...prev, senior_pastor: e.target.value }))}
                      className="w-full min-w-0 min-h-[44px] sm:min-h-[42px] px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs font-bold text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="font-bold text-slate-700 block mb-1.5">Contact Phone *</label>
                    <input
                      type="text"
                      required
                      value={profileData.phone}
                      onChange={e => setProfileData(prev => ({ ...prev, phone: e.target.value }))}
                      className="w-full min-w-0 min-h-[44px] sm:min-h-[42px] px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs font-bold text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none tabular-nums"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="font-bold text-slate-700 block mb-1.5">Contact Email *</label>
                    <input
                      type="email"
                      required
                      value={profileData.email}
                      onChange={e => setProfileData(prev => ({ ...prev, email: e.target.value }))}
                      className="w-full min-w-0 min-h-[44px] sm:min-h-[42px] px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs font-mono text-slate-900 font-bold focus:bg-white focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="font-bold text-slate-700 block mb-1.5">Website URL</label>
                    <input
                      type="text"
                      value={profileData.website || ''}
                      onChange={e => setProfileData(prev => ({ ...prev, website: e.target.value }))}
                      placeholder="https://faithconnect.church"
                      className="w-full min-w-0 min-h-[44px] sm:min-h-[42px] px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs font-mono text-slate-800 focus:bg-white focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2 min-w-0">
                    <label className="font-bold text-slate-700 block mb-1.5">Physical Address *</label>
                    <input
                      type="text"
                      required
                      value={profileData.address}
                      onChange={e => setProfileData(prev => ({ ...prev, address: e.target.value }))}
                      className="w-full min-w-0 min-h-[44px] sm:min-h-[42px] px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs font-medium text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="font-bold text-slate-700 block mb-1.5">City *</label>
                    <input
                      type="text"
                      required
                      value={profileData.city}
                      onChange={e => setProfileData(prev => ({ ...prev, city: e.target.value }))}
                      className="w-full min-w-0 min-h-[44px] sm:min-h-[42px] px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs font-bold text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="font-bold text-slate-700 block mb-1.5">State / Region / Country *</label>
                    <input
                      type="text"
                      required
                      value={profileData.state_country}
                      onChange={e => setProfileData(prev => ({ ...prev, state_country: e.target.value }))}
                      className="w-full min-w-0 min-h-[44px] sm:min-h-[42px] px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs font-bold text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2 min-w-0">
                    <label className="font-bold text-slate-700 block mb-1.5">Mission Statement / Vision</label>
                    <textarea
                      rows={2}
                      value={profileData.mission_statement || ''}
                      onChange={e => setProfileData(prev => ({ ...prev, mission_statement: e.target.value }))}
                      placeholder="Empowering believer communities, promoting transformation..."
                      className="w-full min-w-0 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs text-slate-800 focus:bg-white focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* SECTION 2: LOGO & CHURCH BRANDING THEME */}
              <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-6 space-y-5 sm:space-y-6 min-w-0">
                <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
                  <Palette className="text-indigo-600 shrink-0" size={19} />
                  <div className="min-w-0">
                    <h3 className="text-base font-black text-slate-900">Church Logo &amp; Theme Branding</h3>
                    <p className="text-xs text-slate-500">Upload emblem logo and configure primary and secondary portal brand colors.</p>
                  </div>
                </div>

                {/* Logo Upload & Picker */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 sm:gap-5 pb-5 border-b border-slate-100">
                  <div className="relative shrink-0">
                    <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-slate-50 border border-slate-200 overflow-hidden flex items-center justify-center text-slate-400">
                      {profileData.logo_url && !logoPreviewError ? (
                        <img
                          src={profileData.logo_url}
                          alt="Church Logo"
                          className="w-full h-full object-cover"
                          onLoad={() => setLogoPreviewError(false)}
                          onError={() => setLogoPreviewError(true)}
                        />
                      ) : (
                        <Church size={34} />
                      )}
                    </div>
                    {profileData.logo_url && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileData(prev => ({ ...prev, logo_url: '' }));
                          setLogoPreviewError(false);
                        }}
                        className="absolute -top-2 -right-2 w-8 h-8 sm:w-7 sm:h-7 bg-rose-600 text-white rounded-full flex items-center justify-center hover:bg-rose-700 shadow-xs cursor-pointer"
                        title="Remove Logo"
                        aria-label="Remove Logo"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>

                  <div className="space-y-3 flex-1 w-full min-w-0">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1.5">Logo Image URL</label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          placeholder="https://..."
                          value={profileData.logo_url}
                          onChange={e => {
                            setLogoPreviewError(false);
                            setProfileData(prev => ({ ...prev, logo_url: e.target.value }));
                          }}
                          className="flex-1 min-w-0 min-h-[44px] sm:min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-sm sm:text-xs text-slate-800 focus:bg-white focus:border-indigo-500 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPresetLogoPicker(!showPresetLogoPicker)}
                          className="min-h-[44px] sm:min-h-[40px] px-3.5 py-2 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-xl font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center justify-center"
                        >
                          {showPresetLogoPicker ? 'Hide Presets' : 'Preset Logos'}
                        </button>
                      </div>
                      {logoPreviewError && profileData.logo_url && (
                        <p className="mt-1 text-[11px] font-semibold text-rose-600">
                          Unable to preview image from this URL. Verify the address or upload a file below.
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 sm:gap-3">
                      <input
                        ref={logoFileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/*"
                        onChange={handleLogoFileUpload}
                        className="sr-only"
                        aria-label="Upload church logo file"
                      />
                      <button
                        type="button"
                        disabled={logoUploading}
                        onClick={() => logoFileInputRef.current?.click()}
                        className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold rounded-xl transition-colors cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap"
                      >
                        <Upload size={14} />
                        <span>{logoUploading ? 'Processing Logo...' : 'Upload Logo File'}</span>
                      </button>
                      <span className="text-[11px] text-slate-500">PNG, JPG, SVG or WEBP up to 10MB (auto-optimized)</span>
                    </div>

                    {showPresetLogoPicker && (
                      <div className="pt-3 border-t border-slate-100 space-y-2">
                        <span className="font-bold text-slate-700 block text-[11px]">Choose from Preset Church Logos:</span>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {PRESET_CHURCH_LOGOS.map((preset, i) => {
                            const isSelected = profileData.logo_url === preset.url;
                            return (
                              <button
                                key={i}
                                type="button"
                                onClick={() => {
                                  setLogoPreviewError(false);
                                  setProfileData(prev => ({ ...prev, logo_url: preset.url }));
                                  setShowPresetLogoPicker(false);
                                  showToast(`Selected "${preset.name}" logo. Save profile settings to publish.`);
                                }}
                                className={`p-2.5 rounded-xl border transition-colors flex flex-col items-center gap-1.5 cursor-pointer min-w-0 ${
                                  isSelected
                                    ? 'bg-indigo-50/60 border-indigo-600 ring-1 ring-indigo-600'
                                    : 'bg-slate-50 border-slate-200 hover:border-indigo-500 hover:bg-indigo-50/40'
                                }`}
                              >
                                <img src={preset.url} alt={preset.name} className="w-10 h-10 rounded-lg object-cover" />
                                <span className="text-[11px] font-bold text-slate-700 text-center truncate w-full">{preset.name}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Portal Theme Primary & Secondary Colors */}
                <div className="space-y-4">
                  <div>
                    <h4 className="font-extrabold text-slate-900 text-xs">Portal Brand Theme Colors</h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">Pick custom hex colors or apply a preset palette across buttons and accents.</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <label className="font-bold text-slate-700 text-xs">Primary Accent Color *</label>
                        <span className="font-mono text-[11px] font-bold text-slate-500 uppercase tabular-nums shrink-0">{profileData.primary_color || '#4f46e5'}</span>
                      </div>
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="color"
                          value={profileData.primary_color || '#4f46e5'}
                          onChange={e => setProfileData(prev => ({ ...prev, primary_color: e.target.value }))}
                          className="w-11 h-11 sm:h-10 rounded-lg cursor-pointer border border-slate-200 bg-white p-0.5 shrink-0"
                        />
                        <input
                          type="text"
                          value={profileData.primary_color || '#4f46e5'}
                          onChange={e => setProfileData(prev => ({ ...prev, primary_color: e.target.value }))}
                          placeholder="#4f46e5"
                          className="flex-1 min-w-0 min-h-[44px] sm:min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold text-sm sm:text-xs focus:bg-white focus:border-indigo-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <label className="font-bold text-slate-700 text-xs">Secondary Accent Color *</label>
                        <span className="font-mono text-[11px] font-bold text-slate-500 uppercase tabular-nums shrink-0">{profileData.secondary_color || '#10b981'}</span>
                      </div>
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="color"
                          value={profileData.secondary_color || '#10b981'}
                          onChange={e => setProfileData(prev => ({ ...prev, secondary_color: e.target.value }))}
                          className="w-11 h-11 sm:h-10 rounded-lg cursor-pointer border border-slate-200 bg-white p-0.5 shrink-0"
                        />
                        <input
                          type="text"
                          value={profileData.secondary_color || '#10b981'}
                          onChange={e => setProfileData(prev => ({ ...prev, secondary_color: e.target.value }))}
                          placeholder="#10b981"
                          className="flex-1 min-w-0 min-h-[44px] sm:min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold text-sm sm:text-xs focus:bg-white focus:border-indigo-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Preset Theme Palettes */}
                  <div className="space-y-2 pt-1">
                    <span className="font-bold text-slate-700 block text-[11px]">Preset Portal Color Palettes:</span>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                      {PRESET_COLOR_THEMES.map((theme, idx) => {
                        const isSelected =
                          (profileData.primary_color || '').toLowerCase() === theme.primary.toLowerCase() &&
                          (profileData.secondary_color || '').toLowerCase() === theme.secondary.toLowerCase();
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              setProfileData(prev => ({
                                ...prev,
                                primary_color: theme.primary,
                                secondary_color: theme.secondary
                              }));
                              showToast(`Applied "${theme.name}" theme palette.`);
                            }}
                            className={`p-2.5 rounded-xl border transition-colors text-left flex flex-col gap-1.5 cursor-pointer min-w-0 ${
                              isSelected
                                ? 'bg-indigo-50/50 border-indigo-600 ring-1 ring-indigo-600'
                                : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              <span className="w-4 h-4 rounded-md border border-black/10 shrink-0" style={{ backgroundColor: theme.primary }} />
                              <span className="w-4 h-4 rounded-md border border-black/10 shrink-0" style={{ backgroundColor: theme.secondary }} />
                            </div>
                            <span className="text-[11px] font-bold text-slate-800 leading-tight truncate w-full">{theme.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Live Theme & Brand Preview Strip */}
                  <div className="p-3.5 sm:p-4 bg-slate-900 rounded-xl text-white space-y-3 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-white/10 overflow-hidden flex items-center justify-center shrink-0 text-[10px] font-black">
                          {profileData.logo_url ? (
                            <img src={profileData.logo_url} alt="Preview" className="w-full h-full object-cover" />
                          ) : (
                            'FC'
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-black text-white truncate leading-tight">{profileData.main_title || 'FaithConnect'}</p>
                          <p className="text-[10px] text-slate-400 truncate leading-tight">{profileData.subtle_title || 'Grace Cathedral'}</p>
                        </div>
                      </div>
                      <span className="text-[11px] font-mono text-slate-400 tabular-nums truncate">
                        {profileData.primary_color || '#4f46e5'} / {profileData.secondary_color || '#10b981'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                      <button
                        type="button"
                        className="px-3.5 py-2 rounded-lg font-bold text-white text-xs whitespace-nowrap"
                        style={{ backgroundColor: profileData.primary_color || '#4f46e5' }}
                      >
                        Primary Button
                      </button>
                      <button
                        type="button"
                        className="px-3.5 py-2 rounded-lg font-bold text-white text-xs whitespace-nowrap"
                        style={{ backgroundColor: profileData.secondary_color || '#10b981' }}
                      >
                        Secondary Action
                      </button>
                      <span
                        className="text-xs font-bold underline"
                        style={{ color: profileData.primary_color || '#4f46e5' }}
                      >
                        Active Link Accent
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* RIGHT SIDE COLUMN: 2-Col Side-by-Side on Tablet/Laptop (md–lg), Stacked 5-Col Sidebar on Desktop (xl+) */}
            <div className="xl:col-span-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 gap-4 sm:gap-6 min-w-0">
              {/* SECTION 3: GPS LOCATION & INTERACTIVE MAP CONFIGURATION */}
              <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-6 space-y-4 min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <MapPin className="text-indigo-600 shrink-0" size={19} />
                    <div className="min-w-0">
                      <h3 className="text-base font-black text-slate-900">GPS Coordinates &amp; Map</h3>
                      <p className="text-xs text-slate-500">Sanctuary coordinates for congregation maps.</p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleGetCurrentGps}
                    disabled={gpsLoading}
                    className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold rounded-xl transition-colors cursor-pointer inline-flex items-center justify-center gap-2 shrink-0 text-xs whitespace-nowrap"
                  >
                    {gpsLoading ? <RefreshCw size={14} className="animate-spin text-emerald-600" /> : <Compass size={14} className="text-emerald-600" />}
                    <span>{gpsLoading ? 'Locating...' : 'Use Device GPS'}</span>
                  </button>
                </div>

                {profileGpsStatus && (
                  <div
                    role="status"
                    className={`px-3 py-2.5 rounded-xl border text-[11px] font-medium space-y-2 ${
                      profileGpsStatus.tone === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : profileGpsStatus.tone === 'warning'
                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span>{profileGpsStatus.message}</span>
                      <button
                        type="button"
                        onClick={() => setProfileGpsStatus(null)}
                        aria-label="Dismiss GPS status"
                        className="text-current opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                      >
                        <X size={13} />
                      </button>
                    </div>
                    {profileGpsStatus.canFallbackNetwork && (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={handleProfileNetworkFallback}
                          className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 text-rose-900 hover:bg-rose-100 font-bold text-[11px] cursor-pointer transition-colors"
                        >
                          Use Approx. Network Location
                        </button>
                        {profileGpsStatus.policyBlocked && (
                          <a
                            href={typeof window !== 'undefined' ? window.location.href : '#'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-800 hover:bg-slate-50 font-bold text-[11px] inline-flex items-center gap-1"
                          >
                            <span>Open in New Tab</span>
                            <ExternalLink size={11} />
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                  <div className="min-w-0">
                    <label className="font-bold text-slate-700 block mb-1.5">Latitude *</label>
                    <input
                      type="number"
                      step="any"
                      min={-90}
                      max={90}
                      required
                      value={Number.isFinite(profileData.latitude) ? profileData.latitude : ''}
                      onChange={e => {
                        const raw = e.target.value;
                        const parsed = Number(raw);
                        if (raw === '' || raw === '-') return;
                        if (Number.isFinite(parsed) && Math.abs(parsed) <= 90) {
                          setProfileData(prev => ({ ...prev, latitude: parsed }));
                        }
                      }}
                      className="w-full min-w-0 min-h-[44px] sm:min-h-[42px] px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold text-sm sm:text-xs text-slate-900 tabular-nums focus:bg-white focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="font-bold text-slate-700 block mb-1.5">Longitude *</label>
                    <input
                      type="number"
                      step="any"
                      min={-180}
                      max={180}
                      required
                      value={Number.isFinite(profileData.longitude) ? profileData.longitude : ''}
                      onChange={e => {
                        const raw = e.target.value;
                        const parsed = Number(raw);
                        if (raw === '' || raw === '-') return;
                        if (Number.isFinite(parsed) && Math.abs(parsed) <= 180) {
                          setProfileData(prev => ({ ...prev, longitude: parsed }));
                        }
                      }}
                      className="w-full min-w-0 min-h-[44px] sm:min-h-[42px] px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold text-sm sm:text-xs text-slate-900 tabular-nums focus:bg-white focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div className="col-span-2 min-w-0">
                    <label className="font-bold text-slate-700 block mb-1.5">Quick Location Preset Selector</label>
                    <select
                      onChange={e => {
                        const idx = Number(e.target.value);
                        if (!isNaN(idx) && PRESET_GPS_LOCATIONS[idx]) {
                          const p = PRESET_GPS_LOCATIONS[idx];
                          setProfileData(prev => ({ ...prev, latitude: p.lat, longitude: p.lng }));
                          setProfileGpsStatus({
                            tone: 'success',
                            message: `Pinned preset location "${p.name}".`,
                            sourceLabel: 'Campus Preset'
                          });
                          showToast(`Set GPS location to "${p.name}".`);
                        }
                      }}
                      className="w-full min-w-0 truncate min-h-[44px] sm:min-h-[42px] px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-sm sm:text-xs text-slate-800 cursor-pointer focus:bg-white focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="">-- Choose Preset Location --</option>
                      {PRESET_GPS_LOCATIONS.map((loc, idx) => (
                        <option key={idx} value={idx}>
                          {loc.name} ({loc.lat}, {loc.lng})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-2 pt-3 border-t border-slate-100 space-y-3 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <LocateFixed size={15} className="text-indigo-600 shrink-0" />
                        <div className="min-w-0">
                          <label htmlFor="geofence-radius-range" className="font-bold text-slate-800 block">
                            Event GPS Check-In Geofence Radius
                          </label>
                          <span className="text-[11px] text-slate-500 block">
                            Allowed distance from church or event pin on event day ({MIN_GEOFENCE_RADIUS_METERS}–{MAX_GEOFENCE_RADIUS_METERS} m).
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="number"
                          aria-label="Geofence radius in meters"
                          min={MIN_GEOFENCE_RADIUS_METERS}
                          max={MAX_GEOFENCE_RADIUS_METERS}
                          step={10}
                          value={normalizeGeofenceRadius(profileData.geofence_radius_meters)}
                          onChange={e => {
                            const val = Number(e.target.value);
                            if (!Number.isFinite(val)) return;
                            setProfileData(prev => ({
                              ...prev,
                              geofence_radius_meters: Math.min(
                                MAX_GEOFENCE_RADIUS_METERS,
                                Math.max(MIN_GEOFENCE_RADIUS_METERS, Math.round(val))
                              )
                            }));
                          }}
                          className="w-20 min-h-[40px] sm:min-h-[36px] px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold text-xs text-slate-900 tabular-nums text-right focus:bg-white focus:border-indigo-500 focus:outline-none"
                        />
                        <span className="text-xs font-bold text-slate-500 font-mono">m</span>
                      </div>
                    </div>

                    <input
                      id="geofence-radius-range"
                      type="range"
                      min={MIN_GEOFENCE_RADIUS_METERS}
                      max={MAX_GEOFENCE_RADIUS_METERS}
                      step={10}
                      value={normalizeGeofenceRadius(profileData.geofence_radius_meters)}
                      onChange={e =>
                        setProfileData(prev => ({
                          ...prev,
                          geofence_radius_meters: normalizeGeofenceRadius(e.target.value)
                        }))
                      }
                      className="w-full accent-indigo-600 cursor-pointer"
                    />

                    <div className="flex flex-wrap items-center gap-1.5">
                      {[
                        { label: '50 m · Room', value: 50 },
                        { label: '100 m · Hall', value: 100 },
                        { label: '250 m · Campus', value: DEFAULT_GEOFENCE_RADIUS_METERS },
                        { label: '350 m · Grounds', value: 350 },
                        { label: '500 m · Complex', value: 500 }
                      ].map(preset => {
                        const currentVal = normalizeGeofenceRadius(profileData.geofence_radius_meters);
                        const active = currentVal === preset.value;
                        return (
                          <button
                            key={preset.value}
                            type="button"
                            onClick={() =>
                              setProfileData(prev => ({
                                ...prev,
                                geofence_radius_meters: preset.value
                              }))
                            }
                            className={`min-h-[36px] sm:min-h-0 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                              active
                                ? 'bg-indigo-600 border-indigo-600 text-white'
                                : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Interactive Location Map Preview */}
                <div className="space-y-2 pt-1 min-w-0 overflow-hidden">
                  <span className="font-bold text-slate-700 block text-xs">Live Map Preview</span>
                  <LocationMap
                    latitude={profileData.latitude}
                    longitude={profileData.longitude}
                    title={profileData.name}
                    subtitle={`${profileData.address}, ${profileData.city}`}
                    sourceLabel={profileGpsStatus?.sourceLabel}
                    height="260px"
                  />
                </div>
              </div>

              {/* SECTION 4: WEEKLY SERVICE TIMES */}
              <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-6 space-y-4 min-w-0 flex flex-col justify-between">
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Clock className="text-indigo-600 shrink-0" size={19} />
                      <div className="min-w-0">
                        <h3 className="text-base font-black text-slate-900">Weekly Worship Service Times</h3>
                        <p className="text-xs text-slate-500">Shown on member overview and public church info.</p>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-slate-500 tabular-nums shrink-0">
                      {profileData.service_times.length} scheduled
                    </span>
                  </div>

                  {profileData.service_times.length > 0 ? (
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                      {profileData.service_times.map((st, i) => (
                        <div key={i} className="px-3.5 py-2.5 bg-white hover:bg-slate-50 flex items-center justify-between gap-3">
                          <span className="font-semibold text-slate-800 text-xs sm:text-[13px] break-words min-w-0">{st}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveServiceTime(i)}
                            className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer shrink-0"
                            title="Remove Service Time"
                            aria-label={`Remove ${st}`}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 py-3">No service times listed yet. Add your first weekly service below.</p>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-2 pt-2">
                  <input
                    type="text"
                    placeholder="e.g. Sunday Youth Service: 4:00 PM"
                    value={newServiceTime}
                    onChange={e => setNewServiceTime(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddServiceTime();
                      }
                    }}
                    className="flex-1 min-w-0 min-h-[44px] sm:min-h-[42px] px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs font-medium focus:bg-white focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddServiceTime}
                    className="w-full sm:w-auto min-h-[44px] sm:min-h-[42px] px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Plus size={15} />
                    <span>Add Service</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* BOTTOM SAVE BAR */}
          <div className="flex items-center justify-end pt-1">
            <button
              type="submit"
              className="w-full sm:w-auto min-h-[44px] px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs shadow-xs transition-colors cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Check size={16} />
              <span>Save Church Profile &amp; GPS Settings</span>
            </button>
          </div>
        </form>
      )}

      {/* TAB 2: PERSISTED PAYMENT CHANNELS & FUNDS */}
      {settingsTab === 'channels' && (
        <div className="space-y-4 min-w-0">
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between min-w-0">
            <div className="min-w-0">
              <label htmlFor="settings-payment-channel-scope" className="block text-xs font-bold text-slate-900">
                Finance organizational scope
              </label>
              <p className="mt-0.5 text-xs text-slate-500 leading-relaxed">
                Payment channels link directly to active financial accounts and funds in your authenticated finance scope.
              </p>
            </div>
            <select
              id="settings-payment-channel-scope"
              value={selectedFinanceScope ? `${selectedFinanceScope.type}:${selectedFinanceScope.id ?? 'church'}` : ''}
              onChange={event => {
                const selected = availableFinanceScopes.find(
                  item => `${item.scope_type}:${item.scope_id ?? 'church'}` === event.target.value
                );
                setSelectedFinanceScope(
                  selected ? ({ type: selected.scope_type, id: selected.scope_id } as FinanceOwnershipScope) : null
                );
              }}
              disabled={financeScopeLoading || availableFinanceScopes.length <= 1}
              className="w-full sm:w-auto min-w-0 sm:min-w-56 min-h-[44px] sm:min-h-0 rounded-xl sm:rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 disabled:opacity-60 truncate"
            >
              {availableFinanceScopes.map(item => (
                <option
                  key={`${item.scope_type}:${item.scope_id ?? 'church'}`}
                  value={`${item.scope_type}:${item.scope_id ?? 'church'}`}
                >
                  {item.scope_type === 'church'
                    ? 'Church-wide'
                    : `${item.scope_type === 'district' ? 'District' : 'Branch'} — ${item.scope_name}`}
                </option>
              ))}
            </select>
          </div>

          {financeScopeLoading ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 text-xs text-slate-600">
              Loading authorized finance scopes…
            </div>
          ) : financeScopeError || !selectedFinanceScope ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:p-5 text-xs text-amber-950 space-y-2.5">
              <p className="font-bold">Unable to load payment-channel configuration scope</p>
              <p>{financeScopeError || 'Your authenticated account has no finance scope assigned.'}</p>
              <button
                type="button"
                onClick={() => navigate('/portal/finance?tab=gateways')}
                className="w-full sm:w-auto min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-xl sm:rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-700 cursor-pointer"
              >
                Open Finance Operations
              </button>
            </div>
          ) : (
            <PaymentChannelsWorkspace
              scope={selectedFinanceScope}
              scopeLabel={selectedScopeLabel}
              canManageFinances={true}
              onOpenAccountingSetup={() => navigate('/portal/finance?tab=setup')}
            />
          )}
        </div>
      )}
    </div>
  );
};

// --- Live Broadcasts & Streaming Studio Tab (Option 1: External Embeds) ---

const StreamingTab = ({ profile }: { profile: Profile }) => {
  const { resolution: streamPermissions } = usePermissionResolution(profile?.id, profile?.branch_id);
  const canManageDestinations = hasEffectivePermission(streamPermissions, 'manage_stream_destinations');
  const [streams, setStreams] = useState<Stream[]>([]);
  const [branches, setBranches] = useState<ChurchBranch[]>([]);
  const [events, setEvents] = useState<ChurchEvent[]>([]);
  const [destinationsByStream, setDestinationsByStream] = useState<Record<string, StreamDestination[]>>({});
  const [summariesByStream, setSummariesByStream] = useState<Record<string, StreamAnalyticsSummary>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'live' | 'scheduled' | 'ended'>('all');
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editingStream, setEditingStream] = useState<Stream | null>(null);
  const [destinationsModalStream, setDestinationsModalStream] = useState<Stream | null>(null);

  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formBranchId, setFormBranchId] = useState<string>(profile?.branch_id || '');
  const [formEventId, setFormEventId] = useState<string>('');
  const [formEventOccurrenceDate, setFormEventOccurrenceDate] = useState<string>('');
  const [formPlatform, setFormPlatform] = useState<Stream['platform']>('youtube');
  const [formPrivacy, setFormPrivacy] = useState<Stream['privacy']>('public');
  const [formStatus, setFormStatus] = useState<Stream['status']>('scheduled');
  const [formScheduledStart, setFormScheduledStart] = useState(() => toLocalDateTimeInputValue());
  const [formEmbedUrl, setFormEmbedUrl] = useState('');
  const [formThumbnailUrl, setFormThumbnailUrl] = useState('');
  const [formChatEnabled, setFormChatEnabled] = useState(true);
  const [formPrayerEnabled, setFormPrayerEnabled] = useState(true);

  const parsedPreview = parseBroadcastMediaUrl(formEmbedUrl, formPlatform);
  const selectedLinkedEvent = formEventId ? events.find(ev => ev.id === formEventId) || null : null;
  const hasBranchMismatch = Boolean(selectedLinkedEvent && (selectedLinkedEvent.branch_id || '') !== formBranchId);

  const getOccurrencesForEvent = (event: ChurchEvent | null): EventOccurrence[] => {
    if (!event) return [];
    const rangeStart = new Date(Date.now() - 86400000 * 30);
    const rangeEnd = new Date(Date.now() + 86400000 * 180);
    return generateEventOccurrences(event, rangeStart, rangeEnd)
      .filter(occ =>
        occ.status !== 'cancelled' ||
        (editingStream?.event_id === event.id && editingStream?.event_occurrence_date === occ.occurrence_date)
      )
      .sort((a, b) => a.occurrence_date.localeCompare(b.occurrence_date));
  };

  const selectedEventOccurrences = getOccurrencesForEvent(selectedLinkedEvent);
  const linkableEvents = events.filter(
    ev => ev.status !== 'cancelled' || (editingStream?.event_id && editingStream.event_id === ev.id)
  );

  const loadStreams = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [streamRows, branchRes, eventRows, summaryRows] = await Promise.all([
        listStreams(),
        supabase.from('church_branches').select('*').order('name', { ascending: true }),
        listLinkableEvents().catch(() => [] as ChurchEvent[]),
        listStreamOperationalSummaries().catch(() => [] as StreamAnalyticsSummary[])
      ]);
      const destMap = await listStreamDestinationsSummaryMap(streamRows.map(s => s.id));
      const summaryMap: Record<string, StreamAnalyticsSummary> = {};
      for (const item of summaryRows) {
        summaryMap[item.stream_id] = item;
      }
      setStreams(streamRows);
      setBranches((branchRes.data || []) as ChurchBranch[]);
      setEvents(eventRows);
      setDestinationsByStream(destMap);
      setSummariesByStream(summaryMap);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load church broadcasts.');
      setStreams([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStreams();
    const handleSync = () => {
      void loadStreams();
    };
    window.addEventListener(STREAMS_UPDATED_EVENT, handleSync);
    window.addEventListener('church_events_updated', handleSync);
    return () => {
      window.removeEventListener(STREAMS_UPDATED_EVENT, handleSync);
      window.removeEventListener('church_events_updated', handleSync);
    };
  }, []);

  const openCreateModal = (initialStatus: Stream['status'] = 'scheduled') => {
    setEditingStream(null);
    setFormEventId('');
    setFormEventOccurrenceDate('');
    setFormTitle('');
    setFormDescription('');
    setFormBranchId(profile?.branch_id || branches[0]?.id || '');
    setFormPlatform('youtube');
    setFormPrivacy('public');
    setFormStatus(initialStatus);
    setFormScheduledStart(toLocalDateTimeInputValue(initialStatus === 'archived' ? new Date().toISOString() : undefined));
    setFormEmbedUrl('');
    setFormThumbnailUrl('');
    setFormChatEnabled(true);
    setFormPrayerEnabled(true);
    setErrorMsg(null);
    setShowModal(true);
  };

  const openEditModal = (stream: Stream) => {
    setEditingStream(stream);
    setFormEventId(stream.event_id || '');
    setFormEventOccurrenceDate(stream.event_occurrence_date || '');
    setFormTitle(stream.title || '');
    setFormDescription(stream.description || '');
    setFormBranchId(stream.branch_id || '');
    setFormPlatform(stream.platform === 'supabase' ? 'custom' : (stream.platform || 'youtube'));
    setFormPrivacy(stream.privacy || 'public');
    setFormStatus(stream.status === 'cancelled' ? 'ended' : (stream.status || 'scheduled'));
    setFormScheduledStart(toLocalDateTimeInputValue(stream.scheduled_start));
    setFormEmbedUrl(stream.stream_url || stream.embed_url || '');
    setFormThumbnailUrl(stream.thumbnail_url || '');
    setFormChatEnabled(stream.chat_enabled !== false);
    setFormPrayerEnabled(stream.prayer_requests_enabled !== false);
    setErrorMsg(null);
    setShowModal(true);
  };

  const handleLinkedEventChange = (nextEventId: string) => {
    setErrorMsg(null);
    if (!nextEventId) {
      setFormEventId('');
      setFormEventOccurrenceDate('');
      return;
    }

    const chosenEvent = events.find(ev => ev.id === nextEventId);
    if (!chosenEvent) {
      setFormEventId(nextEventId);
      return;
    }

    const occs = getOccurrencesForEvent(chosenEvent);
    const todayKey = new Date().toISOString().slice(0, 10);
    const defaultOcc = formStatus === 'archived'
      ? ([...occs].reverse().find(o => o.occurrence_date <= todayKey) || occs[0] || null)
      : (occs.find(o => o.occurrence_date >= todayKey) || occs[0] || null);

    const prefill = buildStreamPrefillFromEvent(chosenEvent, defaultOcc);
    setFormEventId(prefill.event_id);
    setFormEventOccurrenceDate(prefill.event_occurrence_date);
    setFormTitle(prefill.title);
    setFormBranchId(prefill.branch_id);
    if (prefill.scheduled_start_input) {
      setFormScheduledStart(prefill.scheduled_start_input);
    }
    if (!formDescription.trim() && prefill.description) {
      setFormDescription(prefill.description);
    }
  };

  const handleOccurrenceDateChange = (nextDate: string) => {
    setFormEventOccurrenceDate(nextDate);
    if (!nextDate) return;
    const matchedOcc = selectedEventOccurrences.find(occ => occ.occurrence_date === nextDate);
    if (matchedOcc) {
      const nextStartInput = toLocalDateTimeInputValue(matchedOcc.start_time);
      if (nextStartInput) setFormScheduledStart(nextStartInput);
    }
  };

  const handleUrlInputChange = (nextUrl: string) => {
    setFormEmbedUrl(nextUrl);
    const parsed = parseBroadcastMediaUrl(nextUrl, formPlatform);
    if (parsed.valid && nextUrl.trim() && parsed.detectedPlatform !== formPlatform) {
      setFormPlatform(parsed.detectedPlatform);
    }
    if (parsed.valid && parsed.suggestedThumbnailUrl && !formThumbnailUrl.trim()) {
      setFormThumbnailUrl(parsed.suggestedThumbnailUrl);
    }
  };

  const handleSaveStream = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) {
      setErrorMsg('Broadcast title is required.');
      return;
    }
    if (!parsedPreview.valid) {
      setErrorMsg(parsedPreview.error || 'Enter a valid https:// stream URL.');
      return;
    }
    if (hasBranchMismatch && selectedLinkedEvent) {
      const eventBranchName = selectedLinkedEvent.branch_id
        ? branches.find(b => b.id === selectedLinkedEvent.branch_id)?.name || 'its assigned campus'
        : 'All Campuses (Church-wide)';
      setErrorMsg(`Linked event "${selectedLinkedEvent.title}" belongs to ${eventBranchName}. Match the Campus / Scope or clear the event link.`);
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    setNotice(null);

    try {
      const scheduledIso = formScheduledStart
        ? new Date(formScheduledStart).toISOString()
        : new Date().toISOString();

      await saveChurchStream({
        id: editingStream?.id || null,
        branch_id: formBranchId || null,
        title: formTitle.trim(),
        description: formDescription.trim(),
        platform: formPlatform,
        privacy: formPrivacy,
        status: formStatus,
        broadcast_mode: 'external_embed',
        embed_url: formEmbedUrl.trim(),
        thumbnail_url: formThumbnailUrl.trim() || null,
        scheduled_start: scheduledIso,
        event_id: formEventId || null,
        event_occurrence_date: formEventId ? (formEventOccurrenceDate || null) : null,
        chat_enabled: formChatEnabled,
        prayer_requests_enabled: formPrayerEnabled
      });

      setShowModal(false);
      setNotice(
        editingStream
          ? 'Broadcast updated successfully.'
          : formStatus === 'archived'
            ? 'Past video published to the member Past Videos library.'
            : 'Broadcast scheduled successfully.'
      );
      await loadStreams();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to save broadcast.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateStatus = async (stream: Stream, nextStatus: Stream['status']) => {
    setErrorMsg(null);
    setNotice(null);
    try {
      const updated = await setChurchStreamStatus(stream.id, nextStatus);
      setStreams(prev => prev.map(item => (item.id === stream.id ? updated : item)));
      setNotice(`"${stream.title}" marked as ${nextStatus}.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update broadcast status.');
    }
  };

  const handleDeleteStream = async (stream: Stream) => {
    setErrorMsg(null);
    setNotice(null);
    try {
      await deleteChurchStream(stream.id);
      setConfirmDeleteId(null);
      setStreams(prev => prev.filter(item => item.id !== stream.id));
      setNotice(`Deleted broadcast "${stream.title}".`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to delete broadcast.');
    }
  };

  const filteredStreams = streams.filter(stream => {
    const matchesStatus =
      statusFilter === 'all'
        ? true
        : statusFilter === 'ended'
          ? stream.status === 'ended' || stream.status === 'archived' || stream.status === 'cancelled'
          : stream.status === statusFilter;

    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (stream.title || '').toLowerCase().includes(q) ||
      (stream.description || '').toLowerCase().includes(q) ||
      (stream.platform || '').toLowerCase().includes(q);

    return matchesStatus && matchesSearch;
  });

  const liveCount = streams.filter(s => s.status === 'live').length;
  const scheduledCount = streams.filter(s => s.status === 'scheduled').length;
  const archivedCount = streams.filter(s => s.status === 'ended' || s.status === 'archived' || s.status === 'cancelled').length;

  return (
    <div className="space-y-4 sm:space-y-6 min-w-0 w-full">
      {/* KPI Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 min-w-0">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">Total Streams</span>
          <div className="text-xl sm:text-2xl font-black text-slate-900 mt-1 tabular-nums">{streams.length}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 min-w-0">
          <span className="text-[11px] font-bold uppercase tracking-wider text-rose-500 block">Live Now</span>
          <div className="text-xl sm:text-2xl font-black text-rose-600 mt-1 tabular-nums">{liveCount}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 min-w-0">
          <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-500 block">Scheduled</span>
          <div className="text-xl sm:text-2xl font-black text-indigo-700 mt-1 tabular-nums">{scheduledCount}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 min-w-0">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">Ended / Archived</span>
          <div className="text-xl sm:text-2xl font-black text-slate-700 mt-1 tabular-nums">{archivedCount}</div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-5 space-y-3.5 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-2xl">
              Schedule YouTube Live, Facebook Live, Vimeo, or custom embed broadcasts and manage congregation Live Sanctuary chat.
            </p>
            <p className="text-[11px] font-semibold text-indigo-600">
              Mode: External Embed Broadcasts · Paste any watch or share link and it converts automatically.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={() => void loadStreams()}
              disabled={loading}
              className="min-h-[42px] sm:min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin text-indigo-600' : ''} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateModal('archived')}
              className="min-h-[42px] sm:min-h-[40px] px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Play size={14} />
              <span>Add Past Video</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateModal('scheduled')}
              className="flex-1 sm:flex-initial min-h-[42px] sm:min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus size={15} />
              <span>Schedule Broadcast</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 sm:items-center justify-between">
          <div className="grid grid-cols-4 sm:flex items-center gap-1 rounded-xl bg-slate-100 p-1 text-[11px] sm:text-xs font-bold w-full sm:w-auto">
            {([
              { id: 'all', label: 'All' },
              { id: 'live', label: 'Live' },
              { id: 'scheduled', label: 'Scheduled' },
              { id: 'ended', label: 'Ended & Past' }
            ] as const).map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`min-h-[36px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 rounded-lg transition-colors cursor-pointer truncate ${
                  statusFilter === tab.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 sm:max-w-xs min-w-0">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search broadcasts..."
              className="w-full min-w-0 min-h-[42px] sm:min-h-[38px] pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs focus:bg-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {notice && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-bold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            <span className="break-words">{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="p-1 text-emerald-700 hover:text-emerald-900 cursor-pointer shrink-0">
            <X size={14} />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-900 rounded-xl text-xs font-bold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle size={16} className="text-rose-600 shrink-0" />
            <span className="break-words">{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)} className="p-1 text-rose-700 hover:text-rose-900 cursor-pointer shrink-0">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Broadcast List */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-400">
          Loading church broadcasts…
        </div>
      ) : filteredStreams.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 sm:p-10 text-center space-y-2">
          <Video size={28} className="mx-auto text-slate-300" />
          <p className="text-sm font-bold text-slate-800">No broadcasts found</p>
          <p className="text-xs text-slate-500">Schedule a new YouTube, Facebook, or Vimeo sanctuary stream or adjust your search filter.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredStreams.map(stream => {
            const isLive = stream.status === 'live';
            const mediaInfo = parseBroadcastMediaUrl(stream.stream_url || stream.embed_url, stream.platform);
            const branchName = stream.branch_id
              ? branches.find(b => b.id === stream.branch_id)?.name || 'Branch'
              : 'All Campuses';
            const linkedEvent = stream.event_id
              ? events.find(ev => ev.id === stream.event_id) || null
              : null;
            const streamDests = destinationsByStream[stream.id] || [];
            const summary = summariesByStream[stream.id];
            const alertCount = (summary?.warning_events_count || 0) + (summary?.error_events_count || 0);

            return (
              <article
                key={stream.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0 shadow-xs"
              >
                <div className="space-y-3 min-w-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${
                          isLive
                            ? 'bg-rose-100 text-rose-700'
                            : stream.status === 'scheduled'
                              ? 'bg-indigo-100 text-indigo-700'
                              : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {isLive && <span className="w-1.5 h-1.5 rounded-full bg-rose-600 animate-pulse" />}
                        <span>{stream.status === 'archived' ? 'Past Video' : stream.status}</span>
                      </span>
                      <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold uppercase">
                        {stream.platform}
                      </span>
                      <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold capitalize">
                        {stream.privacy.replace('_', ' ')}
                      </span>
                      <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-[10px] font-bold">
                        {branchName}
                      </span>
                    </div>

                    <span className="text-[11px] font-bold text-slate-500 inline-flex items-center gap-1 tabular-nums shrink-0">
                      <Eye size={13} className="text-slate-400" />
                      {stream.view_count ?? 0}
                    </span>
                  </div>

                  <div className="min-w-0">
                    <h3 className="text-base font-black text-slate-900 leading-snug break-words">{stream.title}</h3>
                    {stream.description && (
                      <p className="text-xs text-slate-600 mt-1 line-clamp-2 leading-relaxed">{stream.description}</p>
                    )}
                    {stream.event_id && (
                      <p className="text-[11px] font-medium text-slate-600 mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-indigo-700">Linked Event:</span>
                        <span className="truncate max-w-full">{linkedEvent?.title || 'Church Event'}</span>
                        {stream.event_occurrence_date && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{stream.event_occurrence_date}</span>
                          </>
                        )}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 font-semibold">
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <CalendarIcon size={13} className="text-slate-400" />
                      {stream.scheduled_start ? new Date(stream.scheduled_start).toLocaleString() : 'Unscheduled'}
                    </span>
                    <span className={mediaInfo.embedUrl ? 'text-emerald-700' : 'text-amber-700'}>
                      {mediaInfo.embedUrl ? 'Embed link ready' : 'Embed link pending'}
                    </span>
                    <span className={stream.stage_enabled ? 'text-indigo-700' : 'text-slate-400'}>
                      {stream.stage_enabled ? 'Live Stage Open' : 'Stage Closed'}
                    </span>
                    <span className={stream.chat_enabled !== false ? 'text-emerald-700' : 'text-slate-400'}>
                      {stream.chat_enabled !== false ? 'Chat On' : 'Chat Off'}
                    </span>
                    <span className={stream.prayer_requests_enabled !== false ? 'text-emerald-700' : 'text-slate-400'}>
                      {stream.prayer_requests_enabled !== false ? 'Prayer On' : 'Prayer Off'}
                    </span>
                  </div>

                  <div className="text-[11px] text-slate-500 font-medium flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    <span className="font-semibold text-slate-700">Destinations:</span>
                    {streamDests.length === 0 ? (
                      <span>Passive embed only</span>
                    ) : (
                      streamDests.map((dest, idx) => (
                        <React.Fragment key={dest.id}>
                          {idx > 0 && <span aria-hidden="true">·</span>}
                          <span className={dest.status === 'error' ? 'text-amber-800 font-semibold' : dest.status === 'live' ? 'text-rose-700 font-semibold' : ''}>
                            {DESTINATION_PROVIDER_META[dest.provider]?.label || dest.provider} ({dest.status})
                          </span>
                        </React.Fragment>
                      ))
                    )}
                    {summary?.duration_seconds ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">Duration {formatStreamDuration(summary.duration_seconds)}</span>
                      </>
                    ) : null}
                    {summary && summary.recordings_count > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums text-indigo-700 font-semibold">
                          {summary.published_recordings_count}/{summary.recordings_count} replay{summary.recordings_count === 1 ? '' : 's'}
                        </span>
                      </>
                    )}
                    {alertCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums text-amber-700 font-semibold">
                          {alertCount} health alert{alertCount === 1 ? '' : 's'}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {isLive ? (
                      <button
                        type="button"
                        onClick={() => void handleUpdateStatus(stream, 'ended')}
                        className="min-h-[38px] sm:min-h-[34px] px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Square size={12} />
                        <span>End Stream</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleUpdateStatus(stream, 'live')}
                        className="min-h-[38px] sm:min-h-[34px] px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Radio size={13} />
                        <span>Go Live</span>
                      </button>
                    )}

                    {stream.status === 'ended' && (
                      <button
                        type="button"
                        onClick={() => void handleUpdateStatus(stream, 'archived')}
                        className="min-h-[38px] sm:min-h-[34px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Play size={12} />
                        <span>Publish to Past Videos</span>
                      </button>
                    )}

                    {stream.status === 'archived' && (
                      <button
                        type="button"
                        onClick={() => void handleUpdateStatus(stream, 'ended')}
                        className="min-h-[38px] sm:min-h-[34px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <span>Unpublish Replay</span>
                      </button>
                    )}

                    <Link
                      to={`/portal/admin/streaming/${stream.id}`}
                      className="min-h-[38px] sm:min-h-[34px] px-3 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <MessageSquare size={13} />
                      <span>Studio &amp; Chat</span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => setDestinationsModalStream(stream)}
                      className="min-h-[38px] sm:min-h-[34px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sliders size={13} />
                      <span>Destinations &amp; OBS</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {mediaInfo.watchUrl && (
                      <a
                        href={mediaInfo.watchUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open ${stream.title} source`}
                        title="Open external stream link"
                        className="min-w-[38px] min-h-[38px] sm:min-w-[34px] sm:min-h-[34px] p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 inline-flex items-center justify-center"
                      >
                        <ExternalLink size={14} />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditModal(stream)}
                      aria-label={`Edit ${stream.title}`}
                      className="min-w-[38px] min-h-[38px] sm:min-w-[34px] sm:min-h-[34px] p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 inline-flex items-center justify-center cursor-pointer"
                    >
                      <Edit size={14} />
                    </button>

                    {confirmDeleteId === stream.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleDeleteStream(stream)}
                          className="min-h-[38px] sm:min-h-[34px] px-2.5 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[38px] sm:min-h-[34px] px-2.5 py-1.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-50 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(stream.id)}
                        aria-label={`Delete ${stream.title}`}
                        className="min-w-[38px] min-h-[38px] sm:min-w-[34px] sm:min-h-[34px] p-2 rounded-xl border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-200 inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Schedule / Edit Broadcast Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={e => {
            if (e.target === e.currentTarget) setShowModal(false);
          }}
        >
          <div className="bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base sm:text-lg font-black text-slate-900">
                  {editingStream ? 'Edit Broadcast' : formStatus === 'archived' ? 'Add Past Video (On-Demand)' : 'Schedule Live Broadcast'}
                </h3>
                <p className="text-xs text-slate-500">External Embed Mode — paste YouTube, Facebook, Vimeo, or HTTPS embed URL.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Close modal"
                className="min-w-[40px] min-h-[40px] rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600 flex items-center justify-center cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveStream} className="space-y-3.5 text-xs">
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                <div>
                  <label htmlFor="stream-linked-event-select" className="font-bold text-slate-700 block mb-1">
                    Linked Church Event (Optional)
                  </label>
                  <select
                    id="stream-linked-event-select"
                    value={formEventId}
                    onChange={e => handleLinkedEventChange(e.target.value)}
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 bg-white border border-slate-200 rounded-xl font-semibold focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="">Standalone Broadcast (No linked event)</option>
                    {linkableEvents.map(ev => {
                      const evBranchName = ev.branch_id
                        ? branches.find(b => b.id === ev.branch_id)?.name || 'Campus'
                        : 'All Campuses';
                      const freqLabel = ev.recurrence && ev.recurrence !== 'one_time' ? ` · ${ev.recurrence}` : '';
                      return (
                        <option key={ev.id} value={ev.id}>
                          {ev.title} ({evBranchName}{freqLabel})
                        </option>
                      );
                    })}
                  </select>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {formEventId
                      ? 'Title, campus scope, and schedule were prefilled from the selected event. You may customize them before saving.'
                      : 'Leave as Standalone for special streams, or link an event from Events & Programs to prefill details.'}
                  </p>
                </div>

                {formEventId && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {selectedEventOccurrences.length > 0 && (
                      <div>
                        <label htmlFor="stream-event-occurrence-select" className="font-bold text-slate-700 block mb-1">
                          Program Occurrence
                        </label>
                        <select
                          id="stream-event-occurrence-select"
                          value={
                            selectedEventOccurrences.some(occ => occ.occurrence_date === formEventOccurrenceDate)
                              ? formEventOccurrenceDate
                              : ''
                          }
                          onChange={e => handleOccurrenceDateChange(e.target.value)}
                          className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 bg-white border border-slate-200 rounded-xl font-semibold focus:border-indigo-500 focus:outline-none"
                        >
                          <option value="">Custom date below</option>
                          {selectedEventOccurrences.map(occ => (
                            <option key={occ.id} value={occ.occurrence_date}>
                              {occ.occurrence_date} · {new Date(occ.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className={selectedEventOccurrences.length === 0 ? 'sm:col-span-2' : ''}>
                      <label htmlFor="stream-event-occurrence-date" className="font-bold text-slate-700 block mb-1">
                        Occurrence Date
                      </label>
                      <input
                        id="stream-event-occurrence-date"
                        type="date"
                        value={formEventOccurrenceDate}
                        onChange={e => handleOccurrenceDateChange(e.target.value)}
                        className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 bg-white border border-slate-200 rounded-xl font-semibold tabular-nums focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {hasBranchMismatch && selectedLinkedEvent && (
                  <div className="p-2.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 space-y-2">
                    <p className="text-[11px] font-semibold">
                      Campus scope mismatch: "{selectedLinkedEvent.title}" belongs to{' '}
                      {selectedLinkedEvent.branch_id
                        ? branches.find(b => b.id === selectedLinkedEvent.branch_id)?.name || 'a different campus'
                        : 'All Campuses (Church-wide)'}.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setFormBranchId(selectedLinkedEvent.branch_id || '')}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-[11px] font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                      >
                        Match Event Campus
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLinkedEventChange('')}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Switch to Standalone
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Broadcast Title *</label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={e => setFormTitle(e.target.value)}
                  placeholder="e.g. Sunday Morning Worship & Word"
                  className="w-full min-h-[44px] sm:min-h-[40px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs font-semibold focus:bg-white focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Stream Watch or Embed URL</label>
                <input
                  type="url"
                  value={formEmbedUrl}
                  onChange={e => handleUrlInputChange(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=... or Facebook Live URL"
                  className="w-full min-h-[44px] sm:min-h-[40px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-sm sm:text-xs focus:bg-white focus:border-indigo-500 focus:outline-none"
                />
                {formEmbedUrl.trim() && (
                  <p className={`mt-1 text-[11px] font-semibold ${parsedPreview.valid ? 'text-emerald-700' : 'text-rose-600'}`}>
                    {parsedPreview.valid
                      ? `Normalized ${parsedPreview.detectedPlatform.toUpperCase()} embed: ${parsedPreview.embedUrl}`
                      : parsedPreview.error}
                  </p>
                )}
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Description</label>
                <textarea
                  rows={2}
                  value={formDescription}
                  onChange={e => setFormDescription(e.target.value)}
                  placeholder="Service notes or message summary..."
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs focus:bg-white focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Campus / Scope</label>
                  <select
                    value={formBranchId}
                    onChange={e => setFormBranchId(e.target.value)}
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:bg-white focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="">All Campuses (Church-wide)</option>
                    {branches.map(branch => (
                      <option key={branch.id} value={branch.id}>
                        {branch.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Scheduled Start</label>
                  <input
                    type="datetime-local"
                    value={formScheduledStart}
                    onChange={e => setFormScheduledStart(e.target.value)}
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs font-semibold focus:bg-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Platform</label>
                  <select
                    value={formPlatform}
                    onChange={e => setFormPlatform(e.target.value as Stream['platform'])}
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:bg-white focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="youtube">YouTube Live</option>
                    <option value="facebook">Facebook Live</option>
                    <option value="vimeo">Vimeo</option>
                    <option value="custom">Custom HTTPS Embed</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Visibility</label>
                  <select
                    value={formPrivacy}
                    onChange={e => setFormPrivacy(e.target.value as Stream['privacy'])}
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:bg-white focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="public">Public</option>
                    <option value="members_only">Members Only</option>
                    <option value="private">Private</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Status</label>
                  <select
                    value={formStatus}
                    onChange={e => setFormStatus(e.target.value as Stream['status'])}
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:bg-white focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="scheduled">Scheduled (Live Standby)</option>
                    <option value="live">Live Now (Active Stream)</option>
                    <option value="ended">Ended (Player Locked)</option>
                    <option value="archived">Past Video (On-Demand)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Cover Thumbnail URL (Optional)</label>
                <input
                  type="url"
                  value={formThumbnailUrl}
                  onChange={e => setFormThumbnailUrl(e.target.value)}
                  placeholder="https://... (auto-filled for YouTube links)"
                  className="w-full min-h-[44px] sm:min-h-[40px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-sm sm:text-xs focus:bg-white focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
                <span className="font-bold text-slate-700 block">Audience Engagement Panels (Media Page &amp; Sanctuary)</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white border border-slate-200 cursor-pointer hover:border-indigo-300">
                    <input
                      type="checkbox"
                      checked={formChatEnabled}
                      onChange={e => setFormChatEnabled(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="min-w-0">
                      <strong className="block text-slate-800">Enable Live Chat</strong>
                      <span className="block text-[11px] text-slate-500 font-normal">Show chat feed beside player</span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white border border-slate-200 cursor-pointer hover:border-indigo-300">
                    <input
                      type="checkbox"
                      checked={formPrayerEnabled}
                      onChange={e => setFormPrayerEnabled(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="min-w-0">
                      <strong className="block text-slate-800">Enable Prayer Requests</strong>
                      <span className="block text-[11px] text-slate-500 font-normal">Show prayer wall beside player</span>
                    </span>
                  </label>
                </div>
                <p className="text-[11px] text-slate-500">
                  When both chat and prayer requests are disabled, other concurrent live branch broadcasts are displayed vertically right next to the video player.
                </p>
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-bold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || !parsedPreview.valid}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Saving…' : editingStream ? 'Update Broadcast' : formStatus === 'archived' ? 'Publish Past Video' : 'Schedule Broadcast'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Destinations & OBS Configuration Modal */}
      {destinationsModalStream && (
        <div
          className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={e => {
            if (e.target === e.currentTarget) setDestinationsModalStream(null);
          }}
        >
          <div className="bg-slate-50 rounded-t-3xl sm:rounded-3xl border border-slate-200 w-full max-w-3xl max-h-[90vh] overflow-y-auto p-4 sm:p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-black text-slate-900 truncate">
                  {destinationsModalStream.title}
                </h3>
                <p className="text-xs text-slate-500">
                  Manage independent broadcast destinations, OBS Studio WHIP/RTMP ingress, and protected secret references.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDestinationsModalStream(null)}
                aria-label="Close destinations modal"
                className="min-w-[40px] min-h-[40px] rounded-full bg-white border border-slate-200 hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            <StreamDestinationsPanel
              stream={destinationsModalStream}
              canManageDestinations={canManageDestinations}
              compact
            />
          </div>
        </div>
      )}
    </div>
  );
};

// --- Stream Chat & Studio Details (Exported for /admin/streaming/:streamId) ---

export const StreamDetailsPage = ({ profile }: { profile: Profile | null }) => {
  const { streamId } = useParams();
  const [stream, setStream] = useState<Stream | null>(null);
  const { resolution: streamPermissions, loading: streamPermissionsLoading } = usePermissionResolution(
    profile?.id,
    stream ? stream.branch_id : profile?.branch_id
  );
  const canManageStreams = hasEffectivePermission(streamPermissions, 'manage_streams');
  const canManageDestinations = hasEffectivePermission(streamPermissions, 'manage_stream_destinations');
  const canApproveStage = hasEffectivePermission(streamPermissions, 'approve_stream_stage');
  const canViewPrivatePrayers = hasEffectivePermission(streamPermissions, 'view_private_prayer_requests');
  const [linkedEvent, setLinkedEvent] = useState<ChurchEvent | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingUrl, setSavingUrl] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [embedDraft, setEmbedDraft] = useState('');
  const [viewerCount, setViewerCount] = useState(1);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!streamId) {
      setLoading(false);
      return;
    }

    let mounted = true;
    const loadStudio = async () => {
      try {
        const [loadedStream, loadedMessages, allEvents] = await Promise.all([
          getStreamById(streamId),
          listStreamChatMessages(streamId, { includeModerated: true }),
          listLinkableEvents().catch(() => [] as ChurchEvent[])
        ]);
        if (!mounted) return;
        setStream(loadedStream);
        setLinkedEvent(
          loadedStream?.event_id
            ? allEvents.find(ev => ev.id === loadedStream.event_id) || null
            : null
        );
        setEmbedDraft(loadedStream?.stream_url || loadedStream?.embed_url || '');
        setChatMessages(loadedMessages);
      } catch (err: any) {
        if (!mounted) return;
        setErrorMsg(err?.message || 'Unable to load broadcast studio.');
      } finally {
        if (mounted) setLoading(false);
      }
    };

    void loadStudio();

    const unsubscribe = subscribeToStreamChannel(streamId, profile, {
      onMessageInserted: incoming => {
        setChatMessages(prev => (prev.some(m => m.id === incoming.id) ? prev : [...prev, incoming]));
      },
      onMessageUpdated: updated => {
        setChatMessages(prev =>
          prev.map(m =>
            m.id === updated.id
              ? { ...m, ...updated, profile: updated.profile || m.profile }
              : m
          )
        );
      },
      onPresenceCountChange: count => setViewerCount(count)
    });

    const unsubscribeStreamFeed = subscribeToStreamsFeed({
      onStreamChanged: (eventType, updatedStream, oldId) => {
        if (eventType === 'DELETE' && oldId === streamId) {
          setStream(null);
          return;
        }
        if (updatedStream && updatedStream.id === streamId) {
          setStream(updatedStream);
        }
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
      unsubscribeStreamFeed();
    };
  }, [streamId, profile?.id]);

  const updateStatus = async (newStatus: Stream['status']) => {
    if (!stream) return;
    setUpdatingStatus(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const updated = await setChurchStreamStatus(stream.id, newStatus);
      setStream(updated);
      setNotice(`Broadcast status updated to "${newStatus}".`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update broadcast status.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleToggleEngagement = async (patch: { chat_enabled?: boolean; prayer_requests_enabled?: boolean }) => {
    if (!stream || updatingStatus) return;
    setUpdatingStatus(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const updated = await setStreamEngagementSettings(stream.id, patch);
      setStream(updated);
      setNotice('Audience chat & prayer panel settings updated.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to update chat & prayer panel settings.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleUpdateEmbedUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stream) return;
    const parsed = parseBroadcastMediaUrl(embedDraft, stream.platform);
    if (!parsed.valid) {
      setErrorMsg(parsed.error || 'Enter a valid https:// stream URL.');
      return;
    }
    setSavingUrl(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const updated = await saveChurchStream({
        id: stream.id,
        branch_id: stream.branch_id,
        title: stream.title,
        description: stream.description,
        platform: embedDraft.trim() ? parsed.detectedPlatform : stream.platform,
        privacy: stream.privacy,
        status: stream.status,
        broadcast_mode: 'external_embed',
        embed_url: embedDraft.trim(),
        thumbnail_url: stream.thumbnail_url || parsed.suggestedThumbnailUrl || null,
        scheduled_start: stream.scheduled_start,
        event_id: stream.event_id ?? null,
        event_occurrence_date: stream.event_occurrence_date ?? null
      });
      setStream(updated);
      setEmbedDraft(updated.stream_url || updated.embed_url || '');
      setNotice('Stream embed link saved.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save stream URL.');
    } finally {
      setSavingUrl(false);
    }
  };

  const copyMemberSanctuaryUrl = async () => {
    if (typeof window === 'undefined' || !navigator.clipboard) return;
    const url = `${window.location.origin}/#/portal/streaming`;
    await navigator.clipboard.writeText(url);
    setNotice('Copied Live Sanctuary member link.');
  };

  if (streamPermissionsLoading) return <div className="p-10 text-center text-slate-400">Loading broadcast permissions…</div>;
  if (!profile || (!canManageStreams && !canApproveStage && !canViewPrivatePrayers)) {
    return <div className="p-10 text-center text-slate-500 font-bold">Access Denied</div>;
  }

  if (loading) return <div className="p-10 text-center text-slate-400">Loading broadcast studio…</div>;
  if (!stream) return <div className="p-10 text-center text-slate-400">Broadcast not found.</div>;

  const mediaInfo = parseBroadcastMediaUrl(stream.stream_url || stream.embed_url, stream.platform);
  const draftMedia = parseBroadcastMediaUrl(embedDraft, stream.platform);

  return (
    <div className="space-y-4 sm:space-y-6 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link to="/portal/admin?tab=streaming" className="min-w-[40px] min-h-[40px] p-2.5 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors flex items-center justify-center shrink-0">
            <ArrowLeft size={18} className="text-slate-600" />
          </Link>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight truncate">Broadcast Studio Monitor</h1>
            <p className="text-slate-500 text-xs truncate">External embed preview, live status controls, and sanctuary chat moderation.</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="px-3 py-1.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5">
            <Radio size={13} className={stream.status === 'live' ? 'animate-pulse' : ''} />
            <span className="tabular-nums">{viewerCount} Active</span>
          </span>
          <button
            type="button"
            onClick={() => void copyMemberSanctuaryUrl()}
            className="min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Copy size={13} />
            <span>Copy Member Link</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-bold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            <span className="break-words">{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="p-1 text-emerald-700 cursor-pointer shrink-0"><X size={14} /></button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-900 rounded-xl text-xs font-bold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle size={16} className="text-rose-600 shrink-0" />
            <span className="break-words">{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)} className="p-1 text-rose-700 cursor-pointer shrink-0"><X size={14} /></button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
        <div className="lg:col-span-2 space-y-4 sm:space-y-6 min-w-0">
          <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 shadow-sm p-4 sm:p-6 space-y-4 min-w-0">
            <div className="flex flex-wrap justify-between items-start gap-2">
              <div className="min-w-0">
                <h2 className="text-lg sm:text-xl font-bold text-slate-900 break-words">{stream.title}</h2>
                <p className="text-xs text-slate-500 mt-1">{stream.description || 'Live sanctuary broadcast.'}</p>
                {stream.event_id && (
                  <p className="text-[11px] font-medium text-slate-600 mt-1 flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-indigo-700">Linked Event:</span>
                    <span>{linkedEvent?.title || 'Church Event'}</span>
                    {stream.event_occurrence_date && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{stream.event_occurrence_date}</span>
                      </>
                    )}
                  </p>
                )}
              </div>
              <span className={`px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider ${
                stream.status === 'live' ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-700'
              }`}>
                {stream.status}
              </span>
            </div>

            <div className="aspect-video w-full bg-slate-900 rounded-2xl overflow-hidden flex items-center justify-center text-white">
              {mediaInfo.valid && mediaInfo.embedUrl ? (
                <iframe
                  src={mediaInfo.embedUrl}
                  className="w-full h-full"
                  title={stream.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <div className="text-center p-6 space-y-2">
                  <Video size={40} className="mx-auto text-indigo-400" />
                  <p className="font-bold text-sm">No Embed Stream URL Configured Yet</p>
                  <p className="text-xs text-slate-400">Paste your YouTube Live, Facebook Live, or Vimeo URL below to activate the player.</p>
                </div>
              )}
            </div>

            <form onSubmit={handleUpdateEmbedUrl} className="p-3.5 sm:p-4 bg-slate-50 rounded-2xl border border-slate-100 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-600 uppercase">External Embed / Watch URL</label>
                {mediaInfo.valid && mediaInfo.watchUrl && (
                  <a
                    href={mediaInfo.watchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-bold text-indigo-600 hover:underline inline-flex items-center gap-1"
                  >
                    <span>Open Source</span>
                    <ExternalLink size={12} />
                  </a>
                )}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={embedDraft}
                  onChange={e => setEmbedDraft(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="flex-1 min-w-0 min-h-[42px] sm:min-h-[38px] px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono text-xs focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={savingUrl || !draftMedia.valid}
                  className="min-h-[42px] sm:min-h-[38px] px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {savingUrl ? 'Saving…' : 'Save Stream Link'}
                </button>
              </div>
              {embedDraft.trim() && !draftMedia.valid && (
                <p className="text-[11px] font-semibold text-rose-600">{draftMedia.error}</p>
              )}
            </form>
          </div>

          <StreamDestinationsPanel
            stream={stream}
            canManageDestinations={canManageDestinations}
          />

          <StreamStageAndPrayerModerationPanel
            stream={stream}
            currentProfile={profile}
            canApproveStage={canApproveStage}
            canViewPrivatePrayers={canViewPrivatePrayers}
            canManageStreams={canManageStreams}
            onStreamUpdated={setStream}
          />

          <StreamReliabilityAndHistoryPanel
            stream={stream}
            canManageStreams={canManageStreams}
            canApproveStage={canApproveStage}
            onStreamUpdated={setStream}
            onPublishBroadcastReplay={() => updateStatus('archived')}
          />
        </div>

        {/* Right Column: Broadcast Controls & Live Chat Moderation */}
        <div className="space-y-4 sm:space-y-6 min-w-0">
          <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 shadow-sm p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-slate-800 text-sm">Broadcast Controls</h3>
              <span className={`text-[11px] font-bold ${stream.stage_enabled ? 'text-indigo-700' : 'text-slate-500'}`}>
                {stream.stage_enabled ? 'Stage Open' : 'Stage Closed'}
              </span>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-400 uppercase block">Broadcast State</label>
              <select
                value={stream.status}
                disabled={updatingStatus || !canManageStreams}
                onChange={e => void updateStatus(e.target.value as Stream['status'])}
                className="w-full min-h-[42px] p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold"
              >
                <option value="scheduled">Scheduled (Live Standby)</option>
                <option value="live">Live Broadcasting Now</option>
                <option value="ended">Service Ended (Player Locked)</option>
                <option value="archived">Past Video (Watchable Anytime)</option>
              </select>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                {stream.status === 'live'
                  ? 'Members can watch live and chat in Live Sanctuary.'
                  : stream.status === 'ended'
                    ? 'Member player is stopped and locked. Publish to Past Videos to allow on-demand replay.'
                    : stream.status === 'archived'
                      ? 'Published in the member Past Videos library for on-demand viewing anytime.'
                      : 'Hidden from live playback until you click Start Live Broadcast.'}
              </p>
            </div>
            {canManageStreams && stream.status !== 'live' ? (
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => void updateStatus('live')}
                className="w-full min-h-[42px] py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Radio size={14} />
                <span>Start Live Broadcast</span>
              </button>
            ) : canManageStreams ? (
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => void updateStatus('ended')}
                className="w-full min-h-[42px] py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Square size={13} />
                <span>End Live Broadcast</span>
              </button>
            ) : null}
            {canManageStreams && stream.status === 'ended' && (
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => void updateStatus('archived')}
                className="w-full min-h-[40px] py-2 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play size={13} />
                <span>Publish to Past Videos</span>
              </button>
            )}
            {canManageStreams && stream.status === 'archived' && (
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => void updateStatus('ended')}
                className="w-full min-h-[40px] py-2 px-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Unpublish from Past Videos</span>
              </button>
            )}
            {canManageStreams && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <span className="text-[11px] font-bold text-slate-400 uppercase block">Public Media Engagement</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={() => void handleToggleEngagement({ chat_enabled: stream.chat_enabled === false })}
                    className={`min-h-[38px] px-2.5 py-2 rounded-xl border text-[11px] font-bold transition-colors cursor-pointer ${
                      stream.chat_enabled !== false
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Chat: {stream.chat_enabled !== false ? 'Enabled' : 'Disabled'}
                  </button>
                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={() =>
                      void handleToggleEngagement({
                        prayer_requests_enabled: stream.prayer_requests_enabled === false
                      })
                    }
                    className={`min-h-[38px] px-2.5 py-2 rounded-xl border text-[11px] font-bold transition-colors cursor-pointer ${
                      stream.prayer_requests_enabled !== false
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Prayer: {stream.prayer_requests_enabled !== false ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
              </div>
            )}
          </div>

          <LiveStreamChatPanel
            streamId={stream.id}
            streamStatus={stream.status}
            currentProfile={profile}
            messages={chatMessages}
            onMessagesChange={setChatMessages}
            moderatorMode={true}
            onStatusNotice={msg => setNotice(msg)}
            heightClassName="h-[460px] lg:h-[520px]"
          />
        </div>
      </div>
    </div>
  );
};

// --- Church Events & Calendar Administration Tab ---

const EventsAdminTab = ({ profile }: { profile: Profile }) => {
  const [events, setEvents] = useState<ChurchEvent[]>([]);
  const [registrations, setRegistrations] = useState<EventRegistration[]>([]);
  const [members, setMembers] = useState<Profile[]>([]);
  const [districts, setDistricts] = useState<District[]>([]);
  const [branches, setBranches] = useState<ChurchBranch[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters & Search
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedEventLevel, setSelectedEventLevel] = useState<'All' | EventLevel>('All');
  const [selectedAudience, setSelectedAudience] = useState<string>('All');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [selectedRecurrence, setSelectedRecurrence] = useState<string>('All');
  const [viewMode, setViewMode] = useState<'grid' | 'table' | 'calendar'>('grid');
  const [currentMonthDate, setCurrentMonthDate] = useState<Date>(new Date());

  // Modals
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<ChurchEvent | null>(null);
  const [showRosterModal, setShowRosterModal] = useState<ChurchEvent | null>(null);
  const [workspaceEvent, setWorkspaceEvent] = useState<ChurchEvent | null>(null);
  const [rosterSearch, setRosterSearch] = useState('');

  // Form State
  const [formTitle, setFormTitle] = useState('');
  const [formCategory, setFormCategory] = useState<EventCategory>('Worship Service');
  const [formEventLevel, setFormEventLevel] = useState<EventLevel>('branch');
  const [formAudience, setFormAudience] = useState<EventTargetAudience>('All Congregation');
  const [formStartTime, setFormStartTime] = useState('');
  const [formEndTime, setFormEndTime] = useState('');
  const [formDistrictId, setFormDistrictId] = useState<string>('');
  const [formBranchId, setFormBranchId] = useState<string>('');
  const [formVenueCustomOverride, setFormVenueCustomOverride] = useState<boolean>(false);
  const [formLocation, setFormLocation] = useState('');
  const [formLatitude, setFormLatitude] = useState<number | null>(null);
  const [formLongitude, setFormLongitude] = useState<number | null>(null);
  const [formLatInput, setFormLatInput] = useState<string>('');
  const [formLngInput, setFormLngInput] = useState<string>('');
  const [showEventMapPicker, setShowEventMapPicker] = useState<boolean>(false);
  const [eventGpsLoading, setEventGpsLoading] = useState(false);
  const [eventGpsStatus, setEventGpsStatus] = useState<{
    tone: 'success' | 'warning' | 'error';
    message: string;
    sourceLabel?: string;
    canFallbackNetwork?: boolean;
    policyBlocked?: boolean;
  } | null>(null);
  const [venueSearchQuery, setVenueSearchQuery] = useState('');
  const [venueSearching, setVenueSearching] = useState(false);
  const [venueSearchResults, setVenueSearchResults] = useState<PlaceSearchResult[]>([]);
  const [formIsVirtual, setFormIsVirtual] = useState(false);
  const [formVirtualLink, setFormVirtualLink] = useState('');
  const [formOrganizer, setFormOrganizer] = useState('Grace Cathedral Pastoral Team');
  const [formBannerImage, setFormBannerImage] = useState('');
  const [formRegRequired, setFormRegRequired] = useState(false);
  const [formMaxAttendees, setFormMaxAttendees] = useState<number>(100);
  const [formDescription, setFormDescription] = useState('');
  const [formStatus, setFormStatusState] = useState<'upcoming' | 'ongoing' | 'completed' | 'cancelled'>('upcoming');

  // Recurrence & Dedicated Event Treasury Account Form State
  const [formRecurrence, setFormRecurrence] = useState<EventRecurrence>('one_time');
  const [formRecurrenceNth, setFormRecurrenceNth] = useState<number>(2);
  const [formRecurrenceWeekday, setFormRecurrenceWeekday] = useState<number>(0);
  const [formExcludedMonths, setFormExcludedMonths] = useState<number[]>([]); // Default no excluded months
  const [formWeeklyDays, setFormWeeklyDays] = useState<number[]>([0]); // 0 = Sunday
  const [formJanFirstSundayException, setFormJanFirstSundayException] = useState<boolean>(true); // Default true for Monthly Combined
  const [formQuarterlyStartMonth, setFormQuarterlyStartMonth] = useState<number>(11); // 11 = December
  const [formIsCombinedService, setFormIsCombinedService] = useState<boolean>(false);
  const [formRecurrencePattern, setFormRecurrencePattern] = useState('');
  const [formRecurringAllowance, setFormRecurringAllowance] = useState<number>(15000);
  const [formAccountNumber, setFormAccountNumber] = useState('');
  const [formHasFundingAccount, setFormHasFundingAccount] = useState<boolean>(true);

  // Sub view mode: Occurrences vs Definitions
  const [eventsSubView, setEventsSubView] = useState<'occurrences' | 'definitions'>('occurrences');

  // Generated Occurrences Calendar View State
  const [calCurrentDate, setCalCurrentDate] = useState<Date>(new Date());
  const [selectedCalDateStr, setSelectedCalDateStr] = useState<string | null>(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  });
  const [occDisplayMode, setOccDisplayMode] = useState<'calendar' | 'list'>('calendar');

  // Single Occurrence Override Modal State
  const [showOverrideModal, setShowOverrideModal] = useState<EventOccurrence | null>(null);
  const [overrideAction, setOverrideAction] = useState<'cancel' | 'reschedule' | 'modify'>('reschedule');
  const [overrideNewTime, setOverrideNewTime] = useState<string>('');
  const [overrideNewLocation, setOverrideNewLocation] = useState<string>('');
  const [overrideNotes, setOverrideNotes] = useState<string>('');

  // Occurrence Attendance Modal State
  const [showAttendanceModal, setShowAttendanceModal] = useState<EventOccurrence | null>(null);
  const [attendanceHeadcount, setAttendanceHeadcount] = useState<number>(0);

  // Manual Roster Add State
  const [manualMemberId, setManualMemberId] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualEmail, setManualEmail] = useState('');
  const [manualPhone, setManualPhone] = useState('');
  // Recurrence Toast State
  const [recurrenceToast, setRecurrenceToast] = useState<string | null>(null);

  const defaultBannerPresets = [
    { label: 'Worship Service', url: 'https://images.unsplash.com/photo-1510525009512-ad7fc13eefab?auto=format&fit=crop&w=1200&q=80' },
    { label: 'Conference / Summit', url: 'https://images.unsplash.com/photo-1475721027785-f74eccf877e2?auto=format&fit=crop&w=1200&q=80' },
    { label: 'Brotherhood / Men', url: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1200&q=80' },
    { label: 'Youth Night', url: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=1200&q=80' },
    { label: 'Outreach & Food Drive', url: 'https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?auto=format&fit=crop&w=1200&q=80' },
    { label: 'Prayer & Candlelight', url: 'https://images.unsplash.com/photo-1544427920-c49ccfb85579?auto=format&fit=crop&w=1200&q=80' }
  ];

  const fetchEventsData = async (silent = false) => {
    if (!silent) setLoading(true);
    const branchClient: any = resolveMemberDataClient(supabase);
    const [evtRes, regRes, profRes, distRes, branchRes] = await Promise.all([
      supabase.from('events').select('*').order('start_time', { ascending: true }),
      supabase.from('event_registrations').select('*'),
      supabase.from('profiles').select('*').order('first_name', { ascending: true }),
      branchClient.from('districts').select('*').order('name', { ascending: true }),
      branchClient.from('church_branches').select('*').order('name', { ascending: true })
    ]);

    if (evtRes.data) {
      const syncedEvents = await syncPastRecurringEventsAutomatically(evtRes.data as ChurchEvent[]);
      setEvents(syncedEvents);
    }
    if (regRes.data) setRegistrations(regRes.data as EventRegistration[]);
    if (profRes.data) setMembers(profRes.data as Profile[]);
    if (distRes.data) setDistricts(distRes.data as District[]);
    if (branchRes.data) setBranches((branchRes.data as any[]).map(normalizeChurchBranch));
    if (!silent) setLoading(false);
  };

  useEffect(() => {
    fetchEventsData();
    const handleEventsSync = () => fetchEventsData(true);
    window.addEventListener('church_events_updated', handleEventsSync);
    window.addEventListener('church_branches_updated', handleEventsSync);
    return () => {
      window.removeEventListener('church_events_updated', handleEventsSync);
      window.removeEventListener('church_branches_updated', handleEventsSync);
    };
  }, []);

  const districtsById = React.useMemo(
    () => new Map(districts.map(district => [district.id, district])),
    [districts]
  );

  const branchesById = React.useMemo(
    () => new Map(branches.map(branch => [branch.id, branch])),
    [branches]
  );

  const selectedHostingBranch = formBranchId ? branchesById.get(formBranchId) || null : null;

  const branchesForDistrictFilter = React.useMemo(() => {
    if (!formDistrictId) return branches;
    if (formDistrictId === 'standalone') {
      return branches.filter(branch => !branch.district_id);
    }
    return branches.filter(branch => branch.district_id === formDistrictId);
  }, [branches, formDistrictId]);

  const getDefaultHostingBranch = (loadedBranches: ChurchBranch[] = branches): ChurchBranch | null => {
    if (loadedBranches.length === 0) return null;
    if (profile?.branch_id) {
      const profileBranch = loadedBranches.find(branch => branch.id === profile.branch_id);
      if (profileBranch) return profileBranch;
    }
    return loadedBranches.find(branch => branch.is_main_branch) || loadedBranches[0];
  };

  const applyBranchLocationToForm = (branch: ChurchBranch | null, showFeedback = false) => {
    const branchAddress = formatBranchAddress(branch) || branch?.name || '';
    const coords = branch ? getValidCoordinatePair(branch.latitude, branch.longitude) : null;
    setFormLocation(branchAddress);
    setFormLatitude(coords ? coords.lat : null);
    setFormLongitude(coords ? coords.lng : null);
    setFormLatInput(coords ? String(coords.lat) : '');
    setFormLngInput(coords ? String(coords.lng) : '');
    setFormVenueCustomOverride(false);
    setShowEventMapPicker(Boolean(coords));
    if (showFeedback && branch) {
      if (coords) {
        setEventGpsStatus({
          tone: 'success',
          message: `Populated venue address and GPS coordinates from ${branch.name}.`,
          sourceLabel: `${branch.name} GPS`
        });
      } else {
        setEventGpsStatus({
          tone: 'warning',
          message: `Populated address from ${branch.name}. That branch has no GPS coordinates configured yet.`,
          sourceLabel: 'Branch Address'
        });
      }
    } else {
      setEventGpsStatus(null);
    }
  };

  const handleSelectEventLevel = (nextLevel: EventLevel) => {
    setFormEventLevel(nextLevel);
    if (nextLevel === 'church') {
      setFormDistrictId('');
      if (!formBranchId) {
        const mainBranch = branches.find(b => b.is_main_branch) || getDefaultHostingBranch();
        if (mainBranch && !editingEvent && !formVenueCustomOverride) {
          setFormBranchId(mainBranch.id);
          applyBranchLocationToForm(mainBranch, false);
        }
      }
      return;
    }

    if (nextLevel === 'district') {
      const targetDistrictId =
        (formDistrictId && formDistrictId !== 'standalone' ? formDistrictId : '') ||
        selectedHostingBranch?.district_id ||
        districts[0]?.id ||
        '';
      setFormDistrictId(targetDistrictId);
      if (formBranchId) {
        const currentBranch = branchesById.get(formBranchId);
        if (currentBranch && targetDistrictId && currentBranch.district_id !== targetDistrictId) {
          setFormBranchId('');
        }
      }
      return;
    }

    // Branch level
    if (!formBranchId) {
      const defaultBranch = getDefaultHostingBranch();
      if (defaultBranch) {
        setFormBranchId(defaultBranch.id);
        setFormDistrictId(defaultBranch.district_id || 'standalone');
        if (!editingEvent && !formVenueCustomOverride) {
          applyBranchLocationToForm(defaultBranch, false);
        }
      }
    } else if (selectedHostingBranch) {
      setFormDistrictId(selectedHostingBranch.district_id || 'standalone');
    }
  };

  const handleSelectHostingDistrict = (nextDistrictId: string) => {
    setFormDistrictId(nextDistrictId);
    const matchingBranches = !nextDistrictId
      ? branches
      : nextDistrictId === 'standalone'
      ? branches.filter(branch => !branch.district_id)
      : branches.filter(branch => branch.district_id === nextDistrictId);

    if (formBranchId && matchingBranches.some(branch => branch.id === formBranchId)) {
      return;
    }

    if (formEventLevel !== 'branch') {
      setFormBranchId('');
      return;
    }

    const nextBranch = matchingBranches[0] || null;
    setFormBranchId(nextBranch?.id || '');
    if (!editingEvent && !formVenueCustomOverride && nextBranch) {
      applyBranchLocationToForm(nextBranch, true);
    }
  };

  const handleSelectHostingBranch = (nextBranchId: string) => {
    setFormBranchId(nextBranchId);
    const branch = nextBranchId ? branchesById.get(nextBranchId) || null : null;
    if (branch) {
      if (formEventLevel !== 'church') {
        setFormDistrictId(branch.district_id || (formDistrictId === 'standalone' ? 'standalone' : ''));
      }
      if (!editingEvent && !formVenueCustomOverride) {
        applyBranchLocationToForm(branch, true);
      }
    }
  };

  const toLocalDateTimeInput = (val: Date | string): string => {
    const dt = typeof val === 'string' ? new Date(val) : new Date(val.getTime());
    if (Number.isNaN(dt.getTime())) {
      return typeof val === 'string' ? val.slice(0, 16) : '';
    }
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    const hh = String(dt.getHours()).padStart(2, '0');
    const mm = String(dt.getMinutes()).padStart(2, '0');
    return `${y}-${m}-${d}T${hh}:${mm}`;
  };

  const openAddModalForDate = (date?: Date) => {
    setEditingEvent(null);
    const baseDate = date ? new Date(date.getTime()) : new Date(Date.now() + 86400000);
    const startDt = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate(), 10, 0, 0, 0);
    const endDt = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate(), 12, 0, 0, 0);
    const startIso = toLocalDateTimeInput(startDt);
    const endIso = toLocalDateTimeInput(endDt);

    const defaultBranch = getDefaultHostingBranch();
    setFormEventLevel('branch');
    setFormDistrictId(defaultBranch?.district_id || '');
    setFormBranchId(defaultBranch?.id || '');

    setFormTitle('');
    setFormCategory('Worship Service');
    setFormAudience('All Congregation');
    setFormStartTime(startIso);
    setFormEndTime(endIso);
    applyBranchLocationToForm(defaultBranch, false);
    setVenueSearchQuery('');
    setVenueSearchResults([]);
    setFormIsVirtual(false);
    setFormVirtualLink('');
    setFormOrganizer('Grace Cathedral Pastoral Team');
    setFormBannerImage(defaultBannerPresets[0].url);
    setFormRegRequired(false);
    setFormMaxAttendees(100);
    setFormDescription('');
    setFormStatusState('upcoming');
    setFormRecurrence('one_time');
    setFormRecurrenceNth(2);
    setFormRecurrenceWeekday(0); // Sunday
    setFormExcludedMonths([]); 
    setFormWeeklyDays([0]);
    setFormJanFirstSundayException(true);
    setFormQuarterlyStartMonth(11); // December
    setFormIsCombinedService(false);
    setFormRecurrencePattern('');
    setFormRecurringAllowance(15000);
    setFormAccountNumber(`EVT-ACC-2026-${Math.floor(100 + Math.random() * 900)}`);
    setFormHasFundingAccount(true);
    setShowFormModal(true);
  };

  const openAddModal = () => openAddModalForDate();

  const openEditModal = (evt: ChurchEvent) => {
    setEditingEvent(evt);
    setFormTitle(evt.title);
    setFormCategory(evt.category);
    const resolvedLevel = resolveEventLevel(evt);
    setFormEventLevel(resolvedLevel);
    setFormAudience(evt.target_audience || 'All Congregation');

    const formatDt = (isoStr: string) => toLocalDateTimeInput(isoStr);
    setFormStartTime(formatDt(evt.start_time));
    setFormEndTime(formatDt(evt.end_time));

    const matchedBranch = evt.branch_id ? branchesById.get(evt.branch_id) || null : null;
    setFormBranchId(evt.branch_id || '');
    setFormDistrictId(
      resolvedLevel === 'church'
        ? ''
        : evt.district_id || matchedBranch?.district_id || ''
    );

    const coords = getValidCoordinatePair(evt.latitude, evt.longitude);
    const branchDefaultAddr = matchedBranch ? (formatBranchAddress(matchedBranch) || matchedBranch.name) : '';
    const existingLocation = (evt.location || '').trim();
    setFormLocation(existingLocation);
    setFormLatitude(coords ? coords.lat : null);
    setFormLongitude(coords ? coords.lng : null);
    setFormLatInput(coords ? String(coords.lat) : '');
    setFormLngInput(coords ? String(coords.lng) : '');
    setFormVenueCustomOverride(
      Boolean(coords) ||
      Boolean(matchedBranch && existingLocation && branchDefaultAddr && existingLocation !== branchDefaultAddr)
    );
    setShowEventMapPicker(Boolean(coords));
    setEventGpsStatus(null);
    setVenueSearchQuery('');
    setVenueSearchResults([]);
    setFormIsVirtual(!!evt.is_virtual);
    setFormVirtualLink(evt.virtual_link || '');
    setFormOrganizer(evt.organizer_name || 'Grace Cathedral Leadership');
    setFormBannerImage(evt.featured_image || defaultBannerPresets[0].url);
    setFormRegRequired(!!evt.registration_required);
    setFormMaxAttendees(evt.max_attendees || 100);
    setFormDescription(evt.description || '');
    setFormStatusState(evt.status || 'upcoming');
    setFormRecurrence(evt.recurrence || 'one_time');
    setFormRecurrenceNth(evt.recurrence_nth || evt.recurrence_config?.week_number || 2);
    setFormRecurrenceWeekday(evt.recurrence_weekday ?? evt.recurrence_config?.weekday ?? 0);
    setFormWeeklyDays(evt.recurrence_config?.days_of_week || [0]);
    setFormQuarterlyStartMonth(evt.recurrence_config?.starting_month ?? 11);
    
    const hasJanEx = evt.recurrence_config?.month_overrides?.some(o => o.month === 0) || evt.recurrence_pattern?.toLowerCase().includes('january');
    setFormJanFirstSundayException(Boolean(hasJanEx));

    const defaultExcluded = evt.excluded_months || [];
    setFormExcludedMonths(defaultExcluded);
    setFormIsCombinedService(Boolean(evt.is_combined_service || evt.title.toLowerCase().includes('combined') || evt.title.toLowerCase().includes('joint')));
    setFormRecurrencePattern(evt.recurrence_pattern || '');
    setFormRecurringAllowance(evt.recurring_funding_allowance || 15000);
    setFormAccountNumber(evt.account_number || `EVT-ACC-2026-${Math.floor(100 + Math.random() * 900)}`);
    setFormHasFundingAccount(evt.has_funding_account !== false);
    setShowFormModal(true);
  };

  const handleImageFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      alert("Image file size should be less than 5MB.");
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        setFormBannerImage(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) return;

    const assignedAccountNum = formAccountNumber.trim() || `EVT-ACC-2026-${Math.floor(100 + Math.random() * 900)}`;

    const recConfig: EventRecurrenceRuleConfig = {
      frequency: formRecurrence === 'weekly' ? 'WEEKLY' :
                 formRecurrence === 'monthly' || formRecurrence === 'nth_weekday_monthly' ? 'MONTHLY' :
                 formRecurrence === 'quarterly' ? 'QUARTERLY' :
                 formRecurrence === 'yearly' ? 'YEARLY' : 'DAILY',
      interval: 1,
      days_of_week: formWeeklyDays,
      weekday: formRecurrenceWeekday,
      week_number: formRecurrenceNth,
      starting_month: formQuarterlyStartMonth,
      anchor_months: formRecurrence === 'quarterly'
        ? (formQuarterlyStartMonth === 11 ? [11, 2, 5, 8] : formQuarterlyStartMonth === 0 ? [0, 3, 6, 9] : [2, 5, 8, 11])
        : undefined,
      month_overrides: (formRecurrence === 'monthly' || formRecurrence === 'nth_weekday_monthly') && formJanFirstSundayException
        ? [{ month: 0, week_number: 1, weekday: formRecurrenceWeekday }]
        : []
    };

    const parsedStart = new Date(formStartTime);
    const parsedEnd = new Date(formEndTime);
    const startIso = !Number.isNaN(parsedStart.getTime()) ? parsedStart.toISOString() : new Date().toISOString();
    const endIso = !Number.isNaN(parsedEnd.getTime()) && parsedEnd.getTime() >= parsedStart.getTime()
      ? parsedEnd.toISOString()
      : new Date(new Date(startIso).getTime() + 7200000).toISOString();

    const coordCheck = validateOptionalCoordinatePair(formLatInput, formLngInput);
    if (!coordCheck.valid) {
      setEventGpsStatus({
        tone: 'error',
        message: coordCheck.error
      });
      return;
    }

    const selectedBranchObj = formBranchId ? branchesById.get(formBranchId) || null : null;
    const effectiveDistrictId =
      formEventLevel === 'church'
        ? null
        : formEventLevel === 'district'
        ? (formDistrictId && formDistrictId !== 'standalone' ? formDistrictId : selectedBranchObj?.district_id || null)
        : (selectedBranchObj?.district_id || (formDistrictId && formDistrictId !== 'standalone' ? formDistrictId : null));

    const payload = {
      title: formTitle.trim(),
      category: formCategory,
      event_level: formEventLevel,
      district_id: effectiveDistrictId,
      target_audience: formAudience,
      start_time: startIso,
      end_time: endIso,
      branch_id: formBranchId || null,
      location: formLocation.trim(),
      latitude: coordCheck.latitude,
      longitude: coordCheck.longitude,
      is_virtual: formIsVirtual,
      virtual_link: formIsVirtual ? formVirtualLink.trim() : '',
      organizer_name: formOrganizer.trim() || 'Grace Cathedral Pastoral Team',
      featured_image: formBannerImage || defaultBannerPresets[0].url,
      registration_required: formRegRequired,
      max_attendees: Number(formMaxAttendees) || 100,
      description: formDescription.trim(),
      status: formStatus,
      recurrence: formRecurrence,
      recurrence_nth: (formRecurrence === 'nth_weekday_monthly' || formRecurrence === 'monthly') ? formRecurrenceNth : undefined,
      recurrence_weekday: (formRecurrence === 'nth_weekday_monthly' || formRecurrence === 'monthly') ? formRecurrenceWeekday : undefined,
      excluded_months: formExcludedMonths,
      is_combined_service: formIsCombinedService,
      recurrence_config: recConfig,
      recurrence_pattern: formRecurrencePattern.trim() || undefined,
      recurring_funding_allowance: Number(formRecurringAllowance) || 15000,
      has_funding_account: formHasFundingAccount,
      account_number: formHasFundingAccount ? assignedAccountNum : undefined
    };

    if (editingEvent) {
      let savedEvent: ChurchEvent;
      try {
        savedEvent = await updateChurchEvent(editingEvent.id, payload);
      } catch (error: any) {
        console.error('Failed to update event:', error);
        setRecurrenceToast(`Unable to update "${payload.title}": ${error?.message || 'The event could not be saved.'}`);
        setTimeout(() => setRecurrenceToast(null), 5000);
        return;
      }
      if (formHasFundingAccount) {
        getEventAccount(savedEvent.id, payload.title, payload.recurring_funding_allowance, assignedAccountNum);
      }
      setRecurrenceToast(`Updated "${payload.title}" and synced to the Church Calendar.`);
      setTimeout(() => setRecurrenceToast(null), 5000);
    } else {
      let savedEvent: ChurchEvent;
      try {
        savedEvent = await createChurchEvent(payload);
      } catch (error: any) {
        console.error('Failed to create event:', error);
        setRecurrenceToast(`Unable to create "${payload.title}": ${error?.message || 'The event could not be saved.'}`);
        setTimeout(() => setRecurrenceToast(null), 5000);
        return;
      }
      if (formHasFundingAccount) {
        getEventAccount(savedEvent.id, payload.title, payload.recurring_funding_allowance, assignedAccountNum);
      }
      setRecurrenceToast(`Published "${payload.title}" to the Church Calendar and Member Portal.`);
      setTimeout(() => setRecurrenceToast(null), 5000);
    }

    setShowFormModal(false);
    await fetchEventsData();
  };

  const handleDeleteEvent = async (eventId: string) => {
    if (!confirm("Cancel this church event? The event and its registration history will be retained.")) return;
    try {
      const cancelled = await cancelChurchEvent(eventId);
      setEvents(prev => prev.map(event => event.id === eventId ? { ...event, status: cancelled.status } : event));
      if (workspaceEvent?.id === eventId) setWorkspaceEvent(null);
      if (showRosterModal?.id === eventId) setShowRosterModal(null);
      if (editingEvent?.id === eventId) setShowFormModal(false);
    } catch (error: any) {
      console.warn("Event cancellation failed:", error);
      alert(error?.message || "The event could not be cancelled.");
    }
  };

  const handleManualRegisterMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showRosterModal) return;

    let memberName = manualName.trim();
    let memberEmail = manualEmail.trim();
    let memberPhone = manualPhone.trim();

    if (manualMemberId) {
      const found = members.find(m => m.id === manualMemberId);
      if (found) {
        memberName = `${found.first_name} ${found.last_name}`;
        memberEmail = found.email;
        memberPhone = found.phone || '';
      }
    }

    if (manualMemberId) {
      await registerEventMember({
        eventId: showRosterModal.id,
        memberId: manualMemberId,
        email: memberEmail || null,
        phone: memberPhone || null
      });
    } else {
      if (!memberName) return;
      await registerEventGuest({
        eventId: showRosterModal.id,
        name: memberName,
        email: memberEmail || null,
        phone: memberPhone || null
      });
    }

    setManualMemberId('');
    setManualName('');
    setManualEmail('');
    setManualPhone('');
    await fetchEventsData();
  };

  const handleRemoveRegistration = async (regId: string) => {
    if (!confirm("Remove this attendee from the registration roster?")) return;
    await cancelEventRegistration(regId);
    await fetchEventsData();
  };

  const exportRosterCSV = (evt: ChurchEvent) => {
    const evtRegs = registrations.filter(r => r.event_id === evt.id);
    if (evtRegs.length === 0) {
      alert("No registrations to export for this event.");
      return;
    }

    const headers = "Name,Email,Phone,Registered At,Status\n";
    const rows = evtRegs.map(r => 
      `"${r.member_name}","${r.email}","${r.phone || ''}","${new Date(r.registered_at).toLocaleString()}","${r.status}"`
    ).join("\n");

    const blob = new Blob([headers + rows], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `event_roster_${evt.title.replace(/\s+/g, '_').toLowerCase()}.csv`;
    a.click();
  };

  const categoriesList = ['All', 'Worship Service', 'Special Service', 'Conference', 'Youth Event', 'Community Outreach', 'Prayer & Fasting', 'Department Meeting', 'Fellowship & Social'];
  const audienceList = ['All', 'All Congregation', 'Youth & Teens', 'Men', 'Women', 'Leaders & Workers', 'Children'];

  const getCategoryBadgeStyle = (category: string) => {
    switch (category) {
      case 'Worship Service': return 'bg-indigo-100 text-indigo-800 border-indigo-200';
      case 'Conference': return 'bg-purple-100 text-purple-800 border-purple-200';
      case 'Youth Event': return 'bg-pink-100 text-pink-800 border-pink-200';
      case 'Community Outreach': return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      case 'Prayer & Fasting': return 'bg-amber-100 text-amber-800 border-amber-200';
      case 'Special Service': return 'bg-cyan-100 text-cyan-800 border-cyan-200';
      case 'Department Meeting': return 'bg-slate-100 text-slate-800 border-slate-200';
      default: return 'bg-blue-100 text-blue-800 border-blue-200';
    }
  };

  const recurrenceFilterList = [
    { value: 'All', label: 'All Recurrence' },
    { value: 'weekly', label: '📅 Weekly Programs' },
    { value: 'monthly', label: '🔄 Monthly Programs' },
    { value: 'quarterly', label: '🏛️ Quarterly Programs' },
    { value: 'yearly', label: '🌟 Yearly Programs' },
    { value: 'one_time', label: '⚡ One-Time Events' }
  ];

  const filteredEvents = events.filter(evt => {
    const matchesSearch = evt.title.toLowerCase().includes(search.toLowerCase()) || 
                          evt.location.toLowerCase().includes(search.toLowerCase()) ||
                          evt.description.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = selectedCategory === 'All' || evt.category === selectedCategory;
    const matchesLevel = selectedEventLevel === 'All' || resolveEventLevel(evt) === selectedEventLevel;
    const matchesAudience = selectedAudience === 'All' || evt.target_audience === selectedAudience;
    const matchesStatus = selectedStatus === 'all' || evt.status === selectedStatus;
    const matchesRecurrence = selectedRecurrence === 'All' || (evt.recurrence || 'one_time') === selectedRecurrence;

    return matchesSearch && matchesCategory && matchesLevel && matchesAudience && matchesStatus && matchesRecurrence;
  });

  const isFilterActive = search !== '' || selectedCategory !== 'All' || selectedEventLevel !== 'All' || selectedAudience !== 'All' || selectedStatus !== 'all' || selectedRecurrence !== 'All';

  const resetFilters = () => {
    setSearch('');
    setSelectedCategory('All');
    setSelectedEventLevel('All');
    setSelectedAudience('All');
    setSelectedStatus('all');
    setSelectedRecurrence('All');
  };

  const totalRegistrations = registrations.length;
  const upcomingCount = events.filter(e => e.status === 'upcoming').length;
  const virtualCount = events.filter(e => e.is_virtual).length;

  // Calendar Logic
  const year = currentMonthDate.getFullYear();
  const month = currentMonthDate.getMonth();
  const firstDayIndex = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const prevDaysInMonth = new Date(year, month, 0).getDate();
  const totalGridCells = Math.ceil((firstDayIndex + daysInMonth) / 7) * 7;

  const today = new Date();

  // Render Grid View
  const renderGridView = () => (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
      {filteredEvents.map(evt => {
        const startDate = new Date(evt.start_time);
        const endDate = new Date(evt.end_time);
        const isMultiDay = startDate.toDateString() !== endDate.toDateString();
        const dateStr = isMultiDay 
          ? `${startDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} - ${endDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
          : startDate.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
        const timeStr = `${startDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })} - ${endDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
        const evtRegs = registrations.filter(r => r.event_id === evt.id);
        const registeredCount = evt.registered_count || evtRegs.length;
        const isOneTime = !evt.recurrence || evt.recurrence === 'one_time';
        const evtTemporal = evt.status === 'cancelled'
          ? 'upcoming'
          : getEventTemporalStatus(evt.start_time, evt.end_time, Date.now(), evt.status);
        const isPastOneTime = isOneTime && evt.status !== 'cancelled' && evtTemporal === 'past';
        const isLiveNow = evt.status !== 'cancelled' && evtTemporal === 'ongoing';

        return (
          <div
            key={evt.id}
            className={`rounded-2xl sm:rounded-3xl border overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col justify-between group min-w-0 ${
              isPastOneTime
                ? 'bg-slate-50/75 border-slate-200/90 opacity-85 hover:opacity-100'
                : 'bg-white border-slate-200'
            }`}
          >
            <div>
              {/* Banner Image Header */}
              <div className="relative h-40 sm:h-44 w-full bg-slate-900 overflow-hidden">
                <img
                  src={evt.featured_image || defaultBannerPresets[0].url}
                  alt={evt.title}
                  className={`w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ${
                    isPastOneTime ? 'grayscale opacity-65' : ''
                  }`}
                  referrerPolicy="no-referrer"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-900/90 via-slate-900/30 to-transparent" />

                <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-1.5 flex-wrap">
                  <div className="flex items-center gap-1 flex-wrap">
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border shadow-xs ${getCategoryBadgeStyle(evt.category)}`}>
                      {evt.category}
                    </span>
                    {(() => {
                      const rec = getRecurrenceBadge(evt.recurrence);
                      return (
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border shadow-xs flex items-center gap-1 ${rec.badgeColor}`}>
                          <span>{rec.icon}</span>
                          <span className="truncate max-w-[110px]">{rec.label}</span>
                        </span>
                      );
                    })()}
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                    evt.status === 'cancelled' ? 'bg-rose-100 text-rose-800' :
                    isLiveNow ? 'bg-rose-600 text-white animate-pulse' :
                    isPastOneTime ? 'bg-slate-700 text-slate-200' :
                    evt.status === 'upcoming' ? 'bg-emerald-500 text-white' :
                    'bg-slate-700 text-slate-200'
                  }`}>
                    {evt.status === 'cancelled'
                      ? 'cancelled'
                      : isLiveNow
                      ? 'Happening Now'
                      : isPastOneTime
                      ? 'Ended'
                      : evt.status}
                  </span>
                </div>

                <div className="absolute bottom-3 left-3 right-3 text-white">
                  <div className={`flex items-center gap-1.5 text-[11px] font-bold ${isPastOneTime ? 'text-slate-300' : 'text-amber-300'}`}>
                    <CalendarIcon size={13} />
                    <span>{isPastOneTime ? `Ended · ${dateStr}` : dateStr}</span>
                  </div>
                </div>
              </div>

              {/* Body Content */}
              <div className="p-4 sm:p-5 space-y-3">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-slate-500 mb-1">
                    {(() => {
                      const level = resolveEventLevel(evt);
                      const meta = getEventLevelMeta(level);
                      const evtDistrict = evt.district_id ? districtsById.get(evt.district_id) : null;
                      const evtBranch = evt.branch_id ? branchesById.get(evt.branch_id) : null;
                      const scopeTarget =
                        level === 'church'
                          ? evtBranch ? `Host: ${evtBranch.name}` : 'All Districts & Branches'
                          : level === 'district'
                          ? (evtDistrict?.name || (evtBranch?.district_id ? districtsById.get(evtBranch.district_id)?.name : '') || 'District Scope')
                          : (evtBranch?.name || 'Local Branch');
                      return (
                        <>
                          <span className={meta.textColor}>{meta.label}</span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate text-slate-600 font-semibold">{scopeTarget}</span>
                        </>
                      );
                    })()}
                  </div>
                  <h4 className="font-extrabold text-slate-900 text-base leading-snug mb-1">{evt.title}</h4>
                  <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">{evt.description}</p>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs text-slate-600">
                  <div className="flex items-center gap-2 font-medium">
                    <Clock size={14} className="text-indigo-600 shrink-0" />
                    <span>{timeStr}</span>
                  </div>
                  <div className="flex items-center gap-2 font-medium">
                    <MapPin size={14} className="text-indigo-600 shrink-0" />
                    <span className="truncate">
                      {(() => {
                        const locInfo = resolveEventLocation({ event: evt, branchesById });
                        return locInfo.hostingBranch
                          ? `${locInfo.displayLocation} · ${locInfo.hostingBranch.name}`
                          : locInfo.displayLocation;
                      })()}
                    </span>
                  </div>
                  {evt.recurrence_pattern && (
                    <div className="flex items-center gap-2 text-purple-700 font-bold text-[11px]">
                      <span>🔁</span>
                      <span className="truncate">{evt.recurrence_pattern}</span>
                    </div>
                  )}
                  {evt.is_virtual && (
                    <div className="flex items-center gap-2 text-rose-600 font-bold">
                      <Radio size={14} className="animate-pulse shrink-0" />
                      <span>Online Stream Enabled</span>
                    </div>
                  )}
                  {(evt.is_combined_service || evt.title.toLowerCase().includes('combined') || evt.title.toLowerCase().includes('joint')) ? (
                    <div className="p-2 bg-amber-50 rounded-xl border border-amber-200 text-[10px] font-extrabold text-amber-900 flex items-center gap-1.5">
                      <span>✨</span>
                      <span>Combined Service (Preempts Standard Weekly Gathering)</span>
                    </div>
                  ) : (
                    detectedConflicts.find(c => c.preemptedEventId === evt.id) && (
                      <div className="p-2 bg-purple-50 rounded-xl border border-purple-200 text-[10px] font-bold text-purple-900 flex items-center gap-1.5">
                        <span>⚠️</span>
                        <span>Merged into Combined Service on this date</span>
                      </div>
                    )
                  )}
                </div>

                {/* Registration Progress Bar */}
                {evt.registration_required && (
                  <div className="p-3 bg-indigo-50/60 rounded-2xl border border-indigo-100 space-y-1.5">
                    <div className="flex justify-between items-center text-[11px] font-bold">
                      <span className="text-indigo-900">Registered Congregants</span>
                      <span className="text-indigo-700">{registeredCount} / {evt.max_attendees || 100}</span>
                    </div>
                    <div className="w-full bg-indigo-200 rounded-full h-1.5 overflow-hidden">
                      <div 
                        className="bg-indigo-600 h-1.5 rounded-full transition-all"
                        style={{ width: `${Math.min(100, (registeredCount / (evt.max_attendees || 100)) * 100)}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Automatic Recurrence Next Cycle Pill */}
                {evt.recurrence && evt.recurrence !== 'one_time' && (
                  <div className="p-2.5 bg-purple-50/80 rounded-2xl border border-purple-200/80 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="text-[10px] font-black uppercase text-purple-900 block">Next Auto-Cycle</span>
                      <span className="font-bold text-slate-800 text-[11px] truncate block">
                        {calculateNextRecurrenceDate(evt.start_time, evt.end_time, evt.recurrence, evt).formattedNextStart}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded-lg bg-purple-100 text-purple-800 font-bold text-[10px] shrink-0">
                      Auto-Recurs
                    </span>
                  </div>
                )}

                {/* Dedicated Event Account & Treasury Balance Pill */}
                {(() => {
                  if (evt.has_funding_account === false) {
                    return (
                      <div 
                        onClick={() => setWorkspaceEvent(evt)}
                        className="p-2.5 bg-slate-50/70 hover:bg-slate-100/70 rounded-2xl border border-slate-100 transition-all flex items-center justify-between text-xs cursor-pointer"
                        title="Open Workspace (Non-funded event)"
                      >
                        <div className="flex items-center gap-1.5 font-bold text-slate-500 text-[11px]">
                          <Landmark size={14} className="text-slate-400 shrink-0" />
                          <span>No Dedicated Funding Account</span>
                        </div>
                        <span className="text-[9px] text-slate-400 font-bold uppercase bg-slate-200/60 px-2 py-0.5 rounded-full">
                          Standard Gathering
                        </span>
                      </div>
                    );
                  }
                  const acc = getEventAccount(evt.id, evt.title, evt.recurring_funding_allowance);
                  return (
                    <div 
                      onClick={() => setWorkspaceEvent(evt)}
                      className="p-2.5 bg-slate-50 hover:bg-emerald-50/50 rounded-2xl border border-slate-100 hover:border-emerald-200 transition-all flex items-center justify-between gap-2 text-xs cursor-pointer min-w-0"
                      title="Open Workspace to manage this dedicated event funding account"
                    >
                      <div className="flex items-center gap-1.5 font-bold text-slate-700 min-w-0 flex-1">
                        <Landmark size={14} className="text-emerald-600 shrink-0" />
                        <div className="min-w-0">
                          <span className="font-mono text-[11px] text-slate-900 block font-extrabold truncate">{evt.account_number || acc.account_number}</span>
                          <span className="text-[9px] text-slate-400 block font-normal">Dedicated Fund</span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-[9px] text-slate-400 block font-bold uppercase leading-none">Cash Balance</span>
                        <span className="text-xs font-black text-emerald-700 font-mono tabular-nums">
                          SLE {acc.current_balance.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Card Footer Actions */}
            <div className="p-3 sm:p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap sm:flex-nowrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  onClick={() => setWorkspaceEvent(evt)}
                  className="min-h-[40px] sm:min-h-0 px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
                  title="Open Event Workspace"
                >
                  <Layers size={14} />
                  <span>Workspace</span>
                </button>
                <button
                  onClick={() => setShowRosterModal(evt)}
                  className="min-h-[40px] sm:min-h-0 px-2.5 py-2 bg-white hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 text-indigo-700 rounded-xl text-xs font-bold transition-all flex items-center gap-1 cursor-pointer tabular-nums"
                >
                  <Users size={14} />
                  <span>RSVPs ({registeredCount})</span>
                </button>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => openEditModal(evt)}
                  title="Edit Event"
                  aria-label="Edit Event"
                  className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2 text-slate-600 hover:text-indigo-600 hover:bg-white rounded-xl border border-transparent hover:border-slate-200 transition-all cursor-pointer flex items-center justify-center"
                >
                  <Edit size={15} />
                </button>
                <button
                  onClick={() => handleDeleteEvent(evt.id)}
                  title="Cancel Event"
                  aria-label="Cancel Event"
                  className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-all cursor-pointer flex items-center justify-center"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );

  // Render Table View
  const renderTableView = () => (
    <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-xs">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs min-w-[700px]">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-extrabold uppercase tracking-wider text-[10px]">
              <th className="p-4">Event & Category</th>
              <th className="p-4">Recurrence</th>
              <th className="p-4">Dedicated Account</th>
              <th className="p-4">Date & Time</th>
              <th className="p-4">Location</th>
              <th className="p-4">Target Audience</th>
              <th className="p-4">RSVPs</th>
              <th className="p-4">Status</th>
              <th className="p-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
            {filteredEvents.map(evt => {
              const startDate = new Date(evt.start_time);
              const evtRegs = registrations.filter(r => r.event_id === evt.id);
              const registeredCount = evt.registered_count || evtRegs.length;
              const rec = getRecurrenceBadge(evt.recurrence);
              const acc = getEventAccount(evt.id, evt.title, evt.recurring_funding_allowance);

              return (
                <tr key={evt.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="p-4">
                    <div className="font-bold text-slate-900 text-sm">{evt.title}</div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px] font-bold">
                      <span className={`px-2 py-0.5 rounded-md border ${getCategoryBadgeStyle(evt.category)}`}>
                        {evt.category}
                      </span>
                      {(() => {
                        const lvl = resolveEventLevel(evt);
                        const meta = getEventLevelMeta(lvl);
                        return <span className={meta.textColor}>{meta.label}</span>;
                      })()}
                    </div>
                  </td>
                  <td className="p-4 whitespace-nowrap">
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border flex items-center gap-1 w-fit ${rec.badgeColor}`}>
                      <span>{rec.icon}</span>
                      <span>{rec.label}</span>
                    </span>
                    {evt.recurrence_pattern && (
                      <span className="text-[10px] text-slate-500 block mt-0.5 font-medium">{evt.recurrence_pattern}</span>
                    )}
                  </td>
                  <td className="p-4 whitespace-nowrap">
                    <div className="font-mono font-bold text-slate-900 text-xs flex items-center gap-1">
                      <Landmark size={13} className="text-emerald-600" />
                      <span>{evt.account_number || acc.account_number}</span>
                    </div>
                    <div className="text-[10px] font-black text-emerald-700 font-mono mt-0.5">
                      Bal: SLE {acc.current_balance.toLocaleString()}
                    </div>
                  </td>
                  <td className="p-4 whitespace-nowrap">
                    <div className="font-bold text-slate-800">{startDate.toLocaleDateString()}</div>
                    <div className="text-[10px] text-slate-400">{startDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                  </td>
                  <td className="p-4 truncate max-w-[200px]">
                    {(() => {
                      const locInfo = resolveEventLocation({ event: evt, branchesById });
                      return locInfo.hostingBranch
                        ? `${locInfo.displayLocation} (${locInfo.hostingBranch.name})`
                        : locInfo.displayLocation;
                    })()}
                  </td>
                  <td className="p-4 whitespace-nowrap font-bold text-slate-600">
                    {evt.target_audience || 'All'}
                  </td>
                  <td className="p-4 whitespace-nowrap">
                    <span className="px-2.5 py-1 bg-indigo-50 text-indigo-700 rounded-lg font-black">
                      {registeredCount} {evt.max_attendees ? `/ ${evt.max_attendees}` : ''}
                    </span>
                  </td>
                  <td className="p-4 whitespace-nowrap">
                    {(() => {
                      const isOneTime = !evt.recurrence || evt.recurrence === 'one_time';
                      const evtTemporal = evt.status === 'cancelled'
                        ? 'upcoming'
                        : getEventTemporalStatus(evt.start_time, evt.end_time, Date.now(), evt.status);
                      const isPastOneTime = isOneTime && evt.status !== 'cancelled' && evtTemporal === 'past';
                      const isLiveNow = evt.status !== 'cancelled' && evtTemporal === 'ongoing';
                      return (
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          evt.status === 'cancelled' ? 'bg-rose-100 text-rose-800' :
                          isLiveNow ? 'bg-rose-100 text-rose-800' :
                          isPastOneTime ? 'bg-slate-100 text-slate-600' :
                          evt.status === 'upcoming' ? 'bg-emerald-100 text-emerald-800' :
                          'bg-slate-100 text-slate-700'
                        }`}>
                          {evt.status === 'cancelled'
                            ? 'cancelled'
                            : isLiveNow
                            ? 'Live Now'
                            : isPastOneTime
                            ? 'Ended'
                            : evt.status}
                        </span>
                      );
                    })()}
                  </td>
                  <td className="p-4 text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => setWorkspaceEvent(evt)}
                        className="px-2.5 py-1 bg-indigo-600 text-white hover:bg-indigo-700 rounded-lg text-xs font-bold transition-all flex items-center gap-1 cursor-pointer shadow-xs"
                        title="Open Event Control Workspace"
                      >
                        <Layers size={13} />
                        <span>Workspace</span>
                      </button>
                      <button
                        onClick={() => setShowRosterModal(evt)}
                        className="p-1.5 bg-indigo-50 text-indigo-700 rounded-lg font-bold hover:bg-indigo-100 transition-colors"
                        title="View Attendees"
                      >
                        <Users size={14} />
                      </button>
                      <button
                        onClick={() => openEditModal(evt)}
                        className="p-1.5 text-slate-600 hover:text-indigo-600 rounded-lg hover:bg-slate-100"
                        title="Edit Event"
                      >
                        <Edit size={14} />
                      </button>
                      <button
                        onClick={() => handleDeleteEvent(evt.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50"
                        title="Cancel Event"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );

  // Render Calendar View
  const renderCalendarView = () => (
    <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
      {/* Calendar Header */}
      <div className="p-4 sm:p-6 bg-slate-900 text-white flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-indigo-600/30 text-indigo-300 flex items-center justify-center font-bold border border-indigo-500/20">
            <CalendarIcon size={20} />
          </div>
          <div className="text-center sm:text-left">
            <h3 className="text-lg sm:text-xl font-black text-white tracking-tight">
              {currentMonthDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
            </h3>
            <p className="text-xs text-slate-400">Monthly Worship Schedule & Event Grid</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setCurrentMonthDate(new Date(year, month - 1, 1))}
            className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl transition-colors cursor-pointer"
            title="Previous Month"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            onClick={() => setCurrentMonthDate(new Date())}
            className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
          >
            Today
          </button>
          <button
            onClick={() => setCurrentMonthDate(new Date(year, month + 1, 1))}
            className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl transition-colors cursor-pointer"
            title="Next Month"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      {/* Weekday Names Header */}
      <div className="grid grid-cols-7 border-b border-slate-200 text-center font-bold text-[11px] uppercase tracking-wider text-slate-500 bg-slate-50">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
          <div key={day} className="py-2.5 sm:py-3 border-r last:border-r-0 border-slate-200">
            <span className="hidden sm:inline">{day}</span>
            <span className="sm:hidden">{day.charAt(0)}</span>
          </div>
        ))}
      </div>

      {/* Monthly Days Grid */}
      <div className="grid grid-cols-7 divide-x divide-y divide-slate-200 bg-slate-100">
        {Array.from({ length: totalGridCells }).map((_, index) => {
          let dayNum = 0;
          let isCurrentMonth = false;

          if (index < firstDayIndex) {
            dayNum = prevDaysInMonth - firstDayIndex + index + 1;
          } else if (index < firstDayIndex + daysInMonth) {
            dayNum = index - firstDayIndex + 1;
            isCurrentMonth = true;
          } else {
            dayNum = index - (firstDayIndex + daysInMonth) + 1;
          }

          const cellDate = isCurrentMonth 
            ? new Date(year, month, dayNum)
            : index < firstDayIndex 
              ? new Date(year, month - 1, dayNum)
              : new Date(year, month + 1, dayNum);

          const isTodayCell = isCurrentMonth && 
            dayNum === today.getDate() && 
            month === today.getMonth() && 
            year === today.getFullYear();

          const cellEvts = isCurrentMonth ? filteredEvents.filter(evt => {
            const s = new Date(evt.start_time);
            return s.getFullYear() === year && s.getMonth() === month && s.getDate() === dayNum;
          }) : [];

          const cellDateKey = `${cellDate.getFullYear()}-${String(cellDate.getMonth() + 1).padStart(2, '0')}-${String(cellDate.getDate()).padStart(2, '0')}`;
          const todayKeyStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
          const isPastCell = isCurrentMonth && cellDateKey < todayKeyStr;

          return (
            <div
              key={index}
              className={`min-h-[90px] sm:min-h-[120px] p-1.5 sm:p-2 flex flex-col justify-between transition-colors ${
                !isCurrentMonth
                  ? 'bg-slate-50/60 text-slate-300'
                  : isPastCell
                  ? 'bg-slate-50/75 hover:bg-slate-100/70'
                  : 'bg-white hover:bg-slate-50/80'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`text-xs font-bold w-6 h-6 rounded-full flex items-center justify-center ${
                    isTodayCell 
                      ? 'bg-indigo-600 text-white shadow-xs' 
                      : !isCurrentMonth
                      ? 'text-slate-300'
                      : isPastCell
                      ? 'text-slate-400'
                      : 'text-slate-800'
                  }`}
                >
                  {dayNum}
                </span>

                {isCurrentMonth && (
                  <button
                    onClick={() => openAddModalForDate(cellDate)}
                    className="opacity-0 group-hover:opacity-100 hover:opacity-100 p-0.5 text-slate-400 hover:text-indigo-600 transition-opacity cursor-pointer rounded"
                    title="Add event on this date"
                  >
                    <Plus size={14} />
                  </button>
                )}
              </div>

              {/* Day Events Pills */}
              <div className="space-y-1 mt-1 flex-1 overflow-y-auto max-h-[80px]">
                {cellEvts.map(evt => {
                  const evtTemporal = getEventTemporalStatus(evt.start_time, evt.end_time, Date.now(), evt.status);
                  const isPastEvt = evtTemporal === 'past';
                  return (
                    <div
                      key={evt.id}
                      onClick={() => setWorkspaceEvent(evt)}
                      className={`p-1 px-1.5 rounded-lg border text-[10px] font-bold truncate cursor-pointer transition-all hover:scale-[1.02] shadow-2xs ${
                        isPastEvt
                          ? 'bg-slate-100 text-slate-500 border-slate-200 opacity-75'
                          : getCategoryBadgeStyle(evt.category)
                      }`}
                      title={`${evt.title} (${new Date(evt.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})${isPastEvt ? ' · Ended' : ''} - Click to open Event Workspace`}
                    >
                      <span className="block truncate">{evt.title}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  // Render Occurrences Calendar / Timeline View
  const renderOccurrencesView = () => {
    // Generate occurrences across a broad window centered around calCurrentDate
    const viewYear = calCurrentDate.getFullYear();
    const viewMonth = calCurrentDate.getMonth(); // 0-indexed
    const rangeStart = new Date(viewYear, viewMonth - 2, 1);
    const rangeEnd = new Date(viewYear, viewMonth + 3, 0);

    const rawGenerated = events.flatMap(evt => generateEventOccurrences(evt, rangeStart, rangeEnd));
    const allGenerated = resolveOccurrencePreemption(rawGenerated);

    const filteredOccs = allGenerated.filter(occ => {
      const q = search.toLowerCase();
      const matchesSearch = occ.event_title.toLowerCase().includes(q) ||
                            (occ.location || '').toLowerCase().includes(q) ||
                            occ.occurrence_date.includes(q);
      const matchesCategory = selectedCategory === 'All' || occ.category === selectedCategory;
      const matchesLevel = selectedEventLevel === 'All' || resolveEventLevel(occ) === selectedEventLevel;
      const matchesStatus = selectedStatus === 'all' || occ.status === selectedStatus;
      return matchesSearch && matchesCategory && matchesLevel && matchesStatus;
    });

    const monthNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];

    // Calendar grid calculations
    const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay(); // 0 = Sun
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();

    const todayObj = new Date();
    const todayStr = `${todayObj.getFullYear()}-${String(todayObj.getMonth() + 1).padStart(2, '0')}-${String(todayObj.getDate()).padStart(2, '0')}`;

    // Build grid cells (42 total)
    const gridCells: Array<{
      dayNum: number;
      isCurrentMonth: boolean;
      dateStr: string;
      events: EventOccurrence[];
    }> = [];

    // Prev month padding
    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      const dNum = prevMonthDays - i;
      const prevM = viewMonth === 0 ? 11 : viewMonth - 1;
      const prevY = viewMonth === 0 ? viewYear - 1 : viewYear;
      const dStr = `${prevY}-${String(prevM + 1).padStart(2, '0')}-${String(dNum).padStart(2, '0')}`;
      gridCells.push({
        dayNum: dNum,
        isCurrentMonth: false,
        dateStr: dStr,
        events: filteredOccs.filter(o => o.occurrence_date === dStr)
      });
    }

    // Current month days
    for (let d = 1; d <= daysInMonth; d++) {
      const dStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      gridCells.push({
        dayNum: d,
        isCurrentMonth: true,
        dateStr: dStr,
        events: filteredOccs.filter(o => o.occurrence_date === dStr)
      });
    }

    // Next month padding
    const remainingCells = 42 - gridCells.length;
    for (let d = 1; d <= remainingCells; d++) {
      const nextM = viewMonth === 11 ? 0 : viewMonth + 1;
      const nextY = viewMonth === 11 ? viewYear + 1 : viewYear;
      const dStr = `${nextY}-${String(nextM + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      gridCells.push({
        dayNum: d,
        isCurrentMonth: false,
        dateStr: dStr,
        events: filteredOccs.filter(o => o.occurrence_date === dStr)
      });
    }

    const activeSelectedDate = selectedCalDateStr || todayStr;
    const selectedDayEvents = filteredOccs.filter(o => o.occurrence_date === activeSelectedDate);

    // Formatted date string for selected day header
    const activeDateObj = new Date(activeSelectedDate + 'T00:00:00');
    const formattedSelectedDate = activeDateObj.toLocaleDateString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });

    return (
      <div className="space-y-4 sm:space-y-5">
        {/* TOP TOOLBAR: MONTH NAVIGATION & MODE TOGGLE */}
        <div className="bg-white p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center font-bold shadow-md shadow-indigo-100 shrink-0">
              <CalendarIcon size={20} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h4 className="font-extrabold text-slate-900 text-base sm:text-lg">
                  {monthNames[viewMonth]} {viewYear}
                </h4>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-indigo-100 text-indigo-800 border border-indigo-200 tabular-nums">
                  {filteredOccs.length} Dates Calculated
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
                Interactive church schedule calendar. Tap any day to inspect programs, log headcount, or override occurrences.
              </p>
            </div>
          </div>

          <div className="flex flex-col xs:flex-row sm:flex-row flex-wrap items-stretch sm:items-center justify-between sm:justify-end gap-2">
            {/* Prev / Today / Next Controls */}
            <div className="flex items-center justify-between sm:justify-start gap-1 bg-slate-100 p-1 rounded-2xl border border-slate-200">
              <button
                type="button"
                onClick={() => setCalCurrentDate(new Date(viewYear, viewMonth - 1, 1))}
                className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2 rounded-xl text-slate-700 hover:bg-white hover:shadow-2xs transition-all cursor-pointer flex items-center justify-center"
                title="Previous Month"
                aria-label="Previous Month"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setCalCurrentDate(now);
                  setSelectedCalDateStr(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`);
                }}
                className="min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-xl text-xs font-black text-indigo-700 hover:bg-white hover:shadow-2xs transition-all cursor-pointer"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setCalCurrentDate(new Date(viewYear, viewMonth + 1, 1))}
                className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2 rounded-xl text-slate-700 hover:bg-white hover:shadow-2xs transition-all cursor-pointer flex items-center justify-center"
                title="Next Month"
                aria-label="Next Month"
              >
                <ChevronRight size={16} />
              </button>
            </div>

            {/* View Mode Toggle: Calendar vs List */}
            <div className="grid grid-cols-2 sm:flex items-center gap-1 bg-slate-100 p-1 rounded-2xl border border-slate-200">
              <button
                type="button"
                onClick={() => setOccDisplayMode('calendar')}
                className={`min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                  occDisplayMode === 'calendar' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutGrid size={14} />
                <span>Calendar Grid</span>
              </button>
              <button
                type="button"
                onClick={() => setOccDisplayMode('list')}
                className={`min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                  occDisplayMode === 'list' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <List size={14} />
                <span>Timeline Cards</span>
              </button>
            </div>
          </div>
        </div>

        {/* CALENDAR DISPLAY MODE */}
        {occDisplayMode === 'calendar' ? (
          <div className="space-y-4 sm:space-y-6">
            {/* MONTHLY CALENDAR GRID */}
            <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs p-2.5 sm:p-5 space-y-2.5 sm:space-y-3">
              {/* Day Headers */}
              <div className="grid grid-cols-7 text-center font-extrabold text-[11px] sm:text-xs text-slate-500 uppercase tracking-wider pb-2 border-b border-slate-100">
                <div className="text-rose-600"><span className="sm:hidden">Su</span><span className="hidden sm:inline">Sun</span></div>
                <div><span className="sm:hidden">Mo</span><span className="hidden sm:inline">Mon</span></div>
                <div><span className="sm:hidden">Tu</span><span className="hidden sm:inline">Tue</span></div>
                <div><span className="sm:hidden">We</span><span className="hidden sm:inline">Wed</span></div>
                <div><span className="sm:hidden">Th</span><span className="hidden sm:inline">Thu</span></div>
                <div><span className="sm:hidden">Fr</span><span className="hidden sm:inline">Fri</span></div>
                <div className="text-indigo-600"><span className="sm:hidden">Sa</span><span className="hidden sm:inline">Sat</span></div>
              </div>

              {/* 7-Column Days Grid */}
              <div className="grid grid-cols-7 gap-1 sm:gap-2.5">
                {gridCells.map((cell, idx) => {
                  const isToday = cell.dateStr === todayStr;
                  const isPastCell = cell.isCurrentMonth && cell.dateStr < todayStr;
                  const isSelected = cell.dateStr === activeSelectedDate;

                  return (
                    <div
                      key={`${cell.dateStr}-${idx}`}
                      onClick={() => setSelectedCalDateStr(cell.dateStr)}
                      className={`min-h-[54px] sm:min-h-[115px] p-1 sm:p-2.5 rounded-xl sm:rounded-2xl border transition-all cursor-pointer flex flex-col justify-between ${
                        !cell.isCurrentMonth
                          ? 'bg-slate-50/50 border-slate-100 text-slate-400 opacity-60'
                          : isSelected
                          ? 'bg-indigo-50/40 border-indigo-500 ring-2 ring-indigo-500/30 shadow-xs'
                          : isToday
                          ? 'bg-amber-50/40 border-amber-300'
                          : isPastCell
                          ? 'bg-slate-50/75 border-slate-100 hover:border-slate-300'
                          : 'bg-white border-slate-200 hover:border-indigo-300 hover:bg-slate-50/80'
                      }`}
                    >
                      {/* Top Date Header */}
                      <div className="flex items-center justify-center sm:justify-between gap-1">
                        <span className={`text-xs sm:text-sm font-black tabular-nums ${
                          isToday
                            ? 'bg-amber-500 text-slate-950 px-1.5 sm:px-2 py-0.5 rounded-lg shadow-2xs'
                            : isSelected
                            ? 'bg-indigo-600 text-white px-1.5 sm:px-2 py-0.5 rounded-lg shadow-2xs'
                            : !cell.isCurrentMonth || isPastCell
                            ? 'text-slate-400'
                            : 'text-slate-800'
                        }`}>
                          {cell.dayNum}
                        </span>

                        {cell.events.length > 0 && (
                          <span className={`hidden sm:inline-block text-[10px] font-black px-1.5 py-0.2 rounded-full tabular-nums ${
                            isPastCell ? 'bg-slate-200 text-slate-600' : 'bg-indigo-100 text-indigo-800'
                          }`}>
                            {cell.events.length}
                          </span>
                        )}
                      </div>

                      {/* Mobile Compact Event Dots (< sm) */}
                      {cell.events.length > 0 && (
                        <div className="flex sm:hidden items-center justify-center gap-0.5 pt-1">
                          {cell.events.slice(0, 3).map((occ) => {
                            const occTemporal = getEventTemporalStatus(occ.start_time, occ.end_time, Date.now(), occ.status);
                            const isPastOcc = occTemporal === 'past' && occ.status !== 'cancelled';
                            const isLiveOcc = occTemporal === 'ongoing' && occ.status !== 'cancelled';
                            return (
                              <span
                                key={occ.id}
                                className={`w-1.5 h-1.5 rounded-full ${
                                  occ.status === 'cancelled'
                                    ? 'bg-rose-400'
                                    : isPastOcc
                                    ? 'bg-slate-400'
                                    : isLiveOcc
                                    ? 'bg-emerald-500'
                                    : occ.is_combined_service
                                    ? 'bg-amber-500'
                                    : 'bg-indigo-600'
                                }`}
                              />
                            );
                          })}
                          {cell.events.length > 3 && (
                            <span className="text-[8px] font-black text-indigo-700 leading-none">
                              +{cell.events.length - 3}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Event Badges List in Cell (sm+ tablet & desktop) */}
                      <div className="hidden sm:block space-y-1 my-1 overflow-hidden flex-1">
                        {cell.events.slice(0, 2).map((occ) => {
                          const timeFormatted = new Date(occ.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                          const occTemporal = getEventTemporalStatus(occ.start_time, occ.end_time, Date.now(), occ.status);
                          const isPastOcc = occTemporal === 'past' && occ.status !== 'cancelled';
                          const isLiveOcc = occTemporal === 'ongoing' && occ.status !== 'cancelled';
                          return (
                            <div
                              key={occ.id}
                              title={`${occ.event_title}${isPastOcc ? ' (Ended)' : isLiveOcc ? ' (Happening Now)' : ''}`}
                              className={`p-1 px-1.5 rounded-lg text-[10px] font-bold border truncate flex items-center justify-between gap-1 transition-transform hover:scale-[1.02] ${
                                occ.status === 'cancelled'
                                  ? 'line-through opacity-50 bg-rose-50 text-rose-800 border-rose-200'
                                  : isPastOcc
                                  ? 'bg-slate-100 text-slate-500 border-slate-200 opacity-75'
                                  : isLiveOcc
                                  ? 'bg-emerald-50 text-emerald-900 border-emerald-300 ring-1 ring-emerald-300/60'
                                  : occ.is_combined_service
                                  ? 'bg-amber-100 text-amber-950 border-amber-300 font-extrabold'
                                  : getCategoryBadgeStyle(occ.category || 'Worship Service')
                              }`}
                            >
                              <span className="truncate">{occ.event_title}</span>
                              <span className="text-[9px] font-mono shrink-0 opacity-80">{timeFormatted}</span>
                            </div>
                          );
                        })}

                        {cell.events.length > 2 && (
                          <div className={`text-[9px] font-extrabold text-center rounded py-0.5 border ${
                            isPastCell
                              ? 'text-slate-500 bg-slate-100 border-slate-200'
                              : 'text-indigo-600 bg-indigo-50 border-indigo-100'
                          }`}>
                            +{cell.events.length - 2} more
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* SELECTED DAY INSPECTOR PANEL */}
            <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs p-4 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-amber-500 text-slate-950 flex items-center justify-center font-bold shadow-xs shrink-0">
                    <Clock size={20} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-extrabold text-slate-900 text-sm sm:text-lg leading-snug">
                      Scheduled Events for {formattedSelectedDate}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {selectedDayEvents.length === 0
                        ? 'No church programs scheduled on this specific date.'
                        : `Displaying ${selectedDayEvents.length} program occurrence(s) on ${activeSelectedDate}.`}
                    </p>
                  </div>
                </div>

                <button
                  onClick={openAddModal}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-100 transition-all flex items-center justify-center gap-1.5 cursor-pointer sm:self-auto shrink-0"
                >
                  <Plus size={15} /> Schedule Event
                </button>
              </div>

              {selectedDayEvents.length === 0 ? (
                <div className="p-8 sm:p-10 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-slate-400 italic text-xs space-y-2">
                  <CalendarIcon size={32} className="mx-auto text-slate-300" />
                  <p className="font-semibold text-slate-600">No events scheduled for {activeSelectedDate}</p>
                  <p className="text-[11px] text-slate-400">Tap "Schedule Event" or select another date on the calendar above.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
                  {selectedDayEvents.map(occ => {
                    const parentEvt = events.find(e => e.id === occ.event_id);
                    const occDateObj = new Date(occ.start_time);
                    const occTemporal = getEventTemporalStatus(occ.start_time, occ.end_time, Date.now(), occ.status);
                    const isPast = occTemporal === 'past' && occ.status !== 'cancelled';
                    const isLive = occTemporal === 'ongoing' && occ.status !== 'cancelled';

                    return (
                      <div
                        key={occ.id}
                        className={`rounded-2xl sm:rounded-3xl border p-4 sm:p-5 shadow-xs flex flex-col justify-between space-y-3 transition-all min-w-0 ${
                          occ.status === 'cancelled' ? 'border-rose-200 bg-rose-50/20 opacity-75' :
                          isPast ? 'border-slate-200 bg-slate-50/75 opacity-80' :
                          isLive ? 'border-emerald-300 bg-emerald-50/30' :
                          occ.is_modified ? 'border-purple-300 bg-purple-50/20' : 'bg-white border-slate-200 hover:border-indigo-300'
                        }`}
                      >
                        <div className="space-y-2 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className={`px-2.5 py-1 font-mono text-[11px] font-black rounded-lg tabular-nums ${
                              isPast ? 'bg-slate-200 text-slate-600' : 'bg-slate-900 text-amber-300'
                            }`}>
                              {occ.occurrence_date}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                              occ.status === 'cancelled' ? 'bg-rose-100 text-rose-800' :
                              isPast ? 'bg-slate-200 text-slate-600' :
                              isLive ? 'bg-rose-100 text-rose-800' :
                              occ.status === 'rescheduled' ? 'bg-purple-100 text-purple-900' :
                              'bg-emerald-100 text-emerald-800'
                            }`}>
                              {occ.status === 'cancelled'
                                ? 'cancelled'
                                : isPast
                                ? 'Ended'
                                : isLive
                                ? 'Happening Now'
                                : occ.status}
                            </span>
                          </div>

                          <div>
                            <h4 className="font-extrabold text-slate-900 text-base leading-snug">{occ.event_title}</h4>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${getCategoryBadgeStyle(occ.category || 'Worship Service')}`}>
                                {occ.category}
                              </span>
                              <span className={`text-[10px] font-extrabold ${getEventLevelMeta(resolveEventLevel(occ)).textColor}`}>
                                {getEventLevelMeta(resolveEventLevel(occ)).label}
                              </span>
                              {occ.is_combined_service && (
                                <span className="px-2 py-0.5 rounded text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-200">
                                  ✨ Combined Service
                                </span>
                              )}
                              {occ.is_modified && (
                                <span className="px-2 py-0.5 rounded text-[10px] font-black bg-purple-100 text-purple-900">
                                  Modified
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="space-y-1 text-xs text-slate-600 pt-2 border-t border-slate-100">
                            <div className="flex items-center gap-1.5 font-bold tabular-nums">
                              <Clock size={13} className="text-indigo-600 shrink-0" />
                              <span>{occDateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                            </div>
                            <div className="flex items-center gap-1.5 min-w-0">
                              <MapPin size={13} className="text-indigo-600 shrink-0" />
                              <span className="truncate">{occ.override_location || occ.location || 'Main Sanctuary'}</span>
                            </div>
                            {occ.account_number && (
                              <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-500 min-w-0">
                                <Landmark size={13} className="text-emerald-600 shrink-0" />
                                <span className="truncate">{occ.account_number}</span>
                              </div>
                            )}
                            {occ.modified_notes && (
                              <p className="text-[10px] text-purple-800 bg-purple-50 p-1.5 rounded-lg font-medium">
                                Override Notes: {occ.modified_notes}
                              </p>
                            )}
                          </div>

                          {/* Attendance Headcount Badge */}
                          <div className="p-2.5 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-between text-xs">
                            <span className="text-[10px] font-extrabold uppercase text-slate-400">Headcount</span>
                            <span className="font-black text-indigo-900 tabular-nums">{occ.attendance_count || 0} Attended</span>
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="pt-3 border-t border-slate-100 flex flex-wrap sm:flex-nowrap items-center justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setOverrideAction(occ.status === 'cancelled' ? 'cancel' : 'reschedule');
                              setOverrideNewTime(toLocalDateTimeInput(occ.start_time));
                              setOverrideNewLocation(occ.override_location || occ.location || '');
                              setOverrideNotes(occ.modified_notes || '');
                              setShowOverrideModal(occ);
                            }}
                            className="flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 px-2.5 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-800 font-extrabold rounded-xl text-[11px] transition-colors cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap"
                            title="Override start time, location, or cancel for this date only"
                          >
                            <Clock size={12} />
                            <span>Override</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setAttendanceHeadcount(occ.attendance_count || 0);
                              setShowAttendanceModal(occ);
                            }}
                            className="flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-extrabold rounded-xl text-[11px] transition-colors cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap"
                            title="Log door attendance headcount"
                          >
                            <Users size={12} />
                            <span>Headcount</span>
                          </button>

                          {parentEvt && (
                            <button
                              type="button"
                              onClick={() => setWorkspaceEvent(parentEvt)}
                              className="w-full sm:w-auto min-h-[40px] sm:min-h-0 px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold rounded-xl text-[11px] transition-colors cursor-pointer shadow-xs flex items-center justify-center gap-1 whitespace-nowrap"
                              title="Open Event Workspace"
                            >
                              <Layers size={12} />
                              <span>Workspace</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* TIMELINE CARDS LIST VIEW */
          <div className="space-y-4">
            {filteredOccs.length === 0 ? (
              <div className="p-10 text-center bg-white rounded-3xl border border-slate-200 text-slate-400 italic text-xs">
                No occurrences match your search or filter criteria.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredOccs.map(occ => {
                  const parentEvt = events.find(e => e.id === occ.event_id);
                  const occDateObj = new Date(occ.start_time);
                  const occTemporal = getEventTemporalStatus(occ.start_time, occ.end_time, Date.now(), occ.status);
                  const isPast = occTemporal === 'past' && occ.status !== 'cancelled';
                  const isLive = occTemporal === 'ongoing' && occ.status !== 'cancelled';

                  return (
                    <div
                      key={occ.id}
                      className={`rounded-2xl sm:rounded-3xl border p-4 sm:p-5 shadow-xs flex flex-col justify-between space-y-3 transition-all min-w-0 ${
                        occ.status === 'cancelled' ? 'border-rose-200 bg-rose-50/20 opacity-75' :
                        isPast ? 'border-slate-200 bg-slate-50/75 opacity-80' :
                        isLive ? 'border-emerald-300 bg-emerald-50/30' :
                        occ.is_modified ? 'border-purple-300 bg-purple-50/20' : 'bg-white border-slate-200 hover:border-indigo-300'
                      }`}
                    >
                      <div className="space-y-2 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`px-2.5 py-1 font-mono text-[11px] font-black rounded-lg tabular-nums ${
                            isPast ? 'bg-slate-200 text-slate-600' : 'bg-slate-900 text-amber-300'
                          }`}>
                            {occ.occurrence_date}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                            occ.status === 'cancelled' ? 'bg-rose-100 text-rose-800' :
                            isPast ? 'bg-slate-200 text-slate-600' :
                            isLive ? 'bg-rose-100 text-rose-800' :
                            occ.status === 'rescheduled' ? 'bg-purple-100 text-purple-900' :
                            'bg-emerald-100 text-emerald-800'
                          }`}>
                            {occ.status === 'cancelled'
                              ? 'cancelled'
                              : isPast
                              ? 'Ended'
                              : isLive
                              ? 'Happening Now'
                              : occ.status}
                          </span>
                        </div>

                        <div>
                          <h4 className="font-extrabold text-slate-900 text-base leading-snug">{occ.event_title}</h4>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${getCategoryBadgeStyle(occ.category || 'Worship Service')}`}>
                              {occ.category}
                            </span>
                            <span className={`text-[10px] font-extrabold ${getEventLevelMeta(resolveEventLevel(occ)).textColor}`}>
                              {getEventLevelMeta(resolveEventLevel(occ)).label}
                            </span>
                            {occ.is_combined_service && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-200">
                                ✨ Combined
                              </span>
                            )}
                            {occ.is_modified && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-black bg-purple-100 text-purple-900">
                                Modified Scope
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="space-y-1 text-xs text-slate-600 pt-2 border-t border-slate-100">
                          <div className="flex items-center gap-1.5 font-bold tabular-nums">
                            <Clock size={13} className="text-indigo-600 shrink-0" />
                            <span>{occDateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          </div>
                          <div className="flex items-center gap-1.5 min-w-0">
                            <MapPin size={13} className="text-indigo-600 shrink-0" />
                            <span className="truncate">{occ.override_location || occ.location || 'Sanctuary'}</span>
                          </div>
                          {occ.account_number && (
                            <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-500 min-w-0">
                              <Landmark size={13} className="text-emerald-600 shrink-0" />
                              <span className="truncate">{occ.account_number}</span>
                            </div>
                          )}
                          {occ.modified_notes && (
                            <p className="text-[10px] text-purple-800 bg-purple-50 p-1.5 rounded-lg font-medium">
                              Exemption: {occ.modified_notes}
                            </p>
                          )}
                        </div>

                        <div className="p-2.5 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-between text-xs">
                          <span className="text-[10px] font-extrabold uppercase text-slate-400">Recorded Headcount</span>
                          <span className="font-black text-indigo-900 tabular-nums">{occ.attendance_count || 0} Attended</span>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-slate-100 flex flex-wrap sm:flex-nowrap items-center justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setOverrideAction(occ.status === 'cancelled' ? 'cancel' : 'reschedule');
                            setOverrideNewTime(toLocalDateTimeInput(occ.start_time));
                            setOverrideNewLocation(occ.override_location || occ.location || '');
                            setOverrideNotes(occ.modified_notes || '');
                            setShowOverrideModal(occ);
                          }}
                          className="flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 px-2.5 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-800 font-extrabold rounded-xl text-[11px] transition-colors cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap"
                        >
                          <Clock size={12} />
                          <span>Override Date</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setAttendanceHeadcount(occ.attendance_count || 0);
                            setShowAttendanceModal(occ);
                          }}
                          className="flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-extrabold rounded-xl text-[11px] transition-colors cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap"
                        >
                          <Users size={12} />
                          <span>Headcount</span>
                        </button>

                        {parentEvt && (
                          <button
                            type="button"
                            onClick={() => setWorkspaceEvent(parentEvt)}
                            className="w-full sm:w-auto min-h-[40px] sm:min-h-0 px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold rounded-xl text-[11px] transition-colors cursor-pointer shadow-xs flex items-center justify-center gap-1 whitespace-nowrap"
                          >
                            <Layers size={12} />
                            <span>Workspace</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  if (workspaceEvent) {
    return (
      <EventWorkspaceModal
        event={workspaceEvent}
        hostingBranch={workspaceEvent.branch_id ? branchesById.get(workspaceEvent.branch_id) || null : null}
        profileId={profile.id}
        members={members}
        registrations={registrations}
        onClose={() => setWorkspaceEvent(null)}
        onUpdateEvent={(updatedEvt) => {
          setEvents(prev => prev.map(e => e.id === updatedEvt.id ? updatedEvt : e));
          setWorkspaceEvent(updatedEvt);
        }}
        onRefreshData={fetchEventsData}
      />
    );
  }

  const detectedConflicts = detectScheduleConflicts(events);

  return (
    <div className="space-y-6">
      {/* METRICS STAT CARDS (POSITIONED AT TOP) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-5">
        <div className="bg-white p-3.5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2.5 sm:gap-4 min-w-0">
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center font-bold shadow-md shadow-indigo-100 shrink-0">
            <CalendarIcon size={20} className="sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0 w-full">
            <div className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">{events.length}</div>
            <div className="text-[11px] sm:text-xs font-bold text-slate-500 uppercase tracking-tight leading-tight">Total Church Events</div>
            <p className="text-[10px] text-slate-400 font-semibold truncate">{upcomingCount} upcoming programs</p>
          </div>
        </div>

        <div className="bg-white p-3.5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2.5 sm:gap-4 min-w-0">
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-amber-600 text-white flex items-center justify-center font-bold shadow-md shadow-amber-100 shrink-0">
            <Users size={20} className="sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0 w-full">
            <div className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">{totalRegistrations}</div>
            <div className="text-[11px] sm:text-xs font-bold text-slate-500 uppercase tracking-tight leading-tight">Congregant RSVPs</div>
            <p className="text-[10px] text-slate-400 font-semibold truncate">Active registrations</p>
          </div>
        </div>

        <div className="bg-white p-3.5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2.5 sm:gap-4 min-w-0">
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center font-bold shadow-md shadow-emerald-100 shrink-0">
            <Video size={20} className="sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0 w-full">
            <div className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">{virtualCount}</div>
            <div className="text-[11px] sm:text-xs font-bold text-slate-500 uppercase tracking-tight leading-tight">Virtual Streams</div>
            <p className="text-[10px] text-slate-400 font-semibold truncate">Broadcast enabled</p>
          </div>
        </div>

        <div className="bg-white p-3.5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2.5 sm:gap-4 min-w-0">
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-rose-600 text-white flex items-center justify-center font-bold shadow-md shadow-rose-100 shrink-0">
            <Sparkles size={20} className="sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0 w-full">
            <div className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">{events.filter(e => e.registration_required).length}</div>
            <div className="text-[11px] sm:text-xs font-bold text-slate-500 uppercase tracking-tight leading-tight">RSVP Events</div>
            <p className="text-[10px] text-slate-400 font-semibold truncate">Capacity managed</p>
          </div>
        </div>
      </div>

      {/* MAIN ACTION BAR & FILTERS */}
      <div className="bg-white p-3.5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 pb-3.5 sm:pb-4 border-b border-slate-100">
          <div className="min-w-0">
            <h3 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">Church Events & Program Roster</h3>
            <p className="text-xs text-slate-500 mt-0.5">Schedule worship services, conferences, youth rallies, and fellowship gatherings.</p>
          </div>

          <div className="flex items-center gap-2 w-full md:w-auto">
            {eventsSubView === 'definitions' && (
              <div className="hidden lg:flex items-center gap-1 bg-slate-100 p-1 rounded-2xl border border-slate-200">
                <button
                  onClick={() => setViewMode('grid')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    viewMode === 'grid' ? 'bg-white text-indigo-600 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LayoutGrid size={14} /> Grid
                </button>
                <button
                  onClick={() => setViewMode('table')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    viewMode === 'table' ? 'bg-white text-indigo-600 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <List size={14} /> List
                </button>
                <button
                  onClick={() => setViewMode('calendar')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    viewMode === 'calendar' ? 'bg-white text-indigo-600 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <CalendarIcon size={14} /> Calendar
                </button>
              </div>
            )}

            <button
              onClick={openAddModal}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 sm:px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-100 transition-all flex items-center justify-center gap-2 cursor-pointer sm:ml-auto md:ml-0"
            >
              <Plus size={16} />
              <span>Create Event</span>
            </button>
          </div>
        </div>

        {/* 2-COLUMN PER ROW ON MOBILE & TABLET SEARCH & FILTER GRID */}
        <div className="space-y-3">
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-2 sm:gap-2.5 w-full">
            {/* Search Input (Full width on mobile/tablet, 1 col on desktop) */}
            <div className="relative col-span-2 lg:col-span-1 w-full min-w-0">
              <Search size={16} className="absolute left-3.5 top-3 text-slate-400" />
              <input
                type="text"
                placeholder="Search title, venue, details..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:border-indigo-500 focus:bg-white transition-all min-h-[44px] sm:min-h-[42px]"
              />
            </div>

            {/* Organizational Level Filter Dropdown */}
            <div className="flex items-center gap-1.5 sm:gap-2 bg-slate-50 border border-slate-200 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold text-slate-700 min-h-[44px] sm:min-h-[42px] col-span-1 w-full min-w-0">
              <Layers size={14} className="text-indigo-500 shrink-0" />
              <select
                aria-label="Filter by event level"
                value={selectedEventLevel}
                onChange={e => setSelectedEventLevel(e.target.value as 'All' | EventLevel)}
                className="bg-transparent text-xs font-bold text-slate-800 outline-none w-full min-w-0 truncate cursor-pointer"
              >
                <option value="All">All Levels ({events.length})</option>
                <option value="branch">Branch Level</option>
                <option value="district">District Level</option>
                <option value="church">General Church</option>
              </select>
            </div>

            {/* Category Filter Dropdown (1 col in 2-col grid) */}
            <div className="flex items-center gap-1.5 sm:gap-2 bg-slate-50 border border-slate-200 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold text-slate-700 min-h-[44px] sm:min-h-[42px] col-span-1 w-full min-w-0">
              <Filter size={14} className="text-slate-400 shrink-0" />
              <select
                value={selectedCategory}
                onChange={e => setSelectedCategory(e.target.value)}
                className="bg-transparent text-xs font-bold text-slate-800 outline-none w-full min-w-0 truncate cursor-pointer"
              >
                <option value="All">All Categories ({events.length})</option>
                {categoriesList.filter(c => c !== 'All').map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            {/* Audience Filter Dropdown (1 col in 2-col grid) */}
            <div className="flex items-center gap-1.5 sm:gap-2 bg-slate-50 border border-slate-200 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold text-slate-700 min-h-[44px] sm:min-h-[42px] col-span-1 w-full min-w-0">
              <Users size={14} className="text-slate-400 shrink-0" />
              <select
                value={selectedAudience}
                onChange={e => setSelectedAudience(e.target.value)}
                className="bg-transparent text-xs font-bold text-slate-800 outline-none w-full min-w-0 truncate cursor-pointer"
              >
                <option value="All">All Audiences</option>
                {audienceList.filter(a => a !== 'All').map(a => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </div>

            {/* Status Filter Dropdown (1 col in 2-col grid) */}
            <div className="flex items-center gap-1.5 sm:gap-2 bg-slate-50 border border-slate-200 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold text-slate-700 min-h-[44px] sm:min-h-[42px] col-span-1 w-full min-w-0">
              <Activity size={14} className="text-slate-400 shrink-0" />
              <select
                value={selectedStatus}
                onChange={e => setSelectedStatus(e.target.value)}
                className="bg-transparent text-xs font-bold text-slate-800 outline-none w-full min-w-0 truncate cursor-pointer"
              >
                <option value="all">All Statuses</option>
                <option value="upcoming">Upcoming</option>
                <option value="ongoing">Ongoing</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>

            {/* Recurrence Filter Dropdown (1 col in 2-col grid) */}
            <div className="flex items-center gap-1.5 sm:gap-2 bg-slate-50 border border-slate-200 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold text-slate-700 min-h-[44px] sm:min-h-[42px] col-span-1 w-full min-w-0">
              <Clock size={14} className="text-purple-500 shrink-0" />
              <select
                value={selectedRecurrence}
                onChange={e => setSelectedRecurrence(e.target.value)}
                className="bg-transparent text-xs font-bold text-slate-800 outline-none w-full min-w-0 truncate cursor-pointer"
              >
                {recurrenceFilterList.map(r => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </div>
          </div>

          {isFilterActive && (
            <div className="flex justify-end">
              <button
                onClick={resetFilters}
                className="text-xs text-indigo-600 hover:text-indigo-800 font-bold flex items-center gap-1 cursor-pointer py-1"
              >
                <X size={14} /> Clear Active Filters
              </button>
            </div>
          )}
        </div>
      </div>

      {/* SUB-VIEW MODE SWITCHER & SYSTEM BANNERS (MOVED BELOW FILTERS) */}
      <div className="bg-slate-100 p-1.5 rounded-2xl border border-slate-200 w-full">
        <div className="grid grid-cols-2 gap-1.5 w-full">
          <button
            type="button"
            onClick={() => setEventsSubView('occurrences')}
            className={`px-2.5 sm:px-3 py-2 min-h-[44px] sm:min-h-0 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 text-center min-w-0 ${
              eventsSubView === 'occurrences'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CalendarIcon size={14} className="shrink-0" />
            <span className="truncate">Calendar Dates</span>
          </button>

          <button
            type="button"
            onClick={() => setEventsSubView('definitions')}
            className={`px-2.5 sm:px-3 py-2 min-h-[44px] sm:min-h-0 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 text-center min-w-0 ${
              eventsSubView === 'definitions'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Settings size={14} className="text-purple-600 shrink-0" />
            <span className="truncate">Master Rules ({events.length})</span>
          </button>
        </div>
      </div>

      {/* Recurrence Toast Notification */}
      {recurrenceToast && (
        <div className="p-3.5 sm:p-4 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl text-xs font-bold flex items-center justify-between gap-2 shadow-xs animate-in fade-in">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
            <span className="min-w-0">{recurrenceToast}</span>
          </div>
          <button onClick={() => setRecurrenceToast(null)} className="text-emerald-600 p-1.5 shrink-0 cursor-pointer" aria-label="Dismiss notification">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Schedule Conflicts & Combined Service Preemption Banner */}
      {detectedConflicts.length > 0 && (
        <div className="p-3.5 sm:p-4.5 bg-gradient-to-r from-amber-500/10 via-purple-500/10 to-indigo-500/10 bg-white rounded-2xl border border-amber-300/80 text-xs shadow-xs space-y-3 animate-in fade-in">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-amber-500 text-white font-black flex items-center justify-center text-sm shrink-0 shadow-2xs">
                ✨
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <h4 className="font-extrabold text-slate-900 text-sm">Combined Service & Schedule Preemption Rule Active</h4>
                  <span className="px-2 py-0.5 bg-amber-100 text-amber-900 font-black text-[10px] rounded-full uppercase border border-amber-200 shrink-0">
                    {detectedConflicts.length} Rule(s) Detected
                  </span>
                </div>
                <p className="text-slate-600 text-[11px] font-medium mt-0.5">
                  The system enforces that regular weekly services are merged into monthly/joint combined services so two services do not run simultaneously.
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-1.5 pt-1 border-t border-amber-200/60">
            {detectedConflicts.map((c, idx) => (
              <div key={idx} className="p-2.5 bg-amber-50/80 rounded-xl border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 min-w-0">
                  <span className="font-mono font-bold text-amber-900 text-[11px] bg-amber-200/60 px-2 py-0.5 rounded-md shrink-0">{c.conflictDate}</span>
                  <span className="font-bold text-slate-800 text-[11px] min-w-0">{c.message}</span>
                </div>
                <span className="px-2.5 py-1 bg-amber-500 text-white font-black text-[10px] rounded-lg uppercase shrink-0 self-start sm:self-auto shadow-2xs">
                  {c.conflictType === 'combined_preemption' ? '✨ Combined Service Preempts Weekly' : '⚠️ Time Collision Warning'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Events Sub-View Rendering */}
      {eventsSubView === 'occurrences' ? (
        renderOccurrencesView()
      ) : loading ? (
        <div className="p-12 text-center text-slate-400 font-bold flex items-center justify-center gap-2">
          <RefreshCw size={18} className="animate-spin text-indigo-600" />
          <span>Loading church calendar events...</span>
        </div>
      ) : filteredEvents.length === 0 ? (
        <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 p-8 sm:p-12 text-center space-y-3">
          <CalendarIcon size={48} className="mx-auto text-slate-300" />
          <h4 className="text-lg font-bold text-slate-800">No Church Events Found</h4>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            No events match your current filter criteria. Create a new event or clear your filters to view all scheduled programs.
          </p>
          <button
            onClick={openAddModal}
            className="min-h-[44px] sm:min-h-0 px-5 py-2.5 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 transition-all cursor-pointer inline-flex items-center justify-center gap-2 mt-2"
          >
            <Plus size={16} /> Create New Event
          </button>
        </div>
      ) : (
        <>
          {/* On Mobile & Tablet (< lg), ALWAYS render Grid View regardless of selected viewMode */}
          <div className="block lg:hidden">
            {renderGridView()}
          </div>

          {/* On Desktop (lg+), render according to selected viewMode */}
          <div className="hidden lg:block">
            {viewMode === 'grid' && renderGridView()}
            {viewMode === 'table' && renderTableView()}
            {viewMode === 'calendar' && renderCalendarView()}
          </div>
        </>
      )}

      {/* --- ADD / EDIT EVENT MODAL --- */}
      {showFormModal && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6 z-[100] overflow-y-auto">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 max-w-3xl w-full p-4 sm:p-7 shadow-2xl space-y-4 sm:space-y-5 sm:my-auto max-h-[94vh] sm:max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="flex justify-between items-start sm:items-center gap-2.5 pb-3.5 border-b border-slate-100 sticky top-0 bg-white/95 backdrop-blur-md z-20 shrink-0">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-gradient-to-br from-indigo-600 to-indigo-800 text-white flex items-center justify-center font-black shadow-md shadow-indigo-200 shrink-0">
                  <CalendarIcon size={20} className="sm:w-[22px] sm:h-[22px]" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <h3 className="text-base sm:text-xl font-black text-slate-900 tracking-tight truncate">
                      {editingEvent ? 'Edit Church Program' : 'Create Church Event'}
                    </h3>
                    <span className="px-2 sm:px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                      {editingEvent ? 'Update Mode' : 'New Program'}
                    </span>
                  </div>
                  <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 leading-snug">Configure event schedule, recurrence engine, venue, and dedicated ledger.</p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setShowFormModal(false)} 
                className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-2 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                aria-label="Close modal"
              >
                <X size={20} />
              </button>
            </div>

            {/* Scrollable Form Content */}
            <form id="event-form" onSubmit={handleSaveEvent} className="space-y-4 sm:space-y-5 text-xs overflow-y-auto overflow-x-hidden pr-0.5 sm:pr-1 flex-1 min-w-0">
              {/* SECTION 1: PROGRAM IDENTITY & DETAILS */}
              <div className="bg-slate-50/80 p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 space-y-3.5 min-w-0">
                <div className="flex items-center gap-2 text-slate-900 font-extrabold text-xs uppercase tracking-wide">
                  <Sparkles size={16} className="text-indigo-600 shrink-0" />
                  <span>Program Identity & Details</span>
                </div>

                <div className="min-w-0">
                  <label className="font-extrabold text-slate-700 uppercase block mb-1">Program Title *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Annual Believers Prophetic Conference"
                    value={formTitle}
                    onChange={e => setFormTitle(e.target.value)}
                    className="w-full min-w-0 max-w-full p-3 bg-white border border-slate-200 rounded-xl outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 font-bold text-slate-900 text-sm transition-all min-h-[44px]"
                  />
                </div>

                <div className="min-w-0 space-y-2">
                  <label className="font-extrabold text-slate-700 uppercase block">Event Level &amp; Organizational Scope *</label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {([
                      {
                        level: 'branch' as EventLevel,
                        title: 'Branch Level',
                        hint: 'Weekly services & local branch programs'
                      },
                      {
                        level: 'district' as EventLevel,
                        title: 'District Level',
                        hint: 'Quarterly combined & district-wide programs'
                      },
                      {
                        level: 'church' as EventLevel,
                        title: 'General Church',
                        hint: 'Monthly combined, retreats, conferences & crusades'
                      }
                    ]).map(opt => {
                      const active = formEventLevel === opt.level;
                      return (
                        <button
                          key={opt.level}
                          type="button"
                          onClick={() => handleSelectEventLevel(opt.level)}
                          className={`p-3 rounded-xl border text-left transition-all cursor-pointer min-h-[44px] ${
                            active
                              ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm'
                              : 'bg-white border-slate-200 text-slate-800 hover:border-indigo-300'
                          }`}
                        >
                          <div className="font-extrabold text-xs">{opt.title}</div>
                          <div className={`text-[10px] leading-snug mt-0.5 ${active ? 'text-indigo-100' : 'text-slate-500'}`}>
                            {opt.hint}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-3.5">
                  <div className="min-w-0">
                    <label className="font-extrabold text-slate-700 uppercase block mb-1">Event Category</label>
                    <select
                      value={formCategory}
                      onChange={e => setFormCategory(e.target.value as any)}
                      className="w-full min-w-0 truncate p-3 bg-white border border-slate-200 rounded-xl outline-none font-bold text-slate-800 cursor-pointer focus:border-indigo-500 transition-all min-h-[44px]"
                    >
                      {categoriesList.filter(c => c !== 'All').map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>

                  <div className="min-w-0">
                    <label className="font-extrabold text-slate-700 uppercase block mb-1">Target Audience</label>
                    <select
                      value={formAudience}
                      onChange={e => setFormAudience(e.target.value as any)}
                      className="w-full min-w-0 truncate p-3 bg-white border border-slate-200 rounded-xl outline-none font-bold text-slate-800 cursor-pointer focus:border-indigo-500 transition-all min-h-[44px]"
                    >
                      {audienceList.filter(a => a !== 'All').map(a => (
                        <option key={a} value={a}>{a}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="min-w-0">
                  <label className="font-extrabold text-slate-700 uppercase block mb-1">Program Description & Overview</label>
                  <textarea
                    rows={3}
                    placeholder="Sermon theme, guest speakers, schedule notes, or special congregant instructions..."
                    value={formDescription}
                    onChange={e => setFormDescription(e.target.value)}
                    className="w-full min-w-0 p-3 bg-white border border-slate-200 rounded-xl outline-none text-slate-800 font-medium leading-relaxed focus:border-indigo-500 transition-all"
                  />
                </div>
              </div>

              {/* SECTION 2: SCHEDULE, VENUE & PREEMPTION */}
              <div className="bg-slate-50/80 p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 space-y-3.5 min-w-0">
                <div className="flex items-center gap-2 text-slate-900 font-extrabold text-xs uppercase tracking-wide">
                  <Clock size={16} className="text-indigo-600 shrink-0" />
                  <span>Schedule, Venue & Preemption Rules</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-3.5">
                  <div className="min-w-0">
                    <label className="font-extrabold text-slate-700 uppercase block mb-1">Start Date & Time *</label>
                    <input
                      type="datetime-local"
                      required
                      value={formStartTime}
                      onChange={e => setFormStartTime(e.target.value)}
                      className="w-full min-w-0 max-w-full p-3 bg-white border border-slate-200 rounded-xl outline-none font-bold text-slate-900 focus:border-indigo-500 transition-all min-h-[44px]"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="font-extrabold text-slate-700 uppercase block mb-1">End Date & Time *</label>
                    <input
                      type="datetime-local"
                      required
                      value={formEndTime}
                      onChange={e => setFormEndTime(e.target.value)}
                      className="w-full min-w-0 max-w-full p-3 bg-white border border-slate-200 rounded-xl outline-none font-bold text-slate-900 focus:border-indigo-500 transition-all min-h-[44px]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-3.5">
                  {formEventLevel !== 'church' ? (
                    <div className="min-w-0">
                      <label className="font-extrabold text-slate-700 uppercase block mb-1">
                        {formEventLevel === 'district' ? 'Organizing District *' : 'District Filter'}
                      </label>
                      <select
                        value={formDistrictId}
                        onChange={e => handleSelectHostingDistrict(e.target.value)}
                        required={formEventLevel === 'district'}
                        className="w-full min-w-0 truncate p-3 bg-white border border-slate-200 rounded-xl outline-none font-bold text-slate-800 cursor-pointer focus:border-indigo-500 transition-all min-h-[44px]"
                      >
                        <option value="">
                          {formEventLevel === 'district' ? 'Select District…' : 'All Districts'}
                        </option>
                        {districts.map(d => (
                          <option key={d.id} value={d.id}>{d.name}</option>
                        ))}
                        {formEventLevel === 'branch' && branches.some(b => !b.district_id) && (
                          <option value="standalone">Standalone Branches</option>
                        )}
                      </select>
                    </div>
                  ) : (
                    <div className="min-w-0 p-3 rounded-xl bg-amber-50/70 border border-amber-200 flex flex-col justify-center">
                      <span className="font-extrabold text-amber-900 text-[11px] uppercase">General Church Scope</span>
                      <span className="text-[11px] text-amber-800 mt-0.5">
                        Applies church-wide across all districts and branches. Choose an optional host venue branch beside this.
                      </span>
                    </div>
                  )}

                  <div className="min-w-0">
                    <label className="font-extrabold text-slate-700 uppercase block mb-1">
                      {formEventLevel === 'branch' ? 'Organizing Branch *' : 'Host Venue Branch (Optional)'}
                    </label>
                    <select
                      value={formBranchId}
                      onChange={e => handleSelectHostingBranch(e.target.value)}
                      required={formEventLevel === 'branch' && branches.length > 0}
                      className="w-full min-w-0 truncate p-3 bg-white border border-slate-200 rounded-xl outline-none font-bold text-slate-800 cursor-pointer focus:border-indigo-500 transition-all min-h-[44px]"
                    >
                      <option value="">
                        {formEventLevel === 'branch'
                          ? 'Select Branch…'
                          : formEventLevel === 'district'
                          ? 'District-wide (No single host branch)'
                          : 'Church-wide (No single host branch)'}
                      </option>
                      {branchesForDistrictFilter.map(b => (
                        <option key={b.id} value={b.id}>
                          {b.name}{b.city ? ` (${b.city})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-3.5">
                  <div className="min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="font-extrabold text-slate-700 uppercase block">Venue / Physical Location</label>
                      {selectedHostingBranch && (
                        <button
                          type="button"
                          onClick={() => applyBranchLocationToForm(selectedHostingBranch, true)}
                          className="text-[11px] font-bold text-indigo-700 hover:underline cursor-pointer whitespace-nowrap"
                        >
                          Use Branch Address &amp; GPS
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={formLocation}
                      onChange={e => {
                        setFormLocation(e.target.value);
                        setFormVenueCustomOverride(true);
                      }}
                      placeholder="Auto-filled from branch or enter off-campus venue"
                      className="w-full min-w-0 max-w-full p-3 bg-white border border-slate-200 rounded-xl outline-none text-slate-900 font-medium focus:border-indigo-500 transition-all min-h-[44px]"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="font-extrabold text-slate-700 uppercase block mb-1">Host Ministry / Department</label>
                    <input
                      type="text"
                      value={formOrganizer}
                      onChange={e => setFormOrganizer(e.target.value)}
                      placeholder="e.g. Pastoral Directorate or Youth Ministry"
                      className="w-full min-w-0 max-w-full p-3 bg-white border border-slate-200 rounded-xl outline-none text-slate-900 font-medium focus:border-indigo-500 transition-all min-h-[44px]"
                    />
                  </div>
                </div>

                {/* Event Location GPS Configuration & Map Preview */}
                <div className="p-3 sm:p-4 bg-white rounded-2xl border border-slate-200 space-y-3 min-w-0">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-slate-100 pb-2.5">
                    <div className="min-w-0">
                      <span className="font-extrabold text-slate-800 text-xs flex items-center gap-1.5">
                        <MapPin size={15} className="text-indigo-600 shrink-0" />
                        <span>Venue GPS Map Coordinates</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                          {formLatitude !== null && formLongitude !== null
                            ? (formVenueCustomOverride ? 'Event Override GPS' : 'Hosting Branch GPS')
                            : (selectedHostingBranch && getValidCoordinatePair(selectedHostingBranch.latitude, selectedHostingBranch.longitude)
                              ? 'Inherits Branch GPS'
                              : 'Optional / Unpinned')}
                        </span>
                      </span>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Auto-populated from the hosting branch when selected. Leave empty to inherit branch GPS, or override for off-campus venues.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {(formLatInput.trim() !== '' || formLngInput.trim() !== '') && (
                        <button
                          type="button"
                          onClick={() => {
                            setFormLatitude(null);
                            setFormLongitude(null);
                            setFormLatInput('');
                            setFormLngInput('');
                            setFormVenueCustomOverride(true);
                            setEventGpsStatus({
                              tone: 'warning',
                              message: selectedHostingBranch && getValidCoordinatePair(selectedHostingBranch.latitude, selectedHostingBranch.longitude)
                                ? `Cleared event GPS override; this event will inherit ${selectedHostingBranch.name} coordinates.`
                                : 'Cleared event GPS coordinates.'
                            });
                          }}
                          className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-[11px] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Clear GPS
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={eventGpsLoading}
                        onClick={async () => {
                          setEventGpsLoading(true);
                          setEventGpsStatus(null);
                          try {
                            const loc = await getCurrentGpsLocation();
                            setFormLatitude(loc.lat);
                            setFormLongitude(loc.lng);
                            setFormLatInput(String(loc.lat));
                            setFormLngInput(String(loc.lng));
                            setFormVenueCustomOverride(true);
                            setShowEventMapPicker(true);
                            if (loc.source === 'device') {
                              setEventGpsStatus({
                                tone: 'success',
                                message: loc.accuracy
                                  ? `Device GPS locked (±${loc.accuracy}m accuracy). Map preview updated.`
                                  : 'Device GPS coordinates acquired and pinned on map.',
                                sourceLabel: loc.accuracy ? `Device GPS (±${loc.accuracy}m)` : 'Device GPS'
                              });
                            } else {
                              setEventGpsStatus({
                                tone: 'warning',
                                message:
                                  loc.warning ||
                                  'Using approximate network location. Verify the pin or search the exact venue.',
                                sourceLabel: 'Network Location'
                              });
                            }
                          } catch (err: any) {
                            const isDeniedOrPolicy =
                              err instanceof GpsAccessError &&
                              (err.code === 'PERMISSION_DENIED' || err.code === 'POLICY_BLOCKED');
                            const isPolicyBlocked = err instanceof GpsAccessError && err.code === 'POLICY_BLOCKED';
                            setEventGpsStatus({
                              tone: 'error',
                              message:
                                err?.message ||
                                'Location access was denied. Use the place search bar or paste coordinates below.',
                              canFallbackNetwork: isDeniedOrPolicy || err instanceof GpsAccessError,
                              policyBlocked: isPolicyBlocked
                            });
                          } finally {
                            setEventGpsLoading(false);
                          }
                        }}
                        className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-3.5 py-2 sm:py-1.5 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-60 text-emerald-800 font-bold rounded-xl text-[11px] border border-emerald-200 transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap"
                      >
                        {eventGpsLoading ? (
                          <RefreshCw size={13} className="animate-spin text-emerald-700" />
                        ) : (
                          <Compass size={13} className="text-emerald-700" />
                        )}
                        <span>{eventGpsLoading ? 'Locating...' : 'Use Device GPS'}</span>
                      </button>
                    </div>
                  </div>

                  {eventGpsStatus && (
                    <div
                      role="status"
                      className={`px-3 py-2.5 rounded-xl border text-[11px] font-medium space-y-2 ${
                        eventGpsStatus.tone === 'success'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : eventGpsStatus.tone === 'warning'
                          ? 'bg-amber-50 border-amber-200 text-amber-900'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span>{eventGpsStatus.message}</span>
                        <button
                          type="button"
                          onClick={() => setEventGpsStatus(null)}
                          aria-label="Dismiss GPS status"
                          className="text-current opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                        >
                          <X size={13} />
                        </button>
                      </div>
                      {eventGpsStatus.canFallbackNetwork && (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={async () => {
                              setEventGpsLoading(true);
                              try {
                                const loc = await getNetworkApproximateLocation();
                                setFormLatitude(loc.lat);
                                setFormLongitude(loc.lng);
                                setFormLatInput(String(loc.lat));
                                setFormLngInput(String(loc.lng));
                                setFormVenueCustomOverride(true);
                                setShowEventMapPicker(true);
                                setEventGpsStatus({
                                  tone: 'warning',
                                  message: loc.warning || 'Using approximate network location.',
                                  sourceLabel: 'Network Location'
                                });
                              } catch (fallbackErr: any) {
                                setEventGpsStatus({
                                  tone: 'error',
                                  message: fallbackErr?.message || 'Network location fallback failed.'
                                });
                              } finally {
                                setEventGpsLoading(false);
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 text-rose-900 hover:bg-rose-100 font-bold text-[11px] cursor-pointer transition-colors"
                          >
                            Use Approx. Network Location
                          </button>
                          {eventGpsStatus.policyBlocked && (
                            <a
                              href={typeof window !== 'undefined' ? window.location.href : '#'}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-800 hover:bg-slate-50 font-bold text-[11px] inline-flex items-center gap-1"
                            >
                              <span>Open in New Tab</span>
                              <ExternalLink size={11} />
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Quick Place Search or Paste Coordinates / Google Maps URL */}
                  <div className="space-y-1.5 min-w-0">
                    <label className="font-bold text-slate-600 block">
                      Find Address / Venue or Paste Google Maps Coordinates
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <div className="relative flex-1 min-w-0">
                        <Search
                          size={14}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                        />
                        <input
                          type="text"
                          value={venueSearchQuery}
                          onChange={e => setVenueSearchQuery(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              const triggerSearch = async () => {
                                const parsed = parseCoordinatesInput(venueSearchQuery);
                                if (parsed) {
                                  setFormLatitude(parsed.lat);
                                  setFormLongitude(parsed.lng);
                                  setFormLatInput(String(parsed.lat));
                                  setFormLngInput(String(parsed.lng));
                                  setFormVenueCustomOverride(true);
                                  setShowEventMapPicker(true);
                                  setVenueSearchResults([]);
                                  setEventGpsStatus({
                                    tone: 'success',
                                    message: `Pinned coordinates ${parsed.lat}, ${parsed.lng} on the map preview.`,
                                    sourceLabel: 'Custom Coordinates'
                                  });
                                  return;
                                }
                                if (!venueSearchQuery.trim()) return;
                                setVenueSearching(true);
                                setEventGpsStatus(null);
                                try {
                                  const hits = await searchLocationByQuery(venueSearchQuery);
                                  setVenueSearchResults(hits);
                                  if (hits.length === 0) {
                                    setEventGpsStatus({
                                      tone: 'warning',
                                      message: `No matching map results found for "${venueSearchQuery}". Try adding city/country or pasting coordinates.`
                                    });
                                  }
                                } catch (searchErr: any) {
                                  setEventGpsStatus({
                                    tone: 'error',
                                    message: searchErr?.message || 'Unable to search map locations right now.'
                                  });
                                } finally {
                                  setVenueSearching(false);
                                }
                              };
                              void triggerSearch();
                            }
                          }}
                          placeholder="e.g. Circular Road, Freetown or 8.484, -13.229"
                          className="w-full min-w-0 min-h-[44px] sm:min-h-[40px] pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-900 focus:bg-white focus:border-indigo-500 outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={venueSearching || !venueSearchQuery.trim()}
                        onClick={async () => {
                          const parsed = parseCoordinatesInput(venueSearchQuery);
                          if (parsed) {
                            setFormLatitude(parsed.lat);
                            setFormLongitude(parsed.lng);
                            setFormLatInput(String(parsed.lat));
                            setFormLngInput(String(parsed.lng));
                            setFormVenueCustomOverride(true);
                            setShowEventMapPicker(true);
                            setVenueSearchResults([]);
                            setEventGpsStatus({
                              tone: 'success',
                              message: `Pinned coordinates ${parsed.lat}, ${parsed.lng} on the map preview.`,
                              sourceLabel: 'Custom Coordinates'
                            });
                            return;
                          }
                          setVenueSearching(true);
                          setEventGpsStatus(null);
                          try {
                            const hits = await searchLocationByQuery(venueSearchQuery);
                            setVenueSearchResults(hits);
                            if (hits.length === 0) {
                              setEventGpsStatus({
                                tone: 'warning',
                                message: `No matching map results found for "${venueSearchQuery}". Try adding city/country or pasting coordinates.`
                              });
                            }
                          } catch (searchErr: any) {
                            setEventGpsStatus({
                              tone: 'error',
                              message: searchErr?.message || 'Unable to search map locations right now.'
                            });
                          } finally {
                            setVenueSearching(false);
                          }
                        }}
                        className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs cursor-pointer transition-colors whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5"
                      >
                        {venueSearching ? <RefreshCw size={13} className="animate-spin" /> : <MapPin size={13} />}
                        <span>{venueSearching ? 'Searching...' : 'Find on Map'}</span>
                      </button>
                    </div>

                    {venueSearchResults.length > 0 && (
                      <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 divide-y divide-indigo-100 max-h-40 overflow-y-auto">
                        {venueSearchResults.map((hit, idx) => (
                          <button
                            key={`${hit.lat}-${hit.lng}-${idx}`}
                            type="button"
                            onClick={() => {
                              setFormLatitude(hit.lat);
                              setFormLongitude(hit.lng);
                              setFormLatInput(String(hit.lat));
                              setFormLngInput(String(hit.lng));
                              setFormVenueCustomOverride(true);
                              setShowEventMapPicker(true);
                              setVenueSearchResults([]);
                              const shortLabel = hit.displayName.split(',').slice(0, 3).join(',').trim();
                              if (shortLabel) {
                                setFormLocation(shortLabel);
                              }
                              setEventGpsStatus({
                                tone: 'success',
                                message: `Pinned "${hit.displayName.split(',').slice(0, 2).join(', ')}" on map.`,
                                sourceLabel: 'Verified Place'
                              });
                            }}
                            className="w-full px-3 py-2.5 sm:py-2 text-left hover:bg-indigo-50 transition-colors cursor-pointer flex items-start justify-between gap-2 min-w-0"
                          >
                            <span className="text-[11px] font-semibold text-slate-800 leading-snug min-w-0">
                              {hit.displayName}
                            </span>
                            <span className="text-[10px] font-mono text-indigo-700 shrink-0 tabular-nums">
                              {hit.lat.toFixed(4)}, {hit.lng.toFixed(4)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                    <div className="min-w-0">
                      <label className="font-bold text-slate-600 block mb-1 truncate">Latitude (° N/S)</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="Optional (e.g. 40.7128)"
                        value={formLatInput}
                        onChange={e => {
                          const val = e.target.value;
                          setFormLatInput(val);
                          setFormVenueCustomOverride(true);
                          if (val.trim() === '') {
                            setFormLatitude(null);
                            return;
                          }
                          const parsed = Number(val);
                          if (
                            val !== '-' &&
                            !val.endsWith('.') &&
                            Number.isFinite(parsed) &&
                            Math.abs(parsed) <= 90
                          ) {
                            setFormLatitude(parsed);
                          }
                        }}
                        className="w-full min-w-0 min-h-[44px] sm:min-h-0 p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs font-bold tabular-nums focus:bg-white focus:border-indigo-500 outline-none"
                      />
                    </div>

                    <div className="min-w-0">
                      <label className="font-bold text-slate-600 block mb-1 truncate">Longitude (° E/W)</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="Optional (e.g. -74.0060)"
                        value={formLngInput}
                        onChange={e => {
                          const val = e.target.value;
                          setFormLngInput(val);
                          setFormVenueCustomOverride(true);
                          if (val.trim() === '') {
                            setFormLongitude(null);
                            return;
                          }
                          const parsed = Number(val);
                          if (
                            val !== '-' &&
                            !val.endsWith('.') &&
                            Number.isFinite(parsed) &&
                            Math.abs(parsed) <= 180
                          ) {
                            setFormLongitude(parsed);
                          }
                        }}
                        className="w-full min-w-0 min-h-[44px] sm:min-h-0 p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs font-bold tabular-nums focus:bg-white focus:border-indigo-500 outline-none"
                      />
                    </div>

                    <div className="col-span-2 min-w-0">
                      <label className="font-bold text-slate-600 block mb-1">Location Preset</label>
                      <select
                        value=""
                        onChange={e => {
                          const idx = Number(e.target.value);
                          if (!isNaN(idx) && PRESET_GPS_LOCATIONS[idx]) {
                            const p = PRESET_GPS_LOCATIONS[idx];
                            setFormLatitude(p.lat);
                            setFormLongitude(p.lng);
                            setFormLatInput(String(p.lat));
                            setFormLngInput(String(p.lng));
                            setFormVenueCustomOverride(true);
                            setShowEventMapPicker(true);
                            setVenueSearchResults([]);
                            if (
                              !formLocation.trim() ||
                              PRESET_GPS_LOCATIONS.some(preset => preset.name === formLocation)
                            ) {
                              setFormLocation(p.name);
                            }
                            setEventGpsStatus({
                              tone: 'success',
                              message: `Pinned preset campus "${p.name}".`,
                              sourceLabel: 'Campus Preset'
                            });
                          }
                        }}
                        className="w-full min-w-0 truncate min-h-[44px] sm:min-h-0 p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 cursor-pointer"
                      >
                        <option value="">-- Choose Preset Location --</option>
                        {PRESET_GPS_LOCATIONS.map((loc, idx) => (
                          <option key={idx} value={idx}>
                            {loc.name} ({loc.lat}, {loc.lng})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {(() => {
                    const branchCoords = selectedHostingBranch
                      ? getValidCoordinatePair(selectedHostingBranch.latitude, selectedHostingBranch.longitude)
                      : null;
                    const activeCoords = formLatitude !== null && formLongitude !== null
                      ? { lat: formLatitude, lng: formLongitude }
                      : null;
                    const mapCoords = activeCoords || branchCoords;

                    if (mapCoords && (activeCoords || showEventMapPicker)) {
                      return (
                        <div className="pt-1 space-y-2">
                          <LocationMap
                            latitude={mapCoords.lat}
                            longitude={mapCoords.lng}
                            title={formTitle || 'Event Venue'}
                            subtitle={formLocation || selectedHostingBranch?.name || 'Event Venue'}
                            sourceLabel={
                              activeCoords
                                ? (eventGpsStatus?.sourceLabel || (formVenueCustomOverride ? 'Event Venue Pin' : `${selectedHostingBranch?.name || 'Branch'} GPS`))
                                : `${selectedHostingBranch?.name || 'Hosting Branch'} GPS`
                            }
                            interactive
                            onLocationSelect={(lat, lng) => {
                              setFormLatitude(lat);
                              setFormLongitude(lng);
                              setFormLatInput(String(lat));
                              setFormLngInput(String(lng));
                              setFormVenueCustomOverride(true);
                              setEventGpsStatus({
                                tone: 'success',
                                message: `Picked custom map coordinates (${lat}, ${lng}).`,
                                sourceLabel: 'Map Pin Override'
                              });
                            }}
                            height="220px"
                          />
                        </div>
                      );
                    }

                    return (
                      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-600">
                          {branchCoords && selectedHostingBranch
                            ? `Event GPS is unset; attendees will use ${selectedHostingBranch.name} coordinates (${branchCoords.lat.toFixed(4)}, ${branchCoords.lng.toFixed(4)}).`
                            : 'No event or branch GPS coordinates pinned yet.'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const fallbackLat = branchCoords?.lat ?? 40.7128;
                            const fallbackLng = branchCoords?.lng ?? -74.006;
                            setFormLatitude(fallbackLat);
                            setFormLongitude(fallbackLng);
                            setFormLatInput(String(fallbackLat));
                            setFormLngInput(String(fallbackLng));
                            setShowEventMapPicker(true);
                            setFormVenueCustomOverride(true);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-indigo-700 font-bold text-[11px] cursor-pointer shrink-0"
                        >
                          Open Map Picker
                        </button>
                      </div>
                    );
                  })()}
                </div>

                {/* Combined Service Overriding Checkbox */}
                <div className="p-3.5 bg-amber-50/90 rounded-2xl border border-amber-200/90 space-y-1.5">
                  <label className="flex items-center gap-2.5 cursor-pointer font-extrabold text-amber-950 text-xs">
                    <input
                      type="checkbox"
                      checked={formIsCombinedService}
                      onChange={e => setFormIsCombinedService(e.target.checked)}
                      className="w-4 h-4 text-amber-600 rounded cursor-pointer shrink-0"
                    />
                    <span>✨ Combined Service (Preempts & Merges Regular Weekly Gathering)</span>
                  </label>
                  <p className="text-[10px] font-medium text-amber-800 leading-normal pl-6">
                    Enforces that standard weekly services on this date are automatically merged into this Combined Service to prevent schedule collisions.
                  </p>
                </div>
              </div>

              {/* SECTION 3: BANNER MEDIA & VIRTUAL STREAM */}
              <div className="bg-slate-50/80 p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 space-y-3.5 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
                  <label className="font-extrabold text-slate-900 uppercase text-xs flex items-center gap-2">
                    <Upload size={16} className="text-indigo-600 shrink-0" />
                    <span>Featured Banner & Live Broadcast</span>
                  </label>
                  <span className="text-[10px] text-slate-400 font-semibold">Upload or select preset</span>
                </div>

                {/* Banner Image Preview */}
                {formBannerImage && (
                  <div className="relative h-32 w-full rounded-2xl overflow-hidden border border-slate-300 shadow-xs group">
                    <img
                      src={formBannerImage}
                      alt="Banner Preview"
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent sm:bg-black/50 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity flex items-end justify-end p-2.5 sm:p-0 sm:items-center sm:justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => setFormBannerImage('')}
                        className="px-3 py-1.5 min-h-[36px] sm:min-h-0 bg-rose-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 hover:bg-rose-700 cursor-pointer shadow-md"
                      >
                        <Trash2 size={14} /> Remove Banner
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex items-center justify-center gap-2 p-3 bg-white border border-indigo-200 hover:border-indigo-500 rounded-xl cursor-pointer text-indigo-700 font-bold hover:bg-indigo-50/50 transition-all text-xs shadow-2xs min-h-[44px]">
                    <Upload size={16} className="shrink-0" />
                    <span>Upload Banner Photo</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageFileUpload}
                      className="hidden"
                    />
                  </label>

                  <input
                    type="text"
                    placeholder="Or paste banner image URL..."
                    value={formBannerImage}
                    onChange={e => setFormBannerImage(e.target.value)}
                    className="w-full min-w-0 p-3 bg-white border border-slate-200 rounded-xl outline-none text-slate-800 font-medium text-xs focus:border-indigo-500 min-h-[44px]"
                  />
                </div>

                {/* Cathedral Stock Presets */}
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase block mb-1.5"> Cathedral Presets:</span>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {defaultBannerPresets.map((preset, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setFormBannerImage(preset.url)}
                        className={`h-12 rounded-xl overflow-hidden border-2 transition-all cursor-pointer relative ${
                          formBannerImage === preset.url ? 'border-indigo-600 ring-2 ring-indigo-200' : 'border-slate-200 opacity-70 hover:opacity-100'
                        }`}
                      >
                        <img src={preset.url} alt="" className="w-full h-full object-cover" />
                        <span className="absolute bottom-0 inset-x-0 bg-black/60 text-white text-[7.5px] font-bold truncate p-0.5 text-center">
                          {preset.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Virtual Stream Link */}
                <div className="p-3 sm:p-3.5 bg-white rounded-2xl border border-slate-200 space-y-2 min-w-0">
                  <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800 text-xs">
                    <input
                      type="checkbox"
                      checked={formIsVirtual}
                      onChange={e => setFormIsVirtual(e.target.checked)}
                      className="w-4 h-4 text-indigo-600 rounded cursor-pointer shrink-0"
                    />
                    <span>Enable Live Broadcast / Virtual Attendance Stream</span>
                  </label>

                  {formIsVirtual && (
                    <div className="pt-2 min-w-0">
                      <label className="font-bold text-slate-600 block mb-1">Broadcast Link / Stream URL</label>
                      <input
                        type="text"
                        value={formVirtualLink}
                        onChange={e => setFormVirtualLink(e.target.value)}
                        placeholder="/portal/streaming or YouTube Live URL"
                        className="w-full min-w-0 min-h-[44px] sm:min-h-0 p-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none font-medium text-xs focus:bg-white focus:border-indigo-500"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* SECTION 4: CONGREGANT RSVPS & CAPACITY */}
              <div className="p-3.5 sm:p-4 bg-indigo-50/60 rounded-2xl border border-indigo-200/80 space-y-3 min-w-0">
                <label className="flex items-center gap-2 cursor-pointer font-extrabold text-indigo-950 text-xs">
                  <input
                    type="checkbox"
                    checked={formRegRequired}
                    onChange={e => setFormRegRequired(e.target.checked)}
                    className="w-4 h-4 text-indigo-600 rounded cursor-pointer shrink-0"
                  />
                  <span>Require Congregant RSVP / Seat Registration</span>
                </label>

                {formRegRequired && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div className="min-w-0">
                      <label className="font-bold text-slate-700 block mb-1">Maximum Seat Capacity</label>
                      <input
                        type="number"
                        min={1}
                        value={formMaxAttendees}
                        onChange={e => setFormMaxAttendees(Number(e.target.value))}
                        className="w-full min-w-0 min-h-[44px] sm:min-h-0 p-2.5 bg-white border border-slate-200 rounded-xl outline-none font-bold text-slate-900 tabular-nums"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* SECTION 5: RECURRENCE SCHEDULE ENGINE & TREASURY LEDGER */}
              <div className="p-3.5 sm:p-4 bg-gradient-to-br from-indigo-50/80 via-purple-50/50 to-slate-50 rounded-2xl border border-indigo-200/80 space-y-4 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100 pb-2.5">
                  <div className="flex items-center gap-2 font-black text-indigo-950 text-xs uppercase tracking-wide min-w-0">
                    <Clock size={16} className="text-purple-600 shrink-0" />
                    <span>Recurrence Schedule Engine & Dedicated Treasury Account</span>
                  </div>
                  <span className="text-[10px] font-bold text-indigo-700 bg-indigo-100/80 px-2.5 py-0.5 rounded-full border border-indigo-200 shrink-0">
                    Autonomous Ledger
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-3.5">
                  <div className="min-w-0">
                    <label className="font-extrabold text-slate-700 uppercase block mb-1">Recurrence Schedule</label>
                    <select
                      value={formRecurrence}
                      onChange={e => {
                        const newRec = e.target.value as EventRecurrence;
                        setFormRecurrence(newRec);
                        if (newRec === 'nth_weekday_monthly') {
                          setFormRecurrencePattern(`2nd Sunday of every month (Except January)`);
                        }
                      }}
                      className="w-full min-w-0 truncate p-3 bg-white border border-slate-200 rounded-xl outline-none font-bold text-slate-800 cursor-pointer focus:border-indigo-500 min-h-[44px]"
                    >
                      <option value="one_time">⚡ One-Time Event</option>
                      <option value="weekly">📅 Weekly Program (Sundays / Midweek)</option>
                      <option value="monthly">🔄 Monthly Program (Standard Monthly)</option>
                      <option value="nth_weekday_monthly">🗓️ Ordinal Monthly (e.g. Every 2nd Sunday of Month)</option>
                      <option value="quarterly">🏛️ Quarterly Program (Fellowships / Summits)</option>
                      <option value="yearly">🌟 Yearly / Annual Program (Conferences)</option>
                    </select>
                  </div>

                  <div className="min-w-0">
                    <label className="font-extrabold text-slate-700 uppercase block mb-1">
                      {formRecurrence !== 'one_time' ? 'Cycle Budget Allowance (SLE)' : 'Target Event Budget (SLE)'}
                    </label>
                    <input
                      type="number"
                      min={100}
                      value={formRecurringAllowance}
                      onChange={e => setFormRecurringAllowance(Number(e.target.value))}
                      placeholder="e.g. 15000"
                      className="w-full min-w-0 p-3 bg-white border border-slate-200 rounded-xl outline-none font-bold font-mono tabular-nums text-slate-900 min-h-[44px]"
                    />
                  </div>
                </div>

                {/* Weekly Days Selector */}
                {formRecurrence === 'weekly' && (
                  <div className="p-3 sm:p-3.5 bg-indigo-50/80 rounded-2xl border border-indigo-200 space-y-2">
                    <span className="font-extrabold text-indigo-950 text-xs uppercase tracking-wide block">
                      Select Active Service Days
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { label: 'Sunday', day: 0 },
                        { label: 'Monday', day: 1 },
                        { label: 'Tuesday', day: 2 },
                        { label: 'Wednesday', day: 3 },
                        { label: 'Thursday', day: 4 },
                        { label: 'Friday', day: 5 },
                        { label: 'Saturday', day: 6 }
                      ].map(item => {
                        const isSel = formWeeklyDays.includes(item.day);
                        return (
                          <button
                            key={item.day}
                            type="button"
                            onClick={() => {
                              const nextDays = isSel
                                ? formWeeklyDays.filter(d => d !== item.day)
                                : [...formWeeklyDays, item.day];
                              setFormWeeklyDays(nextDays.length > 0 ? nextDays : [0]);
                              const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
                              setFormRecurrencePattern(`Every week on ${nextDays.map(d => dayNames[d]).join(', ')}`);
                            }}
                            className={`px-3 py-1.5 min-h-[38px] sm:min-h-0 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                              isSel ? 'bg-indigo-600 text-white shadow-2xs' : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                            }`}
                          >
                            {item.label} {isSel ? '✓' : ''}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Quarterly Starting Month Anchor Selector */}
                {formRecurrence === 'quarterly' && (
                  <div className="p-3 sm:p-3.5 bg-purple-50/90 rounded-2xl border border-purple-200 space-y-3 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold text-purple-950 text-xs uppercase tracking-wide">
                        Quarterly Anchor & Month Sequence
                      </span>
                      <span className="text-[10px] font-bold text-purple-700 bg-purple-100 px-2.5 py-0.5 rounded-full shrink-0">
                        Anchored Cycle
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="min-w-0">
                        <label className="font-extrabold text-slate-700 text-[10px] uppercase block mb-1">Starting Anchor Month</label>
                        <select
                          value={formQuarterlyStartMonth}
                          onChange={e => {
                            const val = Number(e.target.value);
                            setFormQuarterlyStartMonth(val);
                            const seqStr = val === 11 ? 'Dec → Mar → Jun → Sep' : val === 0 ? 'Jan → Apr → Jul → Oct' : 'Mar → Jun → Sep → Dec';
                            setFormRecurrencePattern(`Quarterly on First Sunday (${seqStr})`);
                          }}
                          className="w-full min-w-0 truncate min-h-[44px] sm:min-h-0 p-2.5 bg-white border border-purple-200 rounded-xl font-bold text-xs text-purple-900 outline-none cursor-pointer"
                        >
                          <option value={11}>December Anchor (Dec → Mar → Jun → Sep)</option>
                          <option value={2}>March Anchor (Mar → Jun → Sep → Dec)</option>
                          <option value={0}>January Anchor (Jan → Apr → Jul → Oct)</option>
                        </select>
                      </div>

                      <div className="min-w-0">
                        <label className="font-extrabold text-slate-700 text-[10px] uppercase block mb-1">Week Occurrence</label>
                        <select
                          value={formRecurrenceNth}
                          onChange={e => setFormRecurrenceNth(Number(e.target.value))}
                          className="w-full min-w-0 truncate min-h-[44px] sm:min-h-0 p-2.5 bg-white border border-purple-200 rounded-xl font-bold text-xs text-purple-900 outline-none cursor-pointer"
                        >
                          <option value={1}>1st Sunday of Quarter Month</option>
                          <option value={2}>2nd Sunday of Quarter Month</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {/* Granular Ordinal Recurrence Controls for Nth Weekday & Month Exclusions */}
                {(formRecurrence === 'nth_weekday_monthly' || formRecurrence === 'monthly') && (
                  <div className="p-3 sm:p-3.5 bg-purple-50/90 rounded-2xl border border-purple-200 space-y-3 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold text-purple-950 text-xs uppercase tracking-wide">
                        Ordinal Recurrence & Month Overrides
                      </span>
                      <span className="text-[10px] font-bold text-purple-700 bg-purple-100 px-2 py-0.5 rounded-full shrink-0">
                        Smart Recurrence Engine
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="min-w-0">
                        <label className="font-extrabold text-slate-700 text-[10px] uppercase block mb-1">Standard Occurrence (Nth)</label>
                        <select
                          value={formRecurrenceNth}
                          onChange={e => {
                            const val = Number(e.target.value);
                            setFormRecurrenceNth(val);
                            const nthStr = val === 1 ? '1st' : val === 2 ? '2nd' : val === 3 ? '3rd' : val === 4 ? '4th' : 'Last';
                            const wNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
                            const excStr = formJanFirstSundayException ? ' (January = First Sunday)' : '';
                            setFormRecurrencePattern(`${nthStr} ${wNames[formRecurrenceWeekday]} of every month${excStr}`);
                          }}
                          className="w-full min-w-0 truncate min-h-[44px] sm:min-h-0 p-2.5 bg-white border border-purple-200 rounded-xl font-bold text-xs text-purple-900 outline-none"
                        >
                          <option value={1}>1st (First Week)</option>
                          <option value={2}>2nd (Second Week)</option>
                          <option value={3}>3rd (Third Week)</option>
                          <option value={4}>4th (Fourth Week)</option>
                          <option value={5}>5th / Last Week</option>
                        </select>
                      </div>

                      <div className="min-w-0">
                        <label className="font-extrabold text-slate-700 text-[10px] uppercase block mb-1">Weekday</label>
                        <select
                          value={formRecurrenceWeekday}
                          onChange={e => {
                            const val = Number(e.target.value);
                            setFormRecurrenceWeekday(val);
                            const nthStr = formRecurrenceNth === 1 ? '1st' : formRecurrenceNth === 2 ? '2nd' : formRecurrenceNth === 3 ? '3rd' : formRecurrenceNth === 4 ? '4th' : 'Last';
                            const wNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
                            const excStr = formJanFirstSundayException ? ' (January = First Sunday)' : '';
                            setFormRecurrencePattern(`${nthStr} ${wNames[val]} of every month${excStr}`);
                          }}
                          className="w-full min-w-0 truncate min-h-[44px] sm:min-h-0 p-2.5 bg-white border border-purple-200 rounded-xl font-bold text-xs text-purple-900 outline-none"
                        >
                          <option value={0}>Sunday</option>
                          <option value={1}>Monday</option>
                          <option value={2}>Tuesday</option>
                          <option value={3}>Wednesday</option>
                          <option value={4}>Thursday</option>
                          <option value={5}>Friday</option>
                          <option value={6}>Saturday</option>
                        </select>
                      </div>
                    </div>

                    {/* Month Overrides / Exception Rules */}
                    <div className="pt-2 border-t border-purple-200/60">
                      <label className="flex items-center gap-2 cursor-pointer font-extrabold text-purple-950 text-xs">
                        <input
                          type="checkbox"
                          checked={formJanFirstSundayException}
                          onChange={e => {
                            const val = e.target.checked;
                            setFormJanFirstSundayException(val);
                            const nthStr = formRecurrenceNth === 1 ? '1st' : formRecurrenceNth === 2 ? '2nd' : formRecurrenceNth === 3 ? '3rd' : formRecurrenceNth === 4 ? '4th' : 'Last';
                            const wNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
                            const excStr = val ? ' (January = First Sunday Exception)' : '';
                            setFormRecurrencePattern(`${nthStr} ${wNames[formRecurrenceWeekday]} of every month${excStr}`);
                          }}
                          className="w-4 h-4 text-purple-600 rounded cursor-pointer shrink-0"
                        />
                        <span>⚡ Apply January Override Rule: January = First Sunday</span>
                      </label>
                      <p className="text-[10px] text-purple-800 leading-tight pl-6 mt-0.5">
                        When enabled, January will generate the First Sunday while all other months generate the Second Sunday.
                      </p>
                    </div>
                  </div>
                )}

                {/* Live Recurrence Roll Preview & Upcoming Occurrences Preview Box */}
                {formRecurrence !== 'one_time' && formStartTime && (() => {
                  const tempEvt: ChurchEvent = {
                    id: editingEvent?.id || 'temp_preview',
                    title: formTitle || 'Preview Event',
                    description: formDescription || '',
                    category: formCategory,
                    status: 'upcoming',
                    start_time: new Date(formStartTime).toISOString(),
                    end_time: new Date(formEndTime || formStartTime).toISOString(),
                    location: formLocation,
                    organizer_name: formOrganizer,
                    recurrence: formRecurrence,
                    recurrence_nth: formRecurrenceNth,
                    recurrence_weekday: formRecurrenceWeekday,
                    excluded_months: formExcludedMonths,
                    recurrence_pattern: formRecurrencePattern,
                    recurrence_config: {
                      frequency: formRecurrence === 'weekly' ? 'WEEKLY' : formRecurrence === 'quarterly' ? 'QUARTERLY' : 'MONTHLY',
                      days_of_week: formWeeklyDays,
                      weekday: formRecurrenceWeekday,
                      week_number: formRecurrenceNth,
                      starting_month: formQuarterlyStartMonth,
                      anchor_months: formRecurrence === 'quarterly'
                        ? (formQuarterlyStartMonth === 11 ? [11, 2, 5, 8] : formQuarterlyStartMonth === 0 ? [0, 3, 6, 9] : [2, 5, 8, 11])
                        : undefined,
                      month_overrides: formJanFirstSundayException ? [{ month: 0, week_number: 1, weekday: formRecurrenceWeekday }] : []
                    }
                  };
                  const sampleOccs = generateEventOccurrences(
                    tempEvt,
                    new Date(formStartTime),
                    new Date(new Date(formStartTime).getTime() + 86400000 * 180)
                  ).slice(0, 4);

                  return (
                    <div className="p-3.5 bg-purple-100/70 rounded-2xl border border-purple-200/90 space-y-2.5 text-xs">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div>
                          <span className="font-extrabold text-purple-950 block text-[10px] uppercase tracking-wider">Automatic Next Cycle Schedule</span>
                          <span className="font-bold text-slate-800 text-xs">
                            {calculateNextRecurrenceDate(formStartTime, formEndTime || formStartTime, formRecurrence, tempEvt).formattedNextStart}
                          </span>
                        </div>
                        <span className="px-2.5 py-1 bg-purple-200/70 text-purple-950 font-bold rounded-lg text-[10px] shrink-0">
                          Renews Automatically
                        </span>
                      </div>

                      {sampleOccs.length > 0 && (
                        <div className="pt-2 border-t border-purple-200/80 space-y-1">
                          <span className="text-[10px] font-extrabold text-purple-900 uppercase block">
                            📅 Next {sampleOccs.length} Scheduled Occurrences Preview:
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {sampleOccs.map((o, idx) => (
                              <span key={idx} className="px-2.5 py-1 bg-white border border-purple-200 text-purple-950 rounded-xl text-[10px] font-bold shadow-2xs font-mono">
                                #{idx + 1}: {o.occurrence_date} ({new Date(o.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                <div className="p-3 sm:p-3.5 bg-white rounded-2xl border border-slate-200 space-y-3 min-w-0">
                  <label className="flex items-center gap-2.5 cursor-pointer font-extrabold text-slate-900 text-xs">
                    <input
                      type="checkbox"
                      checked={formHasFundingAccount}
                      onChange={e => setFormHasFundingAccount(e.target.checked)}
                      className="w-4 h-4 text-emerald-600 rounded cursor-pointer shrink-0"
                    />
                    <span>Require Dedicated Event Treasury / Funding Account</span>
                  </label>
                  <p className="text-[10px] text-slate-500 leading-normal pl-6">
                    Enable for major events requiring dedicated budget allocations, donor sponsorships, or vendor disbursements. Uncheck for routine non-funded gatherings (e.g. prayer meetings or free youth socials).
                  </p>

                  {formHasFundingAccount && (
                    <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-3.5">
                      <div className="min-w-0">
                        <label className="font-extrabold text-slate-700 uppercase block mb-1">Recurrence Pattern Description</label>
                        <input
                          type="text"
                          value={formRecurrencePattern}
                          onChange={e => setFormRecurrencePattern(e.target.value)}
                          placeholder="e.g. 2nd Sunday of every month (Except January)"
                          className="w-full min-w-0 p-3 bg-white border border-slate-200 rounded-xl outline-none font-medium text-xs min-h-[44px]"
                        />
                      </div>

                      <div className="min-w-0">
                        <label className="font-extrabold text-slate-700 uppercase block mb-1">Dedicated Event Account Number</label>
                        <div className="relative">
                          <input
                            type="text"
                            value={formAccountNumber}
                            onChange={e => setFormAccountNumber(e.target.value)}
                            placeholder="e.g. EVT-ACC-2026-001"
                            className="w-full min-w-0 p-3 pr-16 bg-white border border-slate-200 rounded-xl outline-none font-mono font-bold text-indigo-950 text-xs min-h-[44px]"
                          />
                          <button
                            type="button"
                            onClick={() => setFormAccountNumber(`EVT-ACC-2026-${Math.floor(100 + Math.random() * 900)}`)}
                            className="absolute right-1.5 top-1.5 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[10px] font-bold cursor-pointer transition-colors"
                          >
                            Regen
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </form>

            {/* Compact Action Footer */}
            <div className="pt-3 sm:pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-2 shrink-0 bg-white z-20">
              <div className="flex items-center justify-between sm:justify-start gap-2 w-full sm:w-auto">
                <label className="font-extrabold text-slate-500 text-[11px]">Status:</label>
                <select
                  value={formStatus}
                  onChange={e => setFormStatusState(e.target.value as any)}
                  className="flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 px-2.5 sm:px-2 py-1.5 sm:py-1 bg-slate-100 border border-slate-200 rounded-lg font-bold text-xs text-slate-800 cursor-pointer outline-none focus:border-indigo-500"
                >
                  <option value="upcoming">Upcoming</option>
                  <option value="ongoing">Ongoing</option>
                  <option value="completed">Completed</option>
                </select>
              </div>

              <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                <button 
                  type="button" 
                  onClick={() => setShowFormModal(false)} 
                  className="min-h-[44px] sm:min-h-0 px-3 py-2 font-bold text-slate-600 sm:text-slate-500 hover:text-slate-800 bg-slate-100 sm:bg-transparent rounded-xl sm:rounded-lg hover:bg-slate-200 sm:hover:bg-slate-100 transition-colors cursor-pointer text-xs flex items-center justify-center"
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  form="event-form"
                  className="min-h-[44px] sm:min-h-0 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold rounded-xl shadow-sm transition-all cursor-pointer text-xs flex items-center justify-center gap-1.5"
                >
                  <Check size={15} />
                  <span>{editingEvent ? 'Save Changes' : 'Publish Event'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* --- ATTENDEE / ROSTER MODAL --- */}
      {showRosterModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-6 z-[100] overflow-y-auto">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 max-w-2xl w-full p-4 sm:p-6 shadow-2xl space-y-4 sm:my-auto max-h-[94vh] sm:max-h-[92vh] overflow-y-auto">
            <div className="flex flex-col sm:flex-row justify-between items-start gap-2.5 sm:gap-3 pb-3 border-b border-slate-100 sticky top-0 bg-white z-10">
              <div className="min-w-0 w-full sm:w-auto">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-100 text-indigo-800">
                  RSVP Roster Sheet
                </span>
                <h3 className="text-base sm:text-xl font-black text-slate-900 mt-1 break-words">{showRosterModal.title}</h3>
                <p className="text-xs text-slate-500">
                  {showRosterModal.registered_count || 0} Registered Congregants • Capacity: {showRosterModal.max_attendees || 'Unlimited'}
                </p>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto shrink-0">
                <button
                  onClick={() => exportRosterCSV(showRosterModal)}
                  className="min-h-[40px] sm:min-h-0 px-3 py-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Download size={14} /> Export CSV
                </button>
                <button
                  onClick={() => setShowRosterModal(null)}
                  className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1.5 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 cursor-pointer"
                  aria-label="Close modal"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Manual Add Form */}
            <form onSubmit={handleManualRegisterMember} className="p-3 sm:p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3 text-xs min-w-0">
              <span className="font-extrabold text-slate-800 block">➕ Manually Add Congregant RSVP</span>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-2">
                <div className="min-w-0">
                  <label className="font-bold text-slate-500 block mb-0.5">Select Existing Member</label>
                  <select
                    value={manualMemberId}
                    onChange={e => {
                      setManualMemberId(e.target.value);
                      const m = members.find(p => p.id === e.target.value);
                      if (m) {
                        setManualName(`${m.first_name} ${m.last_name}`);
                        setManualEmail(m.email);
                        setManualPhone(m.phone || '');
                      }
                    }}
                    className="w-full min-w-0 truncate min-h-[44px] sm:min-h-0 p-2.5 sm:p-2 bg-white border border-slate-200 rounded-xl outline-none font-medium"
                  >
                    <option value="">-- Or enter visitor details below --</option>
                    {members.map(m => (
                      <option key={m.id} value={m.id}>{m.first_name} {m.last_name} ({m.email})</option>
                    ))}
                  </select>
                </div>

                <div className="min-w-0">
                  <label className="font-bold text-slate-500 block mb-0.5">Full Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="John Doe"
                    value={manualName}
                    onChange={e => setManualName(e.target.value)}
                    className="w-full min-w-0 min-h-[44px] sm:min-h-0 p-2.5 sm:p-2 bg-white border border-slate-200 rounded-xl outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-2">
                <div className="min-w-0">
                  <label className="font-bold text-slate-500 block mb-0.5">Email *</label>
                  <input
                    type="email"
                    required
                    placeholder="john@example.com"
                    value={manualEmail}
                    onChange={e => setManualEmail(e.target.value)}
                    className="w-full min-w-0 min-h-[44px] sm:min-h-0 p-2.5 sm:p-2 bg-white border border-slate-200 rounded-xl outline-none"
                  />
                </div>
                <div className="min-w-0">
                  <label className="font-bold text-slate-500 block mb-0.5">Phone</label>
                  <input
                    type="text"
                    placeholder="+1 (555) 000-0000"
                    value={manualPhone}
                    onChange={e => setManualPhone(e.target.value)}
                    className="w-full min-w-0 min-h-[44px] sm:min-h-0 p-2.5 sm:p-2 bg-white border border-slate-200 rounded-xl outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 transition-all shadow-sm cursor-pointer"
                >
                  Confirm RSVP Registration
                </button>
              </div>
            </form>

            {/* Registered Attendee List */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 text-xs">
                <span className="font-extrabold text-slate-700">Registered Attendees List</span>
                <input
                  type="text"
                  placeholder="Filter roster..."
                  value={rosterSearch}
                  onChange={e => setRosterSearch(e.target.value)}
                  className="w-full sm:w-auto min-h-[40px] sm:min-h-0 p-2 sm:p-1.5 px-3 bg-slate-50 border rounded-lg text-xs outline-none"
                />
              </div>

              <div className="max-h-56 overflow-y-auto space-y-2 pr-0.5 sm:pr-1">
                {registrations
                  .filter(r => r.event_id === showRosterModal.id)
                  .filter(r => r.member_name.toLowerCase().includes(rosterSearch.toLowerCase()) || r.email.toLowerCase().includes(rosterSearch.toLowerCase()))
                  .map(reg => (
                    <div key={reg.id} className="p-3 bg-white rounded-2xl border border-slate-200 flex items-center justify-between gap-2 text-xs min-w-0">
                      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                        <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 font-black flex items-center justify-center text-xs shrink-0">
                          {reg.member_name.charAt(0)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-extrabold text-slate-900 truncate">{reg.member_name}</p>
                          <p className="text-[10px] text-slate-400 truncate">{reg.email} {reg.phone ? `• ${reg.phone}` : ''}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                        <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-md text-[10px] font-black uppercase">
                          {reg.status}
                        </span>
                        <button
                          onClick={() => handleRemoveRegistration(reg.id)}
                          className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                          title="Remove registration"
                          aria-label="Remove registration"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                  ))}

                {registrations.filter(r => r.event_id === showRosterModal.id).length === 0 && (
                  <p className="p-6 text-center text-slate-400 italic text-xs">No congregant RSVPs registered yet for this program.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* --- SINGLE OCCURRENCE OVERRIDE MODAL --- */}
      {showOverrideModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-[110] overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 max-w-md w-full p-4 sm:p-6 shadow-2xl space-y-4 my-auto max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-start gap-2 pb-3 border-b border-slate-100">
              <div className="min-w-0">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-purple-100 text-purple-900">
                  Single Occurrence Scope Override
                </span>
                <h3 className="text-base sm:text-lg font-black text-slate-900 mt-1 break-words">{showOverrideModal.event_title}</h3>
                <p className="text-xs text-slate-500">Scheduled Date: {showOverrideModal.occurrence_date}</p>
              </div>
              <button
                onClick={() => setShowOverrideModal(null)}
                className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 cursor-pointer shrink-0"
                aria-label="Close modal"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-3 text-xs min-w-0">
              <label className="font-extrabold text-slate-700 block">Select Scope Action for this Date Only</label>
              <div className="space-y-2">
                <label className="flex items-center gap-2.5 p-3 sm:p-2.5 bg-slate-50 rounded-xl border border-slate-200 cursor-pointer font-bold text-slate-800">
                  <input
                    type="radio"
                    name="occAction"
                    checked={overrideAction === 'reschedule'}
                    onChange={() => setOverrideAction('reschedule')}
                    className="shrink-0"
                  />
                  <span>⏰ Reschedule Start Time for this Date Only</span>
                </label>

                <label className="flex items-center gap-2.5 p-3 sm:p-2.5 bg-slate-50 rounded-xl border border-slate-200 cursor-pointer font-bold text-slate-800">
                  <input
                    type="radio"
                    name="occAction"
                    checked={overrideAction === 'cancel'}
                    onChange={() => setOverrideAction('cancel')}
                    className="shrink-0"
                  />
                  <span>🚫 Cancel this Specific Occurrence (e.g. Special Convention)</span>
                </label>

                <label className="flex items-center gap-2.5 p-3 sm:p-2.5 bg-slate-50 rounded-xl border border-slate-200 cursor-pointer font-bold text-slate-800">
                  <input
                    type="radio"
                    name="occAction"
                    checked={overrideAction === 'modify'}
                    onChange={() => setOverrideAction('modify')}
                    className="shrink-0"
                  />
                  <span>📍 Change Venue / Location for this Date Only</span>
                </label>
              </div>

              {overrideAction === 'reschedule' && (
                <div className="min-w-0">
                  <label className="font-bold text-slate-600 block mb-1">New Start Time for {showOverrideModal.occurrence_date}</label>
                  <input
                    type="datetime-local"
                    value={overrideNewTime}
                    onChange={e => setOverrideNewTime(e.target.value)}
                    className="w-full min-w-0 max-w-full min-h-[44px] sm:min-h-0 p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  />
                </div>
              )}

              {overrideAction === 'modify' && (
                <div className="min-w-0">
                  <label className="font-bold text-slate-600 block mb-1">New Venue / Location for {showOverrideModal.occurrence_date}</label>
                  <input
                    type="text"
                    placeholder="e.g. Main Courtyard or Youth Auditorium"
                    value={overrideNewLocation}
                    onChange={e => setOverrideNewLocation(e.target.value)}
                    className="w-full min-w-0 min-h-[44px] sm:min-h-0 p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  />
                </div>
              )}

              <div className="min-w-0">
                <label className="font-bold text-slate-600 block mb-1">Reason / Exemption Notes</label>
                <input
                  type="text"
                  placeholder="e.g. Moved start time from 9 AM to 10 AM due to National Convention"
                  value={overrideNotes}
                  onChange={e => setOverrideNotes(e.target.value)}
                  className="w-full min-w-0 min-h-[44px] sm:min-h-0 p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-slate-100">
              <button onClick={() => setShowOverrideModal(null)} className="min-h-[44px] sm:min-h-0 px-4 py-2 text-slate-600 sm:text-slate-500 bg-slate-100 sm:bg-transparent rounded-xl font-bold cursor-pointer">
                Cancel
              </button>
              <button
                onClick={() => {
                  const origStart = new Date(showOverrideModal.start_time).getTime();
                  const origEnd = new Date(showOverrideModal.end_time).getTime();
                  const origDuration = !Number.isNaN(origStart) && !Number.isNaN(origEnd) && origEnd > origStart
                    ? origEnd - origStart
                    : 7200000;
                  const newStartDt = overrideAction === 'reschedule' && overrideNewTime ? new Date(overrideNewTime) : null;
                  const validNewStart = newStartDt && !Number.isNaN(newStartDt.getTime());

                  saveOccurrenceOverride({
                    id: showOverrideModal.id,
                    event_id: showOverrideModal.event_id,
                    occurrence_date: showOverrideModal.occurrence_date,
                    action: overrideAction,
                    new_start_time: validNewStart ? newStartDt.toISOString() : undefined,
                    new_end_time: validNewStart ? new Date(newStartDt.getTime() + origDuration).toISOString() : undefined,
                    new_location: overrideAction === 'modify' ? overrideNewLocation || undefined : undefined,
                    notes: overrideNotes
                  });
                  setShowOverrideModal(null);
                  fetchEventsData();
                }}
                className="min-h-[44px] sm:min-h-0 px-5 py-2.5 bg-purple-700 text-white font-black rounded-xl hover:bg-purple-800 shadow-md cursor-pointer"
              >
                Save Occurrence Exemption
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- ATTENDANCE TRACKER MODAL --- */}
      {showAttendanceModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-[110] overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 max-w-sm w-full p-4 sm:p-6 shadow-2xl space-y-4 my-auto max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-start gap-2 pb-2 border-b border-slate-100">
              <div className="min-w-0">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800">
                  Record Attendance Headcount
                </span>
                <h3 className="text-base font-black text-slate-900 mt-1 break-words">{showAttendanceModal.event_title}</h3>
                <p className="text-xs text-slate-500">Date: {showAttendanceModal.occurrence_date}</p>
              </div>
              <button
                onClick={() => setShowAttendanceModal(null)}
                className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 cursor-pointer shrink-0"
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <label className="font-extrabold text-slate-700 block">Actual Headcount / Worshippers Present</label>
              <input
                type="number"
                min={0}
                value={attendanceHeadcount}
                onChange={e => setAttendanceHeadcount(Number(e.target.value))}
                className="w-full min-h-[44px] p-3 bg-slate-50 border border-slate-200 rounded-xl font-black text-emerald-700 text-lg tabular-nums outline-none"
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-slate-100">
              <button onClick={() => setShowAttendanceModal(null)} className="min-h-[44px] sm:min-h-0 px-4 py-2 text-slate-600 sm:text-slate-500 bg-slate-100 sm:bg-transparent rounded-xl font-bold cursor-pointer">
                Cancel
              </button>
              <button
                onClick={() => {
                  saveOccurrenceAttendance(showAttendanceModal.id, attendanceHeadcount);
                  setShowAttendanceModal(null);
                  fetchEventsData();
                }}
                className="min-h-[44px] sm:min-h-0 px-5 py-2.5 bg-emerald-600 text-white font-black rounded-xl hover:bg-emerald-700 shadow-md cursor-pointer"
              >
                Save Attendance
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminDashboard;
