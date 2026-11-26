import React, { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  BookOpen,
  History,
  Home,
  Laptop,
  LayoutDashboard,
  Menu,
  MessageSquare,
  PlusCircle,
  QrCode,
  Radio,
  Send,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useNetDrop } from '../context/NetDropContext.jsx';
import { ToastContainer } from '../components/common/ToastContainer.jsx';
import { ApprovalQueuePanel } from '../components/webrtc/ApprovalQueuePanel.jsx';
import logoSvg from '../assets/logo.svg';

const NAV_ITEMS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/create-room', label: 'Create Room', icon: PlusCircle },
  { to: '/join-room', label: 'Join Room', icon: Users },
  { to: '/scan', label: 'QR Scanner', icon: QrCode },
  { to: '/connections', label: 'Connections', icon: Radio },
  { to: '/transfer', label: 'File Transfer', icon: Send },
  { to: '/chat', label: 'Live Chat', icon: MessageSquare },
  { to: '/history', label: 'History', icon: History },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
  { to: '/about', label: 'About Project', icon: BookOpen },
];

export function MainLayout() {
  const {
    deviceName,
    setDeviceName,
    socketConnected,
    room,
    openChannelPeers,
    pendingRequests,
    transfers,
  } = useNetDrop();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(deviceName);
  const location = useLocation();

  const pendingIncomingFiles = transfers.incoming.filter(
    (t) => t.status === 'incoming_offer'
  ).length;

  const handleSaveName = (e) => {
    e.preventDefault();
    setDeviceName(nameDraft);
    setEditingName(false);
  };

  const renderNavLinks = (onClickItem) => (
    <nav className="flex-1 space-y-1 px-3 py-4">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const badgeCount =
          item.to === '/connections'
            ? pendingRequests.length
            : item.to === '/transfer'
            ? pendingIncomingFiles
            : 0;

        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onClickItem}
            className={({ isActive }) =>
              `flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                isActive
                  ? 'bg-gradient-to-r from-blue-600/25 via-indigo-600/20 to-violet-600/25 text-white border border-indigo-500/30 shadow-sm'
                  : 'text-slate-400 hover:bg-navy-850 hover:text-slate-100'
              }`
            }
          >
            <span className="flex items-center gap-3">
              <Icon className="h-4 w-4 shrink-0" />
              {item.label}
            </span>
            {badgeCount > 0 && (
              <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-navy-950">
                {badgeCount}
              </span>
            )}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-navy-950 text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-800/80 bg-navy-900/70 lg:flex">
        <div className="flex items-center gap-3 border-b border-slate-800/80 px-5 py-4">
          <img src={logoSvg} alt="NetDrop Logo" className="h-9 w-9 rounded-xl" />
          <div>
            <p className="text-base font-bold tracking-tight text-white">NetDrop</p>
            <p className="text-[11px] font-medium text-cyan-400">WebRTC P2P Mesh</p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">{renderNavLinks(undefined)}</div>

        <div className="border-t border-slate-800/80 p-4">
          <div className="rounded-xl border border-slate-800 bg-navy-950/70 p-3">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              DTLS 1.2+ Encrypted
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Signaling server never accesses or stores transferred files.
            </p>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-72 flex-col border-r border-slate-800 bg-navy-900">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <div className="flex items-center gap-3">
                <img src={logoSvg} alt="NetDrop Logo" className="h-8 w-8 rounded-lg" />
                <span className="text-base font-bold text-white">NetDrop</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {renderNavLinks(() => setMobileOpen(false))}
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-navy-950/85 backdrop-blur-md">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-xl border border-slate-800 bg-navy-900 p-2 text-slate-300 hover:bg-navy-800 lg:hidden"
                aria-label="Open navigation menu"
              >
                <Menu className="h-5 w-5" />
              </button>

              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
                    socketConnected
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                  }`}
                >
                  <Activity className="h-3.5 w-3.5" />
                  {socketConnected ? 'Signaling Online' : 'Signaling Offline'}
                </span>

                {room ? (
                  <NavLink
                    to="/connections"
                    className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20"
                  >
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-cyan-400" />
                    <span className="font-mono">{room.roomId}</span>
                    <span>· {openChannelPeers.length} P2P</span>
                  </NavLink>
                ) : (
                  <span className="hidden rounded-full border border-slate-800 bg-navy-900 px-2.5 py-1 text-xs text-slate-400 sm:inline-flex">
                    No Active Room
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {editingName ? (
                <form onSubmit={handleSaveName} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    maxLength={40}
                    className="rounded-lg border border-indigo-500 bg-navy-900 px-2.5 py-1 text-xs text-white outline-none"
                    autoFocus
                  />
                  <button type="submit" className="nd-btn-primary px-2.5 py-1 text-xs">
                    Save
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setNameDraft(deviceName);
                    setEditingName(true);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-navy-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-indigo-500/50"
                  title="Click to rename this device"
                >
                  <Laptop className="h-3.5 w-3.5 text-indigo-400" />
                  <span>{deviceName}</span>
                </button>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-6 sm:px-6">
          {location.pathname !== '/create-room' && <ApprovalQueuePanel />}
          <Outlet />
        </main>
      </div>

      <ToastContainer />
    </div>
  );
}
