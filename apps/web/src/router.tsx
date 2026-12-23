import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, Navigate } from 'react-router';
import { Layout } from './components/Layout';
import { Loading } from './components/ui';
import { OverviewPage } from './pages/Overview';
import { BoardPage } from './pages/Board';
import { CarriersPage } from './pages/Carriers';
import { DistrictsPage } from './pages/Districts';
import { NeighborhoodsPage } from './pages/Neighborhoods';
import { RoadsPage } from './pages/Roads';
import { AdjacencyPage } from './pages/Adjacency';
import { ActivityPage } from './pages/Activity';
import { UsersPage } from './pages/Users';
import { TrafficPage } from './pages/Traffic';
import { KmPage } from './pages/Km';
import { CourierApp } from './pages/CourierApp';
import { KURYE_APP } from './lib/kuryeApp';
import { UnloadPage } from './pages/Unload';

/** Harita etiketleri tuvale çizilir: yazı tipi Türkçe harfleriyle önceden inmiş olmalı */
const mapFonts = () => Promise.all(['400 14px Barlow', '600 14px Barlow', '600 14px "Barlow Condensed"'].map((f) => document.fonts.load(f, 'AaĞğİıŞş'))).catch(() => []);
const MapPage = lazy(async () => { await mapFonts(); return import('./pages/MapPage'); });
const lazyEl = (el: ReactNode) => <Suspense fallback={<Loading label="Harita yükleniyor…" />}>{el}</Suspense>;

export const router = createBrowserRouter(KURYE_APP ? [
  { path: '/kurye', element: <CourierApp /> },
  { path: '*', element: <Navigate to="/kurye" replace /> },
] : [
  { path: '/kurye', element: <CourierApp /> },
  {
    path: '/', element: <Layout />,
    children: [
      { index: true, element: <OverviewPage />, handle: { title: 'Genel bakış', shift: true } },
      { path: 'pano', element: <BoardPage />, handle: { title: 'Dağıtım panosu', shift: true } },
      { path: 'tasimacilar', element: <CarriersPage />, handle: { title: 'Taşımacılar' } },
      { path: 'harita', element: lazyEl(<MapPage />), handle: { title: 'Harita', shift: true } },
      { path: 'arac-indirme', element: <UnloadPage />, handle: { title: 'Araç indirme' } },
      { path: 'sanal', element: <Navigate to="/harita" replace /> },
      { path: 'km', element: <KmPage />, handle: { title: 'KM takibi' } },
      { path: 'trafik', element: <TrafficPage />, handle: { title: 'Canlı trafik' } },
      { path: 'etkinlik', element: <ActivityPage />, handle: { title: 'Etkinlik' } },
      { path: 'kullanicilar', element: <UsersPage />, handle: { title: 'Kullanıcılar' } },
      { path: 'ilceler', element: <DistrictsPage />, handle: { title: 'İlçeler', shift: true } },
      { path: 'mahalleler', element: <NeighborhoodsPage />, handle: { title: 'Mahalleler', shift: true } },
      { path: 'caddeler', element: <RoadsPage kind="cadde" />, handle: { title: 'Caddeler' } },
      { path: 'sokaklar', element: <RoadsPage kind="sokak" />, handle: { title: 'Sokaklar' } },
      { path: 'komsuluk', element: <AdjacencyPage />, handle: { title: 'Komşu mahalleler', shift: true } },
      { path: '*', element: <div className="p-6">Sayfa bulunamadı.</div>, handle: { title: 'Bulunamadı' } },
    ],
  },
], { basename: import.meta.env.BASE_URL.replace(/\/$/, '') || '/' });
