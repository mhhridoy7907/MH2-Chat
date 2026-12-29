/**
 * MH2 Chat - Email sender.
 * Request: { to, type, otp }
 */
const MAX_PER_HOUR = 10; // max emails per address per hour

const LOGO_URL = 'https://raw.githubusercontent.com/mhhridoy7907/MH2-Chat/main/mh2%20chat%20icon.png';
const OWNER_URL = 'https://raw.githubusercontent.com/mhhridoy7907/MH2-Chat/main/mh2%20hridoy.jpg';
const OWNER_NAME = 'MH2 Hridoy';

function doPost(e) {
  try {
    const b = JSON.parse(e.postData.contents);
    const to = String(b.to || '').trim().toLowerCase();
    if (!/^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(to)) return out({ ok: false, error: 'Invalid email address' });

    const cache = CacheService.getScriptCache();
    const count = Number(cache.get(to) || 0);
    if (count >= MAX_PER_HOUR) return out({ ok: false, error: 'Too many requests, please try again later' });

    const type = String(b.type || ''), otp = String(b.otp || '');
    const mail = buildMail(type, otp);
    if (!mail) return out({ ok: false, error: 'Unknown type: ' + type });

    MailApp.sendEmail(to, mail.subject, mail.text, { name: 'MH2 Chat', htmlBody: mail.html });
    cache.put(to, String(count + 1), 3600);
    console.log('Sent: ' + (type || 'otp'));
    return out({ ok: true });
  } catch (err) {
    console.error(err);
    return out({ ok: false, error: String(err.message || err) });
  }
}

function buildMail(type, otp) {
  if (/^\d{6}$/.test(otp)) {
    const reset = type === 'reset';
    const title = reset ? 'Reset your password' : 'Verify your email';
    const intro = reset
      ? 'Use this code to reset your MH2 Chat password.'
      : 'Welcome to MH2 Chat! Use this code to finish creating your account.';
    const note = 'This code expires in 5 minutes. Never share it with anyone. If you did not request it, you can ignore this email.';
    const box =
      '<div style="margin:24px 0 8px;padding:18px 8px;background:#eef5ff;border:2px dashed #2251d3;border-radius:14px;">' +
        '<div style="font:bold 36px Consolas,Menlo,monospace;letter-spacing:8px;color:#0b2a5b;-webkit-user-select:all;user-select:all;">' + otp + '</div>' +
      '</div>' +
      '<div style="font-size:13px;color:#5b6b85;">Press and hold the code (or double-click it) to copy.</div>';
    return {
      subject: otp + ' is your MH2 Chat verification code',
      text: title + '\n\n' + intro + '\n\nYour code: ' + otp + '\n\n' + note + '\n\n' + OWNER_NAME + ', App Owner',
      html: layout(title, intro, box, note, 'Your code is ' + otp + '. It expires in 5 minutes.')
    };
  }

  const messages = {
    approved: ['MH2 Chat: your account is approved', 'Account approved', 'Good news! Your MH2 Chat account is ready. Open the app and log in.'],
    rejected: ['MH2 Chat: your registration was not approved', 'Registration not approved', 'Sorry, your MH2 Chat registration request was not approved.']
  };
  if (!messages.hasOwnProperty(type)) return null;

  const m = messages[type];
  return {
    subject: m[0],
    text: m[1] + '\n\n' + m[2] + '\n\n' + OWNER_NAME + ', App Owner',
    html: layout(m[1], m[2], '', '', m[2])
  };
}

function layout(title, intro, box, note, preview) {
  return '' +
    '<div style="display:none;max-height:0;overflow:hidden;">' + preview + '</div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e8eef8;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;">' +
    '<tr><td align="center">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:440px;background:#ffffff;border-radius:20px;overflow:hidden;">' +
      '<tr><td style="height:8px;background:#2251d3;background-image:linear-gradient(90deg,#2251d3,#1cb5a8);font-size:0;">&nbsp;</td></tr>' +
      '<tr><td align="center" style="padding:28px 28px 26px;">' +
        '<img src="' + LOGO_URL + '" width="96" height="96" alt="MH2 Chat" style="display:block;border:0;border-radius:22px;">' +
        '<h1 style="margin:18px 0 8px;font-size:23px;color:#0b2a5b;">' + title + '</h1>' +
        '<p style="margin:0;font-size:15px;line-height:1.6;color:#33415c;">' + intro + '</p>' +
        box +
        (note ? '<p style="margin:22px 0 0;font-size:13px;line-height:1.6;color:#5b6b85;">' + note + '</p>' : '') +
      '</td></tr>' +
      '<tr><td style="padding:18px 28px;background:#0b2a5b;">' +
        '<table role="presentation" cellpadding="0" cellspacing="0"><tr>' +
          '<td style="padding-right:14px;"><img src="' + OWNER_URL + '" width="56" height="56" alt="' + OWNER_NAME + '" style="display:block;border-radius:28px;border:2px solid #ffffff;"></td>' +
          '<td style="font-size:13px;line-height:1.5;color:#b9c8e6;"><b style="font-size:16px;color:#ffffff;">' + OWNER_NAME + '</b><br>App Owner, MH2 Chat</td>' +
        '</tr></table>' +
      '</td></tr>' +
    '</table>' +
    '</td></tr></table>';
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* Run once: removes the old 1-minute timer and grants mail permission */
function setup() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  console.log('Timer removed. Emails left today: ' + MailApp.getRemainingDailyQuota());
}
