# Sistema de diseño

Fuente: `src/renderer/src/styles.css` (tokens de shadcn/ui, base zinc, solo tema oscuro, decisión D10).

## Colores

| Token | Valor | Uso |
|---|---|---|
| `--background` | `oklch(0.141 0.005 285.823)` | Fondo de la app |
| `--foreground` | `oklch(0.985 0 0)` | Texto principal |
| `--card` | `oklch(0.21 0.006 285.885)` | Paneles y tarjetas |
| `--card-foreground` | `oklch(0.985 0 0)` | Texto sobre paneles |
| `--popover` | `oklch(0.21 0.006 285.885)` | Menús flotantes |
| `--primary` | `oklch(0.92 0.004 286.32)` | Acción principal |
| `--primary-foreground` | `oklch(0.21 0.006 285.885)` | Texto sobre acción principal |
| `--secondary` | `oklch(0.274 0.006 286.033)` | Botones secundarios |
| `--muted` | `oklch(0.274 0.006 286.033)` | Fondos atenuados, fila seleccionada |
| `--muted-foreground` | `oklch(0.705 0.015 286.067)` | Texto secundario |
| `--accent` | `oklch(0.274 0.006 286.033)` | Hover |
| `--destructive` | `oklch(0.704 0.191 22.216)` | Descartar, errores |
| `--border` | `oklch(1 0 0 / 10%)` | Bordes |
| `--input` | `oklch(1 0 0 / 15%)` | Borde de campos |
| `--ring` | `oklch(0.552 0.016 285.938)` | Foco |

## Propuesta M1 (no está en las fuentes; requiere aceptación)

Colores de estado que las maquetas necesitan y `styles.css` todavía no declara.

| Token | Valor | Uso |
|---|---|---|
| `--status-new` | `oklch(0.78 0.13 230)` | Candidato nuevo |
| `--status-match` | `oklch(0.80 0.14 155)` | Coincidencia, entidad aprobada, lote cerrado |
| `--status-duplicate` | `oklch(0.82 0.14 75)` | Posible duplicado, lote abierto |
| `--status-locked` | `oklch(0.75 0.10 300)` | Entidad bloqueada |

## Tipografía

- Interfaz: pila del sistema (`ui-sans-serif, system-ui, "Segoe UI", sans-serif`).
- Hangul: `"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`.
- Números y atajos: `ui-monospace, "Cascadia Mono", Consolas, monospace`.
- Escala: 12, 13, 14, 16, 20 px.

## Espaciado

Escala de Tailwind (múltiplos de 4 px).

## Radio

| Token | Valor |
|---|---|
| `--radius` | `0.5rem` |

## Sombras

Ninguna declarada: la jerarquía se arma con `--card` y `--border`.

## Movimiento

Ninguno declarado (`tw-animate-css` disponible). Las maquetas no usan animación.

## Componentes

shadcn/ui en `src/renderer/src/components/ui/`: `button`, `badge`, `input`, `table`.
