# @rc/domain

**Dueños:** A + B. Ninguno edita en solitario: 2 revisiones y bump de `SCHEMA_VERSION` por cambio.

Contrato entre todos los módulos: entidades, esquemas Zod, fixtures y export a JSON Schema (para generar los modelos Pydantic de `services/`).

```
src/
  index.ts        # SCHEMA_VERSION y re-exports
  entities/       # Truck, Driver, Load, Road, Destination, Delivery, Weather, Operations (issue #2)
  fixtures/       # normal, demora-simple, corte-ruta (issue #3)
scripts/
  export-json-schema.ts   # issue #4
```
