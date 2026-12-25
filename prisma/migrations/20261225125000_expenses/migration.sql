-- CreateEnum
CREATE TYPE "ExpenseCategory" AS ENUM (
  'RENT',
  'UTILITIES',
  'INTERNET',
  'PAYROLL',
  'TOOLS',
  'SUPPLIES',
  'MARKETING',
  'OTHER'
);

-- CreateTable
CREATE TABLE "expenses" (
  "id" TEXT NOT NULL,
  "category" "ExpenseCategory" NOT NULL,
  "description" TEXT NOT NULL,
  "amount_cents" INTEGER NOT NULL,
  "expense_date" DATE NOT NULL,
  "note" TEXT,
  "created_by_id" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "expenses_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "expenses_amount_cents_positive" CHECK ("amount_cents" > 0)
);

-- CreateIndex
CREATE INDEX "expenses_expense_date_category_idx" ON "expenses"("expense_date", "category");

-- AddForeignKey
ALTER TABLE "expenses"
  ADD CONSTRAINT "expenses_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
