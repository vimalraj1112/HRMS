-- CreateEnum
CREATE TYPE "LeaveAccrual" AS ENUM ('UPFRONT', 'MONTHLY');

-- AlterTable
ALTER TABLE "leave_types" ADD COLUMN     "accrual" "LeaveAccrual" NOT NULL DEFAULT 'UPFRONT',
ADD COLUMN     "encashable" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "is_comp_off" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "max_encash_days" DECIMAL(6,2) NOT NULL DEFAULT 0,
ADD COLUMN     "probation_months" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "payslips" ADD COLUMN     "leave_encashment" DECIMAL(12,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "comp_off_credits" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "leave_type_id" UUID NOT NULL,
    "attendance_id" UUID NOT NULL,
    "work_date" DATE NOT NULL,
    "days" DECIMAL(4,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "comp_off_credits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_encashments" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "leave_type_id" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "days" DECIMAL(6,2) NOT NULL,
    "amount" DECIMAL(12,2),
    "payslip_id" UUID,
    "paid_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leave_encashments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "comp_off_credits_attendance_id_key" ON "comp_off_credits"("attendance_id");

-- CreateIndex
CREATE INDEX "comp_off_credits_employee_id_work_date_idx" ON "comp_off_credits"("employee_id", "work_date");

-- CreateIndex
CREATE INDEX "leave_encashments_payslip_id_idx" ON "leave_encashments"("payslip_id");

-- CreateIndex
CREATE UNIQUE INDEX "leave_encashments_employee_id_leave_type_id_year_key" ON "leave_encashments"("employee_id", "leave_type_id", "year");

-- AddForeignKey
ALTER TABLE "comp_off_credits" ADD CONSTRAINT "comp_off_credits_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comp_off_credits" ADD CONSTRAINT "comp_off_credits_leave_type_id_fkey" FOREIGN KEY ("leave_type_id") REFERENCES "leave_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comp_off_credits" ADD CONSTRAINT "comp_off_credits_attendance_id_fkey" FOREIGN KEY ("attendance_id") REFERENCES "attendance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_encashments" ADD CONSTRAINT "leave_encashments_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_encashments" ADD CONSTRAINT "leave_encashments_leave_type_id_fkey" FOREIGN KEY ("leave_type_id") REFERENCES "leave_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- A comp-off leave type so credits for holiday / weekly-off work have somewhere to go.
INSERT INTO "leave_types" ("id", "name", "code", "description", "annual_quota", "is_paid", "is_comp_off", "color", "updated_at")
VALUES (gen_random_uuid(), 'Compensatory off', 'COMP', 'Earned by working on a holiday or weekly off.', 0, true, true, '#0ea5e9', CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;
