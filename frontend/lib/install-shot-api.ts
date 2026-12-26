/** Swap live API methods for wireframe fixtures. Call once before mounting /shots. */
import { api } from "./api";
import * as f from "./shot-fixtures";

let installed = false;

export function installShotApi() {
  if (installed) return;
  installed = true;
  api.me = async () => f.me;
  api.adminServices = async () => ({ services: f.adminCards });
  api.adminDetails = async () => f.adminGasDetails;
  api.status = async () => ({ ok: true, checkedAt: new Date().toISOString(), services: [] });
  api.rewards = async () => f.rewards;
  api.rewardsRefresh = async () => ({ changed: false });
  api.rewardsHistory = async () => f.rewardHistory;
  api.rewardsBoard = async () => ({ ...f.rewards.leaderboard!, rows: Array.from({ length: 40 }, (_, i) => ({ rank: i + 1, name: "A••••", points: String(48_200 - i * 1_000) })) });
  api.adminRewards = async () => f.adminRewards;
  api.adminPool = async () => f.adminPool;
  api.home = async () => f.home;
  api.jars = async () => f.jars;
  api.holdings = async () => f.holdings;
  api.receipts = async () => f.receipts;
  api.pending = async () => ({ items: f.pending });
  api.receiptDelete = async () => {};
  api.receiptKeep = async () => {};
  api.gmailAmounts = async () => ({ checked: 0, found: 0, left: 0 });
  api.gmailState = async () => { const g = new URLSearchParams(location.search).get("gmail"); return g === "off" ? { state: "no_access", enabled: false } : g === "none" ? { state: "no_access", enabled: true } : g ? { ...f.gmail, state: g as typeof f.gmail.state } : f.gmail; }; // ?gmail=off|none|revoked|scanning
  api.gmailRuns = async () => ({ runs: f.gmailRuns });
  api.gmailFetch = async () => ({ run: f.gmailRuns[0] });
  api.invoices = async ({ state }) => ({ items: f.invoices.filter(i => state === "all" ? i.state !== "ignored" : state === "found" ? ["found", "failed"].includes(i.state) : i.state === (state === "filtered" ? "ignored" : state)) });
  api.invoicesBulk = async (action, ids) => { for (const i of f.invoices) if (ids.includes(i.messageId)) Object.assign(i, action === "undo" || action === "restore" ? { state: "found", checkReason: undefined } : { state: "ignored", checkReason: action === "hide_sender" ? "hidden_sender" : "removed" }); return { ids }; };
  api.invoice = async (id) => ({ ...f.invoice, ...(f.invoices.find(i => i.messageId === id) ?? {}) });
  api.invoiceFix = async () => f.invoice;
  api.aiCredit = async () => f.aiCredit;
  api.aiQuote = async (s) => { const n = s.kind === "explain" ? 1 : s.ids?.length ?? 14; return { kind: s.kind, count: n, estUsd6: String(500 * n), maxUsd6: String(3000 * n), creditUsd6: f.aiCredit.availableUsd6, shortUsd6: "0", payUsd6: "0" }; };
  api.aiStart = async () => ({ jobId: "demo" });
  let step = 0;
  api.aiJob = async () => { step = Math.min(14, step + 5); return { id: "demo", kind: "read", status: step < 14 ? "running" : "done", total: 14, done: step, failed: 0, spentUsd6: String(step * 352), maxUsd6: "42000" }; };
  api.insights = async () => f.insights;
  api.rules = async () => f.rules;
  api.activity = async () => f.activity;
  api.depositAddress = async (chain) => ({ chain, address: (chain === "solana" ? f.me.solAddress : f.me.evmAddress)!, minUsd6: "1000000", sameAddressChains: [] });
  api.depositWatch = async () => ({ checkedAt: new Date().toISOString() });
  api.walletSendArcSent = async () => {};
  api.holding = async (id) => { const row = f.holdings.sections.flatMap(s => s.rows).find(r => r.assetId === id)!; return { ...row, freeQty: row.lockedQty ? "0" : row.qty, spentThisYearUsd6: "0", avgPriceUsd6: "0", paidTotalUsd6: "0", buys: [], proof: { links: {} }, issuerNote: "Sample data." }; };
  api.purchase = async () => f.purchase;
  api.buysReview = async () => ({ ...f.buyReview, expiresAt: new Date(Date.now() + 28_000).toISOString() });
  api.buyProgress = async () => f.buyDone;
  api.deselect = async () => f.purchase;
  api.makerOnly = async () => f.purchase;
  api.confirm = async () => ({ action: { kind: "evm_calls" as const, chain: "arc", calls: [], summary: "demo" } });
  api.confirmSubmitted = async () => ({ ...f.purchase, status: "saved" as const });
  // Demo: an Arc-funded buy, so the one-approval step sheet shows (calldata is display-only here).
  api.buy = async () => ({
    batchId: f.SHOT_IDS.batch,
    action: {
      kind: "evm_calls" as const, chain: "arc", summary: "demo",
      calls: [{ to: "0x0", data: "0x01", value: "0" as const }, { to: "0x0", data: "0x01", value: "0" as const }, { to: "0x0", data: "0x01", value: "0" as const }],
      labels: ["Allow the vault to take this amount", "Move USDC into your vault", "Send USDC to your Solana wallet (CCTP)"],
    },
  });
  api.buyRetry = async () => ({ status: "swap_ready" as const });
  api.putRules = async (patch) => ({ ...f.rules, ...patch });
  api.markets = async () => f.markets;
  api.market = async () => f.marketDetail;
  api.marketPrices = async (ids) => ({ at: new Date().toISOString(), prices: Object.fromEntries(f.markets.items.filter(i => ids.includes(i.assetId)).map(i => [i.assetId, { priceUsd6: i.priceUsd6, priceAt: new Date().toISOString(), change24hBps: i.change24hBps }])) });
  api.candles = async (_id, range) => f.candles(range);
  api.marketBuyReview = async (_id, amountUsd6) => f.marketBuyReview(amountUsd6);
  api.sellsReview = async (_id, size) => { await new Promise(r => setTimeout(r, 400)); return f.sellReview(typeof size === "object" ? size : size ? { qty: size } : undefined); };
  api.walletAssets = async () => f.walletAssets;
  api.loans = api.loansAll = async () => f.loans;
  api.loanStocks = async () => f.loanStocks;
  api.loanHistory = async () => f.loanHistory;
  api.loan = async () => f.loanDetail;
  api.loanMarkets = async () => f.loanMarkets;
}
