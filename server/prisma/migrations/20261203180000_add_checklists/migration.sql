-- CreateEnum
CREATE TYPE "ChecklistKind" AS ENUM ('ONBOARDING', 'EXIT');

-- CreateEnum
CREATE TYPE "ChecklistStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ChecklistOwner" AS ENUM ('HR', 'IT', 'MANAGER', 'FINANCE', 'EMPLOYEE');

-- CreateEnum
CREATE TYPE "ChecklistTaskStatus" AS ENUM ('PENDING', 'DONE', 'SKIPPED');

-- CreateTable
CREATE TABLE "checklist_templates" (
    "id" UUID NOT NULL,
    "kind" "ChecklistKind" NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "checklist_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checklist_template_items" (
    "id" UUID NOT NULL,
    "template_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "description" VARCHAR(500),
    "owner" "ChecklistOwner" NOT NULL,
    "due_offset_days" INTEGER NOT NULL DEFAULT 0,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "checklist_template_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_checklists" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "kind" "ChecklistKind" NOT NULL,
    "start_date" DATE NOT NULL,
    "reason" VARCHAR(500),
    "status" "ChecklistStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "created_by_id" UUID,
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "employee_checklists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checklist_tasks" (
    "id" UUID NOT NULL,
    "checklist_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "description" VARCHAR(500),
    "owner" "ChecklistOwner" NOT NULL,
    "due_date" DATE,
    "status" "ChecklistTaskStatus" NOT NULL DEFAULT 'PENDING',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "asset_assignment_id" UUID,
    "note" VARCHAR(500),
    "completed_by_id" UUID,
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "checklist_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "checklist_templates_kind_key" ON "checklist_templates"("kind");

-- CreateIndex
CREATE INDEX "checklist_template_items_template_id_sort_order_idx" ON "checklist_template_items"("template_id", "sort_order");

-- CreateIndex
CREATE INDEX "employee_checklists_employee_id_kind_idx" ON "employee_checklists"("employee_id", "kind");

-- CreateIndex
CREATE INDEX "employee_checklists_kind_status_idx" ON "employee_checklists"("kind", "status");

-- CreateIndex
CREATE INDEX "checklist_tasks_checklist_id_sort_order_idx" ON "checklist_tasks"("checklist_id", "sort_order");

-- CreateIndex
CREATE INDEX "checklist_tasks_owner_status_idx" ON "checklist_tasks"("owner", "status");

-- AddForeignKey
ALTER TABLE "checklist_template_items" ADD CONSTRAINT "checklist_template_items_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "checklist_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_checklists" ADD CONSTRAINT "employee_checklists_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklist_tasks" ADD CONSTRAINT "checklist_tasks_checklist_id_fkey" FOREIGN KEY ("checklist_id") REFERENCES "employee_checklists"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Default templates HR can edit. Exit checklists also get one "return asset" task per asset the person holds.
WITH t AS (
  INSERT INTO "checklist_templates" ("id", "kind", "name", "updated_at")
  VALUES (gen_random_uuid(), 'ONBOARDING', 'Standard onboarding', CURRENT_TIMESTAMP)
  RETURNING "id"
)
INSERT INTO "checklist_template_items" ("id", "template_id", "title", "description", "owner", "due_offset_days", "sort_order")
SELECT gen_random_uuid(), t."id", v.title, v.description, v.owner::"ChecklistOwner", v.offset_days, v.sort_order
FROM t, (VALUES
  ('Create sign-in account and send welcome email', 'Users & roles, or tick "Create sign-in accounts" when importing.', 'HR', -1, 1),
  ('Assign shift and reporting manager', 'Attendance → Shifts, and the Manager field on the employee record.', 'HR', 0, 2),
  ('Issue laptop and ID card', 'Record the laptop under Assets so it is returned at exit.', 'IT', 0, 3),
  ('Upload PAN, Aadhaar and education certificates', 'Documents → Upload.', 'EMPLOYEE', 3, 4),
  ('Share bank account and UAN with HR', 'Needed for salary and PF.', 'EMPLOYEE', 3, 5),
  ('Add salary structure', 'Payroll → Salary structures.', 'FINANCE', 5, 6),
  ('Introduce to the team and set first goals', 'Performance → Goals.', 'MANAGER', 7, 7),
  ('30-day check-in', 'How is it going? Anything blocking?', 'MANAGER', 30, 8)
) AS v(title, description, owner, offset_days, sort_order);

WITH t AS (
  INSERT INTO "checklist_templates" ("id", "kind", "name", "updated_at")
  VALUES (gen_random_uuid(), 'EXIT', 'Standard exit', CURRENT_TIMESTAMP)
  RETURNING "id"
)
INSERT INTO "checklist_template_items" ("id", "template_id", "title", "description", "owner", "due_offset_days", "sort_order")
SELECT gen_random_uuid(), t."id", v.title, v.description, v.owner::"ChecklistOwner", v.offset_days, v.sort_order
FROM t, (VALUES
  ('Accept resignation and agree the last working day', NULL, 'MANAGER', -30, 1),
  ('Knowledge transfer and handover', 'Document open work and hand over to the team.', 'MANAGER', -3, 2),
  ('Exit interview', NULL, 'HR', -2, 3),
  ('Revoke email and system access', 'Deactivate the sign-in under Users & roles on the last day.', 'IT', 0, 4),
  ('No-dues clearance from the team', NULL, 'MANAGER', 0, 5),
  ('Full and final settlement', 'Pay remaining salary and leave encashment; see the settlement estimate.', 'FINANCE', 15, 6),
  ('Issue relieving and experience letters', NULL, 'HR', 15, 7)
) AS v(title, description, owner, offset_days, sort_order);
