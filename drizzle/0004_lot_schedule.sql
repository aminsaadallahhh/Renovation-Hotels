CREATE TABLE "lot_schedule" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"phase" integer NOT NULL,
	"category_code" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lot_schedule_project_phase_lot" UNIQUE("project_id","phase","category_code")
);
--> statement-breakpoint
ALTER TABLE "lot_schedule" ADD CONSTRAINT "lot_schedule_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lot_schedule" ADD CONSTRAINT "lot_schedule_category_code_defect_categories_code_fk" FOREIGN KEY ("category_code") REFERENCES "public"."defect_categories"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lot_schedule" ADD CONSTRAINT "lot_schedule_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;