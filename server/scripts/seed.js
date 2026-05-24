const { randomUUID } = require("crypto");
const bcrypt = require("bcryptjs");
const {
  STARTING_CASH,
  readDb,
  writeDb,
  settleToday,
  taipeiToday
} = require("../store");
const { syncListedStockPrices } = require("../marketData");

async function main() {
  const db = readDb();
  try {
    const marketSync = await syncListedStockPrices(db);
    console.log(`Synced ${marketSync.count} TWSE listed stocks, price date: ${marketSync.priceDate}`);
  } catch (error) {
    console.warn(`TWSE price sync failed, using cached prices: ${error.message}`);
  }

  const players = ["alice", "bob", "charlie", "dora"];

  for (const username of players) {
    if (db.users.some((user) => user.username === username)) continue;
    db.users.push({
      id: randomUUID(),
      username,
      passwordHash: await bcrypt.hash("password", 10),
      cash: STARTING_CASH,
      createdAt: new Date().toISOString()
    });
  }

  const orders = [
    ["alice", "2330", 200],
    ["bob", "2317", 1000],
    ["charlie", "2454", 100],
    ["dora", "2891", 3000]
  ];

  for (const [username, symbol, shares] of orders) {
    const user = db.users.find((item) => item.username === username);
    const stock = db.stocks.find((item) => item.symbol === symbol);
    if (!user || !stock) continue;
    if (db.positions.some((item) => item.userId === user.id && item.symbol === symbol)) continue;

    const gross = stock.price * shares;
    const fee = Math.ceil(gross * 0.001425);
    user.cash -= gross + fee;
    db.positions.push({ id: randomUUID(), userId: user.id, symbol, shares, avgCost: stock.price });
    db.trades.push({
      id: randomUUID(),
      userId: user.id,
      symbol,
      name: stock.name,
      side: "buy",
      shares,
      price: stock.price,
      gross: Math.round(gross),
      fee,
      tax: 0,
      createdAt: new Date().toISOString()
    });
  }

  settleToday(db, taipeiToday());
  writeDb(db);
  console.log("Seed users created: alice/bob/charlie/dora, password: password");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
