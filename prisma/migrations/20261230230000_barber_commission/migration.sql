-- Fase B: comisión configurable por barbero (0..100 %, nullable)
ALTER TABLE "users"
ADD COLUMN "commission_percent" INTEGER;

ALTER TABLE "users"
ADD CONSTRAINT "users_commission_percent_check"
CHECK ("commission_percent" IS NULL OR ("commission_percent" >= 0 AND "commission_percent" <= 100));
