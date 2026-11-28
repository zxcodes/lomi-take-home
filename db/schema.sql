\restrict dbmate

-- Dumped from database version 18.7
-- Dumped by pg_dump version 18.7

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: document_versions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.document_versions (
    id uuid DEFAULT uuidv7() NOT NULL,
    document_id text NOT NULL,
    version integer NOT NULL,
    file_name text NOT NULL,
    pdf bytea NOT NULL,
    parsed_text text,
    status text DEFAULT 'queued'::text NOT NULL,
    failure_reason text,
    queued_at timestamp with time zone DEFAULT now() NOT NULL,
    carried_from_version_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    extracted_at timestamp with time zone,
    document_type text NOT NULL,
    CONSTRAINT document_versions_check CHECK (((status = 'failed'::text) = (failure_reason IS NOT NULL))),
    CONSTRAINT document_versions_document_type_check CHECK ((document_type = ANY (ARRAY['invoice'::text, 'lease'::text, 'market_report'::text]))),
    CONSTRAINT document_versions_status_check CHECK ((status = ANY (ARRAY['queued'::text, 'extracting'::text, 'extracted'::text, 'failed'::text, 'superseded'::text]))),
    CONSTRAINT document_versions_version_check CHECK ((version > 0))
);


--
-- Name: documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.documents (
    id text NOT NULL,
    type text NOT NULL,
    title text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT documents_type_check CHECK ((type = ANY (ARRAY['invoice'::text, 'lease'::text, 'market_report'::text])))
);


--
-- Name: extracted_values; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.extracted_values (
    id uuid DEFAULT uuidv7() NOT NULL,
    version_id uuid NOT NULL,
    attempt_id uuid NOT NULL,
    field text NOT NULL,
    value_type text NOT NULL,
    value text,
    quote text,
    gap_reason text,
    rejected_quote text,
    previous_value_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT extracted_values_check CHECK (((value IS NULL) = (gap_reason IS NOT NULL))),
    CONSTRAINT extracted_values_check1 CHECK (((value IS NULL) OR (quote IS NOT NULL))),
    CONSTRAINT extracted_values_value_type_check CHECK ((value_type = ANY (ARRAY['string'::text, 'date'::text, 'money'::text, 'number'::text, 'percent'::text])))
);


--
-- Name: extraction_attempts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.extraction_attempts (
    id uuid DEFAULT uuidv7() NOT NULL,
    version_id uuid NOT NULL,
    attempt_no integer NOT NULL,
    state text DEFAULT 'running'::text NOT NULL,
    lease_token uuid NOT NULL,
    lease_expires_at timestamp with time zone NOT NULL,
    model text,
    prompt text,
    raw_response text,
    error text,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    finished_at timestamp with time zone,
    CONSTRAINT extraction_attempts_attempt_no_check CHECK ((attempt_no > 0)),
    CONSTRAINT extraction_attempts_state_check CHECK ((state = ANY (ARRAY['running'::text, 'succeeded'::text, 'failed'::text, 'expired'::text, 'cancelled'::text])))
);


--
-- Name: reviews; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reviews (
    id bigint NOT NULL,
    value_id uuid NOT NULL,
    decision text NOT NULL,
    corrected_value text,
    note text,
    carried_from_review_id bigint,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT reviews_check CHECK (((decision = 'corrected'::text) = (corrected_value IS NOT NULL))),
    CONSTRAINT reviews_decision_check CHECK ((decision = ANY (ARRAY['approved'::text, 'corrected'::text])))
);


--
-- Name: version_progress; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.version_progress AS
 SELECT v.id AS version_id,
    p.total,
    p.pending,
    p.approved,
    p.corrected,
    p.carried_over,
    p.gaps,
    p.last_reviewed_at
   FROM (public.document_versions v
     CROSS JOIN LATERAL ( SELECT (count(*))::integer AS total,
            (count(*) FILTER (WHERE (lr.decision IS NULL)))::integer AS pending,
            (count(*) FILTER (WHERE ((lr.decision = 'approved'::text) AND (lr.carried_from_review_id IS NULL))))::integer AS approved,
            (count(*) FILTER (WHERE ((lr.decision = 'corrected'::text) AND (lr.carried_from_review_id IS NULL))))::integer AS corrected,
            (count(*) FILTER (WHERE (lr.carried_from_review_id IS NOT NULL)))::integer AS carried_over,
            (count(*) FILTER (WHERE (ev.value IS NULL)))::integer AS gaps,
            max(lr.created_at) AS last_reviewed_at
           FROM (public.extracted_values ev
             LEFT JOIN public.reviews lr ON ((lr.id = ( SELECT max(r.id) AS max
                   FROM public.reviews r
                  WHERE (r.value_id = ev.id)))))
          WHERE (ev.version_id = v.id)) p);


--
-- Name: document_summaries; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.document_summaries AS
 SELECT d.id,
    d.type,
    d.title,
    d.created_at,
    cv.id AS version_id,
    cv.version,
    cv.status,
    cv.failure_reason,
    cv.file_name,
    ( SELECT (count(*))::integer AS count
           FROM public.extraction_attempts a
          WHERE ((a.version_id = cv.id) AND (a.started_at >= cv.queued_at))) AS attempts,
    GREATEST(cv.created_at, cv.queued_at, cv.extracted_at, p.last_reviewed_at) AS updated_at,
        CASE
            WHEN (cv.status = ANY (ARRAY['queued'::text, 'extracting'::text])) THEN 'progress'::text
            WHEN (cv.status = 'failed'::text) THEN 'failed'::text
            WHEN (p.pending > 0) THEN 'review'::text
            ELSE 'reviewed'::text
        END AS bucket,
    p.total,
    p.pending,
    p.approved,
    p.corrected,
    p.carried_over,
    p.gaps
   FROM ((public.documents d
     JOIN LATERAL ( SELECT v.id,
            v.version,
            v.status,
            v.failure_reason,
            v.file_name,
            v.created_at,
            v.queued_at,
            v.extracted_at
           FROM public.document_versions v
          WHERE (v.document_id = d.id)
          ORDER BY v.version DESC
         LIMIT 1) cv ON (true))
     JOIN public.version_progress p ON ((p.version_id = cv.id)));


--
-- Name: reviews_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.reviews ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.reviews_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    version character varying NOT NULL
);


--
-- Name: document_versions document_versions_document_id_version_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_versions
    ADD CONSTRAINT document_versions_document_id_version_key UNIQUE (document_id, version);


--
-- Name: document_versions document_versions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_versions
    ADD CONSTRAINT document_versions_pkey PRIMARY KEY (id);


--
-- Name: documents documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT documents_pkey PRIMARY KEY (id);


--
-- Name: extracted_values extracted_values_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.extracted_values
    ADD CONSTRAINT extracted_values_pkey PRIMARY KEY (id);


--
-- Name: extracted_values extracted_values_version_id_field_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.extracted_values
    ADD CONSTRAINT extracted_values_version_id_field_key UNIQUE (version_id, field);


--
-- Name: extraction_attempts extraction_attempts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.extraction_attempts
    ADD CONSTRAINT extraction_attempts_pkey PRIMARY KEY (id);


--
-- Name: extraction_attempts extraction_attempts_version_id_attempt_no_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.extraction_attempts
    ADD CONSTRAINT extraction_attempts_version_id_attempt_no_key UNIQUE (version_id, attempt_no);


--
-- Name: reviews reviews_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_pkey PRIMARY KEY (id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (version);


--
-- Name: document_versions_unfinished; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX document_versions_unfinished ON public.document_versions USING btree (queued_at) WHERE (status = ANY (ARRAY['queued'::text, 'extracting'::text]));


--
-- Name: extraction_attempts_one_running; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX extraction_attempts_one_running ON public.extraction_attempts USING btree (version_id) WHERE (state = 'running'::text);


--
-- Name: reviews_latest; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reviews_latest ON public.reviews USING btree (value_id, id DESC);


--
-- Name: document_versions document_versions_carried_from_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_versions
    ADD CONSTRAINT document_versions_carried_from_version_id_fkey FOREIGN KEY (carried_from_version_id) REFERENCES public.document_versions(id);


--
-- Name: document_versions document_versions_document_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_versions
    ADD CONSTRAINT document_versions_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.documents(id);


--
-- Name: extracted_values extracted_values_attempt_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.extracted_values
    ADD CONSTRAINT extracted_values_attempt_id_fkey FOREIGN KEY (attempt_id) REFERENCES public.extraction_attempts(id);


--
-- Name: extracted_values extracted_values_previous_value_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.extracted_values
    ADD CONSTRAINT extracted_values_previous_value_id_fkey FOREIGN KEY (previous_value_id) REFERENCES public.extracted_values(id);


--
-- Name: extracted_values extracted_values_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.extracted_values
    ADD CONSTRAINT extracted_values_version_id_fkey FOREIGN KEY (version_id) REFERENCES public.document_versions(id);


--
-- Name: extraction_attempts extraction_attempts_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.extraction_attempts
    ADD CONSTRAINT extraction_attempts_version_id_fkey FOREIGN KEY (version_id) REFERENCES public.document_versions(id);


--
-- Name: reviews reviews_carried_from_review_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_carried_from_review_id_fkey FOREIGN KEY (carried_from_review_id) REFERENCES public.reviews(id);


--
-- Name: reviews reviews_value_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_value_id_fkey FOREIGN KEY (value_id) REFERENCES public.extracted_values(id);


--
-- PostgreSQL database dump complete
--

\unrestrict dbmate


--
-- Dbmate schema migrations
--

INSERT INTO public.schema_migrations (version) VALUES
    ('20261127133101'),
    ('20261127154812'),
    ('20261128080029');
