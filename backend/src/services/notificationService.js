const nodemailer = require('nodemailer');
const db = require('../db/connection');
const { recordAuditLog } = require('./auditService');

function getRuntimeMailConfig() {
  const smtpPort = Number(process.env.SMTP_PORT || 587);
  return {
    appBaseUrl: (process.env.APP_BASE_URL || 'https://postpartum-care-mvp.onrender.com').replace(
      /\/$/,
      ''
    ),
    notifyDefaultEmail: (process.env.NOTIFY_DEFAULT_EMAIL || '').trim(),
    smtpHost: (process.env.SMTP_HOST || '').trim(),
    smtpPort,
    smtpSecure: process.env.SMTP_SECURE === 'true' || smtpPort === 465,
    smtpUser: (process.env.SMTP_USER || '').trim(),
    smtpPass: process.env.SMTP_PASS || '',
    mailFrom: (process.env.MAIL_FROM || 'no-reply@postpartum-care.local').trim(),
  };
}

/**
 * ゼロPII 仮予約通知メールの件名・本文を生成する（自治体／病院共通）。
 * 氏名・住所・電話番号・利用者メールアドレス・健康情報等は一切含めない。
 */
function buildZeroPiiNotificationMessage(reservation, appBaseUrl, audience = 'municipality') {
  const isHospital = audience === 'hospital';
  const portalLabel = isHospital ? '病院管理画面' : '自治体管理画面';
  const portalUrl = `${appBaseUrl}/${isHospital ? 'hospital.html' : 'municipality.html'}`;
  const subject = `【産後ケア予約通知】新規仮予約（整理番号：${reservation.ref_number}）`;
  const text = [
    '宿泊型産後ケア事業にて新規のWeb仮予約が登録されました。',
    '',
    `整理番号: ${reservation.ref_number}`,
    `対象自治体コード: ${reservation.municipality_code}`,
    `受付番号: ${reservation.reservation_code}`,
    `予約施設: ${reservation.facility_name}`,
    `希望日: ${reservation.checkin_date}（${reservation.nights}泊）`,
    'ステータス: 仮予約（provisional）',
    '',
    `${portalLabel}URL:`,
    portalUrl,
    '',
    `詳細は${portalLabel}にログインしてご確認ください。`,
    '※本メールには個人情報は一切含まれていません。',
  ].join('\n');

  return { subject, text, portalUrl };
}

async function resolveMunicipalityNotifyEmail(municipalityCode, fallbackEmail) {
  const row = await db.get('SELECT notify_email FROM municipalities WHERE code = ?', [
    municipalityCode,
  ]);
  const dbEmail = row && row.notify_email ? String(row.notify_email).trim() : '';
  return dbEmail || fallbackEmail || '';
}

async function resolveFacilityNotifyEmail(facilityId, fallbackEmail) {
  const row = await db.get('SELECT notify_email FROM facilities WHERE id = ?', [facilityId]);
  const dbEmail = row && row.notify_email ? String(row.notify_email).trim() : '';
  return dbEmail || fallbackEmail || '';
}

async function dispatchZeroPiiEmail({
  reservation,
  audience,
  toEmail,
  targetType,
  targetId,
  actionPrefix,
  mailCfg,
}) {
  try {
    const { subject, text } = buildZeroPiiNotificationMessage(
      reservation,
      mailCfg.appBaseUrl,
      audience
    );

    // SMTP_HOST 未設定時はドライラン（疑似送信）としてコンソール＆監査ログへ記録
    if (!mailCfg.smtpHost) {
      console.log(
        `[notify:${audience}:dry-run] reservation=${reservation.reservation_code} ref=${reservation.ref_number} target=${targetId} recipient_configured=${Boolean(toEmail)} subject="${subject}"`
      );
      await recordAuditLog({
        actorType: 'public_ref',
        actorId: reservation.ref_number,
        action: `${actionPrefix}_DRY_RUN`,
        targetType,
        targetId,
      });
      return { audience, mode: 'dry_run', sent: false, recipient_configured: Boolean(toEmail) };
    }

    if (!toEmail) {
      console.warn(
        `[notify:${audience}:failed] No notify_email configured for ${targetType}=${targetId}`
      );
      await recordAuditLog({
        actorType: 'public_ref',
        actorId: reservation.ref_number,
        action: `${actionPrefix}_FAILED`,
        targetType,
        targetId: `${targetId}:NO_RECIPIENT`,
      });
      return { audience, mode: 'smtp', sent: false, reason: 'NO_RECIPIENT' };
    }

    const transporter = nodemailer.createTransport({
      host: mailCfg.smtpHost,
      port: mailCfg.smtpPort,
      secure: mailCfg.smtpSecure,
      auth: mailCfg.smtpUser ? { user: mailCfg.smtpUser, pass: mailCfg.smtpPass } : undefined,
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 5000,
    });

    await transporter.sendMail({
      from: mailCfg.mailFrom,
      to: toEmail,
      subject,
      text,
    });

    console.log(
      `[notify:${audience}:sent] reservation=${reservation.reservation_code} ref=${reservation.ref_number} target=${targetId}`
    );
    await recordAuditLog({
      actorType: 'public_ref',
      actorId: reservation.ref_number,
      action: `${actionPrefix}_SENT`,
      targetType,
      targetId,
    });
    return { audience, mode: 'smtp', sent: true };
  } catch (err) {
    console.error(
      `[notify:${audience}:failed] reservation=${reservation.reservation_code} target=${targetId} err=${err.message}`
    );
    try {
      await recordAuditLog({
        actorType: 'public_ref',
        actorId: reservation.ref_number,
        action: `${actionPrefix}_FAILED`,
        targetType,
        targetId,
      });
    } catch (_auditErr) {
      // Ignore secondary audit failure to guarantee non-blocking notification
    }
    return {
      audience,
      mode: mailCfg.smtpHost ? 'smtp' : 'dry_run',
      sent: false,
      error: err.message,
    };
  }
}

async function notifyMunicipalityOfReservation(reservation) {
  const mailCfg = getRuntimeMailConfig();
  const toEmail = await resolveMunicipalityNotifyEmail(
    reservation.municipality_code,
    mailCfg.notifyDefaultEmail
  );
  return dispatchZeroPiiEmail({
    reservation,
    audience: 'municipality',
    toEmail,
    targetType: 'municipality',
    targetId: `${reservation.municipality_code}:${reservation.reservation_code}`,
    actionPrefix: 'RESERVATION_NOTIFY',
    mailCfg,
  });
}

async function notifyHospitalOfReservation(reservation) {
  const mailCfg = getRuntimeMailConfig();
  const toEmail = await resolveFacilityNotifyEmail(
    reservation.facility_id,
    mailCfg.notifyDefaultEmail
  );
  return dispatchZeroPiiEmail({
    reservation,
    audience: 'hospital',
    toEmail,
    targetType: 'facility',
    targetId: `${reservation.facility_id}:${reservation.reservation_code}`,
    actionPrefix: 'HOSPITAL_NOTIFY',
    mailCfg,
  });
}

/**
 * 仮予約完了後に関係自治体および予約対象病院の両方へゼロPII通知を実行する。
 * いずれか一方が失敗しても他方を阻害せず、仮予約DB登録もロールバックしない。
 */
async function notifyOnProvisionalReservation(reservation) {
  const [municipalityResult, hospitalResult] = await Promise.all([
    notifyMunicipalityOfReservation(reservation).catch((err) => ({
      audience: 'municipality',
      sent: false,
      error: err.message,
    })),
    notifyHospitalOfReservation(reservation).catch((err) => ({
      audience: 'hospital',
      sent: false,
      error: err.message,
    })),
  ]);
  return { municipality: municipalityResult, hospital: hospitalResult };
}

module.exports = {
  buildZeroPiiNotificationMessage,
  notifyMunicipalityOfReservation,
  notifyHospitalOfReservation,
  notifyOnProvisionalReservation,
};
