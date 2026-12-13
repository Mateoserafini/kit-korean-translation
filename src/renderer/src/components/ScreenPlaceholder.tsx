import { ScreenHeader } from './ScreenHeader';

/** Stand-in for screens that a later task builds. Replace the usage, not this component. */
export function ScreenPlaceholder({ title, description }: { title: string; description: string }) {
  return (
    <>
      <ScreenHeader title={title} />
      <div className="flex-1 overflow-auto p-5">
        <p className="text-muted-foreground max-w-prose text-sm">{description}</p>
      </div>
    </>
  );
}
