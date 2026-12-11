import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CalendarDays,
  CheckCircle2,
  Church,
  Edit,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Headphones,
  HeartHandshake,
  Home,
  Image as ImageIcon,
  Info,
  Mail,
  MapPin,
  Music,
  Newspaper,
  PlayCircle,
  Plus,
  Radio,
  RefreshCw,
  Save,
  ShieldAlert,
  Trash2,
  Upload,
  Users,
  X
} from 'lucide-react';
import { supabase } from './supabaseClient';
import { supabaseDataClient, supabaseMemberIntegrationEnabled } from './supabaseIntegration';
import { isDirectAudioMediaUrl } from './liveBroadcastService';
import type {
  Profile,
  PublicWebsiteCmsContent,
  PublicWebsiteGivingChannel,
  PublicWebsiteLeader,
  PublicWebsiteMediaItem,
  PublicWebsiteNewsItem,
  PublicWebsitePageKey
} from './types';
import {
  DEFAULT_PAGE_SUBTITLES,
  DEFAULT_PUBLIC_WEBSITE_CMS,
  DEFAULT_SITE_LOGO_URL,
  ensurePublicWebsiteLeadersInDatabase,
  loadPublicWebsiteCmsState,
  optimizeCmsImageFile,
  optimizeCmsLogoFile,
  PRESET_LEADER_PORTRAITS,
  sanitizeCmsMediaUrl,
  savePublicWebsiteCmsContent,
  savePublicWebsiteLeaderProfile,
  deletePublicWebsiteLeaderProfile,
  uploadCmsAudioFile
} from './websiteCmsService';
import {
  DEFAULT_CHURCH_PROFILE,
  getChurchProfile,
  sanitizeChurchLogoUrl
} from './churchProfileService';
import { projectEventToNextUpcomingCycle } from './eventAccountService';

type CmsSectionTab = 'home' | 'leadership' | 'groups_locations' | 'about' | 'media_news' | 'contact_giving';

const SUBPAGE_LABELS: Array<{ key: PublicWebsitePageKey; label: string }> = [
  { key: '/about', label: 'About Us (/about)' },
  { key: '/leadership', label: 'Leadership (/leadership)' },
  { key: '/locations', label: 'Our Locations (/locations)' },
  { key: '/ministries', label: 'Social Groups (/ministries)' },
  { key: '/events', label: 'Events (/events)' },
  { key: '/media', label: 'Sermons & Media (/media)' },
  { key: '/news', label: 'News & Announcements (/news)' },
  { key: '/contact', label: 'Contact Us (/contact)' },
  { key: '/give', label: 'Giving (/give)' }
];

const ACTION_ROUTE_PRESETS = [
  { label: 'Contact Page (/contact)', value: '/contact' },
  { label: 'Locations Page (/locations)', value: '/locations' },
  { label: 'Social Groups (/ministries)', value: '/ministries' },
  { label: 'Events Calendar (/events)', value: '/events' },
  { label: 'Sermons & Media (/media)', value: '/media' },
  { label: 'Giving Page (/give)', value: '/give' },
  { label: 'About Page (/about)', value: '/about' }
];

interface WebsiteCmsAdminTabProps {
  profile: Profile | null;
  isSuperAdmin: boolean;
  onOpenMinistries?: () => void;
  onOpenLocations?: () => void;
  onOpenEvents?: () => void;
  onOpenStreaming?: () => void;
  onOpenInquiries?: () => void;
}

type LeaderDraft = {
  id: string | null;
  full_name: string;
  role_title: string;
  ministry_focus: string;
  bio: string;
  visualMode: 'portrait' | 'crest';
  portrait_url: string;
  crest_kind: 'presbytery' | 'council';
  action_label: string;
  action_to: string;
  sort_order: number;
  is_published: boolean;
};

export const WebsiteCmsAdminTab: React.FC<WebsiteCmsAdminTabProps> = ({
  isSuperAdmin,
  onOpenMinistries,
  onOpenLocations,
  onOpenEvents,
  onOpenStreaming,
  onOpenInquiries
}) => {
  const [activeSubTab, setActiveSubTab] = useState<CmsSectionTab>('home');
  const [cms, setCms] = useState<PublicWebsiteCmsContent>(() =>
    structuredClone(DEFAULT_PUBLIC_WEBSITE_CMS)
  );
  const [leaders, setLeaders] = useState<PublicWebsiteLeader[]>([]);
  const [leadersSource, setLeadersSource] = useState<'database' | 'defaults'>('defaults');
  const [directoryCounts, setDirectoryCounts] = useState({
    socialGroups: 0,
    districts: 0,
    branches: 0,
    publicSchedules: 0,
    upcomingEvents: 0,
    liveBroadcasts: 0,
    scheduledBroadcasts: 0,
    replayBroadcasts: 0
  });
  const [loading, setLoading] = useState(true);
  const [savingCms, setSavingCms] = useState(false);
  const [leaderBusyId, setLeaderBusyId] = useState<string | null>(null);
  const [uploadingImageTarget, setUploadingImageTarget] = useState<string | null>(null);
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);
  const [confirmResetDefaults, setConfirmResetDefaults] = useState(false);

  const [leaderModalOpen, setLeaderModalOpen] = useState(false);
  const [leaderDraft, setLeaderDraft] = useState<LeaderDraft | null>(null);
  const [savingLeader, setSavingLeader] = useState(false);
  const [confirmDeleteLeaderId, setConfirmDeleteLeaderId] = useState<string | null>(null);

  const logoImageInputRef = useRef<HTMLInputElement | null>(null);
  const heroImageInputRef = useRef<HTMLInputElement | null>(null);
  const welcomeImageInputRef = useRef<HTMLInputElement | null>(null);
  const aboutImageInputRef = useRef<HTMLInputElement | null>(null);
  const leaderImageInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (tone: 'success' | 'error', message: string) => {
    setToast({ tone, message });
    window.setTimeout(() => {
      setToast(prev => (prev?.message === message ? null : prev));
    }, 4500);
  };

  const refreshCms = async () => {
    setLoading(true);
    try {
      const readClient: any =
        supabaseMemberIntegrationEnabled && supabaseDataClient ? supabaseDataClient : supabase;
      const [state, ministriesRes, districtsRes, branchesRes, schedulesRes, eventsRes, streamsRes] =
        await Promise.all([
          loadPublicWebsiteCmsState({ includeUnpublished: true }),
          readClient.from('ministries').select('id,type,entity_type,status'),
          readClient.from('districts').select('id,status'),
          readClient.from('church_branches').select('id,status'),
          readClient.from('branch_service_schedules').select('id,is_active,is_public'),
          readClient
            .from('events')
            .select(
              'id,status,start_time,end_time,recurrence,recurrence_config,recurrence_nth,recurrence_weekday,excluded_months,recurrence_pattern'
            ),
          readClient.from('streams').select('id,status,visibility')
        ]);
      setCms(state.content);
      setLeaders(state.leaders);
      setLeadersSource(state.leadersSource);
      const activeSocial = ((ministriesRes.data || []) as any[]).filter(
        m => (!m.status || m.status === 'active') && (m.type === 'social_fellowship' || m.entity_type === 'fellowship')
      ).length;
      const activeDistricts = ((districtsRes.data || []) as any[]).filter(d => !d.status || d.status === 'active').length;
      const activeBranches = ((branchesRes.data || []) as any[]).filter(b => !b.status || b.status === 'active').length;
      const publicSchedules = ((schedulesRes.data || []) as any[]).filter(s => s.is_active && s.is_public).length;
      const nowMs = Date.now();
      const upcomingEvents = ((eventsRes.data || []) as any[]).filter(evt =>
        Boolean(projectEventToNextUpcomingCycle(evt, nowMs))
      ).length;
      const publicStreams = ((streamsRes.data || []) as any[]).filter(s => s.visibility === 'public');
      const liveBroadcasts = publicStreams.filter(s => s.status === 'live').length;
      const scheduledBroadcasts = publicStreams.filter(s => s.status === 'scheduled').length;
      const replayBroadcasts = publicStreams.filter(
        s => s.status === 'ended' || s.status === 'archived'
      ).length;
      setDirectoryCounts({
        socialGroups: activeSocial,
        districts: activeDistricts,
        branches: activeBranches,
        publicSchedules,
        upcomingEvents,
        liveBroadcasts,
        scheduledBroadcasts,
        replayBroadcasts
      });
    } catch (err: any) {
      showToast('error', err?.message || 'Unable to load website CMS content.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isSuperAdmin) {
      void refreshCms();
    } else {
      setLoading(false);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    if (!leaderModalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !savingLeader) {
        setLeaderModalOpen(false);
        setLeaderDraft(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [leaderModalOpen, savingLeader]);

  if (!isSuperAdmin) {
    return (
      <div className="bg-white rounded-2xl border border-rose-200 p-8 sm:p-10 text-center max-w-2xl mx-auto my-6 space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
          <ShieldAlert size={28} />
        </div>
        <div className="space-y-2">
          <h2 className="text-xl font-black text-slate-900 tracking-tight">Super Admin Access Only</h2>
          <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
            The public website CMS controls central church messaging, imagery, and leadership pages across the public portal, so only church-wide Super Admins can edit these settings.
          </p>
        </div>
      </div>
    );
  }

  const handleSaveAllCms = async () => {
    setSavingCms(true);
    try {
      const saved = await savePublicWebsiteCmsContent(cms);
      setCms(saved);
      showToast('success', 'Public website content saved and published.');
    } catch (err: any) {
      showToast('error', err?.message || 'Unable to save public website content.');
    } finally {
      setSavingCms(false);
    }
  };

  const handleResetPageCopyDefaults = async () => {
    setConfirmResetDefaults(false);
    const freshDefaults = structuredClone(DEFAULT_PUBLIC_WEBSITE_CMS);
    setCms(freshDefaults);
    setSavingCms(true);
    try {
      const saved = await savePublicWebsiteCmsContent(freshDefaults);
      setCms(saved);
      showToast('success', 'Page copy restored to default Faith Healing Bible Church wording.');
    } catch (err: any) {
      showToast('error', err?.message || 'Unable to restore default website copy.');
    } finally {
      setSavingCms(false);
    }
  };

  const handleSiteLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setUploadingImageTarget('site-logo');
    try {
      const { dataUrl } = await optimizeCmsLogoFile(file);
      setCms(prev => ({
        ...prev,
        siteBranding: { ...prev.siteBranding, logoUrl: dataUrl }
      }));
      showToast('success', 'Church website logo uploaded. Click Save Website Content to publish.');
    } catch (err: any) {
      showToast('error', err?.message || 'Unable to process church logo file.');
    } finally {
      input.value = '';
      setUploadingImageTarget(null);
    }
  };

  const handleUseChurchSettingsLogo = () => {
    const profile = getChurchProfile();
    const cleaned = sanitizeChurchLogoUrl(profile.logo_url || '');
    if (!cleaned || cleaned === DEFAULT_CHURCH_PROFILE.logo_url) {
      showToast('error', 'No custom church logo is saved in Church Settings yet. Upload one here or in Church Settings.');
      return;
    }
    setCms(prev => ({
      ...prev,
      siteBranding: { ...prev.siteBranding, logoUrl: cleaned }
    }));
    showToast('success', 'Loaded church logo from Church Settings. Click Save Website Content to publish.');
  };

  const handleHeroOrWelcomeUpload = async (
    target: 'hero' | 'welcome' | 'about',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setUploadingImageTarget(target);
    try {
      const { dataUrl } = await optimizeCmsImageFile(file, target === 'hero' ? 1400 : 1100);
      setCms(prev =>
        target === 'hero'
          ? { ...prev, homeHero: { ...prev.homeHero, backgroundImageUrl: dataUrl } }
          : target === 'about'
            ? { ...prev, about: { ...prev.about, imageUrl: dataUrl } }
            : { ...prev, homeWelcome: { ...prev.homeWelcome, imageUrl: dataUrl } }
      );
      showToast(
        'success',
        `${
          target === 'hero'
            ? 'Hero background'
            : target === 'about'
              ? 'About Us section'
              : 'Welcome section'
        } image ready. Click Save Changes to publish.`
      );
    } catch (err: any) {
      showToast('error', err?.message || 'Unable to process image upload.');
    } finally {
      input.value = '';
      setUploadingImageTarget(null);
    }
  };

  const handleMediaThumbnailUpload = async (
    itemId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setUploadingImageTarget(`media-${itemId}`);
    try {
      const { dataUrl } = await optimizeCmsImageFile(file, 720);
      setCms(prev => ({
        ...prev,
        mediaItems: prev.mediaItems.map(item =>
          item.id === itemId ? { ...item, thumbnail_url: dataUrl } : item
        )
      }));
      showToast('success', 'Sermon thumbnail updated. Click Save Changes to publish.');
    } catch (err: any) {
      showToast('error', err?.message || 'Unable to process thumbnail upload.');
    } finally {
      input.value = '';
      setUploadingImageTarget(null);
    }
  };

  const handleAudioFileUpload = async (
    itemId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setUploadingImageTarget(`audio-${itemId}`);
    try {
      const uploaded = await uploadCmsAudioFile(file);
      const baseTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
      setCms(prev => ({
        ...prev,
        mediaSection: { ...prev.mediaSection, showAudioResources: true },
        mediaItems: prev.mediaItems.map(item =>
          item.id === itemId
            ? {
                ...item,
                title: item.title.trim() ? item.title : baseTitle,
                media_type: 'audio',
                media_url: uploaded.url,
                duration: uploaded.duration || item.duration || '',
                file_size_bytes: uploaded.fileSizeBytes
              }
            : item
        )
      }));
      showToast(
        'success',
        uploaded.storageMode === 'supabase'
          ? 'Audio file uploaded to church storage. Click Save Website Content to publish to /media.'
          : 'Audio message ready. Click Save Website Content to publish to /media.'
      );
    } catch (err: any) {
      showToast('error', err?.message || 'Unable to upload audio file.');
    } finally {
      input.value = '';
      setUploadingImageTarget(null);
    }
  };

  const handleLeaderPortraitUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file || !leaderDraft) return;
    setUploadingImageTarget('leader-portrait');
    try {
      const { dataUrl } = await optimizeCmsImageFile(file, 760);
      setLeaderDraft(prev =>
        prev
          ? { ...prev, visualMode: 'portrait', portrait_url: dataUrl }
          : null
      );
      showToast('success', 'Leader portrait processed cleanly.');
    } catch (err: any) {
      showToast('error', err?.message || 'Unable to process portrait image.');
    } finally {
      input.value = '';
      setUploadingImageTarget(null);
    }
  };

  const materializeLeadersIfNeeded = async (): Promise<{
    dbLeaders: PublicWebsiteLeader[];
    idMap: Record<string, string>;
  }> => {
    if (leadersSource === 'database') {
      return { dbLeaders: leaders, idMap: {} };
    }
    const { leaders: seeded, idMap } = await ensurePublicWebsiteLeadersInDatabase(leaders);
    setLeaders(seeded);
    setLeadersSource('database');
    return { dbLeaders: seeded, idMap };
  };

  const openNewLeaderModal = () => {
    const maxOrder = leaders.reduce((max, item) => Math.max(max, Number(item.sort_order || 0)), 0);
    setLeaderDraft({
      id: null,
      full_name: '',
      role_title: '',
      ministry_focus: '',
      bio: '',
      visualMode: 'portrait',
      portrait_url: PRESET_LEADER_PORTRAITS[0]?.url || '',
      crest_kind: 'presbytery',
      action_label: 'Connect with Ministry',
      action_to: '/contact',
      sort_order: maxOrder + 1,
      is_published: true
    });
    setLeaderModalOpen(true);
  };

  const openEditLeaderModal = (leader: PublicWebsiteLeader) => {
    setLeaderDraft({
      id: leader.id,
      full_name: leader.full_name,
      role_title: leader.role_title,
      ministry_focus: leader.ministry_focus || '',
      bio: leader.bio || '',
      visualMode: leader.portrait_url ? 'portrait' : leader.crest_kind ? 'crest' : 'portrait',
      portrait_url: leader.portrait_url || '',
      crest_kind: leader.crest_kind || 'presbytery',
      action_label: leader.action_label || 'Connect with Ministry',
      action_to: leader.action_to || '/contact',
      sort_order: Number(leader.sort_order || 0),
      is_published: leader.is_published !== false
    });
    setLeaderModalOpen(true);
  };

  const handleSaveLeaderModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaderDraft) return;
    if (!leaderDraft.full_name.trim() || !leaderDraft.role_title.trim()) {
      showToast('error', 'Leader full name and role title are required.');
      return;
    }

    setSavingLeader(true);
    try {
      let targetId = leaderDraft.id;
      if (leadersSource === 'defaults') {
        const { idMap } = await materializeLeadersIfNeeded();
        if (targetId && idMap[targetId]) {
          targetId = idMap[targetId];
        }
      }

      await savePublicWebsiteLeaderProfile({
        id: targetId,
        full_name: leaderDraft.full_name.trim(),
        role_title: leaderDraft.role_title.trim(),
        ministry_focus: leaderDraft.ministry_focus.trim(),
        bio: leaderDraft.bio.trim(),
        portrait_url: leaderDraft.visualMode === 'portrait' ? leaderDraft.portrait_url.trim() || null : null,
        crest_kind: leaderDraft.visualMode === 'crest' ? leaderDraft.crest_kind : null,
        action_label: leaderDraft.action_label.trim() || 'Connect with Ministry',
        action_to: leaderDraft.action_to.trim() || '/contact',
        sort_order: leaderDraft.sort_order,
        is_published: leaderDraft.is_published
      });

      await refreshCms();
      setLeaderModalOpen(false);
      setLeaderDraft(null);
      showToast('success', targetId ? 'Leadership profile updated.' : 'New leadership profile added.');
    } catch (err: any) {
      showToast('error', err?.message || 'Unable to save leadership profile.');
    } finally {
      setSavingLeader(false);
    }
  };

  const handleToggleLeaderPublished = async (leader: PublicWebsiteLeader) => {
    setLeaderBusyId(leader.id);
    try {
      let target = leader;
      if (leadersSource === 'defaults') {
        const { dbLeaders, idMap } = await materializeLeadersIfNeeded();
        const mappedId = idMap[leader.id];
        const found = dbLeaders.find(l => l.id === mappedId);
        if (found) target = found;
      }
      await savePublicWebsiteLeaderProfile({
        ...target,
        is_published: target.is_published === false
      });
      await refreshCms();
      showToast(
        'success',
        target.is_published === false
          ? `${target.full_name} is now visible on /leadership.`
          : `${target.full_name} hidden from the public /leadership page.`
      );
    } catch (err: any) {
      showToast('error', err?.message || 'Unable to update visibility status.');
    } finally {
      setLeaderBusyId(null);
    }
  };

  const handleMoveLeader = async (index: number, direction: -1 | 1) => {
    const swapIndex = index + direction;
    if (swapIndex < 0 || swapIndex >= leaders.length) return;
    const current = leaders[index];
    const neighbor = leaders[swapIndex];
    setLeaderBusyId(current.id);
    try {
      let currentRow = current;
      let neighborRow = neighbor;
      if (leadersSource === 'defaults') {
        const { dbLeaders, idMap } = await materializeLeadersIfNeeded();
        currentRow = dbLeaders.find(l => l.id === idMap[current.id]) || current;
        neighborRow = dbLeaders.find(l => l.id === idMap[neighbor.id]) || neighbor;
      }
      const orderA = Number.isFinite(Number(currentRow.sort_order)) ? Number(currentRow.sort_order) : index + 1;
      const orderB = Number.isFinite(Number(neighborRow.sort_order)) ? Number(neighborRow.sort_order) : swapIndex + 1;
      const nextOrderForA = orderA === orderB ? swapIndex + 1 : orderB;
      const nextOrderForB = orderA === orderB ? index + 1 : orderA;

      await savePublicWebsiteLeaderProfile({ ...currentRow, sort_order: nextOrderForA });
      await savePublicWebsiteLeaderProfile({ ...neighborRow, sort_order: nextOrderForB });
      await refreshCms();
      showToast('success', 'Leadership display order updated.');
    } catch (err: any) {
      showToast('error', err?.message || 'Unable to reorder leadership profiles.');
    } finally {
      setLeaderBusyId(null);
    }
  };

  const handleDeleteLeader = async (leader: PublicWebsiteLeader) => {
    setLeaderBusyId(leader.id);
    setConfirmDeleteLeaderId(null);
    try {
      let targetId = leader.id;
      if (leadersSource === 'defaults') {
        const { idMap } = await materializeLeadersIfNeeded();
        targetId = idMap[leader.id] || leader.id;
      }
      await deletePublicWebsiteLeaderProfile(targetId);
      await refreshCms();
      showToast('success', `${leader.full_name} removed from the leadership directory.`);
    } catch (err: any) {
      showToast('error', err?.message || 'Unable to remove leadership profile.');
    } finally {
      setLeaderBusyId(null);
    }
  };

  const addMediaItem = () => {
    const nextItem: PublicWebsiteMediaItem = {
      id: `media-${Date.now()}`,
      title: '',
      speaker: '',
      series: '',
      published_date: new Date().toISOString().slice(0, 10),
      media_type: 'video',
      media_url: '',
      thumbnail_url: '',
      summary: '',
      is_published: true
    };
    setCms(prev => ({ ...prev, mediaItems: [nextItem, ...prev.mediaItems] }));
  };

  const addAudioMessageItem = () => {
    const nextItem: PublicWebsiteMediaItem = {
      id: `audio-${Date.now()}`,
      title: '',
      speaker: '',
      series: '',
      published_date: new Date().toISOString().slice(0, 10),
      media_type: 'audio',
      media_url: '',
      thumbnail_url: '',
      summary: '',
      duration: '',
      is_published: true
    };
    setCms(prev => ({
      ...prev,
      mediaSection: { ...prev.mediaSection, showAudioResources: true },
      mediaItems: [nextItem, ...prev.mediaItems]
    }));
  };

  const addNewsItem = () => {
    const nextItem: PublicWebsiteNewsItem = {
      id: `news-${Date.now()}`,
      title: '',
      category: 'Church Announcement',
      published_date: new Date().toISOString().slice(0, 10),
      summary: '',
      body: '',
      is_published: true
    };
    setCms(prev => ({ ...prev, newsItems: [nextItem, ...prev.newsItems] }));
  };

  const addGivingChannel = () => {
    const nextChannel: PublicWebsiteGivingChannel = {
      id: `give-${Date.now()}`,
      title: '',
      account_label: '',
      details: '',
      instructions: '',
      is_published: true
    };
    setCms(prev => ({
      ...prev,
      giving: { ...prev.giving, channels: [...prev.giving.channels, nextChannel] }
    }));
  };

  const publishedLeaderCount = leaders.filter(l => l.is_published !== false).length;
  const publishedMediaCount = cms.mediaItems.filter(m => m.is_published !== false && m.title.trim()).length;
  const publishedNewsCount = cms.newsItems.filter(n => n.is_published !== false && n.title.trim()).length;

  return (
    <div className="space-y-5">
      {/* Header & Publish Action Strip */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-indigo-700">
            <Globe size={15} />
            <span>Super Admin Public Website CMS</span>
          </div>
          <h2 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
            Manage Public Webpage Content &amp; Leadership
          </h2>
          <p className="text-xs text-slate-500">
            Changes published here appear immediately across the public Faith Healing Bible Church website.{' '}
            <span className="font-semibold text-slate-700 tabular-nums">
              {publishedLeaderCount} published leaders · {publishedMediaCount} media · {publishedNewsCount} news items
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            to="/"
            className="min-h-[40px] px-3.5 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <ExternalLink size={14} />
            <span>View Public Home</span>
          </Link>
          <Link
            to="/leadership"
            className="min-h-[40px] px-3.5 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <Users size={14} />
            <span>View /leadership</span>
          </Link>
          <button
            type="button"
            onClick={() => void refreshCms()}
            disabled={loading}
            className="min-h-[40px] px-3 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Reload</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSaveAllCms()}
            disabled={savingCms || loading}
            className="min-h-[40px] px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-xl text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Save size={14} />
            <span>{savingCms ? 'Publishing...' : 'Save Website Content'}</span>
          </button>
        </div>
      </div>

      {toast && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-xs font-bold flex items-center justify-between gap-3 ${
            toast.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.tone === 'success' ? <CheckCircle2 size={16} /> : <ShieldAlert size={16} />}
            <span>{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-current/70 hover:text-current cursor-pointer"
            aria-label="Dismiss message"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Sub-section Navigation */}
      <div className="bg-white rounded-2xl border border-slate-200 p-1.5 flex flex-wrap gap-1">
        {(
          [
            { id: 'home', label: 'Home & Footer', icon: Home },
            { id: 'leadership', label: `Leadership (${leaders.length})`, icon: Users },
            { id: 'groups_locations', label: 'Directories & Events', icon: MapPin },
            { id: 'about', label: 'About Us', icon: Info },
            { id: 'media_news', label: `Media & News (${cms.mediaItems.length + cms.newsItems.length})`, icon: Newspaper },
            { id: 'contact_giving', label: 'Contact, Giving & Sub-pages', icon: Mail }
          ] as Array<{ id: CmsSectionTab; label: string; icon: any }>
        ).map(tab => {
          const Icon = tab.icon;
          const isActive = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id)}
              className={`min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                isActive
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Icon size={14} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-xs font-semibold text-slate-500">
          Loading website CMS workspace…
        </div>
      ) : (
        <>
          {/* TAB 1: HOME & FOOTER */}
          {activeSubTab === 'home' && (
            <div className="space-y-5">
              {/* Website Logo & Header Branding */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-base font-black text-slate-900">Church Website Logo &amp; Header Branding</h3>
                    <p className="text-xs text-slate-500">
                      Upload the official church logo shown in the public navigation bar and footer, or sync directly from Church Settings.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleUseChurchSettingsLogo}
                      className="min-h-[36px] px-3 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                    >
                      Use Church Settings Logo
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setCms(prev => ({
                          ...prev,
                          siteBranding: { ...prev.siteBranding, logoUrl: DEFAULT_SITE_LOGO_URL }
                        }))
                      }
                      className="min-h-[36px] px-3 py-1.5 text-slate-500 hover:text-slate-900 text-xs font-bold cursor-pointer"
                    >
                      Default Emblem
                    </button>
                  </div>
                </div>

                <div className="flex flex-col md:flex-row gap-5 items-start">
                  {/* Light Header + Dark Footer Previews */}
                  <div className="flex sm:flex-col gap-3 shrink-0 w-full md:w-56">
                    <div className="flex-1 p-3 rounded-xl bg-white border border-slate-200 flex items-center gap-2.5">
                      <img
                        src={cms.siteBranding.logoUrl || DEFAULT_SITE_LOGO_URL}
                        alt="Website header logo preview"
                        className="w-10 h-10 object-contain rounded-md shrink-0 bg-slate-50"
                        referrerPolicy="no-referrer"
                      />
                      <div className="min-w-0 leading-tight">
                        <strong className="block text-[11px] font-black tracking-wider text-slate-900 truncate">
                          {cms.siteBranding.brandTitle}
                        </strong>
                        <small className="block text-[9px] font-extrabold tracking-[0.18em] text-slate-500 truncate">
                          {cms.siteBranding.brandSubtitle}
                        </small>
                      </div>
                    </div>
                    <div className="flex-1 p-3 rounded-xl bg-[#091d38] border border-slate-800 flex items-center gap-2.5">
                      <img
                        src={cms.siteBranding.logoUrl || DEFAULT_SITE_LOGO_URL}
                        alt="Website footer logo preview"
                        className="w-10 h-10 object-contain rounded-md shrink-0"
                        referrerPolicy="no-referrer"
                      />
                      <div className="min-w-0 leading-tight">
                        <strong className="block text-[11px] font-black tracking-wider text-white truncate">
                          {cms.siteBranding.brandTitle}
                        </strong>
                        <small className="block text-[9px] font-extrabold tracking-[0.18em] text-slate-300 truncate">
                          {cms.siteBranding.brandSubtitle}
                        </small>
                      </div>
                    </div>
                  </div>

                  <div className="flex-1 w-full space-y-3 text-xs">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1.5">Logo Image URL or Upload File</label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={cms.siteBranding.logoUrl}
                          onChange={e =>
                            setCms(prev => ({
                              ...prev,
                              siteBranding: { ...prev.siteBranding, logoUrl: e.target.value }
                            }))
                          }
                          placeholder="/faith-healing-bible-church-logo.svg or https://..."
                          className="flex-1 min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-800"
                        />
                        <input
                          ref={logoImageInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                          onChange={e => void handleSiteLogoUpload(e)}
                          className="sr-only"
                        />
                        <button
                          type="button"
                          disabled={uploadingImageTarget === 'site-logo'}
                          onClick={() => logoImageInputRef.current?.click()}
                          className="min-h-[40px] px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-xl font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <Upload size={14} />
                          <span>{uploadingImageTarget === 'site-logo' ? 'Processing...' : 'Upload Logo File'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">Header Brand Line 1</label>
                        <input
                          type="text"
                          value={cms.siteBranding.brandTitle}
                          onChange={e =>
                            setCms(prev => ({
                              ...prev,
                              siteBranding: { ...prev.siteBranding, brandTitle: e.target.value }
                            }))
                          }
                          className="w-full min-h-[38px] px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">Header Brand Line 2</label>
                        <input
                          type="text"
                          value={cms.siteBranding.brandSubtitle}
                          onChange={e =>
                            setCms(prev => ({
                              ...prev,
                              siteBranding: { ...prev.siteBranding, brandSubtitle: e.target.value }
                            }))
                          }
                          className="w-full min-h-[38px] px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                        />
                      </div>
                    </div>

                    <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={cms.siteBranding.syncWithChurchSettings}
                        onChange={e =>
                          setCms(prev => ({
                            ...prev,
                            siteBranding: { ...prev.siteBranding, syncWithChurchSettings: e.target.checked }
                          }))
                        }
                      />
                      <span>Automatically sync logo changes between Church Settings and the Public Website CMS</span>
                    </label>
                  </div>
                </div>
              </div>

              {/* Hero Banner */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-base font-black text-slate-900">Homepage Hero Banner</h3>
                    <p className="text-xs text-slate-500">
                      Headline, welcome statement, primary call-to-action buttons, and hero backdrop photograph.
                    </p>
                  </div>
                  {!confirmResetDefaults ? (
                    <button
                      type="button"
                      onClick={() => setConfirmResetDefaults(true)}
                      className="text-xs font-bold text-slate-500 hover:text-rose-600 cursor-pointer self-start sm:self-auto"
                    >
                      Restore Default Page Copy
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 bg-rose-50 border border-rose-200 rounded-xl px-3 py-1.5 text-xs">
                      <span className="font-bold text-rose-900">Reset text sections to defaults?</span>
                      <button
                        type="button"
                        onClick={() => void handleResetPageCopyDefaults()}
                        className="px-2.5 py-1 bg-rose-600 text-white rounded-lg font-bold cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmResetDefaults(false)}
                        className="px-2 py-1 text-slate-600 font-bold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Hero Eyebrow</label>
                    <input
                      type="text"
                      value={cms.homeHero.eyebrow}
                      onChange={e =>
                        setCms(prev => ({ ...prev, homeHero: { ...prev.homeHero, eyebrow: e.target.value } }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Headline Line 1</label>
                    <input
                      type="text"
                      value={cms.homeHero.titleLine1}
                      onChange={e =>
                        setCms(prev => ({ ...prev, homeHero: { ...prev.homeHero, titleLine1: e.target.value } }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Highlighted Italic Line</label>
                    <input
                      type="text"
                      value={cms.homeHero.titleHighlight}
                      onChange={e =>
                        setCms(prev => ({ ...prev, homeHero: { ...prev.homeHero, titleHighlight: e.target.value } }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Headline Line 3</label>
                    <input
                      type="text"
                      value={cms.homeHero.titleLine2}
                      onChange={e =>
                        setCms(prev => ({ ...prev, homeHero: { ...prev.homeHero, titleLine2: e.target.value } }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Primary Button Label</label>
                    <input
                      type="text"
                      value={cms.homeHero.primaryCtaLabel}
                      onChange={e =>
                        setCms(prev => ({ ...prev, homeHero: { ...prev.homeHero, primaryCtaLabel: e.target.value } }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Secondary Button Label</label>
                    <input
                      type="text"
                      value={cms.homeHero.secondaryCtaLabel}
                      onChange={e =>
                        setCms(prev => ({ ...prev, homeHero: { ...prev.homeHero, secondaryCtaLabel: e.target.value } }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className="font-bold text-slate-700 block mb-1.5">Hero Description</label>
                    <textarea
                      rows={2}
                      value={cms.homeHero.description}
                      onChange={e =>
                        setCms(prev => ({ ...prev, homeHero: { ...prev.homeHero, description: e.target.value } }))
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Bottom Motto Line</label>
                    <input
                      type="text"
                      value={cms.homeHero.bottomNote}
                      onChange={e =>
                        setCms(prev => ({ ...prev, homeHero: { ...prev.homeHero, bottomNote: e.target.value } }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Corner Badge Top Text</label>
                    <input
                      type="text"
                      value={cms.homeHero.badgeTop}
                      onChange={e =>
                        setCms(prev => ({ ...prev, homeHero: { ...prev.homeHero, badgeTop: e.target.value } }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Corner Badge Strong Text</label>
                    <input
                      type="text"
                      value={cms.homeHero.badgeBottom}
                      onChange={e =>
                        setCms(prev => ({ ...prev, homeHero: { ...prev.homeHero, badgeBottom: e.target.value } }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                    />
                  </div>
                </div>

                {/* Hero Image Upload & URL */}
                <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row gap-4 items-start">
                  <div className="w-full sm:w-48 h-28 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center text-slate-400">
                    {cms.homeHero.backgroundImageUrl ? (
                      <img
                        src={cms.homeHero.backgroundImageUrl}
                        alt="Hero backdrop preview"
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <ImageIcon size={24} />
                    )}
                  </div>
                  <div className="flex-1 w-full space-y-2.5 text-xs">
                    <label className="font-bold text-slate-700 block">Hero Background Image URL or Upload</label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={cms.homeHero.backgroundImageUrl}
                        onChange={e =>
                          setCms(prev => ({
                            ...prev,
                            homeHero: { ...prev.homeHero, backgroundImageUrl: e.target.value }
                          }))
                        }
                        placeholder="https://..."
                        className="flex-1 min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-800"
                      />
                      <input
                        ref={heroImageInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={e => void handleHeroOrWelcomeUpload('hero', e)}
                        className="sr-only"
                      />
                      <button
                        type="button"
                        disabled={uploadingImageTarget === 'hero'}
                        onClick={() => heroImageInputRef.current?.click()}
                        className="min-h-[40px] px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <Upload size={14} />
                        <span>{uploadingImageTarget === 'hero' ? 'Processing...' : 'Upload Photo'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Welcome Section */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-5">
                <div className="border-b border-slate-100 pb-3">
                  <h3 className="text-base font-black text-slate-900">Homepage Welcome Section</h3>
                  <p className="text-xs text-slate-500">
                    Congregation welcome message and sanctuary feature image shown immediately below the hero.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Eyebrow</label>
                    <input
                      type="text"
                      value={cms.homeWelcome.eyebrow}
                      onChange={e =>
                        setCms(prev => ({ ...prev, homeWelcome: { ...prev.homeWelcome, eyebrow: e.target.value } }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Heading Line 1</label>
                    <input
                      type="text"
                      value={cms.homeWelcome.headingLine1}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          homeWelcome: { ...prev.homeWelcome, headingLine1: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Heading Line 2</label>
                    <input
                      type="text"
                      value={cms.homeWelcome.headingLine2}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          homeWelcome: { ...prev.homeWelcome, headingLine2: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Highlighted Word</label>
                    <input
                      type="text"
                      value={cms.homeWelcome.headingHighlight}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          homeWelcome: { ...prev.homeWelcome, headingHighlight: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-4">
                    <label className="font-bold text-slate-700 block mb-1.5">
                      Welcome Paragraphs (separate paragraphs with a blank line)
                    </label>
                    <textarea
                      rows={4}
                      value={cms.homeWelcome.paragraphs.join('\n\n')}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          homeWelcome: {
                            ...prev.homeWelcome,
                            paragraphs: e.target.value.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean)
                          }
                        }))
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Photo Caption Badge</label>
                    <input
                      type="text"
                      value={cms.homeWelcome.imageCaption}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          homeWelcome: { ...prev.homeWelcome, imageCaption: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Section Link Label</label>
                    <input
                      type="text"
                      value={cms.homeWelcome.ctaLabel}
                      onChange={e =>
                        setCms(prev => ({ ...prev, homeWelcome: { ...prev.homeWelcome, ctaLabel: e.target.value } }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div className="sm:col-span-2 flex flex-col sm:flex-row gap-3 items-start sm:items-end">
                    <div className="flex-1 w-full">
                      <label className="font-bold text-slate-700 block mb-1.5">Welcome Photo URL or Upload</label>
                      <input
                        type="text"
                        value={cms.homeWelcome.imageUrl}
                        onChange={e =>
                          setCms(prev => ({ ...prev, homeWelcome: { ...prev.homeWelcome, imageUrl: e.target.value } }))
                        }
                        className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                      />
                    </div>
                    <input
                      ref={welcomeImageInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      onChange={e => void handleHeroOrWelcomeUpload('welcome', e)}
                      className="sr-only"
                    />
                    <button
                      type="button"
                      disabled={uploadingImageTarget === 'welcome'}
                      onClick={() => welcomeImageInputRef.current?.click()}
                      className="min-h-[40px] px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <Upload size={14} />
                      <span>{uploadingImageTarget === 'welcome' ? 'Processing...' : 'Upload'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Worship Banner, CTA & Footer */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 text-xs">
                  <div className="border-b border-slate-100 pb-3">
                    <h3 className="text-base font-black text-slate-900">Worship &amp; Visit Callout Banner</h3>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Eyebrow</label>
                      <input
                        type="text"
                        value={cms.homeWorship.eyebrow}
                        onChange={e =>
                          setCms(prev => ({ ...prev, homeWorship: { ...prev.homeWorship, eyebrow: e.target.value } }))
                        }
                        className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Button Label</label>
                      <input
                        type="text"
                        value={cms.homeWorship.ctaLabel}
                        onChange={e =>
                          setCms(prev => ({ ...prev, homeWorship: { ...prev.homeWorship, ctaLabel: e.target.value } }))
                        }
                        className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Heading Line 1</label>
                      <input
                        type="text"
                        value={cms.homeWorship.headingLine1}
                        onChange={e =>
                          setCms(prev => ({
                            ...prev,
                            homeWorship: { ...prev.homeWorship, headingLine1: e.target.value }
                          }))
                        }
                        className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Heading Line 2 + Highlight</label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={cms.homeWorship.headingLine2}
                          onChange={e =>
                            setCms(prev => ({
                              ...prev,
                              homeWorship: { ...prev.homeWorship, headingLine2: e.target.value }
                            }))
                          }
                          className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                        />
                        <input
                          type="text"
                          value={cms.homeWorship.headingHighlight}
                          onChange={e =>
                            setCms(prev => ({
                              ...prev,
                              homeWorship: { ...prev.homeWorship, headingHighlight: e.target.value }
                            }))
                          }
                          className="w-28 min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                        />
                      </div>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="font-bold text-slate-700 block mb-1">Description</label>
                      <textarea
                        rows={2}
                        value={cms.homeWorship.description}
                        onChange={e =>
                          setCms(prev => ({
                            ...prev,
                            homeWorship: { ...prev.homeWorship, description: e.target.value }
                          }))
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Side Card Title</label>
                      <input
                        type="text"
                        value={cms.homeWorship.cardTitle}
                        onChange={e =>
                          setCms(prev => ({ ...prev, homeWorship: { ...prev.homeWorship, cardTitle: e.target.value } }))
                        }
                        className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Side Card Link Text</label>
                      <input
                        type="text"
                        value={cms.homeWorship.cardLinkLabel}
                        onChange={e =>
                          setCms(prev => ({
                            ...prev,
                            homeWorship: { ...prev.homeWorship, cardLinkLabel: e.target.value }
                          }))
                        }
                        className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="font-bold text-slate-700 block mb-1">Side Card Description</label>
                      <input
                        type="text"
                        value={cms.homeWorship.cardDescription}
                        onChange={e =>
                          setCms(prev => ({
                            ...prev,
                            homeWorship: { ...prev.homeWorship, cardDescription: e.target.value }
                          }))
                        }
                        className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 text-xs">
                  <div className="border-b border-slate-100 pb-3">
                    <h3 className="text-base font-black text-slate-900">Bottom CTA &amp; Global Footer</h3>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">CTA Eyebrow</label>
                      <input
                        type="text"
                        value={cms.homeCta.eyebrow}
                        onChange={e =>
                          setCms(prev => ({ ...prev, homeCta: { ...prev.homeCta, eyebrow: e.target.value } }))
                        }
                        className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">CTA Primary Button</label>
                      <input
                        type="text"
                        value={cms.homeCta.primaryButtonLabel}
                        onChange={e =>
                          setCms(prev => ({
                            ...prev,
                            homeCta: { ...prev.homeCta, primaryButtonLabel: e.target.value }
                          }))
                        }
                        className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">CTA Headline Line 1</label>
                      <input
                        type="text"
                        value={cms.homeCta.headingLine1}
                        onChange={e =>
                          setCms(prev => ({ ...prev, homeCta: { ...prev.homeCta, headingLine1: e.target.value } }))
                        }
                        className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">CTA Headline Line 2</label>
                      <input
                        type="text"
                        value={cms.homeCta.headingLine2}
                        onChange={e =>
                          setCms(prev => ({ ...prev, homeCta: { ...prev.homeCta, headingLine2: e.target.value } }))
                        }
                        className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="font-bold text-slate-700 block mb-1">CTA Description</label>
                      <input
                        type="text"
                        value={cms.homeCta.description}
                        onChange={e =>
                          setCms(prev => ({ ...prev, homeCta: { ...prev.homeCta, description: e.target.value } }))
                        }
                        className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div className="sm:col-span-2 pt-2 border-t border-slate-100">
                      <label className="font-bold text-slate-700 block mb-1">Footer Mission Tagline</label>
                      <textarea
                        rows={2}
                        value={cms.footerTagline}
                        onChange={e => setCms(prev => ({ ...prev, footerTagline: e.target.value }))}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="font-bold text-slate-700 block mb-1">Footer Church Office Note</label>
                      <input
                        type="text"
                        value={cms.footerOfficeNote}
                        onChange={e => setCms(prev => ({ ...prev, footerOfficeNote: e.target.value }))}
                        className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: LEADERSHIP */}
          {activeSubTab === 'leadership' && (
            <div className="space-y-5">
              {/* Section Heading Copy */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-base font-black text-slate-900">Leadership Page Section Header</h3>
                    <p className="text-xs text-slate-500">
                      Controls the heading and introductory line displayed above the portrait grid on /leadership.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleSaveAllCms()}
                    disabled={savingCms}
                    className="min-h-[38px] px-3.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer self-start"
                  >
                    <Save size={13} />
                    <span>{savingCms ? 'Saving...' : 'Save Heading Copy'}</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Heading Eyebrow</label>
                    <input
                      type="text"
                      value={cms.leadershipSection.eyebrow}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          leadershipSection: { ...prev.leadershipSection, eyebrow: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="font-bold text-slate-700 block mb-1.5">Lead Sentence</label>
                    <input
                      type="text"
                      value={cms.leadershipSection.lead}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          leadershipSection: { ...prev.leadershipSection, lead: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>
              </div>

              {/* Leadership Profiles Directory */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-base font-black text-slate-900">
                      Leadership Team Profiles ({leaders.length})
                    </h3>
                    <p className="text-xs text-slate-500">
                      Add, edit, upload monochrome portraits, reorder, or hide leader cards shown on /leadership.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openNewLeaderModal}
                    className="min-h-[40px] px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black inline-flex items-center gap-1.5 cursor-pointer self-start"
                  >
                    <Plus size={15} />
                    <span>Add Leader Profile</span>
                  </button>
                </div>

                {leaders.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-500">
                    No leadership profiles found. Add your first leader profile above.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {leaders.map((leader, index) => {
                      const isBusy = leaderBusyId === leader.id;
                      const isPublished = leader.is_published !== false;
                      return (
                        <div
                          key={leader.id}
                          className="py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <span className="text-xs font-mono font-bold text-slate-400 w-6 shrink-0 tabular-nums">
                              #{index + 1}
                            </span>
                            <div className="w-12 h-12 rounded-full bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center text-slate-600">
                              {leader.portrait_url ? (
                                <img
                                  src={leader.portrait_url}
                                  alt={leader.full_name}
                                  className="w-full h-full object-cover grayscale"
                                  referrerPolicy="no-referrer"
                                />
                              ) : (
                                <Church size={20} />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h4 className="text-sm font-black text-slate-900 truncate">{leader.full_name}</h4>
                                <span
                                  className={`text-[11px] font-bold ${
                                    isPublished ? 'text-emerald-700' : 'text-amber-700'
                                  }`}
                                >
                                  · {isPublished ? 'Published' : 'Hidden'}
                                </span>
                              </div>
                              <p className="text-xs font-semibold text-slate-600 truncate">{leader.role_title}</p>
                              {leader.ministry_focus && (
                                <p className="text-[11px] text-slate-400 truncate">{leader.ministry_focus}</p>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0 pl-9 md:pl-0">
                            <button
                              type="button"
                              disabled={isBusy || index === 0}
                              onClick={() => void handleMoveLeader(index, -1)}
                              aria-label={`Move ${leader.full_name} up`}
                              title="Move up"
                              className="w-9 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700 flex items-center justify-center cursor-pointer"
                            >
                              <ArrowUp size={14} />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy || index === leaders.length - 1}
                              onClick={() => void handleMoveLeader(index, 1)}
                              aria-label={`Move ${leader.full_name} down`}
                              title="Move down"
                              className="w-9 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700 flex items-center justify-center cursor-pointer"
                            >
                              <ArrowDown size={14} />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleLeaderPublished(leader)}
                              className="min-h-[36px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              {isPublished ? <EyeOff size={13} /> : <Eye size={13} />}
                              <span>{isPublished ? 'Hide' : 'Publish'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => openEditLeaderModal(leader)}
                              className="min-h-[36px] px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Edit size={13} />
                              <span>Edit</span>
                            </button>
                            {confirmDeleteLeaderId === leader.id ? (
                              <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-xl px-2 py-1 text-[11px]">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteLeader(leader)}
                                  className="px-2 py-1 bg-rose-600 text-white rounded-lg font-bold cursor-pointer"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteLeaderId(null)}
                                  className="px-1.5 py-1 text-slate-600 font-bold cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteLeaderId(leader.id)}
                                aria-label={`Delete ${leader.full_name}`}
                                className="w-9 h-9 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 size={14} />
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
          )}

          {/* TAB: SOCIAL GROUPS & LOCATIONS */}
          {activeSubTab === 'groups_locations' && (
            <div className="space-y-5">
              {/* Source-of-Truth Architecture Card */}
              <div className="bg-indigo-50/70 rounded-2xl border border-indigo-200/80 p-4 sm:p-6 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 max-w-2xl">
                    <h3 className="text-base font-black text-slate-900">
                      How Public Directories &amp; Events Are Managed
                    </h3>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      To prevent duplicate data entry and preserve branch permissions, operational records stay in their dedicated modules—<strong>Social Groups</strong> live in <strong>Ministries &amp; Fellowships</strong>, <strong>Districts, Branches &amp; Service Schedules</strong> live in <strong>Districts &amp; Branches</strong>, and <strong>Branch, District &amp; General Church Events</strong> live in the <strong>Events</strong> workspace. Use the CMS controls below to manage public page headings, display toggles, and visitor calls to action.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    {onOpenMinistries && (
                      <button
                        type="button"
                        onClick={onOpenMinistries}
                        className="min-h-[40px] px-4 py-2 bg-white hover:bg-slate-50 border border-indigo-200 text-indigo-800 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <HeartHandshake size={14} />
                        <span>Manage in Ministries ({directoryCounts.socialGroups})</span>
                        <ArrowRight size={13} />
                      </button>
                    )}
                    {onOpenLocations && (
                      <button
                        type="button"
                        onClick={onOpenLocations}
                        className="min-h-[40px] px-4 py-2 bg-white hover:bg-slate-50 border border-indigo-200 text-indigo-800 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <MapPin size={14} />
                        <span>Manage Districts &amp; Branches ({directoryCounts.branches})</span>
                        <ArrowRight size={13} />
                      </button>
                    )}
                    {onOpenEvents && (
                      <button
                        type="button"
                        onClick={onOpenEvents}
                        className="min-h-[40px] px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <CalendarDays size={14} />
                        <span>Manage Events &amp; Calendar ({directoryCounts.upcomingEvents})</span>
                        <ArrowRight size={13} />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Social Groups Page CMS Framing */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-base font-black text-slate-900">Social Groups Page (/ministries)</h3>
                    <p className="text-xs text-slate-500">
                      Live operational source: <strong>{directoryCounts.socialGroups}</strong> active social fellowships in the Ministry module.
                    </p>
                  </div>
                  <Link
                    to="/ministries"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:underline shrink-0"
                  >
                    <span>Preview /ministries</span>
                    <ExternalLink size={13} />
                  </Link>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Section Eyebrow</label>
                    <input
                      type="text"
                      value={cms.socialGroupsSection.eyebrow}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          socialGroupsSection: { ...prev.socialGroupsSection, eyebrow: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Section Title</label>
                    <input
                      type="text"
                      value={cms.socialGroupsSection.title}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          socialGroupsSection: { ...prev.socialGroupsSection, title: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-bold text-slate-700 block mb-1.5">Introduction Copy</label>
                    <textarea
                      rows={2}
                      value={cms.socialGroupsSection.lead}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          socialGroupsSection: { ...prev.socialGroupsSection, lead: e.target.value }
                        }))
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-5 pt-1">
                  <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cms.socialGroupsSection.showCategoryFilter}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          socialGroupsSection: {
                            ...prev.socialGroupsSection,
                            showCategoryFilter: e.target.checked
                          }
                        }))
                      }
                    />
                    <span>Show search, category &amp; branch filters</span>
                  </label>
                  <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cms.socialGroupsSection.showBranchInfo}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          socialGroupsSection: {
                            ...prev.socialGroupsSection,
                            showBranchInfo: e.target.checked
                          }
                        }))
                      }
                    />
                    <span>Show hosting branch label on cards</span>
                  </label>
                  <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cms.socialGroupsSection.showMeetingSchedule}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          socialGroupsSection: {
                            ...prev.socialGroupsSection,
                            showMeetingSchedule: e.target.checked
                          }
                        }))
                      }
                    />
                    <span>Show meeting schedules on cards</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Bottom Callout Heading</label>
                    <input
                      type="text"
                      value={cms.socialGroupsSection.joinCtaTitle}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          socialGroupsSection: { ...prev.socialGroupsSection, joinCtaTitle: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Callout Button Label</label>
                    <input
                      type="text"
                      value={cms.socialGroupsSection.joinCtaButtonLabel}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          socialGroupsSection: { ...prev.socialGroupsSection, joinCtaButtonLabel: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-bold text-slate-700 block mb-1.5">Bottom Callout Description</label>
                    <textarea
                      rows={2}
                      value={cms.socialGroupsSection.joinCtaBody}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          socialGroupsSection: { ...prev.socialGroupsSection, joinCtaBody: e.target.value }
                        }))
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                    />
                  </div>
                </div>
              </div>

              {/* Locations Page CMS Framing */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-base font-black text-slate-900">Locations Page (/locations)</h3>
                    <p className="text-xs text-slate-500">
                      Live operational source: <strong>{directoryCounts.districts}</strong> districts,{' '}
                      <strong>{directoryCounts.branches}</strong> branches, and{' '}
                      <strong>{directoryCounts.publicSchedules}</strong> public service schedules.
                    </p>
                  </div>
                  <Link
                    to="/locations"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:underline shrink-0"
                  >
                    <span>Preview /locations</span>
                    <ExternalLink size={13} />
                  </Link>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Section Eyebrow</label>
                    <input
                      type="text"
                      value={cms.locationsSection.eyebrow}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          locationsSection: { ...prev.locationsSection, eyebrow: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Section Title</label>
                    <input
                      type="text"
                      value={cms.locationsSection.title}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          locationsSection: { ...prev.locationsSection, title: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-bold text-slate-700 block mb-1.5">Introduction Copy</label>
                    <textarea
                      rows={2}
                      value={cms.locationsSection.lead}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          locationsSection: { ...prev.locationsSection, lead: e.target.value }
                        }))
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Standalone Branches Heading</label>
                    <input
                      type="text"
                      value={cms.locationsSection.standaloneHeading}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          locationsSection: { ...prev.locationsSection, standaloneHeading: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Standalone Branches Subtext</label>
                    <input
                      type="text"
                      value={cms.locationsSection.standaloneSubtext}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          locationsSection: { ...prev.locationsSection, standaloneSubtext: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-5 pt-1">
                  <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cms.locationsSection.showSearchFilter}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          locationsSection: {
                            ...prev.locationsSection,
                            showSearchFilter: e.target.checked
                          }
                        }))
                      }
                    />
                    <span>Show search bar &amp; district filter tabs</span>
                  </label>
                  <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cms.locationsSection.showServiceTimes}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          locationsSection: {
                            ...prev.locationsSection,
                            showServiceTimes: e.target.checked
                          }
                        }))
                      }
                    />
                    <span>Show public branch service schedules</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Visitor Callout Heading</label>
                    <input
                      type="text"
                      value={cms.locationsSection.visitCtaTitle}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          locationsSection: { ...prev.locationsSection, visitCtaTitle: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Visitor Button Label</label>
                    <input
                      type="text"
                      value={cms.locationsSection.visitCtaButtonLabel}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          locationsSection: { ...prev.locationsSection, visitCtaButtonLabel: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-bold text-slate-700 block mb-1.5">Visitor Callout Description</label>
                    <textarea
                      rows={2}
                      value={cms.locationsSection.visitCtaBody}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          locationsSection: { ...prev.locationsSection, visitCtaBody: e.target.value }
                        }))
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                    />
                  </div>
                </div>
              </div>

              {/* Events Page CMS Framing */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-base font-black text-slate-900">Events Page (/events)</h3>
                    <p className="text-xs text-slate-500">
                      Live operational source: <strong>{directoryCounts.upcomingEvents}</strong> active or recurring upcoming programmes across Branch, District, and General Church tiers.
                    </p>
                  </div>
                  <Link
                    to="/events"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:underline shrink-0"
                  >
                    <span>Preview /events</span>
                    <ExternalLink size={13} />
                  </Link>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Section Eyebrow</label>
                    <input
                      type="text"
                      value={cms.eventsSection.eyebrow}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          eventsSection: { ...prev.eventsSection, eyebrow: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Section Title</label>
                    <input
                      type="text"
                      value={cms.eventsSection.title}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          eventsSection: { ...prev.eventsSection, title: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-bold text-slate-700 block mb-1.5">Introduction Copy</label>
                    <textarea
                      rows={2}
                      value={cms.eventsSection.lead}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          eventsSection: { ...prev.eventsSection, lead: e.target.value }
                        }))
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-5 pt-1">
                  <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cms.eventsSection.showFilters}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          eventsSection: {
                            ...prev.eventsSection,
                            showFilters: e.target.checked
                          }
                        }))
                      }
                    />
                    <span>Show search, level, district, branch &amp; category filters</span>
                  </label>
                  <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cms.eventsSection.showRecurrenceInfo}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          eventsSection: {
                            ...prev.eventsSection,
                            showRecurrenceInfo: e.target.checked
                          }
                        }))
                      }
                    />
                    <span>Show recurring schedule frequency</span>
                  </label>
                  <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cms.eventsSection.showRegistrationInfo}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          eventsSection: {
                            ...prev.eventsSection,
                            showRegistrationInfo: e.target.checked
                          }
                        }))
                      }
                    />
                    <span>Show attendance &amp; seat capacity info</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Bottom Callout Heading</label>
                    <input
                      type="text"
                      value={cms.eventsSection.ctaTitle}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          eventsSection: { ...prev.eventsSection, ctaTitle: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Callout Button Label</label>
                    <input
                      type="text"
                      value={cms.eventsSection.ctaButtonLabel}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          eventsSection: { ...prev.eventsSection, ctaButtonLabel: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-bold text-slate-700 block mb-1.5">Bottom Callout Description</label>
                    <textarea
                      rows={2}
                      value={cms.eventsSection.ctaBody}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          eventsSection: { ...prev.eventsSection, ctaBody: e.target.value }
                        }))
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: ABOUT US */}
          {activeSubTab === 'about' && (
            <div className="space-y-5">
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 text-xs">
                <div className="border-b border-slate-100 pb-3">
                  <h3 className="text-base font-black text-slate-900">About Us Story, Vision &amp; Mission</h3>
                  <p className="text-xs text-slate-500">
                    Controls all content displayed on the public /about page.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Section Eyebrow</label>
                    <input
                      type="text"
                      value={cms.about.eyebrow}
                      onChange={e =>
                        setCms(prev => ({ ...prev, about: { ...prev.about, eyebrow: e.target.value } }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Main Heading</label>
                    <input
                      type="text"
                      value={cms.about.title}
                      onChange={e =>
                        setCms(prev => ({ ...prev, about: { ...prev.about, title: e.target.value } }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div className="sm:col-span-2 flex flex-col sm:flex-row gap-3 items-start sm:items-end">
                    <div className="flex-1 w-full">
                      <label className="font-bold text-slate-700 block mb-1.5">
                        Who We Are Image URL or Upload
                      </label>
                      <input
                        type="text"
                        value={cms.about.imageUrl || ''}
                        onChange={e =>
                          setCms(prev => ({ ...prev, about: { ...prev.about, imageUrl: e.target.value } }))
                        }
                        placeholder="https://... or uploaded sanctuary image"
                        className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                      />
                    </div>
                    <input
                      ref={aboutImageInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      onChange={e => void handleHeroOrWelcomeUpload('about', e)}
                      className="sr-only"
                    />
                    <button
                      type="button"
                      disabled={uploadingImageTarget === 'about'}
                      onClick={() => aboutImageInputRef.current?.click()}
                      className="min-h-[40px] px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <Upload size={14} />
                      <span>{uploadingImageTarget === 'about' ? 'Processing...' : 'Upload'}</span>
                    </button>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-bold text-slate-700 block mb-1.5">Image Caption (optional)</label>
                    <input
                      type="text"
                      value={cms.about.imageCaption || ''}
                      onChange={e =>
                        setCms(prev => ({ ...prev, about: { ...prev.about, imageCaption: e.target.value } }))
                      }
                      placeholder="United in worship & fellowship"
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-bold text-slate-700 block mb-1.5">
                      Church History &amp; Overview (separate paragraphs with a blank line)
                    </label>
                    <textarea
                      rows={5}
                      value={cms.about.history}
                      onChange={e =>
                        setCms(prev => ({ ...prev, about: { ...prev.about, history: e.target.value } }))
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Our Vision</label>
                    <textarea
                      rows={3}
                      value={cms.about.vision}
                      onChange={e =>
                        setCms(prev => ({ ...prev, about: { ...prev.about, vision: e.target.value } }))
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Our Mission</label>
                    <textarea
                      rows={3}
                      value={cms.about.mission}
                      onChange={e =>
                        setCms(prev => ({ ...prev, about: { ...prev.about, mission: e.target.value } }))
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 text-xs">
                <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-base font-black text-slate-900">
                      Core Values ({cms.about.values.length})
                    </h3>
                    <p className="text-xs text-slate-500">Belief cards published in the Core Values grid on /about.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setCms(prev => ({
                        ...prev,
                        about: {
                          ...prev.about,
                          values: [
                            ...prev.about.values,
                            { id: `val-${Date.now()}`, title: 'New Value', description: '' }
                          ]
                        }
                      }))
                    }
                    className="min-h-[38px] px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>Add Value</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {cms.about.values.map((val, idx) => (
                    <div key={val.id} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-slate-400 tabular-nums">Value #{idx + 1}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setCms(prev => ({
                              ...prev,
                              about: {
                                ...prev.about,
                                values: prev.about.values.filter(item => item.id !== val.id)
                              }
                            }))
                          }
                          className="text-rose-600 hover:text-rose-700 font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 size={13} />
                          <span>Remove</span>
                        </button>
                      </div>
                      <input
                        type="text"
                        placeholder="Value title"
                        value={val.title}
                        onChange={e =>
                          setCms(prev => ({
                            ...prev,
                            about: {
                              ...prev.about,
                              values: prev.about.values.map(item =>
                                item.id === val.id ? { ...item, title: e.target.value } : item
                              )
                            }
                          }))
                        }
                        className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-bold"
                      />
                      <textarea
                        rows={2}
                        placeholder="Brief explanation"
                        value={val.description}
                        onChange={e =>
                          setCms(prev => ({
                            ...prev,
                            about: {
                              ...prev.about,
                              values: prev.about.values.map(item =>
                                item.id === val.id ? { ...item, description: e.target.value } : item
                              )
                            }
                          }))
                        }
                        className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: MEDIA & NEWS */}
          {activeSubTab === 'media_news' && (
            <div className="space-y-5">
              {/* Media Centre & Live Broadcasts Integration */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                      <Radio size={18} className="text-rose-600" />
                      <span>Media Centre (/media) &amp; Live Broadcasts</span>
                    </h3>
                    <p className="text-xs text-slate-500">
                      Live operational feed: <strong>{directoryCounts.liveBroadcasts}</strong> live now,{' '}
                      <strong>{directoryCounts.scheduledBroadcasts}</strong> scheduled, and{' '}
                      <strong>{directoryCounts.replayBroadcasts}</strong> archived/replay public streams.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    {onOpenStreaming && (
                      <button
                        type="button"
                        onClick={onOpenStreaming}
                        className="min-h-[36px] px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Radio size={13} />
                        <span>Manage Live Broadcasts</span>
                      </button>
                    )}
                    <Link
                      to="/media"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:underline px-2 py-1.5"
                    >
                      <span>Preview /media</span>
                      <ExternalLink size={13} />
                    </Link>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Section Eyebrow</label>
                    <input
                      type="text"
                      value={cms.mediaSection.eyebrow}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          mediaSection: { ...prev.mediaSection, eyebrow: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Section Title</label>
                    <input
                      type="text"
                      value={cms.mediaSection.title}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          mediaSection: { ...prev.mediaSection, title: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-bold text-slate-700 block mb-1.5">Introduction Copy</label>
                    <textarea
                      rows={2}
                      value={cms.mediaSection.lead}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          mediaSection: { ...prev.mediaSection, lead: e.target.value }
                        }))
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Public Live Broadcast Scope</label>
                    <select
                      value={cms.mediaSection.liveScope}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          mediaSection: {
                            ...prev.mediaSection,
                            liveScope:
                              e.target.value === 'main_branch_only' ? 'main_branch_only' : 'all_branches'
                          }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    >
                      <option value="all_branches">All branches (Main Branch prioritized first)</option>
                      <option value="main_branch_only">Main Branch &amp; church-wide broadcasts only</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Offline Standby Message</label>
                    <input
                      type="text"
                      value={cms.mediaSection.offlineStandbyNote}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          mediaSection: { ...prev.mediaSection, offlineStandbyNote: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-5 pt-1">
                  <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cms.mediaSection.showLiveSection}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          mediaSection: { ...prev.mediaSection, showLiveSection: e.target.checked }
                        }))
                      }
                    />
                    <span>Show Live Now / Standby Stage</span>
                  </label>
                  <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cms.mediaSection.showUpcomingBroadcasts}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          mediaSection: { ...prev.mediaSection, showUpcomingBroadcasts: e.target.checked }
                        }))
                      }
                    />
                    <span>Show Upcoming Live Services</span>
                  </label>
                  <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cms.mediaSection.showRecentSermons}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          mediaSection: { ...prev.mediaSection, showRecentSermons: e.target.checked }
                        }))
                      }
                    />
                    <span>Show Recent Sermons &amp; Replays</span>
                  </label>
                  <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cms.mediaSection.showAudioResources}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          mediaSection: { ...prev.mediaSection, showAudioResources: e.target.checked }
                        }))
                      }
                    />
                    <span>Show Audio &amp; Study Notes</span>
                  </label>
                  <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cms.mediaSection.enableShareButton}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          mediaSection: { ...prev.mediaSection, enableShareButton: e.target.checked }
                        }))
                      }
                    />
                    <span>Enable Share Service button</span>
                  </label>
                  <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cms.mediaSection.enableLiveChat !== false}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          mediaSection: { ...prev.mediaSection, enableLiveChat: e.target.checked }
                        }))
                      }
                    />
                    <span>Enable Live Chat panel</span>
                  </label>
                  <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cms.mediaSection.enablePrayerRequests !== false}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          mediaSection: { ...prev.mediaSection, enablePrayerRequests: e.target.checked }
                        }))
                      }
                    />
                    <span>Enable Prayer Requests panel</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Bottom Callout Heading</label>
                    <input
                      type="text"
                      value={cms.mediaSection.ctaTitle}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          mediaSection: { ...prev.mediaSection, ctaTitle: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Callout Button Label</label>
                    <input
                      type="text"
                      value={cms.mediaSection.ctaButtonLabel}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          mediaSection: { ...prev.mediaSection, ctaButtonLabel: e.target.value }
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-bold text-slate-700 block mb-1.5">Bottom Callout Description</label>
                    <textarea
                      rows={2}
                      value={cms.mediaSection.ctaBody}
                      onChange={e =>
                        setCms(prev => ({
                          ...prev,
                          mediaSection: { ...prev.mediaSection, ctaBody: e.target.value }
                        }))
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                    />
                  </div>
                </div>
              </div>

              {/* Dedicated Audio Messages & Podcasts Publisher */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                      <Headphones size={18} className="text-rose-700" />
                      <span>
                        Audio Messages &amp; Podcasts (
                        {cms.mediaItems.filter(m => m.media_type === 'audio').length})
                      </span>
                    </h3>
                    <p className="text-xs text-slate-500">
                      Upload MP3/M4A/WAV audio files or paste podcast stream links to publish directly in the Audio Messages panel on /media.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 self-start">
                    <button
                      type="button"
                      onClick={addAudioMessageItem}
                      className="min-h-[38px] px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus size={14} />
                      <span>Add Audio Message</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveAllCms()}
                      disabled={savingCms || loading}
                      className="min-h-[38px] px-3.5 py-2 bg-rose-700 hover:bg-rose-800 disabled:opacity-60 text-white rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Save size={14} />
                      <span>{savingCms ? 'Publishing...' : 'Publish Audio Messages'}</span>
                    </button>
                  </div>
                </div>

                {!cms.mediaSection.showAudioResources && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">
                      The “Show Audio &amp; Study Notes” toggle is currently off, so audio messages are hidden on /media.
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setCms(prev => ({
                          ...prev,
                          mediaSection: { ...prev.mediaSection, showAudioResources: true }
                        }))
                      }
                      className="px-3 py-1.5 rounded-lg bg-amber-900 text-white font-bold cursor-pointer"
                    >
                      Show on /media
                    </button>
                  </div>
                )}

                {cms.mediaItems.filter(m => m.media_type === 'audio').length === 0 ? (
                  <div className="p-6 text-center rounded-xl bg-slate-50 border border-dashed border-slate-200 text-slate-500 space-y-2">
                    <p className="font-semibold text-slate-700">No audio messages published yet.</p>
                    <p>Click “Add Audio Message” to upload an MP3/M4A sermon recording or attach an external audio link.</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {cms.mediaItems
                      .filter(m => m.media_type === 'audio')
                      .map((item, idx) => {
                        const cleanAudioUrl = sanitizeCmsMediaUrl(item.media_url);
                        const isDirectAudio = isDirectAudioMediaUrl(cleanAudioUrl);
                        const isUploadingThisAudio = uploadingImageTarget === `audio-${item.id}`;
                        return (
                          <div key={item.id} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 font-mono font-bold text-slate-600 tabular-nums">
                                <Music size={13} className="text-rose-700" />
                                <span>Audio Message #{idx + 1}</span>
                              </span>
                              <div className="flex items-center gap-3">
                                <label className="inline-flex items-center gap-1.5 font-bold text-slate-700 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={item.is_published !== false}
                                    onChange={e =>
                                      setCms(prev => ({
                                        ...prev,
                                        mediaItems: prev.mediaItems.map(m =>
                                          m.id === item.id ? { ...m, is_published: e.target.checked } : m
                                        )
                                      }))
                                    }
                                  />
                                  <span>Published on /media</span>
                                </label>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCms(prev => ({
                                      ...prev,
                                      mediaItems: prev.mediaItems.filter(m => m.id !== item.id)
                                    }))
                                  }
                                  className="text-rose-600 hover:text-rose-700 font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Trash2 size={13} />
                                  <span>Remove</span>
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                              <div className="sm:col-span-2">
                                <label className="font-bold text-slate-700 block mb-1">Message Title *</label>
                                <input
                                  type="text"
                                  placeholder="e.g. Faith in Action"
                                  value={item.title}
                                  onChange={e =>
                                    setCms(prev => ({
                                      ...prev,
                                      mediaItems: prev.mediaItems.map(m =>
                                        m.id === item.id ? { ...m, title: e.target.value } : m
                                      )
                                    }))
                                  }
                                  className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-bold"
                                />
                              </div>
                              <div>
                                <label className="font-bold text-slate-700 block mb-1">Speaker</label>
                                <input
                                  type="text"
                                  placeholder="e.g. Pastor Sarah Johnson"
                                  value={item.speaker}
                                  onChange={e =>
                                    setCms(prev => ({
                                      ...prev,
                                      mediaItems: prev.mediaItems.map(m =>
                                        m.id === item.id ? { ...m, speaker: e.target.value } : m
                                      )
                                    }))
                                  }
                                  className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl"
                                />
                              </div>
                              <div>
                                <label className="font-bold text-slate-700 block mb-1">Date</label>
                                <input
                                  type="date"
                                  value={item.published_date}
                                  onChange={e =>
                                    setCms(prev => ({
                                      ...prev,
                                      mediaItems: prev.mediaItems.map(m =>
                                        m.id === item.id ? { ...m, published_date: e.target.value } : m
                                      )
                                    }))
                                  }
                                  className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl tabular-nums"
                                />
                              </div>
                              <div>
                                <label className="font-bold text-slate-700 block mb-1">Duration (mm:ss)</label>
                                <input
                                  type="text"
                                  placeholder="e.g. 28:15"
                                  value={item.duration || ''}
                                  onChange={e =>
                                    setCms(prev => ({
                                      ...prev,
                                      mediaItems: prev.mediaItems.map(m =>
                                        m.id === item.id ? { ...m, duration: e.target.value } : m
                                      )
                                    }))
                                  }
                                  className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl tabular-nums"
                                />
                              </div>
                              <div>
                                <label className="font-bold text-slate-700 block mb-1">Series / Teaching Track</label>
                                <input
                                  type="text"
                                  placeholder="e.g. Sunday Audio Sermons"
                                  value={item.series}
                                  onChange={e =>
                                    setCms(prev => ({
                                      ...prev,
                                      mediaItems: prev.mediaItems.map(m =>
                                        m.id === item.id ? { ...m, series: e.target.value } : m
                                      )
                                    }))
                                  }
                                  className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl"
                                />
                              </div>
                              <div className="sm:col-span-2 lg:col-span-3">
                                <label className="font-bold text-slate-700 block mb-1">
                                  Audio File Upload or Direct Audio Link (.mp3 / .m4a / .wav / Podcast URL)
                                </label>
                                <div className="flex flex-col sm:flex-row gap-2">
                                  <input
                                    type="text"
                                    placeholder="https://.../sermon.mp3 or upload an audio file"
                                    value={item.media_url.startsWith('data:audio/') ? '[Uploaded Audio File Ready]' : item.media_url}
                                    onChange={e =>
                                      setCms(prev => ({
                                        ...prev,
                                        mediaItems: prev.mediaItems.map(m =>
                                          m.id === item.id ? { ...m, media_url: e.target.value } : m
                                        )
                                      }))
                                    }
                                    readOnly={item.media_url.startsWith('data:audio/')}
                                    className="flex-1 min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-mono"
                                  />
                                  <div className="flex items-center gap-2 shrink-0">
                                    <label className="min-h-[38px] px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer">
                                      <Upload size={13} />
                                      <span>{isUploadingThisAudio ? 'Uploading...' : 'Upload Audio'}</span>
                                      <input
                                        type="file"
                                        accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac,.flac"
                                        onChange={e => void handleAudioFileUpload(item.id, e)}
                                        disabled={isUploadingThisAudio}
                                        className="sr-only"
                                      />
                                    </label>
                                    {item.media_url && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setCms(prev => ({
                                            ...prev,
                                            mediaItems: prev.mediaItems.map(m =>
                                              m.id === item.id
                                                ? { ...m, media_url: '', file_size_bytes: undefined }
                                                : m
                                            )
                                          }))
                                        }
                                        className="min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 rounded-xl font-bold cursor-pointer"
                                      >
                                        Clear
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                              <div>
                                <label className="font-bold text-slate-700 block mb-1">Notes / Summary</label>
                                <input
                                  type="text"
                                  placeholder="Optional Scripture or short note"
                                  value={item.summary}
                                  onChange={e =>
                                    setCms(prev => ({
                                      ...prev,
                                      mediaItems: prev.mediaItems.map(m =>
                                        m.id === item.id ? { ...m, summary: e.target.value } : m
                                      )
                                    }))
                                  }
                                  className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl"
                                />
                              </div>
                            </div>

                            {cleanAudioUrl && isDirectAudio && (
                              <div className="pt-2 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center gap-3">
                                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider shrink-0">
                                  Audio Preview
                                </span>
                                <audio controls preload="metadata" src={cleanAudioUrl} className="w-full h-9" />
                              </div>
                            )}
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>

              {/* Video Sermons & Study Notes */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                      <PlayCircle size={18} className="text-indigo-600" />
                      <span>
                        Video Sermons &amp; Study Notes (
                        {cms.mediaItems.filter(m => m.media_type !== 'audio').length})
                      </span>
                    </h3>
                    <p className="text-xs text-slate-500">
                      Published video teachings and downloadable study guides shown in Sermon Library and Downloads on /media.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addMediaItem}
                    className="min-h-[38px] px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer self-start"
                  >
                    <Plus size={14} />
                    <span>Add Video / Study Notes</span>
                  </button>
                </div>

                {cms.mediaItems.filter(m => m.media_type !== 'audio').length === 0 ? (
                  <div className="p-6 text-center rounded-xl bg-slate-50 border border-dashed border-slate-200 text-slate-500">
                    No video sermons or study notes added yet. Click “Add Video / Study Notes” to publish one.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {cms.mediaItems
                      .filter(m => m.media_type !== 'audio')
                      .map((item, idx) => (
                      <div key={item.id} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-bold text-slate-500 tabular-nums">Media #{idx + 1}</span>
                          <div className="flex items-center gap-3">
                            <label className="inline-flex items-center gap-1.5 font-bold text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={item.is_published !== false}
                                onChange={e =>
                                  setCms(prev => ({
                                    ...prev,
                                    mediaItems: prev.mediaItems.map(m =>
                                      m.id === item.id ? { ...m, is_published: e.target.checked } : m
                                    )
                                  }))
                                }
                              />
                              <span>Published</span>
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                setCms(prev => ({
                                  ...prev,
                                  mediaItems: prev.mediaItems.filter(m => m.id !== item.id)
                                }))
                              }
                              className="text-rose-600 hover:text-rose-700 font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 size={13} />
                              <span>Remove</span>
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          <div className="sm:col-span-2">
                            <label className="font-bold text-slate-700 block mb-1">Title *</label>
                            <input
                              type="text"
                              placeholder="e.g. Walking in Covenant Faith"
                              value={item.title}
                              onChange={e =>
                                setCms(prev => ({
                                  ...prev,
                                  mediaItems: prev.mediaItems.map(m =>
                                    m.id === item.id ? { ...m, title: e.target.value } : m
                                  )
                                }))
                              }
                              className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-bold"
                            />
                          </div>
                          <div>
                            <label className="font-bold text-slate-700 block mb-1">Speaker</label>
                            <input
                              type="text"
                              placeholder="e.g. Bishop Samuel Mensah"
                              value={item.speaker}
                              onChange={e =>
                                setCms(prev => ({
                                  ...prev,
                                  mediaItems: prev.mediaItems.map(m =>
                                    m.id === item.id ? { ...m, speaker: e.target.value } : m
                                  )
                                }))
                              }
                              className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl"
                            />
                          </div>
                          <div>
                            <label className="font-bold text-slate-700 block mb-1">Date</label>
                            <input
                              type="date"
                              value={item.published_date}
                              onChange={e =>
                                setCms(prev => ({
                                  ...prev,
                                  mediaItems: prev.mediaItems.map(m =>
                                    m.id === item.id ? { ...m, published_date: e.target.value } : m
                                  )
                                }))
                              }
                              className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="font-bold text-slate-700 block mb-1">Series</label>
                            <input
                              type="text"
                              placeholder="e.g. Foundations in Grace"
                              value={item.series}
                              onChange={e =>
                                setCms(prev => ({
                                  ...prev,
                                  mediaItems: prev.mediaItems.map(m =>
                                    m.id === item.id ? { ...m, series: e.target.value } : m
                                  )
                                }))
                              }
                              className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl"
                            />
                          </div>
                          <div>
                            <label className="font-bold text-slate-700 block mb-1">Format</label>
                            <select
                              value={item.media_type}
                              onChange={e =>
                                setCms(prev => ({
                                  ...prev,
                                  mediaItems: prev.mediaItems.map(m =>
                                    m.id === item.id
                                      ? { ...m, media_type: e.target.value as PublicWebsiteMediaItem['media_type'] }
                                      : m
                                  )
                                }))
                              }
                              className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-semibold"
                            >
                              <option value="video">Video Teaching</option>
                              <option value="audio">Audio Sermon</option>
                              <option value="sermon_notes">Sermon Notes / Guide</option>
                            </select>
                          </div>
                          <div className="sm:col-span-2">
                            <label className="font-bold text-slate-700 block mb-1">Watch / Listen Link (https://...)</label>
                            <input
                              type="text"
                              placeholder="https://youtube.com/watch?v=..."
                              value={item.media_url}
                              onChange={e =>
                                setCms(prev => ({
                                  ...prev,
                                  mediaItems: prev.mediaItems.map(m =>
                                    m.id === item.id ? { ...m, media_url: e.target.value } : m
                                  )
                                }))
                              }
                              className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-mono"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="font-bold text-slate-700 block mb-1">Thumbnail Image URL or Upload</label>
                            <div className="flex gap-2">
                              <input
                                type="text"
                                placeholder="https://..."
                                value={item.thumbnail_url}
                                onChange={e =>
                                  setCms(prev => ({
                                    ...prev,
                                    mediaItems: prev.mediaItems.map(m =>
                                      m.id === item.id ? { ...m, thumbnail_url: e.target.value } : m
                                    )
                                  }))
                                }
                                className="flex-1 min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-mono"
                              />
                              <label className="min-h-[38px] px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                                <Upload size={13} />
                                <span>
                                  {uploadingImageTarget === `media-${item.id}` ? '...' : 'Upload'}
                                </span>
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp,image/gif"
                                  onChange={e => void handleMediaThumbnailUpload(item.id, e)}
                                  className="sr-only"
                                />
                              </label>
                            </div>
                          </div>
                          <div className="sm:col-span-2">
                            <label className="font-bold text-slate-700 block mb-1">Summary</label>
                            <input
                              type="text"
                              placeholder="Brief summary of the sermon or teaching"
                              value={item.summary}
                              onChange={e =>
                                setCms(prev => ({
                                  ...prev,
                                  mediaItems: prev.mediaItems.map(m =>
                                    m.id === item.id ? { ...m, summary: e.target.value } : m
                                  )
                                }))
                              }
                              className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* News & Announcements */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                      <FileText size={18} className="text-indigo-600" />
                      <span>Church News &amp; Announcements ({cms.newsItems.length})</span>
                    </h3>
                    <p className="text-xs text-slate-500">
                      Official public updates and notices displayed on /news.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addNewsItem}
                    className="min-h-[38px] px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer self-start"
                  >
                    <Plus size={14} />
                    <span>Add Announcement</span>
                  </button>
                </div>

                {cms.newsItems.length === 0 ? (
                  <div className="p-6 text-center rounded-xl bg-slate-50 border border-dashed border-slate-200 text-slate-500">
                    No news items published yet. Click “Add Announcement” to share an official update.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {cms.newsItems.map((item, idx) => (
                      <div key={item.id} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-bold text-slate-500 tabular-nums">Notice #{idx + 1}</span>
                          <div className="flex items-center gap-3">
                            <label className="inline-flex items-center gap-1.5 font-bold text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={item.is_published !== false}
                                onChange={e =>
                                  setCms(prev => ({
                                    ...prev,
                                    newsItems: prev.newsItems.map(n =>
                                      n.id === item.id ? { ...n, is_published: e.target.checked } : n
                                    )
                                  }))
                                }
                              />
                              <span>Published</span>
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                setCms(prev => ({
                                  ...prev,
                                  newsItems: prev.newsItems.filter(n => n.id !== item.id)
                                }))
                              }
                              className="text-rose-600 hover:text-rose-700 font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 size={13} />
                              <span>Remove</span>
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          <div className="sm:col-span-2">
                            <label className="font-bold text-slate-700 block mb-1">Headline *</label>
                            <input
                              type="text"
                              placeholder="e.g. Annual Church Convocation Dates"
                              value={item.title}
                              onChange={e =>
                                setCms(prev => ({
                                  ...prev,
                                  newsItems: prev.newsItems.map(n =>
                                    n.id === item.id ? { ...n, title: e.target.value } : n
                                  )
                                }))
                              }
                              className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-bold"
                            />
                          </div>
                          <div>
                            <label className="font-bold text-slate-700 block mb-1">Category</label>
                            <input
                              type="text"
                              placeholder="Announcement"
                              value={item.category}
                              onChange={e =>
                                setCms(prev => ({
                                  ...prev,
                                  newsItems: prev.newsItems.map(n =>
                                    n.id === item.id ? { ...n, category: e.target.value } : n
                                  )
                                }))
                              }
                              className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl"
                            />
                          </div>
                          <div>
                            <label className="font-bold text-slate-700 block mb-1">Published Date</label>
                            <input
                              type="date"
                              value={item.published_date}
                              onChange={e =>
                                setCms(prev => ({
                                  ...prev,
                                  newsItems: prev.newsItems.map(n =>
                                    n.id === item.id ? { ...n, published_date: e.target.value } : n
                                  )
                                }))
                              }
                              className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl tabular-nums"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="font-bold text-slate-700 block mb-1">Summary</label>
                            <input
                              type="text"
                              placeholder="Short summary shown at the top of the card"
                              value={item.summary}
                              onChange={e =>
                                setCms(prev => ({
                                  ...prev,
                                  newsItems: prev.newsItems.map(n =>
                                    n.id === item.id ? { ...n, summary: e.target.value } : n
                                  )
                                }))
                              }
                              className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="font-bold text-slate-700 block mb-1">Cover Image URL (Optional)</label>
                            <input
                              type="url"
                              placeholder="https://... or /assets/..."
                              value={item.image_url || ''}
                              onChange={e =>
                                setCms(prev => ({
                                  ...prev,
                                  newsItems: prev.newsItems.map(n =>
                                    n.id === item.id ? { ...n, image_url: e.target.value } : n
                                  )
                                }))
                              }
                              className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl"
                            />
                          </div>
                          <div className="sm:col-span-4">
                            <label className="font-bold text-slate-700 block mb-1">Full Announcement Copy</label>
                            <textarea
                              rows={3}
                              placeholder="Full details for congregation and visitors..."
                              value={item.body}
                              onChange={e =>
                                setCms(prev => ({
                                  ...prev,
                                  newsItems: prev.newsItems.map(n =>
                                    n.id === item.id ? { ...n, body: e.target.value } : n
                                  )
                                }))
                              }
                              className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: CONTACT, GIVING & SUB-PAGE HEROES */}
          {activeSubTab === 'contact_giving' && (
            <div className="space-y-5">
              {/* Contact Information */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-base font-black text-slate-900">Contact Office &amp; Enquiry Form (/contact)</h3>
                    <p className="text-xs text-slate-500">
                      Populates the Contact Us page office card, Footer email link, and live public enquiry form heading.
                    </p>
                  </div>
                  {onOpenInquiries && (
                    <button
                      type="button"
                      onClick={onOpenInquiries}
                      className="min-h-[38px] px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Mail size={14} />
                      <span>Open Contact Enquiries Inbox</span>
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Eyebrow</label>
                    <input
                      type="text"
                      value={cms.contact.eyebrow}
                      onChange={e =>
                        setCms(prev => ({ ...prev, contact: { ...prev.contact, eyebrow: e.target.value } }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Heading</label>
                    <input
                      type="text"
                      value={cms.contact.title}
                      onChange={e =>
                        setCms(prev => ({ ...prev, contact: { ...prev.contact, title: e.target.value } }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Official Email</label>
                    <input
                      type="email"
                      value={cms.contact.email}
                      onChange={e =>
                        setCms(prev => ({ ...prev, contact: { ...prev.contact, email: e.target.value } }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Official Phone</label>
                    <input
                      type="text"
                      value={cms.contact.phone}
                      onChange={e =>
                        setCms(prev => ({ ...prev, contact: { ...prev.contact, phone: e.target.value } }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Central Office Address</label>
                    <input
                      type="text"
                      value={cms.contact.officeAddress}
                      onChange={e =>
                        setCms(prev => ({ ...prev, contact: { ...prev.contact, officeAddress: e.target.value } }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Office Hours</label>
                    <input
                      type="text"
                      value={cms.contact.officeHours}
                      onChange={e =>
                        setCms(prev => ({ ...prev, contact: { ...prev.contact, officeHours: e.target.value } }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className="font-bold text-slate-700 block mb-1.5">Contact Intro Paragraph</label>
                    <textarea
                      rows={2}
                      value={cms.contact.description}
                      onChange={e =>
                        setCms(prev => ({ ...prev, contact: { ...prev.contact, description: e.target.value } }))
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Contact Form Heading</label>
                    <input
                      type="text"
                      value={cms.contact.enquiryTitle}
                      onChange={e =>
                        setCms(prev => ({ ...prev, contact: { ...prev.contact, enquiryTitle: e.target.value } }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-bold text-slate-700 block mb-1.5">Contact Form Intro</label>
                    <input
                      type="text"
                      value={cms.contact.enquiryBody}
                      onChange={e =>
                        setCms(prev => ({ ...prev, contact: { ...prev.contact, enquiryBody: e.target.value } }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>
              </div>

              {/* Giving Channels */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                      <HeartHandshake size={18} className="text-indigo-600" />
                      <span>Public Giving &amp; Stewardship (/give)</span>
                    </h3>
                    <p className="text-xs text-slate-500">
                      Publish official church-wide bank or mobile giving details verified by leadership.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addGivingChannel}
                    className="min-h-[38px] px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer self-start"
                  >
                    <Plus size={14} />
                    <span>Add Giving Channel</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Eyebrow</label>
                    <input
                      type="text"
                      value={cms.giving.eyebrow}
                      onChange={e =>
                        setCms(prev => ({ ...prev, giving: { ...prev.giving, eyebrow: e.target.value } }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Heading</label>
                    <input
                      type="text"
                      value={cms.giving.title}
                      onChange={e =>
                        setCms(prev => ({ ...prev, giving: { ...prev.giving, title: e.target.value } }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-bold text-slate-700 block mb-1">Introduction Copy</label>
                    <textarea
                      rows={2}
                      value={cms.giving.introText}
                      onChange={e =>
                        setCms(prev => ({ ...prev, giving: { ...prev.giving, introText: e.target.value } }))
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-bold text-slate-700 block mb-1">Verification Notice</label>
                    <input
                      type="text"
                      value={cms.giving.verifiedNotice}
                      onChange={e =>
                        setCms(prev => ({ ...prev, giving: { ...prev.giving, verifiedNotice: e.target.value } }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>

                {cms.giving.channels.length === 0 ? (
                  <div className="p-5 text-center rounded-xl bg-slate-50 border border-dashed border-slate-200 text-slate-500">
                    No giving channels published yet. Add a verified bank or mobile money channel above.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                    {cms.giving.channels.map((channel, idx) => (
                      <div key={channel.id} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-slate-500 tabular-nums">Channel #{idx + 1}</span>
                          <div className="flex items-center gap-3">
                            <label className="inline-flex items-center gap-1.5 font-bold text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={channel.is_published !== false}
                                onChange={e =>
                                  setCms(prev => ({
                                    ...prev,
                                    giving: {
                                      ...prev.giving,
                                      channels: prev.giving.channels.map(c =>
                                        c.id === channel.id ? { ...c, is_published: e.target.checked } : c
                                      )
                                    }
                                  }))
                                }
                              />
                              <span>Published</span>
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                setCms(prev => ({
                                  ...prev,
                                  giving: {
                                    ...prev.giving,
                                    channels: prev.giving.channels.filter(c => c.id !== channel.id)
                                  }
                                }))
                              }
                              className="text-rose-600 hover:text-rose-700 font-bold cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                        <input
                          type="text"
                          placeholder="Channel Title (e.g. Church Tithes & Offerings Bank Account)"
                          value={channel.title}
                          onChange={e =>
                            setCms(prev => ({
                              ...prev,
                              giving: {
                                ...prev.giving,
                                channels: prev.giving.channels.map(c =>
                                  c.id === channel.id ? { ...c, title: e.target.value } : c
                                )
                              }
                            }))
                          }
                          className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-bold"
                        />
                        <input
                          type="text"
                          placeholder="Account Name / Provider"
                          value={channel.account_label}
                          onChange={e =>
                            setCms(prev => ({
                              ...prev,
                              giving: {
                                ...prev.giving,
                                channels: prev.giving.channels.map(c =>
                                  c.id === channel.id ? { ...c, account_label: e.target.value } : c
                                )
                              }
                            }))
                          }
                          className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl"
                        />
                        <input
                          type="text"
                          placeholder="Account Number / Code"
                          value={channel.details}
                          onChange={e =>
                            setCms(prev => ({
                              ...prev,
                              giving: {
                                ...prev.giving,
                                channels: prev.giving.channels.map(c =>
                                  c.id === channel.id ? { ...c, details: e.target.value } : c
                                )
                              }
                            }))
                          }
                          className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-mono"
                        />
                        <input
                          type="text"
                          placeholder="Reference or giving instructions"
                          value={channel.instructions}
                          onChange={e =>
                            setCms(prev => ({
                              ...prev,
                              giving: {
                                ...prev.giving,
                                channels: prev.giving.channels.map(c =>
                                  c.id === channel.id ? { ...c, instructions: e.target.value } : c
                                )
                              }
                            }))
                          }
                          className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Sub-page Hero Intro Subtitles */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 text-xs">
                <div className="border-b border-slate-100 pb-3">
                  <h3 className="text-base font-black text-slate-900">Sub-Page Hero Subtitles</h3>
                  <p className="text-xs text-slate-500">
                    The introductory lead copy shown inside the dark navy banner at the top of each inner page.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {SUBPAGE_LABELS.map(({ key, label }) => (
                    <div key={key}>
                      <label className="font-bold text-slate-700 block mb-1.5">{label}</label>
                      <textarea
                        rows={2}
                        value={cms.pageSubtitles[key] ?? DEFAULT_PAGE_SUBTITLES[key]}
                        onChange={e =>
                          setCms(prev => ({
                            ...prev,
                            pageSubtitles: { ...prev.pageSubtitles, [key]: e.target.value }
                          }))
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* LEADER PROFILE MODAL */}
      {leaderModalOpen && leaderDraft && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-[110] overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cms-leader-modal-title"
          onClick={event => {
            if (event.target === event.currentTarget && !savingLeader) {
              setLeaderModalOpen(false);
              setLeaderDraft(null);
            }
          }}
        >
          <form
            onSubmit={e => void handleSaveLeaderModal(e)}
            className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 max-w-2xl w-full p-5 sm:p-6 shadow-2xl space-y-5 my-auto max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 id="cms-leader-modal-title" className="text-lg font-black text-slate-900">
                  {leaderDraft.id ? 'Edit Leadership Profile' : 'Add Leadership Profile'}
                </h3>
                <p className="text-xs text-slate-500">
                  Displayed on the /leadership monochrome circular portrait showcase and biography modal.
                </p>
              </div>
              <button
                type="button"
                disabled={savingLeader}
                onClick={() => {
                  setLeaderModalOpen(false);
                  setLeaderDraft(null);
                }}
                aria-label="Close modal"
                className="w-9 h-9 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1.5">Full Name &amp; Title *</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={leaderDraft.full_name}
                  onChange={e => setLeaderDraft(prev => (prev ? { ...prev, full_name: e.target.value } : null))}
                  placeholder="e.g. Bishop Samuel Mensah"
                  className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1.5">Leadership Role *</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={leaderDraft.role_title}
                  onChange={e => setLeaderDraft(prev => (prev ? { ...prev, role_title: e.target.value } : null))}
                  placeholder="e.g. General Overseer & Senior Pastor"
                  className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold text-slate-700 block mb-1.5">Ministry Focus</label>
                <input
                  type="text"
                  maxLength={180}
                  value={leaderDraft.ministry_focus}
                  onChange={e =>
                    setLeaderDraft(prev => (prev ? { ...prev, ministry_focus: e.target.value } : null))
                  }
                  placeholder="e.g. Spiritual Oversight & Biblical Teaching"
                  className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              {/* Portrait vs Crest Selector */}
              <div className="sm:col-span-2 p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-700">Card Visual Type</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setLeaderDraft(prev => (prev ? { ...prev, visualMode: 'portrait' } : null))
                      }
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border ${
                        leaderDraft.visualMode === 'portrait'
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      Studio Portrait Photo
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setLeaderDraft(prev => (prev ? { ...prev, visualMode: 'crest' } : null))
                      }
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border ${
                        leaderDraft.visualMode === 'crest'
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      Official Council Crest
                    </button>
                  </div>
                </div>

                {leaderDraft.visualMode === 'portrait' ? (
                  <div className="space-y-3">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                      <div className="w-20 h-20 rounded-full bg-white border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center text-slate-400">
                        {leaderDraft.portrait_url ? (
                          <img
                            src={leaderDraft.portrait_url}
                            alt="Leader portrait preview"
                            className="w-full h-full object-cover grayscale"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <Users size={24} />
                        )}
                      </div>
                      <div className="flex-1 w-full space-y-2">
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={leaderDraft.portrait_url}
                            onChange={e =>
                              setLeaderDraft(prev => (prev ? { ...prev, portrait_url: e.target.value } : null))
                            }
                            placeholder="https://... or upload portrait"
                            className="flex-1 min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-mono"
                          />
                          <input
                            ref={leaderImageInputRef}
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif"
                            onChange={e => void handleLeaderPortraitUpload(e)}
                            className="sr-only"
                          />
                          <button
                            type="button"
                            disabled={uploadingImageTarget === 'leader-portrait'}
                            onClick={() => leaderImageInputRef.current?.click()}
                            className="min-h-[38px] px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                          >
                            <Upload size={13} />
                            <span>
                              {uploadingImageTarget === 'leader-portrait' ? 'Processing...' : 'Upload Portrait'}
                            </span>
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {PRESET_LEADER_PORTRAITS.map((preset, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() =>
                                setLeaderDraft(prev => (prev ? { ...prev, portrait_url: preset.url } : null))
                              }
                              title={preset.label}
                              className={`w-9 h-9 rounded-full overflow-hidden border-2 cursor-pointer ${
                                leaderDraft.portrait_url === preset.url
                                  ? 'border-indigo-600'
                                  : 'border-white hover:border-slate-300'
                              }`}
                            >
                              <img
                                src={preset.url}
                                alt={preset.label}
                                className="w-full h-full object-cover grayscale"
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-3">
                    <label className="font-bold text-slate-700">Crest Icon:</label>
                    <select
                      value={leaderDraft.crest_kind}
                      onChange={e =>
                        setLeaderDraft(prev =>
                          prev ? { ...prev, crest_kind: e.target.value as 'presbytery' | 'council' } : null
                        )
                      }
                      className="min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-semibold"
                    >
                      <option value="presbytery">District Presbytery Crest</option>
                      <option value="council">Ministry Council Crest</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="font-bold text-slate-700 block mb-1.5">
                  Biography Paragraphs (separate paragraphs with a blank line)
                </label>
                <textarea
                  rows={5}
                  maxLength={8000}
                  value={leaderDraft.bio}
                  onChange={e => setLeaderDraft(prev => (prev ? { ...prev, bio: e.target.value } : null))}
                  placeholder="Write pastoral biography and ministry background..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1.5">Modal Action Button Label</label>
                <input
                  type="text"
                  maxLength={80}
                  value={leaderDraft.action_label}
                  onChange={e =>
                    setLeaderDraft(prev => (prev ? { ...prev, action_label: e.target.value } : null))
                  }
                  placeholder="Contact Pastoral Office"
                  className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1.5">Action Destination Route / URL</label>
                <select
                  value={
                    ACTION_ROUTE_PRESETS.some(opt => opt.value === leaderDraft.action_to)
                      ? leaderDraft.action_to
                      : '__custom__'
                  }
                  onChange={e => {
                    if (e.target.value !== '__custom__') {
                      setLeaderDraft(prev => (prev ? { ...prev, action_to: e.target.value } : null));
                    }
                  }}
                  className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold mb-2"
                >
                  {ACTION_ROUTE_PRESETS.map(opt => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                  {!ACTION_ROUTE_PRESETS.some(opt => opt.value === leaderDraft.action_to) && (
                    <option value="__custom__">Custom Path / URL</option>
                  )}
                </select>
                <input
                  type="text"
                  maxLength={300}
                  value={leaderDraft.action_to}
                  onChange={e => setLeaderDraft(prev => (prev ? { ...prev, action_to: e.target.value } : null))}
                  placeholder="/contact or mailto:..."
                  className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-mono"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1.5">Display Order</label>
                <input
                  type="number"
                  min={0}
                  value={leaderDraft.sort_order}
                  onChange={e =>
                    setLeaderDraft(prev => (prev ? { ...prev, sort_order: Number(e.target.value) || 0 } : null))
                  }
                  className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl tabular-nums font-bold"
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={leaderDraft.is_published}
                    onChange={e =>
                      setLeaderDraft(prev => (prev ? { ...prev, is_published: e.target.checked } : null))
                    }
                  />
                  <span>Published on public /leadership page</span>
                </label>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                disabled={savingLeader}
                onClick={() => {
                  setLeaderModalOpen(false);
                  setLeaderDraft(null);
                }}
                className="min-h-[42px] px-4 py-2 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingLeader}
                className="min-h-[42px] px-5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-xl text-xs font-black cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <Save size={14} />
                <span>{savingLeader ? 'Saving...' : 'Save Leadership Profile'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
