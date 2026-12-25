-- Permite citas de múltiples servicios en una sola reserva atómica (15..180 min)
ALTER TABLE "appointments"
  DROP CONSTRAINT IF EXISTS "appointments_duration_min_range";

ALTER TABLE "appointments"
  ADD CONSTRAINT "appointments_duration_min_range"
  CHECK ("duration_min" BETWEEN 15 AND 180);

-- Tabla puente con snapshots de duración y precio por servicio seleccionado
CREATE TABLE "appointment_services" (
  "appointment_id" TEXT NOT NULL,
  "service_id" TEXT NOT NULL,
  "duration_min" INTEGER NOT NULL,
  "price_cents" INTEGER NOT NULL,

  CONSTRAINT "appointment_services_pkey" PRIMARY KEY ("appointment_id", "service_id"),
  CONSTRAINT "appointment_services_duration_min_range" CHECK ("duration_min" BETWEEN 15 AND 30),
  CONSTRAINT "appointment_services_price_cents_non_negative" CHECK ("price_cents" >= 0)
);

CREATE INDEX "appointment_services_service_id_idx" ON "appointment_services"("service_id");

ALTER TABLE "appointment_services"
  ADD CONSTRAINT "appointment_services_appointment_id_fkey"
  FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "appointment_services"
  ADD CONSTRAINT "appointment_services_service_id_fkey"
  FOREIGN KEY ("service_id") REFERENCES "services"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
