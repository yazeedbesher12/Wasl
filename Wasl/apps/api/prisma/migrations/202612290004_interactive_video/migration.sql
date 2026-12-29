BEGIN;
CREATE TABLE public.video_publications (
  id uuid PRIMARY KEY, school_id uuid NOT NULL, section_subject_id uuid NOT NULL, lesson_id uuid NOT NULL,
  sealed_setup text NOT NULL, created_at timestamp(3) NOT NULL, created_by uuid NOT NULL REFERENCES public.users(id),
  UNIQUE (school_id, section_subject_id, id),
  FOREIGN KEY (school_id, section_subject_id) REFERENCES public.section_subjects(school_id, id),
  FOREIGN KEY (school_id, lesson_id) REFERENCES public.lessons(school_id, id)
);
CREATE INDEX video_publications_school_id_lesson_id_created_at_idx ON public.video_publications(school_id, lesson_id, created_at);
CREATE TABLE public.video_attempts (
  id uuid PRIMARY KEY, school_id uuid NOT NULL, section_subject_id uuid NOT NULL, video_id uuid NOT NULL,
  student_id uuid NOT NULL REFERENCES public.users(id), state text NOT NULL,
  UNIQUE (video_id, student_id),
  FOREIGN KEY (school_id, section_subject_id, video_id) REFERENCES public.video_publications(school_id, section_subject_id, id)
);
CREATE INDEX video_attempts_school_id_student_id_idx ON public.video_attempts(school_id, student_id);
ALTER TABLE public.video_publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_publications FORCE ROW LEVEL SECURITY;
ALTER TABLE public.video_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_attempts FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.video_publications TO wasl_tenant;
GRANT SELECT, INSERT, UPDATE (state) ON public.video_attempts TO wasl_tenant;

CREATE POLICY video_publish_read ON public.video_publications FOR SELECT TO wasl_tenant
  USING (wasl_support.class_visible(school_id, section_subject_id)
    AND EXISTS (SELECT 1 FROM public.lessons l WHERE l.school_id = video_publications.school_id AND l.id = video_publications.lesson_id));
CREATE POLICY video_publish_write ON public.video_publications FOR INSERT TO wasl_tenant
  WITH CHECK (wasl_support.class_staff(school_id, section_subject_id, true)
    AND wasl_support.is_actor(school_id, created_by)
    AND EXISTS (SELECT 1 FROM public.lessons l JOIN public.units u ON u.school_id = l.school_id AND u.id = l.unit_id
      WHERE l.school_id = video_publications.school_id AND l.id = video_publications.lesson_id
        AND u.section_subject_id = video_publications.section_subject_id));
CREATE POLICY video_attempt_read ON public.video_attempts FOR SELECT TO wasl_tenant
  USING (wasl_support.enrolled(school_id, section_subject_id, student_id)
    AND (wasl_support.class_staff(school_id, section_subject_id, false)
      OR (wasl_support.is_actor(school_id, student_id) AND wasl_support.learner_self(school_id, student_id))));
CREATE POLICY video_attempt_start ON public.video_attempts FOR INSERT TO wasl_tenant
  WITH CHECK (wasl_support.enrolled(school_id, section_subject_id, student_id)
    AND wasl_support.is_actor(school_id, student_id) AND wasl_support.learner_self(school_id, student_id)
    AND EXISTS (SELECT 1 FROM public.video_publications v WHERE v.id = video_id));
CREATE POLICY video_attempt_update ON public.video_attempts FOR UPDATE TO wasl_tenant
  USING (wasl_support.enrolled(school_id, section_subject_id, student_id)
    AND wasl_support.is_actor(school_id, student_id) AND wasl_support.learner_self(school_id, student_id)
    AND EXISTS (SELECT 1 FROM public.video_publications v WHERE v.id = video_id));
COMMIT;
