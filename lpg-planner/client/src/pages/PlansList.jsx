import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { plansApi, formatError } from '../lib/api';
import { useSocket, SOCKET_EVENTS } from '../context/SocketContext';
import { formatINR } from '../lib/calculationHelpers';
import { Truck, Trash2, Edit2, Plus, AlertTriangle } from 'lucide-react';

export default function PlansList() {
  const { socket } = useSocket();
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadPlans = useCallback(async () => {
    setError(null);
    try {
      const data = await plansApi.list();
      setPlans(data || []);
    } catch (err) {
      setError(formatError(err, 'Failed to load plans'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  useEffect(() => {
    if (!socket) return;
    socket.on(SOCKET_EVENTS.PLAN_UPDATED, loadPlans);
    socket.on(SOCKET_EVENTS.LEG_UPDATED, loadPlans);
    socket.on(SOCKET_EVENTS.SETTINGS_UPDATED, loadPlans);
    return () => {
      socket.off(SOCKET_EVENTS.PLAN_UPDATED, loadPlans);
      socket.off(SOCKET_EVENTS.LEG_UPDATED, loadPlans);
      socket.off(SOCKET_EVENTS.SETTINGS_UPDATED, loadPlans);
    };
  }, [socket, loadPlans]);

  async function handleDelete(id) {
    if (!window.confirm('Delete this plan? This cannot be undone.')) return;
    setError(null);
    try {
      await plansApi.remove(id);
      setPlans((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      setError(formatError(err, 'Delete failed'));
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Truck className="w-8 h-8 text-dark-accent animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-dark-text">Trip Plans</h1>
          <p className="text-dark-muted text-sm">Compare Plan A, B, C and manage scenarios</p>
        </div>
        <Link to="/plans/new" className="btn-primary">
          <Plus className="w-4 h-4" /> New Plan
        </Link>
      </div>

      {error && (
        <div role="alert" className="px-3 py-2 rounded-lg bg-dark-danger/10 border border-dark-danger/20 text-dark-danger text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="glass-panel p-5">
        <div className="table-container">
          <table className="data-table w-full">
            <thead>
              <tr>
                <th>Plan</th>
                <th>Capacity (MT)</th>
                <th>Legs</th>
                <th>Freight Revenue</th>
                <th>Total Expenses</th>
                <th>Net Contribution</th>
                <th>Contribution / KM</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {plans.map((p) => (
                <tr key={p.id} className="group">
                  <td>
                    <Link to={`/plans/${p.id}`} className="font-medium text-dark-text hover:text-dark-accent">
                      {p.name}
                    </Link>
                  </td>
                  <td className="font-mono text-dark-muted">{p.capacity ?? p.truckCapacity}</td>
                  <td className="font-mono text-dark-muted">{p.legCount ?? 0}</td>
                  <td className="font-mono">{formatINR(p.freightRevenue)}</td>
                  <td className="font-mono">{formatINR(p.totalExpenses)}</td>
                  <td className={`font-mono font-bold ${Number(p.netContribution) >= 0 ? 'text-dark-success' : 'text-dark-danger'}`}>
                    {formatINR(p.netContribution)}
                  </td>
                  <td className="font-mono">{formatINR(p.contributionPerActualKm)}</td>
                  <td>
                    <div className="flex items-center gap-1.5">
                      <Link to={`/plans/${p.id}`} className="btn-ghost p-1.5" title="Edit">
                        <Edit2 className="w-3.5 h-3.5" />
                      </Link>
                      <button type="button" onClick={() => handleDelete(p.id)} className="btn-danger p-1.5" title="Delete">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {plans.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-center py-10 text-dark-muted">
                    <div className="flex flex-col items-center gap-2">
                      <Truck className="w-8 h-8 text-dark-muted/50" />
                      <p>No plans created yet</p>
                      <Link to="/plans/new" className="text-dark-accent font-medium underline underline-offset-4">
                        Create your first plan
                      </Link>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
