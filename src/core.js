import { createClient } from '@supabase/supabase-js';
export const sb = createClient(__URL__, __KEY__, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'wotcha', detectSessionInUrl: false } });
export const S = { me: null, photos: [], notices: [], owner: {}, counts: {}, tab: 'meet', deck: null, passed: 0, layers: [], j: null, live: false };
export const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const ic = (n, c = '') => `<svg class="i ${c}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
export const A = {};       // what buttons do
export const IN = {};      // what form fields do
export class Oops extends Error { constructor(m, hint) { super(m); this.hint = hint; } }
export const hooks = { out() {}, stopped() {} };

export async function api(fn, args = {}) {
  const { data, error } = await sb.rpc(fn, { args });
  if (!error) return data;
  if (error.code === 'P0001') {
    if (error.hint === 'signed_out' || error.hint === 'not_member') hooks.out(error.message);
    if ((error.hint === 'banned' || error.hint === 'suspended') && fn !== 'my_profile') hooks.stopped();
    throw new Oops(error.message, error.hint);
  }
  if (/JWT|PGRST30/.test(error.code + error.message)) { hooks.out('Please sign in again.'); throw new Oops('Please sign in again.', 'signed_out'); }
  if (/fetch|network|load failed/i.test(error.message)) throw new Oops('No connection. Check your internet and try again.', 'offline');
  console.error(fn, error); throw new Oops('Something went wrong at our end. Please try again.', 'server');
}
export async function account(body, token) {
  let r, d;
  try { r = await fetch(__URL__ + '/functions/v1/account', { method: 'POST', headers: { 'content-type': 'application/json', apikey: __KEY__, ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body) }); d = await r.json(); }
  catch { throw new Oops('No connection. Check your internet and try again.', 'offline'); }
  if (!r.ok) throw new Oops(d.error || 'Something went wrong. Please try again.', d.code);
  return d;
}

export const hush = () => $('.toast')?.remove();
let tt; export function toast(m) { $('.toast')?.remove(); clearTimeout(tt); const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = m; $('#app').append(t); tt = setTimeout(() => t.remove(), 3800); }

// photos: private files, opened with links that stop working after an hour
const links = new Map();
export const img = (path, cls = '', alt = '') => path ? `<img class="${cls}" data-p="${h(path)}" alt="${h(alt)}" draggable="false">` : `<span class="${cls} nopic">${ic('user')}</span>`;
export async function hydrate(root = document) {
  const els = $$('img[data-p]', root).filter(e => !e.src), need = new Set();
  for (const e of els) { const l = links.get(e.dataset.p); if (l && l.t > Date.now()) e.src = l.u; else need.add(e.dataset.p); }
  if (!need.size) return;
  const { data } = await sb.storage.from('photos').createSignedUrls([...need], 3600);
  for (const d of data || []) if (d.signedUrl) links.set(d.path, { u: d.signedUrl, t: Date.now() + 3e6 });
  for (const e of $$('img[data-p]')) if (!e.src) { const l = links.get(e.dataset.p); if (l) e.src = l.u; else if (need.has(e.dataset.p)) e.classList.add('gonep'); }
}
// a photo that has been taken down shows as a blank, not a broken picture
document.addEventListener('error', e => { const p = e.target.dataset?.p; if (p) { links.delete(p); e.target.classList.add('gonep'); } }, true);
// redrawing the photo makes it smaller and strips hidden details such as where it was taken
export async function shrink(file) {
  let b; try { b = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw new Oops('That photo won\'t open here. Try a JPEG, or take a screenshot of it and use that.'); }
  const k = Math.min(1, 1280 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
  if (Math.min(b.width, b.height) < 200) throw new Oops('That photo is too small. Pick a bigger one.');
  c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(r, 'image/jpeg', .85));
}
export async function upload(folder, file) {
  const path = `${folder}/${crypto.randomUUID()}.jpg`, { error } = await sb.storage.from('photos').upload(path, await shrink(file), { contentType: 'image/jpeg' });
  if (error) { console.error(error); throw new Oops('That photo didn\'t upload. Check your internet and try again.'); }
  return path;
}

// pages and pop-ups sit on top of the tab, and the phone's back button closes them
export function open(l) { S.layers.push(l); l.el = document.createElement('div'); l.el.className = l.sheet ? 'wrap' : (l.cls || 'page'); $('#over').append(l.el); history.pushState({ n: S.layers.length }, ''); paint(l); l.el.querySelector('h1,h2')?.setAttribute('tabindex', '-1'); l.el.querySelector('h1,h2')?.focus({ preventScroll: true }); return l; }
export function paint(l = S.layers.at(-1)) {
  if (!l) return; const sc = l.el.querySelector('.scroll,.bd,.prof,.log'), y = sc?.scrollTop, f = document.activeElement?.id, v = l.draw();
  l.el.innerHTML = l.sheet ? `<div class="bk" data-a="close"></div><div class="sheet" role="dialog" aria-modal="true" aria-label="${h(l.title)}"><header><h2>${h(l.title)}</h2><button class="ib" data-a="close" aria-label="Close">${ic('x')}</button></header>${v}</div>`
    : l.bare ? v : `<header class="top"><button class="ib" data-a="close" aria-label="Back">${ic('left')}</button><h2 class="grow">${h(l.title)}</h2>${l.right || ''}</header>${v}`;
  const s2 = l.el.querySelector('.scroll,.bd,.prof,.log'); if (s2 && y) s2.scrollTop = y; if (f) document.getElementById(f)?.focus({ preventScroll: true });
  l.after?.(l.el); hydrate(l.el);
}
export const sheet = (title, draw, x = {}) => open({ sheet: true, title, draw, ...x }), page = (title, draw, x = {}) => open({ title, draw, ...x });
const back = n => new Promise(r => { if (!n) return r(); let d = 0; const f = () => { if (!d) { d = 1; removeEventListener('popstate', f); r(); } }; addEventListener('popstate', f); history.go(-n); setTimeout(f, 600); });
export const close = () => back(S.layers.length ? 1 : 0);
export function closeAll() { const n = S.layers.length; while (S.layers.length) drop(); return back(n); }
function drop() { const l = S.layers.pop(); l.el.remove(); l.closed?.(); }
addEventListener('popstate', e => { const n = e.state?.n || 0; while (S.layers.length > n) drop(); });
A.close = () => close();

export async function busy(el, fn) { if (el?.dataset.busy) return; if (el) { el.dataset.busy = 1; el.setAttribute('aria-busy', 'true'); } try { return await fn(); } catch (e) { if (!(e instanceof Oops)) console.error(e); toast(e instanceof Oops ? e.message : 'Something went wrong. Please try again.'); } finally { if (el) { delete el.dataset.busy; el.removeAttribute('aria-busy'); } } }
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; const f = A[b.dataset.a]; if (f) busy(b, () => f(b.dataset.v, b, e)); });
for (const t of ['input', 'change']) document.addEventListener(t, e => { const f = IN[e.target.dataset?.[t === 'input' ? 'i' : 'c']]; if (f) busy(null, () => f(e.target, e)); });
document.addEventListener('submit', e => { e.preventDefault(); const f = A[e.target.dataset.s]; if (f) busy(e.target, () => f(new FormData(e.target), e.target)); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.layers.at(-1)?.sheet) close(); });

export function pickFile(cb) { const f = $('#file'); f.value = ''; f.onchange = () => f.files[0] && busy(null, () => cb(f.files[0])); f.click(); }
export const ago = t => { const d = new Date(t), n = new Date(), s = (n - d) / 1e3; if (s < 60) return 'Now'; if (s < 3600) return Math.floor(s / 60) + 'm'; if (d.toDateString() === n.toDateString()) return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); if (s < 6 * 86400) return d.toLocaleDateString('en-GB', { weekday: 'short' }); return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };
export const when = t => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const pick = (v, lab, on, i) => `<button class="pick" data-a="${i}" data-v="${h(v)}" aria-pressed="${on}"><b class="grow">${h(lab)}</b>${on ? ic('check') : ''}</button>`;
export const chip = (v, on, a, i = '') => `<button class="chip ${on ? 'on' : ''}" data-a="${a}" data-v="${h(v)}" aria-pressed="${on}">${i ? ic(i) : ''}${h(v)}</button>`;
export const li = (i, t, sub, a, v = '', n = 0) => `<button class="li" data-a="${a}" data-v="${h(v)}">${ic(i)}<span class="grow">${h(t)}${sub ? `<small>${h(sub)}</small>` : ''}</span>${n ? `<span class="cnt">${n}</span>` : ''}${ic('right')}</button>`;
export const flip = (arr, v) => arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v];
// keep the message box above the keyboard on iPhones
if (window.visualViewport) { const f = () => { document.documentElement.style.height = visualViewport.height + 'px'; if (document.documentElement.scrollTop) scrollTo(0, 0); }; visualViewport.addEventListener('resize', f); }
