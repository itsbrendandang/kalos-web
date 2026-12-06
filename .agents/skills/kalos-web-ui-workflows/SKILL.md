---
name: kalos-web-ui-workflows
description: Build and test Next.js App Router workflow views under app/campaigns/[id]/ including harmonize, predict, validate, scale-up, report packages, and API integration. Not for backend Python modeling.
---

# Kalos web campaign UI workflows

Read `AGENTS.md` before changing App Router pages, client components, or route handlers. This repository uses Next.js 16 App Router APIs that differ from older Next.js conventions.

## Key UI and client modules

- Campaign workspace entry and layout live under `app/campaigns/[id]/layout.tsx` and `app/campaigns/[id]/page.tsx`.
- Stage-specific pages live under `app/campaigns/[id]/harmonize/page.tsx`, `app/campaigns/[id]/predict/`, `app/campaigns/[id]/validate/`, `app/campaigns/[id]/scale-up/`, and `app/campaigns/[id]/report/`.
- Client API wrappers and error normalization live in `lib/api.ts` and `lib/engine-error.ts`.
- Client-side CMC report formatting lives in `lib/report-package.ts`.

## Boundaries

- Route every engine call through `/api/engine` via `lib/api.ts` so server-side auth, tenant scoping, and request allow-lists in `lib/server/engine-routes.ts` stay enforced.
- Never duplicate Bayesian GP fitting, uncertainty calibration, or divergence statistics in TypeScript; consume engine-computed payloads.

## Verification

```sh
npm run lint
npx next typegen && npx tsc --noEmit
npm run test
npm run test:auth-integration
```
