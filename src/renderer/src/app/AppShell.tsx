import { useState } from 'react';
import type { ReactNode } from 'react';
import { BucleScreen } from '@renderer/features/bucle/BucleScreen';
import { BatchesScreen } from '@renderer/features/batches/BatchesScreen';
import { EntitiesScreen } from '@renderer/features/entities/EntitiesScreen';
import { ExportScreen } from '@renderer/features/export/ExportScreen';
import { NovelsScreen } from '@renderer/features/novels/NovelsScreen';
import { TranslateScreen } from '@renderer/features/translation/TranslateScreen';
import { SettingsScreen } from '@renderer/features/settings/SettingsScreen';
import { StyleGuideScreen } from '@renderer/features/style-guide/StyleGuideScreen';
import { initialScreen, resolveScreen, type ScreenId } from './navigation';
import { useNovel } from './novel-context';
import { Sidebar } from './Sidebar';

/** Screen registry: later tasks replace the placeholder components here. */
function renderScreen(
  screen: ScreenId,
  novelPath: string | null,
  navigate: (screen: ScreenId) => void,
): ReactNode {
  switch (screen) {
    case 'novels':
      return <NovelsScreen onOpened={() => undefined} />;
    case 'bucle':
      return <BucleScreen onNavigate={navigate} />;
    case 'batches':
      return <BatchesScreen />;
    case 'translate':
      return <TranslateScreen onNavigate={navigate} />;
    case 'entities':
      return <EntitiesScreen />;
    case 'style-guide':
      return novelPath ? <StyleGuideScreen key={novelPath} novelPath={novelPath} /> : null;
    case 'export':
      return <ExportScreen />;
    case 'settings':
      return <SettingsScreen />;
  }
}

export function AppShell() {
  const { novel } = useNovel();
  const hasNovel = novel !== null;
  const [requested, setRequested] = useState<ScreenId>(() => initialScreen(hasNovel));
  const screen = resolveScreen(requested, hasNovel);

  return (
    <div className="grid h-screen grid-cols-[200px_minmax(0,1fr)]">
      <Sidebar current={screen} onNavigate={setRequested} />
      <main className="flex min-h-0 min-w-0 flex-col">
        {renderScreen(screen, novel?.path ?? null, setRequested)}
      </main>
    </div>
  );
}
