import type { SolverLayer } from '@rc/domain'

const LAYERS: ReadonlyArray<{ id: SolverLayer; name: string; detail: string; timeout: string }> = [
  {
    id: 'ai',
    name: 'IA',
    detail: 'Agente LLM que llama al solver y explica la decisión',
    timeout: '8 s',
  },
  { id: 'solver', name: 'Solver', detail: 'OR-Tools VRPTW + CP-SAT para turnos', timeout: '15 s' },
  {
    id: 'offline',
    name: 'Offline',
    detail: 'Heurísticas en el navegador, sin internet',
    timeout: 'siempre',
  },
]

export function ResolutionChain() {
  return (
    <section aria-labelledby="chain-title" className="flex flex-col gap-4">
      <h2 id="chain-title" className="text-sm font-semibold uppercase tracking-wide">
        Cadena de resolución
      </h2>
      <ol className="flex flex-col gap-3 md:flex-row">
        {LAYERS.map((layer, index) => (
          <li
            key={layer.id}
            className="flex flex-1 flex-col gap-2 rounded-md border border-border bg-card p-4 text-card-foreground"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold">{layer.name}</span>
              <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground">
                {index < LAYERS.length - 1 ? `timeout ${layer.timeout}` : layer.timeout}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">{layer.detail}</p>
          </li>
        ))}
      </ol>
      <p className="text-sm text-muted-foreground">
        Las tres capas pasan por el mismo{' '}
        <code className="font-mono text-foreground">validator</code> antes de proponer un plan.
      </p>
    </section>
  )
}
