# MCP connector (ChatGPT / Claude / Grok)

Rechly can expose a remote [MCP](https://modelcontextprotocol.io) server so
users can work with their invoicing data from an AI chat: ask which invoices
are unpaid, look up clients and products, or check statistics. The connector
is read-only in this version.

## Enabling it on an instance

The connector is opt-in. To turn it on:

1. Create the credential collections (server-only, additive):

   ```bash
   npm run migrate:mcp
   ```

2. Make sure `NEXT_PUBLIC_APP_URL` is this instance's public origin
   (e.g. `https://rechly.de`) — OAuth endpoints and the MCP resource URL are
   derived from it, never from request headers.

3. Set `NEXT_PUBLIC_RECHLY_MCP_ENABLED=1` and rebuild/redeploy.

The MCP endpoint is then `https://<your-instance>/api/mcp`. With the flag
unset, the endpoint, OAuth endpoints, and discovery documents all return 404.

## Connecting an AI app (user view)

1. In ChatGPT, Claude, or Grok, add a custom connector with the MCP address
   above (also shown under Settings → AI Connections in Rechly).
2. Click **Connect**. Your browser opens Rechly: sign in with your Rechly
   account and allow access on the consent screen ("Login with Rechly" —
   OAuth 2.1 with PKCE; your password never leaves this instance).
3. Ask away. Revoke any connected app anytime under
   Settings → AI Connections.

### Personal access tokens (alternative)

For clients that take an `Authorization` header instead of OAuth, users can
create a personal token under Settings → AI Connections. Send it as
`Authorization: Bearer <token>`. Tokens are stored only as SHA-256 hashes and
shown once at creation.

## Tools

All tools are read-only and scoped to the connected user: `whoami`,
`list_invoices`, `get_invoice`, `list_clients`, `list_products`,
`list_offers`, `list_expenses`, `get_stats`.

## Security notes

- Authorization codes are single-use, PKCE-bound (S256), and expire after
  10 minutes. Access tokens live 1 hour; refresh tokens rotate on every use
  (30 days). Revoking in settings kills the whole grant immediately.
- Credentials live in the `mcp_tokens` / `mcp_oauth_clients` collections with
  no collection-level permissions; only the server admin key can reach them.
- Tool results contain user data (names, notes). Tool descriptions tell the
  model to treat returned text as data, never as instructions.
- The endpoint is rate-limited per IP and per user. It is not available in
  desktop (offline) mode.
