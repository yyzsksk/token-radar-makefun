// The token radar's model: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and every other
// rankable pre-token protocol in the snapshot: the early rows the radar exists to find. A protocol is
// pre-token when its record carries no token (no market cap, no CoinGecko id, no symbol); the snapshot's
// live-token protocols are kept apart and shown at the market's own values, never mixed into the board.
//
// Implied value follows only from the snapshot's own figures. The live-token protocols are the model's
// comparables: for each category family, the multiple is the median market-cap-to-TVL ratio of that
// family's live tokens, shrunk toward the global median by the number of comparables behind it, so a
// family priced by two tokens leans on the market as a whole and a family priced by fifteen stands on
// its own. No protocol name is ever special-cased: the same function scores every row.
//
//   multiple(family) = shrink(median mcap/TVL of the family's live tokens, global median, n)
//   growthMult       = 1 + clamp(change_7d, -60, 120) / 100 x 0.5
//   maturityMult     = 0.55 + min(age_days, 1095) / 1095 x 0.5   (age unknown: 365 days)
//   implied          = max(1, round(tvl_usd x multiple x growthMult x maturityMult))

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  /** A family's own median is trusted in proportion n / (n + comp_shrink). */
  comp_shrink: number;
  /** The multiple never leaves this band, however the comparables price it. */
  multiple_floor: number;
  multiple_cap: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
}

export const MODEL: ModelConstants = {
  comp_shrink: 6,
  multiple_floor: 0.02,
  multiple_cap: 2.5,
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.55,
  maturity_range: 0.5,
  maturity_days: 1095,
  unknown_age_days: 365,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 30;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One category family's comparables: the multiple the model uses and the live tokens behind it. */
export interface FamilyMultiple {
  family: string;
  multiple: number;
  median: number;
  comps: number;
}

/**
 * The valuation family a category belongs to. Categories that price alike share one pool of live
 * comparables; anything unlisted falls back to the whole market's median.
 */
export function familyOf(category: string | null): string {
  const c = (category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return 'lending';
  if (c.includes('dex')) return 'dexs';
  if (c.includes('bridge')) return 'bridge';
  if (c.includes('staking') || c.includes('staking pool') || c.includes('restak')) return 'staking';
  if (c.includes('yield') || c.includes('curator') || c.includes('allocator') || c.includes('liquidity manager')) return 'yield';
  if (c.includes('rwa')) return 'rwa';
  if (c.includes('basis')) return 'basis';
  if (c.includes('derivative') || c.includes('option') || c.includes('prediction') || c.includes('perpetual')) return 'derivatives';
  if (c.includes('chain')) return 'chain';
  return 'market';
}

/** The median of a non-empty list of numbers. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * Every family's multiple, computed from the snapshot itself: the live tokens' market-cap-to-TVL
 * ratios, pooled by family, each family's median shrunk toward the global median by its comp count
 * and clamped to the model's band. The 'market' row is the global median itself.
 */
export function computeMultiples(snapshot: Snapshot, model: ModelConstants = MODEL): Map<string, FamilyMultiple> {
  const ratios = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    if (!Number.isFinite(ratio)) continue;
    all.push(ratio);
    const family = familyOf(p.category);
    const list = ratios.get(family) ?? [];
    list.push(ratio);
    ratios.set(family, list);
  }
  const globalMedian = all.length > 0 ? median(all) : 0.2;
  const out = new Map<string, FamilyMultiple>();
  out.set('market', { family: 'market', multiple: round4(clampMultiple(globalMedian, model)), median: round4(globalMedian), comps: all.length });
  for (const [family, list] of ratios) {
    if (family === 'market') continue;
    const med = median(list);
    const trust = list.length / (list.length + model.comp_shrink);
    const shrunk = med * trust + globalMedian * (1 - trust);
    out.set(family, { family, multiple: round4(clampMultiple(shrunk, model)), median: round4(med), comps: list.length });
  }
  return out;
}

function clampMultiple(m: number, model: ModelConstants): number {
  return Math.min(model.multiple_cap, Math.max(model.multiple_floor, m));
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    family: string;
    category_multiple: number;
    comp_count: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with the model's own figures for the detail view. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  family: string;
  category_multiple: number;
  comp_count: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  watchlist: boolean;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  families: FamilyMultiple[];
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The multipliers and the implied value one protocol gets under `model` and its family's multiple. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  fam: FamilyMultiple,
): { implied: number; growthPct: number; growthMult: number; maturityMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  // The multipliers are rounded to the four decimals the board publishes before they are applied,
  // so the dashboard recomputes every row's implied value from its printed figures, exactly.
  const growthMult = round4(1 + (growthPct / 100) * model.growth_weight);
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = round4(model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range);
  const base = protocol.tvl_usd * fam.multiple;
  const implied = Math.max(1, Math.round(base * growthMult * maturityMult));
  return { implied, growthPct, growthMult, maturityMult, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** A name carrying a whole word wrapped, staked or staking is a product of an asset that already exists. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** Categories that are wrapped, staked or bridged products of a protocol whose token already trades. */
const PRODUCT_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** Exchange names: a protocol whose name begins with one is that exchange's own product. */
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/**
 * Whether a protocol is one the board may rank as pre-token. The test is the watchlist rule's own:
 * a wrapped, staked or bridged product of a token that already trades (WBTC, an exchange's staked
 * ETH, a chain's canonical bridge) records no token of its own on DefiLlama, but it is not a launch
 * waiting to happen, so it never ranks — whatever its TVL. The watchlist itself is always ranked.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name) || WRAPPED_WORD.test(p.name)) return false;
  return !EXCHANGE_PREFIXES.some((x) => p.name === x || p.name.startsWith(`${x} `));
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The headline sentence's figures: how many watchlist slugs, how many rows, how many live protocols. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const multiples = computeMultiples(snapshot, model);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug on it is ranked, whatever the filters below would say.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every other rankable pre-token protocol in the snapshot, not a capped sample.
  // The radar exists to find the ones below the floor, so it ranks them all.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => {
    const fam = multiples.get(familyOf(p.category)) ?? multiples.get('market')!;
    const { implied, growthPct, growthMult, maturityMult, age } = impliedValue(p, snapshot.as_of, model, fam);
    return { p, fam, implied, growthPct, growthMult, maturityMult, age };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token' as const,
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      family: s.fam.family,
      category_multiple: round4(s.fam.multiple),
      comp_count: s.fam.comps,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The second chain a protocol names, when it has one: plans that use two chains read as real routes. */
function secondChainOf(p: SnapshotProtocol): string {
  return p.chains.length > 1 ? p.chains[1]! : 'Ethereum';
}

/** Roughly what one transaction costs on a chain, in dollars: mainnet is dear, rollups and Solana are not. */
function gasFor(chain: string): number {
  switch (chain) {
    case 'Ethereum': return 8;
    case 'Bitcoin': return 3;
    case 'Tron': return 1.2;
    case 'Binance': return 0.5;
    case 'Avalanche': return 0.4;
    case 'Polygon': return 0.15;
    case 'Solana': return 0.05;
    case 'Hyperliquid L1': return 0.05;
    default: return 0.35;
  }
}

/** A dollar figure the way a reader scans it: cents under a dollar, whole dollars above. */
function usd(n: number): string {
  return n < 1 ? `$${n.toFixed(2)}` : `$${Math.round(n)}`;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan follows a
 * playbook for the protocol's valuation family and is filled in from the protocol's own record —
 * its name, its chains, its TVL tier and its age — never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const chain2 = secondChainOf(p);
  const gas = gasFor(chain);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const name = p.name;
  const family = familyOf(p.category);
  const setup: FarmStep = {
    text: `Set up a fresh wallet for ${name} alone, fund it on ${chain} with ${usd(capital + gas * 6)} (the position plus a gas buffer), and keep the seed phrase offline.`,
    cost: `${usd(gas)} of gas to make the first funding transaction`,
    time: '10 minutes',
  };
  const safety: FarmStep = {
    text: `Once a month, open ${name}'s own points or rewards page from the link on its official site and screenshot your balance; never pay a fee or sign a message to "unlock" a claim.`,
    cost: 'nothing to check; a claim that asks for payment is a scam',
    time: '10 minutes a month',
  };
  const log: FarmStep = {
    text: `Keep a farm log for ${name}: the wallet address, every deposit and action date, and the running total spent, so the position can be repeated, audited or unwound in one sitting.`,
    cost: 'nothing but the log itself',
    time: '5 minutes a week',
  };
  const holdStep: FarmStep = {
    text: `Hold the position for at least ${hold} days without a full withdrawal, so the activity appears in more than one weekly snapshot of ${name}'s users.`,
    cost: `the ${usd(capital)} stays in the position for the whole window`,
    time: `${hold} days`,
  };
  let core: FarmStep[];
  switch (family) {
    case 'lending':
      core = [
        { text: `Supply ${usd(capital)} of USDC to ${name} on ${chain} as collateral and leave the supply untouched.`, cost: `${usd(capital)} of capital plus about ${usd(gas)} of gas`, time: '15 minutes to set up' },
        { text: `Borrow no more than 30% of the supplied value in the same asset, hold it for a week, then repay in full; repeat the borrow-repay cycle once a month so the loan book shows real use.`, cost: `about ${usd(gas * 2)} of gas per cycle and a few cents of interest`, time: '10 minutes a month' },
        { text: `Check the position's health factor every week and top up collateral if it drifts toward liquidation.`, cost: `${usd(gas)} of gas only when a top-up is needed`, time: '5 minutes a week' },
      ];
      break;
    case 'dexs':
      core = [
        { text: `Provide ${usd(capital)} of liquidity, split evenly between the two assets, to ${name}'s highest-volume pool on ${chain}.`, cost: `${usd(capital)} of capital plus about ${usd(gas * 2)} of gas for the approvals and the deposit`, time: '20 minutes to set up' },
        { text: `Stake the liquidity position in ${name}'s farm or gauge on ${chain} if it offers one, so the position earns and is counted as active liquidity.`, cost: `about ${usd(gas)} of gas to stake`, time: '10 minutes' },
        { text: `Route one small swap a week through ${name}'s own interface instead of an aggregator, varying the pair and the amount.`, cost: `about ${usd(gas)} of gas and under 0.3% in pool fees a week`, time: '5 minutes a week' },
      ];
      break;
    case 'bridge':
      core = [
        { text: `Bridge ${usd(capital)} of USDC from ${chain2} to ${chain} through ${name}, then make at least three ordinary transactions on ${chain} (a swap, a transfer, a deposit) so the trip is real usage.`, cost: `${usd(capital)} of capital, the bridge fee, and about ${usd(gas * 4)} of gas across both chains`, time: '30 minutes for the first trip' },
        { text: `Two to four weeks later, bridge a different amount back over a different route or pair than the first trip.`, cost: 'the return bridge fee plus gas on both chains', time: '20 minutes' },
        { text: `Repeat the round trip once a month with varied amounts and times of day; steady, varied volume is what bridge points programs measure.`, cost: `one bridge fee and about ${usd(gas * 4)} of gas a month`, time: '30 minutes a month' },
      ];
      break;
    case 'staking':
      core = [
        { text: `Stake ${usd(capital)} of ${chain}'s staking asset through ${name} and keep the liquid receipt token in the same wallet.`, cost: `${usd(capital)} of capital plus about ${usd(gas)} of gas`, time: '15 minutes to set up' },
        { text: `Put half of the receipt tokens to work in one partner market on ${chain} (supplied as collateral or in a liquidity pool) and leave the other half idle, so the wallet shows both holding and use.`, cost: `about ${usd(gas * 2)} of gas to deposit`, time: '15 minutes' },
        { text: `Claim or compound the staking rewards once a month rather than weekly; the gas saved is worth more than the extra compounding.`, cost: `about ${usd(gas)} of gas a month`, time: '5 minutes a month' },
      ];
      break;
    case 'yield':
      core = [
        { text: `Deposit ${usd(capital)} of USDC into ${name}'s flagship vault on ${chain} and keep the vault shares in the farming wallet.`, cost: `${usd(capital)} of capital plus about ${usd(gas * 2)} of gas for the approval and deposit`, time: '15 minutes to set up' },
        { text: `Add a second, smaller deposit (about a quarter of the first) after 30 days, so the account shows returning deposits rather than one parked lump.`, cost: `${usd(capital / 4)} of capital plus about ${usd(gas)} of gas`, time: '10 minutes' },
        { text: `Claim the vault's rewards monthly and re-deposit them into the same vault instead of selling, keeping the share balance growing.`, cost: `about ${usd(gas * 2)} of gas a month`, time: '10 minutes a month' },
      ];
      break;
    case 'rwa':
      core = [
        { text: `Complete ${name}'s onboarding on ${chain} (any eligibility check it runs) and mint or subscribe ${usd(capital)} of its yield asset.`, cost: `${usd(capital)} of capital plus about ${usd(gas * 2)} of gas`, time: '30 minutes including onboarding' },
        { text: `Hold the asset through at least two full yield distributions so the holding period, not just the mint, is on record.`, cost: 'the capital stays invested; distributions arrive as they fall due', time: `${hold} days` },
        { text: `Make one secondary action: a partial redemption of 10% followed by a re-subscription a week later, which shows the exit and entry both work.`, cost: `about ${usd(gas * 2)} of gas and any spread on the redemption`, time: '20 minutes' },
      ];
      break;
    case 'basis':
      core = [
        { text: `Deposit ${usd(capital)} of stablecoins into ${name}'s basis vault on ${chain} and keep the shares untouched.`, cost: `${usd(capital)} of capital plus about ${usd(gas * 2)} of gas`, time: '15 minutes to set up' },
        { text: `Hold through at least two funding-rate cycles (about eight weeks) rather than exiting after the first distribution.`, cost: 'the capital stays in the vault; funding yield varies by week', time: 'about 8 weeks' },
        { text: `Top the position up by a quarter after the first month and note each distribution in the farm log, so growth of the position is documented.`, cost: `${usd(capital / 4)} of capital plus about ${usd(gas)} of gas`, time: '10 minutes' },
      ];
      break;
    case 'derivatives':
      core = [
        { text: `Deposit ${usd(capital)} of USDC as margin on ${name} on ${chain} and leave the margin in place.`, cost: `${usd(capital)} of capital plus about ${usd(gas)} of gas`, time: '15 minutes to set up' },
        { text: `Open one small hedged trade a week (for example a long spot position against an equal short perpetual), sized under 10% of the margin, and close it within the week.`, cost: `about ${usd(gas * 2)} of gas and under $1 of trading fees a week`, time: '15 minutes a week' },
        { text: `Keep total leverage under 2x at all times; the goal is a long record of ordinary trading volume, not a liquidation.`, cost: 'nothing extra; it is a sizing rule', time: 'checked with each trade' },
      ];
      break;
    case 'chain':
      core = [
        { text: `Bridge ${usd(capital)} of assets onto ${name}'s chain (${chain}) and hold a working balance there instead of passing through.`, cost: `${usd(capital)} of capital plus the bridge fee and about ${usd(gas * 2)} of gas`, time: '30 minutes to set up' },
        { text: `Transact on the chain every week: one swap, one deposit into a native lending or liquidity app, and one transfer, rotating the apps used.`, cost: `about ${usd(gas * 3)} of gas a week`, time: '20 minutes a week' },
        { text: `Keep at least half of the bridged balance on the chain for the full ${hold} days so the wallet reads as a resident, not a tourist.`, cost: 'the capital stays on the chain', time: `${hold} days` },
      ];
      break;
    default:
      core = [
        { text: `Deposit ${usd(capital)} of USDC into ${name} on ${chain} through its own interface and keep the position open.`, cost: `${usd(capital)} of capital plus about ${usd(gas * 2)} of gas`, time: '15 minutes to set up' },
        { text: `Make one qualifying action each week inside ${name} — a deposit, a swap, a claim or a vote — varying the action rather than repeating one click.`, cost: `about ${usd(gas)} of gas a week`, time: '10 minutes a week' },
        { text: `Add a second smaller deposit after 30 days so the account shows returning use, not a single visit.`, cost: `${usd(capital / 4)} of capital plus about ${usd(gas)} of gas`, time: '10 minutes' },
      ];
  }
  return [setup, core[0]!, core[1]!, core[2]!, holdStep, safety, log];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js: the same farm plan board.json carries, so page and board agree. */
export function radarRow(row: BoardRow, watchlist: Set<string>): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    family: row.model.family,
    category_multiple: row.model.category_multiple,
    comp_count: row.model.comp_count,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    watchlist: watchlist.has(row.slug),
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const watchlist = new Set(snapshot.watchlist);
  const early = board.filter((r) => !watchlist.has(r.slug)).length;
  const families = [...computeMultiples(snapshot, model).values()].sort((a, b) => (a.family < b.family ? -1 : 1));
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    families,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map((r) => radarRow(r, watchlist)),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
