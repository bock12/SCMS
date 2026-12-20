import type {
  EventSurvey,
  EventSurveyAnswer,
  EventSurveyQuestion,
  EventSurveyResponse
} from './types';
import { supabase } from './supabaseClient';
import { resolveDataClient } from './supabaseIntegration';

export interface EventSurveyWithQuestions extends EventSurvey {
  questions: EventSurveyQuestion[];
}

export async function getEventSurveys(eventId: string): Promise<EventSurveyWithQuestions[]> {
  const client = resolveDataClient(supabase);
  const { data: surveys, error } = await client
    .from('event_surveys')
    .select('*')
    .eq('event_id', eventId)
    .order('created_at', { ascending: false });
  if (error) throw error;

  const surveyRows = (surveys || []) as EventSurvey[];
  if (surveyRows.length === 0) return [];

  const questionResults = await Promise.all(surveyRows.map(async survey => {
    const { data, error: questionError } = await client
      .from('event_survey_questions')
      .select('*')
      .eq('survey_id', survey.id)
      .order('sort_order', { ascending: true });
    if (questionError) throw questionError;
    return { ...survey, questions: (data || []) as EventSurveyQuestion[] };
  }));
  return questionResults;
}

export async function saveEventSurvey(
  survey: Omit<EventSurvey, 'id' | 'created_at' | 'updated_at'> & { id?: string },
  questions: Array<Omit<EventSurveyQuestion, 'id' | 'survey_id' | 'created_at'>>
): Promise<EventSurveyWithQuestions> {
  const client = resolveDataClient(supabase);
  const { data: savedSurvey, error } = await client.rpc('save_event_survey', {
    p_survey_id: survey.id ?? null,
    p_event_id: survey.event_id,
    p_title: survey.title.trim(),
    p_description: (survey.description || '').trim(),
    p_respondent_scope: survey.respondent_scope,
    p_status: survey.status === 'published' ? 'active' : survey.status,
    p_opens_at: survey.opens_at ?? null,
    p_closes_at: survey.closes_at ?? null,
    p_questions: questions.map((question, index) => ({
      question_text: question.question_text,
      question_type: question.question_type,
      is_required: Boolean(question.is_required),
      options: Array.isArray(question.options) ? question.options : [],
      sort_order: question.sort_order ?? index
    }))
  });

  if (error) throw new Error(error.message || 'The event survey could not be saved.');
  const saved = (Array.isArray(savedSurvey) ? savedSurvey[0] : savedSurvey) as EventSurvey | undefined;
  if (!saved) throw new Error('The event survey could not be saved.');

  const { data: savedQuestions, error: questionError } = await client
    .from('event_survey_questions')
    .select('*')
    .eq('survey_id', saved.id)
    .order('sort_order', { ascending: true });
  if (questionError) throw questionError;

  return { ...saved, questions: (savedQuestions || []) as EventSurveyQuestion[] };
}

export async function deleteDraftEventSurvey(surveyId: string): Promise<boolean> {
  const client = resolveDataClient(supabase);
  const { data, error } = await client.rpc('delete_draft_event_survey', {
    p_survey_id: surveyId
  });
  if (error) throw new Error(error.message || 'The draft survey could not be deleted.');
  return Boolean(data);
}

/**
 * Submit a survey response strictly via the atomic submit_event_survey_response RPC.
 * Direct table INSERT / compensating DELETE fallback has been removed.
 */
export async function submitEventSurveyResponse(
  surveyId: string,
  _memberId: string,
  answers: Array<Pick<EventSurveyAnswer, 'question_id' | 'answer_value'>>
): Promise<EventSurveyResponse> {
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

export async function getEventSurveyResponseCount(surveyId: string): Promise<number> {
  const client = resolveDataClient(supabase);
  const { count, error } = await client
    .from('event_survey_responses')
    .select('*', { count: 'exact', head: true })
    .eq('survey_id', surveyId);
  if (error) throw error;
  return count || 0;
}

export interface EventSurveyReportRow {
  response: EventSurveyResponse;
  member_name: string;
  answers: Array<{
    question_id: string;
    question_text: string;
    answer_value: EventSurveyAnswer['answer_value'];
  }>;
}

export async function getEventSurveyResponseReport(surveyId: string): Promise<EventSurveyReportRow[]> {
  const client = resolveDataClient(supabase);
  const [questionsResult, responsesResult] = await Promise.all([
    client.from('event_survey_questions').select('*').eq('survey_id', surveyId).order('sort_order', { ascending: true }),
    client.from('event_survey_responses').select('*').eq('survey_id', surveyId).order('submitted_at', { ascending: false })
  ]);
  if (questionsResult.error) throw questionsResult.error;
  if (responsesResult.error) throw responsesResult.error;

  const questions = (questionsResult.data || []) as EventSurveyQuestion[];
  const responses = (responsesResult.data || []) as EventSurveyResponse[];
  if (!responses.length) return [];

  const responseIds = responses.map(response => response.id);
  const memberIds = [...new Set(responses.map(response => response.member_id))];
  const [answersResult, profilesResult] = await Promise.all([
    client.from('event_survey_answers').select('*').in('response_id', responseIds),
    client.from('profiles').select('*').in('id', memberIds)
  ]);
  if (answersResult.error) throw answersResult.error;
  if (profilesResult.error) throw profilesResult.error;

  const answers = (answersResult.data || []) as EventSurveyAnswer[];
  const members = new Map(((profilesResult.data || []) as Array<{ id: string; first_name: string; last_name: string }>).map(person => [person.id, person]));
  const questionText = new Map(questions.map(question => [question.id, question.question_text]));

  return responses.map(response => ({
    response,
    member_name: (() => {
      const member = members.get(response.member_id);
      return member ? `${member.first_name} ${member.last_name}`.trim() : 'Member record unavailable';
    })(),
    answers: answers
      .filter(answer => answer.response_id === response.id)
      .map(answer => ({
        question_id: answer.question_id,
        question_text: questionText.get(answer.question_id) || 'Question no longer available',
        answer_value: answer.answer_value
      }))
  }));
}
