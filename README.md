# SYNAPSE // Stock Portfolio Tracker

A portfolio tracker with a neon "quant terminal" frontend and a REST API backend.

- **Frontend** (repo root: `index.html`, `app.js`, `api.js`, `config.js`, `styles.css`): plain HTML/CSS/JS, no build step.
- **Backend** (`backend/`): Node.js (>=20), Express 5, MongoDB (Mongoose), JWT auth, Zod validation.

> **Prices are simulated.** The market feed is a random walk, not live quotes. The risk panel (Sharpe, Sortino, Beta, VaR) and the "neural regime" card are illustrative formulas, not calculations from real return history. Use this to track and practise, not to make investment decisions.

## How the two parts fit together

```
 browser (http://localhost:8080)                backend (http://localhost:5000)
 ┌───────────────────────────────┐   JSON/JWT   ┌──────────────────────────────┐
 │ index.html + app.js + api.js  │ ───────────► │ /api/auth      register/login │
 │  • sign in / create account   │              │ /api/transactions  BUY / SELL │
 │  • place BUY / SELL orders    │ ◄─────────── │ /api/portfolio  holdings, P/L │
 │  • simulated prices           │              │            │                  │
 └───────────────────────────────┘              │         MongoDB               │
                                                └──────────────────────────────┘
```

Two modes, chosen on the sign-in screen:

| | **Account mode** (signed in) | **Demo mode** |
|---|---|---|
| Trades, holdings, average cost, realised P/L | Stored on the server; the server enforces "you can't sell what you don't own" | Stored only in this browser (`localStorage`) |
| Cash balance | Derived in the browser: starting capital ($100,000) + deposits − withdrawals − buys + sells. The server has no cash concept, so deposits/withdrawals stay in this browser | Local |
| Presets, JSON import | Disabled (trades live on the server) | Available |
| Backend needed | Yes | No |

Execution prices come from the simulated feed at the moment you place the order, and are saved with the trade.

## Run it

You need Node.js 20+, Python 3, and a MongoDB database (a free MongoDB Atlas cluster works).

**1. Backend**
```bash
cd backend
npm install
cp .env.example .env     # fill in MONGO_URI and JWT_SECRET
npm run dev              # listens on http://localhost:5000
```
Generate a JWT secret (min 32 chars):
`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
Never commit `.env` (it is git-ignored).

**2. Frontend** (second terminal, from the repo root)
```bash
python server.py         # serves http://localhost:8080
```
Open <http://localhost:8080>, create an account, and place an order.

Opening `index.html` directly from disk (`file://`) only works in demo mode, because the backend does not allow requests from `file://`.

**Using different ports or hosts**
- Backend URL the frontend calls: edit `apiBase` in `config.js`.
- Pages the backend will accept requests from: set `CORS_ORIGIN` in `backend/.env` (comma separated). The default already includes `http://localhost:8080` and `http://127.0.0.1:8080`.
- If the sign-in screen says "Cannot reach the server", the backend isn't running or this page's origin is missing from `CORS_ORIGIN`.

**Tests**
```bash
cd backend && npm test
```

## API

All `/api/transactions` and `/api/portfolio` routes need `Authorization: Bearer <token>`.

| Method | Route | Description |
|---|---|---|
| POST | `/api/auth/register` | `{ fullName, email, password (8-72 bytes), risk_preference? LOW\|MODERATE\|HIGH }` |
| POST | `/api/auth/login` | `{ email, password }` -> `{ ..., token }` |
| GET | `/api/auth/me` | Current user |
| GET | `/api/transactions` | Paginated list. Query: `page`, `limit` (max 200), `ticker`, `type` |
| POST | `/api/transactions` | `{ tickerSymbol, transactionType: BUY\|SELL, quantity, executionPrice, tradeDate? }` |
| PATCH | `/api/transactions/:id` | Edit any of the fields above |
| DELETE | `/api/transactions/:id` | Delete |
| GET | `/api/portfolio` | Holdings, average cost, realised P/L. Optional `?prices=AAPL:190.5,MSFT:410` adds market value and unrealised P/L |
| GET | `/health` | Liveness + DB status |

Rules enforced by the API:
- A SELL (or an edit/delete) that would leave a ticker with a negative position at any point in time is rejected with `422`. Writes for one user are processed one at a time, so two simultaneous SELLs cannot both pass the check.
- `quantity` may be fractional; `quantity` and `executionPrice` must be > 0.
- `tradeDate` must be an ISO date (`2026-11-17` or `2026-11-17T09:30:00Z`). It can be back-dated but not in the future.
- `tickerSymbol` allows letters, digits and `. & ^ = - /` (so `BRK.B`, `RELIANCE.NS`, `BTC/USD` work).
- Cost basis uses the weighted **average cost** method. Fees and taxes are not modelled. Totals add amounts as given, so keep one portfolio in one currency.

## Known limitations

- The per-user write lock lives in one server process. If you run several backend instances, replace it with a MongoDB transaction.
- Cash (starting capital, deposits, withdrawals) is not stored on the server, so it is per-browser.
- Prices, risk metrics and the "neural" panels are simulated (see the note at the top).
- No password reset, profile edit or account deletion endpoints yet.

## Frontend features

- **Market simulation**: Brownian-motion price ticks across stocks, ETFs and crypto, with speed controls (`PAUSE`, `1X`, `5X`, `10X`) and a scrolling ticker tape.
- **Charts**: candlestick and area modes, 1D to ALL timeframes, SMA/EMA, Bollinger, RSI, and an illustrative forecast cone.
- **Execution**: fast order pad, full order modal, simulated Level-2 order book.
- **Portfolio tools**: holdings ledger, allocation donut, stress scenarios, rebalance matrix, dividend radar, simple strategy backtester.
- **Sentinel alerts**: price triggers with synthesised Web Audio alarms (toggle `SFX`).
- **Demo data**: three presets and a clean slate; JSON backup/restore and CSV audit export.

Design: zero border-radius, Space Grotesk + Space Mono, violet/cyan/emerald/crimson on a near-black canvas.
