/**
 * CI Smoke & Regression Test Suite (E2E / RBAC / Concurrency / Ticket Lifecycle / Zero-PII)
 * 外部テストフレームワーク不要・Node.js標準機能のみでローカル/GitHub Actions双方で実行可能。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const PROJECT_DIR = path.resolve(__dirname, '../..');
const TEST_PORT = Number(process.env.CI_TEST_PORT || 3199);
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;
const TEST_DB_PATH = path.resolve(PROJECT_DIR, 'backend/data/ci_smoke_test.sqlite');
const TEST_JWT_SECRET =
  process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32
    ? process.env.JWT_SECRET
    : crypto.randomBytes(32).toString('hex');

const testEnv = {
  ...process.env,
  PORT: String(TEST_PORT),
  NODE_ENV: 'production',
  TRUST_PROXY: '1',
  DB_CLIENT: 'sqlite',
  SQLITE_DB_PATH: TEST_DB_PATH,
  JWT_SECRET: TEST_JWT_SECRET,
  CORS_ORIGIN: BASE_URL,
  PUBLIC_RATE_LIMIT_MAX: '500',
  AUTH_RATE_LIMIT_MAX: '500',
  SMTP_HOST: '',
};

function cleanupTestDb() {
  for (const suffix of ['', '-wal', '-shm']) {
    const target = `${TEST_DB_PATH}${suffix}`;
    if (fs.existsSync(target)) {
      fs.unlinkSync(target);
    }
  }
}

function runNodeScript(relPath) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [relPath], {
      cwd: PROJECT_DIR,
      env: testEnv,
      stdio: 'pipe',
    });
    let stderr = '';
    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${relPath} exited with code ${code}: ${stderr}`));
    });
  });
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function req(method, urlPath, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${BASE_URL}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  const buf = Buffer.from(await res.arrayBuffer());
  const text = buf.toString('utf8');
  let data = text;
  if (contentType.includes('application/json')) {
    try {
      data = JSON.parse(text);
    } catch (_e) {
      data = text;
    }
  }
  return { status: res.status, buf, text, data };
}

async function waitForHealth(retries = 25) {
  for (let i = 0; i < retries; i += 1) {
    try {
      const r = await req('GET', '/api/health');
      if (r.status === 200) return r;
    } catch (_e) {
      // retry
    }
    await sleep(200);
  }
  throw new Error('Server did not become healthy in time');
}

async function main() {
  cleanupTestDb();

  // 1. DBマイグレーション & シード冪等性チェック（2回連続実行）
  await runNodeScript('backend/src/db/init.js');
  await runNodeScript('backend/src/db/seed.js');
  await runNodeScript('backend/src/db/seed.js');

  const serverProc = spawn(process.execPath, ['backend/src/server.js'], {
    cwd: PROJECT_DIR,
    env: testEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let serverOut = '';
  let serverErr = '';
  serverProc.stdout.on('data', (d) => {
    serverOut += d.toString();
  });
  serverProc.stderr.on('data', (d) => {
    serverErr += d.toString();
  });

  const results = [];
  const check = (name, ok, detail) => {
    results.push({ name, ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'} | ${name} | ${detail}`);
  };

  try {
    const health = await waitForHealth();
    check('GET /api/health (production + zero_pii)', health.status === 200 && health.data.zero_pii === true, `status=${health.status}`);

    // 2. 静的配信・ゼロPII・CSP準拠（インラインonclick不使用）
    for (const p of ['/', '/hospital.html', '/municipality.html', '/admin.html', '/css/style.css', '/js/api.js', '/js/public.js', '/js/hospital.js', '/js/municipality.js', '/js/admin.js']) {
      const r = await req('GET', p);
      const noInline = p.endsWith('.html') || p === '/' ? !r.text.includes('onclick=') : true;
      check(`STATIC ${p}`, r.status === 200 && r.text.length > 100 && noInline, `status=${r.status}`);
    }

    // 3. 利用者照会・連泊仮予約・同時リクエスト排他制御（201 & 409）
    const avail = await req('GET', '/api/public/availability?ref_number=43447-2026-0001');
    const hosp1 = avail.data.facilities.find((f) => f.facility_code === 'HOSP-001');
    const hosp2 = avail.data.facilities.find((f) => f.facility_code === 'HOSP-002');
    const secretApplicantEmail = 'secret-applicant-pii@example.invalid';
    const created2N = await req('POST', '/api/public/reservations', {
      body: {
        ref_number: '43447-2026-0001',
        facility_id: hosp1.facility_id,
        checkin_date: hosp1.slots[4].slot_date,
        nights: 2,
        care_type: 'standard',
        confirm_email: secretApplicantEmail,
      },
    });
    check(
      'Public 連泊仮予約 (201 / confirm_emailレスポンス非露出)',
      created2N.status === 201 && !created2N.text.includes(secretApplicantEmail),
      `code=${created2N.data.reservation_code}`
    );

    const tightSlot = hosp2.slots.find((s) => s.remaining_slots === 1);
    const [c1, c2] = await Promise.all([
      req('POST', '/api/public/reservations', {
        body: { ref_number: '43447-2026-0001', facility_id: hosp2.facility_id, checkin_date: tightSlot.slot_date, nights: 1 },
      }),
      req('POST', '/api/public/reservations', {
        body: { ref_number: '43447-2026-0002', facility_id: hosp2.facility_id, checkin_date: tightSlot.slot_date, nights: 1 },
      }),
    ]);
    const pair = [c1.status, c2.status].sort((a, b) => a - b);
    check('Public 同時仮予約排他制御 (201 & 409)', pair[0] === 201 && pair[1] === 409, `statuses=${pair.join(',')}`);

    // 4. 病院 RBAC
    const hospLogin = await req('POST', '/api/auth/login', {
      body: { login_id: 'hosp_001', password: 'HospitalPass123!' },
    });
    const hospToken = hospLogin.data.token;
    const hospConfirm = await req(
      'PATCH',
      `/api/hospital/facilities/1/reservations/${created2N.data.id}/status`,
      { token: hospToken, body: { status: 'confirmed' } }
    );
    const hospCross = await req('GET', '/api/hospital/facilities/2/reservations', { token: hospToken });
    const hospAdmin = await req('GET', '/api/admin/users', { token: hospToken });
    check(
      'Hospital 確定更新(200) / 他施設(403) / AdminAPI(403)',
      hospConfirm.status === 200 && hospCross.status === 403 && hospAdmin.status === 403,
      `confirm=${hospConfirm.status}, cross=${hospCross.status}, admin=${hospAdmin.status}`
    );

    // 5. 自治体 RBAC + CSV + 整理番号ライフサイクル
    const muniLogin = await req('POST', '/api/auth/login', {
      body: { login_id: 'muni_43447', password: 'MuniPass123!' },
    });
    const muniToken = muniLogin.data.token;
    const muniCsv = await req('GET', '/api/municipality/43447/reservations/csv', { token: muniToken });
    const hasBom = muniCsv.buf[0] === 0xef && muniCsv.buf[1] === 0xbb && muniCsv.buf[2] === 0xbf;
    const muniCross = await req('GET', '/api/municipality/43442/reservations', { token: muniToken });
    const muniAdmin = await req('GET', '/api/admin/municipalities', { token: muniToken });
    check(
      'Municipality BOM付CSV(200) / 他自治体(403) / AdminAPI(403)',
      muniCsv.status === 200 && hasBom && muniCross.status === 403 && muniAdmin.status === 403,
      `csvBom=${hasBom}, cross=${muniCross.status}, admin=${muniAdmin.status}`
    );

    const bulk = await req('POST', '/api/municipality/43447/reference-numbers/bulk', {
      token: muniToken,
      body: { fiscal_year: 2026, count: 2, max_nights: 2, expires_at: '2027-03-31' },
    });
    const newRef = bulk.data.reference_numbers[0].ref_number;
    const overMax = await req('POST', '/api/public/reservations', {
      body: { ref_number: newRef, facility_id: 1, checkin_date: hosp1.slots[4].slot_date, nights: 3 },
    });
    const susp = await req('PATCH', `/api/municipality/43447/reference-numbers/${newRef}`, {
      token: muniToken,
      body: { status: 'suspended' },
    });
    const verifySusp = await req('POST', '/api/public/verify-ref', { body: { ref_number: newRef } });
    check(
      'Ticket ライフサイクル (一括発行201 / 上限超過400 / 停止403)',
      bulk.status === 201 &&
        overMax.status === 400 &&
        susp.status === 200 &&
        verifySusp.status === 403 &&
        verifySusp.data.error?.code === 'REF_NUMBER_SUSPENDED',
      `bulk=${bulk.status}, over=${overMax.data.error?.code}, susp=${verifySusp.data.error?.code}`
    );

    // 6. system_admin マスタ・アカウント発行・無効化即時401・監査ログゼロPII
    const adminLogin = await req('POST', '/api/auth/login', {
      body: { login_id: 'admin_root', password: 'AdminPass123!' },
    });
    const adminToken = adminLogin.data.token;
    const newMuni = await req('POST', '/api/admin/municipalities', {
      token: adminToken,
      body: { code: '43214', name: '阿蘇市', is_active: true },
    });
    const issuedUser = await req('POST', '/api/admin/users', {
      token: adminToken,
      body: { login_id: 'muni_43214', password: 'CiTestPass99!', role: 'municipality', municipality_code: '43214' },
    });
    const userLogin = await req('POST', '/api/auth/login', {
      body: { login_id: 'muni_43214', password: 'CiTestPass99!' },
    });
    await req('PATCH', `/api/admin/users/${issuedUser.data.id}/status`, {
      token: adminToken,
      body: { is_active: false },
    });
    const revokedMe = await req('GET', '/api/auth/me', { token: userLogin.data.token });
    const auditRes = await req('GET', '/api/admin/audit-logs?limit=50', { token: adminToken });
    const noSecretLeak = !JSON.stringify(auditRes.data).includes('CiTestPass99!');
    check(
      'SystemAdmin 登録・発行・無効化即時401・監査ログゼロPII',
      newMuni.status === 201 &&
        issuedUser.status === 201 &&
        userLogin.status === 200 &&
        revokedMe.status === 401 &&
        auditRes.status === 200 &&
        noSecretLeak,
      `muni=${newMuni.status}, user=${issuedUser.status}, revoked=${revokedMe.status}, noLeak=${noSecretLeak}`
    );

    // 7. 通知先メールアドレス設定API（複数宛先カンマ区切り & 自治体/病院 RBAC 403）
    const muniNotifyUpd = await req('PUT', '/api/municipality/43447/notification-settings', {
      token: muniToken,
      body: { notify_email: 'desk1@example.invalid, desk2@example.invalid' },
    });
    const muniNotifyCross = await req('PUT', '/api/municipality/43442/notification-settings', {
      token: muniToken,
      body: { notify_email: 'hijack@example.invalid' },
    });
    const hospNotifyUpd = await req('PUT', '/api/hospital/facilities/1/notification-settings', {
      token: hospToken,
      body: { notify_email: 'hosp1-a@example.invalid, hosp1-b@example.invalid' },
    });
    const hospNotifyCross = await req('GET', '/api/hospital/facilities/2/notification-settings', {
      token: hospToken,
    });
    check(
      'Notify 設定API（自組織複数宛先200 / 他自治体403 / 他施設403）',
      muniNotifyUpd.status === 200 &&
        muniNotifyUpd.data.notify_email === 'desk1@example.invalid, desk2@example.invalid' &&
        muniNotifyCross.status === 403 &&
        hospNotifyUpd.status === 200 &&
        hospNotifyUpd.data.notify_email === 'hosp1-a@example.invalid, hosp1-b@example.invalid' &&
        hospNotifyCross.status === 403,
      `muniUpd=${muniNotifyUpd.status}, muniCross=${muniNotifyCross.status}, hospUpd=${hospNotifyUpd.status}, hospCross=${hospNotifyCross.status}`
    );

    // 8. 仮予約時の自治体＋病院＋申込者（任意）同時通知（ドライラン記録・ゼロPII厳守確認）
    const muniDryLogs = (auditRes.data.audit_logs || []).filter(
      (a) => a.action === 'RESERVATION_NOTIFY_DRY_RUN'
    );
    const hospDryLogs = (auditRes.data.audit_logs || []).filter(
      (a) => a.action === 'HOSPITAL_NOTIFY_DRY_RUN'
    );
    const applicantDryLogs = (auditRes.data.audit_logs || []).filter(
      (a) => a.action === 'APPLICANT_NOTIFY_DRY_RUN'
    );
    const muniDryMatched = muniDryLogs.some((a) =>
      String(a.target_id).includes(created2N.data.reservation_code)
    );
    const hospDryMatched = hospDryLogs.some((a) =>
      String(a.target_id).includes(created2N.data.reservation_code)
    );
    const applicantDryMatched = applicantDryLogs.some((a) =>
      String(a.target_id).includes(created2N.data.reservation_code)
    );
    const noEmailInAudit = !JSON.stringify([
      ...muniDryLogs,
      ...hospDryLogs,
      ...applicantDryLogs,
    ]).includes('@');
    const noApplicantEmailInConsole =
      !serverOut.includes(secretApplicantEmail) && !serverErr.includes(secretApplicantEmail);
    const myResCheck = await req('GET', '/api/public/reservations?ref_number=43447-2026-0001');
    const noApplicantEmailInDbRes = !myResCheck.text.includes(secretApplicantEmail);
    check(
      'Notify 自治体＋病院＋申込者ドライラン記録 (宛先非保存・ログ非露出)',
      muniDryMatched &&
        hospDryMatched &&
        applicantDryMatched &&
        noEmailInAudit &&
        noApplicantEmailInConsole &&
        noApplicantEmailInDbRes,
      `muni=${muniDryMatched}, hosp=${hospDryMatched}, applicant=${applicantDryMatched}, noLeak=${noEmailInAudit && noApplicantEmailInConsole && noApplicantEmailInDbRes}`
    );

    // 9. 通知失敗時（到達不能SMTP）でも仮予約が201成功＆自治体・病院双方の失敗監査ログ記録
    const failPort = TEST_PORT + 1;
    const failBaseUrl = `http://127.0.0.1:${failPort}`;
    const failProc = spawn(process.execPath, ['backend/src/server.js'], {
      cwd: PROJECT_DIR,
      env: {
        ...testEnv,
        PORT: String(failPort),
        CORS_ORIGIN: failBaseUrl,
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: '1',
        SMTP_SECURE: 'false',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      for (let i = 0; i < 25; i += 1) {
        try {
          const h = await fetch(`${failBaseUrl}/api/health`);
          if (h.status === 200) break;
        } catch (_e) {
          // wait
        }
        await sleep(200);
      }
      const failRes = await fetch(`${failBaseUrl}/api/public/reservations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ref_number: '43447-2026-0001',
          facility_id: hosp1.facility_id,
          checkin_date: hosp1.slots[7].slot_date,
          nights: 1,
          care_type: 'standard',
          confirm_email: secretApplicantEmail,
        }),
      });
      const failJson = await failRes.json();
      const afterFailAudit = await req('GET', '/api/admin/audit-logs?limit=20', {
        token: adminToken,
      });
      const muniFailLogged = (afterFailAudit.data.audit_logs || []).some(
        (a) =>
          a.action === 'RESERVATION_NOTIFY_FAILED' &&
          String(a.target_id).includes(failJson.reservation_code)
      );
      const hospFailLogged = (afterFailAudit.data.audit_logs || []).some(
        (a) =>
          a.action === 'HOSPITAL_NOTIFY_FAILED' &&
          String(a.target_id).includes(failJson.reservation_code)
      );
      const applicantFailLogged = (afterFailAudit.data.audit_logs || []).some(
        (a) =>
          a.action === 'APPLICANT_NOTIFY_FAILED' &&
          String(a.target_id).includes(failJson.reservation_code)
      );
      const noFailEmailLeak = !afterFailAudit.text.includes(secretApplicantEmail);
      check(
        'Notify SMTP失敗時も仮予約201成功 & 3者失敗ログ記録(ゼロPII)',
        failRes.status === 201 &&
          Boolean(failJson.reservation_code) &&
          muniFailLogged &&
          hospFailLogged &&
          applicantFailLogged &&
          noFailEmailLeak,
        `status=${failRes.status}, muni=${muniFailLogged}, hosp=${hospFailLogged}, applicant=${applicantFailLogged}, noLeak=${noFailEmailLeak}`
      );
    } finally {
      failProc.kill('SIGINT');
      await sleep(200);
    }

    const failed = results.filter((r) => !r.ok);
    console.log(`\nCI Smoke Summary: ${results.length - failed.length}/${results.length} passed.`);
    if (failed.length > 0) {
      if (serverErr) console.error('[server stderr]', serverErr);
      process.exitCode = 1;
    }
  } finally {
    serverProc.kill('SIGINT');
    await sleep(300);
    cleanupTestDb();
  }
}

main().catch((err) => {
  console.error('[ci-smoke] Fatal:', err);
  cleanupTestDb();
  process.exit(1);
});
