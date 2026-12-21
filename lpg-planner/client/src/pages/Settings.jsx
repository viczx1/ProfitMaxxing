import { useState, useEffect, useCallback } from 'react';
import { settingsApi, formatError } from '../lib/api';
import { settingsSchema } from '../lib/validations';
import { useSocket, SOCKET_EVENTS } from '../context/SocketContext';
import { Settings as SettingsIcon, Save, RefreshCw, AlertTriangle } from 'lucide-react';

export default function Settings() {
  const { socket } = useSocket();
  const [form, setForm] = useState({
    dieselPrice: '',
    loadedMileage: '',
    emptyMileage: '',
    monthlySalary: '',
    salaryDivisor: '',
    defaultCapacity: '',
    bonusRate: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);

  const applySettings = useCallback((s) => {
    if (!s) return;
    setForm({
      dieselPrice: s.dieselPrice ?? '',
      loadedMileage: s.loadedMileage ?? '',
      emptyMileage: s.emptyMileage ?? '',
      monthlySalary: s.monthlySalary ?? '',
      salaryDivisor: s.salaryDivisor ?? '',
      defaultCapacity: s.defaultCapacity ?? '',
      bonusRate: s.bonusRate ?? '',
    });
  }, []);

  useEffect(() => {
    settingsApi.get()
      .then(applySettings)
      .catch((err) => setError(formatError(err, 'Failed to load settings')))
      .finally(() => setLoading(false));
  }, [applySettings]);

  useEffect(() => {
    if (!socket) return;
    const handleUpdated = (payload) => {
      const s = payload?.data;
      if (!s) return;
      applySettings({
        dieselPrice: s.dieselPrice ?? s.diesel_price,
        loadedMileage: s.loadedMileage ?? s.loaded_mileage,
        emptyMileage: s.emptyMileage ?? s.empty_mileage,
        monthlySalary: s.monthlySalary ?? s.monthly_salary,
        salaryDivisor: s.salaryDivisor ?? s.salary_divisor,
        defaultCapacity: s.defaultCapacity ?? s.default_capacity,
        bonusRate: s.bonusRate ?? s.bonus_rate,
      });
    };
    socket.on(SOCKET_EVENTS.SETTINGS_UPDATED, handleUpdated);
    return () => socket.off(SOCKET_EVENTS.SETTINGS_UPDATED, handleUpdated);
  }, [socket, applySettings]);

  function handleChange(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setMessage(null);
    setError(null);
  }

  async function handleSave(e) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSaving(true);
    try {
      const parsed = settingsSchema.parse(form);
      const updated = await settingsApi.update(parsed);
      applySettings(updated);
      setMessage('Settings saved successfully. All connected screens update live.');
      setTimeout(() => setMessage(null), 4000);
    } catch (err) {
      setError(formatError(err, 'Save failed'));
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <RefreshCw className="w-8 h-8 text-dark-accent animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <SettingsIcon className="w-5 h-5 text-dark-accent" />
        <h1 className="text-xl font-display font-bold text-dark-text">Organization Settings</h1>
      </div>

      <p className="text-dark-muted text-sm">
        These values apply to every plan and are broadcast live to all users when changed.
      </p>

      {error && (
        <div role="alert" className="px-3 py-2 rounded-lg bg-dark-danger/10 border border-dark-danger/20 text-dark-danger text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {message && (
        <div role="status" className="px-3 py-2 rounded-lg bg-dark-success/10 border border-dark-success/20 text-dark-success text-sm">
          {message}
        </div>
      )}

      <form onSubmit={handleSave} className="glass-panel p-5 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          <SettingField
            label="Diesel Price (₹/L)"
            name="dieselPrice"
            value={form.dieselPrice}
            onChange={(v) => handleChange('dieselPrice', v)}
            hint="Cost of diesel per litre"
            min="0"
          />
          <SettingField
            label="Loaded Mileage (km/L)"
            name="loadedMileage"
            value={form.loadedMileage}
            onChange={(v) => handleChange('loadedMileage', v)}
            hint="Distance per litre when loaded (> 0)"
            min="0.01"
          />
          <SettingField
            label="Empty Mileage (km/L)"
            name="emptyMileage"
            value={form.emptyMileage}
            onChange={(v) => handleChange('emptyMileage', v)}
            hint="Distance per litre when empty (> 0)"
            min="0.01"
          />
          <SettingField
            label="Bonus Rate (₹/KM)"
            name="bonusRate"
            value={form.bonusRate}
            onChange={(v) => handleChange('bonusRate', v)}
            hint="Driver bonus per loaded billing KM"
            min="0"
          />
          <SettingField
            label="Monthly Salary (₹)"
            name="monthlySalary"
            value={form.monthlySalary}
            onChange={(v) => handleChange('monthlySalary', v)}
            hint="Driver monthly salary"
            min="0"
          />
          <SettingField
            label="Salary Divisor (days)"
            name="salaryDivisor"
            value={form.salaryDivisor}
            onChange={(v) => handleChange('salaryDivisor', v)}
            hint="Days used to prorate monthly salary (> 0)"
            min="1"
          />
          <SettingField
            label="Default Capacity (MT)"
            name="defaultCapacity"
            value={form.defaultCapacity}
            onChange={(v) => handleChange('defaultCapacity', v)}
            hint="Default tanker capacity for new plans (> 0)"
            min="0.1"
          />
        </div>

        <div className="pt-4 flex justify-end">
          <button type="submit" disabled={saving} className="btn-primary">
            <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}

function SettingField({ label, name, value, onChange, hint, min = '0' }) {
  return (
    <div className="space-y-1.5">
      <label className="form-label" htmlFor={`setting-${name}`}>{label}</label>
      <input
        id={`setting-${name}`}
        name={name}
        className="input-field font-mono"
        type="number"
        step="any"
        min={min}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required
      />
      <p className="form-hint">{hint}</p>
    </div>
  );
}
