import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseItemText } from "./lib/parser.js";
import { evaluateItem } from "./lib/alerts.js";
import {
  affixTable,
  getPrices,
  getRates,
  loadLeagues,
  priceSummary,
  publicLeagues,
  runBargainSearch,
  tradeSearchHint,
} from "./lib/market.js";

const root = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(root, "public");
const port = Number(process.env.PORT || 8787);

const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

function send(res, status, body, headers = {}) {
  const payload = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": typeof body === "string" ? "text/plain; charset=utf-8" : "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...headers,
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 200_000) {
        reject(new Error("内容太长"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function leagueOf(url, fallback) {
  return url.searchParams.get("league") || fallback;
}

async function handleApi(req, res, url) {
  if (req.method === "GET" && url.pathname === "/api/meta") {
    if (!publicLeagues().leagues.length) await loadLeagues();
    const league = leagueOf(url, publicLeagues().defaultLeague);
    const [prices, rates] = await Promise.all([getPrices(league), getRates(league)]);
    send(res, 200, {
      ...publicLeagues(),
      league,
      rates,
      prices: priceSummary(prices),
      affixes: affixTable(),
      disclaimer: "This product isn't affiliated with or endorsed by Grinding Gear Games in any way.",
    });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/parse") {
    const body = JSON.parse((await readBody(req)) || "{}");
    if (!publicLeagues().leagues.length) await loadLeagues();
    const league = body.league || publicLeagues().defaultLeague;
    const prices = await getPrices(league);
    const item = parseItemText(body.text || "");
    const result = evaluateItem(item, prices.uniques);
    send(res, 200, {
      ...result,
      league,
      currency: "divine",
      searches: result.reasons.map((reason) => tradeSearchHint(league, reason.trade)),
    });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/bargains") {
    const body = JSON.parse((await readBody(req)) || "{}");
    if (!publicLeagues().leagues.length) await loadLeagues();
    const league = body.league || publicLeagues().defaultLeague;
    const result = await runBargainSearch(league);
    send(res, result.ok ? 200 : result.code === "RATE_LIMIT" ? 429 : 502, result);
    return;
  }

  send(res, 404, { error: "没有这个接口" });
}

function serveStatic(req, res, url) {
  const relative = url.pathname === "/" ? "/index.html" : url.pathname;
  const file = path.normalize(path.join(publicDir, relative));
  if (!file.startsWith(publicDir)) {
    send(res, 403, "forbidden");
    return;
  }
  fs.readFile(file, (error, data) => {
    if (error) {
      send(res, 404, "not found");
      return;
    }
    res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "127.0.0.1"}`);
    if (url.pathname.startsWith("/api/")) await handleApi(req, res, url);
    else serveStatic(req, res, url);
  } catch (error) {
    send(res, 500, { error: error.message || "服务器错误" });
  }
});

export function startServer(listenPort = port) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(listenPort, "127.0.0.1", async () => {
      const address = server.address();
      const actualPort = typeof address === "object" && address ? address.port : listenPort;
      console.log(`poe2-checker listening on http://127.0.0.1:${actualPort}`);
      try {
        await loadLeagues();
        const league = publicLeagues().defaultLeague;
        if (league) {
          await Promise.all([getPrices(league), getRates(league)]);
          console.log(`cached prices for ${league}`);
        }
      } catch (error) {
        console.error("initial cache failed", error);
      }
      resolve({ server, port: actualPort });
    });
  });
}

const launchedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (launchedDirectly) {
  startServer().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
