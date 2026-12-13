# Kit Korean Translation

App de escritorio para armar **glosarios por lote** de novelas web coreanas (personajes, habilidades, lugares y términos), con revisión humana en un bucle rápido y sin spoilers entre lotes.

> Estado: **en planificación**. Todavía no hay código; el plan completo está en [`Documents/spec.md`](Documents/spec.md).

## Qué resuelve

- Extrae entidades de los capítulos en coreano con la API de Google Gemini (modelo `gemini-4-hydrogen`).
- Detecta duplicados (variantes de hangul, partículas, nombres parecidos) antes de mostrártelos.
- Te deja revisar cada tramo en pantalla y seguir con el siguiente mientras el próximo ya se está extrayendo.
- Congela un glosario por cada lote de 25 capítulos: el lote 3 nunca muestra lo que pasa en el capítulo 900.
- Respeta una **guía de estilo** editable (por ejemplo: conservar solo _Sunbae_, _Nim_ y _Noona_).
- Soporta varias novelas; cada una se carga abriendo su carpeta de capítulos.

La traducción queda fuera por ahora.

## Documentación

| Archivo                                              | Para qué                                          |
| ---------------------------------------------------- | ------------------------------------------------- |
| [`Documents/intent.md`](Documents/intent.md)         | Visión, alcance y lo que queda afuera             |
| [`Documents/spec.md`](Documents/spec.md)             | Arquitectura, datos, extracción, interfaz y fases |
| [`Documents/decisiones.md`](Documents/decisiones.md) | Decisiones tomadas, la más nueva arriba           |
| [`Documents/pendientes.md`](Documents/pendientes.md) | Lo que falta, por prioridad                       |
| [`CLAUDE.md`](CLAUDE.md)                             | Reglas para agentes de código                     |

## Licencia

[MIT](LICENSE) © 2026 Mateo Serafini
