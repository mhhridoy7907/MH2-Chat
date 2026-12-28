/** MH2 Chat mailer. Jei Gmail e deploy korben, sei mail theke OTP jabe. Web app URL kauke deben na. */

var MAILS = { // subject, heading, lekha
  register: ['MH2 Chat OTP', 'Apnar account verify korun', 'Registration shesh korte app e ei OTP din.'],
  reset: ['MH2 Chat password reset OTP', 'Password reset korun', 'Notun password dite app e ei OTP din.'],
  approved: ['MH2 Chat account approved', 'Account approve hoyeche', 'Ekhon email ar password diye Login korun.'],
  rejected: ['MH2 Chat registration', 'Registration approve hoy nai', 'Dukkhito, apnar request approve kora jay nai.']
};

function doGet() { return reply({ ok: true, app: 'MH2 Chat Mailer' }); }

function doPost(e) {
  try {
    var d = JSON.parse(e.postData.contents);
    if (!MAILS.hasOwnProperty(d.type)) return reply({ ok: false, error: 'Unknown type' });
    var needsOtp = d.type === 'register' || d.type === 'reset';
    if (needsOtp && !/^\d{6}$/.test(d.otp)) return reply({ ok: false, error: 'Bad OTP' });
    // ek email e ghontay 6 tar beshi na (URL faas holeo spam kom hobe)
    var cache = CacheService.getScriptCache(), key = 'to_' + String(d.to).toLowerCase();
    var n = Number(cache.get(key) || 0);
    if (n >= 6) return reply({ ok: false, error: 'Ei email e onek mail gechhe, pore chesta korun' });
    cache.put(key, String(n + 1), 3600);
    send(String(d.to), MAILS[d.type], needsOtp ? d.otp : '');
    return reply({ ok: true });
  } catch (err) {
    console.error(err);
    return reply({ ok: false, error: 'Mail pathano jay nai' });
  }
}

function send(to, m, otp) {
  var code = otp ? '<div style="margin:22px 0;padding:16px;background:#eef4ff;border:1px dashed #2251D3;border-radius:12px;font-size:34px;font-weight:bold;letter-spacing:10px;color:#2251D3">' + otp + '</div>' +
    '<p style="font-size:13px;color:#6b7280">5 minute porjonto cholbe. Ei OTP kauke deben na.</p>' : '';
  var html = '<div style="background:#f2f5fb;padding:24px 12px;font-family:Arial,sans-serif">' +
    '<div style="max-width:420px;margin:auto;background:#fff;border-radius:16px;overflow:hidden;text-align:center">' +
    '<div style="background-color:#2251D3;background-image:linear-gradient(135deg,#2251D3,#30B7BB);padding:22px;color:#fff;font-size:24px;font-weight:bold">MH2 Chat</div>' +
    '<div style="padding:28px 22px"><h2 style="margin:0 0 10px;font-size:19px;color:#111827">' + m[1] + '</h2>' +
    '<p style="margin:0;font-size:15px;color:#374151">' + m[2] + '</p>' + code + '</div></div></div>';
  MailApp.sendEmail(to, m[0], m[2] + (otp ? ' OTP: ' + otp : ''), { name: 'MH2 Chat', htmlBody: html });
}

// Ekbar Run kore Allow din: nijer mail e test OTP ashbe
function testMail() {
  send(Session.getEffectiveUser().getEmail(), MAILS.register, '123456');
}

function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
