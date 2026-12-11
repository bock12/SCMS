-- PUBLIC-GIVING-001: Public donation & giving intent submission with privacy-safe Recent Donors recognition feed

BEGIN;

CREATE TABLE IF NOT EXISTS public.public_giving_donations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_code text NOT NULL UNIQUE,
  donor_name text NOT NULL,
  donor_email text NOT NULL,
  donor_phone text,
  amount numeric(14, 2) NOT NULL CHECK (amount > 0 AND amount <= 10000000),
  currency_code text NOT NULL DEFAULT 'USD' CHECK (char_length(currency_code) BETWEEN 3 AND 6),
  fund_name text NOT NULL DEFAULT 'General Offering',
  payment_method text NOT NULL CHECK (payment_method IN ('card', 'mobile_money', 'bank_transfer')),
  payment_reference text,
  branch_id uuid REFERENCES public.church_branches(id) ON DELETE SET NULL,
  is_public_recognition boolean NOT NULL DEFAULT true,
  note text,
  status text NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded', 'verified', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_public_giving_donations_recent_public
  ON public.public_giving_donations (created_at DESC)
  WHERE is_public_recognition = true AND status <> 'cancelled';

-- Strictly lock down direct table access so donor emails/phones/references are never exposed to anon callers
ALTER TABLE public.public_giving_donations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.public_giving_donations FROM PUBLIC, anon, authenticated;

-- 1. Submit public donation / stewardship intent (no portal login required)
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
    status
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
    'recorded'
  )
  RETURNING * INTO v_created;

  v_parts := pg_catalog.regexp_split_to_array(v_name, '\s+');
  IF array_length(v_parts, 1) >= 2 THEN
    v_initials := pg_catalog.upper(pg_catalog.left(v_parts[1], 1) || pg_catalog.left(v_parts[array_length(v_parts, 1)], 1));
  ELSE
    v_initials := pg_catalog.upper(pg_catalog.left(v_name, 1));
  END IF;

  RETURN jsonb_build_object(
    'donation_id', v_created.id,
    'receipt_code', v_created.receipt_code,
    'donor_name', v_created.donor_name,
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

-- 2. Privacy-safe public recent donors recognition feed (never exposes email, phone, or references)
CREATE OR REPLACE FUNCTION public.get_public_recent_donors(p_limit integer DEFAULT 20)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_limit integer := GREATEST(1, LEAST(coalesce(p_limit, 20), 50));
  v_rows jsonb := '[]'::jsonb;
BEGIN
  SELECT coalesce(jsonb_agg(item_row), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT jsonb_build_object(
      'id', d.id,
      'display_name', d.donor_name,
      'initials', CASE
        WHEN array_length(pg_catalog.regexp_split_to_array(pg_catalog.btrim(d.donor_name), '\s+'), 1) >= 2 THEN
          pg_catalog.upper(
            pg_catalog.left((pg_catalog.regexp_split_to_array(pg_catalog.btrim(d.donor_name), '\s+'))[1], 1) ||
            pg_catalog.left((pg_catalog.regexp_split_to_array(pg_catalog.btrim(d.donor_name), '\s+'))[array_length(pg_catalog.regexp_split_to_array(pg_catalog.btrim(d.donor_name), '\s+'), 1)], 1)
          )
        ELSE pg_catalog.upper(pg_catalog.left(pg_catalog.btrim(d.donor_name), 1))
      END,
      'amount', d.amount,
      'currency_code', d.currency_code,
      'fund_name', d.fund_name,
      'created_at', d.created_at
    ) AS item_row
    FROM public.public_giving_donations d
    WHERE d.is_public_recognition = true
      AND d.status <> 'cancelled'
    ORDER BY d.created_at DESC
    LIMIT v_limit
  ) recent_rows;

  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_recent_donors(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_recent_donors(integer) TO anon, authenticated;

COMMIT;
