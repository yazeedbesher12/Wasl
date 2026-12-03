BEGIN;

-- Release 1 completion (timetable, discussions, devices) and Release 2
-- learning support. Every table is school-owned and protected by forced RLS.
-- Authority comes from the signed per-transaction proof checked by
-- wasl_assessment.verified_actor; helpers below never trust app.* settings.

CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'ABSENT', 'LATE', 'EXCUSED');
CREATE TYPE "DevicePlatform" AS ENUM ('IOS', 'ANDROID', 'WEB');
CREATE TYPE "CatchUpStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'CANCELLED');
CREATE TYPE "CatchUpItemKind" AS ENUM ('LESSON', 'ASSESSMENT');
CREATE TYPE "AlertKind" AS ENUM ('REPEATED_ABSENCE', 'OVERDUE_WORK', 'FALLING_AVERAGE', 'LOW_SKILL');
CREATE TYPE "AlertStatus" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'RESOLVED');
CREATE TYPE "InterventionStatus" AS ENUM ('PLANNED', 'IN_PROGRESS', 'COMPLETED');

CREATE TABLE "timetable_slots" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "section_subject_id" UUID NOT NULL,
    "weekday" SMALLINT NOT NULL,
    "starts_at" TEXT NOT NULL,
    "ends_at" TEXT NOT NULL,
    "room" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "timetable_slots_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "timetable_slots_weekday_check" CHECK ("weekday" BETWEEN 0 AND 6),
    CONSTRAINT "timetable_slots_time_check" CHECK ("starts_at" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      AND "ends_at" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "starts_at" < "ends_at"),
    CONSTRAINT "timetable_slots_room_check" CHECK ("room" IS NULL OR char_length("room") BETWEEN 1 AND 60)
);

CREATE TABLE "discussions" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "section_subject_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "locked" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "discussions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "discussions_text_check" CHECK (char_length("title") BETWEEN 1 AND 200 AND char_length("body") BETWEEN 1 AND 5000)
);

CREATE TABLE "discussion_posts" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "discussion_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "discussion_posts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "discussion_posts_body_check" CHECK (char_length("body") BETWEEN 1 AND 5000)
);

CREATE TABLE "devices" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "platform" "DevicePlatform" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "devices_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "devices_token_check" CHECK (char_length("token") BETWEEN 8 AND 300)
);

CREATE TABLE "attendance_records" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "section_subject_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "status" "AttendanceStatus" NOT NULL,
    "note" TEXT,
    "recorded_by" UUID NOT NULL,
    "recorded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "attendance_records_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "attendance_records_note_check" CHECK ("note" IS NULL OR char_length("note") <= 500)
);

CREATE TABLE "lesson_view_progress" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "lesson_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "progress" INTEGER NOT NULL,
    "completed_at" TIMESTAMP(3),
    "last_viewed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "lesson_view_progress_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "lesson_view_progress_range_check" CHECK ("progress" BETWEEN 0 AND 100
      AND ("completed_at" IS NULL OR "progress" = 100))
);

CREATE TABLE "skills" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,
    "code" TEXT,
    "name_ar" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "description" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "skills_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "skills_text_check" CHECK (char_length("name_ar") BETWEEN 1 AND 150 AND char_length("name_en") BETWEEN 1 AND 150
      AND ("code" IS NULL OR char_length("code") BETWEEN 1 AND 30) AND ("description" IS NULL OR char_length("description") <= 1000))
);

CREATE TABLE "skill_prerequisites" (
    "school_id" UUID NOT NULL,
    "skill_id" UUID NOT NULL,
    "prerequisite_id" UUID NOT NULL,
    CONSTRAINT "skill_prerequisites_pkey" PRIMARY KEY ("skill_id","prerequisite_id"),
    CONSTRAINT "skill_prerequisites_self_check" CHECK ("skill_id" <> "prerequisite_id")
);

CREATE TABLE "question_skills" (
    "school_id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "skill_id" UUID NOT NULL,
    CONSTRAINT "question_skills_pkey" PRIMARY KEY ("question_id","skill_id")
);

CREATE TABLE "skill_evidence" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "section_subject_id" UUID NOT NULL,
    "assessment_id" UUID NOT NULL,
    "skill_id" UUID,
    "earned" DOUBLE PRECISION NOT NULL,
    "possible" DOUBLE PRECISION NOT NULL,
    "recorded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "skill_evidence_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "skill_evidence_range_check" CHECK ("possible" > 0 AND "possible" < 'Infinity'::double precision
      AND "earned" >= 0 AND "earned" <= "possible" + 1e-9)
);

CREATE TABLE "path_rules" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "section_subject_id" UUID NOT NULL,
    "skill_id" UUID NOT NULL,
    "threshold" INTEGER NOT NULL,
    "lesson_id" UUID,
    "assessment_id" UUID,
    "note" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "path_rules_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "path_rules_threshold_check" CHECK ("threshold" BETWEEN 1 AND 100),
    CONSTRAINT "path_rules_target_check" CHECK ("lesson_id" IS NOT NULL OR "assessment_id" IS NOT NULL OR "note" IS NOT NULL),
    CONSTRAINT "path_rules_note_check" CHECK ("note" IS NULL OR char_length("note") BETWEEN 1 AND 1000)
);

CREATE TABLE "catch_up_plans" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "section_subject_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "created_by" UUID NOT NULL,
    "missed_from" DATE NOT NULL,
    "missed_to" DATE NOT NULL,
    "deadline" DATE NOT NULL,
    "study_days" SMALLINT[] NOT NULL,
    "status" "CatchUpStatus" NOT NULL DEFAULT 'ACTIVE',
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "catch_up_plans_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "catch_up_plans_dates_check" CHECK ("missed_from" <= "missed_to" AND "missed_to" <= "deadline"),
    CONSTRAINT "catch_up_plans_days_check" CHECK (cardinality("study_days") BETWEEN 1 AND 7
      AND "study_days" <@ ARRAY[0,1,2,3,4,5,6]::SMALLINT[]),
    CONSTRAINT "catch_up_plans_note_check" CHECK ("note" IS NULL OR char_length("note") <= 1000)
);

CREATE TABLE "catch_up_items" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "kind" "CatchUpItemKind" NOT NULL,
    "lesson_id" UUID,
    "assessment_id" UUID,
    "position" INTEGER NOT NULL,
    "due_on" DATE NOT NULL,
    "done_at" TIMESTAMP(3),
    CONSTRAINT "catch_up_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "catch_up_items_kind_check" CHECK (("kind" = 'LESSON' AND "lesson_id" IS NOT NULL AND "assessment_id" IS NULL)
      OR ("kind" = 'ASSESSMENT' AND "assessment_id" IS NOT NULL AND "lesson_id" IS NULL)),
    CONSTRAINT "catch_up_items_position_check" CHECK ("position" >= 0)
);

CREATE TABLE "support_alerts" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "section_subject_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "kind" "AlertKind" NOT NULL,
    "metric" DOUBLE PRECISION NOT NULL,
    "period_key" TEXT NOT NULL,
    "status" "AlertStatus" NOT NULL DEFAULT 'OPEN',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMP(3),
    CONSTRAINT "support_alerts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "support_alerts_period_check" CHECK (char_length("period_key") BETWEEN 1 AND 80),
    CONSTRAINT "support_alerts_resolved_check" CHECK (("status" = 'RESOLVED') = ("resolved_at" IS NOT NULL))
);

CREATE TABLE "intervention_plans" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "alert_id" UUID,
    "section_subject_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "teacher_id" UUID NOT NULL,
    "goal" TEXT NOT NULL,
    "actions" TEXT NOT NULL,
    "follow_up_on" DATE,
    "status" "InterventionStatus" NOT NULL DEFAULT 'PLANNED',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "intervention_plans_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "intervention_plans_text_check" CHECK (char_length("goal") BETWEEN 1 AND 1000 AND char_length("actions") BETWEEN 1 AND 4000)
);

CREATE INDEX "timetable_slots_school_id_idx" ON "timetable_slots"("school_id");
CREATE INDEX "timetable_slots_section_subject_id_idx" ON "timetable_slots"("section_subject_id");
CREATE INDEX "discussions_school_id_idx" ON "discussions"("school_id");
CREATE INDEX "discussions_section_subject_id_idx" ON "discussions"("section_subject_id");
CREATE INDEX "discussion_posts_school_id_idx" ON "discussion_posts"("school_id");
CREATE INDEX "discussion_posts_discussion_id_idx" ON "discussion_posts"("discussion_id");
CREATE UNIQUE INDEX "devices_school_id_user_id_token_key" ON "devices"("school_id", "user_id", "token");
CREATE INDEX "devices_school_id_idx" ON "devices"("school_id");
CREATE INDEX "devices_user_id_idx" ON "devices"("user_id");
CREATE INDEX "attendance_records_school_id_idx" ON "attendance_records"("school_id");
CREATE INDEX "attendance_records_student_id_idx" ON "attendance_records"("student_id");
CREATE UNIQUE INDEX "attendance_records_section_subject_id_student_id_date_key" ON "attendance_records"("section_subject_id", "student_id", "date");
CREATE INDEX "lesson_view_progress_school_id_idx" ON "lesson_view_progress"("school_id");
CREATE INDEX "lesson_view_progress_student_id_idx" ON "lesson_view_progress"("student_id");
CREATE UNIQUE INDEX "lesson_view_progress_lesson_id_student_id_key" ON "lesson_view_progress"("lesson_id", "student_id");
CREATE INDEX "skills_school_id_idx" ON "skills"("school_id");
CREATE INDEX "skills_subject_id_idx" ON "skills"("subject_id");
CREATE INDEX "skill_prerequisites_school_id_idx" ON "skill_prerequisites"("school_id");
CREATE INDEX "question_skills_school_id_idx" ON "question_skills"("school_id");
CREATE INDEX "question_skills_skill_id_idx" ON "question_skills"("skill_id");
CREATE INDEX "skill_evidence_school_id_idx" ON "skill_evidence"("school_id");
CREATE INDEX "skill_evidence_student_id_idx" ON "skill_evidence"("student_id");
CREATE INDEX "skill_evidence_assessment_id_idx" ON "skill_evidence"("assessment_id");
CREATE UNIQUE INDEX "skill_evidence_assessment_student_skill_key" ON "skill_evidence"("assessment_id", "student_id", "skill_id") NULLS NOT DISTINCT;
CREATE INDEX "path_rules_school_id_idx" ON "path_rules"("school_id");
CREATE INDEX "path_rules_section_subject_id_idx" ON "path_rules"("section_subject_id");
CREATE INDEX "catch_up_plans_school_id_idx" ON "catch_up_plans"("school_id");
CREATE INDEX "catch_up_plans_student_id_idx" ON "catch_up_plans"("student_id");
CREATE INDEX "catch_up_items_school_id_idx" ON "catch_up_items"("school_id");
CREATE INDEX "catch_up_items_plan_id_idx" ON "catch_up_items"("plan_id");
CREATE INDEX "support_alerts_school_id_idx" ON "support_alerts"("school_id");
CREATE INDEX "support_alerts_student_id_idx" ON "support_alerts"("student_id");
CREATE UNIQUE INDEX "support_alerts_section_subject_id_student_id_kind_period_ke_key" ON "support_alerts"("section_subject_id", "student_id", "kind", "period_key");
CREATE INDEX "intervention_plans_school_id_idx" ON "intervention_plans"("school_id");
CREATE INDEX "intervention_plans_student_id_idx" ON "intervention_plans"("student_id");

-- Same-school references: a row can never point into another school.
CREATE UNIQUE INDEX skills_school_row_idx ON public.skills (school_id, id);
CREATE UNIQUE INDEX discussions_school_row_idx ON public.discussions (school_id, id);
CREATE UNIQUE INDEX catch_up_plans_school_row_idx ON public.catch_up_plans (school_id, id);
CREATE UNIQUE INDEX support_alerts_school_row_idx ON public.support_alerts (school_id, id);

ALTER TABLE "discussion_posts" ADD CONSTRAINT "discussion_posts_discussion_id_fkey" FOREIGN KEY ("discussion_id") REFERENCES "discussions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "catch_up_items" ADD CONSTRAINT "catch_up_items_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "catch_up_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE public.timetable_slots ADD CONSTRAINT timetable_school_assignment_fk FOREIGN KEY (school_id, section_subject_id) REFERENCES public.section_subjects (school_id, id);
ALTER TABLE public.discussions ADD CONSTRAINT discussions_school_assignment_fk FOREIGN KEY (school_id, section_subject_id) REFERENCES public.section_subjects (school_id, id),
  ADD CONSTRAINT discussions_author_fk FOREIGN KEY (author_id) REFERENCES public.users (id);
ALTER TABLE public.discussion_posts ADD CONSTRAINT discussion_posts_school_discussion_fk FOREIGN KEY (school_id, discussion_id) REFERENCES public.discussions (school_id, id),
  ADD CONSTRAINT discussion_posts_author_fk FOREIGN KEY (author_id) REFERENCES public.users (id);
ALTER TABLE public.devices ADD CONSTRAINT devices_school_fk FOREIGN KEY (school_id) REFERENCES public.schools (id),
  ADD CONSTRAINT devices_user_fk FOREIGN KEY (user_id) REFERENCES public.users (id);
ALTER TABLE public.attendance_records ADD CONSTRAINT attendance_school_assignment_fk FOREIGN KEY (school_id, section_subject_id) REFERENCES public.section_subjects (school_id, id),
  ADD CONSTRAINT attendance_student_fk FOREIGN KEY (student_id) REFERENCES public.users (id),
  ADD CONSTRAINT attendance_recorder_fk FOREIGN KEY (recorded_by) REFERENCES public.users (id);
ALTER TABLE public.lesson_view_progress ADD CONSTRAINT progress_school_lesson_fk FOREIGN KEY (school_id, lesson_id) REFERENCES public.lessons (school_id, id),
  ADD CONSTRAINT progress_student_fk FOREIGN KEY (student_id) REFERENCES public.users (id);
ALTER TABLE public.skills ADD CONSTRAINT skills_school_subject_fk FOREIGN KEY (school_id, subject_id) REFERENCES public.subjects (school_id, id),
  ADD CONSTRAINT skills_creator_fk FOREIGN KEY (created_by) REFERENCES public.users (id);
ALTER TABLE public.skill_prerequisites ADD CONSTRAINT prerequisites_school_skill_fk FOREIGN KEY (school_id, skill_id) REFERENCES public.skills (school_id, id),
  ADD CONSTRAINT prerequisites_school_prerequisite_fk FOREIGN KEY (school_id, prerequisite_id) REFERENCES public.skills (school_id, id);
ALTER TABLE public.question_skills ADD CONSTRAINT question_skills_school_question_fk FOREIGN KEY (school_id, question_id) REFERENCES public.questions (school_id, id),
  ADD CONSTRAINT question_skills_school_skill_fk FOREIGN KEY (school_id, skill_id) REFERENCES public.skills (school_id, id);
ALTER TABLE public.skill_evidence ADD CONSTRAINT evidence_school_assignment_fk FOREIGN KEY (school_id, section_subject_id) REFERENCES public.section_subjects (school_id, id),
  ADD CONSTRAINT evidence_school_assessment_fk FOREIGN KEY (school_id, assessment_id) REFERENCES public.assessments (school_id, id),
  ADD CONSTRAINT evidence_school_skill_fk FOREIGN KEY (school_id, skill_id) REFERENCES public.skills (school_id, id),
  ADD CONSTRAINT evidence_student_fk FOREIGN KEY (student_id) REFERENCES public.users (id);
ALTER TABLE public.path_rules ADD CONSTRAINT rules_school_assignment_fk FOREIGN KEY (school_id, section_subject_id) REFERENCES public.section_subjects (school_id, id),
  ADD CONSTRAINT rules_school_skill_fk FOREIGN KEY (school_id, skill_id) REFERENCES public.skills (school_id, id),
  ADD CONSTRAINT rules_school_lesson_fk FOREIGN KEY (school_id, lesson_id) REFERENCES public.lessons (school_id, id),
  ADD CONSTRAINT rules_school_assessment_fk FOREIGN KEY (school_id, assessment_id) REFERENCES public.assessments (school_id, id),
  ADD CONSTRAINT rules_creator_fk FOREIGN KEY (created_by) REFERENCES public.users (id);
ALTER TABLE public.catch_up_plans ADD CONSTRAINT plans_school_assignment_fk FOREIGN KEY (school_id, section_subject_id) REFERENCES public.section_subjects (school_id, id),
  ADD CONSTRAINT plans_student_fk FOREIGN KEY (student_id) REFERENCES public.users (id),
  ADD CONSTRAINT plans_creator_fk FOREIGN KEY (created_by) REFERENCES public.users (id);
ALTER TABLE public.catch_up_items ADD CONSTRAINT items_school_plan_fk FOREIGN KEY (school_id, plan_id) REFERENCES public.catch_up_plans (school_id, id),
  ADD CONSTRAINT items_school_lesson_fk FOREIGN KEY (school_id, lesson_id) REFERENCES public.lessons (school_id, id),
  ADD CONSTRAINT items_school_assessment_fk FOREIGN KEY (school_id, assessment_id) REFERENCES public.assessments (school_id, id);
ALTER TABLE public.support_alerts ADD CONSTRAINT alerts_school_assignment_fk FOREIGN KEY (school_id, section_subject_id) REFERENCES public.section_subjects (school_id, id),
  ADD CONSTRAINT alerts_student_fk FOREIGN KEY (student_id) REFERENCES public.users (id);
ALTER TABLE public.intervention_plans ADD CONSTRAINT interventions_school_assignment_fk FOREIGN KEY (school_id, section_subject_id) REFERENCES public.section_subjects (school_id, id),
  ADD CONSTRAINT interventions_school_alert_fk FOREIGN KEY (school_id, alert_id) REFERENCES public.support_alerts (school_id, id),
  ADD CONSTRAINT interventions_student_fk FOREIGN KEY (student_id) REFERENCES public.users (id),
  ADD CONSTRAINT interventions_teacher_fk FOREIGN KEY (teacher_id) REFERENCES public.users (id);

-- Column reads used by the security-definer helpers.
GRANT SELECT (id, school_id, section_id, subject_id, teacher_id) ON public.section_subjects TO wasl_subject_verifier;
GRANT SELECT (id, school_id, academic_year_id) ON public.sections TO wasl_subject_verifier;
GRANT SELECT (id, school_id, archived) ON public.academic_years TO wasl_subject_verifier;
GRANT SELECT (school_id, section_id, student_id, status) ON public.enrollments TO wasl_subject_verifier;
GRANT SELECT (id, school_id, section_subject_id, status, results_released_at) ON public.assessments TO wasl_subject_verifier;
-- push_targets compares the row's xmin, a system column, so this read is table-level.
GRANT SELECT ON public.notifications TO wasl_subject_verifier;
CREATE POLICY support_notification_verifier ON public.notifications FOR SELECT TO wasl_subject_verifier USING (true);
GRANT SELECT ON public.skills, public.question_skills, public.catch_up_plans, public.discussions, public.devices TO wasl_subject_verifier;

CREATE SCHEMA wasl_support;
REVOKE ALL ON SCHEMA wasl_support FROM PUBLIC;
GRANT USAGE ON SCHEMA wasl_support TO wasl_tenant, wasl_assessment_staff, wasl_academic_admin;
GRANT USAGE, CREATE ON SCHEMA wasl_support TO wasl_subject_verifier;

-- The proof names the actor in this school.
CREATE FUNCTION wasl_support.is_actor(school uuid, person uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM wasl_assessment.verified_actor($1) v WHERE v.actor = $2);
$$;

-- Administrator, or the teacher assigned to this class. Writing needs the
-- content-write proof and an open academic year.
CREATE FUNCTION wasl_support.class_staff(school uuid, assignment uuid, writing boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM wasl_assessment.verified_actor($1) v
    JOIN public.section_subjects a ON a.school_id = $1 AND a.id = $2
    JOIN public.sections s ON s.school_id = $1 AND s.id = a.section_id
    JOIN public.academic_years y ON y.school_id = $1 AND y.id = s.academic_year_id
    WHERE (v.role = 'SCHOOL_ADMIN' OR (v.role = 'TEACHER' AND a.teacher_id = v.actor))
      AND CASE WHEN $3 THEN v.purpose = 'assessment:content-write' AND NOT y.archived
        ELSE v.purpose IN ('assessment:metadata','assessment:content-write') END);
$$;

-- An active student of the class section.
CREATE FUNCTION wasl_support.enrolled(school uuid, assignment uuid, student uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.section_subjects a
    JOIN public.enrollments e ON e.school_id = $1 AND e.section_id = a.section_id AND e.student_id = $3 AND e.status = 'ACTIVE'
    JOIN public.memberships m ON m.school_id = $1 AND m.user_id = $3 AND m.role = 'STUDENT' AND m.active
    JOIN public.users u ON u.id = $3 AND u.active
    WHERE a.school_id = $1 AND a.id = $2);
$$;

-- The student themself, or a verified parent of that student.
CREATE FUNCTION wasl_support.learner_self(school uuid, student uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM wasl_assessment.verified_actor($1) v
    WHERE (v.role = 'STUDENT' AND v.actor = $2 AND v.purpose IN ('assessment:metadata','assessment:read'))
      OR (v.role = 'PARENT' AND (v.purpose = 'assessment:metadata' OR (v.purpose = 'assessment:read' AND v.target = $2))
        AND wasl_assessment.linked_child($1, v.actor, $2)));
$$;

CREATE FUNCTION wasl_support.learner_row(school uuid, assignment uuid, student uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT wasl_support.class_staff($1, $2, false) OR wasl_support.learner_self($1, $3);
$$;

-- Class visibility for every runtime pool (the underlying helper is not granted to all of them).
CREATE FUNCTION wasl_support.class_visible(school uuid, assignment uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT wasl_assessment.class_access($1, $2, NULL, false);
$$;

CREATE FUNCTION wasl_support.lesson_assignment(school uuid, lesson uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT u.section_subject_id FROM public.lessons l JOIN public.units u ON u.school_id = $1 AND u.id = l.unit_id
  WHERE l.school_id = $1 AND l.id = $2;
$$;

CREATE FUNCTION wasl_support.timetable_write(school uuid, assignment uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT wasl_academic.can_manage($1) AND wasl_private.class_open($1, $2);
$$;

-- Discussions are for the class: administrator, assigned teacher, enrolled students.
CREATE FUNCTION wasl_support.discussion_reader(school uuid, assignment uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT wasl_assessment.class_access($1, $2, NULL, false) AND EXISTS (SELECT 1 FROM wasl_assessment.verified_actor($1) v
    WHERE v.role IN ('SCHOOL_ADMIN','TEACHER','STUDENT') AND v.purpose IN ('assessment:metadata','assessment:content-write'));
$$;

CREATE FUNCTION wasl_support.discussion_writer(school uuid, assignment uuid, author uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT wasl_private.class_open($1, $2) AND EXISTS (SELECT 1 FROM wasl_assessment.verified_actor($1) v
    WHERE v.actor = $3 AND v.purpose IN ('assessment:metadata','assessment:content-write') AND (
      (v.role = 'STUDENT' AND wasl_support.enrolled($1, $2, $3))
      OR (v.role = 'TEACHER' AND EXISTS (SELECT 1 FROM public.section_subjects a WHERE a.school_id = $1 AND a.id = $2 AND a.teacher_id = $3))));
$$;

CREATE FUNCTION wasl_support.post_access(school uuid, discussion uuid, author uuid, writing boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.discussions d WHERE d.school_id = $1 AND d.id = $2
    AND CASE WHEN $4 THEN NOT d.locked AND wasl_support.discussion_writer($1, d.section_subject_id, $3)
      ELSE wasl_support.discussion_reader($1, d.section_subject_id) END);
$$;

-- A member manages only their own push registrations.
CREATE FUNCTION wasl_support.own_device(school uuid, owner uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT wasl_private.active_school_member($1, $2) AND EXISTS (SELECT 1 FROM wasl_assessment.verified_actor($1) v
    WHERE v.actor = $2 AND v.purpose = 'assessment:metadata');
$$;

-- Push targets only for notification rows written by this same transaction.
CREATE FUNCTION wasl_support.push_targets(school uuid, notification_ids uuid[])
RETURNS TABLE(user_id uuid, token text, platform public."DevicePlatform")
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT DISTINCT d.user_id, d.token, d.platform FROM public.notifications n
  JOIN public.devices d ON d.user_id = n.user_id
  WHERE n.school_id = $1 AND n.id = ANY ($2)
    AND n.xmin::text = (pg_catalog.pg_current_xact_id_if_assigned()::text::bigint % 4294967296)::text
    AND EXISTS (SELECT 1 FROM wasl_assessment.verified_actor($1) v);
$$;

CREATE FUNCTION wasl_support.attendance_write(school uuid, assignment uuid, student uuid, recorder uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT wasl_support.class_staff($1, $2, true) AND wasl_support.enrolled($1, $2, $3) AND wasl_support.is_actor($1, $4);
$$;

CREATE FUNCTION wasl_support.progress_visible(school uuid, lesson uuid, student uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT wasl_support.learner_row($1, wasl_support.lesson_assignment($1, $2), $3);
$$;

CREATE FUNCTION wasl_support.progress_write(school uuid, lesson uuid, student uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM wasl_assessment.verified_actor($1) v
    JOIN public.lessons l ON l.school_id = $1 AND l.id = $2 AND l.status = 'PUBLISHED'
    WHERE v.role = 'STUDENT' AND v.actor = $3 AND v.purpose = 'assessment:metadata'
      AND wasl_support.enrolled($1, wasl_support.lesson_assignment($1, $2), $3));
$$;

-- Subject staff: administrator, or a teacher of the subject. Release and the
-- question-bank pool read skills with their own proofs.
CREATE FUNCTION wasl_support.subject_staff(school uuid, subject uuid, writing boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM wasl_assessment.verified_actor($1) v
    WHERE CASE WHEN $3 THEN v.purpose = 'assessment:content-write'
      ELSE v.purpose IN ('assessment:metadata','assessment:content-write','assessment:staff-read','assessment:staff-write','assessment:staff-release') END
    AND (v.role = 'SCHOOL_ADMIN' OR (v.role = 'TEACHER' AND EXISTS (
      SELECT 1 FROM public.section_subjects a
      JOIN public.sections s ON s.school_id = $1 AND s.id = a.section_id
      JOIN public.academic_years y ON y.school_id = $1 AND y.id = s.academic_year_id
      WHERE a.school_id = $1 AND a.subject_id = $2 AND a.teacher_id = v.actor AND (NOT $3 OR NOT y.archived)))));
$$;

CREATE FUNCTION wasl_support.subject_visible(school uuid, subject uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT wasl_support.subject_staff($1, $2, false) OR EXISTS (SELECT 1 FROM public.section_subjects a
    WHERE a.school_id = $1 AND a.subject_id = $2 AND wasl_assessment.class_access($1, a.id, NULL, false));
$$;

CREATE FUNCTION wasl_support.skill_subject(school uuid, skill uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT k.subject_id FROM public.skills k WHERE k.school_id = $1 AND k.id = $2;
$$;

CREATE FUNCTION wasl_support.prerequisite_write(school uuid, skill uuid, prerequisite uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT wasl_support.skill_subject($1, $2) = wasl_support.skill_subject($1, $3)
    AND wasl_support.subject_staff($1, wasl_support.skill_subject($1, $2), true);
$$;

-- Tags are written with the question-bank proof by the bank owner or an administrator.
CREATE FUNCTION wasl_support.question_tag_write(school uuid, question uuid, skill uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.questions q
    JOIN public.question_banks b ON b.school_id = $1 AND b.id = q.question_bank_id
    CROSS JOIN wasl_assessment.verified_actor($1) v
    WHERE q.school_id = $1 AND q.id = $2 AND b.subject_id = wasl_support.skill_subject($1, $3)
      AND v.purpose = 'assessment:staff-write' AND (v.role = 'SCHOOL_ADMIN' OR (v.role = 'TEACHER' AND b.owner_id = v.actor)));
$$;

-- Evidence is accepted only while releasing that assessment, and only with
-- the values the database derives itself from the stored marks and tags.
CREATE FUNCTION wasl_support.evidence_valid(school uuid, student uuid, assignment uuid, assessment uuid, skill uuid,
  earned double precision, possible double precision)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM wasl_assessment.verified_actor($1) v
    JOIN public.assessments a ON a.school_id = $1 AND a.id = $4 AND a.section_subject_id = $3
    JOIN public.section_subjects ss ON ss.school_id = $1 AND ss.id = $3 AND ss.teacher_id = v.actor
    JOIN public.submissions s ON s.school_id = $1 AND s.assessment_id = $4 AND s.student_id = $2 AND s.status = 'GRADED'
    CROSS JOIN LATERAL (
      SELECT count(*) AS n, coalesce(sum(q.points), 0) AS total, coalesce(sum(ans.score), 0) AS got,
        coalesce(bool_and(ans.score IS NOT NULL), false) AS scored
      FROM public.assessment_questions l
      JOIN public.questions q ON q.school_id = $1 AND q.id = l.question_id
      LEFT JOIN public.answers ans ON ans.school_id = $1 AND ans.submission_id = s.id AND ans.question_id = l.question_id
      WHERE l.school_id = $1 AND l.assessment_id = $4
        AND ($5 IS NULL OR EXISTS (SELECT 1 FROM public.question_skills t
          WHERE t.school_id = $1 AND t.question_id = l.question_id AND t.skill_id = $5))) c
    WHERE v.role = 'TEACHER' AND v.purpose = 'assessment:staff-release' AND v.target = $4
      AND a.status = 'RESULTS_RELEASED' AND a.results_released_at IS NOT NULL
      AND ($5 IS NULL OR EXISTS (SELECT 1 FROM public.skills k WHERE k.school_id = $1 AND k.id = $5 AND k.subject_id = ss.subject_id))
      AND c.n > 0 AND c.scored AND c.total > 0
      AND abs(c.total - $7) <= 1e-9 * greatest(1, abs($7))
      AND abs(c.got - $6) <= 1e-9 * greatest(1, abs($6)));
$$;

CREATE FUNCTION wasl_support.rule_write(school uuid, assignment uuid, skill uuid, lesson uuid, assessment uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT wasl_support.class_staff($1, $2, true)
    AND EXISTS (SELECT 1 FROM public.section_subjects a JOIN public.skills k ON k.school_id = $1 AND k.id = $3 AND k.subject_id = a.subject_id
      WHERE a.school_id = $1 AND a.id = $2)
    AND ($4 IS NULL OR wasl_support.lesson_assignment($1, $4) = $2)
    AND ($5 IS NULL OR EXISTS (SELECT 1 FROM public.assessments x WHERE x.school_id = $1 AND x.id = $5 AND x.section_subject_id = $2));
$$;

CREATE FUNCTION wasl_support.plan_item_access(school uuid, plan uuid, mode text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.catch_up_plans p WHERE p.school_id = $1 AND p.id = $2 AND CASE $3
    WHEN 'read' THEN wasl_support.learner_row($1, p.section_subject_id, p.student_id)
    WHEN 'staff' THEN wasl_support.class_staff($1, p.section_subject_id, true)
    WHEN 'tick' THEN p.status = 'ACTIVE' AND (wasl_support.class_staff($1, p.section_subject_id, true)
      OR EXISTS (SELECT 1 FROM wasl_assessment.verified_actor($1) v
        WHERE v.role = 'STUDENT' AND v.actor = p.student_id AND v.purpose = 'assessment:metadata'))
    ELSE false END);
$$;

CREATE FUNCTION wasl_support.plan_item_content(school uuid, plan uuid, lesson uuid, assessment uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.catch_up_plans p WHERE p.school_id = $1 AND p.id = $2
    AND ($3 IS NULL OR wasl_support.lesson_assignment($1, $3) = p.section_subject_id)
    AND ($4 IS NULL OR EXISTS (SELECT 1 FROM public.assessments x WHERE x.school_id = $1 AND x.id = $4 AND x.section_subject_id = p.section_subject_id)));
$$;

CREATE FUNCTION wasl_support.intervention_write(school uuid, assignment uuid, student uuid, teacher uuid, alert uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT wasl_support.class_staff($1, $2, true) AND wasl_support.is_actor($1, $4)
    AND ($5 IS NULL OR EXISTS (SELECT 1 FROM public.support_alerts al
      WHERE al.school_id = $1 AND al.id = $5 AND al.section_subject_id = $2 AND al.student_id = $3));
$$;

-- Scheduling load for a class's whole section. It returns counts only, so a
-- teacher learns about other subjects' deadlines without seeing them.
GRANT SELECT (due_at) ON public.assessments TO wasl_subject_verifier;
CREATE FUNCTION wasl_support.section_load(school uuid, assignment uuid, day date)
RETURNS TABLE(same_day integer, same_week integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT (count(*) FILTER (WHERE local_due = $3))::integer,
    (count(*) FILTER (WHERE local_due BETWEEN $3 - 3 AND $3 + 3))::integer
  FROM public.section_subjects a
  JOIN public.section_subjects peer ON peer.school_id = $1 AND peer.section_id = a.section_id
  JOIN public.assessments x ON x.school_id = $1 AND x.section_subject_id = peer.id
    AND x.status NOT IN ('DRAFT','ARCHIVED') AND x.due_at IS NOT NULL
  CROSS JOIN LATERAL (SELECT (x.due_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Hebron')::date AS local_due) d
  WHERE a.school_id = $1 AND a.id = $2 AND wasl_support.class_staff($1, $2, false);
$$;

-- Hand every helper to the verifier, then close the schema again.
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'wasl_support'
  LOOP
    EXECUTE pg_catalog.format('ALTER FUNCTION %s OWNER TO wasl_subject_verifier', f);
  END LOOP;
END;
$$;
GRANT SELECT (id, school_id, section_subject_id, student_id) ON public.support_alerts TO wasl_subject_verifier;
CREATE POLICY support_alert_verifier ON public.support_alerts FOR SELECT TO wasl_subject_verifier USING (true);
REVOKE CREATE ON SCHEMA wasl_support FROM wasl_subject_verifier;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA wasl_support FROM PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA wasl_support TO wasl_tenant, wasl_assessment_staff, wasl_academic_admin;

-- Table privileges. Updates are limited to the columns a workflow may change.
GRANT SELECT ON public.timetable_slots TO wasl_tenant, wasl_academic_admin;
GRANT INSERT, DELETE, UPDATE (weekday, starts_at, ends_at, room) ON public.timetable_slots TO wasl_academic_admin;
GRANT SELECT, INSERT, UPDATE (locked) ON public.discussions TO wasl_tenant;
GRANT SELECT, INSERT ON public.discussion_posts TO wasl_tenant;
GRANT SELECT, INSERT, DELETE, UPDATE (platform, last_seen_at) ON public.devices TO wasl_tenant;
GRANT SELECT, INSERT, UPDATE (status, note, recorded_by, recorded_at) ON public.attendance_records TO wasl_tenant;
GRANT SELECT, INSERT, UPDATE (progress, completed_at, last_viewed_at) ON public.lesson_view_progress TO wasl_tenant;
GRANT SELECT, INSERT, UPDATE (code, name_ar, name_en, description) ON public.skills TO wasl_tenant;
GRANT SELECT ON public.skills TO wasl_assessment_staff;
GRANT SELECT, INSERT, DELETE ON public.skill_prerequisites TO wasl_tenant;
GRANT SELECT, INSERT, DELETE ON public.question_skills TO wasl_assessment_staff;
GRANT SELECT ON public.question_skills TO wasl_tenant;
GRANT SELECT ON public.skill_evidence TO wasl_tenant;
GRANT INSERT ON public.skill_evidence TO wasl_assessment_staff;
GRANT SELECT, INSERT, UPDATE (threshold, lesson_id, assessment_id, note, active) ON public.path_rules TO wasl_tenant;
GRANT SELECT, INSERT, UPDATE (status, note) ON public.catch_up_plans TO wasl_tenant;
GRANT SELECT, INSERT, UPDATE (done_at) ON public.catch_up_items TO wasl_tenant;
GRANT SELECT, INSERT, UPDATE (status, metric, resolved_at) ON public.support_alerts TO wasl_tenant;
GRANT SELECT, INSERT, UPDATE (goal, actions, follow_up_on, status, updated_at) ON public.intervention_plans TO wasl_tenant;

ALTER TABLE public.timetable_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timetable_slots FORCE ROW LEVEL SECURITY;
CREATE POLICY timetable_read ON public.timetable_slots FOR SELECT TO wasl_tenant, wasl_academic_admin
  USING (wasl_support.class_visible(school_id, section_subject_id));
CREATE POLICY timetable_insert ON public.timetable_slots FOR INSERT TO wasl_academic_admin
  WITH CHECK (wasl_support.timetable_write(school_id, section_subject_id));
CREATE POLICY timetable_update ON public.timetable_slots FOR UPDATE TO wasl_academic_admin
  USING (wasl_support.timetable_write(school_id, section_subject_id))
  WITH CHECK (wasl_support.timetable_write(school_id, section_subject_id));
CREATE POLICY timetable_delete ON public.timetable_slots FOR DELETE TO wasl_academic_admin
  USING (wasl_support.timetable_write(school_id, section_subject_id));

ALTER TABLE public.discussions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discussions FORCE ROW LEVEL SECURITY;
CREATE POLICY discussion_verifier ON public.discussions FOR SELECT TO wasl_subject_verifier USING (true);
CREATE POLICY discussion_read ON public.discussions FOR SELECT TO wasl_tenant
  USING (wasl_support.discussion_reader(school_id, section_subject_id));
CREATE POLICY discussion_insert ON public.discussions FOR INSERT TO wasl_tenant
  WITH CHECK (NOT locked AND wasl_support.discussion_writer(school_id, section_subject_id, author_id));
CREATE POLICY discussion_lock ON public.discussions FOR UPDATE TO wasl_tenant
  USING (wasl_support.class_staff(school_id, section_subject_id, true))
  WITH CHECK (wasl_support.class_staff(school_id, section_subject_id, true));

ALTER TABLE public.discussion_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discussion_posts FORCE ROW LEVEL SECURITY;
CREATE POLICY post_read ON public.discussion_posts FOR SELECT TO wasl_tenant
  USING (wasl_support.post_access(school_id, discussion_id, author_id, false));
CREATE POLICY post_insert ON public.discussion_posts FOR INSERT TO wasl_tenant
  WITH CHECK (wasl_support.post_access(school_id, discussion_id, author_id, true));

ALTER TABLE public.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.devices FORCE ROW LEVEL SECURITY;
CREATE POLICY device_verifier ON public.devices FOR SELECT TO wasl_subject_verifier USING (true);
CREATE POLICY device_own ON public.devices TO wasl_tenant
  USING (wasl_support.own_device(school_id, user_id)) WITH CHECK (wasl_support.own_device(school_id, user_id));

ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records FORCE ROW LEVEL SECURITY;
CREATE POLICY attendance_read ON public.attendance_records FOR SELECT TO wasl_tenant
  USING (wasl_support.learner_row(school_id, section_subject_id, student_id));
CREATE POLICY attendance_insert ON public.attendance_records FOR INSERT TO wasl_tenant
  WITH CHECK (wasl_support.attendance_write(school_id, section_subject_id, student_id, recorded_by));
CREATE POLICY attendance_update ON public.attendance_records FOR UPDATE TO wasl_tenant
  USING (wasl_support.class_staff(school_id, section_subject_id, true))
  WITH CHECK (wasl_support.attendance_write(school_id, section_subject_id, student_id, recorded_by));

ALTER TABLE public.lesson_view_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_view_progress FORCE ROW LEVEL SECURITY;
CREATE POLICY progress_read ON public.lesson_view_progress FOR SELECT TO wasl_tenant
  USING (wasl_support.progress_visible(school_id, lesson_id, student_id));
CREATE POLICY progress_insert ON public.lesson_view_progress FOR INSERT TO wasl_tenant
  WITH CHECK (wasl_support.progress_write(school_id, lesson_id, student_id));
CREATE POLICY progress_update ON public.lesson_view_progress FOR UPDATE TO wasl_tenant
  USING (wasl_support.progress_write(school_id, lesson_id, student_id))
  WITH CHECK (wasl_support.progress_write(school_id, lesson_id, student_id));

ALTER TABLE public.skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.skills FORCE ROW LEVEL SECURITY;
CREATE POLICY skill_verifier ON public.skills FOR SELECT TO wasl_subject_verifier USING (true);
CREATE POLICY skill_read ON public.skills FOR SELECT TO wasl_tenant, wasl_assessment_staff
  USING (wasl_support.subject_visible(school_id, subject_id));
CREATE POLICY skill_insert ON public.skills FOR INSERT TO wasl_tenant
  WITH CHECK (wasl_support.subject_staff(school_id, subject_id, true) AND wasl_support.is_actor(school_id, created_by));
CREATE POLICY skill_update ON public.skills FOR UPDATE TO wasl_tenant
  USING (wasl_support.subject_staff(school_id, subject_id, true))
  WITH CHECK (wasl_support.subject_staff(school_id, subject_id, true));

ALTER TABLE public.skill_prerequisites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.skill_prerequisites FORCE ROW LEVEL SECURITY;
CREATE POLICY prerequisite_read ON public.skill_prerequisites FOR SELECT TO wasl_tenant
  USING (wasl_support.subject_visible(school_id, wasl_support.skill_subject(school_id, skill_id)));
CREATE POLICY prerequisite_insert ON public.skill_prerequisites FOR INSERT TO wasl_tenant
  WITH CHECK (wasl_support.prerequisite_write(school_id, skill_id, prerequisite_id));
CREATE POLICY prerequisite_delete ON public.skill_prerequisites FOR DELETE TO wasl_tenant
  USING (wasl_support.prerequisite_write(school_id, skill_id, prerequisite_id));

ALTER TABLE public.question_skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_skills FORCE ROW LEVEL SECURITY;
CREATE POLICY question_skill_verifier ON public.question_skills FOR SELECT TO wasl_subject_verifier USING (true);
CREATE POLICY question_skill_read ON public.question_skills FOR SELECT TO wasl_tenant, wasl_assessment_staff
  USING (wasl_support.subject_staff(school_id, wasl_support.skill_subject(school_id, skill_id), false));
CREATE POLICY question_skill_insert ON public.question_skills FOR INSERT TO wasl_assessment_staff
  WITH CHECK (wasl_support.question_tag_write(school_id, question_id, skill_id));
CREATE POLICY question_skill_delete ON public.question_skills FOR DELETE TO wasl_assessment_staff
  USING (wasl_support.question_tag_write(school_id, question_id, skill_id));

ALTER TABLE public.skill_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.skill_evidence FORCE ROW LEVEL SECURITY;
CREATE POLICY evidence_read ON public.skill_evidence FOR SELECT TO wasl_tenant
  USING (wasl_support.learner_row(school_id, section_subject_id, student_id));
CREATE POLICY evidence_release ON public.skill_evidence FOR INSERT TO wasl_assessment_staff
  WITH CHECK (wasl_support.evidence_valid(school_id, student_id, section_subject_id, assessment_id, skill_id, earned, possible));

ALTER TABLE public.path_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.path_rules FORCE ROW LEVEL SECURITY;
CREATE POLICY rule_read ON public.path_rules FOR SELECT TO wasl_tenant
  USING (wasl_support.class_visible(school_id, section_subject_id));
CREATE POLICY rule_insert ON public.path_rules FOR INSERT TO wasl_tenant
  WITH CHECK (wasl_support.rule_write(school_id, section_subject_id, skill_id, lesson_id, assessment_id) AND wasl_support.is_actor(school_id, created_by));
CREATE POLICY rule_update ON public.path_rules FOR UPDATE TO wasl_tenant
  USING (wasl_support.class_staff(school_id, section_subject_id, true))
  WITH CHECK (wasl_support.rule_write(school_id, section_subject_id, skill_id, lesson_id, assessment_id));

ALTER TABLE public.catch_up_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catch_up_plans FORCE ROW LEVEL SECURITY;
CREATE POLICY plan_verifier ON public.catch_up_plans FOR SELECT TO wasl_subject_verifier USING (true);
CREATE POLICY plan_read ON public.catch_up_plans FOR SELECT TO wasl_tenant
  USING (wasl_support.learner_row(school_id, section_subject_id, student_id));
CREATE POLICY plan_insert ON public.catch_up_plans FOR INSERT TO wasl_tenant
  WITH CHECK (status = 'ACTIVE' AND wasl_support.class_staff(school_id, section_subject_id, true)
    AND wasl_support.enrolled(school_id, section_subject_id, student_id) AND wasl_support.is_actor(school_id, created_by));
CREATE POLICY plan_update ON public.catch_up_plans FOR UPDATE TO wasl_tenant
  USING (wasl_support.class_staff(school_id, section_subject_id, true))
  WITH CHECK (wasl_support.class_staff(school_id, section_subject_id, true));

ALTER TABLE public.catch_up_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catch_up_items FORCE ROW LEVEL SECURITY;
CREATE POLICY item_read ON public.catch_up_items FOR SELECT TO wasl_tenant
  USING (wasl_support.plan_item_access(school_id, plan_id, 'read'));
CREATE POLICY item_insert ON public.catch_up_items FOR INSERT TO wasl_tenant
  WITH CHECK (done_at IS NULL AND wasl_support.plan_item_access(school_id, plan_id, 'staff')
    AND wasl_support.plan_item_content(school_id, plan_id, lesson_id, assessment_id));
CREATE POLICY item_tick ON public.catch_up_items FOR UPDATE TO wasl_tenant
  USING (wasl_support.plan_item_access(school_id, plan_id, 'tick'))
  WITH CHECK (wasl_support.plan_item_access(school_id, plan_id, 'tick'));

ALTER TABLE public.support_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_alerts FORCE ROW LEVEL SECURITY;
CREATE POLICY alert_read ON public.support_alerts FOR SELECT TO wasl_tenant
  USING (wasl_support.class_staff(school_id, section_subject_id, false));
CREATE POLICY alert_insert ON public.support_alerts FOR INSERT TO wasl_tenant
  WITH CHECK (status = 'OPEN' AND wasl_support.class_staff(school_id, section_subject_id, true)
    AND wasl_support.enrolled(school_id, section_subject_id, student_id));
CREATE POLICY alert_update ON public.support_alerts FOR UPDATE TO wasl_tenant
  USING (wasl_support.class_staff(school_id, section_subject_id, true))
  WITH CHECK (wasl_support.class_staff(school_id, section_subject_id, true));

ALTER TABLE public.intervention_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.intervention_plans FORCE ROW LEVEL SECURITY;
CREATE POLICY intervention_read ON public.intervention_plans FOR SELECT TO wasl_tenant
  USING (wasl_support.class_staff(school_id, section_subject_id, false));
CREATE POLICY intervention_insert ON public.intervention_plans FOR INSERT TO wasl_tenant
  WITH CHECK (wasl_support.intervention_write(school_id, section_subject_id, student_id, teacher_id, alert_id)
    AND wasl_support.enrolled(school_id, section_subject_id, student_id));
-- Only plan text, follow-up and status are updatable (column grants), so an
-- administrator may update a teacher's plan in an open class.
CREATE POLICY intervention_update ON public.intervention_plans FOR UPDATE TO wasl_tenant
  USING (wasl_support.class_staff(school_id, section_subject_id, true))
  WITH CHECK (wasl_support.class_staff(school_id, section_subject_id, true));

COMMIT;
