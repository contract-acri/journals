/* ACRI Journals — Editorial Portal (author · reviewer · handling editor · EIC · editorial office/admin)
   Single-page app. Talks to the Apps Script web app. No build step, no dependencies
   (pdf.js is loaded on demand from cdnjs for the secure reviewer viewer). */
(() => {
  'use strict';
  const API = window.ACRIJ_API;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const app = $('#app');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // JSAM runs on /jsam/ (window.AES_MODE = 'jsam') with its own sign-in, kept apart from the portal session.
  const MODE = window.AES_MODE === 'jsam' ? 'jsam' : '';
  const TK = MODE === 'jsam' ? 'acrij_jsam_' : 'acrij_';
  const S = { token: localStorage.getItem(TK + 't'), user: JSON.parse(localStorage.getItem(TK + 'u') || 'null'), journals: null };
  // Admins have full JSAM access (AES 2.6): on /jsam/ an admin already signed in to the portal is let straight in.
  if (MODE === 'jsam' && !S.token) {
    const pt = localStorage.getItem('acrij_t'), pu = JSON.parse(localStorage.getItem('acrij_u') || 'null');
    if (pt && pu?.roles?.admin && !pu.actingAs) { S.token = pt; S.user = Object.assign({}, pu, { jsam: 'admin' }); S.borrowed = true; }
  }
  // Act as someone (admins): the admin's own session is kept here while they act as another person.
  const ADM = 'acrij_admin_';
  // AES-T, AES Time (AES 2.6): every date and time in AES is shown in AES-T = UTC+05:30, all year round (no daylight
  // saving), wherever the reader is. Stored times are UTC. See /aes/time/ for the live clock and a converter.
  const AEST = 'Asia/Kolkata', AEST_MS = 5.5 * 3600e3;
  const tdate = (iso) => new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(iso)) ? iso + 'T12:00:00+05:30' : iso);
  const fmt = (iso) => { if (!iso) return ''; const d = tdate(iso); return isNaN(d) ? String(iso) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: AEST }); };
  const fmtT = (iso) => { if (!iso) return ''; const d = tdate(iso); return isNaN(d) ? String(iso) : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: AEST }) + ' AES-T'; };
  /** Today (plus n days) as an AES-T calendar day, YYYY-MM-DD. */
  const aesDay = (n = 0) => new Date(Date.now() + AEST_MS + n * 864e5).toISOString().slice(0, 10);
  // A live AES-T clock in the footer, with the reader's own time on hover. Opens /aes/time/.
  (function aesClock() {
    const foot = document.querySelector('.aesfoot'); if (!foot || document.getElementById('aesclock')) return;
    const a = document.createElement('a'); a.id = 'aesclock'; a.href = '/aes/time/'; a.target = '_blank'; foot.insertBefore(a, foot.children[2] || null);
    const tick = () => { const d = new Date(); a.textContent = 'AES-T ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: AEST }); a.title = 'AES Time = UTC+05:30. Your time: ' + d.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + '. Click for the converter.'; };
    tick(); setInterval(tick, 15000);
  })();
  const DEC = { accept: 'Accept', minor: 'Minor revision', major: 'Major revision', reject: 'Reject', desk_reject: 'Decline without review' };
  const KIND = { manuscript: 'Anonymised manuscript', titlepage: 'Title page', figure: 'Figure', supplementary: 'Supplementary', cover: 'Cover letter', response: 'Response to reviewers', final: 'Final manuscript', final_figure: 'Final figure', proof_corrections: 'Proof corrections' };
  const STRUCT = {
    'Original Research': ['Importance', 'Objective', 'Design, Setting, and Participants', 'Main Outcomes and Measures', 'Results', 'Conclusions and Relevance'],
    'Review Article': ['Importance', 'Observations', 'Conclusions and Relevance'],
  };

  // ---------------------------------------------------------------- api
  // Read-only lookups are cached for a short time, so moving between tabs does not hit the server again.
  const CACHEABLE = { 'adm.journals': 60, 'public.journals': 300, 'sig.list': 60, 'me.tools': 60, 'team.list': 20, 'auth.me': 20 };
  const memo = new Map();
  const BUSY = /too many|timed? ?out|lock|try again|service (is )?(unavailable|error)|exceeded|failed to fetch|network|load failed|internal error|unexpected token/i;
  async function api(action, data = {}) {
    if (!API || /PASTE_/.test(API)) throw aesErr('The portal is not connected yet: set ACRIJ_API in /portal/index.html.', 'AES-CFG-001');
    const key = CACHEABLE[action] ? action + JSON.stringify(data) : '';
    if (key && memo.has(key) && memo.get(key).t > Date.now()) return memo.get(key).r;
    if (!CACHEABLE[action]) memo.clear(); // any change clears the cache
    let r, lastErr; progress(1);
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        if (attempt) { busy(true, attempt); await new Promise(ok => setTimeout(ok, 1200 * attempt * attempt)); }
        const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, token: S.token, ...data }) });
        r = await res.json();
        if (!r.ok && BUSY.test(r.error || '') && attempt < 2) { lastErr = new Error(r.error); continue; }
        break;
      } catch (e) { lastErr = e; r = null; if (!BUSY.test(String(e.message || e)) && !(e instanceof SyntaxError)) break; }
    }
    busy(false); progress(-1);
    if (!r) throw aesErr('The server is busy or your connection dropped. Please try again in a moment.', 'AES-NET-001');
    if (r.aes) { S.aes = r.aes; const v = document.getElementById('aesv'); if (v) v.textContent = 'AES ' + r.aes; }
    if (key && r.ok) memo.set(key, { t: Date.now() + CACHEABLE[action] * 1000, r });
    if (!r.ok) {
      if (r.auth === false) {
        if (S.user?.actingAs && localStorage.getItem(ADM + 't')) { restoreAdmin(); toast('The act-as session has ended. You are back on your own account.'); go('admin/users'); }
        else { setSession(null); go('login?next=' + encodeURIComponent(location.hash.slice(2))); }
      }
      throw aesErr(r.error || 'Something went wrong.', r.code || 'AES-SYS-500', r.ref);
    }
    return r;
  }
  /** AES errors carry a code (see /aes/errors/) and, for system faults, a reference the admin can look up. */
  function aesErr(msg, code, ref) { const e = new Error(msg); e.code = code; e.ref = ref || ''; return e; }
  const codeTag = (e) => e && e.code ? ` <a class="aescode" href="/aes/errors/#${esc(e.code)}" target="_blank" title="What does this mean?">${esc(e.code)}${e.ref ? ' · ' + esc(e.ref) : ''}</a>` : '';
  let inflight = 0;
  function progress(d) { inflight = Math.max(0, inflight + d); let b = document.getElementById('aesbar'); if (!b) { b = document.createElement('div'); b.id = 'aesbar'; document.body.appendChild(b); } b.className = inflight ? 'on' : ''; }
  function busy(on, n) { let b = document.getElementById('busybar'); if (!b) { b = document.createElement('div'); b.id = 'busybar'; b.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);background:#0B2545;color:#fff;padding:8px 14px;border-radius:999px;font:600 13px Inter,Arial,sans-serif;z-index:9999;box-shadow:0 6px 20px rgba(0,0,0,.2);display:none'; document.body.appendChild(b); } b.textContent = 'Server busy, retrying… (' + (n || 1) + ')'; b.style.display = on ? 'block' : 'none'; }
  function setSession(t, u) {
    // Keep the act-as marker when a page refreshes the user (dash, profile) during an act-as session.
    if (u && t === S.token && S.user?.actingAs && !u.actingAs && u.id === S.user.id) u = Object.assign({}, u, { actingAs: S.user.actingAs });
    S.token = t; S.user = u || null;
    if (t) { localStorage.setItem(TK + 't', t); localStorage.setItem(TK + 'u', JSON.stringify(u)); } else { localStorage.removeItem(TK + 't'); localStorage.removeItem(TK + 'u'); }
    nav();
  }
  function toast(m, err, e) { const t = $('#toast'); t.innerHTML = esc(m) + (e && e.code ? `<small style="display:block;opacity:.8;margin-top:3px">${esc(e.code)}${e.ref ? ' · ref ' + esc(e.ref) : ''}</small>` : ''); t.className = 'toast on' + (err ? ' err' : ''); clearTimeout(t._t); t._t = setTimeout(() => t.className = 'toast', 3800); }
  const go = (h) => { if (location.hash === '#/' + h) route(); else location.hash = '#/' + h; };
  async function run(btn, fn) {
    const label = btn?.innerHTML; if (btn) { btn.disabled = true; btn.innerHTML = 'Working…'; }
    try { return await fn(); } catch (e) { if (/of null|of undefined/i.test(String(e.message))) { toast('Refreshing the page…'); memo.clear(); setTimeout(route, 300); return; } toast(e.message, true, e); throw e; } finally { if (btn) { btn.disabled = false; btn.innerHTML = label; } }
  }
  /** Crop any photo to a centred 400×400 JPEG in the browser, so uploads are small and consistent. */
  const squarePhoto = (file) => new Promise((ok, no) => { const img = new Image(); img.onload = () => { const s = Math.min(img.width, img.height), c = document.createElement('canvas'); c.width = c.height = 400; c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 3, s, s, 0, 0, 400, 400); ok({ data: c.toDataURL('image/jpeg', 0.86).split(',')[1], mime: 'image/jpeg' }); URL.revokeObjectURL(img.src); }; img.onerror = () => no(new Error('That file is not an image we can read.')); img.src = URL.createObjectURL(file); });
  const fileToB64 = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(f); });
  function download(name, mime, b64) { const b = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([b], { type: mime })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
  const st = (s, label) => `<span class="st s-${esc(s)}">${esc(label || s)}</span>`;
  const isAdmin = () => S.user?.roles?.admin;
  const eicOf = () => [...new Set([...(S.user?.roles?.eic || []), ...(S.user?.roles?.jadmin || [])])];
  const jadminOf = () => S.user?.roles?.jadmin || [];
  const isController = () => (S.user?.roles?.controller || []).length > 0;
  const isStrategist = () => (S.user?.roles?.strategist || []).length > 0;
  const isOffice = () => isAdmin() || isController();
  /** Editors and editorial board members can use ACRI Integrity's Check a document. */
  const canCheck = () => isOffice() || ['eic', 'senior', 'editor', 'board'].some(k => (S.user?.roles?.[k] || []).length);
  const isGrowth = () => isOffice() || isStrategist();
  const FREQ = ['Monthly', 'Bi-monthly', 'Quarterly', 'Triannual', 'Biannual', 'Annual', 'Continuous publication'];
  const ROLE_LABEL = { eic: 'Editor-in-Chief', senior: 'Senior Editor', editor: 'Editor', board: 'Editorial Board Member', fellow: 'Editorial Fellow (student)' };
  const NET_ROLE_LABEL = { mgmt: 'Management team', strategist: 'Strategist', controller: 'Controller of Journals' };
  const NET = '_network';

  /** Settings → Signatures: upload the President's and the Controller's signatures, choose who signs which document,
   *  and re-issue certificates that went out while a signature was missing. */
  async function signSettings(box) {
    if (!box) return;
    let d; try { d = await api('sign.get'); } catch (e) { box.innerHTML = ''; return; }
    const card = (k, o) => `<div class="sigcard" data-off="${k}"><div class="sigimg">${o.image ? `<img src="${o.image}" alt="Signature of ${esc(o.name)}">` : '<span class="meta">No signature uploaded</span>'}</div>
      <div><b>${esc(o.label)}</b>${o.ownUpload ? ' <span class="pill">their own upload</span>' : ''}
      <div class="f" style="margin:6px 0 4px"><label>Name</label><input class="inp" name="name" value="${esc(o.name)}" placeholder="${k === 'president' ? 'Name of the President of ACRI' : 'Name of the Controller of Journals'}"></div>
      <div class="f" style="margin:0 0 6px"><label>Signature image <small>(PNG with a transparent background is best)</small></label><input type="file" name="img" accept="image/png,image/jpeg" class="inp"></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap"><button type="button" class="mini" data-sgsave>Save</button>${o.image ? '<button type="button" class="mini danger" data-sgrm>Remove image</button>' : ''}</div>
      ${o.ownUpload ? '<p class="meta" style="margin:6px 0 0">The office holder has uploaded their own signature (Profile → My signature); it is used before any image uploaded here.</p>' : ''}</div></div>`;
    box.innerHTML = `<h2 style="font:600 22px var(--serif);margin:10px 0 4px">Signatures</h2><p class="meta" style="margin:0 0 12px">The two office signatures on ACRI Journals documents, and which document carries which. New documents use these settings straight away.</p>
      <fieldset class="sset"><legend>Office signatures</legend><div class="siggrid">${card('controller', d.offices.controller)}${card('president', d.offices.president)}</div></fieldset>
      <fieldset class="sset"><legend>Who signs what</legend><table class="list"><tbody>${d.docs.map(x => `<tr><td>${esc(x.label)}</td><td style="width:240px"><select class="inp" data-rule="${x.key}">${Object.entries(d.choices).map(([v, l]) => `<option value="${v}" ${d.rules[x.key] === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table>
      <div style="margin-top:10px"><button type="button" class="btn btn-primary" id="sgrules">Save who signs what</button></div></fieldset>
      <fieldset class="sset"><legend>Re-issue certificates</legend><p class="meta" style="margin:0 0 8px">A certificate issued while a signature was missing can be issued again with the current signatures. It keeps its reference number, so <a href="/verify/" target="_blank">/verify/</a> still finds it; the new PDF replaces the old one.</p>
      <p style="margin:0 0 8px"><b>${d.certs.unsigned}</b> issued with a signature missing · <b>${d.certs.unknown}</b> issued before AES recorded signatures (may be unsigned)</p>
      <label class="chk"><input type="checkbox" id="sgmail"> <span>Email the new certificate to each recipient</span></label>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button type="button" class="btn" data-reis="unsigned" ${d.certs.unsigned ? '' : 'disabled'}>Re-issue those with a signature missing</button><button type="button" class="btn btn-ghost" data-reis="both" ${d.certs.unsigned + d.certs.unknown ? '' : 'disabled'}>Re-issue all of them (${d.certs.unsigned + d.certs.unknown})</button></div><div id="sgres" class="meta" style="margin-top:8px"></div></fieldset>`;
    $$('[data-off]', box).forEach(c => {
      const k = c.dataset.off;
      $('[data-sgsave]', c).onclick = (e) => run(e.target, async () => { const f = $('[name=img]', c).files[0], p = { office: k, name: $('[name=name]', c).value }; if (f) { if (f.size > 2e6) throw new Error('Use an image under 2 MB.'); p.image = await fileToB64(f); p.mime = f.type; } await api('sign.save', p); toast('Saved.'); signSettings(box); });
      $('[data-sgrm]', c)?.addEventListener('click', (e) => run(e.target, async () => { if (!confirm('Remove this signature image? Documents made after this will have no signature image for this office.')) return; await api('sign.save', { office: k, removeImage: true }); signSettings(box); }));
    });
    $('#sgrules').onclick = (e) => run(e.target, async () => { const rules = {}; $$('[data-rule]', box).forEach(x => rules[x.dataset.rule] = x.value); await api('sign.save', { rules }); toast('Saved. New documents use these signatures.'); });
    $$('[data-reis]', box).forEach(b => b.onclick = () => run(b, async () => { if (!confirm('Re-issue these certificates with the current signatures? They keep their reference numbers.')) return; const r = await api('certs.reissue', { which: b.dataset.reis, email: $('#sgmail').checked }); $('#sgres').textContent = r.message; toast(r.message); }));
  }
  /** Our own rules: if one blocks an admin, ask for the reason and go ahead (a recorded policy exemption, shown to JSAM). */
  async function withExemption(params, call) {
    try { return await call(); } catch (e) {
      if (!/POLICY EXEMPTION/.test(e.message)) throw e;
      const rule = e.message.split(' POLICY EXEMPTION')[0];
      const why = prompt(`${rule}\n\nThis is against ACRI Journals policy. As an admin you can go ahead, but only with a written reason. It is recorded on the manuscript, in its history and in the JSAM log, and JSAM is emailed.\n\nReason (at least 20 characters):`, '');
      if (!why) throw new Error('Cancelled');
      params.exemption = why; return await call();
    }
  }
  /** Where the article's DOI stands on Zenodo (registered, waiting for the automatic try, or failing with Zenodo's reason). */
  function doiBox(d) {
    if (!d) return '';
    if (d.registered) return `<div class="msg ok" style="margin-top:12px">DOI registered and published on Zenodo.${d.url ? ` <a href="${esc(d.url)}" target="_blank">Open the Zenodo record ↗</a>` : ''}</div>`;
    if (!d.connected) return '<div class="msg info" style="margin-top:12px">Zenodo is not connected (Settings → Zenodo token), so no DOI is registered.</div>';
    if (d.error) return `<div class="msg ${d.pending ? 'info' : 'err'}" style="margin-top:12px"><b>Zenodo has not published this DOI yet</b> (${d.tries} ${d.tries === 1 ? 'try' : 'tries'}).<br>Zenodo said: ${esc(d.error)}<br>${d.pending ? 'AES tries again automatically' + (d.next ? ' after ' + fmtT(d.next) : '') + '.' : 'Automatic tries have stopped. Fix the cause, then press the button.'}</div>`;
    return '<div class="msg info" style="margin-top:12px">AES registers the DOI on Zenodo automatically within about 15 minutes of publication (it uploads the PDF, adds the details and publishes the record). You can also press the button now.</div>';
  }
  // ---------------------------------------------------------------- nav + router
  function nav() {
    const u = S.user, h = location.hash;
    if (MODE === 'jsam') {
      $('#pnav').innerHTML = u ? `<a href="#/" class="${h === '#/' || h === '' ? 'on' : ''}">Cases</a><a href="#/record" class="${h.startsWith('#/record') ? 'on' : ''}">Article record</a>${S.jsam?.role === 'admin' || u.jsam === 'admin' ? '<a href="#/open">New case</a><a href="#/members">Members</a>' : ''}<a href="/portal/" target="_blank" title="ACRI Journals portal">Portal ↗</a><span class="who">${esc(u.name)}</span><button id="logout">Sign out</button>` : `<a href="/policies/jsam/" target="_blank">About JSAM</a>`;
      $('#logout')?.addEventListener('click', async () => { if (S.borrowed) { location.href = '/portal/'; return; } try { await api('auth.logout'); } catch { } setSession(null); go('login'); });
      return;
    }
    $('#pnav').innerHTML = u ? `<a href="#/" class="${h === '#/' || h === '' ? 'on' : ''}">Dashboard</a><a href="#/submit">New submission</a>${canCheck() && !S.user?.actingAs ? '<a href="#/integrity" title="ACRI Integrity: check a document">Integrity</a>' : ''}${isAdmin() ? '<a href="#/admin">Admin</a>' : isController() ? '<a href="#/admin">Office</a>' : isStrategist() ? '<a href="#/admin/growth">Growth</a>' : eicOf().length ? '<a href="#/admin/messages">Journal admin</a>' : ''}${u.ethics ? '<a href="#/ethics" title="ACRI Research Ethics Committee">Ethics</a>' : ''}${isOffice() || ['eic', 'senior', 'editor', 'board'].some(r => (u.roles?.[r] || []).length) ? '<a href="#/tools">Editor tools</a>' : ''}<a href="#/profile">Profile</a><span class="who">${esc(u.name)}</span><button id="logout">Sign out</button>`
      : `<a href="#/login">Sign in</a><a href="#/register">Create account</a>`;
    $('#logout')?.addEventListener('click', async () => { if (S.user?.actingAs) return endActAs(); try { await api('auth.logout'); } catch { } setSession(null); go('login'); });
    actBar();
  }
  // ---------------------------------------------------------------- act as someone (admins only)
  function actBar() {
    let bar = document.getElementById('actbar');
    const a = S.user?.actingAs;
    if (!a) { bar?.remove(); document.body.classList.remove('acting'); return; }
    if (!bar) { bar = document.createElement('div'); bar.id = 'actbar'; document.body.prepend(bar); }
    document.body.classList.add('acting');
    bar.innerHTML = `<span>You are acting as <b>${esc(S.user.name)}</b> (${esc(S.user.email)}). What you do is recorded under ${esc(a.by || 'your name')}.</span><button type="button" id="actend">Return to admin</button>`;
    $('#actend').onclick = (e) => run(e.target, endActAs);
  }
  async function startActAs(userId, name) {
    const reason = prompt(`Act as ${name}?\n\nYou will see the portal as they see it and can do tasks for them. Everything you change is recorded under your name. You cannot sign, accept letters of appointment or change their password or email.\n\nReason (optional, kept in the log):`, '');
    if (reason === null) return;
    const r = await api('adm.actAs', { userId, reason });
    localStorage.setItem(ADM + 't', S.token); localStorage.setItem(ADM + 'u', JSON.stringify(S.user));
    memo.clear(); setSession(r.token, r.user); toast(r.message); go('');
  }
  function restoreAdmin() {
    const t = localStorage.getItem(ADM + 't'), u = JSON.parse(localStorage.getItem(ADM + 'u') || 'null');
    localStorage.removeItem(ADM + 't'); localStorage.removeItem(ADM + 'u'); memo.clear(); setSession(t, u);
  }
  async function endActAs() { try { await api('adm.actAsEnd'); } catch { } restoreAdmin(); toast('Back to your own account.'); go(S.token ? 'admin/users' : 'login'); }
  function parse() {
    const raw = location.hash.replace(/^#\/?/, '');
    const [path, qs] = raw.split('?');
    return { parts: path.split('/').filter(Boolean), q: Object.fromEntries(new URLSearchParams(qs || '')) };
  }
  // Each navigation gets a number. A slow page that finishes after you have moved on is ignored,
  // instead of breaking the page you are now on ("Cannot set properties of null").
  let SEQ = 0; const RETRIED = {};
  async function route() {
    const my = ++SEQ, here = location.hash;
    nav(); window.scrollTo(0, 0);
    const { parts, q } = parse(), p0 = parts[0] || '';
    const open = { login: vLogin, register: vRegister, forgot: vForgot, reset: vReset, verify: vVerify, review: vReview, subscribe: vSubscribe, agreement: vAgreement, email: vEmailPrefs, 'partner-apply': vPartnerApply, experience: vExperience };
    try {
      if (MODE === 'jsam') {
        if (p0 === 'login') return vJsamLogin(q);
        if (!S.token) return go('login?next=' + encodeURIComponent(location.hash.slice(2)));
        if (p0 === 'case') return await vJsamCase(parts[1]);
        if (p0 === 'open') return await vJsamOpen();
        if (p0 === 'members') return await vJsamMembers();
        if (p0 === 'record') return await vJsamRecord(q);
        return await vJsam();
      }
      if (open[p0]) return await open[p0](q);
      if (!S.token) return go('login?next=' + encodeURIComponent(location.hash.slice(2)));
      if (p0 === '') return await vDash(q);
      if (p0 === 'submit') return await vSubmit(q);
      if (p0 === 'ms') return await vMs(parts[1], q);
      if (p0 === 'fellow') return parts[1] ? await vFellowTask(parts[1]) : await vFellowList();
      if (p0 === 'integrity') return await vIntegrity(q);
      if (p0 === 'admin') return await vAdmin(parts[1] || 'overview', q);
      if (p0 === 'profile') return await vProfile();
      if (p0 === 'tools') return await vTools(q);
      if (p0 === 'ethics') return await vEthics(parts[1], q);
      if (p0 === 'jsam-notice') return await vJsamNotices();
      if (p0 === 'conferences') return await vConfPapers(q);
      app.innerHTML = '<div class="empty">Page not found.</div>';
      delete RETRIED[here];
    } catch (e) {
      if (my !== SEQ) return; // you already moved to another page
      const msg = String(e && e.message || e);
      if (/of null|of undefined|is not defined|busy|connection dropped/i.test(msg) && !RETRIED[here]) { RETRIED[here] = 1; memo.clear(); app.innerHTML = '<div class="loading">Reloading…</div>'; setTimeout(() => { if (my === SEQ) route(); }, 700); return; }
      delete RETRIED[here];
      console.error(e);
      const ui = /of null|of undefined/i.test(msg); if (ui) { e = aesErr('This page did not load completely.', 'AES-UI-001'); }
      app.innerHTML = `<div class="panel errpanel" style="max-width:680px"><div class="msg err">${esc(e.message)}</div>${e.code ? `<p class="meta">Error code <b>${esc(e.code)}</b>${e.ref ? ` · reference <b>${esc(e.ref)}</b> (quote it when you contact the office)` : ''} · <a href="/aes/errors/#${esc(e.code)}" target="_blank">What does this mean?</a></p>` : ''}<div style="display:flex;gap:10px"><button class="btn btn-primary" id="retry">Try again</button><a class="btn btn-ghost" href="#/">Back to dashboard</a></div></div>`;
      document.getElementById('retry').onclick = () => { memo.clear(); route(); };
    }
  }
  window.addEventListener('hashchange', route);
  // ---------------------------------------------------------------- hosted-journal branding (set by /journals/<slug>/login/)
  const BRAND = (() => { try { return JSON.parse(sessionStorage.getItem('aes_brand') || 'null'); } catch { return null; } })();
  if (BRAND) {
    document.documentElement.style.setProperty('--brand', BRAND.accent || '#0B2545');
    const b = document.querySelector('.brand');
    if (b) { b.href = '/journals/' + BRAND.slug + '/'; b.innerHTML = `${BRAND.inst ? `<img src="${esc(BRAND.inst)}" alt="" style="height:34px;width:auto;margin-right:10px;vertical-align:middle">` : ''}<span class="bj"><b style="color:${esc(BRAND.accent)}">${esc(BRAND.code)}</b><small>${esc(BRAND.publisher || BRAND.name)}</small></span>`; b.classList.add('branded'); }
    const t = document.querySelector('.ptag'); if (t) t.innerHTML = 'Hosted on <b>ACRI Journals</b>';
  }

  // ---------------------------------------------------------------- auth views
  const ONE = '<div class="onebrand" aria-label="ACRI One"><b>ACRI</b><i></i><span>ONE</span></div>';
  function authShell(title, lead, inner) { const one = /ACRI One/.test(title); const bl = BRAND ? `<div class="bmark">${BRAND.inst ? `<img src="${esc(BRAND.inst)}" alt="${esc(BRAND.publisher || '')}">` : ''}<span style="color:${esc(BRAND.accent)}">${esc(BRAND.code)}</span></div>` : ''; app.innerHTML = `<div class="auth panel${BRAND ? ' brandauth' : ''}" ${BRAND ? `style="border-top:4px solid ${esc(BRAND.accent)}"` : ''}>${bl || (one ? ONE : '')}<h1>${title}</h1><p class="lead">${lead}</p><div id="m"></div>${inner}</div>`; }
  const showMsg = (m, cls = 'err') => { $('#m').innerHTML = `<div class="msg ${cls}">${esc(m)}</div>`; };

  function vLogin(q) {
    if (S.token) return go(q.next || '');
    if (BRAND) app.dataset.brand = BRAND.slug;
    authShell(BRAND ? 'Sign in' : 'Sign in with ACRI One', BRAND ? `to <b>${esc(BRAND.name)}</b>${BRAND.publisher ? ', published by ' + esc(BRAND.publisher) : ''}. Authors, reviewers and editors all sign in here.` : 'Your ACRI One account works for authors, reviewers and editors across every ACRI journal.',
      `<form id="f"><div class="f"><label>Email</label><input name="email" type="email" autocomplete="email" required></div>
      <div class="f"><label>Password</label><input name="password" type="password" autocomplete="current-password" required></div>
      <button class="btn btn-primary" style="width:100%;justify-content:center">Sign in</button>
      <div class="links"><a href="#/forgot">Forgot password?</a><a href="#/register">Create an account</a></div>${BRAND ? `<p class="secured">Secured by ${ONE}<span>One account for every journal on ACRI Journals.</span></p>` : ''}</form>`);
    $('#f').onsubmit = (e) => { e.preventDefault(); run(e.submitter, async () => { const r = await api('auth.login', { email: e.target.email.value, password: e.target.password.value }); setSession(r.token, r.user); go(q.next || ''); }).catch(er => showMsg(er.message)); };
  }
  function vRegister() {
    authShell('Create your ACRI One account', 'One account to submit manuscripts, review and serve as an editor across ACRI journals.',
      `<form id="f"><div class="row2"><div class="f"><label>First name</label><input name="given" required></div><div class="f"><label>Last name</label><input name="family" required></div></div>
      <div class="f"><label>Email</label><input name="email" type="email" required></div>
      <div class="row2"><div class="f"><label>Degrees</label><input name="degrees" placeholder="e.g. PhD, MBA"></div><div class="f"><label>ORCID iD</label><input name="orcid" placeholder="0000-0000-0000-0000"></div></div>
      <div class="f"><label>Institution / affiliation</label><input name="affiliation" required></div>
      <div class="f"><label>Password</label><input name="password" type="password" minlength="8" required><small>At least 8 characters.</small></div>
      <label class="chk"><input type="checkbox" name="reviewer"> I am willing to review manuscripts in my area</label>
      <button class="btn btn-primary" style="width:100%;justify-content:center;margin-top:8px">Create account</button>
      <div class="links"><span></span><a href="#/login">I already have an account</a></div></form>`);
    $('#f').onsubmit = (e) => { e.preventDefault(); const f = e.target; run(e.submitter, async () => { const r = await api('auth.register', { given: f.given.value, family: f.family.value, email: f.email.value, degrees: f.degrees.value, orcid: f.orcid.value, affiliation: f.affiliation.value, password: f.password.value, reviewer: f.reviewer.checked }); f.outerHTML = ''; showMsg(r.message, 'ok'); }).catch(er => showMsg(er.message)); };
  }
  function vForgot() {
    authShell('Reset your ACRI One password', 'We will email you a link to choose a new password.', `<form id="f"><div class="f"><label>Email</label><input name="email" type="email" required></div><button class="btn btn-primary">Send reset link</button></form>`);
    $('#f').onsubmit = (e) => { e.preventDefault(); run(e.submitter, async () => { const r = await api('auth.forgot', { email: e.target.email.value }); showMsg(r.message, 'ok'); }).catch(er => showMsg(er.message)); };
  }
  function vReset(q) {
    authShell('Choose a new ACRI One password', '', `<form id="f"><div class="f"><label>New password</label><input name="p" type="password" minlength="8" required></div><button class="btn btn-primary">Save password</button></form>`);
    $('#f').onsubmit = (e) => { e.preventDefault(); run(e.submitter, async () => { const r = await api('auth.reset', { token: q.token, password: e.target.p.value }); showMsg(r.message, 'ok'); setTimeout(() => go('login'), 1500); }).catch(er => showMsg(er.message)); };
  }
  async function vVerify(q) { authShell('Verifying…', '', ''); try { const r = await api('auth.verify', { token: q.token }); authShell('Email verified', '', `<div class="msg ok">${esc(r.message)}</div><a class="btn btn-primary" href="#/login">Sign in</a>`); } catch (e) { showMsg(e.message); } }
  async function vSubscribe(q) { authShell('Newsletter', '', ''); try { const r = await api('public.confirm', { token: q.token, unsubscribe: q.u }); showMsg(r.message, 'ok'); } catch (e) { showMsg(e.message); } }

  // ---------------------------------------------------------------- dashboard
  async function vDash(q) {
    app.innerHTML = '<div class="loading">Loading your dashboard…</div>';
    const d = await api('dash'); S.journals = d.journals; setSession(S.token, d.user);
    const banners = (d.ethicsOpen ? `<div class="msg info" style="display:flex;justify-content:space-between;align-items:center;gap:12px"><span>The Ethics Committee has <b>${d.ethicsOpen} open case${d.ethicsOpen > 1 ? 's' : ''}</b>.</span><a class="btn btn-primary" href="#/ethics">Open the Ethics Committee</a></div>` : '') + (d.jsamNotices ? `<div class="msg err" style="display:flex;justify-content:space-between;align-items:center;gap:12px"><span>JSAM has sent <b>${d.jsamNotices} notice${d.jsamNotices > 1 ? 's' : ''}</b> about your journal.</span><a class="btn btn-primary" href="#/jsam-notice">Read and reply</a></div>` : '');
    const fellowBanner = d.fellowTasks !== undefined ? `<div class="msg info" style="display:flex;justify-content:space-between;align-items:center;gap:12px"><span>Editorial Fellow: ${d.fellowTasks ? `<b>${d.fellowTasks} task${d.fellowTasks > 1 ? 's' : ''}</b> waiting for you.` : 'no tasks waiting right now.'}</span><a class="btn btn-ghost" href="#/fellow">My fellowship tasks</a></div>` : '';
    const tabs = [['author', 'My submissions', d.author]];
    if (d.reviews?.length) tabs.push(['reviews', 'My reviews', d.reviews]);
    if (d.editor) tabs.push(['editor', 'Handling', d.editor]);
    if (d.eic) tabs.push(['eic', 'Editor-in-Chief', d.eic.filter(x => ['with_editor', 'under_review', 'reviews_complete', 'revision'].includes(x.status))]);
    if (d.office) tabs.push(['office', 'Technical check', d.office]);
    if (d.production) tabs.push(['production', 'Production', d.production]);
    const cur = q.tab || (d.office?.length ? 'office' : d.eic ? 'eic' : d.editor?.length ? 'editor' : d.reviews?.some(r => ['invited', 'accepted'].includes(r.status)) ? 'reviews' : 'author');
    const jn = (s) => (d.journals.find(j => j.slug === s) || {}).code || s;
    const table = (k, rows) => {
      if (!rows.length) return `<div class="empty">${k === 'author' ? 'You have no submissions yet. <a href="#/submit">Start a new submission →</a>' : 'Nothing here right now.'}</div>`;
      if (k === 'reviews') return `<table class="list"><thead><tr><th>Manuscript</th><th>Journal</th><th>Status</th><th>Due</th></tr></thead><tbody>${rows.map(r => `<tr class="click" data-go="review?token=${esc(r.token)}"><td><div class="t">${esc(r.title)}</div><div class="meta">${esc(r.subId)}</div></td><td>${esc(jn(r.journal))}</td><td>${st(r.status === 'submitted' ? 'submitted-r' : r.status, r.status)}</td><td>${esc(r.due || '—')}</td></tr>`).join('')}</tbody></table>`;
      return `<table class="list"><thead><tr><th>Manuscript</th><th>Journal</th><th>Status</th><th>Updated</th></tr></thead><tbody>${rows.map(s => `<tr class="click" data-go="${s.status === 'draft' ? 'submit?id=' + esc(s.id) : 'ms/' + esc(s.id)}"><td><div class="t">${esc(s.title)}</div><div class="meta">${s.status === 'draft' ? 'Draft' : esc(s.id)} · ${esc(s.type || '')}${s.version > 1 ? ' · v' + s.version : ''}${k !== 'author' && s.author ? ' · ' + esc(s.author) : ''}</div></td><td>${esc(jn(s.journal))}</td><td>${st(s.status, s.statusLabel)}</td><td class="meta">${fmt(s.updated)}</td></tr>`).join('')}</tbody></table>`;
    };
    app.innerHTML = `<div class="page-h" style="display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap"><div><span class="kicker">Dashboard</span><h1 style="font:600 30px var(--serif);margin:6px 0 0">Welcome, ${esc(d.user.given || d.user.name)}</h1></div><a class="btn btn-primary" href="#/submit">+ New submission</a></div>
      ${banners}${fellowBanner}${d.newMessages ? `<div class="msg info" style="display:flex;justify-content:space-between;align-items:center;gap:12px"><span>You have <b>${d.newMessages} new message${d.newMessages > 1 ? 's' : ''}</b> from the website contact form.</span><a class="btn btn-primary" href="#/admin/messages">Open messages</a></div>` : ''}
      ${(d.pendingAgreements || []).map(a => `<div class="msg info" style="display:flex;justify-content:space-between;align-items:center;gap:12px"><span>You have been appointed <b>${esc(a.role)}</b> of ${esc((d.journals.find(j => j.slug === a.journal) || {}).code || a.journal)}. Please sign the Editorial Agreement to activate your access.</span><a class="btn btn-primary" href="#/agreement?token=${esc(a.token)}">Review & sign</a></div>`).join('')}
      <div class="panel"><div class="tabs">${tabs.map(([k, l, r]) => `<button data-tab="${k}" class="${k === cur ? 'on' : ''}">${l}<span class="n">${r.length}</span></button>`).join('')}</div>${table(cur, (tabs.find(t => t[0] === cur) || tabs[0])[2])}</div><div id="mydocs"></div>`;
    $$('[data-tab]').forEach(b => b.onclick = () => go('?tab=' + b.dataset.tab));
    $$('[data-go]').forEach(r => r.onclick = () => go(r.dataset.go));
    myDocs($('#mydocs'));
  }
  /** My documents (AES 2.6): certificates, the publishing licence of each article, signed agreements and letters of appointment. */
  async function myDocs(box) {
    let r; try { r = await api('my.docs'); } catch (e) { return; }
    if (!box || !box.isConnected || !(r.certificates.length || r.licences.length || r.appointments.length)) return;
    const item = (title, meta, btns) => `<div class="docrow"><div><b>${title}</b><div class="meta">${meta}</div></div><div class="docbtns">${btns}</div></div>`;
    const sec = (h, note, rows) => rows.length ? `<div class="docsec"><h4>${h}</h4>${note ? `<p class="meta">${note}</p>` : ''}${rows.join('')}</div>` : '';
    box.innerHTML = `<div class="panel mydocs"><h3 style="margin-top:0">My documents</h3><p class="meta" style="margin-top:-6px">Your copies, to keep. Each certificate can be checked by anyone at <a href="/verify/" target="_blank">/verify/</a> with its reference number.</p>
      ${sec('Publishing licences', 'What you agreed to when your article was published: CC BY 4.0, you keep copyright, and a published article with a registered DOI stays in the scholarly record (it is corrected or retracted openly, never unpublished).', r.licences.map(l => item(esc(l.title), `${esc(l.id)} · ${esc(l.journal.toUpperCase())}${l.published ? ' · published ' + fmt(l.published) : ''}${l.doi ? ' · DOI ' + esc(l.doi) + (l.registered ? '' : ' (being registered)') : ''}`, `<button class="mini" data-lic="${esc(l.id)}">⤓ Licence (PDF)</button>`)))}
      ${sec('Certificates', '', r.certificates.map(c => item(esc(c.label), `${esc(c.ref)} · ${fmt(c.issuedAt)}${c.about ? ' · ' + esc(c.about) : ''}`, `<button class="mini" data-mdc="${esc(c.id)}">⤓ PDF</button> <a class="mini" href="/verify/?ref=${encodeURIComponent(c.ref)}" target="_blank">Verify ↗</a>`)))}
      ${sec('Appointments', 'Your signed agreement sets out your role, its responsibilities and the policies you agreed to follow.', r.appointments.map(a => item(esc(a.role + (a.title ? ' · ' + a.title : '')) + ' · ' + esc(a.journalName), `${a.start ? fmt(a.start) : ''}${a.end ? ' – ' + fmt(a.end) : ''} · ${esc(a.status)}${a.signedAt ? ' · signed ' + fmt(a.signedAt) : ''}`, `${a.agreement ? `<button class="mini" data-mag="${esc(a.id)}">⤓ Signed agreement</button>` : ''} ${a.letter ? `<button class="mini" data-mal="${esc(a.id)}">⤓ Letter of appointment</button>` : ''} ${a.service ? `<button class="mini" data-mas="${esc(a.id)}">⤓ Certificate of service</button>` : ''} ${a.resignLetter ? `<button class="mini" data-mar="${esc(a.id)}">⤓ Acceptance of resignation</button>` : ''} ${a.status === 'active' && !S.user?.actingAs ? (a.resignation?.status === 'pending' ? `<span class="meta" style="color:#B7791F">Resigning · last day ${fmt(a.resignation.lastDay)}</span> <button class="mini" data-rsw="${esc(a.id)}">Withdraw resignation</button>` : `<button class="mini" data-rs="${esc(a.id)}" data-n="${a.notice}" data-end="${esc(a.end)}" data-role="${esc(a.role)}">Resign…</button>`) : ''}`)))}</div>`;
    const dl = async (b, action, p) => run(b, async () => { const f = await api(action, p); download(f.name, f.mime, f.data); });
    $$('[data-lic]', box).forEach(b => b.onclick = () => dl(b, 'my.licence', { id: b.dataset.lic }));
    $$('[data-mdc]', box).forEach(b => b.onclick = () => dl(b, 'certs.file', { id: b.dataset.mdc }));
    $$('[data-mag]', box).forEach(b => b.onclick = () => dl(b, 'my.appointmentFile', { id: b.dataset.mag }));
    $$('[data-mal]', box).forEach(b => b.onclick = () => dl(b, 'my.appointmentFile', { id: b.dataset.mal, kind: 'letter' }));
    $$('[data-mas]', box).forEach(b => b.onclick = () => dl(b, 'my.appointmentFile', { id: b.dataset.mas, kind: 'service' }));
    $$('[data-mar]', box).forEach(b => b.onclick = () => dl(b, 'my.appointmentFile', { id: b.dataset.mar, kind: 'resignation' }));
    $$('[data-rsw]', box).forEach(b => b.onclick = () => run(b, async () => { if (!confirm('Withdraw your resignation and continue in your role?')) return; const r = await api('my.resignWithdraw', { id: b.dataset.rsw }); toast(r.message); myDocs(box); }));
    $$('[data-rs]', box).forEach(b => b.onclick = () => resignForm(b, box));
  }
  /** Resign from a position, under the resignation policy. */
  function resignForm(b, box) {
    const n = Number(b.dataset.n) || 0, earliest = aesDay(n); // the AES-T day
    $$('.resf', box).forEach(x => x.remove());
    const f = document.createElement('form'); f.className = 'resf panel'; f.style.cssText = 'margin:8px 0 4px;background:#FFFBF2;border:1px solid #F1D9A6';
    f.innerHTML = `<h4 style="margin:0 0 6px">Resign from this position</h4>
      <p class="meta" style="margin:0 0 10px">Under the <a href="/policies/resignation/" target="_blank">resignation policy</a>: ${n ? `this role needs <b>${n} days' notice</b>, so your last day can be ${fmt(earliest)} or later (the office can agree an earlier date)` : 'you can choose any last day from today'}. Until your last day you can withdraw. On that day your access ends, your name is removed from the website, and you receive your Certificate of Editorial Service and a letter accepting your resignation. Your duty of confidentiality continues, and any manuscripts you are handling are handed over to the office.</p>
      <div class="row2"><div class="f"><label>Last day</label><input type="date" name="day" class="inp" min="${earliest}" max="${esc(String(b.dataset.end).slice(0, 10))}" value="${earliest}" required></div>
      <div class="f"><label>Reason <small>(optional, seen by the office)</small></label><input name="reason" class="inp" placeholder="e.g. new responsibilities at my institution"></div></div>
      <label class="chk"><input type="checkbox" name="ok" required> <span>I understand the conditions above.</span></label>
      <div style="display:flex;gap:8px;margin-top:8px"><button class="btn btn-primary">Submit resignation</button><button type="button" class="btn btn-ghost" data-x>Cancel</button></div>`;
    b.closest('.docrow').after(f);
    $('[data-x]', f).onclick = () => f.remove();
    f.onsubmit = (e) => { e.preventDefault(); run(e.submitter, async () => { const r = await api('my.resign', { id: b.dataset.rs, lastDay: f.day.value, reason: f.reason.value, confirm: f.ok.checked }); toast(r.message); myDocs(box); }); };
  }

  // ---------------------------------------------------------------- submission wizard
  async function vSubmit(q) {
    app.innerHTML = '<div class="loading">Loading…</div>';
    const pj = await api('public.journals'); const J = pj.journals.filter(j => !j.closed || q.id); // JSAM: paused, suspended or delisted journals take no new submissions
    let F = { journal: q.journal || '', type: '', subject: [], title: '', subtitle: '', abstract: '', keywords: [], authors: [], affiliations: [], declarations: {}, coverLetter: '', files: [], status: 'draft', version: 1 };
    let id = q.id || null;
    if (id) { const r = await api('sub.get', { id }); F = Object.assign(F, r.sub); if (typeof F.abstract === 'string') { try { F.abstract = JSON.parse(F.abstract); } catch { } } }
    if (!F.authors.length) { const u = S.user; F.affiliations = [{ id: 1, name: u.affiliation || '' }]; F.authors = [{ given: u.given, family: u.family, degrees: u.degrees || '', email: u.email, orcid: u.orcid || '', affiliations: [1], corresponding: true }]; }
    if (id && !['draft', 'returned', 'revision'].includes(F.status)) return go('ms/' + id);
    let step = Number(q.step || 0);
    const STEPS = ['Journal', 'Article', 'Authors', 'Files', 'Declarations', 'Review & submit'];
    const jObj = () => J.find(j => j.slug === F.journal) || {};
    const isRev = F.status === 'revision';

    const collect = () => {
      const f = $('#wf'); if (!f) return;
      const v = (n) => f.elements[n]?.value ?? '';
      if (step === 0) { F.journal = v('journal') || F.journal; F.type = v('type'); F.subject = $$('[name=subject]:checked', f).map(x => x.value); }
      if (step === 1) {
        F.title = v('title'); F.subtitle = v('subtitle'); F.keywords = v('keywords').split(/[;,]/).map(s => s.trim()).filter(Boolean);
        const heads = STRUCT[F.type];
        F.abstract = heads ? { structured: true, sections: heads.map((h, i) => ({ heading: h, text: v('abs' + i).trim() })) } : v('abs');
      }
      if (step === 2) {
        F.affiliations = $$('.aff', f).map((el, i) => ({ id: i + 1, name: el.value.trim() })).filter(a => a.name);
        F.authors = $$('.au-row', f).map((row, i) => ({
          given: $('[data-k=given]', row).value.trim(), family: $('[data-k=family]', row).value.trim(), degrees: $('[data-k=degrees]', row).value.trim(), email: $('[data-k=email]', row).value.trim(), orcid: $('[data-k=orcid]', row).value.trim(),
          affiliations: $$('[data-k=aff]:checked', row).map(x => Number(x.value)), corresponding: $('[data-k=corr]', row).checked,
        }));
      }
      if (step === 4) {
        const d = F.declarations || {};
        ['original', 'ethics', 'consent', 'license'].forEach(k => d[k] = f.elements[k].checked);
        if (f.elements.guardian) { d.guardian = f.elements.guardian.checked; d.supervisor = v('supervisor'); }
        ['contributions', 'conflicts', 'funding', 'ethicsStatement', 'dataSharing', 'aiUse', 'acknowledgments', 'suggested', 'preprint'].forEach(k => d[k] = v(k));
        F.declarations = d; F.coverLetter = v('coverLetter');
      }
    };
    const save = async (quiet) => {
      collect();
      const r = await api('sub.save', { id, sub: F });
      if (!id) { id = r.id; history.replaceState(null, '', '#/submit?id=' + id + '&step=' + step); }
      if (!quiet) toast('Draft saved');
    };
    const goStep = async (n) => { try { await save(true); step = n; draw(); window.scrollTo(0, 0); } catch (e) { toast(e.message, true); } };

    function draw() {
      const j = jObj();
      let body = '';
      if (step === 0) body = `<h2>Choose a journal and article type</h2>
        <div class="f"><label>Journal</label><select name="journal" ${F.status !== 'draft' ? 'disabled' : ''}><option value="">Select a journal…</option>${J.map(x => `<option value="${x.slug}" ${x.slug === F.journal ? 'selected' : ''}>${esc(x.code)} — ${esc(x.name)}</option>`).join('')}</select></div>
        <div class="f"><label>Article type</label><select name="type">${(j.articleTypes || ['Original Research']).map(t => `<option ${t === F.type ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select><small>See word limits in the <a href="/for-authors/#types" target="_blank">author guidelines</a>.</small></div>
        <div class="f"><label>Subject areas</label><div>${(j.subjects || []).map(s => `<label class="chk" style="display:inline-flex;margin-right:16px"><input type="checkbox" name="subject" value="${esc(s)}" ${F.subject?.includes(s) ? 'checked' : ''}>${esc(s)}</label>`).join('') || '<small>Choose a journal first.</small>'}</div></div>`;
      if (step === 1) {
        const heads = STRUCT[F.type]; const ab = F.abstract || '';
        const secText = (h) => (ab.sections || []).find(s => s.heading === h)?.text || '';
        body = `<h2>Title and abstract</h2><div class="f"><label>Title</label><input name="title" value="${esc(F.title)}" maxlength="300" required><small>Specific and informative, under 25 words. Do not include author names.</small></div>
        <div class="f"><label>Subtitle (optional)</label><input name="subtitle" value="${esc(F.subtitle || '')}"></div>
        ${heads ? `<div class="msg info">${esc(F.type)} articles need a structured abstract (350 words maximum).</div>${heads.map((h, i) => `<div class="f"><label>${esc(h)}</label><textarea name="abs${i}" style="min-height:70px">${esc(secText(h))}</textarea></div>`).join('')}`
          : `<div class="f"><label>Abstract</label><textarea name="abs" style="min-height:180px">${esc(typeof ab === 'string' ? ab : (ab.sections || []).map(s => s.text).join('\n\n'))}</textarea></div>`}
        <div class="f"><label>Keywords</label><input name="keywords" value="${esc((F.keywords || []).join('; '))}" placeholder="keyword one; keyword two; …"><small>4–6 keywords separated by semicolons.</small></div>`;
      }
      if (step === 2) body = `<h2>Authors and affiliations</h2><div class="msg info">These details are kept from reviewers (double-blind review). They appear on the published article exactly as you enter them here.</div>
        <h3>Affiliations</h3><div id="affs">${(F.affiliations.length ? F.affiliations : [{ name: '' }]).map((a, i) => `<div class="f" style="flex-direction:row;align-items:center;gap:8px"><b style="width:22px">${i + 1}</b><input class="aff inp" value="${esc(a.name)}" placeholder="Department, Institution, City, Country"><button type="button" class="mini danger" data-rmaff="${i}">✕</button></div>`).join('')}</div>
        <button type="button" class="mini" id="addaff">+ Add affiliation</button>
        <h3 style="margin-top:26px">Authors (in order)</h3>${F.authors.map((a, i) => `<div class="au-row"><div class="hd">Author ${i + 1}<span><button type="button" class="mini" data-up="${i}">↑</button><button type="button" class="mini" data-dn="${i}">↓</button><button type="button" class="mini danger" data-rm="${i}">Remove</button></span></div>
          <div class="row3"><div class="f"><label>First name(s)</label><input data-k="given" value="${esc(a.given)}"></div><div class="f"><label>Last name</label><input data-k="family" value="${esc(a.family)}"></div><div class="f"><label>Degrees</label><input data-k="degrees" value="${esc(a.degrees)}" placeholder="PhD"></div></div>
          <div class="row2"><div class="f"><label>Email</label><input data-k="email" type="email" value="${esc(a.email)}"></div><div class="f"><label>ORCID iD</label><input data-k="orcid" value="${esc(a.orcid)}" placeholder="0000-0000-0000-0000"></div></div>
          <div class="f"><label>Affiliations</label><div>${F.affiliations.map((f, k) => `<label class="chk" style="display:inline-flex;margin-right:14px"><input type="checkbox" data-k="aff" value="${k + 1}" ${(a.affiliations || []).includes(k + 1) ? 'checked' : ''}>${k + 1}. ${esc((f.name || '').slice(0, 40))}</label>`).join('')}</div></div>
          <label class="chk"><input type="radio" name="corr" data-k="corr" ${a.corresponding ? 'checked' : ''}> Corresponding author</label></div>`).join('')}
        <button type="button" class="btn btn-ghost" id="addau">+ Add author</button>`;
      if (step === 3) {
        const files = (F.files || []).filter(f => String(f.version) === String(F.version) || ['figure', 'supplementary'].includes(f.kind) && F.status === 'draft');
        const slot = (kind, title, help, req, multi, accept) => `<div class="slot ${req ? 'req' : ''}"><b>${title}</b><small>${help}</small>
          <div class="files">${files.filter(f => f.kind === kind).map(f => `<div class="file"><span class="nm">${esc(f.name)}</span><span class="meta">${Math.round(f.size / 1024)} KB</span><button type="button" class="mini danger" data-rmf="${f.id}">Remove</button></div>`).join('')}</div>
          <input type="file" data-kind="${kind}" ${multi ? 'multiple' : ''} accept="${accept}" style="margin-top:10px"></div>`;
        body = `<h2>Upload files</h2><p class="meta">Download the <a href="/downloads/ACRI-Journals-Manuscript-Template.docx">manuscript template</a> and <a href="/downloads/ACRI-Journals-Title-Page-Template.docx">title page template</a>. Maximum 25 MB per file.</p>
          ${isRev ? slot('response', 'Response to reviewers', 'A point-by-point response to every reviewer comment (.docx or .pdf).', true, false, '.docx,.pdf') : ''}
          ${slot('manuscript', isRev ? 'Revised anonymised manuscript' : 'Anonymised manuscript', 'Word (.docx) from the template. No author names, affiliations or acknowledgments.', true, false, '.docx')}
          ${isRev ? '' : slot('titlepage', 'Title page', 'Word (.docx): authors, affiliations, corresponding author and declarations.', true, false, '.docx')}
          ${slot('figure', 'Figures', 'One high-resolution file per figure (PNG, JPG, TIFF, SVG or PDF), named Figure1, Figure2…', false, true, '.png,.jpg,.jpeg,.tif,.tiff,.svg,.pdf,.eps')}
          ${slot('supplementary', 'Supplementary material', 'Optional appendices, questionnaires or data.', false, true, '')}
          ${isRev ? '' : slot('cover', 'Cover letter', 'Optional.', false, false, '.docx,.pdf')}`;
      }
      if (step === 4) {
        const d = F.declarations || {};
        const ta = (k, l, help, ph) => `<div class="f"><label>${l}</label><textarea name="${k}" style="min-height:70px" placeholder="${esc(ph || '')}">${esc(d[k] || '')}</textarea>${help ? `<small>${help}</small>` : ''}</div>`;
        body = `<h2>Declarations</h2>
          <label class="chk"><input type="checkbox" name="original" ${d.original ? 'checked' : ''}> This manuscript is original, has not been published before and is not under consideration elsewhere.</label>
          <label class="chk"><input type="checkbox" name="ethics" ${d.ethics ? 'checked' : ''}> The research complies with the ACRI Journals <a href="/policies/ethics/" target="_blank">ethics policy</a>, including ethics approval and informed consent where applicable.</label>
          <label class="chk"><input type="checkbox" name="consent" ${d.consent ? 'checked' : ''}> All authors have approved the manuscript and agreed to its submission.</label>
          ${(J.find(x => x.slug === F.journal) || {}).school ? `<div class="msg info" style="margin:10px 0">This is a school journal. Our <a href="/policies/child-safeguarding/" target="_blank">child safeguarding rules</a> apply to every author under 18.</div>
          <label class="chk"><input type="checkbox" name="guardian" ${d.guardian ? 'checked' : ''}> A parent or guardian of every author under 18 has given written consent to this submission and to publication of the author's name, school and class.</label>
          <div class="f"><label>Supervising teacher or mentor (name, school, email)</label><input name="supervisor" value="${esc(d.supervisor || '')}"></div>` : ''}
          <label class="chk"><input type="checkbox" name="license" ${d.license ? 'checked' : ''}> If accepted, the article will be published open access under CC BY 4.0, and the authors keep copyright.</label>
          <div class="msg info" style="margin:10px 0"><b>Integrity checks.</b> Every version you submit is checked with the ACRI Plagiarism Report and the ACRI AI Check, and is kept in the ACRI index so that later submissions are compared with it. <b>Once a manuscript is in the ACRI index it cannot be removed</b>, even if it is withdrawn or declined. It is never sent to an outside company. <a href="/tools/integrity/" target="_blank">How the checks work</a>.</div>
          <h3>Statements (published with the article)</h3>
          ${ta('contributions', 'Author contributions', 'Use CRediT roles, e.g. "Conceptualization: Shah, Mehta. Formal analysis: Mehta."')}
          ${ta('conflicts', 'Conflict of interest disclosures', '', 'None reported.')}
          ${ta('funding', 'Funding', '', 'None.')}
          ${ta('ethicsStatement', 'Ethics approval', 'Approving body and reference number, or why approval was not needed.')}
          ${ta('dataSharing', 'Data sharing statement')}
          ${ta('aiUse', 'Use of AI tools', 'Describe any generative AI use, or write "None".')}
          ${ta('acknowledgments', 'Acknowledgments')}
          <h3>For the editor (not published)</h3>
          ${ta('suggested', 'Suggested or opposed reviewers', 'Names, emails and reasons (optional).')}
          ${ta('preprint', 'Preprint', 'DOI of any preprint (optional).')}
          <div class="f"><label>Cover letter / message to the editor</label><textarea name="coverLetter">${esc(F.coverLetter || '')}</textarea></div>`;
      }
      if (step === 5) {
        const ab = F.abstract || {};
        body = `<h2>Review and submit</h2><dl class="kv"><dt>Journal</dt><dd>${esc(j.name || '—')}</dd><dt>Type</dt><dd>${esc(F.type)}</dd><dt>Title</dt><dd><b>${esc(F.title)}</b></dd>
          <dt>Abstract</dt><dd>${typeof ab === 'string' ? esc(ab) : (ab.sections || []).map(s => `<p style="margin:0 0 6px"><b>${esc(s.heading)}</b> ${esc(s.text)}</p>`).join('')}</dd>
          <dt>Keywords</dt><dd>${esc((F.keywords || []).join('; '))}</dd>
          <dt>Authors</dt><dd>${F.authors.map(a => esc(`${a.given} ${a.family}${a.corresponding ? ' (corresponding)' : ''}`)).join('; ')}</dd>
          <dt>Files</dt><dd>${(F.files || []).filter(f => String(f.version) === String(F.version)).map(f => esc(KIND[f.kind] + ': ' + f.name)).join('<br>') || '<span style="color:#B42318">No files uploaded</span>'}</dd></dl>
          <div class="msg info" style="margin-top:18px">After you submit you cannot edit the manuscript unless the editorial office returns it to you.</div>
          <button type="button" class="btn btn-green" id="submit">Submit manuscript</button>`;
      }
      app.innerHTML = `<div class="page-h"><span class="kicker">${isRev ? 'Revision ' + F.version + ' · ' + esc(id) : F.status === 'returned' ? 'Corrections · ' + esc(id) : 'New submission'}</span><h1 style="font:600 30px var(--serif);margin:6px 0 0">${esc(F.title || 'Submit a manuscript')}</h1></div>
        <div class="steps">${STEPS.map((s, i) => `<button data-step="${i}" class="${i === step ? 'on' : i < step ? 'done' : ''}"><b>Step ${i + 1}</b>${s}</button>`).join('')}</div>
        <form class="panel" id="wf" onsubmit="return false">${body}
        <div class="actions" style="justify-content:space-between;border-top:1px solid var(--line);padding-top:18px">
          <span>${step > 0 ? '<button type="button" class="btn btn-ghost" id="prev">← Back</button>' : ''}</span>
          <span style="display:flex;gap:10px"><button type="button" class="btn btn-ghost" id="savedraft">Save draft</button>${step < 5 ? '<button type="button" class="btn btn-primary" id="next">Continue →</button>' : ''}</span></div></form>`;
      bind();
    }
    function bind() {
      $$('[data-step]').forEach(b => b.onclick = () => goStep(+b.dataset.step));
      $('#prev')?.addEventListener('click', () => goStep(step - 1));
      $('#next')?.addEventListener('click', (e) => { if (step === 0) { collect(); if (!F.journal) return toast('Choose a journal.', true); } run(e.target, () => goStep(step + 1)); });
      $('#savedraft').onclick = (e) => run(e.target, () => save());
      $('[name=journal]')?.addEventListener('change', () => { collect(); draw(); });
      $('[name=type]')?.addEventListener('change', () => collect());
      $('#addaff')?.addEventListener('click', () => { collect(); F.affiliations.push({ id: F.affiliations.length + 1, name: '' }); draw(); });
      $$('[data-rmaff]').forEach(b => b.onclick = () => { collect(); const i = +b.dataset.rmaff; F.affiliations.splice(i, 1); F.authors.forEach(a => a.affiliations = (a.affiliations || []).filter(x => x !== i + 1).map(x => x > i + 1 ? x - 1 : x)); draw(); });
      $('#addau')?.addEventListener('click', () => { collect(); F.authors.push({ given: '', family: '', degrees: '', email: '', orcid: '', affiliations: [], corresponding: false }); draw(); });
      $$('[data-rm]').forEach(b => b.onclick = () => { collect(); if (F.authors.length > 1) F.authors.splice(+b.dataset.rm, 1); draw(); });
      $$('[data-up]').forEach(b => b.onclick = () => { collect(); const i = +b.dataset.up; if (i > 0) [F.authors[i - 1], F.authors[i]] = [F.authors[i], F.authors[i - 1]]; draw(); });
      $$('[data-dn]').forEach(b => b.onclick = () => { collect(); const i = +b.dataset.dn; if (i < F.authors.length - 1) [F.authors[i + 1], F.authors[i]] = [F.authors[i], F.authors[i + 1]]; draw(); });
      $$('input[type=file][data-kind]').forEach(inp => inp.onchange = async () => {
        try {
          if (!id) await save(true);
          for (const file of inp.files) {
            if (file.size > 25 * 1024 * 1024) { toast(file.name + ' is larger than 25 MB.', true); continue; }
            toast('Uploading ' + file.name + '…');
            const r = await api('sub.upload', { id, kind: inp.dataset.kind, name: file.name, mime: file.type, data: await fileToB64(file) });
            if (['manuscript', 'titlepage', 'cover', 'response'].includes(inp.dataset.kind)) F.files = F.files.filter(f => !(f.kind === inp.dataset.kind && String(f.version) === String(F.version)));
            F.files.push(r.file);
          }
          toast('Uploaded'); draw();
        } catch (e) { toast(e.message, true); }
      });
      $$('[data-rmf]').forEach(b => b.onclick = () => run(b, async () => { await api('sub.removeFile', { fileId: b.dataset.rmf }); F.files = F.files.filter(f => f.id !== b.dataset.rmf); draw(); }));
      $('#submit')?.addEventListener('click', (e) => run(e.target, async () => { await save(true); const r = await api('sub.submit', { id }); toast('Submitted. Your manuscript ID is ' + r.id); go('ms/' + r.id); }));
    }
    draw();
  }

  // ---------------------------------------------------------------- manuscript page
  async function vMs(id) {
    app.innerHTML = '<div class="loading">Loading manuscript…</div>';
    const { sub: s } = await api('sub.get', { id });
    const R = s.role, staff = R !== 'author';
    document.documentElement.style.setProperty('--accent', s.accent || '#0B2545');
    const ab = s.abstract || '';
    const absHtml = typeof ab === 'string' ? `<p>${esc(ab)}</p>` : (ab.sections || []).map(x => `<p style="margin:0 0 8px">${x.heading ? `<b>${esc(x.heading)}</b> ` : ''}${esc(x.text)}</p>`).join('');
    const filesHtml = (s.files || []).sort((a, b) => b.version - a.version).map(f => `<div class="file"><span class="k">v${f.version} · ${esc(KIND[f.kind] || f.kind)}</span><span class="nm">${esc(f.name)}</span><button class="mini" data-dl="${f.id}">Download</button>${/\.docx$/i.test(f.name) ? `<button class="mini" data-pdf="${f.id}">PDF</button>` : ''}</div>`).join('') || '<div class="empty">No files.</div>';
    const authors = (s.authors || []).map(a => `${esc(a.given)} ${esc(a.family)}${a.degrees ? ', ' + esc(a.degrees) : ''}${a.corresponding ? ' <span class="meta">(corresponding · ' + esc(a.email) + ')</span>' : ''}`).join('<br>');

    // Reviews
    let revHtml = '';
    if (staff) {
      revHtml = (s.reviews || []).length ? s.reviews.slice().sort((a, b) => b.version - a.version || a.number - b.number).map(r => `<div class="rev"><div class="hd"><span><b>Reviewer ${r.number}</b> · v${r.version} · ${esc(r.reviewer?.name || '')} <span class="meta">${esc(r.reviewer?.email || '')}</span></span>${st(r.status === 'submitted' ? 'submitted-r' : r.status, r.status)}</div>
        <div class="meta">Invited ${fmt(r.invitedAt)}${r.due ? ' · due ' + esc(r.due) : ''}${r.submittedAt ? ' · submitted ' + fmt(r.submittedAt) : ''}${r.reminders ? ' · ' + r.reminders + ' reminder(s)' : ''}</div>
        ${r.ethicsFlag ? `<div class="msg err" style="margin:10px 0 0"><b>Ethics Committee requested by this reviewer.</b> ${esc(r.ethicsReason || '')}</div>` : ''}${r.status === 'submitted' ? `<p style="margin:10px 0 0"><b>Recommendation:</b> ${esc(DEC[r.recommendation] || r.recommendation)}${r.scores ? ' · ' + Object.entries(r.scores).map(([k, v]) => esc(k) + ' ' + esc(v) + '/5').join(', ') : ''}</p><div class="txt">${esc(r.toAuthor)}</div>${r.toEditor ? `<p class="meta" style="margin:10px 0 0"><b>Confidential to editor:</b></p><div class="txt" style="background:#FFF8E1">${esc(r.toEditor)}</div>` : ''}` : ''}
        ${['invited', 'accepted'].includes(r.status) && ['admin', 'eic', 'editor'].includes(R) ? `<div class="actions" style="margin-top:10px"><button class="mini" data-rv="remind" data-id="${r.id}">Send reminder</button><button class="mini" data-rv="extend" data-id="${r.id}">Extend due date</button><button class="mini danger" data-rv="cancel" data-id="${r.id}">Cancel</button></div>` : ''}</div>`).join('') : '<div class="empty">No reviewers invited yet.</div>';
    } else if ((s.reviews || []).length) {
      revHtml = s.reviews.map(r => `<div class="rev"><b>Reviewer ${r.number}</b> <span class="meta">· version ${r.version}</span><div class="txt">${esc(r.toAuthor)}</div></div>`).join('');
    }
    const hist = (s.history || []).slice().reverse().map(h => `<li><div><b>${esc(String(h.action).replace(/_/g, ' '))}</b>${h.by ? ' · ' + esc(h.by) : ''}</div><div class="ts">${fmtT(h.ts)}</div>${h.detail ? `<div class="d">${esc(h.detail)}</div>` : ''}</li>`).join('');

    // Action panels
    const A = [];
    if (R === 'author') {
      if (['returned', 'revision'].includes(s.status)) A.push(`<div class="panel"><h3>${s.status === 'revision' ? 'Revision requested' : 'Corrections needed'}</h3><p style="font-size:14px">${s.status === 'revision' ? 'Read the decision letter and reviewer comments, then upload your revised manuscript and a response to the reviewers.' : 'Please make the corrections listed in the history and resubmit.'}</p><a class="btn btn-accent" href="#/submit?id=${esc(s.id)}&step=3">Open submission</a></div>`);
      if (s.status === 'accepted') A.push(`<div class="panel"><h3>Final files</h3><p style="font-size:14px">Congratulations on your acceptance${s.doi ? `. Your DOI is reserved: <b>${esc(s.doi)}</b>` : ''}. Upload the final, non-anonymised manuscript (.docx, from the template) and each figure as a high-resolution file.</p>
        <div class="slot req"><b>Final manuscript (.docx)</b><input type="file" data-up="final" accept=".docx"></div><div class="slot"><b>Final figures</b><small>Figure1.png, Figure2.png…</small><input type="file" data-up="final_figure" multiple accept=".png,.jpg,.jpeg,.tif,.tiff,.svg,.pdf,.eps"></div>
        ${s.flags?.finalReady ? '<div class="msg ok">Final files submitted. The editorial office will prepare your proofs.</div>' : '<button class="btn btn-green" id="finalsub">Submit final files</button>'}</div>`);
      if (s.status === 'proof') A.push(`<div class="panel"><h3>Check your proofs</h3><p style="font-size:14px">Check names, affiliations, figures, tables and references in both versions.</p><div class="actions" style="margin-top:0"><a class="btn btn-ghost" target="_blank" href="${esc(s.proofUrl)}">Web proof ↗</a><a class="btn btn-ghost" target="_blank" href="${esc(s.proofPdf)}">PDF proof ↗</a></div>
        <div class="f" style="margin-top:16px"><label>Corrections (if any)</label><textarea id="pnote" placeholder="Section, paragraph, current text → corrected text"></textarea></div><div class="actions"><button class="btn btn-green" id="papprove">Approve proofs</button><button class="btn btn-ghost" id="pcorr">Send corrections</button></div></div>`);
      if (s.status === 'published') A.push(`<div class="panel"><h3>Published</h3><a class="btn btn-accent" target="_blank" href="${esc(s.articleUrl)}">View article ↗</a>${s.doi ? `<p class="meta" style="margin-top:10px">DOI: <a href="https://doi.org/${esc(s.doi)}">${esc(s.doi)}</a></p>` : ''}<h3 style="margin-top:18px">Certificates of publication</h3><p class="meta">Signed on the ACRI Journals letterhead, one for each author.</p><div style="display:flex;gap:8px;flex-wrap:wrap">${(s.authors || []).map((a, n) => `<button class="btn btn-ghost" data-cert="${n}">⤓ ${esc(((a.given || '') + ' ' + (a.family || '')).trim())}</button>`).join('')}</div></div>`);
      if (!['published', 'withdrawn', 'rejected', 'desk_rejected', 'production', 'proof', 'proof_approved'].includes(s.status)) A.push(`<div class="panel"><button class="mini danger" id="withdraw">Withdraw manuscript</button></div>`);
    }
    // Ethics Committee
    const E = s.ethics;
    if (staff && E) A.push(`<div class="panel" style="border-top:3px solid ${E.blocking ? '#B42318' : '#1F7A4D'}"><h3>Ethics Committee</h3><p style="font-size:14px">${esc(E.ref)} · <b>${esc(E.statusLabel)}</b>${E.decision ? '<br>Decision: ' + esc(E.decision) : ''}</p>${E.blocking ? '<p class="meta">The manuscript cannot be accepted or sent to production until the committee gives its go-ahead. Peer review, revision and rejection are not affected.</p>' : ''}${E.reason ? `<div class="txt" style="font-size:13px;white-space:pre-wrap">${esc(E.reason)}</div>` : ''}<a class="mini" href="#/ethics/${esc(E.id)}">Open the case</a></div>`);
    if (['admin', 'office', 'eic', 'senior', 'editor'].includes(R) && !(E && E.blocking) && !['published', 'rejected', 'desk_rejected', 'withdrawn', 'draft'].includes(s.status)) A.push(`<div class="panel"><h3>Refer to the Ethics Committee</h3><p class="meta">Ask the ACRI Research Ethics Committee for an additional go-ahead on the ethics of the research. The manuscript cannot then be accepted until the committee decides.</p><div class="f"><textarea id="ecref" style="min-height:70px" placeholder="What is the concern?"></textarea></div><button class="mini" id="ecrefb">Refer</button></div>`);
    if (R === 'author' && E) A.push(`<div class="panel"><h3>Ethics Committee</h3><p style="font-size:14px">The ACRI Research Ethics Committee is looking at the ethics of this research (${esc(E.ref)}): <b>${esc(E.statusLabel)}</b>.</p>${E.status === 'awaiting_author' ? '<p class="meta">The committee has asked you for information.</p>' : ''}<a class="btn btn-ghost" href="#/ethics/${esc(E.id)}">${E.status === 'awaiting_author' ? 'Reply to the committee' : 'View'}</a></div>`);
    if (['admin', 'office'].includes(R) && s.status === 'submitted') A.push(`<div class="panel"><h3>Technical check</h3><p style="font-size:14px">Check: template used, anonymised, title page complete, figures readable, references formatted, declarations complete, similarity check.</p><div class="f"><label>Note</label><textarea id="tnote" placeholder="Required when returning to the author"></textarea></div><div class="actions"><button class="btn btn-green" id="tpass">Pass → send to EIC</button><button class="btn btn-ghost" id="tret">Return to author</button></div></div>`);
    if (['admin', 'eic'].includes(R) && ['with_editor', 'under_review', 'reviews_complete', 'revision'].includes(s.status)) A.push(`<div class="panel"><h3>Handling editor</h3><p style="font-size:14px">${s.editor ? 'Current: <b>' + esc(s.editor.name) + '</b>' : 'Not assigned.'}</p><div class="f"><select id="edsel">${(s.boardMembers || []).map(b => `<option value="${b.id}" ${s.editor?.id === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></div><button class="btn btn-ghost" id="assign">Assign</button></div>`);
    if (['admin', 'eic', 'editor'].includes(R) && ['with_editor', 'under_review', 'reviews_complete'].includes(s.status)) A.push(`<div class="panel"><h3>Invite a reviewer</h3><div class="f"><input id="rvemail" class="inp" type="email" placeholder="Reviewer email"></div><div class="row2"><div class="f"><input id="rvgiven" class="inp" placeholder="First name"></div><div class="f"><input id="rvfamily" class="inp" placeholder="Last name"></div></div><div class="f"><input id="rvaff" class="inp" placeholder="Affiliation"></div><button class="btn btn-primary" id="invite">Send invitation</button><label class="chk" style="margin-top:6px;font-size:13px"><input type="checkbox" id="rvforce"> Invite anyway (ignore the reviewer's pause or limit)</label>${(s.boardMembers || []).length ? `<div class="meta" style="margin-top:10px">Board members (click to use): ${(s.boardMembers || []).map(b => `<button type="button" class="mini" data-bm="${esc(b.email)}" title="${b.paused ? 'Paused until ' + b.paused : 'Reviews in ' + b.reviewDays + ' days, max ' + b.reviewMax + ' at a time'}">${esc(b.name)}${b.paused ? ' (paused)' : ' · ' + b.reviewDays + 'd'}</button>`).join(' ')}</div>` : ''}${(s.reviewerPool || []).length ? `<div class="meta" style="margin-top:8px">Reviewer pool (applied and accepted): ${s.reviewerPool.map(b => `<button type="button" class="mini" data-bm="${esc(b.email)}" title="${esc(b.expertise)}">${esc(b.name)}</button>`).join(' ')}</div>` : ''}<p class="meta" style="margin:10px 0 0">Names are only needed for people without an ACRI Journals account.</p></div>`);
    if (R === 'editor' && ['under_review', 'reviews_complete'].includes(s.status)) A.push(`<div class="panel"><h3>Recommendation to EIC</h3><div class="f"><select id="recsel">${Object.entries(DEC).filter(([k]) => k !== 'desk_reject').map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div><div class="f"><textarea id="recnote" placeholder="Reasoning"></textarea></div><button class="btn btn-ghost" id="recommend">Send recommendation</button></div>`);
    if (s.canDecide && ['with_editor', 'under_review', 'reviews_complete'].includes(s.status)) A.push(`<div class="panel"><h3>Decision</h3><div class="f"><select id="decsel">${Object.entries(DEC).filter(([k]) => k !== 'desk_reject' || s.status === 'with_editor').map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div><div class="f"><label>Letter to the author</label><textarea id="decletter" style="min-height:160px"></textarea></div><label class="chk"><input type="checkbox" id="increv" checked> Include reviewer comments</label>${s.ethics?.blocking ? '<div class="msg err">Accept is not available while the Ethics Committee case is open.</div>' : ''}<button class="btn btn-accent" id="decide">Send decision</button></div>`);
    if (['admin', 'office'].includes(R) && ['accepted', 'production', 'proof', 'proof_approved', 'published'].includes(s.status)) A.push(`<div class="panel"><h3>Production</h3><dl class="kv" style="grid-template-columns:90px 1fr;font-size:13.5px"><dt>DOI</dt><dd>${s.doi ? esc(s.doi) : '<i>not reserved</i>'}</dd><dt>Final files</dt><dd>${s.flags?.finalReady ? 'received' : 'awaiting author'}</dd>${s.proofUrl ? `<dt>Proof</dt><dd><a target="_blank" href="${esc(s.proofUrl)}">web</a> · <a target="_blank" href="${esc(s.proofPdf)}">PDF</a></dd>` : ''}</dl>
      <div class="actions">${!s.doi ? '<button class="mini" id="reserve">Reserve DOI</button>' : ''}${['accepted', 'production', 'proof'].includes(s.status) ? `<button class="mini" id="psend">${s.status === 'accepted' ? 'Send to production' : 'Re-run conversion'}</button>` : ''}${s.status === 'production' ? '<button class="mini" id="pcheck">Check proof status</button>' : ''}${['proof', 'proof_approved', 'published'].includes(s.status) ? '<button class="mini" id="psrc">Edit article source</button>' : ''}</div>
      ${['proof', 'proof_approved'].includes(s.status) ? `<h3>Publish</h3><div class="row2"><div class="f"><label>Volume</label><input id="pvol" class="inp" placeholder="blank = New Online"></div><div class="f"><label>Issue</label><input id="piss" class="inp"></div></div><div class="f"><label>Publication date</label><input id="pdate" class="inp" type="date" value="${aesDay()}"></div><label class="chk"><input type="checkbox" id="pfeat"> Feature on the home page</label>${s.status === 'proof' ? '<div class="msg info">The author has not approved the proofs yet.</div>' : ''}<button class="btn btn-green" id="publish">Publish article</button>` : ''}
      ${s.status === 'published' ? `<div class="actions"><a class="btn btn-ghost" target="_blank" href="${esc(s.articleUrl)}">View live ↗</a>${s.doiState?.registered || s.doiState?.connected === false ? '' : `<button class="btn btn-primary" id="regdoi">${s.doiState?.tries ? 'Try Zenodo again now' : 'Register DOI on Zenodo'}</button>`}</div>${doiBox(s.doiState)}` : ''}<div id="srcbox"></div></div>`);
    if (staff) A.push(`<div class="panel"><h3>Internal note</h3><div class="f"><textarea id="note" style="min-height:70px" placeholder="Visible to editors only"></textarea></div><button class="mini" id="addnote">Add note</button></div>`);

    const d = s.declarations || {};
    app.innerHTML = `<div class="crumbs"><a href="#/">Dashboard</a> › ${esc(s.journalCode)} › ${esc(s.id)}</div>
      <div class="page-h"><span class="kicker" style="color:${esc(s.accent)}">${esc(s.journalCode)} · ${esc(s.type)} · v${s.version}</span><h1 style="font:600 30px/1.25 var(--serif);margin:8px 0 10px">${esc(s.title)}</h1>${st(s.status, s.statusLabel)} <span class="meta">${esc(s.id)}${s.submittedAt ? ' · submitted ' + fmt(s.submittedAt) : ''}</span></div>
      <div class="dgrid"><div>
        <div class="panel"><div class="tabs"><button class="on" data-t="ov">Overview</button><button data-t="files">Files</button><button data-t="rev">Reviews${(s.reviews || []).length ? `<span class="n">${s.reviews.length}</span>` : ''}</button>${staff ? '<button data-t="decl">Declarations</button>' : ''}</div>
          <div data-p="ov"><h3>Abstract</h3>${absHtml}<h3>Keywords</h3><p>${esc((s.keywords || []).join('; '))}</p><h3>Authors</h3><p>${authors}</p>${staff && s.coverLetter ? `<h3>Cover letter</h3><div class="txt" style="white-space:pre-wrap">${esc(s.coverLetter)}</div>` : ''}</div>
          <div data-p="files" hidden><div class="files">${filesHtml}</div></div>
          <div data-p="rev" hidden>${revHtml || '<div class="empty">Reviewer comments appear here after the editor\'s decision.</div>'}</div>
          ${staff ? `<div data-p="decl" hidden><dl class="kv">${[['Contributions', d.contributions], ['Conflicts', d.conflicts], ['Funding', d.funding], ['Ethics', d.ethicsStatement], ['Data sharing', d.dataSharing], ['AI use', d.aiUse], ['Suggested reviewers', d.suggested], ['Preprint', d.preprint]].map(([k, v]) => `<dt>${k}</dt><dd style="white-space:pre-wrap">${esc(v || '—')}</dd>`).join('')}</dl></div>` : ''}
        </div>
      </div><aside class="side">${A.join('')}<div id="icp"></div><div id="sefp"></div><div id="fellowp"></div><div class="panel"><h3>History</h3><ul class="tl">${hist || '<li>No activity yet.</li>'}</ul></div></aside></div>`;

    // bindings
    $$('[data-t]').forEach(b => b.onclick = () => { $$('[data-t]').forEach(x => x.classList.toggle('on', x === b)); $$('[data-p]').forEach(p => p.hidden = p.dataset.p !== b.dataset.t); });
    $$('[data-dl],[data-pdf]').forEach(b => b.onclick = () => run(b, async () => { const r = await api('file.get', { fileId: b.dataset.dl || b.dataset.pdf, pdf: !!b.dataset.pdf }); download(r.name, r.mime, r.data); }));
    $$('[data-cert]').forEach(b => b.onclick = () => run(b, async () => { const r = await api('cert.get', { subId: id, author: Number(b.dataset.cert) }); download(r.name, r.mime, r.data); }));
    const act = (sel, fn) => $(sel)?.addEventListener('click', (e) => run(e.target, fn).then(() => vMs(id)).catch(() => { }));
    act('#tpass', () => api('ed.tech', { id, pass: true, note: $('#tnote').value }));
    act('#tret', () => api('ed.tech', { id, pass: false, note: $('#tnote').value }));
    act('#assign', () => api('ed.assign', { id, editorId: $('#edsel').value }));
    act('#invite', async () => { const ip = { id, email: $('#rvemail').value, given: $('#rvgiven').value, family: $('#rvfamily').value, affiliation: $('#rvaff').value, force: !!$('#rvforce')?.checked };
      try { await api('ed.invite', ip); } catch (e) { if (!/give the reason/.test(e.message)) throw e; const why = prompt(e.message.replace(/ To invite anyway.*/, '') + '\n\nWhy invite anyway? (recorded, and shown to JSAM)'); if (!why) throw new Error('Cancelled'); await api('ed.invite', Object.assign(ip, { forceReason: why })); }
      toast('Invitation sent'); });
    $$('[data-bm]').forEach(b => b.onclick = () => { $('#rvemail').value = b.dataset.bm; $('#rvemail').focus(); });
    act('#recommend', () => api('ed.note', { id, recommend: $('#recsel').value, note: $('#recnote').value }));
    act('#decide', () => { if (!confirm('Send this decision to the authors now?')) throw new Error('Cancelled'); return api('ed.decide', { id, decision: $('#decsel').value, letter: $('#decletter').value, includeReviews: $('#increv').checked }); });
    act('#addnote', () => api('ed.note', { id, note: $('#note').value }));
    act('#ecrefb', () => api('ec.refer', { id, reason: $('#ecref').value }).then(r => toast(r.message)));
    act('#withdraw', () => { const r = prompt('Reason for withdrawing (sent to the editorial office):'); if (r === null) throw new Error('Cancelled'); return api('sub.withdraw', { id, reason: r }); });
    act('#finalsub', () => api('sub.final', { id }));
    if (staff) { fellowPanel(id); sefPanel(s); }
    icPanel(s, staff);
    act('#papprove', () => api('sub.proof', { id, approve: true }));
    act('#pcorr', () => api('sub.proof', { id, approve: false, note: $('#pnote').value }).then(() => toast('Corrections sent')));
    act('#reserve', () => api('prod.reserve', { id }));
    act('#psend', () => api('prod.send', { id }).then(r => toast(r.message)));
    act('#pcheck', () => api('prod.check', { id }).then(r => { const it = r.items?.[0] || {}; if (it.ready) return toast('Proofs sent to author.'); const b = r.build; const failed = b && b.conclusion === 'failure'; toast(failed ? 'The website build FAILED, so the proof was not made. Open GitHub → Actions to see why.' : (it.stage || 'Not ready yet.') + (b ? ' Build: ' + b.status + (b.conclusion ? ' / ' + b.conclusion : '') : ''), failed); if (failed && b.url) window.open(b.url, '_blank'); }));
    act('#publish', () => { if (!confirm('Publish this article now? It will be public in a few minutes.')) throw new Error('Cancelled'); const pp = { id, volume: $('#pvol').value, issue: $('#piss').value, published: $('#pdate').value, featured: $('#pfeat').checked }; return withExemption(pp, () => api('prod.publish', pp)).then(r => toast(r.message)); });
    act('#regdoi', () => api('prod.doi', { id }).then(r => toast('DOI registered: ' + r.doi)));
    $$('[data-rv]').forEach(b => b.onclick = () => run(b, async () => { const op = b.dataset.rv; let due; if (op === 'extend') { due = prompt('New due date (YYYY-MM-DD):'); if (!due) return; } if (op === 'cancel' && !confirm('Cancel this review?')) return; await api('ed.review', { reviewId: b.dataset.id, op, due }); toast('Done'); vMs(id); }));
    $$('input[data-up]').forEach(inp => inp.onchange = async () => { try { for (const f of inp.files) { toast('Uploading ' + f.name + '…'); await api('sub.upload', { id, kind: inp.dataset.up, name: f.name, mime: f.type, data: await fileToB64(f) }); } toast('Uploaded'); vMs(id); } catch (e) { toast(e.message, true); } });
    $('#psrc')?.addEventListener('click', (e) => run(e.target, async () => {
      const r = await api('prod.source', { id });
      $('#srcbox').innerHTML = `<h3>article.json</h3><textarea class="inp code" id="srcA">${esc(r.article)}</textarea><h3>body.html</h3><textarea class="inp code" id="srcB">${esc(r.body)}</textarea><button class="btn btn-primary" id="srcsave" style="margin-top:10px">Save & rebuild</button>`;
      $('#srcsave').onclick = (ev) => run(ev.target, async () => { await api('prod.saveSource', { id, article: $('#srcA').value, body: $('#srcB').value }); toast('Saved. The site is rebuilding.'); });
    }));
  }

  // ---------------------------------------------------------------- reviewer
  async function vReview(q) {
    app.innerHTML = '<div class="loading">Loading review…</div>';
    const { review: r } = await api('rev.get', { token: q.token });
    const m = r.ms; document.documentElement.style.setProperty('--accent', m.accent || '#0B2545');
    const ab = m.abstract || '';
    const absHtml = typeof ab === 'string' ? `<p>${esc(ab)}</p>` : (ab.sections || []).map(x => `<p style="margin:0 0 8px">${x.heading ? `<b>${esc(x.heading)}</b> ` : ''}${esc(x.text)}</p>`).join('');
    const head = `<div class="page-h"><span class="kicker" style="color:${esc(m.accent)}">${esc(m.code)} · Peer review · ${esc(m.id)}${r.version > 1 ? ' (revision ' + r.version + ')' : ''}</span><h1 style="font:600 28px/1.25 var(--serif);margin:8px 0 10px">${esc(m.title)}</h1>${st(r.status === 'submitted' ? 'submitted-r' : r.status, r.status)}${r.due ? ` <span class="meta">Due ${esc(r.due)}</span>` : ''}</div>`;
    if (r.status === 'invited') {
      app.innerHTML = head + `<div class="dgrid"><div class="panel"><h2>Invitation to review</h2><p class="meta">${esc(m.type)} · ${esc(m.journal)}</p><h3>Abstract</h3>${absHtml}<p><b>Keywords:</b> ${esc((m.keywords || []).join('; '))}</p></div>
        <aside class="side"><div class="panel"><h3>Your response</h3><p style="font-size:14px">If you accept, the report is due in 21 days. Please decline if you have a conflict of interest.</p>
        <button class="btn btn-green" id="acc" style="width:100%;justify-content:center;${q.a === 'decline' ? 'opacity:.6' : ''}">Accept invitation</button>
        <div class="f" style="margin-top:16px"><label>If declining: reason (optional)</label><textarea id="why" style="min-height:60px"></textarea></div><div class="f"><label>Suggest another reviewer (optional)</label><input id="sug" class="inp" placeholder="Name and email"></div>
        <button class="btn btn-ghost" id="dec" style="width:100%;justify-content:center">Decline invitation</button></div></aside></div>`;
      $('#acc').onclick = (e) => run(e.target, async () => { await api('rev.respond', { token: q.token, accept: true }); toast('Thank you! The manuscript is now available.'); go('review?token=' + q.token); });
      $('#dec').onclick = (e) => run(e.target, async () => { await api('rev.respond', { token: q.token, accept: false, reason: $('#why').value, suggest: $('#sug').value }); app.innerHTML = head + '<div class="panel"><div class="msg ok">Thank you for letting us know. You have declined this invitation.</div></div>'; });
      return;
    }
    if (['declined', 'expired'].includes(r.status)) { app.innerHTML = head + '<div class="panel"><div class="msg info">This invitation is closed. Thank you.</div></div>'; return; }
    const sc = r.scores || {}, ro = r.status === 'submitted';
    const crit = [['originality', 'Originality'], ['methods', 'Methodology'], ['analysis', 'Analysis & evidence'], ['clarity', 'Clarity'], ['relevance', 'Relevance to journal']];
    app.innerHTML = head + `<div class="dgrid"><div>
      <div class="panel"><div class="tabs"><button class="on" data-t="ms">Manuscript</button><button data-t="info">Abstract</button><button data-t="form">Your report</button>${r.others ? '<button data-t="others">Other reviews</button>' : ''}</div>
        <div data-p="ms"><div class="files" style="margin-bottom:14px">${(r.files || []).map(f => `<div class="file"><span class="k">${esc(KIND[f.kind] || f.kind)}</span><span class="nm">${esc(f.name)}</span><button class="mini" data-view="${f.id}">Open</button></div>`).join('')}</div><div class="viewer" id="viewer"><div class="empty" style="color:#ddd">Choose a file to open it here.</div></div><p class="meta" style="margin-top:8px">The manuscript is confidential. It opens in this secure viewer and cannot be downloaded.</p></div>
        <div data-p="info" hidden><h3>Abstract</h3>${absHtml}</div>
        <div data-p="form" hidden><form id="rf">
          <h3>Scores (1 = poor, 5 = excellent)</h3><div class="scores">${crit.map(([k, l]) => `<div class="f"><label>${l}</label><select name="${k}" ${ro ? 'disabled' : ''}><option value="">–</option>${[1, 2, 3, 4, 5].map(n => `<option ${String(sc[k]) === String(n) ? 'selected' : ''}>${n}</option>`).join('')}</select></div>`).join('')}</div>
          <h3>Recommendation</h3><div class="f"><select name="recommendation" ${ro ? 'disabled' : ''}><option value="">Choose…</option>${['accept', 'minor', 'major', 'reject'].map(k => `<option value="${k}" ${r.recommendation === k ? 'selected' : ''}>${DEC[k]}</option>`).join('')}</select></div>
          <div class="f"><label>Comments to the authors</label><textarea name="toAuthor" style="min-height:260px" ${ro ? 'readonly' : ''} placeholder="Summary of the paper and its contribution; major concerns; minor points (cite sections, tables or lines).">${esc(r.toAuthor || '')}</textarea><small>Shared with the authors anonymously. Do not include your name.</small></div>
          <div class="f"><label>Confidential comments to the editor</label><textarea name="toEditor" ${ro ? 'readonly' : ''}>${esc(r.toEditor || '')}</textarea></div>
          <div class="rbox" style="margin:6px 0 14px"><label class="chk"><input type="checkbox" name="ethicsFlag" ${r.ethics?.flag ? 'checked' : ''} ${ro ? 'disabled' : ''}> This manuscript needs an additional go-ahead from the <b>Ethics Committee</b></label><p class="meta" style="margin:4px 0 8px">Tick this if you have concerns about the ethics of the research: for example consent, approval by an ethics committee, risk to participants, research with children, or privacy. When you submit, the ACRI Research Ethics Committee reviews it, and the manuscript cannot be accepted until the committee gives its go-ahead. Your identity is not shared with the authors.</p><div class="f" ${r.ethics?.flag ? '' : 'hidden'} id="ethwhy"><label>What is the concern?</label><textarea name="ethicsReason" ${ro ? 'readonly' : ''} placeholder="e.g. Participants are school students but there is no mention of parental consent or school approval.">${esc(r.ethics?.reason || '')}</textarea></div></div>
          ${ro ? '<div class="msg ok">Report submitted. Thank you.</div>' : '<div class="actions"><button type="button" class="btn btn-ghost" id="rsave">Save draft</button><button type="button" class="btn btn-green" id="rsubmit">Submit report</button></div>'}
        </form></div>
        ${r.others ? `<div data-p="others" hidden>${r.others.map(o => `<div class="rev"><b>Reviewer ${o.number}</b> · ${esc(DEC[o.recommendation] || '')}<div class="txt">${esc(o.toAuthor)}</div></div>`).join('') || '<div class="empty">No other reviews.</div>'}</div>` : ''}
      </div></div>
      <aside class="side"><div class="panel"><h3>Guidance</h3><p style="font-size:14px">Assess whether the question matters, whether the methods answer it, whether the conclusions follow from the evidence, and whether the paper is clearly written. Be specific and constructive.</p><a href="/for-reviewers/" target="_blank">Reviewer guidelines ↗</a></div></aside></div>`;
    $$('[data-t]').forEach(b => b.onclick = () => { $$('[data-t]').forEach(x => x.classList.toggle('on', x === b)); $$('[data-p]').forEach(p => p.hidden = p.dataset.p !== b.dataset.t); });
    $$('[data-view]').forEach(b => b.onclick = () => run(b, async () => { const f = await api('rev.file', { token: q.token, fileId: b.dataset.view }); await showPdf(f); }));
    const payload = (submit) => { const f = $('#rf'); return { token: q.token, submit, scores: Object.fromEntries(crit.map(([k]) => [k, f.elements[k].value])), recommendation: f.recommendation.value, toAuthor: f.toAuthor.value, toEditor: f.toEditor.value, ethics: { flag: f.ethicsFlag.checked, reason: f.ethicsReason.value } }; };
    const ef = $('#rf')?.elements.ethicsFlag; if (ef) ef.onchange = () => { $('#ethwhy').hidden = !ef.checked; };
    $('#rsave')?.addEventListener('click', (e) => run(e.target, async () => { await api('rev.save', payload(false)); toast('Draft saved'); }));
    $('#rsubmit')?.addEventListener('click', (e) => { if (!confirm('Submit your report? You will not be able to edit it afterwards.')) return; run(e.target, async () => { await api('rev.save', payload(true)); toast('Thank you, your report has been submitted.'); vReview(q); }); });
    if (r.files?.length && !ro) $('[data-view]')?.click();
  }
  async function showPdf(f) {
    const v = $('#viewer'); v.innerHTML = '<div class="empty" style="color:#ddd">Rendering…</div>';
    if (!/pdf/i.test(f.mime)) { if (/^image\//.test(f.mime)) { v.innerHTML = `<img src="data:${f.mime};base64,${f.data}" style="max-width:100%;display:block;margin:auto" oncontextmenu="return false">`; } else v.innerHTML = '<div class="empty" style="color:#ddd">This file type cannot be previewed.</div>'; return; }
    if (!window.pdfjsLib) {
      await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
    const bytes = Uint8Array.from(atob(f.data), c => c.charCodeAt(0));
    const doc = await pdfjsLib.getDocument({ data: bytes }).promise;
    v.innerHTML = '';
    v.oncontextmenu = () => false;
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i), vp = page.getViewport({ scale: 1.6 });
      const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; v.appendChild(c);
      await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    }
  }

  // ---------------------------------------------------------------- profile
  async function vProfile() {
    const { user: u } = await api('auth.me');
    app.innerHTML = `<div class="page-h"><span class="kicker">Account</span><h1 style="font:600 30px var(--serif);margin:6px 0 0">Your profile</h1></div><form class="panel" id="pf" style="max-width:760px">
      <div class="row3"><div class="f"><label>First name</label><input name="given" value="${esc(u.given)}"></div><div class="f"><label>Last name</label><input name="family" value="${esc(u.family)}"></div><div class="f"><label>Degrees</label><input name="degrees" value="${esc(u.degrees)}"></div></div>
      <div class="row2"><div class="f"><label>Affiliation</label><input name="affiliation" value="${esc(u.affiliation)}"></div><div class="f"><label>ORCID iD</label><input name="orcid" value="${esc(u.orcid)}"></div></div>
      <div class="row2"><div class="f"><label>Country</label><input name="country" value="${esc(u.country)}"></div><div class="f"><label>Phone</label><input name="phone" value="${esc(u.phone)}"></div></div>
      <div class="row2"><div class="f"><label>Designation</label><input name="designation" value="${esc(u.designation)}" placeholder="e.g. Associate Professor"></div><div class="f"><label>Department</label><input name="department" value="${esc(u.department)}"></div></div>
      <div class="row2"><div class="f"><label>Institutional email</label><input name="instEmail" value="${esc(u.instEmail)}"></div><div class="f"><label>Institutional profile link</label><input name="profileUrl" value="${esc(u.profileUrl)}"></div></div>
      <div class="f"><label>Institutional address <small>(your university or organisation\'s postal address, shown on the journal website; not your home address)</small></label><input name="instAddress" placeholder="Department, Institution, Street, City, PIN, Country" value="${esc(u.instAddress)}"></div>
      <div class="f"><label>Biography <small>(shown on your personal editorial board page; the first lines also appear on the board list)</small></label><textarea name="bio" rows="6" maxlength="2000">${esc(u.bio || '')}</textarea><div class="meta">Up to 2,000 characters. Leave a blank line between paragraphs.</div></div>
      <div class="row2"><div class="f"><label>Google Scholar profile</label><input name="scholarUrl" type="url" value="${esc(u.scholarUrl || '')}" placeholder="https://scholar.google.com/citations?user=…"></div><div class="f"><label>LinkedIn</label><input name="linkedinUrl" type="url" value="${esc(u.linkedinUrl || '')}" placeholder="https://www.linkedin.com/in/…"></div></div>
      <div class="f"><label>Personal or lab website</label><input name="website" type="url" value="${esc(u.website || '')}" placeholder="https://"></div>
      <label class="chk"><input type="checkbox" name="showEmail" ${u.showEmail ? 'checked' : ''}> Show my institutional email on the journal website</label>
      <label class="chk"><input type="checkbox" name="pageOn" ${u.pageOff ? '' : 'checked'}> Give me a personal profile page on the journal website</label>
      <label class="chk"><input type="checkbox" name="reviewer" ${u.reviewer ? 'checked' : ''}> I am willing to review</label>
      <div class="f"><label>Review subject areas</label><input name="subjects" value="${esc((u.subjects || []).join('; '))}" placeholder="e.g. entrepreneurship; finance"></div>
      <h3>Reviewing preferences</h3><p class="meta" style="margin-top:-6px">Editors see these before inviting you, and your review deadline follows them.</p>
      <div class="row3"><div class="f"><label>Days I need for a review</label><select name="reviewDays">${[7, 10, 14, 21, 30, 45, 60].map(d => `<option ${Number(u.reviewDays) === d ? 'selected' : ''}>${d}</option>`).join('')}</select></div><div class="f"><label>Most reviews at a time</label><select name="reviewMax">${[0, 1, 2, 3, 4, 5].map(d => `<option value="${d}" ${Number(u.reviewMax) === d ? 'selected' : ''}>${d === 0 ? 'No limit' : d}</option>`).join('')}</select></div><div class="f"><label>Not available until</label><input type="date" name="reviewPauseUntil" value="${esc(u.reviewPauseUntil || '')}"></div></div>
      <div class="f"><label>Note for editors (optional)</label><input name="reviewNote" value="${esc(u.reviewNote || '')}" placeholder="e.g. on leave in December; quantitative papers preferred"></div>
      ${['eic', 'senior', 'editor', 'board'].some(r => (S.user?.roles?.[r] || []).length) || isAdmin() ? `<h3>Board page photo</h3><div style="display:flex;gap:12px;align-items:center"><img id="phprev" src="${esc(u.photo || '')}" style="width:64px;height:64px;border-radius:50%;object-fit:cover;background:#EEF1F5;${u.photo ? '' : 'visibility:hidden'}"><input type="file" id="phfile" accept="image/*" class="inp"><button type="button" class="btn btn-ghost" id="phsave">Save photo</button></div>` : ''}
      <h3>Change password</h3><div class="row2"><div class="f"><input name="currentPassword" type="password" placeholder="Current password" class="inp"></div><div class="f"><input name="newPassword" type="password" placeholder="New password" class="inp"></div></div>
      <button class="btn btn-primary">Save profile</button></form><div id="mycerts"></div><div id="mysig"></div>`;
    api('certs.mine').then(m => { if (!m.items.length) return; $('#mycerts').innerHTML = `<div class="panel" style="max-width:760px"><h3 style="margin-top:0">My certificates</h3>${m.items.map(c => `<div style="display:flex;justify-content:space-between;gap:10px;align-items:center;border-top:1px solid var(--line);padding:8px 0"><div><b>${esc(c.label)}</b><div class="meta">${esc(c.ref)} · ${fmt(c.issuedAt)}${c.conf ? ' · ' + esc(c.conf) : c.journal ? ' · ' + esc(c.journal.toUpperCase()) : ''}</div></div><button class="mini" data-mc="${c.id}">⤓ PDF</button></div>`).join('')}</div>`; $$('[data-mc]').forEach(b => b.onclick = () => run(b, async () => { const f = await api('certs.file', { id: b.dataset.mc }); download(f.name, f.mime, f.data); })); }).catch(() => { });
    // My signature: for the President of ACRI, the Controller of Journals, the Strategist and board members.
    api('office.sig').then(o => {
      if (!o.canSign || !$('#mysig')) return;
      $('#mysig').innerHTML = `<div class="panel" style="max-width:760px"><h3 style="margin-top:0">My signature</h3><p class="meta">${o.offices.length ? 'You sign ACRI Journals documents as <b>' + esc(o.offices.join(', ')) + '</b>. ' : ''}Upload a PNG with a transparent background (or a JPG on white). It is printed on letters, certificates and committee decisions that you sign. Your own upload is used in place of any signature an admin uploaded for you.</p><div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap">${o.signature ? `<img src="${o.signature}" style="height:56px;max-width:240px;background:#fff;border:1px solid var(--line);border-radius:6px;padding:4px">` : '<span class="meta">No signature yet.</span>'}<input type="file" id="sigf" accept="image/png,image/jpeg"><button class="btn btn-primary" id="sigsave">Upload signature</button>${o.signature ? '<button class="mini danger" id="sigdel">Remove</button>' : ''}</div></div>`;
      $('#sigsave').onclick = (e) => run(e.target, async () => { const f = $('#sigf').files[0]; if (!f) return toast('Choose an image first.', true); await api('me.signature', { image: await fileToB64(f), mime: f.type }); toast('Signature saved.'); vProfile(); });
      $('#sigdel')?.addEventListener('click', (e) => run(e.target, async () => { if (!confirm('Remove your signature?')) return; await api('me.signature', {}); toast('Removed.'); vProfile(); }));
    }).catch(() => { });
    $('#phsave')?.addEventListener('click', (e) => run(e.target, async () => { const f = $('#phfile').files[0]; if (!f) return toast('Choose a photo first.', true); const ph = await squarePhoto(f); $('#phprev').src = 'data:image/jpeg;base64,' + ph.data; $('#phprev').style.visibility = 'visible'; const r = await api('me.photo', ph); toast(r.message); }));
    $('#pf').onsubmit = (e) => { e.preventDefault(); const f = e.target; run(e.submitter, async () => { const r = await api('auth.profile', { given: f.given.value, family: f.family.value, degrees: f.degrees.value, affiliation: f.affiliation.value, orcid: f.orcid.value, country: f.country.value, phone: f.phone.value, designation: f.designation.value, department: f.department.value, instEmail: f.instEmail.value, profileUrl: f.profileUrl.value, instAddress: f.instAddress.value, bio: f.bio.value, scholarUrl: f.scholarUrl.value, linkedinUrl: f.linkedinUrl.value, website: f.website.value, showEmail: f.showEmail.checked, pageOff: !f.pageOn.checked, reviewer: f.reviewer.checked, reviewDays: f.reviewDays.value, reviewMax: f.reviewMax.value, reviewPauseUntil: f.reviewPauseUntil.value, reviewNote: f.reviewNote.value, subjects: f.subjects.value.split(/[;,]/).map(s => s.trim()).filter(Boolean), currentPassword: f.currentPassword.value, newPassword: f.newPassword.value }); setSession(S.token, r.user); toast('Profile saved'); }); };
  }

  // ---------------------------------------------------------------- admin
  async function vAdmin(tab, q) {
    const adm = isAdmin(), ctl = !adm && isController(), strat = !adm && !ctl && isStrategist();
    if (!adm && !ctl && !strat && !eicOf().length) return go('');
    // Admin: everything. Controller of Journals: the office (no People, Settings or JSAM). Strategist: growth only.
    const T = adm ? [['overview', 'Overview'], ['jsamopen', 'JSAM ↗'], ['growth', 'Growth'], ['search', 'Search insights'], ['manuscripts', 'Manuscripts'], ['import', 'Import submission'], ['hosting', 'Hosted journals'], ['team', 'Editorial team'], ['applications', 'Applications'], ['journals', 'Journals'], ['issues', 'Issues'], ['backissues', 'Back issues'], ['indexing', 'ISSN & indexing'], ['email', 'Email & campaigns'], ['messages', 'Messages'], ['letters', 'Letters & email'], ['sef', 'Send securely'], ['certificates', 'Certificates'], ['conferences', 'Conferences'], ['partners', 'Partners'], ['ethics', 'Ethics Committee'], ['jsam', 'JSAM'], ['users', 'People'], ['settings', 'Settings']]
      : ctl ? [['overview', 'Overview'], ['growth', 'Growth'], ['search', 'Search insights'], ['manuscripts', 'Manuscripts'], ['import', 'Import submission'], ['hosting', 'Hosted journals'], ['team', 'Editorial team'], ['applications', 'Applications'], ['journals', 'Journals'], ['issues', 'Issues'], ['backissues', 'Back issues'], ['indexing', 'ISSN & indexing'], ['email', 'Email & campaigns'], ['messages', 'Messages'], ['letters', 'Letters & email'], ['sef', 'Send securely'], ['certificates', 'Certificates'], ['conferences', 'Conferences'], ['partners', 'Partners'], ['ethics', 'Ethics Committee']]
      : strat ? [['growth', 'Growth'], ['search', 'Search insights'], ['indexing', 'ISSN & indexing'], ['hosting', 'Hosting pipeline'], ['email', 'Email & campaigns'], ['partners', 'Partners']]
      : [...(jadminOf().length ? [['journals', 'Journal settings'], ['issues', 'Issues']] : []), ['messages', 'Messages'], ['team', 'Editorial team'], ['applications', 'Applications'], ['indexing', 'ISSN & indexing'], ['email', 'Email & campaigns'], ['jsamn', 'JSAM notices']];
    if (tab === 'jsamn') return go('jsam-notice');
    if (tab === 'jsamopen') { location.href = '/jsam/'; return; } // every admin has full JSAM access (AES 2.6)
    if (!T.some(t => t[0] === tab)) tab = T[0][0];
    app.innerHTML = `<div class="page-h"><span class="kicker">${adm ? 'Administration' : ctl ? 'Office of the Controller of Journals' : strat ? 'Strategy and growth' : 'Journal administration'}</span><h1 style="font:600 30px var(--serif);margin:6px 0 0">ACRI Journals ${adm ? 'admin' : ctl ? 'office' : strat ? 'growth' : 'admin'}</h1></div><div class="panel"><div class="tabs">${T.map(([k, l]) => `<button data-at="${k}" class="${k === tab ? 'on' : ''}">${l}</button>`).join('')}</div><div id="adm"><div class="loading">Loading…</div></div></div>`;
    $$('[data-at]').forEach(b => b.onclick = () => go('admin/' + b.dataset.at));
    const box = $('#adm');
    const AJ = (adm || ctl || strat) ? await api('adm.journals') : null; S.admitted = AJ ? AJ.admitted || [] : [];
    const J = AJ ? AJ.items : jadminOf().length ? (await api('adm.journals')).items.concat((await api('public.journals')).journals.filter(j => eicOf().includes(j.slug) && !jadminOf().includes(j.slug))) : (await api('public.journals')).journals.filter(j => eicOf().includes(j.slug));
    const jsel = (name, val, withNet) => `<select name="${name}" class="inp" style="width:auto">${withNet ? `<option value="network" ${val === 'network' ? 'selected' : ''}>All journals (network)</option>` : ''}${J.map(j => `<option value="${j.slug}" ${val === j.slug ? 'selected' : ''}>${esc(j.code)}</option>`).join('')}</select>`;
    const T2 = { overview: tOverview, manuscripts: tManuscripts, users: tUsers, team: tTeam, journals: tJournals, issues: tIssues, backissues: tBack, email: tEmail, partners: tPartners, indexing: tIndexing, messages: tMessages, settings: tSettings, letters: tLetters, import: tImport, hosting: tHosting, growth: tGrowth, ethics: tEthicsAdmin, jsam: tJsamAdmin, certificates: tCerts, conferences: tConfs, search: tSearch, applications: tApps, sef: tSef };
    await T2[tab](box, q, J, jsel);
  }

  // ---------- import a submission received outside AES (e.g. the old Google Form)
  async function tImport(box, q, J) {
    const types = ['Research Article', 'Review Article', 'Case Study', 'Short Communication', 'Perspective', 'Book Review', 'Editorial'];
    const arow = (i) => `<tr data-au="${i}"><td><input class="inp" data-k="given" placeholder="First name(s)"></td><td><input class="inp" data-k="family" placeholder="Last name"></td><td><input class="inp" data-k="email" type="email" placeholder="Email"></td><td><input class="inp" data-k="affiliationName" placeholder="Institution"></td><td style="text-align:center"><input type="radio" name="corr" data-k="corr" ${i ? '' : 'checked'}></td></tr>`;
    box.innerHTML = `<div class="msg info">Use this for manuscripts that reached us outside the portal, such as through the old Google Form. The paper joins the editorial queue as <b>Submitted</b> with its own manuscript ID and its <b>original date of receipt</b>. The corresponding author gets an ACRI One account (if they do not have one) and an email explaining the move. Nothing needs to be resubmitted.</div>
      <form id="imp" class="rev">
      <div class="f"><label>Quick fill: paste the author's row from the Google Form responses sheet</label><textarea id="row" class="inp" rows="3" style="font-family:monospace;font-size:12px" placeholder="Select the whole row in Google Sheets, copy (Ctrl/Cmd+C) and paste it here"></textarea><button type="button" class="btn btn-ghost" id="fill" style="margin-top:6px">Fill the form from this row</button> <span class="meta" id="fillm"></span></div>
      <div class="row3"><div class="f"><label>Journal *</label><select name="journal" class="inp">${J.map(j => `<option value="${j.slug}">${esc(j.code)}: ${esc(j.name)}</option>`).join('')}</select></div><div class="f"><label>Date received *</label><input type="date" name="received" class="inp" required></div><div class="f"><label>Article type</label><select name="type" class="inp">${types.map(t => `<option>${t}</option>`).join('')}</select></div></div>
      <div class="f"><label>Title *</label><input name="title" class="inp" required></div>
      <div class="f"><label>Abstract *</label><textarea name="abstract" class="inp" rows="8" required></textarea></div>
      <div class="row2"><div class="f"><label>Keywords <small>(separate with semicolons)</small></label><input name="keywords" class="inp"></div><div class="f"><label>Subject area</label><input name="subject" class="inp"></div></div>
      <div class="f"><label>Authors <small>(choose the corresponding author on the right)</small></label><table class="list"><thead><tr><th>First name(s)</th><th>Last name</th><th>Email</th><th>Institution</th><th>Corr.</th></tr></thead><tbody id="aus">${[0, 1, 2].map(arow).join('')}</tbody></table><button type="button" class="mini" id="addau" style="margin-top:6px">+ Add author</button></div>
      <div class="row2"><div class="f"><label>Received through</label><input name="source" class="inp" value="Google Form"></div><div class="f"><label>Link to the original file (for the record)</label><input name="originalLink" class="inp" placeholder="https://drive.google.com/…"></div></div>
      <div class="f"><label>Note from the author / cover letter</label><textarea name="coverLetter" class="inp" rows="3"></textarea></div>
      <div class="row2"><div class="f"><label>Manuscript * <small>(.docx or .pdf; ideally without author names)</small></label><input type="file" id="msf" accept=".docx,.pdf" class="inp" required></div><div class="f"><label>Title page <small>(optional, .docx with author details)</small></label><input type="file" id="tpf" accept=".docx" class="inp"></div></div>
      <label class="chk"><input type="checkbox" name="notify" checked> Email the corresponding author that the submission has moved to the portal (with a link to set a password if they are new)</label>
      <label class="chk"><input type="checkbox" name="force"> Import anyway if a submission with the same title exists</label>
      <button class="btn btn-primary">Import submission</button></form><div id="impr" style="margin-top:14px"></div>`;
    let n = 3; $('#addau').onclick = () => { $('#aus').insertAdjacentHTML('beforeend', arow(n++)); };
    const F = $('#imp').elements;
    const splitName = (s) => { s = String(s || '').replace(/^(dr|prof|mr|ms|mrs|shri|smt)\.?\s+/i, '').trim(); const w = s.split(/\s+/); return w.length > 1 ? [w.slice(0, -1).join(' '), w[w.length - 1]] : [s, '']; };
    const titleCase = (t) => t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s:(\-–"'‘“])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/\s(A|An|And|As|At|But|By|For|In|Of|On|Or|The|To|Via|With)(?=\s)/g, (m) => m.toLowerCase()).replace(/(:\s+)([a-z])/g, (m, a, b) => a + b.toUpperCase()) : t;
    $('#fill').onclick = () => {
      const c = $('#row').value.replace(/\r?\n$/, '').split('\t');
      if (c.length < 12) { $('#fillm').textContent = 'That does not look like a full row. Copy the row directly from Google Sheets so the columns stay separate.'; return; }
      const [ts, email, , name, , inst, instEmail, , coNames, coInst, title, abstract, kw, subj, , atype, , link] = c;
      const m = String(ts).match(/(\d+)\/(\d+)\/(\d{4})/); if (m) F.received.value = `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
      F.title.value = titleCase(String(title || '').trim()); F.abstract.value = String(abstract || '').trim(); F.keywords.value = kw || ''; F.subject.value = subj || ''; F.originalLink.value = link || '';
      const t = types.find(x => x.toLowerCase() === String(atype || '').trim().toLowerCase()); if (t) F.type.value = t;
      const people = [{ name, email: instEmail || email, inst }].concat(String(coNames || '').split(/\s*(?:;|,|\band\b|&)\s*/).filter(Boolean).map((nm, i) => ({ name: nm, email: '', inst: (String(coInst || '').split(/\s*;\s*/)[i] || coInst || '') })));
      while ($$('#aus tr').length < people.length) $('#aus').insertAdjacentHTML('beforeend', arow(n++));
      $$('#aus tr').forEach((tr, i) => { const p2 = people[i] || {}; const [g, f] = splitName(p2.name); $('[data-k=given]', tr).value = g || ''; $('[data-k=family]', tr).value = f || ''; $('[data-k=email]', tr).value = p2.email || ''; $('[data-k=affiliationName]', tr).value = p2.inst || ''; });
      $('#fillm').textContent = 'Filled. Please check every field, add any missing co-author emails, and choose the manuscript file.';
    };
    $('#imp').onsubmit = (e) => { e.preventDefault(); run(e.submitter, async () => {
      const ms = $('#msf').files[0], tp = $('#tpf').files[0]; if (!ms) throw new Error('Choose the manuscript file.');
      const authors = $$('#aus tr').map(tr => ({ given: $('[data-k=given]', tr).value.trim(), family: $('[data-k=family]', tr).value.trim(), email: $('[data-k=email]', tr).value.trim(), affiliationName: $('[data-k=affiliationName]', tr).value.trim(), corresponding: $('[data-k=corr]', tr).checked })).filter(a => a.given || a.family);
      const r = await api('adm.importSub', { sub: { journal: F.journal.value, received: F.received.value, type: F.type.value, title: F.title.value, abstract: F.abstract.value, keywords: F.keywords.value.split(/\s*;\s*/).filter(Boolean), subject: F.subject.value ? [F.subject.value] : [], authors, source: F.source.value, originalLink: F.originalLink.value, coverLetter: F.coverLetter.value },
        file: { name: ms.name, mime: ms.type, data: await fileToB64(ms) }, titlepage: tp ? { name: tp.name, mime: tp.type, data: await fileToB64(tp) } : null, notify: F.notify.checked, force: F.force.checked });
      $('#impr').innerHTML = `<div class="msg ok">${esc(r.message)} <a href="#/ms/${esc(r.id)}">Open ${esc(r.id)} →</a></div>`; $('#imp').reset(); toast(r.message);
    }); };
  }

  // ---------- hosted journals (schools, colleges, universities)
  async function tHosting(box, q) {
    const d = await api('host.list');
    const FREQ2 = ['Continuous', 'Annual', 'Biannual', 'Triannual', 'Quarterly', 'Bi-monthly', 'Monthly'];
    const st = { new: 'New', reviewing: 'Reviewing', approved: 'Approved', declined: 'Declined' };
    const appRow = (a) => `<tr><td><b>${esc(a.journalName)}</b>${a.acronym ? ` (${esc(a.acronym)})` : ''}<div class="meta">${esc(a.institution)} · ${esc(a.instType)}${a.city ? ' · ' + esc(a.city) : ''}</div></td><td>${esc(a.contactName)}<div class="meta">${esc(a.contactRole || '')} · ${esc(a.contactEmail)}</div></td><td>${fmt(a.created)}</td><td><span class="pill">${st[a.status] || esc(a.status)}</span>${a.journal ? `<div class="meta"><a href="/journals/${esc(a.journal)}/" target="_blank">/journals/${esc(a.journal)}/</a></div>` : ''}</td>
      <td style="white-space:nowrap">${a.jsam ? `<div class="meta">JSAM ${esc(a.jsam.ref)}: <b>${esc(a.jsam.status)}</b></div>` : '<div class="meta">No JSAM case yet</div>'}<button class="mini" data-view="${a.id}">View</button> ${a.jsam && a.jsam.status === 'admitted' && !a.jsam.usedFor && isAdmin() ? `<button class="mini" data-approve="${a.id}">Set up the journal</button>` : ''}</td></tr>`;
    const chk = (r) => `<ul class="chkl">${r.items.map(x => `<li class="${x.ok ? 'y' : x.required ? 'n' : 'o'}">${x.ok ? '✓' : x.required ? '✗' : '○'} ${esc(x.label)}${x.note && !x.ok ? ` <span class="meta">(${esc(x.note)})</span>` : ''}${x.required ? '' : ' <span class="meta">(recommended)</span>'}</li>`).join('')}</ul>`;
    box.innerHTML = `<div class="msg info">Schools, colleges and universities can run their own journal on ACRI Journals, <b>free of charge</b>. The institution is the publisher and applies for its own ISSN; ACRI provides the website, AES, peer review, DOIs and preservation. Each hosted journal has its own <b>Journal Admin</b> (from the institution) and <b>Editor-in-Chief</b>, its own acronym and its own branded sign-in page. Institutions apply at <a href="/start-a-journal/" target="_blank">/start-a-journal/</a>, or you can add one directly below.</div>
      <h3>Hosted journals</h3>${d.journals.length ? d.journals.map(j => `<details class="hj"><summary><b>${esc(j.code)}</b> · ${esc(j.name)} <span class="meta">· ${esc(j.publisher)}${j.school ? ' · school journal' : ''}</span> <span class="pill ${j.status === 'live' ? 'ok' : j.status === 'suspended' ? 'bad' : ''}">${esc(j.status)}</span> ${j.ready.ready ? '<span class="pill ok">ISSN-ready</span>' : '<span class="pill">setting up</span>'}</summary>
        <div class="hjb"><div><h4>ISSN India checklist</h4>${chk(j.ready)}<p class="meta">Articles can be published only when every required item is ticked.</p></div>
        <div><h4>Links</h4><p><a href="/journals/${esc(j.slug)}/" target="_blank">Journal website</a><br><a href="/journals/${esc(j.slug)}/login/" target="_blank">Branded sign-in page</a><br><a href="#/admin/team?j=${esc(j.slug)}">Editorial team & Journal Admins</a><br><a href="#/admin/journals">Journal settings</a></p>
        <h4>Status</h4><p class="meta">JSAM standing: <b>${esc(j.jsamStatus || 'good')}</b></p><div class="actions">${isAdmin() && j.status !== 'live' ? `<button class="mini" data-st="live" data-j="${esc(j.slug)}">Mark as live</button>` : ''}${isAdmin() && j.status === 'suspended' ? `<button class="mini" data-st="setup" data-j="${esc(j.slug)}">Back to set-up</button>` : ''}${isAdmin() ? '<a class="mini" href="/jsam/" target="_blank">Pause or suspend in JSAM ↗</a>' : ''}</div></div></div></details>`).join('') : '<p class="meta">No hosted journals yet.</p>'}
      <div class="msg info" style="margin-top:22px">Admitting or declining a journal is a <b>JSAM</b> decision, and so is suspending one. When JSAM admits an application, <b>Set up the journal</b> appears here. ${isAdmin() ? '<a href="/jsam/" target="_blank">Open JSAM ↗</a>' : ''}</div>
      <h3 style="margin-top:18px">Applications</h3><table class="list"><thead><tr><th>Journal</th><th>Contact</th><th>Received</th><th>Status</th><th></th></tr></thead><tbody>${d.apps.map(appRow).join('') || '<tr><td colspan="5" class="meta">No applications yet.</td></tr>'}</tbody></table><div id="appview"></div>
      <h3 style="margin-top:28px" id="addh" ${isAdmin() ? '' : 'hidden'}>Add a hosted journal</h3>
      <form id="hf" class="rev" ${isAdmin() ? '' : 'hidden'}><input type="hidden" name="appId">
        <div class="f"><label>JSAM admission *</label><select name="jsamCase">${(d.admitted || []).length ? (d.admitted || []).map(c => `<option value="${esc(c.id)}" data-app="${esc(c.appId || '')}">${esc(c.ref)} · ${esc(c.title)}</option>`).join('') : '<option value="">No admitted case: admit the journal in JSAM first</option>'}</select><small>Every new journal needs a JSAM admission decision first.</small></div>
        <fieldset><legend>The institution (publisher)</legend>
        <div class="row2"><div class="f"><label>Institution name *</label><input name="pubName" required></div><div class="f"><label>Type</label><select name="pubType">${d.types.map(t => `<option>${t}</option>`).join('')}</select></div></div>
        <div class="f"><label>Postal address * <small>(required by ISSN India)</small></label><input name="pubAddress" required></div>
        <div class="row3"><div class="f"><label>Website</label><input name="pubWebsite" placeholder="https://"></div><div class="f"><label>Email</label><input name="pubEmail" type="email"></div><div class="f"><label>Phone</label><input name="pubPhone"></div></div>
        <label class="chk"><input type="checkbox" name="schoolJournal"> School journal (authors under 18: child safeguarding rules apply)</label></fieldset>
        <fieldset><legend>The journal</legend>
        <div class="f"><label>Full journal title *</label><input name="name" required placeholder="e.g. Journal of Student Research and Scholarship"></div>
        <div class="row3"><div class="f"><label>Acronym (code) *</label><input name="code" required maxlength="12" placeholder="e.g. JSRS" style="text-transform:uppercase"></div><div class="f"><label>Web address</label><div style="display:flex;align-items:center;gap:4px"><span class="meta">/journals/</span><input name="slug" required pattern="[a-z0-9-]{2,20}" placeholder="jsrs"></div></div><div class="f"><label>ISO 4 abbreviation</label><input name="abbrev" placeholder="e.g. J. Stud. Res. Scholarsh."></div></div>
        <div class="row3"><div class="f"><label>Frequency</label><select name="frequency">${FREQ2.map(f => `<option>${f}</option>`).join('')}</select></div><div class="f"><label>Colour</label><input name="accent" type="color" value="#0E5E6F"></div><div class="f"><label>Scope</label><select name="scopeType"><option value="national">National</option><option value="international">International</option></select></div></div>
        <div class="f"><label>Aims and scope *</label><textarea name="scope" rows="4" required></textarea></div>
        <div class="f"><label>Subjects (one per line)</label><textarea name="subjects" rows="3"></textarea></div></fieldset>
        <fieldset><legend>People</legend>
        <div class="row3"><div class="f"><label>Journal Admin email *</label><input name="adminEmail" type="email" required></div><div class="f"><label>First name</label><input name="adminGiven"></div><div class="f"><label>Last name</label><input name="adminFamily"></div></div>
        <div class="row3"><div class="f"><label>Editor-in-Chief email</label><input name="eicEmail" type="email"></div><div class="f"><label>First name</label><input name="eicGiven"></div><div class="f"><label>Last name</label><input name="eicFamily"></div></div>
        <p class="meta">Both receive a personal link (valid 14 days) to add their details and sign. The Journal Admin then runs the journal's settings, editorial team, issues and ISSN pack, and can invite the editorial board. The journal's email follows the ACRI Journals rules: notifications come from the journal's no-reply address and replies go to the editorial office.</p></fieldset>
        <button class="btn btn-primary">Create journal and send invitations</button></form>`;
    const F = $('#hf').elements;
    F.code.oninput = () => { F.code.value = F.code.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!F.slug.dataset.touched) F.slug.value = F.code.value.toLowerCase(); };
    F.slug.oninput = () => { F.slug.dataset.touched = 1; };
    const fill = (a) => { F.appId.value = a.id; const oc = [...F.jsamCase.options].find(o => o.dataset.app === a.id); if (oc) F.jsamCase.value = oc.value; F.pubName.value = a.institution; F.pubType.value = a.instType; F.pubAddress.value = a.address || ''; F.pubWebsite.value = a.website || ''; F.pubEmail.value = a.contactEmail; F.pubPhone.value = a.phone || ''; F.schoolJournal.checked = a.instType === 'School'; F.name.value = a.journalName; F.code.value = a.acronym || ''; F.slug.value = (a.acronym || '').toLowerCase(); F.scope.value = a.scope || ''; F.subjects.value = String(a.subjects || '').split(/[;,]\s*/).filter(Boolean).join('\n'); if (FREQ2.includes(a.frequency)) F.frequency.value = a.frequency; F.adminEmail.value = a.adminEmail || a.contactEmail; F.eicEmail.value = a.eicEmail || ''; const [g, ...f] = String(a.eicName || '').split(' '); F.eicGiven.value = g || ''; F.eicFamily.value = f.join(' '); $('#addh').scrollIntoView({ behavior: 'smooth' }); };
    $$('[data-approve]').forEach(b => b.onclick = () => fill(d.apps.find(a => a.id === b.dataset.approve)));
    $$('[data-view]').forEach(b => b.onclick = () => { const a = d.apps.find(x => x.id === b.dataset.view); $('#appview').innerHTML = `<div class="rbox" style="margin-top:12px"><dl class="kv">${[['Institution', a.institution + ' (' + a.instType + ')'], ['Address', a.address], ['City / country', [a.city, a.country].filter(Boolean).join(', ')], ['Website', a.website], ['Contact', `${a.contactName}, ${a.contactRole || ''} · ${a.contactEmail} · ${a.phone || ''}`], ['Journal', `${a.journalName} ${a.acronym ? '(' + a.acronym + ')' : ''}`], ['Frequency', a.frequency], ['Audience', a.audience], ['Subjects', a.subjects], ['Aims and scope', a.scope], ['Proposed EIC', `${a.eicName || ''} ${a.eicEmail || ''}`], ['Journal Admin', a.adminEmail], ['Notes', a.notes], ['Decision note', a.decisionNote]].filter(x => x[1] && String(x[1]).trim()).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div>`; });
    $$('[data-decline]').forEach(b => b.onclick = () => { const note = prompt('Reason to include in the email to the institution (optional):'); if (note === null) return; run(b, async () => { await api('host.decide', { id: b.dataset.decline, status: 'declined', note }); toast('Application declined; the institution has been emailed.'); vAdmin('hosting'); }); });
    $$('[data-st]').forEach(b => b.onclick = () => { if (b.dataset.st === 'suspended' && !confirm('Suspend this journal? It will be hidden from the website and nothing new can be published.')) return; run(b, async () => { const r = await api('host.status', { journal: b.dataset.j, status: b.dataset.st }); toast(r.message); vAdmin('hosting'); }); });
    $('#hf').onsubmit = (e) => { e.preventDefault(); const v = (k) => F[k].value.trim(); run(e.submitter, async () => {
      const r = await api('host.create', { appId: v('appId'), jsamCase: F.jsamCase.value, adminEmail: v('adminEmail'), adminGiven: v('adminGiven'), adminFamily: v('adminFamily'), eicEmail: v('eicEmail'), eicGiven: v('eicGiven'), eicFamily: v('eicFamily'),
        journal: { slug: v('slug'), code: v('code'), name: v('name'), abbrev: v('abbrev'), frequency: v('frequency'), accent: v('accent'), scopeType: v('scopeType'), scope: v('scope'), subjects: v('subjects').split('\n').map(x => x.trim()).filter(Boolean), schoolJournal: F.schoolJournal.checked,
          publisher: { name: v('pubName'), type: v('pubType'), address: v('pubAddress'), website: v('pubWebsite'), email: v('pubEmail'), phone: v('pubPhone') } } });
      toast(r.message); vAdmin('hosting'); }); };
  }

  async function tOverview(box) {
    const o = await api('adm.overview');
    box.innerHTML = `<div class="grid4" style="margin-bottom:22px">${[['Manuscripts', o.total], ['Under review', (o.counts.under_review || 0) + (o.counts.reviews_complete || 0)], ['In production', (o.counts.accepted || 0) + (o.counts.production || 0) + (o.counts.proof || 0) + (o.counts.proof_approved || 0)], ['Published', o.counts.published || 0], ['People', o.users], ['Reviewers', o.reviewers], ['Subscribers', o.subscribers], ['Technical check', o.counts.submitted || 0]].map(([l, n]) => `<div class="stat"><b>${n}</b><span>${l}</span></div>`).join('')}</div>
      <h3>Integrations</h3><div class="cfg">${[['GitHub', o.config.github], ['ZeptoMail (workflow email)', o.config.zepto], ['Zenodo (DOIs)', o.config.zenodo]].map(([l, ok]) => `<span class="${ok ? 'y' : 'n'}">${l}</span>`).join('')}<span>Repo: <code>${esc(o.config.repo || '—')}</code></span><span>Zenodo: ${o.config.sandbox === 'true' ? '<b>sandbox</b> (test DOIs)' : 'production'}</span><span>Site: ${esc(o.config.site)}</span></div>
      <h3>Last site build</h3><p style="font-size:14px">${o.build && !o.build.error ? `${esc(o.build.title || '')} · <b>${esc(o.build.status)}</b> ${esc(o.build.conclusion || '')} · ${fmtT(o.build.updated)} · <a href="${esc(o.build.url)}" target="_blank">open</a>` : esc(o.build?.error || 'Unknown')}</p>
      <div class="actions"><button class="btn btn-ghost" id="rebuild">Rebuild website</button><button class="btn btn-ghost" id="testmail">Send me a test email</button></div>
      <h3>Recent workflow emails</h3><table class="list"><tbody>${o.mail.map(m => `<tr><td class="meta">${fmtT(m.ts)}</td><td>${esc(m.to)}</td><td>${esc(m.subject)}</td><td>${st(m.status === 'sent' ? 'published' : 'rejected', m.status)}${m.detail ? `<div class="meta">${esc(m.detail)}</div>` : ''}</td></tr>`).join('')}</tbody></table>`;
    $('#rebuild').onclick = (e) => run(e.target, async () => { await api('adm.rebuild'); toast('Rebuild started'); });
    $('#testmail').onclick = (e) => run(e.target, async () => { const r = await api('adm.testEmail'); toast('Email ' + (r.result?.status || 'queued')); });
  }

  async function tManuscripts(box) {
    const r = await api('adm.subs', {});
    box.innerHTML = `<table class="list"><thead><tr><th>Manuscript</th><th>Journal</th><th>Status</th><th>Updated</th></tr></thead><tbody>${r.items.map(s => `<tr class="click" data-go="ms/${esc(s.id)}"><td><div class="t">${esc(s.title)}</div><div class="meta">${esc(s.id)} · ${esc(s.type || '')} · ${esc(s.author || '')}</div></td><td>${esc(s.journal.toUpperCase())}</td><td>${st(s.status, s.statusLabel)}</td><td class="meta">${fmt(s.updated)}</td></tr>`).join('') || '<tr><td class="empty">No manuscripts yet.</td></tr>'}</tbody></table>`;
    $$('[data-go]').forEach(x => x.onclick = () => go(x.dataset.go));
  }

  async function tUsers(box) {
    const draw = async (qq) => {
      const r = await api('adm.users', { q: qq });
      $('#ulist').innerHTML = r.items.map(u => `<div class="rev" data-u="${u.id}"><div class="hd"><span><b>${esc(u.name)}</b> <span class="meta">${esc(u.email)} · ${esc(u.affiliation || '')}</span></span><span class="meta">${['eic', 'senior', 'editor', 'board'].filter(k => (u.roles[k] || []).length).map(k => ROLE_LABEL[k] + ' (' + u.roles[k].join(', ').toUpperCase() + ')').join(' · ')}${u.reviewer ? ' · Reviewer' : ''}</span></div>
        <div style="display:flex;gap:18px;flex-wrap:wrap;align-items:center;font-size:14px;margin-top:6px"><label class="chk" style="margin:0"><input type="checkbox" data-r="admin" ${u.roles.admin ? 'checked' : ''}> Admin / editorial office</label>
        <select data-r="status" class="mini"><option ${u.status !== 'disabled' ? 'selected' : ''} value="active">active</option><option ${u.status === 'disabled' ? 'selected' : ''} value="disabled">disabled</option></select><button class="mini" data-save>Save</button>${!u.roles.admin && u.id !== S.user.id && u.status !== 'disabled' ? `<button class="mini" data-actas="${esc(u.id)}" data-name="${esc(u.name)}" title="Open the portal as this person">Act as</button>` : ''}<span class="meta">Editorial roles are given in <a href="#/admin/team">Editorial team</a>.</span></div></div>`).join('') || '<div class="empty">No people found.</div>';
      $$('[data-actas]').forEach(b => b.onclick = () => run(b, () => startActAs(b.dataset.actas, b.dataset.name)));
      $$('[data-save]').forEach(b => b.onclick = () => { const row = b.closest('[data-u]'); run(b, async () => { await api('adm.roles', { userId: row.dataset.u, status: $('[data-r=status]', row).value, roles: { admin: $('[data-r=admin]', row).checked } }); toast('Saved'); }); });
    };
    box.innerHTML = `<div class="sbox" style="margin-bottom:16px"><input id="uq" class="inp" placeholder="Search name, email or institution"><button class="btn btn-primary" id="ugo">Search</button></div>
      <p class="meta" style="margin:-6px 0 14px"><b>Act as</b> opens the portal as that person, to see what they see or do a task for them. It lasts up to 2 hours. Every change is recorded under your name. Signatures, letters of appointment, settings and sign-in details are never changed this way. Not available for other admins.</p>
      <div id="ulist"></div><details style="margin-top:22px"><summary style="cursor:pointer;font-weight:600">Act-as log</summary><div id="actlog" class="meta">Loading…</div></details>`;
    $('#ugo').onclick = () => draw($('#uq').value); draw('');
    $('#uq').onkeydown = (e) => { if (e.key === 'Enter') draw($('#uq').value); };
    $('#actlog').closest('details').ontoggle = async (e) => { if (!e.target.open) return; try { const r = await api('adm.actAsLog'); $('#actlog').innerHTML = r.items.length ? `<table class="list"><thead><tr><th>When</th><th>What</th></tr></thead><tbody>${r.items.map(x => `<tr><td style="white-space:nowrap">${fmtT(x.ts)}</td><td>${esc(x.detail)}${x.subId ? ' · ' + esc(x.subId) : ''}</td></tr>`).join('')}</tbody></table>` : 'Nobody has used Act as yet.'; } catch (er) { $('#actlog').textContent = er.message; } };
  }

  // ---------- editorial team
  // Invite an existing member to another journal (or the same journal in another role). Only the email is reused.
  function inviteElsewhere(btn, a) {
    const tr = btn.closest('tr'); $$('.invrow').forEach(x => x.remove());
    const today = aesDay(), plus2 = aesDay(730);
    const J = S.J || [];
    const row = document.createElement('tr'); row.className = 'invrow';
    row.innerHTML = `<td colspan="5" style="background:#F6F8FA"><form class="rev" style="margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;align-items:end">
      <div class="f" style="margin:0"><label>Invite ${esc(a.name)} to</label><select name="journal" class="inp">${J.filter(j => !(j.slug === a.journal)).map(j => `<option value="${j.slug}">${esc(j.code)}</option>`).join('')}${J.map(j => j.slug).includes(a.journal) ? `<option value="${a.journal}">${esc((J.find(j => j.slug === a.journal) || {}).code)} (another role)</option>` : ''}${S.user?.roles?.admin && a.journal !== NET ? `<option value="${NET}">Management team</option>` : ''}</select></div>
      <div class="f" style="margin:0"><label>As</label><select name="role" class="inp">${Object.entries(ROLE_LABEL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      <div class="f" style="margin:0"><label>Title (optional)</label><input name="title" class="inp"></div>
      <div class="f" style="margin:0"><label>Term</label><div style="display:flex;gap:4px"><input type="date" name="start" class="inp" value="${today}"><input type="date" name="end" class="inp" value="${plus2}"></div></div>
      <div style="display:flex;gap:6px"><button class="btn btn-primary">Send invitation</button><button type="button" class="btn btn-ghost" data-x>Cancel</button></div></form>
      <p class="meta" style="margin:8px 0 0">${esc(a.email)} receives a personal link. Their details are already filled in; they only check them and sign. Their current role is not affected.</p></td>`;
    tr.after(row);
    const f = $('form', row);
    f.journal.onchange = () => { const net = f.journal.value === NET; f.role.innerHTML = net ? '<option value="mgmt">Management team</option>' : Object.entries(ROLE_LABEL).map(([k, v]) => `<option value="${k}">${v}</option>`).join(''); f.title.placeholder = net ? 'e.g. Chairperson (required)' : ''; };
    $('[data-x]', row).onclick = () => row.remove();
    f.onsubmit = (e) => { e.preventDefault(); run(e.submitter, async () => { await api('team.appoint', { journal: f.journal.value, role: f.role.value, title: f.title.value, email: a.email, start: f.start.value, end: f.end.value, showOnSite: true, days: 7 }); toast('Invitation sent to ' + a.email + '.'); row.remove(); }); };
  }
  function editMessage(btn, a) {
    const tr = btn.closest('tr'); $$('.invrow').forEach(x => x.remove());
    const row = document.createElement('tr'); row.className = 'invrow';
    row.innerHTML = `<td colspan="5" style="background:#F6F8FA"><form class="rev" style="margin:0"><div class="f"><label>Message from ${esc(a.name)} (${esc(a.roleLabel)})</label><textarea name="message" class="inp" rows="9" placeholder="Leave a blank line between paragraphs. Leave empty to show no message.">${esc(a.message || '')}</textarea><div class="meta">Shown on the Management page as "Message from the ${esc(a.roleLabel)}", and on ${esc(a.name)}'s profile page.</div></div><div style="display:flex;gap:6px"><button class="btn btn-primary">Save and publish</button><button type="button" class="btn btn-ghost" data-x>Cancel</button></div></form></td>`;
    tr.after(row); $('[data-x]', row).onclick = () => row.remove();
    $('form', row).onsubmit = (e) => { e.preventDefault(); run(e.submitter, async () => { await api('team.update', { id: a.id, message: e.target.message.value }); toast('Message saved. The website updates in a few minutes.'); vAdmin('team', { j: NET }); }); };
  }
  async function tTeam(box, q, J, jsel) {
    S.J = J; const adm = isAdmin();
    const cur = q.j || J[0]?.slug;
    const r = await api('team.list', { journal: cur });
    const today = aesDay(), plus2 = aesDay(730);
    const rows = r.items.filter(a => a.journal === cur);
    const sc = { pending: 'proof', active: 'published', ended: 'draft', declined: 'rejected', revoked: 'rejected', withdrawn: 'draft' };
    const isNet = cur === NET;
    const jpick = `<select name="j" class="inp" style="width:auto">${J.map(j => `<option value="${j.slug}" ${cur === j.slug ? 'selected' : ''}>${esc(j.code)}: ${esc(j.name)}</option>`).join('')}${adm ? `<option value="${NET}" ${isNet ? 'selected' : ''}>ACRI Journals: Management team</option>` : ''}</select>`;
    box.innerHTML = `<div style="display:flex;gap:12px;align-items:center;margin-bottom:16px"><b>Team</b> ${jpick}</div>
      ${isNet ? `<div class="msg info">The <b>management team</b> runs ACRI Journals as a whole. Two roles carry access: the <b>Strategist</b> (growth: statistics, indexing, partners, campaigns, the hosting pipeline; no access to manuscripts) and the <b>Controller of Journals, ACRI</b> (the administrative office; signs letters and certificates, and with the President of ACRI, committee decisions). They are not editors and take no part in decisions on manuscripts. Each member gets a personal link to add their own photo, biography and details, signs a short management appointment, and appears on the <a href="/management/" target="_blank">Management</a> page with their own profile page. Use <b>Message</b> to publish a message from a member (for example, a message from the President) on that page.</div>` : ''}
      <div class="msg info" ${isNet ? 'hidden' : ''}>Every appointment is for a fixed term. The person receives the Editorial Agreement by email and must sign it before their editorial access starts. Reminders go out 30 and 7 days before the term ends. When it ends, access closes automatically and a certificate of service is emailed to them. The website's editorial board updates on its own.</div>
      <table class="list"><thead><tr><th>Name</th><th>Role</th><th>Term</th><th>Status</th><th></th></tr></thead><tbody>${rows.map(a => `<tr data-a="${a.id}"><td><b>${esc(a.name)}</b><div class="meta">${esc(a.email)} · ${esc(a.affiliation || '')}</div></td><td>${esc(a.roleLabel)}${a.title ? `<div class="meta">${esc(ROLE_LABEL[a.role] || NET_ROLE_LABEL[a.role] || '')}</div>` : ''}</td><td class="meta">${esc(a.start)} → ${esc(a.end)}</td>
        <td>${st(sc[a.status] || 'draft', a.status)}${a.signedAt ? `<div class="meta">signed ${fmt(a.signedAt)}</div>` : ''}${a.endReason ? `<div class="meta">${esc(a.endReason)}</div>` : ''}${a.gaps?.length ? `<div class="meta" style="color:#B42318" title="Required by ISSN India for every listed editorial member: see /policies/roles-and-eligibility/">Missing for ISSN India: ${esc(a.gaps.join(', '))}</div>` : ''}${a.resignation?.status === 'pending' ? `<div class="meta" style="color:#B7791F"><b>Resigned</b>, last day ${fmt(a.resignation.lastDay)}${a.resignation.reason ? ' · ' + esc(a.resignation.reason) : ''} <button class="mini" data-op="resdate">Change date</button></div>` : ''}</td>
        <td style="white-space:nowrap">${a.status === 'pending' ? `${a.link ? `<button class="mini" data-copy="${esc(a.link)}">Copy link</button> <a class="mini" target="_blank" href="https://wa.me/?text=${encodeURIComponent('Please confirm your details and join the editorial board of ' + (J.find(j => j.slug === a.journal)?.name || '') + ': ' + a.link)}">WhatsApp</a> ` : ''}<button class="mini" data-op="resend">Resend</button> <button class="mini danger" data-op="withdraw">Withdraw</button>${a.expires ? `<div class="meta">link valid until ${fmt(a.expires)}</div>` : ''}` : ''}${['active', 'pending'].includes(a.status) ? `<button class="mini" data-op="invite" title="Invite this person to another journal or role">Invite elsewhere</button> ` : ''}${a.status === 'active' ? `<button class="mini" data-op="aplet" title="Letter of Appointment with the role and responsibilities, signed">${a.letterFileId ? 'Re-issue letter' : 'Issue letter'}</button> ` : ''}${isNet && a.status === 'active' ? `<button class="mini" data-op="message">Message</button> <button class="mini" data-op="order">Order</button> ` : ''}${a.status === 'active' ? `<button class="mini" data-op="renew">Renew</button> <button class="mini" data-op="site">${a.showOnSite ? 'Hide' : 'Show'} on site</button> <button class="mini danger" data-op="end">End</button>` : ''}${adm && a.agreementFileId ? ` <button class="mini" data-file="${a.agreementFileId}">Agreement</button>${a.letterFileId ? ` <button class="mini" data-file="${a.letterFileId}">Letter of appointment</button>` : ''}` : ''}${adm && a.certificateFileId ? ` <button class="mini" data-file="${a.certificateFileId}">Certificate</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">No appointments yet.</td></tr>'}</tbody></table>
      <h3 style="margin-top:28px">${isNet ? 'Add someone to the management team' : 'Appoint or invite someone'}</h3><p class="meta" style="margin-top:-6px" ${isNet ? 'hidden' : ''}>Enter just an email and a role. It works for new people and for anyone already in ACRI Journals: an existing board member of another journal is simply invited to this one as well, with their details already filled in.</p><form id="apf" class="rev">${isNet ? `
      <div class="row3"><div class="f"><label>Role *</label><select name="role">${Object.entries(NET_ROLE_LABEL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select><small>Strategist and Controller of Journals get portal access; Management team is a title only.</small></div><div class="f"><label>Title shown on the website <span id="tlreq">*</span></label><input name="title" placeholder="e.g. President, Chairperson, Head of Operations"></div><div class="f"><label>Email *</label><input name="email" type="email" required></div></div>
      <div class="row3"><div class="f"><label>First name <small>(optional)</small></label><input name="given"></div><div class="f"><label>Last name <small>(optional)</small></label><input name="family"></div><div class="f"><label>Link valid for</label><select name="days">${[[1, '24 hours'], [3, '3 days'], [7, '7 days'], [14, '14 days'], [30, '30 days']].map(([d, l]) => `<option value="${d}" ${d === 7 ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
      <div class="row3"><div class="f"><label>From</label><input name="start" type="date" value="${today}"></div><div class="f"><label>Until</label><input name="end" type="date" value="${plus2}"></div></div>
      <label class="chk"><input type="checkbox" name="show" checked> Show on the Management page once they accept</label>
      <p class="meta">That's all. They receive a personal link where they add their own photo, designation, organisation and a short biography, and accept the appointment. Management members are not editors, so there is no editorial agreement, no reviewing and no ISSN details to fill in.</p>
      <button class="btn btn-primary">Send invitation</button></form>` : `
      <div class="row3"><div class="f"><label>Role</label><select name="role">${isNet ? '<option value="mgmt">Management team</option>' : Object.entries(ROLE_LABEL).filter(([k]) => adm || k !== 'eic').map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div><div class="f"><label>Title shown ${isNet ? '*' : '(optional)'}</label><input name="title" ${isNet ? 'required' : ''} placeholder="${isNet ? 'e.g. Chairperson, President, Managing Director' : 'e.g. Associate Editor, Section Editor — Finance'}"></div><div class="f"><label>Email</label><input name="email" type="email" required></div></div>
      <div class="row3"><div class="f"><label>First name</label><input name="given"></div><div class="f"><label>Last name</label><input name="family"></div><div class="f"><label>Degrees</label><input name="degrees" placeholder="PhD"></div></div>
      <div class="row3"><div class="f"><label>Designation</label><input name="designation" placeholder="e.g. Professor"></div><div class="f"><label>Department</label><input name="department"></div><div class="f"><label>Country</label><input name="country" value="India"></div></div>
      <div class="row2"><div class="f"><label>Institutional email (not Gmail/Yahoo)</label><input name="instEmail" type="email"></div><div class="f"><label>Institutional profile link</label><input name="profileUrl" type="url" placeholder="https://university.edu/faculty/…"></div></div>
      <div class="f"><label>Institutional address <small>(the member\'s university or organisation, not home)</small></label><input name="instAddress" placeholder="Department, Institution, Street, City, PIN, Country"></div>
      <p class="meta" style="margin-top:-4px">ISSN India and indexing services need these details on the board page for every member: designation, institution, full address, institutional email and profile link.</p>
      <div class="row3"><div class="f"><label>Institution</label><input name="affiliation"></div><div class="f"><label>Term starts</label><input name="start" type="date" value="${today}"></div><div class="f"><label>Term ends</label><input name="end" type="date" value="${plus2}"></div></div>
      <div class="row3"><div class="f"><label>Link valid for</label><select name="days">${[[1, '24 hours'], [3, '3 days'], [7, '7 days'], [14, '14 days'], [30, '30 days']].map(([d, l]) => `<option value="${d}" ${d === 7 ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
      ${isNet ? '' : `<div id="fwx" class="panel" style="border:1px solid var(--line);margin:6px 0 12px" hidden><b>Editorial Fellow (student)</b><p class="meta" style="margin:4px 0 8px">Fellows assist the editors on manuscripts given to them: anonymised copies only, no decisions, no contact with authors. A fellowship lasts up to one year and can be renewed.</p>
        <div class="row2"><div class="f"><label>Level</label><input name="level" placeholder="e.g. Class 11 student · BBA student · MA student"></div><div class="f"><label>&nbsp;</label><label class="chk"><input type="checkbox" name="minor"> The student is under 18</label></div></div>
        <label class="chk" id="fwc" hidden><input type="checkbox" name="consent"> <span>I have the written consent of a parent or guardian <b>and</b> of the school, and will keep the forms on file. (On the website, under-18 fellows are shown with name, level and school only.)</span></label></div>`}
      <label class="chk"><input type="checkbox" name="show" checked> Show on the ${isNet ? 'management' : "journal's editorial board"} page once signed</label><p class="meta"><b>Only the email and role are required.</b> The person fills in their own name, photo, designation, institution, address, profile link and reviewing preferences from their personal link. Anything you enter here is pre-filled for them to check.</p>
      <button class="btn btn-primary">Send appointment & agreement</button></form>`}
      <div ${isNet ? 'hidden' : ''}><h3 style="margin-top:32px">Bring across your existing editorial board</h3>
      <p class="meta">Paste one row per member, with this header row first. Each person gets a personal link to confirm their details, set their reviewing preferences and password, and sign the agreement. Their membership starts when they sign. <b>role</b> is eic, senior, editor or board.</p>
      <form id="imf"><textarea name="csv" class="inp" rows="7" style="font-family:monospace;font-size:12.5px">role,title,given,family,email,degrees,designation,department,affiliation,instAddress,instEmail,profileUrl,country,orcid,start,end
board,,Asha,Mehta,asha.mehta@university.edu,PhD,Professor,Department of Management,Gujarat University,"Navrangpura, Ahmedabad 380009, India",asha.mehta@university.edu,https://university.edu/faculty/asha-mehta,India,,${today},${plus2}</textarea>
      <div style="display:flex;gap:10px;align-items:center;margin-top:10px;flex-wrap:wrap"><label>Links valid for <select name="days">${[[1, '24 hours'], [3, '3 days'], [7, '7 days'], [14, '14 days']].map(([d, l]) => `<option value="${d}" ${d === 7 ? 'selected' : ''}>${l}</option>`).join('')}</select></label><button class="btn btn-primary">Send links to all</button></div><div id="imr" style="margin-top:10px"></div></form>
      <h3 style="margin-top:32px">Recommendations from the board</h3><div id="recs"><div class="loading">Loading…</div></div></div>`;
    $('#imf').onsubmit = (e) => { e.preventDefault(); const f = e.target; run(e.submitter, async () => { const r2 = await api('team.import', { journal: cur, csv: f.csv.value, days: f.days.value }); $('#imr').innerHTML = `<div class="msg ${r2.sent ? 'ok' : 'err'}">${r2.sent} link(s) sent.</div>` + r2.results.filter(x => !x.ok).map(x => `<div class="msg err">Row ${x.row} (${esc(x.email)}): ${esc(x.error)}</div>`).join(''); if (r2.sent) setTimeout(() => vAdmin('team', { j: cur }), 2500); }); };
    (async () => { const rr = await api('rec.list', {}); const L = rr.items.filter(x => x.journal === cur); $('#recs').innerHTML = L.length ? `<table class="list"><thead><tr><th>Recommended</th><th>Type</th><th>By</th><th>Status</th><th></th></tr></thead><tbody>${L.map(x => `<tr><td><b>${esc(x.name)}</b><div class="meta">${esc([x.email, x.affiliation].filter(Boolean).join(' · '))}${x.url ? ` · <a href="${esc(x.url)}" target="_blank">link</a>` : ''}</div>${x.note ? `<div class="meta">${esc(x.note)}</div>` : ''}</td><td>${esc(rr.kinds[x.kind] || x.kind)}</td><td class="meta">${esc(x.byName)}<br>${fmt(x.created)}</td><td>${st(x.status === 'new' ? 'submitted' : x.status === 'contacted' ? 'proof' : x.status === 'accepted' || x.status === 'done' ? 'published' : 'draft', x.status)}</td><td style="white-space:nowrap">${x.email ? `<button class="mini" data-ri="${x.id}">Send invitation</button> ` : ''}<select class="mini" data-rs="${x.id}">${['new', 'contacted', 'accepted', 'declined', 'done'].map(o => `<option ${o === x.status ? 'selected' : ''}>${o}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table>` : '<div class="empty">No recommendations yet. Board members can send them from Editor tools.</div>';
      $$('[data-ri]').forEach(b => b.onclick = () => run(b, async () => { const msg = prompt('Add a personal line to the invitation (optional):', ''); if (msg === null) return; const x = await api('rec.update', { id: b.dataset.ri, op: 'invite', message: msg }); toast(x.message); }));
      $$('[data-rs]').forEach(sl => sl.onchange = () => api('rec.update', { id: sl.dataset.rs, status: sl.value }).then(() => toast('Updated.'))); })().catch(e => { $('#recs').innerHTML = `<div class="msg err">${esc(e.message)}</div>`; });
    $('[name=j]').onchange = (e) => go('admin/team?j=' + e.target.value);
    $$('[data-copy]').forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.copy); toast('Link copied. Share it only with this person.'); } catch { prompt('Copy this personal link:', b.dataset.copy); } });
    if (isNet) { const rs = $('#apf').elements.role; rs.onchange = () => { $('#tlreq').hidden = rs.value !== 'mgmt'; $('#apf').elements.title.placeholder = rs.value === 'mgmt' ? 'e.g. President, Chairperson, Head of Operations' : rs.value === 'controller' ? 'Controller of Journals, ACRI (optional)' : 'Strategist, ACRI Journals (optional)'; }; }
    if (!isNet) { const F = $('#apf').elements, sync = () => { const fw = F.role.value === 'fellow'; $('#fwx').hidden = !fw; $('#fwc').hidden = !(fw && F.minor.checked); if (fw && F.start.value) { const d = new Date(F.start.value); d.setFullYear(d.getFullYear() + 1); d.setDate(d.getDate() - 1); F.end.value = d.toISOString().slice(0, 10); } }; F.role.addEventListener('change', sync); F.minor.addEventListener('change', sync); }
    $('#apf').onsubmit = (e) => { e.preventDefault(); const f = e.target, v = (k) => f[k] ? f[k].value : ''; run(e.submitter, async () => { await api('team.appoint', { journal: cur, role: v('role'), title: v('title'), email: v('email'), given: v('given'), family: v('family'), degrees: v('degrees'), affiliation: v('affiliation'), designation: v('designation'), department: v('department'), country: v('country'), instEmail: v('instEmail'), profileUrl: v('profileUrl'), instAddress: v('instAddress'), start: v('start'), end: v('end'), showOnSite: f.show.checked, days: v('days'), level: v('level'), minor: !!(f.minor && f.minor.checked), consent: !!(f.consent && f.consent.checked) }); toast(isNet ? 'Invitation sent' : 'Appointment sent for signature'); vAdmin('team', { j: cur }); }); };
    $$('[data-op]').forEach(b => b.onclick = () => run(b, async () => {
      const id = b.closest('[data-a]').dataset.a, a = rows.find(x => x.id === id), op = b.dataset.op;
      if (op === 'resend') { const d = prompt('Send a new link valid for how many days? (1, 3, 7, 14 or 30)', '7'); if (!d) return; await api('team.resend', { id, days: Number(d) }); }
      if (op === 'withdraw' && confirm('Withdraw this appointment?')) await api('team.end', { id, reason: 'Withdrawn' });
      if (op === 'site') await api('team.update', { id, showOnSite: !a.showOnSite });
      if (op === 'invite') return inviteElsewhere(b, a);
      if (op === 'aplet') { const send = confirm('Issue the Letter of Appointment (role and responsibilities, signed) and email it to ' + a.email + '?\n\nOK = issue and email · Cancel = issue and download only'); const r = await api('team.letter', { id, send }); download(r.name, 'application/pdf', r.data); toast(r.message); return vAdmin('team', { j: cur }); }
      if (op === 'message') return editMessage(b, a);
      if (op === 'resdate') { const d = prompt('Agree a different last day (YYYY-MM-DD). Today = it takes effect now.', a.resignation.lastDay); if (!d) return; const r = await api('team.resignation', { id, lastDay: d }); toast(r.message); return vAdmin('team', { j: cur }); }
      if (op === 'order') { const o = prompt('Position on the management page (1 = first):', a.order || ''); if (o === null) return; await api('team.update', { id, order: o }); }
      if (op === 'renew') { const end = prompt('Renew until (YYYY-MM-DD)? A new agreement will be sent for signature.', new Date(new Date(a.end).getTime() + 2 * 365 * 864e5).toISOString().slice(0, 10)); if (!end) return; await api('team.renew', { id, end }); }
      if (op === 'end') { const reason = prompt('Reason for ending this appointment early (shared with the editor):', 'Stepped down'); if (reason === null) return; const revoke = confirm('Is this a removal for breach? OK = removal (no certificate). Cancel = normal ending (certificate issued).'); await api('team.end', { id, reason, revoke }); }
      toast('Done'); vAdmin('team', { j: cur });
    }));
    $$('[data-file]').forEach(b => b.onclick = () => run(b, async () => { const f = await api('team.file', { fileId: b.dataset.file }); download(f.name, f.mime, f.data); }));
  }

  // ---------- journals
  async function tJournals(box, q, J) {
    const edit = (j = {}) => `<form class="rev jf"><div class="row3"><div class="f"><label>Slug (URL)</label><input name="slug" value="${esc(j.slug || '')}" ${j.slug ? 'readonly' : ''} placeholder="e.g. ijelf"></div><div class="f"><label>Code</label><input name="code" value="${esc(j.code || '')}"></div><div class="f"><label>Accent colour</label><input name="accent" type="color" value="${esc(j.accent || '#0B2545')}"></div></div>
      <div class="f"><label>Full name</label><input name="name" value="${esc(j.name || '')}"></div>
      <div class="row2"><div class="f"><label>Abbreviation (ISO 4)</label><input name="abbrev" value="${esc(j.abbrev || '')}"></div><div class="f"><label>Frequency</label><select name="frequency">${FREQ.map(f => `<option ${f === j.frequency ? 'selected' : ''}>${f}</option>`).join('')}</select></div></div>
      <div class="row3"><div class="f"><label>Scope</label><select name="scopeType"><option value="international" ${j.scopeType !== 'national' ? 'selected' : ''}>International</option><option value="national" ${j.scopeType === 'national' ? 'selected' : ''}>National</option></select><small>An "International" title needs board members from institutions abroad (ISSN India rule).</small></div><div class="f"><label>Starting year</label><input name="startYear" value="${esc(j.startYear || j.since || new Date().getFullYear())}"></div><div class="f"><label>Subject area (as on the ISSN form)</label><input name="subjectArea" value="${esc(j.subjectArea || '')}"></div></div>
      <div class="row3"><div class="f"><label>e-ISSN (if assigned)</label><input name="issnOnline" value="${esc(j.issnOnline || '')}" placeholder="leave blank until assigned"></div><div class="f"><label>p-ISSN (if print)</label><input name="issnPrint" value="${esc(j.issnPrint || '')}"></div><div class="f"><label>Languages</label><input name="languages" value="${esc((j.languages || ['English']).join(', '))}"></div></div>
      ${j.slug ? `<div class="f"><label>Logos</label><div class="files">${[['logo', 'Full logo (emblem + name)'], ['mark', 'Emblem only (square)'], ['logo-white', 'Full logo, white (optional)'], ['mark-white', 'Emblem, white (optional)']].map(([k, l]) => `<div class="file"><img src="/assets/journals/${esc(j.slug)}/${k}.png" onerror="this.src='/assets/journals/${esc(j.slug)}/${k}.svg'" style="width:44px;height:44px;object-fit:contain;background:${k.includes('white') ? esc(j.accent) : '#fff'};border-radius:6px"><span class="nm">${l}</span><input type="file" accept=".png,.svg" data-logo="${k}" style="max-width:190px"><button type="button" class="mini" data-logodel="${k}">Use generated</button></div>`).join('')}</div><small>Without an uploaded logo, the site automatically generates one in the ACRI Journals globe-and-laurel style, in the journal's colour. Upload a transparent PNG (at least 1000 px) or an SVG.</small></div>` : '<p class="meta">A logo in the ACRI Journals house style is generated automatically for every new journal. You can upload your own after saving.</p>'}
      ${j.partner ? `<fieldset class="hostf"><legend>Publisher (hosted journal)</legend>
        <div class="row2"><div class="f"><label>Institution (publisher) *</label><input name="pubName" value="${esc(j.publisher?.name || '')}"></div><div class="f"><label>Type</label><select name="pubType">${['School', 'College', 'University', 'Research institute', 'Other'].map(t => `<option ${t === j.publisher?.type ? 'selected' : ''}>${t}</option>`).join('')}</select></div></div>
        <div class="f"><label>Publisher postal address * <small>(required by ISSN India; shown on this journal's About page)</small></label><input name="pubAddress" value="${esc(j.publisher?.address || '')}"></div>
        <div class="row3"><div class="f"><label>Website</label><input name="pubWebsite" value="${esc(j.publisher?.website || '')}" placeholder="https://"></div><div class="f"><label>Email</label><input name="pubEmail" value="${esc(j.publisher?.email || '')}"></div><div class="f"><label>Phone</label><input name="pubPhone" value="${esc(j.publisher?.phone || '')}"></div></div>
        <div class="f"><label>Institution logo <small>(shown on the journal and its sign-in page; PNG, ideally transparent)</small></label><input type="file" accept="image/png" data-logo="inst"> ${j.instLogo ? '<span class="meta">Uploaded ✓</span>' : ''}</div>
        <label class="chk"><input type="checkbox" name="schoolJournal" ${j.schoolJournal ? 'checked' : ''} ${isAdmin() ? '' : 'disabled'}> School journal (authors under 18: child safeguarding rules apply)</label>
        <p class="meta">Branded sign-in page: <a href="/journals/${esc(j.slug)}/login/" target="_blank">/journals/${esc(j.slug)}/login/</a></p></fieldset>` : ''}
      <div ${!isAdmin() ? 'hidden' : ''}><div class="row2"><div class="f"><label>No-reply sender (notifications)</label><input name="noReplyEmail" value="${esc(j.noReplyEmail || '')}" placeholder="${esc((j.slug || 'slug') + '-no-reply@journals.acriindia.org')}"></div><div class="f"><label>Editors' address (decisions, reviewers)</label><input name="editorEmail" value="${esc(j.editorEmail || '')}" placeholder="editor@journals.acriindia.org"></div></div>
      <div class="f"><label>Journal office (submission alerts, replies, enquiries)</label><input name="officeEmail" value="${esc(j.officeEmail || '')}" placeholder="controller@journals.acriindia.org"></div>
      <div class="row2"><div class="f"><label>Home school / unit</label><input name="school" value="${esc(j.school || '')}"></div><div class="f"><label>Previous website</label><input name="legacyUrl" value="${esc(j.legacyUrl || '')}"></div></div>
      </div><div class="f"><label>Aims and scope</label><textarea name="scope">${esc(j.scope || '')}</textarea></div>
      <div class="row2"><div class="f"><label>Subjects (one per line)</label><textarea name="subjects">${esc((j.subjects || []).join('\n'))}</textarea></div><div class="f"><label>Article types (one per line)</label><textarea name="articleTypes">${esc((j.articleTypes || []).join('\n'))}</textarea></div></div>
      <div class="f" ${!isAdmin() ? 'hidden' : ''}><label>Extra people on the board page (honorary, without portal access): Role | Name | Affiliation | ORCID</label><textarea name="boardExtra">${esc((j.boardExtra || []).map(b => [b.role, b.name, b.affiliation || '', b.orcid || ''].join(' | ')).join('\n'))}</textarea><small>Editors appointed through Editorial team appear on the board page automatically.</small></div>
      <div class="row2" ${!isAdmin() ? 'hidden' : ''}><label class="chk"><input type="checkbox" name="active" ${j.active !== false ? 'checked' : ''}> Active (shown on the site)</label><div class="f"><label>Next manuscript number this year (optional)</label><input name="serial" placeholder="e.g. 20"></div></div>
      <button class="btn btn-primary">Save & publish to website</button></form>`;
    const adm = (S.admitted || []).filter(c => !c.appId);
    box.innerHTML = J.map(j => `<details style="margin-bottom:10px"><summary style="cursor:pointer;font:600 16px var(--serif);padding:10px 0"><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${esc(j.accent)};margin-right:8px"></span>${esc(j.code)} — ${esc(j.name)} <span class="meta">· ${esc(j.frequency || '')}${j.jsamStatus && j.jsamStatus !== 'good' ? ' · JSAM: ' + esc(j.jsamStatus) : ''}</span></summary>${edit(j)}</details>`).join('') + (isAdmin() ? `<details><summary style="cursor:pointer;font:600 16px var(--serif);padding:10px 0">+ Add a new journal</summary><div class="f" style="margin-top:10px"><label>JSAM admission *</label><select id="njcase" class="inp">${adm.length ? adm.map(c => `<option value="${esc(c.id)}">${esc(c.ref)} · ${esc(c.title)}</option>`).join('') : '<option value="">No admitted case: admit the new journal in JSAM first</option>'}</select><small>A new journal needs a JSAM admission decision first. For a hosted (school, college or university) journal, use Hosted journals instead.</small></div>${edit()}</details>` : '');
    $$('.jf').forEach(f => f.onsubmit = (e) => {
      e.preventDefault(); const v = (n) => f.elements[n].value.trim(); const lines = (n) => v(n).split('\n').map(s => s.trim()).filter(Boolean);
      const j = { slug: v('slug'), code: v('code'), name: v('name'), accent: v('accent'), abbrev: v('abbrev'), issn: v('issnOnline'), issnOnline: v('issnOnline'), issnPrint: v('issnPrint'), scopeType: v('scopeType'), startYear: v('startYear'), subjectArea: v('subjectArea'), languages: v('languages').split(',').map(x => x.trim()).filter(Boolean), formats: ['Online'], frequency: v('frequency'), noReplyEmail: v('noReplyEmail'), editorEmail: v('editorEmail'), officeEmail: v('officeEmail'), school: v('school'), legacyUrl: v('legacyUrl'), scope: v('scope'), subjects: lines('subjects'), articleTypes: lines('articleTypes'), active: f.elements.active.checked,
        boardExtra: lines('boardExtra').map(l => { const [role, name, affiliation, orcid] = l.split('|').map(s => (s || '').trim()); return { role, group: role, name, affiliation, orcid }; }) };
      if (f.elements.pubName) { j.partner = true; j.publisher = { name: v('pubName'), type: v('pubType'), address: v('pubAddress'), website: v('pubWebsite'), email: v('pubEmail'), phone: v('pubPhone') }; j.schoolJournal = f.elements.schoolJournal.checked; }
      const old = J.find(x => x.slug === j.slug); if (old) { j.serialStart = old.serialStart || {}; j.since = old.since; }
      if (v('serial')) j.serialStart = Object.assign({}, j.serialStart, { [new Date().getFullYear()]: Number(v('serial')) });
      run(e.submitter, async () => { const r = await api('adm.saveJournal', { journal: j, jsamCase: old ? '' : ($('#njcase')?.value || '') }); toast(r.message || 'Saved. The website is rebuilding.'); });
    });
    $$('[data-logo]').forEach(inp => inp.onchange = () => { const f = inp.files[0]; if (!f) return; const slug = inp.closest('form').elements.slug.value; run(null, async () => { const r = await api('adm.logo', { journal: slug, kind: inp.dataset.logo, name: f.name, mime: f.type, data: await fileToB64(f) }); toast(r.message); }); });
    $$('[data-logodel]').forEach(b => b.onclick = () => { const slug = b.closest('form').elements.slug.value; if (confirm('Remove this uploaded logo and use the generated one?')) run(b, async () => { const r = await api('adm.logo', { journal: slug, kind: b.dataset.logodel }); toast(r.message); }); });
  }

  async function tIssues(box, q, J) {
    box.innerHTML = `<form class="rev" id="isf"><div class="row3"><div class="f"><label>Journal</label><select name="journal">${J.map(j => `<option value="${j.slug}">${esc(j.code)}</option>`).join('')}</select></div><div class="f"><label>Volume</label><input name="volume" type="number" min="1"></div><div class="f"><label>Issue</label><input name="issue" type="number" min="1"></div></div>
      <div class="row3"><div class="f"><label>Year</label><input name="year" value="${new Date().getFullYear()}"></div><div class="f"><label>Label</label><input name="label" placeholder="e.g. December 2025 or Jan–Feb 2027"></div><div class="f"><label>Status</label><select name="status"><option value="open">Open (collecting articles)</option><option value="published">Published</option></select></div></div>
      <div class="f"><label>Issue title / theme (optional)</label><input name="title"></div><div class="f"><label>Full-issue PDF URL (optional)</label><input name="pdf"></div>
      <label class="chk"><input type="checkbox" name="silent"> Don't send the "new issue" email for this one (e.g. back issues)</label><button class="btn btn-primary">Save issue</button></form>
      ${J.map(j => `<h3>${esc(j.code)}</h3>${(j.issues || []).map(i => `<div class="file"><span class="k">Vol ${esc(i.volume)} · No ${esc(i.issue)}</span><span class="nm">${esc(i.label || i.year)} ${esc(i.title || '')}</span>${st(i.status === 'published' ? 'published' : 'draft', i.status)}</div>`).join('') || '<p class="meta">No issues yet.</p>'}`).join('')}`;
    $('#isf').onsubmit = (e) => { e.preventDefault(); const f = e.target; run(e.submitter, async () => { await api('adm.saveIssue', { issue: Object.assign(Object.fromEntries(['journal', 'volume', 'issue', 'year', 'label', 'status', 'title', 'pdf'].map(k => [k, f.elements[k].value])), { silent: f.silent.checked }) }); toast('Issue saved'); vAdmin('issues', {}); }); };
  }

  // ---------- ISSN & indexing readiness
  async function tIndexing(box, q, J, jsel) {
    const cur = q.j || J[0]?.slug;
    const { r, stages } = await api('idx.readiness', { journal: cur });
    const L = r.lists, adm = isAdmin();
    const stage = r.issnStatus || 'not_applied';
    const flow = ['not_applied', 'ready', 'applied', 'verification', 'provisional', 'assigned'];
    box.innerHTML = `<div style="display:flex;gap:12px;align-items:center;margin-bottom:16px;flex-wrap:wrap"><b>Journal</b> ${jsel('j', cur)}<span class="meta">${r.stats.articles} articles · ${r.stats.issues} issues · ${r.stats.eb} board members (${r.stats.foreignEb} abroad)</span></div>
      <div class="rev" style="border-color:var(--navy)"><div class="hd"><span><b>ISSN (online)</b> ${r.issnOnline ? '· ' + esc(r.issnOnline) : ''}</span>${st({ assigned: 'published', provisional: 'proof', ready: 'published', applied: 'proof', verification: 'proof' }[stage] || 'draft', stages[stage] || stage)}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin:10px 0">${flow.map(k => `<span class="chip" style="${k === stage ? 'background:var(--navy);color:#fff;border-color:var(--navy)' : ''}">${esc(stages[k])}</span>`).join('<span class="meta">→</span>')}</div>
        ${adm ? `<div class="actions" style="margin-top:6px">${!r.issnOnline ? `<button class="btn btn-primary" id="pack">Open ISSN application pack</button>` : ''}${['not_applied', 'ready'].includes(stage) && !r.issnOnline ? '<button class="btn btn-ghost" data-stage="applied">Mark as applied</button>' : ''}${stage === 'applied' ? '<button class="btn btn-ghost" data-stage="verification">EB verification mails sent</button>' : ''}${['applied', 'verification'].includes(stage) ? '<button class="btn btn-ghost" data-stage="provisional">Provisional ISSN received</button>' : ''}${stage === 'provisional' ? '<button class="btn btn-green" data-stage="assigned">ISSN confirmed</button>' : ''}</div>` : ''}
        ${r.issnApp && Object.keys(r.issnApp).length ? `<p class="meta" style="margin:10px 0 0">${Object.entries(r.issnApp).map(([k, v]) => esc(k) + ': ' + esc(v)).join(' · ')}</p>` : ''}
        <div id="packbox"></div></div>
      <div class="grid4" style="margin:18px 0">${Object.entries(L).map(([k, l]) => `<a class="stat" href="#ix-${k}" style="text-decoration:none;color:inherit"><b>${l.score.done}/${l.score.total}</b><span>${esc(l.title)}${l.score.ready ? ' · <span style="color:var(--green);font-weight:700">ready</span>' : ''}</span></a>`).join('')}</div>
      ${Object.entries(L).map(([k, l]) => `<h3 id="ix-${k}">${esc(l.title)}</h3>${l.items.map(it => `<div class="file" style="align-items:flex-start"><span style="font-size:18px;line-height:1;color:${it.ok ? 'var(--green)' : '#B42318'}">${it.ok ? '✓' : '○'}</span><span class="nm"><b style="font-weight:${it.ok ? 500 : 600}">${esc(it.label)}</b>${it.detail ? `<div class="meta">${esc(it.detail)}</div>` : ''}</span>${it.auto ? '<span class="meta" title="Checked automatically from live data">auto</span>' : `<label class="chk" style="margin:0;white-space:nowrap"><input type="checkbox" data-tick="${esc(it.key)}" ${it.ok ? 'checked' : ''}> done</label>`}</div>`).join('')}`).join('')}
      <p class="meta" style="margin-top:16px">Readiness is re-checked every morning. When a journal without an ISSN passes every required item, its status changes to "Ready to apply" and admins get an email.</p>`;
    $('[name=j]').onchange = (e) => go('admin/indexing?j=' + e.target.value);
    $$('[data-tick]').forEach(c => c.onchange = () => run(null, async () => { await api('idx.tick', { journal: cur, key: c.dataset.tick, ok: c.checked }); toast('Saved'); }));
    $$('[data-stage]').forEach(b => b.onclick = () => {
      const st2 = b.dataset.stage; let app = {}, issn;
      if (st2 === 'applied') { const n = prompt('ISSN application / reference number (from nsl.niscpr.res.in):'); if (n === null) return; app.applicationNo = n; if (!confirm('Mark as applied? All Editorial Board members will be emailed to expect, and answer within 3 days, a verification email from the ISSN office.')) return; }
      if (st2 === 'provisional' || st2 === 'assigned') { issn = prompt('ISSN (format 1234-567X):', r.issnOnline || ''); if (!issn) return; }
      run(b, async () => { await api('idx.stage', { journal: cur, stage: st2, app, issn }); toast('Updated'); vAdmin('indexing', { j: cur }); });
    });
    $('#pack')?.addEventListener('click', (e) => run(e.target, async () => {
      const p = await api('idx.pack', { journal: cur });
      $('#packbox').innerHTML = `<h3>ISSN India online form (prefilled)</h3><p class="meta">Open <a href="${esc(p.applyUrl)}" target="_blank">nsl.niscpr.res.in</a> → Apply Online. The form times out after 20 minutes, so keep this page open and copy each value across.</p>
        <table class="list"><tbody>${p.form.map(([k, v]) => `<tr><td class="meta" style="width:34%">${esc(k)}</td><td>${v ? esc(v) : '<span style="color:#B42318">missing: fill in before applying</span>'}</td><td>${v ? `<button class="mini" data-copy="${esc(v)}">Copy</button>` : ''}</td></tr>`).join('')}</tbody></table>
        <h3>Post these enclosures</h3><ul style="font-size:14px">${p.enclosures.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        <h3>Email the board's profile links to the ISSN office</h3><textarea class="inp code" style="min-height:220px">${esc(p.email)}</textarea>`;
      $$('[data-copy]').forEach(b => b.onclick = () => navigator.clipboard.writeText(b.dataset.copy).then(() => toast('Copied')));
    }));
  }

  // ---------- back issues
  async function tBack(box, q, J, jsel) {
    const cur = q.j || J[0]?.slug;
    box.innerHTML = `<div style="display:flex;gap:12px;align-items:center;margin-bottom:16px;flex-wrap:wrap"><b>Journal</b> ${jsel('j', cur)}<button class="btn btn-primary" id="biadd">+ Add a back-issue article</button><button class="btn btn-ghost" id="bibulk">Bulk import (CSV)</button></div>
      <div class="msg info">Back issues keep their <b>original publication date, volume and issue</b>. Upload the original PDF (it stays the PDF of record), and optionally the Word file so the article also gets a full-text web page. <b>Register new DOI</b> mints a Zenodo DOI dated to the original publication and records any old DOI as the same work.</div>
      <div id="biform"></div><div id="bilist"><div class="loading">Loading…</div></div>`;
    $('[name=j]').onchange = (e) => go('admin/backissues?j=' + e.target.value);
    $('#biadd').onclick = () => biForm({ journal: cur, id: (J.find(j => j.slug === cur)?.code || '') + '-' + new Date().getFullYear() + '-', license: 'CC-BY-4.0', type: 'Original Research' }, true);
    $('#bibulk').onclick = () => {
      $('#biform').innerHTML = `<div class="rev"><h3>Bulk import</h3><p class="meta">Columns: <code>id, journal, type, title, authors, affiliations, abstract, keywords, volume, issue, published, doi, pdf</code>. Optional: <code>firstPage, lastPage, license</code>. Authors: <code>Given Family, PhD [1]; Given Family [1,2]</code>. Affiliations: <code>1=Dept, Univ | 2=Dept, Univ</code>. The <code>pdf</code> column takes a public URL (e.g. files.ijbmrs.org). <a href="/downloads/back-issues-template.csv">Download the template</a>.</p><textarea id="bicsv" class="inp code" style="min-height:220px" placeholder="Paste CSV including the header row"></textarea><div class="actions"><button class="btn btn-primary" id="bigo">Import</button></div><div id="bires"></div></div>`;
      $('#bigo').onclick = (e) => run(e.target, async () => { const r = await api('bi.bulk', { csv: $('#bicsv').value }); $('#bires').innerHTML = r.results.map(x => `<div class="file"><span class="k">${x.ok ? '✓' : '✗'}</span><span class="nm">${esc(x.id)}</span><span class="meta">${esc(x.error || 'saved')}</span></div>`).join(''); toast('Import finished. The site is rebuilding.'); });
    };
    const r = await api('bi.list', { journal: cur });
    $('#bilist').innerHTML = `<table class="list"><thead><tr><th>Article</th><th>Issue</th><th>Published</th><th>DOI</th><th></th></tr></thead><tbody>${r.items.map(a => `<tr data-id="${esc(a.id)}"><td><div class="t">${esc(a.title || a.id)}</div><div class="meta">${esc(a.id)}${a.live ? '' : ' · building…'}</div></td><td class="meta">${a.volume ? 'Vol ' + esc(a.volume) + ' · No ' + esc(a.issue) : 'New Online'}</td><td class="meta">${esc(a.published)}</td><td class="meta">${a.doi ? esc(a.doi) : '—'}${a.previousDoi ? `<div>prev. ${esc(a.previousDoi)}</div>` : ''}</td><td style="white-space:nowrap"><button class="mini" data-edit>Edit</button> ${/zenodo/.test(a.doi || '') && a.previousDoi !== undefined && a.previousDoi !== '' ? '' : '<button class="mini" data-doi>Register new DOI</button>'}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">No articles yet for this journal.</td></tr>'}</tbody></table>`;
    $$('[data-edit]').forEach(b => b.onclick = () => run(b, async () => { const g = await api('bi.get', { journal: cur, id: b.closest('[data-id]').dataset.id }); biForm(g.article, false); window.scrollTo(0, 0); }));
    $$('[data-doi]').forEach(b => b.onclick = () => { const id = b.closest('[data-id]').dataset.id; const primary = confirm('Register a NEW Zenodo DOI for ' + id + '?\n\nOK = the new DOI becomes the main DOI (the old one is kept and shown as "Original DOI").\nCancel = do nothing.'); if (!primary) return; run(b, async () => { const x = await api('bi.doi', { journal: cur, id }); toast('DOI registered: ' + x.doi); vAdmin('backissues', { j: cur }); }); });
  }
  function biForm(a, isNew) {
    const affLines = (a.affiliations || []).map(f => `${f.id} = ${f.name}`).join('\n');
    const auLines = (a.authors || []).map(x => `${x.given} ${x.family}${x.degrees ? ', ' + x.degrees : ''} [${(x.affiliations || []).join(',')}]${x.email ? ' | ' + x.email : ''}${x.orcid ? ' | ' + x.orcid : ''}${x.corresponding ? ' | *' : ''}`).join('\n');
    const absText = typeof a.abstract === 'string' ? a.abstract : (a.abstract?.sections || []).map(s => (s.heading ? s.heading + ': ' : '') + s.text).join('\n');
    $('#biform').innerHTML = `<form class="rev" id="bif"><h3>${isNew ? 'Add back-issue article' : 'Edit ' + esc(a.id)}</h3>
      <div class="row3"><div class="f"><label>Article ID</label><input name="id" value="${esc(a.id || '')}" ${isNew ? '' : 'readonly'} placeholder="IJBMRS-2025-001"></div><div class="f"><label>Type</label><input name="type" value="${esc(a.type || '')}"></div><div class="f"><label>Licence</label><select name="license">${['CC-BY-4.0', 'CC-BY-NC-4.0', 'CC-BY-NC-ND-4.0'].map(l => `<option ${l === a.license ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
      <div class="f"><label>Title</label><input name="title" value="${esc(a.title || '')}"></div><div class="f"><label>Subtitle</label><input name="subtitle" value="${esc(a.subtitle || '')}"></div>
      <div class="f"><label>Authors: one per line, "Given Family, Degrees [affiliation numbers] | email | ORCID | *" (the * marks the corresponding author)</label><textarea name="authors" style="min-height:100px">${esc(auLines)}</textarea></div>
      <div class="f"><label>Affiliations: one per line, "1 = Department, Institution, City, Country"</label><textarea name="affs" style="min-height:70px">${esc(affLines)}</textarea></div>
      <div class="f"><label>Abstract (for a structured abstract, start lines with "Objective:", "Methods:" and so on)</label><textarea name="abstract" style="min-height:120px">${esc(absText)}</textarea></div>
      <div class="f"><label>Keywords (separated by semicolons)</label><input name="keywords" value="${esc((a.keywords || []).join('; '))}"></div>
      <div class="row3"><div class="f"><label>Volume</label><input name="volume" value="${esc(a.volume || '')}"></div><div class="f"><label>Issue</label><input name="issue" value="${esc(a.issue || '')}"></div><div class="f"><label>Original publication date</label><input name="published" type="date" value="${esc(a.published || '')}"></div></div>
      <div class="row3"><div class="f"><label>First page</label><input name="firstPage" value="${esc(a.firstPage || '')}"></div><div class="f"><label>Last page</label><input name="lastPage" value="${esc(a.lastPage || '')}"></div><div class="f"><label>Existing / original DOI</label><input name="doi" value="${esc(a.previousDoi || a.doi || '')}" placeholder="10.xxxx/…"></div></div>
      <div class="row2"><div class="f"><label>Received</label><input name="received" type="date" value="${esc(a.received || '')}"></div><div class="f"><label>Accepted</label><input name="accepted" type="date" value="${esc(a.accepted || '')}"></div></div>
      <div class="f"><label>References (one per line, optional)</label><textarea name="refs" style="min-height:90px">${esc((a.references || []).map(r => r.text.replace(/<[^>]+>/g, '')).join('\n'))}</textarea></div>
      <div class="row2"><div class="slot"><b>Original PDF</b><small>${isNew ? 'Required unless you upload Word' : 'Upload only to replace'}</small><input type="file" name="pdf" accept=".pdf"></div><div class="slot"><b>Word file (optional)</b><small>Gives the article a full-text web page</small><input type="file" name="docx" accept=".docx"></div></div>
      <div class="actions"><button class="btn btn-green">Save article</button><button type="button" class="btn btn-ghost" id="bicancel">Cancel</button></div></form>`;
    $('#bicancel').onclick = () => $('#biform').innerHTML = '';
    $('#bif').onsubmit = (e) => {
      e.preventDefault(); const f = e.target, v = (n) => f.elements[n].value.trim();
      const affs = v('affs').split('\n').map(l => l.trim()).filter(Boolean).map((l, i) => { const m = l.match(/^(\d+)\s*[=.)]\s*(.+)$/); return m ? { id: Number(m[1]), name: m[2] } : { id: i + 1, name: l }; });
      const authors = v('authors').split('\n').map(l => l.trim()).filter(Boolean).map((l, i) => {
        const [main, email = '', orcid = '', star = ''] = l.split('|').map(s => s.trim());
        const am = main.match(/\[([\d,\s]*)\]/); const nm = main.replace(/\[.*?\]/, '').split(','); const parts = nm[0].trim().split(/\s+/); const family = parts.pop();
        return { given: parts.join(' '), family, degrees: (nm[1] || '').trim(), affiliations: am ? am[1].split(',').map(Number).filter(Boolean) : (affs.length ? [1] : []), email, orcid, corresponding: star === '*' || [email, orcid].includes('*') || (i === 0 && !/\*/.test(v('authors'))) };
      });
      const absLines = v('abstract').split('\n').map(l => l.trim()).filter(Boolean);
      const structured = absLines.length > 1 && absLines.every(l => /^[A-Z][A-Za-z ,&/]{2,40}:\s/.test(l));
      const abstract = structured ? { structured: true, sections: absLines.map(l => { const i = l.indexOf(':'); return { heading: l.slice(0, i), text: l.slice(i + 1).trim() }; }) } : v('abstract');
      const art = { id: v('id').toUpperCase(), journal: a.journal, type: v('type') || 'Original Research', title: v('title'), subtitle: v('subtitle') || undefined, authors, affiliations: affs, abstract, keywords: v('keywords').split(';').map(s => s.trim()).filter(Boolean),
        volume: v('volume'), issue: v('issue'), published: v('published'), firstPage: v('firstPage'), lastPage: v('lastPage'), received: v('received') || undefined, accepted: v('accepted') || undefined, license: v('license'),
        references: v('refs').split('\n').map(s => s.trim()).filter(Boolean).map(t => ({ text: t, doi: (t.match(/10\.\d{4,9}\/\S+[^\s.,;]/) || [])[0] })) };
      if (a.zenodo) { art.doi = a.doi; art.previousDoi = v('doi') && v('doi') !== a.doi ? v('doi') : a.previousDoi; art.zenodo = a.zenodo; } else art.doi = v('doi');
      run(e.submitter, async () => {
        const pdf = f.pdf.files[0] ? await fileToB64(f.pdf.files[0]) : null, docx = f.docx.files[0] ? await fileToB64(f.docx.files[0]) : null;
        const r = await api('bi.save', { article: art, pdf, docx }); toast(r.message); $('#biform').innerHTML = '';
      });
    };
  }

  // ---------- email & campaigns
  async function tEmail(box, q, J, jsel) {
    const sub = q.s || 'campaigns';
    box.innerHTML = `<div class="tabs" style="margin-top:-6px">${[['campaigns', 'Campaigns'], ['contacts', 'Lists & contacts'], ['automations', 'Automations']].map(([k, l]) => `<button data-es="${k}" class="${k === sub ? 'on' : ''}">${l}</button>`).join('')}</div><div id="es"></div>`;
    $$('[data-es]').forEach(b => b.onclick = () => go('admin/email?s=' + b.dataset.es));
    const es = $('#es');
    if (sub === 'contacts') return eContacts(es, q, J, jsel);
    if (sub === 'automations') return eAutomations(es, J);
    if (q.c) return eCompose(es, q.c === 'new' ? null : q.c, J);
    const r = await api('mail.campaigns');
    es.innerHTML = `<div class="actions" style="margin:0 0 16px"><a class="btn btn-primary" href="#/admin/email?c=new">+ New campaign</a></div>
      <div class="msg info">Campaigns are sent through ZeptoMail (or Brevo if CAMPAIGN_PROVIDER = brevo). Send only to people who opted in. Every email has a one-click unsubscribe link, and people who unsubscribe are never emailed again unless they resubscribe themselves.</div>
      <table class="list"><thead><tr><th>Campaign</th><th>List</th><th>Status</th><th>Sent</th><th></th></tr></thead><tbody>${r.items.map(c => `<tr data-c="${c.id}"><td><div class="t">${esc(c.subject)}</div><div class="meta">${esc((r.presets[c.preset] || {}).label || c.preset)} · ${esc(c.name)}</div></td><td class="meta">${esc((c.audience?.lists || []).join(', ').toUpperCase())}</td><td>${st({ draft: 'draft', scheduled: 'proof', sending: 'proof', sent: 'published', stopped: 'rejected', template: 'draft' }[c.status] || 'draft', c.status)}${c.scheduledAt && c.status === 'scheduled' ? `<div class="meta">${fmtT(c.scheduledAt)}</div>` : ''}</td><td class="meta">${c.stats?.total ? `${c.stats.sent || 0}/${c.stats.total}${c.stats.failed ? ' · ' + c.stats.failed + ' failed' : ''}` : '—'}${c.sentAt ? `<div>${fmt(c.sentAt)}</div>` : ''}</td>
        <td style="white-space:nowrap">${c.status === 'draft' ? '<button class="mini" data-ce>Edit</button> ' : ''}<button class="mini" data-cd>Duplicate</button>${['scheduled', 'sending'].includes(c.status) ? ' <button class="mini danger" data-cs>Stop</button>' : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">No campaigns yet.</td></tr>'}</tbody></table>`;
    $$('[data-ce]').forEach(b => b.onclick = () => go('admin/email?c=' + b.closest('[data-c]').dataset.c));
    $$('[data-cd]').forEach(b => b.onclick = () => run(b, async () => { const x = await api('mail.duplicate', { id: b.closest('[data-c]').dataset.c }); go('admin/email?c=' + x.id); }));
    $$('[data-cs]').forEach(b => b.onclick = () => { if (confirm('Stop sending this campaign? Emails already sent cannot be recalled.')) run(b, async () => { await api('mail.stop', { id: b.closest('[data-c]').dataset.c }); toast('Stopped'); vAdmin('email', {}); }); });
  }
  async function eCompose(es, id, J) {
    const r = await api('mail.campaigns'); const P = r.presets;
    const c = id ? r.items.find(x => x.id === id) : { preset: 'cfp', journal: J[0]?.slug || '', sender: 'noreply', audience: { lists: [J[0]?.slug || 'network'] }, content: {} };
    const lists = await api('mail.lists');
    const ct = c.content || {};
    es.innerHTML = `<div class="dgrid" style="grid-template-columns:1fr 1fr"><form id="cf">
      <div class="row2"><div class="f"><label>Journal (branding & sender)</label><select name="journal">${isAdmin() ? '<option value="">ACRI Journals (network)</option>' : ''}${J.map(j => `<option value="${j.slug}" ${c.journal === j.slug ? 'selected' : ''}>${esc(j.code)}</option>`).join('')}</select></div><div class="f"><label>Design</label><select name="preset">${Object.entries(P).map(([k, v]) => `<option value="${k}" ${c.preset === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></div></div>
      <div class="row2"><div class="f"><label>From</label><input class="inp" disabled value="newsletter@journals.acriindia.org (sent by Brevo)"><input type="hidden" name="sender" value="newsletter"><div class="meta">Replies go to the journal office (controller@) or the editors.</div></div><div class="f"><label>Internal name</label><input name="name" value="${esc(c.name || '')}"></div></div>
      <div class="f"><label>Send to lists</label><div>${lists.lists.map(l => `<label class="chk" style="display:inline-flex;margin-right:14px"><input type="checkbox" name="lists" value="${esc(l.list)}" ${(c.audience?.lists || []).includes(l.list) ? 'checked' : ''}>${esc(l.list === 'network' ? 'Network' : l.list.toUpperCase())} <span class="meta">&nbsp;(${l.subscribed || 0})</span></label>`).join('')}</div><small id="aud"></small></div>
      <div class="f"><label>Subject line</label><input name="subject" value="${esc(c.subject || '')}" placeholder="Call for papers: Volume 3, Issue 1"></div>
      <div class="f"><label>Preview text (shown after the subject in inboxes)</label><input name="preheader" value="${esc(c.preheader || '')}"></div>
      <div class="row2"><div class="f"><label>Heading</label><input name="heading" value="${esc(ct.heading || '')}"></div><div class="f"><label>Small label above heading (optional)</label><input name="kicker" value="${esc(ct.kicker || '')}"></div></div>
      <div class="f"><label>Subheading (optional)</label><input name="subheading" value="${esc(ct.subheading || '')}"></div>
      <div class="f"><label>Message</label><textarea name="body" style="min-height:180px">${esc(ct.body || '')}</textarea><small>Use **bold**, *italic*, [link text](https://…), "- " for bullet points, and a blank line between paragraphs. {{name}} inserts the first name.</small></div>
      <div class="f"><label>Key details: one per line, "Label | Value" (deadlines, dates, venue)</label><textarea name="dates" style="min-height:70px">${esc(ct.dates || '')}</textarea></div>
      <div class="row3"><div class="f"><label>Issue: volume</label><input name="volume" value="${esc(ct.volume || '')}"></div><div class="f"><label>Issue: number</label><input name="issue" value="${esc(ct.issue || '')}"></div><div class="f"><label>Digest: articles since</label><input name="since" type="date" value="${esc(ct.since || '')}"></div></div>
      <div class="f"><label>Image URL (optional, 1280 px wide)</label><input name="image" value="${esc(ct.image || '')}"></div>
      <div class="row2"><div class="f"><label>Button text</label><input name="ctaLabel" value="${esc(ct.ctaLabel || '')}" placeholder="Default for the design"></div><div class="f"><label>Button link</label><input name="ctaUrl" value="${esc(ct.ctaUrl || '')}" placeholder="Default: journal page or submission form"></div></div>
      <div class="f"><label>Sign-off</label><textarea name="signoff" style="min-height:60px">${esc(ct.signoff || '')}</textarea></div>
      <div class="actions"><button type="button" class="btn btn-ghost" id="csave">Save draft</button><button type="button" class="btn btn-ghost" id="ctest">Send test to me</button><button type="button" class="btn btn-green" id="csend">Send now</button></div>
      <div class="row2" style="margin-top:12px"><div class="f"><label>…or schedule for</label><input type="datetime-local" name="at" class="inp"></div><div class="f" style="justify-content:flex-end"><button type="button" class="btn btn-primary" id="csched">Schedule</button></div></div>
      </form><div><div class="meta" style="margin-bottom:6px">Live preview</div><iframe id="pv" style="width:100%;height:1100px;border:1px solid var(--line);border-radius:10px;background:#EEF1F5"></iframe></div></div>`;
    let cid = id;
    const gather = () => { const f = $('#cf'), v = n => f.elements[n].value; return { id: cid, journal: v('journal'), preset: v('preset'), sender: v('sender'), name: v('name') || v('subject'), subject: v('subject'), preheader: v('preheader'), audience: { lists: $$('[name=lists]:checked', f).map(x => x.value) }, content: { heading: v('heading'), kicker: v('kicker'), subheading: v('subheading'), body: v('body'), dates: v('dates'), volume: v('volume'), issue: v('issue'), since: v('since'), image: v('image'), ctaLabel: v('ctaLabel'), ctaUrl: v('ctaUrl'), signoff: v('signoff') } }; };
    let t; const preview = () => { clearTimeout(t); t = setTimeout(async () => { try { const g = gather(); const p = await api('mail.preview', { campaign: Object.assign({}, g, { subject: g.subject || 'Subject' }) }); $('#pv').srcdoc = p.html; const a = await api('mail.audience', { campaign: g }); $('#aud').textContent = a.count + ' subscribed recipients (duplicates removed)'; } catch (e) { } }, 600); };
    $('#cf').addEventListener('input', preview); $('#cf').addEventListener('change', preview); preview();
    const save = async () => { const r = await api('mail.save', { campaign: gather() }); cid = r.id; history.replaceState(null, '', '#/admin/email?c=' + cid); return cid; };
    $('#csave').onclick = (e) => run(e.target, async () => { await save(); toast('Draft saved'); });
    $('#ctest').onclick = (e) => run(e.target, async () => { await save(); const r = await api('mail.test', { id: cid }); toast(r.message || r.error, !r.ok); });
    $('#csend').onclick = (e) => { if (!confirm('Send this campaign now to everyone in the selected lists?')) return; run(e.target, async () => { await save(); const r = await api('mail.send', { id: cid }); toast(r.message); go('admin/email'); }); };
    $('#csched').onclick = (e) => { const at = $('#cf').elements.at.value; if (!at) return toast('Pick a date and time.', true); run(e.target, async () => { await save(); const r = await api('mail.send', { id: cid, at: new Date(at).toISOString() }); toast(r.message); go('admin/email'); }); };
  }
  async function eContacts(es, q, J, jsel) {
    const L = (await api('mail.lists')).lists; const cur = q.l || L[0]?.list || 'network';
    es.innerHTML = `<div class="grid4" style="margin-bottom:18px">${L.map(l => `<a class="stat" href="#/admin/email?s=contacts&l=${esc(l.list)}" style="text-decoration:none;color:inherit;${l.list === cur ? 'border-color:var(--navy)' : ''}"><b>${l.subscribed || 0}</b><span>${esc(l.list === 'network' ? 'Network list' : l.list.toUpperCase())} · ${l.pending || 0} pending · ${l.unsubscribed || 0} unsubscribed</span></a>`).join('')}</div>
      <div class="dgrid"><div><div class="sbox" style="margin-bottom:12px"><input id="cq" class="inp" placeholder="Search email or name"><select id="cst" class="inp" style="width:auto"><option value="">All statuses</option><option>subscribed</option><option>pending</option><option>unsubscribed</option></select><button class="btn btn-primary" id="cgo">Filter</button></div><div id="clist"></div></div>
      <aside><div class="rev"><h3>Add contacts to ${esc(cur === 'network' ? 'Network' : cur.toUpperCase())}</h3><div class="f"><textarea id="imp" style="min-height:160px" placeholder="one per line:\nname@uni.edu\nname@uni.edu, Dr Asha Patel\nAsha Patel <name@uni.edu>"></textarea></div>
      <div class="f"><label>Consent / source (required)</label><input id="impc" class="inp" placeholder="e.g. Opted in at ICOY 2027 registration"></div><div class="f"><label>Tags (optional)</label><input id="impt" class="inp" placeholder="authors; reviewers; ahmedabad"></div><button class="btn btn-primary" id="impgo">Add contacts</button>
      <p class="meta" style="margin-top:10px">Only add people who agreed to hear from you, or who have a professional relationship with the journal. Cold, purchased or scraped lists damage deliverability and are not allowed. People who unsubscribed are never re-added.</p></div></aside></div>`;
    const draw = async () => {
      const r = await api('mail.contacts', { list: cur, q: $('#cq').value, status: $('#cst').value });
      $('#clist').innerHTML = `<table class="list"><thead><tr><th>Contact</th><th>Status</th><th>Source</th><th></th></tr></thead><tbody>${r.items.map(c => `<tr data-e="${esc(c.email)}"><td><b>${esc(c.email)}</b><div class="meta">${esc(c.name || '')}${(c.tags || []).length ? ' · ' + esc(c.tags.join(', ')) : ''}</div></td><td>${st(c.status === 'subscribed' ? 'published' : c.status === 'pending' ? 'proof' : 'rejected', c.status)}${c.sentCount ? `<div class="meta">${c.sentCount} sent</div>` : ''}</td><td class="meta">${esc(c.source || '')}<div>${fmt(c.created)}</div></td><td style="white-space:nowrap">${c.status === 'subscribed' ? '<button class="mini" data-cs="unsubscribed">Unsubscribe</button>' : ''} <button class="mini danger" data-crm>Delete</button></td></tr>`).join('') || '<tr><td colspan="4" class="empty">No contacts.</td></tr>'}</tbody></table>`;
      $$('[data-cs]').forEach(b => b.onclick = () => run(b, async () => { await api('mail.setContact', { list: cur, email: b.closest('[data-e]').dataset.e, status: b.dataset.cs }); draw(); }));
      $$('[data-crm]').forEach(b => b.onclick = () => { if (confirm('Delete this contact permanently? (To stop emails but remember the opt-out, use Unsubscribe instead.)')) run(b, async () => { await api('mail.setContact', { list: cur, email: b.closest('[data-e]').dataset.e, remove: true }); draw(); }); });
    };
    $('#cgo').onclick = draw; draw();
    $('#impgo').onclick = (e) => run(e.target, async () => { const r = await api('mail.import', { list: cur, text: $('#imp').value, consent: $('#impc').value, tags: $('#impt').value }); toast(`${r.added} added, ${r.revived} reactivated, ${r.skipped} skipped`); $('#imp').value = ''; draw(); });
  }
  async function eAutomations(es, J) {
    const r = await api('mail.automations'), camps = (await api('mail.campaigns')).items.filter(c => ['draft', 'sent', 'template'].includes(c.status));
    const groups = {}; r.items.forEach(a => (groups[a.journal] ||= []).push(a));
    es.innerHTML = `<div class="msg info">Switch automations on or off at any time. Recurring and digest emails run each morning. New-article and new-issue alerts go out about 15 minutes after publication, once the page is live.</div>` + Object.entries(groups).map(([jn, items]) => `<h3>${esc(jn === 'network' ? 'Network (all journals)' : jn.toUpperCase())}</h3>${items.map(a => `<div class="rev" data-m="${a.id}"><div class="hd"><span><b>${esc(r.types[a.type] || a.type)}</b></span>${st(a.enabled ? 'published' : 'draft', a.enabled ? 'On' : 'Off')}</div>
      <div style="display:flex;gap:14px;flex-wrap:wrap;align-items:flex-end;font-size:14px">
      ${['digest', 'recurring'].includes(a.type) ? `<div class="f" style="margin:0"><label>Every (days)</label><input class="inp" data-k="everyDays" type="number" min="1" value="${esc(a.everyDays || '')}" style="width:100px"></div><div class="f" style="margin:0"><label>Stop after</label><input class="inp" data-k="endDate" type="date" value="${esc(String(a.endDate || '').slice(0, 10))}"></div>` : ''}
      ${a.type === 'recurring' ? `<div class="f" style="margin:0"><label>Campaign to repeat</label><select class="inp" data-k="campaignId"><option value="">Choose…</option>${camps.map(c => `<option value="${c.id}" ${a.campaignId === c.id ? 'selected' : ''}>${esc(c.subject)}</option>`).join('')}</select></div>` : ''}
      ${['new_article', 'new_issue'].includes(a.type) && jn !== 'network' ? `<label class="chk" style="margin:0 0 10px"><input type="checkbox" data-k="net" ${a.config?.includeNetwork ? 'checked' : ''}> Also send to the network list</label>` : ''}
      <button class="btn ${a.enabled ? 'btn-ghost' : 'btn-green'}" data-tog>${a.enabled ? 'Stop' : 'Enable'}</button><button class="btn btn-ghost" data-sv>Save</button>
      ${a.lastRun ? `<span class="meta">Last run ${esc(String(a.lastRun).slice(0, 10))}${a.nextRun ? ' · next ' + esc(String(a.nextRun).slice(0, 10)) : ''}</span>` : ''}</div></div>`).join('')}`).join('');
    const save = (row, extra) => { const g = k => $(`[data-k=${k}]`, row); const a = r.items.find(x => x.id === row.dataset.m); return api('mail.saveAutomation', Object.assign({ id: a.id, everyDays: g('everyDays')?.value, endDate: g('endDate')?.value, campaignId: g('campaignId')?.value, config: Object.assign({}, a.config, g('net') ? { includeNetwork: g('net').checked } : {}) }, extra)); };
    $$('[data-tog]').forEach(b => b.onclick = () => { const row = b.closest('[data-m]'); const a = r.items.find(x => x.id === row.dataset.m); run(b, async () => { await save(row, { enabled: !a.enabled }); toast(a.enabled ? 'Stopped' : 'Enabled'); vAdmin('email', { s: 'automations' }); }); });
    $$('[data-sv]').forEach(b => b.onclick = () => run(b, async () => { await save(b.closest('[data-m]'), {}); toast('Saved'); }));
  }

  // ---------- partners
  async function tPartners(box) {
    const r = await api('partner.list');
    const form = (x = {}) => `<form class="rev pf" data-id="${esc(x.id || '')}"><div class="row3"><div class="f"><label>Organisation</label><input name="name" value="${esc(x.name || '')}"></div><div class="f"><label>Type</label><select name="type">${r.types.map(t => `<option ${t === x.type ? 'selected' : ''}>${t}</option>`).join('')}</select></div><div class="f"><label>Status</label><select name="status">${['pending', 'approved', 'rejected', 'ended'].map(s => `<option ${s === (x.status || 'approved') ? 'selected' : ''}>${s}</option>`).join('')}</select></div></div>
      <div class="row3"><div class="f"><label>Website</label><input name="url" value="${esc(x.url || '')}"></div><div class="f"><label>Logo URL</label><input name="logoUrl" value="${esc(x.logoUrl || '')}"></div><div class="f"><label>Country</label><input name="country" value="${esc(x.country || '')}"></div></div>
      <div class="f"><label>Short description (public)</label><textarea name="description" style="min-height:60px">${esc(x.description || '')}</textarea></div>
      <div class="row3"><div class="f"><label>Contact person</label><input name="contactName" value="${esc(x.contactName || '')}"></div><div class="f"><label>Contact email</label><input name="contactEmail" value="${esc(x.contactEmail || '')}"></div><div class="f"><label>Display order</label><input name="order" value="${esc(x.order || '')}"></div></div>
      ${x.message ? `<div class="f"><label>Their message</label><div class="txt" style="white-space:pre-wrap;font-size:14px">${esc(x.message)}</div></div>` : ''}
      <div class="f"><label>Note to send with approval / rejection (optional)</label><input name="note" value=""></div>
      <label class="chk"><input type="checkbox" name="showOnSite" ${x.showOnSite !== false && String(x.showOnSite) !== 'false' ? 'checked' : ''}> Show on the Partners page</label><button class="btn btn-primary">Save</button></form>`;
    box.innerHTML = `<p class="meta">Partner applications come from <a href="#/partner-apply" target="_blank">the public form</a>. Approving a partner emails them and lists them on <a href="/partners/" target="_blank">/partners/</a>.</p>
      ${r.items.map(x => `<details style="margin-bottom:8px" ${x.status === 'pending' ? 'open' : ''}><summary style="cursor:pointer;padding:10px 0;font:600 16px var(--serif)">${esc(x.name)} <span class="meta">· ${esc(x.type)}</span> ${st({ pending: 'proof', approved: 'published', rejected: 'rejected', ended: 'draft' }[x.status], x.status)}</summary>${form(x)}</details>`).join('') || '<div class="empty">No partners yet.</div>'}
      <details><summary style="cursor:pointer;padding:10px 0;font:600 16px var(--serif)">+ Add a partner directly</summary>${form()}</details>`;
    $$('.pf').forEach(f => f.onsubmit = (e) => { e.preventDefault(); const v = n => f.elements[n].value; run(e.submitter, async () => { await api('partner.save', { partner: { id: f.dataset.id || undefined, name: v('name'), type: v('type'), status: v('status'), url: v('url'), logoUrl: v('logoUrl'), country: v('country'), description: v('description'), contactName: v('contactName'), contactEmail: v('contactEmail'), order: v('order'), note: v('note'), showOnSite: f.elements.showOnSite.checked } }); toast('Saved. The Partners page is updating.'); vAdmin('partners', {}); }); });
  }

  // ---------------------------------------------------------------- public: agreement, email preferences, partner application
  async function vTools(q) {
    const t = await api('me.tools'), v = q.v || 'letters';
    const tabs = [['letters', 'My letterhead'], ['register', 'My letters'], ['recommend', 'Recommend'], ['signature', 'My signature']];
    app.innerHTML = `<div class="page-h"><span class="kicker">Editorial board</span><h1 style="font:600 30px var(--serif);margin:6px 0 0">Editor tools</h1></div>
      <div class="tabs" style="margin-bottom:16px">${tabs.map(([k, l]) => `<button data-tv="${k}" class="${v === k ? 'on' : ''}">${l}</button>`).join('')}</div><div id="tb" class="panel"></div>`;
    $$('[data-tv]').forEach(b => b.onclick = () => go('tools?v=' + b.dataset.tv));
    const box = $('#tb'), jopts = t.journals.map(j => `<option value="${j.slug}">${esc(j.code)}: ${esc(j.name)}</option>`).join('');
    const help = '<div class="meta">Blank line = new paragraph · "- " for bullets · **bold** · *italic* · [link text](https://…)</div>';
    if (v === 'letters') {
      box.innerHTML = `${t.hasSignature ? '' : '<div class="msg info">Add your signature under "My signature" so it appears on your letters.</div>'}<div class="lgrid"><form id="lf">
        <p class="meta">Letters are written on your journal's letterhead, "From the desk of" you, and signed by you. Each gets a reference number and is kept in the journal's register.</p>
        <div class="grid2" style="gap:4px 14px"><div class="f"><label>Type</label><select name="kind" class="inp"><option value="letter">Letter</option><option value="certificate">Certificate / to whom it may concern</option></select></div><div class="f"><label>Date</label><input type="date" name="date" class="inp" value="${aesDay()}"></div></div>
        <div class="f"><label>Journal letterhead</label><select name="journal" class="inp">${jopts}</select></div>
        <div class="f"><label>To (name and address, one per line)</label><textarea name="to" rows="4" class="inp"></textarea></div>
        <div class="f"><label>Subject</label><input name="subject" class="inp"></div>
        <div class="f"><label>Text</label><textarea name="body" rows="12" class="inp" placeholder="Dear …,"></textarea>${help}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn" id="lprev">Preview</button><button class="btn btn-primary">Save, number and download PDF</button></div></form>
        <div><div class="meta" style="margin-bottom:6px">Preview</div><iframe id="lpv" style="width:100%;height:900px;border:1px solid var(--line);border-radius:8px;background:#fff"></iframe></div></div>`;
      const data = () => { const F = $('#lf').elements; return { kind: F.kind.value, date: F.date.value, journal: F.journal.value, to: F.to.value, subject: F.subject.value, body: F.body.value, signatory: 'me' }; };
      const prev = async () => { const r = await api('letter.preview', { letter: data() }); $('#lpv').srcdoc = r.html.replace('<style>', '<style>body{max-width:760px;margin:24px auto;padding:0 28px}'); };
      $('#lprev').onclick = (e) => run(e.target, prev);
      $('#lf').onsubmit = (e) => { e.preventDefault(); run(e.submitter, async () => { const r = await api('letter.create', { letter: data() }); download(r.name, 'application/pdf', r.data); toast('Saved as ' + r.ref + '.'); go('tools?v=register'); }); };
      prev().catch(() => { });
    }
    if (v === 'register') {
      const r = await api('letter.list');
      box.innerHTML = r.items.length ? `<table class="list"><thead><tr><th>Reference</th><th>Subject</th><th>Date</th><th></th></tr></thead><tbody>${r.items.map(l => `<tr><td><b>${esc(l.ref)}</b><div class="meta">${esc(l.type)} · ${esc(String(l.journal || '').toUpperCase())}</div></td><td>${esc(l.subject)}</td><td class="meta">${fmt(l.date)}</td><td><button class="btn btn-ghost" data-lf="${esc(l.fileId)}">PDF</button> <button class="btn btn-ghost" data-lsef="${esc(l.ref)}" data-lsub="${esc(l.subject)}" title="Send through ACRI SEF (encrypted)">Send securely</button></td></tr>`).join('')}</tbody></table>` : '<div class="empty">You have not written any letters yet.</div>';
      $$('[data-lf]').forEach(b => b.onclick = () => run(b, async () => { const x = await api('letter.file', { fileId: b.dataset.lf }); download(x.name, x.mime, x.data); }));
      $$('[data-lsef]').forEach(b => b.onclick = () => sefDialog({ office: true, refs: [b.dataset.lsef], subject: b.dataset.lsub }));
    }
    if (v === 'recommend') {
      const r = await api('rec.list', { mine: true });
      box.innerHTML = `<p>Know a researcher who should publish with us, a good reviewer, a future board member, or a paper we should consider? Tell the editorial office. They may contact the person and mention that you recommended them.</p>
        <form id="rf" class="grid2" style="gap:4px 14px;max-width:820px"><div class="f"><label>Journal</label><select name="journal" class="inp">${jopts}</select></div><div class="f"><label>I am recommending</label><select name="kind" class="inp">${Object.entries(r.kinds).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></div>
        <div class="f"><label>Name (person, or paper title)</label><input name="name" class="inp"></div><div class="f"><label>Email (if known)</label><input name="email" type="email" class="inp"></div>
        <div class="f"><label>Institution</label><input name="affiliation" class="inp"></div><div class="f"><label>Link (profile, paper, preprint)</label><input name="url" class="inp" placeholder="https://"></div>
        <div class="f" style="grid-column:1/-1"><label>Why? (for the editors)</label><textarea name="note" rows="3" class="inp"></textarea></div><div><button class="btn btn-primary">Send recommendation</button></div></form>
        <h3 style="margin-top:26px">My recommendations</h3>${r.items.length ? `<table class="list"><tbody>${r.items.map(x => `<tr><td><b>${esc(x.name)}</b><div class="meta">${esc(r.kinds[x.kind] || x.kind)} · ${esc(String(x.journal).toUpperCase())} · ${fmt(x.created)}</div></td><td>${esc(x.status)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">None yet.</div>'}`;
      $('#rf').onsubmit = (e) => { e.preventDefault(); const F = e.target.elements; run(e.submitter, async () => { const x = await api('rec.submit', { journal: F.journal.value, kind: F.kind.value, name: F.name.value, email: F.email.value, affiliation: F.affiliation.value, url: F.url.value, note: F.note.value }); toast(x.message); go('tools?v=recommend'); }); };
    }
    if (v === 'signature') {
      box.innerHTML = `<p>Your signature appears on letters you write on the journal letterhead. Use a PNG with a transparent background if you can: sign on white paper, photograph it, and remove the background.</p>
        ${t.signature ? `<div style="margin:12px 0"><img src="${t.signature}" style="height:64px;background:#fff;border:1px solid var(--line);border-radius:8px;padding:6px"></div>` : '<div class="msg info">No signature yet.</div>'}
        <form id="sf"><input type="file" name="img" accept="image/png,image/jpeg" class="inp"><div style="display:flex;gap:8px;margin-top:10px"><button class="btn btn-primary">Upload signature</button>${t.signature ? '<button type="button" class="btn btn-ghost" id="srm">Remove</button>' : ''}</div></form>`;
      $('#sf').onsubmit = (e) => { e.preventDefault(); const f = e.target.img.files[0]; if (!f) return toast('Choose an image first.', true); run(e.submitter, async () => { await api('me.signature', { image: await fileToB64(f), mime: f.type }); toast('Signature saved.'); go('tools?v=signature'); }); };
      $('#srm')?.addEventListener('click', (e) => run(e.target, async () => { await api('me.signature', { image: '' }); toast('Removed.'); go('tools?v=signature'); }));
    }
  }

  async function vAgreement(q) {
    app.innerHTML = '<div class="loading">Loading agreement…</div>';
    const { agreement: a } = await api('agreement.get', { token: q.token });
    document.documentElement.style.setProperty('--accent', a.accent || '#0B2545');
    const signed = a.status === 'active';
    app.innerHTML = `<div class="page-h"><span class="kicker" style="color:${esc(a.accent)}">${a.mgmt ? 'ACRI Journals · Management appointment' : a.jadmin ? esc(a.code) + ' · Journal Admin appointment' : esc(a.code) + ' · Editorial appointment'}</span><h1 style="font:600 30px var(--serif);margin:6px 0 4px">${esc(a.role)}, ${esc(a.journal)}${a.mgmt ? ' management team' : ''}</h1><p class="meta">Term: ${esc(a.start)} – ${esc(a.end)} · ${esc(a.name)} (${esc(a.email)})</p></div>
      <div class="dgrid"><div class="panel prose" style="font:15.5px/1.65 var(--serif);max-width:none">${a.html}</div>
      <aside class="side"><div class="panel">${signed ? `<div class="msg ok">Signed by <b>${esc(a.signedName)}</b> on ${fmtT(a.signedAt)}. Your appointment is active.</div><a class="btn btn-primary" href="#/">Open the portal</a>`
        : a.status !== 'pending' ? `<div class="msg info">This appointment is ${esc(a.status)}.</div>`
        : `${a.expires ? `<p class="meta" style="color:#B42318">This personal link is valid until ${fmtT(a.expires)}.</p>` : ''}<form id="agf"><h3>1. Your details${a.jadmin ? '' : ` on the ${a.mgmt ? 'management' : 'board'} page`}</h3><p class="meta" style="margin-top:-6px">${a.jadmin ? 'Used in the editorial system and on letters. As Journal Admin you are not listed on the board page unless you also hold an editorial role.' : a.mgmt ? 'Shown on the ACRI Journals management team page and your personal profile page.' : 'Shown on the journal\'s editorial board page and shared with ISSN India and indexing services.'}</p>
        <div class="row2"><div class="f"><label>First name *</label><input name="given" class="inp" value="${esc(a.profile.given)}"></div><div class="f"><label>Last name *</label><input name="family" class="inp" value="${esc(a.profile.family)}"></div></div>
        <div class="f"><label>Photo for the board page</label><div style="display:flex;gap:12px;align-items:center"><img id="phprev" src="${esc(a.profile.photo || '')}" style="width:64px;height:64px;border-radius:50%;object-fit:cover;background:#EEF1F5;${a.profile.photo ? '' : 'visibility:hidden'}"><input type="file" id="phfile" accept="image/*" class="inp"></div><div class="meta">A clear head-and-shoulders photo. It is cropped to a square.</div></div>
        <div class="f"><label>Biography</label><textarea name="bio" class="inp" rows="6" maxlength="2000" placeholder="Your current position, research interests, recent work and notable achievements.">${esc(a.profile.bio || '')}</textarea><div class="meta">Shown on your personal profile page on the journal website; the first lines also appear on the board list. Up to 2,000 characters.</div></div>
        <div class="f"><label>Designation *</label><input name="designation" class="inp" value="${esc(a.profile.designation)}" placeholder="e.g. Professor"></div>
        <div class="f"><label>Department</label><input name="department" class="inp" value="${esc(a.profile.department)}"></div>
        <div class="f"><label>${a.lite ? 'Organisation' : 'Institution *'}</label><input name="affiliation" class="inp" value="${esc(a.profile.affiliation)}"></div>
        ${a.lite ? '<div hidden>' : ''}<div class="f"><label>Institutional address * <small>(your university or organisation\'s postal address. It is shown on the journal website under your name, so please do not enter a home address.)</small></label><textarea name="instAddress" class="inp" rows="2" placeholder="Department, Institution, Street, City, PIN, Country">${esc(a.profile.instAddress)}</textarea></div>${a.lite ? '</div>' : ''}
        ${a.lite ? '<div hidden>' : ''}<div class="f"><label>Institutional email</label><input name="instEmail" class="inp" value="${esc(a.profile.instEmail)}" placeholder="name@university.edu (not Gmail, Yahoo, Outlook…)"></div>
        <div class="f"><label>Institutional profile link</label><input name="profileUrl" class="inp" value="${esc(a.profile.profileUrl)}" placeholder="https://"></div>${a.lite ? '</div>' : ''}
        <div class="row2"><div class="f"><label>Degrees</label><input name="degrees" class="inp" value="${esc(a.profile.degrees)}" placeholder="PhD"></div><div class="f"><label>Country</label><input name="country" class="inp" value="${esc(a.profile.country)}"></div></div>
        ${a.lite ? '<div hidden>' : ''}<div class="f"><label>ORCID iD</label><input name="orcid" class="inp" value="${esc(a.profile.orcid)}"></div>${a.lite ? '</div>' : ''}
        <div class="f"><label>${a.mgmt ? 'Areas of interest' : 'Research interests'} <small>(separate with semicolons)</small></label><input name="subjects" class="inp" value="${esc(a.profile.subjects || '')}" placeholder="e.g. strategic management; entrepreneurship; family business"></div>
        <div class="row2"><div class="f"><label>Google Scholar profile <small>(optional)</small></label><input name="scholarUrl" class="inp" value="${esc(a.profile.scholarUrl || '')}" placeholder="https://scholar.google.com/citations?user=…"></div><div class="f"><label>LinkedIn <small>(optional)</small></label><input name="linkedinUrl" class="inp" value="${esc(a.profile.linkedinUrl || '')}" placeholder="https://www.linkedin.com/in/…"></div></div>
        <div class="f"><label>Personal or lab website <small>(optional)</small></label><input name="website" class="inp" value="${esc(a.profile.website || '')}" placeholder="https://"></div>
        <label class="chk"><input type="checkbox" name="showEmail" ${a.profile.showEmail ? 'checked' : ''}> Show my institutional email on the journal website</label>
        <label class="chk"><input type="checkbox" name="pageOn" ${a.profile.pageOff ? '' : 'checked'}> Give me a personal profile page on the journal website (recommended)</label>
        ${a.lite ? '<div hidden>' : ''}<h3>2. Reviewing</h3><label class="chk"><input type="checkbox" name="reviewer" ${a.prefs.reviewer ? 'checked' : ''}> I am willing to review manuscripts</label>
        <div class="row2"><div class="f"><label>Days I need per review</label><select name="reviewDays" class="inp">${[7, 10, 14, 21, 30, 45, 60].map(d => `<option ${a.prefs.reviewDays === d ? 'selected' : ''}>${d}</option>`).join('')}</select></div><div class="f"><label>Reviews at a time</label><select name="reviewMax" class="inp">${[1, 2, 3, 4, 5, 0].map(d => `<option value="${d}" ${a.prefs.reviewMax === d ? 'selected' : ''}>${d === 0 ? 'No limit' : d}</option>`).join('')}</select></div></div>
        ${a.lite ? '</div>' : ''}<div class="f"><label>Your signature (optional, ${a.mgmt ? 'for letters and certificates you sign' : 'for letters you write as an editor'})</label><input type="file" id="sigfile" accept="image/png,image/jpeg" class="inp"><div class="meta">PNG with a transparent background works best. You can add it later in Editor tools.</div></div>
        ${a.needsPassword ? '<h3>3. Your portal password</h3><div class="f"><input name="password" type="password" class="inp" placeholder="At least 8 characters" autocomplete="new-password"></div>' : ''}
        <h3>${a.needsPassword ? '4' : '3'}. Sign</h3></form><div id="m"></div><div class="f"><label>Type your full name</label><input id="sgn" class="inp" value=""></div><label class="chk"><input type="checkbox" id="agr"> I have read and agree to the ${a.mgmt ? 'ACRI Journals Management Appointment terms' : a.jadmin ? 'Journal Admin Appointment and Hosting Terms' : 'ACRI Journals Editorial Agreement'} and the ACRI Journals policies.</label><button class="btn btn-green" id="sign" style="width:100%;justify-content:center;margin-top:10px">I agree and sign</button>

        <h3 style="margin-top:26px">Not able to accept?</h3><div class="f"><textarea id="why" placeholder="Reason (optional)" style="min-height:60px"></textarea></div><button class="btn btn-ghost" id="decl">Decline appointment</button>`}</div></aside></div>`;
    const PH = {};
    $('#phfile')?.addEventListener('change', async (ev) => { const f = ev.target.files[0]; if (!f) return; Object.assign(PH, await squarePhoto(f)); $('#phprev').src = 'data:image/jpeg;base64,' + PH.data; $('#phprev').style.visibility = 'visible'; });
    $('#sign')?.addEventListener('click', (e) => { if (!$('#agr').checked) return toast('Please tick the box to confirm that you agree.', true); run(e.target, async () => { const F = $('#agf').elements; const profile = { given: F.given.value, family: F.family.value, bio: F.bio.value }; ['designation', 'department', 'affiliation', 'instAddress', 'instEmail', 'profileUrl', 'degrees', 'country', 'orcid', 'subjects', 'scholarUrl', 'linkedinUrl', 'website'].forEach(k => profile[k] = F[k].value); profile.showEmail = F.showEmail.checked; profile.pageOff = !F.pageOn.checked;
      const r = await api('agreement.sign', { token: q.token, name: $('#sgn').value, agree: true, ua: navigator.userAgent, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, lang: navigator.language, profile, prefs: { reviewer: F.reviewer.checked, reviewDays: F.reviewDays.value, reviewMax: F.reviewMax.value }, password: F.password ? F.password.value : '', photo: PH.data ? PH : null, signature: $('#sigfile').files[0] ? { data: await fileToB64($('#sigfile').files[0]), mime: $('#sigfile').files[0].type } : null }); toast(r.message); vAgreement(q); }); });
    $('#decl')?.addEventListener('click', (e) => { if (!confirm('Decline this appointment?')) return; run(e.target, async () => { const r = await api('agreement.decline', { token: q.token, reason: $('#why').value }); app.innerHTML = `<div class="auth panel"><div class="msg ok">${esc(r.message)}</div></div>`; }); });
  }
  /** JSAM's confidential questions to an author after publication (link from the email). */
  async function vExperience(q) {
    app.innerHTML = '<div class="loading">Loading…</div>';
    let d; try { d = await api('public.experience', { t: q.t }); } catch (e) { app.innerHTML = `<div class="narrow"><div class="msg err">${esc(e.message)}</div></div>`; return; }
    if (d.done) { app.innerHTML = `<div class="narrow"><div class="panel"><span class="kicker">JSAM · ACRI Journals</span><h1 style="font:600 26px var(--serif)">Thank you</h1><p>You have already answered for <b>${esc(d.id)}</b>. Your answers are with JSAM.</p></div></div>`; return; }
    app.innerHTML = `<div class="narrow" style="max-width:720px"><div class="panel"><span class="kicker">JSAM · Journal Standards, Admissions and Monitoring</span>
      <h1 style="font:600 26px/1.25 var(--serif);margin:6px 0 8px">How was your article handled?</h1>
      <p class="meta">${esc(d.journal)} · ${esc(d.id)}<br><b>${esc(d.title)}</b></p>
      <div class="msg info">Six short questions. <b>Your answers go only to JSAM</b>, the committee that checks the standards of every ACRI journal, not to the journal's editors. They help us make sure every journal does what its pages say.</div>
      <form id="xf">${Object.entries(d.questions).map(([k, x], i) => `<fieldset class="xq"><legend><b>${i + 1}.</b> ${esc(x.q)}</legend>${Object.entries(x.a).map(([v, l]) => `<label class="chk xo"><input type="radio" name="${k}" value="${esc(v)}" required> <span>${esc(l)}</span></label>`).join('')}</fieldset>`).join('')}
      <div class="f"><label>Anything else JSAM should know? <small>(optional)</small></label><textarea name="comment" rows="4" class="inp"></textarea></div>
      <button class="btn btn-primary">Send to JSAM</button></form></div></div>`;
    $('#xf').onsubmit = (e) => { e.preventDefault(); const F = e.target, answers = {}; Object.keys(d.questions).forEach(k => answers[k] = (F.querySelector(`[name="${k}"]:checked`) || {}).value || ''); run(e.submitter, async () => { const r = await api('public.experience', { t: q.t, op: 'submit', answers, comment: F.comment.value }); app.innerHTML = `<div class="narrow"><div class="panel"><span class="kicker">JSAM · ACRI Journals</span><h1 style="font:600 26px var(--serif)">Thank you</h1><p>${esc(r.message)}</p></div></div>`; }); };
  }
  async function vEmailPrefs(q) {
    app.innerHTML = '<div class="loading">Updating your email preferences…</div>';
    const op = q.confirm ? 'confirm' : q.op;
    const show = (r, note) => {
      app.innerHTML = `<div class="auth panel" style="max-width:560px"><span class="kicker">Email preferences</span><h1 style="margin-top:8px">${esc(r.email)}</h1>${note ? `<div class="msg ok">${note}</div>` : ''}
        ${r.lists.map(l => `<div class="file"><span class="nm"><b>${esc(l.name)}</b></span>${st(l.status === 'subscribed' ? 'published' : l.status === 'pending' ? 'proof' : 'draft', l.status)}${l.status === 'subscribed' ? `<button class="mini" data-u="${esc(l.token)}">Unsubscribe</button>` : `<button class="mini" data-r="${esc(l.list)}">Resubscribe</button>`}</div>`).join('')}
        <div class="actions"><button class="btn btn-ghost" id="all">Unsubscribe from all ACRI Journals emails</button></div><p class="meta" style="margin-top:14px">Service emails about your own submissions, reviews or appointments are not affected. See our <a href="/policies/email/">email policy</a>.</p></div>`;
      $$('[data-u]').forEach(b => b.onclick = () => run(b, async () => show(await api('public.emailPrefs', { t: b.dataset.u, op: 'unsubscribe' }), 'Unsubscribed.')));
      $$('[data-r]').forEach(b => b.onclick = () => run(b, async () => show(await api('public.emailPrefs', { t: q.t, op: 'resubscribe', list: b.dataset.r }), 'Welcome back! You are subscribed again.')));
      $('#all').onclick = (e) => run(e.target, async () => show(await api('public.emailPrefs', { t: q.t, op: 'unsubscribe_all' }), 'You have been unsubscribed from all ACRI Journals emails.'));
    };
    try {
      const r = await api('public.emailPrefs', { t: q.t, op });
      show(r, op === 'confirm' ? 'Subscription confirmed. Thank you!' : op === 'unsubscribe' ? `You have been unsubscribed from ${esc(r.lists.find(l => l.list === r.current)?.name || 'this list')}. Changed your mind? Use Resubscribe below.` : '');
    } catch (e) { app.innerHTML = `<div class="auth panel"><div class="msg err">${esc(e.message)}</div></div>`; }
  }
  async function tLetters(box, q, J) {
    const v = q.v || 'compose';
    const sub = [['compose', 'Write an email'], ['letter', 'Letterhead letter / notice'], ['register', 'Letters register'], ['sent', 'Sent emails'], ['certs', 'Certificates'], ['signatories', 'Signatories']];
    const SL = await api('sig.list'), sigs = SL.items.filter(x => x.active);
    const OFF = { president: 'President of ACRI', controller: 'Controller of Journals, ACRI' };
    // Default: the Controller of Journals signs. Choose the President, another signatory, or none.
    const sigOpts = (sel) => `<option value="" ${!sel ? 'selected' : ''}>Default: Controller of Journals</option><option value="office:president" ${sel === 'office:president' ? 'selected' : ''}>President of ACRI</option><option value="none">No signature</option>${sigs.filter(x => !x.office).map((x) => `<option value="${x.id}" ${sel === x.id ? 'selected' : ''}>${esc(x.name)}, ${esc(x.designation)}</option>`).join('')}`;
    const jOpts = (sel) => `<option value="">ACRI Journals (network letterhead)</option>${J.map(j => `<option value="${j.slug}" ${sel === j.slug ? 'selected' : ''}>${esc(j.code)}: ${esc(j.name)}</option>`).join('')}`;
    const head = `<div class="tabs" style="margin:0 0 16px">${sub.map(([k, l]) => `<button data-lv="${k}" class="${v === k ? 'on' : ''}">${l}</button>`).join('')}</div>${sigs.some(x => x.office === 'controller' && x.hasImage) || SL.controllerAppointee?.hasSignature ? '' : '<div class="msg err">Set up the <b>Controller of Journals</b> with a signature (Signatories), so letters and certificates can be signed.</div>'}`;
    const wire = () => $$('[data-lv]', box).forEach(b => b.onclick = () => go('admin/letters?v=' + b.dataset.lv));
    const help = '<div class="meta">Blank line = new paragraph · start a line with "- " for bullets · **bold** · *italic* · [link text](https://…)</div>';

    if (v === 'compose') {
      const reg = (await api('letter.list')).items.slice(0, 40);
      box.innerHTML = head + `<form id="mc" class="grid2" style="gap:4px 18px">
        <div class="f"><label>From</label><select name="from" class="inp"><option value="office">Journal office (replies → controller@)</option><option value="editor">Editors (editor@)</option><option value="system">ACRI Journals (no.reply@)</option></select></div>
        <div class="f"><label>Journal (sets the colours and sender name)</label><select name="journal" class="inp">${jOpts(q.j)}</select></div>
        <div class="f" style="grid-column:1/-1"><label>To (separate several with commas)</label><input name="to" class="inp" value="${esc(q.to || '')}" placeholder="issnindia.niscpr@csir.res.in"></div>
        <div class="f"><label>Cc</label><input name="cc" class="inp"></div><div class="f"><label>Bcc</label><input name="bcc" class="inp"></div>
        <div class="f" style="grid-column:1/-1"><label>Subject</label><input name="subject" class="inp"></div>
        <div class="f" style="grid-column:1/-1"><label>Message</label><textarea name="body" rows="11" class="inp" placeholder="Dear Sir/Madam,"></textarea>${help}</div>
        <div class="f"><label>Sign as</label><select name="signatory" class="inp">${sigOpts()}</select></div>
        <div class="f"><label>Attach files from your computer</label><input type="file" name="files" multiple class="inp"></div>
        <div class="f" style="grid-column:1/-1"><label>Attach letters from the register</label><div style="max-height:170px;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:6px 10px">${reg.length ? reg.map(l => `<label class="chk" style="font-weight:400"><input type="checkbox" data-att="${esc(l.fileId)}" data-attref="${esc(l.ref)}"> ${esc(l.ref)} · ${esc(l.subject || l.type)}</label>`).join('') : '<span class="meta">No letters yet. Create one under "Letterhead letter / notice".</span>'}</div></div>
        <div style="grid-column:1/-1;display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button class="btn btn-primary">Send email</button><button type="button" class="btn btn-ghost" id="mcsef" title="Encrypt the message and attachments and send them through ACRI SEF">Send securely through SEF instead</button><span class="meta">For confidential files: recipients get a personal SEF link instead of an attachment.</span></div></form>`;
      wire();
      $('#mcsef').onclick = (e) => run(e.target, async () => {
        const F = $('#mc').elements, extra = [];
        for (const f of F.files.files) extra.push({ name: f.name, mime: f.type || 'application/octet-stream', bytes: new Uint8Array(await f.arrayBuffer()) });
        sefDialog({ office: true, subject: F.subject.value, body: F.body.value, to: F.to.value.split(',').map(x => x.trim()).filter(Boolean).join('\n'), refs: $$('[data-att]', box).filter(c => c.checked).map(c => c.dataset.attref), extraFiles: extra, onSent: () => go('admin/sef') });
      });
      $('#mc').onsubmit = (e) => { e.preventDefault(); const F = e.target.elements; run(e.submitter, async () => {
        const files = []; for (const f of F.files.files) { if (f.size > 10e6) throw new Error(f.name + ' is larger than 10 MB.'); files.push({ name: f.name, mime: f.type || 'application/octet-stream', data: await fileToB64(f) }); }
        const r = await api('mail.compose', { from: F.from.value, journal: F.journal.value, to: F.to.value, cc: F.cc.value, bcc: F.bcc.value, subject: F.subject.value, body: F.body.value, signatory: F.signatory.value, attachments: files, letterIds: $$('[data-att]', box).filter(c => c.checked).map(c => c.dataset.att) });
        toast(r.message, !r.ok); if (r.ok) go('admin/letters?v=sent'); }); };
    }

    if (v === 'letter') {
      box.innerHTML = head + `<div class="lgrid"><form id="lf">
        <div class="grid2" style="gap:4px 14px"><div class="f"><label>Type</label><select name="kind" class="inp"><option value="letter">Letter</option><option value="notice">Notice</option><option value="certificate">Certificate / to whom it may concern</option></select></div>
        <div class="f"><label>Date</label><input type="date" name="date" class="inp" value="${aesDay()}"></div></div>
        <div class="f"><label>Letterhead</label><select name="journal" class="inp">${jOpts()}</select></div>
        <div class="f"><label>To (name and address, one per line)</label><textarea name="to" rows="4" class="inp" placeholder="The Head&#10;ISSN National Centre India&#10;CSIR-NIScPR, New Delhi 110067"></textarea></div>
        <div class="f"><label>Subject</label><input name="subject" class="inp"></div>
        <div class="f"><label>Text</label><textarea name="body" rows="12" class="inp" placeholder="Dear Sir/Madam,"></textarea>${help}</div>
        <div class="f"><label>Signed by</label><select name="signatory" class="inp">${sigOpts()}</select></div>
        <label class="chk"><input type="checkbox" name="address"> Print the postal address and phone number on the letterhead <small class="meta">(only for official letters that need it, such as to the ISSN centre or a government office)</small></label>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn" id="lprev">Preview</button><button class="btn btn-primary">Save, number and download PDF</button></div>
        <p class="meta">Saving gives the document a reference number (e.g. ACRIJ/2026/LTR/001), stores the PDF in Drive and adds it to the register, so you can attach it to an email.</p></form>
        <div><div class="meta" style="margin-bottom:6px">Preview</div><iframe id="lpv" style="width:100%;height:900px;border:1px solid var(--line);border-radius:8px;background:#fff"></iframe></div></div>`;
      wire();
      const data = () => { const F = $('#lf').elements; return { kind: F.kind.value, date: F.date.value, journal: F.journal.value, to: F.to.value, subject: F.subject.value, body: F.body.value, signatory: F.signatory.value, address: F.address.checked }; };
      const prev = async () => { const r = await api('letter.preview', { letter: data() }); $('#lpv').srcdoc = r.html.replace('<style>', '<style>body{max-width:760px;margin:24px auto;padding:0 28px}'); };
      $('#lprev').onclick = (e) => run(e.target, prev);
      $('#lf').onsubmit = (e) => { e.preventDefault(); run(e.submitter, async () => { const r = await api('letter.create', { letter: data() }); download(r.name, 'application/pdf', r.data); toast('Saved as ' + r.ref + '.'); go('admin/letters?v=register'); }); };
      prev().catch(() => { });
    }

    if (v === 'register') {
      const r = await api('letter.list');
      box.innerHTML = head + (r.items.length ? `<table class="list"><thead><tr><th>Reference</th><th>Subject</th><th>To</th><th>Date</th><th></th></tr></thead><tbody>${r.items.map(l => `<tr><td><b>${esc(l.ref)}</b><div class="meta">${esc(l.type)}${l.journal ? ' · ' + esc(l.journal.toUpperCase()) : ''}</div></td><td>${esc(l.subject)}</td><td class="meta" style="white-space:pre-line">${esc(String(l.to || '').split('\n').slice(0, 2).join('\n'))}</td><td class="meta">${fmt(l.date)}</td><td><button class="btn btn-ghost" data-lf="${esc(l.fileId)}">PDF</button> <button class="btn btn-ghost" data-le="${esc(l.fileId)}">Email</button> <button class="btn btn-ghost" data-lsef="${esc(l.ref)}" data-lsub="${esc(l.subject)}" title="Send through ACRI SEF (encrypted)">Send securely</button></td></tr>`).join('')}</tbody></table>` : '<div class="empty">No letters yet.</div>');
      wire();
      $$('[data-lf]', box).forEach(b => b.onclick = () => run(b, async () => { const x = await api('letter.file', { fileId: b.dataset.lf }); download(x.name, x.mime, x.data); }));
      $$('[data-lsef]', box).forEach(b => b.onclick = () => sefDialog({ office: true, refs: [b.dataset.lsef], subject: b.dataset.lsub }));
      $$('[data-le]', box).forEach(b => b.onclick = () => { go('admin/letters?v=compose'); setTimeout(() => { const c = $(`[data-att="${b.dataset.le}"]`); if (c) c.checked = true; }, 900); });
    }

    if (v === 'sent') {
      const r = await api('mail.sent');
      box.innerHTML = head + (r.items.length ? `<table class="list"><thead><tr><th>Subject</th><th>To</th><th>Attachments</th><th>Status</th><th>Sent</th></tr></thead><tbody>${r.items.map(m => `<tr><td><b>${esc(m.subject)}</b><div class="meta">from ${esc(m.from)} · by ${esc(m.by)}</div></td><td class="meta">${esc(m.to)}${m.cc ? '<br>cc ' + esc(m.cc) : ''}</td><td class="meta">${esc(m.attachments || '–')}</td><td>${m.status === 'sent' ? st('published', 'sent') : st('rejected', 'failed')}${m.detail ? `<div class="meta">${esc(m.detail).slice(0, 120)}</div>` : ''}</td><td class="meta">${fmtT(m.ts)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No emails sent from the portal yet.</div>');
      wire();
    }

    if (v === 'certs') {
      box.innerHTML = head + `<div class="msg info">Since AES 2.2, certificates (peer review, publication, conferences) are made as drafts and issued from <a href="#/admin/certificates"><b>Admin → Certificates</b></a>. Below you can still download the certificates of publication issued before that.</div>
        <form id="cf" class="grid2" style="gap:4px 14px;max-width:760px"><div class="f"><label>Journal</label><select name="journal" class="inp">${J.map(j => `<option value="${j.slug}">${esc(j.code)}</option>`).join('')}</select></div><div class="f"><label>Article ID</label><input name="id" class="inp" placeholder="IJBMRS-2026-004"></div>
        <div style="grid-column:1/-1;display:flex;gap:8px"><button class="btn btn-primary">Show certificates</button><button type="button" class="btn btn-ghost" id="creset">Re-make (after a correction)</button></div></form><div id="cl" style="margin-top:16px"></div>`;
      wire();
      const val = () => { const F = $('#cf').elements; return { journal: F.journal.value, articleId: F.id.value.trim().toUpperCase() }; };
      $('#cf').onsubmit = (e) => { e.preventDefault(); run(e.submitter, async () => { const p = val(); const r = await api('cert.get', Object.assign({ list: true }, p)); $('#cl').innerHTML = r.items.map(x => `<button class="btn btn-ghost" data-cd="${x.author}" style="margin:0 8px 8px 0">⤓ ${esc(x.name)} <span class="meta">${esc(x.ref)}</span></button>`).join(''); $$('[data-cd]', box).forEach(b => b.onclick = () => run(b, async () => { const f = await api('cert.get', Object.assign({ author: Number(b.dataset.cd) }, p)); download(f.name, f.mime, f.data); })); }); };
      $('#creset').onclick = (e) => run(e.target, async () => { if (!confirm('Delete and re-make the certificates for this article?')) return; await api('cert.reset', val()); toast('Done. Click "Show certificates" to make new ones.'); });
    }

    if (v === 'signatories') {
      const r = await api('sig.list');
      box.innerHTML = head + `<p>Two offices sign ACRI Journals documents: the <b>Controller of Journals, ACRI</b> signs letters and certificates by default, and the <b>President of ACRI</b> co-signs Ethics Committee and JSAM decisions. Link each office to the person's ACRI One email: they can then upload their own signature (Profile → My signature), which is used first. You can also upload it for them here.</p>
        ${r.controllerAppointee && !r.items.some(x => x.office === 'controller') ? `<div class="msg info">The Controller of Journals appointment is held by <b>${esc(r.controllerAppointee.name)}</b> (${esc(r.controllerAppointee.email)})${r.controllerAppointee.hasSignature ? ', who has uploaded a signature' : ', who has not uploaded a signature yet'}. Add them below with the office "Controller of Journals" to set the name and designation printed on letters.</div>` : ''}
        ${r.items.map(x => `<div class="panel" style="border:1px solid var(--line);display:flex;gap:18px;align-items:center;margin-bottom:10px">${x.image ? `<img src="${x.image}" style="height:54px;max-width:200px;background:#fff">` : '<span class="meta">No signature image</span>'}<div style="flex:1"><b>${esc(x.name)}</b>${x.office ? ` <span class="pill ok">${esc(OFF[x.office])}</span>` : ''}<div class="meta">${esc(x.designation)}${x.org ? ', ' + esc(x.org) : ''} · order ${esc(x.order || '–')}${x.active ? '' : ' · inactive'}${x.email ? ' · ' + esc(x.email) + (x.ownSignature ? ' (uses their own uploaded signature)' : '') : ''}</div></div><button class="btn btn-ghost" data-se="${x.id}">Edit</button></div>`).join('')}
        <form id="sgf" class="panel grid2" style="border:1px solid var(--line);gap:4px 14px;margin-top:14px"><input type="hidden" name="id">
        <div class="f"><label>Office</label><select name="office" class="inp"><option value="">Other signatory</option><option value="controller">Controller of Journals, ACRI</option><option value="president">President of ACRI</option></select></div>
        <div class="f"><label>Their ACRI One email <small>(so they can upload their own signature)</small></label><input name="email" type="email" class="inp"></div>
        <div class="f"><label>Name</label><input name="name" class="inp" placeholder="Fenil Pritesh Shah"></div>
        <div class="f"><label>Designation</label><input name="designation" class="inp" placeholder="President"></div>
        <div class="f"><label>Organisation</label><input name="org" class="inp" value="Ahmedabad Centre for Research and Innovation"></div>
        <div class="f"><label>Order in lists</label><input name="order" type="number" class="inp" value="1"></div>
        <div class="f"><label>Signature image (PNG with transparent background, or JPG)</label><input name="img" type="file" accept="image/png,image/jpeg" class="inp"></div>
        <div class="f"><label class="chk" style="margin-top:28px"><input type="checkbox" name="active" checked> Active</label></div>
        <div style="grid-column:1/-1"><button class="btn btn-primary">Save signatory</button></div></form>`;
      wire();
      const SF = $('#sgf').elements; SF.office.onchange = () => { if (SF.office.value === 'controller') { if (!SF.designation.value) SF.designation.value = 'Controller of Journals, ACRI'; SF.org.value = 'ACRI Journals'; } if (SF.office.value === 'president' && !SF.designation.value) SF.designation.value = 'President'; };
      $$('[data-se]', box).forEach(b => b.onclick = () => { const x = r.items.find(y => y.id === b.dataset.se), F = $('#sgf').elements; F.id.value = x.id; F.office.value = x.office || ''; F.email.value = x.email || ''; F.name.value = x.name; F.designation.value = x.designation; F.org.value = x.org || ''; F.order.value = x.order || ''; F.active.checked = x.active; F.name.focus(); });
      $('#sgf').onsubmit = (e) => { e.preventDefault(); const F = e.target.elements; run(e.submitter, async () => { const f = F.img.files[0]; await api('sig.save', { signatory: { id: F.id.value, office: F.office.value, email: F.email.value, name: F.name.value, designation: F.designation.value, org: F.org.value, order: F.order.value, active: F.active.checked, image: f ? await fileToB64(f) : '', mime: f ? f.type : '' } }); toast('Signatory saved.'); go('admin/letters?v=signatories'); }); };
    }
  }

  async function tSettings(box) {
    const r = await api('set.get');
    const groups = (list, key) => list.reduce((m, x) => ((m[x.group] = m[x.group] || []).push(x), m), {});
    const field = (x) => {
      const id = 'p_' + x.key;
      if (x.type === 'secret') return `<div class="f"><label for="${id}">${esc(x.label)} ${x.set ? `<span class="st s-published">set ${esc(x.hint)}</span>` : '<span class="st s-rejected">not set</span>'}</label><input id="${id}" name="${x.key}" type="password" autocomplete="new-password" class="inp" placeholder="${x.set ? 'Leave empty to keep the current value' : 'Paste the value'}">${x.set ? `<label class="chk" style="font-weight:400;font-size:13px;margin-top:6px"><input type="checkbox" data-clear="${x.key}"> Remove this value</label>` : ''}${x.help ? `<div class="meta">${esc(x.help)}</div>` : ''}</div>`;
      if (x.type === 'select') return `<div class="f"><label for="${id}">${esc(x.label)}</label><select id="${id}" name="${x.key}" class="inp">${(x.options || []).map(o => `<option ${o === x.value ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>${x.help ? `<div class="meta">${esc(x.help)}</div>` : ''}</div>`;
      return `<div class="f"><label for="${id}">${esc(x.label)}</label><input id="${id}" name="${x.key}" class="inp" value="${esc(x.value)}">${x.help ? `<div class="meta">${esc(x.help)}</div>` : ''}</div>`;
    };
    const sfield = (x) => {
      const id = 's_' + x.path.replace(/\W/g, '_');
      if (x.type === 'bool') return `<div class="f"><label class="chk"><input type="checkbox" data-site="${x.path}" ${x.value ? 'checked' : ''}> ${esc(x.label)}</label></div>`;
      if (x.type === 'textarea') return `<div class="f" style="grid-column:1/-1"><label for="${id}">${esc(x.label)}</label><textarea id="${id}" data-site="${x.path}" rows="3" class="inp">${esc(x.value ?? '')}</textarea></div>`;
      return `<div class="f"><label for="${id}">${esc(x.label)}</label><input id="${id}" data-site="${x.path}" class="inp" ${x.type === 'number' ? 'type="number" min="0"' : ''} value="${esc(x.value ?? '')}"></div>`;
    };
    const G = groups(r.props), SG = groups(r.site);
    box.innerHTML = `<div class="msg info">Everything the system connects to, and the details shown on the public website. Keys are stored securely in Apps Script and are never shown again after saving: only their last four characters.</div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin:4px 0 18px"><button class="btn" id="stest">Run connection checks</button><button class="btn btn-ghost" id="smail">Send me a test email</button><button class="btn btn-ghost" id="sbuild">Rebuild the website</button></div>
      <div id="sres"></div>
      <div id="signset"></div><div id="icset"></div>
      <form id="sf">
        <h2 style="font:600 22px var(--serif);margin:10px 0 4px">Website details</h2><p class="meta" style="margin:0 0 12px">Saved to the website's settings file in GitHub. The site rebuilds automatically.</p>
        ${r.siteError ? `<div class="msg err">${esc(r.siteError)}</div>` : Object.entries(SG).map(([g, xs]) => `<fieldset class="sset"><legend>${esc(g)}</legend><div class="sgrid">${xs.map(sfield).join('')}</div></fieldset>`).join('')}
        <h2 style="font:600 22px var(--serif);margin:26px 0 4px">Connections</h2><p class="meta" style="margin:0 0 12px">GitHub, Zoho ZeptoMail, Zenodo and system addresses. Changes apply immediately.</p>
        ${Object.entries(G).map(([g, xs]) => `<fieldset class="sset"><legend>${esc(g)}</legend><div class="sgrid">${xs.map(field).join('')}</div></fieldset>`).join('')}
        <fieldset class="sset"><legend>Web app</legend><div class="meta">Portal API address (set in the website code): <code style="word-break:break-all">${esc(r.webapp || '')}</code></div></fieldset>
        <div style="position:sticky;bottom:0;background:#fff;padding:14px 0;border-top:1px solid var(--line);margin-top:10px"><button class="btn btn-primary">Save settings</button></div>
      </form>
      <h2 style="font:600 22px var(--serif);margin:30px 0 4px">Error log</h2><p class="meta" style="margin:0 0 10px">System faults with their AES code and reference, newest first. Form and permission messages are not logged. <a href="/aes/errors/" target="_blank">What the codes mean</a></p><div id="elog"><div class="loading">Loading…</div></div>`;
    signSettings($('#signset'));
    api('integrity.status').then(x => { const b = $('#icset'); if (!b) return; b.innerHTML = `<h2 style="font:600 22px var(--serif);margin:18px 0 4px">ACRI Integrity</h2><p class="meta" style="margin:0 0 10px">The ACRI Plagiarism Report and ACRI AI Check. The index holds <b>${x.documents}</b> documents (${x.articles} ACRI articles, ${x.submissions} AES manuscripts)${x.queued ? ` · ${x.queued} manuscript(s) waiting` : ''} · CORE full texts: ${x.core ? 'on' : 'off (add a CORE key below to search open-access full texts)'} · automatic checks: ${x.auto ? 'on' : 'off'}.</p><p class="meta" style="margin:0 0 10px">AES adds every published ACRI article (back issues included) and every manuscript version to the index by itself. <b>The index is permanent: nothing can be removed from it.</b></p><button type="button" class="btn" id="icbf">Add published articles now</button> <span class="meta" id="icbfo"></span>
      <div id="icbefore" style="margin-top:16px"></div><details style="margin-top:14px" id="icix"><summary style="cursor:pointer;font-weight:600">The ACRI index (${x.documents} documents)</summary><div style="display:flex;gap:8px;margin:10px 0"><input class="inp" id="icq" placeholder="Search ID, title or journal"><select class="inp" id="ick" style="max-width:220px"><option value="">Everything</option><option value="article">ACRI articles</option><option value="submission">AES manuscripts</option><option value="check">Checked documents</option></select></div><div id="icl" class="meta">Loading…</div></details>`;
      const kindL = { article: 'ACRI article', submission: 'AES manuscript', check: 'Checked document' };
      const load = async (page = 0) => { const r = await api('integrity.index', { q: $('#icq').value, kind: $('#ick').value, page }); $('#icl').innerHTML = r.items.length ? `<table class="list"><thead><tr><th>ID</th><th>Document</th><th>Type</th><th>Words</th><th>Added</th></tr></thead><tbody>${r.items.map(d => `<tr><td style="white-space:nowrap"><b>${esc(d.key)}</b></td><td>${d.url ? `<a href="${esc(d.url)}" target="_blank">${esc(d.title)}</a>` : esc(d.title)}${d.journal ? ` <span class="meta">· ${esc(String(d.journal).toUpperCase())}</span>` : ''}</td><td class="meta">${kindL[d.kind] || esc(d.kind)}${d.backfilled ? ' · added from earlier records' : ''}</td><td class="meta">${d.words}</td><td class="meta" style="white-space:nowrap">${fmtT(d.added)}</td></tr>`).join('')}</tbody></table><p class="meta">${r.total} documents · page ${r.page + 1} of ${Math.max(1, r.pages)} ${r.page > 0 ? `<a href="#" data-pg="${r.page - 1}">← newer</a>` : ''} ${r.page + 1 < r.pages ? `<a href="#" data-pg="${r.page + 1}">older →</a>` : ''}</p>` : '<p>Nothing found.</p>'; $$('[data-pg]', $('#icl')).forEach(a => a.onclick = (e) => { e.preventDefault(); load(+a.dataset.pg); }); };
      $('#icix').ontoggle = (e) => { if (e.target.open) load(); }; $('#icq').oninput = () => load(); $('#ick').onchange = () => load();
      $('#icbf').onclick = (e) => run(e.target, async () => { const r = await api('integrity.backfill'); $('#icbfo').textContent = r.message; toast(r.message); });
      icBefore($('#icbefore')); }).catch(() => { });
    api('err.list').then(x => { $('#elog') && ($('#elog').innerHTML = x.items.length ? `<table class="list"><thead><tr><th>Reference</th><th>Code</th><th>Action</th><th>Message</th><th>When</th></tr></thead><tbody>${x.items.map(e => `<tr><td><code>${esc(e.ref)}</code></td><td><a class="aescode" href="/aes/errors/#${esc(e.code)}" target="_blank">${esc(e.code)}</a></td><td class="meta">${esc(e.action)}</td><td style="max-width:420px">${esc(e.message)}</td><td class="meta">${fmtT(e.ts)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No errors logged. 🎉</div>'); }).catch(() => { $('#elog') && ($('#elog').innerHTML = '<div class="meta">Run setup() once to create the Errors sheet.</div>'); });
    const showChecks = (c) => { $('#sres').innerHTML = `<div class="panel" style="border:1px solid var(--line);margin-bottom:18px"><table class="list"><tbody>${Object.entries(c).map(([k, v]) => { const t = typeof v === 'object' && v ? (v.error ? 'ERROR: ' + v.error : JSON.stringify(v)) : String(v); const bad = /error|missing|false|401|403|404/i.test(t); return `<tr><td style="width:160px;font-weight:600">${esc(k)}</td><td>${bad ? '<span class="st s-rejected">check</span> ' : '<span class="st s-published">ok</span> '}${esc(t)}</td></tr>`; }).join('')}</tbody></table></div>`; };
    $('#stest').onclick = (e) => run(e.target, async () => { const x = await api('set.test'); showChecks(x.checks); });
    $('#smail').onclick = (e) => run(e.target, async () => { const x = await api('adm.testEmail', {}); toast(x.result ? (x.result.status === 'sent' ? 'Test email sent: ' + (x.result.detail || 'ok') : 'Failed: ' + x.result.detail) : 'Sent.', x.result && x.result.status !== 'sent'); });
    $('#sbuild').onclick = (e) => run(e.target, async () => { await api('adm.rebuild'); toast('Rebuild started. The site updates in 3–5 minutes.'); });
    $('#sf').onsubmit = (e) => {
      e.preventDefault();
      const props = {}; r.props.forEach(x => { const el = e.target.elements[x.key]; if (el) props[x.key] = el.value; });
      const clear = $$('[data-clear]', box).filter(c => c.checked).map(c => c.dataset.clear);
      const site = {}; $$('[data-site]', box).forEach(el => site[el.dataset.site] = el.type === 'checkbox' ? el.checked : el.value);
      run(e.submitter, async () => { const x = await api('set.save', { props, clear, site: r.siteError ? {} : site }); toast(x.message); go('admin/settings'); });
    };
  }

  async function tMessages(box, q, J) {
    const r = await api('msg.list', { status: q.s || 'open' });
    const jn = (s) => s ? ((J.find(j => j.slug === s) || {}).code || s.toUpperCase()) : 'General';
    const badge = (s) => st({ new: 'submitted', read: 'with_editor', replied: 'published', closed: 'draft' }[s] || 'draft', s);
    const filt = [['open', 'Open'], ['new', 'New'], ['replied', 'Replied'], ['closed', 'Closed'], ['', 'All']];
    const cur = r.items.find(m => m.id === q.m);
    box.innerHTML = `<div class="msg info">Messages sent through the website contact form to the journal office or an Editor-in-Chief. They are kept here, not emailed. Your reply is sent to the writer by email.</div>
      <div class="tabs" style="margin:6px 0 12px">${filt.map(([k, l]) => `<button data-mf="${k}" class="${(q.s ?? 'open') === k ? 'on' : ''}">${l}${k === 'new' && r.unread ? `<span class="n">${r.unread}</span>` : ''}</button>`).join('')}</div>
      ${cur ? `<div class="panel" style="margin:0 0 16px;border:1px solid var(--line)">
        <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><div><span class="kicker">${esc(cur.id)} · ${esc(jn(cur.journal))} · for ${esc(cur.toLabel)}</span><h2 style="font:600 22px var(--serif);margin:6px 0">${esc(cur.subject)}</h2>
        <div class="meta">${esc(cur.name)} &lt;${esc(cur.email)}&gt;${cur.role ? ' · ' + esc(cur.role) : ''}${cur.msId ? ' · Manuscript ' + esc(cur.msId) : ''} · ${fmtT(cur.created)}</div></div><div>${badge(cur.status)}</div></div>
        <div style="white-space:pre-wrap;background:#F6F7F9;border-radius:8px;padding:14px 16px;margin:14px 0;font-size:15px;line-height:1.6">${esc(cur.body)}</div>
        ${cur.reply ? `<div class="meta" style="margin-bottom:6px">Replies sent</div><div style="white-space:pre-wrap;border-left:3px solid var(--line);padding:6px 14px;margin-bottom:14px;font-size:14px">${esc(cur.reply)}</div>` : ''}
        <form id="mrep"><div class="f"><label>Reply to ${esc(cur.name)} (sent by email from the ${cur.to === 'eic' ? 'editors' : 'journal office'} address)</label><textarea name="reply" rows="6" class="inp"></textarea></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-primary" data-rc="0">Send reply</button><button class="btn" data-rc="1">Send reply & close</button>
        ${cur.status === 'closed' ? '<button type="button" class="btn btn-ghost" data-mo="reopen">Reopen</button>' : '<button type="button" class="btn btn-ghost" data-mo="close">Close without reply</button>'}
        ${isAdmin() && cur.to !== 'eic' && cur.journal ? '<button type="button" class="btn btn-ghost" data-mo="forward">Pass to Editor-in-Chief</button>' : ''}</div></form>
        <div class="f" style="margin-top:14px"><label>Internal note (not sent)</label><textarea id="mnote" rows="2" class="inp">${esc(cur.note || '')}</textarea><button class="btn btn-ghost" id="msave" style="margin-top:6px">Save note</button></div></div>` : ''}
      ${r.items.length ? `<table class="list"><thead><tr><th>Message</th><th>Journal</th><th>For</th><th>Status</th><th>Received</th></tr></thead><tbody>${r.items.map(m => `<tr class="click" data-m="${esc(m.id)}" style="${m.status === 'new' ? 'font-weight:600' : ''}${cur && cur.id === m.id ? ';background:#F3F6FA' : ''}"><td><div class="t">${esc(m.subject)}</div><div class="meta">${esc(m.name)} · ${esc(m.id)}${m.msId ? ' · ' + esc(m.msId) : ''}</div></td><td>${esc(jn(m.journal))}</td><td>${esc(m.toLabel)}</td><td>${badge(m.status)}</td><td class="meta">${fmt(m.created)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No messages here.</div>'}`;
    const here = (extra) => 'admin/messages?s=' + encodeURIComponent(q.s ?? 'open') + (extra || '');
    $$('[data-mf]', box).forEach(b => b.onclick = () => go('admin/messages?s=' + b.dataset.mf));
    $$('[data-m]', box).forEach(t => t.onclick = async () => { const m = r.items.find(x => x.id === t.dataset.m); if (m && m.status === 'new') { try { await api('msg.update', { id: m.id, op: 'read' }); } catch { } } go(here('&m=' + t.dataset.m)); });
    if (cur) {
      $$('[data-rc]', box).forEach(b => b.onclick = (e) => { e.preventDefault(); run(b, async () => { await api('msg.update', { id: cur.id, op: 'reply', reply: $('#mrep').elements.reply.value, close: b.dataset.rc === '1' }); toast('Reply sent to ' + cur.email); route(); }); });
      $$('[data-mo]', box).forEach(b => b.onclick = () => run(b, async () => { await api('msg.update', { id: cur.id, op: b.dataset.mo }); toast(b.dataset.mo === 'forward' ? 'Passed to the Editor-in-Chief.' : 'Updated.'); go(here()); }));
      $('#msave').onclick = (e) => run(e.target, async () => { await api('msg.update', { id: cur.id, op: 'note', note: $('#mnote').value }); toast('Note saved.'); });
      if (cur.status === 'new') api('msg.update', { id: cur.id, op: 'read' }).catch(() => { });
    }
  }

  async function vPartnerApply() {
    const types = ['Academic partner', 'Indexing & archiving partner', 'Institutional partner', 'Industry partner', 'Media partner', 'Professional body'];
    app.innerHTML = `<div class="auth panel" style="max-width:720px"><span class="kicker">Partnerships</span><h1 style="margin-top:8px">Partner with ACRI Journals</h1><p class="lead">Tell us about your organisation and how you would like to work with us. Please read the <a href="/policies/partners/" target="_blank">partnership policy</a> first.</p><div id="m"></div>
      <form id="pa"><div class="row2"><div class="f"><label>Organisation name</label><input name="name" required></div><div class="f"><label>Type of partnership</label><select name="type">${types.map(t => `<option>${t}</option>`).join('')}</select></div></div>
      <div class="row2"><div class="f"><label>Website</label><input name="url" type="url" placeholder="https://"></div><div class="f"><label>Country</label><input name="country"></div></div>
      <div class="f"><label>Logo URL (optional)</label><input name="logoUrl" type="url"></div>
      <div class="f"><label>About your organisation (shown publicly if approved)</label><textarea name="description" maxlength="600"></textarea></div>
      <div class="row3"><div class="f"><label>Contact person</label><input name="contactName" required></div><div class="f"><label>Email</label><input name="contactEmail" type="email" required></div><div class="f"><label>Phone</label><input name="contactPhone"></div></div>
      <div class="f"><label>What would you like to do together?</label><textarea name="message"></textarea></div>
      <label class="chk"><input type="checkbox" name="agree"> I have read the partnership policy and am authorised to apply for this organisation.</label>
      <button class="btn btn-primary">Submit application</button></form></div>`;
    $('#pa').onsubmit = (e) => { e.preventDefault(); const f = e.target; run(e.submitter, async () => { const r = await api('public.partnerApply', Object.assign(Object.fromEntries(['name', 'type', 'url', 'country', 'logoUrl', 'description', 'contactName', 'contactEmail', 'contactPhone', 'message'].map(k => [k, f.elements[k].value])), { agree: f.agree.checked })); f.outerHTML = ''; showMsg(r.message, 'ok'); }).catch(er => showMsg(er.message)); };
  }


  // ================================================================ Ethics Committee (portal)
  const EC_DEC = { approved: 'Approve', approved_conditions: 'Approve with conditions', not_required: 'Ethics review not required', changes: 'Changes or documents required', not_approved: 'Not approved' };
  const ecSt = (c) => st(({ open: 'under_review', awaiting_author: 'revision', approved: 'published', approved_conditions: 'published', not_required: 'published', not_approved: 'rejected', withdrawn: 'draft' })[c.status] || 'draft', c.statusLabel || c.status);
  async function vEthics(id, q) {
    if (id === 'apply') return vEthicsApply();
    if (id) return vEthicsCase(id);
    app.innerHTML = '<div class="loading">Loading…</div>';
    const r = await api('ec.list');
    const R = r.role;
    const mine = (r.mine || []).length ? `<div class="panel"><h2>My applications</h2><table class="list"><thead><tr><th>Study</th><th>Reference</th><th>Status</th></tr></thead><tbody>${r.mine.map(c => `<tr class="click" data-go="ethics/${esc(c.id)}"><td><div class="t">${esc(c.title)}</div></td><td class="meta">${esc(c.ref)}</td><td>${ecSt(c)}</td></tr>`).join('')}</tbody></table></div>` : '';
    app.innerHTML = `<div class="page-h" style="display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap"><div><span class="kicker">ACRI Journals</span><h1 style="font:600 30px var(--serif);margin:6px 0 0">ACRI Research Ethics Committee</h1></div><a class="btn btn-ghost" href="#/ethics/apply">Apply for approval of a study</a></div>
      ${R ? `<div class="msg info">${R.decide ? (R.role === 'admin' ? '<b>No Chair or Member Secretary has been named yet, so you record the committee\'s decisions as admin.</b> ' : 'You can record the committee\'s decisions. ') : ''}Members are the confirmed editorial board members of the ACRI journals. Cases come from reviewers, editors and researchers. Do not take part in a case where you have a conflict of interest. Emails come from <b>${esc(r.email || 'ethics@')}</b>. <a href="/policies/ethics-committee/" target="_blank">Ethics Committee Policy ↗</a></div>
      <div class="panel"><h2>Cases</h2>${r.items.length ? `<table class="list"><thead><tr><th>Case</th><th>Journal</th><th>Status</th><th>Opened</th><th>Votes</th></tr></thead><tbody>${r.items.map(c => `<tr class="click" data-go="ethics/${esc(c.id)}"><td><div class="t">${esc(c.title)}</div><div class="meta">${esc(c.ref)} · ${c.kind === 'proposal' ? 'Study proposal' : esc(c.subId)}</div></td><td>${esc(c.code || '—')}</td><td>${ecSt(c)}${c.myVote ? '<div class="meta">you voted</div>' : ''}</td><td class="meta">${fmt(c.created)}</td><td>${c.votes}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No cases yet.</div>'}</div>
      ${R.office ? '<div class="panel" id="ecm"><h2>Members</h2><div class="loading">Loading members…</div></div>' : ''}` : '<div class="msg info">Researchers without an ethics committee of their own (for example school students and independent researchers) can apply here for ethics approval of a minimal-risk study in the social sciences, management or education, <b>before</b> collecting any data.</div>'}${mine}`;
    $$('[data-go]').forEach(t => t.onclick = () => go(t.dataset.go));
    if (R && R.office) {
      const m = await api('com.members');
      const box = $('#ecm');
      if (!box) return;
      box.innerHTML = `<h2>Members</h2><p class="meta">Everyone on the confirmed (signed, in-term) editorial board of an ACRI journal is a member automatically; people leave when their board term ends. Name a <b>Chair</b> or <b>Member Secretary</b> to record decisions${m.deciders.length ? ` (now: ${esc(m.deciders.join(', '))})` : '. <b>Until you do, the admin records decisions for the committee.</b>'} Switch new-case emails on or off for each member.</p>
        <table class="list"><thead><tr><th>Member</th><th>Boards</th><th>Committee role</th><th>New-case emails</th><th>In committee</th></tr></thead><tbody>${m.items.map(x => `<tr data-u="${esc(x.userId)}"><td><b>${esc(x.name)}</b><div class="meta">${esc(x.email)}</div></td><td class="meta">${x.eligible ? esc(x.boards.join('; ')) : '<i>board term ended</i>'}</td><td><select class="inp" data-k="role" style="width:auto"${isAdmin() ? '' : ' disabled'}>${[['member', 'Member'], ['chair', 'Chair'], ['secretary', 'Member Secretary']].map(([k, l]) => `<option value="${k}" ${x.role === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td><td><label class="chk"><input type="checkbox" data-k="emailOn" ${x.emailOn ? 'checked' : ''}> on</label></td><td><label class="chk"><input type="checkbox" data-k="active" ${x.active ? 'checked' : ''}> yes</label></td></tr>`).join('') || '<tr><td colspan="5" class="meta">No confirmed board members yet.</td></tr>'}</tbody></table>`;
      $$('[data-k]', box).forEach(el => el.onchange = () => { const uid = el.closest('[data-u]').dataset.u, k = el.dataset.k; run(null, async () => { await api('com.setMember', { userId: uid, [k]: el.type === 'checkbox' ? el.checked : el.value }); toast('Saved.'); if (k === 'role') vEthics(); }).catch(() => { }); });
    }
  }
  async function vEthicsApply() {
    app.innerHTML = `<div class="crumbs"><a href="#/ethics">Ethics Committee</a> › Apply</div><div class="panel" style="max-width:820px"><span class="kicker">ACRI Research Ethics Committee</span><h1 style="margin:6px 0 4px;font:600 28px var(--serif)">Apply for ethics approval of a study</h1>
      <p class="meta">For minimal-risk research in the social sciences, management and education by researchers who have no ethics committee of their own. Apply <b>before</b> you collect any data. The committee does not review clinical trials or biomedical and health research. Read the <a href="/policies/ethics-committee/" target="_blank">Ethics Committee Policy</a> first.</p>
      <form id="eap"><div class="f"><label>Title of the study *</label><input name="title" class="inp" required></div>
      <div class="f"><label>The study * <small>(question, design and methods, and what participants will be asked to do)</small></label><textarea name="summary" rows="6" required></textarea></div>
      <div class="row2"><div class="f"><label>Participants * <small>(who, how many, how recruited)</small></label><textarea name="participants" rows="3" required></textarea></div><div class="f"><label>Consent * <small>(how you will obtain informed consent; for under-18s, parental consent and the child\'s assent)</small></label><textarea name="consent" rows="3" required></textarea></div></div>
      <div class="row2"><div class="f"><label>Risks and how you will reduce them *</label><textarea name="risks" rows="3" required></textarea></div><div class="f"><label>Data <small>(what you collect, how you keep it safe, anonymisation, how long you keep it)</small></label><textarea name="data" rows="3"></textarea></div></div>
      <label class="chk"><input type="checkbox" name="minors"> Some participants are under 18</label>
      <div class="row3"><div class="f"><label>Your institution</label><input name="institution" class="inp"></div><div class="f"><label>Supervising teacher or mentor <small>(name and email; required for under-18s)</small></label><input name="supervisor" class="inp"></div><div class="f"><label>Planned start</label><input name="start" type="date" class="inp"></div></div>
      <div class="f"><label>Documents <small>(questionnaire, consent and assent forms, information sheet; up to 6 files)</small></label><input type="file" name="files" multiple class="inp"></div>
      <button class="btn btn-primary">Send application</button></form></div>`;
    $('#eap').onsubmit = (e) => { e.preventDefault(); const F = e.target.elements; run(e.submitter, async () => {
      const files = []; for (const f of [...F.files.files].slice(0, 6)) files.push({ name: f.name, mime: f.type, data: await fileToB64(f) });
      const r = await api('ec.apply', { title: F.title.value, details: { summary: F.summary.value, participants: F.participants.value, consent: F.consent.value, risks: F.risks.value, data: F.data.value, minors: F.minors.checked, institution: F.institution.value, supervisor: F.supervisor.value, start: F.start.value }, files });
      toast(r.message); go('ethics/' + r.id); }); };
  }
  async function vEthicsCase(id) {
    app.innerHTML = '<div class="loading">Loading case…</div>';
    const { c } = await api('ec.get', { id });
    const A = c.access, d = c.details || {};
    const files = (c.files || []).map(f => `<div class="file"><span class="k">${esc(f.kind || 'Document')}</span><span class="nm">${esc(f.name)}</span><button class="mini" data-ef="${esc(f.id)}">Download</button></div>`).join('') || '<div class="empty">No documents yet.</div>';
    const ab = c.ms?.abstract, absHtml = !ab ? '' : typeof ab === 'string' ? `<p>${esc(ab)}</p>` : (ab.sections || []).map(x => `<p style="margin:0 0 8px">${x.heading ? `<b>${esc(x.heading)}</b> ` : ''}${esc(x.text)}</p>`).join('');
    const prop = c.kind === 'proposal' ? `<dl class="kv">${[['Study', d.summary], ['Participants', d.participants + (d.minors ? ' (includes under-18s)' : '')], ['Consent', d.consent], ['Risks', d.risks], ['Data', d.data], ['Institution', d.institution], ['Supervisor', d.supervisor], ['Planned start', d.start], ['Applicant', c.applicant ? `${c.applicant.name} · ${c.applicant.email}${c.applicant.affiliation ? ' · ' + c.applicant.affiliation : ''}` : '']].filter(x => x[1]).map(([k, v]) => `<dt>${k}</dt><dd style="white-space:pre-wrap">${esc(v)}</dd>`).join('')}</dl>` : '';
    const ms = c.ms ? `<dl class="kv"><dt>Manuscript</dt><dd>${esc(c.ms.id)} · ${esc(c.ms.type)} · ${esc(c.ms.journal)}<div class="meta">${esc(c.ms.status || '')}</div></dd><dt>Authors' ethics statement</dt><dd style="white-space:pre-wrap">${esc(c.ms.ethicsStatement || '—')}</dd></dl><h3>Abstract</h3>${absHtml}${c.ms.manuscript ? `<p><button class="btn btn-ghost" data-ef="${esc(c.ms.manuscript.id)}">⤓ Anonymised manuscript (PDF)</button></p>` : ''}` : '';
    const votes = Object.values(c.votes || {}), tally = {}; votes.forEach(v => tally[v.rec] = (tally[v.rec] || 0) + 1);
    const thread = (c.comments || []).slice().reverse().map(x => `<li><div><b>${esc(x.name || '')}</b>${x.vote ? ' · recommends <b>' + esc(EC_DEC[x.vote] || x.vote) + '</b>' : ''}${x.toAuthor ? ' · <span class="pill">to the author</span>' : ''}</div><div class="ts">${fmtT(x.ts)}</div><div class="d" style="white-space:pre-wrap">${esc(x.text)}</div></li>`).join('');
    const side = [];
    side.push(`<div class="panel"><h3>Status</h3>${ecSt(c)}${c.decisionLabel ? `<p style="margin:10px 0 0"><b>Decision:</b> ${esc(c.decisionLabel)}${c.validUntil ? `<br><span class="meta">valid until ${fmt(c.validUntil)}</span>` : ''}</p>` : ''}${c.hasLetter ? `<button class="btn btn-ghost" id="eclet" style="margin-top:10px">⤓ Decision letter ${esc(c.letterRef)}</button>` : ''}</div>`);
    if (A === 'author' && c.status === 'awaiting_author') side.push(`<div class="panel"><h3>Reply to the committee</h3><div class="f"><label>Upload documents</label><input type="file" id="ecup" multiple class="inp"></div><div class="f"><label>Your reply</label><textarea id="ecnote" rows="5"></textarea></div><button class="btn btn-green" id="ecreply">Send to the committee</button></div>`);
    if (A === 'committee') {
      side.push(`<div class="panel"><h3>Your comment and recommendation</h3><div class="f"><select id="ecvote" class="inp"><option value="">No recommendation (comment only)</option>${Object.entries(EC_DEC).map(([k, v]) => `<option value="${k}" ${c.myVote?.rec === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div><div class="f"><textarea id="ectext" rows="4" placeholder="Visible to committee members only"></textarea></div><button class="btn btn-primary" id="ecsend">Add</button>${votes.length ? `<p class="meta" style="margin-top:10px">Recommendations so far: ${Object.entries(tally).map(([k, n]) => esc(EC_DEC[k] || k) + ' ' + n).join(' · ')}</p>` : ''}</div>`);
      if (c.canAdmin && ['open', 'awaiting_author'].includes(c.status)) side.push(`<div class="panel"><h3>Ask the ${c.kind === 'proposal' ? 'applicant' : 'author'}</h3><p class="meta">Sent from the Ethics Committee address. The author does not see who raised the concern.</p><div class="f"><textarea id="ecask" rows="4" placeholder="e.g. Please upload the approval letter from your institution's ethics committee, and the consent form given to participants."></textarea></div><button class="btn btn-ghost" id="ecaskb">Send request</button></div>`);
      if (c.canDecide && ['open', 'awaiting_author'].includes(c.status)) side.push(`<div class="panel" style="border-top:3px solid var(--accent,#0B2545)"><h3>Record the decision</h3><div class="f"><select id="ecdec" class="inp">${Object.entries(EC_DEC).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div><div class="f"><label>Reasons of the committee <small>(printed in the letter)</small></label><textarea id="ecwhy" rows="6"></textarea></div><div class="f" id="eccondf" hidden><label>Conditions</label><textarea id="eccond" rows="3"></textarea></div>${c.kind === 'proposal' ? `<div class="f" id="ecvalf"><label>Approval valid until</label><input id="ecvalid" type="date" class="inp" value="${aesDay(365)}"></div>` : ''}<p class="meta">The letter is issued on the Ethics Committee letterhead with a reference number, signed by ${c.role === 'admin' ? 'the Controller of Journals and the President of ACRI (no Chair has been named yet)' : 'you and the Controller of Journals'}, and emailed from ethics@ to the ${c.kind === 'proposal' ? 'applicant' : 'author and the editors'}.</p><button class="btn btn-accent" id="ecdo">Issue decision</button><p style="margin-top:12px"><button class="mini danger" id="ecwd">Withdraw case</button></p></div>`);
    }
    app.innerHTML = `<div class="crumbs"><a href="#/ethics">Ethics Committee</a> › ${esc(c.ref)}</div>
      <div class="page-h"><span class="kicker">ACRI Research Ethics Committee · ${esc(c.ref)} · ${c.kind === 'proposal' ? 'Study proposal' : 'Manuscript'}</span><h1 style="font:600 28px/1.25 var(--serif);margin:8px 0 10px">${esc(c.title)}</h1></div>
      <div class="dgrid"><div>
        ${A !== 'author' && c.reason ? `<div class="panel"><h3>Why it is here</h3><p class="meta">Raised by ${esc(({ reviewer: 'a peer reviewer', editor: 'the handling editor', eic: 'the Editor-in-Chief', office: 'the editorial office', applicant: 'the researcher' })[c.raisedRole] || 'the editorial office')} · ${fmt(c.created)}</p><div class="txt" style="white-space:pre-wrap">${esc(c.reason)}</div></div>` : ''}
        ${(c.requests || []).length ? `<div class="panel"><h3>What the committee asked for</h3>${c.requests.map(x => `<div class="rev"><div class="meta">${fmtT(x.ts)}</div><div class="txt" style="white-space:pre-wrap">${esc(x.text)}</div></div>`).join('')}${c.authorNote ? `<h3>${A === 'author' ? 'Your reply' : 'The author replied'}</h3><div class="txt" style="white-space:pre-wrap">${esc(c.authorNote)}</div>` : ''}</div>` : ''}
        ${A !== 'author' ? `<div class="panel">${ms}${prop}</div>` : (c.kind === 'proposal' ? `<div class="panel">${prop}</div>` : '')}
        <div class="panel"><h3>Documents</h3><div class="files">${files}</div></div>
        ${A === 'committee' ? `<div class="panel"><h3>Committee discussion</h3><ul class="tl">${thread || '<li>No comments yet.</li>'}</ul></div>` : ''}
      </div><aside class="side">${side.join('')}</aside></div>`;
    $$('[data-ef]').forEach(b => b.onclick = () => run(b, async () => { const f = await api('ec.file', { id, fileId: b.dataset.ef }); download(f.name, f.mime, f.data); }));
    $('#eclet')?.addEventListener('click', (e) => run(e.target, async () => { const f = await api('ec.letter', { id }); download(f.name, f.mime, f.data); }));
    $('#ecsend')?.addEventListener('click', (e) => run(e.target, async () => { await api('ec.comment', { id, text: $('#ectext').value, vote: $('#ecvote').value }); toast('Added.'); vEthicsCase(id); }));
    $('#ecaskb')?.addEventListener('click', (e) => run(e.target, async () => { const r = await api('ec.request', { id, text: $('#ecask').value }); toast(r.message); vEthicsCase(id); }));
    $('#ecdec')?.addEventListener('change', (e) => { $('#eccondf').hidden = e.target.value !== 'approved_conditions'; const vf = $('#ecvalf'); if (vf) vf.hidden = !['approved', 'approved_conditions'].includes(e.target.value); });
    $('#ecdo')?.addEventListener('click', (e) => { if (!confirm('Issue this decision now? The signed letter is emailed straight away.')) return; run(e.target, async () => { const r = await api('ec.decide', { id, decision: $('#ecdec').value, note: $('#ecwhy').value, conditions: $('#eccond')?.value || '', validUntil: $('#ecvalid')?.value || '' }); download(r.name, 'application/pdf', r.data); toast(r.message); vEthicsCase(id); }); });
    $('#ecwd')?.addEventListener('click', (e) => { const why = prompt('Why is this case being withdrawn? (for the record)'); if (!why) return; run(e.target, async () => { await api('ec.withdraw', { id, reason: why }); toast('Withdrawn.'); vEthicsCase(id); }); });
    $('#ecreply')?.addEventListener('click', (e) => run(e.target, async () => { for (const f of $('#ecup').files) { toast('Uploading ' + f.name + '…'); await api('ec.upload', { id, name: f.name, mime: f.type, data: await fileToB64(f) }); } const r = await api('ec.respond', { id, note: $('#ecnote').value }); toast(r.message); vEthicsCase(id); }));
  }

  // ================================================================ JSAM notices (the journal's side, portal session)
  async function vJsamNotices() {
    app.innerHTML = '<div class="loading">Loading…</div>';
    const r = await api('jnotice.list');
    app.innerHTML = `<div class="page-h"><span class="kicker">Journal admin</span><h1 style="font:600 30px var(--serif);margin:6px 0 0">JSAM notices</h1></div>
      <div class="msg info">JSAM, the Journal Standards, Admissions and Monitoring Committee, oversees the standards of every journal on ACRI Journals. Its signed letters are emailed to the Editor-in-Chief and Journal Admin. You can reply to a notice, or appeal a decision within 30 days. See the <a href="/policies/jsam/" target="_blank">JSAM Policy</a>. Address: <b>${esc(r.email)}</b>.</div>
      ${r.items.length ? r.items.map(c => `<div class="panel"><h3>${esc(c.code)} · case ${esc(c.ref)}</h3><p class="meta">Current standing: <b>${esc(c.journalStatus || '')}</b> · case ${esc(c.status)}</p><ul class="tl">${c.letters.map(l => `<li><div><b>${esc(l.action)}</b> · ${esc(l.ref)}</div><div class="ts">${fmtT(l.ts)}</div></li>`).join('')}${c.responses.map(x => `<li><div><b>${x.kind === 'appeal' ? 'Appeal' : 'Reply'}</b> · ${esc(x.name)}</div><div class="ts">${fmtT(x.ts)}</div><div class="d" style="white-space:pre-wrap">${esc(x.text)}</div></li>`).join('')}</ul>
        <form data-jr="${esc(c.id)}"><div class="f"><textarea name="text" rows="4" placeholder="Your reply to JSAM: what you have done or will do to address the concerns"></textarea></div><label class="chk"><input type="checkbox" name="appeal"> This is an appeal against the decision</label><button class="btn btn-primary">Send to JSAM</button></form></div>`).join('') : '<div class="panel"><div class="empty">There are no JSAM notices for your journals.</div></div>'}`;
    $$('[data-jr]').forEach(f => f.onsubmit = (e) => { e.preventDefault(); run(e.submitter, async () => { const x = await api('jnotice.respond', { id: f.dataset.jr, text: f.elements.text.value, appeal: f.elements.appeal.checked }); toast(x.message); vJsamNotices(); }); });
  }

  // ================================================================ Growth (Strategist and office)
  async function tGrowth(box) {
    const r = await api('growth.stats');
    const T = r.totals, max = Math.max(1, ...r.journals.flatMap(j => j.perMonth));
    const bars = (arr) => `<span style="display:inline-flex;gap:2px;align-items:flex-end;height:28px">${arr.map(n => `<i title="${n}" style="display:inline-block;width:7px;height:${Math.max(2, Math.round(26 * n / max))}px;background:${n ? 'var(--accent,#0B2545)' : '#E2E5E9'};border-radius:1px"></i>`).join('')}</span>`;
    box.innerHTML = `<div class="msg info">Network figures for growth planning. The Strategist has no access to manuscripts, peer review or reviewer identities. Counts are of submitted manuscripts (drafts are not counted).</div>
      <div class="grid3" style="gap:12px;margin-bottom:18px">${[['Submissions', T.submissions], ['Published', T.published], ['Authors', T.authors], ['Reviewers', T.reviewers], ['Email subscribers', T.subscribers], ['Partners', T.partners], ['Hosting applications', T.hostApps + (T.hostAppsOpen ? ' (' + T.hostAppsOpen + ' open)' : '')]].map(([k, v]) => `<div class="panel" style="border:1px solid var(--line);margin:0"><div class="meta">${k}</div><div style="font:600 26px var(--serif)">${esc(v)}</div></div>`).join('')}</div>
      <table class="list"><thead><tr><th>Journal</th><th>Submissions (last 12 months)</th><th>Total</th><th>Published</th><th>Acceptance</th><th>Median days to decision</th><th>Board</th><th>ISSN</th><th>JSAM</th></tr></thead><tbody>${r.journals.map(j => `<tr><td><b>${esc(j.code)}</b>${j.hosted ? ' <span class="meta">hosted</span>' : ''}<div class="meta">${esc(j.name)}</div></td><td>${bars(j.perMonth)}</td><td>${j.submissions}</td><td>${j.published}</td><td>${j.acceptRate == null ? '—' : j.acceptRate + '%'}</td><td>${j.medianDays == null ? '—' : j.medianDays}</td><td>${j.board}</td><td class="meta">${esc(j.issn || '—')}</td><td class="meta">${esc(j.jsamStatus)}</td></tr>`).join('')}</tbody></table>
      <p class="meta" style="margin-top:8px">Months: ${esc(r.months[0])} to ${esc(r.months[r.months.length - 1])}.</p>`;
  }
  async function tEthicsAdmin(box) {
    box.innerHTML = `<div class="msg info">The <b>ACRI Research Ethics Committee</b> gives an additional go-ahead on the ethics of research when a reviewer, an editor or the office asks for one, and approves minimal-risk studies for researchers without an ethics committee. Its emails and letters come from <b>ethics@</b>. Members are drawn automatically from the confirmed editorial boards of the ACRI journals.</div><a class="btn btn-primary" href="#/ethics">Open the Ethics Committee</a>`;
  }
  async function tJsamAdmin(box) {
    box.innerHTML = `<div class="msg info"><b>JSAM</b>, the Journal Standards, Admissions and Monitoring Committee, admits new journals and can issue a notice of concern, place a journal under review, pause its submissions, suspend, reinstate or delist it. Published articles are never removed. JSAM has its own portal and its own sign-in: only the JSAM Administrator takes actions, and members' names are private.</div><a class="btn btn-primary" href="/jsam/" target="_blank">Open JSAM ↗</a> <span class="meta" style="margin-left:8px">You will be asked to sign in to JSAM.</span>`;
  }

  // ================================================================ Send securely through SEF (Secure Exchange of Files)
  // The browser encrypts the message text and every file with AES-256-GCM in SEF's format (the same as SEF's js/crypto.js);
  // AES relays only ciphertext to SEF, and SEF emails each recipient a personal secure link.
  const SEFC = (() => {
    const CHUNK = 4194304, te = new TextEncoder(), sub = crypto.subtle;
    const b64u = (b) => { b = b instanceof Uint8Array ? b : new Uint8Array(b); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
    const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
    const civ = (base, i) => { const iv = new Uint8Array(12); iv.set(base, 0); new DataView(iv.buffer).setUint32(8, i, false); return iv; };
    return {
      CHUNK, b64u, rand,
      key: (raw) => sub.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt']),
      async text(k, t) { const iv = rand(12), ct = new Uint8Array(await sub.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode('sef:text') }, k, te.encode(t))); const o = new Uint8Array(12 + ct.length); o.set(iv); o.set(ct, 12); return b64u(o); },
      async chunk(k, base, i, last, data) { return new Uint8Array(await sub.encrypt({ name: 'AES-GCM', iv: civ(base, i), additionalData: te.encode('sef:' + i + ':' + (last ? 1 : 0)) }, k, data)); },
    };
  })();
  const b64ToBytes = (s) => { const b = atob(s), o = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) o[i] = b.charCodeAt(i); return o; };
  /** The "Send securely" window. files: the manuscript's files to offer (optional). */
  function sefDialog({ subId = '', files = [], subject = '', office = false, onSent, refs = [], to = '', body = '', extraFiles = [] }) {
    const extra = extraFiles.slice(); // { name, mime, bytes } from uploads or registered documents
    const ov = document.createElement('div'); ov.className = 'sef-ov';
    ov.innerHTML = `<div class="sef-box" role="dialog" aria-modal="true" aria-label="Send securely through SEF"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><div><span class="kicker">SEF · Secure Exchange of Files</span><h3 style="margin:4px 0 0;font:600 22px var(--serif)">Send securely</h3></div><button class="mini" data-x>Close</button></div>
      <p class="meta">Files are encrypted in this browser before they leave it. SEF emails each recipient a personal link from sef@journals.acriindia.org; they confirm their email with a Secure Token (and, if you ask, a quick identity check) to open the files.</p>
      <form id="sff"><div class="f"><label>Recipients * <small>(one per line: Name &lt;email&gt; or just the email; up to 50)</small></label><textarea name="to" rows="3" class="inp" placeholder="Dr Asha Mehta <asha@university.edu>"></textarea></div>
      <div class="f"><label>Subject *</label><input name="subject" class="inp" value="${esc(subject)}"></div>
      <div class="f"><label>Message <small>(encrypted too)</small></label><textarea name="body" rows="3" class="inp"></textarea></div>
      ${files.length ? `<div class="f"><label>Files from this manuscript</label>${files.map(f => `<label class="chk"><input type="checkbox" name="mf" value="${esc(f.id)}" data-n="${esc(f.name)}"> <span>${esc(f.label || f.name)}</span></label>`).join('')}</div>` : ''}
      ${office ? `<div class="f"><label>A registered document <small>(letter, certificate or decision, by its reference number)</small></label><div style="display:flex;gap:6px"><input id="sfref" class="inp" placeholder="ACRIJ/2026/EC/004"><button type="button" class="btn btn-ghost" id="sfaddref">Add</button></div></div>` : ''}
      <div class="f"><label>Files from your computer</label><input type="file" name="up" multiple class="inp"></div>
      <div id="sfextra" class="meta"></div>
      <div class="row3"><div class="f"><label>Kind</label><select name="cls" class="inp"><option value="work">Work file</option><option value="secret">Confidential (view only, 7 days at most)</option></select></div><div class="f"><label>Expires after</label><select name="days" class="inp">${[3, 7, 14, 30].map(d => `<option value="${d}" ${d === 14 ? 'selected' : ''}>${d} days</option>`).join('')}</select></div><div class="f"><label>&nbsp;</label><label class="chk"><input type="checkbox" name="dl" checked> <span>Allow download</span></label></div></div>
      <label class="chk"><input type="checkbox" name="verify" checked> <span>Ask recipients for an identity check (location and a live photo) before they open the files</span></label>
      <div id="sfprog" class="meta" style="margin-top:10px"></div>
      <button class="btn btn-primary" style="margin-top:10px">Encrypt and send</button></form></div>`;
    document.body.appendChild(ov);
    const close = () => ov.remove(); $('[data-x]', ov).onclick = close; ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    const F = $('#sff', ov).elements, prog = $('#sfprog', ov);
    const showExtra = () => { $('#sfextra', ov).innerHTML = extra.map((x, i) => `<div>📄 ${esc(x.name)} <a href="#" data-rm="${i}">remove</a></div>`).join(''); $$('[data-rm]', ov).forEach(a => a.onclick = (e) => { e.preventDefault(); extra.splice(+a.dataset.rm, 1); showExtra(); }); };
    F.cls.onchange = () => { const s = F.cls.value === 'secret'; F.dl.checked = !s; F.dl.disabled = s; F.verify.checked = s || F.verify.checked; F.verify.disabled = s; if (s && +F.days.value > 7) F.days.value = '7'; };
    if (to) F.to.value = to;
    if (body) F.body.value = body;
    if (extra.length) showExtra();
    // Opened from a letter or certificate: attach that document straight away.
    refs.filter(Boolean).forEach(ref => api('sef.doc', { ref }).then(r => { extra.push({ name: r.name, mime: r.mime, bytes: b64ToBytes(r.data) }); showExtra(); }).catch(er => { prog.innerHTML = `<span style="color:#9B1C1C">${esc(er.message)}</span>`; }));
    $('#sfaddref', ov)?.addEventListener('click', (e) => run(e.target, async () => { const r = await api('sef.doc', { ref: $('#sfref', ov).value }); extra.push({ name: r.name, mime: r.mime, bytes: b64ToBytes(r.data) }); $('#sfref', ov).value = ''; showExtra(); if (!F.subject.value) F.subject.value = r.subject || r.name; }));
    $('#sff', ov).onsubmit = (e) => { e.preventDefault(); run(e.submitter, async () => {
      const recipients = F.to.value.split(/\n|;/).map(l => l.trim()).filter(Boolean).map(l => { const m = l.match(/^(.*?)\s*<([^>]+)>$/); return m ? { name: m[1].replace(/^"|"$/g, '').trim(), email: m[2].trim() } : { name: '', email: l.replace(/,$/, '') }; });
      if (!recipients.length) throw new Error('Add at least one recipient.');
      const picked = $$('[name=mf]:checked', ov).map(c => ({ id: c.value, name: c.dataset.n }));
      for (const f of [...(F.up.files || [])]) { if (f.size > 300 * 1048576) throw new Error(f.name + ' is larger than 300 MB.'); extra.push({ name: f.name, mime: f.type || 'application/octet-stream', bytes: new Uint8Array(await f.arrayBuffer()) }); }
      F.up.value = '';
      if (!picked.length && !extra.length && !confirm('Send a message without files?')) return;
      const raw = SEFC.rand(32), key = await SEFC.key(raw);
      prog.textContent = 'Creating the secure message…';
      const c = await api('sef.create', { subId, subject: F.subject.value, bodyEnc: await SEFC.text(key, F.body.value || ''), recipients, classification: F.cls.value, expiresDays: +F.days.value, allowDownload: F.dl.checked, requireVerify: F.verify.checked, fileNames: picked.map(p => p.name).concat(extra.map(x => x.name)) });
      const all = picked.map(p => ({ from: p })).concat(extra.map(x => ({ x })));
      let n = 0;
      for (const it of all) {
        n++;
        let name, mime, bytes;
        if (it.from) { prog.textContent = `File ${n} of ${all.length}: fetching ${it.from.name}…`; const r = await api('file.get', { fileId: it.from.id }); name = r.name; mime = r.mime; bytes = b64ToBytes(r.data); }
        else ({ name, mime, bytes } = it.x);
        const base = SEFC.rand(8), chunks = Math.max(1, Math.ceil(bytes.length / SEFC.CHUNK));
        const reg = await api('sef.file', { id: c.id, nameEnc: await SEFC.text(key, name), typeEnc: await SEFC.text(key, mime || 'application/octet-stream'), size: bytes.length, ivBase: SEFC.b64u(base) });
        for (let i = 0; i < chunks; i++) {
          prog.textContent = `File ${n} of ${all.length}: encrypting and uploading ${name}${chunks > 1 ? ` (part ${i + 1} of ${chunks})` : ''}…`;
          const enc = await SEFC.chunk(key, base, i, i === chunks - 1, bytes.subarray(i * SEFC.CHUNK, Math.min((i + 1) * SEFC.CHUNK, bytes.length)));
          await api('sef.part', { id: c.id, fileId: reg.fileId, n: i + 1, bin: SEFC.b64u(enc) });
        }
        await api('sef.complete', { id: c.id, fileId: reg.fileId });
      }
      prog.textContent = 'Sending…';
      const s = await api('sef.send', { id: c.id, linkKey: SEFC.b64u(raw) });
      raw.fill(0);
      toast(s.message); close(); onSent && onSent();
    }).catch(() => { prog.textContent = ''; }); };
  }
  const SEFST = { sent: ['published', 'Sent'], draft: ['draft', 'Not sent'], expired: ['withdrawn', 'Expired'], revoked: ['rejected', 'Withdrawn'] };
  function sefList(box, items, refresh) {
    box.innerHTML = items.length ? items.map(m => `<div style="border-top:1px solid var(--line);padding:8px 0"><div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start"><b>${esc(m.subject)}</b><span style="flex-shrink:0">${st(...(SEFST[m.status] || ['draft', m.status]))}</span></div><div class="meta">To ${esc(m.recipients.map(r => r.name || r.email).join(', '))} · ${m.files.length} file${m.files.length === 1 ? '' : 's'}${m.classification === 'secret' ? ' · confidential' : ''} · ${fmt(m.sentAt || m.created)}${m.by ? ' · by ' + esc(m.by) : ''}</div>
      ${m.status === 'sent' ? `<div style="margin-top:4px"><button class="mini" data-ss="${m.id}">Who has opened it?</button> <button class="mini danger" data-sr="${m.id}">Withdraw</button></div><div data-sso="${m.id}"></div>` : ''}</div>`).join('') : '<p class="meta">Nothing sent through SEF yet.</p>';
    $$('[data-ss]', box).forEach(b => b.onclick = () => run(b, async () => { const r = await api('sef.status', { id: b.dataset.ss }); $(`[data-sso="${b.dataset.ss}"]`, box).innerHTML = `<ul style="margin:6px 0;padding-left:18px">${r.recipients.map(x => `<li>${esc(x.name || x.email)}: ${x.openedAt ? 'opened ' + fmt(x.openedAt) : x.joinedAt ? 'verified, not opened yet' : 'not opened yet'}${x.checks ? ' · identity checked' : ''}</li>`).join('')}</ul>`; }));
    $$('[data-sr]', box).forEach(b => b.onclick = () => run(b, async () => { if (!confirm('Withdraw this message? The links stop working and SEF deletes the files.')) return; const r = await api('sef.revoke', { id: b.dataset.sr }); toast(r.message); refresh(); }));
  }
  /** ACRI Integrity on the manuscript page: the ACRI Plagiarism Report and ACRI AI Check (editors), or the reports the editor shared (authors). */
  function icPanel(s, staff) {
    const box = $('#icp'), it = s.integrity; if (!box || (!it && !staff)) return;
    if (!it) { // submitted before ACRI Integrity, or not run yet
      if (s.status === 'draft') return;
      box.innerHTML = `<div class="panel icpan"><div class="icbrand"><b>ACRI</b><i></i><span>INTEGRITY</span></div><h3 style="margin:6px 0 6px">Plagiarism and AI check</h3><p class="meta" style="margin:0 0 10px">${s.status === 'published' ? 'This article was published before ACRI Integrity. Run the checks to save its reports for the record (only sources from before its submission are counted).' : 'Not checked yet: this manuscript came in before ACRI Integrity. Run the checks now for the technical check.'}</p><button class="btn btn-primary" id="icrun">Run the checks now</button></div>`;
      $('#icrun', box).onclick = (e) => run(e.target, async () => { e.target.textContent = 'Checking… (up to 2 minutes)'; await api('integrity.run', { id: s.id }); toast('Checked.'); vMs(s.id); });
      return;
    }
    const dl = (b, kind) => run(b, async () => { const f = await api('integrity.file', { id: s.id, kind }); download(f.name, f.mime, f.data); });
    if (!staff) {
      box.innerHTML = `<div class="panel icpan"><div class="icbrand"><b>ACRI</b><i></i><span>INTEGRITY</span></div><h3 style="margin:6px 0 6px">Reports from the editor</h3>
        <p class="meta" style="margin:0 0 10px">The editor has shared ${it.shared.length > 1 ? 'these reports' : 'this report'} with you${it.sharedAt ? ' (' + fmt(it.sharedAt) + ')' : ''}. <a href="/tools/integrity/" target="_blank">How the checks work</a>.</p>
        ${it.shared.indexOf('plag') >= 0 ? `<button class="btn btn-ghost" data-icd="plag">⤓ ACRI Plagiarism Report${it.score !== undefined ? ' · ' + it.score + '%' : ''}</button> ` : ''}${it.shared.indexOf('ai') >= 0 ? '<button class="btn btn-ghost" data-icd="ai">⤓ ACRI AI Check</button>' : ''}</div>`;
      $$('[data-icd]', box).forEach(b => b.onclick = () => dl(b, b.dataset.icd)); return;
    }
    const col = (v) => v >= 25 ? '#B42318' : v >= 15 ? '#B7791F' : v >= 8 ? '#CA8A04' : '#15803D';
    const lvl = { red: ['#FEE2E2', '#991B1B', 'Look at this'], amber: ['#FEF3C7', '#92400E', 'Worth a look'], info: ['#E0F2FE', '#075985', 'Context'] };
    const kind = { article: 'ACRI article', submission: 'AES manuscript', openalex: 'OpenAlex', core: 'CORE', check: 'Checked document' };
    let inner = '';
    if (it.status === 'queued' || it.status === 'running') inner = `<p class="meta">${it.status === 'running' ? 'Checking now…' : 'Queued: the checks run within about 10 minutes of each new version.'}</p>`;
    else if (it.status === 'error') inner = `<div class="msg err">The check could not run: ${esc(it.error || '')}</div>`;
    if (it.score !== undefined && it.status !== 'running') inner += `<div class="icscore"><div class="icnum" style="color:${col(it.score)};border-color:${col(it.score)}">${it.score}%<small>similarity</small></div><div>${it.flagged ? '<span class="pill" style="background:#FEE2E2;color:#991B1B">Flagged for a look</span>' : '<span class="pill" style="background:#DCFCE7;color:#166534">Nothing flagged</span>'}<div class="meta" style="margin-top:4px">${esc(it.reportId || '')} · v${it.version} · ${fmtT(it.ranAt)}</div></div></div>
      ${(it.sources || []).length ? `<ol class="icsrc">${it.sources.slice(0, 6).map(x => `<li><span class="icp">${x.pct}%</span> ${x.url ? `<a href="${esc(x.url)}" target="_blank">${esc(x.title)}</a>` : esc(x.title)} <span class="meta">· ${esc(kind[x.kind] || x.kind)}${x.year ? ' · ' + esc(String(x.year)) : ''}${x.key ? ' · ' + esc(x.key) : ''}${x.sameAuthor ? ' · same submitting author' : ''}</span></li>`).join('')}</ol>` : '<p class="meta">No matching sources found.</p>'}
      <h4 style="margin:12px 0 6px">ACRI AI Check</h4>${(it.ai?.signals || []).filter(x => x.level !== 'info').length ? it.ai.signals.filter(x => x.level !== 'info').map(x => `<div class="icsig" style="background:${lvl[x.level][0]};color:${lvl[x.level][1]}"><b>${lvl[x.level][2]}:</b> ${esc(x.text)}</div>`).join('') : `<p class="meta" style="margin:0">No signals of AI misuse${it.ai?.refs ? ` · ${it.ai.refs - it.ai.refsNotFound} of ${it.ai.refs} references found` : ''}.</p>`}
      <div class="actions" style="margin-top:12px;flex-wrap:wrap"><button class="mini" data-icd="plag">⤓ Plagiarism Report</button><button class="mini" data-icd="ai">⤓ AI Check</button>${(it.shareAllowed || []).length ? '<button class="mini" id="icshare">Share with authors…</button>' : ''}<button class="mini" id="icrun">Run again</button></div>
      ${!(it.shareAllowed || []).length ? '<p class="meta" style="margin:8px 0 0">Sharing these reports with authors is switched off in Settings.</p>' : ''}${(it.shared || []).length ? `<p class="meta" style="margin:8px 0 0">Shared with the authors: ${it.shared.map(k => k === 'ai' ? 'AI Check' : 'Plagiarism Report').join(', ')}${it.sharedAt ? ' · ' + fmt(it.sharedAt) : ''}</p>` : ''}`;
    else if (it.status !== 'running') inner += '<div class="actions"><button class="mini" id="icrun">Run now</button></div>';
    box.innerHTML = `<div class="panel icpan"><div class="icbrand"><b>ACRI</b><i></i><span>INTEGRITY</span></div><h3 style="margin:6px 0 10px">Plagiarism and AI check</h3>${inner}<p class="meta" style="margin:10px 0 0;font-size:12px">Signals for your judgement, never decisions. <a href="/tools/integrity/" target="_blank">How the checks work</a></p></div>`;
    $$('[data-icd]', box).forEach(b => b.onclick = () => dl(b, b.dataset.icd));
    $('#icrun', box)?.addEventListener('click', (e) => run(e.target, async () => { e.target.textContent = 'Checking… (up to 2 minutes)'; await api('integrity.run', { id: s.id }); toast('Checked.'); vMs(s.id); }));
    $('#icshare', box)?.addEventListener('click', () => {
      const f = document.createElement('form'); f.className = 'icshf';
      const al = it.shareAllowed || [];
      f.innerHTML = `<p class="meta" style="margin:0">You decide whether to share, and which. Settings allow: ${al.map(k => k === 'ai' ? 'ACRI AI Check' : 'ACRI Plagiarism Report').join(' and ')}.</p>${al.indexOf('plag') >= 0 ? '<label class="chk"><input type="checkbox" name="plag" checked> <span>ACRI Plagiarism Report</span></label>' : ''}${al.indexOf('ai') >= 0 ? `<label class="chk"><input type="checkbox" name="ai" ${al.indexOf('plag') < 0 ? 'checked' : ''}> <span>ACRI AI Check</span></label>` : ''}
        <textarea name="note" rows="3" class="inp" placeholder="A note to the authors (optional), e.g. which passages to rewrite or cite"></textarea><div class="actions"><button class="btn btn-primary">Share by email and in their dashboard</button></div>`;
      $('.actions', box).after(f);
      f.onsubmit = (e) => { e.preventDefault(); const kinds = ['plag', 'ai'].filter(k => f[k] && f[k].checked); if (!kinds.length) return toast('Choose a report to share.'); run(e.submitter, async () => { const r = await api('integrity.share', { id: s.id, kinds, note: f.note.value }); toast(r.message); vMs(s.id); }); };
    });
  }
  /** Settings → ACRI Integrity: reports for what came before ACRI Integrity (manuscripts in progress, published articles, old issues). */
  async function icBefore(box) {
    if (!box) return;
    let a; try { a = await api('integrity.archive'); } catch (e) { box.innerHTML = ''; return; }
    const pub = a.items, withRep = pub.filter(x => x.status === 'done').length;
    const lv = { red: 'signals', amber: 'worth a look', none: 'no signals' };
    box.innerHTML = `<div class="panel" style="background:#F7FAFA;border:1px solid #CFE3E1"><h3 style="margin:0 0 6px">Reports for what came before</h3>
      <p class="meta" style="margin:0 0 12px">ACRI Integrity checks every new version automatically. For papers that came in earlier, start the checks here. Papers checked after the fact are compared only with sources that existed before they were submitted, so later papers that copied from them are not listed as their sources.</p>
      <div class="row2"><div><b>Manuscripts in progress</b><div class="meta">${a.activeDone} of ${a.active} have reports for their current version (technical check onwards)</div><button class="btn btn-primary" style="margin-top:8px" data-bulk="active" ${a.active - a.activeDone ? '' : 'disabled'}>Check the ${a.active - a.activeDone} without reports</button></div>
      <div><b>Published articles and old issues</b><div class="meta">${withRep} of ${pub.length + a.pending} have reports saved${a.pending ? ` · ${a.pending} older article(s) waiting` : ''}</div><button class="btn" style="margin-top:8px" data-bulk="published">Save reports for all published articles</button></div></div>
      ${a.queued ? `<p class="meta" style="margin:10px 0 0">${a.queued} queued · AES checks about 4 every 10 minutes.</p>` : ''}<p class="meta" id="icbo" style="margin:8px 0 0"></p>
      ${pub.length ? `<details style="margin-top:12px"><summary style="cursor:pointer;font-weight:600">Published articles (${pub.length})</summary><table class="list" style="margin-top:8px"><thead><tr><th>Article</th><th>Published</th><th>Result</th><th></th></tr></thead><tbody>${pub.map(x => `<tr><td><b>${esc(x.key)}</b><div class="meta">${esc(x.title)}${x.inAes ? '' : ' · old issue (not in AES)'}</div></td><td class="meta" style="white-space:nowrap">${fmt(x.published)}</td><td>${x.status === 'done' ? `${x.score}%${x.aiLevel ? ' · AI: ' + (lv[x.aiLevel] || x.aiLevel) : ''}` : x.status === 'error' ? `<span class="meta">${esc(x.error || 'could not run')}</span>` : `<span class="meta">${x.status === 'queued' || x.status === 'running' ? 'queued' : 'no report yet'}</span>`}</td>
        <td style="white-space:nowrap">${x.plag ? `<button class="mini" data-ark="${esc(x.key)}" data-k="plag" data-aes="${x.inAes ? 1 : ''}">Plagiarism</button> ` : ''}${x.ai ? `<button class="mini" data-ark="${esc(x.key)}" data-k="ai" data-aes="${x.inAes ? 1 : ''}">AI Check</button>` : ''}</td></tr>`).join('')}</tbody></table></details>` : ''}</div>`;
    $$('[data-bulk]', box).forEach(b => b.onclick = () => run(b, async () => { if (!confirm(b.dataset.bulk === 'active' ? 'Run the ACRI Plagiarism Report and ACRI AI Check on every manuscript in progress that has no report yet?' : 'Save ACRI Integrity reports for every published article, old issues included?')) return; const r = await api('integrity.bulk', { scope: b.dataset.bulk }); $('#icbo').textContent = r.message; toast(r.message); setTimeout(() => icBefore(box), 1500); }));
    $$('[data-ark]', box).forEach(b => b.onclick = () => run(b, async () => { const f = b.dataset.aes ? await api('integrity.file', { id: b.dataset.ark, kind: b.dataset.k }) : await api('integrity.archiveFile', { key: b.dataset.ark, kind: b.dataset.k }); download(f.name, f.mime, f.data); }));
  }
  /** Check a document: editors and editorial board members submit any Word, PDF or PowerPoint file and get a receipt, then the reports. */
  async function vIntegrity(q) {
    app.innerHTML = '<div class="loading">Loading…</div>';
    let my; try { my = await api('integrity.myDocs', { all: !!q.all }); } catch (e) { app.innerHTML = `<div class="narrow"><div class="msg err">${esc(e.message)}</div></div>`; return; }
    const st = (x) => x.status === 'done' ? `<span class="pill" style="background:#DCFCE7;color:#166534">Ready</span>` : x.status === 'error' ? `<span class="pill" style="background:#FEE2E2;color:#991B1B">Could not run</span>` : `<span class="pill">${x.status === 'running' ? 'Checking' : 'Queued'}</span>`;
    app.innerHTML = `<div class="wrap" style="max-width:1000px;padding:28px 20px">
      <div class="ichero"><div class="icbrand light"><b>ACRI</b><i></i><span>INTEGRITY</span></div><h1>Check a document</h1><p>For editors and editorial board members: check any Word, PDF or PowerPoint file with the <b>ACRI Plagiarism Report</b> and the <b>ACRI AI Check</b>. You get a receipt by email at once, and the reports when they are ready, usually within 20 minutes.</p></div>
      <form id="icf" class="panel" style="margin-top:18px"><div class="row2"><div class="f"><label>File</label><input type="file" name="file" class="inp" accept=".docx,.doc,.odt,.rtf,.txt,.pdf,.pptx,.ppt,.odp" required><small class="meta">Word, PDF, PowerPoint, OpenDocument, RTF or text · up to 20 MB</small></div>
        <div class="f"><label>Title</label><input name="title" class="inp" placeholder="Shown on the receipt and the reports"></div></div>
        <div class="f"><label>Purpose <small>(optional)</small></label><input name="purpose" class="inp" placeholder="e.g. a chapter I am reviewing, slides for a conference"></div>
        <div style="display:flex;gap:18px;flex-wrap:wrap;margin:6px 0 4px"><label class="chk"><input type="checkbox" name="plag" checked> <span>ACRI Plagiarism Report</span></label><label class="chk"><input type="checkbox" name="ai" checked> <span>ACRI AI Check</span></label><label class="chk"><input type="checkbox" name="idx"> <span>Keep it in the ACRI index (later documents are compared with it)</span></label></div>
        <p class="meta" style="margin:4px 0 12px">The uploaded file is deleted 30 days after the check; the receipt and reports are kept. <b>If you choose to keep it in the ACRI index, it stays there permanently: once added, a document cannot be removed from the ACRI index.</b> Please only upload documents you are entitled to check.</p>
        <button class="btn btn-primary">Submit for checking</button></form>
      <div class="panel" style="margin-top:18px"><h3 style="margin-top:0">${q.all ? 'All document checks' : 'My document checks'}</h3>${isOffice() ? `<p class="meta"><a href="#/integrity${q.all ? '' : '?all=1'}">${q.all ? 'Show only mine' : 'Show everyone\'s (office)'}</a></p>` : ''}
        ${my.items.length ? `<table class="list"><thead><tr><th>Receipt</th><th>Document</th><th>Submitted</th><th>Result</th><th></th></tr></thead><tbody>${my.items.map(x => `<tr><td style="white-space:nowrap"><b>${esc(x.id)}</b></td><td>${esc(x.title)}<div class="meta">${esc(x.file)} · ${x.words} words${x.name ? ' · ' + esc(x.name) : ''}</div></td><td class="meta" style="white-space:nowrap">${fmtT(x.submittedAt)}</td><td>${st(x)}${x.score !== undefined && x.status === 'done' ? `<div class="meta">${x.score}% similarity${x.aiLevel ? ' · AI: ' + ({ red: 'signals', amber: 'worth a look', none: 'no signals' }[x.aiLevel]) : ''}</div>` : ''}${x.error ? `<div class="meta">${esc(x.error)}</div>` : ''}</td>
          <td style="white-space:nowrap"><button class="mini" data-dd="${esc(x.id)}" data-k="receipt">Receipt</button>${x.plag ? ` <button class="mini" data-dd="${esc(x.id)}" data-k="plag">Plagiarism</button>` : ''}${x.ai ? ` <button class="mini" data-dd="${esc(x.id)}" data-k="ai">AI Check</button>` : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="meta">No documents checked yet.</p>'}</div></div>`;
    $$('[data-dd]').forEach(b => b.onclick = () => run(b, async () => { const f = await api('integrity.docFile', { id: b.dataset.dd, kind: b.dataset.k }); download(f.name, f.mime, f.data); }));
    $('#icf').onsubmit = (e) => { e.preventDefault(); const F = e.target, file = F.file.files[0]; run(e.submitter, async () => {
      if (!file) throw new Error('Choose a file.'); if (file.size > 20 * 1024 * 1024) throw new Error('Files up to 20 MB.');
      if (F.idx.checked && !confirm('Keep this document in the ACRI index permanently?\n\nOnce added, it cannot be removed from the ACRI index.')) return;
      e.submitter.textContent = 'Uploading and reading the file…';
      const r = await api('integrity.submitDoc', { name: file.name, mime: file.type, data: await fileToB64(file), title: F.title.value, purpose: F.purpose.value, checks: ['plag', 'ai'].filter(k => F[k].checked), addToIndex: F.idx.checked });
      download(r.receipt.name, r.receipt.mime, r.receipt.data); toast(r.message); vIntegrity(q); }); };
  }
  /** Manuscript page: send its files securely, and see what was sent. Silent for anyone without editorial access. */
  async function sefPanel(s) {
    const box = $('#sefp'); if (!box) return;
    let r; try { r = await api('sef.list', { subId: s.id }); } catch (e) { return; }
    const files = (s.files || []).map(f => ({ id: f.id, name: f.name, label: 'v' + f.version + ' · ' + (KIND[f.kind] || f.kind) + ' · ' + f.name }));
    box.innerHTML = `<div class="panel"><h3>Send securely</h3><p class="meta" style="margin-top:-6px">Encrypted delivery through ACRI SEF, with expiry, withdrawal and a record of who opened it.</p>${r.configured ? `<button class="btn btn-ghost" id="sefgo">Send files securely…</button>` : '<p class="meta">SEF is not set up yet (Admin → Settings → Secure file sending).</p>'}<div id="sefl" style="margin-top:8px"></div></div>`;
    const refresh = async () => sefList($('#sefl'), (await api('sef.list', { subId: s.id })).items, refresh);
    sefList($('#sefl'), r.items, refresh);
    $('#sefgo')?.addEventListener('click', () => sefDialog({ subId: s.id, files, subject: s.id + ' · ' + String(s.title || '').slice(0, 120), office: S.user.roles && (S.user.roles.admin || (S.user.roles.controller || []).length), onSent: refresh }));
  }
  /** Admin → Send securely: the office sends any document or file, checks the connection, and sees everything sent. */
  async function tSef(box) {
    const r = await api('sef.list');
    box.innerHTML = `<div class="msg info">Send any file securely through <b>ACRI SEF</b>: manuscripts, letters, certificates and decisions (by reference number), or files from your computer. Everything is encrypted in your browser; SEF emails each recipient a personal link that expires. Editors can also send a manuscript's files from its page.</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">${r.configured ? '<button class="btn btn-primary" id="sefnew">Send securely…</button>' : ''}<button class="btn btn-ghost" id="sefping">Check the connection</button><span id="sefpo" class="meta" style="align-self:center"></span></div>
      ${r.configured ? '' : '<div class="msg err">Add the SEF API key in Admin → Settings → Secure file sending (SEF). ACRI SEF issues it once, through a confidential SEF message.</div>'}
      <div class="panel" style="border:1px solid var(--line)"><h3 style="margin-top:0">Sent from AES</h3><div id="sefl"></div></div>`;
    const refresh = async () => sefList($('#sefl', box), (await api('sef.list')).items, refresh);
    sefList($('#sefl', box), r.items, refresh);
    $('#sefnew')?.addEventListener('click', () => sefDialog({ office: true, onSent: refresh }));
    $('#sefping').onclick = (e) => run(e.target, async () => { const x = await api('sef.ping'), o = x.sef || {}; $('#sefpo').textContent = `Connected as ${o.organisation && (o.organisation.name || o.organisation) || 'ACRI Journals'} · scopes: ${(o.scopes || []).join(', ') || 'messages'}${o.rateLimit ? ' · ' + o.rateLimit + ' calls/hour' : ''}`; });
  }

  // ================================================================ Applications to join an editorial team
  async function tApps(box, q) {
    const r = await api('join.list', { journal: q.j || '', role: q.role || '', status: q.status || '' });
    const sel = (n, v, o) => `<select data-af="${n}" class="inp" style="width:auto">${o.map(([k, l]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    const SP = { new: ['draft', 'New'], shortlisted: ['proof', 'Shortlisted'], accepted: ['published', 'Accepted'], declined: ['rejected', 'Declined'], withdrawn: ['withdrawn', 'Withdrawn'] };
    box.innerHTML = `<div class="msg info">People apply on each journal's <b>Join the editorial team</b> page. Accepting a <b>board member</b> or <b>Editorial Fellow</b> sends them the normal appointment and agreement; accepting a <b>reviewer</b> adds them to the journal's reviewer pool, which editors see when they invite reviewers. Applications not accepted are deleted with their CV after 12 months.</div>
      <div class="panel" style="border:1px solid var(--line)"><h3 style="margin-top:0">Invite someone</h3><p class="meta" style="margin-top:-6px">Only a name and email are needed. They receive a personal link that opens the Join form with their details filled in. Invitations work even when a position is closed or private.</p>
        <form id="ivf"><div class="row3"><div class="f"><label>Journal</label><select name="journal" class="inp">${r.settings.map(x => `<option value="${x.slug}" ${q.j === x.slug ? 'selected' : ''}>${esc(x.code)}</option>`).join('')}</select></div><div class="f"><label>Position</label><select name="role" class="inp">${Object.entries(r.roles).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></div><div class="f"><label>Signed by</label><select name="signer" class="inp">${r.signers.eic ? '<option value="eic">The Editor-in-Chief</option>' : ''}<option value="office">The Editorial Office</option>${r.signers.president ? '<option value="president">The President of ACRI</option>' : ''}</select></div></div>
        <div class="row3"><div class="f"><label>Name *</label><input name="name" class="inp" placeholder="Dr Asha Mehta" required></div><div class="f"><label>Email *</label><input name="email" type="email" class="inp" required></div><div class="f"><label>Link works for</label><select name="days" class="inp">${[[14, '14 days'], [30, '30 days'], [60, '60 days']].map(([d, l]) => `<option value="${d}" ${d === 30 ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
        <div class="f"><label>Personal message <small>(optional, added to the invitation)</small></label><textarea name="message" rows="3" class="inp" placeholder="We very much admire your work on…"></textarea></div>
        <label class="chk"><input type="checkbox" name="auto"> <span>Appoint as soon as they reply (board and fellows receive the appointment and agreement to sign at once; reviewers join the pool). Leave unticked to look at their details first.</span></label>
        <button class="btn btn-primary" style="margin-top:8px">Send invitation</button></form></div>
      <details class="panel" style="border:1px solid var(--line)"><summary><b>Positions: on the website, private link only, or closed</b></summary>
        <p class="meta" style="margin-top:8px"><b>On the website:</b> listed on the journal's Join page. <b>Private link only:</b> hidden from the website, but anyone you give the journal's private link to can apply. <b>Closed:</b> no applications (invitations still work).</p>
        <table class="list"><thead><tr><th>Journal</th>${Object.values(r.roles).map(l => `<th>${esc(l)}</th>`).join('')}<th>Private link</th><th></th></tr></thead><tbody>${r.settings.map(x => `<tr><td><b>${esc(x.code)}</b> <a class="meta" href="/journals/${x.slug}/join/" target="_blank">page ↗</a></td>${Object.keys(r.roles).map(k => `<td><select class="inp" data-m="${k}" style="min-width:150px">${Object.entries(r.modes).map(([m, l]) => `<option value="${m}" ${x.modes[k] === m ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></td>`).join('')}<td style="white-space:nowrap"><button class="mini" data-cp="${esc(x.link)}">Copy link</button> <button class="mini" data-rg="${x.slug}" title="Make a new link; the old one stops working">New link</button></td><td><button class="mini" data-jsave="${x.slug}">Save</button></td></tr>`).join('')}</tbody></table></details>
      ${r.invites.length ? `<details class="panel" style="border:1px solid var(--line)"><summary><b>Invitations</b> <span class="meta">(${r.invites.filter(v => v.status === 'sent').length} waiting for a reply)</span></summary><table class="list" style="margin-top:8px"><thead><tr><th>Invited</th><th>Position</th><th>Signed by</th><th>Status</th><th></th></tr></thead><tbody>${r.invites.map(v => `<tr><td><b>${esc(v.name)}</b><div class="meta">${esc(v.email)} · ${esc(String(v.journal).toUpperCase())} · ${fmt(v.created)}</div></td><td>${esc(v.roleLabel)}${v.auto ? ' <span class="meta">(auto-appoint)</span>' : ''}</td><td class="meta">${esc(v.signer)}</td><td>${st(...({ sent: ['draft', 'Waiting'], applied: ['published', 'Replied'], cancelled: ['withdrawn', 'Cancelled'], expired: ['rejected', 'Expired'] }[v.status] || ['draft', v.status]))}</td><td style="white-space:nowrap">${v.status === 'sent' ? `<button class="mini" data-iv="resend" data-id="${v.id}">Resend</button> <button class="mini danger" data-iv="cancel" data-id="${v.id}">Cancel</button>` : v.appId ? `<button class="mini" data-ap="${v.appId}">Open</button>` : ''}</td></tr>`).join('')}</tbody></table></details>` : ''}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:14px 0">${sel('j', q.j || '', [['', 'All journals'], ...r.settings.map(s => [s.slug, s.code + (s.counts ? ' (' + s.counts + ' new)' : '')])])}${sel('role', q.role || '', [['', 'All positions'], ...Object.entries(r.roles)])}${sel('status', q.status || '', [['', 'To decide'], ['new', 'New'], ['shortlisted', 'Shortlisted'], ['accepted', 'Accepted'], ['declined', 'Declined']])}</div>
      <div id="apd"></div>
      ${r.items.length ? `<table class="list"><thead><tr><th>Applicant</th><th>Position</th><th>Journal</th><th>Status</th><th>Applied</th></tr></thead><tbody>${r.items.map(a => `<tr class="click" data-ap="${a.id}"><td><b>${esc(a.name)}</b><div class="meta">${esc(a.institution)}${a.minor ? ' · under 18' : ''}</div></td><td>${esc(a.roleLabel)}</td><td>${esc(String(a.journal).toUpperCase())}</td><td>${st(...(SP[a.status] || ['draft', a.status]))}</td><td class="meta">${fmt(a.created)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No applications here.</div>'}`;
    $$('[data-af]', box).forEach(s => s.onchange = () => { const f = {}; $$('[data-af]', box).forEach(x => f[x.dataset.af] = x.value); go(`admin/applications?j=${f.j}&role=${f.role}&status=${f.status}`); });
    $$('[data-jsave]', box).forEach(b => b.onclick = () => run(b, async () => { const tr = b.closest('tr'), modes = {}; $$('[data-m]', tr).forEach(c => modes[c.dataset.m] = c.value); const x = await api('join.settings', { journal: b.dataset.jsave, modes }); toast(x.message); }));
    $$('[data-cp]', box).forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.cp); toast('Private link copied. Anyone with it can apply for the "private link" positions.'); } catch { prompt('Copy the private link:', b.dataset.cp); } });
    $$('[data-rg]', box).forEach(b => b.onclick = () => run(b, async () => { if (!confirm('Make a new private link? The old link will stop working.')) return; const tr = b.closest('tr'), modes = {}; $$('[data-m]', tr).forEach(c => modes[c.dataset.m] = c.value); const x = await api('join.settings', { journal: b.dataset.rg, modes, regenerate: true }); toast(x.message); route(); }));
    $$('[data-iv]', box).forEach(b => b.onclick = () => run(b, async () => { if (b.dataset.iv === 'cancel' && !confirm('Cancel this invitation? The link stops working.')) return; const x = await api('join.inviteUpdate', { id: b.dataset.id, op: b.dataset.iv }); toast(x.message); route(); }));
    $('#ivf').onsubmit = (e) => { e.preventDefault(); const F = e.target.elements; run(e.submitter, async () => { if (F.auto.checked && !confirm('They will be appointed (or added to the reviewer pool) as soon as they reply, without you seeing their details first. Continue?')) return; const x = await api('join.invite', { journal: F.journal.value, role: F.role.value, name: F.name.value, email: F.email.value, signer: F.signer.value, message: F.message.value, days: F.days.value, auto: F.auto.checked }); toast(x.message); route(); }); };
    const show = async (id) => {
      const x = await api('join.get', { id }), a = x.app, d = a.details, decided = !['new', 'shortlisted'].includes(a.status);
      const kv = [['Email', a.email], ['Phone', d.phone], ['Institution', d.institution], ['Position', d.designation], ['Department', d.department], ['Highest degree', d.degree], ['Level of study', d.level], ['Country', d.country], ['Institutional email', d.instEmail], ['ORCID', d.orcid], ['Profile', d.profileUrl], ['Expertise', d.expertise], ['Experience (years)', d.experience], ['Publications', d.publications], ['Heard about us', d.heard]].filter(z => z[1]);
      const today = aesDay(), end = (y) => { const e = new Date(); e.setFullYear(e.getFullYear() + y); e.setDate(e.getDate() - 1); return e.toISOString().slice(0, 10); };
      $('#apd').innerHTML = `<div class="panel" style="border:2px solid var(--navy);margin-bottom:16px"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><div><span class="kicker">${esc(a.roleLabel)} · ${esc(String(a.journal).toUpperCase())} · ${esc(a.id)}</span><div style="font:600 24px var(--serif);margin:4px 0">${esc(a.name)}</div></div><button class="mini" id="apx">Close</button></div>
        ${d.invitedBy ? `<div class="msg ok">Invited by ${esc(d.invitedBy)}.</div>` : ''}${x.existing ? `<div class="msg info">Already has an account${x.existing.roles.length ? ': ' + esc(x.existing.roles.join(', ')) : ''}${x.existing.reviewer ? ' · in the reviewer pool' : ''}.</div>` : ''}
        ${d.minor ? `<div class="msg err" style="background:#FFF7E6;color:#7A5A00;border-color:#F0D58C"><b>Under 18.</b> Parent/guardian: ${esc(d.guardianName || '')} &lt;${esc(d.guardianEmail || '')}&gt;. School contact: ${esc(d.schoolContact || '')} &lt;${esc(d.schoolContactEmail || '')}&gt;. Get written consent from both before accepting.</div>` : ''}
        <dl class="kv">${kv.map(([k, v]) => `<dt>${k}</dt><dd>${/^https?:/.test(v) ? `<a href="${esc(v)}" target="_blank" rel="noopener">${esc(v)}</a>` : esc(v)}</dd>`).join('')}</dl>
        <div class="meta" style="margin-top:10px">Why they want to join</div><p style="white-space:pre-wrap;margin-top:4px">${esc(d.statement || '')}</p>
        ${a.hasCv ? '<p><button class="btn btn-ghost" id="apcv">⤓ CV (PDF)</button></p>' : ''}
        ${decided ? `<p class="meta">${esc(a.status)} by ${esc(a.handledBy)} on ${fmt(a.updated)}</p>` : `<div style="border-top:1px solid var(--line);margin-top:12px;padding-top:12px">
          ${a.role === 'reviewer' ? '' : `<div class="row3"><div class="f"><label>Term starts</label><input id="aps" type="date" class="inp" value="${today}"></div><div class="f"><label>Term ends</label><input id="ape" type="date" class="inp" value="${end(a.role === 'fellow' ? 1 : 2)}"></div></div>`}
          ${d.minor ? `<label class="chk"><input type="checkbox" id="apc"> <span>I have the written consent of the parent or guardian <b>and</b> of the school, and will keep it on file.</span></label>` : ''}
          ${x.canAppoint ? '' : '<p class="meta">Only the Editor-in-Chief, the Controller of Journals or the admin can make the appointment. You can shortlist.</p>'}
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">${x.canAppoint ? `<button class="btn btn-primary" id="apa">${a.role === 'reviewer' ? 'Accept: add to reviewer pool' : 'Accept: send appointment'}</button>` : ''}${a.status === 'new' ? '<button class="btn btn-ghost" id="apsh">Shortlist</button>' : ''}<button class="btn btn-ghost" id="apdc">Decline…</button></div></div>`}</div>`;
      $('#apd').scrollIntoView({ behavior: 'smooth', block: 'start' });
      $('#apx').onclick = () => $('#apd').innerHTML = '';
      $('#apcv')?.addEventListener('click', (e) => run(e.target, async () => { const f = await api('join.cv', { id }); download(f.name, f.mime, f.data); }));
      $('#apsh')?.addEventListener('click', (e) => run(e.target, async () => { const y = await api('join.update', { id, status: 'shortlisted' }); toast(y.message); route(); }));
      $('#apdc')?.addEventListener('click', (e) => run(e.target, async () => { const m = prompt('Decline this application. Optional personal message for the applicant (a polite standard email is sent either way):', ''); if (m === null) return; const y = await api('join.update', { id, status: 'declined', message: m }); toast(y.message); route(); }));
      $('#apa')?.addEventListener('click', (e) => run(e.target, async () => { if (!confirm(a.role === 'reviewer' ? 'Add ' + a.name + ' to the reviewer pool and email them?' : 'Send ' + a.name + ' the appointment and agreement?')) return; const y = await api('join.accept', { id, start: $('#aps')?.value, end: $('#ape')?.value, consent: !!$('#apc')?.checked }); toast(y.message); route(); }));
    };
    $$('[data-ap]', box).forEach(t => t.onclick = () => run(t, () => show(t.dataset.ap)));
    if (q.id) show(q.id).catch(e => toast(e.message, true));
  }

  // ================================================================ Editorial Fellows
  const FV = { yes: 'Yes', no: 'No', unsure: 'Not sure' };
  /** Editors: the fellows panel on the manuscript page (assign, read their notes). Silent for everyone else. */
  async function fellowPanel(id) {
    const box = $('#fellowp'); if (!box) return;
    let r; try { r = await api('fellow.forSub', { id }); } catch (e) { return; }
    const pill = (t) => t.status === 'submitted' ? st('accepted', 'notes sent') : t.status === 'declined' ? st('rejected', 'stepped aside') : st('draft', 'working');
    const notes = (t) => t.status !== 'submitted' ? (t.status === 'declined' ? `<div class="meta">${esc(t.reason)}</div>` : '') : `<details style="margin-top:6px"><summary class="meta">Read the notes</summary>
      <ul style="padding-left:18px;margin:8px 0">${r.checks.map(([k, l]) => `<li><b>${esc(FV[t.checklist[k]] || '—')}</b> · ${esc(l)}</li>`).join('')}</ul>
      <div class="meta">Summary</div><p style="white-space:pre-wrap;margin:2px 0 8px">${esc(t.summary)}</p>${t.notes ? `<div class="meta">Notes</div><p style="white-space:pre-wrap;margin:2px 0 8px">${esc(t.notes)}</p>` : ''}
      ${t.reviewers.length ? `<div class="meta">Suggested reviewers</div><ul style="padding-left:18px;margin:4px 0">${t.reviewers.map(v => `<li>${esc(v.name)}${v.email ? ` <a href="#" data-fr="${esc(v.email)}">${esc(v.email)}</a>` : ''}${v.expertise ? ` <span class="meta">· ${esc(v.expertise)}</span>` : ''}</li>`).join('')}</ul>` : ''}</details>`;
    box.innerHTML = `<div class="panel"><h3>Editorial Fellows</h3><p class="meta" style="margin-top:-6px">Students who assist the editors. They see only an anonymised copy and never take part in the decision.</p>
      ${r.tasks.map(t => `<div style="border-top:1px solid var(--line);padding:8px 0"><div style="display:flex;justify-content:space-between;gap:8px"><b>${esc(t.fellow)}</b>${pill(t)}</div>${notes(t)}${t.status === 'assigned' ? `<button class="mini" data-fx="${t.id}">Withdraw</button>` : ''}</div>`).join('')}
      ${r.eligible.length ? `<div style="border-top:1px solid var(--line);padding-top:8px"><select id="fsel" class="inp">${r.eligible.map(x => `<option value="${x.id}">${esc(x.name)}${x.affiliation ? ' · ' + esc(x.affiliation) : ''}</option>`).join('')}</select><textarea id="ftask" class="inp" rows="2" style="margin-top:6px" placeholder="What should they do? (default: complete the checklist, write a summary, suggest up to three reviewers)"></textarea><button class="btn btn-ghost" id="fass" style="margin-top:6px">Ask to assist</button></div>` : (r.tasks.length ? '' : '<p class="meta">This journal has no Editorial Fellows yet (Admin → Editorial team → role "Editorial Fellow").</p>')}</div>`;
    $('#fass')?.addEventListener('click', (e) => run(e.target, async () => { const x = await api('fellow.assign', { id, fellowId: $('#fsel').value, task: $('#ftask').value }); toast(x.message); fellowPanel(id); }));
    $$('[data-fx]', box).forEach(b => b.onclick = () => run(b, async () => { if (!confirm('Withdraw this task? The fellow loses access to the manuscript.')) return; await api('fellow.cancel', { taskId: b.dataset.fx }); fellowPanel(id); }));
    $$('[data-fr]', box).forEach(a => a.onclick = (e) => { e.preventDefault(); const f = $('#rvemail'); if (f) { f.value = a.dataset.fr; f.focus(); toast('Email copied into the invite form.'); } });
  }
  async function vFellowList() {
    const r = await api('fellow.list');
    const L = { assigned: ['draft', 'To do'], submitted: ['accepted', 'Sent to the editor'], declined: ['rejected', 'Stepped aside'] };
    app.innerHTML = `<div class="page-h"><span class="kicker">Editorial Fellow</span><h1 style="font:600 30px var(--serif);margin:6px 0 0">My fellowship tasks</h1></div>
      <div class="msg info">As an Editorial Fellow you assist the editors on the manuscripts they give you. You see an anonymised copy only. Everything about a manuscript is <b>confidential</b>: never share, copy or discuss it, and never contact the authors. If you know or might know who wrote it, step aside from the task.</div>
      <div class="panel">${r.items.length ? `<table class="list"><thead><tr><th>Manuscript</th><th>Journal</th><th>Status</th><th>Given</th></tr></thead><tbody>${r.items.map(t => `<tr class="click" data-go="fellow/${t.id}"><td><div class="t">${esc(t.title)}</div><div class="meta">${esc(t.subId)}</div></td><td>${esc(String(t.journal).toUpperCase())}</td><td>${st(...(L[t.status] || ['draft', t.status]))}</td><td class="meta">${fmt(t.created)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No tasks yet. Your editor will send you manuscripts to work on.</div>'}</div>`;
    $$('[data-go]').forEach(t => t.onclick = () => go(t.dataset.go));
  }
  async function vFellowTask(taskId) {
    const r = await api('fellow.get', { taskId }), t = r.task, m = r.ms, open = t.status === 'assigned';
    const ab = m.abstract || '', absHtml = typeof ab === 'string' ? `<p style="white-space:pre-wrap">${esc(ab)}</p>` : (ab.sections || []).map(x => `<p>${x.heading ? `<b>${esc(x.heading)}</b> ` : ''}${esc(x.text)}</p>`).join('');
    const rv = (t.reviewers || []).concat([{}, {}, {}]).slice(0, 3);
    app.innerHTML = `<p><a href="#/fellow">← My fellowship tasks</a></p><div class="page-h"><span class="kicker">${esc(m.code)} · Editorial Fellow task · ${esc(m.stage)}</span><h1 style="font:600 28px/1.25 var(--serif);margin:6px 0 0">${esc(m.title)}</h1><p class="meta">${esc(m.id)} · ${esc(m.type || '')} · version ${esc(m.version)}</p></div>
      <div class="grid2" style="gap:20px;align-items:start;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr)"><div>
        <div class="panel"><h3 style="margin-top:0">From ${esc(t.assignedBy)}</h3><p style="white-space:pre-wrap">${esc(t.task)}</p></div>
        <div class="panel"><h3 style="margin-top:0">Abstract</h3>${absHtml}${(m.keywords || []).length ? `<p class="meta">Keywords: ${m.keywords.map(esc).join(', ')}</p>` : ''}</div>
        <div class="panel"><h3 style="margin-top:0">Files (anonymised)</h3>${m.files.length ? m.files.map(f => `<div class="file" style="display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-top:1px solid var(--line)"><span>${esc(f.kindLabel)} · ${esc(f.name)}</span><span><button class="mini" data-ff="${f.id}" data-pdf="1">PDF</button> <button class="mini" data-ff="${f.id}">Original</button></span></div>`).join('') : '<p class="meta">No files.</p>'}</div>
      </div><div>
        <form id="ftf" class="panel"><h3 style="margin-top:0">Your notes for the editor</h3>${open ? '' : `<div class="msg ${t.status === 'submitted' ? 'ok' : 'info'}">${t.status === 'submitted' ? 'Sent to the editor on ' + fmt(t.submittedAt) + '. Thank you!' : 'You stepped aside from this task.'}</div>`}
          ${r.checks.map(([k, l]) => `<div style="padding:8px 0;border-top:1px solid var(--line)"><div style="font-size:14px;margin-bottom:4px">${esc(l)}</div>${Object.entries(FV).map(([v, lb]) => `<label class="chk" style="display:inline-flex;margin-right:14px"><input type="radio" name="c_${k}" value="${v}" ${t.checklist[k] === v ? 'checked' : ''} ${open ? '' : 'disabled'}> ${lb}</label>`).join('')}</div>`).join('')}
          <div class="f"><label>Summary <small>(what the paper studies, how, and what it finds, in your own words)</small></label><textarea name="summary" rows="5" class="inp" ${open ? '' : 'disabled'}>${esc(t.summary)}</textarea></div>
          <div class="f"><label>Notes for the editor <small>(anything they should look at)</small></label><textarea name="notes" rows="4" class="inp" ${open ? '' : 'disabled'}>${esc(t.notes)}</textarea></div>
          <div class="f"><label>Suggested reviewers <small>(experts with no link to the topic's authors)</small></label>${rv.map((x, i) => `<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px"><input class="inp" data-rn="${i}" placeholder="Name" value="${esc(x.name || '')}" ${open ? '' : 'disabled'}><input class="inp" data-re="${i}" type="email" placeholder="Email" value="${esc(x.email || '')}" ${open ? '' : 'disabled'}><input class="inp" data-rx="${i}" placeholder="Expertise" style="grid-column:1/-1" value="${esc(x.expertise || '')}" ${open ? '' : 'disabled'}></div>`).join('')}</div>
          ${open ? `<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-ghost" data-sv="0">Save</button><button class="btn btn-primary" data-sv="1">Send to the editor</button><span style="flex:1"></span><button type="button" class="btn btn-ghost" id="fdec">Step aside (conflict)</button></div>` : ''}
        </form></div></div>`;
    $$('[data-ff]').forEach(b => b.onclick = () => run(b, async () => { const f = await api('fellow.file', { taskId, fileId: b.dataset.ff, pdf: !!b.dataset.pdf }); download(f.name, f.mime, f.data); }));
    const collect = () => { const F = $('#ftf').elements, checklist = {}; r.checks.forEach(([k]) => { const c = $(`[name=c_${k}]:checked`); if (c) checklist[k] = c.value; }); return { taskId, checklist, summary: F.summary.value, notes: F.notes.value, reviewers: [0, 1, 2].map(i => ({ name: $(`[data-rn="${i}"]`).value, email: $(`[data-re="${i}"]`).value, expertise: $(`[data-rx="${i}"]`).value })) }; };
    $$('[data-sv]').forEach(b => b.onclick = (e) => { e.preventDefault(); run(b, async () => { const sub = b.dataset.sv === '1'; if (sub && !confirm('Send your notes to the editor? You cannot change them afterwards.')) return; const x = await api('fellow.save', Object.assign(collect(), { submit: sub })); toast(x.message); if (sub) vFellowTask(taskId); }); });
    $('#fdec')?.addEventListener('click', (e) => run(e.target, async () => { const reason = prompt('Why are you stepping aside? (for example: I may know the authors). The editor will be told.'); if (!reason) return; const x = await api('fellow.decline', { taskId, reason }); toast(x.message); go('fellow'); }));
  }

  // ================================================================ AES 2.2: certificates, conferences, search insights
  const CK = { review: 'Peer review', publication: 'Publication', participation: 'Participation', presentation: 'Presentation' };
  // ---------- Certificates: drafts are made automatically; the office previews, corrects and issues them.
  async function tCerts(box, q, J) {
    const kind = q.kind || '', status = q.status === undefined ? 'draft' : q.status;
    const r = await api('certs.list', { kind, status });
    const sel = (name, val, opts) => `<select data-f="${name}" class="inp" style="width:auto">${opts.map(([k, l]) => `<option value="${k}" ${val === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    const chips = Object.entries(r.drafts).map(([k, n]) => `<a class="pill" href="#/admin/certificates?kind=${k}&status=draft" style="margin-right:6px">${esc(CK[k] || k)}: ${n} draft${n === 1 ? '' : 's'}</a>`).join('') || '<span class="meta">No drafts waiting.</span>';
    box.innerHTML = `<div class="msg info">Certificates are made as <b>drafts</b> automatically: <b>peer review</b> when a reviewer submits a report, <b>publication</b> for every author when an article is published, and <b>participation</b> / <b>presentation</b> after a conference. Nothing is sent until you click <b>Issue</b>: the certificate then gets its ACRIJ reference number, is saved as a PDF on the letterhead, can be checked at /verify/ and is emailed to the recipient.</div>
      <div style="margin:4px 0 14px">${chips}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px">${sel('kind', kind, [['', 'All kinds'], ...Object.entries(CK)])}${sel('status', status, [['draft', 'Drafts'], ['issued', 'Issued'], ['revoked', 'Revoked'], ['', 'All']])}
      <span style="flex:1"></span>${status === 'draft' ? '<button class="btn btn-primary" id="isel">Issue selected</button>' : ''}</div>
      <div id="cp"></div>
      ${r.items.length ? `<table class="list"><thead><tr>${status === 'draft' ? '<th><input type="checkbox" id="call"></th>' : ''}<th>Certificate</th><th>Recipient</th><th>For</th><th>Status</th><th></th></tr></thead><tbody>${r.items.map(c => `<tr>
        ${status === 'draft' ? `<td><input type="checkbox" data-c="${c.id}"></td>` : ''}<td><b>${esc(CK[c.kind])}</b><div class="meta">${esc(c.ref || 'made ' + fmt(c.created))}</div></td>
        <td>${esc(c.name)}<div class="meta">${esc(c.email || 'no email: download and send it yourself')}</div></td><td class="meta" style="max-width:320px">${esc(c.about)}</td>
        <td>${st(c.status === 'issued' ? 'published' : c.status === 'revoked' ? 'rejected' : 'draft', c.status === 'issued' ? 'Issued ' + fmt(c.issuedAt) : c.status)}</td>
        <td style="white-space:nowrap">${c.status === 'draft' ? `<button class="mini" data-pv="${c.id}">Preview</button> <button class="mini" data-ed="${c.id}">Edit</button> <button class="mini" data-is="${c.id}">Issue</button> <button class="mini danger" data-dx="${c.id}">Discard</button>`
          : `<button class="mini" data-pv="${c.id}">View</button> <button class="mini" data-dl="${c.id}">⤓ PDF</button>${c.status === 'issued' ? ` <button class="mini" data-rs="${c.id}">Resend</button> <button class="mini" data-reone="${c.id}" title="Make the PDF again with the current signatures (same reference)">Re-issue</button> <button class="mini" data-csef="${esc(c.ref)}" data-cto="${esc((c.name ? c.name + ' ' : '') + '<' + (c.email || '') + '>')}" data-csub="${esc(c.label + ' · ' + c.ref)}" title="Send through ACRI SEF (encrypted)">Send securely</button> <button class="mini danger" data-rv="${c.id}">Revoke</button>` : ''}`}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Nothing here.</div>'}
      <details class="panel" style="border:1px solid var(--line);margin-top:22px"><summary><b>Make publication certificates for an older article</b> <span class="meta">(back issues, or articles published before AES 2.2)</span></summary>
        <form id="mk" style="display:flex;gap:10px;align-items:end;flex-wrap:wrap;margin-top:12px"><div class="f"><label>Journal</label><select name="journal" class="inp">${J.map(j => `<option value="${j.slug}">${esc(j.code)}</option>`).join('')}</select></div><div class="f"><label>Article ID</label><input name="id" class="inp" placeholder="IJBMRS-2025-004"></div><button class="btn btn-ghost">Make drafts</button></form>
        <p class="meta">Certificates issued before AES 2.2 can still be downloaded: <a href="#/admin/letters?v=certs">older certificates</a>.</p></details>`;
    const byId = Object.fromEntries(r.items.map(c => [c.id, c]));
    $$('[data-f]', box).forEach(s => s.onchange = () => { const f = {}; $$('[data-f]', box).forEach(x => f[x.dataset.f] = x.value); go('admin/certificates?kind=' + f.kind + '&status=' + f.status); });
    $('#call')?.addEventListener('change', (e) => $$('[data-c]', box).forEach(x => x.checked = e.target.checked));
    const issue = (ids, btn) => run(btn, async () => { if (!confirm(`Issue ${ids.length} certificate${ids.length === 1 ? '' : 's'}? Each gets a reference number and is emailed to the recipient. This cannot be undone (only revoked).`)) return; for (let i = 0; i < ids.length; i += 10) { const x = await api('certs.issue', { ids: ids.slice(i, i + 10) }); toast(x.message); const bad = x.results.filter(y => !y.ok); if (bad.length) toast(bad.map(y => y.error).join(' · '), true); } route(); });
    $('#isel')?.addEventListener('click', (e) => { const ids = $$('[data-c]:checked', box).map(x => x.dataset.c); if (!ids.length) return toast('Tick the certificates to issue.', true); issue(ids, e.target); });
    const panel = (c, inner) => { $('#cp').innerHTML = `<div class="panel" style="border:2px solid var(--navy);margin-bottom:16px"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><b>${esc(CK[c.kind])} · ${esc(c.name)}</b><button class="mini" id="cpx">Close</button></div>${inner}</div>`; $('#cpx').onclick = () => $('#cp').innerHTML = ''; $('#cp').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    const preview = async (id) => {
      const c = byId[id], x = await api('certs.preview', { id });
      panel(c, `<iframe id="cpf" style="width:100%;height:640px;border:1px solid var(--line);border-radius:8px;margin:10px 0;background:#fff"></iframe><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-ghost" id="cpd">⤓ ${c.status === 'draft' ? 'Download preview (PDF)' : 'Download PDF'}</button>${c.status === 'draft' ? '<button class="btn btn-ghost" id="cpe">Edit name / email</button><button class="btn btn-primary" id="cpi">Issue and email</button>' : ''}</div>`);
      $('#cpf').srcdoc = x.html.replace('<style>', '<style>body{max-width:760px;margin:24px auto;padding:0 28px}');
      $('#cpd').onclick = (e) => run(e.target, async () => { const f = c.status === 'draft' ? await api('certs.preview', { id, pdf: true }) : await api('certs.file', { id }); download(f.name, f.mime, f.data); });
      $('#cpe')?.addEventListener('click', () => edit(id)); $('#cpi')?.addEventListener('click', (e) => issue([id], e.target));
    };
    const edit = (id) => {
      const c = byId[id];
      panel(c, `<form id="cef" class="grid2" style="gap:4px 14px;margin-top:10px"><div class="f"><label>Name as printed</label><input name="name" class="inp" value="${esc(c.name)}"></div><div class="f"><label>Email (the certificate is sent here)</label><input name="email" type="email" class="inp" value="${esc(c.email)}"></div>
        ${c.kind === 'review' ? '' : `<div class="f" style="grid-column:1/-1"><label>${c.kind === 'publication' ? 'Article title' : c.kind === 'presentation' ? 'Paper title' : 'Conference'}</label><input name="title" class="inp" value="${esc(c.title)}"></div>`}
        <div class="f" style="grid-column:1/-1"><label>Affiliation / institution (printed under the name; leave as is to keep)</label><input name="affiliation" class="inp" placeholder="Unchanged"></div>
        <div style="grid-column:1/-1;display:flex;gap:8px"><button class="btn btn-primary">Save</button><button type="button" class="btn btn-ghost" id="cep">Preview</button></div></form>`);
      $('#cef').onsubmit = (e) => { e.preventDefault(); const F = e.target.elements; run(e.submitter, async () => { const p = { id, name: F.name.value, email: F.email.value }; if (F.title) p.title = F.title.value; if (F.affiliation.value.trim()) p.affiliation = F.affiliation.value; await api('certs.update', p); toast('Saved.'); Object.assign(byId[id], p); preview(id); }); };
      $('#cep').onclick = () => preview(id);
    };
    $$('[data-pv]', box).forEach(b => b.onclick = () => run(b, () => preview(b.dataset.pv)));
    $$('[data-ed]', box).forEach(b => b.onclick = () => edit(b.dataset.ed));
    $$('[data-is]', box).forEach(b => b.onclick = () => issue([b.dataset.is], b));
    $$('[data-dx]', box).forEach(b => b.onclick = () => run(b, async () => { if (!confirm('Discard this draft?')) return; await api('certs.discard', { id: b.dataset.dx }); route(); }));
    $$('[data-dl]', box).forEach(b => b.onclick = () => run(b, async () => { const f = await api('certs.file', { id: b.dataset.dl }); download(f.name, f.mime, f.data); }));
    $$('[data-reone]', box).forEach(b => b.onclick = () => run(b, async () => { const mail = confirm('Re-issue this certificate with the current signatures (same reference number)?\n\nOK = re-issue and email it again · Cancel = re-issue only'); const r = await api('certs.reissue', { ids: [b.dataset.reone], email: mail }); toast(r.message); }));
    $$('[data-csef]', box).forEach(b => b.onclick = () => sefDialog({ office: true, refs: [b.dataset.csef], subject: b.dataset.csub, to: /<.+@.+>/.test(b.dataset.cto) ? b.dataset.cto : '' }));
    $$('[data-rs]', box).forEach(b => b.onclick = () => run(b, async () => { const e = prompt('Send to which email address?', byId[b.dataset.rs].email || ''); if (e === null) return; const x = await api('certs.resend', { id: b.dataset.rs, email: e }); toast(x.message); }));
    $$('[data-rv]', box).forEach(b => b.onclick = () => run(b, async () => { if (!confirm('Revoke this certificate? /verify/ will show it as revoked. Use this only if it was issued in error.')) return; const x = await api('certs.revoke', { id: b.dataset.rv }); toast(x.message); route(); }));
    $('#mk').onsubmit = (e) => { e.preventDefault(); const F = e.target.elements; run(e.submitter, async () => { const x = await api('certs.make', { journal: F.journal.value, articleId: F.id.value }); toast(x.message); go('admin/certificates?kind=publication&status=draft'); }); };
  }

  // ---------- Conferences (the office)
  const PH = { draft: ['draft', 'Draft'], upcoming: ['accepted', 'Upcoming'], live: ['published', 'Happening now'], ended: ['proof', 'Ended'], feedback: ['proof', 'Feedback open'], closing: ['proof', 'Deleting data'], archived: ['withdrawn', 'Archived'], cancelled: ['cancelled', 'Cancelled'], published: ['accepted', 'Published'] };
  const ph = (k) => st(...(PH[k] || ['draft', k]));
  async function tConfs(box, q) {
    if (q.edit) return confEdit(box, q.edit);
    if (q.id) return confDetail(box, q.id, q.v || 'regs');
    const r = await api('conf.list');
    box.innerHTML = `<div class="msg info">Host conferences on ACRI Journals: a public page with registration, a call for papers through the portal, and accepted papers forwarded to a journal for peer review. <b>Privacy by design:</b> 14 days after a conference ends, everyone registered is asked for feedback; 28 days after it ends, all registrations, attendance, papers and feedback are deleted automatically. Only the totals, the NPS score and the published papers remain.</div>
      <p><a class="btn btn-primary" href="#/admin/conferences?edit=new">+ New conference</a></p>
      ${r.items.length ? `<table class="list"><thead><tr><th>Conference</th><th>Dates</th><th>Status</th><th>Registered</th><th>Papers</th><th>NPS</th></tr></thead><tbody>${r.items.map(c => `<tr class="click" data-go="admin/conferences?id=${c.id}"><td><b>${esc(c.name)}</b><div class="meta">/conferences/${esc(c.slug)}/ · ${esc(c.city || '')}</div></td><td class="meta">${esc(fmt(c.start))}${c.end && c.end !== c.start ? ' – ' + esc(fmt(c.end)) : ''}</td><td>${ph(c.phase)}</td><td>${c.registered ?? '—'}</td><td>${c.papers ?? '—'}</td><td>${c.nps == null ? '—' : c.nps}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No conferences yet.</div>'}`;
    $$('[data-go]', box).forEach(t => t.onclick = () => go(t.dataset.go));
  }
  async function confEdit(box, id) {
    const L = await api('conf.list'), c = id === 'new' ? { status: 'draft', mode: 'in-person', fee: 'Free', details: {} } : (await api('conf.get', { id })).conf, d = c.details || {};
    const i = (n, l, v, t = 'text', extra = '') => `<div class="f"><label>${l}</label><input name="${n}" type="${t}" class="inp" value="${esc(v == null ? '' : v)}" ${extra}></div>`;
    const ds = (v) => String(v || '').slice(0, 10);
    box.innerHTML = `<p><a href="#/admin/conferences${id === 'new' ? '' : '?id=' + id}">← Back</a></p><form id="cf" class="grid2" style="gap:4px 18px">
      <div class="f" style="grid-column:1/-1"><label>Name *</label><input name="name" class="inp" value="${esc(c.name || '')}" placeholder="ACRI Research Conference 2027" required></div>
      ${i('short', 'Short name (used in the web address)', c.short, 'text', id === 'new' ? 'placeholder="ARC 2027"' : 'disabled')}${i('theme', 'Theme', c.theme)}
      <div class="f" style="grid-column:1/-1"><label>About the conference</label><textarea name="description" rows="5" class="inp">${esc(c.description || '')}</textarea><div class="meta">Blank line = new paragraph · "- " for bullets · **bold** · [link](https://…)</div></div>
      ${i('start', 'Starts *', ds(c.start), 'date', 'required')}${i('end', 'Ends', ds(c.end), 'date')}
      <div class="f"><label>Held</label><select name="mode" class="inp">${[['in-person', 'In person'], ['online', 'Online'], ['hybrid', 'In person and online']].map(([k, l]) => `<option value="${k}" ${c.mode === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>${i('venue', 'Venue', c.venue)}${i('city', 'City', c.city)}
      <div class="f"><label>Joining details for online participants <small>(emailed to registrants only, never shown on the website)</small></label><textarea name="onlineInfo" rows="2" class="inp">${esc(c.onlineInfo || '')}</textarea></div>
      ${i('regOpen', 'Registration opens', ds(c.regOpen), 'date')}${i('regClose', 'Registration closes (default: last day)', ds(c.regClose), 'date')}
      ${i('capacity', 'Places (0 = no limit; after that, a waiting list)', c.capacity || 0, 'number', 'min="0"')}${i('fee', 'Fee (shown on the page)', c.fee || 'Free')}
      ${i('categories', 'Registration categories (comma-separated)', (d.categories || []).join(', '), 'text', 'placeholder="Participant, Student, Faculty / researcher, Presenter"')}${i('contactEmail', 'Contact email', c.contactEmail, 'email')}
      <div class="f" style="grid-column:1/-1"><label class="chk"><input type="checkbox" name="papers" ${String(c.papers) === 'true' ? 'checked' : ''}> Accept papers (call for papers through the portal)</label></div>
      ${i('paperDeadline', 'Paper deadline', ds(c.paperDeadline), 'date')}${i('tracks', 'Tracks (comma-separated)', (d.tracks || []).join(', '))}
      <div class="f"><label>Journal for accepted papers</label><select name="journal" class="inp"><option value="">None</option>${L.journals.map(j => `<option value="${j.slug}" ${c.journal === j.slug ? 'selected' : ''}>${esc(j.code)}</option>`).join('')}</select></div><div></div>
      <div class="f" style="grid-column:1/-1"><label>Programme</label><textarea name="schedule" rows="5" class="inp" placeholder="**Day 1**\n- 10:00 Opening\n- 10:30 Keynote">${esc(d.schedule || '')}</textarea></div>
      <div class="f" style="grid-column:1/-1"><label>Speakers <small>(one per line: Name | role or institution)</small></label><textarea name="speakers" rows="3" class="inp">${esc((d.speakers || []).map(s => s.name + (s.role ? ' | ' + s.role : '')).join('\n'))}</textarea></div>
      <div class="f"><label>Status</label><select name="status" class="inp">${[['draft', 'Draft (private)'], ['published', 'Published (on the website, registration works)'], ['cancelled', 'Cancelled (registrants are told)']].map(([k, l]) => `<option value="${k}" ${c.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div style="grid-column:1/-1"><button class="btn btn-primary">Save</button></div></form>`;
    $('#cf').onsubmit = (e) => { e.preventDefault(); const F = e.target.elements, list = (v) => v.split(',').map(x => x.trim()).filter(Boolean); run(e.submitter, async () => {
      const conf = { id: id === 'new' ? '' : id, name: F.name.value, short: F.short.value, theme: F.theme.value, description: F.description.value, start: F.start.value, end: F.end.value || F.start.value, mode: F.mode.value, venue: F.venue.value, city: F.city.value, onlineInfo: F.onlineInfo.value, regOpen: F.regOpen.value, regClose: F.regClose.value, capacity: F.capacity.value, fee: F.fee.value, categories: list(F.categories.value), contactEmail: F.contactEmail.value, papers: F.papers.checked, paperDeadline: F.paperDeadline.value, tracks: list(F.tracks.value), journal: F.journal.value, schedule: F.schedule.value, speakers: F.speakers.value.split('\n').map(l => l.split('|')).filter(x => x[0].trim()).map(x => ({ name: x[0].trim(), role: (x[1] || '').trim() })), status: F.status.value };
      const r = await api('conf.save', { conf }); toast(r.message); go('admin/conferences?id=' + r.id); }); };
  }
  async function confDetail(box, id, v) {
    const r = await api('conf.get', { id }), c = r.conf, gone = !!c.purgedAt, s = c.stats || {};
    const tabs = [['regs', 'Registrations (' + r.regs.length + ')'], ['papers', 'Papers (' + r.papers.length + ')'], ['feedback', 'Feedback']];
    const head = `<p><a href="#/admin/conferences">← All conferences</a></p><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start"><div><h2 style="margin:0">${esc(c.name)}</h2><div class="meta">${esc(fmt(c.start))}${c.end !== c.start ? ' – ' + esc(fmt(c.end)) : ''} · ${esc([c.venue, c.city].filter(Boolean).join(', ') || 'Online')} · ${ph(r.phase)}</div></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">${gone ? '' : `<a class="btn btn-ghost" href="#/admin/conferences?edit=${id}">Edit</a><button class="btn btn-ghost" id="cx">⤓ Registrations (CSV)</button><button class="btn btn-ghost" id="cd">Make certificate drafts</button>`}${c.status !== 'draft' ? `<a class="btn btn-ghost" href="/conferences/${esc(c.slug)}/" target="_blank">Open page ↗</a>` : ''}</div></div>
      <div class="panel" style="border:1px solid var(--line);margin:14px 0;display:flex;gap:26px;flex-wrap:wrap"><div><div class="meta">Feedback request (automatic)</div><b>${esc(fmt(r.timeline.feedback))}</b>${c.feedbackSentAt ? ' <span class="pill ok">sent</span>' : ''}</div><div><div class="meta">All personal data deleted</div><b>${esc(fmt(r.timeline.deletion))}</b>${gone ? ' <span class="pill ok">done</span>' : ''}</div><div><div class="meta">Certificate drafts waiting</div><b>${r.certDrafts}</b> ${r.certDrafts ? '<a href="#/admin/certificates?status=draft">Issue →</a>' : ''}</div></div>`;
    if (gone) {
      box.innerHTML = head + `<div class="msg info">This conference is archived. As promised to participants, every registration, attendance record, paper and feedback answer was deleted on ${esc(fmt(c.purgedAt))}. What remains:</div><div class="grid3" style="gap:12px">${[['Registered', s.registered], ['Attended', s.attended], ['Papers', s.papers], ['Accepted', s.accepted], ['NPS', s.nps == null ? '—' : s.nps], ['Feedback responses', s.responses || 0]].map(([k, x]) => `<div class="panel" style="border:1px solid var(--line);margin:0"><div class="meta">${k}</div><div style="font:600 26px var(--serif)">${esc(x)}</div></div>`).join('')}</div>
        <h3>Papers published in the journal</h3>${r.published.length ? '<ul>' + r.published.map(p => `<li><a href="${esc(p.url)}" target="_blank">${esc(p.title)}</a> <span class="meta">${esc(p.id)}${p.doi ? ' · ' + esc(p.doi) : ''}</span></li>`).join('') + '</ul>' : '<p class="meta">None yet. Papers forwarded to the journal appear here when published.</p>'}`;
      return;
    }
    box.innerHTML = head + `<div class="tabs" style="margin:0 0 14px">${tabs.map(([k, l]) => `<button data-cv="${k}" class="${v === k ? 'on' : ''}">${l}</button>`).join('')}</div><div id="cvb"></div>`;
    $$('[data-cv]', box).forEach(b => b.onclick = () => go(`admin/conferences?id=${id}&v=${b.dataset.cv}`));
    $('#cx').onclick = (e) => run(e.target, async () => { const f = await api('conf.export', { id }); download(f.name, f.mime, f.data); });
    $('#cd').onclick = (e) => run(e.target, async () => { const x = await api('conf.drafts', { id }); toast(x.message); route(); });
    const B = $('#cvb');
    if (v === 'regs') {
      const act = r.regs.filter(x => x.status !== 'cancelled');
      B.innerHTML = r.regs.length ? `<div style="display:flex;gap:8px;margin-bottom:8px"><button class="mini" id="att1">Mark selected as present</button><button class="mini" id="att0">Mark selected as absent</button><span class="meta" style="align-self:center">${act.filter(x => x.attended).length} of ${act.length} marked present</span></div>
        <table class="list"><thead><tr><th><input type="checkbox" id="rall"></th><th>Name</th><th>Institution</th><th>Category</th><th>Status</th><th>Present</th><th></th></tr></thead><tbody>${r.regs.map(x => `<tr><td><input type="checkbox" data-r="${x.id}"></td><td><b>${esc(x.name)}</b><div class="meta">${esc(x.email)}${x.phone ? ' · ' + esc(x.phone) : ''} · ${esc(x.id)}</div></td><td>${esc(x.institution)}</td><td class="meta">${esc(x.category)}</td><td>${st(x.status === 'registered' ? 'accepted' : x.status === 'waitlist' ? 'proof' : 'cancelled', x.status)}</td><td>${x.attended ? '✓' : ''}</td><td>${x.status !== 'cancelled' ? `<button class="mini danger" data-rc="${x.id}">Cancel</button>` : ''}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No registrations yet.</div>';
      $('#rall')?.addEventListener('change', (e) => $$('[data-r]', B).forEach(x => x.checked = e.target.checked));
      [1, 0].forEach(a => $('#att' + a)?.addEventListener('click', (e) => run(e.target, async () => { const ids = $$('[data-r]:checked', B).map(x => x.dataset.r); if (!ids.length) return toast('Tick people first.', true); await api('conf.attend', { id, regIds: ids, attended: !!a }); route(); })));
      $$('[data-rc]', B).forEach(b => b.onclick = () => run(b, async () => { if (!confirm('Cancel this registration? Someone on the waiting list moves up.')) return; await api('conf.regCancel', { regId: b.dataset.rc }); route(); }));
    }
    if (v === 'papers') {
      B.innerHTML = r.papers.length ? r.papers.map(p => `<div class="panel" style="border:1px solid var(--line);margin-bottom:10px"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><div><b>${esc(p.title)}</b><div class="meta">${esc(p.id)} · ${esc((p.authors || []).map(a => a.name + (a.institution ? ' (' + a.institution + ')' : '')).join(', '))}${p.track ? ' · ' + esc(p.track) : ''}</div></div><div>${st(p.status === 'accepted' || p.status === 'forwarded' ? 'accepted' : p.status === 'rejected' ? 'rejected' : 'draft', p.status === 'forwarded' ? 'sent to journal' + (p.subStatus ? ': ' + p.subStatus : '') : p.status)}</div></div>
        <details style="margin:8px 0"><summary class="meta">Abstract</summary><p style="white-space:pre-wrap">${esc(p.abstract)}</p></details>
        <div style="display:flex;gap:6px;flex-wrap:wrap">${p.hasFile ? `<button class="mini" data-pf="${p.id}">⤓ Paper</button>` : ''}${p.status === 'submitted' || p.status === 'rejected' ? `<button class="mini" data-pa="${p.id}">Accept</button>` : ''}${p.status === 'submitted' || p.status === 'accepted' ? `<button class="mini danger" data-pr="${p.id}">Decline</button>` : ''}${p.status === 'accepted' ? `<button class="mini" data-pw="${p.id}">Send to ${esc(c.journal ? c.journal.toUpperCase() : 'journal')} →</button>` : ''}</div></div>`).join('') : `<div class="empty">No papers yet.${String(c.papers) === 'true' ? ' Authors submit from the portal: ' + esc(location.origin) + '/portal/#/conferences' : ' Turn on "Accept papers" in Edit.'}</div>`;
      $$('[data-pf]', B).forEach(b => b.onclick = () => run(b, async () => { const f = await api('conf.paperFile', { paperId: b.dataset.pf }); download(f.name, f.mime, f.data); }));
      const decide = (b, status) => run(b, async () => { const note = prompt(status === 'accepted' ? 'Note to the author (optional):' : 'Reason, sent to the author (optional):', ''); if (note === null) return; await api('conf.paperDecide', { paperId: b.dataset.pa || b.dataset.pr, status, note }); toast('Saved and the author was emailed.'); route(); });
      $$('[data-pa]', B).forEach(b => b.onclick = () => decide(b, 'accepted')); $$('[data-pr]', B).forEach(b => b.onclick = () => decide(b, 'rejected'));
      $$('[data-pw]', B).forEach(b => b.onclick = () => run(b, async () => { if (!confirm('Create a draft submission in the journal for the author to complete? It will go through the journal\'s normal peer review.')) return; const x = await api('conf.paperForward', { paperId: b.dataset.pw }); toast(x.message); route(); }));
    }
    if (v === 'feedback') {
      const f = r.feedback;
      B.innerHTML = `<div class="grid3" style="gap:12px;margin-bottom:14px">${[['NPS', f.nps == null ? '—' : f.nps], ['Responses', f.responses], ['Promoters / passives / detractors', f.responses ? `${f.promoters} / ${f.passives} / ${f.detractors}` : '—']].map(([k, x]) => `<div class="panel" style="border:1px solid var(--line);margin:0"><div class="meta">${k}</div><div style="font:600 26px var(--serif)">${esc(x)}</div></div>`).join('')}</div>
        <p class="meta">Net Promoter Score = % who scored 9–10 minus % who scored 0–6 (from −100 to +100). The request goes out automatically on ${esc(fmt(r.timeline.feedback))}; answers are deleted on ${esc(fmt(r.timeline.deletion))} and only the score is kept.</p>
        ${f.comments.filter(x => x.liked || x.improve).map(x => `<div class="panel" style="border:1px solid var(--line);margin-bottom:8px"><b>${esc(x.nps)}/10</b>${x.liked ? '<div><span class="meta">Liked:</span> ' + esc(x.liked) + '</div>' : ''}${x.improve ? '<div><span class="meta">Improve:</span> ' + esc(x.improve) + '</div>' : ''}</div>`).join('')}`;
    }
  }

  // ---------- Search insights (Admin, Controller, Strategist)
  async function tSearch(box, q) {
    const days = q.days || 28, r = await api('search.insights', { days, fresh: q.fresh ? 1 : 0 }), g = r.google, ss = r.siteSearch;
    const n = (x) => Number(x || 0).toLocaleString('en-IN');
    const chg = (a, b) => { if (!b) return ''; const p = Math.round((a - b) / b * 100); return `<span class="meta" style="color:${p >= 0 ? '#1F7A4D' : '#B42318'}">${p >= 0 ? '▲' : '▼'} ${Math.abs(p)}% vs previous ${days} days</span>`; };
    const card = (k, v, sub) => `<div class="panel" style="border:1px solid var(--line);margin:0"><div class="meta">${k}</div><div style="font:600 26px var(--serif)">${v}</div>${sub || ''}</div>`;
    const tbl = (rows, heads, f) => rows.length ? `<table class="list"><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(f).join('')}</tbody></table>` : '<p class="meta">No data yet.</p>';
    const path = (u) => String(u).replace(/^https?:\/\/[^/]+/, '') || '/';
    const spark = (pts) => { if (!pts.length) return ''; const W = 760, H = 90, mx = Math.max(1, ...pts.map(p => p.clicks)), step = W / Math.max(1, pts.length - 1); return `<svg viewBox="0 0 ${W} ${H + 18}" style="width:100%;max-width:${W}px;height:auto"><polyline fill="none" stroke="#0B2545" stroke-width="2" points="${pts.map((p, i) => (i * step).toFixed(1) + ',' + (H + 4 - p.clicks / mx * (H - 22)).toFixed(1)).join(' ')}"/><text x="0" y="${H + 14}" font-size="11" fill="#5E6875">${esc(pts[0].date)}</text><text x="${W}" y="${H + 14}" font-size="11" fill="#5E6875" text-anchor="end">${esc(pts[pts.length - 1].date)}</text><text x="0" y="11" font-size="11" fill="#5E6875">busiest day: ${mx} clicks</text></svg>`; };
    box.innerHTML = `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px"><b>Google Search</b> <span class="meta">${esc(r.site)}${r.range ? ' · ' + esc(r.range.start) + ' to ' + esc(r.range.end) : ''}</span><span style="flex:1"></span>${[7, 28, 90].map(d => `<a class="mini${Number(days) === d ? ' on' : ''}" href="#/admin/search?days=${d}">${d} days</a>`).join('')}<a class="mini" href="#/admin/search?days=${days}&fresh=1">Refresh</a></div>
      ${r.googleError ? `<div class="msg err">${esc(r.googleError)}</div><div class="panel" style="border:1px solid var(--line)"><b>Set up once (5 minutes)</b><ol><li>In <a href="https://search.google.com/search-console" target="_blank">Google Search Console</a>, add and verify the property for the website (a <i>Domain</i> property is best).</li><li>Settings → Users and permissions → Add user: the Google account that owns AES (the one that runs the Apps Script). "Restricted" is enough.</li><li>In the Apps Script editor: Project Settings → tick "Show appsscript.json", and make sure its <code>oauthScopes</code> include <code>https://www.googleapis.com/auth/webmasters.readonly</code>. Run <code>setup()</code> once and approve.</li><li>If the property is not <code>${esc(r.site)}</code>, set it in Admin → Settings → Search.</li></ol></div>`
        : `<div class="grid3" style="gap:12px;margin-bottom:14px">${card('Clicks from Google', n(g.totals.clicks), chg(g.totals.clicks, g.previous.clicks))}${card('Times shown in Google', n(g.totals.impressions), chg(g.totals.impressions, g.previous.impressions))}${card('Click rate · average position', g.totals.ctr + '% · ' + (g.totals.position ?? '—'))}</div>
        <div class="panel" style="border:1px solid var(--line)"><div class="meta">Clicks per day</div>${spark(g.daily)}</div>
        <h3>What people searched for</h3>${tbl(g.queries, ['Search', 'Clicks', 'Shown', 'Click rate', 'Position'], x => `<tr><td><b>${esc(x.keys[0])}</b></td><td>${x.clicks}</td><td>${x.impressions}</td><td>${x.ctr}%</td><td>${x.position}</td></tr>`)}
        <h3>Searched → landed on</h3>${tbl(g.landing, ['Search', 'Page they landed on', 'Clicks'], x => `<tr><td>${esc(x.keys[0])}</td><td><a href="${esc(x.keys[1])}" target="_blank">${esc(path(x.keys[1]))}</a></td><td>${x.clicks}</td></tr>`)}
        <h3>Pages people land on from Google</h3>${tbl(g.pages, ['Page', 'Clicks', 'Shown', 'Position'], x => `<tr><td><a href="${esc(x.keys[0])}" target="_blank">${esc(path(x.keys[0]))}</a></td><td>${x.clicks}</td><td>${x.impressions}</td><td>${x.position}</td></tr>`)}
        ${g.opportunities.length ? `<h3>Opportunities</h3><p class="meta">Searches where the site is often shown but rarely clicked, or sits just off Google's first page. Improving these pages' titles, descriptions or content usually brings the quickest gains.</p>${tbl(g.opportunities, ['Search', 'Shown', 'Click rate', 'Position'], x => `<tr><td><b>${esc(x.keys[0])}</b></td><td>${x.impressions}</td><td>${x.ctr}%</td><td>${x.position}</td></tr>`)}` : ''}
        <div class="grid2" style="gap:18px;margin-top:22px"><div><h3>Countries</h3>${tbl(g.countries, ['Country', 'Clicks'], x => `<tr><td>${esc(String(x.keys[0]).toUpperCase())}</td><td>${x.clicks}</td></tr>`)}</div><div><h3>Devices</h3>${tbl(g.devices, ['Device', 'Clicks'], x => `<tr><td>${esc(x.keys[0])}</td><td>${x.clicks}</td></tr>`)}</div></div>`}
      <h2 style="margin-top:30px">The website's own search box</h2><p class="meta">What visitors typed into the search on acriindia.org.in. Only the words and a count are kept (no visitor data); email addresses and phone numbers are never stored.</p>
      <div class="grid2" style="gap:18px"><div><h3>This month</h3>${tbl(ss.thisMonth, ['Search', 'Times'], x => `<tr><td>${esc(x.term)}</td><td>${x.count}</td></tr>`)}</div><div><h3>Found nothing</h3><p class="meta">Visitors searched for these and got no results: ideas for content, or words to add to keywords.</p>${tbl(ss.noResults, ['Search', 'Times'], x => `<tr><td>${esc(x.term)}</td><td>${x.count}</td></tr>`)}</div></div>
      <details style="margin-top:10px"><summary class="meta">Last month (${esc(ss.lastMonthName)})</summary>${tbl(ss.lastMonth, ['Search', 'Times'], x => `<tr><td>${esc(x.term)}</td><td>${x.count}</td></tr>`)}</details>`;
  }

  // ---------- Conference papers (any signed-in author)
  async function vConfPapers(q) {
    const r = await api('conf.open');
    const c = r.items.find(x => x.slug === q.c) || (r.items.length === 1 ? r.items[0] : null);
    const PS = { submitted: ['draft', 'Submitted'], accepted: ['accepted', 'Accepted'], rejected: ['rejected', 'Not accepted'], forwarded: ['published', 'Sent to the journal'] };
    app.innerHTML = `<div class="page-h"><span class="kicker">Conferences</span><h1 style="font:600 30px var(--serif);margin:6px 0 0">Conference papers</h1></div>
      ${r.mine.length ? `<div class="panel"><h3 style="margin-top:0">My papers</h3><table class="list"><thead><tr><th>Paper</th><th>Conference</th><th>Status</th></tr></thead><tbody>${r.mine.map(p => `<tr><td><b>${esc(p.title)}</b><div class="meta">${esc(p.id)} · ${fmt(p.created)}</div>${p.note ? `<div class="meta">${esc(p.note)}</div>` : ''}</td><td>${esc(p.conf)}</td><td>${st(...(PS[p.status] || ['draft', p.status]))}${p.subId ? ` <a href="#/submit?id=${esc(p.subId)}">Complete the journal submission →</a>` : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}
      <div class="panel">${!r.items.length ? '<div class="empty">No conference is accepting papers right now.</div>' : !c ? `<h3 style="margin-top:0">Choose a conference</h3>${r.items.map(x => `<p><a class="btn btn-ghost" href="#/conferences?c=${esc(x.slug)}">${esc(x.name)}</a> <span class="meta">${esc(x.when)}${x.deadline ? ' · papers by ' + esc(x.deadline) : ''}</span></p>`).join('')}`
        : `<h3 style="margin-top:0">Submit a paper to ${esc(c.name)}</h3><p class="meta">${esc(c.when)}${c.deadline ? ' · deadline ' + esc(c.deadline) : ''}${c.journal ? ` · Accepted papers may be invited to <b>${esc(c.journal)}</b>, where they go through the journal's peer review.` : ''}</p>
        <form id="cpf"><div class="f"><label>Title *</label><input name="title" class="inp" required></div>
        ${c.tracks.length ? `<div class="f"><label>Track</label><select name="track" class="inp">${c.tracks.map(t => `<option>${esc(t)}</option>`).join('')}</select></div>` : ''}
        <div class="f"><label>Abstract * <small>(at least 100 characters)</small></label><textarea name="abstract" rows="7" class="inp" required></textarea></div>
        <div class="f"><label>Authors <small>(the first author is the presenting author)</small></label><table class="list"><thead><tr><th>Name</th><th>Email</th><th>Institution</th></tr></thead><tbody id="cau">${[0, 1, 2].map(i => `<tr><td><input class="inp" data-k="name" value="${i ? '' : esc((S.user.given + ' ' + S.user.family).trim())}"></td><td><input class="inp" data-k="email" type="email" value="${i ? '' : esc(S.user.email)}"></td><td><input class="inp" data-k="institution" value="${i ? '' : esc(S.user.affiliation || '')}"></td></tr>`).join('')}</tbody></table></div>
        <div class="f"><label>Paper * <small>(Word .docx or PDF, up to 25 MB)</small></label><input type="file" name="file" accept=".docx,.pdf" class="inp" required></div>
        <button class="btn btn-primary">Submit paper</button></form>`}</div>`;
    $('#cpf')?.addEventListener('submit', (e) => { e.preventDefault(); const F = e.target.elements, f = F.file.files[0]; run(e.submitter, async () => {
      const authors = $$('#cau tr').map(tr => ({ name: $('[data-k=name]', tr).value, email: $('[data-k=email]', tr).value, institution: $('[data-k=institution]', tr).value })).filter(a => a.name.trim());
      const x = await api('conf.paperSubmit', { slug: c.slug, title: F.title.value, abstract: F.abstract.value, track: F.track ? F.track.value : '', authors, file: { name: f.name, mime: f.type, data: await fileToB64(f) } });
      toast(x.message); go('conferences'); }); });
  }

  // ================================================================ JSAM portal (/jsam/)
  const JLV = { good: 'In good standing', notice: 'Notice of concern', under_review: 'Under review', paused: 'Submissions paused', suspended: 'Suspended', delisted: 'Delisted' };
  const jlv = (k) => st(({ good: 'published', notice: 'proof', under_review: 'under_review', paused: 'revision', suspended: 'rejected', delisted: 'rejected' })[k] || 'draft', JLV[k] || k);
  function jsamShell(inner) { app.innerHTML = `<div class="jsamwrap">${inner}</div>`; }
  function vJsamLogin(q) {
    if (S.token) return go(q.next || '');
    authShell('Sign in to JSAM', 'JSAM, the Journal Standards, Admissions and Monitoring Committee of ACRI Journals. For the JSAM Administrator and JSAM members only. This sign-in is separate from the ACRI Journals portal.',
      `<form id="f"><div class="f"><label>Email</label><input name="email" type="email" autocomplete="email" required></div><div class="f"><label>Password</label><input name="password" type="password" autocomplete="current-password" required></div><button class="btn btn-primary" style="width:100%;justify-content:center">Sign in to JSAM</button><div class="links"><a href="/portal/#/forgot">Forgot password?</a><a href="/policies/jsam/" target="_blank">About JSAM</a></div></form>`);
    $('#f').onsubmit = (e) => { e.preventDefault(); run(e.submitter, async () => { const r = await api('auth.login', { email: e.target.email.value, password: e.target.password.value, scope: 'jsam' }); setSession(r.token, r.user); go(q.next || ''); }).catch(er => showMsg(er.message)); };
  }
  async function vJsam() {
    app.innerHTML = '<div class="loading">Loading JSAM…</div>';
    const d = await api('jsam.dash'); S.jsam = d;
    const admin = d.role === 'admin';
    const caseRow = (c) => `<tr class="click" data-go="case/${esc(c.id)}"><td><div class="t">${esc(c.title)}</div><div class="meta">${esc(c.ref)} · ${c.kind === 'admission' ? 'Admission' : 'Monitoring'}${c.code ? ' · ' + esc(c.code) : ''}</div></td><td>${st(c.status === 'open' ? 'under_review' : c.status === 'admitted' ? 'published' : c.status === 'declined' ? 'rejected' : 'draft', c.status)}</td><td class="meta">${fmt(c.updated)}</td><td>${c.votes}${c.myVote ? ' <span class="meta">(you)</span>' : ''}</td></tr>`;
    const open = d.cases.filter(c => c.status === 'open'), closed = d.cases.filter(c => c.status !== 'open');
    app.innerHTML = `<div class="page-h" style="display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap"><div><span class="kicker">ACRI Journals · ${admin ? 'JSAM Administrator' : 'JSAM member'}</span><h1 style="font:600 30px var(--serif);margin:6px 0 0">JSAM</h1><p class="meta" style="margin:4px 0 0">Journal Standards, Admissions and Monitoring Committee</p></div>${admin ? '<div style="display:flex;gap:8px"><a class="btn btn-ghost" href="#/members">Members</a><a class="btn btn-primary" href="#/open">Open a case</a></div>' : ''}</div>
      <div class="msg info">${admin ? 'You are the JSAM Administrator: <b>only you can take JSAM actions</b>. Members comment and recommend. ' : 'As a member you can read cases, comment and give a recommendation. Only the JSAM Administrator takes actions. You do not see cases about journals you serve on. '}JSAM membership and discussions are confidential. Letters are signed by the Controller of Journals and the President of ACRI and emailed from <b>${esc(d.email)}</b>.</div>
      ${admin && d.apps?.length ? `<div class="msg err">Hosting applications without an admission case: ${d.apps.map(a => esc(a.journalName + ' (' + a.institution + ')')).join('; ')}. Open an admission case for each.</div>` : ''}
      <div class="panel"><h2>Open cases</h2>${open.length ? `<table class="list"><thead><tr><th>Case</th><th>Status</th><th>Updated</th><th>Recommendations</th></tr></thead><tbody>${open.map(caseRow).join('')}</tbody></table>` : '<div class="empty">No open cases.</div>'}</div>
      <div class="panel"><h2>Journals</h2><table class="list"><thead><tr><th>Journal</th><th>Standing</th><th>Since</th></tr></thead><tbody>${d.journals.map(j => `<tr><td><b>${esc(j.code)}</b> ${j.hosted ? '<span class="meta">hosted</span>' : ''}<div class="meta">${esc(j.name)}</div></td><td>${jlv(j.status)}</td><td class="meta">${esc(j.since || '')}</td></tr>`).join('')}</tbody></table></div>
      ${closed.length ? `<div class="panel"><h2>Closed cases</h2><table class="list"><thead><tr><th>Case</th><th>Status</th><th>Updated</th><th>Recommendations</th></tr></thead><tbody>${closed.map(caseRow).join('')}</tbody></table></div>` : ''}`;
    $$('[data-go]').forEach(t => t.onclick = () => go(t.dataset.go));
  }
  async function vJsamOpen() {
    const d = S.jsam || await api('jsam.dash');
    if (d.role !== 'admin') return go('');
    app.innerHTML = `<div class="crumbs"><a href="#/">JSAM</a> › Open a case</div><div class="panel" style="max-width:780px"><h1 style="font:600 26px var(--serif);margin:0 0 12px">Open a case</h1><form id="jo">
      <div class="f"><label>Kind</label><select name="kind" class="inp"><option value="monitoring">Monitoring: a concern about an existing journal</option><option value="admission">Admission: a new journal (hosted, or a new ACRI journal)</option></select></div>
      <div class="f" id="jof"><label>Journal</label><select name="journal" class="inp">${d.journals.map(j => `<option value="${esc(j.slug)}">${esc(j.code)}: ${esc(j.name)}</option>`).join('')}</select></div>
      <div class="f" id="joa" hidden><label>Hosting application (optional)</label><select name="appId" class="inp"><option value="">None: a proposal by ACRI Journals</option>${(d.apps || []).map(a => `<option value="${esc(a.id)}">${esc(a.journalName)} · ${esc(a.institution)}</option>`).join('')}</select></div>
      <div class="f"><label>Title</label><input name="title" class="inp" placeholder="e.g. Peer review not documented in recent issue"></div>
      <div class="f"><label>Summary <small>(the concern or the proposal, and the evidence)</small></label><textarea name="summary" rows="7"></textarea></div>
      <button class="btn btn-primary">Open case and notify members</button></form></div>`;
    const F = $('#jo').elements;
    F.kind.onchange = () => { $('#jof').hidden = F.kind.value !== 'monitoring'; $('#joa').hidden = F.kind.value !== 'admission'; };
    $('#jo').onsubmit = (e) => { e.preventDefault(); run(e.submitter, async () => { const r = await api('jsam.open', { kind: F.kind.value, journal: F.journal.value, appId: F.appId.value, title: F.title.value, summary: F.summary.value }); toast('Case ' + r.ref + ' opened.'); go('case/' + r.id); }); };
  }
  async function vJsamCase(id) {
    app.innerHTML = '<div class="loading">Loading case…</div>';
    const { c, recs } = await api('jsam.get', { id });
    const votes = Object.values(c.votes || {}), tally = {}; votes.forEach(v => tally[v.rec] = (tally[v.rec] || 0) + 1);
    const a = c.app;
    const appHtml = a ? `<dl class="kv">${[['Institution', a.institution + ' (' + a.instType + ')'], ['Address', a.address], ['Website', a.website], ['Contact', `${a.contactName}, ${a.contactRole || ''} · ${a.contactEmail}`], ['Proposed EIC', `${a.eicName || ''} ${a.eicEmail || ''}`], ['Frequency', a.frequency], ['Audience', a.audience], ['Subjects', a.subjects], ['Aims and scope', a.scope], ['Notes', a.notes]].filter(x => x[1] && String(x[1]).trim()).map(([k, v]) => `<dt>${k}</dt><dd style="white-space:pre-wrap">${esc(v)}</dd>`).join('')}</dl>` : '';
    const thread = c.comments.slice().reverse().map(x => `<li><div><b>${esc(x.name)}</b>${x.vote ? ' · recommends <b>' + esc(recs[x.vote] || x.vote) + '</b>' : ''}</div><div class="ts">${fmtT(x.ts)}</div><div class="d" style="white-space:pre-wrap">${esc(x.text)}</div></li>`).join('');
    const log = c.log.slice().reverse().map(l => `<li><div><b>${esc(String(l.action).replace(/_/g, ' '))}</b> · ${esc(l.ref)}${l.next ? ' · ' + esc(JLV[l.prev] || l.prev || '') + ' → ' + esc(JLV[l.next] || l.next) : ''}</div><div class="ts">${fmtT(l.ts)} · ${esc(l.by)}</div>${l.reason ? `<div class="d" style="white-space:pre-wrap">${esc(l.reason)}</div>` : ''}${l.hasLetter ? `<button class="mini" data-jl="${esc(l.ref)}">⤓ Letter</button>` : ''}</li>`).join('');
    const resp = c.responses.map(x => `<div class="rev"><b>${x.kind === 'appeal' ? 'Appeal' : 'Reply'} from the journal</b> · ${esc(x.name)} <span class="meta">${fmtT(x.ts)}</span><div class="txt" style="white-space:pre-wrap">${esc(x.text)}</div></div>`).join('');
    app.innerHTML = `<div class="crumbs"><a href="#/">JSAM</a> › ${esc(c.ref)}</div>
      <div class="page-h"><span class="kicker">${c.kind === 'admission' ? 'Admission case' : 'Monitoring case'} · ${esc(c.ref)}${c.journalCode ? ' · ' + esc(c.journalCode) : ''}</span><h1 style="font:600 28px/1.25 var(--serif);margin:8px 0 10px">${esc(c.title)}</h1>${st(c.status === 'open' ? 'under_review' : 'draft', c.status)} ${c.journal ? jlv(c.journalStatus) : ''}${c.usedFor ? ` <span class="meta">journal created: /journals/${esc(c.usedFor)}/</span>` : ''}</div>
      <div class="dgrid"><div>
        <div class="panel"><h3>Summary</h3><div class="txt" style="white-space:pre-wrap">${esc(c.summary)}</div>${appHtml}${c.kind === 'monitoring' ? `<p style="margin-top:14px"><a class="btn btn-ghost" href="#/record?case=${esc(c.id)}">Check an article's editorial record</a></p>` : ''}</div>
        ${resp ? `<div class="panel"><h3>The journal's replies</h3>${resp}</div>` : ''}
        <div class="panel"><h3>Discussion</h3><ul class="tl">${thread || '<li>No comments yet.</li>'}</ul></div>
        <div class="panel"><h3>JSAM log</h3><p class="meta">Every action is recorded here and cannot be edited or deleted in AES.</p><ul class="tl">${log || '<li>Nothing yet.</li>'}</ul></div>
      </div><aside class="side">
        ${c.status === 'open' ? `<div class="panel"><h3>Comment and recommend</h3><div class="f"><select id="jv" class="inp"><option value="">No recommendation (comment only)</option>${Object.entries(recs).map(([k, v]) => `<option value="${k}" ${c.myVote?.rec === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div><div class="f"><textarea id="jt" rows="4" placeholder="Confidential to JSAM"></textarea></div><button class="btn btn-primary" id="jc">Add</button>${votes.length ? `<p class="meta" style="margin-top:10px">Recommendations: ${Object.entries(tally).map(([k, n]) => esc(recs[k] || k) + ' ' + n).join(' · ')}</p>` : ''}</div>` : ''}
        ${c.canAct && c.status === 'open' ? `<div class="panel" style="border-top:3px solid #0B2545"><h3>Take action</h3><p class="meta">Only ACRI Journals admins can do this. The signed letter is emailed to the ${c.kind === 'admission' ? 'applicant' : "journal's Editor-in-Chief and Journal Admin"} from jsam@.</p>
          <div class="f"><select id="ja" class="inp">${c.actions.map(x => `<option value="${x.k}">${esc(x.label)}</option>`).join('')}</select></div>
          <div class="f"><label>Reasons <small>(printed in the letter)</small></label><textarea id="jr" rows="6"></textarea></div>
          <div class="f" id="jcf" hidden><label>Conditions</label><textarea id="jcond" rows="3"></textarea></div>
          <div class="f" id="jdf"><label>Days to reply</label><select id="jd" class="inp">${[14, 30, 45, 60].map(n => `<option ${n === 30 ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
          <button class="btn btn-accent" id="jgo">Issue decision</button></div>` : ''}
      </aside></div>`;
    $('#jc')?.addEventListener('click', (e) => run(e.target, async () => { await api('jsam.comment', { id, text: $('#jt').value, vote: $('#jv').value }); toast('Added.'); vJsamCase(id); }));
    $('#ja')?.addEventListener('change', (e) => { $('#jcf').hidden = e.target.value !== 'admit_conditions'; $('#jdf').hidden = !['notice', 'under_review'].includes(e.target.value); });
    $('#jgo')?.addEventListener('click', (e) => { const lbl = $('#ja').selectedOptions[0].textContent; if (!confirm(lbl + '?\n\nThe decision takes effect now and the signed letter is emailed.')) return; run(e.target, async () => { const r = await api('jsam.act', { id, decision: $('#ja').value, reason: $('#jr').value, conditions: $('#jcond').value, days: $('#jd').value }); download(r.name, 'application/pdf', r.data); toast(r.message); vJsamCase(id); }); });
    $$('[data-jl]').forEach(b => b.onclick = () => run(b, async () => { const f = await api('jsam.file', { ref: b.dataset.jl }); download(f.name, f.mime, f.data); }));
  }
  async function vJsamRecord(q) {
    const d = S.jsam || await api('jsam.dash'); S.jsam = d;
    const open = d.cases.filter(c => c.status === 'open' && c.kind === 'monitoring');
    app.innerHTML = `<div class="crumbs"><a href="#/">JSAM</a> › Article record</div>
      <div class="page-h"><span class="kicker">JSAM</span><h1 style="font:600 28px var(--serif);margin:6px 0 4px">Article record</h1><p class="meta" style="margin:0">See everything AES and the publishing repository hold about an article: the dates on its page, its submission, every review, decision, file, email and commit with its time, and what does not add up. No need to ask the journal for its records.</p></div>
      <form id="rf" class="panel" style="display:grid;grid-template-columns:2fr 1fr 1.4fr auto;gap:12px;align-items:end">
        <div class="f" style="margin:0"><label>Article ID, article number or DOI</label><input name="q" class="inp" placeholder="IJSRI-2026-001 · e2026001 · 10.5281/zenodo.24439653" value="${esc(q.q || '')}" required></div>
        <div class="f" style="margin:0"><label>Journal <small>(for article numbers)</small></label><select name="journal" class="inp"><option value="">Any</option>${d.journals.map(j => `<option value="${esc(j.slug)}" ${q.j === j.slug ? 'selected' : ''}>${esc(j.code)}</option>`).join('')}</select></div>
        <div class="f" style="margin:0"><label>For case <small>(the check is logged there)</small></label><select name="caseId" class="inp"><option value="">No case</option>${open.map(c => `<option value="${esc(c.id)}" ${q.case === c.id ? 'selected' : ''}>${esc(c.ref)} · ${esc(c.code || '')}</option>`).join('')}</select></div>
        <button class="btn btn-primary">Look up</button></form><div id="rout"></div>`;
    const F = $('#rf').elements;
    const show = async (pick) => {
      const out = $('#rout'); out.innerHTML = '<div class="loading">Reading AES and the repository…</div>';
      let r;
      try { r = await api('jsam.record', { q: F.q.value, journal: F.journal.value, caseId: F.caseId.value, pick }); } catch (e) { out.innerHTML = `<div class="msg err">${esc(e.message)}</div>`; return; }
      if (r.choose) { out.innerHTML = `<div class="panel"><h3>Which article?</h3>${r.choose.map(c => `<button class="btn btn-ghost" data-pick="${esc(c.id)}" style="margin:0 8px 8px 0">${esc(c.id)}</button>`).join('')}</div>`; $$('[data-pick]', out).forEach(b => b.onclick = () => show(b.dataset.pick)); return; }
      const P = r.published, A = r.ms, D = (x) => x ? fmt(x) : '—', DT = (x) => x ? fmtT(x) : '—';
      const col = { red: '#B42318', amber: '#B7791F', ok: '#1F7A4D' }, icon = { red: '✗', amber: '!', ok: '✓' };
      const dates = `<table class="list"><thead><tr><th></th><th>On the article page</th><th>In AES</th></tr></thead><tbody>
        <tr><td><b>Received / submitted</b></td><td>${D(P?.received)}</td><td>${DT(A?.submittedAt)}</td></tr>
        <tr><td><b>Accepted</b></td><td>${D(P?.accepted)}</td><td>${DT(A?.acceptedAt || (A?.decision === 'accept' ? A.decisionAt : ''))}</td></tr>
        <tr><td><b>Published</b></td><td>${D(P?.published)}</td><td>${DT(A?.published)}</td></tr>
        <tr><td><b>Peer review</b></td><td>${esc(P?.peerReview || '—')}</td><td>${r.reviews ? r.reviews.filter(x => x.status === 'submitted').length + ' report(s) submitted, ' + r.reviews.length + ' invited' : 'no record'}</td></tr>
        <tr><td><b>Handling editor</b></td><td>—</td><td>${esc(A?.handlingEditor || (A ? 'none assigned' : 'no record'))}</td></tr></tbody></table>`;
      out.innerHTML = `<div class="panel" style="border-top:3px solid ${r.findings.some(f => f.level === 'red') ? col.red : r.findings.some(f => f.level === 'amber') ? col.amber : col.ok}">
        <span class="kicker">${esc(r.code)} · ${esc(r.id)}${P ? ' · ' + esc(P.articleNumber) : ''}</span><h2 style="font:600 22px/1.3 var(--serif);margin:6px 0 4px">${esc(P?.title || 'Not published')}</h2>
        <p class="meta" style="margin:0 0 12px">${P ? `${esc(P.type || '')} · ${esc(P.authors.join(', '))}${P.doi ? ' · doi:' + esc(P.doi) : ''} · <a href="${esc(P.url)}" target="_blank">article page ↗</a>` : 'Not on the website.'}${A ? ` · AES status: <b>${esc(A.status)}</b> · submitted by ${esc(A.submitter)}` : ''}</p>
        <h3>What AES found</h3><ul style="list-style:none;padding:0;margin:0 0 14px">${r.findings.map(f => `<li style="padding:8px 10px;margin:0 0 6px;border-left:3px solid ${col[f.level]};background:#F8F9FA"><b style="color:${col[f.level]}">${icon[f.level]}</b> ${esc(f.text)}</li>`).join('')}</ul>
        ${r.addedToCase ? `<div class="msg ok">These findings were added to the discussion of ${esc(r.addedToCase)}.</div>` : ''}
        <h3>Dates</h3>${dates}${P?.conflicts ? `<p class="meta" style="margin-top:10px"><b>Conflict of interest statement:</b> ${esc(P.conflicts)}</p>` : ''}
        <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap">${d.role === 'admin' && F.caseId.value && !r.addedToCase ? '<button class="btn btn-ghost" id="addcase">Add these findings to the case</button>' : ''}<button class="btn btn-ghost" onclick="window.print()">Print / save as PDF</button></div></div>
        <div class="panel"><h3>Full timeline</h3><p class="meta">Every time-stamped event AES and the repository hold, oldest first. Checked ${esc(fmtT(r.checkedAt))}.</p>${r.timeline.length ? `<table class="list"><thead><tr><th>When</th><th>Source</th><th>Event</th><th>By</th></tr></thead><tbody>${r.timeline.map(t => `<tr><td class="meta" style="white-space:nowrap">${esc(fmtT(t.ts))}</td><td class="meta">${esc(t.src)}</td><td><b>${esc(t.what)}</b>${t.detail ? `<div class="meta">${esc(t.detail)}</div>` : ''}</td><td class="meta">${esc(t.by || '')}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No time-stamped events.</div>'}</div>
        ${r.reviews && r.reviews.length ? `<div class="panel"><h3>Reviews</h3><table class="list"><thead><tr><th>Reviewer</th><th>Status</th><th>Invited</th><th>Responded</th><th>Report</th><th>Recommendation</th></tr></thead><tbody>${r.reviews.map(x => `<tr><td>${esc(x.reviewer)}${x.isAuthor ? ' <span class="pill" style="background:#FDECEA;color:#B42318">author</span>' : ''}<div class="meta">v${esc(x.version)} · invited by ${esc(x.invitedBy)}</div></td><td>${esc(x.status)}</td><td class="meta">${DT(x.invitedAt)}</td><td class="meta">${DT(x.respondedAt)}</td><td class="meta">${DT(x.submittedAt)}</td><td>${esc(x.recommendation || '—')}</td></tr>`).join('')}</tbody></table></div>` : ''}
        ${r.files && r.files.length ? `<div class="panel"><h3>Files</h3><table class="list"><tbody>${r.files.map(f => `<tr><td>${esc(f.kind)} v${esc(f.version)}<div class="meta">${esc(f.name)}</div></td><td class="meta">${DT(f.created)}</td><td class="meta">${esc(f.by)}</td></tr>`).join('')}</tbody></table></div>` : ''}
        ${r.exemptions?.length ? `<div class="panel" style="border-top:3px solid ${col.amber}"><h3>Policy exemptions</h3><p class="meta">Times someone went ahead against an ACRI Journals rule, with the reason they gave.</p><table class="list"><thead><tr><th>When</th><th>Rule set aside</th><th>Reason given</th><th>By</th></tr></thead><tbody>${r.exemptions.map(x => `<tr><td class="meta" style="white-space:nowrap">${DT(x.ts)}</td><td>${esc(x.rule)}</td><td>${esc(x.reason)}</td><td class="meta">${esc(x.by)}</td></tr>`).join('')}</tbody></table></div>` : ''}
        ${r.ethicsDetail?.length ? `<div class="panel"><h3>Ethics Committee</h3>${r.ethicsDetail.map(e => `<div class="rev"><div class="hd"><b>${esc(e.ref)} · ${esc(e.status)}</b><span class="meta">raised ${DT(e.raised)}${e.raisedRole ? ' by the ' + esc(e.raisedRole) : ''}</span></div>
          ${e.reason ? `<p><b>Why it was referred:</b> ${esc(e.reason)}</p>` : ''}${e.authorNote ? `<p><b>What the authors said:</b> ${esc(e.authorNote)}</p>` : ''}
          ${e.votes.length ? `<p><b>Recommendations:</b> ${e.votes.map(v => esc(v.name + ': ' + v.rec)).join(' · ')}</p>` : ''}
          ${e.comments.length ? `<details><summary>Discussion (${e.comments.length})</summary>${e.comments.map(c => `<p class="meta" style="margin:8px 0 2px">${DT(c.ts)} · ${esc(c.name)}${c.toAuthor ? ' · to the author' : ''}</p><p style="white-space:pre-line;margin:0">${esc(c.text)}</p>`).join('')}</details>` : ''}
          ${e.decision ? `<p><b>Decision:</b> ${esc(e.decision)}${e.conditions ? ' · Conditions: ' + esc(e.conditions) : ''} · ${esc(e.decidedBy)} · ${DT(e.decidedAt)}${e.letterRef ? ' · letter ' + esc(e.letterRef) : ''}</p>` : '<p class="meta">No decision recorded.</p>'}</div>`).join('')}</div>` : (r.ethics && r.ethics.length ? `<div class="panel"><h3>Ethics Committee</h3>${r.ethics.map(e => `<p>${esc(e.ref)} · ${esc(e.status)} · opened ${DT(e.created)}</p>`).join('')}</div>` : '')}
        ${r.authorShared ? `<div class="panel"><h3>What the authors declared and shared</h3><ul style="list-style:none;padding:0;margin:0 0 10px">${r.authorShared.declarations.map(x => `<li>${x.given ? '✓' : '<b style="color:#B42318">✗ not given:</b>'} ${esc(x.text)}</li>`).join('')}</ul>${r.authorShared.statements.map(x => `<p><b>${esc({ contributions: 'Author contributions', conflicts: 'Conflicts of interest', funding: 'Funding', dataSharing: 'Data sharing', ethicsStatement: 'Ethics statement', aiUse: 'Use of AI', acknowledgments: 'Acknowledgments', preprint: 'Preprint', supervisor: 'Supervising teacher' }[x.k] || x.k)}:</b> ${esc(x.text)}</p>`).join('')}${r.authorShared.proof.map(x => `<p class="meta">${DT(x.ts)} · Proofs: ${esc(x.text)}</p>`).join('')}</div>` : ''}
        ${r.ms && (r.feedback || r.canAsk) ? `<div class="panel"><h3>The authors' own account</h3><p class="meta">Six confidential questions JSAM asks each author after publication (peer review, number of reports, dates, fees, citation requests, experience). ${r.askedAt ? 'Last asked ' + DT(r.askedAt) + (r.askedBy ? ' by ' + esc(r.askedBy) : '') + '.' : 'Not asked yet.'}</p>
          ${(r.feedback || []).map(x => `<div class="rev"><div class="hd"><b>${esc(x.name || 'Author')}</b><span class="meta">${DT(x.ts)}${x.email ? ' · ' + esc(x.email) : ''}</span></div><table class="list"><tbody>${x.answers.map(a => `<tr><td>${esc(a.q)}</td><td><b>${esc(a.a)}</b></td></tr>`).join('')}</tbody></table>${x.comment ? `<p style="white-space:pre-line"><b>Comment:</b> ${esc(x.comment)}</p>` : ''}${x.concerns.length ? `<div class="msg err">${x.concerns.map(esc).join('<br>')}</div>` : ''}</div>`).join('')}
          ${r.canAsk ? '<button class="btn btn-primary" id="askauth">Ask the authors now</button>' : ''}</div>` : ''}`;
      $('#askauth')?.addEventListener('click', (e) => run(e.target, async () => { if (!confirm('Email every author of ' + r.id + ' JSAM\'s six confidential questions about how the article was handled?')) return; const x = await api('jsam.askAuthors', { id: r.id, caseId: F.caseId.value }); toast(x.message); show(r.id); }));
      $('#addcase')?.addEventListener('click', (e) => run(e.target, async () => { await api('jsam.record', { q: r.id, journal: r.journal, caseId: F.caseId.value, pick: r.id, addToCase: true }); toast('Added to the case.'); go('case/' + F.caseId.value); }));
    };
    $('#rf').onsubmit = (e) => { e.preventDefault(); show(); };
    if (q.q) show();
  }
  async function vJsamMembers() {
    app.innerHTML = '<div class="loading">Loading…</div>';
    const r = await api('jsam.members');
    app.innerHTML = `<div class="crumbs"><a href="#/">JSAM</a> › Members</div><div class="panel"><h1 style="font:600 26px var(--serif);margin:0 0 6px">JSAM members</h1><p class="meta">Private. Everyone on the confirmed editorial board of an ACRI journal is a member automatically, and leaves when their board term ends. Members never see cases about a journal they serve on. Choose who gets new-case emails, or take someone out of JSAM.</p>
      <table class="list"><thead><tr><th>Member</th><th>Boards</th><th>New-case emails</th><th>In JSAM</th></tr></thead><tbody>${r.items.map(x => `<tr data-u="${esc(x.userId)}"><td><b>${esc(x.name)}</b><div class="meta">${esc(x.email)}</div></td><td class="meta">${x.eligible ? esc(x.boards.join('; ')) : '<i>board term ended</i>'}</td><td><label class="chk"><input type="checkbox" data-k="emailOn" ${x.emailOn ? 'checked' : ''}> on</label></td><td><label class="chk"><input type="checkbox" data-k="active" ${x.active ? 'checked' : ''}> yes</label></td></tr>`).join('') || '<tr><td colspan="4" class="meta">No confirmed board members yet.</td></tr>'}</tbody></table></div>`;
    $$('[data-k]').forEach(el => el.onchange = () => { const uid = el.closest('[data-u]').dataset.u; run(null, async () => { await api('jsam.setMember', { userId: uid, [el.dataset.k]: el.checked }); toast('Saved.'); }).catch(() => { }); });
  }

  route();
})();
