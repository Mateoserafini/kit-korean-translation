# Especificación

## 1. Tecnología

- **Escritorio:** Electron 45 con electron-vite 6 y Vite 8 (procesos `main`, `preload` y `renderer`, salida ESM).
- **Interfaz:** React 19, TypeScript 6 estricto, Tailwind y shadcn/ui. Tema oscuro. Diseño guiado con la skill `hallmark` y maquetas previas en gentle-design.
- **Validación:** Zod.
- **Tests:** Vitest. Más adelante, Playwright para los flujos de la interfaz.
- **Calidad:** ESLint, Prettier y GitHub Actions (lint, typecheck y test en cada push).
- **Arranque:** un `.bat` en la raíz. Sin instalador por ahora.
- **IA:** API de Google Gemini. Modelo, modelo de respaldo y nivel de razonamiento se eligen por tarea (extracción con su resumen de lote, y traducción). Recomendado: `gemini-helium` en las dos (razonamiento `medium` para extraer, `low` para traducir) con `gemini-4-hydrogen` de respaldo. Si el modelo principal falla, se prueba una vez el de respaldo.

### 1.1 Estructura

```
src/
  core/       lógica pura y testeable: normalización, deduplicación, tramos y lotes, esquemas, armado de prompts
  main/       Electron: sistema de archivos, cliente de Gemini, safeStorage, cola de extracción
  preload/    puente IPC tipado
  renderer/   interfaz: app/ (shell y rutas), features/<pantalla>/, components/
```

## 2. Datos

Se guardan dentro de la carpeta de cada novela:

```
<carpeta de la novela>/.nexus/
  project.json        configuración: modelo, tamaño de tramo (5), tamaño de lote (25), número de capítulo por archivo
  style-guide.md      guía de estilo editable
  entities.json       registro de identidad
  batches/batch_NN.json  foto de cada lote
  review-state.json   posición del bucle: tramo actual, fase, candidatos pendientes, tramo pre-extraído
  runs/NNNN.json      log de cada llamada: tramo, modelo, tokens, costo, finishReason, error
```

La app recuerda la lista de novelas abiertas en sus propios datos de usuario. La API key se guarda con `safeStorage`.

### 2.1 Entidad (`entities.json`)

- `id`, `type` (`character` | `skill` | `place` | `term`)
- `hangul` (forma principal) y `hangulVariants[]`
- `nameEs`: nombre en español, global
- `nameOverrides[]`: `{ fromBatch, nameEs }`, para cambiar el nombre desde un lote en adelante (títulos, apellidos que aparecen después)
- `fullNameEs` (personajes), `translationType` (`english` | `spanish`, habilidades)
- `firstSeenChapter`, `chaptersSeen[]`
- `status`: `pending` | `approved` | `locked` (locked = la IA nunca lo modifica)

### 2.2 Foto de lote (`batch_NN.json`)

- `batchId`, rango de capítulos, `status` (`open` | `closed`)
- `summary`: resumen narrativo del lote, sin spoilers futuros
- `entries[]`: `{ entityId, role, description, state }` tal como son **en ese lote**
- `newEntityIds[]`: lo que debutó en ese lote

Reglas:

- Al cerrar un lote se congela su foto. Roles, descripciones y resumen ya no se tocan.
- Un cambio de nombre se propaga a todo (decisión D6): el nombre se lee del registro, no de la foto.

### 2.3 Guía de estilo inicial (portada del sistema viejo)

- Conservar únicamente los honoríficos **Sunbae**, **Nim** y **Noona**.
- Adaptar al contexto en español **Hyung**, **Oppa**, **Unnie** y **Ahjussi**.
- Los honoríficos y apelativos no se extraen como entidades.
- Nombres: transliteración natural y consistente (ej.: 시로네 → "Shirone"). `nameEs` es el nombre común; `fullNameEs`, el formal con apellido.
- Habilidades en inglés estándar de fantasía ("Wind Cutter", "Mana Zone", "Blink") o en español si tiene más impacto ("Barrera Absoluta"). Lo fija el glosario.
- Para la traducción futura: sin arcaísmos ni metáforas literales, ritmo ágil, encabezado `[N] Nombre del Arco (Parte)`.

## 3. Extracción

1. **Plan de tramos:** los capítulos se ordenan por el número que figura en el nombre del archivo (`Chapter - N - ...`). Se agrupan en lotes de 25 y cada lote en tramos de 5.
2. **Escaneo local (sin IA):** se buscan en el tramo el hangul y las variantes de las entidades conocidas. Así se llena `chaptersSeen` y se sabe qué contexto mandar.
3. **Llamada a Gemini:**
   - Entrada: guía de estilo, índice compacto de entidades conocidas (`hangul | nameEs | type`), contexto actual de las que aparecen en el tramo y el texto del tramo.
   - Salida, solo novedades: entidades nuevas, variantes nuevas de hangul para entidades conocidas, roles actualizados, y una cita textual en coreano de cada aparición.
4. **Robustez:**
   - `responseMimeType: application/json` con `responseSchema`, y además validación con Zod.
   - `maxOutputTokens` alto. Si `finishReason` es distinto de `STOP`, es un error.
   - Errores 429 y 5xx: reintento con espera exponencial, con un tope.
   - Cada llamada queda en `runs/` con sus tokens y su costo.
5. **Deduplicación local:**
   - Se normaliza el hangul: espacios, puntuación y partículas finales (가/이/은/는/을/를/의/에/에게/께/와/과/도/만/님…). La lista vive en `core/` con sus tests.
   - Se busca una coincidencia exacta contra `hangul` y `hangulVariants`.
   - Se compara la similitud (distancia de edición) en hangul y en `nameEs`.
   - Cada candidato se clasifica como `match` (se suma la variante o el rol), `possible-duplicate` (se muestra junto al existente) o `new`.

## 4. Bucle de revisión

```
extraer tramo N → revisar en pantalla → aprobar / editar / fusionar / descartar → siguiente
            (el tramo N+1 se pre-extrae en segundo plano mientras revisás N)
```

- Se pre-extrae un solo tramo por adelantado. Si renombrás algo en N, no afecta a N+1, porque la identificación es por hangul.
- El estado se guarda después de cada acción, así que la app se puede cerrar y retomar en cualquier momento.
- Al terminar el último tramo de un lote se abre **"Cerrar lote"**: resumen del lote (una llamada chica a la IA) y repaso de los roles. Al confirmar, se congela.

## 4b. Traducción

- Solo se traducen capítulos de lotes **cerrados**, con el glosario congelado de su lote (nombres resueltos con `nameOverrides`, así un renombre posterior se propaga).
- Fuente: el capítulo en coreano. El mismo capítulo en inglés (`<carpeta de la novela> Translated/`, mismo `Chapter - N - ...`) va en el prompt solo como referencia, si existe.
- Estilo: español neutro con tuteo, raya (`—`) en diálogos, `«»` en pensamientos, párrafos cortos, sin arcaísmos ni tono rimbombante; honoríficos según §2.3. El prompt suma la guía de estilo y, como muestra de tono, fragmentos de traducciones ya hechas de la misma novela, más el final del capítulo anterior traducido para dar continuidad.
- Salida: `<carpeta de la novela>/TRANSLATED_ES/<Título> - <Arco> (<Parte>) - Cap NNNN.txt`; primera línea `[N] Arco (Parte)`, línea en blanco y el cuerpo. El título del arco en español se reutiliza para todas las partes del mismo arco. Nunca se pisa una traducción existente.
- Robustez: igual que la extracción (§3.4): respuesta JSON validada, `finishReason` distinto de `STOP` es error y no se escribe nada; cada llamada queda en `runs/`.

## 5. Interfaz

- **Barra lateral:** Novelas · Bucle · Lotes · Entidades · Guía de estilo · Exportar · Ajustes.
- **Bucle (pantalla principal):**
  - A la izquierda, los candidatos del tramo con su cita en coreano.
  - A la derecha, el editor y, cuando hay posible duplicado, el existente al lado.
  - Atajos de teclado: A aprobar · E editar · M fusionar · D descartar · → siguiente.
  - Abajo: progreso, tokens, costo y pausa.
- **Lotes:** línea de tiempo con el estado de cada lote; se puede abrir el glosario congelado de cada uno.
- **Entidades:** tabla con búsqueda en hangul y en español, historial por lote, fusión de entidades y bloqueo.
- **Guía de estilo:** editor de `style-guide.md`.
- **Traducir:** elegir un capítulo, un rango o un lote cerrado; muestra qué capítulos ya están traducidos, el progreso, los tokens y el costo; se puede pausar.
- **Exportar:** glosario de un lote o "hasta el capítulo X", en JSON y Markdown.

## 6. Costo estimado

- Tarifa estándar de `gemini-helium` y `gemini-4-hydrogen`: USD 1,50 por millón de tokens de entrada y USD 7,50 por millón de salida (la salida incluye los tokens de razonamiento). La tarifa Batch/Flex cuesta la mitad. Cada llamada se cotiza con la tarifa del modelo usado; un modelo sin precio conocido registra los tokens sin costo.
- La novela completa ronda los 7 a 10 millones de tokens de entrada, más la salida de unas 255 llamadas.
- **Estimación de la extracción: del orden de USD 20 a 35.** Medido con el lote 1: USD 0,585 (unos USD 30 para la novela entera). La traducción se estima en USD 0,08 a 0,10 por capítulo, a medir.

## 7. Fases

Cada fase va en commits chicos (unas 400 líneas como máximo), con sus tests y su documentación.

| Fase                       | Contenido                                                                                                                                                               | Cuándo está lista                                                                 |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| **F0** Arranque y diseño   | electron-vite, TypeScript, Tailwind, shadcn/ui, ESLint, Prettier, Vitest, GitHub Actions, `.bat` de arranque, instalar `hallmark`, maquetas de Bucle, Lotes y Entidades | El CI pasa, la app abre con el `.bat` y hay maqueta elegida                       |
| **F1** Dominio y datos     | Esquemas Zod, registro de entidades, fotos de lote, plan de tramos por número de capítulo, guía de estilo inicial, gestión de varias novelas                            | Tests en verde de esquemas, numeración y tramos                                   |
| **F2** Cliente de Gemini   | Esquema JSON, `finishReason`, reintentos, `safeStorage`, log de tokens y costo, prueba de humo con un tramo real                                                        | Un tramo real devuelve JSON válido y su costo queda registrado                    |
| **F3** Motor de extracción | Escaneo local, prompt de solo novedades, normalización, deduplicación, clasificación                                                                                    | Tests de deduplicación con casos reales; tramos 1 y 2 sin duplicados              |
| **F4** Bucle interactivo   | Pantalla de revisión, atajos, pre-extracción, pausa y retomar                                                                                                           | El lote 1 se recorre completo desde la app                                        |
| **F5** Lotes y exportación | Cerrar lote, vista de lotes, tabla de entidades, exportación                                                                                                            | El lote 1 cerrado y exportado; comparado contra el `glossary_batch_01.json` viejo |
| **F6** Publicación         | README completo con capturas, guía de uso, CONTRIBUTING, primera versión                                                                                                | Repo listo para mostrar                                                           |

Reparto sugerido: sesión 1 = F0 y F1 · sesión 2 = F2 y F3 · sesión 3 = F4 y F5.

## 8. Referencias

- Proyecto anterior (solo lectura): `C:\dev\proyectos\nexus-translator`. En particular `src/profiles/koreanWebnovel.ts` (reglas de estilo) y `src/services/chapterNaming.ts`.
- Capítulos de prueba: `E:\InfinityMageNovel-main\Infinity Mage Chapters 1-1277`, unos 15 KB por capítulo. El disco E: es lento.
- Glosarios viejos para comparar: `E:\InfinityMageNovel-main\Infinity Mage Chapters 1-1277\.translator_project\glossaries\`.
- Modelo: https://aistudio.google.com/docs/models/gemini-4-hydrogen
- Skill de diseño: https://github.com/nutlope/hallmark
