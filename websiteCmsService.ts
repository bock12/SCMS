import { supabase } from './supabaseClient';
import {
  isSupabaseMockMode,
  supabaseAuthEnabled,
  supabaseDataClient,
  supabaseMemberIntegrationEnabled
} from './supabaseIntegration';
import {
  DEFAULT_CHURCH_PROFILE,
  getChurchProfile,
  optimizeChurchLogoFile,
  sanitizeChurchLogoUrl,
  saveChurchProfile
} from './churchProfileService';
import type {
  PublicWebsiteCmsContent,
  PublicWebsiteGivingChannel,
  PublicWebsiteLeader,
  PublicWebsiteMediaItem,
  PublicWebsiteNewsItem,
  PublicWebsitePageKey
} from './types';
import seniorPastorPortrait from './src/assets/images/leader_senior_pastor_1796661386879.jpg';
import executivePastorPortrait from './src/assets/images/leader_executive_pastor_1796661388810.jpg';
import missionsDirectorPortrait from './src/assets/images/leader_missions_director_1796661387088.jpg';
import worshipDirectorPortrait from './src/assets/images/leader_worship_director_1796661387069.jpg';
import nextGenPastorPortrait from './src/assets/images/leader_nextgen_pastor_1796661388073.jpg';
import stewardshipDirectorPortrait from './src/assets/images/leader_stewardship_director_1796661387913.jpg';
import aboutChurchFellowshipImg from './src/assets/images/about_church_fellowship_1796851318118.jpg';

export const PUBLIC_WEBSITE_CMS_UPDATED_EVENT = 'public-website-cms-updated';

const MAX_CMS_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_CMS_IMAGE_DATA_URL_LENGTH = 900_000;
const ALLOWED_CMS_DATA_IMAGE_URL =
  /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/i;
const PUBLIC_AUDIO_STORAGE_BUCKET = 'scms-public-audio';
const MAX_CMS_AUDIO_UPLOAD_BYTES = 50 * 1024 * 1024;
const MAX_LOCAL_AUDIO_DATA_URL_LENGTH = 4_500_000;
const ALLOWED_CMS_DATA_AUDIO_URL =
  /^data:audio\/(mpeg|mp3|mp4|x-m4a|aac|wav|x-wav|ogg|opus|webm|flac);base64,[A-Za-z0-9+/]+={0,2}$/i;

export const PRESET_LEADER_PORTRAITS: Array<{ label: string; url: string }> = [
  { label: 'Senior Pastor Studio Portrait', url: seniorPastorPortrait },
  { label: 'Executive Pastor Studio Portrait', url: executivePastorPortrait },
  { label: 'Missions Director Studio Portrait', url: missionsDirectorPortrait },
  { label: 'Worship Director Studio Portrait', url: worshipDirectorPortrait },
  { label: 'Youth & Family Pastor Studio Portrait', url: nextGenPastorPortrait },
  { label: 'Stewardship Director Studio Portrait', url: stewardshipDirectorPortrait }
];

export const DEFAULT_PAGE_SUBTITLES: Record<PublicWebsitePageKey, string> = {
  '/about':
    'Learn about our church, its story, vision, mission and the beliefs that guide our fellowship.',
  '/leadership':
    'Meet the people serving Faith Healing Bible Church across central administration, districts and branches.',
  '/locations':
    'Our church is one family organised across districts and branches. Select a district to discover its branches, service information and directions.',
  '/ministries':
    'Discover social groups where members build friendships, encourage one another and grow together.',
  '/events':
    'Stay connected with worship services, conferences, programmes and activities across our districts and branches.',
  '/media':
    'Watch and listen to sermons, teachings, livestreams and other church media published by church leadership.',
  '/news':
    'Read official church news, updates and announcements approved for public sharing.',
  '/contact':
    'We welcome your questions, prayer requests and enquiries. Reach out to our church office below.',
  '/give':
    'Thank you for supporting the work of Faith Healing Bible Church through verified church giving channels.'
};

export const DEFAULT_SITE_LOGO_URL = '/faith-healing-bible-church-logo.svg';

export const DEFAULT_PUBLIC_WEBSITE_CMS: PublicWebsiteCmsContent = {
  siteBranding: {
    logoUrl: DEFAULT_SITE_LOGO_URL,
    brandTitle: 'FAITH HEALING',
    brandSubtitle: 'BIBLE CHURCH',
    syncWithChurchSettings: true
  },
  pageSubtitles: { ...DEFAULT_PAGE_SUBTITLES },
  homeHero: {
    eyebrow: 'FAITH • WORSHIP • FELLOWSHIP',
    titleLine1: 'Welcome to',
    titleHighlight: 'Faith Healing',
    titleLine2: 'Bible Church',
    description:
      "A place of faith, worship, fellowship and spiritual growth. Discover our church, connect with our community and grow together in God's Word.",
    backgroundImageUrl:
      'https://images.unsplash.com/photo-1507692049790-de58290a4334?auto=format&fit=crop&w=2000&q=90',
    primaryCtaLabel: 'Discover Our Church',
    secondaryCtaLabel: 'Find a Branch',
    bottomNote: 'One church. United in faith. Growing together.',
    badgeTop: 'Rooted in the Word',
    badgeBottom: 'Guided by Faith'
  },
  homeWelcome: {
    eyebrow: 'YOU ARE WELCOME HERE',
    headingLine1: 'There is a place',
    headingLine2: 'for you',
    headingHighlight: 'here.',
    paragraphs: [
      'Whether you are visiting for the first time, looking for a church home, or seeking to grow deeper in faith, we invite you to be part of our church family.',
      'Come worship with us, connect with our community and discover opportunities to serve.'
    ],
    imageUrl:
      'https://images.unsplash.com/photo-1438232992991-995b7058bbb3?auto=format&fit=crop&w=1000&q=85',
    imageCaption: 'A community of faith',
    ctaLabel: 'Get to know our church'
  },
  homeWorship: {
    eyebrow: 'WORSHIP WITH US',
    headingLine1: 'Faith grows stronger',
    headingLine2: 'when we grow',
    headingHighlight: 'together.',
    description:
      "Join us for worship, prayer, fellowship and the teaching of God's Word. Find a church branch and explore its service information.",
    ctaLabel: 'Find a location',
    cardTitle: 'Plan your visit',
    cardDescription:
      'Explore our districts and branches for verified service times, addresses and directions.',
    cardLinkLabel: 'Explore locations'
  },
  homeCta: {
    eyebrow: 'TAKE YOUR NEXT STEP',
    headingLine1: 'We would love to',
    headingLine2: 'connect with you.',
    description: 'Have a question, need prayer or want to learn more about the church?',
    primaryButtonLabel: 'Get in touch',
    secondaryLinkLabel: 'Find a church branch'
  },
  about: {
    eyebrow: 'WHO WE ARE',
    title: 'A church rooted in faith',
    history:
      "Faith Healing Bible Church is a Christ-centred church family committed to sharing the message of Jesus Christ, growing in the knowledge of God's Word and serving people with compassion. Our story is one of faith, prayer, worship and a desire to see lives strengthened through the Gospel.\n\nAs one church family across districts and branches, we seek to remain united in purpose while serving communities through local congregations.",
    imageUrl: aboutChurchFellowshipImg,
    imageCaption: 'United in worship & fellowship',
    vision:
      'To be a growing, Christ-centred church family whose faith, love and service bring hope to individuals, families and communities.',
    mission:
      'To proclaim the Gospel of Jesus Christ, nurture believers through the teaching of Scripture and prayer, build a caring community of fellowship, and equip members to serve God and their neighbours.',
    values: [
      {
        id: 'val-1',
        title: 'Christ at the centre',
        description: 'We look to Jesus Christ as the foundation of our faith and the example for our lives.'
      },
      {
        id: 'val-2',
        title: 'Biblical teaching',
        description: 'We value the Word of God as our guide for faith, character and daily living.'
      },
      {
        id: 'val-3',
        title: 'Prayer and worship',
        description: 'We make room for prayer, sincere worship and dependence on God.'
      },
      {
        id: 'val-4',
        title: 'Love and fellowship',
        description: 'We welcome, encourage and care for one another as one church family.'
      },
      {
        id: 'val-5',
        title: 'Service and compassion',
        description: 'We use our gifts to serve the church, support those in need and strengthen our communities.'
      },
      {
        id: 'val-6',
        title: 'Unity and stewardship',
        description: 'We work together across districts and branches and responsibly steward what God has entrusted to us.'
      }
    ]
  },
  leadershipSection: {
    eyebrow: 'LEADERSHIP',
    lead: "We're led by a team devoted to faithful teaching, pastoral care, and equipping every branch to thrive in Christ."
  },
  socialGroupsSection: {
    eyebrow: 'GROW IN CHRIST TOGETHER',
    title: 'Find your community',
    lead: 'Faith grows through friendship, encouragement and sharing life together. Explore our active social fellowships—managed directly with local branch leaders so schedules and group details stay current.',
    showCategoryFilter: true,
    showBranchInfo: true,
    showMeetingSchedule: true,
    joinCtaTitle: 'Ready to belong to a fellowship?',
    joinCtaBody: 'Sign in to the SCMS member portal to request membership in a branch social group, view gathering reminders, or connect with the group coordinator.',
    joinCtaButtonLabel: 'Open Member Portal'
  },
  locationsSection: {
    eyebrow: 'ONE CHURCH • UNITED IN FAITH',
    title: 'Districts & Branches',
    lead: 'Our church is one family organised into districts, with each district bringing together local congregations. Search by city or district to view verified addresses, public service times, and directions.',
    standaloneHeading: 'Central & Standalone Congregations',
    standaloneSubtext: 'Additional congregations serving communities directly under central church administration.',
    showSearchFilter: true,
    showServiceTimes: true,
    showDirectoryMetrics: false,
    visitCtaTitle: 'Planning your first Sunday visit?',
    visitCtaBody: 'Have questions about accessibility, children’s ministry, or connecting with a local pastor before arriving? Our church office is happy to welcome you.',
    visitCtaButtonLabel: 'Contact Church Office'
  },
  eventsSection: {
    eyebrow: 'CHURCH LIFE',
    title: 'Upcoming events',
    lead: 'Explore General Church conferences and retreats, District combined programmes, and local Branch services across Faith Healing Bible Church.',
    showDirectoryMetrics: false,
    showFilters: true,
    showRecurrenceInfo: true,
    showRegistrationInfo: true,
    ctaTitle: 'Want personalised branch and district reminders?',
    ctaBody: 'Sign in to the SCMS Member Portal to RSVP for conferences, view your branch calendar, and receive service schedule alerts.',
    ctaButtonLabel: 'Open Member Calendar'
  },
  mediaSection: {
    eyebrow: 'WATCH & LISTEN',
    title: 'Live & On-Demand Media Centre',
    lead: 'Join our live worship broadcasts directly on the website, preview upcoming scheduled services, and revisit recorded sermons, audio messages, and Bible study guides.',
    liveScope: 'all_branches',
    showLiveSection: true,
    showUpcomingBroadcasts: true,
    showRecentSermons: true,
    showAudioResources: true,
    enableShareButton: true,
    enableLiveChat: true,
    enablePrayerRequests: true,
    offlineStandbyNote:
      'No branch broadcast is live right now. Join us at our next scheduled service time or watch recent sermons below.',
    ctaTitle: 'Join interactive sanctuary fellowship',
    ctaBody:
      'Sign in to the SCMS Portal for live service chat, prayer requests, interactive stage ministry, and member-only fellowships.',
    ctaButtonLabel: 'Open Sanctuary Portal'
  },
  mediaItems: [],
  newsItems: [],
  contact: {
    eyebrow: 'WE WOULD LOVE TO HEAR FROM YOU',
    title: "Let's connect",
    description:
      'Whether you are seeking prayer, planning your first visit, or looking to connect with a branch pastor, our church office is glad to hear from you.',
    email: 'office@faithhealingbiblechurch.org',
    phone: '+232 76 000 000',
    officeAddress: 'Faith Healing Bible Church Central Office',
    officeHours: 'Monday – Friday · 9:00 AM – 4:00 PM',
    enquiryTitle: 'Send us a message',
    enquiryBody:
      'Have a question, prayer need, or plan to visit soon? Complete this form and our church office or branch pastor will reply.'
  },
  giving: {
    eyebrow: 'STEWARDSHIP & GENEROSITY',
    title: 'Support the work of the ministry',
    introText:
      'Your faithful tithes, offerings, and missions support enable worship, discipleship, and compassionate outreach across all Faith Healing Bible Church branches.',
    verifiedNotice:
      'For your safety, only use verified giving channels published here by Faith Healing Bible Church leadership.',
    channels: []
  },
  footerTagline: "A place of faith, worship, fellowship and spiritual growth. Growing together in God's Word.",
  footerOfficeNote: 'Official contact details and service schedules are managed by church leadership.'
};

export const DEFAULT_PUBLIC_WEBSITE_LEADERS: PublicWebsiteLeader[] = [
  {
    id: '11111111-1111-4111-8111-111111111101',
    full_name: 'Bishop Samuel Mensah',
    role_title: 'General Overseer & Senior Pastor',
    ministry_focus: 'Spiritual Oversight & Biblical Teaching',
    bio: [
      'Bishop Samuel Mensah serves as General Overseer and Senior Pastor of Faith Healing Bible Church, guiding the spiritual direction, doctrinal integrity, and pastoral care of the congregation across every district and branch.',
      'Over more than two decades of ministry, he has championed expository Scripture teaching, sustained corporate prayer, and leadership development that equips local congregations to serve their neighbourhoods with compassion.',
      'Working closely with district elders and branch pastors, he oversees annual church convocations, ordination training, and unified mission initiatives across the church family.'
    ].join('\n\n'),
    portrait_url: seniorPastorPortrait,
    crest_kind: null,
    action_label: 'Contact Pastoral Office',
    action_to: '/contact',
    sort_order: 1,
    is_published: true
  },
  {
    id: '11111111-1111-4111-8111-111111111102',
    full_name: 'Pastor Grace Osei',
    role_title: 'Executive Pastor',
    ministry_focus: 'Church Administration & Branch Alignment',
    bio: [
      'Pastor Grace Osei oversees church-wide ministry coordination, staff and volunteer alignment, and operational stewardship across Faith Healing Bible Church campuses.',
      'Prior to stepping into executive pastoral leadership, she directed congregation care and leadership formation programmes, strengthening communication between central administration and local branch teams.',
      'Her ministry focuses on helping every local church branch operate with clarity, warmth, and spiritual purpose so members can thrive and serve well.'
    ].join('\n\n'),
    portrait_url: executivePastorPortrait,
    crest_kind: null,
    action_label: 'Connect with Ministry',
    action_to: '/contact',
    sort_order: 2,
    is_published: true
  },
  {
    id: '11111111-1111-4111-8111-111111111103',
    full_name: 'Rev. Daniel Thompson',
    role_title: 'Director of Missions & Outreach',
    ministry_focus: 'Evangelism, Church Planting & Community Care',
    bio: [
      'Rev. Daniel Thompson leads Faith Healing Bible Church’s evangelism, church planting partnerships, and regional outreach initiatives across our districts.',
      'He collaborates with local outreach coordinators to equip believers for personal witness, compassionate neighbourhood service, and establishing healthy new congregations.',
      'His work bridges local branch initiatives with broader regional missions, ensuring new believers are rooted in discipleship and supportive church community.'
    ].join('\n\n'),
    portrait_url: missionsDirectorPortrait,
    crest_kind: null,
    action_label: 'Explore Locations',
    action_to: '/locations',
    sort_order: 3,
    is_published: true
  },
  {
    id: '11111111-1111-4111-8111-111111111104',
    full_name: 'Minister Abigail Adeyemi',
    role_title: 'Director of Worship & Creative Arts',
    ministry_focus: 'Liturgical Worship, Choir & Broadcast Media',
    bio: [
      'Minister Abigail Adeyemi leads the worship, choir, and creative production ministries across Faith Healing Bible Church, shaping Christ-centred worship services in person and online.',
      'With a background in choral arrangement and pastoral liturgy, she mentors musicians, worship leaders, and media volunteers across branches to foster authentic, reverent congregational praise.',
      'She also oversees broadcast worship standards and special conference gatherings throughout the church calendar.'
    ].join('\n\n'),
    portrait_url: worshipDirectorPortrait,
    crest_kind: null,
    action_label: 'Watch & Listen',
    action_to: '/media',
    sort_order: 4,
    is_published: true
  },
  {
    id: '11111111-1111-4111-8111-111111111105',
    full_name: 'Pastor Nathan Cole',
    role_title: 'Youth & Family Pastor',
    ministry_focus: 'Next Generation Discipleship & Families',
    bio: [
      'Pastor Nathan Cole directs youth, young adult, and family discipleship across Faith Healing Bible Church, building welcoming spaces where children and students encounter Scripture and mentorship.',
      'He partners closely with parents, youth leaders, and branch fellowship coordinators to run weekly Bible studies, annual youth camps, and leadership mentoring cohorts.',
      'His passion is seeing the next generation deeply grounded in Christian character, prayer, and active service within their local branches.'
    ].join('\n\n'),
    portrait_url: nextGenPastorPortrait,
    crest_kind: null,
    action_label: 'View Upcoming Events',
    action_to: '/events',
    sort_order: 5,
    is_published: true
  },
  {
    id: '11111111-1111-4111-8111-111111111106',
    full_name: 'Elder Miriam Boateng',
    role_title: 'Director of Stewardship & Finance',
    ministry_focus: 'Governance, Treasury & Accountability',
    bio: [
      'Elder Miriam Boateng oversees financial governance, transparent resource stewardship, and welfare accountability across Faith Healing Bible Church.',
      'Bringing years of institutional finance and non-profit governance experience, she supports branch treasurers and ministry heads with clear budgeting, audit readiness, and benevolent fund oversight.',
      'She works alongside the pastoral council to ensure church resources faithfully sustain ministry growth, outreach, and member support.'
    ].join('\n\n'),
    portrait_url: stewardshipDirectorPortrait,
    crest_kind: null,
    action_label: 'Giving & Stewardship',
    action_to: '/give',
    sort_order: 6,
    is_published: true
  },
  {
    id: '11111111-1111-4111-8111-111111111107',
    full_name: 'District Presbytery',
    role_title: 'Regional Elders & Oversight Council',
    ministry_focus: 'District Governance & Pastoral Care',
    bio: [
      'The District Presbytery brings together seasoned pastors and ordained elders who provide spiritual covering, counsel, and pastoral support to branches within each district.',
      'Working in unity with the Senior Pastor, district overseers visit local congregations, strengthen branch leadership teams, and guide regional fellowship and prayer gatherings.',
      'This collaborative structure keeps every congregation connected to one shared faith, mutual accountability, and pastoral care.'
    ].join('\n\n'),
    portrait_url: null,
    crest_kind: 'presbytery',
    action_label: 'View Districts & Branches',
    action_to: '/locations',
    sort_order: 7,
    is_published: true
  },
  {
    id: '11111111-1111-4111-8111-111111111108',
    full_name: 'Branch & Ministry Council',
    role_title: 'Local Pastors, Deacons & Department Leads',
    ministry_focus: 'Local Congregation & Social Fellowships',
    bio: [
      'Across every Faith Healing Bible Church branch, local pastors, deacons, and ministry coordinators serve members week by week through teaching, hospitality, welfare, and fellowship groups.',
      'Department leaders equip members to discover and exercise their spiritual gifts across worship, ushering, prayer, outreach, and community support.',
      'Together, these faithful servants embody the daily life, care, and unity of the church family.'
    ].join('\n\n'),
    portrait_url: null,
    crest_kind: 'council',
    action_label: 'Explore Social Groups',
    action_to: '/ministries',
    sort_order: 8,
    is_published: true
  }
];

function getCmsReadClient(): any {
  if (supabaseMemberIntegrationEnabled && supabaseDataClient) return supabaseDataClient;
  return supabase;
}

function getCmsWriteClient(): any {
  if (!supabaseMemberIntegrationEnabled) return supabase;
  if (!supabaseAuthEnabled) {
    throw new Error('Website CMS changes require an active Supabase Auth session.');
  }
  if (!supabaseDataClient) {
    throw new Error('Supabase is enabled but its URL or publishable key is missing.');
  }
  return supabaseDataClient;
}

export function sanitizeCmsImageUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed.slice(0, 2048);
  const compact = trimmed.replace(/\s+/g, '');
  if (ALLOWED_CMS_DATA_IMAGE_URL.test(compact) && compact.length <= 1_400_000) {
    return compact;
  }
  return '';
}

export function sanitizeCmsLogoUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) {
    return trimmed.startsWith('//') ? '' : trimmed.slice(0, 2048);
  }
  if (/^https?:\/\//i.test(trimmed)) return trimmed.slice(0, 2048);
  const sanitizedLogo = sanitizeChurchLogoUrl(trimmed);
  if (sanitizedLogo && sanitizedLogo.length <= 1_400_000) {
    return sanitizedLogo;
  }
  return '';
}

export async function optimizeCmsLogoFile(
  file: File
): Promise<{ dataUrl: string; byteLength: number }> {
  const { dataUrl, byteLength } = await optimizeChurchLogoFile(file);
  return { dataUrl, byteLength };
}

export function sanitizeCmsLinkUrl(value: unknown, fallback = '/contact'): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed.slice(0, 300);
  if (/^(https?:\/\/|mailto:|tel:)/i.test(trimmed)) return trimmed.slice(0, 500);
  return fallback;
}

export function sanitizeCmsMediaUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed.slice(0, 500);
  if (/^https?:\/\//i.test(trimmed)) return trimmed.slice(0, 2048);
  const compact = trimmed.replace(/\s+/g, '');
  if (ALLOWED_CMS_DATA_AUDIO_URL.test(compact) && compact.length <= MAX_LOCAL_AUDIO_DATA_URL_LENGTH) {
    return compact;
  }
  return '';
}

function formatAudioDurationSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

async function probeAudioDurationLabel(file: File): Promise<string> {
  if (typeof Audio === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return '';
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const durationSecs = await new Promise<number>(resolve => {
      const audio = new Audio();
      const timer = globalThis.setTimeout(() => resolve(0), 2500);
      audio.preload = 'metadata';
      audio.onloadedmetadata = () => {
        globalThis.clearTimeout(timer);
        resolve(Number.isFinite(audio.duration) ? audio.duration : 0);
      };
      audio.onerror = () => {
        globalThis.clearTimeout(timer);
        resolve(0);
      };
      audio.src = objectUrl;
    });
    return formatAudioDurationSeconds(durationSecs);
  } catch {
    return '';
  } finally {
    if (typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export async function uploadCmsAudioFile(
  file: File
): Promise<{ url: string; duration: string; fileSizeBytes: number; storageMode: 'supabase' | 'local' }> {
  const mime = (file.type || '').toLowerCase();
  const fileName = (file.name || '').toLowerCase();
  const isAudio =
    mime.startsWith('audio/') || /\.(mp3|m4a|aac|wav|ogg|opus|flac|webm)$/i.test(fileName);
  if (!isAudio) {
    throw new Error('Please choose a valid MP3, M4A, WAV, OGG, AAC, or FLAC audio file.');
  }
  if (file.size <= 0) {
    throw new Error('The selected audio file appears to be empty.');
  }
  if (file.size > MAX_CMS_AUDIO_UPLOAD_BYTES) {
    throw new Error('Audio file must be smaller than 50 MB.');
  }

  const duration = await probeAudioDurationLabel(file);

  if (supabaseAuthEnabled && supabaseDataClient) {
    const sessionRes = await supabaseDataClient.auth.getSession();
    if (!sessionRes.data?.session) {
      throw new Error('Sign in with an authorized account to upload sermon audio to church storage.');
    }
    const safeExt = (fileName.match(/\.([a-z0-9]{2,5})$/i)?.[1] || 'mp3').toLowerCase();
    const objectPath = `sermons/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${safeExt}`;
    const uploadRes = await supabaseDataClient.storage
      .from(PUBLIC_AUDIO_STORAGE_BUCKET)
      .upload(objectPath, file, {
        contentType: mime || 'audio/mpeg',
        upsert: false
      });
    if (uploadRes.error) {
      throw new Error(uploadRes.error.message || 'Unable to upload audio file to church storage.');
    }
    const { data: urlData } = supabaseDataClient.storage
      .from(PUBLIC_AUDIO_STORAGE_BUCKET)
      .getPublicUrl(objectPath);
    const publicUrl = sanitizeCmsMediaUrl(urlData?.publicUrl || '');
    if (!publicUrl) {
      throw new Error('Audio uploaded, but its public playback URL could not be resolved.');
    }
    return {
      url: publicUrl,
      duration,
      fileSizeBytes: file.size,
      storageMode: 'supabase'
    };
  }

  if (!isSupabaseMockMode) {
    throw new Error('Supabase is not configured. Configure the database connection before uploading sermon audio.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('Unable to read audio file.'));
    reader.onerror = () => reject(new Error('Unable to read audio file.'));
    reader.readAsDataURL(file);
  });

  const normalizedMime = mime && mime.startsWith('audio/') ? mime : 'audio/mpeg';
  const normalizedDataUrl = rawDataUrl.startsWith('data:audio/')
    ? rawDataUrl
    : rawDataUrl.replace(/^data:[^;]*;/i, `data:${normalizedMime};`);
  const sanitized = sanitizeCmsMediaUrl(normalizedDataUrl);
  if (!sanitized) {
    throw new Error(
      'Audio file exceeds local demo storage limit (~3 MB). In production, files up to 50 MB upload to church cloud storage, or paste an external HTTPS audio URL.'
    );
  }
  return {
    url: sanitized,
    duration,
    fileSizeBytes: file.size,
    storageMode: 'local'
  };
}

export async function optimizeCmsImageFile(
  file: File,
  maxDimension = 760
): Promise<{ dataUrl: string; byteLength: number }> {
  const mime = (file.type || '').toLowerCase();
  const fileName = (file.name || '').toLowerCase();
  const isImage = mime.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(fileName);
  if (!isImage) {
    throw new Error('Please choose a valid JPG, PNG, WEBP, or GIF image.');
  }
  if (file.size > MAX_CMS_IMAGE_UPLOAD_BYTES) {
    throw new Error('Image file must be smaller than 10MB.');
  }

  if (typeof Image !== 'undefined' && typeof document !== 'undefined') {
    let objectUrl: string | null = null;
    try {
      const hasObjectUrl = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
      const src = hasObjectUrl
        ? (objectUrl = URL.createObjectURL(file))
        : await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () =>
              typeof reader.result === 'string'
                ? resolve(reader.result)
                : reject(new Error('Unable to read image file.'));
            reader.onerror = () => reject(new Error('Unable to read image file.'));
            reader.readAsDataURL(file);
          });

      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('Unable to decode the selected image.'));
        image.src = src;
      });

      for (const dim of [maxDimension, 560, 420]) {
        const scale = Math.min(1, dim / Math.max(img.naturalWidth || dim, img.naturalHeight || dim, 1));
        const width = Math.max(1, Math.round((img.naturalWidth || dim) * scale));
        const height = Math.max(1, Math.round((img.naturalHeight || dim) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) break;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);

        const webp = canvas.toDataURL('image/webp', 0.84);
        if (webp.startsWith('data:image/webp') && webp.length <= MAX_CMS_IMAGE_DATA_URL_LENGTH) {
          return { dataUrl: webp, byteLength: webp.length };
        }
        const jpeg = canvas.toDataURL('image/jpeg', 0.82);
        if (jpeg.startsWith('data:image/jpeg') && jpeg.length <= MAX_CMS_IMAGE_DATA_URL_LENGTH) {
          return { dataUrl: jpeg, byteLength: jpeg.length };
        }
      }
    } finally {
      if (objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(objectUrl);
      }
    }
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('Unable to read image file.'));
    reader.onerror = () => reject(new Error('Unable to read image file.'));
    reader.readAsDataURL(file);
  });

  const sanitized = sanitizeCmsImageUrl(rawDataUrl);
  if (!sanitized || sanitized.length > MAX_CMS_IMAGE_DATA_URL_LENGTH) {
    throw new Error('The image is too large. Try a smaller JPG, PNG, or WEBP file.');
  }
  return { dataUrl: sanitized, byteLength: sanitized.length };
}

function sanitizeMediaItems(items: unknown): PublicWebsiteMediaItem[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter(item => item && typeof item === 'object')
    .map((item: any, idx: number) => {
      const mediaType = (['video', 'audio', 'sermon_notes'].includes(item.media_type)
        ? item.media_type
        : 'video') as PublicWebsiteMediaItem['media_type'];
      const cleanedUrl =
        mediaType === 'audio'
          ? sanitizeCmsMediaUrl(item.media_url)
          : sanitizeCmsLinkUrl(item.media_url, '');
      const duration = typeof item.duration === 'string' ? item.duration.trim().slice(0, 24) : '';
      const rawSize = Number(item.file_size_bytes);
      const fileSizeBytes = Number.isFinite(rawSize) && rawSize > 0 ? Math.round(rawSize) : undefined;
      return {
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `media-${idx + 1}`,
        title: String(item.title || '').trim(),
        speaker: String(item.speaker || '').trim(),
        series: String(item.series || '').trim(),
        published_date: String(item.published_date || '').trim(),
        media_type: mediaType,
        media_url: cleanedUrl,
        thumbnail_url: sanitizeCmsImageUrl(item.thumbnail_url),
        summary: String(item.summary || '').trim(),
        ...(duration ? { duration } : {}),
        ...(fileSizeBytes ? { file_size_bytes: fileSizeBytes } : {}),
        is_published: item.is_published !== false
      };
    })
    .filter(item => item.title.length > 0);
}

function sanitizeNewsItems(items: unknown): PublicWebsiteNewsItem[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter(item => item && typeof item === 'object')
    .map((item: any, idx: number) => ({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `news-${idx + 1}`,
      title: String(item.title || '').trim(),
      category: String(item.category || 'Announcement').trim(),
      published_date: String(item.published_date || '').trim(),
      summary: String(item.summary || '').trim(),
      body: String(item.body || '').trim(),
      image_url: sanitizeCmsImageUrl(item.image_url) || undefined,
      views_count:
        typeof item.views_count === 'number' && Number.isFinite(item.views_count) && item.views_count >= 0
          ? Math.floor(item.views_count)
          : undefined,
      is_published: item.is_published !== false
    }))
    .filter(item => item.title.length > 0);
}

function sanitizeGivingChannels(items: unknown): PublicWebsiteGivingChannel[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter(item => item && typeof item === 'object')
    .map((item: any, idx: number) => ({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `give-${idx + 1}`,
      title: String(item.title || '').trim(),
      account_label: String(item.account_label || '').trim(),
      details: String(item.details || '').trim(),
      instructions: String(item.instructions || '').trim(),
      is_published: item.is_published !== false
    }))
    .filter(item => item.title.length > 0);
}

export function mergePublicWebsiteCmsWithDefaults(
  raw: Partial<PublicWebsiteCmsContent> | null | undefined
): PublicWebsiteCmsContent {
  const input = raw && typeof raw === 'object' ? raw : {};
  const rawBrand = input.siteBranding && typeof input.siteBranding === 'object' ? input.siteBranding : undefined;
  return {
    siteBranding: {
      ...DEFAULT_PUBLIC_WEBSITE_CMS.siteBranding,
      ...(rawBrand || {}),
      logoUrl:
        sanitizeCmsLogoUrl(rawBrand?.logoUrl) ||
        DEFAULT_PUBLIC_WEBSITE_CMS.siteBranding.logoUrl,
      brandTitle:
        typeof rawBrand?.brandTitle === 'string' && rawBrand.brandTitle.trim()
          ? rawBrand.brandTitle.trim()
          : DEFAULT_PUBLIC_WEBSITE_CMS.siteBranding.brandTitle,
      brandSubtitle:
        typeof rawBrand?.brandSubtitle === 'string' && rawBrand.brandSubtitle.trim()
          ? rawBrand.brandSubtitle.trim()
          : DEFAULT_PUBLIC_WEBSITE_CMS.siteBranding.brandSubtitle,
      syncWithChurchSettings: rawBrand?.syncWithChurchSettings !== false
    },
    pageSubtitles: {
      ...DEFAULT_PAGE_SUBTITLES,
      ...(input.pageSubtitles && typeof input.pageSubtitles === 'object' ? input.pageSubtitles : {})
    },
    homeHero: {
      ...DEFAULT_PUBLIC_WEBSITE_CMS.homeHero,
      ...(input.homeHero || {}),
      backgroundImageUrl:
        sanitizeCmsImageUrl(input.homeHero?.backgroundImageUrl) ||
        DEFAULT_PUBLIC_WEBSITE_CMS.homeHero.backgroundImageUrl
    },
    homeWelcome: {
      ...DEFAULT_PUBLIC_WEBSITE_CMS.homeWelcome,
      ...(input.homeWelcome || {}),
      paragraphs:
        Array.isArray(input.homeWelcome?.paragraphs) && input.homeWelcome.paragraphs.length > 0
          ? input.homeWelcome.paragraphs.map(p => String(p || '').trim()).filter(Boolean)
          : [...DEFAULT_PUBLIC_WEBSITE_CMS.homeWelcome.paragraphs],
      imageUrl:
        sanitizeCmsImageUrl(input.homeWelcome?.imageUrl) ||
        DEFAULT_PUBLIC_WEBSITE_CMS.homeWelcome.imageUrl
    },
    homeWorship: {
      ...DEFAULT_PUBLIC_WEBSITE_CMS.homeWorship,
      ...(input.homeWorship || {})
    },
    homeCta: {
      ...DEFAULT_PUBLIC_WEBSITE_CMS.homeCta,
      ...(input.homeCta || {})
    },
    about: {
      ...DEFAULT_PUBLIC_WEBSITE_CMS.about,
      ...(input.about || {}),
      imageUrl:
        sanitizeCmsImageUrl(input.about?.imageUrl) ||
        DEFAULT_PUBLIC_WEBSITE_CMS.about.imageUrl,
      imageCaption:
        typeof input.about?.imageCaption === 'string'
          ? input.about.imageCaption.trim()
          : DEFAULT_PUBLIC_WEBSITE_CMS.about.imageCaption,
      values:
        Array.isArray(input.about?.values) && input.about.values.length > 0
          ? input.about.values
              .map((val, idx) => ({
                id: typeof val?.id === 'string' && val.id ? val.id : `val-${idx + 1}`,
                title: String(val?.title || '').trim(),
                description: String(val?.description || '').trim()
              }))
              .filter(val => val.title.length > 0)
          : DEFAULT_PUBLIC_WEBSITE_CMS.about.values.map(val => ({ ...val }))
    },
    leadershipSection: {
      ...DEFAULT_PUBLIC_WEBSITE_CMS.leadershipSection,
      ...(input.leadershipSection || {})
    },
    socialGroupsSection: {
      ...DEFAULT_PUBLIC_WEBSITE_CMS.socialGroupsSection,
      ...(input.socialGroupsSection && typeof input.socialGroupsSection === 'object'
        ? input.socialGroupsSection
        : {}),
      showCategoryFilter: input.socialGroupsSection?.showCategoryFilter !== false,
      showBranchInfo: input.socialGroupsSection?.showBranchInfo !== false,
      showMeetingSchedule: input.socialGroupsSection?.showMeetingSchedule !== false
    },
    locationsSection: {
      ...DEFAULT_PUBLIC_WEBSITE_CMS.locationsSection,
      ...(input.locationsSection && typeof input.locationsSection === 'object'
        ? input.locationsSection
        : {}),
      heroImageUrl: sanitizeCmsImageUrl(input.locationsSection?.heroImageUrl) || undefined,
      showSearchFilter: input.locationsSection?.showSearchFilter !== false,
      showServiceTimes: input.locationsSection?.showServiceTimes !== false,
      showDirectoryMetrics: input.locationsSection?.showDirectoryMetrics !== false
    },
    eventsSection: {
      ...DEFAULT_PUBLIC_WEBSITE_CMS.eventsSection,
      ...(input.eventsSection && typeof input.eventsSection === 'object'
        ? input.eventsSection
        : {}),
      showDirectoryMetrics: input.eventsSection?.showDirectoryMetrics !== false,
      showFilters: input.eventsSection?.showFilters !== false,
      showRecurrenceInfo: input.eventsSection?.showRecurrenceInfo !== false,
      showRegistrationInfo: input.eventsSection?.showRegistrationInfo !== false
    },
    mediaSection: {
      ...DEFAULT_PUBLIC_WEBSITE_CMS.mediaSection,
      ...(input.mediaSection && typeof input.mediaSection === 'object'
        ? input.mediaSection
        : {}),
      liveScope:
        input.mediaSection?.liveScope === 'main_branch_only'
          ? 'main_branch_only'
          : 'all_branches',
      showLiveSection: input.mediaSection?.showLiveSection !== false,
      showUpcomingBroadcasts: input.mediaSection?.showUpcomingBroadcasts !== false,
      showRecentSermons: input.mediaSection?.showRecentSermons !== false,
      showAudioResources: input.mediaSection?.showAudioResources !== false,
      enableShareButton: input.mediaSection?.enableShareButton !== false,
      enableLiveChat: input.mediaSection?.enableLiveChat !== false,
      enablePrayerRequests: input.mediaSection?.enablePrayerRequests !== false
    },
    mediaItems: sanitizeMediaItems(input.mediaItems),
    newsItems: sanitizeNewsItems(input.newsItems),
    contact: (() => {
      const mergedContact = {
        ...DEFAULT_PUBLIC_WEBSITE_CMS.contact,
        ...(input.contact || {})
      };
      const rawTitle = String(mergedContact.enquiryTitle || '').trim();
      const rawBody = String(mergedContact.enquiryBody || '').trim();
      const isLegacyTitle = rawTitle === 'Church office & member portal' || rawTitle.length === 0;
      const isLegacyBody =
        rawBody ===
          'Church members can also sign in to the SCMS Portal for branch updates, events, giving records, and ministry coordination.' ||
        rawBody.length === 0;
      return {
        ...mergedContact,
        enquiryTitle: isLegacyTitle ? DEFAULT_PUBLIC_WEBSITE_CMS.contact.enquiryTitle : rawTitle,
        enquiryBody: isLegacyBody ? DEFAULT_PUBLIC_WEBSITE_CMS.contact.enquiryBody : rawBody
      };
    })(),
    giving: {
      ...DEFAULT_PUBLIC_WEBSITE_CMS.giving,
      ...(input.giving || {}),
      channels: sanitizeGivingChannels(input.giving?.channels)
    },
    footerTagline:
      typeof input.footerTagline === 'string' && input.footerTagline.trim()
        ? input.footerTagline.trim()
        : DEFAULT_PUBLIC_WEBSITE_CMS.footerTagline,
    footerOfficeNote:
      typeof input.footerOfficeNote === 'string' && input.footerOfficeNote.trim()
        ? input.footerOfficeNote.trim()
        : DEFAULT_PUBLIC_WEBSITE_CMS.footerOfficeNote,
    updated_at: input.updated_at
  };
}

export async function loadPublicWebsiteCmsState(options?: {
  includeUnpublished?: boolean;
}): Promise<{
  content: PublicWebsiteCmsContent;
  leaders: PublicWebsiteLeader[];
  source: 'database' | 'defaults';
  leadersSource: 'database' | 'defaults';
}> {
  const client = getCmsReadClient();
  const includeUnpublished = Boolean(options?.includeUnpublished);

  const [cmsRes, leadersRes] = await Promise.all([
    client.from('public_website_cms').select('*').eq('id', 1),
    client
      .from('public_website_leaders')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true })
  ]);

  const cmsRow = Array.isArray(cmsRes.data) ? cmsRes.data[0] : cmsRes.data;
  const content = mergePublicWebsiteCmsWithDefaults(
    cmsRow?.content
      ? { ...(cmsRow.content as Partial<PublicWebsiteCmsContent>), updated_at: cmsRow.updated_at }
      : undefined
  );

  const rawLeaders = Array.isArray(leadersRes.data)
    ? (leadersRes.data as PublicWebsiteLeader[])
    : [];

  const hasDatabaseLeaders = !leadersRes.error && rawLeaders.length > 0;
  const baseLeaders = hasDatabaseLeaders
    ? rawLeaders.map(leader => ({
        ...leader,
        portrait_url: leader.portrait_url ? sanitizeCmsImageUrl(leader.portrait_url) || null : null,
        action_to: sanitizeCmsLinkUrl(leader.action_to, '/contact')
      }))
    : DEFAULT_PUBLIC_WEBSITE_LEADERS.map(leader => ({ ...leader }));

  const leaders = includeUnpublished ? baseLeaders : baseLeaders.filter(l => l.is_published !== false);

  return {
    content,
    leaders,
    source: !cmsRes.error || hasDatabaseLeaders ? 'database' : 'defaults',
    leadersSource: hasDatabaseLeaders ? 'database' : 'defaults'
  };
}

export async function savePublicWebsiteCmsContent(
  content: PublicWebsiteCmsContent,
  options?: { syncChurchProfile?: boolean }
): Promise<PublicWebsiteCmsContent> {
  const sanitized = mergePublicWebsiteCmsWithDefaults(content);
  const client = getCmsWriteClient();
  const result = await client.rpc('save_public_website_cms', {
    p_content: sanitized
  });

  if (result.error) {
    throw new Error(result.error.message || 'Unable to save public website content.');
  }

  const savedContent = mergePublicWebsiteCmsWithDefaults({
    ...(result.data?.content || sanitized),
    updated_at: result.data?.updated_at || new Date().toISOString()
  });

  if (
    options?.syncChurchProfile !== false &&
    savedContent.siteBranding.syncWithChurchSettings &&
    typeof localStorage !== 'undefined'
  ) {
    try {
      const currentProfile = getChurchProfile();
      const targetLogo = savedContent.siteBranding.logoUrl;
      if (targetLogo && targetLogo !== DEFAULT_SITE_LOGO_URL && currentProfile.logo_url !== targetLogo) {
        saveChurchProfile({ ...currentProfile, logo_url: targetLogo });
      }
    } catch {
      // Do not fail CMS save if local browser storage is unavailable or full
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PUBLIC_WEBSITE_CMS_UPDATED_EVENT, { detail: savedContent }));
  }

  return savedContent;
}

export async function syncChurchSettingsLogoToWebsiteCms(logoUrl: string): Promise<boolean> {
  const cleaned = sanitizeCmsLogoUrl(logoUrl);
  const targetLogoUrl =
    cleaned && cleaned !== DEFAULT_CHURCH_PROFILE.logo_url
      ? cleaned
      : DEFAULT_SITE_LOGO_URL;

  try {
    const state = await loadPublicWebsiteCmsState({ includeUnpublished: true });
    if (state.content.siteBranding.syncWithChurchSettings === false) {
      return false;
    }
    if (state.content.siteBranding.logoUrl === targetLogoUrl) {
      return true;
    }
    await savePublicWebsiteCmsContent(
      {
        ...state.content,
        siteBranding: {
          ...state.content.siteBranding,
          logoUrl: targetLogoUrl
        }
      },
      { syncChurchProfile: false }
    );
    return true;
  } catch {
    return false;
  }
}

export async function savePublicWebsiteLeaderProfile(
  input: Omit<PublicWebsiteLeader, 'id'> & { id?: string | null }
): Promise<PublicWebsiteLeader> {
  const fullName = String(input.full_name || '').trim();
  const roleTitle = String(input.role_title || '').trim();
  if (!fullName || !roleTitle) {
    throw new Error('Leader full name and role title are required.');
  }

  const portraitUrl = input.portrait_url ? sanitizeCmsImageUrl(input.portrait_url) : '';
  if (input.portrait_url && !portraitUrl) {
    throw new Error('Portrait image must be a valid URL or uploaded JPG, PNG, WEBP, or GIF image.');
  }

  const actionTo = sanitizeCmsLinkUrl(input.action_to, '/contact');
  const client = getCmsWriteClient();
  const result = await client.rpc('save_public_website_leader', {
    p_leader_id: input.id || null,
    p_full_name: fullName,
    p_role_title: roleTitle,
    p_ministry_focus: String(input.ministry_focus || '').trim(),
    p_bio: String(input.bio || '').trim(),
    p_portrait_url: portraitUrl || null,
    p_crest_kind: input.crest_kind || null,
    p_action_label: String(input.action_label || '').trim() || 'Connect with Ministry',
    p_action_to: actionTo,
    p_sort_order: Number.isFinite(Number(input.sort_order)) ? Number(input.sort_order) : 0,
    p_is_published: input.is_published !== false
  });

  if (result.error || !result.data) {
    throw new Error(result.error?.message || 'Unable to save leadership profile.');
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PUBLIC_WEBSITE_CMS_UPDATED_EVENT));
  }

  return result.data as PublicWebsiteLeader;
}

export async function ensurePublicWebsiteLeadersInDatabase(
  seedLeaders: PublicWebsiteLeader[] = DEFAULT_PUBLIC_WEBSITE_LEADERS
): Promise<{ leaders: PublicWebsiteLeader[]; idMap: Record<string, string> }> {
  const client = getCmsWriteClient();
  const existingRes = await client
    .from('public_website_leaders')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });

  const existing = Array.isArray(existingRes.data) ? (existingRes.data as PublicWebsiteLeader[]) : [];
  if (existing.length > 0) {
    return { leaders: existing, idMap: {} };
  }

  const createdLeaders: PublicWebsiteLeader[] = [];
  const idMap: Record<string, string> = {};

  for (let index = 0; index < seedLeaders.length; index++) {
    const seed = seedLeaders[index];
    const saved = await savePublicWebsiteLeaderProfile({
      id: null,
      full_name: seed.full_name,
      role_title: seed.role_title,
      ministry_focus: seed.ministry_focus,
      bio: seed.bio,
      portrait_url: seed.portrait_url,
      crest_kind: seed.crest_kind,
      action_label: seed.action_label,
      action_to: seed.action_to,
      sort_order: Number.isFinite(Number(seed.sort_order)) ? Number(seed.sort_order) : index + 1,
      is_published: seed.is_published !== false
    });
    createdLeaders.push(saved);
    if (seed.id) {
      idMap[seed.id] = saved.id;
    }
  }

  return { leaders: createdLeaders, idMap };
}

export async function deletePublicWebsiteLeaderProfile(leaderId: string): Promise<boolean> {
  const client = getCmsWriteClient();
  const result = await client.rpc('delete_public_website_leader', {
    p_leader_id: leaderId
  });

  if (result.error) {
    throw new Error(result.error.message || 'Unable to remove leadership profile.');
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PUBLIC_WEBSITE_CMS_UPDATED_EVENT));
  }

  return Boolean(result.data);
}
