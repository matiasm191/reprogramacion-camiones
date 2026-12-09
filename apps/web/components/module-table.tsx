import { MODULES, type ModuleOwner } from '@rc/domain'

const OWNER_LABEL: Record<ModuleOwner, string> = {
  A: 'Dev A',
  B: 'Dev B',
  'A+B': 'A + B',
}

export function ModuleTable() {
  return (
    <section aria-labelledby="modules-title" className="flex flex-col gap-4">
      <h2 id="modules-title" className="text-sm font-semibold uppercase tracking-wide">
        Módulos
      </h2>
      <div className="overflow-x-auto rounded-md border border-border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted text-muted-foreground">
            <tr>
              <th scope="col" className="px-4 py-2 font-medium">
                Ruta
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                Responsabilidad
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                Dueño
              </th>
            </tr>
          </thead>
          <tbody>
            {MODULES.map((module) => (
              <tr key={module.id} className="border-t border-border">
                <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">{module.path}</td>
                <td className="px-4 py-3 leading-relaxed">{module.role}</td>
                <td className="whitespace-nowrap px-4 py-3">
                  <span
                    className={
                      module.owner === 'A+B'
                        ? 'rounded-md bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground'
                        : 'rounded-md bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground'
                    }
                  >
                    {OWNER_LABEL[module.owner]}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
