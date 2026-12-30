import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Navigation } from './components/Navigation';
import { BenchmarkScenario, ComprehensiveEvaluationReport, GroqConnectionStatus } from './types';

// Each page is loaded on first visit so the charting library is not part of the first download.
const ReportModal = lazy(() => import('./components/ReportModal').then((m) => ({ default: m.ReportModal })));
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const QuickCheckPage = lazy(() => import('./pages/QuickCheckPage').then((m) => ({ default: m.QuickCheckPage })));
const EvaluationLabPage = lazy(() => import('./pages/EvaluationLabPage').then((m) => ({ default: m.EvaluationLabPage })));
const ComparisonPage = lazy(() => import('./pages/ComparisonPage').then((m) => ({ default: m.ComparisonPage })));
const ScenariosPage = lazy(() => import('./pages/ScenariosPage').then((m) => ({ default: m.ScenariosPage })));
const BatchPage = lazy(() => import('./pages/BatchPage').then((m) => ({ default: m.BatchPage })));
const ConnectionsPage = lazy(() => import('./pages/ConnectionsPage').then((m) => ({ default: m.ConnectionsPage })));
const MethodologyPage = lazy(() => import('./pages/MethodologyPage').then((m) => ({ default: m.MethodologyPage })));
const HistoryPage = lazy(() => import('./pages/HistoryPage').then((m) => ({ default: m.HistoryPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const AccountPage = lazy(() => import('./pages/AccountPage').then((m) => ({ default: m.AccountPage })));
const TutorPage = lazy(() => import('./pages/TutorPage').then((m) => ({ default: m.TutorPage })));

const REPORTS_STORAGE_KEY = 'artha_bench_reports';
const LEGACY_REPORTS_STORAGE_KEY = 'fintrust_reports';

export default function App() {
  const [currentTab, setCurrentTab] = useState('dashboard');
  const [demoMode, setDemoMode] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<GroqConnectionStatus | undefined>(undefined);
  const [reportsHistory, setReportsHistory] = useState<ComprehensiveEvaluationReport[]>(() => {
    try {
      const saved = localStorage.getItem(REPORTS_STORAGE_KEY) || localStorage.getItem(LEGACY_REPORTS_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [selectedReport, setSelectedReport] = useState<ComprehensiveEvaluationReport | null>(null);
  const [tutorInitialQuestion, setTutorInitialQuestion] = useState('');

  // Health check on mount
  const checkHealth = async () => {
    try {
      const res = await fetch('/api/health');
      if (res.ok) {
        const data = await res.json();
        setConnectionStatus(data.groq);
      }
    } catch (e) {
      console.warn('Health check failed.');
    }
  };

  useEffect(() => {
    checkHealth();
  }, []);

  // Sync reports to local storage
  useEffect(() => {
    try {
      localStorage.setItem(REPORTS_STORAGE_KEY, JSON.stringify(reportsHistory));
    } catch (e) {
      console.error('Failed to save history to local storage');
    }
  }, [reportsHistory]);

  const handleEvaluationComplete = (report: ComprehensiveEvaluationReport) => {
    setReportsHistory((prev) => [report, ...prev.filter((r) => r.id !== report.id)]);
    setSelectedReport(report);
  };

  const handleClearHistory = () => {
    if (confirm('Are you sure you want to clear your local evaluation history?')) {
      setReportsHistory([]);
      localStorage.removeItem(REPORTS_STORAGE_KEY);
      localStorage.removeItem(LEGACY_REPORTS_STORAGE_KEY);
    }
  };

  const handleSelectScenario = (scen: BenchmarkScenario) => {
    setCurrentTab('quick-check');
  };

  return (
    <div className="min-h-screen bg-[#050505] text-zinc-100 font-sans flex flex-col justify-between selection:bg-indigo-500 selection:text-white">
      <div>
        <Navigation
          currentTab={currentTab}
          onSelectTab={setCurrentTab}
          connectionStatus={connectionStatus}
          demoMode={demoMode}
          onToggleDemoMode={() => setDemoMode(!demoMode)}
        />

        <main className="max-w-7xl mx-auto px-4 lg:px-8 py-8">
          <Suspense fallback={<div className="py-16 text-center text-sm text-zinc-500" role="status">Loading...</div>}>
          {currentTab === 'dashboard' && (
            <DashboardPage onSelectTab={setCurrentTab} connectionStatus={connectionStatus} />
          )}
          {currentTab === 'quick-check' && (
            <QuickCheckPage
              onEvaluationComplete={handleEvaluationComplete}
              demoMode={demoMode}
              onAskTutor={(question) => {
                setTutorInitialQuestion(question);
                setCurrentTab('tutor');
              }}
            />
          )}
          {currentTab === 'tutor' && (
            <TutorPage
              connectionStatus={connectionStatus}
              initialQuestion={tutorInitialQuestion}
              onInitialQuestionConsumed={() => setTutorInitialQuestion('')}
              demoMode={demoMode}
            />
          )}
          {currentTab === 'lab' && <EvaluationLabPage onEvaluationComplete={handleEvaluationComplete} />}
          {currentTab === 'compare' && <ComparisonPage />}
          {currentTab === 'scenarios' && <ScenariosPage onSelectScenario={handleSelectScenario} />}
          {currentTab === 'batch' && <BatchPage />}
          {currentTab === 'connections' && (
            <ConnectionsPage connectionStatus={connectionStatus} onRefreshConnection={checkHealth} />
          )}
          {currentTab === 'methodology' && <MethodologyPage />}
          {currentTab === 'history' && (
            <HistoryPage
              reports={reportsHistory}
              onSelectReport={setSelectedReport}
              onClearHistory={handleClearHistory}
            />
          )}
          {currentTab === 'settings' && (
            <SettingsPage
              demoMode={demoMode}
              onToggleDemoMode={() => setDemoMode(!demoMode)}
              onClearHistory={handleClearHistory}
              connectionStatus={connectionStatus}
            />
          )}
          {currentTab === 'account' && <AccountPage reports={reportsHistory} />}
          </Suspense>
        </main>
      </div>

      {/* Report Modal */}
      {selectedReport && (
        <Suspense fallback={null}>
          <ReportModal report={selectedReport} onClose={() => setSelectedReport(null)} />
        </Suspense>
      )}

      {/* Footer */}
      <footer className="border-t border-zinc-800/80 bg-zinc-950 px-4 lg:px-8 py-6 mt-12 text-xs text-zinc-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div>
            <span className="font-bold text-zinc-300">Artha Bench</span> — AI Financial Reliability Benchmark & Evaluation Framework
            <p className="mt-1 text-[11px] text-zinc-600">Created & Maintained by Shreyash Singh • Built for research & AI reliability evaluation.</p>
          </div>
          <div className="text-right text-[11px] text-zinc-600">
            <span>Research Disclaimer: Not certified financial, investment, tax, or legal advice.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
