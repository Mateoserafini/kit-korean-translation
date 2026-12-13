import { TriangleAlert } from 'lucide-react';

export function ErrorNotice({ title, message }: { title: string; message: string }) {
  return (
    <div
      role="alert"
      className="border-destructive/40 text-destructive flex items-start gap-2 rounded-md border px-3 py-2 text-sm"
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        <p className="break-words">{message}</p>
      </div>
    </div>
  );
}
