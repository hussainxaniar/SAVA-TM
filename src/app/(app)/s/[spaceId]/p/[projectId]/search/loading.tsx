import { cn } from "@/lib/utils";

function Bar({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded bg-muted", className)} />;
}

export default function Loading() {
  return (
    <div>
      <header className="w-full border-b border-border bg-sidebar/50 pb-3.5">
        <div className="mx-auto w-full max-w-[928px] px-4 pt-5 md:px-6">
          <div className="flex h-5 items-center gap-1.5">
            <Bar className="size-3.5 rounded-[3px]" />
            <Bar className="h-3 w-24" />
            <Bar className="h-3 w-14" />
          </div>
          <div className="mt-2 flex h-10 items-center justify-between gap-3">
            <Bar className="h-7 w-40" />
            <div className="flex items-center gap-2">
              <Bar className="h-[30px] w-32 rounded-md" />
              <Bar className="h-[30px] w-28 rounded-md" />
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2.5 border-t border-border pt-3">
            <Bar className="h-8 w-full rounded-md md:w-[300px]" />
            <Bar className="hidden h-7 w-20 rounded-md md:block" />
            <Bar className="hidden h-7 w-24 rounded-md md:block" />
            <Bar className="hidden h-7 w-24 rounded-md md:block" />
          </div>
        </div>
      </header>
      <div className="mx-auto w-full max-w-[928px] px-4 pb-24 pt-5 md:px-6">
        {[0, 1].map((g) => (
          <section key={g} className={g === 0 ? "" : "mt-6"}>
            <div className="flex h-8 items-center gap-2 border-b border-border">
              <Bar className="h-5 w-24 rounded-md" />
              <Bar className="h-3 w-4" />
            </div>
            {[0, 1, 2].map((r) => (
              <div key={r} className="flex h-9 items-center gap-3 border-b border-divider">
                <Bar className="size-4 shrink-0 rounded-full" />
                <Bar className={cn("h-3.5", r === 0 ? "w-1/2" : "w-1/3")} />
                <span className="grow" />
                <Bar className="hidden h-3 w-24 md:block" />
                <Bar className="size-5 rounded-full" />
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
