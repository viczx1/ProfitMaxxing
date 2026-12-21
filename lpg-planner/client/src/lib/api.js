const BASE = '/api';

export function formatError(err, fallback = 'Something went wrong') {
  if (!err) return fallback;
  if (Array.isArray(err.issues) && err.issues.length > 0) {
    return err.issues.map((i) => (i.path?.length ? `${i.path.join('.')}: ${i.message}` : i.message)).join('; ');
  }
  if (Array.isArray(err.data?.details) && err.data.details.length > 0) {
    return err.data.details.map((d) => (d.path ? `${d.path}: ${d.message}` : d.message)).join('; ');
  }
  if (typeof err.data?.error === 'string') return err.data.error;
  if (typeof err.message === 'string' && err.message.trim()) return err.message;
  return fallback;
}

async function request(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...options.headers };
  const res = await fetch(`${BASE}${path}`, {
    credentials: 'include',
    headers,
    ...options,
  });
  const contentType = res.headers.get('content-type') || '';
  const body = contentType.includes('application/json')
    ? await res.json()
    : await res.text();
  if (!res.ok) {
    const detailMsg = Array.isArray(body?.details) && body.details.length > 0
      ? body.details.map((d) => (d.path ? `${d.path}: ${d.message}` : d.message)).join('; ')
      : null;
    const message = detailMsg || (typeof body === 'object' ? body?.error : body) || `Request failed (${res.status})`;
    const err = new Error(message);
    err.status = res.status;
    err.data = body;
    throw err;
  }
  return body;
}

export const api = {
  get: (path) => request(path),
  post: (path, body) => request(path, { method: 'POST', body: JSON.stringify(body) }),
  patch: (path, body) => request(path, { method: 'PATCH', body: JSON.stringify(body) }),
  del: (path) => request(path, { method: 'DELETE' }),
};

export const authApi = {
  register: (data) => api.post('/auth/register', data),
  login: (data) => api.post('/auth/login', data),
  logout: () => api.post('/auth/logout'),
  me: () => api.get('/auth/me'),
  refresh: () => api.post('/auth/refresh'),
};

export const usersApi = {
  list: () => api.get('/users'),
  get: (id) => api.get(`/users/${id}`),
  update: (id, data) => api.patch(`/users/${id}`, data),
  remove: (id) => api.del(`/users/${id}`),
};

export const settingsApi = {
  get: () => api.get('/settings'),
  update: (data) => api.patch('/settings', data),
};

export const clientsApi = {
  list: () => api.get('/clients'),
  create: (data) => api.post('/clients', data),
  update: (id, data) => api.patch(`/clients/${id}`, data),
  remove: (id) => api.del(`/clients/${id}`),
};

export const locationsApi = {
  list: () => api.get('/locations'),
  create: (data) => api.post('/locations', data),
  update: (id, data) => api.patch(`/locations/${id}`, data),
  remove: (id) => api.del(`/locations/${id}`),
};

export const billingLanesApi = {
  list: () => api.get('/billing-lanes'),
  create: (data) => api.post('/billing-lanes', data),
  update: (id, data) => api.patch(`/billing-lanes/${id}`, data),
  remove: (id) => api.del(`/billing-lanes/${id}`),
};

export const routesApi = {
  list: () => api.get('/routes'),
  create: (data) => api.post('/routes', data),
  update: (id, data) => api.patch(`/routes/${id}`, data),
  remove: (id) => api.del(`/routes/${id}`),
};

export const plansApi = {
  list: () => api.get('/plans'),
  get: (id) => api.get(`/plans/${id}`),
  create: (data) => api.post('/plans', data),
  update: (id, data) => api.patch(`/plans/${id}`, data),
  remove: (id) => api.del(`/plans/${id}`),
  replaceLegs: (id, legs) => api.post(`/plans/${id}/legs`, { legs }),
  compare: () => api.get('/plans/compare/all'),
};

export const calculationsApi = {
  recalculate: (data) => api.post('/calculations/recalculate', data),
};

export const auditApi = {
  list: (params) => {
    const qs = new URLSearchParams(params).toString();
    return api.get(`/audit?${qs}`);
  },
};
