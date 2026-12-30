/** The shape of the challenge page while the data arrives. */
export function Skeleton() {
  return (
    <main className="page skeleton" aria-busy="true">
      <p className="sr-only" role="status">Loading your challenge</p>
      <div className="top" aria-hidden="true">
        <div><i className="s-title" /><i className="s-line" /><i className="s-chart" /></div>
        <i className="s-ticket" />
      </div>
      <div className="tiles" aria-hidden="true">{Array.from({ length: 24 }, (_, i) => <i key={i} className="s-tile" />)}</div>
    </main>
  )
}
