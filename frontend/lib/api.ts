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

export type Me = { id: string; authKind: "privy" | "seed"; email?: string; displayName: string; evmAddress?: string; solAddress?: string; referralCode: string; onboarded: boolean };
export type Balance = { totalUsd6: Usd6; byType: { stocksCommodities: Usd6; stablecoins: Usd6; crypto: Usd6 }; stale: boolean; pricesAt: string; usdc: { freeUsd6: Usd6; inJarsUsd6: Usd6; arrivingUsd6: Usd6 }; loansOwedUsd6?: Usd6 };
export type ReceiptStatus = "bought" | "in_jar" | "needs_review" | "fallback";
export type ReceiptRow = { id: string; shop: string; item: string; local: { amount: string; currency: string }; amountUsd6: Usd6; date: string; status: ReceiptStatus; investUsd6: Usd6; icon?: string; category?: string };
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
  position: { qty: string; valueUsd6: Usd6; avgCostUsd6: Usd6; pnlUsd6?: string; pnlBps?: number } | null;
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
export type Analysis = { productType: "physical" | "digital" | "service" | "cpg" | null; category: string | null; parent: JuryRow | null; enablers: JuryRow[]; commodities: JuryRow[]; jurors: { model: string; persona: string; ok: boolean }[]; cached: boolean };
export type Purchase = { id: string; status: PurchaseStatus; source: string; steps: ReadStep[]; receipt?: { shop: string; place?: string; date: string; items: string[]; local: { amount: string; currency: string }; fxRate: string; amountUsd6: Usd6 }; details?: Partial<PurchaseDetails> & { missing?: DetailField[] }; analysis?: Analysis; investUsd6?: Usd6; rateBps?: number; split?: { maker: number; behind: number; materials: number }; allocations: Allocation[]; ogRequestIds: string[]; readError?: ReadError; limit?: { usedUsd6: Usd6; capUsd6: Usd6; leftUsd6: Usd6 } };
export type Receipts = { stats: { count: number; spentUsd6: Usd6; putToWorkUsd6: Usd6 }; groups: { month: string; rows: ReceiptRow[] }[]; nextCursor: string | null };
export type ActivityCategory = "receipt" | "buy" | "sell" | "funds" | "send" | "move" | "loan" | "rules" | "notice";
/** `amountUsd6` is signed for the wallet ("-" went out); on a receipt it is the purchase price. */
export type ActivityItem = { id: string; kind: string; category?: ActivityCategory; title: string; body: string; link: string; at: string; amountUsd6?: string; asset?: { assetId: string; name: string; icon?: string; token?: string; qty?: string }; txUrl?: string };
export type Activity = { groups: { label: "Today" | "Earlier"; items: ActivityItem[] }[] };
export type Rules = { rateBps: number; monthlyCapUsd6: Usd6; readyMinUsd6: Usd6; maxFeeBps: number; fallbackAsset: string; split: { maker: number; behind: number; materials: number }; buyDay: "sun"; onchainSynced: boolean };
export type DepositAddress = { chain: string; address: string; minUsd6: Usd6; sameAddressChains: string[] };
export type DepositWatch = { checkedAt: string; deposit?: { id: string; chain: string; amountUsd6: Usd6; status: string } };
export type GmailState = { state: "none" | "no_access" | "scanning" | "found" | "caught_up" | "revoked"; email?: string; newCount?: number; firstShops?: string[] };

/* D49 loans: Usd6 strings, LTVs and rates in basis points. */
export type LoanHealth = "safe" | "watch" | "at_risk";
export type LoanVenue = "jupiter" | "kamino";
export type LoanCollateral = { assetId: string; name: string; icon?: string; token: string; qty: string; raw: string; decimals: number; valueUsd6: Usd6; priceUsd6: Usd6; withdrawableRaw: string };
export type Loan = { loanId: string; venue: LoanVenue; venueLabel: string; account?: string; explorerUrl?: string; collateral: LoanCollateral[]; collateralUsd6: Usd6; owedUsd6: Usd6; principalUsd6: Usd6; interestUsd6: Usd6; rateBps: number; ltvBps: number; maxLtvBps: number; liqLtvBps: number; health: LoanHealth; dropToLiqBps: number; borrowRoomUsd6: Usd6; liqPriceUsd6?: Usd6; openedAt?: string };
export type Loans = { enabled: boolean; loans: Loan[]; owedUsd6: Usd6 };
export type LoanHistory = { id: string; kind: LoanOpKind; at: string; token?: string; qty?: string; debtUsd6: string; feeUsd6: Usd6; explorerUrl?: string };
export type LoanDetail = (Loan & { closed?: undefined } | { loanId: string; closed: true }) & { usdcFreeUsd6: Usd6 | null; history: LoanHistory[] };
export type LoanLender = { venue: LoanVenue; label: string; maxLtvBps: number; liqLtvBps: number; rateBps: number; minBorrowUsd6: Usd6; availableUsd6: Usd6; paused: boolean; recommended: boolean; setupFeeUsd6: Usd6; loanId?: string };
export type LoanMarkets = { assetId: string; name: string; icon?: string; token: string; decimals: number; freeRaw: string; freeQty: string; priceUsd6: Usd6; lenders: LoanLender[] };
export type LoanOpKind = "open" | "borrow" | "repay" | "add" | "withdraw" | "close";
export type LoanOpBody = { kind: LoanOpKind; venue?: LoanVenue; assetId?: string; loanId?: string; colQty?: string; usd6?: Usd6; all?: boolean; maxFeeUsd6?: Usd6 };
export type LoanOpStart = { opId: string; status?: "done"; loanId?: string; step: number; steps: number; feeUsd6?: Usd6; action?: SolAction };
export type LoanOpSubmit = { status: "done"; loanId: string; explorerUrl: string; usdcDeltaUsd6: string } | { status: "next"; step: number; steps: number; explorerUrl: string; action: SolAction };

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
  authPrivy: (accessToken: string, client?: "native") => send<{ user: Me; sessionToken?: string }>("POST", "/auth/privy", { accessToken, client }),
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
  walletSendArcSent: (txHash: string) => send<void>("POST", "/wallet/send/arc/sent", { txHash }),
  activity: () => get<Activity>("/activity"),
  rules: () => get<Rules>("/rules"),
  putRules: (patch: Partial<Rules>) => send<Rules>("PUT", "/rules", patch),
  depositAddress: (chain: string) => get<DepositAddress>(`/deposits/address?chain=${chain}`),
  depositWatch: (chain: string, since?: string) => get<DepositWatch>(`/deposits/watch?chain=${chain}${since ? `&since=${encodeURIComponent(since)}` : ""}`),
  gmailState: () => get<GmailState>("/gmail/state"),
  gmailConnect: () => send<{ authUrl: string }>("POST", "/gmail/connect", {}),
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
  loanMarkets: (assetId: string) => get<LoanMarkets>(`/loans/markets?assetId=${encodeURIComponent(assetId)}`),
  loan: (loanId: string) => get<LoanDetail>(`/loans/${encodeURIComponent(loanId)}`),
  loanOp: (b: LoanOpBody) => send<LoanOpStart>("POST", "/loans/ops", b, true),
  loanOpSubmit: (opId: string, signedTx: string) => send<LoanOpSubmit>("POST", `/loans/ops/${opId}/submit`, { signedTx }),
};
