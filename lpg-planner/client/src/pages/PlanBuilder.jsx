import { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { useSocket, SOCKET_EVENTS } from '../context/SocketContext';
import {
  plansApi, settingsApi, routesApi, formatError,
} from '../lib/api';
import { planSchema, legSchema } from '../lib/validations';
import { calculatePlan, formatINR, formatKM, formatNumber } from '../lib/calculationHelpers';
import {
  Plus, Trash2, Save, Loader2, ArrowLeft, Copy, AlertTriangle,
} from 'lucide-react';

const INITIAL_LEG = {
  seq: 0,
  routeId: null,
  movementType: 'Loaded',
  fromLocation: '',
  toLocation: '',
  via: '',
  days: 0,
  actualKm: 0,
  billingKm: 0,
  billingMethod: 'KM-based',
  rate: 0,
  flatFreight: 0,
  toll: 0,
  misc: 0,
};

export default function PlanBuilder() {
  const navigate = useNavigate();
  const { id } = useParams();
  const { socket } = useSocket();
  const isEdit = Boolean(id);

  const [plan, setPlan] = useState({
    name: '',
    truckCapacity: 18,
    planDurationDays: 1,
    status: 'draft',
    legs: [{ ...INITIAL_LEG, seq: 0 }],
  });
  const [settings, setSettings] = useState(null);
  const [routes, setRoutes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const loadMasterData = useCallback(async () => {
    const [s, r] = await Promise.all([settingsApi.get(), routesApi.list()]);
    setSettings(s);
    setRoutes(r || []);
    return s;
  }, []);

  const loadPlan = useCallback(async (planId) => {
    const data = await plansApi.get(planId);
    const p = data.plan;
    if (data.settings) setSettings(data.settings);
    setPlan({
      name: p.name || '',
      truckCapacity: Number(p.truckCapacity ?? 18),
      planDurationDays: Number(p.planDurationDays ?? 1),
      status: p.status || 'draft',
      legs: (p.legs && p.legs.length > 0)
        ? p.legs.map((leg, i) => ({
            seq: i,
            routeId: leg.routeId || null,
            movementType: leg.movementType || 'Loaded',
            fromLocation: leg.fromLocation || '',
            toLocation: leg.toLocation || '',
            via: leg.via || '',
            days: Number(leg.days ?? 0),
            actualKm: Number(leg.actualKm ?? 0),
            billingKm: Number(leg.billingKm ?? 0),
            billingMethod: leg.movementType === 'Empty' ? null : (leg.billingMethod || 'KM-based'),
            rate: Number(leg.rate ?? 0),
            flatFreight: Number(leg.flatFreight ?? 0),
            toll: Number(leg.toll ?? 0),
            misc: Number(leg.misc ?? 0),
          }))
        : [{ ...INITIAL_LEG, seq: 0 }],
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const s = await loadMasterData();
        if (cancelled) return;
        if (id) {
          await loadPlan(id);
        } else {
          setPlan({
            name: '',
            truckCapacity: Number(s?.defaultCapacity ?? 18),
            planDurationDays: 1,
            status: 'draft',
            legs: [{ ...INITIAL_LEG, seq: 0 }],
          });
        }
      } catch (err) {
        if (!cancelled) setError(formatError(err, 'Failed to load plan data'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [id, loadMasterData, loadPlan]);

  useEffect(() => {
    if (!socket) return;
    const handleSettings = (payload) => {
      const s = payload?.data;
      if (s) setSettings(s);
    };
    const handleMaster = () => {
      routesApi.list().then((r) => setRoutes(r || [])).catch(() => {});
    };
    socket.on(SOCKET_EVENTS.SETTINGS_UPDATED, handleSettings);
    socket.on(SOCKET_EVENTS.MASTER_DATA_CHANGED, handleMaster);
    return () => {
      socket.off(SOCKET_EVENTS.SETTINGS_UPDATED, handleSettings);
      socket.off(SOCKET_EVENTS.MASTER_DATA_CHANGED, handleMaster);
    };
  }, [socket]);

  const calculation = useMemo(() => {
    const s = settings || {
      dieselPrice: 100,
      loadedMileage: 3.5,
      emptyMileage: 3.5,
      monthlySalary: 30000,
      salaryDivisor: 30,
      bonusRate: 3,
    };
    return calculatePlan(plan.legs, s, plan.truckCapacity, plan.planDurationDays);
  }, [plan.legs, plan.truckCapacity, plan.planDurationDays, settings]);

  const { legs: calculatedLegs, summary } = calculation;

  function handlePlanChange(key, value) {
    setPlan((prev) => ({ ...prev, [key]: value }));
    setError(null);
  }

  function handleLegChange(index, key, value) {
    setPlan((prev) => {
      const newLegs = [...prev.legs];
      const updated = { ...newLegs[index], [key]: value };
      if (key === 'movementType' && value === 'Empty') {
        updated.billingKm = 0;
        updated.billingMethod = null;
        updated.rate = 0;
        updated.flatFreight = 0;
      } else if (key === 'movementType' && value === 'Loaded' && !updated.billingMethod) {
        updated.billingMethod = 'KM-based';
      }
      newLegs[index] = updated;
      return { ...prev, legs: newLegs };
    });
    setError(null);
  }

  function addLeg() {
    setPlan((prev) => ({
      ...prev,
      legs: [...prev.legs, { ...INITIAL_LEG, seq: prev.legs.length }],
    }));
  }

  function removeLeg(index) {
    if (plan.legs.length <= 1) {
      setError('A plan needs at least one leg');
      return;
    }
    setPlan((prev) => ({
      ...prev,
      legs: prev.legs.filter((_, i) => i !== index).map((leg, i) => ({ ...leg, seq: i })),
    }));
  }

  function duplicateLeg(index) {
    setPlan((prev) => {
      const newLegs = [...prev.legs];
      newLegs.splice(index + 1, 0, { ...newLegs[index] });
      return { ...prev, legs: newLegs.map((l, i) => ({ ...l, seq: i })) };
    });
  }

  function selectRouteForLeg(index, routeId) {
    if (!routeId) {
      handleLegChange(index, 'routeId', null);
      return;
    }
    const route = routes.find((r) => r.id === routeId);
    if (!route) return;
    setPlan((prev) => {
      const newLegs = [...prev.legs];
      const isEmpty = route.movementType === 'Empty';
      newLegs[index] = {
        ...newLegs[index],
        routeId: route.id,
        movementType: route.movementType,
        fromLocation: route.fromLocation || '',
        toLocation: route.toLocation || '',
        via: route.via || '',
        actualKm: Number(route.actualKm ?? 0),
        billingKm: isEmpty ? 0 : Number(route.billingKm ?? route.laneBillingKm ?? 0),
        billingMethod: isEmpty ? null : (route.laneBillingMethod || 'KM-based'),
        rate: isEmpty ? 0 : Number(route.ratePerMtKm ?? 0),
        flatFreight: isEmpty ? 0 : Number(route.flatFreight ?? 0),
        toll: Number(route.toll ?? 0),
        misc: Number(route.misc ?? 0),
      };
      return { ...prev, legs: newLegs };
    });
    setError(null);
  }

  async function handleSave(e) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const parsedLegs = plan.legs.map((leg, i) => legSchema.parse({ ...leg, seq: i }));
      const parsedPlan = planSchema.parse({
        name: plan.name,
        truckCapacity: plan.truckCapacity,
        planDurationDays: plan.planDurationDays,
        legs: parsedLegs,
      });

      if (id) {
        await plansApi.update(id, {
          name: parsedPlan.name,
          truckCapacity: parsedPlan.truckCapacity,
          planDurationDays: parsedPlan.planDurationDays,
          status: plan.status,
        });
        await plansApi.replaceLegs(id, parsedPlan.legs);
      } else {
        await plansApi.create({
          name: parsedPlan.name,
          truckCapacity: parsedPlan.truckCapacity,
          planDurationDays: parsedPlan.planDurationDays,
          status: plan.status,
          legs: parsedPlan.legs,
        });
      }
      navigate('/plans');
    } catch (err) {
      setError(formatError(err, 'Save failed'));
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="w-8 h-8 text-dark-accent animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <Link to="/plans" className="btn-ghost px-3 py-2 text-sm">
            <ArrowLeft className="w-4 h-4" /> Back to plans
          </Link>
          <h1 className="text-xl font-display font-bold text-dark-text">
            {isEdit ? 'Edit Plan' : 'New Trip Plan'}
          </h1>
        </div>
      </div>

      {error && (
        <div role="alert" className="px-3 py-2 rounded-lg bg-dark-danger/10 border border-dark-danger/20 text-dark-danger text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-5">
        {/* Plan Header */}
        <div className="glass-panel p-5">
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            <div className="md:col-span-2">
              <label className="form-label" htmlFor="plan-name">Plan Name</label>
              <input
                id="plan-name"
                className="input-field"
                value={plan.name}
                onChange={(e) => handlePlanChange('name', e.target.value)}
                placeholder="e.g. Plan A - Month 1"
                required
              />
            </div>
            <div>
              <label className="form-label" htmlFor="plan-capacity">Truck Capacity (MT)</label>
              <input
                id="plan-capacity"
                className="input-field font-mono"
                type="number"
                step="any"
                min="0.01"
                value={plan.truckCapacity}
                onChange={(e) => handlePlanChange('truckCapacity', e.target.value)}
                required
              />
            </div>
            <div>
              <label className="form-label" htmlFor="plan-days">Plan Duration (Days)</label>
              <input
                id="plan-days"
                className="input-field font-mono"
                type="number"
                step="any"
                min="0.01"
                value={plan.planDurationDays}
                onChange={(e) => handlePlanChange('planDurationDays', e.target.value)}
                required
              />
            </div>
            <div className="flex items-end">
              <button type="submit" disabled={saving} className="btn-primary w-full">
                <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Plan'}
              </button>
            </div>
          </div>
        </div>

        {/* Settings Info */}
        {settings && (
          <div className="glass-panel p-4 border-l-4 border-dark-accent">
            <p className="text-xs text-dark-muted mb-2">Scenario parameters (from Settings):</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 text-xs">
              <div className="bg-dark-bg/40 p-2 rounded">
                <div className="text-dark-muted">Diesel Price</div>
                <div className="font-mono text-dark-text">₹{settings.dieselPrice}/L</div>
              </div>
              <div className="bg-dark-bg/40 p-2 rounded">
                <div className="text-dark-muted">Loaded Mileage</div>
                <div className="font-mono text-dark-text">{settings.loadedMileage} km/L</div>
              </div>
              <div className="bg-dark-bg/40 p-2 rounded">
                <div className="text-dark-muted">Empty Mileage</div>
                <div className="font-mono text-dark-text">{settings.emptyMileage} km/L</div>
              </div>
              <div className="bg-dark-bg/40 p-2 rounded">
                <div className="text-dark-muted">Bonus Rate</div>
                <div className="font-mono text-dark-text">₹{settings.bonusRate}/KM</div>
              </div>
              <div className="bg-dark-bg/40 p-2 rounded">
                <div className="text-dark-muted">Monthly Salary</div>
                <div className="font-mono text-dark-text">₹{settings.monthlySalary}</div>
              </div>
              <div className="bg-dark-bg/40 p-2 rounded">
                <div className="text-dark-muted">Salary Divisor</div>
                <div className="font-mono text-dark-text">{settings.salaryDivisor} days</div>
              </div>
            </div>
          </div>
        )}

        {/* Legs Cards */}
        <div className="glass-panel p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-dark-text uppercase tracking-wider">
              Trip Legs ({plan.legs.length})
            </h2>
            <button
              type="button"
              onClick={addLeg}
              className="btn-ghost text-sm text-dark-accent hover:text-dark-accentHover py-1.5 px-3"
            >
              <Plus className="w-4 h-4" /> Add Leg
            </button>
          </div>

          <div className="space-y-4">
            {plan.legs.map((leg, index) => {
              const calc = calculatedLegs[index] || {};
              const isEmpty = leg.movementType === 'Empty';
              return (
                <div key={index} className="p-4 rounded-xl bg-dark-bg/40 border border-dark-border space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="badge badge-neutral font-mono">Leg {index + 1}</span>
                      <span className={`badge ${isEmpty ? 'badge-warning' : 'badge-success'}`}>
                        {leg.movementType}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => duplicateLeg(index)}
                        className="btn-ghost p-1.5 text-xs"
                        title="Duplicate leg"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      {plan.legs.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeLeg(index)}
                          className="btn-danger p-1.5 text-xs"
                          title="Remove leg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                    <div className="md:col-span-2">
                      <label className="text-xs text-dark-muted block mb-1">Preset Route (optional)</label>
                      <select
                        className="input-field py-2 text-sm"
                        value={leg.routeId || ''}
                        onChange={(e) => selectRouteForLeg(index, e.target.value)}
                      >
                        <option value="">Manual entry</option>
                        {routes.map((r) => (
                          <option key={r.id} value={r.id}>
                            [{r.movementType}] {r.fromLocation} → {r.toLocation}{r.via ? ` via ${r.via}` : ''} ({r.actualKm} km)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs text-dark-muted block mb-1">Movement Type</label>
                      <select
                        className="input-field py-2 text-sm"
                        value={leg.movementType}
                        onChange={(e) => handleLegChange(index, 'movementType', e.target.value)}
                      >
                        <option value="Loaded">Loaded</option>
                        <option value="Empty">Empty</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs text-dark-muted block mb-1">Days</label>
                      <input
                        className="input-field py-2 text-sm font-mono"
                        type="number"
                        step="any"
                        min="0"
                        value={leg.days}
                        onChange={(e) => handleLegChange(index, 'days', e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="text-xs text-dark-muted block mb-1">From Location</label>
                      <input
                        className="input-field py-2 text-sm"
                        placeholder="e.g. Refinery Plant"
                        value={leg.fromLocation}
                        onChange={(e) => handleLegChange(index, 'fromLocation', e.target.value)}
                        required
                      />
                    </div>
                    <div>
                      <label className="text-xs text-dark-muted block mb-1">To Location</label>
                      <input
                        className="input-field py-2 text-sm"
                        placeholder="e.g. Bottling Depot"
                        value={leg.toLocation}
                        onChange={(e) => handleLegChange(index, 'toLocation', e.target.value)}
                        required
                      />
                    </div>
                    <div>
                      <label className="text-xs text-dark-muted block mb-1">Via</label>
                      <input
                        className="input-field py-2 text-sm"
                        placeholder="Optional highway / note"
                        value={leg.via}
                        onChange={(e) => handleLegChange(index, 'via', e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
                    <div>
                      <label className="text-xs text-dark-muted block mb-1">Actual KM</label>
                      <input
                        className="input-field py-2 text-sm font-mono"
                        type="number"
                        step="any"
                        min="0"
                        value={leg.actualKm}
                        onChange={(e) => handleLegChange(index, 'actualKm', e.target.value)}
                        required
                      />
                    </div>
                    <div>
                      <label className="text-xs text-dark-muted block mb-1">Billing KM</label>
                      <input
                        className="input-field py-2 text-sm font-mono"
                        type="number"
                        step="any"
                        min="0"
                        value={isEmpty ? 0 : leg.billingKm}
                        disabled={isEmpty}
                        onChange={(e) => handleLegChange(index, 'billingKm', e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="text-xs text-dark-muted block mb-1">Billing Method</label>
                      <select
                        className="input-field py-2 text-sm"
                        value={isEmpty ? '' : (leg.billingMethod || 'KM-based')}
                        disabled={isEmpty}
                        onChange={(e) => handleLegChange(index, 'billingMethod', e.target.value)}
                      >
                        {isEmpty && <option value="">N/A</option>}
                        <option value="KM-based">KM-based</option>
                        <option value="Flat rate">Flat rate</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs text-dark-muted block mb-1">
                        {leg.billingMethod === 'Flat rate' ? 'Flat Freight (₹)' : 'Rate (₹/MT-KM)'}
                      </label>
                      {leg.billingMethod === 'Flat rate' && !isEmpty ? (
                        <input
                          className="input-field py-2 text-sm font-mono"
                          type="number"
                          step="any"
                          min="0"
                          value={leg.flatFreight}
                          onChange={(e) => handleLegChange(index, 'flatFreight', e.target.value)}
                        />
                      ) : (
                        <input
                          className="input-field py-2 text-sm font-mono"
                          type="number"
                          step="any"
                          min="0"
                          value={isEmpty ? 0 : leg.rate}
                          disabled={isEmpty}
                          onChange={(e) => handleLegChange(index, 'rate', e.target.value)}
                        />
                      )}
                    </div>
                    <div>
                      <label className="text-xs text-dark-muted block mb-1">Toll (₹)</label>
                      <input
                        className="input-field py-2 text-sm font-mono"
                        type="number"
                        step="any"
                        min="0"
                        value={leg.toll}
                        onChange={(e) => handleLegChange(index, 'toll', e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="text-xs text-dark-muted block mb-1">Misc (₹)</label>
                      <input
                        className="input-field py-2 text-sm font-mono"
                        type="number"
                        step="any"
                        min="0"
                        value={leg.misc}
                        onChange={(e) => handleLegChange(index, 'misc', e.target.value)}
                      />
                    </div>
                  </div>

                  {/* Per-leg live calculation strip */}
                  <div className="flex flex-wrap gap-4 pt-2 border-t border-dark-border/60 text-xs">
                    <span className="text-dark-muted">
                      Revenue: <strong className="font-mono text-dark-success">{formatINR(calc.freightRevenue)}</strong>
                    </span>
                    <span className="text-dark-muted">
                      Diesel: <strong className="font-mono text-dark-text">{formatNumber(calc.dieselLitres, 2)} L ({formatINR(calc.dieselCost)})</strong>
                    </span>
                    <span className="text-dark-muted">
                      Bonus: <strong className="font-mono text-dark-text">{formatINR(calc.driverBonus)}</strong>
                    </span>
                    <span className="text-dark-muted">
                      Leg Expense: <strong className="font-mono text-dark-danger">{formatINR(calc.routeExpense)}</strong>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Summary */}
        <div className="glass-panel p-5">
          <h2 className="text-sm font-semibold text-dark-text mb-4 uppercase tracking-wider">Live Calculation Summary</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <SummaryStat label="Freight Revenue" value={formatINR(summary.freightRevenue)} className="text-dark-success" />
            <SummaryStat label="Total Expenses" value={formatINR(summary.totalExpenses)} className="text-dark-danger" />
            <SummaryStat
              label="Net Contribution"
              value={formatINR(summary.netContribution)}
              className={summary.netContribution >= 0 ? 'text-dark-accent' : 'text-dark-danger'}
              highlight
            />
            <SummaryStat label="Contribution / Actual KM" value={formatINR(summary.contributionPerActualKm)} />
            <SummaryStat label="Diesel Expense" value={formatINR(summary.dieselExpense)} />
            <SummaryStat label="Toll + Misc" value={formatINR(summary.tollExpense + summary.miscExpense)} />
            <SummaryStat label="Driver Bonus" value={formatINR(summary.driverBonus)} />
            <SummaryStat label={`Salary Allocation (${summary.totalDays}d)`} value={formatINR(summary.salaryAllocation)} />
            <SummaryStat label="Loaded KM" value={formatKM(summary.loadedKm)} />
            <SummaryStat label="Empty KM" value={formatKM(summary.emptyKm)} />
            <SummaryStat label="Total Actual KM" value={formatKM(summary.totalActualKm)} />
            <SummaryStat label="Empty KM %" value={`${summary.emptyKmPct.toFixed(1)}%`} />
          </div>
        </div>
      </form>
    </div>
  );
}

function SummaryStat({ label, value, className = 'text-dark-text', highlight = false }) {
  return (
    <div className={`p-3 bg-dark-bg/40 rounded-lg border ${highlight ? 'border-dark-accent/40' : 'border-dark-border/50'}`}>
      <div className="text-xs text-dark-muted mb-1">{label}</div>
      <div className={`font-mono font-bold text-sm sm:text-base ${className}`}>{value}</div>
    </div>
  );
}
