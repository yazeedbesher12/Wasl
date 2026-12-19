BEGIN;

-- Release 3: AI request log. One row per AI call with token counts only (no
-- question or answer text). It enforces the per-person daily limit and lets a
-- school see its cost. A member reads and writes only their own rows, proved by
-- the signed per-transaction actor (wasl_support.is_actor). Append-only.

CREATE TYPE "AiRequestKind" AS ENUM ('TUTOR', 'QUESTIONS', 'SUMMARY', 'RUBRIC');

CREATE TABLE "ai_requests" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "AiRequestKind" NOT NULL,
    "input_tokens" INTEGER NOT NULL,
    "output_tokens" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ai_requests_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ai_requests_tokens_check" CHECK ("input_tokens" >= 0 AND "output_tokens" >= 0)
);

CREATE INDEX "ai_requests_school_id_created_at_idx" ON "ai_requests"("school_id", "created_at");
CREATE INDEX "ai_requests_user_id_created_at_idx" ON "ai_requests"("user_id", "created_at");

ALTER TABLE public.ai_requests ADD CONSTRAINT ai_requests_school_fk FOREIGN KEY (school_id) REFERENCES public.schools (id),
  ADD CONSTRAINT ai_requests_user_fk FOREIGN KEY (user_id) REFERENCES public.users (id);

REVOKE ALL ON public.ai_requests FROM PUBLIC;
GRANT SELECT, INSERT ON public.ai_requests TO wasl_tenant;

ALTER TABLE public.ai_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY ai_request_own_read ON public.ai_requests FOR SELECT TO wasl_tenant
  USING (wasl_support.is_actor(school_id, user_id));
CREATE POLICY ai_request_own_insert ON public.ai_requests FOR INSERT TO wasl_tenant
  WITH CHECK (wasl_support.is_actor(school_id, user_id));

COMMIT;
