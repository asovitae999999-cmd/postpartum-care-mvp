(function initApiModule(global) {
  function resolveApiBaseUrl() {
    if (global.API_BASE_URL) {
      return global.API_BASE_URL.replace(/\/$/, '');
    }
    if (global.location && global.location.protocol.startsWith('http')) {
      return `${global.location.origin}/api`;
    }
    return 'http://localhost:3000/api';
  }

  const API_BASE = resolveApiBaseUrl();

  function tokenKey(role) {
    return `postpartum_mvp_token_${role}`;
  }

  function userKey(role) {
    return `postpartum_mvp_user_${role}`;
  }

  function getAuth(role) {
    const token = global.sessionStorage.getItem(tokenKey(role));
    const rawUser = global.sessionStorage.getItem(userKey(role));
    let user = null;
    if (rawUser) {
      try {
        user = JSON.parse(rawUser);
      } catch (_e) {
        user = null;
      }
    }
    return { token, user };
  }

  function setAuth(role, token, user) {
    global.sessionStorage.setItem(tokenKey(role), token);
    global.sessionStorage.setItem(userKey(role), JSON.stringify(user));
  }

  function clearAuth(role) {
    global.sessionStorage.removeItem(tokenKey(role));
    global.sessionStorage.removeItem(userKey(role));
  }

  async function apiRequest(path, options = {}) {
    const { method = 'GET', body, token, responseType = 'json' } = options;
    const headers = {};
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    const res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    if (!res.ok) {
      let payload = null;
      try {
        payload = await res.json();
      } catch (_e) {
        payload = null;
      }
      const err = new Error(
        (payload && payload.error && payload.error.message) ||
          `APIエラーが発生しました（HTTP ${res.status}）`
      );
      err.status = res.status;
      err.code = (payload && payload.error && payload.error.code) || 'HTTP_ERROR';
      err.details = (payload && payload.error && payload.error.details) || null;
      throw err;
    }

    if (responseType === 'blob') {
      return res.blob();
    }
    if (responseType === 'text') {
      return res.text();
    }
    return res.json();
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const STATUS_LABELS = {
    provisional: '仮予約',
    confirmed: '本予約確定',
    completed: '利用完了',
    cancelled: 'キャンセル',
    rejected: '受入不可',
    active: '有効',
    suspended: '停止中',
    expired: '期限切れ',
    exhausted: '上限到達',
  };

  const CARE_TYPE_LABELS = {
    standard: '標準宿泊ケア',
    breastfeeding_support: '授乳・育児相談重視',
    rest_focus: '休養重視',
  };

  function statusBadge(status) {
    const label = STATUS_LABELS[status] || status;
    return `<span class="badge badge-${escapeHtml(status)}">${escapeHtml(label)}</span>`;
  }

  function careTypeLabel(code) {
    return CARE_TYPE_LABELS[code] || code;
  }

  function formatShortDate(dateStr) {
    if (!dateStr) return '';
    const [, m, d] = dateStr.split('-');
    const dt = new Date(`${dateStr}T00:00:00`);
    const days = ['日', '月', '火', '水', '木', '金', '土'];
    const dow = Number.isNaN(dt.getTime()) ? '' : `(${days[dt.getDay()]})`;
    return `${Number(m)}/${Number(d)}${dow}`;
  }

  global.AppApi = {
    API_BASE,
    getAuth,
    setAuth,
    clearAuth,
    apiRequest,
    escapeHtml,
    statusBadge,
    careTypeLabel,
    formatShortDate,
  };
})(window);
