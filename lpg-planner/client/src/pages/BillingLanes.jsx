import { useState, useEffect, useCallback } from 'react';
import { billingLanesApi, clientsApi, locationsApi, formatError } from '../lib/api';
import { billingLaneSchema } from '../lib/validations';
import { useSocket, SOCKET_EVENTS } from '../context/SocketContext';
import { motion, AnimatePresence } from 'framer-motion';
import { Activity, Plus, Trash2, Save, Edit2, AlertTriangle } from 'lucide-react';

export default function BillingLanes() {
  const { socket } = useSocket();
  const [lanes, setLanes] = useState([]);
  const [clients, setClients] = useState([]);
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({
    clientId: '',
    loadingLocationId: '',
    unloadingLocationId: '',
    billingMethod: 'KM-based',
    billingKm: '',
    ratePerMtKm: '',
    flatFreight: '',
    active: true,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [modalError, setModalError] = useState(null);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [bl, c, l] = await Promise.all([billingLanesApi.list(), clientsApi.list(), locationsApi.list()]);
      setLanes(bl || []);
      setClients(c || []);
      setLocations(l || []);
    } catch (err) {
      setError(formatError(err, 'Failed to load data'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!socket) return;
    socket.on(SOCKET_EVENTS.MASTER_DATA_CHANGED, loadData);
    return () => socket.off(SOCKET_EVENTS.MASTER_DATA_CHANGED, loadData);
  }, [socket, loadData]);

  function openCreate() {
    setEditingId(null);
    setModalError(null);
    setForm({
      clientId: '',
      loadingLocationId: '',
      unloadingLocationId: '',
      billingMethod: 'KM-based',
      billingKm: '',
      ratePerMtKm: '',
      flatFreight: '',
      active: true,
    });
    setOpen(true);
  }

  function openEdit(lane) {
    setEditingId(lane.id);
    setModalError(null);
    setForm({
      clientId: lane.clientId || '',
      loadingLocationId: lane.loadingLocationId || '',
      unloadingLocationId: lane.unloadingLocationId || '',
      billingMethod: lane.billingMethod || 'KM-based',
      billingKm: lane.billingKm ?? '',
      ratePerMtKm: lane.ratePerMtKm ?? '',
      flatFreight: lane.flatFreight ?? '',
      active: Boolean(lane.active),
    });
    setOpen(true);
  }

  function handleClientChange(clientId) {
    setForm((prev) => ({
      ...prev,
      clientId,
      loadingLocationId: '',
      unloadingLocationId: '',
    }));
  }

  async function handleSave(e) {
    e.preventDefault();
    setModalError(null);
    setSaving(true);
    try {
      const parsed = billingLaneSchema.parse(form);
      if (editingId) {
        await billingLanesApi.update(editingId, parsed);
      } else {
        await billingLanesApi.create(parsed);
      }
      setOpen(false);
      await loadData();
    } catch (err) {
      setModalError(formatError(err, 'Save failed'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id) {
    if (!window.confirm('Delete this billing lane?')) return;
    setError(null);
    try {
      await billingLanesApi.remove(id);
      await loadData();
    } catch (err) {
      setError(formatError(err, 'Delete failed'));
    }
  }

  const clientLocations = form.clientId
    ? locations.filter((loc) => loc.clientId === form.clientId)
    : locations;

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Activity className="w-8 h-8 text-dark-accent animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Activity className="w-5 h-5 text-dark-accent" />
          <h1 className="text-xl font-display font-bold text-dark-text">Billing Lanes</h1>
        </div>
        <button type="button" onClick={openCreate} className="btn-primary">
          <Plus className="w-4 h-4" /> Add Billing Lane
        </button>
      </div>

      {error && (
        <div role="alert" className="px-3 py-2 rounded-lg bg-dark-danger/10 border border-dark-danger/20 text-dark-danger text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="glass-panel p-4">
        <div className="overflow-x-auto">
          <table className="data-table w-full">
            <thead>
              <tr>
                <th>Client</th>
                <th>Loading → Unloading</th>
                <th>Method</th>
                <th>Billing KM</th>
                <th>Rate / MT-KM</th>
                <th>Flat Freight</th>
                <th>Active</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {lanes.map((l) => (
                <tr key={l.id}>
                  <td className="font-medium">{l.clientName}</td>
                  <td>{l.loadingLocation} → {l.unloadingLocation}</td>
                  <td>
                    <span className={`badge ${l.billingMethod === 'KM-based' ? 'badge-success' : 'badge-neutral'}`}>
                      {l.billingMethod}
                    </span>
                  </td>
                  <td className="font-mono text-sm">{l.billingKm}</td>
                  <td className="font-mono text-sm">{l.ratePerMtKm ?? '—'}</td>
                  <td className="font-mono text-sm">{l.flatFreight ?? '—'}</td>
                  <td>
                    <span className={`badge ${l.active ? 'badge-success' : 'badge-neutral'}`}>
                      {l.active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td>
                    <div className="flex items-center gap-1.5">
                      <button type="button" onClick={() => openEdit(l)} className="btn-ghost p-1.5" title="Edit">
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => handleDelete(l.id)} className="btn-danger p-1.5" title="Delete">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {lanes.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-center py-8 text-dark-muted">No billing lanes found</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <div className="modal-overlay p-4" onClick={() => setOpen(false)}>
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className="modal-content"
              onClick={(e) => e.stopPropagation()}
            >
              <h2 className="text-lg font-bold text-dark-text mb-4">{editingId ? 'Edit Billing Lane' : 'New Billing Lane'}</h2>
              {modalError && (
                <div role="alert" className="mb-4 px-3 py-2 rounded-lg bg-dark-danger/10 border border-dark-danger/20 text-dark-danger text-sm flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}
              <form onSubmit={handleSave} className="space-y-4">
                <div>
                  <label className="form-label" htmlFor="lane-client">Client</label>
                  <select
                    id="lane-client"
                    className="input-field"
                    value={form.clientId}
                    onChange={(e) => handleClientChange(e.target.value)}
                    required
                  >
                    <option value="">Select client</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="form-label" htmlFor="lane-load">Loading Location</label>
                    <select
                      id="lane-load"
                      className="input-field"
                      value={form.loadingLocationId}
                      onChange={(e) => setForm({ ...form, loadingLocationId: e.target.value })}
                      required
                    >
                      <option value="">Select loading location</option>
                      {clientLocations.map((loc) => (
                        <option key={loc.id} value={loc.id}>{loc.name} ({loc.role})</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="form-label" htmlFor="lane-unload">Unloading Location</label>
                    <select
                      id="lane-unload"
                      className="input-field"
                      value={form.unloadingLocationId}
                      onChange={(e) => setForm({ ...form, unloadingLocationId: e.target.value })}
                      required
                    >
                      <option value="">Select unloading location</option>
                      {clientLocations.map((loc) => (
                        <option key={loc.id} value={loc.id}>{loc.name} ({loc.role})</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="form-label" htmlFor="lane-method">Billing Method</label>
                  <select
                    id="lane-method"
                    className="input-field"
                    value={form.billingMethod}
                    onChange={(e) => setForm({ ...form, billingMethod: e.target.value })}
                  >
                    <option value="KM-based">KM-based</option>
                    <option value="Flat rate">Flat rate</option>
                  </select>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="form-label" htmlFor="lane-km">Billing KM</label>
                    <input
                      id="lane-km"
                      className="input-field font-mono"
                      type="number"
                      step="any"
                      min="0"
                      value={form.billingKm}
                      onChange={(e) => setForm({ ...form, billingKm: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <label className="form-label" htmlFor="lane-rate">Rate (₹/MT-KM)</label>
                    <input
                      id="lane-rate"
                      className="input-field font-mono"
                      type="number"
                      step="any"
                      min="0"
                      value={form.ratePerMtKm}
                      onChange={(e) => setForm({ ...form, ratePerMtKm: e.target.value })}
                      disabled={form.billingMethod === 'Flat rate'}
                    />
                  </div>
                  <div>
                    <label className="form-label" htmlFor="lane-flat">Flat Freight (₹)</label>
                    <input
                      id="lane-flat"
                      className="input-field font-mono"
                      type="number"
                      step="any"
                      min="0"
                      value={form.flatFreight}
                      onChange={(e) => setForm({ ...form, flatFreight: e.target.value })}
                      disabled={form.billingMethod === 'KM-based'}
                    />
                  </div>
                </div>
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.active}
                    onChange={(e) => setForm({ ...form, active: e.target.checked })}
                    className="w-4 h-4 rounded bg-dark-bg border-dark-border text-dark-accent focus:ring-dark-accent"
                  />
                  <span className="text-dark-text text-sm">Active</span>
                </label>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setOpen(false)} className="btn-ghost">
                    Cancel
                  </button>
                  <button type="submit" disabled={saving} className="btn-primary">
                    <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
