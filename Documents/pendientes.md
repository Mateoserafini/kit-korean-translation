# Pendientes

La implementación va **por módulos**. Al terminar cada módulo se corre el gate (`npm run gate`) y se commitea en `develop`. **No se empieza el siguiente módulo hasta que el usuario lo acepte**, porque tiene una cuota de tokens limitada.

| Módulo                          | Contenido (detalle en `spec.md` §7)                                                                                                                                              | Estado                                    |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| **M0** Base                     | electron-vite, React, TypeScript, Tailwind 4, Zod, Vitest, ESLint, Prettier, CI de GitHub Actions, `Iniciar.bat`, comandos en `CLAUDE.md`                                        | ✅ Hecho (gate en verde, la ventana abre) |
| **M1** Diseño                   | Instalar `hallmark` (`npx skills add nutlope/hallmark`, sin `-g`) y shadcn/ui. Maquetas de Bucle, Lotes y Entidades con gentle-design o hallmark. El usuario elige una dirección | ✅ Hecho (dirección A)                    |
| **M2** Dominio y datos (F1)     | Esquemas Zod, registro de entidades, fotos de lote, plan de tramos por número de capítulo, guía de estilo inicial, varias novelas, IPC de archivos                               | ✅ Hecho                                  |
| **M3** Cliente de Gemini (F2)   | `gemini-4-hydrogen`, esquema JSON, `finishReason`, reintentos, `safeStorage`, log de tokens y costo, prueba de humo                                                              | ✅ Hecho                                  |
| **M4** Motor de extracción (F3) | Escaneo local, prompt de solo novedades, normalización de partículas, deduplicación                                                                                              | ✅ Hecho                                  |
| **M5** Bucle interactivo (F4)   | Pantalla de revisión, atajos, pre-extracción, pausa y retomar                                                                                                                    | ✅ Hecho                                  |
| **M6** Lotes y exportación (F5) | Cerrar lote, vista de lotes, tabla de entidades, exportación JSON/Markdown                                                                                                       | ✅ Hecho                                  |
| **M7** Publicación (F6)         | README completo con capturas, guía de uso, CONTRIBUTING                                                                                                                          | ✅ Docs hechas (capturas pendientes)      |

## Por verificar

- Prueba de humo real con Gemini y la API key del usuario (el agente nunca la lee) y medir el costo del lote 1.
- Recorrido visual de la app por el usuario: no se pudo verificar con ventana.
- Comparar el lote 1 con el `glossary_batch_01.json` viejo (spec F5).
- Ajustar los umbrales de duplicados con capítulos reales.

## Mejoras

- Falta un test del timeout de Gemini durante la lectura del cuerpo de la respuesta.
- Si se pausa durante "siguiente" o "cerrar lote", el tramo queda en `extracting` hasta "Reanudar".
- `newEntityIds` no se actualiza tras la recuperación por caída (D1).
- Las fotos de lote no guardan la fecha de cierre.
- El archivo temporal de la API key no se limpia si falla la escritura.
- `appendRun` depende de la cola del motor para no pisar números de log.
- Verificar el backend `basic_text` de `safeStorage` en Linux.
- La Guía de estilo descarta el texto sin guardar al navegar a otra pantalla.

## Decisiones abiertas

- **Otras skills:** el usuario quiere sumar "un par"; por ahora solo está confirmada `hallmark`.
- **Tarifa Batch/Flex (mitad de precio):** evaluarla después de medir el costo del lote 1.

## Baja

- Traductor general para cualquier tipo de texto (otro repositorio).
- Instalador `.exe` con electron-builder.
- Traducción de capítulos, usando la guía de estilo y los glosarios por lote.
