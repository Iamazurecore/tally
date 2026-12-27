import '@fontsource-variable/inter/index.css';
import './index.css';
import { MotionConfig } from 'framer-motion';
import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, MemoryRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Shell } from './components/Shell';
import { Activity } from './screens/Activity';
import { BillDetail, Bills } from './screens/Bills';
import { Budget, CustomBudget } from './screens/Budget';
import { GoalDetail, Goals } from './screens/Goals';
import { Home } from './screens/Home';
import { Income } from './screens/Income';
import { Reports } from './screens/Reports';
import { Categories, DataSettings, Notifications, Settings } from './screens/Settings';
import { AppProvider } from './state/app';
import { IS_PREVIEW, listenForInstall } from './state/platform';

listenForInstall();
// Asks the browser not to clear this data when storage runs low. Never shows a prompt on iOS or Chrome.
void navigator.storage?.persist?.().catch(() => {});

function Problem({ title, text }: { title: string; text: string }) {
  return (
    <div className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <p className="text-lg font-semibold">{title}</p>
        <p className="mt-2 max-w-[36ch] text-ink-2">{text}</p>
        <button type="button" onClick={() => location.reload()} className="press mt-5 min-h-12 rounded-full bg-primary px-6 font-semibold text-on-primary">Reload</button>
      </div>
    </div>
  );
}

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: Error, info: ErrorInfo) { console.error(e, info.componentStack); }
  render() {
    return this.state.failed ? <Problem title="Something went wrong" text="Your data is safe on this device. Reloading usually fixes it." /> : this.props.children;
  }
}

const Router = IS_PREVIEW ? MemoryRouter : HashRouter;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Boundary>
      <MotionConfig reducedMotion="user">
        <Router {...(!IS_PREVIEW && { useTransitions: false })}>
          <AppProvider loading={<div className="min-h-dvh" aria-busy="true" />}
            failed={() => <Problem title="Can't open your data" text="This browser is blocking storage. Private browsing often causes this. Open Tally in a normal window and try again." />}>
            <Shell>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/activity" element={<Activity />} />
                <Route path="/income" element={<Income />} />
                <Route path="/budget" element={<Budget />} />
                <Route path="/budget/:id" element={<CustomBudget />} />
                <Route path="/bills" element={<Bills />} />
                <Route path="/bills/:id" element={<BillDetail />} />
                <Route path="/goals" element={<Goals />} />
                <Route path="/goals/:id" element={<GoalDetail />} />
                <Route path="/reports" element={<Reports />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="/settings/categories" element={<Categories />} />
                <Route path="/settings/notifications" element={<Notifications />} />
                <Route path="/settings/data" element={<DataSettings />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Shell>
          </AppProvider>
        </Router>
      </MotionConfig>
    </Boundary>
  </StrictMode>,
);
