/**
 * Wireframe demo numbers (docs/03). Used only by /shots for presentable screenshots.
 * shortcut: fixture-only, replace with live seed when demo user has real data
 */
import type { AdminCampaign, AdminPoolDesk, AdminRewards, RewardCampaign, RewardHistory, Rewards, Activity,
  SellSize,
  Balance, Loan, LoanDetail, LoanHistoryPage, LoanMarkets, LoanStocks, Loans, BuyProgress, BuyReview, Candles, ChartRange, GmailRun, GmailState, AiCredit, Insights, Invoice, InvoiceRow, PendingPurchase, Home, Holdings, Jars, MarketBuyReview, MarketDetail, MarketItem, Markets, Me, Purchase, Receipts, Rules, SellReview,
} from "./api";

const u = (dollars: number) => String(Math.round(dollars * 1_000_000));

const NVDA_ICON = "https://xstocks-metadata.backed.fi/logos/tokens/NVDAx.png";

export const SHOT_IDS = {
  purchase: "croma-iphone",
  batch: "batch-apple",
} as const;

export const balance: Balance = {
  totalUsd6: u(234.2),
  byType: { stocksCommodities: u(59.1), stablecoins: u(175.1), crypto: u(0) },
  stale: false,
  pricesAt: "2026-11-07T03:30:00.000Z",
  usdc: { freeUsd6: u(131.5), inJarsUsd6: u(43.6), arrivingUsd6: u(0) },
  loansOwedUsd6: u(40.12),
};

export const me: Me = {
  id: "user_abhi",
  authKind: "privy",
  email: "abhi@ownback.app",
  displayName: "Abhi",
  evmAddress: "0xAbHi0000000000000000000000000000000Own1",
  solAddress: "AbhiSo1111111111111111111111111111111",
  referralCode: "ABHI",
  onboarded: true, rewards: true, loans: true,
};

export const home: Home = {
  balance,
  stats: { receipts: 6, spendingUsd6: u(1842), inJarsUsd6: u(43.6) },
  topHoldings: [
    { assetId: "co:apple", name: "Apple", icon: "https://xstocks-metadata.backed.fi/logos/tokens/AAPLx.png", subtitle: "Maker · AAPLx", qty: "0.18", token: "AAPLx", chain: "solana", valueUsd6: u(42.5), price: { usd6PerUnit: u(236.41), at: "2026-11-09T10:00:00Z", source: "jupiter" } },
    { assetId: "co:tsmc", name: "TSMC", icon: "https://xstocks-metadata.backed.fi/logos/tokens/TSMx.png", subtitle: "Behind · TSMXx", qty: "0.04", token: "TSMXx", chain: "solana", valueUsd6: u(8.2), price: { usd6PerUnit: u(205.1), at: "2026-11-09T10:00:00Z", source: "jupiter" } },
    { assetId: "mat:gold", name: "Gold", icon: "https://xstocks-metadata.backed.fi/logos/tokens/GLDx.png", subtitle: "Material", qty: "0.002", token: "GLDx", chain: "solana", valueUsd6: u(5.1), price: { usd6PerUnit: u(2551.3), at: "2026-11-09T10:00:00Z", source: "jupiter" } },
  ],
  recentReceipts: [
    { id: SHOT_IDS.purchase, shop: "Croma", item: "iPhone 16 Pro", local: { amount: "79900", currency: "INR" }, amountUsd6: u(955), date: "2026-11-06", status: "in_jar", investUsd6: u(47.75) },
    { id: "airpods", shop: "Apple", brand: "apple", logo: "/brands/apple.svg", item: "AirPods Pro", local: { amount: "24900", currency: "INR" }, amountUsd6: u(297.63), date: "2026-11-05", status: "bought", investUsd6: u(14.88) },
  ],
  nextBuy: { at: "2026-11-09T04:30:00.000Z", readyJars: 2 },
};

export const jars: Jars = {
  jars: [
    { assetId: "co:apple", name: "Apple", icon: "https://xstocks-metadata.backed.fi/logos/tokens/AAPLx.png", role: "maker", amountUsd6: u(33.43), readyMinUsd6: u(5), state: "ready", token: "AAPLx", price: { usd6PerUnit: u(236.41), at: "2026-11-09T10:00:00Z", source: "jupiter" } },
    { assetId: "co:tsmc", name: "TSMC", icon: "https://xstocks-metadata.backed.fi/logos/tokens/TSMx.png", role: "supplier", amountUsd6: u(3.18), readyMinUsd6: u(5), state: "filling", token: "TSMXx", price: { usd6PerUnit: u(205.1), at: "2026-11-09T10:00:00Z", source: "jupiter" } },
    { assetId: "co:qualcomm", name: "Qualcomm", icon: "https://xstocks-metadata.backed.fi/logos/tokens/QCOMx.png", role: "supplier", amountUsd6: u(3.18), readyMinUsd6: u(5), state: "filling" },
    { assetId: "co:corning", name: "Corning", icon: "https://xstocks-metadata.backed.fi/logos/tokens/GLWx.png", role: "supplier", amountUsd6: u(3.19), readyMinUsd6: u(5), state: "filling" },
    { assetId: "mat:gold", name: "Gold", icon: "https://xstocks-metadata.backed.fi/logos/tokens/GLDx.png", role: "material", amountUsd6: u(2.39), readyMinUsd6: u(5), state: "filling" },
    { assetId: "mat:silver", name: "Silver", icon: "https://xstocks-metadata.backed.fi/logos/tokens/SLVx.png", role: "material", amountUsd6: u(2.38), readyMinUsd6: u(5), state: "filling" },
  ],
  nextReminderAt: "2026-11-09T04:30:00.000Z",
  estFeesUsd6: u(0.12),
};

export const purchase: Purchase = {
  id: SHOT_IDS.purchase,
  status: "ready",
  source: "image",
  steps: [],
  receipt: {
    shop: "Croma",
    place: "Mumbai",
    date: "2026-11-06",
    items: ["iPhone 16 Pro 256GB"],
    local: { amount: "79900", currency: "INR" },
    fxRate: "83.6649",
    amountUsd6: u(955),
  },
  investUsd6: u(47.75),
  rateBps: 500,
  split: { maker: 70, behind: 20, materials: 10 },
  allocations: [
    { assetId: "co:apple", name: "Apple", icon: "https://xstocks-metadata.backed.fi/logos/tokens/AAPLx.png", role: "maker", tokenized: true, amountUsd6: u(33.43), selected: true, why: "Made the iPhone." },
    { assetId: "co:tsmc", name: "TSMC", icon: "https://xstocks-metadata.backed.fi/logos/tokens/TSMx.png", role: "supplier", tokenized: true, amountUsd6: u(3.18), selected: true, why: "Fabricates the A18 chip." },
    { assetId: "co:qualcomm", name: "Qualcomm", icon: "https://xstocks-metadata.backed.fi/logos/tokens/QCOMx.png", role: "supplier", tokenized: true, amountUsd6: u(3.18), selected: true, why: "Modem and RF." },
    { assetId: "co:corning", name: "Corning", icon: "https://xstocks-metadata.backed.fi/logos/tokens/GLWx.png", role: "supplier", tokenized: true, amountUsd6: u(3.19), selected: true, why: "Ceramic Shield glass." },
    { assetId: "mat:gold", name: "Gold", icon: "https://xstocks-metadata.backed.fi/logos/tokens/GLDx.png", role: "material", tokenized: true, amountUsd6: u(2.39), selected: true, why: "Bond wires and connectors." },
    { assetId: "mat:silver", name: "Silver", icon: "https://xstocks-metadata.backed.fi/logos/tokens/SLVx.png", role: "material", tokenized: true, amountUsd6: u(2.38), selected: true, why: "Conductive paste." },
  ],
  ogRequestIds: ["0g_req_croma_iphone_7nov"],
  analysis: {
    productType: "physical", category: "phone", cached: false,
    jurors: [{ model: "glm-5.3", persona: "supply chain", ok: true }, { model: "0gm-1.0", persona: "materials", ok: true }, { model: "glm-5.3", persona: "finance", ok: true }],
    parent: { name: "Apple", ticker: "AAPL", why: "Designs the iPhone and sells it.", agree: 3, of: 3, status: "buyable", assetId: "co:apple", symbol: "AAPLx",
      // Live Jupiter numbers, 23 Nov 2026 (D43, D45).
      venues: [
        { assetId: "co:apple", symbol: "AAPLx", issuer: "xStocks", tradable: true, feeBps: 47, priceUsd6: "345885930", mcapUsd6: "53385770208673", volume24hUsd6: "381223985755", liquidityUsd6: "583668588142", gapBps: 97 },
        { assetId: "tok:aaplon", symbol: "AAPLon", issuer: "Ondo", tradable: false, feeBps: 980, priceUsd6: "348645649", mcapUsd6: "524618581159", volume24hUsd6: "251157564", liquidityUsd6: "1246519338", gapBps: 177 },
      ] },
    enablers: [
      { name: "TSMC", ticker: "TSM", why: "Fabricates the A18 Pro chip on its 3 nm line.", agree: 3, of: 3, status: "buyable", assetId: "co:tsmc", symbol: "TSMx" },
      { name: "Qualcomm", ticker: "QCOM", why: "Supplies the 5G modem and RF front end.", agree: 2, of: 3, status: "buyable", assetId: "co:qualcomm", symbol: "QCOMx" },
      { name: "Corning", ticker: "GLW", why: "Makes the Ceramic Shield cover glass.", agree: 2, of: 3, status: "buyable", assetId: "co:corning", symbol: "GLWx" },
      { name: "Contemporary Amperex Technology Co. Limited", ticker: "300750", why: "Battery cells.", agree: 1, of: 3, status: "not_onchain" },
      { name: "Foxconn Technology Group", why: "Assembles the phone.", agree: 3, of: 3, status: "not_onchain" },
    ],
    commodities: [
      { name: "Gold", why: "Bond wires and connectors.", agree: 2, of: 3, status: "buyable", assetId: "mat:gold", symbol: "GLDx" },
      { name: "Silver", why: "Conductive paste.", agree: 1, of: 3, status: "buyable", assetId: "mat:silver", symbol: "SLVx" },
      { name: "Lithium", ticker: "LIT", why: "Battery cathode.", agree: 2, of: 3, status: "not_onchain" },
    ],
  },
};

export const buyReview: BuyReview = {
  quoteId: "quote-demo-1",
  expiresAt: new Date(Date.now() + 28_000).toISOString(),
  rows: [
    {
      assetId: "co:apple", name: "Apple", amountUsd6: u(33.43), token: "AAPLx", chain: "solana", venue: "jupiter",
      price: { usd6PerUnit: u(236.4) }, estQty: "0.1414", jarAmountUsd6: u(33.43), suggestedUsd6: u(33.43), refPriceUsd6: u(235.9),
      fees: { totalUsd6: u(0.08), pctBps: 24, withinCap: true }, selectable: true,
      arkiv: { key: "ownback.asset.v1:co:apple", url: "https://explorer.arkiv.network" },
    },
    {
      assetId: "co:tsmc", name: "TSMC", amountUsd6: u(5.12), token: "TSMXx", chain: "solana", venue: "jupiter",
      price: { usd6PerUnit: u(198.2) }, estQty: "0.0258", jarAmountUsd6: u(5.12), suggestedUsd6: u(5.12), refPriceUsd6: u(197.8),
      fees: { totalUsd6: u(0.04), pctBps: 78, withinCap: true }, selectable: true,
    },
  ],
  totalUsd6: u(38.55),
  fees: { totalUsd6: u(0.12), pctBps: 31, withinCap: true },
  destination: "AbhiSo1111111111111111111111111111111",
  funding: { solanaUsdc6: u(0), arcUsdc6: u(120), bridgeUsd6: u(38.55) },
};

export const buyDone: BuyProgress = {
  batchId: SHOT_IDS.batch,
  status: "done",
  startedAt: new Date(Date.now() - 74_000).toISOString(),
  totalUsd6: u(38.55),
  bridgeUsd6: u(38.55),
  boughtUsd6: u(38.52),
  links: { arc: "https://explorer.arc.io/tx/0x0", mint: "https://solscan.io/tx/demo" },
  entries: [
    { assetId: "co:apple", name: "Apple", icon: "https://xstocks-metadata.backed.fi/logos/tokens/AAPLx.png", status: "bought", amountUsd6: u(33.43), spentUsd6: u(33.41), fillPriceUsd6: u(236.12), qty: "0.1415" },
    { assetId: "co:tsmc", name: "TSMC", icon: "https://xstocks-metadata.backed.fi/logos/tokens/TSMx.png", status: "bought", amountUsd6: u(5.12), spentUsd6: u(5.11), fillPriceUsd6: u(197.9), qty: "0.0258" },
  ],
  destination: "AbhiSo1111111111111111111111111111111",
};

export const holdings: Holdings = {
  balance,
  sections: [
    {
      key: "makers", totalUsd6: u(133.7),
      rows: [{ assetId: "co:nvidia", name: "NVIDIA", icon: NVDA_ICON, subtitle: "NVDAx · Solana", qty: "0.5", token: "NVDAx", chain: "solana", valueUsd6: u(91.2), freeQty: "0", lockedQty: "0.5", price: { usd6PerUnit: u(182.4), at: "2026-11-09T10:00:00Z", source: "jupiter" } }, { assetId: "co:apple", name: "Apple", icon: "https://xstocks-metadata.backed.fi/logos/tokens/AAPLx.png", subtitle: "AAPLx · Solana", qty: "0.18", token: "AAPLx", chain: "solana", valueUsd6: u(42.5), price: { usd6PerUnit: u(236.41), at: "2026-11-09T10:00:00Z", source: "jupiter" } }],
    },
    {
      key: "behind", totalUsd6: u(11.5),
      rows: [
        { assetId: "co:tsmc", name: "TSMC", icon: "https://xstocks-metadata.backed.fi/logos/tokens/TSMx.png", subtitle: "TSMXx · Solana", qty: "0.04", token: "TSMXx", chain: "solana", valueUsd6: u(8.2), price: { usd6PerUnit: u(205.1), at: "2026-11-09T10:00:00Z", source: "jupiter" } },
        { assetId: "co:qualcomm", name: "Qualcomm", icon: "https://xstocks-metadata.backed.fi/logos/tokens/QCOMx.png", subtitle: "QCOMx · Solana", qty: "0.02", token: "QCOMx", chain: "solana", valueUsd6: u(3.3), price: { usd6PerUnit: u(165.02), at: "2026-11-09T10:00:00Z", source: "jupiter" } },
      ],
    },
    {
      key: "commodities", totalUsd6: u(5.1),
      rows: [{ assetId: "mat:gold", name: "Gold", icon: "https://xstocks-metadata.backed.fi/logos/tokens/GLDx.png", subtitle: "GLDx · Solana", qty: "0.002", token: "GLDx", chain: "solana", valueUsd6: u(5.1), price: { usd6PerUnit: u(2551.3), at: "2026-11-09T10:00:00Z", source: "jupiter" } }],
    },
    {
      key: "stablecoins", totalUsd6: u(175.1),
      rows: [{ assetId: "usdc", name: "USDC", subtitle: "Arc · free $128.40 · in jars $43.60", valueUsd6: u(172) }, { assetId: "usdc-sol", name: "USDC on Solana", subtitle: "Solana", valueUsd6: u(3.1) }],
    },
    { key: "crypto", totalUsd6: u(4.2), rows: [{ assetId: "sol", name: "SOL", subtitle: "Solana · pays gas", qty: "0.0214", token: "SOL", chain: "solana", valueUsd6: u(4.2) }] },
  ],
};

/** Three purchases waiting for one OK. */
export const pending: PendingPurchase[] = [
  { ...purchase, id: "p1", face: { shop: "Swiggy", logo: "/brands/swiggy.svg", kind: "eating_out" }, items: 5, receipt: { ...purchase.receipt!, items: ["Paneer butter masala"], amountUsd6: u(9.98) }, allocations: purchase.allocations.slice(0, 2).map(a => ({ ...a, amountUsd6: u(0.25) })) },
  { ...purchase, id: "p2", face: { shop: "Croma", kind: "electronics" }, items: 1 },
  { ...purchase, id: "p3", status: "needs_review", face: { shop: "", kind: "other" }, items: 1, receipt: { ...purchase.receipt!, items: ["Desk lamp"], amountUsd6: u(40) }, allocations: purchase.allocations.slice(4).map(a => ({ ...a, amountUsd6: u(1) })) },
];
export const receipts: Receipts = {
  stats: { count: 6, spentUsd6: u(1842), putToWorkUsd6: u(92.1) },
  groups: [{
    month: "November 2026",
    rows: [...home.recentReceipts,
      { id: "gpu", shop: "Best Buy", item: "NVIDIA GeForce RTX 5090", category: "graphics processing unit", local: { amount: "2376.13", currency: "USD" }, amountUsd6: u(2376.13), date: "2026-11-04", status: "needs_review", investUsd6: u(118.81) },
      { id: "shoe", shop: "Nike", logo: "/brands/nike.svg", item: "Air Max 90", category: "air cushioned sneaker", local: { amount: "130", currency: "USD" }, amountUsd6: u(130), date: "2026-11-03", status: "bought", investUsd6: u(6.5) },
      { id: "cloud", shop: "AWS", item: "AWS EC2 + S3", category: "cloud computing infrastructure", local: { amount: "42", currency: "USD" }, amountUsd6: u(42), date: "2026-11-02", status: "in_jar", investUsd6: u(2.1) },
      { id: "battery", shop: "Tesla", logo: "/brands/tesla.svg", item: "Tesla Powerwall 3", category: "home battery storage", local: { amount: "9300", currency: "USD" }, amountUsd6: u(9300), date: "2026-11-01", status: "in_jar", investUsd6: u(465) },
      { id: "battery2", shop: "Tesla", logo: "/brands/tesla.svg", item: "Tesla Powerwall 3", local: { amount: "9300", currency: "USD" }, amountUsd6: u(9300), date: "2026-11-01", status: "in_jar", investUsd6: u(465), copyOf: "battery" },
      { id: "swig", shop: "Swiggy", logo: "/brands/swiggy.svg", item: "Paneer butter masala", items: 5, local: { amount: "842", currency: "INR" }, amountUsd6: u(9.98), date: "2026-11-01", status: "to_confirm", investUsd6: u(0.5) },
    ],
  }],
  nextCursor: null,
};

export const gmail: GmailState = {
  state: "found", enabled: true, email: "you@example.com", counts: { waiting: 12, toCheck: 1, read: 2, filtered: 7 }, coveredFrom: "2026-08-14T00:00:00Z",
  lastRun: { id: "r3", kind: "new", status: "done", from: "2026-11-10T00:00:00Z", to: "2026-11-14T09:12:00Z", checked: 41, found: 12, startedAt: "2026-11-14T09:12:00Z", finishedAt: "2026-11-14T09:12:20Z" },
};
export const gmailRuns: GmailRun[] = [gmail.lastRun!,
  { id: "r2", kind: "new", status: "failed", from: "2026-11-01T00:00:00Z", to: "2026-11-10T18:40:00Z", checked: 120, found: 6, startedAt: "2026-11-10T18:40:00Z", finishedAt: "2026-11-10T18:43:00Z", error: "google_busy" },
  { id: "r1", kind: "first", status: "done", from: "2026-08-14T00:00:00Z", to: "2026-11-01T08:00:00Z", checked: 1284, found: 33, startedAt: "2026-11-01T08:00:00Z", finishedAt: "2026-11-01T08:04:00Z" }];
export const invoices: InvoiceRow[] = [
  { messageId: "i1", shop: "Amazon", kind: "shopping", summary: "", docType: "order", date: "2026-11-13", at: "2026-11-13T09:02:00Z", state: "found", local: { amount: "1499.00", currency: "INR" } },
  { messageId: "i2", shop: "Swiggy", logo: "/brands/swiggy.svg", kind: "eating_out", summary: "", docType: "receipt", date: "2026-11-12", at: "2026-11-12T15:21:00Z", state: "found" },
  ...Array.from({ length: 6 }, (_, k): InvoiceRow => ({ messageId: `z${k}`, shop: "Zomato", logo: "/brands/zomato.svg", at: `2026-11-${String(12 - k).padStart(2, "0")}T14:3${k}:00Z`, local: { amount: `${312 + k * 41}.00`, currency: "INR" }, from: "zomato.com", summary: "", docType: "order", date: `2026-11-${String(12 - k).padStart(2, "0")}`, state: "found" })),
  ...Array.from({ length: 3 }, (_, k): InvoiceRow => ({ messageId: `c${k}`, shop: "Cloud Hosting Services, Inc dba Cloud", from: "stripe.com", summary: "", docType: k ? "receipt" : "invoice", date: `2026-1${k ? 0 : 1}-0${9 - k}`, state: "found" })),
  ...Array.from({ length: 5 }, (_, k): InvoiceRow => ({ messageId: `n${k}`, shop: "Morning Markets", from: "mail.example", summary: "", docType: "bill", date: `2026-11-0${9 - k}`, state: "ignored", checkReason: "newsletter" })),
  { messageId: "t1", shop: "Coin Exchange", from: "coins.example", summary: "", docType: "order", date: "2026-11-08", state: "ignored", checkReason: "finance" },
  { messageId: "r1", shop: "Old Shop", from: "old.example", summary: "", docType: "order", date: "2026-11-02", state: "ignored", checkReason: "removed" },
  { messageId: "i3", shop: "Croma", kind: "electronics", at: "2026-11-11T07:45:00Z", summary: "", docType: "invoice", date: "2026-11-11", state: "failed" },
  { messageId: "sw", shop: "Swiggy", logo: "/brands/swiggy.svg", items: 5, summary: "Paneer butter masala, garlic naan, dal and 2 more", docType: "receipt", date: "2026-11-06", at: "2026-11-06T14:12:00Z", state: "read", local: { amount: "842.00", currency: "INR" }, amountUsd6: u(9.98), category: "eating_out" },
  { messageId: "i4", shop: "Apple", logo: "/brands/apple.svg", items: 1, at: "2026-11-05T10:00:00Z", summary: "iPhone 17 Pro 256GB", docType: "invoice", date: "2026-11-05", state: "read", local: { amount: "134900.00", currency: "INR" }, amountUsd6: u(1598.34), category: "electronics" },
  { messageId: "i5", shop: "A shop with a very long name that keeps going Private Limited", summary: "Running shoes", docType: "order", date: "2026-11-04", state: "check", checkReason: "total", local: { amount: "8995.00", currency: "INR" }, amountUsd6: u(106.58), category: "fashion" },
  { messageId: "i6", shop: "Nike", logo: "/brands/nike.svg", summary: "Running shoes", docType: "refund", date: "2026-11-02", state: "read", local: { amount: "8995.00", currency: "INR" }, amountUsd6: u(106.58), category: "fashion" },
];
export const invoice: Invoice = { ...invoices.find(i => i.messageId === "i4")!, senderDomain: "email.apple.com", senderOk: true, receivedAt: "2026-11-05T10:00:00Z", payStatus: "paid", orderNo: "W1234567890", invoiceNo: "MA98765", dueOn: null, renewsOn: null, returnBy: "2026-11-19",
  facts: { subtotal: "114322.03", tax: "20577.97", taxType: "GST", payMethod: "Card", fxRate: "84.40", fxDate: "2026-11-05", items: [{ name: "iPhone 17 Pro 256GB", brand: "Apple", qty: 1, lineTotal: "134900.00" }] } };
export const aiCredit: AiCredit = { availableUsd6: "3412000", reservedUsd6: "0", canPay: true, feeBps: 1000, minUsd6: "100000", maxUsd6: "100000000", covers: { read: 6824, match: 139 }, history: [
  { id: "c4", kind: "charge", usd6: "-13024", at: "2026-11-14T09:20:00Z" }, { id: "c3", kind: "fee", usd6: "-400000", at: "2026-11-10T09:00:00Z" },
  { id: "c2", kind: "topup", usd6: "4000000", at: "2026-11-10T09:00:00Z", txHash: `0x${"ab".repeat(32)}` }, { id: "c1", kind: "grant", usd6: "50000", at: "2026-11-01T08:00:00Z" }] };
export const insights: Insights = { from: "2026-09-01", to: "2026-11-14", step: "week", spentUsd6: u(3284.12), previousUsd6: u(2790.4), previousFrom: "2026-06-18", previousTo: "2026-08-31", purchases: 37, refundsUsd6: u(106.58), taxUsd6: u(412.7),
  series: [210, 95.5, 340, 0, 180.2, 260, 88, 1704.92, 155.5, 120, 130].map((v, i) => ({ on: new Date(Date.UTC(2026, 7, 31 + i * 7)).toISOString().slice(0, 10), usd6: u(v) })),
  categories: [{ name: "electronics", usd6: u(1820), count: 4 }, { name: "groceries", usd6: u(610.4), count: 14 }, { name: "eating_out", usd6: u(402.22), count: 11 }, { name: "software", usd6: u(251.5), count: 6 }, { name: "fashion", usd6: u(200), count: 2 }],
  copies: 1, shops: [{ name: "Apple", logo: "/brands/apple.svg", usd6: u(1598.34), count: 1 }, { name: "BigBasket", category: "groceries", usd6: u(610.4), count: 14 }, { name: "Swiggy", logo: "/brands/swiggy.svg", usd6: u(402.22), count: 11 }, { name: "A shop with a very long name that keeps going Private Limited", usd6: u(220), count: 3 }],
  products: [{ name: "Coffee beans 500g", qty: 6, orders: 6 }, { name: "Air Max 90", qty: 12, orders: 1 }], renewals: [{ id: "i4", shop: "Netflix", logo: "/brands/netflix.svg", on: "2026-11-20", usd6: u(7.69) }], returns: [{ id: "i4", shop: "Apple", logo: "/brands/apple.svg", on: "2026-11-19", usd6: u(1598.34) }], due: [], toCheck: 2, unread: 14,
  note: { summary: "Spending rose, and one phone explains most of it.", points: ["Electronics made up over half of the total.", "Groceries stayed steady week to week."], at: "2026-11-14T09:30:00Z" } };
export const rules: Rules = {
  rateBps: 500, monthlyCapUsd6: u(50), readyMinUsd6: u(5), maxFeeBps: 500,
  fallbackAsset: "idx:sp500", split: { maker: 70, behind: 20, materials: 10 }, buyDay: "sun", onchainSynced: true,
};

export const SCREENS = ["signin", "home", "confirm", "jars", "buy-review", "buy-done", "holdings", "receipts", "settings", "type-it", "markets", "market-asset", "markets-wide", "market-asset-wide", "confirm-wide", "jars-wide", "send", "send-asset", "delete-wallet", "borrow", "borrow-mix", "loans", "loans-wide", "loan", "loan-wide", "activity", "holdings-wide", "settings-wide", "app", "admin-wide", "admin-service-wide", "rewards", "rewards-wide", "admin-rewards-wide", "admin-pool-wide", "invoices", "invoices-wide", "invoice", "insights", "insights-wide", "credit", "receipts-wide", "review", "review-wide", "add", "add-wide", "invoices-read"] as const;

/** Send / Delete wallet (example balances). */
export const walletAssets = {
  arc: { usdcUsd6: "24350000", vaultFreeUsd6: "0", reserveUsd6: "20000", maxUsd6: "24330000" },
  solana: { usdcUsd6: "3100000", tokens: [{ assetId: "co:apple", name: "Apple", icon: "https://xstocks-metadata.backed.fi/logos/tokens/AAPLx.png", token: "AAPLx", decimals: 8, raw: "13190000", qty: "0.1319", valueUsd6: "30500000" }, { assetId: "co:nvidia", name: "NVIDIA", icon: "https://xstocks-metadata.backed.fi/logos/tokens/NVDAx.png", token: "NVDAx", decimals: 8, raw: "1104707", qty: "0.01104707", valueUsd6: "2050000" }] },
  stale: false,
};
export type ShotScreen = (typeof SCREENS)[number];

/** Example activity: one of each category, on purpose out of order (the screen sorts it). */
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
export const activity: Activity = { groups: [{ label: "Earlier", items: [
  { id: "ac-dep", kind: "deposit_added", category: "funds", title: "Funds added", body: "USDC on Arc", link: "/holdings", at: hoursAgo(75), amountUsd6: "50000000", txUrl: "https://explorer.arc.io" },
  { id: "ac-buy", kind: "buy_done", category: "buy", title: "Bought NVIDIA", body: "Markets · Raydium", link: `/buy/${SHOT_IDS.batch}`, at: hoursAgo(1), amountUsd6: "-3000000", asset: { assetId: "co:nvidia", name: "NVIDIA", token: "NVDAx", qty: "0.01642" }, txUrl: "https://solscan.io" },
  { id: "ac-rec", kind: "receipt_added", category: "receipt", title: "NVIDIA GeForce RTX 5090", body: "Best Buy · $118.81 set aside", link: `/add/${SHOT_IDS.purchase}`, at: hoursAgo(2), amountUsd6: "2376130000" },
  { id: "ac-sell", kind: "sell_done", category: "sell", title: "Sold Apple", body: "For USDC on Solana · Orca", link: "/sell/x", at: hoursAgo(26), amountUsd6: "12500000", asset: { assetId: "co:apple", name: "Apple", token: "AAPLx", qty: "0.0529" }, txUrl: "https://solscan.io" },
  { id: "ac-send", kind: "withdraw_sent", category: "send", title: "Sent USDC", body: "Arc network", link: "/holdings", at: hoursAgo(28), amountUsd6: "-5000000", txUrl: "https://explorer.arc.io" },
  { id: "ac-rule", kind: "rules_changed", category: "rules", title: "Rules changed", body: "Purchase rate 5% → 7% · Jar capacity $5.00 → $10.00", link: "/settings", at: hoursAgo(50) },
  { id: "ac-move", kind: "move_to_arc", category: "move", title: "Moved USDC to Arc", body: "Solana → Arc", link: "/holdings", at: hoursAgo(52), amountUsd6: "8000000", txUrl: "https://solscan.io" },
  { id: "ac-loan", kind: "loan_opened", category: "loan", title: "Borrowed $20.00 against NVIDIA", body: "NVIDIA", link: "/holdings", at: hoursAgo(53), amountUsd6: "20000000", asset: { assetId: "co:nvidia", name: "NVIDIA", token: "NVDAx" } },
  { id: "ac-rem", kind: "buy_reminder", category: "notice", title: "Jars are waiting for your OK", body: "", link: "/jars", at: hoursAgo(900) },
] }] };

/* ───── Rewards (docs/20). Example numbers only. ───── */
const DAY_S = 86_400;
const limit = (max = 1, per: "once" | "day" | "week" | "month" = "once", used = 0) => ({ max, per, used });
const task = (id: string, kind: RewardCampaign["kind"], title: string, body: string, points: string, o: Partial<RewardCampaign> = {}): RewardCampaign => ({ id, kind, title, body, points, status: "live", tierBonus: false, inviteOnly: false, limit: limit(), holds: [], doneCount: 0, ...o });
export const rewards: Rewards = {
  totals: { earnedPoints: "3450", balancePoints: "2450", redeemablePoints: "2450", pendingPoints: "350", redeemedPoints: "1000", reviewUsd6: "0", toClaimUsd6: "1000000", claimedUsd6: "0" },
  minRedeemPoints: "1000", pointsPerUsd: "1000", redeemOpen: true, blocked: false, tier: { name: "Silver", multBps: 11_000 }, valueUsd6: "8250000", readAt: hoursAgo(1),
  tiers: [{ name: "Silver", minUsd6: "50000000", days: 30, multBps: 11_000 }, { name: "Gold", minUsd6: "250000000", days: 30, multBps: 12_500 }],
  x: { username: "abhi_example" }, inviteCode: "ABHI2X7KQP", friends: 2,
  campaigns: [
    task("hold", "hold", "Keep $10 for 14 days", "", "500", { minUsd6: "10000000", days: 14, holds: [{ claimId: "h1", state: "below", okSeconds: 5.5 * DAY_S, needSeconds: 14 * DAY_S, minUsd6: "10000000", valueUsd6: "8250000", addUsd6: "1750000", topUpBy: hoursAgo(-40), checkedAt: hoursAgo(1) }] }),
    task("keep", "buy_keep", "Buy and keep for 7 days", "", "300", { minUsd6: "5000000", days: 7, limit: limit(3, "month", 1), holds: [{ claimId: "h2", state: "active", okSeconds: 3 * DAY_S, needSeconds: 7 * DAY_S, asset: "NVDAx", finishAt: hoursAgo(-96), checkedAt: hoursAgo(3) }] }),
    task("post", "x_engage", "Our Diwali post", "Like, repost or comment. Each one counts.", "60", { spots: { max: 500, left: 143 }, postUrl: "https://x.com/ownbacktech", endsAt: hoursAgo(-120), steps: [{ action: "like", points: "10", state: "approved" }, { action: "repost", points: "20", state: "pending", reason: "x_not_yet" }, { action: "reply", points: "30", state: "rejected", reason: "x_not_done" }], earnedPoints: "10" }),
    task("follow", "x_follow", "Follow @ownbacktech", "See new brands and campaigns first.", "150", { handle: "ownbacktech", mine: { state: "pending", reason: "x_not_yet" }, limit: limit(1, "once", 1) }),
    task("rec", "receipt_add", "Add a receipt", "From a photo or a screenshot.", "20", { limit: limit(5, "week", 2), tierBonus: true, doneCount: 2, earnedPoints: "40" }),
    task("inv", "referral", "Invite a friend", "You earn once they add a receipt and keep $10 for 14 days.", "2000", { limit: limit(10, "month"), minUsd6: "10000000", days: 14 }),
    task("reel", "link_review", "Make a reel", "Post it, then send us the link.", "5000", { inviteOnly: true, spots: { max: 20, left: 6 } }),
    task("old", "x_engage", "Launch post", "", "60", { status: "paused", steps: [{ action: "like", points: "10" }] }),
    task("x", "x_connect", "Connect your X account", "", "100", { mine: { state: "approved" }, limit: limit(1, "once", 1), doneCount: 1, earnedPoints: "100" }),
  ],
  redemptions: [{ id: "r1", points: "1000", usd6: "1000000", state: "claimable", at: hoursAgo(20) }],
  leaderboard: { total: 212, rows: [["A••••", "48200"], ["R••••", "31950"], ["S••••", "20400"], ["M••••", "18150"], ["K••••", "9800"]].map(([name, points], i) => ({ rank: i + 1, name: name!, points: points! })), me: { rank: 37, points: "3450" } },
};
export const rewardHistory: RewardHistory = { nextCursor: null, items: [
  { id: "1", at: hoursAgo(20), kind: "redeem", points: "-1000", usd6: "1000000" }, { id: "2", at: hoursAgo(30), kind: "earn", points: "2000", title: "Invite a friend" },
  { id: "3", at: hoursAgo(50), kind: "adjust", points: "50", note: "Thanks for the bug report" }, { id: "4", at: hoursAgo(80), kind: "earn", points: "100", title: "Connect your X account" },
] };
const desk = (c: RewardCampaign, users: number, done: number, pointsOut: string): AdminCampaign => ({ id: c.id, kind: c.kind, title: c.title, body: c.body, status: c.status === "paused" ? "paused" : "live", hidden: false, points: Number(c.points), maxUsers: c.spots?.max ?? null, maxPoints: null, perUser: c.limit.max, per: c.limit.per, inviteOnly: c.inviteOnly, tierBonus: c.tierBonus, params: c.steps ? { postUrl: c.postUrl, actions: Object.fromEntries(c.steps.map(s => [s.action, Number(s.points)])) } : { minUsd6: c.minUsd6, days: c.days }, startsAt: hoursAgo(300), endsAt: c.endsAt ?? null, sort: 10, users, done, running: Math.min(users, 3), pointsOut });
export const adminRewards: AdminRewards = {
  settings: { redeemOpen: true, minRedeemPoints: 1000, autoApproveUsd6: "0", userDailyUsd6: "25000000", totalDailyUsd6: "100000000", poolWarnUsd6: "20000000", minAccountAgeDays: 3, checksPerDay: 3, graceHours: 48, leaderboardOn: true, tiers: rewards.tiers },
  pool: { level: "low", balanceUsd6: "31500000", promisedUsd6: "14000000", freeUsd6: "17500000", daysLeft: 6, owedPointsUsd6: "88400000", address: "0x0000000000000000000000000000000000000000", signerGasUsd6: "1200000", signerOk: true, paused: false },
  x: { missing: [], account: null, broken: false, lastError: null }, alertsSet: false, counts: { people: 212, earned: "412300", balance: "88400", claimed: "310000000", claims: 1, redemptions: 1, holds: 41, below: 3, stuck: 0 },
  campaigns: rewards.campaigns.map((c, i) => desk(c, c.spots ? c.spots.max - c.spots.left : 12 * i, 14 * i, String(800 * i))), log: [{ action: "campaign_updated", target: "old", at: hoursAgo(5) }],
};

const demo = (d: string) => `0x${d.repeat(40)}`;
export const adminPool: AdminPoolDesk = {
  missing: [], wallet: { address: demo("1"), usdcUsd6: "42500000", maxUsd6: "42490000", isOwner: true },
  key: { address: demo("2"), gasUsd6: "88000", perPayoutUsd6: "4378", payoutsLeft: 20, low: false, tokens: [] },
  pool: { address: demo("3"), owner: demo("1"), payer: demo("2"), keyOk: true, paused: false, balanceUsd6: "31500000", promisedUsd6: "14000000", totalPaidUsd6: "310000000", maxPerPaymentUsd6: "25000000", maxPerDayUsd6: "100000000", leftTodayUsd6: "86000000", tokens: [{ address: demo("4"), symbol: "EURC", decimals: 6, raw: "7250000", qty: "7.25" }] },
};

/* ───── Markets (docs/12-markets.md). Example prices only; never shown as live quotes. ───── */
const logo = (t: string) => `https://xstocks-metadata.backed.fi/logos/tokens/${t}.png`;
/** Deterministic wobble so screenshots don't change between runs. */
function walk(start: number, n: number, seed: number, drift = 0.0004): number[] {
  let x = seed, v = start; const out: number[] = [];
  for (let i = 0; i < n; i++) { x = (x * 9301 + 49297) % 233280; v *= 1 + drift + ((x / 233280) - 0.5) * 0.01; out.push(v); }
  return out;
}
const sparkOf = (p: number, seed: number, up: boolean) => walk(p * (up ? 0.985 : 1.015), 24, seed, up ? 0.0007 : -0.0007).map(u);
const mk = (assetId: string, name: string, token: string, price: number, bps: number, liq: number, cls: MarketItem["class"] = "stock", pos?: number): MarketItem => ({
  assetId, name, ticker: token.replace(/x$/, ""), token, icon: logo(token), class: cls, chain: "solana",
  priceUsd6: u(price), priceAt: new Date().toISOString(), change24hBps: bps, liquidityUsd6: u(liq),
  spark: sparkOf(price, token.length * 97 + liq % 1000, bps >= 0), held: pos != null, ...(pos != null ? { positionUsd6: u(pos) } : {}),
});
export const markets: Markets = {
  pricesAt: new Date().toISOString(),
  usMarket: "closed",
  items: [
    mk("co:apple", "Apple", "AAPLx", 231.4, 138, 1_051_524, "stock", 61.04),
    mk("co:tesla", "Tesla", "TSLAx", 402.77, 291, 3_400_000),
    mk("co:nvidia", "NVIDIA", "NVDAx", 184.12, -82, 2_750_000, "stock", 12.48),
    mk("idx:sp500", "S&P 500 ETF", "SPYx", 668.05, 31, 1_100_000, "index"),
    mk("co:microsoft", "Microsoft", "MSFTx", 512.3, -24, 880_000),
    mk("co:amazon", "Amazon", "AMZNx", 228.6, 112, 760_000),
    mk("co:meta", "Meta Platforms", "METAx", 742.1, -156, 540_000),
    mk("mat:gold", "Gold", "GLDx", 384.2, 10, 410_000, "commodity"),
    mk("co:alphabet", "Alphabet", "GOOGLx", 251.75, 47, 390_000),
    mk("co:coinbase", "Coinbase", "COINx", 318.9, -311, 270_000),
    mk("idx:nasdaq100", "Nasdaq 100 ETF", "QQQx", 602.4, 54, 250_000, "index"),
    mk("co:netflix", "Netflix", "NFLXx", 1188.2, 0, 120_000),
  ],
};
export const marketDetail: MarketDetail = {
  assetId: "co:apple", name: "Apple", ticker: "AAPL", token: "AAPLx", icon: logo("AAPLx"), class: "stock", chain: "solana",
  mint: "XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp", decimals: 8, issuer: "xStocks",
  links: { mint: "https://solscan.io/token/XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp", issuer: "https://xstocks.com/products" },
  priceUsd6: u(231.4), priceAt: new Date().toISOString(), change24hBps: 138, liquidityUsd6: u(1_051_524), volume24hUsd6: u(636_088), usMarket: "closed",
  position: { qty: "0.2638", valueUsd6: u(61.04), avgCostUsd6: u(219.8), pnlUsd6: u(3.06), pnlBps: 528 },
  tradable: { buy: true, sell: true },
  funds: { solanaUsdcUsd6: u(12), arcUsdcUsd6: u(50), maxBuyUsd6: u(61.9) },
  // Demo explorer links point at the explorers' home pages, never at made-up transactions.
  recent: [
    { kind: "sell", source: "market", at: "2026-11-12T15:40:00Z", doneAt: "2026-11-12T15:40:20Z", qty: "0.0216", amountUsd6: u(5), priceUsd6: u(231.48), link: `/buy/${SHOT_IDS.batch}`, txs: { solana: "https://solscan.io" } },
    { kind: "buy", source: "market", at: "2026-11-09T09:12:00Z", doneAt: "2026-11-09T09:13:05Z", qty: "0.1078", amountUsd6: u(25), priceUsd6: u(231.91), link: `/buy/${SHOT_IDS.batch}`, txs: { arc: "https://explorer.arc.io", solana: "https://solscan.io" } },
    { kind: "buy", source: "jar", at: "2026-11-08T04:30:00Z", doneAt: "2026-11-08T04:31:40Z", qty: "0.156", amountUsd6: u(33.43), priceUsd6: u(214.29), link: `/buy/${SHOT_IDS.batch}`, txs: { arc: "https://explorer.arc.io", solana: "https://solscan.io" } },
    { kind: "buy", source: "jar", at: "2026-11-02T04:30:00Z", qty: "0.0094", amountUsd6: u(2), priceUsd6: u(212.77), link: `/buy/${SHOT_IDS.batch}`, txs: { solana: "https://solscan.io" } },
    { kind: "buy", source: "market", at: "2026-10-29T11:02:00Z", qty: "0.0046", amountUsd6: u(1), priceUsd6: u(217.39), link: `/buy/${SHOT_IDS.batch}`, txs: { solana: "https://solscan.io" } },
    { kind: "buy", source: "jar", at: "2026-10-26T04:30:00Z", qty: "0.0233", amountUsd6: u(5), priceUsd6: u(214.59), link: `/buy/${SHOT_IDS.batch}`, txs: { arc: "https://explorer.arc.io", solana: "https://solscan.io" } },
  ],
};
const STEP: Record<ChartRange, [number, number]> = { "1D": [300, 288], "1W": [3600, 168], "1M": [14400, 180], "3M": [86400, 91], "1Y": [86400, 365], ALL: [86400, 500] };
export function candles(range: ChartRange): Candles {
  const [step, n] = STEP[range];
  const closes = walk(231.4 * (range === "1D" ? 0.986 : range === "1W" ? 0.95 : 0.8), n, n * 7 + step % 97, range === "1D" ? 0.00005 : 0.0006);
  const scale = 231.4 / closes[closes.length - 1];
  const now = Math.floor(Date.now() / 1000 / step) * step;
  return {
    range, interval: range === "1D" ? "5m" : range === "1W" ? "1h" : range === "1M" ? "4h" : "1d", source: "ownback", stale: false,
    candles: closes.map((c, i) => { const cc = c * scale, o = (i ? closes[i - 1] : c) * scale; return { t: now - (n - 1 - i) * step, o: u(o), h: u(Math.max(o, cc) * 1.002), l: u(Math.min(o, cc) * 0.998), c: u(cc) }; }),
  };
}
export const marketBuyReview = (amountUsd6: string): MarketBuyReview => {
  const amt = Number(amountUsd6) / 1e6;
  const row = { ...buyReview.rows[0], amountUsd6, estQty: (amt / 231.88).toFixed(4), minQty: (amt / 231.88 * 0.99).toFixed(4), price: { usd6PerUnit: u(231.88) }, refPriceUsd6: u(231.4), fees: { totalUsd6: u(amt * 0.00012), pctBps: 1, withinCap: true }, selectable: true };
  const bridge = Math.max(0, amt - 12);
  return { ...buyReview, quoteId: "00000000-0000-0000-0000-000000000001", expiresAt: new Date(Date.now() + 30_000).toISOString(), rows: [row], row, totalUsd6: amountUsd6, fees: row.fees, funding: { solanaUsdc6: u(12), arcUsdc6: u(50), bridgeUsd6: u(bridge) }, network: { arcUsd6: "5400", solanaPaidBy: "ownback" } };
};
export const sellReview = (size: SellSize = { pct: 50 }): SellReview => {
  const qty = size.qty ?? (size.usd6 ? Math.min(0.2638, Number(size.usd6) / 1e6 / 231.4).toFixed(4) : (0.2638 * (size.pct ?? 50) / 100).toFixed(4));
  const out = Number(qty) * 231.4 * 0.9978;
  return { assetId: "co:apple", name: "Apple", icon: logo("AAPLx"), token: "AAPLx", mint: marketDetail.mint, decimals: 8, heldQty: "0.2638", qty, amountRaw: "0",
    estUsdcUsd6: u(out), minUsdcUsd6: u(out * 0.99), priceUsd6: u(231.4), execPriceUsd6: u(231.4 * 0.9978), fees: { totalUsd6: u(out * 0.00011), pctBps: 1 }, destination: "", costBasisUsd6: u(Number(qty) * 219.8), pnlUsd6: u(out - Number(qty) * 219.8),
    request: { qty: size.qty ?? null, usd6: size.usd6 ?? null, pct: size.pct ? String(size.pct) : null }, network: { solanaPaidBy: "ownback" } };
};

/* D49 loans demo: 0.5 NVDAx locked on Jupiter Lend, $40.12 owed. */
export const loan: Loan = {
  loanId: "loan-nvda", venue: "jupiter", venueLabel: "Jupiter Lend", account: "Dnrc3CxMiDbcLPNaDVFZKf8SapkbQE6Az2obcKfWwBke", explorerUrl: "https://solscan.io",
  collateral: [{ assetId: "co:nvidia", name: "NVIDIA", icon: NVDA_ICON, token: "NVDAx", qty: "0.5", raw: "50000000", decimals: 8, valueUsd6: u(91.2), priceUsd6: u(182.4), maxLtvBps: 7000, liqLtvBps: 8000, withdrawableRaw: "18580000" }],
  collateralUsd6: u(91.2), owedUsd6: u(40.12), principalUsd6: u(40), interestUsd6: u(0.12), rateBps: 445,
  ltvBps: 4400, maxLtvBps: 7000, liqLtvBps: 8000, health: "safe", dropToLiqBps: 4500, borrowLimitUsd6: u(63.38), borrowRoomUsd6: u(23.26), liqPriceUsd6: u(100.3), openedAt: "2026-11-20T10:00:00Z",
};
export const loans: Loans = { enabled: true, loans: [loan], owedUsd6: u(40.12) };
const inLoan = { loanId: loan.loanId, venue: loan.venue, venueLabel: loan.venueLabel, explorerUrl: "https://solscan.io" };
export const loanHistory: LoanHistoryPage = {
  items: [
    { ...inLoan, id: "op2", kind: "repay", at: "2026-12-02T09:00:00Z", assets: [], debtUsd6: u(-10), feeUsd6: "0" },
    { ...inLoan, id: "op1", kind: "open", at: "2026-11-20T10:00:00Z", assets: [{ assetId: "co:nvidia", name: "NVIDIA", icon: NVDA_ICON, token: "NVDAx", qty: "0.5" }], token: "NVDAx", qty: "0.5", debtUsd6: u(50), feeUsd6: u(3.12) },
  ], nextCursor: null, lifetime: { borrowedUsd6: u(50), repaidUsd6: u(10), feesUsd6: u(3.12) },
};
export const loanDetail: LoanDetail = { ...loan, usdcFreeUsd6: u(52.4), history: loanHistory.items };
export const loanMarkets: LoanMarkets = {
  assetId: "co:nvidia", name: "NVIDIA", icon: NVDA_ICON, token: "NVDAx", decimals: 8, freeRaw: "30000000", freeQty: "0.3", priceUsd6: u(182.4),
  lenders: [
    { venue: "jupiter", label: "Jupiter Lend", maxLtvBps: 7000, liqLtvBps: 8000, rateBps: 445, priceUsd6: u(182.4), minBorrowUsd6: u(1.03), availableUsd6: u(412_000), paused: false, recommended: true, setupFeeUsd6: u(3.12) },
    { venue: "kamino", label: "Kamino Lend", maxLtvBps: 5500, liqLtvBps: 6500, rateBps: 612, priceUsd6: u(182.4), minBorrowUsd6: u(1), availableUsd6: u(96_000), paused: false, recommended: false, setupFeeUsd6: u(4.41) },
  ],
};

export const loanStocks: LoanStocks = {
  stale: false,
  assets: [
    { ...loanMarkets, freeValueUsd6: u(54.72) },
    { assetId: "co:apple", name: "Apple", icon: logo("AAPLx"), token: "AAPLx", decimals: 8, freeRaw: "18000000", freeQty: "0.18", freeValueUsd6: u(42.55), priceUsd6: u(236.41),
      lenders: [{ ...loanMarkets.lenders[1]!, priceUsd6: u(236.41), recommended: true }] },
    { assetId: "co:tesla", name: "Tesla", icon: logo("TSLAx"), token: "TSLAx", decimals: 8, freeRaw: "0", freeQty: "0", freeValueUsd6: "0", priceUsd6: u(412.1),
      lenders: [{ ...loanMarkets.lenders[0]!, priceUsd6: u(412.1) }, { ...loanMarkets.lenders[1]!, priceUsd6: u(412.1), paused: true }] },
  ],
};

/* ───── Admin desk (docs/14). Example cards only; addresses are placeholders. ───── */
export const adminCards: import("./api").AdminCard[] = [
  { id: "vercel", name: "Vercel", group: "Hosting", tier: "required", what: "Hosts the app and the marketing site; proxies /api to Render.", status: "up", metrics: [{ label: "app.ownback.tech", value: "reachable" }], links: [{ label: "Vercel dashboard", url: "https://vercel.com/dashboard" }] },
  { id: "render", name: "Render", group: "Hosting", tier: "required", what: "Runs the backend API and its background workers.", status: "up", metrics: [{ label: "Live commit", value: "da423b5" }, { label: "Latest main", value: "da423b5" }], links: [{ label: "Render dashboard", url: "https://dashboard.render.com" }] },
  { id: "neon", name: "Neon Postgres", group: "Data", tier: "required", what: "The database: users, sessions, purchases, jars, buys.", status: "down", note: "Your account or project has exceeded the quota.", metrics: [{ label: "Compute this period", value: "110.1 CU-h of 100 (free)" }, { label: "Quota resets", value: "2027-01-01" }], links: [{ label: "Neon console", url: "https://console.neon.tech" }] },
  { id: "privy", name: "Privy", group: "Auth", tier: "required", what: "Google sign-in and the embedded Arc and Solana wallets.", status: "up", metrics: [{ label: "Users", value: "212" }, { label: "Active users (30d)", value: "64" }], links: [{ label: "Privy dashboard", url: "https://dashboard.privy.io" }], accountEmail: "founder@example.com" },
  { id: "og", name: "0G Compute", group: "AI", tier: "partial", what: "Private (TEE) AI models that read receipts and run the AI jury.", status: "up", metrics: [{ label: "0G calls (7d)", value: "88 (85 ok)" }], links: [{ label: "0G", url: "https://0g.ai" }] },
  { id: "gas", name: "Gas funding (Solana relay)", group: "Gas and money", tier: "partial", what: "Pays SOL network fees and new token-account rent for every buy and sell.", status: "warn", note: "relay SOL below minimum", metrics: [{ label: "Balance", value: "0.0041 SOL" }, { label: "Minimum", value: "0.0050 SOL" }], fund: { chain: "Solana", token: "SOL", address: "RELAY1111111111111111111111111111111111111", uri: "solana:RELAY1111111111111111111111111111111111111?amount=0.1" }, links: [{ label: "Solscan", url: "https://solscan.io" }] },
  { id: "jupiter", name: "Jupiter", group: "Trading", tier: "partial", what: "Prices, quotes and swaps for every buy and sell.", status: "up", metrics: [{ label: "API", value: "keyed" }], links: [{ label: "Jupiter portal", url: "https://portal.jup.ag" }] },
];

/** Fake gas page for the admin shot: made-up users and signatures, never real ones. */
const shotDays = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2026, 10, 21 + i)).toISOString().slice(0, 10));
export const adminGasDetails: import("./api").AdminDetails = {
  metrics: [
    { label: "Sponsored transactions", value: "58" }, { label: "SOL spent by the relay", value: "0.04326 SOL ($2.59)" },
    { label: "Users sponsored", value: "4" }, { label: "Average per transaction", value: "0.00075 SOL" },
  ],
  charts: [
    { title: "Sponsored transactions per day, last 30 days", unit: "transactions", kind: "bar", points: shotDays.map((t, i) => ({ t, v: [0, 2, 1, 0, 3, 5, 1, 0, 0, 4][i % 10] })) },
    { title: "SOL spent per day, last 30 days", unit: "SOL", kind: "bar", points: shotDays.map((t, i) => ({ t, v: [0, 0.0015, 0.0008, 0, 0.0021, 0.0042, 0.0007, 0, 0, 0.003][i % 10] })) },
  ],
  tables: [
    { title: "By user", columns: ["User", "Transactions", "SOL spent", "Last"], rows: [
      ["maya@example.com", "21", "0.01690 SOL ($1.01)", "2026-12-19 14:02 UTC"], ["sam@example.com", "17", "0.01210 SOL ($0.72)", "2026-12-18 09:40 UTC"],
      ["ravi@example.com", "12", "0.00880 SOL ($0.53)", "2026-12-12 18:21 UTC"], ["Not matched to a user", "8", "0.00546 SOL ($0.33)", "2026-11-30 11:05 UTC"],
    ] },
    { title: "Every sponsored transaction", columns: ["When", "User", "What", "Relay paid", "Result", "Transaction"], rows: [
      ["2026-12-19 14:02 UTC", "maya@example.com", "Buy", "0.00204 SOL", "ok", { text: "5xQe…9KmT", url: "https://solscan.io" }],
      ["2026-12-18 09:40 UTC", "sam@example.com", "Sell", "0.00009 SOL", "ok", { text: "3nVb…p2Lw", url: "https://solscan.io" }],
      ["2026-12-17 20:11 UTC", "maya@example.com", "Move to Arc", "0.00011 SOL", "ok", { text: "4hTz…Q8de", url: "https://solscan.io" }],
      ["2026-12-15 08:00 UTC", "—", "Incoming (top-up)", "—", "ok", { text: "2kLm…Ux7a", url: "https://solscan.io" }],
    ], note: "Read live from the relay's Solana history." },
  ],
};
