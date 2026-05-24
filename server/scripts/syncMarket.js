const {
  readDb,
  writeDb,
  settleToday,
  taipeiToday
} = require("../store");
const { syncListedStockPrices } = require("../marketData");

async function main() {
  const db = readDb();
  const marketSync = await syncListedStockPrices(db);
  settleToday(db, taipeiToday());
  writeDb(db);
  console.log(`Synced ${marketSync.count} TWSE listed stocks, price date: ${marketSync.priceDate}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
