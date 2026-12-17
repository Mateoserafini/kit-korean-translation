# Intención

## Problema

Releer _Infinity Mage_ (1277 capítulos en coreano) bien traducida exige un glosario consistente. El sistema anterior (`nexus-translator`) tenía estos problemas:

- **Faltaban personajes.** Le pedía al modelo que reescribiera todo el glosario acumulado con un límite de salida de 8192 tokens. La respuesta se cortaba y nadie lo detectaba.
- **Había duplicados.** Las entidades se comparaban por el hangul exacto, sin partículas, variantes ni alias.
- **Cada corrección se repetía en todos los lotes.** Cada lote era una copia completa del glosario.
- **25 capítulos por llamada** eran demasiado texto para detectar personajes secundarios.
- El código era difícil de mantener: un `App.tsx` de 791 líneas y ningún test.

## Objetivo

Recorrer la novela armando un **glosario por lote**, sin duplicados ni faltantes, corrigiendo cada cosa **una sola vez**. El trabajo se hace en un bucle interactivo rápido (extraer, revisar, seguir) que se puede cortar y retomar en cualquier momento.

## Usuario

El autor, que lee la novela y conoce a los personajes. Usa una API key paga de Google.

## Alcance

- Varias novelas: cada una se carga abriendo su carpeta de `.txt`.
- Perfil de novela web coreana con una guía de estilo editable.
- Extracción con Gemini en tramos de 5 capítulos y lotes de 25.
- Revisión humana en bucle, con pre-extracción del tramo siguiente.
- Glosario congelado por lote y exportación para usar con agentes de traducción (por ejemplo Antigravity).
- Traducción de capítulos al español desde la app, con el glosario congelado de su lote y un estilo natural.
- Repo público, documentado, con tests y CI.

## Fuera de alcance (por ahora)

- Un traductor general para cualquier tipo de texto. Si se hace, será otro repositorio.
- Un instalador. Por ahora la app arranca con un `.bat`.
- Migrar los glosarios del sistema viejo: se empieza de cero. Los viejos solo sirven para comparar calidad.
