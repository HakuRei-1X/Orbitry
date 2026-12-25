'use strict';
// The Display panel: websites, pages your agents make, pictures, documents, code, folders and 3D models.
const Display = (() => {
  const EXT = { image: 'png jpg jpeg gif webp avif bmp ico svg', model: 'blend glb gltf stl obj ply 3mf fbx', pdf: 'pdf', video: 'mp4 webm mov m4v', audio: 'mp3 wav ogg m4a flac', html: 'html htm', md: 'md markdown' };
  const kindOf = name => { const e = extOf(name); for (const k in EXT) if (EXT[k].split(' ').includes(e)) return k; return null; };
  const extOf = name => (String(name).split(/[?#]/)[0].match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || '';
  const isUrl = s => /^(https?:|blob:|data:)/i.test(s), isWeb = s => /^https?:/i.test(s), isBlob = s => /^blob:/i.test(s);
  const parts = p => p.split(/[\\/]/).filter(Boolean), parentOf = p => p.replace(/[\\/][^\\/]+[\\/]?$/, '');
  const svg = d => '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const I = {
    web: svg('<circle cx="8" cy="8" r="5.6"/><path d="M2.4 8h11.2M8 2.4c3 3.4 3 7.8 0 11.2M8 2.4c-3 3.4-3 7.8 0 11.2"/>'),
    html: svg('<path d="M2 3h12v10H2zM2 6h12M4 4.5h.1M5.8 4.5h.1"/>'), image: svg('<path d="M2 3h12v10H2zM2 11l3.5-3.5L8 10l2-2 4 4"/><circle cx="10.6" cy="5.8" r=".9"/>'),
    model: svg('<path d="M8 1.8 13.5 5v6L8 14.2 2.5 11V5zM2.5 5 8 8.2 13.5 5M8 8.2v6"/>'), pdf: svg('<path d="M4 1.8h5.5L13 5.3v8.9H4zM9.5 1.8v3.5H13M6 8.5h5M6 11h3.5"/>'),
    video: svg('<path d="M2 3h12v10H2zM6.7 5.8v4.4L10.3 8z"/>'), audio: svg('<path d="M6 12V3.5l7-1.3v8.3"/><circle cx="4.3" cy="12" r="1.7"/><circle cx="11.3" cy="10.5" r="1.7"/>'),
    md: svg('<path d="M3 4h10M3 7h10M3 10h7M3 13h4"/>'), file: svg('<path d="M4 1.8h5.5L13 5.3v8.9H4zM9.5 1.8v3.5H13"/>'), dir: svg('<path d="M1.8 3.5h4.4l1.5 1.8h6.5v7.7H1.8z"/>'),
    back: svg('<path d="M10 3 5 8l5 5"/>'), fwd: svg('<path d="m6 3 5 5-5 5"/>'), reload: svg('<path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.3v2.8h-2.8"/>'), up: svg('<path d="M8 13V3.5M4 7.3 8 3.3l4 4"/>'),
    plus: svg('<path d="M8 3v10M3 8h10"/>'), minus: svg('<path d="M3 8h10"/>'), x: svg('<path d="m4.5 4.5 7 7M11.5 4.5l-7 7"/>'), more: svg('<path d="M3.5 8h.1M8 8h.1M12.5 8h.1" stroke-width="2"/>'), wide: svg('<path d="M9.5 2.5h4v4M13.5 2.5l-4.5 4.5M6.5 13.5h-4v-4M2.5 13.5 7 9"/>')
  };
  const pane = $('#pane-display');
  pane.innerHTML = '<div class="dsTabs"><div id="dtabs" role="tablist" aria-label="Open in Display"></div><button type="button" class="dsBtn" id="dnew" title="New tab" aria-label="New tab">' + I.plus + '</button></div>' +
    '<div class="dsBar"><button type="button" class="dsBtn" id="dback" title="Back" aria-label="Back">' + I.back + '</button><button type="button" class="dsBtn" id="dfwd" title="Forward" aria-label="Forward">' + I.fwd + '</button><button type="button" class="dsBtn" id="dreload" title="Reload" aria-label="Reload">' + I.reload + '</button>' +
    '<label class="dsAddr"><span id="dkind" aria-hidden="true"></span><input id="daddr" writingsuggestions="false" data-gramm="false" spellcheck="false" autocomplete="off" aria-label="Search, web address or file path" placeholder="Search Brave or enter a URL"></label>' +
    '<button type="button" id="dadd" class="dsAdd" title="Point at something, draw or write on the page, then add it to your message (Ctrl+Shift+S)">' + I.plus + '<span>Add to chat</span></button><button type="button" class="dsBtn" id="dmore" aria-haspopup="menu" title="More" aria-label="More">' + I.more + '</button><button type="button" class="dsBtn" id="dwide" title="Fill the window" aria-label="Fill the window">' + I.wide + '</button><input type="file" id="dpick" hidden></div>' +
    '<div class="dview" id="dview"></div><div class="dsFoot" id="dfoot" hidden></div>';
  const dv = $('#dview'), foot = $('#dfoot'), addr = $('#daddr'), add = $('#dadd');

  // ---------- tabs ----------
  const read = (k, d) => { try { return JSON.parse(localStorage[k] || 'null') || d; } catch { return d; } };
  let tabs = read('dispTabs', []).filter(t => t?.src && !isBlob(t.src)), cur = localStorage.dispCur || null, dead = null, draw = 0;
  const current = () => tabs.find(t => t.id === cur);
  const save = () => { localStorage.dispTabs = JSON.stringify(tabs.filter(t => !isBlob(t.src)).map(t => ({ id: t.id, src: t.src, name: t.name, code: t.code, hist: t.hist.slice(-30), hi: t.hi }))); localStorage.dispCur = cur || ''; };
  const titleOf = (src, name) => name || (isUrl(src) ? (() => { try { return new URL(src).host.replace(/^www\./, '') || src; } catch { return src; } })() : parts(src).pop() || src);
  const typeOf = t => isWeb(t.src) && !kindOf(t.src) ? 'web' : kindOf(t.name || t.src) || (t.dir ? 'dir' : 'file');
  function normalize(t) { t = t.trim().replace(/^"|"$/g, ''); if (/^[a-z]+:\/\//i.test(t) || /^(blob|data):/i.test(t)) return t; if (/^[A-Za-z]:[\\/]|^\\\\/.test(t)) return t; if (/^localhost(:\d+)?|^127\.|^[\w-]+(\.[\w-]+)+(:\d+)?(\/|$)/.test(t)) return (/^(localhost|127\.)/.test(t) ? 'http://' : 'https://') + t; return t; }
  function releaseFiles(urls) { for (const url of new Set(urls)) if (isBlob(url) && !tabs.some(t => t.hist.includes(url))) URL.revokeObjectURL(url); }
  const same = (a, b) => a.replace(/\\/g, '/').replace(/\/$/, '').toLowerCase() === b.replace(/\\/g, '/').replace(/\/$/, '').toLowerCase();
  function open(target, opts = {}) {
    const src = normalize(String(target)); if (!src) return;
    let t = opts.newTab === false ? current() : null; const had = !t && !isWeb(src) && tabs.find(x => same(x.src, src));
    if (had) t = had; // A file that is already open is shown again, not opened twice.
    else if (!t) { t = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), src, name: opts.name, hist: [src], hi: 0 }; tabs.push(t); }
    else { const dropped = t.hist.splice(t.hi + 1); t.hist.push(src); if (t.hist.length > 30) dropped.push(...t.hist.splice(0, t.hist.length - 30)); releaseFiles(dropped); t.hi = t.hist.length - 1; t.src = src; t.name = opts.name; t.dir = t.code = false; }
    cur = t.id; save();
    if (!isBlob(src)) localStorage.dispRecent = JSON.stringify([src, ...read('dispRecent', []).filter(x => !same(x, src))].slice(0, 12));
    if (opts.focus && tab !== 'display') { if (opts.fromAgent) $('#dispbadge').hidden = false; else { window.orbitryTabs?.showPanel(); return $('[data-tab="display"]').click(); } }
    else if (opts.focus && !opts.fromAgent) window.orbitryTabs?.showPanel();
    render();
  }
  function close(ids) {
    const at = tabs.findIndex(t => t.id === cur), gone = tabs.filter(t => ids.includes(t.id)); if (!gone.length) return;
    tabs = tabs.filter(t => !ids.includes(t.id)); releaseFiles(gone.flatMap(t => t.hist));
    for (const id of ids) hostPage('drop', { id });
    if (ids.includes(cur)) { lastPage = ''; cur = (tabs[at] || tabs[tabs.length - 1])?.id || null; save(); render(); } else { save(); renderTabs(); }
  }
  function pickTab(id) { if (id === cur) return; cur = id; save(); render(); }
  function renderTabs() {
    const names = tabs.map(t => titleOf(t.src, t.name));
    $('#dtabs').innerHTML = tabs.map((t, i) => {
      const twin = !isUrl(t.src) && names.indexOf(names[i]) !== names.lastIndexOf(names[i]) ? parts(t.src).at(-2) || '' : '';
      return `<div class="dsTab" role="tab" tabindex="${t.id === cur ? 0 : -1}" aria-selected="${t.id === cur}" data-id="${t.id}" title="${esc(t.src)}">${I[typeOf(t)]}<span>${esc(names[i])}${twin ? `<small>${esc(twin)}</small>` : ''}</span><button type="button" class="dsX" tabindex="-1" aria-label="Close ${esc(names[i])}">${I.x}</button></div>`;
    }).join('');
    $('.dsTab[aria-selected=true]', pane)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  const strip = $('#dtabs'), tabAt = e => e.target.closest('.dsTab')?.dataset.id;
  strip.onclick = e => { const id = tabAt(e); if (id) e.target.closest('.dsX') ? close([id]) : pickTab(id); };
  strip.onauxclick = e => { if (e.button === 1 && tabAt(e)) { e.preventDefault(); close([tabAt(e)]); } };
  strip.onmousedown = e => { if (e.button === 1) e.preventDefault(); };
  strip.addEventListener('wheel', e => { if (!e.deltaX && strip.scrollWidth > strip.clientWidth) { e.preventDefault(); strip.scrollLeft += e.deltaY; } }, { passive: false });
  strip.onkeydown = e => {
    const id = tabAt(e), i = tabs.findIndex(t => t.id === id); if (i < 0) return;
    if (e.key === 'Delete') close([id]); else if (e.key === 'Enter' || e.key === ' ') pickTab(id);
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { pickTab(tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length].id); $('.dsTab[aria-selected=true]', strip)?.focus(); } else return;
    e.preventDefault();
  };
  strip.oncontextmenu = e => {
    const id = tabAt(e); if (!id) return; e.preventDefault(); const t = tabs.find(x => x.id === id), i = tabs.indexOf(t);
    menu(e.clientX, e.clientY, [['Close', () => close([id])], tabs.length > 1 && ['Close the others', () => { pickTab(id); close(tabs.filter(x => x.id !== id).map(x => x.id)); }], i < tabs.length - 1 && ['Close tabs to the right', () => close(tabs.slice(i + 1).map(x => x.id))], ['Close all', () => close(tabs.map(x => x.id))], !isBlob(t.src) && ['Copy ' + (isUrl(t.src) ? 'address' : 'path'), () => copy(t.src)]]);
  };
  $('#dnew').onclick = () => { cur = null; save(); render(); addr.focus(); };

  // ---------- menu ----------
  let menuEl = null;
  function shutMenu(back) { if (!menuEl) return; const from = menuEl.from; menuEl.remove(); menuEl = null; if (back) from?.focus(); }
  function menu(x, y, items, from) {
    shutMenu(); const m = document.createElement('div'); m.className = 'dsMenu'; m.setAttribute('role', 'menu'); m.from = from; menuEl = m;
    for (const it of items.filter(Boolean)) { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.textContent = it[0]; b.disabled = it[2] === false; b.onclick = () => { shutMenu(); it[1](); }; m.append(b); }
    m.onkeydown = e => { const all = $$('button:not(:disabled)', m), i = all.indexOf(document.activeElement); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length].focus(); } if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); shutMenu(true); } };
    document.body.append(m); m.style.left = Math.max(8, Math.min(x, innerWidth - m.offsetWidth - 8)) + 'px'; m.style.top = Math.max(8, Math.min(y, innerHeight - m.offsetHeight - 8)) + 'px';
    $('button:not(:disabled)', m)?.focus({ preventScroll: true });
  }
  document.addEventListener('pointerdown', e => { if (menuEl && !menuEl.contains(e.target) && !(menuEl.from && menuEl.from.contains(e.target))) shutMenu(); }, true);
  addEventListener('blur', () => shutMenu()); addEventListener('resize', () => shutMenu());
  const copy = async s => { try { await navigator.clipboard.writeText(s); toast('Copied'); } catch { toast('Could not copy.'); } };
  async function outside() {
    const t = current(); if (!t || isBlob(t.src)) return;
    try { const r = await (await post('/openext', { target: activeUrl || t.src, browser: window.externalBrowser() })).json(); if (!r.ok) toast(r.error || 'Could not open it.'); } catch { toast('Could not open it.'); }
  }
  $('#dmore').onclick = e => {
    if (menuEl) return shutMenu(true); const b = e.currentTarget, r = b.getBoundingClientRect(), t = current(), web = t && isWeb(t.src), local = t && !isUrl(t.src);
    menu(r.right - 230, r.bottom + 6, [['Open a file from this PC…', () => $('#dpick').click()], ['Open the project folder', () => open(home())],
      web && ['Open in ' + (window.externalBrowser?.() || 'your browser'), outside], local && [t.dir ? 'Open in Explorer' : 'Open with its own app', outside], local && !t.dir && ['Show its folder', () => open(parentOf(t.src))],
      t && !isBlob(t.src) && ['Copy ' + (web ? 'address' : 'path'), () => copy(activeUrl || t.src)], native && ['Find in page', openFind, ready], native && ['Add 3 pictures, a moment apart', () => capture(true), ready], ['Browser settings', () => window.showProfile('browser')]], b);
  };
  // Play, place and sound for a video or a recording.
  function controls(el) {
    const bar = document.createElement('div'); bar.className = 'dsPlay';
    bar.innerHTML = '<button type="button" class="dsGo"></button><input type="range" min="0" max="1000" value="0" aria-label="Position"><output>0:00</output><button type="button" class="dsMute"></button><input type="range" class="dsVol" min="0" max="100" aria-label="Volume">';
    const [go, pos, time, mute, vol] = bar.children, svg = d => '<svg viewBox="0 0 16 16" aria-hidden="true">' + d + '</svg>';
    const clock = s => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }; let held = false;
    const paint = () => {
      go.innerHTML = svg(el.paused ? '<path d="M4.500 2.500v11l9-5.500z"/>' : '<path d="M4 2.500h3v11H4zM9 2.500h3v11H9z"/>'); go.setAttribute('aria-label', el.paused ? 'Play' : 'Pause');
      const off = el.muted || !el.volume; mute.innerHTML = svg('<path d="M2 6v4h2.500L8 13V3L4.500 6z"/>' + (off ? '<path class="ln" d="m10.500 6 4 4m0-4-4 4"/>' : '<path class="ln" d="M10.500 5.500a3.500 3.500 0 0 1 0 5M12.500 3.500a6.300 6.300 0 0 1 0 9"/>')); mute.setAttribute('aria-label', off ? 'Sound on' : 'Sound off');
      vol.value = el.muted ? 0 : Math.round(el.volume * 100); const all = Number.isFinite(el.duration) ? el.duration : 0; pos.disabled = !all; if (!held) pos.value = all ? el.currentTime / all * 1000 : 0; time.textContent = clock(el.currentTime) + (all ? ' / ' + clock(all) : '');
    };
    const flip = () => el.paused ? el.play().catch(() => {}) : el.pause(); go.onclick = flip; if (el.tagName === 'VIDEO') el.onclick = flip;
    pos.oninput = () => { held = true; if (Number.isFinite(el.duration)) el.currentTime = pos.value / 1000 * el.duration; }; pos.onchange = () => { held = false; paint(); };
    mute.onclick = () => { el.muted = !el.muted; if (!el.muted && !el.volume) el.volume = .5; }; vol.oninput = () => { el.volume = vol.value / 100; el.muted = !+vol.value; };
    for (const n of ['play', 'pause', 'timeupdate', 'volumechange', 'loadedmetadata', 'ended']) el.addEventListener(n, paint); el.after(bar); paint();
  }
  const home = () => window.orbitryTabs?.cwd || S.agents.codex?.cwd || S.root;

  // ---------- websites (a native page above the board) and pictures of them ----------
  let native = null, activeUrl = '', ready = false, taking = null, pendingResize = 0, grab = null;
  // The same place or the same "hide" is not sent twice: the app would lay out the page again each time.
  let lastPage = '';
  const hostPage = (op, args = {}) => { if (!HOST) return; const s = JSON.stringify({ op, ...args }); if (op === 'view' || op === 'hide') { if (s === lastPage) return; lastPage = s; } winCmd('display:' + s); };
  const updateShots = () => { add.disabled = !!taking || !(native ? ready : grab); };
  const added = ok => ok && toast('Added to your message');
  add.onclick = async () => {
    if (add.disabled) return; if (native) return capture(false); const t = current(), what = grab; if (!what || !t) return;
    add.disabled = true;
    try { const pic = what === 'file' ? null : await what(); added(await window.orbitryTabs.attach(pic ? { pics: [pic] } : { files: [t.src] })); }
    catch (e) { toast('Could not add this: ' + (e.message || e)); } updateShots();
  };
  // Any picture source, as a JPEG no larger than 2000 pixels.
  function jpeg(src, w, h) { const k = Math.min(1, 2000 / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .92); }
  function capture(motion) {
    if (!native || !ready || taking) return;
    taking = { agent: 'claude', id: native.id }; updateShots(); const shot = taking; // The app wants a name here; the picture goes to the chat either way.
    hostPage('capture', { ...shot, motion });
    setTimeout(() => { if (taking === shot && !shot.overlay) { endShot(); toast('The page did not answer. Try again.'); } }, 10000);
  }
  function endShot(frames){
    if(!taking)return;
    const {overlay}=taking;
    taking=null;overlay?.remove();pane.classList.remove('cropping');updateShots();schedule();
    if(!frames)return;
    window.orbitryTabs.attach({pics:frames}).then(added);
  }
  // The page stands still as a picture: point at parts of it, draw, write, or cut a piece out. Then it goes to the chat.
  const MARK = '#ff4d3d', TOOLS = [
    ['pick', 'Select', 'Click something to mark it, or drag to cut out a part', '<path d="m3 2.500 10.500 4.200-4.600 1.700-1.700 4.600z"/>'],
    ['pen', 'Draw', 'Draw', '<path d="M3 13l.7-3L10.800 2.900a1.200 1.200 0 0 1 1.700 0l.6.6a1.200 1.200 0 0 1 0 1.700L6 12.300z"/>'],
    ['box', 'Box', 'Box', '<path d="M2.800 3.500h10.400v9H2.800z"/>'],
    ['text', 'Text', 'Text', '<path d="M3 3.500h10M8 3.500v9.500"/>']];
  function selectArea(frames, found) {
    const shot = taking, ov = document.createElement('div'); shot.overlay = ov; ov.className = 'shotSel'; ov.tabIndex = 0;
    ov.setAttribute('aria-label', 'Picture of the page. Enter adds it to your message. Escape cancels.');
    ov.innerHTML = '<img alt=""><canvas></canvas><div class="hit" hidden></div><div class="band" hidden></div><div class="markBar" role="toolbar" aria-label="Mark the picture">' +
      TOOLS.map(([id, name, tip, d]) => '<button type="button" data-tool="' + id + '" aria-label="' + name + '" title="' + tip + '">' + svg(d) + '</button>').join('') +
      '<button type="button" data-do="undo" aria-label="Undo" title="Undo" disabled>' + svg('<path d="M5.500 3 2.500 6l3 3M3 6h6.500a3.500 3.500 0 0 1 0 7H6"/>') + '</button><i></i><button type="button" data-do="close" aria-label="Cancel" title="Cancel">' + I.x + '</button><button type="button" class="go" data-do="add">Add</button></div>';
    const img = $('img', ov), cv = $('canvas', ov), band = $('.band', ov), hit = $('.hit', ov), bar = $('.markBar', ov), marks = []; img.src = frames[0];
    // What the site calls its parts is only text here. Anything else it might send is dropped.
    const word = (s, n) => typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f<>"`]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '';
    const things = (Array.isArray(found) ? found : []).filter(t => Array.isArray(t) && t.slice(0, 4).every(Number.isFinite)).slice(0, 1500).map(t => ({ r: t.slice(0, 4), tag: word(t[4], 20), id: word(t[5], 40), cls: word(t[6], 50), text: word(t[7], 60) }));
    let tool = 'pick', start = null, live = null, writing = null;
    hostPage('hide'); dv.append(ov); pane.classList.add('cropping'); ov.focus({ preventScroll: true });
    const size = () => { const b = ov.getBoundingClientRect(); return [b.width, b.height, b]; };
    // Marks keep places as parts of the whole, so they fit the screen and the full-size picture alike.
    function draw(x, W, H, k) {
      x.lineJoin = x.lineCap = 'round'; let n = 0;
      const line = go => { x.strokeStyle = '#ffffffd9'; x.lineWidth = 5.5 * k; go(); x.stroke(); x.strokeStyle = MARK; x.lineWidth = 3 * k; go(); x.stroke(); };
      for (const m of live ? [...marks, live] : marks) {
        if (m.t === 'pen') line(() => { x.beginPath(); m.p.forEach(([a, b], i) => i ? x.lineTo(a * W, b * H) : x.moveTo(a * W, b * H)); if (m.p.length < 2) x.lineTo(m.p[0][0] * W + .1, m.p[0][1] * H); });
        else if (m.t === 'text') { x.font = '600 ' + 18 * k + 'px "Segoe UI",sans-serif'; x.textBaseline = 'top'; m.s.split('\n').forEach((s, i) => { const y = m.y * H + i * 24 * k; x.strokeStyle = '#fffffff2'; x.lineWidth = 5 * k; x.strokeText(s, m.x * W, y); x.fillStyle = MARK; x.fillText(s, m.x * W, y); }); }
        else {
          const [a, b, w, h] = [m.r[0] * W, m.r[1] * H, m.r[2] * W, m.r[3] * H]; line(() => { x.beginPath(); x.rect(a, b, w, h); });
          if (m.t === 'pick') { const d = 20 * k, l = Math.max(0, Math.min(W - d, a - d / 2)), t = Math.max(0, Math.min(H - d, b - d / 2)); x.fillStyle = MARK; x.fillRect(l, t, d, d); x.fillStyle = '#fff'; x.font = '700 ' + 13 * k + 'px "Segoe UI",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(++n, l + d / 2, t + d / 2 + k * .5); x.textAlign = 'left'; }
        }
      }
    }
    const paint = () => { const [w, h] = size(), d = devicePixelRatio || 1; if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); } const x = cv.getContext('2d'); x.clearRect(0, 0, cv.width, cv.height); draw(x, cv.width, cv.height, d); $('[data-do=undo]', bar).disabled = !marks.length; };
    const use = id => { done(); tool = id; hit.hidden = true; ov.dataset.tool = id; for (const b of $$('[data-tool]', bar)) b.setAttribute('aria-pressed', String(b.dataset.tool === id)); };
    async function finish(cut) {
      done(); const [w] = size();
      try {
        const pics = await Promise.all(frames.map(async src => {
          const im = new Image(); im.src = src; await im.decode(); const W = im.naturalWidth, H = im.naturalHeight, c = document.createElement('canvas'), r = cut || [0, 0, 1, 1];
          if (!marks.length && !cut) return src;
          c.width = Math.max(1, Math.round(r[2] * W)); c.height = Math.max(1, Math.round(r[3] * H)); const x = c.getContext('2d'); x.translate(-r[0] * W, -r[1] * H); x.drawImage(im, 0, 0); draw(x, W, H, W / w); return c.toDataURL('image/jpeg', .92);
        }));
        if (taking !== shot) return;
        // What was clicked, by number, is written into your message where you can still change it.
        const list = marks.filter(m => m.t === 'pick').map((m, i) => (i + 1) + '. ' + m.name + (m.note ? ': ' + m.note : ''));
        if (list.length) { const box = window.orbitryTabs.box, where = /^https?:/i.test(activeUrl) ? activeUrl.split(/[?#]/)[0].slice(0, 200) : ''; box.value = (box.value.trim() ? box.value.trimEnd() + '\n\n' : '') + (where ? 'On ' + where + '\n' : '') + list.join('\n'); box.dispatchEvent(new Event('input', { bubbles: true })); }
        endShot(pics); if (list.length) window.orbitryTabs.box.focus();
      } catch { if (taking === shot) { endShot(); toast('The picture could not be made.'); } }
    }
    // A small field on the picture: a note for a clicked part, or text to write on it.
    function done() { writing?.(); }
    function write(x, y, hint, then) {
      const f = document.createElement('input'), [w, h] = size(); f.className = 'markNote'; f.placeholder = hint; f.maxLength = 300; f.spellcheck = false; ov.append(f);
      f.style.left = Math.max(6, Math.min(w - f.offsetWidth - 6, x)) + 'px'; f.style.top = Math.max(6, Math.min(h - f.offsetHeight - 6, y)) + 'px'; f.focus({ preventScroll: true });
      let over = false; writing = keep => { if (over) return; over = true; writing = null; const s = f.value.trim(); f.remove(); then(keep === false ? '' : s); paint(); if (taking === shot) ov.focus({ preventScroll: true }); };
      f.onkeydown = e => { e.stopPropagation(); if (e.isComposing) return; if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); writing?.(e.key === 'Enter'); } };
      f.onpointerdown = e => e.stopPropagation(); f.onblur = () => writing?.();
    }
    const thingAt = (x, y) => { let best = null, least = 9; for (const t of things) { const [a, b, w, h] = t.r; if (x >= a && x <= a + w && y >= b && y <= b + h && w * h <= least) { best = t; least = w * h; } } return best; };
    const nameOf = t => t.tag + (t.id ? '#' + t.id : t.cls ? '.' + t.cls : '') + (t.text ? ' “' + t.text + '”' : '');
    const inside = r => { const a = Math.max(0, r[0]), b = Math.max(0, r[1]); return [a, b, Math.min(1, r[0] + r[2]) - a, Math.min(1, r[1] + r[3]) - b]; };
    const place = (el, r) => { el.hidden = false; ['left', 'top', 'width', 'height'].forEach((k, i) => el.style[k] = r[i] * 100 + '%'); };
    const point = e => { const [w, h, b] = size(); return [Math.max(0, Math.min(1, (e.clientX - b.left) / w)), Math.max(0, Math.min(1, (e.clientY - b.top) / h))]; };
    const span = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])], big = r => { const [w, h] = size(); return r[2] * w >= 8 && r[3] * h >= 8; };
    ov.onpointerdown = e => {
      if (e.button !== 0 || !e.isPrimary || e.target.closest('.markBar')) return; e.preventDefault();
      if (writing) return done(); const p = point(e);
      if (tool === 'text') { const [w, h] = size(); return write(p[0] * w, p[1] * h, 'Text', s => { if (s) marks.push({ t: 'text', x: p[0], y: p[1], s }); }); }
      start = p; ov.setPointerCapture(e.pointerId); if (tool === 'pen') { live = { t: 'pen', p: [p] }; paint(); }
    };
    ov.onpointermove = e => {
      if (!e.isPrimary) return; const p = point(e);
      if (!start) { if (tool !== 'pick' || writing) return; const t = e.target.closest('.markBar') ? null : thingAt(...p); if (t) place(hit, inside(t.r)); else hit.hidden = true; return; }
      if (tool === 'pen') { for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) live.p.push(point(q)); return paint(); }
      const r = span(start, p); if (tool === 'box') { live = { t: 'box', r }; return paint(); }
      if (big(r)) { hit.hidden = true; place(band, r); } else band.hidden = true;
    };
    ov.onpointercancel = () => { start = live = null; band.hidden = true; paint(); };
    ov.onpointerup = e => {
      if (!start || !e.isPrimary) return; const p = point(e), r = span(start, p), was = live; start = live = null; band.hidden = true;
      if (tool === 'pen') { if (was) marks.push(was); return paint(); }
      if (tool === 'box') { if (big(r)) marks.push({ t: 'box', r }); return paint(); }
      if (big(r)) return finish(r);
      const t = thingAt(...p); if (!t) return; const m = { t: 'pick', r: inside(t.r), name: nameOf(t), note: '' }; marks.push(m); hit.hidden = true; paint();
      const [w, h] = size(); write(m.r[0] * w, (m.r[1] + m.r[3]) * h + 8, 'Note (optional)', s => { m.note = s; });
    };
    ov.onpointerleave = () => { hit.hidden = true; };
    bar.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.tool) { use(b.dataset.tool); return ov.focus({ preventScroll: true }); } const a = b.dataset.do; if (a === 'close') endShot(); else if (a === 'add') finish(); else { done(); marks.pop(); paint(); } };
    ov.onkeydown = e => {
      if (e.target !== ov || e.isComposing) return; if (e.key === 'Enter' && !e.repeat) { e.preventDefault(); return finish(); }
      if (e.ctrlKey && e.key.toLowerCase() === 'z') { e.preventDefault(); marks.pop(); return paint(); }
    };
    new ResizeObserver(() => ov.isConnected && paint()).observe(ov); use('pick'); paint();
  }

  // ---------- find in page ----------
  const findBar = document.createElement('div'); findBar.className = 'dsFind'; findBar.hidden = true;
  findBar.innerHTML = '<input spellcheck="false" autocomplete="off" aria-label="Find in page" placeholder="Find in page"><output></output><button type="button" class="dsBtn" data-way="back" title="Previous" aria-label="Previous">' + svg('<path d="m4 10 4-4 4 4"/>') + '</button><button type="button" class="dsBtn" data-way="next" title="Next" aria-label="Next">' + svg('<path d="m4 6 4 4 4-4"/>') + '</button><button type="button" class="dsBtn" data-way="close" title="Close" aria-label="Close">' + I.x + '</button>';
  dv.before(findBar); const findIn = $('input', findBar), findOut = $('output', findBar); let findWait = 0;
  const seek = way => hostPage('find', { id: native?.id, text: findIn.value, way: way || 'new' });
  function openFind() { if (!native || !ready || taking) return; findBar.hidden = false; findIn.focus(); findIn.select(); if (findIn.value) seek(); }
  function closeFind() { clearTimeout(findWait); if (findBar.hidden) return; findBar.hidden = true; findOut.textContent = ''; hostPage('find', { text: '' }); }
  findIn.oninput = () => { clearTimeout(findWait); findWait = setTimeout(seek, 150); };
  findIn.onkeydown = e => { if (e.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); seek(e.shiftKey ? 'back' : 'next'); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFind(); } };
  findBar.onclick = e => { const w = e.target.closest('button')?.dataset.way; if (w === 'close') closeFind(); else if (w && findIn.value) seek(w); };
  pane.addEventListener('keydown', e => { if (e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'f' && native) { e.preventDefault(); openFind(); } });
  addEventListener('keydown', e => { if (e.ctrlKey && e.shiftKey && !e.altKey && e.key.toLowerCase() === 's' && tab === 'display' && native) { e.preventDefault(); if (!e.repeat) capture(false); } });
  pane.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&taking){e.preventDefault();endShot()}
  });
  function position() {
    pendingResize = 0;
    const box = dv.getBoundingClientRect(), visible = tab === 'display' && dv.getClientRects().length > 0;
    if (taking && (!visible || !box.width || !box.height || document.hidden)) endShot();
    if (taking?.overlay) return;
    if (!native || !visible || box.width < 40 || box.height < 40 || document.hidden || document.querySelector('dialog[open], .fullPage, #pop:not([hidden]),.pickMenu,.cmenu,.dsMenu,.pgMenu')) return hostPage('hide');
    hostPage('view', { id: native.id, url: native.src, x: box.left, y: box.top, width: box.width, height: box.height, scale: devicePixelRatio });
  }
  function schedule() { if (!pendingResize) pendingResize = requestAnimationFrame(position); }
  new ResizeObserver(schedule).observe(dv);
  new MutationObserver(schedule).observe($('#pop'), { attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(schedule).observe(document.body, { childList: true });
  new MutationObserver(schedule).observe(document.body, { attributes: true, subtree: true, attributeFilter: ['open'] });
  addEventListener('resize', schedule); document.addEventListener('visibilitychange', schedule);
  if (HOST) window.chrome.webview.addEventListener('message', e => {
    const d = e.data;
    if (d.type === 'pageGone') { lastPage = ''; return render(); }
    if (d.type === 'openSite') return open(d.url, { focus: true });
    if (d.type === 'pageError') { endShot(); toast(d.error); return; }
    if (!native || d.id !== native.id) return;
    if (d.type === 'pageReady') {
      activeUrl = d.url; ready = true; clearTimeout(slowNote); pane.classList.remove('dsLoading'); msg(dv, ''); showAddr();
      native.hasBack = d.back; native.hasForward = d.forward; paintNav();
    }
    if (d.type === 'pageFind') return openFind();
    if (d.type === 'pageMark') return capture(false);
    if (d.type === 'pageFound') { findOut.textContent = findBar.hidden || !findIn.value ? '' : d.of > 0 ? Math.max(1, d.at) + ' / ' + d.of : 'Nothing found'; return; }
    if (d.type === 'pageLoading') { closeFind(); ready = false; pane.classList.add('dsLoading'); endShot(); }
    if (d.type === 'capture' && taking?.agent === d.agent && taking.id === d.id && !taking.overlay) { if (tab === 'display' && dv.clientWidth && dv.clientHeight) selectArea(d.frames, d.things); else endShot(); }
    updateShots();
  });

  // ---------- address box ----------
  const full = () => { const t = current(); return t ? activeUrl || (isBlob(t.src) ? t.name || 'File' : t.src) : ''; };
  function showAddr() {
    if (document.activeElement === addr) return; const s = full(), t = current();
    addr.value = !s || t && isBlob(t.src) ? s : isUrl(s) ? s.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') : [parts(s).at(-1), parts(s).at(-2)].filter(Boolean).join('  ·  ');
    addr.title = s; $('#dkind').innerHTML = t ? I[typeOf(t)] : I.web;
  }
  addr.onfocus = () => { addr.value = full(); addr.select(); }; addr.onblur = showAddr;
  addr.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return addr.blur(); }
    if (e.key !== 'Enter' || e.isComposing) return; const text = addr.value.trim(); if (!text) return;
    const value = normalize(text), known = /^https?:\/\//i.test(value) || /^[a-z]:[\\/]|^\\\\/i.test(value); addr.blur();
    known ? open(value, { newTab: !current() }) : open(window.searchAddress(text), { newTab: !current() || window.newSearchTab() });
  });
  function paintNav() { const t = current(); $('#dback').disabled = !t || !t.hasBack && t.hi <= 0; $('#dfwd').disabled = !t || !t.hasForward && t.hi >= t.hist.length - 1; $('#dreload').disabled = !t; }
  function step(n) { const t = current(); if (!t || !t.hist[t.hi + n]) return; t.hi += n; t.src = t.hist[t.hi]; t.name = undefined; t.dir = t.code = false; save(); render(); }
  $('#dback').onclick = () => native?.hasBack ? hostPage('back') : step(-1);
  $('#dfwd').onclick = () => native?.hasForward ? hostPage('forward') : step(1);
  $('#dreload').onclick = () => native ? hostPage('refresh') : render();
  $('#dwide').onclick = () => window.orbitryDockFull?.();
  const openBlob = f => open(URL.createObjectURL(f), { name: f.name, focus: true });
  $('#dpick').onchange = e => { const f = e.target.files[0]; if (f) openBlob(f); e.target.value = ''; };
  dv.addEventListener('dragover', e => { e.preventDefault(); dv.classList.add('drop'); });
  dv.addEventListener('dragleave', () => dv.classList.remove('drop'));
  dv.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); dv.classList.remove('drop'); const f = e.dataTransfer.files[0]; if (f) openBlob(f); else { const u = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text'); if (u) open(u); } });

  // ---------- what is shown ----------
  const bytes = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
  function footer(info, btns = []) {
    foot.hidden = !info && !btns.length; foot.innerHTML = '<span class="dsInfo"></span>'; $('.dsInfo', foot).textContent = info || '';
    for (const [label, fn, o = {}] of btns.filter(Boolean)) { const b = document.createElement('button'); b.type = 'button'; if (o.icon) { b.innerHTML = o.icon; b.setAttribute('aria-label', label); } else b.textContent = label; b.title = o.title || label; if (o.on != null) b.setAttribute('aria-pressed', o.on); if (o.id) b.dataset.f = o.id; b.onclick = () => fn(b); foot.append(b); }
  }
  const msg = (v, text, btn, fn) => { v.innerHTML = '<div class="dmsg"><p></p></div>'; $('p', v).textContent = text; if (btn) { const b = document.createElement('button'); b.type = 'button'; b.className = 'dsAdd'; b.textContent = btn; b.onclick = fn; $('.dmsg', v).append(b); } };
  let slowNote = 0;
  function dispose() { const f = dead; dead = null; try { f?.(); } catch {} }
  async function render(keep) {
    const id = ++draw, live = () => id === draw, v = dv, top = keep ? (v.firstElementChild?.scrollTop || v.scrollTop) : 0;
    renderTabs(); dispose(); endShot(); closeFind(); native = null; ready = false; activeUrl = ''; grab = null; clearTimeout(slowNote); pane.classList.remove('dsLoading');
    const t = current(); if (!t || !isWeb(t.src) || !HOST) hostPage('hide'); footer(); showAddr(); paintNav(); updateShots(); watch.stamp = null;
    if (!t) return start(v);
    if (!isUrl(t.src) && !FILE_BASE) return msg(v, 'Connecting…');
    const src = t.src, url = isUrl(src) ? src : fileSrc(src), kind = kindOf(t.name || src);
    if (isWeb(src) && HOST) { native = t; lastPage = ''; msg(v, ''); slowNote = setTimeout(() => { if (live() && !ready) { pane.classList.add('dsLoading'); msg(v, 'Opening ' + titleOf(src) + '…'); } }, 150); return position(); }
    if (isWeb(src) && !kind) { v.innerHTML = '<iframe referrerpolicy="no-referrer"></iframe>'; $('iframe', v).src = src; return footer('A blank page means the site does not allow this.', [['Open in your browser', outside]]); }
    const attachable = isBlob(src) || isUrl(src) ? null : 'file';
    if (kind === 'image') return picture(v, t, url, live);
    if (kind === 'video') { v.innerHTML = '<div class="dsMedia"><video muted autoplay disablepictureinpicture crossorigin="anonymous"></video></div>'; const el = $('video', v); controls(el); el.src = url; el.onloadedmetadata = () => { if (!live()) return; footer(el.videoWidth + ' × ' + el.videoHeight); grab = () => jpeg(el, el.videoWidth, el.videoHeight); updateShots(); }; el.onerror = () => live() && msg(v, 'This video could not be played.'); return; }
    if (kind === 'audio') { v.innerHTML = '<div class="dsMedia"><audio></audio></div>'; controls($('audio', v)); $('audio', v).src = url; grab = attachable; return updateShots(); }
    if (kind === 'model') { grab = attachable; updateShots(); let at = url, ext = extOf(t.name || src);
      // Blender turns its own file into one the viewer can show. A second look is instant.
      if (ext === 'blend') { if (!attachable) return msg(v, 'Save this Blender file on your PC first.'); msg(v, 'Blender is opening it…'); stamp(await fetch(url, { method: 'HEAD' }).catch(() => new Response())); const r = await post('/studio', { action: 'glb', file: src }).then(r => r.json()).catch(() => ({ error: 'Orbitry did not answer.' })); if (!live()) return; if (r.error) return msg(v, r.error, 'Open with its own app', outside); at = fileSrc(r.file); ext = 'glb'; }
      return model(v, at, ext); }
    if (!keep) msg(v, 'Loading…');
    try {
      const r = await fetch(url); if (!live()) return; if (!r.ok) throw Error(r.status === 404 ? 'It is not there any more.' : 'Error ' + r.status);
      if ((r.headers.get('content-type') || '').includes('board-dir')) { const d = await r.json(); if (live()) folder(v, t, d); return; }
      const size = +(r.headers.get('content-length') || 0); stamp(r); grab = attachable; updateShots();
      if (kind === 'pdf') { const b = URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'application/pdf' })); if (!live()) return URL.revokeObjectURL(b); dead = () => URL.revokeObjectURL(b); v.innerHTML = '<iframe title="PDF"></iframe>'; $('iframe', v).src = b + '#toolbar=0&navpanes=0&view=FitH'; return footer('PDF · ' + bytes(size)); }
      if (size > 3e6) { r.body?.cancel(); return msg(v, 'This file is ' + bytes(size) + ', too large to show as text.', isUrl(src) ? '' : 'Open with its own app', outside); }
      const text = await r.text(); if (!live()) return;
      if (/\u0000/.test(text.slice(0, 2000))) return msg(v, 'This kind of file can only be opened by its own app.', isUrl(src) ? '' : 'Open with its own app', outside);
      const flip = on => () => { t.code = on; save(); render(); }, seg = kind === 'html' || kind === 'md' ? [[kind === 'md' ? 'Read' : 'Page', flip(false), { on: !t.code }], ['Code', flip(true), { on: !!t.code }]] : [];
      if (kind === 'html' && !t.code) { const page = await whole(text, src); if (!live()) return; v.innerHTML = '<iframe sandbox="allow-scripts allow-forms" title="Page"></iframe>'; $('iframe', v).srcdoc = page; footer(isUrl(src) ? '' : 'Updates when the file changes', seg); }
      else if (kind === 'md' && !t.code) { v.innerHTML = '<div class="dsScroll"><div class="mdv md">' + md(text) + '</div></div>'; footer(bytes(size || text.length), seg); }
      else code(v, text, extOf(t.name || src), size, seg);
      if (top && v.firstElementChild) v.firstElementChild.scrollTop = top;
    } catch (e) { if (live()) { grab = null; updateShots(); footer(); msg(v, 'Could not open ' + titleOf(src, t.name) + '. ' + (e.message || e)); } }
  }
  function code(v, text, ext, size, seg) {
    const lines = text.replace(/\r/g, '').split('\n'), color = lines.length < 6000, wrap = localStorage.dispWrap === 'on';
    v.innerHTML = '<pre class="code dsScroll' + (wrap ? ' wrap' : '') + '">' + lines.map(l => '<span>' + ((color && l.length < 2000 ? hlCode(null, l, ext) : esc(l)) || ' ') + '</span>').join('') + '</pre>';
    footer(lines.length.toLocaleString() + (lines.length === 1 ? ' line' : ' lines') + ' · ' + bytes(size || text.length), [['Wrap', b => { const on = $('pre', v).classList.toggle('wrap'); localStorage.dispWrap = on ? 'on' : 'off'; b.setAttribute('aria-pressed', on); }, { on: wrap }], ['Copy', () => copy(text)], ...seg]);
  }
  // A page made of several files: its own styles, scripts and pictures are put inside it, because the sealed frame cannot read files.
  // Pages here are closed off from Orbitry, so they have no storage of their own. This one lasts as long as the page is open.
  const STORE = `for(const k of ['localStorage','sessionStorage'])try{window[k]}catch{const m=new Map,api={getItem:k=>m.has(String(k))?m.get(String(k)):null,setItem(k,v){m.set(String(k),String(v))},removeItem(k){m.delete(String(k))},clear(){m.clear()},key:i=>[...m.keys()][i]??null};Object.defineProperty(window,k,{configurable:true,value:new Proxy(api,{get:(o,p)=>p==='length'?m.size:p in o?o[p]:m.get(p),set:(o,p,v)=>(m.set(p,String(v)),true),deleteProperty:(o,p)=>(m.delete(p),true),has:(o,p)=>p in o||m.has(p),ownKeys:()=>[...m.keys()],getOwnPropertyDescriptor:(o,p)=>m.has(p)?{value:m.get(p),enumerable:true,configurable:true,writable:true}:undefined})})}`;
  async function whole(text, src) {
    if (isUrl(src)) return text; const dir = parentOf(src).replace(/\\/g, '/'), doc = new DOMParser().parseFromString(text, 'text/html');
    const near = ref => { if (!ref || /^([a-z][\w+.-]*:|\/|#)/i.test(ref)) return ''; let p; try { p = decodeURIComponent(ref.split(/[?#]/)[0]); } catch { return ''; } return /(^|[\\/])\.\.([\\/]|$)/.test(p) ? '' : dir + '/' + p.replace(/^\.\//, ''); };
    const get = async ref => { const p = near(ref); if (!p) return null; try { const r = await fetch(fileSrc(p)); return r.ok && !(r.headers.get('content-type') || '').includes('board-dir') && +(r.headers.get('content-length') || 0) < 8e6 ? r : null; } catch { return null; } };
    const jobs = [];
    for (const l of doc.querySelectorAll('link[rel~=stylesheet][href]')) jobs.push(get(l.getAttribute('href')).then(async r => { if (!r) return; const s = doc.createElement('style'); if (l.media) s.media = l.media; s.textContent = await r.text(); l.replaceWith(s); }));
    for (const s of doc.querySelectorAll('script[src]')) jobs.push(get(s.getAttribute('src')).then(async r => { if (!r) return; const js = await r.text(); if (s.type === 'module' || s.defer || s.async) s.src = 'data:text/javascript;charset=utf-8,' + encodeURIComponent(js); else { s.removeAttribute('src'); s.textContent = js.replace(/<\/script/gi, '<\\/script'); } }));
    for (const i of doc.querySelectorAll('img[src],source[src],video[src],audio[src]')) jobs.push(get(i.getAttribute('src')).then(async r => { if (!r) return; const b = await r.blob(); await new Promise(ok => { const f = new FileReader(); f.onload = () => { i.setAttribute('src', f.result); ok(); }; f.onerror = ok; f.readAsDataURL(b); }); }));
    await Promise.all(jobs); const keep = doc.createElement('script'); keep.textContent = STORE; doc.head.prepend(keep); return (/<!doctype/i.test(text) ? '<!doctype html>' : '') + doc.documentElement.outerHTML;
  }
  function picture(v, t, url, live) {
    v.innerHTML = '<div class="dsImg"><img alt="" crossorigin="anonymous" draggable="false"></div>'; const box = $('.dsImg', v), im = $('img', box); let zoom = 0, list = null;
    const W = () => im.naturalWidth || 300, H = () => im.naturalHeight || 300, fit = () => Math.min(1, (box.clientWidth - 24) / W(), (box.clientHeight - 24) / H());
    const paint = () => { const z = zoom || fit(); im.style.width = Math.max(1, W() * z) + 'px'; const b = $('[data-f=zoom]', foot); if (b) { b.textContent = Math.round(z * 100) + '%'; b.setAttribute('aria-pressed', !zoom); } box.classList.toggle('pan', im.offsetWidth > box.clientWidth || im.offsetHeight > box.clientHeight); };
    const to = (z, e) => { const was = zoom || fit(), r = im.getBoundingClientRect(), b = box.getBoundingClientRect(), x = e ? e.clientX : b.left + b.width / 2, y = e ? e.clientY : b.top + b.height / 2, px = (x - r.left) / was, py = (y - r.top) / was; zoom = z ? Math.max(.05, Math.min(16, z)) : 0; paint(); if (zoom) { const n = im.getBoundingClientRect(); box.scrollLeft += n.left + px * zoom - x; box.scrollTop += n.top + py * zoom - y; } };
    const go = n => { const i = list?.findIndex(p => same(p, t.src)); if (i >= 0) open(list[(i + n + list.length) % list.length], { newTab: false }); };
    const bar = size => { const i = list?.findIndex(p => same(p, t.src)) ?? -1; footer(W() + ' × ' + H() + (size ? ' · ' + bytes(size) : ''), [i >= 0 && list.length > 1 && ['Previous picture', () => go(-1), { icon: I.back }], i >= 0 && list.length > 1 && [(i + 1) + ' of ' + list.length, () => open(parentOf(t.src), { newTab: false }), { title: 'Show the folder' }], i >= 0 && list.length > 1 && ['Next picture', () => go(1), { icon: I.fwd }], ['Zoom out', () => to((zoom || fit()) / 1.25), { icon: I.minus }], ['100%', () => to(zoom ? 0 : 1), { id: 'zoom', title: 'Fit or real size' }], ['Zoom in', () => to((zoom || fit()) * 1.25), { icon: I.plus }]]); paint(); };
    box.addEventListener('wheel', e => { e.preventDefault(); to((zoom || fit()) * Math.exp(-e.deltaY / 500), e); }, { passive: false }); box.ondblclick = e => to(zoom ? 0 : 1, e);
    let from = null; box.onpointerdown = e => { if (e.button || !box.classList.contains('pan')) return; from = [e.clientX, e.clientY, box.scrollLeft, box.scrollTop]; box.setPointerCapture(e.pointerId); };
    box.onpointermove = e => { if (from) { box.scrollLeft = from[2] + from[0] - e.clientX; box.scrollTop = from[3] + from[1] - e.clientY; } }; box.onpointerup = box.onpointercancel = () => from = null;
    box.tabIndex = 0; box.onkeydown = e => { if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1); else if (e.key === '+' || e.key === '=') to((zoom || fit()) * 1.25); else if (e.key === '-') to((zoom || fit()) / 1.25); else if (e.key === '0') to(0); else return; e.preventDefault(); };
    const ro = new ResizeObserver(() => zoom || paint()); ro.observe(box); dead = () => ro.disconnect();
    im.onerror = () => live() && msg(v, 'This picture could not be opened.');
    im.onload = async () => {
      if (!live()) return; grab = () => jpeg(im, W(), H()); updateShots(); bar(); if (isUrl(t.src)) return; const dir = parentOf(t.src); let size = 0;
      try { const d = await (await fetch(fileSrc(/:$/.test(dir) ? dir + '\\' : dir))).json(); list = d.entries.filter(e => !e.dir && kindOf(e.name) === 'image').sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map(e => dir + '\\' + e.name); const me = d.entries.find(e => same(dir + '\\' + e.name, t.src)); size = me?.size; watch.stamp ??= me ? String(Math.round(me.mtime)) : null; } catch {}
      if (live()) bar(size);
    };
    im.src = url;
  }
  const when = ms => { const d = new Date(ms), n = new Date(); return d.toDateString() === n.toDateString() ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString([], { day: 'numeric', month: 'short', year: d.getFullYear() === n.getFullYear() ? undefined : 'numeric' }); };
  function folder(v, t, d) {
    if (!t.dir) { t.dir = true; renderTabs(); showAddr(); } grab = 'file'; updateShots();
    d.entries.sort((a, b) => b.dir - a.dir || a.name.localeCompare(b.name, undefined, { numeric: true })); const up = parentOf(t.src), base = t.src.replace(/[\\/]$/, '');
    v.innerHTML = '<div class="dsScroll dsDir">' + (up && !same(up, t.src) ? `<button type="button" data-p="${esc(/:$/.test(up) ? up + '\\' : up)}">${I.up}<span>Up one folder</span></button>` : '') + d.entries.map(e => `<button type="button" data-p="${esc(base + '\\' + e.name)}">${I[e.dir ? 'dir' : kindOf(e.name) || 'file']}<span>${esc(e.name)}</span><small>${e.dir ? '' : bytes(e.size)}</small><small>${e.mtime ? when(e.mtime) : ''}</small></button>`).join('') + '</div>';
    const files = d.entries.filter(e => !e.dir).length, dirs = d.entries.length - files; footer(d.entries.length ? [dirs && dirs + (dirs === 1 ? ' folder' : ' folders'), files && files + (files === 1 ? ' file' : ' files')].filter(Boolean).join(', ') : 'This folder is empty');
  }
  function start(v) {
    const seen = [], take = p => { if (p && !seen.some(x => same(x, p))) seen.push(p); };
    for (const c of S.hist.commands.slice(-150).reverse()) for (const p of c.files || []) if (/^[a-z]:[\\/]/i.test(p) && ['image', 'html', 'md', 'pdf', 'model', 'video'].includes(kindOf(p))) take(p);
    const made = seen.slice(0, 8), recent = read('dispRecent', []).filter(p => !made.some(x => same(x, p))).slice(0, 8);
    const item = p => { const k = isWeb(p) ? 'web' : kindOf(p) || (extOf(p) ? 'file' : 'dir'); return `<button type="button" data-p="${esc(p)}" title="${esc(p)}">${I[k]}<span>${esc(titleOf(p))}</span><small>${esc(isWeb(p) ? '' : parts(p).at(-2) || '')}</small></button>`; };
    v.innerHTML = '<div class="dsScroll dsStart"><h3>Open something</h3><p>Type a search, a web address or a file path above, or drop a file here.</p><div class="dsLinks"></div>' + (made.length ? '<h4>Files your agents worked on</h4><div class="dsDir">' + made.map(item).join('') + '</div>' : '') + (recent.length ? '<h4>Opened before</h4><div class="dsDir">' + recent.map(item).join('') + '</div>' : '') + '</div>';
    for (const [label, fn] of [['Project folder', () => open(home())], ['Choose a file', () => $('#dpick').click()], ['Brave Search', () => open('https://search.brave.com/')], ['ChatGPT', () => open('https://chatgpt.com/')], ['Claude', () => open('https://claude.ai/')]]) { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = fn; $('.dsLinks', v).append(b); }
  }
  dv.addEventListener('click', e => { const p = e.target.closest('[data-p]')?.dataset.p; if (p) open(p, { newTab: !current() || e.ctrlKey }); });
  dv.addEventListener('auxclick', e => { const p = e.button === 1 && e.target.closest('[data-p]')?.dataset.p; if (p) open(p); });

  // ---------- keep a shown file up to date ----------
  const watch = { stamp: null }, stamp = r => { watch.stamp = r.headers.get('x-board-mtime'); };
  setInterval(async () => {
    const t = current(), id = draw; if (!t || !watch.stamp || t.dir || isUrl(t.src) || document.hidden || tab !== 'display' || !dv.clientWidth || watch.busy) return;
    watch.busy = true;
    try { const r = await fetch(fileSrc(t.src), { method: 'HEAD' }), now = r.ok && r.headers.get('x-board-mtime'); if (now && id === draw && watch.stamp !== now) render(true); } catch {} finally { watch.busy = false; }
  }, 1500);

  async function model(v, url, ext) {
    v.innerHTML = '<div class="v3d"></div><div class="dmsg" id="v3msg">Loading 3D viewer...</div>';
    const host = $('.v3d', v);
    let THREE, OrbitControls;
    try { THREE = await import('three'); ({ OrbitControls } = await import('three/addons/controls/OrbitControls.js')); }
    catch { if(!host.isConnected)return; $('#v3msg').innerHTML = 'The 3D viewer needs the internet the first time. Check your connection.'; return; }
    const loaders = { glb: ['GLTFLoader', 'loaders/GLTFLoader.js'], gltf: ['GLTFLoader', 'loaders/GLTFLoader.js'], stl: ['STLLoader', 'loaders/STLLoader.js'], obj: ['OBJLoader', 'loaders/OBJLoader.js'], ply: ['PLYLoader', 'loaders/PLYLoader.js'], '3mf': ['ThreeMFLoader', 'loaders/3MFLoader.js'], fbx: ['FBXLoader', 'loaders/FBXLoader.js'] };
    const [name, file] = loaders[ext]; const Loader = (await import('three/addons/' + file))[name];
    if (!host.isConnected) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); renderer.setPixelRatio(devicePixelRatio); renderer.outputColorSpace = THREE.SRGBColorSpace; host.appendChild(renderer.domElement);
    const scene = new THREE.Scene(); const cam = new THREE.PerspectiveCamera(45, 1, 0.01, 1e6);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x2a2a35, 1.6)); const dl = new THREE.DirectionalLight(0xffffff, 2.2); dl.position.set(3, 5, 4); scene.add(dl); const dl2 = new THREE.DirectionalLight(0xffd9c8, .8); dl2.position.set(-4, 2, -3); scene.add(dl2);
    const controls = new OrbitControls(cam, renderer.domElement); controls.enableDamping = true; controls.autoRotate = true; controls.autoRotateSpeed = 1.2;
    const mat = new THREE.MeshStandardMaterial({ color: 0xd8d6e6, metalness: .1, roughness: .55 });
    let alive=true,ro;
    dead=()=>{
      alive=false;ro?.disconnect();controls.dispose();
      const resources=new Set([mat]);
      scene.traverse(o=>{
        if(o.geometry)resources.add(o.geometry);
        for(const material of [o.material].flat())if(material){
          resources.add(material);
          for(const value of Object.values(material))if(value?.isTexture)resources.add(value);
        }
      });
      for(const r of resources)r.dispose();
      renderer.dispose();renderer.forceContextLoss();
    };
    let obj;
    try {
      const res = await new Promise((ok, bad) => new Loader().load(url, ok, undefined, bad));
      if(!alive)return;
      if (res.isBufferGeometry) { if (!res.attributes.normal) res.computeVertexNormals(); obj = new THREE.Mesh(res, res.attributes.color ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6 }) : mat); if (ext === 'stl') obj.rotation.x = -Math.PI / 2; }
      else obj = res.scene || res;
      obj.traverse && obj.traverse(o => { if (o.isMesh && !o.material) o.material = mat; });
    } catch (e) { if(!alive)return;dispose(); $('#v3msg').textContent = "Couldn't load this model: " + (e.message || e); return; }
    scene.add(obj);
    const box = new THREE.Box3().setFromObject(obj), sz = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3()), r = Math.max(sz.x, sz.y, sz.z) || 1;
    obj.position.sub(ctr); obj.position.y += sz.y / 2;
    const grid = new THREE.GridHelper(r * 3, 24, 0x55556a, 0x2c2c38); scene.add(grid);
    cam.position.set(r * 1.4, r * 1.1, r * 1.6); controls.target.set(0, sz.y / 2, 0); cam.near = r / 1000; cam.far = r * 100; cam.updateProjectionMatrix();
    $('#v3msg').remove();
    let tris = 0; obj.traverse(o => { if (o.isMesh && o.geometry) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
    const tog=(label,on,fn)=>[label,b=>{on=!on;fn(on);b.setAttribute('aria-pressed',on)},{on}];
    footer(Math.round(tris).toLocaleString()+' triangles · '+[sz.x,sz.y,sz.z].map(n=>n.toFixed(1)).join(' × '),[tog('Spin',true,on=>controls.autoRotate=on),tog('Wireframe',false,on=>obj.traverse(o=>{if(o.isMesh)[].concat(o.material).forEach(x=>x.wireframe=on)})),tog('Grid',true,on=>grid.visible=on),['Reset view',()=>{cam.position.set(r*1.4,r*1.1,r*1.6);controls.target.set(0,sz.y/2,0)}]]);
    grab=()=>{renderer.render(scene,cam);const c=renderer.domElement;return jpeg(c,c.width,c.height)};updateShots();
    const fit = () => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
    ro = new ResizeObserver(fit); ro.observe(host); fit();
    const loop = () => { if (!alive) return; requestAnimationFrame(loop); controls.update(); renderer.render(scene, cam); }; loop();
    
  }
  // The browser needs a moment to start. Start it before it is needed: when you point at Display, or soon after opening if a site was left open.
  let warm = 0; const warmUp = () => { if (HOST && Date.now() - warm > 60000) { warm = Date.now(); hostPage('warm'); } };
  $('[data-tab="display"]')?.addEventListener('pointerenter', warmUp); addr.addEventListener('pointerenter', warmUp);
  if (tabs.some(t => isWeb(t.src))) setTimeout(warmUp, 6000);
  let shown = false;
  renderTabs(); showAddr(); paintNav(); updateShots();
  return { open, render, position: schedule, ensure() { if (!shown) { shown = true; render(); } else schedule(); } };
})();
