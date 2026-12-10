// Operator-only additive migration. Never expose schema changes as a public API.
// Adds the optional `priceMode` attribute to invoices and offers, used for
// gross price entry ("gross"; empty means net). Safe to re-run.
import { Client, Databases } from "node-appwrite";
const endpoint = process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT;
const project = process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID;
const key = process.env.APPWRITE_API_KEY;
if (!endpoint || !project || !key) throw new Error("Set Appwrite endpoint, project and scoped API key in the environment.");
const db = new Databases(new Client().setEndpoint(endpoint).setProject(project).setKey(key));
for (const collection of ["invoices", "offers"]) {
    try { await db.createStringAttribute("rechly-db", collection, "priceMode", 8, false); }
    catch (error) { if (error.code !== 409) throw error; }
    let ready = false;
    for (let attempt = 0; attempt < 60; attempt++) {
        const value = await db.getAttribute("rechly-db", collection, "priceMode");
        if (value.type !== "string" || value.size < 5 || value.required) throw new Error(`Incompatible attribute: ${collection}.priceMode`);
        if (value.status === "available") { ready = true; break; }
        if (value.status === "failed" || value.status === "stuck") throw new Error(`Attribute creation failed: ${collection}.priceMode`);
        await new Promise(resolve => setTimeout(resolve, 1000));
    }
    if (!ready) throw new Error(`Attribute still pending: ${collection}.priceMode; retry later.`);
    console.log(`${collection}.priceMode: ready`);
}
