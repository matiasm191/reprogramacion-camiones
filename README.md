# reprogramacion-camiones

Solución al desafío L02 del Hackatón Vaca Muerta Build: **reprogramación de entregas ante demoras**. Si cambia la hora de arribo de un camión, ¿qué pedido o turno de recepción conviene reprogramar?

## Arquitectura

Cadena de resolución con tres capas que pasan por el mismo validador:

1. **IA** (`packages/ai-orchestrator`): agente LLM que usa el solver como tool y explica la decisión. Timeout 8 s.
2. **Solver** (`services/optimizer`): OR-Tools VRPTW + CP-SAT para turnos. Timeout 15 s.
3. **Offline** (`packages/fallback-solver`): heurísticas en TypeScript puro, sin internet ni IA.

## Estructura

```
apps/
  web/                 Next.js: mapa, Gantt, alternativas A–E, simulador     (A)
packages/
  domain/              Contrato: entidades Zod, schemaVersion, fixtures       (A + B)
  simulator/           Eventos discretos con semilla                          (A)
  ai-orchestrator/     Agente LLM con tools                                   (A)
  validator/           Restricciones duras                                    (B)
  fallback-solver/     Greedy + regret-2, 2-opt, Húngaro, Dijkstra            (B)
services/
  optimizer/           FastAPI + OR-Tools                                     (B)
  predictor/           FastAPI + LightGBM: ETA P50/P90, P(demora)             (B)
infra/                 Docker y despliegue                                    (A + B)
```

## Requisitos

- Node 22 y pnpm 10 (`corepack enable`)
- Python 3.11+ (solo para `services/`)

## Comandos

```bash
pnpm install
pnpm dev          # levanta apps/web en http://localhost:3000
pnpm lint
pnpm typecheck
pnpm test
```

Servicios Python: ver el README de cada uno en `services/`.

Flujo de trabajo y reglas de colaboración en [CONTRIBUTING.md](./CONTRIBUTING.md).
