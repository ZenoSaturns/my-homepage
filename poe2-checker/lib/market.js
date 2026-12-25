import { AFFIXES, RARE_BARGAIN_TEMPLATES } from "./affixes.js";

const UA = "OAuth poe2-checker/0.1.0 (contact: poe2-checker@localhost)";
const NINJA_TYPES = [
  "UniqueWeapons",
  "UniqueArmours",
  "UniqueAccessories",
  "UniqueFlasks",
  "UniqueCharms",
  "UniqueJewels",
  "UniqueSanctumRelics",
  "UniqueTablets",
];
const CACHE_MS = 30 * 60 * 1000;
const HIGH_VALUE_DIVINE = 1;

const state = {
  leagues: [],
  defaultLeague: "",
  leagueSource: "",
  prices: new Map(),
  rates: new Map(),
  trade: {
    available: null,
    lastStatus: null,
    lastError: "",
    checkedAt: null,
  },
  bargainLock: false,
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      "User-Agent": UA,
      Accept: "application/json",
      ...(options.headers || {}),
    },
  });
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text.slice(0, 200) };
  }
  return { response, body, text };
}

function softcoreDefault(leagues) {
  const names = leagues.map((league) => league.id || league);
  const challenge = names.find(
    (name) =>
      !name.startsWith("HC ") &&
      name !== "Hardcore" &&
      name !== "Standard" &&
      !name.includes("Early Access"),
  );
  return challenge || names.find((name) => name === "Standard") || names[0] || "";
}

export async function loadLeagues() {
  const trade = await fetchJson("https://www.pathofexile.com/api/trade2/data/leagues");
  state.trade.lastStatus = trade.response.status;
  state.trade.checkedAt = new Date().toISOString();
  if (trade.response.ok && Array.isArray(trade.body?.result)) {
    state.leagues = trade.body.result
      .filter((row) => row.realm === "poe2")
      .map((row) => ({ id: row.id, name: row.text || row.id }));
    state.leagueSource = "trade2";
    state.trade.available = true;
    state.trade.lastError = "";
  } else {
    const ninja = await fetchJson("https://poe.ninja/poe2/api/economy/leagues");
    const rows = Array.isArray(ninja.body) ? ninja.body : [];
    state.leagues = rows
      .filter((row) => !String(row.id).includes("Early Access"))
      .map((row) => ({ id: row.id, name: row.name || row.id }));
    state.leagueSource = "poe.ninja";
    state.trade.available = false;
    state.trade.lastError = `国际服交易目录返回 ${trade.response.status}。赛季列表改用 poe.ninja。`;
  }
  state.defaultLeague = softcoreDefault(state.leagues);
  return publicLeagues();
}

export function publicLeagues() {
  return {
    realm: "international",
    currency: "divine",
    leagues: state.leagues,
    defaultLeague: state.defaultLeague,
    leagueSource: state.leagueSource,
    trade: { ...state.trade },
  };
}

function hourStamp(date = new Date()) {
  return Math.floor(date.getTime() / 3600000) * 3600 - 3600;
}

async function loadOfficialRates() {
  const stamp = hourStamp();
  const { response, body } = await fetchJson(
    `https://web.poecdn.com/api/currency-exchange/poe2/${stamp}`,
  );
  if (!response.ok || !Array.isArray(body?.markets)) return null;
  return body.markets;
}

function ratioFor(markets, league, left, right) {
  const market = (markets || []).find(
    (row) =>
      row.league === league &&
      row.market_pair?.includes(left) &&
      row.market_pair?.includes(right),
  );
  if (!market) return null;
  const low = market.lowest_ratio || {};
  const high = market.highest_ratio || {};
  const leftLow = Number(low[left]);
  const rightLow = Number(low[right]);
  const leftHigh = Number(high[left]);
  const rightHigh = Number(high[right]);
  if (leftLow > 0 && rightLow > 0 && leftHigh > 0 && rightHigh > 0) {
    const a = rightLow / leftLow;
    const b = rightHigh / leftHigh;
    return (a + b) / 2;
  }
  return null;
}

async function loadNinjaRates(league) {
  const url = `https://poe.ninja/poe2/api/economy/exchange/current/overview?league=${encodeURIComponent(league)}&type=Currency`;
  const { response, body } = await fetchJson(url);
  if (!response.ok) return null;
  const rates = body?.core?.rates || {};
  return {
    source: "poe.ninja",
    divine: 1,
    exaltedPerDivine: Number(rates.exalted) || null,
    chaosPerDivine: Number(rates.chaos) || null,
  };
}

export async function getRates(league) {
  const cached = state.rates.get(league);
  if (cached && Date.now() - cached.fetchedAt < CACHE_MS) return cached;
  const markets = await loadOfficialRates();
  const divine = "Metadata/Items/Currency/CurrencyModValues";
  const exalted = "Metadata/Items/Currency/CurrencyAddModToRare";
  const chaos = "Metadata/Items/Currency/CurrencyRerollRare";
  const officialExalted = ratioFor(markets, league, divine, exalted);
  const officialChaos = ratioFor(markets, league, divine, chaos);
  const ninja = await loadNinjaRates(league);
  const rates = {
    league,
    currency: "divine",
    source: officialExalted ? "official-currency-exchange" : ninja?.source || "unavailable",
    exaltedPerDivine: officialExalted || ninja?.exaltedPerDivine || null,
    chaosPerDivine: officialChaos || ninja?.chaosPerDivine || null,
    ninjaExaltedPerDivine: ninja?.exaltedPerDivine || null,
    ninjaChaosPerDivine: ninja?.chaosPerDivine || null,
    fetchedAt: Date.now(),
    fetchedAtIso: new Date().toISOString(),
  };
  state.rates.set(league, rates);
  return rates;
}

function divineFromNinja(line) {
  const value = Number(line.primaryValue);
  return Number.isFinite(value) ? value : null;
}

async function loadNinjaUniques(league) {
  const rows = [];
  for (const type of NINJA_TYPES) {
    const url = `https://poe.ninja/poe2/api/economy/stash/current/item/overview?league=${encodeURIComponent(league)}&type=${type}`;
    const { response, body } = await fetchJson(url);
    if (!response.ok) continue;
    for (const line of body.lines || []) {
      const divine = divineFromNinja(line);
      if (divine == null) continue;
      rows.push({
        name: line.name,
        baseType: line.baseType,
        category: line.category || type,
        divine,
        listingCount: line.listingCount ?? null,
        source: "poe.ninja",
        detailsId: line.detailsId || "",
      });
    }
    await sleep(150);
  }
  return rows;
}

async function loadScoutUniques(league) {
  const categories = ["accessory", "armour", "flask", "jewel", "map", "weapon", "sanctum"];
  const rows = [];
  for (const category of categories) {
    const url = `https://api.poe2scout.com/poe2/Leagues/${encodeURIComponent(league)}/Uniques/ByCategory?Category=${category}&ReferenceCurrency=divine&Page=1&PerPage=250`;
    const { response, body } = await fetchJson(url);
    if (!response.ok) continue;
    for (const item of body.Items || []) {
      const divine = Number(item.CurrentPrice);
      if (!Number.isFinite(divine)) continue;
      rows.push({
        name: item.Name,
        baseType: item.Type || item.ItemMetadata?.base_type || "",
        category,
        divine,
        listingCount: item.CurrentQuantity ?? null,
        source: "poe2scout",
      });
    }
  }
  return rows;
}

export async function getPrices(league, { force = false } = {}) {
  const cached = state.prices.get(league);
  if (!force && cached && Date.now() - cached.fetchedAt < CACHE_MS) return cached;
  const [ninja, scout] = await Promise.all([loadNinjaUniques(league), loadScoutUniques(league)]);
  const byKey = new Map();
  for (const row of ninja) {
    byKey.set(`${row.name}||${row.baseType}`, { ...row, scoutDivine: null });
  }
  for (const row of scout) {
    const key = `${row.name}||${row.baseType}`;
    const existing = byKey.get(key);
    if (existing) existing.scoutDivine = row.divine;
    else byKey.set(key, { ...row, scoutDivine: row.divine });
  }
  const uniques = [...byKey.values()].sort((a, b) => b.divine - a.divine);
  const payload = {
    league,
    currency: "divine",
    fetchedAt: Date.now(),
    fetchedAtIso: new Date().toISOString(),
    ninjaCount: ninja.length,
    scoutCount: scout.length,
    uniques,
    highValue: uniques.filter((row) => row.divine >= HIGH_VALUE_DIVINE),
  };
  state.prices.set(league, payload);
  return payload;
}

export function priceSummary(payload) {
  return {
    league: payload.league,
    currency: "divine",
    fetchedAtIso: payload.fetchedAtIso,
    ninjaCount: payload.ninjaCount,
    scoutCount: payload.scoutCount,
    highValueCount: payload.highValue.length,
    highValue: payload.highValue,
    uniques: payload.uniques,
  };
}

export function affixTable() {
  return AFFIXES.map((rule) => ({
    id: rule.id,
    slot: rule.slot,
    label: rule.label,
    text: rule.text,
    statId: rule.statId,
    min: rule.min,
    note: rule.note,
  }));
}

function listingDivine(price, rates) {
  if (!price || !Number.isFinite(Number(price.amount))) return null;
  const amount = Number(price.amount);
  const currency = String(price.currency || "").toLowerCase();
  if (currency === "divine") return amount;
  if (currency === "exalted" && rates.exaltedPerDivine) return amount / rates.exaltedPerDivine;
  if (currency === "chaos" && rates.chaosPerDivine) return amount / rates.chaosPerDivine;
  return null;
}

class TradeGate {
  constructor() {
    this.nextAt = 0;
    this.blockedUntil = 0;
    this.lastRules = "";
  }

  async waitTurn() {
    const now = Date.now();
    if (now < this.blockedUntil) {
      const error = new Error(`交易站要求等待到 ${new Date(this.blockedUntil).toISOString()}`);
      error.code = "RATE_LIMIT";
      error.retryAfter = Math.ceil((this.blockedUntil - now) / 1000);
      throw error;
    }
    const wait = this.nextAt - now;
    if (wait > 0) await sleep(wait);
    this.nextAt = Date.now() + 2100;
  }

  observe(response) {
    const retry = Number(response.headers.get("retry-after"));
    if (response.status === 429) {
      const seconds = Number.isFinite(retry) && retry > 0 ? retry : 60;
      this.blockedUntil = Date.now() + seconds * 1000;
    }
    const rules = response.headers.get("x-rate-limit-rules");
    if (rules) this.lastRules = rules;
    for (const rule of String(rules || "ip").split(",")) {
      const stateHeader = response.headers.get(`x-rate-limit-${rule.trim()}-state`);
      const limitHeader = response.headers.get(`x-rate-limit-${rule.trim()}`);
      if (!stateHeader || !limitHeader) continue;
      const states = stateHeader.split(",");
      const limits = limitHeader.split(",");
      states.forEach((part, index) => {
        const [hits, , timeout] = part.split(":").map(Number);
        const [max] = String(limits[index] || "").split(":").map(Number);
        if (timeout > 0) this.blockedUntil = Math.max(this.blockedUntil, Date.now() + timeout * 1000);
        else if (max && hits >= max - 1) this.nextAt = Math.max(this.nextAt, Date.now() + 3000);
      });
    }
  }
}

const tradeGate = new TradeGate();

async function tradeRequest(url, options = {}) {
  await tradeGate.waitTurn();
  const { response, body } = await fetchJson(url, options);
  tradeGate.observe(response);
  state.trade.lastStatus = response.status;
  state.trade.checkedAt = new Date().toISOString();
  if (response.status === 403) {
    state.trade.available = false;
    state.trade.lastError = "国际服交易接口返回 403，当前环境不能搜索挂单。";
  } else if (response.ok) {
    state.trade.available = true;
    state.trade.lastError = "";
  }
  return { response, body };
}

function tradeUrl(league, searchId) {
  return `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(league)}/${searchId}`;
}

function fallbackTradeUrl(league) {
  return `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(league)}`;
}

async function searchAndFetch(league, query) {
  const search = await tradeRequest(
    `https://www.pathofexile.com/api/trade2/search/poe2/${encodeURIComponent(league)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, sort: { price: "asc" } }),
    },
  );
  if (!search.response.ok) {
    const error = new Error(state.trade.lastError || `交易搜索失败（${search.response.status}）`);
    error.status = search.response.status;
    error.code = search.response.status === 429 ? "RATE_LIMIT" : "TRADE_ERROR";
    throw error;
  }
  const ids = (search.body?.result || []).slice(0, 10);
  const searchId = search.body?.id;
  if (!ids.length) return { searchId, listings: [], tradeUrl: searchId ? tradeUrl(league, searchId) : fallbackTradeUrl(league) };
  const fetched = await tradeRequest(
    `https://www.pathofexile.com/api/trade2/fetch/${ids.join(",")}?query=${encodeURIComponent(searchId)}`,
  );
  if (!fetched.response.ok) {
    const error = new Error(`读取挂单失败（${fetched.response.status}）`);
    error.status = fetched.response.status;
    error.code = fetched.response.status === 429 ? "RATE_LIMIT" : "TRADE_ERROR";
    throw error;
  }
  return {
    searchId,
    tradeUrl: tradeUrl(league, searchId),
    listings: fetched.body?.result || [],
  };
}

function flagBelowReference(listings, referenceDivine, rates) {
  const priced = listings
    .map((row) => {
      const price = row?.listing?.price;
      const divine = listingDivine(price, rates);
      return {
        id: row.id,
        name: row.item?.name || row.item?.typeLine || "",
        divine,
        raw: price ? `${price.amount} ${price.currency}` : "",
        listed: row.listing?.indexed || "",
      };
    })
    .filter((row) => row.divine != null)
    .sort((a, b) => a.divine - b.divine);
  if (!priced.length || !referenceDivine) return { kept: priced, flagged: [] };
  const median = priced[Math.floor(priced.length / 2)].divine;
  const kept = priced.filter((row, index) => {
    if (index === 0 && priced.length >= 3 && row.divine < median * 0.45 && row.divine < referenceDivine * 0.4) {
      return false;
    }
    return true;
  });
  const flagged = kept.filter((row) => row.divine <= referenceDivine * 0.7);
  return { kept, flagged, median };
}

function flagBelowMedian(listings, rates) {
  const priced = listings
    .map((row) => {
      const price = row?.listing?.price;
      return {
        id: row.id,
        name: row.item?.name || row.item?.typeLine || "",
        divine: listingDivine(price, rates),
        raw: price ? `${price.amount} ${price.currency}` : "",
      };
    })
    .filter((row) => row.divine != null)
    .sort((a, b) => a.divine - b.divine);
  if (priced.length < 3) return { kept: priced, flagged: [], median: null };
  const median = priced[Math.floor(priced.length / 2)].divine;
  const kept = priced.filter((row) => row.divine >= median * 0.4);
  const flagged = kept.filter((row) => row.divine <= median * 0.65);
  return { kept, flagged, median };
}

export async function runBargainSearch(league) {
  if (state.bargainLock) {
    const error = new Error("已有一次低价检查在进行，请等它结束。");
    error.code = "BUSY";
    throw error;
  }
  state.bargainLock = true;
  const started = Date.now();
  const results = [];
  try {
    const prices = await getPrices(league);
    const rates = await getRates(league);
    const candidates = prices.highValue
      .filter((row) => row.divine >= 5 && (row.listingCount == null || row.listingCount >= 8))
      .slice(0, 3);

    for (const unique of candidates) {
      const found = await searchAndFetch(league, {
        status: { option: "online" },
        name: unique.name,
        type: unique.baseType,
        filters: { type_filters: { filters: { rarity: { option: "unique" } } } },
      });
      const judged = flagBelowReference(found.listings, unique.divine, rates);
      results.push({
        kind: "unique",
        label: unique.name,
        referenceDivine: unique.divine,
        tradeUrl: found.tradeUrl,
        checked: judged.kept.length,
        bargains: judged.flagged,
      });
    }

    for (const template of RARE_BARGAIN_TEMPLATES) {
      const query = {
        status: { option: "online" },
        filters: {
          type_filters: {
            filters: {
              rarity: { option: "rare" },
              ...(template.category ? { category: { option: template.category } } : {}),
            },
          },
        },
        stats: [
          {
            type: "and",
            filters: template.stats.map((stat) => ({ id: stat.id, value: { min: stat.min } })),
          },
        ],
      };
      const found = await searchAndFetch(league, query);
      const judged = flagBelowMedian(found.listings, rates);
      results.push({
        kind: "rare",
        label: template.label,
        referenceDivine: judged.median,
        referenceNote: "黄装没有 poe.ninja 均价，参考价取这次搜到的挂单中位数。",
        tradeUrl: found.tradeUrl,
        checked: judged.kept.length,
        bargains: judged.flagged,
      });
    }

    return {
      ok: true,
      league,
      currency: "divine",
      elapsedMs: Date.now() - started,
      results,
      trade: { ...state.trade },
    };
  } catch (error) {
    return {
      ok: false,
      league,
      currency: "divine",
      elapsedMs: Date.now() - started,
      results,
      error: error.message,
      code: error.code || "TRADE_ERROR",
      status: error.status || state.trade.lastStatus,
      retryAfter: error.retryAfter || null,
      trade: { ...state.trade },
      fallbackTradeUrl: fallbackTradeUrl(league),
    };
  } finally {
    state.bargainLock = false;
  }
}

export function tradeSearchHint(league, trade) {
  const query = {
    query: {
      status: { option: "online" },
      ...(trade?.name ? { name: trade.name } : {}),
      ...(trade?.type ? { type: trade.type } : {}),
      stats: trade?.stats
        ? [{ type: "and", filters: trade.stats.map((stat) => ({ id: stat.id, value: { min: stat.min } })) }]
        : [],
    },
    sort: { price: "asc" },
  };
  return {
    tradeSite: fallbackTradeUrl(league),
    query,
  };
}
