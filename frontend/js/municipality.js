(function initMunicipalityPage() {
  const {
    getAuth,
    setAuth,
    clearAuth,
    apiRequest,
    escapeHtml,
    statusBadge,
    careTypeLabel,
  } = window.AppApi;

  const ROLE = 'municipality';

  const muniMessage = document.getElementById('muniMessage');
  const muniLoginCard = document.getElementById('muniLoginCard');
  const muniLoginForm = document.getElementById('muniLoginForm');
  const muniLoginId = document.getElementById('muniLoginId');
  const muniPassword = document.getElementById('muniPassword');
  const muniDashboard = document.getElementById('muniDashboard');
  const loggedInMuniName = document.getElementById('loggedInMuniName');
  const loggedInMuniMeta = document.getElementById('loggedInMuniMeta');
  const muniLogoutBtn = document.getElementById('muniLogoutBtn');
  const testCrossMuniBtn = document.getElementById('testCrossMuniBtn');
  const muniNotifyForm = document.getElementById('muniNotifyForm');
  const muniNotifyEmailInput = document.getElementById('muniNotifyEmailInput');
  const reloadContractsBtn = document.getElementById('reloadContractsBtn');
  const contractsWrap = document.getElementById('contractsWrap');
  const muniStatusFilter = document.getElementById('muniStatusFilter');
  const reloadMuniResBtn = document.getElementById('reloadMuniResBtn');
  const downloadCsvBtn = document.getElementById('downloadCsvBtn');
  const muniReservationsWrap = document.getElementById('muniReservationsWrap');
  const muniSummaryWrap = document.getElementById('muniSummaryWrap');
  const bulkIssueRefForm = document.getElementById('bulkIssueRefForm');
  const bulkFiscalYear = document.getElementById('bulkFiscalYear');
  const bulkCount = document.getElementById('bulkCount');
  const bulkMaxNights = document.getElementById('bulkMaxNights');
  const bulkExpiresAt = document.getElementById('bulkExpiresAt');
  const muniRefsWrap = document.getElementById('muniRefsWrap');

  let currentToken = null;
  let currentUser = null;

  function showMessage(type, text) {
    muniMessage.className = `alert alert-${type}`;
    muniMessage.textContent = text;
    muniMessage.classList.remove('hidden');
  }

  function clearMessage() {
    muniMessage.classList.add('hidden');
    muniMessage.textContent = '';
  }

  function resetDashboardState() {
    currentToken = null;
    currentUser = null;
    loggedInMuniName.textContent = '';
    loggedInMuniMeta.textContent = '';
    muniNotifyEmailInput.value = '';
    contractsWrap.innerHTML = '';
    muniReservationsWrap.innerHTML = '';
    muniSummaryWrap.innerHTML = '';
    muniRefsWrap.innerHTML = '';
    muniStatusFilter.value = '';
    muniDashboard.classList.add('hidden');
    muniLoginCard.classList.remove('hidden');
  }

  async function loadContracts() {
    if (!currentToken || !currentUser) return;
    const code = currentUser.municipality_code;
    const data = await apiRequest(`/municipality/${code}/contracts`, { token: currentToken });
    const rows = data.contracts || [];

    let html = `<table>
      <thead>
        <tr>
          <th>施設コード</th>
          <th>施設名</th>
          <th>エリア</th>
          <th>契約状態</th>
          <th>契約期間</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>`;

    rows.forEach((c) => {
      const isActive = Boolean(c.contract_is_active);
      const badge = isActive
        ? '<span class="badge badge-active">契約ON</span>'
        : '<span class="badge badge-inactive">契約OFF</span>';
      const period =
        c.contract_start_date || c.contract_end_date
          ? `${c.contract_start_date || ''} 〜 ${c.contract_end_date || ''}`
          : '-';

      html += `<tr>
        <td>${escapeHtml(c.facility_code)}</td>
        <td><strong>${escapeHtml(c.facility_name)}</strong></td>
        <td>${escapeHtml(c.area_label)}</td>
        <td>${badge}</td>
        <td>${escapeHtml(period)}</td>
        <td>
          <button
            type="button"
            class="btn ${isActive ? 'btn-secondary' : 'btn-primary'} btn-sm toggle-contract-btn"
            data-facility-id="${escapeHtml(c.facility_id)}"
            data-next-active="${isActive ? 'false' : 'true'}"
            data-start="${escapeHtml(c.contract_start_date || '2026-04-01')}"
            data-end="${escapeHtml(c.contract_end_date || '2027-03-31')}"
          >
            ${isActive ? '契約OFFにする' : '契約ONにする'}
          </button>
        </td>
      </tr>`;
    });

    html += '</tbody></table>';
    contractsWrap.innerHTML = html;

    contractsWrap.querySelectorAll('.toggle-contract-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const facilityId = Number(btn.dataset.facilityId);
        const nextActive = btn.dataset.nextActive === 'true';
        try {
          clearMessage();
          const res = await apiRequest(`/municipality/${code}/contracts/${facilityId}`, {
            method: 'PUT',
            token: currentToken,
            body: {
              is_active: nextActive,
              contract_start_date: btn.dataset.start,
              contract_end_date: btn.dataset.end,
            },
          });
          showMessage(
            'success',
            `${res.facility_name} の契約設定を「${res.is_active ? '契約ON' : '契約OFF'}」に更新しました。`
          );
          await loadContracts();
        } catch (err) {
          showMessage('error', `【契約更新失敗（${err.status || 'ERR'}）】${err.message}`);
        }
      });
    });
  }

  async function loadReservations() {
    if (!currentToken || !currentUser) return;
    const code = currentUser.municipality_code;
    const status = muniStatusFilter.value;
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    const data = await apiRequest(`/municipality/${code}/reservations${qs}`, {
      token: currentToken,
    });
    const rows = data.reservations || [];

    if (rows.length === 0) {
      muniReservationsWrap.innerHTML =
        '<div style="padding:16px;" class="muted">該当する予約・利用実績はありません。</div>';
      return;
    }

    let html = `<table>
      <thead>
        <tr>
          <th>受付番号</th>
          <th>整理番号</th>
          <th>施設名</th>
          <th>チェックイン日</th>
          <th>泊数</th>
          <th>ケア区分</th>
          <th>ステータス</th>
          <th>更新日時</th>
        </tr>
      </thead>
      <tbody>`;

    rows.forEach((r) => {
      html += `<tr>
        <td><strong>${escapeHtml(r.reservation_code)}</strong></td>
        <td>${escapeHtml(r.ref_number)}</td>
        <td>${escapeHtml(r.facility_name)}（${escapeHtml(r.facility_code)}）</td>
        <td>${escapeHtml(r.checkin_date)}</td>
        <td>${escapeHtml(r.nights)}泊</td>
        <td>${escapeHtml(careTypeLabel(r.care_type))}</td>
        <td>${statusBadge(r.status)}</td>
        <td class="muted">${escapeHtml((r.updated_at || '').slice(0, 19).replace('T', ' '))}</td>
      </tr>`;
    });

    html += '</tbody></table>';
    muniReservationsWrap.innerHTML = html;
  }

  async function loadSummary() {
    if (!currentToken || !currentUser) return;
    const code = currentUser.municipality_code;
    const data = await apiRequest(`/municipality/${code}/summary`, { token: currentToken });
    const rows = data.by_facility || [];

    if (rows.length === 0) {
      muniSummaryWrap.innerHTML =
        '<div style="padding:16px;" class="muted">集計対象の予約実績がまだありません。</div>';
      return;
    }

    let html = `<table>
      <thead>
        <tr>
          <th>施設名</th>
          <th>総件数</th>
          <th>仮予約</th>
          <th>本予約確定</th>
          <th>利用完了</th>
          <th>キャンセル/不可</th>
          <th>有効・完了延べ泊数</th>
        </tr>
      </thead>
      <tbody>`;

    rows.forEach((s) => {
      html += `<tr>
        <td><strong>${escapeHtml(s.facility_name)}</strong>（${escapeHtml(s.facility_code)}）</td>
        <td>${escapeHtml(s.total_reservations)}</td>
        <td>${escapeHtml(s.provisional_count)}</td>
        <td>${escapeHtml(s.confirmed_count)}</td>
        <td>${escapeHtml(s.completed_count)}</td>
        <td>${escapeHtml(s.cancelled_or_rejected_count)}</td>
        <td><strong>${escapeHtml(s.active_or_completed_nights)}泊</strong></td>
      </tr>`;
    });

    html += '</tbody></table>';
    muniSummaryWrap.innerHTML = html;
  }

  async function loadReferenceNumbers() {
    if (!currentToken || !currentUser) return;
    const code = currentUser.municipality_code;
    const data = await apiRequest(`/municipality/${code}/reference-numbers`, {
      token: currentToken,
    });
    const rows = data.reference_numbers || [];

    let html = `<table>
      <thead>
        <tr>
          <th>整理番号</th>
          <th>年度</th>
          <th>状態</th>
          <th>利用済 / 最大泊数</th>
          <th>残泊数</th>
          <th>有効期限</th>
          <th>ライフサイクル操作</th>
        </tr>
      </thead>
      <tbody>`;

    rows.forEach((r) => {
      const displayStatus = r.effective_status || r.status;
      const isSuspended = r.status === 'suspended';
      const canSuspend = r.status === 'active';
      const canReactivate = isSuspended || r.status === 'expired';
      html += `<tr>
        <td><strong>${escapeHtml(r.ref_number)}</strong></td>
        <td>${escapeHtml(r.fiscal_year)}</td>
        <td>${statusBadge(displayStatus)}</td>
        <td>${escapeHtml(r.used_nights)}泊 / ${escapeHtml(r.max_nights)}泊</td>
        <td><strong>${escapeHtml(r.remaining_nights)}泊</strong></td>
        <td>${escapeHtml(r.expires_at || '-')}</td>
        <td>
          <div class="action-group">
            ${
              canSuspend
                ? `<button type="button" class="btn btn-danger btn-sm ticket-status-btn" data-ref="${escapeHtml(r.ref_number)}" data-status="suspended">停止</button>`
                : ''
            }
            ${
              canReactivate
                ? `<button type="button" class="btn btn-primary btn-sm ticket-status-btn" data-ref="${escapeHtml(r.ref_number)}" data-status="active">再開</button>`
                : ''
            }
            <button type="button" class="btn btn-secondary btn-sm ticket-extend-btn" data-ref="${escapeHtml(r.ref_number)}" data-expires="${escapeHtml(r.expires_at || '2027-03-31')}">期限延長</button>
          </div>
        </td>
      </tr>`;
    });

    html += '</tbody></table>';
    muniRefsWrap.innerHTML = html;

    muniRefsWrap.querySelectorAll('.ticket-status-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const refNum = btn.dataset.ref;
        const nextStatus = btn.dataset.status;
        try {
          clearMessage();
          await apiRequest(`/municipality/${code}/reference-numbers/${encodeURIComponent(refNum)}`, {
            method: 'PATCH',
            token: currentToken,
            body: { status: nextStatus },
          });
          showMessage(
            'success',
            `整理番号「${refNum}」を「${nextStatus === 'suspended' ? '停止' : '有効（再開）'}」に変更しました。`
          );
          await loadReferenceNumbers();
        } catch (err) {
          showMessage('error', `【状態変更失敗（${err.status || 'ERR'}）】${err.message}`);
        }
      });
    });

    muniRefsWrap.querySelectorAll('.ticket-extend-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const refNum = btn.dataset.ref;
        const nextDate = window.prompt(
          `整理番号「${refNum}」の新しい有効期限（YYYY-MM-DD）を入力してください：`,
          btn.dataset.expires
        );
        if (!nextDate || !nextDate.trim()) return;
        try {
          clearMessage();
          await apiRequest(`/municipality/${code}/reference-numbers/${encodeURIComponent(refNum)}`, {
            method: 'PATCH',
            token: currentToken,
            body: { expires_at: nextDate.trim() },
          });
          showMessage('success', `整理番号「${refNum}」の有効期限を ${nextDate.trim()} に延長しました。`);
          await loadReferenceNumbers();
        } catch (err) {
          showMessage('error', `【期限延長失敗（${err.status || 'ERR'}）】${err.message}`);
        }
      });
    });
  }

  async function loadNotificationSettings() {
    if (!currentToken || !currentUser) return;
    const code = currentUser.municipality_code;
    const data = await apiRequest(`/municipality/${code}/notification-settings`, {
      token: currentToken,
    });
    muniNotifyEmailInput.value = data.notify_email || '';
  }

  async function enterDashboard(token, user) {
    currentToken = token;
    currentUser = user;
    loggedInMuniName.textContent = `${user.municipality_name || '自治体'}（コード: ${user.municipality_code}）`;
    loggedInMuniMeta.textContent = `ログインID: ${user.login_id}`;
    muniLoginCard.classList.add('hidden');
    muniDashboard.classList.remove('hidden');
    await Promise.all([
      loadNotificationSettings(),
      loadContracts(),
      loadReservations(),
      loadSummary(),
      loadReferenceNumbers(),
    ]);
  }

  muniLoginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessage();
    try {
      const result = await apiRequest('/auth/login', {
        method: 'POST',
        body: {
          login_id: muniLoginId.value.trim(),
          password: muniPassword.value,
        },
      });
      if (result.user.role !== ROLE) {
        clearAuth(ROLE);
        showMessage('error', 'この画面は自治体アカウント（role: municipality）専用です。');
        return;
      }
      setAuth(ROLE, result.token, result.user);
      muniPassword.value = '';
      await enterDashboard(result.token, result.user);
      showMessage('success', '自治体アカウントでログインしました。');
    } catch (err) {
      showMessage('error', `【ログイン失敗（${err.status || 'ERR'}）】${err.message}`);
    }
  });

  document.querySelectorAll('.chip[data-login]').forEach((chip) => {
    chip.addEventListener('click', () => {
      muniLoginId.value = chip.dataset.login;
      muniPassword.value = 'MuniPass123!';
    });
  });

  reloadContractsBtn.addEventListener('click', () =>
    loadContracts().catch((e) => showMessage('error', e.message))
  );

  muniNotifyForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!currentToken || !currentUser) return;
    clearMessage();
    try {
      const code = currentUser.municipality_code;
      const result = await apiRequest(`/municipality/${code}/notification-settings`, {
        method: 'PUT',
        token: currentToken,
        body: { notify_email: muniNotifyEmailInput.value.trim() },
      });
      muniNotifyEmailInput.value = result.notify_email || '';
      showMessage(
        'success',
        result.notify_email
          ? `通知先メールアドレスを保存しました（${result.notify_email}）。`
          : '通知先メールアドレスを解除しました。'
      );
    } catch (err) {
      showMessage('error', `【通知先保存失敗（${err.status || 'ERR'}）】${err.message}`);
    }
  });
  reloadMuniResBtn.addEventListener('click', () =>
    Promise.all([loadReservations(), loadSummary()]).catch((e) => showMessage('error', e.message))
  );
  muniStatusFilter.addEventListener('change', () =>
    loadReservations().catch((e) => showMessage('error', e.message))
  );

  downloadCsvBtn.addEventListener('click', async () => {
    if (!currentToken || !currentUser) return;
    clearMessage();
    try {
      const code = currentUser.municipality_code;
      const status = muniStatusFilter.value;
      const qs = status ? `?status=${encodeURIComponent(status)}` : '';
      const blob = await apiRequest(`/municipality/${code}/reservations/csv${qs}`, {
        token: currentToken,
        responseType: 'blob',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `reservations_${code}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showMessage('success', `ゼロPII利用実績CSV（reservations_${code}.csv）をダウンロードしました。`);
    } catch (err) {
      showMessage('error', `【CSV出力失敗（${err.status || 'ERR'}）】${err.message}`);
    }
  });

  bulkIssueRefForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!currentToken || !currentUser) return;
    clearMessage();
    try {
      const code = currentUser.municipality_code;
      const result = await apiRequest(`/municipality/${code}/reference-numbers/bulk`, {
        method: 'POST',
        token: currentToken,
        body: {
          fiscal_year: Number(bulkFiscalYear.value),
          count: Number(bulkCount.value),
          max_nights: Number(bulkMaxNights.value),
          expires_at: bulkExpiresAt.value || null,
        },
      });
      const first = result.reference_numbers[0]?.ref_number || '';
      const last = result.reference_numbers[result.reference_numbers.length - 1]?.ref_number || '';
      showMessage(
        'success',
        `整理番号を ${result.issued_count} 件一括発行しました（${first}${result.issued_count > 1 ? ` 〜 ${last}` : ''}）。`
      );
      await loadReferenceNumbers();
    } catch (err) {
      showMessage('error', `【一括発行失敗（${err.status || 'ERR'}）】${err.message}`);
    }
  });

  testCrossMuniBtn.addEventListener('click', async () => {
    if (!currentToken || !currentUser) return;
    clearMessage();
    const otherCode = currentUser.municipality_code === '43447' ? '43442' : '43447';
    try {
      await apiRequest(`/municipality/${otherCode}/reservations`, { token: currentToken });
      showMessage('warn', '想定外：他自治体のデータにアクセスできてしまいました。');
    } catch (err) {
      if (err.status === 403) {
        showMessage(
          'info',
          `【RBAC権限分離 正常動作確認】他自治体（${otherCode}）へのアクセスは正しく 403 Forbidden で拒否されました。`
        );
      } else {
        showMessage('error', `想定外のエラー（${err.status}）: ${err.message}`);
      }
    }
  });

  muniLogoutBtn.addEventListener('click', async () => {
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
