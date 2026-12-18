/** Placeholder shown the instant you click a link, while the page loads. */
export function Bar({ className = "" }: Readonly<{ className?: string }>) {
  return <div className={`shimmer rounded-lg ${className}`} />;
}

export function PageSkeleton({ rows = 4, title = "w-40", stats = false }: Readonly<{ rows?: number; title?: string; stats?: boolean }>) {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading">
      <div className="space-y-2.5">
        <Bar className={`h-8 ${title}`} />
        <Bar className="h-4 w-72 max-w-full" />
      </div>
      {stats && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="card space-y-3 p-4">
              <Bar className="h-3.5 w-20" />
              <Bar className="h-7 w-12" />
            </div>
          ))}
        </div>
      )}
      <div className="grid gap-3">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="card space-y-3 p-5" style={{ opacity: 1 - i * 0.15 }}>
            <div className="flex items-center gap-3">
              <Bar className="h-10 w-10 rounded-full" />
              <div className="flex-1 space-y-2">
                <Bar className="h-4 w-48" />
                <Bar className="h-3.5 w-3/4" />
              </div>
            </div>
            <Bar className="h-3.5 w-1/2" />
          </div>
        ))}
      </div>
    </div>
  );
}
