import { NextRequest, NextResponse } from "next/server";
import { createSessionClient } from "@/lib/appwrite-server";
import {
    AI_MODEL_PRESETS,
    AI_PREFS_KEY,
    chatCompletionOptions,
    DEFAULT_OLLAMA_VISION_MODEL,
    openAICompatibleBaseUrl,
    resolveAISettings,
    sanitizeStoredAISettings,
} from "@/lib/server/ai";
import {
    isLocalProviderAllowed,
    isOversizedBase64,
    LOCAL_AI_HOSTED_MESSAGE,
    MAX_UPLOAD_BYTES,
    validateOutboundAiUrl,
} from "@/lib/server/security";

const ALLOWED_IMAGE_TYPES = new Set([
    "image/png",
    "image/jpeg",
    "image/webp",
    "image/gif",
    "image/heic",
    "image/heif",
]);

export async function POST(request: NextRequest) {
    try {
        let account;
        let user;
        try {
            const sessionClient = await createSessionClient();
            account = sessionClient.account;
            user = await account.get();
        } catch {
            return NextResponse.json(
                { error: "Not authenticated" },
                { status: 401 },
            );
        }

        const body = await request.json();
        const { imageBase64, mimeType } = body;

        if (!imageBase64 || !mimeType) {
            return NextResponse.json(
                { error: "imageBase64 and mimeType required" },
                { status: 400 },
            );
        }
        if (!ALLOWED_IMAGE_TYPES.has(String(mimeType).toLowerCase())) {
            return NextResponse.json(
                { error: "unsupported_image_type" },
                { status: 400 },
            );
        }
        if (isOversizedBase64(imageBase64, MAX_UPLOAD_BYTES)) {
            return NextResponse.json(
                { error: "file_too_large" },
                { status: 413 },
            );
        }

        const prefs = (user.prefs || {}) as Record<string, unknown>;
        const userSettings = resolveAISettings(
            sanitizeStoredAISettings(prefs[AI_PREFS_KEY]),
        );

        if (userSettings && !isLocalProviderAllowed(userSettings.provider)) {
            return NextResponse.json(
                { error: LOCAL_AI_HOSTED_MESSAGE },
                { status: 400 },
            );
        }

        const apiKey =
            userSettings?.api_key ||
            process.env.OPENAI_API_KEY ||
            process.env.ANTHROPIC_API_KEY;

        const isOllama = userSettings?.provider === "ollama";

        if (!apiKey && !isOllama) {
            return NextResponse.json(
                { error: "ai_not_configured" },
                { status: 422 },
            );
        }

        const prompt = `Extract the following information from this receipt/invoice image and return JSON only:
{
  "vendor_name": "string",
  "date": "YYYY-MM-DD",
  "amount_gross": number,
  "vat_rate": number (19, 7, or 0),
  "description": "string"
}
If any field is unclear, use null. Return only valid JSON.`;

        let result: {
            vendor_name?: string;
            date?: string;
            amount_gross?: number;
            vat_rate?: number;
            description?: string;
        } = {};

        if (userSettings?.provider === "anthropic" || (!userSettings && process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY)) {
            const anthropicKey = userSettings?.api_key || process.env.ANTHROPIC_API_KEY!;
            const anthropicModel = userSettings?.model || AI_MODEL_PRESETS.anthropic[0];

            const res = await fetch("https://api.anthropic.com/v1/messages", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-api-key": anthropicKey,
                    "anthropic-version": "2023-06-01",
                },
                body: JSON.stringify({
                    model: anthropicModel,
                    // Leaves room for adaptive thinking before the JSON answer.
                    max_tokens: 1500,
                    messages: [
                        {
                            role: "user",
                            content: [
                                {
                                    type: "image",
                                    source: {
                                        type: "base64",
                                        media_type: mimeType,
                                        data: imageBase64,
                                    },
                                },
                                { type: "text", text: prompt },
                            ],
                        },
                    ],
                }),
                signal: AbortSignal.timeout(60_000),
            });

            if (!res.ok) {
                return NextResponse.json(
                    { error: "ai_not_configured" },
                    { status: 422 },
                );
            }

            const json = await res.json();
            const content = json.content?.[0]?.text || "{}";
            const jsonMatch = content.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                try {
                    result = JSON.parse(jsonMatch[0]);
                } catch {
                    // fall through
                }
            }
        } else {
            // Every other provider speaks the OpenAI-compatible API; without
            // own settings the server's OPENAI_API_KEY is used.
            const provider = userSettings?.provider ?? "openai";
            const baseUrl = openAICompatibleBaseUrl(provider, userSettings?.base_url) ?? "https://api.openai.com/v1";
            const effectiveKey = apiKey || "ollama";
            const model =
                userSettings?.model ||
                (provider === "ollama" ? DEFAULT_OLLAMA_VISION_MODEL : AI_MODEL_PRESETS[provider][0]);

            const verdict = validateOutboundAiUrl(baseUrl);
            if (!verdict.ok) {
                return NextResponse.json(
                    { error: "invalid_ai_endpoint" },
                    { status: 400 },
                );
            }

            const res = await fetch(`${baseUrl}/chat/completions`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${effectiveKey}`,
                },
                body: JSON.stringify({
                    model,
                    messages: [
                        {
                            role: "user",
                            content: [
                                { type: "text", text: prompt },
                                {
                                    type: "image_url",
                                    image_url: {
                                        url: `data:${mimeType};base64,${imageBase64}`,
                                    },
                                },
                            ],
                        },
                    ],
                    // Reasoning models count their thinking against this limit.
                    ...chatCompletionOptions(provider, 1500),
                }),
                signal: AbortSignal.timeout(60_000),
            });

            if (!res.ok) {
                return NextResponse.json(
                    { error: "ai_not_configured" },
                    { status: 422 },
                );
            }

            const json = await res.json();
            const content = json.choices?.[0]?.message?.content || "{}";
            const jsonMatch = content.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                try {
                    result = JSON.parse(jsonMatch[0]);
                } catch {
                    // fall through
                }
            }
        }

        return NextResponse.json({
            vendor_name: result.vendor_name || null,
            date: result.date || null,
            amount_gross: result.amount_gross || null,
            vat_rate: result.vat_rate || null,
            description: result.description || null,
        });
    } catch (error) {
        console.error("OCR error:", error);
        return NextResponse.json({ error: "OCR failed" }, { status: 500 });
    }
}
