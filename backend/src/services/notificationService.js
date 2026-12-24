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
 * ゼロPII 仮予約通知メールの件名・本文を生成する。
 * 氏名・住所・電話番号・利用者メールアドレス・健康情報等は一切含めない。
 */
function buildZeroPiiNotificationMessage(reservation, appBaseUrl) {
  const municipalityUrl = `${appBaseUrl}/municipality.html`;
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
    '自治体管理画面URL:',
    municipalityUrl,
    '',
    '詳細は自治体管理画面にログインしてご確認ください。',
    '※本メールには個人情報は一切含まれていません。',
  ].join('\n');

  return { subject, text, municipalityUrl };
}

async function resolveMunicipalityNotifyEmail(municipalityCode, fallbackEmail) {
  const row = await db.get('SELECT notify_email FROM municipalities WHERE code = ?', [
    municipalityCode,
  ]);
  const dbEmail = row && row.notify_email ? String(row.notify_email).trim() : '';
  return dbEmail || fallbackEmail || '';
}

/**
 * 仮予約完了後の関係自治体向けメール通知（ゼロPII）。
 * 通知失敗時も例外を外へ投げず、仮予約のDB登録やAPI成功応答には一切影響させない。
 */
async function notifyMunicipalityOfReservation(reservation) {
  const mailCfg = getRuntimeMailConfig();
  const targetId = `${reservation.municipality_code}:${reservation.reservation_code}`;

  try {
    const toEmail = await resolveMunicipalityNotifyEmail(
      reservation.municipality_code,
      mailCfg.notifyDefaultEmail
    );
    const { subject, text } = buildZeroPiiNotificationMessage(reservation, mailCfg.appBaseUrl);

    // SMTP_HOST 未設定時はドライラン（疑似送信）としてコンソール＆監査ログへ記録
    if (!mailCfg.smtpHost) {
      console.log(
        `[notify:dry-run] reservation=${reservation.reservation_code} ref=${reservation.ref_number} muni=${reservation.municipality_code} recipient_configured=${Boolean(toEmail)} subject="${subject}"`
      );
      await recordAuditLog({
        actorType: 'public_ref',
        actorId: reservation.ref_number,
        action: 'RESERVATION_NOTIFY_DRY_RUN',
        targetType: 'municipality',
        targetId,
      });
      return { mode: 'dry_run', sent: false, recipient_configured: Boolean(toEmail) };
    }

    if (!toEmail) {
      console.warn(
        `[notify:failed] No notify_email configured for municipality=${reservation.municipality_code} (reservation=${reservation.reservation_code})`
      );
      await recordAuditLog({
        actorType: 'public_ref',
        actorId: reservation.ref_number,
        action: 'RESERVATION_NOTIFY_FAILED',
        targetType: 'municipality',
        targetId: `${targetId}:NO_RECIPIENT`,
      });
      return { mode: 'smtp', sent: false, reason: 'NO_RECIPIENT' };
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
      `[notify:sent] reservation=${reservation.reservation_code} ref=${reservation.ref_number} muni=${reservation.municipality_code}`
    );
    await recordAuditLog({
      actorType: 'public_ref',
      actorId: reservation.ref_number,
      action: 'RESERVATION_NOTIFY_SENT',
      targetType: 'municipality',
      targetId,
    });
    return { mode: 'smtp', sent: true };
  } catch (err) {
    console.error(
      `[notify:failed] reservation=${reservation.reservation_code} muni=${reservation.municipality_code} err=${err.message}`
    );
    try {
      await recordAuditLog({
        actorType: 'public_ref',
        actorId: reservation.ref_number,
        action: 'RESERVATION_NOTIFY_FAILED',
        targetType: 'municipality',
        targetId,
      });
    } catch (_auditErr) {
      // Ignore secondary audit failure to guarantee non-blocking notification
    }
    return { mode: mailCfg.smtpHost ? 'smtp' : 'dry_run', sent: false, error: err.message };
  }
}

module.exports = {
  buildZeroPiiNotificationMessage,
  notifyMunicipalityOfReservation,
};
