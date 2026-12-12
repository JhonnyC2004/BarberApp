-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "idempotency_hash" TEXT,
ADD COLUMN     "idempotency_key" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "appointments_client_id_idempotency_key_key" ON "appointments"("client_id", "idempotency_key");

-- La clave y su hash viven juntos o no viven; el hash es SHA-256 en hex.
ALTER TABLE "appointments"
    ADD CONSTRAINT "appointments_idempotency_pair_check"
    CHECK (
        ("idempotency_key" IS NULL AND "idempotency_hash" IS NULL)
        OR (
            "idempotency_key" IS NOT NULL
            AND "idempotency_hash" IS NOT NULL
            AND char_length("idempotency_key") BETWEEN 1 AND 128
            AND "idempotency_hash" ~ '^[0-9a-f]{64}$'
        )
    );
