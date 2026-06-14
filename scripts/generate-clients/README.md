# Client generation (placeholder)

Each extracted service ships an `openapi.yaml`. When typed clients become
worthwhile, generate them here, e.g.:

    npx openapi-typescript services/auth-service/openapi.yaml -o packages/clients/auth.d.ts

Not wired into CI yet — the frontend intentionally keeps using its existing
relative `fetch('/api/...')` calls through the BFF, which is what guarantees
zero frontend changes during the migration.
