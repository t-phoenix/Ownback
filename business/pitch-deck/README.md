# Ownback pitch deck

14-slide story deck: from an iPhone receipt to "own a piece of it".

- **Share this for EthGlobal Spotlight:** [`Ownback · EthGlobal Spotlight.pdf`](./Ownback%20·%20EthGlobal%20Spotlight.pdf)
- **Regenerate PDF:** `node export-pdf.mjs` (needs Google Chrome + ImageMagick). Screenshots each slide at exact 1920×1080 with a fixed header/body/footer shell so footers never overlay content.
- **Live deck (view / present):** https://claude.ai/artifact/8dkUKzrSxgjTPLfXZR1y3a
- **Built with:** HTML slides on a 1920×1080 canvas; speaker notes live in `<aside>` and are stripped from the shareable PDF.

## Files

- `deck.json`: slide order, sections, fonts.
- `export-pdf.mjs`: builds `export/spotlight-deck.html` and prints the Spotlight PDF.
- `slides/<id>.html`: one file per slide, in the order below.

| # | id | Headline |
|---|---|---|
| 1 | cover | Own what you buy. |
| 2 | receipt | Yesterday, you bought an iPhone. |
| 3 | oneway | Apple got ₹79,900. You got a receipt. |
| 4 | inside | It paid six winners, not one. |
| 5 | idea | What if a slice came back to you as shares? |
| 6 | follow | Your 5% becomes $47.75, split across all six. |
| 7 | screens | One snap. One signature. |
| 8 | trust | Nothing moves until you sign. |
| 9 | stack | Three networks do the work for you. |
| 10 | live | And it already works, with real money. |
| 11 | field | Others saw it too, but stopped at the brand. |
| 12 | model | We earn only when you own. |
| 13 | next | From one wallet to 1,000 owners. |
| 14 | close | So next time you buy something, own a piece of it. |

## Images

Slides use `/_blob/<id>` URLs, which work only inside the artifact. The source files are already in the repo:

| Blob id | Source |
|---|---|
| e91d4c0f1e807631f4a34eaebf36398f | docs/screenshots/03-confirm.png |
| 28f72386e8404f060729869723f2cb75 | docs/screenshots/04-jars.png |
| d003fa831150dd10d9994e99d95e4697 | docs/screenshots/05-buy-review.png |
| c4e15d44cb4cc0250e76d3810777ee81 | docs/screenshots/06-buy-done.png |
| 9fba9c6ba6162e5d33758b576b205a44 | frontend/public/creatives/receipt.webp |
| cc959e436546a5d79b520a34e9005e26 | frontend/public/creatives/jar.webp |
| 3a2ba19f1ed5612e3c9ccce61148d106 | frontend/public/creatives/coin.webp |

## Brand and sources

- Ledger Green tokens from `frontend/design-tokens.md`. Fonts: Bricolage Grotesque, Source Sans 3, JetBrains Mono.
- Figures come from `docs/tx-log.md` (mainnet vault, $0.30 → AAPLx smoke test), `docs/01` (example split) and `business/funding-roadmap.md` (competitors, revenue, gates, ask).

## Spotlight close

Close slide ask is framed for ETHGlobal Spotlight (audience + feedback → 1,000 owners), with `ownback.tech` and Abhinil Agarwal on the footer.
