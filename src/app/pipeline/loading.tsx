import { Bar } from "@/components/skeleton";

export default function Loading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading">
      <div className="space-y-2.5"><Bar className="h-8 w-36" /><Bar className="h-4 w-72" /></div>
      <div className="flex gap-3 overflow-hidden">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="w-64 shrink-0 space-y-2 rounded-2xl border border-line bg-surface-2/60 p-2.5">
            <Bar className="h-4 w-24" />
            <Bar className="h-20 w-full rounded-xl" />
            <Bar className="h-20 w-full rounded-xl" />
          </div>
        ))}
      </div>
    </div>
  );
}
