/**
 * SYNAPSE API client: the only file that talks to the backend.
 * Exposes window.Api. No dependencies.
 */
(function () {
  'use strict';

  const BASE = String((window.SYNAPSE_CONFIG && window.SYNAPSE_CONFIG.apiBase) || 'http://localhost:5000').replace(/\/+$/, '');
  const SESSION_KEY = 'SYNAPSE_AUTH_V1';

  class ApiError extends Error {
    constructor(message, status) {
      super(message);
      this.name = 'ApiError';
      this.status = status; // 0 = server unreachable
    }
  }

  // ---- session (JWT + public user info) ------------------------------------
  // localStorage is only a convenience here: if it is blocked or empty the user
  // simply signs in again.
  let session = null;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed.token === 'string' && parsed.user && typeof parsed.user._id === 'string') session = parsed;
  } catch (e) { session = null; }

  function setSession(token, user) {
    session = { token, user };
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch (e) { /* ignore */ }
  }
  function clearSession() {
    session = null;
    try { localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
  }

  // ---- low-level request ---------------------------------------------------
  function messageFrom(data, status) {
    if (data && Array.isArray(data.errors) && data.errors.length) {
      return data.errors.map((e) => (e.field ? `${e.field}: ${e.message}` : e.message)).join('; ');
    }
    if (data && typeof data.message === 'string') return data.message;
    return `Request failed (HTTP ${status})`;
  }

  async function request(method, path, body) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (session) headers.Authorization = `Bearer ${session.token}`;

    let res;
    try {
      res = await fetch(BASE + path, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
    } catch (e) {
      throw new ApiError(`Cannot reach the server at ${BASE}. Is the backend running (and is this page's origin in its CORS_ORIGIN)?`, 0);
    }

    let data = null;
    try { data = await res.json(); } catch (e) { /* empty or non-JSON body */ }

    if (!res.ok) {
      // A 401 on an authenticated call means the token expired or was revoked.
      if (res.status === 401 && session && !path.startsWith('/api/auth/login') && !path.startsWith('/api/auth/register')) {
        clearSession();
        if (typeof api.onSessionExpired === 'function') api.onSessionExpired();
      }
      throw new ApiError(messageFrom(data, res.status), res.status);
    }
    return data;
  }

  // ---- public API ----------------------------------------------------------
  const api = {
    base: BASE,
    ApiError,
    onSessionExpired: null,

    hasSession: () => !!session,
    user: () => (session ? session.user : null),
    clearSession,

    async register({ fullName, email, password, risk_preference }) {
      const body = { fullName, email, password };
      if (risk_preference) body.risk_preference = risk_preference;
      const data = await request('POST', '/api/auth/register', body);
      const { token, ...user } = data;
      setSession(token, user);
      return user;
    },

    async login({ email, password }) {
      const data = await request('POST', '/api/auth/login', { email, password });
      const { token, ...user } = data;
      setSession(token, user);
      return user;
    },

    // Confirms the stored token is still valid and refreshes the user info.
    async me() {
      const user = await request('GET', '/api/auth/me');
      if (session) setSession(session.token, user);
      return user;
    },

    // All of the user's transactions, newest first (follows the pagination).
    async getAllTransactions() {
      const all = [];
      for (let page = 1; page <= 100; page++) {
        const res = await request('GET', `/api/transactions?page=${page}&limit=200`);
        all.push(...res.data);
        if (page >= res.pages) break;
      }
      return all;
    },

    getPortfolio: () => request('GET', '/api/portfolio'),

    addTransaction: (tx) => request('POST', '/api/transactions', tx),
    deleteTransaction: (id) => request('DELETE', `/api/transactions/${encodeURIComponent(id)}`)
  };

  window.Api = api;
})();
