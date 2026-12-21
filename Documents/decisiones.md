# Decisiones

## 2026-12-21: Sesión 7, Ajustes se colgaba

- **Causa:** en `ModelsSection.tsx`, el componente local `Select` se renderizaba a sí mismo (`<Select>` en vez de `<select>`), así que al abrir Ajustes el renderer entraba en un bucle infinito y la pantalla quedaba en "Comprobando…" hasta colgarse. Entró con la sección Modelos (`e7a3f12`/`070bec3`). Ahora `Select` vive en `components/ui/select.tsx` y renderiza un `<select>` nativo, con un test que lo renderiza.
- **Diagnóstico sin ventana:** el proceso principal escribe `%APPDATA%/kit-korean-translation/logs/main.log` (arranque, errores no atrapados, fallas de IPC, llamadas de más de 5 s, ventana colgada o caída; nunca el contenido de las llamadas ni la API key; tope de ~1 MB y un archivo anterior).
- **Ajustes nunca espera para siempre:** si la API key o la configuración no responden en 15 s, muestra el error con "Reintentar".
- **Sin investigar:** el `EPERM ... rename ...AppData\Local` visto una vez en la terminal de `npm run dev` (posiblemente Vite re-empaquetando dependencias); no hizo falta para explicar el cuelgue.

## 2026-12-21: Sesión 6, modelos por tarea y Gemini Helium

- **Helium:** `gemini-helium` (lanzado el 2026-12-18, estable) se suma a la app. Mismo precio que Hydrogen (USD 1,50 / 7,50 por millón); por defecto razona en nivel `high`, que se cobra como salida.
- **Modelo por tarea:** extracción (incluye el resumen de lote) y traducción tienen su propio modelo, modelo de respaldo y nivel de razonamiento (`project.json` → `models`). El campo viejo `model` sigue valiendo para las dos tareas hasta que se cambie.
- **Recomendado:** extracción `gemini-helium` + `medium`, respaldo `gemini-4-hydrogen`; traducción `gemini-helium` + `low`, respaldo `gemini-4-hydrogen`. Para probar barato en traducción: `gemini-3.5-flash-lite` + `minimal`.
- **Respaldo automático:** si la llamada al modelo principal falla (error HTTP tras los reintentos, `finishReason` distinto de `STOP` o JSON inválido), se prueba una vez con el de respaldo. Las dos llamadas quedan en `runs/` con su modelo y su costo.
- **Costo por modelo:** cada run se cotiza con la tarifa del modelo usado y la fecha (`gemini-3.8-flash` cambia de precio el 2027-01-01). Un modelo sin precio conocido guarda los tokens sin costo; nunca se le aplica la tarifa de otro. Por eso dos tests que usaban un modelo ficticio (`test-model`) ahora usan `gemini-4-hydrogen` para esperar un costo.
- **Ajustes:** la sección "Modelos" reemplaza el campo de texto único de modelo (se quitó `withModel` y su test). Los pies de Bucle y Traducir muestran el modelo usado y marcan "sin precio" las llamadas de modelos sin tarifa conocida (`unpricedRuns`), en vez de sumar USD 0.
- **Lista de modelos de la cuenta:** `GET /v1beta/models`, filtrada a los que soportan `generateContent`.
- **Sin confirmar:** si Helium acepta `responseSchema` en `generateContent`; se valida con la primera llamada real (si falla, no se guarda nada y entra el respaldo).

## 2026-12-21: Sesión 5, reiniciar novela

- **Cambios desde GitHub:** se trajeron dos ediciones del README hechas en la web (`76d13f4`, `bd03c98`); la intro se actualizó para decir que la app traduce (`0349007`).
- **Bug del estado en memoria:** el motor del bucle y el de traducción guardan el estado de cada novela en memoria mientras la app está abierta. Si `.nexus` se borraba a mano, la app seguía creyendo que el glosario ya estaba extraído. Ahora el motor vuelve a leer del disco cuando `review-state.json` desaparece.
- **Reiniciar novela (Ajustes):** mueve `.nexus` y la carpeta de traducciones a `.kit-backups/<fecha>` con `rename`, nunca borra, no toca los capítulos y descarta los motores en memoria. Se niega si hay una llamada en curso. Pide escribir `REINICIAR`. Commit `0c3d710`.
- **Reiniciar conserva los ajustes:** el reinicio mantiene los ajustes de la novela (`project.json`: modelo, tamaños, traducción) y la guía de estilo, copiados a la `.nexus` nueva; solo los datos de extracción y las traducciones van al respaldo (si `project.json` falta o es inválido se usan los valores por defecto y el resultado lo indica). Un bloqueo por novela impide crear o usar su motor o traductor, y un segundo reinicio, mientras dura el movimiento.
- **Datos del usuario:** el usuario borró a propósito `TRANSLATED_ES` y `.translator_project` para empezar de cero; la traducción arranca sin muestras de estilo propias (solo reglas y guía de estilo).

## 2026-12-14: Sesión 4, traducción de capítulos

- **Cambio de alcance:** la traducción de capítulos deja de estar fuera de alcance (`intent.md`, `CLAUDE.md`). Pedido del usuario: un botón para traducir que mantenga su estilo, natural y no rimbombante. Diseño en `spec.md` §4b; seguimiento en `odd/tasks/translation.md`.
- **Fuente:** coreano, con el capítulo en inglés de `... Translated/` como referencia.
- **Registro:** español neutro con tuteo, como las traducciones existentes en `TRANSLATED_ES` (raya en diálogos, «» en pensamientos).
- **Interfaz:** pantalla nueva "Traducir" (capítulo, rango o lote cerrado, con progreso, costo y pausa).
- **Salida:** `TRANSLATED_ES` con el mismo formato de nombre que la colección existente; los capítulos ya traducidos se saltean y nunca se pisan.
- **Solo lotes cerrados:** así cada capítulo usa un glosario congelado y sin spoilers.
- **Costo estimado:** USD 0,08 a 0,10 por capítulo (la salida es el capítulo entero); se mide con los primeros capítulos.
- **Commits:** `cd78bdd` (docs), `54c31bd` (núcleo, runner e IPC), `19de0fb` (`.gitattributes` con LF para evitar archivos CRLF que rompían `prettier --check`), `65ebc56` (nombres de carpeta, títulos de arco y extensión `.TXT`), `2c03eb2` (pantalla Traducir). Verificación independiente y revisión nativa aprobadas para el backend.
- **CI y merge:** `develop` y `main` quedaron en `82fc2bb` (fast-forward), con el CI de GitHub en verde en las dos ramas.

## 2026-12-13: Sesión 3, lote 1 real y ajustes

- **Costo medido del lote 1 (caps. 1 a 25, `gemini-4-hydrogen`):** 5 llamadas, todas con `STOP`. Entrada 96.425 tokens, salida 58.776, **USD 0,585**, unos 5 minutos. La salida crece por tramo (6.453 a 17.324 tokens) y se lleva casi todo el costo. Proyección para 52 lotes: unos USD 30, dentro de la estimación de `spec.md` §6.
- **Comparación con `glossary_batch_01.json` viejo:** 69 entidades nuevas contra 27 viejas. No se perdió nada salvo `오젠트 가문 저택` (Mansión Ogent); el resto de lo que faltaba estaba guardado con el nombre corto (`리안` en vez de `오젠트 리안`). Sobra detalle: la mayoría de las 42 extra aparece en un solo capítulo.
- **Prompt más estricto:** solo personajes con nombre propio, habilidades con nombre y peso en la trama, lugares con nombre propio y términos propios del mundo que se repiten. El hangul base es el nombre más corto; las formas con apellido van como variantes. No inventar grafías para diferenciar dos entidades. Cambia el snapshot del test del prompt.
- **Variantes con apellido:** las entidades nuevas pueden traer `hangulVariants` desde Gemini; se guardan al aprobar y sirven para encontrar coincidencias.
- **Cierre automático:** cuando el último tramo de un lote se queda sin candidatos, el bucle pasa solo a "Cerrar lote", también al reanudar un estado guardado así.

## 2026-12-13: Sesión 2, implementación general (M2 a M7)

- **Dirección de diseño:** A, mesa de trabajo (`design/m1-pantallas/01` a `03`). La B queda como alternativa descartada.
- **Colores de estado aceptados:** `--status-new`, `--status-match`, `--status-duplicate` y `--status-locked` pasan a `styles.css` (utilidades `text-status-*`, `bg-status-*`).
- **Alcance:** el usuario autorizó implementar todos los módulos restantes (M2 a M7) en una sola tanda; seguimiento en `odd/tasks/glossary-app.md`.
- **Revisión de diseño:** al avanzar la UI se corre `/hallmark audit` y se corrige lo que marque.
- **Estado del bucle:** `review-state.json` suma `phase` (`idle`, `extracting`, `reviewing`, `awaiting-close`, `done`, `error`), `error` y `reviewedCount`, opcionales para que los archivos viejos sigan siendo válidos. Todas las escrituras del bucle y de la pantalla Entidades pasan por una cola única por novela en el proceso principal; el renderer ya no escribe `entities.json`, lotes ni estado directamente.
- **Commits de la sesión:** `23f4ca8`, `30a0eb0`, `c5ecabf`, `7a4d2a0`, `8a64ebe`, `150075f`, `a4af140`, `3f135c6`, `6ed839e`, `fb2dba5`, `28f8142`, `2849b6d`, `86ef031`. Revisión nativa aprobada para almacenamiento y API key (`7a4d2a0`, `8a64ebe`) y para el motor (`3f135c6`..`fb2dba5`).
- **Rangos de capítulos en la interfaz:** se escriben "caps. 56 a 60" en todas las pantallas, sin guion (auditoría de Hallmark, gate 19). Cambia la expectativa del test de `chunkSummary`.
- **Partículas (D12):** se quita una sola partícula final, la más larga primero, y solo si quedan al menos 2 sílabas (`에이미` y `이리` quedan intactos). La búsqueda en el registro también compara sin quitar partículas, para nombres que terminan en una sílaba-partícula.
- **Posible duplicado:** distancia de edición ≤ 1 (≤ 3 sílabas) o ≤ 2 (más largas), o similitud ≥ 0,75 en hangul o en `nameEs`; además, comparación por jamo (distancia ≤ 2 y similitud ≥ 0,7) para casos como 리안/라이안. Umbrales a ajustar con capítulos reales.
- **Entidades bloqueadas:** la IA nunca les cambia nombre, tipo ni variantes; aprobar una coincidencia solo suma `chaptersSeen`. Una fusión hecha por la persona sí agrega la variante (el bloqueo frena a la IA, no al usuario). El escaneo local actualiza `chaptersSeen` también en las bloqueadas.
- **Aprobar un posible duplicado** crea una entidad nueva: la persona decidió que es distinta.

## 2026-12-13: Sesión 1, módulo M1 (diseño)

- **Formato:** se corrió `npm run format` sobre todo el repo (commit `fb1eacd`).
- **hallmark** instalada en el proyecto (`.claude/skills/hallmark`, `skills-lock.json`), sin `-g` y sin `install-hook.mjs`. ESLint y Prettier ignoran `.claude/` y `design/`.
- **shadcn/ui** configurado a mano (`components.json`, estilo new-york, base zinc, alias `@renderer/...`): el `init` interactivo no reconoce el layout de electron-vite. Se sumó `paths` al `tsconfig.json` raíz para que el CLI resuelva los alias. Componentes iniciales: `button`, `badge`, `input`, `table`.
- **Tema:** tokens oscuros de shadcn en `src/renderer/src/styles.css` (solo oscuro, D10).
- **Corrección:** el CLI de shadcn instaló el paquete npm `cn` y generó `import { cn } from 'cn'`; se quitó el paquete y los componentes importan `@renderer/lib/utils`.
- **Maquetas** en `design/m1-pantallas/` con gentle-design, dos direcciones (en lugar de tres, para ahorrar tokens): **A, mesa de trabajo** (barra lateral con etiquetas, paneles múltiples) y **B, foco** (riel de íconos, un candidato por vez). Sistema sincronizado en `design/system.md` y `design/system.html`.
- **Propuesta pendiente:** cuatro colores de estado (`--status-new`, `--status-match`, `--status-duplicate`, `--status-locked`), todavía fuera de `styles.css`.

## 2026-12-13: Sesión 0b, módulo M0 (base)

- **Implementación por módulos (M0 a M7)**, cada uno aceptado por el usuario antes de seguir. Ver `pendientes.md`.
- **Ramas:** se trabaja en `develop`; `main` recibe `develop` al cerrar cada módulo.
- **Versiones instaladas:** Electron 45, electron-vite 6, Vite 8, React 19, TypeScript 6, Tailwind 4, Vitest 5, ESLint 10. `spec.md` se actualizó de React 18 a 19.
- **TypeScript 6** declara obsoleto `baseUrl`; los alias usan rutas relativas (`./src/...`).
- **npm 12** bloquea los scripts de instalación: `electron` quedó aprobado en `allowScripts` dentro de `package.json`.
- **shadcn/ui** pasa a M1, junto con las maquetas.
- **Continuidad:** desde M1 se trabaja abriendo un workspace nuevo en `C:\dev\proyectos\kit-korean-translation`, no desde `nexus-translator`.

## 2026-12-13: Sesión 0, planificación

- **Repo nuevo desde cero** (`kit-korean-translation`, público, MIT). `nexus-translator` queda solo como referencia.
- **Glosarios desde cero.** No se migran los 14 viejos; solo se usan para comparar calidad.
- **D1. Modelo:** `gemini-4-hydrogen` por defecto, seleccionable. API paga.
- **D2. Tramo:** 5 capítulos por llamada.
- **D3. Lote:** 25 capítulos, que es la unidad del glosario congelado.
- **D4. Pre-extracción:** un tramo por adelantado mientras se revisa.
- **D5. Nombre en español:** global, con la posibilidad de cambiarlo desde un lote en adelante. Se usará poco, pero queda disponible.
- **D6. Lotes cerrados:** un cambio de nombre se propaga; roles, descripciones y resumen congelados no se tocan.
- **Revisión:** en bucle interactivo (extraer, revisar, siguiente), que se puede cortar y retomar en cualquier momento.
- **Glosario por lote:** obligatorio, para evitar spoilers y porque los personajes cambian a lo largo de más de 1200 capítulos.
- **D7–D8:** repo público con licencia MIT.
- **D9. Idioma:** documentación y README en español; código, identificadores y commits en inglés.
- **D10. Interfaz:** tema oscuro, Tailwind y shadcn/ui, diseño con la skill `hallmark` y maquetas previas.
- **D11. Varias novelas:** cada una se carga abriendo su carpeta.
- **D12. Partículas coreanas:** la lista la arma el agente y queda visible en los tests de F3.
- **D13. Sin instalador por ahora:** la app arranca con un `.bat`.
- **Estilo de documentación:** copiado de `Mateoserafini/utilities-modular-hub` (`CLAUDE.md` + `Documents/`).
- **Guía de estilo:** archivo propio y editable. Arranca con las reglas del sistema viejo (Sunbae, Nim y Noona se conservan).
