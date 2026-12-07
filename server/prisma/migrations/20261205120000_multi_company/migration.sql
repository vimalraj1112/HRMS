-- Multi-company (SaaS) support.
-- Adds companies, attaches all existing data to the first company, makes the
-- per-company columns mandatory and adds a database guard against rows that
-- point at another company's data. Runs in one transaction: all or nothing.
BEGIN;

-- CreateEnum
CREATE TYPE "CompanyStatus" AS ENUM ('PENDING_VERIFICATION', 'PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED', 'REJECTED');

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'COMPANY_REGISTER';
ALTER TYPE "AuditAction" ADD VALUE 'COMPANY_VERIFY';
ALTER TYPE "AuditAction" ADD VALUE 'COMPANY_UPDATE';
ALTER TYPE "AuditAction" ADD VALUE 'COMPANY_STATUS_CHANGE';
ALTER TYPE "AuditAction" ADD VALUE 'INVITATION_CREATE';
ALTER TYPE "AuditAction" ADD VALUE 'INVITATION_ACCEPT';
ALTER TYPE "AuditAction" ADD VALUE 'INVITATION_REVOKE';

-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED');

-- DropIndex
DROP INDEX "assets_asset_tag_key";

-- DropIndex
DROP INDEX "assets_serial_number_key";

-- DropIndex
DROP INDEX "candidates_email_key";

-- DropIndex
DROP INDEX "checklist_templates_kind_key";

-- DropIndex
DROP INDEX "departments_code_key";

-- DropIndex
DROP INDEX "departments_name_key";

-- DropIndex
DROP INDEX "designations_code_key";

-- DropIndex
DROP INDEX "designations_name_key";

-- DropIndex
DROP INDEX "employees_email_key";

-- DropIndex
DROP INDEX "employees_employee_code_key";

-- DropIndex
DROP INDEX "holidays_name_date_key";

-- DropIndex
DROP INDEX "leave_types_code_key";

-- DropIndex
DROP INDEX "leave_types_name_key";

-- DropIndex
DROP INDEX "payroll_runs_month_year_key";

-- DropIndex
DROP INDEX "shifts_code_key";

-- DropIndex
DROP INDEX "shifts_name_key";

-- DropIndex
DROP INDEX "system_settings_key_key";

-- AlterTable
ALTER TABLE "announcement_reads" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "announcements" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "asset_assignments" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "assets" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "attendance" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "attendance_requests" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "audit_logs" ADD COLUMN     "company_id" UUID;

-- AlterTable
ALTER TABLE "candidates" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "checklist_tasks" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "checklist_template_items" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "checklist_templates" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "comp_off_credits" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "departments" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "designations" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "email_config" DROP CONSTRAINT "email_config_pkey",
ADD COLUMN     "company_id" UUID,
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "id" SET DATA TYPE VARCHAR(40),
ADD CONSTRAINT "email_config_pkey" PRIMARY KEY ("id");

-- AlterTable
ALTER TABLE "email_logs" ADD COLUMN     "company_id" UUID;

-- AlterTable
ALTER TABLE "employee_checklists" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "employee_documents" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "employees" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "goals" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "holidays" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "interviews" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "job_openings" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "key_performance_indicators" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "leave_balances" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "leave_encashments" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "leave_requests" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "leave_types" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "offers" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "payroll_runs" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "payslips" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "performance_reviews" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "salary_structures" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "shift_assignments" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "shifts" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "system_settings" ADD COLUMN "company_id" UUID;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "company_id" UUID,
ADD COLUMN     "is_platform_admin" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "companies" (
    "id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "email" VARCHAR(160) NOT NULL,
    "phone" VARCHAR(25),
    "address" VARCHAR(500),
    "logo_key" VARCHAR(512),
    "status" "CompanyStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "email_verified_at" TIMESTAMP(3),
    "approved_at" TIMESTAMP(3),
    "approved_by_id" UUID,
    "status_reason" VARCHAR(500),
    "employee_code_prefix" VARCHAR(6) NOT NULL DEFAULT 'EMP',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "companies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "company_verification_tokens" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "token_hash" VARCHAR(128) NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "company_verification_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "company_invitations" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "email" VARCHAR(160) NOT NULL,
    "first_name" VARCHAR(80) NOT NULL,
    "last_name" VARCHAR(80) NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'EMPLOYEE',
    "token_hash" VARCHAR(128) NOT NULL,
    "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
    "expires_at" TIMESTAMP(3) NOT NULL,
    "invited_by_id" UUID,
    "accepted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "company_invitations_pkey" PRIMARY KEY ("id")
);


-- ── Existing data becomes the first company ─────────────────────────────────
-- If the database already holds data (an existing single-company install), one
-- company is created from the saved company name and every row is attached to
-- it. A fresh database holds only the starter rows earlier migrations inserted
-- (default shift, comp-off leave type, checklist templates); those are removed
-- here because the app now gives every new company its own copy, and no company
-- is created (db:bootstrap or registration creates companies).
DO $$
DECLARE
  has_data boolean := false;
  tbl text;
  found boolean;
  company_name text;
  company_email text;
  company_slug text;
  code_prefix text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['announcement_reads', 'announcements', 'asset_assignments', 'assets', 'attendance', 'attendance_requests', 'candidates', 'checklist_tasks', 'comp_off_credits', 'departments', 'designations', 'employee_checklists', 'employee_documents', 'employees', 'goals', 'holidays', 'interviews', 'job_openings', 'key_performance_indicators', 'leave_balances', 'leave_encashments', 'leave_requests', 'notifications', 'offers', 'payroll_runs', 'payslips', 'performance_reviews', 'salary_structures', 'shift_assignments', 'system_settings', 'users', 'audit_logs', 'email_logs', 'email_config'] LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I)', tbl) INTO found;
    IF found THEN has_data := true; EXIT; END IF;
  END LOOP;

  IF NOT has_data THEN
    DELETE FROM checklist_template_items;
    DELETE FROM checklist_templates;
    DELETE FROM shifts;
    DELETE FROM leave_types;
    RETURN;
  END IF;

  -- Keep numbering new employees the way this company already does (e.g. SL0001).
  SELECT p INTO code_prefix FROM (
    SELECT upper(substring(employee_code FROM '^[A-Za-z]+')) AS p, count(*) AS n
    FROM employees GROUP BY 1 ORDER BY n DESC LIMIT 1
  ) prefixes WHERE p IS NOT NULL;

  SELECT NULLIF(trim(value #>> '{}'), '') INTO company_name FROM system_settings WHERE key = 'companyName';
  SELECT email INTO company_email FROM users WHERE role = 'SUPER_ADMIN' ORDER BY created_at LIMIT 1;
  IF company_email IS NULL THEN SELECT email INTO company_email FROM users ORDER BY created_at LIMIT 1; END IF;
  IF company_email IS NULL THEN SELECT NULLIF(from_email, '') INTO company_email FROM email_config LIMIT 1; END IF;

  company_name := COALESCE(company_name, 'My Company');
  company_slug := trim(both '-' from regexp_replace(lower(company_name), '[^a-z0-9]+', '-', 'g'));
  IF company_slug = '' THEN company_slug := 'company'; END IF;

  INSERT INTO companies (id, name, slug, email, logo_key, employee_code_prefix, status, email_verified_at, approved_at, updated_at)
  VALUES (gen_random_uuid(), company_name, left(company_slug, 80), COALESCE(company_email, 'admin@localhost'),
          'company_logo.png', left(COALESCE(code_prefix, 'EMP'), 6), 'ACTIVE', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

  FOREACH tbl IN ARRAY ARRAY['announcement_reads', 'announcements', 'asset_assignments', 'assets', 'attendance', 'attendance_requests', 'candidates', 'checklist_tasks', 'checklist_template_items', 'checklist_templates', 'comp_off_credits', 'departments', 'designations', 'employee_checklists', 'employee_documents', 'employees', 'goals', 'holidays', 'interviews', 'job_openings', 'key_performance_indicators', 'leave_balances', 'leave_encashments', 'leave_requests', 'leave_types', 'notifications', 'offers', 'payroll_runs', 'payslips', 'performance_reviews', 'salary_structures', 'shift_assignments', 'shifts', 'system_settings', 'users', 'audit_logs', 'email_logs', 'email_config'] LOOP
    EXECUTE format('UPDATE %I SET company_id = (SELECT id FROM companies LIMIT 1)', tbl);
  END LOOP;
END $$;

-- Every company-owned row must have a company. The default reads a per-session
-- setting that the application never sets, so a write that forgets the company
-- fails instead of landing in the wrong place.
ALTER TABLE "announcement_reads" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "announcements" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "asset_assignments" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "assets" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "attendance" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "attendance_requests" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "candidates" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "checklist_tasks" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "checklist_template_items" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "checklist_templates" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "comp_off_credits" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "departments" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "designations" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "employee_checklists" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "employee_documents" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "employees" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "goals" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "holidays" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "interviews" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "job_openings" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "key_performance_indicators" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "leave_balances" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "leave_encashments" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "leave_requests" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "leave_types" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "notifications" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "offers" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "payroll_runs" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "payslips" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "performance_reviews" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "salary_structures" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "shift_assignments" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "shifts" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;
ALTER TABLE "system_settings" ALTER COLUMN "company_id" SET NOT NULL, ALTER COLUMN "company_id" SET DEFAULT (current_setting('app.company_id'::text))::uuid;

-- CreateIndex
CREATE UNIQUE INDEX "companies_slug_key" ON "companies"("slug");

-- CreateIndex
CREATE INDEX "companies_status_idx" ON "companies"("status");

-- CreateIndex
CREATE UNIQUE INDEX "company_verification_tokens_token_hash_key" ON "company_verification_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "company_verification_tokens_company_id_idx" ON "company_verification_tokens"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "company_invitations_token_hash_key" ON "company_invitations"("token_hash");

-- CreateIndex
CREATE INDEX "company_invitations_company_id_status_idx" ON "company_invitations"("company_id", "status");

-- CreateIndex
CREATE INDEX "company_invitations_email_idx" ON "company_invitations"("email");

-- CreateIndex
CREATE INDEX "announcement_reads_company_id_idx" ON "announcement_reads"("company_id");

-- CreateIndex
CREATE INDEX "announcements_company_id_idx" ON "announcements"("company_id");

-- CreateIndex
CREATE INDEX "asset_assignments_company_id_idx" ON "asset_assignments"("company_id");

-- CreateIndex
CREATE INDEX "assets_company_id_idx" ON "assets"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "assets_company_id_asset_tag_key" ON "assets"("company_id", "asset_tag");

-- CreateIndex
CREATE UNIQUE INDEX "assets_company_id_serial_number_key" ON "assets"("company_id", "serial_number");

-- CreateIndex
CREATE INDEX "attendance_company_id_idx" ON "attendance"("company_id");

-- CreateIndex
CREATE INDEX "attendance_requests_company_id_idx" ON "attendance_requests"("company_id");

-- CreateIndex
CREATE INDEX "audit_logs_company_id_idx" ON "audit_logs"("company_id");

-- CreateIndex
CREATE INDEX "candidates_company_id_idx" ON "candidates"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "candidates_company_id_email_key" ON "candidates"("company_id", "email");

-- CreateIndex
CREATE INDEX "checklist_tasks_company_id_idx" ON "checklist_tasks"("company_id");

-- CreateIndex
CREATE INDEX "checklist_template_items_company_id_idx" ON "checklist_template_items"("company_id");

-- CreateIndex
CREATE INDEX "checklist_templates_company_id_idx" ON "checklist_templates"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "checklist_templates_company_id_kind_key" ON "checklist_templates"("company_id", "kind");

-- CreateIndex
CREATE INDEX "comp_off_credits_company_id_idx" ON "comp_off_credits"("company_id");

-- CreateIndex
CREATE INDEX "departments_company_id_idx" ON "departments"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "departments_company_id_name_key" ON "departments"("company_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "departments_company_id_code_key" ON "departments"("company_id", "code");

-- CreateIndex
CREATE INDEX "designations_company_id_idx" ON "designations"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "designations_company_id_name_key" ON "designations"("company_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "designations_company_id_code_key" ON "designations"("company_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "email_config_company_id_key" ON "email_config"("company_id");

-- CreateIndex
CREATE INDEX "email_logs_company_id_idx" ON "email_logs"("company_id");

-- CreateIndex
CREATE INDEX "employee_checklists_company_id_idx" ON "employee_checklists"("company_id");

-- CreateIndex
CREATE INDEX "employee_documents_company_id_idx" ON "employee_documents"("company_id");

-- CreateIndex
CREATE INDEX "employees_company_id_idx" ON "employees"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "employees_company_id_employee_code_key" ON "employees"("company_id", "employee_code");

-- CreateIndex
CREATE UNIQUE INDEX "employees_company_id_email_key" ON "employees"("company_id", "email");

-- CreateIndex
CREATE INDEX "goals_company_id_idx" ON "goals"("company_id");

-- CreateIndex
CREATE INDEX "holidays_company_id_idx" ON "holidays"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "holidays_company_id_name_date_key" ON "holidays"("company_id", "name", "date");

-- CreateIndex
CREATE INDEX "interviews_company_id_idx" ON "interviews"("company_id");

-- CreateIndex
CREATE INDEX "job_openings_company_id_idx" ON "job_openings"("company_id");

-- CreateIndex
CREATE INDEX "key_performance_indicators_company_id_idx" ON "key_performance_indicators"("company_id");

-- CreateIndex
CREATE INDEX "leave_balances_company_id_idx" ON "leave_balances"("company_id");

-- CreateIndex
CREATE INDEX "leave_encashments_company_id_idx" ON "leave_encashments"("company_id");

-- CreateIndex
CREATE INDEX "leave_requests_company_id_idx" ON "leave_requests"("company_id");

-- CreateIndex
CREATE INDEX "leave_types_company_id_idx" ON "leave_types"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "leave_types_company_id_name_key" ON "leave_types"("company_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "leave_types_company_id_code_key" ON "leave_types"("company_id", "code");

-- CreateIndex
CREATE INDEX "notifications_company_id_idx" ON "notifications"("company_id");

-- CreateIndex
CREATE INDEX "offers_company_id_idx" ON "offers"("company_id");

-- CreateIndex
CREATE INDEX "payroll_runs_company_id_idx" ON "payroll_runs"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_runs_company_id_month_year_key" ON "payroll_runs"("company_id", "month", "year");

-- CreateIndex
CREATE INDEX "payslips_company_id_idx" ON "payslips"("company_id");

-- CreateIndex
CREATE INDEX "performance_reviews_company_id_idx" ON "performance_reviews"("company_id");

-- CreateIndex
CREATE INDEX "salary_structures_company_id_idx" ON "salary_structures"("company_id");

-- CreateIndex
CREATE INDEX "shift_assignments_company_id_idx" ON "shift_assignments"("company_id");

-- CreateIndex
CREATE INDEX "shifts_company_id_idx" ON "shifts"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "shifts_company_id_name_key" ON "shifts"("company_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "shifts_company_id_code_key" ON "shifts"("company_id", "code");

-- CreateIndex
CREATE INDEX "system_settings_company_id_idx" ON "system_settings"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "system_settings_company_id_key_key" ON "system_settings"("company_id", "key");

-- CreateIndex
CREATE INDEX "users_company_id_idx" ON "users"("company_id");

-- AddForeignKey
ALTER TABLE "company_verification_tokens" ADD CONSTRAINT "company_verification_tokens_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_invitations" ADD CONSTRAINT "company_invitations_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "departments" ADD CONSTRAINT "departments_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "designations" ADD CONSTRAINT "designations_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_types" ADD CONSTRAINT "leave_types_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_balances" ADD CONSTRAINT "leave_balances_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_documents" ADD CONSTRAINT "employee_documents_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_assignments" ADD CONSTRAINT "asset_assignments_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_structures" ADD CONSTRAINT "salary_structures_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payslips" ADD CONSTRAINT "payslips_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_openings" ADD CONSTRAINT "job_openings_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidates" ADD CONSTRAINT "candidates_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interviews" ADD CONSTRAINT "interviews_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offers" ADD CONSTRAINT "offers_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goals" ADD CONSTRAINT "goals_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "key_performance_indicators" ADD CONSTRAINT "key_performance_indicators_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "performance_reviews" ADD CONSTRAINT "performance_reviews_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcement_reads" ADD CONSTRAINT "announcement_reads_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_settings" ADD CONSTRAINT "system_settings_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_config" ADD CONSTRAINT "email_config_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_logs" ADD CONSTRAINT "email_logs_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_assignments" ADD CONSTRAINT "shift_assignments_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comp_off_credits" ADD CONSTRAINT "comp_off_credits_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_encashments" ADD CONSTRAINT "leave_encashments_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_requests" ADD CONSTRAINT "attendance_requests_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklist_templates" ADD CONSTRAINT "checklist_templates_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklist_template_items" ADD CONSTRAINT "checklist_template_items_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_checklists" ADD CONSTRAINT "employee_checklists_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklist_tasks" ADD CONSTRAINT "checklist_tasks_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ── Same-company guard ──────────────────────────────────────────────────────
-- A row may only point at rows of its own company. Arguments are pairs of
-- (foreign key column, referenced table). Rows without a company on either side
-- (platform accounts, platform audit entries) are allowed.
CREATE OR REPLACE FUNCTION enforce_same_company() RETURNS trigger
LANGUAGE plpgsql AS $fn$
DECLARE
  i int := 0;
  fk_column text;
  ref_table text;
  ref_id uuid;
  ref_company uuid;
  new_row jsonb := to_jsonb(NEW);
  old_row jsonb;
  row_company uuid;
BEGIN
  row_company := (new_row ->> 'company_id')::uuid;
  IF row_company IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN old_row := to_jsonb(OLD); END IF;

  WHILE i < TG_NARGS LOOP
    fk_column := TG_ARGV[i];
    ref_table := TG_ARGV[i + 1];
    i := i + 2;
    ref_id := (new_row ->> fk_column)::uuid;
    CONTINUE WHEN ref_id IS NULL;
    IF TG_OP = 'UPDATE'
       AND (old_row ->> fk_column) IS NOT DISTINCT FROM (new_row ->> fk_column)
       AND (old_row ->> 'company_id') IS NOT DISTINCT FROM (new_row ->> 'company_id') THEN
      CONTINUE;
    END IF;
    EXECUTE format('SELECT company_id FROM %I WHERE id = $1', ref_table) INTO ref_company USING ref_id;
    IF ref_company IS NOT NULL AND ref_company <> row_company THEN
      RAISE EXCEPTION 'cross_company_reference: %.% points at another company''s %', TG_TABLE_NAME, fk_column, ref_table
        USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;
  RETURN NEW;
END
$fn$;

CREATE TRIGGER "users_same_company" BEFORE INSERT OR UPDATE ON "users"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('employee_id', 'employees');

CREATE TRIGGER "departments_same_company" BEFORE INSERT OR UPDATE ON "departments"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('head_id', 'employees');

CREATE TRIGGER "employees_same_company" BEFORE INSERT OR UPDATE ON "employees"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('department_id', 'departments', 'designation_id', 'designations', 'manager_id', 'employees');

CREATE TRIGGER "attendance_same_company" BEFORE INSERT OR UPDATE ON "attendance"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('employee_id', 'employees', 'shift_id', 'shifts', 'corrected_by_id', 'employees');

CREATE TRIGGER "leave_balances_same_company" BEFORE INSERT OR UPDATE ON "leave_balances"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('employee_id', 'employees', 'leave_type_id', 'leave_types');

CREATE TRIGGER "leave_requests_same_company" BEFORE INSERT OR UPDATE ON "leave_requests"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('employee_id', 'employees', 'leave_type_id', 'leave_types', 'manager_id', 'employees', 'hr_approver_id', 'users');

CREATE TRIGGER "employee_documents_same_company" BEFORE INSERT OR UPDATE ON "employee_documents"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('employee_id', 'employees', 'uploaded_by_id', 'users', 'verified_by_id', 'users');

CREATE TRIGGER "assets_same_company" BEFORE INSERT OR UPDATE ON "assets"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('assigned_employee_id', 'employees', 'created_by_id', 'users');

CREATE TRIGGER "asset_assignments_same_company" BEFORE INSERT OR UPDATE ON "asset_assignments"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('asset_id', 'assets', 'employee_id', 'employees', 'assigned_by_id', 'users', 'returned_by_id', 'users');

CREATE TRIGGER "salary_structures_same_company" BEFORE INSERT OR UPDATE ON "salary_structures"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('employee_id', 'employees', 'created_by_id', 'users');

CREATE TRIGGER "payroll_runs_same_company" BEFORE INSERT OR UPDATE ON "payroll_runs"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('processed_by_id', 'users');

CREATE TRIGGER "payslips_same_company" BEFORE INSERT OR UPDATE ON "payslips"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('employee_id', 'employees', 'payroll_run_id', 'payroll_runs', 'generated_by_id', 'users');

CREATE TRIGGER "job_openings_same_company" BEFORE INSERT OR UPDATE ON "job_openings"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('department_id', 'departments', 'designation_id', 'designations', 'hiring_manager_id', 'employees', 'created_by_id', 'users');

CREATE TRIGGER "candidates_same_company" BEFORE INSERT OR UPDATE ON "candidates"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('job_opening_id', 'job_openings', 'hired_employee_id', 'employees', 'created_by_id', 'users');

CREATE TRIGGER "interviews_same_company" BEFORE INSERT OR UPDATE ON "interviews"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('candidate_id', 'candidates', 'interviewer_id', 'employees');

CREATE TRIGGER "offers_same_company" BEFORE INSERT OR UPDATE ON "offers"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('candidate_id', 'candidates', 'job_opening_id', 'job_openings', 'employee_id', 'employees', 'department_id', 'departments', 'designation_id', 'designations', 'created_by_id', 'users');

CREATE TRIGGER "goals_same_company" BEFORE INSERT OR UPDATE ON "goals"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('employee_id', 'employees', 'created_by_id', 'users');

CREATE TRIGGER "key_performance_indicators_same_company" BEFORE INSERT OR UPDATE ON "key_performance_indicators"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('goal_id', 'goals');

CREATE TRIGGER "performance_reviews_same_company" BEFORE INSERT OR UPDATE ON "performance_reviews"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('employee_id', 'employees', 'reviewer_id', 'employees');

CREATE TRIGGER "announcements_same_company" BEFORE INSERT OR UPDATE ON "announcements"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('department_id', 'departments', 'designation_id', 'designations', 'employee_id', 'employees', 'created_by_id', 'users');

CREATE TRIGGER "announcement_reads_same_company" BEFORE INSERT OR UPDATE ON "announcement_reads"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('announcement_id', 'announcements', 'user_id', 'users');

CREATE TRIGGER "notifications_same_company" BEFORE INSERT OR UPDATE ON "notifications"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('user_id', 'users', 'employee_id', 'employees');

CREATE TRIGGER "audit_logs_same_company" BEFORE INSERT OR UPDATE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('user_id', 'users');

CREATE TRIGGER "system_settings_same_company" BEFORE INSERT OR UPDATE ON "system_settings"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('updated_by_id', 'users');

CREATE TRIGGER "shift_assignments_same_company" BEFORE INSERT OR UPDATE ON "shift_assignments"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('employee_id', 'employees', 'shift_id', 'shifts');

CREATE TRIGGER "comp_off_credits_same_company" BEFORE INSERT OR UPDATE ON "comp_off_credits"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('employee_id', 'employees', 'leave_type_id', 'leave_types', 'attendance_id', 'attendance');

CREATE TRIGGER "leave_encashments_same_company" BEFORE INSERT OR UPDATE ON "leave_encashments"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('payslip_id', 'payslips', 'employee_id', 'employees', 'leave_type_id', 'leave_types');

CREATE TRIGGER "attendance_requests_same_company" BEFORE INSERT OR UPDATE ON "attendance_requests"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('employee_id', 'employees', 'approver_id', 'employees', 'attendance_id', 'attendance');

CREATE TRIGGER "checklist_template_items_same_company" BEFORE INSERT OR UPDATE ON "checklist_template_items"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('template_id', 'checklist_templates');

CREATE TRIGGER "employee_checklists_same_company" BEFORE INSERT OR UPDATE ON "employee_checklists"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('employee_id', 'employees');

CREATE TRIGGER "checklist_tasks_same_company" BEFORE INSERT OR UPDATE ON "checklist_tasks"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('asset_assignment_id', 'asset_assignments', 'checklist_id', 'employee_checklists');


COMMIT;
