import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Map as MapIcon,
  MapPin,
  Plus,
  Edit3,
  UserPlus,
  Trash2,
  Search,
  ShieldCheck,
  X,
  Crown,
  Users,
  ArrowRight,
  ArrowLeft,
  GitBranch,
  LayoutGrid,
  Compass,
  RefreshCw,
  ExternalLink,
  Clock3,
  Image as ImageIcon,
  Upload,
  Phone,
  Mail
} from 'lucide-react';
import { LocationMap } from './LocationMap';
import {
  getCurrentGpsLocation,
  getNetworkApproximateLocation,
  searchLocationByQuery,
  parseCoordinatesInput,
  GpsAccessError,
  type PlaceSearchResult
} from './churchProfileService';
import {
  getValidCoordinatePair,
  validateOptionalCoordinatePair
} from './branchLocationService';
import type { BranchServiceSchedule, ChurchBranch, District, Profile } from './types';
import {
  getBranchServiceSchedules,
  saveBranchServiceSchedule,
  deactivateBranchServiceSchedule
} from './branchServiceScheduleService';
import {
  getBranchGovernanceData,
  createDistrict,
  updateDistrict,
  deleteDistrict,
  createChurchBranch,
  updateChurchBranch,
  setBranchGeofenceRadius,
  optimizeBranchImageFile,
  sanitizeBranchImageUrl,
  resolveActorBranchGovernanceScope,
  buildDistrictPortalSummaries,
  buildStandaloneBranchSummaries,
  type BranchGovernanceScope,
  type BranchMemberCountSnapshot
} from './branchManagementService';
import {
  createLeadershipAppointment,
  endLeadershipAppointment,
  type LeadershipAppointment
} from './leadershipAppointmentService';

export interface BranchesAndDistrictsTabProps {
  profile: Profile | null;
  refreshTrigger?: number;
  onRefreshingChange?: (refreshing: boolean) => void;
}

export const BranchesAndDistrictsTab: React.FC<BranchesAndDistrictsTabProps> = ({
  profile,
  refreshTrigger = 0,
  onRefreshingChange
}) => {
  const [districts, setDistricts] = useState<District[]>([]);
  const [branches, setBranches] = useState<ChurchBranch[]>([]);
  const [leadershipAppointments, setLeadershipAppointments] = useState<LeadershipAppointment[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [branchMemberCounts, setBranchMemberCounts] = useState<Record<string, BranchMemberCountSnapshot>>({});
  const [scope, setScope] = useState<BranchGovernanceScope>({
    canCreateDistrict: false,
    hasChurchBranchAccess: false,
    hasChurchRoleAccess: false,
    manageableDistrictIds: [],
    manageableBranchIds: [],
    assignableBranchIds: []
  });

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [portalView, setPortalView] = useState<'portal' | 'hierarchy'>('portal');
  const [searchQuery, setSearchQuery] = useState('');
  const [districtFilter, setDistrictFilter] = useState<string>('all');
  const [confirmEndAppointmentId, setConfirmEndAppointmentId] = useState<string | null>(null);
  const [confirmDeleteDistrictId, setConfirmDeleteDistrictId] = useState<string | null>(null);
  const workspaceBodyRef = useRef<HTMLDivElement | null>(null);

  // District Modal State (Create / Customize)
  const [showDistrictModal, setShowDistrictModal] = useState(false);
  const [editingDistrict, setEditingDistrict] = useState<District | null>(null);
  const [districtName, setDistrictName] = useState('');
  const [districtRegion, setDistrictRegion] = useState('');
  const [districtCountry, setDistrictCountry] = useState('United States');
  const [districtDescription, setDistrictDescription] = useState('');
  const [districtHqBranchId, setDistrictHqBranchId] = useState('');
  const [districtModalError, setDistrictModalError] = useState<string | null>(null);

  // Branch Modal State (Create / Edit)
  const [showBranchModal, setShowBranchModal] = useState(false);
  const [editingBranch, setEditingBranch] = useState<ChurchBranch | null>(null);
  const [branchDistrictId, setBranchDistrictId] = useState('');
  const [branchName, setBranchName] = useState('');
  const [branchAddress, setBranchAddress] = useState('');
  const [branchCity, setBranchCity] = useState('');
  const [branchState, setBranchState] = useState('');
  const [branchDescription, setBranchDescription] = useState('');
  const [branchPhone, setBranchPhone] = useState('');
  const [branchEmail, setBranchEmail] = useState('');
  const [branchImageUrl, setBranchImageUrl] = useState('');
  const [branchGalleryImages, setBranchGalleryImages] = useState<string[]>([]);
  const [branchPastorName, setBranchPastorName] = useState('');
  const [branchPastorTitle, setBranchPastorTitle] = useState('');
  const [branchPastorBio, setBranchPastorBio] = useState('');
  const [branchPastorPhone, setBranchPastorPhone] = useState('');
  const [branchPastorEmail, setBranchPastorEmail] = useState('');
  const [branchPastorPhotoUrl, setBranchPastorPhotoUrl] = useState('');
  const [branchMediaBusy, setBranchMediaBusy] = useState(false);
  const [branchIsMain, setBranchIsMain] = useState(false);
  const [branchLatInput, setBranchLatInput] = useState('');
  const [branchLngInput, setBranchLngInput] = useState('');
  const [branchGeofenceRadius, setBranchGeofenceRadius] = useState(250);
  const [branchPlaceQuery, setBranchPlaceQuery] = useState('');
  const [branchPlaceSearching, setBranchPlaceSearching] = useState(false);
  const [branchPlaceResults, setBranchPlaceResults] = useState<PlaceSearchResult[]>([]);
  const [branchGpsLoading, setBranchGpsLoading] = useState(false);
  const [branchGpsStatus, setBranchGpsStatus] = useState<{
    tone: 'success' | 'warning' | 'error';
    message: string;
    sourceLabel?: string;
    canFallbackNetwork?: boolean;
    policyBlocked?: boolean;
  } | null>(null);
  const [showBranchMapPicker, setShowBranchMapPicker] = useState(false);
  const [branchModalError, setBranchModalError] = useState<string | null>(null);

  // Independent branch/district leadership appointment modal state
  const [leadershipTarget, setLeadershipTarget] = useState<
    | { scope_type: 'branch'; branch: ChurchBranch }
    | { scope_type: 'district'; district: District }
    | null
  >(null);
  const [leaderProfileId, setLeaderProfileId] = useState('');
  const [leaderTitle, setLeaderTitle] = useState('Pastor');
  const [leaderResponsibilities, setLeaderResponsibilities] = useState('');
  const [leaderModalError, setLeaderModalError] = useState<string | null>(null);

  // Branch Service Schedules Modal State
  const [scheduleBranch, setScheduleBranch] = useState<ChurchBranch | null>(null);
  const [branchSchedules, setBranchSchedules] = useState<BranchServiceSchedule[]>([]);
  const [schedulesLoading, setSchedulesLoading] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [scheduleModalError, setScheduleModalError] = useState<string | null>(null);
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);
  const [scheduleTitle, setScheduleTitle] = useState('');
  const [scheduleType, setScheduleType] = useState<BranchServiceSchedule['service_type']>('sunday_service');
  const [scheduleDay, setScheduleDay] = useState<number>(0);
  const [scheduleStart, setScheduleStart] = useState('09:00');
  const [scheduleEnd, setScheduleEnd] = useState('11:30');
  const [scheduleTimezone, setScheduleTimezone] = useState('Africa/Freetown');
  const [scheduleDescription, setScheduleDescription] = useState('');
  const [scheduleIsPublic, setScheduleIsPublic] = useState(true);

  const onRefreshingChangeRef = useRef(onRefreshingChange);
  onRefreshingChangeRef.current = onRefreshingChange;

  const loadData = useCallback(async (isBackgroundRefresh = false) => {
    if (isBackgroundRefresh) {
      setRefreshing(true);
      onRefreshingChangeRef.current?.(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const data = await getBranchGovernanceData();
      const resolvedScope = await resolveActorBranchGovernanceScope(
        profile?.id,
        data.districts,
        data.branches
      );
      setDistricts(data.districts);
      setBranches(data.branches);
      setLeadershipAppointments(data.leadershipAppointments);
      setProfiles(data.profiles);
      setBranchMemberCounts(data.branchMemberCounts || {});
      setScope(resolvedScope);
      if (!resolvedScope.hasChurchBranchAccess && resolvedScope.manageableDistrictIds.length === 0) {
        setPortalView('hierarchy');
        setDistrictFilter('all');
      } else if (!resolvedScope.hasChurchBranchAccess) {
        setDistrictFilter(current =>
          current !== 'all' && !resolvedScope.manageableDistrictIds.includes(current)
            ? 'all'
            : current
        );
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load districts and branches.');
    } finally {
      if (isBackgroundRefresh) {
        setRefreshing(false);
        onRefreshingChangeRef.current?.(false);
      } else {
        setLoading(false);
      }
    }
  }, [profile?.id]);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  useEffect(() => {
    if (refreshTrigger > 0) {
      void loadData(true);
    }
  }, [refreshTrigger, loadData]);

  useEffect(() => {
    const handleSync = () => {
      void loadData(true);
    };
    window.addEventListener('church_branches_updated', handleSync);
    window.addEventListener('profile_role_assignments_updated', handleSync);
    window.addEventListener('leadership_appointments_updated', handleSync);
    window.addEventListener('role_permissions_updated', handleSync);
    return () => {
      window.removeEventListener('church_branches_updated', handleSync);
      window.removeEventListener('profile_role_assignments_updated', handleSync);
      window.removeEventListener('leadership_appointments_updated', handleSync);
      window.removeEventListener('role_permissions_updated', handleSync);
    };
  }, [loadData]);

  const profileById = useMemo(() => {
    const map = new Map<string, Profile>();
    profiles.forEach(p => map.set(p.id, p));
    return map;
  }, [profiles]);

  const activeAppointments = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return leadershipAppointments.filter(appointment =>
      appointment.status === 'active' &&
      appointment.effective_from <= today &&
      (!appointment.effective_to || appointment.effective_to >= today)
    );
  }, [leadershipAppointments]);

  const branchLeadershipMap = useMemo(() => {
    const map = new Map<string, LeadershipAppointment[]>();
    activeAppointments.forEach(appointment => {
      if (appointment.scope_type !== 'branch' || !appointment.branch_id) return;
      const list = map.get(appointment.branch_id) || [];
      list.push(appointment);
      map.set(appointment.branch_id, list);
    });
    return map;
  }, [activeAppointments]);

  const districtOverseersMap = useMemo(() => {
    const map = new Map<string, LeadershipAppointment[]>();
    activeAppointments.forEach(appointment => {
      if (appointment.scope_type !== 'district' || !appointment.district_id) return;
      const list = map.get(appointment.district_id) || [];
      list.push(appointment);
      map.set(appointment.district_id, list);
    });
    return map;
  }, [activeAppointments]);

  const isDistrictScopedOnly = !scope.hasChurchBranchAccess && scope.manageableDistrictIds.length > 0;
  const isBranchScopedOnly = !scope.hasChurchBranchAccess && scope.manageableDistrictIds.length === 0;

  const scopedBranches = useMemo(() => {
    if (scope.hasChurchBranchAccess) return branches;
    if (isDistrictScopedOnly) {
      const allowedDistricts = new Set(scope.manageableDistrictIds);
      return branches.filter(b => Boolean(b.district_id && allowedDistricts.has(b.district_id)));
    }
    const allowedBranches = new Set(scope.manageableBranchIds);
    if (allowedBranches.size === 0 && profile?.branch_id) {
      allowedBranches.add(profile.branch_id);
    }
    return branches.filter(b => allowedBranches.has(b.id));
  }, [branches, isDistrictScopedOnly, profile?.branch_id, scope.hasChurchBranchAccess, scope.manageableBranchIds, scope.manageableDistrictIds]);

  const scopedDistricts = useMemo(() => {
    if (scope.hasChurchBranchAccess) return districts;
    if (isDistrictScopedOnly) {
      const allowedDistricts = new Set(scope.manageableDistrictIds);
      return districts.filter(d => allowedDistricts.has(d.id));
    }
    const branchDistrictIds = new Set(
      scopedBranches.map(b => b.district_id).filter((id): id is string => Boolean(id))
    );
    return districts.filter(d => branchDistrictIds.has(d.id));
  }, [districts, isDistrictScopedOnly, scope.hasChurchBranchAccess, scope.manageableDistrictIds, scopedBranches]);

  const scopedBranchIdSet = useMemo(() => new Set(scopedBranches.map(b => b.id)), [scopedBranches]);
  const scopedDistrictIdSet = useMemo(() => new Set(scopedDistricts.map(d => d.id)), [scopedDistricts]);

  const scopedAppointments = useMemo(() => {
    if (scope.hasChurchBranchAccess) return activeAppointments;
    return activeAppointments.filter(appointment => {
      if (appointment.scope_type === 'branch') {
        return Boolean(appointment.branch_id && scopedBranchIdSet.has(appointment.branch_id));
      }
      if (appointment.scope_type === 'district') {
        return isDistrictScopedOnly && Boolean(appointment.district_id && scopedDistrictIdSet.has(appointment.district_id));
      }
      return false;
    });
  }, [activeAppointments, isDistrictScopedOnly, scope.hasChurchBranchAccess, scopedBranchIdSet, scopedDistrictIdSet]);

  const manageableDistricts = useMemo(() => {
    const allowed = new Set(scope.manageableDistrictIds);
    return scopedDistricts.filter(d => scope.hasChurchBranchAccess || allowed.has(d.id));
  }, [scopedDistricts, scope]);

  const visibleDistricts = useMemo(() => {
    if (districtFilter === 'unassigned') return [];
    if (districtFilter !== 'all') {
      return scopedDistricts.filter(d => d.id === districtFilter);
    }
    return scopedDistricts;
  }, [scopedDistricts, districtFilter]);

  const districtPortalSummaries = useMemo(
    () =>
      isBranchScopedOnly
        ? []
        : buildDistrictPortalSummaries({
            districts: scopedDistricts,
            branches: scopedBranches,
            profiles,
            leadershipAppointments,
            branchMemberCounts
          }),
    [branchMemberCounts, isBranchScopedOnly, leadershipAppointments, profiles, scopedBranches, scopedDistricts]
  );

  const standaloneBranchSummaries = useMemo(() => {
    if (!scope.hasChurchBranchAccess && !isBranchScopedOnly) return [];
    return buildStandaloneBranchSummaries({
      branches: scopedBranches,
      profiles,
      leadershipAppointments,
      branchMemberCounts
    });
  }, [branchMemberCounts, isBranchScopedOnly, leadershipAppointments, profiles, scope.hasChurchBranchAccess, scopedBranches]);

  const filteredDistrictPortalSummaries = useMemo(() => {
    if (districtFilter === 'unassigned') return [];
    const query = searchQuery.trim().toLowerCase();
    return districtPortalSummaries.filter(summary => {
      if (districtFilter !== 'all' && summary.district.id !== districtFilter) return false;
      if (!query) return true;
      const inDistrict =
        summary.district.name.toLowerCase().includes(query) ||
        summary.district.region.toLowerCase().includes(query) ||
        summary.district.country.toLowerCase().includes(query) ||
        (summary.district.description || '').toLowerCase().includes(query);
      const inOverseers = summary.overseerNames.some(name => name.toLowerCase().includes(query));
      const inBranches = summary.branchSummaries.some(
        bs =>
          bs.branch.name.toLowerCase().includes(query) ||
          bs.branch.city.toLowerCase().includes(query) ||
          (bs.branch.state || bs.branch.state_or_region || '').toLowerCase().includes(query)
      );
      return inDistrict || inOverseers || inBranches;
    });
  }, [districtFilter, districtPortalSummaries, searchQuery]);

  const filteredStandaloneBranchSummaries = useMemo(() => {
    if (districtFilter !== 'all' && districtFilter !== 'unassigned') return [];
    const query = searchQuery.trim().toLowerCase();
    if (!query) return standaloneBranchSummaries;
    return standaloneBranchSummaries.filter(bs => {
      const leaders = branchLeadershipMap.get(bs.branch.id) || [];
      const leaderMatch = leaders.some(l => {
        const member = profileById.get(l.profile_id);
        const fullName = member ? `${member.first_name} ${member.last_name}`.toLowerCase() : '';
        return fullName.includes(query);
      });
      return (
        bs.branch.name.toLowerCase().includes(query) ||
        bs.branch.city.toLowerCase().includes(query) ||
        (bs.branch.state || bs.branch.state_or_region || '').toLowerCase().includes(query) ||
        bs.branch.address.toLowerCase().includes(query) ||
        'standalone'.includes(query) ||
        leaderMatch
      );
    });
  }, [branchLeadershipMap, districtFilter, profileById, searchQuery, standaloneBranchSummaries]);

  const stats = useMemo(() => {
    const branchIdsWithPastor = new Set(
      scopedAppointments
        .filter(appointment =>
          appointment.scope_type === 'branch' &&
          appointment.branch_id &&
          appointment.title.toLowerCase().includes('pastor')
        )
        .map(appointment => appointment.branch_id as string)
    );
    const totalBranchLeaders = scopedAppointments.filter(
      appointment => appointment.scope_type === 'branch' && appointment.branch_id
    ).length;
    const totalBranchMembers = scopedBranches.reduce((sum, branch) => {
      const snapshot = branchMemberCounts[branch.id];
      if (snapshot) return sum + snapshot.total;
      return (
        sum +
        profiles.filter(p => p.branch_id === branch.id && p.membership_status !== 'archived').length
      );
    }, 0);
    return {
      districtCount: scopedDistricts.length,
      branchCount: scopedBranches.length,
      standaloneCount: standaloneBranchSummaries.length,
      branchesWithPastor: branchIdsWithPastor.size,
      totalBranchLeaders,
      totalBranchMembers,
      designatedHqCount: isBranchScopedOnly
        ? scopedBranches.filter(b => b.is_main_branch).length
        : districtPortalSummaries.filter(summary => Boolean(summary.hqBranch)).length
    };
  }, [branchMemberCounts, districtPortalSummaries, isBranchScopedOnly, profiles, scopedAppointments, scopedBranches, scopedDistricts.length, standaloneBranchSummaries.length]);

  const openDistrictHierarchy = (districtId: string) => {
    setDistrictFilter(districtId);
    setSearchQuery('');
    setPortalView('hierarchy');
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    requestAnimationFrame(() => {
      workspaceBodyRef.current?.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'nearest'
      });
    });
  };

  const openCreateDistrict = () => {
    setEditingDistrict(null);
    setDistrictName('');
    setDistrictRegion('');
    setDistrictCountry('United States');
    setDistrictDescription('');
    setDistrictHqBranchId('');
    setDistrictModalError(null);
    setShowDistrictModal(true);
  };

  const openEditDistrict = (district: District) => {
    const currentHq = branches.find(b => b.district_id === district.id && b.is_main_branch);
    setEditingDistrict(district);
    setDistrictName(district.name);
    setDistrictRegion(district.region);
    setDistrictCountry(district.country);
    setDistrictDescription(district.description || '');
    setDistrictHqBranchId(currentHq?.id || '');
    setDistrictModalError(null);
    setShowDistrictModal(true);
  };

  const openCreateBranch = (presetDistrictId?: string | null) => {
    setEditingBranch(null);
    const defaultDist =
      presetDistrictId === null
        ? ''
        : presetDistrictId ||
          manageableDistricts[0]?.id ||
          districts[0]?.id ||
          '';
    setBranchDistrictId(defaultDist);
    setBranchName('');
    setBranchAddress('');
    setBranchCity('');
    setBranchState('');
    setBranchDescription('');
    setBranchPhone('');
    setBranchEmail('');
    setBranchImageUrl('');
    setBranchGalleryImages([]);
    setBranchPastorName('');
    setBranchPastorTitle('');
    setBranchPastorBio('');
    setBranchPastorPhone('');
    setBranchPastorEmail('');
    setBranchPastorPhotoUrl('');
    setBranchIsMain(false);
    setBranchLatInput('');
    setBranchLngInput('');
    setBranchGeofenceRadius(250);
    setBranchPlaceQuery('');
    setBranchPlaceResults([]);
    setBranchGpsStatus(null);
    setShowBranchMapPicker(false);
    setBranchModalError(null);
    setShowBranchModal(true);
  };

  const openEditBranch = (branch: ChurchBranch) => {
    setEditingBranch(branch);
    setBranchDistrictId(branch.district_id || '');
    setBranchName(branch.name);
    setBranchAddress(branch.address);
    setBranchCity(branch.city);
    setBranchState(branch.state || branch.state_or_region || '');
    setBranchDescription(branch.description || '');
    setBranchPhone(branch.phone || '');
    setBranchEmail(branch.email || '');
    setBranchImageUrl(branch.image_url || '');
    setBranchGalleryImages(Array.isArray(branch.gallery_images) ? branch.gallery_images : []);
    setBranchPastorName(branch.pastor_name || '');
    setBranchPastorTitle(branch.pastor_title || '');
    setBranchPastorBio(branch.pastor_bio || '');
    setBranchPastorPhone(branch.pastor_phone || '');
    setBranchPastorEmail(branch.pastor_email || '');
    setBranchPastorPhotoUrl(branch.pastor_photo_url || '');
    setBranchIsMain(branch.is_main_branch);
    const coords = getValidCoordinatePair(branch.latitude, branch.longitude);
    setBranchLatInput(coords ? String(coords.lat) : '');
    setBranchLngInput(coords ? String(coords.lng) : '');
    setBranchGeofenceRadius(branch.geofence_radius_meters || 250);
    setBranchPlaceQuery('');
    setBranchPlaceResults([]);
    setBranchGpsStatus(null);
    setShowBranchMapPicker(Boolean(coords));
    setBranchModalError(null);
    setShowBranchModal(true);
  };

  const openAssignLeadership = (branch: ChurchBranch) => {
    setLeadershipTarget({ scope_type: 'branch', branch });
    const branchMember = profiles.find(p => p.branch_id === branch.id && p.membership_status === 'active');
    setLeaderProfileId(branchMember?.id || '');
    setLeaderTitle('Pastor');
    setLeaderResponsibilities('');
    setLeaderModalError(null);
  };

  const openAssignDistrictLeadership = (district: District) => {
    setLeadershipTarget({ scope_type: 'district', district });
    const districtBranchIds = new Set(branches.filter(branch => branch.district_id === district.id).map(branch => branch.id));
    const districtMember = profiles.find(p => p.branch_id && districtBranchIds.has(p.branch_id) && p.membership_status === 'active');
    setLeaderProfileId(districtMember?.id || '');
    setLeaderTitle('District Overseer');
    setLeaderResponsibilities('');
    setLeaderModalError(null);
  };

  const handleSaveDistrict = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setDistrictModalError(null);
    setNotice(null);
    try {
      if (editingDistrict) {
        const updated = await updateDistrict({
          id: editingDistrict.id,
          name: districtName,
          region: districtRegion,
          country: districtCountry,
          description: districtDescription,
          hq_branch_id: scope.hasChurchBranchAccess ? (districtHqBranchId || null) : undefined,
          update_hq: scope.hasChurchBranchAccess
        });
        setShowDistrictModal(false);
        setNotice(`Customized district "${updated.name}".`);
      } else {
        const created = await createDistrict({
          name: districtName,
          region: districtRegion,
          country: districtCountry,
          description: districtDescription
        });
        setShowDistrictModal(false);
        setNotice(`Created district "${created.name}".`);
      }
      await loadData(true);
    } catch (cause) {
      setDistrictModalError(cause instanceof Error ? cause.message : 'Unable to save district.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDistrict = async (district: District) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await deleteDistrict(district.id);
      setConfirmDeleteDistrictId(null);
      if (districtFilter === district.id) {
        setDistrictFilter('all');
      }
      setNotice(`Deleted district "${district.name}".`);
      await loadData(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to delete district.');
    } finally {
      setSaving(false);
    }
  };

  const handleUseBranchDeviceGps = async () => {
    setBranchGpsLoading(true);
    setBranchGpsStatus(null);
    try {
      const loc = await getCurrentGpsLocation();
      setBranchLatInput(String(loc.lat));
      setBranchLngInput(String(loc.lng));
      setShowBranchMapPicker(true);
      if (loc.source === 'device') {
        setBranchGpsStatus({
          tone: 'success',
          message: loc.accuracy
            ? `Device GPS locked (±${loc.accuracy}m accuracy). Branch pin updated.`
            : 'Device GPS coordinates acquired for this branch.',
          sourceLabel: loc.accuracy ? `Device GPS (±${loc.accuracy}m)` : 'Device GPS'
        });
      } else {
        setBranchGpsStatus({
          tone: 'warning',
          message:
            loc.warning ||
            'Using approximate network location. Verify the pin on the map picker before saving.',
          sourceLabel: 'Network Location'
        });
      }
    } catch (err: any) {
      const isPolicyBlocked = err instanceof GpsAccessError && err.code === 'POLICY_BLOCKED';
      setBranchGpsStatus({
        tone: 'error',
        message:
          err?.message ||
          'Location access was denied. Search the branch address or pick a point on the map below.',
        canFallbackNetwork: err instanceof GpsAccessError,
        policyBlocked: isPolicyBlocked
      });
    } finally {
      setBranchGpsLoading(false);
    }
  };

  const handleBranchPlaceSearch = async () => {
    const query = branchPlaceQuery.trim();
    if (!query) return;
    const parsed = parseCoordinatesInput(query);
    if (parsed) {
      setBranchLatInput(String(parsed.lat));
      setBranchLngInput(String(parsed.lng));
      setBranchPlaceResults([]);
      setShowBranchMapPicker(true);
      setBranchGpsStatus({
        tone: 'success',
        message: `Pinned coordinates ${parsed.lat}, ${parsed.lng} on the map picker.`,
        sourceLabel: 'Custom Coordinates'
      });
      return;
    }

    setBranchPlaceSearching(true);
    setBranchGpsStatus(null);
    try {
      const hits = await searchLocationByQuery(query);
      setBranchPlaceResults(hits);
      if (hits.length === 0) {
        setBranchGpsStatus({
          tone: 'warning',
          message: `No matching map results found for "${query}". Try adding city/country or picking directly on the map.`
        });
      }
    } catch (searchErr: any) {
      setBranchGpsStatus({
        tone: 'error',
        message: searchErr?.message || 'Unable to search map locations right now.'
      });
    } finally {
      setBranchPlaceSearching(false);
    }
  };

  const handleUploadBranchCover = async (file: File) => {
    setBranchModalError(null);
    setBranchMediaBusy(true);
    try {
      const optimized = await optimizeBranchImageFile(file);
      setBranchImageUrl(optimized.dataUrl);
    } catch (cause) {
      setBranchModalError(cause instanceof Error ? cause.message : 'Unable to upload cover image.');
    } finally {
      setBranchMediaBusy(false);
    }
  };

  const handleUploadBranchGalleryFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBranchModalError(null);
    setBranchMediaBusy(true);
    try {
      const next = [...branchGalleryImages];
      for (const file of Array.from(files)) {
        if (next.length >= 12) break;
        const optimized = await optimizeBranchImageFile(file, 1200);
        if (!next.includes(optimized.dataUrl)) {
          next.push(optimized.dataUrl);
        }
      }
      setBranchGalleryImages(next);
    } catch (cause) {
      setBranchModalError(cause instanceof Error ? cause.message : 'Unable to upload gallery photos.');
    } finally {
      setBranchMediaBusy(false);
    }
  };

  const handleUploadPastorPortrait = async (file: File) => {
    setBranchModalError(null);
    setBranchMediaBusy(true);
    try {
      const optimized = await optimizeBranchImageFile(file, 900);
      setBranchPastorPhotoUrl(optimized.dataUrl);
    } catch (cause) {
      setBranchModalError(cause instanceof Error ? cause.message : 'Unable to upload pastor portrait.');
    } finally {
      setBranchMediaBusy(false);
    }
  };

  const handlePrefillAppointedPastor = () => {
    if (!editingBranch) return;
    const today = new Date().toISOString().slice(0, 10);
    const branchAppointments = leadershipAppointments.filter(
      item =>
        item.scope_type === 'branch' &&
        item.branch_id === editingBranch.id &&
        item.status === 'active' &&
        item.effective_from <= today &&
        (!item.effective_to || item.effective_to >= today)
    );
    const pastorAppt =
      branchAppointments.find(item => item.title.toLowerCase().includes('pastor')) || branchAppointments[0];
    if (!pastorAppt) return;
    const appointedMember = profileById.get(pastorAppt.profile_id);
    if (!appointedMember) return;

    setBranchPastorName(`${appointedMember.first_name} ${appointedMember.last_name}`.trim());
    setBranchPastorTitle(pastorAppt.title || 'Branch Pastor');
    if (appointedMember.phone) setBranchPastorPhone(appointedMember.phone);
    if (appointedMember.email) setBranchPastorEmail(appointedMember.email);
    if (appointedMember.avatar_url && sanitizeBranchImageUrl(appointedMember.avatar_url)) {
      setBranchPastorPhotoUrl(appointedMember.avatar_url);
    }
  };

  const handleSaveBranch = async (event: React.FormEvent) => {
    event.preventDefault();
    setBranchModalError(null);
    const coordCheck = validateOptionalCoordinatePair(branchLatInput, branchLngInput);
    if (!Number.isInteger(branchGeofenceRadius) || branchGeofenceRadius < 50 || branchGeofenceRadius > 500) {
      setBranchModalError('Geofence radius must be a whole number between 50 and 500 metres.');
      return;
    }
    if (!coordCheck.valid) {
      setBranchModalError(coordCheck.error);
      return;
    }

    const trimmedCover = branchImageUrl.trim();
    if (trimmedCover && !sanitizeBranchImageUrl(trimmedCover)) {
      setBranchModalError('Cover image must be a valid HTTPS URL or uploaded JPG, PNG, WebP, or GIF file.');
      return;
    }

    const trimmedPastorPhoto = branchPastorPhotoUrl.trim();
    if (trimmedPastorPhoto && !sanitizeBranchImageUrl(trimmedPastorPhoto)) {
      setBranchModalError('Branch pastor portrait must be a valid HTTPS URL or uploaded JPG, PNG, WebP, or GIF file.');
      return;
    }

    const trimmedPastorEmail = branchPastorEmail.trim();
    if (trimmedPastorEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedPastorEmail)) {
      setBranchModalError('Branch pastor email must be a valid email address.');
      return;
    }

    setSaving(true);
    setNotice(null);
    const normalizedDistrictId = branchDistrictId.trim() || null;
    try {
      if (editingBranch) {
        const updated = await updateChurchBranch({
          id: editingBranch.id,
          district_id: normalizedDistrictId,
          name: branchName,
          address: branchAddress,
          city: branchCity,
          state: branchState,
          is_main_branch: branchIsMain,
          latitude: coordCheck.latitude,
          longitude: coordCheck.longitude,
          description: branchDescription,
          phone: branchPhone,
          email: branchEmail,
          image_url: trimmedCover || null,
          gallery_images: branchGalleryImages,
          pastor_name: branchPastorName,
          pastor_title: branchPastorTitle,
          pastor_bio: branchPastorBio,
          pastor_photo_url: trimmedPastorPhoto || null,
          pastor_phone: branchPastorPhone,
          pastor_email: trimmedPastorEmail || null
        });
        await setBranchGeofenceRadius(updated.id, branchGeofenceRadius);
        setShowBranchModal(false);
        setNotice(`Updated branch "${updated.name}".`);
      } else {
        const created = await createChurchBranch({
          district_id: normalizedDistrictId,
          name: branchName,
          address: branchAddress,
          city: branchCity,
          state: branchState,
          is_main_branch: branchIsMain,
          latitude: coordCheck.latitude,
          longitude: coordCheck.longitude,
          description: branchDescription,
          phone: branchPhone,
          email: branchEmail,
          image_url: trimmedCover || null,
          gallery_images: branchGalleryImages,
          pastor_name: branchPastorName,
          pastor_title: branchPastorTitle,
          pastor_bio: branchPastorBio,
          pastor_photo_url: trimmedPastorPhoto || null,
          pastor_phone: branchPastorPhone,
          pastor_email: trimmedPastorEmail || null
        });
        await setBranchGeofenceRadius(created.id, branchGeofenceRadius);
        setShowBranchModal(false);
        setNotice(`Created branch "${created.name}".`);
      }
      await loadData(true);
    } catch (cause) {
      setBranchModalError(cause instanceof Error ? cause.message : 'Unable to save branch.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateLeadershipAppointment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!leadershipTarget || !leaderProfileId || !leaderTitle.trim()) return;
    setSaving(true);
    setLeaderModalError(null);
    setNotice(null);
    try {
      const appointment = await createLeadershipAppointment({
        profile_id: leaderProfileId,
        scope_type: leadershipTarget.scope_type,
        branch_id: leadershipTarget.scope_type === 'branch' ? leadershipTarget.branch.id : null,
        district_id: leadershipTarget.scope_type === 'district' ? leadershipTarget.district.id : null,
        title: leaderTitle,
        responsibilities: leaderResponsibilities
      });
      const member = profileById.get(leaderProfileId);
      setLeadershipTarget(null);
      setNotice(
        `Appointed ${member ? `${member.first_name} ${member.last_name}` : 'member'} as ${appointment.title}.`
      );
      await loadData(true);
    } catch (cause) {
      setLeaderModalError(cause instanceof Error ? cause.message : 'Unable to create leadership appointment.');
    } finally {
      setSaving(false);
    }
  };

  const handleEndLeadershipAppointment = async (appointment: LeadershipAppointment) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await endLeadershipAppointment(appointment.id);
      setConfirmEndAppointmentId(null);
      setNotice('Leadership appointment ended. Its history has been retained.');
      await loadData(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to end leadership appointment.');
    } finally {
      setSaving(false);
    }
  };

  const resetScheduleDraft = () => {
    setEditingScheduleId(null);
    setScheduleTitle('');
    setScheduleType('sunday_service');
    setScheduleDay(0);
    setScheduleStart('09:00');
    setScheduleEnd('11:30');
    setScheduleTimezone('Africa/Freetown');
    setScheduleDescription('');
    setScheduleIsPublic(true);
    setScheduleModalError(null);
  };

  const openBranchSchedulesModal = async (branch: ChurchBranch) => {
    setScheduleBranch(branch);
    resetScheduleDraft();
    setSchedulesLoading(true);
    try {
      const items = await getBranchServiceSchedules(branch.id);
      setBranchSchedules(items.filter(item => item.is_active));
    } catch (cause) {
      setBranchSchedules([]);
      setScheduleModalError(cause instanceof Error ? cause.message : 'Unable to load service schedules.');
    } finally {
      setSchedulesLoading(false);
    }
  };

  const handleEditScheduleRow = (schedule: BranchServiceSchedule) => {
    setEditingScheduleId(schedule.id);
    setScheduleTitle(schedule.title);
    setScheduleType(schedule.service_type);
    setScheduleDay(schedule.day_of_week);
    setScheduleStart(schedule.start_time.slice(0, 5));
    setScheduleEnd(schedule.end_time ? schedule.end_time.slice(0, 5) : '');
    setScheduleTimezone(schedule.timezone || 'Africa/Freetown');
    setScheduleDescription(schedule.description || '');
    setScheduleIsPublic(Boolean(schedule.is_public));
    setScheduleModalError(null);
  };

  const handleSaveBranchSchedule = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!scheduleBranch) return;
    setSavingSchedule(true);
    setScheduleModalError(null);
    try {
      await saveBranchServiceSchedule({
        id: editingScheduleId,
        branch_id: scheduleBranch.id,
        title: scheduleTitle,
        service_type: scheduleType,
        day_of_week: scheduleDay,
        start_time: scheduleStart,
        end_time: scheduleEnd || null,
        timezone: scheduleTimezone,
        description: scheduleDescription || null,
        is_public: scheduleIsPublic
      });
      const updated = await getBranchServiceSchedules(scheduleBranch.id);
      setBranchSchedules(updated.filter(item => item.is_active));
      resetScheduleDraft();
      setNotice(`Saved service schedule for "${scheduleBranch.name}".`);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('church_branches_updated'));
    } catch (cause) {
      setScheduleModalError(cause instanceof Error ? cause.message : 'Unable to save service schedule.');
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleDeactivateSchedule = async (scheduleId: string) => {
    if (!scheduleBranch) return;
    setSavingSchedule(true);
    setScheduleModalError(null);
    try {
      await deactivateBranchServiceSchedule(scheduleId);
      const updated = await getBranchServiceSchedules(scheduleBranch.id);
      setBranchSchedules(updated.filter(item => item.is_active));
      if (editingScheduleId === scheduleId) resetScheduleDraft();
      setNotice(`Removed service schedule from "${scheduleBranch.name}".`);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('church_branches_updated'));
    } catch (cause) {
      setScheduleModalError(cause instanceof Error ? cause.message : 'Unable to remove service schedule.');
    } finally {
      setSavingSchedule(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-slate-500">Loading districts, branches, and leadership…</div>;
  }

  return (
    <div className="space-y-4 sm:space-y-6 min-w-0 w-full">
      {/* Governance Actions Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4 min-w-0">
        <p className="text-xs sm:text-sm text-slate-500 leading-relaxed min-w-0">
          {scope.hasChurchBranchAccess
            ? 'Church-wide administration: create districts, establish branches, and appoint branch or district leadership.'
            : isDistrictScopedOnly
            ? 'District oversight: manage branches within your assigned district and appoint branch leadership.'
            : 'Branch administration: manage your assigned branch details, GPS location, and branch leadership.'}
        </p>

        {(scope.canCreateDistrict || scope.hasChurchBranchAccess || manageableDistricts.length > 0) && (
          <div className="flex items-center gap-2 sm:gap-2.5 w-full lg:w-auto shrink-0">
            {scope.canCreateDistrict && (
              <button
                type="button"
                onClick={openCreateDistrict}
                className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 px-3.5 sm:px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <MapIcon size={15} /> New District
              </button>
            )}

            {(scope.hasChurchBranchAccess || manageableDistricts.length > 0) && (
              <button
                type="button"
                onClick={() => openCreateBranch()}
                className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 px-3.5 sm:px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Plus size={15} /> New Branch
              </button>
            )}
          </div>
        )}
      </div>

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs font-bold text-slate-500">Districts</div>
          <div className="text-xl sm:text-2xl font-black text-slate-900 mt-1 tabular-nums">{stats.districtCount}</div>
          <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 tabular-nums truncate">
            {isBranchScopedOnly ? 'Assigned parent district' : `${stats.designatedHqCount} with District HQ`}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs font-bold text-slate-500">Church Branches</div>
          <div className="text-xl sm:text-2xl font-black text-slate-900 mt-1 tabular-nums">{stats.branchCount}</div>
          <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 tabular-nums truncate">
            {stats.branchesWithPastor} w/ Pastor{stats.standaloneCount > 0 ? ` · ${stats.standaloneCount} standalone` : ''}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs font-bold text-slate-500">Members Across Branches</div>
          <div className="text-xl sm:text-2xl font-black text-emerald-700 mt-1 tabular-nums">
            {stats.totalBranchMembers}
          </div>
          <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 truncate">Active congregation</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs font-bold text-slate-500">Branch Leadership</div>
          <div className="text-xl sm:text-2xl font-black text-indigo-700 mt-1 tabular-nums">{stats.totalBranchLeaders}</div>
          <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 truncate">Active scoped appointments</div>
        </div>
      </div>

      {error && <div role="alert" className="p-3 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-sm">{error}</div>}
      {notice && <div role="status" className="p-3 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-sm">{notice}</div>}

      {/* Internal Portal View Switcher & Filter Toolbar */}
      <div
        ref={workspaceBodyRef}
        className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0"
      >
        {!isBranchScopedOnly ? (
          <div
            role="tablist"
            aria-label="Branches and Districts workspace views"
            className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl w-full sm:w-auto shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={portalView === 'portal'}
              onClick={() => setPortalView('portal')}
              className={`min-h-[42px] sm:min-h-[40px] px-2.5 sm:px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap min-w-0 transition-colors cursor-pointer ${
                portalView === 'portal'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid size={15} className="shrink-0" />
              <span className="truncate">District Portal</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={portalView === 'hierarchy'}
              onClick={() => setPortalView('hierarchy')}
              className={`min-h-[42px] sm:min-h-[40px] px-2.5 sm:px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap min-w-0 transition-colors cursor-pointer ${
                portalView === 'hierarchy'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <GitBranch size={15} className="shrink-0" />
              <span className="truncate">Branch Hierarchy</span>
            </button>
          </div>
        ) : (
          <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-100 text-xs font-bold text-slate-700 shrink-0">
            <Building2 size={14} className="text-indigo-600 shrink-0" />
            <span>My Branch Governance</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 flex-1 lg:justify-end min-w-0">
          <label className="relative block w-full sm:flex-1 sm:max-w-xs min-w-0">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={
                portalView === 'portal'
                  ? 'Search district, HQ branch, or city…'
                  : 'Search branch, city, or assigned leader…'
              }
              className="w-full min-w-0 min-h-[44px] pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </label>

          {!isBranchScopedOnly && (
            <div className="flex items-center gap-2 w-full sm:w-auto min-w-0">
              <label className="text-xs font-bold text-slate-500 shrink-0" htmlFor="district-filter-select">
                District:
              </label>
              <select
                id="district-filter-select"
                value={districtFilter}
                onChange={e => setDistrictFilter(e.target.value)}
                className="flex-1 sm:flex-initial min-w-0 w-full sm:w-56 min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800 truncate"
              >
                <option value="all">
                  {scope.hasChurchBranchAccess ? `All Scopes (${scopedDistricts.length})` : `Assigned Districts (${scopedDistricts.length})`}
                </option>
                {scopedDistricts.map(d => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
                {scope.hasChurchBranchAccess && standaloneBranchSummaries.length > 0 && (
                  <option value="unassigned">Standalone / No District ({standaloneBranchSummaries.length})</option>
                )}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Internal District Portal View */}
      {portalView === 'portal' && !isBranchScopedOnly && (
        <div role="tabpanel" aria-label="District Portal Summary" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-slate-900">District Summary Portal</h3>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Compare member distribution, designated District HQ campuses, and open each district&apos;s branch hierarchy.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setDistrictFilter('all');
                setPortalView('hierarchy');
              }}
              className="self-start sm:self-auto min-h-[36px] sm:min-h-0 text-xs font-bold text-indigo-700 hover:text-indigo-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Explore Full Branch Hierarchy</span>
              <ArrowRight size={14} />
            </button>
          </div>

          {filteredDistrictPortalSummaries.length === 0 && filteredStandaloneBranchSummaries.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-700">
                {scopedDistricts.length === 0 && standaloneBranchSummaries.length === 0
                  ? 'No districts or branches are assigned in your scope yet.'
                  : 'No districts or standalone branches match your current search or filter.'}
              </p>
              {scopedDistricts.length === 0 && standaloneBranchSummaries.length === 0 && scope.canCreateDistrict ? (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={openCreateDistrict}
                    className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus size={14} /> Create First District
                  </button>
                  <button
                    type="button"
                    onClick={() => openCreateBranch(null)}
                    className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus size={14} /> Create Standalone Branch
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setDistrictFilter('all');
                  }}
                  className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs cursor-pointer"
                >
                  Reset Filters
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-4">
              {filteredDistrictPortalSummaries.map(summary => {
                const { district, hqBranch, branchSummaries } = summary;
                const canManageThisDistrict =
                  scope.hasChurchBranchAccess || scope.manageableDistrictIds.includes(district.id);
                const hqBranchSummary = hqBranch
                  ? branchSummaries.find(bs => bs.branch.id === hqBranch.id)
                  : undefined;

                return (
                  <article
                    key={district.id}
                    className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3.5 sm:gap-4 min-w-0"
                  >
                    {/* Card Header & Quick-Action Link */}
                    <div className="space-y-3.5 sm:space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 sm:gap-3">
                        <div className="min-w-0">
                          <h4 className="text-base sm:text-lg font-extrabold text-slate-900 break-words sm:truncate">
                            {district.name}
                          </h4>
                          <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>{district.region}, {district.country}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              Oversight:{' '}
                              {summary.overseerNames.length > 0
                                ? summary.overseerNames.join(', ')
                                : 'No district admin assigned'}
                            </span>
                          </div>
                          {district.description && (
                            <p className="text-xs text-slate-600 mt-1.5 line-clamp-2">
                              {district.description}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto shrink-0">
                          {canManageThisDistrict && (
                            <button
                              type="button"
                              onClick={() => openEditDistrict(district)}
                              aria-label={`Customize ${district.name}`}
                              title={`Customize ${district.name}`}
                              className="flex-1 sm:flex-initial min-h-[42px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Edit3 size={13} /> Customize
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openDistrictHierarchy(district.id)}
                            className="flex-1 sm:flex-initial min-h-[42px] sm:min-h-[40px] px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <span>Manage Branch Hierarchy</span>
                            <ArrowRight size={14} />
                          </button>
                        </div>
                      </div>

                      {/* District Member & Coverage Summary Strip */}
                      <div className="grid grid-cols-3 gap-2 sm:gap-3 py-2.5 sm:py-3 border-t border-b border-slate-100">
                        <div className="min-w-0">
                          <div className="text-[11px] sm:text-xs font-semibold text-slate-500 flex items-center gap-1 sm:gap-1.5">
                            <Users size={12} className="text-slate-400 shrink-0 sm:w-[13px] sm:h-[13px]" />
                            <span className="truncate">Members</span>
                          </div>
                          <div className="text-lg sm:text-xl font-black text-slate-900 mt-1 tabular-nums">
                            {summary.totalMembers}
                          </div>
                          <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 tabular-nums leading-tight">
                            {summary.activeMembers !== summary.totalMembers
                              ? `${summary.activeMembers} active`
                              : `${summary.totalBranches} ${summary.totalBranches === 1 ? 'branch' : 'branches'}`}
                          </div>
                        </div>

                        <div className="min-w-0">
                          <div className="text-[11px] sm:text-xs font-semibold text-slate-500 flex items-center gap-1 sm:gap-1.5">
                            <Building2 size={12} className="text-slate-400 shrink-0 sm:w-[13px] sm:h-[13px]" />
                            <span className="truncate">Branches</span>
                          </div>
                          <div className="text-lg sm:text-xl font-black text-slate-900 mt-1 tabular-nums">
                            {summary.totalBranches}
                          </div>
                          <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 tabular-nums leading-tight">
                            {summary.branchesWithPastor} w/ Pastor
                          </div>
                        </div>

                        <div className="min-w-0">
                          <div className="text-[11px] sm:text-xs font-semibold text-slate-500 flex items-center gap-1 sm:gap-1.5">
                            <ShieldCheck size={12} className="text-slate-400 shrink-0 sm:w-[13px] sm:h-[13px]" />
                            <span className="truncate">Leaders</span>
                          </div>
                          <div className="text-lg sm:text-xl font-black text-indigo-700 mt-1 tabular-nums">
                            {summary.totalBranchLeaders}
                          </div>
                          <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 leading-tight truncate">
                            Appointments
                          </div>
                        </div>
                      </div>

                      {/* Visual HQ Branch Indicator */}
                      {hqBranch ? (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 px-3 sm:px-3.5 py-2.5 rounded-xl bg-amber-50/75 border border-amber-200/80 min-w-0">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                              <Crown size={16} />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-extrabold text-amber-800 shrink-0">
                                  District HQ
                                </span>
                                <span className="text-sm font-extrabold text-slate-900 truncate">
                                  {hqBranch.name}
                                </span>
                              </div>
                              <div className="text-xs text-slate-600 truncate">
                                {hqBranch.address}, {hqBranch.city}, {hqBranch.state}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-3 pl-10 sm:pl-0 sm:block sm:text-right shrink-0">
                            <div className="text-xs font-bold text-amber-900 tabular-nums whitespace-nowrap">
                              {hqBranchSummary?.memberCount ?? 0}{' '}
                              {(hqBranchSummary?.memberCount ?? 0) === 1 ? 'member' : 'members'}
                            </div>
                            <div className="text-[11px] text-amber-700 tabular-nums whitespace-nowrap">
                              {hqBranchSummary?.leaderCount ?? 0}{' '}
                              {(hqBranchSummary?.leaderCount ?? 0) === 1 ? 'leader' : 'leaders'}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 px-3 sm:px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80 min-w-0">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-slate-200/70 text-slate-500 flex items-center justify-center shrink-0">
                              <Crown size={15} />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-700">
                                No District HQ Designated
                              </div>
                              <div className="text-xs text-slate-500">
                                {summary.totalBranches > 0
                                  ? 'Designate one branch as this district’s HQ.'
                                  : 'Add a branch first to assign a District HQ.'}
                              </div>
                            </div>
                          </div>
                          {scope.hasChurchBranchAccess && summary.totalBranches > 0 && (
                            <button
                              type="button"
                              onClick={() => openEditDistrict(district)}
                              className="w-full sm:w-auto min-h-[40px] sm:min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs whitespace-nowrap shrink-0 cursor-pointer flex items-center justify-center"
                            >
                              Assign HQ
                            </button>
                          )}
                        </div>
                      )}

                      {/* Compact Branch Hierarchy Breakdown */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-slate-600">
                            Branch Roster ({branchSummaries.length})
                          </span>
                          <span className="text-slate-400">Members per branch</span>
                        </div>

                        {branchSummaries.length === 0 ? (
                          <div className="py-3 flex items-center justify-between gap-3 border-t border-slate-100 text-xs text-slate-500">
                            <span>No branches established in this district yet.</span>
                            {canManageThisDistrict && (
                              <button
                                type="button"
                                onClick={() => openCreateBranch(district.id)}
                                className="font-bold text-indigo-700 hover:text-indigo-800 whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                + Add Branch
                              </button>
                            )}
                          </div>
                        ) : (
                          <ul className="divide-y divide-slate-100 border-t border-slate-100">
                            {branchSummaries.map(bs => {
                              const sharePercent =
                                summary.totalMembers > 0
                                  ? Math.round((bs.memberCount / summary.totalMembers) * 100)
                                  : 0;
                              return (
                                <li
                                  key={bs.branch.id}
                                  className="py-2 flex items-center justify-between gap-2.5 sm:gap-3 text-xs min-w-0"
                                >
                                  <div className="flex items-center gap-2 min-w-0 flex-1">
                                    {bs.branch.is_main_branch ? (
                                      <Crown
                                        size={13}
                                        className="text-amber-600 shrink-0"
                                        aria-label="District HQ branch"
                                      />
                                    ) : (
                                      <MapPin size={13} className="text-slate-400 shrink-0" />
                                    )}
                                    <span className="font-semibold text-slate-800 truncate">
                                      {bs.branch.name}
                                    </span>
                                    {bs.branch.is_main_branch && (
                                      <span className="text-[11px] font-bold text-amber-700 shrink-0">
                                        HQ
                                      </span>
                                    )}
                                    <span className="text-slate-400 hidden sm:inline truncate">
                                      · {bs.branch.city}, {bs.branch.state}
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-2.5 shrink-0">
                                    <div
                                      className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden hidden sm:block"
                                      aria-hidden="true"
                                    >
                                      <div
                                        className={`h-full rounded-full ${
                                          bs.branch.is_main_branch ? 'bg-amber-500' : 'bg-indigo-500'
                                        }`}
                                        style={{ width: `${Math.max(sharePercent, bs.memberCount > 0 ? 12 : 0)}%` }}
                                      />
                                    </div>
                                    <span className="font-bold text-slate-700 tabular-nums whitespace-nowrap w-auto sm:w-20 text-right">
                                      {bs.memberCount} {bs.memberCount === 1 ? 'member' : 'members'}
                                    </span>
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {filteredStandaloneBranchSummaries.length > 0 && (
            <article className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3.5 sm:space-y-4 min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
                <div className="min-w-0">
                  <h4 className="text-base font-extrabold text-slate-900">
                    Standalone Branches (No District)
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Church-wide campuses operating directly under church administration without a district grouping.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openDistrictHierarchy('unassigned')}
                  className="w-full sm:w-auto self-start sm:self-auto min-h-[42px] sm:min-h-[38px] px-3.5 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Manage Standalone Hierarchy</span>
                  <ArrowRight size={14} />
                </button>
              </div>
              <ul className="divide-y divide-slate-100 border-t border-slate-100">
                {filteredStandaloneBranchSummaries.map(bs => {
                  const stateLabel = bs.branch.state || bs.branch.state_or_region || '';
                  return (
                    <li key={bs.branch.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-3 text-xs min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        {bs.branch.is_main_branch ? (
                          <Crown size={14} className="text-amber-600 shrink-0" aria-label="Church Main Branch" />
                        ) : (
                          <MapPin size={14} className="text-slate-400 shrink-0" />
                        )}
                        <span className="font-bold text-slate-900 truncate">{bs.branch.name}</span>
                        {bs.branch.is_main_branch && (
                          <span className="text-[11px] font-bold text-amber-700 shrink-0">Church Main</span>
                        )}
                        <span className="text-slate-400 hidden sm:inline truncate">
                          · {bs.branch.city}{stateLabel ? `, ${stateLabel}` : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 pl-6 sm:pl-0 shrink-0 tabular-nums">
                        <span className="text-slate-500 whitespace-nowrap">
                          {bs.leaderCount} {bs.leaderCount === 1 ? 'leader' : 'leaders'}
                        </span>
                        <span className="font-bold text-slate-700 whitespace-nowrap w-auto sm:w-20 text-right">
                          {bs.memberCount} {bs.memberCount === 1 ? 'member' : 'members'}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </article>
          )}
        </div>
      )}

      {/* Detailed Branch Hierarchy View */}
      {portalView === 'hierarchy' && (
        <div role="tabpanel" aria-label="Branch Hierarchy Management" className="space-y-6">
          {districtFilter !== 'all' && (
            <div className="bg-white border border-slate-200 rounded-2xl px-3.5 sm:px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
              <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-700 min-w-0">
                <GitBranch size={15} className="text-indigo-600 shrink-0" />
                <span className="truncate">
                  Managing hierarchy for{' '}
                  <strong className="text-slate-900">
                    {districtFilter === 'unassigned'
                      ? 'Standalone Branches (No District)'
                      : districts.find(d => d.id === districtFilter)?.name || 'selected district'}
                  </strong>
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 sm:gap-3 w-full sm:w-auto shrink-0">
                <button
                  type="button"
                  onClick={() => setDistrictFilter('all')}
                  className="min-h-[38px] sm:min-h-0 px-2 text-xs font-bold text-slate-600 hover:text-slate-900 whitespace-nowrap cursor-pointer"
                >
                  Show All Scopes
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDistrictFilter('all');
                    setPortalView('portal');
                  }}
                  className="min-h-[38px] sm:min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <ArrowLeft size={13} /> Back to District Portal
                </button>
              </div>
            </div>
          )}

          {/* District Sections & Branch Cards */}
          <div className="space-y-6">
        {visibleDistricts.map(district => {
          const allDistrictBranches = scopedBranches.filter(b => b.district_id === district.id);
          const districtHqBranch = allDistrictBranches.find(b => b.is_main_branch) || null;
          const query = searchQuery.trim().toLowerCase();
          const districtBranches = allDistrictBranches.filter(b => {
            if (!query) return true;
            const leaders = branchLeadershipMap.get(b.id) || [];
            const leaderMatch = leaders.some(l => {
              const member = profileById.get(l.profile_id);
              const fullName = member ? `${member.first_name} ${member.last_name}`.toLowerCase() : '';
              return fullName.includes(query);
            });
            return (
              b.name.toLowerCase().includes(query) ||
              b.city.toLowerCase().includes(query) ||
              (b.state || b.state_or_region || '').toLowerCase().includes(query) ||
              b.address.toLowerCase().includes(query) ||
              leaderMatch
            );
          });

          const canManageThisDistrict =
            scope.hasChurchBranchAccess || scope.manageableDistrictIds.includes(district.id);
          const overseers = districtOverseersMap.get(district.id) || [];
          const isConfirmingDistrictDelete = confirmDeleteDistrictId === district.id;

          if (query && districtBranches.length === 0) return null;

          return (
            <section key={district.id} className="space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-2.5 border-b border-slate-200">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-extrabold text-slate-900">{district.name}</h3>
                    <span className="text-xs font-semibold text-slate-500 tabular-nums">
                      · {district.region}, {district.country} · {allDistrictBranches.length} {allDistrictBranches.length === 1 ? 'branch' : 'branches'}
                    </span>
                    {districtHqBranch ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700">
                        <Crown size={12} /> District HQ: {districtHqBranch.name}
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-slate-400">
                        No District HQ assigned
                      </span>
                    )}
                  </div>
                  {district.description && (
                    <p className="text-xs text-slate-600 mt-1">{district.description}</p>
                  )}
                  <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-semibold text-slate-600">District Leadership:</span>
                    {overseers.length === 0 ? (
                      <span className="text-slate-400">No district leadership appointments yet</span>
                    ) : (
                      overseers.map((appointment, idx) => {
                        const member = profileById.get(appointment.profile_id);
                        return (
                          <span key={appointment.id} className="inline-flex items-center gap-1 text-slate-700 font-medium">
                            {idx > 0 ? ', ' : ''}
                            {member ? `${member.first_name} ${member.last_name}` : appointment.profile_id} ({appointment.title})
                            {canManageThisDistrict && (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => void handleEndLeadershipAppointment(appointment)}
                                className="ml-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                aria-label={`End ${appointment.title} appointment`}
                                title="End appointment"
                              >
                                <X size={12} />
                              </button>
                            )}
                          </span>
                        );
                      })
                    )}
                  </div>
                </div>

                {canManageThisDistrict && (
                  <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditDistrict(district)}
                      className="flex-1 min-w-[140px] sm:flex-initial sm:min-w-0 min-h-[42px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Edit3 size={14} /> Customize District
                    </button>

                    <button
                      type="button"
                      onClick={() => openCreateBranch(district.id)}
                      className="flex-1 min-w-[140px] sm:flex-initial sm:min-w-0 min-h-[42px] sm:min-h-[40px] px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Plus size={14} /> Add Branch to District
                    </button>
                    <button
                      type="button"
                      onClick={() => openAssignDistrictLeadership(district)}
                      className="flex-1 min-w-[140px] sm:flex-initial sm:min-w-0 min-h-[42px] sm:min-h-[40px] px-3.5 py-2 rounded-xl border border-violet-200 bg-violet-50 hover:bg-violet-100 text-violet-700 font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <UserPlus size={14} /> Appoint District Leader
                    </button>

                    {scope.canCreateDistrict && (
                      isConfirmingDistrictDelete ? (
                        <div className="flex items-center gap-1.5 w-full sm:w-auto">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleDeleteDistrict(district)}
                            className="flex-1 sm:flex-initial min-h-[42px] sm:min-h-[40px] px-3 py-2 rounded-xl bg-rose-600 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => setConfirmDeleteDistrictId(null)}
                            className="flex-1 sm:flex-initial min-h-[42px] sm:min-h-[40px] px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 font-semibold text-xs cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={saving || allDistrictBranches.length > 0}
                          onClick={() => setConfirmDeleteDistrictId(district.id)}
                          aria-label={`Delete district ${district.name}`}
                          title={
                            allDistrictBranches.length > 0
                              ? 'Move or remove all branches before deleting this district'
                              : `Delete ${district.name}`
                          }
                          className="flex-1 min-w-[140px] sm:flex-initial sm:min-w-0 min-h-[42px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Trash2 size={14} /> Delete
                        </button>
                      )
                    )}
                  </div>
                )}
              </div>

              {districtBranches.length === 0 ? (
                <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center text-sm text-slate-500">
                  No branches registered in this district yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3.5 sm:gap-4">
                  {districtBranches.map(branch => {
                    const leaders = branchLeadershipMap.get(branch.id) || [];
                    const canEditBranch = scope.manageableBranchIds.includes(branch.id);
                    const canAssignLeadership = scope.manageableBranchIds.includes(branch.id);

                    return (
                      <article
                        key={branch.id}
                        className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0"
                      >
                        <div className="space-y-3">
                          {branch.image_url && (
                            <div className="relative h-32 w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                              <img
                                src={branch.image_url}
                                alt={branch.name}
                                className="w-full h-full object-cover"
                                referrerPolicy="no-referrer"
                              />
                              {(branch.gallery_images?.length || 0) > 0 && (
                                <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-slate-900/80 text-white text-[10px] font-bold tabular-nums">
                                  +{(branch.gallery_images?.length || 0)} photos
                                </span>
                              )}
                            </div>
                          )}
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h4 className="font-extrabold text-slate-900 text-base break-words">{branch.name}</h4>
                                {branch.is_main_branch && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700">
                                    <Crown size={12} /> District HQ
                                  </span>
                                )}
                              </div>
                              {branch.description && (
                                <p className="text-xs text-slate-600 mt-1 line-clamp-2 leading-relaxed">
                                  {branch.description}
                                </p>
                              )}
                              <p className="text-xs text-slate-500 mt-1 flex items-start gap-1.5 min-w-0">
                                <MapPin size={13} className="shrink-0 text-slate-400 mt-0.5" />
                                <span className="break-words">{branch.address}, {branch.city}, {branch.state}</span>
                              </p>
                              {(branch.phone || branch.email) && (
                                <p className="text-[11px] text-slate-500 mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                                  {branch.phone && <span>{branch.phone}</span>}
                                  {branch.phone && branch.email && <span aria-hidden="true">·</span>}
                                  {branch.email && <span className="truncate">{branch.email}</span>}
                                </p>
                              )}
                              {(() => {
                                const branchCoords = getValidCoordinatePair(branch.latitude, branch.longitude);
                                return (
                                  <p className="text-[11px] text-slate-500 mt-1 flex items-center gap-1.5 font-mono tabular-nums">
                                    <Compass size={12} className={branchCoords ? 'text-emerald-600 shrink-0' : 'text-slate-300 shrink-0'} />
                                    {branchCoords ? (
                                      <span>
                                        GPS: {branchCoords.lat.toFixed(5)}, {branchCoords.lng.toFixed(5)}
                                      </span>
                                    ) : (
                                      <span className="font-sans text-slate-400">GPS coordinates not configured</span>
                                    )}
                                  </p>
                                );
                              })()}
                            </div>
                          </div>

                          {/* Branch Leadership Appointments */}
                          <div className="pt-3 border-t border-slate-100 space-y-2">
                            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                              <ShieldCheck size={13} className="text-indigo-600" />
                              <span>Branch Leadership ({leaders.length})</span>
                            </div>

                            {leaders.length === 0 ? (
                              <p className="text-xs text-slate-400">
                                No branch leadership appointments yet.
                              </p>
                            ) : (
                              <div className="space-y-1.5">
                                {leaders.map(assignment => {
                                  const member = profileById.get(assignment.profile_id);
                                  const canManageThisRole = canAssignLeadership;
                                  const isConfirming = confirmEndAppointmentId === assignment.id;

                                  return (
                                    <div
                                      key={assignment.id}
                                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-xs min-w-0"
                                    >
                                      <div className="min-w-0">
                                        <span className="font-bold text-slate-900 block truncate">
                                          {member ? `${member.first_name} ${member.last_name}` : assignment.profile_id}
                                        </span>
                                        <span className="text-slate-500 font-semibold block truncate">
                                          {assignment.title}
                                        </span>
                                      </div>

                                      {canManageThisRole && (
                                        isConfirming ? (
                                          <div className="flex items-center gap-1.5 shrink-0">
                                            <button
                                              type="button"
                                              disabled={saving}
                                              onClick={() => void handleEndLeadershipAppointment(assignment)}
                                              className="min-h-[34px] sm:min-h-0 px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold text-[11px] cursor-pointer"
                                            >
                                              Confirm
                                            </button>
                                            <button
                                              type="button"
                                              disabled={saving}
                                              onClick={() => setConfirmEndAppointmentId(null)}
                                              className="min-h-[34px] sm:min-h-0 px-2 py-1 rounded-lg border border-slate-200 bg-white text-slate-600 font-semibold text-[11px] cursor-pointer"
                                            >
                                              Cancel
                                            </button>
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            disabled={saving}
                                            onClick={() => setConfirmEndAppointmentId(assignment.id)}
                                            aria-label={`End ${member ? member.first_name : 'leader'} appointment at ${branch.name}`}
                                            className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                                          >
                                            <Trash2 size={14} />
                                          </button>
                                        )
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Card Footer Actions */}
                        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                          {canEditBranch && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditBranch(branch)}
                                className="flex-1 sm:flex-initial min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                              >
                                <Edit3 size={14} /> Edit Branch
                              </button>
                              <button
                                type="button"
                                onClick={() => void openBranchSchedulesModal(branch)}
                                className="flex-1 sm:flex-initial min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                              >
                                <Clock3 size={14} /> Service Times
                              </button>
                            </>
                          )}

                          <Link
                            to={`/locations/${branch.id}`}
                            className="flex-1 sm:flex-initial min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                          >
                            <ExternalLink size={14} /> Public Page
                          </Link>

                          {canAssignLeadership && (
                            <button
                              type="button"
                              onClick={() => openAssignLeadership(branch)}
                              className="flex-1 sm:flex-initial sm:ml-auto min-h-[44px] px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                            >
                              <UserPlus size={14} /> Assign Leadership
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}

        {(districtFilter === 'all' || districtFilter === 'unassigned') && filteredStandaloneBranchSummaries.length > 0 && (
          <section className="space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-2.5 border-b border-slate-200">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-extrabold text-slate-900">Standalone Branches (No District)</h3>
                  <span className="text-xs font-semibold text-slate-500 tabular-nums">
                    · Church-Wide Administration · {filteredStandaloneBranchSummaries.length}{' '}
                    {filteredStandaloneBranchSummaries.length === 1 ? 'branch' : 'branches'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Branches operating independently without district membership. Church-wide admins may designate one standalone Church Main Branch or attach a branch to a district later.
                </p>
              </div>
              {scope.hasChurchBranchAccess && (
                <button
                  type="button"
                  onClick={() => openCreateBranch(null)}
                  className="w-full sm:w-auto self-start lg:self-auto min-h-[42px] sm:min-h-[40px] px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Plus size={14} /> Add Standalone Branch
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3.5 sm:gap-4">
              {filteredStandaloneBranchSummaries.map(({ branch, memberCount }) => {
                const leaders = branchLeadershipMap.get(branch.id) || [];
                const canEditBranch = scope.manageableBranchIds.includes(branch.id);
                const canAssignLeadership = scope.manageableBranchIds.includes(branch.id);
                const stateLabel = branch.state || branch.state_or_region || '';

                return (
                  <article
                    key={branch.id}
                    className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0"
                  >
                    <div className="space-y-3">
                      {branch.image_url && (
                        <div className="relative h-32 w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                          <img
                            src={branch.image_url}
                            alt={branch.name}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                          {(branch.gallery_images?.length || 0) > 0 && (
                            <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-slate-900/80 text-white text-[10px] font-bold tabular-nums">
                              +{(branch.gallery_images?.length || 0)} photos
                            </span>
                          )}
                        </div>
                      )}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="font-extrabold text-slate-900 text-base break-words">{branch.name}</h4>
                            {branch.is_main_branch && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700">
                                <Crown size={12} /> Church Main Branch
                              </span>
                            )}
                          </div>
                          {branch.description && (
                            <p className="text-xs text-slate-600 mt-1 line-clamp-2 leading-relaxed">
                              {branch.description}
                            </p>
                          )}
                          <p className="text-xs text-slate-500 mt-1 flex items-start gap-1.5 min-w-0">
                            <MapPin size={13} className="shrink-0 text-slate-400 mt-0.5" />
                            <span className="break-words">
                              {branch.address}, {branch.city}
                              {stateLabel ? `, ${stateLabel}` : ''} · {memberCount}{' '}
                              {memberCount === 1 ? 'member' : 'members'}
                            </span>
                          </p>
                          {(() => {
                            const branchCoords = getValidCoordinatePair(branch.latitude, branch.longitude);
                            return (
                              <p className="text-[11px] text-slate-500 mt-1 flex items-center gap-1.5 font-mono tabular-nums">
                                <Compass size={12} className={branchCoords ? 'text-emerald-600 shrink-0' : 'text-slate-300 shrink-0'} />
                                {branchCoords ? (
                                  <span>
                                    GPS: {branchCoords.lat.toFixed(5)}, {branchCoords.lng.toFixed(5)}
                                  </span>
                                ) : (
                                  <span className="font-sans text-slate-400">GPS coordinates not configured</span>
                                )}
                              </p>
                            );
                          })()}
                        </div>
                      </div>

                      <div className="pt-3 border-t border-slate-100 space-y-2">
                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                          <ShieldCheck size={13} className="text-indigo-600" />
                          <span>Branch Leadership ({leaders.length})</span>
                        </div>
                        {leaders.length === 0 ? (
                          <p className="text-xs text-slate-400">
                            No branch-scoped pastor or leaders assigned yet.
                          </p>
                        ) : (
                          <div className="space-y-1.5">
                            {leaders.map(assignment => {
                              const member = profileById.get(assignment.profile_id);
                              const canManageThisRole = canAssignLeadership;
                              const isConfirming = confirmEndAppointmentId === assignment.id;

                              return (
                                <div
                                  key={assignment.id}
                                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-xs min-w-0"
                                >
                                  <div className="min-w-0">
                                    <span className="font-bold text-slate-900 block truncate">
                                      {member ? `${member.first_name} ${member.last_name}` : assignment.profile_id}
                                    </span>
                                    <span className="text-slate-500 font-semibold block truncate">
                                      {assignment.title}
                                    </span>
                                  </div>
                                  {canManageThisRole && (
                                    isConfirming ? (
                                      <div className="flex items-center gap-1.5 shrink-0">
                                        <button
                                          type="button"
                                          disabled={saving}
                                          onClick={() => void handleEndLeadershipAppointment(assignment)}
                                          className="min-h-[34px] sm:min-h-0 px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold text-[11px] cursor-pointer"
                                        >
                                          Confirm
                                        </button>
                                        <button
                                          type="button"
                                          disabled={saving}
                                          onClick={() => setConfirmEndAppointmentId(null)}
                                          className="min-h-[34px] sm:min-h-0 px-2 py-1 rounded-lg border border-slate-200 bg-white text-slate-600 font-semibold text-[11px] cursor-pointer"
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={saving}
                                        onClick={() => setConfirmEndAppointmentId(assignment.id)}
                                        aria-label={`End ${member ? member.first_name : 'leader'} appointment at ${branch.name}`}
                                        className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    )
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      {canEditBranch && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditBranch(branch)}
                            className="flex-1 sm:flex-initial min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                          >
                            <Edit3 size={14} /> Edit Branch
                          </button>
                          <button
                            type="button"
                            onClick={() => void openBranchSchedulesModal(branch)}
                            className="flex-1 sm:flex-initial min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                          >
                            <Clock3 size={14} /> Service Times
                          </button>
                        </>
                      )}
                      <Link
                        to={`/locations/${branch.id}`}
                        className="flex-1 sm:flex-initial min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <ExternalLink size={14} /> Public Page
                      </Link>
                      {canAssignLeadership && (
                        <button
                          type="button"
                          onClick={() => openAssignLeadership(branch)}
                          className="flex-1 sm:flex-initial sm:ml-auto min-h-[44px] px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <UserPlus size={14} /> Assign Leadership
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}
          </div>
        </div>
      )}

      {/* Create / Customize District Modal */}
      {showDistrictModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-0 sm:p-4"
          onClick={() => { if (!saving) setShowDistrictModal(false); }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="district-modal-title"
            onSubmit={handleSaveDistrict}
            onClick={e => e.stopPropagation()}
            className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl overflow-hidden max-h-[90dvh] flex flex-col"
          >
            <div className="p-4 sm:p-6 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
              <h3 id="district-modal-title" className="text-lg font-black text-slate-900 truncate">
                {editingDistrict ? 'Customize District' : 'Create District'}
              </h3>
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowDistrictModal(false)}
                className="w-10 h-10 flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl cursor-pointer shrink-0"
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-4 sm:p-6 space-y-4 overflow-y-auto">
              {districtModalError && (
                <div role="alert" className="p-3 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold">
                  {districtModalError}
                </div>
              )}
              <label className="block text-sm font-bold text-slate-700 min-w-0">
                District Name
                <input
                  required
                  type="text"
                  value={districtName}
                  onChange={e => setDistrictName(e.target.value)}
                  placeholder="e.g. Southern Heritage District"
                  className="mt-1 w-full min-w-0 min-h-[44px] px-3 py-2 border border-slate-200 rounded-xl bg-white font-medium"
                />
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-sm font-bold text-slate-700 min-w-0">
                  Region
                  <input
                    required
                    type="text"
                    value={districtRegion}
                    onChange={e => setDistrictRegion(e.target.value)}
                    placeholder="e.g. Southeast"
                    className="mt-1 w-full min-w-0 min-h-[44px] px-3 py-2 border border-slate-200 rounded-xl bg-white font-medium"
                  />
                </label>
                <label className="block text-sm font-bold text-slate-700 min-w-0">
                  Country
                  <input
                    required
                    type="text"
                    value={districtCountry}
                    onChange={e => setDistrictCountry(e.target.value)}
                    placeholder="e.g. United States"
                    className="mt-1 w-full min-w-0 min-h-[44px] px-3 py-2 border border-slate-200 rounded-xl bg-white font-medium"
                  />
                </label>
              </div>
              <label className="block text-sm font-bold text-slate-700 min-w-0">
                Description <span className="text-xs font-normal text-slate-400">(optional)</span>
                <textarea
                  rows={2}
                  value={districtDescription}
                  onChange={e => setDistrictDescription(e.target.value)}
                  placeholder="Regional coverage, parish grouping, or oversight notes"
                  className="mt-1 w-full min-w-0 px-3 py-2 border border-slate-200 rounded-xl bg-white font-medium text-sm resize-y"
                />
              </label>

              {editingDistrict && scope.hasChurchBranchAccess && (() => {
                const candidateBranches = branches.filter(b => b.district_id === editingDistrict.id);
                return (
                  <div className="pt-1 space-y-1.5 min-w-0">
                    <label className="block text-sm font-bold text-slate-700 min-w-0">
                      District HQ Branch
                      <select
                        value={districtHqBranchId}
                        onChange={e => setDistrictHqBranchId(e.target.value)}
                        disabled={candidateBranches.length === 0}
                        className="mt-1 w-full min-w-0 truncate min-h-[44px] px-3 py-2 border border-slate-200 rounded-xl bg-white font-medium disabled:bg-slate-50 disabled:text-slate-400"
                      >
                        <option value="">No HQ designated</option>
                        {candidateBranches.map(b => (
                          <option key={b.id} value={b.id}>
                            {b.name} ({b.city}, {b.state})
                          </option>
                        ))}
                      </select>
                    </label>
                    <p className="text-xs text-slate-500">
                      {candidateBranches.length === 0
                        ? 'Add a branch to this district first to assign its District HQ.'
                        : 'Only one branch per district can be designated as District HQ. Choosing a new branch replaces the previous HQ automatically.'}
                    </p>
                  </div>
                );
              })()}
            </div>
            <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6 border-t border-slate-200 bg-slate-50 grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2 shrink-0">
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowDistrictModal(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-bold cursor-pointer flex items-center justify-center"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-extrabold cursor-pointer disabled:opacity-50 flex items-center justify-center"
              >
                {saving ? 'Saving…' : editingDistrict ? 'Save District Changes' : 'Create District'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create / Edit Branch Modal */}
      {showBranchModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-0 sm:p-4"
          onClick={() => { if (!saving) setShowBranchModal(false); }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="branch-modal-title"
            onSubmit={handleSaveBranch}
            onClick={e => e.stopPropagation()}
            className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col"
          >
            <div className="p-4 sm:p-6 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
              <h3 id="branch-modal-title" className="text-lg font-black text-slate-900 truncate">
                {editingBranch ? 'Edit Church Branch' : 'Create Church Branch'}
              </h3>
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowBranchModal(false)}
                className="w-10 h-10 flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl cursor-pointer shrink-0"
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-4 overflow-y-auto">
              {branchModalError && (
                <div role="alert" className="p-3 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold">
                  {branchModalError}
                </div>
              )}

              <label className="block text-sm font-bold text-slate-700 min-w-0">
                District {scope.hasChurchBranchAccess && <span className="text-xs font-normal text-slate-400">(optional)</span>}
                <select
                  required={!scope.hasChurchBranchAccess && scope.manageableDistrictIds.length > 0}
                  disabled={!scope.hasChurchBranchAccess && scope.manageableDistrictIds.length === 0}
                  value={branchDistrictId}
                  onChange={e => {
                    const nextDistrictId = e.target.value;
                    if (nextDistrictId !== branchDistrictId) {
                      setBranchIsMain(false);
                    }
                    setBranchDistrictId(nextDistrictId);
                  }}
                  className="mt-1 w-full min-w-0 truncate min-h-[44px] px-3 py-2 border border-slate-200 rounded-xl bg-white disabled:bg-slate-100 font-medium"
                >
                  {scope.hasChurchBranchAccess || !branchDistrictId ? (
                    <option value="">No District (Standalone / Church-Wide)</option>
                  ) : (
                    <option value="">Select district</option>
                  )}
                  {(isBranchScopedOnly ? scopedDistricts : manageableDistricts).map(d => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </label>

              <label className="block text-sm font-bold text-slate-700 min-w-0">
                Branch Name
                <input
                  required
                  type="text"
                  value={branchName}
                  onChange={e => setBranchName(e.target.value)}
                  placeholder="e.g. Harbor Light Chapel"
                  className="mt-1 w-full min-w-0 min-h-[44px] px-3 py-2 border border-slate-200 rounded-xl bg-white font-medium"
                />
              </label>

              <label className="block text-sm font-bold text-slate-700 min-w-0">
                Street Address
                <input
                  required
                  type="text"
                  value={branchAddress}
                  onChange={e => setBranchAddress(e.target.value)}
                  placeholder="e.g. 410 Harbor Boulevard"
                  className="mt-1 w-full min-w-0 min-h-[44px] px-3 py-2 border border-slate-200 rounded-xl bg-white font-medium"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-sm font-bold text-slate-700 min-w-0">
                  City
                  <input
                    required
                    type="text"
                    value={branchCity}
                    onChange={e => setBranchCity(e.target.value)}
                    placeholder="e.g. Newark"
                    className="mt-1 w-full min-w-0 min-h-[44px] px-3 py-2 border border-slate-200 rounded-xl bg-white font-medium"
                  />
                </label>
                <label className="block text-sm font-bold text-slate-700 min-w-0">
                  State / Province
                  <input
                    required
                    type="text"
                    value={branchState}
                    onChange={e => setBranchState(e.target.value)}
                    placeholder="e.g. NJ"
                    className="mt-1 w-full min-w-0 min-h-[44px] px-3 py-2 border border-slate-200 rounded-xl bg-white font-medium"
                  />
                </label>
              </div>

              {/* Branch Overview, Public Contact & Campus Photographs */}
              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 space-y-3 min-w-0">
                <div className="border-b border-slate-200/80 pb-2">
                  <span className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                    <ImageIcon size={14} className="text-indigo-600 shrink-0" />
                    <span>Branch Page Profile &amp; Campus Photos <span className="font-normal text-slate-500">(optional)</span></span>
                  </span>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Displayed on this branch&apos;s dedicated public page alongside service times, local groups, and events.
                  </p>
                </div>

                <label className="block text-xs font-bold text-slate-700 min-w-0">
                  Campus Overview &amp; Welcome Message
                  <textarea
                    rows={3}
                    maxLength={4000}
                    value={branchDescription}
                    onChange={e => setBranchDescription(e.target.value)}
                    placeholder="Introduce this congregation, ministry emphasis, and what visitors can expect."
                    className="mt-1 w-full min-w-0 px-3 py-2 border border-slate-200 rounded-xl bg-white text-xs font-medium"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block text-xs font-bold text-slate-700 min-w-0">
                    Public Contact Phone
                    <div className="relative mt-1">
                      <Phone size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <input
                        type="text"
                        maxLength={60}
                        value={branchPhone}
                        onChange={e => setBranchPhone(e.target.value)}
                        placeholder="e.g. +1 (212) 555-0140"
                        className="w-full min-w-0 min-h-[42px] pl-8 pr-3 py-2 border border-slate-200 rounded-xl bg-white text-xs font-medium"
                      />
                    </div>
                  </label>
                  <label className="block text-xs font-bold text-slate-700 min-w-0">
                    Public Contact Email
                    <div className="relative mt-1">
                      <Mail size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <input
                        type="email"
                        maxLength={160}
                        value={branchEmail}
                        onChange={e => setBranchEmail(e.target.value)}
                        placeholder="e.g. campus@faithhealingbiblechurch.org"
                        className="w-full min-w-0 min-h-[42px] pl-8 pr-3 py-2 border border-slate-200 rounded-xl bg-white text-xs font-medium"
                      />
                    </div>
                  </label>
                </div>

                {/* Cover Photo Upload / URL */}
                <div className="space-y-2 pt-1">
                  <label className="block text-xs font-bold text-slate-700">
                    Cover Photograph
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={branchImageUrl}
                      onChange={e => setBranchImageUrl(e.target.value)}
                      placeholder="Paste HTTPS image URL or upload below"
                      className="flex-1 min-w-0 min-h-[42px] px-3 py-2 border border-slate-200 rounded-xl bg-white text-xs font-medium"
                    />
                    <label className="min-h-[42px] px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0">
                      <Upload size={13} />
                      <span>{branchMediaBusy ? 'Processing…' : 'Upload Cover'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        disabled={branchMediaBusy}
                        onChange={e => {
                          const file = e.target.files?.[0];
                          if (file) void handleUploadBranchCover(file);
                          e.currentTarget.value = '';
                        }}
                        className="hidden"
                      />
                    </label>
                    {branchImageUrl && (
                      <button
                        type="button"
                        onClick={() => setBranchImageUrl('')}
                        className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-700 text-slate-600 font-bold text-xs cursor-pointer shrink-0"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  {branchImageUrl && sanitizeBranchImageUrl(branchImageUrl) && (
                    <div className="relative h-36 w-full rounded-xl overflow-hidden border border-slate-200 bg-white">
                      <img
                        src={branchImageUrl}
                        alt="Branch cover preview"
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                  )}
                </div>

                {/* Multi-Photo Gallery */}
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-700">
                      Branch Photo Gallery ({branchGalleryImages.length}/12)
                    </span>
                    <label className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer">
                      <Plus size={13} />
                      <span>Add Photos</span>
                      <input
                        type="file"
                        multiple
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        disabled={branchMediaBusy || branchGalleryImages.length >= 12}
                        onChange={e => {
                          void handleUploadBranchGalleryFiles(e.target.files);
                          e.currentTarget.value = '';
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                  {branchGalleryImages.length > 0 && (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                      {branchGalleryImages.map((imgUrl, idx) => (
                        <div key={`${idx}-${imgUrl.slice(0, 24)}`} className="relative group h-20 rounded-xl overflow-hidden border border-slate-200 bg-white">
                          <img src={imgUrl} alt={`Branch gallery ${idx + 1}`} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                          <button
                            type="button"
                            onClick={() => setBranchGalleryImages(prev => prev.filter((_, i) => i !== idx))}
                            aria-label={`Remove gallery photo ${idx + 1}`}
                            className="absolute top-1 right-1 w-6 h-6 rounded-full bg-slate-900/80 text-white flex items-center justify-center hover:bg-rose-600 cursor-pointer"
                          >
                            <X size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Branch Pastor Profile & Contact (Optional) */}
              {(() => {
                const today = new Date().toISOString().slice(0, 10);
                const hasAppointedPastor = Boolean(
                  editingBranch &&
                    leadershipAppointments.some(
                      item =>
                        item.scope_type === 'branch' &&
                        item.branch_id === editingBranch.id &&
                        item.status === 'active' &&
                        item.effective_from <= today &&
                        (!item.effective_to || item.effective_to >= today)
                    )
                );
                return (
                  <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 space-y-3 min-w-0">
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200/80 pb-2">
                      <div className="min-w-0">
                        <span className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                          <Users size={14} className="text-indigo-600 shrink-0" />
                          <span>Branch Pastor Profile &amp; Contact <span className="font-normal text-slate-500">(optional)</span></span>
                        </span>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Shown publicly on this branch&apos;s page so visitors can connect with local pastoral leadership.
                        </p>
                      </div>
                      {hasAppointedPastor && (
                        <button
                          type="button"
                          onClick={handlePrefillAppointedPastor}
                          className="min-h-[34px] px-2.5 py-1 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-[11px] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <UserPlus size={12} />
                          <span>Pre-fill from appointed pastor</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="block text-xs font-bold text-slate-700 min-w-0">
                        Pastor Name
                        <input
                          type="text"
                          maxLength={120}
                          value={branchPastorName}
                          onChange={e => setBranchPastorName(e.target.value)}
                          placeholder="e.g. Pastor Sarah Johnson"
                          className="mt-1 w-full min-w-0 min-h-[42px] px-3 py-2 border border-slate-200 rounded-xl bg-white text-xs font-medium"
                        />
                      </label>
                      <label className="block text-xs font-bold text-slate-700 min-w-0">
                        Pastor Role / Title
                        <input
                          type="text"
                          maxLength={120}
                          value={branchPastorTitle}
                          onChange={e => setBranchPastorTitle(e.target.value)}
                          placeholder="e.g. Branch Pastor"
                          className="mt-1 w-full min-w-0 min-h-[42px] px-3 py-2 border border-slate-200 rounded-xl bg-white text-xs font-medium"
                        />
                      </label>
                    </div>

                    <label className="block text-xs font-bold text-slate-700 min-w-0">
                      Pastoral Welcome Note / Bio
                      <textarea
                        rows={2}
                        maxLength={2000}
                        value={branchPastorBio}
                        onChange={e => setBranchPastorBio(e.target.value)}
                        placeholder="Short public introduction from the branch pastor to church visitors and families."
                        className="mt-1 w-full min-w-0 px-3 py-2 border border-slate-200 rounded-xl bg-white text-xs font-medium"
                      />
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="block text-xs font-bold text-slate-700 min-w-0">
                        Pastor Contact Phone
                        <div className="relative mt-1">
                          <Phone size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                          <input
                            type="text"
                            maxLength={60}
                            value={branchPastorPhone}
                            onChange={e => setBranchPastorPhone(e.target.value)}
                            placeholder="e.g. +1 (212) 555-0142"
                            className="w-full min-w-0 min-h-[42px] pl-8 pr-3 py-2 border border-slate-200 rounded-xl bg-white text-xs font-medium"
                          />
                        </div>
                      </label>
                      <label className="block text-xs font-bold text-slate-700 min-w-0">
                        Pastor Contact Email
                        <div className="relative mt-1">
                          <Mail size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                          <input
                            type="email"
                            maxLength={160}
                            value={branchPastorEmail}
                            onChange={e => setBranchPastorEmail(e.target.value)}
                            placeholder="e.g. pastor@faithhealingbiblechurch.org"
                            className="w-full min-w-0 min-h-[42px] pl-8 pr-3 py-2 border border-slate-200 rounded-xl bg-white text-xs font-medium"
                          />
                        </div>
                      </label>
                    </div>

                    <div className="space-y-2 pt-1">
                      <label className="block text-xs font-bold text-slate-700">
                        Pastor Portrait Photo
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={branchPastorPhotoUrl}
                          onChange={e => setBranchPastorPhotoUrl(e.target.value)}
                          placeholder="Paste HTTPS portrait URL or upload"
                          className="flex-1 min-w-0 min-h-[42px] px-3 py-2 border border-slate-200 rounded-xl bg-white text-xs font-medium"
                        />
                        <label className="min-h-[42px] px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0">
                          <Upload size={13} />
                          <span>{branchMediaBusy ? 'Processing…' : 'Upload Portrait'}</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif"
                            disabled={branchMediaBusy}
                            onChange={e => {
                              const file = e.target.files?.[0];
                              if (file) void handleUploadPastorPortrait(file);
                              e.currentTarget.value = '';
                            }}
                            className="hidden"
                          />
                        </label>
                        {branchPastorPhotoUrl && (
                          <button
                            type="button"
                            onClick={() => setBranchPastorPhotoUrl('')}
                            className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-700 text-slate-600 font-bold text-xs cursor-pointer shrink-0"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      {branchPastorPhotoUrl && sanitizeBranchImageUrl(branchPastorPhotoUrl) && (
                        <div className="flex items-center gap-3 p-2 rounded-xl border border-slate-200 bg-white">
                          <img
                            src={branchPastorPhotoUrl}
                            alt="Pastor portrait preview"
                            className="w-14 h-16 rounded-lg object-cover object-top border border-slate-200 shrink-0"
                            referrerPolicy="no-referrer"
                          />
                          <span className="text-[11px] font-medium text-slate-600">
                            Portrait ready for the public branch page.
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              <label className="block p-3.5 bg-indigo-50/70 rounded-2xl border border-indigo-200 text-xs font-extrabold text-slate-800">
                GPS Check-In Radius (metres)
                <input type="number" min={50} max={500} step={1} required value={branchGeofenceRadius}
                  onChange={e => setBranchGeofenceRadius(Number(e.target.value))}
                  className="mt-1 w-full min-h-[40px] px-3 py-2 border border-indigo-200 rounded-xl bg-white font-semibold" />
                <span className="mt-1 block text-[11px] font-medium text-slate-600">
                  Database-enforced radius for this branch. Allowed range: 50–500 metres; default: 250 metres.
                </span>
              </label>

              {/* Branch GPS Location Picker (Optional) */}
              {(() => {
                const parsedCoords = getValidCoordinatePair(branchLatInput, branchLngInput);
                const hasPartialOrAnyInput = Boolean(branchLatInput.trim() || branchLngInput.trim());
                const pickerCenter = parsedCoords || { lat: 8.484, lng: -13.229 };

                return (
                  <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 space-y-3 min-w-0">
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200/80 pb-2.5">
                      <div className="min-w-0">
                        <span className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                          <Compass size={14} className="text-indigo-600 shrink-0" />
                          <span>Branch GPS Coordinates <span className="font-normal text-slate-500">(optional)</span></span>
                        </span>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Events hosted at this branch automatically inherit these premise coordinates unless overridden.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={branchGpsLoading}
                          onClick={() => void handleUseBranchDeviceGps()}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 disabled:opacity-60 border border-emerald-200 text-emerald-800 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {branchGpsLoading ? (
                            <RefreshCw size={13} className="animate-spin" />
                          ) : (
                            <Compass size={13} />
                          )}
                          <span>{branchGpsLoading ? 'Locating…' : 'Use Device GPS'}</span>
                        </button>
                        {hasPartialOrAnyInput && (
                          <button
                            type="button"
                            onClick={() => {
                              setBranchLatInput('');
                              setBranchLngInput('');
                              setBranchGpsStatus(null);
                            }}
                            className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 font-semibold text-xs cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>

                    {branchGpsStatus && (
                      <div
                        role="status"
                        className={`px-3 py-2 rounded-xl border text-[11px] font-medium space-y-1.5 ${
                          branchGpsStatus.tone === 'success'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : branchGpsStatus.tone === 'warning'
                            ? 'bg-amber-50 border-amber-200 text-amber-900'
                            : 'bg-rose-50 border-rose-200 text-rose-800'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span>{branchGpsStatus.message}</span>
                          <button
                            type="button"
                            onClick={() => setBranchGpsStatus(null)}
                            aria-label="Dismiss GPS notice"
                            className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                          >
                            <X size={13} />
                          </button>
                        </div>
                        {branchGpsStatus.canFallbackNetwork && (
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                setBranchGpsLoading(true);
                                try {
                                  const loc = await getNetworkApproximateLocation();
                                  setBranchLatInput(String(loc.lat));
                                  setBranchLngInput(String(loc.lng));
                                  setShowBranchMapPicker(true);
                                  setBranchGpsStatus({
                                    tone: 'warning',
                                    message: loc.warning || 'Using approximate network location.',
                                    sourceLabel: 'Network Location'
                                  });
                                } catch (fallbackErr: any) {
                                  setBranchGpsStatus({
                                    tone: 'error',
                                    message: fallbackErr?.message || 'Network location fallback failed.'
                                  });
                                } finally {
                                  setBranchGpsLoading(false);
                                }
                              }}
                              className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 text-rose-900 hover:bg-rose-100 font-bold text-[11px] cursor-pointer"
                            >
                              Use Approx. Network Location
                            </button>
                            {branchGpsStatus.policyBlocked && (
                              <a
                                href={typeof window !== 'undefined' ? window.location.href : '#'}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-800 font-bold text-[11px] inline-flex items-center gap-1"
                              >
                                <span>Open in New Tab</span>
                                <ExternalLink size={11} />
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="block text-xs font-bold text-slate-700 min-w-0">
                        Latitude (° N/S)
                        <input
                          type="text"
                          inputMode="decimal"
                          value={branchLatInput}
                          onChange={e => setBranchLatInput(e.target.value)}
                          placeholder="e.g. 8.484000"
                          className="mt-1 w-full min-w-0 min-h-[42px] px-3 py-2 border border-slate-200 rounded-xl bg-white font-mono text-xs font-semibold tabular-nums"
                        />
                      </label>
                      <label className="block text-xs font-bold text-slate-700 min-w-0">
                        Longitude (° E/W)
                        <input
                          type="text"
                          inputMode="decimal"
                          value={branchLngInput}
                          onChange={e => setBranchLngInput(e.target.value)}
                          placeholder="e.g. -13.229000"
                          className="mt-1 w-full min-w-0 min-h-[42px] px-3 py-2 border border-slate-200 rounded-xl bg-white font-mono text-xs font-semibold tabular-nums"
                        />
                      </label>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex flex-col sm:flex-row gap-2">
                        <div className="relative flex-1 min-w-0">
                          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                          <input
                            type="text"
                            value={branchPlaceQuery}
                            onChange={e => setBranchPlaceQuery(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleBranchPlaceSearch();
                              }
                            }}
                            placeholder="Search branch address or paste lat, lng"
                            className="w-full min-w-0 min-h-[40px] pl-8 pr-3 py-1.5 border border-slate-200 rounded-xl bg-white text-xs font-medium"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={branchPlaceSearching || !branchPlaceQuery.trim()}
                          onClick={() => void handleBranchPlaceSearch()}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                        >
                          {branchPlaceSearching ? <RefreshCw size={12} className="animate-spin" /> : <MapPin size={12} />}
                          <span>{branchPlaceSearching ? 'Searching…' : 'Find Address'}</span>
                        </button>
                      </div>

                      {branchPlaceResults.length > 0 && (
                        <div className="rounded-xl border border-indigo-200 bg-white divide-y divide-indigo-100 max-h-36 overflow-y-auto">
                          {branchPlaceResults.map((hit, idx) => (
                            <button
                              key={`${hit.lat}-${hit.lng}-${idx}`}
                              type="button"
                              onClick={() => {
                                setBranchLatInput(String(hit.lat));
                                setBranchLngInput(String(hit.lng));
                                setBranchPlaceResults([]);
                                setShowBranchMapPicker(true);
                                setBranchGpsStatus({
                                  tone: 'success',
                                  message: `Pinned "${hit.displayName.split(',').slice(0, 2).join(', ')}" on map picker.`,
                                  sourceLabel: 'Address Search'
                                });
                              }}
                              className="w-full px-3 py-2 text-left hover:bg-indigo-50 cursor-pointer flex items-start justify-between gap-2 min-w-0"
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

                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => setShowBranchMapPicker(prev => !prev)}
                        className="text-xs font-bold text-indigo-700 hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <MapIcon size={13} />
                        <span>{showBranchMapPicker ? 'Hide Map Location Picker' : 'Open Map Location Picker'}</span>
                      </button>

                      {showBranchMapPicker && (
                        <LocationMap
                          latitude={pickerCenter.lat}
                          longitude={pickerCenter.lng}
                          title={branchName.trim() || 'Branch Map Location Picker'}
                          subtitle={
                            [branchAddress, branchCity, branchState].map(s => s.trim()).filter(Boolean).join(', ') ||
                            'Click Pick on Map to drop coordinates'
                          }
                          interactive
                          onLocationSelect={(lat, lng) => {
                            setBranchLatInput(String(lat));
                            setBranchLngInput(String(lng));
                            setBranchGpsStatus({
                              tone: 'success',
                              message: `Picked map coordinates ${lat}, ${lng}.`,
                              sourceLabel: 'Map Picker'
                            });
                          }}
                          sourceLabel={
                            branchGpsStatus?.sourceLabel ||
                            (parsedCoords ? 'Branch Premises Pin' : 'Preview Center (Pick to Set)')
                          }
                          height="200px"
                        />
                      )}
                    </div>
                  </div>
                );
              })()}

              {scope.hasChurchBranchAccess && (() => {
                const normalizedTargetDistrict = branchDistrictId.trim() || null;
                const otherHqBranch = branches.find(
                  b =>
                    (b.district_id || null) === normalizedTargetDistrict &&
                    b.is_main_branch &&
                    b.id !== editingBranch?.id
                );
                const isStandaloneScope = normalizedTargetDistrict === null;
                return (
                  <div className="space-y-1.5 pt-1">
                    <label className="flex items-center gap-2.5 text-sm font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={branchIsMain}
                        onChange={e => setBranchIsMain(e.target.checked)}
                        className="w-4 h-4 accent-indigo-600 rounded shrink-0"
                      />
                      <span>
                        {isStandaloneScope
                          ? 'Designate as Church Main Branch (Standalone)'
                          : 'Designate as District HQ Branch'}
                      </span>
                    </label>
                    {branchIsMain && otherHqBranch && (
                      <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                        Selecting this transfers {isStandaloneScope ? 'Church Main Branch' : 'District HQ'} status from{' '}
                        <strong>{otherHqBranch.name}</strong> (only one {isStandaloneScope ? 'Church Main Branch' : 'HQ branch per district'}).
                      </p>
                    )}
                  </div>
                );
              })()}
            </div>

            <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6 border-t border-slate-200 bg-slate-50 grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2 shrink-0">
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowBranchModal(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-bold cursor-pointer flex items-center justify-center"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-extrabold cursor-pointer disabled:opacity-50 flex items-center justify-center"
              >
                {saving ? 'Saving…' : editingBranch ? 'Save Branch' : 'Create Branch'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Branch and District Leadership Appointment Modal */}
      {leadershipTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-0 sm:p-4"
          onClick={() => { if (!saving) setLeadershipTarget(null); }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="assign-branch-leader-title"
            onSubmit={handleCreateLeadershipAppointment}
            onClick={e => e.stopPropagation()}
            className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col"
          >
            <div className="p-4 sm:p-6 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 id="assign-branch-leader-title" className="text-lg font-black text-slate-900">
                  {leadershipTarget.scope_type === 'branch' ? 'Appoint Branch Leader' : 'Appoint District Leader'}
                </h3>
                <p className="text-xs text-slate-500 mt-1 truncate">
                  {leadershipTarget.scope_type === 'branch' ? 'Branch' : 'District'} scope: <strong className="text-slate-800">{leadershipTarget.scope_type === 'branch' ? leadershipTarget.branch.name : leadershipTarget.district.name}</strong>
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setLeadershipTarget(null)}
                className="w-10 h-10 flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl cursor-pointer shrink-0"
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-4 overflow-y-auto">
              {leaderModalError && (
                <div role="alert" className="p-3 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold">
                  {leaderModalError}
                </div>
              )}

              <label className="block text-sm font-bold text-slate-700 min-w-0">
                Member Profile
                <select
                  required
                  value={leaderProfileId}
                  onChange={e => setLeaderProfileId(e.target.value)}
                  className="mt-1 w-full min-w-0 truncate min-h-[44px] px-3 py-2 border border-slate-200 rounded-xl bg-white font-medium"
                >
                  <option value="">Select member</option>
                  {profiles.filter(member =>
                    member.record_status !== 'archived' &&
                    member.membership_status === 'active' &&
                    (leadershipTarget.scope_type === 'branch'
                      ? member.branch_id === leadershipTarget.branch.id
                      : branches.some(branch => branch.id === member.branch_id && branch.district_id === leadershipTarget.district.id))
                  ).map(member => (
                    <option key={member.id} value={member.id}>
                      {member.first_name} {member.last_name} ({member.email || 'No portal account'})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm font-bold text-slate-700 min-w-0">
                Leadership Title
                <input
                  required
                  minLength={2}
                  maxLength={100}
                  value={leaderTitle}
                  onChange={e => setLeaderTitle(e.target.value)}
                  placeholder={leadershipTarget.scope_type === 'branch' ? 'e.g. Pastor, Branch Secretary' : 'e.g. District Overseer'}
                  className="mt-1 w-full min-w-0 min-h-[44px] px-3 py-2 border border-slate-200 rounded-xl bg-white font-medium"
                />
              </label>

              <label className="block text-sm font-bold text-slate-700 min-w-0">
                Responsibilities (optional)
                <textarea
                  rows={3}
                  value={leaderResponsibilities}
                  onChange={e => setLeaderResponsibilities(e.target.value)}
                  className="mt-1 w-full min-w-0 px-3 py-2 border border-slate-200 rounded-xl bg-white font-medium"
                  placeholder="Describe the responsibilities for this appointment."
                />
              </label>

              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-3">
                This records an organizational leadership appointment only. It does not grant application roles or permissions; manage those separately in Roles &amp; Permissions.
              </p>
            </div>

            <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6 border-t border-slate-200 bg-slate-50 grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2 shrink-0">
              <button
                type="button"
                disabled={saving}
                onClick={() => setLeadershipTarget(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-bold cursor-pointer flex items-center justify-center"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !leaderProfileId || !leaderTitle.trim()}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-extrabold cursor-pointer disabled:opacity-50 flex items-center justify-center"
              >
                {saving ? 'Saving…' : 'Save Appointment'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Branch Service Schedules Modal */}
      {scheduleBranch && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-0 sm:p-4"
          onClick={() => { if (!savingSchedule) setScheduleBranch(null); }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="branch-schedule-modal-title"
            onClick={e => e.stopPropagation()}
            className="bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[92dvh] sm:max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="p-4 sm:p-6 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 id="branch-schedule-modal-title" className="text-lg font-extrabold text-slate-900 truncate">
                  Service Times · {scheduleBranch.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Schedules marked public appear on the public Locations page (/locations) alongside this branch.
                </p>
              </div>
              <button
                type="button"
                disabled={savingSchedule}
                onClick={() => setScheduleBranch(null)}
                aria-label="Close service schedule modal"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 cursor-pointer shrink-0"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-5 overflow-y-auto flex-1">
              {scheduleModalError && (
                <div role="alert" className="p-3 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold">
                  {scheduleModalError}
                </div>
              )}

              <div className="space-y-2.5">
                <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Active Schedules ({branchSchedules.length})
                </div>
                {schedulesLoading ? (
                  <p className="text-xs text-slate-500 py-3">Loading service schedules…</p>
                ) : branchSchedules.length === 0 ? (
                  <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-3">
                    No active service times recorded for this branch yet. Add one below.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {branchSchedules.map(item => (
                      <div
                        key={item.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-extrabold text-slate-900">
                            {item.title}{' '}
                            <span className="font-semibold text-slate-500">
                              · {item.is_public ? 'Public on Website' : 'Internal Only'}
                            </span>
                          </div>
                          <div className="text-slate-600 mt-0.5 tabular-nums">
                            {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][item.day_of_week]} ·{' '}
                            {item.start_time.slice(0, 5)}
                            {item.end_time ? `–${item.end_time.slice(0, 5)}` : ''} ({item.timezone})
                          </div>
                          {item.description && <p className="text-slate-500 mt-1">{item.description}</p>}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={savingSchedule}
                            onClick={() => handleEditScheduleRow(item)}
                            className="min-h-[34px] px-3 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 font-bold text-slate-700 cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={savingSchedule}
                            onClick={() => void handleDeactivateSchedule(item.id)}
                            className="min-h-[34px] px-3 py-1 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 font-bold text-rose-600 cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <form onSubmit={handleSaveBranchSchedule} className="pt-4 border-t border-slate-200 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-black text-slate-900">
                    {editingScheduleId ? 'Edit Service Schedule' : 'Add Service Schedule'}
                  </span>
                  {editingScheduleId && (
                    <button
                      type="button"
                      onClick={resetScheduleDraft}
                      className="text-xs font-bold text-indigo-600 hover:underline cursor-pointer"
                    >
                      Cancel edit
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block font-bold text-slate-700">
                    Schedule Title *
                    <input
                      required
                      maxLength={120}
                      value={scheduleTitle}
                      onChange={e => setScheduleTitle(e.target.value)}
                      placeholder="e.g. Sunday Morning Celebration"
                      className="mt-1 w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl bg-white font-medium"
                    />
                  </label>
                  <label className="block font-bold text-slate-700">
                    Service Type
                    <select
                      value={scheduleType}
                      onChange={e => setScheduleType(e.target.value as BranchServiceSchedule['service_type'])}
                      className="mt-1 w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl bg-white font-medium"
                    >
                      <option value="sunday_service">Sunday Service</option>
                      <option value="midweek_service">Midweek Service</option>
                      <option value="bible_study">Bible Study</option>
                      <option value="prayer_meeting">Prayer Meeting</option>
                      <option value="other">Other Gathering</option>
                    </select>
                  </label>
                  <label className="block font-bold text-slate-700">
                    Day of Week
                    <select
                      value={scheduleDay}
                      onChange={e => setScheduleDay(Number(e.target.value))}
                      className="mt-1 w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl bg-white font-medium"
                    >
                      {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((day, idx) => (
                        <option key={day} value={idx}>
                          {day}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block font-bold text-slate-700">
                    Timezone
                    <input
                      required
                      maxLength={80}
                      value={scheduleTimezone}
                      onChange={e => setScheduleTimezone(e.target.value)}
                      placeholder="Africa/Freetown or America/New_York"
                      className="mt-1 w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl bg-white font-medium"
                    />
                  </label>
                  <label className="block font-bold text-slate-700">
                    Start Time *
                    <input
                      required
                      type="time"
                      value={scheduleStart}
                      onChange={e => setScheduleStart(e.target.value)}
                      className="mt-1 w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl bg-white font-medium"
                    />
                  </label>
                  <label className="block font-bold text-slate-700">
                    End Time (optional)
                    <input
                      type="time"
                      value={scheduleEnd}
                      onChange={e => setScheduleEnd(e.target.value)}
                      className="mt-1 w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl bg-white font-medium"
                    />
                  </label>
                  <label className="sm:col-span-2 block font-bold text-slate-700">
                    Brief Description (optional)
                    <input
                      type="text"
                      value={scheduleDescription}
                      onChange={e => setScheduleDescription(e.target.value)}
                      placeholder="e.g. Praise, Scripture exposition, and children's church."
                      className="mt-1 w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl bg-white font-medium"
                    />
                  </label>
                </div>

                <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={scheduleIsPublic}
                    onChange={e => setScheduleIsPublic(e.target.checked)}
                  />
                  <span>Publish this schedule on the public Locations page (/locations)</span>
                </label>

                <div className="pt-2 flex justify-end gap-2">
                  <button
                    type="submit"
                    disabled={savingSchedule || !scheduleTitle.trim()}
                    className="min-h-[40px] px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-extrabold cursor-pointer"
                  >
                    {savingSchedule ? 'Saving…' : editingScheduleId ? 'Update Schedule' : 'Add Service Time'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
