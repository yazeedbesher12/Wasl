BEGIN;
CREATE TABLE public.adaptive_pools (
  id uuid PRIMARY KEY, school_id uuid NOT NULL, section_subject_id uuid NOT NULL,
  unit_id uuid NOT NULL, created_by uuid NOT NULL REFERENCES public.users(id),
  title text NOT NULL, mode text NOT NULL CHECK (mode IN ('PRACTICE','DIAGNOSTIC')),
  question_limit integer NOT NULL CHECK (question_limit BETWEEN 1 AND 50),
  snapshot text NOT NULL,
  UNIQUE (school_id, section_subject_id, id),
  FOREIGN KEY (school_id, section_subject_id) REFERENCES public.section_subjects(school_id,id),
  FOREIGN KEY (school_id, unit_id) REFERENCES public.units(school_id,id)
);
CREATE TABLE public.adaptive_sessions (
  id uuid PRIMARY KEY, school_id uuid NOT NULL, section_subject_id uuid NOT NULL,
  pool_id uuid NOT NULL, student_id uuid NOT NULL REFERENCES public.users(id),
  state text NOT NULL,
  UNIQUE (pool_id, student_id),
  FOREIGN KEY (school_id, section_subject_id, pool_id)
    REFERENCES public.adaptive_pools(school_id,section_subject_id,id)
);
CREATE INDEX adaptive_sessions_school_id_student_id_idx ON public.adaptive_sessions(school_id,student_id);

ALTER TABLE public.adaptive_pools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.adaptive_pools FORCE ROW LEVEL SECURITY;
ALTER TABLE public.adaptive_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.adaptive_sessions FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.adaptive_pools TO wasl_tenant;
GRANT SELECT, INSERT, UPDATE (state) ON public.adaptive_sessions TO wasl_tenant;

CREATE POLICY adaptive_pool_read ON public.adaptive_pools FOR SELECT TO wasl_tenant
  USING (wasl_support.class_visible(school_id, section_subject_id));
CREATE POLICY adaptive_pool_create ON public.adaptive_pools FOR INSERT TO wasl_tenant
  WITH CHECK (wasl_support.is_actor(school_id, created_by)
    AND wasl_support.class_staff(school_id, section_subject_id, true)
    AND EXISTS (SELECT 1 FROM public.units u WHERE u.school_id = adaptive_pools.school_id
      AND u.section_subject_id = adaptive_pools.section_subject_id AND u.id = adaptive_pools.unit_id));
CREATE POLICY adaptive_session_read ON public.adaptive_sessions FOR SELECT TO wasl_tenant
  USING (wasl_support.learner_row(school_id, section_subject_id, student_id)
    AND wasl_support.enrolled(school_id, section_subject_id, student_id));
CREATE POLICY adaptive_session_start ON public.adaptive_sessions FOR INSERT TO wasl_tenant
  WITH CHECK (wasl_support.is_actor(school_id, student_id) AND wasl_support.learner_self(school_id, student_id)
    AND wasl_support.enrolled(school_id, section_subject_id, student_id));
CREATE POLICY adaptive_session_answer ON public.adaptive_sessions FOR UPDATE TO wasl_tenant
  USING (wasl_support.is_actor(school_id, student_id) AND wasl_support.learner_self(school_id, student_id)
    AND wasl_support.enrolled(school_id, section_subject_id, student_id));
COMMIT;
