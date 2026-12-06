import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Menu, X, MapPin, CalendarDays, BookOpen, HeartHandshake, Church, PlayCircle, Mail, Phone, Clock3, Cross, Facebook, Youtube, Instagram, ChevronRight } from 'lucide-react';

const NAV = [
  ['Home', '/'], ['About Us', '/about'], ['Leadership', '/leadership'],
  ['Our Locations', '/locations'], ['Ministries', '/ministries'], ['Events', '/events'],
  ['Media', '/media'], ['News', '/news'], ['Contact', '/contact']
] as const;

const pageTitles: Record<string, string> = {
  '/about': 'About Faith Healing Bible Church',
  '/leadership': 'Church Leadership',
  '/locations': 'Our Districts & Branches',
  '/ministries': 'Ministries & Departments',
  '/events': 'Church Events',
  '/media': 'Sermons & Media',
  '/news': 'Church News & Announcements',
  '/contact': 'Contact Us',
  '/give': 'Giving'
};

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

function HomePage() {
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

    <section className="fhbc-section fhbc-container"><SectionHeading eyebrow="OUR CHURCH FAMILY" title="One church, many communities" text="Discover the districts and branches that make up Faith Healing Bible Church."/><div className="fhbc-feature-grid"><article className="fhbc-feature-card"><span><MapPin/></span><h3>Our Locations</h3><p>Find a church branch, view its location and plan your visit.</p><Link to="/locations">Explore locations <ArrowRight size={16}/></Link></article><article className="fhbc-feature-card"><span><HeartHandshake/></span><h3>Ministries & Departments</h3><p>Discover opportunities to connect, participate and serve.</p><Link to="/ministries">Explore ministries <ArrowRight size={16}/></Link></article><article className="fhbc-feature-card"><span><CalendarDays/></span><h3>Events & Programmes</h3><p>Stay informed about worship services and church activities.</p><Link to="/events">View events <ArrowRight size={16}/></Link></article></div></section>

    <section className="fhbc-section fhbc-section-soft"><div className="fhbc-container"><SectionHeading eyebrow="LIFE TOGETHER" title="Connect, grow and serve" text="Faith is strengthened through worship, learning, fellowship and serving one another."/><div className="fhbc-connect-grid"><Link to="/ministries" className="fhbc-connect-card"><div className="fhbc-connect-icon"><HeartHandshake/></div><div><h3>Find your community</h3><p>Explore ministries and departments.</p></div><ArrowUpRight/></Link><Link to="/events" className="fhbc-connect-card"><div className="fhbc-connect-icon"><CalendarDays/></div><div><h3>What's happening</h3><p>See upcoming church programmes.</p></div><ArrowUpRight/></Link><Link to="/media" className="fhbc-connect-card"><div className="fhbc-connect-icon"><PlayCircle/></div><div><h3>Watch and listen</h3><p>Find sermons and church media.</p></div><ArrowUpRight/></Link></div></div></section>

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

function ContentPage({ path }: { path: string }) {
  const title = pageTitles[path] || 'Faith Healing Bible Church';
  const copy: Record<string,string> = {
    '/about': 'Learn about our church, its story, vision, mission and the beliefs that guide our fellowship. Official church history and statements will be added by church leadership.',
    '/leadership': 'Meet the people serving Faith Healing Bible Church across central administration, districts, branches, ministries and departments. Public profiles will appear here when approved.',
    '/locations': 'Our church is one family organised across districts and branches. Select a district to discover its branches, service information and directions. Branch details will be published as they are verified.',
    '/ministries': 'Explore the ministries and departments through which members worship, learn, serve and support the church community. Public ministry information will be added by authorised church administrators.',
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
  return <main className="fhbc-inner-page"><section className="fhbc-page-hero"><div className="fhbc-container"><span className="fhbc-eyebrow fhbc-eyebrow-light">FAITH HEALING BIBLE CHURCH</span><h1>{title}</h1><p>{copy[path]}</p><div className="fhbc-breadcrumb"><Link to="/">Home</Link><ChevronRight size={14}/><span>{title}</span></div></div></section><section className="fhbc-container fhbc-page-content">{path === '/locations' ? <><SectionHeading eyebrow="ONE CHURCH • UNITED IN FAITH" title="Districts & Branches" text="Our districts bring together the local branches of one church family. Branch addresses, GPS directions and service times will be displayed when verified and approved for publication."/><EmptyPublicState title="Branch directory is being prepared" text="Location information will appear here after it has been reviewed and published by church administration."/></> : path === '/events' ? <><SectionHeading eyebrow="CHURCH LIFE" title="Upcoming events" text="Find opportunities to worship, learn and fellowship across the church."/><EmptyPublicState title="No public events to display yet" text="Events will appear here when an authorised administrator publishes them for the church website."/></> : path === '/ministries' ? <><SectionHeading eyebrow="GROW & SERVE" title="Find a place to belong" text="Ministries and departments help our church family grow in faith and serve together."/><EmptyPublicState title="Ministry information coming soon" text="Approved ministry and department descriptions will be published here."/></> : path === '/leadership' ? <><SectionHeading eyebrow="SERVING THE CHURCH" title="Leadership & service" text="Faith Healing Bible Church is served through spiritual leadership and teams working together across the church, districts, branches and ministries."/><span className="fhbc-draft-label">Proposed leadership structure · names and appointments will be added after confirmation</span><div className="fhbc-leadership-grid">{draftContent.leadership.map(([title,description],index) => <article key={title}><span className="fhbc-leader-number">0{index+1}</span><div><h3>{title}</h3><p>{description}</p></div></article>)}</div></> : path === '/media' ? <><SectionHeading eyebrow="MESSAGES & RESOURCES" title="Watch, listen and grow" text="Sermons and church media will be added here as publishing arrangements are established."/><EmptyPublicState title="Media library coming soon" text="Published sermons, audio messages and videos will appear here."/></> : path === '/news' ? <><SectionHeading eyebrow="STAY INFORMED" title="Church news & announcements" text="Updates from Faith Healing Bible Church."/><EmptyPublicState title="No announcements published yet" text="Official announcements will appear here once approved for public sharing."/></> : path === '/about' ? <div className="fhbc-about-grid"><div><SectionHeading eyebrow="WHO WE ARE" title="A church rooted in faith" text={copy[path]}/><p className="fhbc-placeholder-note">The church's official history, vision, mission, beliefs and core values are awaiting content from church leadership.</p></div><div className="fhbc-about-symbol"><Cross size={58}/><span>FAITH HEALING<br/>BIBLE CHURCH</span></div></div> : path === '/contact' ? <div className="fhbc-contact-grid"><div><SectionHeading eyebrow="WE WOULD LOVE TO HEAR FROM YOU" title="Let's connect" text={copy[path]}/><div className="fhbc-contact-detail"><Mail/> <span>Official email address to be added</span></div><div className="fhbc-contact-detail"><Phone/> <span>Official phone number to be added</span></div></div><div className="fhbc-contact-placeholder"><h3>Contact information</h3><p>Contact form integration will be completed when an approved recipient and submission workflow are provided.</p><Link to="/auth" className="fhbc-text-link">SCMS Portal <ArrowRight size={16}/></Link></div></div> : path === '/give' ? <EmptyPublicState title="Giving channels will be published here" text="For your safety, only verified giving details approved by church leadership will be published."/> : <EmptyPublicState title="More information coming soon" text="This page is being prepared by the church."/>}</section></main>;
}

export default function PublicChurchWebsite() {
  const location = useLocation();
  const path = location.pathname;
  return <div className="fhbc-site"><Header/>{path === '/' ? <HomePage/> : <ContentPage path={path}/>}<Footer/></div>;
}
