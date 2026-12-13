import { AppShell } from './app/AppShell';
import { NovelProvider } from './app/novel-context';

export function App() {
  return (
    <NovelProvider>
      <AppShell />
    </NovelProvider>
  );
}
