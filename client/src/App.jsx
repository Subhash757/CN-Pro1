import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { NetDropProvider } from './context/NetDropContext.jsx';
import { MainLayout } from './layouts/MainLayout.jsx';
import { LandingPage } from './pages/LandingPage.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { CreateRoomPage } from './pages/CreateRoomPage.jsx';
import { JoinRoomPage } from './pages/JoinRoomPage.jsx';
import { QRScannerPage } from './pages/QRScannerPage.jsx';
import { DeviceConnectionPage } from './pages/DeviceConnectionPage.jsx';
import { FileTransferPage } from './pages/FileTransferPage.jsx';
import { LiveChatPage } from './pages/LiveChatPage.jsx';
import { TransferHistoryPage } from './pages/TransferHistoryPage.jsx';
import { AnalyticsPage } from './pages/AnalyticsPage.jsx';
import { SettingsPage } from './pages/SettingsPage.jsx';
import { AboutProjectPage } from './pages/AboutProjectPage.jsx';

export default function App() {
  return (
    <NetDropProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="/" element={<LandingPage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/create-room" element={<CreateRoomPage />} />
            <Route path="/join-room" element={<JoinRoomPage />} />
            <Route path="/scan" element={<QRScannerPage />} />
            <Route path="/connections" element={<DeviceConnectionPage />} />
            <Route path="/transfer" element={<FileTransferPage />} />
            <Route path="/chat" element={<LiveChatPage />} />
            <Route path="/history" element={<TransferHistoryPage />} />
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/about" element={<AboutProjectPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </NetDropProvider>
  );
}
