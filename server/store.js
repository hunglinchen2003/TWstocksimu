const fs = require("fs");
const path = require("path");
const { randomUUID } = require("crypto");

const DATA_DIR = path.join(__dirname, "..", "data");
const DB_FILE = path.join(DATA_DIR, "db.json");
const STARTING_CASH = 1_000_000;

const STOCKS = [
  { symbol: "2330", name: "台積電", price: 950 },
  { symbol: "2317", name: "鴻海", price: 190 },
  { symbol: "2454", name: "聯發科", price: 1230 },
  { symbol: "2308", name: "台達電", price: 385 },
  { symbol: "2882", name: "國泰金", price: 64 },
  { symbol: "2891", name: "中信金", price: 39 },
  { symbol: "2412", name: "中華電", price: 125 },
  { symbol: "6505", name: "台塑化", price: 62 },
  { symbol: "3008", name: "大立光", price: 2475 },
  { symbol: "2603", name: "長榮", price: 205 }
];

function taipeiToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei" }).format(new Date());
}

function addDays(dateString, days) {
  const date = new Date(`${dateString}T00:00:00+08:00`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function createEmptyDb() {
  const startDate = taipeiToday();
  return {
    contest: {
      name: "台灣股市模擬交易 4 週挑戰賽",
      startDate,
      endDate: addDays(startDate, 28),
      startingCash: STARTING_CASH
    },
    users: [],
    positions: [],
    trades: [],
    snapshots: [],
    stocks: STOCKS,
    lastSettlementDate: null,
    lastMarketSync: null
  };
}

function ensureDb() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) writeDb(createEmptyDb());
}

function readDb() {
  ensureDb();
  return JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
}

function writeDb(db) {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

function getStock(db, symbol) {
  return db.stocks.find((stock) => stock.symbol === symbol);
}

function getUserPositions(db, userId) {
  return db.positions.filter((position) => position.userId === userId && position.shares > 0);
}

function portfolioValue(db, user) {
  const holdingsValue = getUserPositions(db, user.id).reduce((sum, position) => {
    const stock = getStock(db, position.symbol);
    return sum + (stock ? stock.price * position.shares : 0);
  }, 0);
  return Math.round(user.cash + holdingsValue);
}

function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    cash: Math.round(user.cash),
    createdAt: user.createdAt
  };
}

function buildPortfolio(db, user) {
  const positions = getUserPositions(db, user.id).map((position) => {
    const stock = getStock(db, position.symbol);
    const currentPrice = stock ? stock.price : position.avgCost;
    const marketValue = currentPrice * position.shares;
    return {
      ...position,
      name: stock ? stock.name : position.symbol,
      price: currentPrice,
      marketValue: Math.round(marketValue),
      unrealizedPnl: Math.round(marketValue - position.avgCost * position.shares)
    };
  });

  const totalAssets = portfolioValue(db, user);
  return {
    cash: Math.round(user.cash),
    positions,
    totalAssets,
    returnRate: Number((((totalAssets - STARTING_CASH) / STARTING_CASH) * 100).toFixed(2))
  };
}

function latestSnapshotDate(db) {
  return db.snapshots.reduce((latest, snapshot) => {
    if (!latest || snapshot.date > latest) return snapshot.date;
    return latest;
  }, null);
}

function leaderboard(db, date = latestSnapshotDate(db)) {
  const rows = db.users.map((user) => {
    const snapshot = date
      ? db.snapshots.find((item) => item.userId === user.id && item.date === date)
      : null;
    const totalAssets = snapshot ? snapshot.totalAssets : portfolioValue(db, user);
    return {
      userId: user.id,
      username: user.username,
      totalAssets,
      returnRate: Number((((totalAssets - STARTING_CASH) / STARTING_CASH) * 100).toFixed(2)),
      date: date || taipeiToday()
    };
  });

  return rows
    .sort((a, b) => b.totalAssets - a.totalAssets)
    .map((row, index) => ({ rank: index + 1, ...row }));
}

function assetHistory(db) {
  const dates = [...new Set(db.snapshots.map((snapshot) => snapshot.date))].sort();
  return dates.map((date) => ({
    date,
    players: db.snapshots
      .filter((snapshot) => snapshot.date === date)
      .map((snapshot) => {
        const user = db.users.find((item) => item.id === snapshot.userId);
        return {
          userId: snapshot.userId,
          username: user ? user.username : "已刪除使用者",
          totalAssets: snapshot.totalAssets,
          returnRate: Number((((snapshot.totalAssets - STARTING_CASH) / STARTING_CASH) * 100).toFixed(2))
        };
      })
  }));
}

function settleToday(db, date = taipeiToday()) {
  db.users.forEach((user) => {
    const totalAssets = portfolioValue(db, user);
    const existing = db.snapshots.find((snapshot) => snapshot.userId === user.id && snapshot.date === date);
    if (existing) {
      existing.cash = Math.round(user.cash);
      existing.totalAssets = totalAssets;
    } else {
      db.snapshots.push({
        id: randomUUID(),
        userId: user.id,
        date,
        cash: Math.round(user.cash),
        totalAssets
      });
    }
  });

  db.lastSettlementDate = date;
  return leaderboard(db, date);
}

module.exports = {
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
};
