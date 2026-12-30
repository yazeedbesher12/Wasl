BEGIN;
CREATE TABLE public.lesson_experiments (
  id uuid PRIMARY KEY, school_id uuid NOT NULL, section_subject_id uuid NOT NULL, lesson_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('line','spring')), instruction text NOT NULL, created_at timestamp(3) NOT NULL, created_by uuid NOT NULL REFERENCES public.users(id),
  UNIQUE (school_id, section_subject_id, id),
  FOREIGN KEY (school_id, section_subject_id) REFERENCES public.section_subjects(school_id, id),
  FOREIGN KEY (school_id, lesson_id) REFERENCES public.lessons(school_id, id)
);
CREATE INDEX lesson_experiments_school_id_lesson_id_created_at_idx ON public.lesson_experiments(school_id, lesson_id, created_at);
CREATE TABLE public.experiment_attempts (
  id uuid PRIMARY KEY, school_id uuid NOT NULL, section_subject_id uuid NOT NULL, experiment_id uuid NOT NULL,
  student_id uuid NOT NULL REFERENCES public.users(id), result text NOT NULL,
  UNIQUE (experiment_id, student_id),
  FOREIGN KEY (school_id, section_subject_id, experiment_id) REFERENCES public.lesson_experiments(school_id, section_subject_id, id)
);
CREATE INDEX experiment_attempts_school_id_student_id_idx ON public.experiment_attempts(school_id, student_id);
ALTER TABLE public.lesson_experiments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_experiments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.experiment_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.experiment_attempts FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.lesson_experiments TO wasl_tenant;
GRANT SELECT, INSERT ON public.experiment_attempts TO wasl_tenant;

CREATE POLICY experiment_publish_read ON public.lesson_experiments FOR SELECT TO wasl_tenant
  USING (wasl_support.class_visible(school_id, section_subject_id)
    AND EXISTS (SELECT 1 FROM public.lessons l WHERE l.school_id = lesson_experiments.school_id AND l.id = lesson_experiments.lesson_id));
CREATE POLICY experiment_publish_write ON public.lesson_experiments FOR INSERT TO wasl_tenant
  WITH CHECK (wasl_support.class_staff(school_id, section_subject_id, true)
    AND wasl_support.is_actor(school_id, created_by)
    AND EXISTS (SELECT 1 FROM public.lessons l JOIN public.units u ON u.school_id = l.school_id AND u.id = l.unit_id
      WHERE l.school_id = lesson_experiments.school_id AND l.id = lesson_experiments.lesson_id
        AND u.section_subject_id = lesson_experiments.section_subject_id));
CREATE POLICY experiment_attempt_read ON public.experiment_attempts FOR SELECT TO wasl_tenant
  USING (wasl_support.enrolled(school_id, section_subject_id, student_id)
    AND (wasl_support.class_staff(school_id, section_subject_id, false)
      OR (wasl_support.is_actor(school_id, student_id) AND wasl_support.learner_self(school_id, student_id))));
CREATE POLICY experiment_attempt_start ON public.experiment_attempts FOR INSERT TO wasl_tenant
  WITH CHECK (wasl_support.enrolled(school_id, section_subject_id, student_id)
    AND wasl_support.is_actor(school_id, student_id) AND wasl_support.learner_self(school_id, student_id)
    AND EXISTS (SELECT 1 FROM public.lesson_experiments v WHERE v.id = experiment_id));
COMMIT;
