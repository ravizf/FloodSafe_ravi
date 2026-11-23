import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { LoadingPanel } from '@/components/ui';

const DashboardPage = lazy(() =>
  import('@/pages/DashboardPage').then((module) => ({ default: module.DashboardPage })),
);
const GisMapPage = lazy(() =>
  import('@/pages/GisMapPage').then((module) => ({ default: module.GisMapPage })),
);
const TelemetryPage = lazy(() =>
  import('@/pages/TelemetryPage').then((module) => ({ default: module.TelemetryPage })),
);
const PredictionPage = lazy(() =>
  import('@/pages/PredictionPage').then((module) => ({ default: module.PredictionPage })),
);
const SimulatorPage = lazy(() =>
  import('@/pages/SimulatorPage').then((module) => ({ default: module.SimulatorPage })),
);
const OperationsPage = lazy(() =>
  import('@/pages/OperationsPage').then((module) => ({ default: module.OperationsPage })),
);
const AdvisoriesPage = lazy(() =>
  import('@/pages/AdvisoriesPage').then((module) => ({ default: module.AdvisoriesPage })),
);
const CommunityPage = lazy(() =>
  import('@/pages/CommunityPage').then((module) => ({ default: module.CommunityPage })),
);
const DataManagementPage = lazy(() =>
  import('@/pages/DataManagementPage').then((module) => ({ default: module.DataManagementPage })),
);
const ArchitecturePage = lazy(() =>
  import('@/pages/ArchitecturePage').then((module) => ({ default: module.ArchitecturePage })),
);

function RouteFallback() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="w-full max-w-md">
        <LoadingPanel label="Loading command module" />
      </div>
    </div>
  );
}

export default function App() {
  const location = useLocation();
  return (
    <ErrorBoundary key={location.pathname}>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route index element={<DashboardPage />} />
            <Route path="map" element={<GisMapPage />} />
            <Route path="telemetry" element={<TelemetryPage />} />
            <Route path="prediction" element={<PredictionPage />} />
            <Route path="simulator" element={<SimulatorPage />} />
            <Route path="operations" element={<OperationsPage />} />
            <Route path="advisories" element={<AdvisoriesPage />} />
            <Route path="community" element={<CommunityPage />} />
            <Route path="data" element={<DataManagementPage />} />
            <Route path="architecture" element={<ArchitecturePage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}
