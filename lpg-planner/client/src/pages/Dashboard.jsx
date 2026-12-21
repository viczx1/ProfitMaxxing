import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useSocket, SOCKET_EVENTS } from '../context/SocketContext';
import { plansApi, settingsApi, formatError } from '../lib/api';
import { formatINR, formatKM } from '../lib/calculationHelpers';
import { motion } from 'framer-motion';
import {
  Truck, TrendingUp, CircleDollarSign, PieChart, Clock,
  AlertCircle, RefreshCw, Plus,
} from 'lucide-react';

export default function Dashboard() {
  const { socket, connected } = useSocket();
  const [plans, setPlans] = useState([]);
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [p, s] = await Promise.all([plansApi.compare(), settingsApi.get()]);
      setPlans(p?.plans || []);
      setSettings(s || null);
    } catch (err) {
      console.error('Dashboard load failed:', err);
      setError(formatError(err, 'Failed to load dashboard data'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!socket) return;
    const handleRefresh = () => loadData();
    socket.on(SOCKET_EVENTS.PLAN_UPDATED, handleRefresh);
    socket.on(SOCKET_EVENTS.LEG_UPDATED, handleRefresh);
    socket.on(SOCKET_EVENTS.SETTINGS_UPDATED, handleRefresh);
    return () => {
      socket.off(SOCKET_EVENTS.PLAN_UPDATED, handleRefresh);
      socket.off(SOCKET_EVENTS.LEG_UPDATED, handleRefresh);
      socket.off(SOCKET_EVENTS.SETTINGS_UPDATED, handleRefresh);
    };
  }, [socket, loadData]);

  const best = plans.length > 0
    ? plans.reduce((b, p) => (Number(p.netContribution) > Number(b.netContribution) ? p : b), plans[0])
    : null;

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}>
          <RefreshCw className="w-8 h-8 text-dark-accent" />
        </motion.div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-dark-text">Dashboard</h1>
          <p className="text-dark-muted text-sm">Real-time net contribution across all trip plans</p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`text-xs font-medium px-2.5 py-1 rounded-full ${
              connected
                ? 'bg-dark-success/10 text-dark-success border border-dark-success/20'
                : 'bg-dark-danger/10 text-dark-danger border border-dark-danger/20'
            }`}
          >
            {connected ? '● Live Sync' : '● Offline'}
          </span>
          <button type="button" onClick={loadData} className="btn-ghost p-2" title="Refresh">
            <RefreshCw className="w-4 h-4" />
          </button>
          <Link to="/plans/new" className="btn-primary py-2 px-4 text-sm">
            <Plus className="w-4 h-4" /> New Plan
          </Link>
        </div>
      </div>

      {error && (
        <div role="alert" className="px-3 py-2 rounded-lg bg-dark-danger/10 border border-dark-danger/20 text-dark-danger text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <KPIIconCard
          title="Best Net Contribution"
          value={formatINR(best?.netContribution ?? 0)}
          icon={CircleDollarSign}
          iconClass="text-dark-accent bg-dark-accent/15"
          sub={best ? `Best: ${best.planName}` : 'No plans yet'}
        />
        <KPIIconCard
          title="Total Freight Revenue"
          value={formatINR(plans.reduce((s, p) => s + Number(p.freightRevenue || 0), 0))}
          icon={Truck}
          iconClass="text-dark-success bg-dark-success/15"
          sub={`${plans.length} plan${plans.length === 1 ? '' : 's'}`}
        />
        <KPIIconCard
          title="Total Expenses"
          value={formatINR(plans.reduce((s, p) => s + Number(p.totalExpenses || 0), 0))}
          icon={PieChart}
          iconClass="text-dark-warning bg-dark-warning/15"
          sub="Diesel, toll, misc, salary & bonus"
        />
        <KPIIconCard
          title="Total Actual KM"
          value={formatKM(plans.reduce((s, p) => s + Number(p.totalActualKm || 0), 0))}
          icon={Clock}
          iconClass="text-dark-text bg-dark-elevated"
          sub="Loaded + Empty"
        />
      </div>

      {/* Current Assumptions */}
      {settings && (
        <div className="glass-panel p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4 text-dark-muted">
            <span>Diesel: <strong className="font-mono text-dark-text">₹{settings.dieselPrice}/L</strong></span>
            <span>Loaded: <strong className="font-mono text-dark-text">{settings.loadedMileage} km/L</strong></span>
            <span>Empty: <strong className="font-mono text-dark-text">{settings.emptyMileage} km/L</strong></span>
            <span>Bonus: <strong className="font-mono text-dark-text">₹{settings.bonusRate}/km</strong></span>
            <span>Salary: <strong className="font-mono text-dark-text">₹{settings.monthlySalary}/{settings.salaryDivisor}d</strong></span>
          </div>
          <Link to="/settings" className="text-dark-accent hover:text-dark-accentHover font-medium">
            Edit assumptions →
          </Link>
        </div>
      )}

      {/* Plans Comparison Table */}
      <div className="glass-panel p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-dark-text uppercase tracking-wider">Plan Comparison</h2>
          <span className="text-xs text-dark-muted">Higher net contribution = better plan</span>
        </div>
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Plan</th>
                <th>Capacity (MT)</th>
                <th>Freight Revenue</th>
                <th>Total Expenses</th>
                <th>Net Contribution</th>
                <th>Contribution / KM</th>
                <th>Empty KM %</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {plans.map((p) => {
                const isBest = best && p.planId === best.planId;
                return (
                  <tr key={p.id || p.planId} className={isBest ? 'bg-dark-accent/10' : ''}>
                    <td>
                      <Link
                        to={`/plans/${p.id || p.planId}`}
                        className="font-medium text-dark-text hover:text-dark-accent underline-offset-4 hover:underline"
                      >
                        {p.planName}
                      </Link>
                    </td>
                    <td className="font-mono">{p.capacity}</td>
                    <td className="font-mono text-dark-text">{formatINR(p.freightRevenue)}</td>
                    <td className="font-mono text-dark-text">{formatINR(p.totalExpenses)}</td>
                    <td className={`font-mono font-bold ${Number(p.netContribution) >= 0 ? 'text-dark-success' : 'text-dark-danger'}`}>
                      {formatINR(p.netContribution)}
                    </td>
                    <td className="font-mono">{formatINR(p.contributionPerActualKm)}</td>
                    <td className="font-mono">{Number(p.emptyKmPct ?? 0).toFixed(1)}%</td>
                    <td>
                      <span className={`badge ${isBest ? 'badge-success' : 'badge-neutral'}`}>
                        {isBest ? 'Best' : (p.status || 'draft')}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {plans.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-center py-8 text-dark-muted">
                    No plans yet.{' '}
                    <Link
                      to="/plans/new"
                      className="text-dark-accent font-medium underline underline-offset-4 hover:text-dark-accentHover"
                    >
                      Create your first plan
                    </Link>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Best Plan Callout */}
      {best && Number(best.netContribution) > 0 && (
        <div className="glass-panel p-4 flex items-center gap-3 border-l-4 border-dark-success">
          <TrendingUp className="w-5 h-5 text-dark-success flex-shrink-0" />
          <div>
            <p className="text-sm font-medium text-dark-text">Recommended Plan</p>
            <p className="text-xs text-dark-muted">
              {best.planName} — Net contribution {formatINR(best.netContribution)}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function KPIIconCard({ title, value, icon: Icon, iconClass, sub }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="kpi-card"
    >
      <div className="flex items-center justify-between mb-3">
        <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${iconClass}`}>
          <Icon className="w-5 h-5" />
        </div>
      </div>
      <p className="kpi-label">{title}</p>
      <p className="kpi-value">{value}</p>
      <p className="kpi-change text-dark-muted">{sub}</p>
    </motion.div>
  );
}
