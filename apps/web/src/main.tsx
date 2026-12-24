import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router';
import { Toaster } from 'sonner';
import './index.css';
import { router } from './router';
import { setUnauthorizedHandler } from './lib/api';
import { useMe } from './api/auth';
import { LoginPage } from './pages/Login';
import { Loading } from './components/ui';

const qc = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: (n, e) => (e as { status?: number }).status !== 401 && n < 1 } } });
setUnauthorizedHandler(() => qc.setQueryData(['me'], null));

function AuthGate() {
  const me = useMe();
  if (me.isPending) return <Loading />;
  if (!me.data) return <LoginPage />;
  return <RouterProvider router={router} />;
}

/** Taşımacı ekranının kendi girişi vardır; panonun oturumunu sormaz, internetsiz de açılır */
const KURYE = window.location.pathname.replace(/\/$/, '') === `${import.meta.env.BASE_URL}kurye`;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      {KURYE ? <RouterProvider router={router} /> : <AuthGate />}
      <Toaster position="bottom-right" richColors closeButton />
    </QueryClientProvider>
  </StrictMode>,
);
