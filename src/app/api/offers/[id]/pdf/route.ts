import { NextRequest } from "next/server";
import { createAdminClient, createSessionClient } from "@/lib/appwrite-server";
import { handleOfferPdfRequest } from "@/lib/server/offerPdf";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return handleOfferPdfRequest(request.url, id, { createSessionClient, createAdminClient });
}
