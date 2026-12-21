import { useState, useEffect, useCallback } from 'react';
import { clientsApi, formatError } from '../lib/api';
import { clientSchema } from '../lib/validations';
import { useSocket, SOCKET_EVENTS } from '../context/SocketContext';
import { motion, AnimatePresence } from 'framer-motion';
import { Building2, Plus, Trash2, Save, Edit2, Users, AlertTriangle } from 'lucide-react';

export default function Clients() {
  const { socket } = useSocket();
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ name: '', notes: '', active: true });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [modalError, setModalError] = useState(null);
  const [search, setSearch] = useState('');

  const loadClients = useCallback(async () => {
    setError(null);
    try {
      const data = await clientsApi.list();
      setClients(data || []);
    } catch (err) {
      setError(formatError(err, 'Failed to load clients'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadClients();
  }, [loadClients]);

  useEffect(() => {
    if (!socket) return;
    socket.on(SOCKET_EVENTS.MASTER_DATA_CHANGED, loadClients);
    return () => socket.off(SOCKET_EVENTS.MASTER_DATA_CHANGED, loadClients);
  }, [socket, loadClients]);

  function openCreate() {
    setEditingId(null);
    setModalError(null);
    setForm({ name: '', notes: '', active: true });
    setOpen(true);
  }

  function openEdit(client) {
    setEditingId(client.id);
    setModalError(null);
    setForm({ name: client.name || '', notes: client.notes || '', active: Boolean(client.active) });
    setOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setModalError(null);
    setSaving(true);
    try {
      const parsed = clientSchema.parse(form);
      if (editingId) {
        await clientsApi.update(editingId, parsed);
      } else {
        await clientsApi.create(parsed);
      }
      setOpen(false);
      await loadClients();
    } catch (err) {
      setModalError(formatError(err, 'Save failed'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id) {
    if (!window.confirm('Delete this client? Related locations and billing lanes will also be removed.')) return;
    setError(null);
    try {
      await clientsApi.remove(id);
      await loadClients();
    } catch (err) {
      setError(formatError(err, 'Delete failed'));
    }
  }

  const filtered = clients.filter((c) =>
    (c.name || '').toLowerCase().includes(search.toLowerCase())
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Users className="w-8 h-8 text-dark-accent animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Building2 className="w-5 h-5 text-dark-accent" />
          <h1 className="text-xl font-display font-bold text-dark-text">Clients</h1>
        </div>
        <button type="button" onClick={openCreate} className="btn-primary">
          <Plus className="w-4 h-4" /> Add Client
        </button>
      </div>

      {error && (
        <div role="alert" className="px-3 py-2 rounded-lg bg-dark-danger/10 border border-dark-danger/20 text-dark-danger text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="glass-panel p-4">
        <div className="flex gap-2 mb-4">
          <input
            className="input-field w-full max-w-xs"
            placeholder="Search clients..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="overflow-x-auto">
          <table className="data-table w-full">
            <thead>
              <tr>
                <th>Client Name</th>
                <th>Notes</th>
                <th>Active</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id}>
                  <td className="font-medium">{c.name}</td>
                  <td className="text-dark-muted text-sm">{c.notes || '—'}</td>
                  <td>
                    <span className={`badge ${c.active ? 'badge-success' : 'badge-neutral'}`}>
                      {c.active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td>
                    <div className="flex items-center gap-1.5">
                      <button type="button" onClick={() => openEdit(c)} className="btn-ghost p-1.5" title="Edit">
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => handleDelete(c.id)} className="btn-danger p-1.5" title="Delete">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={4} className="text-center py-8 text-dark-muted">No clients found</td>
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
              <h2 className="text-lg font-bold text-dark-text mb-4">{editingId ? 'Edit Client' : 'New Client'}</h2>
              {modalError && (
                <div role="alert" className="mb-4 px-3 py-2 rounded-lg bg-dark-danger/10 border border-dark-danger/20 text-dark-danger text-sm flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}
              <form onSubmit={handleSave} className="space-y-4">
                <div>
                  <label className="form-label" htmlFor="client-name">Client Name</label>
                  <input
                    id="client-name"
                    className="input-field"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="form-label" htmlFor="client-notes">Notes</label>
                  <textarea
                    id="client-notes"
                    className="input-field"
                    rows={3}
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  />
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
