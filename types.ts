
export type AppRole = 'super_admin' | 'admin' | 'district_admin' | 'pastor' | 'finance_officer' | 'leader' | 'worker' | 'member';

export type MembershipStatus = 'active' | 'inactive' | 'suspended' | 'transferred' | 'archived';
export type PortalAccountStatus = 'active' | 'suspended' | 'archived';
export type PortalAccessLifecycle = 'not_invited' | 'invited' | 'active' | 'suspended';

export interface Profile {
  /** Stable church-person ID. Never use auth_user_id as the directory key. */
  id: string;
  auth_user_id?: string | null;
  branch_id: string | null;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  gender?: 'male' | 'female' | 'other';
  avatar_url?: string;
  /** Display compatibility only; authoritative roles live in profile_role_assignments. */
  primary_role: AppRole;
  /** Legacy display compatibility only; canonical state is portal_access_status. */
  status?: PortalAccountStatus;
  portal_access_status?: PortalAccessLifecycle;
  membership_status?: MembershipStatus;
  record_status?: 'active' | 'archived';
  membership_date?: string;
  /** @deprecated Ministry/department membership belongs in ministry_members. */
  department_name?: string;
  /** @deprecated Ministry/department membership belongs in ministry_members. */
  assigned_department?: string;
  created_at: string;
  is_baptized?: boolean;
  baptism_date?: string;
  baptized_by?: string;
  baptized_by_profile_id?: string | null;
  date_of_birth?: string;
  marital_status?: 'Single' | 'Married' | 'Widowed' | 'Divorced';
  marriage_date?: string;
}

export interface District {
  id: string;
  name: string;
  region: string;
  country: string;
  description?: string;
  status?: 'active' | 'inactive' | 'archived';
}

export interface ChurchBranch {
  id: string;
  district_id: string | null;
  name: string;
  code?: string;
  address: string;
  city: string;
  state: string;
  state_or_region?: string;
  country?: string;
  phone?: string | null;
  email?: string | null;
  description?: string | null;
  image_url?: string | null;
  gallery_images?: string[];
  pastor_name?: string | null;
  pastor_title?: string | null;
  pastor_bio?: string | null;
  pastor_photo_url?: string | null;
  pastor_phone?: string | null;
  pastor_email?: string | null;
  status?: 'active' | 'inactive' | 'archived';
  is_main_branch: boolean;
  district?: District;
  district_name?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  geofence_radius_meters?: number;
}

export interface BranchServiceSchedule {
  id: string;
  branch_id: string;
  title: string;
  service_type: 'sunday_service' | 'midweek_service' | 'prayer_meeting' | 'bible_study' | 'other';
  day_of_week: number;
  start_time: string;
  end_time?: string | null;
  timezone: string;
  description?: string | null;
  is_active: boolean;
  is_public: boolean;
}

export interface ChurchProfile {
  name: string;
  main_title?: string;
  subtle_title?: string;
  senior_pastor: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  state_country: string;
  logo_url: string;
  latitude: number;
  longitude: number;
  geofence_radius_meters?: number;
  service_times: string[];
  website?: string;
  mission_statement?: string;
  primary_color?: string;
  secondary_color?: string;
  base_currency_code?: string;
  timezone?: string;
  date_format?: string;
  regional_structure_notes?: string;
}

export type EventLevel = 'branch' | 'district' | 'church';

export interface ChurchEvent {
  id: string;
  /** Stable UUID bridge for canonical finance in the local mock event store. */
  finance_event_id?: string;
  event_level?: EventLevel;
  district_id?: string | null;
  branch_id?: string;
  title: string;
  description: string;
  category: EventCategory;
  start_time: string;
  end_time: string;
  location: string;
  latitude?: number | null;
  longitude?: number | null;
  is_virtual?: boolean;
  virtual_link?: string;
  featured_image?: string;
  organizer_name?: string;
  target_audience?: EventTargetAudience;
  registration_required?: boolean;
  max_attendees?: number;
  registered_count?: number;
  status: 'upcoming' | 'ongoing' | 'completed' | 'cancelled';
  created_at?: string;
  // Recurrence Program support
  recurrence?: EventRecurrence;
  recurrence_pattern?: string;
  recurrence_end_date?: string;
  next_occurrence?: string;
  recurring_funding_allowance?: number;
  recurrence_nth?: number; // 1 = 1st, 2 = 2nd, 3 = 3rd, 4 = 4th, -1 = last
  recurrence_weekday?: number; // 0 = Sun, 1 = Mon, ..., 6 = Sat
  excluded_months?: number[]; // Array of 0-indexed month numbers to skip (e.g. [0] for January)
  recurrence_config?: EventRecurrenceRuleConfig;
  // Dedicated Event Account Link
  has_funding_account?: boolean;
  account_number?: string;
  account_balance?: number;
  // Combined Service & Schedule Preemption
  is_combined_service?: boolean;
  preempts_regular_service?: boolean;
}

export interface Member {
  id: string;
  profile_id?: string;
  branch_id: string;
  first_name: string;
  last_name: string;
  gender: 'male' | 'female' | 'other';
  status: 'active' | 'inactive' | 'suspended' | 'transferred' | 'archived';
  membership_date: string;
  email?: string;
  phone?: string;
  avatar_url?: string;
  is_baptized?: boolean;
  baptism_date?: string;
  baptized_by?: string;
  date_of_birth?: string;
  marital_status?: 'Single' | 'Married' | 'Widowed' | 'Divorced';
  marriage_date?: string;
}

export interface MemberTransfer {
  id: string;
  member_id: string;
  from_branch_id: string | null;
  to_branch_id: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  requested_at: string;
  requested_by_profile_id?: string | null;
  approved_by_profile_id?: string | null;
  approved_at?: string | null;
  notes?: string | null;
  /** Legacy display alias retained for older UI consumers during migration. */
  request_date?: string;
  // Joins
  member?: { first_name: string; last_name: string };
  from_branch?: { name: string };
  to_branch?: { name: string };
}

export interface Stream {
  id: string;
  branch_id: string | null;
  title: string;
  description: string;
  platform: 'youtube' | 'facebook' | 'vimeo' | 'custom' | 'supabase';
  privacy: 'public' | 'members_only' | 'private';
  visibility?: 'public' | 'members_only' | 'private';
  status: 'scheduled' | 'live' | 'ended' | 'archived' | 'cancelled';
  broadcast_mode?: 'external_embed' | 'in_app_studio';
  embed_url?: string;
  stream_url?: string;
  thumbnail_url?: string;
  scheduled_start: string;
  started_at?: string | null;
  ended_at?: string | null;
  view_count: number;
  event_id?: string | null;
  event_occurrence_date?: string | null;
  livekit_room_name?: string | null;
  stage_enabled?: boolean;
  chat_enabled?: boolean;
  prayer_requests_enabled?: boolean;
  livekit_room_status?: 'idle' | 'active' | 'ended' | 'reconciled_error';
  livekit_active_participants?: number;
  livekit_last_webhook_at?: string | null;
  livekit_last_synced_at?: string | null;
  peak_concurrent_viewers?: number;
  recording_status?: 'none' | 'recording' | 'processing' | 'ready' | 'failed';
  last_error?: string | null;
}

export type StreamDestinationProvider =
  | 'cms_livekit'
  | 'youtube'
  | 'obs_rtmp'
  | 'obs_whip'
  | 'custom_rtmp';

export type StreamDestinationStatus =
  | 'idle'
  | 'ready'
  | 'live'
  | 'error'
  | 'stopped';

export type StreamCredentialBackend =
  | 'edge_secret'
  | 'vault'
  | 'livekit_ingress';

export interface StreamDestination {
  id: string;
  stream_id: string;
  provider: StreamDestinationProvider;
  destination_name: string;
  playback_url?: string | null;
  ingest_endpoint?: string | null;
  external_stream_id?: string | null;
  credential_id?: string | null;
  masked_key_hint?: string | null;
  status: StreamDestinationStatus;
  is_primary: boolean;
  last_error?: string | null;
  started_at?: string | null;
  ended_at?: string | null;
  created_by_profile_id?: string | null;
  created_at: string;
  updated_at: string;
  credential_backend?: StreamCredentialBackend | null;
  credential_status?: 'active' | 'revoked' | null;
  rotated_from_credential_id?: string | null;
}

export interface ChatMention {
  profile_id: string;
  display_name: string;
}

export interface ChatReplyPreview {
  id: string;
  sender_name: string;
  snippet: string;
}

export interface ChatMessage {
  id: string;
  stream_id: string;
  user_id: string;
  sender_profile_id?: string;
  message: string;
  status?: 'visible' | 'hidden' | 'removed';
  reply_to_message_id?: string | null;
  reply_preview?: ChatReplyPreview | null;
  mentions?: ChatMention[];
  reactions?: Record<string, string[]>;
  edited_at?: string | null;
  deleted_at?: string | null;
  created_at: string;
  profile?: {
    first_name: string;
    last_name: string;
    avatar_url?: string;
    primary_role: string;
  };
}

export type StreamPrayerPrivacy = 'private' | 'shared';
export type StreamPrayerStatus = 'pending' | 'praying' | 'answered' | 'archived';

export interface StreamPrayerRequest {
  id: string;
  stream_id: string;
  profile_id: string;
  request_text: string;
  privacy_level: StreamPrayerPrivacy;
  status: StreamPrayerStatus;
  assigned_to_profile_id?: string | null;
  reviewed_by_profile_id?: string | null;
  reviewed_at?: string | null;
  created_at: string;
  updated_at: string;
  requester_first_name?: string;
  requester_last_name?: string;
  requester_avatar_url?: string | null;
  assignee_first_name?: string | null;
  assignee_last_name?: string | null;
}

export type StreamJoinRequestType = 'audio' | 'audio_video';
export type StreamJoinRequestStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'cancelled'
  | 'on_stage'
  | 'removed'
  | 'expired';

export type StreamParticipantConnectionState =
  | 'offline'
  | 'connected'
  | 'reconnecting'
  | 'grace_disconnected';

export interface StreamJoinRequest {
  id: string;
  stream_id: string;
  profile_id: string;
  request_type: StreamJoinRequestType;
  note?: string | null;
  status: StreamJoinRequestStatus;
  reviewed_by_profile_id?: string | null;
  reviewed_at?: string | null;
  expires_at?: string | null;
  stage_joined_at?: string | null;
  stage_left_at?: string | null;
  connection_state?: StreamParticipantConnectionState;
  disconnected_at?: string | null;
  reconnect_grace_until?: string | null;
  last_connected_at?: string | null;
  created_at: string;
  updated_at: string;
  member_first_name?: string;
  member_last_name?: string;
  member_avatar_url?: string | null;
  reviewer_first_name?: string | null;
  reviewer_last_name?: string | null;
}

export type LiveKitStageRole = 'viewer' | 'speaker' | 'host';
export type LiveKitPublishSource = 'microphone' | 'camera' | 'screen_share';

export interface LiveKitStageTokenResponse {
  configured: boolean;
  token?: string;
  serverUrl?: string;
  roomName: string;
  participantIdentity: string;
  participantName: string;
  stageRole: LiveKitStageRole;
  requestType?: StreamJoinRequestType | null;
  joinRequestId?: string | null;
  canPublish: boolean;
  canPublishSources: LiveKitPublishSource[];
  canSubscribe: boolean;
  canPublishData: boolean;
  roomAdmin: boolean;
  ttlSeconds: number;
  expiresAt: string;
  error?: string;
}

export type StreamRecordingProvider =
  | 'livekit_egress'
  | 'youtube_dvr'
  | 'obs_local'
  | 'manual_url';

export type StreamRecordingStatus =
  | 'recording'
  | 'processing'
  | 'ready'
  | 'failed'
  | 'archived';

export interface StreamRecording {
  id: string;
  stream_id: string;
  recording_title: string;
  provider: StreamRecordingProvider;
  external_egress_id?: string | null;
  playback_url?: string | null;
  storage_path?: string | null;
  status: StreamRecordingStatus;
  duration_seconds?: number | null;
  file_size_bytes?: number | null;
  started_at: string;
  ended_at?: string | null;
  is_published: boolean;
  metadata?: Record<string, any>;
  created_by_profile_id?: string | null;
  created_at: string;
  updated_at: string;
}

export type StreamOperationalSource =
  | 'livekit_webhook'
  | 'livekit_sync'
  | 'client_rtc'
  | 'lifecycle'
  | 'destination';

export type StreamOperationalSeverity = 'info' | 'warning' | 'error';

export interface StreamOperationalEvent {
  id: string;
  stream_id: string;
  branch_id?: string | null;
  source: StreamOperationalSource;
  severity: StreamOperationalSeverity;
  event_type: string;
  message: string;
  external_event_id?: string | null;
  actor_profile_id?: string | null;
  details?: Record<string, any>;
  created_at: string;
}

export interface StreamAnalyticsSummary {
  stream_id: string;
  title: string;
  status: Stream['status'];
  view_count: number;
  peak_concurrent_viewers: number;
  chat_messages_count: number;
  prayer_requests_count: number;
  stage_participants_count: number;
  active_stage_speakers_count: number;
  recordings_count: number;
  published_recordings_count: number;
  warning_events_count: number;
  error_events_count: number;
  duration_seconds?: number | null;
  livekit_room_status: 'idle' | 'active' | 'ended' | 'reconciled_error';
  livekit_active_participants: number;
  recording_status: 'none' | 'recording' | 'processing' | 'ready' | 'failed';
  last_error?: string | null;
  livekit_last_webhook_at?: string | null;
  livekit_last_synced_at?: string | null;
}

export interface LiveKitRoomSyncResult {
  ok: boolean;
  enforcedOnLiveKit: boolean;
  roomName: string;
  reconciliation: {
    stream_id: string;
    room_status: 'idle' | 'active' | 'ended' | 'reconciled_error';
    active_participants: number;
    connected_requests: number;
    grace_disconnected: number;
    expired_requests: number;
    synced_at: string;
  };
}


export interface Ministry {
  id: string;
  branch_id?: string | null;
  name: string;
  description: string;
  image_url?: string | null;
  leader_name: string;
  leader_id?: string;
  meeting_time: string;
  member_count: number;
  category: string;
  entity_type?: 'ministry' | 'department' | 'fellowship';
  type?: 'social_fellowship' | 'service_department';
  status?: 'active' | 'inactive' | 'archived';
  roles_and_responsibilities?: string[];
}

export type CellMemberRole = 'member' | 'leader' | 'assistant_leader';
export type CellMemberStatus = 'active' | 'inactive' | 'transferred';

export interface CellGroup {
  id: string;
  branch_id: string;
  name: string;
  description?: string | null;
  location?: string | null;
  meeting_day?: string | null;
  meeting_time?: string | null;
  leader_id?: string | null;
  leader_name?: string | null;
  status: 'active' | 'inactive' | 'archived';
  created_at: string;
  updated_at: string;
}

export interface CellMember {
  id: string;
  cell_id: string;
  member_id: string;
  branch_id: string;
  role: CellMemberRole;
  joined_at: string;
  status: CellMemberStatus;
  created_at: string;
}

export interface FinancialRecord {
  id: string;
  contributor_name: string; // Member, Vendor, Payee, or Beneficiary Name
  user_id?: string;
  type?: 'income' | 'expense'; // Default 'income'
  category: string; // Income: 'Tithe', 'Offering', 'Pledge', 'Building Expansion Fund', custom funds | Expense: 'Pastoral & Staff Stipends', 'Utilities & Electricity', 'Building Maintenance', 'Ministry & Worship Budgets', 'Evangelism & Missions', 'Media & IT Equipment', 'Welfare & Charity'
  amount: number;
  currency?: string; // Default SLE
  date: string;
  payment_method: 'card' | 'bank_transfer' | 'cash' | 'mobile_money' | 'check';
  status?: 'completed' | 'pending_verification' | 'failed' | 'rejected';
  is_recurring?: boolean;
  frequency?: 'one_time' | 'weekly' | 'biweekly' | 'monthly' | 'yearly';
  next_recurring_date?: string;
  notes?: string;
  approved_by?: string; // Authorized by Finance Officer / Treasury
  // Proof & Details for Wire & Mobile Money
  payment_proof_ref?: string; // Receipt / Transfer Slip
  sender_phone?: string; // Mobile money sender number
  transaction_id?: string; // Mobile money transaction ID or Bank wire reference
  payment_date_time?: string;
  card_last4?: string;
  card_brand?: string;
}

export interface GivingFund {
  id: string;
  name: string;
  description?: string;
  is_active: boolean;
  is_default?: boolean;
}

export interface MobileMoneyGateway {
  id?: string;
  provider: string; // e.g. 'Afrimoney', 'Orange Money'
  merchant_number: string;
  merchant_name: string;
  dial_code_instructions: string;
  is_active: boolean;
  color?: string;
}

export interface BankAccountDetails {
  bank_name: string;
  account_name: string;
  account_number: string;
  swift_code?: string;
  branch_code?: string;
  instructions?: string;
}

export interface GivingConfig {
  currency_code: string; // 'SLE'
  currency_symbol: string; // 'SLE'
  funds: GivingFund[];
  mobile_gateways: MobileMoneyGateway[];
  bank_details: BankAccountDetails;
  card_payments_enabled: boolean;
  allow_custom_funds: boolean;
}

export interface PrayerRequest {
  id: string;
  member_name: string;
  request: string;
  date: string;
  is_anonymous: boolean;
  prayed_count: number;
}

export type EventCategory = 
  | 'Worship Service'
  | 'Special Service'
  | 'Conference'
  | 'Youth Event'
  | 'Community Outreach'
  | 'Prayer & Fasting'
  | 'Department Meeting'
  | 'Fellowship & Social';

export type EventTargetAudience = 
  | 'All Congregation'
  | 'Youth & Teens'
  | 'Men'
  | 'Women'
  | 'Leaders & Workers'
  | 'Children';

export interface MonthRecurrenceOverride {
  month: number; // 0-indexed month (0 = January, 1 = February, ..., 11 = December)
  week_number: number; // 1 = 1st, 2 = 2nd, 3 = 3rd, 4 = 4th, 5 = 5th / Last
  weekday?: number; // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
  is_skipped?: boolean;
}

export type EventRecurrence = 'one_time' | 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'nth_weekday_monthly' | 'quarterly' | 'yearly';

export interface EventRecurrenceRuleConfig {
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY' | 'CUSTOM';
  interval?: number; // Repeat interval e.g. every 1 month or 3 months
  days_of_week?: number[]; // Selected weekdays for weekly events e.g. [0] for Sun, [2] for Tue, [4] for Thu
  pattern?: 'NTH_WEEKDAY' | 'DAY_OF_MONTH' | 'ANCHORED_MONTHS';
  weekday?: number; // 0 = Sunday, ..., 6 = Saturday
  week_number?: number; // Default week occurrence e.g. 2 for 2nd Sunday
  starting_month?: number; // Starting month anchor (e.g., 11 for December)
  anchor_months?: number[]; // Array of 0-indexed month numbers e.g. [2, 5, 8, 11] for Mar, Jun, Sep, Dec
  month_overrides?: MonthRecurrenceOverride[]; // e.g., [{ month: 0, week_number: 1 }] for January = First Sunday
  start_date?: string;
  end_date?: string;
}

export interface EventOccurrence {
  id: string; // e.g. evt-1_2026-11-08
  event_id: string;
  event_title: string;
  event_level?: EventLevel;
  district_id?: string | null;
  branch_id?: string | null;
  occurrence_date: string; // YYYY-MM-DD
  start_time: string; // ISO string
  end_time: string; // ISO string
  status: 'scheduled' | 'cancelled' | 'completed' | 'rescheduled' | 'upcoming' | 'ongoing';
  is_modified?: boolean;
  modified_notes?: string;
  override_time?: string;
  override_location?: string;
  attendance_count?: number;
  category: EventCategory;
  location: string;
  organizer_name?: string;
  is_combined_service?: boolean;
  account_number?: string;
}

export interface OccurrenceOverride {
  id: string;
  event_id: string;
  occurrence_date: string; // YYYY-MM-DD
  action: 'cancel' | 'reschedule' | 'modify';
  new_start_time?: string;
  new_end_time?: string;
  new_location?: string;
  notes?: string;
}

export interface EventFundingTransaction {
  id: string;
  event_id: string;
  type: 'deposit' | 'treasury_allocation' | 'donation' | 'disbursement';
  amount: number;
  currency: string;
  contributor_or_payee: string;
  source_or_channel: 'church_treasury' | 'bank_wire' | 'mobile_money' | 'cash' | 'card';
  transaction_ref?: string;
  date: string;
  notes?: string;
  recorded_by?: string;
}

export interface EventAccount {
  event_id: string;
  event_title: string;
  account_number: string;
  account_name: string;
  bank_name: string;
  bank_account_number: string;
  mobile_money_merchant: string;
  donor_reference_code: string;
  currency: string;
  current_balance: number;
  target_budget: number;
  total_funded: number;
  total_disbursed: number;
  status: 'active' | 'reconciled' | 'closed';
  created_at: string;
  transactions: EventFundingTransaction[];
}

export interface EventRegistration {
  id: string;
  event_id: string;
  user_id?: string;
  member_id?: string;
  member_name: string;
  email: string;
  phone?: string;
  registered_at: string;
  checked_in_at?: string | null;
  status: 'confirmed' | 'cancelled' | 'waitlist' | 'checked_in' | 'absent' | 'attended';
}

export type EventRoleTitle = 
  | 'Event Manager'
  | 'Worship & Music Lead'
  | 'Logistics & Ushering'
  | 'Media & Live Stream'
  | 'Hospitality & Catering'
  | 'Prayer Coordinator'
  | 'Volunteer Worker';

export interface EventTeamRole {
  id: string;
  event_id: string;
  user_id?: string;
  member_name: string;
  role_title: EventRoleTitle;
  phone?: string;
  email?: string;
  assigned_at: string;
}

export interface EventTask {
  id: string;
  event_id: string;
  title: string;
  assignee_name?: string;
  due_date?: string;
  status: 'todo' | 'in_progress' | 'completed';
}

export interface EventScheduleItem {
  id: string;
  event_id: string;
  time_slot: string;
  activity_title: string;
  leader_or_minister?: string;
  notes?: string;
}

export interface EventExpense {
  id: string;
  event_id?: string;
  item_name?: string;
  category: string;
  estimated_cost?: number;
  actual_cost?: number;
  status?: 'planned' | 'paid' | 'pending';
  description?: string;
  quantity?: number;
  unit_price?: number;
  total_price?: number;
}

export type RequisitionStatus = 
  | 'draft'                    // Saved locally by Ministry Lead, not yet submitted for pastoral approval
  | 'pending_pastor_approval'  // Step 1: Submitted by Ministry Lead, awaiting Senior Pastor approval
  | 'pastor_approved'          // Step 2: Approved by Senior Pastor; forwarded to Finance Officer for final disbursement
  | 'pending_approval'         // Under Finance Officer review / triage
  | 'submitted_to_board'       // Escalated to Executive Board
  | 'approved'                 // Fully Authorized for disbursement
  | 'rejected'                 // Rejected with feedback
  | 'disbursed'                // Disbursed into department account by Finance Officer
  | 'reconciled'               // Department submitted spending report & receipts
  | 'settled'                  // Finance Officer audited receipts and settled in Good Standing
  | 'cancelled';

export interface RequisitionItem {
  id: string;
  item_name: string;
  quantity: number;
  unit_price: number;
  total_price: number;
}

export interface DepartmentRequisition {
  id: string;
  requisition_number: string; // e.g. REQ-2026-004
  branch_id?: string;
  ministry_id?: string;
  applicant_profile_id?: string;
  approval_request_id?: string;
  exchange_rate_to_base?: number;
  base_currency_code?: string;
  approved_at?: string | null;
  approved_by_profile_id?: string | null;
  vendor_quote_reference?: string | null;
  approval_request?: Record<string, any> | null;
  approval_steps?: Array<{
    id: string; step_number: number; required_permission_key: string;
    required_approvals: number; prohibit_submitter_approval: boolean;
    status: string; approvals_received: number; actor_can_decide: boolean;
    decisions?: Array<Record<string, any>>;
  }>;
  department_name: string; // e.g. 'Media & IT', 'Worship Team', 'Youth Ministry'
  applicant_id?: string;
  applicant_name: string;
  applicant_role?: string;
  title: string; // e.g. 'Purchase 2x Laptops and 4K Cameras'
  description?: string;
  requested_amount: number; // in SLE
  currency: string; // SLE
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: RequisitionStatus;
  created_at: string;
  needed_by_date?: string;
  items: RequisitionItem[];
  vendor_quote_url?: string;
  disbursement_method?: 'bank_transfer' | 'mobile_money' | 'cash';
  disbursement_account_info?: string;
  transaction_ref?: string;
  disbursed_at?: string;
  disbursed_by?: string;
  admin_notes?: string;

  // Step 1: Senior Pastor Approval
  pastor_approved_by?: string;
  pastor_approved_at?: string;
  pastor_approval_notes?: string;

  // Step 2: Finance Officer Triage & Board Approvals
  finance_officer_review_notes?: string;
  reviewed_at?: string;
  reviewed_by?: string;
  submitted_to_board_at?: string;
  board_approved_by?: string;
  board_approved_at?: string;
  board_notes?: string;

  // Step 3: Department Expenditure & Proof Upload
  actual_amount_spent?: number;
  unspent_balance_returned?: number;
  receipt_proof_url?: string; // Vendor Receipt photo/document
  receipt_notes?: string; // Itemized expenditure report by department
  reconciled_at?: string;
  reconciled_by?: string;

  // Step 4: Audit & Governance Compliance Rating
  audit_status?: 'good_standing' | 'flagged_discrepancy';
  audit_notes?: string;
  settled_at?: string;
  settled_by?: string;
}

export interface DepartmentFinancialStanding {
  department_name: string;
  total_requisitions: number;
  total_disbursed_amount: number;
  total_reconciled_amount: number;
  unspent_returned_amount: number;
  reconciliation_compliance_rate: number; // Percentage e.g. 100
  standing_status: 'Exemplary Standing (100%)' | 'Good Standing (80%+)' | 'Reconciliation Action Needed' | 'New Department';
  badge_color: string;
  pending_receipts_count: number;
}

export type ContributionCategory = 'welfare' | 'monthly_dues' | 'special_support' | 'pledge';

export type WelfareReason = 'marriage' | 'burial_bereavement' | 'sickness_medical' | 'naming_ceremony' | 'emergency_hardship' | 'general_welfare';

export type WelfareScopeType = 'church' | 'district' | 'branch';

export type GeneralWelfareCampaignKind = 'welfare_drive' | 'pledge_drive' | 'general_contribution';

export type GeneralWelfareTaskTargetScope = 'origin_scope_members' | 'all_assigned_branches' | 'pledge_optional';

export interface WelfareBranchQuota {
  id: string;
  campaign_id: string;
  branch_id: string;
  branch_name: string;
  district_id?: string | null;
  quota_amount: number;
  notes?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface GeneralWelfareCampaign {
  id: string;
  scope_type: WelfareScopeType;
  branch_id: string | null;
  district_id: string | null;
  scope_name: string;
  campaign_kind: GeneralWelfareCampaignKind;
  reason?: WelfareReason | null;
  beneficiary_member_id?: string | null;
  beneficiary_member_name?: string | null;
  title: string;
  description?: string | null;
  expected_amount_per_member: number;
  target_total_amount: number;
  currency_code: string;
  deadline?: string | null;
  status: 'draft' | 'active' | 'completed' | 'cancelled' | 'archived' | 'closed';
  task_target_scope: GeneralWelfareTaskTargetScope;
  branch_quotas: WelfareBranchQuota[];
  created_by_profile_id?: string | null;
  created_by_name?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface GeneralWelfarePassbookEntry {
  id: string;
  scope_type: WelfareScopeType;
  branch_id: string | null;
  district_id: string | null;
  scope_name?: string;
  campaign_id?: string | null;
  quota_branch_id?: string | null;
  quota_branch_name?: string | null;
  member_id?: string | null;
  member_name: string;
  member_branch_id?: string | null;
  welfare_card_number?: string | null;
  entry_source: 'member_contribution' | 'branch_quota_remittance';
  category: ContributionCategory;
  welfare_reason?: WelfareReason | null;
  special_support_purpose?: string | null;
  period_month_year?: string | null;
  pledged_amount?: number | null;
  amount: number;
  currency: string;
  date: string;
  payment_method: 'cash' | 'mobile_money' | 'bank_transfer' | 'card';
  transaction_ref?: string | null;
  financial_document_id?: string | null;
  recorded_by: string;
  recorded_by_profile_id?: string | null;
  notes?: string | null;
  created_at?: string;
}

export interface WelfareCampaignDrive {
  id: string;
  ministry_id?: string | null;
  department_name: string;
  beneficiary_member_id?: string;
  beneficiary_member_name: string;
  reason: WelfareReason;
  title: string;
  description?: string;
  expected_amount_per_member: number;
  target_total_amount: number;
  deadline: string;
  status: 'active' | 'completed' | 'closed';
  created_at: string;
  created_by: string;
}

export interface MemberContribution {
  id: string;
  ministry_id?: string | null;
  department_name: string;
  campaign_id?: string; // Optional link to dedicated WelfareCampaignDrive
  member_id: string;
  member_name: string;
  welfare_card_number?: string;
  category: ContributionCategory;
  welfare_reason?: WelfareReason;
  special_support_purpose?: string;
  period_month_year?: string;
  pledged_amount?: number;
  amount: number;
  currency: string;
  date: string;
  payment_method: 'cash' | 'mobile_money' | 'bank_transfer' | 'card';
  transaction_ref?: string;
  financial_document_id?: string | null;
  recorded_by: string;
  notes?: string;
}

export interface MemberWelfareCard {
  card_number: string;
  member_id: string;
  member_name: string;
  department_name: string;
  scope_type?: 'ministry' | WelfareScopeType;
  scope_id?: string | null;
  issued_date: string;
  status: 'Good Standing' | 'Dues Pending' | 'Restricted Standing' | 'Exempted';
  total_welfare_paid: number;
  total_dues_paid: number;
  total_support_paid: number;
  total_pledge_paid?: number;
  last_contribution_date?: string;
  currency?: string;
  current_cycle?: string;
  current_cycle_dues_paid?: number;
  expected_monthly_dues?: number;
  dues_months_paid?: string[];
  reciprocity_rate?: number;
  reciprocity_label?: string;
  verification_code?: string;
  entry_count?: number;
}

export interface DepartmentLedgerRecord {
  id: string;
  department_name: string;
  type: 'income' | 'expense';
  category: string;
  description: string;
  amount: number;
  currency: string;
  date: string;
  recorded_by: string;
  receipt_image_url?: string; // Scanned physical receipt image data URL or path
  vendor_name?: string;
  payment_method?: string;
  notes?: string;
  // Member Welfare & Contribution extensions
  member_id?: string;
  member_name?: string;
  contribution_category?: ContributionCategory;
  welfare_reason?: WelfareReason;
  welfare_card_number?: string;
  drive_id?: string;
}

export type PermissionKey = 
  | 'manage_finances'
  | 'approve_requisitions'
  | 'manage_events'
  | 'manage_event_budgets'
  | 'event_check_in'
  | 'manage_members'
  | 'manage_ministries'
  | 'manage_streams'
  | 'generate_reports';

export interface CustomRole {
  id: string;
  name: string;
  category: 'Spiritual' | 'Administration' | 'Operations' | 'Finance' | 'Creative & Media' | 'Youth & Children';
  ministry_id?: string;
  ministry_name?: string;
  description: string;
  responsibilities: string[];
  permissions: PermissionKey[];
  created_at: string;
  assigned_count?: number;
}

export interface MemberRoleAssignment {
  id: string;
  profile_id?: string;
  member_id?: string;
  member_name: string;
  role_id: string;
  role_name: string;
  ministry_id?: string;
  ministry_name?: string;
  assigned_at: string;
  assigned_by: string;
}

export interface MinistryMember {
  id: string;
  ministry_id: string;
  member_id: string;
  role_title: string;
  duty: string;
  status: 'active' | 'on_leave' | 'in_training' | 'inactive';
  joined_at: string;
  created_by?: string;
  created_by_profile_id?: string | null;
}

export type MinistryJoinRequestStatus = 'pending' | 'approved' | 'declined' | 'withdrawn';

export interface MinistryJoinRequest {
  id: string;
  ministry_id: string;
  ministry_name: string;
  member_id: string;
  applicant_name: string;
  applicant_email: string;
  applicant_phone: string;
  preferred_roles: string[];
  availability: string;
  note: string;
  status: MinistryJoinRequestStatus;
  created_at: string;
  updated_at?: string;
  reviewed_by_id?: string;
  reviewed_by_name?: string;
  reviewed_at?: string;
  review_note?: string;
  assigned_role_title?: string;
  assigned_duty?: string;
}

export interface ProformaLineItem {
  id: string;
  description: string;
  quantity: number;
  unit_price: number;
  total_price: number;
  category?: string;
}

export type EventBudgetApprovalStatus = 'draft' | 'pending_approval' | 'approved' | 'rejected' | 'disbursed';

export interface EventBudgetApproval {
  event_id: string;
  event_title: string;
  status: EventBudgetApprovalStatus;
  total_budget: number;
  total_actual?: number;
  submitted_by: string;
  submitted_at: string;
  approved_by?: string;
  approved_at?: string;
  disbursed_by?: string;
  disbursed_at?: string;
  transaction_ref?: string;
  disbursement_channel?: string;
  rejection_reason?: string;
  notes?: string;
  invoice_number?: string;
  invoice_date?: string;
  items_breakdown?: ProformaLineItem[];
}






// RES-INT-001: Church resource library
export type ChurchResourceType = 'document' | 'video' | 'audio' | 'image' | 'link';
export type ChurchResourceVisibility = 'public' | 'members_only' | 'staff_only';
export type ChurchResourceStatus = 'draft' | 'published' | 'archived';

export interface ChurchResource {
  id: string;
  branch_id?: string | null;
  title: string;
  description: string;
  category: string;
  resource_type: ChurchResourceType;
  resource_url: string;
  visibility: ChurchResourceVisibility;
  status: ChurchResourceStatus;
  created_by?: string;
  created_by_profile_id?: string | null;
  created_at: string;
  updated_at: string;
}

// RES-INT-001: Event-linked feedback surveys
export type EventSurveyStatus = 'draft' | 'active' | 'published' | 'closed' | 'archived';
export type EventSurveyRespondentScope = 'all_members' | 'registrants' | 'attendees';
export type EventSurveyQuestionType =
  | 'short_text'
  | 'long_text'
  | 'single_choice'
  | 'multiple_choice'
  | 'checkbox'
  | 'number'
  | 'date'
  | 'rating'
  | 'yes_no';

export interface EventSurvey {
  id: string;
  event_id: string;
  title: string;
  description: string;
  respondent_scope: EventSurveyRespondentScope;
  status: EventSurveyStatus;
  opens_at?: string | null;
  closes_at?: string | null;
  created_by?: string;
  created_at: string;
  updated_at: string;
}

export interface EventSurveyQuestion {
  id: string;
  survey_id: string;
  question_text: string;
  question_type: EventSurveyQuestionType;
  is_required: boolean;
  options: string[];
  sort_order: number;
  created_at: string;
}

export interface EventSurveyResponse {
  id: string;
  survey_id: string;
  member_id: string;
  submitted_at: string;
}

export interface EventSurveyAnswer {
  id: string;
  response_id: string;
  question_id: string;
  answer_value: string | number | boolean | string[];
  created_at: string;
}

// WEB-CMS-001: Public Website Content Management System (Super Admin only)
export type PublicWebsitePageKey =
  | '/about'
  | '/leadership'
  | '/locations'
  | '/ministries'
  | '/events'
  | '/media'
  | '/news'
  | '/contact'
  | '/give';

export interface PublicWebsiteHeroConfig {
  eyebrow: string;
  titleLine1: string;
  titleHighlight: string;
  titleLine2: string;
  description: string;
  backgroundImageUrl: string;
  primaryCtaLabel: string;
  secondaryCtaLabel: string;
  bottomNote: string;
  badgeTop: string;
  badgeBottom: string;
}

export interface PublicWebsiteWelcomeConfig {
  eyebrow: string;
  headingLine1: string;
  headingLine2: string;
  headingHighlight: string;
  paragraphs: string[];
  imageUrl: string;
  imageCaption: string;
  ctaLabel: string;
}

export interface PublicWebsiteWorshipConfig {
  eyebrow: string;
  headingLine1: string;
  headingLine2: string;
  headingHighlight: string;
  description: string;
  ctaLabel: string;
  cardTitle: string;
  cardDescription: string;
  cardLinkLabel: string;
}

export interface PublicWebsiteCtaConfig {
  eyebrow: string;
  headingLine1: string;
  headingLine2: string;
  description: string;
  primaryButtonLabel: string;
  secondaryLinkLabel: string;
}

export interface PublicWebsiteAboutValue {
  id: string;
  title: string;
  description: string;
}

export interface PublicWebsiteAboutConfig {
  eyebrow: string;
  title: string;
  history: string;
  imageUrl?: string;
  imageCaption?: string;
  vision: string;
  mission: string;
  values: PublicWebsiteAboutValue[];
}

export interface PublicWebsiteLeadershipSectionConfig {
  eyebrow: string;
  lead: string;
}

export interface PublicWebsiteLeader {
  id: string;
  full_name: string;
  role_title: string;
  ministry_focus: string;
  bio: string;
  portrait_url: string | null;
  crest_kind: 'presbytery' | 'council' | null;
  action_label: string;
  action_to: string;
  sort_order: number;
  is_published: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface PublicWebsiteMediaItem {
  id: string;
  title: string;
  speaker: string;
  series: string;
  published_date: string;
  media_type: 'video' | 'audio' | 'sermon_notes';
  media_url: string;
  thumbnail_url: string;
  summary: string;
  duration?: string;
  file_size_bytes?: number;
  is_published: boolean;
}

export interface PublicWebsiteNewsItem {
  id: string;
  title: string;
  category: string;
  published_date: string;
  summary: string;
  body: string;
  image_url?: string;
  views_count?: number;
  is_published: boolean;
}

export interface PublicNewsSubscriptionResult {
  subscribed: boolean;
  already_subscribed: boolean;
  masked_email: string;
  subscribed_at: string;
  consent_confirmed?: boolean;
  consented_at?: string | null;
  unsubscribe_token?: string | null;
}

export interface PublicNewsUnsubscribeResult {
  unsubscribed: boolean;
  masked_email?: string | null;
  unsubscribed_at: string;
  message: string;
}

export interface PublicWebsiteGivingChannel {
  id: string;
  title: string;
  account_label: string;
  details: string;
  instructions: string;
  is_published: boolean;
}

export interface PublicWebsiteContactConfig {
  eyebrow: string;
  title: string;
  description: string;
  email: string;
  phone: string;
  officeAddress: string;
  officeHours: string;
  enquiryTitle: string;
  enquiryBody: string;
}

export interface PublicWebsiteGivingConfig {
  eyebrow: string;
  title: string;
  introText: string;
  verifiedNotice: string;
  channels: PublicWebsiteGivingChannel[];
}

export interface PublicWebsiteSiteBranding {
  logoUrl: string;
  brandTitle: string;
  brandSubtitle: string;
  syncWithChurchSettings: boolean;
}

export interface PublicWebsiteSocialGroupsSectionConfig {
  eyebrow: string;
  title: string;
  lead: string;
  showCategoryFilter: boolean;
  showBranchInfo: boolean;
  showMeetingSchedule: boolean;
  joinCtaTitle: string;
  joinCtaBody: string;
  joinCtaButtonLabel: string;
}

export interface PublicWebsiteLocationsSectionConfig {
  eyebrow: string;
  title: string;
  lead: string;
  heroImageUrl?: string;
  standaloneHeading: string;
  standaloneSubtext: string;
  showSearchFilter: boolean;
  showServiceTimes: boolean;
  showDirectoryMetrics: boolean;
  visitCtaTitle: string;
  visitCtaBody: string;
  visitCtaButtonLabel: string;
}

export interface PublicWebsiteEventsSectionConfig {
  eyebrow: string;
  title: string;
  lead: string;
  showDirectoryMetrics: boolean;
  showFilters: boolean;
  showRecurrenceInfo: boolean;
  showRegistrationInfo: boolean;
  ctaTitle: string;
  ctaBody: string;
  ctaButtonLabel: string;
}

export interface PublicWebsiteMediaSectionConfig {
  eyebrow: string;
  title: string;
  lead: string;
  liveScope: 'all_branches' | 'main_branch_only';
  showLiveSection: boolean;
  showUpcomingBroadcasts: boolean;
  showRecentSermons: boolean;
  showAudioResources: boolean;
  enableShareButton: boolean;
  enableLiveChat?: boolean;
  enablePrayerRequests?: boolean;
  offlineStandbyNote: string;
  ctaTitle: string;
  ctaBody: string;
  ctaButtonLabel: string;
}

export interface PublicWebsiteCmsContent {
  siteBranding: PublicWebsiteSiteBranding;
  pageSubtitles: Record<PublicWebsitePageKey, string>;
  homeHero: PublicWebsiteHeroConfig;
  homeWelcome: PublicWebsiteWelcomeConfig;
  homeWorship: PublicWebsiteWorshipConfig;
  homeCta: PublicWebsiteCtaConfig;
  about: PublicWebsiteAboutConfig;
  leadershipSection: PublicWebsiteLeadershipSectionConfig;
  socialGroupsSection: PublicWebsiteSocialGroupsSectionConfig;
  locationsSection: PublicWebsiteLocationsSectionConfig;
  eventsSection: PublicWebsiteEventsSectionConfig;
  mediaSection: PublicWebsiteMediaSectionConfig;
  mediaItems: PublicWebsiteMediaItem[];
  newsItems: PublicWebsiteNewsItem[];
  contact: PublicWebsiteContactConfig;
  giving: PublicWebsiteGivingConfig;
  footerTagline: string;
  footerOfficeNote: string;
  updated_at?: string;
}

export type ContactInquiryCategory =
  | 'general'
  | 'prayer'
  | 'first_visit'
  | 'pastoral_care'
  | 'membership'
  | 'media_events';

export type ContactInquiryConfidentialityTier = 'standard' | 'pastoral_confidential';

export type ContactInquiryStatus = 'new' | 'in_progress' | 'responded' | 'archived';

export interface PublicContactInquiry {
  id: string;
  reference_code: string;
  full_name: string;
  email: string;
  phone?: string | null;
  category: ContactInquiryCategory;
  confidentiality_tier?: ContactInquiryConfidentialityTier;
  branch_id?: string | null;
  branch_name?: string | null;
  subject?: string | null;
  message: string;
  status: ContactInquiryStatus;
  assigned_to_profile_id?: string | null;
  assigned_to_name?: string | null;
  staff_notes?: string | null;
  response_summary?: string | null;
  responded_at?: string | null;
  responded_by_profile_id?: string | null;
  responded_by_name?: string | null;
  created_at: string;
  updated_at: string;
}

export interface SubmitPublicContactInquiryInput {
  fullName: string;
  email: string;
  phone?: string | null;
  category: ContactInquiryCategory;
  branchId?: string | null;
  subject?: string | null;
  message: string;
  idempotencyKey?: string | null;
}

export interface PublicContactInquiryReceipt {
  inquiry_id: string;
  reference_code: string;
  status: ContactInquiryStatus;
  category: ContactInquiryCategory;
  confidentiality_tier?: ContactInquiryConfidentialityTier;
  branch_id?: string | null;
  branch_name?: string | null;
  submitted_at: string;
}


