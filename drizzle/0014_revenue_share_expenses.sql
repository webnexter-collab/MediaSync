CREATE TABLE "employees" (
	"id" serial PRIMARY KEY NOT NULL,
	"company_id" integer NOT NULL,
	"name" varchar(160) NOT NULL,
	"designation" varchar(120),
	"joining_date" date,
	"exit_date" date,
	"basic_fils" bigint DEFAULT 0 NOT NULL,
	"housing_fils" bigint DEFAULT 0 NOT NULL,
	"transport_fils" bigint DEFAULT 0 NOT NULL,
	"other_fils" bigint DEFAULT 0 NOT NULL,
	"visa_expiry" date,
	"insurance_expiry" date,
	"notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expenses" (
	"id" serial PRIMARY KEY NOT NULL,
	"company_id" integer NOT NULL,
	"description" varchar(240) NOT NULL,
	"category" varchar(60) NOT NULL,
	"expense_date" date NOT NULL,
	"amount_fils" bigint NOT NULL,
	"payment_mode" varchar(60),
	"paid_to" varchar(160),
	"employee_id" integer,
	"reference" varchar(120),
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agency_groups" ADD COLUMN "vr_pct" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "revenue_share_pct" numeric(5, 2) DEFAULT '30' NOT NULL;--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "employee_name_uq" ON "employees" USING btree ("company_id","name");--> statement-breakpoint
CREATE INDEX "expense_date_idx" ON "expenses" USING btree ("company_id","expense_date");