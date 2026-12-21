# Kit Korean Translation

App de escritorio para armar **glosarios por lote** de novelas web coreanas (personajes, habilidades, lugares y términos), con revisión humana en un bucle rápido y sin spoilers entre lotes. Con el glosario de cada lote ya cerrado, también **traduce los capítulos al español**, en un estilo natural y con los nombres exactos del glosario.

Capturas: pendientes.

## Qué hace

- Extrae entidades de los capítulos en coreano con la API de Google Gemini (modelo por defecto `gemini-4-hydrogen`, seleccionable).
- Detecta duplicados (variantes de hangul, partículas, nombres parecidos) antes de mostrártelos.
- Te deja revisar cada tramo de 5 capítulos y seguir con el siguiente mientras el próximo ya se está extrayendo.
- Congela un glosario por cada lote de 25 capítulos: el lote 3 nunca muestra lo que pasa en el capítulo 900.
- Respeta una guía de estilo editable (por ejemplo: conservar solo _Sunbae_, _Nim_ y _Noona_).
- Soporta varias novelas; cada una se carga abriendo su carpeta de capítulos.
- Exporta el glosario de un lote, o "hasta el capítulo X", en JSON y Markdown.
- Traduce capítulos al español con el glosario congelado de su lote, en un estilo natural y con tuteo neutro.

## Requisitos

- Windows (el arranque cómodo es un `.bat`; la CI corre en Linux).
- Node.js 22 (la versión que usa la CI) y npm.
- Una API key paga de Google Gemini.

## Cómo arrancar

- Doble clic en `Iniciar.bat`: instala las dependencias si faltan y corre `npm run dev`.
- O a mano: `npm install` y `npm run dev`.
- Si falta `node_modules/electron/dist/electron.exe`, correr `node node_modules/electron/install.js` (npm 12 bloquea los scripts de instalación; `electron` ya está aprobado en `package.json`).

## Guía de uso

La barra lateral tiene: Novelas · Bucle · Lotes · Traducir · Entidades · Guía de estilo · Exportar · Ajustes. Salvo Novelas y Ajustes, las pantallas requieren una novela seleccionada.

1. **Ajustes.** Pega tu API key y usa "Guardar clave". Se guarda cifrada con el sistema operativo (`safeStorage` de Electron), nunca en archivos del proyecto ni en logs. En **Modelos** elegís, por separado para la extracción y la traducción, el modelo de Google, un modelo de respaldo (se usa solo si el principal falla) y el nivel de razonamiento; "Ver modelos de mi cuenta" trae los modelos disponibles para tu API key y "Usar recomendado" carga `gemini-helium` con `gemini-4-hydrogen` de respaldo. Acá también está **"Reiniciar novela"**: mueve `.nexus` (glosario, lotes, estado del bucle, logs y costos) y la carpeta de traducciones a `.kit-backups/<fecha>` dentro de la carpeta de la novela, y deja la novela lista para empezar de cero. Conserva la configuración de la novela (modelo, título en español, carpeta de salida) y la guía de estilo. Nunca borra nada ni toca los capítulos; pide escribir `REINICIAR` para confirmar y no se puede usar mientras hay una extracción o traducción en curso.
2. **Novelas.** "Abrir carpeta" con los `.txt` de la novela. Los archivos deben llamarse `Chapter - N - ...` (por ejemplo `Chapter - 1 - 마법을 만나다 (1).txt`); el orden sale solo del número `N`. La app recuerda las novelas abiertas.
3. **Bucle.** Es la pantalla principal. Extrae un tramo de 5 capítulos y muestra los candidatos con su cita en coreano. Atajos:
   - **A** aprobar · **E** editar · **M** fusionar con una entidad existente · **D** descartar · **→** siguiente tramo.
   - Mientras revisás un tramo, el siguiente se pre-extrae en segundo plano (uno por adelantado).
   - "Pausar" detiene la extracción y "Reanudar" la retoma. El estado se guarda después de cada acción: se puede cerrar la app y seguir después.
   - El pie muestra progreso, tokens y costo acumulado.
   - Si una llamada falla (por ejemplo `finishReason` distinto de `STOP`, o error de red tras los reintentos), se muestra el error y "Reintentar". Nunca se acepta una respuesta parcial.
4. **Lotes.** Línea de tiempo con el estado de cada lote (abierto o cerrado); se abre el glosario congelado de cada uno. Al terminar el último tramo de un lote aparece **"Cerrar lote"**: se genera el resumen del lote ("Generar resumen"), se repasan los roles y, con "Confirmar y congelar", el lote queda congelado. **Es irreversible:** roles, descripciones y resumen ya no se tocan. Solo el nombre en español sigue siendo editable y se propaga a todos los lotes.
5. **Traducir.** Traduce al español capítulos de lotes **cerrados**, con el glosario congelado de su lote. Elegí un capítulo, un rango o un lote; la pantalla muestra cuáles se van a traducir y cuáles se saltean (lote abierto o ya traducido). Traduce desde el coreano y usa el capítulo en inglés de `<carpeta> Translated/` solo como referencia, si existe.
   - Guarda en `<carpeta>/TRANSLATED_ES/` con el formato `Título - Arco (Parte) - Cap NNNN.txt`; la primera línea es `[N] Arco (Parte)`. Nunca pisa una traducción existente.
   - El título en español de la novela se toma de las traducciones que ya tenés (editable). El título de cada arco se reutiliza para todas sus partes.
   - "Pausar", "Reanudar" y "Cancelar"; progreso, tokens y costo; vista previa del capítulo traducido para juzgar el estilo.
   - Si `finishReason` no es `STOP`, el capítulo queda como fallido y no se escribe nada.
6. **Entidades.** Tabla con búsqueda en hangul y en español, filtros por tipo y estado, e historial por lote. Desde el detalle se puede:
   - **Renombrar** el nombre en español de forma global, o "Desde el lote" N en adelante (títulos o apellidos que aparecen después).
   - **Bloquear** una entidad: la IA nunca cambia su nombre, tipo ni variantes (una persona sí puede editarla o fusionarla).
   - **Fusionar** dos entidades; el hangul de una pasa como variante de la otra.
7. **Guía de estilo.** Editor de `style-guide.md`, que se manda a Gemini en cada llamada. Arranca con las reglas de honoríficos y nombres de la spec.
8. **Exportar.** Elegí el alcance (un lote, o "hasta el capítulo X") y el formato (JSON o Markdown), mirá la vista previa y exportá a un archivo.

## Dónde quedan los datos

Todo vive dentro de la carpeta de cada novela:

```
<carpeta de la novela>/.nexus/
  project.json           modelo, tamaño de tramo (5) y de lote (25), número de capítulo por archivo
  style-guide.md         guía de estilo editable
  entities.json          registro de entidades (identidad global)
  batches/batch_NN.json  foto de cada lote
  review-state.json      posición del bucle
  arcs.json              título en español de cada arco (para la traducción)
  runs/NNNN.json         log de cada llamada: tramo, modelo, tokens, costo, finishReason, error
```

Las traducciones quedan en `<carpeta de la novela>/TRANSLATED_ES/` y los respaldos de "Reiniciar novela" en `<carpeta de la novela>/.kit-backups/`. La lista de novelas abiertas queda en los datos de usuario de la app. Los capítulos y los glosarios del usuario **nunca se suben al repo** (`.nexus/` está en `.gitignore`).

## Comandos

| Comando             | Qué hace                                             |
| ------------------- | ---------------------------------------------------- |
| `npm run dev`       | Arranca la app con recarga en vivo                   |
| `npm run build`     | Compila                                              |
| `npm start`         | Vista previa de la compilación                       |
| `npm test`          | Tests (Vitest, `src/**/*.test.ts`)                   |
| `npm run lint`      | ESLint                                               |
| `npm run typecheck` | TypeScript                                           |
| `npm run gate`      | Typecheck, lint, test y build; obligatorio al cerrar |

## Estructura

```
src/
  core/      lógica pura y testeable (normalización, deduplicación, tramos y lotes, esquemas, prompts, exportación)
  main/      Electron: archivos, cliente de Gemini, safeStorage, motor del bucle
  preload/   puente IPC tipado
  renderer/  interfaz React: app/ (shell), features/<pantalla>/, components/
```

## Documentación

| Archivo                                              | Para qué                                          |
| ---------------------------------------------------- | ------------------------------------------------- |
| [`Documents/intent.md`](Documents/intent.md)         | Visión, alcance y lo que queda afuera             |
| [`Documents/spec.md`](Documents/spec.md)             | Arquitectura, datos, extracción, interfaz y fases |
| [`Documents/decisiones.md`](Documents/decisiones.md) | Decisiones tomadas, la más nueva arriba           |
| [`Documents/pendientes.md`](Documents/pendientes.md) | Lo que falta, por prioridad                       |
| [`CONTRIBUTING.md`](CONTRIBUTING.md)                 | Cómo contribuir                                   |
| [`CLAUDE.md`](CLAUDE.md)                             | Reglas para agentes de código                     |

## Licencia

[MIT](LICENSE) © 2026 Mateo Serafini
