export function Select(props: React.ComponentProps<'select'>) {
  return (
    <select
      className="border-input bg-background focus-visible:ring-ring h-9 w-full rounded-md border px-2 text-sm outline-none focus-visible:ring-2"
      {...props}
    />
  );
}
