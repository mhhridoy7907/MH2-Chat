import { initializeApp } from 'http************************app.js';
import { getAuth, signInWithCustomToken, signOut, onAuthStateChanged }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { getDatabase, ref, get, set, update, remove, push, onValue, onChildAdded, onChildChanged, onDisconnect,
  serverTimestamp, query, orderByChild, startAt, endAt, equalTo, limitToFirst, limitToLast }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';
import { API_URL, DATA_TTL_MIN, STATUS_TTL_HOUR, chatConfig } from './config.js';
import { COUNTRIES, flag } from './countries.js';
import * as drive from './backup.js';
import { openStore, allMsgs, putMsg, delMsg, getKv, setKv } from './store.js';

const VAPID_KEY = 'BP*********************************CFck';
const chatApp = initializeApp({ ...chatConfig, messagingSenderId: '5470****3' });
const auth = getAuth(chatApp);
const db = getDatabase(chatApp);
const R = p => ref(db, p);

/* ================= small helpers ================= */
const $ = s => document.querySelector(s);
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));
  return el;
}
const ICONS = {
  chat: 'M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5z', status: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  people: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 7M18 14a7 7 0 0 1 4 7',
  settings: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M16 4v4M10 10v4M18 16v4',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0', lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
  cloud: 'M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8z', phone: 'M7 2h10v20H7zM11 18h2', data: 'M4 6c0-4 16-4 16 0s-16 4-16 0v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0',
  refresh: 'M20 11a8 8 0 1 0-2 6M20 5v6h-6', logout: 'M10 4H4v16h6M15 8l4 4-4 4M19 12H9', image: 'M4 4h16v16H4zM4 17l5-5 4 4 3-3 4 4M15 8h.01',
  undo: 'M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6', down: 'M12 4v12M6 11l6 6 6-6M4 21h16', up: 'M12 20V8M6 13l6-6 6 6M4 3h16', trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14',
  clip: 'M20 11l-8 8a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8', smile: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 14a5 5 0 0 0 8 0M9 9h.01M15 9h.01',
  once: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM10 9l2-2v10', mic: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v3', send: 'M3 4l18 8-18 8 3-8zM6 12h9',
  back: 'M15 5l-7 7 7 7', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5', info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v6M12 7h.01'
};
function ico(name) {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="svgico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
  return t.content.firstChild;
}
function toast(text) {
  const el = h('div', {}, text);
  $('#toast').replaceChildren(el);
  setTimeout(() => el.remove(), 3500);
}
const time = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const day = t => new Date(t).toDateString() === new Date().toDateString() ? time(t) : new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' });
const lsGet = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const lsSet = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
const safeUrl = u => typeof u === 'string' && /^(https:\/\/|data:(image|audio|video)\/|data:application\/octet-stream;)/.test(u) ? u : '';

function avatar(name, photo, cls = '') {
  const el = h('div', { class: 'avatar ' + cls }, (name || '?').trim().charAt(0).toUpperCase());
  if (safeUrl(photo)) el.append(h('img', { src: photo, alt: '', referrerPolicy: 'no-referrer', onerror: e => e.target.remove() }));
  return el;
}

/* ================= state ================= */
let S;
function freshState() {
  return { me: null, profile: {}, details: {}, contacts: {}, requests: {}, blocks: {}, reply: {}, groups: {}, people: {}, presence: {},
    statuses: {}, typing: {}, openPeople: {}, msgs: new Map(), tab: 'chats', chat: null, connected: false,
    offset: 0, offs: [], subs: {}, banned: null, muted: false, started: false, settings: { lastSeen: true, receipts: true, notify: false } };
}
S = freshState();
const now = () => Date.now() + S.offset;
const nameOf = uid => uid === S.me?.uid ? 'You' : S.people[uid]?.name || 'User';
const photoOf = uid => S.people[uid]?.photo || '';
const isGroup = id => id.startsWith('g:');
const chatTitle = id => isGroup(id) ? S.groups[id.slice(2)]?.name || 'Group' : nameOf(id);
const canMessage = uid => !S.banned && !S.muted && !S.blocks[uid] && (S.me.admin || S.contacts[uid] || S.reply[uid] || S.people[uid]?.open || S.people[uid]?.owner);
const online = uid => S.connected && !!S.presence[uid]?.online;

/* ================= auth screens ================= */
function deviceId() {
  let d = lsGet('mh2.device');
  if (!d) lsSet('mh2.device', d = crypto.randomUUID());
  return d;
}
let lastGeo = null;
/** phone er location chay; user popup e somoy nileo wait kore */
const locate = (timeout = 30000) => new Promise((ok, no) => {
  if (!navigator.geolocation) return no({ code: 2 });
  navigator.geolocation.getCurrentPosition(p => ok(lastGeo = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }),
    no, { enableHighAccuracy: false, timeout, maximumAge: 600000 });
});
const getGeo = () => lastGeo ? Promise.resolve(lastGeo)
  : new Promise(ok => { setTimeout(() => ok(null), 10000); locate(8000).then(ok, () => ok(null)); });
const tick = () => h('img', { src: 'assets/verify.png', class: 'verify-badge', alt: 'Verified', style: 'width:16px;height:16px;margin-left:4px;vertical-align:-3px' });
const badge = uid => S.verified?.[uid] || S.people[uid]?.owner ? tick() : null;

function officialSheet() {
  const list = Object.values(S.official || {}).sort((a, b) => b.at - a.at);
  lsSet('mh2.offSeen', list[0]?.at || 0);
  sheet(h('h2', { class: 'link' }, 'MH2 Chat', tick()), h('small', { class: 'link' }, 'Official message. You cannot reply here.'),
    ...list.map(m => h('div', { class: 'pad' }, h('div', { style: 'white-space:pre-wrap;overflow-wrap:anywhere' }, m.text), h('small', {}, new Date(m.at).toLocaleString()))));
  refresh();
}

function devicesBox() {
  const box = h('div', { class: 'pad' });
  const out = async data => { try { await call('logoutDevice', { session: lsGet('mh2.session'), ...data }); toast('Logged out'); draw(); } catch (e) { toast(nice(e)); } };
  async function draw() {
    try {
      const { devices } = await call('devices', { session: lsGet('mh2.session') });
      box.replaceChildren(...devices.map(x => h('div', {},
        h('b', {}, (/Android|iPhone|iPad|Windows|Mac|Linux/.exec(x.device)?.[0] || 'Device') + (x.current ? ' (this phone)' : '')),
        h('div', {}, h('small', {}, `${new Date(x.last).toLocaleString()} | IP ${x.ip}`)),
        x.lat === undefined ? null : h('a', { href: `https://www.openstreetmap.org/?mlat=${x.lat}&mlon=${x.lng}#map=14/${x.lat}/${x.lng}`, target: '_blank', rel: 'noopener' }, 'View on map'),
        x.current ? null : h('button', { class: 'btn ghost', onclick: () => out({ id: x.id }) }, 'Logout'))),
        h('button', { class: 'btn ghost', onclick: () => confirm('Log out all other devices?') && out({ others: true }) }, 'Log out other devices'));
    } catch (e) { box.textContent = nice(e); }
  }
  draw();
  return box;
}

const askPermission = (label, fn) => h('button', { class: 'btn ghost', onclick: async () => { try { toast(await fn() ? label + ': allowed' : label + ': not allowed'); } catch { toast(label + ': not allowed'); } } }, label + ' permission');
const media = c => async () => { (await navigator.mediaDevices.getUserMedia(c)).getTracks().forEach(t => t.stop()); return true; };

async function call(action, data = {}, path = 'account') {
  let j;
  if (['login', 'register', 'verifyOtp', 'resendOtp', 'session'].includes(action)) data = { ...data, geo: data.geo || await getGeo() };
  try {
    const r = await fetch(`${API_URL}/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...data, device: deviceId() }) });
    j = await r.json();
  } catch {
    throw new Error('Can’t reach the server. Check your internet');
  }
  if (!j.ok) throw new Error(j.error || 'Something went wrong');
  return j;
}
const nice = e => e.message;

function authScreen(children) {
  if (Array.isArray(children)) children = [...children, h('small', { class: 'link' }, 'For security, your device, IP and (if allowed) location are saved at login.')];
  closeLayers();
  $('#app').replaceChildren(h('div', { class: 'auth' }, h('img', { src: 'assets/icon-192.png', alt: '' }), h('h1', {}, 'MH2 Chat'), children));
}

function form(fields, label, action, extra = []) {
  const err = h('div', { class: 'err' });
  const btn = h('button', { class: 'btn', type: 'submit' }, label);
  return h('form', { class: 'card', onsubmit: async e => {
    e.preventDefault();
    btn.disabled = true; err.textContent = ''; btn.textContent = 'Please wait...';
    try { await action(); } catch (ex) { err.textContent = nice(ex); toast(nice(ex)); }
    btn.disabled = false; btn.textContent = label;
  } }, ...fields, err, btn, ...extra);
}

const input = (props) => h('input', { class: 'field', required: true, ...props });

/* ---------- permission: app e dukte allow dite hobe ---------- */
async function askMedia(constraint) {
  if (!navigator.mediaDevices) return;
  try { await media(constraint)(); }
  catch (e) { if (e.name !== 'NotFoundError') throw e; } // camera/mic nei emon device
}
function permissionGate() {
  const canNotify = 'Notification' in window;
  if (!S.started || $('#gate') || ((!canNotify || Notification.permission === 'granted') && lsGet('mh2.perms'))) return;
  const info = h('p', { class: 'err' });
  const gate = h('div', { id: 'gate' }, h('div', { class: 'card' },
    h('h2', {}, 'Permissions needed'),
    h('p', {}, 'Allow Notification, Camera and Microphone to use MH2 Chat.'), info,
    h('button', { class: 'btn', onclick: async () => {
      try {
        if (canNotify && await Notification.requestPermission() !== 'granted') throw new Error();
        await askMedia({ audio: true });
        await askMedia({ video: true });
        lsSet('mh2.perms', true);
        gate.remove();
        enablePush();
      } catch { info.textContent = 'Not allowed. Turn on this app’s permissions in browser/phone Settings and tap again.'; }
    } }, 'Allow'),
    h('button', { class: 'btn ghost', onclick: logout }, 'Logout')));
  document.body.append(gate);
}

/* ---------- web push: app bondho thakleo notification ---------- */
async function enablePush() {
  try {
    const session = lsGet('mh2.session');
    if (!session || window.Notification?.permission !== 'granted' || !('serviceWorker' in navigator)) return;
    const fcm = await import('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging.js');
    if (!await fcm.isSupported()) return;
    const token = await fcm.getToken(fcm.getMessaging(chatApp), { vapidKey: VAPID_KEY, serviceWorkerRegistration: await navigator.serviceWorker.ready });
    if (token) await call('pushToken', { session, token }, 'chat');
  } catch (e) { console.error('push', e); }
}

/* ---------- account: Account Management API ---------- */
let lastTouch = 0;
/** session ekhono valid kina dekhe, Last Active o update hoy */
async function touchActive() {
  const session = lsGet('mh2.session');
  if (!session || Date.now() - lastTouch < 5 * 60000) return;
  try {
    if (!(await call('session', { session })).valid) { lsSet('mh2.session', null); lsSet('mh2.me', null); await signOut(auth); }
    else lastTouch = Date.now();
  } catch (e) { console.error(e); }
}

async function enterChat(res) {
  lsSet('mh2.session', res.session);
  lsSet('mh2.pending', { name: res.name, country: COUNTRIES.find(c => c[0] === res.country)?.[2] || '' });
  await signInWithCustomToken(auth, res.token);
}

async function login(email, password) {
  const res = await call('login', { email, password });
  if (!res.blocked) return enterChat(res);
  if (res.blocked === 'PENDING') return startOtp({ email, password });
  if (res.blocked === 'OTP_SENT') return showOtp({ email, password });
  throw new Error(res.message);
}

const otpInput = () => input({ class: 'field otp', inputMode: 'numeric', maxLength: 6, pattern: '[0-9]{6}', placeholder: '000000', autocomplete: 'one-time-code' });
const passInput = placeholder => input({ type: 'password', placeholder, minLength: 8, maxLength: 72, autocomplete: 'new-password' });
const linkBtn = (label, onclick) => h('button', { class: 'link', type: 'button', onclick }, label);
const resendBtn = fn => linkBtn('Resend OTP', () => fn().then(() => toast('OTP sent')).catch(e => toast(e.message)));

function showLogin() {
  const email = input({ type: 'email', placeholder: 'Email', autocomplete: 'username' });
  const pass = input({ type: 'password', placeholder: 'Password', autocomplete: 'current-password' });
  authScreen(form([email, pass], 'Login', () => login(email.value.trim().toLowerCase(), pass.value), [
    linkBtn('Forgot password?', showForgot),
    linkBtn('Create a new account', showRegister)
  ]));
}

function countryPicker() {
  let chosen = COUNTRIES.find(c => c[0] === 'BD');
  const text = c => `${flag(c[0])} ${c[2]} (+${c[1]})`;
  const btn = h('button', { class: 'field country', type: 'button', onclick: () => {
    const list = h('div', { class: 'countries' });
    const draw = q => list.replaceChildren(...COUNTRIES.filter(c => `${c[2]} +${c[1]} ${c[0]}`.toLowerCase().includes(q))
      .map(c => h('button', { type: 'button', class: 'item', onclick: () => { chosen = c; btn.textContent = text(c); s.remove(); } }, text(c))));
    const search = h('input', { class: 'field', placeholder: 'Search country', oninput: () => draw(search.value.trim().toLowerCase()) });
    const s = sheet(h('h3', {}, 'Country'), search, list);
    draw('');
  } }, text(chosen));
  return { el: btn, get: () => chosen };
}

/* register page e dhukle sob permission eksathe chay */
async function registerGate() {
  const canNotify = 'Notification' in window;
  const geo = await navigator.permissions?.query({ name: 'geolocation' }).catch(() => null);
  if ($('#gate') || (geo?.state === 'granted' && lsGet('mh2.perms') && (!canNotify || Notification.permission === 'granted'))) return;
  const info = h('p', { class: 'err' });
  const allow = h('button', { class: 'btn', onclick: async () => {
    allow.disabled = true; info.textContent = '';
    try {
      if (canNotify && await Notification.requestPermission() !== 'granted') throw new Error('Notification');
      info.textContent = 'Finding your location, please wait...';
      try { await locate(); }
      catch (e) {
        throw new Error(e.code === 1 ? 'blocked' : 'gps');
      }
      info.textContent = '';
      await askMedia({ video: true }).catch(() => { throw new Error('Camera'); });
      await askMedia({ audio: true }).catch(() => { throw new Error('Microphone'); });
      lsSet('mh2.perms', true);
      gate.remove();
    } catch (e) { const inApp = /FBAN|FBAV|Instagram|Line\/|; wv\)/.test(navigator.userAgent);
      info.textContent = inApp ? 'Open this link in the Chrome browser, then try again.'
        : e.message === 'gps' ? 'Swipe down from the top of your phone, turn ON Location, then tap Allow all again.'
        : e.message === 'blocked' ? 'Location was blocked. Tap the lock or settings icon beside the web address, open Permissions, allow Location, then tap again.'
        : e.message + ' was not allowed. Tap the lock or settings icon beside the web address, open Permissions and allow it.'; }
    allow.disabled = false;
  } }, 'Allow all');
  const gate = h('div', { id: 'gate' }, h('div', { class: 'card' },
    h('h2', {}, 'Allow to create account'),
    h('p', {}, 'Notification  Location  Camera  Microphone'),
    h('p', {}, 'Your location is saved at registration for security.'), info, allow,
    h('button', { class: 'btn ghost', onclick: () => { gate.remove(); showLogin(); } }, 'Back to login')));
  document.body.append(gate);
}

function showRegister() {
  registerGate();
  const name = input({ placeholder: 'Full Name', maxLength: 40, autocomplete: 'name' });
  const email = input({ type: 'email', placeholder: 'Email', autocomplete: 'username' });
  const country = countryPicker();
  const phone = input({ type: 'tel', inputMode: 'tel', placeholder: 'Phone Number', maxLength: 18, autocomplete: 'tel-national' });
  const pass = passInput('Password (min 8)'), again = passInput('Confirm Password');
  authScreen(form([name, email, country.el, phone, pass, again, h('small', {}, 'For security, your location is required and saved at registration.')], 'Register', async () => {
    if (pass.value !== again.value) throw new Error('Passwords do not match');
    const d = { name: name.value.trim(), email: email.value.trim().toLowerCase(), password: pass.value };
    const geo = await getGeo();
    if (!geo) throw new Error('Turn on Location, allow it, then tap again to create your account');
    const res = await call('register', { ...d, geo, confirm: again.value, country: country.get()[0], dial: country.get()[1], phone: phone.value });
    await startOtp(d, res);
  }, [linkBtn('Have an account? Log in', showLogin)]));
}

/** OTP na gele nije theke abar chay, tarpor shoja OTP page. Password shudhu memory te thake. */
async function startOtp(cred, res = {}) {
  let error = '';
  if (!res.otp) {
    try { await call('resendOtp', cred); }
    catch (e) { error = res.otpError || e.message; }
  }
  showOtp(cred, error);
}

function showOtp(cred, error = '') {
  const otp = otpInput();
  const info = error ? 'Could not send OTP: ' + error + '. Tap "Resend OTP".' : cred.email + ' — a 6 digit OTP was sent (valid for 5 minutes)';
  authScreen(form([h('p', { class: error ? 'err' : 'center' }, info), otp], 'Verify',
    async () => enterChat(await call('verifyOtp', { ...cred, otp: otp.value })),
    [resendBtn(() => call('resendOtp', cred)), linkBtn('Back to login', showLogin)]));
}

function showForgot() {
  const email = input({ type: 'email', placeholder: 'Email', autocomplete: 'username' });
  authScreen(form([email], 'Send OTP', async () => {
    const to = email.value.trim().toLowerCase();
    toast((await call('forgot', { email: to })).message);
    const otp = otpInput();
    authScreen(form([h('p', { class: 'center' }, 'If an account exists, an OTP was sent to ' + to), otp], 'Verify OTP', async () => {
      const { resetToken } = await call('verifyReset', { email: to, otp: otp.value });
      const pass = passInput('New password'), again = passInput('Confirm Password');
      authScreen(form([pass, again], 'Change password', async () => {
        if (pass.value !== again.value) throw new Error('Passwords do not match');
        await call('resetPassword', { resetToken, password: pass.value, confirm: again.value });
        showLogin(); toast('Password changed');
      }, [linkBtn('Back to login', showLogin)]));
    }, [resendBtn(() => call('forgot', { email: to })), linkBtn('Back to login', showLogin)]));
  }, [linkBtn('Back to login', showLogin)]));
}

/* ================= session ================= */
// purono (Firebase Auth) login thakle ber kore dey
if (lsGet('mh2.me') && !lsGet('mh2.me').uid.startsWith('MH2chat')) lsSet('mh2.me', null);
onAuthStateChanged(auth, user => {
  if (user && !user.uid.startsWith('MH2chat')) signOut(auth);
  else if (user) start(user.uid);
  else if (S.started) { stop(); showLogin(); }
  else { lsSet('mh2.me', null); showLogin(); }
});
let starting = null;
// offline thakle o sathe sathe purono chat dekhabe
if (lsGet('mh2.me')) start(lsGet('mh2.me').uid, true);

async function start(uid, cachedOnly = false) {
  if (starting) await starting;
  if (!S.started || S.me.uid !== uid) await (starting = load(uid));
  if (!cachedOnly && !S.live) await goLive();
}

async function load(uid) {
  if (S.started) stop();
  await openStore(uid);
  S.started = true;
  S.me = lsGet('mh2.me')?.uid === uid ? lsGet('mh2.me') : { uid, admin: false };
  const snap = await getKv('snapshot');
  if (snap) Object.assign(S, snap);
  for (const m of await allMsgs()) S.msgs.set(m.id, m);
  renderMain();
  applyWallpaper(await getKv('wallpaper'));
  permissionGate();
  navigator.storage?.persist?.();
  checkStorage();
}

function stop() {
  S.offs.forEach(off => off());
  Object.values(S.subs).flat().forEach(off => off());
  closeLayers();
  $('#gate')?.remove();
  applyWallpaper();
  S = freshState();
}

let saveTimer;
function saveSnapshot() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (!S.started) return;
    const { profile, details, contacts, groups, people, blocks, requests, settings, reply } = S;
    setKv('snapshot', { profile, details, contacts, groups, people, blocks, requests, settings, reply }).catch(storageFull);
  }, 300);
}

async function checkStorage() {
  const e = await navigator.storage?.estimate?.();
  if (e && e.quota && e.usage / e.quota > 0.9) storageFull();
}
function storageFull() {
  alert('Phone storage is almost full! Free some space or new messages will not be saved.');
}

function watch(path, fn, sink = S.offs) {
  sink.push(onValue(R(path), s => { fn(s.val()); saveSnapshot(); refresh(); }, () => { /* permission nai */ }));
}

async function goLive() {
  S.live = true;
  const uid = S.me.uid;
  const claims = lsGet('mh2.me')?.uid === uid ? lsGet('mh2.me') : null;
  auth.currentUser.getIdTokenResult().then(t => { S.me.admin = t.claims.admin === true; lsSet('mh2.me', S.me); ensureProfile(); })
    .catch(() => { if (claims) S.me = claims; });
  lsSet('mh2.me', S.me);
  touchActive();
  enablePush();
  const beat = setInterval(touchActive, 10 * 60000);
  S.offs.push(() => clearInterval(beat));
  checkNews();
  watch('verified', v => { S.verified = v || {}; refresh(); });
  watch(`kick/${uid}/${deviceId()}`, v => { if (v) { lastTouch = 0; touchActive(); } });
  watch(`official/${uid}`, v => {
    S.official = v || {}; refresh();
    const last = Math.max(0, ...Object.values(S.official).map(m => m.at));
    if (last > (lsGet('mh2.offSeen') || 0) && document.hidden && window.Notification?.permission === 'granted')
      navigator.serviceWorker?.getRegistration().then(r => r?.showNotification('MH2 Chat', { body: 'New official message', icon: 'assets/icon-192.png', tag: 'official' }));
  });

  watch('.info/serverTimeOffset', v => S.offset = v || 0);
  watch('.info/connected', v => { S.connected = !!v; if (v) { setPresence(true); flush(); } });
  watch(`profiles/${uid}`, v => { if (v) { S.profile = v; setPresence(!document.hidden); } });
  watch(`details/${uid}`, v => S.details = v || {});
  watch(`contacts/${uid}`, v => { S.contacts = v || {}; syncPeople(); });
  watch(`blocks/${uid}`, v => S.blocks = v || {});
  watch(`banned/${uid}`, v => { const was = S.banned; S.banned = v; if (v && !was) { lastTouch = 0; touchActive(); alert('The admin has blocked your chat access'); } });
  watch(`muted/${uid}`, v => { S.muted = !!v; if ($('#composer')) renderComposer(); });
  watch(`requests/${uid}`, v => { S.requests = v || {}; });
  watch(`userGroups/${uid}`, v => syncGroups(v || {}));
  watch(`typing/${uid}`, v => { S.typing = v || {}; setTimeout(refresh, 8500); });
  watch(`statuses/${uid}`, v => S.statuses[uid] = v || {});
  S.offs.push(onValue(query(R('profiles'), orderByChild('open'), equalTo(true), limitToLast(50)), s => {
    S.openPeople = s.val() || {};
    delete S.openPeople[uid];
    syncPeople();
  }));

  let chain = Promise.resolve();
  const session = S;
  S.offs.push(onChildAdded(R(`inbox/${uid}`), s => {
    chain = chain.then(() => S === session && receive(s.key, s.val())).catch(e => console.error(e));
  }));
  S.offs.push(onChildAdded(R(`receipts/${uid}`), s => receipt(s.key, s.val())));
  S.offs.push(onChildChanged(R(`receipts/${uid}`), s => receipt(s.key, s.val())));
}

async function ensureProfile() {
  const uid = S.me.uid;
  try {
    const have = (await get(R(`profiles/${uid}`))).val();
    const pending = lsGet('mh2.pending');
    if (!have) {
      const name = pending?.name || 'User';
      await set(R(`profiles/${uid}`), { name, nameLower: name.toLowerCase(), public: true, open: false, owner: !!S.me.admin });
      call('joined', { session: lsGet('mh2.session') }, 'chat').catch(e => console.error(e));
      await set(R(`details/${uid}`), { photo: '', about: 'Hey! I am using MH2 Chat', country: pending?.country || '' });
    } else if (have.owner !== !!S.me.admin) {
      await set(R(`profiles/${uid}/owner`), !!S.me.admin);
    }
    lsSet('mh2.pending', null);
  } catch (e) {
    console.error(e);
  }
}

function setPresence(isOnline) {
  if (!S.live || !S.connected) return;
  const p = R(`presence/${S.me.uid}`);
  const val = on => ({ online: on, lastSeen: S.settings.lastSeen ? serverTimestamp() : null });
  onDisconnect(p).set(val(false));
  set(p, val(isOnline)).catch(() => {});
}

/** contact, open user, group member, chat partner - shobar profile/presence/status shuna */
function syncPeople() {
  const me = S.me.uid;
  const ids = new Set([...Object.keys(S.contacts), ...Object.keys(S.openPeople), ...Object.keys(S.requests),
    ...Object.values(S.groups).flatMap(g => Object.keys(g.members || {})),
    ...[...S.msgs.values()].flatMap(m => isGroup(m.chat) ? [] : [m.chat])]);
  ids.delete(me);
  for (const id of ids) subscribe(id);
}
function subscribe(uid) {
  const key = uid + (S.contacts[uid] ? ':c' : '');
  if (!S.live || S.subs[key]) return;
  // contact hole notun kore subscribe (tokhon permission pay)
  S.subs[uid]?.forEach(off => off());
  delete S.subs[uid];
  const list = S.subs[key] = [];
  watch(`profiles/${uid}`, v => { if (v) S.people[uid] = { ...S.people[uid], ...v }; }, list);
  watch(`details/${uid}`, v => { if (v) S.people[uid] = { ...S.people[uid], ...v }; }, list);
  watch(`presence/${uid}`, v => { S.presence[uid] = v; if (v?.online) flush(); }, list);
  watch(`statuses/${uid}`, v => S.statuses[uid] = v || {}, list);
}

function syncGroups(ids) {
  for (const gid of Object.keys(ids)) {
    const key = 'group:' + gid;
    if (S.subs[key]) continue;
    S.subs[key] = [onValue(R(`groups/${gid}`), s => {
      if (s.val()) S.groups[gid] = s.val(); else delete S.groups[gid];
      saveSnapshot(); syncPeople(); refresh();
    }, () => { delete S.groups[gid]; delete S.subs[key]; refresh(); })];
  }
  for (const gid of Object.keys(S.groups)) {
    if (!ids[gid]) { delete S.groups[gid]; S.subs['group:' + gid]?.forEach(off => off()); delete S.subs['group:' + gid]; }
  }
}

document.addEventListener('visibilitychange', () => {
  if (!S.started) return;
  setPresence(!document.hidden);
  refresh();
  if (!document.hidden) { markSeen(); flush(); touchActive(); permissionGate(); }
});
window.addEventListener('online', () => refresh());
window.addEventListener('offline', () => { S.connected = false; refresh(); });
setInterval(() => S.live && flush(), 60000);

/* ================= messaging ================= */
async function save(m) {
  S.msgs.set(m.id, m);
  try { await putMsg(m); } catch (e) { storageFull(); throw e; }
}

function recipients(chat) {
  if (!isGroup(chat)) return [chat];
  return Object.keys(S.groups[chat.slice(2)]?.members || {}).filter(u => u !== S.me.uid);
}

async function sendMessage(chat, type, body, once, extra = {}) {
  const m = { ...extra, id: push(R('inbox')).key, chat, from: S.me.uid, out: true, type, body, once: !!once, at: now(),
    status: 'pending', to: recipients(chat), got: {}, pushed: 0 };
  await save(m);
  if (!isGroup(chat) && !S.contacts[chat] && S.live) set(R(`contacts/${S.me.uid}/${chat}`), true).catch(() => {});
  renderMessages(true);
  deliver(m, m.to);
}

function envelope(m) {
  const e = { from: S.me.uid, type: m.type, body: m.body, at: m.at, ts: serverTimestamp() };
  if (m.once) e.once = true;
  if (m.re) e.re = m.re;
  if (m.fwd) e.fwd = true;
  if (m.fn) e.fn = m.fn;
  if (isGroup(m.chat)) e.gid = m.chat.slice(2);
  return e;
}

const sending = new Set();
async function deliver(m, to) {
  if (!S.live || !S.connected || sending.has(m.id)) return;
  sending.add(m.id);
  const res = await Promise.allSettled(to.map(u => set(R(`inbox/${u}/${m.id}`), envelope(m))));
  sending.delete(m.id);
  const cur = S.msgs.get(m.id);
  if (!cur || cur.deleted) return;
  cur.pushed = now();
  const reached = to.filter((u, i) => res[i].status === 'fulfilled');
  if (cur.status === 'pending' && reached.length) {
    call('push', { session: lsGet('mh2.session'), id: m.id, to: reached }, 'chat').catch(e => console.error('push', e));
  }
  if (cur.status === 'pending') cur.status = res.some(r => r.status === 'fulfilled') ? 'sent' : 'failed';
  await save(cur);
  renderMessages();
}

/** pending gula pathay, ar 30 min e server theke muche jawa undelivered message receiver online hole abar pathay */
function flush() {
  if (!S.live || !S.connected) return;
  for (const m of S.msgs.values()) {
    if (!m.out || m.deleted || !m.to?.length) continue;
    if (m.status === 'pending') deliver(m, m.to);
    else if (m.status === 'sent' && now() - m.pushed > DATA_TTL_MIN * 60000 && now() - m.at < 30 * 86400000) {
      const missing = m.to.filter(u => !m.got[u] && (online(u) || !S.presence[u]));
      if (missing.length) deliver(m, missing);
    }
  }
}

async function receive(id, e) {
  const me = S.me.uid;
  const path = `inbox/${me}/${id}`;
  if (e.type === 'del') {
    const target = S.msgs.get(e.body);
    if (target && target.from === e.from) await save(wipe(target, 'This message was deleted'));
    else if (!target) await save({ id: e.body, chat: e.gid ? 'g:' + e.gid : e.from, from: e.from, deleted: true, hidden: true, at: e.at });
    await remove(R(path));
    renderMessages(); refresh();
    return;
  }
  if (S.blocks[e.from] || !['text', 'image', 'audio', 'video', 'file'].includes(e.type)) return remove(R(path));
  const old = S.msgs.get(id);
  if (old && old.from !== e.from) return remove(R(path));
  if (!old) {
    const chat = e.gid ? 'g:' + e.gid : e.from;
    const re = e.re ? { id: String(e.re.id), name: String(e.re.name).slice(0, 40), text: String(e.re.text).slice(0, 120) } : undefined;
    await save({ id, chat, from: e.from, type: e.type, body: String(e.body), once: !!e.once, at: e.at, out: false, read: false,
      re, fwd: !!e.fwd, fn: e.fn ? String(e.fn).slice(0, 100) : undefined });
    // non-contact amake message dite pereche mane se amake add koreche, tai reply kora jabe
    if (!e.gid && !S.contacts[e.from]) { S.reply[e.from] = true; saveSnapshot(); }
    subscribe(e.from);
    notify(chat);
  }
  // age phone e save, tarpor server theke delete
  await set(R(`receipts/${e.from}/${id}/${me}`), { state: 'delivered', ts: serverTimestamp() }).catch(() => {});
  await remove(R(path));
  markSeen();
  renderMessages(true); refresh();
}

async function receipt(id, readers) {
  const m = S.msgs.get(id);
  if (m && m.out && !m.deleted) {
    const rank = { delivered: 1, seen: 2, opened: 3 };
    for (const [uid, r] of Object.entries(readers || {})) {
      if ((rank[r.state] || 0) > (rank[m.got[uid]] || 0)) m.got[uid] = r.state;
    }
    const states = m.to.map(u => m.got[u]);
    if (states.length && states.every(Boolean)) {
      m.status = states.every(s => s === 'opened') ? 'opened' : states.every(s => s !== 'delivered') ? 'seen' : 'delivered';
      if (m.once) m.body = '';
    }
    await save(m);
    renderMessages();
  }
  remove(R(`receipts/${S.me.uid}/${id}`)).catch(() => {});
}

function markSeen() {
  if (!S.chat || document.hidden) return;
  for (const m of S.msgs.values()) {
    if (m.chat !== S.chat || m.out || m.read || m.deleted) continue;
    m.read = true;
    save(m);
    if (S.settings.receipts && S.live && !m.once) {
      set(R(`receipts/${m.from}/${m.id}/${S.me.uid}`), { state: 'seen', ts: serverTimestamp() }).catch(() => {});
    }
  }
}

const wipe = (m, note) => ({ id: m.id, chat: m.chat, from: m.from, out: m.out, at: m.at, deleted: true, note, read: true });

async function deleteMessage(m, everyone) {
  const to = m.to || [];
  const note = everyone ? 'You deleted this message' : '';
  await save({ ...wipe(m, note), hidden: !everyone });
  renderMessages();
  if (!everyone) return;
  for (const u of to) {
    remove(R(`inbox/${u}/${m.id}`)).catch(() => {});
    const e = { from: S.me.uid, type: 'del', body: m.id, at: m.at, ts: serverTimestamp() };
    if (isGroup(m.chat)) e.gid = m.chat.slice(2);
    set(push(R(`inbox/${u}`)), e).catch(() => {});
  }
}

function preview(m) {
  if (!m) return '';
  if (m.deleted) return 'Deleted message';
  if (m.once) return 'View once';
  return m.type === 'text' ? m.body : m.type === 'image' ? 'Photo' : m.type === 'video' ? 'Video' : m.type === 'file' ? '' + (m.fn || 'File') : 'Voice message';
}

async function notify(chat) {
  if (!document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return;
  const reg = await navigator.serviceWorker?.getRegistration();
  reg?.showNotification(chatTitle(chat), { body: 'New message', icon: 'assets/icon-192.png', tag: chat });
}

/* ================= main screen ================= */
const TABS = [['chats', 'chat', 'Chats'], ['status', 'status', 'Status'], ['people', 'people', 'People'], ['settings', 'settings', 'Settings']];

function renderMain() {
  $('#app').replaceChildren(
    h('video', { id: 'livewall', src: 'assets/livwal1.mp4', muted: true, loop: true, autoplay: true, playsInline: true }),
    h('header', {}, h('img', { src: 'assets/icon-192.png', width: 34, height: 34, alt: '' }), h('h2', { id: 'title' })),
    h('div', { id: 'net' }),
    h('div', { class: 'list', id: 'list' }),
    h('nav', { class: 'tabs' }, TABS.map(([id, icon, label]) =>
      h('button', { 'data-tab': id, onclick: () => { S.tab = id; S.settingsPage = null; $('#list').scrollTop = 0; renderTab(true); } }, h('span', {}, ico(icon)), label))));
  renderTab(true);
}

let queued = false;
function refresh() {
  if (queued) return;
  queued = true;
  setTimeout(() => { queued = false; renderTab(); renderChatHead(); }, 60);
}

/* ---------- tab badge: unread, notun status, notun user ---------- */
function updateMarks() {
  const unread = new Set([...S.msgs.values()].filter(m => !m.out && !m.read && !m.deleted && !m.hidden).map(m => m.chat)).size;
  if (S.tab === 'status') lsSet('mh2.statusSeen', now());
  const seen = lsGet('mh2.statusSeen') || 0;
  const newStatus = [...new Set([...Object.keys(S.contacts), ...Object.keys(S.openPeople)])]
    .some(u => u !== S.me.uid && !S.blocks[u] && liveStatuses(u).some(([, x]) => x.ts > seen));
  if (S.tab === 'people' && S.lastJoin) lsSet('mh2.peopleSeen', S.lastJoin.at);
  const newUser = !!S.lastJoin && S.lastJoin.uid !== S.me.uid && S.lastJoin.at > (lsGet('mh2.peopleSeen') || 0);
  const tab = id => $(`.tabs button[data-tab="${id}"]`);
  if (unread) tab('chats').dataset.count = unread > 99 ? '99+' : unread; else delete tab('chats').dataset.count;
  tab('status').classList.toggle('dot', newStatus);
  tab('people').classList.toggle('dot', newUser);
}
async function checkNews() {
  const session = lsGet('mh2.session');
  if (!session || !S.started || document.hidden || !navigator.onLine) return;
  try {
    const { lastJoin } = await call('news', { session }, 'chat');
    if (lastJoin && lastJoin.at !== S.lastJoin?.at) { S.lastJoin = lastJoin; allOwner = ''; refresh(); }
  } catch (e) { console.error(e); }
}
setInterval(checkNews, 2 * 60000);

/* ---------- swipe: tab bodlano ---------- */
let swipe = null;
document.addEventListener('touchstart', e => {
  const t = e.touches[0];
  swipe = e.touches.length === 1 && e.target.closest('#list') && !e.target.closest('input, textarea, select') ? { x: t.clientX, y: t.clientY } : null;
}, { passive: true });
document.addEventListener('touchend', e => {
  if (!swipe || !S.started || S.settingsPage || $('#layers').children.length) return;
  const dx = e.changedTouches[0].clientX - swipe.x, dy = e.changedTouches[0].clientY - swipe.y;
  swipe = null;
  if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
  const next = TABS[TABS.findIndex(t => t[0] === S.tab) + (dx < 0 ? 1 : -1)];
  if (!next) return;
  S.tab = next[0];
  const list = $('#list');
  list.scrollTop = 0;
  renderTab(true);
  list.animate?.([{ transform: `translateX(${dx < 0 ? 40 : -40}px)`, opacity: 0.3 }, { transform: 'none', opacity: 1 }], 220);
}, { passive: true });

/* ---------- profile photo te tap korle boro kore dekha ---------- */
document.addEventListener('click', e => {
  const img = e.target.closest('.item .avatar:not(.story), .sheet .avatar, #chathead .avatar')?.querySelector('img');
  if (!img) return;
  e.stopPropagation();
  viewer(h('img', { src: img.src, referrerPolicy: 'no-referrer' }));
}, true);

function renderTab(force) {
  const list = $('#list');
  if (!list || !S.started) return;
  $('#title').textContent = S.tab === 'chats' ? 'MH2 Chat' : TABS.find(t => t[0] === S.tab)[2];
  document.querySelectorAll('.tabs button').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === S.tab);
    if (b.dataset.tab === 'people') b.lastChild.textContent = 'People' + (Object.keys(S.requests).length ? ` (${Object.keys(S.requests).length})` : '');
  });
  const wall = $('#livewall');
  if (wall) {
    wall.hidden = S.tab !== 'chats';
    if (wall.hidden || S.chat || document.hidden) wall.pause(); else wall.play().catch(() => {});
  }
  updateMarks();
  // search / settings e likhar somoy redraw korle lekha haray, tai skip
  if (!force && S.tab === 'settings') return;
  if (!force && list.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  const tabs = { chats: tabChats, status: tabStatus, people: tabPeople, settings: tabSettings };
  if (force) return tabs[S.tab](list);
  // age alada kore banai; kichu na bodlale screen e hat dei na (onno user online/offline hole jate flash na kore)
  const next = h('div');
  tabs[S.tab](next);
  if (next.innerHTML === list.innerHTML) return;
  const typed = list.querySelector('input.field:not([type])')?.value || list.querySelector('input.field[type=text]')?.value;
  const top = list.scrollTop;
  list.replaceChildren(...next.childNodes);
  const search = typed && list.querySelector('.pad > input.field');
  if (search) { search.value = typed; search.dispatchEvent(new Event('input')); }
  list.scrollTop = top;
}

function userRow(uid, sub, onclick, right, cls = '') {
  return h('div', { class: 'item', onclick }, avatar(nameOf(uid), photoOf(uid), cls + (online(uid) ? ' on' : '')),
    h('div', { class: 'mid' }, h('b', {}, nameOf(uid), badge(uid)), h('small', {}, sub)), right);
}

function tabChats(list) {
  const last = {}, unread = {};
  for (const m of S.msgs.values()) {
    if (m.hidden) continue;
    if (!last[m.chat] || m.at > last[m.chat].at) last[m.chat] = m;
    if (!m.out && !m.read && !m.deleted) unread[m.chat] = (unread[m.chat] || 0) + 1;
  }
  const ids = new Set([...Object.keys(last), ...Object.keys(S.groups).map(g => 'g:' + g)]);
  const pins = S.settings.pins || [];
  const rank = id => pins.includes(id) ? pins.indexOf(id) : pins.length;
  const shown = [...ids].filter(id => last[id] || !S.settings.removed?.[id]);
  const rows = shown.sort((a, b) => rank(a) - rank(b) || (last[b]?.at || 0) - (last[a]?.at || 0)).map(id => {
    const g = isGroup(id) ? S.groups[id.slice(2)] : null;
    const typing = typingIn(id);
    const el = h('div', { class: 'item', 'data-key': id, onclick: () => openChat(id) },
      avatar(chatTitle(id), g ? '' : photoOf(id), !g && online(id) ? 'on' : ''),
      h('div', { class: 'mid' }, h('b', {}, chatTitle(id), g ? null : badge(id)), h('small', {}, typing ? 'typing...' : preview(last[id]))),
      h('small', {}, (pins.includes(id) ? 'Pinned · ' : '') + (last[id] ? day(last[id].at) : '')),
      unread[id] ? h('span', { class: 'badge' }, unread[id]) : null);
    onHold(el, () => chatMenu(id));
    return el;
  });
  const official = Object.values(S.official || {}).sort((a, b) => b.at - a.at);
  if (official.length) rows.unshift(h('div', { class: 'item', onclick: officialSheet },
    avatar('MH2', ''), h('div', { class: 'mid' }, h('b', {}, 'MH2 Chat', tick()), h('small', {}, official[0].text.slice(0, 60))),
    official[0].at > (lsGet('mh2.offSeen') || 0) ? h('span', { class: 'badge' }, 'New') : null));
  const box = h('div', {}, rows.length ? rows : h('div', { class: 'empty' }, 'No chats yet. Find friends in the People tab.'));
  const search = h('input', { class: 'field', placeholder: 'Search chats or messages', oninput: () => {
    const q = search.value.trim().toLowerCase();
    if (!q) return box.replaceChildren(...rows);
    const hits = [...S.msgs.values()].filter(m => !m.hidden && !m.deleted && !m.once && (m.type === 'text' ? m.body : m.fn || '').toLowerCase().includes(q))
      .sort((a, b) => b.at - a.at).slice(0, 30);
    box.replaceChildren(...rows.filter(r => r.querySelector('b').textContent.toLowerCase().includes(q)),
      ...hits.map(m => h('div', { class: 'item', onclick: () => openChat(m.chat) }, h('div', { class: 'mid' }, h('b', {}, chatTitle(m.chat)), h('small', {}, preview(m))), h('small', {}, day(m.at)))));
  } });
  list.replaceChildren(h('div', { class: 'pad' }, search), box);
}

// All users er list (nam onujayi, 20 jon kore)
let allOwner = '', allIds = [], allCursor = null, allDone = false, allBusy = false, allFailed = false;
async function loadPeople() {
  if (allBusy || !S.live) return;
  allBusy = true; allFailed = false;
  const owner = allOwner, limit = allCursor ? 21 : 20;
  try {
    const from = allCursor ? startAt(allCursor.name, allCursor.id) : startAt('');
    const snap = await get(query(R('profiles'), orderByChild('nameLower'), from, endAt('\uf8ff'), limitToFirst(limit)));
    if (owner !== allOwner) return;
    const rows = [];
    snap.forEach(c => { rows.push([c.key, c.val()]); });
    allDone = rows.length < limit;
    for (const [id, p] of rows) {
      if (allIds.includes(id)) continue;
      allIds.push(id);
      S.people[id] = { ...S.people[id], ...p };
      if (id !== S.me.uid) subscribe(id);
    }
    const last = rows.at(-1);
    if (last) allCursor = { id: last[0], name: last[1].nameLower };
  } catch { allFailed = true; }
  finally { allBusy = false; }
  refresh();
}

function tabPeople(list) {
  if (allOwner !== S.me.uid) { allOwner = S.me.uid; allIds = []; allCursor = null; allDone = allFailed = false; }
  if (!allIds.length && !allDone && !allFailed && S.connected) loadPeople();
  const results = h('div');
  let timer;
  const search = h('input', { class: 'field', placeholder: 'Search by name', oninput: () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const q = search.value.trim().toLowerCase();
      if (!q) return results.replaceChildren();
      try {
        const snap = await get(query(R('profiles'), orderByChild('nameLower'), startAt(q), endAt(q + '\uf8ff'), limitToFirst(20)));
        const found = Object.entries(snap.val() || {}).filter(([id]) => id !== S.me.uid);
        found.forEach(([id, p]) => { S.people[id] = { ...S.people[id], ...p }; subscribe(id); });
        results.replaceChildren(...(found.length ? found.map(([id]) => userRow(id, 'View profile', () => profileSheet(id))) : [h('div', { class: 'empty' }, 'No one found')]));
      } catch { toast('Internet is needed to search'); }
    }, 350);
  } });
  const requests = Object.entries(S.requests).map(([id, r]) => {
    S.people[id] = { name: r.name, ...S.people[id] };
    return userRow(id, 'Sent you a message request', () => profileSheet(id),
      h('button', { class: 'btn small', onclick: e => { e.stopPropagation(); accept(id); } }, 'Accept'));
  });
  const contacts = Object.keys(S.contacts).sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
    .map(id => userRow(id, presenceText(id) || S.people[id]?.about || '', () => profileSheet(id)));
  list.replaceChildren(
    h('div', { class: 'pad' }, search, h('button', { class: 'btn ghost', onclick: newGroup }, 'New group')),
    results,
    requests.length ? h('div', { class: 'section' }, 'Requests') : '', ...requests,
    h('div', { class: 'section' }, `Contacts (${contacts.length})`), ...contacts,
    h('div', { class: 'section' }, 'All users'),
    ...allIds.filter(id => id !== S.me.uid && !S.contacts[id] && !S.requests[id])
      .map(id => userRow(id, presenceText(id) || S.people[id]?.about || '', () => profileSheet(id))),
    allDone ? '' : h('div', { class: 'pad' }, h('button', { class: 'btn ghost', onclick: loadPeople },
      allFailed ? 'Could not load. Try again' : 'Show more')));
}

async function accept(uid) {
  const me = S.me.uid;
  try {
    await update(ref(db), { [`contacts/${uid}/${me}`]: true, [`contacts/${me}/${uid}`]: true, [`requests/${me}/${uid}`]: null });
    toast('Request accepted');
  } catch { toast('Could not accept'); }
}

function presenceText(uid) {
  const p = S.presence[uid];
  if (!S.connected || !p) return '';
  if (p.online) return 'online';
  return p.lastSeen ? 'last seen ' + day(p.lastSeen) : '';
}

/* ---------- sheets ---------- */
function sheet(...content) {
  const box = h('div', { class: 'sheet' }, content);
  const wrap = h('div', { class: 'overlay', onclick: e => e.target === wrap && wrap.remove() }, box);
  $('#layers').append(wrap);
  return wrap;
}
function closeLayers() {
  $('#layers').replaceChildren();
  S.chat = null;
}

function profileSheet(uid) {
  subscribe(uid);
  const p = S.people[uid] || {};
  const me = S.me.uid;
  const act = (label, fn, ghost) => h('button', { class: 'btn' + (ghost ? ' ghost' : ''), onclick: async () => {
    try { await fn(); s.remove(); } catch { toast('Failed. Check internet/permissions'); }
  } }, label);
  const visible = p.public || S.contacts[uid] || S.me.admin;
  const s = sheet(
    avatar(p.name, p.photo, 'big'),
    h('h2', { class: 'link' }, p.name || 'User', badge(uid)),
    h('div', { class: 'link' }, visible ? [p.about, p.country].filter(Boolean).join(' • ') : 'This profile is private'),
    h('small', { class: 'link' }, presenceText(uid)),
    canMessage(uid) ? act('Message', () => openChat(uid))
      : S.requests[uid] ? act('Accept request', () => accept(uid))
      : S.blocks[uid] ? null
      : act('Send message request', async () => {
        await set(R(`requests/${uid}/${me}`), { name: S.profile.name, ts: serverTimestamp() });
        toast('Request sent. You can message once it is accepted');
      }),
    S.requests[uid] ? act('Cancel request', () => remove(R(`requests/${me}/${uid}`)), true) : null,
    S.contacts[uid] ? act('Contact remove', () => (delete S.reply[uid], update(ref(db), { [`contacts/${me}/${uid}`]: null, [`contacts/${uid}/${me}`]: null })), true) : null,
    S.blocks[uid] ? act('Unblock', () => remove(R(`blocks/${me}/${uid}`)), true)
      : p.owner || S.verified?.[uid] ? null : act('Block', () => set(R(`blocks/${me}/${uid}`), true), true),
    uid === me ? null : h('button', { class: 'btn ghost', onclick: () => report(uid, 'user', '') }, 'Report user'),
    h('button', { class: 'btn ghost', onclick: () => { clearChat(uid); s.remove(); } }, 'Delete this chat’s data on this phone'));
}

function newGroup() {
  const ids = Object.keys(S.contacts);
  if (!ids.length) return toast('Add a contact first');
  const name = h('input', { class: 'field', placeholder: 'Group name', maxLength: 40 });
  const picks = ids.map(id => h('label', { class: 'switch' }, h('div', {}, nameOf(id)), h('input', { type: 'checkbox', value: id })));
  const s = sheet(h('h3', {}, 'New group'), name, ...picks, h('button', { class: 'btn', onclick: async () => {
    const chosen = picks.map(p => p.querySelector('input')).filter(i => i.checked).map(i => i.value);
    if (!name.value.trim() || !chosen.length) return toast('Enter a name and select members');
    const gid = push(R('groups')).key;
    const members = Object.fromEntries([S.me.uid, ...chosen].map(u => [u, true]));
    const up = { [`groups/${gid}`]: { name: name.value.trim(), owner: S.me.uid, members } };
    Object.keys(members).forEach(u => up[`userGroups/${u}/${gid}`] = true);
    try { await update(ref(db), up); s.remove(); toast('Group created'); }
    catch { toast('Group not created. Check that everyone is your contact'); }
  } }, 'Create'));
}

function groupSheet(gid) {
  const g = S.groups[gid];
  if (!g) return;
  const me = S.me.uid, mine = g.owner === me;
  const others = Object.keys(S.contacts).filter(u => !g.members[u]);
  const add = mine && others.length ? h('select', { class: 'field', onchange: async e => {
    const u = e.target.value;
    try { await update(ref(db), { [`groups/${gid}/members/${u}`]: true, [`userGroups/${u}/${gid}`]: true }); s.remove(); toast('Member added'); }
    catch { toast('Could not add'); }
  } }, h('option', { value: '' }, '+ Add member'), others.map(u => h('option', { value: u }, nameOf(u)))) : null;
  const s = sheet(h('h3', {}, g.name), add,
    ...Object.keys(g.members).map(u => userRow(u, g.owner === u ? 'Admin' : 'Member', () => u !== me && profileSheet(u),
      mine && u !== me ? h('button', { class: 'btn small ghost', onclick: async e => {
        e.stopPropagation();
        await update(ref(db), { [`groups/${gid}/members/${u}`]: null, [`userGroups/${u}/${gid}`]: null }).catch(() => toast('Could not remove'));
        s.remove();
      } }, 'Remove') : null)),
    h('button', { class: 'btn ghost', onclick: async () => {
      if (!confirm(mine ? 'Delete this group for everyone?' : 'Leave this group?')) return;
      const up = {};
      if (mine) { up[`groups/${gid}`] = null; Object.keys(g.members).forEach(u => up[`userGroups/${u}/${gid}`] = null); }
      else { up[`groups/${gid}/members/${me}`] = null; up[`userGroups/${me}/${gid}`] = null; }
      try { await update(ref(db), up); s.remove(); closeChat(); } catch { toast('Failed'); }
    } }, mine ? 'Group delete' : 'Leave group'));
}

/* ---------- chat screen ---------- */
let once = false, recorder = null, typingSent = 0, typingTimer, replying = null, chatQuery = '';

function openChat(id) {
  closeLayers();
  S.chat = id;
  once = false;
  replying = null;
  chatQuery = '';
  headKey = '';
  const msgs = h('div', { id: 'msgs' });
  const screen = h('div', { class: 'screen' }, h('div', { class: 'view' },
    h('header', { id: 'chathead' }), h('input', { id: 'chatsearch', class: 'field', placeholder: 'Search this chat', hidden: true, oninput: e => { chatQuery = e.target.value.trim().toLowerCase(); renderMessages(true); } }), msgs, h('div', { id: 'composer' })));
  $('#layers').append(screen);
  if (!isGroup(id)) subscribe(id);
  renderChatHead(); renderComposer(); markSeen(); renderMessages(true); refresh();
}
function closeChat() { leaveChat(); }
function leaveChat() {
  stopRecording(false);
  stopTyping();
  closeLayers();
  refresh();
}

/* ---------- phone back button ---------- */
const openCount = () => $('#layers').children.length + (S.started && S.tab !== 'chats' ? 1 : 0) + (S.started && S.tab === 'settings' && S.settingsPage ? 1 : 0);
function syncBack() {
  let d = history.state?.d || 0;
  while (d < openCount() + 1) history.pushState({ d: ++d }, '');
}
function closeTop() {
  const top = $('#layers').lastElementChild;
  if (top) { if (top.classList.contains('screen')) leaveChat(); else top.remove(); return true; }
  if (S.started && S.tab === 'settings' && S.settingsPage) { S.settingsPage = null; renderTab(true); return true; }
  if (S.started && S.tab !== 'chats') { S.tab = 'chats'; renderTab(true); return true; }
  return false;
}
window.addEventListener('popstate', () => {
  const d = history.state?.d || 0;
  if (closeTop()) { if (!d) syncBack(); return; }
  if (d) return history.back();
  toast('Press back again to exit');
  setTimeout(() => { if (!history.state?.d) syncBack(); }, 2500);
});
['click', 'touchend'].forEach(t => document.addEventListener(t, () => setTimeout(syncBack, 0), true));

/* ---------- app update ---------- */
async function updateApp() {
  try {
    await fetch('manifest.json?t=' + Date.now(), { cache: 'no-store' });
    toast('Updating...');
    // browser er purono cache bad diye server theke notun file ana
    await Promise.all(['./', 'index.html', 'manifest.json', 'css/style.css', 'css/ui.css', 'js/app.js', 'js/config.js', 'js/store.js', 'js/countries.js', 'js/backup.js', 'service-worker.js']
      .map(f => fetch(f, { cache: 'reload' })));
    for (const key of await (window.caches?.keys() || [])) await caches.delete(key);
    await (await navigator.serviceWorker?.getRegistration())?.unregister();
    location.reload();
  } catch { toast('Update failed. Check your internet'); }
}

function typingIn(chat) {
  return Object.entries(S.typing).filter(([uid, t]) => now() - t.t < 8000 && (isGroup(chat) ? t.g === chat.slice(2) : uid === chat && !t.g)).map(([uid]) => uid)[0];
}

let headKey = '';
function renderChatHead() {
  const el = $('#chathead');
  if (!el || !S.chat) return;
  const id = S.chat, group = isGroup(id);
  const typer = typingIn(id);
  const sub = typer ? (group ? nameOf(typer) + ' ' : '') + 'typing...' : group ? `${Object.keys(S.groups[id.slice(2)]?.members || {}).length} members` : presenceText(id);
  const info = () => group ? groupSheet(id.slice(2)) : profileSheet(id);
  const key = [id, chatTitle(id), sub, photoOf(id), !!badge(id)].join('|');
  if (key !== headKey || !el.firstChild) {
    headKey = key;
    el.replaceChildren(h('button', { onclick: closeChat, 'aria-label': 'Back' }, ico('back')),
      avatar(chatTitle(id), group ? '' : photoOf(id)),
      h('div', { style: 'flex:1;min-width:0', onclick: info }, h('h2', {}, chatTitle(id), group ? null : badge(id)), h('small', {}, sub)),
      h('button', { 'aria-label': 'Search', onclick: () => { const q = $('#chatsearch'); q.hidden = !q.hidden; if (q.hidden) { q.value = chatQuery = ''; renderMessages(true); } else q.focus(); } }, ico('search')),
      h('button', { onclick: info, 'aria-label': 'Info' }, ico('info')));
  }
  // typing dots
  const box = $('#msgs');
  const dots = $('#typingdots');
  if (typer && !dots) { box.append(h('div', { class: 'bubble', id: 'typingdots' }, h('span', { class: 'dots' }, h('i'), h('i'), h('i')))); box.scrollTop = box.scrollHeight; }
  else if (!typer && dots) dots.remove();
  const allowed = group ? !!S.groups[id.slice(2)] && !S.banned && !S.muted : canMessage(id);
  if (!!$('#composer .note') === allowed) renderComposer();
}

function renderComposer() {
  const el = $('#composer');
  if (!el) return;
  const id = S.chat;
  const allowed = isGroup(id) ? !!S.groups[id.slice(2)] && !S.banned && !S.muted : canMessage(id);
  if (!allowed) return el.replaceChildren(h('div', { class: 'note' }, S.muted || S.banned ? 'The admin has disabled your messaging.' : 'Your request must be accepted first. Tap the info button.'));

  const file = h('input', { type: 'file', hidden: true, onchange: async () => {
    if (!file.files[0]) return;
    try { await sendFile(id, file.files[0], once); setOnce(false); }
    catch (e) { toast(e.message === 'too big' ? 'Files over 1 MB cannot be sent' : 'Could not send this file'); console.error(e); }
    file.value = '';
  } });
  const doc = h('input', { type: 'file', hidden: true, accept: '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.rar', onchange: async () => {
    if (!doc.files[0]) return;
    try { await sendFile(id, doc.files[0], false, true); }
    catch (e) { toast(e.message === 'too big' ? 'Documents over 1 MB cannot be sent' : 'Could not send this document'); }
    doc.value = '';
  } });
  const attach = () => {
    const s = sheet(
      h('button', { class: 'btn ghost', onclick: () => { s.remove(); file.click(); } }, 'Photo / Video / Audio'),
      h('button', { class: 'btn ghost', onclick: () => { s.remove(); doc.click(); } }, 'Document (max 1 MB)'));
  };
  const onceBtn = h('button', { class: 'round', title: 'View once', onclick: () => setOnce(!once) }, ico('once'));
  const setOnce = v => { once = v; onceBtn.classList.toggle('on', v); if (v) toast('View once ON: the next message can be seen only once'); };
  const send = async () => {
    const value = text.value.trim();
    if (!value) return startRecording(id, setOnce);
    text.value = ''; text.style.height = ''; action.replaceChildren(ico('mic'));
    stopTyping();
    await sendMessage(id, 'text', value.slice(0, 5000), once, takeReply());
    setOnce(false);
  };
  const action = h('button', { class: 'round send', onpointerdown: e => e.preventDefault(), onclick: send }, ico('mic'));
  const text = h('textarea', { rows: 1, placeholder: 'Message', oninput: () => {
    text.style.height = ''; text.style.height = text.scrollHeight + 'px';
    action.replaceChildren(ico(text.value.trim() ? 'send' : 'mic'));
    if (text.value) typing(); else stopTyping();
  }, onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer:fine)').matches) { e.preventDefault(); send(); } } });
  const emojis = h('div', { class: 'emojis', hidden: true }, [...'😀😂🤣😊😍😘😎🤔😢😭😡😴🥳🤗🙄😅👍👎👏🙏💪🤝👀🔥🎉✨💯✅❌💔💙🌹'].map(x =>
    h('button', { type: 'button', onclick: () => { text.setRangeText(x, text.selectionStart, text.selectionEnd, 'end'); text.dispatchEvent(new Event('input')); } }, x)));
  const bar = replying ? h('div', { class: 'replybar' }, h('div', {}, h('b', {}, replying.name), h('small', {}, replying.text)),
    h('button', { class: 'round', 'aria-label': 'Cancel reply', onclick: () => { replying = null; bar.remove(); } }, '✕')) : null;
  el.replaceChildren(...[bar, emojis, h('div', { class: 'composer' },
    h('button', { class: 'round', title: 'Attach', onclick: attach }, ico('clip')), file, doc,
    h('button', { class: 'round', title: 'Emoji', onclick: () => emojis.hidden = !emojis.hidden }, ico('smile')), onceBtn, text, action)].filter(Boolean));
}

const takeReply = () => { if (!replying) return {}; const re = replying; replying = null; renderComposer(); return { re }; };
const readUrl = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
async function sendFile(chat, f, isOnce, asDoc) {
  if (!asDoc && f.type.startsWith('image/') && f.type !== 'image/gif') return sendMessage(chat, 'image', await shrink(f), isOnce, takeReply());
  // database rule: body 1.5M okkhor porjonto
  if (f.size > 1024 * 1024) throw new Error('too big');
  const type = asDoc ? 'file' : f.type.startsWith('video/') ? 'video' : f.type.startsWith('audio/') ? 'audio' : 'file';
  const blob = type === 'file' ? new Blob([f], { type: 'application/octet-stream' }) : f;
  return sendMessage(chat, type, await readUrl(blob), type !== 'file' && isOnce, { ...takeReply(), fn: f.name.slice(0, 100) });
}

function forwardSheet(m) {
  const targets = [...new Set([...Object.keys(S.contacts), ...[...S.msgs.values()].map(x => x.chat), ...Object.keys(S.groups).map(g => 'g:' + g)])]
    .filter(t => isGroup(t) ? S.groups[t.slice(2)] && !S.muted : canMessage(t));
  const s = sheet(h('h3', {}, 'Forward'), ...targets.map(t => h('button', { class: 'btn ghost', onclick: async () => {
    s.remove();
    await sendMessage(t, m.type, m.body, false, { fwd: true, fn: m.fn });
    toast('Forwarded');
  } }, chatTitle(t))), targets.length ? null : h('div', { class: 'empty' }, 'No chats'));
}

function report(target, type, content) {
  const reason = h('textarea', { class: 'field', rows: 3, maxLength: 300, placeholder: 'Why are you reporting?' });
  const s = sheet(h('h3', {}, 'Report'), h('small', {}, content ? 'The admin will be able to see this message.' : ''), reason,
    h('button', { class: 'btn', onclick: async () => {
      try { await call('report', { session: lsGet('mh2.session'), target, type, content, reason: reason.value }, 'chat'); s.remove(); toast('Report sent'); }
      catch (e) { toast(e.message); }
    } }, 'Send report'));
}

/* ---------- local cache ---------- */
async function clearChat(chat) {
  if (!confirm('Delete this data from this phone? It cannot be undone.')) return;
  for (const m of [...S.msgs.values()]) if (!chat || m.chat === chat) { S.msgs.delete(m.id); await delMsg(m.id); }
  renderMessages(); renderTab(true);
}
async function clearMedia() {
  if (!confirm('Delete all photos, audio, videos and files from this phone?')) return;
  for (const m of [...S.msgs.values()]) {
    if (m.type && m.type !== 'text' && !m.deleted && m.status !== 'pending') await save({ ...wipe(m, 'Media removed'), type: m.type });
  }
  renderTab(true); toast('Media cache cleared');
}

function typingPaths() {
  return recipients(S.chat).map(u => `typing/${u}/${S.me.uid}`);
}
function typing() {
  if (!S.live || !S.connected) return;
  clearTimeout(typingTimer);
  typingTimer = setTimeout(stopTyping, 3000);
  if (now() - typingSent < 2500) return;
  typingSent = now();
  for (const p of typingPaths()) {
    onDisconnect(R(p)).remove();
    set(R(p), { t: serverTimestamp(), g: isGroup(S.chat) ? S.chat.slice(2) : null }).catch(() => {});
  }
}
function stopTyping() {
  clearTimeout(typingTimer);
  if (!typingSent || !S.chat || !S.live) return;
  typingSent = 0;
  typingPaths().forEach(p => remove(R(p)).catch(() => {}));
}

function dateLabel(t) {
  const d = new Date(t).toDateString();
  if (d === new Date(now()).toDateString()) return 'Today';
  if (d === new Date(now() - 86400000).toDateString()) return 'Yesterday';
  return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

let lastRendered = new Set(), renderedChat = null;
function renderMessages(toBottom) {
  const box = $('#msgs');
  if (!box || !S.chat) return;
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  const list = [...S.msgs.values()].filter(m => m.chat === S.chat && !m.hidden && (!chatQuery || (!m.deleted && !m.once && (m.type === 'text' ? m.body : m.fn || '').toLowerCase().includes(chatQuery)))).sort((a, b) => a.at - b.at);
  if (renderedChat !== box) { renderedChat = box; lastRendered = new Set(list.map(m => m.id)); }
  // voice bajano obosthay redraw korle theme jay, tai purono bubble rekhe dei
  const old = new Map([...box.querySelectorAll('[data-key]')].map(el => [el.dataset.key, el]));
  let lastDay = '';
  const next = list.flatMap(m => {
    const key = [m.id, m.status, m.deleted, !!m.body, m.opened, nameOf(m.from)].join('|');
    const el = old.get(key) || bubble(m, key, !lastRendered.has(m.id));
    const date = new Date(m.at).toDateString();
    if (date === lastDay) return [el];
    lastDay = date;
    const sepKey = 'day|' + date + dateLabel(m.at);
    return [old.get(sepKey) || h('div', { class: 'datesep', 'data-key': sepKey }, dateLabel(m.at)), el];
  });
  // shudhu ja bodlache ta-i sorai/boshai, baki bubble jaygay thake (audio/video thame na)
  next.forEach((el, i) => { if (box.children[i] !== el) box.insertBefore(el, box.children[i] || null); });
  while (box.children.length > next.length) box.lastElementChild.remove();
  lastRendered = new Set(list.map(m => m.id));
  if (toBottom || atBottom) box.scrollTop = box.scrollHeight;
  renderChatHead();
}

const TICKS = { pending: '…', sent: '✓', delivered: '✓✓', seen: '✓✓', opened: '✓✓ opened', failed: 'not sent' };
function bubble(m, key, isNew) {
  let content;
  if (m.deleted) content = h('i', {}, m.note || 'Deleted');
  else if (m.once) {
    content = m.out ? h('div', { class: 'once' }, 'View once ' + ({ text: 'message', image: 'photo', video: 'video' }[m.type] || 'voice'))
      : m.opened ? h('i', {}, 'Opened')
      : h('button', { class: 'once', onclick: () => openOnce(m) }, 'Tap to view (once)');
  } else if (m.type === 'image') content = h('img', { src: safeUrl(m.body), alt: 'photo', onclick: () => viewer(h('img', { src: safeUrl(m.body) })), onload: () => { const b = $('#msgs'); if (b && isNew) b.scrollTop = b.scrollHeight; } });
  else if (m.type === 'audio') content = h('audio', { src: safeUrl(m.body), controls: true, preload: 'metadata' });
  else if (m.type === 'video') content = h('video', { src: safeUrl(m.body), controls: true, preload: 'metadata', playsInline: true });
  else if (m.type === 'file') content = h('a', { class: 'filelink', href: safeUrl(m.body).startsWith('data:application/octet-stream;') ? m.body : '#', download: m.fn || 'file' }, '' + (m.fn || 'File'));
  else content = h('span', {}, m.body);

  const el = h('div', { class: 'bubble' + (m.out ? ' me' : '') + (isNew ? ' new' : ''), 'data-key': key },
    !m.out && isGroup(m.chat) ? h('span', { class: 'who' }, nameOf(m.from)) : null,
    m.fwd && !m.deleted ? h('small', { class: 'fwd' }, 'Forwarded') : null,
    m.re && !m.deleted ? h('div', { class: 'quote' }, h('b', {}, m.re.name), h('small', {}, m.re.text)) : null,
    content,
    h('span', { class: 'meta' }, time(m.at) + ' ', m.out && !m.deleted ? h('span', { class: m.status === 'seen' || m.status === 'opened' ? 'seen' : '' }, TICKS[m.status] || '') : null));

  // long press / right click = delete menu
  let press;
  const menu = e => {
    e?.preventDefault();
    const cur = S.msgs.get(m.id);
    const usable = cur && !cur.deleted && !cur.once;
    const s = sheet(
      usable ? h('button', { class: 'btn ghost', onclick: () => { s.remove(); replying = { id: cur.id, name: cur.out ? S.profile.name || 'User' : nameOf(cur.from), text: preview(cur).slice(0, 120) }; renderComposer(); $('#composer textarea')?.focus(); } }, 'Reply') : null,
      usable ? h('button', { class: 'btn ghost', onclick: () => { s.remove(); forwardSheet(cur); } }, 'Forward') : null,
      usable && !cur.out ? h('button', { class: 'btn ghost', onclick: () => { s.remove(); report(cur.from, cur.type, cur.body); } }, 'Report') : null,
      m.type === 'text' && !m.once && !m.deleted ? h('button', { class: 'btn ghost', onclick: () => { navigator.clipboard?.writeText(m.body); s.remove(); } }, 'Copy') : null,
      h('button', { class: 'btn ghost', onclick: () => { deleteMessage(S.msgs.get(m.id), false); s.remove(); } }, 'Delete from my phone'),
      m.out && !m.deleted ? h('button', { class: 'btn', onclick: () => { deleteMessage(S.msgs.get(m.id), true); s.remove(); } }, 'Delete for everyone') : null,
      m.status === 'failed' ? h('button', { class: 'btn', onclick: () => { const cur = S.msgs.get(m.id); cur.status = 'pending'; deliver(cur, cur.to); s.remove(); } }, 'Send again') : null);
  };
  el.addEventListener('animationend', () => el.classList.remove('new'));
  el.addEventListener('contextmenu', menu);
  el.addEventListener('touchstart', () => press = setTimeout(menu, 550), { passive: true });
  ['touchend', 'touchmove', 'touchcancel'].forEach(t => el.addEventListener(t, () => clearTimeout(press), { passive: true }));
  return el;
}

function viewer(...content) {
  const v = h('div', { class: 'viewer', oncontextmenu: e => e.preventDefault() }, ...content,
    h('button', { class: 'btn', onclick: () => v.remove() }, 'Close'));
  $('#layers').append(v);
  return v;
}

async function openOnce(m) {
  const cur = S.msgs.get(m.id);
  if (!cur || cur.opened || !cur.body) return;
  const { type, body } = cur;
  cur.opened = true; cur.read = true; cur.body = '';
  await save(cur);
  if (S.live) set(R(`receipts/${cur.from}/${cur.id}/${S.me.uid}`), { state: 'opened', ts: serverTimestamp() }).catch(() => {});
  viewer(type === 'image' ? h('img', { src: safeUrl(body) }) : type === 'video' ? h('video', { src: safeUrl(body), controls: true, autoplay: true, playsInline: true, controlsList: 'nodownload' }) : type === 'audio' ? h('audio', { src: safeUrl(body), controls: true, autoplay: true }) : h('div', { class: 'text' }, body));
  renderMessages();
}

/* ---------- media ---------- */
function loadImage(file) {
  return new Promise((ok, no) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); ok(img); };
    img.onerror = no;
    img.src = url;
  });
}
async function shrink(file) {
  const img = await loadImage(file);
  for (let size = 1280, q = 0.75; size >= 400; size *= 0.75, q -= 0.05) {
    const k = Math.min(1, size / Math.max(img.width, img.height));
    const c = h('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) });
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const data = c.toDataURL('image/jpeg', q);
    if (data.length < 700000) return data;
  }
  throw new Error('too big');
}

async function startRecording(chat, setOnce) {
  if (!navigator.mediaDevices || !window.MediaRecorder) return toast('This browser cannot record voice');
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { return alert('Allow microphone permission'); }
  if (S.chat !== chat) return stream.getTracks().forEach(t => t.stop());
  // mp4 iPhone + Android dui jaygay baje
  const mimeType = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t));
  const rec = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 });
  const chunks = [];
  let secs = 0;
  const label = h('div', { class: 'rec' }, '● 0:00');
  const timer = setInterval(() => { secs++; label.textContent = `● ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`; if (secs >= 120) stopRecording(true); }, 1000);
  rec.ondataavailable = e => chunks.push(e.data);
  rec.onstop = () => {
    clearInterval(timer);
    stream.getTracks().forEach(t => t.stop());
    if (rec.keep) {
      const reader = new FileReader();
      const wasOnce = once;
      reader.onload = () => sendMessage(chat, 'audio', reader.result, wasOnce).then(() => setOnce(false));
      reader.readAsDataURL(new Blob(chunks, { type: rec.mimeType.split(';')[0] }));
    }
    if (S.chat === chat) renderComposer();
  };
  recorder = rec;
  rec.start();
  $('#composer').replaceChildren(h('div', { class: 'composer' },
    h('button', { class: 'round', onclick: () => stopRecording(false) }, ico('trash')), label,
    h('button', { class: 'round send', onclick: () => stopRecording(true) }, ico('send'))));
}
function stopRecording(keep) {
  if (!recorder || recorder.state === 'inactive') return;
  recorder.keep = keep;
  recorder.stop();
  recorder = null;
}

/* ---------- status ---------- */
const liveStatuses = uid => Object.entries(S.statuses[uid] || {}).filter(([, s]) => now() - s.ts < STATUS_TTL_HOUR * 3600000).sort((a, b) => a[1].ts - b[1].ts);

function tabStatus(list) {
  const me = S.me.uid;
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => {
    if (file.files[0]) postStatus('image', await shrink(file.files[0]));
  } });
  const mine = liveStatuses(me);
  const others = [...new Set([...Object.keys(S.contacts), ...Object.keys(S.openPeople)])].filter(u => u !== me && !S.blocks[u] && liveStatuses(u).length);
  list.replaceChildren(
    h('div', { class: 'item', onclick: () => mine.length && showStatus(me) }, avatar(S.profile.name, S.details.photo, mine.length ? 'story' : ''),
      h('div', { class: 'mid' }, h('b', {}, 'My status'), h('small', {}, mine.length ? `${mine.length} status update(s)` : 'Add a new status'))),
    h('div', { class: 'pad' }, h('div', { class: 'row2' },
      h('button', { class: 'btn', style: 'flex:1', onclick: () => {
        const t = h('textarea', { class: 'field', rows: 3, maxLength: 500, placeholder: 'What’s on your mind?' });
        const s = sheet(t, h('button', { class: 'btn', onclick: () => { if (t.value.trim()) { postStatus('text', t.value.trim()); s.remove(); } } }, 'Post'));
      } }, 'Text'),
      h('button', { class: 'btn', style: 'flex:1', onclick: () => file.click() }, 'Photo')), file),
    h('div', { class: 'section' }, 'Recent updates'),
    ...(others.length ? others.map(u => userRow(u, day(liveStatuses(u).at(-1)[1].ts), () => showStatus(u), null, 'story')) : [h('div', { class: 'empty' }, 'No status updates')]));
}

async function postStatus(type, body) {
  if (!S.connected) return toast('Internet is needed to post a status');
  try { await set(push(R(`statuses/${S.me.uid}`)), { type, body, ts: serverTimestamp() }); toast('Status posted'); }
  catch { toast('Could not post status'); }
}

function showStatus(uid) {
  const items = liveStatuses(uid);
  let i = 0, timer;
  const stage = h('div');
  const v = viewer(h('b', {}, uid === S.me.uid ? 'My status' : nameOf(uid)), stage,
    uid === S.me.uid ? h('button', { class: 'btn ghost', onclick: () => { remove(R(`statuses/${uid}/${items[i][0]}`)); v.remove(); } }, 'Delete') : null);
  const show = () => {
    if (!v.isConnected) return;
    const s = items[i][1];
    stage.replaceChildren(s.type === 'image' ? h('img', { src: safeUrl(s.body), style: 'max-height:65dvh' }) : h('div', { class: 'text' }, s.body),
      h('small', {}, `${i + 1}/${items.length} • ${day(s.ts)}`));
    clearTimeout(timer);
    timer = setTimeout(() => { if (i < items.length - 1) { i++; show(); } else v.remove(); }, 6000);
  };
  stage.onclick = () => { if (i < items.length - 1) { i++; show(); } else v.remove(); };
  show();
}

/* ---------- settings ---------- */
function toggle(title, help, checked, onchange) {
  const box = h('input', { type: 'checkbox', checked, onchange: () => onchange(box.checked, box) });
  return h('label', { class: 'switch' }, h('div', {}, title, h('small', {}, help)), box);
}

function applyWallpaper(data) {
  const root = document.documentElement.style;
  if (data) root.setProperty('--wall', `url("${data}")`); else root.removeProperty('--wall');
}

function storageMeter() {
  const num = h('b', {}, '0%'), fill = h('i'), text = h('small', {}, '');
  const box = h('div', { class: 'meter' }, h('div', { class: 'meter-top' }, h('span', {}, 'Storage'), num), h('div', { class: 'meter-bar' }, fill), text);
  navigator.storage?.estimate?.().then(({ usage, quota }) => {
    const pct = quota ? usage / quota * 100 : 0;
    text.textContent = `${(usage / 1048576).toFixed(1)} MB used (of ${(quota / 1048576).toFixed(0)} MB)`;
    let start;
    const step = t => {
      start ??= t;
      const k = Math.min(1, (t - start) / 1200), v = pct * (1 - (1 - k) ** 3);
      num.textContent = v.toFixed(pct < 1 ? 2 : 1) + '%';
      fill.style.width = `max(6px, ${v}%)`;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  return box;
}

/* ---------- Google Drive backup ---------- */
const DAY = 86400000;
async function backupNow() {
  await drive.connect();
  let key = await getKv('backupKey');
  if (!key) {
    const pass = prompt('Create a backup password (min 8 characters). If you forget it, backups cannot be restored.');
    if (!pass || pass.length < 8) throw new Error('Backup password needs 8 characters');
    if (prompt('Type the password again') !== pass) throw new Error('Passwords do not match');
    await setKv('backupKey', key = await drive.makeKey(pass));
  }
  await drive.upload(S.me.uid, { uid: S.me.uid, msgs: [...S.msgs.values()].filter(m => !m.once), settings: S.settings, wallpaper: await getKv('wallpaper') }, key);
  await setKv('lastBackup', Date.now());
}

async function restoreDrive(id) {
  const pass = prompt('Backup password');
  if (!pass) return;
  const data = await drive.download(id, pass);
  if (data.uid !== S.me.uid) throw new Error('This backup belongs to another account');
  for (const m of data.msgs) if (!S.msgs.has(m.id)) await save(m.status === 'pending' ? { ...m, status: 'failed' } : m);
  Object.assign(S.settings, data.settings);
  if (data.wallpaper) { await setKv('wallpaper', data.wallpaper); applyWallpaper(data.wallpaper); }
  saveSnapshot(); syncPeople();
}

async function autoBackup() {
  const every = { daily: DAY, weekly: 7 * DAY }[S.settings.backup];
  if (!every || !S.connected || Date.now() - (await getKv('lastBackup') || 0) < every) return;
  if (!drive.connected()) return toast('Backup is due: Settings > Back up now');
  await backupNow().catch(e => toast(e.message));
}
setInterval(() => S.started && autoBackup(), 30 * 60000);
setTimeout(() => S.started && autoBackup(), 8000);

function cloudBox() {
  drive.preload();
  const who = h('b', {}, 'No Google account connected');
  const showWho = email => { if (email) { who.textContent = 'Connected: ' + email; drive.setHint(email); } };
  getKv('googleEmail').then(showWho);
  const link = async choose => {
    await drive.connect(choose);
    const email = await drive.account();
    await setKv('googleEmail', email); showWho(email); files.replaceChildren();
  };
  const last = h('small', {}, 'Last backup: never');
  const files = h('div', { class: 'pad' });
  getKv('lastBackup').then(t => { if (t) last.textContent = 'Last backup: ' + new Date(t).toLocaleString(); });
  const run = (label, fn, ghost) => h('button', { class: 'btn' + (ghost ? ' ghost' : ''), onclick: async e => {
    const b = e.currentTarget;
    b.disabled = true;
    try { await fn(); } catch (ex) { toast(ex.message); }
    b.disabled = false;
  } }, label);
  const show = async () => {
    await drive.connect();
    const found = await drive.list(S.me.uid);
    files.replaceChildren(...found.map(f => h('div', { class: 'meter' },
      h('div', {}, `${new Date(f.createdTime).toLocaleString()} (${(f.size / 1048576).toFixed(1)} MB)`),
      run('Restore', async () => { await restoreDrive(f.id); toast('Restore finished'); }),
      run('Delete', async () => { if (confirm('Delete this backup?')) { await drive.remove(f.id); await show(); } }, true))),
      found.length ? '' : h('small', {}, 'No backups yet'));
  };
  const every = h('select', { class: 'field', onchange: () => { S.settings.backup = every.value; saveSnapshot(); } },
    [['off', 'Auto backup: off'], ['daily', 'Every day'], ['weekly', 'Every 7 days']].map(([v, t]) => h('option', { value: v }, t)));
  every.value = S.settings.backup || 'off';
  return h('div', { class: 'pad' }, who,
    run('Connect Google account', () => link(false), true),
    run('Use another account', () => link(true), true),
    run('Back up now', async () => { toast('Backing up...'); await backupNow(); showWho(await drive.account()); last.textContent = 'Last backup: ' + new Date().toLocaleString(); toast('Backup finished'); }),
    last, every,
    run('Show backups / Restore', show, true), files);
}

/* ---------- crop editor ---------- */
function cropPhoto(img) {
  const size = 280;
  const c = h('canvas', { width: size, height: size, class: 'crop' });
  let zoom = 1, turn = 0, x = 0, y = 0, last = null;
  const draw = () => {
    const k = size / Math.min(img.width, img.height) * zoom;
    const [w, ht] = turn % 2 ? [img.height * k, img.width * k] : [img.width * k, img.height * k];
    const mx = (w - size) / 2, my = (ht - size) / 2;
    x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y));
    const g = c.getContext('2d');
    g.clearRect(0, 0, size, size);
    g.save(); g.translate(size / 2 + x, size / 2 + y); g.rotate(turn * Math.PI / 2);
    g.drawImage(img, -img.width * k / 2, -img.height * k / 2, img.width * k, img.height * k);
    g.restore();
  };
  c.onpointerdown = e => { last = e; c.setPointerCapture(e.pointerId); };
  c.onpointermove = e => { if (!last) return; const r = size / c.clientWidth; x += (e.clientX - last.clientX) * r; y += (e.clientY - last.clientY) * r; last = e; draw(); };
  c.onpointerup = c.onpointercancel = () => last = null;
  const slider = h('input', { type: 'range', min: 1, max: 4, step: 0.01, value: 1, oninput: () => { zoom = +slider.value; draw(); } });
  const save = h('button', { class: 'btn', onclick: async () => {
    save.disabled = true;
    const out = h('canvas', { width: 256, height: 256 });
    out.getContext('2d').drawImage(c, 0, 0, 256, 256);
    try { await setPhoto(out.toDataURL('image/jpeg', 0.8)); s.remove(); toast('Photo updated'); }
    catch (e) { toast(e.message); save.disabled = false; }
  } }, 'Save photo');
  const s = sheet(h('h3', {}, 'Edit photo'), c, slider,
    h('button', { class: 'btn ghost', onclick: () => { turn++; draw(); } }, 'Rotate'), save);
  draw();
}
async function setPhoto(photo) {
  if (!S.connected) throw new Error('Internet is needed');
  await call('photo', { session: lsGet('mh2.session'), photo }, 'chat');
  S.details = { ...S.details, photo };
  saveSnapshot(); renderTab(true);
}

const PAGES = [['profile', 'user', 'Profile', 'Name, photo, about'], ['privacy', 'lock', 'Privacy', 'Last seen, read receipts, blocked'],
  ['chats', 'chat', 'Chats', 'Wallpaper, chat backup'], ['backup', 'cloud', 'Google Drive backup', 'Back up and restore'],
  ['devices', 'phone', 'Linked devices', 'Where you are logged in'], ['data', 'data', 'Storage and data', 'Usage, cache, permissions'], ['update', 'refresh', 'App update', 'Version 19']];

function tabSettings(list) {
  const me = S.me.uid, p = S.profile, d = S.details;
  const go = page => { S.settingsPage = page; list.scrollTop = 0; renderTab(true); };
  const row = (icon, title, sub, onclick) => h('div', { class: 'item row', onclick }, h('span', { class: 'ico' }, ico(icon)),
    h('div', { class: 'mid' }, h('b', {}, title), h('small', {}, sub)));
  const page = PAGES.find(x => x[0] === S.settingsPage);
  if (!page) {
    return list.replaceChildren(
      h('div', { class: 'item me-row', onclick: () => go('profile') }, avatar(p.name, d.photo, 'me-photo'),
        h('div', { class: 'mid' }, h('b', {}, p.name || 'User'), h('small', {}, d.about || ''))),
      ...PAGES.map(([id, icon, title, sub]) => row(icon, title, sub, () => go(id))),
      row('logout', 'Log out', 'Chats stay on this phone', logout));
  }
  const online_ = fn => async (v, box) => {
    try { if (!S.connected) throw new Error(); await fn(v); }
    catch { if (box) box.checked = !v; toast('Internet is needed to make changes'); }
  };
  const local = k => v => { S.settings[k] = v; saveSnapshot(); if (k === 'lastSeen') setTimeout(() => setPresence(true), 0); };
  const views = {
    profile() {
      const name = h('input', { class: 'field', value: p.name || '', maxLength: 40, placeholder: 'Name' });
      const about = h('input', { class: 'field', value: d.about || '', maxLength: 140, placeholder: 'About' });
      const pick = h('input', { type: 'file', accept: 'image/jpeg,image/png', hidden: true, onchange: async () => {
        if (!pick.files[0]) return;
        try { cropPhoto(await loadImage(pick.files[0])); } catch { toast('Cannot open this picture'); }
        pick.value = '';
      } });
      const edit = () => { const img = new Image(); img.onload = () => cropPhoto(img); img.src = d.photo; };
      return [h('div', { class: 'pad' }, avatar(p.name, d.photo, 'big'), pick,
        h('button', { class: 'btn ghost', onclick: () => pick.click() }, 'Upload photo'),
        d.photo?.startsWith('data:image/') ? h('button', { class: 'btn ghost', onclick: edit }, 'Crop / edit photo') : null,
        d.photo ? h('button', { class: 'btn ghost', onclick: () => confirm('Delete your photo?') && setPhoto('').catch(e => toast(e.message)) }, 'Delete photo') : null,
        name, about,
        h('button', { class: 'btn', onclick: online_(async () => {
          const n = name.value.trim();
          if (n.length < 2) return toast('Enter your name');
          await update(R(`profiles/${me}`), { name: n, nameLower: n.toLowerCase() });
          await update(R(`details/${me}`), { about: about.value.trim() });
          toast('Saved');
        }) }, 'Save profile'))];
    },
    privacy: () => [
      toggle('Public profile', 'When off, only contacts see your photo and about', !!p.public, online_(v => set(R(`profiles/${me}/public`), v))),
      toggle('Open to everyone', 'When on, anyone can see your status and message you', !!p.open, online_(v => set(R(`profiles/${me}/open`), v))),
      toggle('Show last seen', 'When off, your last seen is hidden', S.settings.lastSeen, local('lastSeen')),
      toggle('Read receipts', 'When off, others won’t know you have seen', S.settings.receipts, local('receipts')),
      h('div', { class: 'section' }, 'Blocked'),
      ...Object.keys(S.blocks).map(u => userRow(u, 'Tap to unblock', () => profileSheet(u)))],
    chats() {
      const wall = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => {
        if (!wall.files[0]) return;
        try { const data = await shrink(wall.files[0]); await setKv('wallpaper', data); applyWallpaper(data); toast('Wallpaper set'); }
        catch { toast('Could not set this picture'); }
      } });
      const importer = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => restore(importer.files[0]) });
      return [wall, importer,
        row('image', 'Chat wallpaper', 'Choose from phone', () => wall.click()),
        row('undo', 'Default wallpaper', 'Reset', async () => { await setKv('wallpaper', null); applyWallpaper(); toast('Default wallpaper'); }),
        row('down', 'Download chat backup', 'Save a file on this phone', backup),
        row('up', 'Restore from file', 'Use a downloaded backup', () => importer.click()),
        row('trash', 'Delete all chats', 'Only on this phone', () => clearChat())];
    },
    backup: () => [cloudBox()],
    devices: () => [devicesBox()],
    data: () => [h('div', { class: 'pad' }, storageMeter(),
      h('button', { class: 'btn ghost', onclick: clearMedia }, 'Clear media cache'),
      askPermission('Location', getGeo),
      askPermission('Notification', async () => await Notification.requestPermission() === 'granted'),
      askPermission('Camera', media({ video: true })),
      askPermission('Microphone', media({ audio: true })))],
    update: () => [h('div', { class: 'pad' }, h('button', { class: 'btn', onclick: updateApp }, 'Update app'), h('small', {}, 'Version 19'))]
  };
  list.replaceChildren(h('div', { class: 'subhead' }, h('button', { onclick: () => go(null), 'aria-label': 'Back' }, '‹'), h('b', {}, page[2])), ...views[page[0]]());
}

/* ---------- chat list: long press menu ---------- */
function onHold(el, fn) {
  let timer, held = false;
  const stopHold = () => clearTimeout(timer);
  el.addEventListener('touchstart', () => { held = false; timer = setTimeout(() => { held = true; fn(); }, 550); }, { passive: true });
  ['touchend', 'touchmove', 'touchcancel'].forEach(t => el.addEventListener(t, stopHold, { passive: true }));
  el.addEventListener('contextmenu', e => { e.preventDefault(); stopHold(); if (!held) fn(); held = true; });
  el.addEventListener('click', e => { if (held) { e.stopImmediatePropagation(); held = false; } }, true);
}
function chatMenu(id) {
  const pins = S.settings.pins || [];
  const i = pins.indexOf(id);
  const done = next => { if (next) S.settings.pins = next; saveSnapshot(); s.remove(); renderTab(true); };
  const move = step => {
    const next = pins.filter(x => x !== id);
    next.splice(Math.max(0, i < 0 ? (step < 0 ? 0 : next.length) : i + step), 0, id);
    done(next);
  };
  const option = (label, fn) => h('button', { class: 'btn ghost', onclick: fn }, label);
  const s = sheet(h('h3', {}, chatTitle(id)),
    option(i < 0 ? 'Pin to top' : 'Unpin', () => done(i < 0 ? [id, ...pins] : pins.filter(x => x !== id))),
    option('Move up', () => move(-1)), option('Move down', () => move(1)),
    option('Delete chat', async () => {
      if (!confirm('Delete this chat from this phone?')) return;
      for (const m of [...S.msgs.values()]) if (m.chat === id) { S.msgs.delete(m.id); await delMsg(m.id); }
      S.settings.removed = { ...S.settings.removed, [id]: now() };
      done(pins.filter(x => x !== id));
    }));
}

function backup() {
  const data = [...S.msgs.values()].filter(m => !m.once);
  const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify({ uid: S.me.uid, msgs: data })], { type: 'application/json' })), download: 'mh2-chat-backup.json' });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function restore(file) {
  try {
    const j = JSON.parse(await file.text());
    if (j.uid !== S.me.uid || !Array.isArray(j.msgs)) return alert('This backup belongs to another account');
    for (const m of j.msgs) {
      if (typeof m.id === 'string' && typeof m.chat === 'string' && !S.msgs.has(m.id)) {
        await save(m.status === 'pending' ? { ...m, status: 'failed' } : m);
      }
    }
    syncPeople(); toast('Restored');
  } catch { alert('Cannot read the backup file'); }
}

async function logout() {
  if (!confirm('Log out? Chats will stay on this phone.')) return;
  if (S.connected) await set(R(`presence/${S.me.uid}`), { online: false, lastSeen: S.settings.lastSeen ? serverTimestamp() : null }).catch(() => {});
  lsSet('mh2.me', null);
  await call('pushToken', { session: lsGet('mh2.session'), token: '' }, 'chat').catch(() => {});
  await call('logout', { session: lsGet('mh2.session') }).catch(() => {});
  lsSet('mh2.session', null);
  await signOut(auth);
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('service-worker.js').catch(() => {});
/* Keyboard khulle screen ke dekha jay emon jaygay rakha, header upore chole jabe na */
const vv = window.visualViewport;
if (vv) {
  const fit = () => {
    const box = document.getElementById('msgs');
    const atEnd = box && box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    document.documentElement.style.setProperty('--vvh', vv.height + 'px');
    document.documentElement.style.setProperty('--vvt', vv.offsetTop + 'px');
    if (atEnd) requestAnimationFrame(() => { box.scrollTop = box.scrollHeight; });
  };
  vv.addEventListener('resize', fit);
  vv.addEventListener('scroll', fit);
  fit();
}
