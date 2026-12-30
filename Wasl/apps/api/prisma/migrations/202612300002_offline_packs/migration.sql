BEGIN;
CREATE TABLE public.offline_packs (
  id uuid PRIMARY KEY, school_id uuid NOT NULL, section_subject_id uuid NOT NULL,
  lesson_id uuid NOT NULL, pool_id uuid NOT NULL, student_id uuid NOT NULL REFERENCES public.users(id),
  state text NOT NULL, UNIQUE (lesson_id, pool_id, student_id),
  FOREIGN KEY (school_id, lesson_id) REFERENCES public.lessons(school_id, id),
  FOREIGN KEY (school_id, section_subject_id, pool_id) REFERENCES public.adaptive_pools(school_id, section_subject_id, id)
);
CREATE INDEX offline_packs_school_id_student_id_idx ON public.offline_packs(school_id, student_id);
ALTER TABLE public.offline_packs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offline_packs FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE (state) ON public.offline_packs TO wasl_tenant;
CREATE POLICY offline_pack_read ON public.offline_packs FOR SELECT TO wasl_tenant
  USING (wasl_support.is_actor(school_id, student_id) AND wasl_support.learner_self(school_id, student_id)
    AND wasl_support.enrolled(school_id, section_subject_id, student_id)
    AND EXISTS (SELECT 1 FROM public.lessons l WHERE l.school_id = offline_packs.school_id AND l.id = offline_packs.lesson_id AND l.status = 'PUBLISHED'));
CREATE POLICY offline_pack_download ON public.offline_packs FOR INSERT TO wasl_tenant
  WITH CHECK (wasl_support.is_actor(school_id, student_id) AND wasl_support.learner_self(school_id, student_id)
    AND wasl_support.enrolled(school_id, section_subject_id, student_id)
    AND EXISTS (
      SELECT 1 FROM public.lessons l JOIN public.adaptive_pools p ON p.school_id = l.school_id AND p.unit_id = l.unit_id
      WHERE l.school_id = offline_packs.school_id AND l.id = offline_packs.lesson_id AND p.id = offline_packs.pool_id
        AND p.mode = 'PRACTICE' AND p.section_subject_id = offline_packs.section_subject_id AND l.status = 'PUBLISHED'
    ));
CREATE POLICY offline_pack_sync ON public.offline_packs FOR UPDATE TO wasl_tenant
  USING (wasl_support.is_actor(school_id, student_id) AND wasl_support.learner_self(school_id, student_id)
    AND wasl_support.enrolled(school_id, section_subject_id, student_id)
    AND EXISTS (SELECT 1 FROM public.lessons l WHERE l.school_id = offline_packs.school_id AND l.id = offline_packs.lesson_id AND l.status = 'PUBLISHED'));
COMMIT;
