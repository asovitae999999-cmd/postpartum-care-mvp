(function initPublicPage() {
  const { apiRequest, escapeHtml, statusBadge, careTypeLabel, formatShortDate } = window.AppApi;

  const refLookupForm = document.getElementById('refLookupForm');
  const refNumberInput = document.getElementById('refNumberInput');
  const globalMessage = document.getElementById('globalMessage');
  const receiptBanner = document.getElementById('receiptBanner');
  const receiptCodeText = document.getElementById('receiptCodeText');
  const receiptDetailText = document.getElementById('receiptDetailText');
  const inquiryResultSection = document.getElementById('inquiryResultSection');
  const refStatusBadge = document.getElementById('refStatusBadge');
  const refKpiGrid = document.getElementById('refKpiGrid');
  const availabilityCalendarWrap = document.getElementById('availabilityCalendarWrap');
  const reservationForm = document.getElementById('reservationForm');
  const resFacilitySelect = document.getElementById('resFacilitySelect');
  const resCheckinDate = document.getElementById('resCheckinDate');
  const resNights = document.getElementById('resNights');
  const resCareType = document.getElementById('resCareType');
  const resConfirmEmail = document.getElementById('resConfirmEmail');
  const myReservationsWrap = document.getElementById('myReservationsWrap');
  const refreshMyResBtn = document.getElementById('refreshMyResBtn');

  let currentRefNumber = '';
  let currentAvailability = null;

  function showMessage(type, text) {
    globalMessage.className = `alert alert-${type}`;
    globalMessage.textContent = text;
    globalMessage.classList.remove('hidden');
  }

  function clearMessage() {
    globalMessage.classList.add('hidden');
    globalMessage.textContent = '';
  }

  function hideReceipt() {
    receiptBanner.classList.add('hidden');
  }

  function showReceipt(resData) {
    receiptCodeText.textContent = `受付番号：${resData.reservation_code}`;
    receiptDetailText.textContent = `施設：${resData.facility_name} ／ チェックイン：${resData.checkin_date}（${resData.nights}泊） ／ 状態：仮予約`;
    receiptBanner.classList.remove('hidden');
  }

  function formatApiError(err) {
    const codeTag = err.code ? ` / ${err.code}` : '';
    if (err.code === 'REF_NUMBER_EXPIRED') {
      return `【有効期限切れ（403${codeTag}）】${err.message} 期限延長については発行自治体へお問い合わせください。`;
    }
    if (err.code === 'REF_NUMBER_SUSPENDED') {
      return `【利用停止中（403${codeTag}）】${err.message} 詳細については発行自治体へお問い合わせください。`;
    }
    if (err.code === 'REF_NUMBER_EXHAUSTED') {
      return `【利用泊数上限到達（403${codeTag}）】${err.message}`;
    }
    if (err.code === 'MAX_NIGHTS_EXCEEDED') {
      return `【残利用泊数不足（400${codeTag}）】${err.message}`;
    }
    if (err.status === 403) {
      return `【利用不可（403${codeTag}）】${err.message}`;
    }
    if (err.status === 409) {
      const dates =
        err.details && Array.isArray(err.details.unavailable_dates)
          ? `（満床日: ${err.details.unavailable_dates.join(', ')}）`
          : '';
      return `【残枠不足（409${codeTag}）】${err.message}${dates}`;
    }
    if (err.status === 429) {
      return `【アクセス制限（429${codeTag}）】${err.message}`;
    }
    return `【エラー（${err.status || 'ERR'}${codeTag}）】${err.message}`;
  }

  function renderRefSummary(refInfo) {
    refStatusBadge.innerHTML = statusBadge(refInfo.status);
    refKpiGrid.innerHTML = `
      <div class="kpi-item">
        <div class="kpi-label">整理番号</div>
        <div class="kpi-value">${escapeHtml(refInfo.ref_number)}</div>
      </div>
      <div class="kpi-item">
        <div class="kpi-label">発行自治体</div>
        <div class="kpi-value">${escapeHtml(refInfo.municipality_name)}（${escapeHtml(refInfo.municipality_code)}）</div>
      </div>
      <div class="kpi-item">
        <div class="kpi-label">残り助成泊数</div>
        <div class="kpi-value">${escapeHtml(refInfo.remaining_nights)}泊 / ${escapeHtml(refInfo.max_nights)}泊</div>
      </div>
      <div class="kpi-item">
        <div class="kpi-label">有効期限</div>
        <div class="kpi-value">${escapeHtml(refInfo.expires_at || '設定なし')}</div>
      </div>
    `;
  }

  function renderAvailabilityCalendar(availData) {
    const facilities = availData.facilities || [];
    if (facilities.length === 0) {
      availabilityCalendarWrap.innerHTML = '<div style="padding:16px;" class="muted">契約施設が登録されていません。</div>';
      resFacilitySelect.innerHTML = '';
      return;
    }

    // 施設セレクトボックス更新
    resFacilitySelect.innerHTML = facilities
      .map(
        (f) =>
          `<option value="${escapeHtml(f.facility_id)}">${escapeHtml(f.name)}（${escapeHtml(f.area_label)}）</option>`
      )
      .join('');

    // 全日付リスト作成
    const dateSet = new Set();
    facilities.forEach((f) => {
      (f.slots || []).forEach((s) => dateSet.add(s.slot_date));
    });
    const dates = Array.from(dateSet).sort();

    if (dates.length > 0 && !resCheckinDate.value) {
      resCheckinDate.value = dates[0];
    }

    let html = '<table class="calendar-table"><thead><tr><th>契約施設（エリア）</th>';
    dates.forEach((d) => {
      html += `<th class="date-col">${escapeHtml(formatShortDate(d))}</th>`;
    });
    html += '</tr></thead><tbody>';

    facilities.forEach((f) => {
      const slotByDate = new Map((f.slots || []).map((s) => [s.slot_date, s]));
      html += `<tr><td><strong>${escapeHtml(f.name)}</strong><br><span class="muted">${escapeHtml(f.area_label)} / ${escapeHtml(f.facility_code)}</span></td>`;
      dates.forEach((d) => {
        const s = slotByDate.get(d);
        if (!s || s.remaining_slots <= 0) {
          html += `<td class="slot-cell"><button type="button" class="slot-btn slot-full" disabled><span class="mark">×</span><span class="rem">残0</span></button></td>`;
        } else {
          const cls = s.remaining_slots >= 2 ? 'slot-ok' : 'slot-few';
          html += `<td class="slot-cell">
            <button type="button" class="slot-btn ${cls}" data-facility-id="${escapeHtml(f.facility_id)}" data-slot-date="${escapeHtml(d)}">
              <span class="mark">${escapeHtml(s.mark)}</span>
              <span class="rem">残${escapeHtml(s.remaining_slots)}</span>
            </button>
          </td>`;
        }
      });
      html += '</tr>';
    });

    html += '</tbody></table>';
    availabilityCalendarWrap.innerHTML = html;

    // セルクリックで申込フォームへ自動セット
    availabilityCalendarWrap.querySelectorAll('.slot-btn:not(:disabled)').forEach((btn) => {
      btn.addEventListener('click', () => {
        availabilityCalendarWrap
          .querySelectorAll('.slot-selected')
          .forEach((el) => el.classList.remove('slot-selected'));
        btn.classList.add('slot-selected');
        resFacilitySelect.value = btn.dataset.facilityId;
        resCheckinDate.value = btn.dataset.slotDate;
        resFacilitySelect.focus();
      });
    });
  }

  function renderMyReservations(resList) {
    if (!resList || resList.length === 0) {
      myReservationsWrap.innerHTML =
        '<div style="padding:16px;" class="muted">この整理番号の予約履歴はまだありません。</div>';
      return;
    }

    let html = `<table>
      <thead>
        <tr>
          <th>受付番号</th>
          <th>施設名</th>
          <th>チェックイン日</th>
          <th>泊数</th>
          <th>ケア区分</th>
          <th>ステータス</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>`;

    resList.forEach((r) => {
      const canCancel = r.status === 'provisional' || r.status === 'confirmed';
      html += `<tr>
        <td><strong>${escapeHtml(r.reservation_code)}</strong></td>
        <td>${escapeHtml(r.facility_name)}</td>
        <td>${escapeHtml(r.checkin_date)}</td>
        <td>${escapeHtml(r.nights)}泊</td>
        <td>${escapeHtml(careTypeLabel(r.care_type))}</td>
        <td>${statusBadge(r.status)}</td>
        <td>${
          canCancel
            ? `<button type="button" class="btn btn-secondary btn-sm cancel-res-btn" data-code="${escapeHtml(r.reservation_code)}">キャンセル</button>`
            : '<span class="muted">-</span>'
        }</td>
      </tr>`;
    });

    html += '</tbody></table>';
    myReservationsWrap.innerHTML = html;

    myReservationsWrap.querySelectorAll('.cancel-res-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const code = btn.dataset.code;
        if (!window.confirm(`予約（${code}）をキャンセルしますか？`)) return;
        try {
          clearMessage();
          await apiRequest(`/public/reservations/${encodeURIComponent(code)}/cancel`, {
            method: 'PATCH',
            body: { ref_number: currentRefNumber },
          });
          showMessage('info', `予約（${code}）をキャンセルし、空き枠を戻しました。`);
          await loadAllForRef(currentRefNumber, false);
        } catch (err) {
          showMessage('error', formatApiError(err));
        }
      });
    });
  }

  async function loadAllForRef(refNumber, resetReceipt = true) {
    if (resetReceipt) hideReceipt();
    clearMessage();
    try {
      const refInfo = await apiRequest('/public/verify-ref', {
        method: 'POST',
        body: { ref_number: refNumber },
      });

      const [availData, myResData] = await Promise.all([
        apiRequest(`/public/availability?ref_number=${encodeURIComponent(refNumber)}`),
        apiRequest(`/public/reservations?ref_number=${encodeURIComponent(refNumber)}`),
      ]);

      currentRefNumber = refInfo.ref_number;
      currentAvailability = availData;

      renderRefSummary(refInfo);
      renderAvailabilityCalendar(availData);
      renderMyReservations(myResData.reservations || []);
      inquiryResultSection.classList.remove('hidden');
    } catch (err) {
      inquiryResultSection.classList.add('hidden');
      showMessage('error', formatApiError(err));
    }
  }

  refLookupForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const refVal = refNumberInput.value.trim();
    if (!refVal) return;
    await loadAllForRef(refVal, true);
  });

  document.querySelectorAll('.chip[data-ref]').forEach((chip) => {
    chip.addEventListener('click', async () => {
      refNumberInput.value = chip.dataset.ref;
      await loadAllForRef(chip.dataset.ref, true);
    });
  });

  reservationForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!currentRefNumber) {
      showMessage('warn', '先に整理番号を照会してください。');
      return;
    }

    clearMessage();
    hideReceipt();

    try {
      const confirmEmailVal = resConfirmEmail ? resConfirmEmail.value.trim() : '';
      const payload = {
        ref_number: currentRefNumber,
        facility_id: Number(resFacilitySelect.value),
        checkin_date: resCheckinDate.value,
        nights: Number(resNights.value),
        care_type: resCareType.value,
      };
      if (confirmEmailVal) {
        payload.confirm_email = confirmEmailVal;
      }
      const created = await apiRequest('/public/reservations', {
        method: 'POST',
        body: payload,
      });
      if (resConfirmEmail) {
        resConfirmEmail.value = '';
      }
      showReceipt(created);
      await loadAllForRef(currentRefNumber, false);
    } catch (err) {
      showMessage('error', formatApiError(err));
    }
  });

  refreshMyResBtn.addEventListener('click', async () => {
    if (currentRefNumber) {
      await loadAllForRef(currentRefNumber, false);
    }
  });
})();
