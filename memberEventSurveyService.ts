import type { EventSurvey, EventSurveyQuestion, EventSurveyResponse, EventRegistration, ChurchEvent, Profile } from './types';
import { supabase } from './supabaseClient';
import { isSupabaseConfigured, resolveDataClient } from './supabaseIntegration';
import type { EventSurveyWithQuestions } from './eventSurveyService';
import { submitAuthenticatedMemberSurvey } from './onlineSurveyService';
import { isMemberEligibleForSurvey } from './eventSurveyEligibility';

export interface MemberEventSurvey extends EventSurveyWithQuestions {
  event_title: string;
  event_start_time: string;
  already_submitted: boolean;
}

async function resolveActiveMemberProfile(profileOrAuthId: string): Promise<Profile | null> {
  const targetId = profileOrAuthId.trim();
  if (!targetId) return null;

  const client = resolveDataClient(supabase);
  if (isSupabaseConfigured) {
    const { data: byId, error: byIdError } = await client
      .from('profiles')
      .select('*')
      .eq('id', targetId)
      .maybeSingle();
    if (byIdError) throw byIdError;
    let candidate = byId as Profile | null;
    if (!candidate) {
      const { data: byAuth, error: byAuthError } = await client
        .from('profiles')
        .select('*')
        .eq('auth_user_id', targetId)
        .maybeSingle();
      if (byAuthError) throw byAuthError;
      candidate = byAuth as Profile | null;
    }
    if (!candidate || (candidate.membership_status || 'active') !== 'active') return null;
    return candidate;
  }

  const { data: profiles, error } = await client.from('profiles').select('*');
  if (error) throw error;

  const matched = ((profiles || []) as Profile[]).find(
    person =>
      (person.id === targetId || person.auth_user_id === targetId) &&
      (person.membership_status || 'active') === 'active'
  );
  return matched || null;
}

/**
 * Return only surveys for which the active member profile is eligible.
 * Eligibility is checked here for a useful UI and again by RLS / atomic RPC on submission.
 */
export async function getMemberAvailableEventSurveys(profileId: string): Promise<MemberEventSurvey[]> {
  const member = await resolveActiveMemberProfile(profileId);
  if (!member) return [];

  const client = resolveDataClient(supabase);
  const { data: surveys, error: surveyError } = await client
    .from('event_surveys')
    .select('*')
    .in('status', ['active', 'published']);
  if (surveyError) throw surveyError;
  const openSurveys = (surveys || []) as EventSurvey[];
  if (!openSurveys.length) return [];

  const eventIds = [...new Set(openSurveys.map(survey => survey.event_id))];
  const [eventsResult, registrationsResult, responsesResult] = await Promise.all([
    client.from('events').select('*').in('id', eventIds),
    client.from('event_registrations').select('*').eq('member_id', member.id).in('event_id', eventIds),
    client.from('event_survey_responses').select('survey_id').eq('member_id', member.id).in('survey_id', openSurveys.map(survey => survey.id))
  ]);
  if (eventsResult.error) throw eventsResult.error;
  if (registrationsResult.error) throw registrationsResult.error;
  if (responsesResult.error) throw responsesResult.error;

  const events = new Map(((eventsResult.data || []) as ChurchEvent[]).map(event => [event.id, event]));
  const registrations = (registrationsResult.data || []) as EventRegistration[];
  const submitted = new Set((responsesResult.data || []).map((row: { survey_id: string }) => row.survey_id));
  const available: MemberEventSurvey[] = [];

  for (const survey of openSurveys) {
    const event = events.get(survey.event_id);
    if (!event) continue;
    const registration = registrations.find(row => row.event_id === survey.event_id);
    if (!isMemberEligibleForSurvey(survey, registration)) continue;

    const { data: questions, error: questionError } = await client
      .from('event_survey_questions')
      .select('*')
      .eq('survey_id', survey.id)
      .order('sort_order', { ascending: true });
    if (questionError) throw questionError;
    available.push({
      ...survey,
      event_title: event.title,
      event_start_time: event.start_time,
      questions: (questions || []) as EventSurveyQuestion[],
      already_submitted: submitted.has(survey.id)
    });
  }
  return available.sort((a, b) => new Date(b.event_start_time).getTime() - new Date(a.event_start_time).getTime());
}

/**
 * Always submit via the atomic submit_event_survey_response RPC (no direct DML fallback).
 */
export async function submitMemberEventSurvey(
  profileId: string,
  surveyId: string,
  answers: Array<{ question_id: string; answer_value: string | number | boolean | string[] }>
): Promise<EventSurveyResponse> {
  if (isSupabaseConfigured) {
    return submitAuthenticatedMemberSurvey(surveyId, answers);
  }
  const member = await resolveActiveMemberProfile(profileId);
  if (!member) throw new Error('Your account is not linked to an active member record.');
  const client = resolveDataClient(supabase);
  const { data, error } = await client.rpc('submit_event_survey_response', {
    p_survey_id: surveyId,
    p_answers: answers.map(answer => ({
      question_id: answer.question_id,
      answer_value: answer.answer_value
    }))
  });
  if (error) throw new Error(error.message || 'The survey response could not be recorded.');
  const normalized = (Array.isArray(data) ? data[0] : data) as EventSurveyResponse | undefined;
  if (!normalized) throw new Error('The survey response could not be recorded.');
  return normalized;
}
