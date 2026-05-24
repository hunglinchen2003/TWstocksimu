const dns = require("dns");
const { execFile } = require("child_process");
const { promisify } = require("util");

const TWSE_DAILY_ALL_URL = "https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL";

dns.setDefaultResultOrder("ipv4first");
const execFileAsync = promisify(execFile);

function parseRocDate(value) {
  const text = String(value || "");
  if (!/^\d{7}$/.test(text)) return null;
  const year = Number(text.slice(0, 3)) + 1911;
  return `${year}-${text.slice(3, 5)}-${text.slice(5, 7)}`;
}

function parsePrice(value) {
  const number = Number(String(value || "").replace(/,/g, ""));
  return Number.isFinite(number) && number > 0 ? number : null;
}

function normalizeTwseStock(row) {
  const price = parsePrice(row.ClosingPrice);
  if (!/^[1-9]\d{3}$/.test(row.Code) || !price) return null;

  return {
    symbol: row.Code,
    name: row.Name,
    price,
    open: parsePrice(row.OpeningPrice),
    high: parsePrice(row.HighestPrice),
    low: parsePrice(row.LowestPrice),
    change: Number(row.Change || 0),
    tradeVolume: Number(String(row.TradeVolume || "0").replace(/,/g, "")),
    tradeValue: Number(String(row.TradeValue || "0").replace(/,/g, "")),
    transaction: Number(String(row.Transaction || "0").replace(/,/g, "")),
    market: "上市",
    priceDate: parseRocDate(row.Date),
    source: "TWSE STOCK_DAY_ALL"
  };
}

async function fetchRowsWithNode() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);

  const response = await fetch(TWSE_DAILY_ALL_URL, {
    signal: controller.signal,
    headers: {
      Accept: "application/json",
      "User-Agent": "TMU-AI-Course-Stock-Contest/1.0"
    }
  });
  clearTimeout(timeout);

  if (!response.ok) {
    throw new Error(`TWSE daily price fetch failed: ${response.status}`);
  }

  return response.json();
}

async function fetchRowsWithPowershell() {
  const command = [
    "$ProgressPreference = 'SilentlyContinue';",
    "$OutputEncoding = [Console]::OutputEncoding = [System.Text.Encoding]::UTF8;",
    `[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12;`,
    "$client = [System.Net.WebClient]::new();",
    `$bytes = $client.DownloadData('${TWSE_DAILY_ALL_URL}');`,
    "$json = [System.Text.Encoding]::UTF8.GetString($bytes);",
    "$rows = $json | ConvertFrom-Json;",
    "$rows | ConvertTo-Json -Compress"
  ].join(" ");
  const { stdout } = await execFileAsync("powershell", ["-NoProfile", "-Command", command], {
    maxBuffer: 2 * 1024 * 1024
  });
  return JSON.parse(stdout);
}

async function fetchListedStocks() {
  let rows;
  try {
    rows = await fetchRowsWithNode();
  } catch (error) {
    if (process.platform !== "win32") throw error;
    rows = await fetchRowsWithPowershell();
  }

  return rows
    .map(normalizeTwseStock)
    .filter(Boolean)
    .sort((a, b) => a.symbol.localeCompare(b.symbol));
}

async function syncListedStockPrices(db) {
  const nextStocks = await fetchListedStocks();
  if (nextStocks.length === 0) throw new Error("TWSE daily price response did not contain listed stocks");

  const previousBySymbol = new Map((db.stocks || []).map((stock) => [stock.symbol, stock]));
  db.stocks = nextStocks.map((stock) => ({
    ...stock,
    previousClose: previousBySymbol.get(stock.symbol)?.price ?? stock.price
  }));
  db.lastMarketSync = {
    syncedAt: new Date().toISOString(),
    source: TWSE_DAILY_ALL_URL,
    priceDate: nextStocks[0].priceDate,
    count: nextStocks.length
  };

  return db.lastMarketSync;
}

module.exports = {
  TWSE_DAILY_ALL_URL,
  syncListedStockPrices
};
