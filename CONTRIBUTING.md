# Cómo trabajamos

## Ramas

- `main`: solo lo que funciona de punta a punta con al menos un fixture. Protegida.
- `develop`: integración del sprint.
- `feat/<modulo>-<descripcion>`, `fix/...`, `chore/...`: una rama por issue, desde `develop`.

## Commits (Conventional Commits)

```
feat(fallback-solver): inserción greedy con regret-2
fix(web): el Gantt no respetaba la zona horaria
chore(ci): agrega job de Python
```

## Reglas

1. Nadie modifica un módulo ajeno (ver `.github/CODEOWNERS`). Si necesitás algo, abrís un issue.
2. Cambios en `packages/domain`: PR con 2 revisiones y bump de `SCHEMA_VERSION`.
3. Revisión cruzada: A revisa los PR de B y B revisa los de A.
4. Definition of Done: CI en verde + tests + revisión + tarjeta movida + demo con fixtures.

## Etiquetas

`module:*`, `owner:A` / `owner:B`, `sprint:N`, `type:feat|fix|chore|test`.
