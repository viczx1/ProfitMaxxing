import { useEffect, useState } from 'react';
import { auditApi, formatError } from '../lib/api';
import { FileText, AlertTriangle, RefreshCw } from 'lucide-react';

export default function Audit() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadLogs = async () => {
    setError(null);
    setLoading(true);
    try {
      const data = await auditApi.list({ limit: 100, offset: 0 });
      setLogs(data || []);
    } catch (err) {
      setError(formatError(err, 'Failed to load audit log'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <FileText className="w-8 h-8 text-dark-accent animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <FileText className="w-5 h-5 text-dark-accent" />
          <h1 className="text-xl font-display font-bold text-dark-text">Audit Log</h1>
        </div>
        <button type="button" onClick={loadLogs} className="btn-ghost p-2" title="Refresh">
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>
      <p className="text-dark-muted text-sm">
        Every create, update, and delete action is recorded with user, timestamp, and before/after values.
      </p>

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
                <th>Time</th>
                <th>User</th>
                <th>Action</th>
                <th>Table</th>
                <th>Record</th>
                <th>Changes</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => {
                const ts = log.createdAt ? new Date(log.createdAt.replace(' ', 'T') + (log.createdAt.includes('Z') ? '' : 'Z')) : null;
                const formattedTime = ts && !Number.isNaN(ts.getTime()) ? ts.toLocaleString() : (log.createdAt || '—');
                const changeObj = log.newValues ?? log.oldValues;
                const changeStr = changeObj
                  ? (typeof changeObj === 'string' ? changeObj : JSON.stringify(changeObj))
                  : '—';
                return (
                  <tr key={log.id}>
                    <td className="font-mono text-xs text-dark-muted whitespace-nowrap">{formattedTime}</td>
                    <td className="text-sm">{log.username || 'system'}</td>
                    <td>
                      <span
                        className={`badge ${
                          log.action === 'DELETE'
                            ? 'badge-danger'
                            : log.action === 'INSERT'
                            ? 'badge-success'
                            : 'badge-neutral'
                        }`}
                      >
                        {log.action}
                      </span>
                    </td>
                    <td className="font-mono text-xs text-dark-text">{log.tableName || '—'}</td>
                    <td className="font-mono text-xs text-dark-muted max-w-[140px] truncate" title={log.recordId || ''}>
                      {log.recordId || '—'}
                    </td>
                    <td className="text-xs text-dark-muted max-w-[300px] truncate" title={changeStr}>
                      {changeStr}
                    </td>
                  </tr>
                );
              })}
              {logs.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center py-8 text-dark-muted">No audit entries yet</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
