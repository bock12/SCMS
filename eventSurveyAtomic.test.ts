import { beforeEach, describe, expect, test } from 'bun:test';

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

const { supabase } = await import('./supabaseClient');
const {
  saveEventSurvey,
  deleteDraftEventSurvey,
  getEventSurveyResponseCount
} = await import('./eventSurveyService');
const { submitMemberEventSurvey } = await import('./memberEventSurveyService');

async function signInAs(email: string) {
  const res = await supabase.auth.signInWithPassword({ email, password: 'password123' });
  expect(res.error).toBeNull();
}

beforeEach(async () => {
  memoryStorage.clear();
  await signInAs('admin@faithconnect.church');
});

describe('CORE-SUR-001 atomic survey submission and protected authoring', () => {
  test('blocks direct DML on all four event survey tables', async () => {
    const tables = [
      { table: 'event_surveys', payload: { event_id: 'evt-1', title: 'Direct Survey', status: 'active' } },
      { table: 'event_survey_questions', payload: { survey_id: 's-1', question_text: 'Q?', question_type: 'text' } },
      { table: 'event_survey_responses', payload: { survey_id: 's-1', member_id: 'usr-member-1' } },
      { table: 'event_survey_answers', payload: { response_id: 'r-1', question_id: 'q-1', answer_value: 'x' } }
    ];

    for (const item of tables) {
      const result = await supabase.from(item.table).insert(item.payload);
      expect(result.error).not.toBeNull();
    }
  });

  test('denies member authoring, normalizes published to active, and supports yes_no questions', async () => {
    await signInAs('member@faithconnect.church');
    await expect(
      saveEventSurvey({
        event_id: 'evt-1',
        title: 'Unauthorized Survey',
        description: '',
        respondent_scope: 'all_members',
        status: 'published',
        opens_at: null,
        closes_at: null
      }, [])
    ).rejects.toThrow();

    await signInAs('admin@faithconnect.church');
    const draft = await saveEventSurvey({
      event_id: 'evt-1',
      title: 'Draft Event Check-In',
      description: 'Draft description',
      respondent_scope: 'all_members',
      status: 'draft',
      opens_at: null,
      closes_at: null
    }, [{
      question_text: 'Would you attend again?',
      question_type: 'yes_no',
      is_required: true,
      options: [],
      sort_order: 0
    }]);
    expect(draft.status).toBe('draft');
    expect(draft.questions[0].question_type).toBe('yes_no');

    const activated = await saveEventSurvey({
      id: draft.id,
      event_id: 'evt-1',
      title: 'Active Event Check-In',
      description: 'Now open',
      respondent_scope: 'all_members',
      status: 'published',
      opens_at: null,
      closes_at: null
    }, [{
      question_text: 'Would you attend again?',
      question_type: 'yes_no',
      is_required: true,
      options: [],
      sort_order: 0
    }]);
    expect(activated.status).toBe('active');

    // Draft-only delete denies deleting an active survey
    await expect(deleteDraftEventSurvey(activated.id)).rejects.toThrow();

    const deletableDraft = await saveEventSurvey({
      event_id: 'evt-1',
      title: 'Removable Draft',
      description: '',
      respondent_scope: 'all_members',
      status: 'draft',
      opens_at: null,
      closes_at: null
    }, []);
    expect(await deleteDraftEventSurvey(deletableDraft.id)).toBe(true);
    const { data: logs } = await supabase.from('audit_logs').select('*');
    const actions = (logs || []).map((row: { action: string }) => row.action);
    expect(actions).toContain('event_survey.activated');
    expect(actions).toContain('event_survey.deleted');
  });

  test('rejects invalid submissions atomically with zero leaked response rows', async () => {
    const survey = await saveEventSurvey({
      event_id: 'evt-1',
      title: 'Strict Validation Survey',
      description: 'Tests atomic validation',
      respondent_scope: 'all_members',
      status: 'active',
      opens_at: null,
      closes_at: null
    }, [
      {
        question_text: 'Rate the worship (1-5)',
        question_type: 'rating',
        is_required: true,
        options: [],
        sort_order: 0
      },
      {
        question_text: 'Favorite session',
        question_type: 'single_choice',
        is_required: true,
        options: ['Opening', 'Keynote', 'Closing'],
        sort_order: 1
      },
      {
        question_text: 'Would you invite a friend?',
        question_type: 'yes_no',
        is_required: true,
        options: [],
        sort_order: 2
      }
    ]);

    const [ratingQ, choiceQ, yesNoQ] = survey.questions;
    await signInAs('member@faithconnect.church');

    // Missing required question
    await expect(submitMemberEventSurvey('usr-member-1', survey.id, [
      { question_id: ratingQ.id, answer_value: 4 }
    ])).rejects.toThrow();

    // Invalid rating out of range
    await expect(submitMemberEventSurvey('usr-member-1', survey.id, [
      { question_id: ratingQ.id, answer_value: 9 },
      { question_id: choiceQ.id, answer_value: 'Keynote' },
      { question_id: yesNoQ.id, answer_value: true }
    ])).rejects.toThrow();

    // Invalid choice option
    await expect(submitMemberEventSurvey('usr-member-1', survey.id, [
      { question_id: ratingQ.id, answer_value: 5 },
      { question_id: choiceQ.id, answer_value: 'Unknown Option' },
      { question_id: yesNoQ.id, answer_value: true }
    ])).rejects.toThrow();

    // Foreign question ID
    await expect(submitMemberEventSurvey('usr-member-1', survey.id, [
      { question_id: ratingQ.id, answer_value: 5 },
      { question_id: choiceQ.id, answer_value: 'Keynote' },
      { question_id: yesNoQ.id, answer_value: true },
      { question_id: 'foreign-question-id', answer_value: 'spoofed' }
    ])).rejects.toThrow();

    await signInAs('admin@faithconnect.church');
    expect(await getEventSurveyResponseCount(survey.id)).toBe(0);

    // Valid submission succeeds
    await signInAs('member@faithconnect.church');
    await submitMemberEventSurvey('usr-member-1', survey.id, [
      { question_id: ratingQ.id, answer_value: 5 },
      { question_id: choiceQ.id, answer_value: 'Keynote' },
      { question_id: yesNoQ.id, answer_value: true }
    ]);

    // Duplicate submission rejected
    await expect(submitMemberEventSurvey('usr-member-1', survey.id, [
      { question_id: ratingQ.id, answer_value: 4 },
      { question_id: choiceQ.id, answer_value: 'Opening' },
      { question_id: yesNoQ.id, answer_value: false }
    ])).rejects.toThrow();

    // Existing question IDs remain preserved when editing a survey that already has responses
    await signInAs('admin@faithconnect.church');
    expect(await getEventSurveyResponseCount(survey.id)).toBe(1);
    const updated = await saveEventSurvey({
      id: survey.id,
      event_id: 'evt-1',
      title: 'Strict Validation Survey (Updated)',
      description: 'Minor typo fix',
      respondent_scope: 'all_members',
      status: 'active',
      opens_at: null,
      closes_at: null
    }, [
      {
        question_text: 'Rate the worship (1-5)',
        question_type: 'rating',
        is_required: true,
        options: [],
        sort_order: 0
      },
      {
        question_text: 'Favorite session',
        question_type: 'single_choice',
        is_required: true,
        options: ['Opening', 'Keynote', 'Closing'],
        sort_order: 1
      },
      {
        question_text: 'Would you invite a friend?',
        question_type: 'yes_no',
        is_required: true,
        options: [],
        sort_order: 2
      }
    ]);
    expect(updated.questions.map(q => q.id)).toEqual(survey.questions.map(q => q.id));

    const { data: logs } = await supabase.from('audit_logs').select('*');
    const actions = (logs || []).map((row: { action: string }) => row.action);
    expect(actions).toContain('event_survey.activated');
    expect(actions).toContain('event_survey.updated');
  });
});
