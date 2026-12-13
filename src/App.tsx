import React, { useEffect } from 'react';
import { AppShell } from './components/layout/AppShell';
import { BacktestingEnginePage } from './pages/BacktestingEnginePage';
import { CorrelationMatrixPage } from './pages/CorrelationMatrixPage';
import { DatasetManagerPage } from './pages/DatasetManagerPage';
import { FactorResearchPage } from './pages/FactorResearchPage';
import { MonteCarloPage } from './pages/MonteCarloPage';
import { PortfolioOptimizerPage } from './pages/PortfolioOptimizerPage';
import { RegimeExplorerPage } from './pages/RegimeExplorerPage';
import { ResearchOverviewPage } from './pages/ResearchOverviewPage';
import { ResearchReportsPage } from './pages/ResearchReportsPage';
import { RiskAnalyticsPage } from './pages/RiskAnalyticsPage';
import { SettingsPage } from './pages/SettingsPage';
import { StrategyLabPage } from './pages/StrategyLabPage';
import { TradeExplorerPage } from './pages/TradeExplorerPage';
import { WalkForwardPage } from './pages/WalkForwardPage';
import { useAlphaForgeStore } from './store/useAlphaForgeStore';

export default function App() {
  const activePage = useAlphaForgeStore((s) => s.activePage);
  const hydrate = useAlphaForgeStore((s) => s.hydrate);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  const renderPage = () => {
    switch (activePage) {
      case 'overview':
        return <ResearchOverviewPage />;
      case 'strategy-lab':
        return <StrategyLabPage />;
      case 'backtest':
        return <BacktestingEnginePage />;
      case 'walk-forward':
        return <WalkForwardPage />;
      case 'portfolio-optimizer':
        return <PortfolioOptimizerPage />;
      case 'monte-carlo':
        return <MonteCarloPage />;
      case 'risk-analytics':
        return <RiskAnalyticsPage />;
      case 'factor-research':
        return <FactorResearchPage />;
      case 'regime-explorer':
        return <RegimeExplorerPage />;
      case 'correlation-matrix':
        return <CorrelationMatrixPage />;
      case 'trade-explorer':
        return <TradeExplorerPage />;
      case 'reports':
        return <ResearchReportsPage />;
      case 'datasets':
        return <DatasetManagerPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <ResearchOverviewPage />;
    }
  };

  return <AppShell>{renderPage()}</AppShell>;
}
