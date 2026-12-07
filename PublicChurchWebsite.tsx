import React, { useEffect, useState } from 'react';
import { supabase } from './supabaseClient';
import type { ChurchBranch, ChurchEvent, District, Ministry, BranchServiceSchedule } from './types';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Menu, X, MapPin, CalendarDays, BookOpen, HeartHandshake, Church, PlayCircle, Mail, Phone, Clock3, Cross, Facebook, Youtube, Instagram, ChevronRight } from 'lucide-react';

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

const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

function Brand({ inverse = false }: { inverse?: boolean }) {
  return <Link to="/" className={`fhbc-brand ${inverse ? 'fhbc-brand-inverse' : ''}`} aria-label="Faith Healing Bible Church home">
    <img src="/faith-healing-bible-church-logo.svg" alt="" className="fhbc-brand-logo" />
    <span><strong>FAITH HEALING</strong><small>BIBLE CHURCH</small></span>
  </Link>;
}

function Header() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  return <header className="fhbc-header">
    <div className="fhbc-header-inner">
      <Brand />
      <nav className="fhbc-nav" aria-label="Main navigation">
        {NAV.map(([label, path]) => <Link key={path} className={location.pathname === path ? 'active' : ''} to={path}>{label}</Link>)}
      </nav>
      <div className="fhbc-header-actions">
        <Link className="fhbc-portal" to="/auth">SCMS Portal <ArrowUpRight size={15}/></Link>
        <button className="fhbc-menu-toggle" onClick={() => setOpen(!open)} aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open}>{open ? <X/> : <Menu/>}</button>
      </div>
    </div>
    {open && <nav className="fhbc-mobile-nav" aria-label="Mobile navigation">
      {NAV.map(([label, path]) => <Link key={path} to={path} onClick={() => setOpen(false)}>{label}</Link>)}
      <Link to="/auth" onClick={() => setOpen(false)}>SCMS Portal</Link>
    </nav>}
  </header>;
}

function Footer() {
  return <footer className="fhbc-footer">
    <div className="fhbc-footer-grid">
      <div><Brand inverse/><p>A place of faith, worship, fellowship and spiritual growth. Growing together in God's Word.</p></div>
      <div><h3>Explore</h3>{NAV.slice(1,7).map(([label,path]) => <Link key={path} to={path}>{label}</Link>)}</div>
      <div><h3>Connect</h3><a href="mailto:">Contact the church</a><Link to="/locations">Find a branch</Link><Link to="/events">Upcoming events</Link><Link to="/give">Giving</Link></div>
      <div><h3>Church office</h3><p>Official contact details will be published here.</p><Link to="/contact" className="fhbc-footer-contact">Contact Us <ArrowRight size={15}/></Link></div>
    </div>
    <div className="fhbc-footer-bottom"><span>© {new Date().getFullYear()} Faith Healing Bible Church. All rights reserved.</span><Link to="/auth">SCMS Portal</Link></div>
  </footer>;
}

function SectionHeading({ eyebrow, title, text }: { eyebrow: string; title: string; text?: string }) {
  return <div className="fhbc-section-heading"><span>{eyebrow}</span><h2>{title}</h2>{text && <p>{text}</p>}</div>;
}

function EmptyPublicState({ title, text }: { title: string; text: string }) {
  return <div className="fhbc-empty"><span className="fhbc-empty-icon"><Church size={25}/></span><h3>{title}</h3><p>{text}</p></div>;
}

function HomePage({ data }: { data: PublicChurchData }) {
  return <>
    <section className="fhbc-hero">
      <div className="fhbc-hero-overlay"></div>
      <div className="fhbc-container fhbc-hero-content">
        <span className="fhbc-kicker"><span></span> FAITH • WORSHIP • FELLOWSHIP</span>
        <h1>Welcome to<br/><em>Faith Healing</em><br/>Bible Church</h1>
        <p>A place of faith, worship, fellowship and spiritual growth. Discover our church, connect with our community and grow together in God's Word.</p>
        <div className="fhbc-hero-actions"><Link to="/about" className="fhbc-button fhbc-button-red">Discover Our Church <ArrowRight size={17}/></Link><Link to="/locations" className="fhbc-button fhbc-button-outline">Find a Branch <MapPin size={17}/></Link></div>
        <div className="fhbc-hero-note"><span className="fhbc-note-line"></span><span>One church. United in faith. Growing together.</span></div>
      </div>
      <div className="fhbc-hero-badge"><Cross size={19}/><span>Rooted in the Word<br/><strong>Guided by Faith</strong></span></div>
    </section>

    <section className="fhbc-welcome fhbc-container">
      <div className="fhbc-welcome-image"><img src="https://images.unsplash.com/photo-1438232992991-995b7058bbb3?auto=format&fit=crop&w=1000&q=85" alt="Church sanctuary prepared for worship"/><span className="fhbc-image-caption">A community of faith</span></div>
      <div className="fhbc-welcome-copy"><span className="fhbc-eyebrow">YOU ARE WELCOME HERE</span><h2>There is a place<br/>for you <em>here.</em></h2><p>Whether you are visiting for the first time, looking for a church home, or seeking to grow deeper in faith, we invite you to be part of our church family.</p><p>Come worship with us, connect with our community and discover opportunities to serve.</p><Link to="/about" className="fhbc-text-link">Get to know our church <ArrowRight size={17}/></Link></div>
    </section>

    <section className="fhbc-worship"><div className="fhbc-container fhbc-worship-inner"><div><span className="fhbc-eyebrow fhbc-eyebrow-light">WORSHIP WITH US</span><h2>Faith grows stronger<br/>when we grow <em>together.</em></h2><p>Join us for worship, prayer, fellowship and the teaching of God's Word. Find a church branch and explore its service information.</p><Link to="/locations" className="fhbc-button fhbc-button-light">Find a location <ArrowRight size={17}/></Link></div><div className="fhbc-worship-card"><Clock3 size={28}/><h3>Plan your visit</h3><p>Explore our districts and branches for verified service times, addresses and directions.</p><Link to="/locations">Explore locations <ChevronRight size={17}/></Link></div></div></section>

    <section className="fhbc-section fhbc-container"><SectionHeading eyebrow="OUR CHURCH FAMILY" title="One church, many communities" text="Discover the districts and branches that make up Faith Healing Bible Church."/><div className="fhbc-feature-grid"><article className="fhbc-feature-card"><span><MapPin/></span><h3>Our Locations</h3><p>Find a church branch, view its location and plan your visit.</p><Link to="/locations">Explore locations <ArrowRight size={16}/></Link></article><article className="fhbc-feature-card"><span><HeartHandshake/></span><h3>Social Groups</h3><p>Discover opportunities to connect, participate and serve.</p><Link to="/ministries">Explore social groups <ArrowRight size={16}/></Link></article><article className="fhbc-feature-card"><span><CalendarDays/></span><h3>Events & Programmes</h3><p>Stay informed about worship services and church activities.</p><Link to="/events">View events <ArrowRight size={16}/></Link></article></div></section>


    <section className="fhbc-section fhbc-container">
      <div className="fhbc-home-dynamic-heading"><SectionHeading eyebrow="FIND YOUR CHURCH FAMILY" title="Our districts & branches" text="Faith Healing Bible Church is one church family serving communities through districts and local branches."/><Link to="/locations" className="fhbc-text-link">View all locations <ArrowRight size={16}/></Link></div>
      {data.loading ? <PublicDataNotice loading={data.loading} error={null}/> : data.error ? <PublicDataNotice loading={false} error={data.error}/> : data.branches.length ? <div className="fhbc-home-branch-grid">{data.branches.slice(0,3).map(branch => <article className="fhbc-home-branch" key={branch.id}><span><Church size={19}/></span><div><small>{data.districts.find(d => d.id === branch.district_id)?.name || 'Faith Healing Bible Church'}</small><h3>{branch.name}</h3><p>{publicBranchAddress(branch) || 'Branch address to be confirmed'}</p>{publicBranchDirections(branch) && <a href={publicBranchDirections(branch)} target="_blank" rel="noreferrer">Get directions <ArrowUpRight size={14}/></a>}</div></article>)}</div> : <EmptyPublicState title="Our branches are being added" text="Visit the locations page for church branch information."/>}
    </section>

    <section className="fhbc-section fhbc-section-soft"><div className="fhbc-container">
      <div className="fhbc-home-dynamic-heading"><SectionHeading eyebrow="WHAT'S HAPPENING" title="Upcoming events" text="Stay connected with worship, fellowship and activities across our church family."/><Link to="/events" className="fhbc-text-link">All events <ArrowRight size={16}/></Link></div>
      {data.loading ? <PublicDataNotice loading={data.loading} error={null}/> : data.error ? <PublicDataNotice loading={false} error={data.error}/> : data.events.length ? <div className="fhbc-home-event-grid">{data.events.slice(0,3).map(event => { const branch=data.branches.find(b=>b.id===event.branch_id); return <article className="fhbc-home-event" key={event.id}>{event.featured_image ? <img src={event.featured_image} alt="" loading="lazy"/> : <div className="fhbc-home-event-placeholder"><CalendarDays size={30}/></div>}<div><span>{event.category}</span><h3>{event.title}</h3><p>{event.description}</p><small><CalendarDays size={14}/>{publicDate(event.start_time)}</small><small><MapPin size={14}/>{branch?.name || event.location || 'Location to be confirmed'}</small><Link to="/events">Event details <ArrowRight size={14}/></Link></div></article>; })}</div> : <EmptyPublicState title="No upcoming events listed" text="Please check back soon for upcoming church programmes and activities."/>}
    </div></section>

    <section className="fhbc-section fhbc-section-soft"><div className="fhbc-container"><SectionHeading eyebrow="LIFE TOGETHER" title="Connect, grow and serve" text="Faith is strengthened through worship, learning, fellowship and serving one another."/><div className="fhbc-connect-grid"><Link to="/ministries" className="fhbc-connect-card"><div className="fhbc-connect-icon"><HeartHandshake/></div><div><h3>Find your community</h3><p>Explore our social groups.</p></div><ArrowUpRight/></Link><Link to="/events" className="fhbc-connect-card"><div className="fhbc-connect-icon"><CalendarDays/></div><div><h3>What's happening</h3><p>See upcoming church programmes.</p></div><ArrowUpRight/></Link><Link to="/media" className="fhbc-connect-card"><div className="fhbc-connect-icon"><PlayCircle/></div><div><h3>Watch and listen</h3><p>Find sermons and church media.</p></div><ArrowUpRight/></Link></div></div></section>

    <section className="fhbc-cta fhbc-container"><div><span className="fhbc-eyebrow fhbc-eyebrow-light">TAKE YOUR NEXT STEP</span><h2>We would love to<br/>connect with you.</h2><p>Have a question, need prayer or want to learn more about the church?</p></div><div className="fhbc-cta-actions"><Link to="/contact" className="fhbc-button fhbc-button-light">Get in touch <ArrowRight size={17}/></Link><Link to="/locations" className="fhbc-cta-link">Find a church branch <ArrowRight size={16}/></Link></div></section>
  </>;
}

const draftContent = {
  history: "Faith Healing Bible Church is a Christ-centred church family committed to sharing the message of Jesus Christ, growing in the knowledge of God's Word and serving people with compassion. Our story is one of faith, prayer, worship and a desire to see lives strengthened through the Gospel. As one church family across districts and branches, we seek to remain united in purpose while serving communities through local congregations.",
  vision: "To be a growing, Christ-centred church family whose faith, love and service bring hope to individuals, families and communities.",
  mission: "To proclaim the Gospel of Jesus Christ, nurture believers through the teaching of Scripture and prayer, build a caring community of fellowship, and equip members to serve God and their neighbours.",
  values: [
    ["Christ at the centre", "We look to Jesus Christ as the foundation of our faith and the example for our lives."],
    ["Biblical teaching", "We value the Word of God as our guide for faith, character and daily living."],
    ["Prayer and worship", "We make room for prayer, sincere worship and dependence on God."],
    ["Love and fellowship", "We welcome, encourage and care for one another as one church family."],
    ["Service and compassion", "We use our gifts to serve the church, support those in need and strengthen our communities."],
    ["Unity and stewardship", "We work together across districts and branches and responsibly steward what God has entrusted to us."]
  ],
  leadership: [
    ["Senior Pastor", "Provides spiritual oversight, teaches Scripture and helps guide the church's shared vision and direction."],
    ["Pastoral & Ministry Team", "Supports preaching, discipleship, pastoral care, prayer and ministry development."],
    ["District Leadership", "Coordinates pastoral support and collaboration among the branches within each district."],
    ["Branch Pastors & Leaders", "Serve local congregations, care for members and coordinate branch worship and activities."],
    ["Ministry & Department Leaders", "Equip members to serve through the church's ministries, departments and outreach."]
  ]
} as const;


type PublicChurchData = { districts: District[]; branches: ChurchBranch[]; events: ChurchEvent[]; ministries: Ministry[]; serviceSchedules: BranchServiceSchedule[]; loading: boolean; error: string | null };

function usePublicChurchData(): PublicChurchData {
  const [districts, setDistricts] = useState<District[]>([]);
  const [branches, setBranches] = useState<ChurchBranch[]>([]);
  const [events, setEvents] = useState<ChurchEvent[]>([]);
  const [ministries, setMinistries] = useState<Ministry[]>([]);
  const [serviceSchedules, setServiceSchedules] = useState<BranchServiceSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const [districtResult, branchResult, eventResult, ministryResult, scheduleResult] = await Promise.all([
          supabase.from('districts').select('*').order('name', { ascending: true }),
          supabase.from('church_branches').select('*').order('name', { ascending: true }),
          supabase.from('events').select('*').order('start_time', { ascending: true }),
          supabase.from('ministries').select('*').order('name', { ascending: true }),
          supabase.from('branch_service_schedules').select('*').eq('is_active', true).eq('is_public', true).order('day_of_week', { ascending: true }).order('start_time', { ascending: true })
        ]);
        const failed = [districtResult, branchResult, eventResult, ministryResult, scheduleResult].find(result => result.error);
        if (failed?.error) throw new Error(failed.error.message || 'Unable to load church information.');
        if (!active) return;
        const now = Date.now();
        setDistricts(((districtResult.data || []) as District[]).filter(row => !row.status || row.status === 'active'));
        setBranches(((branchResult.data || []) as ChurchBranch[]).filter(row => !row.status || row.status === 'active'));
        setEvents(((eventResult.data || []) as ChurchEvent[]).filter(row => ['upcoming', 'ongoing'].includes(row.status) && new Date(row.end_time || row.start_time).getTime() >= now));
        setMinistries(((ministryResult.data || []) as Ministry[]).filter(row => !row.status || row.status === 'active'));
        setServiceSchedules((scheduleResult.data || []) as BranchServiceSchedule[]);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load church information.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, []);

  return { districts, branches, events, ministries, serviceSchedules, loading, error };
}

function PublicDataNotice({ loading, error }: { loading: boolean; error: string | null }) {
  if (loading) return <div className="fhbc-data-notice">Loading church information…</div>;
  if (error) return <div className="fhbc-data-notice fhbc-data-error">Some church information is temporarily unavailable. Please try again later.</div>;
  return null;
}

function publicDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date to be confirmed' : new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}
function publicTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date);
}
function publicBranchAddress(branch: ChurchBranch): string {
  return [branch.address, branch.city, branch.state, branch.country].filter(Boolean).join(', ');
}
function publicBranchDirections(branch: ChurchBranch): string {
  const query = typeof branch.latitude === 'number' && typeof branch.longitude === 'number'
    ? `${branch.latitude},${branch.longitude}`
    : publicBranchAddress(branch);
  return query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : '';
}

function ContentPage({ path, data }: { path: string; data: PublicChurchData }) {
  const [selectedEventBranch, setSelectedEventBranch] = useState('all');
  const visibleEvents = data.events.filter(event => selectedEventBranch === 'all' || event.branch_id === selectedEventBranch);
  const title = pageTitles[path] || 'Faith Healing Bible Church';
  const copy: Record<string,string> = {
    '/about': 'Learn about our church, its story, vision, mission and the beliefs that guide our fellowship. Official church history and statements will be added by church leadership.',
    '/leadership': 'Meet the people serving Faith Healing Bible Church across central administration, districts and branches. Approved names and portraits will be published here.',
    '/locations': 'Our church is one family organised across districts and branches. Select a district to discover its branches, service information and directions. Branch details will be published as they are verified.',
    '/ministries': 'Discover social groups where members build friendships, encourage one another and grow together. Group information will be added by authorised church administrators.',
    '/events': 'Stay connected with worship services, conferences, programmes and activities across our districts and branches. Only events approved for public publication will appear here.',
    '/media': 'Watch and listen to sermons, teachings, livestreams and other church media. Published messages and resources will be available here.',
    '/news': 'Read official church news, updates and announcements. Only information approved for public sharing will be displayed.',
    '/contact': 'We welcome your questions, prayer requests and enquiries. Official church contact details and a connected enquiry form will be added when supplied.',
    '/give': 'Thank you for supporting the work of Faith Healing Bible Church. Official giving instructions and verified channels will be published here by the church.'
  };
  const icons: Record<string, React.ReactNode> = {
    '/locations': <MapPin/>, '/ministries': <HeartHandshake/>, '/events': <CalendarDays/>,
    '/media': <PlayCircle/>, '/leadership': <Church/>, '/give': <HeartHandshake/>
  };
  return <main className="fhbc-inner-page"><section className="fhbc-page-hero"><div className="fhbc-container"><span className="fhbc-eyebrow fhbc-eyebrow-light">FAITH HEALING BIBLE CHURCH</span><h1>{title}</h1><p>{copy[path]}</p><div className="fhbc-breadcrumb"><Link to="/">Home</Link><ChevronRight size={14}/><span>{title}</span></div></div></section><section className="fhbc-container fhbc-page-content">{path === '/leadership' ? <><div className="fhbc-leadership-intro"><span>LEADERSHIP</span><p>We're led by a team committed to serving God, strengthening the church and supporting our communities.</p></div><div className="fhbc-leadership-grid">{draftContent.leadership.map(([role, description], index) => <article className="fhbc-leader-card" key={role} tabIndex={0} aria-label={role}><div className={`fhbc-leader-photo fhbc-leader-photo-${index % 5}`}><div className="fhbc-leader-photo-tone"/><div className="fhbc-leader-silhouette"><span/><i/></div><span className="fhbc-leader-arrow" aria-hidden="true"><ArrowRight size={17}/></span><div className="fhbc-leader-hover-copy"><strong>{role}</strong><span>{description}</span></div></div><div className="fhbc-leader-copy"><span className="fhbc-leader-dot"/><h3>{role}</h3><p>Leadership profile</p></div></article>)}</div></> : path === '/locations' ? <><SectionHeading eyebrow="ONE CHURCH • UNITED IN FAITH" title="Districts & Branches" text="Our church is one family organised into districts, with each district bringing together its local branches. Choose a branch to view its address, service times and directions."/><PublicDataNotice loading={data.loading} error={data.error}/>{!data.loading && !data.error && data.districts.map(district => { const districtBranches = data.branches.filter(branch => branch.district_id === district.id); return districtBranches.length ? <section className="fhbc-public-district" key={district.id}><div className="fhbc-public-district-heading"><div><span>DISTRICT</span><h3>{district.name}</h3><p>{[district.region, district.country].filter(Boolean).join(' · ')}</p></div><span className="fhbc-branch-count">{districtBranches.length} {districtBranches.length === 1 ? 'branch' : 'branches'}</span></div><div className="fhbc-public-branch-grid">{districtBranches.map(branch => <article className="fhbc-public-card" key={branch.id}><span className="fhbc-public-card-icon"><Church/></span><div className="fhbc-public-card-body"><div className="fhbc-branch-badges">{branch.is_main_branch && <span className="fhbc-main-branch">Main branch</span>}</div><h4>{branch.name}</h4><p>{publicBranchAddress(branch) || 'Address to be confirmed'}</p>{data.serviceSchedules.filter(schedule => schedule.branch_id === branch.id).length > 0 && <div className="fhbc-branch-service-list"><strong>Service times</strong>{data.serviceSchedules.filter(schedule => schedule.branch_id === branch.id).map(schedule => <div key={schedule.id}><span>{['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][schedule.day_of_week]} · {schedule.title}</span><time>{schedule.start_time.slice(0,5)}{schedule.end_time ? '–' + schedule.end_time.slice(0,5) : ''}</time></div>)}</div>}{publicBranchDirections(branch) && <a href={publicBranchDirections(branch)} target="_blank" rel="noreferrer">Get directions <ArrowUpRight size={15}/></a>}</div></article>)}</div></section> : null; })}{!data.loading && !data.error && data.branches.length === 0 && <EmptyPublicState title="Branch information coming soon" text="Branch locations will appear here when they have been added to the church directory."/>}</> : path === '/events' ? <><SectionHeading eyebrow="CHURCH LIFE" title="Upcoming events" text="Find opportunities to worship, learn and fellowship across our districts and branches."/><PublicDataNotice loading={data.loading} error={data.error}/>{!data.loading && !data.error && data.events.length > 0 ? <><div className="fhbc-event-filter"><label htmlFor="fhbc-event-branch">Filter events by branch</label><select id="fhbc-event-branch" value={selectedEventBranch} onChange={event => setSelectedEventBranch(event.target.value)}><option value="all">All branches</option>{data.branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></div>{visibleEvents.length > 0 ? <div className="fhbc-public-event-grid">{visibleEvents.slice(0, 12).map(event => { const branch = data.branches.find(item => item.id === event.branch_id); return <article className="fhbc-public-event" key={event.id}>{event.featured_image && <img src={event.featured_image} alt="" loading="lazy"/>}<div className="fhbc-public-event-content"><span className="fhbc-event-category">{event.category}</span><h3>{event.title}</h3><p>{event.description}</p><div className="fhbc-event-meta"><span><CalendarDays size={15}/>{publicDate(event.start_time)}</span>{publicTime(event.start_time) && <span><Clock3 size={15}/>{publicTime(event.start_time)}</span>}<span><MapPin size={15}/>{branch?.name || event.location || 'Location to be confirmed'}</span></div>{branch && <small>{publicBranchAddress(branch)}</small>}</div></article>; })}</div> : <EmptyPublicState title="No upcoming events for this branch" text="Try selecting another branch or view all branches."/>}</> : !data.loading && !data.error ? <EmptyPublicState title="No upcoming events listed" text="Please check back soon for church programmes and activities."/> : null}</> : path === '/ministries' ? <><SectionHeading eyebrow="GROW IN CHRIST TOGETHER" title="Find your community" text="Faith grows through friendship, encouragement and sharing life together. Explore the social groups that help our church family build meaningful connections."/><PublicDataNotice loading={data.loading} error={data.error}/>{!data.loading && !data.error && data.ministries.filter(ministry => ministry.entity_type === 'fellowship' || ministry.type === 'social_fellowship').length > 0 ? <div className="fhbc-social-group-grid">{data.ministries.filter(ministry => ministry.entity_type === 'fellowship' || ministry.type === 'social_fellowship').map((ministry, index) => { const image = (ministry as Ministry & { image_url?: string }).image_url || socialGroupImages[index % socialGroupImages.length]; return <article className="fhbc-social-group" key={ministry.id}><img src={image} alt="" loading="lazy"/><div className="fhbc-social-group-overlay"/><div className="fhbc-social-group-content"><span>CONNECT • GROW • BELONG</span><h3>{ministry.name}</h3>{ministry.description && <p>{ministry.description}</p>}{ministry.meeting_time && <small><Clock3 size={13}/>{ministry.meeting_time}</small>}</div></article>; })}</div> : !data.loading && !data.error ? <EmptyPublicState title="Social groups coming soon" text="Our social groups will appear here as their information is added and published."/> : null}</> : path === '/leadership' ? <><SectionHeading eyebrow="SERVING THE CHURCH" title="Leadership & service" text="Faith Healing Bible Church is served through spiritual leadership and teams working together across the church, districts, branches and ministries."/><span className="fhbc-draft-label">Proposed leadership structure · names and appointments will be added after confirmation</span><div className="fhbc-leadership-grid">{draftContent.leadership.map(([title,description],index) => <article key={title}><span className="fhbc-leader-number">0{index+1}</span><div><h3>{title}</h3><p>{description}</p></div></article>)}</div></> : path === '/media' ? <><SectionHeading eyebrow="MESSAGES & RESOURCES" title="Watch, listen and grow" text="Sermons and church media will be added here as publishing arrangements are established."/><EmptyPublicState title="Media library coming soon" text="Published sermons, audio messages and videos will appear here."/></> : path === '/news' ? <><SectionHeading eyebrow="STAY INFORMED" title="Church news & announcements" text="Updates from Faith Healing Bible Church."/><EmptyPublicState title="No announcements published yet" text="Official announcements will appear here once approved for public sharing."/></> : path === '/about' ? <div className="fhbc-about-grid"><div><SectionHeading eyebrow="WHO WE ARE" title="A church rooted in faith" text={copy[path]}/><p className="fhbc-placeholder-note">The church's official history, vision, mission, beliefs and core values are awaiting content from church leadership.</p></div><div className="fhbc-about-symbol"><Cross size={58}/><span>FAITH HEALING<br/>BIBLE CHURCH</span></div></div> : path === '/contact' ? <div className="fhbc-contact-grid"><div><SectionHeading eyebrow="WE WOULD LOVE TO HEAR FROM YOU" title="Let's connect" text={copy[path]}/><div className="fhbc-contact-detail"><Mail/> <span>Official email address to be added</span></div><div className="fhbc-contact-detail"><Phone/> <span>Official phone number to be added</span></div></div><div className="fhbc-contact-placeholder"><h3>Contact information</h3><p>Contact form integration will be completed when an approved recipient and submission workflow are provided.</p><Link to="/auth" className="fhbc-text-link">SCMS Portal <ArrowRight size={16}/></Link></div></div> : path === '/give' ? <EmptyPublicState title="Giving channels will be published here" text="For your safety, only verified giving details approved by church leadership will be published."/> : <EmptyPublicState title="More information coming soon" text="This page is being prepared by the church."/>}</section></main>;
}

export default function PublicChurchWebsite() {
  const location = useLocation();
  const path = location.pathname;
  const data = usePublicChurchData();
  return <div className="fhbc-site"><Header/>{path === '/' ? <HomePage data={data}/> : <ContentPage path={path} data={data}/>}<Footer/></div>;
}
