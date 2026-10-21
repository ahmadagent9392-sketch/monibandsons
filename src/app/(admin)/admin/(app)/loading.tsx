// Shown inside the shell while a page's own data loads (UI-01 P2), so moving between
// sections feels instant instead of showing a blank area.
export default function Loading() {
  return (
    <div role="status" aria-label="Loading" className="space-y-4 p-4 lg:p-8">
      <div className="h-8 w-48 animate-pulse rounded-lg bg-muted" />
      <div className="h-4 w-72 animate-pulse rounded bg-muted" />
      <div className="h-40 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}
