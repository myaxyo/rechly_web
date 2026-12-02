import { NextRequest } from "next/server";
import {
    createSessionClient,
    createAdminClient,
    DATABASE_ID,
    COLLECTIONS,
} from "@/lib/appwrite-server";
import {
    handleMigrationImportRequest,
    type MigrationImportResult,
} from "@/lib/server/migrationImport";

export type { MigrationImportResult };

export async function POST(request: NextRequest) {
    return handleMigrationImportRequest(request, {
        createSessionClient,
        createAdminClient,
        databaseId: DATABASE_ID,
        collections: COLLECTIONS,
    });
}
