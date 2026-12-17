import {
  BookOpen,
  Download,
  Languages,
  Layers,
  Pencil,
  RefreshCw,
  Settings,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@renderer/lib/utils';
import { isScreenDisabled, SCREEN_IDS, type ScreenId } from './navigation';
import { useNovel } from './novel-context';

const ITEMS: Record<ScreenId, { label: string; icon: LucideIcon }> = {
  novels: { label: 'Novelas', icon: BookOpen },
  bucle: { label: 'Bucle', icon: RefreshCw },
  batches: { label: 'Lotes', icon: Layers },
  translate: { label: 'Traducir', icon: Languages },
  entities: { label: 'Entidades', icon: Users },
  'style-guide': { label: 'Guía de estilo', icon: Pencil },
  export: { label: 'Exportar', icon: Download },
  settings: { label: 'Ajustes', icon: Settings },
};

export function Sidebar({
  current,
  onNavigate,
}: {
  current: ScreenId;
  onNavigate(screen: ScreenId): void;
}) {
  const { novel, chapters } = useNovel();
  const hasNovel = novel !== null;

  return (
    <nav
      aria-label="Principal"
      className="border-border flex flex-col gap-0.5 border-r px-2.5 py-4"
    >
      <div className="px-2.5 pb-3.5">
        <p className="text-muted-foreground text-xs">Novela</p>
        {novel ? (
          <>
            <p className="truncate font-semibold" title={novel.title}>
              {novel.title}
            </p>
            <p className="text-muted-foreground text-xs">
              {chapters?.status === 'ready'
                ? `${chapters.count.toLocaleString('es')} capítulos`
                : chapters?.status === 'error'
                  ? 'No se pudo leer'
                  : 'Leyendo capítulos…'}
            </p>
          </>
        ) : (
          <p className="text-muted-foreground text-sm">Ninguna seleccionada</p>
        )}
      </div>
      {SCREEN_IDS.map((id) => {
        const { label, icon: Icon } = ITEMS[id];
        const disabled = isScreenDisabled(id, hasNovel);
        return (
          <button
            key={id}
            type="button"
            disabled={disabled}
            aria-current={current === id ? 'page' : undefined}
            onClick={() => onNavigate(id)}
            className={cn(
              'text-muted-foreground flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm',
              'hover:bg-accent hover:text-foreground active:bg-accent/70 focus-visible:ring-ring outline-none focus-visible:ring-2',
              'aria-[current=page]:bg-muted aria-[current=page]:text-foreground',
              'disabled:pointer-events-none disabled:opacity-50',
            )}
          >
            <Icon className="size-[18px] shrink-0" aria-hidden="true" />
            {label}
          </button>
        );
      })}
    </nav>
  );
}
