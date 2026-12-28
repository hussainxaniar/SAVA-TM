import { cn } from "@/lib/utils";

// Skeleton for the Completed view (route loading, and until the browser has the data) — header band, Pace & Leaderboard cards,
// and two day groups with the same widths and paddings as CompletedView so nothing jumps.

function Bar({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded bg-muted", className)} />;
}

export function CompletedSkeleton() {
  return (
    <div>
      <header className="w-full border-b border-border bg-sidebar/50 pb-4">
        <div className="mx-auto w-full max-w-[928px] px-4 pt-5 md:px-6">
          <div className="flex h-5 items-center justify-between">
            <Bar className="h-3 w-40" />
            <Bar className="h-6 w-24 rounded-md" />
          </div>
          <div className="mt-2 flex h-11 items-center justify-between gap-3">
            <Bar className="h-7 w-40" />
            <Bar className="h-8 w-64 rounded-md" />
          </div>
          <div className="mt-3 flex items-center justify-between gap-2">
            <Bar className="h-[30px] w-48 rounded-md" />
            <div className="hidden items-center gap-2 md:flex">
              <Bar className="h-[30px] w-24 rounded-md" />
              <Bar className="h-[30px] w-28 rounded-md" />
              <Bar className="h-[30px] w-28 rounded-md" />
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2 border-t border-border pt-3">
            <Bar className="h-[26px] w-24 rounded-md" />
            <Bar className="h-[26px] w-24 rounded-md" />
            <Bar className="h-[26px] w-24 rounded-md" />
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[928px] px-4 pb-24 pt-5 md:px-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[1.28fr_1fr]">
          <div className="h-[200px] rounded-lg border border-border p-4">
            <Bar className="h-4 w-32" />
            <Bar className="mt-2 h-3 w-48" />
            <div className="mt-6 flex items-end gap-2.5">
              {[28, 40, 18, 36, 56, 68, 68].map((h, i) => (
                <div key={i} className="flex flex-1 justify-center">
                  <div
                    className="w-full max-w-[34px] animate-pulse rounded-md bg-muted"
                    style={{ height: `${h}px` }}
                  />
                </div>
              ))}
            </div>
          </div>
          <div className="h-[200px] rounded-lg border border-border p-4">
            <Bar className="h-4 w-28" />
            <Bar className="mt-2 h-3 w-44" />
            <div className="mt-4 space-y-2.5">
              {[0, 1, 2].map((i) => (
                <Bar key={i} className="h-9 w-full rounded-md" />
              ))}
            </div>
          </div>
        </div>

        {[0, 1].map((g) => (
          <section key={g} className={g === 0 ? "mt-6" : "mt-5"}>
            <div className="flex h-8 items-center gap-2 border-b border-border">
              <Bar className="h-6 w-36 rounded-md" />
              <Bar className="h-3 w-4" />
            </div>
            {[0, 1, 2].map((r) => (
              <div key={r} className="flex h-9 items-center gap-3 border-b border-divider">
                <Bar className="size-4 shrink-0 rounded-full" />
                <Bar className={cn("h-3.5", r === 0 ? "w-1/2" : "w-1/3")} />
                <span className="grow" />
                <Bar className="hidden h-3 w-28 md:block" />
                <Bar className="size-5 rounded-full" />
                <Bar className="hidden h-3 w-14 md:block" />
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
