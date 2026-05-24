# 台灣股市模擬交易比賽平台

一個可獨立執行的 Web 版台股模擬交易比賽平台。使用者可註冊帳號，系統發放 100 萬啟動基金，進行 4 週模擬交易，並在每日收盤後產生排行榜與資產走勢。

## 功能

- 使用者註冊、登入與 JWT 驗證
- 每位使用者初始資金 100 萬
- 使用 TWSE 每日收盤價同步上市股票清單與價格
- 可買進與賣出所有上市股票
- 現金、持股、市值、未實現損益與總資產
- 每日收盤結算
- 排行榜與每日資產走勢圖
- 內建範例玩家與資料種子

## 開發模式

```bash
npm install
npm run sync-market
npm run seed
npm run dev
```

開發模式網址：

- 前端：`http://localhost:5173`
- 後端 API：`http://localhost:3001`

範例帳號密碼：

- `alice` / `password`
- `bob` / `password`
- `charlie` / `password`
- `dora` / `password`

## 獨立部署

```bash
npm run build
npm start
```

完成後開啟 `http://localhost:3001`。

## Docker 部署

先建立 `.env`：

```bash
copy .env.example .env
```

編輯 `.env`，把 `JWT_SECRET` 改成一組長一點的隨機字串。

使用 Docker Compose 啟動：

```bash
docker compose up -d --build
```

完成後開啟 `http://localhost:3001`。

常用指令：

```bash
docker compose logs -f
docker compose restart
docker compose down
```

比賽資料會保存在本機 `data/` 資料夾，容器重建後仍會保留。

## 結算

系統會在台北時間週一至週五 14:00 自動同步 TWSE 每日收盤價並執行收盤結算。也可以在 Web UI 按下「同步最新股價」或「手動收盤結算」立即更新。

也可以在終端機手動同步：

```bash
npm run sync-market
```

股價資料來源參考 `twstock` 使用的公開資料來源：TWSE / TPEX。本專案目前直接串接 TWSE OpenAPI `STOCK_DAY_ALL`，並篩選上市普通股作為可交易標的。

資料存放在 `data/db.json`。這個版本使用本機 JSON 檔作為輕量資料庫，適合單機競賽與展示；若要多人正式上線，建議改接 PostgreSQL 或 MySQL。

## GitHub 上傳

若已經在 GitHub 建好空 repo，可用：

```bash
git init
git add .
git commit -m "Add TMU stock contest platform"
git branch -M main
git remote add origin https://github.com/<你的帳號>/<repo>.git
git push -u origin main
```

更完整的安裝與部署說明請看 `INSTALL.md`。
