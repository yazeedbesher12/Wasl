BEGIN;
CREATE TABLE public.spaced_review_states (
  id uuid PRIMARY KEY, school_id uuid NOT NULL, section_subject_id uuid NOT NULL,
  student_id uuid NOT NULL REFERENCES public.users(id), state text NOT NULL,
  UNIQUE (section_subject_id, student_id),
  FOREIGN KEY (school_id, section_subject_id) REFERENCES public.section_subjects(school_id,id)
);
CREATE INDEX spaced_review_states_school_id_student_id_idx ON public.spaced_review_states(school_id,student_id);
ALTER TABLE public.spaced_review_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.spaced_review_states FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE (state) ON public.spaced_review_states TO wasl_tenant;
CREATE POLICY spaced_review_read ON public.spaced_review_states FOR SELECT TO wasl_tenant
  USING (wasl_support.learner_row(school_id,section_subject_id,student_id)
    AND wasl_support.enrolled(school_id,section_subject_id,student_id));
CREATE POLICY spaced_review_start ON public.spaced_review_states FOR INSERT TO wasl_tenant
  WITH CHECK (wasl_support.is_actor(school_id,student_id) AND wasl_support.learner_self(school_id,student_id)
    AND wasl_support.enrolled(school_id,section_subject_id,student_id));
CREATE POLICY spaced_review_answer ON public.spaced_review_states FOR UPDATE TO wasl_tenant
  USING (wasl_support.is_actor(school_id,student_id) AND wasl_support.learner_self(school_id,student_id)
    AND wasl_support.enrolled(school_id,section_subject_id,student_id))
  WITH CHECK (wasl_support.is_actor(school_id,student_id) AND wasl_support.learner_self(school_id,student_id)
    AND wasl_support.enrolled(school_id,section_subject_id,student_id));
COMMIT;
