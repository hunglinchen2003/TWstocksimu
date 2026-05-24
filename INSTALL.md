# 安裝與部署說明

這份文件說明如何在本機、Docker、以及 GitHub repo 中部署「TMU AI課程｜台灣股市模擬交易比賽平台」。

## 系統需求

- Node.js 22 或更新版本
- npm
- Docker Desktop
- Git

## 本機開發

```bash
npm install
npm run sync-market
npm run seed
npm run dev
```

開啟：

- 前端：`http://localhost:5173`
- 後端：`http://localhost:3001`

## 本機正式模式

```bash
npm install
npm run build
npm start
```

開啟 `http://localhost:3001`。

## Docker Compose

1. 建立環境變數檔：

```bash
copy .env.example .env
```

2. 編輯 `.env`：

```env
JWT_SECRET=replace-with-a-long-random-secret
```

3. 建置並啟動：

```bash
docker compose up -d --build
```

4. 查看 logs：

```bash
docker compose logs -f
```

5. 停止服務：

```bash
docker compose down
```

網站會在 `http://localhost:3001`。

## 資料保存

Docker Compose 會把本機 `data/` 掛載到容器 `/app/data`。使用者、交易紀錄、持股、每日資產快照會保存在 `data/db.json`。

`data/db.json` 已被 `.gitignore` 與 `.dockerignore` 排除，不會上傳到 GitHub，也不會被包進 Docker image。

## 股價同步

系統啟動時會自動同步 TWSE 每日收盤價，並在台北時間週一至週五 14:00 自動同步與結算。

手動同步：

```bash
npm run sync-market
```

或在 Web UI 按「同步最新股價」。

## GitHub 上傳

如果尚未建立 GitHub repo，先到 GitHub 建立一個空 repository，不要勾選自動建立 README。

接著在專案目錄執行：

```bash
git init
git add .
git commit -m "Add TMU stock contest platform"
git branch -M main
git remote add origin https://github.com/<你的帳號>/<repo>.git
git push -u origin main
```

若使用 SSH：

```bash
git remote add origin git@github.com:<你的帳號>/<repo>.git
git push -u origin main
```

## 從 GitHub 下載部署

```bash
git clone https://github.com/<你的帳號>/<repo>.git
cd <repo>
copy .env.example .env
docker compose up -d --build
```

## 常見問題

如果 `docker compose up` 後看不到網站，先檢查：

```bash
docker compose ps
docker compose logs -f
```

如果股價同步失敗，多半是網路或 TWSE API 暫時無法連線；系統會使用現有快取價格繼續運作。
