import { getOptionalEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * OpenAI plugin-directory domain verification: the submission portal
 * generates a token that must be served verbatim at this well-known URL
 * on the MCP host. The operator pastes it into OPENAI_APPS_CHALLENGE_TOKEN
 * (runtime env; no rebuild needed beyond a restart/redeploy).
 */
export async function GET() {
    const token = getOptionalEnv("OPENAI_APPS_CHALLENGE_TOKEN");
    if (!token) {
        return new Response("Not found", { status: 404 });
    }
    return new Response(token, {
        status: 200,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
}
