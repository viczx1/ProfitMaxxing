async function req(path, options = {}) {
  const res = await fetch(`/api/planner${path}`, {
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options,
  });
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) {
    const detail = Array.isArray(data?.details)
      ? data.details.map((d) => (d.path ? `${d.path}: ${d.message}` : d.message)).join('; ')
      : null;
    throw new Error(detail || data?.error || `Request failed (${res.status})`);
  }
  return data;
}

export const plannerApi = {
  load: () => req(''),
  saveMaster: (payload) => req('/master', { method: 'PUT', body: JSON.stringify(payload) }),
  saveLanes: (lanes, autoCreateRoutes = true) =>
    req('/lanes', { method: 'PUT', body: JSON.stringify({ lanes, autoCreateRoutes }) }),
  saveRoutes: (routes) => req('/routes', { method: 'PUT', body: JSON.stringify({ routes }) }),
  saveScenario: (code, scenario) =>
    req(`/scenarios/${code}`, { method: 'PUT', body: JSON.stringify(scenario) }),
  copyScenario: (fromCode, toCode) =>
    req(`/scenarios/${toCode}/copy-from/${fromCode}`, { method: 'POST' }),
  resetSample: () => req('/reset-sample', { method: 'POST' }),
  importBackup: (data) => req('/import', { method: 'POST', body: JSON.stringify(data) }),
  exportUrl: '/api/planner/export',
};
