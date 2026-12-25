# Backend

The backend is one Next.js app (`apps/web`) using route handlers on the Node runtime, plus cron-triggered job routes. It holds no user keys. It reads the chain, talks to Circle, 0G, Jupiter, Gmail and Arkiv, and builds actions for the user to sign.

| Doc | What it's for |
|---|---|
| [api-contract.md](api-contract.md) | Every route: request, response, errors, auth, idempotency. **Freezes Fri 01:00** |
| [integrations.md](integrations.md) | How we call each external service, plus its limits and failure handling |
| [keeper-and-jobs.md](keeper-and-jobs.md) | Approved buys step by step (no automatic buys), auto-add deposits, retries, the deposit watcher, the Gmail scan, the price cache |
| [ai-spec.md](ai-spec.md) | 0G models, prompts, output schemas, the 20-receipt test set |
| [backend-security.md](backend-security.md) | Auth, input validation, secrets, rate limits, logging |
| [backend-testing.md](backend-testing.md) | Unit, contract, AI eval and integration tests |

Data lives in [database/](../database/): the Postgres schema, the Arkiv schema and the registry seed.

## Folder layout (in `apps/web`)

```
app/api/…                 route handlers (one folder per route in api-contract.md)
app/api/jobs/…            keeper/run, gmail/scan, prices/refresh, limits/monthly (cron, CRON_SECRET)
app/card/[id]/route.tsx   share card PNG (ImageResponse 1200×630)
app/r/[code]/page.tsx     shared-link landing (public)
lib/circle/               user wallets (challenges), dev wallet (keeper), gas station, gateway, cctp (App Kit)
lib/og/                   0G client, prompts/, schemas (zod)
lib/arkiv/                entity types, reads, writes
lib/venues/               jupiter.ts, base.ts, router.ts (pick venue per asset)
lib/match/                pipeline: brand → maker → suppliers → materials → buyable → split
lib/fx.ts                 Frankfurter, cached per date
lib/chain/                viem clients per chain, Solana connection, event readers
lib/db/                   Drizzle schema + queries
lib/events.ts             write Activity events + push
packages/shared/          (repo root) chains, assets, states, api, errors, money, vault-abi
```

## Env

Names only. Values go in Vercel. This block is the **complete** list and must match `.env.example` exactly; [docs/08 § Accounts and secrets](../docs/08-build-plan-and-checklists.md#accounts-and-secrets) says who creates each one.

```
# server
PRIVY_APP_ID PRIVY_APP_SECRET
KEEPER_PRIVATE_KEY KEEPER_ADDRESS
OG_API_KEY OG_TRUST_MODE
ARKIV_ACCESS_KEY ARKIV_WRITER_KEY ARKIV_WRITER_ADDRESS
GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET
DATABASE_URL
RPC_ARC RPC_BASE RPC_ETHEREUM RPC_ARBITRUM RPC_SOLANA
RELAY_SOL_KEY RELAY_SOL_ADDRESS DEPOSIT_RELAY_SOL_KEY RELAYER_PRIVATE_KEYS KORA_URL
VAULT_ADDRESS VAULT_OWNER ARC_STUDIO_URL
VAPID_PUBLIC VAPID_PRIVATE
# D44 Ownback buy fee: off unless both are set. BPS 1–100; ACCOUNT = an Ownback-owned Solana USDC token account
OWNBACK_FEE_BPS OWNBACK_FEE_ACCOUNT
# D47 Jupiter server key (not the publishable one). Unset = keyless lite-api.jup.ag; set = api.jup.ag with x-api-key
JUPITER_API_KEY
SESSION_SECRET TOKEN_ENC_KEY CRON_SECRET
# Gmail and AI credit (docs/22, docs/23)
GOOGLE_REDIRECT_URI GCP_KMS_KEY GCP_SA_KEY AI_CREDIT_ENABLED OWNBACK_TREASURY_EVM AI_FEE_BPS AI_FREE_GRANT_USD6 AI_HOUSE_DAILY_USD6
# Admin desk (docs/14). ADMIN_USER_IDS: Privy user ids or Google emails, comma-separated. ADMIN_SERVICE_EMAILS: JSON {serviceId: account email}, shown only to admins. NEON_API_KEY + NEON_PROJECT_ID: read-only Neon usage. RENDER_DEPLOY_HOOK: Render deploy hook (also the GitHub secret for deploy-backend.yml). RENDER_API_KEY: deploy history and CPU/memory/request charts (Render sets RENDER_SERVICE_ID itself)
ADMIN_USER_IDS ADMIN_SERVICE_EMAILS NEON_API_KEY NEON_PROJECT_ID RENDER_DEPLOY_HOOK RENDER_API_KEY
KEEPER_ENABLED GMAIL_ENABLED AUTO_ADD_EVM VENUE_BASE VENUE_ETHEREUM VENUE_ARBITRUM VENUE_BNB OG_SIGNIN MOCK_CHAIN MARKETS_ENABLED LOANS_ENABLED KAMINO_LOANS_ENABLED
# Rewards (docs/20): off unless REWARDS_ENABLED=1. X_CLIENT_ID + X_CLIENT_SECRET: OAuth 2.0 client of our X app (the same one Privy uses); an admin then connects our X account under Admin → Rewards, and its tokens are stored sealed with TOKEN_ENC_KEY (32 bytes, base64). Any of the three unset = X claims go to review. REWARDS_POOL_ADDRESS + REWARDS_SIGNER_KEY: payouts; unset = redeeming stays closed. ALERT_WEBHOOK_URL: Slack/Discord-style webhook for low pool balance
REWARDS_ENABLED X_CLIENT_ID X_CLIENT_SECRET REWARDS_POOL_ADDRESS REWARDS_SIGNER_KEY ALERT_WEBHOOK_URL
# optional Circle Console (Q9 — not required)
CIRCLE_API_KEY CIRCLE_ENTITY_SECRET CIRCLE_APP_ID
# public (bundled into the PWA; nothing secret)
NEXT_PUBLIC_PRIVY_APP_ID NEXT_PUBLIC_VAPID_PUBLIC NEXT_PUBLIC_MOCKS NEXT_PUBLIC_MARKETS
# MARKETS_ENABLED / NEXT_PUBLIC_MARKETS: Markets (D34). Default on in dev, off in production until set to 1
# LOANS_ENABLED: borrow against stocks (D49). Default on in dev, off in production until set to 1. KAMINO_LOANS_ENABLED=0 hides Kamino only. The account-setup fee needs OWNBACK_FEE_ACCOUNT
# NEXT_PUBLIC_API_URL: where the PWA proxies /api/* (server rewrite). NEXT_PUBLIC_SITE_URL: canonical origin for SEO metadata, sitemap and share cards
NEXT_PUBLIC_API_URL NEXT_PUBLIC_SITE_URL
# mobile app (bundled into the Expo app; nothing secret). EXPO_PUBLIC_API_URL: the web origin's /api (Vercel proxy, keeps geo headers). EXPO_PUBLIC_PRIVY_CLIENT_ID: Privy dashboard → App clients → the mobile client (docs/17). EXPO_PUBLIC_MOCKS=1: dev-only demo data + fake wallet (ignored when not __DEV__). EXPO_PUBLIC_MARKETS: 1|0 forces Markets (default on in dev, off in release)
EXPO_PUBLIC_API_URL EXPO_PUBLIC_PRIVY_APP_ID EXPO_PUBLIC_PRIVY_CLIENT_ID EXPO_PUBLIC_MOCKS EXPO_PUBLIC_MARKETS
# optional / legacy
NEXT_PUBLIC_CIRCLE_APP_ID NEXT_PUBLIC_GOOGLE_CLIENT_ID
```
