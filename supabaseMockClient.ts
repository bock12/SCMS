import type { Profile, District, ChurchBranch, BranchServiceSchedule, MemberTransfer, Stream, ChatMessage, Ministry, MinistryJoinRequest, MinistryMember, CellGroup, CellMember, FinancialRecord, PrayerRequest, ChurchEvent, EventRegistration, PublicContactInquiry } from './types';
import { createBrowserMockFinanceStorage, createMockFinanceRpc, expandMockFinancePermissions } from './mockFinanceRpc';
import { validateOptionalCoordinatePair } from './branchLocationService';
import branchPastor1Portrait from './src/assets/images/leader_senior_pastor_1796661386879.jpg';
import branchPastor2Portrait from './src/assets/images/leader_executive_pastor_1796661388810.jpg';
import branchPastor3Portrait from './src/assets/images/leader_missions_director_1796661387088.jpg';
import branchPastor4Portrait from './src/assets/images/leader_nextgen_pastor_1796661388073.jpg';

// Storage keys
function createMockUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, character => {
    const random = Math.floor(Math.random() * 16);
    return (character === 'x' ? random : (random & 0x3) | 0x8).toString(16);
  });
}

const DB_STORAGE_KEY = 'faithconnect_db_v2';
const SESSION_STORAGE_KEY = 'faithconnect_auth_session_v2';
const USERS_STORAGE_KEY = 'faithconnect_auth_users_v2';

// Initial pre-seeded mock database
const initialDistricts: District[] = [
  { id: 'dist-1', name: 'Metropolitan Central District', region: 'East Coast', country: 'United States' },
  { id: 'dist-2', name: 'Pacific Coast District', region: 'West Coast', country: 'United States' },
  { id: 'dist-3', name: 'Great Lakes & Midwest District', region: 'Midwest', country: 'United States' }
];

const initialBranches: ChurchBranch[] = [
  {
    id: 'branch-1',
    district_id: 'dist-1',
    name: 'Grace Cathedral (Main Campus)',
    address: '120 Grace Way',
    city: 'New York',
    state: 'NY',
    phone: '+1 (212) 555-0140',
    email: 'gracecathedral@faithhealingbiblechurch.org',
    description: 'Headquarters worship sanctuary for Metropolitan Central District, hosting weekly corporate worship, midweek prayer, discipleship classes, and district gatherings.',
    image_url: null,
    gallery_images: [],
    pastor_name: 'Pastor Sarah Johnson',
    pastor_title: 'Senior Campus Pastor',
    pastor_bio: 'Shepherding Grace Cathedral with steadfast biblical teaching, prayerful leadership, and compassionate care for families across New York.',
    pastor_photo_url: branchPastor1Portrait,
    pastor_phone: '+1 (212) 555-0142',
    pastor_email: 'sarah.johnson@faithhealingbiblechurch.org',
    is_main_branch: true,
    latitude: 40.7128,
    longitude: -74.006
  },
  {
    id: 'branch-2',
    district_id: 'dist-1',
    name: 'Living Waters Sanctuary',
    address: '45 River Road',
    city: 'Philadelphia',
    state: 'PA',
    phone: '+1 (215) 555-0184',
    email: 'livingwaters@faithhealingbiblechurch.org',
    description: 'Warm neighborhood assembly in Philadelphia committed to family discipleship, evangelism, and Sunday celebration worship.',
    image_url: null,
    gallery_images: [],
    pastor_name: 'Pastor Daniel Brooks',
    pastor_title: 'Branch Pastor',
    pastor_bio: 'Dedicated to equipping households in Scripture, strengthening neighborhood fellowship, and welcoming first-time guests into church life.',
    pastor_photo_url: branchPastor2Portrait,
    pastor_phone: '+1 (215) 555-0186',
    pastor_email: 'daniel.brooks@faithhealingbiblechurch.org',
    is_main_branch: false,
    latitude: null,
    longitude: null
  },
  {
    id: 'branch-3',
    district_id: 'dist-2',
    name: 'New Hope Community Chapel',
    address: '880 Sunset Blvd',
    city: 'Los Angeles',
    state: 'CA',
    phone: '+1 (310) 555-0122',
    email: 'newhope@faithhealingbiblechurch.org',
    description: 'Pacific Coast fellowship hub anchored in Bible teaching, youth outreach, and compassionate city care.',
    image_url: null,
    gallery_images: [],
    pastor_name: 'Pastor Esther Okafor',
    pastor_title: 'Branch Pastor',
    pastor_bio: 'Passionate about intercessory prayer, young-adult discipleship, and building a welcoming spiritual home across Greater Los Angeles.',
    pastor_photo_url: branchPastor3Portrait,
    pastor_phone: '+1 (310) 555-0124',
    pastor_email: 'esther.okafor@faithhealingbiblechurch.org',
    is_main_branch: false,
    latitude: null,
    longitude: null
  },
  {
    id: 'branch-4',
    district_id: 'dist-3',
    name: 'Cornerstone Praise Center',
    address: '312 Michigan Ave',
    city: 'Chicago',
    state: 'IL',
    phone: '+1 (312) 555-0196',
    email: 'cornerstone@faithhealingbiblechurch.org',
    description: 'Midwest regional congregation uniting believers around Scripture teaching, prayer vigils, and community support.',
    image_url: null,
    gallery_images: [],
    pastor_name: 'Pastor Caleb Mensah',
    pastor_title: 'Branch Pastor',
    pastor_bio: 'Leading Chicago believers in expository preaching, family care, and practical community mercy ministry.',
    pastor_photo_url: branchPastor4Portrait,
    pastor_phone: '+1 (312) 555-0198',
    pastor_email: 'caleb.mensah@faithhealingbiblechurch.org',
    is_main_branch: false,
    latitude: null,
    longitude: null
  }
];

const initialBranchServiceSchedules: BranchServiceSchedule[] = [
  {
    id: 'sched-b1-sun',
    branch_id: 'branch-1',
    title: 'Sunday Celebration Service',
    service_type: 'sunday_service',
    day_of_week: 0,
    start_time: '09:00:00',
    end_time: '11:30:00',
    timezone: 'America/New_York',
    description: 'Corporate worship, Bible teaching, and communion on first Sundays.',
    is_active: true,
    is_public: true
  },
  {
    id: 'sched-b1-wed',
    branch_id: 'branch-1',
    title: 'Midweek Bible Study & Prayer',
    service_type: 'bible_study',
    day_of_week: 3,
    start_time: '18:30:00',
    end_time: '20:00:00',
    timezone: 'America/New_York',
    description: 'Verse-by-verse Scripture study and congregational intercession.',
    is_active: true,
    is_public: true
  },
  {
    id: 'sched-b2-sun',
    branch_id: 'branch-2',
    title: 'Sunday Morning Worship',
    service_type: 'sunday_service',
    day_of_week: 0,
    start_time: '09:30:00',
    end_time: '11:30:00',
    timezone: 'America/New_York',
    description: 'Family worship service and children’s Sunday School.',
    is_active: true,
    is_public: true
  },
  {
    id: 'sched-b3-sun',
    branch_id: 'branch-3',
    title: 'Sunday Worship Gathering',
    service_type: 'sunday_service',
    day_of_week: 0,
    start_time: '10:00:00',
    end_time: '12:00:00',
    timezone: 'America/Los_Angeles',
    description: 'Sunday worship, teaching, and fellowship hour.',
    is_active: true,
    is_public: true
  },
  {
    id: 'sched-b4-sun',
    branch_id: 'branch-4',
    title: 'Sunday Celebration & Word',
    service_type: 'sunday_service',
    day_of_week: 0,
    start_time: '09:30:00',
    end_time: '11:30:00',
    timezone: 'America/Chicago',
    description: 'Morning worship service and prayer ministry.',
    is_active: true,
    is_public: true
  }
];

const initialSystemRoles = [
  { id: 'mock-role-super-admin', name: 'super_admin', description: 'Church system administrator', is_system: true, is_active: true },
  { id: 'mock-role-admin', name: 'admin', description: 'Operations administrator (scoped to assigned branch, district, or church)', is_system: true, is_active: true },
  { id: 'mock-role-district-admin', name: 'district_admin', description: 'District administrator', is_system: true, is_active: true },
  { id: 'mock-role-pastor', name: 'pastor', description: 'Pastoral leadership', is_system: true, is_active: true },
  { id: 'mock-role-finance-officer', name: 'finance_officer', description: 'Finance operations', is_system: true, is_active: true },
  { id: 'mock-role-leader', name: 'leader', description: 'Ministry or group leader', is_system: true, is_active: true },
  { id: 'mock-role-worker', name: 'worker', description: 'Church worker', is_system: true, is_active: true },
  { id: 'mock-role-member', name: 'member', description: 'Church member', is_system: true, is_active: true },
  { id: 'mock-role-welfare-officer', name: 'welfare_officer', description: 'Authorized welfare case manager', is_system: true, is_active: true },
  { id: 'mock-role-communications-officer', name: 'communications_officer', description: 'Church communications and announcements manager', is_system: true, is_active: true }
];

const initialPermissions = [
  { id: 'mock-perm-view-members', key: 'view_members', module: 'members', description: 'View member directory records' },
  { id: 'mock-perm-manage-members', key: 'manage_members', module: 'members', description: 'Create and manage member records' },
  { id: 'mock-perm-member-transfers', key: 'manage_member_transfers', module: 'members', description: 'Approve and manage branch transfers' },
  { id: 'mock-perm-manage-roles', key: 'manage_roles', module: 'authorization', description: 'Manage role assignments' },
  { id: 'mock-perm-manage-branches', key: 'manage_branches', module: 'church', description: 'Manage districts and branches' },
  { id: 'mock-perm-manage-ministries', key: 'manage_ministries', module: 'ministries', description: 'Manage ministries and departments' },
  { id: 'mock-perm-view-finances', key: 'view_finances', module: 'finance', description: 'View financial information' },
  { id: 'mock-perm-manage-finances', key: 'manage_finances', module: 'finance', description: 'Create financial transactions' },
  { id: 'mock-perm-approve-finances', key: 'approve_finances', module: 'finance', description: 'Approve financial transactions' },
  { id: 'mock-perm-submit-requisitions', key: 'submit_requisitions', module: 'ministries', description: 'Submit department and ministry funding requisitions' },
  { id: 'mock-perm-approve-requisitions', key: 'approve_requisitions', module: 'finance', description: 'Approve or reject department and ministry requisitions' },
  { id: 'mock-perm-post-journals', key: 'post_journals', module: 'finance', description: 'Post accounting journal entries' },
  { id: 'mock-perm-manage-events', key: 'manage_events', module: 'events', description: 'Manage church events' },
  { id: 'mock-perm-submit-event-budgets', key: 'submit_event_budgets', module: 'events', description: 'Submit event budgets for approval and view own submissions' },
  { id: 'mock-perm-manage-attendance', key: 'manage_attendance', module: 'attendance', description: 'Manage attendance' },
  { id: 'mock-perm-manage-welfare', key: 'manage_welfare', module: 'welfare', description: 'Manage welfare cases' },
  { id: 'mock-perm-manage-notifications', key: 'manage_notifications', module: 'notifications', description: 'Create and publish church notifications' },
  { id: 'mock-perm-view-audit-logs', key: 'view_audit_logs', module: 'audit', description: 'View audit history' },
  { id: 'mock-perm-manage-resources', key: 'manage_resources', module: 'resources', description: 'Manage church resources' },
  { id: 'mock-perm-manage-surveys', key: 'manage_surveys', module: 'surveys', description: 'Manage event surveys' },
  { id: 'mock-perm-manage-streams', key: 'manage_streams', module: 'streaming', description: 'Manage live streams' },
  { id: 'mock-perm-view-events', key: 'view_events', module: 'events', description: 'View church events' },
  { id: 'mock-perm-view-attendance', key: 'view_attendance', module: 'attendance', description: 'View attendance records' },
  { id: 'mock-perm-view-resources', key: 'view_resources', module: 'resources', description: 'View published resources' },
  { id: 'mock-perm-view-streams', key: 'view_streams', module: 'streaming', description: 'View live streams' },
  { id: 'mock-perm-manage-stream-destinations', key: 'manage_stream_destinations', module: 'streaming', description: 'Configure broadcast destinations and rotate protected stream credential references' },
  { id: 'mock-perm-approve-stream-stage', key: 'approve_stream_stage', module: 'streaming', description: 'Approve, mute, or remove Raise-Hand speakers on the live broadcast stage' },
  { id: 'mock-perm-view-private-prayer-requests', key: 'view_private_prayer_requests', module: 'streaming', description: 'View and steward private member prayer requests submitted during broadcasts' },
  { id: 'mock-perm-view-leader-console', key: 'view_leader_console', module: 'ministries', description: 'Access the assigned ministry leader workspace' },
  { id: 'mock-perm-register-events', key: 'register_for_events', module: 'events', description: 'Register for events' },
  { id: 'mock-perm-stream-chat', key: 'send_stream_chat', module: 'streaming', description: 'Send stream chat messages' }
];

const initialRolePermissions = [
  ['super_admin', ['view_members','manage_members','manage_member_transfers','manage_roles','manage_branches','manage_ministries','manage_events','manage_attendance','manage_welfare','view_audit_logs']],
  ['admin', ['view_members','manage_members','manage_member_transfers','manage_roles','manage_branches','manage_ministries','manage_events','manage_attendance','manage_welfare','view_audit_logs']],
  ['district_admin', ['view_members','manage_members','manage_member_transfers','manage_roles','manage_branches','manage_ministries','manage_events','manage_attendance','manage_welfare']],
  ['pastor', ['view_members','manage_members','manage_ministries','manage_events','manage_attendance','manage_welfare']],
  ['leader', ['submit_requisitions']],
  ['pastor', ['submit_requisitions']],
  ['super_admin', ['approve_requisitions']],
  ['admin', ['approve_requisitions']],
  ['pastor', ['approve_requisitions']],
  ['finance_officer', ['approve_requisitions','manage_welfare']],
  ['super_admin', ['submit_event_budgets']],
  ['admin', ['submit_event_budgets']],
  ['district_admin', ['submit_event_budgets']],
  ['pastor', ['submit_event_budgets']],
  ['finance_officer', ['view_finances','manage_finances','approve_finances','post_journals']],
  ['super_admin', ['view_finances','manage_finances','approve_finances','post_journals']],
  ['admin', ['view_finances','manage_finances','approve_finances','post_journals']],
  ['pastor', ['view_finances']],
  ['super_admin', ['manage_resources','manage_surveys','manage_streams','manage_stream_destinations','approve_stream_stage','view_private_prayer_requests']],
  ['admin', ['manage_resources','manage_surveys','manage_streams','manage_stream_destinations','approve_stream_stage']],
  ['district_admin', ['manage_resources','manage_surveys','manage_streams']],
  ['pastor', ['manage_resources','manage_surveys','manage_streams','approve_stream_stage','view_private_prayer_requests']],
  ['super_admin', ['view_events','view_attendance','view_resources','view_streams','register_for_events','send_stream_chat']],
  ['admin', ['view_events','view_attendance','view_resources','view_streams','register_for_events','send_stream_chat']],
  ['district_admin', ['view_events','view_attendance','view_resources','view_streams','register_for_events','send_stream_chat']],
  ['pastor', ['view_events','view_attendance','view_resources','view_streams','register_for_events','send_stream_chat']],
  ['finance_officer', ['view_events','view_attendance','view_resources','view_streams','register_for_events','send_stream_chat']],
  ['leader', ['view_events','view_attendance','view_resources','view_streams','register_for_events','send_stream_chat']],
  ['worker', ['view_events','view_attendance','view_resources','view_streams','register_for_events','send_stream_chat']],
  ['leader', ['view_leader_console']],
  ['worker', ['view_leader_console']],
  ['member', ['view_events','view_resources','view_streams','register_for_events','send_stream_chat']],
  ['welfare_officer', ['manage_welfare','view_members']],
  ['communications_officer', ['manage_notifications']],
  ['super_admin', ['manage_notifications']],
  ['admin', ['manage_notifications']],
  ['pastor', ['manage_notifications']]
].flatMap(([roleName, permissionKeys]: any) => {
  const role = initialSystemRoles.find(item => item.name === roleName);
  return permissionKeys.map((key: string) => ({
    role_id: role?.id,
    permission_id: initialPermissions.find(permission => permission.key === key)?.id
  })).filter(link => link.role_id && link.permission_id);
});

const initialProfiles: Profile[] = [
  {
    id: 'usr-admin-1',
    auth_user_id: 'usr-admin-1',
    branch_id: 'branch-1',
    first_name: 'David',
    last_name: 'Miller',
    email: 'admin@faithconnect.church',
    phone: '+1 (555) 234-5678',
    gender: 'male',
    avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80',
    primary_role: 'super_admin',
    status: 'active',
    membership_status: 'active',
    membership_date: '2023-01-15',
    created_at: new Date(Date.now() - 365 * 86400000).toISOString(),
    is_baptized: true,
    baptism_date: '2018-10-05',
    baptized_by: 'Bishop Marcus Vance'
  },
  {
    id: 'usr-pastor-1',
    auth_user_id: 'usr-pastor-1',
    branch_id: 'branch-1',
    first_name: 'Sarah',
    last_name: 'Johnson',
    email: 'pastor@faithconnect.church',
    phone: '+1 (555) 345-6789',
    gender: 'female',
    avatar_url: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=200&q=80',
    primary_role: 'pastor',
    status: 'active',
    membership_status: 'active',
    membership_date: '2023-03-20',
    created_at: new Date(Date.now() - 200 * 86400000).toISOString(),
    is_baptized: true,
    baptism_date: '2019-04-20',
    baptized_by: 'Bishop Marcus Vance'
  },
  {
    id: 'usr-bishop-1',
    auth_user_id: 'usr-bishop-1',
    branch_id: 'branch-1',
    first_name: 'Michael',
    last_name: 'Thomas',
    email: 'bishop@faithconnect.church',
    phone: '+1 (555) 456-7890',
    gender: 'male',
    avatar_url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=200&q=80',
    primary_role: 'district_admin',
    status: 'active',
    membership_status: 'active',
    membership_date: '2023-05-10',
    created_at: new Date(Date.now() - 150 * 86400000).toISOString(),
    is_baptized: true,
    baptism_date: '2015-10-12',
    baptized_by: 'Apostle John Miller'
  },
  {
    id: 'usr-leader-1',
    auth_user_id: 'usr-leader-1',
    branch_id: 'branch-2',
    first_name: 'Hannah',
    last_name: 'Adams',
    email: 'worship@faithconnect.church',
    phone: '+1 (555) 567-8901',
    gender: 'female',
    avatar_url: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=200&q=80',
    primary_role: 'leader',
    status: 'active',
    membership_status: 'active',
    membership_date: '2023-06-01',
    created_at: new Date(Date.now() - 90 * 86400000).toISOString(),
    is_baptized: true,
    baptism_date: '2021-06-14',
    baptized_by: 'Rev. Sarah Johnson'
  },
  {
    id: 'usr-member-1',
    auth_user_id: 'usr-member-1',
    branch_id: 'branch-1',
    first_name: 'Grace',
    last_name: 'Campbell',
    email: 'member@faithconnect.church',
    phone: '+1 (555) 678-9012',
    gender: 'female',
    avatar_url: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=200&q=80',
    primary_role: 'member',
    status: 'active',
    membership_status: 'active',
    membership_date: '2023-08-12',
    created_at: new Date(Date.now() - 45 * 86400000).toISOString(),
    is_baptized: true,
    baptism_date: '2022-10-17',
    baptized_by: 'Rev. Sarah Johnson'
  },
  {
    id: 'mem-6',
    auth_user_id: null,
    branch_id: 'branch-2',
    first_name: 'Elijah',
    last_name: 'Wright',
    email: 'ewright@gmail.com',
    phone: '+1 (555) 789-0123',
    gender: 'male',
    avatar_url: 'https://picsum.photos/seed/elijah/200/200',
    primary_role: 'member',
    status: 'active',
    membership_status: 'active',
    membership_date: '2023-09-05',
    created_at: '2023-09-05T00:00:00.000Z',
    is_baptized: true,
    baptism_date: '2020-10-10',
    baptized_by: 'Rev. Sarah Johnson'
  },
  {
    id: 'mem-7',
    auth_user_id: null,
    branch_id: 'branch-3',
    first_name: 'Rebecca',
    last_name: 'Foster',
    email: 'rfoster@gmail.com',
    phone: '+1 (555) 890-1234',
    gender: 'female',
    avatar_url: 'https://picsum.photos/seed/rebecca/200/200',
    primary_role: 'member',
    status: 'active',
    membership_status: 'active',
    membership_date: '2023-10-18',
    created_at: '2023-10-18T00:00:00.000Z',
    is_baptized: true,
    baptism_date: '2023-10-22',
    baptized_by: 'Pastor David Miller'
  },
  {
    id: 'mem-8',
    auth_user_id: null,
    branch_id: 'branch-1',
    first_name: 'Samuel',
    last_name: 'Okonkwo',
    email: 'sokonkwo@gmail.com',
    phone: '+1 (555) 901-2345',
    gender: 'male',
    avatar_url: 'https://picsum.photos/seed/samuel/200/200',
    primary_role: 'member',
    status: 'active',
    membership_status: 'transferred',
    membership_date: '2023-11-01',
    created_at: '2023-11-01T00:00:00.000Z',
    is_baptized: true,
    baptism_date: '2021-10-28',
    baptized_by: 'Bishop Marcus Vance'
  },
  {
    id: 'mem-9',
    auth_user_id: null,
    branch_id: 'branch-4',
    first_name: 'Ruth',
    last_name: 'Martinez',
    email: 'rmartinez@gmail.com',
    phone: '+1 (555) 012-3456',
    gender: 'female',
    avatar_url: 'https://picsum.photos/seed/ruth/200/200',
    primary_role: 'member',
    status: 'active',
    membership_status: 'active',
    membership_date: '2024-01-08',
    created_at: '2024-01-08T00:00:00.000Z',
    is_baptized: false
  }
];

const initialTransfers: MemberTransfer[] = [
  {
    id: 'tr-1',
    member_id: 'mem-8',
    from_branch_id: 'branch-1',
    to_branch_id: 'branch-3',
    status: 'pending',
    requested_at: new Date(Date.now() - 3 * 86400000).toISOString(),
    request_date: new Date(Date.now() - 3 * 86400000).toISOString(),
    notes: 'Relocating to California for employment. Requesting membership transfer.'
  },
  {
    id: 'tr-2',
    member_id: 'usr-leader-1',
    from_branch_id: 'branch-1',
    to_branch_id: 'branch-2',
    status: 'approved',
    requested_at: new Date(Date.now() - 60 * 86400000).toISOString(),
    request_date: new Date(Date.now() - 60 * 86400000).toISOString(),
    notes: 'Transferred to lead worship ministry at Living Waters.'
  }
];

const initialStreams: Stream[] = [
  {
    id: 'stream-live-1',
    branch_id: 'branch-1',
    title: 'Sunday Morning Worship & Prophetic Word',
    description: 'Join us live for powerful praise, intercession, and uplifting message from Pastor Sarah.',
    platform: 'youtube',
    privacy: 'public',
    status: 'live',
    embed_url: 'https://www.youtube.com/embed/live_stream?channel=faithconnect',
    scheduled_start: new Date(Date.now() - 30 * 60000).toISOString(),
    view_count: 342
  },
  {
    id: 'stream-sch-1',
    branch_id: 'branch-1',
    title: 'Midweek Communion & Healing Service',
    description: 'An evening consecrated for deeper communion, prayer, and spiritual renewal.',
    platform: 'youtube',
    privacy: 'public',
    status: 'scheduled',
    embed_url: '',
    scheduled_start: new Date(Date.now() + 2 * 86400000).toISOString(),
    view_count: 0
  },
  {
    id: 'stream-sch-2',
    branch_id: 'branch-2',
    title: 'Kingdom Youth Fellowship Live',
    description: 'Empowering the next generation with contemporary worship, panel discussion, and community.',
    platform: 'facebook',
    privacy: 'members_only',
    status: 'scheduled',
    embed_url: '',
    scheduled_start: new Date(Date.now() + 5 * 86400000).toISOString(),
    view_count: 0
  },
  {
    id: 'stream-arch-1',
    branch_id: 'branch-1',
    title: 'Faith Over Fear: Walking in Divine Authority',
    description: 'Sermon archive from our Annual Believers Conference.',
    platform: 'youtube',
    privacy: 'public',
    status: 'archived',
    embed_url: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
    thumbnail_url: 'https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    scheduled_start: new Date(Date.now() - 7 * 86400000).toISOString(),
    view_count: 1250
  }
];

const initialMessages: ChatMessage[] = [
  {
    id: 'msg-1',
    stream_id: 'stream-live-1',
    user_id: 'usr-admin-1',
    message: 'Welcome everyone to today’s live broadcast! Let us know where you are tuning in from.',
    created_at: new Date(Date.now() - 25 * 60000).toISOString()
  },
  {
    id: 'msg-2',
    stream_id: 'stream-live-1',
    user_id: 'usr-member-1',
    message: 'Good morning church family! Tuning in from Philadelphia with my family. Blessed to be here! 🙏',
    created_at: new Date(Date.now() - 15 * 60000).toISOString()
  },
  {
    id: 'msg-3',
    stream_id: 'stream-live-1',
    user_id: 'usr-leader-1',
    message: 'Amen! The worship has been so anointed this morning!',
    created_at: new Date(Date.now() - 5 * 60000).toISOString()
  }
];

const initialMinistries: Ministry[] = [
  { 
    id: 'min-men-1', 
    name: 'Men of Honor Fellowship', 
    description: 'Empowering men to be spiritual leaders in their homes, church, and marketplace through brotherhood and discipleship.', 
    leader_name: 'David Miller', 
    leader_id: 'usr-admin-1',
    meeting_time: '2nd Saturday 8:00 AM', 
    member_count: 28, 
    category: 'Men',
    type: 'social_fellowship',
    roles_and_responsibilities: [
      'Men\'s Discipleship & Mentorship Lead',
      'Brotherhood Breakfast Coordinator',
      'Community Service & Workday Lead',
      'Fatherhood & Family Devotional Facilitator'
    ]
  },
  { 
    id: 'min-women-1', 
    name: 'Women of Grace Guild', 
    description: 'Fostering spiritual growth, heartfelt sisterhood, prayer partnerships, and compassionate community outreach.', 
    leader_name: 'Sarah Johnson', 
    leader_id: 'usr-pastor-1',
    meeting_time: '3rd Saturday 10:00 AM', 
    member_count: 38, 
    category: 'Women',
    type: 'social_fellowship',
    roles_and_responsibilities: [
      'Sisterhood Mentorship Coordinator',
      'Annual Women\'s Retreat Planning Lead',
      'Family Care & Meal Train Support',
      'Young Women Bible Study Leader'
    ]
  },
  { 
    id: 'min-1', 
    name: 'Voices of Grace Choir', 
    description: 'Leads the congregation into divine praise and worship in every service.', 
    leader_name: 'Hannah Adams', 
    leader_id: 'usr-leader-1',
    meeting_time: 'Thursdays 6:30 PM', 
    member_count: 24, 
    category: 'Worship',
    type: 'service_department',
    roles_and_responsibilities: [
      'Soprano / Alto / Tenor Section Leaders',
      'Communion & Special Soloist Leader',
      'Sunday Service Music Director',
      'Soundcheck & Vocals Coordinator'
    ]
  },
  { 
    id: 'min-2', 
    name: 'Kingdom Youth Fellowship', 
    description: 'Nurturing teen and young adult discipleship, fellowship, and campus outreach.', 
    leader_name: 'Samuel Okonkwo', 
    meeting_time: 'Saturdays 5:00 PM', 
    member_count: 42, 
    category: 'Youth',
    type: 'social_fellowship',
    roles_and_responsibilities: [
      'Campus Outreach Coordinator',
      'Acoustic Youth Worship Leader',
      'Small Group Facilitator',
      'Events & Retreats Planner'
    ]
  },
  { 
    id: 'min-3', 
    name: 'Ushers & Hospitality Guild', 
    description: 'Welcoming worshippers, sanctuary seating, communion logistics, and protocol.', 
    leader_name: 'Elijah Wright', 
    meeting_time: '1st Sunday 8:00 AM', 
    member_count: 18, 
    category: 'Hospitality',
    type: 'service_department',
    roles_and_responsibilities: [
      'Head Usher & Protocol Lead',
      'First-Time Visitor Welcome Liaison',
      'Sanctuary Seating & Collection Usher',
      'Communion Logistics Coordinator'
    ]
  },
  { 
    id: 'min-4', 
    name: 'Intercessory Prayer Ministry', 
    description: 'Fervent prayer and fasting coverage for families, leadership, and church growth.', 
    leader_name: 'Rebecca Foster', 
    meeting_time: 'Tuesdays 6:00 AM', 
    member_count: 15, 
    category: 'Prayer',
    type: 'service_department',
    roles_and_responsibilities: [
      'Morning Prayer Chain Leader',
      'Altar Call Intercessor',
      'Emergency Prayer Line Coordinator',
      'Fasting & Vigil Mobilizer'
    ]
  },
  { 
    id: 'min-5', 
    name: 'Media & Livestream Studio', 
    description: 'Audio engineering, camera operations, RTMP broadcasting, and visual media.', 
    leader_name: 'David Miller', 
    leader_id: 'usr-admin-1',
    meeting_time: 'Sundays 7:30 AM', 
    member_count: 10, 
    category: 'Production',
    type: 'service_department',
    roles_and_responsibilities: [
      'Main Camera Operator',
      'OBS / Live Broadcast Engineer',
      'ProPresenter Slide Operator',
      'Sound Mixing & Microphones Tech'
    ]
  },
  { 
    id: 'min-6', 
    name: 'FaithKids Children Ministry', 
    description: 'Age-graded scripture lessons, songs, and activities for infants through age 12.', 
    leader_name: 'Ruth Martinez', 
    meeting_time: 'Sundays 9:30 AM', 
    member_count: 35, 
    category: 'Children',
    type: 'social_fellowship',
    roles_and_responsibilities: [
      'Children Sunday School Teacher',
      'Nursery Care Attendant',
      'Junior Choir & Drama Director',
      'Child Safety & Check-in Coordinator'
    ]
  }
];

const initialMinistryMembers: MinistryMember[] = [
  {
    id: 'mm-seed-men-leader',
    ministry_id: 'min-men-1',
    member_id: 'usr-admin-1',
    role_title: 'Department Leader',
    duty: 'Men of Honor Fellowship Leadership & Discipleship Oversight',
    status: 'active',
    joined_at: new Date(Date.now() - 300 * 86400000).toISOString(),
    created_by: 'usr-admin-1'
  },
  {
    id: 'mm-seed-women-leader',
    ministry_id: 'min-women-1',
    member_id: 'usr-pastor-1',
    role_title: 'Department Leader',
    duty: 'Women of Grace Guild Leadership & Pastoral Oversight',
    status: 'active',
    joined_at: new Date(Date.now() - 280 * 86400000).toISOString(),
    created_by: 'usr-admin-1'
  },
  {
    id: 'mm-seed-choir-leader',
    ministry_id: 'min-1',
    member_id: 'usr-leader-1',
    role_title: 'Department Leader',
    duty: 'Choir Director & Worship Vocals Oversight',
    status: 'active',
    joined_at: new Date(Date.now() - 240 * 86400000).toISOString(),
    created_by: 'usr-admin-1'
  },
  {
    id: 'mm-seed-choir-member-1',
    ministry_id: 'min-1',
    member_id: 'usr-member-1',
    role_title: 'Soprano Lead',
    duty: 'Sunday Celebration Worship & Thursday Rehearsal Vocals',
    status: 'active',
    joined_at: new Date(Date.now() - 120 * 86400000).toISOString(),
    created_by: 'usr-leader-1'
  },
  {
    id: 'mm-seed-youth-leader',
    ministry_id: 'min-2',
    member_id: 'mem-8',
    role_title: 'Department Leader',
    duty: 'Kingdom Youth Fellowship Leadership',
    status: 'active',
    joined_at: new Date(Date.now() - 220 * 86400000).toISOString(),
    created_by: 'usr-admin-1'
  },
  {
    id: 'mm-seed-ushers-leader',
    ministry_id: 'min-3',
    member_id: 'mem-6',
    role_title: 'Department Leader',
    duty: 'Head Usher & Sanctuary Protocol Oversight',
    status: 'active',
    joined_at: new Date(Date.now() - 210 * 86400000).toISOString(),
    created_by: 'usr-admin-1'
  },
  {
    id: 'mm-seed-prayer-leader',
    ministry_id: 'min-4',
    member_id: 'mem-7',
    role_title: 'Department Leader',
    duty: 'Intercessory Prayer Coordination',
    status: 'active',
    joined_at: new Date(Date.now() - 200 * 86400000).toISOString(),
    created_by: 'usr-admin-1'
  },
  {
    id: 'mm-seed-media-leader',
    ministry_id: 'min-5',
    member_id: 'usr-admin-1',
    role_title: 'Department Leader',
    duty: 'Media & Livestream Studio Technical Direction',
    status: 'active',
    joined_at: new Date(Date.now() - 250 * 86400000).toISOString(),
    created_by: 'usr-admin-1'
  },
  {
    id: 'mm-seed-kids-leader',
    ministry_id: 'min-6',
    member_id: 'mem-9',
    role_title: 'Department Leader',
    duty: 'FaithKids Children Ministry Oversight',
    status: 'active',
    joined_at: new Date(Date.now() - 190 * 86400000).toISOString(),
    created_by: 'usr-admin-1'
  }
];

const initialJoinRequests: MinistryJoinRequest[] = [
  {
    id: 'mjr-seed-1',
    ministry_id: 'min-5',
    ministry_name: 'Media & Livestream Studio',
    member_id: 'mem-6',
    applicant_name: 'Elijah Wright',
    applicant_email: 'ewright@gmail.com',
    applicant_phone: '+1 (555) 789-0123',
    preferred_roles: ['Main Camera Operator', 'ProPresenter Slide Operator'],
    availability: 'Sundays (1st & 2nd Service) and Saturday morning setups',
    note: 'I have 2 years of experience running livestream slides and camera tripods at Living Waters.',
    status: 'pending',
    created_at: new Date(Date.now() - 3600000 * 18).toISOString()
  },
  {
    id: 'mjr-seed-2',
    ministry_id: 'min-1',
    ministry_name: 'Voices of Grace Choir',
    member_id: 'mem-7',
    applicant_name: 'Rebecca Foster',
    applicant_email: 'rfoster@gmail.com',
    applicant_phone: '+1 (555) 890-1234',
    preferred_roles: ['Soprano / Alto / Tenor Section Leaders'],
    availability: 'Thursdays 6:30 PM rehearsals & Sunday morning worship',
    note: 'Sang alto in campus worship fellowship and eager to join Voices of Grace Choir.',
    status: 'pending',
    created_at: new Date(Date.now() - 3600000 * 30).toISOString()
  }
];

const initialCells: CellGroup[] = [
  {
    id: 'cell-1',
    branch_id: 'branch-1',
    name: 'Midtown Faith Cell',
    description: 'Weekly neighborhood Bible fellowship, prayer care, and hospitality gathering for Manhattan central members.',
    location: 'Midtown Community Room, 4th Ave',
    meeting_day: 'Wednesdays',
    meeting_time: '6:30 PM',
    leader_id: 'usr-pastor-1',
    status: 'active',
    created_at: new Date(Date.now() - 180 * 86400000).toISOString(),
    updated_at: new Date(Date.now() - 30 * 86400000).toISOString()
  },
  {
    id: 'cell-2',
    branch_id: 'branch-2',
    name: 'Brooklyn Living Hope Cell',
    description: 'Home fellowship group focused on discipleship, midweek prayer, and family support across Brooklyn.',
    location: 'Park Slope Fellowship Home',
    meeting_day: 'Thursdays',
    meeting_time: '7:00 PM',
    leader_id: 'usr-leader-1',
    status: 'active',
    created_at: new Date(Date.now() - 140 * 86400000).toISOString(),
    updated_at: new Date(Date.now() - 20 * 86400000).toISOString()
  }
];

const initialCellMembers: CellMember[] = [
  {
    id: 'cm-seed-1',
    cell_id: 'cell-1',
    member_id: 'usr-pastor-1',
    branch_id: 'branch-1',
    role: 'leader',
    joined_at: new Date(Date.now() - 180 * 86400000).toISOString().slice(0, 10),
    status: 'active',
    created_at: new Date(Date.now() - 180 * 86400000).toISOString()
  },
  {
    id: 'cm-seed-2',
    cell_id: 'cell-1',
    member_id: 'usr-member-1',
    branch_id: 'branch-1',
    role: 'member',
    joined_at: new Date(Date.now() - 120 * 86400000).toISOString().slice(0, 10),
    status: 'active',
    created_at: new Date(Date.now() - 120 * 86400000).toISOString()
  },
  {
    id: 'cm-seed-3',
    cell_id: 'cell-2',
    member_id: 'usr-leader-1',
    branch_id: 'branch-2',
    role: 'leader',
    joined_at: new Date(Date.now() - 140 * 86400000).toISOString().slice(0, 10),
    status: 'active',
    created_at: new Date(Date.now() - 140 * 86400000).toISOString()
  },
  {
    id: 'cm-seed-4',
    cell_id: 'cell-2',
    member_id: 'mem-6',
    branch_id: 'branch-2',
    role: 'assistant_leader',
    joined_at: new Date(Date.now() - 100 * 86400000).toISOString().slice(0, 10),
    status: 'active',
    created_at: new Date(Date.now() - 100 * 86400000).toISOString()
  }
];

const initialFinancials: FinancialRecord[] = [
  { id: 'fin-1', contributor_name: 'David Miller', category: 'tithe', amount: 500, date: new Date(Date.now() - 2 * 86400000).toISOString(), payment_method: 'card', notes: 'Monthly Tithe' },
  { id: 'fin-2', contributor_name: 'Sarah Johnson', category: 'tithe', amount: 450, date: new Date(Date.now() - 3 * 86400000).toISOString(), payment_method: 'bank_transfer', notes: 'Pastoral Tithe' },
  { id: 'fin-3', contributor_name: 'Grace Campbell', category: 'offering', amount: 80, date: new Date(Date.now() - 3 * 86400000).toISOString(), payment_method: 'card', notes: 'Sunday Celebration Offering' },
  { id: 'fin-4', contributor_name: 'Anonymous Partner', category: 'building_fund', amount: 1200, date: new Date(Date.now() - 5 * 86400000).toISOString(), payment_method: 'bank_transfer', notes: 'Sanctuary Renovation Pledge' },
  { id: 'fin-5', contributor_name: 'Hannah Adams', category: 'thanksgiving', amount: 150, date: new Date(Date.now() - 6 * 86400000).toISOString(), payment_method: 'mobile_money', notes: 'Birthday Thanksgiving Offering' },
  { id: 'fin-6', contributor_name: 'Elijah Wright', category: 'missions', amount: 200, date: new Date(Date.now() - 8 * 86400000).toISOString(), payment_method: 'cash', notes: 'Community Outreach & Food Pantry' }
];

const initialPrayers: PrayerRequest[] = [
  { id: 'pray-1', member_name: 'Grace Campbell', request: 'Please pray for my mother as she recovers from hip surgery, and for wisdom for the medical team.', date: new Date(Date.now() - 86400000).toISOString(), is_anonymous: false, prayed_count: 24 },
  { id: 'pray-2', member_name: 'Sister in Faith', request: 'Believing the Lord for guidance and breakthrough in an upcoming career advancement interview.', date: new Date(Date.now() - 2 * 86400000).toISOString(), is_anonymous: true, prayed_count: 31 },
  { id: 'pray-3', member_name: 'Samuel Okonkwo', request: 'Giving glory to God for a new job opportunity and safe relocation to our new home!', date: new Date(Date.now() - 4 * 86400000).toISOString(), is_anonymous: false, prayed_count: 42 }
];

const initialEvents: ChurchEvent[] = [
  {
    id: 'evt-1',
    event_level: 'branch',
    district_id: 'dist-1',
    branch_id: 'branch-1',
    title: 'Sunday Glorious Worship & Divine Anointing Service',
    description: 'Join Grace Cathedral for an anointed atmosphere of vibrant praise, prophetic prayer, communion, and dynamic preaching by Pastor Sarah Johnson.',
    category: 'Worship Service',
    start_time: new Date(Date.now() + 2 * 86400000).toISOString().split('T')[0] + 'T09:00:00',
    end_time: new Date(Date.now() + 2 * 86400000).toISOString().split('T')[0] + 'T11:30:00',
    location: 'Grace Cathedral Main Sanctuary',
    is_virtual: true,
    virtual_link: '/portal/streaming',
    featured_image: 'https://images.unsplash.com/photo-1510525009512-ad7fc13eefab?auto=format&fit=crop&w=1200&q=80',
    organizer_name: 'Grace Cathedral Pastoral Team',
    target_audience: 'All Congregation',
    registration_required: false,
    max_attendees: 500,
    registered_count: 240,
    status: 'upcoming',
    recurrence: 'weekly',
    recurrence_pattern: 'Every Sunday at 9:00 AM (Main Sanctuary)',
    recurring_funding_allowance: 15000,
    account_number: 'EVT-ACC-2026-001',
    account_balance: 18500
  },
  {
    id: 'evt-2',
    event_level: 'church',
    district_id: null,
    branch_id: 'branch-1',
    title: 'Annual Believers Prophetic Conference 2026',
    description: '3 Days of apostolic empowerment, deep scriptural revelation, guest worship ministers, and leadership workshops. Theme: "Walking in Greater Glory".',
    category: 'Conference',
    start_time: new Date(Date.now() + 12 * 86400000).toISOString().split('T')[0] + 'T18:00:00',
    end_time: new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0] + 'T21:00:00',
    location: 'Grace Cathedral Convention Hall & Main Sanctuary',
    is_virtual: true,
    virtual_link: 'https://live.faithconnect.church/conference',
    featured_image: 'https://images.unsplash.com/photo-1475721027785-f74eccf877e2?auto=format&fit=crop&w=1200&q=80',
    organizer_name: 'General Overseer & Central Apostolic Council',
    target_audience: 'All Congregation',
    registration_required: true,
    max_attendees: 350,
    registered_count: 182,
    status: 'upcoming',
    recurrence: 'yearly',
    recurrence_pattern: 'Annual Flagship Spiritual Convention',
    recurring_funding_allowance: 45000,
    account_number: 'EVT-ACC-2026-002',
    account_balance: 34200
  },
  {
    id: 'evt-3',
    event_level: 'branch',
    district_id: 'dist-1',
    branch_id: 'branch-1',
    title: 'Men of Honor Brotherhood Fellowship Breakfast',
    description: 'A monthly gathering for all men in the church. Join us for hearty fellowship, spiritual mentorship, fatherhood Q&A, and delicious hot breakfast.',
    category: 'Fellowship & Social',
    start_time: new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0] + 'T08:00:00',
    end_time: new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0] + 'T10:30:00',
    location: 'Grace Hall Dining Room',
    is_virtual: false,
    featured_image: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1200&q=80',
    organizer_name: 'Men of Honor Fellowship',
    target_audience: 'Men',
    registration_required: true,
    max_attendees: 60,
    registered_count: 34,
    status: 'upcoming',
    recurrence: 'monthly',
    recurrence_pattern: '1st Saturday of Every Month at 8:00 AM',
    recurring_funding_allowance: 5000,
    account_number: 'EVT-ACC-2026-003',
    account_balance: 4800
  },
  {
    id: 'evt-4',
    event_level: 'district',
    district_id: 'dist-1',
    branch_id: 'branch-1',
    title: 'District Quarterly Combined Worship & Youth Awakening',
    description: 'Metropolitan Central District quarterly combined gathering bringing all district branches together for corporate worship, live teaching, and youth fellowship.',
    category: 'Youth Event',
    start_time: new Date(Date.now() + 15 * 86400000).toISOString().split('T')[0] + 'T18:30:00',
    end_time: new Date(Date.now() + 15 * 86400000).toISOString().split('T')[0] + 'T21:00:00',
    location: 'Grace Youth Auditorium',
    is_virtual: false,
    featured_image: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=1200&q=80',
    organizer_name: 'Metropolitan Central District Council',
    target_audience: 'Youth & Teens',
    registration_required: false,
    max_attendees: 120,
    registered_count: 65,
    status: 'upcoming',
    recurrence: 'quarterly',
    recurrence_pattern: 'Quarterly District Combined Program',
    recurring_funding_allowance: 10000,
    account_number: 'EVT-ACC-2026-004',
    account_balance: 8900
  },
  {
    id: 'evt-5',
    event_level: 'branch',
    district_id: 'dist-1',
    branch_id: 'branch-1',
    title: 'Community Thanksgiving Food & Clothing Outreach',
    description: 'Mobilizing our church family to distribute food boxes, warm winter clothing, and prayer support to 250 local families in need.',
    category: 'Community Outreach',
    start_time: new Date(Date.now() + 20 * 86400000).toISOString().split('T')[0] + 'T10:00:00',
    end_time: new Date(Date.now() + 20 * 86400000).toISOString().split('T')[0] + 'T14:00:00',
    location: 'Grace Cathedral Grounds & Parking Plaza',
    is_virtual: false,
    featured_image: 'https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?auto=format&fit=crop&w=1200&q=80',
    organizer_name: 'Ushers & Hospitality Guild',
    target_audience: 'All Congregation',
    registration_required: true,
    max_attendees: 80,
    registered_count: 45,
    status: 'upcoming'
  },
  {
    id: 'evt-6',
    event_level: 'branch',
    district_id: 'dist-1',
    branch_id: 'branch-1',
    title: 'Midweek Communion & Prayer Warfare Vigil',
    description: 'Midweek spiritual refreshment, corporate intercessory prayer for families and sick congregants, followed by holy communion.',
    category: 'Prayer & Fasting',
    start_time: new Date(Date.now() + 5 * 86400000).toISOString().split('T')[0] + 'T19:00:00',
    end_time: new Date(Date.now() + 5 * 86400000).toISOString().split('T')[0] + 'T20:30:00',
    location: 'Grace Cathedral Sanctuary',
    is_virtual: true,
    virtual_link: '/portal/streaming',
    featured_image: 'https://images.unsplash.com/photo-1544427920-c49ccfb85579?auto=format&fit=crop&w=1200&q=80',
    organizer_name: 'Intercessory Prayer Ministry',
    target_audience: 'All Congregation',
    registration_required: false,
    max_attendees: 300,
    registered_count: 110,
    status: 'upcoming'
  }
];

const initialEventRegistrations: EventRegistration[] = [
  {
    id: 'reg-1',
    event_id: 'evt-2',
    user_id: 'usr-member-1',
    member_id: 'usr-member-1',
    member_name: 'Grace Campbell',
    email: 'member@faithconnect.church',
    phone: '+1 (555) 678-9012',
    registered_at: new Date(Date.now() - 2 * 86400000).toISOString(),
    status: 'confirmed'
  },
  {
    id: 'reg-2',
    event_id: 'evt-2',
    user_id: 'usr-leader-1',
    member_id: 'usr-leader-1',
    member_name: 'Hannah Adams',
    email: 'worship@faithconnect.church',
    phone: '+1 (555) 567-8901',
    registered_at: new Date(Date.now() - 3 * 86400000).toISOString(),
    status: 'confirmed'
  },
  {
    id: 'reg-3',
    event_id: 'evt-3',
    user_id: 'usr-admin-1',
    member_id: 'usr-admin-1',
    member_name: 'David Miller',
    email: 'admin@faithconnect.church',
    phone: '+1 (555) 234-5678',
    registered_at: new Date(Date.now() - 1 * 86400000).toISOString(),
    status: 'confirmed'
  }
];

const initialContactInquiries: PublicContactInquiry[] = [
  {
    id: 'inq-1',
    reference_code: 'FHBC-261201A',
    full_name: 'Miriam Sesay',
    email: 'miriam.sesay@example.com',
    phone: '+1 (212) 555-0191',
    category: 'first_visit',
    confidentiality_tier: 'standard',
    branch_id: 'branch-1',
    branch_name: 'Grace Cathedral (Main Campus)',
    subject: 'Planning our Sunday family visit',
    message: 'Hello church family, my spouse and two children are visiting New York this Sunday and would love to attend the 9:30 AM worship service. Could someone let us know about children’s ministry check-in?',
    status: 'new',
    assigned_to_profile_id: null,
    assigned_to_name: null,
    staff_notes: null,
    response_summary: null,
    responded_at: null,
    responded_by_profile_id: null,
    responded_by_name: null,
    created_at: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
    updated_at: new Date(Date.now() - 3 * 3600 * 1000).toISOString()
  },
  {
    id: 'inq-2',
    reference_code: 'FHBC-261130B',
    full_name: 'Benjamin Koroma',
    email: 'b.koroma@example.com',
    phone: '+1 (215) 555-0163',
    category: 'prayer',
    confidentiality_tier: 'pastoral_confidential',
    branch_id: 'branch-2',
    branch_name: 'Living Waters Sanctuary',
    subject: 'Prayer support for upcoming surgery',
    message: 'Requesting the pastoral team at Living Waters Sanctuary to stand with our family in prayer ahead of my father’s medical procedure this Thursday morning.',
    status: 'in_progress',
    assigned_to_profile_id: 'usr-pastor-1',
    assigned_to_name: 'Sarah Johnson',
    staff_notes: 'Shared with Thursday morning intercessory team; branch pastor scheduled a call.',
    response_summary: null,
    responded_at: null,
    responded_by_profile_id: null,
    responded_by_name: null,
    created_at: new Date(Date.now() - 28 * 3600 * 1000).toISOString(),
    updated_at: new Date(Date.now() - 10 * 3600 * 1000).toISOString()
  },
  {
    id: 'inq-3',
    reference_code: 'FHBC-261128C',
    full_name: 'Rebecca Boateng',
    email: 'rebecca.boateng@example.com',
    phone: null,
    category: 'membership',
    confidentiality_tier: 'standard',
    branch_id: null,
    branch_name: null,
    subject: 'Water baptism and new members class',
    message: 'I have been worshipping online for the past few months and would like information on the next New Believers & Membership Foundation class schedule.',
    status: 'responded',
    assigned_to_profile_id: 'usr-admin-1',
    assigned_to_name: 'David Miller',
    staff_notes: 'Sent foundation class dates and Grace Cathedral campus welcome guide.',
    response_summary: 'Replied by email with upcoming December Foundation Class registration details.',
    responded_at: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
    responded_by_profile_id: 'usr-admin-1',
    responded_by_name: 'David Miller',
    created_at: new Date(Date.now() - 72 * 3600 * 1000).toISOString(),
    updated_at: new Date(Date.now() - 48 * 3600 * 1000).toISOString()
  }
];

const initialPublicDonations = [
  {
    id: 'pub-giv-1',
    receipt_code: 'FHBC-GIV-261201',
    donor_name: 'John Doe',
    donor_email: 'john.doe@example.com',
    donor_phone: null,
    amount: 50,
    currency_code: 'USD',
    fund_name: 'Sunday Offering',
    payment_method: 'card',
    payment_reference: 'GIV-CHK-101',
    branch_id: 'branch-1',
    is_public_recognition: true,
    note: null,
    status: 'recorded',
    created_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString()
  },
  {
    id: 'pub-giv-2',
    receipt_code: 'FHBC-GIV-261202',
    donor_name: 'Mary Kamara',
    donor_email: 'mary.kamara@example.com',
    donor_phone: null,
    amount: 25,
    currency_code: 'USD',
    fund_name: 'Tithe',
    payment_method: 'mobile_money',
    payment_reference: 'MM-90412',
    branch_id: 'branch-1',
    is_public_recognition: true,
    note: null,
    status: 'recorded',
    created_at: new Date(Date.now() - 5 * 3600 * 1000).toISOString()
  },
  {
    id: 'pub-giv-3',
    receipt_code: 'FHBC-GIV-261203',
    donor_name: 'Thomas S.',
    donor_email: 'thomas.s@example.com',
    donor_phone: null,
    amount: 100,
    currency_code: 'USD',
    fund_name: 'Building & Sanctuary Expansion',
    payment_method: 'bank_transfer',
    payment_reference: 'TRX-88410',
    branch_id: 'branch-2',
    is_public_recognition: true,
    note: null,
    status: 'recorded',
    created_at: new Date(Date.now() - 12 * 3600 * 1000).toISOString()
  },
  {
    id: 'pub-giv-4',
    receipt_code: 'FHBC-GIV-261204',
    donor_name: 'Alice Sesay',
    donor_email: 'alice.sesay@example.com',
    donor_phone: null,
    amount: 25,
    currency_code: 'USD',
    fund_name: 'Global Missions & Evangelism',
    payment_method: 'card',
    payment_reference: 'GIV-CHK-104',
    branch_id: null,
    is_public_recognition: true,
    note: null,
    status: 'recorded',
    created_at: new Date(Date.now() - 24 * 3600 * 1000).toISOString()
  },
  {
    id: 'pub-giv-5',
    receipt_code: 'FHBC-GIV-261205',
    donor_name: 'Robert Brown',
    donor_email: 'robert.brown@example.com',
    donor_phone: null,
    amount: 50,
    currency_code: 'USD',
    fund_name: 'Sunday Offering',
    payment_method: 'card',
    payment_reference: 'GIV-CHK-105',
    branch_id: 'branch-3',
    is_public_recognition: true,
    note: null,
    status: 'recorded',
    created_at: new Date(Date.now() - 36 * 3600 * 1000).toISOString()
  }
];

const initialNewsViews: Array<{ news_id: string; views_count: number; updated_at: string }> = [
  { news_id: 'starter-news-1', views_count: 1240, updated_at: new Date().toISOString() },
  { news_id: 'starter-news-2', views_count: 856, updated_at: new Date().toISOString() },
  { news_id: 'starter-news-3', views_count: 742, updated_at: new Date().toISOString() },
  { news_id: 'starter-news-4', views_count: 693, updated_at: new Date().toISOString() },
  { news_id: 'starter-news-5', views_count: 518, updated_at: new Date().toISOString() },
  { news_id: 'starter-news-6', views_count: 429, updated_at: new Date().toISOString() }
];

function sanitizeProfileRecord(rawProfile: any): Profile {
  const {
    temporary_password: _tp,
    login_email: _le,
    has_login_credentials: _hlc,
    setup_token: _st,
    setup_token_expires_at: _ste,
    password: _pw,
    ...rest
  } = rawProfile || {};

  const isCanonicalProfile = 'portal_access_status' in rest || 'record_status' in rest;
  const membershipStatus = rest.membership_status || 'active';
  return {
    ...rest,
    email: (rest.email || '').trim().toLowerCase(),
    phone: rest.phone || '',
    auth_user_id: rest.auth_user_id !== undefined ? (rest.auth_user_id || null) : null,
    ...(!isCanonicalProfile ? { status: rest.status || 'active' } : {}),
    membership_status: membershipStatus,
    record_status: membershipStatus === 'archived' ? 'archived' : 'active',
    membership_date: rest.membership_date || (rest.created_at ? String(rest.created_at).slice(0, 10) : new Date().toISOString().slice(0, 10))
  } as Profile;
}

export function recordMockMemberAuditLog(params: {
  actorProfileId?: string | null;
  action: string;
  entityId: string;
  branchId?: string | null;
  details: Record<string, any>;
}): void {
  localDb = loadLocalDatabase();
  localDb.audit_logs = [
    ...(localDb.audit_logs || []),
    {
      id: createMockUuid(),
      actor_profile_id: params.actorProfileId ?? null,
      action: params.action,
      entity_type: 'member_profile',
      entity_id: params.entityId,
      branch_id: params.branchId ?? null,
      details: params.details,
      created_at: new Date().toISOString()
    }
  ];
  saveLocalDatabase(localDb);
}

function getStoredUsersRaw(): Record<string, { id: string; email: string; password?: string; setup_token?: string; setup_token_expires_at?: string; user_metadata?: any }> {
  const defaultUsers: Record<string, any> = {
    'admin@faithconnect.church': {
      id: 'usr-admin-1', email: 'admin@faithconnect.church', password: 'password123',
      user_metadata: { first_name: 'David', last_name: 'Miller' }
    },
    'pastor@faithconnect.church': {
      id: 'usr-pastor-1', email: 'pastor@faithconnect.church', password: 'password123',
      user_metadata: { first_name: 'Sarah', last_name: 'Johnson' }
    },
    'bishop@faithconnect.church': {
      id: 'usr-bishop-1', email: 'bishop@faithconnect.church', password: 'password123',
      user_metadata: { first_name: 'Michael', last_name: 'Thomas' }
    },
    'worship@faithconnect.church': {
      id: 'usr-leader-1', email: 'worship@faithconnect.church', password: 'password123',
      user_metadata: { first_name: 'Hannah', last_name: 'Adams' }
    },
    'member@faithconnect.church': {
      id: 'usr-member-1', email: 'member@faithconnect.church', password: 'password123',
      user_metadata: { first_name: 'Grace', last_name: 'Campbell' }
    },
    'churchadmin@faithconnect.church': {
      id: 'usr-role-admin-1', email: 'churchadmin@faithconnect.church', password: 'password123',
      user_metadata: { first_name: 'Daniel', last_name: 'Williams', primary_role: 'admin' }
    },
    'finance@faithconnect.church': {
      id: 'usr-finance-1', email: 'finance@faithconnect.church', password: 'password123',
      user_metadata: { first_name: 'Esther', last_name: 'Kamara', primary_role: 'finance_officer' }
    },
    'worker@faithconnect.church': {
      id: 'usr-worker-1', email: 'worker@faithconnect.church', password: 'password123',
      user_metadata: { first_name: 'Joseph', last_name: 'Conteh', primary_role: 'worker' }
    }
  };

  let storedUsers: Record<string, any> = {};
  try {
    const raw = localStorage.getItem(USERS_STORAGE_KEY);
    if (raw) storedUsers = JSON.parse(raw);
  } catch (e) {
    console.warn('Could not read mock auth users; restoring development seed accounts.', e);
  }

  // Merge missing development accounts without overwriting user-created accounts,
  // changed passwords, or invitation/setup state for existing accounts.
  let changed = false;
  for (const [email, account] of Object.entries(defaultUsers)) {
    if (!storedUsers[email]) {
      storedUsers[email] = account;
      changed = true;
    }
  }
  // One-time repair for the reserved development demo accounts. Older browser
  // stores may contain stale passwords from previous demo seeds; align these
  // known demo identities with the documented development password once.
  const demoCredentialVersionKey = 'faithconnect_demo_credentials_version';
  if (localStorage.getItem(demoCredentialVersionKey) !== '2') {
    for (const [email, account] of Object.entries(defaultUsers)) {
      const existing = storedUsers[email];
      if (!existing) continue;
      storedUsers[email] = {
        ...existing,
        password: account.password,
        setup_token: undefined
      };
      changed = true;
    }
    localStorage.setItem(demoCredentialVersionKey, '2');
  }

  if (changed || !localStorage.getItem(USERS_STORAGE_KEY)) {
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(storedUsers));
  }
  return storedUsers;
}

function migrateUnifiedDirectoryData(parsed: any): { db: any; changed: boolean } {
  let changed = false;
  const profilesList: any[] = Array.isArray(parsed.profiles) ? [...parsed.profiles] : [];
  const legacyMembers: any[] = Array.isArray(parsed.members) ? parsed.members : [];
  const legacyMemberIdToProfileId = new Map<string, string>([
    ['mem-1', 'usr-admin-1'],
    ['mem-2', 'usr-pastor-1'],
    ['mem-3', 'usr-bishop-1'],
    ['mem-4', 'usr-leader-1'],
    ['mem-5', 'usr-member-1']
  ]);

  const storedUsers = getStoredUsersRaw();
  const authUsersById = new Map<string, any>(Object.values(storedUsers).map((u: any) => [u.id, u]));

  if (legacyMembers.length > 0) {
    changed = true;
    for (const member of legacyMembers) {
      if (member.profile_id) {
        legacyMemberIdToProfileId.set(member.id, member.profile_id);
        const idx = profilesList.findIndex(p => p.id === member.profile_id);
        if (idx >= 0) {
          const existing = profilesList[idx];
          profilesList[idx] = {
            ...existing,
            gender: existing.gender || member.gender || 'other',
            membership_status: existing.membership_status || member.status || 'active',
            membership_date: existing.membership_date || member.membership_date,
            phone: existing.phone || member.phone || '',
            avatar_url: existing.avatar_url || member.avatar_url,
            is_baptized: existing.is_baptized ?? member.is_baptized,
            baptism_date: existing.baptism_date || member.baptism_date,
            baptized_by: existing.baptized_by || member.baptized_by,
            date_of_birth: existing.date_of_birth || member.date_of_birth,
            marital_status: existing.marital_status || member.marital_status,
            marriage_date: existing.marriage_date || member.marriage_date
          };
        }
      } else {
        legacyMemberIdToProfileId.set(member.id, member.id);
        if (!profilesList.some(p => p.id === member.id)) {
          profilesList.push({
            id: member.id,
            auth_user_id: null,
            branch_id: member.branch_id || 'branch-1',
            first_name: member.first_name,
            last_name: member.last_name,
            email: member.email || '',
            phone: member.phone || '',
            gender: member.gender || 'other',
            avatar_url: member.avatar_url || '',
            primary_role: 'member',
            status: 'active',
            membership_status: member.status || 'active',
            membership_date: member.membership_date || new Date().toISOString().slice(0, 10),
            created_at: member.created_at || (member.membership_date ? `${member.membership_date}T00:00:00.000Z` : new Date().toISOString()),
            is_baptized: member.is_baptized,
            baptism_date: member.baptism_date,
            baptized_by: member.baptized_by,
            date_of_birth: member.date_of_birth,
            marital_status: member.marital_status,
            marriage_date: member.marriage_date
          });
        }
      }
    }
    delete parsed.members;
  }

  // Ensure every profile has canonical fields & auth_user_id backfilled only if a real auth user exists
  const normalizedProfiles = profilesList.map(raw => {
    const clean = sanitizeProfileRecord(raw);
    if (clean.auth_user_id === null && raw.auth_user_id === undefined) {
      if (authUsersById.has(clean.id)) {
        clean.auth_user_id = clean.id;
        changed = true;
      }
    }
    if (
      raw.temporary_password !== undefined ||
      raw.login_email !== undefined ||
      raw.has_login_credentials !== undefined ||
      raw.auth_user_id === undefined ||
      raw.membership_status === undefined ||
      raw.status === undefined
    ) {
      changed = true;
    }
    return clean;
  });
  parsed.profiles = normalizedProfiles;

  const remapTableMemberIds = (tableKey: string) => {
    if (!Array.isArray(parsed[tableKey])) return;
    parsed[tableKey] = parsed[tableKey].map((row: any) => {
      if (row.member_id && legacyMemberIdToProfileId.has(row.member_id)) {
        const mapped = legacyMemberIdToProfileId.get(row.member_id)!;
        if (mapped !== row.member_id) {
          changed = true;
          return { ...row, member_id: mapped };
        }
      }
      return row;
    });
  };

  remapTableMemberIds('member_transfers');
  remapTableMemberIds('ministry_members');
  remapTableMemberIds('ministry_join_requests');
  remapTableMemberIds('event_registrations');
  remapTableMemberIds('event_survey_responses');

  // Existing demo event IDs (evt-1, etc.) are application identifiers, not
  // PostgreSQL UUIDs. Persist a separate UUID bridge for canonical finance
  // workflows; never cast or reinterpret the application ID.
  const branchDistrictLookup = new Map<string, string | null>(
    Array.isArray(parsed.church_branches)
      ? parsed.church_branches.map((b: any) => [b.id, b.district_id ?? null])
      : []
  );

  if (Array.isArray(parsed.events)) {
    parsed.events = parsed.events.map((event: any) => {
      const next = { ...event };
      let rowChanged = false;
      if (
        !(typeof event.finance_event_id === 'string' &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(event.finance_event_id))
      ) {
        next.finance_event_id = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(event.id)
          ? event.id
          : createMockUuid();
        rowChanged = true;
      }
      if (!event.event_level || !['branch', 'district', 'church'].includes(event.event_level)) {
        const seedMatch = initialEvents.find(s => s.id === event.id);
        next.event_level =
          seedMatch?.event_level ||
          (!event.branch_id && event.district_id
            ? 'district'
            : !event.branch_id
            ? 'church'
            : 'branch');
        rowChanged = true;
      }
      if (event.district_id === undefined) {
        next.district_id =
          next.event_level === 'church'
            ? null
            : event.branch_id
            ? branchDistrictLookup.get(event.branch_id) ?? null
            : null;
        rowChanged = true;
      }
      if (rowChanged) changed = true;
      return rowChanged ? next : event;
    });
  }

  if (Array.isArray(parsed.church_branches)) {
    parsed.church_branches = parsed.church_branches.map((branch: any) => {
      const seedMatch = initialBranches.find(s => s.id === branch.id);
      let rowChanged = false;
      const next = { ...branch };
      if (branch.latitude === undefined && branch.longitude === undefined) {
        rowChanged = true;
        if (branch.id === 'branch-1') {
          next.latitude = 40.7128;
          next.longitude = -74.006;
        } else {
          next.latitude = null;
          next.longitude = null;
        }
      }
      if (!Array.isArray(branch.gallery_images)) {
        next.gallery_images = [];
        rowChanged = true;
      }
      if (branch.description === undefined && seedMatch?.description) {
        next.description = seedMatch.description;
        rowChanged = true;
      }
      if (branch.phone === undefined && seedMatch?.phone) {
        next.phone = seedMatch.phone;
        rowChanged = true;
      }
      if (branch.email === undefined && seedMatch?.email) {
        next.email = seedMatch.email;
        rowChanged = true;
      }
      if (branch.pastor_name === undefined && seedMatch?.pastor_name) {
        next.pastor_name = seedMatch.pastor_name;
        rowChanged = true;
      }
      if (branch.pastor_title === undefined && seedMatch?.pastor_title) {
        next.pastor_title = seedMatch.pastor_title;
        rowChanged = true;
      }
      if (branch.pastor_bio === undefined && seedMatch?.pastor_bio) {
        next.pastor_bio = seedMatch.pastor_bio;
        rowChanged = true;
      }
      if (branch.pastor_photo_url === undefined && seedMatch?.pastor_photo_url) {
        next.pastor_photo_url = seedMatch.pastor_photo_url;
        rowChanged = true;
      }
      if (branch.pastor_phone === undefined && seedMatch?.pastor_phone) {
        next.pastor_phone = seedMatch.pastor_phone;
        rowChanged = true;
      }
      if (branch.pastor_email === undefined && seedMatch?.pastor_email) {
        next.pastor_email = seedMatch.pastor_email;
        rowChanged = true;
      }
      if (rowChanged) changed = true;
      return rowChanged ? next : branch;
    });
  }

  return { db: parsed, changed };
}

// Load or seed local database
function loadLocalDatabase() {
  try {
    const raw = localStorage.getItem(DB_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      // Ensure single-church tables are always populated even if old DB exists
      if (!parsed.ministries || parsed.ministries.length === 0) {
        parsed.ministries = initialMinistries;
      } else {
        // Check if Men or Women ministries exist, if not merge them
        const hasMen = parsed.ministries.some((m: any) => m.category?.toLowerCase() === 'men');
        const hasWomen = parsed.ministries.some((m: any) => m.category?.toLowerCase() === 'women');
        if (!hasMen) parsed.ministries.unshift(initialMinistries[0]);
        if (!hasWomen) parsed.ministries.unshift(initialMinistries[1]);

        // Enrich existing ministries with default type and roles_and_responsibilities if missing
        parsed.ministries = parsed.ministries.map((m: any) => {
          let inferredType = m.type;
          if (!inferredType) {
            const cat = (m.category || '').toLowerCase();
            const name = (m.name || '').toLowerCase();
            if (['men', 'women', 'youth', 'children', 'social', 'fellowship', 'guild'].some(k => cat.includes(k) || name.includes(k))) {
              inferredType = 'social_fellowship';
            } else {
              inferredType = 'service_department';
            }
          }
          if (!m.roles_and_responsibilities || m.roles_and_responsibilities.length === 0) {
            const match = initialMinistries.find(i => i.id === m.id || i.name === m.name);
            return {
              ...m,
              type: inferredType,
              roles_and_responsibilities: match?.roles_and_responsibilities || [
                'Department Team Member',
                'Service Duty Volunteer',
                'Ministry Meeting Participant'
              ]
            };
          }
          return {
            ...m,
            type: inferredType
          };
        });
      }
      if (!parsed.financial_records || parsed.financial_records.length === 0) parsed.financial_records = initialFinancials;
      if (!parsed.prayer_requests || parsed.prayer_requests.length === 0) parsed.prayer_requests = initialPrayers;
      if (!parsed.events || parsed.events.length === 0) parsed.events = initialEvents;
      if (!parsed.event_registrations || parsed.event_registrations.length === 0) parsed.event_registrations = initialEventRegistrations;
      if (!Array.isArray(parsed.ministry_members)) parsed.ministry_members = [];
      let seededSchedules = false;
      if (!Array.isArray(parsed.branch_service_schedules)) parsed.branch_service_schedules = [];
      if (!parsed.branch_service_schedules_seeded_v1 && parsed.branch_service_schedules.length === 0) {
        parsed.branch_service_schedules = initialBranchServiceSchedules;
        parsed.branch_service_schedules_seeded_v1 = true;
        seededSchedules = true;
      }
      let seededMinistryMembers = false;
      if (!parsed.ministry_members_seeded_v1) {
        const existingPairs = new Set(
          parsed.ministry_members.map((entry: any) => `${entry.ministry_id}:${entry.member_id}`)
        );
        const missingSeeds = initialMinistryMembers.filter(
          seed => !existingPairs.has(`${seed.ministry_id}:${seed.member_id}`)
        );
        if (missingSeeds.length > 0) {
          parsed.ministry_members = [...parsed.ministry_members, ...missingSeeds];
        }
        parsed.ministry_members_seeded_v1 = true;
        seededMinistryMembers = true;
      }
      if (!Array.isArray(parsed.ministry_join_requests)) {
        let legacyJoinRequests: MinistryJoinRequest[] | null = null;
        try {
          const legacyRaw = localStorage.getItem('faithconnect_ministry_join_requests_v1');
          if (legacyRaw) {
            const legacyParsed = JSON.parse(legacyRaw);
            if (Array.isArray(legacyParsed) && legacyParsed.length > 0) {
              legacyJoinRequests = legacyParsed;
            }
          }
        } catch {
          // Ignore legacy join request parse errors
        }
        parsed.ministry_join_requests = legacyJoinRequests || initialJoinRequests;
      }
      if (!Array.isArray(parsed.cells)) parsed.cells = [];
      if (!Array.isArray(parsed.cell_members)) parsed.cell_members = [];
      let seededCells = false;
      if (!parsed.cells_seeded_v1) {
        const existingCellIds = new Set(parsed.cells.map((c: any) => c.id));
        const missingCells = initialCells.filter(seed => !existingCellIds.has(seed.id));
        if (missingCells.length > 0) {
          parsed.cells = [...parsed.cells, ...missingCells];
        }
        const existingCellPairs = new Set(
          parsed.cell_members.map((entry: any) => `${entry.cell_id}:${entry.member_id}`)
        );
        const existingActiveBranchMembers = new Set(
          parsed.cell_members
            .filter((entry: any) => entry.status === 'active')
            .map((entry: any) => `${entry.member_id}:${entry.branch_id}`)
        );
        const missingCellMembers = initialCellMembers.filter(
          seed =>
            !existingCellPairs.has(`${seed.cell_id}:${seed.member_id}`) &&
            !existingActiveBranchMembers.has(`${seed.member_id}:${seed.branch_id}`)
        );
        if (missingCellMembers.length > 0) {
          parsed.cell_members = [...parsed.cell_members, ...missingCellMembers];
        }
        parsed.cells_seeded_v1 = true;
        seededCells = true;
      }
      if (!Array.isArray(parsed.church_resources)) parsed.church_resources = [];
      if (!Array.isArray(parsed.facility_resources)) parsed.facility_resources = [];
      if (!Array.isArray(parsed.resource_reservations)) parsed.resource_reservations = [];
      if (!Array.isArray(parsed.event_surveys)) parsed.event_surveys = [];
      if (!Array.isArray(parsed.event_survey_questions)) parsed.event_survey_questions = [];
      if (!Array.isArray(parsed.event_survey_responses)) parsed.event_survey_responses = [];
      if (!Array.isArray(parsed.event_survey_answers)) parsed.event_survey_answers = [];
      if (!Array.isArray(parsed.welfare_campaigns)) parsed.welfare_campaigns = [];
      if (!Array.isArray(parsed.welfare_campaign_branch_quotas)) parsed.welfare_campaign_branch_quotas = [];
      if (!Array.isArray(parsed.welfare_passbook_entries)) parsed.welfare_passbook_entries = [];
      if (!Array.isArray(parsed.stream_destinations)) parsed.stream_destinations = [];
      if (!Array.isArray(parsed.stream_prayer_requests)) parsed.stream_prayer_requests = [];
      if (!Array.isArray(parsed.stream_join_requests)) parsed.stream_join_requests = [];
      if (!Array.isArray(parsed.stream_recordings)) parsed.stream_recordings = [];
      if (!Array.isArray(parsed.stream_operational_events)) parsed.stream_operational_events = [];
      if (!Array.isArray(parsed.public_website_cms)) parsed.public_website_cms = [];
      if (!Array.isArray(parsed.public_website_leaders)) parsed.public_website_leaders = [];
      let seededContactInquiries = false;
      if (!Array.isArray(parsed.public_contact_inquiries)) parsed.public_contact_inquiries = [];
      if (!parsed.public_contact_inquiries_seeded_v1 && parsed.public_contact_inquiries.length === 0) {
        parsed.public_contact_inquiries = initialContactInquiries;
        parsed.public_contact_inquiries_seeded_v1 = true;
        seededContactInquiries = true;
      }
      let seededPublicDonations = false;
      if (!Array.isArray(parsed.public_giving_donations)) parsed.public_giving_donations = [];
      if (!parsed.public_giving_donations_seeded_v1 && parsed.public_giving_donations.length === 0) {
        parsed.public_giving_donations = initialPublicDonations;
        parsed.public_giving_donations_seeded_v1 = true;
        seededPublicDonations = true;
      }
      if (!Array.isArray(parsed.public_news_subscribers)) parsed.public_news_subscribers = [];
      if (!parsed.public_rate_limit_buckets || typeof parsed.public_rate_limit_buckets !== 'object') {
        parsed.public_rate_limit_buckets = {};
      }
      if (!parsed.public_idempotency_keys || typeof parsed.public_idempotency_keys !== 'object') {
        parsed.public_idempotency_keys = {};
      }
      let seededNewsViews = false;
      if (!Array.isArray(parsed.public_news_views)) parsed.public_news_views = [];
      if (!parsed.public_news_views_seeded_v1 && parsed.public_news_views.length === 0) {
        parsed.public_news_views = initialNewsViews;
        parsed.public_news_views_seeded_v1 = true;
        seededNewsViews = true;
      }
      if (!Array.isArray(parsed.notifications)) parsed.notifications = [];
      if (!Array.isArray(parsed.notification_recipients)) parsed.notification_recipients = [];
      if (!Array.isArray(parsed.audit_logs)) parsed.audit_logs = [];
      if (!Array.isArray(parsed.church_settings)) parsed.church_settings = [];
      if (!Array.isArray(parsed.currencies) || parsed.currencies.length === 0) {
        parsed.currencies = createDefaultMockCurrencies();
      }
      if (!Array.isArray(parsed.financial_years)) parsed.financial_years = [];
      if (!Array.isArray(parsed.financial_periods)) parsed.financial_periods = [];
      if (!parsed.system_installation_setup || typeof parsed.system_installation_setup !== 'object') {
        parsed.system_installation_setup = createDefaultMockSetupRow();
      }
      if (!Array.isArray(parsed.stream_credentials)) {
        parsed.stream_credentials = [];
      } else {
        parsed.stream_credentials = parsed.stream_credentials.filter((cred: any) => !cred?.stream_key);
      }
      if (!Array.isArray(parsed.roles)) parsed.roles = [];
      const existingRoleNames = new Set(parsed.roles.map((role: any) => role.name));
      parsed.roles = [
        ...parsed.roles,
        ...initialSystemRoles.filter(role => !existingRoleNames.has(role.name))
      ];
      if (!Array.isArray(parsed.profiles)) parsed.profiles = [];
      if (!Array.isArray(parsed.permissions)) parsed.permissions = [];
      const existingPermissionKeys = new Set(parsed.permissions.map((permission: any) => permission.key));
      parsed.permissions = [
        ...parsed.permissions,
        ...initialPermissions.filter(permission => !existingPermissionKeys.has(permission.key))
      ];
      if (!Array.isArray(parsed.role_permissions)) parsed.role_permissions = [];
      if (!Array.isArray(parsed.customized_role_permission_ids)) parsed.customized_role_permission_ids = [];
      const customizedRolePermissionIds = new Set<string>(parsed.customized_role_permission_ids);
      const roleIdsByName = new Map((parsed.roles || []).map((role: any) => [role.name, role.id]));
      const permissionIdsByKey = new Map((parsed.permissions || []).map((permission: any) => [permission.key, permission.id]));
      const seededRolePermissionLinks = initialRolePermissions.map(link => {
        const seedRole = initialSystemRoles.find(role => role.id === link.role_id);
        const seedPermission = initialPermissions.find(permission => permission.id === link.permission_id);
        return {
          role_id: seedRole ? roleIdsByName.get(seedRole.name) : null,
          permission_id: seedPermission ? permissionIdsByKey.get(seedPermission.key) : null
        };
      }).filter((link: any) => link.role_id && link.permission_id && !customizedRolePermissionIds.has(link.role_id));
      const existingRolePermissionKeys = new Set(parsed.role_permissions.map((link: any) => `${link.role_id}:${link.permission_id}`));
      parsed.role_permissions = [
        ...parsed.role_permissions,
        ...seededRolePermissionLinks.filter((link: any) => !existingRolePermissionKeys.has(`${link.role_id}:${link.permission_id}`))
      ];
      // Bootstrap legacy role assignments only when the table is absent.
      // An explicit empty array is authoritative: never reconstruct permissions
      // from the compatibility-only profiles.primary_role field.
      let migratedLegacyRoleAssignments = false;
      if (!Array.isArray(parsed.profile_role_assignments)) {
        const roleIds = new Map(initialSystemRoles.map(role => [role.name, role.id]));
        parsed.profile_role_assignments = (parsed.profiles || []).map((profile: any) => {
          const isDistrictAdmin = profile.primary_role === 'district_admin';
          return {
            id: `mock-assignment-${profile.id}`,
            profile_id: profile.id,
            role_id: roleIds.get(profile.primary_role || 'member') || roleIds.get('member'),
            scope_type: isDistrictAdmin ? 'district' : 'church',
            branch_id: null,
            district_id: isDistrictAdmin ? 'dist-1' : null,
            assigned_by_profile_id: 'usr-admin-1',
            assigned_at: profile.created_at || new Date().toISOString(),
            expires_at: null,
            is_active: true
          };
        });
        migratedLegacyRoleAssignments = true;
      }

      const migrated = migrateUnifiedDirectoryData(parsed);
      if (migrated.changed || migratedLegacyRoleAssignments || seededMinistryMembers || seededCells || seededSchedules || seededContactInquiries || seededPublicDonations || seededNewsViews) {
        saveLocalDatabase(migrated.db);
      }
      return migrated.db;
    }
  } catch (e) {
    console.warn("Could not read local DB, initializing fresh:", e);
  }

  const initialDb = {
    districts: initialDistricts,
    church_branches: initialBranches,
    branch_service_schedules: initialBranchServiceSchedules,
    branch_service_schedules_seeded_v1: true,
    profiles: initialProfiles.map(p => sanitizeProfileRecord(p)),
    roles: initialSystemRoles,
    permissions: initialPermissions,
    role_permissions: initialRolePermissions,
    customized_role_permission_ids: [] as string[],
    profile_role_assignments: initialProfiles.map(profile => {
      const isDistrictAdmin = profile.primary_role === 'district_admin';
      return {
        id: `mock-assignment-${profile.id}`,
        profile_id: profile.id,
        role_id: initialSystemRoles.find(role => role.name === profile.primary_role)?.id || 'mock-role-member',
        scope_type: isDistrictAdmin ? 'district' : 'church',
        branch_id: null,
        district_id: isDistrictAdmin ? 'dist-1' : null,
        assigned_by_profile_id: 'usr-admin-1',
        assigned_at: profile.created_at,
        expires_at: null,
        is_active: true
      };
    }),
    member_transfers: initialTransfers,
    streams: initialStreams,
    stream_chat_messages: initialMessages,
    ministries: initialMinistries,
    ministry_members: initialMinistryMembers,
    ministry_members_seeded_v1: true,
    ministry_join_requests: initialJoinRequests,
    cells: initialCells,
    cell_members: initialCellMembers,
    cells_seeded_v1: true,
    church_resources: [],
    facility_resources: [],
    resource_reservations: [],
    event_surveys: [],
    event_survey_questions: [],
    event_survey_responses: [],
    event_survey_answers: [],
    welfare_campaigns: [],
    welfare_campaign_branch_quotas: [],
    welfare_passbook_entries: [],
    financial_records: initialFinancials,
    prayer_requests: initialPrayers,
    events: initialEvents.map(event => ({
      ...event,
      finance_event_id: event.finance_event_id || createMockUuid()
    })),
    event_registrations: initialEventRegistrations,
    stream_destinations: [],
    stream_credentials: [],
    stream_prayer_requests: [],
    stream_join_requests: [],
    stream_recordings: [],
    stream_operational_events: [],
    public_website_cms: [],
    public_website_leaders: [],
    public_contact_inquiries: initialContactInquiries,
    public_contact_inquiries_seeded_v1: true,
    public_giving_donations: initialPublicDonations,
    public_giving_donations_seeded_v1: true,
    public_news_subscribers: [],
    public_news_views: initialNewsViews,
    public_news_views_seeded_v1: true,
    public_rate_limit_buckets: {},
    public_idempotency_keys: {},
    church_settings: [],
    currencies: createDefaultMockCurrencies(),
    financial_years: [],
    financial_periods: [],
    system_installation_setup: createDefaultMockSetupRow(),
    notifications: [],
    notification_recipients: [],
    audit_logs: []
  };

  saveLocalDatabase(initialDb);
  return initialDb;
}

function saveLocalDatabase(db: any) {
  try {
    localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(db));
  } catch (e) {
    console.error("Failed saving local DB:", e);
  }
}

// Global in-memory & synced database
let localDb = loadLocalDatabase();

// Canonical mock finance records are stored separately from legacy demo
// FinancialRecord data. Identity and effective permissions are resolved from
// the existing mock directory/role-assignment tables on every RPC call.
const mockFinanceFallbackValues = new Map<string, string>();
const mockFinanceKeyValueStorage = typeof localStorage !== 'undefined'
  ? localStorage
  : {
      getItem: (key: string) => mockFinanceFallbackValues.get(key) ?? null,
      setItem: (key: string, value: string) => { mockFinanceFallbackValues.set(key, value); }
    };
const persistedMockFinanceStorage = createBrowserMockFinanceStorage(mockFinanceKeyValueStorage);
const mockFinanceRpc = createMockFinanceRpc({
  load() {
    const state = persistedMockFinanceStorage.load();
    // These event rows are local mock application records, not evidence of a
    // corresponding live public.events row. Only their explicit UUID bridge
    // is exposed to the isolated mock finance RPC adapter.
    state.events = (localDb.events || []).map((event: any) => ({
      id: event.finance_event_id,
      branch_id: event.branch_id,
      name: event.title || event.name || 'Church event',
      title: event.title || event.name || 'Church event'
    })).filter((event: any) => typeof event.id === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(event.id));
    state.profiles = (localDb.profiles || []).map((profile: any) => ({
      id: profile.id,
      auth_user_id: profile.auth_user_id || null,
      status: profile.status,
      branch_id: profile.branch_id ?? null,
      first_name: profile.first_name || '',
      last_name: profile.last_name || '',
      membership_status: profile.membership_status || 'active',
      record_status: profile.record_status || 'active',
      portal_access_status:
        profile.portal_access_status ??
        (profile.auth_user_id && profile.status !== 'suspended' && profile.status !== 'archived'
          ? 'active'
          : 'not_invited')
    }));
    state.ministries = (localDb.ministries || []).map((ministry: any) => ({
      id: ministry.id,
      branch_id: ministry.branch_id ?? null,
      name: ministry.name || ministry.title || 'Ministry',
      entity_type: ministry.entity_type || 'ministry',
      status: ministry.status || 'active'
    }));
    const districts = localDb.districts || [];
    const branches = localDb.church_branches || [];
    state.districts = districts.map((district: any) => ({
      id: district.id,
      name: district.name || district.id,
      status: district.status || 'active'
    }));
    state.branches = branches.map((branch: any) => ({
      id: branch.id,
      district_id: branch.district_id ?? null,
      name: branch.name || branch.id,
      code: branch.code,
      status: branch.status || 'active'
    }));
    const now = Date.now();
    const resolved: Array<{ profile_id: string; permission: string; branch_id: string | null; district_id?: string | null }> = [];
    (localDb.profile_role_assignments || []).forEach((assignment: any) => {
      if (!assignment.is_active || new Date(assignment.assigned_at || 0).getTime() > now ||
          (assignment.expires_at && new Date(assignment.expires_at).getTime() <= now)) return;
      const role = (localDb.roles || []).find((item: any) => item.id === assignment.role_id && item.is_active);
      if (!role) return;
      const permissionIds = (localDb.role_permissions || [])
        .filter((link: any) => link.role_id === role.id)
        .map((link: any) => link.permission_id);
      const permissionKeys: string[] = (localDb.permissions || [])
        .filter((permission: any) => permissionIds.includes(permission.id))
        .map((permission: any) => String(permission.key));
      if (assignment.scope_type === 'district' && assignment.district_id) {
        [...new Set<string>(permissionKeys)].forEach(permission => {
          resolved.push({
            profile_id: assignment.profile_id,
            permission,
            branch_id: null,
            district_id: assignment.district_id
          });
        });
        return;
      }
      const scopedBranches = assignment.scope_type === 'church'
        ? [null]
        : assignment.scope_type === 'branch'
          ? branches.filter((branch: any) => branch.id === assignment.branch_id).map((branch: any) => branch.id)
          : [];
      resolved.push(...expandMockFinancePermissions(assignment.profile_id, permissionKeys, scopedBranches));
    });
    state.permissions = resolved;
    return state;
  },
  save(state) {
    // Profiles, branches, districts and permissions are authoritative in the shared mock directory;
    // only finance configuration and transaction state belong in this store.
    persistedMockFinanceStorage.save({ ...state, profiles: [], permissions: [], ministries: [], branches: [], districts: [] });
  }
}, () => ({ userId: getCurrentSession()?.user?.id || null }));


// Auth event listeners
type AuthListener = (event: string, session: any) => void;
const authListeners = new Set<AuthListener>();

function notifyAuthChange(event: string, session: any) {
  authListeners.forEach(listener => {
    try {
      listener(event, session);
    } catch (e) {
      console.error("Error in auth listener:", e);
    }
  });
}

// Current session
function getCurrentSession() {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn("Error parsing session:", e);
  }
  return null;
}

function setCurrentSession(session: any) {
  if (session) {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } else {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  }
}

// Local users registered
function getStoredUsers(): Record<string, { id: string; email: string; password?: string; setup_token?: string; setup_token_expires_at?: string; user_metadata?: any }> {
  return getStoredUsersRaw();
}

function saveStoredUsers(users: Record<string, any>) {
  localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
}

// Realtime Channel subscriptions
type ChannelListener = {
  event: string;
  callback: (payload: any) => void;
  _channelObj?: any;
};
const channelMap = new Map<string, ChannelListener[]>();

function notifyStreamsFeedListeners(eventType: 'INSERT' | 'UPDATE' | 'DELETE', payloadRow: any, oldRow?: any) {
  channelMap.forEach((listeners, key) => {
    if (key === 'streams_feed' || key.startsWith('streams_feed:')) {
      listeners.forEach(listener => {
        if (listener.event === 'postgres_changes') {
          listener.callback({
            eventType,
            new: eventType === 'DELETE' ? undefined : payloadRow,
            old: oldRow
          });
        }
      });
    }
  });
}

// Query Builder for local DB
class LocalQueryBuilder {
  private tableName: string;
  private filters: ((row: any) => boolean)[] = [];
  private orderClauses: Array<{ field: string; ascending: boolean }> = [];
  private limitCount?: number;
  private rangeFrom?: number;
  private rangeTo?: number;
  private isCountExact = false;
  private isHead = false;
  private isSingle = false;
  private isMaybeSingle = false;
  private pendingInsertData?: any;
  private pendingUpdateData?: any;
  private pendingDelete = false;

  constructor(tableName: string) {
    this.tableName = tableName;
  }

  select(_columns = '*', options?: { count?: string; head?: boolean }) {
    if (options?.count === 'exact') this.isCountExact = true;
    if (options?.head) this.isHead = true;
    return this;
  }

  insert(data: any) {
    this.pendingInsertData = Array.isArray(data) ? data : [data];
    return this;
  }

  update(data: any) {
    this.pendingUpdateData = data;
    return this;
  }

  delete() {
    this.pendingDelete = true;
    return this;
  }

  eq(field: string, value: any) {
    this.filters.push(row => row[field] === value);
    return this;
  }

  in(field: string, values: any[]) {
    const accepted = new Set(values);
    this.filters.push(row => accepted.has(row[field]));
    return this;
  }

  ilike(field: string, pattern: string) {
    const cleanPattern = pattern.replace(/%/g, '').toLowerCase();
    this.filters.push(row => {
      const val = String(row[field] || '').toLowerCase();
      return val.includes(cleanPattern);
    });
    return this;
  }

  order(field: string, options?: { ascending?: boolean }) {
    this.orderClauses.push({ field, ascending: options?.ascending ?? true });
    return this;
  }

  limit(count: number) {
    this.limitCount = count;
    return this;
  }

  range(from: number, to: number) {
    this.rangeFrom = from;
    this.rangeTo = to;
    return this;
  }

  single() {
    this.isSingle = true;
    return this;
  }

  maybeSingle() {
    this.isMaybeSingle = true;
    return this;
  }

  // Executes query when awaited
  async then(resolve: (res: { data: any; error: any; count?: number }) => void) {
    localDb = loadLocalDatabase();
    if (this.tableName === 'stream_credentials') {
      resolve({
        data: null,
        error: { code: '42501', message: 'Permission denied for table private.stream_credentials' }
      });
      return;
    }

    if (this.tableName === 'system_installation_setup') {
      resolve({
        data: null,
        error: { code: '42501', message: 'Permission denied for table system_installation_setup.' }
      });
      return;
    }

    if (this.tableName === 'public_contact_inquiries') {
      resolve({
        data: null,
        error: { code: '42501', message: 'Permission denied for table public_contact_inquiries. Use contact inquiry RPC functions.' }
      });
      return;
    }

    if (this.tableName === 'public_giving_donations') {
      resolve({
        data: null,
        error: { code: '42501', message: 'Permission denied for table public_giving_donations. Use public giving RPC functions.' }
      });
      return;
    }

    if (this.tableName === 'public_news_subscribers') {
      resolve({
        data: null,
        error: { code: '42501', message: 'Permission denied for table public_news_subscribers. Use subscribe_to_church_news RPC.' }
      });
      return;
    }

    if (this.tableName === 'public_news_views') {
      resolve({
        data: null,
        error: { code: '42501', message: 'Permission denied for table public_news_views. Use public news view RPC functions.' }
      });
      return;
    }

    if (this.tableName === 'ministries') {
      const session = getCurrentSession();
      const hasDirectWrite = this.pendingDelete || this.pendingUpdateData || this.pendingInsertData;
      if (hasDirectWrite || !session) {
        resolve({
          data: null,
          error: {
            code: '42501',
            message: hasDirectWrite
              ? 'Use create_ministry / update_ministry / archive_ministry RPCs to manage ministries.'
              : 'Anonymous ministry reads must use get_public_website_ministries.'
          }
        });
        return;
      }
    }

    if (
      (this.tableName === 'districts' ||
        (this.tableName === 'church_branches' &&
          (this.pendingDelete || this.pendingUpdateData || this.pendingInsertData)))
    ) {
      const session = getCurrentSession();
      const authId = session?.user?.id || null;
      const caller = authId
        ? (localDb.profiles || []).find((p: any) => p.auth_user_id === authId || p.id === authId)
        : null;
      if (!authId || !caller || (caller.portal_access_status && caller.portal_access_status !== 'active')) {
        resolve({
          data: null,
          error: {
            code: '42501',
            message: `Anonymous ${this.tableName} access is denied; public visitors must use public location projection RPCs.`
          },
          count: 0
        });
        return;
      }
    }

    if (this.tableName === 'events' && (this.pendingDelete || this.pendingUpdateData || this.pendingInsertData)) {
      const session = getCurrentSession();
      const authId = session?.user?.id || null;
      const caller = authId
        ? (localDb.profiles || []).find((p: any) => p.auth_user_id === authId || p.id === authId)
        : null;
      if (!authId || !caller || (caller.portal_access_status && caller.portal_access_status !== 'active')) {
        resolve({
          data: null,
          error: { code: '42501', message: 'permission denied for table events' }
        });
        return;
      }
    }

    if (this.tableName === 'streams' && (this.pendingDelete || this.pendingUpdateData || this.pendingInsertData)) {
      resolve({
        data: null,
        error: { code: '42501', message: 'Use save_church_stream / set_church_stream_status / delete_church_stream RPCs to manage broadcasts.' }
      });
      return;
    }

    if (this.tableName === 'stream_destinations' && (this.pendingDelete || this.pendingUpdateData || this.pendingInsertData)) {
      resolve({
        data: null,
        error: { code: '42501', message: 'Use save_stream_destination / delete_stream_destination RPCs to manage broadcast destinations.' }
      });
      return;
    }

    if (this.tableName === 'stream_prayer_requests' && (this.pendingDelete || this.pendingUpdateData || this.pendingInsertData)) {
      resolve({
        data: null,
        error: { code: '42501', message: 'Use submit_stream_prayer_request / update_stream_prayer_request / delete_stream_prayer_request RPCs.' }
      });
      return;
    }

    if (this.tableName === 'stream_join_requests' && (this.pendingDelete || this.pendingUpdateData || this.pendingInsertData)) {
      resolve({
        data: null,
        error: { code: '42501', message: 'Use submit_stream_join_request / review_stream_join_request / enter_stream_stage / cancel_stream_join_request RPCs.' }
      });
      return;
    }

    if (this.tableName === 'audit_logs' && (this.pendingDelete || this.pendingUpdateData || this.pendingInsertData)) {
      resolve({
        data: null,
        error: { code: '42501', message: 'Audit log records are append-only.' }
      });
      return;
    }

    if (this.tableName === 'notifications' && (this.pendingDelete || this.pendingUpdateData || this.pendingInsertData)) {
      resolve({
        data: null,
        error: { code: '42501', message: 'Use save_notification / publish_notification / delete_draft_notification RPCs to manage notifications.' }
      });
      return;
    }

    if (this.tableName === 'notification_recipients' && (this.pendingDelete || this.pendingInsertData)) {
      resolve({
        data: null,
        error: { code: '42501', message: 'Direct inserts and deletes on notification_recipients are disabled.' }
      });
      return;
    }

    if (this.tableName === 'notification_recipients' && this.pendingUpdateData) {
      const updateKeys = Object.keys(this.pendingUpdateData);
      if (updateKeys.some(key => key !== 'read_at')) {
        resolve({
          data: null,
          error: { code: '42501', message: 'Only read_at may be updated directly on notification_recipients.' }
        });
        return;
      }
      const session = getCurrentSession();
      const authId = session?.user?.id || null;
      const caller = authId
        ? (localDb.profiles || []).find((p: any) => p.auth_user_id === authId || p.id === authId)
        : null;
      if (!caller) {
        resolve({ data: null, error: { code: '42501', message: 'Authentication is required.' } });
        return;
      }
      this.filters.push((row: any) => row.profile_id === caller.id);
    }

    if (
      ['church_resources', 'facility_resources', 'resource_reservations'].includes(this.tableName) &&
      (this.pendingDelete || this.pendingUpdateData || this.pendingInsertData)
    ) {
      resolve({
        data: null,
        error: {
          code: '42501',
          message: `Direct writes to ${this.tableName} are disabled. Use protected resource RPCs.`
        }
      });
      return;
    }

    if (
      ['event_surveys', 'event_survey_questions', 'event_survey_responses', 'event_survey_answers'].includes(this.tableName) &&
      (this.pendingDelete || this.pendingUpdateData || this.pendingInsertData)
    ) {
      resolve({
        data: null,
        error: {
          code: '42501',
          message: `Direct writes to ${this.tableName} are disabled. Use protected survey RPCs.`
        }
      });
      return;
    }

    if (
      ['welfare_campaigns', 'welfare_campaign_branch_quotas', 'welfare_passbook_entries'].includes(this.tableName) &&
      (this.pendingDelete || this.pendingUpdateData || this.pendingInsertData)
    ) {
      resolve({
        data: null,
        error: {
          code: '42501',
          message: `Direct writes to ${this.tableName} are disabled. Use protected welfare RPCs.`
        }
      });
      return;
    }

    if (this.tableName === 'profiles' && this.pendingDelete) {
      resolve({
        data: null,
        error: { code: '42501', message: 'Church member records cannot be deleted. Archive the membership record instead.' }
      });
      return;
    }

    if (
      (this.tableName === 'public_website_cms' || this.tableName === 'public_website_leaders') &&
      (this.pendingDelete || this.pendingUpdateData || this.pendingInsertData)
    ) {
      resolve({
        data: null,
        error: { code: '42501', message: 'Use save_public_website_cms / save_public_website_leader / delete_public_website_leader RPCs to manage public website content.' }
      });
      return;
    }

    if (
      this.tableName === 'branch_service_schedules' &&
      (this.pendingDelete || this.pendingUpdateData || this.pendingInsertData)
    ) {
      resolve({
        data: null,
        error: { code: '42501', message: 'Use save_branch_service_schedule / deactivate_branch_service_schedule RPCs to manage branch service schedules.' }
      });
      return;
    }

    const rows = (localDb[this.tableName] || []) as any[];

    // 1. DELETE
    if (this.pendingDelete) {
      const remaining = rows.filter(row => !this.filters.every(f => f(row)));
      localDb[this.tableName] = remaining;
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined' && (this.tableName === 'events' || this.tableName === 'event_registrations')) {
        window.dispatchEvent(new CustomEvent('church_events_updated', { detail: { table: this.tableName, action: 'delete' } }));
      }
      if (typeof window !== 'undefined' && ['ministry_members', 'ministries', 'ministry_join_requests', 'profiles'].includes(this.tableName)) {
        window.dispatchEvent(new CustomEvent('ministry_join_requests_updated', { detail: { table: this.tableName, action: 'delete' } }));
      }
      resolve({ data: null, error: null });
      return;
    }

    // 2. UPDATE
    if (this.pendingUpdateData) {
      if (this.tableName === 'profiles' && this.pendingUpdateData.auth_user_id) {
        const incomingAuthId = this.pendingUpdateData.auth_user_id;
        const targetIds = new Set(rows.filter(r => this.filters.every(f => f(r))).map(r => r.id));
        const collision = rows.some(row => !targetIds.has(row.id) && row.auth_user_id === incomingAuthId);
        if (collision) {
          resolve({
            data: null,
            error: {
              code: '23505',
              message: 'duplicate key value violates unique constraint "idx_profiles_auth_user_id_unique"'
            }
          });
          return;
        }
      }

      let updatedCount = 0;
      const updatedRows = rows.map(row => {
        if (this.filters.every(f => f(row))) {
          updatedCount++;
          const merged = { ...row, ...this.pendingUpdateData };
          return this.tableName === 'profiles' ? sanitizeProfileRecord(merged) : merged;
        }
        return row;
      });
      localDb[this.tableName] = updatedRows;
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined' && (this.tableName === 'events' || this.tableName === 'event_registrations')) {
        window.dispatchEvent(new CustomEvent('church_events_updated', { detail: { table: this.tableName, action: 'update' } }));
      }
      if (typeof window !== 'undefined' && ['ministry_members', 'ministries', 'ministry_join_requests', 'profiles'].includes(this.tableName)) {
        window.dispatchEvent(new CustomEvent('ministry_join_requests_updated', { detail: { table: this.tableName, action: 'update' } }));
      }
      const returnedRows = updatedRows.filter(row => this.filters.every(f => f(row)));
      if (this.isSingle) {
        resolve({ data: returnedRows[0] || null, error: returnedRows[0] ? null : { message: 'Row not found' }, count: updatedCount });
      } else {
        resolve({ data: returnedRows, error: null, count: updatedCount });
      }
      return;
    }

    // 3. INSERT
    if (this.pendingInsertData) {
      if (this.tableName === 'profiles') {
        const incomingAuthIds = this.pendingInsertData
          .map((item: any) => item.auth_user_id)
          .filter((authUserId: string | null | undefined): authUserId is string => Boolean(authUserId));
        const hasDuplicateIncoming = new Set(incomingAuthIds).size !== incomingAuthIds.length;
        const hasExistingLink = incomingAuthIds.some(authUserId => rows.some(row => row.auth_user_id === authUserId));
        if (hasDuplicateIncoming || hasExistingLink) {
          resolve({
            data: null,
            error: {
              code: '23505',
              message: 'duplicate key value violates unique constraint "idx_profiles_auth_user_id_unique"'
            }
          });
          return;
        }
      }
      const inserted = this.pendingInsertData.map((item: any) => {
        const record = {
          id: item.id || `${this.tableName === 'profiles' ? 'per' : 'item'}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          created_at: item.created_at || new Date().toISOString(),
          ...item,
          ...(this.tableName === 'events' ? {
            finance_event_id: item.finance_event_id ||
              (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(item.id || '')
                ? item.id : createMockUuid())
          } : {})
        };
        return this.tableName === 'profiles' ? sanitizeProfileRecord(record) : record;
      });
      localDb[this.tableName] = [...rows, ...inserted];
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined' && (this.tableName === 'events' || this.tableName === 'event_registrations')) {
        window.dispatchEvent(new CustomEvent('church_events_updated', { detail: { table: this.tableName, action: 'insert' } }));
      }
      if (typeof window !== 'undefined' && ['ministry_members', 'ministries', 'ministry_join_requests', 'profiles'].includes(this.tableName)) {
        window.dispatchEvent(new CustomEvent('ministry_join_requests_updated', { detail: { table: this.tableName, action: 'insert' } }));
      }

      // Trigger realtime handlers if stream chat message
      if (this.tableName === 'stream_chat_messages') {
        inserted.forEach((newMsg: any) => {
          const listeners = channelMap.get(`stream_chat:${newMsg.stream_id}`) || [];
          listeners.forEach(l => {
            if (l.event === 'postgres_changes') {
              l.callback({ eventType: 'INSERT', new: newMsg });
            }
          });
        });
      }

      if (this.isSingle || this.isMaybeSingle) {
        resolve({ data: inserted[0] || null, error: null });
      } else {
        resolve({ data: inserted, error: null });
      }
      return;
    }

    // 4. SELECT
    if (this.tableName === 'notifications') {
      const session = getCurrentSession();
      const authId = session?.user?.id || null;
      const caller = authId
        ? (localDb.profiles || []).find((p: any) => p.auth_user_id === authId || p.id === authId)
        : null;
      if (!authId || !caller || (caller.portal_access_status && caller.portal_access_status !== 'active')) {
        resolve({ data: [], error: null, count: 0 });
        return;
      }
      const managePerm = (localDb.permissions || []).find((p: any) => p.key === 'manage_notifications');
      const roleIdsWithManage = new Set(
        (localDb.role_permissions || [])
          .filter((rp: any) => rp.permission_id === managePerm?.id)
          .map((rp: any) => rp.role_id)
      );
      const activeRoleIds = new Set((localDb.roles || []).filter((r: any) => r.is_active).map((r: any) => r.id));
      const callerAssignments = (localDb.profile_role_assignments || []).filter((a: any) => {
        if (a.profile_id !== caller.id || !a.is_active || !activeRoleIds.has(a.role_id) || !roleIdsWithManage.has(a.role_id)) return false;
        if (a.assigned_at && Date.parse(a.assigned_at) > Date.now()) return false;
        if (a.expires_at && Date.parse(a.expires_at) <= Date.now()) return false;
        return true;
      });
      const canManageBranch = (targetBranchId: string | null) =>
        callerAssignments.some((a: any) => {
          if (a.scope_type === 'church' && !a.branch_id && !a.district_id) return true;
          if (!targetBranchId) return false;
          if (a.scope_type === 'branch') return a.branch_id === targetBranchId;
          if (a.scope_type === 'district') {
            const branch = (localDb.church_branches || []).find((b: any) => b.id === targetBranchId);
            return Boolean(branch?.district_id && a.district_id === branch.district_id);
          }
          return false;
        });
      const recipientNotificationIds = new Set(
        (localDb.notification_recipients || [])
          .filter((nr: any) => nr.profile_id === caller.id)
          .map((nr: any) => nr.notification_id)
      );
      const visibleNotifications = rows.filter((row: any) =>
        canManageBranch(row.branch_id ?? null) ||
        (row.status === 'published' && (
          !row.branch_id ||
          row.branch_id === caller.branch_id ||
          recipientNotificationIds.has(row.id)
        ))
      );
      let result = visibleNotifications.filter(row => this.filters.every(f => f(row)));
      if (this.orderClauses.length > 0) {
        const clauses = [...this.orderClauses];
        result.sort((a, b) => {
          for (const { field, ascending } of clauses) {
            if (a[field] === b[field]) continue;
            if (a[field] == null) return ascending ? -1 : 1;
            if (b[field] == null) return ascending ? 1 : -1;
            return ascending ? (a[field] > b[field] ? 1 : -1) : (a[field] < b[field] ? 1 : -1);
          }
          return 0;
        });
      }
      const totalCount = result.length;
      if (this.isSingle) {
        if (result.length === 0) resolve({ data: null, error: { message: 'Row not found', code: 'PGRST116' }, count: totalCount });
        else resolve({ data: result[0], error: null, count: totalCount });
      } else if (this.isMaybeSingle) {
        resolve({ data: result[0] || null, error: null, count: totalCount });
      } else {
        resolve({ data: result, error: null, count: totalCount });
      }
      return;
    }

    if (this.tableName === 'notification_recipients') {
      const session = getCurrentSession();
      const authId = session?.user?.id || null;
      const caller = authId
        ? (localDb.profiles || []).find((p: any) => p.auth_user_id === authId || p.id === authId)
        : null;
      if (!authId || !caller) {
        resolve({ data: [], error: null, count: 0 });
        return;
      }
      const result = rows
        .filter((row: any) => row.profile_id === caller.id)
        .filter(row => this.filters.every(f => f(row)));
      resolve({
        data: this.isSingle ? (result[0] || null) : this.isMaybeSingle ? (result[0] || null) : result,
        error: this.isSingle && result.length === 0 ? { message: 'Row not found', code: 'PGRST116' } : null,
        count: result.length
      });
      return;
    }

    if (this.tableName === 'church_resources') {
      const session = getCurrentSession();
      const authId = session?.user?.id || null;
      const caller = authId
        ? (localDb.profiles || []).find((p: any) => p.auth_user_id === authId || p.id === authId)
        : null;
      const isActiveMember = Boolean(
        caller &&
        (caller.record_status || 'active') === 'active' &&
        (caller.membership_status || 'active') === 'active'
      );
      const managePerm = (localDb.permissions || []).find((p: any) => p.key === 'manage_resources');
      const roleIdsWithManage = new Set(
        (localDb.role_permissions || [])
          .filter((rp: any) => rp.permission_id === managePerm?.id)
          .map((rp: any) => rp.role_id)
      );
      const activeRoleIds = new Set((localDb.roles || []).filter((r: any) => r.is_active).map((r: any) => r.id));
      const callerAssignments = caller
        ? (localDb.profile_role_assignments || []).filter((a: any) => {
            if (a.profile_id !== caller.id || !a.is_active || !activeRoleIds.has(a.role_id) || !roleIdsWithManage.has(a.role_id)) return false;
            if (a.assigned_at && Date.parse(a.assigned_at) > Date.now()) return false;
            if (a.expires_at && Date.parse(a.expires_at) <= Date.now()) return false;
            return true;
          })
        : [];
      const canManageResBranch = (targetBranchId: string | null) =>
        callerAssignments.some((a: any) => {
          if (a.scope_type === 'church' && !a.branch_id && !a.district_id) return true;
          if (!targetBranchId) return false;
          if (a.scope_type === 'branch') return a.branch_id === targetBranchId;
          if (a.scope_type === 'district') {
            const branch = (localDb.church_branches || []).find((b: any) => b.id === targetBranchId);
            return Boolean(branch?.district_id && a.district_id === branch.district_id);
          }
          return false;
        });
      const visibleResources = rows.filter((row: any) => {
        if (canManageResBranch(row.branch_id ?? null)) return true;
        if (row.status !== 'published') return false;
        if (row.visibility === 'staff_only') return false;
        if (row.visibility === 'members_only' && !isActiveMember) return false;
        if (!caller) return row.visibility === 'public' && !row.branch_id;
        return !row.branch_id || row.branch_id === caller.branch_id || row.visibility === 'public';
      });
      let result = visibleResources.filter(row => this.filters.every(f => f(row)));
      if (this.orderClauses.length > 0) {
        const clauses = [...this.orderClauses];
        result.sort((a, b) => {
          for (const { field, ascending } of clauses) {
            if (a[field] === b[field]) continue;
            if (a[field] == null) return ascending ? -1 : 1;
            if (b[field] == null) return ascending ? 1 : -1;
            return ascending ? (a[field] > b[field] ? 1 : -1) : (a[field] < b[field] ? 1 : -1);
          }
          return 0;
        });
      }
      const totalCount = result.length;
      if (this.isSingle) {
        if (result.length === 0) resolve({ data: null, error: { message: 'Row not found', code: 'PGRST116' }, count: totalCount });
        else resolve({ data: result[0], error: null, count: totalCount });
      } else if (this.isMaybeSingle) {
        resolve({ data: result[0] || null, error: null, count: totalCount });
      } else {
        resolve({ data: result, error: null, count: totalCount });
      }
      return;
    }

    if (this.tableName === 'welfare_campaigns' || this.tableName === 'welfare_passbook_entries') {
      const session = getCurrentSession();
      const authId = session?.user?.id || null;
      const caller = authId
        ? (localDb.profiles || []).find((p: any) => p.auth_user_id === authId || p.id === authId)
        : null;
      if (!authId || !caller || caller.record_status === 'archived' || (caller.portal_access_status && caller.portal_access_status !== 'active')) {
        resolve({ data: [], error: null, count: 0 });
        return;
      }
      const activeRoleIds = new Set((localDb.roles || []).filter((r: any) => r.is_active).map((r: any) => r.id));
      const callerAssignments = (localDb.profile_role_assignments || []).filter((a: any) => {
        if (a.profile_id !== caller.id || !a.is_active || !activeRoleIds.has(a.role_id)) return false;
        if (a.assigned_at && Date.parse(a.assigned_at) > Date.now()) return false;
        if (a.expires_at && Date.parse(a.expires_at) <= Date.now()) return false;
        return true;
      });
      const isSuperAdmin = callerAssignments.some((a: any) => {
        const role = (localDb.roles || []).find((r: any) => r.id === a.role_id);
        return role?.name === 'super_admin' && a.scope_type === 'church';
      });
      const hasPermInScope = (permKey: string, branchId: string | null | undefined, districtId?: string | null) => {
        const perm = (localDb.permissions || []).find((p: any) => p.key === permKey);
        if (!perm) return false;
        const roleIdsWithPerm = new Set(
          (localDb.role_permissions || [])
            .filter((rp: any) => rp.permission_id === perm.id)
            .map((rp: any) => rp.role_id)
        );
        return callerAssignments.some((a: any) => {
          if (!roleIdsWithPerm.has(a.role_id)) return false;
          if (a.scope_type === 'church') return true;
          if (branchId && a.scope_type === 'branch') return a.branch_id === branchId;
          const resolvedDist = districtId ?? (branchId ? (localDb.church_branches || []).find((b: any) => b.id === branchId)?.district_id : null);
          if (resolvedDist && a.scope_type === 'district') return a.district_id === resolvedDist;
          return false;
        });
      };
      const canManageMinistryWelfare = (ministryId: string | null | undefined) => {
        if (!ministryId) return false;
        const ministry = (localDb.ministries || []).find((m: any) => m.id === ministryId && (!m.status || m.status === 'active'));
        if (!ministry) return false;
        if (isSuperAdmin || ministry.leader_id === caller.id) return true;
        return (
          hasPermInScope('manage_welfare', ministry.branch_id) ||
          hasPermInScope('manage_ministries', ministry.branch_id) ||
          hasPermInScope('manage_finances', ministry.branch_id) ||
          hasPermInScope('view_finances', ministry.branch_id)
        );
      };
      const visibleRows = rows.filter((row: any) => {
        if (row.scope_type === 'ministry') {
          if (this.tableName === 'welfare_passbook_entries') {
            return row.member_id === caller.id || canManageMinistryWelfare(row.ministry_id);
          }
          if (canManageMinistryWelfare(row.ministry_id)) return true;
          if (!['active', 'completed'].includes(row.status)) return false;
          return (localDb.ministry_members || []).some(
            (mm: any) => mm.ministry_id === row.ministry_id && mm.member_id === caller.id && mm.status !== 'inactive'
          );
        }
        if (this.tableName === 'welfare_passbook_entries') {
          if (row.member_id === caller.id) return true;
          if (isSuperAdmin) return true;
          return (
            hasPermInScope('manage_welfare', row.branch_id, row.district_id) ||
            hasPermInScope('manage_finances', row.branch_id, row.district_id) ||
            hasPermInScope('view_finances', row.branch_id, row.district_id) ||
            Boolean(
              row.quota_branch_id &&
              (hasPermInScope('manage_welfare', row.quota_branch_id) ||
                hasPermInScope('manage_finances', row.quota_branch_id) ||
                hasPermInScope('view_finances', row.quota_branch_id))
            )
          );
        }
        if (isSuperAdmin) return true;
        if (
          hasPermInScope('manage_welfare', row.branch_id, row.district_id) ||
          hasPermInScope('manage_finances', row.branch_id, row.district_id) ||
          hasPermInScope('view_finances', row.branch_id, row.district_id)
        ) {
          return true;
        }
        if (!['active', 'completed'].includes(row.status)) return false;
        if (row.scope_type === 'church') return true;
        if (row.scope_type === 'branch') return row.branch_id === caller.branch_id;
        if (row.scope_type === 'district') {
          const callerBranch = (localDb.church_branches || []).find((b: any) => b.id === caller.branch_id);
          return Boolean(callerBranch?.district_id && callerBranch.district_id === row.district_id);
        }
        return false;
      });
      let result = visibleRows.filter(row => this.filters.every(f => f(row)));
      if (this.orderClauses.length > 0) {
        const clauses = [...this.orderClauses];
        result.sort((a, b) => {
          for (const { field, ascending } of clauses) {
            if (a[field] === b[field]) continue;
            if (a[field] == null) return ascending ? -1 : 1;
            if (b[field] == null) return ascending ? 1 : -1;
            return ascending ? (a[field] > b[field] ? 1 : -1) : (a[field] < b[field] ? 1 : -1);
          }
          return 0;
        });
      }
      const totalCount = result.length;
      if (this.isSingle) {
        if (result.length === 0) resolve({ data: null, error: { message: 'Row not found', code: 'PGRST116' }, count: totalCount });
        else resolve({ data: result[0], error: null, count: totalCount });
      } else if (this.isMaybeSingle) {
        resolve({ data: result[0] || null, error: null, count: totalCount });
      } else {
        resolve({ data: result, error: null, count: totalCount });
      }
      return;
    }

    let result = rows.filter(row => this.filters.every(f => f(row)));
    const totalCount = result.length;

    if (this.orderClauses.length > 0) {
      const clauses = [...this.orderClauses];
      result.sort((a, b) => {
        for (const { field, ascending } of clauses) {
          const valA = a[field];
          const valB = b[field];
          if (valA === valB) continue;
          if (valA === null || valA === undefined) return ascending ? 1 : -1;
          if (valB === null || valB === undefined) return ascending ? -1 : 1;
          if (valA < valB) return ascending ? -1 : 1;
          if (valA > valB) return ascending ? 1 : -1;
        }
        return 0;
      });
    }

    if (this.rangeFrom !== undefined && this.rangeTo !== undefined) {
      result = result.slice(this.rangeFrom, this.rangeTo + 1);
    } else if (this.limitCount !== undefined) {
      result = result.slice(0, this.limitCount);
    }

    // Enrich joins (e.g. district:districts(*), profile:profiles(*), etc.)
    if (this.tableName === 'church_branches') {
      result = result.map(branch => ({
        ...branch,
        district: localDb.districts?.find((d: any) => d.id === branch.district_id) || null
      }));
    } else if (this.tableName === 'member_transfers') {
      result = result.map(transfer => ({
        ...transfer,
        member: localDb.profiles?.find((p: any) => p.id === transfer.member_id) || { first_name: 'Member', last_name: '' },
        from_branch: localDb.church_branches?.find((b: any) => b.id === transfer.from_branch_id) || { name: 'Campus' },
        to_branch: localDb.church_branches?.find((b: any) => b.id === transfer.to_branch_id) || { name: 'Campus' }
      }));
    } else if (this.tableName === 'stream_chat_messages') {
      result = result.map(msg => ({
        ...msg,
        profile: msg.profile || localDb.profiles?.find((p: any) => p.id === (msg.sender_profile_id || msg.user_id)) || {
          first_name: 'Congregant',
          last_name: '',
          avatar_url: '',
          primary_role: 'member'
        }
      }));
    } else if (this.tableName === 'streams') {
      const session = getCurrentSession();
      const authId = session?.user?.id || null;
      const caller = authId
        ? (localDb.profiles || []).find((p: any) => p.auth_user_id === authId || p.id === authId)
        : null;
      if (!authId || !caller || (caller.portal_access_status && caller.portal_access_status !== 'active')) {
        resolve({
          data: null,
          error: {
            code: '42501',
            message: 'permission denied for table streams'
          },
          count: 0
        });
        return;
      }
    } else if (this.tableName === 'events') {
      const session = getCurrentSession();
      const authId = session?.user?.id || null;
      const caller = authId
        ? (localDb.profiles || []).find((p: any) => p.auth_user_id === authId || p.id === authId)
        : null;
      if (!authId || !caller || (caller.portal_access_status && caller.portal_access_status !== 'active')) {
        resolve({
          data: null,
          error: {
            code: '42501',
            message: 'permission denied for table events'
          },
          count: 0
        });
        return;
      }
    } else if (this.tableName === 'stream_destinations') {
      const session = getCurrentSession();
      const authId = session?.user?.id || null;
      const caller = authId
        ? (localDb.profiles || []).find((p: any) => p.auth_user_id === authId || p.id === authId)
        : null;
      if (!caller || (caller.portal_access_status && caller.portal_access_status !== 'active')) {
        result = [];
      } else {
        const nowTs = Date.now();
        const callerAssignments = (localDb.profile_role_assignments || []).filter((a: any) => {
          if (a.profile_id !== caller.id || !a.is_active) return false;
          if (a.assigned_at && new Date(a.assigned_at).getTime() > nowTs) return false;
          if (a.expires_at && new Date(a.expires_at).getTime() <= nowTs) return false;
          const role = (localDb.roles || []).find((r: any) => r.id === a.role_id && r.is_active);
          if (!role) return false;
          const permIds = (localDb.role_permissions || []).filter((rp: any) => rp.role_id === role.id).map((rp: any) => rp.permission_id);
          return (localDb.permissions || []).some(
            (perm: any) => permIds.includes(perm.id) && (perm.key === 'manage_stream_destinations' || perm.key === 'manage_streams')
          );
        });
        result = result.filter(dest => {
          const stream = (localDb.streams || []).find((s: any) => s.id === dest.stream_id);
          if (!stream) return false;
          const branch = stream.branch_id
            ? (localDb.church_branches || []).find((b: any) => b.id === stream.branch_id)
            : null;
          return callerAssignments.some((a: any) => {
            if (a.scope_type === 'church') return true;
            if (!stream.branch_id) return false;
            if (a.scope_type === 'branch') return a.branch_id === stream.branch_id;
            if (a.scope_type === 'district') return branch?.district_id === a.district_id;
            return false;
          });
        }).map(({ secret_reference: _stripped, ...safeRow }: any) => safeRow);
      }
    } else if (this.tableName === 'stream_prayer_requests') {
      const session = getCurrentSession();
      const authId = session?.user?.id || null;
      const caller = authId
        ? (localDb.profiles || []).find((p: any) => p.auth_user_id === authId || p.id === authId)
        : null;
      if (!caller || (caller.portal_access_status && caller.portal_access_status !== 'active')) {
        result = [];
      } else {
        const nowTs = Date.now();
        const callerHasPerm = (permKey: string, branchId: string | null) => {
          return (localDb.profile_role_assignments || []).some((a: any) => {
            if (a.profile_id !== caller.id || !a.is_active) return false;
            if (a.assigned_at && new Date(a.assigned_at).getTime() > nowTs) return false;
            if (a.expires_at && new Date(a.expires_at).getTime() <= nowTs) return false;
            const role = (localDb.roles || []).find((r: any) => r.id === a.role_id && r.is_active);
            if (!role) return false;
            const permIds = (localDb.role_permissions || []).filter((rp: any) => rp.role_id === role.id).map((rp: any) => rp.permission_id);
            const hasKey = (localDb.permissions || []).some((perm: any) => permIds.includes(perm.id) && perm.key === permKey);
            if (!hasKey) return false;
            if (a.scope_type === 'church') return true;
            if (!branchId) return false;
            if (a.scope_type === 'branch') return a.branch_id === branchId;
            if (a.scope_type === 'district') {
              const b = (localDb.church_branches || []).find((br: any) => br.id === branchId);
              return b?.district_id === a.district_id;
            }
            return false;
          });
        };
        result = result.filter(req => {
          const stream = (localDb.streams || []).find((s: any) => s.id === req.stream_id);
          if (!stream) return false;
          if (req.profile_id === caller.id) return true;
          if (req.privacy_level === 'private') {
            return (
              req.assigned_to_profile_id === caller.id ||
              callerHasPerm('view_private_prayer_requests', stream.branch_id ?? null)
            );
          }
          if (
            req.assigned_to_profile_id === caller.id ||
            callerHasPerm('view_private_prayer_requests', stream.branch_id ?? null) ||
            callerHasPerm('manage_streams', stream.branch_id ?? null)
          ) {
            return true;
          }
          return (
            req.status !== 'archived' &&
            stream.visibility !== 'private' &&
            ['live', 'ended', 'archived'].includes(stream.status) &&
            (!stream.branch_id || caller.branch_id === stream.branch_id || callerHasPerm('view_streams', stream.branch_id))
          );
        });
      }
    } else if (this.tableName === 'stream_join_requests') {
      const session = getCurrentSession();
      const authId = session?.user?.id || null;
      const caller = authId
        ? (localDb.profiles || []).find((p: any) => p.auth_user_id === authId || p.id === authId)
        : null;
      if (!caller || (caller.portal_access_status && caller.portal_access_status !== 'active')) {
        result = [];
      } else {
        const nowTs = Date.now();
        const callerHasPerm = (permKey: string, branchId: string | null) => {
          return (localDb.profile_role_assignments || []).some((a: any) => {
            if (a.profile_id !== caller.id || !a.is_active) return false;
            if (a.assigned_at && new Date(a.assigned_at).getTime() > nowTs) return false;
            if (a.expires_at && new Date(a.expires_at).getTime() <= nowTs) return false;
            const role = (localDb.roles || []).find((r: any) => r.id === a.role_id && r.is_active);
            if (!role) return false;
            const permIds = (localDb.role_permissions || []).filter((rp: any) => rp.role_id === role.id).map((rp: any) => rp.permission_id);
            const hasKey = (localDb.permissions || []).some((perm: any) => permIds.includes(perm.id) && perm.key === permKey);
            if (!hasKey) return false;
            if (a.scope_type === 'church') return true;
            if (!branchId) return false;
            if (a.scope_type === 'branch') return a.branch_id === branchId;
            if (a.scope_type === 'district') {
              const b = (localDb.church_branches || []).find((br: any) => br.id === branchId);
              return b?.district_id === a.district_id;
            }
            return false;
          });
        };
        result = result.filter(req => {
          const stream = (localDb.streams || []).find((s: any) => s.id === req.stream_id);
          if (!stream) return false;
          if (req.profile_id === caller.id) return true;
          if (
            callerHasPerm('approve_stream_stage', stream.branch_id ?? null) ||
            callerHasPerm('manage_streams', stream.branch_id ?? null)
          ) {
            return true;
          }
          return (
            req.status === 'on_stage' &&
            stream.status === 'live' &&
            stream.visibility !== 'private' &&
            (!stream.branch_id || caller.branch_id === stream.branch_id || callerHasPerm('view_streams', stream.branch_id))
          );
        });
      }
    } else if (this.tableName === 'public_website_leaders') {
      const session = getCurrentSession();
      const authId = session?.user?.id || null;
      const caller = authId
        ? (localDb.profiles || []).find((p: any) => p.auth_user_id === authId || p.id === authId)
        : null;
      const nowTs = Date.now();
      const callerIsSuperAdmin = Boolean(
        caller &&
        (!caller.portal_access_status || caller.portal_access_status === 'active') &&
        caller.status !== 'suspended' &&
        caller.record_status !== 'archived' &&
        (localDb.profile_role_assignments || []).some((a: any) => {
          if (a.profile_id !== caller.id || !a.is_active) return false;
          if (a.scope_type !== 'church' || a.branch_id || a.district_id) return false;
          if (a.assigned_at && new Date(a.assigned_at).getTime() > nowTs) return false;
          if (a.expires_at && new Date(a.expires_at).getTime() <= nowTs) return false;
          return (localDb.roles || []).some((r: any) => r.id === a.role_id && r.is_active && r.name === 'super_admin');
        })
      );
      if (!callerIsSuperAdmin) {
        result = result.filter(row => row.is_published !== false);
      }
    }

    if (this.isHead) {
      resolve({ data: null, error: null, count: totalCount });
      return;
    }

    if (this.isSingle) {
      if (result.length === 0) {
        resolve({ data: null, error: { message: 'Row not found' }, count: 0 });
      } else {
        resolve({ data: result[0], error: null, count: 1 });
      }
      return;
    }

    if (this.isMaybeSingle) {
      resolve({ data: result[0] || null, error: null, count: result.length ? 1 : 0 });
      return;
    }

    resolve({ data: result, error: null, count: totalCount });
  }
}

// Local Auth implementation
const localAuth = {
  async getSession() {
    const session = getCurrentSession();
    return { data: { session }, error: null };
  },

  onAuthStateChange(callback: (event: string, session: any) => void) {
    authListeners.add(callback);
    // Initial call if session exists
    const current = getCurrentSession();
    if (current) {
      setTimeout(() => callback('INITIAL_SESSION', current), 10);
    }
    return {
      data: {
        subscription: {
          unsubscribe() {
            authListeners.delete(callback);
          }
        }
      }
    };
  },

  async signUp(_params: { email?: string; password?: string; options?: { data?: any } }) {
    return {
      data: { user: null, session: null },
      error: {
        message: 'Public self-registration is disabled. Please ask a church administrator to add you to the directory and provision portal access.'
      }
    };
  },

  /**
   * Provisions portal access for an existing canonical person record without
   * storing plaintext passwords on profiles. Generates a one-time setup token
   * with expiration so the member can set their own password via /auth.
   */
  async provisionPortalAccess({
    profileId,
    email,
    firstName,
    lastName,
    allowResend = false,
    setupTokenExpiresAt
  }: {
    profileId: string;
    email: string;
    firstName?: string;
    lastName?: string;
    primaryRole?: string;
    allowResend?: boolean;
    setupTokenExpiresAt?: string;
  }) {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return { data: null, error: { message: 'A valid email address is required to enable portal access.' } };
    }

    localDb = loadLocalDatabase();
    const targetProfile = (localDb.profiles || []).find((p: any) => p.id === profileId);
    if (
      !targetProfile ||
      targetProfile.record_status === 'archived' ||
      targetProfile.membership_status === 'archived' ||
      !targetProfile.branch_id
    ) {
      return { data: null, error: { message: 'The active member directory record was not found.' } };
    }

    if (targetProfile.auth_user_id) {
      if (targetProfile.portal_access_status === 'active') {
        return { data: null, error: { message: 'This member already has an active portal account.' } };
      }
      if (targetProfile.portal_access_status === 'suspended') {
        return { data: null, error: { message: 'This portal account is suspended. Reactivate or revoke it before sending a new invitation.' } };
      }
      if (targetProfile.portal_access_status === 'invited' && !allowResend) {
        return { data: null, error: { message: 'An invitation is already pending for this member. Use Resend Invitation to issue a new activation link.' } };
      }
    }

    const profileEmailConflict = (localDb.profiles || []).some(
      (p: any) => p.id !== profileId && (p.email || '').trim().toLowerCase() === normalizedEmail
    );
    if (profileEmailConflict) {
      return { data: null, error: { message: 'A church member with this email address already exists.' } };
    }

    const users = getStoredUsers();
    const emailConflict = Object.values(users).find(
      (u: any) => u.email === normalizedEmail && u.id !== targetProfile.auth_user_id
    );
    if (emailConflict) {
      return { data: null, error: { message: 'Another portal account already uses this email address.' } };
    }

    const isResend = Boolean(targetProfile.auth_user_id && targetProfile.portal_access_status === 'invited');
    const authUserId = targetProfile.auth_user_id || createMockUuid();
    // Remove previous email entry if email changed for the same authUserId
    for (const [key, value] of Object.entries(users)) {
      if (value.id === authUserId && key !== normalizedEmail) {
        delete users[key];
      }
    }

    const setupToken = `setup_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    const expiresAt = setupTokenExpiresAt || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const existingAuth = users[normalizedEmail];
    users[normalizedEmail] = {
      id: authUserId,
      email: normalizedEmail,
      password: existingAuth?.password,
      setup_token: existingAuth?.password ? undefined : setupToken,
      setup_token_expires_at: existingAuth?.password ? undefined : expiresAt,
      user_metadata: {
        first_name: firstName ?? targetProfile.first_name,
        last_name: lastName ?? targetProfile.last_name
      }
    };
    saveStoredUsers(users);

    // Ensure uniqueness before linking auth_user_id onto the profile
    const authCollision = (localDb.profiles || []).some(
      (p: any) => p.id !== profileId && p.auth_user_id === authUserId
    );
    if (authCollision) {
      return {
        data: null,
        error: {
          code: '23505',
          message: 'duplicate key value violates unique constraint "idx_profiles_auth_user_id_unique"'
        }
      };
    }

    localDb.profiles = (localDb.profiles || []).map((p: any) =>
      p.id === profileId
        ? sanitizeProfileRecord({
            ...p,
            auth_user_id: authUserId,
            email: normalizedEmail,
            portal_access_status: existingAuth?.password ? 'active' : 'invited'
          })
        : p
    );
    saveLocalDatabase(localDb);

    const activeActor = (localDb.profiles || []).find((p: any) => p.auth_user_id === getCurrentSession()?.user?.id);
    recordMockMemberAuditLog({
      actorProfileId: activeActor?.id ?? null,
      action: isResend ? 'member.portal_access.resend' : 'member.portal_access.invite',
      entityId: profileId,
      branchId: targetProfile.branch_id ?? null,
      details: {
        auth_user_id: authUserId,
        email: normalizedEmail,
        ...(isResend ? { resent: true } : {})
      }
    });

    const effectiveToken = users[normalizedEmail].setup_token || setupToken;
    const setupUrl = `/auth?setup=${encodeURIComponent(effectiveToken)}&email=${encodeURIComponent(normalizedEmail)}`;

    return {
      data: {
        authUserId,
        email: normalizedEmail,
        setupToken: effectiveToken,
        setupUrl,
        alreadyActivated: Boolean(existingAuth?.password)
      },
      error: null
    };
  },

  /**
   * Completes password setup for an invited portal account without storing
   * any password on the profiles table.
   */
  async completePasswordSetup({
    email,
    setupToken,
    newPassword
  }: {
    email: string;
    setupToken: string;
    newPassword: string;
  }) {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !setupToken.trim() || !newPassword || newPassword.length < 6) {
      return { data: { user: null, session: null }, error: { message: 'Valid email, activation token, and a password of at least 6 characters are required.' } };
    }

    const users = getStoredUsers();
    const user = users[normalizedEmail];
    if (!user || !user.setup_token || user.setup_token !== setupToken.trim()) {
      return { data: { user: null, session: null }, error: { message: 'Invalid or expired portal activation token.' } };
    }
    if (user.setup_token_expires_at && new Date(user.setup_token_expires_at).getTime() <= Date.now()) {
      return { data: { user: null, session: null }, error: { message: 'Portal activation link has expired. Ask a church administrator to resend your invitation.' } };
    }

    localDb = loadLocalDatabase();
    const profile = (localDb.profiles || []).find(
      (p: any) => p.auth_user_id === user.id
    );
    if (!profile) {
      return { data: { user: null, session: null }, error: { message: 'This portal account is not linked to a directory person. Please contact a church administrator.' } };
    }
    if (
      profile.record_status === 'archived' ||
      profile.membership_status === 'archived' ||
      profile.portal_access_status === 'suspended' ||
      profile.status === 'suspended' ||
      profile.status === 'archived'
    ) {
      return { data: { user: null, session: null }, error: { message: 'This portal account is suspended or archived.' } };
    }
    if (profile.portal_access_status && profile.portal_access_status !== 'invited') {
      return { data: { user: null, session: null }, error: { message: 'This portal invitation is no longer pending.' } };
    }

    users[normalizedEmail] = {
      ...user,
      password: newPassword,
      setup_token: undefined,
      setup_token_expires_at: undefined
    };
    localDb.profiles = (localDb.profiles || []).map((item: any) =>
      item.auth_user_id === user.id
        ? sanitizeProfileRecord({ ...item, portal_access_status: 'active' })
        : item
    );
    saveLocalDatabase(localDb);
    saveStoredUsers(users);

    recordMockMemberAuditLog({
      actorProfileId: profile.id,
      action: 'member.portal_access.invitation_accepted',
      entityId: profile.id,
      branchId: profile.branch_id ?? null,
      details: { auth_user_id: user.id, email: normalizedEmail }
    });

    const session = {
      access_token: `mock_jwt_${user.id}`,
      token_type: 'bearer',
      expires_in: 3600,
      user: {
        id: user.id,
        email: user.email,
        user_metadata: user.user_metadata
      }
    };
    setCurrentSession(session);
    notifyAuthChange('SIGNED_IN', session);
    return { data: { user: session.user, session }, error: null };
  },

  /**
   * Revokes portal access for a canonical person record by removing the auth user
   * and clearing auth_user_id WITHOUT deleting their church membership profile.
   */
  async revokePortalAccess(profileId: string) {
    localDb = loadLocalDatabase();
    const target = (localDb.profiles || []).find((p: any) => p.id === profileId || p.auth_user_id === profileId);
    const authUserId = target?.auth_user_id || profileId;

    const users = getStoredUsers();
    const entry = Object.entries(users).find(([, user]) => user.id === authUserId);
    if (entry) {
      delete users[entry[0]];
      saveStoredUsers(users);
    }

    const activeActor = (localDb.profiles || []).find((p: any) => p.auth_user_id === getCurrentSession()?.user?.id);
    localDb.profiles = (localDb.profiles || []).map((item: any) =>
      (item.id === profileId || item.auth_user_id === authUserId)
        ? sanitizeProfileRecord({ ...item, auth_user_id: null, portal_access_status: 'not_invited' })
        : item
    );
    saveLocalDatabase(localDb);

    if (target) {
      recordMockMemberAuditLog({
        actorProfileId: activeActor?.id ?? null,
        action: 'member.portal_access.revoke',
        entityId: target.id,
        branchId: target.branch_id ?? null,
        details: { auth_user_id: null, email: target.email || null }
      });
    }

    const currentSession = getCurrentSession();
    if (currentSession?.user?.id === authUserId) {
      setCurrentSession(null);
      notifyAuthChange('SIGNED_OUT', null);
    }
    return { error: null };
  },

  /**
   * Creates a demo portal account without signing the administrator out or
   * switching the active demo session to the newly created user.
   */
  async createUser({ email, password, options }: { email: string; password?: string; options?: { data?: any } }) {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      return { data: { user: null }, error: { message: 'Email is required.' } };
    }

    const users = getStoredUsers();
    if (users[normalizedEmail]) {
      return { data: { user: null }, error: { message: 'An account with this email already exists.' } };
    }

    const newId = createMockUuid();
    const { primary_role: _ignoredRole, department_name: _ignoredDept, assigned_department: _ignoredAssignedDept, ...userMetadata } = options?.data || {};
    const setupToken = password ? undefined : `setup_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    const setupTokenExpiresAt = password ? undefined : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    users[normalizedEmail] = {
      id: newId,
      email: normalizedEmail,
      ...(password ? { password } : { setup_token: setupToken, setup_token_expires_at: setupTokenExpiresAt }),
      user_metadata: userMetadata
    };
    saveStoredUsers(users);

    localDb = loadLocalDatabase();
    const firstBranch = localDb.church_branches?.[0]?.id || 'branch-1';
    const existingProfileId = userMetadata.profile_id;
    if (existingProfileId) {
      localDb.profiles = (localDb.profiles || []).map((p: any) =>
        p.id === existingProfileId
          ? sanitizeProfileRecord({
              ...p,
              auth_user_id: newId,
              email: normalizedEmail,
              portal_access_status: password ? 'active' : 'invited'
            })
          : p
      );
    } else {
      const newProfile: Profile = sanitizeProfileRecord({
        id: createMockUuid(),
        auth_user_id: newId,
        branch_id: userMetadata.branch_id || firstBranch,
        first_name: userMetadata.first_name || 'Faithful',
        last_name: userMetadata.last_name || 'Member',
        email: normalizedEmail,
        phone: userMetadata.phone || '',
        avatar_url: userMetadata.avatar_url || `https://picsum.photos/seed/${newId}/100/100`,
        portal_access_status: password ? 'active' : 'invited',
        record_status: 'active',
        membership_status: 'active',
        membership_date: new Date().toISOString().slice(0, 10),
        created_at: new Date().toISOString()
      });
      localDb.profiles = [...(localDb.profiles || []), newProfile];
    }
    saveLocalDatabase(localDb);

    return {
      data: {
        user: {
          id: newId,
          email: normalizedEmail,
          user_metadata: userMetadata
        },
        setupToken
      },
      error: null
    };
  },

  /**
   * Deleting an auth user must only clear the auth_user_id link on profiles;
   * it must never delete the person's church membership record (ADR-0001).
   */
  async deleteUser(target: string | { id: string }) {
    const id = typeof target === 'string' ? target : target?.id;
    if (!id) {
      return { error: { message: 'User ID is required.' } };
    }
    return this.revokePortalAccess(id);
  },

  async signInWithPassword({ email, password }: { email: string; password?: string }) {
    const normalizedEmail = email.trim().toLowerCase();
    const users = getStoredUsers();
    const user = users[normalizedEmail];

    if (!user) {
      return {
        data: { user: null, session: null },
        error: { message: 'Invalid login credentials. Please check your email and password.' }
      };
    }

    if (user.setup_token && !user.password) {
      return {
        data: { user: null, session: null },
        error: { message: 'Portal invitation pending activation. Please use your activation link to set a password first.' }
      };
    }

    if (!password || !user.password || user.password !== password) {
      return {
        data: { user: null, session: null },
        error: { message: 'Invalid login credentials. Please check your email and password.' }
      };
    }

    localDb = loadLocalDatabase();
    let matchingProfile = (localDb.profiles || []).find(
      (p: any) => p.auth_user_id === user.id
    );
    if (!matchingProfile && ['admin', 'finance_officer', 'worker'].includes(user.user_metadata?.primary_role)) {
      const roleName = user.user_metadata.primary_role;
      const role = (localDb.roles || []).find((item: any) => item.name === roleName && item.is_active);
      if (role) {
        const now = new Date().toISOString();
        matchingProfile = sanitizeProfileRecord({
          id: user.id,
          auth_user_id: user.id,
          branch_id: localDb.church_branches?.[0]?.id || 'branch-1',
          first_name: user.user_metadata.first_name || 'Demo',
          last_name: user.user_metadata.last_name || roleName,
          email: user.email,
          phone: '',
          portal_access_status: 'active',
          record_status: 'active',
          membership_status: 'active',
          membership_date: now.slice(0, 10),
          created_at: now
        });
        localDb.profiles = [...(localDb.profiles || []), matchingProfile];
        localDb.profile_role_assignments = [
          ...(localDb.profile_role_assignments || []),
          {
            id: `mock-assignment-${user.id}`,
            profile_id: user.id,
            role_id: role.id,
            scope_type: 'church',
            branch_id: null,
            district_id: null,
            assigned_by_profile_id: 'usr-admin-1',
            assigned_at: now,
            expires_at: null,
            is_active: true
          }
        ];
        saveLocalDatabase(localDb);
      }
    }
    if (!matchingProfile) {
      return {
        data: { user: null, session: null },
        error: { message: 'This portal account is not linked to a directory person. Please contact a church administrator.' }
      };
    }
    if (
      matchingProfile.record_status === 'archived' ||
      matchingProfile.membership_status === 'archived' ||
      matchingProfile.portal_access_status === 'suspended' ||
      matchingProfile.status === 'suspended' ||
      matchingProfile.status === 'archived'
    ) {
      return {
        data: { user: null, session: null },
        error: { message: 'Your portal access is currently suspended or archived. Please contact a church administrator.' }
      };
    }
    if (matchingProfile.portal_access_status && matchingProfile.portal_access_status !== 'active') {
      return {
        data: { user: null, session: null },
        error: {
          message: matchingProfile.portal_access_status === 'invited'
            ? 'Portal invitation pending activation. Please use your activation link to set a password first.'
            : 'Your portal access is currently disabled. Please contact a church administrator.'
        }
      };
    }

    const session = {
      access_token: `mock_jwt_${user.id}`,
      token_type: 'bearer',
      expires_in: 3600,
      user: {
        id: user.id,
        email: user.email,
        user_metadata: user.user_metadata
      }
    };

    setCurrentSession(session);
    notifyAuthChange('SIGNED_IN', session);

    return { data: { user: session.user, session }, error: null };
  },

  async signOut() {
    setCurrentSession(null);
    notifyAuthChange('SIGNED_OUT', null);
    return { error: null };
  }
};

// Resilient universal client
export const mockSupabaseClient = {
  auth: localAuth,

  from(table: string) {
    return new LocalQueryBuilder(table);
  },

  async rpc(functionName: string, args: Record<string, any> = {}) {
    localDb = loadLocalDatabase();
    const session = getCurrentSession();
    const actor = (localDb.profiles || []).find((item: any) => item.auth_user_id === session?.user?.id);
    if (functionName === 'get_my_finance_scopes' ||
        functionName === 'get_finance_scope_configuration' ||
        functionName === 'get_finance_scope_transaction_options' ||
        functionName === 'save_finance_scope_resources' ||
        functionName === 'update_finance_financial_account' ||
        functionName === 'delete_finance_financial_account' ||
        functionName === 'save_finance_scope_approval_policies' ||
        functionName === 'get_payment_channel_configuration' ||
        functionName === 'save_payment_channel' ||
        functionName === 'set_payment_channel_status' ||
        functionName === 'delete_payment_channel' ||
        functionName === 'get_member_giving_channels' ||
        functionName === 'submit_member_giving' ||
        functionName === 'get_my_giving_submissions' ||
        functionName === 'get_finance_giving_submissions' ||
        functionName === 'review_member_giving_submission' ||
        functionName === 'get_requisition_approval_configuration' ||
        functionName === 'save_requisition_approval_policy' ||
        functionName === 'get_department_requisitions' ||
        functionName === 'get_department_requisition_submission_options' ||
        functionName === 'submit_department_requisition' ||
        functionName === 'decide_department_requisition_approval' ||
        functionName === 'create_department_requisition_payment' ||
        functionName === 'get_department_requisition_payment_summary' ||
        functionName === 'set_finance_branch_clearing_accounts' ||
        functionName === 'get_finance_branch_clearing_accounts' ||
        functionName === 'create_financial_transfer' ||
        functionName === 'decide_financial_transfer_approval' ||
        functionName === 'post_financial_transfer' ||
        functionName === 'get_financial_transfers' ||
        functionName === 'get_finance_transfer_reconciliation' ||
        functionName === 'get_finance_scope_documents' ||
        functionName === 'get_finance_scope_journals' ||
        functionName === 'get_finance_scope_operational_balances' ||
        functionName === 'create_finance_scope_document_transaction' ||
        functionName === 'get_finance_configuration' ||
        functionName === 'save_finance_configuration' ||
        functionName === 'create_financial_document_transaction_idempotent' ||
        functionName === 'decide_financial_document_approval' ||
        functionName === 'get_finance_documents' ||
        functionName === 'get_finance_journals' ||
        functionName === 'post_finance_journal_entry' ||
        functionName === 'post_journal_entry' ||
        functionName === 'submit_event_budget_for_approval' ||
        functionName === 'get_event_budget_submission_options' ||
        functionName === 'get_my_event_budgets' ||
        functionName === 'decide_event_budget_approval' ||
        functionName === 'create_event_budget_payment' ||
        functionName === 'get_event_budgets' ||
        functionName === 'get_finance_scope_event_budgets') {
      return mockFinanceRpc.rpc(functionName, args);
    }

    if (
      functionName === 'get_initial_setup_status' ||
      functionName === 'save_initial_setup_draft' ||
      functionName === 'complete_initial_church_setup'
    ) {
      return handleMockInitialSetupRpc(functionName, args, session);
    }

    if (functionName === 'manage_event') {
      const { p_action, p_event_id, p_payload = {} } = args;
      const fail = (message: string, code = '22023') => ({
        data: null,
        error: { code, message }
      });
      if (!actor || actor.status === 'suspended' || actor.status === 'archived' ||
          actor.portal_access_status === 'suspended' || actor.portal_access_status === 'archived' ||
          actor.record_status === 'inactive' || actor.record_status === 'archived') {
        return fail('An active linked church profile is required.', '42501');
      }
      if (!['create', 'update', 'cancel'].includes(p_action)) {
        return fail('Unsupported event operation.');
      }
      if (!p_payload || typeof p_payload !== 'object' || Array.isArray(p_payload)) {
        return fail('Event details must be provided as an object.');
      }

      const branches = localDb.church_branches || [];
      const districts = localDb.districts || [];
      const assignments = (localDb.profile_role_assignments || []).filter((assignment: any) =>
        assignment.profile_id === actor.id &&
        assignment.is_active &&
        (!assignment.expires_at || new Date(assignment.expires_at).getTime() > Date.now()) &&
        (!assignment.assigned_at || new Date(assignment.assigned_at).getTime() <= Date.now())
      );
      const hasManageEventScope = (level: string, branchId: string | null, districtId: string | null) =>
        assignments.some((assignment: any) => {
          const role = (localDb.roles || []).find((item: any) => item.id === assignment.role_id && item.is_active);
          if (!role) return false;
          const permissionIds = (localDb.role_permissions || [])
            .filter((link: any) => link.role_id === role.id)
            .map((link: any) => link.permission_id);
          const canManageEvents = (localDb.permissions || []).some((permission: any) =>
            permission.key === 'manage_events' && permissionIds.includes(permission.id)
          );
          if (!canManageEvents) return false;
          if (assignment.scope_type === 'church') return true;
          if (level === 'district') {
            return assignment.scope_type === 'district' && assignment.district_id === districtId;
          }
          if (level === 'branch') {
            if (assignment.scope_type === 'branch') return assignment.branch_id === branchId;
            if (assignment.scope_type === 'district') {
              const branch = branches.find((item: any) => item.id === branchId);
              return Boolean(branch && branch.district_id === assignment.district_id);
            }
          }
          return false;
        });

      const events = localDb.events || [];
      let existing: any = null;
      let level = 'branch';
      let branchId: string | null = null;
      let districtId: string | null = null;
      if (p_action === 'create') {
        if (p_event_id) return fail('A new event cannot include an existing event ID.');
        level = p_payload.event_level || 'branch';
        branchId = p_payload.branch_id || null;
        districtId = p_payload.district_id || null;
      } else {
        if (!p_event_id) return fail('An event ID is required.');
        existing = events.find((event: any) => event.id === p_event_id);
        if (!existing) return fail('The event could not be found.', 'P0002');
        if (existing.status === 'cancelled') return fail('Cancelled events cannot be edited.');
        level = p_action === 'cancel' ? (existing.event_level || (existing.branch_id ? 'branch' : 'church')) : (p_payload.event_level || existing.event_level || 'branch');
        branchId = p_action === 'cancel' ? (existing.branch_id || null) : (Object.prototype.hasOwnProperty.call(p_payload, 'branch_id') ? (p_payload.branch_id || null) : (existing.branch_id || null));
        districtId = p_action === 'cancel' ? (existing.district_id || null) : (Object.prototype.hasOwnProperty.call(p_payload, 'district_id') ? (p_payload.district_id || null) : (existing.district_id || null));
      }

      if (!['branch', 'district', 'church'].includes(level)) return fail('Event level must be branch, district, or church.');
      if (level === 'branch') {
        const branch = branches.find((item: any) => item.id === branchId);
        if (!branch) return fail('A branch event must belong to an existing branch.');
        if (districtId && districtId !== (branch.district_id || null)) return fail('The event district must match the selected branch district.');
        districtId = branch.district_id || null;
      } else if (level === 'district') {
        if (!districtId || branchId || !districts.some((item: any) => item.id === districtId)) {
          return fail('A district event must belong to one existing district and no branch.');
        }
      } else if (branchId || districtId) {
        return fail('A church-wide event cannot be assigned to a branch or district.');
      }

      if (!hasManageEventScope(level, branchId, districtId)) {
        return fail('You do not have permission to manage events in the selected scope.', '42501');
      }
      if (p_action === 'update' && (
        (existing.event_level || (existing.branch_id ? 'branch' : 'church')) !== level ||
        (existing.branch_id || null) !== branchId ||
        (existing.district_id || null) !== districtId
      ) && !hasManageEventScope(existing.event_level || (existing.branch_id ? 'branch' : 'church'), existing.branch_id || null, existing.district_id || null)) {
        return fail('You must have permission in both the current and new event scopes to move an event.', '42501');
      }
      if (p_action === 'cancel') {
        const cancelled = { ...existing, status: 'cancelled', updated_at: new Date().toISOString() };
        localDb.events = events.map((event: any) => event.id === p_event_id ? cancelled : event);
        saveLocalDatabase(localDb);
        return { data: cancelled, error: null };
      }

      const title = String(p_payload.title ?? existing?.title ?? '').trim();
      const startTime = p_payload.start_time ?? existing?.start_time;
      const endTime = p_payload.end_time ?? existing?.end_time;
      if (!title || title.length > 180) return fail('Event title is required and cannot exceed 180 characters.');
      if (!startTime || !endTime || new Date(endTime).getTime() <= new Date(startTime).getTime()) {
        return fail('Event end time must be later than its start time.');
      }
      const recurrenceEndDate = p_payload.recurrence_end_date !== undefined
        ? (p_payload.recurrence_end_date || null)
        : (existing?.recurrence_end_date ?? null);
      if (recurrenceEndDate && String(recurrenceEndDate).slice(0, 10) < String(startTime).slice(0, 10)) {
        return fail('Recurrence end date cannot precede the event start date.');
      }
      const nextStatus = existing ? (p_payload.status ?? existing.status ?? 'upcoming') : 'upcoming';
      if (!['upcoming','ongoing','completed'].includes(nextStatus)) {
        return fail('Event status must be upcoming, ongoing, or completed; use cancellation to cancel an event.');
      }
      const latitude = p_payload.latitude !== undefined
        ? (p_payload.latitude === null || p_payload.latitude === '' ? null : Number(p_payload.latitude))
        : (existing?.latitude ?? null);
      const longitude = p_payload.longitude !== undefined
        ? (p_payload.longitude === null || p_payload.longitude === '' ? null : Number(p_payload.longitude))
        : (existing?.longitude ?? null);
      if ((latitude === null) !== (longitude === null) ||
          (latitude !== null && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)) ||
          (longitude !== null && (!Number.isFinite(longitude) || longitude < -180 || longitude > 180))) {
        return fail('Event coordinates must be a valid latitude/longitude pair.');
      }
      const maxAttendees = p_payload.max_attendees !== undefined
        ? (p_payload.max_attendees === null || p_payload.max_attendees === '' ? null : Number(p_payload.max_attendees))
        : (existing?.max_attendees ?? null);
      if (maxAttendees !== null && (!Number.isInteger(maxAttendees) || maxAttendees <= 0)) {
        return fail('Maximum attendees must be a positive whole number.');
      }
      const recurrenceNth = p_payload.recurrence_nth ?? existing?.recurrence_nth ?? null;
      const recurrenceWeekday = p_payload.recurrence_weekday ?? existing?.recurrence_weekday ?? null;
      if (recurrenceNth !== null && ![-1, 1, 2, 3, 4].includes(Number(recurrenceNth))) {
        return fail('The monthly recurrence ordinal is invalid.');
      }
      if (recurrenceWeekday !== null && (!Number.isInteger(Number(recurrenceWeekday)) || Number(recurrenceWeekday) < 0 || Number(recurrenceWeekday) > 6)) {
        return fail('The recurrence weekday must be between 0 and 6.');
      }
      const recurrence = p_payload.recurrence ?? existing?.recurrence ?? 'one_time';
      if (!['one_time','daily','weekly','biweekly','monthly','nth_weekday_monthly','quarterly','yearly'].includes(recurrence)) {
        return fail('Unsupported event recurrence.');
      }
      const excludedMonths = p_payload.excluded_months ?? existing?.excluded_months ?? [];
      if (!Array.isArray(excludedMonths) || excludedMonths.length > 12 ||
          excludedMonths.some((month: any) => !Number.isInteger(month) || month < 0 || month > 11)) {
        return fail('Excluded recurrence months must be integer values from 0 through 11.');
      }
      const recurrenceConfig = p_payload.recurrence_config ?? existing?.recurrence_config ?? {};
      if (!recurrenceConfig || typeof recurrenceConfig !== 'object' || Array.isArray(recurrenceConfig)) {
        return fail('Recurrence configuration must be an object.');
      }
      const now = new Date().toISOString();
      const saved = {
        ...(existing || {}),
        ...p_payload,
        id: existing?.id || (globalThis.crypto?.randomUUID?.() || `evt-${Date.now()}-${Math.random().toString(16).slice(2)}`),
        branch_id: branchId,
        district_id: districtId,
        event_level: level,
        title,
        start_time: startTime,
        end_time: endTime,
        latitude,
        longitude,
        max_attendees: maxAttendees,
        recurrence_nth: recurrenceNth,
        recurrence_weekday: recurrenceWeekday,
        recurrence,
        excluded_months: excludedMonths,
        recurrence_config: recurrenceConfig,
        status: nextStatus,
        registered_count: existing?.registered_count || 0,
        created_by_profile_id: existing?.created_by_profile_id || actor.id,
        created_at: existing?.created_at || now,
        updated_at: now
      };
      if (existing) {
        localDb.events = events.map((event: any) => event.id === p_event_id ? saved : event);
      } else {
        localDb.events = [...events, saved];
      }
      saveLocalDatabase(localDb);
      return { data: saved, error: null };
    }

    if (functionName === 'increment_stream_view_count') {
      const { p_stream_id } = args;
      const streams = localDb.streams || [];
      const target = streams.find((item: any) => item.id === p_stream_id);
      if (!target) return { data: 0, error: null };
      if ((target.visibility === 'private' || target.privacy === 'private') && !actor) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to view this broadcast.' } };
      }
      const nextCount = Number(target.view_count || 0) + 1;
      localDb.streams = streams.map((item: any) =>
        item.id === p_stream_id
          ? {
              ...item,
              view_count: nextCount,
              peak_concurrent_viewers: Math.max(Number(item.peak_concurrent_viewers || 0), nextCount)
            }
          : item
      );
      saveLocalDatabase(localDb);
      return { data: nextCount, error: null };
    }

    if (functionName === 'get_public_website_districts') {
      const rows = (localDb.districts || [])
        .filter((district: any) => String(district.status || 'active') === 'active')
        .map((district: any) => ({
          id: district.id,
          name: district.name || '',
          region: district.region ?? null,
          country: district.country ?? null,
          description: district.description ?? null
        }))
        .sort((a: any, b: any) => String(a.name).localeCompare(String(b.name)));
      return { data: rows, error: null };
    }

    if (functionName === 'get_public_website_branches') {
      const sanitizePublicMediaUrl = (rawValue: unknown): string | null => {
        const trimmed = typeof rawValue === 'string' ? rawValue.trim() : '';
        if (!trimmed) return null;
        if (
          /^https?:\/\//i.test(trimmed) ||
          (trimmed.startsWith('/') && !trimmed.startsWith('//')) ||
          /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/i.test(trimmed)
        ) {
          return trimmed;
        }
        return null;
      };

      const activeDistricts = new Set(
        (localDb.districts || [])
          .filter((district: any) => String(district.status || 'active') === 'active')
          .map((district: any) => district.id)
      );

      const rows = (localDb.church_branches || [])
        .filter((branch: any) =>
          String(branch.status || 'active') === 'active' &&
          (!branch.district_id || activeDistricts.has(branch.district_id))
        )
        .map((branch: any) => {
          const lat = typeof branch.latitude === 'number' && Number.isFinite(branch.latitude) ? branch.latitude : null;
          const lng = typeof branch.longitude === 'number' && Number.isFinite(branch.longitude) ? branch.longitude : null;
          const hasValidPair =
            lat !== null && lng !== null && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
          const gallery = Array.isArray(branch.gallery_images)
            ? branch.gallery_images
                .map((item: unknown) => sanitizePublicMediaUrl(item))
                .filter((item: string | null): item is string => Boolean(item))
                .slice(0, 12)
            : [];
          return {
            id: branch.id,
            district_id: branch.district_id ?? null,
            name: branch.name || '',
            address: branch.address ?? null,
            city: branch.city ?? null,
            state_or_region: branch.state_or_region ?? branch.state ?? null,
            country: branch.country ?? null,
            phone: branch.phone ?? null,
            email: branch.email ?? null,
            description: branch.description ?? null,
            image_url: sanitizePublicMediaUrl(branch.image_url),
            gallery_images: gallery,
            pastor_name: branch.pastor_name ?? null,
            pastor_title: branch.pastor_title ?? null,
            pastor_bio: branch.pastor_bio ?? null,
            pastor_photo_url: sanitizePublicMediaUrl(branch.pastor_photo_url),
            pastor_phone: branch.pastor_phone ?? null,
            pastor_email: branch.pastor_email ?? null,
            latitude: hasValidPair ? lat : null,
            longitude: hasValidPair ? lng : null,
            is_main_branch: Boolean(branch.is_main_branch)
          };
        })
        .sort((a: any, b: any) => String(a.name).localeCompare(String(b.name)));
      return { data: rows, error: null };
    }

    if (functionName === 'get_public_website_ministries') {
      const activeBranches = new Set(
        (localDb.church_branches || [])
          .filter((branch: any) => !branch.status || branch.status === 'active')
          .map((branch: any) => branch.id)
      );
      const rows = (localDb.ministries || [])
        .filter((ministry: any) =>
          String(ministry.status || 'active') === 'active' &&
          (!ministry.branch_id || activeBranches.has(ministry.branch_id))
        )
        .map((ministry: any) => ({
          id: ministry.id,
          branch_id: ministry.branch_id ?? null,
          name: ministry.name || ministry.title || 'Ministry',
          description: ministry.description || '',
          category: ministry.category || '',
          meeting_time: ministry.meeting_time || '',
          leader_name: ministry.leader_name || 'TBD',
          member_count: Math.max(0, Number(ministry.member_count || 0)),
          entity_type: ministry.entity_type || 'ministry',
          type: ministry.type || 'service_department',
          roles_and_responsibilities: Array.isArray(ministry.roles_and_responsibilities)
            ? ministry.roles_and_responsibilities.filter((item: any) => typeof item === 'string').slice(0, 20)
            : []
        }))
        .sort((a: any, b: any) => String(a.name).localeCompare(String(b.name)));
      return { data: rows, error: null };
    }

    if (functionName === 'get_public_website_events') {
      const nowMs = Date.now();
      const yesterdayDateKey = new Date(nowMs - 86400000).toISOString().slice(0, 10);
      const rows = (localDb.events || [])
        .filter((e: any) => {
          const status = String(e.status || 'upcoming');
          if (!['upcoming', 'ongoing'].includes(status)) return false;
          const endMs = Date.parse(String(e.end_time || e.start_time || ''));
          if (!Number.isNaN(endMs) && endMs >= nowMs) return true;
          const recurrence = String(e.recurrence || 'one_time').trim() || 'one_time';
          if (recurrence !== 'one_time') {
            if (!e.recurrence_end_date) return true;
            return String(e.recurrence_end_date) >= yesterdayDateKey;
          }
          return false;
        })
        .map((e: any) => {
          const rawLink = String(e.virtual_link || '').trim();
          const safeLink =
            /^https?:\/\//i.test(rawLink) || (rawLink.startsWith('/') && !rawLink.startsWith('//'))
              ? rawLink
              : null;
          const rawImage = String(e.featured_image || '').trim();
          const safeImage =
            /^https?:\/\//i.test(rawImage) ||
            (rawImage.startsWith('/') && !rawImage.startsWith('//')) ||
            /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/i.test(rawImage)
              ? rawImage
              : null;
          return {
            id: e.id,
            branch_id: e.branch_id ?? null,
            district_id: e.district_id ?? null,
            event_level: String(e.event_level || '').trim() || (e.branch_id ? 'branch' : 'church'),
            title: e.title || 'Untitled Event',
            description: e.description ?? null,
            category: e.category ?? null,
            start_time: e.start_time,
            end_time: e.end_time,
            location: e.location ?? null,
            latitude: e.latitude ?? null,
            longitude: e.longitude ?? null,
            is_virtual: Boolean(e.is_virtual),
            virtual_link: safeLink,
            featured_image: safeImage,
            organizer_name: e.organizer_name ?? null,
            target_audience: e.target_audience ?? null,
            registration_required: Boolean(e.registration_required),
            max_attendees: e.max_attendees ?? null,
            registered_count: Number(e.registered_count || 0),
            status: e.status || 'upcoming',
            recurrence: String(e.recurrence || 'one_time').trim() || 'one_time',
            recurrence_pattern: e.recurrence_pattern ?? null,
            recurrence_end_date: e.recurrence_end_date ?? null,
            next_occurrence: e.next_occurrence ?? null,
            recurrence_nth: e.recurrence_nth ?? null,
            recurrence_weekday: e.recurrence_weekday ?? null,
            excluded_months: Array.isArray(e.excluded_months) ? e.excluded_months : [],
            recurrence_config:
              e.recurrence_config && typeof e.recurrence_config === 'object' ? e.recurrence_config : {},
            is_combined_service: Boolean(e.is_combined_service),
            preempts_regular_service: Boolean(e.preempts_regular_service)
          };
        })
        .sort((a: any, b: any) => String(a.start_time || '').localeCompare(String(b.start_time || '')));
      return { data: rows, error: null };
    }

    if (functionName === 'get_public_media_broadcasts') {
      const publicStatusOrder: Record<string, number> = {
        live: 0,
        scheduled: 1,
        ended: 2,
        archived: 3
      };
      const rows = (localDb.streams || [])
        .filter((s: any) => {
          const vis = s.visibility || s.privacy || 'public';
          return vis === 'public' && ['live', 'scheduled', 'ended', 'archived'].includes(String(s.status || ''));
        })
        .map((s: any) => {
          const rawUrl = String(s.stream_url || s.embed_url || '').trim();
          const safeUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : '';
          const rawThumb = String(s.thumbnail_url || '').trim();
          const safeThumb = /^https?:\/\//i.test(rawThumb) ? rawThumb : null;
          return {
            id: s.id,
            branch_id: s.branch_id ?? null,
            title: s.title || 'Untitled Broadcast',
            description: s.description || '',
            platform: s.platform || 'youtube',
            privacy: 'public',
            visibility: 'public',
            status: s.status || 'scheduled',
            broadcast_mode: s.broadcast_mode || 'external_embed',
            embed_url: safeUrl,
            stream_url: safeUrl,
            thumbnail_url: safeThumb,
            scheduled_start: s.scheduled_start || new Date().toISOString(),
            started_at: s.started_at ?? null,
            ended_at: s.ended_at ?? null,
            view_count: Number(s.view_count || 0),
            event_id: s.event_id ?? null,
            event_occurrence_date: s.event_occurrence_date ?? null,
            stage_enabled: Boolean(s.stage_enabled),
            chat_enabled: s.chat_enabled !== false,
            prayer_requests_enabled: s.prayer_requests_enabled !== false,
            recording_status: s.recording_status || 'none'
          };
        })
        .sort((a: any, b: any) => {
          const ordDiff = (publicStatusOrder[a.status] ?? 9) - (publicStatusOrder[b.status] ?? 9);
          if (ordDiff !== 0) return ordDiff;
          if (a.status === 'scheduled') {
            return String(a.scheduled_start).localeCompare(String(b.scheduled_start));
          }
          const aTime = String(a.ended_at || a.started_at || a.scheduled_start || '');
          const bTime = String(b.ended_at || b.started_at || b.scheduled_start || '');
          return bTime.localeCompare(aTime);
        });
      return { data: rows, error: null };
    }

    if (functionName === 'get_public_media_recordings') {
      const publicStreamsById = new Map<string, any>(
        (localDb.streams || [])
          .filter((s: any) => {
            const vis = s.visibility || s.privacy || 'public';
            return vis === 'public' && ['live', 'ended', 'archived'].includes(String(s.status || ''));
          })
          .map((s: any) => [s.id, s])
      );
      const rows = (localDb.stream_recordings || [])
        .filter((r: any) => {
          if (!r.is_published) return false;
          if (!['ready', 'archived'].includes(String(r.status || ''))) return false;
          const playbackUrl = String(r.playback_url || '').trim();
          if (!/^https?:\/\//i.test(playbackUrl)) return false;
          return publicStreamsById.has(r.stream_id);
        })
        .map((r: any) => ({
          id: r.id,
          stream_id: r.stream_id,
          recording_title: r.recording_title || 'Recorded Broadcast',
          provider: r.provider || 'manual_url',
          playback_url: String(r.playback_url || '').trim(),
          status: r.status || 'ready',
          duration_seconds:
            r.duration_seconds !== null && r.duration_seconds !== undefined ? Number(r.duration_seconds) : null,
          started_at: r.started_at || r.created_at || new Date().toISOString(),
          ended_at: r.ended_at ?? null,
          is_published: true
        }))
        .sort((a: any, b: any) =>
          String(b.ended_at || b.started_at || '').localeCompare(String(a.ended_at || a.started_at || ''))
        );
      return { data: rows, error: null };
    }

    if (functionName === 'get_public_stream_chat_messages') {
      const { p_stream_id } = args;
      const stream = (localDb.streams || []).find((s: any) => s.id === p_stream_id);
      const vis = stream ? stream.visibility || stream.privacy || 'public' : '';
      if (
        !stream ||
        vis !== 'public' ||
        !['live', 'ended', 'archived'].includes(String(stream.status || '')) ||
        stream.chat_enabled === false
      ) {
        return { data: [], error: null };
      }
      const profilesById = new Map<string, any>((localDb.profiles || []).map((p: any) => [p.id, p]));
      const rows = (localDb.stream_chat_messages || [])
        .filter(
          (m: any) =>
            m.stream_id === p_stream_id &&
            (m.status || 'visible') === 'visible' &&
            !m.deleted_at
        )
        .sort((a: any, b: any) => String(a.created_at || '').localeCompare(String(b.created_at || '')))
        .slice(-100)
        .map((m: any) => {
          const senderId = m.sender_profile_id || m.user_id;
          const prof = m.profile || (senderId ? profilesById.get(senderId) : null);
          const first = String(prof?.first_name || '').trim();
          const last = String(prof?.last_name || '').trim();
          const fullName = `${first} ${last}`.trim() || 'Congregation Member';
          const initials = `${(first[0] || 'C').toUpperCase()}${last[0] ? last[0].toUpperCase() : first ? '' : 'M'}`;
          return {
            id: m.id,
            stream_id: m.stream_id,
            sender_name: fullName,
            sender_initials: initials,
            message: m.message,
            created_at: m.created_at
          };
        });
      return { data: rows, error: null };
    }

    if (functionName === 'get_public_stream_shared_prayers') {
      const { p_stream_id } = args;
      const stream = (localDb.streams || []).find((s: any) => s.id === p_stream_id);
      const vis = stream ? stream.visibility || stream.privacy || 'public' : '';
      if (
        !stream ||
        vis !== 'public' ||
        !['live', 'ended', 'archived'].includes(String(stream.status || '')) ||
        stream.prayer_requests_enabled === false
      ) {
        return { data: [], error: null };
      }
      const profilesById = new Map<string, any>((localDb.profiles || []).map((p: any) => [p.id, p]));
      const rows = (localDb.stream_prayer_requests || [])
        .filter(
          (r: any) =>
            r.stream_id === p_stream_id &&
            r.privacy_level === 'shared' &&
            r.status !== 'archived'
        )
        .sort((a: any, b: any) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
        .slice(0, 60)
        .map((r: any) => {
          const prof = r.profile_id ? profilesById.get(r.profile_id) : null;
          const first = String(prof?.first_name || '').trim();
          const last = String(prof?.last_name || '').trim();
          const fullName = `${first} ${last}`.trim() || 'Congregation Member';
          const initials = `${(first[0] || 'C').toUpperCase()}${last[0] ? last[0].toUpperCase() : first ? '' : 'M'}`;
          return {
            id: r.id,
            stream_id: r.stream_id,
            requester_name: fullName,
            requester_initials: initials,
            request_text: r.request_text,
            status: r.status || 'pending',
            created_at: r.created_at
          };
        });
      return { data: rows, error: null };
    }

    const hashMockValue = (raw: string): string => {
      let h1 = 0x811c9dc5;
      let h2 = 0x9e3779b9;
      for (let i = 0; i < raw.length; i += 1) {
        const ch = raw.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
        h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
      }
      return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
    };

    const resolveMockSourceKey = (explicitFingerprint?: string | null) => {
      const cleanFp = explicitFingerprint ? String(explicitFingerprint).trim() : '';
      if (actor?.id) return hashMockValue(`uid:${actor.id}`);
      if (cleanFp) return hashMockValue(`fp:${cleanFp.slice(0, 128)}`);
      return hashMockValue('anon-direct');
    };

    const checkMockIdempotency = (
      action: string,
      rawKey: unknown,
      payload: Record<string, any>
    ): { hit: boolean; data?: any; error?: any } => {
      const cleanKey = rawKey ? String(rawKey).trim() : '';
      if (!cleanKey) return { hit: false };
      if (cleanKey.length < 8 || cleanKey.length > 128) {
        return { hit: false, error: { code: '22023', message: 'Invalid submission reference key.' } };
      }
      const cache = (localDb.public_idempotency_keys && typeof localDb.public_idempotency_keys === 'object')
        ? localDb.public_idempotency_keys
        : {};
      const entryKey = `${action}:${hashMockValue(cleanKey)}`;
      const existing = cache[entryKey];
      if (!existing || (existing.expiresAt && existing.expiresAt <= Date.now())) {
        return { hit: false };
      }
      const payloadHash = hashMockValue(JSON.stringify(payload));
      if (existing.payloadHash !== payloadHash) {
        return {
          hit: false,
          error: { code: '22023', message: 'This submission reference was already used for different details.' }
        };
      }
      return { hit: true, data: existing.response };
    };

    const saveMockIdempotency = (
      action: string,
      rawKey: unknown,
      payload: Record<string, any>,
      response: any
    ) => {
      const cleanKey = rawKey ? String(rawKey).trim() : '';
      if (!cleanKey || !response) return;
      const cache = (localDb.public_idempotency_keys && typeof localDb.public_idempotency_keys === 'object')
        ? { ...localDb.public_idempotency_keys }
        : {};
      const entryKey = `${action}:${hashMockValue(cleanKey)}`;
      cache[entryKey] = {
        payloadHash: hashMockValue(JSON.stringify(payload)),
        response,
        expiresAt: Date.now() + 24 * 60 * 60 * 1000
      };
      localDb.public_idempotency_keys = cache;
    };

    const enforceMockRateLimit = (
      action: string,
      subject: string,
      maxCount: number,
      windowMs: number
    ) => {
      const buckets = (localDb.public_rate_limit_buckets && typeof localDb.public_rate_limit_buckets === 'object')
        ? { ...localDb.public_rate_limit_buckets }
        : {};
      const bucketKey = `${action}:${hashMockValue(`${action}:${subject}`)}`;
      const nowMs = Date.now();
      const existing = buckets[bucketKey];
      const nextCount =
        !existing || existing.windowStartedAt + windowMs <= nowMs
          ? 1
          : Number(existing.count || 0) + 1;
      const nextWindowStart =
        !existing || existing.windowStartedAt + windowMs <= nowMs
          ? nowMs
          : existing.windowStartedAt;
      buckets[bucketKey] = { count: nextCount, windowStartedAt: nextWindowStart };
      localDb.public_rate_limit_buckets = buckets;
      saveLocalDatabase(localDb);
      if (nextCount > maxCount) {
        return { code: 'P0001', message: 'Too many requests. Please wait a few minutes and try again.' };
      }
      return null;
    };

    const tryMockCooldownGate = (action: string, subject: string, cooldownMs: number): boolean => {
      const buckets = (localDb.public_rate_limit_buckets && typeof localDb.public_rate_limit_buckets === 'object')
        ? { ...localDb.public_rate_limit_buckets }
        : {};
      const bucketKey = `${action}:${hashMockValue(`${action}:${subject}`)}`;
      const nowMs = Date.now();
      const existing = buckets[bucketKey];
      if (existing && existing.windowStartedAt + cooldownMs > nowMs) {
        return false;
      }
      buckets[bucketKey] = {
        count: (Number(existing?.count || 0)) + 1,
        windowStartedAt: nowMs
      };
      localDb.public_rate_limit_buckets = buckets;
      saveLocalDatabase(localDb);
      return true;
    };

    if (functionName === 'submit_public_event_rsvp') {
      const eventId = String(args?.p_event_id || '').trim();
      const fullName = String(args?.p_full_name || '').trim();
      const email = String(args?.p_email || '').trim().toLowerCase();
      const phone = args?.p_phone ? String(args.p_phone).trim() : '';

      if (!eventId) {
        return { data: null, error: { code: '22023', message: 'Select an event before submitting an RSVP.' } };
      }
      if (fullName.length < 2 || fullName.length > 120) {
        return { data: null, error: { code: '22023', message: 'Please enter your full name (2 to 120 characters).' } };
      }
      if (email.length < 5 || email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { data: null, error: { code: '22023', message: 'Please enter a valid email address.' } };
      }
      if (phone.length > 40) {
        return { data: null, error: { code: '22023', message: 'Phone number cannot exceed 40 characters.' } };
      }

      const payloadFingerprint = { event_id: eventId, full_name: fullName, email, phone: phone || null };
      const idem = checkMockIdempotency('event_rsvp', args?.p_idempotency_key, payloadFingerprint);
      if (idem.error) return { data: null, error: idem.error };
      if (idem.hit) return { data: idem.data, error: null };

      const targetRateErr = enforceMockRateLimit('event_rsvp_target', `${eventId}:${email}`, 5, 15 * 60 * 1000);
      if (targetRateErr) return { data: null, error: targetRateErr };
      const sourceRateErr = enforceMockRateLimit('event_rsvp_source', resolveMockSourceKey(), 15, 15 * 60 * 1000);
      if (sourceRateErr) return { data: null, error: sourceRateErr };

      const event = (localDb.events || []).find((item: any) => item.id === eventId);
      if (!event) {
        return { data: null, error: { code: '23503', message: 'This event could not be found.' } };
      }
      if (!['upcoming', 'ongoing'].includes(String(event.status || 'upcoming'))) {
        return { data: null, error: { code: '22023', message: 'RSVP is closed for this event.' } };
      }

      const duplicate = (localDb.event_registrations || []).some(
        (item: any) =>
          item.event_id === eventId &&
          item.status !== 'cancelled' &&
          String(item.email || '').trim().toLowerCase() === email
      );
      if (duplicate) {
        return { data: null, error: { code: '23505', message: 'This email already has an active RSVP for this event.' } };
      }

      const activeCount = (localDb.event_registrations || []).filter(
        (item: any) => item.event_id === eventId && item.status !== 'cancelled'
      ).length;
      const effectiveCount = Math.max(Number(event.registered_count || 0), activeCount);
      const status: 'confirmed' | 'waitlist' =
        event.max_attendees && effectiveCount >= Number(event.max_attendees) ? 'waitlist' : 'confirmed';
      const now = new Date().toISOString();

      const saved = {
        id: createMockUuid(),
        event_id: eventId,
        member_id: null,
        member_name: fullName,
        email,
        phone: phone || '',
        registered_at: now,
        registered_by_profile_id: null,
        checked_in_at: null,
        status
      };

      const nextRegisteredCount = effectiveCount + 1;
      localDb.event_registrations = [...(localDb.event_registrations || []), saved];
      localDb.events = (localDb.events || []).map((item: any) =>
        item.id === eventId ? { ...item, registered_count: nextRegisteredCount } : item
      );
      const result = {
        registration_id: saved.id,
        event_id: eventId,
        status,
        attendee_name: saved.member_name,
        registered_count: nextRegisteredCount,
        max_attendees: event.max_attendees ?? null,
        registered_at: now
      };
      saveMockIdempotency('event_rsvp', args?.p_idempotency_key, payloadFingerprint, result);
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('church_events_updated'));

      return { data: result, error: null };
    }

    if (functionName === 'submit_public_giving_donation') {
      const donorName = String(args?.p_donor_name || '').trim();
      const donorEmail = String(args?.p_donor_email || '').trim().toLowerCase();
      const donorPhone = args?.p_donor_phone ? String(args.p_donor_phone).trim() : '';
      const amount = Number(args?.p_amount);
      const currencyCode = String(args?.p_currency_code || 'USD').trim().toUpperCase();
      const fundName = String(args?.p_fund_name || 'General Offering').trim() || 'General Offering';
      const paymentMethod = String(args?.p_payment_method || 'card').trim().toLowerCase();
      const paymentReference = args?.p_payment_reference ? String(args.p_payment_reference).trim() : '';
      const branchId = args?.p_branch_id ? String(args.p_branch_id).trim() : null;
      const isPublicRecognition = args?.p_is_public_recognition === true;
      const note = args?.p_note ? String(args.p_note).trim() : '';

      if (donorName.length < 2 || donorName.length > 120) {
        return { data: null, error: { code: '22023', message: 'Please enter your name (2 to 120 characters).' } };
      }
      if (donorEmail.length < 5 || donorEmail.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(donorEmail)) {
        return { data: null, error: { code: '22023', message: 'Please enter a valid email address for your giving receipt.' } };
      }
      if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
        return { data: null, error: { code: '22023', message: 'Please enter a valid giving amount greater than zero.' } };
      }
      if (!/^[A-Z]{3,6}$/.test(currencyCode)) {
        return { data: null, error: { code: '22023', message: 'Currency code must be 3 to 6 uppercase letters.' } };
      }
      if (!['card', 'mobile_money', 'bank_transfer'].includes(paymentMethod)) {
        return { data: null, error: { code: '22023', message: 'Choose a supported payment method (card, mobile money, or bank transfer).' } };
      }
      if (paymentReference.length > 100) {
        return { data: null, error: { code: '22023', message: 'Payment reference cannot exceed 100 characters.' } };
      }
      if (donorPhone.length > 40) {
        return { data: null, error: { code: '22023', message: 'Phone number cannot exceed 40 characters.' } };
      }
      if (note.length > 500) {
        return { data: null, error: { code: '22023', message: 'Note cannot exceed 500 characters.' } };
      }

      const roundedAmount = Math.round(amount * 100) / 100;
      const payloadFingerprint = {
        donor_name: donorName,
        donor_email: donorEmail,
        amount: roundedAmount,
        currency_code: currencyCode,
        fund_name: fundName.slice(0, 100),
        payment_method: paymentMethod,
        payment_reference: paymentReference || null,
        branch_id: branchId || null,
        donor_phone: donorPhone || null,
        is_public_recognition: isPublicRecognition,
        note: note || null
      };
      const idem = checkMockIdempotency('public_giving', args?.p_idempotency_key, payloadFingerprint);
      if (idem.error) return { data: null, error: idem.error };
      if (idem.hit) return { data: idem.data, error: null };

      const emailRateErr = enforceMockRateLimit('giving_email', donorEmail, 8, 15 * 60 * 1000);
      if (emailRateErr) return { data: null, error: emailRateErr };
      const sourceRateErr = enforceMockRateLimit('giving_source', resolveMockSourceKey(), 15, 15 * 60 * 1000);
      if (sourceRateErr) return { data: null, error: sourceRateErr };

      let branchName: string | null = null;
      if (branchId) {
        const branch = (localDb.church_branches || []).find((item: any) => item.id === branchId);
        if (!branch) {
          return { data: null, error: { code: '23503', message: 'Selected church campus could not be found.' } };
        }
        branchName = branch.name || null;
      }

      const id = createMockUuid();
      const receiptCode = `FHBC-GIV-${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`;
      const now = new Date().toISOString();
      const parts = donorName.split(/\s+/).filter(Boolean);
      const initials =
        parts.length >= 2
          ? `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase()
          : (parts[0]?.[0] || 'G').toUpperCase();

      const atIndex = donorEmail.indexOf('@');
      const localPart = atIndex > 0 ? donorEmail.slice(0, atIndex) : donorEmail;
      const domainPart = atIndex > 0 ? donorEmail.slice(atIndex + 1) : '';
      const maskedEmail =
        domainPart && localPart
          ? localPart.length <= 2
            ? `${localPart[0]}***@${domainPart}`
            : `${localPart[0]}***${localPart[localPart.length - 1]}@${domainPart}`
          : '';

      const saved = {
        id,
        receipt_code: receiptCode,
        donor_name: donorName,
        donor_email: donorEmail,
        donor_phone: donorPhone || null,
        amount: roundedAmount,
        currency_code: currencyCode,
        fund_name: fundName.slice(0, 100),
        payment_method: paymentMethod,
        payment_reference: paymentReference || null,
        branch_id: branchId || null,
        is_public_recognition: isPublicRecognition,
        note: note || null,
        status: 'recorded',
        email_receipt_status: 'pending',
        created_at: now
      };

      const result = {
        donation_id: saved.id,
        receipt_code: saved.receipt_code,
        donor_name: saved.donor_name,
        donor_email_masked: maskedEmail,
        email_receipt_status: saved.email_receipt_status,
        is_public_recognition: saved.is_public_recognition,
        initials,
        amount: saved.amount,
        currency_code: saved.currency_code,
        fund_name: saved.fund_name,
        payment_method: saved.payment_method,
        branch_id: saved.branch_id,
        branch_name: branchName,
        status: saved.status,
        submitted_at: saved.created_at
      };

      localDb.public_giving_donations = [saved, ...(localDb.public_giving_donations || [])];
      saveMockIdempotency('public_giving', args?.p_idempotency_key, payloadFingerprint, result);
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('church_public_giving_updated'));

      return { data: result, error: null };
    }

    if (functionName === 'get_public_recent_donors') {
      const limit = Math.max(1, Math.min(Number(args?.p_limit || 20), 50));
      const rows = (localDb.public_giving_donations || [])
        .filter((d: any) => d.is_public_recognition === true && d.status !== 'cancelled')
        .sort((a: any, b: any) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
        .slice(0, limit)
        .map((d: any) => {
          const name = String(d.donor_name || 'Supporter').trim();
          const parts = name.split(/\s+/).filter(Boolean);
          const initials =
            parts.length >= 2
              ? `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase()
              : (parts[0]?.[0] || 'G').toUpperCase();
          return {
            id: d.id,
            display_name: name,
            initials,
            amount: Number(d.amount || 0),
            currency_code: String(d.currency_code || 'USD'),
            fund_name: String(d.fund_name || 'General Offering'),
            created_at: d.created_at
          };
        });
      return { data: rows, error: null };
    }

    if (functionName === 'subscribe_to_church_news') {
      const consentConfirmed = args?.p_consent_confirmed === true;
      const cleanEmail = String(args?.p_email || '').trim().toLowerCase();
      const cleanName = args?.p_name ? String(args.p_name).trim() : null;

      if (!consentConfirmed) {
        return { data: null, error: { code: '22023', message: 'Please confirm consent to receive church news and updates by email.' } };
      }
      if (cleanEmail.length < 5 || cleanEmail.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return { data: null, error: { code: '22023', message: 'Please enter a valid email address.' } };
      }
      if (cleanName && cleanName.length > 120) {
        return { data: null, error: { code: '22023', message: 'Subscriber name cannot exceed 120 characters.' } };
      }

      const payloadFingerprint = { email: cleanEmail, name: cleanName, consent_confirmed: true };
      const idem = checkMockIdempotency('news_subscribe', args?.p_idempotency_key, payloadFingerprint);
      if (idem.error) return { data: null, error: idem.error };
      if (idem.hit) return { data: idem.data, error: null };

      const emailRateErr = enforceMockRateLimit('news_subscribe_email', cleanEmail, 5, 15 * 60 * 1000);
      if (emailRateErr) return { data: null, error: emailRateErr };
      const sourceRateErr = enforceMockRateLimit('news_subscribe_source', resolveMockSourceKey(), 12, 15 * 60 * 1000);
      if (sourceRateErr) return { data: null, error: sourceRateErr };

      const subscribers = Array.isArray(localDb.public_news_subscribers) ? [...localDb.public_news_subscribers] : [];
      const existingIdx = subscribers.findIndex((s: any) => String(s.email || '').toLowerCase() === cleanEmail);
      const now = new Date().toISOString();
      let alreadySubscribed = false;
      let subscribedAt = now;
      let consentedAt = now;
      let unsubscribeToken: string | null = null;

      if (existingIdx >= 0) {
        alreadySubscribed = subscribers[existingIdx].status === 'subscribed';
        subscribedAt = subscribers[existingIdx].subscribed_at || now;
        if (alreadySubscribed) {
          consentedAt = subscribers[existingIdx].consented_at || now;
          subscribers[existingIdx] = {
            ...subscribers[existingIdx],
            subscriber_name: cleanName || subscribers[existingIdx].subscriber_name || null,
            consent_confirmed: true,
            consent_text_version: subscribers[existingIdx].consent_text_version || 'web-news-v1',
            consented_at: consentedAt,
            updated_at: now
          };
        } else {
          unsubscribeToken = `${createMockUuid()}${createMockUuid()}`.replace(/-/g, '').toLowerCase();
          subscribers[existingIdx] = {
            ...subscribers[existingIdx],
            status: 'subscribed',
            subscriber_name: cleanName || subscribers[existingIdx].subscriber_name || null,
            consent_confirmed: true,
            consent_text_version: 'web-news-v1',
            consented_at: now,
            unsubscribed_at: null,
            unsubscribe_token_hash: hashMockValue(unsubscribeToken),
            updated_at: now
          };
        }
      } else {
        unsubscribeToken = `${createMockUuid()}${createMockUuid()}`.replace(/-/g, '').toLowerCase();
        subscribers.unshift({
          id: createMockUuid(),
          email: cleanEmail,
          subscriber_name: cleanName,
          status: 'subscribed',
          consent_confirmed: true,
          consent_text_version: 'web-news-v1',
          consented_at: now,
          unsubscribed_at: null,
          unsubscribe_token_hash: hashMockValue(unsubscribeToken),
          subscribed_at: now,
          updated_at: now
        });
      }

      const atIdx = cleanEmail.indexOf('@');
      const local = atIdx > 0 ? cleanEmail.slice(0, atIdx) : cleanEmail;
      const domain = atIdx > 0 ? cleanEmail.slice(atIdx + 1) : '';
      const maskedEmail =
        local.length <= 2 ? `${local[0] || '*'}***@${domain}` : `${local[0]}***${local[local.length - 1]}@${domain}`;

      const result = {
        subscribed: true,
        already_subscribed: alreadySubscribed,
        masked_email: maskedEmail,
        subscribed_at: subscribedAt,
        consent_confirmed: true,
        consented_at: consentedAt,
        unsubscribe_token: unsubscribeToken
      };

      localDb.public_news_subscribers = subscribers;
      saveMockIdempotency('news_subscribe', args?.p_idempotency_key, payloadFingerprint, result);
      saveLocalDatabase(localDb);

      return { data: result, error: null };
    }

    if (functionName === 'unsubscribe_from_church_news') {
      const cleanEmail = args?.p_email ? String(args.p_email).trim().toLowerCase() : '';
      const cleanToken = args?.p_unsubscribe_token ? String(args.p_unsubscribe_token).trim() : '';

      if (!cleanEmail && !cleanToken) {
        return { data: null, error: { code: '22023', message: 'Provide an email address or unsubscribe token.' } };
      }
      if (cleanEmail && (cleanEmail.length < 5 || cleanEmail.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail))) {
        return { data: null, error: { code: '22023', message: 'Please enter a valid email address.' } };
      }

      const sourceRateErr = enforceMockRateLimit('news_unsubscribe_source', resolveMockSourceKey(), 12, 15 * 60 * 1000);
      if (sourceRateErr) return { data: null, error: sourceRateErr };

      const subscribers = Array.isArray(localDb.public_news_subscribers) ? [...localDb.public_news_subscribers] : [];
      const now = new Date().toISOString();

      if (cleanToken) {
        if (cleanToken.length < 16 || cleanToken.length > 128) {
          return { data: null, error: { code: '22023', message: 'This unsubscribe link is invalid or has already been used.' } };
        }
        const tokenHash = hashMockValue(cleanToken);
        const tokenRateErr = enforceMockRateLimit('news_unsubscribe_token', tokenHash, 5, 15 * 60 * 1000);
        if (tokenRateErr) return { data: null, error: tokenRateErr };

        const matchIdx = subscribers.findIndex((s: any) => s.unsubscribe_token_hash === tokenHash);
        if (matchIdx < 0) {
          return { data: null, error: { code: '22023', message: 'This unsubscribe link is invalid or has already been used.' } };
        }

        const matchedEmail = String(subscribers[matchIdx].email || '').toLowerCase();
        subscribers[matchIdx] = {
          ...subscribers[matchIdx],
          status: 'unsubscribed',
          unsubscribed_at: subscribers[matchIdx].unsubscribed_at || now,
          unsubscribe_token_hash: null,
          updated_at: now
        };
        localDb.public_news_subscribers = subscribers;
        saveLocalDatabase(localDb);

        const atIdx = matchedEmail.indexOf('@');
        const local = atIdx > 0 ? matchedEmail.slice(0, atIdx) : matchedEmail;
        const domain = atIdx > 0 ? matchedEmail.slice(atIdx + 1) : '';
        const maskedEmail =
          local.length <= 2 ? `${local[0] || '*'}***@${domain}` : `${local[0]}***${local[local.length - 1]}@${domain}`;

        return {
          data: {
            unsubscribed: true,
            masked_email: maskedEmail,
            unsubscribed_at: subscribers[matchIdx].unsubscribed_at,
            message: 'You have been unsubscribed from church updates.'
          },
          error: null
        };
      }

      const emailRateErr = enforceMockRateLimit('news_unsubscribe_email', cleanEmail, 5, 15 * 60 * 1000);
      if (emailRateErr) return { data: null, error: emailRateErr };

      const emailIdx = subscribers.findIndex(
        (s: any) => String(s.email || '').toLowerCase() === cleanEmail && s.status === 'subscribed'
      );
      if (emailIdx >= 0) {
        subscribers[emailIdx] = {
          ...subscribers[emailIdx],
          status: 'unsubscribed',
          unsubscribed_at: subscribers[emailIdx].unsubscribed_at || now,
          unsubscribe_token_hash: null,
          updated_at: now
        };
        localDb.public_news_subscribers = subscribers;
        saveLocalDatabase(localDb);
      }

      return {
        data: {
          unsubscribed: true,
          masked_email: null,
          unsubscribed_at: now,
          message: 'If that email address was subscribed, it has been unsubscribed from church updates.'
        },
        error: null
      };
    }

    if (functionName === 'get_public_news_view_counts') {
      const counts: Record<string, number> = {};
      for (const row of localDb.public_news_views || []) {
        if (row?.news_id) counts[row.news_id] = Number(row.views_count || 0);
      }
      return { data: counts, error: null };
    }

    if (functionName === 'increment_public_news_view') {
      const newsId = String(args?.p_news_id || '').trim();
      if (!newsId || newsId.length > 120) {
        return { data: null, error: { code: '22023', message: 'Invalid news item identifier.' } };
      }
      const sourceKey = resolveMockSourceKey(args?.p_client_fingerprint);
      const rateErr = enforceMockRateLimit('news_view_source', sourceKey, 60, 15 * 60 * 1000);
      if (rateErr) return { data: null, error: rateErr };

      const views = Array.isArray(localDb.public_news_views) ? [...localDb.public_news_views] : [];
      const existingIdx = views.findIndex((item: any) => item.news_id === newsId);
      const allowed = tryMockCooldownGate('news_view_article', `${newsId}:${sourceKey}`, 10 * 60 * 1000);
      if (!allowed) {
        const existingCount = existingIdx >= 0 ? Number(views[existingIdx].views_count || 0) : 0;
        return { data: existingCount, error: null };
      }

      const now = new Date().toISOString();
      let nextCount = 1;
      if (existingIdx >= 0) {
        nextCount = Number(views[existingIdx].views_count || 0) + 1;
        views[existingIdx] = { ...views[existingIdx], views_count: nextCount, updated_at: now };
      } else {
        views.push({ news_id: newsId, views_count: nextCount, updated_at: now });
      }
      localDb.public_news_views = views;
      saveLocalDatabase(localDb);
      return { data: nextCount, error: null };
    }

    if (functionName === 'submit_public_contact_inquiry') {
      const fullName = String(args?.p_full_name || '').trim();
      const email = String(args?.p_email || '').trim().toLowerCase();
      const phone = args?.p_phone ? String(args.p_phone).trim() : '';
      const category = String(args?.p_category || 'general').trim().toLowerCase();
      const branchId = args?.p_branch_id ? String(args.p_branch_id).trim() : null;
      const subject = args?.p_subject ? String(args.p_subject).trim() : '';
      const message = String(args?.p_message || '').trim();
      const validCategories = ['general', 'prayer', 'first_visit', 'pastoral_care', 'membership', 'media_events'];

      if (fullName.length < 2 || fullName.length > 120) {
        return { data: null, error: { code: '22023', message: 'Please enter your full name (2 to 120 characters).' } };
      }
      if (email.length < 5 || email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { data: null, error: { code: '22023', message: 'Please enter a valid email address.' } };
      }
      if (phone.length > 40) {
        return { data: null, error: { code: '22023', message: 'Phone number cannot exceed 40 characters.' } };
      }
      if (!validCategories.includes(category)) {
        return { data: null, error: { code: '22023', message: 'Choose a valid enquiry topic.' } };
      }
      if (subject.length > 140) {
        return { data: null, error: { code: '22023', message: 'Subject cannot exceed 140 characters.' } };
      }
      if (message.length < 5 || message.length > 3000) {
        return { data: null, error: { code: '22023', message: 'Please enter a message between 5 and 3000 characters.' } };
      }

      const payloadFingerprint = {
        full_name: fullName,
        email,
        phone: phone || null,
        category,
        branch_id: branchId || null,
        subject: subject || null,
        message
      };
      const idem = checkMockIdempotency('contact_inquiry', args?.p_idempotency_key, payloadFingerprint);
      if (idem.error) return { data: null, error: idem.error };
      if (idem.hit) return { data: idem.data, error: null };

      const emailRateErr = enforceMockRateLimit('contact_inquiry_email', email, 5, 15 * 60 * 1000);
      if (emailRateErr) return { data: null, error: emailRateErr };
      const sourceRateErr = enforceMockRateLimit('contact_inquiry_source', resolveMockSourceKey(), 12, 15 * 60 * 1000);
      if (sourceRateErr) return { data: null, error: sourceRateErr };

      let branchName: string | null = null;
      if (branchId) {
        const branch = (localDb.church_branches || []).find((item: any) => item.id === branchId);
        if (!branch) {
          return { data: null, error: { code: '23503', message: 'The selected branch could not be found.' } };
        }
        branchName = branch.name || null;
      }

      const id = createMockUuid();
      const refCode = `FHBC-${id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
      const now = new Date().toISOString();
      const confidentialityTier =
        category === 'prayer' || category === 'pastoral_care' ? 'pastoral_confidential' : 'standard';

      const record: PublicContactInquiry = {
        id,
        reference_code: refCode,
        full_name: fullName,
        email,
        phone: phone || null,
        category: category as PublicContactInquiry['category'],
        confidentiality_tier: confidentialityTier,
        branch_id: branchId || null,
        branch_name: branchName,
        subject: subject || null,
        message,
        status: 'new',
        assigned_to_profile_id: null,
        assigned_to_name: null,
        staff_notes: null,
        response_summary: null,
        responded_at: null,
        responded_by_profile_id: null,
        responded_by_name: null,
        created_at: now,
        updated_at: now
      };

      const receipt = {
        inquiry_id: record.id,
        reference_code: record.reference_code,
        status: record.status,
        category: record.category,
        confidentiality_tier: record.confidentiality_tier,
        branch_id: record.branch_id,
        branch_name: record.branch_name,
        submitted_at: record.created_at
      };

      localDb.public_contact_inquiries = [record, ...(localDb.public_contact_inquiries || [])];
      saveMockIdempotency('contact_inquiry', args?.p_idempotency_key, payloadFingerprint, receipt);
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('church_contact_inquiries_updated'));

      return { data: receipt, error: null };
    }

    if (
      !actor ||
      !actor.auth_user_id ||
      (actor.portal_access_status && (actor.portal_access_status && actor.portal_access_status !== 'active')) ||
      actor.status === 'suspended' ||
      actor.record_status === 'archived'
    ) {
      return { data: null, error: { code: '42501', message: 'An active linked church profile is required.' } };
    }

    const getActorAssignmentsForPermission = (permissionKey: string) =>
      (localDb.profile_role_assignments || []).filter((item: any) =>
        item.profile_id === actor.id && item.is_active &&
        new Date(item.assigned_at || 0).getTime() <= Date.now() &&
        (!item.expires_at || new Date(item.expires_at).getTime() > Date.now()) &&
        (localDb.roles || []).some((role: any) => role.id === item.role_id && role.is_active) &&
        (localDb.role_permissions || []).some((link: any) =>
          link.role_id === item.role_id &&
          (localDb.permissions || []).some((permission: any) =>
            permission.id === link.permission_id && permission.key === permissionKey
          )
        )
      );

    const actorAssignments = getActorAssignmentsForPermission('manage_roles');
    const actorBranchAssignments = getActorAssignmentsForPermission('manage_branches');

    const actorCanManageScopeWith = (assignmentsList: any[], scopeType: string, branchId: string | null, districtId: string | null) =>
      assignmentsList.some((assignment: any) => {
        if (assignment.scope_type === 'church') return true;
        if (scopeType === 'church') return false;
        if (scopeType === 'branch') {
          const branch = (localDb.church_branches || []).find((item: any) => item.id === branchId);
          return (assignment.scope_type === 'branch' && assignment.branch_id === branchId) ||
            (assignment.scope_type === 'district' && Boolean(branch?.district_id) && assignment.district_id === branch.district_id);
        }
        if (scopeType === 'district') {
          // A branch-scoped manager may manage that branch, not the whole district.
          return assignment.scope_type === 'district' && assignment.district_id === districtId;
        }
        return false;
      });

    const actorCanManageScope = (scopeType: string, branchId: string | null, districtId: string | null) =>
      actorCanManageScopeWith(actorAssignments, scopeType, branchId, districtId);

    const isSuperAdminActor = () =>
      (localDb.profile_role_assignments || []).some((assignment: any) => {
        if (assignment.profile_id !== actor.id || !assignment.is_active) return false;
        if (assignment.scope_type !== 'church' || assignment.branch_id || assignment.district_id) return false;
        if (assignment.assigned_at && new Date(assignment.assigned_at).getTime() > Date.now()) return false;
        if (assignment.expires_at && new Date(assignment.expires_at).getTime() <= Date.now()) return false;
        return (localDb.roles || []).some(
          (role: any) => role.id === assignment.role_id && role.is_active && role.name === 'super_admin'
        );
      });

    const actorCanManageTargetRole = (roleName: string | undefined) => {
      if (!roleName) return false;
      if (roleName === 'super_admin') {
        return isSuperAdminActor();
      }
      if (['admin', 'district_admin'].includes(roleName)) {
        return actorAssignments.some((assignment: any) => assignment.scope_type === 'church');
      }
      return true;
    };

    const canManageMinistryBranch = (branchId: string | null) => {
      const assignments = getActorAssignmentsForPermission('manage_ministries');
      if (!branchId) return assignments.some((item: any) => item.scope_type === 'church');
      const branch = (localDb.church_branches || []).find((item: any) => item.id === branchId);
      return assignments.some((item: any) =>
        item.scope_type === 'church' ||
        (item.scope_type === 'branch' && item.branch_id === branchId) ||
        (item.scope_type === 'district' && Boolean(branch?.district_id) && item.district_id === branch.district_id)
      );
    };

    const normalizeMinistryDefinition = (row: any) => ({
      ...row,
      leader_name: row.leader_name || 'TBD',
      leader_id: row.leader_id || null,
      member_count: Number(row.member_count || 0),
      type: row.type || (row.entity_type === 'fellowship' ? 'social_fellowship' : 'service_department'),
      roles_and_responsibilities: Array.isArray(row.roles_and_responsibilities) ? row.roles_and_responsibilities : []
    });

    if (functionName === 'submit_ministry_join_request') {
      const ministry = (localDb.ministries || []).find((item: any) =>
        item.id === args.p_ministry_id && (item.status || 'active') === 'active'
      );
      if (!actor || actor.record_status === 'archived' || actor.membership_status !== 'active' || (actor.portal_access_status && actor.portal_access_status !== 'active')) {
        return { data: null, error: { code: '42501', message: 'Only active church members with active portal access can submit ministry requests.' } };
      }
      if (!ministry) return { data: null, error: { code: '23503', message: 'The selected ministry is unavailable or inactive.' } };
      if (ministry.branch_id && actor.branch_id !== ministry.branch_id) {
        return { data: null, error: { code: '23514', message: 'You can only request to join ministries available to your current branch.' } };
      }
      const roster = (localDb.ministry_members || []).find((item: any) =>
        item.ministry_id === ministry.id && item.member_id === actor.id && ['active', 'on_leave', 'in_training'].includes(item.status)
      );
      if (roster || ministry.leader_id === actor.id) {
        return { data: null, error: { code: '23505', message: 'You are already on this ministry roster.' } };
      }
      if ((localDb.ministry_join_requests || []).some((item: any) =>
        item.ministry_id === ministry.id && item.member_id === actor.id && item.status === 'pending'
      )) {
        return { data: null, error: { code: '23505', message: 'You already have a pending request to join this ministry.' } };
      }
      const availability = String(args.p_availability || '').trim();
      const phone = String(args.p_applicant_phone || '').trim();
      if (!availability || !phone) return { data: null, error: { code: '22023', message: 'Availability and a contact phone number are required.' } };
      const preferredRoles = Array.isArray(args.p_preferred_roles) && args.p_preferred_roles.length
        ? args.p_preferred_roles
        : ['Open to serving where needed'];
      const request = {
        id: createMockUuid(),
        ministry_id: ministry.id,
        ministry_name: ministry.name,
        member_id: actor.id,
        applicant_name: `${actor.first_name} ${actor.last_name}`.trim(),
        applicant_email: actor.email || '',
        applicant_phone: phone,
        preferred_roles: preferredRoles,
        availability,
        note: String(args.p_note || '').trim(),
        status: 'pending',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      localDb.ministry_join_requests = [...(localDb.ministry_join_requests || []), request];
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('ministry_join_requests_updated'));
      return { data: request, error: null };
    }

    if (functionName === 'withdraw_ministry_join_request') {
      const request = (localDb.ministry_join_requests || []).find((item: any) =>
        item.id === args.p_request_id && item.member_id === actor.id && item.status === 'pending'
      );
      if (!request) return { data: null, error: { code: '42501', message: 'Only your own pending ministry requests can be withdrawn.' } };
      const updated = { ...request, status: 'withdrawn', updated_at: new Date().toISOString() };
      localDb.ministry_join_requests = (localDb.ministry_join_requests || []).map((item: any) =>
        item.id === request.id ? updated : item
      );
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('ministry_join_requests_updated'));
      return { data: updated, error: null };
    }

    if (functionName === 'review_ministry_join_request') {
      const request = (localDb.ministry_join_requests || []).find((item: any) => item.id === args.p_request_id);
      if (!request) return { data: null, error: { code: '23503', message: 'The ministry join request does not exist.' } };
      const ministry = (localDb.ministries || []).find((item: any) => item.id === request.ministry_id);
      if (!ministry || !canManageMinistryBranch(ministry.branch_id ?? null)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to review this ministry request.' } };
      }
      const action = args.p_action;
      const now = new Date().toISOString();
      const reviewerName = `${actor.first_name} ${actor.last_name}`.trim();
      if (action === 'approve') {
        if (request.status !== 'pending' || (ministry.status || 'active') !== 'active') {
          return { data: null, error: { code: '22023', message: 'Only pending requests for active ministries can be approved.' } };
        }
        const member = (localDb.profiles || []).find((item: any) =>
          item.id === request.member_id &&
          item.record_status !== 'archived' &&
          item.membership_status === 'active'
        );
        if (!member) return { data: null, error: { code: '23503', message: 'The applicant is no longer an active congregation member.' } };
        if (ministry.branch_id && member.branch_id !== ministry.branch_id) {
          return { data: null, error: { code: '23514', message: 'The applicant no longer belongs to the ministry branch.' } };
        }
        const memberStatus = args.p_member_status || 'active';
        if (!['active', 'in_training', 'on_leave'].includes(memberStatus)) {
          return { data: null, error: { code: '22023', message: 'Invalid approved ministry membership status.' } };
        }
        const preferred = (request.preferred_roles || []).find((role: string) => role && !role.toLowerCase().startsWith('open to'));
        const roleTitle = String(args.p_role_title || preferred || 'Team Member').trim();
        const duty = String(args.p_duty || request.availability || 'Sunday & Ministry Service Duty').trim();
        let rosterEntry = (localDb.ministry_members || []).find((item: any) =>
          item.ministry_id === ministry.id && item.member_id === member.id
        );
        if (rosterEntry) {
          rosterEntry = { ...rosterEntry, role_title: roleTitle, duty, status: memberStatus };
          localDb.ministry_members = (localDb.ministry_members || []).map((item: any) =>
            item.id === rosterEntry.id ? rosterEntry : item
          );
        } else {
          rosterEntry = {
            id: createMockUuid(),
            ministry_id: ministry.id,
            member_id: member.id,
            role_title: roleTitle,
            duty,
            status: memberStatus,
            joined_at: new Date().toISOString().slice(0, 10),
            created_by_profile_id: actor.id,
            created_at: now
          };
          localDb.ministry_members = [...(localDb.ministry_members || []), rosterEntry];
        }
        ministry.member_count = (localDb.ministry_members || []).filter((item: any) =>
          item.ministry_id === ministry.id && ['active', 'on_leave', 'in_training'].includes(item.status)
        ).length;
        const updatedRequest = {
          ...request,
          status: 'approved',
          updated_at: now,
          reviewed_by_id: actor.id,
          reviewed_by_name: reviewerName,
          reviewed_at: now,
          review_note: String(args.p_review_note || '').trim() || undefined,
          assigned_role_title: roleTitle,
          assigned_duty: duty
        };
        localDb.ministry_join_requests = (localDb.ministry_join_requests || []).map((item: any) =>
          item.id === request.id ? updatedRequest : item
        );
        saveLocalDatabase(localDb);
        if (typeof window !== 'undefined') window.dispatchEvent(new Event('ministry_join_requests_updated'));
        return { data: { request: updatedRequest, roster_entry: rosterEntry }, error: null };
      }
      if (action === 'decline') {
        if (request.status !== 'pending') return { data: null, error: { code: '22023', message: 'Only pending ministry requests can be declined.' } };
        const updatedRequest = {
          ...request,
          status: 'declined',
          updated_at: now,
          reviewed_by_id: actor.id,
          reviewed_by_name: reviewerName,
          reviewed_at: now,
          review_note: String(args.p_review_note || '').trim() || undefined
        };
        localDb.ministry_join_requests = (localDb.ministry_join_requests || []).map((item: any) =>
          item.id === request.id ? updatedRequest : item
        );
        saveLocalDatabase(localDb);
        if (typeof window !== 'undefined') window.dispatchEvent(new Event('ministry_join_requests_updated'));
        return { data: { request: updatedRequest, roster_entry: null }, error: null };
      }
      if (action === 'reopen') {
        if (!['declined', 'withdrawn'].includes(request.status)) return { data: null, error: { code: '22023', message: 'Only declined or withdrawn requests can be reopened.' } };
        const updatedRequest = {
          ...request,
          status: 'pending',
          updated_at: now,
          reviewed_by_id: actor.id,
          reviewed_by_name: reviewerName,
          reviewed_at: undefined,
          review_note: undefined,
          assigned_role_title: undefined,
          assigned_duty: undefined
        };
        localDb.ministry_join_requests = (localDb.ministry_join_requests || []).map((item: any) =>
          item.id === request.id ? updatedRequest : item
        );
        saveLocalDatabase(localDb);
        if (typeof window !== 'undefined') window.dispatchEvent(new Event('ministry_join_requests_updated'));
        return { data: { request: updatedRequest, roster_entry: null }, error: null };
      }
      return { data: null, error: { code: '22023', message: 'Unsupported ministry join request action.' } };
    }

    if (functionName === 'create_ministry') {
      const {
        p_branch_id = null, p_name, p_description = '', p_category = 'General',
        p_meeting_time = 'Weekly Gathering', p_type = 'service_department',
        p_roles_and_responsibilities = [], p_leader_id = null
      } = args;
      const name = String(p_name || '').trim();
      const branch = p_branch_id
        ? (localDb.church_branches || []).find((item: any) => item.id === p_branch_id && (item.status || 'active') === 'active')
        : null;
      if (p_branch_id && !branch) return { data: null, error: { code: '23503', message: 'The selected branch is unavailable or inactive.' } };
      if (!canManageMinistryBranch(p_branch_id)) return { data: null, error: { code: '42501', message: 'You do not have permission to create ministries in this scope.' } };
      if (name.length < 2 || name.length > 120 || !['social_fellowship', 'service_department'].includes(p_type)) {
        return { data: null, error: { code: '22023', message: 'Provide a valid ministry name and type.' } };
      }
      const entityType = p_type === 'social_fellowship' ? 'fellowship' : 'department';
      const duplicate = (localDb.ministries || []).some((item: any) =>
        item.status === 'active' &&
        item.branch_id === p_branch_id &&
        item.entity_type === entityType &&
        String(item.name).toLowerCase() === name.toLowerCase()
      );
      if (duplicate) return { data: null, error: { code: '23505', message: 'An active ministry with this name already exists in the selected scope.' } };
      const leader = p_leader_id
        ? (localDb.profiles || []).find((item: any) =>
            item.id === p_leader_id &&
            item.record_status !== 'archived' &&
            item.membership_status === 'active' &&
            (!p_branch_id || item.branch_id === p_branch_id)
          )
        : null;
      if (p_leader_id && !leader) return { data: null, error: { code: '23514', message: 'The selected leader must be an active member of the ministry branch.' } };
      const created = normalizeMinistryDefinition({
        id: createMockUuid(),
        branch_id: p_branch_id,
        name,
        description: p_description || '',
        leader_name: leader ? `${leader.first_name} ${leader.last_name}`.trim() : 'TBD',
        leader_id: p_leader_id,
        meeting_time: p_meeting_time || 'Weekly Gathering',
        member_count: 0,
        category: p_category || 'General',
        entity_type: entityType,
        type: p_type,
        roles_and_responsibilities: Array.isArray(p_roles_and_responsibilities) ? p_roles_and_responsibilities : [],
        status: 'active',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });
      localDb.ministries = [...(localDb.ministries || []), created];
      if (leader) {
        const roster = {
          id: createMockUuid(),
          ministry_id: created.id,
          member_id: leader.id,
          role_title: 'Department Leader',
          duty: 'Ministry leadership and team oversight',
          status: 'active',
          joined_at: new Date().toISOString().slice(0, 10),
          created_by_profile_id: actor.id,
          created_at: new Date().toISOString()
        };
        localDb.ministry_members = [...(localDb.ministry_members || []), roster];
        created.member_count = 1;
      }
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('ministry_definitions_updated'));
      return { data: created, error: null };
    }

    if (functionName === 'update_ministry') {
      const existing = (localDb.ministries || []).find((item: any) => item.id === args.p_ministry_id && item.status === 'active');
      if (!existing) return { data: null, error: { code: '23503', message: 'The selected ministry is unavailable or inactive.' } };
      if (!canManageMinistryBranch(existing.branch_id ?? null)) return { data: null, error: { code: '42501', message: 'You do not have permission to update this ministry.' } };
      const name = String(args.p_name || '').trim();
      const type = args.p_type || 'service_department';
      if (name.length < 2 || name.length > 120 || !['social_fellowship', 'service_department'].includes(type)) {
        return { data: null, error: { code: '22023', message: 'Provide a valid ministry name and type.' } };
      }
      const leader = args.p_leader_id
        ? (localDb.profiles || []).find((item: any) =>
            item.id === args.p_leader_id &&
            item.record_status !== 'archived' &&
            item.membership_status === 'active' &&
            (!existing.branch_id || item.branch_id === existing.branch_id)
          )
        : null;
      if (args.p_leader_id && !leader) return { data: null, error: { code: '23514', message: 'The selected leader must be an active member of the ministry branch.' } };
      const oldLeaderId = existing.leader_id || null;
      const updated = normalizeMinistryDefinition({
        ...existing,
        name,
        description: args.p_description || '',
        category: args.p_category || 'General',
        meeting_time: args.p_meeting_time || 'Weekly Gathering',
        type,
        entity_type: type === 'social_fellowship' ? 'fellowship' : 'department',
        roles_and_responsibilities: Array.isArray(args.p_roles_and_responsibilities) ? args.p_roles_and_responsibilities : [],
        leader_id: args.p_leader_id || null,
        leader_name: leader ? `${leader.first_name} ${leader.last_name}`.trim() : 'TBD',
        updated_at: new Date().toISOString()
      });
      if (oldLeaderId && oldLeaderId !== updated.leader_id) {
        localDb.ministry_members = (localDb.ministry_members || []).map((item: any) =>
          item.ministry_id === existing.id && item.member_id === oldLeaderId && item.role_title === 'Department Leader' && item.status !== 'inactive'
            ? { ...item, role_title: 'Team Member' }
            : item
        );
      }
      if (leader) {
        const current = (localDb.ministry_members || []).find((item: any) =>
          item.ministry_id === existing.id && item.member_id === leader.id
        );
        if (current) {
          localDb.ministry_members = (localDb.ministry_members || []).map((item: any) =>
            item.id === current.id
              ? { ...item, role_title: 'Department Leader', status: 'active', duty: item.duty || 'Ministry leadership and team oversight' }
              : item
          );
        } else {
          localDb.ministry_members = [...(localDb.ministry_members || []), {
            id: createMockUuid(),
            ministry_id: existing.id,
            member_id: leader.id,
            role_title: 'Department Leader',
            duty: 'Ministry leadership and team oversight',
            status: 'active',
            joined_at: new Date().toISOString().slice(0, 10),
            created_by_profile_id: actor.id,
            created_at: new Date().toISOString()
          }];
        }
      }
      updated.member_count = (localDb.ministry_members || []).filter((item: any) =>
        item.ministry_id === existing.id && ['active', 'on_leave', 'in_training'].includes(item.status)
      ).length;
      localDb.ministries = (localDb.ministries || []).map((item: any) => item.id === existing.id ? updated : item);
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('ministry_definitions_updated'));
      return { data: updated, error: null };
    }

    if (functionName === 'set_ministry_image_url') {
      const existing = (localDb.ministries || []).find((item: any) => item.id === args.p_ministry_id && item.status === 'active');
      if (!existing) return { data: null, error: { code: '23503', message: 'The selected ministry is unavailable or inactive.' } };
      if (!canManageMinistryBranch(existing.branch_id ?? null)) return { data: null, error: { code: '42501', message: 'You do not have permission to update this ministry.' } };
      const imageUrl = String(args.p_image_url || '').trim();
      if (imageUrl && !(
        (/^https:\/\//i.test(imageUrl) && imageUrl.length <= 2048) ||
        (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(imageUrl) && imageUrl.length <= 1400000)
      )) {
        return { data: null, error: { code: '22023', message: 'Choose a JPG, PNG or WebP image up to 1 MB, or enter a valid HTTPS image URL.' } };
      }
      const updated = { ...existing, image_url: imageUrl || null, updated_at: new Date().toISOString() };
      localDb.ministries = (localDb.ministries || []).map((item: any) => item.id === existing.id ? updated : item);
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('ministry_definitions_updated'));
      return { data: updated, error: null };
    }

    if (functionName === 'archive_ministry') {
      const existing = (localDb.ministries || []).find((item: any) => item.id === args.p_ministry_id);
      if (!existing) return { data: null, error: { code: '23503', message: 'The selected ministry does not exist.' } };
      if (!canManageMinistryBranch(existing.branch_id ?? null)) return { data: null, error: { code: '42501', message: 'You do not have permission to archive this ministry.' } };
      const updated = { ...existing, status: 'archived', updated_at: new Date().toISOString() };
      localDb.ministries = (localDb.ministries || []).map((item: any) => item.id === existing.id ? updated : item);
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('ministry_definitions_updated'));
      return { data: updated, error: null };
    }

    if (functionName === 'manage_cell') {
      const {
        p_action,
        p_cell_id = null,
        p_branch_id = null,
        p_name = null,
        p_description = null,
        p_location = null,
        p_meeting_day = null,
        p_meeting_time = null,
        p_leader_id = null,
        p_status = null
      } = args;
      const action = String(p_action || '').trim().toLowerCase();
      if (!['create', 'update', 'archive', 'reactivate'].includes(action)) {
        return { data: null, error: { code: '22023', message: 'Unsupported cell operation.' } };
      }
      const canManageCellBranch = (branchId: string | null) => {
        if (!branchId) return false;
        if (canManageMinistryBranch(branchId)) return true;
        const branch = (localDb.church_branches || []).find((item: any) => item.id === branchId);
        return actorBranchAssignments.some((item: any) =>
          item.scope_type === 'church' ||
          (item.scope_type === 'branch' && item.branch_id === branchId) ||
          (item.scope_type === 'district' && Boolean(branch?.district_id) && item.district_id === branch.district_id)
        );
      };
      const now = new Date().toISOString();

      if (action === 'create') {
        if (!p_branch_id) return { data: null, error: { code: '22023', message: 'A branch is required for every cell group.' } };
        if (!canManageCellBranch(p_branch_id)) {
          return { data: null, error: { code: '42501', message: 'You do not have permission to create cell groups in this branch.' } };
        }
        const branch = (localDb.church_branches || []).find((item: any) => item.id === p_branch_id && (item.status || 'active') === 'active');
        if (!branch) return { data: null, error: { code: '23503', message: 'The selected branch is unavailable or inactive.' } };

        const name = String(p_name || '').trim();
        if (name.length < 2 || name.length > 120) {
          return { data: null, error: { code: '22023', message: 'Cell name must contain between 2 and 120 characters.' } };
        }
        const duplicate = (localDb.cells || []).some((item: any) =>
          item.branch_id === p_branch_id && String(item.name || '').trim().toLowerCase() === name.toLowerCase()
        );
        if (duplicate) {
          return { data: null, error: { code: '23505', message: 'A cell with this name already exists in the selected branch.' } };
        }
        const nextStatus = String(p_status || 'active').trim().toLowerCase();
        if (!['active', 'inactive'].includes(nextStatus)) {
          return { data: null, error: { code: '22023', message: 'Invalid initial cell status.' } };
        }

        if (p_leader_id) {
          const leader = (localDb.profiles || []).find((item: any) =>
            item.id === p_leader_id &&
            item.record_status !== 'archived' &&
            item.membership_status === 'active'
          );
          if (!leader) return { data: null, error: { code: '23503', message: 'The selected cell leader must be an active congregation member.' } };
          if (leader.branch_id !== p_branch_id) {
            return { data: null, error: { code: '23514', message: 'The selected cell leader must belong to the cell branch.' } };
          }
          const inAnotherActiveCell = (localDb.cell_members || []).some((cm: any) =>
            cm.member_id === p_leader_id && cm.branch_id === p_branch_id && cm.status === 'active'
          );
          if (inAnotherActiveCell) {
            return { data: null, error: { code: '23505', message: 'This member already belongs to another active cell in this branch.' } };
          }
        }

        const created: CellGroup = {
          id: createMockUuid(),
          branch_id: p_branch_id,
          name,
          description: String(p_description || '').trim() || null,
          location: String(p_location || '').trim() || null,
          meeting_day: String(p_meeting_day || '').trim() || null,
          meeting_time: String(p_meeting_time || '').trim() || null,
          leader_id: p_leader_id || null,
          status: nextStatus as CellGroup['status'],
          created_at: now,
          updated_at: now
        };
        localDb.cells = [...(localDb.cells || []), created];

        if (p_leader_id) {
          localDb.cell_members = [
            ...(localDb.cell_members || []),
            {
              id: createMockUuid(),
              cell_id: created.id,
              member_id: p_leader_id,
              branch_id: p_branch_id,
              role: 'leader',
              joined_at: now.slice(0, 10),
              status: 'active'
            }
          ];
        }
        localDb.audit_logs = [
          ...(localDb.audit_logs || []),
          {
            id: createMockUuid(),
            actor_profile_id: actor.id,
            action: 'cell.created',
            entity_type: 'cell',
            entity_id: created.id,
            branch_id: created.branch_id,
            details: { name: created.name, leader_id: created.leader_id, status: created.status },
            created_at: now
          }
        ];
        saveLocalDatabase(localDb);
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_cells_updated', { detail: { cellId: created.id } }));
        return { data: created, error: null };
      }

      if (!p_cell_id) return { data: null, error: { code: '22023', message: 'A cell identifier is required.' } };
      const existingCell = (localDb.cells || []).find((item: any) => item.id === p_cell_id);
      if (!existingCell) return { data: null, error: { code: '23503', message: 'The selected cell group could not be found.' } };
      if (!canManageCellBranch(existingCell.branch_id)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to manage this cell group.' } };
      }

      if (action === 'archive') {
        if (existingCell.status === 'archived') return { data: existingCell, error: null };
        const updatedCell = { ...existingCell, status: 'archived', updated_at: now };
        localDb.cells = (localDb.cells || []).map((item: any) => item.id === existingCell.id ? updatedCell : item);
        localDb.audit_logs = [
          ...(localDb.audit_logs || []),
          {
            id: createMockUuid(),
            actor_profile_id: actor.id,
            action: 'cell.archived',
            entity_type: 'cell',
            entity_id: updatedCell.id,
            branch_id: updatedCell.branch_id,
            details: { name: updatedCell.name },
            created_at: now
          }
        ];
        saveLocalDatabase(localDb);
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_cells_updated', { detail: { cellId: updatedCell.id } }));
        return { data: updatedCell, error: null };
      }

      if (action === 'reactivate') {
        const branch = (localDb.church_branches || []).find((item: any) => item.id === existingCell.branch_id && (item.status || 'active') === 'active');
        if (!branch) {
          return { data: null, error: { code: '23503', message: 'Cannot reactivate a cell under an inactive or archived branch.' } };
        }
        const leaderStillValid = existingCell.leader_id
          ? (localDb.profiles || []).some((item: any) =>
              item.id === existingCell.leader_id &&
              item.record_status !== 'archived' &&
              item.membership_status === 'active' &&
              item.branch_id === existingCell.branch_id
            )
          : false;
        const updatedCell = {
          ...existingCell,
          leader_id: leaderStillValid ? existingCell.leader_id : null,
          status: 'active',
          updated_at: now
        };
        localDb.cells = (localDb.cells || []).map((item: any) => item.id === existingCell.id ? updatedCell : item);
        localDb.audit_logs = [
          ...(localDb.audit_logs || []),
          {
            id: createMockUuid(),
            actor_profile_id: actor.id,
            action: 'cell.reactivated',
            entity_type: 'cell',
            entity_id: updatedCell.id,
            branch_id: updatedCell.branch_id,
            details: { name: updatedCell.name },
            created_at: now
          }
        ];
        saveLocalDatabase(localDb);
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_cells_updated', { detail: { cellId: updatedCell.id } }));
        return { data: updatedCell, error: null };
      }

      // action === 'update'
      if (existingCell.status === 'archived') {
        return { data: null, error: { code: '23503', message: 'Archived cell groups cannot be edited directly. Reactivate the cell first.' } };
      }
      const nextName = String(p_name || '').trim() || existingCell.name;
      if (nextName.length < 2 || nextName.length > 120) {
        return { data: null, error: { code: '22023', message: 'Cell name must contain between 2 and 120 characters.' } };
      }
      const duplicate = (localDb.cells || []).some((item: any) =>
        item.branch_id === existingCell.branch_id &&
        item.id !== existingCell.id &&
        String(item.name || '').trim().toLowerCase() === nextName.toLowerCase()
      );
      if (duplicate) {
        return { data: null, error: { code: '23505', message: 'A cell with this name already exists in the selected branch.' } };
      }
      const nextStatus = p_status ? String(p_status).trim().toLowerCase() : existingCell.status;
      if (!['active', 'inactive'].includes(nextStatus)) {
        return { data: null, error: { code: '22023', message: 'Invalid cell status update.' } };
      }
      if (p_leader_id) {
        const leader = (localDb.profiles || []).find((item: any) =>
          item.id === p_leader_id &&
          item.record_status !== 'archived' &&
          item.membership_status === 'active'
        );
        if (!leader) return { data: null, error: { code: '23503', message: 'The selected cell leader must be an active congregation member.' } };
        if (leader.branch_id !== existingCell.branch_id) {
          return { data: null, error: { code: '23514', message: 'The selected cell leader must belong to the cell branch.' } };
        }
        const inAnotherActiveCell = (localDb.cell_members || []).some((cm: any) =>
          cm.member_id === p_leader_id &&
          cm.branch_id === existingCell.branch_id &&
          cm.status === 'active' &&
          cm.cell_id !== existingCell.id
        );
        if (inAnotherActiveCell) {
          return { data: null, error: { code: '23505', message: 'This member already belongs to another active cell in this branch.' } };
        }
      }

      const oldLeaderId = existingCell.leader_id || null;
      const updatedCell: CellGroup = {
        ...existingCell,
        name: nextName,
        description: p_description === null ? existingCell.description : (String(p_description).trim() || null),
        location: p_location === null ? existingCell.location : (String(p_location).trim() || null),
        meeting_day: p_meeting_day === null ? existingCell.meeting_day : (String(p_meeting_day).trim() || null),
        meeting_time: p_meeting_time === null ? existingCell.meeting_time : (String(p_meeting_time).trim() || null),
        leader_id: p_leader_id || null,
        status: nextStatus as CellGroup['status'],
        updated_at: now
      };
      localDb.cells = (localDb.cells || []).map((item: any) => item.id === existingCell.id ? updatedCell : item);

      if (oldLeaderId && oldLeaderId !== updatedCell.leader_id) {
        localDb.cell_members = (localDb.cell_members || []).map((cm: any) =>
          cm.cell_id === existingCell.id && cm.member_id === oldLeaderId && cm.role === 'leader' && cm.status === 'active'
            ? { ...cm, role: 'member' }
            : cm
        );
      }
      if (updatedCell.leader_id) {
        const existingPair = (localDb.cell_members || []).find((cm: any) =>
          cm.cell_id === existingCell.id && cm.member_id === updatedCell.leader_id
        );
        if (existingPair) {
          localDb.cell_members = (localDb.cell_members || []).map((cm: any) =>
            cm.id === existingPair.id
              ? {
                  ...cm,
                  role: 'leader',
                  status: 'active',
                  joined_at: cm.status === 'active' ? cm.joined_at : now.slice(0, 10)
                }
              : cm
          );
        } else {
          localDb.cell_members = [
            ...(localDb.cell_members || []),
            {
              id: createMockUuid(),
              cell_id: existingCell.id,
              member_id: updatedCell.leader_id,
              branch_id: existingCell.branch_id,
              role: 'leader',
              joined_at: now.slice(0, 10),
              status: 'active'
            }
          ];
        }
      }
      localDb.audit_logs = [
        ...(localDb.audit_logs || []),
        {
          id: createMockUuid(),
          actor_profile_id: actor.id,
          action: 'cell.updated',
          entity_type: 'cell',
          entity_id: updatedCell.id,
          branch_id: updatedCell.branch_id,
          details: { name: updatedCell.name, previous_leader_id: oldLeaderId, leader_id: updatedCell.leader_id, status: updatedCell.status },
          created_at: now
        }
      ];
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_cells_updated', { detail: { cellId: updatedCell.id } }));
      return { data: updatedCell, error: null };
    }

    if (functionName === 'manage_cell_member') {
      const {
        p_action,
        p_cell_id,
        p_member_id,
        p_role = 'member',
        p_status = 'active'
      } = args;
      const action = String(p_action || '').trim().toLowerCase();
      const role = String(p_role || 'member').trim().toLowerCase();
      const status = String(p_status || 'active').trim().toLowerCase();
      if (!['assign', 'update', 'deactivate'].includes(action)) {
        return { data: null, error: { code: '22023', message: 'Unsupported cell roster operation.' } };
      }
      if (!p_cell_id || !p_member_id) {
        return { data: null, error: { code: '22023', message: 'A cell group and congregation member are required.' } };
      }
      const cell = (localDb.cells || []).find((item: any) => item.id === p_cell_id);
      if (!cell) return { data: null, error: { code: '23503', message: 'The selected cell group could not be found.' } };

      const memberAssignments = getActorAssignmentsForPermission('manage_members');
      const branch = (localDb.church_branches || []).find((item: any) => item.id === cell.branch_id);
      const canManageRoster =
        canManageMinistryBranch(cell.branch_id) ||
        [...memberAssignments, ...actorBranchAssignments].some((item: any) =>
          item.scope_type === 'church' ||
          (item.scope_type === 'branch' && item.branch_id === cell.branch_id) ||
          (item.scope_type === 'district' && Boolean(branch?.district_id) && item.district_id === branch.district_id)
        );
      if (!canManageRoster) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to manage this cell roster.' } };
      }
      if (!['member', 'assistant_leader', 'leader'].includes(role)) {
        return { data: null, error: { code: '22023', message: 'Invalid cell role.' } };
      }
      const existing = (localDb.cell_members || []).find((item: any) =>
        item.cell_id === p_cell_id && item.member_id === p_member_id
      );
      const now = new Date().toISOString();

      if (action === 'assign') {
        if (cell.status !== 'active') {
          return { data: null, error: { code: '23503', message: 'Members can only be assigned to active cell groups.' } };
        }
        const member = (localDb.profiles || []).find((item: any) =>
          item.id === p_member_id && item.record_status !== 'archived' && item.membership_status === 'active'
        );
        if (!member) {
          return { data: null, error: { code: '23503', message: 'Only active congregation members can be assigned to a cell.' } };
        }
        if (member.branch_id !== cell.branch_id) {
          return { data: null, error: { code: '23514', message: 'Members can only belong to cells within their assigned branch.' } };
        }
        if (existing && existing.status === 'active') {
          return { data: null, error: { code: '23505', message: 'This member is already active in this cell group.' } };
        }
        const inAnotherActiveCell = (localDb.cell_members || []).some((cm: any) =>
          cm.member_id === p_member_id && cm.branch_id === cell.branch_id && cm.status === 'active' && cm.cell_id !== p_cell_id
        );
        if (inAnotherActiveCell) {
          return { data: null, error: { code: '23505', message: 'This member is already active in another cell within this branch.' } };
        }
        if (role === 'leader' && cell.leader_id !== p_member_id) {
          if (cell.leader_id) {
            localDb.cell_members = (localDb.cell_members || []).map((cm: any) =>
              cm.cell_id === p_cell_id && cm.member_id === cell.leader_id && cm.role === 'leader' && cm.status === 'active'
                ? { ...cm, role: 'member' }
                : cm
            );
          }
          localDb.cells = (localDb.cells || []).map((c: any) =>
            c.id === p_cell_id ? { ...c, leader_id: p_member_id, updated_at: now } : c
          );
        }
        let entry: CellMember;
        if (existing) {
          entry = { ...existing, role: role as CellMember['role'], status: 'active', joined_at: now.slice(0, 10) };
          localDb.cell_members = (localDb.cell_members || []).map((cm: any) => cm.id === existing.id ? entry : cm);
        } else {
          entry = {
            id: createMockUuid(),
            cell_id: p_cell_id,
            member_id: p_member_id,
            branch_id: cell.branch_id,
            role: role as CellMember['role'],
            joined_at: now.slice(0, 10),
            status: 'active',
            created_at: now
          };
          localDb.cell_members = [...(localDb.cell_members || []), entry];
        }
        localDb.audit_logs = [
          ...(localDb.audit_logs || []),
          {
            id: createMockUuid(),
            actor_profile_id: actor.id,
            action: 'cell.member_assigned',
            entity_type: 'cell_member',
            entity_id: entry.id,
            branch_id: cell.branch_id,
            details: { cell_id: p_cell_id, member_id: p_member_id, role: entry.role, status: entry.status },
            created_at: now
          }
        ];
        saveLocalDatabase(localDb);
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_cells_updated', { detail: { cellId: p_cell_id } }));
        return { data: entry, error: null };
      }

      if (action === 'update') {
        if (!existing) return { data: null, error: { code: '23503', message: 'The cell membership record could not be found.' } };
        if (cell.status !== 'active') {
          return { data: null, error: { code: '23503', message: 'Cannot update cell membership for an inactive or archived cell.' } };
        }
        if (!['active', 'inactive'].includes(status)) {
          return { data: null, error: { code: '22023', message: 'Invalid cell membership status.' } };
        }
        if (status === 'active') {
          const member = (localDb.profiles || []).find((item: any) =>
            item.id === p_member_id && item.record_status !== 'archived' && item.membership_status === 'active'
          );
          if (!member) {
            return { data: null, error: { code: '23503', message: 'Suspended or archived congregation members cannot remain active on a cell roster.' } };
          }
          if (member.branch_id !== cell.branch_id) {
            return { data: null, error: { code: '23514', message: 'Active cell members must belong to the cell branch.' } };
          }
          const inAnotherActiveCell = (localDb.cell_members || []).some((cm: any) =>
            cm.member_id === p_member_id && cm.branch_id === cell.branch_id && cm.status === 'active' && cm.cell_id !== p_cell_id
          );
          if (inAnotherActiveCell) {
            return { data: null, error: { code: '23505', message: 'This member is already active in another cell within this branch.' } };
          }
        }
        if (status === 'active' && role === 'leader') {
          if (cell.leader_id && cell.leader_id !== p_member_id) {
            localDb.cell_members = (localDb.cell_members || []).map((cm: any) =>
              cm.cell_id === p_cell_id && cm.member_id === cell.leader_id && cm.role === 'leader' && cm.status === 'active'
                ? { ...cm, role: 'member' }
                : cm
            );
          }
          localDb.cells = (localDb.cells || []).map((c: any) =>
            c.id === p_cell_id ? { ...c, leader_id: p_member_id, updated_at: now } : c
          );
        } else if (cell.leader_id === p_member_id && (status !== 'active' || role !== 'leader')) {
          localDb.cells = (localDb.cells || []).map((c: any) =>
            c.id === p_cell_id ? { ...c, leader_id: null, updated_at: now } : c
          );
        }
        const entry: CellMember = {
          ...existing,
          role: role as CellMember['role'],
          status: status as CellMember['status']
        };
        localDb.cell_members = (localDb.cell_members || []).map((cm: any) => cm.id === existing.id ? entry : cm);
        localDb.audit_logs = [
          ...(localDb.audit_logs || []),
          {
            id: createMockUuid(),
            actor_profile_id: actor.id,
            action: 'cell.member_updated',
            entity_type: 'cell_member',
            entity_id: entry.id,
            branch_id: cell.branch_id,
            details: { cell_id: p_cell_id, member_id: p_member_id, role: entry.role, status: entry.status },
            created_at: now
          }
        ];
        saveLocalDatabase(localDb);
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_cells_updated', { detail: { cellId: p_cell_id } }));
        return { data: entry, error: null };
      }

      // action === 'deactivate'
      if (!existing) return { data: null, error: { code: '23503', message: 'The cell membership record could not be found.' } };
      if (cell.status === 'archived') {
        return { data: null, error: { code: '23503', message: 'Cannot modify membership of an archived cell.' } };
      }
      if (cell.leader_id === p_member_id) {
        localDb.cells = (localDb.cells || []).map((c: any) =>
          c.id === p_cell_id ? { ...c, leader_id: null, updated_at: now } : c
        );
      }
      const entry: CellMember = {
        ...existing,
        status: 'inactive',
        role: existing.role === 'leader' ? 'member' : existing.role
      };
      localDb.cell_members = (localDb.cell_members || []).map((cm: any) => cm.id === existing.id ? entry : cm);
      localDb.audit_logs = [
        ...(localDb.audit_logs || []),
        {
          id: createMockUuid(),
          actor_profile_id: actor.id,
          action: 'cell.member_deactivated',
          entity_type: 'cell_member',
          entity_id: entry.id,
          branch_id: cell.branch_id,
          details: { cell_id: p_cell_id, member_id: p_member_id },
          created_at: now
        }
      ];
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_cells_updated', { detail: { cellId: p_cell_id } }));
      return { data: entry, error: null };
    }

    if (functionName === 'leave_ministry_membership') {
      const { p_ministry_id, p_reason = null } = args;
      const ministry = (localDb.ministries || []).find((item: any) => item.id === p_ministry_id);
      if (!ministry) return { data: null, error: { code: '23503', message: 'The selected ministry does not exist.' } };
      if (ministry.status === 'archived') return { data: null, error: { code: '23503', message: 'Cannot leave an archived ministry.' } };
      if (ministry.leader_id === actor.id) {
        return { data: null, error: { code: '22023', message: 'Please arrange a replacement ministry leader before stepping down.' } };
      }
      const existing = (localDb.ministry_members || []).find((item: any) =>
        item.ministry_id === p_ministry_id &&
        item.member_id === actor.id &&
        ['active', 'on_leave', 'in_training'].includes(item.status)
      );
      if (!existing) {
        return { data: null, error: { code: '23503', message: 'You do not have an active assignment on this ministry roster.' } };
      }
      const now = new Date().toISOString();
      const updatedEntry = { ...existing, status: 'inactive' };
      localDb.ministry_members = (localDb.ministry_members || []).map((item: any) =>
        item.id === existing.id ? updatedEntry : item
      );
      const nextCount = (localDb.ministry_members || []).filter((item: any) =>
        item.ministry_id === p_ministry_id && ['active', 'on_leave', 'in_training'].includes(item.status)
      ).length;
      localDb.ministries = (localDb.ministries || []).map((item: any) =>
        item.id === p_ministry_id ? { ...item, member_count: nextCount, updated_at: now } : item
      );
      localDb.audit_logs = [
        ...(localDb.audit_logs || []),
        {
          id: createMockUuid(),
          actor_profile_id: actor.id,
          action: 'ministry.member_left',
          entity_type: 'ministry_member',
          entity_id: updatedEntry.id,
          branch_id: ministry.branch_id ?? null,
          details: { ministry_id: p_ministry_id, ministry_name: ministry.name, reason: p_reason || null },
          created_at: now
        }
      ];
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('ministry_join_requests_updated'));
      return { data: updatedEntry, error: null };
    }

    if (functionName === 'manage_welfare_case') {
      const { p_action, p_case_id, p_member_id, p_case_type, p_reason, p_restricted_description, p_priority, p_status, p_assigned_to_profile_id } = args;
      const assignments = getActorAssignmentsForPermission('manage_welfare');
      const canManageWelfareBranch = (branchId: string | null | undefined) => {
        if (!branchId) return assignments.some((item: any) => item.scope_type === 'church');
        const branch = (localDb.church_branches || []).find((item: any) => item.id === branchId);
        return assignments.some((item: any) =>
          item.scope_type === 'church' ||
          (item.scope_type === 'branch' && item.branch_id === branchId) ||
          (item.scope_type === 'district' && Boolean(branch?.district_id) && item.district_id === branch.district_id)
        );
      };
      if (p_action === 'create') {
        const member = (localDb.profiles || []).find((item: any) => item.id === (p_member_id || actor.id) && item.record_status !== 'archived');
        if (!member) return { data: null, error: { code: '23503', message: 'The selected church member is unavailable.' } };
        if (member.id !== actor.id && !canManageWelfareBranch(member.branch_id)) return { data: null, error: { code: '42501', message: 'You do not have permission to submit a welfare case for this member.' } };
        if (!String(p_case_type || '').trim() || !String(p_reason || '').trim()) return { data: null, error: { code: '22023', message: 'Welfare case type and reason are required.' } };
        if (!['low', 'normal', 'high', 'urgent'].includes(p_priority || 'normal')) return { data: null, error: { code: '22023', message: 'Invalid welfare case priority.' } };
        const created = { id: createMockUuid(), member_id: member.id, branch_id: member.branch_id || null, case_type: String(p_case_type).trim(), reason: String(p_reason).trim(), restricted_description: p_restricted_description || null, priority: p_priority || 'normal', status: 'submitted', created_by_profile_id: actor.id, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
        localDb.welfare_cases = [...(localDb.welfare_cases || []), created];
        saveLocalDatabase(localDb);
        return { data: created, error: null };
      }
      const existing = (localDb.welfare_cases || []).find((item: any) => item.id === p_case_id);
      if (!existing) return { data: null, error: { code: 'P0002', message: 'The welfare case could not be found.' } };
      if (!canManageWelfareBranch(existing.branch_id)) return { data: null, error: { code: '42501', message: 'You do not have permission to manage this welfare case.' } };
      if (p_status && !['submitted', 'under_review', 'approved', 'rejected', 'completed', 'closed'].includes(p_status)) return { data: null, error: { code: '22023', message: 'Invalid welfare case status.' } };
      if (p_assigned_to_profile_id) {
        const assignee = (localDb.profiles || []).find((item: any) => item.id === p_assigned_to_profile_id && item.record_status !== 'archived');
        if (!assignee || assignee.branch_id !== existing.branch_id) return { data: null, error: { code: '22023', message: 'The assigned welfare officer must be active in the case branch.' } };
      }
      const updated = { ...existing, status: p_status || existing.status, priority: p_priority || existing.priority, assigned_to_profile_id: p_assigned_to_profile_id || existing.assigned_to_profile_id, restricted_description: p_restricted_description === null || p_restricted_description === undefined ? existing.restricted_description : (String(p_restricted_description).trim() || null), updated_at: new Date().toISOString() };
      localDb.welfare_cases = (localDb.welfare_cases || []).map((item: any) => item.id === existing.id ? updated : item);
      saveLocalDatabase(localDb);
      return { data: updated, error: null };
    }

    if (functionName === 'manage_welfare_campaign') {
      const { p_action, p_campaign_id, p_branch_id, p_campaign_name, p_beneficiary, p_purpose, p_target_amount, p_expected_contribution, p_currency_code, p_deadline, p_status } = args;
      const assignments = getActorAssignmentsForPermission('manage_welfare');
      const canManageWelfareBranch = (branchId: string | null | undefined) => {
        if (!branchId) return assignments.some((item: any) => item.scope_type === 'church');
        const branch = (localDb.church_branches || []).find((item: any) => item.id === branchId);
        return assignments.some((item: any) =>
          item.scope_type === 'church' ||
          (item.scope_type === 'branch' && item.branch_id === branchId) ||
          (item.scope_type === 'district' && Boolean(branch?.district_id) && item.district_id === branch.district_id)
        );
      };
      if (p_action === 'create') {
        if (!String(p_campaign_name || '').trim() || p_target_amount === null || Number(p_target_amount) < 0 || Number(p_expected_contribution || 0) < 0) return { data: null, error: { code: '22023', message: 'Campaign name and non-negative target/contribution amounts are required.' } };
        if (!canManageWelfareBranch(p_branch_id)) return { data: null, error: { code: '42501', message: 'You do not have permission to manage welfare campaigns in this scope.' } };
        const created = { id: createMockUuid(), branch_id: p_branch_id || null, campaign_name: String(p_campaign_name).trim(), beneficiary: p_beneficiary || null, purpose: p_purpose || null, target_amount: Number(p_target_amount), expected_contribution: Number(p_expected_contribution || 0), currency_code: p_currency_code || 'SLE', deadline: p_deadline || null, status: p_status || 'draft', created_by_profile_id: actor.id, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
        localDb.welfare_campaigns = [...(localDb.welfare_campaigns || []), created];
        saveLocalDatabase(localDb);
        return { data: created, error: null };
      }
      const existing = (localDb.welfare_campaigns || []).find((item: any) => item.id === p_campaign_id);
      if (!existing) return { data: null, error: { code: 'P0002', message: 'The welfare campaign could not be found.' } };
      if (!canManageWelfareBranch(existing.branch_id)) return { data: null, error: { code: '42501', message: 'You do not have permission to manage this welfare campaign.' } };
      const updated = { ...existing, campaign_name: p_campaign_name || existing.campaign_name, beneficiary: p_beneficiary === null ? existing.beneficiary : p_beneficiary, purpose: p_purpose === null ? existing.purpose : p_purpose, target_amount: p_target_amount ?? existing.target_amount, expected_contribution: p_expected_contribution ?? existing.expected_contribution, deadline: p_deadline ?? existing.deadline, status: p_status || existing.status, updated_at: new Date().toISOString() };
      localDb.welfare_campaigns = (localDb.welfare_campaigns || []).map((item: any) => item.id === existing.id ? updated : item);
      saveLocalDatabase(localDb);
      return { data: updated, error: null };
    }

    if (functionName === 'record_welfare_contribution') {
      const { p_campaign_id, p_financial_document_id, p_contributing_member_id, p_contribution_date } = args;
      const campaign = (localDb.welfare_campaigns || []).find((item: any) => item.id === p_campaign_id && item.status === 'active');
      const assignments = getActorAssignmentsForPermission('manage_welfare');
      const branch = (localDb.church_branches || []).find((item: any) => item.id === campaign?.branch_id);
      const canManage = campaign && assignments.some((item: any) => item.scope_type === 'church' || (item.scope_type === 'branch' && item.branch_id === campaign.branch_id) || (item.scope_type === 'district' && branch?.district_id && item.district_id === branch.district_id));
      if (!campaign) return { data: null, error: { code: '23503', message: 'The welfare campaign is not active.' } };
      if (!canManage) return { data: null, error: { code: '42501', message: 'You do not have permission to record welfare contributions for this campaign.' } };
      const document = (localDb.financial_documents || []).find((item: any) => item.id === p_financial_document_id);
      if (!document || document.status !== 'posted' || !['receipt', 'adjustment'].includes(document.document_type)) return { data: null, error: { code: '23514', message: 'A posted receipt or adjustment document is required for a welfare contribution.' } };
      if (document.currency_code !== campaign.currency_code || (campaign.branch_id && document.branch_id !== campaign.branch_id)) return { data: null, error: { code: '23514', message: 'Contribution currency or branch does not match the campaign.' } };
      const member = p_contributing_member_id ? (localDb.profiles || []).find((item: any) => item.id === p_contributing_member_id) : null;
      if (p_contributing_member_id && (!member || document.profile_id !== member.id || (campaign.branch_id && member.branch_id !== campaign.branch_id))) return { data: null, error: { code: '23514', message: 'The receipt must identify the same member in the campaign branch.' } };
      const created = { id: createMockUuid(), campaign_id: p_campaign_id, contributing_member_id: p_contributing_member_id || null, financial_document_id: p_financial_document_id, contribution_date: p_contribution_date || new Date().toISOString().slice(0, 10), created_at: new Date().toISOString() };
      localDb.welfare_contributions = [...(localDb.welfare_contributions || []), created];
      saveLocalDatabase(localDb);
      return { data: created, error: null };
    }

    if (functionName === 'record_welfare_assistance') {
      const { p_case_id, p_assistance_type, p_financial_document_id, p_description } = args;
      const welfareCase = (localDb.welfare_cases || []).find((item: any) => item.id === p_case_id);
      const assignments = getActorAssignmentsForPermission('manage_welfare');
      const branch = (localDb.church_branches || []).find((item: any) => item.id === welfareCase?.branch_id);
      const canManage = welfareCase && assignments.some((item: any) => item.scope_type === 'church' || (item.scope_type === 'branch' && item.branch_id === welfareCase.branch_id) || (item.scope_type === 'district' && branch?.district_id && item.district_id === branch.district_id));
      if (!welfareCase) return { data: null, error: { code: 'P0002', message: 'The welfare case could not be found.' } };
      if (!canManage) return { data: null, error: { code: '42501', message: 'You do not have permission to record assistance for this case.' } };
      if (!['approved', 'completed'].includes(welfareCase.status)) return { data: null, error: { code: '22023', message: 'Only approved welfare cases can receive assistance.' } };
      const document = (localDb.financial_documents || []).find((item: any) => item.id === p_financial_document_id);
      if (!document || document.status !== 'posted' || !['payment', 'adjustment'].includes(document.document_type) || (welfareCase.branch_id && document.branch_id !== welfareCase.branch_id)) return { data: null, error: { code: '23514', message: 'A posted payment or adjustment document in the case branch is required.' } };
      const created = { id: createMockUuid(), case_id: p_case_id, assistance_type: p_assistance_type, financial_document_id: p_financial_document_id, description: p_description || null, approved_by_profile_id: actor.id, provided_at: new Date().toISOString(), created_at: new Date().toISOString() };
      localDb.welfare_assistance = [...(localDb.welfare_assistance || []), created];
      saveLocalDatabase(localDb);
      return { data: created, error: null };
    }

    if (functionName === 'get_my_welfare_scopes') {
      const writeAssignments = [
        ...getActorAssignmentsForPermission('manage_welfare'),
        ...getActorAssignmentsForPermission('manage_finances')
      ];
      const readAssignments = [
        ...writeAssignments,
        ...getActorAssignmentsForPermission('view_finances')
      ];
      const hasChurch = readAssignments.some((item: any) => item.scope_type === 'church');
      const scopes: Array<{ scope_type: string; scope_id: string | null; scope_name: string; district_id: string | null; branch_id: string | null }> = [];
      if (hasChurch) {
        scopes.push({ scope_type: 'church', scope_id: null, scope_name: 'General Church (Church-wide)', district_id: null, branch_id: null });
      }
      for (const dist of (localDb.districts || []).filter((d: any) => !d.status || d.status === 'active')) {
        if (hasChurch || readAssignments.some((item: any) => item.scope_type === 'district' && item.district_id === dist.id)) {
          scopes.push({ scope_type: 'district', scope_id: dist.id, scope_name: dist.name, district_id: dist.id, branch_id: null });
        }
      }
      for (const branch of (localDb.church_branches || []).filter((b: any) => !b.status || b.status === 'active')) {
        if (
          hasChurch ||
          readAssignments.some((item: any) =>
            (item.scope_type === 'branch' && item.branch_id === branch.id) ||
            (item.scope_type === 'district' && Boolean(branch.district_id) && item.district_id === branch.district_id)
          )
        ) {
          scopes.push({ scope_type: 'branch', scope_id: branch.id, scope_name: branch.name, district_id: branch.district_id || null, branch_id: branch.id });
        }
      }
      return { data: scopes, error: null };
    }

    if (functionName === 'manage_general_welfare_campaign') {
      const {
        p_action, p_campaign_id, p_scope_type, p_scope_id, p_campaign_kind,
        p_welfare_reason, p_campaign_name, p_beneficiary_member_id, p_beneficiary,
        p_purpose, p_target_amount, p_expected_contribution, p_currency_code,
        p_deadline, p_status, p_task_target_scope, p_branch_quotas
      } = args;
      const writeAssignments = [
        ...getActorAssignmentsForPermission('manage_welfare'),
        ...getActorAssignmentsForPermission('manage_finances')
      ];
      const canManageWelfareScope = (scopeType: string, scopeId: string | null | undefined) => {
        if (scopeType === 'church') return writeAssignments.some((item: any) => item.scope_type === 'church');
        if (scopeType === 'district') {
          return writeAssignments.some((item: any) =>
            item.scope_type === 'church' || (item.scope_type === 'district' && item.district_id === scopeId)
          );
        }
        if (scopeType === 'branch') {
          const branch = (localDb.church_branches || []).find((b: any) => b.id === scopeId);
          return writeAssignments.some((item: any) =>
            item.scope_type === 'church' ||
            (item.scope_type === 'branch' && item.branch_id === scopeId) ||
            (item.scope_type === 'district' && Boolean(branch?.district_id) && item.district_id === branch.district_id)
          );
        }
        return false;
      };

      if (p_action === 'create') {
        if (!['church', 'district', 'branch'].includes(p_scope_type)) {
          return { data: null, error: { code: '22023', message: 'Invalid welfare organizational scope.' } };
        }
        if (!canManageWelfareScope(p_scope_type, p_scope_id)) {
          return { data: null, error: { code: '42501', message: 'You do not have permission to manage welfare campaigns in this scope.' } };
        }
        if (!String(p_campaign_name || '').trim() || Number(p_target_amount || 0) < 0 || Number(p_expected_contribution || 0) < 0) {
          return { data: null, error: { code: '22023', message: 'Campaign title and non-negative target amounts are required.' } };
        }
        const branch = p_scope_type === 'branch' ? (localDb.church_branches || []).find((b: any) => b.id === p_scope_id && (!b.status || b.status === 'active')) : null;
        if (p_scope_type === 'branch' && !branch) {
          return { data: null, error: { code: '23503', message: 'The selected branch is unavailable.' } };
        }
        const district = p_scope_type === 'district' ? (localDb.districts || []).find((d: any) => d.id === p_scope_id && (!d.status || d.status === 'active')) : null;
        if (p_scope_type === 'district' && !district) {
          return { data: null, error: { code: '23503', message: 'The selected district is unavailable.' } };
        }
        const createdId = createMockUuid();
        const createdCampaign = {
          id: createdId,
          scope_type: p_scope_type,
          branch_id: p_scope_type === 'branch' ? branch.id : null,
          district_id: p_scope_type === 'branch' ? (branch.district_id || null) : p_scope_type === 'district' ? district.id : null,
          campaign_kind: p_campaign_kind || 'welfare_drive',
          welfare_reason: p_welfare_reason || null,
          campaign_name: String(p_campaign_name).trim(),
          beneficiary_member_id: p_beneficiary_member_id || null,
          beneficiary: p_beneficiary ? String(p_beneficiary).trim() : null,
          purpose: p_purpose ? String(p_purpose).trim() : null,
          target_amount: Number(p_target_amount || 0),
          expected_contribution: Number(p_expected_contribution || 0),
          currency_code: p_currency_code || 'SLE',
          deadline: p_deadline || null,
          status: p_status || 'active',
          task_target_scope: p_task_target_scope || 'origin_scope_members',
          created_by_profile_id: actor.id,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        };
        localDb.welfare_campaigns = [createdCampaign, ...(localDb.welfare_campaigns || [])];

        const quotasInput = Array.isArray(p_branch_quotas) ? p_branch_quotas : [];
        const createdQuotas: any[] = [];
        for (const q of quotasInput) {
          const qBranch = (localDb.church_branches || []).find((b: any) => b.id === q.branch_id && (!b.status || b.status === 'active'));
          if (!qBranch) {
            return { data: null, error: { code: '23503', message: 'Assigned quota branch is unavailable.' } };
          }
          if (createdCampaign.scope_type === 'district' && qBranch.district_id !== createdCampaign.district_id) {
            return { data: null, error: { code: '23514', message: 'District welfare quotas can only target branches inside the campaign district.' } };
          }
          createdQuotas.push({
            id: createMockUuid(),
            campaign_id: createdId,
            branch_id: qBranch.id,
            branch_name: qBranch.name,
            district_id: qBranch.district_id || null,
            quota_amount: Number(q.quota_amount || 0),
            notes: q.notes || null,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          });
        }
        localDb.welfare_campaign_branch_quotas = [...createdQuotas, ...(localDb.welfare_campaign_branch_quotas || [])];
        saveLocalDatabase(localDb);
        return { data: { ...createdCampaign, branch_quotas: createdQuotas }, error: null };
      }

      const existing = (localDb.welfare_campaigns || []).find((item: any) => item.id === p_campaign_id);
      if (!existing) return { data: null, error: { code: 'P0002', message: 'The welfare campaign could not be found.' } };
      const existingScopeType = existing.scope_type || (existing.branch_id ? 'branch' : existing.district_id ? 'district' : 'church');
      const existingScopeId = existingScopeType === 'branch' ? existing.branch_id : existingScopeType === 'district' ? existing.district_id : null;
      if (!canManageWelfareScope(existingScopeType, existingScopeId)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to update this welfare campaign.' } };
      }
      const updated = {
        ...existing,
        campaign_name: p_campaign_name ? String(p_campaign_name).trim() : existing.campaign_name,
        campaign_kind: p_campaign_kind || existing.campaign_kind,
        welfare_reason: p_welfare_reason !== undefined ? p_welfare_reason : existing.welfare_reason,
        beneficiary_member_id: p_beneficiary_member_id !== undefined ? p_beneficiary_member_id : existing.beneficiary_member_id,
        beneficiary: p_beneficiary !== undefined ? p_beneficiary : existing.beneficiary,
        purpose: p_purpose !== undefined ? p_purpose : existing.purpose,
        target_amount: p_target_amount !== undefined && p_target_amount !== null ? Number(p_target_amount) : existing.target_amount,
        expected_contribution: p_expected_contribution !== undefined && p_expected_contribution !== null ? Number(p_expected_contribution) : existing.expected_contribution,
        deadline: p_deadline !== undefined ? p_deadline : existing.deadline,
        status: p_status || existing.status,
        task_target_scope: p_task_target_scope || existing.task_target_scope,
        updated_at: new Date().toISOString()
      };
      localDb.welfare_campaigns = (localDb.welfare_campaigns || []).map((item: any) => item.id === existing.id ? updated : item);
      let nextQuotas = (localDb.welfare_campaign_branch_quotas || []).filter((q: any) => q.campaign_id === existing.id);
      if (Array.isArray(p_branch_quotas)) {
        const replaced: any[] = [];
        for (const q of p_branch_quotas) {
          const qBranch = (localDb.church_branches || []).find((b: any) => b.id === q.branch_id && (!b.status || b.status === 'active'));
          if (!qBranch) return { data: null, error: { code: '23503', message: 'Assigned quota branch is unavailable.' } };
          replaced.push({
            id: createMockUuid(),
            campaign_id: existing.id,
            branch_id: qBranch.id,
            branch_name: qBranch.name,
            district_id: qBranch.district_id || null,
            quota_amount: Number(q.quota_amount || 0),
            notes: q.notes || null,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          });
        }
        localDb.welfare_campaign_branch_quotas = [
          ...replaced,
          ...(localDb.welfare_campaign_branch_quotas || []).filter((q: any) => q.campaign_id !== existing.id)
        ];
        nextQuotas = replaced;
      }
      saveLocalDatabase(localDb);
      return { data: { ...updated, branch_quotas: nextQuotas }, error: null };
    }

    if (functionName === 'record_welfare_passbook_entry') {
      const {
        p_scope_type, p_scope_id, p_campaign_id, p_quota_branch_id, p_member_id,
        p_member_name, p_entry_source, p_category, p_welfare_reason, p_special_support_purpose,
        p_period_month_year, p_pledged_amount, p_amount, p_currency_code,
        p_payment_method, p_transaction_ref, p_financial_document_id,
        p_notes, p_entry_date, p_welfare_card_number
      } = args;
      const writeAssignments = [
        ...getActorAssignmentsForPermission('manage_welfare'),
        ...getActorAssignmentsForPermission('manage_finances')
      ];
      const canManageWelfareScope = (scopeType: string, scopeId: string | null | undefined) => {
        if (scopeType === 'church') return writeAssignments.some((item: any) => item.scope_type === 'church');
        if (scopeType === 'district') {
          return writeAssignments.some((item: any) =>
            item.scope_type === 'church' || (item.scope_type === 'district' && item.district_id === scopeId)
          );
        }
        if (scopeType === 'branch') {
          const branch = (localDb.church_branches || []).find((b: any) => b.id === scopeId);
          return writeAssignments.some((item: any) =>
            item.scope_type === 'church' ||
            (item.scope_type === 'branch' && item.branch_id === scopeId) ||
            (item.scope_type === 'district' && Boolean(branch?.district_id) && item.district_id === branch.district_id)
          );
        }
        return false;
      };
      let allowed = canManageWelfareScope(p_scope_type, p_scope_id);
      if (!allowed && p_campaign_id && p_quota_branch_id) {
        const hasQuota = (localDb.welfare_campaign_branch_quotas || []).some(
          (q: any) => q.campaign_id === p_campaign_id && q.branch_id === p_quota_branch_id
        );
        if (hasQuota && canManageWelfareScope('branch', p_quota_branch_id)) {
          allowed = true;
        }
      }
      if (!allowed) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to record welfare passbook entries in this scope.' } };
      }
      const member = p_member_id ? (localDb.profiles || []).find((p: any) => p.id === p_member_id) : null;
      const branch = p_scope_type === 'branch' ? (localDb.church_branches || []).find((b: any) => b.id === p_scope_id) : null;
      const created = {
        id: createMockUuid(),
        scope_type: p_scope_type,
        branch_id: p_scope_type === 'branch' ? p_scope_id : null,
        district_id: p_scope_type === 'district' ? p_scope_id : branch?.district_id || null,
        campaign_id: p_campaign_id || null,
        quota_branch_id: p_quota_branch_id || null,
        member_id: p_member_id || null,
        member_name: String(p_member_name || (member ? `${member.first_name} ${member.last_name}` : '')).trim(),
        member_branch_id: member?.branch_id || p_quota_branch_id || null,
        welfare_card_number: p_welfare_card_number || null,
        entry_source: p_entry_source || 'member_contribution',
        category: p_category || 'welfare',
        welfare_reason: p_welfare_reason || null,
        special_support_purpose: p_special_support_purpose || null,
        period_month_year: p_period_month_year || null,
        pledged_amount: p_pledged_amount ?? null,
        amount: Number(p_amount || 0),
        currency_code: p_currency_code || 'SLE',
        payment_method: p_payment_method || 'cash',
        transaction_ref: p_transaction_ref || null,
        financial_document_id: p_financial_document_id || null,
        recorded_by_profile_id: actor.id,
        recorded_by_name: `${actor.first_name || ''} ${actor.last_name || ''}`.trim() || 'Welfare Officer',
        notes: p_notes || null,
        entry_date: p_entry_date || new Date().toISOString(),
        created_at: new Date().toISOString()
      };
      localDb.welfare_passbook_entries = [created, ...(localDb.welfare_passbook_entries || [])];
      saveLocalDatabase(localDb);
      return { data: created, error: null };
    }

    if (functionName === 'manage_department_welfare_campaign') {
      if (!actor?.id || actor.record_status === 'archived' || (actor.portal_access_status && actor.portal_access_status !== 'active')) {
        return { data: null, error: { code: '42501', message: 'An active linked church profile is required.' } };
      }
      const {
        p_action, p_ministry_id, p_campaign_id, p_beneficiary_member_id,
        p_welfare_reason, p_campaign_name, p_purpose, p_target_amount,
        p_expected_contribution, p_currency_code, p_deadline, p_status
      } = args;
      const action = String(p_action || '').trim().toLowerCase();
      const reason = String(p_welfare_reason || 'general_welfare').trim().toLowerCase();
      const validReasons = ['marriage', 'burial_bereavement', 'sickness_medical', 'naming_ceremony', 'emergency_hardship', 'general_welfare'];
      const validStatuses = ['draft', 'active', 'completed', 'cancelled', 'archived'];
      if (!['create', 'update'].includes(action)) {
        return { data: null, error: { code: '22023', message: 'Unsupported department welfare campaign operation.' } };
      }
      if (!validReasons.includes(reason)) {
        return { data: null, error: { code: '22023', message: 'Invalid welfare drive reason.' } };
      }
      const hasMinistryWritePermission = (ministry: any) => {
        if (!ministry || (ministry.status && ministry.status !== 'active')) return false;
        if (isSuperAdminActor() || ministry.leader_id === actor.id) return true;
        const branch = ministry.branch_id
          ? (localDb.church_branches || []).find((b: any) => b.id === ministry.branch_id)
          : null;
        return ['manage_welfare', 'manage_ministries', 'manage_finances'].some(permKey =>
          getActorAssignmentsForPermission(permKey).some((item: any) =>
            item.scope_type === 'church' ||
            (Boolean(ministry.branch_id) && item.scope_type === 'branch' && item.branch_id === ministry.branch_id) ||
            (Boolean(branch?.district_id) && item.scope_type === 'district' && item.district_id === branch.district_id)
          )
        );
      };
      if (action === 'create') {
        const status = String(p_status || 'active').trim().toLowerCase();
        if (!validStatuses.includes(status)) {
          return { data: null, error: { code: '22023', message: 'Invalid welfare campaign status.' } };
        }
        const ministry = (localDb.ministries || []).find((m: any) => m.id === p_ministry_id && (!m.status || m.status === 'active'));
        if (!ministry) {
          return { data: null, error: { code: '23503', message: 'The selected ministry or department is unavailable.' } };
        }
        if (!hasMinistryWritePermission(ministry)) {
          return { data: null, error: { code: '42501', message: 'You do not have permission to manage welfare drives for this department.' } };
        }
        if (!p_beneficiary_member_id) {
          return { data: null, error: { code: '22023', message: 'A canonical beneficiary member profile is required.' } };
        }
        const beneficiary = (localDb.profiles || []).find((p: any) => p.id === p_beneficiary_member_id && p.record_status !== 'archived');
        if (!beneficiary) {
          return { data: null, error: { code: '23503', message: 'The selected beneficiary member profile is unavailable.' } };
        }
        const onRoster = (localDb.ministry_members || []).some(
          (mm: any) => mm.ministry_id === ministry.id && mm.member_id === beneficiary.id && mm.status !== 'inactive'
        );
        if (ministry.branch_id && beneficiary.branch_id !== ministry.branch_id && !onRoster) {
          return { data: null, error: { code: '23514', message: 'The beneficiary must belong to the department branch or active roster.' } };
        }
        const title = String(p_campaign_name || '').trim();
        if (!title || title.length > 160) {
          return { data: null, error: { code: '22023', message: 'Campaign title must be between 1 and 160 characters.' } };
        }
        const targetAmount = Number(p_target_amount ?? 0);
        const expectedAmount = Number(p_expected_contribution ?? 0);
        if (targetAmount <= 0 || expectedAmount < 0) {
          return { data: null, error: { code: '22023', message: 'Campaign target must be positive and expected per-member amount cannot be negative.' } };
        }
        const branch = ministry.branch_id
          ? (localDb.church_branches || []).find((b: any) => b.id === ministry.branch_id)
          : null;
        const created = {
          id: createMockUuid(),
          scope_type: 'ministry',
          ministry_id: ministry.id,
          branch_id: ministry.branch_id || null,
          district_id: branch?.district_id || null,
          campaign_kind: 'welfare_drive',
          welfare_reason: reason,
          campaign_name: title,
          beneficiary_member_id: beneficiary.id,
          beneficiary: `${beneficiary.first_name || ''} ${beneficiary.last_name || ''}`.trim(),
          purpose: p_purpose ? String(p_purpose).trim() : null,
          target_amount: targetAmount,
          expected_contribution: expectedAmount,
          currency_code: String(p_currency_code || 'SLE').trim().toUpperCase(),
          deadline: p_deadline || null,
          status,
          task_target_scope: 'origin_scope_members',
          created_by_profile_id: actor.id,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        };
        localDb.welfare_campaigns = [created, ...(localDb.welfare_campaigns || [])];
        localDb.audit_logs = [{
          id: createMockUuid(),
          actor_profile_id: actor.id,
          action: 'department_welfare_campaign.created',
          entity_type: 'welfare_campaign',
          entity_id: created.id,
          branch_id: created.branch_id,
          details: {
            ministry_id: created.ministry_id,
            beneficiary_member_id: created.beneficiary_member_id,
            welfare_reason: created.welfare_reason,
            target_amount: created.target_amount,
            expected_contribution: created.expected_contribution,
            currency_code: created.currency_code,
            status: created.status
          },
          created_at: new Date().toISOString()
        }, ...(localDb.audit_logs || [])];
        saveLocalDatabase(localDb);
        return { data: created, error: null };
      }

      const existing = (localDb.welfare_campaigns || []).find((c: any) => c.id === p_campaign_id && c.scope_type === 'ministry');
      if (!existing) {
        return { data: null, error: { code: 'P0002', message: 'The department welfare campaign could not be found.' } };
      }
      const ministry = (localDb.ministries || []).find((m: any) => m.id === existing.ministry_id);
      if (!hasMinistryWritePermission(ministry)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to update this department welfare drive.' } };
      }
      const nextStatus = p_status === null || p_status === undefined ? existing.status : String(p_status).trim().toLowerCase();
      if (!validStatuses.includes(nextStatus)) {
        return { data: null, error: { code: '22023', message: 'Invalid welfare campaign status.' } };
      }
      let nextBeneficiaryId = existing.beneficiary_member_id;
      let nextBeneficiaryName = existing.beneficiary;
      if (p_beneficiary_member_id) {
        const beneficiary = (localDb.profiles || []).find((p: any) => p.id === p_beneficiary_member_id && p.record_status !== 'archived');
        if (!beneficiary) {
          return { data: null, error: { code: '23503', message: 'The selected beneficiary member profile is unavailable.' } };
        }
        nextBeneficiaryId = beneficiary.id;
        nextBeneficiaryName = `${beneficiary.first_name || ''} ${beneficiary.last_name || ''}`.trim();
      }
      const updated = {
        ...existing,
        campaign_name: p_campaign_name ? String(p_campaign_name).trim() : existing.campaign_name,
        welfare_reason: reason || existing.welfare_reason,
        beneficiary_member_id: nextBeneficiaryId,
        beneficiary: nextBeneficiaryName,
        purpose: p_purpose !== undefined && p_purpose !== null ? (String(p_purpose).trim() || null) : existing.purpose,
        target_amount: p_target_amount !== undefined && p_target_amount !== null ? Number(p_target_amount) : existing.target_amount,
        expected_contribution: p_expected_contribution !== undefined && p_expected_contribution !== null ? Number(p_expected_contribution) : existing.expected_contribution,
        deadline: p_deadline !== undefined && p_deadline !== null ? p_deadline : existing.deadline,
        status: nextStatus,
        updated_at: new Date().toISOString()
      };
      localDb.welfare_campaigns = (localDb.welfare_campaigns || []).map((c: any) => c.id === existing.id ? updated : c);
      localDb.audit_logs = [{
        id: createMockUuid(),
        actor_profile_id: actor.id,
        action: 'department_welfare_campaign.updated',
        entity_type: 'welfare_campaign',
        entity_id: updated.id,
        branch_id: updated.branch_id,
        details: {
          ministry_id: updated.ministry_id,
          previous_status: existing.status,
          status: updated.status,
          target_amount: updated.target_amount,
          expected_contribution: updated.expected_contribution
        },
        created_at: new Date().toISOString()
      }, ...(localDb.audit_logs || [])];
      saveLocalDatabase(localDb);
      return { data: updated, error: null };
    }

    if (functionName === 'record_department_welfare_contribution') {
      if (!actor?.id || actor.record_status === 'archived' || (actor.portal_access_status && actor.portal_access_status !== 'active')) {
        return { data: null, error: { code: '42501', message: 'An active linked church profile is required.' } };
      }
      const {
        p_ministry_id, p_member_id, p_category, p_amount, p_currency_code,
        p_payment_method, p_campaign_id, p_welfare_reason, p_special_support_purpose,
        p_period_month_year, p_pledged_amount, p_transaction_ref,
        p_financial_document_id, p_notes, p_entry_date, p_welfare_card_number
      } = args;
      const ministry = (localDb.ministries || []).find((m: any) => m.id === p_ministry_id && (!m.status || m.status === 'active'));
      if (!ministry) {
        return { data: null, error: { code: '23503', message: 'The selected ministry or department is unavailable.' } };
      }
      const branch = ministry.branch_id
        ? (localDb.church_branches || []).find((b: any) => b.id === ministry.branch_id)
        : null;
      const allowed = isSuperAdminActor() || ministry.leader_id === actor.id ||
        ['manage_welfare', 'manage_ministries', 'manage_finances'].some(permKey =>
          getActorAssignmentsForPermission(permKey).some((item: any) =>
            item.scope_type === 'church' ||
            (Boolean(ministry.branch_id) && item.scope_type === 'branch' && item.branch_id === ministry.branch_id) ||
            (Boolean(branch?.district_id) && item.scope_type === 'district' && item.district_id === branch.district_id)
          )
        );
      if (!allowed) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to record welfare contributions for this department.' } };
      }
      if (!p_member_id) {
        return { data: null, error: { code: '22023', message: 'A canonical member profile ID is required.' } };
      }
      const member = (localDb.profiles || []).find((p: any) => p.id === p_member_id && p.record_status !== 'archived');
      if (!member) {
        return { data: null, error: { code: '23503', message: 'The selected member profile is unavailable.' } };
      }
      const onRoster = (localDb.ministry_members || []).some(
        (mm: any) => mm.ministry_id === ministry.id && mm.member_id === member.id && mm.status !== 'inactive'
      );
      if (ministry.branch_id && member.branch_id !== ministry.branch_id && !onRoster) {
        return { data: null, error: { code: '23514', message: 'The contributing member must belong to the department branch or active roster.' } };
      }
      const category = String(p_category || 'welfare').trim().toLowerCase();
      const method = String(p_payment_method || 'cash').trim().toLowerCase();
      const amount = Number(p_amount ?? 0);
      const pledged = p_pledged_amount !== null && p_pledged_amount !== undefined ? Number(p_pledged_amount) : null;
      const currency = String(p_currency_code || 'SLE').trim().toUpperCase();
      if (!['welfare', 'monthly_dues', 'special_support', 'pledge'].includes(category)) {
        return { data: null, error: { code: '22023', message: 'Invalid contribution category.' } };
      }
      if (!['cash', 'mobile_money', 'bank_transfer', 'card'].includes(method)) {
        return { data: null, error: { code: '22023', message: 'Invalid payment method.' } };
      }
      if (p_period_month_year && !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(p_period_month_year).trim())) {
        return { data: null, error: { code: '22023', message: 'Billing period must use YYYY-MM format.' } };
      }
      if (amount < 0 || (amount === 0 && !(category === 'pledge' && (pledged ?? 0) > 0))) {
        return { data: null, error: { code: '22023', message: 'Contribution amount must be positive.' } };
      }
      let linkedCampaign: any = null;
      if (p_campaign_id) {
        linkedCampaign = (localDb.welfare_campaigns || []).find(
          (c: any) => c.id === p_campaign_id && c.scope_type === 'ministry' && c.ministry_id === ministry.id
        );
        if (!linkedCampaign) {
          return { data: null, error: { code: '23503', message: 'Linked welfare drive was not found in this department.' } };
        }
        if (!['active', 'completed'].includes(linkedCampaign.status)) {
          return { data: null, error: { code: '23514', message: 'Contributions can only be recorded against active or completed drives.' } };
        }
      }
      if (p_financial_document_id) {
        const doc = (localDb.financial_documents || []).find((d: any) => d.id === p_financial_document_id);
        if (!doc || doc.status !== 'posted' || !['receipt', 'adjustment'].includes(doc.document_type)) {
          return { data: null, error: { code: '23514', message: 'A posted receipt or adjustment document is required when linking finance records.' } };
        }
        if (doc.currency_code && doc.currency_code !== currency) {
          return { data: null, error: { code: '23514', message: 'Contribution currency must match the linked financial document currency.' } };
        }
        if (ministry.branch_id && doc.branch_id !== ministry.branch_id) {
          return { data: null, error: { code: '23514', message: 'Linked financial document branch must match the department branch.' } };
        }
        if (doc.profile_id && doc.profile_id !== member.id) {
          return { data: null, error: { code: '23514', message: 'Linked financial document must belong to the same contributing member.' } };
        }
      }
      const created = {
        id: createMockUuid(),
        scope_type: 'ministry',
        ministry_id: ministry.id,
        branch_id: ministry.branch_id || null,
        district_id: branch?.district_id || null,
        campaign_id: p_campaign_id || null,
        quota_branch_id: null,
        member_id: member.id,
        member_name: `${member.first_name || ''} ${member.last_name || ''}`.trim(),
        member_branch_id: member.branch_id || null,
        welfare_card_number: p_welfare_card_number ? String(p_welfare_card_number).trim() : null,
        entry_source: 'member_contribution',
        category,
        welfare_reason: p_welfare_reason ? String(p_welfare_reason).trim().toLowerCase() : (linkedCampaign?.welfare_reason || null),
        special_support_purpose: p_special_support_purpose ? String(p_special_support_purpose).trim() : null,
        period_month_year: p_period_month_year ? String(p_period_month_year).trim() : null,
        pledged_amount: pledged,
        amount,
        currency_code: currency,
        payment_method: method,
        transaction_ref: p_transaction_ref ? String(p_transaction_ref).trim() : null,
        financial_document_id: p_financial_document_id || null,
        recorded_by_profile_id: actor.id,
        recorded_by_name: `${actor.first_name || ''} ${actor.last_name || ''}`.trim() || 'Welfare Officer',
        notes: p_notes ? String(p_notes).trim() : null,
        entry_date: p_entry_date || new Date().toISOString(),
        created_at: new Date().toISOString()
      };
      localDb.welfare_passbook_entries = [created, ...(localDb.welfare_passbook_entries || [])];
      localDb.audit_logs = [{
        id: createMockUuid(),
        actor_profile_id: actor.id,
        action: 'department_welfare_contribution.recorded',
        entity_type: 'welfare_passbook_entry',
        entity_id: created.id,
        branch_id: created.branch_id,
        details: {
          ministry_id: created.ministry_id,
          member_id: created.member_id,
          campaign_id: created.campaign_id,
          category: created.category,
          amount: created.amount,
          currency_code: created.currency_code,
          payment_method: created.payment_method,
          financial_document_id: created.financial_document_id
        },
        created_at: new Date().toISOString()
      }, ...(localDb.audit_logs || [])];
      saveLocalDatabase(localDb);
      return { data: created, error: null };
    }

    if (functionName === 'set_branch_geofence_radius') {
      const { p_branch_id, p_radius_meters } = args;
      if (!actor?.id) return { data: null, error: { code: '42501', message: 'An authenticated active church profile is required.' } };
      if (!Number.isInteger(p_radius_meters) || p_radius_meters < 50 || p_radius_meters > 500) {
        return { data: null, error: { code: '22023', message: 'Geofence radius must be between 50 and 500 metres.' } };
      }
      const branch = (localDb.church_branches || []).find((item: any) => item.id === p_branch_id);
      if (!branch) return { data: null, error: { code: '23503', message: 'The selected branch does not exist.' } };
      const assignments = getActorAssignmentsForPermission('manage_branches');
      const allowed = assignments.some((item: any) =>
        item.scope_type === 'church' ||
        (item.scope_type === 'branch' && item.branch_id === p_branch_id) ||
        (item.scope_type === 'district' && Boolean(branch.district_id) && item.district_id === branch.district_id)
      );
      if (!allowed) return { data: null, error: { code: '42501', message: 'You do not have permission to manage this branch geofence.' } };
      const updated = { ...branch, geofence_radius_meters: p_radius_meters, updated_at: new Date().toISOString() };
      localDb.church_branches = (localDb.church_branches || []).map((item: any) => item.id === p_branch_id ? updated : item);
      saveLocalDatabase(localDb);
      return { data: updated, error: null };
    }

    if (functionName === 'create_event_check_in_challenge') {
      const { p_event_id, p_occurrence_date } = args;
      if (!actor?.id) return { data: null, error: { code: '42501', message: 'An authenticated session is required.' } };
      const event = (localDb.events || []).find((item: any) =>
        item.id === p_event_id && ['upcoming', 'ongoing'].includes(item.status || 'upcoming')
      );
      if (!event) return { data: null, error: { code: '23503', message: 'The event is not available for check-in.' } };
      const branch = event.branch_id
        ? (localDb.church_branches || []).find((item: any) => item.id === event.branch_id)
        : null;
      const assignments = getActorAssignmentsForPermission('manage_events');
      const allowed = assignments.some((item: any) =>
        item.scope_type === 'church' ||
        (event.branch_id && item.scope_type === 'branch' && item.branch_id === event.branch_id) ||
        (event.branch_id && item.scope_type === 'district' && Boolean(branch?.district_id) && item.district_id === branch.district_id)
      );
      if (!allowed) return { data: null, error: { code: '42501', message: 'You do not have permission to create a check-in QR for this event.' } };
      const occurrenceDate = p_occurrence_date || String(event.start_time).slice(0, 10);
      if (occurrenceDate < String(event.start_time).slice(0, 10) ||
          (event.recurrence_end_date && occurrenceDate > event.recurrence_end_date)) {
        return { data: null, error: { code: '22023', message: 'The requested occurrence date is outside the event schedule.' } };
      }
      const token = (createMockUuid() + createMockUuid()).replaceAll('-', '').toLowerCase();
      const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
      const tokenHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      const now = Date.now();
      const expiresAt = new Date(now + 90_000).toISOString();
      const challenges = (localDb.event_check_in_challenges || []).map((item: any) =>
        item.event_id === p_event_id && item.occurrence_date === occurrenceDate && !item.revoked_at
          ? { ...item, revoked_at: new Date(now).toISOString() }
          : item
      );
      const challenge = {
        id: createMockUuid(), event_id: p_event_id, occurrence_date: occurrenceDate,
        branch_id: event.branch_id || null, token_hash: tokenHash, expires_at: expiresAt,
        created_by_profile_id: actor.id, created_at: new Date(now).toISOString(), revoked_at: null
      };
      localDb.event_check_in_challenges = [...challenges, challenge];
      saveLocalDatabase(localDb);
      return {
        data: { event_id: p_event_id, occurrence_date: occurrenceDate, token, expires_at: expiresAt },
        error: null
      };
    }

    if (functionName === 'self_check_in_event') {
      const { p_event_id, p_occurrence_date, p_latitude, p_longitude, p_accuracy_meters, p_challenge_token } = args;
      if (!actor?.id) return { data: null, error: { code: '42501', message: 'An authenticated session is required.' } };
      const member = (localDb.profiles || []).find((item: any) =>
        item.id === actor.id &&
        item.membership_status === 'active' &&
        item.record_status !== 'archived' &&
        item.record_status !== 'inactive' &&
        !['suspended', 'archived'].includes(item.portal_access_status || 'active')
      );
      if (!member) return { data: null, error: { code: '42501', message: 'An active church membership is required to check in.' } };
      const event = (localDb.events || []).find((item: any) =>
        item.id === p_event_id && ['upcoming', 'ongoing'].includes(item.status || 'upcoming')
      );
      if (!event) return { data: null, error: { code: '23503', message: 'The event is not available for check-in.' } };
      const eventLevel = event.event_level || (event.branch_id ? 'branch' : event.district_id ? 'district' : 'church');
      const assignments = getActorAssignmentsForPermission('register_for_events');
      const branch = event.branch_id
        ? (localDb.church_branches || []).find((item: any) => item.id === event.branch_id)
        : null;
      const memberBranch = member.branch_id
        ? (localDb.church_branches || []).find((item: any) => item.id === member.branch_id)
        : null;
      const allowed = assignments.some((item: any) =>
        item.scope_type === 'church' ||
        (item.scope_type === 'branch' && (item.branch_id === member.branch_id || (event.branch_id && item.branch_id === event.branch_id))) ||
        (item.scope_type === 'district' && (
          (Boolean(branch?.district_id) && item.district_id === branch.district_id) ||
          (Boolean(memberBranch?.district_id) && item.district_id === memberBranch.district_id)
        ))
      );
      if (!allowed) return { data: null, error: { code: '42501', message: 'You do not have permission to check in for this event.' } };
      if (eventLevel === 'branch' && (!event.branch_id || member.branch_id !== event.branch_id)) {
        return { data: null, error: { code: '42501', message: 'You are not assigned to the event branch.' } };
      }
      if (eventLevel === 'district') {
        const eventDistrictId = event.district_id || branch?.district_id || null;
        if (!eventDistrictId || memberBranch?.district_id !== eventDistrictId) {
          return { data: null, error: { code: '42501', message: 'You are not assigned to the event district.' } };
        }
      }
      const occurrenceDate = p_occurrence_date || String(event.start_time).slice(0, 10);
      if (!/^[a-f0-9]{64}$/.test(String(p_challenge_token || ''))) {
        return { data: null, error: { code: '22023', message: 'Scan the current venue QR challenge before checking in.' } };
      }
      const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(p_challenge_token)));
      const tokenHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      const challenge = (localDb.event_check_in_challenges || []).find((item: any) =>
        item.event_id === p_event_id &&
        item.occurrence_date === occurrenceDate &&
        (item.branch_id || null) === (event.branch_id || null) &&
        item.token_hash === tokenHash &&
        !item.revoked_at &&
        new Date(item.expires_at).getTime() > Date.now()
      );
      if (!challenge) {
        return { data: null, error: { code: '22023', message: 'This venue QR has expired or been replaced. Scan the latest QR and try again.' } };
      }
      const latitude = Number(p_latitude);
      const longitude = Number(p_longitude);
      const accuracy = Number(p_accuracy_meters);
      if (![latitude, longitude, accuracy].every(Number.isFinite) ||
          latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180 ||
          accuracy <= 0 || accuracy > 100) {
        return { data: null, error: { code: '22023', message: 'A valid device location with accuracy of 100 metres or better is required.' } };
      }
      const venueLatitude = event.latitude ?? branch?.latitude;
      const venueLongitude = event.longitude ?? branch?.longitude;
      if (!Number.isFinite(Number(venueLatitude)) || !Number.isFinite(Number(venueLongitude))) {
        return { data: null, error: { code: '22023', message: 'No event or branch venue coordinates are configured.' } };
      }
      const radius = Math.min(500, Math.max(50, Number(branch?.geofence_radius_meters || 250)));
      const radians = (degrees: number) => degrees * Math.PI / 180;
      const dLat = radians(latitude - Number(venueLatitude));
      const dLng = radians(longitude - Number(venueLongitude));
      const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(radians(Number(venueLatitude))) * Math.cos(radians(latitude)) *
        Math.sin(dLng / 2) ** 2;
      const distance = 6371008.8 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, a))));
      if (distance + accuracy > radius) {
        return { data: null, error: { code: '22023', message: `Your reported location is outside the configured ${radius} metre check-in radius.` } };
      }
      const sessionDate = occurrenceDate;
      if (sessionDate < String(event.start_time).slice(0, 10)) {
        return { data: null, error: { code: '22023', message: 'The check-in session date cannot precede the event.' } };
      }
      const recurrence = event.recurrence || 'one_time';
      if (recurrence === 'one_time') {
        if (event.end_time && Date.parse(event.end_time) < Date.now() - 2 * 60 * 60 * 1000) {
          return { data: null, error: { code: '22023', message: 'Check-in is closed because this event has already ended.' } };
        }
        const startDateStr = String(event.start_time).slice(0, 10);
        const endDateStr = event.end_time ? String(event.end_time).slice(0, 10) : startDateStr;
        if (p_occurrence_date && sessionDate > (endDateStr > startDateStr ? endDateStr : startDateStr)) {
          return { data: null, error: { code: '22023', message: 'The check-in session date is outside the scheduled event dates.' } };
        }
      } else {
        if (event.recurrence_end_date && sessionDate > String(event.recurrence_end_date).slice(0, 10)) {
          return { data: null, error: { code: '22023', message: 'Check-in is unavailable because this recurring series has ended.' } };
        }
        const monthZero = Number(sessionDate.slice(5, 7)) - 1;
        if (Array.isArray(event.excluded_months) && event.excluded_months.includes(monthZero)) {
          return { data: null, error: { code: '22023', message: 'Check-in is unavailable during an excluded recurrence month.' } };
        }
      }
      const registrations = localDb.event_registrations || [];
      const existing = registrations.find((item: any) =>
        item.event_id === event.id && item.member_id === actor.id && item.status !== 'cancelled'
      );
      if (existing && ['checked_in', 'attended'].includes(existing.status)) {
        return { data: existing, error: null };
      }
      const count = registrations.filter((item: any) =>
        item.event_id === event.id &&
        ['confirmed', 'checked_in', 'attended'].includes(item.status) &&
        (!existing || item.id !== existing.id)
      ).length;
      if (event.max_attendees && count >= event.max_attendees) {
        return { data: null, error: { code: '22023', message: 'The event is at capacity; check-in is unavailable.' } };
      }
      const now = new Date().toISOString();
      const registration = existing
        ? { ...existing, status: 'checked_in', checked_in_at: now }
        : {
            id: createMockUuid(), event_id: event.id, member_id: actor.id,
            member_name: `${member.first_name || ''} ${member.last_name || ''}`.trim(),
            email: member.email || '', phone: member.phone || '',
            registered_by_profile_id: actor.id, registered_at: now,
            checked_in_at: now, status: 'checked_in'
          };
      localDb.event_registrations = existing
        ? registrations.map((item: any) => item.id === existing.id ? registration : item)
        : [...registrations, registration];
      if (!existing || existing.status === 'waitlist') {
        localDb.events = (localDb.events || []).map((item: any) =>
          item.id === event.id
            ? { ...item, registered_count: Math.max(0, Number(item.registered_count || 0)) + 1 }
            : item
        );
      }
      const sessionBranch = event.branch_id || member.branch_id;
      let session = (localDb.attendance_sessions || []).find((item: any) =>
        item.event_id === event.id && item.session_date === sessionDate
      );
      if (!session) {
        session = {
          id: createMockUuid(), branch_id: sessionBranch, event_id: event.id,
          title: event.title, session_date: sessionDate, session_type: 'event',
          created_by_profile_id: actor.id, created_at: now
        };
        localDb.attendance_sessions = [...(localDb.attendance_sessions || []), session];
      }
      const existingRecord = (localDb.attendance_records || []).find((item: any) =>
        item.session_id === session.id && item.member_id === actor.id
      );
      const attendance = {
        ...(existingRecord || {}), id: existingRecord?.id || createMockUuid(),
        session_id: session.id, member_id: actor.id, attendance_status: 'present',
        check_in_time: now, recorded_by_profile_id: actor.id
      };
      localDb.attendance_records = existingRecord
        ? (localDb.attendance_records || []).map((item: any) => item.id === existingRecord.id ? attendance : item)
        : [...(localDb.attendance_records || []), attendance];
      localDb.audit_logs = [
        ...(localDb.audit_logs || []),
        {
          id: createMockUuid(),
          actor_profile_id: actor.id,
          action: 'event.self_check_in',
          entity_type: 'event_registration',
          entity_id: registration.id,
          branch_id: sessionBranch,
          details: {
            event_id: event.id,
            event_title: event.title,
            event_level: eventLevel,
            session_id: session.id,
            session_date: sessionDate,
            reported_latitude: Number(latitude.toFixed(6)),
            reported_longitude: Number(longitude.toFixed(6)),
            distance_meters: Number(distance.toFixed(1)),
            accuracy_meters: Number(accuracy.toFixed(1)),
            geofence_radius_meters: radius,
            location_verification: 'client_reported_gps'
          },
          created_at: now
        }
      ];
      saveLocalDatabase(localDb);
      return { data: registration, error: null };
    }

    if (functionName === 'manage_event_registration') {
      const { p_action, p_event_id, p_registration_id, p_member_id, p_member_name, p_email, p_phone } = args;
      const canManageEventScope = (permissionKey: string, branchId: string | null | undefined) => {
        const assignments = getActorAssignmentsForPermission(permissionKey);
        if (!branchId) return assignments.some((item: any) => item.scope_type === 'church');
        const branch = (localDb.church_branches || []).find((item: any) => item.id === branchId);
        return assignments.some((item: any) =>
          item.scope_type === 'church' ||
          (item.scope_type === 'branch' && item.branch_id === branchId) ||
          (item.scope_type === 'district' && Boolean(branch?.district_id) && item.district_id === branch.district_id)
        );
      };
      if (!['register_member', 'register_guest', 'cancel', 'check_in', 'mark_absent'].includes(p_action)) {
        return { data: null, error: { code: '22023', message: 'Unsupported event registration operation.' } };
      }
      if (p_action === 'register_member' || p_action === 'register_guest') {
        const event = (localDb.events || []).find((item: any) => item.id === p_event_id && ['upcoming', 'ongoing'].includes(item.status || 'upcoming'));
        if (!event) return { data: null, error: { code: '23503', message: 'The event is not available for registration.' } };
        let member: any = null;
        if (p_action === 'register_member') {
          member = (localDb.profiles || []).find((item: any) => item.id === p_member_id && item.membership_status === 'active' && item.record_status !== 'archived');
          if (!member) return { data: null, error: { code: '23503', message: 'The selected active church member could not be found.' } };
          if (event.branch_id && member.branch_id !== event.branch_id) return { data: null, error: { code: '42501', message: 'The selected member does not belong to the event branch.' } };
          if (actor.id === member.id) {
            if (!canManageEventScope('register_for_events', event.branch_id)) return { data: null, error: { code: '42501', message: 'You do not have permission to register for this event.' } };
          } else if (!canManageEventScope('manage_events', event.branch_id)) {
            return { data: null, error: { code: '42501', message: 'You do not have permission to register another member.' } };
          }
          if ((localDb.event_registrations || []).some((item: any) => item.event_id === p_event_id && item.member_id === p_member_id && item.status !== 'cancelled')) {
            return { data: null, error: { code: '23505', message: 'This member already has an active registration for the event.' } };
          }
        } else {
          if (!canManageEventScope('manage_events', event.branch_id)) return { data: null, error: { code: '42501', message: 'Only event managers may register guests.' } };
          if (!String(p_member_name || '').trim()) return { data: null, error: { code: '22023', message: 'A guest name is required.' } };
        }
        const count = (localDb.event_registrations || []).filter((item: any) => item.event_id === p_event_id && ['confirmed', 'checked_in', 'attended'].includes(item.status)).length;
        const status = event.max_attendees && count >= event.max_attendees ? 'waitlist' : 'confirmed';
        const saved = {
          id: createMockUuid(), event_id: p_event_id, member_id: member?.id || null,
          member_name: member ? `${member.first_name} ${member.last_name}`.trim() : String(p_member_name).trim(),
          email: p_email || member?.email || '', phone: p_phone || member?.phone || '',
          registered_at: new Date().toISOString(), registered_by_profile_id: actor.id,
          checked_in_at: null, status
        };
        localDb.event_registrations = [...(localDb.event_registrations || []), saved];
        if (status === 'confirmed') {
          localDb.events = (localDb.events || []).map((item: any) =>
            item.id === event.id
              ? { ...item, registered_count: Math.max(0, Number(item.registered_count || 0)) + 1 }
              : item
          );
        }
        saveLocalDatabase(localDb);
        return { data: saved, error: null };
      }

      const registration = (localDb.event_registrations || []).find((item: any) => item.id === p_registration_id);
      if (!registration) return { data: null, error: { code: 'P0002', message: 'The event registration could not be found.' } };
      const event = (localDb.events || []).find((item: any) => item.id === registration.event_id);
      if (!event) return { data: null, error: { code: '23503', message: 'The event could not be found.' } };
      if (p_action === 'cancel') {
        if (registration.member_id !== actor.id && !canManageEventScope('manage_events', event.branch_id)) {
          return { data: null, error: { code: '42501', message: 'You do not have permission to cancel this registration.' } };
        }
        if (['cancelled', 'checked_in', 'attended'].includes(registration.status)) return { data: null, error: { code: '22023', message: 'This registration can no longer be cancelled.' } };
        const updated = { ...registration, status: 'cancelled' };
        localDb.event_registrations = (localDb.event_registrations || []).map((item: any) => item.id === registration.id ? updated : item);
        if (registration.status === 'confirmed') {
          localDb.events = (localDb.events || []).map((item: any) =>
            item.id === event.id
              ? { ...item, registered_count: Math.max(0, Number(item.registered_count || 0) - 1) }
              : item
          );
        }
        saveLocalDatabase(localDb);
        return { data: updated, error: null };
      }
      if (!canManageEventScope('manage_attendance', event.branch_id) && !canManageEventScope('manage_events', event.branch_id)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to manage event attendance.' } };
      }
      const now = new Date().toISOString();
      if (p_action === 'check_in' && registration.status === 'waitlist' && event.max_attendees) {
        const activeCount = (localDb.event_registrations || []).filter((item: any) => item.event_id === event.id && ['confirmed', 'checked_in', 'attended'].includes(item.status)).length;
        if (activeCount >= event.max_attendees) return { data: null, error: { code: '22023', message: 'The event is at capacity; this registration remains waitlisted.' } };
      }
      const updated = { ...registration, status: p_action === 'check_in' ? 'checked_in' : 'absent', checked_in_at: p_action === 'check_in' ? now : null };
      if (p_action === 'check_in' && registration.member_id) {
        const member = (localDb.profiles || []).find((item: any) => item.id === registration.member_id);
        if (event.branch_id && member?.branch_id !== event.branch_id) return { data: null, error: { code: '42501', message: 'The member is no longer assigned to the event branch.' } };
        const sessionBranch = event.branch_id || member?.branch_id || actor.branch_id;
        const sessionDate = String(event.start_time || now).slice(0, 10);
        let session = (localDb.attendance_sessions || []).find((item: any) => item.event_id === event.id && item.session_date === sessionDate && item.branch_id === sessionBranch);
        if (!session) {
          session = { id: createMockUuid(), branch_id: sessionBranch, event_id: event.id, title: event.title, session_date: sessionDate, session_type: 'event', created_by_profile_id: actor.id, created_at: now };
          localDb.attendance_sessions = [...(localDb.attendance_sessions || []), session];
        }
        const existingRecord = (localDb.attendance_records || []).find((item: any) => item.session_id === session.id && item.member_id === registration.member_id);
        const record = { ...(existingRecord || {}), id: existingRecord?.id || createMockUuid(), session_id: session.id, member_id: registration.member_id, attendance_status: 'present', check_in_time: now, recorded_by_profile_id: actor.id };
        localDb.attendance_records = existingRecord
          ? (localDb.attendance_records || []).map((item: any) => item.id === existingRecord.id ? record : item)
          : [...(localDb.attendance_records || []), record];
      }
      localDb.event_registrations = (localDb.event_registrations || []).map((item: any) => item.id === registration.id ? updated : item);
      saveLocalDatabase(localDb);
      return { data: updated, error: null };
    }

    if (functionName === 'manage_attendance') {
      const { p_action, p_session_id, p_branch_id, p_title, p_session_date, p_session_type, p_member_id, p_attendance_status, p_notes } = args;
      if (!actor?.id) return { data: null, error: { code: '42501', message: 'An authenticated session is required.' } };
      if (actor.record_status === 'inactive' || actor.record_status === 'archived' || ['suspended', 'archived'].includes(actor.portal_access_status || 'active')) {
        return { data: null, error: { code: '42501', message: 'An active church portal profile is required.' } };
      }

      const notes = p_notes !== undefined && p_notes !== null ? String(p_notes).trim() || null : null;
      if (notes && notes.length > 500) {
        return { data: null, error: { code: '22023', message: 'Notes cannot exceed 500 characters.' } };
      }

      const attendanceAssignments = getActorAssignmentsForPermission('manage_attendance');
      const canManageAttendanceBranch = (branchId: string | null | undefined) => {
        if (isSuperAdminActor()) return true;
        if (!branchId) return attendanceAssignments.some((item: any) => item.scope_type === 'church');
        const branch = (localDb.church_branches || []).find((item: any) => item.id === branchId);
        return attendanceAssignments.some((item: any) =>
          item.scope_type === 'church' ||
          (item.scope_type === 'branch' && item.branch_id === branchId) ||
          (item.scope_type === 'district' && Boolean(branch?.district_id) && item.district_id === branch.district_id)
        );
      };

      const validSessionTypes = ['service', 'event', 'midweek', 'prayer', 'cell', 'ministry', 'outreach', 'conference', 'other'];

      if (p_action === 'create_session') {
        const title = String(p_title || '').trim();
        if (!p_branch_id || !title) {
          return { data: null, error: { code: '22023', message: 'A branch and attendance session title are required.' } };
        }
        if (title.length > 160) {
          return { data: null, error: { code: '22023', message: 'Attendance session title cannot exceed 160 characters.' } };
        }
        if (!(localDb.church_branches || []).some((b: any) => b.id === p_branch_id)) {
          return { data: null, error: { code: '23503', message: 'The selected attendance branch does not exist.' } };
        }
        if (!canManageAttendanceBranch(p_branch_id)) {
          return { data: null, error: { code: '42501', message: 'You do not have permission to create attendance sessions for this branch.' } };
        }
        const sessionType = String(p_session_type || '').trim() || 'service';
        if (!validSessionTypes.includes(sessionType)) {
          return { data: null, error: { code: '22023', message: 'Unsupported attendance session type.' } };
        }
        const now = new Date().toISOString();
        const session = {
          id: createMockUuid(),
          branch_id: p_branch_id,
          event_id: null,
          title,
          session_date: p_session_date || now.slice(0, 10),
          session_type: sessionType,
          status: 'open',
          notes,
          closed_at: null,
          closed_by_profile_id: null,
          created_by_profile_id: actor.id,
          created_at: now
        };
        localDb.attendance_sessions = [...(localDb.attendance_sessions || []), session];
        localDb.audit_logs = [
          ...(localDb.audit_logs || []),
          {
            id: createMockUuid(),
            actor_profile_id: actor.id,
            action: 'attendance.session_created',
            entity_type: 'attendance_session',
            entity_id: session.id,
            branch_id: session.branch_id,
            details: { title: session.title, session_date: session.session_date, session_type: session.session_type, notes: session.notes },
            created_at: now
          }
        ];
        saveLocalDatabase(localDb);
        return { data: session, error: null };
      }

      if (p_action === 'close_session' || p_action === 'reopen_session') {
        const session = (localDb.attendance_sessions || []).find((item: any) => item.id === p_session_id);
        if (!session) return { data: null, error: { code: 'P0002', message: 'The attendance session could not be found.' } };
        if (!canManageAttendanceBranch(session.branch_id)) {
          return { data: null, error: { code: '42501', message: 'You do not have permission to manage attendance sessions for this branch.' } };
        }
        const currentStatus = session.status || 'open';
        if (p_action === 'close_session' && currentStatus === 'closed') {
          return { data: null, error: { code: '22023', message: 'This attendance session is already closed.' } };
        }
        if (p_action === 'reopen_session' && currentStatus === 'open') {
          return { data: null, error: { code: '22023', message: 'This attendance session is already open.' } };
        }
        const now = new Date().toISOString();
        const updatedSession = p_action === 'close_session'
          ? { ...session, status: 'closed', closed_at: now, closed_by_profile_id: actor.id }
          : { ...session, status: 'open', closed_at: null, closed_by_profile_id: null };
        localDb.attendance_sessions = (localDb.attendance_sessions || []).map((item: any) => item.id === session.id ? updatedSession : item);
        localDb.audit_logs = [
          ...(localDb.audit_logs || []),
          {
            id: createMockUuid(),
            actor_profile_id: actor.id,
            action: p_action === 'close_session' ? 'attendance.session_closed' : 'attendance.session_reopened',
            entity_type: 'attendance_session',
            entity_id: session.id,
            branch_id: session.branch_id,
            details: { title: session.title, session_date: session.session_date, notes },
            created_at: now
          }
        ];
        saveLocalDatabase(localDb);
        return { data: updatedSession, error: null };
      }

      if (p_action === 'record' || p_action === 'correct') {
        const session = (localDb.attendance_sessions || []).find((item: any) => item.id === p_session_id);
        if (!session) return { data: null, error: { code: 'P0002', message: 'The attendance session could not be found.' } };
        if (!canManageAttendanceBranch(session.branch_id)) {
          return { data: null, error: { code: '42501', message: 'You do not have permission to record attendance for this branch.' } };
        }
        if (p_action === 'record' && (session.status || 'open') === 'closed') {
          return { data: null, error: { code: '22023', message: 'This attendance session is closed. Submit an audited correction or reopen the session.' } };
        }
        if (p_action === 'correct' && !notes) {
          return { data: null, error: { code: '22023', message: 'Provide a clear reason when correcting an attendance record.' } };
        }

        const member = (localDb.profiles || []).find((item: any) =>
          item.id === p_member_id &&
          item.record_status !== 'archived' &&
          item.record_status !== 'inactive' &&
          item.membership_status === 'active'
        );
        if (!member || member.branch_id !== session.branch_id) {
          return { data: null, error: { code: '42501', message: 'The selected member is not active in this attendance branch.' } };
        }
        if (!['present', 'absent', 'late', 'excused'].includes(p_attendance_status)) {
          return { data: null, error: { code: '22023', message: 'Invalid attendance status.' } };
        }

        const existing = (localDb.attendance_records || []).find((item: any) => item.session_id === p_session_id && item.member_id === p_member_id);
        if (p_action === 'record' && existing &&
            existing.attendance_status === p_attendance_status &&
            String(existing.notes || '') === String(notes || '')) {
          return { data: existing, error: null };
        }
        if (p_action === 'correct' && existing &&
            existing.attendance_status === p_attendance_status &&
            String(existing.correction_reason || '') === String(notes || '')) {
          return { data: null, error: { code: '22023', message: 'Select a different status or reason to apply an attendance correction.' } };
        }

        const now = new Date().toISOString();
        const previousStatus = existing?.attendance_status ?? null;
        const checkInTime = ['present', 'late'].includes(p_attendance_status)
          ? (existing?.check_in_time || now)
          : null;
        const record = {
          ...(existing || {}),
          id: existing?.id || createMockUuid(),
          session_id: p_session_id,
          member_id: p_member_id,
          attendance_status: p_attendance_status,
          check_in_time: checkInTime,
          recorded_by_profile_id: actor.id,
          notes: notes ?? existing?.notes ?? null,
          correction_reason: p_action === 'correct' ? notes : (existing?.correction_reason ?? null),
          updated_at: now,
          created_at: existing?.created_at || now
        };
        localDb.attendance_records = existing
          ? (localDb.attendance_records || []).map((item: any) => item.id === existing.id ? record : item)
          : [...(localDb.attendance_records || []), record];

        localDb.audit_logs = [
          ...(localDb.audit_logs || []),
          {
            id: createMockUuid(),
            actor_profile_id: actor.id,
            action: p_action === 'correct' ? 'attendance.corrected' : (previousStatus ? 'attendance.updated' : 'attendance.recorded'),
            entity_type: 'attendance_record',
            entity_id: record.id,
            branch_id: session.branch_id,
            details: {
              session_id: session.id,
              session_title: session.title,
              session_date: session.session_date,
              session_status: session.status || 'open',
              member_id: p_member_id,
              member_name: `${member.first_name || ''} ${member.last_name || ''}`.trim(),
              previous_status: previousStatus,
              new_status: p_attendance_status,
              reason: notes
            },
            created_at: now
          }
        ];
        saveLocalDatabase(localDb);
        return { data: record, error: null };
      }

      return { data: null, error: { code: '22023', message: 'Unsupported attendance operation.' } };
    }

    if (functionName === 'create_event_attendance_session') {
      const { p_branch_id, p_event_id, p_title, p_session_date, p_session_type, p_notes } = args;
      if (!actor?.id) return { data: null, error: { code: '42501', message: 'An authenticated session is required.' } };
      if (actor.record_status === 'inactive' || actor.record_status === 'archived' || ['suspended', 'archived'].includes(actor.portal_access_status || 'active')) {
        return { data: null, error: { code: '42501', message: 'An active church portal profile is required.' } };
      }
      if (!p_branch_id) return { data: null, error: { code: '22023', message: 'A branch is required to create an attendance session.' } };
      const branch = (localDb.church_branches || []).find((b: any) => b.id === p_branch_id);
      if (!branch) return { data: null, error: { code: '23503', message: 'The selected attendance branch does not exist.' } };

      const attendanceAssignments = getActorAssignmentsForPermission('manage_attendance');
      const canManageAttendanceBranch = isSuperAdminActor() || attendanceAssignments.some((item: any) =>
        item.scope_type === 'church' ||
        (item.scope_type === 'branch' && item.branch_id === p_branch_id) ||
        (item.scope_type === 'district' && Boolean(branch?.district_id) && item.district_id === branch.district_id)
      );
      if (!canManageAttendanceBranch) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to create attendance sessions for this branch.' } };
      }

      const notes = p_notes !== undefined && p_notes !== null ? String(p_notes).trim() || null : null;
      if (notes && notes.length > 500) {
        return { data: null, error: { code: '22023', message: 'Notes cannot exceed 500 characters.' } };
      }

      let title = String(p_title || '').trim();
      let sessionDate = p_session_date || new Date().toISOString().slice(0, 10);
      let sessionType = String(p_session_type || '').trim() || (p_event_id ? 'event' : 'service');

      if (p_event_id) {
        const event = (localDb.events || []).find((item: any) => item.id === p_event_id && item.status !== 'cancelled');
        if (!event) return { data: null, error: { code: '23503', message: 'The linked event could not be found or is cancelled.' } };
        if (event.branch_id && event.branch_id !== p_branch_id) {
          return { data: null, error: { code: '42501', message: 'The selected branch must match the linked branch event.' } };
        }
        if (!event.branch_id && event.district_id && branch.district_id !== event.district_id) {
          return { data: null, error: { code: '42501', message: 'The selected branch is outside the linked district event.' } };
        }
        title = title || event.title;
        sessionDate = p_session_date || String(event.start_time).slice(0, 10);
        const existing = (localDb.attendance_sessions || []).find((item: any) =>
          item.event_id === p_event_id && item.session_date === sessionDate && item.branch_id === p_branch_id
        );
        if (existing) return { data: existing, error: null };
      }

      if (!title || title.length > 160) {
        return { data: null, error: { code: '22023', message: 'Attendance session title is required and cannot exceed 160 characters.' } };
      }
      const validSessionTypes = ['service', 'event', 'midweek', 'prayer', 'cell', 'ministry', 'outreach', 'conference', 'other'];
      if (!validSessionTypes.includes(sessionType)) {
        return { data: null, error: { code: '22023', message: 'Unsupported attendance session type.' } };
      }

      const now = new Date().toISOString();
      const session = {
        id: createMockUuid(),
        branch_id: p_branch_id,
        event_id: p_event_id || null,
        title,
        session_date: sessionDate,
        session_type: sessionType,
        status: 'open',
        notes,
        closed_at: null,
        closed_by_profile_id: null,
        created_by_profile_id: actor.id,
        created_at: now
      };
      localDb.attendance_sessions = [...(localDb.attendance_sessions || []), session];
      localDb.audit_logs = [
        ...(localDb.audit_logs || []),
        {
          id: createMockUuid(),
          actor_profile_id: actor.id,
          action: 'attendance.session_created',
          entity_type: 'attendance_session',
          entity_id: session.id,
          branch_id: session.branch_id,
          details: { title: session.title, event_id: session.event_id, session_date: session.session_date, session_type: session.session_type, notes: session.notes },
          created_at: now
        }
      ];
      saveLocalDatabase(localDb);
      return { data: session, error: null };
    }

    if (functionName === 'get_attendance_audit_history') {
      const { p_branch_id, p_session_id, p_limit } = args;
      if (!actor?.id) return { data: null, error: { code: '42501', message: 'An authenticated session is required.' } };
      if (actor.record_status === 'inactive' || actor.record_status === 'archived' || ['suspended', 'archived'].includes(actor.portal_access_status || 'active')) {
        return { data: null, error: { code: '42501', message: 'An active church portal profile is required.' } };
      }

      let targetBranchId = p_branch_id || null;
      if (p_session_id) {
        const session = (localDb.attendance_sessions || []).find((item: any) => item.id === p_session_id);
        if (!session) return { data: null, error: { code: 'P0002', message: 'The attendance session could not be found.' } };
        targetBranchId = session.branch_id;
      }

      const combinedAssignments = [
        ...getActorAssignmentsForPermission('manage_attendance'),
        ...getActorAssignmentsForPermission('view_attendance'),
        ...getActorAssignmentsForPermission('view_audit_logs')
      ];
      const canViewBranch = (branchId: string | null | undefined) => {
        if (isSuperAdminActor()) return true;
        if (!branchId) return combinedAssignments.some((item: any) => item.scope_type === 'church');
        const branch = (localDb.church_branches || []).find((item: any) => item.id === branchId);
        return combinedAssignments.some((item: any) =>
          item.scope_type === 'church' ||
          (item.scope_type === 'branch' && item.branch_id === branchId) ||
          (item.scope_type === 'district' && Boolean(branch?.district_id) && item.district_id === branch.district_id)
        );
      };

      if (targetBranchId) {
        if (!canViewBranch(targetBranchId)) {
          return { data: null, error: { code: '42501', message: 'You do not have permission to view attendance audit history for this scope.' } };
        }
      } else if (!isSuperAdminActor() && combinedAssignments.length === 0) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to view attendance audit history.' } };
      }

      const profilesById = new Map<string, any>((localDb.profiles || []).map((p: any) => [p.id, p]));
      const limit = Math.min(200, Math.max(1, Number(p_limit || 50)));
      const logs = (localDb.audit_logs || [])
        .filter((al: any) => {
          const isAttendanceEvent =
            al.entity_type === 'attendance_session' ||
            al.entity_type === 'attendance_record' ||
            al.action === 'event.self_check_in';
          if (!isAttendanceEvent) return false;
          if (targetBranchId && al.branch_id !== targetBranchId) return false;
          if (p_session_id) {
            const matchesSession =
              (al.entity_type === 'attendance_session' && al.entity_id === p_session_id) ||
              al.details?.session_id === p_session_id;
            if (!matchesSession) return false;
          }
          return canViewBranch(al.branch_id);
        })
        .sort((a: any, b: any) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
        .slice(0, limit)
        .map((al: any) => {
          const actorProfile = al.actor_profile_id ? profilesById.get(al.actor_profile_id) : null;
          return {
            id: al.id,
            actor_profile_id: al.actor_profile_id ?? null,
            actor_name: actorProfile
              ? `${actorProfile.first_name || ''} ${actorProfile.last_name || ''}`.trim() || 'System'
              : 'System',
            action: al.action,
            entity_type: al.entity_type,
            entity_id: al.entity_id ?? null,
            branch_id: al.branch_id ?? null,
            details: al.details || {},
            created_at: al.created_at
          };
        });

      return { data: logs, error: null };
    }

    if (functionName === 'get_member_transfer_directory') {
      const transferAssignments = getActorAssignmentsForPermission('manage_member_transfers');
      const canManageTransferBranch = (branchId: string | null | undefined) => {
        if (!branchId) return transferAssignments.some((item: any) => item.scope_type === 'church');
        const branch = (localDb.church_branches || []).find((item: any) => item.id === branchId);
        return transferAssignments.some((item: any) =>
          item.scope_type === 'church' ||
          (item.scope_type === 'branch' && item.branch_id === branchId) ||
          (item.scope_type === 'district' && Boolean(branch?.district_id) && item.district_id === branch.district_id)
        );
      };
      const districtNameById = new Map<string, string>(
        (localDb.districts || []).map((d: any) => [d.id, d.name])
      );
      const members = (localDb.profiles || [])
        .filter((item: any) =>
          item.record_status !== 'archived' &&
          (item.membership_status || 'active') === 'active' &&
          Boolean(item.branch_id) &&
          canManageTransferBranch(item.branch_id)
        )
        .map((item: any) => ({
          id: item.id,
          first_name: item.first_name,
          last_name: item.last_name,
          branch_id: item.branch_id,
          membership_status: item.membership_status || 'active'
        }))
        .sort((a: any, b: any) => `${a.first_name} ${a.last_name}`.localeCompare(`${b.first_name} ${b.last_name}`));
      const branches = (localDb.church_branches || [])
        .filter((item: any) =>
          (item.status || 'active') === 'active' &&
          canManageTransferBranch(item.id)
        )
        .map((item: any) => ({
          id: item.id,
          name: item.name,
          district_id: item.district_id ?? null,
          district_name: item.district_id ? (districtNameById.get(item.district_id) ?? null) : null,
          status: item.status || 'active'
        }))
        .sort((a: any, b: any) => a.name.localeCompare(b.name));
      return { data: { members, branches }, error: null };
    }

    if (functionName === 'get_branch_governance_summaries') {
      const { p_district_id = null } = args;
      const hasChurchBranchPerm = actorBranchAssignments.some((a: any) => a.scope_type === 'church');
      const allActorAssignments = (localDb.profile_role_assignments || []).filter((item: any) =>
        item.profile_id === actor.id &&
        item.is_active &&
        new Date(item.assigned_at || 0).getTime() <= Date.now() &&
        (!item.expires_at || new Date(item.expires_at).getTime() > Date.now()) &&
        (localDb.roles || []).some((role: any) => role.id === item.role_id && role.is_active)
      );
      const canSeeBranch = (branch: any) =>
        hasChurchBranchPerm ||
        actorCanManageScopeWith(actorBranchAssignments, 'branch', branch.id, branch.district_id ?? null) ||
        allActorAssignments.some((a: any) =>
          a.scope_type === 'church' ||
          (a.scope_type === 'branch' && a.branch_id === branch.id) ||
          (a.scope_type === 'district' && Boolean(branch.district_id) && a.district_id === branch.district_id)
        );
      const rows = (localDb.church_branches || [])
        .filter((b: any) => (!p_district_id || b.district_id === p_district_id) && canSeeBranch(b))
        .map((b: any) => {
          const branchMembers = (localDb.profiles || []).filter(
            (p: any) => p.branch_id === b.id && p.record_status !== 'archived' && p.membership_status !== 'archived'
          );
          const activeMembers = branchMembers.filter(
            (p: any) => !p.membership_status || p.membership_status === 'active'
          );
          return {
            branch_id: b.id,
            district_id: b.district_id ?? null,
            total_members: branchMembers.length,
            active_members: activeMembers.length
          };
        })
        .sort((a: any, b: any) => String(a.branch_id).localeCompare(String(b.branch_id)));
      return { data: rows, error: null };
    }

    if (functionName === 'manage_member_transfer') {
      const { p_action, p_transfer_id, p_member_id, p_to_branch_id, p_notes } = args;
      if (!['request', 'approve', 'reject', 'cancel'].includes(p_action)) {
        return { data: null, error: { code: '22023', message: 'Unsupported member transfer operation.' } };
      }

      const transferAssignments = getActorAssignmentsForPermission('manage_member_transfers');
      const canManageTransferBranch = (branchId: string | null | undefined) => {
        if (!branchId) return transferAssignments.some((item: any) => item.scope_type === 'church');
        const branch = (localDb.church_branches || []).find((item: any) => item.id === branchId);
        return transferAssignments.some((item: any) =>
          item.scope_type === 'church' ||
          (item.scope_type === 'branch' && item.branch_id === branchId) ||
          (item.scope_type === 'district' && Boolean(branch?.district_id) && item.district_id === branch.district_id)
        );
      };

      if (p_action === 'request') {
        if (!p_to_branch_id) return { data: null, error: { code: '22023', message: 'A destination branch is required.' } };
        const member = (localDb.profiles || []).find((item: any) => item.id === (p_member_id || actor.id));
        const targetBranch = (localDb.church_branches || []).find(
          (item: any) => item.id === p_to_branch_id && (item.status || 'active') === 'active'
        );
        if (!member || member.membership_status !== 'active' || member.record_status === 'archived') {
          return { data: null, error: { code: '23503', message: 'The selected active church member could not be found.' } };
        }
        if (!targetBranch) return { data: null, error: { code: '23503', message: 'The destination branch is unavailable.' } };
        if (member.branch_id === p_to_branch_id) return { data: null, error: { code: '22023', message: 'The member is already assigned to the selected branch.' } };
        if (
          member.id !== actor.id &&
          (!canManageTransferBranch(member.branch_id) || !canManageTransferBranch(p_to_branch_id))
        ) {
          return { data: null, error: { code: '42501', message: 'You do not have permission to request a transfer for this member.' } };
        }
        if ((localDb.member_transfers || []).some((item: any) => item.member_id === member.id && item.status === 'pending')) {
          return { data: null, error: { code: '23505', message: 'This member already has a pending transfer request.' } };
        }
        const created = {
          id: createMockUuid(),
          member_id: member.id,
          from_branch_id: member.branch_id || null,
          to_branch_id: p_to_branch_id,
          status: 'pending',
          requested_at: new Date().toISOString(),
          requested_by_profile_id: actor.id,
          approved_by_profile_id: null,
          approved_at: null,
          notes: String(p_notes || '').trim() || null
        };
        localDb.member_transfers = [...(localDb.member_transfers || []), created];
        saveLocalDatabase(localDb);
        return { data: created, error: null };
      }

      const transfer = (localDb.member_transfers || []).find((item: any) => item.id === p_transfer_id);
      if (!transfer) return { data: null, error: { code: 'P0002', message: 'The member transfer request could not be found.' } };
      if (transfer.status !== 'pending') return { data: null, error: { code: '22023', message: 'Only pending transfer requests can be changed.' } };

      if (p_action === 'cancel') {
        if (transfer.requested_by_profile_id !== actor.id && !canManageTransferBranch(transfer.from_branch_id)) {
          return { data: null, error: { code: '42501', message: 'You do not have permission to cancel this transfer request.' } };
        }
        const updated = { ...transfer, status: 'cancelled' };
        localDb.member_transfers = (localDb.member_transfers || []).map((item: any) => item.id === transfer.id ? updated : item);
        saveLocalDatabase(localDb);
        return { data: updated, error: null };
      }

      if (!canManageTransferBranch(transfer.from_branch_id) || !canManageTransferBranch(transfer.to_branch_id)) {
        return { data: null, error: { code: '42501', message: 'Transfer review requires permission in both the source and destination branches.' } };
      }
      const member = (localDb.profiles || []).find((item: any) => item.id === transfer.member_id);
      if (!member || member.branch_id !== transfer.from_branch_id) {
        return { data: null, error: { code: '23514', message: 'The member branch no longer matches this transfer request.' } };
      }
      const now = new Date().toISOString();
      const updated = {
        ...transfer,
        status: p_action === 'approve' ? 'approved' : 'rejected',
        approved_by_profile_id: actor.id,
        approved_at: now
      };
      if (p_action === 'approve') {
        const activeDest = (localDb.church_branches || []).find(
          (b: any) => b.id === transfer.to_branch_id && (b.status || 'active') === 'active'
        );
        if (!activeDest) {
          return { data: null, error: { code: '23503', message: 'The destination branch is no longer active.' } };
        }

        if (transfer.from_branch_id) {
          const sourceBranchMinistryIds = new Set(
            (localDb.ministries || [])
              .filter((m: any) => m.branch_id && m.branch_id === transfer.from_branch_id)
              .map((m: any) => m.id)
          );
          localDb.ministry_members = (localDb.ministry_members || []).map((mm: any) =>
            mm.member_id === member.id && sourceBranchMinistryIds.has(mm.ministry_id) && mm.status !== 'inactive'
              ? { ...mm, status: 'inactive' }
              : mm
          );
          localDb.ministries = (localDb.ministries || []).map((m: any) => {
            if (m.branch_id !== transfer.from_branch_id) return m;
            const nextCount = (localDb.ministry_members || []).filter(
              (mm: any) => mm.ministry_id === m.id && mm.status !== 'inactive'
            ).length;
            return {
              ...m,
              member_count: nextCount,
              ...(m.leader_id === member.id ? { leader_id: undefined, leader_name: 'TBD' } : {})
            };
          });
          localDb.cells = (localDb.cells || []).map((c: any) =>
            c.branch_id === transfer.from_branch_id && c.leader_id === member.id
              ? { ...c, leader_id: null, updated_at: now }
              : c
          );
          localDb.cell_members = (localDb.cell_members || []).map((cm: any) =>
            cm.member_id === member.id &&
            cm.branch_id === transfer.from_branch_id &&
            cm.status === 'active'
              ? { ...cm, status: 'transferred' }
              : cm
          );
        }

        localDb.profiles = (localDb.profiles || []).map((item: any) =>
          item.id === member.id ? { ...item, branch_id: transfer.to_branch_id, updated_at: now } : item
        );
      }
      localDb.member_transfers = (localDb.member_transfers || []).map((item: any) => item.id === transfer.id ? updated : item);
      saveLocalDatabase(localDb);
      return { data: updated, error: null };
    }

    if (functionName === 'manage_ministry_member') {
      const {
        p_action,
        p_ministry_id,
        p_assignment_id,
        p_member_id,
        p_role_title,
        p_duty,
        p_status,
        p_joined_at
      } = args;
      if (!['add', 'update', 'remove'].includes(p_action)) {
        return { data: null, error: { code: '22023', message: 'Unsupported ministry roster operation.' } };
      }

      const ministryAssignments = getActorAssignmentsForPermission('manage_ministries');
      const canManageMinistryBranch = (branchId: string | null | undefined) => {
        if (!branchId) return ministryAssignments.some((item: any) => item.scope_type === 'church');
        const branch = (localDb.church_branches || []).find((item: any) => item.id === branchId);
        return ministryAssignments.some((item: any) =>
          item.scope_type === 'church' ||
          (item.scope_type === 'branch' && item.branch_id === branchId) ||
          (item.scope_type === 'district' && Boolean(branch?.district_id) && item.district_id === branch.district_id)
        );
      };

      const syncMinistryMemberCount = (ministryId: string) => {
        const ministry = (localDb.ministries || []).find((item: any) => item.id === ministryId);
        if (!ministry) return;
        ministry.member_count = (localDb.ministry_members || []).filter((item: any) =>
          item.ministry_id === ministryId && ['active', 'on_leave', 'in_training'].includes(item.status)
        ).length;
      };

      let ministry: any;
      let existing: any;
      let targetMember: any;
      if (p_action === 'add') {
        ministry = (localDb.ministries || []).find((item: any) => item.id === p_ministry_id && (item.status || 'active') === 'active');
        if (!ministry || !p_member_id) {
          return { data: null, error: { code: '23503', message: 'The selected ministry is unavailable or inactive.' } };
        }
        targetMember = (localDb.profiles || []).find((item: any) => item.id === p_member_id);
        if (
          !targetMember ||
          targetMember.record_status === 'archived' ||
          (targetMember.membership_status || 'active') !== 'active'
        ) {
          return { data: null, error: { code: '23503', message: 'Only active church members can be assigned to a ministry roster.' } };
        }
        if (ministry.branch_id && targetMember.branch_id !== ministry.branch_id) {
          return { data: null, error: { code: '42501', message: 'A member can only join a ministry in their assigned branch.' } };
        }
      } else {
        existing = (localDb.ministry_members || []).find((item: any) => item.id === p_assignment_id);
        ministry = (localDb.ministries || []).find((item: any) => item.id === existing?.ministry_id);
        targetMember = (localDb.profiles || []).find((item: any) => item.id === existing?.member_id);
        if (!existing || !ministry || !targetMember) {
          return { data: null, error: { code: 'P0002', message: 'The ministry roster assignment could not be found.' } };
        }
      }

      if (!canManageMinistryBranch(ministry.branch_id ?? null)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to manage this ministry roster.' } };
      }
      if (p_status && !['active', 'on_leave', 'in_training', 'inactive'].includes(p_status)) {
        return { data: null, error: { code: '22023', message: 'Invalid ministry membership status.' } };
      }

      if (p_action === 'add') {
        if ((localDb.ministry_members || []).some((item: any) => item.ministry_id === p_ministry_id && item.member_id === p_member_id)) {
          return { data: null, error: { code: '23505', message: 'This member is already assigned to the ministry.' } };
        }
        const saved = {
          id: createMockUuid(),
          ministry_id: p_ministry_id,
          member_id: p_member_id,
          role_title: String(p_role_title || '').trim() || 'Team Member',
          duty: String(p_duty || '').trim() || null,
          status: p_status || 'active',
          joined_at: p_joined_at || new Date().toISOString().slice(0, 10),
          created_by_profile_id: actor.id
        };
        localDb.ministry_members = [...(localDb.ministry_members || []), saved];
        syncMinistryMemberCount(p_ministry_id);
        saveLocalDatabase(localDb);
        return { data: saved, error: null };
      }

      if (p_action === 'update') {
        if ((ministry.status || 'active') !== 'active') {
          return { data: null, error: { code: '23503', message: 'Cannot update roster assignments for an inactive or archived ministry.' } };
        }
        if (
          targetMember.record_status === 'archived' ||
          ['suspended', 'archived'].includes(targetMember.membership_status || 'active')
        ) {
          return { data: null, error: { code: '23503', message: 'Cannot update a suspended or archived church member on a ministry roster.' } };
        }
        if (ministry.branch_id && targetMember.branch_id !== ministry.branch_id) {
          return { data: null, error: { code: '42501', message: 'A member can only maintain an active assignment in their assigned branch.' } };
        }
        const updated = {
          ...existing,
          role_title: String(p_role_title || '').trim() || existing.role_title,
          duty: p_duty === null || p_duty === undefined ? existing.duty : (String(p_duty).trim() || null),
          status: p_status || existing.status
        };
        localDb.ministry_members = (localDb.ministry_members || []).map((item: any) => item.id === p_assignment_id ? updated : item);
        syncMinistryMemberCount(ministry.id);
        saveLocalDatabase(localDb);
        return { data: updated, error: null };
      }

      if ((ministry.status || 'active') === 'archived') {
        return { data: null, error: { code: '23503', message: 'Cannot remove roster assignments from an archived ministry.' } };
      }

      localDb.ministry_members = (localDb.ministry_members || []).filter((item: any) => item.id !== p_assignment_id);
      syncMinistryMemberCount(ministry.id);
      saveLocalDatabase(localDb);
      return { data: null, error: null };
    }

    if (functionName === 'create_leadership_appointment') {
      const {
        p_profile_id,
        p_scope_type,
        p_branch_id = null,
        p_district_id = null,
        p_title = '',
        p_responsibilities = null,
        p_effective_from = new Date().toISOString().slice(0, 10)
      } = args;
      const title = String(p_title || '').trim();
      const member = (localDb.profiles || []).find((item: any) =>
        item.id === p_profile_id &&
        item.record_status !== 'archived' &&
        item.membership_status === 'active'
      );
      if (!member || title.length < 2 || title.length > 100) {
        return { data: null, error: { code: '23503', message: 'Select an active congregation member and a valid leadership title.' } };
      }
      if (p_scope_type === 'branch') {
        const branch = (localDb.church_branches || []).find((item: any) => item.id === p_branch_id && (item.status || 'active') === 'active');
        if (!branch || p_district_id !== null || member.branch_id !== p_branch_id) {
          return { data: null, error: { code: '23514', message: 'The member must belong to the selected active branch.' } };
        }
      } else if (p_scope_type === 'district') {
        const district = (localDb.districts || []).find((item: any) => item.id === p_district_id && (item.status || 'active') === 'active');
        const memberBranch = (localDb.church_branches || []).find((item: any) => item.id === member.branch_id);
        if (!district || p_branch_id !== null || memberBranch?.district_id !== p_district_id) {
          return { data: null, error: { code: '23514', message: 'The member must belong to an active branch in the selected district.' } };
        }
      } else {
        return { data: null, error: { code: '22023', message: 'Leadership appointment scope must be branch or district.' } };
      }
      const scopeBranchId = p_scope_type === 'branch' ? p_branch_id : null;
      const scopeDistrictId = p_scope_type === 'district' ? p_district_id : null;
      if (!actorCanManageScope(p_scope_type, scopeBranchId, scopeDistrictId)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to manage leadership appointments for this scope.' } };
      }
      const duplicate = (localDb.leadership_appointments || []).some((item: any) =>
        item.status === 'active' &&
        item.profile_id === p_profile_id &&
        item.scope_type === p_scope_type &&
        item.branch_id === scopeBranchId &&
        item.district_id === scopeDistrictId &&
        String(item.title).toLowerCase() === title.toLowerCase()
      );
      if (duplicate) return { data: null, error: { code: '23505', message: 'This member already holds this leadership title in the selected scope.' } };
      const appointment = {
        id: createMockUuid(),
        profile_id: p_profile_id,
        scope_type: p_scope_type,
        branch_id: scopeBranchId,
        district_id: scopeDistrictId,
        title,
        responsibilities: String(p_responsibilities || '').trim() || null,
        status: 'active',
        appointed_by_profile_id: actor.id,
        appointed_at: new Date().toISOString(),
        effective_from: p_effective_from || new Date().toISOString().slice(0, 10),
        effective_to: null,
        ended_by_profile_id: null,
        ended_at: null,
        end_reason: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      localDb.leadership_appointments = [...(localDb.leadership_appointments || []), appointment];
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('leadership_appointments_updated'));
      return { data: appointment, error: null };
    }

    if (functionName === 'end_leadership_appointment') {
      const appointment = (localDb.leadership_appointments || []).find((item: any) => item.id === args.p_appointment_id);
      if (!appointment) return { data: null, error: { code: '23503', message: 'The selected leadership appointment does not exist.' } };
      if (appointment.status !== 'active') return { data: null, error: { code: '22023', message: 'The leadership appointment is already ended.' } };
      if (!actorCanManageScope(appointment.scope_type, appointment.branch_id, appointment.district_id)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to end this leadership appointment.' } };
      }
      const today = new Date().toISOString().slice(0, 10);
      const updated = {
        ...appointment,
        status: 'ended',
        ended_by_profile_id: actor.id,
        ended_at: new Date().toISOString(),
        effective_to: appointment.effective_to && appointment.effective_to < today ? appointment.effective_to : today,
        end_reason: String(args.p_end_reason || '').trim() || null,
        updated_at: new Date().toISOString()
      };
      localDb.leadership_appointments = (localDb.leadership_appointments || []).map((item: any) =>
        item.id === appointment.id ? updated : item
      );
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('leadership_appointments_updated'));
      return { data: updated, error: null };
    }

    const appendGovernanceAuditLog = (
      action: string,
      entityType: string,
      entityId: string | null,
      branchId: string | null,
      details: Record<string, any>
    ) => {
      localDb.audit_logs = [
        ...(localDb.audit_logs || []),
        {
          id: createMockUuid(),
          actor_profile_id: actor.id,
          action,
          entity_type: entityType,
          entity_id: entityId,
          branch_id: branchId,
          details,
          created_at: new Date().toISOString()
        }
      ];
    };

    const isActiveChurchSuperAdminAssignment = (assignment: any) => {
      if (!assignment?.is_active) return false;
      if (assignment.scope_type !== 'church' || assignment.branch_id || assignment.district_id) return false;
      if (assignment.expires_at && new Date(assignment.expires_at).getTime() <= Date.now()) return false;
      return (localDb.roles || []).some(
        (role: any) => role.id === assignment.role_id && role.is_active && role.name === 'super_admin'
      );
    };

    const hasOtherActiveChurchSuperAdmin = (excludedAssignmentId: string) =>
      (localDb.profile_role_assignments || []).some((item: any) => {
        if (item.id === excludedAssignmentId) return false;
        if (!isActiveChurchSuperAdminAssignment(item)) return false;
        if (item.assigned_at && new Date(item.assigned_at).getTime() > Date.now()) return false;
        const member = (localDb.profiles || []).find((p: any) => p.id === item.profile_id);
        return Boolean(member && (!member.record_status || member.record_status === 'active') && member.status !== 'archived');
      });

    if (functionName === 'assign_profile_role') {
      const { p_profile_id, p_role_id, p_scope_type = 'church', p_branch_id = null, p_district_id = null } = args;
      const targetExists = (localDb.profiles || []).some(
        (item: any) => item.id === p_profile_id && item.record_status !== 'archived'
      );
      const role = (localDb.roles || []).find((item: any) => item.id === p_role_id && item.is_active);
      const validScope =
        (p_scope_type === 'church' && p_branch_id === null && p_district_id === null) ||
        (p_scope_type === 'branch' && Boolean(p_branch_id) && p_district_id === null) ||
        (p_scope_type === 'district' && Boolean(p_district_id) && p_branch_id === null);
      if (!actorCanManageScope(p_scope_type, p_branch_id, p_district_id)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to manage roles for this scope.' } };
      }
      if (p_profile_id === actor.id) {
        return { data: null, error: { code: '42501', message: 'You cannot assign roles to your own account. Ask another authorized administrator.' } };
      }
      if (
        p_scope_type === 'branch' &&
        !(localDb.church_branches || []).some((b: any) => b.id === p_branch_id && (b.status || 'active') === 'active')
      ) {
        return { data: null, error: { code: '23503', message: 'The selected branch does not exist or is inactive.' } };
      }
      if (
        p_scope_type === 'district' &&
        !(localDb.districts || []).some((d: any) => d.id === p_district_id && (d.status || 'active') === 'active')
      ) {
        return { data: null, error: { code: '23503', message: 'The selected district does not exist or is inactive.' } };
      }
      if (!targetExists || !role || !validScope) {
        return { data: null, error: { code: '22023', message: 'The selected member, role, or assignment scope is invalid.' } };
      }
      if (!actorCanManageTargetRole(role.name)) {
        return { data: null, error: { code: '42501', message: 'Only authorized administrators may assign this role.' } };
      }
      const existing = (localDb.profile_role_assignments || []).find((item: any) =>
        item.profile_id === p_profile_id &&
        item.role_id === p_role_id &&
        item.scope_type === p_scope_type &&
        item.branch_id === p_branch_id &&
        item.district_id === p_district_id &&
        item.is_active
      );
      if (existing) {
        const assignedMs = new Date(existing.assigned_at || 0).getTime();
        const expired = existing.expires_at && new Date(existing.expires_at).getTime() <= Date.now();
        if (assignedMs <= Date.now() && !expired) {
          return { data: existing, error: null };
        }
        return { data: null, error: { code: '23505', message: 'An active role assignment with the same role and scope already exists for this member.' } };
      }

      const assignment = {
        id: createMockUuid(),
        profile_id: p_profile_id,
        role_id: p_role_id,
        scope_type: p_scope_type,
        branch_id: p_branch_id,
        district_id: p_district_id,
        assigned_by_profile_id: actor.id,
        assigned_at: new Date().toISOString(),
        expires_at: null,
        is_active: true
      };
      localDb.profile_role_assignments = [...(localDb.profile_role_assignments || []), assignment];
      appendGovernanceAuditLog('role_assignment.created', 'profile_role_assignment', assignment.id, assignment.branch_id, {
        profile_id: assignment.profile_id,
        role_id: assignment.role_id,
        role_name: role.name,
        scope_type: assignment.scope_type,
        branch_id: assignment.branch_id,
        district_id: assignment.district_id,
        is_active: true,
        expires_at: null
      });
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('profile_role_assignments_updated'));
      return { data: assignment, error: null };
    }

    if (functionName === 'deactivate_profile_role_assignment') {
      const assignment = (localDb.profile_role_assignments || []).find((item: any) =>
        item.id === args.p_assignment_id && item.is_active
      );
      if (!assignment) return { data: false, error: null };
      if (!actorCanManageScope(assignment.scope_type, assignment.branch_id, assignment.district_id)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to manage roles for this scope.' } };
      }
      if (assignment.profile_id === actor.id) {
        return { data: null, error: { code: '42501', message: 'You cannot deactivate your own role assignment. Ask another authorized administrator.' } };
      }
      const existingRole = (localDb.roles || []).find((item: any) => item.id === assignment.role_id);
      if (!actorCanManageTargetRole(existingRole?.name)) {
        return { data: null, error: { code: '42501', message: 'Only a church-wide Super Admin may deactivate Super Admin assignments.' } };
      }
      if (isActiveChurchSuperAdminAssignment(assignment) && !hasOtherActiveChurchSuperAdmin(assignment.id)) {
        return { data: null, error: { code: '42501', message: 'Cannot remove, deactivate, expire, or downgrade the last active church-wide Super Admin assignment.' } };
      }
      localDb.profile_role_assignments = localDb.profile_role_assignments.map((item: any) =>
        item.id === assignment.id ? { ...item, is_active: false } : item
      );
      appendGovernanceAuditLog('role_assignment.deactivated', 'profile_role_assignment', assignment.id, assignment.branch_id, {
        profile_id: assignment.profile_id,
        role_id: assignment.role_id,
        role_name: existingRole?.name ?? null,
        scope_type: assignment.scope_type,
        branch_id: assignment.branch_id,
        district_id: assignment.district_id,
        is_active: false,
        expires_at: assignment.expires_at ?? null,
        previous: {
          role_id: assignment.role_id,
          role_name: existingRole?.name ?? null,
          scope_type: assignment.scope_type,
          branch_id: assignment.branch_id,
          district_id: assignment.district_id,
          is_active: true,
          expires_at: assignment.expires_at ?? null
        }
      });
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('profile_role_assignments_updated'));
      return { data: true, error: null };
    }

    if (functionName === 'reactivate_profile_role_assignment') {
      const assignment = (localDb.profile_role_assignments || []).find((item: any) => item.id === args.p_assignment_id);
      if (!assignment) {
        return { data: null, error: { code: '23503', message: 'The selected role assignment does not exist.' } };
      }
      if (!actorCanManageScope(assignment.scope_type, assignment.branch_id, assignment.district_id)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to manage roles for this scope.' } };
      }
      if (assignment.profile_id === actor.id) {
        return { data: null, error: { code: '42501', message: 'You cannot reactivate your own role assignment. Ask another authorized administrator.' } };
      }
      const profile = (localDb.profiles || []).find((item: any) => item.id === assignment.profile_id);
      if (!profile || (profile.record_status && profile.record_status !== 'active') || profile.status === 'archived') {
        return { data: null, error: { code: '23503', message: 'The assigned member profile is no longer active.' } };
      }
      if (assignment.scope_type === 'branch') {
        const branch = (localDb.church_branches || []).find((item: any) => item.id === assignment.branch_id);
        if (!branch || (branch.status || 'active') !== 'active') {
          return { data: null, error: { code: '23503', message: 'The assigned branch is no longer active.' } };
        }
      }
      if (assignment.scope_type === 'district') {
        const district = (localDb.districts || []).find((item: any) => item.id === assignment.district_id);
        if (!district || (district.status || 'active') !== 'active') {
          return { data: null, error: { code: '23503', message: 'The assigned district is no longer active.' } };
        }
      }
      if (assignment.expires_at && new Date(assignment.expires_at).getTime() <= Date.now()) {
        return { data: null, error: { code: '22023', message: 'This role assignment has expired. Create a new assignment with an explicit expiry date.' } };
      }
      const role = (localDb.roles || []).find((item: any) => item.id === assignment.role_id && item.is_active);
      if (!role) {
        return { data: null, error: { code: '23503', message: 'The assigned role is no longer active.' } };
      }
      if (!actorCanManageTargetRole(role.name)) {
        return { data: null, error: { code: '42501', message: 'Only authorized administrators may reactivate this role.' } };
      }
      const duplicateActive = (localDb.profile_role_assignments || []).some((item: any) =>
        item.id !== assignment.id &&
        item.is_active &&
        item.profile_id === assignment.profile_id &&
        item.role_id === assignment.role_id &&
        item.scope_type === assignment.scope_type &&
        (item.branch_id ?? null) === (assignment.branch_id ?? null) &&
        (item.district_id ?? null) === (assignment.district_id ?? null)
      );
      if (duplicateActive) {
        return { data: null, error: { code: '23505', message: 'An active role assignment with the same role and scope already exists for this member.' } };
      }
      const nowIso = new Date().toISOString();
      const updated = {
        ...assignment,
        is_active: true,
        assigned_at: new Date(assignment.assigned_at || 0).getTime() > Date.now() ? nowIso : assignment.assigned_at,
        assigned_by_profile_id: actor.id
      };
      localDb.profile_role_assignments = localDb.profile_role_assignments.map((item: any) =>
        item.id === assignment.id ? updated : item
      );
      appendGovernanceAuditLog(
        assignment.is_active ? 'role_assignment.updated' : 'role_assignment.reactivated',
        'profile_role_assignment',
        updated.id,
        updated.branch_id ?? null,
        {
          profile_id: updated.profile_id,
          role_id: updated.role_id,
          role_name: role.name,
          scope_type: updated.scope_type,
          branch_id: updated.branch_id ?? null,
          district_id: updated.district_id ?? null,
          is_active: true,
          expires_at: updated.expires_at ?? null,
          previous: {
            role_id: assignment.role_id,
            role_name: role.name,
            scope_type: assignment.scope_type,
            branch_id: assignment.branch_id ?? null,
            district_id: assignment.district_id ?? null,
            is_active: Boolean(assignment.is_active),
            expires_at: assignment.expires_at ?? null
          }
        }
      );
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('profile_role_assignments_updated'));
      return { data: updated, error: null };
    }

    if (functionName === 'update_profile_role_assignment') {
      const {
        p_assignment_id,
        p_role_id,
        p_scope_type = 'church',
        p_branch_id = null,
        p_district_id = null
      } = args;
      const existing = (localDb.profile_role_assignments || []).find((item: any) => item.id === p_assignment_id);
      if (!existing) {
        return { data: null, error: { code: '23503', message: 'The selected role assignment does not exist.' } };
      }
      const validScope =
        (p_scope_type === 'church' && p_branch_id === null && p_district_id === null) ||
        (p_scope_type === 'branch' && Boolean(p_branch_id) && p_district_id === null) ||
        (p_scope_type === 'district' && Boolean(p_district_id) && p_branch_id === null);
      if (!validScope) {
        return { data: null, error: { code: '22023', message: 'Role assignment scope identifiers do not match the selected scope.' } };
      }
      if (!actorCanManageScope(existing.scope_type, existing.branch_id, existing.district_id)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to manage roles for this scope.' } };
      }
      if (!actorCanManageScope(p_scope_type, p_branch_id, p_district_id)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to assign roles for the target scope.' } };
      }
      if (existing.profile_id === actor.id) {
        return { data: null, error: { code: '42501', message: 'You cannot modify your own role assignment. Ask another authorized administrator.' } };
      }
      const existingRole = (localDb.roles || []).find((item: any) => item.id === existing.role_id);
      const role = (localDb.roles || []).find((item: any) => item.id === p_role_id && item.is_active);
      if (!role) {
        return { data: null, error: { code: '23503', message: 'The selected role is unavailable.' } };
      }
      if (!actorCanManageTargetRole(existingRole?.name) || !actorCanManageTargetRole(role.name)) {
        return { data: null, error: { code: '42501', message: 'Only authorized administrators may modify this role assignment.' } };
      }
      if (p_scope_type === 'branch' && !(localDb.church_branches || []).some((b: any) => b.id === p_branch_id)) {
        return { data: null, error: { code: '23503', message: 'The selected branch does not exist.' } };
      }
      if (p_scope_type === 'district' && !(localDb.districts || []).some((d: any) => d.id === p_district_id)) {
        return { data: null, error: { code: '23503', message: 'The selected district does not exist.' } };
      }
      if (existing.is_active) {
        const duplicateActive = (localDb.profile_role_assignments || []).some((item: any) =>
          item.id !== existing.id &&
          item.is_active &&
          item.profile_id === existing.profile_id &&
          item.role_id === p_role_id &&
          item.scope_type === p_scope_type &&
          (item.branch_id ?? null) === (p_branch_id ?? null) &&
          (item.district_id ?? null) === (p_district_id ?? null)
        );
        if (duplicateActive) {
          return { data: null, error: { code: '23505', message: 'An active role assignment with the same role and scope already exists for this member.' } };
        }
      }
      const updated = {
        ...existing,
        role_id: p_role_id,
        scope_type: p_scope_type,
        branch_id: p_branch_id,
        district_id: p_district_id,
        assigned_by_profile_id: actor.id
      };
      if (
        isActiveChurchSuperAdminAssignment(existing) &&
        !isActiveChurchSuperAdminAssignment(updated) &&
        !hasOtherActiveChurchSuperAdmin(existing.id)
      ) {
        return { data: null, error: { code: '42501', message: 'Cannot remove, deactivate, expire, or downgrade the last active church-wide Super Admin assignment.' } };
      }
      localDb.profile_role_assignments = localDb.profile_role_assignments.map((item: any) =>
        item.id === existing.id ? updated : item
      );
      appendGovernanceAuditLog('role_assignment.updated', 'profile_role_assignment', updated.id, updated.branch_id ?? existing.branch_id ?? null, {
        profile_id: updated.profile_id,
        role_id: updated.role_id,
        role_name: role.name,
        scope_type: updated.scope_type,
        branch_id: updated.branch_id ?? null,
        district_id: updated.district_id ?? null,
        is_active: Boolean(updated.is_active),
        expires_at: updated.expires_at ?? null,
        previous: {
          role_id: existing.role_id,
          role_name: existingRole?.name ?? null,
          scope_type: existing.scope_type,
          branch_id: existing.branch_id ?? null,
          district_id: existing.district_id ?? null,
          is_active: Boolean(existing.is_active),
          expires_at: existing.expires_at ?? null
        }
      });
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('profile_role_assignments_updated'));
      return { data: updated, error: null };
    }

    if (functionName === 'delete_profile_role_assignment') {
      const assignment = (localDb.profile_role_assignments || []).find((item: any) => item.id === args.p_assignment_id);
      if (!assignment) return { data: false, error: null };
      if (!actorCanManageScope(assignment.scope_type, assignment.branch_id, assignment.district_id)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to manage roles for this scope.' } };
      }
      if (assignment.profile_id === actor.id) {
        return { data: null, error: { code: '42501', message: 'You cannot delete your own role assignment. Ask another authorized administrator.' } };
      }
      const existingRole = (localDb.roles || []).find((item: any) => item.id === assignment.role_id);
      if (!actorCanManageTargetRole(existingRole?.name)) {
        return { data: null, error: { code: '42501', message: 'Only authorized administrators may remove this role assignment.' } };
      }
      if (isActiveChurchSuperAdminAssignment(assignment) && !hasOtherActiveChurchSuperAdmin(assignment.id)) {
        return { data: null, error: { code: '42501', message: 'Cannot remove, deactivate, expire, or downgrade the last active church-wide Super Admin assignment.' } };
      }
      localDb.profile_role_assignments = localDb.profile_role_assignments.filter((item: any) => item.id !== assignment.id);
      appendGovernanceAuditLog('role_assignment.deleted', 'profile_role_assignment', assignment.id, assignment.branch_id ?? null, {
        profile_id: assignment.profile_id,
        role_id: assignment.role_id,
        role_name: existingRole?.name ?? null,
        scope_type: assignment.scope_type,
        branch_id: assignment.branch_id ?? null,
        district_id: assignment.district_id ?? null,
        is_active: Boolean(assignment.is_active),
        expires_at: assignment.expires_at ?? null
      });
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('profile_role_assignments_updated'));
      return { data: true, error: null };
    }

    const normalizeSingleHqPerDistrict = (branches: ChurchBranch[], targetDistrictId: string | null, preferredHqBranchId: string | null) =>
      branches.map((branch: ChurchBranch) => {
        if ((branch.district_id ?? null) !== targetDistrictId) return branch;
        if (!preferredHqBranchId) {
          return branch.is_main_branch ? { ...branch, is_main_branch: false } : branch;
        }
        return {
          ...branch,
          is_main_branch: branch.id === preferredHqBranchId
        };
      });

    if (functionName === 'create_district') {
      const { p_name = '', p_region = '', p_country = '', p_description = '' } = args;
      const hasChurchBranchPerm = actorBranchAssignments.some((a: any) => a.scope_type === 'church');
      if (!hasChurchBranchPerm) {
        return { data: null, error: { code: '42501', message: 'Church-wide manage_branches permission is required to create districts.' } };
      }
      if (!String(p_name).trim() || !String(p_region).trim() || !String(p_country).trim()) {
        return { data: null, error: { code: '22023', message: 'District name, region, and country are required.' } };
      }
      const trimmedDesc = String(p_description || '').trim();
      const district: District = {
        id: `dist-${createMockUuid().slice(0, 8)}`,
        name: String(p_name).trim(),
        region: String(p_region).trim(),
        country: String(p_country).trim(),
        ...(trimmedDesc ? { description: trimmedDesc } : {})
      };
      localDb.districts = [...(localDb.districts || []), district];
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('church_branches_updated'));
      return { data: district, error: null };
    }

    if (functionName === 'update_district') {
      const {
        p_district_id,
        p_name = '',
        p_region = '',
        p_country = '',
        p_description = '',
        p_hq_branch_id = null,
        p_update_hq = false
      } = args;
      const existing = (localDb.districts || []).find((d: any) => d.id === p_district_id);
      if (!existing) {
        return { data: null, error: { code: '23503', message: 'The selected district does not exist.' } };
      }
      const hasChurchBranchPerm = actorBranchAssignments.some((a: any) => a.scope_type === 'church');
      if (!hasChurchBranchPerm && !actorCanManageScopeWith(actorBranchAssignments, 'district', null, p_district_id)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to customize this district.' } };
      }
      if (Boolean(p_update_hq) && !hasChurchBranchPerm) {
        return { data: null, error: { code: '42501', message: 'Only church-wide administrators may change district HQ branch designation.' } };
      }
      if (!String(p_name).trim() || !String(p_region).trim() || !String(p_country).trim()) {
        return { data: null, error: { code: '22023', message: 'District name, region, and country are required.' } };
      }
      if (Boolean(p_update_hq) && p_hq_branch_id !== null) {
        const targetBranch = (localDb.church_branches || []).find(
          (b: any) => b.id === p_hq_branch_id && b.district_id === p_district_id
        );
        if (!targetBranch) {
          return { data: null, error: { code: '22023', message: 'The selected HQ branch does not belong to this district.' } };
        }
      }
      const trimmedDesc = String(p_description || '').trim();
      const updatedDistrict: District = {
        ...existing,
        name: String(p_name).trim(),
        region: String(p_region).trim(),
        country: String(p_country).trim(),
        description: trimmedDesc || undefined
      };
      localDb.districts = (localDb.districts || []).map((d: any) => (d.id === p_district_id ? updatedDistrict : d));
      if (Boolean(p_update_hq)) {
        localDb.church_branches = normalizeSingleHqPerDistrict(
          localDb.church_branches || [],
          p_district_id,
          p_hq_branch_id || null
        );
      }
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('church_branches_updated'));
      return { data: updatedDistrict, error: null };
    }

    if (functionName === 'delete_district') {
      const { p_district_id } = args;
      const hasChurchBranchPerm = actorBranchAssignments.some((a: any) => a.scope_type === 'church');
      if (!hasChurchBranchPerm) {
        return { data: null, error: { code: '42501', message: 'Church-wide manage_branches permission is required to delete districts.' } };
      }
      const exists = (localDb.districts || []).some((d: any) => d.id === p_district_id);
      if (!exists) return { data: false, error: null };
      if ((localDb.church_branches || []).some((b: any) => b.district_id === p_district_id)) {
        return { data: null, error: { code: '23503', message: 'Reassign or remove all branches in this district before deleting it.' } };
      }
      localDb.districts = (localDb.districts || []).filter((d: any) => d.id !== p_district_id);
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('church_branches_updated'));
      return { data: true, error: null };
    }

    if (functionName === 'create_church_branch') {
      const {
        p_district_id = null,
        p_name = '',
        p_address = '',
        p_city = '',
        p_state = '',
        p_is_main_branch = false,
        p_code = '',
        p_country = '',
        p_latitude = null,
        p_longitude = null
      } = args;
      const normalizedDistrictId = p_district_id ? String(p_district_id) : null;
      const hasChurchBranchPerm = actorBranchAssignments.some((a: any) => a.scope_type === 'church');
      if (!normalizedDistrictId) {
        if (!hasChurchBranchPerm) {
          return { data: null, error: { code: '42501', message: 'Church-wide manage_branches permission is required to create standalone branches without a district.' } };
        }
      } else {
        const district = (localDb.districts || []).find(
          (d: any) => d.id === normalizedDistrictId && (d.status || 'active') === 'active'
        );
        if (!district) {
          return { data: null, error: { code: '23503', message: 'The selected district does not exist or is inactive.' } };
        }
        if (!hasChurchBranchPerm && !actorCanManageScopeWith(actorBranchAssignments, 'district', null, normalizedDistrictId)) {
          return { data: null, error: { code: '42501', message: 'You do not have permission to create branches in this district.' } };
        }
      }
      if (Boolean(p_is_main_branch) && !hasChurchBranchPerm) {
        return { data: null, error: { code: '42501', message: 'Only church-wide administrators may designate a primary headquarters or main branch.' } };
      }
      if (!String(p_name).trim() || !String(p_address).trim() || !String(p_city).trim() || !String(p_state).trim()) {
        return { data: null, error: { code: '22023', message: 'Branch name, address, city, and state/region are required.' } };
      }
      const coordCheck = validateOptionalCoordinatePair(p_latitude, p_longitude);
      if (!coordCheck.valid) {
        return { data: null, error: { code: '22023', message: coordCheck.error } };
      }
      const trimmedState = String(p_state).trim();
      const trimmedName = String(p_name).trim();
      const generatedCode =
        String(p_code || '').trim().toUpperCase() ||
        `${trimmedName.replace(/[^A-Za-z0-9]+/g, '').slice(0, 4).toUpperCase() || 'BR'}-${createMockUuid().slice(0, 6).toUpperCase()}`;
      const branch: ChurchBranch = {
        id: `branch-${createMockUuid().slice(0, 8)}`,
        district_id: normalizedDistrictId,
        name: trimmedName,
        code: generatedCode,
        address: String(p_address).trim(),
        city: String(p_city).trim(),
        state: trimmedState,
        state_or_region: trimmedState,
        country: String(p_country || '').trim() || 'Sierra Leone',
        description: null,
        phone: null,
        email: null,
        image_url: null,
        gallery_images: [],
        status: 'active',
        is_main_branch: Boolean(p_is_main_branch),
        latitude: coordCheck.latitude,
        longitude: coordCheck.longitude
      };
      let nextBranches = [...(localDb.church_branches || []), branch];
      if (branch.is_main_branch) {
        nextBranches = normalizeSingleHqPerDistrict(nextBranches, branch.district_id, branch.id);
      }
      localDb.church_branches = nextBranches;
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('church_branches_updated'));
      return { data: branch, error: null };
    }

    if (functionName === 'update_church_branch') {
      const {
        p_branch_id,
        p_district_id = null,
        p_name = '',
        p_address = '',
        p_city = '',
        p_state = '',
        p_is_main_branch = false,
        p_latitude = null,
        p_longitude = null
      } = args;
      const normalizedDistrictId = p_district_id ? String(p_district_id) : null;
      const existing = (localDb.church_branches || []).find((b: any) => b.id === p_branch_id);
      if (!existing) {
        return { data: null, error: { code: '23503', message: 'The selected branch does not exist.' } };
      }
      if (
        normalizedDistrictId &&
        !(localDb.districts || []).some((d: any) => d.id === normalizedDistrictId && (d.status || 'active') === 'active')
      ) {
        return { data: null, error: { code: '23503', message: 'The selected district does not exist or is inactive.' } };
      }
      const hasChurchBranchPerm = actorBranchAssignments.some((a: any) => a.scope_type === 'church');
      if (!hasChurchBranchPerm) {
        if (!existing.district_id || !normalizedDistrictId) {
          return { data: null, error: { code: '42501', message: 'Only church-wide administrators may manage standalone branches or attach/detach districts.' } };
        }
        const canManageSource = actorCanManageScopeWith(actorBranchAssignments, 'district', null, existing.district_id);
        const canManageTarget = actorCanManageScopeWith(actorBranchAssignments, 'district', null, normalizedDistrictId);
        if (!canManageSource || !canManageTarget) {
          return { data: null, error: { code: '42501', message: 'You do not have permission to update this branch or move it across districts.' } };
        }
        if (Boolean(p_is_main_branch) !== Boolean(existing.is_main_branch)) {
          return { data: null, error: { code: '42501', message: 'Only church-wide administrators may change district HQ or main branch designation.' } };
        }
      }
      if (!String(p_name).trim() || !String(p_address).trim() || !String(p_city).trim() || !String(p_state).trim()) {
        return { data: null, error: { code: '22023', message: 'Branch name, address, city, and state/region are required.' } };
      }
      const coordCheck = validateOptionalCoordinatePair(p_latitude, p_longitude);
      if (!coordCheck.valid) {
        return { data: null, error: { code: '22023', message: coordCheck.error } };
      }
      const trimmedState = String(p_state).trim();
      const updated: ChurchBranch = {
        ...existing,
        district_id: normalizedDistrictId,
        name: String(p_name).trim(),
        address: String(p_address).trim(),
        city: String(p_city).trim(),
        state: trimmedState,
        state_or_region: trimmedState,
        is_main_branch: Boolean(p_is_main_branch),
        latitude: coordCheck.latitude,
        longitude: coordCheck.longitude
      };
      let nextBranches = (localDb.church_branches || []).map((b: any) => (b.id === p_branch_id ? updated : b));
      if (updated.is_main_branch) {
        nextBranches = normalizeSingleHqPerDistrict(nextBranches, updated.district_id, updated.id);
      }
      localDb.church_branches = nextBranches;
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('church_branches_updated'));
      return { data: updated, error: null };
    }

    if (functionName === 'set_church_branch_details') {
      const {
        p_branch_id,
        p_description = null,
        p_phone = null,
        p_email = null,
        p_image_url = null,
        p_gallery_images = [],
        p_pastor_name = null,
        p_pastor_title = null,
        p_pastor_bio = null,
        p_pastor_photo_url = null,
        p_pastor_phone = null,
        p_pastor_email = null
      } = args;
      const existing = (localDb.church_branches || []).find((b: any) => b.id === p_branch_id);
      if (!existing) {
        return { data: null, error: { code: '23503', message: 'The selected branch does not exist.' } };
      }
      const hasChurchBranchPerm = actorBranchAssignments.some((a: any) => a.scope_type === 'church');
      const canManageViaDistrict = Boolean(
        existing.district_id && actorCanManageScopeWith(actorBranchAssignments, 'district', null, existing.district_id)
      );
      const canManageViaBranch = actorCanManageScopeWith(actorBranchAssignments, 'branch', existing.id, null);
      if (!hasChurchBranchPerm && !canManageViaDistrict && !canManageViaBranch) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to update this branch details and media.' } };
      }
      const isValidBranchImage = (val: string) =>
        (val.length <= 2048 && (/^https?:\/\//i.test(val) || val.startsWith('/'))) ||
        (val.length <= 1_400_000 && /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(val));

      const description = p_description ? String(p_description).trim() : null;
      const phone = p_phone ? String(p_phone).trim() : null;
      const email = p_email ? String(p_email).trim() : null;
      const imageUrl = p_image_url ? String(p_image_url).trim() : null;
      const pastorName = p_pastor_name ? String(p_pastor_name).trim() : null;
      const pastorTitle = p_pastor_title ? String(p_pastor_title).trim() : null;
      const pastorBio = p_pastor_bio ? String(p_pastor_bio).trim() : null;
      const pastorPhotoUrl = p_pastor_photo_url ? String(p_pastor_photo_url).trim() : null;
      const pastorPhone = p_pastor_phone ? String(p_pastor_phone).trim() : null;
      const pastorEmail = p_pastor_email ? String(p_pastor_email).trim() : null;

      if (description && description.length > 4000) {
        return { data: null, error: { code: '22023', message: 'Branch overview description cannot exceed 4000 characters.' } };
      }
      if (phone && phone.length > 60) {
        return { data: null, error: { code: '22023', message: 'Branch phone cannot exceed 60 characters.' } };
      }
      if (email && email.length > 160) {
        return { data: null, error: { code: '22023', message: 'Branch email cannot exceed 160 characters.' } };
      }
      if (imageUrl && !isValidBranchImage(imageUrl)) {
        return { data: null, error: { code: '22023', message: 'Branch cover photo must be a valid HTTPS URL or uploaded JPG, PNG, WebP, or GIF image.' } };
      }
      if (pastorName && pastorName.length > 120) {
        return { data: null, error: { code: '22023', message: 'Branch pastor name cannot exceed 120 characters.' } };
      }
      if (pastorTitle && pastorTitle.length > 120) {
        return { data: null, error: { code: '22023', message: 'Branch pastor title cannot exceed 120 characters.' } };
      }
      if (pastorBio && pastorBio.length > 2000) {
        return { data: null, error: { code: '22023', message: 'Branch pastor bio cannot exceed 2000 characters.' } };
      }
      if (pastorPhone && pastorPhone.length > 60) {
        return { data: null, error: { code: '22023', message: 'Branch pastor phone cannot exceed 60 characters.' } };
      }
      if (pastorEmail && (pastorEmail.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(pastorEmail))) {
        return { data: null, error: { code: '22023', message: 'Branch pastor email must be a valid email address.' } };
      }
      if (pastorPhotoUrl && !isValidBranchImage(pastorPhotoUrl)) {
        return { data: null, error: { code: '22023', message: 'Branch pastor photo must be a valid HTTPS URL or uploaded JPG, PNG, WebP, or GIF image.' } };
      }
      if (!Array.isArray(p_gallery_images) || p_gallery_images.length > 12) {
        return { data: null, error: { code: '22023', message: 'Branch gallery must be an array of up to 12 photos.' } };
      }
      const cleanGallery: string[] = [];
      for (const item of p_gallery_images) {
        const trimmed = typeof item === 'string' ? item.trim() : '';
        if (trimmed) {
          if (!isValidBranchImage(trimmed)) {
            return { data: null, error: { code: '22023', message: 'Every gallery photo must be a valid HTTPS URL or uploaded JPG, PNG, WebP, or GIF image.' } };
          }
          cleanGallery.push(trimmed);
        }
      }

      const updated: ChurchBranch = {
        ...existing,
        description,
        phone,
        email,
        image_url: imageUrl,
        gallery_images: cleanGallery,
        pastor_name: pastorName,
        pastor_title: pastorTitle,
        pastor_bio: pastorBio,
        pastor_photo_url: pastorPhotoUrl,
        pastor_phone: pastorPhone,
        pastor_email: pastorEmail
      };
      localDb.church_branches = (localDb.church_branches || []).map((b: any) => (b.id === p_branch_id ? updated : b));
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('church_branches_updated'));
      return { data: updated, error: null };
    }

    if (functionName === 'update_role_permissions') {
      const { p_role_id, p_permission_ids = [] } = args;
      if (!isSuperAdminActor()) {
        return { data: null, error: { code: '42501', message: 'Only a church-wide Super Admin may customize global role permissions.' } };
      }
      const role = (localDb.roles || []).find((item: any) => item.id === p_role_id && item.is_active);
      if (!role) {
        return { data: null, error: { code: '23503', message: 'The selected role is unavailable.' } };
      }
      if (!Array.isArray(p_permission_ids)) {
        return { data: null, error: { code: '22023', message: 'A valid list of permissions is required.' } };
      }
      const uniquePermissionIds = Array.from(new Set(p_permission_ids.filter((id: unknown) => typeof id === 'string' && id.length > 0)));
      const validPermissionIds = new Set((localDb.permissions || []).map((permission: any) => permission.id));
      if (uniquePermissionIds.some(id => !validPermissionIds.has(id))) {
        return { data: null, error: { code: '23503', message: 'One or more selected permissions do not exist.' } };
      }

      const manageRolesPermission = (localDb.permissions || []).find((permission: any) => permission.key === 'manage_roles');
      if (role.name === 'super_admin' && manageRolesPermission && !uniquePermissionIds.includes(manageRolesPermission.id)) {
        return {
          data: null,
          error: { code: '42501', message: 'Super Admin must retain manage_roles so system governance remains accessible.' }
        };
      }

      const previousKeys = Array.from(new Set(
        (localDb.role_permissions || [])
          .filter((link: any) => link.role_id === p_role_id)
          .map((link: any) => (localDb.permissions || []).find((perm: any) => perm.id === link.permission_id)?.key)
          .filter((key: unknown): key is string => typeof key === 'string')
      )).sort();
      const newKeys = Array.from(new Set(
        uniquePermissionIds
          .map(pid => (localDb.permissions || []).find((perm: any) => perm.id === pid)?.key)
          .filter((key: unknown): key is string => typeof key === 'string')
      )).sort();
      const addedKeys = newKeys.filter(key => !previousKeys.includes(key));
      const removedKeys = previousKeys.filter(key => !newKeys.includes(key));

      const preservedLinks = (localDb.role_permissions || []).filter((link: any) => link.role_id !== p_role_id);
      const updatedLinks = uniquePermissionIds.map(permissionId => ({
        role_id: p_role_id,
        permission_id: permissionId
      }));
      localDb.role_permissions = [...preservedLinks, ...updatedLinks];
      const customized = new Set<string>(Array.isArray(localDb.customized_role_permission_ids) ? localDb.customized_role_permission_ids : []);
      customized.add(p_role_id);
      localDb.customized_role_permission_ids = Array.from(customized);
      if (addedKeys.length > 0 || removedKeys.length > 0) {
        appendGovernanceAuditLog('role_permissions.updated', 'role', p_role_id, null, {
          role_name: role.name,
          added_permissions: addedKeys,
          removed_permissions: removedKeys,
          resulting_permissions: newKeys
        });
      }
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('role_permissions_updated'));
      return { data: updatedLinks, error: null };
    }

    if (functionName === 'save_notification') {
      const {
        p_notification_id = null,
        p_branch_id = null,
        p_title = '',
        p_message = '',
        p_notification_type = 'announcement',
        p_status = 'draft'
      } = args;
      const title = String(p_title || '').trim();
      const message = String(p_message || '').trim();
      const notificationType = String(p_notification_type || 'announcement').trim().toLowerCase();
      const status = String(p_status || 'draft').trim().toLowerCase();

      if (title.length < 1 || title.length > 160) {
        return { data: null, error: { code: '22023', message: 'Notification title must be between 1 and 160 characters.' } };
      }
      if (message.length < 1 || message.length > 4000) {
        return { data: null, error: { code: '22023', message: 'Notification message must be between 1 and 4000 characters.' } };
      }
      if (!['announcement', 'reminder', 'alert', 'event'].includes(notificationType)) {
        return { data: null, error: { code: '22023', message: 'Unsupported notification type.' } };
      }
      if (!['draft', 'published', 'archived'].includes(status)) {
        return { data: null, error: { code: '22023', message: 'Unsupported notification status.' } };
      }
      if (
        p_branch_id !== null &&
        !(localDb.church_branches || []).some((b: any) => b.id === p_branch_id && (b.status || 'active') === 'active')
      ) {
        return { data: null, error: { code: '23503', message: 'The selected branch does not exist or is inactive.' } };
      }

      const notifAssignments = getActorAssignmentsForPermission('manage_notifications');
      const canManageNotifBranch = (targetBranchId: string | null) =>
        notifAssignments.some((a: any) => {
          if (a.scope_type === 'church' && !a.branch_id && !a.district_id) return true;
          if (!targetBranchId) return false;
          if (a.scope_type === 'branch') return a.branch_id === targetBranchId;
          if (a.scope_type === 'district') {
            const branch = (localDb.church_branches || []).find((b: any) => b.id === targetBranchId);
            return Boolean(branch?.district_id && a.district_id === branch.district_id);
          }
          return false;
        });

      if (!canManageNotifBranch(p_branch_id)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to manage notifications for this scope.' } };
      }

      const nowIso = new Date().toISOString();
      let saved: any;
      let action = 'notification.created';
      if (!p_notification_id) {
        saved = {
          id: createMockUuid(),
          branch_id: p_branch_id,
          title,
          message,
          notification_type: notificationType,
          status,
          created_by_profile_id: actor.id,
          created_at: nowIso,
          published_at: status === 'published' ? nowIso : null
        };
        localDb.notifications = [saved, ...(localDb.notifications || [])];
        action = status === 'published' ? 'notification.published' : 'notification.created';
      } else {
        const existing = (localDb.notifications || []).find((n: any) => n.id === p_notification_id);
        if (!existing) {
          return { data: null, error: { code: 'P0002', message: 'The selected notification does not exist.' } };
        }
        if (!canManageNotifBranch(existing.branch_id ?? null)) {
          return { data: null, error: { code: '42501', message: 'You do not have permission to edit this notification.' } };
        }
        if (existing.status === 'published' && status === 'draft') {
          return { data: null, error: { code: '22023', message: 'Published notifications cannot be reverted to draft. Archive it instead.' } };
        }
        saved = {
          ...existing,
          branch_id: p_branch_id,
          title,
          message,
          notification_type: notificationType,
          status,
          published_at:
            status === 'published'
              ? (existing.published_at || nowIso)
              : status === 'archived'
              ? existing.published_at
              : null
        };
        localDb.notifications = (localDb.notifications || []).map((n: any) => (n.id === existing.id ? saved : n));
        if (existing.status !== 'published' && status === 'published') action = 'notification.published';
        else if (existing.status !== 'archived' && status === 'archived') action = 'notification.archived';
        else action = 'notification.updated';
      }

      appendGovernanceAuditLog(action, 'notification', saved.id, saved.branch_id, {
        title: saved.title,
        notification_type: saved.notification_type,
        status: saved.status,
        branch_id: saved.branch_id
      });
      saveLocalDatabase(localDb);
      return { data: saved, error: null };
    }

    if (functionName === 'delete_draft_notification') {
      const existing = (localDb.notifications || []).find((n: any) => n.id === args.p_notification_id);
      if (!existing) return { data: false, error: null };
      const notifAssignments = getActorAssignmentsForPermission('manage_notifications');
      const canManageNotifBranch = (targetBranchId: string | null) =>
        notifAssignments.some((a: any) => {
          if (a.scope_type === 'church' && !a.branch_id && !a.district_id) return true;
          if (!targetBranchId) return false;
          if (a.scope_type === 'branch') return a.branch_id === targetBranchId;
          if (a.scope_type === 'district') {
            const branch = (localDb.church_branches || []).find((b: any) => b.id === targetBranchId);
            return Boolean(branch?.district_id && a.district_id === branch.district_id);
          }
          return false;
        });
      if (!canManageNotifBranch(existing.branch_id ?? null)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to delete this notification.' } };
      }
      if (existing.status !== 'draft') {
        return { data: null, error: { code: '22023', message: 'Only draft notifications can be deleted. Archive published notices instead.' } };
      }
      localDb.notifications = (localDb.notifications || []).filter((n: any) => n.id !== existing.id);
      appendGovernanceAuditLog('notification.deleted', 'notification', existing.id, existing.branch_id ?? null, {
        title: existing.title,
        notification_type: existing.notification_type,
        status: existing.status
      });
      saveLocalDatabase(localDb);
      return { data: true, error: null };
    }

    // Helper for branch-scoped permission checks used by CORE-RES-001, CORE-SUR-001, CORE-COMM-001.
    const canActorUsePermissionForBranch = (permKey: string, targetBranchId: string | null) => {
      const assignments = getActorAssignmentsForPermission(permKey);
      return assignments.some((a: any) => {
        if (a.scope_type === 'church' && !a.branch_id && !a.district_id) return true;
        if (!targetBranchId) return false;
        if (a.scope_type === 'branch') return a.branch_id === targetBranchId;
        if (a.scope_type === 'district') {
          const branch = (localDb.church_branches || []).find((b: any) => b.id === targetBranchId);
          return Boolean(branch?.district_id && a.district_id === branch.district_id);
        }
        return false;
      });
    };

    const canActorUsePermissionForDistrict = (permKey: string, targetDistrictId: string) => {
      const assignments = getActorAssignmentsForPermission(permKey);
      return assignments.some((a: any) => {
        if (a.scope_type === 'church' && !a.branch_id && !a.district_id) return true;
        if (a.scope_type === 'district' && a.district_id === targetDistrictId) return true;
        return false;
      });
    };

    if (functionName === 'save_church_resource') {
      const {
        p_resource_id = null,
        p_branch_id = null,
        p_title = '',
        p_description = '',
        p_category = 'General',
        p_resource_type = 'document',
        p_resource_url = '',
        p_visibility = 'members_only',
        p_status = 'draft'
      } = args;
      const title = String(p_title || '').trim();
      const description = String(p_description || '').trim();
      const category = String(p_category || '').trim() || 'General';
      const resourceType = String(p_resource_type || 'document').trim().toLowerCase();
      const resourceUrl = String(p_resource_url || '').trim();
      const visibility = String(p_visibility || 'members_only').trim().toLowerCase();
      const status = String(p_status || 'draft').trim().toLowerCase();

      if (title.length < 1 || title.length > 160) {
        return { data: null, error: { code: '22023', message: 'Resource title must be between 1 and 160 characters.' } };
      }
      if (!['document', 'video', 'audio', 'image', 'link'].includes(resourceType)) {
        return { data: null, error: { code: '22023', message: 'Unsupported resource type.' } };
      }
      if (!['public', 'members_only', 'staff_only'].includes(visibility)) {
        return { data: null, error: { code: '22023', message: 'Unsupported resource visibility.' } };
      }
      if (!['draft', 'published', 'archived'].includes(status)) {
        return { data: null, error: { code: '22023', message: 'Unsupported resource status.' } };
      }
      if (!/^https?:\/\/\S+$/i.test(resourceUrl) || resourceUrl.length > 2048) {
        return { data: null, error: { code: '22023', message: 'Resource URL must be a valid http:// or https:// address.' } };
      }
      if (
        p_branch_id !== null &&
        !(localDb.church_branches || []).some((b: any) => b.id === p_branch_id && (b.status || 'active') === 'active')
      ) {
        return { data: null, error: { code: '23503', message: 'The selected branch does not exist or is inactive.' } };
      }
      if (!canActorUsePermissionForBranch('manage_resources', p_branch_id)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to manage resources for this scope.' } };
      }

      const nowIso = new Date().toISOString();
      let saved: any;
      let action = 'resource.created';
      if (!p_resource_id) {
        saved = {
          id: createMockUuid(),
          branch_id: p_branch_id,
          title,
          description: description || '',
          category,
          resource_type: resourceType,
          resource_url: resourceUrl,
          visibility,
          status,
          created_by_profile_id: actor.id,
          created_at: nowIso,
          updated_at: nowIso
        };
        localDb.church_resources = [saved, ...(localDb.church_resources || [])];
        action = status === 'published' ? 'resource.published' : status === 'archived' ? 'resource.archived' : 'resource.created';
      } else {
        const existing = (localDb.church_resources || []).find((r: any) => r.id === p_resource_id);
        if (!existing) {
          return { data: null, error: { code: 'P0002', message: 'The selected resource does not exist.' } };
        }
        if (!canActorUsePermissionForBranch('manage_resources', existing.branch_id ?? null)) {
          return { data: null, error: { code: '42501', message: 'You do not have permission to edit this resource.' } };
        }
        saved = {
          ...existing,
          branch_id: p_branch_id,
          title,
          description: description || '',
          category,
          resource_type: resourceType,
          resource_url: resourceUrl,
          visibility,
          status,
          updated_at: nowIso
        };
        localDb.church_resources = (localDb.church_resources || []).map((r: any) => (r.id === existing.id ? saved : r));
        action = existing.status !== 'published' && status === 'published'
          ? 'resource.published'
          : existing.status !== 'archived' && status === 'archived'
          ? 'resource.archived'
          : 'resource.updated';
      }
      appendGovernanceAuditLog(action, 'church_resource', saved.id, saved.branch_id, {
        title: saved.title,
        category: saved.category,
        resource_type: saved.resource_type,
        visibility: saved.visibility,
        status: saved.status
      });
      saveLocalDatabase(localDb);
      return { data: saved, error: null };
    }

    if (functionName === 'delete_church_resource') {
      const existing = (localDb.church_resources || []).find((r: any) => r.id === args.p_resource_id);
      if (!existing) return { data: false, error: null };
      if (!canActorUsePermissionForBranch('manage_resources', existing.branch_id ?? null)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to delete this resource.' } };
      }
      localDb.church_resources = (localDb.church_resources || []).filter((r: any) => r.id !== existing.id);
      appendGovernanceAuditLog('resource.deleted', 'church_resource', existing.id, existing.branch_id ?? null, {
        title: existing.title,
        visibility: existing.visibility,
        status: existing.status
      });
      saveLocalDatabase(localDb);
      return { data: true, error: null };
    }

    if (functionName === 'save_facility_resource') {
      const {
        p_resource_id = null,
        p_branch_id = null,
        p_name = '',
        p_category = 'Venue & Rooms',
        p_total_quantity = 1,
        p_unit_rental_cost_sle = 0,
        p_location = '',
        p_status = 'available'
      } = args;
      const name = String(p_name || '').trim();
      const totalQty = Number(p_total_quantity);
      const unitCost = Number(p_unit_rental_cost_sle);
      const status = String(p_status || 'available').trim().toLowerCase();
      if (!name || name.length > 160) {
        return { data: null, error: { code: '22023', message: 'Resource name must be between 1 and 160 characters.' } };
      }
      if (!Number.isInteger(totalQty) || totalQty < 1) {
        return { data: null, error: { code: '22023', message: 'Total quantity must be at least 1.' } };
      }
      if (!Number.isFinite(unitCost) || unitCost < 0) {
        return { data: null, error: { code: '22023', message: 'Unit rental cost cannot be negative.' } };
      }
      if (!['available', 'maintenance', 'retired'].includes(status)) {
        return { data: null, error: { code: '22023', message: 'Unsupported facility resource status.' } };
      }
      if (!canActorUsePermissionForBranch('manage_resources', p_branch_id)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to manage facility resources for this scope.' } };
      }
      const nowIso = new Date().toISOString();
      let saved: any;
      if (!p_resource_id) {
        saved = {
          id: createMockUuid(),
          branch_id: p_branch_id,
          name,
          category: String(p_category || 'Venue & Rooms').trim() || 'Venue & Rooms',
          total_quantity: totalQty,
          unit_rental_cost_sle: unitCost,
          location: String(p_location || '').trim(),
          status,
          created_by_profile_id: actor.id,
          created_at: nowIso,
          updated_at: nowIso
        };
        localDb.facility_resources = [saved, ...(localDb.facility_resources || [])];
      } else {
        const existing = (localDb.facility_resources || []).find((fr: any) => fr.id === p_resource_id);
        if (!existing) return { data: null, error: { code: 'P0002', message: 'Facility resource not found.' } };
        if (!canActorUsePermissionForBranch('manage_resources', existing.branch_id ?? null)) {
          return { data: null, error: { code: '42501', message: 'You do not have permission to edit this facility resource.' } };
        }
        const activeReserved = (localDb.resource_reservations || [])
          .filter((rr: any) => rr.resource_id === p_resource_id && ['pending', 'confirmed'].includes(rr.status))
          .reduce((sum: number, rr: any) => sum + Number(rr.quantity_reserved || 0), 0);
        if (totalQty < activeReserved) {
          return { data: null, error: { code: '22023', message: `Total quantity (${totalQty}) cannot be less than currently reserved quantity (${activeReserved}).` } };
        }
        saved = {
          ...existing,
          branch_id: p_branch_id,
          name,
          category: String(p_category || 'Venue & Rooms').trim() || 'Venue & Rooms',
          total_quantity: totalQty,
          unit_rental_cost_sle: unitCost,
          location: String(p_location || '').trim(),
          status,
          updated_at: nowIso
        };
        localDb.facility_resources = (localDb.facility_resources || []).map((fr: any) => (fr.id === existing.id ? saved : fr));
      }
      appendGovernanceAuditLog(
        p_resource_id ? 'facility_resource.updated' : 'facility_resource.created',
        'facility_resource',
        saved.id,
        saved.branch_id,
        { name: saved.name, total_quantity: saved.total_quantity, status: saved.status }
      );
      saveLocalDatabase(localDb);
      return { data: saved, error: null };
    }

    if (functionName === 'reserve_event_resource') {
      const { p_event_id, p_resource_id, p_quantity = 1, p_notes = null, p_idempotency_key = null } = args;
      const qty = Number(p_quantity);
      if (!Number.isInteger(qty) || qty < 1) {
        return { data: null, error: { code: '22023', message: 'Reservation quantity must be at least 1.' } };
      }
      const idemKey = String(p_idempotency_key || '').trim() || null;
      if (idemKey) {
        const replay = (localDb.resource_reservations || []).find((rr: any) => rr.idempotency_key === idemKey);
        if (replay) {
          if (
            replay.event_id === p_event_id &&
            replay.resource_id === p_resource_id &&
            (canActorUsePermissionForBranch('manage_resources', replay.branch_id ?? null) ||
              canActorUsePermissionForBranch('manage_events', replay.branch_id ?? null))
          ) {
            return { data: replay, error: null };
          }
          return { data: null, error: { code: '23505', message: 'Idempotency key has already been used for a different reservation.' } };
        }
      }
      const ev = (localDb.events || []).find((e: any) => e.id === p_event_id);
      if (!ev) return { data: null, error: { code: 'P0002', message: 'The selected event does not exist.' } };
      if (!canActorUsePermissionForBranch('manage_resources', ev.branch_id ?? null) && !canActorUsePermissionForBranch('manage_events', ev.branch_id ?? null)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to reserve resources for this event.' } };
      }
      const res = (localDb.facility_resources || []).find((fr: any) => fr.id === p_resource_id);
      if (!res) return { data: null, error: { code: 'P0002', message: 'The selected resource does not exist.' } };
      if (res.branch_id && ev.branch_id && res.branch_id !== ev.branch_id) {
        return { data: null, error: { code: '42501', message: 'This resource belongs to a different branch than the event.' } };
      }
      if (res.status !== 'available') {
        return { data: null, error: { code: '22023', message: `This resource is currently unavailable for reservation (${res.status}).` } };
      }
      const activeReserved = (localDb.resource_reservations || [])
        .filter((rr: any) => rr.resource_id === p_resource_id && ['pending', 'confirmed'].includes(rr.status))
        .reduce((sum: number, rr: any) => sum + Number(rr.quantity_reserved || 0), 0);
      if (activeReserved + qty > Number(res.total_quantity)) {
        return {
          data: null,
          error: {
            code: '22023',
            message: `Insufficient quantity available. Requested ${qty}, available ${Math.max(Number(res.total_quantity) - activeReserved, 0)}.`
          }
        };
      }
      const nowIso = new Date().toISOString();
      const saved = {
        id: createMockUuid(),
        event_id: p_event_id,
        resource_id: p_resource_id,
        branch_id: ev.branch_id ?? res.branch_id ?? null,
        quantity_reserved: qty,
        unit_cost_snapshot_sle: Number(res.unit_rental_cost_sle || 0),
        rental_cost_sle: Number(res.unit_rental_cost_sle || 0) * qty,
        status: 'confirmed',
        idempotency_key: idemKey,
        notes: p_notes ? String(p_notes).trim() : null,
        reserved_by_profile_id: actor.id,
        reserved_at: nowIso,
        returned_at: null,
        cancelled_at: null,
        updated_at: nowIso
      };
      localDb.resource_reservations = [saved, ...(localDb.resource_reservations || [])];
      appendGovernanceAuditLog('resource_reservation.created', 'resource_reservation', saved.id, saved.branch_id, {
        event_id: saved.event_id,
        resource_id: saved.resource_id,
        quantity_reserved: saved.quantity_reserved,
        rental_cost_sle: saved.rental_cost_sle
      });
      saveLocalDatabase(localDb);
      return { data: saved, error: null };
    }

    if (functionName === 'update_resource_reservation_status') {
      const { p_reservation_id, p_status, p_notes = null } = args;
      const status = String(p_status || '').trim().toLowerCase();
      if (!['confirmed', 'returned', 'cancelled'].includes(status)) {
        return { data: null, error: { code: '22023', message: 'Unsupported reservation status.' } };
      }
      const existing = (localDb.resource_reservations || []).find((rr: any) => rr.id === p_reservation_id);
      if (!existing) return { data: null, error: { code: 'P0002', message: 'Reservation not found.' } };
      if (!canActorUsePermissionForBranch('manage_resources', existing.branch_id ?? null) && !canActorUsePermissionForBranch('manage_events', existing.branch_id ?? null)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to update this reservation.' } };
      }
      if (['returned', 'cancelled'].includes(existing.status) && existing.status !== status) {
        return { data: null, error: { code: '22023', message: `Closed reservations (${existing.status}) cannot transition to ${status}.` } };
      }
      const nowIso = new Date().toISOString();
      const saved = {
        ...existing,
        status,
        notes: p_notes ? String(p_notes).trim() : existing.notes,
        returned_at: status === 'returned' ? (existing.returned_at || nowIso) : existing.returned_at,
        cancelled_at: status === 'cancelled' ? (existing.cancelled_at || nowIso) : existing.cancelled_at,
        updated_at: nowIso
      };
      localDb.resource_reservations = (localDb.resource_reservations || []).map((rr: any) => (rr.id === existing.id ? saved : rr));
      appendGovernanceAuditLog(`resource_reservation.${status}`, 'resource_reservation', saved.id, saved.branch_id, {
        event_id: saved.event_id,
        resource_id: saved.resource_id,
        previous_status: existing.status,
        status: saved.status
      });
      saveLocalDatabase(localDb);
      return { data: saved, error: null };
    }

    if (functionName === 'save_event_survey') {
      const {
        p_survey_id = null,
        p_event_id = null,
        p_title = '',
        p_description = '',
        p_respondent_scope = 'attendees',
        p_status = 'draft',
        p_opens_at = null,
        p_closes_at = null,
        p_questions = []
      } = args;
      const title = String(p_title || '').trim();
      const description = String(p_description || '').trim();
      const scope = String(p_respondent_scope || 'attendees').trim().toLowerCase();
      let status = String(p_status || 'draft').trim().toLowerCase();
      if (status === 'published') status = 'active';
      if (!title || title.length > 160) {
        return { data: null, error: { code: '22023', message: 'Survey title must be between 1 and 160 characters.' } };
      }
      if (!['all_members', 'registrants', 'attendees'].includes(scope)) {
        return { data: null, error: { code: '22023', message: 'Unsupported respondent scope.' } };
      }
      if (!['draft', 'active', 'closed', 'archived'].includes(status)) {
        return { data: null, error: { code: '22023', message: 'Unsupported survey status.' } };
      }
      if (p_opens_at && p_closes_at && Date.parse(p_closes_at) <= Date.parse(p_opens_at)) {
        return { data: null, error: { code: '22023', message: 'Survey close time must be after open time.' } };
      }
      if (!Array.isArray(p_questions)) {
        return { data: null, error: { code: '22023', message: 'Survey questions must be a JSON array.' } };
      }
      const ev = (localDb.events || []).find((e: any) => e.id === p_event_id);
      if (!ev) return { data: null, error: { code: 'P0002', message: 'The selected event does not exist.' } };
      if (!canActorUsePermissionForBranch('manage_surveys', ev.branch_id ?? null)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to manage surveys for this event.' } };
      }

      const nowIso = new Date().toISOString();
      let saved: any;
      let existingResponseCount = 0;
      let action = 'event_survey.created';
      if (!p_survey_id) {
        saved = {
          id: createMockUuid(),
          event_id: p_event_id,
          title,
          description,
          respondent_scope: scope,
          status,
          opens_at: p_opens_at,
          closes_at: p_closes_at,
          created_by_profile_id: actor.id,
          created_at: nowIso,
          updated_at: nowIso
        };
        localDb.event_surveys = [saved, ...(localDb.event_surveys || [])];
        action = status === 'active' ? 'event_survey.activated' : 'event_survey.created';
      } else {
        const existing = (localDb.event_surveys || []).find((s: any) => s.id === p_survey_id);
        if (!existing) return { data: null, error: { code: 'P0002', message: 'The selected survey does not exist.' } };
        const origEvent = (localDb.events || []).find((e: any) => e.id === existing.event_id);
        if (!canActorUsePermissionForBranch('manage_surveys', origEvent?.branch_id ?? null)) {
          return { data: null, error: { code: '42501', message: 'You do not have permission to edit this survey.' } };
        }
        existingResponseCount = (localDb.event_survey_responses || []).filter((r: any) => r.survey_id === p_survey_id).length;
        saved = {
          ...existing,
          event_id: existingResponseCount > 0 ? existing.event_id : p_event_id,
          title,
          description,
          respondent_scope: scope,
          status,
          opens_at: p_opens_at,
          closes_at: p_closes_at,
          updated_at: nowIso
        };
        localDb.event_surveys = (localDb.event_surveys || []).map((s: any) => (s.id === existing.id ? saved : s));
        action = existing.status !== 'active' && status === 'active'
          ? 'event_survey.activated'
          : existing.status !== 'closed' && status === 'closed'
          ? 'event_survey.closed'
          : 'event_survey.updated';
      }

      if (existingResponseCount === 0) {
        const allowedTypes = ['short_text', 'long_text', 'single_choice', 'multiple_choice', 'checkbox', 'number', 'date', 'rating', 'yes_no'];
        for (const q of p_questions) {
          const qt = String(q?.question_text || '').trim();
          const qType = String(q?.question_type || 'short_text').trim().toLowerCase();
          const opts = Array.isArray(q?.options) ? q.options : [];
          if (!qt || qt.length > 500) {
            return { data: null, error: { code: '22023', message: 'Every survey question must be between 1 and 500 characters.' } };
          }
          if (!allowedTypes.includes(qType)) {
            return { data: null, error: { code: '22023', message: `Unsupported survey question type: ${qType}.` } };
          }
          if (['single_choice', 'multiple_choice'].includes(qType) && opts.length < 2) {
            return { data: null, error: { code: '22023', message: 'Choice questions must include at least two options.' } };
          }
        }
        localDb.event_survey_questions = (localDb.event_survey_questions || []).filter((q: any) => q.survey_id !== saved.id);
        const newQs = p_questions.map((q: any, idx: number) => ({
          id: createMockUuid(),
          survey_id: saved.id,
          question_text: String(q.question_text || '').trim(),
          question_type: String(q.question_type || 'short_text').trim().toLowerCase(),
          is_required: Boolean(q.is_required),
          options: Array.isArray(q.options) ? q.options : [],
          sort_order: idx,
          created_at: nowIso
        }));
        localDb.event_survey_questions = [...(localDb.event_survey_questions || []), ...newQs];
      }

      appendGovernanceAuditLog(action, 'event_survey', saved.id, ev.branch_id ?? null, {
        event_id: saved.event_id,
        title: saved.title,
        respondent_scope: saved.respondent_scope,
        status: saved.status
      });
      saveLocalDatabase(localDb);
      return { data: saved, error: null };
    }

    if (functionName === 'delete_draft_event_survey') {
      const existing = (localDb.event_surveys || []).find((s: any) => s.id === args.p_survey_id);
      if (!existing) return { data: false, error: null };
      const ev = (localDb.events || []).find((e: any) => e.id === existing.event_id);
      if (!canActorUsePermissionForBranch('manage_surveys', ev?.branch_id ?? null)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to delete this survey.' } };
      }
      if (existing.status !== 'draft') {
        return { data: null, error: { code: '22023', message: 'Only draft surveys can be deleted. Close or archive active surveys instead.' } };
      }
      if ((localDb.event_survey_responses || []).some((r: any) => r.survey_id === existing.id)) {
        return { data: null, error: { code: '22023', message: 'Surveys with recorded responses cannot be deleted.' } };
      }
      localDb.event_survey_questions = (localDb.event_survey_questions || []).filter((q: any) => q.survey_id !== existing.id);
      localDb.event_surveys = (localDb.event_surveys || []).filter((s: any) => s.id !== existing.id);
      appendGovernanceAuditLog('event_survey.deleted', 'event_survey', existing.id, ev?.branch_id ?? null, { title: existing.title });
      saveLocalDatabase(localDb);
      return { data: true, error: null };
    }

    if (functionName === 'submit_event_survey_response') {
      const { p_survey_id, p_answers } = args;
      if ((actor.membership_status || 'active') !== 'active' || (actor.record_status || 'active') !== 'active') {
        return { data: null, error: { code: '42501', message: 'Only active members may respond to surveys' } };
      }
      if (!Array.isArray(p_answers)) {
        return { data: null, error: { code: '22023', message: 'Answers must be supplied as a JSON array' } };
      }
      const survey = (localDb.event_surveys || []).find((s: any) => s.id === p_survey_id);
      if (!survey) {
        return { data: null, error: { code: 'P0002', message: 'Survey not found' } };
      }
      const nowMs = Date.now();
      if (
        (survey.status !== 'active' && survey.status !== 'published') ||
        (survey.opens_at && Date.parse(survey.opens_at) > nowMs) ||
        (survey.closes_at && Date.parse(survey.closes_at) <= nowMs)
      ) {
        return { data: null, error: { code: '22023', message: 'Survey is not currently open' } };
      }
      if (survey.respondent_scope === 'registrants') {
        const reg = (localDb.event_registrations || []).find(
          (r: any) => r.event_id === survey.event_id && r.member_id === actor.id && ['confirmed', 'checked_in', 'attended', 'absent'].includes(r.status)
        );
        if (!reg) return { data: null, error: { code: '42501', message: 'Only registered event members may respond' } };
      } else if (survey.respondent_scope === 'attendees') {
        const reg = (localDb.event_registrations || []).find(
          (r: any) => r.event_id === survey.event_id && r.member_id === actor.id && ['checked_in', 'attended'].includes(r.status)
        );
        if (!reg) return { data: null, error: { code: '42501', message: 'Only recorded attendees may respond' } };
      }
      if ((localDb.event_survey_responses || []).some((r: any) => r.survey_id === p_survey_id && r.member_id === actor.id)) {
        return { data: null, error: { code: '23505', message: 'You have already submitted a response to this survey.' } };
      }
      const surveyQuestions = (localDb.event_survey_questions || []).filter((q: any) => q.survey_id === p_survey_id);
      const seenQids = new Set<string>();
      const preparedAnswers: Array<{ question_id: string; answer_value: any }> = [];
      for (const ans of p_answers) {
        if (!ans || typeof ans !== 'object') {
          return { data: null, error: { code: '22023', message: 'Each survey answer must be a JSON object.' } };
        }
        const qid = String(ans.question_id || '').trim();
        if (!qid || seenQids.has(qid)) {
          return { data: null, error: { code: '22023', message: 'A survey question can only be answered once.' } };
        }
        seenQids.add(qid);
        const question = surveyQuestions.find((q: any) => q.id === qid);
        if (!question) {
          return { data: null, error: { code: '22023', message: 'Question does not belong to this survey' } };
        }
        const hasValue = Object.prototype.hasOwnProperty.call(ans, 'answer_value');
        const hasLegacy = Object.prototype.hasOwnProperty.call(ans, 'answer');
        if (!hasValue && !hasLegacy) {
          return { data: null, error: { code: '22023', message: 'Each answer must include an answer value' } };
        }
        const val = hasValue ? ans.answer_value : ans.answer;
        if (val === null || val === undefined) {
          return { data: null, error: { code: '22023', message: 'Answer value cannot be null.' } };
        }
        if (['short_text', 'long_text', 'date'].includes(question.question_type)) {
          if (typeof val !== 'string') return { data: null, error: { code: '22023', message: 'Text answer must be a string.' } };
          if (question.is_required && !val.trim()) return { data: null, error: { code: '22023', message: 'A required survey question is unanswered' } };
        } else if (question.question_type === 'rating') {
          if (typeof val !== 'number' || !Number.isInteger(val) || val < 1 || val > 5) {
            return { data: null, error: { code: '22023', message: 'Rating answer must be a whole number between 1 and 5.' } };
          }
        } else if (question.question_type === 'number') {
          if (typeof val !== 'number' || !Number.isFinite(val)) {
            return { data: null, error: { code: '22023', message: 'Numeric answer must be a number.' } };
          }
        } else if (question.question_type === 'yes_no') {
          if (typeof val !== 'boolean') return { data: null, error: { code: '22023', message: 'Yes/No answer must be a boolean.' } };
        } else if (question.question_type === 'single_choice') {
          if (typeof val !== 'string') return { data: null, error: { code: '22023', message: 'Single choice answer must be a string option.' } };
          if (Array.isArray(question.options) && question.options.length > 0 && !question.options.includes(val)) {
            return { data: null, error: { code: '22023', message: 'Selected option is not valid for this question.' } };
          }
        } else if (question.question_type === 'multiple_choice') {
          if (!Array.isArray(val)) return { data: null, error: { code: '22023', message: 'Multiple choice answer must be an array of options.' } };
          if (question.is_required && val.length === 0) return { data: null, error: { code: '22023', message: 'A required survey question is unanswered' } };
          if (Array.isArray(question.options) && question.options.length > 0 && val.some((opt: any) => !question.options.includes(opt))) {
            return { data: null, error: { code: '22023', message: 'One or more selected options are invalid for this question.' } };
          }
        }
        preparedAnswers.push({ question_id: qid, answer_value: val });
      }
      if (surveyQuestions.some((q: any) => q.is_required && !seenQids.has(q.id))) {
        return { data: null, error: { code: '22023', message: 'A required survey question is unanswered' } };
      }

      const nowIso = new Date().toISOString();
      const response = {
        id: createMockUuid(),
        survey_id: p_survey_id,
        member_id: actor.id,
        submitted_at: nowIso
      };
      const answerRows = preparedAnswers.map(a => ({
        id: createMockUuid(),
        response_id: response.id,
        question_id: a.question_id,
        survey_id: p_survey_id,
        answer_value: a.answer_value,
        created_at: nowIso
      }));
      localDb.event_survey_responses = [response, ...(localDb.event_survey_responses || [])];
      localDb.event_survey_answers = [...(localDb.event_survey_answers || []), ...answerRows];
      saveLocalDatabase(localDb);
      return { data: response, error: null };
    }

    if (functionName === 'publish_notification') {
      const {
        p_notification_id = null,
        p_branch_id = null,
        p_district_id = null,
        p_ministry_id = null,
        p_audience_scope = null,
        p_recipient_profile_ids = null,
        p_title = '',
        p_message = '',
        p_notification_type = 'announcement',
        p_idempotency_key = null
      } = args;
      const idemKey = String(p_idempotency_key || '').trim() || null;
      if (idemKey) {
        const existingByKey = (localDb.notifications || []).find(
          (n: any) => n.created_by_profile_id === actor.id && n.idempotency_key === idemKey
        );
        if (existingByKey) {
          const delivered = (localDb.notification_recipients || []).filter(
            (nr: any) => nr.notification_id === existingByKey.id && nr.delivery_status === 'sent'
          ).length;
          return {
            data: {
              notification: existingByKey,
              notification_id: existingByKey.id,
              status: existingByKey.status,
              recipient_count: existingByKey.recipient_count || delivered,
              delivered_count: delivered,
              idempotent_replay: true,
              published_at: existingByKey.published_at
            },
            error: null
          };
        }
      }

      const title = String(p_title || '').trim();
      const message = String(p_message || '').trim();
      const notificationType = String(p_notification_type || 'announcement').trim().toLowerCase();
      let scope = String(p_audience_scope || '').trim().toLowerCase();
      if (!scope) {
        scope = p_ministry_id ? 'ministry' : p_district_id ? 'district' : p_branch_id ? 'branch' : 'church';
      }
      if (!title || title.length > 160) {
        return { data: null, error: { code: '22023', message: 'Notification title must be between 1 and 160 characters.' } };
      }
      if (!message || message.length > 4000) {
        return { data: null, error: { code: '22023', message: 'Notification message must be between 1 and 4000 characters.' } };
      }
      if (!['announcement', 'reminder', 'alert', 'event'].includes(notificationType)) {
        return { data: null, error: { code: '22023', message: 'Unsupported notification type.' } };
      }
      if (!['church', 'district', 'branch', 'ministry', 'selected'].includes(scope)) {
        return { data: null, error: { code: '22023', message: 'Unsupported audience scope.' } };
      }

      let resolvedBranchId: string | null = p_branch_id ?? null;
      let resolvedDistrictId: string | null = p_district_id ?? null;
      let resolvedMinistryId: string | null = p_ministry_id ?? null;
      const isActiveProf = (p: any) =>
        (p.record_status || 'active') === 'active' && (p.membership_status || 'active') === 'active';
      let recipientIds: string[] = [];

      if (scope === 'church') {
        resolvedBranchId = null;
        resolvedDistrictId = null;
        resolvedMinistryId = null;
        if (!canActorUsePermissionForBranch('manage_notifications', null)) {
          return { data: null, error: { code: '42501', message: 'You do not have permission to publish church-wide notifications.' } };
        }
        recipientIds = (localDb.profiles || []).filter(isActiveProf).map((p: any) => p.id);
      } else if (scope === 'district') {
        if (!resolvedDistrictId) return { data: null, error: { code: '22023', message: 'District scope requires a district_id.' } };
        if (!canActorUsePermissionForDistrict('manage_notifications', resolvedDistrictId)) {
          return { data: null, error: { code: '42501', message: 'You do not have permission to publish notifications for this district.' } };
        }
        resolvedBranchId = null;
        resolvedMinistryId = null;
        const districtBranchIds = new Set(
          (localDb.church_branches || []).filter((b: any) => b.district_id === resolvedDistrictId).map((b: any) => b.id)
        );
        recipientIds = (localDb.profiles || [])
          .filter((p: any) => isActiveProf(p) && districtBranchIds.has(p.branch_id))
          .map((p: any) => p.id);
      } else if (scope === 'branch') {
        if (!resolvedBranchId) return { data: null, error: { code: '22023', message: 'Branch scope requires a branch_id.' } };
        if (!canActorUsePermissionForBranch('manage_notifications', resolvedBranchId)) {
          return { data: null, error: { code: '42501', message: 'You do not have permission to publish notifications for this branch.' } };
        }
        resolvedDistrictId = null;
        resolvedMinistryId = null;
        recipientIds = (localDb.profiles || [])
          .filter((p: any) => isActiveProf(p) && p.branch_id === resolvedBranchId)
          .map((p: any) => p.id);
      } else if (scope === 'ministry') {
        if (!resolvedMinistryId) return { data: null, error: { code: '22023', message: 'Ministry scope requires a ministry_id.' } };
        const min = (localDb.ministries || []).find((m: any) => m.id === resolvedMinistryId);
        if (!min) return { data: null, error: { code: '23503', message: 'The selected ministry does not exist.' } };
        resolvedBranchId = min.branch_id ?? resolvedBranchId;
        if (!canActorUsePermissionForBranch('manage_notifications', resolvedBranchId)) {
          return { data: null, error: { code: '42501', message: 'You do not have permission to publish notifications for this ministry.' } };
        }
        resolvedDistrictId = null;
        const memberSet = new Set(
          (localDb.ministry_members || [])
            .filter((mm: any) => mm.ministry_id === resolvedMinistryId && mm.status === 'active')
            .map((mm: any) => mm.member_id)
        );
        recipientIds = (localDb.profiles || [])
          .filter((p: any) => isActiveProf(p) && memberSet.has(p.id))
          .map((p: any) => p.id);
      } else if (scope === 'selected') {
        if (!Array.isArray(p_recipient_profile_ids) || p_recipient_profile_ids.length === 0) {
          return { data: null, error: { code: '22023', message: 'Selected audience requires at least one recipient profile ID.' } };
        }
        if (resolvedBranchId && !canActorUsePermissionForBranch('manage_notifications', resolvedBranchId)) {
          return { data: null, error: { code: '42501', message: 'You do not have permission to publish notifications for this branch.' } };
        }
        if (!resolvedBranchId && !canActorUsePermissionForBranch('manage_notifications', null)) {
          return { data: null, error: { code: '42501', message: 'Branch scope is required unless you hold church-wide notification permissions.' } };
        }
        for (const pid of p_recipient_profile_ids) {
          const prof = (localDb.profiles || []).find((p: any) => p.id === pid);
          if (prof && !canActorUsePermissionForBranch('manage_notifications', prof.branch_id ?? null)) {
            return { data: null, error: { code: '42501', message: 'One or more selected recipients are outside your permitted scope.' } };
          }
        }
        const targetSet = new Set(p_recipient_profile_ids);
        recipientIds = (localDb.profiles || [])
          .filter((p: any) => isActiveProf(p) && targetSet.has(p.id))
          .map((p: any) => p.id);
      }

      const uniqueRecipients = [...new Set(recipientIds)];
      const nowIso = new Date().toISOString();
      let saved: any;
      let action = 'notification.published';
      if (!p_notification_id) {
        saved = {
          id: createMockUuid(),
          branch_id: resolvedBranchId,
          district_id: resolvedDistrictId,
          ministry_id: resolvedMinistryId,
          audience_scope: scope,
          idempotency_key: idemKey,
          title,
          message,
          notification_type: notificationType,
          status: 'published',
          created_by_profile_id: actor.id,
          created_at: nowIso,
          published_at: nowIso,
          last_published_at: nowIso,
          delivery_attempts: 1,
          recipient_count: 0
        };
        localDb.notifications = [saved, ...(localDb.notifications || [])];
      } else {
        const existing = (localDb.notifications || []).find((n: any) => n.id === p_notification_id);
        if (!existing) return { data: null, error: { code: 'P0002', message: 'The selected notification does not exist.' } };
        if (!canActorUsePermissionForBranch('manage_notifications', existing.branch_id ?? null)) {
          return { data: null, error: { code: '42501', message: 'You do not have permission to publish this notification.' } };
        }
        if (existing.status === 'archived') {
          return { data: null, error: { code: '22023', message: 'Archived notifications cannot be republished.' } };
        }
        action = existing.status === 'published' ? 'notification.retried' : 'notification.published';
        saved = {
          ...existing,
          branch_id: resolvedBranchId,
          district_id: resolvedDistrictId,
          ministry_id: resolvedMinistryId,
          audience_scope: scope,
          idempotency_key: idemKey || existing.idempotency_key || null,
          title,
          message,
          notification_type: notificationType,
          status: 'published',
          published_at: existing.published_at || nowIso,
          last_published_at: nowIso,
          delivery_attempts: Number(existing.delivery_attempts || 0) + 1
        };
        localDb.notifications = (localDb.notifications || []).map((n: any) => (n.id === existing.id ? saved : n));
      }

      const receipts = [...(localDb.notification_recipients || [])];
      for (const pid of uniqueRecipients) {
        const idx = receipts.findIndex((nr: any) => nr.notification_id === saved.id && nr.profile_id === pid);
        if (idx >= 0) {
          receipts[idx] = {
            ...receipts[idx],
            delivery_status: 'sent',
            delivered_at: receipts[idx].delivered_at || nowIso,
            attempt_count: Number(receipts[idx].attempt_count || 0) + 1,
            last_error: null,
            updated_at: nowIso
          };
        } else {
          receipts.push({
            id: createMockUuid(),
            notification_id: saved.id,
            profile_id: pid,
            delivery_status: 'sent',
            delivered_at: nowIso,
            read_at: null,
            attempt_count: 1,
            last_error: null,
            created_at: nowIso,
            updated_at: nowIso
          });
        }
      }
      localDb.notification_recipients = receipts;
      const totalRecipients = receipts.filter((nr: any) => nr.notification_id === saved.id).length;
      const deliveredCount = receipts.filter((nr: any) => nr.notification_id === saved.id && nr.delivery_status === 'sent').length;
      saved = { ...saved, recipient_count: totalRecipients };
      localDb.notifications = (localDb.notifications || []).map((n: any) => (n.id === saved.id ? saved : n));

      appendGovernanceAuditLog(action, 'notification', saved.id, saved.branch_id, {
        title: saved.title,
        audience_scope: saved.audience_scope,
        recipient_count: totalRecipients,
        delivery_attempts: saved.delivery_attempts,
        idempotency_key: saved.idempotency_key
      });
      saveLocalDatabase(localDb);
      return {
        data: {
          notification: saved,
          notification_id: saved.id,
          status: saved.status,
          recipient_count: totalRecipients,
          delivered_count: deliveredCount,
          idempotent_replay: false,
          published_at: saved.published_at
        },
        error: null
      };
    }

    if (functionName === 'mark_notification_read') {
      let updated = false;
      const nowIso = new Date().toISOString();
      localDb.notification_recipients = (localDb.notification_recipients || []).map((nr: any) => {
        if (nr.notification_id === args.p_notification_id && nr.profile_id === actor.id) {
          updated = true;
          return { ...nr, read_at: nr.read_at || nowIso, updated_at: nowIso };
        }
        return nr;
      });
      if (updated) saveLocalDatabase(localDb);
      return { data: updated, error: null };
    }

    if (functionName === 'mark_all_notifications_read') {
      let count = 0;
      const nowIso = new Date().toISOString();
      localDb.notification_recipients = (localDb.notification_recipients || []).map((nr: any) => {
        if (nr.profile_id === actor.id && !nr.read_at) {
          count += 1;
          return { ...nr, read_at: nowIso, updated_at: nowIso };
        }
        return nr;
      });
      if (count > 0) saveLocalDatabase(localDb);
      return { data: count, error: null };
    }

    if (functionName === 'save_church_stream') {
      const streamAssignments = getActorAssignmentsForPermission('manage_streams');
      const hasExplicitBranchArg = Object.prototype.hasOwnProperty.call(args, 'p_branch_id');
      const {
        p_stream_id = null,
        p_branch_id = null,
        p_title = '',
        p_description = '',
        p_platform = 'youtube',
        p_visibility = 'public',
        p_status = 'scheduled',
        p_broadcast_mode = 'external_embed',
        p_stream_url = '',
        p_thumbnail_url = null,
        p_scheduled_start = new Date().toISOString(),
        p_event_id = null,
        p_event_occurrence_date = null,
        p_chat_enabled = null,
        p_prayer_requests_enabled = null
      } = args;

      const title = String(p_title || '').trim();
      if (!title) {
        return { data: null, error: { code: '22023', message: 'Broadcast title is required.' } };
      }
      const cleanUrl = String(p_stream_url || '').trim();
      if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
        return { data: null, error: { code: '22023', message: 'Stream URL must begin with https:// or http://' } };
      }

      const eventId = p_event_id ? String(p_event_id).trim() || null : null;
      const occurrenceDate = p_event_occurrence_date ? String(p_event_occurrence_date).trim() || null : null;
      if (occurrenceDate && !eventId) {
        return { data: null, error: { code: '22023', message: 'An event occurrence date requires a linked event.' } };
      }
      if (occurrenceDate) {
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(occurrenceDate);
        if (!match) {
          return { data: null, error: { code: '22007', message: 'Event occurrence date must be a valid YYYY-MM-DD date.' } };
        }
        const [, yStr, mStr, dStr] = match;
        const y = Number(yStr);
        const m = Number(mStr);
        const d = Number(dStr);
        const utcCheck = new Date(Date.UTC(y, m - 1, d));
        if (utcCheck.getUTCFullYear() !== y || utcCheck.getUTCMonth() !== m - 1 || utcCheck.getUTCDate() !== d) {
          return { data: null, error: { code: '22007', message: 'Event occurrence date must be a valid YYYY-MM-DD date.' } };
        }
      }

      const streams = localDb.streams || [];
      const existing = p_stream_id ? streams.find((item: any) => item.id === p_stream_id) : null;
      if (p_stream_id && !existing) {
        return { data: null, error: { code: 'P0002', message: 'Broadcast not found.' } };
      }

      const targetBranchId = existing
        ? (hasExplicitBranchArg ? (p_branch_id || null) : (existing.branch_id ?? null))
        : (hasExplicitBranchArg ? (p_branch_id || null) : (eventId ? null : (actor.branch_id ?? null)));

      if (existing) {
        if (
          !actorCanManageScopeWith(streamAssignments, existing.branch_id ? 'branch' : 'church', existing.branch_id, null) ||
          !actorCanManageScopeWith(streamAssignments, targetBranchId ? 'branch' : 'church', targetBranchId, null)
        ) {
          return { data: null, error: { code: '42501', message: 'Insufficient permission to manage broadcasts in this scope.' } };
        }
      } else if (!actorCanManageScopeWith(streamAssignments, targetBranchId ? 'branch' : 'church', targetBranchId, null)) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to schedule broadcasts in this scope.' } };
      }

      if (eventId) {
        const linkedEvent = (localDb.events || []).find((ev: any) => ev.id === eventId);
        if (!linkedEvent) {
          return { data: null, error: { code: '23503', message: 'Linked church event was not found.' } };
        }
        if ((linkedEvent.branch_id ?? null) !== (targetBranchId ?? null)) {
          return { data: null, error: { code: '22023', message: 'Linked event must belong to the same branch scope as the broadcast.' } };
        }
        const isNewOrEventChanged = !existing || (existing.event_id ?? null) !== eventId;
        if (isNewOrEventChanged && linkedEvent.status === 'cancelled') {
          return { data: null, error: { code: '22023', message: 'Cannot link a broadcast to a cancelled church event.' } };
        }
        if (occurrenceDate && linkedEvent.start_time) {
          const eventStartMs = Date.parse(linkedEvent.start_time);
          if (!Number.isNaN(eventStartMs)) {
            const minAllowedDate = new Date(eventStartMs - 86400000).toISOString().slice(0, 10);
            if (occurrenceDate < minAllowedDate) {
              return { data: null, error: { code: '22023', message: 'Event occurrence date cannot precede the linked event start schedule.' } };
            }
          }
        }
      }

      const nowIso = new Date().toISOString();
      if (existing) {
        const isClosing = ['ended', 'archived', 'cancelled'].includes(p_status);
        const updated = {
          ...existing,
          branch_id: targetBranchId,
          title,
          description: String(p_description || '').trim(),
          platform: p_platform,
          privacy: p_visibility,
          visibility: p_visibility,
          status: p_status,
          broadcast_mode: p_broadcast_mode || 'external_embed',
          embed_url: cleanUrl,
          stream_url: cleanUrl,
          thumbnail_url: p_thumbnail_url || undefined,
          scheduled_start: p_scheduled_start || existing.scheduled_start,
          event_id: eventId,
          event_occurrence_date: eventId ? occurrenceDate : null,
          livekit_room_name: existing.livekit_room_name ?? null,
          stage_enabled: isClosing ? false : Boolean(existing.stage_enabled ?? false),
          chat_enabled:
            typeof p_chat_enabled === 'boolean' ? p_chat_enabled : existing.chat_enabled !== false,
          prayer_requests_enabled:
            typeof p_prayer_requests_enabled === 'boolean'
              ? p_prayer_requests_enabled
              : existing.prayer_requests_enabled !== false,
          livekit_room_status: isClosing && (existing.livekit_room_name || existing.livekit_room_status === 'active')
            ? 'ended'
            : (existing.livekit_room_status || 'idle'),
          livekit_active_participants: isClosing ? 0 : Number(existing.livekit_active_participants || 0),
          peak_concurrent_viewers: Math.max(Number(existing.peak_concurrent_viewers || 0), Number(existing.view_count || 0)),
          recording_status: existing.recording_status || 'none',
          last_error: p_status === 'live' && existing.status !== 'live' ? null : (existing.last_error ?? null),
          started_at: p_status === 'live' && !existing.started_at ? nowIso : existing.started_at ?? null,
          ended_at: isClosing && !existing.ended_at
            ? nowIso
            : ['live', 'scheduled'].includes(p_status)
              ? null
              : existing.ended_at ?? null,
          updated_at: nowIso
        };
        localDb.streams = streams.map((item: any) => (item.id === p_stream_id ? updated : item));
        if (updated.status !== 'live' || !updated.stage_enabled) {
          localDb.stream_join_requests = (localDb.stream_join_requests || []).map((req: any) =>
            req.stream_id === p_stream_id && ['pending', 'approved', 'on_stage'].includes(req.status)
              ? {
                  ...req,
                  status: 'expired',
                  connection_state: 'offline',
                  reconnect_grace_until: null,
                  stage_left_at: req.status === 'on_stage' ? (req.stage_left_at || nowIso) : req.stage_left_at,
                  updated_at: nowIso
                }
              : req
          );
        }
        if (isClosing) {
          localDb.stream_destinations = (localDb.stream_destinations || []).map((dest: any) =>
            dest.stream_id === p_stream_id && dest.status === 'live'
              ? { ...dest, status: 'stopped', ended_at: dest.ended_at || nowIso, updated_at: nowIso }
              : dest
          );
          let stoppedRecs = 0;
          localDb.stream_recordings = (localDb.stream_recordings || []).map((rec: any) => {
            if (rec.stream_id === p_stream_id && rec.status === 'recording') {
              stoppedRecs += 1;
              return {
                ...rec,
                status: 'processing',
                ended_at: rec.ended_at || nowIso,
                duration_seconds: rec.duration_seconds ?? Math.max(0, Math.floor((Date.now() - Date.parse(rec.started_at || nowIso)) / 1000)),
                updated_at: nowIso
              };
            }
            return rec;
          });
          if (stoppedRecs > 0 && updated.recording_status === 'recording') {
            updated.recording_status = 'processing';
            localDb.streams = localDb.streams.map((item: any) => (item.id === p_stream_id ? updated : item));
          }
        }
        saveLocalDatabase(localDb);
        notifyStreamsFeedListeners('UPDATE', updated, existing);
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_streams_updated', { detail: { action: 'updated', streamId: updated.id } }));
        return { data: updated, error: null };
      }

      const created = {
        id: `stream_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        branch_id: targetBranchId,
        title,
        description: String(p_description || '').trim(),
        platform: p_platform,
        privacy: p_visibility,
        visibility: p_visibility,
        status: p_status,
        broadcast_mode: p_broadcast_mode || 'external_embed',
        embed_url: cleanUrl,
        stream_url: cleanUrl,
        thumbnail_url: p_thumbnail_url || undefined,
        scheduled_start: p_scheduled_start || nowIso,
        event_id: eventId,
        event_occurrence_date: eventId ? occurrenceDate : null,
        livekit_room_name: null,
        stage_enabled: false,
        chat_enabled: typeof p_chat_enabled === 'boolean' ? p_chat_enabled : true,
        prayer_requests_enabled:
          typeof p_prayer_requests_enabled === 'boolean' ? p_prayer_requests_enabled : true,
        livekit_room_status: 'idle',
        livekit_active_participants: 0,
        peak_concurrent_viewers: 0,
        recording_status: 'none',
        started_at: p_status === 'live' ? nowIso : null,
        ended_at: ['ended', 'archived', 'cancelled'].includes(p_status) ? nowIso : null,
        view_count: 0,
        created_by_profile_id: actor.id,
        created_at: nowIso
      };
      localDb.streams = [created, ...streams];
      saveLocalDatabase(localDb);
      notifyStreamsFeedListeners('INSERT', created);
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_streams_updated', { detail: { action: 'created', streamId: created.id } }));
      return { data: created, error: null };
    }

    if (functionName === 'set_church_stream_status') {
      const streamAssignments = getActorAssignmentsForPermission('manage_streams');
      const { p_stream_id, p_status } = args;
      const streams = localDb.streams || [];
      const existing = streams.find((item: any) => item.id === p_stream_id);
      if (!existing) {
        return { data: null, error: { code: 'P0002', message: 'Broadcast not found.' } };
      }
      if (!actorCanManageScopeWith(streamAssignments, existing.branch_id ? 'branch' : 'church', existing.branch_id, null)) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to update broadcast status.' } };
      }
      const nowIso = new Date().toISOString();
      const isClosing = ['ended', 'archived', 'cancelled'].includes(p_status);
      let updated = {
        ...existing,
        status: p_status,
        stage_enabled: isClosing ? false : Boolean(existing.stage_enabled ?? false),
        livekit_room_status: isClosing && (existing.livekit_room_name || existing.livekit_room_status === 'active')
          ? 'ended'
          : (existing.livekit_room_status || 'idle'),
        livekit_active_participants: isClosing ? 0 : Number(existing.livekit_active_participants || 0),
        last_error: p_status === 'live' && existing.status !== 'live' ? null : (existing.last_error ?? null),
        started_at: p_status === 'live' && !existing.started_at ? nowIso : existing.started_at ?? null,
        ended_at: isClosing && !existing.ended_at
          ? nowIso
          : ['live', 'scheduled'].includes(p_status)
            ? null
            : existing.ended_at ?? null,
        updated_at: nowIso
      };
      localDb.streams = streams.map((item: any) => (item.id === p_stream_id ? updated : item));
      if (updated.status !== 'live') {
        localDb.stream_join_requests = (localDb.stream_join_requests || []).map((req: any) =>
          req.stream_id === p_stream_id && ['pending', 'approved', 'on_stage'].includes(req.status)
            ? {
                ...req,
                status: 'expired',
                connection_state: 'offline',
                reconnect_grace_until: null,
                stage_left_at: req.status === 'on_stage' ? (req.stage_left_at || nowIso) : req.stage_left_at,
                updated_at: nowIso
              }
            : req
        );
      }
      if (isClosing) {
        let stoppedDests = 0;
        localDb.stream_destinations = (localDb.stream_destinations || []).map((dest: any) => {
          if (dest.stream_id === p_stream_id && dest.status === 'live') {
            stoppedDests += 1;
            return { ...dest, status: 'stopped', ended_at: dest.ended_at || nowIso, updated_at: nowIso };
          }
          return dest;
        });
        let stoppedRecs = 0;
        localDb.stream_recordings = (localDb.stream_recordings || []).map((rec: any) => {
          if (rec.stream_id === p_stream_id && rec.status === 'recording') {
            stoppedRecs += 1;
            return {
              ...rec,
              status: 'processing',
              ended_at: rec.ended_at || nowIso,
              duration_seconds: rec.duration_seconds ?? Math.max(0, Math.floor((Date.now() - Date.parse(rec.started_at || nowIso)) / 1000)),
              updated_at: nowIso
            };
          }
          return rec;
        });
        if (stoppedRecs > 0 && updated.recording_status === 'recording') {
          updated = { ...updated, recording_status: 'processing' };
          localDb.streams = localDb.streams.map((item: any) => (item.id === p_stream_id ? updated : item));
        }
        if (existing.status !== p_status) {
          localDb.stream_operational_events = [
            {
              id: createMockUuid(),
              stream_id: p_stream_id,
              branch_id: existing.branch_id ?? null,
              source: 'lifecycle',
              severity: 'info',
              event_type: 'stream.lifecycle.terminated',
              message: `Broadcast moved to ${p_status}; stage closed and live ingest/recordings finalized.`,
              actor_profile_id: actor.id,
              details: {
                previous_status: existing.status,
                next_status: p_status,
                stopped_destinations: stoppedDests,
                finalized_recordings: stoppedRecs
              },
              created_at: nowIso
            },
            ...(localDb.stream_operational_events || [])
          ];
        }
      } else if (p_status === 'live' && existing.status !== 'live') {
        localDb.stream_operational_events = [
          {
            id: createMockUuid(),
            stream_id: p_stream_id,
            branch_id: existing.branch_id ?? null,
            source: 'lifecycle',
            severity: 'info',
            event_type: 'stream.lifecycle.started',
            message: 'Broadcast started live transmission.',
            actor_profile_id: actor.id,
            details: { previous_status: existing.status, next_status: p_status },
            created_at: nowIso
          },
          ...(localDb.stream_operational_events || [])
        ];
      }
      saveLocalDatabase(localDb);
      notifyStreamsFeedListeners('UPDATE', updated, existing);
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_streams_updated', { detail: { action: 'status', streamId: updated.id, status: p_status } }));
      return { data: updated, error: null };
    }

    if (functionName === 'delete_church_stream') {
      const streamAssignments = getActorAssignmentsForPermission('manage_streams');
      const { p_stream_id } = args;
      const streams = localDb.streams || [];
      const existing = streams.find((item: any) => item.id === p_stream_id);
      if (!existing) {
        return { data: null, error: { code: 'P0002', message: 'Broadcast not found.' } };
      }
      if (!actorCanManageScopeWith(streamAssignments, existing.branch_id ? 'branch' : 'church', existing.branch_id, null)) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to delete this broadcast.' } };
      }
      localDb.streams = streams.filter((item: any) => item.id !== p_stream_id);
      localDb.stream_chat_messages = (localDb.stream_chat_messages || []).filter((msg: any) => msg.stream_id !== p_stream_id);
      localDb.stream_destinations = (localDb.stream_destinations || []).filter((d: any) => d.stream_id !== p_stream_id);
      localDb.stream_credentials = (localDb.stream_credentials || []).filter((c: any) => c.stream_id !== p_stream_id);
      localDb.stream_prayer_requests = (localDb.stream_prayer_requests || []).filter((p: any) => p.stream_id !== p_stream_id);
      localDb.stream_join_requests = (localDb.stream_join_requests || []).filter((j: any) => j.stream_id !== p_stream_id);
      localDb.stream_recordings = (localDb.stream_recordings || []).filter((r: any) => r.stream_id !== p_stream_id);
      localDb.stream_operational_events = (localDb.stream_operational_events || []).filter((e: any) => e.stream_id !== p_stream_id);
      localDb.audit_logs = [
        ...(localDb.audit_logs || []),
        {
          id: createMockUuid(),
          actor_profile_id: actor.id,
          action: 'stream.deleted',
          entity_type: 'stream',
          entity_id: p_stream_id,
          branch_id: existing.branch_id ?? null,
          details: { title: existing.title, status: existing.status, broadcast_mode: existing.broadcast_mode || 'external_embed' },
          created_at: new Date().toISOString()
        }
      ];
      saveLocalDatabase(localDb);
      notifyStreamsFeedListeners('DELETE', null, existing);
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_streams_updated', { detail: { action: 'deleted', streamId: p_stream_id } }));
      return { data: true, error: null };
    }

    if (functionName === 'moderate_stream_chat_message') {
      const streamAssignments = getActorAssignmentsForPermission('manage_streams');
      const { p_message_id, p_status } = args;
      const messages = localDb.stream_chat_messages || [];
      const existingMsg = messages.find((item: any) => item.id === p_message_id);
      if (!existingMsg) {
        return { data: null, error: { code: 'P0002', message: 'Chat message not found.' } };
      }
      const stream = (localDb.streams || []).find((item: any) => item.id === existingMsg.stream_id);
      if (!stream || !actorCanManageScopeWith(streamAssignments, stream.branch_id ? 'branch' : 'church', stream.branch_id, null)) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to moderate this stream chat.' } };
      }
      const updatedMsg = { ...existingMsg, status: p_status };
      localDb.stream_chat_messages = messages.map((item: any) => (item.id === p_message_id ? updatedMsg : item));
      saveLocalDatabase(localDb);
      const listeners = channelMap.get(`stream_chat:${updatedMsg.stream_id}`) || [];
      listeners.forEach(listener => {
        if (listener.event === 'postgres_changes') {
          listener.callback({ eventType: 'UPDATE', new: updatedMsg });
        }
      });
      return { data: updatedMsg, error: null };
    }

    if (functionName === 'list_stream_mention_candidates') {
      const { p_stream_id, p_search } = args;
      const stream = (localDb.streams || []).find((item: any) => item.id === p_stream_id);
      if (!stream) {
        return { data: [], error: null };
      }
      const query = String(p_search || '').trim().toLowerCase();
      const list = (localDb.profiles || [])
        .filter((p: any) => {
          const status = p.membership_status || 'active';
          const portalStatus = p.portal_access_status || 'active';
          if (status === 'archived' || portalStatus === 'suspended') return false;
          if (stream.branch_id && p.branch_id && p.branch_id !== stream.branch_id) {
            const participated = (localDb.stream_chat_messages || []).some(
              (m: any) => m.stream_id === p_stream_id && (m.sender_profile_id === p.id || m.user_id === p.id)
            );
            if (!participated) return false;
          }
          if (!query) return true;
          const fullName = `${p.first_name || ''} ${p.last_name || ''}`.toLowerCase();
          return fullName.includes(query);
        })
        .sort((a: any, b: any) => {
          if (actor && a.id === actor.id && b.id !== actor.id) return 1;
          if (actor && b.id === actor.id && a.id !== actor.id) return -1;
          return `${a.first_name} ${a.last_name}`.localeCompare(`${b.first_name} ${b.last_name}`);
        })
        .slice(0, 25)
        .map((p: any) => ({
          id: p.id,
          first_name: p.first_name,
          last_name: p.last_name,
          avatar_url: p.avatar_url,
          primary_role: p.primary_role || 'member'
        }));
      return { data: list, error: null };
    }

    if (functionName === 'send_stream_chat_message') {
      if (!actor) {
        return { data: null, error: { code: '42501', message: 'Active member profile is required.' } };
      }
      const { p_stream_id, p_message, p_reply_to_message_id, p_mentions } = args;
      const cleanMessage = String(p_message || '').trim();
      if (!cleanMessage) {
        return { data: null, error: { code: '22023', message: 'Message cannot be empty.' } };
      }
      if (cleanMessage.length > 2000) {
        return { data: null, error: { code: '22001', message: 'Chat messages cannot exceed 2000 characters.' } };
      }
      const stream = (localDb.streams || []).find((item: any) => item.id === p_stream_id);
      if (!stream || stream.status !== 'live') {
        return { data: null, error: { code: '42501', message: 'Live chat is open only while the broadcast is live.' } };
      }
      if (stream.chat_enabled === false) {
        return { data: null, error: { code: '42501', message: 'Live chat is disabled for this broadcast.' } };
      }
      const messages = localDb.stream_chat_messages || [];
      let replyPreview: any = null;
      if (p_reply_to_message_id) {
        const parent = messages.find(
          (m: any) => m.id === p_reply_to_message_id && m.stream_id === p_stream_id && (m.status || 'visible') === 'visible'
        );
        if (parent) {
          const parentAuthor =
            parent.profile ||
            (localDb.profiles || []).find((p: any) => p.id === (parent.sender_profile_id || parent.user_id));
          replyPreview = {
            id: parent.id,
            sender_name: parentAuthor
              ? `${parentAuthor.first_name || 'Member'} ${parentAuthor.last_name || ''}`.trim()
              : 'Member',
            snippet: String(parent.message || '').slice(0, 120)
          };
        }
      }
      const sanitizedMentions = Array.isArray(p_mentions)
        ? p_mentions
            .map((m: any) => {
              const prof = (localDb.profiles || []).find((p: any) => p.id === m?.profile_id);
              return prof
                ? {
                    profile_id: prof.id,
                    display_name: `${prof.first_name || 'Member'} ${prof.last_name || ''}`.trim()
                  }
                : null;
            })
            .filter(Boolean)
        : [];
      const createdMsg = {
        id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        stream_id: p_stream_id,
        user_id: actor.id,
        sender_profile_id: actor.id,
        message: cleanMessage,
        status: 'visible',
        reply_to_message_id: replyPreview ? p_reply_to_message_id : null,
        reply_preview: replyPreview,
        mentions: sanitizedMentions,
        reactions: {},
        edited_at: null,
        deleted_at: null,
        created_at: new Date().toISOString(),
        profile: {
          first_name: actor.first_name,
          last_name: actor.last_name,
          avatar_url: actor.avatar_url,
          primary_role: actor.primary_role || 'member'
        }
      };
      localDb.stream_chat_messages = [...messages, createdMsg];
      saveLocalDatabase(localDb);
      const listeners = channelMap.get(`stream_chat:${p_stream_id}`) || [];
      listeners.forEach(listener => {
        if (listener.event === 'postgres_changes') {
          listener.callback({ eventType: 'INSERT', new: createdMsg });
        }
      });
      return { data: createdMsg, error: null };
    }

    if (functionName === 'edit_stream_chat_message') {
      if (!actor) {
        return { data: null, error: { code: '42501', message: 'Active member profile is required.' } };
      }
      const { p_message_id, p_message, p_mentions } = args;
      const cleanMessage = String(p_message || '').trim();
      if (!cleanMessage) {
        return { data: null, error: { code: '22023', message: 'Edited message cannot be empty.' } };
      }
      const messages = localDb.stream_chat_messages || [];
      const existing = messages.find((m: any) => m.id === p_message_id);
      if (!existing || (existing.status || 'visible') !== 'visible') {
        return { data: null, error: { code: 'P0002', message: 'Chat message is no longer available.' } };
      }
      if ((existing.sender_profile_id || existing.user_id) !== actor.id) {
        return { data: null, error: { code: '42501', message: 'You can only edit your own chat messages.' } };
      }
      const stream = (localDb.streams || []).find((item: any) => item.id === existing.stream_id);
      if (!stream || stream.status !== 'live') {
        return { data: null, error: { code: '42501', message: 'Messages can only be edited while the broadcast is live.' } };
      }
      const nextMentions = Array.isArray(p_mentions)
        ? p_mentions
            .map((m: any) => {
              const prof = (localDb.profiles || []).find((p: any) => p.id === m?.profile_id);
              return prof
                ? {
                    profile_id: prof.id,
                    display_name: `${prof.first_name || 'Member'} ${prof.last_name || ''}`.trim()
                  }
                : null;
            })
            .filter(Boolean)
        : existing.mentions || [];
      const updatedMsg = {
        ...existing,
        message: cleanMessage,
        mentions: nextMentions,
        edited_at: new Date().toISOString()
      };
      localDb.stream_chat_messages = messages.map((m: any) => (m.id === p_message_id ? updatedMsg : m));
      saveLocalDatabase(localDb);
      const listeners = channelMap.get(`stream_chat:${updatedMsg.stream_id}`) || [];
      listeners.forEach(listener => {
        if (listener.event === 'postgres_changes') {
          listener.callback({ eventType: 'UPDATE', new: updatedMsg });
        }
      });
      return { data: updatedMsg, error: null };
    }

    if (functionName === 'delete_own_stream_chat_message') {
      if (!actor) {
        return { data: null, error: { code: '42501', message: 'Active member profile is required.' } };
      }
      const { p_message_id } = args;
      const messages = localDb.stream_chat_messages || [];
      const existing = messages.find((m: any) => m.id === p_message_id);
      if (!existing) {
        return { data: null, error: { code: 'P0002', message: 'Chat message not found.' } };
      }
      if ((existing.sender_profile_id || existing.user_id) !== actor.id) {
        return { data: null, error: { code: '42501', message: 'You can only delete your own chat messages.' } };
      }
      const updatedMsg = {
        ...existing,
        status: 'removed',
        deleted_at: new Date().toISOString()
      };
      localDb.stream_chat_messages = messages.map((m: any) => (m.id === p_message_id ? updatedMsg : m));
      saveLocalDatabase(localDb);
      const listeners = channelMap.get(`stream_chat:${updatedMsg.stream_id}`) || [];
      listeners.forEach(listener => {
        if (listener.event === 'postgres_changes') {
          listener.callback({ eventType: 'UPDATE', new: updatedMsg });
        }
      });
      return { data: updatedMsg, error: null };
    }

    if (functionName === 'toggle_stream_chat_reaction') {
      if (!actor) {
        return { data: null, error: { code: '42501', message: 'Active member profile is required.' } };
      }
      const { p_message_id, p_emoji } = args;
      const allowed = ['🙏', '🙌', '❤️', '🔥', '👏', '✨', '😊', '💯', '🕊️', '🎶'];
      if (!allowed.includes(p_emoji)) {
        return { data: null, error: { code: '22023', message: 'Unsupported reaction emoji.' } };
      }
      const messages = localDb.stream_chat_messages || [];
      const existing = messages.find((m: any) => m.id === p_message_id);
      if (!existing || (existing.status || 'visible') !== 'visible') {
        return { data: null, error: { code: 'P0002', message: 'Chat message is unavailable for reactions.' } };
      }
      const stream = (localDb.streams || []).find((item: any) => item.id === existing.stream_id);
      if (!stream || stream.status !== 'live') {
        return { data: null, error: { code: '42501', message: 'Reactions are available while the broadcast is live.' } };
      }
      const reactions = { ...(existing.reactions || {}) };
      const currentList: string[] = Array.isArray(reactions[p_emoji]) ? reactions[p_emoji].map(String) : [];
      const nextList = currentList.includes(actor.id)
        ? currentList.filter(id => id !== actor.id)
        : [...currentList, actor.id];
      if (nextList.length === 0) {
        delete reactions[p_emoji];
      } else {
        reactions[p_emoji] = nextList;
      }
      const updatedMsg = { ...existing, reactions };
      localDb.stream_chat_messages = messages.map((m: any) => (m.id === p_message_id ? updatedMsg : m));
      saveLocalDatabase(localDb);
      const listeners = channelMap.get(`stream_chat:${updatedMsg.stream_id}`) || [];
      listeners.forEach(listener => {
        if (listener.event === 'postgres_changes') {
          listener.callback({ eventType: 'UPDATE', new: updatedMsg });
        }
      });
      return { data: updatedMsg, error: null };
    }

    const sanitizeMockSecretRef = (backendRaw: any, refRaw: any): { ok: boolean; value?: string; message?: string } => {
      const backend = String(backendRaw || '').trim().toLowerCase();
      const ref = String(refRaw || '').trim();
      if (!['edge_secret', 'vault', 'livekit_ingress'].includes(backend)) {
        return { ok: false, message: `Unsupported credential backend: ${backendRaw || ''}` };
      }
      if (!ref || ref.length > 160) {
        return { ok: false, message: 'Secret reference is required and must not exceed 160 characters.' };
      }
      if (/\s/.test(ref)) {
        return { ok: false, message: 'Secret reference must not contain whitespace.' };
      }
      if (/^(rtmps?:\/\/|https?:\/\/|sk_|sk-|aiza|ghp_|eyj)/i.test(ref)) {
        return { ok: false, message: 'Store a server-side secret reference (such as edge_secret:YOUTUBE_STREAM_KEY_MAIN), not a raw stream key or URL.' };
      }
      if (backend === 'edge_secret') {
        if (!/^(edge_secret:)?[A-Za-z][A-Za-z0-9_]{2,79}$/.test(ref)) {
          return { ok: false, message: 'Edge Function secret references must match edge_secret:SECRET_NAME.' };
        }
        return { ok: true, value: `edge_secret:${ref.replace(/^edge_secret:/i, '').toUpperCase()}` };
      }
      if (backend === 'vault') {
        if (!/^(vault:)?[A-Za-z0-9_.:-]{3,120}$/.test(ref)) {
          return { ok: false, message: 'Vault secret references must match vault:<secret-id-or-name>.' };
        }
        return { ok: true, value: `vault:${ref.replace(/^vault:/i, '')}` };
      }
      if (!/^(livekit_ingress:)?[A-Za-z0-9_-]{3,120}$/.test(ref)) {
        return { ok: false, message: 'LiveKit ingress references must match livekit_ingress:<ingress-id>.' };
      }
      return { ok: true, value: `livekit_ingress:${ref.replace(/^livekit_ingress:/i, '')}` };
    };

    const sanitizeMockMaskedHint = (hintRaw: any): { ok: boolean; value?: string | null; message?: string } => {
      const hint = String(hintRaw || '').trim();
      if (!hint) return { ok: true, value: null };
      if (hint.length > 32) {
        return { ok: false, message: 'Masked credential hint cannot exceed 32 characters.' };
      }
      if (/^(rtmps?:\/\/|https?:\/\/|sk_|sk-|aiza|ghp_|eyj)/i.test(hint)) {
        return { ok: false, message: 'Masked hint must only be a short masked preview, never a raw secret or URL.' };
      }
      return { ok: true, value: hint };
    };

    const projectSafeDestination = (dest: any) => {
      const cred = dest.credential_id
        ? (localDb.stream_credentials || []).find((c: any) => c.id === dest.credential_id) || null
        : null;
      return {
        id: dest.id,
        stream_id: dest.stream_id,
        provider: dest.provider,
        destination_name: dest.destination_name,
        playback_url: dest.playback_url ?? null,
        ingest_endpoint: dest.ingest_endpoint ?? null,
        external_stream_id: dest.external_stream_id ?? null,
        credential_id: dest.credential_id ?? null,
        masked_key_hint: dest.masked_key_hint ?? cred?.masked_hint ?? null,
        status: dest.status,
        is_primary: Boolean(dest.is_primary),
        last_error: dest.last_error ?? null,
        started_at: dest.started_at ?? null,
        ended_at: dest.ended_at ?? null,
        created_by_profile_id: dest.created_by_profile_id ?? null,
        created_at: dest.created_at,
        updated_at: dest.updated_at,
        credential_backend: cred?.credential_backend ?? null,
        credential_status: cred?.status ?? null,
        rotated_from_credential_id: cred?.rotated_from_credential_id ?? null
      };
    };

    const appendStreamAuditLog = (action: string, entityType: string, entityId: string, branchId: string | null, details: Record<string, any>) => {
      localDb.audit_logs = [
        ...(localDb.audit_logs || []),
        {
          id: createMockUuid(),
          actor_profile_id: actor?.id || null,
          action,
          entity_type: entityType,
          entity_id: entityId,
          branch_id: branchId,
          details,
          created_at: new Date().toISOString()
        }
      ];
    };

    if (functionName === 'list_stream_destinations') {
      if (!actor) {
        return { data: null, error: { code: '42501', message: 'Active member profile is required' } };
      }
      const { p_stream_id } = args;
      const stream = (localDb.streams || []).find((item: any) => item.id === p_stream_id);
      if (!stream) {
        return { data: null, error: { code: 'P0002', message: 'Broadcast not found' } };
      }
      const destAssignments = getActorAssignmentsForPermission('manage_stream_destinations');
      const streamAssignments = getActorAssignmentsForPermission('manage_streams');
      const scopeType = stream.branch_id ? 'branch' : 'church';
      const canView =
        actorCanManageScopeWith(destAssignments, scopeType, stream.branch_id, null) ||
        actorCanManageScopeWith(streamAssignments, scopeType, stream.branch_id, null);
      if (!canView) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to view broadcast destinations in this scope' } };
      }
      const list = (localDb.stream_destinations || [])
        .filter((d: any) => d.stream_id === p_stream_id)
        .sort((a: any, b: any) => {
          if (Boolean(a.is_primary) !== Boolean(b.is_primary)) return a.is_primary ? -1 : 1;
          return String(a.created_at).localeCompare(String(b.created_at));
        })
        .map(projectSafeDestination);
      return { data: list, error: null };
    }

    if (functionName === 'save_stream_destination') {
      if (!actor) {
        return { data: null, error: { code: '42501', message: 'Active member profile is required' } };
      }
      const {
        p_destination_id = null,
        p_stream_id = null,
        p_provider = 'youtube',
        p_destination_name = '',
        p_playback_url = null,
        p_ingest_endpoint = null,
        p_external_stream_id = null,
        p_is_primary = false,
        p_status = null,
        p_credential_backend = 'edge_secret',
        p_secret_reference = null,
        p_masked_key_hint = null,
        p_public_metadata = {}
      } = args;

      const destinations = localDb.stream_destinations || [];
      const existing = p_destination_id ? destinations.find((d: any) => d.id === p_destination_id) : null;
      if (p_destination_id && !existing) {
        return { data: null, error: { code: 'P0002', message: 'Broadcast destination not found' } };
      }
      if (existing && p_stream_id && p_stream_id !== existing.stream_id) {
        return { data: null, error: { code: '22023', message: 'Cannot move a broadcast destination to a different broadcast.' } };
      }

      const targetStreamId = existing ? existing.stream_id : p_stream_id;
      if (!targetStreamId) {
        return { data: null, error: { code: '22023', message: 'Broadcast stream ID is required.' } };
      }
      const stream = (localDb.streams || []).find((s: any) => s.id === targetStreamId);
      if (!stream) {
        return { data: null, error: { code: '23503', message: 'Broadcast not found' } };
      }

      const destAssignments = getActorAssignmentsForPermission('manage_stream_destinations');
      if (!actorCanManageScopeWith(destAssignments, stream.branch_id ? 'branch' : 'church', stream.branch_id, null)) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to manage broadcast destinations in this scope.' } };
      }

      const provider = String(p_provider || '').trim().toLowerCase();
      if (!['cms_livekit', 'youtube', 'obs_rtmp', 'obs_whip', 'custom_rtmp'].includes(provider)) {
        return { data: null, error: { code: '22023', message: `Unsupported destination provider: ${provider}` } };
      }
      const destName = String(p_destination_name || '').trim();
      if (!destName) {
        return { data: null, error: { code: '22023', message: 'Destination name is required.' } };
      }
      const playbackUrl = p_playback_url ? String(p_playback_url).trim() || null : null;
      if (playbackUrl && !/^https?:\/\//i.test(playbackUrl)) {
        return { data: null, error: { code: '22023', message: 'Playback URL must begin with https:// or http://' } };
      }
      const ingestEndpoint = p_ingest_endpoint ? String(p_ingest_endpoint).trim() || null : null;
      if (ingestEndpoint) {
        if ((provider === 'obs_rtmp' || provider === 'custom_rtmp') && !/^rtmps?:\/\//i.test(ingestEndpoint)) {
          return { data: null, error: { code: '22023', message: 'RTMP ingest endpoints must begin with rtmp:// or rtmps://' } };
        }
        if (provider === 'obs_whip' && !/^https?:\/\//i.test(ingestEndpoint)) {
          return { data: null, error: { code: '22023', message: 'OBS WHIP endpoints must begin with https:// or http://' } };
        }
        if (!/^(https?|rtmps?):\/\//i.test(ingestEndpoint)) {
          return { data: null, error: { code: '22023', message: 'Ingest endpoint must use https://, http://, rtmps://, or rtmp://' } };
        }
      }

      const duplicate = destinations.some(
        (d: any) =>
          d.stream_id === targetStreamId &&
          d.provider === provider &&
          String(d.destination_name || '').trim().toLowerCase() === destName.toLowerCase() &&
          d.id !== existing?.id
      );
      if (duplicate) {
        return { data: null, error: { code: '23505', message: 'A destination with this provider and name already exists for this broadcast.' } };
      }

      const hintCheck = sanitizeMockMaskedHint(p_masked_key_hint);
      if (!hintCheck.ok) {
        return { data: null, error: { code: '22023', message: hintCheck.message } };
      }

      const secretRaw = p_secret_reference ? String(p_secret_reference).trim() : '';
      const backend = String(p_credential_backend || 'edge_secret').trim().toLowerCase();
      let nextStatus = p_status ? String(p_status).trim().toLowerCase() : null;
      if (!nextStatus) {
        nextStatus = existing
          ? existing.status
          : (playbackUrl || ingestEndpoint || secretRaw ? 'ready' : 'idle');
      } else if (!['idle', 'ready', 'live', 'error', 'stopped'].includes(nextStatus)) {
        return { data: null, error: { code: '22023', message: `Unsupported destination status: ${nextStatus}` } };
      }

      const nowIso = new Date().toISOString();
      let credId = existing ? existing.credential_id ?? null : null;
      let maskedHint = hintCheck.value ?? (existing ? existing.masked_key_hint ?? null : null);

      if (secretRaw) {
        const refCheck = sanitizeMockSecretRef(backend, secretRaw);
        if (!refCheck.ok) {
          return { data: null, error: { code: '22023', message: refCheck.message } };
        }
        if (!maskedHint) maskedHint = '••••ref';
        const creds = localDb.stream_credentials || [];
        const prevActive = creds.find((c: any) => c.stream_id === targetStreamId && c.provider === provider && c.status === 'active');
        if (prevActive) {
          localDb.stream_credentials = creds.map((c: any) =>
            c.id === prevActive.id ? { ...c, status: 'revoked', revoked_at: nowIso } : c
          );
          appendStreamAuditLog('stream.credential.revoked', 'stream_credential', prevActive.id, stream.branch_id ?? null, {
            stream_id: targetStreamId,
            provider,
            credential_backend: prevActive.credential_backend,
            masked_hint: prevActive.masked_hint,
            status: 'revoked',
            rotated_from_credential_id: prevActive.rotated_from_credential_id ?? null
          });
        }
        const newCred = {
          id: createMockUuid(),
          stream_id: targetStreamId,
          provider,
          secret_reference: refCheck.value,
          credential_backend: backend,
          masked_hint: maskedHint,
          public_metadata: p_public_metadata || {},
          rotated_from_credential_id: prevActive?.id ?? null,
          status: 'active',
          created_by_profile_id: actor.id,
          created_at: nowIso,
          revoked_at: null
        };
        localDb.stream_credentials = [...(localDb.stream_credentials || []), newCred];
        credId = newCred.id;
        appendStreamAuditLog(
          prevActive ? 'stream.credential.rotated' : 'stream.credential.created',
          'stream_credential',
          newCred.id,
          stream.branch_id ?? null,
          {
            stream_id: targetStreamId,
            provider,
            credential_backend: backend,
            masked_hint: maskedHint,
            status: 'active',
            rotated_from_credential_id: prevActive?.id ?? null
          }
        );
      }

      const isPrimary = Boolean(p_is_primary);
      let nextList = [...destinations];
      if (isPrimary) {
        nextList = nextList.map((d: any) =>
          d.stream_id === targetStreamId && d.is_primary && d.id !== existing?.id
            ? { ...d, is_primary: false, updated_at: nowIso }
            : d
        );
      }

      let savedRow: any;
      if (existing) {
        savedRow = {
          ...existing,
          provider,
          destination_name: destName,
          playback_url: playbackUrl,
          ingest_endpoint: ingestEndpoint,
          external_stream_id: p_external_stream_id ? String(p_external_stream_id).trim() || null : null,
          credential_id: credId,
          masked_key_hint: maskedHint,
          status: nextStatus,
          is_primary: isPrimary,
          started_at: nextStatus === 'live' && !existing.started_at ? nowIso : existing.started_at ?? null,
          ended_at: ['stopped', 'error'].includes(nextStatus) && existing.started_at && !existing.ended_at
            ? nowIso
            : ['live', 'ready', 'idle'].includes(nextStatus)
              ? null
              : existing.ended_at ?? null,
          last_error: ['live', 'ready', 'idle'].includes(nextStatus) ? null : existing.last_error ?? null,
          updated_at: nowIso
        };
        localDb.stream_destinations = nextList.map((d: any) => (d.id === existing.id ? savedRow : d));
        appendStreamAuditLog(
          existing.status !== nextStatus ? 'stream.destination.status_changed' : 'stream.destination.updated',
          'stream_destination',
          savedRow.id,
          stream.branch_id ?? null,
          {
            stream_id: targetStreamId,
            provider,
            destination_name: destName,
            old_status: existing.status,
            new_status: nextStatus,
            masked_key_hint: maskedHint
          }
        );
      } else {
        savedRow = {
          id: createMockUuid(),
          stream_id: targetStreamId,
          provider,
          destination_name: destName,
          playback_url: playbackUrl,
          ingest_endpoint: ingestEndpoint,
          external_stream_id: p_external_stream_id ? String(p_external_stream_id).trim() || null : null,
          credential_id: credId,
          masked_key_hint: maskedHint,
          status: nextStatus,
          is_primary: isPrimary,
          last_error: null,
          started_at: nextStatus === 'live' ? nowIso : null,
          ended_at: null,
          created_by_profile_id: actor.id,
          created_at: nowIso,
          updated_at: nowIso
        };
        localDb.stream_destinations = [...nextList, savedRow];
        appendStreamAuditLog('stream.destination.created', 'stream_destination', savedRow.id, stream.branch_id ?? null, {
          stream_id: targetStreamId,
          provider,
          destination_name: destName,
          status: nextStatus,
          masked_key_hint: maskedHint
        });
      }

      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_streams_updated', { detail: { action: 'destination_saved', streamId: targetStreamId } }));
      return { data: projectSafeDestination(savedRow), error: null };
    }

    if (functionName === 'set_stream_destination_status') {
      if (!actor) {
        return { data: null, error: { code: '42501', message: 'Active member profile is required' } };
      }
      const { p_destination_id, p_status, p_last_error = null } = args;
      const status = String(p_status || '').trim().toLowerCase();
      if (!['idle', 'ready', 'live', 'error', 'stopped'].includes(status)) {
        return { data: null, error: { code: '22023', message: `Unsupported destination status: ${status}` } };
      }
      const destinations = localDb.stream_destinations || [];
      const existing = destinations.find((d: any) => d.id === p_destination_id);
      if (!existing) {
        return { data: null, error: { code: 'P0002', message: 'Broadcast destination not found' } };
      }
      const stream = (localDb.streams || []).find((s: any) => s.id === existing.stream_id);
      if (!stream) {
        return { data: null, error: { code: '23503', message: 'Broadcast not found' } };
      }
      const destAssignments = getActorAssignmentsForPermission('manage_stream_destinations');
      if (!actorCanManageScopeWith(destAssignments, stream.branch_id ? 'branch' : 'church', stream.branch_id, null)) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to update broadcast destination status.' } };
      }
      const cleanErr = p_last_error ? String(p_last_error).trim().slice(0, 500) || null : null;
      const nowIso = new Date().toISOString();
      const updated = {
        ...existing,
        status,
        last_error:
          status === 'error'
            ? cleanErr || 'Destination health check reported an error.'
            : ['idle', 'ready', 'live'].includes(status)
              ? null
              : cleanErr || existing.last_error || null,
        started_at: status === 'live' ? (existing.started_at || nowIso) : existing.started_at ?? null,
        ended_at:
          ['stopped', 'error'].includes(status) && existing.started_at
            ? nowIso
            : ['idle', 'ready', 'live'].includes(status)
              ? null
              : existing.ended_at ?? null,
        updated_at: nowIso
      };
      localDb.stream_destinations = destinations.map((d: any) => (d.id === p_destination_id ? updated : d));
      appendStreamAuditLog('stream.destination.status_changed', 'stream_destination', updated.id, stream.branch_id ?? null, {
        stream_id: updated.stream_id,
        provider: updated.provider,
        destination_name: updated.destination_name,
        old_status: existing.status,
        new_status: status,
        masked_key_hint: updated.masked_key_hint ?? null
      });
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_streams_updated', { detail: { action: 'destination_status', streamId: updated.stream_id } }));
      return { data: projectSafeDestination(updated), error: null };
    }

    if (functionName === 'rotate_stream_destination_credential') {
      if (!actor) {
        return { data: null, error: { code: '42501', message: 'Active member profile is required' } };
      }
      const {
        p_destination_id,
        p_credential_backend = 'edge_secret',
        p_secret_reference = '',
        p_masked_key_hint = null,
        p_public_metadata = {}
      } = args;
      const backend = String(p_credential_backend || 'edge_secret').trim().toLowerCase();
      const refCheck = sanitizeMockSecretRef(backend, p_secret_reference);
      if (!refCheck.ok) {
        return { data: null, error: { code: '22023', message: refCheck.message } };
      }
      const hintCheck = sanitizeMockMaskedHint(p_masked_key_hint);
      if (!hintCheck.ok) {
        return { data: null, error: { code: '22023', message: hintCheck.message } };
      }

      const destinations = localDb.stream_destinations || [];
      const existing = destinations.find((d: any) => d.id === p_destination_id);
      if (!existing) {
        return { data: null, error: { code: 'P0002', message: 'Broadcast destination not found' } };
      }
      const stream = (localDb.streams || []).find((s: any) => s.id === existing.stream_id);
      if (!stream) {
        return { data: null, error: { code: '23503', message: 'Broadcast not found' } };
      }
      const destAssignments = getActorAssignmentsForPermission('manage_stream_destinations');
      if (!actorCanManageScopeWith(destAssignments, stream.branch_id ? 'branch' : 'church', stream.branch_id, null)) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to rotate broadcast credentials.' } };
      }

      const nowIso = new Date().toISOString();
      const maskedHint = hintCheck.value || '••••rot';
      const creds = localDb.stream_credentials || [];
      const prevActive =
        creds.find((c: any) => c.stream_id === existing.stream_id && c.provider === existing.provider && c.status === 'active') ||
        (existing.credential_id ? creds.find((c: any) => c.id === existing.credential_id) : null);

      if (prevActive && prevActive.status === 'active') {
        localDb.stream_credentials = creds.map((c: any) =>
          c.id === prevActive.id ? { ...c, status: 'revoked', revoked_at: nowIso } : c
        );
        appendStreamAuditLog('stream.credential.revoked', 'stream_credential', prevActive.id, stream.branch_id ?? null, {
          stream_id: existing.stream_id,
          provider: existing.provider,
          credential_backend: prevActive.credential_backend,
          masked_hint: prevActive.masked_hint,
          status: 'revoked',
          rotated_from_credential_id: prevActive.rotated_from_credential_id ?? null
        });
      }

      const newCred = {
        id: createMockUuid(),
        stream_id: existing.stream_id,
        provider: existing.provider,
        secret_reference: refCheck.value,
        credential_backend: backend,
        masked_hint: maskedHint,
        public_metadata: p_public_metadata || {},
        rotated_from_credential_id: prevActive?.id ?? null,
        status: 'active',
        created_by_profile_id: actor.id,
        created_at: nowIso,
        revoked_at: null
      };
      localDb.stream_credentials = [...(localDb.stream_credentials || []), newCred];
      const updatedDest = {
        ...existing,
        credential_id: newCred.id,
        masked_key_hint: maskedHint,
        updated_at: nowIso
      };
      localDb.stream_destinations = destinations.map((d: any) => (d.id === p_destination_id ? updatedDest : d));
      appendStreamAuditLog('stream.credential.rotated', 'stream_credential', newCred.id, stream.branch_id ?? null, {
        stream_id: existing.stream_id,
        provider: existing.provider,
        credential_backend: backend,
        masked_hint: maskedHint,
        status: 'active',
        rotated_from_credential_id: prevActive?.id ?? null
      });
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_streams_updated', { detail: { action: 'destination_credential_rotated', streamId: existing.stream_id } }));
      return { data: projectSafeDestination(updatedDest), error: null };
    }

    if (functionName === 'delete_stream_destination') {
      if (!actor) {
        return { data: null, error: { code: '42501', message: 'Active member profile is required' } };
      }
      const { p_destination_id } = args;
      const destinations = localDb.stream_destinations || [];
      const existing = destinations.find((d: any) => d.id === p_destination_id);
      if (!existing) {
        return { data: null, error: { code: 'P0002', message: 'Broadcast destination not found' } };
      }
      const stream = (localDb.streams || []).find((s: any) => s.id === existing.stream_id);
      if (!stream) {
        return { data: null, error: { code: '23503', message: 'Broadcast not found' } };
      }
      const destAssignments = getActorAssignmentsForPermission('manage_stream_destinations');
      if (!actorCanManageScopeWith(destAssignments, stream.branch_id ? 'branch' : 'church', stream.branch_id, null)) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to delete broadcast destinations.' } };
      }

      const nowIso = new Date().toISOString();
      const remaining = destinations.filter((d: any) => d.id !== p_destination_id);
      localDb.stream_destinations = remaining;
      if (existing.credential_id && !remaining.some((d: any) => d.credential_id === existing.credential_id)) {
        localDb.stream_credentials = (localDb.stream_credentials || []).map((c: any) =>
          c.id === existing.credential_id && c.status === 'active'
            ? { ...c, status: 'revoked', revoked_at: nowIso }
            : c
        );
      }
      appendStreamAuditLog('stream.destination.deleted', 'stream_destination', p_destination_id, stream.branch_id ?? null, {
        stream_id: existing.stream_id,
        provider: existing.provider,
        destination_name: existing.destination_name
      });
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_streams_updated', { detail: { action: 'destination_deleted', streamId: existing.stream_id } }));
      return { data: true, error: null };
    }

    const actorCanParticipateInStream = (stream: any) => {
      if (!actor || !stream) return false;
      const scopeType = stream.branch_id ? 'branch' : 'church';
      if (
        actorCanManageScopeWith(getActorAssignmentsForPermission('manage_streams'), scopeType, stream.branch_id ?? null, null) ||
        actorCanManageScopeWith(getActorAssignmentsForPermission('approve_stream_stage'), scopeType, stream.branch_id ?? null, null) ||
        actorCanManageScopeWith(getActorAssignmentsForPermission('view_private_prayer_requests'), scopeType, stream.branch_id ?? null, null)
      ) {
        return true;
      }
      if (stream.visibility === 'private') return false;
      return (
        !stream.branch_id ||
        actor.branch_id === stream.branch_id ||
        actorCanManageScopeWith(getActorAssignmentsForPermission('view_streams'), scopeType, stream.branch_id ?? null, null)
      );
    };

    const notifyStreamPrayerChannel = (streamId: string, eventType: 'INSERT' | 'UPDATE' | 'DELETE', newRow?: any, oldRow?: any) => {
      const listeners = channelMap.get(`stream_prayers:${streamId}`) || [];
      listeners.forEach(l => {
        if (l.event === 'postgres_changes') {
          l.callback({ eventType, new: eventType === 'DELETE' ? undefined : newRow, old: oldRow });
        }
      });
    };

    const notifyStreamStageChannel = (streamId: string, eventType: 'INSERT' | 'UPDATE' | 'DELETE', newRow?: any, oldRow?: any) => {
      const listeners = channelMap.get(`stream_stage:${streamId}`) || [];
      listeners.forEach(l => {
        if (l.event === 'postgres_changes') {
          l.callback({ eventType, new: eventType === 'DELETE' ? undefined : newRow, old: oldRow });
        }
      });
    };

    const enrichPrayerRow = (row: any) => {
      const reqProf = (localDb.profiles || []).find((p: any) => p.id === row.profile_id);
      const asgProf = row.assigned_to_profile_id
        ? (localDb.profiles || []).find((p: any) => p.id === row.assigned_to_profile_id)
        : null;
      return {
        ...row,
        requester_first_name: reqProf?.first_name || 'Member',
        requester_last_name: reqProf?.last_name || '',
        requester_avatar_url: reqProf?.avatar_url ?? null,
        assignee_first_name: asgProf?.first_name ?? null,
        assignee_last_name: asgProf?.last_name ?? null
      };
    };

    const enrichJoinRow = (row: any) => {
      const memberProf = (localDb.profiles || []).find((p: any) => p.id === row.profile_id);
      const reviewerProf = row.reviewed_by_profile_id
        ? (localDb.profiles || []).find((p: any) => p.id === row.reviewed_by_profile_id)
        : null;
      const effectiveStatus =
        row.status === 'approved' && row.expires_at && new Date(row.expires_at).getTime() <= Date.now()
          ? 'expired'
          : row.status;
      const isTerminal = ['rejected', 'removed', 'expired', 'cancelled'].includes(effectiveStatus);
      return {
        ...row,
        status: effectiveStatus,
        connection_state: isTerminal ? 'offline' : (row.connection_state || 'offline'),
        disconnected_at: row.disconnected_at ?? null,
        reconnect_grace_until: isTerminal ? null : (row.reconnect_grace_until ?? null),
        last_connected_at: row.last_connected_at ?? null,
        member_first_name: memberProf?.first_name || 'Member',
        member_last_name: memberProf?.last_name || '',
        member_avatar_url: memberProf?.avatar_url ?? null,
        reviewer_first_name: reviewerProf?.first_name ?? null,
        reviewer_last_name: reviewerProf?.last_name ?? null
      };
    };

    if (functionName === 'set_stream_stage_enabled') {
      if (!actor) {
        return { data: null, error: { code: '42501', message: 'Active member profile is required' } };
      }
      const { p_stream_id, p_stage_enabled } = args;
      const streams = localDb.streams || [];
      const existing = streams.find((s: any) => s.id === p_stream_id);
      if (!existing) {
        return { data: null, error: { code: 'P0002', message: 'Broadcast not found' } };
      }
      const scopeType = existing.branch_id ? 'branch' : 'church';
      const canConfig =
        actorCanManageScopeWith(getActorAssignmentsForPermission('approve_stream_stage'), scopeType, existing.branch_id ?? null, null) ||
        actorCanManageScopeWith(getActorAssignmentsForPermission('manage_streams'), scopeType, existing.branch_id ?? null, null);
      if (!canConfig) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to configure live stage access in this scope' } };
      }
      const nextEnabled = Boolean(p_stage_enabled);
      if (nextEnabled && ['ended', 'archived', 'cancelled'].includes(existing.status)) {
        return { data: null, error: { code: '22023', message: 'Cannot enable interactive stage on a broadcast that has ended or been cancelled.' } };
      }
      const nowIso = new Date().toISOString();
      const updated = { ...existing, stage_enabled: nextEnabled, updated_at: nowIso };
      localDb.streams = streams.map((s: any) => (s.id === p_stream_id ? updated : s));
      if (!nextEnabled) {
        localDb.stream_join_requests = (localDb.stream_join_requests || []).map((req: any) =>
          req.stream_id === p_stream_id && ['pending', 'approved', 'on_stage'].includes(req.status)
            ? {
                ...req,
                status: 'expired',
                connection_state: 'offline',
                reconnect_grace_until: null,
                stage_left_at: req.status === 'on_stage' ? (req.stage_left_at || nowIso) : req.stage_left_at,
                updated_at: nowIso
              }
            : req
        );
      }
      appendStreamAuditLog('stream.updated', 'stream', updated.id, updated.branch_id ?? null, {
        title: updated.title,
        old_status: existing.status,
        new_status: updated.status,
        visibility: updated.visibility || updated.privacy,
        broadcast_mode: updated.broadcast_mode || 'external_embed',
        event_id: updated.event_id ?? null,
        stage_enabled: nextEnabled
      });
      saveLocalDatabase(localDb);
      notifyStreamsFeedListeners('UPDATE', updated, existing);
      notifyStreamStageChannel(p_stream_id, 'UPDATE', updated);
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_streams_updated', { detail: { action: 'stage_toggled', streamId: p_stream_id } }));
      return { data: updated, error: null };
    }

    if (functionName === 'set_stream_engagement_settings') {
      if (!actor) {
        return { data: null, error: { code: '42501', message: 'Active member profile is required' } };
      }
      const { p_stream_id, p_chat_enabled = null, p_prayer_requests_enabled = null } = args;
      const streams = localDb.streams || [];
      const existing = streams.find((s: any) => s.id === p_stream_id);
      if (!existing) {
        return { data: null, error: { code: 'P0002', message: 'Broadcast not found' } };
      }
      const scopeType = existing.branch_id ? 'branch' : 'church';
      if (!actorCanManageScopeWith(getActorAssignmentsForPermission('manage_streams'), scopeType, existing.branch_id ?? null, null)) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to update broadcast engagement settings' } };
      }
      const nowIso = new Date().toISOString();
      const updated = {
        ...existing,
        chat_enabled: typeof p_chat_enabled === 'boolean' ? p_chat_enabled : existing.chat_enabled !== false,
        prayer_requests_enabled:
          typeof p_prayer_requests_enabled === 'boolean'
            ? p_prayer_requests_enabled
            : existing.prayer_requests_enabled !== false,
        updated_at: nowIso
      };
      localDb.streams = streams.map((s: any) => (s.id === p_stream_id ? updated : s));
      saveLocalDatabase(localDb);
      notifyStreamsFeedListeners('UPDATE', updated, existing);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('church_streams_updated', { detail: { action: 'engagement_toggled', streamId: p_stream_id } }));
      }
      return { data: updated, error: null };
    }

    if (functionName === 'list_stream_prayer_requests') {
      if (!actor) {
        return { data: null, error: { code: '42501', message: 'Active member profile is required' } };
      }
      const { p_stream_id } = args;
      const stream = (localDb.streams || []).find((s: any) => s.id === p_stream_id);
      if (!stream) {
        return { data: null, error: { code: 'P0002', message: 'Broadcast not found' } };
      }
      if (!actorCanParticipateInStream(stream)) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to view prayer requests for this broadcast' } };
      }
      const scopeType = stream.branch_id ? 'branch' : 'church';
      const canViewPrivate = actorCanManageScopeWith(
        getActorAssignmentsForPermission('view_private_prayer_requests'),
        scopeType,
        stream.branch_id ?? null,
        null
      );
      const canManageStreams = actorCanManageScopeWith(
        getActorAssignmentsForPermission('manage_streams'),
        scopeType,
        stream.branch_id ?? null,
        null
      );
      const list = (localDb.stream_prayer_requests || [])
        .filter((r: any) => {
          if (r.stream_id !== p_stream_id) return false;
          if (r.profile_id === actor.id) return true;
          if (r.privacy_level === 'private') {
            return r.assigned_to_profile_id === actor.id || canViewPrivate;
          }
          if (r.assigned_to_profile_id === actor.id || canViewPrivate || canManageStreams) {
            return true;
          }
          return (
            r.status !== 'archived' &&
            stream.visibility !== 'private' &&
            ['live', 'ended', 'archived'].includes(stream.status)
          );
        })
        .sort((a: any, b: any) => String(b.created_at).localeCompare(String(a.created_at)))
        .map(enrichPrayerRow);
      return { data: list, error: null };
    }

    if (functionName === 'submit_stream_prayer_request') {
      if (!actor) {
        return { data: null, error: { code: '42501', message: 'Active member profile is required' } };
      }
      const { p_stream_id, p_request_text, p_privacy_level = 'private' } = args;
      const cleanText = String(p_request_text || '').trim();
      if (!cleanText) {
        return { data: null, error: { code: '22023', message: 'Please enter your prayer request before submitting.' } };
      }
      if (cleanText.length > 1500) {
        return { data: null, error: { code: '22001', message: 'Prayer request cannot exceed 1500 characters.' } };
      }
      const privacy = String(p_privacy_level || 'private').trim().toLowerCase();
      if (!['private', 'shared'].includes(privacy)) {
        return { data: null, error: { code: '22023', message: 'Prayer privacy level must be private or shared.' } };
      }
      const stream = (localDb.streams || []).find((s: any) => s.id === p_stream_id);
      if (!stream) {
        return { data: null, error: { code: 'P0002', message: 'Broadcast not found' } };
      }
      if (stream.status === 'cancelled') {
        return { data: null, error: { code: '42501', message: 'Prayer requests cannot be submitted to a cancelled broadcast.' } };
      }
      if (stream.prayer_requests_enabled === false) {
        return { data: null, error: { code: '42501', message: 'Prayer requests are disabled for this broadcast.' } };
      }
      if (!actorCanParticipateInStream(stream)) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to submit prayer requests on this broadcast.' } };
      }
      const nowIso = new Date().toISOString();
      const created = {
        id: createMockUuid(),
        stream_id: p_stream_id,
        profile_id: actor.id,
        request_text: cleanText,
        privacy_level: privacy,
        status: 'pending',
        assigned_to_profile_id: null,
        reviewed_by_profile_id: null,
        reviewed_at: null,
        created_at: nowIso,
        updated_at: nowIso
      };
      localDb.stream_prayer_requests = [created, ...(localDb.stream_prayer_requests || [])];
      appendStreamAuditLog('stream.prayer.submitted', 'stream_prayer_request', created.id, stream.branch_id ?? null, {
        stream_id: p_stream_id,
        target_profile_id: actor.id,
        privacy_level: privacy,
        old_status: null,
        new_status: 'pending',
        assigned_to_profile_id: null
      });
      saveLocalDatabase(localDb);
      const enriched = enrichPrayerRow(created);
      notifyStreamPrayerChannel(p_stream_id, 'INSERT', enriched);
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_stream_prayers_updated', { detail: { action: 'submitted', streamId: p_stream_id, prayerId: created.id } }));
      return { data: enriched, error: null };
    }

    if (functionName === 'update_stream_prayer_request') {
      if (!actor) {
        return { data: null, error: { code: '42501', message: 'Active member profile is required' } };
      }
      const { p_prayer_id, p_status = null, p_assigned_to_profile_id = null, p_clear_assignee = false } = args;
      const prayers = localDb.stream_prayer_requests || [];
      const existing = prayers.find((p: any) => p.id === p_prayer_id);
      if (!existing) {
        return { data: null, error: { code: 'P0002', message: 'Prayer request not found' } };
      }
      const stream = (localDb.streams || []).find((s: any) => s.id === existing.stream_id);
      if (!stream) {
        return { data: null, error: { code: '23503', message: 'Broadcast not found' } };
      }
      const scopeType = stream.branch_id ? 'branch' : 'church';
      const canViewPrivate = actorCanManageScopeWith(
        getActorAssignmentsForPermission('view_private_prayer_requests'),
        scopeType,
        stream.branch_id ?? null,
        null
      );
      const canManageStreams = actorCanManageScopeWith(
        getActorAssignmentsForPermission('manage_streams'),
        scopeType,
        stream.branch_id ?? null,
        null
      );
      if (existing.privacy_level === 'private') {
        if (!canViewPrivate && existing.assigned_to_profile_id !== actor.id) {
          return { data: null, error: { code: '42501', message: 'Insufficient permission to steward private prayer requests.' } };
        }
      } else if (!canViewPrivate && !canManageStreams && existing.assigned_to_profile_id !== actor.id) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to update prayer request status.' } };
      }

      const nextStatus = p_status ? String(p_status).trim().toLowerCase() : existing.status;
      if (!['pending', 'praying', 'answered', 'archived'].includes(nextStatus)) {
        return { data: null, error: { code: '22023', message: `Unsupported prayer request status: ${nextStatus}` } };
      }
      let nextAssignee = existing.assigned_to_profile_id ?? null;
      if (p_clear_assignee) {
        if (existing.privacy_level === 'private' && !canViewPrivate) {
          return { data: null, error: { code: '42501', message: 'Only pastoral prayer stewards can reassign private prayer requests.' } };
        }
        nextAssignee = null;
      } else if (p_assigned_to_profile_id) {
        if (existing.privacy_level === 'private' && !canViewPrivate) {
          return { data: null, error: { code: '42501', message: 'Only pastoral prayer stewards can assign private prayer requests.' } };
        }
        const target = (localDb.profiles || []).find((p: any) => p.id === p_assigned_to_profile_id);
        if (!target || (target.portal_access_status && target.portal_access_status !== 'active') || target.membership_status === 'archived') {
          return { data: null, error: { code: '22023', message: 'Assigned steward must have an active portal profile.' } };
        }
        nextAssignee = p_assigned_to_profile_id;
      }

      const nowIso = new Date().toISOString();
      const updated = {
        ...existing,
        status: nextStatus,
        assigned_to_profile_id: nextAssignee,
        reviewed_by_profile_id: actor.id,
        reviewed_at: nowIso,
        updated_at: nowIso
      };
      localDb.stream_prayer_requests = prayers.map((p: any) => (p.id === p_prayer_id ? updated : p));
      if (existing.status !== updated.status || existing.assigned_to_profile_id !== updated.assigned_to_profile_id) {
        const action = existing.status !== updated.status ? 'stream.prayer.status_changed' : 'stream.prayer.assigned';
        appendStreamAuditLog(action, 'stream_prayer_request', updated.id, stream.branch_id ?? null, {
          stream_id: updated.stream_id,
          target_profile_id: updated.profile_id,
          privacy_level: updated.privacy_level,
          old_status: existing.status,
          new_status: updated.status,
          assigned_to_profile_id: updated.assigned_to_profile_id
        });
      }
      saveLocalDatabase(localDb);
      const enriched = enrichPrayerRow(updated);
      notifyStreamPrayerChannel(updated.stream_id, 'UPDATE', enriched, existing);
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_stream_prayers_updated', { detail: { action: 'updated', streamId: updated.stream_id, prayerId: updated.id } }));
      return { data: enriched, error: null };
    }

    if (functionName === 'delete_stream_prayer_request') {
      if (!actor) {
        return { data: null, error: { code: '42501', message: 'Active member profile is required' } };
      }
      const { p_prayer_id } = args;
      const prayers = localDb.stream_prayer_requests || [];
      const existing = prayers.find((p: any) => p.id === p_prayer_id);
      if (!existing) {
        return { data: null, error: { code: 'P0002', message: 'Prayer request not found' } };
      }
      const stream = (localDb.streams || []).find((s: any) => s.id === existing.stream_id);
      if (!stream) {
        return { data: null, error: { code: '23503', message: 'Broadcast not found' } };
      }
      const scopeType = stream.branch_id ? 'branch' : 'church';
      const canViewPrivate = actorCanManageScopeWith(
        getActorAssignmentsForPermission('view_private_prayer_requests'),
        scopeType,
        stream.branch_id ?? null,
        null
      );
      const canManageStreams = actorCanManageScopeWith(
        getActorAssignmentsForPermission('manage_streams'),
        scopeType,
        stream.branch_id ?? null,
        null
      );
      if (existing.profile_id !== actor.id) {
        if (existing.privacy_level === 'private' && !canViewPrivate) {
          return { data: null, error: { code: '42501', message: 'Insufficient permission to delete private prayer requests.' } };
        }
        if (existing.privacy_level === 'shared' && !canViewPrivate && !canManageStreams) {
          return { data: null, error: { code: '42501', message: 'Insufficient permission to delete this prayer request.' } };
        }
      }
      localDb.stream_prayer_requests = prayers.filter((p: any) => p.id !== p_prayer_id);
      appendStreamAuditLog('stream.prayer.deleted', 'stream_prayer_request', existing.id, stream.branch_id ?? null, {
        stream_id: existing.stream_id,
        target_profile_id: existing.profile_id,
        privacy_level: existing.privacy_level,
        old_status: existing.status,
        new_status: null,
        assigned_to_profile_id: existing.assigned_to_profile_id ?? null
      });
      saveLocalDatabase(localDb);
      notifyStreamPrayerChannel(existing.stream_id, 'DELETE', undefined, existing);
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_stream_prayers_updated', { detail: { action: 'deleted', streamId: existing.stream_id, prayerId: p_prayer_id } }));
      return { data: true, error: null };
    }

    if (functionName === 'list_stream_join_requests') {
      if (!actor) {
        return { data: null, error: { code: '42501', message: 'Active member profile is required' } };
      }
      const { p_stream_id } = args;
      const stream = (localDb.streams || []).find((s: any) => s.id === p_stream_id);
      if (!stream) {
        return { data: null, error: { code: 'P0002', message: 'Broadcast not found' } };
      }
      const scopeType = stream.branch_id ? 'branch' : 'church';
      const isModerator =
        actorCanManageScopeWith(getActorAssignmentsForPermission('approve_stream_stage'), scopeType, stream.branch_id ?? null, null) ||
        actorCanManageScopeWith(getActorAssignmentsForPermission('manage_streams'), scopeType, stream.branch_id ?? null, null);
      const canParticipate = actorCanParticipateInStream(stream);
      if (!isModerator && !canParticipate) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to view stage requests for this broadcast' } };
      }
      const list = (localDb.stream_join_requests || [])
        .filter((j: any) => {
          if (j.stream_id !== p_stream_id) return false;
          if (j.profile_id === actor.id || isModerator) return true;
          return j.status === 'on_stage' && stream.status === 'live' && stream.visibility !== 'private' && canParticipate;
        })
        .sort((a: any, b: any) => String(b.created_at).localeCompare(String(a.created_at)))
        .map(enrichJoinRow);
      return { data: list, error: null };
    }

    if (functionName === 'submit_stream_join_request') {
      if (!actor) {
        return { data: null, error: { code: '42501', message: 'Active member profile is required' } };
      }
      const { p_stream_id, p_request_type = 'audio', p_note = null } = args;
      const reqType = String(p_request_type || 'audio').trim().toLowerCase();
      if (!['audio', 'audio_video'].includes(reqType)) {
        return { data: null, error: { code: '22023', message: 'Stage request type must be audio or audio_video.' } };
      }
      const cleanNote = p_note ? String(p_note).trim() || null : null;
      if (cleanNote && cleanNote.length > 500) {
        return { data: null, error: { code: '22001', message: 'Raise-Hand note cannot exceed 500 characters.' } };
      }
      const stream = (localDb.streams || []).find((s: any) => s.id === p_stream_id);
      if (!stream) {
        return { data: null, error: { code: 'P0002', message: 'Broadcast not found' } };
      }
      if (!actorCanParticipateInStream(stream)) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to request live stage access for this broadcast.' } };
      }
      if (stream.status !== 'live' || !stream.stage_enabled) {
        return { data: null, error: { code: '42501', message: 'Interactive stage requests are only accepted while the broadcast is live with stage enabled.' } };
      }
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      localDb.stream_join_requests = (localDb.stream_join_requests || []).map((j: any) =>
        j.stream_id === p_stream_id &&
        j.profile_id === actor.id &&
        j.status === 'approved' &&
        j.expires_at &&
        new Date(j.expires_at).getTime() <= nowMs
          ? { ...j, status: 'expired', updated_at: nowIso }
          : j
      );
      const duplicate = (localDb.stream_join_requests || []).some(
        (j: any) =>
          j.stream_id === p_stream_id &&
          j.profile_id === actor.id &&
          ['pending', 'approved', 'on_stage'].includes(j.status)
      );
      if (duplicate) {
        return { data: null, error: { code: '23505', message: 'You already have an active stage request for this broadcast.' } };
      }
      const created = {
        id: createMockUuid(),
        stream_id: p_stream_id,
        profile_id: actor.id,
        request_type: reqType,
        note: cleanNote,
        status: 'pending',
        reviewed_by_profile_id: null,
        reviewed_at: null,
        expires_at: null,
        stage_joined_at: null,
        stage_left_at: null,
        connection_state: 'offline',
        disconnected_at: null,
        reconnect_grace_until: null,
        last_connected_at: null,
        created_at: nowIso,
        updated_at: nowIso
      };
      localDb.stream_join_requests = [created, ...(localDb.stream_join_requests || [])];
      appendStreamAuditLog('stream.stage.requested', 'stream_join_request', created.id, stream.branch_id ?? null, {
        stream_id: p_stream_id,
        target_profile_id: actor.id,
        request_type: reqType,
        old_status: null,
        new_status: 'pending',
        expires_at: null
      });
      saveLocalDatabase(localDb);
      const enriched = enrichJoinRow(created);
      notifyStreamStageChannel(p_stream_id, 'INSERT', enriched);
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_stream_stage_updated', { detail: { action: 'submitted', streamId: p_stream_id, requestId: created.id } }));
      return { data: enriched, error: null };
    }

    if (functionName === 'cancel_stream_join_request') {
      if (!actor) {
        return { data: null, error: { code: '42501', message: 'Active member profile is required' } };
      }
      const { p_request_id } = args;
      const requests = localDb.stream_join_requests || [];
      const existing = requests.find((j: any) => j.id === p_request_id);
      if (!existing) {
        return { data: null, error: { code: 'P0002', message: 'Stage participation request not found' } };
      }
      if (existing.profile_id !== actor.id) {
        return { data: null, error: { code: '42501', message: 'You can only withdraw or leave your own stage participation request.' } };
      }
      if (!['pending', 'approved', 'on_stage'].includes(existing.status)) {
        return { data: null, error: { code: '22023', message: 'This stage request is already closed.' } };
      }
      const stream = (localDb.streams || []).find((s: any) => s.id === existing.stream_id);
      const nowIso = new Date().toISOString();
      const nextStatus = existing.status === 'pending' ? 'cancelled' : 'expired';
      const updated = {
        ...existing,
        status: nextStatus,
        connection_state: 'offline',
        reconnect_grace_until: null,
        stage_left_at: existing.status === 'on_stage' ? (existing.stage_left_at || nowIso) : existing.stage_left_at,
        updated_at: nowIso
      };
      localDb.stream_join_requests = requests.map((j: any) => (j.id === p_request_id ? updated : j));
      appendStreamAuditLog(
        nextStatus === 'cancelled' ? 'stream.stage.cancelled' : 'stream.stage.expired',
        'stream_join_request',
        updated.id,
        stream?.branch_id ?? null,
        {
          stream_id: updated.stream_id,
          target_profile_id: updated.profile_id,
          request_type: updated.request_type,
          old_status: existing.status,
          new_status: nextStatus,
          expires_at: updated.expires_at ?? null
        }
      );
      saveLocalDatabase(localDb);
      const enriched = enrichJoinRow(updated);
      notifyStreamStageChannel(updated.stream_id, 'UPDATE', enriched, existing);
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_stream_stage_updated', { detail: { action: 'cancelled', streamId: updated.stream_id, requestId: updated.id } }));
      return { data: enriched, error: null };
    }

    if (functionName === 'review_stream_join_request') {
      if (!actor) {
        return { data: null, error: { code: '42501', message: 'Active member profile is required' } };
      }
      const { p_request_id, p_decision, p_ttl_minutes = 30 } = args;
      const decision = String(p_decision || '').trim().toLowerCase();
      if (!['approved', 'rejected', 'removed'].includes(decision)) {
        return { data: null, error: { code: '22023', message: 'Stage moderation decision must be approved, rejected, or removed.' } };
      }
      const ttl = Number(p_ttl_minutes ?? 30);
      if (!Number.isFinite(ttl) || ttl < 1 || ttl > 240) {
        return { data: null, error: { code: '22023', message: 'Stage approval TTL must be between 1 and 240 minutes.' } };
      }
      const requests = localDb.stream_join_requests || [];
      const existing = requests.find((j: any) => j.id === p_request_id);
      if (!existing) {
        return { data: null, error: { code: 'P0002', message: 'Stage participation request not found' } };
      }
      const stream = (localDb.streams || []).find((s: any) => s.id === existing.stream_id);
      if (!stream) {
        return { data: null, error: { code: '23503', message: 'Broadcast not found' } };
      }
      const scopeType = stream.branch_id ? 'branch' : 'church';
      if (!actorCanManageScopeWith(getActorAssignmentsForPermission('approve_stream_stage'), scopeType, stream.branch_id ?? null, null)) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to approve or remove stage participants in this scope.' } };
      }
      if (existing.profile_id === actor.id) {
        return { data: null, error: { code: '42501', message: 'Self-approval or self-moderation of stage participation requests is prohibited.' } };
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      let updated: any;
      if (decision === 'approved') {
        if (existing.status !== 'pending') {
          return { data: null, error: { code: '22023', message: 'Only pending stage requests can be approved.' } };
        }
        if (stream.status !== 'live' || !stream.stage_enabled) {
          return { data: null, error: { code: '42501', message: 'Stage requests can only be approved while the broadcast is live with stage enabled.' } };
        }
        updated = {
          ...existing,
          status: 'approved',
          reviewed_by_profile_id: actor.id,
          reviewed_at: nowIso,
          expires_at: new Date(nowMs + ttl * 60000).toISOString(),
          updated_at: nowIso
        };
      } else if (decision === 'rejected') {
        if (existing.status !== 'pending') {
          return { data: null, error: { code: '22023', message: 'Only pending stage requests can be rejected.' } };
        }
        updated = {
          ...existing,
          status: 'rejected',
          connection_state: 'offline',
          reconnect_grace_until: null,
          reviewed_by_profile_id: actor.id,
          reviewed_at: nowIso,
          expires_at: null,
          updated_at: nowIso
        };
      } else {
        if (!['pending', 'approved', 'on_stage'].includes(existing.status)) {
          return { data: null, error: { code: '22023', message: 'Only pending, approved, or active stage participants can be removed.' } };
        }
        updated = {
          ...existing,
          status: 'removed',
          connection_state: 'offline',
          reconnect_grace_until: null,
          reviewed_by_profile_id: actor.id,
          reviewed_at: nowIso,
          expires_at: null,
          stage_left_at: existing.status === 'on_stage' ? (existing.stage_left_at || nowIso) : existing.stage_left_at,
          updated_at: nowIso
        };
      }

      localDb.stream_join_requests = requests.map((j: any) => (j.id === p_request_id ? updated : j));
      appendStreamAuditLog(`stream.stage.${decision}`, 'stream_join_request', updated.id, stream.branch_id ?? null, {
        stream_id: updated.stream_id,
        target_profile_id: updated.profile_id,
        request_type: updated.request_type,
        old_status: existing.status,
        new_status: updated.status,
        expires_at: updated.expires_at ?? null
      });
      saveLocalDatabase(localDb);
      const enriched = enrichJoinRow(updated);
      notifyStreamStageChannel(updated.stream_id, 'UPDATE', enriched, existing);
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_stream_stage_updated', { detail: { action: `reviewed_${decision}`, streamId: updated.stream_id, requestId: updated.id } }));
      return { data: enriched, error: null };
    }

    if (functionName === 'enter_stream_stage') {
      if (!actor) {
        return { data: null, error: { code: '42501', message: 'Active member profile is required' } };
      }
      const { p_request_id } = args;
      const requests = localDb.stream_join_requests || [];
      const existing = requests.find((j: any) => j.id === p_request_id);
      if (!existing) {
        return { data: null, error: { code: 'P0002', message: 'Stage participation request not found' } };
      }
      if (existing.profile_id !== actor.id) {
        return { data: null, error: { code: '42501', message: 'Only the approved participant can join the stage with this request.' } };
      }
      const stream = (localDb.streams || []).find((s: any) => s.id === existing.stream_id);
      if (!stream) {
        return { data: null, error: { code: '23503', message: 'Broadcast not found' } };
      }
      if (existing.status !== 'approved') {
        return { data: null, error: { code: '42501', message: 'A valid approved stage invitation is required before entering the live stage.' } };
      }
      if (stream.status !== 'live' || !stream.stage_enabled) {
        return { data: null, error: { code: '42501', message: 'Interactive stage is currently closed for this broadcast.' } };
      }
      if (!existing.expires_at || new Date(existing.expires_at).getTime() <= Date.now()) {
        return { data: null, error: { code: '42501', message: 'Your stage invitation has expired. Please raise your hand again.' } };
      }
      const nowIso = new Date().toISOString();
      const updated = {
        ...existing,
        status: 'on_stage',
        connection_state: 'connected',
        disconnected_at: null,
        reconnect_grace_until: null,
        last_connected_at: nowIso,
        stage_joined_at: existing.stage_joined_at || nowIso,
        updated_at: nowIso
      };
      localDb.stream_join_requests = requests.map((j: any) => (j.id === p_request_id ? updated : j));
      appendStreamAuditLog('stream.stage.joined', 'stream_join_request', updated.id, stream.branch_id ?? null, {
        stream_id: updated.stream_id,
        target_profile_id: updated.profile_id,
        request_type: updated.request_type,
        old_status: existing.status,
        new_status: 'on_stage',
        expires_at: updated.expires_at ?? null
      });
      saveLocalDatabase(localDb);
      const enriched = enrichJoinRow(updated);
      notifyStreamStageChannel(updated.stream_id, 'UPDATE', enriched, existing);
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_stream_stage_updated', { detail: { action: 'entered_stage', streamId: updated.stream_id, requestId: updated.id } }));
      return { data: enriched, error: null };
    }

    if (functionName === 'authorize_livekit_stage_token') {
      if (!actor) {
        return { data: null, error: { code: '42501', message: 'Active member profile is required' } };
      }
      if (
        (actor.portal_access_status && actor.portal_access_status !== 'active') ||
        (actor.status && actor.status !== 'active') ||
        (actor.membership_status || 'active') === 'archived'
      ) {
        return { data: null, error: { code: '42501', message: 'Active member portal access is required for stage participation' } };
      }
      const { p_stream_id, p_requested_role = 'viewer' } = args;
      const requestedRole = String(p_requested_role || 'viewer').trim().toLowerCase();
      if (!['viewer', 'speaker', 'host'].includes(requestedRole)) {
        return { data: null, error: { code: '22023', message: `Unsupported LiveKit stage role: ${p_requested_role}` } };
      }
      const streams = localDb.streams || [];
      const stream = streams.find((s: any) => s.id === p_stream_id);
      if (!stream) {
        return { data: null, error: { code: 'P0002', message: 'Broadcast not found' } };
      }
      if (stream.status !== 'live') {
        return { data: null, error: { code: '42501', message: 'Interactive LiveKit stage access is only available while the broadcast is live.' } };
      }
      if (!actorCanParticipateInStream(stream)) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to access this broadcast stage.' } };
      }

      const scopeType = stream.branch_id ? 'branch' : 'church';
      const canApproveStage = actorCanManageScopeWith(
        getActorAssignmentsForPermission('approve_stream_stage'),
        scopeType,
        stream.branch_id ?? null,
        null
      );
      const canManageStreams = actorCanManageScopeWith(
        getActorAssignmentsForPermission('manage_streams'),
        scopeType,
        stream.branch_id ?? null,
        null
      );
      const isHost = canApproveStage || canManageStreams;

      let canPublish = false;
      let canPublishData = false;
      let roomAdmin = false;
      let canPublishSources: string[] = [];
      let ttlSeconds = 900;
      let joinReq: any = null;
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();

      if (requestedRole === 'host') {
        if (!isHost) {
          return { data: null, error: { code: '42501', message: 'Only authorized pastors or broadcast moderators can join the LiveKit stage as host.' } };
        }
        canPublish = true;
        canPublishData = true;
        roomAdmin = canApproveStage;
        canPublishSources = ['microphone', 'camera', 'screen_share'];
        ttlSeconds = 900;
      } else if (requestedRole === 'speaker') {
        if (!stream.stage_enabled) {
          return { data: null, error: { code: '42501', message: 'Interactive stage is currently closed for this broadcast.' } };
        }
        const requests = localDb.stream_join_requests || [];
        joinReq = requests.find(
          (j: any) =>
            j.stream_id === p_stream_id &&
            j.profile_id === actor.id &&
            ['approved', 'on_stage'].includes(j.status)
        );
        if (!joinReq) {
          return { data: null, error: { code: '42501', message: 'Moderator approval is required before publishing audio or video on the live stage.' } };
        }
        const expiresAtMs = joinReq.expires_at ? new Date(joinReq.expires_at).getTime() : 0;
        if (!expiresAtMs || expiresAtMs <= nowMs) {
          return { data: null, error: { code: '42501', message: 'Your stage invitation has expired. Please raise your hand again.' } };
        }
        if (joinReq.status === 'approved' || joinReq.status === 'on_stage') {
          const updatedReq = {
            ...joinReq,
            status: 'on_stage',
            connection_state: 'connected',
            disconnected_at: null,
            reconnect_grace_until: null,
            last_connected_at: nowIso,
            stage_joined_at: joinReq.stage_joined_at || nowIso,
            updated_at: nowIso
          };
          localDb.stream_join_requests = requests.map((j: any) => (j.id === joinReq.id ? updatedReq : j));
          joinReq = updatedReq;
          notifyStreamStageChannel(p_stream_id, 'UPDATE', enrichJoinRow(updatedReq), joinReq);
        }
        canPublish = true;
        canPublishData = false;
        roomAdmin = false;
        canPublishSources = joinReq.request_type === 'audio_video' ? ['microphone', 'camera'] : ['microphone'];
        ttlSeconds = Math.max(30, Math.min(900, Math.floor((expiresAtMs - nowMs) / 1000)));
      } else {
        if (!stream.stage_enabled) {
          return { data: null, error: { code: '42501', message: 'Interactive stage is currently closed for this broadcast.' } };
        }
        canPublish = false;
        canPublishData = false;
        roomAdmin = false;
        canPublishSources = [];
        ttlSeconds = 900;
      }

      const roomName =
        (stream.livekit_room_name && String(stream.livekit_room_name).trim()) ||
        `stream-${String(stream.id).replace(/-/g, '')}`;

      const nextRoomStatus =
        !stream.livekit_room_status || ['idle', 'ended'].includes(stream.livekit_room_status)
          ? 'active'
          : stream.livekit_room_status;
      if (stream.livekit_room_name !== roomName || stream.livekit_room_status !== nextRoomStatus) {
        const updatedStream = { ...stream, livekit_room_name: roomName, livekit_room_status: nextRoomStatus, updated_at: nowIso };
        localDb.streams = streams.map((s: any) => (s.id === stream.id ? updatedStream : s));
        notifyStreamsFeedListeners('UPDATE', updatedStream, stream);
      }

      const participantName =
        `${actor.first_name || ''} ${actor.last_name || ''}`.trim() || 'Sanctuary Member';

      appendStreamAuditLog('stream.livekit.token_authorized', 'stream', stream.id, stream.branch_id ?? null, {
        room_name: roomName,
        stage_role: requestedRole,
        participant_identity: actor.id,
        can_publish: canPublish,
        can_publish_sources: canPublishSources,
        ttl_seconds: ttlSeconds,
        join_request_id: joinReq?.id ?? null
      });
      saveLocalDatabase(localDb);

      return {
        data: {
          stream_id: stream.id,
          room_name: roomName,
          participant_identity: actor.id,
          participant_name: participantName,
          stage_role: requestedRole,
          request_type: joinReq?.request_type ?? null,
          join_request_id: joinReq?.id ?? null,
          can_publish: canPublish,
          can_publish_sources: canPublishSources,
          can_subscribe: true,
          can_publish_data: canPublishData,
          room_admin: roomAdmin,
          ttl_seconds: ttlSeconds,
          expires_at: new Date(nowMs + ttlSeconds * 1000).toISOString()
        },
        error: null
      };
    }

    if (functionName === 'authorize_livekit_stage_kick') {
      if (!actor) {
        return { data: null, error: { code: '42501', message: 'Active member profile is required' } };
      }
      const { p_stream_id, p_target_profile_id = null } = args;
      const stream = (localDb.streams || []).find((s: any) => s.id === p_stream_id);
      if (!stream) {
        return { data: null, error: { code: 'P0002', message: 'Broadcast not found' } };
      }
      const scopeType = stream.branch_id ? 'branch' : 'church';
      const canApproveStage = actorCanManageScopeWith(
        getActorAssignmentsForPermission('approve_stream_stage'),
        scopeType,
        stream.branch_id ?? null,
        null
      );
      const canManageStreams = actorCanManageScopeWith(
        getActorAssignmentsForPermission('manage_streams'),
        scopeType,
        stream.branch_id ?? null,
        null
      );

      if (p_target_profile_id) {
        if (!canApproveStage) {
          return { data: null, error: { code: '42501', message: 'Insufficient permission to remove participants from the live stage.' } };
        }
        if (p_target_profile_id === actor.id) {
          return { data: null, error: { code: '42501', message: 'Moderators cannot self-moderate their own stage participation.' } };
        }
      } else if (!canApproveStage && !canManageStreams) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to close the live stage room.' } };
      }

      const roomName =
        (stream.livekit_room_name && String(stream.livekit_room_name).trim()) ||
        `stream-${String(stream.id).replace(/-/g, '')}`;

      appendStreamAuditLog(
        p_target_profile_id ? 'stream.livekit.participant_removed' : 'stream.livekit.room_closed',
        'stream',
        stream.id,
        stream.branch_id ?? null,
        {
          room_name: roomName,
          target_identity: p_target_profile_id ?? null
        }
      );
      saveLocalDatabase(localDb);

      return {
        data: {
          stream_id: stream.id,
          room_name: roomName,
          target_identity: p_target_profile_id ?? null,
          scope: p_target_profile_id ? 'participant' : 'room'
        },
        error: null
      };
    }

    if (functionName === 'authorize_livekit_room_sync') {
      const { p_stream_id } = args;
      const stream = (localDb.streams || []).find((s: any) => s.id === p_stream_id);
      if (!stream) {
        return { data: null, error: { code: 'P0002', message: 'Broadcast not found' } };
      }
      const scopeType = stream.branch_id ? 'branch' : 'church';
      const isOperator =
        actorCanManageScopeWith(getActorAssignmentsForPermission('manage_streams'), scopeType, stream.branch_id ?? null, null) ||
        actorCanManageScopeWith(getActorAssignmentsForPermission('approve_stream_stage'), scopeType, stream.branch_id ?? null, null);
      if (!isOperator) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to synchronize LiveKit room state.' } };
      }
      const roomName =
        (stream.livekit_room_name && String(stream.livekit_room_name).trim()) ||
        `stream-${String(stream.id).replace(/-/g, '')}`;
      return {
        data: {
          stream_id: stream.id,
          room_name: roomName,
          status: stream.status,
          stage_enabled: Boolean(stream.stage_enabled ?? false)
        },
        error: null
      };
    }

    if (functionName === 'reconcile_livekit_room_state') {
      const { p_stream_id, p_room_exists = false, p_active_identities = [], p_recording_active = false, p_note = null } = args;
      const streams = localDb.streams || [];
      const stream = streams.find((s: any) => s.id === p_stream_id);
      if (!stream) {
        return { data: null, error: { code: 'P0002', message: 'Broadcast not found' } };
      }
      const scopeType = stream.branch_id ? 'branch' : 'church';
      const isOperator =
        actorCanManageScopeWith(getActorAssignmentsForPermission('manage_streams'), scopeType, stream.branch_id ?? null, null) ||
        actorCanManageScopeWith(getActorAssignmentsForPermission('approve_stream_stage'), scopeType, stream.branch_id ?? null, null);
      if (!isOperator) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to reconcile LiveKit room state for this broadcast.' } };
      }
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const activeSet = new Set<string>(Array.isArray(p_active_identities) ? p_active_identities.map(String) : []);
      let expiredCount = 0;
      let connectedCount = 0;
      let graceCount = 0;

      localDb.stream_join_requests = (localDb.stream_join_requests || []).map((req: any) => {
        if (req.stream_id !== p_stream_id || !['approved', 'on_stage'].includes(req.status)) {
          return req;
        }
        const expiresAtMs = req.expires_at ? new Date(req.expires_at).getTime() : 0;
        const graceUntilMs = req.reconnect_grace_until ? new Date(req.reconnect_grace_until).getTime() : null;
        const lastConnMs = req.last_connected_at ? new Date(req.last_connected_at).getTime() : null;
        const shouldExpire =
          stream.status !== 'live' ||
          !stream.stage_enabled ||
          !expiresAtMs ||
          expiresAtMs <= nowMs ||
          (req.connection_state === 'grace_disconnected' && graceUntilMs !== null && graceUntilMs <= nowMs) ||
          (!p_room_exists && req.status === 'on_stage' && (graceUntilMs === null || graceUntilMs <= nowMs) && lastConnMs !== null && lastConnMs < nowMs - 90000);

        if (shouldExpire) {
          expiredCount += 1;
          return {
            ...req,
            status: 'expired',
            connection_state: 'offline',
            reconnect_grace_until: null,
            stage_left_at: req.status === 'on_stage' ? (req.stage_left_at || nowIso) : req.stage_left_at,
            updated_at: nowIso
          };
        }
        if (p_room_exists && activeSet.has(req.profile_id)) {
          connectedCount += 1;
          return {
            ...req,
            connection_state: 'connected',
            disconnected_at: null,
            reconnect_grace_until: null,
            last_connected_at: nowIso,
            updated_at: nowIso
          };
        }
        if (stream.status === 'live' && stream.stage_enabled && req.status === 'on_stage' && req.connection_state === 'connected' && !activeSet.has(req.profile_id)) {
          graceCount += 1;
          return {
            ...req,
            connection_state: 'grace_disconnected',
            disconnected_at: req.disconnected_at || nowIso,
            reconnect_grace_until: req.reconnect_grace_until || new Date(nowMs + 90000).toISOString(),
            updated_at: nowIso
          };
        }
        return req;
      });

      let nextRoomStatus = stream.livekit_room_status || 'idle';
      let participantCount = activeSet.size;
      let severity: 'info' | 'warning' = 'info';
      if (stream.status !== 'live') {
        nextRoomStatus = stream.livekit_room_name ? 'ended' : 'idle';
        participantCount = 0;
      } else if (p_room_exists) {
        nextRoomStatus = 'active';
      } else if (stream.livekit_room_status === 'active') {
        nextRoomStatus = 'reconciled_error';
        severity = 'warning';
      }

      const updatedStream = {
        ...stream,
        livekit_room_status: nextRoomStatus,
        livekit_active_participants: participantCount,
        livekit_last_synced_at: nowIso,
        peak_concurrent_viewers: Math.max(Number(stream.peak_concurrent_viewers || 0), Number(stream.view_count || 0), participantCount),
        recording_status: p_recording_active
          ? 'recording'
          : stream.recording_status === 'recording' && !p_recording_active
            ? 'processing'
            : (stream.recording_status || 'none'),
        updated_at: nowIso
      };
      localDb.streams = streams.map((s: any) => (s.id === p_stream_id ? updatedStream : s));
      localDb.stream_operational_events = [
        {
          id: createMockUuid(),
          stream_id: p_stream_id,
          branch_id: stream.branch_id ?? null,
          source: 'livekit_sync',
          severity,
          event_type: 'livekit.room.reconciled',
          message: String(p_note || `Synchronized Supabase stage state with LiveKit room (${nextRoomStatus}).`).trim(),
          actor_profile_id: actor.id,
          details: {
            room_exists: Boolean(p_room_exists),
            active_participants: participantCount,
            connected_requests: connectedCount,
            grace_disconnected: graceCount,
            expired_requests: expiredCount,
            room_status: nextRoomStatus
          },
          created_at: nowIso
        },
        ...(localDb.stream_operational_events || [])
      ];
      saveLocalDatabase(localDb);
      notifyStreamsFeedListeners('UPDATE', updatedStream, stream);
      notifyStreamStageChannel(p_stream_id, 'UPDATE');
      return {
        data: {
          stream_id: p_stream_id,
          room_status: nextRoomStatus,
          active_participants: participantCount,
          connected_requests: connectedCount,
          grace_disconnected: graceCount,
          expired_requests: expiredCount,
          synced_at: nowIso
        },
        error: null
      };
    }

    if (functionName === 'report_stream_participant_connection') {
      const { p_stream_id, p_state = 'connected', p_reason = null, p_severity = 'info' } = args;
      const state = String(p_state || 'connected').trim().toLowerCase();
      if (!['connected', 'reconnecting', 'dropped', 'offline'].includes(state)) {
        return { data: null, error: { code: '22023', message: `Unsupported connection telemetry state: ${state}` } };
      }
      const stream = (localDb.streams || []).find((s: any) => s.id === p_stream_id);
      if (!stream) {
        return { data: null, error: { code: 'P0002', message: 'Broadcast not found' } };
      }
      if (!actorCanParticipateInStream(stream)) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to report stage connection state.' } };
      }
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const nextConnState = state === 'dropped' ? 'grace_disconnected' : state;
      localDb.stream_join_requests = (localDb.stream_join_requests || []).map((req: any) => {
        if (req.stream_id !== p_stream_id || req.profile_id !== actor.id || !['approved', 'on_stage'].includes(req.status)) {
          return req;
        }
        const expiresAtMs = req.expires_at ? new Date(req.expires_at).getTime() : 0;
        return {
          ...req,
          connection_state: nextConnState,
          disconnected_at: ['dropped', 'offline'].includes(state) ? (req.disconnected_at || nowIso) : state === 'connected' ? null : req.disconnected_at,
          reconnect_grace_until: state === 'dropped' && stream.status === 'live' && expiresAtMs > nowMs
            ? (req.reconnect_grace_until || new Date(nowMs + 90000).toISOString())
            : state === 'connected'
              ? null
              : req.reconnect_grace_until,
          last_connected_at: state === 'connected' ? nowIso : req.last_connected_at,
          updated_at: nowIso
        };
      });
      const sev = ['reconnecting', 'dropped'].includes(state) && p_severity === 'info'
        ? 'warning'
        : ['info', 'warning', 'error'].includes(String(p_severity))
          ? String(p_severity)
          : 'info';
      localDb.stream_operational_events = [
        {
          id: createMockUuid(),
          stream_id: p_stream_id,
          branch_id: stream.branch_id ?? null,
          source: 'client_rtc',
          severity: sev,
          event_type: `client.rtc.${state}`,
          message: String(p_reason || `Stage participant connection state updated to ${state}.`).trim().slice(0, 280),
          actor_profile_id: actor.id,
          details: { connection_state: nextConnState },
          created_at: nowIso
        },
        ...(localDb.stream_operational_events || [])
      ];
      saveLocalDatabase(localDb);
      notifyStreamStageChannel(p_stream_id, 'UPDATE');
      return { data: { ok: true, stream_id: p_stream_id, connection_state: nextConnState, reported_at: nowIso }, error: null };
    }

    if (functionName === 'list_stream_recordings') {
      const { p_stream_id = null } = args;
      const streamsById = new Map<string, any>((localDb.streams || []).map((s: any) => [s.id, s]));
      const rows = (localDb.stream_recordings || [])
        .filter((rec: any) => {
          if (p_stream_id && rec.stream_id !== p_stream_id) return false;
          const stream = streamsById.get(rec.stream_id);
          if (!stream) return false;
          const scopeType = stream.branch_id ? 'branch' : 'church';
          const isOp =
            actorCanManageScopeWith(getActorAssignmentsForPermission('manage_streams'), scopeType, stream.branch_id ?? null, null) ||
            actorCanManageScopeWith(getActorAssignmentsForPermission('approve_stream_stage'), scopeType, stream.branch_id ?? null, null);
          if (isOp) return true;
          return (
            Boolean(rec.is_published) &&
            ['ready', 'archived'].includes(rec.status) &&
            ['ended', 'archived', 'live'].includes(stream.status) &&
            actorCanParticipateInStream(stream)
          );
        })
        .sort((a: any, b: any) => String(b.started_at || b.created_at).localeCompare(String(a.started_at || a.created_at)));
      return { data: rows, error: null };
    }

    if (functionName === 'save_stream_recording') {
      const {
        p_recording_id = null,
        p_stream_id = null,
        p_recording_title = '',
        p_provider = 'manual_url',
        p_playback_url = null,
        p_status = 'ready',
        p_duration_seconds = null,
        p_file_size_bytes = null,
        p_is_published = false,
        p_external_egress_id = null,
        p_metadata = {}
      } = args;
      const title = String(p_recording_title || '').trim();
      if (!title) {
        return { data: null, error: { code: '22023', message: 'Recording title is required.' } };
      }
      const cleanUrl = p_playback_url ? String(p_playback_url).trim() || null : null;
      if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
        return { data: null, error: { code: '22023', message: 'Recording playback URL must begin with https:// or http://' } };
      }
      const recordings = localDb.stream_recordings || [];
      const existing = p_recording_id ? recordings.find((r: any) => r.id === p_recording_id) : null;
      if (p_recording_id && !existing) {
        return { data: null, error: { code: 'P0002', message: 'Broadcast recording not found.' } };
      }
      const targetStreamId = p_stream_id || existing?.stream_id;
      const stream = (localDb.streams || []).find((s: any) => s.id === targetStreamId);
      if (!stream) {
        return { data: null, error: { code: '23503', message: 'Broadcast not found.' } };
      }
      const scopeType = stream.branch_id ? 'branch' : 'church';
      if (!actorCanManageScopeWith(getActorAssignmentsForPermission('manage_streams'), scopeType, stream.branch_id ?? null, null)) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to manage recordings for this broadcast.' } };
      }
      const nowIso = new Date().toISOString();
      let saved: any;
      if (existing) {
        saved = {
          ...existing,
          recording_title: title,
          provider: p_provider,
          playback_url: cleanUrl,
          status: p_status,
          duration_seconds: p_duration_seconds ?? existing.duration_seconds ?? null,
          file_size_bytes: p_file_size_bytes ?? existing.file_size_bytes ?? null,
          ended_at: ['ready', 'failed', 'archived'].includes(p_status) ? (existing.ended_at || nowIso) : existing.ended_at,
          is_published: Boolean(p_is_published),
          external_egress_id: p_external_egress_id || existing.external_egress_id || null,
          metadata: p_metadata || existing.metadata || {},
          updated_at: nowIso
        };
        localDb.stream_recordings = recordings.map((r: any) => (r.id === p_recording_id ? saved : r));
      } else {
        saved = {
          id: createMockUuid(),
          stream_id: stream.id,
          recording_title: title,
          provider: p_provider,
          external_egress_id: p_external_egress_id || null,
          playback_url: cleanUrl,
          storage_path: null,
          status: p_status,
          duration_seconds: p_duration_seconds ?? null,
          file_size_bytes: p_file_size_bytes ?? null,
          started_at: stream.started_at || nowIso,
          ended_at: ['ready', 'failed', 'archived'].includes(p_status) ? nowIso : null,
          is_published: Boolean(p_is_published),
          metadata: p_metadata || {},
          created_by_profile_id: actor.id,
          created_at: nowIso,
          updated_at: nowIso
        };
        localDb.stream_recordings = [saved, ...recordings];
      }
      const nextStreamRecStatus = ['ready', 'archived'].includes(p_status)
        ? 'ready'
        : p_status === 'recording' || p_status === 'processing'
          ? p_status
          : 'failed';
      localDb.streams = (localDb.streams || []).map((s: any) =>
        s.id === stream.id ? { ...s, recording_status: nextStreamRecStatus, updated_at: nowIso } : s
      );
      appendStreamAuditLog(
        existing
          ? (saved.is_published && !existing.is_published ? 'stream.recording.published' : 'stream.recording.updated')
          : 'stream.recording.created',
        'stream_recording',
        saved.id,
        stream.branch_id ?? null,
        { stream_id: stream.id, provider: saved.provider, status: saved.status, is_published: saved.is_published }
      );
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_stream_recordings_updated', { detail: { streamId: stream.id, recordingId: saved.id } }));
      return { data: saved, error: null };
    }

    if (functionName === 'delete_stream_recording') {
      const { p_recording_id } = args;
      const existing = (localDb.stream_recordings || []).find((r: any) => r.id === p_recording_id);
      if (!existing) {
        return { data: null, error: { code: 'P0002', message: 'Broadcast recording not found.' } };
      }
      const stream = (localDb.streams || []).find((s: any) => s.id === existing.stream_id);
      const scopeType = stream?.branch_id ? 'branch' : 'church';
      if (!stream || !actorCanManageScopeWith(getActorAssignmentsForPermission('manage_streams'), scopeType, stream.branch_id ?? null, null)) {
        return { data: null, error: { code: '42501', message: 'Insufficient permission to delete broadcast recordings.' } };
      }
      localDb.stream_recordings = (localDb.stream_recordings || []).filter((r: any) => r.id !== p_recording_id);
      appendStreamAuditLog('stream.recording.deleted', 'stream_recording', existing.id, stream.branch_id ?? null, { stream_id: existing.stream_id });
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('church_stream_recordings_updated', { detail: { streamId: existing.stream_id, recordingId: p_recording_id } }));
      return { data: true, error: null };
    }

    if (functionName === 'list_stream_operational_events') {
      const { p_stream_id = null, p_limit = 50 } = args;
      const limit = Math.max(1, Math.min(200, Number(p_limit || 50)));
      const events = (localDb.stream_operational_events || [])
        .filter((ev: any) => {
          if (p_stream_id && ev.stream_id !== p_stream_id) return false;
          const scopeType = ev.branch_id ? 'branch' : 'church';
          return (
            actorCanManageScopeWith(getActorAssignmentsForPermission('manage_streams'), scopeType, ev.branch_id ?? null, null) ||
            actorCanManageScopeWith(getActorAssignmentsForPermission('approve_stream_stage'), scopeType, ev.branch_id ?? null, null) ||
            actorCanManageScopeWith(getActorAssignmentsForPermission('manage_stream_destinations'), scopeType, ev.branch_id ?? null, null)
          );
        })
        .sort((a: any, b: any) => String(b.created_at).localeCompare(String(a.created_at)))
        .slice(0, limit);
      return { data: events, error: null };
    }

    if (functionName === 'get_stream_operational_summary') {
      const { p_stream_id = null } = args;
      const summaries = (localDb.streams || [])
        .filter((s: any) => {
          if (p_stream_id && s.id !== p_stream_id) return false;
          const scopeType = s.branch_id ? 'branch' : 'church';
          return (
            actorCanManageScopeWith(getActorAssignmentsForPermission('manage_streams'), scopeType, s.branch_id ?? null, null) ||
            actorCanManageScopeWith(getActorAssignmentsForPermission('approve_stream_stage'), scopeType, s.branch_id ?? null, null) ||
            actorCanManageScopeWith(getActorAssignmentsForPermission('manage_stream_destinations'), scopeType, s.branch_id ?? null, null)
          );
        })
        .sort((a: any, b: any) => String(b.scheduled_start || '').localeCompare(String(a.scheduled_start || '')))
        .map((s: any) => {
          const chats = (localDb.stream_chat_messages || []).filter((m: any) => m.stream_id === s.id && (m.status || 'visible') === 'visible').length;
          const prayers = (localDb.stream_prayer_requests || []).filter((p: any) => p.stream_id === s.id).length;
          const joins = (localDb.stream_join_requests || []).filter((j: any) => j.stream_id === s.id);
          const recs = (localDb.stream_recordings || []).filter((r: any) => r.stream_id === s.id);
          const opEvents = (localDb.stream_operational_events || []).filter((e: any) => e.stream_id === s.id);
          let durationSeconds: number | null = null;
          if (s.started_at && s.ended_at) {
            durationSeconds = Math.max(0, Math.floor((Date.parse(s.ended_at) - Date.parse(s.started_at)) / 1000));
          } else if (s.started_at && s.status === 'live') {
            durationSeconds = Math.max(0, Math.floor((Date.now() - Date.parse(s.started_at)) / 1000));
          }
          return {
            stream_id: s.id,
            title: s.title,
            status: s.status,
            view_count: Number(s.view_count || 0),
            peak_concurrent_viewers: Math.max(Number(s.peak_concurrent_viewers || 0), Number(s.view_count || 0)),
            chat_messages_count: chats,
            prayer_requests_count: prayers,
            stage_participants_count: joins.filter((j: any) => Boolean(j.stage_joined_at)).length,
            active_stage_speakers_count: joins.filter((j: any) => j.status === 'on_stage').length,
            recordings_count: recs.length,
            published_recordings_count: recs.filter((r: any) => Boolean(r.is_published)).length,
            warning_events_count: opEvents.filter((e: any) => e.severity === 'warning').length,
            error_events_count: opEvents.filter((e: any) => e.severity === 'error').length,
            duration_seconds: durationSeconds,
            livekit_room_status: s.livekit_room_status || 'idle',
            livekit_active_participants: Number(s.livekit_active_participants || 0),
            recording_status: s.recording_status || 'none',
            last_error: s.last_error ?? null,
            livekit_last_webhook_at: s.livekit_last_webhook_at ?? null,
            livekit_last_synced_at: s.livekit_last_synced_at ?? null
          };
        });
      return { data: summaries, error: null };
    }

    const actorHasProfilePermission = (permissionKey: string, branchId: string | null) =>
      getActorAssignmentsForPermission(permissionKey).some((assignment: any) => {
        if (assignment.scope_type === 'church') return true;
        if (!branchId) return false;
        if (assignment.scope_type === 'branch') return assignment.branch_id === branchId;
        if (assignment.scope_type === 'district') {
          const branch = (localDb.church_branches || []).find((item: any) => item.id === branchId);
          return Boolean(branch?.district_id) && assignment.district_id === branch.district_id;
        }
        return false;
      });

    const isMockIsoDate = (value: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const parsed = new Date(value + 'T00:00:00.000Z');
      return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
    };

    const assertMockUniqueContacts = (
      emailValue: string | null,
      phoneValue: string | null,
      excludeProfileId?: string
    ): { code: string; message: string } | null => {
      const profilesList = (localDb.profiles || []).filter(
        (p: any) =>
          p.id !== excludeProfileId &&
          (p.record_status || 'active') === 'active' &&
          (p.membership_status || 'active') !== 'archived'
      );
      const cleanEmail = (emailValue || '').trim().toLowerCase();
      if (cleanEmail) {
        if (profilesList.some((p: any) => (p.email || '').trim().toLowerCase() === cleanEmail)) {
          return { code: '23505', message: 'A member with this email address is already registered.' };
        }
      }
      const normalizedPhone = String(phoneValue || '').replace(/[^0-9+]/g, '');
      if (normalizedPhone.length > 5) {
        if (
          profilesList.some((p: any) => {
            const other = String(p.phone || '').replace(/[^0-9+]/g, '');
            return other.length > 5 && other === normalizedPhone;
          })
        ) {
          return { code: '23505', message: 'A member with this phone number is already registered.' };
        }
      }
      return null;
    };

    const resolveMockPrimaryRole = (profileId: string): string => {
      const nowTs = Date.now();
      const matchingAssignments = (localDb.profile_role_assignments || [])
        .filter((assignment: any) => {
          if (assignment.profile_id !== profileId || !assignment.is_active) return false;
          if (assignment.assigned_at && new Date(assignment.assigned_at).getTime() > nowTs) return false;
          if (assignment.expires_at && new Date(assignment.expires_at).getTime() <= nowTs) return false;
          return (localDb.roles || []).some((role: any) => role.id === assignment.role_id && role.is_active);
        })
        .sort((a: any, b: any) => String(b.assigned_at || '').localeCompare(String(a.assigned_at || '')));
      if (matchingAssignments.length === 0) return 'member';
      const role = (localDb.roles || []).find((item: any) => item.id === matchingAssignments[0].role_id);
      return role?.name || 'member';
    };

    if (functionName === 'create_member_profile') {
      const payload = args.p_member;
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { data: null, error: { code: '22023', message: 'A JSON object of member details is required.' } };
      }
      const allowedCreateKeys = new Set([
        'first_name', 'last_name', 'branch_id', 'email', 'phone', 'gender', 'avatar_url',
        'membership_date', 'membership_status', 'is_baptized', 'baptism_date',
        'baptized_by_profile_id', 'baptized_by_name_snapshot', 'date_of_birth',
        'marital_status', 'marriage_date'
      ]);
      if (Object.keys(payload).some(k => !allowedCreateKeys.has(k))) {
        return { data: null, error: { code: '22023', message: 'Member payload contains unsupported or protected fields.' } };
      }
      const firstName = String(payload.first_name || '').trim();
      const lastName = String(payload.last_name || '').trim();
      const branchId = payload.branch_id ? String(payload.branch_id).trim() : null;
      if (!firstName || !lastName || firstName.length > 120 || lastName.length > 120) {
        return { data: null, error: { code: '22023', message: 'First name and last name are required and must not exceed 120 characters.' } };
      }
      if (!branchId) {
        return { data: null, error: { code: '22023', message: 'An active home branch is required.' } };
      }
      const branch = (localDb.church_branches || []).find((b: any) => b.id === branchId && (b.status || 'active') === 'active');
      if (!branch) {
        return { data: null, error: { code: '23503', message: 'The selected branch does not exist or is inactive.' } };
      }
      if (!actorHasProfilePermission('manage_members', branchId)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to add members to this branch.' } };
      }
      const cleanEmail = payload.email ? String(payload.email).trim().toLowerCase() || null : null;
      const cleanPhone = payload.phone ? String(payload.phone).trim() || null : null;
      if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return { data: null, error: { code: '22023', message: 'Enter a valid email address.' } };
      }
      if (payload.gender != null && !['male', 'female', 'other'].includes(payload.gender)) {
        return { data: null, error: { code: '22023', message: 'Invalid gender value.' } };
      }
      const membershipStatus = payload.membership_status || 'active';
      if (!['active', 'inactive', 'suspended', 'archived'].includes(membershipStatus)) {
        return { data: null, error: { code: '22023', message: 'Invalid membership status. Transfers must use the member transfer workflow.' } };
      }
      if (payload.marital_status != null && !['Single', 'Married', 'Widowed', 'Divorced'].includes(payload.marital_status)) {
        return { data: null, error: { code: '22023', message: 'Invalid marital status.' } };
      }
      const membershipDate = payload.membership_date || new Date().toISOString().slice(0, 10);
      if (!isMockIsoDate(membershipDate)) {
        return { data: null, error: { code: '22023', message: 'A valid membership date is required (YYYY-MM-DD).' } };
      }
      if (payload.date_of_birth != null) {
        if (!isMockIsoDate(payload.date_of_birth) || payload.date_of_birth > new Date().toISOString().slice(0, 10)) {
          return { data: null, error: { code: '22023', message: 'Date of birth cannot be in the future.' } };
        }
      }
      const isBaptized = Boolean(payload.is_baptized);
      if (!isBaptized && payload.baptism_date != null) {
        return { data: null, error: { code: '22023', message: 'A baptism date cannot be set when the member is not baptized.' } };
      }
      const contactErr = assertMockUniqueContacts(cleanEmail, cleanPhone);
      if (contactErr) return { data: null, error: contactErr };

      const nowIso = new Date().toISOString();
      const recordStatus = membershipStatus === 'archived' ? 'archived' : 'active';
      const created = sanitizeProfileRecord({
        id: createMockUuid(),
        auth_user_id: null,
        branch_id: branchId,
        first_name: firstName,
        last_name: lastName,
        email: cleanEmail,
        phone: cleanPhone,
        gender: payload.gender ?? null,
        avatar_url: payload.avatar_url ?? null,
        portal_access_status: 'not_invited',
        membership_status: membershipStatus,
        membership_date: membershipDate,
        is_baptized: isBaptized,
        baptism_date: isBaptized ? (payload.baptism_date ?? null) : null,
        baptized_by_profile_id: isBaptized ? (payload.baptized_by_profile_id ?? null) : null,
        baptized_by_name_snapshot: isBaptized ? (payload.baptized_by_name_snapshot ?? null) : null,
        date_of_birth: payload.date_of_birth ?? null,
        marital_status: payload.marital_status ?? null,
        marriage_date: payload.marital_status === 'Married' ? (payload.marriage_date ?? null) : null,
        record_status: recordStatus,
        created_at: nowIso,
        updated_at: nowIso
      });
      localDb.profiles = [...(localDb.profiles || []), created];
      localDb.audit_logs = [
        ...(localDb.audit_logs || []),
        {
          id: createMockUuid(),
          actor_profile_id: actor?.id || null,
          action: 'member.profile.created',
          entity_type: 'member_profile',
          entity_id: created.id,
          branch_id: created.branch_id ?? null,
          details: {
            membership_status: created.membership_status,
            record_status: recordStatus,
            membership_date: created.membership_date,
            portal_access_status: created.portal_access_status
          },
          created_at: nowIso
        }
      ];
      saveLocalDatabase(localDb);
      return { data: created, error: null };
    }

    if (functionName === 'update_member_profile') {
      const profileId = args.p_profile_id;
      const payload = args.p_member;
      if (!profileId || !payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { data: null, error: { code: '22023', message: 'A member ID and JSON object of member changes are required.' } };
      }
      const allowedUpdateKeys = new Set([
        'first_name', 'last_name', 'branch_id', 'email', 'phone', 'gender', 'avatar_url',
        'membership_date', 'is_baptized', 'baptism_date',
        'baptized_by_profile_id', 'baptized_by_name_snapshot', 'date_of_birth',
        'marital_status', 'marriage_date'
      ]);
      if (Object.keys(payload).some(k => !allowedUpdateKeys.has(k))) {
        return { data: null, error: { code: '22023', message: 'Member changes contain unsupported or protected fields.' } };
      }
      const existing = (localDb.profiles || []).find((p: any) => p.id === profileId);
      if (!existing) {
        return { data: null, error: { code: '23503', message: 'Member directory record not found.' } };
      }
      if (!actorHasProfilePermission('manage_members', existing.branch_id ?? null)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to update this member in the assigned branch.' } };
      }
      const candidate = { ...existing, ...payload };
      if ((candidate.branch_id ?? null) !== (existing.branch_id ?? null)) {
        if (existing.branch_id != null) {
          return { data: null, error: { code: '42501', message: 'A member branch can only be changed through the approved member transfer workflow.' } };
        }
        if (candidate.branch_id != null) {
          const targetBranch = (localDb.church_branches || []).find(
            (b: any) => b.id === candidate.branch_id && (b.status || 'active') === 'active'
          );
          if (!targetBranch) {
            return { data: null, error: { code: '23503', message: 'The selected branch does not exist or is inactive.' } };
          }
          if (!actorHasProfilePermission('manage_members', candidate.branch_id)) {
            return { data: null, error: { code: '42501', message: 'You do not have permission to assign members to this branch.' } };
          }
        }
      }
      candidate.first_name = String(candidate.first_name || '').trim();
      candidate.last_name = String(candidate.last_name || '').trim();
      candidate.email = candidate.email ? String(candidate.email).trim().toLowerCase() || null : null;
      candidate.phone = candidate.phone ? String(candidate.phone).trim() || null : null;
      if (!candidate.first_name || !candidate.last_name || candidate.first_name.length > 120 || candidate.last_name.length > 120) {
        return { data: null, error: { code: '22023', message: 'First name and last name are required and must not exceed 120 characters.' } };
      }
      if (candidate.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate.email)) {
        return { data: null, error: { code: '22023', message: 'Enter a valid email address.' } };
      }
      if (existing.auth_user_id && (candidate.email || null) !== (existing.email ? String(existing.email).trim().toLowerCase() : null)) {
        return { data: null, error: { code: '42501', message: 'A linked portal email must be changed through the portal account workflow.' } };
      }
      if (candidate.gender != null && !['male', 'female', 'other'].includes(candidate.gender)) {
        return { data: null, error: { code: '22023', message: 'Invalid gender value.' } };
      }
      if (candidate.marital_status != null && !['Single', 'Married', 'Widowed', 'Divorced'].includes(candidate.marital_status)) {
        return { data: null, error: { code: '22023', message: 'Invalid marital status.' } };
      }
      if (candidate.date_of_birth != null && candidate.date_of_birth > new Date().toISOString().slice(0, 10)) {
        return { data: null, error: { code: '22023', message: 'Date of birth cannot be in the future.' } };
      }
      if (!candidate.is_baptized && candidate.baptism_date != null) {
        return { data: null, error: { code: '22023', message: 'A baptism date cannot be set when the member is not baptized.' } };
      }
      if (!candidate.is_baptized) {
        candidate.baptized_by_profile_id = null;
        candidate.baptized_by_name_snapshot = null;
      }
      if (candidate.marital_status !== 'Married') {
        candidate.marriage_date = null;
      }
      const contactErr = assertMockUniqueContacts(candidate.email, candidate.phone, profileId);
      if (contactErr) return { data: null, error: contactErr };

      const nowIso = new Date().toISOString();
      const updated = sanitizeProfileRecord({
        ...candidate,
        updated_at: nowIso
      });
      const trackedFields = [
        'branch_id', 'first_name', 'last_name', 'email', 'phone', 'gender',
        'avatar_url', 'membership_date', 'is_baptized', 'baptism_date',
        'baptized_by_name_snapshot', 'date_of_birth', 'marital_status', 'marriage_date'
      ];
      const changedFields: string[] = [];
      const changes: Record<string, any> = {};
      for (const field of trackedFields) {
        const beforeVal = existing[field] ?? null;
        const afterVal = (updated as any)[field] ?? null;
        if (beforeVal !== afterVal) {
          changedFields.push(field);
          changes[field] = field === 'avatar_url'
            ? { changed: true }
            : { before: beforeVal, after: afterVal };
        }
      }
      localDb.profiles = (localDb.profiles || []).map((p: any) => (p.id === profileId ? updated : p));
      localDb.audit_logs = [
        ...(localDb.audit_logs || []),
        {
          id: createMockUuid(),
          actor_profile_id: actor?.id || null,
          action: 'member.profile.updated',
          entity_type: 'member_profile',
          entity_id: updated.id,
          branch_id: updated.branch_id ?? null,
          details: { changed_fields: changedFields, changes },
          created_at: nowIso
        }
      ];
      saveLocalDatabase(localDb);
      return { data: updated, error: null };
    }

    if (functionName === 'update_member_membership_status') {
      const profileId = args.p_profile_id;
      const nextStatusRaw = args.p_membership_status;
      const reasonRaw = args.p_reason;
      const effectiveDateRaw = args.p_effective_date;
      if (!profileId) {
        return { data: null, error: { code: '22023', message: 'A member ID is required.' } };
      }
      const nextStatus = String(nextStatusRaw || '').trim().toLowerCase();
      if (!['active', 'inactive', 'suspended', 'transferred', 'archived'].includes(nextStatus)) {
        return { data: null, error: { code: '22023', message: 'Invalid membership status.' } };
      }
      if (nextStatus === 'transferred') {
        return { data: null, error: { code: '42501', message: 'Member transfers must use the approved member transfer workflow.' } };
      }
      const reason = reasonRaw ? String(reasonRaw).trim() || null : null;
      if (reason && reason.length > 500) {
        return { data: null, error: { code: '22023', message: 'Membership status reason must not exceed 500 characters.' } };
      }
      const todayIso = new Date().toISOString().slice(0, 10);
      const effectiveDate = effectiveDateRaw ? String(effectiveDateRaw).trim() : todayIso;
      if (!isMockIsoDate(effectiveDate) || effectiveDate > todayIso) {
        return { data: null, error: { code: '22023', message: 'Effective date cannot be in the future.' } };
      }
      const existing = (localDb.profiles || []).find((p: any) => p.id === profileId);
      if (!existing) {
        return { data: null, error: { code: '23503', message: 'Member directory record not found.' } };
      }
      if (!actorHasProfilePermission('manage_members', existing.branch_id ?? null)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to manage membership lifecycle in this branch.' } };
      }
      const previousStatus = existing.membership_status || 'active';
      const previousRecordStatus = existing.record_status || (previousStatus === 'archived' ? 'archived' : 'active');
      if (previousStatus === nextStatus) {
        return { data: null, error: { code: '22023', message: `Member is already in the ${nextStatus} membership status.` } };
      }
      if (previousStatus === 'archived') {
        if (nextStatus !== 'active' && nextStatus !== 'inactive') {
          return { data: null, error: { code: '22023', message: 'Archived membership records must be restored to active or inactive before other transitions.' } };
        }
        if (!reason) {
          return { data: null, error: { code: '22023', message: 'A reason is required when restoring an archived membership record.' } };
        }
        const restoreContactErr = assertMockUniqueContacts(existing.email || null, existing.phone || null, profileId);
        if (restoreContactErr) return { data: null, error: restoreContactErr };
      } else if (previousStatus === 'transferred') {
        if (!['active', 'inactive', 'archived'].includes(nextStatus)) {
          return { data: null, error: { code: '22023', message: 'Transferred members must be restored to active or inactive before suspension.' } };
        }
      }
      if ((nextStatus === 'suspended' || nextStatus === 'archived') && !reason) {
        return { data: null, error: { code: '22023', message: 'A reason is required when suspending or archiving a membership record.' } };
      }

      const nextRecordStatus = nextStatus === 'archived' ? 'archived' : 'active';
      const nowIso = new Date().toISOString();
      const updated = sanitizeProfileRecord({
        ...existing,
        membership_status: nextStatus,
        record_status: nextRecordStatus,
        updated_at: nowIso
      });
      const auditAction =
        nextStatus === 'archived'
          ? 'member.membership_status.archived'
          : previousStatus === 'archived'
          ? 'member.membership_status.restored'
          : 'member.membership_status.updated';
      localDb.profiles = (localDb.profiles || []).map((p: any) => (p.id === profileId ? updated : p));
      localDb.audit_logs = [
        ...(localDb.audit_logs || []),
        {
          id: createMockUuid(),
          actor_profile_id: actor?.id || null,
          action: auditAction,
          entity_type: 'member_profile',
          entity_id: updated.id,
          branch_id: updated.branch_id ?? null,
          details: {
            previous_status: previousStatus,
            new_status: updated.membership_status,
            previous_record_status: previousRecordStatus,
            new_record_status: nextRecordStatus,
            reason,
            effective_date: effectiveDate,
            portal_access_status_preserved: updated.portal_access_status
          },
          created_at: nowIso
        }
      ];
      saveLocalDatabase(localDb);
      return { data: updated, error: null };
    }

    if (functionName === 'update_self_profile') {
      const payload = args.p_member;
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { data: null, error: { code: '22023', message: 'Profile updates must be provided as a JSON object.' } };
      }
      const allowedSelfKeys = new Set([
        'first_name', 'last_name', 'phone', 'gender', 'avatar_url',
        'date_of_birth', 'marital_status', 'marriage_date'
      ]);
      if (Object.keys(payload).some(k => !allowedSelfKeys.has(k))) {
        return {
          data: null,
          error: {
            code: '42501',
            message: 'Self-service profile updates cannot modify membership, milestone, branch, role, or portal authentication fields.'
          }
        };
      }
      const candidate = { ...actor, ...payload };
      candidate.first_name = String(candidate.first_name || '').trim();
      candidate.last_name = String(candidate.last_name || '').trim();
      candidate.phone = candidate.phone ? String(candidate.phone).trim() || null : null;
      candidate.avatar_url = candidate.avatar_url ? String(candidate.avatar_url).trim() || null : null;
      if (!candidate.first_name || !candidate.last_name || candidate.first_name.length > 120 || candidate.last_name.length > 120) {
        return { data: null, error: { code: '22023', message: 'First name and last name are required and must not exceed 120 characters.' } };
      }
      if (candidate.gender != null && !['male', 'female', 'other'].includes(candidate.gender)) {
        return { data: null, error: { code: '22023', message: 'Invalid gender value.' } };
      }
      if (candidate.marital_status != null && !['Single', 'Married', 'Widowed', 'Divorced'].includes(candidate.marital_status)) {
        return { data: null, error: { code: '22023', message: 'Invalid marital status.' } };
      }
      if (candidate.date_of_birth != null && candidate.date_of_birth > new Date().toISOString().slice(0, 10)) {
        return { data: null, error: { code: '22023', message: 'Date of birth cannot be in the future.' } };
      }
      if (candidate.marital_status !== 'Married') {
        candidate.marriage_date = null;
      }
      const contactErr = assertMockUniqueContacts(null, candidate.phone, actor.id);
      if (contactErr) return { data: null, error: contactErr };

      const updated = sanitizeProfileRecord({
        ...actor,
        first_name: candidate.first_name,
        last_name: candidate.last_name,
        phone: candidate.phone,
        gender: candidate.gender ?? null,
        avatar_url: candidate.avatar_url ?? null,
        date_of_birth: candidate.date_of_birth ?? null,
        marital_status: candidate.marital_status ?? null,
        marriage_date: candidate.marriage_date ?? null,
        updated_at: new Date().toISOString()
      });
      localDb.profiles = (localDb.profiles || []).map((p: any) => (p.id === actor.id ? updated : p));
      saveLocalDatabase(localDb);
      return { data: updated, error: null };
    }

    if (functionName === 'search_member_directory') {
      const {
        p_search = null,
        p_membership_status = null,
        p_portal_access = null,
        p_branch_id = null,
        p_district_id = null,
        p_standalone_only = false,
        p_baptism_filter = null,
        p_role_id = null,
        p_role_name = null,
        p_show_archived = false,
        p_limit = 25,
        p_offset = 0
      } = args;
      const limit = Math.min(Math.max(Number(p_limit ?? 25), 1), 100);
      const offset = Math.max(Number(p_offset ?? 0), 0);
      const membershipFilter = p_membership_status && p_membership_status !== 'all' ? String(p_membership_status).trim() : null;
      const portalFilter = p_portal_access && p_portal_access !== 'all' ? String(p_portal_access).trim() : null;
      const baptismFilter = p_baptism_filter && p_baptism_filter !== 'all' ? String(p_baptism_filter).trim() : null;
      const roleNameFilter = p_role_name && p_role_name !== 'all' ? String(p_role_name).trim() : null;
      const searchLower = p_search ? String(p_search).trim().toLowerCase() : '';
      const branchesById = new Map<string, any>((localDb.church_branches || []).map((b: any) => [b.id, b]));

      const nowTsForActor = Date.now();
      const isSuperAdmin = (localDb.profile_role_assignments || []).some((assignment: any) => {
        if (assignment.profile_id !== actor.id || !assignment.is_active) return false;
        if (assignment.assigned_at && new Date(assignment.assigned_at).getTime() > nowTsForActor) return false;
        if (assignment.expires_at && new Date(assignment.expires_at).getTime() <= nowTsForActor) return false;
        if (assignment.scope_type !== 'church' || assignment.branch_id != null || assignment.district_id != null) {
          return false;
        }
        const role = (localDb.roles || []).find((r: any) => r.id === assignment.role_id && r.is_active);
        return role?.name === 'super_admin';
      });
      const actorBranchId = actor.branch_id ?? null;
      const hasChurchMemberScope =
        isSuperAdmin ||
        actorHasProfilePermission('view_members', null) ||
        actorHasProfilePermission('manage_members', null);
      const actorCanManageProfileRow = (p: any) =>
        hasChurchMemberScope ||
        Boolean(
          p.branch_id &&
          (actorHasProfilePermission('view_members', p.branch_id) ||
            actorHasProfilePermission('manage_members', p.branch_id))
        );

      const visible = (localDb.profiles || [])
        .filter((p: any) => {
          if (hasChurchMemberScope) return true;
          if (p.id === actor.id) return true;
          if (actorCanManageProfileRow(p)) return true;
          return (
            actorBranchId !== null &&
            p.branch_id === actorBranchId &&
            (p.record_status || 'active') === 'active' &&
            (p.membership_status || 'active') !== 'archived'
          );
        })
        .map((p: any) => {
          const branch = p.branch_id ? branchesById.get(p.branch_id) : null;
          return {
            ...p,
            district_id: branch?.district_id ?? null,
            can_manage_row: actorCanManageProfileRow(p),
            resolved_primary_role: resolveMockPrimaryRole(p.id)
          };
        });

      const activeVisible = visible.filter((p: any) => (p.record_status || 'active') === 'active' && (p.membership_status || 'active') !== 'archived');
      const visibleTotal = activeVisible.length;
      const portalEnabledTotal = activeVisible.filter((p: any) => Boolean(p.auth_user_id)).length;
      const baptizedTotal = activeVisible.filter((p: any) => Boolean(p.is_baptized)).length;

      const filtered = visible
        .filter((v: any) => {
          const isArchived = (v.membership_status || 'active') === 'archived' || v.record_status === 'archived';
          if (p_show_archived || membershipFilter === 'archived') {
            if (!v.can_manage_row || !isArchived) return false;
          } else if (isArchived) {
            return false;
          }
          if (membershipFilter && membershipFilter !== 'archived' && (v.membership_status || 'active') !== membershipFilter) {
            return false;
          }
          const portalStatus = v.portal_access_status || (v.auth_user_id ? (v.status === 'suspended' ? 'suspended' : 'active') : 'not_invited');
          if (portalFilter) {
            if (portalFilter === 'enabled' && !v.auth_user_id) return false;
            if (portalFilter === 'disabled' && v.auth_user_id) return false;
            if (['not_invited', 'invited', 'active', 'suspended'].includes(portalFilter) && portalStatus !== portalFilter) return false;
          }
          if (p_branch_id && v.branch_id !== p_branch_id) return false;
          if (p_district_id && v.district_id !== p_district_id) return false;
          if (p_standalone_only && !(v.branch_id && !v.district_id)) return false;
          if (baptismFilter === 'baptized' && !v.is_baptized) return false;
          if (baptismFilter === 'unbaptized' && v.is_baptized) return false;
          if (p_role_id) {
            const nowTs = Date.now();
            const hasRoleId = (localDb.profile_role_assignments || []).some((a: any) =>
              a.profile_id === v.id &&
              a.role_id === p_role_id &&
              a.is_active &&
              (!a.assigned_at || new Date(a.assigned_at).getTime() <= nowTs) &&
              (!a.expires_at || new Date(a.expires_at).getTime() > nowTs) &&
              (localDb.roles || []).some((r: any) => r.id === a.role_id && r.is_active)
            );
            if (!hasRoleId) return false;
          }
          if (roleNameFilter) {
            const nowTs = Date.now();
            const hasRoleName = v.resolved_primary_role === roleNameFilter ||
              (localDb.profile_role_assignments || []).some((a: any) => {
                if (a.profile_id !== v.id || !a.is_active) return false;
                if (a.assigned_at && new Date(a.assigned_at).getTime() > nowTs) return false;
                if (a.expires_at && new Date(a.expires_at).getTime() <= nowTs) return false;
                const r = (localDb.roles || []).find((role: any) => role.id === a.role_id && role.is_active);
                return r?.name === roleNameFilter;
              });
            if (!hasRoleName) return false;
          }
          if (searchLower) {
            const fullName = `${v.first_name || ''} ${v.last_name || ''}`.toLowerCase();
            const emailStr = String(v.email || '').toLowerCase();
            const phoneStr = String(v.phone || '').toLowerCase();
            if (!fullName.includes(searchLower) && !emailStr.includes(searchLower) && !phoneStr.includes(searchLower)) {
              return false;
            }
          }
          return true;
        })
        .sort((a: any, b: any) => {
          const fnCmp = String(a.first_name || '').toLowerCase().localeCompare(String(b.first_name || '').toLowerCase());
          if (fnCmp !== 0) return fnCmp;
          const lnCmp = String(a.last_name || '').toLowerCase().localeCompare(String(b.last_name || '').toLowerCase());
          if (lnCmp !== 0) return lnCmp;
          return String(a.id || '').localeCompare(String(b.id || ''));
        });

      const paged = filtered.slice(offset, offset + limit).map(({ district_id: _d, can_manage_row, resolved_primary_role, ...row }: any) => {
        if (!can_manage_row && row.id !== actor.id) {
          return {
            ...row,
            date_of_birth: null,
            marital_status: null,
            marriage_date: null,
            primary_role: resolved_primary_role
          };
        }
        return {
          ...row,
          primary_role: resolved_primary_role
        };
      });

      return {
        data: {
          items: paged,
          total_count: filtered.length,
          visible_total: visibleTotal,
          portal_enabled_total: portalEnabledTotal,
          baptized_total: baptizedTotal,
          limit,
          offset
        },
        error: null
      };
    }

    if (functionName === 'authorize_member_portal_action') {
      const profileId = args.p_profile_id;
      const action = args.p_action;
      const rawEmail = args.p_email;
      if (!profileId || !['invite', 'resend', 'activate', 'suspend', 'revoke'].includes(action)) {
        return { data: null, error: { code: '22023', message: 'A member and supported portal action are required.' } };
      }
      const target = (localDb.profiles || []).find((p: any) => p.id === profileId);
      if (!target || target.record_status === 'archived' || target.membership_status === 'archived' || !target.branch_id) {
        return { data: null, error: { code: '23503', message: 'The active member directory record was not found.' } };
      }
      if (!actorHasProfilePermission('manage_members', target.branch_id)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to manage portal access for this member.' } };
      }
      const targetStatus = target.portal_access_status || (target.auth_user_id ? 'active' : 'not_invited');
      let resolvedEmail = target.email ? String(target.email).trim().toLowerCase() : null;

      if (action === 'invite') {
        if (target.auth_user_id) {
          if (['invited', 'active', 'suspended'].includes(targetStatus)) {
            return {
              data: {
                already_done: true,
                action,
                profile_id: target.id,
                auth_user_id: target.auth_user_id,
                portal_access_status: targetStatus
              },
              error: null
            };
          }
          return { data: null, error: { code: '23505', message: 'This member is already linked to a portal account.' } };
        }
        if (targetStatus !== 'not_invited') {
          return { data: null, error: { code: '22023', message: 'The member portal state must be reset before a new invitation.' } };
        }
        const cleanEmail = rawEmail ? String(rawEmail).trim().toLowerCase() : '';
        if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
          return { data: null, error: { code: '22023', message: 'A valid email address is required to invite this member.' } };
        }
        const contactErr = assertMockUniqueContacts(cleanEmail, null, profileId);
        if (contactErr) return { data: null, error: contactErr };
        resolvedEmail = cleanEmail;
      } else if (action === 'resend') {
        if (!target.auth_user_id) {
          return { data: null, error: { code: '23503', message: 'This member has no linked portal invitation to resend.' } };
        }
        if (targetStatus !== 'invited') {
          return { data: null, error: { code: '22023', message: 'Only a pending portal invitation can be resent.' } };
        }
        const cleanEmail = rawEmail && String(rawEmail).trim()
          ? String(rawEmail).trim().toLowerCase()
          : (resolvedEmail || '');
        if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
          return { data: null, error: { code: '22023', message: 'A valid email address is required to resend this invitation.' } };
        }
        if (cleanEmail !== (resolvedEmail || '')) {
          const contactErr = assertMockUniqueContacts(cleanEmail, null, profileId);
          if (contactErr) return { data: null, error: contactErr };
        }
        resolvedEmail = cleanEmail;
      } else if (action === 'activate') {
        if (!target.auth_user_id) {
          return { data: null, error: { code: '23503', message: 'This member has no linked portal account to activate.' } };
        }
        if (targetStatus === 'active') {
          return {
            data: {
              already_done: true,
              action,
              profile_id: target.id,
              auth_user_id: target.auth_user_id,
              portal_access_status: targetStatus
            },
            error: null
          };
        }
        if (targetStatus !== 'suspended') {
          return { data: null, error: { code: '22023', message: 'Only a suspended portal account can be reactivated.' } };
        }
      } else if (action === 'suspend') {
        if (!target.auth_user_id) {
          return { data: null, error: { code: '23503', message: 'This member has no linked portal account to suspend.' } };
        }
        if (!['invited', 'active', 'suspended'].includes(targetStatus)) {
          return { data: null, error: { code: '22023', message: 'This portal account cannot be suspended from its current state.' } };
        }
      } else if (action === 'revoke') {
        if (!target.auth_user_id) {
          if (targetStatus === 'not_invited') {
            return {
              data: {
                already_done: true,
                action,
                profile_id: target.id,
                auth_user_id: null,
                portal_access_status: targetStatus
              },
              error: null
            };
          }
          if (!['invited', 'suspended'].includes(targetStatus)) {
            return { data: null, error: { code: '22023', message: 'The member portal link is inconsistent and requires review.' } };
          }
        }
      }

      return {
        data: {
          already_done: false,
          action,
          actor_profile_id: actor.id,
          profile_id: target.id,
          auth_user_id: target.auth_user_id || null,
          branch_id: target.branch_id,
          email: resolvedEmail,
          first_name: target.first_name,
          last_name: target.last_name,
          portal_access_status: targetStatus
        },
        error: null
      };
    }

    if (functionName === 'save_public_website_cms') {
      if (!isSuperAdminActor()) {
        return {
          data: null,
          error: { code: '42501', message: 'Only church-wide Super Admins can update public website content.' }
        };
      }
      const pContent = args.p_content;
      if (!pContent || typeof pContent !== 'object' || Array.isArray(pContent)) {
        return { data: null, error: { code: '22023', message: 'Website CMS payload must be a JSON object.' } };
      }
      const serialized = JSON.stringify(pContent);
      if (serialized.length > 3_500_000) {
        return { data: null, error: { code: '22023', message: 'Website CMS content exceeds maximum allowed size.' } };
      }
      const now = new Date().toISOString();
      const existingRows = Array.isArray(localDb.public_website_cms) ? localDb.public_website_cms : [];
      const existing = existingRows.find((r: any) => r.id === 1);
      const nextRow = {
        id: 1,
        content: pContent,
        updated_by_profile_id: actor.id,
        created_at: existing?.created_at || now,
        updated_at: now
      };
      localDb.public_website_cms = [
        ...existingRows.filter((r: any) => r.id !== 1),
        nextRow
      ];
      saveLocalDatabase(localDb);
      return { data: nextRow, error: null };
    }

    if (functionName === 'save_public_website_leader') {
      if (!isSuperAdminActor()) {
        return {
          data: null,
          error: { code: '42501', message: 'Only church-wide Super Admins can manage public leadership profiles.' }
        };
      }
      const fullName = String(args.p_full_name || '').trim();
      const roleTitle = String(args.p_role_title || '').trim();
      const ministryFocus = String(args.p_ministry_focus || '').trim();
      const bio = String(args.p_bio || '').trim();
      const rawPortraitUrl = args.p_portrait_url === null || args.p_portrait_url === undefined
        ? ''
        : String(args.p_portrait_url).trim();
      const crestKind = args.p_crest_kind === null || args.p_crest_kind === undefined
        ? null
        : String(args.p_crest_kind).trim() || null;
      const actionLabel = String(args.p_action_label || '').trim() || 'Connect with Ministry';
      const actionTo = String(args.p_action_to || '').trim() || '/contact';
      const sortOrder = Number.isFinite(Number(args.p_sort_order)) ? Number(args.p_sort_order) : 0;
      const isPublished = args.p_is_published !== false;

      if (!fullName || fullName.length > 120 || !roleTitle || roleTitle.length > 120) {
        return {
          data: null,
          error: { code: '22023', message: 'Leader full name and role title are required (up to 120 characters).' }
        };
      }
      if (ministryFocus.length > 180 || bio.length > 8000 || actionLabel.length > 80) {
        return {
          data: null,
          error: { code: '22023', message: 'Leader profile field exceeds maximum length.' }
        };
      }
      if (crestKind !== null && crestKind !== 'presbytery' && crestKind !== 'council') {
        return { data: null, error: { code: '22023', message: 'Invalid leader crest kind.' } };
      }
      if (
        actionTo.length > 300 ||
        !(
          (actionTo.startsWith('/') && !actionTo.startsWith('//')) ||
          /^(https?:\/\/|mailto:|tel:)/i.test(actionTo)
        )
      ) {
        return {
          data: null,
          error: { code: '22023', message: 'Action link must be an internal path (/...), https:// URL, or mailto: address.' }
        };
      }
      if (rawPortraitUrl) {
        const isUrlOrPath = rawPortraitUrl.length <= 2048 && (/^https?:\/\//i.test(rawPortraitUrl) || rawPortraitUrl.startsWith('/'));
        const isAllowedDataUrl =
          rawPortraitUrl.length <= 1_400_000 &&
          /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/i.test(rawPortraitUrl);
        if (!isUrlOrPath && !isAllowedDataUrl) {
          return {
            data: null,
            error: { code: '22023', message: 'Portrait image must be a valid URL or uploaded JPG, PNG, WEBP, or GIF image.' }
          };
        }
      }

      const now = new Date().toISOString();
      const leadersList = Array.isArray(localDb.public_website_leaders) ? [...localDb.public_website_leaders] : [];
      const requestedId = args.p_leader_id ? String(args.p_leader_id).trim() : '';

      if (!requestedId) {
        const created = {
          id: createMockUuid(),
          full_name: fullName,
          role_title: roleTitle,
          ministry_focus: ministryFocus,
          bio,
          portrait_url: rawPortraitUrl || null,
          crest_kind: crestKind,
          action_label: actionLabel,
          action_to: actionTo,
          sort_order: sortOrder,
          is_published: isPublished,
          created_at: now,
          updated_at: now
        };
        localDb.public_website_leaders = [...leadersList, created];
        saveLocalDatabase(localDb);
        return { data: created, error: null };
      }

      const existingIdx = leadersList.findIndex((item: any) => item.id === requestedId);
      if (existingIdx < 0) {
        return {
          data: null,
          error: { code: 'P0002', message: 'The selected leader profile could not be found.' }
        };
      }
      const updated = {
        ...leadersList[existingIdx],
        full_name: fullName,
        role_title: roleTitle,
        ministry_focus: ministryFocus,
        bio,
        portrait_url: rawPortraitUrl || null,
        crest_kind: crestKind,
        action_label: actionLabel,
        action_to: actionTo,
        sort_order: Number.isFinite(Number(args.p_sort_order)) ? Number(args.p_sort_order) : leadersList[existingIdx].sort_order,
        is_published: isPublished,
        updated_at: now
      };
      leadersList[existingIdx] = updated;
      localDb.public_website_leaders = leadersList;
      saveLocalDatabase(localDb);
      return { data: updated, error: null };
    }

    if (functionName === 'delete_public_website_leader') {
      if (!isSuperAdminActor()) {
        return {
          data: null,
          error: { code: '42501', message: 'Only church-wide Super Admins can delete public leadership profiles.' }
        };
      }
      const targetId = args.p_leader_id ? String(args.p_leader_id).trim() : '';
      const leadersList = Array.isArray(localDb.public_website_leaders) ? localDb.public_website_leaders : [];
      const nextList = leadersList.filter((item: any) => item.id !== targetId);
      const deleted = nextList.length !== leadersList.length;
      if (deleted) {
        localDb.public_website_leaders = nextList;
        saveLocalDatabase(localDb);
      }
      return { data: deleted, error: null };
    }

    if (functionName === 'save_branch_service_schedule') {
      const branchId = String(args.p_branch_id || '').trim();
      const scheduleId = args.p_schedule_id ? String(args.p_schedule_id).trim() : null;
      const title = String(args.p_title || '').trim();
      const serviceType = String(args.p_service_type || '').trim();
      const dayOfWeek = Number(args.p_day_of_week);
      const startTime = String(args.p_start_time || '').trim();
      const endTime = args.p_end_time ? String(args.p_end_time).trim() : null;
      const timezone = String(args.p_timezone || 'Africa/Freetown').trim();
      const description = args.p_description ? String(args.p_description).trim() || null : null;
      const isPublic = Boolean(args.p_is_public);

      const branch = (localDb.church_branches || []).find((b: any) => b.id === branchId);
      if (!branch) {
        return { data: null, error: { code: '23503', message: 'The selected branch does not exist.' } };
      }

      const hasChurchBranchPerm = actorBranchAssignments.some((a: any) => a.scope_type === 'church');
      if (!branch.district_id) {
        if (!hasChurchBranchPerm) {
          return { data: null, error: { code: '42501', message: 'Church-wide manage_branches permission is required for this standalone branch.' } };
        }
      } else if (!actorCanManageScopeWith(actorBranchAssignments, 'branch', branch.id, branch.district_id)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to manage schedules for this branch.' } };
      }

      const validTypes = ['sunday_service', 'midweek_service', 'prayer_meeting', 'bible_study', 'other'];
      if (
        !title ||
        title.length > 120 ||
        !validTypes.includes(serviceType) ||
        !Number.isInteger(dayOfWeek) ||
        dayOfWeek < 0 ||
        dayOfWeek > 6 ||
        !startTime ||
        !timezone ||
        timezone.length > 80 ||
        (endTime && endTime <= startTime)
      ) {
        return { data: null, error: { code: '22023', message: 'Service schedule details are invalid.' } };
      }

      const schedules = Array.isArray(localDb.branch_service_schedules) ? [...localDb.branch_service_schedules] : [];

      if (!scheduleId) {
        const created: BranchServiceSchedule = {
          id: createMockUuid(),
          branch_id: branchId,
          title,
          service_type: serviceType as BranchServiceSchedule['service_type'],
          day_of_week: dayOfWeek,
          start_time: startTime.length === 5 ? `${startTime}:00` : startTime,
          end_time: endTime ? (endTime.length === 5 ? `${endTime}:00` : endTime) : null,
          timezone,
          description,
          is_active: true,
          is_public: isPublic
        };
        localDb.branch_service_schedules = [...schedules, created];
        saveLocalDatabase(localDb);
        return { data: created, error: null };
      }

      const existingIdx = schedules.findIndex((s: any) => s.id === scheduleId && s.branch_id === branchId);
      if (existingIdx < 0) {
        return { data: null, error: { code: '42501', message: 'The schedule does not belong to the selected branch.' } };
      }
      const updated: BranchServiceSchedule = {
        ...schedules[existingIdx],
        title,
        service_type: serviceType as BranchServiceSchedule['service_type'],
        day_of_week: dayOfWeek,
        start_time: startTime.length === 5 ? `${startTime}:00` : startTime,
        end_time: endTime ? (endTime.length === 5 ? `${endTime}:00` : endTime) : null,
        timezone,
        description,
        is_active: true,
        is_public: isPublic
      };
      schedules[existingIdx] = updated;
      localDb.branch_service_schedules = schedules;
      saveLocalDatabase(localDb);
      return { data: updated, error: null };
    }

    if (functionName === 'deactivate_branch_service_schedule') {
      const scheduleId = String(args.p_schedule_id || '').trim();
      const schedules = Array.isArray(localDb.branch_service_schedules) ? [...localDb.branch_service_schedules] : [];
      const existingIdx = schedules.findIndex((s: any) => s.id === scheduleId);
      if (existingIdx < 0) {
        return { data: false, error: null };
      }
      const existing = schedules[existingIdx];
      const branch = (localDb.church_branches || []).find((b: any) => b.id === existing.branch_id);
      if (!branch) {
        return { data: false, error: { code: '23503', message: 'The selected branch does not exist.' } };
      }

      const hasChurchBranchPerm = actorBranchAssignments.some((a: any) => a.scope_type === 'church');
      if (!branch.district_id) {
        if (!hasChurchBranchPerm) {
          return { data: null, error: { code: '42501', message: 'Church-wide manage_branches permission is required.' } };
        }
      } else if (!actorCanManageScopeWith(actorBranchAssignments, 'branch', branch.id, branch.district_id)) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to manage schedules for this branch.' } };
      }

      schedules[existingIdx] = {
        ...existing,
        is_active: false,
        is_public: false,
        updated_at: new Date().toISOString()
      };
      localDb.branch_service_schedules = schedules;
      saveLocalDatabase(localDb);
      return { data: true, error: null };
    }

    const targetHasScopedContactPermission = (
      profileId: string,
      permissionKeys: string[],
      branchId: string | null
    ) => {
      const target = (localDb.profiles || []).find((p: any) => p.id === profileId);
      if (
        !target ||
        (target.portal_access_status && target.portal_access_status !== 'active') ||
        target.record_status === 'archived' ||
        target.membership_status === 'archived'
      ) {
        return false;
      }
      const nowTs = Date.now();
      const branch = branchId ? (localDb.church_branches || []).find((b: any) => b.id === branchId) : null;
      return (localDb.profile_role_assignments || []).some((a: any) => {
        if (a.profile_id !== profileId || !a.is_active) return false;
        if (a.assigned_at && new Date(a.assigned_at).getTime() > nowTs) return false;
        if (a.expires_at && new Date(a.expires_at).getTime() <= nowTs) return false;
        const role = (localDb.roles || []).find((r: any) => r.id === a.role_id && r.is_active);
        if (!role) return false;
        if (role.name === 'super_admin' && a.scope_type === 'church') return true;
        const hasPerm = (localDb.role_permissions || []).some(
          (rp: any) =>
            rp.role_id === role.id &&
            (localDb.permissions || []).some((p: any) => p.id === rp.permission_id && permissionKeys.includes(p.key))
        );
        if (!hasPerm) return false;
        if (a.scope_type === 'church') return true;
        if (branchId && a.scope_type === 'branch' && a.branch_id === branchId) return true;
        if (branch?.district_id && a.scope_type === 'district' && a.district_id === branch.district_id) return true;
        return false;
      });
    };

    if (functionName === 'list_public_contact_inquiries') {
      const pastoralAssignments = getActorAssignmentsForPermission('view_private_prayer_requests');
      const readAssignments = [
        ...getActorAssignmentsForPermission('manage_branches'),
        ...getActorAssignmentsForPermission('manage_members'),
        ...getActorAssignmentsForPermission('view_members'),
        ...pastoralAssignments
      ];
      if (!isSuperAdminActor() && readAssignments.length === 0) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to view church contact enquiries.' } };
      }

      const filterStatus = args?.p_status ? String(args.p_status).trim().toLowerCase() : null;
      const filterBranchId = args?.p_branch_id ? String(args.p_branch_id).trim() : null;
      const filterCategory = args?.p_category ? String(args.p_category).trim().toLowerCase() : null;

      const statusPriority: Record<string, number> = {
        new: 0,
        in_progress: 1,
        responded: 2,
        archived: 3
      };

      const branchesById = new Map<string, any>((localDb.church_branches || []).map((b: any) => [b.id, b]));
      const profilesById = new Map<string, any>((localDb.profiles || []).map((p: any) => [p.id, p]));

      const canViewInquiry = (item: PublicContactInquiry) => {
        if (isSuperAdminActor()) return true;
        if (item.assigned_to_profile_id === actor.id) return true;
        const isConfidential =
          item.confidentiality_tier === 'pastoral_confidential' ||
          item.category === 'prayer' ||
          item.category === 'pastoral_care';
        const effectiveAssignments = isConfidential ? pastoralAssignments : readAssignments;
        if (!item.branch_id) {
          return effectiveAssignments.some((a: any) => a.scope_type === 'church');
        }
        const branch = branchesById.get(item.branch_id);
        return actorCanManageScopeWith(effectiveAssignments, 'branch', item.branch_id, branch?.district_id ?? null);
      };

      const rows = (localDb.public_contact_inquiries || [])
        .filter((item: PublicContactInquiry) => {
          if (!canViewInquiry(item)) return false;
          if (filterStatus && item.status !== filterStatus) return false;
          if (filterBranchId && item.branch_id !== filterBranchId) return false;
          if (filterCategory && item.category !== filterCategory) return false;
          return true;
        })
        .map((item: PublicContactInquiry) => {
          const branch = item.branch_id ? branchesById.get(item.branch_id) : null;
          const assignee = item.assigned_to_profile_id ? profilesById.get(item.assigned_to_profile_id) : null;
          const responder = item.responded_by_profile_id ? profilesById.get(item.responded_by_profile_id) : null;
          const confidentialityTier =
            item.confidentiality_tier ||
            (item.category === 'prayer' || item.category === 'pastoral_care' ? 'pastoral_confidential' : 'standard');
          return {
            ...item,
            confidentiality_tier: confidentialityTier,
            branch_name: branch?.name || item.branch_name || null,
            assigned_to_name: assignee
              ? `${assignee.first_name || ''} ${assignee.last_name || ''}`.trim() || item.assigned_to_name || null
              : item.assigned_to_name || null,
            responded_by_name: responder
              ? `${responder.first_name || ''} ${responder.last_name || ''}`.trim() || item.responded_by_name || null
              : item.responded_by_name || null
          };
        })
        .sort((a: PublicContactInquiry, b: PublicContactInquiry) => {
          const prio = (statusPriority[a.status] ?? 9) - (statusPriority[b.status] ?? 9);
          if (prio !== 0) return prio;
          return String(b.created_at || '').localeCompare(String(a.created_at || ''));
        });

      return { data: rows, error: null };
    }

    if (functionName === 'update_public_contact_inquiry') {
      const inquiryId = String(args?.p_inquiry_id || '').trim();
      const inquiries: PublicContactInquiry[] = Array.isArray(localDb.public_contact_inquiries)
        ? [...localDb.public_contact_inquiries]
        : [];
      const existingIdx = inquiries.findIndex(item => item.id === inquiryId);
      if (existingIdx < 0) {
        return { data: null, error: { code: '23503', message: 'This contact enquiry could not be found.' } };
      }

      const existing = inquiries[existingIdx];
      const isConfidential =
        existing.confidentiality_tier === 'pastoral_confidential' ||
        existing.category === 'prayer' ||
        existing.category === 'pastoral_care';
      const pastoralAssignments = getActorAssignmentsForPermission('view_private_prayer_requests');
      const manageAssignments = [
        ...pastoralAssignments,
        ...getActorAssignmentsForPermission('manage_branches'),
        ...getActorAssignmentsForPermission('manage_members')
      ];
      const branch = existing.branch_id
        ? (localDb.church_branches || []).find((b: any) => b.id === existing.branch_id)
        : null;

      const canManagePastoral =
        isSuperAdminActor() ||
        (!existing.branch_id
          ? pastoralAssignments.some((a: any) => a.scope_type === 'church')
          : actorCanManageScopeWith(pastoralAssignments, 'branch', existing.branch_id, branch?.district_id ?? null));

      const canManageStandard =
        canManagePastoral ||
        (!existing.branch_id
          ? manageAssignments.some((a: any) => a.scope_type === 'church')
          : actorCanManageScopeWith(manageAssignments, 'branch', existing.branch_id, branch?.district_id ?? null));

      if (isConfidential) {
        if (!canManagePastoral && existing.assigned_to_profile_id !== actor.id) {
          return {
            data: null,
            error: {
              code: '42501',
              message: 'Confidential pastoral and prayer enquiries can only be stewarded by authorized pastoral leaders.'
            }
          };
        }
      } else if (!canManageStandard && existing.assigned_to_profile_id !== actor.id) {
        return { data: null, error: { code: '42501', message: 'You do not have permission to update this contact enquiry.' } };
      }

      const nextStatus = args?.p_status ? String(args.p_status).trim().toLowerCase() : null;
      const validStatuses = ['new', 'in_progress', 'responded', 'archived'];
      if (nextStatus && !validStatuses.includes(nextStatus)) {
        return { data: null, error: { code: '22023', message: 'Invalid enquiry workflow status.' } };
      }

      const staffNotes =
        args?.p_staff_notes !== undefined && args?.p_staff_notes !== null
          ? String(args.p_staff_notes).trim() || null
          : existing.staff_notes ?? null;
      if (staffNotes && staffNotes.length > 2000) {
        return { data: null, error: { code: '22023', message: 'Internal staff notes cannot exceed 2000 characters.' } };
      }

      const responseSummary =
        args?.p_response_summary !== undefined && args?.p_response_summary !== null
          ? String(args.p_response_summary).trim() || null
          : existing.response_summary ?? null;
      if (responseSummary && responseSummary.length > 2000) {
        return { data: null, error: { code: '22023', message: 'Response summary cannot exceed 2000 characters.' } };
      }

      let assigneeId = existing.assigned_to_profile_id ?? null;
      if (args?.p_clear_assignee) {
        if (isConfidential && !canManagePastoral) {
          return {
            data: null,
            error: { code: '42501', message: 'Only authorized pastoral leaders can reassign confidential pastoral enquiries.' }
          };
        }
        if (!isConfidential && !canManageStandard) {
          return {
            data: null,
            error: { code: '42501', message: 'You do not have permission to reassign this contact enquiry.' }
          };
        }
        assigneeId = null;
      } else if (args?.p_assigned_to_profile_id) {
        if (isConfidential && !canManagePastoral) {
          return {
            data: null,
            error: { code: '42501', message: 'Only authorized pastoral leaders can assign confidential pastoral enquiries.' }
          };
        }
        if (!isConfidential && !canManageStandard) {
          return {
            data: null,
            error: { code: '42501', message: 'You do not have permission to assign this contact enquiry.' }
          };
        }
        const targetId = String(args.p_assigned_to_profile_id).trim();
        const eligible = isConfidential
          ? targetHasScopedContactPermission(targetId, ['view_private_prayer_requests'], existing.branch_id ?? null)
          : targetHasScopedContactPermission(
              targetId,
              ['manage_branches', 'manage_members', 'view_members', 'view_private_prayer_requests'],
              existing.branch_id ?? null
            );
        if (!eligible) {
          return {
            data: null,
            error: {
              code: '22023',
              message: isConfidential
                ? 'Confidential pastoral enquiries can only be assigned to an active pastor or Super Admin within scope.'
                : 'Selected assignee must have an active authorized church staff or pastoral role for this campus.'
            }
          };
        }
        assigneeId = targetId;
      }

      const effectiveStatus = (nextStatus || existing.status) as PublicContactInquiry['status'];
      const now = new Date().toISOString();
      const shouldSetResponded = effectiveStatus === 'responded' && !existing.responded_at;
      const assigneeProfile = assigneeId ? (localDb.profiles || []).find((p: any) => p.id === assigneeId) : null;
      const responderId = shouldSetResponded ? actor.id : (existing.responded_by_profile_id ?? null);
      const responderProfile = responderId ? (localDb.profiles || []).find((p: any) => p.id === responderId) : null;

      const updated: PublicContactInquiry = {
        ...existing,
        confidentiality_tier: isConfidential ? 'pastoral_confidential' : 'standard',
        status: effectiveStatus,
        branch_name: branch?.name || existing.branch_name || null,
        assigned_to_profile_id: assigneeId,
        assigned_to_name: assigneeProfile
          ? `${assigneeProfile.first_name || ''} ${assigneeProfile.last_name || ''}`.trim() || null
          : null,
        staff_notes: staffNotes,
        response_summary: responseSummary,
        responded_at: shouldSetResponded ? now : (existing.responded_at ?? null),
        responded_by_profile_id: responderId,
        responded_by_name: responderProfile
          ? `${responderProfile.first_name || ''} ${responderProfile.last_name || ''}`.trim() || null
          : null,
        updated_at: now
      };

      inquiries[existingIdx] = updated;
      localDb.public_contact_inquiries = inquiries;
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('church_contact_inquiries_updated'));
      return { data: updated, error: null };
    }

    if (functionName === 'delete_public_contact_inquiry') {
      const pastoralAssignments = getActorAssignmentsForPermission('view_private_prayer_requests');
      const canPastoralDelete =
        isSuperAdminActor() || pastoralAssignments.some((a: any) => a.scope_type === 'church');
      const manageAssignments = [
        ...pastoralAssignments,
        ...getActorAssignmentsForPermission('manage_branches'),
        ...getActorAssignmentsForPermission('manage_members')
      ];
      const canStandardDelete =
        canPastoralDelete || manageAssignments.some((a: any) => a.scope_type === 'church');
      if (!canStandardDelete) {
        return {
          data: null,
          error: { code: '42501', message: 'Church-wide administrative permission is required to delete contact enquiries.' }
        };
      }

      const inquiryId = String(args?.p_inquiry_id || '').trim();
      const inquiries = Array.isArray(localDb.public_contact_inquiries) ? localDb.public_contact_inquiries : [];
      const target = inquiries.find((item: any) => item.id === inquiryId);
      if (!target) {
        return { data: false, error: null };
      }
      const isConfidential =
        target.confidentiality_tier === 'pastoral_confidential' ||
        target.category === 'prayer' ||
        target.category === 'pastoral_care';
      if (isConfidential && !canPastoralDelete) {
        return {
          data: null,
          error: { code: '42501', message: 'Pastoral or Super Admin authorization is required to delete confidential pastoral enquiries.' }
        };
      }
      const nextList = inquiries.filter((item: any) => item.id !== inquiryId);
      localDb.public_contact_inquiries = nextList;
      saveLocalDatabase(localDb);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('church_contact_inquiries_updated'));
      return { data: true, error: null };
    }

    return { data: null, error: { message: `Mock RPC function not implemented: ${functionName}` } };
  },

  channel(channelName: string, _options?: any) {
    const channelListeners = channelMap.get(channelName) || [];
    channelMap.set(channelName, channelListeners);
    const presenceEntries: Record<string, any[]> = {
      viewer_1: [{ online_at: new Date().toISOString() }]
    };

    const channelObj = {
      on(eventType: string, optionsOrCallback: any, callback?: any) {
        const cb = callback || optionsOrCallback;
        channelListeners.push({ event: eventType, callback: cb, _channelObj: channelObj });
        return channelObj;
      },
      subscribe(callback?: (status: string) => void) {
        if (callback) callback('SUBSCRIBED');
        return channelObj;
      },
      async track(payload: any) {
        const key = payload?.profile_id || 'self';
        presenceEntries[key] = [payload || { online_at: new Date().toISOString() }];
        channelListeners.forEach(l => {
          if (l.event === 'presence') l.callback({ key });
        });
        return 'ok';
      },
      async untrack() {
        return 'ok';
      },
      presenceState() {
        return presenceEntries;
      }
    };
    return channelObj;
  },

  removeChannel(channelObj: any) {
    channelMap.forEach((listeners, key) => {
      const remaining = listeners.filter(l => l._channelObj !== channelObj);
      if (remaining.length === 0) {
        channelMap.delete(key);
      } else {
        channelMap.set(key, remaining);
      }
    });
    return true;
  },

  functions: {
    async invoke(functionName: string, options?: { body?: any }) {
      const body = options?.body || {};
      if (functionName === 'stream-admin') {
        if (body.action === 'regenerate_key') {
          const newKey = `sk_live_${Math.random().toString(36).slice(2, 10)}`;
          return { data: { streamKey: newKey }, error: null };
        }
        if (body.action === 'start_stream' || body.action === 'stop_stream') {
          return { data: { success: true }, error: null };
        }
        return { data: { streamKey: 'sk_live_faithconnect_883' }, error: null };
      }
      if (functionName === 'stream-playback-url') {
        return { data: { url: 'https://example.com/stream/index.m3u8' }, error: null };
      }
      if (functionName === 'livekit-stage-token') {
        const action = body.action || 'issue_token';
        if (action === 'sync_room') {
          const { data: syncAuth, error: syncAuthErr } = await mockSupabaseClient.rpc('authorize_livekit_room_sync', {
            p_stream_id: body.streamId
          });
          if (syncAuthErr) return { data: null, error: syncAuthErr };
          const { data: reconciled, error: reconcileErr } = await mockSupabaseClient.rpc('reconcile_livekit_room_state', {
            p_stream_id: body.streamId,
            p_room_exists: false,
            p_active_identities: [],
            p_recording_active: false,
            p_note: 'Synchronized stage grace windows in Supabase (LiveKit Cloud credentials not configured).'
          });
          if (reconcileErr) return { data: null, error: reconcileErr };
          return {
            data: {
              ok: true,
              enforcedOnLiveKit: false,
              roomName: syncAuth.room_name,
              reconciliation: reconciled
            },
            error: null
          };
        }
        if (action === 'revoke_participant' || action === 'close_room') {
          const { data: kickData, error: kickError } = await mockSupabaseClient.rpc('authorize_livekit_stage_kick', {
            p_stream_id: body.streamId,
            p_target_profile_id: action === 'revoke_participant' ? body.targetProfileId : null
          });
          if (kickError) return { data: null, error: kickError };
          return {
            data: {
              ok: true,
              enforcedOnLiveKit: false,
              scope: kickData.scope,
              roomName: kickData.room_name
            },
            error: null
          };
        }

        const { data: decision, error: decisionError } = await mockSupabaseClient.rpc('authorize_livekit_stage_token', {
          p_stream_id: body.streamId,
          p_requested_role: body.requestedRole || 'viewer'
        });
        if (decisionError) return { data: null, error: decisionError };
        return {
          data: {
            configured: false,
            streamId: decision.stream_id,
            roomName: decision.room_name,
            participantIdentity: decision.participant_identity,
            participantName: decision.participant_name,
            stageRole: decision.stage_role,
            requestType: decision.request_type ?? null,
            joinRequestId: decision.join_request_id ?? null,
            canPublish: Boolean(decision.can_publish),
            canPublishSources: decision.can_publish_sources || [],
            canSubscribe: Boolean(decision.can_subscribe),
            canPublishData: Boolean(decision.can_publish_data),
            roomAdmin: Boolean(decision.room_admin),
            ttlSeconds: Number(decision.ttl_seconds || 900),
            expiresAt: decision.expires_at,
            error:
              'LiveKit Cloud server credentials (LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET) are managed via Supabase Edge Function secrets for live multi-user WebRTC transport.'
          },
          error: null
        };
      }
      return { data: {}, error: null };
    }
  }
};

// Set to true so application knows data engine is fully active and ready
export const isMockConfigured = true;

function createDefaultMockCurrencies() {
  return [
    { code: 'SLE', name: 'Sierra Leonean Leone', symbol: 'Le', minor_units: 2, is_active: true },
    { code: 'USD', name: 'US Dollar', symbol: '$', minor_units: 2, is_active: true },
    { code: 'GBP', name: 'British Pound Sterling', symbol: '£', minor_units: 2, is_active: true },
    { code: 'EUR', name: 'Euro', symbol: '€', minor_units: 2, is_active: true },
    { code: 'GHS', name: 'Ghanaian Cedi', symbol: 'GH₵', minor_units: 2, is_active: true },
    { code: 'NGN', name: 'Nigerian Naira', symbol: '₦', minor_units: 2, is_active: true },
    { code: 'LRD', name: 'Liberian Dollar', symbol: 'L$', minor_units: 2, is_active: true },
    { code: 'GMD', name: 'Gambian Dalasi', symbol: 'D', minor_units: 2, is_active: true },
    { code: 'XOF', name: 'West African CFA Franc', symbol: 'CFA', minor_units: 0, is_active: true },
    { code: 'KES', name: 'Kenyan Shilling', symbol: 'KSh', minor_units: 2, is_active: true },
    { code: 'ZAR', name: 'South African Rand', symbol: 'R', minor_units: 2, is_active: true },
    { code: 'CAD', name: 'Canadian Dollar', symbol: 'CA$', minor_units: 2, is_active: true },
    { code: 'AUD', name: 'Australian Dollar', symbol: 'A$', minor_units: 2, is_active: true }
  ];
}

function createDefaultMockSetupRow() {
  return {
    id: 1,
    status: 'completed' as 'pending_admin' | 'pending_setup' | 'in_progress' | 'completed',
    bootstrap_auth_user_id: null as string | null,
    bootstrap_profile_id: null as string | null,
    current_step: 6,
    draft_payload: {} as Record<string, any>,
    last_idempotency_key: null as string | null,
    provisioned_at: '2026-01-01T00:00:00.000Z',
    completed_at: '2026-01-01T00:00:00.000Z' as string | null,
    completed_by_profile_id: null as string | null,
    completed_by_auth_user_id: null as string | null,
    updated_at: '2026-01-01T00:00:00.000Z'
  };
}

function mockHasOnlyAllowedKeys(obj: unknown, allowed: readonly string[]): obj is Record<string, any> {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  return Object.keys(obj).every((key) => allowed.includes(key));
}

function mockIsSafeSetupUrl(value: string, allowLocalBranding: boolean): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 500 || /[\s\u0000-\u001f\u007f<>"'\\]/.test(trimmed)) return false;
  if (/^https:\/\//i.test(trimmed)) {
    const authority = trimmed.slice(8).split('/')[0] ?? '';
    return authority.length > 0 && !authority.includes('@') && /^[a-z0-9-]+(\.[a-z0-9-]+)+(:[0-9]{1,5})?$/i.test(authority);
  }
  if (allowLocalBranding) {
    return /^http:\/\/(127\.0\.0\.1|localhost)(:[0-9]{1,5})?\/storage\/v1\/object\/public\/scms-public-branding\/logo\/[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/i.test(trimmed);
  }
  return false;
}

function mockIsValidSetupEmail(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 160 && /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]{2,}$/.test(trimmed);
}

function findMockBootstrapProfile(setup: any, authUid: string) {
  if (
    !setup ||
    !['pending_setup', 'in_progress'].includes(setup.status) ||
    setup.completed_at !== null ||
    setup.bootstrap_auth_user_id !== authUid ||
    !setup.bootstrap_profile_id
  ) {
    return null;
  }
  return (localDb.profiles || []).find(
    (p: any) =>
      p.id === setup.bootstrap_profile_id &&
      p.auth_user_id === authUid &&
      p.record_status === 'active' &&
      ['invited', 'active'].includes(p.portal_access_status)
  ) || null;
}

function handleMockInitialSetupRpc(
  functionName: string,
  args: Record<string, any>,
  session: any
) {
  const fail = (message: string, code = '22023') => ({ data: null, error: { code, message } });
  const authUid = typeof session?.user?.id === 'string' ? session.user.id : null;
  if (!authUid) return fail('Authentication required.', '42501');

  const setup = localDb.system_installation_setup;
  const topKeys = ['church_profile', 'main_branch', 'regional_structure', 'system_preferences', 'admin_profile'] as const;

  if (functionName === 'get_initial_setup_status') {
    if (!setup) {
      return { data: { status: 'pending', is_completed: false, is_bootstrap_admin: false, requires_setup: true }, error: null };
    }
    if (setup.status === 'completed' && setup.completed_at) {
      return {
        data: {
          status: 'completed',
          is_completed: true,
          is_bootstrap_admin: false,
          requires_setup: false,
          completed_at: setup.completed_at
        },
        error: null
      };
    }
    const profile = findMockBootstrapProfile(setup, authUid);
    if (!profile) {
      return { data: { status: 'pending', is_completed: false, is_bootstrap_admin: false, requires_setup: true }, error: null };
    }
    const currencies = (localDb.currencies || [])
      .filter((c: any) => c.is_active !== false)
      .map((c: any) => ({
        code: String(c.code || '').trim(),
        name: String(c.name || ''),
        symbol: String(c.symbol || c.code || '').trim(),
        minor_units: Number(c.minor_units ?? 2)
      }))
      .sort((a: any, b: any) => {
        if (a.code === 'SLE') return -1;
        if (b.code === 'SLE') return 1;
        return a.code.localeCompare(b.code);
      });
    return {
      data: {
        status: setup.status,
        is_completed: false,
        is_bootstrap_admin: true,
        requires_setup: true,
        current_step: Math.min(Math.max(Number(setup.current_step || 1), 1), 5),
        draft_payload: setup.draft_payload && typeof setup.draft_payload === 'object' ? setup.draft_payload : {},
        updated_at: setup.updated_at,
        admin_profile: {
          profile_id: profile.id,
          first_name: profile.first_name,
          last_name: profile.last_name,
          email: profile.email || '',
          phone: profile.phone || ''
        },
        available_currencies: currencies
      },
      error: null
    };
  }

  if (functionName === 'save_initial_setup_draft') {
    if (!setup) return fail('Installation setup state is not initialized.', '42501');
    if (setup.status === 'completed' || setup.completed_at) {
      return fail('Initial church setup has already been completed and is locked.', '42501');
    }
    const profile = findMockBootstrapProfile(setup, authUid);
    if (!profile) {
      return fail('Only the provisioned installation administrator can save setup drafts.', '42501');
    }
    const draft = args.p_draft;
    if (!draft || typeof draft !== 'object' || Array.isArray(draft)) {
      return fail('Setup draft must be a JSON object.');
    }
    if (new TextEncoder().encode(JSON.stringify(draft)).length > 32768) {
      return fail('Setup draft exceeds the maximum allowed size.');
    }
    if (!mockHasOnlyAllowedKeys(draft, topKeys)) {
      return fail('Setup draft contains unsupported section keys.');
    }
    const step = Math.min(Math.max(Math.trunc(Number(args.p_step ?? 1)), 1), 5);
    const updatedAt = new Date().toISOString();
    setup.status = 'in_progress';
    setup.current_step = step;
    setup.draft_payload = JSON.parse(JSON.stringify(draft));
    setup.updated_at = updatedAt;
    saveLocalDatabase(localDb);
    return { data: { status: 'in_progress', current_step: step, updated_at: updatedAt }, error: null };
  }

  // complete_initial_church_setup
  if (!setup) return fail('Installation setup state is not initialized.', '42501');
  const idempotencyKey = typeof args.p_idempotency_key === 'string' && args.p_idempotency_key.trim() ? args.p_idempotency_key.trim() : null;
  if (setup.status === 'completed' && setup.completed_at) {
    if (idempotencyKey && setup.last_idempotency_key === idempotencyKey && setup.completed_by_auth_user_id === authUid) {
      const existingChurch = (localDb.church_settings || []).find((c: any) => c.id === 1);
      const existingBranch = (localDb.church_branches || []).find((b: any) => b.is_main_branch && b.status === 'active');
      const districtCount = (localDb.districts || []).filter((d: any) => d.status === 'active').length;
      const latestYear = (localDb.financial_years || []).reduce((max: number, y: any) => Math.max(max, Number(y.year_number || 0)), 0);
      return {
        data: {
          status: 'completed',
          already_completed: true,
          completed_at: setup.completed_at,
          church_name: existingChurch?.church_name || '',
          main_branch_id: existingBranch?.id || null,
          main_branch_name: existingBranch?.name || '',
          main_branch_code: existingBranch?.code || 'MAIN',
          district_count: districtCount,
          base_currency_code: String(existingChurch?.base_currency_code || 'SLE').trim(),
          timezone: existingChurch?.timezone || 'UTC',
          date_format: existingChurch?.date_format || 'DD/MM/YYYY',
          financial_year: latestYear || null,
          financial_period_count: (localDb.financial_periods || []).length,
          assigned_role: 'super_admin'
        },
        error: null
      };
    }
    return fail('Initial church setup has already been completed and is permanently locked.', '42501');
  }

  const profile = findMockBootstrapProfile(setup, authUid);
  if (!profile) {
    return fail('Only the provisioned installation administrator can complete initial setup.', '42501');
  }

  const superAdminRole = (localDb.roles || []).find((r: any) => r.name === 'super_admin' && r.is_active !== false);
  if (!superAdminRole) return fail('Active super_admin role not found in public.roles.', 'P0002');

  const nowMs = Date.now();
  const hasOtherSuperAdmin = (localDb.profile_role_assignments || []).some(
    (pra: any) =>
      pra.role_id === superAdminRole.id &&
      pra.is_active === true &&
      pra.profile_id !== profile.id &&
      (!pra.expires_at || Date.parse(pra.expires_at) > nowMs)
  );
  if (hasOtherSuperAdmin) {
    return fail('Another active Super Admin already exists; initial setup cannot proceed.', '42501');
  }

  const payload = args.p_payload;
  if (!mockHasOnlyAllowedKeys(payload, topKeys)) {
    return fail('Setup payload contains unsupported section keys.');
  }
  if (new TextEncoder().encode(JSON.stringify(payload)).length > 32768) {
    return fail('Setup payload exceeds the maximum allowed size.');
  }

  const church = payload.church_profile ?? {};
  const branch = payload.main_branch ?? {};
  const regional = payload.regional_structure ?? {};
  const prefs = payload.system_preferences ?? {};
  const admin = payload.admin_profile ?? {};

  if (!mockHasOnlyAllowedKeys(church, ['church_name', 'subtitle', 'senior_pastor_name', 'email', 'phone', 'address', 'city', 'logo_url', 'website_url', 'mission'])) {
    return fail('church_profile contains unsupported fields.');
  }
  if (!mockHasOnlyAllowedKeys(branch, ['name', 'code', 'address', 'city', 'state_or_region', 'phone', 'email'])) {
    return fail('main_branch contains unsupported fields.');
  }
  if (!mockHasOnlyAllowedKeys(regional, ['country', 'districts', 'main_branch_district_name', 'structure_notes'])) {
    return fail('regional_structure contains unsupported fields.');
  }
  if (!mockHasOnlyAllowedKeys(prefs, ['base_currency_code', 'timezone', 'date_format', 'financial_year'])) {
    return fail('system_preferences contains unsupported fields.');
  }
  if (!mockHasOnlyAllowedKeys(admin, ['first_name', 'last_name', 'phone'])) {
    return fail('admin_profile may only include first_name, last_name, and phone.');
  }

  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const opt = (v: unknown) => str(v) || null;

  const churchName = str(church.church_name);
  if (churchName.length < 2 || churchName.length > 160) return fail('Church name must be between 2 and 160 characters.');
  const churchEmail = str(church.email).toLowerCase();
  if (!mockIsValidSetupEmail(churchEmail)) return fail('A valid official church email address is required.');
  const logoUrl = opt(church.logo_url);
  if (logoUrl && !mockIsSafeSetupUrl(logoUrl, true)) return fail('Church logo URL must be a valid HTTPS image URL (or uploaded to branding storage).');
  const websiteUrl = opt(church.website_url);
  if (websiteUrl && !mockIsSafeSetupUrl(websiteUrl, false)) return fail('Church website URL must be a valid HTTPS URL.');

  const branchName = str(branch.name);
  if (branchName.length < 2 || branchName.length > 160) return fail('Main branch name must be between 2 and 160 characters.');
  const branchCode = (str(branch.code) || 'MAIN').toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{1,19}$/.test(branchCode)) return fail('Main branch code must be 2 to 20 uppercase letters, digits, hyphens, or underscores.');
  const branchEmail = opt(branch.email)?.toLowerCase() ?? null;
  if (branchEmail && !mockIsValidSetupEmail(branchEmail)) return fail('Main branch email must be a valid email address.');

  const country = str(regional.country);
  if (country.length < 2 || country.length > 120) return fail('Country must be between 2 and 120 characters.');
  const districtsInput = regional.districts ?? [];
  if (!Array.isArray(districtsInput)) return fail('Districts must be provided as a list.');
  if (districtsInput.length > 50) return fail('At most 50 districts can be added during initial setup.');
  for (const item of districtsInput) {
    if (!mockHasOnlyAllowedKeys(item, ['name', 'region', 'description'])) {
      return fail('Each district entry may only include name, region, and description.');
    }
    const dName = str(item.name);
    if (dName.length < 2 || dName.length > 120) return fail('Each district name must be between 2 and 120 characters.');
  }

  const currencyCode = str(prefs.base_currency_code).toUpperCase();
  const validCurrency = (localDb.currencies || []).some((c: any) => String(c.code || '').trim().toUpperCase() === currencyCode && c.is_active !== false);
  if (!/^[A-Z]{3}$/.test(currencyCode) || !validCurrency) return fail('Select a valid active 3-letter ISO currency code.');

  const timezone = str(prefs.timezone) || 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
  } catch {
    return fail('Select a valid IANA timezone (for example Africa/Freetown or UTC).');
  }
  const dateFormat = str(prefs.date_format) || 'DD/MM/YYYY';
  if (!['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'].includes(dateFormat)) return fail('Date format must be DD/MM/YYYY, MM/DD/YYYY, or YYYY-MM-DD.');
  const yearNum = Number(prefs.financial_year);
  if (!Number.isInteger(yearNum) || yearNum < 2000 || yearNum > 2100) return fail('Financial year must be between 2000 and 2100.');

  const adminFirst = str(admin.first_name) || profile.first_name;
  const adminLast = str(admin.last_name) || profile.last_name;
  const adminPhone = Object.prototype.hasOwnProperty.call(admin, 'phone') ? opt(admin.phone) : profile.phone ?? null;
  if (!adminFirst || adminFirst.length > 120 || !adminLast || adminLast.length > 120) {
    return fail('Administrator first and last name must be between 1 and 120 characters.');
  }

  const mainBranchDistrictName = opt(regional.main_branch_district_name);
  if (mainBranchDistrictName && !districtsInput.some((d: any) => str(d.name).toLowerCase() === mainBranchDistrictName.toLowerCase())) {
    return fail('Selected main branch district was not found in the submitted districts list.');
  }

  // All validations passed — apply atomic update to mock store.
  const nowIso = new Date().toISOString();
  const nextSettings = {
    id: 1,
    church_name: churchName,
    subtitle: opt(church.subtitle),
    senior_pastor_name: opt(church.senior_pastor_name),
    email: churchEmail,
    phone: opt(church.phone),
    address: opt(church.address),
    city: opt(church.city),
    country,
    logo_url: logoUrl,
    website_url: websiteUrl,
    mission: opt(church.mission),
    base_currency_code: currencyCode,
    timezone,
    date_format: dateFormat,
    financial_year_start_month: 1,
    regional_structure_notes: opt(regional.structure_notes),
    updated_at: nowIso
  };
  const existingSettingsIdx = (localDb.church_settings || []).findIndex((c: any) => c.id === 1);
  if (existingSettingsIdx >= 0) localDb.church_settings[existingSettingsIdx] = nextSettings;
  else localDb.church_settings.push(nextSettings);

  let mainBranchDistrictId: string | null = null;
  for (const item of districtsInput) {
    const dName = str(item.name);
    let existing = (localDb.districts || []).find((d: any) => String(d.name || '').toLowerCase() === dName.toLowerCase() && d.status === 'active');
    if (!existing) {
      existing = {
        id: createMockUuid(),
        name: dName,
        region: opt(item.region),
        country,
        description: opt(item.description),
        status: 'active',
        created_at: nowIso,
        updated_at: nowIso
      };
      localDb.districts.push(existing);
    } else {
      existing.region = opt(item.region) ?? existing.region;
      existing.country = country;
      existing.description = opt(item.description) ?? existing.description;
      existing.updated_at = nowIso;
    }
    if (mainBranchDistrictName && dName.toLowerCase() === mainBranchDistrictName.toLowerCase()) {
      mainBranchDistrictId = existing.id;
    }
  }

  let mainBranch =
    (localDb.church_branches || []).find((b: any) => b.is_main_branch && b.status === 'active') ||
    (localDb.church_branches || []).find((b: any) => String(b.code || '').toUpperCase() === branchCode);
  if (!mainBranch) {
    mainBranch = { id: createMockUuid(), created_at: nowIso };
    localDb.church_branches.push(mainBranch);
  }
  Object.assign(mainBranch, {
    district_id: mainBranchDistrictId,
    name: branchName,
    code: branchCode,
    address: opt(branch.address),
    city: opt(branch.city),
    state_or_region: opt(branch.state_or_region),
    country,
    phone: opt(branch.phone),
    email: branchEmail,
    is_main_branch: true,
    status: 'active',
    updated_at: nowIso
  });

  Object.assign(profile, {
    branch_id: mainBranch.id,
    first_name: adminFirst,
    last_name: adminLast,
    phone: adminPhone,
    membership_status: 'active',
    record_status: 'active',
    portal_access_status: 'active',
    primary_role: 'super_admin',
    updated_at: nowIso
  });

  const hasSuperAdmin = (localDb.profile_role_assignments || []).some(
    (pra: any) =>
      pra.profile_id === profile.id &&
      pra.role_id === superAdminRole.id &&
      pra.scope_type === 'church' &&
      pra.is_active === true
  );
  if (!hasSuperAdmin) {
    localDb.profile_role_assignments.push({
      id: createMockUuid(),
      profile_id: profile.id,
      role_id: superAdminRole.id,
      scope_type: 'church',
      branch_id: null,
      district_id: null,
      assigned_by_profile_id: profile.id,
      assigned_at: nowIso,
      expires_at: null,
      is_active: true
    });
  }

  let fy = (localDb.financial_years || []).find((y: any) => Number(y.year_number) === yearNum);
  if (!fy) {
    fy = { id: createMockUuid(), year_number: yearNum, start_date: `${yearNum}-01-01`, end_date: `${yearNum}-12-31`, status: 'open', created_at: nowIso };
    localDb.financial_years.push(fy);
  }
  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  for (let m = 0; m < 12; m += 1) {
    const start = `${yearNum}-${String(m + 1).padStart(2, '0')}-01`;
    const lastDay = new Date(Date.UTC(yearNum, m + 1, 0)).getUTCDate();
    const end = `${yearNum}-${String(m + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    const exists = (localDb.financial_periods || []).some((p: any) => p.financial_year_id === fy.id && p.start_date === start && p.end_date === end);
    if (!exists) {
      localDb.financial_periods.push({
        id: createMockUuid(),
        financial_year_id: fy.id,
        name: `${monthNames[m]} ${yearNum}`,
        start_date: start,
        end_date: end,
        status: 'open',
        created_at: nowIso
      });
    }
  }
  const periodCount = (localDb.financial_periods || []).filter((p: any) => p.financial_year_id === fy.id).length;

  setup.status = 'completed';
  setup.current_step = 6;
  setup.draft_payload = {};
  setup.last_idempotency_key = idempotencyKey;
  setup.completed_at = nowIso;
  setup.completed_by_profile_id = profile.id;
  setup.completed_by_auth_user_id = authUid;
  setup.updated_at = nowIso;

  const activeDistrictCount = (localDb.districts || []).filter((d: any) => d.status === 'active').length;
  localDb.audit_logs.push({
    id: createMockUuid(),
    actor_profile_id: profile.id,
    action: 'system.initial_setup.completed',
    entity_type: 'church_settings',
    entity_id: null,
    branch_id: mainBranch.id,
    details: {
      church_name: churchName,
      country,
      main_branch_id: mainBranch.id,
      main_branch_code: branchCode,
      district_count: activeDistrictCount,
      base_currency_code: currencyCode,
      timezone,
      date_format: dateFormat,
      financial_year: yearNum,
      financial_period_count: periodCount,
      assigned_role: 'super_admin'
    },
    created_at: nowIso
  });

  saveLocalDatabase(localDb);
  return {
    data: {
      status: 'completed',
      already_completed: false,
      completed_at: nowIso,
      church_name: churchName,
      main_branch_id: mainBranch.id,
      main_branch_name: branchName,
      main_branch_code: branchCode,
      district_count: activeDistrictCount,
      base_currency_code: currencyCode,
      timezone,
      date_format: dateFormat,
      financial_year: yearNum,
      financial_period_count: periodCount,
      assigned_role: 'super_admin'
    },
    error: null
  };
}

/** Test-only helper to seed the mock initial-setup singleton state cleanly. */
export function configureMockInitialSetupForTest(options: {
  status: 'pending_admin' | 'pending_setup' | 'in_progress' | 'completed';
  bootstrapAdmin?: {
    authUserId: string;
    email: string;
    firstName: string;
    lastName: string;
    phone?: string;
    portalAccessStatus?: 'invited' | 'active';
  };
  currentStep?: number;
  draftPayload?: Record<string, any>;
  clearExistingOrg?: boolean;
}) {
  localDb = loadLocalDatabase();
  const nowIso = new Date().toISOString();
  if (options.clearExistingOrg) {
    localDb.church_settings = [];
    localDb.church_branches = [];
    localDb.districts = [];
    localDb.financial_years = [];
    localDb.financial_periods = [];
    localDb.profiles = [];
    localDb.profile_role_assignments = [];
    localDb.audit_logs = [];
  }
  let profileId: string | null = null;
  let authUserId: string | null = null;
  if (options.bootstrapAdmin) {
    authUserId = options.bootstrapAdmin.authUserId;
    let profile = (localDb.profiles || []).find((p: any) => p.auth_user_id === authUserId);
    if (!profile) {
      profile = {
        id: createMockUuid(),
        auth_user_id: authUserId,
        branch_id: null,
        first_name: options.bootstrapAdmin.firstName,
        last_name: options.bootstrapAdmin.lastName,
        email: options.bootstrapAdmin.email.toLowerCase(),
        phone: options.bootstrapAdmin.phone ?? '',
        membership_status: 'active',
        record_status: 'active',
        portal_access_status: options.bootstrapAdmin.portalAccessStatus ?? 'invited',
        created_at: nowIso,
        updated_at: nowIso
      };
      localDb.profiles.push(profile);
    }
    profileId = profile.id;
  }
  localDb.system_installation_setup = {
    id: 1,
    status: options.status,
    bootstrap_auth_user_id: authUserId,
    bootstrap_profile_id: profileId,
    current_step: options.currentStep ?? (options.status === 'completed' ? 6 : 1),
    draft_payload: options.draftPayload ? JSON.parse(JSON.stringify(options.draftPayload)) : {},
    last_idempotency_key: null,
    provisioned_at: authUserId ? nowIso : null,
    completed_at: options.status === 'completed' ? nowIso : null,
    completed_by_profile_id: options.status === 'completed' ? profileId : null,
    completed_by_auth_user_id: options.status === 'completed' ? authUserId : null,
    updated_at: nowIso
  };
  saveLocalDatabase(localDb);
  return { profileId, authUserId };
}

/** Test-only helper to set or clear the active mock auth session without password flows. */
export function setMockAuthSessionForTest(user: { id: string; email: string } | null) {
  if (!user) {
    localStorage.removeItem(SESSION_STORAGE_KEY);
    return;
  }
  localStorage.setItem(
    SESSION_STORAGE_KEY,
    JSON.stringify({
      access_token: 'mock-test-token',
      token_type: 'bearer',
      user: { id: user.id, email: user.email }
    })
  );
}

// Utility to reset local database to fresh state
export function resetLocalDatabase() {
  localStorage.removeItem(DB_STORAGE_KEY);
  localStorage.removeItem(USERS_STORAGE_KEY);
  localStorage.removeItem(SESSION_STORAGE_KEY);
  localDb = loadLocalDatabase();
  if (typeof window !== 'undefined' && window.location && typeof window.location.reload === 'function') {
    window.location.reload();
  }
}
