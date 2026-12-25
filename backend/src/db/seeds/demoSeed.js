const bcrypt = require('bcryptjs');
const { run, get, all, withImmediateTransaction } = require('../connection');
const { todayDateString, addDays, expandStayDates } = require('../../utils/date');

async function seedDemoData() {
  const nowIso = new Date().toISOString();
  const baseDate = todayDateString();

  const hospitalPassHash = await bcrypt.hash('HospitalPass123!', 10);
  const muniPassHash = await bcrypt.hash('MuniPass123!', 10);
  const adminRawPassword = (process.env.DEMO_ADMIN_PASSWORD || '').trim() || 'AdminPass123!';
  const adminPassHash = await bcrypt.hash(adminRawPassword, 10);

  await withImmediateTransaction(async (tx) => {
    // 1. 自治体マスタ（notify_emailは自治体窓口の組織通知先・デモダミー値）
    const municipalities = [
      { code: '43447', name: '南阿蘇村', notify_email: 'demo-notify-43447@example.invalid' },
      { code: '43442', name: '高森町', notify_email: 'demo-notify-43442@example.invalid' },
      { code: '43100', name: '熊本市', notify_email: '' },
    ];

    for (const m of municipalities) {
      await tx.run(
        `INSERT INTO municipalities (code, name, notify_email, is_active, created_at, updated_at)
         VALUES (?, ?, ?, 1, ?, ?)
         ON CONFLICT(code) DO UPDATE SET
           name = excluded.name,
           notify_email = COALESCE(NULLIF(municipalities.notify_email, ''), excluded.notify_email),
           updated_at = excluded.updated_at`,
        [m.code, m.name, m.notify_email || null, nowIso, nowIso]
      );
    }

    // 2. 受入施設マスタ（病院・助産院：notify_emailは施設窓口の組織通知先・デモダミー値）
    const facilities = [
      {
        facility_code: 'HOSP-001',
        name: '阿蘇産科クリニック',
        municipality_code: '43447',
        area_label: '阿蘇エリア',
        default_capacity: 3,
        notify_email: 'demo-notify-hosp001@example.invalid',
      },
      {
        facility_code: 'HOSP-002',
        name: '南阿蘇助産院',
        municipality_code: '43447',
        area_label: '南阿蘇エリア',
        default_capacity: 2,
        notify_email: 'demo-notify-hosp002@example.invalid',
      },
      {
        facility_code: 'HOSP-003',
        name: '高森マタニティホーム',
        municipality_code: '43442',
        area_label: '高森エリア',
        default_capacity: 2,
        notify_email: 'demo-notify-hosp003@example.invalid',
      },
      {
        facility_code: 'HOSP-004',
        name: '熊本広域母子ケアセンター',
        municipality_code: '43100',
        area_label: '熊本都市圏エリア',
        default_capacity: 4,
        notify_email: 'demo-notify-hosp004@example.invalid',
      },
    ];

    for (const f of facilities) {
      await tx.run(
        `INSERT INTO facilities (facility_code, name, municipality_code, area_label, default_capacity, notify_email, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
         ON CONFLICT(facility_code) DO UPDATE SET
           name = excluded.name,
           municipality_code = excluded.municipality_code,
           area_label = excluded.area_label,
           default_capacity = excluded.default_capacity,
           notify_email = COALESCE(NULLIF(facilities.notify_email, ''), excluded.notify_email),
           updated_at = excluded.updated_at`,
        [f.facility_code, f.name, f.municipality_code, f.area_label, f.default_capacity, f.notify_email, nowIso, nowIso]
      );
    }

    const facilityRows = await tx.all('SELECT id, facility_code FROM facilities');
    const facilityIdByCode = Object.fromEntries(facilityRows.map((r) => [r.facility_code, r.id]));

    // 3. 自治体×契約施設設定（自治体ごとに契約有無が異なる状態を作成）
    const contracts = [
      // 南阿蘇村 (43447): HOSP-001(ON), HOSP-002(ON), HOSP-003(OFF), HOSP-004(ON)
      { municipality_code: '43447', facility_code: 'HOSP-001', is_active: 1 },
      { municipality_code: '43447', facility_code: 'HOSP-002', is_active: 1 },
      { municipality_code: '43447', facility_code: 'HOSP-003', is_active: 0 },
      { municipality_code: '43447', facility_code: 'HOSP-004', is_active: 1 },
      // 高森町 (43442): HOSP-001(ON), HOSP-002(OFF), HOSP-003(ON), HOSP-004(ON)
      { municipality_code: '43442', facility_code: 'HOSP-001', is_active: 1 },
      { municipality_code: '43442', facility_code: 'HOSP-002', is_active: 0 },
      { municipality_code: '43442', facility_code: 'HOSP-003', is_active: 1 },
      { municipality_code: '43442', facility_code: 'HOSP-004', is_active: 1 },
    ];

    for (const c of contracts) {
      await tx.run(
        `INSERT INTO municipality_facility_contracts
           (municipality_code, facility_id, is_active, contract_start_date, contract_end_date, created_at, updated_at)
         VALUES (?, ?, ?, '2026-04-01', '2027-03-31', ?, ?)
         ON CONFLICT(municipality_code, facility_id) DO UPDATE SET
           is_active = excluded.is_active,
           updated_at = excluded.updated_at`,
        [c.municipality_code, facilityIdByCode[c.facility_code], c.is_active, nowIso, nowIso]
      );
    }

    // 4. 管理アカウント（病院ID / 自治体ID）
    const users = [
      { login_id: 'hosp_001', password_hash: hospitalPassHash, role: 'hospital', facility_id: facilityIdByCode['HOSP-001'], municipality_code: null },
      { login_id: 'hosp_002', password_hash: hospitalPassHash, role: 'hospital', facility_id: facilityIdByCode['HOSP-002'], municipality_code: null },
      { login_id: 'hosp_003', password_hash: hospitalPassHash, role: 'hospital', facility_id: facilityIdByCode['HOSP-003'], municipality_code: null },
      { login_id: 'hosp_004', password_hash: hospitalPassHash, role: 'hospital', facility_id: facilityIdByCode['HOSP-004'], municipality_code: null },
      { login_id: 'muni_43447', password_hash: muniPassHash, role: 'municipality', facility_id: null, municipality_code: '43447' },
      { login_id: 'muni_43442', password_hash: muniPassHash, role: 'municipality', facility_id: null, municipality_code: '43442' },
      { login_id: 'admin_root', password_hash: adminPassHash, role: 'system_admin', facility_id: null, municipality_code: null },
    ];

    for (const u of users) {
      await tx.run(
        `INSERT INTO users (login_id, password_hash, role, facility_id, municipality_code, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?)
         ON CONFLICT(login_id) DO NOTHING`,
        [u.login_id, u.password_hash, u.role, u.facility_id, u.municipality_code, nowIso, nowIso]
      );
    }

    const hosp1User = await tx.get('SELECT id FROM users WHERE login_id = ?', ['hosp_001']);

    // 5. 整理番号デモデータ（有効・利用済・期限切れ・停止中のバリエーション）
    const refNumbers = [
      { ref_number: '43447-2026-0001', municipality_code: '43447', fiscal_year: 2026, max_nights: 7, status: 'active', expires_at: '2027-03-31' },
      { ref_number: '43447-2026-0002', municipality_code: '43447', fiscal_year: 2026, max_nights: 7, status: 'active', expires_at: '2027-03-31' },
      { ref_number: '43447-2026-0003', municipality_code: '43447', fiscal_year: 2026, max_nights: 7, status: 'expired', expires_at: '2026-03-31' },
      { ref_number: '43447-2026-0004', municipality_code: '43447', fiscal_year: 2026, max_nights: 7, status: 'suspended', expires_at: '2027-03-31' },
      { ref_number: '43442-2026-0001', municipality_code: '43442', fiscal_year: 2026, max_nights: 5, status: 'active', expires_at: '2027-03-31' },
      { ref_number: '43442-2026-0002', municipality_code: '43442', fiscal_year: 2026, max_nights: 2, status: 'active', expires_at: '2027-03-31' },
    ];

    for (const r of refNumbers) {
      await tx.run(
        `INSERT INTO reference_numbers
           (ref_number, municipality_code, fiscal_year, max_nights, used_nights, status, issued_by_user_id, issued_at, expires_at, updated_at)
         VALUES (?, ?, ?, ?, 0, ?, NULL, ?, ?, ?)
         ON CONFLICT(ref_number) DO NOTHING`,
        [r.ref_number, r.municipality_code, r.fiscal_year, r.max_nights, r.status, nowIso, r.expires_at, nowIso]
      );
    }

    // 6. 日別空き枠（本日から14日分：○/△/× が混在するように設定）
    const slotPatterns = {
      'HOSP-001': [3, 2, 1, 0, 3, 2, 1, 3, 2, 2, 1, 0, 3, 2],
      'HOSP-002': [2, 1, 0, 2, 1, 2, 2, 1, 0, 2, 2, 1, 2, 1],
      'HOSP-003': [2, 2, 1, 1, 0, 2, 2, 1, 2, 1, 0, 2, 2, 2],
      'HOSP-004': [4, 3, 2, 1, 3, 4, 2, 0, 3, 3, 2, 1, 4, 3],
    };

    for (const [fCode, totals] of Object.entries(slotPatterns)) {
      const fId = facilityIdByCode[fCode];
      for (let i = 0; i < totals.length; i += 1) {
        const slotDate = addDays(baseDate, i);
        await tx.run(
          `INSERT INTO availability_slots (facility_id, slot_date, total_slots, reserved_slots, updated_by_user_id, updated_at)
           VALUES (?, ?, ?, 0, ?, ?)
           ON CONFLICT(facility_id, slot_date) DO NOTHING`,
          [fId, slotDate, totals[i], hosp1User ? hosp1User.id : null, nowIso]
        );
      }
    }

    // 7. デモ予約・利用実績（既存データがない場合のみ投入し、reserved_slots を整合させる）
    const existingRes = await tx.get('SELECT COUNT(*) AS cnt FROM reservations');
    if (existingRes && existingRes.cnt === 0) {
      const demoReservations = [
        {
          reservation_code: 'RSV-DEMO-0001',
          ref_number: '43447-2026-0002',
          municipality_code: '43447',
          facility_id: facilityIdByCode['HOSP-001'],
          checkin_date: addDays(baseDate, 1),
          nights: 2,
          status: 'confirmed',
          care_type: 'standard',
          consumes_slot: true,
        },
        {
          reservation_code: 'RSV-DEMO-0002',
          ref_number: '43442-2026-0001',
          municipality_code: '43442',
          facility_id: facilityIdByCode['HOSP-003'],
          checkin_date: addDays(baseDate, 2),
          nights: 1,
          status: 'provisional',
          care_type: 'breastfeeding_support',
          consumes_slot: true,
        },
        {
          reservation_code: 'RSV-DEMO-0003',
          ref_number: '43442-2026-0002',
          municipality_code: '43442',
          facility_id: facilityIdByCode['HOSP-004'],
          checkin_date: addDays(baseDate, -7),
          nights: 2,
          status: 'completed',
          care_type: 'standard',
          consumes_slot: false,
        },
      ];

      for (const r of demoReservations) {
        const inserted = await tx.run(
          `INSERT INTO reservations
             (reservation_code, ref_number, municipality_code, facility_id, checkin_date, nights, status, care_type, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            r.reservation_code,
            r.ref_number,
            r.municipality_code,
            r.facility_id,
            r.checkin_date,
            r.nights,
            r.status,
            r.care_type,
            nowIso,
            nowIso,
          ]
        );

        const dates = expandStayDates(r.checkin_date, r.nights);
        for (const stayDate of dates) {
          await tx.run(
            `INSERT INTO reservation_dates (reservation_id, facility_id, stay_date)
             VALUES (?, ?, ?)`,
            [inserted.lastID, r.facility_id, stayDate]
          );

          if (r.consumes_slot) {
            await tx.run(
              `UPDATE availability_slots
               SET reserved_slots = reserved_slots + 1, updated_at = ?
               WHERE facility_id = ? AND slot_date = ? AND reserved_slots < total_slots`,
              [nowIso, r.facility_id, stayDate]
            );
          }
        }

        // 整理番号の利用済泊数・上限到達（exhausted）を整合
        await tx.run(
          `UPDATE reference_numbers
           SET used_nights = MIN(max_nights, used_nights + ?),
               status = CASE
                 WHEN status = 'active' AND (used_nights + ?) >= max_nights THEN 'exhausted'
                 ELSE status
               END,
               updated_at = ?
           WHERE ref_number = ?`,
          [r.nights, r.nights, nowIso, r.ref_number]
        );
      }
    }
  });
}

module.exports = { seedDemoData };
