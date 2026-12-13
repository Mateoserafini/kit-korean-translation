# Decisiones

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
