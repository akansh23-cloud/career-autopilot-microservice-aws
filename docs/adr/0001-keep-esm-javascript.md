# ADR-0001: Keep ESM JavaScript (no TypeScript rewrite during the strangler phase)

**Status:** accepted

**Context.** The monolith is ~9k lines of well-tested ESM JavaScript with zod
runtime validation at the edges. The migration's prime directive is "move
handlers verbatim so nothing breaks."

**Decision.** All services, workers and packages stay ESM JavaScript.
`packages/tsconfig` is reserved so individual services can adopt TS later
without a big-bang conversion.

**Consequences.** Verbatim handler moves are diff-reviewable line-for-line;
zero transpile step in services; runtime contracts continue to live in zod
(packages/validation, packages/contracts). Type safety improves
service-by-service post-migration if desired.
