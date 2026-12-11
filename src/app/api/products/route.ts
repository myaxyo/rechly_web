import { NextRequest, NextResponse } from "next/server";
import { INVALID_VAT_RATE_MESSAGE, isValidVatRate } from "@/lib/vatDefaults";
import { Query, Permission, Role } from "node-appwrite";
import {
    createSessionClient,
    createAdminClient,
    DATABASE_ID,
    COLLECTIONS,
} from "@/lib/appwrite-server";

// GET all products
export async function GET() {
    try {
        let account;
        try {
            const sessionClient = await createSessionClient();
            account = sessionClient.account;
        } catch {
            return NextResponse.json(
                { error: "Not authenticated" },
                { status: 401 }
            );
        }

        const { databases } = await createAdminClient();

        // Get current user
        const user = await account.get();
        if (!user) {
            return NextResponse.json(
                { error: "Not authenticated" },
                { status: 401 }
            );
        }

        // Get products filtered by userId
        const response = await databases.listDocuments(
            DATABASE_ID,
            COLLECTIONS.PRODUCTS,
            [
                Query.equal("userId", user.$id),
                Query.orderDesc("$createdAt"),
                Query.limit(5000),
            ]
        );

        // Map documents to product format
        const products = response.documents.map((doc) => ({
            id: doc.$id,
            name: doc.name,
            description: doc.description ?? undefined,
            price: doc.price,
            tax_rate_percent: doc.taxRatePercent,
            unit_of_measure: doc.unitOfMeasure || "Stück",
            created_at: new Date(doc.$createdAt).getTime(),
            updated_at: new Date(doc.$updatedAt).getTime(),
        }));

        return NextResponse.json(products);
    } catch (error) {
        console.error("Error fetching products:", error);
        return NextResponse.json(
            { error: "Failed to fetch products" },
            { status: 500 }
        );
    }
}

// POST create new product
export async function POST(request: NextRequest) {
    try {
        let account;
        try {
            const sessionClient = await createSessionClient();
            account = sessionClient.account;
        } catch {
            return NextResponse.json(
                { error: "Not authenticated" },
                { status: 401 }
            );
        }

        const { databases } = await createAdminClient();

        // Get current user
        const user = await account.get();
        if (!user) {
            return NextResponse.json(
                { error: "Not authenticated" },
                { status: 401 }
            );
        }

        const body = await request.json();
        if (!isValidVatRate(body.tax_rate_percent)) {
            return NextResponse.json({ error: INVALID_VAT_RATE_MESSAGE }, { status: 400 });
        }
        const { ID } = await import("node-appwrite");

        // Create document with userId and permissions
        const doc = await databases.createDocument(
            DATABASE_ID,
            COLLECTIONS.PRODUCTS,
            ID.unique(),
            {
                userId: user.$id,
                name: body.name,
                description: body.description || null,
                price: body.price,
                taxRatePercent: body.tax_rate_percent,
                unitOfMeasure: body.unit_of_measure || "Stück",
            },
            [
                Permission.read(Role.user(user.$id)),
                Permission.update(Role.user(user.$id)),
                Permission.delete(Role.user(user.$id)),
            ]
        );

        const product = {
            id: doc.$id,
            name: doc.name,
            description: doc.description ?? undefined,
            price: doc.price,
            tax_rate_percent: doc.taxRatePercent,
            unit_of_measure: doc.unitOfMeasure || "Stück",
            created_at: new Date(doc.$createdAt).getTime(),
            updated_at: new Date(doc.$updatedAt).getTime(),
        };

        return NextResponse.json(product);
    } catch (error) {
        console.error("Error creating product:", error);
        return NextResponse.json(
            { error: "Failed to create product" },
            { status: 500 }
        );
    }
}
