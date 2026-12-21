# Guía de Diseño Visual, UX y Microinteracciones (`UI_DESIGN_MOTION_SKILL`)

> Estándar visual y de movimiento para el frontend de **Barbería** (`client/`).
> Combina criterio de diseño sobrio (**Taste / Impeccable**) con
> microinteracciones físicas y discretas (**estilo Emil Kowalski**) en **CSS
> estático + Tailwind v4**, sin librerías pesadas de animación JS (sin GSAP, sin
> Lenis, sin framer-motion).

## 1. Guardarraíles técnicos no negociables

- **CSP estricta (`server/shared/security.ts`):** `style-src 'self'` y
  `font-src 'self'`.
  - Prohibido emitir atributos `style=` inline en JSX o etiquetas `<style>` en
    `index.html`.
  - Prohibido cargar fuentes externas (Google Fonts, CDNs). Solo tipografía del
    sistema (`--font-sans`).
- **Vitest SSR (`environment: "node"`):** todo componente debe renderizar sin
  errores con `renderToString` sin depender de `window`/`document` durante el
  render inicial.
- **Paleta clásica de barbería (sin naranja ni ámbar):**

| Token Tailwind | Hex | Uso semántico |
|---|---|---|
| `brand-surface` | `#F8FAFC` | Lienzo de fondo y pills secundarias |
| `brand-white` | `#FFFFFF` | Tarjetas principales, inputs y modales |
| `brand-ink` | `#0B0D12` | Tipografía primaria, tarjetas hero oscuras, tab activa |
| `brand-blue` / `brand-blue-dark` | `#1D4ED8` / `#1E3A8A` | Acción principal (CTA), paso activo, estado `CONFIRMED` |
| `brand-red` / `brand-red-dark` | `#DC2626` / `#B91C1C` | Acento de marca, acciones destructivas, `NO_SHOW`/alertas |
| `brand-border` | `#E2E8F0` | Divisores, bordes de tarjetas e inputs |

## 2. Jerarquía tipográfica y de superficies

Evitar el efecto *"todo al mismo nivel de gris"*. Cada vista debe distinguir
visualmente **4 niveles**:

1. **Lienzo (`bg-brand-surface`):** separa físicamente las tarjetas.
2. **Superficie principal (`Card default` / `bg-brand-white` + `border-brand-border`):**
   contiene la tarea activa.
3. **Punto focal (`Card dark` / CTA `brand-blue` / precio destacado):** un único
   elemento dominante por pantalla (ej. tarjeta hero de barbero/cita, recaudación
   estimada o CTA principal `Confirmar cita` / `Enviar resumen por WhatsApp`).
4. **Metadatos secundarios (`text-brand-ink/70` o `text-xs`):** ayudas,
   duraciones, fechas de apoyo y registros históricos (ej. citas **Anteriores**
   con menor peso visual que **Próximas**).

Reglas tipográficas:
- **Números tabulares (`tabular-nums`):** obligatorio en precios USD, horarios
  (`09:30 – 10:00`), duraciones (`30 min`), contadores y KPIs.
- **Títulos y nombres largos:** nunca cortar nombres de servicios con `truncate`
  si pueden superar una línea en 360 px; usar `line-clamp-2 leading-snug`.
- **Motivo de marca:** cinta diagonal `.barber-stripe` (azul/blanco/rojo en CSS
  puro) reservada para cabecera global, tarjetas hero y confirmación — nunca
  abusar de ella en cada tarjeta secundaria.

## 3. Reglas de movimiento (CSS puro, estilo Emil Kowalski)

- **Solo propiedades compositadas:** animar exclusivamente `transform` y
  `opacity` (más transiciones de color/borde en hover/focus). Nunca animar
  `height`, `width`, `top`, `left` ni `margin`.
- **Duraciones cortas y naturales:**
  - Feedback táctil (`tactile-press`, `selectable-tile`): `130ms–150ms`,
    `cubic-bezier(0.22, 1, 0.36, 1)` y `active:scale-[0.98]`.
  - Entrada de pasos del wizard / pestañas (`.motion-step`): `190ms`,
    `translateY(6px)` → `0` + `opacity: 0 → 1`.
  - Apertura de `<dialog>` (`.dialog-surface[open]`): `180ms`,
    `translateY(8px) scale(0.98)` → `1` + backdrop con `backdrop-filter: blur(2px)`.
  - Confirmación de cita (`.motion-pop`): `220ms`, `scale(0.92)` → `1`.
- **Skeleton loaders discretos (`<Skeleton />` + `.skeleton-shimmer`):**
  - Preferir esqueletos con la silueta real del contenido (horarios, KPIs,
    tarjetas de agenda/citas) en lugar de spinners centrados en pantallas vacías.
  - Los elementos `<Skeleton />` son decorativos (`aria-hidden="true"`) dentro de
    un contenedor padre único con `role="status"` y texto `sr-only`.
- **Accesibilidad obligatoria (`prefers-reduced-motion: reduce`):**
  - Todo `@keyframes`, transición, `transform` de hover/active y shimmer debe
    desactivarse bajo `@media (prefers-reduced-motion: reduce)` en
    `client/src/styles.css`.

## 4. Densidad móvil (360 px) y estados vacíos útiles

- **Cero desbordamiento horizontal en 360 px:** probar cabeceras, grids de días
  (`grid-cols-7`), slots (`grid-cols-3`) y barras de pestañas sin scroll lateral
  involuntario.
- **Cabecera compacta en móvil:** en `<640px` (`sm:`), evitar saludos largos o
  múltiples filas en el header; concentrar nombre/rol y cierre de sesión en un
  menú compacto nativo (`<details>`).
- **Contexto persistente en flujos multipaso:** en los pasos 2, 3 y 4 del
  wizard, mantener visible una barra resumen compacta de barbero/servicio con
  acceso rápido `Cambiar`.
- **Estados vacíos accionables:** nunca mostrar solo una frase seca; acompañar
  con una breve orientación y una acción directa (ej. `Ir a Hoy`, `Ver día
  siguiente` o `Ver todas las citas`).
- **Jerarquía de pestañas en móvil:** cuando un panel supera 4 pestañas,
  agruparlas visualmente por frecuencia de uso (**Operación diaria** vs.
  **Configuración**).

## 5. Checklist rápida antes de cerrar cambios de UI

- [ ] Sin `style=` inline, sin `<style>`, sin fuentes externas ni `orange`/`amber`.
- [ ] `tabular-nums` en precios, horas y métricas; `line-clamp-2` en nombres de servicio.
- [ ] `@media (prefers-reduced-motion: reduce)` presente en el CSS compilado.
- [ ] `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test` (SSR) y `npm run build` en verde.
