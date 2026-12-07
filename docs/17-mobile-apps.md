# 17 · Mobile apps (iOS + Android)

Status: 4 Dec 2026. Built: bearer sessions (backend), `mobile/` Expo app with Privy login, keychain session and the wallet bridge, on a placeholder screen. Open decisions are O11–O13 in [docs/03](03-decisions-and-open-questions.md#still-open).

## 1. Stack: Expo (React Native), not Flutter

| | Expo / React Native | Flutter |
|---|---|---|
| Reuse today's TypeScript (`frontend/lib`, `backend/src/shared`) | Yes: API types, money math, `arc-guard`, `sign-action`, copy, enums | No: everything rewritten in Dart |
| Privy (Google login + embedded EVM and Solana wallets) | First-party Expo SDK | Flutter SDK exists, but the Solana signing path is thinner |
| `@solana/kit`, viem-style calldata decoding | Works with polyfills | Rewrite |
| One team, one language | Yes | Adds Dart |

Flutter would mean rewriting the signing and checking code, which is the part where a mistake loses money. Expo keeps that code as-is.

## 2. One codebase or two?

| Option | One UI for web + mobile? | Verdict |
|---|---|---|
| **A. Wrap the Next.js site (Capacitor/WebView)** | Yes | **No.** Google blocks OAuth inside embedded web views, Privy doesn't support it, and Apple rejects repackaged websites (guideline 4.2). |
| **B. Rewrite the web in Expo Router + react-native-web** | Yes | **Later, maybe.** True single codebase, but it rewrites a web app that works, and the SEO pages (terms, risks, how-it-works) get worse. |
| **C. `mobile/` Expo app reusing `frontend/lib`** | Logic yes, screens no | **Built.** |

Option C layout:

```
frontend/lib/   shared, platform-neutral: api client, sign-action, arc-guard, money, amounts, markets, copy, use-api
frontend/       Next.js web (unchanged; Vercel build untouched)
mobile/         Expo app; imports ../frontend/lib directly (metro.config.js)
  index.ts      Privy polyfills first
  src/session.tsx  Privy login → POST /auth/privy {client:'native'} → token in Keychain/Keystore → configureApi(Bearer)
                   + the WalletBridge on Privy's native wallets, with a Face ID / fingerprint check before each signature
```

`configureApi()` in `frontend/lib/api.ts` is the only seam: the web keeps `/api` + cookies + CSRF; mobile sets the absolute URL and the bearer header. Moving `frontend/lib` into its own package is a rename for later, not needed to share it.

What changes in one place and reaches both apps: API shapes, error codes, copy and error text, money rules, the signing flow and the checks before signing. What is written twice: the screens (about 3,500 lines today: `add`, `buy`, `markets`, `home`, `holdings`, `settings`, `onboarding`, `receipts`). Fixes to wording, rules or flow land once; pure layout changes land twice.

## 3. What the mobile app needs to talk to the backend safely

### 3.1 Auth: a bearer session token, not cookies

The web uses an `httpOnly` `ob_session` cookie plus a CSRF double-submit cookie read from `document.cookie` ([frontend/lib/api.ts](../frontend/lib/api.ts), [backend/src/lib/http.ts](../backend/src/lib/http.ts)). A native app has no `document.cookie` and no same-origin proxy, so:

1. `POST /api/auth/privy` (and `/seed`) accept `client: "native"` and then return the session id in the body as `sessionToken` instead of setting cookies.
2. `requireUser` reads `Authorization: Bearer <sessionToken>` when there is no cookie. Same `sessions` table, same 24 h sliding / 7 d max expiry.
3. `requireCsrf` is skipped for bearer requests. CSRF exists because browsers attach cookies automatically; a bearer header is never attached by anyone but the app.
4. The app keeps the token only in **expo-secure-store** (iOS Keychain / Android Keystore), never in AsyncStorage, and drops it on logout or a 401.

Per [AI_BUILD](AI_BUILD.md), this goes into [backend/api-contract.md](../backend/api-contract.md) before code. It is about 20 lines of backend change.

### 3.2 Signing works like the web

`sign-action.ts` already talks to wallets through a `WalletBridge` (`sendEvmTx`, `signSol`, `signTypedData`). Mobile adds a second implementation of that bridge on Privy's Expo SDK:

- Arc: the embedded EVM wallet's provider, `eth_sendTransaction` on chain 5042.
- Solana: the embedded Solana wallet signs the relay-built tx (signs only; the server broadcasts).
- `verifyAction` / `arc-guard` run on the device before every signature, exactly as on the web. The server still trusts only Arc receipts and events (unchanged).

Needs: `react-native-get-random-values`, `buffer` and text-encoding polyfills, plus `expo-web-browser` for Privy OAuth.

### 3.3 Other web-only pieces to replace

| Web | Mobile |
|---|---|
| `localStorage` (screen cache, starred markets, flags) | `storage.ts` → MMKV |
| `document.visibilitychange` refresh | `AppState` |
| Web Push (VAPID) | Expo Notifications (APNs + FCM). New backend sender. |
| `lightweight-charts` (DOM) | A native chart lib, or the same chart inside a WebView |
| File input for receipts | `expo-image-picker` / camera, same FormData upload |
| Same-origin `/api` | Absolute `EXPO_PUBLIC_API_URL` (HTTPS only; Android `usesCleartextTraffic=false`) |

### 3.4 Hardening worth doing at launch

- Face ID / fingerprint (`expo-local-authentication`) before any signature.
- No secrets in the app bundle: the Privy app ID and API URL are public; everything else stays on the server.
- Later: App Attest (iOS) / Play Integrity (Android) on auth endpoints to reject modified apps. Certificate pinning: skip; it causes outages more often than it stops attacks.

## 4. Accounts and setup only a human can do

Agents never create accounts or handle keys ([AI_BUILD § Credentials](AI_BUILD.md#credentials-humans-only)).

| # | What | Why | Cost / time |
|---|---|---|---|
| 1 | **Register the company** (if it isn't already) and get a **D-U-N-S number** (free, dnb.com) | Both stores need an *organization* account for crypto or finance apps. Apple requires a legal entity for regulated finance and crypto apps (5.1.1(ix)). | D-U-N-S takes about 5–14 days |
| 2 | **Apple Developer Program** as an organization | App Store + TestFlight | $99/year, 1–2 weeks verification |
| 3 | **Google Play Console** as an organization | Play Store. Organization accounts skip the "12 testers for 14 days" rule that personal accounts must follow. | $25 one-time, a few days for ID/org checks |
| 4 | **Expo account** + EAS | Cloud builds, signing keys, store upload | Free tier is enough to start |
| 5 | **Privy dashboard**: add a mobile app client, register bundle ID `tech.ownback.app` (or your pick) and the URL scheme for the OAuth redirect | Login + wallets on mobile | — |
| 6 | **Firebase project** (FCM) + **APNs key** in Apple Developer | Push notifications | Free |
| 7 | **Privacy Policy page** on ownback.tech | Required by both stores. **None exists today** (only `/terms` and `/risks`). | Lawyer review |
| 8 | **Account deletion**: in the app (Apple 5.1.1(v)) and on a web page (Google) | Required by both. `/terms` already promises "delete this data from Settings", but **Settings has no delete today**. | Build |
| 9 | **Reviewer login**: a test Google account the reviewers can use, with a small balance | Both reviewers must be able to log in. Seed sign-in isn't built (O5). | — |
| 10 | **Lawyer review** (see §6) | Before submitting | — |

## 5. What you fill in on each store

### Apple: App Store Connect

| Field | What to put |
|---|---|
| Category | Primary **Finance**. No secondary. |
| Age rating | Fill in the questionnaire honestly (no gambling, no user-generated content). Pick **18+** to match the Terms ("must be an adult"). |
| App Privacy ("nutrition label") | Contact info (email, via Google login), Identifiers (user ID), Financial info (purchase history, balances), Purchases. Receipts/photos/voice are sent to the AI and not stored: say so in the review notes and decide with the lawyer whether they count as "collected". Tracking: **No**. |
| Encryption export | Only standard HTTPS → set `ITSAppUsesNonExemptEncryption = NO`. |
| Availability | **Remove the United States** (Terms: not for US persons). Also remove every country the issuers exclude (xStocks's restricted list) and any country where §6 says you need a license you don't have. |
| Pricing | Free. No in-app purchase: buying real-world assets with your own USDC isn't digital content, so IAP doesn't apply. |
| Review notes | One paragraph: non-custodial; the user's own embedded wallet; each buy is signed by the user; the vault can only pay the user; trades run on Jupiter, a third-party venue; the countries served; the reviewer login. |
| URLs | Privacy policy, support, marketing (ownback.tech) |

### Google: Play Console

| Section | What to put |
|---|---|
| App category | **Finance** |
| Data safety | Same facts as Apple's label: what is collected, encrypted in transit, and that users can delete it (link the deletion page) |
| **Financial features declaration** | Declare the crypto features. Describe them as a **non-custodial** wallet that buys tokenized assets the user signs for. Google's crypto-exchange/wallet licensing policy **excludes non-custodial wallets**, but you still declare, and you must drop any country on Google's list where you'd count as an exchange without a license. |
| Content rating (IARC questionnaire) | No gambling, no simulated gambling |
| Target audience | 18+ only |
| Ads | No ads |
| App access | Reviewer login instructions |
| Countries | Same exclusions as Apple |

## 6. The crypto question: why Phantom and MetaMask aren't the whole answer

Phantom and MetaMask are general wallets: they hold coins and let you connect anywhere. Ownback **helps people buy tokenized stocks**, which a reviewer may see as an exchange or a broker. That matters because:

- **Apple** added *crypto exchanges* to the "highly regulated" list in Nov 2025 (5.1.1(ix)): the app must be submitted by the legal entity offering the service. Under 3.1.5, App Review has asked crypto apps to show licenses or partnerships for each region. Expect a round of questions; the answer is the non-custodial design plus your legal opinion.
- **Google** requires a license, country by country, for *custodial* exchanges and wallets (US: FinCEN MSB; EU/EEA: MiCA CASP; Indonesia, Hong Kong, UAE, Korea and others). Non-custodial wallets are out of scope. Ownback's design (the user's own wallet, user-signed buys, a vault that can only pay the user) is the reason it can claim non-custodial. Keep it that way.
- **India** (the team is in Mumbai): since 2023, providers of virtual-digital-asset services to Indian users must register with **FIU-IND** under PMLA, offshore companies included, and the government has had unregistered exchanges pulled from both stores. Ask the lawyer whether Ownback is such a provider. Until you have an answer, leave India out of the countries list.
- **Tokenized stocks** carry the issuer's own restrictions (no US persons, and more). The store country lists must be no wider than the issuer's.

Legal documents needed before submitting: **Privacy Policy** (missing), **Terms** reviewed by a lawyer (the page itself says legal must review it), the **Risks** page (exists), an account-deletion page, and a support contact. Apple's standard EULA is fine unless the lawyer wants a custom one.

This is a checklist, not legal advice. Get a lawyer who knows crypto and securities rules for the countries you pick.

## 7. Release steps

Step by step, with every field and file: [18 · Store release](18-store-release.md).

1. Build: `eas build --platform all` (EAS manages signing keys).
2. iOS: `eas submit` → TestFlight internal testers → external testers (a light beta review) → submit for App Review.
3. Android: `eas submit` → Internal testing → Closed testing → Production with a staged rollout (for example 10%).
4. First review: Apple usually takes 1–3 days, Google a few hours to 7 days. Expect a follow-up on crypto from Apple.
5. Afterwards: JS-only fixes can go out through EAS Update without store review. Anything that changes the app's purpose or native code goes through review again.

## 8. Build order

1. ✅ Backend bearer auth (§3.1): spec, code, tests (`backend/test/bearer-session.test.ts`).
2. ✅ `mobile/`: Expo app, Privy login, keychain session, the WalletBridge.
3. Screens in user-flow order: onboarding → home → add → buy → holdings → settings → markets. Each one shows its own confirm step before signing: Privy's native SDK has no confirm sheet.
4. Account deletion + Privacy Policy (both platforms need them, the web too).
5. Push, charts, biometrics.
6. Store submission (§5).

## 9. Running it

Privy's native SDK needs a development build (not Expo Go). In `mobile/`: copy `.env.example` to `.env.local` and fill the Privy app ID and the mobile **client ID** (Privy dashboard → App clients; add bundle ID `tech.ownback.app` and URL scheme `ownback`). Then `npx expo run:ios` (needs Xcode) or `npx expo run:android`, or `eas build --profile development`.
Checks: `npx tsc --noEmit`, `npx expo-doctor`.
