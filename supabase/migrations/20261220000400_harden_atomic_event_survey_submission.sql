-- CORE-SUR-001: Harden atomic event survey submission and add protected authoring RPCs.
-- 1. Allows 'yes_no' in public.event_survey_questions.question_type alongside existing types.
-- 2. Reaffirms direct INSERT/UPDATE/DELETE revocation on all event_survey* tables.
-- 3. Hardens private.submit_event_survey(uuid, jsonb) with active member, window, scope,
--    duplicate-question, foreign-question, required-question, and per-type answer validation
--    while accepting both 'answer' and 'answer_value' JSON keys.
-- 4. Adds audited SECURITY DEFINER authoring RPCs: save_event_survey, delete_draft_event_survey.

begin;

-- ---------------------------------------------------------------------------
-- 1. Reaffirm SELECT-only direct table access for clients
-- ---------------------------------------------------------------------------
revoke insert, update, delete, truncate on
  public.event_surveys,
  public.event_survey_questions,
  public.event_survey_responses,
  public.event_survey_answers
from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Expand event_survey_questions.question_type check to include 'yes_no'
-- ---------------------------------------------------------------------------
do $$
declare
  v_con_name text;
begin
  for v_con_name in
    select c.conname
    from pg_catalog.pg_constraint c
    join pg_catalog.pg_class t on t.oid = c.conrelid
    join pg_catalog.pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'event_survey_questions'
      and c.contype = 'c'
      and pg_catalog.pg_get_constraintdef(c.oid) ilike '%question_type%'
  loop
    execute format('alter table public.event_survey_questions drop constraint %I', v_con_name);
  end loop;
end;
$$;

alter table public.event_survey_questions
  add constraint event_survey_questions_type_check
  check (question_type in (
    'short_text',
    'long_text',
    'single_choice',
    'multiple_choice',
    'checkbox',
    'number',
    'date',
    'rating',
    'yes_no'
  ));

-- ---------------------------------------------------------------------------
-- 3. Harden private.submit_event_survey (atomic validation & insert)
-- ---------------------------------------------------------------------------
create or replace function private.submit_event_survey(
  p_survey_id uuid,
  p_answers jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_survey public.event_surveys%rowtype;
  v_response_id uuid;
  v_answer jsonb;
  v_raw_qid text;
  v_question_id uuid;
  v_question public.event_survey_questions%rowtype;
  v_val jsonb;
  v_seen_qids uuid[] := '{}'::uuid[];
  v_elem jsonb;
  v_num numeric;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  v_profile_id := private.current_profile_id();
  if v_profile_id is null then
    raise exception 'No member profile is linked to this account' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.profiles p
    where p.id = v_profile_id
      and p.membership_status = 'active'
      and p.record_status = 'active'
  ) then
    raise exception 'Only active members may respond to surveys' using errcode = '42501';
  end if;

  if p_answers is null or pg_catalog.jsonb_typeof(p_answers) is distinct from 'array' then
    raise exception 'Answers must be supplied as a JSON array' using errcode = '22023';
  end if;

  select * into v_survey
  from public.event_surveys
  where id = p_survey_id
  for update;

  if not found then
    raise exception 'Survey not found' using errcode = 'P0002';
  end if;

  if v_survey.status <> 'active'
     or (v_survey.opens_at is not null and v_survey.opens_at > now())
     or (v_survey.closes_at is not null and v_survey.closes_at <= now()) then
    raise exception 'Survey is not currently open' using errcode = '22023';
  end if;

  if v_survey.respondent_scope = 'registrants' then
    if not exists (
      select 1
      from public.event_registrations er
      where er.event_id = v_survey.event_id
        and er.member_id = v_profile_id
        and er.status in ('confirmed', 'checked_in', 'attended', 'absent')
    ) then
      raise exception 'Only registered event members may respond' using errcode = '42501';
    end if;
  elsif v_survey.respondent_scope = 'attendees' then
    if not exists (
      select 1
      from public.attendance_records ar
      join public.attendance_sessions ats on ats.id = ar.session_id
      where ats.event_id = v_survey.event_id
        and ar.member_id = v_profile_id
        and ar.attendance_status in ('present', 'late')
    )
    and not exists (
      select 1
      from public.event_registrations er
      where er.event_id = v_survey.event_id
        and er.member_id = v_profile_id
        and er.status in ('checked_in', 'attended')
    ) then
      raise exception 'Only recorded attendees may respond' using errcode = '42501';
    end if;
  end if;

  if exists (
    select 1
    from public.event_survey_responses r
    where r.survey_id = p_survey_id
      and r.member_id = v_profile_id
  ) then
    raise exception 'You have already submitted a response to this survey.' using errcode = '23505';
  end if;

  -- Validate every submitted entry before inserting anything.
  for v_answer in select value from pg_catalog.jsonb_array_elements(p_answers)
  loop
    if pg_catalog.jsonb_typeof(v_answer) is distinct from 'object' then
      raise exception 'Each survey answer must be a JSON object.' using errcode = '22023';
    end if;

    v_raw_qid := pg_catalog.btrim(coalesce(v_answer->>'question_id', ''));
    if v_raw_qid !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Each answer must reference a valid question ID.' using errcode = '22023';
    end if;

    v_question_id := v_raw_qid::uuid;
    if v_question_id = any(v_seen_qids) then
      raise exception 'A survey question can only be answered once.' using errcode = '22023';
    end if;
    v_seen_qids := array_append(v_seen_qids, v_question_id);

    select * into v_question
    from public.event_survey_questions q
    where q.id = v_question_id
      and q.survey_id = p_survey_id;

    if not found then
      raise exception 'Question does not belong to this survey' using errcode = '22023';
    end if;

    if v_answer ? 'answer_value' then
      v_val := v_answer->'answer_value';
    elsif v_answer ? 'answer' then
      v_val := v_answer->'answer';
    else
      raise exception 'Each answer must include an answer value' using errcode = '22023';
    end if;

    if v_val is null or pg_catalog.jsonb_typeof(v_val) = 'null' then
      raise exception 'Answer value cannot be null.' using errcode = '22023';
    end if;

    -- Per-question-type shape validation
    if v_question.question_type in ('short_text', 'long_text', 'date') then
      if pg_catalog.jsonb_typeof(v_val) <> 'string' then
        raise exception 'Text answer must be a string.' using errcode = '22023';
      end if;
      if v_question.is_required and pg_catalog.btrim(v_val #>> '{}') = '' then
        raise exception 'A required survey question is unanswered' using errcode = '22023';
      end if;
      if char_length(v_val #>> '{}') > 4000 then
        raise exception 'Text answer exceeds maximum length.' using errcode = '22023';
      end if;
    elsif v_question.question_type = 'rating' then
      if pg_catalog.jsonb_typeof(v_val) <> 'number' then
        raise exception 'Rating answer must be a number between 1 and 5.' using errcode = '22023';
      end if;
      v_num := (v_val #>> '{}')::numeric;
      if v_num < 1 or v_num > 5 or v_num <> trunc(v_num) then
        raise exception 'Rating answer must be a whole number between 1 and 5.' using errcode = '22023';
      end if;
    elsif v_question.question_type = 'number' then
      if pg_catalog.jsonb_typeof(v_val) <> 'number' then
        raise exception 'Numeric answer must be a number.' using errcode = '22023';
      end if;
    elsif v_question.question_type = 'yes_no' then
      if pg_catalog.jsonb_typeof(v_val) <> 'boolean' then
        raise exception 'Yes/No answer must be a boolean.' using errcode = '22023';
      end if;
    elsif v_question.question_type = 'checkbox' then
      if pg_catalog.jsonb_typeof(v_val) not in ('boolean', 'array') then
        raise exception 'Checkbox answer must be a boolean or an array of selections.' using errcode = '22023';
      end if;
    elsif v_question.question_type = 'single_choice' then
      if pg_catalog.jsonb_typeof(v_val) <> 'string' then
        raise exception 'Single choice answer must be a string option.' using errcode = '22023';
      end if;
      if pg_catalog.jsonb_typeof(v_question.options) = 'array'
         and pg_catalog.jsonb_array_length(v_question.options) > 0
         and not exists (
           select 1
           from pg_catalog.jsonb_array_elements_text(v_question.options) as opt(val)
           where opt.val = (v_val #>> '{}')
         ) then
        raise exception 'Selected option is not valid for this question.' using errcode = '22023';
      end if;
    elsif v_question.question_type = 'multiple_choice' then
      if pg_catalog.jsonb_typeof(v_val) <> 'array' then
        raise exception 'Multiple choice answer must be an array of options.' using errcode = '22023';
      end if;
      if v_question.is_required and pg_catalog.jsonb_array_length(v_val) = 0 then
        raise exception 'A required survey question is unanswered' using errcode = '22023';
      end if;
      for v_elem in select value from pg_catalog.jsonb_array_elements(v_val)
      loop
        if pg_catalog.jsonb_typeof(v_elem) <> 'string' then
          raise exception 'Each multiple choice option must be a string.' using errcode = '22023';
        end if;
        if pg_catalog.jsonb_typeof(v_question.options) = 'array'
           and pg_catalog.jsonb_array_length(v_question.options) > 0
           and not exists (
             select 1
             from pg_catalog.jsonb_array_elements_text(v_question.options) as opt(val)
             where opt.val = (v_elem #>> '{}')
           ) then
          raise exception 'One or more selected options are invalid for this question.' using errcode = '22023';
        end if;
      end loop;
    end if;
  end loop;

  -- Enforce that every required question was included.
  if exists (
    select 1
    from public.event_survey_questions q
    where q.survey_id = p_survey_id
      and q.is_required
      and not (q.id = any(v_seen_qids))
  ) then
    raise exception 'A required survey question is unanswered' using errcode = '22023';
  end if;

  insert into public.event_survey_responses (survey_id, member_id, submitted_at)
  values (p_survey_id, v_profile_id, now())
  returning id into v_response_id;

  for v_answer in select value from pg_catalog.jsonb_array_elements(p_answers)
  loop
    v_question_id := (pg_catalog.btrim(v_answer->>'question_id'))::uuid;
    v_val := case
      when v_answer ? 'answer_value' then v_answer->'answer_value'
      else v_answer->'answer'
    end;

    insert into public.event_survey_answers (
      response_id, question_id, survey_id, answer_value
    ) values (
      v_response_id, v_question_id, p_survey_id, v_val
    );
  end loop;

  return v_response_id;
end;
$$;

revoke all on function private.submit_event_survey(uuid, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function private.submit_event_survey(uuid, jsonb)
  to authenticated;

-- Reaffirm public wrapper returning public.event_survey_responses
create or replace function public.submit_event_survey_response(
  p_survey_id uuid,
  p_answers jsonb
)
returns public.event_survey_responses
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  v_response_id uuid;
  v_response public.event_survey_responses%rowtype;
begin
  v_response_id := private.submit_event_survey(p_survey_id, p_answers);

  select *
    into v_response
  from public.event_survey_responses
  where id = v_response_id;

  return v_response;
end;
$fn$;

revoke all on function public.submit_event_survey_response(uuid, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.submit_event_survey_response(uuid, jsonb)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Protected survey authoring RPCs (scoped to manage_surveys at event branch)
-- ---------------------------------------------------------------------------
create or replace function public.save_event_survey(
  p_survey_id uuid default null,
  p_event_id uuid default null,
  p_title text default '',
  p_description text default '',
  p_respondent_scope text default 'attendees',
  p_status text default 'draft',
  p_opens_at timestamptz default null,
  p_closes_at timestamptz default null,
  p_questions jsonb default '[]'::jsonb
)
returns public.event_surveys
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_profile_id uuid;
  v_event public.events;
  v_existing public.event_surveys;
  v_saved public.event_surveys;
  v_title text;
  v_description text;
  v_scope text;
  v_status text;
  v_response_count integer := 0;
  v_q jsonb;
  v_q_text text;
  v_q_type text;
  v_q_options jsonb;
  v_q_idx integer := 0;
  v_action text;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  v_actor_profile_id := private.current_profile_id();
  if v_actor_profile_id is null then
    raise exception 'An active linked church profile is required.' using errcode = '42501';
  end if;

  v_title := pg_catalog.btrim(coalesce(p_title, ''));
  v_description := pg_catalog.btrim(coalesce(p_description, ''));
  v_scope := pg_catalog.lower(pg_catalog.btrim(coalesce(p_respondent_scope, 'attendees')));
  v_status := pg_catalog.lower(pg_catalog.btrim(coalesce(p_status, 'draft')));

  -- Normalize UI alias 'published' to canonical DB status 'active'.
  if v_status = 'published' then
    v_status := 'active';
  end if;

  if char_length(v_title) < 1 or char_length(v_title) > 160 then
    raise exception 'Survey title must be between 1 and 160 characters.'
      using errcode = '22023';
  end if;

  if char_length(v_description) > 2000 then
    raise exception 'Survey description must not exceed 2000 characters.'
      using errcode = '22023';
  end if;

  if v_scope not in ('all_members', 'registrants', 'attendees') then
    raise exception 'Unsupported respondent scope.' using errcode = '22023';
  end if;

  if v_status not in ('draft', 'active', 'closed', 'archived') then
    raise exception 'Unsupported survey status.' using errcode = '22023';
  end if;

  if p_opens_at is not null and p_closes_at is not null and p_closes_at <= p_opens_at then
    raise exception 'Survey close time must be after open time.' using errcode = '22023';
  end if;

  if p_questions is null or pg_catalog.jsonb_typeof(p_questions) <> 'array' then
    raise exception 'Survey questions must be a JSON array.' using errcode = '22023';
  end if;

  select e.* into v_event
  from public.events e
  where e.id = p_event_id;

  if not found then
    raise exception 'The selected event does not exist.' using errcode = 'P0002';
  end if;

  if not private.has_permission('manage_surveys', v_event.branch_id) then
    raise exception 'You do not have permission to manage surveys for this event.'
      using errcode = '42501';
  end if;

  if p_survey_id is null then
    insert into public.event_surveys (
      event_id,
      title,
      description,
      respondent_scope,
      status,
      opens_at,
      closes_at,
      created_by_profile_id
    ) values (
      p_event_id,
      v_title,
      nullif(v_description, ''),
      v_scope,
      v_status,
      p_opens_at,
      p_closes_at,
      v_actor_profile_id
    )
    returning * into v_saved;
    v_action := case when v_status = 'active' then 'event_survey.activated' else 'event_survey.created' end;
  else
    select s.* into v_existing
    from public.event_surveys s
    where s.id = p_survey_id
    for update;

    if not found then
      raise exception 'The selected survey does not exist.' using errcode = 'P0002';
    end if;

    if not exists (
      select 1
      from public.events orig_ev
      where orig_ev.id = v_existing.event_id
        and private.has_permission('manage_surveys', orig_ev.branch_id)
    ) then
      raise exception 'You do not have permission to edit this survey.' using errcode = '42501';
    end if;

    select count(*)::integer into v_response_count
    from public.event_survey_responses r
    where r.survey_id = p_survey_id;

    update public.event_surveys
    set
      event_id = case when v_response_count > 0 then event_id else p_event_id end,
      title = v_title,
      description = nullif(v_description, ''),
      respondent_scope = v_scope,
      status = v_status,
      opens_at = p_opens_at,
      closes_at = p_closes_at,
      updated_at = now()
    where id = p_survey_id
    returning * into v_saved;

    if v_existing.status <> 'active' and v_status = 'active' then
      v_action := 'event_survey.activated';
    elsif v_existing.status <> 'closed' and v_status = 'closed' then
      v_action := 'event_survey.closed';
    else
      v_action := 'event_survey.updated';
    end if;
  end if;

  -- Preserve existing questions & IDs once responses exist.
  if v_response_count = 0 then
    -- Validate all replacement questions before touching table rows.
    for v_q in select value from pg_catalog.jsonb_array_elements(p_questions)
    loop
      v_q_text := pg_catalog.btrim(coalesce(v_q->>'question_text', ''));
      v_q_type := pg_catalog.lower(pg_catalog.btrim(coalesce(v_q->>'question_type', 'short_text')));
      v_q_options := coalesce(v_q->'options', '[]'::jsonb);

      if char_length(v_q_text) < 1 or char_length(v_q_text) > 500 then
        raise exception 'Every survey question must be between 1 and 500 characters.'
          using errcode = '22023';
      end if;

      if v_q_type not in (
        'short_text', 'long_text', 'single_choice', 'multiple_choice',
        'checkbox', 'number', 'date', 'rating', 'yes_no'
      ) then
        raise exception 'Unsupported survey question type: %.', v_q_type
          using errcode = '22023';
      end if;

      if pg_catalog.jsonb_typeof(v_q_options) <> 'array' then
        raise exception 'Question options must be a JSON array.' using errcode = '22023';
      end if;

      if v_q_type in ('single_choice', 'multiple_choice')
         and pg_catalog.jsonb_array_length(v_q_options) < 2 then
        raise exception 'Choice questions must include at least two options.'
          using errcode = '22023';
      end if;
    end loop;

    delete from public.event_survey_questions where survey_id = v_saved.id;

    v_q_idx := 0;
    for v_q in select value from pg_catalog.jsonb_array_elements(p_questions)
    loop
      insert into public.event_survey_questions (
        survey_id,
        question_text,
        question_type,
        is_required,
        options,
        sort_order
      ) values (
        v_saved.id,
        pg_catalog.btrim(v_q->>'question_text'),
        pg_catalog.lower(pg_catalog.btrim(coalesce(v_q->>'question_type', 'short_text'))),
        coalesce((v_q->>'is_required')::boolean, false),
        coalesce(v_q->'options', '[]'::jsonb),
        v_q_idx
      );
      v_q_idx := v_q_idx + 1;
    end loop;
  end if;

  insert into public.audit_logs (
    actor_profile_id, action, entity_type, entity_id, branch_id, details
  ) values (
    v_actor_profile_id,
    v_action,
    'event_survey',
    v_saved.id,
    v_event.branch_id,
    pg_catalog.jsonb_build_object(
      'event_id', v_saved.event_id,
      'title', v_saved.title,
      'respondent_scope', v_saved.respondent_scope,
      'status', v_saved.status
    )
  );

  return v_saved;
end;
$$;

create or replace function public.delete_draft_event_survey(
  p_survey_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_profile_id uuid;
  v_existing public.event_surveys;
  v_branch_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  v_actor_profile_id := private.current_profile_id();
  if v_actor_profile_id is null then
    raise exception 'An active linked church profile is required.' using errcode = '42501';
  end if;

  select s.* into v_existing
  from public.event_surveys s
  where s.id = p_survey_id
  for update;

  if not found then
    return false;
  end if;

  select e.branch_id into v_branch_id
  from public.events e
  where e.id = v_existing.event_id;

  if not private.has_permission('manage_surveys', v_branch_id) then
    raise exception 'You do not have permission to delete this survey.'
      using errcode = '42501';
  end if;

  if v_existing.status <> 'draft' then
    raise exception 'Only draft surveys can be deleted. Close or archive active surveys instead.'
      using errcode = '22023';
  end if;

  if exists (select 1 from public.event_survey_responses r where r.survey_id = p_survey_id) then
    raise exception 'Surveys with recorded responses cannot be deleted.'
      using errcode = '22023';
  end if;

  delete from public.event_survey_questions where survey_id = p_survey_id;
  delete from public.event_surveys where id = p_survey_id;

  insert into public.audit_logs (
    actor_profile_id, action, entity_type, entity_id, branch_id, details
  ) values (
    v_actor_profile_id,
    'event_survey.deleted',
    'event_survey',
    v_existing.id,
    v_branch_id,
    pg_catalog.jsonb_build_object('title', v_existing.title)
  );

  return true;
end;
$$;

revoke all on function public.save_event_survey(uuid, uuid, text, text, text, text, timestamptz, timestamptz, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.delete_draft_event_survey(uuid)
  from public, anon, authenticated, service_role;

grant execute on function public.save_event_survey(uuid, uuid, text, text, text, text, timestamptz, timestamptz, jsonb)
  to authenticated;
grant execute on function public.delete_draft_event_survey(uuid)
  to authenticated;

commit;
