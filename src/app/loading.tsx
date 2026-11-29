/** Instant feedback on every navigation while the server renders the next page. */
export default function Loading() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-7 lg:px-10 lg:py-9" aria-busy="true" aria-label="Učitavam">
      <div className="skeleton mb-3 h-4 w-28 rounded-md" />
      <div className="skeleton mb-2 h-9 w-72 max-w-full rounded-lg" />
      <div className="skeleton mb-7 h-4 w-96 max-w-full rounded-md" />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="overflow-hidden rounded-2xl border border-line bg-panel">
            <div className="skeleton h-44" />
            <div className="space-y-2 p-5">
              <div className="skeleton h-5 w-2/3 rounded-md" />
              <div className="skeleton h-3.5 w-1/2 rounded-md" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
