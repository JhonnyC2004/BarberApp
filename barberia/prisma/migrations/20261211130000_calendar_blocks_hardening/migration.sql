-- Refuerza el formato de horas de las excepciones de calendario.
-- Evita cadenas ambiguas como "9:00" que rompen comparaciones lexicograficas.
ALTER TABLE "calendar_exceptions"
    ADD CONSTRAINT "calendar_exceptions_time_format" CHECK (
        ("open_time" IS NULL OR "open_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
        AND ("close_time" IS NULL OR "close_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
    );
