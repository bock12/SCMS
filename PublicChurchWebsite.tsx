import React, { useEffect, useRef, useState } from 'react';
import { supabase } from './supabaseClient';
import { supabaseDataClient, supabaseMemberIntegrationEnabled } from './supabaseIntegration';
import type {
  BranchServiceSchedule,
  ChurchBranch,
  ChurchEvent,
  ContactInquiryCategory,
  District,
  EventLevel,
  Ministry,
  Profile,
  PublicContactInquiryReceipt,
  PublicWebsiteCmsContent,
  PublicWebsiteContactConfig,
  PublicWebsiteLeader,
  PublicWebsiteMediaItem,
  PublicWebsiteNewsItem,
  PublicWebsitePageKey,
  Stream,
  StreamRecording
} from './types';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Church,
  Clock3,
  Compass,
  Copy,
  CreditCard,
  Cross,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Headphones,
  Heart,
  HeartHandshake,
  HelpCircle,
  Home,
  Image as ImageIcon,
  Landmark,
  Layers,
  Link2,
  Lock,
  Mail,
  MapPin,
  Menu,
  MessageSquare,
  Music,
  Pause,
  Phone,
  Play,
  PlayCircle,
  Podcast,
  Radio,
  Repeat,
  Search,
  Send,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Target,
  TrendingUp,
  Users,
  Video,
  X
} from 'lucide-react';
import {
  DEFAULT_PAGE_SUBTITLES,
  DEFAULT_PUBLIC_WEBSITE_CMS,
  DEFAULT_PUBLIC_WEBSITE_LEADERS,
  DEFAULT_SITE_LOGO_URL,
  loadPublicWebsiteCmsState,
  PUBLIC_WEBSITE_CMS_UPDATED_EVENT,
  sanitizeCmsImageUrl,
  sanitizeCmsLinkUrl,
  sanitizeCmsLogoUrl,
  sanitizeCmsMediaUrl
} from './websiteCmsService';
import { DEFAULT_CHURCH_PROFILE, getChurchProfile } from './churchProfileService';
import { sanitizeBranchImageUrl } from './branchManagementService';
import {
  formatEventRecurrenceSummary,
  generateEventOccurrences,
  getEventLevelMeta,
  projectEventToNextUpcomingCycle,
  resolveEventLevel
} from './eventAccountService';
import { resolveEventLocation } from './branchLocationService';
import {
  submitPublicEventRsvp,
  type PublicEventRsvpResult
} from './eventRegistrationService';
import { listPublicWebsiteEvents } from './eventManagementService';
import { listPublicWebsiteMinistries } from './publicMinistryService';
import { listPublicWebsiteBranches, listPublicWebsiteDistricts } from './publicLocationsService';
import {
  CONTACT_INQUIRY_CATEGORIES,
  CONTACT_INQUIRY_CATEGORY_META,
  isConfidentialPastoralCategory,
  submitPublicContactInquiry
} from './contactInquiryService';
import { DEFAULT_GIVING_CONFIG, getGivingConfig } from './givingConfig';
import {
  buildPublicReceiptText,
  formatGivingCurrency,
  listPublicRecentDonors,
  PUBLIC_GIVING_UPDATED_EVENT,
  submitPublicDonation,
  triggerGivingReceiptEmail,
  type GivingEmailDispatchResult,
  type PublicDonationPaymentMethod,
  type PublicDonationReceipt,
  type PublicRecentDonor
} from './publicGivingService';
import {
  formatNewsViewCount,
  getPublicNewsViewCounts,
  incrementPublicNewsView,
  subscribeToChurchNews,
  unsubscribeFromChurchNews
} from './publicNewsService';
import {
  formatStreamDuration,
  incrementStreamViewCount,
  isDirectAudioMediaUrl,
  isDirectVideoMediaUrl,
  listPublicMediaBroadcasts,
  listPublicMediaRecordings,
  listPublicStreamChatMessages,
  listPublicStreamSharedPrayers,
  parseBroadcastMediaUrl,
  partitionAndRankPublicStreams,
  sendStreamChatMessage,
  submitStreamPrayerRequest,
  subscribeToStreamChannel,
  STREAMS_UPDATED_EVENT,
  STREAM_RECORDINGS_UPDATED_EVENT,
  type PublicStreamChatItem,
  type PublicStreamPrayerItem
} from './liveBroadcastService';
import aboutChurchImg from './src/assets/images/about_church_fellowship_1796851318118.jpg';
import socialGroupGeneralImg from './src/assets/images/social_group_fellowship_general_1796666884824.jpg';
import socialGroupMenImg from './src/assets/images/social_group_men_1796666884882.jpg';
import socialGroupWomenImg from './src/assets/images/social_group_women_1796666884666.jpg';
import locationsHeroCampusImg from './src/assets/images/locations_hero_campus_1796855960486.jpg';
import socialGroupYouthImg from './src/assets/images/social_group_youth_1796666885792.jpg';

const PRIMARY_NAV = [
  { label: 'Home', path: '/', icon: 'home' as const },
  { label: 'About', path: '/about', icon: null },
  { label: 'Ministries', path: '/ministries', icon: null },
  { label: 'Media', path: '/media', icon: 'media' as const },
  { label: 'Events', path: '/events', icon: 'events' as const },
  { label: 'Giving', path: '/give', icon: 'giving' as const }
] as const;

const MORE_NAV = [
  ['Leadership', '/leadership'],
  ['Our Locations', '/locations'],
  ['News & Announcements', '/news'],
  ['Contact', '/contact']
] as const;

const NAV = [
  ['Home', '/'],
  ['About', '/about'],
  ['Ministries', '/ministries'],
  ['Media', '/media'],
  ['Events', '/events'],
  ['Giving', '/give'],
  ['Leadership', '/leadership'],
  ['Our Locations', '/locations'],
  ['News', '/news'],
  ['Contact', '/contact']
] as const;

const pageTitles: Record<string, string> = {
  '/about': 'About Faith Healing Bible Church',
  '/leadership': 'Church Leadership',
  '/locations': 'Our Districts & Branches',
  '/ministries': 'Social Groups',
  '/events': 'Church Events',
  '/media': 'Sermons & Media',
  '/news': 'Church News & Announcements',
  '/contact': 'Contact Us',
  '/give': 'Giving'
};

function resolveSocialGroupImage(ministry: Ministry): string {
  const uploaded = sanitizeCmsImageUrl((ministry as Ministry & { image_url?: string }).image_url);
  if (uploaded) return uploaded;
  const descriptor = `${ministry.category || ''} ${ministry.name || ''}`.toLowerCase();
  if (/\b(women|woman|sister|lady|ladies|mothers)\b/.test(descriptor)) return socialGroupWomenImg;
  if (/\b(men|man|brother|brotherhood|fathers)\b/.test(descriptor)) return socialGroupMenImg;
  if (/\b(youth|young|teen|campus|student|nextgen)\b/.test(descriptor)) return socialGroupYouthImg;
  return socialGroupGeneralImg;
}

function resolvePublicBrandLogo(cms: PublicWebsiteCmsContent, localChurchLogo: string): string {
  const cmsLogo = sanitizeCmsLogoUrl(cms.siteBranding?.logoUrl);
  if (cmsLogo && cmsLogo !== DEFAULT_SITE_LOGO_URL) {
    return cmsLogo;
  }
  if (
    cms.siteBranding?.syncWithChurchSettings !== false &&
    localChurchLogo &&
    localChurchLogo !== DEFAULT_CHURCH_PROFILE.logo_url
  ) {
    return sanitizeCmsLogoUrl(localChurchLogo) || DEFAULT_SITE_LOGO_URL;
  }
  return cmsLogo || DEFAULT_SITE_LOGO_URL;
}

function Brand({
  cms,
  localChurchLogo,
  inverse = false
}: {
  cms: PublicWebsiteCmsContent;
  localChurchLogo: string;
  inverse?: boolean;
}) {
  const resolvedLogo = resolvePublicBrandLogo(cms, localChurchLogo);
  const [logoSrc, setLogoSrc] = useState(resolvedLogo);

  useEffect(() => {
    setLogoSrc(resolvedLogo);
  }, [resolvedLogo]);

  return (
    <Link to="/" className={`fhbc-brand ${inverse ? 'fhbc-brand-inverse' : ''}`} aria-label="Faith Healing Bible Church home">
      <img
        src={logoSrc}
        alt=""
        className="fhbc-brand-logo"
        referrerPolicy="no-referrer"
        onError={() => {
          if (logoSrc !== DEFAULT_SITE_LOGO_URL) {
            setLogoSrc(DEFAULT_SITE_LOGO_URL);
          }
        }}
      />
      <span>
        <strong>{cms.siteBranding?.brandTitle || 'FAITH HEALING'}</strong>
        <small>{cms.siteBranding?.brandSubtitle || 'BIBLE CHURCH'}</small>
      </span>
    </Link>
  );
}

function renderPrimaryNavIcon(icon: 'home' | 'media' | 'events' | 'giving' | null) {
  if (icon === 'home') return <Home size={14} aria-hidden="true" />;
  if (icon === 'media') return <PlayCircle size={14} aria-hidden="true" />;
  if (icon === 'events') return <CalendarDays size={14} aria-hidden="true" />;
  if (icon === 'giving') return <HeartHandshake size={14} aria-hidden="true" />;
  return null;
}

function Header({ cms, localChurchLogo }: { cms: PublicWebsiteCmsContent; localChurchLogo: string }) {
  const [open, setOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);
  const location = useLocation();

  useEffect(() => {
    setOpen(false);
    setMoreOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!moreOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(event.target as Node)) {
        setMoreOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMoreOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [moreOpen]);

  const isMoreRouteActive = MORE_NAV.some(
    ([, path]) =>
      location.pathname === path ||
      (path === '/locations' &&
        (location.pathname.startsWith('/locations/') || location.pathname.startsWith('/branches/')))
  );

  return (
    <header className="fhbc-header">
      <div className="fhbc-header-inner">
        <Brand cms={cms} localChurchLogo={localChurchLogo} />
        <nav className="fhbc-nav" aria-label="Main navigation">
          {PRIMARY_NAV.map(item => {
            const isActive = location.pathname === item.path;
            return (
              <Link key={item.path} className={`fhbc-nav-link ${isActive ? 'active' : ''}`} to={item.path}>
                {renderPrimaryNavIcon(item.icon)}
                <span>{item.label}</span>
              </Link>
            );
          })}
          <div className="fhbc-nav-more" ref={moreRef}>
            <button
              type="button"
              className={`fhbc-nav-more-btn ${isMoreRouteActive ? 'active' : ''}`}
              onClick={() => setMoreOpen(prev => !prev)}
              aria-expanded={moreOpen}
              aria-haspopup="menu"
            >
              <span>More</span>
              <ChevronDown size={14} className={moreOpen ? 'is-open' : ''} aria-hidden="true" />
            </button>
            {moreOpen && (
              <div className="fhbc-nav-dropdown" role="menu" aria-label="More pages">
                {MORE_NAV.map(([label, path]) => {
                  const isActive =
                    location.pathname === path ||
                    (path === '/locations' &&
                      (location.pathname.startsWith('/locations/') || location.pathname.startsWith('/branches/')));
                  return (
                    <Link
                      key={path}
                      role="menuitem"
                      to={path}
                      className={isActive ? 'active' : ''}
                      onClick={() => setMoreOpen(false)}
                    >
                      {label}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </nav>
        <div className="fhbc-header-actions">
          <Link className="fhbc-portal" to="/auth">
            SCMS Portal <ArrowUpRight size={15} />
          </Link>
          <button
            type="button"
            className="fhbc-menu-toggle"
            onClick={() => setOpen(!open)}
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
      {open && (
        <nav className="fhbc-mobile-nav" aria-label="Mobile navigation">
          {NAV.map(([label, path]) => {
            const isActive =
              location.pathname === path ||
              (path === '/locations' &&
                (location.pathname.startsWith('/locations/') || location.pathname.startsWith('/branches/')));
            return (
              <Link
                key={path}
                to={path}
                className={isActive ? 'active' : ''}
                onClick={() => setOpen(false)}
              >
                {label}
              </Link>
            );
          })}
          <Link to="/auth" onClick={() => setOpen(false)}>
            SCMS Portal
          </Link>
        </nav>
      )}
    </header>
  );
}

function Footer({ cms, localChurchLogo }: { cms: PublicWebsiteCmsContent; localChurchLogo: string }) {
  const emailHref = cms.contact.email?.trim() ? `mailto:${cms.contact.email.trim()}` : '';
  return (
    <footer className="fhbc-footer">
      <div className="fhbc-footer-grid">
        <div>
          <Brand cms={cms} localChurchLogo={localChurchLogo} inverse />
          <p>{cms.footerTagline}</p>
        </div>
        <div>
          <h3>Explore</h3>
          {NAV.slice(1, 8).map(([label, path]) => (
            <Link key={path} to={path}>
              {label}
            </Link>
          ))}
        </div>
        <div>
          <h3>Connect</h3>
          {emailHref ? <a href={emailHref}>Contact the church</a> : <Link to="/contact">Contact the church</Link>}
          <Link to="/locations">Find a branch</Link>
          <Link to="/events">Upcoming events</Link>
          <Link to="/give">Giving</Link>
        </div>
        <div>
          <h3>Church office</h3>
          <p>{cms.footerOfficeNote}</p>
          <Link to="/contact" className="fhbc-footer-contact">
            Contact Us <ArrowRight size={15} />
          </Link>
        </div>
      </div>
      <div className="fhbc-footer-bottom">
        <span>© {new Date().getFullYear()} Faith Healing Bible Church. All rights reserved.</span>
        <Link to="/auth">SCMS Portal</Link>
      </div>
    </footer>
  );
}

function SectionHeading({ eyebrow, title, text }: { eyebrow: string; title: string; text?: string }) {
  return (
    <div className="fhbc-section-heading">
      <span>{eyebrow}</span>
      <h2>{title}</h2>
      {text && <p>{text}</p>}
    </div>
  );
}

function EmptyPublicState({ title, text }: { title: string; text: string }) {
  return (
    <div className="fhbc-empty">
      <span className="fhbc-empty-icon">
        <Church size={25} />
      </span>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}

function HomePage({ data }: { data: PublicChurchData }) {
  const { homeHero, homeWelcome, homeWorship, homeCta } = data.cms;
  const heroBg = sanitizeCmsImageUrl(homeHero.backgroundImageUrl);
  const welcomeImg = sanitizeCmsImageUrl(homeWelcome.imageUrl);
  const hasLiveBroadcast = partitionAndRankPublicStreams(data.streams, {
    liveScope: data.cms.mediaSection.liveScope,
    branches: data.branches
  }).liveStreams.length > 0;

  return (
    <>
      <section
        className="fhbc-hero"
        style={heroBg ? { backgroundImage: `url("${heroBg}")` } : undefined}
      >
        <div className="fhbc-hero-overlay"></div>
        <div className="fhbc-container fhbc-hero-content">
          <span className="fhbc-kicker">
            <span></span> {homeHero.eyebrow}
          </span>
          <h1>
            {homeHero.titleLine1}
            <br />
            <em>{homeHero.titleHighlight}</em>
            <br />
            {homeHero.titleLine2}
          </h1>
          <p>{homeHero.description}</p>
          <div className="fhbc-hero-actions">
            {hasLiveBroadcast ? (
              <Link to="/media" className="fhbc-button fhbc-button-red">
                <Radio size={17} aria-hidden="true" /> Watch Live
              </Link>
            ) : (
              <Link to="/about" className="fhbc-button fhbc-button-red">
                {homeHero.primaryCtaLabel} <ArrowRight size={17} />
              </Link>
            )}
            <Link to="/locations" className="fhbc-button fhbc-button-outline">
              {homeHero.secondaryCtaLabel} <MapPin size={17} />
            </Link>
            {hasLiveBroadcast && (
              <Link to="/about" className="fhbc-hero-secondary-text-link">
                {homeHero.primaryCtaLabel} <ArrowRight size={15} />
              </Link>
            )}
          </div>
          <div className="fhbc-hero-note">
            <span className="fhbc-note-line"></span>
            <span>{homeHero.bottomNote}</span>
          </div>
        </div>
        <div className="fhbc-hero-badge">
          <Cross size={19} />
          <span>
            {homeHero.badgeTop}
            <br />
            <strong>{homeHero.badgeBottom}</strong>
          </span>
        </div>
      </section>

      <section className="fhbc-welcome fhbc-container">
        <div className="fhbc-welcome-image">
          {welcomeImg && (
            <img src={welcomeImg} alt="Church sanctuary prepared for worship" referrerPolicy="no-referrer" />
          )}
          <span className="fhbc-image-caption">{homeWelcome.imageCaption}</span>
        </div>
        <div className="fhbc-welcome-copy">
          <span className="fhbc-eyebrow">{homeWelcome.eyebrow}</span>
          <h2>
            {homeWelcome.headingLine1}
            <br />
            {homeWelcome.headingLine2} <em>{homeWelcome.headingHighlight}</em>
          </h2>
          {homeWelcome.paragraphs.map((paragraph, idx) => (
            <p key={idx}>{paragraph}</p>
          ))}
          <Link to="/about" className="fhbc-text-link">
            {homeWelcome.ctaLabel} <ArrowRight size={17} />
          </Link>
        </div>
      </section>

      <section className="fhbc-worship">
        <div className="fhbc-container fhbc-worship-inner">
          <div>
            <span className="fhbc-eyebrow fhbc-eyebrow-light">{homeWorship.eyebrow}</span>
            <h2>
              {homeWorship.headingLine1}
              <br />
              {homeWorship.headingLine2} <em>{homeWorship.headingHighlight}</em>
            </h2>
            <p>{homeWorship.description}</p>
            <Link to="/locations" className="fhbc-button fhbc-button-light">
              {homeWorship.ctaLabel} <ArrowRight size={17} />
            </Link>
          </div>
          <div className="fhbc-worship-card">
            <Clock3 size={28} />
            <h3>{homeWorship.cardTitle}</h3>
            <p>{homeWorship.cardDescription}</p>
            <Link to="/locations">
              {homeWorship.cardLinkLabel} <ChevronRight size={17} />
            </Link>
          </div>
        </div>
      </section>

      <section className="fhbc-section fhbc-container">
        <SectionHeading
          eyebrow="OUR CHURCH FAMILY"
          title="One church, many communities"
          text="Discover the districts and branches that make up Faith Healing Bible Church."
        />
        <div className="fhbc-feature-grid">
          <article className="fhbc-feature-card">
            <span>
              <MapPin />
            </span>
            <h3>Our Locations</h3>
            <p>Find a church branch, view its location and plan your visit.</p>
            <Link to="/locations">
              Explore locations <ArrowRight size={16} />
            </Link>
          </article>
          <article className="fhbc-feature-card">
            <span>
              <HeartHandshake />
            </span>
            <h3>Social Groups</h3>
            <p>Discover opportunities to connect, participate and serve.</p>
            <Link to="/ministries">
              Explore social groups <ArrowRight size={16} />
            </Link>
          </article>
          <article className="fhbc-feature-card">
            <span>
              <CalendarDays />
            </span>
            <h3>Events & Programmes</h3>
            <p>Stay informed about worship services and church activities.</p>
            <Link to="/events">
              View events <ArrowRight size={16} />
            </Link>
          </article>
        </div>
      </section>

      <section className="fhbc-section fhbc-container">
        <div className="fhbc-home-dynamic-heading">
          <SectionHeading
            eyebrow="FIND YOUR CHURCH FAMILY"
            title="Our districts & branches"
            text="Faith Healing Bible Church is one church family serving communities through districts and local branches."
          />
          <Link to="/locations" className="fhbc-text-link">
            View all locations <ArrowRight size={16} />
          </Link>
        </div>
        {data.loading ? (
          <PublicDataNotice loading={data.loading} error={null} />
        ) : data.error ? (
          <PublicDataNotice loading={false} error={data.error} />
        ) : data.branches.length ? (
          <div className="fhbc-home-branch-grid">
            {data.branches.slice(0, 3).map(branch => {
              const coverUrl = sanitizeBranchImageUrl(branch.image_url);
              const branchPath = `/locations/${encodeURIComponent(branch.id)}`;
              return (
                <article className="fhbc-home-branch" key={branch.id}>
                  {coverUrl ? (
                    <Link to={branchPath} className="fhbc-home-branch-thumb" aria-label={`View ${branch.name}`}>
                      <img src={coverUrl} alt={branch.name} loading="lazy" referrerPolicy="no-referrer" />
                    </Link>
                  ) : (
                    <span>
                      <Church size={19} />
                    </span>
                  )}
                  <div className="fhbc-home-branch-body">
                    <small>{data.districts.find(d => d.id === branch.district_id)?.name || 'Faith Healing Bible Church'}</small>
                    <h3>
                      <Link to={branchPath} className="fhbc-home-branch-title">
                        {branch.name}
                      </Link>
                    </h3>
                    <p>{publicBranchAddress(branch) || 'Branch address to be confirmed'}</p>
                    <div className="fhbc-home-branch-links">
                      <Link to={branchPath}>
                        View branch <ArrowRight size={13} />
                      </Link>
                      {publicBranchDirections(branch) && (
                        <a href={publicBranchDirections(branch)} target="_blank" rel="noreferrer">
                          Directions <ArrowUpRight size={13} />
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <EmptyPublicState title="Our branches are being added" text="Visit the locations page for church branch information." />
        )}
      </section>

      <section className="fhbc-section fhbc-section-soft">
        <div className="fhbc-container">
          <div className="fhbc-home-dynamic-heading">
            <SectionHeading
              eyebrow="WHAT'S HAPPENING"
              title="Upcoming events"
              text="Stay connected with worship, fellowship and activities across our church family."
            />
            <Link to="/events" className="fhbc-text-link">
              All events <ArrowRight size={16} />
            </Link>
          </div>
          {data.loading ? (
            <PublicDataNotice loading={data.loading} error={null} />
          ) : data.error ? (
            <PublicDataNotice loading={false} error={data.error} />
          ) : data.events.length ? (
            <div className="fhbc-home-event-grid">
              {data.events.slice(0, 3).map(event => {
                const branch = data.branches.find(b => b.id === event.branch_id);
                const levelMeta = getEventLevelMeta(resolveEventLevel(event));
                const scopeText = formatEventScopeLabel(event, data.districts, data.branches);
                return (
                  <article className="fhbc-home-event" key={event.id}>
                    <div className="fhbc-home-event-media">
                      <EventCoverMedia event={event} />
                    </div>
                    <div>
                      <span>
                        {levelMeta.label} · {event.category}
                      </span>
                      <h3>{event.title}</h3>
                      <p>{event.description}</p>
                      <small>
                        <CalendarDays size={14} />
                        {publicDate(event.start_time)}
                      </small>
                      <small>
                        <MapPin size={14} />
                        {scopeText}
                        {branch?.name && scopeText !== branch.name ? ` · ${branch.name}` : ''}
                      </small>
                      <Link to={`/events?event=${encodeURIComponent(event.id)}`}>
                        Event details <ArrowRight size={14} />
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <EmptyPublicState
              title="No upcoming events listed"
              text="Please check back soon for upcoming church programmes and activities."
            />
          )}
        </div>
      </section>

      <section className="fhbc-section fhbc-section-soft">
        <div className="fhbc-container">
          <SectionHeading
            eyebrow="LIFE TOGETHER"
            title="Connect, grow and serve"
            text="Faith is strengthened through worship, learning, fellowship and serving one another."
          />
          <div className="fhbc-connect-grid">
            <Link to="/ministries" className="fhbc-connect-card">
              <div className="fhbc-connect-icon">
                <HeartHandshake />
              </div>
              <div>
                <h3>Find your community</h3>
                <p>Explore our social groups.</p>
              </div>
              <ArrowUpRight />
            </Link>
            <Link to="/events" className="fhbc-connect-card">
              <div className="fhbc-connect-icon">
                <CalendarDays />
              </div>
              <div>
                <h3>What's happening</h3>
                <p>See upcoming church programmes.</p>
              </div>
              <ArrowUpRight />
            </Link>
            <Link to="/media" className="fhbc-connect-card">
              <div className="fhbc-connect-icon">
                <PlayCircle />
              </div>
              <div>
                <h3>Watch and listen</h3>
                <p>Find sermons and church media.</p>
              </div>
              <ArrowUpRight />
            </Link>
          </div>
        </div>
      </section>

      <section className="fhbc-cta fhbc-container">
        <div>
          <span className="fhbc-eyebrow fhbc-eyebrow-light">{homeCta.eyebrow}</span>
          <h2>
            {homeCta.headingLine1}
            <br />
            {homeCta.headingLine2}
          </h2>
          <p>{homeCta.description}</p>
        </div>
        <div className="fhbc-cta-actions">
          <Link to="/contact" className="fhbc-button fhbc-button-light">
            {homeCta.primaryButtonLabel} <ArrowRight size={17} />
          </Link>
          <Link to="/locations" className="fhbc-cta-link">
            {homeCta.secondaryLinkLabel} <ArrowRight size={16} />
          </Link>
        </div>
      </section>
    </>
  );
}

function LeadershipDirectory({ data }: { data: PublicChurchData }) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const leaders = data.leaders;
  const selectedLeader = selectedIndex !== null && selectedIndex < leaders.length ? leaders[selectedIndex] : null;

  useEffect(() => {
    if (selectedIndex === null) return;
    if (leaders.length === 0) {
      setSelectedIndex(null);
      return;
    }
    if (selectedIndex >= leaders.length) {
      setSelectedIndex(0);
    }
  }, [leaders.length, selectedIndex]);

  useEffect(() => {
    if (selectedIndex === null || leaders.length === 0) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelectedIndex(null);
      } else if (event.key === 'ArrowRight') {
        setSelectedIndex(prev => (prev === null ? null : (prev + 1) % leaders.length));
      } else if (event.key === 'ArrowLeft') {
        setSelectedIndex(prev => (prev === null ? null : (prev - 1 + leaders.length) % leaders.length));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedIndex, leaders.length]);

  const renderCrest = (kind: PublicWebsiteLeader['crest_kind'], large = false) => (
    <div className={`fhbc-leader-crest ${large ? 'fhbc-leader-crest-large' : ''}`} aria-hidden="true">
      {kind === 'presbytery' ? (
        <svg viewBox="0 0 120 120" fill="none">
          <circle cx="60" cy="60" r="46" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.45" />
          <path d="M60 28V92M40 50H80" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M35 84C42 74 50 70 60 70C70 70 78 74 85 84" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeOpacity="0.7" />
        </svg>
      ) : (
        <svg viewBox="0 0 120 120" fill="none">
          <circle cx="60" cy="60" r="46" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.45" />
          <circle cx="60" cy="44" r="9" stroke="currentColor" strokeWidth="2" />
          <circle cx="38" cy="54" r="7" stroke="currentColor" strokeWidth="1.75" strokeOpacity="0.75" />
          <circle cx="82" cy="54" r="7" stroke="currentColor" strokeWidth="1.75" strokeOpacity="0.75" />
          <path d="M44 82C46 70 52 64 60 64C68 64 74 70 76 82" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <path d="M26 82C28 73 32 69 38 69M82 69C88 69 92 73 94 82" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeOpacity="0.75" />
        </svg>
      )}
    </div>
  );

  const selectedBioParagraphs = selectedLeader
    ? String(selectedLeader.bio || '')
        .split(/\n\s*\n/)
        .map(p => p.trim())
        .filter(Boolean)
    : [];
  const selectedActionTo = selectedLeader ? sanitizeCmsLinkUrl(selectedLeader.action_to, '/contact') : '/contact';
  const isExternalAction = /^(https?:\/\/|mailto:|tel:)/i.test(selectedActionTo);

  return (
    <section className="fhbc-leadership-showcase" aria-labelledby="fhbc-leadership-heading">
      <div className="fhbc-leadership-heading-row">
        <span className="fhbc-leadership-rule" aria-hidden="true" />
        <h2 id="fhbc-leadership-heading">{data.cms.leadershipSection.eyebrow}</h2>
        <span className="fhbc-leadership-rule fhbc-leadership-rule-right" aria-hidden="true" />
      </div>
      <p className="fhbc-leadership-lead">{data.cms.leadershipSection.lead}</p>

      {leaders.length === 0 ? (
        <EmptyPublicState
          title="Leadership profiles coming soon"
          text="Approved church leadership profiles will appear here once published."
        />
      ) : (
        <div className="fhbc-team-grid">
          {leaders.map((leader, index) => {
            const portrait = leader.portrait_url ? sanitizeCmsImageUrl(leader.portrait_url) : '';
            return (
              <button
                key={leader.id}
                type="button"
                className={`fhbc-team-card ${selectedIndex === index ? 'is-selected' : ''}`}
                onClick={() => setSelectedIndex(index)}
                aria-label={`View profile for ${leader.full_name}, ${leader.role_title}`}
              >
                <div className="fhbc-team-stage">
                  <div className="fhbc-team-frame">
                    {portrait ? (
                      <img
                        src={portrait}
                        alt={`${leader.full_name}, ${leader.role_title}`}
                        loading={index < 4 ? 'eager' : 'lazy'}
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      renderCrest(leader.crest_kind || 'council')
                    )}
                    <div className="fhbc-team-tint" aria-hidden="true" />
                    <div className="fhbc-team-ring" aria-hidden="true" />
                    <div className="fhbc-team-hover-meta" aria-hidden="true">
                      <strong>{leader.full_name}</strong>
                      <span>{leader.role_title}</span>
                    </div>
                  </div>
                  <span className="fhbc-team-arrow" aria-hidden="true">
                    <ArrowRight size={17} strokeWidth={2} />
                  </span>
                </div>
                <div className="fhbc-team-caption">
                  <span className="fhbc-team-dot" aria-hidden="true" />
                  <h3>{leader.full_name}</h3>
                  <p>{leader.role_title}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {selectedLeader && selectedIndex !== null && (
        <div
          className="fhbc-leader-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="fhbc-leader-modal-name"
          onClick={event => {
            if (event.target === event.currentTarget) setSelectedIndex(null);
          }}
        >
          <div className="fhbc-leader-modal">
            <button
              type="button"
              className="fhbc-leader-modal-close"
              onClick={() => setSelectedIndex(null)}
              aria-label="Close leadership profile"
              autoFocus
            >
              <X size={20} strokeWidth={2.5} />
            </button>

            <div className="fhbc-leader-modal-media">
              <div className="fhbc-leader-modal-photo">
                {selectedLeader.portrait_url && sanitizeCmsImageUrl(selectedLeader.portrait_url) ? (
                  <img
                    src={sanitizeCmsImageUrl(selectedLeader.portrait_url)}
                    alt={`${selectedLeader.full_name}, ${selectedLeader.role_title}`}
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  renderCrest(selectedLeader.crest_kind || 'council', true)
                )}
              </div>
              <div className="fhbc-leader-modal-action">
                {isExternalAction ? (
                  <a
                    href={selectedActionTo}
                    className="fhbc-leader-modal-btn"
                    target={selectedActionTo.startsWith('http') ? '_blank' : undefined}
                    rel={selectedActionTo.startsWith('http') ? 'noreferrer' : undefined}
                  >
                    <Mail size={14} aria-hidden="true" />
                    <span>{selectedLeader.action_label || 'Connect with Ministry'}</span>
                  </a>
                ) : (
                  <Link
                    to={selectedActionTo}
                    className="fhbc-leader-modal-btn"
                    onClick={() => setSelectedIndex(null)}
                  >
                    <Mail size={14} aria-hidden="true" />
                    <span>{selectedLeader.action_label || 'Connect with Ministry'}</span>
                  </Link>
                )}
              </div>
            </div>

            <div className="fhbc-leader-modal-body">
              <span className="fhbc-leader-modal-dot" aria-hidden="true" />
              <h3 id="fhbc-leader-modal-name">{selectedLeader.full_name}</h3>
              <p className="fhbc-leader-modal-role">{selectedLeader.role_title}</p>

              <div className="fhbc-leader-modal-scroll">
                {selectedLeader.ministry_focus && (
                  <p className="fhbc-leader-modal-focus">{selectedLeader.ministry_focus}</p>
                )}
                {selectedBioParagraphs.map((paragraph, idx) => (
                  <p key={idx}>{paragraph}</p>
                ))}
                {(selectedLeader.crest_kind === 'presbytery' || selectedLeader.crest_kind === 'council') &&
                  !data.loading &&
                  !data.error &&
                  (data.districts.length > 0 || data.branches.length > 0) && (
                    <p className="fhbc-leader-modal-scope">
                      Currently serving across {data.districts.length} {data.districts.length === 1 ? 'district' : 'districts'} and {data.branches.length} {data.branches.length === 1 ? 'branch' : 'branches'} of Faith Healing Bible Church.
                    </p>
                  )}
              </div>

              <div className="fhbc-leader-modal-pager">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIndex((selectedIndex - 1 + leaders.length) % leaders.length)
                  }
                  aria-label="Previous leader"
                >
                  <ChevronLeft size={16} />
                </button>
                <span>
                  {selectedIndex + 1} / {leaders.length}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedIndex((selectedIndex + 1) % leaders.length)}
                  aria-label="Next leader"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

type PublicChurchData = {
  districts: District[];
  branches: ChurchBranch[];
  events: ChurchEvent[];
  ministries: Ministry[];
  serviceSchedules: BranchServiceSchedule[];
  streams: Stream[];
  publicRecordings: StreamRecording[];
  cms: PublicWebsiteCmsContent;
  leaders: PublicWebsiteLeader[];
  churchSettingsLogo: string;
  loading: boolean;
  error: string | null;
};

function getPublicReadClient(): any {
  if (supabaseMemberIntegrationEnabled && supabaseDataClient) return supabaseDataClient;
  return supabase;
}

function usePublicChurchData(): PublicChurchData {
  const [districts, setDistricts] = useState<District[]>([]);
  const [branches, setBranches] = useState<ChurchBranch[]>([]);
  const [events, setEvents] = useState<ChurchEvent[]>([]);
  const [ministries, setMinistries] = useState<Ministry[]>([]);
  const [serviceSchedules, setServiceSchedules] = useState<BranchServiceSchedule[]>([]);
  const [streams, setStreams] = useState<Stream[]>([]);
  const [publicRecordings, setPublicRecordings] = useState<StreamRecording[]>([]);
  const [cms, setCms] = useState<PublicWebsiteCmsContent>(() => DEFAULT_PUBLIC_WEBSITE_CMS);
  const [leaders, setLeaders] = useState<PublicWebsiteLeader[]>(() => DEFAULT_PUBLIC_WEBSITE_LEADERS);
  const [churchSettingsLogo, setChurchSettingsLogo] = useState<string>(() => getChurchProfile().logo_url || '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const readClient = getPublicReadClient();
        const [
          publicDistricts,
          publicBranches,
          publicEvents,
          ministryResult,
          scheduleResult,
          publicStreams,
          loadedPublicRecordings,
          cmsState
        ] = await Promise.all([
          listPublicWebsiteDistricts(readClient),
          listPublicWebsiteBranches(readClient),
          listPublicWebsiteEvents(readClient).catch(() => [] as ChurchEvent[]),
          listPublicWebsiteMinistries(readClient),
          readClient
            .from('branch_service_schedules')
            .select('*')
            .eq('is_active', true)
            .eq('is_public', true)
            .order('day_of_week', { ascending: true })
            .order('start_time', { ascending: true }),
          listPublicMediaBroadcasts(readClient).catch(() => [] as Stream[]),
          listPublicMediaRecordings(readClient).catch(() => [] as StreamRecording[]),
          loadPublicWebsiteCmsState({ includeUnpublished: false })
        ]);
        if (scheduleResult?.error) throw new Error(scheduleResult.error.message || 'Unable to load church information.');
        if (!active) return;
        const now = Date.now();
        setDistricts(publicDistricts);
        setBranches(publicBranches);
        setEvents(
          publicEvents
            .map(row => projectEventToNextUpcomingCycle(row, now))
            .filter((row): row is ChurchEvent => Boolean(row))
            .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())
        );
        setMinistries(ministryResult);
        setServiceSchedules((scheduleResult.data || []) as BranchServiceSchedule[]);
        setStreams(publicStreams);
        setPublicRecordings(loadedPublicRecordings);
        setCms(cmsState.content);
        setLeaders(cmsState.leaders);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load church information.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();

    const handleCmsUpdate = () => {
      void loadPublicWebsiteCmsState({ includeUnpublished: false })
        .then(state => {
          if (!active) return;
          setCms(state.content);
          setLeaders(state.leaders);
        })
        .catch(() => undefined);
    };

    const handleChurchProfileUpdate = () => {
      if (!active) return;
      setChurchSettingsLogo(getChurchProfile().logo_url || '');
    };

    const handleDirectoryUpdate = () => {
      if (!active) return;
      void load();
    };

    window.addEventListener(PUBLIC_WEBSITE_CMS_UPDATED_EVENT, handleCmsUpdate);
    window.addEventListener('church-profile-updated', handleChurchProfileUpdate);
    window.addEventListener('ministry_definitions_updated', handleDirectoryUpdate);
    window.addEventListener('church_branches_updated', handleDirectoryUpdate);
    window.addEventListener('church_events_updated', handleDirectoryUpdate);
    window.addEventListener('streams_updated', handleDirectoryUpdate);
    window.addEventListener(STREAMS_UPDATED_EVENT, handleDirectoryUpdate);
    window.addEventListener(STREAM_RECORDINGS_UPDATED_EVENT, handleDirectoryUpdate);
    return () => {
      active = false;
      window.removeEventListener(PUBLIC_WEBSITE_CMS_UPDATED_EVENT, handleCmsUpdate);
      window.removeEventListener('church-profile-updated', handleChurchProfileUpdate);
      window.removeEventListener('ministry_definitions_updated', handleDirectoryUpdate);
      window.removeEventListener('church_branches_updated', handleDirectoryUpdate);
      window.removeEventListener('church_events_updated', handleDirectoryUpdate);
      window.removeEventListener('streams_updated', handleDirectoryUpdate);
      window.removeEventListener(STREAMS_UPDATED_EVENT, handleDirectoryUpdate);
      window.removeEventListener(STREAM_RECORDINGS_UPDATED_EVENT, handleDirectoryUpdate);
    };
  }, []);

  return {
    districts,
    branches,
    events,
    ministries,
    serviceSchedules,
    streams,
    publicRecordings,
    cms,
    leaders,
    churchSettingsLogo,
    loading,
    error
  };
}

function PublicDataNotice({ loading, error }: { loading: boolean; error: string | null }) {
  if (loading) return <div className="fhbc-data-notice">Loading church information…</div>;
  if (error) {
    return (
      <div className="fhbc-data-notice fhbc-data-error">
        Some church information is temporarily unavailable. Please try again later.
      </div>
    );
  }
  return null;
}

function publicDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value || 'Date to be confirmed'
    : new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}
function publicTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date);
}
function publicBranchAddress(branch: ChurchBranch): string {
  return [branch.address, branch.city, branch.state, branch.country].filter(Boolean).join(', ');
}
function publicBranchDirections(branch: ChurchBranch): string {
  const query =
    typeof branch.latitude === 'number' && typeof branch.longitude === 'number'
      ? `${branch.latitude},${branch.longitude}`
      : publicBranchAddress(branch);
  return query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : '';
}

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function formatScheduleTime(value: string): string {
  const parts = String(value || '').split(':');
  const hour = Number(parts[0]);
  const minute = Number(parts[1] || '0');
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return String(value || '').slice(0, 5);
  const period = hour >= 12 ? 'PM' : 'AM';
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12}:${String(minute).padStart(2, '0')} ${period}`;
}

function formatEventScopeLabel(
  event: ChurchEvent,
  districts: District[],
  branches: ChurchBranch[]
): string {
  const level = resolveEventLevel(event);
  if (level === 'church') {
    const hostBranch = event.branch_id ? branches.find(b => b.id === event.branch_id) : null;
    return hostBranch ? `General Church · Hosted at ${hostBranch.name}` : 'All Districts & Branches';
  }
  if (level === 'district') {
    const dist =
      (event.district_id && districts.find(d => d.id === event.district_id)) ||
      (event.branch_id ? districts.find(d => d.id === branches.find(b => b.id === event.branch_id)?.district_id) : null);
    return dist ? `${dist.name}` : 'District Fellowship';
  }
  const branch = event.branch_id ? branches.find(b => b.id === event.branch_id) : null;
  return branch?.name || event.location || 'Local Congregation';
}

function collectBranchPhotos(branch: ChurchBranch): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (raw: unknown) => {
    const cleaned = sanitizeBranchImageUrl(raw);
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
    }
  };
  push(branch.image_url);
  if (Array.isArray(branch.gallery_images)) {
    branch.gallery_images.forEach(push);
  }
  return out;
}

function EventBannerGraphic({ event }: { event: ChurchEvent }) {
  const level = resolveEventLevel(event);
  const levelMeta = getEventLevelMeta(level);
  const startDateObj = new Date(event.start_time);
  const monthAbbr = Number.isNaN(startDateObj.getTime())
    ? 'EVENT'
    : new Intl.DateTimeFormat(undefined, { month: 'short' }).format(startDateObj).toUpperCase();
  const dayNum = Number.isNaN(startDateObj.getTime()) ? '--' : String(startDateObj.getDate());
  const accentColor = level === 'church' ? '#c49a55' : level === 'district' ? '#60a5fa' : '#e9c58e';

  return (
    <div className="fhbc-event-art-fallback" role="img" aria-label={`${event.title} programme artwork`}>
      <svg viewBox="0 0 640 360" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <linearGradient id={`fhbc-evt-bg-${level}`} x1="0" y1="0" x2="640" y2="360" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#091d38" />
            <stop offset="60%" stopColor="#102c55" />
            <stop offset="100%" stopColor="#183d6e" />
          </linearGradient>
        </defs>
        <rect width="640" height="360" fill={`url(#fhbc-evt-bg-${level})`} />
        <circle cx="520" cy="84" r="96" fill={accentColor} fillOpacity="0.1" />
        <circle cx="520" cy="84" r="52" fill={accentColor} fillOpacity="0.14" />
        <path d="M190 360V176C190 107.517 248.203 52 320 52C391.797 52 450 107.517 450 176V360" stroke={accentColor} strokeOpacity="0.28" strokeWidth="1.5" />
        <path d="M244 360V196C244 150.713 278.026 114 320 114C361.974 114 396 150.713 396 196V360" stroke={accentColor} strokeOpacity="0.4" strokeWidth="1.5" />
        <path d="M320 144V228M288 176H352" stroke={accentColor} strokeOpacity="0.65" strokeWidth="3" strokeLinecap="round" />
        <line x1="40" y1="308" x2="600" y2="308" stroke={accentColor} strokeOpacity="0.35" strokeWidth="1.2" />
      </svg>
      <div className="fhbc-event-art-overlay">
        <div className="fhbc-event-art-date">
          <span>{monthAbbr}</span>
          <strong>{dayNum}</strong>
        </div>
        <div className="fhbc-event-art-label">
          <span>{levelMeta.shortLabel}</span>
          <strong>{event.category}</strong>
        </div>
      </div>
    </div>
  );
}

function EventCoverMedia({ event }: { event: ChurchEvent }) {
  const safeUrl = sanitizeCmsImageUrl(event.featured_image);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [safeUrl]);

  if (!safeUrl || imgFailed) {
    return <EventBannerGraphic event={event} />;
  }

  return (
    <img
      src={safeUrl}
      alt={event.title}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
    />
  );
}

function LocationsDirectory({ data }: { data: PublicChurchData }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDistrictId, setSelectedDistrictId] = useState<string>('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const filterPopoverRef = useRef<HTMLDivElement | null>(null);
  const section = data.cms.locationsSection;

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const branchMatches = (branch: ChurchBranch) => {
    if (!normalizedQuery) return true;
    const haystack = [
      branch.name,
      branch.address,
      branch.city,
      branch.state,
      branch.state_or_region,
      branch.country
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(normalizedQuery);
  };

  const activeDistrictGroups = data.districts
    .map(district => ({
      district,
      branches: data.branches.filter(b => b.district_id === district.id)
    }))
    .filter(group => group.branches.length > 0);

  const standaloneBranches = data.branches.filter(b => !b.district_id);

  const filteredDistrictGroups = activeDistrictGroups
    .filter(group => selectedDistrictId === 'all' || selectedDistrictId === group.district.id)
    .map(group => ({
      district: group.district,
      branches: group.branches.filter(branchMatches)
    }))
    .filter(group => group.branches.length > 0);

  const filteredStandaloneBranches =
    selectedDistrictId === 'all' || selectedDistrictId === 'standalone'
      ? standaloneBranches.filter(branchMatches)
      : [];

  const totalMatchingBranches =
    filteredDistrictGroups.reduce((sum, group) => sum + group.branches.length, 0) +
    filteredStandaloneBranches.length;

  useEffect(() => {
    if (!filterOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (filterPopoverRef.current && !filterPopoverRef.current.contains(event.target as Node)) {
        setFilterOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFilterOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [filterOpen]);

  const activeDistrictFilterLabel =
    selectedDistrictId === 'all'
      ? ''
      : selectedDistrictId === 'standalone'
        ? section.standaloneHeading || 'Central Congregations'
        : activeDistrictGroups.find(g => g.district.id === selectedDistrictId)?.district.name || 'Selected District';

  const renderBranchCard = (branch: ChurchBranch, index = 0) => {
    const schedules = data.serviceSchedules.filter(s => s.branch_id === branch.id);
    const hasCoords = typeof branch.latitude === 'number' && typeof branch.longitude === 'number';
    const directionsUrl = publicBranchDirections(branch);
    const addressLine = publicBranchAddress(branch) || 'Address to be confirmed';
    const photos = collectBranchPhotos(branch);
    const fallbackBranchPhotos = [locationsHeroCampusImg, aboutChurchImg, socialGroupGeneralImg];
    const coverUrl = photos[0] || fallbackBranchPhotos[index % fallbackBranchPhotos.length];
    const branchPath = `/locations/${encodeURIComponent(branch.id)}`;

    return (
      <article className="fhbc-public-card has-cover" key={branch.id}>
        <Link to={branchPath} className="fhbc-public-card-cover" aria-label={`Open ${branch.name} page`}>
          <img
            src={coverUrl}
            alt={branch.name}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={event => {
              const target = event.currentTarget;
              if (target.src !== locationsHeroCampusImg) {
                target.src = locationsHeroCampusImg;
              }
            }}
          />
          {photos.length > 1 && (
            <span className="fhbc-public-card-photo-count">
              <ImageIcon size={12} aria-hidden="true" />
              {photos.length} photos
            </span>
          )}
        </Link>
        <div className="fhbc-public-card-inner">
          <div className="fhbc-public-card-body">
            <div className="fhbc-public-card-kicker">
              <span>{branch.is_main_branch ? 'Main Congregation' : 'Local Congregation'}</span>
              {hasCoords && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>GPS Verified</span>
                </>
              )}
              {branch.pastor_name && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Pastor {branch.pastor_name}</span>
                </>
              )}
            </div>
            <h4>
              <Link to={branchPath} className="fhbc-branch-title-link">
                {branch.name}
              </Link>
            </h4>
            {branch.description && <p className="fhbc-branch-excerpt">{branch.description}</p>}
            <div className="fhbc-branch-meta-row">
              <p className="fhbc-branch-address">
                <MapPin size={14} aria-hidden="true" />
                <span>{addressLine}</span>
              </p>
              {(branch.phone || branch.email) && (
                <div className="fhbc-branch-contact-inline">
                  {branch.phone && (
                    <span>
                      <Phone size={13} aria-hidden="true" />
                      {branch.phone}
                    </span>
                  )}
                  {branch.email && (
                    <span>
                      <Mail size={13} aria-hidden="true" />
                      {branch.email}
                    </span>
                  )}
                </div>
              )}
            </div>
            {section.showServiceTimes && schedules.length > 0 && (
              <div className="fhbc-branch-service-list">
                <strong>Weekly Service Schedule</strong>
                <div className="fhbc-branch-service-items">
                  {schedules.map(schedule => (
                    <div key={schedule.id}>
                      <span>
                        {WEEKDAY_NAMES[schedule.day_of_week] || 'Weekly'} · {schedule.title}
                      </span>
                      <time>
                        {formatScheduleTime(schedule.start_time)}
                        {schedule.end_time ? ` – ${formatScheduleTime(schedule.end_time)}` : ''}
                      </time>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="fhbc-branch-actions">
              <Link to={branchPath} className="fhbc-branch-action-primary">
                <span>View branch page</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
              {directionsUrl && (
                <a href={directionsUrl} target="_blank" rel="noreferrer" className="fhbc-branch-action-secondary">
                  <Compass size={14} aria-hidden="true" />
                  <span>Directions</span>
                  <ArrowUpRight size={13} aria-hidden="true" />
                </a>
              )}
              <Link to={`/events?branch=${encodeURIComponent(branch.id)}`} className="fhbc-branch-action-secondary">
                <CalendarDays size={14} aria-hidden="true" />
                <span>Branch events</span>
              </Link>
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <>
      <PublicDataNotice loading={data.loading} error={data.error} />

      {!data.loading && !data.error && data.branches.length > 0 && (
        <>
          {section.showSearchFilter && (
            <div className="fhbc-directory-toolbar fhbc-social-toolbar">
              <div className="fhbc-social-search-row">
                <div className="fhbc-directory-search">
                  <Search size={16} aria-hidden="true" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Search branch name, street, or city…"
                    aria-label="Search church branches by name, street, or city"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear location search"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                <div className="fhbc-social-filter-wrap" ref={filterPopoverRef}>
                  <button
                    type="button"
                    className={`fhbc-social-filter-btn ${filterOpen || selectedDistrictId !== 'all' ? 'is-active' : ''}`}
                    onClick={() => setFilterOpen(prev => !prev)}
                    aria-expanded={filterOpen}
                    aria-haspopup="true"
                    aria-label={
                      selectedDistrictId !== 'all'
                        ? 'Filter locations by district (1 active)'
                        : 'Filter locations by district'
                    }
                    title="Filter by district"
                  >
                    <SlidersHorizontal size={17} aria-hidden="true" />
                    {selectedDistrictId !== 'all' && <span className="fhbc-social-filter-badge">1</span>}
                  </button>

                  {filterOpen && (
                    <div className="fhbc-social-filter-popover" role="region" aria-label="Filter locations">
                      <div className="fhbc-social-filter-head">
                        <strong>Filter Locations</strong>
                        {selectedDistrictId !== 'all' && (
                          <button
                            type="button"
                            className="fhbc-social-filter-reset"
                            onClick={() => setSelectedDistrictId('all')}
                          >
                            Reset
                          </button>
                        )}
                      </div>

                      <div className="fhbc-social-filter-field">
                        <label htmlFor="fhbc-locations-district-select">District / Congregation Group</label>
                        <select
                          id="fhbc-locations-district-select"
                          value={selectedDistrictId}
                          onChange={e => setSelectedDistrictId(e.target.value)}
                          className="fhbc-toolbar-select"
                        >
                          <option value="all">All districts ({data.branches.length})</option>
                          {activeDistrictGroups.map(({ district, branches }) => (
                            <option key={district.id} value={district.id}>
                              {district.name} ({branches.length})
                            </option>
                          ))}
                          {standaloneBranches.length > 0 && (
                            <option value="standalone">
                              {section.standaloneHeading || 'Central Congregations'} ({standaloneBranches.length})
                            </option>
                          )}
                        </select>
                      </div>

                      <div className="fhbc-social-filter-footer">
                        <span>
                          {totalMatchingBranches} {totalMatchingBranches === 1 ? 'branch' : 'branches'} shown
                        </span>
                        <button
                          type="button"
                          className="fhbc-social-filter-done"
                          onClick={() => setFilterOpen(false)}
                        >
                          Done
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {selectedDistrictId !== 'all' && (
                <div className="fhbc-social-active-filters" aria-live="polite">
                  <span>
                    Showing <strong>{totalMatchingBranches}</strong> of {data.branches.length} ·{' '}
                    {activeDistrictFilterLabel}
                  </span>
                  <button type="button" onClick={() => setSelectedDistrictId('all')}>
                    Clear filter
                  </button>
                </div>
              )}
            </div>
          )}

          {totalMatchingBranches === 0 ? (
            <div className="fhbc-empty">
              <div className="fhbc-empty-icon">
                <MapPin size={24} />
              </div>
              <h3>No branches match your search</h3>
              <p>Try a different city or branch name, or view all church districts.</p>
              <button
                type="button"
                className="fhbc-empty-reset"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedDistrictId('all');
                }}
              >
                Show all locations
              </button>
            </div>
          ) : (
            <>
              {filteredDistrictGroups.map(({ district, branches }) => (
                <section className="fhbc-public-district" key={district.id}>
                  <div className="fhbc-public-district-heading">
                    <div>
                      <span>DISTRICT</span>
                      <h3>{district.name}</h3>
                      <p>
                        {[district.region, district.country].filter(Boolean).join(' · ') ||
                          'Regional Fellowship District'}
                        {district.description ? ` — ${district.description}` : ''}
                      </p>
                    </div>
                    <span className="fhbc-branch-count">
                      {branches.length} {branches.length === 1 ? 'branch' : 'branches'}
                    </span>
                  </div>
                  <div className="fhbc-public-branch-grid">{branches.map(renderBranchCard)}</div>
                </section>
              ))}

              {filteredStandaloneBranches.length > 0 && (
                <section className="fhbc-public-district">
                  <div className="fhbc-public-district-heading">
                    <div>
                      <span>CHURCH FAMILY</span>
                      <h3>{section.standaloneHeading}</h3>
                      <p>{section.standaloneSubtext}</p>
                    </div>
                    <span className="fhbc-branch-count">
                      {filteredStandaloneBranches.length}{' '}
                      {filteredStandaloneBranches.length === 1 ? 'branch' : 'branches'}
                    </span>
                  </div>
                  <div className="fhbc-public-branch-grid">
                    {filteredStandaloneBranches.map(renderBranchCard)}
                  </div>
                </section>
              )}
            </>
          )}

          {section.visitCtaTitle && (
            <div className="fhbc-page-callout">
              <div>
                <h3>{section.visitCtaTitle}</h3>
                <p>{section.visitCtaBody}</p>
              </div>
              <Link to="/contact" className="fhbc-button fhbc-button-red">
                {section.visitCtaButtonLabel || 'Contact Church Office'} <ArrowRight size={16} />
              </Link>
            </div>
          )}
        </>
      )}

      {!data.loading && !data.error && data.branches.length === 0 && (
        <EmptyPublicState
          title="Branch information coming soon"
          text="Branch locations will appear here when they have been added to the church directory."
        />
      )}
    </>
  );
}

function SocialGroupsDirectory({ data }: { data: PublicChurchData }) {
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedBranchId, setSelectedBranchId] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [activeGroup, setActiveGroup] = useState<Ministry | null>(null);
  const filterPopoverRef = useRef<HTMLDivElement | null>(null);
  const section = data.cms.socialGroupsSection;

  const allSocialGroups = data.ministries.filter(
    ministry => ministry.entity_type === 'fellowship' || ministry.type === 'social_fellowship'
  );

  const categories = Array.from(
    new Set(allSocialGroups.map(g => (g.category || '').trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const groupBranchIds = Array.from(
    new Set(allSocialGroups.map(g => g.branch_id).filter((id): id is string => Boolean(id)))
  );
  const branchOptions = data.branches.filter(b => groupBranchIds.includes(b.id));

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleGroups = allSocialGroups.filter(group => {
    const matchesCat =
      selectedCategory === 'All' ||
      (group.category || '').trim().toLowerCase() === selectedCategory.toLowerCase();
    const matchesBranch = selectedBranchId === 'all' || group.branch_id === selectedBranchId;
    const matchesSearch =
      !normalizedQuery ||
      [group.name, group.description, group.category, group.meeting_time, group.leader_name]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(normalizedQuery);
    return matchesCat && matchesBranch && matchesSearch;
  });

  const activeFilterCount = (selectedCategory !== 'All' ? 1 : 0) + (selectedBranchId !== 'all' ? 1 : 0);

  useEffect(() => {
    if (!filterOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (filterPopoverRef.current && !filterPopoverRef.current.contains(event.target as Node)) {
        setFilterOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFilterOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [filterOpen]);

  useEffect(() => {
    if (!activeGroup) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActiveGroup(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activeGroup]);

  const getBranchName = (branchId?: string | null) =>
    branchId ? data.branches.find(b => b.id === branchId)?.name || 'Church-wide Fellowship' : 'Church-wide Fellowship';

  const hasGroupFacts = Boolean(
    activeGroup &&
      (activeGroup.meeting_time ||
        activeGroup.leader_name ||
        (typeof activeGroup.member_count === 'number' && activeGroup.member_count > 0))
  );

  return (
    <>
      <SectionHeading eyebrow={section.eyebrow} title={section.title} text={section.lead} />
      <PublicDataNotice loading={data.loading} error={data.error} />

      {!data.loading && !data.error && allSocialGroups.length > 0 ? (
        <>
          {section.showCategoryFilter && (
            <div className="fhbc-directory-toolbar fhbc-social-toolbar">
              <div className="fhbc-social-search-row">
                <div className="fhbc-directory-search">
                  <Search size={16} aria-hidden="true" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Search fellowships by focus, day, or leader…"
                    aria-label="Search social groups"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear social group search"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                <div className="fhbc-social-filter-wrap" ref={filterPopoverRef}>
                  <button
                    type="button"
                    className={`fhbc-social-filter-btn ${filterOpen || activeFilterCount > 0 ? 'is-active' : ''}`}
                    onClick={() => setFilterOpen(prev => !prev)}
                    aria-expanded={filterOpen}
                    aria-haspopup="true"
                    aria-label={
                      activeFilterCount > 0
                        ? `Filter fellowships (${activeFilterCount} active)`
                        : 'Filter fellowships'
                    }
                    title="Filter fellowships"
                  >
                    <SlidersHorizontal size={17} aria-hidden="true" />
                    {activeFilterCount > 0 && (
                      <span className="fhbc-social-filter-badge">{activeFilterCount}</span>
                    )}
                  </button>

                  {filterOpen && (
                    <div className="fhbc-social-filter-popover" role="region" aria-label="Fellowship filters">
                      <div className="fhbc-social-filter-head">
                        <strong>Filter Fellowships</strong>
                        {activeFilterCount > 0 && (
                          <button
                            type="button"
                            className="fhbc-social-filter-reset"
                            onClick={() => {
                              setSelectedCategory('All');
                              setSelectedBranchId('all');
                            }}
                          >
                            Reset
                          </button>
                        )}
                      </div>

                      <div className="fhbc-social-filter-field">
                        <label htmlFor="fhbc-social-category-select">Category</label>
                        <select
                          id="fhbc-social-category-select"
                          value={selectedCategory}
                          onChange={e => setSelectedCategory(e.target.value)}
                          className="fhbc-toolbar-select"
                        >
                          <option value="All">All categories ({allSocialGroups.length})</option>
                          {categories.map(category => {
                            const count = allSocialGroups.filter(
                              g => (g.category || '').trim().toLowerCase() === category.toLowerCase()
                            ).length;
                            return (
                              <option key={category} value={category}>
                                {category} ({count})
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      {branchOptions.length > 1 && (
                        <div className="fhbc-social-filter-field">
                          <label htmlFor="fhbc-social-branch-select">Branch</label>
                          <select
                            id="fhbc-social-branch-select"
                            value={selectedBranchId}
                            onChange={e => setSelectedBranchId(e.target.value)}
                            className="fhbc-toolbar-select"
                          >
                            <option value="all">All branches</option>
                            {branchOptions.map(branch => (
                              <option key={branch.id} value={branch.id}>
                                {branch.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div className="fhbc-social-filter-footer">
                        <span>
                          {visibleGroups.length} {visibleGroups.length === 1 ? 'group' : 'groups'} shown
                        </span>
                        <button
                          type="button"
                          className="fhbc-social-filter-done"
                          onClick={() => setFilterOpen(false)}
                        >
                          Done
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {activeFilterCount > 0 && (
                <div className="fhbc-social-active-filters" aria-live="polite">
                  <span>
                    Showing <strong>{visibleGroups.length}</strong> of {allSocialGroups.length}
                    {selectedCategory !== 'All' ? ` · ${selectedCategory}` : ''}
                    {selectedBranchId !== 'all'
                      ? ` · ${branchOptions.find(b => b.id === selectedBranchId)?.name || 'Branch'}`
                      : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory('All');
                      setSelectedBranchId('all');
                    }}
                  >
                    Clear filters
                  </button>
                </div>
              )}
            </div>
          )}

          {visibleGroups.length > 0 ? (
            <div className="fhbc-social-editorial-grid">
              {visibleGroups.map(ministry => {
                const image = resolveSocialGroupImage(ministry);
                const branchLabel = getBranchName(ministry.branch_id);
                const metaParts = [
                  ministry.category || 'Fellowship',
                  section.showBranchInfo ? branchLabel : ''
                ].filter(Boolean);

                return (
                  <article className="fhbc-social-card" key={ministry.id}>
                    <button
                      type="button"
                      className="fhbc-social-card-trigger"
                      onClick={() => setActiveGroup(ministry)}
                      aria-label={`View details for ${ministry.name}`}
                    >
                      <div className="fhbc-social-card-media">
                        <img
                          src={image}
                          alt={ministry.name}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          onError={e => {
                            if (e.currentTarget.src !== socialGroupGeneralImg) {
                              e.currentTarget.src = socialGroupGeneralImg;
                            }
                          }}
                        />
                        <div className="fhbc-social-card-scrim" aria-hidden="true" />
                      </div>
                      <div className="fhbc-social-card-body">
                        <div className="fhbc-social-card-meta">
                          {metaParts.map((part, idx) => (
                            <React.Fragment key={part}>
                              {idx > 0 && <span aria-hidden="true">·</span>}
                              <span>{part}</span>
                            </React.Fragment>
                          ))}
                        </div>
                        <h3>{ministry.name}</h3>
                        <p>
                          {ministry.description ||
                            'Gathering together for Scripture encouragement, prayer, and Christian friendship.'}
                        </p>
                        <div className="fhbc-social-card-footer">
                          {section.showMeetingSchedule && ministry.meeting_time ? (
                            <span className="fhbc-social-schedule">
                              <Clock3 size={13} aria-hidden="true" />
                              <span>{ministry.meeting_time}</span>
                            </span>
                          ) : (
                            <span className="fhbc-social-schedule">
                              <Users size={13} aria-hidden="true" />
                              <span>Open fellowship</span>
                            </span>
                          )}
                          <span className="fhbc-social-more">
                            Details <ArrowRight size={13} aria-hidden="true" />
                          </span>
                        </div>
                      </div>
                    </button>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="fhbc-empty">
              <div className="fhbc-empty-icon">
                <HeartHandshake size={24} />
              </div>
              <h3>No social groups match your filter</h3>
              <p>Try clearing your search or choosing another fellowship category.</p>
              <button
                type="button"
                className="fhbc-empty-reset"
                onClick={() => {
                  setSelectedCategory('All');
                  setSelectedBranchId('all');
                  setSearchQuery('');
                }}
              >
                Show all fellowships
              </button>
            </div>
          )}

          {section.joinCtaTitle && (
            <div className="fhbc-page-callout">
              <div>
                <h3>{section.joinCtaTitle}</h3>
                <p>{section.joinCtaBody}</p>
              </div>
              <Link to="/auth" className="fhbc-button fhbc-button-red">
                {section.joinCtaButtonLabel || 'Open Member Portal'} <ArrowRight size={16} />
              </Link>
            </div>
          )}
        </>
      ) : !data.loading && !data.error ? (
        <EmptyPublicState
          title="Social groups coming soon"
          text="Our social groups will appear here once branch leaders publish active fellowships in the Ministry workspace."
        />
      ) : null}

      {activeGroup && (
        <div
          className="fhbc-group-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="fhbc-group-modal-title"
          onClick={event => {
            if (event.target === event.currentTarget) setActiveGroup(null);
          }}
        >
          <div className="fhbc-group-modal">
            <button
              type="button"
              className="fhbc-group-modal-close"
              onClick={() => setActiveGroup(null)}
              aria-label="Close group details"
              autoFocus
            >
              <X size={19} strokeWidth={2.5} />
            </button>
            <div className="fhbc-group-modal-media">
              <img
                src={resolveSocialGroupImage(activeGroup)}
                alt={activeGroup.name}
                referrerPolicy="no-referrer"
                onError={e => {
                  if (e.currentTarget.src !== socialGroupGeneralImg) {
                    e.currentTarget.src = socialGroupGeneralImg;
                  }
                }}
              />
            </div>
            <div className="fhbc-group-modal-body">
              <div className="fhbc-social-card-meta">
                <span>{activeGroup.category || 'Fellowship'}</span>
                <span aria-hidden="true">·</span>
                <span>{getBranchName(activeGroup.branch_id)}</span>
              </div>
              <h3 id="fhbc-group-modal-title">{activeGroup.name}</h3>
              <p className="fhbc-group-modal-desc">
                {activeGroup.description ||
                  'Welcome to our church fellowship group where members encourage one another in faith and prayer.'}
              </p>

              {hasGroupFacts && (
                <dl className="fhbc-group-modal-facts">
                  {activeGroup.meeting_time && (
                    <div>
                      <dt>Meeting Schedule</dt>
                      <dd>{activeGroup.meeting_time}</dd>
                    </div>
                  )}
                  {activeGroup.leader_name && (
                    <div>
                      <dt>Group Coordinator</dt>
                      <dd>{activeGroup.leader_name}</dd>
                    </div>
                  )}
                  {typeof activeGroup.member_count === 'number' && activeGroup.member_count > 0 && (
                    <div>
                      <dt>Active Members</dt>
                      <dd>{activeGroup.member_count}</dd>
                    </div>
                  )}
                </dl>
              )}

              {Array.isArray(activeGroup.roles_and_responsibilities) &&
                activeGroup.roles_and_responsibilities.length > 0 && (
                  <div className="fhbc-group-modal-focus">
                    <strong>Fellowship Focus Areas</strong>
                    <ul>
                      {activeGroup.roles_and_responsibilities.slice(0, 6).map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

              <div className="fhbc-group-modal-actions">
                <Link to="/auth" className="fhbc-button fhbc-button-red" onClick={() => setActiveGroup(null)}>
                  Request to Join in Portal <ArrowRight size={15} />
                </Link>
                <Link to="/contact" className="fhbc-text-link" onClick={() => setActiveGroup(null)}>
                  Ask the Church Office <ArrowRight size={15} />
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function BranchDetailPage({ branchId, data }: { branchId: string; data: PublicChurchData }) {
  const [selectedPhotoIdx, setSelectedPhotoIdx] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [pastorImgFailed, setPastorImgFailed] = useState(false);

  const branch = data.branches.find(b => b.id === branchId) || null;
  const district = branch?.district_id ? data.districts.find(d => d.id === branch.district_id) || null : null;
  const photos = branch ? collectBranchPhotos(branch) : [];

  useEffect(() => {
    setSelectedPhotoIdx(0);
    setLightboxOpen(false);
    setHeroImgFailed(false);
    setPastorImgFailed(false);
  }, [branchId]);

  useEffect(() => {
    if (!lightboxOpen || photos.length === 0) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setLightboxOpen(false);
      } else if (event.key === 'ArrowRight') {
        setSelectedPhotoIdx(prev => (prev + 1) % photos.length);
      } else if (event.key === 'ArrowLeft') {
        setSelectedPhotoIdx(prev => (prev - 1 + photos.length) % photos.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [lightboxOpen, photos.length]);

  const activePhotoIndex = photos.length > 0 ? Math.min(selectedPhotoIdx, photos.length - 1) : 0;
  const activePhotoUrl = photos[activePhotoIndex] || null;
  const heroBgUrl = (!heroImgFailed && photos[0]) ? photos[0] : locationsHeroCampusImg;
  const addressLine = branch ? publicBranchAddress(branch) : '';
  const directionsUrl = branch ? publicBranchDirections(branch) : '';
  const hasCoords = Boolean(branch && typeof branch.latitude === 'number' && typeof branch.longitude === 'number');

  const branchSchedules = branch ? data.serviceSchedules.filter(s => s.branch_id === branch.id) : [];

  const branchMinistries = branch
    ? data.ministries.filter(m => m.branch_id === branch.id || !m.branch_id)
    : [];

  const branchEvents = branch
    ? data.events.filter(evt => {
        const level = resolveEventLevel(evt);
        if (level === 'church') return true;
        if (level === 'district') {
          return Boolean((branch.district_id && evt.district_id === branch.district_id) || evt.branch_id === branch.id);
        }
        return evt.branch_id === branch.id;
      })
    : [];

  const branchStreams = branch
    ? data.streams.filter(stream => stream.branch_id === branch.id || !stream.branch_id)
    : [];

  if (data.loading) {
    return (
      <main className="fhbc-inner-page">
        <section className="fhbc-page-hero has-bg-image fhbc-branch-hero">
          <img src={locationsHeroCampusImg} alt="" aria-hidden="true" className="fhbc-page-hero-bg" />
          <div className="fhbc-page-hero-scrim" aria-hidden="true" />
          <div className="fhbc-container">
            <span className="fhbc-eyebrow fhbc-eyebrow-light">OUR LOCATIONS</span>
            <h1>Loading Branch Details…</h1>
            <div className="fhbc-breadcrumb">
              <Link to="/">Home</Link>
              <ChevronRight size={14} />
              <Link to="/locations">Our Locations</Link>
            </div>
          </div>
        </section>
        <section className="fhbc-container fhbc-page-content">
          <PublicDataNotice loading error={null} />
        </section>
      </main>
    );
  }

  if (data.error) {
    return (
      <main className="fhbc-inner-page">
        <section className="fhbc-page-hero has-bg-image fhbc-branch-hero">
          <img src={locationsHeroCampusImg} alt="" aria-hidden="true" className="fhbc-page-hero-bg" />
          <div className="fhbc-page-hero-scrim" aria-hidden="true" />
          <div className="fhbc-container">
            <span className="fhbc-eyebrow fhbc-eyebrow-light">OUR LOCATIONS</span>
            <h1>Church Branch Information</h1>
            <div className="fhbc-breadcrumb">
              <Link to="/">Home</Link>
              <ChevronRight size={14} />
              <Link to="/locations">Our Locations</Link>
            </div>
          </div>
        </section>
        <section className="fhbc-container fhbc-page-content">
          <PublicDataNotice loading={false} error={data.error} />
        </section>
      </main>
    );
  }

  if (!branch) {
    return (
      <main className="fhbc-inner-page">
        <section className="fhbc-page-hero has-bg-image fhbc-branch-hero">
          <img src={locationsHeroCampusImg} alt="" aria-hidden="true" className="fhbc-page-hero-bg" />
          <div className="fhbc-page-hero-scrim" aria-hidden="true" />
          <div className="fhbc-container">
            <span className="fhbc-eyebrow fhbc-eyebrow-light">OUR LOCATIONS</span>
            <h1>Branch Not Found</h1>
            <p>This congregation page could not be located in our active branch directory.</p>
            <div className="fhbc-breadcrumb">
              <Link to="/">Home</Link>
              <ChevronRight size={14} />
              <Link to="/locations">Our Locations</Link>
            </div>
          </div>
        </section>
        <section className="fhbc-container fhbc-page-content">
          <EmptyPublicState
            title="We could not find this branch"
            text="Browse our active districts and local congregations to find worship times and directions."
          />
          <div className="fhbc-branch-not-found-cta">
            <Link to="/locations" className="fhbc-button fhbc-button-red">
              <ArrowLeft size={16} /> Browse all locations
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="fhbc-inner-page">
      <section className="fhbc-page-hero has-bg-image fhbc-branch-hero">
        <img
          src={heroBgUrl}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="fhbc-page-hero-bg"
          onError={() => {
            if (!heroImgFailed && photos[0]) {
              setHeroImgFailed(true);
            }
          }}
        />
        <div className="fhbc-page-hero-scrim" aria-hidden="true" />
        <div className="fhbc-container">
          <span className="fhbc-eyebrow fhbc-eyebrow-light">
            {[district?.name, branch.is_main_branch ? 'MAIN CONGREGATION' : 'LOCAL CONGREGATION']
              .filter(Boolean)
              .join(' · ')}
          </span>
          <h1>{branch.name}</h1>
          <p>{addressLine || 'Faith Healing Bible Church congregation serving the local community.'}</p>
          <div className="fhbc-branch-hero-actions">
            {directionsUrl && (
              <a href={directionsUrl} target="_blank" rel="noreferrer" className="fhbc-button fhbc-button-red">
                <Compass size={16} /> Get Directions <ArrowUpRight size={15} />
              </a>
            )}
            <Link to="/auth" className="fhbc-button fhbc-button-outline">
              Open Member Portal
            </Link>
            <Link to="/locations" className="fhbc-branch-back-link">
              <ArrowLeft size={15} /> All Locations
            </Link>
          </div>
          <div className="fhbc-breadcrumb">
            <Link to="/">Home</Link>
            <ChevronRight size={14} />
            <Link to="/locations">Our Locations</Link>
            <ChevronRight size={14} />
            <span>{branch.name}</span>
          </div>
        </div>
      </section>

      <section className="fhbc-container fhbc-page-content fhbc-branch-page-content">
        {activePhotoUrl && (
          <div className="fhbc-branch-media-stage">
            <button
              type="button"
              className="fhbc-branch-hero-media"
              onClick={() => setLightboxOpen(true)}
              aria-label={`Expand campus photo ${activePhotoIndex + 1} of ${photos.length}`}
            >
              <img src={activePhotoUrl} alt={`${branch.name} campus`} referrerPolicy="no-referrer" />
              <span className="fhbc-branch-photo-caption">
                Photo {activePhotoIndex + 1} of {photos.length} · Click to expand
              </span>
            </button>
            {photos.length > 1 && (
              <div className="fhbc-branch-gallery-strip" role="region" aria-label="Branch campus photo gallery">
                {photos.map((photoUrl, idx) => (
                  <button
                    key={photoUrl}
                    type="button"
                    onClick={() => setSelectedPhotoIdx(idx)}
                    className={idx === activePhotoIndex ? 'is-selected' : ''}
                    aria-label={`Show campus photo ${idx + 1}`}
                    aria-current={idx === activePhotoIndex ? 'true' : undefined}
                  >
                    <img src={photoUrl} alt={`${branch.name} view ${idx + 1}`} referrerPolicy="no-referrer" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="fhbc-branch-detail-grid">
          <article className="fhbc-branch-overview-panel">
            <span className="fhbc-eyebrow">ABOUT THIS CONGREGATION</span>
            <h2>Welcome to {branch.name}</h2>
            <p className="fhbc-branch-overview-copy">
              {branch.description?.trim() ||
                `${branch.name} gathers for Scripture-centered worship, earnest prayer, pastoral care, and vibrant Christian fellowship${district ? ` within the ${district.name}` : ''}. Visitors and families are warmly welcome at every gathering.`}
            </p>
            {district && (
              <div className="fhbc-branch-district-box">
                <strong>District Fellowship · {district.name}</strong>
                <p>
                  {[district.region, district.country].filter(Boolean).join(' · ') || 'Faith Healing Bible Church District'}
                  {district.description ? ` — ${district.description}` : ''}
                </p>
              </div>
            )}
          </article>

          <aside className="fhbc-branch-facts-card" aria-label="Branch contact and location details">
            <h3>Campus Details & Contact</h3>
            <dl>
              <div>
                <dt>Physical Address</dt>
                <dd>{addressLine || 'Address to be confirmed with church office'}</dd>
              </div>
              {branch.phone && (
                <div>
                  <dt>Branch Phone</dt>
                  <dd>
                    <a href={`tel:${branch.phone.replace(/\s+/g, '')}`}>{branch.phone}</a>
                  </dd>
                </div>
              )}
              {branch.email && (
                <div>
                  <dt>Branch Email</dt>
                  <dd>
                    <a href={`mailto:${branch.email}`}>{branch.email}</a>
                  </dd>
                </div>
              )}
              {hasCoords && (
                <div>
                  <dt>GPS Coordinates</dt>
                  <dd className="fhbc-tabular-coords">
                    {branch.latitude?.toFixed(5)}, {branch.longitude?.toFixed(5)}
                  </dd>
                </div>
              )}
            </dl>
            <div className="fhbc-branch-facts-actions">
              {directionsUrl && (
                <a href={directionsUrl} target="_blank" rel="noreferrer" className="fhbc-button fhbc-button-red">
                  <Compass size={15} /> Open in Google Maps
                </a>
              )}
              <Link to="/contact" className="fhbc-text-link">
                Contact General Church Office <ArrowRight size={15} />
              </Link>
            </div>
          </aside>
        </div>

        {(() => {
          const pastorName = branch.pastor_name?.trim() || '';
          const pastorTitle = branch.pastor_title?.trim() || 'Branch Pastor';
          const pastorBio = branch.pastor_bio?.trim() || '';
          const pastorPhone = branch.pastor_phone?.trim() || '';
          const pastorEmail = branch.pastor_email?.trim() || '';
          const pastorPhotoUrl = !pastorImgFailed ? sanitizeBranchImageUrl(branch.pastor_photo_url) : null;
          const hasPastorProfile = Boolean(pastorName || pastorBio || pastorPhone || pastorEmail || pastorPhotoUrl);
          if (!hasPastorProfile) return null;

          const pastorInitials =
            pastorName
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map(part => part.charAt(0).toUpperCase())
              .join('') || 'BP';

          return (
            <section className="fhbc-branch-pastor-section" aria-labelledby="branch-pastor-heading">
              <div className="fhbc-branch-pastor-card">
                <div className="fhbc-branch-pastor-media">
                  {pastorPhotoUrl ? (
                    <img
                      src={pastorPhotoUrl}
                      alt={pastorName ? `${pastorName} — ${pastorTitle}` : `${branch.name} ${pastorTitle}`}
                      referrerPolicy="no-referrer"
                      onError={() => setPastorImgFailed(true)}
                    />
                  ) : (
                    <div className="fhbc-branch-pastor-monogram" aria-hidden="true">
                      <span>{pastorInitials}</span>
                    </div>
                  )}
                </div>

                <div className="fhbc-branch-pastor-body">
                  <span className="fhbc-eyebrow">{pastorTitle}</span>
                  <h2 id="branch-pastor-heading">{pastorName || `${branch.name} Pastoral Office`}</h2>
                  {pastorBio && <p className="fhbc-branch-pastor-bio">{pastorBio}</p>}

                  {(pastorPhone || pastorEmail) && (
                    <div className="fhbc-branch-pastor-contacts">
                      {pastorPhone && (
                        <a
                          href={`tel:${pastorPhone.replace(/\s+/g, '')}`}
                          className="fhbc-event-action-btn fhbc-branch-pastor-contact-btn"
                        >
                          <Phone size={15} aria-hidden="true" />
                          <span>{pastorPhone}</span>
                        </a>
                      )}
                      {pastorEmail && (
                        <a
                          href={`mailto:${pastorEmail}`}
                          className="fhbc-event-action-btn fhbc-branch-pastor-contact-btn"
                        >
                          <Mail size={15} aria-hidden="true" />
                          <span>{pastorEmail}</span>
                        </a>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </section>
          );
        })()}

        <section className="fhbc-branch-sub-section" aria-labelledby="branch-services-heading">
          <div className="fhbc-branch-sub-header">
            <div>
              <span className="fhbc-eyebrow">WEEKLY WORSHIP</span>
              <h2 id="branch-services-heading">Regular Service Times</h2>
            </div>
            <Link to="/auth" className="fhbc-text-link">
              Member Portal <ArrowRight size={15} />
            </Link>
          </div>
          {branchSchedules.length > 0 ? (
            <div className="fhbc-branch-schedules-grid">
              {branchSchedules.map(schedule => (
                <article className="fhbc-branch-schedule-card" key={schedule.id}>
                  <span>{WEEKDAY_NAMES[schedule.day_of_week] || 'Weekly'}</span>
                  <h3>{schedule.title}</h3>
                  <time>
                    <Clock3 size={14} aria-hidden="true" />
                    {formatScheduleTime(schedule.start_time)}
                    {schedule.end_time ? ` – ${formatScheduleTime(schedule.end_time)}` : ''}
                  </time>
                  {schedule.description && <p>{schedule.description}</p>}
                </article>
              ))}
            </div>
          ) : (
            <p className="fhbc-branch-muted-note">
              Weekly service schedules for {branch.name} are being updated. Contact the branch or check upcoming events below.
            </p>
          )}
        </section>

        <section className="fhbc-branch-sub-section" aria-labelledby="branch-events-heading">
          <div className="fhbc-branch-sub-header">
            <div>
              <span className="fhbc-eyebrow">GATHERINGS & CONFERENCES</span>
              <h2 id="branch-events-heading">Upcoming Branch, District & Church Events</h2>
            </div>
            <Link to={`/events?branch=${encodeURIComponent(branch.id)}`} className="fhbc-text-link">
              View all events <ArrowRight size={15} />
            </Link>
          </div>
          {branchEvents.length > 0 ? (
            <div className="fhbc-public-event-grid">
              {branchEvents.slice(0, 6).map(evt => {
                const levelMeta = getEventLevelMeta(resolveEventLevel(evt));
                const scopeText = formatEventScopeLabel(evt, data.districts, data.branches);
                return (
                  <article className="fhbc-public-event" key={evt.id}>
                    <Link
                      to={`/events?event=${encodeURIComponent(evt.id)}`}
                      className="fhbc-public-event-media"
                      aria-label={`View details for ${evt.title}`}
                    >
                      <EventCoverMedia event={evt} />
                    </Link>
                    <div className="fhbc-public-event-content">
                      <span className="fhbc-event-category">
                        {levelMeta.label} · {evt.category}
                      </span>
                      <h3>{evt.title}</h3>
                      <p>{evt.description}</p>
                      <div className="fhbc-event-meta">
                        <span>
                          <CalendarDays size={15} />
                          {publicDate(evt.start_time)}
                        </span>
                        {publicTime(evt.start_time) && (
                          <span>
                            <Clock3 size={15} />
                            {publicTime(evt.start_time)}
                          </span>
                        )}
                        <span>
                          <MapPin size={15} />
                          {evt.location || scopeText}
                        </span>
                      </div>
                      <div className="fhbc-event-card-footer">
                        <small>{scopeText}</small>
                        <Link to={`/events?event=${encodeURIComponent(evt.id)}`} className="fhbc-event-detail-link">
                          Details <ArrowRight size={13} />
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="fhbc-branch-muted-note">
              No upcoming branch, district, or general church programmes are currently listed.
            </p>
          )}
        </section>

        <section className="fhbc-branch-sub-section" aria-labelledby="branch-ministries-heading">
          <div className="fhbc-branch-sub-header">
            <div>
              <span className="fhbc-eyebrow">FELLOWSHIP & SERVICE</span>
              <h2 id="branch-ministries-heading">Social Groups & Departments</h2>
            </div>
            <Link to="/ministries" className="fhbc-text-link">
              All social groups <ArrowRight size={15} />
            </Link>
          </div>
          {branchMinistries.length > 0 ? (
            <div className="fhbc-public-ministry-grid">
              {branchMinistries.slice(0, 6).map(ministry => (
                <article className="fhbc-public-ministry" key={ministry.id}>
                  <div className="fhbc-ministry-icon" aria-hidden="true">
                    <HeartHandshake size={19} />
                  </div>
                  <span className="fhbc-event-category">
                    {ministry.entity_type === 'department' || ministry.type === 'service_department'
                      ? 'Service Department'
                      : 'Social Group'}
                    {!ministry.branch_id ? ' · Church-Wide' : ''}
                  </span>
                  <h3>{ministry.name}</h3>
                  <p>
                    {ministry.description ||
                      'Serving and building community through Christian fellowship and faithful ministry.'}
                  </p>
                  {ministry.meeting_time && (
                    <div className="fhbc-ministry-meta">
                      <Clock3 size={14} aria-hidden="true" />
                      <span>{ministry.meeting_time}</span>
                    </div>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <p className="fhbc-branch-muted-note">
              Explore church-wide social groups and ministry departments in the Member Portal.
            </p>
          )}
        </section>

        {branchStreams.length > 0 && (
          <section className="fhbc-branch-sub-section" aria-labelledby="branch-streams-heading">
            <div className="fhbc-branch-sub-header">
              <div>
                <span className="fhbc-eyebrow">ONLINE WORSHIP</span>
                <h2 id="branch-streams-heading">Public Broadcasts &amp; Livestreams</h2>
              </div>
              <Link to="/media" className="fhbc-text-link">
                Open Media Centre <ArrowRight size={15} />
              </Link>
            </div>
            <div className="fhbc-branch-schedules-grid">
              {branchStreams.slice(0, 4).map(stream => (
                <article className="fhbc-branch-schedule-card" key={stream.id}>
                  <span>
                    <Radio size={13} aria-hidden="true" />{' '}
                    {stream.status === 'live'
                      ? 'Live Broadcast'
                      : stream.status === 'scheduled'
                        ? 'Scheduled Broadcast'
                        : 'Past Sermon Replay'}
                  </span>
                  <h3>{stream.title}</h3>
                  {stream.scheduled_start && (
                    <time>
                      <CalendarDays size={14} aria-hidden="true" />
                      {publicDate(stream.scheduled_start)}
                      {publicTime(stream.scheduled_start) ? ` · ${publicTime(stream.scheduled_start)}` : ''}
                    </time>
                  )}
                  {stream.description && <p>{stream.description}</p>}
                  <Link to={`/media?stream=${encodeURIComponent(stream.id)}`} className="fhbc-text-link">
                    {stream.status === 'live' ? 'Watch Live' : 'View in Media Centre'} <ArrowRight size={14} />
                  </Link>
                </article>
              ))}
            </div>
          </section>
        )}
      </section>

      {lightboxOpen && activePhotoUrl && (
        <div
          className="fhbc-branch-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`${branch.name} photo viewer`}
          onClick={event => {
            if (event.target === event.currentTarget) setLightboxOpen(false);
          }}
        >
          <button
            type="button"
            className="fhbc-branch-lightbox-close"
            onClick={() => setLightboxOpen(false)}
            aria-label="Close photo viewer"
            autoFocus
          >
            <X size={20} />
          </button>
          <div className="fhbc-branch-lightbox-inner">
            <img src={activePhotoUrl} alt={`${branch.name} photo ${activePhotoIndex + 1}`} referrerPolicy="no-referrer" />
            {photos.length > 1 && (
              <div className="fhbc-branch-lightbox-nav">
                <button
                  type="button"
                  onClick={() => setSelectedPhotoIdx((activePhotoIndex - 1 + photos.length) % photos.length)}
                  aria-label="Previous photo"
                >
                  <ChevronLeft size={18} /> Prev
                </button>
                <span>
                  {activePhotoIndex + 1} / {photos.length}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedPhotoIdx((activePhotoIndex + 1) % photos.length)}
                  aria-label="Next photo"
                >
                  Next <ChevronRight size={18} />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

const PUBLIC_EVENT_RSVP_STORAGE_KEY = 'fhbc_public_event_rsvps_v1';

function readStoredPublicRsvps(): Record<string, PublicEventRsvpResult> {
  try {
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return {};
    const raw = window.localStorage.getItem(PUBLIC_EVENT_RSVP_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, PublicEventRsvpResult>) : {};
  } catch {
    return {};
  }
}

function writeStoredPublicRsvp(eventId: string, confirmation: PublicEventRsvpResult): Record<string, PublicEventRsvpResult> {
  const next = { ...readStoredPublicRsvps(), [eventId]: confirmation };
  try {
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      window.localStorage.setItem(PUBLIC_EVENT_RSVP_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage quota errors cleanly
  }
  return next;
}

function EventsDirectory({ data }: { data: PublicChurchData }) {
  const location = useLocation();
  const navigate = useNavigate();
  const section = data.cms.eventsSection || DEFAULT_PUBLIC_WEBSITE_CMS.eventsSection;
  const routeEventMatch = location.pathname.match(/^\/events\/([^/]+)\/?$/);
  const routeEventId = routeEventMatch ? decodeURIComponent(routeEventMatch[1]) : '';

  const [selectedEventLevel, setSelectedEventLevel] = useState<'all' | EventLevel>('all');
  const [selectedDistrictId, setSelectedDistrictId] = useState('all');
  const [selectedBranchId, setSelectedBranchId] = useState('all');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeEvent, setActiveEvent] = useState<ChurchEvent | null>(null);
  const [rsvpPanelOpen, setRsvpPanelOpen] = useState(false);
  const [rsvpFullName, setRsvpFullName] = useState('');
  const [rsvpEmail, setRsvpEmail] = useState('');
  const [rsvpPhone, setRsvpPhone] = useState('');
  const [rsvpSubmitting, setRsvpSubmitting] = useState(false);
  const [rsvpError, setRsvpError] = useState<string | null>(null);
  const [rsvpConfirmations, setRsvpConfirmations] = useState<Record<string, PublicEventRsvpResult>>(() =>
    readStoredPublicRsvps()
  );

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const branchParam = params.get('branch');
    const districtParam = params.get('district');
    const levelParam = params.get('level');
    const categoryParam = params.get('category');
    const queryParam = params.get('q');
    const eventParam = routeEventId || params.get('event');

    if (districtParam) setSelectedDistrictId(districtParam);
    if (branchParam) setSelectedBranchId(branchParam);
    if (levelParam === 'branch' || levelParam === 'district' || levelParam === 'church') {
      setSelectedEventLevel(levelParam);
    }
    if (categoryParam) setSelectedCategory(categoryParam);
    if (queryParam !== null) setSearchQuery(queryParam);

    if (eventParam && data.events.length > 0) {
      const matched = data.events.find(item => item.id === eventParam) || null;
      if (matched) setActiveEvent(matched);
    } else if (!eventParam) {
      setActiveEvent(null);
    }
  }, [location.search, routeEventId, data.events]);

  useEffect(() => {
    setRsvpPanelOpen(false);
    setRsvpError(null);
  }, [activeEvent?.id]);

  useEffect(() => {
    if (!activeEvent) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeEventModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activeEvent, location.search, routeEventId]);

  const openEventModal = (evt: ChurchEvent) => {
    setActiveEvent(evt);
    const params = new URLSearchParams(location.search);
    params.set('event', evt.id);
    navigate(`/events?${params.toString()}`, { replace: true });
  };

  const closeEventModal = () => {
    setActiveEvent(null);
    const params = new URLSearchParams(location.search);
    if (routeEventId || params.has('event')) {
      params.delete('event');
      const nextSearch = params.toString();
      navigate(nextSearch ? `/events?${nextSearch}` : '/events', { replace: true });
    }
  };

  const branchById = new Map<string, ChurchBranch>(data.branches.map(b => [b.id, b]));
  const districtById = new Map<string, District>(data.districts.map(d => [d.id, d]));

  const branchOptions =
    selectedDistrictId === 'all'
      ? data.branches
      : data.branches.filter(b => b.district_id === selectedDistrictId);

  const selectedBranchObj =
    selectedBranchId !== 'all' ? branchById.get(selectedBranchId) || null : null;

  const categories = Array.from(
    new Set(data.events.map(e => (e.category || '').trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchesNonLevelFilters = (event: ChurchEvent, candidateLevel?: 'all' | EventLevel): boolean => {
    const level = resolveEventLevel(event);
    const effectiveLevel = candidateLevel ?? selectedEventLevel;
    const evtBranch = event.branch_id ? branchById.get(event.branch_id) || null : null;
    const evtDistrictId = event.district_id || evtBranch?.district_id || null;
    const evtDistrict = evtDistrictId ? districtById.get(evtDistrictId) || null : null;

    if (selectedCategory !== 'all' && (event.category || '').trim().toLowerCase() !== selectedCategory.toLowerCase()) {
      return false;
    }

    if (normalizedQuery) {
      const haystack = [
        event.title,
        event.description,
        event.category,
        event.organizer_name,
        event.target_audience,
        event.location,
        evtBranch?.name,
        evtBranch?.city,
        evtDistrict?.name
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(normalizedQuery)) return false;
    }

    if (selectedBranchId !== 'all') {
      if (event.branch_id === selectedBranchId) return true;
      if (effectiveLevel === 'branch') return false;
      if (
        level === 'district' &&
        selectedBranchObj?.district_id &&
        evtDistrictId === selectedBranchObj.district_id
      ) {
        return true;
      }
      if (level === 'church' && effectiveLevel !== 'district') {
        return true;
      }
      return false;
    }

    if (selectedDistrictId !== 'all') {
      if (evtDistrictId === selectedDistrictId) return true;
      if (level === 'church' && effectiveLevel !== 'district' && effectiveLevel !== 'branch') {
        return true;
      }
      return false;
    }

    return true;
  };

  const contextFilteredEvents = data.events.filter(event => matchesNonLevelFilters(event));
  const visibleEvents = contextFilteredEvents.filter(
    event => selectedEventLevel === 'all' || resolveEventLevel(event) === selectedEventLevel
  );

  const countForLevel = (levelId: 'all' | EventLevel) => {
    const matchingContext = data.events.filter(event => matchesNonLevelFilters(event, levelId));
    if (levelId === 'all') return matchingContext.length;
    return matchingContext.filter(event => resolveEventLevel(event) === levelId).length;
  };

  const hasActiveFilters =
    selectedEventLevel !== 'all' ||
    selectedDistrictId !== 'all' ||
    selectedBranchId !== 'all' ||
    selectedCategory !== 'all' ||
    searchQuery.trim().length > 0;

  const resetAllFilters = () => {
    setSelectedEventLevel('all');
    setSelectedDistrictId('all');
    setSelectedBranchId('all');
    setSelectedCategory('all');
    setSearchQuery('');
  };

  const activeEventLocation = activeEvent
    ? resolveEventLocation({
        event: activeEvent,
        branchesById: branchById
      })
    : null;
  const activeEventLevelMeta = activeEvent ? getEventLevelMeta(resolveEventLevel(activeEvent)) : null;
  const activeEventScopeLabel = activeEvent
    ? formatEventScopeLabel(activeEvent, data.districts, data.branches)
    : '';
  const activeEventVirtualHref = activeEvent?.virtual_link
    ? sanitizeCmsLinkUrl(activeEvent.virtual_link, '')
    : '';
  const activeEventUpcomingDates =
    activeEvent && activeEvent.recurrence && activeEvent.recurrence !== 'one_time'
      ? generateEventOccurrences(
          activeEvent,
          new Date(),
          new Date(Date.now() + 90 * 86400000)
        )
          .filter(o => o.status !== 'cancelled')
          .slice(0, 4)
      : [];

  const activeRsvp = activeEvent ? rsvpConfirmations[activeEvent.id] || null : null;
  const activeEventRegisteredCount = activeEvent
    ? Math.max(activeEvent.registered_count || 0, activeRsvp?.registered_count || 0)
    : 0;
  const activeEventIsFull = Boolean(
    activeEvent?.max_attendees && activeEventRegisteredCount >= activeEvent.max_attendees
  );
  const activeEventAcceptsRsvp = Boolean(
    activeEvent && ['upcoming', 'ongoing'].includes(String(activeEvent.status || 'upcoming'))
  );

  const handlePublicRsvpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEvent || rsvpSubmitting) return;
    setRsvpError(null);
    setRsvpSubmitting(true);
    try {
      const confirmation = await submitPublicEventRsvp({
        eventId: activeEvent.id,
        fullName: rsvpFullName,
        email: rsvpEmail,
        phone: rsvpPhone
      });
      const updatedConfirmations = writeStoredPublicRsvp(activeEvent.id, confirmation);
      setRsvpConfirmations(updatedConfirmations);
      setActiveEvent(prev =>
        prev && prev.id === activeEvent.id
          ? { ...prev, registered_count: confirmation.registered_count }
          : prev
      );
      setRsvpPanelOpen(false);
    } catch (cause) {
      setRsvpError(cause instanceof Error ? cause.message : 'Unable to submit RSVP right now.');
    } finally {
      setRsvpSubmitting(false);
    }
  };

  return (
    <>
      <SectionHeading eyebrow={section.eyebrow} title={section.title} text={section.lead} />
      <PublicDataNotice loading={data.loading} error={data.error} />

      {!data.loading && !data.error && data.events.length > 0 ? (
        <>
          {section.showFilters && (
            <div className="fhbc-directory-toolbar">
              <div className="fhbc-directory-search">
                <Search size={15} aria-hidden="true" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Search events by title, speaker, venue, branch, or district…"
                  aria-label="Search upcoming church events"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear event search"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <div className="fhbc-toolbar-controls">
                <div className="fhbc-filter-tabs" role="tablist" aria-label="Filter events by level">
                  {(
                    [
                      { id: 'all', label: 'All Levels' },
                      { id: 'church', label: 'General Church' },
                      { id: 'district', label: 'District Level' },
                      { id: 'branch', label: 'Branch Level' }
                    ] as const
                  ).map(tab => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={selectedEventLevel === tab.id}
                      onClick={() => setSelectedEventLevel(tab.id)}
                      className={selectedEventLevel === tab.id ? 'is-active' : ''}
                    >
                      {tab.label} ({countForLevel(tab.id)})
                    </button>
                  ))}
                </div>

                <div className="fhbc-event-select-group">
                  {data.districts.length > 0 && (
                    <select
                      aria-label="Filter events by district"
                      value={selectedDistrictId}
                      onChange={e => {
                        const nextDistrict = e.target.value;
                        setSelectedDistrictId(nextDistrict);
                        if (nextDistrict !== 'all' && selectedBranchObj?.district_id !== nextDistrict) {
                          setSelectedBranchId('all');
                        }
                      }}
                      className="fhbc-toolbar-select"
                    >
                      <option value="all">All districts</option>
                      {data.districts.map(district => (
                        <option key={district.id} value={district.id}>
                          {district.name}
                        </option>
                      ))}
                    </select>
                  )}

                  {branchOptions.length > 0 && (
                    <select
                      aria-label="Filter events by branch"
                      value={selectedBranchId}
                      onChange={e => setSelectedBranchId(e.target.value)}
                      className="fhbc-toolbar-select"
                    >
                      <option value="all">All branches</option>
                      {branchOptions.map(branch => (
                        <option key={branch.id} value={branch.id}>
                          {branch.name}
                        </option>
                      ))}
                    </select>
                  )}

                  {categories.length > 1 && (
                    <select
                      aria-label="Filter events by category"
                      value={selectedCategory}
                      onChange={e => setSelectedCategory(e.target.value)}
                      className="fhbc-toolbar-select"
                    >
                      <option value="all">All categories</option>
                      {categories.map(category => (
                        <option key={category} value={category}>
                          {category}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            </div>
          )}

          {visibleEvents.length > 0 ? (
            <div className="fhbc-public-event-grid">
              {visibleEvents.map(event => {
                const levelMeta = getEventLevelMeta(resolveEventLevel(event));
                const scopeLabel = formatEventScopeLabel(event, data.districts, data.branches);
                const resolvedLoc = resolveEventLocation({ event, branchesById: branchById });
                const startTimeStr = publicTime(event.start_time);
                const endTimeStr = publicTime(event.end_time);
                const timeRange =
                  startTimeStr && endTimeStr && endTimeStr !== startTimeStr
                    ? `${startTimeStr} – ${endTimeStr}`
                    : startTimeStr;
                const isRecurring = Boolean(event.recurrence && event.recurrence !== 'one_time');
                const registrationText = event.max_attendees
                  ? `${event.registered_count || 0} / ${event.max_attendees} registered`
                  : (event.registered_count || 0) > 0
                    ? `${event.registered_count} expected`
                    : '';

                return (
                  <article className="fhbc-public-event" key={event.id}>
                    <button
                      type="button"
                      className="fhbc-event-card-trigger"
                      onClick={() => openEventModal(event)}
                      aria-label={`View full details for ${event.title}`}
                    >
                      <div className="fhbc-public-event-media">
                        <EventCoverMedia event={event} />
                      </div>
                      <div className="fhbc-public-event-content">
                        <div className="fhbc-event-kicker">
                          <span>{levelMeta.label}</span>
                          <span aria-hidden="true">·</span>
                          <span>{event.category}</span>
                          {event.is_virtual && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{event.branch_id ? 'Hybrid Broadcast' : 'Online'}</span>
                            </>
                          )}
                        </div>
                        <h3>{event.title}</h3>
                        <p>{event.description}</p>
                        <div className="fhbc-event-meta">
                          <span>
                            <Layers size={15} aria-hidden="true" />
                            {scopeLabel}
                          </span>
                          <span>
                            <CalendarDays size={15} aria-hidden="true" />
                            {publicDate(event.start_time)}
                          </span>
                          {timeRange && (
                            <span>
                              <Clock3 size={15} aria-hidden="true" />
                              {timeRange}
                            </span>
                          )}
                          {section.showRecurrenceInfo && isRecurring && (
                            <span>
                              <Repeat size={15} aria-hidden="true" />
                              {formatEventRecurrenceSummary(event)}
                            </span>
                          )}
                          <span>
                            <MapPin size={15} aria-hidden="true" />
                            {resolvedLoc.isConfigured ? resolvedLoc.displayLocation : 'Venue to be confirmed'}
                          </span>
                          {section.showRegistrationInfo && registrationText && (
                            <span>
                              <Users size={15} aria-hidden="true" />
                              {registrationText}
                            </span>
                          )}
                        </div>
                        <div className="fhbc-event-card-footer">
                          <small>
                            {resolvedLoc.hostingBranch
                              ? publicBranchAddress(resolvedLoc.hostingBranch) || resolvedLoc.hostingBranch.name
                              : event.organizer_name}
                          </small>
                          <span className="fhbc-event-detail-link">
                            Details <ArrowRight size={13} aria-hidden="true" />
                          </span>
                        </div>
                      </div>
                    </button>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="fhbc-empty">
              <div className="fhbc-empty-icon">
                <CalendarDays size={24} />
              </div>
              <h3>No upcoming events match your selection</h3>
              <p>Try choosing another event level, district, branch, or clearing your search.</p>
              {hasActiveFilters && (
                <button type="button" className="fhbc-empty-reset" onClick={resetAllFilters}>
                  Show all events
                </button>
              )}
            </div>
          )}

          {section.ctaTitle && (
            <div className="fhbc-page-callout">
              <div>
                <h3>{section.ctaTitle}</h3>
                <p>{section.ctaBody}</p>
              </div>
              <Link to="/portal/calendar" className="fhbc-button fhbc-button-red">
                {section.ctaButtonLabel || 'Open Member Calendar'} <ArrowRight size={16} />
              </Link>
            </div>
          )}
        </>
      ) : !data.loading && !data.error ? (
        <EmptyPublicState
          title="No upcoming events listed"
          text="Please check back soon for church programmes and activities."
        />
      ) : null}

      {activeEvent && activeEventLevelMeta && activeEventLocation && (
        <div
          className="fhbc-group-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="fhbc-event-modal-title"
          onClick={event => {
            if (event.target === event.currentTarget) closeEventModal();
          }}
        >
          <div className="fhbc-group-modal fhbc-event-modal">
            <button
              type="button"
              className="fhbc-group-modal-close"
              onClick={closeEventModal}
              aria-label="Close event details"
              autoFocus
            >
              <X size={19} strokeWidth={2.5} />
            </button>

            <div className="fhbc-group-modal-media">
              <EventCoverMedia event={activeEvent} />
            </div>

            <div className="fhbc-group-modal-body fhbc-event-modal-body">
              <div className="fhbc-event-modal-header">
                <div className="fhbc-event-kicker">
                  <span>{activeEventLevelMeta.label}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeEvent.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeEventScopeLabel}</span>
                </div>

                <h3 id="fhbc-event-modal-title">{activeEvent.title}</h3>
              </div>

              <div className="fhbc-event-modal-copy">
                {String(activeEvent.description || '')
                  .split(/\n\s*\n/)
                  .map(p => p.trim())
                  .filter(Boolean)
                  .map((paragraph, idx) => (
                    <p className="fhbc-group-modal-desc" key={idx}>
                      {paragraph}
                    </p>
                  ))}
              </div>

              <dl className="fhbc-event-modal-facts">
                <div>
                  <dt>
                    <CalendarDays size={13} aria-hidden="true" />
                    <span>Date &amp; Time</span>
                  </dt>
                  <dd>
                    {publicDate(activeEvent.start_time)}
                    {publicTime(activeEvent.start_time)
                      ? ` · ${publicTime(activeEvent.start_time)}${
                          publicTime(activeEvent.end_time) &&
                          publicTime(activeEvent.end_time) !== publicTime(activeEvent.start_time)
                            ? ` – ${publicTime(activeEvent.end_time)}`
                            : ''
                        }`
                      : ''}
                  </dd>
                </div>

                {section.showRecurrenceInfo && (
                  <div>
                    <dt>
                      <Repeat size={13} aria-hidden="true" />
                      <span>Schedule</span>
                    </dt>
                    <dd>{formatEventRecurrenceSummary(activeEvent)}</dd>
                  </div>
                )}

                <div>
                  <dt>
                    <Users size={13} aria-hidden="true" />
                    <span>Organizer &amp; Audience</span>
                  </dt>
                  <dd>
                    {[activeEvent.organizer_name, activeEvent.target_audience].filter(Boolean).join(' · ') ||
                      'All Welcome'}
                  </dd>
                </div>

                <div>
                  <dt>
                    <MapPin size={13} aria-hidden="true" />
                    <span>Venue &amp; Campus</span>
                  </dt>
                  <dd>
                    {activeEventLocation.isConfigured
                      ? activeEventLocation.displayLocation
                      : 'Venue to be confirmed with branch office'}
                  </dd>
                </div>

                {section.showRegistrationInfo && (activeEvent.max_attendees || activeEventRegisteredCount > 0) && (
                  <div>
                    <dt>
                      <Users size={13} aria-hidden="true" />
                      <span>Attendance</span>
                    </dt>
                    <dd>
                      {activeEvent.max_attendees
                        ? `${activeEventRegisteredCount} / ${activeEvent.max_attendees} seats`
                        : `${activeEventRegisteredCount} registered`}
                    </dd>
                  </div>
                )}

                <div>
                  <dt>
                    <Globe size={13} aria-hidden="true" />
                    <span>Format</span>
                  </dt>
                  <dd>
                    {activeEvent.is_virtual
                      ? activeEvent.branch_id
                        ? 'In-Person & Livestream'
                        : 'Online Gathering'
                      : 'In-Person Gathering'}
                  </dd>
                </div>
              </dl>

              {section.showRecurrenceInfo && activeEventUpcomingDates.length > 0 && (
                <div className="fhbc-event-upcoming-series">
                  <strong>Next Scheduled Gatherings</strong>
                  <div className="fhbc-event-upcoming-dates">
                    {activeEventUpcomingDates.map(occ => (
                      <div key={occ.id}>
                        <span>{publicDate(occ.start_time)}</span>
                        <time>{publicTime(occ.start_time) || 'Time TBA'}</time>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="fhbc-event-modal-actions">
                {activeEventAcceptsRsvp && (
                  <button
                    type="button"
                    className={`fhbc-button ${activeRsvp ? 'fhbc-button-navy' : 'fhbc-button-red'}`}
                    onClick={() => {
                      setRsvpError(null);
                      setRsvpPanelOpen(prev => !prev);
                    }}
                    aria-expanded={rsvpPanelOpen}
                  >
                    {activeRsvp && !rsvpPanelOpen ? (
                      <>
                        <Check size={15} aria-hidden="true" />
                        <span>{activeRsvp.status === 'waitlist' ? 'On Waitlist' : 'RSVP Confirmed'}</span>
                      </>
                    ) : (
                      <>
                        <span>{activeEventIsFull ? 'Join Waitlist' : 'RSVP Now'}</span>
                        <ArrowRight size={14} aria-hidden="true" />
                      </>
                    )}
                  </button>
                )}

                {activeEventLocation.googleMapsHref && (
                  <a
                    href={activeEventLocation.googleMapsHref}
                    target="_blank"
                    rel="noreferrer"
                    className="fhbc-event-action-btn"
                  >
                    <Compass size={14} aria-hidden="true" />
                    <span>Directions</span>
                    <ArrowUpRight size={13} aria-hidden="true" />
                  </a>
                )}

                {activeEventVirtualHref && (
                  <a
                    href={activeEventVirtualHref}
                    target={activeEventVirtualHref.startsWith('http') ? '_blank' : undefined}
                    rel={activeEventVirtualHref.startsWith('http') ? 'noreferrer' : undefined}
                    className="fhbc-event-action-btn"
                  >
                    <Video size={14} aria-hidden="true" />
                    <span>Join Online</span>
                    <ArrowUpRight size={13} aria-hidden="true" />
                  </a>
                )}

                {activeEventLocation.hostingBranch && (
                  <Link
                    to={`/locations/${encodeURIComponent(activeEventLocation.hostingBranch.id)}`}
                    className="fhbc-event-action-btn"
                    onClick={() => setActiveEvent(null)}
                  >
                    <Church size={14} aria-hidden="true" />
                    <span>View Branch</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </Link>
                )}
              </div>

              {(rsvpPanelOpen || activeRsvp) && activeEventAcceptsRsvp && (
                <div className="fhbc-event-rsvp-region">
                  {activeRsvp && !rsvpPanelOpen ? (
                    <div className="fhbc-event-rsvp-confirmed" role="status">
                      <div className="fhbc-event-rsvp-confirmed-icon" aria-hidden="true">
                        <Check size={18} />
                      </div>
                      <div className="fhbc-event-rsvp-confirmed-copy">
                        <strong>
                          {activeRsvp.status === 'waitlist'
                            ? `Waitlist spot recorded for ${activeRsvp.attendee_name}`
                            : `RSVP confirmed for ${activeRsvp.attendee_name}`}
                        </strong>
                        <p>
                          {activeEvent.max_attendees
                            ? `${activeEventRegisteredCount} of ${activeEvent.max_attendees} seats currently reserved.`
                            : `${activeEventRegisteredCount} total attendee${activeEventRegisteredCount === 1 ? '' : 's'} registered.`}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="fhbc-event-action-btn"
                        onClick={() => {
                          setRsvpFullName('');
                          setRsvpEmail('');
                          setRsvpPhone('');
                          setRsvpError(null);
                          setRsvpPanelOpen(true);
                        }}
                      >
                        Register another guest
                      </button>
                    </div>
                  ) : (
                    <form className="fhbc-event-rsvp-form" onSubmit={handlePublicRsvpSubmit}>
                      <div className="fhbc-event-rsvp-form-head">
                        <div>
                          <h4>{activeEventIsFull ? 'Join the Event Waitlist' : 'Reserve Your Seat'}</h4>
                          <p>
                            No member portal login required — enter your details to be added directly to the event roster.
                          </p>
                        </div>
                        <button
                          type="button"
                          className="fhbc-event-rsvp-close"
                          onClick={() => {
                            setRsvpPanelOpen(false);
                            setRsvpError(null);
                          }}
                          aria-label="Close RSVP form"
                        >
                          <X size={16} />
                        </button>
                      </div>

                      {rsvpError && (
                        <div className="fhbc-event-rsvp-error" role="alert">
                          {rsvpError}
                        </div>
                      )}

                      <div className="fhbc-event-rsvp-fields">
                        <label>
                          <span>Full Name *</span>
                          <input
                            type="text"
                            required
                            minLength={2}
                            maxLength={120}
                            value={rsvpFullName}
                            onChange={e => setRsvpFullName(e.target.value)}
                            placeholder="Grace Campbell"
                            disabled={rsvpSubmitting}
                          />
                        </label>
                        <label>
                          <span>Email Address *</span>
                          <input
                            type="email"
                            required
                            maxLength={160}
                            value={rsvpEmail}
                            onChange={e => setRsvpEmail(e.target.value)}
                            placeholder="you@example.com"
                            disabled={rsvpSubmitting}
                          />
                        </label>
                        <label>
                          <span>Phone Number (Optional)</span>
                          <input
                            type="tel"
                            maxLength={40}
                            value={rsvpPhone}
                            onChange={e => setRsvpPhone(e.target.value)}
                            placeholder="+1 (555) 000-0000"
                            disabled={rsvpSubmitting}
                          />
                        </label>
                      </div>

                      <div className="fhbc-event-rsvp-submit-row">
                        <div className="fhbc-event-rsvp-submit-buttons">
                          <button
                            type="submit"
                            className="fhbc-button fhbc-button-red"
                            disabled={rsvpSubmitting}
                          >
                            {rsvpSubmitting
                              ? 'Submitting…'
                              : activeEventIsFull
                                ? 'Join Waitlist'
                                : 'Confirm RSVP'}
                          </button>
                          <button
                            type="button"
                            className="fhbc-event-action-btn"
                            disabled={rsvpSubmitting}
                            onClick={() => {
                              setRsvpPanelOpen(false);
                              setRsvpError(null);
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                        <Link
                          to="/portal/calendar"
                          className="fhbc-text-link"
                          onClick={() => setActiveEvent(null)}
                        >
                          Member? Manage in Portal <ArrowRight size={14} aria-hidden="true" />
                        </Link>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

type SermonCatalogEntry = {
  id: string;
  kind: 'stream_replay' | 'cms_video';
  title: string;
  description: string;
  speaker: string;
  series: string;
  branchName: string;
  branchId: string | null;
  platform: Stream['platform'];
  dateIso: string;
  durationSeconds: number | null;
  playbackUrl: string;
  thumbnailUrl: string;
  stream?: Stream;
  recordings?: StreamRecording[];
};

function formatCountdownLabel(targetIso: string): string {
  const targetMs = Date.parse(targetIso);
  if (!Number.isFinite(targetMs)) return 'Scheduled';
  const diffMs = targetMs - Date.now();
  if (diffMs <= 0) return 'Starting soon';
  const totalMins = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;
  if (days >= 1) return `Starts in ${days}d ${hours}h`;
  if (hours >= 1) return `Starts in ${hours}h ${mins}m`;
  return `Starts in ${Math.max(1, mins)}m`;
}

function MediaArtworkFallback({
  title,
  kicker,
  variant = 'sermon'
}: {
  title: string;
  kicker: string;
  variant?: 'live' | 'sermon' | 'audio';
}) {
  const accent = variant === 'live' ? '#f87171' : '#e9c58e';
  return (
    <div className="fhbc-media-art-fallback" role="img" aria-label={title}>
      <svg viewBox="0 0 640 360" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <linearGradient id={`fhbc-media-bg-${variant}`} x1="0" y1="0" x2="640" y2="360" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#071529" />
            <stop offset="55%" stopColor="#0e294e" />
            <stop offset="100%" stopColor="#163b6b" />
          </linearGradient>
        </defs>
        <rect width="640" height="360" fill={`url(#fhbc-media-bg-${variant})`} />
        <circle cx="320" cy="176" r="108" stroke={accent} strokeOpacity="0.22" strokeWidth="1.5" />
        <circle cx="320" cy="176" r="68" stroke={accent} strokeOpacity="0.34" strokeWidth="1.5" />
        <path d="M320 96V256M262 150H378" stroke={accent} strokeOpacity="0.55" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="48" y1="308" x2="592" y2="308" stroke={accent} strokeOpacity="0.3" strokeWidth="1.2" />
      </svg>
      <div className="fhbc-media-art-caption">
        <span>{kicker}</span>
        <strong>{title}</strong>
      </div>
    </div>
  );
}

function MediaThumbnail({
  src,
  alt,
  kicker,
  variant = 'sermon'
}: {
  src?: string | null;
  alt: string;
  kicker: string;
  variant?: 'live' | 'sermon' | 'audio';
}) {
  const clean = sanitizeCmsImageUrl(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [clean]);

  if (!clean || failed) {
    return <MediaArtworkFallback title={alt} kicker={kicker} variant={variant} />;
  }

  return (
    <img
      src={clean}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

function EmbeddedVideoStage({
  playbackUrl,
  platform,
  title,
  posterUrl,
  standbyNote
}: {
  playbackUrl: string;
  platform: Stream['platform'];
  title: string;
  posterUrl?: string | null;
  standbyNote?: string;
}) {
  const isDirectFile = isDirectVideoMediaUrl(playbackUrl);
  const parsed = parseBroadcastMediaUrl(playbackUrl, platform, { privacyEnhanced: true });

  return (
    <div className="fhbc-media-player-stage">
      {isDirectFile ? (
        <video
          key={playbackUrl}
          src={playbackUrl}
          poster={sanitizeCmsImageUrl(posterUrl) || undefined}
          controls
          playsInline
          className="fhbc-media-player-frame"
        />
      ) : parsed.valid && parsed.embedUrl ? (
        <iframe
          key={parsed.embedUrl}
          src={parsed.embedUrl}
          title={title}
          className="fhbc-media-player-frame"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
        />
      ) : (
        <div className="fhbc-media-player-empty">
          <MediaArtworkFallback title={title} kicker="SANCTUARY BROADCAST" variant="live" />
          <div className="fhbc-media-player-empty-overlay">
            <Radio size={28} aria-hidden="true" />
            <h3>{title}</h3>
            <p>{standbyNote || 'The video stream link is being connected by the church media team.'}</p>
            {parsed.watchUrl && (
              <a href={parsed.watchUrl} target="_blank" rel="noreferrer" className="fhbc-button fhbc-button-red">
                Open External Stream <ArrowUpRight size={15} />
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function formatCompactViewerCount(count?: number | null): string {
  const value = Math.max(0, Number(count || 0));
  if (value >= 1000000) return `${(value / 1000000).toFixed(1).replace(/\.0$/, '')}M`;
  if (value >= 1000) return `${(value / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(value);
}

function splitCountdownParts(targetIso?: string | null): {
  days: string;
  hours: string;
  mins: string;
  secs: string;
  isPast: boolean;
} {
  const targetMs = targetIso ? Date.parse(targetIso) : NaN;
  if (!Number.isFinite(targetMs)) {
    return { days: '00', hours: '00', mins: '00', secs: '00', isPast: false };
  }
  const diffSec = Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  return {
    days: String(days).padStart(2, '0'),
    hours: String(hours).padStart(2, '0'),
    mins: String(mins).padStart(2, '0'),
    secs: String(secs).padStart(2, '0'),
    isPast: targetMs <= Date.now()
  };
}

function getCalendarBoxParts(iso?: string | null): { weekday: string; day: string; month: string } {
  const ms = iso ? Date.parse(iso) : NaN;
  const dt = Number.isFinite(ms) ? new Date(ms) : new Date();
  return {
    weekday: dt.toLocaleDateString(undefined, { weekday: 'short' }).toUpperCase(),
    day: String(dt.getDate()),
    month: dt.toLocaleDateString(undefined, { month: 'short' }).toUpperCase()
  };
}

function formatChatTimestamp(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'Now';
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function getAvatarColor(seed: string): string {
  const palette = ['#0284c7', '#0d9488', '#dc2626', '#4f46e5', '#2563eb', '#b45309'];
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return palette[hash % palette.length];
}

function escapeIcsText(value: string): string {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

function toIcsUtcTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(
    date.getUTCHours()
  )}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}

function triggerBroadcastCalendarReminder(title: string, startIso: string, locationName: string, description: string) {
  const startMs = Date.parse(startIso);
  const startDate = Number.isFinite(startMs) ? new Date(startMs) : new Date(Date.now() + 3600000);
  const endDate = new Date(startDate.getTime() + 90 * 60000);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Faith Healing Bible Church//Media Centre//EN',
    'BEGIN:VEVENT',
    `UID:fhbc-broadcast-${startDate.getTime()}@faithhealingchurch`,
    `DTSTAMP:${toIcsUtcTimestamp(new Date())}`,
    `DTSTART:${toIcsUtcTimestamp(startDate)}`,
    `DTEND:${toIcsUtcTimestamp(endDate)}`,
    `SUMMARY:${escapeIcsText(title)}`,
    `LOCATION:${escapeIcsText(locationName)}`,
    `DESCRIPTION:${escapeIcsText(description || 'Watch live at Faith Healing Bible Church Media Centre.')}`,
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');
  const blob = new Blob([lines], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'church-broadcast-reminder.ics';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function buildAudioStorageInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'GV';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function MediaCentrePage({ data }: { data: PublicChurchData }) {
  const location = useLocation();
  const navigate = useNavigate();
  const section = data.cms.mediaSection;
  const branchesById = new Map<string, ChurchBranch>(data.branches.map(b => [b.id, b]));
  const eventsById = new Map<string, ChurchEvent>(data.events.map(e => [e.id, e]));

  const recordingsByStream = data.publicRecordings.reduce<Record<string, StreamRecording[]>>((acc, rec) => {
    if (!acc[rec.stream_id]) acc[rec.stream_id] = [];
    acc[rec.stream_id].push(rec);
    return acc;
  }, {});

  const { liveStreams, upcomingStreams, archivedStreams } = partitionAndRankPublicStreams(data.streams, {
    liveScope: section.liveScope,
    branches: data.branches,
    recordingsByStream
  });

  const [selectedLiveId, setSelectedLiveId] = useState<string>('');
  const [standbyPreviewId, setStandbyPreviewId] = useState<string>('');
  const [upcomingIndex, setUpcomingIndex] = useState(0);
  const [countdownTick, setCountdownTick] = useState(() => Date.now());
  const [reminderSavedForId, setReminderSavedForId] = useState<string | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  // Live Chat & Prayer Requests panel state
  const [communityTab, setCommunityTab] = useState<'chat' | 'prayer'>('chat');
  const [chatMessages, setChatMessages] = useState<PublicStreamChatItem[]>([]);
  const [sharedPrayers, setSharedPrayers] = useState<PublicStreamPrayerItem[]>([]);
  const [guestChatsByStream, setGuestChatsByStream] = useState<Record<string, PublicStreamChatItem[]>>({});
  const [guestPrayersByStream, setGuestPrayersByStream] = useState<Record<string, PublicStreamPrayerItem[]>>({});
  const [guestDisplayName, setGuestDisplayName] = useState('');
  const [editingGuestName, setEditingGuestName] = useState(false);
  const [composerText, setComposerText] = useState('');
  const [composerBusy, setComposerBusy] = useState(false);
  const [composerNotice, setComposerNotice] = useState<string | null>(null);
  const [signedInProfile, setSignedInProfile] = useState<Profile | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const viewedStreamIdsRef = useRef<Set<string>>(new Set());

  // Library, Audio & Downloads state
  const [sermonSearch, setSermonSearch] = useState('');
  const [selectedSeries, setSelectedSeries] = useState<string>('all');
  const [showSeriesFilters, setShowSeriesFilters] = useState(false);
  const [showAllSermons, setShowAllSermons] = useState(false);
  const [showAllAudio, setShowAllAudio] = useState(false);
  const [showDownloadsDrawer, setShowDownloadsDrawer] = useState(false);
  const [activeAudioItem, setActiveAudioItem] = useState<PublicWebsiteMediaItem | null>(null);
  const [activeSermon, setActiveSermon] = useState<SermonCatalogEntry | null>(null);
  const [activeRecordingId, setActiveRecordingId] = useState<string>('');

  const liveStageRef = useRef<HTMLElement | null>(null);
  const sermonLibraryRef = useRef<HTMLElement | null>(null);
  const audioMessagesRef = useRef<HTMLElement | null>(null);
  const downloadsDrawerRef = useRef<HTMLElement | null>(null);

  const publishedMedia = data.cms.mediaItems.filter(
    item => item.is_published !== false && item.title.trim().length > 0
  );
  const publishedVideoItems = publishedMedia.filter(item => item.media_type === 'video');
  const publishedAudioItems = publishedMedia.filter(item => item.media_type === 'audio');
  const publishedNotesItems = publishedMedia.filter(item => item.media_type === 'sermon_notes');

  const sermonCatalog: SermonCatalogEntry[] = [
    ...archivedStreams.map(stream => {
      const attached = recordingsByStream[stream.id] || [];
      const primaryRec = attached[0] || null;
      const playbackUrl = primaryRec?.playback_url || stream.stream_url || stream.embed_url || '';
      const parsed = parseBroadcastMediaUrl(playbackUrl, stream.platform, { privacyEnhanced: true });
      const branch = stream.branch_id ? branchesById.get(stream.branch_id) : null;
      return {
        id: stream.id,
        kind: 'stream_replay' as const,
        title: stream.title,
        description: stream.description || '',
        speaker: branch ? `${branch.name} Worship` : 'Faith Healing Bible Church',
        series: stream.status === 'archived' ? 'Recorded Service' : 'Broadcast Replay',
        branchName: branch?.name || 'All Campuses',
        branchId: stream.branch_id ?? null,
        platform: stream.platform,
        dateIso: stream.ended_at || stream.started_at || stream.scheduled_start,
        durationSeconds: primaryRec?.duration_seconds ?? null,
        playbackUrl,
        thumbnailUrl: sanitizeCmsImageUrl(stream.thumbnail_url) || parsed.suggestedThumbnailUrl || '',
        stream,
        recordings: attached
      };
    }),
    ...publishedVideoItems.map((item: PublicWebsiteMediaItem) => {
      const parsed = parseBroadcastMediaUrl(item.media_url, 'youtube', { privacyEnhanced: true });
      return {
        id: `cms-${item.id}`,
        kind: 'cms_video' as const,
        title: item.title,
        description: item.summary || '',
        speaker: item.speaker || 'Church Ministry',
        series: item.series || 'Sermon Library',
        branchName: 'Faith Healing Bible Church',
        branchId: null,
        platform: parsed.detectedPlatform || 'youtube',
        dateIso: item.published_date || '',
        durationSeconds: null,
        playbackUrl: item.media_url,
        thumbnailUrl: sanitizeCmsImageUrl(item.thumbnail_url) || parsed.suggestedThumbnailUrl || ''
      };
    })
  ];

  // Deep-link support (?stream=<id> or ?watch=<id>)
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const streamParam = params.get('stream');
    const watchParam = params.get('watch');
    if (streamParam) {
      const liveMatch = liveStreams.find(s => s.id === streamParam);
      if (liveMatch) {
        setSelectedLiveId(liveMatch.id);
      } else {
        const archiveMatch = sermonCatalog.find(s => s.id === streamParam);
        if (archiveMatch) {
          setActiveSermon(archiveMatch);
          setActiveRecordingId(archiveMatch.recordings?.[0]?.id || '');
        }
      }
    }
    if (watchParam) {
      const matched = sermonCatalog.find(s => s.id === watchParam);
      if (matched) {
        setActiveSermon(matched);
        setActiveRecordingId(matched.recordings?.[0]?.id || '');
      }
    }
  }, [location.search, data.streams, data.cms.mediaItems]);

  useEffect(() => {
    if (!activeSermon) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeSermonModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSermon, location.search]);

  // Check optional active signed-in session cleanly without requiring login
  useEffect(() => {
    let active = true;
    const loadSessionProfile = async () => {
      try {
        const client = getPublicReadClient();
        const sessionRes = await client.auth?.getSession?.();
        const userId = sessionRes?.data?.session?.user?.id;
        if (!userId || !active) return;
        const { data: prof } = await client
          .from('profiles')
          .select('id, first_name, last_name, avatar_url, primary_role')
          .eq('auth_user_id', userId)
          .maybeSingle();
        if (active && prof?.id) {
          setSignedInProfile(prof as Profile);
        }
      } catch {
        // Anonymous guest visitor — keep null cleanly
      }
    };
    void loadSessionProfile();
    return () => {
      active = false;
    };
  }, []);

  // 1-second live countdown tick
  useEffect(() => {
    const timer = window.setInterval(() => setCountdownTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const activeLiveStream = liveStreams.find(s => s.id === selectedLiveId) || liveStreams[0] || null;
  const otherLiveStreams = activeLiveStream
    ? liveStreams.filter(s => s.id !== activeLiveStream.id)
    : [];
  const activeLiveBranch = activeLiveStream?.branch_id
    ? branchesById.get(activeLiveStream.branch_id) || null
    : null;
  const activeLiveEvent = activeLiveStream?.event_id
    ? eventsById.get(activeLiveStream.event_id) || null
    : null;
  const activeLivePlaybackUrl = activeLiveStream
    ? activeLiveStream.stream_url || activeLiveStream.embed_url || ''
    : '';
  const activeLiveParsed = activeLiveStream
    ? parseBroadcastMediaUrl(activeLivePlaybackUrl, activeLiveStream.platform, { privacyEnhanced: true })
    : null;

  const standbyPreviewEntry = standbyPreviewId
    ? sermonCatalog.find(entry => entry.id === standbyPreviewId) || null
    : null;

  // Record view count once per active live stream
  useEffect(() => {
    if (!activeLiveStream?.id) return;
    if (viewedStreamIdsRef.current.has(activeLiveStream.id)) return;
    viewedStreamIdsRef.current.add(activeLiveStream.id);
    void incrementStreamViewCount(activeLiveStream.id);
  }, [activeLiveStream?.id]);

  // Upcoming item source: scheduled broadcasts first, then next public church event fallback
  const fallbackUpcomingEvent = upcomingStreams.length === 0 ? data.events[0] || null : null;
  const safeUpcomingIndex =
    upcomingStreams.length > 0 ? Math.min(upcomingIndex, upcomingStreams.length - 1) : 0;
  const selectedUpcomingStream = upcomingStreams[safeUpcomingIndex] || null;
  const upcomingCardData = selectedUpcomingStream
    ? {
        id: selectedUpcomingStream.id,
        title: selectedUpcomingStream.title,
        startIso: selectedUpcomingStream.scheduled_start,
        endIso: selectedUpcomingStream.ended_at || null,
        locationName:
          (selectedUpcomingStream.branch_id
            ? branchesById.get(selectedUpcomingStream.branch_id)?.name
            : null) || 'Main Sanctuary',
        description: selectedUpcomingStream.description || '',
        shareId: selectedUpcomingStream.id,
        watchUrl:
          parseBroadcastMediaUrl(
            selectedUpcomingStream.stream_url || selectedUpcomingStream.embed_url || '',
            selectedUpcomingStream.platform,
            { privacyEnhanced: true }
          ).watchUrl || ''
      }
    : fallbackUpcomingEvent
      ? {
          id: fallbackUpcomingEvent.id,
          title: fallbackUpcomingEvent.title,
          startIso: fallbackUpcomingEvent.start_time,
          endIso: fallbackUpcomingEvent.end_time || null,
          locationName:
            (fallbackUpcomingEvent.branch_id
              ? branchesById.get(fallbackUpcomingEvent.branch_id)?.name
              : null) ||
            fallbackUpcomingEvent.location ||
            'Main Sanctuary',
          description: fallbackUpcomingEvent.description || '',
          shareId: activeLiveStream?.id || archivedStreams[0]?.id || '',
          watchUrl: activeLiveParsed?.watchUrl || ''
        }
      : null;

  void countdownTick;
  const countdownParts = splitCountdownParts(upcomingCardData?.startIso);
  const calendarParts = getCalendarBoxParts(upcomingCardData?.startIso);

  // Target stream ID & engagement toggles for live chat & congregation prayer panel
  const communityStream = activeLiveStream || archivedStreams[0] || upcomingStreams[0] || null;
  const communityStreamKey = communityStream?.id || 'general-fellowship';
  const engagementSourceStream = activeLiveStream || communityStream;
  const chatEnabled =
    section.enableLiveChat !== false &&
    (engagementSourceStream ? engagementSourceStream.chat_enabled !== false : true);
  const prayerEnabled =
    section.enablePrayerRequests !== false &&
    (engagementSourceStream ? engagementSourceStream.prayer_requests_enabled !== false : true);
  const showCommunityPanel = chatEnabled || prayerEnabled;
  const effectiveCommunityTab: 'chat' | 'prayer' =
    communityTab === 'chat' && !chatEnabled && prayerEnabled
      ? 'prayer'
      : communityTab === 'prayer' && !prayerEnabled && chatEnabled
        ? 'chat'
        : communityTab;
  const showUpcomingWidget = section.showUpcomingBroadcasts !== false;
  const showMiddleOtherLivePanel = !showCommunityPanel && otherLiveStreams.length > 0;
  const hasMiddleColumn = showCommunityPanel || showMiddleOtherLivePanel;
  const topGridColumnCount = 1 + (hasMiddleColumn ? 1 : 0) + (showUpcomingWidget ? 1 : 0);
  const topGridLayoutClass =
    topGridColumnCount === 1
      ? 'fhbc-media-top-grid is-single-col'
      : topGridColumnCount === 2
        ? 'fhbc-media-top-grid is-two-col'
        : 'fhbc-media-top-grid';

  useEffect(() => {
    let active = true;
    const targetStreamId = communityStream?.id;
    if (!targetStreamId) {
      setChatMessages([]);
      setSharedPrayers([]);
      return;
    }
    const readClient = getPublicReadClient();
    const loadCommunityFeed = async () => {
      const [chats, prayers] = await Promise.all([
        listPublicStreamChatMessages(targetStreamId, readClient),
        listPublicStreamSharedPrayers(targetStreamId, readClient)
      ]);
      if (!active) return;
      setChatMessages(chats);
      setSharedPrayers(prayers);
    };
    void loadCommunityFeed();

    let unsubscribe: (() => void) | null = null;
    if (activeLiveStream?.id === targetStreamId) {
      unsubscribe = subscribeToStreamChannel(targetStreamId, signedInProfile, {
        onMessageInserted: msg => {
          if (!active) return;
          const fullName =
            `${msg.profile?.first_name || ''} ${msg.profile?.last_name || ''}`.trim() ||
            'Congregation Member';
          setChatMessages(prev => {
            if (prev.some(item => item.id === msg.id)) return prev;
            return [
              ...prev,
              {
                id: msg.id,
                stream_id: msg.stream_id,
                sender_name: fullName,
                sender_initials: buildAudioStorageInitials(fullName),
                message: msg.message,
                created_at: msg.created_at
              }
            ];
          });
        }
      });
    }

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [communityStream?.id, activeLiveStream?.id, signedInProfile?.id]);

  const displayedChats: PublicStreamChatItem[] = [
    ...chatMessages,
    ...(guestChatsByStream[communityStreamKey] || []).filter(
      localItem => !chatMessages.some(remote => remote.id === localItem.id)
    )
  ];

  const displayedPrayers: PublicStreamPrayerItem[] = [
    ...(guestPrayersByStream[communityStreamKey] || []).filter(
      localItem => !sharedPrayers.some(remote => remote.id === localItem.id)
    ),
    ...sharedPrayers
  ];

  useEffect(() => {
    if (chatScrollRef.current && effectiveCommunityTab === 'chat') {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [displayedChats.length, effectiveCommunityTab]);

  const handleSwitchLiveStream = (streamId: string) => {
    setSelectedLiveId(streamId);
    setStandbyPreviewId('');
    setComposerNotice(null);
    const params = new URLSearchParams(location.search);
    params.set('stream', streamId);
    params.delete('watch');
    navigate(`/media?${params.toString()}`, { replace: true });
    liveStageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCommunitySubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!showCommunityPanel) return;
    const text = composerText.trim();
    if (!text || composerBusy) return;
    setComposerBusy(true);
    setComposerNotice(null);

    const displayName =
      (signedInProfile
        ? `${signedInProfile.first_name || ''} ${signedInProfile.last_name || ''}`.trim()
        : guestDisplayName.trim()) || 'Guest Viewer';
    const initials = buildAudioStorageInitials(displayName);
    const nowIso = new Date().toISOString();

    try {
      if (effectiveCommunityTab === 'chat') {
        if (signedInProfile && activeLiveStream?.id) {
          const sent = await sendStreamChatMessage(activeLiveStream.id, signedInProfile, text);
          setChatMessages(prev => [
            ...prev.filter(item => item.id !== sent.id),
            {
              id: sent.id,
              stream_id: sent.stream_id,
              sender_name: displayName,
              sender_initials: initials,
              message: sent.message,
              created_at: sent.created_at
            }
          ]);
        } else {
          const localItem: PublicStreamChatItem = {
            id: `guest-chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            stream_id: communityStreamKey,
            sender_name: displayName,
            sender_initials: initials,
            message: text,
            created_at: nowIso
          };
          setGuestChatsByStream(prev => ({
            ...prev,
            [communityStreamKey]: [...(prev[communityStreamKey] || []), localItem]
          }));
        }
      } else {
        if (signedInProfile && communityStream?.id && communityStream.status !== 'cancelled') {
          const submitted = await submitStreamPrayerRequest(communityStream.id, text, 'shared');
          setSharedPrayers(prev => [
            {
              id: submitted.id,
              stream_id: submitted.stream_id,
              requester_name: displayName,
              requester_initials: initials,
              request_text: submitted.request_text,
              status: submitted.status,
              created_at: submitted.created_at
            },
            ...prev.filter(item => item.id !== submitted.id)
          ]);
          setComposerNotice('Prayer request shared with the sanctuary.');
        } else {
          const localPrayer: PublicStreamPrayerItem = {
            id: `guest-prayer-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            stream_id: communityStreamKey,
            requester_name: displayName,
            requester_initials: initials,
            request_text: text,
            status: 'pending',
            created_at: nowIso
          };
          setGuestPrayersByStream(prev => ({
            ...prev,
            [communityStreamKey]: [localPrayer, ...(prev[communityStreamKey] || [])]
          }));
          setComposerNotice('Prayer request added on this device.');
        }
      }
      setComposerText('');
    } catch {
      // Fall back gracefully without leaving the public page
      if (effectiveCommunityTab === 'chat') {
        const localItem: PublicStreamChatItem = {
          id: `guest-chat-${Date.now()}`,
          stream_id: communityStreamKey,
          sender_name: displayName,
          sender_initials: initials,
          message: text,
          created_at: nowIso
        };
        setGuestChatsByStream(prev => ({
          ...prev,
          [communityStreamKey]: [...(prev[communityStreamKey] || []), localItem]
        }));
      } else {
        const localPrayer: PublicStreamPrayerItem = {
          id: `guest-prayer-${Date.now()}`,
          stream_id: communityStreamKey,
          requester_name: displayName,
          requester_initials: initials,
          request_text: text,
          status: 'pending',
          created_at: nowIso
        };
        setGuestPrayersByStream(prev => ({
          ...prev,
          [communityStreamKey]: [localPrayer, ...(prev[communityStreamKey] || [])]
        }));
      }
      setComposerText('');
    } finally {
      setComposerBusy(false);
    }
  };

  // Distinct series list for filter bar
  const seriesOptions = Array.from(
    new Set(sermonCatalog.map(entry => entry.series).filter(Boolean))
  );

  const normalizedQuery = sermonSearch.trim().toLowerCase();
  const filteredSermons = sermonCatalog.filter(entry => {
    if (selectedSeries !== 'all' && entry.series !== selectedSeries) return false;
    if (!normalizedQuery) return true;
    return [entry.title, entry.description, entry.speaker, entry.series, entry.branchName]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(normalizedQuery);
  });

  const visibleSermons = showAllSermons ? filteredSermons : filteredSermons.slice(0, 4);
  const visibleAudioItems = showAllAudio ? publishedAudioItems : publishedAudioItems.slice(0, 3);

  const handleShare = async (title: string, shareId?: string) => {
    const baseUrl = typeof window !== 'undefined' ? `${window.location.origin}/#/media` : '/media';
    const targetUrl = shareId ? `${baseUrl}?stream=${encodeURIComponent(shareId)}` : baseUrl;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title, url: targetUrl });
        setShareFeedback('Shared');
      } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(targetUrl);
        setShareFeedback('Link copied');
      }
    } catch {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(targetUrl).catch(() => undefined);
        setShareFeedback('Link copied');
      }
    }
    window.setTimeout(() => setShareFeedback(null), 2600);
  };

  const openSermonModal = (entry: SermonCatalogEntry) => {
    setActiveSermon(entry);
    setActiveRecordingId(entry.recordings?.[0]?.id || '');
    const params = new URLSearchParams(location.search);
    params.set('watch', entry.id);
    navigate(`/media?${params.toString()}`, { replace: true });
  };

  const closeSermonModal = () => {
    setActiveSermon(null);
    setActiveRecordingId('');
    const params = new URLSearchParams(location.search);
    if (params.has('watch') || params.has('stream')) {
      params.delete('watch');
      params.delete('stream');
      const nextSearch = params.toString();
      navigate(nextSearch ? `/media?${nextSearch}` : '/media', { replace: true });
    }
  };

  const selectedModalRecording =
    activeSermon?.recordings?.find(r => r.id === activeRecordingId) ||
    activeSermon?.recordings?.[0] ||
    null;
  const activeSermonPlaybackUrl = selectedModalRecording?.playback_url || activeSermon?.playbackUrl || '';
  const activeSermonParsed = activeSermon
    ? parseBroadcastMediaUrl(activeSermonPlaybackUrl, activeSermon.platform, { privacyEnhanced: true })
    : null;

  const currentShareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/#/media${activeLiveStream?.id ? `?stream=${encodeURIComponent(activeLiveStream.id)}` : ''}`
      : 'https://faithhealingbiblechurch.org';

  const scrollToRef = (ref: React.RefObject<HTMLElement | null>) => {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <main className="fhbc-media-dashboard-page">
      <div className="fhbc-media-dashboard-shell">
        <PublicDataNotice loading={data.loading} error={data.error} />

        {!data.loading && !data.error && (
          <>
            {/* ROW 1: Adaptive Hero Broadcast Grid */}
            <section id="media-live-stage" ref={liveStageRef} className={topGridLayoutClass} aria-label="Live broadcast stage, engagement, and upcoming schedule">
              {/* Column 1: Live / Standby Video Player */}
              <div className="fhbc-media-stage-card">
                <div className="fhbc-media-stage-frame-wrap">
                  {activeLiveStream ? (
                    <>
                      <div className="fhbc-media-stage-hud">
                        <div className="fhbc-media-stage-badges">
                          <span className="fhbc-media-live-pill">
                            <span className="fhbc-media-live-dot" aria-hidden="true" />
                            <span>LIVE</span>
                          </span>
                          <span className="fhbc-media-viewer-pill">
                            <Eye size={13} aria-hidden="true" />
                            <span className="tabular-nums">{formatCompactViewerCount(activeLiveStream.view_count)}</span>
                          </span>
                          <span className="fhbc-media-branch-hud-pill">
                            <MapPin size={12} aria-hidden="true" />
                            <span>{activeLiveBranch ? activeLiveBranch.name : 'Church-wide'}</span>
                          </span>
                        </div>
                      </div>
                      <EmbeddedVideoStage
                        playbackUrl={activeLivePlaybackUrl}
                        platform={activeLiveStream.platform}
                        title={activeLiveStream.title}
                        posterUrl={activeLiveStream.thumbnail_url || activeLiveParsed?.suggestedThumbnailUrl}
                        standbyNote="The broadcast is live now. Refresh if the video player is still buffering."
                      />
                    </>
                  ) : standbyPreviewEntry ? (
                    <>
                      <div className="fhbc-media-stage-hud">
                        <div className="fhbc-media-stage-badges">
                          <span className="fhbc-media-standby-pill">
                            <span>ON DEMAND</span>
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setStandbyPreviewId('')}
                          className="fhbc-media-hud-close"
                        >
                          Back to Standby
                        </button>
                      </div>
                      <EmbeddedVideoStage
                        playbackUrl={standbyPreviewEntry.playbackUrl}
                        platform={standbyPreviewEntry.platform}
                        title={standbyPreviewEntry.title}
                        posterUrl={standbyPreviewEntry.thumbnailUrl}
                      />
                    </>
                  ) : (
                    <div className="fhbc-media-stage-standby">
                      <div className="fhbc-media-stage-hud">
                        <div className="fhbc-media-stage-badges">
                          <span className="fhbc-media-standby-pill">OFF AIR · STANDBY</span>
                        </div>
                      </div>
                      <div className="fhbc-media-standby-center">
                        <Radio size={34} aria-hidden="true" />
                        <h2>{section.title || 'Live Sanctuary & Sermon Media'}</h2>
                        <p>{section.offlineStandbyNote}</p>
                        {sermonCatalog.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setStandbyPreviewId(sermonCatalog[0].id)}
                            className="fhbc-media-standby-play-btn"
                          >
                            <Play size={15} fill="currentColor" aria-hidden="true" />
                            <span>Watch Latest Sermon</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Crisp Bottom Broadcast Caption Strip */}
                <div className="fhbc-media-stage-caption">
                  <div className="fhbc-media-stage-caption-text">
                    {activeLiveStream ? (
                      <>
                        <h1>{activeLiveStream.title}</h1>
                        <p>
                          {[
                            activeLiveStream.description,
                            activeLiveBranch ? `${activeLiveBranch.name}${activeLiveBranch.is_main_branch ? ' (Main Sanctuary)' : ''}` : 'All Campuses',
                            activeLiveEvent ? activeLiveEvent.title : ''
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </>
                    ) : standbyPreviewEntry ? (
                      <>
                        <h1>{standbyPreviewEntry.title}</h1>
                        <p>
                          {[standbyPreviewEntry.speaker, standbyPreviewEntry.series, standbyPreviewEntry.branchName]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </>
                    ) : (
                      <>
                        <h1>Sunday Worship Service</h1>
                        <p>
                          {upcomingCardData
                            ? `Next live service: ${upcomingCardData.title} · ${publicDate(upcomingCardData.startIso)}`
                            : section.lead || 'Join us live for worship, prayer, and the Word of God.'}
                        </p>
                      </>
                    )}
                  </div>
                  <div className="fhbc-media-stage-actions">
                    {!showUpcomingWidget && section.enableShareButton && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleShare(
                            activeLiveStream?.title || upcomingCardData?.title || 'Faith Healing Bible Church Live',
                            activeLiveStream?.id || upcomingCardData?.shareId
                          )
                        }
                        className="fhbc-media-stage-source-link"
                      >
                        <Share2 size={13} aria-hidden="true" />
                        <span>{shareFeedback || 'Share'}</span>
                      </button>
                    )}
                    {activeLiveParsed?.watchUrl && (
                      <a
                        href={activeLiveParsed.watchUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="fhbc-media-stage-source-link"
                      >
                        <span>Open Source</span>
                        <ExternalLink size={13} aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>
              </div>

              {/* Column 2A: Live Chat & Prayer Requests Card (when enabled) */}
              {showCommunityPanel && (
                <aside className="fhbc-media-chat-card" aria-label="Broadcast chat and prayer requests">
                  <div
                    className={`fhbc-media-chat-tabs ${chatEnabled && prayerEnabled ? '' : 'is-single'}`}
                    role={chatEnabled && prayerEnabled ? 'tablist' : undefined}
                    aria-label="Congregation interaction"
                  >
                    {chatEnabled && (
                      <button
                        type="button"
                        role={prayerEnabled ? 'tab' : undefined}
                        aria-selected={prayerEnabled ? effectiveCommunityTab === 'chat' : undefined}
                        onClick={() => {
                          setCommunityTab('chat');
                          setComposerNotice(null);
                        }}
                        className={effectiveCommunityTab === 'chat' ? 'is-active' : ''}
                      >
                        <MessageSquare size={15} aria-hidden="true" />
                        <span>Live Chat</span>
                      </button>
                    )}
                    {prayerEnabled && (
                      <button
                        type="button"
                        role={chatEnabled ? 'tab' : undefined}
                        aria-selected={chatEnabled ? effectiveCommunityTab === 'prayer' : undefined}
                        onClick={() => {
                          setCommunityTab('prayer');
                          setComposerNotice(null);
                        }}
                        className={effectiveCommunityTab === 'prayer' ? 'is-active' : ''}
                      >
                        <HeartHandshake size={15} aria-hidden="true" />
                        <span>Prayer Requests</span>
                      </button>
                    )}
                  </div>

                  <div className="fhbc-media-chat-feed" ref={chatScrollRef}>
                    {effectiveCommunityTab === 'chat' ? (
                    displayedChats.length > 0 ? (
                      displayedChats.map(msg => (
                        <div className="fhbc-media-chat-item" key={msg.id}>
                          <span
                            className="fhbc-media-chat-avatar"
                            style={{ backgroundColor: getAvatarColor(msg.sender_name) }}
                            aria-hidden="true"
                          >
                            {msg.sender_initials}
                          </span>
                          <div className="fhbc-media-chat-body">
                            <div className="fhbc-media-chat-head">
                              <strong>{msg.sender_name}</strong>
                              <time>{formatChatTimestamp(msg.created_at)}</time>
                            </div>
                            <p>{msg.message}</p>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="fhbc-media-chat-empty">
                        <MessageSquare size={22} aria-hidden="true" />
                        <p>
                          {activeLiveStream
                            ? 'Welcome to the live service chat. Say hello and share an Amen below.'
                            : 'Fellowship chat opens when a live service begins. Share an encouraging note below.'}
                        </p>
                      </div>
                    )
                  ) : displayedPrayers.length > 0 ? (
                    displayedPrayers.map(req => (
                      <div className="fhbc-media-chat-item" key={req.id}>
                        <span
                          className="fhbc-media-chat-avatar"
                          style={{ backgroundColor: getAvatarColor(req.requester_name) }}
                          aria-hidden="true"
                        >
                          {req.requester_initials}
                        </span>
                        <div className="fhbc-media-chat-body">
                          <div className="fhbc-media-chat-head">
                            <strong>{req.requester_name}</strong>
                            <time>{formatChatTimestamp(req.created_at)}</time>
                          </div>
                          <p>{req.request_text}</p>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="fhbc-media-chat-empty">
                      <HeartHandshake size={22} aria-hidden="true" />
                      <p>Share a prayer request below so the congregation can stand in prayer with you.</p>
                    </div>
                  )}
                </div>

                <form className="fhbc-media-chat-composer" onSubmit={handleCommunitySubmit}>
                  {!signedInProfile && (
                    <div className="fhbc-media-guest-row">
                      {editingGuestName ? (
                        <div className="fhbc-media-guest-input-wrap">
                          <input
                            type="text"
                            value={guestDisplayName}
                            onChange={e => setGuestDisplayName(e.target.value)}
                            placeholder="Your display name"
                            aria-label="Your display name"
                            maxLength={48}
                          />
                          <button type="button" onClick={() => setEditingGuestName(false)}>
                            Done
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="fhbc-media-guest-toggle"
                          onClick={() => setEditingGuestName(true)}
                        >
                          Posting as {guestDisplayName.trim() || 'Guest Viewer'} · Change name
                        </button>
                      )}
                    </div>
                  )}
                  {composerNotice && <div className="fhbc-media-composer-notice">{composerNotice}</div>}
                  <div className="fhbc-media-chat-input-row">
                    <input
                      type="text"
                      value={composerText}
                      onChange={e => setComposerText(e.target.value)}
                      placeholder={
                        effectiveCommunityTab === 'chat' ? 'Type a message...' : 'Share a prayer request...'
                      }
                      aria-label={effectiveCommunityTab === 'chat' ? 'Type a chat message' : 'Share a prayer request'}
                      maxLength={1000}
                    />
                    <button
                      type="submit"
                      disabled={composerBusy || !composerText.trim()}
                      aria-label={effectiveCommunityTab === 'chat' ? 'Send chat message' : 'Submit prayer request'}
                    >
                      <Send size={15} aria-hidden="true" />
                    </button>
                  </div>
                </form>
              </aside>
              )}

              {/* Column 2B: Other Live Services Vertical List (when Chat & Prayer are disabled and multiple branches are live) */}
              {showMiddleOtherLivePanel && (
                <aside className="fhbc-media-branches-panel" aria-label="Other branches streaming live">
                  <div className="fhbc-media-branches-head">
                    <div className="fhbc-media-branches-head-title">
                      <Radio size={15} aria-hidden="true" />
                      <h2>Other Live Services</h2>
                    </div>
                    <span className="fhbc-media-branches-count">{otherLiveStreams.length} Live</span>
                  </div>

                  <div className="fhbc-media-branches-watching">
                    <span>Now watching:</span>
                    <strong>{activeLiveBranch ? activeLiveBranch.name : 'Church-wide'}</strong>
                  </div>

                  <div className="fhbc-media-branches-feed">
                    {otherLiveStreams.map(stream => {
                      const branch = stream.branch_id ? branchesById.get(stream.branch_id) : null;
                      const branchTitle = branch
                        ? `${branch.name}${branch.is_main_branch ? ' (Main)' : ''}`
                        : 'All Campuses';
                      const parsedStream = parseBroadcastMediaUrl(
                        stream.stream_url || stream.embed_url || '',
                        stream.platform,
                        { privacyEnhanced: true }
                      );
                      const thumbUrl = sanitizeCmsImageUrl(stream.thumbnail_url) || parsedStream.suggestedThumbnailUrl || '';

                      return (
                        <button
                          key={stream.id}
                          type="button"
                          onClick={() => handleSwitchLiveStream(stream.id)}
                          className="fhbc-media-branch-vitem"
                        >
                          <div className="fhbc-media-branch-vthumb">
                            <MediaThumbnail
                              src={thumbUrl}
                              alt={stream.title}
                              kicker={branchTitle}
                            />
                            <span className="fhbc-media-branch-vlive-dot" aria-hidden="true" />
                          </div>
                          <div className="fhbc-media-branch-vcopy">
                            <span className="fhbc-media-branch-vpills">
                              <span className="fhbc-media-branch-vcampus">{branchTitle}</span>
                              <span className="fhbc-media-branch-vviewers tabular-nums">
                                <Eye size={11} aria-hidden="true" />
                                {formatCompactViewerCount(stream.view_count)}
                              </span>
                            </span>
                            <strong>{stream.title}</strong>
                            <small>{stream.description || `${stream.platform.toUpperCase()} Live Broadcast`}</small>
                          </div>
                          <span className="fhbc-media-branch-vplay" aria-hidden="true">
                            <Play size={13} fill="currentColor" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </aside>
              )}

              {/* Column 3: Upcoming Broadcast Card */}
              {showUpcomingWidget && (
                <aside className="fhbc-media-upcoming-widget" aria-label="Upcoming broadcast countdown">
                <div className="fhbc-media-widget-header">
                  <div className="fhbc-media-widget-title">
                    <CalendarDays size={18} aria-hidden="true" />
                    <h2>Upcoming Broadcast</h2>
                  </div>
                  {upcomingStreams.length > 1 && (
                    <div className="fhbc-media-widget-pager">
                      <button
                        type="button"
                        onClick={() =>
                          setUpcomingIndex((safeUpcomingIndex - 1 + upcomingStreams.length) % upcomingStreams.length)
                        }
                        aria-label="Previous upcoming broadcast"
                      >
                        <ChevronLeft size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setUpcomingIndex((safeUpcomingIndex + 1) % upcomingStreams.length)}
                        aria-label="Next upcoming broadcast"
                      >
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  )}
                </div>

                {upcomingCardData ? (
                  <>
                    <div className="fhbc-media-upcoming-preview">
                      <div className="fhbc-media-cal-badge" aria-hidden="true">
                        <span>{calendarParts.weekday}</span>
                        <strong>{calendarParts.day}</strong>
                        <small>{calendarParts.month}</small>
                      </div>
                      <div className="fhbc-media-upcoming-meta">
                        <h3>{upcomingCardData.title}</h3>
                        <p className="tabular-nums">
                          {publicTime(upcomingCardData.startIso) || publicDate(upcomingCardData.startIso)}
                          {upcomingCardData.endIso && publicTime(upcomingCardData.endIso)
                            ? ` – ${publicTime(upcomingCardData.endIso)}`
                            : ''}
                        </p>
                        <span>
                          <MapPin size={12} aria-hidden="true" />
                          <span>{upcomingCardData.locationName}</span>
                        </span>
                      </div>
                    </div>

                    <div className="fhbc-media-countdown-grid" aria-label="Countdown to broadcast">
                      <div>
                        <strong className="tabular-nums">{countdownParts.days}</strong>
                        <span>Days</span>
                      </div>
                      <div>
                        <strong className="tabular-nums">{countdownParts.hours}</strong>
                        <span>Hours</span>
                      </div>
                      <div>
                        <strong className="tabular-nums">{countdownParts.mins}</strong>
                        <span>Mins</span>
                      </div>
                      <div>
                        <strong className="tabular-nums">{countdownParts.secs}</strong>
                        <span>Secs</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      className={`fhbc-media-remind-btn ${reminderSavedForId === upcomingCardData.id ? 'is-saved' : ''}`}
                      onClick={() => {
                        triggerBroadcastCalendarReminder(
                          upcomingCardData.title,
                          upcomingCardData.startIso,
                          upcomingCardData.locationName,
                          upcomingCardData.description
                        );
                        setReminderSavedForId(upcomingCardData.id);
                      }}
                    >
                      {reminderSavedForId === upcomingCardData.id ? (
                        <>
                          <Check size={16} aria-hidden="true" />
                          <span>Reminder Added</span>
                        </>
                      ) : (
                        <>
                          <Bell size={16} aria-hidden="true" />
                          <span>Remind Me</span>
                        </>
                      )}
                    </button>
                  </>
                ) : (
                  <div className="fhbc-media-upcoming-empty">
                    <p>Upcoming church broadcasts and midweek gatherings are updated automatically when scheduled.</p>
                    <Link to="/events" className="fhbc-media-remind-btn">
                      <CalendarDays size={16} aria-hidden="true" />
                      <span>Browse Church Calendar</span>
                    </Link>
                  </div>
                )}

                {section.enableShareButton && (
                  <div className="fhbc-media-share-bar">
                    <span>{shareFeedback || 'Share This Stream:'}</span>
                    <div className="fhbc-media-share-icons">
                      <a
                        href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(currentShareUrl)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="fhbc-share-circle is-fb"
                        aria-label="Share stream on Facebook"
                      >
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
                          <path d="M13.5 9H16V6h-2.5C11.57 6 10 7.57 10 9.5V11H8v3h2v7h3v-7h2.3l.7-3H13v-1.5c0-.28.22-.5.5-.5z" />
                        </svg>
                      </a>
                      <a
                        href={
                          activeLiveParsed?.watchUrl ||
                          upcomingCardData?.watchUrl ||
                          'https://www.youtube.com/'
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="fhbc-share-circle is-yt"
                        aria-label="Open stream on YouTube"
                      >
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
                          <path d="M21.6 7.2a2.7 2.7 0 0 0-1.9-1.9C18 4.8 12 4.8 12 4.8s-6 0-7.7.5a2.7 2.7 0 0 0-1.9 1.9A28.4 28.4 0 0 0 2 12a28.4 28.4 0 0 0 .4 4.8 2.7 2.7 0 0 0 1.9 1.9c1.7.5 7.7.5 7.7.5s6 0 7.7-.5a2.7 2.7 0 0 0 1.9-1.9A28.4 28.4 0 0 0 22 12a28.4 28.4 0 0 0-.4-4.8zM10 15.2V8.8L15.6 12 10 15.2z" />
                        </svg>
                      </a>
                      <button
                        type="button"
                        className="fhbc-share-circle is-copy"
                        onClick={() =>
                          void handleShare(
                            activeLiveStream?.title || upcomingCardData?.title || 'Faith Healing Bible Church Live',
                            activeLiveStream?.id || upcomingCardData?.shareId
                          )
                        }
                        aria-label="Copy broadcast link"
                      >
                        {shareFeedback === 'Link copied' ? <Check size={14} /> : <Link2 size={14} />}
                      </button>
                    </div>
                  </div>
                )}
                </aside>
              )}
            </section>

            {/* ROW 1B: Other Live Branch Services Cards (when Chat/Prayer panel is active & multiple branches are live) */}
            {showCommunityPanel && otherLiveStreams.length > 0 && (
              <section
                id="media-other-live-services"
                className="fhbc-media-other-live-section"
                aria-label="Other branches streaming live right now"
              >
                <div className="fhbc-media-other-live-head">
                  <div className="fhbc-media-other-live-title">
                    <span className="fhbc-media-live-pill">
                      <span className="fhbc-media-live-dot" aria-hidden="true" />
                      <span>LIVE NOW</span>
                    </span>
                    <div>
                      <h2>Other Live Services Across Branches</h2>
                      <p>
                        {otherLiveStreams.length} additional{' '}
                        {otherLiveStreams.length === 1 ? 'campus is' : 'campuses are'} streaming live. Select any service to watch it in the main player above.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="fhbc-media-other-live-grid">
                  {otherLiveStreams.map(stream => {
                    const branch = stream.branch_id ? branchesById.get(stream.branch_id) : null;
                    const branchTitle = branch
                      ? `${branch.name}${branch.is_main_branch ? ' (Main)' : ''}`
                      : 'All Campuses';
                    const parsedStream = parseBroadcastMediaUrl(
                      stream.stream_url || stream.embed_url || '',
                      stream.platform,
                      { privacyEnhanced: true }
                    );
                    const thumbUrl = sanitizeCmsImageUrl(stream.thumbnail_url) || parsedStream.suggestedThumbnailUrl || '';

                    return (
                      <article className="fhbc-media-other-live-card" key={stream.id}>
                        <button
                          type="button"
                          onClick={() => handleSwitchLiveStream(stream.id)}
                          className="fhbc-media-other-live-btn"
                        >
                          <div className="fhbc-media-other-live-thumb">
                            <MediaThumbnail
                              src={thumbUrl}
                              alt={stream.title}
                              kicker={branchTitle}
                            />
                            <span className="fhbc-media-other-live-badge">
                              <span className="fhbc-media-live-dot" aria-hidden="true" />
                              <span>LIVE</span>
                            </span>
                            <span className="fhbc-media-other-live-viewers tabular-nums">
                              <Eye size={12} aria-hidden="true" />
                              <span>{formatCompactViewerCount(stream.view_count)}</span>
                            </span>
                          </div>
                          <div className="fhbc-media-other-live-body">
                            <span className="fhbc-media-other-live-campus">
                              <MapPin size={12} aria-hidden="true" />
                              <span>{branchTitle}</span>
                            </span>
                            <h3>{stream.title}</h3>
                            <p>{stream.description || `Streaming live via ${stream.platform.toUpperCase()}`}</p>
                            <div className="fhbc-media-other-live-foot">
                              <span>Switch to Main Player</span>
                              <span className="fhbc-media-other-live-watch">
                                <Play size={13} fill="currentColor" aria-hidden="true" />
                                <span>Watch</span>
                              </span>
                            </div>
                          </div>
                        </button>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {/* ROW 2: Sermon Library (Left) + Audio Messages (Right) */}
            {(section.showRecentSermons || section.showAudioResources) && (
              <section
                className={`fhbc-media-catalog-grid ${
                  !(section.showRecentSermons && section.showAudioResources) ? 'is-single' : ''
                }`}
                aria-label="Sermon library and audio messages"
              >
                {section.showRecentSermons && (
                  <article id="media-sermon-library" ref={sermonLibraryRef} className="fhbc-media-panel-card">
                    <div className="fhbc-media-panel-head">
                      <div className="fhbc-media-panel-title">
                        <span className="fhbc-media-panel-icon is-navy" aria-hidden="true">
                          <Play size={14} fill="currentColor" />
                        </span>
                        <h2>Sermon Library</h2>
                      </div>
                      <div className="fhbc-media-panel-tools">
                        {sermonCatalog.length > 0 && (
                          <div className="fhbc-media-inline-search">
                            <Search size={14} aria-hidden="true" />
                            <input
                              type="search"
                              value={sermonSearch}
                              onChange={e => setSermonSearch(e.target.value)}
                              placeholder="Search sermons..."
                              aria-label="Search sermons"
                            />
                            {sermonSearch && (
                              <button type="button" onClick={() => setSermonSearch('')} aria-label="Clear search">
                                <X size={13} />
                              </button>
                            )}
                          </div>
                        )}
                        {filteredSermons.length > 4 && (
                          <button
                            type="button"
                            className="fhbc-media-view-all"
                            onClick={() => setShowAllSermons(prev => !prev)}
                          >
                            <span>{showAllSermons ? 'Show Less' : 'View All'}</span>
                            <ArrowRight size={14} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    {(showSeriesFilters || selectedSeries !== 'all') && seriesOptions.length > 1 && (
                      <div className="fhbc-media-series-bar" role="tablist" aria-label="Filter by sermon series">
                        <button
                          type="button"
                          role="tab"
                          aria-selected={selectedSeries === 'all'}
                          onClick={() => setSelectedSeries('all')}
                          className={selectedSeries === 'all' ? 'is-active' : ''}
                        >
                          All Series
                        </button>
                        {seriesOptions.map(seriesName => (
                          <button
                            key={seriesName}
                            type="button"
                            role="tab"
                            aria-selected={selectedSeries === seriesName}
                            onClick={() => setSelectedSeries(seriesName)}
                            className={selectedSeries === seriesName ? 'is-active' : ''}
                          >
                            {seriesName}
                          </button>
                        ))}
                      </div>
                    )}

                    {visibleSermons.length > 0 ? (
                      <div className="fhbc-media-sermon-grid">
                        {visibleSermons.map(entry => (
                          <article className="fhbc-media-sermon-card" key={entry.id}>
                            <button
                              type="button"
                              onClick={() => openSermonModal(entry)}
                              className="fhbc-media-sermon-btn"
                              aria-label={`Play ${entry.title}`}
                            >
                              <div className="fhbc-media-sermon-thumb">
                                <MediaThumbnail
                                  src={entry.thumbnailUrl}
                                  alt={entry.title}
                                  kicker={entry.series || entry.branchName}
                                />
                                {(entry.durationSeconds || entry.dateIso) && (
                                  <time className="fhbc-media-duration-badge tabular-nums">
                                    {entry.durationSeconds
                                      ? formatStreamDuration(entry.durationSeconds)
                                      : publicDate(entry.dateIso)}
                                  </time>
                                )}
                              </div>
                              <div className="fhbc-media-sermon-info">
                                <h3>{entry.title}</h3>
                                <div className="fhbc-media-sermon-bottom">
                                  <div className="fhbc-media-sermon-meta">
                                    <span>{entry.speaker || entry.branchName}</span>
                                    <small>{entry.series}</small>
                                  </div>
                                  <span className="fhbc-media-sermon-play-circle" aria-hidden="true">
                                    <Play size={13} fill="currentColor" />
                                  </span>
                                </div>
                              </div>
                            </button>
                          </article>
                        ))}
                      </div>
                    ) : sermonCatalog.length > 0 ? (
                      <div className="fhbc-media-inline-empty">
                        <p>No recorded sermons match your filter.</p>
                        <button
                          type="button"
                          onClick={() => {
                            setSermonSearch('');
                            setSelectedSeries('all');
                          }}
                        >
                          Reset Filters
                        </button>
                      </div>
                    ) : (
                      <div className="fhbc-media-inline-empty">
                        <p>Recorded sermons and replays will appear here as broadcasts are archived or published.</p>
                      </div>
                    )}
                  </article>
                )}

                {section.showAudioResources && (
                  <article id="media-audio-messages" ref={audioMessagesRef} className="fhbc-media-panel-card fhbc-media-audio-panel">
                    <div className="fhbc-media-panel-head">
                      <div className="fhbc-media-panel-title">
                        <Headphones size={20} className="fhbc-media-audio-head-icon" aria-hidden="true" />
                        <h2>Audio Messages</h2>
                      </div>
                      {publishedAudioItems.length > 3 && (
                        <button
                          type="button"
                          className="fhbc-media-view-all"
                          onClick={() => setShowAllAudio(prev => !prev)}
                        >
                          <span>{showAllAudio ? 'Show Less' : 'View All'}</span>
                          <ArrowRight size={14} aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    {visibleAudioItems.length > 0 ? (
                      <div className="fhbc-media-audio-list">
                        {visibleAudioItems.map(item => {
                          const isCurrent = activeAudioItem?.id === item.id;
                          return (
                            <div
                              key={item.id}
                              className={`fhbc-media-audio-row ${isCurrent ? 'is-playing' : ''}`}
                            >
                              <span className="fhbc-media-audio-badge" aria-hidden="true">
                                <Music size={16} />
                              </span>
                              <div className="fhbc-media-audio-copy">
                                <strong>{item.title}</strong>
                                <span>{[item.speaker, item.series].filter(Boolean).join(' · ') || 'Church Audio'}</span>
                              </div>
                              {(item.duration || item.published_date) && (
                                <time className="fhbc-media-audio-time tabular-nums">
                                  {item.duration || publicDate(item.published_date)}
                                </time>
                              )}
                              <button
                                type="button"
                                className="fhbc-media-audio-play"
                                onClick={() => setActiveAudioItem(isCurrent ? null : item)}
                                aria-label={isCurrent ? `Stop ${item.title}` : `Listen to ${item.title}`}
                              >
                                {isCurrent ? (
                                  <Pause size={14} fill="currentColor" />
                                ) : (
                                  <Play size={14} fill="currentColor" />
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="fhbc-media-inline-empty">
                        <p>Audio teachings and podcasts will appear here once published in the church library.</p>
                      </div>
                    )}

                    {activeAudioItem && (() => {
                      const resolvedAudioUrl = sanitizeCmsMediaUrl(activeAudioItem.media_url);
                      const directAudio = isDirectAudioMediaUrl(resolvedAudioUrl);
                      const safeDownloadName = `${activeAudioItem.title
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, '-')
                        .replace(/^-+|-+$/g, '') || 'sermon-audio'}`;
                      return (
                        <div className="fhbc-media-audio-dock">
                          <div className="fhbc-media-audio-dock-head">
                            <div>
                              <strong>Now Listening: {activeAudioItem.title}</strong>
                              {(activeAudioItem.speaker || activeAudioItem.duration) && (
                                <span>
                                  {[activeAudioItem.speaker, activeAudioItem.duration]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => setActiveAudioItem(null)}
                              aria-label="Close audio player"
                            >
                              <X size={14} />
                            </button>
                          </div>
                          {directAudio ? (
                            <>
                              <audio
                                key={activeAudioItem.id}
                                controls
                                autoPlay
                                src={resolvedAudioUrl}
                                className="fhbc-media-audio-player"
                              />
                              <div className="fhbc-media-audio-dock-actions">
                                <a
                                  href={resolvedAudioUrl}
                                  download={safeDownloadName}
                                  target={resolvedAudioUrl.startsWith('http') ? '_blank' : undefined}
                                  rel={resolvedAudioUrl.startsWith('http') ? 'noreferrer' : undefined}
                                  className="fhbc-media-audio-ext"
                                >
                                  <Download size={13} aria-hidden="true" />
                                  <span>Download Audio</span>
                                </a>
                              </div>
                            </>
                          ) : resolvedAudioUrl ? (
                            <a
                              href={resolvedAudioUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="fhbc-media-audio-ext"
                            >
                              <span>Open External Audio Stream</span>
                              <ArrowUpRight size={14} aria-hidden="true" />
                            </a>
                          ) : (
                            <p className="fhbc-media-audio-missing">Audio file URL is not attached yet.</p>
                          )}
                        </div>
                      );
                    })()}
                  </article>
                )}
              </section>
            )}

            {/* ROW 3: 5-Column Quick Navigation Tiles */}
            <nav className="fhbc-media-quick-grid" aria-label="Quick media actions">
              <button
                type="button"
                className="fhbc-media-quick-tile"
                onClick={() => scrollToRef(liveStageRef)}
              >
                <span className="fhbc-media-quick-icon" aria-hidden="true">
                  <Video size={19} />
                </span>
                <div>
                  <strong>Watch Live</strong>
                  <span>Join our live services</span>
                </div>
              </button>

              <Link to="/events" className="fhbc-media-quick-tile">
                <span className="fhbc-media-quick-icon" aria-hidden="true">
                  <CalendarDays size={19} />
                </span>
                <div>
                  <strong>Upcoming Events</strong>
                  <span>See what&apos;s coming up</span>
                </div>
              </Link>

              <button
                type="button"
                className={`fhbc-media-quick-tile ${showDownloadsDrawer ? 'is-active' : ''}`}
                onClick={() => {
                  setShowDownloadsDrawer(prev => !prev);
                  window.setTimeout(() => scrollToRef(downloadsDrawerRef), 80);
                }}
              >
                <span className="fhbc-media-quick-icon" aria-hidden="true">
                  <Download size={19} />
                </span>
                <div>
                  <strong>Downloads</strong>
                  <span>Get sermon notes</span>
                </div>
              </button>

              <button
                type="button"
                className="fhbc-media-quick-tile"
                onClick={() => {
                  setShowSeriesFilters(true);
                  setShowAllSermons(true);
                  scrollToRef(sermonLibraryRef);
                }}
              >
                <span className="fhbc-media-quick-icon" aria-hidden="true">
                  <Layers size={19} />
                </span>
                <div>
                  <strong>Sermon Series</strong>
                  <span>Explore our series</span>
                </div>
              </button>

              <button
                type="button"
                className="fhbc-media-quick-tile"
                onClick={() => {
                  setShowAllAudio(true);
                  scrollToRef(audioMessagesRef);
                }}
              >
                <span className="fhbc-media-quick-icon" aria-hidden="true">
                  <Podcast size={19} />
                </span>
                <div>
                  <strong>Podcasts</strong>
                  <span>Listen on the go</span>
                </div>
              </button>
            </nav>

            {/* Collapsible Sermon Notes & Study Guides Drawer */}
            {showDownloadsDrawer && (
              <section
                id="media-downloads-drawer"
                ref={downloadsDrawerRef}
                className="fhbc-media-panel-card fhbc-media-downloads-card"
                aria-label="Sermon notes and downloadable study guides"
              >
                <div className="fhbc-media-panel-head">
                  <div className="fhbc-media-panel-title">
                    <span className="fhbc-media-panel-icon is-navy" aria-hidden="true">
                      <BookOpen size={14} />
                    </span>
                    <h2>Sermon Notes &amp; Study Downloads</h2>
                  </div>
                  <button
                    type="button"
                    className="fhbc-media-view-all"
                    onClick={() => setShowDownloadsDrawer(false)}
                  >
                    <span>Close</span>
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>

                {publishedNotesItems.length > 0 ? (
                  <div className="fhbc-media-notes-grid">
                    {publishedNotesItems.map(item => {
                      const notesHref = sanitizeCmsLinkUrl(item.media_url, '');
                      return (
                        <article className="fhbc-media-note-item" key={item.id}>
                          <div>
                            <strong>{item.title}</strong>
                            {(item.speaker || item.series) && (
                              <span>{[item.speaker, item.series].filter(Boolean).join(' · ')}</span>
                            )}
                            {item.summary && <p>{item.summary}</p>}
                          </div>
                          {notesHref && (
                            <a
                              href={notesHref}
                              target={notesHref.startsWith('http') ? '_blank' : undefined}
                              rel={notesHref.startsWith('http') ? 'noreferrer' : undefined}
                              className="fhbc-media-note-download"
                            >
                              <Download size={14} aria-hidden="true" />
                              <span>Open Notes</span>
                            </a>
                          )}
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <div className="fhbc-media-inline-empty">
                    <p>No sermon study notes have been published yet. Check back after the next Sunday teaching.</p>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>

      {/* ROW 4: Bottom Scripture Bar */}
      <section className="fhbc-media-scripture-bar" aria-label="Church scripture message">
        <div className="fhbc-media-scripture-inner">
          <p>
            <em>“For where two or three gather in my name, there am I with them.”</em>{' '}
            <span>Matthew 18:20</span>
          </p>
          <Link to="/about" className="fhbc-media-about-btn">
            <span>About Our Church</span>
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </section>

      {/* Embedded On-Demand Sermon Player Modal */}
      {activeSermon && (
        <div
          className="fhbc-group-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="fhbc-sermon-modal-title"
          onClick={event => {
            if (event.target === event.currentTarget) closeSermonModal();
          }}
        >
          <div className="fhbc-media-player-modal">
            <button
              type="button"
              className="fhbc-group-modal-close"
              onClick={closeSermonModal}
              aria-label="Close video player"
              autoFocus
            >
              <X size={19} strokeWidth={2.5} />
            </button>

            <EmbeddedVideoStage
              playbackUrl={activeSermonPlaybackUrl}
              platform={activeSermon.platform}
              title={selectedModalRecording?.recording_title || activeSermon.title}
              posterUrl={activeSermon.thumbnailUrl}
              standbyNote="This sermon entry does not have a playable embed link attached yet."
            />

            <div className="fhbc-media-modal-body">
              {activeSermon.recordings && activeSermon.recordings.length > 1 && (
                <div className="fhbc-media-recording-tabs" role="tablist" aria-label="Select recording">
                  {activeSermon.recordings.map(rec => {
                    const isSelected = selectedModalRecording?.id === rec.id;
                    return (
                      <button
                        key={rec.id}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => setActiveRecordingId(rec.id)}
                        className={isSelected ? 'is-active' : ''}
                      >
                        <Play size={12} aria-hidden="true" />
                        <span>{rec.recording_title}</span>
                        {rec.duration_seconds ? (
                          <span className="tabular-nums">({formatStreamDuration(rec.duration_seconds)})</span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="fhbc-media-card-kicker">
                <span>{activeSermon.series || 'Sermon Replay'}</span>
                {activeSermon.branchName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{activeSermon.branchName}</span>
                  </>
                )}
                {activeSermon.dateIso && (
                  <>
                    <span aria-hidden="true">·</span>
                    <time>{publicDate(activeSermon.dateIso)}</time>
                  </>
                )}
                {selectedModalRecording?.duration_seconds ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{formatStreamDuration(selectedModalRecording.duration_seconds)}</span>
                  </>
                ) : null}
              </div>

              <h3 id="fhbc-sermon-modal-title">
                {selectedModalRecording?.recording_title || activeSermon.title}
              </h3>

              {activeSermon.speaker && <p className="fhbc-cms-media-speaker">{activeSermon.speaker}</p>}
              {activeSermon.description && <p className="fhbc-group-modal-desc">{activeSermon.description}</p>}

              <div className="fhbc-group-modal-actions">
                {section.enableShareButton && (
                  <button
                    type="button"
                    onClick={() => void handleShare(activeSermon.title, activeSermon.stream?.id)}
                    className="fhbc-media-share-btn"
                  >
                    {shareFeedback ? <Check size={15} aria-hidden="true" /> : <Share2 size={15} aria-hidden="true" />}
                    <span>{shareFeedback || 'Share Message'}</span>
                  </button>
                )}
                {activeSermonParsed?.watchUrl && (
                  <a
                    href={activeSermonParsed.watchUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="fhbc-text-link"
                  >
                    Open Source Link <ArrowUpRight size={14} aria-hidden="true" />
                  </a>
                )}
                {activeSermon.branchId && (
                  <Link
                    to={`/locations/${encodeURIComponent(activeSermon.branchId)}`}
                    onClick={closeSermonModal}
                    className="fhbc-text-link"
                  >
                    Visit Branch Page <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function AboutPageContent({ data }: { data: PublicChurchData }) {
  const [imgFailed, setImgFailed] = useState(false);
  const aboutImageUrl = String(data.cms.about.imageUrl || '').trim();
  const aboutCaption = String(data.cms.about.imageCaption || '').trim();
  const aboutParagraphs = String(data.cms.about.history || '')
    .split(/\n\s*\n/)
    .map(p => p.trim())
    .filter(Boolean);

  useEffect(() => {
    setImgFailed(false);
  }, [aboutImageUrl]);

  return (
    <div className="fhbc-about-content">
      <div className="fhbc-about-grid">
        <div className="fhbc-about-story">
          <SectionHeading eyebrow={data.cms.about.eyebrow} title={data.cms.about.title} />
          <div className="fhbc-about-copy">
            {aboutParagraphs.map((paragraph, idx) => (
              <p className={idx === 0 ? 'fhbc-about-lead' : 'fhbc-about-paragraph'} key={idx}>
                {paragraph}
              </p>
            ))}
          </div>
          <div className="fhbc-about-actions">
            <Link to="/leadership" className="fhbc-about-link-primary">
              <span>Meet Our Leadership</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
            <Link to="/locations" className="fhbc-about-link-secondary">
              <span>Find a Branch</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="fhbc-about-media">
          <figure className="fhbc-about-figure">
            {aboutImageUrl && !imgFailed ? (
              <img
                src={aboutImageUrl}
                alt="Faith Healing Bible Church congregation gathered in worship and fellowship"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
              />
            ) : (
              <div className="fhbc-about-symbol" role="img" aria-label="Faith Healing Bible Church emblem">
                <Cross size={52} aria-hidden="true" />
                <span>
                  FAITH HEALING
                  <br />
                  BIBLE CHURCH
                </span>
              </div>
            )}
            {aboutCaption && <figcaption className="fhbc-about-caption">{aboutCaption}</figcaption>}
          </figure>
        </div>
      </div>

      <div className="fhbc-purpose-grid">
        <article className="fhbc-purpose-card">
          <div className="fhbc-purpose-kicker">
            <span className="fhbc-purpose-icon" aria-hidden="true">
              <Eye size={17} />
            </span>
            <span>OUR VISION</span>
          </div>
          <h2>Where God is leading us</h2>
          <p>{data.cms.about.vision}</p>
        </article>
        <article className="fhbc-purpose-card">
          <div className="fhbc-purpose-kicker">
            <span className="fhbc-purpose-icon" aria-hidden="true">
              <Compass size={17} />
            </span>
            <span>OUR MISSION</span>
          </div>
          <h2>Our daily calling</h2>
          <p>{data.cms.about.mission}</p>
        </article>
      </div>

      {data.cms.about.values.length > 0 && (
        <div className="fhbc-values">
          <SectionHeading
            eyebrow="CORE VALUES"
            title="What shapes our fellowship"
            text="The Scriptural commitments guiding our worship, teaching, and life together."
          />
          <div className="fhbc-values-grid">
            {data.cms.about.values.map((val, idx) => (
              <article key={val.id} className="fhbc-value-card">
                <div className="fhbc-value-head">
                  <span className="fhbc-value-icon" aria-hidden="true">
                    <Cross size={16} />
                  </span>
                  <span className="fhbc-value-index">{String(idx + 1).padStart(2, '0')}</span>
                </div>
                <h3>{val.title}</h3>
                <p>{val.description}</p>
              </article>
            ))}
          </div>
        </div>
      )}

      <div className="fhbc-page-callout">
        <div>
          <h3>Worship &amp; grow with our church family</h3>
          <p>
            Explore our branches across districts, join a weekly service, or get connected through ministries and
            fellowship groups.
          </p>
        </div>
        <Link to="/locations" className="fhbc-button fhbc-button-red">
          <span>Explore Branches</span>
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

function ContentPage({ path, data }: { path: string; data: PublicChurchData }) {
  const [locationsHeroFailed, setLocationsHeroFailed] = useState(false);
  const customLocationsHeroBg =
    path === '/locations' ? sanitizeCmsImageUrl(data.cms.locationsSection?.heroImageUrl) : '';

  useEffect(() => {
    setLocationsHeroFailed(false);
  }, [customLocationsHeroBg, path]);

  const title = pageTitles[path] || 'Faith Healing Bible Church';
  const subtitle =
    data.cms.pageSubtitles[path as PublicWebsitePageKey] ||
    DEFAULT_PAGE_SUBTITLES[path as PublicWebsitePageKey] ||
    'Discover the ministries, branches, and fellowship of Faith Healing Bible Church.';

  const publishedNews = data.cms.newsItems.filter(item => item.is_published !== false && item.title.trim());
  const publishedGivingChannels = data.cms.giving.channels.filter(c => c.is_published !== false && c.title.trim());

  const locationsHeroBg =
    path === '/locations'
      ? !locationsHeroFailed && customLocationsHeroBg
        ? customLocationsHeroBg
        : locationsHeroCampusImg
      : '';

  return (
    <main className="fhbc-inner-page">
      <section className={`fhbc-page-hero ${locationsHeroBg ? 'has-bg-image' : ''}`}>
        {locationsHeroBg && (
          <>
            <img
              src={locationsHeroBg}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="fhbc-page-hero-bg"
              onError={() => {
                if (!locationsHeroFailed && customLocationsHeroBg) {
                  setLocationsHeroFailed(true);
                }
              }}
            />
            <div className="fhbc-page-hero-scrim" aria-hidden="true" />
          </>
        )}
        <div className="fhbc-container">
          <span className="fhbc-eyebrow fhbc-eyebrow-light">FAITH HEALING BIBLE CHURCH</span>
          <h1>{title}</h1>
          <p>{subtitle}</p>
          <div className="fhbc-breadcrumb">
            <Link to="/">Home</Link>
            <ChevronRight size={14} />
            <span>{title}</span>
          </div>
        </div>
      </section>
      <section className="fhbc-container fhbc-page-content">
        {path === '/leadership' ? (
          <LeadershipDirectory data={data} />
        ) : path === '/locations' ? (
          <LocationsDirectory data={data} />
        ) : path === '/events' ? (
          <EventsDirectory data={data} />
        ) : path === '/ministries' ? (
          <SocialGroupsDirectory data={data} />
        ) : path === '/about' ? (
          <AboutPageContent data={data} />
        ) : path === '/contact' ? (
          <div className="fhbc-contact-grid">
            <div className="fhbc-contact-info">
              <SectionHeading
                eyebrow={data.cms.contact.eyebrow}
                title={data.cms.contact.title}
                text={data.cms.contact.description}
              />
              {data.cms.contact.email && (
                <div className="fhbc-contact-detail">
                  <Mail size={17} aria-hidden="true" />
                  <a href={`mailto:${data.cms.contact.email}`} className="fhbc-contact-link">
                    {data.cms.contact.email}
                  </a>
                </div>
              )}
              {data.cms.contact.phone && (
                <div className="fhbc-contact-detail">
                  <Phone size={17} aria-hidden="true" />
                  <a href={`tel:${data.cms.contact.phone.replace(/\s+/g, '')}`} className="fhbc-contact-link">
                    {data.cms.contact.phone}
                  </a>
                </div>
              )}
              {data.cms.contact.officeAddress && (
                <div className="fhbc-contact-detail">
                  <MapPin size={17} aria-hidden="true" /> <span>{data.cms.contact.officeAddress}</span>
                </div>
              )}
              {data.cms.contact.officeHours && (
                <div className="fhbc-contact-detail">
                  <Clock3 size={17} aria-hidden="true" /> <span>{data.cms.contact.officeHours}</span>
                </div>
              )}
              <div className="fhbc-contact-portal-note">
                <span>Already a member?</span>
                <Link to="/auth" className="fhbc-text-link">
                  Sign in to SCMS Portal <ArrowRight size={15} />
                </Link>
              </div>
            </div>
            <PublicContactForm cmsContact={data.cms.contact} branches={data.branches} />
          </div>
        ) : path === '/give' ? (
          <>
            <SectionHeading
              eyebrow={data.cms.giving.eyebrow}
              title={data.cms.giving.title}
              text={data.cms.giving.introText}
            />
            {publishedGivingChannels.length > 0 ? (
              <>
                <div className="fhbc-cms-giving-grid">
                  {publishedGivingChannels.map(channel => (
                    <article className="fhbc-cms-giving-card" key={channel.id}>
                      <h3>{channel.title}</h3>
                      {channel.account_label && <strong>{channel.account_label}</strong>}
                      {channel.details && <code>{channel.details}</code>}
                      {channel.instructions && <p>{channel.instructions}</p>}
                    </article>
                  ))}
                </div>
                {data.cms.giving.verifiedNotice && (
                  <div className="fhbc-cms-notice">
                    <ShieldCheck size={17} />
                    <span>{data.cms.giving.verifiedNotice}</span>
                  </div>
                )}
              </>
            ) : (
              <EmptyPublicState
                title="Giving channels will be published here"
                text={
                  data.cms.giving.verifiedNotice ||
                  'For your safety, only verified giving details approved by church leadership will be published.'
                }
              />
            )}
          </>
        ) : (
          <EmptyPublicState title="More information coming soon" text="This page is being prepared by the church." />
        )}
      </section>
    </main>
  );
}

function PublicContactForm({
  cmsContact,
  branches
}: {
  cmsContact: PublicWebsiteContactConfig;
  branches: ChurchBranch[];
}) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [category, setCategory] = useState<ContactInquiryCategory>('general');
  const [branchId, setBranchId] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PublicContactInquiryReceipt | null>(null);

  const heading =
    !cmsContact.enquiryTitle || cmsContact.enquiryTitle === 'Church office & member portal'
      ? 'Send us a message'
      : cmsContact.enquiryTitle;
  const intro =
    !cmsContact.enquiryBody ||
    cmsContact.enquiryBody ===
      'Church members can also sign in to the SCMS Portal for branch updates, events, giving records, and ministry coordination.'
      ? 'Have a question, prayer need, or plan to visit soon? Complete this form and our church office or branch pastor will reply.'
      : cmsContact.enquiryBody;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setErrorMessage(null);
    setSubmitting(true);
    try {
      const saved = await submitPublicContactInquiry({
        fullName,
        email,
        phone: phone || null,
        category,
        branchId: branchId || null,
        subject: subject || null,
        message
      });
      setReceipt(saved);
      setFullName('');
      setEmail('');
      setPhone('');
      setSubject('');
      setMessage('');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to send your message right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setReceipt(null);
    setErrorMessage(null);
    setCategory('general');
    setBranchId('');
  };

  return (
    <div className="fhbc-contact-form-card">
      <div className="fhbc-contact-form-head">
        <h3>{heading}</h3>
        <p>{intro}</p>
      </div>

      {receipt ? (
        <div className="fhbc-contact-confirmed" role="status">
          <div className="fhbc-contact-confirmed-head">
            <span className="fhbc-contact-confirmed-icon" aria-hidden="true">
              <Check size={18} strokeWidth={2.6} />
            </span>
            <div>
              <strong>Thank you — your message has been received</strong>
              <p>
                Our {receipt.branch_name ? `${receipt.branch_name} pastoral team` : 'Central Church Office'} will follow up with you soon.
              </p>
            </div>
          </div>
          <dl className="fhbc-contact-confirmed-meta">
            <div>
              <dt>Reference</dt>
              <dd className="tabular-nums">{receipt.reference_code}</dd>
            </div>
            <div>
              <dt>Topic</dt>
              <dd>{CONTACT_INQUIRY_CATEGORY_META[receipt.category]?.label || receipt.category}</dd>
            </div>
            <div>
              <dt>Destination</dt>
              <dd>{receipt.branch_name || 'Central Church Office'}</dd>
            </div>
          </dl>
          <button
            type="button"
            onClick={handleReset}
            className="fhbc-button fhbc-button-outline"
          >
            Send another message
          </button>
        </div>
      ) : (
        <form className="fhbc-contact-form" onSubmit={handleSubmit} noValidate>
          {errorMessage && (
            <div className="fhbc-contact-error" role="alert">
              {errorMessage}
            </div>
          )}

          <div className="fhbc-contact-form-row">
            <label className="fhbc-contact-field">
              <span>Full Name *</span>
              <input
                type="text"
                required
                maxLength={120}
                autoComplete="name"
                value={fullName}
                onChange={e => setFullName(e.target.value)}
                placeholder="e.g. Miriam Sesay"
              />
            </label>
            <label className="fhbc-contact-field">
              <span>Email Address *</span>
              <input
                type="email"
                required
                maxLength={160}
                autoComplete="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </label>
          </div>

          <div className="fhbc-contact-form-row">
            <label className="fhbc-contact-field">
              <span>Phone Number (Optional)</span>
              <input
                type="tel"
                maxLength={40}
                autoComplete="tel"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                placeholder="+1 (555) 000-0000"
              />
            </label>
            <label className="fhbc-contact-field">
              <span>Topic *</span>
              <select
                value={category}
                onChange={e => setCategory(e.target.value as ContactInquiryCategory)}
              >
                {CONTACT_INQUIRY_CATEGORIES.map(key => (
                  <option key={key} value={key}>
                    {CONTACT_INQUIRY_CATEGORY_META[key].label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="fhbc-contact-form-row">
            <label className="fhbc-contact-field">
              <span>Campus or Office</span>
              <select
                value={branchId}
                onChange={e => setBranchId(e.target.value)}
              >
                <option value="">Central Church Office</option>
                {branches.map(branch => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                    {branch.city ? ` — ${branch.city}` : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="fhbc-contact-field">
              <span>Subject (Optional)</span>
              <input
                type="text"
                maxLength={140}
                value={subject}
                onChange={e => setSubject(e.target.value)}
                placeholder="Brief summary of your enquiry"
              />
            </label>
          </div>

          <label className="fhbc-contact-field">
            <div className="fhbc-contact-field-label-row">
              <span>Message *</span>
              <span className="fhbc-contact-char-count tabular-nums">
                {message.length}/3000
              </span>
            </div>
            <textarea
              required
              rows={4}
              maxLength={3000}
              value={message}
              onChange={e => setMessage(e.target.value)}
              placeholder="Share how our pastoral team or church office can serve you..."
            />
          </label>

          <div className="fhbc-contact-form-footer">
            <p className="fhbc-contact-privacy-note">
              {isConfidentialPastoralCategory(category)
                ? 'No portal login required. Prayer and pastoral care requests are routed only to authorized pastoral stewards.'
                : 'No portal login required. Your enquiry goes directly to the selected church campus or office team.'}
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="fhbc-button fhbc-button-primary"
            >
              <Send size={15} aria-hidden="true" />
              <span>{submitting ? 'Sending...' : 'Send Message'}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

type GivingTabKey = 'online' | 'bank' | 'mobile' | 'in_person' | 'faqs';

const GIVING_PRESET_AMOUNTS = [10, 25, 50, 100] as const;

const GIVING_FAQS = [
  {
    id: 'faq-methods',
    question: 'What ways can I give to Faith Healing Bible Church?',
    answer:
      'You can commit a gift online via Card, Mobile Money, or Bank Transfer right here on this page, transfer directly using our verified church bank or mobile money accounts, or give in person during any weekly worship service.'
  },
  {
    id: 'faq-receipts',
    question: 'Will I receive confirmation for my donation?',
    answer:
      'Yes. Submitting a gift generates an immediate confirmation reference number on screen and associates your email address with your offering record. Registered members can also view annual statements inside the SCMS Portal.'
  },
  {
    id: 'faq-designations',
    question: 'Can I designate my gift to a specific ministry or building project?',
    answer:
      'Yes. Use the Fund Designation selector inside the Make a Donation panel to direct your gift toward Tithe, Sunday Offering, Building & Sanctuary Expansion, Missions, or Youth & Children Ministry.'
  },
  {
    id: 'faq-security',
    question: 'How do I verify authentic church bank and mobile money accounts?',
    answer:
      'For your protection, always use only the verified account details published in our Bank Transfer and Mobile Money tabs by Faith Healing Bible Church leadership. We never send private payment requests through unofficial personal accounts.'
  }
] as const;

function GivingPage({ data }: { data: PublicChurchData }) {
  const [activeTab, setActiveTab] = useState<GivingTabKey>('online');
  const [selectedPreset, setSelectedPreset] = useState<number | 'other'>(25);
  const [customAmountInput, setCustomAmountInput] = useState('25');
  const [paymentMethod, setPaymentMethod] = useState<PublicDonationPaymentMethod>('card');
  const [donorName, setDonorName] = useState('');
  const [donorEmail, setDonorEmail] = useState('');
  const [donorPhone, setDonorPhone] = useState('');
  const [branchId, setBranchId] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [note, setNote] = useState('');
  const [isPublicRecognition, setIsPublicRecognition] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PublicDonationReceipt | null>(null);
  const [lastSubmittedEmail, setLastSubmittedEmail] = useState('');
  const [emailDispatch, setEmailDispatch] = useState<GivingEmailDispatchResult | null>(null);
  const [emailDispatching, setEmailDispatching] = useState(false);
  const [recentDonors, setRecentDonors] = useState<PublicRecentDonor[]>([]);
  const [donorsModalOpen, setDonorsModalOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [openFaqId, setOpenFaqId] = useState<string>(GIVING_FAQS[0].id);

  const givingConfig = getGivingConfig();
  const activeFunds = (givingConfig.funds || DEFAULT_GIVING_CONFIG.funds).filter(
    fund => fund.is_active !== false
  );
  const defaultFundName =
    activeFunds.find(fund => fund.is_default)?.name ||
    activeFunds[0]?.name ||
    'Sunday Offering';
  const [fundName, setFundName] = useState(defaultFundName);

  useEffect(() => {
    let active = true;
    const loadDonors = async () => {
      try {
        const list = await listPublicRecentDonors(20);
        if (active) setRecentDonors(list);
      } catch (err) {
        console.warn('Unable to load recent public donors', err);
      }
    };
    void loadDonors();
    const handleUpdated = () => {
      void loadDonors();
    };
    window.addEventListener(PUBLIC_GIVING_UPDATED_EVENT, handleUpdated);
    return () => {
      active = false;
      window.removeEventListener(PUBLIC_GIVING_UPDATED_EVENT, handleUpdated);
    };
  }, []);

  useEffect(() => {
    if (!donorsModalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDonorsModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [donorsModalOpen]);

  const publishedChannels = data.cms.giving.channels.filter(
    c => c.is_published !== false && (c.title.trim() || c.details.trim())
  );

  const bankChannels = publishedChannels.filter(c => {
    const hay = `${c.title} ${c.account_label} ${c.instructions}`.toLowerCase();
    return /\b(bank|transfer|wire|swift|iban|routing|account|direct deposit)\b/.test(hay);
  });

  const mobileChannels = publishedChannels.filter(c => {
    const hay = `${c.title} ${c.account_label} ${c.instructions}`.toLowerCase();
    return /\b(mobile|momo|airtel|orange|afrimoney|mpesa|ussd|wallet)\b/.test(hay);
  });

  const resolvedBankList = bankChannels.length > 0 ? bankChannels : publishedChannels;
  const resolvedMobileList = mobileChannels.length > 0 ? mobileChannels : publishedChannels;

  const activeBranches = data.branches.filter(b => !b.status || b.status === 'active');
  const heroBg =
    sanitizeCmsImageUrl(data.cms.homeHero.backgroundImageUrl) || locationsHeroCampusImg;
  const numericAmount = Number(customAmountInput);
  const displayAmountLabel =
    Number.isFinite(numericAmount) && numericAmount > 0
      ? formatGivingCurrency(numericAmount, 'USD')
      : '$0';

  const handlePresetClick = (value: number | 'other') => {
    setSelectedPreset(value);
    setErrorMessage(null);
    if (value !== 'other') {
      setCustomAmountInput(String(value));
    } else if (GIVING_PRESET_AMOUNTS.includes(numericAmount as 10 | 25 | 50 | 100)) {
      setCustomAmountInput('');
    }
  };

  const handleCustomAmountChange = (raw: string) => {
    const cleaned = raw.replace(/[^0-9.]/g, '');
    setCustomAmountInput(cleaned);
    const parsed = Number(cleaned);
    if (GIVING_PRESET_AMOUNTS.includes(parsed as 10 | 25 | 50 | 100) && cleaned === String(parsed)) {
      setSelectedPreset(parsed);
    } else {
      setSelectedPreset('other');
    }
  };

  const handleCopyText = async (key: string, value: string) => {
    if (!value.trim()) return;
    try {
      await navigator.clipboard.writeText(value.trim());
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey(prev => (prev === key ? null : prev));
      }, 2000);
    } catch {
      setCopiedKey(null);
    }
  };

  const handleDonationSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setErrorMessage(null);
    setEmailDispatch(null);
    setSubmitting(true);
    try {
      const submittedEmail = donorEmail.trim().toLowerCase();
      const saved = await submitPublicDonation({
        donorName,
        donorEmail: submittedEmail,
        donorPhone: donorPhone || null,
        amount: numericAmount,
        currencyCode: 'USD',
        fundName,
        paymentMethod,
        paymentReference: paymentReference || null,
        branchId: branchId || null,
        isPublicRecognition,
        note: note || null
      });
      setReceipt(saved);
      setLastSubmittedEmail(submittedEmail);
      setPaymentReference('');
      setNote('');

      setEmailDispatching(true);
      const emailResult = await triggerGivingReceiptEmail(
        saved.donation_id,
        saved.receipt_code,
        submittedEmail
      );
      setEmailDispatch(emailResult);
      setEmailDispatching(false);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to process your donation right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetryEmailReceipt = async () => {
    if (!receipt || emailDispatching) return;
    setEmailDispatching(true);
    const emailResult = await triggerGivingReceiptEmail(
      receipt.donation_id,
      receipt.receipt_code,
      lastSubmittedEmail || donorEmail
    );
    setEmailDispatch(emailResult);
    setEmailDispatching(false);
  };

  const handleDownloadReceipt = () => {
    if (!receipt) return;
    const text = buildPublicReceiptText(receipt);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${receipt.receipt_code.toLowerCase()}-receipt.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleResetReceipt = () => {
    setReceipt(null);
    setEmailDispatch(null);
    setEmailDispatching(false);
    setIsPublicRecognition(false);
    setErrorMessage(null);
  };

  const topRecentDonors = recentDonors.slice(0, 5);

  const methodInstructionList =
    paymentMethod === 'mobile_money'
      ? resolvedMobileList
      : paymentMethod === 'bank_transfer'
        ? resolvedBankList
        : [];

  return (
    <main className="fhbc-give-page">
      <section className="fhbc-give-hero">
        <img
          src={heroBg}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="fhbc-give-hero-bg"
        />
        <div className="fhbc-give-hero-scrim" aria-hidden="true" />
        <div className="fhbc-container fhbc-give-hero-inner">
          <div className="fhbc-breadcrumb">
            <Link to="/">Home</Link>
            <ChevronRight size={14} aria-hidden="true" />
            <span>Giving</span>
          </div>
          <h1>Give with a Cheerful Heart</h1>
          <blockquote className="fhbc-give-verse-quote">
            “Each one must give as he has decided in his heart, not reluctantly or under compulsion,
            for God loves a cheerful giver.”
          </blockquote>
          <cite className="fhbc-give-verse-cite">2 Corinthians 9:7</cite>
        </div>
        <svg
          className="fhbc-give-hero-curve"
          viewBox="0 0 1440 54"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d="M0,18 C420,54 1020,54 1440,12 L1440,54 L0,54 Z" fill="#f4f5f7" />
        </svg>
      </section>

      <section className="fhbc-container fhbc-give-shell">
        <div className="fhbc-give-main-grid">
          <aside className="fhbc-give-left-rail" aria-label="Giving navigation and mission">
            <div className="fhbc-give-options-card">
              <div className="fhbc-give-options-head">
                <Heart size={18} aria-hidden="true" />
                <h2>Giving Options</h2>
              </div>
              <nav className="fhbc-give-options-nav" aria-label="Giving methods">
                <button
                  type="button"
                  className={`fhbc-give-option-btn ${activeTab === 'online' ? 'is-active' : ''}`}
                  onClick={() => setActiveTab('online')}
                >
                  <CreditCard size={18} aria-hidden="true" />
                  <span>Online Giving</span>
                </button>
                <button
                  type="button"
                  className={`fhbc-give-option-btn ${activeTab === 'bank' ? 'is-active' : ''}`}
                  onClick={() => setActiveTab('bank')}
                >
                  <Landmark size={18} aria-hidden="true" />
                  <span>Bank Transfer</span>
                </button>
                <button
                  type="button"
                  className={`fhbc-give-option-btn ${activeTab === 'mobile' ? 'is-active' : ''}`}
                  onClick={() => setActiveTab('mobile')}
                >
                  <Smartphone size={18} aria-hidden="true" />
                  <span>Mobile Money</span>
                </button>
                <button
                  type="button"
                  className={`fhbc-give-option-btn ${activeTab === 'in_person' ? 'is-active' : ''}`}
                  onClick={() => setActiveTab('in_person')}
                >
                  <Users size={18} aria-hidden="true" />
                  <span>Give in Person</span>
                </button>
                <button
                  type="button"
                  className={`fhbc-give-option-btn ${activeTab === 'faqs' ? 'is-active' : ''}`}
                  onClick={() => setActiveTab('faqs')}
                >
                  <HelpCircle size={18} aria-hidden="true" />
                  <span>Giving FAQs</span>
                </button>
              </nav>
            </div>

            <div className="fhbc-give-mission-card">
              <div className="fhbc-give-mission-head">
                <span className="fhbc-give-mission-icon" aria-hidden="true">
                  <Target size={20} />
                </span>
                <h3>Our Mission</h3>
              </div>
              <p>
                To build a vibrant church, transform lives and advance the Kingdom of God across our
                branches and communities.
              </p>
              <Link to="/about" className="fhbc-give-mission-btn">
                <span>Learn More</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </aside>

          <div className="fhbc-give-center-card">
            {activeTab === 'online' && (
              <>
                <div className="fhbc-give-center-head">
                  <span className="fhbc-give-center-badge" aria-hidden="true">
                    <CreditCard size={24} />
                  </span>
                  <div>
                    <h2>Make a Donation</h2>
                    <p>
                      {data.cms.giving.introText ||
                        'Your generous giving helps us spread the Gospel, support our ministries, and bless our community.'}
                    </p>
                  </div>
                </div>

                {receipt ? (
                  <div className="fhbc-give-receipt" role="status">
                    <div className="fhbc-give-receipt-top">
                      <span className="fhbc-give-receipt-icon" aria-hidden="true">
                        <CheckCircle2 size={24} />
                      </span>
                      <div>
                        <h3>Thank you for your generous gift</h3>
                        <p>
                          Your giving record has been registered and a confirmation summary has been
                          prepared for {receipt.donor_name}.
                        </p>
                      </div>
                    </div>

                    <dl className="fhbc-give-receipt-grid">
                      <div>
                        <dt>Receipt Reference</dt>
                        <dd className="tabular-nums">{receipt.receipt_code}</dd>
                      </div>
                      <div>
                        <dt>Gift Amount</dt>
                        <dd className="tabular-nums">
                          {formatGivingCurrency(receipt.amount, receipt.currency_code)}
                        </dd>
                      </div>
                      <div>
                        <dt>Fund Designation</dt>
                        <dd>{receipt.fund_name}</dd>
                      </div>
                      <div>
                        <dt>Method</dt>
                        <dd>
                          {receipt.payment_method === 'mobile_money'
                            ? 'Mobile Money'
                            : receipt.payment_method === 'bank_transfer'
                              ? 'Bank Transfer'
                              : 'Card Giving Intent'}
                        </dd>
                      </div>
                      <div>
                        <dt>Campus</dt>
                        <dd>{receipt.branch_name || 'Central Church Fund'}</dd>
                      </div>
                      <div>
                        <dt>Status</dt>
                        <dd>{receipt.status === 'recorded' ? 'Confirmed' : 'Pending Verification'}</dd>
                      </div>
                    </dl>

                    <div
                      className={`fhbc-give-email-status ${
                        emailDispatching
                          ? 'is-sending'
                          : emailDispatch?.ok
                            ? 'is-sent'
                            : 'is-notice'
                      }`}
                    >
                      <Mail size={16} aria-hidden="true" />
                      <div className="fhbc-give-email-status-copy">
                        <strong>
                          {emailDispatching
                            ? 'Sending email receipt confirmation...'
                            : emailDispatch?.ok
                              ? `Email receipt sent${emailDispatch.maskedEmail ? ` to ${emailDispatch.maskedEmail}` : ''}`
                              : emailDispatch?.emailStatus === 'demo_mode' ||
                                  emailDispatch?.emailStatus === 'provider_unconfigured'
                                ? 'Instant receipt ready below'
                                : 'Automatic email delivery could not complete'}
                        </strong>
                        <p>
                          {emailDispatching
                            ? `Preparing your giving summary for ${receipt.donor_email_masked || 'your email address'}.`
                            : emailDispatch?.message ||
                              'Your gift reference is saved. Download a copy for your personal records.'}
                        </p>
                      </div>
                      {!emailDispatching && emailDispatch?.emailStatus === 'failed' && (
                        <button
                          type="button"
                          onClick={handleRetryEmailReceipt}
                          className="fhbc-give-copy-btn"
                        >
                          Retry Email
                        </button>
                      )}
                    </div>

                    <div className="fhbc-give-receipt-actions">
                      <button
                        type="button"
                        onClick={handleDownloadReceipt}
                        className="fhbc-give-secondary-link"
                      >
                        <Download size={15} aria-hidden="true" />
                        <span>Download Receipt</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleResetReceipt}
                        className="fhbc-give-submit-btn"
                      >
                        <Heart size={16} aria-hidden="true" />
                        <span>Make Another Gift</span>
                      </button>
                      <Link to="/auth" className="fhbc-give-secondary-link">
                        <span>View Member Portal</span>
                        <ArrowRight size={15} aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                ) : (
                  <form className="fhbc-give-form" onSubmit={handleDonationSubmit} noValidate>
                    {errorMessage && (
                      <div className="fhbc-contact-error" role="alert">
                        {errorMessage}
                      </div>
                    )}

                    <div className="fhbc-give-presets" role="group" aria-label="Preset gift amounts">
                      {GIVING_PRESET_AMOUNTS.map(amount => {
                        const isSelected = selectedPreset === amount;
                        return (
                          <button
                            key={amount}
                            type="button"
                            className={`fhbc-give-preset-btn ${isSelected ? 'is-selected' : ''}`}
                            onClick={() => handlePresetClick(amount)}
                          >
                            {isSelected && (
                              <span className="fhbc-give-preset-check" aria-hidden="true">
                                <Check size={11} strokeWidth={3} />
                              </span>
                            )}
                            <strong className="tabular-nums">${amount}</strong>
                            <span>USD</span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        className={`fhbc-give-preset-btn ${selectedPreset === 'other' ? 'is-selected' : ''}`}
                        onClick={() => handlePresetClick('other')}
                      >
                        {selectedPreset === 'other' && (
                          <span className="fhbc-give-preset-check" aria-hidden="true">
                            <Check size={11} strokeWidth={3} />
                          </span>
                        )}
                        <strong>Other</strong>
                        <span>USD</span>
                      </button>
                    </div>

                    <div className="fhbc-give-amount-fund-row">
                      <label className="fhbc-give-field">
                        <span>Custom Amount (USD)</span>
                        <div className="fhbc-give-currency-input">
                          <span aria-hidden="true">$</span>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={customAmountInput}
                            onChange={e => handleCustomAmountChange(e.target.value)}
                            placeholder="25.00"
                            className="tabular-nums"
                          />
                        </div>
                      </label>

                      <label className="fhbc-give-field">
                        <span>Fund Designation</span>
                        <select value={fundName} onChange={e => setFundName(e.target.value)}>
                          {activeFunds.map(fund => (
                            <option key={fund.id} value={fund.name}>
                              {fund.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="fhbc-give-methods-block">
                      <span className="fhbc-give-block-label">Payment Method</span>
                      <div className="fhbc-give-methods-grid">
                        <button
                          type="button"
                          className={`fhbc-give-method-card ${paymentMethod === 'card' ? 'is-selected' : ''}`}
                          onClick={() => setPaymentMethod('card')}
                        >
                          <span className="fhbc-give-method-radio" aria-hidden="true">
                            {paymentMethod === 'card' && <Check size={10} strokeWidth={3} />}
                          </span>
                          <CreditCard size={20} aria-hidden="true" />
                          <strong>Card</strong>
                          <small>(Visa, MasterCard)</small>
                        </button>

                        <button
                          type="button"
                          className={`fhbc-give-method-card ${paymentMethod === 'mobile_money' ? 'is-selected' : ''}`}
                          onClick={() => setPaymentMethod('mobile_money')}
                        >
                          <span className="fhbc-give-method-radio" aria-hidden="true">
                            {paymentMethod === 'mobile_money' && <Check size={10} strokeWidth={3} />}
                          </span>
                          <Smartphone size={20} aria-hidden="true" />
                          <strong>Mobile Money</strong>
                          <small>(Airtel, Orange)</small>
                        </button>

                        <button
                          type="button"
                          className={`fhbc-give-method-card ${paymentMethod === 'bank_transfer' ? 'is-selected' : ''}`}
                          onClick={() => setPaymentMethod('bank_transfer')}
                        >
                          <span className="fhbc-give-method-radio" aria-hidden="true">
                            {paymentMethod === 'bank_transfer' && <Check size={10} strokeWidth={3} />}
                          </span>
                          <Landmark size={20} aria-hidden="true" />
                          <strong>Bank Transfer</strong>
                          <small>(Direct Deposit)</small>
                        </button>

                        <button
                          type="button"
                          disabled
                          className="fhbc-give-method-card is-disabled"
                          title="PayPal integration coming soon"
                        >
                          <span className="fhbc-give-method-radio" aria-hidden="true" />
                          <Globe size={20} aria-hidden="true" />
                          <strong>PayPal</strong>
                          <small>(Coming Soon)</small>
                        </button>
                      </div>
                    </div>

                    {paymentMethod === 'card' ? (
                      <div className="fhbc-give-method-info">
                        <ShieldCheck size={17} aria-hidden="true" />
                        <p>
                          Online card commitments issue an instant church giving receipt without
                          collecting or storing raw card details on this page. Registered members can
                          also complete online gifts inside the{' '}
                          <Link to="/auth">SCMS Member Portal</Link>.
                        </p>
                      </div>
                    ) : (
                      <div className="fhbc-give-method-details-box">
                        <div className="fhbc-give-method-details-head">
                          <strong>
                            {paymentMethod === 'mobile_money'
                              ? 'Verified Mobile Money Channels'
                              : 'Verified Church Bank Accounts'}
                          </strong>
                          <span>Send your transfer, then submit below for a receipt</span>
                        </div>
                        {methodInstructionList.length > 0 ? (
                          <div className="fhbc-give-mini-channels">
                            {methodInstructionList.map(ch => (
                              <div className="fhbc-give-mini-channel" key={ch.id}>
                                <div>
                                  <strong>{ch.title}</strong>
                                  {ch.account_label && <span>{ch.account_label}</span>}
                                  {ch.details && <code className="tabular-nums">{ch.details}</code>}
                                </div>
                                {ch.details && (
                                  <button
                                    type="button"
                                    className="fhbc-give-copy-btn"
                                    onClick={() => void handleCopyText(ch.id, ch.details)}
                                  >
                                    {copiedKey === ch.id ? (
                                      <>
                                        <Check size={13} aria-hidden="true" />
                                        <span>Copied</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy size={13} aria-hidden="true" />
                                        <span>Copy</span>
                                      </>
                                    )}
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="fhbc-give-empty-note">
                            Official {paymentMethod === 'mobile_money' ? 'Mobile Money' : 'Bank'} details
                            can be obtained from the Church Finance Office at{' '}
                            <Link to="/contact">Contact Us</Link>.
                          </p>
                        )}
                        <label className="fhbc-give-field">
                          <span>
                            {paymentMethod === 'mobile_money'
                              ? 'Transaction / MoMo Reference (Optional)'
                              : 'Bank Transfer / Deposit Reference (Optional)'}
                          </span>
                          <input
                            type="text"
                            maxLength={100}
                            value={paymentReference}
                            onChange={e => setPaymentReference(e.target.value)}
                            placeholder="e.g. TXN-948201"
                          />
                        </label>
                      </div>
                    )}

                    <div className="fhbc-give-donor-grid">
                      <label className="fhbc-give-field">
                        <span>Full Name *</span>
                        <input
                          type="text"
                          required
                          maxLength={120}
                          autoComplete="name"
                          value={donorName}
                          onChange={e => setDonorName(e.target.value)}
                          placeholder="e.g. John Doe"
                        />
                      </label>
                      <label className="fhbc-give-field">
                        <span>Email Address *</span>
                        <input
                          type="email"
                          required
                          maxLength={160}
                          autoComplete="email"
                          value={donorEmail}
                          onChange={e => setDonorEmail(e.target.value)}
                          placeholder="you@example.com"
                        />
                      </label>
                      <label className="fhbc-give-field">
                        <span>Phone Number (Optional)</span>
                        <input
                          type="tel"
                          maxLength={40}
                          autoComplete="tel"
                          value={donorPhone}
                          onChange={e => setDonorPhone(e.target.value)}
                          placeholder="+232 76 000 000"
                        />
                      </label>
                      <label className="fhbc-give-field">
                        <span>Campus / Branch</span>
                        <select value={branchId} onChange={e => setBranchId(e.target.value)}>
                          <option value="">Central Church Fund</option>
                          {activeBranches.map(branch => (
                            <option key={branch.id} value={branch.id}>
                              {branch.name}
                              {branch.city ? ` — ${branch.city}` : ''}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <label className="fhbc-give-field">
                      <span>Prayer Note or Dedication (Optional)</span>
                      <input
                        type="text"
                        maxLength={500}
                        value={note}
                        onChange={e => setNote(e.target.value)}
                        placeholder="Optional message for our stewardship team"
                      />
                    </label>

                    <label className="fhbc-give-checkbox">
                      <input
                        type="checkbox"
                        checked={isPublicRecognition}
                        onChange={e => setIsPublicRecognition(e.target.checked)}
                      />
                      <span>
                        Opt in to display my name and gift in the Recent Donors fellowship strip (kept private by default)
                      </span>
                    </label>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="fhbc-give-submit-btn"
                    >
                      <Heart size={16} aria-hidden="true" />
                      <span>
                        {submitting
                          ? 'Processing Gift...'
                          : `Donate Now (${displayAmountLabel})`}
                      </span>
                      <ArrowRight size={16} aria-hidden="true" />
                    </button>

                    <p className="fhbc-give-security-line">
                      <Lock size={13} aria-hidden="true" />
                      <span>Your information is secure and protected</span>
                    </p>
                  </form>
                )}
              </>
            )}

            {activeTab === 'bank' && (
              <div className="fhbc-give-panel-tab">
                <div className="fhbc-give-center-head">
                  <span className="fhbc-give-center-badge" aria-hidden="true">
                    <Landmark size={24} />
                  </span>
                  <div>
                    <h2>Direct Bank Transfer</h2>
                    <p>
                      Transfer your tithe, offering, or missions support directly into a verified
                      Faith Healing Bible Church account.
                    </p>
                  </div>
                </div>

                {resolvedBankList.length > 0 ? (
                  <div className="fhbc-give-channel-list">
                    {resolvedBankList.map(channel => (
                      <article className="fhbc-give-channel-card" key={channel.id}>
                        <div className="fhbc-give-channel-head">
                          <div>
                            <h3>{channel.title}</h3>
                            {channel.account_label && <strong>{channel.account_label}</strong>}
                          </div>
                          {channel.details && (
                            <button
                              type="button"
                              className="fhbc-give-copy-btn"
                              onClick={() => void handleCopyText(channel.id, channel.details)}
                            >
                              {copiedKey === channel.id ? (
                                <>
                                  <Check size={14} aria-hidden="true" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy size={14} aria-hidden="true" />
                                  <span>Copy Details</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                        {channel.details && (
                          <code className="fhbc-give-channel-code tabular-nums">{channel.details}</code>
                        )}
                        {channel.instructions && <p>{channel.instructions}</p>}
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="fhbc-give-empty-box">
                    <ShieldCheck size={22} aria-hidden="true" />
                    <div>
                      <strong>Bank account details are published by church leadership</strong>
                      <p>
                        No direct bank channel is currently published here. You can still submit a
                        Bank Transfer commitment in the Online Giving tab or contact the Church
                        Finance Office.
                      </p>
                    </div>
                  </div>
                )}

                <div className="fhbc-give-panel-actions">
                  <button
                    type="button"
                    className="fhbc-give-submit-btn"
                    onClick={() => {
                      setPaymentMethod('bank_transfer');
                      setActiveTab('online');
                    }}
                  >
                    <span>Record a Bank Transfer Receipt</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'mobile' && (
              <div className="fhbc-give-panel-tab">
                <div className="fhbc-give-center-head">
                  <span className="fhbc-give-center-badge" aria-hidden="true">
                    <Smartphone size={24} />
                  </span>
                  <div>
                    <h2>Mobile Money Giving</h2>
                    <p>
                      Give swiftly from your mobile wallet using our verified Orange Money, Airtel
                      Money, or mobile merchant channels.
                    </p>
                  </div>
                </div>

                {resolvedMobileList.length > 0 ? (
                  <div className="fhbc-give-channel-list">
                    {resolvedMobileList.map(channel => (
                      <article className="fhbc-give-channel-card" key={channel.id}>
                        <div className="fhbc-give-channel-head">
                          <div>
                            <h3>{channel.title}</h3>
                            {channel.account_label && <strong>{channel.account_label}</strong>}
                          </div>
                          {channel.details && (
                            <button
                              type="button"
                              className="fhbc-give-copy-btn"
                              onClick={() => void handleCopyText(channel.id, channel.details)}
                            >
                              {copiedKey === channel.id ? (
                                <>
                                  <Check size={14} aria-hidden="true" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy size={14} aria-hidden="true" />
                                  <span>Copy Code</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                        {channel.details && (
                          <code className="fhbc-give-channel-code tabular-nums">{channel.details}</code>
                        )}
                        {channel.instructions && <p>{channel.instructions}</p>}
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="fhbc-give-empty-box">
                    <Smartphone size={22} aria-hidden="true" />
                    <div>
                      <strong>Mobile Money details are verified before publishing</strong>
                      <p>
                        Record a Mobile Money gift in the Online Giving tab or contact the Church
                        Office for approved merchant numbers.
                      </p>
                    </div>
                  </div>
                )}

                <div className="fhbc-give-panel-actions">
                  <button
                    type="button"
                    className="fhbc-give-submit-btn"
                    onClick={() => {
                      setPaymentMethod('mobile_money');
                      setActiveTab('online');
                    }}
                  >
                    <span>Confirm a Mobile Money Gift</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'in_person' && (
              <div className="fhbc-give-panel-tab">
                <div className="fhbc-give-center-head">
                  <span className="fhbc-give-center-badge" aria-hidden="true">
                    <Users size={24} />
                  </span>
                  <div>
                    <h2>Give in Person</h2>
                    <p>
                      Bring your tithes and offerings during any weekly Sunday or midweek worship
                      gathering at a Faith Healing Bible Church campus near you.
                    </p>
                  </div>
                </div>

                {activeBranches.length > 0 ? (
                  <div className="fhbc-give-campus-list">
                    {activeBranches.slice(0, 6).map(branch => {
                      const branchSchedules = data.serviceSchedules.filter(
                        s => s.branch_id === branch.id
                      );
                      return (
                        <article className="fhbc-give-campus-card" key={branch.id}>
                          <div className="fhbc-give-campus-info">
                            <h3>{branch.name}</h3>
                            {(branch.address || branch.city) && (
                              <p>
                                <MapPin size={14} aria-hidden="true" />
                                <span>
                                  {[branch.address, branch.city].filter(Boolean).join(', ')}
                                </span>
                              </p>
                            )}
                            {branchSchedules.length > 0 && (
                              <p>
                                <Clock3 size={14} aria-hidden="true" />
                                <span>
                                  {branchSchedules
                                    .slice(0, 2)
                                    .map(s => `${s.day_of_week} ${s.start_time}`)
                                    .join(' · ')}
                                </span>
                              </p>
                            )}
                          </div>
                          <Link
                            to={`/locations/${encodeURIComponent(branch.id)}`}
                            className="fhbc-text-link"
                          >
                            <span>View Campus</span>
                            <ArrowRight size={14} aria-hidden="true" />
                          </Link>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <div className="fhbc-give-empty-box">
                    <Church size={22} aria-hidden="true" />
                    <div>
                      <strong>Join us at Sunday Worship</strong>
                      <p>
                        Offering boxes and ushers are available at all worship services across every
                        district congregation.
                      </p>
                    </div>
                  </div>
                )}

                <div className="fhbc-give-panel-actions">
                  <Link to="/locations" className="fhbc-give-secondary-link">
                    <span>Browse All Campuses &amp; Service Times</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </div>
              </div>
            )}

            {activeTab === 'faqs' && (
              <div className="fhbc-give-panel-tab">
                <div className="fhbc-give-center-head">
                  <span className="fhbc-give-center-badge" aria-hidden="true">
                    <HelpCircle size={24} />
                  </span>
                  <div>
                    <h2>Giving Frequently Asked Questions</h2>
                    <p>
                      Clear answers about stewardship, online receipts, and verified church giving
                      accounts.
                    </p>
                  </div>
                </div>

                <div className="fhbc-give-faq-list">
                  {GIVING_FAQS.map(item => {
                    const isOpen = openFaqId === item.id;
                    return (
                      <div className={`fhbc-give-faq-item ${isOpen ? 'is-open' : ''}`} key={item.id}>
                        <button
                          type="button"
                          className="fhbc-give-faq-trigger"
                          aria-expanded={isOpen}
                          onClick={() => setOpenFaqId(isOpen ? '' : item.id)}
                        >
                          <span>{item.question}</span>
                          <ChevronDown size={17} aria-hidden="true" />
                        </button>
                        {isOpen && <p className="fhbc-give-faq-answer">{item.answer}</p>}
                      </div>
                    );
                  })}
                </div>

                <div className="fhbc-give-panel-actions">
                  <Link to="/portal/giving" className="fhbc-give-secondary-link">
                    <span>Member Giving History in SCMS Portal</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </div>
              </div>
            )}
          </div>

          <aside className="fhbc-give-right-rail" aria-label="Sanctuary and giving impact">
            <figure className="fhbc-give-photo-card">
              <img
                src={locationsHeroCampusImg}
                alt="Faith Healing Bible Church sanctuary campus"
                referrerPolicy="no-referrer"
              />
            </figure>

            <div className="fhbc-give-impact-card">
              <div className="fhbc-give-impact-head">
                <TrendingUp size={20} aria-hidden="true" />
                <h2>Giving Impact</h2>
              </div>
              <ul className="fhbc-give-impact-list">
                <li>
                  <CheckCircle2 size={17} aria-hidden="true" />
                  <span>Supports our worship services</span>
                </li>
                <li>
                  <CheckCircle2 size={17} aria-hidden="true" />
                  <span>Funds our outreach programs</span>
                </li>
                <li>
                  <CheckCircle2 size={17} aria-hidden="true" />
                  <span>Helps the needy in our community</span>
                </li>
                <li>
                  <CheckCircle2 size={17} aria-hidden="true" />
                  <span>Builds God&apos;s kingdom together</span>
                </li>
              </ul>
              {data.cms.giving.verifiedNotice && (
                <div className="fhbc-give-verified-note">
                  <ShieldCheck size={15} aria-hidden="true" />
                  <span>{data.cms.giving.verifiedNotice}</span>
                </div>
              )}
            </div>
          </aside>
        </div>

        <div className="fhbc-give-bottom-grid">
          <section className="fhbc-give-donors-card" aria-label="Recent donors">
            <div className="fhbc-give-donors-head">
              <div>
                <Users size={18} aria-hidden="true" />
                <h2>Recent Donors</h2>
              </div>
              <button
                type="button"
                className="fhbc-give-view-all-btn"
                onClick={() => setDonorsModalOpen(true)}
              >
                <span>View All</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
            <div className="fhbc-give-donors-strip">
              {topRecentDonors.map(donor => (
                <div className="fhbc-give-donor-item" key={donor.id}>
                  <span className="fhbc-give-donor-avatar" aria-hidden="true">
                    {donor.initials}
                  </span>
                  <strong title={donor.display_name}>{donor.display_name}</strong>
                  <span className="tabular-nums">
                    {formatGivingCurrency(donor.amount, donor.currency_code)}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="fhbc-give-scripture-card" aria-label="Giving scripture">
            <div className="fhbc-give-scripture-copy">
              <span className="fhbc-give-quote-mark" aria-hidden="true">
                “
              </span>
              <p>God loves a cheerful giver.”</p>
              <span>2 Corinthians 9:7</span>
            </div>
            <svg
              className="fhbc-give-bible-art"
              viewBox="0 0 210 130"
              fill="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="fhbcBiblePageLeft" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#fffdf9" />
                  <stop offset="100%" stopColor="#efe5d3" />
                </linearGradient>
                <linearGradient id="fhbcBiblePageRight" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#fffaf0" />
                  <stop offset="100%" stopColor="#e8dac1" />
                </linearGradient>
              </defs>
              <path
                d="M12 106 L104 94 L198 106 L192 120 L104 110 L16 120 Z"
                fill="#c49a55"
                opacity="0.35"
              />
              <path
                d="M24 34 Q68 20 104 42 L104 106 Q66 86 14 102 Z"
                fill="url(#fhbcBiblePageLeft)"
                stroke="#d6c5a7"
                strokeWidth="1.5"
              />
              <path
                d="M104 42 Q140 20 184 34 L196 102 Q144 86 104 106 Z"
                fill="url(#fhbcBiblePageRight)"
                stroke="#d6c5a7"
                strokeWidth="1.5"
              />
              <path
                d="M36 52 Q68 43 96 56 M33 65 Q68 56 96 68 M30 78 Q68 69 96 80"
                stroke="#b7a382"
                strokeWidth="1.3"
                strokeLinecap="round"
                opacity="0.65"
              />
              <path
                d="M112 56 Q142 43 174 52 M112 68 Q142 56 177 65 M112 80 Q142 69 180 78"
                stroke="#b7a382"
                strokeWidth="1.3"
                strokeLinecap="round"
                opacity="0.65"
              />
              <path
                d="M104 42 L104 122 L99 116 L94 122 L94 98"
                fill="#b52d35"
                opacity="0.88"
              />
            </svg>
          </section>

          <section className="fhbc-give-help-card" aria-label="Giving support">
            <div className="fhbc-give-help-head">
              <span className="fhbc-give-help-icon" aria-hidden="true">
                <Headphones size={22} />
              </span>
              <div>
                <h2>Need Help?</h2>
                <p>Our support team is here to help.</p>
              </div>
            </div>
            <Link to="/contact" className="fhbc-give-help-btn">
              <span>Contact Us</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </section>
        </div>
      </section>

      {donorsModalOpen && (
        <div
          className="fhbc-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="fhbc-donors-modal-title"
          onClick={event => {
            if (event.target === event.currentTarget) setDonorsModalOpen(false);
          }}
        >
          <div className="fhbc-give-donors-modal">
            <div className="fhbc-give-donors-modal-head">
              <div>
                <span className="fhbc-eyebrow">STEWARDSHIP FELLOWSHIP</span>
                <h3 id="fhbc-donors-modal-title">Recent Supporters</h3>
              </div>
              <button
                type="button"
                className="fhbc-modal-close"
                aria-label="Close recent donors dialog"
                onClick={() => setDonorsModalOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="fhbc-give-donors-modal-list">
              {recentDonors.length > 0 ? (
                recentDonors.map(donor => (
                  <div className="fhbc-give-donors-modal-row" key={donor.id}>
                    <div className="fhbc-give-donors-modal-person">
                      <span className="fhbc-give-donor-avatar" aria-hidden="true">
                        {donor.initials}
                      </span>
                      <div>
                        <strong>{donor.display_name}</strong>
                        <span>{donor.fund_name}</span>
                      </div>
                    </div>
                    <strong className="fhbc-give-donors-modal-amt tabular-nums">
                      {formatGivingCurrency(donor.amount, donor.currency_code)}
                    </strong>
                  </div>
                ))
              ) : (
                <p className="fhbc-give-empty-note">No public gifts recorded yet.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

const NEWS_FILTER_TABS = [
  { id: 'all', label: 'All News', icon: 'all' as const },
  { id: 'Announcement', label: 'Announcements', icon: 'announcement' as const },
  { id: 'Event', label: 'Events', icon: 'event' as const },
  { id: 'Ministry Update', label: 'Ministry Updates', icon: 'ministry' as const },
  { id: 'General', label: 'General', icon: 'general' as const },
  { id: 'Community', label: 'Community', icon: 'community' as const }
] as const;

type NewsCategoryFilter = (typeof NEWS_FILTER_TABS)[number]['id'];
type NewsSortOption = 'latest' | 'oldest' | 'most_viewed';

const STARTER_NEWS_ITEMS: PublicWebsiteNewsItem[] = [
  {
    id: 'starter-news-1',
    title: 'Sunday Service — 8:00 AM and 10:30 AM',
    category: 'Announcement',
    published_date: '2026-11-23',
    summary:
      'Join us this Sunday for a powerful time of worship, the Word, and fellowship. All are welcome!',
    body:
      'We gather every Sunday morning at 8:00 AM and 10:30 AM across our sanctuaries and online livestream for Spirit-led worship, Christ-centered preaching, and warm fellowship. Children’s church check-in opens 20 minutes before each service, and prayer ministers are available at the close of every gathering.',
    image_url: aboutChurchImg,
    views_count: 1240,
    is_published: true
  },
  {
    id: 'starter-news-2',
    title: 'Church Fellowship Lunch',
    category: 'Event',
    published_date: '2026-11-20',
    summary:
      'All members and visitors are invited to our fellowship lunch after the second service in the church hall.',
    body:
      'Immediately following the 10:30 AM worship service, our hospitality and women’s fellowship teams will host a shared family lunch in the main fellowship hall. Visitors and first-time guests dine free, and table hosts will be present to introduce ministry groups and campus leaders.',
    image_url: socialGroupGeneralImg,
    views_count: 856,
    is_published: true
  },
  {
    id: 'starter-news-3',
    title: 'Youth Conference 2026',
    category: 'Ministry Update',
    published_date: '2026-11-18',
    summary:
      'Our annual youth conference is scheduled for Dec 5–7, 2026. Register early with your campus youth pastor!',
    body:
      'Theme: Dream, Grow, Serve. Students, young adults, and youth leaders from every district branch will convene for three evenings of worship, practical discipleship workshops, and career mentorship panels. Please reserve your seat through the Events page so campus hosts can prepare welcome packets.',
    image_url: socialGroupYouthImg,
    views_count: 742,
    is_published: true
  },
  {
    id: 'starter-news-4',
    title: 'Church Office Hours',
    category: 'General',
    published_date: '2026-11-15',
    summary:
      'The church administrative office will be open Monday to Friday, 8:00 AM – 5:00 PM for pastoral visits and records.',
    body:
      'Whether you need pastoral counseling appointments, child dedication scheduling, membership certificates, or campus facility inquiries, our administrative staff welcomes visitors Monday through Friday between 8:00 AM and 5:00 PM. You may also submit messages anytime via the Contact Us page.',
    image_url: locationsHeroCampusImg,
    views_count: 693,
    is_published: true
  },
  {
    id: 'starter-news-5',
    title: 'Community Outreach & Care Drive',
    category: 'Community',
    published_date: '2026-11-10',
    summary:
      'Our Missions & Benevolence teams are preparing winter food and medical care packs for neighboring families.',
    body:
      'In partnership with district outreach volunteers, Faith Healing Bible Church is assembling essential household pantry boxes and mobile wellness kits for families across our host neighborhoods. Donations of non-perishable staples and designated Missions gifts are welcomed throughout the month.',
    image_url: socialGroupWomenImg,
    views_count: 518,
    is_published: true
  },
  {
    id: 'starter-news-6',
    title: 'Midweek Intercessory Prayer & Bible Study',
    category: 'Ministry Update',
    published_date: '2026-11-06',
    summary:
      'Gather every Wednesday evening at 6:30 PM in person and online for verse-by-verse Scripture study and prayer.',
    body:
      'Midweek service brings the congregation together for concentrated Scripture teaching, small-group encouragement, and intercession for families, local communities, and church missions. Livestream viewers can share prayer requests directly inside the Sermons & Media centre.',
    image_url: socialGroupMenImg,
    views_count: 429,
    is_published: true
  }
];

function normalizeNewsCategoryKey(rawCategory: string): NewsCategoryFilter {
  const lower = String(rawCategory || '').trim().toLowerCase();
  if (!lower) return 'Announcement';
  if (lower.includes('event')) return 'Event';
  if (lower.includes('ministry') || lower.includes('youth') || lower.includes('choir') || lower.includes('update')) {
    return 'Ministry Update';
  }
  if (lower.includes('community') || lower.includes('outreach') || lower.includes('mission')) {
    return 'Community';
  }
  if (lower.includes('general') || lower.includes('office') || lower.includes('notice')) {
    return 'General';
  }
  return 'Announcement';
}

function resolveNewsCategoryLabel(item: PublicWebsiteNewsItem): string {
  const raw = String(item.category || '').trim();
  if (raw) return raw;
  return normalizeNewsCategoryKey(raw);
}

function resolveNewsCoverImage(item: PublicWebsiteNewsItem, index: number): string {
  const safeCustom = sanitizeCmsImageUrl(item.image_url);
  if (safeCustom) return safeCustom;
  const cat = normalizeNewsCategoryKey(item.category);
  const titleLower = item.title.toLowerCase();
  if (titleLower.includes('youth') || cat === 'Ministry Update') return socialGroupYouthImg;
  if (cat === 'Event') return socialGroupGeneralImg;
  if (cat === 'Community') return socialGroupWomenImg;
  if (cat === 'General') return locationsHeroCampusImg;
  const fallbackPool = [aboutChurchImg, socialGroupGeneralImg, locationsHeroCampusImg, socialGroupMenImg];
  return fallbackPool[index % fallbackPool.length];
}

function formatNewsDateDisplay(rawDate: string): string {
  if (!rawDate) return 'Recent Update';
  const parsed = new Date(`${rawDate.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return rawDate;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC'
  });
}

function NewsFilterIcon({ icon }: { icon: (typeof NEWS_FILTER_TABS)[number]['icon'] }) {
  if (icon === 'announcement') return <Bell size={15} aria-hidden="true" />;
  if (icon === 'event') return <CalendarDays size={15} aria-hidden="true" />;
  if (icon === 'ministry') return <Users size={15} aria-hidden="true" />;
  if (icon === 'general') return <FileText size={15} aria-hidden="true" />;
  if (icon === 'community') return <HeartHandshake size={15} aria-hidden="true" />;
  return <Layers size={15} aria-hidden="true" />;
}

function NewsPage({ data }: { data: PublicChurchData }) {
  const location = useLocation();
  const [selectedCategory, setSelectedCategory] = useState<NewsCategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<NewsSortOption>('latest');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedArticleId, setSelectedArticleId] = useState<string | null>(null);
  const [viewCounts, setViewCounts] = useState<Record<string, number>>({});

  const [subscribeEmail, setSubscribeEmail] = useState('');
  const [subscribeConsent, setSubscribeConsent] = useState(false);
  const [subscribing, setSubscribing] = useState(false);
  const [subscribeError, setSubscribeError] = useState<string | null>(null);
  const [subscribeSuccess, setSubscribeSuccess] = useState<string | null>(null);

  const [unsubscribeOpen, setUnsubscribeOpen] = useState(false);
  const [unsubscribeEmail, setUnsubscribeEmail] = useState('');
  const [unsubscribing, setUnsubscribing] = useState(false);
  const [unsubscribeError, setUnsubscribeError] = useState<string | null>(null);
  const [unsubscribeSuccess, setUnsubscribeSuccess] = useState<string | null>(null);
  const processedUnsubTokenRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    void getPublicNewsViewCounts().then(counts => {
      if (active) setViewCounts(counts);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const token = (params.get('unsubscribe') || '').trim();
    if (!token || processedUnsubTokenRef.current === token) return;
    processedUnsubTokenRef.current = token;
    setUnsubscribeOpen(true);
    setUnsubscribing(true);
    setUnsubscribeError(null);
    setUnsubscribeSuccess(null);
    void unsubscribeFromChurchNews({ unsubscribeToken: token })
      .then(res => {
        setUnsubscribeSuccess(res.message || 'You have been unsubscribed from church news updates.');
      })
      .catch((err: any) => {
        setUnsubscribeError(err?.message || 'This unsubscribe link is invalid or has already been used.');
      })
      .finally(() => {
        setUnsubscribing(false);
      });
  }, [location.search]);

  const publishedCmsNews = data.cms.newsItems.filter(
    item => item.is_published !== false && item.title.trim().length > 0
  );
  const isUsingStarterNews = publishedCmsNews.length === 0;
  const sourceNews = isUsingStarterNews ? STARTER_NEWS_ITEMS : publishedCmsNews;

  const getArticleViews = (item: PublicWebsiteNewsItem): number => {
    const dbViews = viewCounts[item.id];
    const baseViews = typeof item.views_count === 'number' ? item.views_count : 120;
    return typeof dbViews === 'number' && dbViews > baseViews ? dbViews : Math.max(baseViews, dbViews || 0);
  };

  const filteredNews = sourceNews
    .filter(item => {
      if (selectedCategory !== 'all' && normalizeNewsCategoryKey(item.category) !== selectedCategory) {
        return false;
      }
      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.body.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    })
    .slice()
    .sort((a, b) => {
      if (sortBy === 'most_viewed') {
        return getArticleViews(b) - getArticleViews(a);
      }
      const dateA = a.published_date || '1970-01-01';
      const dateB = b.published_date || '1970-01-01';
      return sortBy === 'oldest' ? dateA.localeCompare(dateB) : dateB.localeCompare(dateA);
    });

  const itemsPerPage = 4;
  const totalPages = Math.max(1, Math.ceil(filteredNews.length / itemsPerPage));
  const safePage = Math.min(currentPage, totalPages);
  const pagedNews = filteredNews.slice((safePage - 1) * itemsPerPage, safePage * itemsPerPage);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedCategory, searchQuery, sortBy]);

  useEffect(() => {
    if (!selectedArticleId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedArticleId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedArticleId]);

  const selectedArticle =
    sourceNews.find(item => item.id === selectedArticleId) || null;

  const handleOpenArticle = async (item: PublicWebsiteNewsItem) => {
    setSelectedArticleId(item.id);
    const currentViews = getArticleViews(item);
    setViewCounts(prev => ({ ...prev, [item.id]: currentViews + 1 }));
    const persisted = await incrementPublicNewsView(item.id);
    if (persisted > currentViews) {
      setViewCounts(prev => ({ ...prev, [item.id]: persisted }));
    }
  };

  const handleSubscribe = async (event: React.FormEvent) => {
    event.preventDefault();
    if (subscribing) return;
    setSubscribeError(null);
    setSubscribeSuccess(null);
    if (!subscribeConsent) {
      setSubscribeError('Please confirm consent to receive church news and updates by email.');
      return;
    }
    setSubscribing(true);
    try {
      const res = await subscribeToChurchNews(subscribeEmail, {
        consentConfirmed: true
      });
      setSubscribeSuccess(
        res.already_subscribed
          ? `${res.masked_email} is already subscribed to church updates.`
          : `Subscribed! Church updates will be sent to ${res.masked_email}.`
      );
      setSubscribeEmail('');
      setSubscribeConsent(false);
    } catch (err: any) {
      setSubscribeError(err?.message || 'Please enter a valid email address.');
    } finally {
      setSubscribing(false);
    }
  };

  const handleUnsubscribe = async (event: React.FormEvent) => {
    event.preventDefault();
    if (unsubscribing) return;
    setUnsubscribeError(null);
    setUnsubscribeSuccess(null);
    setUnsubscribing(true);
    try {
      const res = await unsubscribeFromChurchNews({ email: unsubscribeEmail });
      setUnsubscribeSuccess(
        res.message || 'If that email address was subscribed, email updates have been stopped.'
      );
      setUnsubscribeEmail('');
    } catch (err: any) {
      setUnsubscribeError(err?.message || 'Please enter a valid email address.');
    } finally {
      setUnsubscribing(false);
    }
  };

  const nowMs = Date.now();
  const upcomingEvents = data.events
    .filter(evt => evt.status !== 'cancelled')
    .filter(evt => {
      const startMs = new Date(evt.start_time).getTime();
      return !Number.isNaN(startMs) && startMs >= nowMs - 3600 * 1000;
    })
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())
    .slice(0, 3);

  const heroBg =
    sanitizeCmsImageUrl(data.cms.homeHero.backgroundImageUrl) || locationsHeroCampusImg;
  const pageSubtitle =
    data.cms.pageSubtitles?.['/news'] ||
    'Stay informed, get involved, and be part of our church family.';

  return (
    <main className="fhbc-news-page">
      <section className="fhbc-news-hero">
        <img
          src={heroBg}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="fhbc-news-hero-bg"
        />
        <div className="fhbc-news-hero-scrim" aria-hidden="true" />
        <div className="fhbc-container fhbc-news-hero-inner">
          <div className="fhbc-breadcrumb">
            <Link to="/">Home</Link>
            <ChevronRight size={14} aria-hidden="true" />
            <span>News</span>
          </div>
          <h1>Church News &amp; Announcements</h1>
          <p className="fhbc-news-hero-subtitle">{pageSubtitle}</p>
          <span className="fhbc-news-hero-accent" aria-hidden="true" />
        </div>
      </section>

      <section className="fhbc-container fhbc-news-shell">
        <div className="fhbc-news-toolbar">
          <div className="fhbc-news-tabs" role="tablist" aria-label="News categories">
            {NEWS_FILTER_TABS.map(tab => {
              const isActive = selectedCategory === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`fhbc-news-tab-btn ${isActive ? 'is-active' : ''}`}
                  onClick={() => setSelectedCategory(tab.id)}
                >
                  <NewsFilterIcon icon={tab.icon} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="fhbc-news-controls">
            <label className="fhbc-news-search-box">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search news..."
                aria-label="Search church news and announcements"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="fhbc-news-search-clear"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery('')}
                >
                  <X size={14} />
                </button>
              )}
            </label>

            <label className="fhbc-news-sort-box">
              <span>Sort by:</span>
              <select
                value={sortBy}
                onChange={e => setSortBy(e.target.value as NewsSortOption)}
                aria-label="Sort announcements"
              >
                <option value="latest">Latest First</option>
                <option value="oldest">Oldest First</option>
                <option value="most_viewed">Most Viewed</option>
              </select>
            </label>
          </div>
        </div>

        <div className="fhbc-news-layout">
          <div className="fhbc-news-feed-column">
            {pagedNews.length > 0 ? (
              <div className="fhbc-news-list">
                {pagedNews.map((item, idx) => {
                  const thumbSrc = resolveNewsCoverImage(item, idx);
                  const categoryLabel = resolveNewsCategoryLabel(item);
                  const dateLabel = formatNewsDateDisplay(item.published_date);
                  const viewsLabel = formatNewsViewCount(getArticleViews(item));

                  return (
                    <article className="fhbc-news-card" key={item.id}>
                      <button
                        type="button"
                        className="fhbc-news-card-media"
                        onClick={() => void handleOpenArticle(item)}
                        aria-label={`Read ${item.title}`}
                      >
                        <img
                          src={thumbSrc}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          onError={e => {
                            const target = e.currentTarget;
                            if (target.src !== locationsHeroCampusImg) {
                              target.src = locationsHeroCampusImg;
                            }
                          }}
                        />
                      </button>

                      <div className="fhbc-news-card-body">
                        <div className="fhbc-news-card-meta">
                          <div className="fhbc-news-meta-left">
                            <span className="fhbc-news-category-text">{categoryLabel}</span>
                            <span aria-hidden="true">·</span>
                            <span className="fhbc-news-date-text tabular-nums">
                              <CalendarDays size={13} aria-hidden="true" />
                              <span>{dateLabel}</span>
                            </span>
                          </div>
                          <span className="fhbc-news-views tabular-nums">
                            <Eye size={14} aria-hidden="true" />
                            <span>{viewsLabel}</span>
                          </span>
                        </div>

                        <h3>
                          <button
                            type="button"
                            className="fhbc-news-title-btn"
                            onClick={() => void handleOpenArticle(item)}
                          >
                            {item.title}
                          </button>
                        </h3>

                        <p className="fhbc-news-excerpt">
                          {item.summary || item.body}
                        </p>

                        <button
                          type="button"
                          className="fhbc-news-read-more"
                          onClick={() => void handleOpenArticle(item)}
                        >
                          <span>Read More</span>
                          <ArrowRight size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="fhbc-news-empty-card">
                <Bell size={24} aria-hidden="true" />
                <h3>No matching announcements found</h3>
                <p>
                  Try clearing your search filter or switching to All News to view recent church
                  updates.
                </p>
                <button
                  type="button"
                  className="fhbc-give-secondary-link"
                  onClick={() => {
                    setSelectedCategory('all');
                    setSearchQuery('');
                  }}
                >
                  <span>Show All News</span>
                </button>
              </div>
            )}

            {filteredNews.length > itemsPerPage && (
              <nav className="fhbc-news-pagination" aria-label="News pages">
                {Array.from({ length: totalPages }, (_, i) => i + 1).map(pageNum => (
                  <button
                    key={pageNum}
                    type="button"
                    aria-current={safePage === pageNum ? 'page' : undefined}
                    className={`fhbc-news-page-btn tabular-nums ${safePage === pageNum ? 'is-active' : ''}`}
                    onClick={() => setCurrentPage(pageNum)}
                  >
                    {pageNum}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  className="fhbc-news-page-next"
                  onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                >
                  <span>Next</span>
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              </nav>
            )}
          </div>

          <aside className="fhbc-news-rail" aria-label="Church updates sidebar">
            <section className="fhbc-news-links-card" aria-label="Quick Links">
              <div className="fhbc-news-rail-head">
                <Bell size={18} aria-hidden="true" />
                <h2>Quick Links</h2>
              </div>
              <nav className="fhbc-news-links-list" aria-label="Church quick navigation">
                <Link to="/events">
                  <CalendarDays size={16} aria-hidden="true" />
                  <span>Upcoming Events</span>
                  <ChevronRight size={15} aria-hidden="true" />
                </Link>
                <Link to="/ministries">
                  <Users size={16} aria-hidden="true" />
                  <span>Ministry Activities</span>
                  <ChevronRight size={15} aria-hidden="true" />
                </Link>
                <Link to="/media">
                  <PlayCircle size={16} aria-hidden="true" />
                  <span>Sermons Archive</span>
                  <ChevronRight size={15} aria-hidden="true" />
                </Link>
                <Link to="/contact">
                  <HeartHandshake size={16} aria-hidden="true" />
                  <span>Prayer Requests</span>
                  <ChevronRight size={15} aria-hidden="true" />
                </Link>
                <Link to="/contact">
                  <Mail size={16} aria-hidden="true" />
                  <span>Contact Us</span>
                  <ChevronRight size={15} aria-hidden="true" />
                </Link>
              </nav>
            </section>

            <section className="fhbc-news-events-card" aria-label="Upcoming Events">
              <div className="fhbc-news-events-head">
                <div>
                  <CalendarDays size={18} aria-hidden="true" />
                  <h2>Upcoming Events</h2>
                </div>
                <Link to="/events" className="fhbc-news-view-all">
                  View All
                </Link>
              </div>
              {upcomingEvents.length > 0 ? (
                <div className="fhbc-news-events-list">
                  {upcomingEvents.map(evt => {
                    const parsedDate = evt.start_time ? new Date(evt.start_time) : null;
                    const monthShort =
                      parsedDate && !Number.isNaN(parsedDate.getTime())
                        ? parsedDate
                            .toLocaleDateString('en-US', { month: 'short' })
                            .toUpperCase()
                        : 'SOON';
                    const dayNum =
                      parsedDate && !Number.isNaN(parsedDate.getTime())
                        ? parsedDate.toLocaleDateString('en-US', { day: '2-digit' })
                        : '--';
                    const fullDateLabel =
                      parsedDate && !Number.isNaN(parsedDate.getTime())
                        ? parsedDate.toLocaleDateString('en-US', {
                            weekday: 'short',
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric'
                          })
                        : 'Upcoming Date';
                    const timeLabel =
                      parsedDate && !Number.isNaN(parsedDate.getTime())
                        ? parsedDate.toLocaleTimeString('en-US', {
                            hour: 'numeric',
                            minute: '2-digit'
                          })
                        : '';

                    return (
                      <Link
                        key={evt.id}
                        to={`/events/${encodeURIComponent(evt.id)}`}
                        className="fhbc-news-event-item"
                      >
                        <div className="fhbc-news-event-badge tabular-nums" aria-hidden="true">
                          <span>{monthShort}</span>
                          <strong>{dayNum}</strong>
                        </div>
                        <div className="fhbc-news-event-info">
                          <strong>{evt.title}</strong>
                          <span className="tabular-nums">
                            {fullDateLabel}
                            {timeLabel ? ` · ${timeLabel}` : ''}
                          </span>
                        </div>
                        <ChevronRight size={15} className="fhbc-news-event-arrow" aria-hidden="true" />
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <p className="fhbc-news-rail-empty">
                  Upcoming conferences and fellowship gatherings will appear here soon.
                </p>
              )}
            </section>

            <section className="fhbc-news-subscribe-card" aria-label="Subscribe to church updates">
              <div className="fhbc-news-subscribe-head">
                <Mail size={19} aria-hidden="true" />
                <h2>Subscribe to Updates</h2>
              </div>
              <p>Get the latest news and announcements delivered to your inbox.</p>
              <form className="fhbc-news-subscribe-form" onSubmit={handleSubscribe} noValidate>
                <div className="fhbc-news-subscribe-row">
                  <input
                    type="email"
                    required
                    maxLength={160}
                    value={subscribeEmail}
                    onChange={e => setSubscribeEmail(e.target.value)}
                    placeholder="Your email address"
                    aria-label="Your email address"
                  />
                  <button type="submit" disabled={subscribing}>
                    {subscribing ? 'Saving...' : 'Subscribe'}
                  </button>
                </div>
                <label className="fhbc-news-consent-check">
                  <input
                    type="checkbox"
                    checked={subscribeConsent}
                    onChange={e => setSubscribeConsent(e.target.checked)}
                  />
                  <span>
                    I consent to receive church news and announcements by email and can unsubscribe anytime.
                  </span>
                </label>
                {subscribeError && (
                  <p className="fhbc-news-subscribe-feedback is-error" role="alert">
                    {subscribeError}
                  </p>
                )}
                {subscribeSuccess && (
                  <p className="fhbc-news-subscribe-feedback is-success" role="status">
                    {subscribeSuccess}
                  </p>
                )}
              </form>

              <button
                type="button"
                className="fhbc-news-unsub-toggle"
                aria-expanded={unsubscribeOpen}
                onClick={() => {
                  setUnsubscribeOpen(prev => !prev);
                  setUnsubscribeError(null);
                  setUnsubscribeSuccess(null);
                }}
              >
                {unsubscribeOpen ? 'Hide unsubscribe option' : 'Already subscribed? Unsubscribe'}
              </button>

              {unsubscribeOpen && (
                <form className="fhbc-news-unsub-panel" onSubmit={handleUnsubscribe} noValidate>
                  <div className="fhbc-news-subscribe-row">
                    <input
                      type="email"
                      required
                      maxLength={160}
                      value={unsubscribeEmail}
                      onChange={e => setUnsubscribeEmail(e.target.value)}
                      placeholder="Email to unsubscribe"
                      aria-label="Email address to unsubscribe"
                    />
                    <button type="submit" disabled={unsubscribing}>
                      {unsubscribing ? 'Updating...' : 'Unsubscribe'}
                    </button>
                  </div>
                  {unsubscribeError && (
                    <p className="fhbc-news-subscribe-feedback is-error" role="alert">
                      {unsubscribeError}
                    </p>
                  )}
                  {unsubscribeSuccess && (
                    <p className="fhbc-news-subscribe-feedback is-success" role="status">
                      {unsubscribeSuccess}
                    </p>
                  )}
                </form>
              )}
            </section>
          </aside>
        </div>

        <div className="fhbc-news-motto-bar">
          <span>Together in Christ · Growing in Faith · Serving Our Community</span>
        </div>
      </section>

      {selectedArticle && (
        <div
          className="fhbc-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="fhbc-news-article-title"
          onClick={event => {
            if (event.target === event.currentTarget) setSelectedArticleId(null);
          }}
        >
          <article className="fhbc-news-modal">
            <div className="fhbc-news-modal-media">
              <img
                src={resolveNewsCoverImage(selectedArticle, 0)}
                alt={selectedArticle.title}
                referrerPolicy="no-referrer"
              />
              <button
                type="button"
                className="fhbc-modal-close fhbc-news-modal-close"
                aria-label="Close announcement"
                onClick={() => setSelectedArticleId(null)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="fhbc-news-modal-body">
              <div className="fhbc-news-modal-meta">
                <span>{resolveNewsCategoryLabel(selectedArticle)}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {formatNewsDateDisplay(selectedArticle.published_date)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {formatNewsViewCount(getArticleViews(selectedArticle))}
                </span>
              </div>
              <h2 id="fhbc-news-article-title">{selectedArticle.title}</h2>
              {selectedArticle.summary && (
                <p className="fhbc-news-modal-lead">{selectedArticle.summary}</p>
              )}
              <div className="fhbc-news-modal-copy">
                {(selectedArticle.body || selectedArticle.summary)
                  .split(/\n{2,}/)
                  .map((paragraph, index) => (
                    <p key={index}>{paragraph}</p>
                  ))}
              </div>
              <div className="fhbc-news-modal-footer">
                <Link
                  to="/events"
                  className="fhbc-give-secondary-link"
                  onClick={() => setSelectedArticleId(null)}
                >
                  <CalendarDays size={15} aria-hidden="true" />
                  <span>Explore Events</span>
                </Link>
                <Link
                  to="/contact"
                  className="fhbc-button fhbc-button-red"
                  onClick={() => setSelectedArticleId(null)}
                >
                  <span>Contact Church Office</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>
            </div>
          </article>
        </div>
      )}
    </main>
  );
}

export default function PublicChurchWebsite() {
  const location = useLocation();
  const path = location.pathname;
  const branchRouteMatch = path.match(/^\/(?:locations|branches)\/([^/]+)\/?$/);
  const branchRouteId = branchRouteMatch ? decodeURIComponent(branchRouteMatch[1]) : null;
  const normalizedContentPath = /^\/events\/[^/]+\/?$/.test(path) ? '/events' : path;
  const data = usePublicChurchData();
  return (
    <div className="fhbc-site">
      <Header cms={data.cms} localChurchLogo={data.churchSettingsLogo} />
      {path === '/' ? (
        <HomePage data={data} />
      ) : path === '/media' ? (
        <MediaCentrePage data={data} />
      ) : path === '/news' ? (
        <NewsPage data={data} />
      ) : path === '/give' ? (
        <GivingPage data={data} />
      ) : branchRouteId ? (
        <BranchDetailPage branchId={branchRouteId} data={data} />
      ) : (
        <ContentPage path={normalizedContentPath} data={data} />
      )}
      <Footer cms={data.cms} localChurchLogo={data.churchSettingsLogo} />
    </div>
  );
}
