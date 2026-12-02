-- AlterTable
ALTER TABLE "employees" ADD COLUMN     "pf_enabled" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "salary_structures" ADD COLUMN     "auto_statutory" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "payslips" ADD COLUMN     "employer_pf" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "employer_esi" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "statutory" JSONB;
