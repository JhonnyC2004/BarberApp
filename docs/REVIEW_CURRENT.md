# Reporte de Pruebas y Revisión — INC-06 (parche de integridad previo a INC-07)

> Handoff temporal entre el Tester/Auditor y el Constructor (ver `AGENTS.md` §10).
> El Tester/Auditor escribe este archivo; el Constructor lo lee y corrige.
> Al cerrar el incremento se limpia este archivo (vuelve a "sin revisión activa").
> **Estado actual: APROBADO** (parche de INC-06 aceptado; los hallazgos `M-*`
> restantes quedan diferidos por decisión del humano). Siguiente: INC-07.

- **Fecha:** 2026-12-11
- **Estado general:** APROBADO
- **Pruebas ejecutadas:**
  - `npm run typecheck` (`tsc -p tsconfig.json --noEmit`) → en verde
  - `npm run lint` (`eslint .`) → en verde
  - `npm run format:check` (`prettier --check .`) → en verde
  - `npm test` → **47/47** unitarios en verde (9 archivos)
  - `npm run test:int` → **52/52** documentados en la sesión del parche; *no
    re-ejecutados aquí* porque PostgreSQL/Docker no está disponible en esta
    sesión local. Corren en CI contra PostgreSQL real.

## 1. Hallazgos Críticos (Bloquean cierre — corregir obligatorio)

Sin hallazgos `C-*` abiertos. Los críticos detectados en el parche (lost update
en `PATCH` de bloqueos/excepciones, timestamps sin offset, `HH:MM` ambiguo en
BD, PATCH no estricto, barbero inactivo) fueron corregidos y verificados en
`d577b1d` + cambios locales; no queda ninguno pendiente.

## 2. Hallazgos Mayores / Mejoras Recomendadas

Diferidos por decisión del humano (aceptados como `M-`, fuera del parche):

- **[M-01]** Paginación/filtros de listados de bloqueos y excepciones.
  - **Acción sugerida:** cubrir en INC-11.
- **[M-02]** Índices extra por `starts_at` en tablas de citas/bloqueos.
  - **Acción sugerida:** evaluar al medir carga real (post-MVP si no hay regresión).
- **[M-03]** Caché de `Intl.DateTimeFormat` en la conversión de zona horaria.
  - **Acción sugerida:** optimización micro; solo si aparece como cuello de botella.

## 3. Cobertura de Pruebas Añadida / Faltante

- [x] PATCH concurrente en bloqueos y excepciones (sin lost update)
- [x] Timestamps con offset obligatorio (API) y solo-fecha rechazado
- [x] Horas `HH:MM` válidas a nivel API y CHECK en BD
- [x] Campos desconocidos/no editables en `PATCH` → 400 (`.strict()`)
- [x] Crear bloqueo para barbero `INACTIVE` → 409 `BARBER_INACTIVE`
- [x] Conflicto por `blocked_until` de la cita (buffer)
- [ ] Paginación/filtros de listados (INC-11)

## 4. Veredicto para el Constructor

- [x] Sin ítems `C-*` abiertos: el parche queda aprobado.
- [x] Ítems `M-*` restantes diferidos con aceptación explícita del humano.
- [ ] Limpiar este archivo al cerrar el incremento.
