(function initHospitalPage() {
  const {
    getAuth,
    setAuth,
    clearAuth,
    apiRequest,
    escapeHtml,
    statusBadge,
    careTypeLabel,
    formatShortDate,
  } = window.AppApi;

  const ROLE = 'hospital';

  const hospitalMessage = document.getElementById('hospitalMessage');
  const loginCard = document.getElementById('loginCard');
  const hospitalLoginForm = document.getElementById('hospitalLoginForm');
  const hospLoginId = document.getElementById('hospLoginId');
  const hospPassword = document.getElementById('hospPassword');
  const hospitalDashboard = document.getElementById('hospitalDashboard');
  const loggedInFacilityName = document.getElementById('loggedInFacilityName');
  const loggedInHospitalMeta = document.getElementById('loggedInHospitalMeta');
  const hospitalLogoutBtn = document.getElementById('hospitalLogoutBtn');
  const testCrossFacilityBtn = document.getElementById('testCrossFacilityBtn');
  const hospNotifyForm = document.getElementById('hospNotifyForm');
  const hospNotifyEmailInput = document.getElementById('hospNotifyEmailInput');
  const hospitalSlotsWrap = document.getElementById('hospitalSlotsWrap');
  const reloadSlotsBtn = document.getElementById('reloadSlotsBtn');
  const saveSlotsBtn = document.getElementById('saveSlotsBtn');
  const hospStatusFilter = document.getElementById('hospStatusFilter');
  const reloadHospResBtn = document.getElementById('reloadHospResBtn');
  const hospitalReservationsWrap = document.getElementById('hospitalReservationsWrap');

  let currentToken = null;
  let currentUser = null;

  function showMessage(type, text) {
    hospitalMessage.className = `alert alert-${type}`;
    hospitalMessage.textContent = text;
    hospitalMessage.classList.remove('hidden');
  }

  function clearMessage() {
    hospitalMessage.classList.add('hidden');
    hospitalMessage.textContent = '';
  }

  function resetDashboardState() {
    currentToken = null;
    currentUser = null;
    loggedInFacilityName.textContent = '';
    loggedInHospitalMeta.textContent = '';
    hospNotifyEmailInput.value = '';
    hospitalSlotsWrap.innerHTML = '';
    hospitalReservationsWrap.innerHTML = '';
    hospStatusFilter.value = '';
    hospitalDashboard.classList.add('hidden');
    loginCard.classList.remove('hidden');
  }

  function getMarkText(rem) {
    if (rem >= 2) return '○';
    if (rem === 1) return '△';
    return '×';
  }

  async function loadSlots() {
    if (!currentToken || !currentUser) return;
    const data = await apiRequest(`/hospital/facilities/${currentUser.facility_id}/slots`, {
      token: currentToken,
    });
    const slots = data.slots || [];

    if (slots.length === 0) {
      hospitalSlotsWrap.innerHTML = '<div style="padding:16px;" class="muted">空き枠データがありません。</div>';
      return;
    }

    let html = `<table>
      <thead>
        <tr>
          <th>日付</th>
          <th>総受入枠数（編集可）</th>
          <th>予約済枠数</th>
          <th>残枠数</th>
          <th>表示記号</th>
        </tr>
      </thead>
      <tbody>`;

    slots.forEach((s) => {
      const rem = Math.max(0, Number(s.remaining_slots));
      html += `<tr>
        <td><strong>${escapeHtml(s.slot_date)}</strong> <span class="muted">${escapeHtml(formatShortDate(s.slot_date))}</span></td>
        <td>
          <input
            type="number"
            class="slot-input"
            min="${escapeHtml(s.reserved_slots)}"
            max="50"
            value="${escapeHtml(s.total_slots)}"
            data-slot-date="${escapeHtml(s.slot_date)}"
            data-reserved="${escapeHtml(s.reserved_slots)}"
          />
        </td>
        <td>${escapeHtml(s.reserved_slots)}</td>
        <td class="rem-cell">${escapeHtml(rem)}</td>
        <td class="mark-cell"><strong>${escapeHtml(s.mark)}</strong></td>
      </tr>`;
    });

    html += '</tbody></table>';
    hospitalSlotsWrap.innerHTML = html;

    hospitalSlotsWrap.querySelectorAll('.slot-input').forEach((input) => {
      input.addEventListener('input', () => {
        const total = Number(input.value);
        const reserved = Number(input.dataset.reserved);
        const rem = Math.max(0, total - reserved);
        const tr = input.closest('tr');
        tr.querySelector('.rem-cell').textContent = String(rem);
        tr.querySelector('.mark-cell').innerHTML = `<strong>${getMarkText(rem)}</strong>`;
      });
    });
  }

  async function loadReservations() {
    if (!currentToken || !currentUser) return;
    const status = hospStatusFilter.value;
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    const data = await apiRequest(
      `/hospital/facilities/${currentUser.facility_id}/reservations${qs}`,
      { token: currentToken }
    );
    const rows = data.reservations || [];

    if (rows.length === 0) {
      hospitalReservationsWrap.innerHTML =
        '<div style="padding:16px;" class="muted">該当する予約はありません。</div>';
      return;
    }

    let html = `<table>
      <thead>
        <tr>
          <th>受付番号</th>
          <th>整理番号</th>
          <th>発行自治体</th>
          <th>チェックイン日</th>
          <th>泊数</th>
          <th>ケア区分</th>
          <th>ステータス</th>
          <th>ステータス更新</th>
        </tr>
      </thead>
      <tbody>`;

    rows.forEach((r) => {
      const closed = r.status === 'cancelled' || r.status === 'rejected';
      html += `<tr>
        <td><strong>${escapeHtml(r.reservation_code)}</strong></td>
        <td>${escapeHtml(r.ref_number)}</td>
        <td>${escapeHtml(r.municipality_name)}（${escapeHtml(r.municipality_code)}）</td>
        <td>${escapeHtml(r.checkin_date)}</td>
        <td>${escapeHtml(r.nights)}泊</td>
        <td>${escapeHtml(careTypeLabel(r.care_type))}</td>
        <td>${statusBadge(r.status)}</td>
        <td>
          ${
            closed
              ? '<span class="muted">変更不可</span>'
              : `<div class="action-group">
                  ${
                    r.status === 'provisional'
                      ? `<button type="button" class="btn btn-primary btn-sm status-btn" data-id="${escapeHtml(r.id)}" data-status="confirmed">確定</button>`
                      : ''
                  }
                  ${
                    r.status === 'provisional' || r.status === 'confirmed'
                      ? `<button type="button" class="btn btn-secondary btn-sm status-btn" data-id="${escapeHtml(r.id)}" data-status="completed">利用完了</button>
                         <button type="button" class="btn btn-secondary btn-sm status-btn" data-id="${escapeHtml(r.id)}" data-status="rejected">受入不可</button>
                         <button type="button" class="btn btn-danger btn-sm status-btn" data-id="${escapeHtml(r.id)}" data-status="cancelled">キャンセル</button>`
                      : ''
                  }
                </div>`
          }
        </td>
      </tr>`;
    });

    html += '</tbody></table>';
    hospitalReservationsWrap.innerHTML = html;

    hospitalReservationsWrap.querySelectorAll('.status-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const resId = btn.dataset.id;
        const nextStatus = btn.dataset.status;
        try {
          clearMessage();
          await apiRequest(
            `/hospital/facilities/${currentUser.facility_id}/reservations/${resId}/status`,
            {
              method: 'PATCH',
              token: currentToken,
              body: { status: nextStatus },
            }
          );
          showMessage('success', `予約ID ${resId} のステータスを「${nextStatus}」に更新しました。`);
          await Promise.all([loadSlots(), loadReservations()]);
        } catch (err) {
          showMessage('error', `【エラー（${err.status || 'ERR'}）】${err.message}`);
        }
      });
    });
  }

  async function loadNotificationSettings() {
    if (!currentToken || !currentUser) return;
    const data = await apiRequest(
      `/hospital/facilities/${currentUser.facility_id}/notification-settings`,
      { token: currentToken }
    );
    hospNotifyEmailInput.value = data.notify_email || '';
  }

  async function enterDashboard(token, user) {
    currentToken = token;
    currentUser = user;
    loggedInFacilityName.textContent = `${user.facility_name || '施設'}（${user.facility_code || ''}）`;
    loggedInHospitalMeta.textContent = `ログインID: ${user.login_id} ／ facility_id: ${user.facility_id}`;
    loginCard.classList.add('hidden');
    hospitalDashboard.classList.remove('hidden');
    await Promise.all([loadNotificationSettings(), loadSlots(), loadReservations()]);
  }

  hospitalLoginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessage();
    try {
      const result = await apiRequest('/auth/login', {
        method: 'POST',
        body: {
          login_id: hospLoginId.value.trim(),
          password: hospPassword.value,
        },
      });
      if (result.user.role !== ROLE) {
        clearAuth(ROLE);
        showMessage('error', 'この画面は病院アカウント（role: hospital）専用です。');
        return;
      }
      setAuth(ROLE, result.token, result.user);
      hospPassword.value = '';
      await enterDashboard(result.token, result.user);
      showMessage('success', '病院アカウントでログインしました。');
    } catch (err) {
      showMessage('error', `【ログイン失敗（${err.status || 'ERR'}）】${err.message}`);
    }
  });

  document.querySelectorAll('.chip[data-login]').forEach((chip) => {
    chip.addEventListener('click', () => {
      hospLoginId.value = chip.dataset.login;
      hospPassword.value = 'HospitalPass123!';
    });
  });

  saveSlotsBtn.addEventListener('click', async () => {
    if (!currentToken || !currentUser) return;
    clearMessage();
    const inputs = Array.from(hospitalSlotsWrap.querySelectorAll('.slot-input'));
    const slots = inputs.map((el) => ({
      slot_date: el.dataset.slotDate,
      total_slots: Number(el.value),
    }));

    try {
      const result = await apiRequest(`/hospital/facilities/${currentUser.facility_id}/slots`, {
        method: 'PUT',
        token: currentToken,
        body: { slots },
      });
      showMessage('success', `${result.updated_count}日分の空き枠を保存しました。`);
      await loadSlots();
    } catch (err) {
      showMessage('error', `【保存失敗（${err.status || 'ERR'}）】${err.message}`);
    }
  });

  reloadSlotsBtn.addEventListener('click', () => loadSlots().catch((e) => showMessage('error', e.message)));

  hospNotifyForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!currentToken || !currentUser) return;
    clearMessage();
    try {
      const result = await apiRequest(
        `/hospital/facilities/${currentUser.facility_id}/notification-settings`,
        {
          method: 'PUT',
          token: currentToken,
          body: { notify_email: hospNotifyEmailInput.value.trim() },
        }
      );
      hospNotifyEmailInput.value = result.notify_email || '';
      showMessage(
        'success',
        result.notify_email
          ? `自施設の通知先メールアドレスを保存しました（${result.notify_email}）。`
          : '自施設の通知先メールアドレスを解除しました。'
      );
    } catch (err) {
      showMessage('error', `【通知先保存失敗（${err.status || 'ERR'}）】${err.message}`);
    }
  });
  reloadHospResBtn.addEventListener('click', () => loadReservations().catch((e) => showMessage('error', e.message)));
  hospStatusFilter.addEventListener('change', () => loadReservations().catch((e) => showMessage('error', e.message)));

  testCrossFacilityBtn.addEventListener('click', async () => {
    if (!currentToken || !currentUser) return;
    clearMessage();
    const otherFacilityId = currentUser.facility_id === 1 ? 2 : 1;
    try {
      await apiRequest(`/hospital/facilities/${otherFacilityId}/reservations`, {
        token: currentToken,
      });
      showMessage('warn', '想定外：他施設のデータにアクセスできてしまいました。');
    } catch (err) {
      if (err.status === 403) {
        showMessage(
          'info',
          `【RBAC権限分離 正常動作確認】他施設（facility_id=${otherFacilityId}）へのアクセスは正しく 403 Forbidden で拒否されました。`
        );
      } else {
        showMessage('error', `想定外のエラー（${err.status}）: ${err.message}`);
      }
    }
  });

  hospitalLogoutBtn.addEventListener('click', async () => {
    const tokenToInvalidate = currentToken;
    clearAuth(ROLE);
    resetDashboardState();
    if (tokenToInvalidate) {
      try {
        await apiRequest('/auth/logout', { method: 'POST', token: tokenToInvalidate });
      } catch (_e) {
        // Ignore network/token errors on logout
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
