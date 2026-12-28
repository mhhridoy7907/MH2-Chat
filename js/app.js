import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, signInWithCustomToken, signOut, onAuthStateChanged }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { getDatabase, ref, get, set, update, remove, push, onValue, onChildAdded, onChildChanged, onDisconnect,
  serverTimestamp, query, orderByChild, startAt, endAt, equalTo, limitToFirst, limitToLast }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';
import { API_URL, DATA_TTL_MIN, STATUS_TTL_HOUR, chatConfig } from './config.js';
import { COUNTRIES, flag } from './countries.js';
import { openStore, allMsgs, putMsg, delMsg, getKv, setKv } from './store.js';

const chatApp = initializeApp(chatConfig);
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
async function call(action, data = {}, path = 'account') {
  let j;
  try {
    const r = await fetch(`${API_URL}/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...data, device: deviceId() }) });
    j = await r.json();
  } catch {
    throw new Error('Server e jete parchi na. Internet check korun');
  }
  if (!j.ok) throw new Error(j.error || 'Somossa hoyeche');
  return j;
}
const nice = e => e.message;

function authScreen(children) {
  closeLayers();
  $('#app').replaceChildren(h('div', { class: 'auth' }, h('img', { src: 'assets/icon-192.png', alt: '' }), h('h1', {}, 'MH2 Chat'), children));
}

function form(fields, label, action, extra = []) {
  const err = h('div', { class: 'err' });
  const btn = h('button', { class: 'btn', type: 'submit' }, label);
  return h('form', { class: 'card', onsubmit: async e => {
    e.preventDefault();
    btn.disabled = true; err.textContent = ''; btn.textContent = 'Opekkha korun...';
    try { await action(); } catch (ex) { err.textContent = nice(ex); toast(nice(ex)); }
    btn.disabled = false; btn.textContent = label;
  } }, ...fields, err, btn, ...extra);
}

const input = (props) => h('input', { class: 'field', required: true, ...props });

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
const resendBtn = fn => linkBtn('OTP abar pathan', () => fn().then(() => toast('OTP pathano hoyeche')).catch(e => toast(e.message)));

function showLogin() {
  const email = input({ type: 'email', placeholder: 'Email', autocomplete: 'username' });
  const pass = input({ type: 'password', placeholder: 'Password', autocomplete: 'current-password' });
  authScreen(form([email, pass], 'Login', () => login(email.value.trim().toLowerCase(), pass.value), [
    linkBtn('Password bhule gechen?', showForgot),
    linkBtn('Notun account khulun (Register)', showRegister)
  ]));
}

function countryPicker() {
  let chosen = COUNTRIES.find(c => c[0] === 'BD');
  const text = c => `${flag(c[0])} ${c[2]} (+${c[1]})`;
  const btn = h('button', { class: 'field country', type: 'button', onclick: () => {
    const list = h('div', { class: 'countries' });
    const draw = q => list.replaceChildren(...COUNTRIES.filter(c => `${c[2]} +${c[1]} ${c[0]}`.toLowerCase().includes(q))
      .map(c => h('button', { type: 'button', class: 'item', onclick: () => { chosen = c; btn.textContent = text(c); s.remove(); } }, text(c))));
    const search = h('input', { class: 'field', placeholder: '🔍 Country khujun', oninput: () => draw(search.value.trim().toLowerCase()) });
    const s = sheet(h('h3', {}, 'Country'), search, list);
    draw('');
  } }, text(chosen));
  return { el: btn, get: () => chosen };
}

function showRegister() {
  const name = input({ placeholder: 'Full Name', maxLength: 40, autocomplete: 'name' });
  const email = input({ type: 'email', placeholder: 'Email', autocomplete: 'username' });
  const country = countryPicker();
  const phone = input({ type: 'tel', inputMode: 'tel', placeholder: 'Phone Number', maxLength: 18, autocomplete: 'tel-national' });
  const pass = passInput('Password (min 8)'), again = passInput('Confirm Password');
  authScreen(form([name, email, country.el, phone, pass, again], 'Registration korun', async () => {
    if (pass.value !== again.value) throw new Error('Duita password milche na');
    const d = { name: name.value.trim(), email: email.value.trim().toLowerCase(), password: pass.value };
    const res = await call('register', { ...d, confirm: again.value, country: country.get()[0], dial: country.get()[1], phone: phone.value });
    await startOtp(d, res);
  }, [linkBtn('Account ache? Login', showLogin)]));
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
  const info = error ? 'OTP pathano jay nai: ' + error + '. "OTP abar pathan" chapun.' : cred.email + ' e 6 digit OTP pathano hoyeche (5 minute cholbe)';
  authScreen(form([h('p', { class: error ? 'err' : 'center' }, info), otp], 'Verify korun',
    async () => enterChat(await call('verifyOtp', { ...cred, otp: otp.value })),
    [resendBtn(() => call('resendOtp', cred)), linkBtn('Login e fire jan', showLogin)]));
}

function showForgot() {
  const email = input({ type: 'email', placeholder: 'Email', autocomplete: 'username' });
  authScreen(form([email], 'OTP pathan', async () => {
    const to = email.value.trim().toLowerCase();
    toast((await call('forgot', { email: to })).message);
    const otp = otpInput();
    authScreen(form([h('p', { class: 'center' }, 'Account thakle ' + to + ' e OTP gechhe'), otp], 'OTP verify korun', async () => {
      const { resetToken } = await call('verifyReset', { email: to, otp: otp.value });
      const pass = passInput('Notun Password'), again = passInput('Confirm Password');
      authScreen(form([pass, again], 'Password bodlan', async () => {
        if (pass.value !== again.value) throw new Error('Duita password milche na');
        await call('resetPassword', { resetToken, password: pass.value, confirm: again.value });
        showLogin(); toast('Password bodlano hoyeche');
      }, [linkBtn('Login e fire jan', showLogin)]));
    }, [resendBtn(() => call('forgot', { email: to })), linkBtn('Login e fire jan', showLogin)]));
  }, [linkBtn('Login e fire jan', showLogin)]));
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
  navigator.storage?.persist?.();
  checkStorage();
}

function stop() {
  S.offs.forEach(off => off());
  Object.values(S.subs).flat().forEach(off => off());
  closeLayers();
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
  alert('Phone er storage prai full! Kichu jayga khali korun, na hole notun message save hobe na.');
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

  watch('.info/serverTimeOffset', v => S.offset = v || 0);
  watch('.info/connected', v => { S.connected = !!v; if (v) { setPresence(true); flush(); } });
  watch(`profiles/${uid}`, v => { if (v) { S.profile = v; setPresence(!document.hidden); } });
  watch(`details/${uid}`, v => S.details = v || {});
  watch(`contacts/${uid}`, v => { S.contacts = v || {}; syncPeople(); });
  watch(`blocks/${uid}`, v => S.blocks = v || {});
  watch(`banned/${uid}`, v => { const was = S.banned; S.banned = v; if (v && !was) { lastTouch = 0; touchActive(); alert('Admin apnar chat access bondho koreche'); } });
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
      await set(R(`details/${uid}`), { photo: '', about: 'Hey! Ami MH2 Chat use korchi', country: pending?.country || '' });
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
  if (!document.hidden) { markSeen(); flush(); touchActive(); }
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
    if (target && target.from === e.from) await save(wipe(target, 'Ei message delete kora hoyeche'));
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
  const note = everyone ? 'Apni ei message delete korechen' : '';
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
  if (m.deleted) return '🚫 Deleted message';
  if (m.once) return '① View once';
  return m.type === 'text' ? m.body : m.type === 'image' ? '📷 Photo' : m.type === 'video' ? '🎬 Video' : m.type === 'file' ? '📄 ' + (m.fn || 'File') : '🎤 Voice message';
}

async function notify(chat) {
  if (!document.hidden || !S.settings.notify || !('Notification' in window) || Notification.permission !== 'granted') return;
  const reg = await navigator.serviceWorker?.getRegistration();
  reg?.showNotification(chatTitle(chat), { body: 'Notun message', icon: 'assets/icon-192.png', tag: chat });
}

/* ================= main screen ================= */
const TABS = [['chats', '💬', 'Chats'], ['status', '⭕', 'Status'], ['people', '👥', 'People'], ['settings', '⚙️', 'Settings']];

function renderMain() {
  $('#app').replaceChildren(
    h('header', {}, h('img', { src: 'assets/icon-192.png', width: 34, height: 34, alt: '' }), h('h2', { id: 'title' })),
    h('div', { id: 'net' }),
    h('div', { class: 'list', id: 'list' }),
    h('nav', { class: 'tabs' }, TABS.map(([id, icon, label]) =>
      h('button', { 'data-tab': id, onclick: () => { S.tab = id; $('#list').scrollTop = 0; renderTab(true); } }, h('span', {}, icon), label))));
  renderTab(true);
}

let queued = false;
function refresh() {
  if (queued) return;
  queued = true;
  setTimeout(() => { queued = false; renderTab(); renderChatHead(); }, 60);
}

function renderTab(force) {
  const list = $('#list');
  if (!list || !S.started) return;
  $('#title').textContent = S.tab === 'chats' ? 'MH2 Chat' : TABS.find(t => t[0] === S.tab)[2];
  document.querySelectorAll('.tabs button').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === S.tab);
    if (b.dataset.tab === 'people') b.lastChild.textContent = 'People' + (Object.keys(S.requests).length ? ` (${Object.keys(S.requests).length})` : '');
  });
  $('#net').replaceChildren(...(S.connected ? [] : [h('div', { class: 'offline' }, 'Offline - purono chat porte parben')]));
  // search / settings e likhar somoy redraw korle lekha haray, tai skip
  if (!force && S.tab === 'settings') return;
  if (!force && list.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  ({ chats: tabChats, status: tabStatus, people: tabPeople, settings: tabSettings })[S.tab](list);
}

function userRow(uid, sub, onclick, right, cls = '') {
  return h('div', { class: 'item', onclick }, avatar(nameOf(uid), photoOf(uid), cls + (online(uid) ? ' on' : '')),
    h('div', { class: 'mid' }, h('b', {}, nameOf(uid) + (S.people[uid]?.owner ? ' ✔️' : '')), h('small', {}, sub)), right);
}

function tabChats(list) {
  const last = {}, unread = {};
  for (const m of S.msgs.values()) {
    if (m.hidden) continue;
    if (!last[m.chat] || m.at > last[m.chat].at) last[m.chat] = m;
    if (!m.out && !m.read && !m.deleted) unread[m.chat] = (unread[m.chat] || 0) + 1;
  }
  const ids = new Set([...Object.keys(last), ...Object.keys(S.groups).map(g => 'g:' + g)]);
  const rows = [...ids].sort((a, b) => (last[b]?.at || 0) - (last[a]?.at || 0)).map(id => {
    const g = isGroup(id) ? S.groups[id.slice(2)] : null;
    const typing = typingIn(id);
    return h('div', { class: 'item', onclick: () => openChat(id) },
      avatar(chatTitle(id), g ? '' : photoOf(id), !g && online(id) ? 'on' : ''),
      h('div', { class: 'mid' }, h('b', {}, chatTitle(id)), h('small', {}, typing ? 'typing...' : preview(last[id]))),
      h('small', {}, last[id] ? day(last[id].at) : ''),
      unread[id] ? h('span', { class: 'badge' }, unread[id]) : null);
  });
  const box = h('div', {}, rows.length ? rows : h('div', { class: 'empty' }, 'Ekhono kono chat nai. People tab theke bondhu khujun.'));
  const search = h('input', { class: 'field', placeholder: '🔍 Chat ba message khujun', oninput: () => {
    const q = search.value.trim().toLowerCase();
    if (!q) return box.replaceChildren(...rows);
    const hits = [...S.msgs.values()].filter(m => !m.hidden && !m.deleted && !m.once && (m.type === 'text' ? m.body : m.fn || '').toLowerCase().includes(q))
      .sort((a, b) => b.at - a.at).slice(0, 30);
    box.replaceChildren(...rows.filter(r => r.querySelector('b').textContent.toLowerCase().includes(q)),
      ...hits.map(m => h('div', { class: 'item', onclick: () => openChat(m.chat) }, h('div', { class: 'mid' }, h('b', {}, chatTitle(m.chat)), h('small', {}, preview(m))), h('small', {}, day(m.at)))));
  } });
  list.replaceChildren(h('div', { class: 'pad' }, search), box);
}

function tabPeople(list) {
  const results = h('div');
  let timer;
  const search = h('input', { class: 'field', placeholder: '🔍 Nam diye khujun', oninput: () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const q = search.value.trim().toLowerCase();
      if (!q) return results.replaceChildren();
      try {
        const snap = await get(query(R('profiles'), orderByChild('nameLower'), startAt(q), endAt(q + '\uf8ff'), limitToFirst(20)));
        const found = Object.entries(snap.val() || {}).filter(([id]) => id !== S.me.uid);
        found.forEach(([id, p]) => { S.people[id] = { ...S.people[id], ...p }; subscribe(id); });
        results.replaceChildren(...(found.length ? found.map(([id]) => userRow(id, 'Profile dekhun', () => profileSheet(id))) : [h('div', { class: 'empty' }, 'Kauke paoa jay nai')]));
      } catch { toast('Search korte internet lagbe'); }
    }, 350);
  } });
  const requests = Object.entries(S.requests).map(([id, r]) => {
    S.people[id] = { name: r.name, ...S.people[id] };
    return userRow(id, 'Message request pathiyeche', () => profileSheet(id),
      h('button', { class: 'btn small', onclick: e => { e.stopPropagation(); accept(id); } }, 'Accept'));
  });
  const contacts = Object.keys(S.contacts).sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
    .map(id => userRow(id, presenceText(id) || S.people[id]?.about || '', () => profileSheet(id)));
  list.replaceChildren(
    h('div', { class: 'pad' }, search, h('button', { class: 'btn ghost', onclick: newGroup }, '👥 Notun Group')),
    results,
    requests.length ? h('div', { class: 'section' }, 'Requests') : '', ...requests,
    h('div', { class: 'section' }, `Contacts (${contacts.length})`), ...contacts);
}

async function accept(uid) {
  const me = S.me.uid;
  try {
    await update(ref(db), { [`contacts/${uid}/${me}`]: true, [`contacts/${me}/${uid}`]: true, [`requests/${me}/${uid}`]: null });
    toast('Request accept kora hoyeche');
  } catch { toast('Accept kora gelo na'); }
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
    try { await fn(); s.remove(); } catch { toast('Kora gelo na. Internet/permission check korun'); }
  } }, label);
  const visible = p.public || S.contacts[uid] || S.me.admin;
  const s = sheet(
    avatar(p.name, p.photo, 'big'),
    h('h2', { class: 'link' }, p.name || 'User'),
    h('div', { class: 'link' }, visible ? [p.about, p.country].filter(Boolean).join(' • ') : '🔒 Ei profile private'),
    h('small', { class: 'link' }, presenceText(uid)),
    canMessage(uid) ? act('💬 Message', () => openChat(uid))
      : S.requests[uid] ? act('Request accept korun', () => accept(uid))
      : S.blocks[uid] ? null
      : act('Message request pathan', async () => {
        await set(R(`requests/${uid}/${me}`), { name: S.profile.name, ts: serverTimestamp() });
        toast('Request pathano hoyeche. Accept korle message korte parben');
      }),
    S.requests[uid] ? act('Request baad din', () => remove(R(`requests/${me}/${uid}`)), true) : null,
    S.contacts[uid] ? act('Contact remove', () => (delete S.reply[uid], update(ref(db), { [`contacts/${me}/${uid}`]: null, [`contacts/${uid}/${me}`]: null })), true) : null,
    S.blocks[uid] ? act('Unblock', () => remove(R(`blocks/${me}/${uid}`)), true)
      : p.owner ? null : act('🚫 Block', () => set(R(`blocks/${me}/${uid}`), true), true),
    uid === me ? null : h('button', { class: 'btn ghost', onclick: () => report(uid, 'user', '') }, '⚠️ Report user'),
    h('button', { class: 'btn ghost', onclick: () => { clearChat(uid); s.remove(); } }, '🧹 Ei chat er local data muchun'));
}

function newGroup() {
  const ids = Object.keys(S.contacts);
  if (!ids.length) return toast('Age contact add korun');
  const name = h('input', { class: 'field', placeholder: 'Group er nam', maxLength: 40 });
  const picks = ids.map(id => h('label', { class: 'switch' }, h('div', {}, nameOf(id)), h('input', { type: 'checkbox', value: id })));
  const s = sheet(h('h3', {}, 'Notun Group'), name, ...picks, h('button', { class: 'btn', onclick: async () => {
    const chosen = picks.map(p => p.querySelector('input')).filter(i => i.checked).map(i => i.value);
    if (!name.value.trim() || !chosen.length) return toast('Nam din ar member select korun');
    const gid = push(R('groups')).key;
    const members = Object.fromEntries([S.me.uid, ...chosen].map(u => [u, true]));
    const up = { [`groups/${gid}`]: { name: name.value.trim(), owner: S.me.uid, members } };
    Object.keys(members).forEach(u => up[`userGroups/${u}/${gid}`] = true);
    try { await update(ref(db), up); s.remove(); toast('Group toiri hoyeche'); }
    catch { toast('Group toiri hoy nai. Shobai apnar contact kina dekhun'); }
  } }, 'Create'));
}

function groupSheet(gid) {
  const g = S.groups[gid];
  if (!g) return;
  const me = S.me.uid, mine = g.owner === me;
  const others = Object.keys(S.contacts).filter(u => !g.members[u]);
  const add = mine && others.length ? h('select', { class: 'field', onchange: async e => {
    const u = e.target.value;
    try { await update(ref(db), { [`groups/${gid}/members/${u}`]: true, [`userGroups/${u}/${gid}`]: true }); s.remove(); toast('Member add hoyeche'); }
    catch { toast('Add kora gelo na'); }
  } }, h('option', { value: '' }, '+ Member add korun'), others.map(u => h('option', { value: u }, nameOf(u)))) : null;
  const s = sheet(h('h3', {}, g.name), add,
    ...Object.keys(g.members).map(u => userRow(u, g.owner === u ? 'Admin' : 'Member', () => u !== me && profileSheet(u),
      mine && u !== me ? h('button', { class: 'btn small ghost', onclick: async e => {
        e.stopPropagation();
        await update(ref(db), { [`groups/${gid}/members/${u}`]: null, [`userGroups/${u}/${gid}`]: null }).catch(() => toast('Remove kora gelo na'));
        s.remove();
      } }, 'Remove') : null)),
    h('button', { class: 'btn ghost', onclick: async () => {
      if (!confirm(mine ? 'Group ta shobar jonno delete korben?' : 'Group theke ber hoben?')) return;
      const up = {};
      if (mine) { up[`groups/${gid}`] = null; Object.keys(g.members).forEach(u => up[`userGroups/${u}/${gid}`] = null); }
      else { up[`groups/${gid}/members/${me}`] = null; up[`userGroups/${me}/${gid}`] = null; }
      try { await update(ref(db), up); s.remove(); closeChat(); } catch { toast('Kora gelo na'); }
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
    h('header', { id: 'chathead' }), h('input', { id: 'chatsearch', class: 'field', placeholder: 'Ei chat e khujun', hidden: true, oninput: e => { chatQuery = e.target.value.trim().toLowerCase(); renderMessages(true); } }), msgs, h('div', { id: 'composer' })));
  $('#layers').append(screen);
  history[history.state?.chat ? 'replaceState' : 'pushState']({ chat: id }, '');
  if (!isGroup(id)) subscribe(id);
  renderChatHead(); renderComposer(); markSeen(); renderMessages(true); refresh();
}
function closeChat() {
  if (history.state?.chat) history.back(); else leaveChat();
}
function leaveChat() {
  stopRecording(false);
  stopTyping();
  closeLayers();
  refresh();
}
window.addEventListener('popstate', leaveChat);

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
  const key = [id, chatTitle(id), sub, photoOf(id)].join('|');
  if (key !== headKey || !el.firstChild) {
    headKey = key;
    el.replaceChildren(h('button', { onclick: closeChat, 'aria-label': 'Back' }, '‹'),
      avatar(chatTitle(id), group ? '' : photoOf(id)),
      h('div', { style: 'flex:1;min-width:0', onclick: info }, h('h2', {}, chatTitle(id)), h('small', {}, sub)),
      h('button', { 'aria-label': 'Search', onclick: () => { const q = $('#chatsearch'); q.hidden = !q.hidden; if (q.hidden) { q.value = chatQuery = ''; renderMessages(true); } else q.focus(); } }, '🔍'),
      h('button', { onclick: info, 'aria-label': 'Info' }, 'ⓘ'));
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
  if (!allowed) return el.replaceChildren(h('div', { class: 'note' }, S.muted || S.banned ? 'Admin apnar message pathano bondho koreche.' : 'Message pathate request accept hote hobe. ⓘ te chap din.'));

  const file = h('input', { type: 'file', hidden: true, onchange: async () => {
    if (!file.files[0]) return;
    try { await sendFile(id, file.files[0], once); setOnce(false); }
    catch (e) { toast(e.message === 'too big' ? 'File 1 MB er beshi pathano jabe na' : 'Ei file pathano gelo na'); console.error(e); }
    file.value = '';
  } });
  const onceBtn = h('button', { class: 'round', title: 'View once', onclick: () => setOnce(!once) }, '①');
  const setOnce = v => { once = v; onceBtn.classList.toggle('on', v); if (v) toast('View once ON: porer message ekbar e dekha jabe'); };
  const send = async () => {
    const value = text.value.trim();
    if (!value) return startRecording(id, setOnce);
    text.value = ''; text.style.height = ''; action.textContent = '🎤';
    stopTyping();
    await sendMessage(id, 'text', value.slice(0, 5000), once, takeReply());
    setOnce(false);
  };
  const action = h('button', { class: 'round send', onpointerdown: e => e.preventDefault(), onclick: send }, '🎤');
  const text = h('textarea', { rows: 1, placeholder: 'Message', oninput: () => {
    text.style.height = ''; text.style.height = text.scrollHeight + 'px';
    action.textContent = text.value.trim() ? '➤' : '🎤';
    if (text.value) typing(); else stopTyping();
  }, onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer:fine)').matches) { e.preventDefault(); send(); } } });
  const emojis = h('div', { class: 'emojis', hidden: true }, [...'😀😂🤣😊😍😘😎🤔😢😭😡😴🥳🤗🙄😅👍👎👏🙏💪🤝👀🔥🎉✨💯✅❌💔💙🌹'].map(x =>
    h('button', { type: 'button', onclick: () => { text.setRangeText(x, text.selectionStart, text.selectionEnd, 'end'); text.dispatchEvent(new Event('input')); } }, x)));
  const bar = replying ? h('div', { class: 'replybar' }, h('div', {}, h('b', {}, replying.name), h('small', {}, replying.text)),
    h('button', { class: 'round', 'aria-label': 'Cancel reply', onclick: () => { replying = null; bar.remove(); } }, '✕')) : null;
  el.replaceChildren(...[bar, emojis, h('div', { class: 'composer' },
    h('button', { class: 'round', title: 'Photo / Video / File', onclick: () => file.click() }, '📎'), file,
    h('button', { class: 'round', title: 'Emoji', onclick: () => emojis.hidden = !emojis.hidden }, '😊'), onceBtn, text, action)].filter(Boolean));
}

const takeReply = () => { if (!replying) return {}; const re = replying; replying = null; renderComposer(); return { re }; };
const readUrl = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
async function sendFile(chat, f, isOnce) {
  if (f.type.startsWith('image/') && f.type !== 'image/gif') return sendMessage(chat, 'image', await shrink(f), isOnce, takeReply());
  // database rule: body 1.5M okkhor porjonto
  if (f.size > 1024 * 1024) throw new Error('too big');
  const type = f.type.startsWith('video/') ? 'video' : f.type.startsWith('audio/') ? 'audio' : 'file';
  const blob = type === 'file' ? new Blob([f], { type: 'application/octet-stream' }) : f;
  return sendMessage(chat, type, await readUrl(blob), type !== 'file' && isOnce, { ...takeReply(), fn: f.name.slice(0, 100) });
}

function forwardSheet(m) {
  const targets = [...new Set([...Object.keys(S.contacts), ...[...S.msgs.values()].map(x => x.chat), ...Object.keys(S.groups).map(g => 'g:' + g)])]
    .filter(t => isGroup(t) ? S.groups[t.slice(2)] && !S.muted : canMessage(t));
  const s = sheet(h('h3', {}, 'Forward'), ...targets.map(t => h('button', { class: 'btn ghost', onclick: async () => {
    s.remove();
    await sendMessage(t, m.type, m.body, false, { fwd: true, fn: m.fn });
    toast('Forward hoyeche');
  } }, chatTitle(t))), targets.length ? null : h('div', { class: 'empty' }, 'Kono chat nai'));
}

function report(target, type, content) {
  const reason = h('textarea', { class: 'field', rows: 3, maxLength: 300, placeholder: 'Keno report korchen?' });
  const s = sheet(h('h3', {}, 'Report'), h('small', {}, content ? 'Ei message ti Admin dekhte parbe.' : ''), reason,
    h('button', { class: 'btn', onclick: async () => {
      try { await call('report', { session: lsGet('mh2.session'), target, type, content, reason: reason.value }, 'chat'); s.remove(); toast('Report pathano hoyeche'); }
      catch (e) { toast(e.message); }
    } }, 'Report pathan'));
}

/* ---------- local cache ---------- */
async function clearChat(chat) {
  if (!confirm('Ei phone theke ei data muche felben? Ferot ana jabe na.')) return;
  for (const m of [...S.msgs.values()]) if (!chat || m.chat === chat) { S.msgs.delete(m.id); await delMsg(m.id); }
  renderMessages(); renderTab(true);
}
async function clearMedia() {
  if (!confirm('Ei phone er shob photo/audio/video/file muche felben?')) return;
  for (const m of [...S.msgs.values()]) {
    if (m.type && m.type !== 'text' && !m.deleted && m.status !== 'pending') await save({ ...wipe(m, 'Media muche fela hoyeche'), type: m.type });
  }
  renderTab(true); toast('Media cache muche fela hoyeche');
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

let lastRendered = new Set(), renderedChat = null;
function renderMessages(toBottom) {
  const box = $('#msgs');
  if (!box || !S.chat) return;
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  const list = [...S.msgs.values()].filter(m => m.chat === S.chat && !m.hidden && (!chatQuery || (!m.deleted && !m.once && (m.type === 'text' ? m.body : m.fn || '').toLowerCase().includes(chatQuery)))).sort((a, b) => a.at - b.at);
  if (renderedChat !== box) { renderedChat = box; lastRendered = new Set(list.map(m => m.id)); }
  // voice bajano obosthay redraw korle theme jay, tai purono bubble rekhe dei
  const old = new Map([...box.querySelectorAll('[data-key]')].map(el => [el.dataset.key, el]));
  box.replaceChildren(...list.map(m => {
    const key = [m.id, m.status, m.deleted, !!m.body, m.opened, nameOf(m.from)].join('|');
    return old.get(key) || bubble(m, key, !lastRendered.has(m.id));
  }));
  lastRendered = new Set(list.map(m => m.id));
  if (toBottom || atBottom) box.scrollTop = box.scrollHeight;
  renderChatHead();
}

const TICKS = { pending: '🕓', sent: '✓', delivered: '✓✓', seen: '✓✓', opened: '✓✓ opened', failed: '⚠️ jay nai' };
function bubble(m, key, isNew) {
  let content;
  if (m.deleted) content = h('i', {}, m.note || 'Deleted');
  else if (m.once) {
    content = m.out ? h('div', { class: 'once' }, '① View once ' + ({ text: 'message', image: 'photo', video: 'video' }[m.type] || 'voice'))
      : m.opened ? h('i', {}, '① Opened')
      : h('button', { class: 'once', onclick: () => openOnce(m) }, '① Dekhte chap din (ekbar)');
  } else if (m.type === 'image') content = h('img', { src: safeUrl(m.body), alt: 'photo', onclick: () => viewer(h('img', { src: safeUrl(m.body) })), onload: () => { const b = $('#msgs'); if (b && isNew) b.scrollTop = b.scrollHeight; } });
  else if (m.type === 'audio') content = h('audio', { src: safeUrl(m.body), controls: true, preload: 'metadata' });
  else if (m.type === 'video') content = h('video', { src: safeUrl(m.body), controls: true, preload: 'metadata', playsInline: true });
  else if (m.type === 'file') content = h('a', { class: 'filelink', href: safeUrl(m.body).startsWith('data:application/octet-stream;') ? m.body : '#', download: m.fn || 'file' }, '📄 ' + (m.fn || 'File'));
  else content = h('span', {}, m.body);

  const el = h('div', { class: 'bubble' + (m.out ? ' me' : '') + (isNew ? ' new' : ''), 'data-key': key },
    !m.out && isGroup(m.chat) ? h('span', { class: 'who' }, nameOf(m.from)) : null,
    m.fwd && !m.deleted ? h('small', { class: 'fwd' }, '↪ Forwarded') : null,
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
      usable ? h('button', { class: 'btn ghost', onclick: () => { s.remove(); replying = { id: cur.id, name: cur.out ? S.profile.name || 'User' : nameOf(cur.from), text: preview(cur).slice(0, 120) }; renderComposer(); $('#composer textarea')?.focus(); } }, '↩️ Reply') : null,
      usable ? h('button', { class: 'btn ghost', onclick: () => { s.remove(); forwardSheet(cur); } }, '↪️ Forward') : null,
      usable && !cur.out ? h('button', { class: 'btn ghost', onclick: () => { s.remove(); report(cur.from, cur.type, cur.body); } }, '⚠️ Report') : null,
      m.type === 'text' && !m.once && !m.deleted ? h('button', { class: 'btn ghost', onclick: () => { navigator.clipboard?.writeText(m.body); s.remove(); } }, 'Copy') : null,
      h('button', { class: 'btn ghost', onclick: () => { deleteMessage(S.msgs.get(m.id), false); s.remove(); } }, '🗑️ Amar phone theke delete'),
      m.out && !m.deleted ? h('button', { class: 'btn', onclick: () => { deleteMessage(S.msgs.get(m.id), true); s.remove(); } }, 'Shobar jonno delete') : null,
      m.status === 'failed' ? h('button', { class: 'btn', onclick: () => { const cur = S.msgs.get(m.id); cur.status = 'pending'; deliver(cur, cur.to); s.remove(); } }, 'Abar pathan') : null);
  };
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
  if (!navigator.mediaDevices || !window.MediaRecorder) return toast('Ei browser e voice record hoy na');
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { return alert('Microphone permission din'); }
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
    h('button', { class: 'round', onclick: () => stopRecording(false) }, '🗑️'), label,
    h('button', { class: 'round send', onclick: () => stopRecording(true) }, '➤')));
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
      h('div', { class: 'mid' }, h('b', {}, 'My status'), h('small', {}, mine.length ? `${mine.length} ta status` : 'Notun status din'))),
    h('div', { class: 'pad' }, h('div', { class: 'row2' },
      h('button', { class: 'btn', style: 'flex:1', onclick: () => {
        const t = h('textarea', { class: 'field', rows: 3, maxLength: 500, placeholder: 'Ki vabchen?' });
        const s = sheet(t, h('button', { class: 'btn', onclick: () => { if (t.value.trim()) { postStatus('text', t.value.trim()); s.remove(); } } }, 'Post'));
      } }, '✏️ Text'),
      h('button', { class: 'btn', style: 'flex:1', onclick: () => file.click() }, '📷 Photo')), file),
    h('div', { class: 'section' }, 'Recent updates'),
    ...(others.length ? others.map(u => userRow(u, day(liveStatuses(u).at(-1)[1].ts), () => showStatus(u), null, 'story')) : [h('div', { class: 'empty' }, 'Kono status nai')]));
}

async function postStatus(type, body) {
  if (!S.connected) return toast('Status dite internet lagbe');
  try { await set(push(R(`statuses/${S.me.uid}`)), { type, body, ts: serverTimestamp() }); toast('Status post hoyeche'); }
  catch { toast('Status post hoy nai'); }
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

function tabSettings(list) {
  const me = S.me.uid, p = S.profile, d = S.details;
  const name = h('input', { class: 'field', value: p.name || '', maxLength: 40, placeholder: 'Nam' });
  const photo = h('input', { class: 'field', value: d.photo || '', placeholder: 'Profile photo URL (https://...)', type: 'url' });
  const about = h('input', { class: 'field', value: d.about || '', maxLength: 140, placeholder: 'About' });
  const online_ = fn => async (v, box) => {
    try { if (!S.connected) throw new Error(); await fn(v); }
    catch { if (box) box.checked = !v; toast('Change korte internet lagbe'); }
  };
  const local = k => v => { S.settings[k] = v; saveSnapshot(); if (k === 'lastSeen') setTimeout(() => setPresence(true), 0); };
  const usage = h('small', { class: 'link' });
  navigator.storage?.estimate?.().then(e => usage.textContent = `Storage: ${(e.usage / 1048576).toFixed(1)} MB use hoyeche (${(e.quota / 1048576).toFixed(0)} MB er moddhe)`);
  const importer = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => restore(importer.files[0]) });

  list.replaceChildren(
    h('div', { class: 'pad' }, avatar(p.name, d.photo, 'big'), name, photo, about,
      h('button', { class: 'btn', onclick: online_(async () => {
        const n = name.value.trim(), url = photo.value.trim();
        if (n.length < 2) return toast('Nam din');
        if (url && !url.startsWith('https://')) return alert('Image URL https:// diye shuru hote hobe');
        await update(R(`profiles/${me}`), { name: n, nameLower: n.toLowerCase() });
        await update(R(`details/${me}`), { photo: url, about: about.value.trim() });
        toast('Save hoyeche');
        setTimeout(() => renderTab(true), 300);
      }) }, 'Save profile')),
    h('div', { class: 'section' }, 'Privacy'),
    toggle('Public profile', 'Off thakle photo, about shudhu contact dekhbe', !!p.public, online_(v => set(R(`profiles/${me}/public`), v))),
    toggle('Shobar jonno open', 'On korle je kew status dekhte o message dite parbe', !!p.open, online_(v => set(R(`profiles/${me}/open`), v))),
    toggle('Last seen dekhan', 'Off korle last seen lukano thakbe', S.settings.lastSeen, local('lastSeen')),
    toggle('Read receipts', 'Off korle apni dekhechen ta janbe na', S.settings.receipts, local('receipts')),
    toggle('Notification', 'App background e thakle janabe', S.settings.notify, async (v, box) => {
      if (v && (!('Notification' in window) || await Notification.requestPermission() !== 'granted')) { box.checked = false; return toast('Notification permission nai'); }
      local('notify')(v);
    }),
    h('div', { class: 'section' }, 'Data'),
    h('div', { class: 'pad' }, usage,
      h('button', { class: 'btn ghost', onclick: backup }, '⬇️ Chat backup download'),
      h('button', { class: 'btn ghost', onclick: () => importer.click() }, '⬆️ Backup theke restore'), importer,
      h('button', { class: 'btn ghost', onclick: clearMedia }, '🧹 Media cache muchun'),
      h('button', { class: 'btn ghost', onclick: () => clearChat() }, '🗑️ Shob local chat muchun')),
    h('div', { class: 'section' }, 'Blocked'),
    ...Object.keys(S.blocks).map(u => userRow(u, 'Unblock korte chap din', () => profileSheet(u))),
    h('div', { class: 'pad' },
      h('small', { class: 'link' }, 'iPhone: Safari > Share > Add to Home Screen. Android: Chrome menu > Install app'),
      h('button', { class: 'btn ghost', onclick: logout }, 'Logout')));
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
    if (j.uid !== S.me.uid || !Array.isArray(j.msgs)) return alert('Ei backup ei account er na');
    for (const m of j.msgs) {
      if (typeof m.id === 'string' && typeof m.chat === 'string' && !S.msgs.has(m.id)) {
        await save(m.status === 'pending' ? { ...m, status: 'failed' } : m);
      }
    }
    syncPeople(); toast('Restore hoyeche');
  } catch { alert('Backup file porte parchi na'); }
}

async function logout() {
  if (!confirm('Logout korben? Chat ei phone e theke jabe.')) return;
  if (S.connected) await set(R(`presence/${S.me.uid}`), { online: false, lastSeen: S.settings.lastSeen ? serverTimestamp() : null }).catch(() => {});
  lsSet('mh2.me', null);
  await call('logout', { session: lsGet('mh2.session') }).catch(() => {});
  lsSet('mh2.session', null);
  await signOut(auth);
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('service-worker.js').catch(() => {});