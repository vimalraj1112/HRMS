-- Projects (Department -> Project -> Employees) and project timesheets with
-- billable / non-billable / exceptional time, approved per project by its manager.

-- CreateEnum
CREATE TYPE "BillingType" AS ENUM ('BILLABLE', 'NON_BILLABLE', 'EXCEPTIONAL');

-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('ACTIVE', 'ON_HOLD', 'COMPLETED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "TimesheetEntryStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'PROJECT_CREATE';
ALTER TYPE "AuditAction" ADD VALUE 'PROJECT_UPDATE';
ALTER TYPE "AuditAction" ADD VALUE 'PROJECT_DELETE';
ALTER TYPE "AuditAction" ADD VALUE 'PROJECT_MEMBERS_UPDATE';
ALTER TYPE "AuditAction" ADD VALUE 'TIMESHEET_SAVE';
ALTER TYPE "AuditAction" ADD VALUE 'TIMESHEET_SUBMIT';
ALTER TYPE "AuditAction" ADD VALUE 'TIMESHEET_APPROVE';
ALTER TYPE "AuditAction" ADD VALUE 'TIMESHEET_REJECT';

-- CreateTable
CREATE TABLE "projects" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL DEFAULT (current_setting('app.company_id'::text))::uuid,
    "department_id" UUID NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "client_name" VARCHAR(160),
    "description" TEXT,
    "manager_id" UUID NOT NULL,
    "default_billing_type" "BillingType" NOT NULL DEFAULT 'BILLABLE',
    "status" "ProjectStatus" NOT NULL DEFAULT 'ACTIVE',
    "start_date" DATE,
    "end_date" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_members" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL DEFAULT (current_setting('app.company_id'::text))::uuid,
    "project_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "role" VARCHAR(80),
    "allocation_percent" INTEGER,
    "start_date" DATE,
    "end_date" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "timesheet_weeks" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL DEFAULT (current_setting('app.company_id'::text))::uuid,
    "employee_id" UUID NOT NULL,
    "week_start" DATE NOT NULL,
    "submitted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "timesheet_weeks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "timesheet_entries" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL DEFAULT (current_setting('app.company_id'::text))::uuid,
    "week_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "minutes" INTEGER NOT NULL,
    "billing_type" "BillingType" NOT NULL,
    "description" VARCHAR(500),
    "status" "TimesheetEntryStatus" NOT NULL DEFAULT 'DRAFT',
    "approver_id" UUID,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMP(3),
    "decision_note" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "timesheet_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "projects_department_id_idx" ON "projects"("department_id");

-- CreateIndex
CREATE INDEX "projects_manager_id_idx" ON "projects"("manager_id");

-- CreateIndex
CREATE INDEX "projects_status_idx" ON "projects"("status");

-- CreateIndex
CREATE INDEX "projects_company_id_idx" ON "projects"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_company_id_code_key" ON "projects"("company_id", "code");

-- CreateIndex
CREATE INDEX "project_members_employee_id_idx" ON "project_members"("employee_id");

-- CreateIndex
CREATE INDEX "project_members_company_id_idx" ON "project_members"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "project_members_project_id_employee_id_key" ON "project_members"("project_id", "employee_id");

-- CreateIndex
CREATE INDEX "timesheet_weeks_week_start_idx" ON "timesheet_weeks"("week_start");

-- CreateIndex
CREATE INDEX "timesheet_weeks_company_id_idx" ON "timesheet_weeks"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "timesheet_weeks_employee_id_week_start_key" ON "timesheet_weeks"("employee_id", "week_start");

-- CreateIndex
CREATE INDEX "timesheet_entries_week_id_project_id_idx" ON "timesheet_entries"("week_id", "project_id");

-- CreateIndex
CREATE INDEX "timesheet_entries_project_id_date_idx" ON "timesheet_entries"("project_id", "date");

-- CreateIndex
CREATE INDEX "timesheet_entries_approver_id_status_idx" ON "timesheet_entries"("approver_id", "status");

-- CreateIndex
CREATE INDEX "timesheet_entries_employee_id_date_idx" ON "timesheet_entries"("employee_id", "date");

-- CreateIndex
CREATE INDEX "timesheet_entries_status_idx" ON "timesheet_entries"("status");

-- CreateIndex
CREATE INDEX "timesheet_entries_company_id_idx" ON "timesheet_entries"("company_id");

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_manager_id_fkey" FOREIGN KEY ("manager_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timesheet_weeks" ADD CONSTRAINT "timesheet_weeks_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timesheet_weeks" ADD CONSTRAINT "timesheet_weeks_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timesheet_entries" ADD CONSTRAINT "timesheet_entries_week_id_fkey" FOREIGN KEY ("week_id") REFERENCES "timesheet_weeks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timesheet_entries" ADD CONSTRAINT "timesheet_entries_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timesheet_entries" ADD CONSTRAINT "timesheet_entries_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timesheet_entries" ADD CONSTRAINT "timesheet_entries_approver_id_fkey" FOREIGN KEY ("approver_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timesheet_entries" ADD CONSTRAINT "timesheet_entries_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A project, membership or timesheet row can only point at records of its own company.
CREATE TRIGGER "projects_same_company" BEFORE INSERT OR UPDATE ON "projects"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('department_id', 'departments', 'manager_id', 'employees');

CREATE TRIGGER "project_members_same_company" BEFORE INSERT OR UPDATE ON "project_members"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('project_id', 'projects', 'employee_id', 'employees');

CREATE TRIGGER "timesheet_weeks_same_company" BEFORE INSERT OR UPDATE ON "timesheet_weeks"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('employee_id', 'employees');

CREATE TRIGGER "timesheet_entries_same_company" BEFORE INSERT OR UPDATE ON "timesheet_entries"
  FOR EACH ROW EXECUTE FUNCTION enforce_same_company('week_id', 'timesheet_weeks', 'employee_id', 'employees', 'project_id', 'projects', 'approver_id', 'employees');
