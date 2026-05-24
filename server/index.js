require("dns").setDefaultResultOrder("ipv4first");

const path = require("path");
const { randomUUID } = require("crypto");
const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const cron = require("node-cron");
const { syncListedStockPrices } = require("./marketData");

const {
  STARTING_CASH,
  readDb,
  writeDb,
  publicUser,
  buildPortfolio,
  leaderboard,
  assetHistory,
  settleToday,
  getStock,
  taipeiToday
} = require("./store");

const PORT = process.env.PORT || 3001;
const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-me";
const BROKER_FEE_RATE = 0.001425;
const SELL_TAX_RATE = 0.003;

const app = express();
app.use(cors());
app.use(express.json());

function signToken(user) {
  return jwt.sign({ sub: user.id, username: user.username }, JWT_SECRET, { expiresIn: "7d" });
}

function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: "請先登入" });

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const db = readDb();
    const user = db.users.find((item) => item.id === payload.sub);
    if (!user) return res.status(401).json({ message: "帳號不存在" });
    req.auth = { user, db };
    next();
  } catch {
    res.status(401).json({ message: "登入已過期，請重新登入" });
  }
}

function normalizeUsername(username) {
  return String(username || "").trim().toLowerCase();
}

function validateShares(shares) {
  const amount = Number(shares);
  return Number.isInteger(amount) && amount > 0;
}

app.get("/api/health", (req, res) => {
  res.json({ ok: true, date: taipeiToday() });
});

app.get("/api/contest", (req, res) => {
  const db = readDb();
  res.json({
    ...db.contest,
    today: taipeiToday(),
    lastSettlementDate: db.lastSettlementDate,
    lastMarketSync: db.lastMarketSync
  });
});

app.post("/api/auth/register", async (req, res) => {
  const username = normalizeUsername(req.body.username);
  const password = String(req.body.password || "");

  if (username.length < 3) return res.status(400).json({ message: "帳號至少需要 3 個字元" });
  if (password.length < 6) return res.status(400).json({ message: "密碼至少需要 6 個字元" });

  const db = readDb();
  if (db.users.some((user) => user.username === username)) {
    return res.status(409).json({ message: "帳號已被註冊" });
  }

  const user = {
    id: randomUUID(),
    username,
    passwordHash: await bcrypt.hash(password, 10),
    cash: STARTING_CASH,
    createdAt: new Date().toISOString()
  };

  db.users.push(user);
  settleToday(db, taipeiToday());
  writeDb(db);

  res.status(201).json({
    token: signToken(user),
    user: publicUser(user),
    portfolio: buildPortfolio(db, user)
  });
});

app.post("/api/auth/login", async (req, res) => {
  const username = normalizeUsername(req.body.username);
  const password = String(req.body.password || "");
  const db = readDb();
  const user = db.users.find((item) => item.username === username);

  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(401).json({ message: "帳號或密碼錯誤" });
  }

  res.json({
    token: signToken(user),
    user: publicUser(user),
    portfolio: buildPortfolio(db, user)
  });
});

app.get("/api/me", requireAuth, (req, res) => {
  const { db, user } = req.auth;
  res.json({
    user: publicUser(user),
    portfolio: buildPortfolio(db, user),
    trades: db.trades.filter((trade) => trade.userId === user.id).slice(-50).reverse(),
    snapshots: db.snapshots.filter((snapshot) => snapshot.userId === user.id).sort((a, b) => a.date.localeCompare(b.date))
  });
});

app.get("/api/stocks", (req, res) => {
  const db = readDb();
  const query = String(req.query.q || "").trim().toLowerCase();
  const stocks = query
    ? db.stocks.filter((stock) => (
      stock.symbol.includes(query) ||
      stock.name.toLowerCase().includes(query)
    ))
    : db.stocks;
  res.json(stocks);
});

app.post("/api/orders", requireAuth, (req, res) => {
  const { db, user } = req.auth;
  const symbol = String(req.body.symbol || "").trim();
  const side = String(req.body.side || "").trim();
  const shares = Number(req.body.shares);

  if (!["buy", "sell"].includes(side)) return res.status(400).json({ message: "交易方向錯誤" });
  if (!validateShares(shares)) return res.status(400).json({ message: "股數必須是正整數" });

  const stock = getStock(db, symbol);
  if (!stock) return res.status(404).json({ message: "找不到股票代號" });

  let position = db.positions.find((item) => item.userId === user.id && item.symbol === symbol);
  const gross = stock.price * shares;
  const fee = Math.ceil(gross * BROKER_FEE_RATE);
  const tax = side === "sell" ? Math.ceil(gross * SELL_TAX_RATE) : 0;

  if (side === "buy") {
    const total = gross + fee;
    if (user.cash < total) return res.status(400).json({ message: "現金不足" });

    if (!position) {
      position = { id: randomUUID(), userId: user.id, symbol, shares: 0, avgCost: 0 };
      db.positions.push(position);
    }

    const newShares = position.shares + shares;
    position.avgCost = Number(((position.avgCost * position.shares + gross) / newShares).toFixed(4));
    position.shares = newShares;
    user.cash = Number((user.cash - total).toFixed(2));
  } else {
    if (!position || position.shares < shares) return res.status(400).json({ message: "持股不足" });
    position.shares -= shares;
    user.cash = Number((user.cash + gross - fee - tax).toFixed(2));
  }

  const trade = {
    id: randomUUID(),
    userId: user.id,
    symbol,
    name: stock.name,
    side,
    shares,
    price: stock.price,
    gross: Math.round(gross),
    fee,
    tax,
    createdAt: new Date().toISOString()
  };

  db.trades.push(trade);
  settleToday(db, taipeiToday());
  writeDb(db);

  res.status(201).json({
    trade,
    user: publicUser(user),
    portfolio: buildPortfolio(db, user),
    leaderboard: leaderboard(db)
  });
});

app.post("/api/market/sync", async (req, res) => {
  const db = readDb();
  try {
    const marketSync = await syncListedStockPrices(db);
    const rankings = settleToday(db, taipeiToday());
    writeDb(db);
    res.json({ marketSync, rankings, stocks: db.stocks });
  } catch (error) {
    res.status(502).json({ message: `同步 TWSE 股價失敗：${error.message}` });
  }
});

app.post("/api/settlements/run", async (req, res) => {
  const db = readDb();
  const date = String(req.body.date || taipeiToday()).slice(0, 10);
  let marketSync = db.lastMarketSync;
  try {
    marketSync = await syncListedStockPrices(db);
  } catch (error) {
    console.warn(`Market sync failed, using cached prices: ${error.message}`);
  }
  const rankings = settleToday(db, date);
  writeDb(db);
  res.json({ date, marketSync, rankings, stocks: db.stocks });
});

app.get("/api/leaderboard", (req, res) => {
  const db = readDb();
  res.json({
    date: req.query.date || null,
    rankings: leaderboard(db, req.query.date),
    history: assetHistory(db)
  });
});

const distPath = path.join(__dirname, "..", "dist");
app.use(express.static(distPath));
app.use((req, res, next) => {
  if (req.path.startsWith("/api")) return next();
  res.sendFile(path.join(distPath, "index.html"));
});

cron.schedule("0 14 * * 1-5", async () => {
  const db = readDb();
  try {
    await syncListedStockPrices(db);
  } catch (error) {
    console.warn(`Scheduled market sync failed, using cached prices: ${error.message}`);
  }
  settleToday(db, taipeiToday());
  writeDb(db);
}, { timezone: "Asia/Taipei" });

app.listen(PORT, () => {
  console.log(`Trading contest platform running at http://localhost:${PORT}`);
});

(async () => {
  const db = readDb();
  try {
    const marketSync = await syncListedStockPrices(db);
    settleToday(db, taipeiToday());
    writeDb(db);
    console.log(`Synced ${marketSync.count} TWSE listed stocks for ${marketSync.priceDate}`);
  } catch (error) {
    console.warn(`Startup market sync failed, using cached prices: ${error.message}`);
  }
})();
