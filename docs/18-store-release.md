# 18 · Releasing the mobile app: Privy, builds, Google Play, App Store

A step-by-step runbook. Why the app is built this way, and the legal and crypto background, is in [17](17-mobile-apps.md). Everything here is done by a human: agents never create accounts or handle keys ([AI_BUILD](AI_BUILD.md#credentials-humans-only)).

Fixed values used below:

| Thing | Value |
|---|---|
| App name | Ownback |
| iOS bundle ID / Android package | `tech.ownback.app` (can't be changed after the first store upload) |
| URL scheme (OAuth return) | `ownback` |
| Build tool | EAS (Expo Application Services), config in [mobile/eas.json](../mobile/eas.json) |

## 0. Before you start (order matters: these take days)

1. **Company + D-U-N-S number.** Both stores need an organization account for a finance/crypto app. Ask for a free D-U-N-S at dnb.com using the company's exact legal name and address. Takes about 5–14 days.
2. **Lawyer sign-off** on the countries to list and on licensing (India FIU-IND, EU MiCA, issuer restrictions): [17 § 6](17-mobile-apps.md#6-the-crypto-question-why-phantom-and-metamask-arent-the-whole-answer), docs/03 O12.
3. **Web pages that must be live before you submit:**
   - `https://app.ownback.tech/privacy`: Privacy Policy (doesn't exist yet: O13)
   - `https://app.ownback.tech/terms` (exists, needs legal review) and `/risks` (exists)
   - `https://app.ownback.tech/delete-account`: how to delete your account and data (doesn't exist yet; Google requires a web page)
   - A support URL or email
4. **In the app:** account deletion in Settings (Apple requires it in-app), and real screens instead of the placeholder (Apple rejects apps that look unfinished).
5. **The live API must have the bearer-session change** (commit `b545110` or later). Check `GET /api/health` → `commit`.

## 1. Privy dashboard (dashboard.privy.io)

Use the same Privy app as the web, so a user has the same wallets on web and phone.

1. **Settings → Basics:** copy the **App ID** → `EXPO_PUBLIC_PRIVY_APP_ID`.
2. **Settings → Clients → New client** (call it "Mobile"):
   - Allowed app identifiers: add `tech.ownback.app` (iOS bundle ID and Android package name).
   - Allowed URL schemes: add `ownback`.
   - For local testing only, also add `host.exp.exponent` if Privy asks for it in dev. Remove it before going live.
   - Copy the **Client ID** → `EXPO_PUBLIC_PRIVY_CLIENT_ID`.
3. **Login methods:** Google on (same as web). For production, use your own Google OAuth credentials (Settings → Login methods → Google → custom credentials) so the Google consent screen says "Ownback", not Privy.
4. **Embedded wallets:** Ethereum and Solana on. "Create on login: users without wallets" is set in code; leave the dashboard default.
5. **Networks:** Arc (5042) is passed in code (`supportedChains`). Nothing to add unless Privy shows Arc as blocked, then allow it.
6. **Security:** keep "Require user confirmation" on for the web. The native SDK shows no sheet, so the app does its own confirm step and a Face ID check.

## 2. Env values

Three public values; nothing secret ships in the app ([backend/README § Env](../backend/README.md#env)).

| Name | Value |
|---|---|
| `EXPO_PUBLIC_API_URL` | `https://app.ownback.tech/api` (the web origin's proxy, so geo-blocking still works) |
| `EXPO_PUBLIC_PRIVY_APP_ID` | from §1.1 |
| `EXPO_PUBLIC_PRIVY_CLIENT_ID` | from §1.2 |

- Local: copy `mobile/.env.example` to `mobile/.env.local` (git-ignored).
- EAS builds: set them once per environment, from `mobile/`:

```bash
npx eas-cli env:create --environment production --name EXPO_PUBLIC_API_URL --value https://app.ownback.tech/api --visibility plaintext
```

Repeat for the two Privy names, and for the `preview` and `development` environments.

Backend: no new env. Prod CORS doesn't matter for the app (native requests aren't browser requests).

## 3. Expo / EAS account

1. Create a free account at expo.dev, as an **organization** (for example "ownback") so others can be added later.
2. From `mobile/`:

```bash
npx eas-cli login
```

```bash
npx eas-cli init
```

`init` links the project and writes `extra.eas.projectId` into `app.json`. Commit that change.

## 4. Test on your own phone first

```bash
npx eas-cli build --profile development --platform android
```

Install the APK from the link EAS prints, then run `npx expo start` and open the app. For iPhone: `npx eas-cli device:create`, register your phone, then build `--platform ios` with the same profile. Check: Google login → home shows your name and balance → sign out → sign in again.

## 5. Apple App Store

### 5.1 Accounts (once)

1. **Apple Developer Program**, enrolled as an **Organization** at developer.apple.com/programs/enroll. Needs the D-U-N-S number, a website on the company's domain, and the legal authority to sign for the company. $99/year. Verification takes about 1–2 weeks.
2. **App Store Connect → Business:** accept the Paid/Free agreements, and add bank and tax details (needed even for a free app in some regions).
3. **App Store Connect API key**, so EAS can upload without your password: Users and Access → Integrations → App Store Connect API → generate a key with "App Manager" role. Download the `.p8` (only once), note the Key ID and Issuer ID. EAS asks for these on the first `submit`. Keep the `.p8` out of git (`mobile/.gitignore` already ignores `*.p8`).

### 5.2 Create the app record

App Store Connect → Apps → **+** → New App:

| Field | Value |
|---|---|
| Platform | iOS |
| Name | Ownback (must be unique on the store; have a fallback like "Ownback: own what you buy") |
| Primary language | English (U.K.) or English (U.S.) |
| Bundle ID | `tech.ownback.app` (register it first under Certificates, IDs & Profiles if it isn't listed; EAS also creates it on the first build) |
| SKU | `ownback-ios` (internal, anything unique) |

### 5.3 Build and upload

```bash
npx eas-cli build --profile production --platform ios
```

EAS creates the distribution certificate and provisioning profile for you (say yes when it asks). The output is an `.ipa`.

```bash
npx eas-cli submit --profile production --platform ios --latest
```

This uploads the `.ipa` to App Store Connect. It shows up under TestFlight in about 10–30 minutes after Apple processes it. Export compliance is answered by `ITSAppUsesNonExemptEncryption = false` in `app.json`.

### 5.4 TestFlight

1. TestFlight → Internal Testing → add yourself and the team (up to 100, no review).
2. External testers (up to 10,000) need a short beta review: fill in "What to test" and the reviewer login.

### 5.5 Listing (App Store Connect → the app → the version)

| Field | What to put |
|---|---|
| Category | Primary **Finance** |
| Subtitle (30 chars) | e.g. "Own a share of what you buy" |
| Description, keywords (100 chars), promotional text | From the product copy. No promises of returns; say "not available in the US" |
| Screenshots | **6.9" iPhone** (1320×2868 or 1290×2796), 3–10 of them. iPad not needed (`supportsTablet: false`) |
| App icon | 1024×1024 PNG, no transparency: taken from the build (`mobile/assets/icon.png`; replace the Expo placeholder with the Ownback logo) |
| Privacy Policy URL | `https://app.ownback.tech/privacy` |
| Support URL | your support page |
| Age rating | Answer the questionnaire; no gambling, no contests. Set the minimum age to **18+** |
| App Privacy | Contact info (email), Identifiers (user ID), Financial info (balances, purchase history), Purchases. Linked to the user: yes. Tracking: no. Ask the lawyer about receipt photos (sent to the AI, not stored) |
| Pricing | Free |
| Availability | All regions **except the United States** and any country the lawyer or the issuers rule out |
| App Review → Sign-in info | A test Google account with a small balance, and its password |
| App Review → Notes | See §7 |

Then **Add for Review → Submit**. A first review usually takes 1–3 days. Expect a question about crypto (guidelines 3.1.5 and 5.1.1(ix)); answer it in Resolution Center with the §7 text and your legal opinion.

## 6. Google Play

### 6.1 Accounts (once)

1. **Google Play Console** at play.google.com/console, choose **Organization**. Needs the D-U-N-S number, an organization website, and ID checks. $25 once. Organization accounts don't have the "12 testers for 14 days" rule that new personal accounts have.
2. Verify the developer's contact phone and email. Note: the organization's name and address are shown publicly on the store listing.
3. **Service account key** so EAS can upload: Play Console → Setup → API access → link a Google Cloud project → create a service account → grant it "Release manager" on the app → create a JSON key. EAS asks for this file on the first `submit`. Keep it out of git.

### 6.1b What the release build contains

- Android asks for exactly: Internet, camera (snap a receipt), microphone (voice note), biometrics (confirm before signing), vibrate. Storage, overlay and background-media permissions are stripped in `app.json` (`android.blockedPermissions`), so there's no foreground-service or photo-permission declaration to fill in. Photos come through the system photo picker, which needs no permission.
- Demo mode (`EXPO_PUBLIC_MOCKS=1`) only works in dev builds (`__DEV__`); a production build always talks to the real API.
- Markets is off in production builds unless `EXPO_PUBLIC_MARKETS=1` is set in the EAS `production` environment.
- No Android SDK is needed on your Mac: `eas build` compiles in Expo's cloud.

### 6.2 Create the app

All apps → **Create app**: name Ownback, default language, **App**, **Free**, accept the declarations.

### 6.3 Build and the first upload (manual, once)

```bash
npx eas-cli build --profile production --platform android
```

EAS creates and keeps the upload keystore (say yes). The output is an `.aab` (Android App Bundle; Play doesn't accept APKs for new apps).

Google's API can't upload an app's very first build, so the first one goes in by hand: download the `.aab` from the EAS build page → Play Console → Testing → **Internal testing** → Create release → upload the `.aab` → accept **Play App Signing** → save and roll out to internal testers.

From the second build on:

```bash
npx eas-cli submit --profile production --platform android --latest
```

This uploads to the internal track as a draft (`eas.json`); promote it in Play Console.

### 6.4 App content (Policy → App content): every item must be done

| Section | What to put |
|---|---|
| Privacy policy | `https://app.ownback.tech/privacy` |
| App access | "All or some functionality is restricted" → the test Google account and steps |
| Ads | No ads |
| Content rating | IARC questionnaire: category "All other app types"; no gambling or simulated gambling |
| Target audience | 18 and over only |
| Data safety | Same facts as Apple's App Privacy: collected (email, user ID, financial info, purchase history), encrypted in transit: yes, users can request deletion: yes + link `/delete-account`. **Photos** and **Voice or sound recordings**: collected, *processed ephemerally* (receipt photo / voice note is read and deleted, never stored), not shared, required only for that feature |
| **Financial features** | Tick the crypto features that apply. Describe the app as a **non-custodial** wallet: users hold their own keys, sign every buy, and Ownback can't move their funds. Google's crypto-exchange licensing policy excludes non-custodial wallets |
| Government app, news, health, COVID | No |
| Account deletion | `https://app.ownback.tech/delete-account` |

### 6.5 Store listing (Grow → Store presence → Main store listing)

| Field | What to put |
|---|---|
| App name (30 chars) | Ownback |
| Short description (80 chars) | e.g. "A small share of every purchase, saved toward owning the companies you buy from" |
| Full description (4,000 chars) | Product copy plus "Not available in the US. Not financial advice." |
| App icon | 512×512 PNG, 32-bit, under 1 MB |
| Feature graphic | 1024×500 PNG/JPG |
| Phone screenshots | 2–8, 16:9 or 9:16, each side 320–3840 px (1080×1920 works) |
| Category | **Finance** |
| Contact email, website | support email; ownback.tech |

### 6.6 Countries and release

1. Production → Countries/regions: add only the approved countries; leave out the United States.
2. Production → Create release → promote the tested build from Internal testing → **staged rollout** (e.g. 10%) → Send for review. Reviews take a few hours to about 7 days.

## 7. Reviewer notes (paste into both stores)

> Ownback is a non-custodial app. Each user signs in with Google and gets their own embedded wallet (Privy). A small share of each purchase the user records goes into their own vault contract on the Arc network, which can only pay the user. Buying tokenized assets always needs the user's explicit approval and signature in the app; Ownback can't move user funds. Trades are executed on Jupiter, a third-party Solana exchange. The app is not offered in the United States or other restricted regions. There are no in-app purchases of digital content. Test login: [Google account] / [password]. The account has a small USDC balance so you can try a full buy.

## 8. Files checklist

| File / value | Where it comes from | Where it goes | In git? |
|---|---|---|---|
| `.ipa` | `eas build -p ios` | App Store Connect (via `eas submit`) | No |
| `.aab` | `eas build -p android` | Play Console (first by hand, then `eas submit`) | No |
| App Store Connect API key `.p8` + Key ID + Issuer ID | App Store Connect | EAS (asked on first submit) | **Never** |
| Google service account `.json` | Google Cloud / Play Console | EAS (asked on first submit) | **Never** |
| iOS certificate + profile, Android upload keystore | Created and stored by EAS | EAS servers (`eas credentials` to download a backup) | **Never** |
| App icon 1024×1024 | Brand kit | `mobile/assets/icon.png` | Yes |
| Play icon 512×512, feature graphic 1024×500 | Brand kit | Play listing | Optional |
| Screenshots | Simulator / phone | Both listings | Optional |
| Privy App ID, Client ID, API URL | §1, §2 | `mobile/.env.local` and EAS env | Only `.env.example` (names) |

## 9. Every later release

1. Bump nothing by hand: `appVersionSource: remote` + `autoIncrement` handle build numbers. Change `version` in `app.json` for a user-visible version (1.0.0 → 1.1.0).
2. `npx eas-cli build --profile production --platform all`
3. `npx eas-cli submit --profile production --platform all --latest`
4. iOS: pick the build in the new version → Submit for review. Android: promote internal → production, staged rollout.
5. Before each release: the live API's `/api/health` commit includes every backend change the app needs.
