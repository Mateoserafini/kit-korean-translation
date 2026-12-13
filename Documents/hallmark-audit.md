# Auditoría Hallmark de la interfaz

Fecha: 2026-12-13. Objetivo: `src/renderer/src` (React + Tailwind 4 + shadcn/ui, Electron, solo tema oscuro, interfaz en español). Pedido del usuario: correr Hallmark con la parte que revisa para detectar lo que se ve "muy hecho" (decisión S4).

Comando: `node .claude/skills/hallmark/scripts/sloplint.mjs src/renderer/src` (y con `--scope app --render`).

## Alcance y límites

- Es una herramienta de escritorio para trabajar, no una página de marketing. Se trató como pantalla de aplicación (`scope app`, género inferido: modern-minimal).
- El nivel `--render` no corrió: el linter no encuentra una página HTML que renderizar desde disco y pide `--url` de un servidor en marcha. La app necesita Electron (`window.api` por preload), así que no hay una URL de navegador fiable; no se montó un entorno aparte. No hubo capturas, por lo tanto los gates juzgados por imagen (jerarquía visual, F17 a F20 y F25) no se evaluaron. Tampoco se usó red ni `TOGETHER_API_KEY`, ni `install-hook.mjs`.
- La revisión "en contexto fresco" (subagente) no estaba disponible para este agente; queda como revisión en línea, hecha sobre el código (lista de abajo).

## Resultado del linter

|         | FAIL | REFLEX | WARN                        |
| ------- | ---- | ------ | --------------------------- |
| Antes   | 6    | 13     | 2                           |
| Después | 0    | 0      | 0 (1 descartado con motivo) |

## Hallazgos por gate

### FAIL (Floor)

| Gate | Dónde                                                                                           | Qué parecía generado                              | Decisión                                                                                                                                               |
| ---- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 10a  | `components/ui/button.tsx:7`                                                                    | `transition-all` heredado de shadcn               | Corregido: `transition-[color,background-color,border-color,box-shadow,opacity]`.                                                                      |
| 19   | `features/batches/BatchDetail.tsx:65`, `BatchesScreen.tsx:170`, `entities/EntityDetail.tsx:120` | Rango de capítulos con guion corto ("caps. 1–25") | Corregido: "caps. 1 a 25".                                                                                                                             |
| 20   | `styles.css:1`                                                                                  | Sin sello Hallmark                                | Corregido: sello de revisión en la línea 1 (sin línea de crítica: no se planificó nada).                                                               |
| 63   | `features/bucle/BuclePanes.tsx:249`                                                             | Flecha pegada a la etiqueta ("Siguiente →")       | Corregido: la tecla es un icono `ArrowRight` (lucide) dentro de `Kbd`, oculto a lectores; el botón se lee "Siguiente". `Kbd` ahora acepta `ReactNode`. |

### REFLEX

| Gate | Dónde                                                                                                                     | Qué parecía generado                              | Decisión                                                                                                                 |
| ---- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| 64   | `BatchDetail.tsx:64`, `BatchesScreen.tsx:169`, `EntityDetail.tsx:119`, `BuclePanes.tsx:91,164`, `BucleScreen.tsx:416,420` | Etiquetas y metadatos en mono (capítulos, tokens) | Corregido: cara del cuerpo con `tabular-nums`. Los `code` de rutas y el `Kbd` siguen en mono porque son código y teclas. |
| 22   | `styles.css:11,13,15,19,23`                                                                                               | `oklch(0.985 0 0)` sin croma en los _foreground_  | Corregido: `oklch(0.985 0.005 286)`, el mismo tono zinc que el resto.                                                    |
| 26b  | toda la app                                                                                                               | Sin estado `:active`                              | Corregido: `active:opacity-80` en `Button`, `active:bg-accent/70` en ítems de Sidebar y de la línea de lotes.            |

### WARN

| Gate | Dónde                   | Decisión                                                                                                                                                                                      |
| ---- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F16  | `styles.css`            | Corregido: `::selection`, `caret-color` y `scrollbar-color` con tokens.                                                                                                                       |
| 49   | `BatchesScreen.tsx:158` | Etiqueta larga en botón sin `nowrap`: descartado en el sello. Es una entrada de la línea de tiempo que parte en dos líneas a propósito; se agregó `flex-wrap` a la fila para que no desborde. |

### Revisión del Floor a mano (el linter no lo cubre)

- 4 (`overflow-x`): faltaba. Corregido en `styles.css` con `overflow-x: clip` en `html` y `body`.
- 7 (movimiento reducido): no había regla. Corregido: bloque `prefers-reduced-motion: reduce` en `styles.css`. La app no tiene animaciones propias; solo transiciones cortas de color.
- 10 (punto medio): `EntityDetail.tsx:73` unía tipo y estado con " · ". Corregido: dos `span` en una fila con `gap`.
- 1 (tokens): sin colores ni `font-family` literales fuera del bloque de tokens (`--font-ko` está en `@theme`). Se mantienen los utilitarios `--status-*`.
- 6 (focus-visible): todos los controles propios (`Sidebar`, listas, campos, tabla de entidades, exportar) ya traen `focus-visible`. Sin cambios.
- 9 (mayúsculas con tracking), 3, 11 (gradiente, tarjeta dentro de tarjeta, emoji, ventana dibujada), 8 (métricas inventadas): sin ocurrencias.

## Waivers y gates que no aplican

Ninguna waiver de gate Reflex. Items del Floor que solo tienen sentido en una página web, evaluados y no aplicados:

- 12 (hero visible a 1280x800) y 13 (unas 80 palabras por pantalla): no hay hero; son pantallas de trabajo (tablas, formularios, bucle de revisión) con el contenido que el flujo exige. Forzar un límite de palabras quitaría información de revisión.
- 14 (contenedor centrado y acotado a 1920): la app ocupa la ventana completa por diseño (dirección A, mesa de trabajo, paneles en columnas); centrar con márgenes rompería las maquetas `design/m1-pantallas/01-03`.
- 15 (sello): cumplido con el sello de revisión (variante `checked`).
- Punto de la línea de tiempo (`BatchesScreen.tsx:150`, círculo `size-3 rounded-full`): el linter no lo marca. Es el nodo de una línea vertical con conector (estructura), y el estado también se dice con texto ("abierto", "cerrado"), así que no es un punto de estado decorativo.

## Pendiente para otra sesión

- `chunkSummary` (`bucle-logic.ts`) devuelve "(caps. 56–60)" y un test lo fija (`bucle-logic.test.ts:173`); el linter no lo ve, pero queda con guion corto mientras el resto usa "a". Unificarlo requiere antes un cambio de requerimiento en `Documents/decisiones.md`. Lo mismo vale para `BucleScreen.tsx:306,340` y `ExportScreen.tsx:156`.
- `design/system.md` cita `oklch(0.985 0 0)` para los tokens _foreground_; debe actualizarse a `oklch(0.985 0.005 286)`.
- Correr `--render` con una URL cuando exista una forma de servir el renderer sin Electron.
