# Registros de Decisión de Arquitectura (ADR)

Cada ADR documenta **una** decisión importante: su contexto, la decisión, las
alternativas y sus consecuencias. Son documentos versionados en Git y no se
reescriben: si una decisión cambia, se crea un nuevo ADR que **reemplaza**
(supersede) al anterior.

## Índice

| ID | Título | Estado |
|----|--------|--------|
| [0000](0000-plantilla.md) | Plantilla | — |
| [0001](0001-arquitectura-monolito-modular.md) | Arquitectura: monolito modular | Aceptado |
| [0002](0002-concurrencia-reservas.md) | Concurrencia en reservas de citas | Aceptado |
| [0003](0003-autenticacion.md) | Autenticación sin email | Aceptado |
| [0004](0004-hosting.md) | Hosting y operación | Aceptado |
| [0005](0005-serializacion-bloqueos-calendario.md) | Serialización app-level para bloqueos y calendario | Aceptado |
| [0006](0006-mensajeria-whatsapp-recordatorios.md) | Mensajería WhatsApp, enlace directo y recordatorios | Aceptado |

## Cómo crear un ADR

1. Copiar `0000-plantilla.md` a `NNNN-titulo-en-minusculas.md` (siguiente número).
2. Rellenar todas las secciones; marcar estado `Propuesto`.
3. Al aprobarse, cambiar a `Aceptado`.
4. Si reemplaza a otro, indicar en ambos: `Reemplaza a ADR-XXXX` /
   `Reemplazado por ADR-YYYY`.
5. Añadirlo al índice de arriba.

## Estados posibles

- `Propuesto` — en discusión.
- `Aceptado` — decidido y en vigor.
- `Rechazado` — evaluado y descartado.
- `Reemplazado por ADR-YYYY` — sustituido.
