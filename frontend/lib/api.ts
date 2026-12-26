/**
 * Typed client for the Ownback API (backend/api-contract.md).
 * Always same-origin `/api`: next.config.ts proxies it to NEXT_PUBLIC_API_URL, so the
 * Lax session cookie works in production without cross-site CORS.
 */
let API_BASE = "/api";
let authHeaders: () => Record<string, string> = csrfHeader;
/** Native app (docs/17): absolute API URL and `Authorization: Bearer` instead of cookies + CSRF. Web never calls this. */
export function configureApi(o: { base: string; authHeaders: () => Record<string, string> }) {
  API_BASE = o.base.replace(/\/$/, ""); authHeaders = o.authHeaders;
}

export type Usd6 = string;

export class ApiError extends Error {
  constructor(public code: string, public status: number, public details?: unknown) { super(code); }
}

function csrfHeader(): Record<string, string> {
  if (typeof document === "undefined") return {};
  const m = document.cookie.match(/(?:^|; )ob_csrf=([^;]*)/);
  return m ? { "x-ob-csrf": decodeURIComponent(m[1]) } : {};
}

export const idempotencyKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

// After refreshAll (a buy, deposit or sell just finished) GETs skip the server's short cache for a few seconds.
let freshUntil = 0;
export function wantFresh() { freshUntil = Date.now() + 5_000; }

export async function apiJson<T>(path: string, init: RequestInit & { idempotent?: boolean } = {}): Promise<T> {
  const isForm = typeof FormData !== "undefined" && init.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isForm || !init.body ? {} : { "content-type": "application/json" }),
    ...authHeaders(),
    ...(init.idempotent ? { "Idempotency-Key": idempotencyKey() } : {}),
    ...(!init.method && Date.now() < freshUntil ? { "cache-control": "no-cache" } : {}),
    ...((init.headers as Record<string, string>) || {}),
  };
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...init, headers, credentials: "include" });
  } catch {
    throw new ApiError("OFFLINE", 0);
  }
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => undefined);
  // A cut-off or non-JSON 200 must never reach the (persisted) screen cache as `{}`.
  if (res.ok && body === undefined) throw new ApiError("UPSTREAM", res.status);
  if (!res.ok) {
    const err = (body as { error?: { code?: string; details?: unknown } })?.error;
    throw new ApiError(err?.code || (res.status === 401 ? "UNAUTHENTICATED" : "UPSTREAM"), res.status, err?.details);
  }
  return body as T;
}

const get = <T,>(p: string) => apiJson<T>(p);
const send = <T,>(method: string, p: string, body?: unknown, idempotent = false) =>
  apiJson<T>(p, { method, body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body), idempotent });

/* ───────── Types (subset of api-contract.md the UI reads) ───────── */

export type Me = { id: string; authKind: "privy" | "seed"; email?: string; displayName: string; evmAddress?: string; solAddress?: string; referralCode: string; onboarded: boolean; rewards?: boolean; loans?: boolean };
export type Balance = { totalUsd6: Usd6; byType: { stocksCommodities: Usd6; stablecoins: Usd6; crypto: Usd6 }; stale: boolean; pricesAt: string; usdc: { freeUsd6: Usd6; inJarsUsd6: Usd6; arrivingUsd6: Usd6 }; loansOwedUsd6?: Usd6 };
export type ReceiptStatus = "bought" | "in_jar" | "needs_review" | "to_confirm" | "skipped" | "fallback";
/** A shop as shown: its proper name, its logo when we have one, and a category id to draw when we don't. */
export type ShopFace = { shop: string; brand?: string; logo?: string; kind?: string };
export type ReceiptRow = ShopFace & { id: string; item: string; /** How many products are on it. */ items?: number; source?: string; addedAt?: string; /** The purchase (or Gmail invoice) this one repeats. */ copyOf?: string; copyOfInvoice?: boolean; local: { amount: string; currency: string }; amountUsd6: Usd6; date: string; status: ReceiptStatus; investUsd6: Usd6; icon?: string; category?: string };
export type Price = { usd6PerUnit: Usd6; at: string; source: string };
export type HoldingRow = { assetId: string; name: string; icon?: string; subtitle: string; qty?: string; token?: string; chain?: string; issuer?: string; valueUsd6: Usd6; price?: Price; freeQty?: string; lockedQty?: string };
export type Home = { balance: Balance; stats: { receipts: number; spendingUsd6: Usd6; inJarsUsd6: Usd6 }; topHoldings: HoldingRow[]; recentReceipts: ReceiptRow[]; nextBuy: { at: string; readyJars: number } };
export type Holdings = { balance: Balance; sections: { key: string; totalUsd6: Usd6; rows: HoldingRow[] }[] };
export type HoldingDetail = HoldingRow & { freeQty?: string; spentThisYearUsd6: Usd6; avgPriceUsd6: Usd6; paidTotalUsd6: Usd6; buys: { batchId: string; at: string; qty: string; priceUsd6: Usd6; amountUsd6: Usd6 }[]; proof: { batchId?: string; source?: "jar" | "market"; startedAt?: string; finishedAt?: string; qty?: string; spentUsd6?: Usd6; fillPriceUsd6?: Usd6; receipts?: { count: number; lastAt?: string; lastId?: string }; arkiv?: { key: string; url: string }; arcTx?: string; venueTx?: string; links: Record<string, string> }; issuerNote: string };
export type JarState = "filling" | "ready" | "approved" | "buying" | "returning" | "paused" | "fees_high" | "no_venue";
export type Jar = { assetId: string; name: string; icon?: string; role: string; amountUsd6: Usd6; readyMinUsd6: Usd6; state: JarState; token?: string; price?: Price; note?: string };
export type Jars = { jars: Jar[]; nextReminderAt: string; estFeesUsd6: Usd6 };
export type Fees = { totalUsd6: Usd6; pctBps: number; covered?: boolean; withinCap?: boolean };
export type SignableAction =
  | { kind: "evm_calls"; chain: string; calls: { to: string; data: string; value: "0" }[]; labels?: string[]; summary: string }
  | { kind: "sol_tx"; txBase64: string; feePayer: string; summary: string }
  | { kind: "typed_data"; typedData: unknown; summary: string };
/** D46: one token a jar can buy, quoted exactly at the jar's amount. Stats are display only. */
export type BuyOption = { assetId: string; token?: string; mint?: string; decimals?: number; issuer?: string; icon?: string; chain: string; venue: string; price: { usd6PerUnit: Usd6 }; refPriceUsd6: Usd6; estQty: string; minQty?: string; fees: Fees; selectable: boolean; reason?: "fees_high" | "no_venue"; arkiv?: { key: string; url: string }; recommended: boolean; mcapUsd6?: Usd6; volume24hUsd6?: Usd6; liquidityUsd6?: Usd6; gapBps?: number; route?: string[]; exchanges?: number; thin?: boolean };
/** A jar (company) or a Markets token. Top-level token fields are the default token (`tokenAssetId`). */
export type BuyRow = Omit<BuyOption, "recommended"> & { name: string; amountUsd6: Usd6; jarAmountUsd6: Usd6; suggestedUsd6: Usd6; tokenAssetId?: string; recommended?: string; options?: BuyOption[] };
export type BuyReview = { quoteId: string; expiresAt: string; rows: BuyRow[]; totalUsd6: Usd6; fees: Fees; funding: { solanaUsdc6: Usd6; arcUsdc6: Usd6; bridgeUsd6: Usd6 }; network?: NetworkFees; destination: string };
/** Paid on top of the amount: Arc gas from the user's Arc USDC when bridging (approx.); Solana fees by Ownback's relay. */
export type NetworkFees = { arcUsd6?: Usd6; solanaPaidBy: "ownback" | "buyer" /* D50: buyer picks at the swap step */ };
/** D50: who pays Solana gas on a buy swap. */
export type FeeMode = "usdc" | "sol" | "gasless";
export type Relay = { address: string; balanceLamports: string; minLamports: string; ok: boolean };
type FeeOpt = { available: boolean; reason?: string };
export type GaslessRow = { assetId: string; ok: boolean; reason?: string; router?: string; minUsd6?: Usd6; feeBps?: number; feeUsd6?: Usd6;
  gas?: { signatureLamports: number; signaturePaidBy: "you" | "jupiter" | "none"; priorityLamports: number; priorityPaidBy: "you" | "jupiter" | "none"; rentLamports: number; rentPaidBy: "you" | "jupiter" | "none" } };
export type FeeOptions = {
  solPriceUsd6: Usd6;
  usdc: FeeOpt & { relay?: Relay; charged: boolean; gasLamports: number; rentLamports: number; gasUsd6: Usd6; rentUsd6: Usd6; totalUsd6: Usd6 };
  sol: FeeOpt & { address: string; balanceLamports: string; needLamports: string; gasLamports: number; rentLamports: number; keepLamports: number; needUsd6: Usd6 };
  gasless: FeeOpt & { minUsd6?: Usd6; rows: GaslessRow[] };
};
export type BuyStatus = "bridging" | "attesting" | "minting" | "swap_ready" | "swapping" | "done" | "done_partial" | "failed";
export type BuyEntry = { assetId: string; name: string; icon?: string; token?: string; status: "quoted" | "waiting" | "sent" | "bought" | "paused"; amountUsd6: Usd6; spentUsd6?: Usd6; fillPriceUsd6?: Usd6; qty?: string; error?: string; venueTx?: string; explorerUrl?: string; exchange?: string };
export type BuyProgress = { batchId: string; status: BuyStatus; trigger?: "approval" | "user" | "market"; startedAt: string; totalUsd6: Usd6; bridgeUsd6: Usd6; error?: string; links: { arc?: string; mint?: string }; entries: BuyEntry[]; boughtUsd6: Usd6; destination: string };
export type BuyStart = { batchId: string; action?: Extract<SignableAction, { kind: "evm_calls" }> };
export type SolAction = Extract<SignableAction, { kind: "sol_tx" }>;
export type EvmAction = Extract<SignableAction, { kind: "evm_calls" }>;
/** What each wallet can send (GET /wallet/assets). Arc `maxUsd6` already leaves the gas for one transfer. */
export type WalletAssets = { arc: { usdcUsd6: Usd6; vaultFreeUsd6: Usd6; reserveUsd6: Usd6; maxUsd6: Usd6 }; solana: { usdcUsd6: Usd6; sol?: { lamports: string; valueUsd6: Usd6 }; tokens: { assetId: string; name: string; icon?: string; token: string; decimals: number; raw: string; qty: string; valueUsd6: Usd6 }[] }; stale: boolean };
export type WalletClose = { arc?: { to: string; amountUsd6: Usd6; reserveUsd6: Usd6; action: EvmAction }; solana?: { to: string; sendId: string; more: boolean; action: SolAction } };
export type SellReview = { assetId: string; name: string; icon?: string; token: string; mint: string; decimals: number; heldQty: string; qty: string; amountRaw: string; estUsdcUsd6: Usd6; minUsdcUsd6?: Usd6; priceUsd6: Usd6; execPriceUsd6?: Usd6; fees: Fees; destination: string; costBasisUsd6?: Usd6; pnlUsd6?: string; request?: { qty: string | null; usd6: string | null; pct: string | null }; network?: NetworkFees };
/* Markets (docs/12-markets.md) */
export type UsMarket = "open" | "closed" | "pre" | "post";
export type MarketClass = "stock" | "index" | "commodity";
export type MarketItem = { assetId: string; name: string; ticker: string; token: string; icon?: string; class: MarketClass; chain: "solana"; liquid?: boolean; issuer?: string; venue?: string; priceUsd6: Usd6 | null; priceAt: string | null; change24hBps: number | null; liquidityUsd6: Usd6 | null; volume24hUsd6?: Usd6; exchanges?: number; thin?: boolean; spark: Usd6[]; held: boolean; positionUsd6?: Usd6 };
export type Markets = { pricesAt: string; usMarket: UsMarket; items: MarketItem[] };
export type MarketPrices = { at: string; prices: Record<string, { priceUsd6: Usd6 | null; priceAt: string | null; change24hBps: number | null }> };
export type MarketTrade = { kind: "buy" | "sell"; source: "jar" | "market" | "holding"; at: string; doneAt?: string; qty: string; amountUsd6: Usd6; priceUsd6?: Usd6; link: string; exchange?: string; txs?: { arc?: string; solana?: string } };
export type MarketDetail = {
  assetId: string; name: string; ticker: string; token: string; icon?: string; class: MarketClass; chain: "solana"; mint: string; decimals: number; issuer: string;
  links: { mint: string; issuer?: string }; priceUsd6: Usd6 | null; priceAt: string | null; change24hBps: number | null; liquidityUsd6: Usd6 | null; volume24hUsd6: Usd6 | null; usMarket: UsMarket;
  /** D47: every exchange it trades on (pools of USDC/USDT/SOL ≥ $1k); `quotable` = Ownback can buy or sell there. */
  exchanges?: ExchangeRow[]; thin?: boolean | null; chartPool?: { dex: string; url: string };
  /** `qty` counts stock locked in loans (D49); `freeQty` is what can be sold. */
  position: { qty: string; freeQty?: string; freeValueUsd6?: Usd6; valueUsd6: Usd6; avgCostUsd6: Usd6; pnlUsd6?: string; pnlBps?: number } | null;
  tradable: { buy: boolean; sell: boolean; reason?: "no_route" | "relay_off" | "feature_off" | "nothing_held" };
  funds: { solanaUsdcUsd6: Usd6; arcUsdcUsd6: Usd6; maxBuyUsd6: Usd6 };
  recent: MarketTrade[];
};
export type ExchangeRow = { key: string; label: string; pools: number; liquidityUsd6: Usd6; volume24hUsd6: Usd6; priceUsd6?: Usd6; quotable: boolean };
/** D47 Compare exchanges: `key` is 'best' (Jupiter over every exchange) or an exchange. `out` = tokens (buy) or Usd6 (sell). */
export type ExchangeOption = { key: string; label: string; status: "ok" | "pending" | "no_route" | "error"; quotedAt?: string; outRaw: string | null; out?: string; minOut?: string; impactBps?: number; route?: string[]; liquidityUsd6?: Usd6; volume24hUsd6?: Usd6; pools?: number; recommended: boolean; diffBps: number | null; tooCostly?: boolean };
export type ExchangeQuotes = { assetId: string; side: "buy" | "sell"; amount: string; token: string; decimals: number; at: string; feeIncluded: boolean; complete: boolean; retryMs?: number; exchangesUnknown?: boolean; options: ExchangeOption[]; others: { key: string; label: string; liquidityUsd6: Usd6 }[] };
export type ChartRange = "1D" | "1W" | "1M" | "3M" | "1Y" | "ALL";
export type Candle = { t: number; o: Usd6; h: Usd6; l: Usd6; c: Usd6 };
export type Candles = { range: ChartRange; interval: string; source: string; stale: boolean; candles: Candle[]; reason?: "not_enough_history" | "upstream" };
export type MarketBuyReview = BuyReview & { row: BuyRow };
export type SellSize = { qty?: string; usd6?: Usd6; pct?: 25 | 50 | 75 | 100 };
export type SellProgress = { sellId: string; status: "signing" | "sent" | "done" | "failed"; assetId: string; qty: string; venueTx?: string; explorerUrl?: string; receivedUsd6?: Usd6; error?: string; exchange?: string };
export type MoveProgress = { moveId: string; status: string; amountUsd6: Usd6; links: { sol?: string; arc?: string }; error?: string };
export type Allocation = { assetId: string; name: string; icon?: string; role: "maker" | "supplier" | "material" | "fallback"; tokenized: boolean; amountUsd6: Usd6; selected: boolean; why?: string };
export type PurchaseStatus = "reading" | "read_failed" | "needs_details" | "ready" | "needs_review" | "not_listed" | "skipped" | "confirming" | "saved" | "deleted";
export type ReadStep = { key: "read" | "convert" | "understand" | "jury" | "judge" | "resolve"; state: "todo" | "running" | "done" | "failed"; label: string };
export type ReadError = "not_a_receipt" | "og_unavailable" | "timeout" | "no_total" | "no_product";
export type DetailItem = { name: string; brand?: string | null; model?: string | null; category?: string | null; qty: number; unitPrice?: string | null; lineTotal?: string | null };
export type PurchaseDetails = { merchant?: string | null; date?: string | null; currency: string; subtotal?: string | null; tax?: string | null; total: string; items: DetailItem[] };
export type DetailField = "merchant" | "date" | "currency" | "total" | "items";
/** D30 jury row: only `buyable` rows can get money. */
/** D43/D45: one token of a company; each token is its own asset. Stats are display only. */
export type VenueStat = { assetId: string; symbol: string; issuer: string; icon?: string; tradable: boolean; feeBps: number | null; priceUsd6?: Usd6; mcapUsd6?: Usd6; volume24hUsd6?: Usd6; liquidityUsd6?: Usd6; gapBps?: number; exchanges?: number; thin?: boolean };
export type JuryRow = { name: string; ticker?: string; role?: string; why: string; agree: number; of: number; status: "buyable" | "tokenized_unverified" | "not_onchain" | "private"; assetId?: string; symbol?: string; venues?: VenueStat[] };
export type Analysis = { productType: "physical" | "digital" | "service" | "cpg" | null; category: string | null; parent: JuryRow | null; enablers: JuryRow[]; commodities: JuryRow[]; /** A receipt with several products: what each one matched. */ products?: { name: string; qty: number; weight: number; parent: JuryRow | null; enablers: JuryRow[]; commodities: JuryRow[] }[]; jurors: { model: string; persona: string; ok: boolean }[]; cached: boolean };
export type Purchase = { id: string; status: PurchaseStatus; source: string; steps: ReadStep[]; receipt?: { shop: string; place?: string; date: string; items: string[]; local: { amount: string; currency: string }; fxRate: string; amountUsd6: Usd6 }; details?: Partial<PurchaseDetails> & { missing?: DetailField[] }; analysis?: Analysis; investUsd6?: Usd6; rateBps?: number; split?: { maker: number; behind: number; materials: number }; allocations: Allocation[]; ogRequestIds: string[]; readError?: ReadError; limit?: { usedUsd6: Usd6; capUsd6: Usd6; leftUsd6: Usd6 } };
/** One purchase waiting for the user's OK. */
export type PendingPurchase = Purchase & { face: ShopFace; items: number };
export type Receipts = { stats: { count: number; spentUsd6: Usd6; putToWorkUsd6: Usd6 }; groups: { month: string; rows: ReceiptRow[] }[]; nextCursor: string | null };
export type ActivityCategory = "receipt" | "buy" | "sell" | "funds" | "send" | "move" | "loan" | "reward" | "rules" | "notice";
/** `amountUsd6` is signed for the wallet ("-" went out); on a receipt it is the purchase price. */
export type ActivityItem = { id: string; kind: string; category?: ActivityCategory; title: string; body: string; link: string; at: string; amountUsd6?: string; asset?: { assetId: string; name: string; icon?: string; token?: string; qty?: string }; txUrl?: string };
export type Activity = { groups: { label: "Today" | "Earlier"; items: ActivityItem[] }[] };
export type Rules = { rateBps: number; monthlyCapUsd6: Usd6; readyMinUsd6: Usd6; maxFeeBps: number; fallbackAsset: string; split: { maker: number; behind: number; materials: number }; buyDay: "sun"; onchainSynced: boolean };
export type DepositAddress = { chain: string; address: string; minUsd6: Usd6; sameAddressChains: string[] };
export type DepositWatch = { checkedAt: string; deposit?: { id: string; chain: string; amountUsd6: Usd6; status: string } };
/* docs/22: Gmail invoices, AI credit and Insights */
export type GmailRun = { id: string; kind: "first" | "new" | "older"; status: "running" | "done" | "stopped" | "failed"; from: string; to: string; checked: number; found: number; startedAt: string; finishedAt?: string; error?: "revoked" | "google_busy" | "ours" };
export type GmailState = { state: "none" | "no_access" | "scanning" | "found" | "caught_up" | "revoked"; enabled?: boolean; email?: string; counts?: { waiting: number; toCheck: number; read: number; filtered?: number }; lastRun?: GmailRun; coveredFrom?: string };
export type InvoiceState = "found" | "queued" | "read" | "check" | "failed" | "ignored";
export type InvoiceRow = ShopFace & { messageId: string; /** The sender's domain. */ from?: string | null; /** When it was sent, to the minute. */ at?: string; items?: number; summary: string; docType: string | null; date: string; state: InvoiceState; local?: { amount: string; currency: string }; amountUsd6?: Usd6; category?: string; checkReason?: string; duplicateOf?: string; purchaseId?: string };
export type InvoiceFacts = { legalName?: string | null; subtotal?: string | null; tax?: string | null; taxType?: string | null; sellerTaxId?: string | null; shipping?: string | null; discount?: string | null; tip?: string | null; payMethod?: string | null; trialEndsOn?: string | null; deliveryOn?: string | null; billingPeriod?: string | null; every?: string | null; fxRate?: string; fxDate?: string; items?: { name: string; brand?: string | null; qty: number; lineTotal?: string | null }[] };
export type Invoice = InvoiceRow & { senderDomain: string | null; senderOk: boolean | null; receivedAt?: string; payStatus: string | null; orderNo: string | null; invoiceNo: string | null; dueOn: string | null; renewsOn: string | null; returnBy: string | null; facts: InvoiceFacts };
export type InvoiceFix = { shop: string; total: string; currency: string; date: string; category: string };
export type AiScope = { kind: "read" | "match" | "explain"; ids?: string[]; from?: string; to?: string };
export type AiQuote = { kind: AiScope["kind"]; count: number; products?: number; estUsd6: Usd6; maxUsd6: Usd6; creditUsd6: Usd6; shortUsd6: Usd6; payUsd6: Usd6 };
export type AiJob = { id: string; kind: AiScope["kind"]; status: "running" | "done" | "stopped" | "failed"; total: number; done: number; failed: number; spentUsd6: Usd6; maxUsd6: Usd6 };
export type AiCredit = { availableUsd6: Usd6; reservedUsd6: Usd6; canPay: boolean; feeBps: number; minUsd6: Usd6; maxUsd6: Usd6; covers: { read: number; match: number }; job?: AiJob; history: { id: string; kind: "grant" | "topup" | "fee" | "charge" | "refund"; usd6: string; at: string; txHash?: string }[] };
type Soon = ShopFace & { id: string; on: string; usd6?: Usd6 };
export type Insights = { from: string; to: string; step: "day" | "week" | "month"; spentUsd6: string; previousUsd6: string; previousFrom: string; previousTo: string; purchases: number; refundsUsd6: string; taxUsd6: string; series: { on: string; usd6: string }[]; categories: { name: string; usd6: string; count: number }[]; shops: { name: string; usd6: string; count: number; category?: string; brand?: string; logo?: string }[]; products: { name: string; qty: number; orders: number }[]; copies: number; renewals: Soon[]; returns: Soon[]; due: Soon[]; toCheck: number; unread: number; note?: { summary: string; points: string[]; at: string } };

/* D49 loans: Usd6 strings, LTVs and rates in basis points. */
export type LoanHealth = "safe" | "watch" | "at_risk";
export type LoanVenue = "jupiter" | "kamino";
export type LoanCollateral = { assetId: string; name: string; icon?: string; token: string; qty: string; raw: string; decimals: number; valueUsd6: Usd6; priceUsd6: Usd6; maxLtvBps: number; liqLtvBps: number; withdrawableRaw: string };
export type Loan = { loanId: string; venue: LoanVenue; venueLabel: string; account?: string; explorerUrl?: string; collateral: LoanCollateral[]; collateralUsd6: Usd6; owedUsd6: Usd6; principalUsd6: Usd6; interestUsd6: Usd6; rateBps: number; ltvBps: number; maxLtvBps: number; liqLtvBps: number; health: LoanHealth; dropToLiqBps: number; borrowLimitUsd6: Usd6; borrowRoomUsd6: Usd6; liqPriceUsd6?: Usd6; openedAt?: string };
export type Loans = { enabled: boolean; loans: Loan[]; owedUsd6: Usd6; /** Lenders that didn't answer: their loans are missing here. */ down?: string[] };
export type LoanHistory = { id: string; loanId: string; venue: LoanVenue; venueLabel: string; kind: LoanOpKind; at: string; assets: { assetId: string; name: string; icon?: string; token: string; qty: string }[]; token?: string; qty?: string; debtUsd6: string; feeUsd6: Usd6; /** Stopped before its last step. */ partial?: boolean; explorerUrl?: string };
export type LoanHistoryPage = { items: LoanHistory[]; nextCursor: string | null; lifetime?: { borrowedUsd6: Usd6; repaidUsd6: Usd6; feesUsd6: Usd6 } };
export type LoanDetail = (Loan & { closed?: undefined } | { loanId: string; closed: true }) & { usdcFreeUsd6: Usd6 | null; history: LoanHistory[] };
export type LoanLender = { venue: LoanVenue; label: string; maxLtvBps: number; liqLtvBps: number; rateBps: number; priceUsd6: Usd6; minBorrowUsd6: Usd6; availableUsd6: Usd6; paused: boolean; recommended: boolean; setupFeeUsd6: Usd6; loanId?: string };
export type LoanMarkets = { assetId: string; name: string; icon?: string; token: string; decimals: number; freeRaw: string; freeQty: string; priceUsd6: Usd6; lenders: LoanLender[] };
export type LoanStock = LoanMarkets & { freeValueUsd6: Usd6 };
export type LoanStocks = { assets: LoanStock[]; stale: boolean };
export type LoanOpKind = "open" | "borrow" | "repay" | "add" | "withdraw" | "close";
export type LoanOpBody = { kind: LoanOpKind; venue?: LoanVenue; assetId?: string; assets?: { assetId: string; colQty?: string }[]; loanId?: string; colQty?: string; usd6?: Usd6; all?: boolean; maxFeeUsd6?: Usd6 };
export type LoanOpStart = { opId: string; status?: "done"; loanId?: string; step: number; steps: number; feeUsd6?: Usd6; action?: SolAction };
export type LoanOpSubmit = { status: "done"; loanId: string; explorerUrl: string; usdcDeltaUsd6: string } | { status: "next"; loanId: string; step: number; steps: number; explorerUrl: string; action: SolAction };

/* Rewards (docs/20-rewards.md): points as digit strings, 1,000 points = $1. */
export type RewardKind = "x_connect" | "x_follow" | "x_engage" | "receipt_add" | "hold" | "buy_keep" | "referral" | "link_review";
export type RewardClaimState = "pending" | "review" | "approved" | "rejected";
export type RewardHold = { claimId: string; points?: string; state: "waiting" | "active" | "below" | "matured" | "failed"; okSeconds: number; needSeconds: number; finishAt?: string; topUpBy?: string; checkedAt?: string; asset?: string; minUsd6?: Usd6; valueUsd6?: Usd6; addUsd6?: Usd6 };
export type RewardStep = { action: "like" | "repost" | "reply"; points: string; state?: RewardClaimState; reason?: string };
export type RewardCampaign = {
  id: string; kind: RewardKind; title: string; body: string; points: string; status: "live" | "paused" | "ended" | "soon" | "full"; tierBonus: boolean; inviteOnly: boolean;
  spots?: { max: number; left: number }; startsAt?: string; endsAt?: string; limit: { max: number; per: "once" | "day" | "week" | "month"; used: number };
  handle?: string; postUrl?: string; minUsd6?: Usd6; days?: number; steps?: RewardStep[]; mine?: { state: RewardClaimState; reason?: string }; holds: RewardHold[]; doneCount: number; earnedPoints?: string;
};
export type RewardRedemption = { id: string; points: string; usd6: Usd6; state: "review" | "claimable" | "sending" | "claimed" | "rejected"; at: string; claimedAt?: string; txUrl?: string; reason?: string };
export type RewardTier = { name: string; minUsd6: Usd6; days: number; multBps: number };
export type RewardBoard = { total: number; rows: { rank: number; name: string; points: string; me?: true }[]; me?: { rank: number; points: string } };
export type RewardTotals = { earnedPoints: string; balancePoints: string; redeemablePoints: string; pendingPoints: string; redeemedPoints: string; reviewUsd6: Usd6; toClaimUsd6: Usd6; claimedUsd6: Usd6 };
export type Rewards = {
  totals: RewardTotals; minRedeemPoints: string; pointsPerUsd: string; redeemOpen: boolean; blocked: boolean; tier: { name: string; multBps: number } | null; tiers: RewardTier[]; valueUsd6: Usd6 | null; readAt?: string;
  x: { username: string } | null; inviteCode: string; friends: number; campaigns: RewardCampaign[]; redemptions: RewardRedemption[]; leaderboard: RewardBoard | null;
};
export type RewardEntry = { id: string; at: string; kind: "earn" | "adjust" | "redeem" | "refund" | "claimed"; points?: string; usd6?: Usd6; title?: string; note?: string; txUrl?: string };
export type RewardHistory = { items: RewardEntry[]; nextCursor: string | null };

export type AdminRewardSettings = { redeemOpen: boolean; minRedeemPoints: number; autoApproveUsd6: Usd6; userDailyUsd6: Usd6; totalDailyUsd6: Usd6; poolWarnUsd6: Usd6; minAccountAgeDays: number; checksPerDay: number; graceHours: number; leaderboardOn: boolean; tiers: RewardTier[] };
export type AdminCampaignInput = { title: string; body: string; status: "draft" | "live" | "paused" | "ended"; hidden: boolean; points: number; maxUsers: number | null; maxPoints: number | null; perUser: number; per: "once" | "day" | "week" | "month"; inviteOnly: boolean; tierBonus: boolean; params: Record<string, unknown>; startsAt: string; endsAt: string | null; sort: number };
export type AdminCampaign = AdminCampaignInput & { id: string; kind: RewardKind; users: number; done: number; running: number; pointsOut: string };
export type AdminPool = { level: "off" | "unknown" | "ok" | "low" | "urgent" | "mismatch"; balanceUsd6?: Usd6; promisedUsd6: Usd6; freeUsd6?: string; daysLeft?: number | null; owedPointsUsd6: Usd6; address?: string; signerGasUsd6?: Usd6; signerOk?: boolean; paused?: boolean };
export type HeldToken = { address: string; symbol: string; decimals: number; raw: string; qty: string };
/** Admin → Rewards → Pool. `tokens: null` = the network couldn't list them. */
export type AdminPoolDesk = {
  missing: string[]; wallet: { address: string; usdcUsd6: Usd6 | null; maxUsd6: Usd6 | null; isOwner: boolean } | null;
  key: { address: string; gasUsd6: Usd6 | null; perPayoutUsd6: Usd6 | null; payoutsLeft: number | null; low: boolean; tokens: HeldToken[] | null } | null;
  pool: { address: string; owner: string; payer: string; keyOk: boolean; paused: boolean; balanceUsd6: Usd6; promisedUsd6: Usd6; totalPaidUsd6: Usd6; maxPerPaymentUsd6: Usd6; maxPerDayUsd6: Usd6; leftTodayUsd6: Usd6; tokens: HeldToken[] | null } | null;
};
export type AdminPoolAction = { do: "fund" | "gas"; amountUsd6: Usd6 } | { do: "withdraw"; token?: string; amountRaw: string; to: string } | { do: "pause" | "unpause" | "useKey" } | { do: "limits"; perPaymentUsd6: Usd6; perDayUsd6: Usd6 };
export type AdminRewards = {
  settings: AdminRewardSettings; pool: AdminPool; x: { missing: string[]; account: string | null; broken: boolean; lastError: { at: string; message: string } | null }; alertsSet: boolean;
  counts: { people: number; earned: string; balance: string; claimed: Usd6; claims: number; redemptions: number; holds: number; below: number; stuck: number };
  campaigns: AdminCampaign[]; log: { action: string; target: string | null; at: string }[];
};
export type AdminReviewClaim = { id: string; userId: string; title: string; kind: RewardKind; action: string; points: string; reason: string | null; evidence: { url?: string; x?: string }; at: string; name: string; email: string | null; xUsername: string | null; postUrl: string | null; handle: string | null };
export type AdminReviewMoney = { id: string; userId: string | null; points: string; usd6: Usd6; state: RewardRedemption["state"]; checks: { key: string; ok: boolean }[]; error: string | null; at: string; name: string | null; email: string | null; joinedAt: string | null; doneCount: number };
export type AdminReview = { claims: AdminReviewClaim[]; redemptions: AdminReviewMoney[] };
export type AdminPerson = { id: string; name: string; email: string | null; xUsername: string | null; blocked: boolean; blockedReason: string | null; valueUsd6: Usd6 | null; joinedAt: string; earnedPoints: string; balancePoints: string; toClaimUsd6: Usd6; claimedUsd6: Usd6 };
export type AdminPersonDetail = {
  who: { id: string; name: string; email: string | null; login: string | null; wallet: string | null; joinedAt: string; blocked: boolean; blockedReason: string | null; xUsername: string | null; valueUsd6: Usd6 | null; readAt: string | null; friends: number };
  totals: RewardTotals; history: RewardHistory; invitedTo: string[];
  claims: { id: string; title: string; action: string; state: RewardClaimState; points: string; reason: string | null; evidence: { url?: string }; at: string; holdState: string | null; okSeconds: string | null; needSeconds: string | null }[];
  redemptions: (RewardRedemption & { checks: { key: string; ok: boolean }[]; error: string | null })[];
};

/* ───────── Endpoints ───────── */

export type PublicService = { id: string; name: string; tier: "required" | "partial" | "info"; ok: boolean; affects?: string };
export type PublicStatus = { ok: boolean; checkedAt: string; services: PublicService[] };
export type AdminCard = {
  id: string; name: string; group: string; tier: "required" | "partial" | "info"; what: string;
  status: "up" | "warn" | "down" | "unknown"; note?: string;
  metrics: { label: string; value: string }[];
  fund?: { chain: string; token: string; address: string; uri: string };
  links: { label: string; url: string }[];
  accountEmail?: string; access?: string;
};
export type AdminCell = string | { text: string; url: string };
export type AdminDetails = {
  metrics: { label: string; value: string }[];
  charts: { title: string; unit: string; kind: "bar" | "line"; points: { t: string; v: number }[] }[];
  tables: { title: string; columns: string[]; rows: AdminCell[][]; note?: string }[];
  access?: string;
};
const admin = (token: string, init: RequestInit = {}) => ({ ...init, headers: { "x-privy-token": token } });

export const api = {
  /** Service check before sign-in (docs/14). */
  status: () => apiJson<PublicStatus>("/status", { cache: "no-store" }),
  adminServices: (token: string, fresh = false) => apiJson<{ services: AdminCard[] }>(`/admin/services${fresh ? "?fresh=1" : ""}`, admin(token)),
  adminDetails: (token: string, id: string, fresh = false) => apiJson<AdminDetails>(`/admin/services/${encodeURIComponent(id)}/details${fresh ? "?fresh=1" : ""}`, admin(token)),
  adminDeploy: (token: string) => apiJson<{ ok: true }>("/admin/render/deploy", admin(token, { method: "POST" })),
  authPrivy: (accessToken: string, client?: "native", ref?: string) => send<{ user: Me; sessionToken?: string }>("POST", "/auth/privy", { accessToken, client, ref }),
  logout: () => send<void>("POST", "/auth/logout", {}),
  me: () => get<Me>("/me"),
  home: () => get<Home>("/home"),
  holdings: () => get<Holdings>("/holdings"),
  holding: (id: string) => get<HoldingDetail>(`/holdings/${encodeURIComponent(id)}`),
  jars: () => get<Jars>("/jars"),
  buysReview: (all = false, amounts?: Record<string, string>) =>
    amounts && Object.keys(amounts).length
      ? send<BuyReview>("POST", "/buys/review", { include: all ? "all" : "ready", amounts }, true)
      : get<BuyReview>(`/buys/review${all ? "?include=all" : ""}`),
  /** D46: `tokens` = { jarId: tokenAssetId } where the buyer picked another token than the default. */
  /** D47: `exchanges` = { jarId: exchangeKey } where the buyer held a token to one exchange. */
  buy: (quoteId: string, tokens?: Record<string, string>, exchanges?: Record<string, string>) => send<BuyStart>("POST", "/buys", {
    quoteId, ...(tokens && Object.keys(tokens).length ? { tokens } : {}), ...(exchanges && Object.keys(exchanges).length ? { exchanges } : {}),
  }, true),
  /** `retry` asks again for exchanges that errored (the sheet's Try again). Poll while `complete` is false. */
  exchangeQuotes: (assetId: string, side: "buy" | "sell", amount: string, retry = false) =>
    get<ExchangeQuotes>(`/quotes/exchanges?assetId=${encodeURIComponent(assetId)}&side=${side}&${side === "buy" ? "amountUsd6" : "amountRaw"}=${amount}${retry ? "&retry=1" : ""}`),
  buyArcSubmitted: (batchId: string, txHash: string) => send<{ status: BuyStatus }>("POST", `/buys/${batchId}/arc-submitted`, { txHash }),
  /** `best` after ROUTE_CHANGED: continue on the best route over every exchange. */
  buySwap: (batchId: string, assetId: string, best = false, feeMode?: FeeMode) => send<{ action: SolAction; estQty: string; token: string; route?: string[]; feeMode?: FeeMode; networkFeeUsd6?: Usd6; networkFeeLamports?: string; jupiterFeeBps?: number }>("POST", `/buys/${batchId}/swaps/${encodeURIComponent(assetId)}`, { ...(best ? { route: "best" } : {}), ...(feeMode ? { feeMode } : {}) }),
  buyFeeOptions: (batchId: string) => get<FeeOptions>(`/buys/${batchId}/fee-options`),
  feeOptions: (assetId: string, amountUsd6: string) => get<FeeOptions>(`/fee-options?assetId=${encodeURIComponent(assetId)}&amountUsd6=${amountUsd6}`),
  relay: () => get<Relay>("/relay"),
  buySwapSubmit: (batchId: string, assetId: string, signedTx: string) => send<{ status: "bought"; venueTx: string; explorerUrl: string; qty: string; spentUsd6: Usd6 }>("POST", `/buys/${batchId}/swaps/${encodeURIComponent(assetId)}/submit`, { signedTx }),
  buyRetry: (batchId: string) => send<{ status: BuyStatus }>("POST", `/buys/${batchId}/retry`, {}),
  arcTx: (hash: string) => get<{ status: "pending" | "success" | "reverted"; explorerUrl: string }>(`/chain/arc/tx/${hash}`),
  buyProgress: (batchId: string) => get<BuyProgress>(`/buys/${batchId}`),
  sellsReview: (assetId: string, size?: string | SellSize) => {
    const s: SellSize = typeof size === "string" ? { qty: size } : size ?? {};
    const q = s.pct ? `&pct=${s.pct}` : s.usd6 ? `&usd6=${s.usd6}` : s.qty ? `&qty=${encodeURIComponent(s.qty)}` : "";
    return get<SellReview>(`/sells/review?assetId=${encodeURIComponent(assetId)}${q}`);
  },
  sell: (assetId: string, qty?: string, source: "holding" | "market" = "holding", exchange?: string) =>
    send<{ sellId: string; action?: SolAction; estUsdcUsd6?: Usd6; route?: string[] }>("POST", "/sells", { assetId, source, ...(qty ? { qty } : {}), ...(exchange && exchange !== "best" ? { exchange } : {}) }),
  markets: () => get<Markets>("/markets"),
  marketPrices: (ids: string[]) => get<MarketPrices>(`/markets/prices?ids=${ids.map(encodeURIComponent).join(",")}`),
  market: (id: string) => get<MarketDetail>(`/markets/${encodeURIComponent(id)}`),
  candles: (id: string, range: ChartRange) => get<Candles>(`/markets/${encodeURIComponent(id)}/candles?range=${range}`),
  marketBuyReview: (assetId: string, amountUsd6: Usd6) => send<MarketBuyReview>("POST", "/markets/buy/review", { assetId, amountUsd6 }),
  sellSubmit: (sellId: string, signedTx: string) => send<{ status: "done"; venueTx: string; explorerUrl: string; receivedUsd6: Usd6 }>("POST", `/sells/${sellId}/submit`, { signedTx }),
  walletAssets: () => get<WalletAssets>("/wallet/assets"),
  walletSend: (b: { chain: "arc" | "solana"; asset: string; to: string; amountRaw: string }) => send<{ to: string; amountRaw: string; sendId?: string; action: SignableAction }>("POST", "/wallet/send", b),
  walletSendSubmit: (sendId: string, signedTx: string) => send<{ status: "done"; tx: string; explorerUrl: string }>("POST", `/wallet/send/${sendId}/submit`, { signedTx }),
  walletClose: (b: { arcTo?: string; solTo?: string }) => send<WalletClose>("POST", "/wallet/close", b),
  deleteAccount: () => send<void>("DELETE", "/account"),
  moveToArc: (amountUsd6: Usd6) => send<{ moveId: string; action: SolAction }>("POST", "/moves/to-arc", { amountUsd6 }),
  moveSubmit: (moveId: string, signedTx: string) => send<{ status: string; solTx: string; explorerUrl: string }>("POST", `/moves/${moveId}/submit`, { signedTx }),
  moveProgress: (moveId: string) => get<MoveProgress>(`/moves/${moveId}`),
  sellProgress: (sellId: string) => get<SellProgress>(`/sells/${sellId}`),
  receipts: (filter = "all") => get<Receipts>(`/receipts?filter=${filter}`),
  /** Takes a purchase out. Money already in jars stays there. */
  receiptDelete: (id: string) => send<void>("DELETE", `/receipts/${id}`),
  /** "Keep both": this one isn't a copy. */
  receiptKeep: (id: string) => send<void>("POST", `/receipts/${id}/keep`),
  pending: () => get<{ items: PendingPurchase[] }>("/purchases/pending"),
  walletSendArcSent: (txHash: string) => send<void>("POST", "/wallet/send/arc/sent", { txHash }),
  activity: () => get<Activity>("/activity"),
  rules: () => get<Rules>("/rules"),
  putRules: (patch: Partial<Rules>) => send<Rules>("PUT", "/rules", patch),
  depositAddress: (chain: string) => get<DepositAddress>(`/deposits/address?chain=${chain}`),
  depositWatch: (chain: string, since?: string) => get<DepositWatch>(`/deposits/watch?chain=${chain}${since ? `&since=${encodeURIComponent(since)}` : ""}`),
  gmailState: () => get<GmailState>("/gmail/state"),
  gmailConnect: (client: "web" | "native" = "web") => send<{ authUrl: string }>("POST", "/gmail/connect", { client }),
  gmailFinish: (code: string, state: string) => send<{ email: string }>("POST", "/gmail/finish", { code, state }),
  /** Looks for new invoices now. `months` looks further back (0 = everything). */
  gmailFetch: (months?: number) => send<{ run: GmailRun }>("POST", "/gmail/scan", months === undefined ? {} : { months }),
  gmailStop: () => send<void>("DELETE", "/gmail/scan"),
  /** Looks up printed totals, up to 40 emails a call; call again while `left` is above 0. */
  gmailAmounts: () => send<{ checked: number; found: number; left: number }>("POST", "/gmail/amounts"),
  gmailRuns: () => get<{ runs: GmailRun[] }>("/gmail/runs"),
  gmailDisconnect: (forget: boolean) => send<void>("DELETE", `/gmail?facts=${forget ? "delete" : "keep"}`),
  invoices: (o: { state: "all" | "found" | "read" | "check" | "filtered"; q?: string; from?: string; to?: string; before?: string; limit?: number }) => get<{ items: InvoiceRow[]; nextBefore?: string }>(`/gmail/invoices?${new URLSearchParams({ state: o.state, ...(o.q ? { q: o.q } : {}), ...(o.from ? { from: o.from } : {}), ...(o.to ? { to: o.to } : {}), ...(o.before ? { before: o.before } : {}), limit: String(o.limit ?? 100) })}`),
  invoice: (id: string) => get<Invoice>(`/gmail/invoices/${encodeURIComponent(id)}`),
  invoiceFix: (id: string, fix: InvoiceFix) => send<Invoice>("PATCH", `/gmail/invoices/${encodeURIComponent(id)}`, fix),
  invoicesBulk: (action: "remove" | "hide_sender" | "undo" | "restore" | "forget", ids: string[]) => send<{ ids: string[] }>("POST", "/gmail/invoices/bulk", { action, ids }),
  invoiceForget: (id: string) => send<void>("DELETE", `/gmail/invoices/${encodeURIComponent(id)}`),
  aiQuote: (s: AiScope) => send<AiQuote>("POST", "/ai/quote", s),
  aiStart: (s: AiScope, maxUsd6: Usd6) => send<{ jobId: string }>("POST", "/ai/jobs", { ...s, maxUsd6 }),
  aiJob: (id: string) => get<AiJob>(`/ai/jobs/${id}`),
  aiStop: (id: string) => send<void>("DELETE", `/ai/jobs/${id}`),
  aiCredit: () => get<AiCredit>("/ai/credit"),
  aiTopup: (usd6: Usd6) => send<{ to: string; usd6: Usd6; feeUsd6: Usd6; action: SignableAction }>("POST", "/ai/credit/topup", { usd6 }),
  aiTopupConfirm: (txHash: string) => send<{ availableUsd6: Usd6 }>("POST", "/ai/credit/topup/confirm", { txHash }),
  insights: (from: string, to: string) => get<Insights>(`/insights?from=${from}&to=${to}`),
  createPurchaseMedia: (field: "image" | "audio", file: Blob, name: string) => { const f = new FormData(); f.append(field, file, name); return send<{ purchaseId: string }>("POST", "/purchases", f, true); },
  createPurchaseTyped: (text: { product: string; amount: string; currency: string; maker?: string; model?: string; shop?: string; date?: string }) => send<{ purchaseId: string }>("POST", "/purchases", { text }, true),
  purchase: (id: string) => get<Purchase>(`/purchases/${id}`),
  saveDetails: (id: string, d: PurchaseDetails) => send<Purchase>("PUT", `/purchases/${id}/details`, d),
  deselect: (id: string, deselect: string[]) => send<Purchase>("PUT", `/purchases/${id}/assets`, { deselect }),
  makerOnly: (id: string, s: { maker: number; behind: number; materials: number }) => send<Purchase>("PUT", `/purchases/${id}/split`, { ...s, makerOnly: true, saveForFuture: false }),
  fallback: (id: string, choice: "fallback" | "skip") => send<Purchase>("PUT", `/purchases/${id}/fallback`, { choice }),
  confirm: (id: string, amounts?: { assetId: string; amountUsd6: Usd6 }[]) =>
    send<{ action: SignableAction }>("POST", `/purchases/${id}/confirm`, amounts ? { amounts } : {}, true),
  confirmSubmitted: (id: string, txHash?: string) => send<Purchase>("POST", `/purchases/${id}/confirm/submitted`, txHash ? { txHash } : {}),
  exportData: () => get<unknown>("/me/export"),
  loans: () => get<Loans>("/loans"),
  loansAll: () => get<Loans>("/loans?all=1"),
  loanStocks: () => get<LoanStocks>("/loans/markets"),
  loanHistory: (before?: string) => get<LoanHistoryPage>(`/loans/history${before ? `?before=${before}` : ""}`),
  loanMarkets: (assetId: string) => get<LoanMarkets>(`/loans/markets?assetId=${encodeURIComponent(assetId)}`),
  loan: (loanId: string) => get<LoanDetail>(`/loans/${encodeURIComponent(loanId)}`),
  loanOp: (b: LoanOpBody) => send<LoanOpStart>("POST", "/loans/ops", b, true),
  rewards: () => get<Rewards>("/rewards"),
  rewardsRefresh: (check = false) => send<{ changed: boolean }>("POST", "/rewards/refresh", check ? { check } : {}),
  rewardsHistory: (cursor?: string) => get<RewardHistory>(`/rewards/history${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`),
  rewardsBoard: () => get<RewardBoard>("/rewards/leaderboard"),
  rewardsLinkX: (accessToken: string) => send<{ username: string }>("POST", "/rewards/x/link", { accessToken }),
  rewardsClaim: (id: string, b: { action?: string; url?: string; auto?: boolean } = {}) => send<{ state: RewardClaimState | "none" }>("POST", `/rewards/campaigns/${id}/claim`, b),
  /** `key` stays the same when the same request is sent again, so a lost answer can't redeem twice. */
  rewardsRedeem: (points: number, accessToken: string, key: string) => apiJson<RewardRedemption>("/rewards/redeem", { method: "POST", body: JSON.stringify({ points, accessToken }), headers: { "Idempotency-Key": key } }),
  rewardsCollect: (id: string, accessToken: string) => send<RewardRedemption>("POST", `/rewards/redemptions/${id}/claim`, { accessToken }),
  adminRewards: (token: string) => apiJson<AdminRewards>("/admin/rewards", admin(token)),
  adminRewardsReview: (token: string) => apiJson<AdminReview>("/admin/rewards/review", admin(token)),
  adminRewardsPeople: (token: string, q: string) => apiJson<{ people: AdminPerson[] }>(`/admin/rewards/people?q=${encodeURIComponent(q)}`, admin(token)),
  adminRewardsPerson: (token: string, id: string, cursor?: string) => apiJson<AdminPersonDetail>(`/admin/rewards/people/${id}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`, admin(token)),
  adminPool: (token: string) => apiJson<AdminPoolDesk>("/admin/rewards/pool", admin(token)),
  /** Every admin change: settings, campaigns, claims, redemptions, people, run, reconcile. */
  adminRewardsSend: <T = { ok: true }>(token: string, method: "POST" | "PUT", path: string, body: unknown = {}) => apiJson<T>(`/admin/rewards/${path}`, admin(token, { method, body: JSON.stringify(body) })),
  loanOpSubmit: (opId: string, signedTx: string) => send<LoanOpSubmit>("POST", `/loans/ops/${opId}/submit`, { signedTx }),
};
