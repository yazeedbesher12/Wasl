BEGIN;
CREATE TABLE public.reading_passages (
  id uuid PRIMARY KEY, school_id uuid NOT NULL, section_subject_id uuid NOT NULL, lesson_id uuid NOT NULL,
  text text NOT NULL, created_at timestamp(3) NOT NULL, created_by uuid NOT NULL REFERENCES public.users(id),
  UNIQUE (school_id, section_subject_id, id),
  FOREIGN KEY (school_id, section_subject_id) REFERENCES public.section_subjects(school_id, id),
  FOREIGN KEY (school_id, lesson_id) REFERENCES public.lessons(school_id, id)
);
CREATE INDEX reading_passages_school_id_lesson_id_created_at_idx ON public.reading_passages(school_id, lesson_id, created_at);
CREATE TABLE public.reading_attempts (
  id uuid PRIMARY KEY, school_id uuid NOT NULL, section_subject_id uuid NOT NULL, passage_id uuid NOT NULL,
  student_id uuid NOT NULL REFERENCES public.users(id), report text NOT NULL, created_at timestamp(3) NOT NULL,
  FOREIGN KEY (school_id, section_subject_id, passage_id) REFERENCES public.reading_passages(school_id, section_subject_id, id)
);
CREATE INDEX reading_attempts_school_id_student_id_idx ON public.reading_attempts(school_id, student_id);
ALTER TABLE public.reading_passages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reading_passages FORCE ROW LEVEL SECURITY;
ALTER TABLE public.reading_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reading_attempts FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.reading_passages TO wasl_tenant;
GRANT SELECT, INSERT ON public.reading_attempts TO wasl_tenant;

CREATE POLICY reading_publish_read ON public.reading_passages FOR SELECT TO wasl_tenant
  USING (wasl_support.class_visible(school_id, section_subject_id)
    AND EXISTS (SELECT 1 FROM public.lessons l WHERE l.school_id = reading_passages.school_id AND l.id = reading_passages.lesson_id));
CREATE POLICY reading_publish_write ON public.reading_passages FOR INSERT TO wasl_tenant
  WITH CHECK (wasl_support.class_staff(school_id, section_subject_id, true)
    AND wasl_support.is_actor(school_id, created_by)
    AND EXISTS (SELECT 1 FROM public.lessons l JOIN public.units u ON u.school_id = l.school_id AND u.id = l.unit_id
      WHERE l.school_id = reading_passages.school_id AND l.id = reading_passages.lesson_id
        AND u.section_subject_id = reading_passages.section_subject_id));
CREATE POLICY reading_attempt_read ON public.reading_attempts FOR SELECT TO wasl_tenant
  USING (wasl_support.enrolled(school_id, section_subject_id, student_id)
    AND (wasl_support.class_staff(school_id, section_subject_id, false)
      OR (wasl_support.is_actor(school_id, student_id) AND wasl_support.learner_self(school_id, student_id))));
CREATE POLICY reading_attempt_start ON public.reading_attempts FOR INSERT TO wasl_tenant
  WITH CHECK (wasl_support.enrolled(school_id, section_subject_id, student_id)
    AND wasl_support.is_actor(school_id, student_id) AND wasl_support.learner_self(school_id, student_id)
    AND EXISTS (SELECT 1 FROM public.reading_passages v WHERE v.id = passage_id));
COMMIT;
