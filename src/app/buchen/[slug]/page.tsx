import { notFound } from "next/navigation";
import { loadPublicCatalog, resolvePublicBusiness, toPublicBusiness } from "@/lib/termine/public";
import PublicBooking from "@/components/termine/PublicBooking";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
    try {
        const { slug } = await params;
        const { settings } = await resolvePublicBusiness(slug);
        return {
            title: `${settings.displayName} – Online buchen`,
            description: `Termine bei ${settings.displayName} online buchen.`,
        };
    } catch {
        return { title: "Buchungsseite nicht gefunden" };
    }
}

export default async function BuchenPage({
    params,
    searchParams,
}: {
    params: Promise<{ slug: string }>;
    searchParams: Promise<{ service?: string; embed?: string }>;
}) {
    const { slug } = await params;
    const query = await searchParams;
    const { db, settings, companyDefaults } = await (async () => {
        try {
            return await resolvePublicBusiness(slug);
        } catch {
            return notFound() as never;
        }
    })();
    const business = toPublicBusiness(settings, companyDefaults);
    const { services, staff } = await loadPublicCatalog(db, settings, companyDefaults);

    return (
        <PublicBooking
            business={business}
            services={services}
            staff={staff}
            initialServiceId={typeof query.service === "string" ? query.service : undefined}
            embedded={query.embed === "1"}
        />
    );
}
