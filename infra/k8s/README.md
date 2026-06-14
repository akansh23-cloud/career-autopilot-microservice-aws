# Kubernetes manifests

One ingress (→ BFF only), a deployment+service per component, HPA + PDB on
the serving tier, default-deny NetworkPolicy with explicit allows
(ingress→bff, bff→backends, backend egress for Mongo/provider APIs).

Apply everything:

    kubectl apply -k infra/k8s

Before applying:
1. Fill `base/config.yaml` Secret (`platform-secrets`) — at minimum
   MONGODB_URI + SESSION_SECRET (identical for every backend, ADR-0003).
2. Point image references at your registry (CI builds/pushes them).
3. Set the real host in `base/ingress.yaml` (+ TLS secret) and the matching
   FRONTEND_ORIGIN / GOOGLE_REDIRECT_URI in the ConfigMap.

Cutover/rollback in k8s = edit the ConfigMap's *_SERVICE_URL entries and
restart the BFF deployment (`kubectl rollout restart deploy/bff -n
career-autopilot`). The ingress annotation disables request buffering so
webhook bodies stay byte-exact.

**Frontend serving:** the BFF image bakes the compiled SPA (`apps/web/dist`)
into itself via the multi-stage `apps/bff/Dockerfile`, served same-origin at
`/app/apps/web/dist`. No PersistentVolume, ConfigMap, or bind mount is required
for the frontend in-cluster — the BFF Deployment runs the image as-is.
