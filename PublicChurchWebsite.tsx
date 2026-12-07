import React, { useEffect, useState } from 'react';
import { supabase } from './supabaseClient';
import type {
  BranchServiceSchedule,
  ChurchBranch,
  ChurchEvent,
  District,
  Ministry,
  PublicWebsiteCmsContent,
  PublicWebsiteLeader,
  PublicWebsitePageKey
} from './types';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Church,
  Clock3,
  Compass,
  Cross,
  FileText,
  HeartHandshake,
  Mail,
  MapPin,
  Menu,
  Phone,
  PlayCircle,
  Search,
  ShieldCheck,
  Users,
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
  sanitizeCmsLogoUrl
} from './websiteCmsService';
import { DEFAULT_CHURCH_PROFILE, getChurchProfile } from './churchProfileService';
import socialGroupGeneralImg from './src/assets/images/social_group_fellowship_general_1796666884824.jpg';
import socialGroupMenImg from './src/assets/images/social_group_men_1796666884882.jpg';
import socialGroupWomenImg from './src/assets/images/social_group_women_1796666884666.jpg';
import socialGroupYouthImg from './src/assets/images/social_group_youth_1796666885792.jpg';

const NAV = [
  ['Home', '/'], ['About Us', '/about'], ['Leadership', '/leadership'],
  ['Our Locations', '/locations'], ['Social Groups', '/ministries'], ['Events', '/events'],
  ['Media', '/media'], ['News', '/news'], ['Contact', '/contact']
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

function Header({ cms, localChurchLogo }: { cms: PublicWebsiteCmsContent; localChurchLogo: string }) {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  return (
    <header className="fhbc-header">
      <div className="fhbc-header-inner">
        <Brand cms={cms} localChurchLogo={localChurchLogo} />
        <nav className="fhbc-nav" aria-label="Main navigation">
          {NAV.map(([label, path]) => (
            <Link key={path} className={location.pathname === path ? 'active' : ''} to={path}>
              {label}
            </Link>
          ))}
        </nav>
        <div className="fhbc-header-actions">
          <Link className="fhbc-portal" to="/auth">
            SCMS Portal <ArrowUpRight size={15} />
          </Link>
          <button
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
          {NAV.map(([label, path]) => (
            <Link key={path} to={path} onClick={() => setOpen(false)}>
              {label}
            </Link>
          ))}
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
          {NAV.slice(1, 7).map(([label, path]) => (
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
            <Link to="/about" className="fhbc-button fhbc-button-red">
              {homeHero.primaryCtaLabel} <ArrowRight size={17} />
            </Link>
            <Link to="/locations" className="fhbc-button fhbc-button-outline">
              {homeHero.secondaryCtaLabel} <MapPin size={17} />
            </Link>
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
            {data.branches.slice(0, 3).map(branch => (
              <article className="fhbc-home-branch" key={branch.id}>
                <span>
                  <Church size={19} />
                </span>
                <div>
                  <small>{data.districts.find(d => d.id === branch.district_id)?.name || 'Faith Healing Bible Church'}</small>
                  <h3>{branch.name}</h3>
                  <p>{publicBranchAddress(branch) || 'Branch address to be confirmed'}</p>
                  {publicBranchDirections(branch) && (
                    <a href={publicBranchDirections(branch)} target="_blank" rel="noreferrer">
                      Get directions <ArrowUpRight size={14} />
                    </a>
                  )}
                </div>
              </article>
            ))}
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
                return (
                  <article className="fhbc-home-event" key={event.id}>
                    {event.featured_image ? (
                      <img src={event.featured_image} alt="" loading="lazy" />
                    ) : (
                      <div className="fhbc-home-event-placeholder">
                        <CalendarDays size={30} />
                      </div>
                    )}
                    <div>
                      <span>{event.category}</span>
                      <h3>{event.title}</h3>
                      <p>{event.description}</p>
                      <small>
                        <CalendarDays size={14} />
                        {publicDate(event.start_time)}
                      </small>
                      <small>
                        <MapPin size={14} />
                        {branch?.name || event.location || 'Location to be confirmed'}
                      </small>
                      <Link to="/events">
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

type PublicPublicBroadcast = {
  stream_id: string;
  branch_id: string | null;
  title: string;
  description: string;
  platform: string;
  status: 'scheduled' | 'live' | 'ended';
  playback_url: string;
  thumbnail_url: string | null;
  scheduled_start: string | null;
  started_at: string | null;
  ended_at: string | null;
};

function getYouTubeEmbedUrl(value: string | null | undefined): string {
  if (!value) return '';
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/^www\\./, '');
    let videoId = '';
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (url.pathname.startsWith('/embed/')) videoId = url.pathname.split('/')[2] || '';
      else if (url.pathname === '/watch') videoId = url.searchParams.get('v') || '';
      else if (url.pathname.startsWith('/live/')) videoId = url.pathname.split('/')[2] || '';
    } else if (host === 'youtu.be') {
      videoId = url.pathname.slice(1).split('/')[0] || '';
    }
    return /^[a-zA-Z0-9_-]{11}$/.test(videoId)
      ? `https://www.youtube-nocookie.com/embed/${videoId}`
      : '';
  } catch {
    return '';
  }
}

type PublicChurchData = {
  broadcasts: PublicPublicBroadcast[];
  districts: District[];
  branches: ChurchBranch[];
  events: ChurchEvent[];
  ministries: Ministry[];
  serviceSchedules: BranchServiceSchedule[];
  cms: PublicWebsiteCmsContent;
  leaders: PublicWebsiteLeader[];
  churchSettingsLogo: string;
  loading: boolean;
  error: string | null;
};

function usePublicChurchData(): PublicChurchData {
  const [districts, setDistricts] = useState<District[]>([]);
  const [branches, setBranches] = useState<ChurchBranch[]>([]);
  const [events, setEvents] = useState<ChurchEvent[]>([]);
  const [ministries, setMinistries] = useState<Ministry[]>([]);
  const [serviceSchedules, setServiceSchedules] = useState<BranchServiceSchedule[]>([]);\n  const [broadcasts, setBroadcasts] = useState<PublicPublicBroadcast[]>([]);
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
        const [districtResult, branchResult, eventResult, ministryResult, scheduleResult, broadcastResult, cmsState] = await Promise.all([
          supabase.from('districts').select('*').order('name', { ascending: true }),
          supabase.from('church_branches').select('*').order('name', { ascending: true }),
          supabase.from('events').select('*').order('start_time', { ascending: true }),
          supabase.from('ministries').select('*').order('name', { ascending: true }),
          supabase
            .from('branch_service_schedules')
            .select('*')
            .eq('is_active', true)
            .eq('is_public', true)
            .order('day_of_week', { ascending: true })
            .order('start_time', { ascending: true }),
          supabase.rpc('get_public_church_broadcasts'),
          loadPublicWebsiteCmsState({ includeUnpublished: false })
        ]);
        const failed = [districtResult, branchResult, eventResult, ministryResult, scheduleResult].find(result => result.error);
        if (failed?.error) throw new Error(failed.error.message || 'Unable to load church information.');
        if (!active) return;
        const now = Date.now();
        setDistricts(((districtResult.data || []) as District[]).filter(row => !row.status || row.status === 'active'));
        setBranches(((branchResult.data || []) as ChurchBranch[]).filter(row => !row.status || row.status === 'active'));
        setEvents(
          ((eventResult.data || []) as ChurchEvent[]).filter(
            row => ['upcoming', 'ongoing'].includes(row.status) && new Date(row.end_time || row.start_time).getTime() >= now
          )
        );
        setMinistries(((ministryResult.data || []) as Ministry[]).filter(row => !row.status || row.status === 'active'));
        setServiceSchedules((scheduleResult.data || []) as BranchServiceSchedule[]);\n        setBroadcasts((broadcastResult.data || []) as PublicPublicBroadcast[]);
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
    return () => {
      active = false;
      window.removeEventListener(PUBLIC_WEBSITE_CMS_UPDATED_EVENT, handleCmsUpdate);
      window.removeEventListener('church-profile-updated', handleChurchProfileUpdate);
      window.removeEventListener('ministry_definitions_updated', handleDirectoryUpdate);
      window.removeEventListener('church_branches_updated', handleDirectoryUpdate);
    };
  }, []);

  return { districts, branches, events, ministries, serviceSchedules, broadcasts, cms, leaders, churchSettingsLogo, loading, error };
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

function LocationsDirectory({ data }: { data: PublicChurchData }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDistrictId, setSelectedDistrictId] = useState<string>('all');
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

  const gpsConfiguredCount = data.branches.filter(
    b => typeof b.latitude === 'number' && typeof b.longitude === 'number'
  ).length;

  const renderBranchCard = (branch: ChurchBranch) => {
    const schedules = data.serviceSchedules.filter(s => s.branch_id === branch.id);
    const hasCoords = typeof branch.latitude === 'number' && typeof branch.longitude === 'number';
    const directionsUrl = publicBranchDirections(branch);
    const addressLine = publicBranchAddress(branch) || 'Address to be confirmed';

    return (
      <article className="fhbc-public-card" key={branch.id}>
        <span className="fhbc-public-card-icon" aria-hidden="true">
          <Church size={20} />
        </span>
        <div className="fhbc-public-card-body">
          <div className="fhbc-public-card-kicker">
            <span>{branch.is_main_branch ? 'Main Congregation' : 'Local Congregation'}</span>
            {hasCoords && (
              <>
                <span aria-hidden="true">·</span>
                <span>GPS Verified</span>
              </>
            )}
          </div>
          <h4>{branch.name}</h4>
          <p className="fhbc-branch-address">
            <MapPin size={13} aria-hidden="true" />
            <span>{addressLine}</span>
          </p>
          {section.showServiceTimes && schedules.length > 0 && (
            <div className="fhbc-branch-service-list">
              <strong>Weekly Service Schedule</strong>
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
          )}
          <div className="fhbc-branch-actions">
            {directionsUrl && (
              <a href={directionsUrl} target="_blank" rel="noreferrer" className="fhbc-branch-action-primary">
                <Compass size={14} aria-hidden="true" />
                <span>Get directions</span>
                <ArrowUpRight size={14} aria-hidden="true" />
              </a>
            )}
            <Link to={`/events?branch=${encodeURIComponent(branch.id)}`} className="fhbc-branch-action-secondary">
              <CalendarDays size={14} aria-hidden="true" />
              <span>Branch events</span>
            </Link>
          </div>
        </div>
      </article>
    );
  };

  return (
    <>
      <SectionHeading eyebrow={section.eyebrow} title={section.title} text={section.lead} />
      <PublicDataNotice loading={data.loading} error={data.error} />

      {!data.loading && !data.error && data.branches.length > 0 && (
        <>
          {section.showDirectoryMetrics && (
            <dl className="fhbc-directory-metrics" aria-label="Church directory overview">
              <div>
                <dt>Districts</dt>
                <dd>{activeDistrictGroups.length}</dd>
              </div>
              <div>
                <dt>Active Congregations</dt>
                <dd>{data.branches.length}</dd>
              </div>
              <div>
                <dt>Public Service Schedules</dt>
                <dd>{data.serviceSchedules.length}</dd>
              </div>
              <div>
                <dt>Map-Verified Locations</dt>
                <dd>{gpsConfiguredCount}</dd>
              </div>
            </dl>
          )}

          {section.showSearchFilter && (
            <div className="fhbc-directory-toolbar">
              <div className="fhbc-directory-search">
                <Search size={15} aria-hidden="true" />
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

              <div className="fhbc-filter-tabs" role="tablist" aria-label="Filter locations by district">
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedDistrictId === 'all'}
                  onClick={() => setSelectedDistrictId('all')}
                  className={selectedDistrictId === 'all' ? 'is-active' : ''}
                >
                  All ({data.branches.length})
                </button>
                {activeDistrictGroups.map(({ district, branches }) => (
                  <button
                    key={district.id}
                    type="button"
                    role="tab"
                    aria-selected={selectedDistrictId === district.id}
                    onClick={() => setSelectedDistrictId(district.id)}
                    className={selectedDistrictId === district.id ? 'is-active' : ''}
                  >
                    {district.name} ({branches.length})
                  </button>
                ))}
                {standaloneBranches.length > 0 && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={selectedDistrictId === 'standalone'}
                    onClick={() => setSelectedDistrictId('standalone')}
                    className={selectedDistrictId === 'standalone' ? 'is-active' : ''}
                  >
                    Central ({standaloneBranches.length})
                  </button>
                )}
              </div>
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
  const [activeGroup, setActiveGroup] = useState<Ministry | null>(null);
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

  useEffect(() => {
    if (!activeGroup) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActiveGroup(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeGroup]);

  const getBranchName = (branchId?: string | null) =>
    branchId ? data.branches.find(b => b.id === branchId)?.name || 'Church-wide Fellowship' : 'Church-wide Fellowship';

  return (
    <>
      <SectionHeading eyebrow={section.eyebrow} title={section.title} text={section.lead} />
      <PublicDataNotice loading={data.loading} error={data.error} />

      {!data.loading && !data.error && allSocialGroups.length > 0 ? (
        <>
          {section.showCategoryFilter && (
            <div className="fhbc-directory-toolbar">
              <div className="fhbc-directory-search">
                <Search size={15} aria-hidden="true" />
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

              <div className="fhbc-toolbar-controls">
                <div className="fhbc-filter-tabs" role="tablist" aria-label="Filter social groups by category">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={selectedCategory === 'All'}
                    onClick={() => setSelectedCategory('All')}
                    className={selectedCategory === 'All' ? 'is-active' : ''}
                  >
                    All ({allSocialGroups.length})
                  </button>
                  {categories.map(category => {
                    const count = allSocialGroups.filter(
                      g => (g.category || '').trim().toLowerCase() === category.toLowerCase()
                    ).length;
                    return (
                      <button
                        key={category}
                        type="button"
                        role="tab"
                        aria-selected={selectedCategory === category}
                        onClick={() => setSelectedCategory(category)}
                        className={selectedCategory === category ? 'is-active' : ''}
                      >
                        {category} ({count})
                      </button>
                    );
                  })}
                </div>

                {branchOptions.length > 1 && (
                  <select
                    aria-label="Filter social groups by branch"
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
              </div>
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

function ContentPage({ path, data }: { path: string; data: PublicChurchData }) {
  const location = useLocation();
  const [selectedEventBranch, setSelectedEventBranch] = useState('all');

  useEffect(() => {
    if (path !== '/events') return;
    const params = new URLSearchParams(location.search);
    const branchParam = params.get('branch');
    if (branchParam) {
      setSelectedEventBranch(branchParam);
    }
  }, [path, location.search]);

  const visibleEvents = data.events.filter(event => selectedEventBranch === 'all' || event.branch_id === selectedEventBranch);
  const title = pageTitles[path] || 'Faith Healing Bible Church';
  const subtitle =
    data.cms.pageSubtitles[path as PublicWebsitePageKey] ||
    DEFAULT_PAGE_SUBTITLES[path as PublicWebsitePageKey] ||
    'Discover the ministries, branches, and fellowship of Faith Healing Bible Church.';

  const publishedMedia = data.cms.mediaItems.filter(item => item.is_published !== false && item.title.trim());
  const publishedNews = data.cms.newsItems.filter(item => item.is_published !== false && item.title.trim());
  const publishedGivingChannels = data.cms.giving.channels.filter(c => c.is_published !== false && c.title.trim());
  const aboutParagraphs = String(data.cms.about.history || '')
    .split(/\n\s*\n/)
    .map(p => p.trim())
    .filter(Boolean);

  return (
    <main className="fhbc-inner-page">
      <section
        className={`fhbc-page-hero ${path === '/contact' ? 'fhbc-contact-page-hero' : ''}`}
        style={path === '/contact' ? {
          backgroundImage: `linear-gradient(90deg, rgba(10,18,31,.82), rgba(10,18,31,.48)), url("${sanitizeCmsImageUrl(data.cms.homeHero.backgroundImageUrl) || 'https://images.unsplash.com/photo-1438232992991-995b7058bbb3?auto=format&fit=crop&w=2000&q=85'}")`
        } : undefined}
      >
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
          <>
            <SectionHeading
              eyebrow="CHURCH LIFE"
              title="Upcoming events"
              text="Find opportunities to worship, learn and fellowship across our districts and branches."
            />
            <PublicDataNotice loading={data.loading} error={data.error} />
            {!data.loading && !data.error && data.events.length > 0 ? (
              <>
                <div className="fhbc-event-filter">
                  <label htmlFor="fhbc-event-branch">Filter events by branch</label>
                  <select
                    id="fhbc-event-branch"
                    value={selectedEventBranch}
                    onChange={event => setSelectedEventBranch(event.target.value)}
                  >
                    <option value="all">All branches</option>
                    {data.branches.map(branch => (
                      <option key={branch.id} value={branch.id}>
                        {branch.name}
                      </option>
                    ))}
                  </select>
                </div>
                {visibleEvents.length > 0 ? (
                  <div className="fhbc-public-event-grid">
                    {visibleEvents.slice(0, 12).map(event => {
                      const branch = data.branches.find(item => item.id === event.branch_id);
                      return (
                        <article className="fhbc-public-event" key={event.id}>
                          {event.featured_image && <img src={event.featured_image} alt="" loading="lazy" />}
                          <div className="fhbc-public-event-content">
                            <span className="fhbc-event-category">{event.category}</span>
                            <h3>{event.title}</h3>
                            <p>{event.description}</p>
                            <div className="fhbc-event-meta">
                              <span>
                                <CalendarDays size={15} />
                                {publicDate(event.start_time)}
                              </span>
                              {publicTime(event.start_time) && (
                                <span>
                                  <Clock3 size={15} />
                                  {publicTime(event.start_time)}
                                </span>
                              )}
                              <span>
                                <MapPin size={15} />
                                {branch?.name || event.location || 'Location to be confirmed'}
                              </span>
                            </div>
                            {branch && <small>{publicBranchAddress(branch)}</small>}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <EmptyPublicState
                    title="No upcoming events for this branch"
                    text="Try selecting another branch or view all branches."
                  />
                )}
              </>
            ) : !data.loading && !data.error ? (
              <EmptyPublicState
                title="No upcoming events listed"
                text="Please check back soon for church programmes and activities."
              />
            ) : null}
          </>
        ) : path === '/ministries' ? (
          <SocialGroupsDirectory data={data} />
        ) : path === '/media' ? (
          <>
            <SectionHeading
              eyebrow="MESSAGES & RESOURCES"
              title="Watch, listen and grow"
              text="Join live services, catch upcoming broadcasts and explore published sermons and worship resources."
            />
            {(() => {
              const liveBroadcasts = data.broadcasts.filter(item => item.status === 'live' && getYouTubeEmbedUrl(item.playback_url));
              const upcomingBroadcasts = data.broadcasts.filter(item => item.status === 'scheduled' && getYouTubeEmbedUrl(item.playback_url));
              const featured = liveBroadcasts[0];
              return (
                <>
                  {featured && (
                    <section className="fhbc-public-live-section" aria-labelledby="fhbc-live-heading">
                      <div className="fhbc-public-live-heading">
                        <span className="fhbc-live-pill"><span /> LIVE NOW</span>
                        <h2 id="fhbc-live-heading">{featured.title}</h2>
                        {featured.description && <p>{featured.description}</p>}
                        {featured.branch_id && <small>{data.branches.find(branch => branch.id === featured.branch_id)?.name || 'Faith Healing Bible Church'}</small>}
                      </div>
                      <div className="fhbc-public-live-player">
                        <iframe
                          src={getYouTubeEmbedUrl(featured.playback_url)}
                          title={featured.title}
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                          referrerPolicy="strict-origin-when-cross-origin"
                          allowFullScreen
                        />
                      </div>
                      {liveBroadcasts.length > 1 && (
                        <div className="fhbc-public-live-alternates">
                          {liveBroadcasts.slice(1).map(item => (
                            <a key={item.stream_id} href={item.playback_url} target="_blank" rel="noreferrer">
                              {item.title} <ArrowUpRight size={14} />
                            </a>
                          ))}
                        </div>
                      )}
                    </section>
                  )}
                  {upcomingBroadcasts.length > 0 && (
                    <section className="fhbc-public-upcoming-section">
                      <SectionHeading eyebrow="JOIN US" title="Upcoming live services" text="Plan to worship with us at an upcoming broadcast." />
                      <div className="fhbc-public-broadcast-grid">
                        {upcomingBroadcasts.map(item => (
                          <article className="fhbc-public-broadcast-card" key={item.stream_id}>
                            {item.thumbnail_url && <img src={sanitizeCmsImageUrl(item.thumbnail_url)} alt="" loading="lazy" />}
                            <div>
                              <span>{item.scheduled_start ? publicDate(item.scheduled_start) : 'Scheduled service'}</span>
                              <h3>{item.title}</h3>
                              {item.branch_id && <p>{data.branches.find(branch => branch.id === item.branch_id)?.name || 'Church branch'}</p>}
                            </div>
                          </article>
                        ))}
                      </div>
                    </section>
                  )}
                </>
              );
            })()}
            {publishedMedia.length > 0 ? (
              <div className="fhbc-cms-media-grid">
                {publishedMedia.map(item => {
                  const thumb = sanitizeCmsImageUrl(item.thumbnail_url);
                  const mediaLink = sanitizeCmsLinkUrl(item.media_url, '');
                  return (
                    <article className="fhbc-cms-media-card" key={item.id}>
                      {thumb ? (
                        <img src={thumb} alt={item.title} loading="lazy" referrerPolicy="no-referrer" />
                      ) : (
                        <div className="fhbc-cms-media-placeholder">
                          <PlayCircle size={34} />
                        </div>
                      )}
                      <div className="fhbc-cms-media-body">
                        <div className="fhbc-cms-media-top">
                          <span>{item.media_type.replace('_', ' ')}</span>
                          {item.published_date && <time>{publicDate(item.published_date)}</time>}
                        </div>
                        <h3>{item.title}</h3>
                        {(item.speaker || item.series) && (
                          <p className="fhbc-cms-media-speaker">
                            {[item.speaker, item.series].filter(Boolean).join(' · ')}
                          </p>
                        )}
                        {item.summary && <p>{item.summary}</p>}
                        {mediaLink && (
                          <a
                            href={mediaLink}
                            target={mediaLink.startsWith('http') ? '_blank' : undefined}
                            rel={mediaLink.startsWith('http') ? 'noreferrer' : undefined}
                            className="fhbc-text-link"
                          >
                            {item.media_type === 'sermon_notes' ? 'Open Notes' : 'Watch / Listen'}{' '}
                            <ArrowUpRight size={15} />
                          </a>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              {data.broadcasts.length === 0 ? (
              <EmptyPublicState
                title="Media library coming soon"
                text="Published sermons, audio messages and videos will appear here."
              />
            ) : null}
            )}
          </>
        ) : path === '/news' ? (
          <>
            <SectionHeading eyebrow="STAY INFORMED" title="Church news & announcements" text="The latest news, notices and stories from Faith Healing Bible Church." />
            <PublicNewsListing items={publishedNews} />
          </>
        ) : path === '/about' ? (
          <div className="fhbc-about-content">
            <div className="fhbc-about-grid">
              <div>
                <SectionHeading
                  eyebrow={data.cms.about.eyebrow}
                  title={data.cms.about.title}
                />
                {aboutParagraphs.map((paragraph, idx) => (
                  <p className="fhbc-placeholder-note" key={idx}>
                    {paragraph}
                  </p>
                ))}
              </div>
              <div className="fhbc-about-symbol">
                <Cross size={58} />
                <span>
                  FAITH HEALING
                  <br />
                  BIBLE CHURCH
                </span>
              </div>
            </div>

            <div className="fhbc-purpose-grid" style={{ marginTop: 64 }}>
              <article>
                <span>OUR VISION</span>
                <h2>Where God is leading us</h2>
                <p>{data.cms.about.vision}</p>
              </article>
              <article>
                <span>OUR MISSION</span>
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
                  {data.cms.about.values.map(val => (
                    <article key={val.id}>
                      <span>
                        <Cross size={16} />
                      </span>
                      <h3>{val.title}</h3>
                      <p>{val.description}</p>
                    </article>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : path === '/contact' ? (
          <div className="fhbc-contact-grid">
            <div className="fhbc-contact-information">
              <SectionHeading
                eyebrow={data.cms.contact.eyebrow}
                title={data.cms.contact.title}
                text={data.cms.contact.description}
              />
              {data.cms.contact.email && (
                <div className="fhbc-contact-detail"><Mail size={17} /><a href={`mailto:${data.cms.contact.email}`} className="fhbc-contact-link">{data.cms.contact.email}</a></div>
              )}
              {data.cms.contact.phone && (
                <div className="fhbc-contact-detail"><Phone size={17} /><a href={`tel:${data.cms.contact.phone.replace(/\s+/g, '')}`} className="fhbc-contact-link">{data.cms.contact.phone}</a></div>
              )}
              {data.cms.contact.officeAddress && <div className="fhbc-contact-detail"><MapPin size={17} /><span>{data.cms.contact.officeAddress}</span></div>}
              {data.cms.contact.officeHours && <div className="fhbc-contact-detail"><Clock3 size={17} /><span>{data.cms.contact.officeHours}</span></div>}
              <div className="fhbc-contact-portal-note">
                <h3>Church office</h3>
                <p>For in-person assistance, visit or contact the church office using the details above.</p>
              </div>
            </div>
            <ContactEnquiryForm email={data.cms.contact.email} />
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

function PublicNewsListing({ items }: { items: PublicWebsiteNewsItem[] }) {
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const sorted = [...items].sort((a, b) => (b.published_date || '').localeCompare(a.published_date || ''));
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash.startsWith('#news-')) return;
    const id = decodeURIComponent(hash.slice(6));
    if (sorted.some(item => item.id === id)) setSelected(id);
  }, [items]);
  const categories = ['All', ...Array.from(new Set(sorted.map(item => item.category?.trim()).filter(Boolean) as string[]))];
  const filtered = sorted.filter(item =>
    (category === 'All' || item.category === category) &&
    (!query.trim() || [item.title, item.summary, item.body, item.category].join(' ').toLowerCase().includes(query.toLowerCase()))
  );
  const featured = filtered[0];
  const rest = filtered.slice(1);
  if (selected) {
    const article = sorted.find(item => item.id === selected);
    if (article) {
      const related = sorted.filter(item => item.id !== article.id && item.category === article.category).slice(0, 3);
      const shareUrl = () => {
        const url = new URL(window.location.href);
        url.hash = `news-${encodeURIComponent(article.id)}`;
        return url.toString();
      };
      const shareArticle = async () => {
        const url = shareUrl();
        const shareData = { title: article.title, text: article.summary || 'Church news and announcements', url };
        try {
          if (navigator.share) await navigator.share(shareData);
          else if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(url);
            window.alert('Article link copied. You can now share it.');
          } else window.prompt('Copy this article link:', url);
        } catch (error) {
          if (error instanceof Error && error.name !== 'AbortError') window.prompt('Copy this article link:', url);
        }
      };
      return <section className="fhbc-news-article">
        <button className="fhbc-news-back" onClick={() => { setSelected(null); window.history.replaceState(null, '', window.location.pathname + window.location.search); }}><ArrowRight size={15}/> Back to all news</button>
        {article.image_url && <img className="fhbc-news-article-image" src={sanitizeCmsImageUrl(article.image_url) || ''} alt="" />}
        <div className="fhbc-news-article-meta"><span>{article.category || 'Announcement'}</span><time>{publicDate(article.published_date)}</time></div>
        <h2>{article.title}</h2>
        {article.summary && <p className="fhbc-news-article-summary">{article.summary}</p>}
        <div className="fhbc-news-share-row"><button type="button" onClick={shareArticle}>Share announcement</button></div>
        {article.body.split(/\n\s*\n/).map((p, idx) => p.trim() && <p key={idx}>{p.trim()}</p>)}
        {related.length > 0 && <aside className="fhbc-news-related"><h3>Related announcements</h3><div>{related.map(item => <button key={item.id} onClick={() => setSelected(item.id)}><span>{item.category || 'Announcement'} · {publicDate(item.published_date)}</span><strong>{item.title}</strong><ArrowRight size={15}/></button>)}</div></aside>}
      </section>;
    }
  }
  return <div className="fhbc-news-listing">
    <div className="fhbc-news-toolbar">
      <div className="fhbc-news-filters">{categories.map(value => <button key={value} className={category === value ? 'active' : ''} onClick={() => setCategory(value)}>{value}</button>)}</div>
      <input aria-label="Search news" placeholder="Search news and announcements" value={query} onChange={e => setQuery(e.target.value)} />
    </div>
    {featured ? <>
      <article className="fhbc-news-featured">
        {featured.image_url && <img src={sanitizeCmsImageUrl(featured.image_url) || ''} alt="" />}
        <div className="fhbc-news-featured-copy">
          <div className="fhbc-news-meta"><span>{featured.category || 'Announcement'}</span><time>{publicDate(featured.published_date)}</time></div>
          <h2>{featured.title}</h2>
          {featured.summary && <p>{featured.summary}</p>}
          <button onClick={() => setSelected(featured.id)}>Read announcement <ArrowRight size={16}/></button>
        </div>
      </article>
      {rest.length > 0 && <div className="fhbc-news-grid">{rest.map(item => <article className="fhbc-news-card" key={item.id}>
        {item.image_url && <img src={sanitizeCmsImageUrl(item.image_url) || ''} alt="" />}
        <div className="fhbc-news-card-copy"><div className="fhbc-news-meta"><span>{item.category || 'Announcement'}</span><time>{publicDate(item.published_date)}</time></div><h3>{item.title}</h3>{item.summary && <p>{item.summary}</p>}<button onClick={() => setSelected(item.id)}>Read more <ArrowRight size={15}/></button></div>
      </article>)}</div>}
    </> : <EmptyPublicState title="No announcements found" text="Try another search or category. New church updates will appear here when published."/>}
  </div>;
}

function ContactEnquiryForm({ email }: { email: string }) {
  const [form, setForm] = useState({ name: '', email: '', phone: '', subject: 'General enquiry', message: '' });
  const [notice, setNotice] = useState('');
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!email) {
      setNotice('The church contact email has not been configured yet. Please use the phone number listed on this page.');
      return;
    }
    const subject = encodeURIComponent(`Website enquiry: ${form.subject}`);
    const body = encodeURIComponent(
      `Name: ${form.name}\nEmail: ${form.email}\nPhone: ${form.phone || 'Not provided'}\nSubject: ${form.subject}\n\nMessage:\n${form.message}`
    );
    window.location.href = `mailto:${email}?subject=${subject}&body=${body}`;
    setNotice('Your email application should open with your enquiry ready to send. Please send the message from your email application.');
  };
  return (
    <form className="fhbc-contact-form" onSubmit={submit}>
      <div className="fhbc-contact-form-heading">
        <span>GET IN TOUCH</span>
        <h3>Send us a message</h3>
        <p>Have a question, need prayer or want to connect with the church? We'd love to hear from you.</p>
      </div>
      <div className="fhbc-contact-form-row">
        <label>Full name<input required autoComplete="name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Your full name" /></label>
        <label>Email address<input required type="email" autoComplete="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="you@example.com" /></label>
      </div>
      <div className="fhbc-contact-form-row">
        <label>Phone number <span>(optional)</span><input type="tel" autoComplete="tel" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="Your phone number" /></label>
        <label>Enquiry type<select value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })}><option>General enquiry</option><option>Prayer request</option><option>Visit a service</option><option>Social groups</option><option>Pastoral support</option><option>Other</option></select></label>
      </div>
      <label>Message<textarea required rows={5} value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} placeholder="How can we help you?" /></label>
      <button className="fhbc-button fhbc-button-red" type="submit">Send message <ArrowRight size={17} /></button>
      {notice && <p className="fhbc-contact-form-notice" role="status">{notice}</p>}
      <small>Your details will be included in an email addressed to the church. Please avoid sending sensitive personal information.</small>
    </form>
  );
}

export default function PublicChurchWebsite() {
  const location = useLocation();
  const path = location.pathname;
  const data = usePublicChurchData();
  return (
    <div className="fhbc-site">
      <Header cms={data.cms} localChurchLogo={data.churchSettingsLogo} />
      {path === '/' ? <HomePage data={data} /> : <ContentPage path={path} data={data} />}
      <Footer cms={data.cms} localChurchLogo={data.churchSettingsLogo} />
    </div>
  );
}
