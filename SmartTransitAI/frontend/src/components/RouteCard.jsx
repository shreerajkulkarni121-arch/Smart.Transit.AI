import { ArrowRight, Clock, Footprints, IndianRupee, Repeat } from 'lucide-react';

export default function RouteCard({ route, highlightLabel = '' }) {
  if (!route) return null;

  return (
    <article
      className={`rounded-2xl border bg-white p-4 shadow-sm transition sm:p-5 ${
        highlightLabel
          ? 'border-teal-400 ring-1 ring-teal-500/20'
          : 'border-slate-200 hover:border-teal-300'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-slate-900">
              {route.name}
            </h3>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                route.isDemo
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {route.isDemo ? 'Demonstration Data' : 'Verified Route'}
            </span>
            {highlightLabel && (
              <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-700">
                {highlightLabel}
              </span>
            )}
          </div>
          <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm text-slate-600">
            <span className="font-medium text-slate-800">{route.origin}</span>
            <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
            <span className="font-medium text-slate-800">{route.destination}</span>
          </p>
        </div>

        <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
          {route.mode || 'Public Transit'}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3.5 sm:grid-cols-4">
        <div className="flex items-center gap-2 text-xs">
          <Clock className="h-4 w-4 shrink-0 text-teal-600" />
          <div>
            <span className="block text-slate-400">Duration</span>
            <span className="font-semibold text-slate-800">
              {route.durationLabel || 'Unavailable'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <IndianRupee className="h-4 w-4 shrink-0 text-sky-600" />
          <div>
            <span className="block text-slate-400">Fare</span>
            <span className="font-semibold text-slate-800">
              {route.fareLabel || 'Unavailable'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <Repeat className="h-4 w-4 shrink-0 text-indigo-600" />
          <div>
            <span className="block text-slate-400">Transfers</span>
            <span className="font-semibold text-slate-800">
              {route.transfersLabel || 'Unavailable'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <Footprints className="h-4 w-4 shrink-0 text-emerald-600" />
          <div>
            <span className="block text-slate-400">Walking</span>
            <span className="font-semibold text-slate-800">
              {route.walkingLabel || 'Unavailable'}
            </span>
          </div>
        </div>
      </div>

      {route.notes && (
        <p className="mt-3 text-xs text-slate-500">{route.notes}</p>
      )}
    </article>
  );
}
