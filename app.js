/* Tandem: shared lists for two, synced to a private GitHub repo.
 * The GitHub token lives only in the browser, encrypted once per person with that person's PIN
 * (AES-GCM, key from PBKDF2-SHA256). The PIN that opens it says who is using the app.
 * Two phones editing at once are merged item by item, newest change wins. */
(() => {
  'use strict';
  const OWNER = 'rishabhmagic', REPO = 'tandem-data', FILE = 'data/tandem.json', BRANCH = 'main';
  const ITER = 600000, REMEMBER_DAYS = 60, SHELVE_AFTER_DAYS = 3, POLL_MS = 15000;
  const $app = document.getElementById('app'), $bar = document.getElementById('bar'), $toast = document.getElementById('toast');

  /* ---------- small helpers ---------- */
  const ls = localStorage, ss = sessionStorage;
  const getJ = (k, s = ls) => { try { return JSON.parse(s.getItem(k)); } catch (e) { return null; } };
  const setJ = (k, v, s = ls) => s.setItem(k, JSON.stringify(v));
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/-/g, '').slice(0, 14);
  const now = () => Date.now();
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const today = () => ymd(new Date());
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const fmtDate = s => parseYmd(s).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  const dayName = s => s === today() ? 'Today' : s === addDays(today(), 1) ? 'Tomorrow' : parseYmd(s).toLocaleDateString(undefined, { weekday: 'short' });
  const I = {
    check: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    x: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    back: '<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    more: '<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><circle cx="3" cy="8" r="1.6" fill="currentColor"/><circle cx="8" cy="8" r="1.6" fill="currentColor"/><circle cx="13" cy="8" r="1.6" fill="currentColor"/></svg>',
    list: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="4.5" cy="6" r="1.5" fill="currentColor"/><circle cx="4.5" cy="12" r="1.5" fill="currentColor"/><circle cx="4.5" cy="18" r="1.5" fill="currentColor"/></svg>',
    plus: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>'
  };

  /* ---------- the document ---------- */
  const blank = () => ({ v: 1, people: {}, lists: { important: { id: 'important', title: 'Important', kind: 'pinned', date: null, archived: false, created: 0, createdBy: null, updated: 0 } }, items: {} });
  let doc = getJ('tandem:doc') || blank();
  let meta = getJ('tandem:meta') || { sha: null, dirty: false };
  const saveLocal = () => { setJ('tandem:doc', doc); setJ('tandem:meta', meta); };

  function mergeMap(a = {}, b = {}) {
    const out = { ...a };
    for (const [k, v] of Object.entries(b)) if (!out[k] || (v.updated || 0) > (out[k].updated || 0)) out[k] = v;
    return out;
  }
  function merge(a, b) {
    if (!a) return b; if (!b) return a;
    const m = { v: 1, people: mergeMap(a.people, b.people), lists: mergeMap(a.lists, b.lists), items: mergeMap(a.items, b.items) };
    // drop tombstones older than 30 days
    const cut = now() - 30 * 864e5;
    for (const key of ['lists', 'items']) for (const [k, v] of Object.entries(m[key])) if (v.deleted && (v.updated || 0) < cut) delete m[key][k];
    if (!m.lists.important) m.lists.important = blank().lists.important;
    return m;
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  /* ---------- session ---------- */
  let token = ss.getItem('tandem:token'), who = ss.getItem('tandem:who');
  (() => { const r = getJ('tandem:device'); if (!token && r && r.exp > now()) { token = r.t; who = r.w; ss.setItem('tandem:token', token); ss.setItem('tandem:who', who); } else if (r && r.exp <= now()) ls.removeItem('tandem:device'); })();
  const nameOf = k => (doc.people[k] && doc.people[k].name) || (k === 'a' ? 'Person 1' : 'Person 2');
  const initial = k => esc(nameOf(k).trim().charAt(0).toUpperCase() || '?');
  function when(t) {
    if (!t) return '';
    const d = new Date(t), time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    const day = ymd(d);
    if (day === today()) return `at ${time}`;
    if (day === addDays(today(), -1)) return `yesterday at ${time}`;
    return `on ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
  }
  const av = (k, sm) => k ? `<span class="av ${k === 'b' ? 'b' : 'a'}${sm ? ' sm' : ''}" aria-hidden="true">${initial(k)}</span>` : '';

  /* ---------- crypto ---------- */
  const enc = new TextEncoder(), dec = new TextDecoder();
  const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  const unhex = h => new Uint8Array(h.match(/../g).map(x => parseInt(x, 16)));
  async function keyFrom(pin, salt, iter) {
    const base = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function seal(tok, pin, w) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(pin, salt, ITER), enc.encode(tok));
    return { w, iter: ITER, salt: hex(salt), iv: hex(iv), ct: hex(ct) };
  }
  async function open(entry, pin) {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unhex(entry.iv) }, await keyFrom(pin, unhex(entry.salt), entry.iter), unhex(entry.ct));
    return { t: dec.decode(pt), w: entry.w };
  }

  /* ---------- GitHub ---------- */
  const API = `https://api.github.com/repos/${OWNER}/${REPO}`;
  const gh = (path, opts = {}, tok = token) => fetch(API + path, { cache: 'no-store', ...opts,
    headers: { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opts.headers || {}) } });
  const b64 = s => { const by = enc.encode(s); let bin = ''; for (let i = 0; i < by.length; i += 0x8000) bin += String.fromCharCode.apply(null, by.subarray(i, i + 0x8000)); return btoa(bin); };
  const unb64 = b => dec.decode(Uint8Array.from(atob(b.replace(/\s/g, '')), c => c.charCodeAt(0)));
  async function getRemote(tok = token) {
    const r = await gh(`/contents/${FILE}?ref=${BRANCH}`, {}, tok);
    if (r.status === 404) return null;
    if (r.status === 401) { const e = new Error('GitHub rejected the token'); e.auth = true; throw e; }
    if (!r.ok) throw new Error('GitHub said ' + r.status);
    const j = await r.json();
    return { sha: j.sha, doc: JSON.parse(unb64(j.content)) };
  }
  async function putRemote(body, sha) {
    const r = await gh(`/contents/${FILE}`, { method: 'PUT', body: JSON.stringify({ message: `update from ${nameOf(who)}`, content: b64(JSON.stringify(body, null, 1)), branch: BRANCH, ...(sha ? { sha } : {}) }) });
    if (r.status === 409 || r.status === 422) { const e = new Error('conflict'); e.conflict = true; throw e; }
    if (r.status === 401) { const e = new Error('GitHub rejected the token'); e.auth = true; throw e; }
    if (!r.ok) throw new Error('GitHub said ' + r.status);
    return (await r.json()).content.sha;
  }

  /* ---------- sync ---------- */
  let syncState = 'idle', busy = false, again = false, pushTimer = null, lastErr = '';
  function setSync(s, err) { syncState = s; if (err) lastErr = err; const el = document.querySelector('.sync'); if (el) { el.dataset.s = s; el.textContent = SYNC_LABEL[s] || ''; el.title = s === 'error' ? lastErr : ''; } }
  const SYNC_LABEL = { idle: '', ok: 'Synced', saving: 'Saving…', loading: 'Syncing…', offline: 'Offline', error: 'Not synced' };

  async function sync() {
    if (!token) return;
    if (busy) { again = true; return; }
    busy = true; setSync(meta.dirty ? 'saving' : 'loading');
    try {
      for (let tries = 0; tries < 4; tries++) {
        const remote = await getRemote();
        const merged = merge(remote && remote.doc, doc);
        const changedLocal = !same(merged, doc);
        doc = merged; meta.sha = remote ? remote.sha : null; saveLocal();
        if (changedLocal) render();
        if (housekeep()) meta.dirty = true;
        if (!remote || meta.dirty || !same(doc, remote.doc)) {
          try { meta.sha = await putRemote(doc, meta.sha); meta.dirty = false; saveLocal(); break; }
          catch (e) { if (e.conflict) continue; throw e; }
        }
        meta.dirty = false; saveLocal(); break;
      }
      setSync('ok');
    } catch (e) {
      if (e.auth) { setSync('error', e.message); lock(); toast('The token stopped working. Set this phone up again.'); }
      else setSync(navigator.onLine ? 'error' : 'offline', e.message);
    } finally {
      busy = false;
      if (again) { again = false; sync(); }
    }
  }
  function schedulePush() { meta.dirty = true; saveLocal(); setSync('saving'); clearTimeout(pushTimer); pushTimer = setTimeout(sync, 700); }
  function mutate(fn) { fn(doc); schedulePush(); render(); }
  setInterval(() => { if (token && document.visibilityState === 'visible' && !busy) sync(); }, POLL_MS);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && token) sync(); else if (meta.dirty && token) sync(); });
  addEventListener('online', () => token && sync());
  addEventListener('offline', () => setSync('offline'));

  /* Old done items go to the shelf; past dated lists with nothing left go too. */
  function housekeep() {
    let changed = false; const t = now(), cut = t - SHELVE_AFTER_DAYS * 864e5, old = addDays(today(), -2);
    for (const it of Object.values(doc.items)) if (!it.deleted && it.done && !it.shelved && (it.doneAt || 0) < cut) { it.shelved = true; it.updated = t; changed = true; }
    for (const l of Object.values(doc.lists)) if (!l.deleted && !l.archived && l.kind === 'dated' && l.date && l.date < old && openItems(l.id).length === 0) { l.archived = true; l.updated = t; changed = true; }
    return changed;
  }

  /* ---------- queries ---------- */
  const listItems = id => Object.values(doc.items).filter(i => i.listId === id && !i.deleted && !i.shelved);
  const openItems = id => listItems(id).filter(i => !i.done).sort((a, b) => a.created - b.created);
  const doneItems = id => listItems(id).filter(i => i.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  const liveLists = () => Object.values(doc.lists).filter(l => !l.deleted && !l.archived && l.kind !== 'pinned');
  const datedLists = () => liveLists().filter(l => l.kind === 'dated').sort((a, b) => (a.date || '').localeCompare(b.date || '') || a.created - b.created);
  const plainLists = () => liveLists().filter(l => l.kind === 'list').sort((a, b) => b.updated - a.updated);
  const nextDated = () => datedLists().find(l => l.date >= today()) || datedLists()[0];
  function suggestions() {
    const n = new Map();
    for (const i of Object.values(doc.items)) if (!i.deleted) { const k = i.text.trim(); if (k) n.set(k, (n.get(k) || 0) + 1); }
    return [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, 200).map(e => e[0]);
  }

  /* ---------- actions ---------- */
  function addItem(listId, text) {
    text = text.trim(); if (!text) return;
    const t = now(), id = uid();
    mutate(d => { d.items[id] = { id, listId, text, done: false, doneBy: null, doneAt: null, shelved: false, createdBy: who, created: t, updated: t }; if (d.lists[listId]) d.lists[listId].updated = Math.max(d.lists[listId].updated, t); });
  }
  function toggleItem(id) {
    const t = now();
    mutate(d => { const i = d.items[id]; if (!i) return; i.done = !i.done; i.doneBy = i.done ? who : null; i.doneAt = i.done ? t : null; i.updated = t; });
  }
  function deleteItem(id) {
    const before = { ...doc.items[id] };
    mutate(d => { d.items[id] = { ...d.items[id], deleted: true, updated: now() }; });
    toast(`Removed “${before.text}”`, () => mutate(d => { d.items[id] = { ...before, updated: now() }; }));
  }
  function createList(title, kind, date) {
    title = title.trim() || (kind === 'dated' ? 'Groceries' : 'New list');
    const t = now(), id = uid();
    mutate(d => { d.lists[id] = { id, title, kind, date: kind === 'dated' ? (date || today()) : null, archived: false, created: t, createdBy: who, updated: t }; });
    go(`#/list/${id}`);
  }
  function setList(id, patch) { mutate(d => { Object.assign(d.lists[id], patch, { updated: now() }); }); }
  function shelveDone(listId) { const t = now(); mutate(d => { for (const i of Object.values(d.items)) if (i.listId === listId && i.done && !i.shelved && !i.deleted) { i.shelved = true; i.updated = t; } }); }
  function deleteList(id) {
    const before = { ...doc.lists[id] };
    mutate(d => { d.lists[id] = { ...d.lists[id], deleted: true, updated: now() }; });
    go('#/');
    toast(`Deleted “${before.title}”`, () => mutate(d => { d.lists[id] = { ...before, updated: now() }; }));
  }

  /* ---------- routing ---------- */
  const go = h => { if (location.hash !== h) location.hash = h; else render(); };
  addEventListener('hashchange', render);
  function route() {
    const h = location.hash.replace(/^#\/?/, '');
    if (h === 'important') return { view: 'list', id: 'important' };
    if (h === 'next') { const n = nextDated(); return n ? { view: 'list', id: n.id } : { view: 'home' }; }
    if (h.startsWith('list/')) return { view: 'list', id: h.slice(5) };
    if (h === 'shelf') return { view: 'shelf' };
    if (h === 'settings') return { view: 'settings' };
    return { view: 'home' };
  }

  /* ---------- views ---------- */
  let ui = { newList: false, newKind: 'dated', menu: false };
  const openBox = new Set();
  document.addEventListener('toggle', e => { const d = e.target; if (d.matches && d.matches('details[data-box]')) d.open ? openBox.add(d.dataset.box) : openBox.delete(d.dataset.box); }, true);
  function renderBar() {
    $bar.innerHTML = `<a class="wordmark" href="#/">Tandem</a>` + (token
      ? `<span class="sync" data-s="${syncState}">${SYNC_LABEL[syncState] || ''}</span><a class="who" href="#/settings" aria-label="Signed in as ${esc(nameOf(who))}. Settings">${av(who)}${esc(nameOf(who))}</a>`
      : '');
  }
  const itemRow = (i, inNote) => `<li class="${i.done ? 'done' : ''}">
      <button class="chk" role="checkbox" aria-checked="${i.done}" data-act="toggle" data-id="${i.id}" aria-label="${i.done ? 'Uncheck' : 'Check'} ${esc(i.text)}">${I.check}</button>
      ${pic(i.text)}
      <span class="it-text">${esc(i.text)}<span class="it-meta">${i.done ? `${esc(nameOf(i.doneBy))} checked it ${esc(when(i.doneAt))}` : `added by ${esc(nameOf(i.createdBy))}`}</span></span>
      ${av(i.done ? i.doneBy : i.createdBy, true)}
      <button class="x" data-act="del" data-id="${i.id}" aria-label="Remove ${esc(i.text)}">${I.x}</button>
    </li>`;
  const pic = text => { const e = window.tandemIcon && window.tandemIcon(text); return `<span class="pic${e ? '' : ' none'}" aria-hidden="true">${e ? e : esc(String(text).trim().charAt(0).toUpperCase())}</span>`; };
  const addForm = (listId, placeholder) => `<form class="row add" data-act="add" data-list="${listId}">
      <label class="visually-hidden" for="add-${listId}">Add an item</label>
      <input class="input" id="add-${listId}" name="text" placeholder="${placeholder}" autocomplete="off" list="sugg" enterkeyhint="done" maxlength="200">
      <button class="btn" type="submit" aria-label="Add">${I.plus}</button>
    </form>`;
  const datalist = () => `<datalist id="sugg">${suggestions().map(s => `<option value="${esc(s)}">`).join('')}</datalist>`;

  function home() {
    const imp = openItems('important'), impDone = doneItems('important'), recent = impDone.filter(i => (i.doneAt || 0) > now() - 864e5).slice(0, 5), dated = datedLists(), lists = plainLists();
    const tileCount = (n, d) => n ? `${n}<small>left</small>` : d ? `${d}<small>all done</small>` : `0<small>empty</small>`;
    const tileSub = (n, d) => (n + d) ? `${n + d} item${n + d === 1 ? '' : 's'}${d ? `, ${d} done` : ''}` : 'No items yet';
    const datedTiles = dated.map(l => { const n = openItems(l.id).length, dn = doneItems(l.id).length, isToday = l.date === today();
      return `<li><a class="tile" href="#/list/${l.id}"><span class="date${isToday ? ' today' : ''}"><b>${parseYmd(l.date).getDate()}</b><small>${esc(dayName(l.date))}</small></span>
        <span class="t-main"><strong>${esc(l.title)}</strong><span>${l.date < today() ? 'Past, ' : ''}${esc(parseYmd(l.date).toLocaleDateString(undefined, { month: 'long' }))}, ${tileSub(n, dn)}</span></span>
        <span class="t-count">${tileCount(n, dn)}</span></a></li>`; }).join('');
    const listTiles = lists.map(l => { const n = openItems(l.id).length, dn = doneItems(l.id).length;
      return `<li><a class="tile" href="#/list/${l.id}"><span class="glyph">${I.list}</span><span class="t-main"><strong>${esc(l.title)}</strong><span>${tileSub(n, dn)}</span></span><span class="t-count">${tileCount(n, dn)}</span></a></li>`; }).join('');
    return `
      <section class="note" aria-labelledby="imp-h">
        <div class="sec" style="margin:0"><h2 id="imp-h">Important</h2><a class="link" href="#/important">Open</a></div>
        <p class="muted">Pinned for both of you.</p>
        ${imp.length ? `<ul class="items">${imp.map(i => itemRow(i, true)).join('')}</ul>` : `<p class="empty-line">${impDone.length ? 'All done. Nice.' : 'Nothing urgent. Add what neither of you should forget.'}</p>`}
        ${recent.length ? `<details class="donebox" data-box="imp"${openBox.has('imp') ? ' open' : ''}><summary>Done today (${recent.length})</summary><ul class="items">${recent.map(i => itemRow(i, true)).join('')}</ul>
          ${impDone.length > recent.length ? `<p><a class="link" href="#/important">See all ${impDone.length} done</a></p>` : ''}</details>` : impDone.length ? `<p class="muted" style="margin-top:var(--space-xs)"><a class="link" href="#/important">See ${impDone.length} done</a></p>` : ''}
        ${addForm('important', 'Add something important')}
      </section>

      <div class="sec"><h2>Coming up</h2><button class="btn sm ${ui.newList ? 'ghost' : ''}" data-act="newlist" aria-expanded="${ui.newList}">${ui.newList ? 'Cancel' : 'New list'}</button></div>
      ${ui.newList ? newListPanel() : ''}
      ${dated.length ? `<ul class="tiles">${datedTiles}</ul>` : ui.newList ? '' : `<p class="empty-line">Nothing planned. Make a list for your next grocery run.</p>`}

      <div class="sec"><h2>Lists</h2></div>
      ${lists.length ? `<ul class="tiles">${listTiles}</ul>` : `<p class="empty-line">Bigger lists live here: a trip, a move, things to fix.</p>`}

      <div class="sec" style="justify-content:flex-start"><a class="link" href="#/shelf">Shelf</a><a class="link" href="#/settings">Settings</a></div>
      ${datalist()}`;
  }
  function newListPanel() {
    const sat = (() => { const d = new Date(); d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7)); return ymd(d); })();
    return `<form class="panel" data-act="create">
        <div class="chips" role="group" aria-label="Kind of list">
          <button type="button" class="chip" data-act="kind" data-kind="dated" aria-pressed="${ui.newKind === 'dated'}">For a date</button>
          <button type="button" class="chip" data-act="kind" data-kind="list" aria-pressed="${ui.newKind === 'list'}">Ongoing list</button>
        </div>
        <label class="field">Name<input class="input" name="title" placeholder="${ui.newKind === 'dated' ? 'Groceries' : 'Trip to Tahoe'}" maxlength="80" autocomplete="off"></label>
        ${ui.newKind === 'dated' ? `<label class="field">Date<input class="input" type="date" name="date" value="${sat}" required></label>` : ''}
        <button class="btn" type="submit">Create list</button>
      </form>`;
  }
  function listView(id) {
    const l = doc.lists[id];
    if (!l || l.deleted) return `<p class="empty-line">That list is gone.</p><a class="btn ghost" href="#/">Back to lists</a>`;
    const open = openItems(id), done = doneItems(id);
    const sub = l.kind === 'pinned' ? 'Pinned for both of you' : l.kind === 'dated' ? fmtDate(l.date) : `Started by ${nameOf(l.createdBy)}`;
    return `
      <div class="head">
        <a class="btn quiet back" href="#/" aria-label="Back to all lists">${I.back}</a>
        <h1>${esc(l.title)}<span class="sub">${esc(sub)}${l.archived ? ', on the shelf' : ''}</span></h1>
        ${l.kind !== 'pinned' ? `<button class="btn quiet" data-act="menu" aria-expanded="${ui.menu}" aria-label="List options">${I.more}</button>` : ''}
      </div>
      ${ui.menu ? `<div class="menu">
          <button class="btn quiet" data-act="rename" data-id="${id}">Rename</button>
          ${l.kind === 'dated' ? `<label class="field" style="padding:0 12px">Date<input class="input" type="date" value="${l.date}" data-act="redate" data-id="${id}"></label>` : ''}
          <button class="btn quiet" data-act="launch" data-id="${id}">Open this list when Tandem starts</button>
          ${l.archived ? `<button class="btn quiet" data-act="unarchive" data-id="${id}">Take off the shelf</button>` : `<button class="btn quiet" data-act="archive" data-id="${id}">Move to shelf</button>`}
          <button class="btn quiet" data-act="dellist" data-id="${id}">Delete list</button>
        </div>` : ''}
      ${addForm(id, l.kind === 'dated' ? 'Add milk, eggs, coriander…' : 'Add an item')}
      ${open.length ? `<ul class="items">${open.map(i => itemRow(i)).join('')}</ul>` : `<p class="empty-line">${done.length ? 'Everything is checked off.' : 'No items yet. Add the first one above.'}</p>`}
      ${done.length ? `<details class="donebox" data-box="${id}"${openBox.has(id) ? ' open' : ''}><summary>Done (${done.length})</summary>
        <ul class="items">${done.map(i => itemRow(i)).join('')}</ul><p style="margin-top:var(--space-sm)"><button class="link" data-act="shelvedone" data-id="${id}">Move these to the shelf</button></p></details>` : ''}
      ${datalist()}`;
  }
  function shelf() {
    const lists = Object.values(doc.lists).filter(l => !l.deleted && l.archived).sort((a, b) => b.updated - a.updated);
    const items = Object.values(doc.items).filter(i => !i.deleted && i.shelved).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 80);
    return `
      <div class="head"><a class="btn quiet back" href="#/" aria-label="Back to all lists">${I.back}</a><h1>Shelf<span class="sub">Finished lists and items, kept for later</span></h1></div>
      <div class="sec"><h2>Lists</h2></div>
      ${lists.length ? `<ul class="tiles">${lists.map(l => `<li><a class="tile" href="#/list/${l.id}"><span class="glyph">${I.list}</span><span class="t-main"><strong>${esc(l.title)}</strong><span>${l.date ? esc(fmtDate(l.date)) : 'Ongoing list'}</span></span></a></li>`).join('')}</ul>` : `<p class="empty-line">No finished lists yet.</p>`}
      <div class="sec"><h2>Items</h2></div>
      ${items.length ? `<ul class="items">${items.map(i => `<li>${pic(i.text)}<span class="it-text">${esc(i.text)}<span class="it-meta">${esc((doc.lists[i.listId] || {}).title || 'A deleted list')}${i.doneBy ? `, checked by ${esc(nameOf(i.doneBy))}` : ''}</span></span>
          <button class="btn sm ghost" data-act="again" data-id="${i.id}">Add again</button></li>`).join('')}</ul>` : `<p class="empty-line">Checked items move here after ${SHELVE_AFTER_DAYS} days.</p>`}`;
  }
  function settings() {
    const launch = ls.getItem('tandem:launch') || 'home';
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent), standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    return `
      <div class="head"><a class="btn quiet back" href="#/" aria-label="Back to all lists">${I.back}</a><h1>Settings</h1></div>
      <div class="sec"><h2>Names</h2></div>
      <form class="panel" data-act="names">
        <div class="person"><label class="field">${av('a')} Person 1<input class="input" name="a" value="${esc(nameOf('a'))}" maxlength="24"></label><span></span></div>
        <div class="person"><label class="field">${av('b')} Person 2<input class="input" name="b" value="${esc(nameOf('b'))}" maxlength="24"></label><span></span></div>
        <button class="btn" type="submit">Save names</button>
      </form>
      <div class="sec"><h2>When Tandem opens</h2></div>
      <div class="chips" role="group" aria-label="Open on start">
        ${[['home', 'All lists'], ['important', 'Important'], ['next', 'Next dated list']].map(([v, t]) => `<button class="chip" data-act="setlaunch" data-v="${v}" aria-pressed="${launch === v}">${t}</button>`).join('')}
        ${doc.lists[launch] && !['important'].includes(launch) ? `<button class="chip" aria-pressed="true" data-act="setlaunch" data-v="${launch}">${esc(doc.lists[launch].title)}</button>` : ''}
      </div>
      <div class="sec"><h2>On your phone</h2></div>
      <p class="muted">${standalone ? 'Tandem is installed on this phone.' : ios ? 'In Safari, tap Share, then Add to Home Screen.' : 'In Chrome, open the menu and tap Install app or Add to Home screen.'} On Android, press and hold the icon for shortcuts to Important and the next dated list.</p>
      <div class="sec"><h2>This phone</h2></div>
      <div class="row" style="flex-wrap:wrap"><button class="btn ghost" data-act="lock">Lock</button><button class="btn ghost" data-act="forget">Forget this phone</button></div>`;
  }

  /* lock and setup */
  let setupTok = null, setupPeople = null;
  function lockView() {
    const vault = getJ('tandem:vault');
    if (vault && vault.length) return `<form class="lock" data-act="unlock">
        <div><h1>Tandem</h1><p class="muted">Enter your PIN.</p></div>
        <label class="visually-hidden" for="pin">PIN</label>
        <input class="input pin" id="pin" name="pin" type="password" inputmode="numeric" autocomplete="current-password" required minlength="4" maxlength="12" autofocus>
        <label class="row" style="font:700 var(--text-sm) var(--font-body)"><input type="checkbox" name="rem" checked> Stay unlocked on this phone for ${REMEMBER_DAYS} days</label>
        <button class="btn" type="submit">Unlock</button>
        <p class="err" id="err"></p>
        <button class="link" type="button" data-act="forget">Set this phone up again</button>
      </form>`;
    if (!setupTok) return `<form class="lock" data-act="setup1">
        <div><h1>Set up Tandem</h1><p class="muted">Paste the Tandem GitHub token once. It stays on this phone, locked with your PINs.</p></div>
        <label class="field">GitHub token<input class="input" name="tok" type="text" placeholder="github_pat_…" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>
        <button class="btn" type="submit">Continue</button>
        <p class="err" id="err"></p>
      </form>`;
    return `<form class="lock" data-act="setup2">
        <div><h1>Who uses this phone?</h1><p class="muted">Set a PIN for each person who will use Tandem here. The PIN tells Tandem who added or checked an item.</p></div>
        ${['a', 'b'].map(k => `<div class="person">
            <label class="field">Name<input class="input" name="n${k}" value="${esc((setupPeople && setupPeople[k] && setupPeople[k].name) || '')}" placeholder="${k === 'a' ? 'Your name' : 'Partner'}" maxlength="24" required></label>
            <label class="field">PIN<input class="input" name="p${k}" type="password" inputmode="numeric" minlength="4" maxlength="12" autocomplete="new-password"></label>
          </div>`).join('')}
        <p class="muted" style="font-size:var(--text-sm)">Leave a PIN empty if that person won't use this phone. PINs are never sent anywhere.</p>
        <label class="row" style="font:700 var(--text-sm) var(--font-body)"><input type="checkbox" name="rem" checked> Stay unlocked on this phone for ${REMEMBER_DAYS} days</label>
        <button class="btn" type="submit">Save and open</button>
        <p class="err" id="err"></p>
      </form>`;
  }
  function startSession(t, w, rem) {
    token = t; who = w; ss.setItem('tandem:token', t); ss.setItem('tandem:who', w);
    if (rem) setJ('tandem:device', { t, w, exp: now() + REMEMBER_DAYS * 864e5 });
    setupTok = null; setupPeople = null;
    const l = ls.getItem('tandem:launch');
    if (!location.hash || location.hash === '#/') { if (l === 'important') location.hash = '#/important'; else if (l === 'next') location.hash = '#/next'; else if (l && l !== 'home') location.hash = `#/list/${l}`; }
    render(); sync();
  }
  function lock() { token = null; who = null; ss.removeItem('tandem:token'); ss.removeItem('tandem:who'); ls.removeItem('tandem:device'); render(); }

  /* ---------- render ---------- */
  function render() {
    renderBar();
    if (!token) { $app.innerHTML = lockView(); const f = $app.querySelector('input'); if (f) setTimeout(() => f.focus(), 30); return; }
    const r = route();
    if (r.view !== 'list') ui.menu = false;
    const ae = document.activeElement, active = ae && ae.id, keep = ae && ae.tagName === 'INPUT' ? { v: ae.value, s: ae.selectionStart } : null;
    $app.innerHTML = r.view === 'list' ? listView(r.id) : r.view === 'shelf' ? shelf() : r.view === 'settings' ? settings() : home();
    if (active && keep) { const el = document.getElementById(active); if (el) { el.value = keep.v; el.focus(); try { el.setSelectionRange(keep.s, keep.s); } catch (e) {} } }
  }

  /* ---------- toast ---------- */
  let toastTimer;
  function toast(msg, undo) {
    clearTimeout(toastTimer);
    $toast.innerHTML = `<div class="toast">${esc(msg)}${undo ? '<button class="btn sm ghost" data-act="undo">Undo</button>' : ''}</div>`;
    const b = $toast.querySelector('[data-act="undo"]');
    if (b) b.onclick = () => { undo(); $toast.innerHTML = ''; };
    toastTimer = setTimeout(() => { $toast.innerHTML = ''; }, 5000);
  }

  /* ---------- events ---------- */
  $app.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b || b.tagName === 'FORM' || b.tagName === 'INPUT') return;
    const id = b.dataset.id, a = b.dataset.act;
    if (a === 'toggle') toggleItem(id);
    else if (a === 'del') deleteItem(id);
    else if (a === 'newlist') { ui.newList = !ui.newList; render(); if (ui.newList) $app.querySelector('[name="title"]').focus(); }
    else if (a === 'kind') { ui.newKind = b.dataset.kind; render(); }
    else if (a === 'menu') { ui.menu = !ui.menu; render(); }
    else if (a === 'rename') { const t = prompt('Rename list', doc.lists[id].title); if (t && t.trim()) setList(id, { title: t.trim().slice(0, 80) }); ui.menu = false; }
    else if (a === 'archive') { setList(id, { archived: true }); ui.menu = false; go('#/'); toast('Moved to the shelf', () => setList(id, { archived: false })); }
    else if (a === 'unarchive') { setList(id, { archived: false }); ui.menu = false; }
    else if (a === 'dellist') { ui.menu = false; deleteList(id); }
    else if (a === 'launch') { ls.setItem('tandem:launch', id); ui.menu = false; render(); toast('Tandem will open this list on this phone'); }
    else if (a === 'setlaunch') { ls.setItem('tandem:launch', b.dataset.v); render(); }
    else if (a === 'shelvedone') shelveDone(id);
    else if (a === 'again') { const it = doc.items[id]; const target = doc.lists[it.listId] && !doc.lists[it.listId].deleted && !doc.lists[it.listId].archived ? it.listId : 'important'; addItem(target, it.text); toast(`Added “${it.text}” to ${doc.lists[target].title}`); }
    else if (a === 'lock') lock();
    else if (a === 'forget') { if (confirm('Remove Tandem’s saved token and PINs from this phone? Your lists stay safe on GitHub.')) { ['tandem:vault', 'tandem:device', 'tandem:doc', 'tandem:meta'].forEach(k => ls.removeItem(k)); doc = blank(); meta = { sha: null, dirty: false }; lock(); } }
  });
  $app.addEventListener('change', e => {
    const el = e.target;
    if (el.dataset.act === 'redate' && el.value) setList(el.dataset.id, { date: el.value });
  });
  $app.addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, a = f.dataset.act, v = Object.fromEntries(new FormData(f)), err = f.querySelector('#err'), btn = f.querySelector('[type="submit"]');
    const fail = m => { if (err) err.textContent = m; if (btn) btn.disabled = false; };
    if (a === 'add') { addItem(f.dataset.list, v.text); const inp = document.getElementById('add-' + f.dataset.list); if (inp) { inp.value = ''; inp.focus(); } return; }
    if (a === 'create') { ui.newList = false; createList(v.title || '', ui.newKind, v.date); return; }
    if (a === 'names') { const t = now(); mutate(d => { d.people.a = { name: (v.a || 'Person 1').trim(), updated: t }; d.people.b = { name: (v.b || 'Person 2').trim(), updated: t }; }); toast('Names saved'); return; }
    btn.disabled = true;
    try {
      if (a === 'unlock') {
        btn.textContent = 'Unlocking…';
        const vault = getJ('tandem:vault') || [];
        const r = await Promise.any(vault.map(entry => open(entry, v.pin))).catch(() => null);
        if (!r) { btn.textContent = 'Unlock'; return fail('That PIN didn’t match.'); }
        startSession(r.t, r.w, !!v.rem);
      } else if (a === 'setup1') {
        btn.textContent = 'Checking…';
        const tok = v.tok.replace(/\s+/g, '');
        const r = await gh('', {}, tok);
        if (r.status === 401) { btn.textContent = 'Continue'; return fail('GitHub rejected that token. Check it is complete and not expired.'); }
        if (r.status === 404) { btn.textContent = 'Continue'; return fail(`That token can’t see ${OWNER}/${REPO}.`); }
        if (!r.ok) { btn.textContent = 'Continue'; return fail('GitHub said ' + r.status); }
        const remote = await getRemote(tok);
        if (remote) { doc = merge(remote.doc, doc); meta.sha = remote.sha; saveLocal(); }
        setupTok = tok; setupPeople = doc.people; render();
      } else if (a === 'setup2') {
        if (!v.pa && !v.pb) { btn.disabled = false; return fail('Set at least one PIN.'); }
        if (v.pa && v.pb && v.pa === v.pb) { btn.disabled = false; return fail('Use a different PIN for each person.'); }
        btn.textContent = 'Locking the token…';
        const entries = [];
        if (v.pa) entries.push(await seal(setupTok, v.pa, 'a'));
        if (v.pb) entries.push(await seal(setupTok, v.pb, 'b'));
        setJ('tandem:vault', entries);
        const t = now();
        for (const k of ['a', 'b']) { const n = (v['n' + k] || '').trim(); if (n && (!doc.people[k] || doc.people[k].name !== n)) { doc.people[k] = { name: n, updated: t }; meta.dirty = true; } }
        saveLocal();
        startSession(setupTok, v.pa ? 'a' : 'b', !!v.rem);
      }
    } catch (x) { fail(x.message); if (btn) btn.textContent = 'Try again'; }
  });

  /* ---------- start ---------- */
  if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  if (token) { const l = ls.getItem('tandem:launch'); if (!location.hash && l && l !== 'home') location.hash = l === 'important' ? '#/important' : l === 'next' ? '#/next' : `#/list/${l}`; }
  if (token && !getJ('tandem:doc')) $app.innerHTML = '<div class="skel"></div><div class="skel"></div><div class="skel"></div>';
  render();
  if (token) sync();
})();
