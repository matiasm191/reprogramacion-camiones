import { SCHEMA_VERSION } from '@rc/domain'
import { ModuleTable } from '@/components/module-table'
import { ResolutionChain } from '@/components/resolution-chain'

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-6 py-12">
      <header className="flex flex-col gap-3">
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
          Sprint 0 · contrato v{SCHEMA_VERSION}
        </p>
        <h1 className="text-3xl font-semibold text-balance md:text-4xl">
          Reprogramación de entregas ante demoras
        </h1>
        <p className="max-w-2xl leading-relaxed text-pretty text-muted-foreground">
          Cuando cambia la hora de arribo de un camión, el sistema decide qué pedido o turno de
          recepción conviene reprogramar. Esta es la base del monorepo: cada módulo tiene un dueño y
          se integra a través de <code className="font-mono text-foreground">@rc/domain</code>.
        </p>
      </header>

      <ResolutionChain />
      <ModuleTable />
    </main>
  )
}
