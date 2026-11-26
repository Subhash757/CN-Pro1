import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { netdropApi } from '../services/api.js';
import { MetricCard } from '../components/common/MetricCard.jsx';
import { EmptyState } from '../components/common/EmptyState.jsx';
import { formatBytes, formatSpeed } from '../utils/formatters.js';

const STATUS_COLORS = {
  completed: '#10b981',
  failed: '#f43f5e',
  interrupted: '#f59e0b',
  cancelled: '#64748b',
  rejected: '#fb7185',
  in_progress: '#6366f1',
};

export function AnalyticsPage() {
  const [days, setDays] = useState(14);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadAnalytics = async (rangeDays) => {
    setLoading(true);
    try {
      const res = await netdropApi.getAnalytics(rangeDays);
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics(days);
  }, [days]);

  const summary = data?.summary || {};
  const successFailPie = [
    { name: 'Successful', value: summary.completedFiles || 0, color: '#10b981' },
    { name: 'Failed / Cancelled', value: summary.failedFiles || 0, color: '#f43f5e' },
  ].filter((d) => d.value > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Network &amp; Transfer Analytics</h1>
          <p className="text-sm text-slate-400">
            Aggregated transfer throughput, integrity rates, and daily activity from MongoDB.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="nd-input w-auto py-1.5 text-xs"
          >
            <option value={7}>Last 7 Days</option>
            <option value={14}>Last 14 Days</option>
            <option value={30}>Last 30 Days</option>
          </select>
          <button
            type="button"
            onClick={() => loadAnalytics(days)}
            className="nd-btn-secondary text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          title="Total Files Transferred"
          value={String(summary.completedFiles || 0)}
          subtitle={`${summary.totalRecords || 0} total sessions`}
          icon={CheckCircle2}
          accent="emerald"
        />
        <MetricCard
          title="Total Data Volume"
          value={formatBytes(summary.totalBytesCompleted || 0)}
          subtitle={`${summary.resumedTransfers || 0} resumed transfers`}
          icon={HardDrive}
          accent="cyan"
        />
        <MetricCard
          title="Success Rate"
          value={`${summary.successRate || 0}%`}
          subtitle={`${summary.verifiedCount || 0} SHA-256 verified`}
          icon={ShieldCheck}
          accent="indigo"
        />
        <MetricCard
          title="Average Throughput"
          value={formatSpeed(summary.avgSpeedBps || 0)}
          subtitle={`${summary.activeRoomsCount || 0} active room(s)`}
          icon={Zap}
          accent="amber"
        />
      </div>

      {summary.totalRecords === 0 && !loading ? (
        <EmptyState
          icon={BarChart3}
          title="No Analytics Data Yet"
          description="Run peer-to-peer file transfers to visualize daily transfer volume, success/failure breakdowns, and throughput trends."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Daily Data Volume (MB) */}
          <div className="nd-card p-5">
            <h3 className="text-base font-semibold text-white">Daily Data Transferred (MB)</h3>
            <p className="text-xs text-slate-400">Completed WebRTC DataChannel payload volume</p>
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data?.dailyActivity || []}>
                  <defs>
                    <linearGradient id="mbGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.45} />
                      <stop offset="95%" stopColor="#06b6d4" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0b1021',
                      borderColor: '#334155',
                      borderRadius: '0.75rem',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="totalMB"
                    name="Data (MB)"
                    stroke="#06b6d4"
                    fill="url(#mbGrad)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Daily Successful vs Failed File Counts */}
          <div className="nd-card p-5">
            <h3 className="text-base font-semibold text-white">Daily Transfer Activity (Files)</h3>
            <p className="text-xs text-slate-400">Completed vs Failed/Interrupted files per day</p>
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.dailyActivity || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0b1021',
                      borderColor: '#334155',
                      borderRadius: '0.75rem',
                    }}
                  />
                  <Legend />
                  <Bar
                    dataKey="completedFiles"
                    name="Completed"
                    fill="#10b981"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="failedFiles"
                    name="Failed / Interrupted"
                    fill="#f43f5e"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Successful vs Failed Donut */}
          <div className="nd-card p-5">
            <h3 className="text-base font-semibold text-white">Successful vs Failed Transfers</h3>
            <p className="text-xs text-slate-400">Aggregate transfer reliability ratio</p>
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={successFailPie}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={62}
                    outerRadius={96}
                    paddingAngle={4}
                  >
                    {successFailPie.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0b1021',
                      borderColor: '#334155',
                      borderRadius: '0.75rem',
                    }}
                  />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Status & Path Breakdown */}
          <div className="nd-card p-5">
            <h3 className="text-base font-semibold text-white">Transfer Status Distribution</h3>
            <p className="text-xs text-slate-400">Breakdown by outcome across all sessions</p>
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.statusBreakdown || []} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis type="number" stroke="#94a3b8" fontSize={11} allowDecimals={false} />
                  <YAxis dataKey="status" type="category" stroke="#94a3b8" fontSize={11} width={90} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0b1021',
                      borderColor: '#334155',
                      borderRadius: '0.75rem',
                    }}
                  />
                  <Bar dataKey="count" name="Transfers" radius={[0, 6, 6, 0]}>
                    {(data?.statusBreakdown || []).map((entry) => (
                      <Cell
                        key={entry.status}
                        fill={STATUS_COLORS[entry.status] || '#6366f1'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      <div className="nd-card flex items-center gap-3 p-4 text-xs text-slate-400">
        <Activity className="h-4 w-4 text-cyan-400" />
        <span>
          Connection breakdown:{' '}
          {(data?.connectionBreakdown || [])
            .map((c) => `${c.connectionType}: ${c.count}`)
            .join(' · ') || 'No sessions recorded yet'}
        </span>
      </div>
    </div>
  );
}
