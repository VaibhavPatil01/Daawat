// base.css first: page styles loaded later must be able to override it.
import './styles/base.css';
import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { SessionProvider } from './lib/session';
import { LanguageProvider } from './lib/i18n';
import { BusyOverlay, Spinner, Toaster } from './components/ui';
import MenuPage from './customer/MenuPage';
import { useSite } from './site/useSite';

// "Order now" on the website: the same ordering screen, with the table picked by the guest.
function OrderNow() {
  const { site, failed } = useSite();
  if (failed) return <Navigate to="/" replace />;
  return site ? <MenuPage webSlug={site.restaurant.slug} /> : <Spinner page />;
}

// Customers only download the menu; the staff app loads separately.
const Landing = lazy(() => import('./Landing'));
const MenuSite = lazy(() => import('./site/MenuSite'));
const Login = lazy(() => import('./admin/Login'));
const AdminLayout = lazy(() => import('./admin/AdminLayout'));
const LiveBoard = lazy(() => import('./admin/LiveBoard'));
const TablesPage = lazy(() => import('./admin/TablesPage'));
const MenuManager = lazy(() => import('./admin/MenuManager'));
const QRStudio = lazy(() => import('./admin/QRStudio'));
const Reports = lazy(() => import('./admin/Reports'));
const Settings = lazy(() => import('./admin/Settings'));

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <LanguageProvider>
    <SessionProvider>
      <BrowserRouter>
        <Suspense fallback={<Spinner page />}>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/menu" element={<MenuSite />} />
            <Route path="/m/:slug/:code" element={<MenuPage />} />
            <Route path="/order" element={<OrderNow />} />
            {/* Staff entrance is not linked from the public site: only the owner knows /admin. */}
            <Route path="/admin/login" element={<Login />} />
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<LiveBoard />} />
              <Route path="tables" element={<TablesPage />} />
              <Route path="menu" element={<MenuManager />} />
              <Route path="qr" element={<QRStudio />} />
              <Route path="reports" element={<Reports />} />
              <Route path="settings" element={<Settings />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
      <BusyOverlay />
      <Toaster />
    </SessionProvider>
    </LanguageProvider>
  </StrictMode>,
);
