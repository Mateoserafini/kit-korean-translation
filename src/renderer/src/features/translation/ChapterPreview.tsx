import { useEffect, useState } from 'react';
import { ErrorNotice } from '@renderer/components/ErrorNotice';
import { errorMessage } from '@renderer/lib/errors';

type Result = { text: string | null } | { error: string };

/** Reading panel for a translated chapter; remount it (key) when the chapter or its file changes. */
export function ChapterPreview({
  novelPath,
  chapter,
  translated,
}: {
  novelPath: string;
  chapter: number | null;
  translated: boolean;
}) {
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (chapter === null || !translated) return;
    let cancelled = false;
    window.api.translation
      .read(novelPath, chapter)
      .then((text) => {
        if (!cancelled) setResult({ text });
      })
      .catch((error: unknown) => {
        if (!cancelled) setResult({ error: errorMessage(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [novelPath, chapter, translated]);

  let body;
  if (chapter === null || !translated) {
    body = (
      <p className="text-muted-foreground text-sm">
        Elige un capítulo traducido de la tabla para leerlo aquí y juzgar el estilo.
      </p>
    );
  } else if (result === null) {
    body = (
      <p role="status" className="text-muted-foreground text-sm">
        Cargando traducción…
      </p>
    );
  } else if ('error' in result) {
    body = <ErrorNotice title="No se pudo leer la traducción" message={result.error} />;
  } else if (result.text === null) {
    body = <p className="text-muted-foreground text-sm">Este capítulo no tiene traducción.</p>;
  } else {
    const newline = result.text.indexOf('\n');
    const header = newline < 0 ? result.text : result.text.slice(0, newline);
    const rest = newline < 0 ? '' : result.text.slice(newline + 1).replace(/^\s*\n/, '');
    body = (
      <article className="max-w-prose">
        <h3 className="mb-4 text-base font-bold">{header}</h3>
        <div className="text-sm leading-relaxed whitespace-pre-wrap">{rest}</div>
      </article>
    );
  }

  return (
    <aside
      aria-label="Vista previa de la traducción"
      className="border-border min-h-0 overflow-auto border-l p-5"
    >
      {chapter !== null ? (
        <p className="text-muted-foreground mb-3 text-xs">Capítulo {chapter}</p>
      ) : null}
      {body}
    </aside>
  );
}
