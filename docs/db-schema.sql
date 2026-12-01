-- Budget Track database schema (PostgreSQL 16), generated from drizzle/*.sql at db83ba3.
-- Regenerate: apply drizzle/*.sql to an empty Postgres 16, then pg_dump --schema-only --no-owner --no-privileges.

--
-- PostgreSQL database dump
--

--
-- Name: account_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.account_type AS ENUM (
    'checking',
    'savings',
    'cash',
    'credit_card',
    'line_of_credit',
    'mortgage',
    'auto_loan',
    'student_loan',
    'personal_loan',
    'medical_debt',
    'other_debt',
    'other_asset',
    'other_liability'
);

--
-- Name: bank_connection_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.bank_connection_status AS ENUM (
    'active',
    'reconnect_needed'
);

--
-- Name: category_group_kind; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.category_group_kind AS ENUM (
    'normal',
    'cc_payments',
    'debt_payments',
    'internal'
);

--
-- Name: category_system_kind; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.category_system_kind AS ENUM (
    'rta',
    'uncategorized'
);

--
-- Name: cleared_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.cleared_status AS ENUM (
    'uncleared',
    'cleared',
    'reconciled'
);

--
-- Name: flag_color; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.flag_color AS ENUM (
    'red',
    'orange',
    'yellow',
    'green',
    'blue',
    'purple'
);

--
-- Name: frequency; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.frequency AS ENUM (
    'once',
    'daily',
    'weekly',
    'every_other_week',
    'twice_a_month',
    'every_4_weeks',
    'monthly',
    'every_other_month',
    'every_3_months',
    'every_4_months',
    'twice_a_year',
    'yearly',
    'every_other_year'
);

--
-- Name: payee_system_kind; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.payee_system_kind AS ENUM (
    'starting_balance',
    'reconciliation_adjustment',
    'fx_revaluation'
);

--
-- Name: repeat_unit; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.repeat_unit AS ENUM (
    'month',
    'year'
);

--
-- Name: target_cadence; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.target_cadence AS ENUM (
    'weekly',
    'monthly',
    'yearly',
    'custom',
    'none'
);

--
-- Name: target_debt_mode; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.target_debt_mode AS ENUM (
    'min_payment',
    'fixed',
    'payoff_by_date'
);

--
-- Name: target_kind; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.target_kind AS ENUM (
    'spending',
    'balance',
    'debt'
);

--
-- Name: target_mode; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.target_mode AS ENUM (
    'set_aside',
    'refill'
);

--
-- Name: undo_state; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.undo_state AS ENUM (
    'done',
    'undone'
);

--
-- Name: account; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.account (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    type public.account_type NOT NULL,
    account_class text GENERATED ALWAYS AS (
CASE
    WHEN (type = ANY (ARRAY['checking'::public.account_type, 'savings'::public.account_type, 'cash'::public.account_type])) THEN 'cash'::text
    WHEN (type = ANY (ARRAY['credit_card'::public.account_type, 'line_of_credit'::public.account_type])) THEN 'credit'::text
    ELSE 'tracking'::text
END) STORED NOT NULL,
    currency text DEFAULT 'PLN'::text NOT NULL,
    closed boolean DEFAULT false NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    note text,
    last_reconciled_at timestamp(3) with time zone,
    last_reconciled_balance bigint,
    interest_rate numeric(7,4),
    min_payment bigint,
    escrow_amount bigint,
    paired_category_id uuid,
    created_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    CONSTRAINT account_currency_iso CHECK ((currency ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT account_interest_rate_non_negative CHECK (((interest_rate IS NULL) OR (interest_rate >= (0)::numeric)))
);

--
-- Name: app_user; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_user (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    base_currency text DEFAULT 'PLN'::text NOT NULL,
    budget_start_month date NOT NULL,
    created_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    expected_monthly_income bigint,
    CONSTRAINT app_user_budget_start_first_of_month CHECK ((EXTRACT(day FROM budget_start_month) = (1)::numeric))
);

--
-- Name: assignment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.assignment (
    category_id uuid NOT NULL,
    month date NOT NULL,
    amount bigint NOT NULL,
    CONSTRAINT assignment_first_of_month CHECK ((EXTRACT(day FROM month) = (1)::numeric)),
    CONSTRAINT assignment_non_zero CHECK ((amount <> 0))
);

--
-- Name: bank_account; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bank_account (
    uid text NOT NULL,
    connection_id uuid NOT NULL,
    name text NOT NULL,
    iban text,
    currency text NOT NULL,
    account_id uuid,
    last_synced_at timestamp(3) with time zone,
    cash_account_type text
);

--
-- Name: bank_connection; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bank_connection (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    session_id text NOT NULL,
    aspsp_name text NOT NULL,
    aspsp_country text NOT NULL,
    valid_until timestamp(3) with time zone NOT NULL,
    status public.bank_connection_status DEFAULT 'active'::public.bank_connection_status NOT NULL,
    created_at timestamp(3) with time zone DEFAULT now() NOT NULL
);

--
-- Name: bank_import; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bank_import (
    import_id text NOT NULL,
    transaction_id uuid,
    auto_category_id uuid,
    created_at timestamp(3) with time zone DEFAULT now() NOT NULL
);

--
-- Name: category; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.category (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    name text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    hidden boolean DEFAULT false NOT NULL,
    note text,
    system_kind public.category_system_kind,
    linked_account_id uuid,
    deleted_at timestamp(3) with time zone,
    created_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL
);

--
-- Name: category_group; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.category_group (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    hidden boolean DEFAULT false NOT NULL,
    kind public.category_group_kind DEFAULT 'normal'::public.category_group_kind NOT NULL,
    created_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp(3) with time zone
);

--
-- Name: fx_rate; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fx_rate (
    currency text NOT NULL,
    date date NOT NULL,
    rate numeric(14,6) NOT NULL,
    source text DEFAULT 'nbp'::text NOT NULL,
    effective_date date NOT NULL
);

--
-- Name: loan_interest_override; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.loan_interest_override (
    account_id uuid NOT NULL,
    month date NOT NULL,
    amount bigint NOT NULL,
    CONSTRAINT loan_interest_override_first_of_month CHECK ((EXTRACT(day FROM month) = (1)::numeric))
);

--
-- Name: month_note; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.month_note (
    month date NOT NULL,
    note text NOT NULL,
    created_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    CONSTRAINT month_note_first_of_month CHECK ((EXTRACT(day FROM month) = (1)::numeric))
);

--
-- Name: payee; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payee (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    transfer_account_id uuid,
    system_kind public.payee_system_kind,
    last_category_id uuid,
    deleted_at timestamp(3) with time zone,
    created_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL
);

--
-- Name: payee_alias; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payee_alias (
    key text NOT NULL,
    payee_id uuid NOT NULL,
    created_at timestamp(3) with time zone DEFAULT now() NOT NULL
);

--
-- Name: scheduled_subtransaction; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.scheduled_subtransaction (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    scheduled_id uuid NOT NULL,
    amount bigint NOT NULL,
    category_id uuid,
    payee_id uuid,
    memo text,
    transfer_account_id uuid,
    sort_order integer DEFAULT 0 NOT NULL
);

--
-- Name: scheduled_transaction; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.scheduled_transaction (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    payee_id uuid,
    category_id uuid,
    memo text,
    amount bigint NOT NULL,
    fx_rate numeric(14,6),
    fx_rate_manual boolean DEFAULT false NOT NULL,
    flag public.flag_color,
    transfer_account_id uuid,
    is_split boolean DEFAULT false NOT NULL,
    frequency public.frequency NOT NULL,
    anchor_date date NOT NULL,
    next_date date NOT NULL,
    created_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL
);

--
-- Name: session; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.session (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    token_hash text NOT NULL,
    created_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    expires_at timestamp(3) with time zone NOT NULL,
    last_seen_at timestamp(3) with time zone NOT NULL,
    user_agent text
);

--
-- Name: subtransaction; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.subtransaction (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    txn_id uuid NOT NULL,
    amount bigint NOT NULL,
    amount_base bigint NOT NULL,
    category_id uuid,
    payee_id uuid,
    memo text,
    transfer_account_id uuid,
    transfer_txn_id uuid,
    sort_order integer DEFAULT 0 NOT NULL,
    deleted_at timestamp(3) with time zone,
    created_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL
);

--
-- Name: target; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.target (
    category_id uuid NOT NULL,
    kind public.target_kind NOT NULL,
    cadence public.target_cadence NOT NULL,
    amount bigint DEFAULT 0 NOT NULL,
    mode public.target_mode,
    due_weekday smallint,
    due_day_of_month smallint,
    due_date date,
    repeat_unit public.repeat_unit,
    repeat_every integer,
    start_month date NOT NULL,
    debt_mode public.target_debt_mode,
    snoozed_month date,
    created_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    CONSTRAINT target_amount_non_negative CHECK ((amount >= 0)),
    CONSTRAINT target_due_day_range CHECK (((due_day_of_month IS NULL) OR ((due_day_of_month >= 1) AND (due_day_of_month <= 31)))),
    CONSTRAINT target_due_weekday_range CHECK (((due_weekday IS NULL) OR ((due_weekday >= 0) AND (due_weekday <= 6)))),
    CONSTRAINT target_repeat_every_positive CHECK (((repeat_every IS NULL) OR (repeat_every >= 1))),
    CONSTRAINT target_snoozed_month_first_of_month CHECK (((snoozed_month IS NULL) OR (EXTRACT(day FROM snoozed_month) = (1)::numeric))),
    CONSTRAINT target_start_month_first_of_month CHECK ((EXTRACT(day FROM start_month) = (1)::numeric))
);

--
-- Name: transaction; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.transaction (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    date date NOT NULL,
    payee_id uuid,
    category_id uuid,
    memo text,
    amount bigint NOT NULL,
    amount_base bigint NOT NULL,
    fx_rate numeric(14,6),
    fx_rate_manual boolean DEFAULT false NOT NULL,
    cleared public.cleared_status DEFAULT 'uncleared'::public.cleared_status NOT NULL,
    approved boolean DEFAULT true NOT NULL,
    flag public.flag_color,
    transfer_account_id uuid,
    transfer_txn_id uuid,
    transfer_subtxn_id uuid,
    is_split boolean DEFAULT false NOT NULL,
    is_starting_balance boolean DEFAULT false NOT NULL,
    scheduled_id uuid,
    import_id text,
    external_id text,
    deleted_at timestamp(3) with time zone,
    created_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    imported_payee text,
    bank_pending boolean DEFAULT false NOT NULL,
    roundup_of uuid
);

--
-- Name: undo_entry; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.undo_entry (
    id bigint NOT NULL,
    label text NOT NULL,
    changes jsonb NOT NULL,
    state public.undo_state DEFAULT 'done'::public.undo_state NOT NULL,
    created_at timestamp(3) with time zone DEFAULT now() NOT NULL
);

--
-- Name: undo_entry_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.undo_entry_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

--
-- Name: undo_entry_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.undo_entry_id_seq OWNED BY public.undo_entry.id;

--
-- Name: v_ledger_line; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_ledger_line AS
 SELECT t.account_id,
    a.account_class,
    t.date,
    (date_trunc('month'::text, (t.date)::timestamp with time zone))::date AS month,
    t.category_id,
    t.amount,
    t.amount_base,
    (t.transfer_account_id IS NOT NULL) AS is_transfer,
    ca.account_class AS counter_account_class,
    t.is_starting_balance,
    t.id AS txn_id,
    NULL::uuid AS subtxn_id
   FROM ((public.transaction t
     JOIN public.account a ON ((a.id = t.account_id)))
     LEFT JOIN public.account ca ON ((ca.id = t.transfer_account_id)))
  WHERE ((t.deleted_at IS NULL) AND (NOT t.is_split))
UNION ALL
 SELECT t.account_id,
    a.account_class,
    t.date,
    (date_trunc('month'::text, (t.date)::timestamp with time zone))::date AS month,
    s.category_id,
    s.amount,
    s.amount_base,
    (s.transfer_account_id IS NOT NULL) AS is_transfer,
    ca.account_class AS counter_account_class,
    false AS is_starting_balance,
    t.id AS txn_id,
    s.id AS subtxn_id
   FROM (((public.subtransaction s
     JOIN public.transaction t ON ((t.id = s.txn_id)))
     JOIN public.account a ON ((a.id = t.account_id)))
     LEFT JOIN public.account ca ON ((ca.id = s.transfer_account_id)))
  WHERE ((s.deleted_at IS NULL) AND (t.deleted_at IS NULL) AND t.is_split);

--
-- Name: undo_entry id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.undo_entry ALTER COLUMN id SET DEFAULT nextval('public.undo_entry_id_seq'::regclass);

--
-- Name: account account_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account
    ADD CONSTRAINT account_pkey PRIMARY KEY (id);

--
-- Name: app_user app_user_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_user
    ADD CONSTRAINT app_user_pkey PRIMARY KEY (id);

--
-- Name: assignment assignment_category_id_month_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.assignment
    ADD CONSTRAINT assignment_category_id_month_pk PRIMARY KEY (category_id, month);

--
-- Name: bank_account bank_account_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bank_account
    ADD CONSTRAINT bank_account_pkey PRIMARY KEY (uid);

--
-- Name: bank_connection bank_connection_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bank_connection
    ADD CONSTRAINT bank_connection_pkey PRIMARY KEY (id);

--
-- Name: bank_import bank_import_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bank_import
    ADD CONSTRAINT bank_import_pkey PRIMARY KEY (import_id);

--
-- Name: category_group category_group_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.category_group
    ADD CONSTRAINT category_group_pkey PRIMARY KEY (id);

--
-- Name: category category_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.category
    ADD CONSTRAINT category_pkey PRIMARY KEY (id);

--
-- Name: fx_rate fx_rate_currency_date_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fx_rate
    ADD CONSTRAINT fx_rate_currency_date_pk PRIMARY KEY (currency, date);

--
-- Name: loan_interest_override loan_interest_override_account_id_month_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.loan_interest_override
    ADD CONSTRAINT loan_interest_override_account_id_month_pk PRIMARY KEY (account_id, month);

--
-- Name: month_note month_note_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.month_note
    ADD CONSTRAINT month_note_pkey PRIMARY KEY (month);

--
-- Name: payee_alias payee_alias_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payee_alias
    ADD CONSTRAINT payee_alias_pkey PRIMARY KEY (key);

--
-- Name: payee payee_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payee
    ADD CONSTRAINT payee_pkey PRIMARY KEY (id);

--
-- Name: payee payee_transfer_account_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payee
    ADD CONSTRAINT payee_transfer_account_id_unique UNIQUE (transfer_account_id);

--
-- Name: scheduled_subtransaction scheduled_subtransaction_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scheduled_subtransaction
    ADD CONSTRAINT scheduled_subtransaction_pkey PRIMARY KEY (id);

--
-- Name: scheduled_transaction scheduled_transaction_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scheduled_transaction
    ADD CONSTRAINT scheduled_transaction_pkey PRIMARY KEY (id);

--
-- Name: session session_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.session
    ADD CONSTRAINT session_pkey PRIMARY KEY (id);

--
-- Name: session session_token_hash_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.session
    ADD CONSTRAINT session_token_hash_unique UNIQUE (token_hash);

--
-- Name: subtransaction subtransaction_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subtransaction
    ADD CONSTRAINT subtransaction_pkey PRIMARY KEY (id);

--
-- Name: target target_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.target
    ADD CONSTRAINT target_pkey PRIMARY KEY (category_id);

--
-- Name: transaction transaction_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transaction
    ADD CONSTRAINT transaction_pkey PRIMARY KEY (id);

--
-- Name: undo_entry undo_entry_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.undo_entry
    ADD CONSTRAINT undo_entry_pkey PRIMARY KEY (id);

--
-- Name: app_user_singleton; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX app_user_singleton ON public.app_user USING btree ((true));

--
-- Name: bank_connection_aspsp; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX bank_connection_aspsp ON public.bank_connection USING btree (aspsp_name, aspsp_country);

--
-- Name: bank_import_transaction_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bank_import_transaction_id ON public.bank_import USING btree (transaction_id);

--
-- Name: category_group_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX category_group_id ON public.category USING btree (group_id);

--
-- Name: category_group_one_per_system_kind; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX category_group_one_per_system_kind ON public.category_group USING btree (kind) WHERE (kind <> 'normal'::public.category_group_kind);

--
-- Name: category_linked_account_live; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX category_linked_account_live ON public.category USING btree (linked_account_id) WHERE ((linked_account_id IS NOT NULL) AND (deleted_at IS NULL));

--
-- Name: category_one_per_system_kind; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX category_one_per_system_kind ON public.category USING btree (system_kind) WHERE (system_kind IS NOT NULL);

--
-- Name: payee_name_live; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX payee_name_live ON public.payee USING btree (lower(name)) WHERE ((deleted_at IS NULL) AND (transfer_account_id IS NULL) AND (system_kind IS NULL));

--
-- Name: payee_one_per_system_kind; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX payee_one_per_system_kind ON public.payee USING btree (system_kind) WHERE (system_kind IS NOT NULL);

--
-- Name: scheduled_subtransaction_scheduled_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX scheduled_subtransaction_scheduled_id ON public.scheduled_subtransaction USING btree (scheduled_id);

--
-- Name: subtransaction_category_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX subtransaction_category_id ON public.subtransaction USING btree (category_id);

--
-- Name: subtransaction_transfer_txn_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX subtransaction_transfer_txn_id ON public.subtransaction USING btree (transfer_txn_id);

--
-- Name: subtransaction_txn_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX subtransaction_txn_id ON public.subtransaction USING btree (txn_id);

--
-- Name: transaction_account_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX transaction_account_date ON public.transaction USING btree (account_id, date);

--
-- Name: transaction_category_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX transaction_category_id ON public.transaction USING btree (category_id);

--
-- Name: transaction_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX transaction_date ON public.transaction USING btree (date);

--
-- Name: transaction_external_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX transaction_external_id ON public.transaction USING btree (account_id, external_id) WHERE (external_id IS NOT NULL);

--
-- Name: transaction_import_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX transaction_import_id ON public.transaction USING btree (account_id, import_id) WHERE (import_id IS NOT NULL);

--
-- Name: transaction_payee_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX transaction_payee_id ON public.transaction USING btree (payee_id);

--
-- Name: transaction_roundup_of; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX transaction_roundup_of ON public.transaction USING btree (roundup_of);

--
-- Name: transaction_scheduled_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX transaction_scheduled_id ON public.transaction USING btree (scheduled_id);

--
-- Name: transaction_transfer_account_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX transaction_transfer_account_id ON public.transaction USING btree (transfer_account_id);

--
-- Name: transaction_transfer_txn_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX transaction_transfer_txn_id ON public.transaction USING btree (transfer_txn_id);

--
-- Name: account account_paired_category_id_category_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account
    ADD CONSTRAINT account_paired_category_id_category_id_fk FOREIGN KEY (paired_category_id) REFERENCES public.category(id);

--
-- Name: assignment assignment_category_id_category_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.assignment
    ADD CONSTRAINT assignment_category_id_category_id_fk FOREIGN KEY (category_id) REFERENCES public.category(id);

--
-- Name: bank_account bank_account_account_id_account_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bank_account
    ADD CONSTRAINT bank_account_account_id_account_id_fk FOREIGN KEY (account_id) REFERENCES public.account(id) ON DELETE SET NULL;

--
-- Name: bank_account bank_account_connection_id_bank_connection_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bank_account
    ADD CONSTRAINT bank_account_connection_id_bank_connection_id_fk FOREIGN KEY (connection_id) REFERENCES public.bank_connection(id);

--
-- Name: bank_import bank_import_transaction_id_transaction_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bank_import
    ADD CONSTRAINT bank_import_transaction_id_transaction_id_fk FOREIGN KEY (transaction_id) REFERENCES public.transaction(id);

--
-- Name: category category_group_id_category_group_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.category
    ADD CONSTRAINT category_group_id_category_group_id_fk FOREIGN KEY (group_id) REFERENCES public.category_group(id);

--
-- Name: category category_linked_account_id_account_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.category
    ADD CONSTRAINT category_linked_account_id_account_id_fk FOREIGN KEY (linked_account_id) REFERENCES public.account(id);

--
-- Name: loan_interest_override loan_interest_override_account_id_account_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.loan_interest_override
    ADD CONSTRAINT loan_interest_override_account_id_account_id_fk FOREIGN KEY (account_id) REFERENCES public.account(id);

--
-- Name: payee_alias payee_alias_payee_id_payee_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payee_alias
    ADD CONSTRAINT payee_alias_payee_id_payee_id_fk FOREIGN KEY (payee_id) REFERENCES public.payee(id);

--
-- Name: payee payee_last_category_id_category_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payee
    ADD CONSTRAINT payee_last_category_id_category_id_fk FOREIGN KEY (last_category_id) REFERENCES public.category(id);

--
-- Name: payee payee_transfer_account_id_account_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payee
    ADD CONSTRAINT payee_transfer_account_id_account_id_fk FOREIGN KEY (transfer_account_id) REFERENCES public.account(id);

--
-- Name: scheduled_subtransaction scheduled_subtransaction_category_id_category_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scheduled_subtransaction
    ADD CONSTRAINT scheduled_subtransaction_category_id_category_id_fk FOREIGN KEY (category_id) REFERENCES public.category(id);

--
-- Name: scheduled_subtransaction scheduled_subtransaction_payee_id_payee_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scheduled_subtransaction
    ADD CONSTRAINT scheduled_subtransaction_payee_id_payee_id_fk FOREIGN KEY (payee_id) REFERENCES public.payee(id);

--
-- Name: scheduled_subtransaction scheduled_subtransaction_scheduled_id_scheduled_transaction_id_; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scheduled_subtransaction
    ADD CONSTRAINT scheduled_subtransaction_scheduled_id_scheduled_transaction_id_ FOREIGN KEY (scheduled_id) REFERENCES public.scheduled_transaction(id);

--
-- Name: scheduled_subtransaction scheduled_subtransaction_transfer_account_id_account_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scheduled_subtransaction
    ADD CONSTRAINT scheduled_subtransaction_transfer_account_id_account_id_fk FOREIGN KEY (transfer_account_id) REFERENCES public.account(id);

--
-- Name: scheduled_transaction scheduled_transaction_account_id_account_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scheduled_transaction
    ADD CONSTRAINT scheduled_transaction_account_id_account_id_fk FOREIGN KEY (account_id) REFERENCES public.account(id);

--
-- Name: scheduled_transaction scheduled_transaction_category_id_category_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scheduled_transaction
    ADD CONSTRAINT scheduled_transaction_category_id_category_id_fk FOREIGN KEY (category_id) REFERENCES public.category(id);

--
-- Name: scheduled_transaction scheduled_transaction_payee_id_payee_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scheduled_transaction
    ADD CONSTRAINT scheduled_transaction_payee_id_payee_id_fk FOREIGN KEY (payee_id) REFERENCES public.payee(id);

--
-- Name: scheduled_transaction scheduled_transaction_transfer_account_id_account_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scheduled_transaction
    ADD CONSTRAINT scheduled_transaction_transfer_account_id_account_id_fk FOREIGN KEY (transfer_account_id) REFERENCES public.account(id);

--
-- Name: subtransaction subtransaction_category_id_category_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subtransaction
    ADD CONSTRAINT subtransaction_category_id_category_id_fk FOREIGN KEY (category_id) REFERENCES public.category(id);

--
-- Name: subtransaction subtransaction_payee_id_payee_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subtransaction
    ADD CONSTRAINT subtransaction_payee_id_payee_id_fk FOREIGN KEY (payee_id) REFERENCES public.payee(id);

--
-- Name: subtransaction subtransaction_transfer_account_id_account_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subtransaction
    ADD CONSTRAINT subtransaction_transfer_account_id_account_id_fk FOREIGN KEY (transfer_account_id) REFERENCES public.account(id);

--
-- Name: subtransaction subtransaction_transfer_txn_id_transaction_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subtransaction
    ADD CONSTRAINT subtransaction_transfer_txn_id_transaction_id_fk FOREIGN KEY (transfer_txn_id) REFERENCES public.transaction(id);

--
-- Name: subtransaction subtransaction_txn_id_transaction_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subtransaction
    ADD CONSTRAINT subtransaction_txn_id_transaction_id_fk FOREIGN KEY (txn_id) REFERENCES public.transaction(id);

--
-- Name: target target_category_id_category_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.target
    ADD CONSTRAINT target_category_id_category_id_fk FOREIGN KEY (category_id) REFERENCES public.category(id);

--
-- Name: transaction transaction_account_id_account_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transaction
    ADD CONSTRAINT transaction_account_id_account_id_fk FOREIGN KEY (account_id) REFERENCES public.account(id);

--
-- Name: transaction transaction_category_id_category_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transaction
    ADD CONSTRAINT transaction_category_id_category_id_fk FOREIGN KEY (category_id) REFERENCES public.category(id);

--
-- Name: transaction transaction_payee_id_payee_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transaction
    ADD CONSTRAINT transaction_payee_id_payee_id_fk FOREIGN KEY (payee_id) REFERENCES public.payee(id);

--
-- Name: transaction transaction_roundup_of_transaction_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transaction
    ADD CONSTRAINT transaction_roundup_of_transaction_id_fk FOREIGN KEY (roundup_of) REFERENCES public.transaction(id);

--
-- Name: transaction transaction_scheduled_id_scheduled_transaction_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transaction
    ADD CONSTRAINT transaction_scheduled_id_scheduled_transaction_id_fk FOREIGN KEY (scheduled_id) REFERENCES public.scheduled_transaction(id);

--
-- Name: transaction transaction_transfer_account_id_account_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transaction
    ADD CONSTRAINT transaction_transfer_account_id_account_id_fk FOREIGN KEY (transfer_account_id) REFERENCES public.account(id);

--
-- Name: transaction transaction_transfer_subtxn_id_subtransaction_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transaction
    ADD CONSTRAINT transaction_transfer_subtxn_id_subtransaction_id_fk FOREIGN KEY (transfer_subtxn_id) REFERENCES public.subtransaction(id);

--
-- Name: transaction transaction_transfer_txn_id_transaction_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transaction
    ADD CONSTRAINT transaction_transfer_txn_id_transaction_id_fk FOREIGN KEY (transfer_txn_id) REFERENCES public.transaction(id);

--
-- PostgreSQL database dump complete
--

