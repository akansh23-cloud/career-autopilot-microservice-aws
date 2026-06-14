# API documentation

Each extracted service ships its own `openapi.yaml` at the service root:

- services/auth-service/openapi.yaml
- services/profile-service/openapi.yaml
- services/support-service/openapi.yaml
- services/billing-service/openapi.yaml
- services/admin-ops-service/openapi.yaml

These describe exactly the routes each service owns (status: migrated).
Everything else is documented route-by-route in
docs/migration/ROUTE_INVENTORY.md and group-by-group in
docs/migration/API_COMPATIBILITY_MATRIX.md until its service is extracted,
at which point the new service gains its own openapi.yaml as part of the
extraction checklist (step 5 in every pending service's README).

The live routing table is always inspectable at `GET /gateway/routes` on a
running BFF.
