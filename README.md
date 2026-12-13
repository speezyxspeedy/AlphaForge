# AlphaForge — Quantitative Research & Portfolio Intelligence Platform

AlphaForge is a browser-native quantitative research workbench for importing historical OHLCV datasets, designing systematic strategies, running chronological backtests, performing walk-forward validation, optimizing multi-asset portfolios, running Monte Carlo bootstrap simulations, and analyzing portfolio risk, proxy factors, market regimes, and cross-asset correlations.

> **Research & Educational Simulation Disclaimer:** AlphaForge is strictly an educational and quantitative research simulation platform. It does **not** connect to live market feeds, execute real-money trades, or provide financial advice. Sample datasets bundled for first-time exploration are deterministic synthetic series clearly labeled as `Sample Data`, and historical or simulated performance does not guarantee future results.

---

## Core Modules

1. **Research Overview** — High-density workspace summary with active dataset quality indicators, selected strategy status, equity & underwater drawdown charts, risk highlights, multi-strategy comparison table, and research activity feed.
2. **Dataset Manager** — Upload or paste OHLCV CSV files (`date`, `open`, `high`, `low`, `close`, `volume`), auto-detect delimiters, repair OHLC bounds, deduplicate timestamps, sort chronologically, inspect anomalies, visualize candlesticks + volume, browse normalized records, and export cleaned CSVs.
3. **Strategy Lab** — Visual AND/OR condition group builder supporting SMA, EMA, RSI, MACD (line/signal/histogram), Bollinger Bands, ATR, Momentum (ROC), Volume MA, and prior N-bar breakout channels. Includes 6 institutional templates (SMA Crossover, EMA Momentum, RSI Mean Reversion, MACD Trend Following, Bollinger Band Reversion, Donchian Breakout), long-only or long/short mode, stop-loss, take-profit, position sizing (`% equity`, fixed notional, ATR risk), fees, and slippage.
4. **Backtesting Engine** — Chronological simulation engine with strict look-ahead prevention, transaction cost modeling, realized & unrealized P&L tracking, buy-and-hold benchmarking, multi-strategy comparison, and interactive Lightweight Charts trade execution markers.
5. **Walk-Forward Analysis** — Rolling and expanding training/testing windows with in-sample parameter grid selection, stitched out-of-sample equity curve, fold-by-fold Sharpe comparison, and walk-forward efficiency diagnostics.
6. **Portfolio Optimizer** — Numerical allocation across multiple assets or simulated strategy return curves supporting Equal-Weight, Minimum Variance (bounded simplex projected gradient descent), Maximum Sharpe Ratio, and validated Custom allocations with efficient frontier and risk contribution analytics.
7. **Monte Carlo Lab** — Non-parametric IID and Block Bootstrap resampling over historical returns with configurable simulation paths, horizon, random seed, percentile fan bands (P5–P95), terminal equity and max drawdown histograms, and drawdown threshold breach probabilities.
8. **Risk Analytics** — Annualized & rolling (21D/63D) volatility, maximum drawdown & underwater duration, Sharpe, Sortino, Calmar, Historical & Parametric VaR (95%/99%), Conditional VaR / Expected Shortfall, skewness, excess kurtosis, and benchmark Beta, Jensen's Alpha, correlation, tracking error, and Information Ratio.
9. **Factor Research** — Custom OHLCV price/volume proxy factor lab (Momentum, Low Volatility, Trend Strength, Volume Strength, Mean Reversion) featuring cross-sectional z-score rankings, exposure heatmaps, monthly-rebalanced causal factor portfolios, and factor correlation matrices.
10. **Market Regime Explorer** — Transparent deterministic rule-based regime classification (`Trending`, `Sideways`, `High Volatility`, `Low Volatility`) with regime timeline visualization, episode duration statistics, and regime-conditional strategy & asset performance.
11. **Correlation Matrix** — Configurable lookback Pearson correlation heatmap across assets and strategies, high-correlation pair alerts, 30-day rolling pairwise correlation, and daily return scatter plots.
12. **Trade Explorer** — Searchable, filterable, sortable, paginated trade ledger with CSV export and an interactive Trade Inspection drawer displaying signal vs. fill dates, fee/slippage breakdown, and zoomed candlestick chart markers.
13. **Research Reports** — Print-friendly institutional tear-sheets (`Print / Save PDF`) and CSV exports populated strictly from calculated backtest, risk, and walk-forward outputs.
14. **Settings** — Researcher profile, default annualization days (252/365), risk-free rate, default fee/slippage assumptions, JSON workspace backup export, and IndexedDB storage reset.

---

## Financial Accuracy & Methodology

- **Zero Look-Ahead Bias:** Indicators at bar `t` depend exclusively on bars `0..t`. Under the default `Next-Bar Open` execution model, signals evaluated at bar `t` close are filled at bar `t+1` open.
- **Transaction Costs & Slippage:** Configurable per-side commission fees (bps) and adverse execution slippage (bps) are applied to both entries and exits and deducted from realized equity.
- **Intrabar Risk Controls:** Stop-loss and take-profit levels are checked against intrabar `low`/`high` (evaluating stop-loss conservatively before take-profit if both levels fall inside the same bar, and respecting gap opens).
- **Proxy Factors vs. Fundamental Factors:** Factor Research explicitly distinguishes technical OHLCV proxy signals from established fundamental factor models (e.g., Fama-French HML/SMB/RMW/CMA).
- **Transparent Regimes:** Market Regime Explorer uses explicit rolling volatility and SMA deviation rules rather than black-box machine learning models.
- **Missing Data Policy:** Irregular calendar gaps (weekends/holidays) are preserved chronologically without synthetic price forward-filling.

---

## Technical Architecture & Limitations

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide React, Lightweight Charts v5, Recharts, Zustand.
- **Quantitative Engine (`src/quant/`):** Pure, UI-decoupled TypeScript calculation modules running locally in the browser.
- **Local Persistence:** Browser IndexedDB (`AlphaForgeResearchDB`) automatically saves imported datasets, custom strategies, research projects, cached backtests, and settings locally.
- **Documented Limitations:** Because this standalone deployment executes calculations client-side in TypeScript without a Python/PostgreSQL backend, bar-level simulations do not model Level-2 order book queue priority, margin borrow fees, corporate actions/dividends, or tax-lot accounting unless pre-adjusted in imported CSV data.

---

## CSV Import Format

Upload or paste CSV/TSV/semicolon-delimited files containing at least `date` and `close` columns (`open`, `high`, `low`, `volume` recommended):

```csv
date,open,high,low,close,volume
2024-01-02,472.16,473.67,470.49,472.65,71654000
2024-01-03,470.43,471.19,468.17,468.79,84921000
```

---

## Development & Testing

```bash
# Install dependencies
npm install

# Run local development server on port 3000
npm run dev

# Run quantitative engine unit tests (Vitest)
npm test

# Type-check with TypeScript
npm run lint

# Build production bundle
npm run build
```

### Unit Test Coverage (`src/quant/__tests__/quant.test.ts`)

Automated Vitest tests verify:
- Indicator math (`SMA`, `EMA`, `RSI`, `MACD`, `Bollinger Bands`, `ATR`, `Momentum`, `Volume MA`)
- Simple returns, CAGR, drawdown magnitude & underwater duration, Sharpe & Sortino ratios
- Zero look-ahead signal-to-fill alignment and fee/slippage impact
- Simplex portfolio weight constraints, minimum-variance optimality, and infeasible constraint reporting
- Seeded Monte Carlo bootstrap reproducibility and percentile ordering
- CSV deduplication, chronological sorting, and OHLC repair

---

## Project Structure

```text
src/
├── quant/                   # Pure TypeScript quantitative calculation modules
│   ├── __tests__/           # Vitest financial calculation test suite
│   ├── backtestEngine.ts    # Chronological simulation engine
│   ├── correlation.ts       # Pearson matrix & rolling pairwise correlation
│   ├── csvParser.ts         # OHLCV CSV parser, validator, and exporter
│   ├── factorResearch.ts    # Custom OHLCV proxy factor lab
│   ├── indicators.ts        # Causal technical indicators
│   ├── metrics.ts           # Return, drawdown, Sharpe, Sortino, VaR, CVaR
│   ├── monteCarlo.ts        # IID & block bootstrap simulator
│   ├── portfolioOptimizer.ts# Min-variance, max-Sharpe & efficient frontier
│   ├── regimeExplorer.ts    # Rule-based regime classifier
│   ├── sampleData.ts        # Deterministic 5-asset sample historical series
│   ├── storage.ts           # IndexedDB persistence layer
│   ├── strategyTemplates.ts # 6 institutional strategy templates
│   ├── types.ts             # Strict domain TypeScript interfaces
│   └── walkForward.ts       # Rolling & expanding walk-forward engine
├── store/
│   └── useAlphaForgeStore.ts# Zustand workspace state & IndexedDB sync
├── components/
│   ├── charts/              # Lightweight Charts v5 candlestick component
│   ├── layout/              # Collapsible sidebar, top bar, Cmd+K palette
│   └── ui/                  # Institutional UI primitives & disclaimers
└── pages/                   # All 14 AlphaForge research views
```
