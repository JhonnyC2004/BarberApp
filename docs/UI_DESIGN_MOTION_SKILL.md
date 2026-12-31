# Guía de Diseño Visual, UX y Microinteracciones (`UI_DESIGN_MOTION_SKILL`)

> Estándar visual y de movimiento para el frontend de **Barbería** (`client/`).
> Combina estética **editorial clásica de barbería** (alto contraste en tinta,
> blanco, azul cobalto y rojo clásico) con **micro-coreografías GSAP**
> (`gsap` + `@gsap/react` vía `client/src/motion.ts`) para el flujo del cliente
> y transiciones CSS compositadas para respuesta táctil inmediata.

## 1. Guardarraíles técnicos no negociables

- **CSP estricta (`server/shared/security.ts`):** `style-src 'self'` y
  `font-src 'self'`.
  - Prohibido emitir atributos `style=` inline en JSX o etiquetas `<style>` en
    `index.html`.
  - Prohibido cargar fuentes externas (Google Fonts, CDNs) ni sustituir la
    tipografía original del sistema (`--font-sans`).
  - Componentes **shadcn/ui** (`radix-nova`) ubicados en
    `client/src/components/ui/shadcn/` con tokens semánticos mapeados en `:root`
    a la paleta clásica de barbería.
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

## 3. Reglas de movimiento (GSAP coreografiado + CSS táctil)

- **Arquitectura híbrida:**
  - **GSAP (`gsap` + `@gsap/react`)** centralizado en `client/src/motion.ts`
    (`useEditorialMotion`) para coreografías de entrada, transiciones
    direccionales entre pasos del wizard, pulso de totales, ticket de
    confirmación y cambio de pestañas en `Mis citas`.
  - **Lenis (`lenis`)** integrado en `client/src/motion.ts` (`useSmoothScroll`,
    CSS estático `lenis/dist/lenis.css` en `client/src/main.tsx`) sincronizado
    al ticker de GSAP con `lerp: 0.14`, `smoothWheel: true`, `syncTouch: false`
    (preserva el scroll táctil nativo en móviles), desactivación automática bajo
    `prefers-reduced-motion: reduce` y exclusión de `<dialog open>` y zonas
    `[data-lenis-prevent]`.
  - **CSS compositado (`client/src/styles.css`)** para feedback táctil inmediato
    en hover/active (`tactile-press`, `selectable-tile`), `dialog` nativo,
    `.barber-stripe` y vistas administrativas/barbero.
- **Guardarraíles obligatorios de GSAP:**
  - **Scope estricto:** siempre pasar `scope` (`RefObject`) a `useEditorialMotion`
    / `useGSAP`; nunca animar selectores globales sin scope.
  - **Solo propiedades compositadas numéricas:** animar exclusivamente `x`, `y`,
    `scale`, `scaleX`, `scaleY`, `rotation` y `opacity`. Nunca animar `width`,
    `height`, `top`, `left` ni `margin`.
  - **Compatibilidad CSP (`style-src 'self'`):** limpiar tweens únicamente con
    `clearProps: "transform,opacity"` (`CSP_SAFE_CLEAR_PROPS`, usa
    `style.removeProperty`). **Prohibido** usar `clearProps: "all"` o `true`,
    ya que escriben `style.cssText`.
  - **Compatibilidad Vitest SSR (`environment: "node"`):** nunca ejecutar
    `gsap.*` durante el render; registrar plugins bajo `typeof window !== "undefined"`
    y correr animaciones solo dentro de `useEditorialMotion` / `useGSAP`.
  - **Sin retraso en rejillas de horarios (DC-6):** no aplicar stagger por botón
    al cambiar de día en disponibilidad; usar un asentamiento único corto
    (`~160ms`).
- **Curvas y duraciones (filosofía Emil Kowalski, < 300 ms en UI operativa):**
  - Tokens obligatorios en `client/src/styles.css`: `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)` y `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)`. Prohibido `transition: all` y prohibido `ease-in` en entradas UI.
  - Feedback táctil (`tactile-press`, `selectable-tile`): `150ms var(--ease-out)` y `active:scale(0.97)`. Las elevaciones en `:hover` van siempre acotadas con `@media (hover: hover) and (pointer: fine)` para no disparar falsos hover en táctil.
  - **Una sola entrada por contenedor (`Carry`):** en pasos del wizard (`240ms`, direccional avance/retroceso) y cambios de pestaña frecuentes en `Mis citas` (`180ms`), evitar animar padre + stagger de hijos a la vez. Todas las animaciones GSAP usan `overwrite: "auto"` para ser interrumpibles.
  - **Presupuesto de deleite en hitos poco frecuentes:** ticket de confirmación (`BookingConfirmedTicket`) con sello desde `scale(0.88)` (nunca `scale(0)`), pase y acciones disponibles sin bloquear interacción.
  - **Sin saltos de layout (anti-CLS):** botones con cambio de texto en sitio (ej. `Copiar` ↔ `Copiado`) reservan ancho mínimo (`min-w-[6.75rem]`) para no desplazar controles vecinos.
  - Apertura de `<dialog>` (`.dialog-surface[open]`): `200ms var(--ease-out)`, `translateY(6px) scale(0.96)` → `1` + backdrop con `backdrop-filter: blur(2px)`.
- **Skeleton loaders discretos (`<Skeleton />` + `.skeleton-shimmer`):**
  - Preferir esqueletos con la silueta real del contenido (horarios, KPIs,
    tarjetas de agenda/citas) en lugar de spinners centrados en pantallas vacías.
  - Los elementos `<Skeleton />` son decorativos (`aria-hidden="true"`) dentro de
    un contenedor padre único con `role="status"` y texto `sr-only`.
- **Accesibilidad obligatoria (`prefers-reduced-motion: reduce`):**
  - En GSAP: `useEditorialMotion` usa `gsap.matchMedia()` y omite toda
    animación cuando `(prefers-reduced-motion: reduce)` está activo.
  - En CSS: todo `@keyframes`, transición, `transform` de hover/active y shimmer
    se desactiva bajo `@media (prefers-reduced-motion: reduce)` en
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
