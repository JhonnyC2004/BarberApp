# Crítica de diseño y UX — `client/src/views/Booking.tsx`

- **Fecha:** 2026-12-25
- **Objetivo analizado:** [`client/src/views/Booking.tsx`](../client/src/views/Booking.tsx) (evaluado junto a `client/src/styles.css`, `client/src/booking.ts`, `client/src/format.ts`, `client/src/errors.ts`, `client/src/App.tsx`, `client/src/views/MyAppointments.tsx`, `client/src/components/ui/{Button,Badge,BarberAvatar,Alert,Skeleton,Spinner}.tsx`, `client/index.html`, `client/public/images/barbers/*.jpg`, `dist/client/assets/index-DYhPiprR.css`, `server/shared/{config,security}.ts`, `server/appointments/{routes,schemas}.ts`, `server/availability/availability.ts`, `.env.example`, `PRODUCT.md` y `docs/UI_DESIGN_MOTION_SKILL.md`)
- **Método:** `dual-agent` — dos subagentes aislados que no vieron la salida del otro antes de la síntesis:
  - **Assessment A (Revisión de diseño independiente):** `645ac995-5192-4444-ad79-c4d6c241d179`
  - **Assessment B (Evidencia determinista, detector y navegador):** `db33139d-5fa4-4c44-b0cd-eaa24b04645a`
- **Puntaje global:** **18/40 — Poor** *(banda 12–19/40: se requieren mejoras estructurales importantes)*
- **Conteo de hallazgos:** **34 hallazgos unificados** (`1` P0 · `14` P1 · `13` P2 · `6` P3)
- **Estado del repositorio al generar este informe:** sin modificaciones a código de producción ni tests.

> **Propósito:** documento de referencia para decidir en una próxima sesión qué hallazgos priorizar y en qué orden corregirlos (sin alterar `docs/BACKLOG.md` ni `docs/REVIEW_CURRENT.md` hasta que se apruebe el plan).

---

## 1. Resumen ejecutivo

La vista tiene una **base visual y de seguridad sólida**: paleta clásica de barbería bien respetada (blanco, superficie, tinta `#0B0D12`, azul `#1D4ED8`, rojo `#DC2626`, sin naranja ni ámbar), un pase de confirmación tipo ticket realmente memorable y buenas decisiones de dominio (CSP estricta, compatibilidad SSR, regla `A8`, sanitización `wa.me`, manejo `M-01`/`M-02`).

Sin embargo, existen **problemas serios de ejecución, resiliencia y carga cognitiva**:

1. **Error de datos (`P0`):** un fallo de `/api/availability` deja **slots obsoletos clicables** bajo la alerta de error (`F1`).
2. **Bugs silenciosos de cascada Tailwind v4 (`P1`):** el proyecto no usa `tailwind-merge`; el CSS compilado ([`dist/client/assets/index-DYhPiprR.css`](../dist/client/assets/index-DYhPiprR.css)) apaga literalmente el borde/fondo azul de las tarjetas activas (`F2`) y rompe la alineación, peso y sombra del CTA principal (`F3`).
3. **Resiliencia de reserva (`P1`):** `crypto.randomUUID()` fuera de `try/finally` puede congelar `"Reservando..."` en HTTP sin TLS (`F4`), y rotar `Idempotency-Key` en cada reintento provoca falsos `409` si un `201` se perdió en 3G (`F5`).
4. **Carga cognitiva alta (`5/8` fallos):** el Paso 3 muestra hasta 10 controles de fecha y ~35 horarios sin atajos ni pistas de disponibilidad (`F11`); la cabecera de mes/controles se aprieta o desborda en `360 px`; `shiftWeek(-7)` desincroniza la tira (`F12`).
5. **Accesibilidad y contraste (`P1`):** `role="radiogroup"` sin roving `tabIndex` ni flechas (`F9`), falta de foco/`aria-live`/`scrollTo(0)` (`F10`), contraste `<4.5:1` en `"—"` (**1.18:1**) y `<3:1` en controles UI (`F15`).

---

## 2. Design Health Score (10 heurísticas de Nielsen)

> Puntuaciones independientes de Assessment A (escala 0–4; las 10 heurísticas aplican en modo `Operate`). Los hallazgos de cascada CSS y contraste no textual de Assessment B refuerzan la gravedad real de H1, H4 y H8.

| # | Heurística | Puntaje | Problema principal | Hallazgos que suman el siguiente punto |
|---|------------|---------|--------------------|----------------------------------------|
| 1 | Visibility of System Status | **2/4** | Bug CSS oculta borde/fondo azul en tarjetas activas (`F2`); `busy` puede congelarse (`F4`); tope de 6 servicios silencioso (`F8`); sin foco/`aria-live` (`F10`); borrado silencioso de `selected`. | `→ 3`: `F2, F4, F8, F10, F25` |
| 2 | Match System / Real World | **3/4** | Español cercano y metáfora de ticket lograda; resta el chip técnico `wa.me`, relleno `"Barbero 01"` / `"Agenda disponible"`, ausencia de `"Pago en el local"` y fondo animado excesivo. | `→ 4`: `F16, F18, F19` |
| 3 | User Control and Freedom | **2/4** | Sin `Cambiar` en Paso 4 móvil (`F16`), borrador perdido al recargar o cambiar pestaña (`F17`), `startOver()` conserva selecciones (`F21`), vacíos sin salida (`F13`) y `shiftWeek` desincronizado (`F12`). | `→ 3`: `F12, F13, F16, F17, F21` |
| 4 | Consistency and Standards | **2/4** | Cascada Tailwind v4 rompe CTA y overrides (`F2, F3, F22`), contraste `<3:1` en UI y `1.18:1` en `"—"` (`F15`), `radiogroup` fuera de estándar (`F9`), `truncate` contra la guía (`F7`), `capitalize` `"De"` (`F29`) y targets `<44 px` (`F22`). | `→ 3`: `F2, F3, F7, F9, F15, F22, F23` |
| 5 | Error Prevention | **2/4** | Slots obsoletos clicables tras fallo (`F1`), rotación de `Idempotency-Key` (`F5`), límite silencioso (`F8`), `shiftWeek` (`F12`) y `startOver()` (`F21`). | `→ 3`: `F1, F5, F8, F12, F21` |
| 6 | Recognition Rather Than Recall | **2/4** | `truncate` oculta precio y duración (`F7`), Paso 4 omite hora de fin y dirección (`F16`), progreso sin etiquetas (`F24`), días sin pista de cupo (`F11`) y ticket sin código/`.ics` (`F20`). | `→ 3`: `F7, F8, F16, F20, F24` |
| 7 | Flexibility and Efficiency | **1/4** | Camino lineal único; sin flechas en `radiogroup` (`F9`), sin `"Más próximo"` / `"Ver día siguiente"` (`F11, F13`), sin edición directa por fila en Paso 4 (`F16`) y `.stagger-list` retrasa 555 ms (`F24`). | `→ 2`: `F9, F11, F13, F24` |
| 8 | Aesthetic and Minimalist Design | **2/4** | Centro limpio, pero periferia ruidosa (13 animaciones infinitas + 2 `backdrop-blur`, `F18`), triple resumen en `lg:` (`F23`), muro de ~35 horas (`F11`) y duración duplicada en Paso 2 (`F30`). | `→ 3`: `F11, F18, F23` |
| 9 | Error Recovery | **1/4** | Buen mapeo en `errors.ts`, pero `F1` deja slots viejos clicables, `F4` congela `busy`, `F5` causa falso `409`, sin `"Reintentar"` en errores ni manejo de `404` en Paso 4 (`F13`) y sin scroll al `<Alert>` (`F10`). | `→ 2`: `F1, F4, F5, F10, F13` |
| 10 | Help and Documentation | **1/4** | Ayuda de WhatsApp solo en Paso 1 y ausente si faltan env vars (`F20, F34`); sin guía en Paso 3 vacío (`F13`), tope de 6 servicios (`F8`) ni explicación de pago en el local (`F16`). | `→ 2`: `F8, F13, F16, F20, F34` |
| **Total** | | **18/40** | **Poor** *(20–27 Acceptable · 28–35 Good · 36–40 Excellent)* | |

---

## 3. Veredicto de especificidad de diseño

**Veredicto: parcialmente específico en piel visual, genérico en estructura y comportamiento (con huellas literales de plantilla Lovable).**

- **Lo que sí ancla al producto:** paleta clásica vinculante (blanco `#FFFFFF`, superficie `#F8FAFC`, tinta `#0B0D12`, azul `#1D4ED8`, rojo `#DC2626`, sin naranja ni ámbar), tipografía editorial `.titular`, retratos de estudio reales en `client/public/images/barbers/` (buena luz y encuadre neutro), iconografía de `react-icons/gi` y pase de confirmación tipo ticket perforado.
- **Lo que delata plantilla/genérico:** el código documenta en comentarios que fue portado de `don-lucho-chairside-bookings` (Lovable) (`Booking.tsx:89-90,325,480,777,945,1013`; `styles.css:185`; `App.tsx:84`; `MyAppointments.tsx:69`). En Paso 1 los barberos llevan el relleno `"Barbero 01/02/03"` y `"Agenda disponible"` (aunque estén llenos o bloqueados). `AmbientBackdrop` (`App.tsx:69-82`) deja caer 8 íconos SVG en bucle continuo junto con rejilla móvil, 2 halos, cinta deslizante y destello periódico en el CTA. La píldora `wa.me` expone jerga técnica.
- **Incoherencias frente a `docs/UI_DESIGN_MOTION_SKILL.md` y `PRODUCT.md`:**
  1. §2 (`line-clamp-2`, nunca `truncate` en nombres de servicio): `Booking.tsx:538-540` y `:1016` usan `truncate` y cortan duración y **precio total**.
  2. §2 (`tabular-nums`): falta en `"Barbero 01"` (`:640`) y en `${selectedServices.length} selec.` (`:680`).
  3. §3 (duraciones cortas/discretas y solo propiedades compositadas): `.stagger-list` acumula hasta `555 ms`; `.motion-pop` dura `380 ms`; `.motion-step` `220 ms` (guía: `190 ms`); `.selectable-tile` `160 ms` (guía: `130–150 ms`); `.skeleton-shimmer` anima `background-position` (no compositada).
  4. §4 (contexto persistente en pasos 2, 3 y 4 con `Cambiar`): `Booking.tsx:531` limita la barra a `activeStep > 1 && activeStep < 4`, dejando al Paso 4 sin `Cambiar` en móvil.
  5. §4 (estados vacíos accionables): los 3 estados vacíos (`:593,685,843`) y los 2 errores de carga (`:139,173`) son texto seco sin botón de acción.
  6. §4 (cero desbordamiento/corte en `360 px`): cabecera de Paso 3 roza/supera `328 px` útiles (`F11`) y tira de 7 días se recorta sin pista visual de scroll.
  7. `PRODUCT.md` (*sin tecnicismos* y *sin preselección inicial*): chip literal `wa.me` (`:435`) y `startOver()` (`:325-330`) que conserva servicios previos marcados.

---

## 4. Carga cognitiva (Cognitive Load Assessment)

**Resultado: 5 / 8 ítems fallidos — Carga cognitiva ALTA.**

| Ítem del rubric | Estado | Evidencia |
|---|---|---|
| Single focus | **FAIL** | `AmbientBackdrop` (8 íconos cayendo, rejilla móvil, 2 halos), `.barber-stripe` animado y `.cta-shine` infinito compiten con la selección; en `lg:` hay triple resumen (barra de paso + `<aside>` + `footerHint`). |
| Chunking | **FAIL** | Paso 3 despliega hasta ~16 slots en `MAÑANA` (08:00–11:45) y ~19 en `TARDE` (12:00–16:45) en muros planos sin tramos de 2 h; 7 días seguidos; `<dl>` de 5 filas. |
| Grouping | **PASS** | Tarjetas, resumen previo, cabeceras `MAÑANA`/`TARDE` y ticket están bien delimitados. |
| Visual hierarchy | **PASS** | `.titular`, tile activo y CTA destacan (salvedad: bug CSS `F2/F3`, duración duplicada en Paso 2 y regla 4 h enterrada en `12 px` al pie). |
| One thing at a time | **FAIL** | Paso 3 mezcla 4 controles y 2 decisiones simultáneas: semana (`‹`/`›`), fecha exacta (`input[type="date"]`), chip de día (7) y hora (hasta ~35). |
| Minimal choices | **FAIL** | Múltiples puntos de decisión superan ≤4 opciones visibles (detalle abajo). |
| Working memory | **FAIL** | En móvil Paso 3 oculta precio y trunca duración; Paso 4 omite hora de fin; límite de 6 servicios invisible; cambiar barbero/servicio/fecha borra `selected` en silencio; sin persistencia al recargar. |
| Progressive disclosure | **PASS** | Separa Barbero → Servicio → Fecha/Hora → Resumen y oculta secciones vacías (fuga menor: `input[type="date"]` siempre visible en Paso 3). |

**Puntos de decisión con >4 opciones visibles:**
1. **Paso 3 — Horarios (`Booking.tsx:863-883`):** con horario base `08:00–17:00` y `SLOT_GRID_MINUTES = 15` (`server/availability/availability.ts:14`), un día despejado muestra hasta **~34–35 horas simultáneas** (banda **8+: sobrecargado**).
2. **Paso 3 — Controles de fecha (`Booking.tsx:755-827`):** **7 chips de día** + `‹` + `›` + `<input type="date">` = **10 controles de fecha** a la vez (banda **8+**).
3. **Paso 2 — Servicios (`Booking.tsx:685-725`):** el seed demo tiene 4 (en el borde), pero el esquema admite hasta 6 por reserva (`server/appointments/schemas.ts:21`) y un catálogo activo ilimitado sin categorías.
4. **Paso 1 — Barberos (`Booking.tsx:600-648`):** hoy 3 (≤4), sin pista de disponibilidad si crece la plantilla.
5. **Confirmación (`Booking.tsx:425-452`):** 3 acciones en el cuerpo (≤4), más navegación en `TopBar`.

---

## 5. Viaje emocional

- **Inicio (Paso 1 — Confianza tibia):** retratos limpios y título claro, pero preselección silenciosa del barbero 1 (`:133`) y relleno `"Barbero 01"` / `"Agenda disponible"` restan autenticidad.
- **Impulso (Paso 2 — Deleite con trampa oculta):** ver subir el resumen al combinar servicios da buen feedback; intentar marcar el 7.º servicio falla en silencio (`:221`) y cada toque dispara `GET /api/availability` innecesariamente (`:154`).
- **Valle #1 (Paso 3 — Ansiedad y riesgo):** `selected` se borra en silencio al cambiar día/barbero/servicio. Si falla la red, el error aparece **con slots viejos clicables** (`F1`). Un día lleno o cerrado es un callejón sin salida.
- **Valle #2 (Paso 4 — Incertidumbre):** buen contraste de cierre (`bg-brand-ink`), pero faltan **hora de término**, **dirección**, **método de pago en el local**, **regla de 4 h legible** y botones `Cambiar`. Ante `409 SLOT_UNAVAILABLE` no hace scroll al `<Alert>`; ante respuesta perdida en 3G rota `Idempotency-Key` (`F5`); en HTTP sin TLS `crypto.randomUUID()` congela `"Reservando..."` (`F4`); ante `404` deja `"Confirmar cita"` activo.
- **Pico y final (`confirmed` — Gran cierre con fragilidad de configuración):** el ticket perforado con `.barber-stripe` y `.motion-pop` es el mejor momento, pero sin `scrollTo(0)`, sin código corto, sin recordatorio de 4 h ni `.ics` / `"Copiar resumen"`. Como `.env.example` no documenta `VITE_WHATSAPP_PHONE` ni `VITE_SHOP_ADDRESS`, los botones de WhatsApp desaparecen silenciosamente hoy.

---

## 6. Lo que sí funciona bien

1. **Pase de confirmación tipo ticket (`Booking.tsx:332-441`):** `.barber-stripe`, check inclinado `.motion-pop`, perforación lateral, retrato encuadrado, hora `tabular-nums`, `<dl>` legible y adaptación del CTA cuando no existe `whatsappSummaryUrl`.
2. **Guardarraíles técnicos y accesibilidad base:** `0` estilos inline (`style=`), `0` `<style>`, `0` fuentes externas, `0` `orange`/`amber`, compatibilidad SSR verificada (`2` archivos / `13` tests en verde), `prefers-reduced-motion: reduce` presente incluso en el CSS compilado y `<Skeleton />` con silueta real dentro de `role="status" aria-live="polite"`.
3. **Seguridad y contratos de dominio en cliente:** no solicita nombre ni teléfono del cliente (`A8`), sanitiza `https:` y solo dígitos en `wa.me`, aplica `M-01` (un fallo en refresco secundario post-201 no marca error) y `M-02` (`409 SLOT_UNAVAILABLE` vuelve al Paso 3 y refresca disponibilidad).

---

## 7. Issues prioritarios (Top 5)

1. **[F1 · P0] Error en `/api/availability` deja slots obsoletos clicables** — `setSlots([])` al iniciar carga y en `.catch()`; añadir botón `"Reintentar"`. *(Comando sugerido: `/impeccable harden`)*
2. **[F2, F3 · P1] Bugs reales de cascada Tailwind v4 sin `tailwind-merge` en tarjetas activas y CTA principal** — resolver con clases mutuamente excluyentes según `active` y variantes/props limpias en `Button.tsx` (o `tailwind-merge` si se aprueba dependencia). *(Comando sugerido: `/impeccable polish`)*
3. **[F4, F5 · P1] `crypto.randomUUID()` fuera de `try/finally` y rotación de `Idempotency-Key` en reintentos** — mover generación dentro de `try` con fallback `crypto.getRandomValues` (UUID v4) y persistir clave en `useRef` por `(barberId, serviceIds, startsAt)`. *(Comando sugerido: `/impeccable harden`)*
4. **[F6, F7, F8 · P1] Peticiones prematuras en Paso 2, límite silencioso de 6 servicios y precio/duración truncados** — consultar disponibilidad solo cuando `step === 3` con `AbortController`, mostrar `X/6 selec.` + `aria-disabled` + aviso, y eliminar `h-4 truncate` preservando precio/duración con `shrink-0 tabular-nums`. *(Comandos sugeridos: `/impeccable clarify`, `/impeccable harden`)*
5. **[F9, F10, F11, F12, F15 · P1] Sobrecarga y teclado en Paso 3, foco roto, bug `shiftWeek` y contraste WCAG** — compactar fechas/horarios en Paso 3, unificar `radiogroup` con roving `tabIndex`/flechas, enfocar `<h2>`/`<Alert>` + `scrollTo(0)`, corregir `shiftWeek(-7)` y elevar contrastes `<4.5:1` / `<3:1`. *(Comandos sugeridos: `/impeccable distill`, `/impeccable layout`, `/impeccable audit`)*

---

## 8. Evidencia técnica de Assessment B

### 8.1 Cascada CSS verificada en `dist/client/assets/index-DYhPiprR.css`

Bundle compilado `45 s` después de `Booking.tsx` (`mtime 2026-12-25T18:41:00.547Z` vs `18:40:15.183Z`). Sin `tailwind-merge`, en `@layer utilities` **gana la última regla**:

| Hallazgo | Regla deseada (índice en CSS) | Regla que gana (índice en CSS) | Efecto real en pantalla |
|---|---|---|---|
| **F2 (B1)** | `.border-brand-blue` (`idx 22165`) | `.border-brand-border` (`idx 22412`) | Tarjeta activa **nunca** muestra borde azul. |
| **F2 (B1)** | `.bg-brand-blue\/\[0\.06\]` (`idx 24313`) | `.bg-brand-white` (`idx 25496`) | Tarjeta activa **nunca** muestra fondo azulado. |
| **F2 (B1)** | `.hover\:border-brand-blue:hover` (`idx 38394`) | `.hover\:border-brand-ink\/25:hover` (`idx 38542`) | En hover gana `#0b0d1240` en vez de azul. |
| **F3 (B2)** | `.justify-between` (`idx 18366`) | `.justify-center` (`idx 18413`) | CTA fijo centrado, no `space-between`. |
| **F3 (B2)** | `.font-extrabold` (`idx 30169`) | `.font-semibold` (`idx 30460`) | CTA fijo peso `600`, no `800`. |
| **F3 (B2)** | `.shadow-\[var\(--shadow-cta\)\]` (`idx 33896`) | `.shadow-xs` (`idx 34602`) | CTA fijo pierde el glow `--shadow-cta`. (`disabled:shadow-none` en `idx 41499` sí gana al deshabilitar.) |
| **F22 (B3)** | `.px-2` (`idx 27125`), `.py-1` (`idx 27460`) | `.px-3` (`idx 27222`), `.py-1\.5` (`idx 27495`) | En `‹`/`›`, `px-2 py-1` es código muerto; tamaño real `~32×34 px`. |

### 8.2 Ratios de contraste WCAG calculados (Node.js)

| Combinación | Foreground efectivo | Background efectivo | Ratio | Veredicto |
|---|---|---|---|---|
| `brand-ink/60` sobre `white` | `#6d6e71` | `#ffffff` | **5.10:1** | AA |
| `brand-ink/60` sobre `surface` | `#6a6c70` | `#f8fafc` | **5.03:1** | AA |
| `brand-ink/60` sobre `blue/06` (`white`) | `#676970` | `#f1f4fd` | **4.98:1** | AA |
| `brand-ink/65` sobre `white` / `surface` / `blue/06` | `#606265`/`#5e6064`/`#5c5e64` | `#fff`/`#f8fafc`/`#f1f4fd` | **6.12 / 6.02 / 5.89:1** | AA |
| `brand-ink/70` sobre `white` / `surface` | `#545659` / `#525458` | `#fff` / `#f8fafc` | **7.36 / 7.25:1** | AA |
| `brand-ink/75` sobre `surface` | `#46484d` | `#f8fafc` | **8.75:1** | AA |
| `brand-border` (texto `"—"`) sobre `surface` | `#e2e8f0` | `#f8fafc` | **1.18:1** | **FAIL `<4.5:1`** (`F15`) |
| `brand-border` (borde `SelectionCheck`) sobre `white` | `#e2e8f0` | `#ffffff` | **1.23:1** | **FAIL `<3:1`** (`F15`) |
| `brand-border` (borde `SelectionCheck`) sobre `blue/06` | `#e2e8f0` | `#f1f4fd` | **1.12:1** | **FAIL `<3:1`** (`F15`) |
| `brand-border` (barra paso inactiva) sobre `surface` | `#e2e8f0` | `#f8fafc` | **1.18:1** | **FAIL `<3:1`** (`F15`) |
| `brand-ink/25` (hover border) sobre `white` | `#c2c3c4` | `#ffffff` | **1.77:1** | **FAIL `<3:1`** (`F15`) |
| `white` sobre `brand-blue` | `#ffffff` | `#1d4ed8` | **6.70:1** | AA |
| `white` sobre `brand-blue-dark` | `#ffffff` | `#1e3a8a` | **10.36:1** | AA |
| `white` sobre `brand-ink` | `#ffffff` | `#0b0d12` | **19.43:1** | AA |
| `white/70` sobre `brand-ink` (Paso 4) | `#b6b6b8` | `#0b0d12` | **9.60:1** | AA |
| `white` sobre `white/15` en `brand-blue` (`wa.me`) | `#ffffff` | `#3f69de` | **4.90:1** | AA |
| `brand-blue` sobre `white` / `surface` / `blue/06` | `#1d4ed8` | `#fff`/`#f8fafc`/`#f1f4fd` | **6.70 / 6.41 / 6.09:1** | AA |
| `brand-blue` sobre `blue/10` (`white`) | `#1d4ed8` | `#e8edfb` | **5.72:1** | AA |
| `brand-blue-dark` sobre `blue/10` (`Badge`) | `#1e3a8a` | `#e8edfb` | **8.85:1** | AA |
| `brand-blue-dark` sobre `blue/05` (`Alert success`) | `#1e3a8a` | `#f4f6fd` | **9.59:1** | AA |
| `brand-red-dark` sobre `red/05` (`Alert error`) | `#b91c1c` | `#fdf4f4` | **5.98:1** | AA |
| `brand-red` icono (`MapPin`) sobre `surface` | `#dc2626` | `#f8fafc` | **4.62:1** | AA |
| `white` sobre `blue` @ `disabled:opacity-55` | `#ffffff` | `#839eea` | **2.61:1** | Exento WCAG (`disabled`), baja legibilidad UX |
| `ink` sobre `white` @ `disabled:opacity-55` | `#797a7d` | `#ffffff` | **4.29:1** | Exento WCAG (`disabled`) |

### 8.3 Pesos de retratos en `client/public/images/barbers/`

| Archivo | Tamaño exacto | Uso |
|---|---|---|
| `barbero-1.jpg` | `502,990 B` (~491 KB) | Avatar `44–96 px` (`size-11` / `size-20` / `size-24`) |
| `barbero-2.jpg` | `485,814 B` (~474 KB) | Avatar `44–96 px` |
| `barbero-3.jpg` | `493,108 B` (~482 KB) | Avatar `44–96 px` |
| **Total** | **`1,481,912 B` (~1,41 MiB)** | Sin `srcSet`, sin WebP, `loading="lazy"` incluso above-the-fold |

### 8.4 Cálculos de ancho en `360 px` (`328 px` útiles tras `px-4`)

- **Cabecera Paso 3 (`Booking.tsx:755-792`):** `monthLabel` (~82–90 px) + `gap-3` (12) + `Calendar` (14) + `gap-1.5` (6) + `<input type="date">` (~125–145) + `gap-2` (8) + `‹` (32) + `gap-2` (8) + `›` (32) = **`~319–347 px`** → riesgo real de desborde/compresión.
- **Tarjeta de servicio Paso 2 (`Booking.tsx:703-725`):** `p-4` (32) + `SelectionCheck` (24) + `ServiceIcon` (44) + 3×`gap-3` (36) + precio (~62) = `198 px` → solo **`~130 px`** para el título uppercase `text-base font-extrabold`.
- **Ticket confirmado (`Booking.tsx:393`):** `grid-cols-2` deja **`~134 px`/columna** para `confirmed.serviceName` concatenado hasta 6 servicios (`" + "`).
- **Tira horizontal de días:** `7 × 56 px + 6 × 8 px = 440 px` dentro de `overflow-x-auto` (`-mx-4 px-4`) → no desborda el `<body>`, pero se recorta sin pista visual de scroll.
- **Barra fija inferior:** altura sin `safe-area` ≈ `1 + 10 + 16 + 8 + 56 + 16 = 107 px` (`pb-40` = `160 px` la cubre, dejando `53 px`, pero falta `env(safe-area-inset-bottom)`).
- **`TopBar` vs `min-h` del ticket:** `TopBar` mide `63 px` (`h-14` 56 + `.barber-stripe` 6 + borde 1), no `60 px` (`3.75rem`).

---

## 9. Persona Red Flags

- **Jordan (Confused First-Timer):** no entiende qué diferencia a `"Barbero 01"` / `"Agenda disponible"` (`F19`); no ve qué pasos vienen después de `"Paso 1/4"` (`F24`); el 7.º servicio falla mudo (`F8`); en Paso 3 ve 10 controles de fecha y ~35 horas sin pista de cupo ni CTA en vacío (`F11, F13`); en Paso 4 no sabe si paga en el local ni dónde queda (`F16`); tras confirmar ve `wa.me` o ningún canal de ayuda (`F19, F20`).
- **Sam (Accessibility-Dependent User):** tabula por 30+ botones horarios sin flechas ni roving `tabIndex` y con `MAÑANA`/`TARDE` como dos `radiogroup` separados (`F9`); pierde el foco al avanzar sin `aria-live` de slots/total ni anuncio de `409` (`F10`); `focus-visible` ausente en controles custom (`F22`); contrastes fallidos en `"—"` (`1.18:1`), `SelectionCheck` (`1.23:1`) y barra inactiva (`1.18:1`) (`F15`); estado activo solo por color en Paso 3 (`F25`); `target="_blank"` sin aviso SR (`F34`).
- **Casey (Distracted Mobile User — `360 px`, una mano, 3G):** descarga `1,48 MB` en 3 fotos (`F14`) con 13 animaciones infinitas (`F18`); pierde borrador al cambiar app o pestaña `"Mis citas"` (`F17`); riesgo de tocar slot obsoleto tras error 3G (`F1`); `‹`/`›` (`~32×34 px`) y `date` (`~26–30 px`) bajos (`F22`); `footerHint` corta el precio (`F7`); sin `safe-area-inset-bottom` (`F23`); `<details>` móvil no se cierra al navegar (`F28`).
- **Riley (Deliberate Stress Tester):** `2026-12-06` → chip `12 dic` → `‹` deja `date` fuera de la tira `1–7 dic` (`F12`); fallo de red deja slots viejos clicables (`F1`); respuesta perdida tras `201` provoca falso `409` (`F5`); HTTP LAN congela `"Reservando..."` (`F4`); 7.º servicio mudo (`F8`); toggles rápidos lanzan ráfaga de requests (`F6`); `404` en Paso 4 deja CTA activo (`F13`); `"Agendar otra cita"` hereda servicios previos (`F21`).
- **Alex (Impatient Power User):** sin flechas en slots (`F9`), `.stagger-list` retrasa `555 ms` (`F24`), sin `"Más próximo"` / `"Repetir última cita"`, y corregir barbero desde Paso 4 exige 3 clics en `←` (`F16`).
- **Andrés (derivada de `PRODUCT.md` — cliente local sin email, con prisa):** en Paso 4 no ve hora de término (`10:30 – 11:15`), dirección ni `"Pago en el local"` (`F16`); la nota de 4 h se trunca (`F7, F16`) y falta en el ticket (`F20`); ve `wa.me` o se queda sin WhatsApp ni `.ics` (`F19, F20`).
- **Luis (derivada de `PRODUCT.md` — cliente de combo múltiple, 2–6 servicios):** `truncate` corta justo el **precio** en Paso 2 y la **duración** en Paso 3 (`F7`); límite de 6 invisible (`F8`); cada ajuste en Paso 2 dispara peticiones innecesarias (`F6`); si el combo no cabe, no hay `"Ver día siguiente"` ni `"Quitar un servicio"` (`F13`); `"Agendar otra cita"` preselecciona su combo previo (`F21`).

---

## 10. Preguntas provocadoras para diseño futuro

1. ¿Por qué exigir un wizard de 4 pantallas en cada visita si un cliente suele repetir su corte con su barbero? Un atajo `"Repetir mi última cita"` bajaría de 4 pantallas a 2 toques.
2. ¿Todos eligen barbero antes de saber quién está libre hoy? En una barbería de 3 sillas, mostrar el próximo hueco real (o `"Primero disponible"`) resuelve *"quiero cortarme hoy antes de las 5"*.
3. Si quitamos los íconos cayendo y `"Barbero 01"`, ¿qué detalle real de *esta* barbería ocuparía su lugar? Especialidad breve, fotos ligeras reales, hora exacta de salida (`10:30 – 11:15`), `"Pago en el local"` y código `#A3F9`.
4. Con `VITE_WHATSAPP_PHONE` aún pendiente, ¿no debería el ticket ser autosuficiente desde el día 1 con `"Copiar resumen"` y `.ics`?
5. ¿Cómo bajar ~35 horarios en `360 px` a ≤4 opciones inmediatas? Destacar los 4 horarios más próximos y agrupar el resto en bloques de 2 h.

---

## 11. Todos los hallazgos (`F1`–`F34`)

| ID | P | H | Origen | Where | What | Fix |
|----|---|---|--------|-------|------|-----|
| F1 | P0 | H9, H5 | A | `Booking.tsx:154-184` | Error en `/api/availability` no limpia `slots`: quedan horarios obsoletos clicables bajo el `<Alert>`. | `setSlots([])` al iniciar carga y en `.catch()`; usar `errorMessage()` y añadir `"Reintentar"`. |
| F2 | P1 | H1, H4 | B | `Booking.tsx:44-47,615,703` | Cascada Tailwind v4 sin `tailwind-merge`: `.border-brand-border`, `.bg-brand-white` y `.hover:border-brand-ink/25` ganan siempre sobre las clases activas azules. | Usar clases mutuamente excluyentes según `active`. |
| F3 | P1 | H4, H8 | B | `Booking.tsx:1026` + `Button.tsx:17,43` | Cascada Tailwind v4: `Button` pisa `justify-between` → `justify-center`, `font-extrabold` → `font-semibold` y `--shadow-cta` → `shadow-xs`. | Evitar overrides conflictivos en `Button` (variantes/props o condicionales). |
| F4 | P1 | H1, H9 | A | `Booking.tsx:270-280` | `crypto.randomUUID()` tras `setBusy(true)` fuera de `try/finally` congela `"Reservando..."` en HTTP sin TLS. | Mover dentro de `try` con fallback UUID v4 vía `crypto.getRandomValues`. |
| F5 | P1 | H9, H5 | A | `Booking.tsx:277-318` | Cada reintento genera nueva `Idempotency-Key`; si el `201` se perdió en 3G, causa falso `409 SLOT_UNAVAILABLE`. | Persistir clave en `useRef` por `(barberId, serviceIds, startsAt)` y rotar tras `201`, error `4xx`/`409` o cambio. |
| F6 | P1 | H8, H6 | A+B | `Booking.tsx:154-184` | `useEffect` de disponibilidad no comprueba `step === 3`: dispara `GET /api/availability` en cada toggle del Paso 2 (riesgo `429`). | Ejecutar solo con `step === 3` y cancelar con `AbortController`. |
| F7 | P1 | H6, H8 | A+B | `Booking.tsx:538-540,1016` | `truncate` + `h-4` fija ocultan el precio total en Paso 2 y la duración en Paso 3 en `360 px`. | `flex justify-between gap-2` sin `h-4`, precio y duración con `shrink-0 tabular-nums`. |
| F8 | P1 | H5, H1 | A+B | `Booking.tsx:221-223,680` | Tope de 6 servicios ignora clics en silencio; falta `/6`, `aria-disabled` y aviso. | Mostrar `X/6 selec.`, `aria-disabled` en los restantes y mensaje inline al llegar a 6. |
| F9 | P1 | H1, H4, H7 | A+B | `Booking.tsx:600-648,798-827,863-883` | `role="radiogroup"` sin roving `tabIndex` ni flechas; `MAÑANA`/`TARDE` separados como dos grupos distintos. | Unificar `radiogroup` horario y añadir roving `tabIndex` + flechas (o `<fieldset>` + radios nativos). |
| F10 | P1 | H1, H3, H9 | A+B | `Booking.tsx:262-268,293-330` | Sin foco al `<h2>` al cambiar paso, sin `scrollTo(0)` en `409`/`confirmed`/`startOver`, sin `aria-live` para conteo de slots/total. | Enfocar `<h2>`/`<Alert>` y `scrollTo(0)` en todo cambio de paso; añadir `aria-live="polite"`. |
| F11 | P1 | H6, H8 | A+B | `Booking.tsx:755-885` | Sobrecarga en Paso 3 (10 controles de fecha + ~35 horas sin pista de cupo); cabecera `monthLabel + date + ‹ ›` suma ~319–347 px en `328 px` útiles. | Ocultar `input[type="date"]` tras `"Otra fecha"`, añadir pista de scroll lateral y destacar 4 horas `"Más próximas"` / tramos de 2 h. |
| F12 | P1 | H3, H5 | A | `Booking.tsx:237-250` | `shiftWeek(-7)` con `candidate < today` hace `return` sin reajustar `date`, dejando el chip seleccionado fuera de la tira visible. | Calcular `nextStart`, actualizar `windowStart` y reajustar `date` si queda fuera de `[nextStart, nextStart+6]`. |
| F13 | P1 | H9, H10 | A+B | `Booking.tsx:139,173,593,685,843` | Estados vacíos/error sin CTA de recuperación; `404` en Paso 4 deja `"Confirmar cita"` activo sin recargar catálogo. | Añadir `Reintentar`, `Ver día siguiente`, `Ir a Hoy`, `Quitar servicio`; ante `404`, recargar catálogo y volver a Paso 1/2. |
| F14 | P1 | H5, H1 | A | `BarberAvatar.tsx:4-8,78-86` | 3 retratos JPG pesan `1,481,912 B` (~1,41 MiB) para avatares de 44–96 px con `loading="lazy"`. | Exportar versiones `256–320 px` (~15–25 KB), añadir `width`/`height` y `loading="eager"` en Paso 1. |
| F15 | P1 | H4 | B | `Booking.tsx:56,516-525,966-996` | Contraste WCAG fallido: `"—"` en `<aside>` **1.18:1**, borde `SelectionCheck` **1.23:1**/**1.12:1**, barra inactiva **1.18:1** y hover border **1.77:1**. | Usar `text-brand-ink/60` en `"—"` y tokens con contraste ≥3:1 para bordes/barras de controles UI. |
| F16 | P2 | H2, H6 | A | `Booking.tsx:531,889-946,1016` | Paso 4 omite hora de fin (`10:30 – 11:15`), dirección, `"Pago en el local"`, aviso 4 h sin truncar y `Cambiar` en móvil. | Mostrar rango horario, dirección, línea legible de pago/cancelación y enlaces `Cambiar` por fila. |
| F17 | P2 | H6, H3 | A | `Booking.tsx:106-119` + `App.tsx:397-405` | Borrador y confirmación viven en `useState` local; recargar o cambiar a `"Mis citas"` los borra. | Persistir borrador no sensible en `sessionStorage` (validado contra catálogo) o elevar estado en `App.tsx`. |
| F18 | P2 | H8, H2 | A+B | `App.tsx:69-82` + `styles.css:149-155,237-479` | 13 animaciones infinitas simultáneas con `will-change` + 2 `backdrop-blur`; `.skeleton-shimmer` anima `background-position` (no compositada) y hardcodea hexes. | Retirar `barber-fall-item` en reserva, fijar `.barber-stripe`/CTA, y usar shimmer por `opacity`/`transform` con tokens. |
| F19 | P2 | H2, H4 | A | `Booking.tsx:63-85,435,640-643` | Copy de relleno `"Barbero 01"` / `"Agenda disponible"`, chip técnico `wa.me` y mapeo frágil de `ServiceIcon`. | Quitar relleno hasta tener datos reales, eliminar chip `wa.me`, cubrir `navaja`/`máquina`/`combo` en `ServiceIcon`. |
| F20 | P2 | H1, H3, H10 | A | `Booking.tsx:332-441`, `.env.example` | `.env.example` no documenta `VITE_SHOP_*`/`VITE_WHATSAPP_*`; sin teléfono desaparece toda ayuda/WhatsApp; ticket sin código corto, 4 h, copiar ni `.ics`. | Documentar env vars y añadir referencia corta, línea 4 h, `"Copiar resumen"` y descarga `.ics` nativa. |
| F21 | P2 | H4, H5 | A | `Booking.tsx:325-330` | `startOver()` conserva `serviceIds`, `date`, `windowStart` y scroll previos (rompe *"sin preselección inicial"*). | Resetear `serviceIds([])`, `date(today)`, `windowStart(today)` y reutilizar `goToStep(1)`. |
| F22 | P2 | H4, H1 | A+B | `Booking.tsx:425-452,503-557,651-662,764-876` + `App.tsx:127-146,201` | Targets `<44 px`: `‹`/`›` (`px-2 py-1` muerto → `~32×34 px`), `date` input (`~26–30 px`), `←`/`Cambiar` (`40 px`), logout móvil (`34 px`); falta `focus-visible:outline-*` explícito. | Garantizar `min-h-11 min-w-11` y `focus-visible:outline-2 focus-visible:outline-offset-2` contrastante sobre activos azules. |
| F23 | P2 | H4, H8 | A+B | `Booking.tsx:477,945-1033` | Barra inferior `max-w-xl` desalineada bajo `<main max-w-5xl>`, triple resumen en `lg:` y sin `env(safe-area-inset-bottom)`. | Mover CTA dentro del `<aside>` en `lg:` y usar `pb-[max(1rem,env(safe-area-inset-bottom))]` en móvil. |
| F24 | P2 | H6, H8 | A+B | `styles.css:369-409` + `Booking.tsx:503-525,860` | `.stagger-list` acumula `555 ms` en 8+ slots; duraciones desalineadas vs guía (`220/380/160 ms`); progreso sin nombres visibles de paso. | Limitar stagger en slots (≤180 ms o quitarlo), ajustar duraciones y mostrar `"Paso X/4 · [Nombre]"`. |
| F25 | P2 | H1, H4 | A | `Booking.tsx:133,809-824,870-878` | Preselección silenciosa del barbero 1; en Paso 3, día y hora activos se diferencian solo por color. | Dejar `barberId` vacío (o marcar `"Preseleccionado"`) y añadir ring doble / micro-check al estado activo. |
| F26 | P2 | H4, H8 | B | `Booking.tsx:393,703-725,920-998` | En `360 px`, tarjetas de servicio dejan `~130 px` para nombre uppercase; ticket `grid-cols-2` deja `~134 px`/col; `<dl>` sin `shrink-0` en `<dt>` ni `min-w-0 break-words` en `<dd>`. | Pasar a 1 col en combos largos, dar más ancho al título en Paso 2 y añadir `shrink-0`/`min-w-0 break-words`. |
| F27 | P2 | H5 | A+B | `Booking.tsx:103-104,482,590` + `booking.ts:41` | `today`/`maxDate` congelados tras medianoche; `"30 días"` y `"4 h"` hardcodeados frente a `server/shared/config.ts`. | Recalcular `today` en `visibilitychange` y exponer horizonte/ventana desde config o API pública. |
| F28 | P2 | H3 | A+B | `App.tsx:153-199` | Menú móvil `<details>` no se cierra al pulsar `"Reservar cita"` o `"Mis citas"`. | Cerrar el `<details>` vía `ref.current.open = false` al navegar. |
| F29 | P3 | H4 | A+B | `Booking.tsx:362,757,921,985,1016` | `capitalize` produce `"De"` en Paso 4/`<aside>` vs `first-letter:uppercase` en ticket/`footerHint`; `visibleDays[0]?.monthLabel` muestra un solo mes al cruzar mes. | Usar `first-letter:uppercase` en todas las fechas y `"DIC / ENE"` cuando cambie el mes. |
| F30 | P3 | H4, H8 | A | `Booking.tsx:682-720` + `MyAppointments.tsx` | Paso 2 duplica duración por tarjeta (`"30 min de atención"` + `"30 min"`); `BarberAvatar` alterna `rounded-xl/lg/2xl/full`. | Eliminar duración duplicada y unificar radio de `BarberAvatar`. |
| F31 | P3 | H4 | B | `Booking.tsx:629,680` + `styles.css:198-204` | `.titular` (`italic uppercase leading-none`) + `truncate` recorta trazos inclinados/tildes; badge de servicios seleccionados omite `tabular-nums`. | Añadir `pr-1` o `leading-tight` donde haya `truncate` y `tabular-nums` en el badge. |
| F32 | P3 | H8 | B | `Booking.tsx:582` | `key={step}` remonta el bloque y resetea `failedSrc` en `BarberAvatar`, reintentando fotos rotas al cambiar paso. | Cachear fallos de `src` fuera del componente o mantener `BarberAvatar` montado. |
| F33 | P3 | H4, H5 | A+B | `Booking.tsx:252-258,346,445,889` | Paso 4 sin fallback defensivo; ternario muerto en `activeStep`; `handleDateInput` ignora fechas fuera de rango en silencio; `min-h-[calc(100vh-3.75rem)]` (60 px) vs `TopBar` (63 px). | Añadir fallback con retorno a Paso 3, limpiar ternario, avisar fecha inválida y ajustar a `3.9375rem` (o `flex-1`). |
| F34 | P3 | H10, H4 | A+B | `Booking.tsx:406-435,503-525,628-636` + `client/index.html:6` | Ayuda solo en Paso 1; `target="_blank"` sin aviso SR; `<li aria-current="step">` vacíos sin texto asociado; `<title>Barberia</title>` sin tilde ni `VITE_SHOP_NAME`. | Replicar ayuda discreta en Pasos 3–4, añadir `(se abre en una nueva pestaña)` en `sr-only`, etiquetar pasos y actualizar `<title>`. |

---

## 12. Falsos positivos descartados y verificaciones limpias

- **Race condition `SLOT_UNAVAILABLE` borrado por `setNotice(null)` (`Booking.tsx:154-184,310-318`):** **Descartado.** Al recibir `409`, solo cambian `notice`, `selected`, `step` y `slots`; ninguna dependencia del `useEffect` de disponibilidad (`[barberId, serviceIdsKey, date]`) cambia, por lo que el aviso se preserva.
- **CSP / estilos inline / fuentes externas / paleta:** `0` ocurrencias de `style=`, `<style>`, Google Fonts/CDNs ni `orange`/`amber`. `barber-stripe` solo aparece en `TopBar` y ticket confirmado.
- **SSR / Vitest:** `window.scrollTo` protegido con `typeof window !== "undefined"`; `crypto.randomUUID()` solo dentro del handler asíncrono `reserve()`.
- **Jerarquía de encabezados:** `<h1>` (`TopBar`) → `<h2>` (pasos/confirmación) → `<h3>` (`MAÑANA`/`TARDE`/`Tu reserva`). Sin saltos.
- **`prefers-reduced-motion: reduce`:** presente en `client/src/styles.css:528-570` y en `dist/client/assets/index-DYhPiprR.css`.
- **`text-brand-ink/60`:** pasa WCAG AA incluso sobre `blue/06` (`4.98:1`).
- **Tests existentes:** `npx vitest run client/src/booking.test.ts client/src/App.test.tsx` → **2 archivos, 13 tests en verde**. No existe `client/src/views/Booking.test.tsx` (oportunidad para añadir tests SSR/unitarios al corregir).

---

## 13. Run Notes (límites de entorno)

- `impeccable context` y `impeccable detect --json` fallaron (código `1`): motor `0.1.56` no verificable/no instalado y sin permisos de red ni escritura en `C:\Users\jhonn\.impeccable\bin\0.1.56`. No se reintentó en bucle.
- `critique-storage slug/write/trend`: omitido por la misma causa.
- Inspección visual en navegador real / overlay `detect.js`: no disponible por falta de acceso a red/puertos desde subagente, aislamiento de servidores locales en Windows, requisito de sesión `CLIENT` + PostgreSQL real y política CSP `script-src 'self'; style-src 'self'`.
- Para habilitar el motor CLI y el historial de tendencias en una próxima sesión, correr en una terminal con red: `.\.gemini\skills\impeccable\scripts\impeccable.cmd engine-probe`.

---

## 14. Decisiones pendientes para la próxima sesión

Antes de empezar a editar, responder estas 4 decisiones:

1. **Alcance inicial:**
   - **A)** Solo bloqueantes y bugs reales (`F1`–`F5`, `F12`, `F15`).
   - **B)** Top mejoras de UX + bugs (`A` + `F6`–`F11`, `F13`, `F14`, `F16`).
   - **C)** Barrido completo (`F1`–`F34`, incluyendo `F18`, `F20` y detalles P3).
2. **Estilo visual de fondo (`AmbientBackdrop` y `.cta-shine`, `F18`):**
   - **A)** Sobrio según `docs/UI_DESIGN_MOTION_SKILL.md` (sin íconos cayendo ni destellos infinitos; cinta animada solo en ticket confirmado).
   - **B)** Lúdico reducido (menos íconos o solo en login/confirmación).
   - **C)** Mantener tal cual (fuera de alcance).
3. **Simplificación del Paso 3 (~35 horas libres, `F11`):**
   - **A)** 4 horas `"Más próximas"` + desplegable `"Ver más horas"` por bloques de 2 h.
   - **B)** Mantener `MAÑANA` / `TARDE` con sub-bloques de 2 h y ocultar `input[type="date"]` tras `"Otra fecha"`.
   - **C)** Mantener lista plana y corregir solo `360 px`, targets y pista de scroll.
4. **Cascada Tailwind v4 (`F2, F3, F22`):**
   - **A)** Solo clases condicionales mutuamente excluyentes (sin nuevas dependencias, cumpliendo `AGENTS.md §5`).
   - **B)** Justificar y agregar `tailwind-merge` (helper `cn`) para blindar todo `components/ui/`.

### Mapa rápido de comandos `/impeccable` según selección

- **Resiliencia y errores (`F1, F4, F5, F6, F8, F12, F13, F21, F27`):** `/impeccable harden`
- **Claridad y copy (`F7, F8, F16, F19, F20, F29`):** `/impeccable clarify`
- **Reducción de ruido / carga cognitiva (`F11, F18, F24, F30`):** `/impeccable distill`
- **Layout móvil 360 px y escritorio (`F11, F22, F23, F26`):** `/impeccable layout`
- **Accesibilidad, contraste e imágenes (`F9, F10, F14, F15, F22, F25, F34`):** `/impeccable audit`
- **Pulido final de cascada CSS y microdetalles (`F2, F3, F28, F31, F32, F33`):** `/impeccable polish`
