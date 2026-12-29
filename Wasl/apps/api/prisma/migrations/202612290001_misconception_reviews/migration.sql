BEGIN;
ALTER TABLE public.adaptive_sessions ADD CONSTRAINT adaptive_sessions_school_id_section_subject_id_id_key
  UNIQUE (school_id, section_subject_id, id);
CREATE TABLE public.misconception_reviews (
  id uuid PRIMARY KEY, school_id uuid NOT NULL, section_subject_id uuid NOT NULL,
  session_id uuid NOT NULL, pattern_id text NOT NULL CHECK (pattern_id ~ '^[a-zA-Z0-9_-]{1,48}$'),
  decision text NOT NULL CHECK (decision IN ('CONFIRM', 'REJECT', 'CORRECT')),
  replacement_id text, note text NOT NULL CHECK (length(trim(note)) BETWEEN 1 AND 1000),
  reviewed_by uuid NOT NULL REFERENCES public.users(id), created_at timestamptz(3) NOT NULL,
  CHECK ((decision = 'CORRECT' AND replacement_id IS NOT NULL AND replacement_id <> pattern_id)
    OR (decision <> 'CORRECT' AND replacement_id IS NULL)),
  FOREIGN KEY (school_id, section_subject_id, session_id)
    REFERENCES public.adaptive_sessions(school_id, section_subject_id, id)
);
CREATE INDEX misconception_reviews_school_id_session_id_created_at_idx
  ON public.misconception_reviews(school_id, session_id, created_at);
ALTER TABLE public.misconception_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.misconception_reviews FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.misconception_reviews TO wasl_tenant;
CREATE POLICY misconception_review_read ON public.misconception_reviews FOR SELECT TO wasl_tenant
  USING (EXISTS (SELECT 1 FROM public.adaptive_sessions s
    WHERE s.id = session_id AND s.school_id = misconception_reviews.school_id
      AND s.section_subject_id = misconception_reviews.section_subject_id));
CREATE POLICY misconception_review_create ON public.misconception_reviews FOR INSERT TO wasl_tenant
  WITH CHECK (wasl_support.is_actor(school_id, reviewed_by)
    AND wasl_support.class_staff(school_id, section_subject_id, true)
    AND EXISTS (SELECT 1 FROM public.adaptive_sessions s
      WHERE s.id = session_id AND s.school_id = misconception_reviews.school_id
        AND s.section_subject_id = misconception_reviews.section_subject_id));
COMMIT;
