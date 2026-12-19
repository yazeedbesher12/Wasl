BEGIN;

-- Platform activity log. Only platform administrators act through the
-- wasl_platform pool, and the API records each school-management action in
-- the same transaction as the change itself. Tenant pools get no privilege,
-- and the table is append-only: there is no UPDATE or DELETE grant.

CREATE TYPE "ActivityAction" AS ENUM ('SCHOOL_CREATED', 'SCHOOL_UPDATED', 'SCHOOL_SUSPENDED', 'SCHOOL_REACTIVATED', 'ADMIN_ASSIGNED');

CREATE TABLE "activity_events" (
    "id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "action" "ActivityAction" NOT NULL,
    "school_id" UUID,
    "target_user_id" UUID,
    "fields" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "activity_events_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "activity_events_fields_check" CHECK (cardinality("fields") <= 10)
);

CREATE INDEX "activity_events_created_at_idx" ON "activity_events"("created_at");
CREATE INDEX "activity_events_school_id_created_at_idx" ON "activity_events"("school_id", "created_at");

ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_target_user_id_fkey" FOREIGN KEY ("target_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE SET NULL ON UPDATE CASCADE;

REVOKE ALL ON public.activity_events FROM PUBLIC;
GRANT SELECT, INSERT ON public.activity_events TO wasl_platform;

ALTER TABLE public.activity_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_events FORCE ROW LEVEL SECURITY;
CREATE POLICY activity_platform_read ON public.activity_events FOR SELECT TO wasl_platform USING (true);
-- The actor must be the user bound to this transaction.
CREATE POLICY activity_platform_record ON public.activity_events FOR INSERT TO wasl_platform
  WITH CHECK (actor_id::text = current_setting('app.user_id', true));

COMMIT;
