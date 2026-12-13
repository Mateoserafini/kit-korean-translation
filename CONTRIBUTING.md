# Contribuir

## Ramas

- Se trabaja en `develop`. `main` recibe `develop` al cerrar cada módulo.
- Nunca se commitea directo en `main`.

## Antes de dar por terminado un trabajo

Correr el gate completo y dejarlo en verde:

```
npm run gate
```

Ejecuta typecheck, lint, tests y build. La CI corre lo mismo en cada push y pull request.

## Commits

- Conventional Commits en inglés, minúscula, imperativo, sin punto final: `feat(extraction): add chunk planner`.
- Tipos: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `build`, `perf`, `style`, `ci`.
- Alcances: `core`, `extraction`, `dedupe`, `gemini`, `review`, `batches`, `export`, `ui`, `main`, `docs`.
- Sin `Co-Authored-By`, sin "Generated with Claude Code" ni ninguna línea de atribución a una herramienta en commits ni PRs.

## Tests

- Vitest (`npm test`), con archivos `src/**/*.test.ts`.
- Los tests no se modifican, relajan ni saltean para hacerlos pasar: se corrige el código.
- Única excepción: un cambio de requerimiento. Se anota antes en `Documents/decisiones.md` y recién después se toca el test.

## Código

- La lógica de dominio vive en `src/core/`: pura, testeable, sin Electron ni React.
- Se valida con Zod en todos los bordes: respuestas de Gemini, archivos de `.nexus/` y configuración.
- Toda respuesta de Gemini se valida contra el esquema; si `finishReason` no es `STOP`, es un error.
- La API key solo se guarda con `safeStorage`; nunca en archivos del proyecto ni en logs.
- Los capítulos y glosarios de usuarios no se suben al repo.

## Idioma

- Documentación y README en español.
- Código, identificadores y commits en inglés.

## Documentación del proyecto

- `Documents/spec.md` manda sobre el código. Ante una contradicción sin decisión registrada, se pregunta.
- Lo decidido se anota en `Documents/decisiones.md` (la sesión más nueva arriba).
- `Documents/pendientes.md` lleva lo que falta. Al resolver un ítem se borra y se anota en `decisiones.md` (fecha y commit).
