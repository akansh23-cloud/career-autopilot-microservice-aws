# Runbook: resume export (PDF/DOCX) issues

(Resume OS routes are monolith-owned until resume-service extraction.)

1. Export is CLIENT-side (jspdf/html2canvas/mammoth in apps/web) — a broken
   export is usually a frontend bundle problem: check the browser console,
   confirm the vendor chunks load (vendor-jspdf, vendor-html2canvas,
   vendor-mammoth) and rebuild `pnpm build:web`.
2. Saved analysis missing after export: `/api/resume/save-analysis` requires
   auth + Mongo; persistenceStatus 503 = DB off (data stays local-only).
3. Garbled parsed text from uploads: pdfjs-dist worker chunk must be served —
   verify the BFF static serving includes the worker asset (network tab 404s).
4. After extraction, resume-export-worker takes the heavy rendering; this
   runbook then adds its outbox lag check (platform_outbox_events status).
