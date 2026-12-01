import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { api } from './api/client';
import Layout from './components/Layout';
import { ToastProvider } from './components/ui/ToastProvider';
import Overview from './pages/Overview';
import PredictSales from './pages/PredictSales';
import SimpleDataExport from './pages/SimpleDataExport';
import SimpleForecastSimulator from './pages/SimpleForecastSimulator';
import SimpleInsightsModels from './pages/SimpleInsightsModels';

function SalesIQAppShell() {
  const [activePage, setActivePage] = useState('overview');
  const [healthInfo, setHealthInfo] = useState(null);
  const [bestModelName, setBestModelName] = useState('');

  const refreshGlobalMetadata = () => {
    api.getHealth().then(setHealthInfo).catch(() => {});
    api
      .getModelPerformance()
      .then((res) => setBestModelName(res?.best_model?.model_name || ''))
      .catch(() => {});
  };

  useEffect(() => {
    refreshGlobalMetadata();
  }, []);

  const renderPage = () => {
    switch (activePage) {
      case 'overview':
        return <Overview onNavigate={setActivePage} />;
      case 'predict-sales':
        return <PredictSales />;
      case 'forecast-simulator':
        return <SimpleForecastSimulator />;
      case 'insights-models':
        return <SimpleInsightsModels />;
      case 'data-export':
        return (
          <SimpleDataExport
            onDataUpdated={(res) => {
              setBestModelName(res?.best_model?.model_name || '');
              refreshGlobalMetadata();
            }}
          />
        );
      default:
        return <Overview onNavigate={setActivePage} />;
    }
  };

  return (
    <Layout
      activePage={activePage}
      onNavigate={setActivePage}
      healthInfo={healthInfo}
      bestModelName={bestModelName}
    >
      <AnimatePresence mode="wait">
        <motion.div
          key={activePage}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.22 }}
        >
          {renderPage()}
        </motion.div>
      </AnimatePresence>
    </Layout>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <SalesIQAppShell />
    </ToastProvider>
  );
}
