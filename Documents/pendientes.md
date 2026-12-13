# Pendientes

La implementación va **por módulos**. Al terminar cada módulo se corre el gate (`npm run gate`) y se commitea en `develop`. **No se empieza el siguiente módulo hasta que el usuario lo acepte**, porque tiene una cuota de tokens limitada.

| Módulo                          | Contenido (detalle en `spec.md` §7)                                                                                                                                              | Estado                                                 |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| **M0** Base                     | electron-vite, React, TypeScript, Tailwind 4, Zod, Vitest, ESLint, Prettier, CI de GitHub Actions, `Iniciar.bat`, comandos en `CLAUDE.md`                                        | ✅ Hecho (gate en verde, la ventana abre)              |
| **M1** Diseño                   | Instalar `hallmark` (`npx skills add nutlope/hallmark`, sin `-g`) y shadcn/ui. Maquetas de Bucle, Lotes y Entidades con gentle-design o hallmark. El usuario elige una dirección | ✅ Hecho; falta que el usuario elija dirección (A o B) |
| **M2** Dominio y datos (F1)     | Esquemas Zod, registro de entidades, fotos de lote, plan de tramos por número de capítulo, guía de estilo inicial, varias novelas, IPC de archivos                               | Pendiente                                              |
| **M3** Cliente de Gemini (F2)   | `gemini-4-hydrogen`, esquema JSON, `finishReason`, reintentos, `safeStorage`, log de tokens y costo, prueba de humo                                                              | Pendiente                                              |
| **M4** Motor de extracción (F3) | Escaneo local, prompt de solo novedades, normalización de partículas, deduplicación                                                                                              | Pendiente                                              |
| **M5** Bucle interactivo (F4)   | Pantalla de revisión, atajos, pre-extracción, pausa y retomar                                                                                                                    | Pendiente                                              |
| **M6** Lotes y exportación (F5) | Cerrar lote, vista de lotes, tabla de entidades, exportación JSON/Markdown                                                                                                       | Pendiente                                              |
| **M7** Publicación (F6)         | README completo con capturas, guía de uso, CONTRIBUTING                                                                                                                          | Pendiente                                              |

## Decisiones abiertas

- **Dirección de diseño (M1):** elegir entre A, mesa de trabajo, y B, foco (`design/m1-pantallas/`). M5 y M6 implementan la elegida.
- **Colores de estado:** aceptar o ajustar los cuatro `--status-*` propuestos en `design/system.md`; al aceptarlos se suman a `styles.css`.
- **Otras skills:** el usuario quiere sumar "un par"; por ahora solo está confirmada `hallmark`.
- **Tarifa Batch/Flex (mitad de precio):** evaluarla después de medir el costo del lote 1.

## Baja

- Traductor general para cualquier tipo de texto (otro repositorio).
- Instalador `.exe` con electron-builder.
- Traducción de capítulos, usando la guía de estilo y los glosarios por lote.
