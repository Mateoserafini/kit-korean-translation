# Proyecto: Kit Korean Translation
App de escritorio (Electron + React + TypeScript) para armar glosarios por lote de novelas web coreanas con la API de Gemini y revisión humana en bucle. La traducción queda fuera por ahora.

Fuentes de verdad: `Documents/intent.md` (visión y alcance) y `Documents/spec.md` (arquitectura, datos, extracción, interfaz, fases). Léelos antes de implementar; no los repitas aquí.

## Comandos
Todavía no hay código. Se completan en la fase F0 (arranque con `.bat`, test, lint, typecheck y un gate completo).

## Reglas
- La lógica de dominio vive en `core/`, pura y testeable, sin Electron ni React.
- Valida con Zod en todos los bordes: respuestas de Gemini, archivos de `.nexus/` y configuración.
- La identidad de una entidad es global (hangul + variantes); rol y descripción son por lote. Un lote cerrado no se reescribe, salvo el nombre en español (decisión D6).
- Toda respuesta de Gemini se valida contra el esquema; si `finishReason` no es `STOP`, es un error, nunca un éxito parcial.
- La API key se guarda con `safeStorage` de Electron, nunca en archivos del proyecto ni en logs.
- Los capítulos y glosarios del usuario nunca se suben al repo.
- Ante contradicción entre código y `spec.md` sin decisión registrada, pregunta; no decidas en silencio. Lo decidido se anota en `Documents/decisiones.md`.

## Tests
- Vitest para `core/` (normalización, deduplicación, armado de lotes y tramos, esquemas).
- Los tests no se modifican, relajan ni saltean para hacerlos pasar: se corrige el código. Si fallan tras 3 intentos, detente y avisa.
- Única excepción: un cambio de requerimiento documentado en `Documents/decisiones.md` antes de tocar el test.

## Documentación (`Documents/`)
- Todo en español; el código, los identificadores y los commits, en inglés.
- `decisiones.md`: historial por sesión, la más nueva arriba.
- `pendientes.md`: lo que falta, por prioridad. Al resolver un ítem se borra y se anota en `decisiones.md` (fecha + commit).
- El seguimiento temporal de un trabajo grande va en `odd/` (ignorada por git).

## Skills
- `hallmark` (https://github.com/nutlope/hallmark): diseño de la interfaz y `/hallmark audit <ruta>` para revisarla. Se instala en F0; no ejecutar `install-hook.mjs` sin pedirlo.

## Commits
- Nunca agregues `Co-Authored-By`, "Generated with Claude Code" ni ninguna atribución a Claude en commits ni PRs.
- Conventional Commits en inglés, minúscula, imperativo, sin punto final: `feat(extraction): add chunk planner`.
- Tipos: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `build`, `perf`, `style`, `ci`.
- Alcances: `core`, `extraction`, `dedupe`, `gemini`, `review`, `batches`, `export`, `ui`, `main`, `docs`.
