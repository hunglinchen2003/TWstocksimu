import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

const currency = new Intl.NumberFormat("zh-TW", {
  style: "currency",
  currency: "TWD",
  maximumFractionDigits: 0
});

const colors = ["#2563eb", "#dc2626", "#16a34a", "#9333ea", "#ea580c", "#0891b2"];

function formatMoney(value) {
  return currency.format(Math.round(value || 0));
}

function App() {
  const [token, setToken] = useState(localStorage.getItem("token") || "");
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ username: "", password: "" });
  const [order, setOrder] = useState({ symbol: "2330", side: "buy", shares: 100 });
  const [contest, setContest] = useState(null);
  const [stocks, setStocks] = useState([]);
  const [stockSearch, setStockSearch] = useState("");
  const [me, setMe] = useState(null);
  const [leaderboard, setLeaderboard] = useState({ rankings: [], history: [] });
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function api(path, options = {}) {
    const response = await fetch(path, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {})
      }
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "操作失敗");
    return data;
  }

  async function refresh() {
    const [contestData, stocksData, leaderboardData] = await Promise.all([
      api("/api/contest"),
      api("/api/stocks"),
      api("/api/leaderboard")
    ]);
    setContest(contestData);
    setStocks(stocksData);
    setLeaderboard(leaderboardData);

    if (token) {
      try {
        setMe(await api("/api/me"));
      } catch {
        logout();
      }
    }
  }

  useEffect(() => {
    refresh().catch((error) => setMessage(error.message));
  }, [token]);

  async function submitAuth(event) {
    event.preventDefault();
    setLoading(true);
    setMessage("");
    try {
      const data = await api(`/api/auth/${mode === "login" ? "login" : "register"}`, {
        method: "POST",
        body: JSON.stringify(form)
      });
      localStorage.setItem("token", data.token);
      setToken(data.token);
      setMe({ user: data.user, portfolio: data.portfolio, trades: [], snapshots: [] });
      setMessage(mode === "login" ? "登入成功" : "註冊成功，已發放 100 萬啟動基金");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function submitOrder(event) {
    event.preventDefault();
    setLoading(true);
    setMessage("");
    try {
      await api("/api/orders", {
        method: "POST",
        body: JSON.stringify({ ...order, shares: Number(order.shares) })
      });
      setMessage("委託已成交，資產與排行榜已更新");
      await refresh();
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function runSettlement() {
    setLoading(true);
    setMessage("");
    try {
      await api("/api/settlements/run", { method: "POST", body: JSON.stringify({}) });
      setMessage("已完成今日收盤結算與排行榜更新");
      await refresh();
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function syncMarket() {
    setLoading(true);
    setMessage("");
    try {
      const data = await api("/api/market/sync", { method: "POST", body: JSON.stringify({}) });
      setMessage(`已同步 TWSE 上市股票每日收盤價，共 ${data.marketSync.count} 檔，價格日期 ${data.marketSync.priceDate}`);
      await refresh();
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  function logout() {
    localStorage.removeItem("token");
    setToken("");
    setMe(null);
  }

  const selectedStock = stocks.find((stock) => stock.symbol === order.symbol);
  const estimatedAmount = selectedStock
    ? selectedStock.price * Number(order.shares || 0)
    : 0;
  const filteredStocks = stocks.filter((stock) => {
    const query = stockSearch.trim().toLowerCase();
    if (!query) return true;
    return stock.symbol.includes(query) || stock.name.toLowerCase().includes(query);
  });
  const displayedStocks = filteredStocks.slice(0, 120);

  return (
    <main>
      <section className="hero">
        <div>
          <p className="eyebrow">TMU AI課程</p>
          <h1>台灣股市模擬交易比賽平台</h1>
          <p>
            每位玩家註冊後取得 100 萬虛擬資金，進行 4 週台股模擬交易。
            系統每日收盤後結算資產，產生排行榜與資產走勢。
          </p>
        </div>
        <div className="contest-card">
          <span>比賽期間</span>
          <strong>{contest ? `${contest.startDate} ~ ${contest.endDate}` : "讀取中"}</strong>
          <small>今日：{contest?.today || "-"}</small>
          <small>
            股價來源：TWSE 每日收盤價
            {contest?.lastMarketSync?.priceDate ? `（${contest.lastMarketSync.priceDate}）` : ""}
          </small>
          <button onClick={syncMarket} disabled={loading}>同步最新股價</button>
          <button onClick={runSettlement} disabled={loading}>手動收盤結算</button>
        </div>
      </section>

      {message && <div className="notice">{message}</div>}

      <section className="grid">
        <div className="panel auth-panel">
          {me ? (
            <AccountSummary me={me} onLogout={logout} />
          ) : (
            <AuthForm
              mode={mode}
              form={form}
              loading={loading}
              setMode={setMode}
              setForm={setForm}
              onSubmit={submitAuth}
            />
          )}
        </div>

        <div className="panel">
          <h2>下單交易</h2>
          {me ? (
            <form className="order-form" onSubmit={submitOrder}>
              <label>
                股票
                <select value={order.symbol} onChange={(event) => setOrder({ ...order, symbol: event.target.value })}>
                  {stocks.map((stock) => (
                    <option key={stock.symbol} value={stock.symbol}>
                      {stock.symbol} {stock.name} - {formatMoney(stock.price)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                方向
                <select value={order.side} onChange={(event) => setOrder({ ...order, side: event.target.value })}>
                  <option value="buy">買進</option>
                  <option value="sell">賣出</option>
                </select>
              </label>
              <label>
                股數
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={order.shares}
                  onChange={(event) => setOrder({ ...order, shares: event.target.value })}
                />
              </label>
              <p className="hint">預估成交金額：約 {formatMoney(estimatedAmount)}，買進含手續費，賣出含手續費與證交稅。</p>
              <button disabled={loading}>{loading ? "處理中..." : "送出委託"}</button>
            </form>
          ) : (
            <p className="empty">請先登入或註冊帳號後開始交易。</p>
          )}
        </div>
      </section>

      {me && <PortfolioPanel me={me} />}

      <section className="grid wide">
        <Leaderboard rankings={leaderboard.rankings} />
        <AssetChart history={leaderboard.history} />
      </section>

      <section className="panel">
        <div className="panel-title-row">
          <h2>可交易上市股票</h2>
          <span className="count">{stocks.length.toLocaleString("zh-TW")} 檔</span>
        </div>
        <label className="search-box">
          搜尋股票代號或名稱
          <input
            placeholder="例如 2330 或 台積電"
            value={stockSearch}
            onChange={(event) => setStockSearch(event.target.value)}
          />
        </label>
        <p className="hint">
          交易資料使用 TWSE 每日收盤價；下方最多顯示 120 檔，仍可在下單選單買賣全部上市股票。
        </p>
        <div className="stock-list">
          {displayedStocks.map((stock) => (
            <div className="stock-card" key={stock.symbol}>
              <strong>{stock.symbol}</strong>
              <span>{stock.name}</span>
              <b>{formatMoney(stock.price)}</b>
              {stock.priceDate && <small>價格日 {stock.priceDate}</small>}
              {stock.previousClose && <small>昨收 {formatMoney(stock.previousClose)}</small>}
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}

function AuthForm({ mode, form, loading, setMode, setForm, onSubmit }) {
  return (
    <>
      <h2>{mode === "login" ? "登入" : "註冊新帳號"}</h2>
      <form className="auth-form" onSubmit={onSubmit}>
        <label>
          帳號
          <input value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} />
        </label>
        <label>
          密碼
          <input
            type="password"
            value={form.password}
            onChange={(event) => setForm({ ...form, password: event.target.value })}
          />
        </label>
        <button disabled={loading}>{loading ? "處理中..." : mode === "login" ? "登入" : "註冊並領取 100 萬"}</button>
      </form>
      <button className="link-button" onClick={() => setMode(mode === "login" ? "register" : "login")}>
        {mode === "login" ? "還沒有帳號？立即註冊" : "已有帳號？回到登入"}
      </button>
    </>
  );
}

function AccountSummary({ me, onLogout }) {
  return (
    <>
      <div className="panel-title-row">
        <h2>玩家帳戶</h2>
        <button className="secondary" onClick={onLogout}>登出</button>
      </div>
      <div className="metric">
        <span>玩家</span>
        <strong>{me.user.username}</strong>
      </div>
      <div className="metric">
        <span>現金</span>
        <strong>{formatMoney(me.portfolio.cash)}</strong>
      </div>
      <div className="metric accent">
        <span>總資產</span>
        <strong>{formatMoney(me.portfolio.totalAssets)}</strong>
      </div>
      <div className={me.portfolio.returnRate >= 0 ? "return up" : "return down"}>
        報酬率 {me.portfolio.returnRate}%
      </div>
    </>
  );
}

function PortfolioPanel({ me }) {
  return (
    <section className="panel">
      <h2>投資組合</h2>
      {me.portfolio.positions.length === 0 ? (
        <p className="empty">尚未持有股票。</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>股票</th>
                <th>股數</th>
                <th>均價</th>
                <th>現價</th>
                <th>市值</th>
                <th>未實現損益</th>
              </tr>
            </thead>
            <tbody>
              {me.portfolio.positions.map((position) => (
                <tr key={position.symbol}>
                  <td>{position.symbol} {position.name}</td>
                  <td>{position.shares.toLocaleString("zh-TW")}</td>
                  <td>{formatMoney(position.avgCost)}</td>
                  <td>{formatMoney(position.price)}</td>
                  <td>{formatMoney(position.marketValue)}</td>
                  <td className={position.unrealizedPnl >= 0 ? "up" : "down"}>{formatMoney(position.unrealizedPnl)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Leaderboard({ rankings }) {
  return (
    <section className="panel">
      <h2>每日收盤排行榜</h2>
      {rankings.length === 0 ? (
        <p className="empty">尚無玩家資料。</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>名次</th>
                <th>玩家</th>
                <th>總資產</th>
                <th>報酬率</th>
              </tr>
            </thead>
            <tbody>
              {rankings.map((row) => (
                <tr key={row.userId}>
                  <td>#{row.rank}</td>
                  <td>{row.username}</td>
                  <td>{formatMoney(row.totalAssets)}</td>
                  <td className={row.returnRate >= 0 ? "up" : "down"}>{row.returnRate}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function AssetChart({ history }) {
  const series = useMemo(() => {
    const players = new Map();
    history.forEach((day) => {
      day.players.forEach((player) => {
        if (!players.has(player.username)) players.set(player.username, []);
        players.get(player.username).push({ date: day.date, totalAssets: player.totalAssets });
      });
    });
    return [...players.entries()].slice(0, 6);
  }, [history]);

  if (history.length === 0 || series.length === 0) {
    return (
      <section className="panel">
        <h2>每日資產走勢圖</h2>
        <p className="empty">收盤結算後會產生資產曲線。</p>
      </section>
    );
  }

  const values = series.flatMap(([, points]) => points.map((point) => point.totalAssets));
  const min = Math.min(...values) * 0.995;
  const max = Math.max(...values) * 1.005;
  const width = 640;
  const height = 280;
  const pad = 36;

  function pointToXY(point, index, points) {
    const x = pad + (index / Math.max(points.length - 1, 1)) * (width - pad * 2);
    const y = height - pad - ((point.totalAssets - min) / Math.max(max - min, 1)) * (height - pad * 2);
    return `${x},${y}`;
  }

  return (
    <section className="panel chart-panel">
      <h2>每日資產走勢圖</h2>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="每日資產走勢圖">
        <line x1={pad} x2={width - pad} y1={height - pad} y2={height - pad} stroke="#d8dee9" />
        <line x1={pad} x2={pad} y1={pad} y2={height - pad} stroke="#d8dee9" />
        {series.map(([username, points], index) => (
          <polyline
            key={username}
            fill="none"
            stroke={colors[index % colors.length]}
            strokeWidth="3"
            points={points.map((point, pointIndex) => pointToXY(point, pointIndex, points)).join(" ")}
          />
        ))}
      </svg>
      <div className="legend">
        {series.map(([username], index) => (
          <span key={username}><i style={{ background: colors[index % colors.length] }} />{username}</span>
        ))}
      </div>
    </section>
  );
}

createRoot(document.getElementById("root")).render(<App />);
