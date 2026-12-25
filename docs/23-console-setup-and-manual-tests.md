# 23 · Console setup and manual tests

For [22](22-gmail-insights-build-spec.md). You do these in your browser: agents never create accounts or handle real keys. Paste secrets only into Render or Vercel, never into chat, Git or a screenshot. Button names come from the providers' help pages and may differ slightly on screen.

## Order

| When | Do |
|---|---|
| **1. Now** | A1 test project, A2 domain, C treasury address |
| **2. Test on your computer** | E values in your local `backend/.env`, then the Gmail tests in G |
| **3. Go live for up to 100 people** | A3 real project, B KMS, D 0G, E Render, Vercel and Neon, H switch on |
| **4. Open to everyone** | A4 with the [review sheet](24-google-review-sheet.md) |
| Not needed until x402 is built | F Coinbase |
| After Google writes to you | A5 security assessment |

## A. Google: Gmail

### A1. Test project

1. Open [console.cloud.google.com](https://console.cloud.google.com), project picker → **New project** → `ownback-gmail-test`.
2. **APIs & Services → Library** → search **Gmail API** → **Enable**.
3. **Google Auth Platform → Branding**: app name `Ownback (test)`, support email, developer contact.
4. **Audience**: user type **External**, status **Testing**. Under **Test users**, add your Gmail addresses.
5. **Data Access → Add or remove scopes**: add only `https://www.googleapis.com/auth/gmail.readonly`, `openid` and `email`. Save.
6. **Clients → Create client → Web application**. Authorized redirect URIs, exactly:
   - `http://localhost:3000/api/gmail/callback`
   - your staging address + `/api/gmail/callback`, if you have one
7. Copy the client ID and secret into your **local or staging** backend environment as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

In Testing, only listed people can connect (100 at most) and each must reconnect every 7 days.

### A2. Prove you own the domain

1. Open [Search Console](https://search.google.com/search-console) with a Google account that is an **Owner or Editor** of the Cloud project.
2. **Add property → Domain** → `ownback.tech`. Copy the TXT record.
3. Add it at your domain's DNS provider, wait, then click **Verify**. Leave the record in place.

### A3. Real project

1. Create `ownback-prod` and repeat A1 steps 2, 3, 5 and 6 with the name `Ownback`, your logo, and the redirect `https://app.ownback.tech/api/gmail/callback` only.
2. **Branding**: home page `https://www.ownback.tech`, privacy policy `https://www.ownback.tech/privacy`, terms, authorized domain `ownback.tech`. Google wants the policy on the same domain as the home page; today it lives on `app.`, so the build adds it to `www.` too.
3. **Audience → Publish app**. People now see a "Google hasn't verified this app" screen (**Advanced → Go to Ownback**), and at most 100 new people can connect for the life of this project until Google approves it. Connections no longer end after 7 days. Keep your own test accounts on the test project so they don't use up places.
4. **Branding → Verify branding**, then **Publish branding** within 7 days of it passing.

### A4. Ask for Gmail approval

The full checklist, answers and video script are in the [review sheet](24-google-review-sheet.md). Use its wording; the notes below are the short version.

**Google Auth Platform → Verification Center** → start the data access request. Prepare:

- **Why you need the scope** (edit so it is true on the day):
  > Ownback finds a user's own invoices, receipts and refunds in Gmail and shows them in one place: spending reports, upcoming renewals, closing return windows and refunds still owed. It searches for purchase emails, then opens only the ones the user picks. It keeps the purchase facts and never the email, subject or attachments.
- **Why not a narrower scope:**
  > `gmail.metadata` can't read the message body or attachments, where the amount and items are, and it doesn't allow search. We need read-only access and never send, change or delete mail.
- **AI use:** say that a private 0G model reads the selected email to extract facts, that nothing trains a model, and that connected AI tools see facts only if the user turns that on.
- **Investing and loans:** say that users can choose to set money aside in companies behind their purchases, and that Gmail data is never used for loans or credit decisions.
- **Limited Use statement:** copy the exact sentence from [Google's policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy) onto the website and the connect screen, not only the privacy policy.
- **Video**, uploaded to YouTube as **Unlisted**, in English:
  1. Home page and privacy link.
  2. Sign in to Ownback, tap Connect Gmail.
  3. The Google consent screen with the app name, and the address bar showing the **client ID**.
  4. Finding invoices, choosing some, reading them.
  5. Insights, renewals, returns and refunds, and Open in Gmail.
  6. Disconnect and delete the data.

Watch the support and developer emails, since Google asks its questions there. It says this can take several weeks.

### A5. Security assessment

1. **Wait for Google to tell you to start.**
2. Ask two or three labs on the [authorized list](https://www.appdefensealliance.org/certification/authorized-labs) for a price. Ask which assurance level applies, whether a small app qualifies for a lower price, and whether retesting is included. Google's Health API page gives $500 to $4,500 for its own assessments; treat that as a rough guide only.
3. Send the lab the staging address, a test account and docs 06, 10 and 22.
4. Fix findings, get the letter, send it to Google. Set a yearly reminder for 10 months later.

## B. Google Cloud KMS (locks the Gmail tokens)

Google asks for keys to be held in a hardware module or equivalent key service. Do this once in each project.

1. **Billing**: link a billing account (KMS needs one) and set a small budget alert.
2. **APIs & Services → Library → Cloud Key Management Service API → Enable**.
3. **Security → Key Management → Create key ring**: `ownback`, in a region near your Render server.
4. **Create key**: `gmail-tokens`, protection level **HSM**, purpose **Symmetric encrypt/decrypt**, rotation 90 days.
5. **IAM & Admin → Service Accounts → Create**: `ownback-backend`. Give it **no** project role.
6. Open the **key** → **Permissions → Grant access** → that service account → **Cloud KMS CryptoKey Encrypter/Decrypter**.
7. Service account → **Keys → Add key → JSON**. Turn the file into one line with the command below, put that in Render as `GCP_SA_KEY`, then delete the downloaded file. The command copies the line to your clipboard and doesn't show it. If your organisation blocks key files, stop and tell me.
8. Key → **Copy resource name** → Render as `GCP_KMS_KEY`.

```bash
base64 -i ~/Downloads/YOUR-KEY-FILE.json | tr -d '\n' | pbcopy
```

Never destroy an old key version while people are connected, or they will all have to reconnect.

## C. Treasury address

1. Choose an EVM wallet you already control and can sign with on **both Arc and Base**. A hardware wallet is best. A smart wallet or an exchange deposit address won't do.
2. Check that it isn't the keeper, relayer, deployer or rewards payout address.
3. Set the **public address only** as `OWNBACK_TREASURY_EVM` (Render) and `NEXT_PUBLIC_OWNBACK_TREASURY_EVM` (Vercel). Compare every character. Never enter its private key anywhere.

## D. 0G

1. Open [pc.0g.ai](https://pc.0g.ai) → **Dashboard → API Keys**. Create a separate key for production, default trust mode **Private**.
2. Put it in Render as `OG_API_KEY`.
3. Add funds. User payments don't reach 0G by themselves; you refill it from the treasury. The admin page will show unused credit against AI spend.

## E. Render and Vercel values

**Render** → backend service → **Environment**

| Name | Value |
|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | A3 |
| `GCP_KMS_KEY`, `GCP_SA_KEY` | B |
| `TOKEN_ENC_KEY` | Keep it if set. Otherwise 32 random bytes in base64 (command below) |
| `OWNBACK_TREASURY_EVM` | C |
| `AI_FEE_BPS` | `1000` (10%) |
| `AI_FREE_GRANT_USD6` | `50000` ($0.05) |
| `AI_HOUSE_DAILY_USD6` | `5000000` ($5 a day for free credit and failures) |
| `AI_CREDIT_ENABLED`, `GMAIL_ENABLED` | `0` until the manual tests pass, then `1` |

**Vercel** → frontend project → **Settings → Environment Variables**: `NEXT_PUBLIC_OWNBACK_TREASURY_EVM`, then redeploy.

```bash
openssl rand -base64 32
```

**Neon**: before the migration, create a branch of production as a restore point, run the migration on a staging branch first, then on production.

## F. Coinbase (x402 lookup)

1. Open [portal.cdp.coinbase.com](https://portal.cdp.coinbase.com), create a project `ownback`.
2. **API Keys → Create** a secret API key. The lookup only needs payment checking, so don't enable trading or transfer permissions.
3. Put the ID and secret in Render (table above). Discovery listing happens after the first paid call.

## G. Manual tests

Use your own accounts and small amounts. Record hashes in `docs/tx-log.md`.

**Gmail**
- [ ] Connect on iPhone Safari, Android Chrome, the installed web app and laptop.
- [ ] Press Cancel at Google, and untick the Gmail permission: both explain what happened.
- [ ] Press **Fetch invoices**, then choose Last 12 months. Close the app halfway; it carries on.
- [ ] Press **Fetch new invoices** again: only newer mail is added. Last checked and Fetch history are right.
- [ ] Compare 30 invoices with the real emails: total, currency, date, shop, items.
- [ ] Remove Ownback in your Google Account: the app says "Reconnect" and past facts stay.
- [ ] Disconnect with "delete my data": the list and Insights are empty.
- [ ] Sign in as a second user: none of the first user's invoices appear.

**Credit (real money, about $5)**
- [ ] Pay $0.10: the wallet screen shows the right address and amount; credit rises by $0.09.
- [ ] Pay $4: credit rises by $3.60 and the treasury receives $4.
- [ ] Close the app right after signing: credit still arrives once.
- [ ] Try a job larger than your credit: it doesn't start and offers the exact difference.
- [ ] After a job, the charge is no more than the quoted maximum.
- [ ] Compare one day's charges with the 0G dashboard.

**Insights and jars**
- [ ] One invoice, five picked, a week, a month, all: totals match a hand count.
- [ ] A refund lowers spending; a duplicate isn't counted twice; two currencies add up.
- [ ] Fill jars from a selection, buy one, cancel another.
- [ ] Two tabs buying the same jar: only one goes through.

**Connected AIs** (not built yet)
- [ ] Claude, ChatGPT and Cursor: connect, ask "what did I spend last month?", propose a jar fill.
- [ ] Gemini and Antigravity: try to connect. Their support isn't confirmed.
- [ ] Gmail facts are hidden until you turn the switch on.
- [ ] Open a proposal signed out, after 30 minutes, and twice: none of these move money.
- [ ] Disconnect the AI: its next request fails.

**x402** (not built yet)
- [ ] Call it without paying: 402 with $0.01, Base and your address.
- [ ] Pay once: one answer, and $0.01 in the treasury on Base.

**Accessibility**
- [ ] Finish connect, pay and approve with VoiceOver, then with keyboard only, then at 200% text size.

## H. Turning it on

Production flags, one at a time: `AI_CREDIT_ENABLED` → `GMAIL_ENABLED`, watching errors for a day between each. Setting a flag back to `0` stops that feature without touching saved data. Announce Gmail publicly only after Google approves.
