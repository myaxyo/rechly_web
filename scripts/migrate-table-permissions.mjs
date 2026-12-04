// Operator-only security hardening: remove collection-level permissions from
// the core tenant tables and backfill per-row owner permissions.
//
// Why: user_company/clients/products/invoices/invoice_items used to grant
// create/read/update/delete("any") at collection level. Appwrite grants
// access when EITHER collection-level or row-level permission matches, so
// those grants exposed every tenant's rows to unauthenticated direct-API
// callers (the endpoint + project ID are public by design). All application
// data access goes through the Next.js API routes with the admin key, so the
// collections need no collection-level grants; documentSecurity + per-row
// Role.user(owner) permissions remain as defence in depth (the Termine model
// in scripts/migrate-termine.mjs).
//
// Usage:
//   node --env-file=.env.local scripts/migrate-table-permissions.mjs --dry-run
//   node --env-file=.env.local scripts/migrate-table-permissions.mjs --apply
//
// Requires APPWRITE_API_KEY with collections.write (updateCollection) and
// documents read/write (permission backfill). Refuses to run without an
// explicit --dry-run or --apply flag. Idempotent: safe to re-run; rows that
// already carry exactly the owner permissions are left untouched.
import { Client, Databases, Permission, Query, Role } from "node-appwrite";

const endpoint = process.env.APPWRITE_API_ENDPOINT || process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT;
const project = process.env.APPWRITE_PROJECT_ID || process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID;
const key = process.env.APPWRITE_API_KEY;
if (!endpoint || !project || !key) throw new Error("Configure Appwrite endpoint, project and a scoped schema API key.");

const apply = process.argv.includes("--apply");
const dryRun = process.argv.includes("--dry-run");
if (apply === dryRun) throw new Error("Pass exactly one of --dry-run or --apply.");

const db = new Databases(new Client().setEndpoint(endpoint).setProject(project).setKey(key));
const database = "rechly-db";

// Tables whose rows carry their own userId, plus invoice_items (owner is the
// parent invoice's userId).
const TABLES = ["user_company", "clients", "products", "invoices", "invoice_items"];

const ownerPerms = (userId) => [
    Permission.read(Role.user(userId)),
    Permission.update(Role.user(userId)),
    Permission.delete(Role.user(userId)),
];
const samePerms = (a, b) => a.length === b.length && [...a].sort().join("|") === [...b].sort().join("|");

async function listAll(collection, queries = []) {
    const all = [];
    let cursor;
    for (;;) {
        const res = await db.listDocuments(database, collection, [
            Query.limit(100),
            Query.orderAsc("$id"),
            ...queries,
            ...(cursor ? [Query.cursorAfter(cursor)] : []),
        ]);
        all.push(...res.documents);
        if (res.documents.length < 100) return all;
        const last = res.documents[res.documents.length - 1];
        if (!last || last.$id === cursor) throw new Error(`Pagination did not advance on ${collection}`);
        cursor = last.$id;
    }
}

let failures = 0;
const summary = [];

for (const table of TABLES) {
    const collection = await db.getCollection(database, table);
    const before = collection.$permissions ?? [];
    console.log(`${table}: collection $permissions=${JSON.stringify(before)} documentSecurity=${collection.documentSecurity}`);

    // Resolve row owners first so the backfill can run before (or without)
    // the collection change in dry-run reporting.
    let ownerOf;
    if (table === "invoice_items") {
        const invoices = await listAll("invoices");
        const byId = new Map(invoices.map((inv) => [inv.$id, inv.userId]));
        ownerOf = (doc) => byId.get(doc.invoiceId) || null;
    } else {
        ownerOf = (doc) => doc.userId || null;
    }

    const rows = await listAll(table);
    let wouldFix = 0;
    let fixed = 0;
    let ownerless = 0;
    for (const row of rows) {
        const owner = ownerOf(row);
        if (!owner) { ownerless += 1; continue; }
        const wanted = ownerPerms(owner);
        if (samePerms(row.$permissions ?? [], wanted)) continue;
        wouldFix += 1;
        if (apply) {
            await db.updateDocument(database, table, row.$id, {}, wanted);
            fixed += 1;
        }
    }
    console.log(`${table}: ${rows.length} rows, ${wouldFix} need owner-permission backfill, ${ownerless} ownerless`);
    if (ownerless > 0) {
        // Ownerless rows stay admin-key-only after hardening: still reachable
        // through the API routes, invisible to direct SDK callers.
        console.log(`${table}: WARNING ${ownerless} rows have no resolvable owner; they will be admin-key-only.`);
    }

    if (apply && (before.length > 0 || !collection.documentSecurity)) {
        await db.updateCollection(database, table, collection.name, [], true);
        console.log(`${table}: collection permissions cleared, documentSecurity enabled`);
    }
    summary.push({ table, rows: rows.length, backfilled: apply ? fixed : wouldFix, ownerless });
}

// Fail-closed verification (apply mode): every hardened table must end with
// no collection-level grants and document security on, exactly like the
// Termine migrator asserts for its tables.
if (apply) {
    for (const table of TABLES) {
        const after = await db.getCollection(database, table);
        if (!after.documentSecurity || after.$permissions.length) {
            failures += 1;
            console.error(`${table}: STILL EXPOSED $permissions=${JSON.stringify(after.$permissions)} documentSecurity=${after.documentSecurity}`);
        }
    }
}

console.table(summary);
if (dryRun) {
    console.log("DRY RUN: nothing changed. Re-run with --apply to harden.");
} else {
    console.log(failures === 0 ? "HARDENING: PASS" : `HARDENING: FAIL (${failures} tables still exposed)`);
    process.exit(failures === 0 ? 0 : 1);
}
