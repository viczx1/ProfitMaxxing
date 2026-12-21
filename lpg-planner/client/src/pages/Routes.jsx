import { useState, useEffect, useCallback } from 'react';
import { routesApi, billingLanesApi, locationsApi, formatError } from '../lib/api';
import { routeSchema } from '../lib/validations';
import { useSocket, SOCKET_EVENTS } from '../context/SocketContext';
import { motion, AnimatePresence } from 'framer-motion';
import { Route as RouteIcon, Plus, Trash2, Save, Edit2, AlertTriangle } from 'lucide-react';

const TYPE_COLORS = {
  Loaded: 'text-dark-accent border-dark-accent/20 bg-dark-accent/10',
  Empty: 'text-dark-warning border-dark-warning/20 bg-dark-warning/10',
};

export default function Routes() {
  const { socket } = useSocket();
  const [routes, setRoutes] = useState([]);
  const [lanes, setLanes] = useState([]);
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({
    movementType: 'Loaded',
    billingLaneId: '',
    fromLocationId: '',
    toLocationId: '',
    via: '',
    actualKm: '',
    toll: '0',
    misc: '0',
    billingKm: '',
    active: true,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [modalError, setModalError] = useState(null);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [r, l, loc] = await Promise.all([routesApi.list(), billingLanesApi.list(), locationsApi.list()]);
      setRoutes(r || []);
      setLanes(l || []);
      setLocations(loc || []);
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
      movementType: 'Loaded',
      billingLaneId: '',
      fromLocationId: '',
      toLocationId: '',
      via: '',
      actualKm: '',
      toll: '0',
      misc: '0',
      billingKm: '',
      active: true,
    });
    setOpen(true);
  }

  function openEdit(route) {
    setEditingId(route.id);
    setModalError(null);
    setForm({
      movementType: route.movementType || 'Loaded',
      billingLaneId: route.billingLaneId || '',
      fromLocationId: route.fromLocationId || '',
      toLocationId: route.toLocationId || '',
      via: route.via || '',
      actualKm: route.actualKm ?? '',
      toll: route.toll ?? 0,
      misc: route.misc ?? 0,
      billingKm: route.billingKm ?? '',
      active: Boolean(route.active),
    });
    setOpen(true);
  }

  function handleMovementTypeChange(movementType) {
    setForm((prev) => ({
      ...prev,
      movementType,
      billingLaneId: movementType === 'Empty' ? '' : prev.billingLaneId,
      billingKm: movementType === 'Empty' ? '0' : prev.billingKm,
    }));
  }

  function handleLaneSelect(laneId) {
    const lane = lanes.find((l) => l.id === laneId);
    setForm((prev) => ({
      ...prev,
      billingLaneId: laneId,
      ...(lane
        ? {
            fromLocationId: lane.loadingLocationId || prev.fromLocationId,
            toLocationId: lane.unloadingLocationId || prev.toLocationId,
            billingKm: lane.billingKm ?? prev.billingKm,
          }
        : {}),
    }));
  }

  async function handleSave(e) {
    e.preventDefault();
    setModalError(null);
    setSaving(true);
    try {
      const parsed = routeSchema.parse(form);
      if (editingId) {
        await routesApi.update(editingId, parsed);
      } else {
        await routesApi.create(parsed);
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
    if (!window.confirm('Delete this route?')) return;
    setError(null);
    try {
      await routesApi.remove(id);
      await loadData();
    } catch (err) {
      setError(formatError(err, 'Delete failed'));
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <RouteIcon className="w-8 h-8 text-dark-accent animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <RouteIcon className="w-5 h-5 text-dark-accent" />
          <h1 className="text-xl font-display font-bold text-dark-text">Routes</h1>
        </div>
        <button type="button" onClick={openCreate} className="btn-primary">
          <Plus className="w-4 h-4" /> Add Route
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
                <th>Type</th>
                <th>Billing Lane</th>
                <th>From → To</th>
                <th>Via</th>
                <th>Actual KM</th>
                <th>Billing KM</th>
                <th>Toll</th>
                <th>Misc</th>
                <th>Active</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {routes.map((r) => (
                <tr key={r.id}>
                  <td>
                    <span className={`badge ${TYPE_COLORS[r.movementType] || 'badge-neutral'}`}>{r.movementType}</span>
                  </td>
                  <td className="text-dark-muted text-sm">{r.laneBillingMethod || '—'}</td>
                  <td>{r.fromLocation} → {r.toLocation}</td>
                  <td className="text-dark-muted text-sm">{r.via || 'Direct'}</td>
                  <td className="font-mono text-sm">{r.actualKm}</td>
                  <td className="font-mono text-sm">{r.billingKm ?? '—'}</td>
                  <td className="font-mono text-sm">{r.toll}</td>
                  <td className="font-mono text-sm">{r.misc}</td>
                  <td>
                    <span className={`badge ${r.active ? 'badge-success' : 'badge-neutral'}`}>
                      {r.active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td>
                    <div className="flex items-center gap-1.5">
                      <button type="button" onClick={() => openEdit(r)} className="btn-ghost p-1.5" title="Edit">
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => handleDelete(r.id)} className="btn-danger p-1.5" title="Delete">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {routes.length === 0 && (
                <tr>
                  <td colSpan={10} className="text-center py-8 text-dark-muted">No routes found</td>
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
              className="modal-content max-w-lg"
              onClick={(e) => e.stopPropagation()}
            >
              <h2 className="text-lg font-bold text-dark-text mb-4">{editingId ? 'Edit Route' : 'New Route'}</h2>
              {modalError && (
                <div role="alert" className="mb-4 px-3 py-2 rounded-lg bg-dark-danger/10 border border-dark-danger/20 text-dark-danger text-sm flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}
              <form onSubmit={handleSave} className="space-y-4">
                <div>
                  <label className="form-label" htmlFor="route-type">Movement Type</label>
                  <select
                    id="route-type"
                    className="input-field"
                    value={form.movementType}
                    onChange={(e) => handleMovementTypeChange(e.target.value)}
                    required
                  >
                    <option value="Loaded">Loaded</option>
                    <option value="Empty">Empty</option>
                  </select>
                </div>
                {form.movementType === 'Loaded' && (
                  <div>
                    <label className="form-label" htmlFor="route-lane">Billing Lane (loaded only)</label>
                    <select
                      id="route-lane"
                      className="input-field"
                      value={form.billingLaneId}
                      onChange={(e) => handleLaneSelect(e.target.value)}
                    >
                      <option value="">None</option>
                      {lanes.map((lane) => (
                        <option key={lane.id} value={lane.id}>
                          {lane.clientName}: {lane.loadingLocation} → {lane.unloadingLocation} ({lane.billingMethod})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="form-label" htmlFor="route-from">From Location</label>
                    <select
                      id="route-from"
                      className="input-field"
                      value={form.fromLocationId}
                      onChange={(e) => setForm({ ...form, fromLocationId: e.target.value })}
                      required
                    >
                      <option value="">Select from</option>
                      {locations.map((loc) => (
                        <option key={loc.id} value={loc.id}>{loc.name} ({loc.clientName})</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="form-label" htmlFor="route-to">To Location</label>
                    <select
                      id="route-to"
                      className="input-field"
                      value={form.toLocationId}
                      onChange={(e) => setForm({ ...form, toLocationId: e.target.value })}
                      required
                    >
                      <option value="">Select to</option>
                      {locations.map((loc) => (
                        <option key={loc.id} value={loc.id}>{loc.name} ({loc.clientName})</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="form-label" htmlFor="route-via">Via / Route Description</label>
                  <input
                    id="route-via"
                    className="input-field"
                    value={form.via}
                    onChange={(e) => setForm({ ...form, via: e.target.value })}
                    placeholder="e.g. NH-44 via Plant X"
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="form-label" htmlFor="route-actual">Actual KM</label>
                    <input
                      id="route-actual"
                      className="input-field font-mono"
                      type="number"
                      step="any"
                      min="0"
                      value={form.actualKm}
                      onChange={(e) => setForm({ ...form, actualKm: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <label className="form-label" htmlFor="route-billing">Billing KM</label>
                    <input
                      id="route-billing"
                      className="input-field font-mono"
                      type="number"
                      step="any"
                      min="0"
                      value={form.billingKm}
                      onChange={(e) => setForm({ ...form, billingKm: e.target.value })}
                      disabled={form.movementType === 'Empty'}
                    />
                  </div>
                  <div>
                    <label className="form-label" htmlFor="route-toll">Toll (₹)</label>
                    <input
                      id="route-toll"
                      className="input-field font-mono"
                      type="number"
                      step="any"
                      min="0"
                      value={form.toll}
                      onChange={(e) => setForm({ ...form, toll: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="form-label" htmlFor="route-misc">Miscellaneous (₹)</label>
                    <input
                      id="route-misc"
                      className="input-field font-mono"
                      type="number"
                      step="any"
                      min="0"
                      value={form.misc}
                      onChange={(e) => setForm({ ...form, misc: e.target.value })}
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
