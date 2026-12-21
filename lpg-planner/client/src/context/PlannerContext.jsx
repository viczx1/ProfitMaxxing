import { createContext, useContext, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { plannerApi } from '../lib/plannerApi';
import { computeScenario } from '../lib/plannerEngine';

const PlannerContext = createContext(null);

export function uid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export function PlannerProvider({ children }) {
  const [wb, setWb] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saveStatus, setSaveStatus] = useState('saved'); // 'saved' | 'saving' | 'error'
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('compare');
  const timersRef = useRef({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await plannerApi.load();
      setWb(data);
      setSaveStatus('saved');
    } catch (err) {
      setError(err.message || 'Failed to load planner');
      setSaveStatus('error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const scheduleSave = useCallback((key, fn, delay = 350) => {
    setSaveStatus('saving');
    setError(null);
    if (timersRef.current[key]) clearTimeout(timersRef.current[key]);
    timersRef.current[key] = setTimeout(async () => {
      try {
        await fn();
        setSaveStatus('saved');
      } catch (err) {
        console.error(`Save failed (${key}):`, err);
        setError(err.message || 'Save failed');
        setSaveStatus('error');
        // Keep UI strictly synchronized with SQLite if server rejected (e.g. 409 delete in-use point, 400 duplicate)
        try {
          const fresh = await plannerApi.load();
          setWb(fresh);
        } catch {}
      }
    }, delay);
  }, []);

  const updateMaster = useCallback((patch) => {
    setWb((prev) => {
      let nextLanes = prev.lanes;
      let nextRoutes = prev.routes;
      let nextScenarios = prev.scenarios;

      // 2-phase swap-safe Point renames (handles A <-> C and A -> B -> C)
      if (patch.points) {
        const renameMap = new Map();
        for (const p of patch.points) {
          const newName = String(p.name || '').trim();
          if (!newName) continue;
          const old = prev.points.find((o) => o.id === p.id);
          if (old && old.name.trim() && old.name.trim() !== newName) {
            renameMap.set(old.name.trim().toLowerCase(), newName);
          }
        }
        if (renameMap.size > 0) {
          const mapName = (val) => {
            const low = String(val || '').trim().toLowerCase();
            return renameMap.has(low) ? renameMap.get(low) : val;
          };
          nextLanes = prev.lanes.map((l) => ({
            ...l,
            loadingPoint: mapName(l.loadingPoint),
            unloadingPoint: mapName(l.unloadingPoint),
          }));
          nextRoutes = prev.routes.map((r) => ({
            ...r,
            fromPoint: mapName(r.fromPoint),
            toPoint: mapName(r.toPoint),
          }));
        }
      }

      // Swap-safe Truck Capacity migration + prune deleted capacities
      if (patch.truckTypes && patch.truckTypes.length > 0) {
        const renameMap = new Map();
        const capNumMap = new Map();
        for (const t of patch.truckTypes) {
          const old = prev.truckTypes.find((o) => o.id === t.id);
          if (old && Math.abs(Number(old.capacity) - Number(t.capacity)) > 1e-6) {
            renameMap.set(String(old.capacity), String(Number(t.capacity)));
            capNumMap.set(Number(old.capacity), Number(t.capacity));
          }
        }
        const validCaps = new Set(patch.truckTypes.map((t) => String(Number(t.capacity))));
        const fallbackCap = Number(patch.truckTypes[0].capacity);

        nextRoutes = nextRoutes.map((r) => {
          const nextTolls = {};
          for (const [k, v] of Object.entries(r.tolls || {})) {
            const target = renameMap.has(k) ? renameMap.get(k) : k;
            if (validCaps.has(target)) nextTolls[target] = v;
          }
          return { ...r, tolls: nextTolls };
        });

        nextScenarios = { ...prev.scenarios };
        for (const c of ['A', 'B', 'C']) {
          const sc = nextScenarios[c];
          let nextCap = Number(sc.truckCapacity);
          for (const [oldNum, newNum] of capNumMap.entries()) {
            if (Math.abs(nextCap - oldNum) < 1e-6) {
              nextCap = newNum;
              break;
            }
          }
          if (!validCaps.has(String(nextCap))) nextCap = fallbackCap;
          if (nextCap !== Number(sc.truckCapacity)) {
            nextScenarios[c] = { ...sc, truckCapacity: nextCap };
          }
        }
      }

      const next = {
        ...prev,
        settings: patch.settings ?? prev.settings,
        truckTypes: patch.truckTypes ?? prev.truckTypes,
        points: patch.points ?? prev.points,
        viaNames: patch.viaNames ?? prev.viaNames,
        lanes: nextLanes,
        routes: nextRoutes,
        scenarios: nextScenarios,
      };
      scheduleSave('master', () =>
        plannerApi.saveMaster({
          settings: next.settings,
          truckTypes: next.truckTypes,
          points: next.points,
          viaNames: next.viaNames,
        })
      );
      return next;
    });
  }, [scheduleSave]);

  const updateLanes = useCallback((nextLanes) => {
    setWb((prev) => {
      const laneMap = new Map(nextLanes.map((l) => [l.id, l]));
      const oldIds = new Set(prev.lanes.map((l) => l.id));
      const hasNewLane = nextLanes.some((ln) => !oldIds.has(ln.id));

      // Immediately sync existing linked routes & clear dangling laneId for deleted lanes
      const nextRoutes = prev.routes.map((r) => {
        if (r.movementType === 'Loaded' && r.laneId) {
          if (laneMap.has(r.laneId)) {
            const ln = laneMap.get(r.laneId);
            return { ...r, fromPoint: ln.loadingPoint, toPoint: ln.unloadingPoint };
          }
          return { ...r, laneId: null };
        }
        return r;
      });

      scheduleSave('lanes', async () => {
        const fresh = await plannerApi.saveLanes(nextLanes, hasNewLane);
        if (hasNewLane && fresh?.routes) {
          // Only pull in newly auto-created standard routes so in-progress route edits stay intact
          setWb((curr) => {
            if (!curr) return curr;
            const existingIds = new Set(curr.routes.map((r) => r.id));
            const added = fresh.routes.filter((r) => !existingIds.has(r.id));
            return added.length > 0 ? { ...curr, routes: [...curr.routes, ...added] } : curr;
          });
        }
      });

      return { ...prev, lanes: nextLanes, routes: nextRoutes };
    });
  }, [scheduleSave]);

  const updateRoutes = useCallback((nextRoutes) => {
    setWb((prev) => {
      const routeIds = new Set(nextRoutes.map((r) => r.id));
      const nextScenarios = { ...prev.scenarios };
      for (const c of ['A', 'B', 'C']) {
        const sc = prev.scenarios[c];
        if (sc.legs.some((l) => l.routeId && !routeIds.has(l.routeId))) {
          nextScenarios[c] = {
            ...sc,
            legs: sc.legs.map((l) => (l.routeId && !routeIds.has(l.routeId) ? { ...l, routeId: null } : l)),
          };
        }
      }
      scheduleSave('routes', () => plannerApi.saveRoutes(nextRoutes));
      return { ...prev, routes: nextRoutes, scenarios: nextScenarios };
    });
  }, [scheduleSave]);

  const updateScenario = useCallback((code, updater) => {
    setWb((prev) => {
      const current = prev.scenarios[code];
      const nextSc = typeof updater === 'function' ? updater(current) : updater;
      const next = {
        ...prev,
        scenarios: { ...prev.scenarios, [code]: nextSc },
      };
      scheduleSave(`scenario-${code}`, () => plannerApi.saveScenario(code, nextSc));
      return next;
    });
  }, [scheduleSave]);

  const copyScenario = useCallback(async (fromCode, toCode) => {
    setSaveStatus('saving');
    setError(null);
    try {
      const fresh = await plannerApi.copyScenario(fromCode, toCode);
      setWb(fresh);
      setSaveStatus('saved');
    } catch (err) {
      setError(err.message || 'Copy failed');
      setSaveStatus('error');
    }
  }, []);

  const resetSample = useCallback(async () => {
    setSaveStatus('saving');
    setError(null);
    try {
      const fresh = await plannerApi.resetSample();
      setWb(fresh);
      setSaveStatus('saved');
    } catch (err) {
      setError(err.message || 'Reset failed');
      setSaveStatus('error');
    }
  }, []);

  const importBackup = useCallback(async (jsonObj) => {
    setSaveStatus('saving');
    setError(null);
    try {
      const fresh = await plannerApi.importBackup(jsonObj);
      setWb(fresh);
      setSaveStatus('saved');
    } catch (err) {
      setError(err.message || 'Import failed');
      setSaveStatus('error');
      throw err;
    }
  }, []);

  const flushAll = useCallback(async () => {
    Object.values(timersRef.current).forEach(clearTimeout);
    timersRef.current = {};
    if (!wb) return;
    setSaveStatus('saving');
    setError(null);
    try {
      await plannerApi.saveMaster({
        settings: wb.settings,
        truckTypes: wb.truckTypes,
        points: wb.points,
        viaNames: wb.viaNames,
      });
      await plannerApi.saveLanes(wb.lanes, false);
      await plannerApi.saveRoutes(wb.routes);
      for (const c of ['A', 'B', 'C']) {
        await plannerApi.saveScenario(c, wb.scenarios[c]);
      }
      setSaveStatus('saved');
    } catch (err) {
      setError(err.message || 'Save failed');
      setSaveStatus('error');
    }
  }, [wb]);

  const computed = useMemo(() => {
    if (!wb) return null;
    return {
      A: computeScenario(wb.scenarios.A, wb),
      B: computeScenario(wb.scenarios.B, wb),
      C: computeScenario(wb.scenarios.C, wb),
    };
  }, [wb]);

  return (
    <PlannerContext.Provider
      value={{
        wb,
        computed,
        loading,
        saveStatus,
        error,
        setError,
        activeTab,
        setActiveTab,
        updateMaster,
        updateLanes,
        updateRoutes,
        updateScenario,
        copyScenario,
        resetSample,
        importBackup,
        flushAll,
        reload: load,
      }}
    >
      {children}
    </PlannerContext.Provider>
  );
}

export function usePlanner() {
  const ctx = useContext(PlannerContext);
  if (!ctx) throw new Error('usePlanner must be used within PlannerProvider');
  return ctx;
}
