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

function buildApplicantConfirmationMessage(reservation, appBaseUrl) {
  const inquiryUrl = `${appBaseUrl}/`;
  const subject = `【産後ケアWeb仮予約】受付完了のご案内（整理番号：${reservation.ref_number}）`;
  const text = [
    '宿泊型産後ケア事業のWeb仮予約を受け付けました。',
    '',
    `整理番号: ${reservation.ref_number}`,
    `受付番号: ${reservation.reservation_code}`,
    `予約施設: ${reservation.facility_name}`,
    `希望日: ${reservation.checkin_date}（${reservation.nights}泊）`,
    'ステータス: 仮予約受付（provisional）',
    '',
    '予約状況の照会画面URL:',
    inquiryUrl,
    '',
    '※本メールアドレスはシステムに保存されていません。',
    '※本メールには氏名等の個人情報は一切含まれていません。',
  ].join('\n');

  return { subject, text, inquiryUrl };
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

async function notifyApplicantOfReservation(reservation, applicantEmail) {
  if (!applicantEmail) {
    return { audience: 'applicant', mode: 'skipped', sent: false };
  }

  const mailCfg = getRuntimeMailConfig();
  const targetId = reservation.reservation_code;

  try {
    const { subject, text } = buildApplicantConfirmationMessage(reservation, mailCfg.appBaseUrl);

    // ゼロPII厳守：宛先アドレス自体はコンソールログにも監査ログにも一切出力・保存しない
    if (!mailCfg.smtpHost) {
      console.log(
        `[notify:applicant:dry-run] reservation=${reservation.reservation_code} ref=${reservation.ref_number} applicant_notify=dry_run`
      );
      await recordAuditLog({
        actorType: 'public_ref',
        actorId: reservation.ref_number,
        action: 'APPLICANT_NOTIFY_DRY_RUN',
        targetType: 'reservation',
        targetId,
      });
      return { audience: 'applicant', mode: 'dry_run', sent: false };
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
      to: applicantEmail,
      subject,
      text,
    });

    console.log(
      `[notify:applicant:sent] reservation=${reservation.reservation_code} ref=${reservation.ref_number} applicant_notify=sent`
    );
    await recordAuditLog({
      actorType: 'public_ref',
      actorId: reservation.ref_number,
      action: 'APPLICANT_NOTIFY_SENT',
      targetType: 'reservation',
      targetId,
    });
    return { audience: 'applicant', mode: 'smtp', sent: true };
  } catch (err) {
    console.error(
      `[notify:applicant:failed] reservation=${reservation.reservation_code} applicant_notify=failed code=${err.code || 'SMTP_ERROR'}`
    );
    try {
      await recordAuditLog({
        actorType: 'public_ref',
        actorId: reservation.ref_number,
        action: 'APPLICANT_NOTIFY_FAILED',
        targetType: 'reservation',
        targetId,
      });
    } catch (_auditErr) {
      // Ignore secondary audit failure
    }
    return { audience: 'applicant', mode: mailCfg.smtpHost ? 'smtp' : 'dry_run', sent: false };
  }
}

/**
 * 仮予約完了後に関係自治体・予約対象病院（および任意で申込者確認メール）へゼロPII通知を実行する。
 * 申込者メールアドレスはメモリ上での送信のみに使用し、DB・ログへは一切保存・出力しない。
 * いずれか一方が失敗しても他方を阻害せず、仮予約DB登録もロールバックしない。
 */
async function notifyOnProvisionalReservation(reservation, options = {}) {
  const applicantEmail = options.applicantEmail || null;
  const tasks = [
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
  ];

  if (applicantEmail) {
    tasks.push(
      notifyApplicantOfReservation(reservation, applicantEmail).catch(() => ({
        audience: 'applicant',
        sent: false,
      }))
    );
  }

  const [municipalityResult, hospitalResult, applicantResult] = await Promise.all(tasks);
  return {
    municipality: municipalityResult,
    hospital: hospitalResult,
    applicant: applicantResult || { audience: 'applicant', mode: 'skipped', sent: false },
  };
}

module.exports = {
  buildZeroPiiNotificationMessage,
  buildApplicantConfirmationMessage,
  notifyMunicipalityOfReservation,
  notifyHospitalOfReservation,
  notifyApplicantOfReservation,
  notifyOnProvisionalReservation,
};
