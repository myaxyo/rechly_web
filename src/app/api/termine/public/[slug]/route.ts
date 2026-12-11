import { NextResponse } from "next/server";
import { TermineError } from "@/lib/termine/store";
import { loadPublicCatalog, resolvePublicBusiness, toPublicBusiness } from "@/lib/termine/public";

function fail(error: unknown) {
    if (error instanceof TermineError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "Buchungsseite ist derzeit nicht verfügbar." }, { status: 500 });
}

/** Public business profile + bookable services + bookable staff roster. */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
    try {
        const { slug } = await params;
        const { db, settings, companyDefaults } = await resolvePublicBusiness(slug);
        const { services, staff } = await loadPublicCatalog(db, settings, companyDefaults);
        return NextResponse.json({ business: toPublicBusiness(settings, companyDefaults), services, staff });
    } catch (error) {
        return fail(error);
    }
}
