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
  Cross,
  FileText,
  HeartHandshake,
  Mail,
  MapPin,
  Menu,
  Phone,
  PlayCircle,
  ShieldCheck,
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

const socialGroupImages = [
  'https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=1000&q=85',
  'https://images.unsplash.com/photo-1511632765486-a01980e01a18?auto=format&fit=crop&w=1000&q=85',
  'https://images.unsplash.com/photo-1528605248644-14dd04022da1?auto=format&fit=crop&w=1000&q=85',
  'https://images.unsplash.com/photo-1517486808906-6ca8b3f04846?auto=format&fit=crop&w=1000&q=85',
  'https://images.unsplash.com/photo-1511632765486-a01980e01a18?auto=format&fit=crop&w=1000&q=85',
  'https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=1000&q=85'
];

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

type PublicChurchData = {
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
  const [serviceSchedules, setServiceSchedules] = useState<BranchServiceSchedule[]>([]);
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
        const [districtResult, branchResult, eventResult, ministryResult, scheduleResult, cmsState] = await Promise.all([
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
        setServiceSchedules((scheduleResult.data || []) as BranchServiceSchedule[]);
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

    window.addEventListener(PUBLIC_WEBSITE_CMS_UPDATED_EVENT, handleCmsUpdate);
    window.addEventListener('church-profile-updated', handleChurchProfileUpdate);
    return () => {
      active = false;
      window.removeEventListener(PUBLIC_WEBSITE_CMS_UPDATED_EVENT, handleCmsUpdate);
      window.removeEventListener('church-profile-updated', handleChurchProfileUpdate);
    };
  }, []);

  return { districts, branches, events, ministries, serviceSchedules, cms, leaders, churchSettingsLogo, loading, error };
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

function ContentPage({ path, data }: { path: string; data: PublicChurchData }) {
  const [selectedEventBranch, setSelectedEventBranch] = useState('all');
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
      <section className="fhbc-page-hero">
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
          <>
            <SectionHeading
              eyebrow="ONE CHURCH • UNITED IN FAITH"
              title="Districts & Branches"
              text="Our church is one family organised into districts, with each district bringing together its local branches. Choose a branch to view its address, service times and directions."
            />
            <PublicDataNotice loading={data.loading} error={data.error} />
            {!data.loading &&
              !data.error &&
              data.districts.map(district => {
                const districtBranches = data.branches.filter(branch => branch.district_id === district.id);
                return districtBranches.length ? (
                  <section className="fhbc-public-district" key={district.id}>
                    <div className="fhbc-public-district-heading">
                      <div>
                        <span>DISTRICT</span>
                        <h3>{district.name}</h3>
                        <p>{[district.region, district.country].filter(Boolean).join(' · ')}</p>
                      </div>
                      <span className="fhbc-branch-count">
                        {districtBranches.length} {districtBranches.length === 1 ? 'branch' : 'branches'}
                      </span>
                    </div>
                    <div className="fhbc-public-branch-grid">
                      {districtBranches.map(branch => (
                        <article className="fhbc-public-card" key={branch.id}>
                          <span className="fhbc-public-card-icon">
                            <Church />
                          </span>
                          <div className="fhbc-public-card-body">
                            <div className="fhbc-branch-badges">
                              {branch.is_main_branch && <span className="fhbc-main-branch">Main branch</span>}
                            </div>
                            <h4>{branch.name}</h4>
                            <p>{publicBranchAddress(branch) || 'Address to be confirmed'}</p>
                            {data.serviceSchedules.filter(schedule => schedule.branch_id === branch.id).length > 0 && (
                              <div className="fhbc-branch-service-list">
                                <strong>Service times</strong>
                                {data.serviceSchedules
                                  .filter(schedule => schedule.branch_id === branch.id)
                                  .map(schedule => (
                                    <div key={schedule.id}>
                                      <span>
                                        {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][schedule.day_of_week]} · {schedule.title}
                                      </span>
                                      <time>
                                        {schedule.start_time.slice(0, 5)}
                                        {schedule.end_time ? '–' + schedule.end_time.slice(0, 5) : ''}
                                      </time>
                                    </div>
                                  ))}
                              </div>
                            )}
                            {publicBranchDirections(branch) && (
                              <a href={publicBranchDirections(branch)} target="_blank" rel="noreferrer">
                                Get directions <ArrowUpRight size={15} />
                              </a>
                            )}
                          </div>
                        </article>
                      ))}
                    </div>
                  </section>
                ) : null;
              })}
            {!data.loading && !data.error && data.branches.length === 0 && (
              <EmptyPublicState
                title="Branch information coming soon"
                text="Branch locations will appear here when they have been added to the church directory."
              />
            )}
          </>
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
          <>
            <SectionHeading
              eyebrow="GROW IN CHRIST TOGETHER"
              title="Find your community"
              text="Faith grows through friendship, encouragement and sharing life together. Explore the social groups that help our church family build meaningful connections."
            />
            <PublicDataNotice loading={data.loading} error={data.error} />
            {!data.loading &&
            !data.error &&
            data.ministries.filter(ministry => ministry.entity_type === 'fellowship' || ministry.type === 'social_fellowship').length >
              0 ? (
              <div className="fhbc-social-group-grid">
                {data.ministries
                  .filter(ministry => ministry.entity_type === 'fellowship' || ministry.type === 'social_fellowship')
                  .map((ministry, index) => {
                    const image =
                      (ministry as Ministry & { image_url?: string }).image_url ||
                      socialGroupImages[index % socialGroupImages.length];
                    return (
                      <article className="fhbc-social-group" key={ministry.id}>
                        <img src={image} alt="" loading="lazy" />
                        <div className="fhbc-social-group-overlay" />
                        <div className="fhbc-social-group-content">
                          <span>CONNECT • GROW • BELONG</span>
                          <h3>{ministry.name}</h3>
                          {ministry.description && <p>{ministry.description}</p>}
                          {ministry.meeting_time && (
                            <small>
                              <Clock3 size={13} />
                              {ministry.meeting_time}
                            </small>
                          )}
                        </div>
                      </article>
                    );
                  })}
              </div>
            ) : !data.loading && !data.error ? (
              <EmptyPublicState
                title="Social groups coming soon"
                text="Our social groups will appear here as their information is added and published."
              />
            ) : null}
          </>
        ) : path === '/media' ? (
          <>
            <SectionHeading
              eyebrow="MESSAGES & RESOURCES"
              title="Watch, listen and grow"
              text="Explore published sermons, Bible teachings, and worship media shared by Faith Healing Bible Church."
            />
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
              <EmptyPublicState
                title="Media library coming soon"
                text="Published sermons, audio messages and videos will appear here."
              />
            )}
          </>
        ) : path === '/news' ? (
          <>
            <SectionHeading
              eyebrow="STAY INFORMED"
              title="Church news & announcements"
              text="Official announcements and ministry updates from Faith Healing Bible Church."
            />
            {publishedNews.length > 0 ? (
              <div className="fhbc-cms-news-grid">
                {publishedNews.map(item => (
                  <article className="fhbc-cms-news-card" key={item.id}>
                    <div className="fhbc-cms-news-meta">
                      <span>{item.category || 'Announcement'}</span>
                      {item.published_date && <time>{publicDate(item.published_date)}</time>}
                    </div>
                    <h3>{item.title}</h3>
                    {item.summary && <p className="fhbc-cms-news-summary">{item.summary}</p>}
                    {item.body &&
                      item.body
                        .split(/\n\s*\n/)
                        .map(p => p.trim())
                        .filter(Boolean)
                        .map((paragraph, idx) => <p key={idx}>{paragraph}</p>)}
                  </article>
                ))}
              </div>
            ) : (
              <EmptyPublicState
                title="No announcements published yet"
                text="Official announcements will appear here once approved for public sharing."
              />
            )}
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
            <div>
              <SectionHeading
                eyebrow={data.cms.contact.eyebrow}
                title={data.cms.contact.title}
                text={data.cms.contact.description}
              />
              {data.cms.contact.email && (
                <div className="fhbc-contact-detail">
                  <Mail size={17} />
                  <a href={`mailto:${data.cms.contact.email}`} className="fhbc-contact-link">
                    {data.cms.contact.email}
                  </a>
                </div>
              )}
              {data.cms.contact.phone && (
                <div className="fhbc-contact-detail">
                  <Phone size={17} />
                  <a href={`tel:${data.cms.contact.phone.replace(/\s+/g, '')}`} className="fhbc-contact-link">
                    {data.cms.contact.phone}
                  </a>
                </div>
              )}
              {data.cms.contact.officeAddress && (
                <div className="fhbc-contact-detail">
                  <MapPin size={17} /> <span>{data.cms.contact.officeAddress}</span>
                </div>
              )}
              {data.cms.contact.officeHours && (
                <div className="fhbc-contact-detail">
                  <Clock3 size={17} /> <span>{data.cms.contact.officeHours}</span>
                </div>
              )}
            </div>
            <div className="fhbc-contact-placeholder">
              <h3>{data.cms.contact.enquiryTitle}</h3>
              <p>{data.cms.contact.enquiryBody}</p>
              <Link to="/auth" className="fhbc-text-link">
                SCMS Portal <ArrowRight size={16} />
              </Link>
            </div>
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
