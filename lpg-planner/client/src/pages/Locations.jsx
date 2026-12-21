import { useState, useEffect, useCallback } from 'react';
import { locationsApi, clientsApi, formatError } from '../lib/api';
import { locationSchema } from '../lib/validations';
import { useSocket, SOCKET_EVENTS } from '../context/SocketContext';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Trash2, Save, Edit2, MapPin, AlertTriangle } from 'lucide-react';

const ROLE_COLORS = {
  Loading: 'text-dark-accent border-dark-accent/20 bg-dark-accent/10',
  Unloading: 'text-dark-warning border-dark-warning/20 bg-dark-warning/10',
  Both: 'text-dark-text border-dark-text/20 bg-dark-text/10',
};

export default function Locations() {
  const { socket } = useSocket();
  const [locations, setLocations] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ clientId: '', name: '', role: 'Loading', city: '', state: '', notes: '', active: true });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [modalError, setModalError] = useState(null);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [l, c] = await Promise.all([locationsApi.list(), clientsApi.list()]);
      setLocations(l || []);
      setClients(c || []);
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
    setForm({ clientId: clients[0]?.id || '', name: '', role: 'Loading', city: '', state: '', notes: '', active: true });
    setOpen(true);
  }

  function openEdit(loc) {
    setEditingId(loc.id);
    setModalError(null);
    setForm({
      clientId: loc.clientId || '',
      name: loc.name || '',
      role: loc.role || 'Loading',
      city: loc.city || '',
      state: loc.state || '',
      notes: loc.notes || '',
      active: Boolean(loc.active),
    });
    setOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setModalError(null);
    setSaving(true);
    try {
      const parsed = locationSchema.parse(form);
      if (editingId) {
        await locationsApi.update(editingId, parsed);
      } else {
        await locationsApi.create(parsed);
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
    if (!window.confirm('Delete this location?')) return;
    setError(null);
    try {
      await locationsApi.remove(id);
      await loadData();
    } catch (err) {
      setError(formatError(err, 'Delete failed'));
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <MapPin className="w-8 h-8 text-dark-accent animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <MapPin className="w-5 h-5 text-dark-accent" />
          <h1 className="text-xl font-display font-bold text-dark-text">Locations</h1>
        </div>
        <button type="button" onClick={openCreate} className="btn-primary">
          <Plus className="w-4 h-4" /> Add Location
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
                <th>Location Name</th>
                <th>Role</th>
                <th>City / State</th>
                <th>Active</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {locations.map((l) => (
                <tr key={l.id}>
                  <td className="font-medium">{l.clientName}</td>
                  <td>{l.name}</td>
                  <td>
                    <span className={`badge ${ROLE_COLORS[l.role] || 'badge-neutral'}`}>{l.role}</span>
                  </td>
                  <td className="text-dark-muted text-sm">
                    {[l.city, l.state].filter(Boolean).join(', ') || '—'}
                  </td>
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
              {locations.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center py-8 text-dark-muted">No locations found</td>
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
              <h2 className="text-lg font-bold text-dark-text mb-4">{editingId ? 'Edit Location' : 'New Location'}</h2>
              {modalError && (
                <div role="alert" className="mb-4 px-3 py-2 rounded-lg bg-dark-danger/10 border border-dark-danger/20 text-dark-danger text-sm flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}
              <form onSubmit={handleSave} className="space-y-4">
                <div>
                  <label className="form-label" htmlFor="loc-client">Client</label>
                  <select
                    id="loc-client"
                    className="input-field"
                    value={form.clientId}
                    onChange={(e) => setForm({ ...form, clientId: e.target.value })}
                    required
                  >
                    <option value="">Select client</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="form-label" htmlFor="loc-name">Location Name</label>
                  <input
                    id="loc-name"
                    className="input-field"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    required
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="form-label" htmlFor="loc-role">Role</label>
                    <select
                      id="loc-role"
                      className="input-field"
                      value={form.role}
                      onChange={(e) => setForm({ ...form, role: e.target.value })}
                    >
                      <option value="Loading">Loading</option>
                      <option value="Unloading">Unloading</option>
                      <option value="Both">Both</option>
                    </select>
                  </div>
                  <div>
                    <label className="form-label" htmlFor="loc-city">City</label>
                    <input id="loc-city" className="input-field" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
                  </div>
                  <div>
                    <label className="form-label" htmlFor="loc-state">State</label>
                    <input id="loc-state" className="input-field" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} />
                  </div>
                </div>
                <div>
                  <label className="form-label" htmlFor="loc-notes">Notes</label>
                  <textarea id="loc-notes" className="input-field" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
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
