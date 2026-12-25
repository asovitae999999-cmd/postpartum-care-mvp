(function initAdminPage() {
  const { getAuth, setAuth, clearAuth, apiRequest, escapeHtml } = window.AppApi;

  const ROLE = 'system_admin';

  const adminMessage = document.getElementById('adminMessage');
  const adminLoginCard = document.getElementById('adminLoginCard');
  const adminLoginForm = document.getElementById('adminLoginForm');
  const adminLoginId = document.getElementById('adminLoginId');
  const adminPassword = document.getElementById('adminPassword');
  const fillDemoAdminBtn = document.getElementById('fillDemoAdminBtn');
  const adminDashboard = document.getElementById('adminDashboard');
  const loggedInAdminMeta = document.getElementById('loggedInAdminMeta');
  const reloadAllAdminBtn = document.getElementById('reloadAllAdminBtn');
  const adminLogoutBtn = document.getElementById('adminLogoutBtn');

  // 1. 自治体マスタ
  const createMuniForm = document.getElementById('createMuniForm');
  const newMuniCode = document.getElementById('newMuniCode');
  const newMuniName = document.getElementById('newMuniName');
  const adminMunicipalitiesWrap = document.getElementById('adminMunicipalitiesWrap');

  // 2. 施設マスタ
  const createFacilityForm = document.getElementById('createFacilityForm');
  const newFacCode = document.getElementById('newFacCode');
  const newFacName = document.getElementById('newFacName');
  const newFacMuniCode = document.getElementById('newFacMuniCode');
  const newFacArea = document.getElementById('newFacArea');
  const newFacCapacity = document.getElementById('newFacCapacity');
  const adminFacilitiesWrap = document.getElementById('adminFacilitiesWrap');

  // 3. アカウント管理
  const createUserForm = document.getElementById('createUserForm');
  const newUserLoginId = document.getElementById('newUserLoginId');
  const newUserPassword = document.getElementById('newUserPassword');
  const newUserRole = document.getElementById('newUserRole');
  const newUserFacilityGroup = document.getElementById('newUserFacilityGroup');
  const newUserFacilityId = document.getElementById('newUserFacilityId');
  const newUserMuniGroup = document.getElementById('newUserMuniGroup');
  const newUserMuniCode = document.getElementById('newUserMuniCode');
  const adminUsersWrap = document.getElementById('adminUsersWrap');

  // 4. 監査ログ
  const auditFilterForm = document.getElementById('auditFilterForm');
  const auditFrom = document.getElementById('auditFrom');
  const auditTo = document.getElementById('auditTo');
  const auditActorType = document.getElementById('auditActorType');
  const auditAction = document.getElementById('auditAction');
  const adminAuditLogsWrap = document.getElementById('adminAuditLogsWrap');

  let currentToken = null;
  let currentUser = null;
  let cachedMunicipalities = [];
  let cachedFacilities = [];

  function showMessage(type, text) {
    adminMessage.className = `alert alert-${type}`;
    adminMessage.textContent = text;
    adminMessage.classList.remove('hidden');
  }

  function clearMessage() {
    adminMessage.classList.add('hidden');
    adminMessage.textContent = '';
  }

  function resetDashboardState() {
    currentToken = null;
    currentUser = null;
    cachedMunicipalities = [];
    cachedFacilities = [];
    loggedInAdminMeta.textContent = '';
    adminMunicipalitiesWrap.innerHTML = '';
    adminFacilitiesWrap.innerHTML = '';
    adminUsersWrap.innerHTML = '';
    adminAuditLogsWrap.innerHTML = '';
    adminDashboard.classList.add('hidden');
    adminLoginCard.classList.remove('hidden');
  }

  function syncRoleOrgFields() {
    const r = newUserRole.value;
    if (r === 'hospital') {
      newUserFacilityGroup.classList.remove('hidden');
      newUserMuniGroup.classList.add('hidden');
    } else if (r === 'municipality') {
      newUserFacilityGroup.classList.add('hidden');
      newUserMuniGroup.classList.remove('hidden');
    } else {
      newUserFacilityGroup.classList.add('hidden');
      newUserMuniGroup.classList.add('hidden');
    }
  }

  function refreshSelectOptions() {
    const muniOptions = cachedMunicipalities
      .map(
        (m) =>
          `<option value="${escapeHtml(m.code)}">${escapeHtml(m.name)}（${escapeHtml(m.code)}）</option>`
      )
      .join('');
    newFacMuniCode.innerHTML = muniOptions;
    newUserMuniCode.innerHTML = muniOptions;

    const facOptions = cachedFacilities
      .map(
        (f) =>
          `<option value="${escapeHtml(f.id)}">${escapeHtml(f.name)}（${escapeHtml(f.facility_code)}）</option>`
      )
      .join('');
    newUserFacilityId.innerHTML = facOptions;
  }

  async function loadMunicipalities() {
    const data = await apiRequest('/admin/municipalities', { token: currentToken });
    cachedMunicipalities = data.municipalities || [];
    refreshSelectOptions();

    let html = `<table>
      <thead>
        <tr>
          <th>自治体コード</th>
          <th>自治体名</th>
          <th>通知先メール</th>
          <th>状態</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>`;

    cachedMunicipalities.forEach((m) => {
      const badge = m.is_active
        ? '<span class="badge badge-active">有効</span>'
        : '<span class="badge badge-inactive">無効</span>';
      html += `<tr>
        <td><strong>${escapeHtml(m.code)}</strong></td>
        <td>${escapeHtml(m.name)}</td>
        <td class="muted">${escapeHtml(m.notify_email || '未設定')}</td>
        <td>${badge}</td>
        <td>
          <div class="action-group">
            <button type="button" class="btn btn-secondary btn-sm edit-muni-btn" data-code="${escapeHtml(m.code)}" data-name="${escapeHtml(m.name)}">名称編集</button>
            <button type="button" class="btn btn-secondary btn-sm edit-muni-email-btn" data-code="${escapeHtml(m.code)}" data-name="${escapeHtml(m.name)}" data-email="${escapeHtml(m.notify_email || '')}">通知メール</button>
            <button type="button" class="btn ${m.is_active ? 'btn-danger' : 'btn-primary'} btn-sm toggle-muni-btn" data-code="${escapeHtml(m.code)}" data-next="${m.is_active ? 'false' : 'true'}">${m.is_active ? '無効化' : '有効化'}</button>
          </div>
        </td>
      </tr>`;
    });

    html += '</tbody></table>';
    adminMunicipalitiesWrap.innerHTML = html;

    adminMunicipalitiesWrap.querySelectorAll('.edit-muni-email-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextEmail = window.prompt(
          `自治体（${btn.dataset.code}）の通知先メールアドレス（カンマ区切り可・空欄で解除）：`,
          btn.dataset.email
        );
        if (nextEmail === null) return;
        try {
          clearMessage();
          await apiRequest(`/admin/municipalities/${encodeURIComponent(btn.dataset.code)}`, {
            method: 'PUT',
            token: currentToken,
            body: { name: btn.dataset.name, notify_email: nextEmail.trim() },
          });
          showMessage('success', `自治体（${btn.dataset.code}）の通知先メールを更新しました。`);
          await Promise.all([loadMunicipalities(), loadAuditLogs()]);
        } catch (err) {
          showMessage('error', `【更新失敗（${err.status || 'ERR'}）】${err.message}`);
        }
      });
    });

    adminMunicipalitiesWrap.querySelectorAll('.edit-muni-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextName = window.prompt(
          `自治体（${btn.dataset.code}）の新しい名称を入力してください：`,
          btn.dataset.name
        );
        if (!nextName || !nextName.trim()) return;
        try {
          clearMessage();
          await apiRequest(`/admin/municipalities/${encodeURIComponent(btn.dataset.code)}`, {
            method: 'PUT',
            token: currentToken,
            body: { name: nextName.trim() },
          });
          showMessage('success', `自治体（${btn.dataset.code}）を更新しました。`);
          await Promise.all([loadMunicipalities(), loadAuditLogs()]);
        } catch (err) {
          showMessage('error', `【更新失敗（${err.status || 'ERR'}）】${err.message}`);
        }
      });
    });

    adminMunicipalitiesWrap.querySelectorAll('.toggle-muni-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextActive = btn.dataset.next === 'true';
        try {
          clearMessage();
          await apiRequest(`/admin/municipalities/${encodeURIComponent(btn.dataset.code)}/status`, {
            method: 'PATCH',
            token: currentToken,
            body: { is_active: nextActive },
          });
          showMessage(
            'success',
            `自治体（${btn.dataset.code}）を${nextActive ? '有効化' : '無効化'}しました。`
          );
          await Promise.all([loadMunicipalities(), loadAuditLogs()]);
        } catch (err) {
          showMessage('error', `【切替失敗（${err.status || 'ERR'}）】${err.message}`);
        }
      });
    });
  }

  async function loadFacilities() {
    const data = await apiRequest('/admin/facilities', { token: currentToken });
    cachedFacilities = data.facilities || [];
    refreshSelectOptions();

    let html = `<table>
      <thead>
        <tr>
          <th>ID</th>
          <th>施設コード</th>
          <th>施設名</th>
          <th>所在自治体 / エリア</th>
          <th>デフォルト枠</th>
          <th>通知先メール</th>
          <th>状態</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>`;

    cachedFacilities.forEach((f) => {
      const badge = f.is_active
        ? '<span class="badge badge-active">有効</span>'
        : '<span class="badge badge-inactive">無効</span>';
      html += `<tr>
        <td>${escapeHtml(f.id)}</td>
        <td><strong>${escapeHtml(f.facility_code)}</strong></td>
        <td>${escapeHtml(f.name)}</td>
        <td>${escapeHtml(f.municipality_name || f.municipality_code)} / ${escapeHtml(f.area_label)}</td>
        <td>${escapeHtml(f.default_capacity)}</td>
        <td class="muted">${escapeHtml(f.notify_email || '未設定')}</td>
        <td>${badge}</td>
        <td>
          <div class="action-group">
            <button type="button" class="btn btn-secondary btn-sm edit-fac-btn" data-id="${escapeHtml(f.id)}" data-name="${escapeHtml(f.name)}" data-cap="${escapeHtml(f.default_capacity)}">編集</button>
            <button type="button" class="btn btn-secondary btn-sm edit-fac-email-btn" data-id="${escapeHtml(f.id)}" data-email="${escapeHtml(f.notify_email || '')}">通知メール</button>
            <button type="button" class="btn ${f.is_active ? 'btn-danger' : 'btn-primary'} btn-sm toggle-fac-btn" data-id="${escapeHtml(f.id)}" data-next="${f.is_active ? 'false' : 'true'}">${f.is_active ? '無効化' : '有効化'}</button>
          </div>
        </td>
      </tr>`;
    });

    html += '</tbody></table>';
    adminFacilitiesWrap.innerHTML = html;

    adminFacilitiesWrap.querySelectorAll('.edit-fac-email-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextEmail = window.prompt(
          `施設ID ${btn.dataset.id} の通知先メールアドレス（カンマ区切り可・空欄で解除）：`,
          btn.dataset.email
        );
        if (nextEmail === null) return;
        try {
          clearMessage();
          await apiRequest(`/admin/facilities/${btn.dataset.id}`, {
            method: 'PUT',
            token: currentToken,
            body: { notify_email: nextEmail.trim() },
          });
          showMessage('success', `施設ID ${btn.dataset.id} の通知先メールを更新しました。`);
          await Promise.all([loadFacilities(), loadAuditLogs()]);
        } catch (err) {
          showMessage('error', `【施設通知先更新失敗（${err.status || 'ERR'}）】${err.message}`);
        }
      });
    });

    adminFacilitiesWrap.querySelectorAll('.edit-fac-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextName = window.prompt('新しい施設名を入力してください：', btn.dataset.name);
        if (!nextName || !nextName.trim()) return;
        const nextCapStr = window.prompt('デフォルト枠数（0〜50）を入力してください：', btn.dataset.cap);
        if (nextCapStr === null) return;
        try {
          clearMessage();
          await apiRequest(`/admin/facilities/${btn.dataset.id}`, {
            method: 'PUT',
            token: currentToken,
            body: { name: nextName.trim(), default_capacity: Number(nextCapStr) },
          });
          showMessage('success', `施設ID ${btn.dataset.id} を更新しました。`);
          await Promise.all([loadFacilities(), loadAuditLogs()]);
        } catch (err) {
          showMessage('error', `【施設更新失敗（${err.status || 'ERR'}）】${err.message}`);
        }
      });
    });

    adminFacilitiesWrap.querySelectorAll('.toggle-fac-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextActive = btn.dataset.next === 'true';
        try {
          clearMessage();
          await apiRequest(`/admin/facilities/${btn.dataset.id}/status`, {
            method: 'PATCH',
            token: currentToken,
            body: { is_active: nextActive },
          });
          showMessage(
            'success',
            `施設ID ${btn.dataset.id} を${nextActive ? '有効化' : '無効化'}しました。`
          );
          await Promise.all([loadFacilities(), loadAuditLogs()]);
        } catch (err) {
          showMessage('error', `【施設切替失敗（${err.status || 'ERR'}）】${err.message}`);
        }
      });
    });
  }

  async function loadUsers() {
    const data = await apiRequest('/admin/users', { token: currentToken });
    const rows = data.users || [];

    let html = `<table>
      <thead>
        <tr>
          <th>ID</th>
          <th>ログインID</th>
          <th>ロール</th>
          <th>紐づく組織</th>
          <th>状態</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>`;

    rows.forEach((u) => {
      const badge = u.is_active
        ? '<span class="badge badge-active">有効</span>'
        : '<span class="badge badge-inactive">無効（ログイン不可）</span>';
      let orgLabel = '-';
      if (u.role === 'hospital') {
        orgLabel = `${u.facility_name || ''}（ID:${u.facility_id}）`;
      } else if (u.role === 'municipality') {
        orgLabel = `${u.municipality_name || ''}（${u.municipality_code}）`;
      } else if (u.role === 'system_admin') {
        orgLabel = 'システム全体';
      }

      const isSelf = currentUser && Number(u.id) === Number(currentUser.id);
      html += `<tr>
        <td>${escapeHtml(u.id)}</td>
        <td><strong>${escapeHtml(u.login_id)}</strong></td>
        <td>${escapeHtml(u.role)}</td>
        <td>${escapeHtml(orgLabel)}</td>
        <td>${badge}</td>
        <td>
          <div class="action-group">
            <button type="button" class="btn btn-secondary btn-sm reset-pw-btn" data-id="${escapeHtml(u.id)}" data-login="${escapeHtml(u.login_id)}">PWリセット</button>
            ${
              isSelf
                ? '<span class="muted">（ログイン中）</span>'
                : `<button type="button" class="btn ${u.is_active ? 'btn-danger' : 'btn-primary'} btn-sm toggle-user-btn" data-id="${escapeHtml(u.id)}" data-login="${escapeHtml(u.login_id)}" data-next="${u.is_active ? 'false' : 'true'}">${u.is_active ? '無効化' : '有効化'}</button>`
            }
          </div>
        </td>
      </tr>`;
    });

    html += '</tbody></table>';
    adminUsersWrap.innerHTML = html;

    adminUsersWrap.querySelectorAll('.toggle-user-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextActive = btn.dataset.next === 'true';
        try {
          clearMessage();
          await apiRequest(`/admin/users/${btn.dataset.id}/status`, {
            method: 'PATCH',
            token: currentToken,
            body: { is_active: nextActive },
          });
          showMessage(
            'success',
            `アカウント「${btn.dataset.login}」を${nextActive ? '有効化' : '無効化'}しました。`
          );
          await Promise.all([loadUsers(), loadAuditLogs()]);
        } catch (err) {
          showMessage('error', `【状態変更失敗（${err.status || 'ERR'}）】${err.message}`);
        }
      });
    });

    adminUsersWrap.querySelectorAll('.reset-pw-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const newPw = window.prompt(
          `アカウント「${btn.dataset.login}」の新しいパスワード（8文字以上）を入力してください：`
        );
        if (!newPw) return;
        try {
          clearMessage();
          await apiRequest(`/admin/users/${btn.dataset.id}/password`, {
            method: 'PATCH',
            token: currentToken,
            body: { new_password: newPw },
          });
          showMessage('success', `アカウント「${btn.dataset.login}」のパスワードをリセットしました。`);
          await loadAuditLogs();
        } catch (err) {
          showMessage('error', `【パスワードリセット失敗（${err.status || 'ERR'}）】${err.message}`);
        }
      });
    });
  }

  async function loadAuditLogs() {
    const params = new URLSearchParams();
    if (auditFrom.value) params.set('from', auditFrom.value);
    if (auditTo.value) params.set('to', auditTo.value);
    if (auditActorType.value) params.set('actor_type', auditActorType.value);
    if (auditAction.value.trim()) params.set('action', auditAction.value.trim());
    params.set('limit', '100');

    const data = await apiRequest(`/admin/audit-logs?${params.toString()}`, {
      token: currentToken,
    });
    const rows = data.audit_logs || [];

    if (rows.length === 0) {
      adminAuditLogsWrap.innerHTML =
        '<div style="padding:16px;" class="muted">該当する監査ログはありません。</div>';
      return;
    }

    let html = `<table>
      <thead>
        <tr>
          <th>ID</th>
          <th>日時（UTC）</th>
          <th>ロール（actor_type）</th>
          <th>実行者ID</th>
          <th>アクション</th>
          <th>対象種別</th>
          <th>対象ID</th>
        </tr>
      </thead>
      <tbody>`;

    rows.forEach((a) => {
      html += `<tr>
        <td>${escapeHtml(a.id)}</td>
        <td class="muted">${escapeHtml((a.created_at || '').slice(0, 19).replace('T', ' '))}</td>
        <td>${escapeHtml(a.actor_type)}</td>
        <td>${escapeHtml(a.actor_id)}</td>
        <td><strong>${escapeHtml(a.action)}</strong></td>
        <td>${escapeHtml(a.target_type)}</td>
        <td>${escapeHtml(a.target_id)}</td>
      </tr>`;
    });

    html += '</tbody></table>';
    adminAuditLogsWrap.innerHTML = html;
  }

  async function loadAllAdminData() {
    await loadMunicipalities();
    await loadFacilities();
    await Promise.all([loadUsers(), loadAuditLogs()]);
  }

  async function enterDashboard(token, user) {
    currentToken = token;
    currentUser = user;
    loggedInAdminMeta.textContent = `ログインID: ${user.login_id}（user_id: ${user.id}）`;
    adminLoginCard.classList.add('hidden');
    adminDashboard.classList.remove('hidden');
    syncRoleOrgFields();
    await loadAllAdminData();
  }

  adminLoginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessage();
    try {
      const result = await apiRequest('/auth/login', {
        method: 'POST',
        body: {
          login_id: adminLoginId.value.trim(),
          password: adminPassword.value,
        },
      });
      if (result.user.role !== ROLE) {
        clearAuth(ROLE);
        showMessage('error', 'この画面はシステム管理者（role: system_admin）専用です。');
        return;
      }
      setAuth(ROLE, result.token, result.user);
      adminPassword.value = '';
      await enterDashboard(result.token, result.user);
      showMessage('success', 'システム管理者としてログインしました。');
    } catch (err) {
      showMessage('error', `【ログイン失敗（${err.status || 'ERR'}）】${err.message}`);
    }
  });

  fillDemoAdminBtn.addEventListener('click', () => {
    adminLoginId.value = 'admin_root';
    adminPassword.value = 'AdminPass123!';
  });

  newUserRole.addEventListener('change', syncRoleOrgFields);

  createMuniForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessage();
    try {
      const created = await apiRequest('/admin/municipalities', {
        method: 'POST',
        token: currentToken,
        body: {
          code: newMuniCode.value.trim(),
          name: newMuniName.value.trim(),
          is_active: true,
        },
      });
      newMuniCode.value = '';
      newMuniName.value = '';
      showMessage('success', `自治体「${created.name}（${created.code}）」を登録しました。`);
      await Promise.all([loadMunicipalities(), loadAuditLogs()]);
    } catch (err) {
      showMessage('error', `【自治体登録失敗（${err.status || 'ERR'}）】${err.message}`);
    }
  });

  createFacilityForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessage();
    try {
      const created = await apiRequest('/admin/facilities', {
        method: 'POST',
        token: currentToken,
        body: {
          facility_code: newFacCode.value.trim(),
          name: newFacName.value.trim(),
          municipality_code: newFacMuniCode.value,
          area_label: newFacArea.value.trim(),
          default_capacity: Number(newFacCapacity.value),
          is_active: true,
        },
      });
      newFacCode.value = '';
      newFacName.value = '';
      newFacArea.value = '';
      newFacCapacity.value = '2';
      showMessage('success', `施設「${created.name}（${created.facility_code}）」を登録しました。`);
      await Promise.all([loadFacilities(), loadAuditLogs()]);
    } catch (err) {
      showMessage('error', `【施設登録失敗（${err.status || 'ERR'}）】${err.message}`);
    }
  });

  createUserForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessage();
    const role = newUserRole.value;
    const payload = {
      login_id: newUserLoginId.value.trim(),
      password: newUserPassword.value,
      role,
      is_active: true,
    };
    if (role === 'hospital') {
      payload.facility_id = Number(newUserFacilityId.value);
    } else if (role === 'municipality') {
      payload.municipality_code = newUserMuniCode.value;
    }

    try {
      const created = await apiRequest('/admin/users', {
        method: 'POST',
        token: currentToken,
        body: payload,
      });
      newUserLoginId.value = '';
      newUserPassword.value = '';
      showMessage(
        'success',
        `アカウント「${created.login_id}（${created.role}）」を発行しました。`
      );
      await Promise.all([loadUsers(), loadAuditLogs()]);
    } catch (err) {
      showMessage('error', `【アカウント発行失敗（${err.status || 'ERR'}）】${err.message}`);
    }
  });

  auditFilterForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      clearMessage();
      await loadAuditLogs();
    } catch (err) {
      showMessage('error', `【監査ログ取得失敗（${err.status || 'ERR'}）】${err.message}`);
    }
  });

  reloadAllAdminBtn.addEventListener('click', () =>
    loadAllAdminData().catch((e) => showMessage('error', e.message))
  );

  adminLogoutBtn.addEventListener('click', async () => {
    const tokenToInvalidate = currentToken;
    clearAuth(ROLE);
    resetDashboardState();
    if (tokenToInvalidate) {
      try {
        await apiRequest('/auth/logout', { method: 'POST', token: tokenToInvalidate });
      } catch (_e) {
        // Ignore
      }
    }
    showMessage('info', 'ログアウトし、トークンと画面状態を破棄しました。');
  });

  // 既存セッション復元
  (async function restoreSession() {
    const { token, user } = getAuth(ROLE);
    if (!token || !user || user.role !== ROLE) {
      clearAuth(ROLE);
      return;
    }
    try {
      const me = await apiRequest('/auth/me', { token });
      if (me.user && me.user.role === ROLE) {
        await enterDashboard(token, me.user);
      } else {
        clearAuth(ROLE);
      }
    } catch (_e) {
      clearAuth(ROLE);
    }
  })();
})();
