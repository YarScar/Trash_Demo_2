import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import './styles/app.css';

/**
 * React Query client configured for static/historical municipal datasets:
 * - 5-minute default staleTime (individual layer hooks override to `Infinity`)
 * - Disabled window-focus refetches to avoid redundant ArcGIS/CARTO requests
 */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

/**
 * Intentionally rendered WITHOUT <React.StrictMode> so CesiumJS's WebGL context
 * is never double-initialized during development mount/unmount cycles.
 */
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <App />
  </QueryClientProvider>
);
