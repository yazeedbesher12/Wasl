BEGIN;
CREATE TABLE public.support_group_assignments (
  id uuid PRIMARY KEY,
  school_id uuid NOT NULL,
  section_subject_id uuid NOT NULL,
  skill_id uuid NOT NULL,
  lesson_id uuid NOT NULL,
  student_id uuid NOT NULL REFERENCES public.users(id),
  created_by uuid NOT NULL REFERENCES public.users(id),
  created_at timestamp(3) NOT NULL,
  CONSTRAINT support_group_assignment_target_key UNIQUE (section_subject_id, skill_id, lesson_id, student_id),
  FOREIGN KEY (school_id, section_subject_id) REFERENCES public.section_subjects(school_id, id),
  FOREIGN KEY (school_id, skill_id) REFERENCES public.skills(school_id, id),
  FOREIGN KEY (school_id, lesson_id) REFERENCES public.lessons(school_id, id)
);
CREATE INDEX support_group_assignment_student_idx ON public.support_group_assignments(school_id, student_id);
ALTER TABLE public.support_group_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_group_assignments FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.support_group_assignments TO wasl_tenant;

CREATE POLICY support_group_assignment_read ON public.support_group_assignments FOR SELECT TO wasl_tenant
  USING (wasl_support.enrolled(school_id, section_subject_id, student_id)
    AND (wasl_support.class_staff(school_id, section_subject_id, false)
      OR (wasl_support.is_actor(school_id, student_id) AND wasl_support.learner_self(school_id, student_id))));
CREATE POLICY support_group_assignment_create ON public.support_group_assignments FOR INSERT TO wasl_tenant
  WITH CHECK (wasl_support.class_staff(school_id, section_subject_id, true)
    AND wasl_support.enrolled(school_id, section_subject_id, student_id)
    AND wasl_support.is_actor(school_id, created_by)
    AND EXISTS (
      SELECT 1 FROM public.lessons l JOIN public.units u ON u.school_id = l.school_id AND u.id = l.unit_id
      WHERE l.school_id = support_group_assignments.school_id AND l.id = lesson_id
        AND u.section_subject_id = support_group_assignments.section_subject_id AND l.status = 'PUBLISHED'
    )
    AND EXISTS (
      SELECT 1 FROM public.skills s JOIN public.section_subjects c ON c.school_id = s.school_id AND c.subject_id = s.subject_id
      WHERE s.school_id = support_group_assignments.school_id AND s.id = skill_id AND c.id = support_group_assignments.section_subject_id
    ));
COMMIT;
