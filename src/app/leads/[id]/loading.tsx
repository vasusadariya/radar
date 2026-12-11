import { Bar } from "@/components/skeleton";

export default function Loading() {
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]" aria-busy="true" aria-label="Loading">
      <div className="space-y-5">
        <div className="space-y-2.5">
          <Bar className="h-4 w-16" />
          <div className="flex items-center gap-3"><Bar className="h-12 w-12 rounded-full" /><Bar className="h-8 w-56" /></div>
          <Bar className="h-4 w-80 max-w-full" />
        </div>
        <div className="card p-5"><Bar className="h-10 w-44" /></div>
        <div className="card space-y-2.5 p-5"><Bar className="h-4 w-32" /><Bar className="h-3.5 w-full" /><Bar className="h-3.5 w-5/6" /></div>
        <div className="card space-y-2.5 p-5"><Bar className="h-4 w-24" /><Bar className="h-3.5 w-2/3" /></div>
      </div>
      <div className="space-y-4">
        <div className="card space-y-2.5 p-5"><Bar className="h-8 w-full" /><Bar className="h-3.5 w-3/4" /><Bar className="h-3.5 w-1/2" /></div>
        <div className="card space-y-2.5 p-5"><Bar className="h-3.5 w-full" /><Bar className="h-3.5 w-full" /></div>
      </div>
    </div>
  );
}
