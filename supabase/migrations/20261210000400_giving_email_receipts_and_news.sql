-- PUBLIC-GIVING-RECEIPTS-AND-NEWS-001:
-- 1. Track automated email receipt delivery state on public_giving_donations
-- 2. Add locked-down church news email subscribers + article view counters with RPCs

BEGIN;

ALTER TABLE public.public_giving_donations
  ADD COLUMN IF NOT EXISTS email_receipt_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS email_receipt_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS email_receipt_error text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'public_giving_donations_email_receipt_status_check'
      AND conrelid = 'public.public_giving_donations'::regclass
  ) THEN
    ALTER TABLE public.public_giving_donations
      ADD CONSTRAINT public_giving_donations_email_receipt_status_check
      CHECK (email_receipt_status IN ('pending', 'sent', 'failed', 'provider_unconfigured'));
  END IF;
END $$;

-- Update submit_public_giving_donation to return masked donor email + email receipt status
CREATE OR REPLACE FUNCTION public.submit_public_giving_donation(
  p_donor_name text,
  p_donor_email text,
  p_amount numeric,
  p_currency_code text DEFAULT 'USD',
  p_fund_name text DEFAULT 'General Offering',
  p_payment_method text DEFAULT 'card',
  p_payment_reference text DEFAULT NULL,
  p_branch_id uuid DEFAULT NULL,
  p_donor_phone text DEFAULT NULL,
  p_is_public_recognition boolean DEFAULT true,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_name text := pg_catalog.btrim(coalesce(p_donor_name, ''));
  v_email text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_donor_email, '')));
  v_phone text := nullif(pg_catalog.btrim(coalesce(p_donor_phone, '')), '');
  v_currency text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_currency_code, 'USD')));
  v_fund text := pg_catalog.btrim(coalesce(p_fund_name, 'General Offering'));
  v_method text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_payment_method, 'card')));
  v_reference text := nullif(pg_catalog.btrim(coalesce(p_payment_reference, '')), '');
  v_note text := nullif(pg_catalog.btrim(coalesce(p_note, '')), '');
  v_branch_name text := NULL;
  v_receipt_code text := '';
  v_initials text := '';
  v_parts text[];
  v_local_part text := pg_catalog.split_part(v_email, '@', 1);
  v_domain_part text := pg_catalog.split_part(v_email, '@', 2);
  v_masked_email text := '';
  v_created public.public_giving_donations;
BEGIN
  IF pg_catalog.length(v_name) < 2 OR pg_catalog.length(v_name) > 120 THEN
    RAISE EXCEPTION 'Please enter your name (2 to 120 characters).' USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.length(v_email) < 5 OR pg_catalog.length(v_email) > 160 OR v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Please enter a valid email address for your giving receipt.' USING ERRCODE = '22023';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 10000000 THEN
    RAISE EXCEPTION 'Please enter a valid giving amount greater than zero.' USING ERRCODE = '22023';
  END IF;

  IF v_currency !~ '^[A-Z]{3,6}$' THEN
    RAISE EXCEPTION 'Currency code must be 3 to 6 uppercase letters.' USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.length(v_fund) < 2 OR pg_catalog.length(v_fund) > 100 THEN
    v_fund := 'General Offering';
  END IF;

  IF v_method NOT IN ('card', 'mobile_money', 'bank_transfer') THEN
    RAISE EXCEPTION 'Choose a supported payment method (card, mobile money, or bank transfer).' USING ERRCODE = '22023';
  END IF;

  IF v_reference IS NOT NULL AND pg_catalog.length(v_reference) > 100 THEN
    RAISE EXCEPTION 'Payment reference cannot exceed 100 characters.' USING ERRCODE = '22023';
  END IF;

  IF v_phone IS NOT NULL AND pg_catalog.length(v_phone) > 40 THEN
    RAISE EXCEPTION 'Phone number cannot exceed 40 characters.' USING ERRCODE = '22023';
  END IF;

  IF v_note IS NOT NULL AND pg_catalog.length(v_note) > 500 THEN
    RAISE EXCEPTION 'Note cannot exceed 500 characters.' USING ERRCODE = '22023';
  END IF;

  IF p_branch_id IS NOT NULL THEN
    SELECT b.name INTO v_branch_name
    FROM public.church_branches b
    WHERE b.id = p_branch_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Selected church campus could not be found.' USING ERRCODE = '23503';
    END IF;
  END IF;

  v_receipt_code := 'FHBC-GIV-' || pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.public_giving_donations (
    receipt_code,
    donor_name,
    donor_email,
    donor_phone,
    amount,
    currency_code,
    fund_name,
    payment_method,
    payment_reference,
    branch_id,
    is_public_recognition,
    note,
    status,
    email_receipt_status
  ) VALUES (
    v_receipt_code,
    v_name,
    v_email,
    v_phone,
    round(p_amount, 2),
    v_currency,
    v_fund,
    v_method,
    v_reference,
    p_branch_id,
    coalesce(p_is_public_recognition, true),
    v_note,
    'recorded',
    'pending'
  )
  RETURNING * INTO v_created;

  v_parts := pg_catalog.regexp_split_to_array(v_name, '\s+');
  IF array_length(v_parts, 1) >= 2 THEN
    v_initials := pg_catalog.upper(pg_catalog.left(v_parts[1], 1) || pg_catalog.left(v_parts[array_length(v_parts, 1)], 1));
  ELSE
    v_initials := pg_catalog.upper(pg_catalog.left(v_name, 1));
  END IF;

  IF pg_catalog.length(v_local_part) <= 2 THEN
    v_masked_email := pg_catalog.left(v_local_part, 1) || '***@' || v_domain_part;
  ELSE
    v_masked_email := pg_catalog.left(v_local_part, 1) || '***' || pg_catalog.right(v_local_part, 1) || '@' || v_domain_part;
  END IF;

  RETURN jsonb_build_object(
    'donation_id', v_created.id,
    'receipt_code', v_created.receipt_code,
    'donor_name', v_created.donor_name,
    'donor_email_masked', v_masked_email,
    'email_receipt_status', v_created.email_receipt_status,
    'initials', v_initials,
    'amount', v_created.amount,
    'currency_code', v_created.currency_code,
    'fund_name', v_created.fund_name,
    'payment_method', v_created.payment_method,
    'branch_id', v_created.branch_id,
    'branch_name', v_branch_name,
    'status', v_created.status,
    'submitted_at', v_created.created_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_public_giving_donation(text, text, numeric, text, text, text, text, uuid, text, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_public_giving_donation(text, text, numeric, text, text, text, text, uuid, text, boolean, text) TO anon, authenticated;

-- 2. Church News email subscriber signups (strictly locked down PII)
CREATE TABLE IF NOT EXISTS public.public_news_subscribers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  subscriber_name text,
  status text NOT NULL DEFAULT 'subscribed' CHECK (status IN ('subscribed', 'unsubscribed')),
  subscribed_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.public_news_subscribers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.public_news_subscribers FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.subscribe_to_church_news(
  p_email text,
  p_name text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_email, '')));
  v_name text := nullif(pg_catalog.btrim(coalesce(p_name, '')), '');
  v_existing public.public_news_subscribers;
  v_local_part text := pg_catalog.split_part(v_email, '@', 1);
  v_domain_part text := pg_catalog.split_part(v_email, '@', 2);
  v_masked text := '';
  v_already_subscribed boolean := false;
BEGIN
  IF pg_catalog.length(v_email) < 5 OR pg_catalog.length(v_email) > 160 OR v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Please enter a valid email address.' USING ERRCODE = '22023';
  END IF;

  IF v_name IS NOT NULL AND pg_catalog.length(v_name) > 120 THEN
    RAISE EXCEPTION 'Subscriber name cannot exceed 120 characters.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_existing
  FROM public.public_news_subscribers s
  WHERE s.email = v_email;

  IF FOUND THEN
    v_already_subscribed := (v_existing.status = 'subscribed');
    UPDATE public.public_news_subscribers
    SET status = 'subscribed',
        subscriber_name = coalesce(v_name, subscriber_name),
        updated_at = now()
    WHERE id = v_existing.id
    RETURNING * INTO v_existing;
  ELSE
    INSERT INTO public.public_news_subscribers (email, subscriber_name, status)
    VALUES (v_email, v_name, 'subscribed')
    RETURNING * INTO v_existing;
  END IF;

  IF pg_catalog.length(v_local_part) <= 2 THEN
    v_masked := pg_catalog.left(v_local_part, 1) || '***@' || v_domain_part;
  ELSE
    v_masked := pg_catalog.left(v_local_part, 1) || '***' || pg_catalog.right(v_local_part, 1) || '@' || v_domain_part;
  END IF;

  RETURN jsonb_build_object(
    'subscribed', true,
    'already_subscribed', v_already_subscribed,
    'masked_email', v_masked,
    'subscribed_at', v_existing.subscribed_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.subscribe_to_church_news(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.subscribe_to_church_news(text, text) TO anon, authenticated;

-- 3. News article view counters (read/increment via explicit RPCs only)
CREATE TABLE IF NOT EXISTS public.public_news_views (
  news_id text PRIMARY KEY,
  views_count integer NOT NULL DEFAULT 0 CHECK (views_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.public_news_views ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.public_news_views FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.increment_public_news_view(p_news_id text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_news_id text := pg_catalog.btrim(coalesce(p_news_id, ''));
  v_count integer := 0;
BEGIN
  IF pg_catalog.length(v_news_id) < 1 OR pg_catalog.length(v_news_id) > 120 THEN
    RAISE EXCEPTION 'Invalid news item identifier.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.public_news_views (news_id, views_count, updated_at)
  VALUES (v_news_id, 1, now())
  ON CONFLICT (news_id)
  DO UPDATE SET
    views_count = public.public_news_views.views_count + 1,
    updated_at = now()
  RETURNING views_count INTO v_count;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.increment_public_news_view(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_public_news_view(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_public_news_view_counts()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(jsonb_object_agg(news_id, views_count), '{}'::jsonb)
  FROM public.public_news_views;
$$;

REVOKE ALL ON FUNCTION public.get_public_news_view_counts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_news_view_counts() TO anon, authenticated;

COMMIT;
