# Rechly web

Open source invoicing for freelancers and small businesses in Germany (rechly.de). Next.js, TypeScript, Appwrite. This repository is public: write every file, commit and pull request so a stranger can read it.

## Commands

- `npm run lint` and `npm test` (unit tests, `tsx --test tests/*.test.ts`) are what CI runs.
- Type check: `npx tsc --noEmit`.
- One area: `npm run test:einvoice`, `npm run test:girocode`, or `npx tsx --test tests/<file>.test.ts`.
- `npm run test:integration` needs a running server; leave it out unless asked.
- Tests and local runs use `.env.example` values only. Never load real production variables.

## Money, VAT and e-invoices

- Check the official rule first (UStG, XRechnung / EN 16931, DATEV). Then write tests with exact cents.
- Round with `roundCurrency` in `src/lib/currencyUtils.ts` (half away from zero). VAT is calculated per line and summed per rate.
- Saved documents keep the cents they were saved with: use `documentRounding`, do not recalculate old documents.
- Use `berlinIsoDate()` for "today" in invoice dates and numbers, not UTC.
- A money fault here may also exist in `rechly_desktop` (its own rounding) and in `rechly_mobile` (`src/domain/web` is a copy of this code, made by `npm run port:web` there). Say so in the pull request; do not edit the copy by hand.

## Product rules

- German UI first, in the Sie-form. New texts go into `src/i18n/de.ts` and `src/i18n/en.ts`.
- No legal promises in public wording ("rechtssicher", "GoBD-konform", "100 % offline"). Never call the AI a Steuerberater. Say "Open Source" or "kostenlos starten", not "für immer kostenlos". No prices or sales wording.
- `desktop/` is a development wrapper, not the Rechly Desktop product (see `docs/PRODUCT_RULE.md`).

## Changes

- Work on a branch and open a pull request. Do not merge, release or bump versions unless the owner says so.
- Never run `scripts/migrate-*.mjs` or change live data. Describe the migration in the pull request instead.
- Use invented demo data only: no real names, companies, addresses or e-mails in code, tests, docs or pull requests.
- Never write about security weaknesses, ways around a protection, servers, backups or secrets in commits, pull requests or docs.
- Commit and pull request text is a plain description of the change: no tool or session links, no co-author trailers.

## Helpers

Small read-only agents for searching, test runs and review are in `.claude/agents/` (see its README).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
