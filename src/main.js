import { sb, S, $, $$, h, ic, A, IN, Oops, hooks, api, account, toast, hush, img, hydrate, upload, open, paint, sheet, page, close, closeAll, busy, pickFile, ago, when, pick, chip, li, flip } from './core.js';
import { INTERESTS, HERE_FOR, QUESTIONS, UPFOR, CITIES, GENDERS, MEET, REASONS } from './lists.js';
import { RULES, rules, safety, privacy } from './words.js';

const main = $('#main'), tabs = $('#tabs');
const foot = (b, x = '') => `<footer>${b}${x}</footer>`;
const setMe = d => { Object.assign(S, { me: d.me, photos: d.photos, notices: d.notices, owner: d.owner, counts: d.counts }); };

// ------------------------------------------------------------ start, signed in or not
async function boot() {
  const { data } = await sb.auth.getSession();
  if (!data.session) return welcome();
  main.innerHTML = `<div class="load0"><p class="logo">Wotcha</p></div>`;
  try { setMe(await api('my_profile')); } catch (e) { if (['signed_out', 'not_member'].includes(e.hint)) return; main.innerHTML = `<div class="empty"><h2>Can't get through</h2><p class="mut">${h(e.message)}</p><button class="btn fit" data-a="again">Try again</button></div>`; return; }
  enter();
}
A.again = () => boot();
function enter() {
  if (S.me.status !== 'active') return stopped();
  if (!S.me.ready) { S.j = { step: 0, first: true }; return setup(); }
  S.j = null; listen(); go(S.tab); notice();
}
hooks.out = async m => { if (!S.me && !main.querySelector('.load0')) return; await signOut(); toast(m); };
hooks.stopped = async () => { setMe(await api('my_profile')); await closeAll(); enter(); };
async function signOut() { S.chan && sb.removeChannel(S.chan); S.chan = null; Object.assign(S, { me: null, deck: null, tab: 'meet', j: null, photos: [], notices: [] }); await closeAll(); await sb.auth.signOut({ scope: 'local' }); welcome(); }
A.signout = () => sheet('Sign out?', () => `<div class="bd stack t"><p>You'll need your email and password to get back in.</p><button class="btn" data-a="signout2">Sign out</button></div>`);
A.signout2 = () => signOut();

function welcome() {
  tabs.hidden = true; $('#app').className = '';
  main.innerHTML = `<div class="hello"><p class="logo">Wotcha</p><img src="img/hand.webp" alt=""><div class="stack t"><h1>Find mates, not dates</h1><p>For adults who want people to do things with. This is a small test version, so you need an invite to join.</p>
  <button class="btn" data-a="join">I've got an invite</button><button class="btn txt" data-a="signin">Sign in</button></div></div>`;
}
A.signin = () => page('Sign in', () => `<form class="scroll stack" data-s="dosignin" novalidate><div class="f"><label for="si_e">Email</label><input id="si_e" name="email" type="email" autocomplete="username" required></div><div class="f"><label for="si_p">Password</label><input id="si_p" name="password" type="password" autocomplete="current-password" required></div><button class="btn">Sign in</button><button type="button" class="btn txt" data-a="forgot">I forgot my password</button></form>`);
A.dosignin = async f => {
  const { error } = await sb.auth.signInWithPassword({ email: f.get('email').trim().toLowerCase(), password: f.get('password') });
  if (error) throw new Oops(/fetch|network/i.test(error.message) ? 'No connection. Check your internet and try again.' : error.status === 429 ? 'Too many tries. Wait a few minutes.' : 'That email and password don\'t go together.');
  await closeAll(); await boot();
};
A.forgot = () => page('New password', () => `<form class="scroll stack" data-s="doreset" novalidate><p class="mut">Ask the person who invited you for a reset code. It works for 24 hours.</p><div class="f"><label for="rs_e">Email</label><input id="rs_e" name="email" type="email" autocomplete="username"></div><div class="f"><label for="rs_c">Reset code</label><input id="rs_c" name="code" type="text" class="code" autocapitalize="characters" autocomplete="off" maxlength="12" placeholder="XXXX-XXXX"></div><div class="f"><label for="rs_p">New password <span>8 characters or more</span></label><input id="rs_p" name="password" type="password" autocomplete="new-password"></div><button class="btn">Save new password</button></form>`);
A.doreset = async f => { await account({ do: 'reset', email: f.get('email'), code: f.get('code'), password: f.get('password') }); await closeAll(); A.signin(); toast('Password changed. Sign in with the new one.'); };

// ------------------------------------------------------------ joining: code, login, about you, rules
A.join = () => { S.n = { step: 0 }; open({ bare: true, cls: 'join', title: 'Join', draw: joinDraw }); };
const J = [
  () => `<h1>What's your invite code?</h1><p class="mut">It looks like ABCD-2345.</p><input id="j_code" name="code" type="text" class="code" aria-label="Invite code" autocapitalize="characters" autocomplete="off" maxlength="12" placeholder="XXXX-XXXX" value="${h(S.n.code)}">`,
  () => `<h1>Your email and password</h1><p class="mut">Other people never see your email.</p><div class="stack"><div class="f"><label for="j_email">Email</label><input id="j_email" name="email" type="email" autocomplete="username" value="${h(S.n.email)}"></div><div class="f"><label for="j_pw">Password <span>8 characters or more</span></label><input id="j_pw" name="password" type="password" autocomplete="new-password" value="${h(S.n.password)}"></div></div>`,
  () => `<h1>Who are you?</h1><p class="mut">You have to be 18 or over. Your birthday stays private, people only see your age.</p><div class="stack"><div class="f"><label for="j_name">First name</label><input id="j_name" name="name" type="text" autocomplete="given-name" maxlength="24" value="${h(S.n.name)}"></div><fieldset class="f"><legend class="lb">Date of birth</legend><div class="dob"><label>Day<input name="d" type="text" inputmode="numeric" maxlength="2" placeholder="DD" value="${h(S.n.d)}"></label><label>Month<input name="m" type="text" inputmode="numeric" maxlength="2" placeholder="MM" value="${h(S.n.m)}"></label><label>Year<input name="y" type="text" inputmode="numeric" maxlength="4" placeholder="YYYY" value="${h(S.n.y)}"></label></div></fieldset></div>`,
  () => `<h1>House rules</h1><p class="mut">Everyone agrees to these.</p><div class="stack t">${RULES.map(([a, b]) => `<div><b>${a}</b><p class="mut">${b}</p></div>`).join('')}</div><button type="button" class="lnk mt" data-a="privacy">Read what we do with your information</button><label class="agree"><input type="checkbox" name="agree" ${S.n.agree ? 'checked' : ''}><span>I'm 18 or over, I agree to the house rules, and I've read what happens to my information.</span></label>`
];
const bar = (n, of) => `<div class="prog" role="img" aria-label="Step ${n + 1} of ${of}">${Array.from({ length: of }, (_, i) => `<i class="${i <= n ? 'd' : ''}"></i>`).join('')}</div>`;
const joinDraw = () => `<form data-s="joinnext" class="jf" novalidate><header class="top"><button type="button" class="ib" data-a="joinback" aria-label="Back">${ic('left')}</button>${bar(S.n.step, 4)}<span style="width:44px"></span></header><div class="bd">${J[S.n.step]()}</div>${foot(`<button class="btn">${S.n.step === 3 ? 'Join Wotcha' : 'Next'}</button>`)}</form>`;
A.joinback = () => { if (!S.n.step) return close(); S.n.step--; paint(); };
A.joinnext = async f => {
  for (const [k, v] of f) S.n[k] = k === 'password' ? v : v.trim(); const n = S.n;
  if (n.step === 0) { const r = await account({ do: 'check', code: n.code }); S.owner = r.owner; }
  if (n.step === 1) { if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(n.email)) throw new Oops('That email doesn\'t look right.'); if (n.password.length < 8) throw new Oops('Your password needs at least 8 characters.'); }
  if (n.step === 2) {
    if (n.name.length < 2) throw new Oops('Add your first name.');
    const y = +n.y, m = +n.m, d = +n.d, t = new Date(Date.UTC(y, m - 1, d)); if (!(y > 1910) || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) throw new Oops('Check your date of birth.');
    n.dob = `${y}-${String(m).padStart(2, 0)}-${String(d).padStart(2, 0)}`; const e = new Date(Date.UTC(y + 18, m - 1, d)); if (e > new Date()) throw new Oops('Sorry, Wotcha is only for people aged 18 or over.');
  }
  if (n.step === 3) {
    n.agree = f.get('agree') === 'on'; if (!n.agree) throw new Oops('Tick the box if you agree.');
    try { await account({ do: 'join', code: n.code, email: n.email, password: n.password, name: n.name, dob: n.dob, agree: true }); } catch (e) { const s = { code: 0, email: 1, password: 1, dob: 2 }[e.hint]; if (s !== undefined) { n.step = s; paint(); } throw e; }
    const { error } = await sb.auth.signInWithPassword({ email: n.email.toLowerCase(), password: n.password }); S.n = null; await closeAll(); if (error) { A.signin(); throw new Oops('Your account is ready. Sign in to carry on.'); } return boot();
  }
  n.step++; hush(); paint();
};

// ------------------------------------------------------------ filling in a profile (also used for editing later)
const cityField = m => { const known = !m.city || CITIES.includes(m.city), other = S.j?.other ?? !known; return `<div class="f"><label for="p_city">Where do you live?</label><select id="p_city" data-c="city"><option value="">Pick a place</option>${CITIES.map(c => `<option ${!other && c === m.city ? 'selected' : ''}>${c}</option>`).join('')}<option value="*" ${other ? 'selected' : ''}>Somewhere else</option></select>${other ? `<input class="mt" type="text" id="p_city2" maxlength="40" aria-label="Your town or city" placeholder="Your town or city" data-i="city2" value="${h(known ? '' : m.city)}">` : ''}</div>`; };
IN.city = e => { S.j ||= {}; S.j.other = e.value === '*'; S.d.city = e.value === '*' ? '' : e.value; paint2(); if (S.j.other) $('#p_city2')?.focus(); };
IN.city2 = e => { S.d.city = e.value.trim(); };
const paint2 = () => S.layers.length ? paint() : setup(true);
const P = {
  gender: { t: 'You are', s: 'This decides who you come up for.', b: d => `<div class="stack t">${GENDERS.map(([v, l]) => pick(v, l, d.gender === v, 'p_gender')).join('')}</div>${d.gender === 'na' ? '<p class="mut mt sm">You\'ll only come up for people who are happy to meet everyone.</p>' : ''}`, ok: d => d.gender ? '' : 'Pick one to carry on.' },
  meet: { t: 'Who do you want to meet?', s: 'As friends. Pick as many as you like, you can change it any time.', b: d => `<div class="stack t">${pick('all', 'Everyone', !d.meet.length, 'p_meet')}${MEET.map(([v, l]) => pick(v, l, d.meet.includes(v), 'p_meet')).join('')}</div>`, ok: () => '' },
  city: { t: 'Where, and what for?', s: 'People see your city, never your exact place.', b: d => `<div class="stack">${cityField(d)}<div class="f"><p class="lb">Here for <span>Up to 5</span></p><div class="chips">${HERE_FOR.map(x => chip(x, d.here_for.includes(x), 'p_here')).join('')}</div></div></div>`, ok: d => d.city.length > 1 ? '' : 'Pick where you live.' },
  ints: { t: 'What are you into?', s: 'Pick at least 3. Shared ones show up first.', b: d => `<div class="stack">${Object.entries(INTERESTS).map(([k, v]) => `<div class="f"><p class="lb">${k}</p><div class="chips">${v.map(x => chip(x, d.interests.includes(x), 'p_int')).join('')}</div></div>`).join('')}</div>`, ok: d => d.interests.length >= 3 ? '' : `Pick ${3 - d.interests.length} more.`, n: d => d.interests.length + ' of 12' },
  pics: { t: 'Add photos of you', s: 'At least one, with your face showing. Just you, and no children. Someone checks every photo before other people see it.', b: () => pics(), ok: () => S.photos.some(p => p.status !== 'no') ? '' : 'Add at least one photo.' },
  bio: { t: 'Say something', s: 'A couple of lines is plenty.', b: d => `<div class="stack"><div class="f"><label for="p_bio">About you <span id="bio_n">${d.bio.length}/400</span></label><textarea id="p_bio" rows="4" maxlength="400" data-i="bio" placeholder="What you do, what you like, what you're looking for">${h(d.bio)}</textarea></div>${[0, 1, 2].slice(0, Math.min(3, d.prompts.length + 1)).map(i => `<div class="f"><label for="q${i}" class="sr">Question ${i + 1}</label><select id="q${i}" data-c="pq" data-n="${i}"><option value="">Answer a question (if you want)</option>${QUESTIONS.map(q => `<option ${d.prompts[i]?.q === q ? 'selected' : ''}>${q}</option>`).join('')}</select>${d.prompts[i] ? `<textarea class="mt" rows="2" maxlength="160" data-i="pa" data-n="${i}" aria-label="Your answer">${h(d.prompts[i].a)}</textarea>` : ''}</div>`).join('')}</div>`, ok: () => '' }
};
const pics = () => `<div class="looks real_">${S.photos.map((p, i) => `<button data-a="pic" data-v="${p.id}" aria-label="Photo ${i + 1}, ${{ ok: 'showing', waiting: 'being checked', no: 'not accepted' }[p.status]}">${img(p.path)}<span class="st ${p.status}">${{ ok: i ? '' : 'Main', waiting: 'Being checked', no: 'Not accepted' }[p.status]}</span><span class="pen">${ic('edit')}</span></button>`).join('')}${S.photos.length < 6 ? `<button data-a="addpic"><span>${ic('plus')}Add a photo</span></button>` : ''}</div>${S.photos.length ? '<p class="mut sm mt">Tap a photo to change or remove it.</p>' : ''}`;
A.addpic = (v, el) => pickFile(async f => { toast('Uploading…'); const path = await upload(S.me.id, f); setMe(await api('photo_add', { path })); $('.toast')?.remove(); paint2(); });
A.pic = v => { const p = S.photos.find(x => x.id === v), i = S.photos.indexOf(p); sheet('Your photo', () => `<div class="bd stack t">${img(p.path, 'pic')}${p.status === 'no' ? `<p class="block n">${h(p.reason)}</p>` : p.status === 'waiting' ? '<p class="mut">Someone is checking this one. Other people can\'t see it yet.</p>' : ''}${i > 0 && p.status !== 'no' ? `<button class="btn sec" data-a="picmain" data-v="${v}">Make it the main one</button>` : ''}<button class="btn" data-a="picswap" data-v="${v}">Change it</button>${S.photos.filter(x => x.status !== 'no' && x.id !== v).length ? `<button class="btn warn" data-a="picdel" data-v="${v}">Remove it</button>` : ''}</div>`); };
// swap one photo for another. The new one goes up first, so nobody is ever left with none.
A.picswap = v => pickFile(async f => {
  const main = S.photos[0]?.id === v, full = S.photos.length > 5; await close(); toast('Uploading…');
  const path = await upload(S.me.id, f), off = async () => { const d = await api('photo_remove', { id: v }); setMe(d); if (d.removed) sb.storage.from('photos').remove([d.removed]); };
  if (full) await off(); setMe(await api('photo_add', { path })); if (main) setMe(await api('photo_first', { id: S.photos.find(p => p.path === path).id })); if (!full) await off();
  toast('Changed. It\'ll show once it\'s been checked.'); paint2();
});
A.picmain = async v => { setMe(await api('photo_first', { id: v })); await close(); paint2(); };
A.picdel = async v => { const d = await api('photo_remove', { id: v }); setMe(d); if (d.removed) sb.storage.from('photos').remove([d.removed]); await close(); paint2(); };
const draft = () => { const m = S.me; S.d = structuredClone({ gender: m.gender, meet: m.meet, city: m.city, here_for: m.here_for, interests: m.interests, bio: m.bio, prompts: m.prompts }); };
A.p_gender = v => { S.d.gender = v; paint2(); }; A.p_meet = v => { S.d.meet = v === 'all' ? [] : flip(S.d.meet, v); if (S.d.meet.length === 3) S.d.meet = []; paint2(); };
A.p_here = v => { if (!S.d.here_for.includes(v) && S.d.here_for.length > 4) throw new Oops('That\'s 5 already. Take one off first.'); S.d.here_for = flip(S.d.here_for, v); paint2(); };
A.p_int = v => { if (!S.d.interests.includes(v) && S.d.interests.length > 11) throw new Oops('That\'s 12 already. Take one off first.'); S.d.interests = flip(S.d.interests, v); paint2(); };
IN.bio = e => { S.d.bio = e.value; $('#bio_n').textContent = e.value.length + '/400'; };
IN.pq = e => { const i = +e.dataset.n; if (!e.value) S.d.prompts.splice(i, 1); else S.d.prompts[i] = { q: e.value, a: S.d.prompts[i]?.a || '' }; paint2(); }; IN.pa = e => { S.d.prompts[+e.dataset.n].a = e.value; };
const save = async k => { const f = { gender: ['gender'], meet: ['meet'], city: ['city', 'here_for'], ints: ['interests'], pics: [], bio: ['bio', 'prompts'] }[k], b = {}; for (const x of f) b[x] = S.d[x]; if (f.length) setMe(await api('save_profile', b)); };
const order = ['gender', 'meet', 'city', 'ints', 'pics', 'bio'];
function setup(keep) {
  if (!keep) draft(); tabs.hidden = true; const k = order[S.j.step], p = P[k], y = $('.bd', main)?.scrollTop, f = document.activeElement?.id;
  main.innerHTML = `<div class="join"><header class="top">${S.j.step ? `<button class="ib" data-a="setback" aria-label="Back">${ic('left')}</button>` : `<button class="ib" data-a="signout" aria-label="Sign out">${ic('x')}</button>`}${bar(S.j.step, 6)}<span class="sm mut" style="min-width:44px;text-align:right">${p.n ? p.n(S.d) : ''}</span></header><div class="bd"><h1>${p.t}</h1><p class="mut">${p.s}</p>${p.b(S.d)}</div>${foot(`<button class="btn" data-a="setnext">${S.j.step === 5 ? 'Start meeting people' : 'Next'}</button>`)}</div>`;
  if (keep && y) $('.bd', main).scrollTop = y; if (keep && f) document.getElementById(f)?.focus({ preventScroll: true }); hydrate(main);
}
A.setback = () => { S.j.step--; setup(true); };
A.setnext = async () => { const k = order[S.j.step], o = P[k].ok(S.d); if (o) throw new Oops(o); await save(k); hush(); if (S.j.step < 5) { S.j.step++; return setup(true); } if (!S.me.ready) throw new Oops('Something is still missing. Go back and check each page.'); S.j = null; enter(); };

// ------------------------------------------------------------ tabs
const TABS = () => [['meet', 'Meet', 'cards', 0], ['waves', 'Waves', 'hand', S.counts.waves], ['chats', 'Chats', 'chats', S.counts.chats], ['me', 'Me', 'user', 0], ...(S.me.role === 'admin' ? [['admin', 'Admin', 'shield', S.counts.admin]] : [])];
function drawTabs() { const t = TABS(); tabs.hidden = false; tabs.style.gridTemplateColumns = `repeat(${t.length},1fr)`; tabs.innerHTML = t.map(([k, l, i, n]) => `<button data-a="tab" data-v="${k}" ${S.tab === k ? 'aria-current="page"' : ''}>${ic(i, 'a')}${ic(i + (i === 'shield' ? '' : '-f'), 'b')}${l}${n ? `<span class="dot" aria-label="${n} new">${n > 99 ? '99+' : n}</span>` : ''}</button>`).join(''); }
A.tab = v => go(v);
async function go(t) { S.tab = t; drawTabs(); if (t !== 'me') main.querySelector('.scroll')?.scrollTo(0, 0); await ({ meet, waves, chats, me: meTab, admin: async () => (await adminMod()).home() }[t])(); }
let am; const adminMod = async () => (am ||= await import('./admin.js'));
const top = (t, r = '') => `<header class="top"><h1 class="grow ttl">${t}</h1>${r}</header>`;
const fresh = async () => { S.counts = await api('my_counts'); if (!tabs.hidden) drawTabs(); };
S.fresh = fresh; S.redrawTab = () => go(S.tab); S.setMe = setMe;

// ------------------------------------------------------------ meet
const upIcon = v => (UPFOR.find(u => u[0] === v) || [0, 'spark'])[1];
async function meet(force) {
  $('#app').className = 'tinted'; meetDraw();
  if (!S.deck || force || !S.deck.length) { const d = await api('discover'); S.deck = d.people; S.passed = d.passed; if (S.tab === 'meet') meetDraw(); }
}
function meetDraw() {
  const m = S.me, dk = S.deck;
  main.innerHTML = `<header class="top"><span class="logo grow">Wotcha</span><button class="ib f" data-a="filters" aria-label="Who you see">${ic('sliders')}</button></header>
  <button class="mstrip up_" data-a="upfor">${ic(m.up_for ? upIcon(m.up_for) : 'spark')}<span class="grow">${m.up_for ? `<b>You're up for ${h(low(m.up_for))}</b><small>Shows on your profile until midnight</small>` : '<b>What are you up for today?</b><small>Tell people and you\'ll come up first</small>'}</span>${ic('right')}</button>
  <div class="deck">${m.hidden ? empty('eye', 'You\'re hidden', 'Nobody new can see you, and you can\'t match with new people.', '<button class="btn fit" data-a="unhide">Show me again</button>') : !dk ? '<div class="empty"><div class="spin" role="status" aria-label="Loading"></div></div>' : dk.length ? dk.slice(0, 2).reverse().map((p, i, a) => card(p, i === a.length - 1 ? '' : 'back')).join('') : empty('cards', 'That\'s everyone for now', 'New people show up here as they join.' + (S.passed ? ` You've passed on ${S.passed}.` : ''), (S.passed ? '<button class="btn fit" data-a="again2">Look at them again</button>' : '') + '<button class="btn sec fit" data-a="filters">Change who you see</button>')}</div>
  <div class="acts"><button class="rb s" data-a="undo" aria-label="Bring back the last person you passed">${ic('undo')}</button><button class="rb" data-a="sw" data-v="pass" aria-label="Pass" ${dk?.length ? '' : 'disabled'}>${ic('x')}</button><button class="rb w" data-a="sw" data-v="wave" aria-label="Wave" ${dk?.length ? '' : 'disabled'}>${ic('hand-f')}</button></div>`;
  const c = $('.card:not(.back)', main); if (c) drag(c); hydrate(main);
}
const low = s => s[0].toLowerCase() + s.slice(1);
const empty = (i, t, s, b = '') => `<div class="empty"><span class="upi big_">${ic(i)}</span><h2>${t}</h2><p class="mut">${s}</p>${b}</div>`;
const card = (p, c) => `<article class="card ${c}" data-id="${p.id}" aria-label="${h(p.name)}, ${p.age}">${p.photos.map((x, i) => `<img class="ph ${i ? '' : 'on'}" data-p="${h(x)}" alt="" draggable="false">`).join('')}<div class="fade"></div>${p.photos.length > 1 ? `<div class="bars">${p.photos.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>` : ''}${p.seen ? `<span class="live ${p.seen === 'Active now' ? '' : 'off'}">${p.seen}</span>` : ''}<span class="stamp w">${ic('hand-f')}Wave</span><span class="stamp p">Pass</span>
  <div class="info">${p.up_for ? `<span class="upc" style="justify-self:start">${ic(upIcon(p.up_for))}Up for ${h(low(p.up_for))} today</span>` : ''}<button class="who" data-a="person" data-v="${p.id}"><span>${h(p.name)}, ${p.age}</span><span class="up">${ic('up')}</span><span class="sr">See full profile</span></button><p class="row">${ic('pin', 'sm_')}${h(p.city)}</p><div class="chips">${(p.same.length ? p.same : p.interests).slice(0, 3).map(x => `<span class="chip ${p.same.includes(x) ? 'same' : ''}">${h(x)}</span>`).join('')}</div></div></article>`;
function drag(c) {
  let x0, y0, dx = 0, on = false, mv = false; const w = $('.stamp.w', c), ps = $('.stamp.p', c);
  c.onpointerdown = e => { if (e.button || e.target.closest('button')) return; on = true; mv = false; x0 = e.clientX; y0 = e.clientY; dx = 0; c.classList.remove('home_'); };
  c.onpointermove = e => { if (!on) return; dx = e.clientX - x0; if (!mv && Math.hypot(dx, e.clientY - y0) < 8) return; if (!mv) { mv = true; c.setPointerCapture(e.pointerId); } c.style.transform = `translate(${dx}px,${(e.clientY - y0) * .3}px) rotate(${dx / 22}deg)`; w.style.opacity = Math.max(0, Math.min(1, dx / 90)); ps.style.opacity = Math.max(0, Math.min(1, -dx / 90)); };
  c.onpointerup = c.onpointercancel = e => { if (!on) return; on = false; if (mv && Math.abs(dx) > 95 && e.type === 'pointerup') return busy(c, () => A.sw(dx > 0 ? 'wave' : 'pass')); if (mv) { c.classList.add('home_'); c.style.transform = ''; w.style.opacity = ps.style.opacity = 0; return; }
    if (e.type === 'pointerup') { const n = $$('.ph', c); if (n.length < 2) return; const i = n.findIndex(x => x.classList.contains('on')), j = Math.max(0, Math.min(n.length - 1, i + (e.clientX < c.getBoundingClientRect().left + c.clientWidth / 3 ? -1 : 1))); [n, $$('.bars i', c)].forEach(l => l.forEach((x, k) => x.classList.toggle('on', k === j))); } };
}
A.sw = async k => { const p = S.deck?.[0]; if (!p) return; await decide(p, k, true); };
async function decide(p, k, fly) {
  const c = fly && $('.card:not(.back)', main); S.deck = (S.deck || []).filter(x => x.id !== p.id);
  if (c) { c.classList.add('go'); c.style.transform = `translate(${k === 'wave' ? 120 : -120}%, 4%) rotate(${k === 'wave' ? 18 : -18}deg)`; c.style.opacity = 0; await new Promise(r => setTimeout(r, 230)); }
  if (S.tab === 'meet') meetDraw();
  try { const r = await api('swipe', { id: p.id, kind: k }); if (k === 'pass') { S.passed++; S.last = p.id; } if (r.match) matched(r.match, r.with); }
  catch (e) { if (e.hint !== 'gone') { S.deck.unshift(p); if (S.tab === 'meet') meetDraw(); } throw e; }
  if (!S.deck.length && S.tab === 'meet') meet(true); fresh();
}
A.undo = async () => { const r = await api('undo_pass'); if (!r.person) throw new Oops('There\'s nobody to bring back.'); S.deck = [r.person, ...(S.deck || []).filter(x => x.id !== r.person.id)]; S.passed = Math.max(0, S.passed - 1); meetDraw(); };
A.again2 = async () => { const d = await api('forget_passes'); S.deck = d.people; S.passed = 0; meetDraw(); };
A.unhide = async () => { setMe(await api('save_profile', { hidden: false })); S.deck = null; meet(); };
A.upfor = () => sheet('What are you up for today?', () => `<div class="bd"><p class="mut">It shows on your profile until midnight.</p><div class="chips mt">${UPFOR.map(([v, i]) => chip(v, S.me.up_for === v, 'upset', i)).join('')}</div>${S.me.up_for ? '<button class="btn txt mt" data-a="upset" data-v="">Take it off</button>' : ''}</div>`);
A.upset = async v => { setMe(await api('save_profile', { up_for: v })); await close(); go(S.tab); };
A.filters = () => { S.f = { a: S.me.age_min, b: S.me.age_max, c: S.me.city_only, meet: [...S.me.meet] }; sheet('Who you see', () => `<div class="bd stack"><div class="f"><p class="lb">Show me</p><div class="chips">${chip('Everyone', !S.f.meet.length, 'f_all')}${MEET.map(([v, l]) => `<button class="chip ${S.f.meet.includes(v) ? 'on' : ''}" data-a="f_meet" data-v="${v}" aria-pressed="${S.f.meet.includes(v)}">${l}</button>`).join('')}</div></div>
  <div class="two3"><label class="sel">Youngest<select data-c="f_a">${ages(18, 99, S.f.a)}</select></label><label class="sel">Oldest<select data-c="f_b">${ages(18, 99, S.f.b)}</select></label></div><label class="row"><span class="grow"><b>Only ${h(S.me.city)}</b><br><span class="mut sm">Turn off to see people everywhere</span></span><input type="checkbox" class="sw" data-c="f_c" ${S.f.c ? 'checked' : ''}></label><p class="mut sm">It works both ways. You only see people who'd also like to meet someone like you.</p><button class="btn" data-a="f_save">Save</button></div>`); };
const ages = (a, b, v) => Array.from({ length: b - a + 1 }, (_, i) => `<option ${a + i === v ? 'selected' : ''}>${a + i}</option>`).join('');
A.f_all = () => { S.f.meet = []; paint(); }; A.f_meet = v => { S.f.meet = flip(S.f.meet, v); if (S.f.meet.length === 3) S.f.meet = []; paint(); }; IN.f_a = e => { S.f.a = +e.value; if (S.f.b < S.f.a) { S.f.b = S.f.a; paint(); } }; IN.f_b = e => { S.f.b = +e.value; if (S.f.a > S.f.b) { S.f.a = S.f.b; paint(); } }; IN.f_c = e => { S.f.c = e.checked; };
A.f_save = async () => { setMe(await api('save_profile', { meet: S.f.meet, age_min: S.f.a, age_max: S.f.b, city_only: S.f.c })); S.deck = null; await close(); go('meet'); };

// ------------------------------------------------------------ one person
const people = new Map(); const keep = p => (people.set(p.id, p), p);
export function person(p, x = {}) {
  keep(p); page('', () => `<button class="ib bkb" data-a="close" aria-label="Back">${ic('left')}</button>${x.self ? '' : `<button class="ib bkb r_" data-a="more" data-v="${p.id}" aria-label="Report or block">${ic('dots')}</button>`}<div class="prof"><div class="hero">${img(p.photos[0], '', p.name)}<div class="fade"></div><h1 class="who"><span>${h(p.name)}, ${p.age}</span></h1></div><div class="in">
  ${p.up_for ? `<span class="upc" style="justify-self:start">${ic(upIcon(p.up_for))}Up for ${h(low(p.up_for))} today</span>` : ''}<ul class="facts"><li>${ic('pin')}${h(p.city)}</li>${p.here_for.length ? `<li>${ic('group')}${h(p.here_for.join(', '))}</li>` : ''}</ul>${p.bio ? `<div class="block"><p class="pre">${h(p.bio)}</p></div>` : ''}${p.prompts[0] ? ask(p.prompts[0]) : ''}${p.photos[1] ? img(p.photos[1], 'pic', p.name) : ''}
  <div class="block n"><h3>Into</h3><div class="chips">${p.interests.map(i => `<span class="chip ${p.same.includes(i) && !x.self ? 'same' : ''}">${h(i)}</span>`).join('')}</div>${p.same.length && !x.self ? `<p class="mut sm mt">The coloured ones are yours too.</p>` : ''}</div>${p.prompts.slice(1).map(ask).join('')}${p.photos.slice(2).map(q => img(q, 'pic', p.name)).join('')}</div></div>
  ${x.chat || x.self ? '' : `<div class="float"><button class="rb" data-a="psw" data-v="pass:${p.id}" aria-label="Pass">${ic('x')}</button><button class="rb w" data-a="psw" data-v="wave:${p.id}" aria-label="Wave">${ic('hand-f')}</button></div>`}`, { bare: true });
}
const ask = q => `<div class="block"><p class="say"><small>${h(q.q)}</small>${h(q.a)}</p></div>`;
A.person = v => person(S.deck?.find(p => p.id === v) || people.get(v));
A.psw = async v => { const [k, id] = v.split(':'), p = people.get(id); await close(); await decide(p, k, false); if (S.tab === 'waves') waves(); };
A.more = v => sheet(people.get(v).name, () => `<div class="bd">${li('flag', 'Report', 'Tell us what happened', 'report', v)}${li('ban', 'Block', 'You won\'t see each other again', 'blockask', v)}</div>`);
A.blockask = async v => { await close(); const p = people.get(v); sheet('Block ' + p.name + '?', () => `<div class="bd stack t"><p>You won't see each other, and any chat between you disappears. We don't tell them.</p><button class="btn warn" data-a="block" data-v="${v}">Block</button></div>`); };
const gone = async v => { S.deck = (S.deck || []).filter(p => p.id !== v); S.chat = null; await closeAll(); go(S.tab); fresh(); };
A.block = async v => { await api('block', { id: v }); await gone(v); toast('Blocked.'); };
A.report = async v => { await close(); const p = people.get(v); S.r = { id: v, reason: '', details: '', block: true }; sheet('Report ' + p.name, () => `<div class="bd stack"><div class="stack t">${REASONS.map(([k, l]) => pick(k, l, S.r.reason === k, 'r_pick')).join('')}</div>${S.r.reason === 'threat' ? '<div class="sos"><b>In danger right now?</b><p>Call 999. We can\'t send help.</p><a class="btn" href="tel:999">Call 999</a></div>' : ''}<div class="f"><label for="r_d">What happened? <span>If you want to say</span></label><textarea id="r_d" rows="3" maxlength="1000" data-i="r_d">${h(S.r.details)}</textarea></div><label class="row"><span class="grow"><b>Block them too</b></span><input type="checkbox" class="sw" data-c="r_b" ${S.r.block ? 'checked' : ''}></label><p class="mut sm">If you've been chatting, your last 40 messages go with the report so we can see what happened. We don't tell them it was you.</p><button class="btn" data-a="r_send" ${S.r.reason ? '' : 'disabled'}>Send report</button></div>`); };
A.r_pick = v => { S.r.reason = v; paint(); }; IN.r_d = e => { S.r.details = e.value; }; IN.r_b = e => { S.r.block = e.checked; };
A.r_send = async () => { const r = S.r; await api('report', r); if (r.block) await gone(r.id); else await close(); toast('Thanks. A person will look at this.'); };

// ------------------------------------------------------------ waves, matches, chats
async function waves() { $('#app').className = ''; if (!main.querySelector('.wv_')) main.innerHTML = top('Waves') + '<div class="scroll wv_"><div class="spin mt"></div></div>'; const d = await api('waves'); if (S.tab !== 'waves') return; d.people.forEach(keep); main.innerHTML = top('Waves') + `<div class="scroll wv_">${d.people.length ? `<p class="mut mb">These people waved at you. Wave back to start chatting.</p><div class="grid2">${d.people.map(p => `<button class="tile" data-a="person" data-v="${p.id}">${img(p.photos[0], '', '')}<span class="fade"></span><p><b>${h(p.name)}, ${p.age}</b>${h(p.city)}</p></button>`).join('')}</div>` : empty('hand', 'No waves yet', 'When someone waves at you, they show up here.', '<button class="btn fit" data-a="tab" data-v="meet">Meet people</button>')}</div>`; hydrate(main); fresh(); }
function matched(id, p) { keep(p); open({ bare: true, cls: 'match', draw: () => `<div class="duo">${img(S.photos[0]?.path, 'pp a', 'You')}${img(p.photos[0], 'pp b', p.name)}<img class="h" src="img/hand.webp" alt=""></div><h1>You both waved</h1><p>Say hello to ${h(p.name)}.${p.same.length ? ` You're both into ${h(p.same.slice(0, 2).join(' and ').toLowerCase())}.` : ''}</p><div class="stack t mt"><button class="btn" data-a="sayhi" data-v="${id}">Say hello</button><button class="btn txt" data-a="close">Keep looking</button></div>` }); }
A.sayhi = async v => { await closeAll(); openChat(v); };
async function chats() {
  $('#app').className = ''; if (!main.querySelector('.ch_l')) main.innerHTML = top('Chats') + '<div class="scroll ch_l"><div class="spin mt"></div></div>';
  const d = await api('chats'); if (S.tab !== 'chats') return; d.chats.forEach(c => keep(c.who)); const n = d.chats.filter(c => c.new), o = d.chats.filter(c => !c.new);
  main.innerHTML = top('Chats') + `<div class="scroll ch_l">${!d.chats.length ? empty('chats', 'No chats yet', 'When you and someone else both wave, you can chat here.', '<button class="btn fit" data-a="tab" data-v="meet">Meet people</button>') : ''}${n.length ? `<h3 class="mb">New</h3><div class="news">${n.map(c => `<button data-a="chat" data-v="${c.id}">${img(c.who.photos[0], 'av l', '')}${h(c.who.name)}</button>`).join('')}</div>` : ''}${o.map(c => `<button class="conv ${c.unread ? 'un' : ''}" data-a="chat" data-v="${c.id}">${img(c.who.photos[0], 'av', '')}<span class="grow"><b>${h(c.who.name)}</b><p class="mut">${c.mine ? 'You: ' : ''}${h(c.last)}</p></span><span class="tc_"><time>${ago(c.at)}</time>${c.unread ? `<span class="cnt">${c.unread}</span>` : ''}</span></button>`).join('')}</div>`; hydrate(main); fresh();
}
A.chat = v => openChat(v);
const WARN = { money: 'Never send money, gift cards or bank details to someone you met here.', link: 'Be careful with links from people you don\'t know well.' };
const bubble = m => m.flag === 'rude' && !S.chat.seen.has(m.id) ? `<button class="msg hid_" data-a="unhidem" data-v="${m.id}">${ic('hide')}This might be rude. Tap to see it</button>` : `<div class="msg ${m.me ? 'me' : ''} ${m.photo ? 'ph_' : ''}">${m.photo ? (m.me || S.chat.seen.has(m.id) ? img(m.photo, 'mi', 'Photo') : `<button class="mi cover" data-a="unhidem" data-v="${m.id}">${ic('eye')}Tap to see the photo</button>`) : ''}${m.body ? `<span class="${m.photo ? 'mc_' : ''} pre">${h(m.body)}</span>` : ''}</div>${WARN[m.flag] ? `<p class="tick l">${ic('warn')}${WARN[m.flag]}</p>` : ''}`;
A.unhidem = v => { S.chat.seen.add(+v); logDraw(); };
async function openChat(id) {
  const c = S.chat = { id, m: [], seen: new Set(), more: false, text: '' };
  const l = open({ bare: true, title: 'Chat', closed() { if (S.chat === c) S.chat = null; clearInterval(c.t); if (S.tab === 'chats' && S.me) chats(); else if (S.me) fresh(); }, draw: () => `<header class="chead"><button class="ib" data-a="close" aria-label="Back">${ic('left')}</button><button class="who2" data-a="cperson">${c.who ? img(c.who.photos[0], 'av m', '') : ''}<span><b>${h(c.who?.name || '')}</b><span class="sm mut">${h(c.who?.up_for ? 'Up for ' + low(c.who.up_for) + ' today' : c.who?.seen || '')}</span></span></button><button class="ib" data-a="cmore" aria-label="Report, block or end chat">${ic('dots')}</button></header><div class="log" id="log" aria-live="polite"></div>
  <form class="send" data-s="csend"><button type="button" class="ib pl_" data-a="cphoto" aria-label="Send a photo">${ic('image')}</button><textarea id="ctext" rows="1" maxlength="2000" aria-label="Message" placeholder="Message" data-i="ctext">${h(c.text)}</textarea><button class="ib go_" aria-label="Send">${ic('send')}</button></form>` });
  $('#ctext').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer:fine)').matches) { e.preventDefault(); e.target.form.requestSubmit(); } });
  try { const d = await api('chat', { match: id }); if (S.chat !== c) return; c.who = keep(d.who); c.m = d.messages; c.more = d.messages.length === 50; c.since = d.since; paint(l); logDraw(true); fresh(); } catch (e) { await close(); throw e; }
  c.t = setInterval(() => { if (!document.hidden && Date.now() - (c.last || 0) > (S.live ? 15000 : 3500)) more_(c); }, 1800);
}
async function more_(c) { if (!c || c.busy) return; c.busy = 1; c.last = Date.now(); try { const d = await api('chat', { match: c.id, after: c.m.at(-1)?.id || 0 }); if (S.chat !== c) return; const n = d.messages.filter(m => !c.m.some(x => x.id === m.id)); if (n.length) { c.m.push(...n); c.m.sort((a, b) => a.id - b.id); logDraw(); } } catch (e) { if (e.hint === 'gone' && S.chat === c) { await closeAll(); toast('This chat has ended.'); } } finally { c.busy = 0; } }
function logDraw(jump) {
  const c = S.chat, l = $('#log'); if (!l) return; const end = jump || l.scrollHeight - l.scrollTop - l.clientHeight < 90; let day = '';
  l.innerHTML = (c.more ? '<button class="btn sec fit" style="align-self:center" data-a="older">Earlier messages</button>' : `<div class="sys">${img(c.who.photos[0], 'av l', '')}You both waved. Keep it friendly, meet somewhere public, and tell someone where you're going. <button class="lnk" data-a="safety">Staying safe</button></div>`) + c.m.map(m => { const d = new Date(m.at).toDateString(), s = d !== day ? `<p class="sys tm_">${new Date(m.at).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p>` : ''; day = d; return s + bubble(m); }).join('') + (c.m.at(-1) ? `<p class="tick ${c.m.at(-1).me ? '' : 'l'}">${ago(c.m.at(-1).at)}</p>` : '');
  hydrate(l); if (end) l.scrollTop = l.scrollHeight;
}
A.older = async () => { const c = S.chat, l = $('#log'), b = l.scrollHeight, d = await api('chat', { match: c.id, before: c.m[0].id }); c.m.unshift(...d.messages); c.more = d.messages.length === 50; logDraw(); l.scrollTop = l.scrollHeight - b; };
IN.ctext = e => { S.chat.text = e.value; e.style.height = 'auto'; e.style.height = Math.min(120, e.scrollHeight) + 'px'; };
A.csend = async () => { const c = S.chat, t = $('#ctext'), v = t.value.trim(); if (!v) return; const m = await api('send', { match: c.id, body: v }); if (S.chat !== c) return; if (t.value.trim() === v) { t.value = c.text = ''; t.style.height = 'auto'; } if (!c.m.some(x => x.id === m.id)) c.m.push(m); logDraw(true); t.focus(); };
A.cphoto = () => pickFile(async f => { const c = S.chat; toast('Sending…'); const photo = await upload(`chat/${c.id}/${S.me.id}`, f), m = await api('send', { match: c.id, photo }); $('.toast')?.remove(); if (S.chat !== c) return; c.m.push(m); logDraw(true); });
A.cperson = () => S.chat?.who && person(S.chat.who, { chat: true });
A.cmore = () => { const p = S.chat?.who; if (p) sheet(p.name, () => `<div class="bd">${li('user', 'See profile', '', 'cprof')}${li('shield', 'Staying safe', '', 'safety')}${li('flag', 'Report', 'Tell us what happened', 'report', p.id)}${li('ban', 'Block', 'You won\'t see each other again', 'blockask', p.id)}${li('x', 'End this chat', 'It disappears for both of you', 'cend')}</div>`); };
A.cprof = async () => { await close(); A.cperson(); };
A.cend = async () => { await close(); sheet('End this chat?', () => '<div class="bd stack t"><p>It disappears for both of you, and you can\'t get it back.</p><button class="btn warn" data-a="cend2">End chat</button></div>'); };
A.cend2 = async () => { await api('end_chat', { match: S.chat.id }); await closeAll(); };

// ------------------------------------------------------------ me
async function meTab() {
  $('#app').className = ''; setMe(await api('my_profile')); if (S.tab !== 'me') return; if (S.me.status !== 'active' || !S.me.ready) return enter(); drawTabs(); const m = S.me, bad = S.photos.filter(p => p.status === 'no').length, wait = S.photos.filter(p => p.status === 'waiting').length;
  main.innerHTML = top('Me') + `<div class="scroll"><button class="mecard" data-a="preview">${img(S.photos.find(p => p.status !== 'no')?.path, '', '')}<span class="fade"></span><p class="who mw">${h(m.name)}, ${m.age}</p></button>${wait || bad ? `<p class="block n mt">${wait ? `${wait === 1 ? 'One photo is' : wait + ' photos are'} being checked. ${S.photos.some(p => p.status === 'ok') ? '' : 'People can see you once one is approved.'}` : ''}${bad ? ` ${bad === 1 ? 'One photo wasn\'t' : bad + ' photos weren\'t'} accepted. Tap Photos to see why.` : ''}</p>` : ''}
  <div class="mt">${li('spark', 'What you\'re up for today', m.up_for || 'Nothing set', 'upfor')}${li('image', 'Photos', S.photos.length + ' of 6', 'edit', 'pics')}${li('edit', 'About you', m.bio ? '' : 'Add a line about you', 'edit', 'bio')}${li('heart', 'What you\'re into', m.interests.length + ' picked', 'edit', 'ints')}${li('pin', 'Where, and what for', m.city, 'edit', 'city')}${li('user', 'You are', (GENDERS.find(g => g[0] === m.gender) || [])[1], 'edit', 'gender')}${li('group', 'Who you want to meet', m.meet.length ? MEET.filter(x => m.meet.includes(x[0])).map(x => x[1]).join(', ') : 'Everyone', 'edit', 'meet')}
  <label class="li"><span class="i_">${ic('hide')}</span><span class="grow">Hide me<small>Nobody new can see you</small></span><input type="checkbox" class="sw" data-c="hide" ${m.hidden ? 'checked' : ''}></label></div>
  <h3 class="mt2 mb">This is a test</h3><button class="btn" data-a="fb">Tell us about a problem or idea</button>
  <div class="mt">${li('shield', 'Staying safe', '', 'safety')}${li('list', 'House rules', '', 'rules')}${li('ban', 'People you\'ve blocked', '', 'blocks')}${li('lock', 'Your information', 'What we keep and who sees it', 'privacy')}${li('copy', 'Get a copy of your data', '', 'mydata')}${li('key', 'Change your password', '', 'newpw')}${li('left', 'Sign out', '', 'signout')}${li('trash', 'Delete your account', '', 'delask')}</div></div>`; hydrate(main);
}
A.edit = k => { draft(); S.j = {}; page(P[k].t, () => `<div class="bd pad"><p class="mut mb">${P[k].s}</p>${P[k].b(S.d)}</div>${k === 'pics' ? '' : `<div class="cta"><button class="btn" data-a="esave" data-v="${k}">Save</button></div>`}`, { closed() { S.j = null; if (S.tab === 'me' && S.me) meTab(); } }); };
A.esave = async k => { const o = P[k].ok(S.d); if (o) throw new Oops(o); await save(k); S.deck = null; await close(); toast('Saved.'); };
A.preview = () => person({ ...S.me, photos: S.photos.filter(p => p.status !== 'no').map(p => p.path), same: [] }, { self: true });
IN.hide = async e => { setMe(await api('save_profile', { hidden: e.checked })); S.deck = null; toast(e.checked ? 'You\'re hidden from new people.' : 'People can see you again.'); };
A.safety = () => page('Staying safe', () => `<div class="scroll">${safety()}</div>`); A.rules = () => page('House rules', () => `<div class="scroll">${rules()}</div>`); A.privacy = () => page('Your information', () => `<div class="scroll">${privacy()}</div>`);
A.blocks = async v => { const d = await api('blocked_list'); S.bl = d.people; page('Blocked', () => `<div class="scroll">${S.bl.length ? S.bl.map(p => `<div class="li"><b class="grow">${h(p.name)}</b><button class="btn sec fit" data-a="unblock" data-v="${p.id}">Unblock</button></div>`).join('') : '<p class="mut">You haven\'t blocked anyone.</p>'}</div>`); };
A.unblock = async v => { S.bl = (await api('unblock', { id: v })).people; paint(); };
A.fb = () => sheet('Tell us', () => `<form class="bd stack t" data-s="fbsend"><label for="fb_t">What went wrong, or what would make it better?</label><textarea id="fb_t" name="t" rows="5" maxlength="2000"></textarea><p class="mut sm">Your name and phone type go with it. To report a person, use the three dots on their profile.</p><button class="btn">Send</button></form>`);
A.fbsend = async f => { await api('feedback', { body: f.get('t'), screen: S.tab, device: navigator.userAgent }); await close(); toast('Got it, thank you.'); };
A.mydata = async () => { const t = JSON.stringify(await api('my_data'), null, 2); S.data = t; page('Your data', () => `<div class="scroll stack t"><p class="mut">This is everything on your account. Your photos are on your profile.</p><textarea id="dtx" readonly rows="14" aria-label="Your data">${h(t)}</textarea><button class="btn" data-a="copydata">Copy it all</button></div>`); };
A.copydata = () => copy(S.data);
export async function copy(t) { try { await navigator.clipboard.writeText(t); toast('Copied.'); } catch { throw new Oops('Copying didn\'t work. Press and hold the text to copy it.'); } }
A.newpw = () => page('Change your password', () => `<form class="scroll stack" data-s="pwsave" novalidate><div class="f"><label for="pw1">Password you use now</label><input id="pw1" name="old" type="password" autocomplete="current-password"></div><div class="f"><label for="pw2">New password <span>8 characters or more</span></label><input id="pw2" name="new" type="password" autocomplete="new-password"></div><button class="btn">Save</button></form>`);
A.pwsave = async f => { const { data } = await sb.auth.getUser(); if (!data.user) throw new Oops('Please sign in again.'); if (f.get('new').length < 8) throw new Oops('Your password needs at least 8 characters.'); let r = await sb.auth.signInWithPassword({ email: data.user.email, password: f.get('old') }); if (r.error) throw new Oops('That isn\'t the password you use now.'); r = await sb.auth.updateUser({ password: f.get('new') }); if (r.error) throw new Oops(/different/i.test(r.error.message) ? 'Pick a password you haven\'t used here.' : 'That password wasn\'t accepted. Try a longer one.'); await close(); toast('Password changed.'); };
A.delask = () => page('Delete your account', () => `<form class="scroll stack" data-s="del" novalidate><p>This deletes your profile, photos, matches and messages straight away. You can't get them back.</p><p class="mut">Reports about rule-breaking are kept, so people can't get round a ban.</p><div class="f"><label for="del_t">Type DELETE to carry on</label><input id="del_t" name="t" type="text" autocapitalize="characters" autocomplete="off"></div><button class="btn warn">Delete my account</button></form>`);
A.del = async f => { if (f.get('t').trim().toUpperCase() !== 'DELETE') throw new Oops('Type DELETE in the box first.'); const { data } = await sb.auth.getSession(); await account({ do: 'delete' }, data.session?.access_token); await signOut(); toast('Your account has been deleted.'); };

function stopped() { tabs.hidden = true; $('#app').className = ''; const m = S.me, b = m.status === 'banned'; main.innerHTML = `<div class="scroll stopd"><span class="upi big_">${ic('warn')}</span><h1>${b ? 'Your account is closed' : 'Your account is paused'}</h1><p>${b ? 'You broke the house rules, so you can\'t use Wotcha any more.' : `You can come back on ${new Date(m.until).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}.`}</p>${m.why ? `<p class="block n">${h(m.why)}</p>` : ''}<p class="mut">A person made this decision. If you think it's wrong, email ${S.owner.email ? `<a href="mailto:${h(S.owner.email)}">${h(S.owner.email)}</a>` : 'the person who invited you'}.</p><div>${li('list', 'House rules', '', 'rules')}${li('copy', 'Get a copy of your data', '', 'mydata')}${li('trash', 'Delete your account', '', 'delask')}${li('left', 'Sign out', '', 'signout')}</div></div>`; }
function notice() { const n = S.notices[0]; if (!n || S.layers.some(l => l.nt)) return; sheet('A message from Wotcha', () => `<div class="bd stack t"><p class="pre">${h(n.body)}</p><button class="btn" data-a="nseen" data-v="${n.id}">OK</button></div>`, { nt: true }); }
A.nseen = async v => { await api('seen_notice', { id: +v }); S.notices = S.notices.filter(n => n.id !== +v); await close(); notice(); };

// ------------------------------------------------------------ live updates, with a slower check behind them in case they drop
function listen() {
  if (S.chan) return;
  S.chan = sb.channel('user:' + S.me.id, { config: { private: true } }).on('broadcast', { event: '*' }, ({ event, payload }) => { const c = S.chat;
    if (event === 'message') { if (c && payload.match === c.id) return more_(c); if (S.tab === 'chats' && !S.layers.length) return chats(); toast('You\'ve got a new message.'); }
    if (event === 'match') toast('Someone waved back. Look in Chats.');
    if (event === 'ended' && c && (!payload.match || payload.match === c.id)) return more_(c);
    if (event === 'notice') return api('my_profile').then(d => { setMe(d); if (d.me.status !== 'active') return closeAll().then(enter); drawTabs(); notice(); }).catch(() => {});
    if (event === 'wave' && S.tab === 'waves' && !S.layers.length) return waves();
    fresh().catch(() => {}); }).subscribe(s => { S.live = s === 'SUBSCRIBED'; });
}
setInterval(() => { if (S.me?.ready && S.me.status === 'active' && !document.hidden && !S.j) fresh().then(() => { if (S.tab === 'chats' && !S.layers.length) chats(); }).catch(() => {}); }, 25000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.me?.ready && S.me.status === 'active' && !S.j) { S.chat ? more_(S.chat) : fresh().catch(() => {}); } });
history.replaceState({ n: 0 }, '');
boot();
