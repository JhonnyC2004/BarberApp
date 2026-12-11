-- CreateTable
CREATE TABLE "barber_blocks" (
    "id" TEXT NOT NULL,
    "barber_id" TEXT NOT NULL,
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at" TIMESTAMPTZ(6) NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "barber_blocks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "barber_blocks_barber_id_starts_at_idx" ON "barber_blocks"("barber_id", "starts_at");

-- AddForeignKey
ALTER TABLE "barber_blocks" ADD CONSTRAINT "barber_blocks_barber_id_fkey" FOREIGN KEY ("barber_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Reglas de integridad de negocio
ALTER TABLE "barber_blocks"
    ADD CONSTRAINT "barber_blocks_ends_after_starts" CHECK ("ends_at" > "starts_at");

ALTER TABLE "calendar_exceptions"
    ADD CONSTRAINT "calendar_exceptions_hours_valid" CHECK (
        ("closed" = true AND "open_time" IS NULL AND "close_time" IS NULL)
        OR (
            "closed" = false
            AND "open_time" IS NOT NULL
            AND "close_time" IS NOT NULL
            AND "open_time" < "close_time"
        )
    );
