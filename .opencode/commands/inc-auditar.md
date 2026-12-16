---
description: Paso 2 — Probar y auditar el incremento con el Tester/Auditor, sin tocar producción.
agent: tester-auditor
---
Lee `AGENTS.md` y revisa lo implementado para $ARGUMENTS (usa `git status` y `git diff`). Si el incremento ya está commiteado, el `git diff` del árbol de trabajo sale vacío: usa el rango o commit indicado en `$ARGUMENTS` o en `docs/PROGRESS.md` (p. ej. `git diff <base>..HEAD -- .` o `git show <commit> -- .`).
1. Escribe y ejecuta pruebas unitarias/integración/seguridad para este incremento (`npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`; `npm run test:int` si aplica).
2. Audita calidad de código, casos borde y seguridad (validación Zod, roles, ownership/IDOR, secretos/PII).
3. Escribe el reporte completo en `docs/REVIEW_CURRENT.md` sin modificar código de producción.
