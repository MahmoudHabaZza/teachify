export function NewsTickerLoading() {
  return (
    <div
      aria-hidden="true"
      className="w-full overflow-hidden border-b border-black/5"
      style={{ backgroundColor: "var(--brand-primary, #243b75)" }}
    >
      <div className="mx-auto flex h-11 max-w-7xl items-center gap-3 px-4 sm:px-6">
        <span className="h-6 w-28 shrink-0 animate-pulse rounded-full bg-white/20" />
        <div className="flex min-w-0 flex-1 items-center gap-3 overflow-hidden">
          <span className="h-5 w-40 shrink-0 animate-pulse rounded-full bg-white/15" />
          <span className="hidden h-5 w-52 shrink-0 animate-pulse rounded-full bg-white/15 sm:block" />
          <span className="hidden h-5 w-36 shrink-0 animate-pulse rounded-full bg-white/15 md:block" />
        </div>
      </div>
    </div>
  );
}
