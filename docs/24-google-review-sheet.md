# 24 · Google review sheet: opening Gmail Connect to everyone

Draft answers and a checklist for Google's review of `gmail.readonly`. Console clicks are in [23](23-console-setup-and-manual-tests.md); what the app does is in [22](22-gmail-insights-build-spec.md). **Before sending, check every sentence against the live app.** A claim the reviewer can't reproduce is the easiest way to fail.

## Where you stand at each stage

| Stage | Who can connect | Catch |
|---|---|---|
| Testing | Up to 100 people you list | Each must reconnect every 7 days |
| **In production, not verified** (use this now) | Anyone, up to **100 new people** | A "Google hasn't verified this app" screen. The 100 is for the project's whole life: disconnecting doesn't free a place |
| Verified | Everyone | A security assessment every year |

Use a separate test project for your own accounts so they don't use up places. Apply well before 100: the review can take several weeks, then the lab needs its own time.

## The risk to know first

Google lists the kinds of app allowed to use this permission: email clients, backup, productivity, and services that report on or monitor email **for the user's benefit** (it names travel, flight and package tracking). Expense apps aren't named. So lead with what helps people with their mail: purchases, renewals, return deadlines, unpaid bills and refunds in one place. Don't lead with investing. Don't hide it either: say it plainly when asked (answer 6).

## Check before you apply

**App**
- [ ] The real project (`ownback-prod`) has only `openid`, `email` and `gmail.readonly`
- [ ] Gmail works on `app.ownback.tech` for at least one account outside the team
- [ ] All Gmail and Credit manual tests in [23 § G](23-console-setup-and-manual-tests.md#g-manual-tests) pass
- [ ] The connect card shows what is read, the 0G note and the Limited Use sentence
- [ ] Settings → Disconnect Gmail works, and Ownback disappears from the Google Account page
- [ ] `lib/lend` has no Gmail code (an automated test checks this)

**Website**
- [ ] `https://www.ownback.tech/privacy` opens and matches the app's policy
- [ ] The home page says what Ownback does and, in a sentence or two, why it asks for Gmail. *Not added yet on purpose: add it when Gmail is switched on, so the site doesn't promise something people can't use*
- [ ] The home page shows without signing in and links to the privacy policy
- [ ] Name and logo are the same on the website, in the app and on Google's consent screen

**Accounts**
- [ ] `ownback.tech` is verified in Search Console by an Owner or Editor of the project
- [ ] Support and developer emails are read every day. Google asks its questions there
- [ ] A reviewer login for Ownback that is not tied to your phone, with a few sample invoices in its Gmail

## Answers to paste

**1. What does your app do?**
> Ownback helps people keep track of what they buy. With Gmail connected, it finds the user's own invoices, receipts, orders and refunds, and shows them as one list with spending totals, upcoming renewals, bills still to pay and return deadlines. Users can also set aside a small share of a purchase to invest in the companies behind it.

**2. Why do you need gmail.readonly?**
> The amount, items, tax and due dates are in the body of the email or in an attached PDF. When the user presses "Fetch new invoices", we run a Gmail search for purchase emails and read the sender, subject and date of the results, and whether they were sent to a mailing list, to build a list. We open an email only when the user chooses it. We never send, change, label or delete mail.

**3. Why won't a narrower scope work?**
> gmail.metadata doesn't return the body or attachments, and it doesn't allow the search parameter, so we would have to go through the whole mailbox. gmail.readonly is the narrowest scope that can search and read an invoice. We don't request modify, compose or send.

**4. What do you store, and what do you not store?**
> We store purchase details: shop, date, items, amounts, tax, currency, order and invoice numbers, payment method type, due, renewal and return dates, a category, whether the sender was authenticated, and the message ID. We don't store the subject, body, snippet, attachments, postal address, phone number or card digits. For health and other sensitive purchases we keep only the date and amount. Refresh tokens are encrypted with Google Cloud KMS.

**5. Do you use AI? Do you train models with this data?**
> Yes, to read an invoice, and only for emails the user picks. The text goes to a private model on 0G, which returns the purchase details. Neither we nor the provider keeps the text, and nothing is used to train or improve any model. The model has no tools and can't take actions. Every total is compared with the email's own text, and a mismatch is shown to the user to confirm.

*Get 0G's written confirmation of "not kept, not used for training" before sending this one, and keep it with your records.*

**6. Is Gmail data used for investing, lending or advertising?**
> A user can choose one of their invoices and ask us to suggest the companies behind it. That creates a draft the user must review, and any purchase needs the user's own wallet approval. Gmail data is never used for loans, credit decisions, advertising or marketing, and is never sold.

**7. Who receives the data?**
> Only the services that run the feature: Render (our server), Neon (our database), Google Cloud KMS (token encryption) and 0G (reads the emails the user picked). No person at Ownback reads user email.

**8. How does a user delete their data?**
> Settings → Disconnect Gmail revokes our access at Google at once and deletes the token. The user chooses whether to delete the saved invoices as well. Single invoices can be forgotten, and deleting the account deletes everything except payment records.

**9. Limited Use statement** (already in the app and policy)
> The use of information received from Gmail APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements.

**If they say the app type isn't allowed:** ask which rule applies, repeat answer 1, and point to renewals, bills, returns and refunds as the reporting the user gets about their own mail. If they still refuse, don't re-apply under a different description. The 100 places keep working while we decide.

## Video script (about 3 minutes)

Upload to YouTube as **Unlisted**, in English. Use a mailbox with sample invoices only, and check that no key or private email is visible.

**Google's rules for the recording** (from the form, 26 Dec 2026):
- Don't switch an unverified permission on for the public just to record. Use a staging or local copy, or a separate test project.
- Show the "Google hasn't verified this app" screen. Don't cut it out.
- Show **every** OAuth client in the project you submit. Keep exactly one client in `ownback-prod`, and delete unused ones.

**How we do it:** run Ownback on your computer with the `ownback-prod` client ID and secret in `backend/.env`. For the recording, add `http://localhost:3000/api/gmail/callback` to that client and remove it afterwards. Then the video shows the same client Google is reviewing.

| # | Show | Say |
|---|---|---|
| 1 | `www.ownback.tech`, then click Privacy | "This is Ownback, and this is our privacy policy on the same domain." |
| 2 | Sign in to Ownback on `localhost:3000`, open Receipts → Invoices | "Here the user can connect Gmail. This text explains what we read and keep." |
| 3 | Press Connect Gmail. Show the "Google hasn't verified this app" screen, then **Advanced → continue**. **Pause on the consent screen**: app name, permission, and the address bar with `client_id=` readable | "We ask for one Gmail permission: read-only." |
| 4 | Allow. The fetch runs; open Fetch history | "We search for purchase emails. The user can see each time we looked." |
| 5 | Tick two invoices, press Read, show the price and maximum, confirm | "We open only the emails the user picks." |
| 6 | Open one invoice, then Open in Gmail side by side | "These are the details we keep. The email itself stays in Gmail." |
| 7 | Insights: spending, renewals, still to pay, returns | "This is what the user gets from it." |
| 8 | Fill my jars on one invoice, stop at the review screen | "The user can also choose to invest a share. Nothing happens without their approval." |
| 9 | Settings → Disconnect and delete, then the Google Account page without Ownback | "Disconnecting removes our access and the data." |

## The order

1. Finish the checks above.
2. **Branding** → verify → publish. Wait for the tick.
3. **Verification Center** → data access → paste answers 2 and 3, add the video link, submit.
4. Answer each email from Google in the same thread, within a day or two.
5. **When Google says so, not before**, start the security assessment (below).
6. Send the lab's letter to Google. When approved, check that the warning screen is gone.
7. Set a reminder for 10 months later to renew.

Changing the scopes, app name, logo or domains later can start a new review.

## Getting ready for the security assessment

Google doesn't publish a price; ask two or three [authorized labs](https://www.appdefensealliance.org/certification/authorized-labs) for quotes. Expect them to ask about:

| Topic | What we have | Still to do |
|---|---|---|
| Tokens at rest | Cloud KMS, bound to the user | Confirm the key's level is HSM |
| Sign-in to Google | PKCE; sealed 10-minute state; must finish as the same signed-in user | |
| Access between users | Every query is filtered by user; automated tests with a second user | |
| Logs | IDs only; a test checks that email text never reaches the database or logs | Check Render's own logs after the first real fetch |
| Deleting data | In-app disconnect, per-invoice, account | |
| Hostile email | The AI has no tools, a fixed answer format and a total check | Run 20 real invoices through it |
| Web security headers | Basic set | **No Content-Security-Policy yet.** Likely to be raised |
| Dependencies | Lock files | Run an audit and fix high findings |
| Staff access | You only | Turn on 2-step sign-in for Google Cloud, Render, Neon, Vercel, GitHub |
| Incident plan | Not written | One page: who acts, how to turn Gmail off (`GMAIL_ENABLED=0`), how to tell users |

## Sources

[Restricted scope verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification) · [Workspace user data policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy) · [App audience and user limits](https://support.google.com/cloud/answer/15549945) · [Security assessment](https://support.google.com/cloud/answer/13465431)
