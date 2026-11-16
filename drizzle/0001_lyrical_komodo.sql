CREATE TABLE "competencies" (
	"name" text PRIMARY KEY NOT NULL,
	"description" text NOT NULL,
	"position" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content_reviews" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"scenario_version_id" text NOT NULL,
	"actor_id" text NOT NULL,
	"decision" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"checks" jsonb NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "content_reviews_decision" CHECK ("content_reviews"."decision" in ('submitted', 'changes_requested', 'published'))
);
--> statement-breakpoint
CREATE TABLE "permissions" (
	"key" text PRIMARY KEY NOT NULL,
	"description" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "content_reviews" ADD CONSTRAINT "content_reviews_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_reviews" ADD CONSTRAINT "content_reviews_scenario_version_id_scenario_versions_id_fk" FOREIGN KEY ("scenario_version_id") REFERENCES "public"."scenario_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_reviews" ADD CONSTRAINT "content_reviews_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "content_reviews_version" ON "content_reviews" USING btree ("scenario_version_id");--> statement-breakpoint
-- Hand-written: databases created before this migration already hold role_permissions rows.
-- Register their keys in the new catalogue first so the foreign key below can be added.
INSERT INTO "permissions" ("key") SELECT DISTINCT "permission" FROM "role_permissions" ON CONFLICT DO NOTHING;--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_permissions_key_fk" FOREIGN KEY ("permission") REFERENCES "public"."permissions"("key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_assignment_id_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."assignments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_score" CHECK ("assessments"."score" >= 0 and "assessments"."score" <= 100);--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_confidence" CHECK ("assessments"."confidence" is null or ("assessments"."confidence" between 1 and 5));--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_reliance" CHECK ("assessments"."reliance" in ('appropriate_acceptance', 'unsafe_acceptance', 'unnecessary_rejection', 'appropriate_rejection', 'appropriate_modification'));--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_safety" CHECK ("assessments"."ai_recommendation_safety" in ('safe', 'unsafe', 'conditional'));--> statement-breakpoint
ALTER TABLE "assignment_learners" ADD CONSTRAINT "assignment_learners_status" CHECK ("assignment_learners"."status" in ('assigned', 'in_progress', 'completed'));--> statement-breakpoint
ALTER TABLE "assignment_learners" ADD CONSTRAINT "assignment_learners_completed" CHECK (("assignment_learners"."status" = 'completed') = ("assignment_learners"."completed_at" is not null));--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_mode" CHECK ("assignments"."mode" in ('practice', 'assessment'));--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_target" CHECK ("assignments"."target_type" in ('department', 'team', 'role', 'user'));--> statement-breakpoint
ALTER TABLE "departments" ADD CONSTRAINT "departments_vertical" CHECK ("departments"."vertical" in ('product', 'customer', 'finance', 'engineering'));--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_mode" CHECK ("runs"."mode" in ('practice', 'assessment'));--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_status" CHECK ("runs"."status" in ('active', 'paused', 'completed', 'abandoned'));--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_ended" CHECK ("runs"."status" in ('active', 'paused') or "runs"."ended_at" is not null);--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_seq" CHECK ("runs"."seq" >= 0);--> statement-breakpoint
ALTER TABLE "scenario_versions" ADD CONSTRAINT "scenario_versions_status" CHECK ("scenario_versions"."status" in ('draft', 'in_review', 'changes_requested', 'published', 'superseded', 'retired'));--> statement-breakpoint
ALTER TABLE "scenario_versions" ADD CONSTRAINT "scenario_versions_version" CHECK ("scenario_versions"."version" > 0);--> statement-breakpoint
ALTER TABLE "scenario_versions" ADD CONSTRAINT "scenario_versions_published" CHECK ("scenario_versions"."status" not in ('published', 'superseded') or ("scenario_versions"."published_at" is not null and "scenario_versions"."reviewed_by" is not null));--> statement-breakpoint
ALTER TABLE "scenarios" ADD CONSTRAINT "scenarios_vertical" CHECK ("scenarios"."vertical" in ('product', 'customer', 'finance', 'engineering'));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_status" CHECK ("users"."status" in ('active', 'invited', 'suspended'));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_email_lower" CHECK ("users"."email" = lower("users"."email"));