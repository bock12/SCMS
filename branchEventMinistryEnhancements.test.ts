import { beforeEach, describe, expect, test } from 'bun:test';
import type { ChurchEvent } from './types';

const values = new Map<string, string>();
const memoryStorage = {
  getItem(key: string) { return values.get(key) ?? null; },
  setItem(key: string, value: string) { values.set(key, String(value)); },
  removeItem(key: string) { values.delete(key); },
  clear() { values.clear(); },
  key(index: number) { return [...values.keys()][index] ?? null; },
  get length() { return values.size; }
};

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: memoryStorage
});

if (typeof (globalThis as any).window === 'undefined') {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      dispatchEvent: () => true,
      addEventListener: () => {},
      removeEventListener: () => {},
      location: { reload: () => {} }
    }
  });
}

const { supabase } = await import('./supabaseClient');
const {
  createChurchBranch,
  updateChurchBranch,
  setBranchGeofenceRadius,
  getBranchGovernanceData,
  normalizeChurchBranch,
  sanitizeBranchImageUrl,
  sanitizeBranchGalleryImages
} = await import('./branchManagementService');
const {
  createMinistryDefinition,
  updateMinistryDefinition,
  setMinistryImageUrl
} = await import('./ministryDefinitionService');
const {
  resolveEventLevel,
  getEventLevelMeta,
  generateEventOccurrences,
  projectEventToNextUpcomingCycle,
  formatEventRecurrenceSummary
} = await import('./eventAccountService');
const { submitPublicEventRsvp } = await import('./eventRegistrationService');

beforeEach(async () => {
  memoryStorage.clear();
  await supabase.auth.signOut();
});

async function signInAsChurchAdmin() {
  await supabase.from('profile_role_assignments').delete().eq('profile_id', 'usr-admin-1');
  await supabase.from('profile_role_assignments').insert({
    id: 'actor-church-admin-enhancements',
    profile_id: 'usr-admin-1',
    role_id: 'mock-role-admin',
    scope_type: 'church',
    branch_id: null,
    district_id: null,
    assigned_at: '2026-01-01T00:00:00.000Z',
    expires_at: null,
    is_active: true
  });
  const signIn = await supabase.auth.signInWithPassword({
    email: 'admin@faithconnect.church',
    password: 'password123'
  });
  expect(signIn.error).toBeNull();
}

async function signInAsDistrictAdmin(districtId: string) {
  await supabase.from('profile_role_assignments').delete().eq('profile_id', 'usr-bishop-1');
  await supabase.from('profile_role_assignments').insert({
    id: 'actor-district-admin-enhancements',
    profile_id: 'usr-bishop-1',
    role_id: 'mock-role-district-admin',
    scope_type: 'district',
    branch_id: null,
    district_id: districtId,
    assigned_at: '2026-01-01T00:00:00.000Z',
    expires_at: null,
    is_active: true
  });
  const signIn = await supabase.auth.signInWithPassword({
    email: 'bishop@faithconnect.church',
    password: 'password123'
  });
  expect(signIn.error).toBeNull();
}

describe('Dedicated Branch Pages: profile details, image sanitization, and persistence', () => {
  test('sanitizeBranchImageUrl and sanitizeBranchGalleryImages reject unsafe URLs, deduplicate, and cap gallery at 12 photos', () => {
    expect(sanitizeBranchImageUrl('https://cdn.example.org/sanctuary.jpg')).toBe('https://cdn.example.org/sanctuary.jpg');
    expect(sanitizeBranchImageUrl('/assets/branch-cover.png')).toBe('/assets/branch-cover.png');
    expect(sanitizeBranchImageUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeBranchImageUrl('data:text/html;base64,PHNjcmlwdD4=')).toBeNull();

    const rawGallery = [
      'https://cdn.example.org/photo-1.jpg',
      'https://cdn.example.org/photo-1.jpg',
      'javascript:evil()',
      ...Array.from({ length: 15 }, (_, idx) => `https://cdn.example.org/campus-${idx + 2}.jpg`)
    ];
    const sanitized = sanitizeBranchGalleryImages(rawGallery);
    expect(sanitized.length).toBe(12);
    expect(sanitized[0]).toBe('https://cdn.example.org/photo-1.jpg');
    expect(sanitized[1]).toBe('https://cdn.example.org/campus-2.jpg');
  });

  test('createChurchBranch and updateChurchBranch persist branch description, phone, email, cover photo, and gallery images', async () => {
    await signInAsChurchAdmin();

    const created = await createChurchBranch({
      district_id: 'dist-1',
      name: 'Grace Sanctuary Annex',
      address: '45 King Harman Road',
      city: 'Freetown',
      state: 'Western Area',
      is_main_branch: false,
      description: 'Warm neighborhood congregation with Sunday morning and Wednesday evening fellowship.',
      phone: '+232 76 555 010',
      email: 'annex@fhbc.church',
      image_url: 'https://cdn.example.org/annex-cover.webp',
      gallery_images: [
        'https://cdn.example.org/annex-interior.webp',
        'https://cdn.example.org/annex-choir.webp'
      ]
    });

    expect(created.description).toBe('Warm neighborhood congregation with Sunday morning and Wednesday evening fellowship.');
    expect(created.phone).toBe('+232 76 555 010');
    expect(created.email).toBe('annex@fhbc.church');
    expect(created.image_url).toBe('https://cdn.example.org/annex-cover.webp');
    expect(created.gallery_images).toEqual([
      'https://cdn.example.org/annex-interior.webp',
      'https://cdn.example.org/annex-choir.webp'
    ]);

    const updated = await updateChurchBranch({
      id: created.id,
      district_id: 'dist-1',
      name: created.name,
      address: created.address,
      city: created.city,
      state: created.state,
      is_main_branch: false,
      description: 'Updated sanctuary hours and youth fellowship auditorium.',
      phone: '+232 76 555 099',
      email: 'connect-annex@fhbc.church',
      image_url: null,
      gallery_images: ['https://cdn.example.org/annex-new.webp']
    });

    expect(updated.description).toBe('Updated sanctuary hours and youth fellowship auditorium.');
    expect(updated.phone).toBe('+232 76 555 099');
    expect(updated.email).toBe('connect-annex@fhbc.church');
    expect(updated.image_url).toBeNull();
    expect(updated.gallery_images).toEqual(['https://cdn.example.org/annex-new.webp']);

    const { branches } = await getBranchGovernanceData();
    const persisted = normalizeChurchBranch(branches.find(b => b.id === created.id));
    expect(persisted.email).toBe('connect-annex@fhbc.church');
    expect(persisted.gallery_images).toEqual(['https://cdn.example.org/annex-new.webp']);
  });

  test('set_church_branch_details blocks district_admin from editing branches outside their assigned district', async () => {
    await signInAsDistrictAdmin('dist-1');

    const { error } = await supabase.rpc('set_church_branch_details', {
      p_branch_id: 'branch-3',
      p_description: 'Unauthorized cross-district edit',
      p_phone: '+1 555 0000',
      p_email: 'blocked@fhbc.church',
      p_image_url: null,
      p_gallery_images: []
    });
    expect(error).toBeTruthy();
  });
});

describe('Ministry & Department Editing Controls', () => {
  test('updateMinistryDefinition updates fields and setMinistryImageUrl safely updates or removes photos', async () => {
    await signInAsChurchAdmin();

    const created = await createMinistryDefinition({
      branch_id: 'branch-1',
      name: 'Sanctuary Media Department',
      description: 'Audio, lighting, and livestream team.',
      category: 'Media & Production',
      meeting_time: 'Saturdays · 4:00 PM',
      type: 'service_department',
      roles_and_responsibilities: ['Manage soundboard'],
      leader_id: null
    });

    const updated = await updateMinistryDefinition(created.id, {
      name: 'Sanctuary Media & Broadcast Guild',
      category: 'Media & Production',
      description: 'Updated ministry description with weekly rehearsal times.',
      meeting_time: 'Thursdays · 5:30 PM',
      type: 'service_department',
      leader_id: null,
      roles_and_responsibilities: ['Lead broadcast audio', 'Coordinate sanctuary cameras']
    });

    expect(updated.name).toBe('Sanctuary Media & Broadcast Guild');
    expect(updated.category).toBe('Media & Production');
    expect(updated.meeting_time).toBe('Thursdays · 5:30 PM');
    expect(updated.branch_id).toBe('branch-1');
    expect(updated.roles_and_responsibilities).toEqual(['Lead broadcast audio', 'Coordinate sanctuary cameras']);

    const withPhoto = await setMinistryImageUrl(created.id, 'https://cdn.example.org/choir-photo.jpg');
    expect(withPhoto.image_url).toBe('https://cdn.example.org/choir-photo.jpg');

    const withoutPhoto = await setMinistryImageUrl(created.id, null);
    expect(withoutPhoto.image_url).toBeNull();
  });
});

describe('Three-Tier Organizational Event Levels', () => {
  test('resolveEventLevel and getEventLevelMeta classify branch, district, and general church events accurately', () => {
    expect(resolveEventLevel({ event_level: 'church', branch_id: 'branch-1' })).toBe('church');
    expect(resolveEventLevel({ event_level: 'district', district_id: 'dist-1', branch_id: 'branch-1' })).toBe('district');
    expect(resolveEventLevel({ event_level: 'branch', branch_id: 'branch-1' })).toBe('branch');

    expect(resolveEventLevel({ branch_id: 'branch-2' })).toBe('branch');
    expect(resolveEventLevel({ branch_id: null, district_id: 'dist-1' })).toBe('district');
    expect(resolveEventLevel({ branch_id: null, district_id: null })).toBe('church');

    expect(getEventLevelMeta('branch').label).toBe('Branch Level');
    expect(getEventLevelMeta('district').label).toBe('District Level');
    expect(getEventLevelMeta('church').label).toBe('General Church');
  });

  test('generateEventOccurrences propagates event_level, district_id, and branch_id to one-time and recurring occurrences', () => {
    const districtQuarterlyEvent: ChurchEvent = {
      id: 'evt-dist-q1',
      title: 'Western District Quarterly Combined Service',
      category: 'Combined Service',
      target_audience: 'All District Branches',
      start_time: '2026-12-20T09:00:00.000Z',
      end_time: '2026-12-20T12:30:00.000Z',
      branch_id: 'branch-1',
      district_id: 'dist-1',
      event_level: 'district',
      is_virtual: false,
      organizer_name: 'District Overseer',
      description: 'Quarterly combined worship gathering for all branches in the district.',
      status: 'upcoming',
      registered_count: 180,
      recurrence: 'one_time'
    };

    const districtOccs = generateEventOccurrences(
      districtQuarterlyEvent,
      new Date('2026-12-01T00:00:00.000Z'),
      new Date('2026-12-31T23:59:59.000Z')
    );
    expect(districtOccs.length).toBe(1);
    expect(districtOccs[0].event_level).toBe('district');
    expect(districtOccs[0].district_id).toBe('dist-1');
    expect(districtOccs[0].branch_id).toBe('branch-1');

    const churchConference: ChurchEvent = {
      id: 'evt-church-easter',
      title: 'Annual General Easter Retreat',
      category: 'Retreat & Conference',
      target_audience: 'General Church',
      start_time: '2026-12-13T08:30:00.000Z',
      end_time: '2026-12-13T17:00:00.000Z',
      branch_id: null,
      district_id: null,
      event_level: 'church',
      is_virtual: false,
      organizer_name: 'National Presbytery',
      description: 'Church-wide retreat across all districts and branches.',
      status: 'upcoming',
      registered_count: 650,
      recurrence: 'weekly',
      recurrence_config: { frequency: 'WEEKLY', days_of_week: [0] }
    };

    const churchOccs = generateEventOccurrences(
      churchConference,
      new Date('2026-12-10T00:00:00.000Z'),
      new Date('2026-12-22T23:59:59.000Z')
    );
    expect(churchOccs.length).toBeGreaterThanOrEqual(2);
    expect(churchOccs.every(o => o.event_level === 'church' && o.district_id === null)).toBe(true);
  });

  test('projectEventToNextUpcomingCycle advances past recurring events cleanly without DB writes and filters expired one-time or cancelled events', () => {
    const referenceNowMs = Date.parse('2026-12-08T12:00:00.000Z');

    const pastWeekly: ChurchEvent = {
      id: 'evt-past-weekly',
      title: 'Sunday Worship Service',
      category: 'Worship Service',
      target_audience: 'All Members',
      start_time: '2026-11-29T09:00:00.000Z',
      end_time: '2026-11-29T11:30:00.000Z',
      branch_id: 'branch-1',
      district_id: 'dist-1',
      event_level: 'branch',
      is_virtual: true,
      organizer_name: 'Worship Team',
      description: 'Weekly worship.',
      status: 'upcoming',
      registered_count: 120,
      recurrence: 'weekly'
    };

    const projectedWeekly = projectEventToNextUpcomingCycle(pastWeekly, referenceNowMs);
    expect(projectedWeekly).not.toBeNull();
    expect(new Date(projectedWeekly!.start_time).getTime()).toBeGreaterThan(referenceNowMs);
    expect(projectedWeekly!.status).toBe('upcoming');
    expect(projectedWeekly!.event_level).toBe('branch');

    const pastOneTime: ChurchEvent = {
      ...pastWeekly,
      id: 'evt-past-onetime',
      recurrence: 'one_time'
    };
    expect(projectEventToNextUpcomingCycle(pastOneTime, referenceNowMs)).toBeNull();

    const cancelledRecurring: ChurchEvent = {
      ...pastWeekly,
      id: 'evt-cancelled',
      status: 'cancelled'
    };
    expect(projectEventToNextUpcomingCycle(cancelledRecurring, referenceNowMs)).toBeNull();

    expect(formatEventRecurrenceSummary({ recurrence: 'one_time' })).toBe('One-time programme');
    expect(
      formatEventRecurrenceSummary({
        recurrence: 'weekly',
        start_time: '2026-12-06T09:00:00.000Z',
        end_time: '2026-12-06T11:30:00.000Z'
      })
    ).toBe('Weekly');
  });
});

describe('Public Event RSVP (No Portal Access) & Branch Pastor Profiles', () => {
  test('submitPublicEventRsvp confirms seats, prevents duplicate emails, enforces waitlist, and rejects closed events without portal login', async () => {
    await supabase.auth.signOut();

    const rsvp1 = await submitPublicEventRsvp({
      eventId: 'evt-2',
      fullName: 'Abigail Mensah',
      email: 'abigail.mensah@example.org',
      phone: '+1 (212) 555-0199'
    });
    expect(rsvp1.status).toBe('confirmed');
    expect(rsvp1.attendee_name).toBe('Abigail Mensah');
    expect(rsvp1.registered_count).toBe(183);

    await expect(
      submitPublicEventRsvp({
        eventId: 'evt-2',
        fullName: 'Abigail Mensah',
        email: 'ABIGAIL.MENSAH@example.org'
      })
    ).rejects.toThrow(/already has an active RSVP/i);

    await signInAsChurchAdmin();
    await supabase.from('events').update({ registered_count: 60 }).eq('id', 'evt-3');
    await supabase.auth.signOut();
    const waitlistRsvp = await submitPublicEventRsvp({
      eventId: 'evt-3',
      fullName: 'Samuel Peters',
      email: 'samuel.peters@example.org'
    });
    expect(waitlistRsvp.status).toBe('waitlist');
    expect(waitlistRsvp.registered_count).toBe(61);

    await signInAsChurchAdmin();
    await supabase.from('events').update({ status: 'completed' }).eq('id', 'evt-5');
    await supabase.auth.signOut();
    await expect(
      submitPublicEventRsvp({
        eventId: 'evt-5',
        fullName: 'Visitor Name',
        email: 'visitor@example.org'
      })
    ).rejects.toThrow(/closed/i);

    await signInAsChurchAdmin();
    const { data: rosterRows } = await supabase
      .from('event_registrations')
      .select('*')
      .eq('event_id', 'evt-2');
    const abigailRow = (rosterRows || []).find((r: any) => r.email === 'abigail.mensah@example.org');
    expect(abigailRow).toBeTruthy();
    expect(abigailRow.member_id).toBeNull();
    expect(abigailRow.status).toBe('confirmed');
  });

  test('updateChurchBranch persists branch pastor profile and contact details and rejects unsafe portrait URLs', async () => {
    await signInAsChurchAdmin();

    const updated = await updateChurchBranch({
      id: 'branch-2',
      district_id: 'dist-1',
      name: 'Living Waters Sanctuary',
      address: '45 River Road',
      city: 'Philadelphia',
      state: 'PA',
      is_main_branch: false,
      pastor_name: 'Pastor Miriam Vance',
      pastor_title: 'Lead Campus Pastor',
      pastor_bio: 'Shepherding families in Philadelphia with Scripture teaching and local outreach.',
      pastor_photo_url: 'https://cdn.example.org/pastors/miriam-vance.jpg',
      pastor_phone: '+1 (215) 555-0192',
      pastor_email: 'miriam.vance@faithhealingbiblechurch.org'
    });

    expect(updated.pastor_name).toBe('Pastor Miriam Vance');
    expect(updated.pastor_title).toBe('Lead Campus Pastor');
    expect(updated.pastor_phone).toBe('+1 (215) 555-0192');
    expect(updated.pastor_email).toBe('miriam.vance@faithhealingbiblechurch.org');
    expect(updated.pastor_photo_url).toBe('https://cdn.example.org/pastors/miriam-vance.jpg');

    const { data: persisted } = await supabase.from('church_branches').select('*').eq('id', 'branch-2').single();
    const normalized = normalizeChurchBranch(persisted);
    expect(normalized.pastor_name).toBe('Pastor Miriam Vance');
    expect(normalized.pastor_email).toBe('miriam.vance@faithhealingbiblechurch.org');

    await expect(
      updateChurchBranch({
        id: 'branch-2',
        district_id: 'dist-1',
        name: 'Living Waters Sanctuary',
        address: '45 River Road',
        city: 'Philadelphia',
        state: 'PA',
        pastor_name: 'Pastor Miriam Vance',
        pastor_photo_url: 'javascript:alert(1)'
      })
    ).rejects.toThrow(/valid HTTPS URL/i);
  });

  test('syncPastRecurringEventsAutomatically projects expired recurring events without mutating the source object', async () => {
    const { syncPastRecurringEventsAutomatically } = await import('./eventAccountService');
    const pastWeekly: ChurchEvent = {
      id: 'evt-read-only-projection',
      title: 'Read-only recurring event',
      category: 'Worship Service',
      target_audience: 'All Members',
      start_time: '2026-12-01T09:00:00.000Z',
      end_time: '2026-12-01T11:30:00.000Z',
      branch_id: 'branch-1',
      event_level: 'branch',
      is_virtual: false,
      organizer_name: 'Worship Team',
      description: 'Weekly worship.',
      status: 'upcoming',
      registered_count: 0,
      recurrence: 'weekly'
    };
    const originalStart = pastWeekly.start_time;
    const projected = await syncPastRecurringEventsAutomatically([pastWeekly]);
    expect(projected[0].start_time).not.toBe(originalStart);
    expect(pastWeekly.start_time).toBe(originalStart);
    expect(projected[0].id).toBe(pastWeekly.id);
  });
});



describe('Protected event registration mock RPC', () => {
  test('member RSVP and cancellation use the protected RPC and keep the event registration count in sync', async () => {
    await signInAsChurchAdmin();
    const { createChurchEvent } = await import('./eventManagementService');
    const { registerEventMember, cancelEventRegistration } = await import('./eventRegistrationService');
    const event = await createChurchEvent({
      event_level: 'branch',
      branch_id: 'branch-1',
      title: 'Protected RSVP count lifecycle',
      start_time: '2027-02-10T09:00:00.000Z',
      end_time: '2027-02-10T11:00:00.000Z',
      max_attendees: 2
    });

    const before = await supabase.from('events').select('*').eq('id', event.id).single();
    const registration = await registerEventMember({
      eventId: event.id,
      memberId: 'usr-admin-1',
      email: 'admin@faithconnect.church'
    });
    expect(registration.status).toBe('confirmed');

    const afterRegister = await supabase.from('events').select('*').eq('id', event.id).single();
    expect(afterRegister.data.registered_count).toBe(Number(before.data.registered_count || 0) + 1);

    const cancelled = await cancelEventRegistration(registration.id);
    expect(cancelled.status).toBe('cancelled');

    const afterCancel = await supabase.from('events').select('*').eq('id', event.id).single();
    expect(afterCancel.data.registered_count).toBe(Number(before.data.registered_count || 0));
  });
});

describe('Protected member event self-check-in mock RPC', () => {
  test('checks in only the signed-in member and creates one attendance record', async () => {
    await signInAsChurchAdmin();
    const { createChurchEvent } = await import('./eventManagementService');
    const { selfCheckInEvent, createEventCheckInChallenge } = await import('./eventRegistrationService');
    const branchData = await getBranchGovernanceData();
    const branch = branchData.branches.find(item => item.id === 'branch-1');
    expect(branch).toBeDefined();
    if (!branch) return;
    await updateChurchBranch({
      id: branch.id, district_id: branch.district_id, name: branch.name,
      address: branch.address, city: branch.city, state: branch.state,
      is_main_branch: branch.is_main_branch, latitude: 8.484, longitude: -13.229
    });
    await setBranchGeofenceRadius(branch.id, 250);
    const event = await createChurchEvent({
      event_level: 'branch', branch_id: 'branch-1',
      title: 'Member self-check-in lifecycle',
      start_time: '2027-03-10T09:00:00.000Z',
      end_time: '2027-03-10T11:00:00.000Z', max_attendees: 1
    });
    const firstChallenge = await createEventCheckInChallenge(event.id, '2027-03-10');
    const rotatedChallenge = await createEventCheckInChallenge(event.id, '2027-03-10');
    expect(rotatedChallenge.token).not.toBe(firstChallenge.token);

    await expect(selfCheckInEvent({
      eventId: event.id, occurrenceDate: '2027-03-10',
      latitude: 8.484, longitude: -13.229, accuracyMeters: 5,
      challengeToken: firstChallenge.token
    })).rejects.toThrow('expired or been replaced');

    await expect(selfCheckInEvent({
      eventId: event.id, occurrenceDate: '2027-03-10',
      latitude: 8.494, longitude: -13.229, accuracyMeters: 5,
      challengeToken: rotatedChallenge.token
    })).rejects.toThrow('outside the configured');
    const first = await selfCheckInEvent({
      eventId: event.id, occurrenceDate: '2027-03-10',
      latitude: 8.484, longitude: -13.229, accuracyMeters: 5,
      challengeToken: rotatedChallenge.token
    });
    expect(first.member_id).toBe('usr-admin-1');
    expect(first.status).toBe('checked_in');
    const second = await selfCheckInEvent({ eventId: event.id, occurrenceDate: '2027-03-10', latitude: 8.484, longitude: -13.229, accuracyMeters: 5, challengeToken: rotatedChallenge.token });
    expect(second.id).toBe(first.id);
    const { data: persisted } = await supabase.from('events').select('*').eq('id', event.id).single();
    expect(persisted.registered_count).toBe(1);
  });
});

describe('Protected event authoring mock RPC', () => {
  test('creates, updates, and cancels events while preserving recurrence and history', async () => {
    await signInAsChurchAdmin();
    const { createChurchEvent, updateChurchEvent, cancelChurchEvent } = await import('./eventManagementService');
    const created = await createChurchEvent({
      event_level: 'branch',
      branch_id: 'branch-1',
      title: 'Mock protected event',
      start_time: '2027-01-10T09:00:00.000Z',
      end_time: '2027-01-10T11:00:00.000Z',
      recurrence: 'monthly',
      recurrence_pattern: 'First Sunday',
      recurrence_nth: 1,
      recurrence_weekday: 0,
      excluded_months: [0, 7],
      recurrence_config: { interval: 1 }
    });
    expect(created.id).toBeTruthy();
    expect(created.status).toBe('upcoming');
    expect(created.district_id).toBe('dist-1');
    expect(created.recurrence).toBe('monthly');
    expect(created.excluded_months).toEqual([0, 7]);

    const updated = await updateChurchEvent(created.id, {
      title: 'Updated mock protected event',
      recurrence: 'weekly',
      recurrence_pattern: 'Every Sunday',
      status: 'ongoing'
    });
    expect(updated.title).toBe('Updated mock protected event');
    expect(updated.recurrence).toBe('weekly');
    expect(updated.status).toBe('ongoing');

    const cancelled = await cancelChurchEvent(created.id);
    expect(cancelled.status).toBe('cancelled');
    const { data: retained } = await supabase.from('events').select('*').eq('id', created.id).single();
    expect(retained).toBeTruthy();
    expect(retained.status).toBe('cancelled');
  });

  test('district-scoped event managers cannot author events in another district', async () => {
    await signInAsDistrictAdmin('dist-1');
    const { createChurchEvent } = await import('./eventManagementService');
    await expect(createChurchEvent({
      event_level: 'branch',
      branch_id: 'branch-3',
      title: 'Out-of-district event',
      start_time: '2027-01-12T09:00:00.000Z',
      end_time: '2027-01-12T10:00:00.000Z'
    })).rejects.toThrow(/permission/i);
  });
});

  test('mock event authoring rejects invalid coordinate pairs, recurrence ordinals, and recurrence_end_date before start date', async () => {
    await signInAsChurchAdmin();
    const { createChurchEvent } = await import('./eventManagementService');
    const base = {
      event_level: 'branch' as const,
      branch_id: 'branch-1',
      title: 'Invalid event payload',
      start_time: '2027-01-12T09:00:00.000Z',
      end_time: '2027-01-12T10:00:00.000Z'
    };
    await expect(createChurchEvent({ ...base, latitude: 100, longitude: 10 }))
      .rejects.toThrow(/coordinates/i);
    await expect(createChurchEvent({ ...base, recurrence: 'monthly', recurrence_nth: 5 }))
      .rejects.toThrow(/ordinal/i);
    await expect(createChurchEvent({ ...base, recurrence: 'weekly', recurrence_end_date: '2027-01-05' }))
      .rejects.toThrow(/end date/i);
  });

describe('Recurrence engine edge cases', () => {
  test('supports daily and biweekly recurrence, month-end clamping, excluded months, all-months-excluded guard, and recurrence_end_date', async () => {
    const { calculateNextRecurrenceDate, getRecurrenceBadge } = await import('./eventAccountService');

    expect(getRecurrenceBadge('daily').label).toBe('Daily Program');
    expect(getRecurrenceBadge('biweekly').label).toBe('Bi-Weekly Program');

    // Month-end clamping: Jan 31 -> Feb 28 (non-leap 2027), never drifting into March
    const jan31 = calculateNextRecurrenceDate(
      '2027-01-31T09:00:00',
      '2027-01-31T10:00:00',
      'monthly',
      { recurrence: 'monthly' },
      Date.parse('2027-01-31T08:00:00')
    );
    const febDate = new Date(jan31.nextStartISO);
    expect(febDate.getMonth()).toBe(1);
    expect(febDate.getDate()).toBe(28);

    // Leap-day yearly clamping: 2028-02-29 -> 2029-02-28
    const leapYearly = calculateNextRecurrenceDate(
      '2028-02-29T09:00:00',
      '2028-02-29T10:00:00',
      'yearly',
      { recurrence: 'yearly' },
      Date.parse('2028-03-01T00:00:00')
    );
    const nonLeapDate = new Date(leapYearly.nextStartISO);
    expect(nonLeapDate.getFullYear()).toBe(2029);
    expect(nonLeapDate.getMonth()).toBe(1);
    expect(nonLeapDate.getDate()).toBe(28);

    // Daily and biweekly occurrence generation bounded by recurrence_end_date & excluded_months
    const dailyOccs = generateEventOccurrences(
      {
        id: 'evt-daily',
        title: 'Daily Dawn Watch',
        category: 'Prayer & Fasting',
        target_audience: 'All Members',
        start_time: '2027-03-01T06:00:00',
        end_time: '2027-03-01T07:00:00',
        branch_id: 'branch-1',
        event_level: 'branch',
        is_virtual: false,
        organizer_name: 'Prayer Team',
        description: 'Daily morning prayer',
        status: 'upcoming',
        registered_count: 0,
        recurrence: 'daily',
        recurrence_end_date: '2027-03-04',
        recurrence_config: {}
      },
      new Date('2027-03-01T00:00:00'),
      new Date('2027-03-10T23:59:59')
    );
    expect(dailyOccs.map(o => o.occurrence_date)).toEqual([
      '2027-03-01',
      '2027-03-02',
      '2027-03-03',
      '2027-03-04'
    ]);

    const biweeklyOccs = generateEventOccurrences(
      {
        id: 'evt-biweekly',
        title: 'Biweekly Discipleship',
        category: 'Bible Study',
        target_audience: 'All Members',
        start_time: '2027-03-03T18:00:00',
        end_time: '2027-03-03T19:30:00',
        branch_id: 'branch-1',
        event_level: 'branch',
        is_virtual: false,
        organizer_name: 'Teaching Team',
        description: 'Biweekly study',
        status: 'upcoming',
        registered_count: 0,
        recurrence: 'biweekly'
      },
      new Date('2027-03-01T00:00:00'),
      new Date('2027-04-05T23:59:59')
    );
    expect(biweeklyOccs.map(o => o.occurrence_date)).toEqual([
      '2027-03-03',
      '2027-03-17',
      '2027-03-31'
    ]);

    // Projecting beyond recurrence_end_date or with all 12 months excluded safely returns null
    expect(
      projectEventToNextUpcomingCycle(
        {
          id: 'evt-ended-series',
          title: 'Ended Series',
          category: 'Worship Service',
          target_audience: 'All Members',
          start_time: '2027-03-01T09:00:00',
          end_time: '2027-03-01T11:00:00',
          branch_id: 'branch-1',
          event_level: 'branch',
          is_virtual: false,
          organizer_name: 'Team',
          description: 'Ended series',
          status: 'upcoming',
          registered_count: 0,
          recurrence: 'weekly',
          recurrence_end_date: '2027-03-05'
        },
        Date.parse('2027-03-06T12:00:00')
      )
    ).toBeNull();

    expect(
      projectEventToNextUpcomingCycle(
        {
          id: 'evt-all-excluded',
          title: 'All Months Excluded',
          category: 'Worship Service',
          target_audience: 'All Members',
          start_time: '2027-01-01T09:00:00',
          end_time: '2027-01-01T11:00:00',
          branch_id: 'branch-1',
          event_level: 'branch',
          is_virtual: false,
          organizer_name: 'Team',
          description: 'Paused all year',
          status: 'upcoming',
          registered_count: 0,
          recurrence: 'monthly',
          excluded_months: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
        },
        Date.parse('2027-02-01T12:00:00')
      )
    ).toBeNull();
  });
});

describe('Hardened self-check-in window, scope parity, and audit trail', () => {
  test('enforces ended-event, recurrence_end_date, excluded_months, district/church scope parity, and single audit log per check-in', async () => {
    await signInAsChurchAdmin();
    const { createChurchEvent } = await import('./eventManagementService');
    const { createEventCheckInChallenge, selfCheckInEvent } = await import('./eventRegistrationService');

    const branchData = await getBranchGovernanceData();
    const branch1 = branchData.branches.find(item => item.id === 'branch-1');
    const branch2 = branchData.branches.find(item => item.id === 'branch-2');
    expect(branch1 && branch2).toBeTruthy();
    if (!branch1 || !branch2) return;

    await updateChurchBranch({
      id: branch1.id, district_id: branch1.district_id, name: branch1.name,
      address: branch1.address, city: branch1.city, state: branch1.state,
      is_main_branch: branch1.is_main_branch, latitude: 8.484, longitude: -13.229
    });
    await updateChurchBranch({
      id: branch2.id, district_id: branch2.district_id, name: branch2.name,
      address: branch2.address, city: branch2.city, state: branch2.state,
      is_main_branch: branch2.is_main_branch, latitude: 8.484, longitude: -13.229
    });

    // Ended one-time event blocked
    const endedEvt = await createChurchEvent({
      event_level: 'branch',
      branch_id: 'branch-1',
      title: 'Ended check-in target',
      start_time: '2025-01-01T08:00:00.000Z',
      end_time: '2025-01-01T10:00:00.000Z',
      recurrence: 'one_time'
    });
    const endedChallenge = await createEventCheckInChallenge(endedEvt.id, '2025-01-01');
    await expect(
      selfCheckInEvent({
        eventId: endedEvt.id,
        occurrenceDate: '2025-01-01',
        latitude: 8.484,
        longitude: -13.229,
        accuracyMeters: 5,
        challengeToken: endedChallenge.token
      })
    ).rejects.toThrow(/already ended/i);

    // Recurring bounds: past recurrence_end_date & excluded month blocked
    const recurringEvt = await createChurchEvent({
      event_level: 'branch',
      branch_id: 'branch-1',
      title: 'Bounded recurring check-in target',
      start_time: '2027-04-01T08:00:00.000Z',
      end_time: '2027-04-01T10:00:00.000Z',
      recurrence: 'weekly',
      recurrence_end_date: '2027-06-30',
      excluded_months: [4] // May (0-based 4)
    });
    const excludedChallenge = await createEventCheckInChallenge(recurringEvt.id, '2027-05-06');
    await expect(
      selfCheckInEvent({
        eventId: recurringEvt.id,
        occurrenceDate: '2027-05-06',
        latitude: 8.484,
        longitude: -13.229,
        accuracyMeters: 5,
        challengeToken: excludedChallenge.token
      })
    ).rejects.toThrow(/excluded recurrence month/i);
    await expect(
      createEventCheckInChallenge(recurringEvt.id, '2027-07-08')
    ).rejects.toThrow(/outside the event schedule/i);

    // Branch-level event in branch-2 denies branch-1 member; district-level event in dist-1 allows branch-1 member
    const branch2Only = await createChurchEvent({
      event_level: 'branch',
      branch_id: 'branch-2',
      title: 'Branch 2 Private Gathering',
      start_time: '2027-04-10T09:00:00.000Z',
      end_time: '2027-04-10T11:00:00.000Z'
    });
    const branch2Challenge = await createEventCheckInChallenge(branch2Only.id, '2027-04-10');
    await expect(
      selfCheckInEvent({
        eventId: branch2Only.id,
        occurrenceDate: '2027-04-10',
        latitude: 8.484,
        longitude: -13.229,
        accuracyMeters: 5,
        challengeToken: branch2Challenge.token
      })
    ).rejects.toThrow(/not assigned to the event branch/i);

    const districtEvt = await createChurchEvent({
      event_level: 'district',
      district_id: 'dist-1',
      title: 'Dist 1 Gathering',
      start_time: '2027-04-12T09:00:00.000Z',
      end_time: '2027-04-12T11:00:00.000Z',
      latitude: 8.484,
      longitude: -13.229
    });
    const districtChallenge = await createEventCheckInChallenge(districtEvt.id, '2027-04-12');
    const first = await selfCheckInEvent({
      eventId: districtEvt.id,
      occurrenceDate: '2027-04-12',
      latitude: 8.484,
      longitude: -13.229,
      accuracyMeters: 8,
      challengeToken: districtChallenge.token
    });
    const retry = await selfCheckInEvent({
      eventId: districtEvt.id,
      occurrenceDate: '2027-04-12',
      latitude: 8.484,
      longitude: -13.229,
      accuracyMeters: 8,
      challengeToken: districtChallenge.token
    });
    expect(retry.id).toBe(first.id);

    const { data: logs } = await supabase
      .from('audit_logs')
      .select('*')
      .eq('action', 'event.self_check_in')
      .eq('entity_id', first.id);
    expect(logs?.length).toBe(1);
    expect(logs?.[0]?.details?.location_verification).toBe('client_reported_gps');
    expect(logs?.[0]?.details?.event_level).toBe('district');
  });
});
