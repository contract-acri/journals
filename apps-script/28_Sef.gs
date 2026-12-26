/** SEF · Secure Exchange of Files (sef.acriindia.org.in), through its partner API v1.
 *
 *  "Send securely" in AES: the office (any file or registered document) and the editors of a manuscript (its files)
 *  send files to anyone as an SEF Secure Private Message. The SENDER'S BROWSER encrypts every file and the message
 *  text with AES-256-GCM (WebCrypto, in SEF's format), so AES only relays ciphertext. AES holds the SEF API key
 *  (setting SEF_API_KEY) and calls SEF on the sender's behalf; SEF stores the ciphertext and emails each recipient a
 *  personal link from its own address, naming ACRI Journals as the sender. The message key passes through AES once,
 *  when SEF is asked to send, and is never stored or logged here.
 *
 *  This is a narrow relay, not a general proxy: each call maps to one SEF endpoint, and only the person who created a
 *  message can upload to it, send it, check it or withdraw it (the office can check and withdraw any). */

const SEF_DEFAULT_ENDPOINT = 'https://script.google.com/macros/s/AKfycbzVn9bI7b4zXV3FiY2___C-vT-_yMFiLi0tRBaAqfguel6vFrmETnM3M9Bduwf1L0X9WQ/exec';
const SEF_CHUNK = 4194304;
const SEF_EDITORIAL = ['admin', 'office', 'eic', 'senior', 'editor'];
// SEF's message and file IDs are random base64url (letters, digits, '_' and '-'), 16 to 40 characters: the same rule as SEF's own router.
const SEF_ID = /^[A-Za-z0-9_-]{16,40}$/;
function sefId_(v, what) { const x = String(v || ''); need_(SEF_ID.test(x), 'SEF returned an unexpected ' + what + ' identifier. Please try again.'); return x; }

function sefCall_(method, path, json, bin) {
  const key = prop_('SEF_API_KEY', ''); need_(key, 'SEF is not set up yet: add the SEF API key in Admin → Settings → Secure file sending (SEF).');
  const body = { apiKey: key, method: method, path: path }; if (json) body.json = json; if (bin) body.bin = bin;
  let r, t;
  for (let i = 0; i < 3; i++) {
    try { r = UrlFetchApp.fetch(prop_('SEF_ENDPOINT', '') || SEF_DEFAULT_ENDPOINT, { method: 'post', contentType: 'text/plain;charset=utf-8', payload: JSON.stringify(body), followRedirects: true, muteHttpExceptions: true }); t = r.getContentText(); }
    catch (e) { if (i === 2) throw new Error('SEF could not be reached. Please try again.'); Utilities.sleep(800 * (i + 1)); continue; }
    let o = null; try { o = JSON.parse(t); } catch (e) { }
    const st = o ? Number(o.status || 200) : r.getResponseCode();
    if ((st === 429 || st >= 500) && i < 2) { Utilities.sleep(1500 * (i + 1)); continue; }
    need_(o, 'SEF sent an unexpected reply (' + r.getResponseCode() + ').');
    if (st >= 400) throw new Error('SEF: ' + (o.error || 'request refused (' + st + ').'));
    return o;
  }
}
function sefRow_(id, u, mine) {
  const m = find_('SefMessages', 'id', id); need_(m, 'Message not found.');
  need_(m.by === u.id || (!mine && isOffice_(u)), 'Not allowed.');
  return m;
}
function sefCanSub_(u, subId) { const s = sub_(subId); need_(SEF_EDITORIAL.indexOf(roleFor_(s, u)) >= 0, 'Not allowed.'); return s; }

/** Admin: check the key and what SEF allows (organisation, scopes, limits). */
function sef_ping(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const o = sefCall_('GET', '/api/v1/ping');
  return { ok: true, sef: o };
}
/** 1. Create the draft. The text arrives already encrypted (bodyEnc). */
function sef_create(p, u) {
  let s = null;
  if (p.subId) s = sefCanSub_(u, p.subId); else need_(isOffice_(u), 'Only the journal office can send without a manuscript.');
  const recips = [].concat(p.recipients || []).map(r => ({ name: String(r.name || '').replace(/[\r\n<>]/g, ' ').trim().slice(0, 100), email: normEmail_(r.email) })).filter(r => r.email);
  need_(recips.length, 'Add at least one recipient.');
  need_(recips.length <= 50, 'At most 50 recipients per message.');
  need_(recips.every(r => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email)), 'One of the email addresses is not valid.');
  const subject = String(p.subject || '').trim().slice(0, 200); need_(subject, 'Add a subject.');
  need_(/^[A-Za-z0-9_-]*$/.test(String(p.bodyEnc || '')), 'The message was not encrypted correctly. Reload the page and try again.');
  const secret = p.classification === 'secret';
  const days = Math.min(Math.max(Math.round(Number(p.expiresDays) || 14), 1), secret ? 7 : 30);
  const o = sefCall_('POST', '/api/messages', { subject: subject, bodyEnc: String(p.bodyEnc || ''), recipients: recips, mode: 'personal', classification: secret ? 'secret' : 'work', expiresDays: days, allowDownload: p.allowDownload !== false, requireVerify: p.requireVerify !== false });
  sefId_(o.id, 'message');
  insert_('SefMessages', { id: o.id, subId: s ? s.id : '', journal: s ? s.journal : '', subject: subject, recipients: recips, files: [].concat(p.fileNames || []).map(String).slice(0, 50), classification: secret ? 'secret' : 'work', expires: new Date(Date.now() + days * 864e5).toISOString(), by: u.id, status: 'draft', created: now_() });
  return { ok: true, id: o.id };
}
/** 2. Register a file (name and type arrive encrypted). */
function sef_file(p, u) {
  const m = sefRow_(p.id, u, true); need_(m.status === 'draft', 'This message has already been sent.');
  const o = sefCall_('POST', '/api/messages/' + sefId_(m.id, 'message') + '/files', { nameEnc: p.nameEnc, typeEnc: p.typeEnc, size: Number(p.size), chunkSize: SEF_CHUNK, ivBase: p.ivBase, settings: p.settings || undefined });
  return { ok: true, fileId: sefId_(o.fileId, 'file'), chunks: o.chunks };
}
/** 3. Upload one encrypted 4 MB part (base64url). */
function sef_part(p, u) {
  const m = sefRow_(p.id, u, true); need_(m.status === 'draft', 'This message has already been sent.');
  need_(/^[A-Za-z0-9_-]+$/.test(String(p.bin || '')), 'The encrypted part could not be read. Please try again.');
  const n = Number(p.n); need_(n >= 1 && n <= 99999 && Math.round(n) === n, 'The part number is not valid. Please try again.');
  sefCall_('PUT', '/api/messages/' + sefId_(m.id, 'message') + '/files/' + sefId_(p.fileId, 'file') + '/parts/' + n, null, p.bin);
  return { ok: true };
}
function sef_complete(p, u) {
  const m = sefRow_(p.id, u, true);
  sefCall_('POST', '/api/messages/' + sefId_(m.id, 'message') + '/files/' + sefId_(p.fileId, 'file') + '/complete', {});
  return { ok: true };
}
/** 4. Send: SEF emails each recipient their personal link. The key is passed through, never kept. */
function sef_send(p, u) {
  const m = sefRow_(p.id, u, true); need_(m.status === 'draft', 'This message has already been sent.');
  need_(/^[A-Za-z0-9_-]{43}$/.test(String(p.linkKey || '')), 'Missing key.');
  const o = sefCall_('POST', '/api/messages/' + sefId_(m.id, 'message') + '/send', { linkKey: p.linkKey });
  update_('SefMessages', 'id', m.id, { status: 'sent', sentAt: now_(), delivered: Number(o.delivered || 0) });
  if (m.subId) log_(m.subId, u.id, 'sef', 'Sent securely through SEF to ' + (m.recipients || []).map(r => r.name || r.email).join(', ') + ' (' + (m.files || []).length + ' file' + ((m.files || []).length === 1 ? '' : 's') + ')');
  return { ok: true, delivered: o.delivered, failed: o.failed || [], message: 'Sent. SEF has emailed ' + (o.delivered || 0) + ' recipient' + (o.delivered === 1 ? '' : 's') + ' a personal secure link.' + ((o.failed || []).length ? ' Not delivered to: ' + o.failed.join(', ') + '.' : '') };
}
/** Messages sent from AES: for a manuscript (its editors and the office) or all (office). */
function sef_list(p, u) {
  let rows;
  if (p.subId) { sefCanSub_(u, p.subId); rows = where_('SefMessages', m => m.subId === p.subId); }
  else { need_(isOffice_(u), 'Not allowed.'); rows = all_('SefMessages'); }
  const users = {}; all_('Users').forEach(x => users[x.id] = x);
  return { ok: true, configured: !!prop_('SEF_API_KEY', ''), items: rows.filter(m => m.status !== 'draft' || m.by === u.id).map(m => ({ id: m.id, subId: m.subId, subject: m.subject, recipients: m.recipients || [], files: m.files || [], classification: m.classification, status: m.status === 'sent' && String(m.expires) < now_() ? 'expired' : m.status, by: users[m.by] ? nameOf_(users[m.by]) : '', created: m.created, sentAt: m.sentAt || '', expires: m.expires })).reverse().slice(0, 200) };
}
function sef_status(p, u) {
  const m = sefRow_(p.id, u, false);
  if (m.subId && m.by !== u.id) sefCanSub_(u, m.subId);
  const o = sefCall_('GET', '/api/messages/' + sefId_(m.id, 'message') + '/status');
  if (o.state && o.state !== m.status && ['expired', 'revoked'].indexOf(o.state) >= 0) update_('SefMessages', 'id', m.id, { status: o.state });
  return { ok: true, state: o.state, recipients: (o.recipients || []).map(r => ({ name: r.name, email: r.email, joinedAt: r.joinedAt || '', openedAt: r.openedAt || '', checks: (r.identityChecks || r.checks || []).length || 0 })), files: o.files || [] };
}
function sef_revoke(p, u) {
  const m = sefRow_(p.id, u, false); need_(m.status === 'sent' || m.status === 'draft', 'This message is no longer active.');
  sefCall_('POST', '/api/messages/' + sefId_(m.id, 'message') + '/revoke', {});
  update_('SefMessages', 'id', m.id, { status: 'revoked' });
  if (m.subId) log_(m.subId, u.id, 'sef', 'Withdrew the SEF message "' + m.subject + '"');
  return { ok: true, message: 'Withdrawn. The links no longer work and SEF has removed the files.' };
}
/** The office can attach any registered document (letter, certificate, decision) by its reference number. */
function sef_doc(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const ref = String(p.ref || '').trim().toUpperCase();
  need_(ref, 'Enter the reference number.');
  // Registered letters and decisions (Letters), or issued certificates (Certs).
  const l = all_('Letters').find(x => String(x.ref).toUpperCase() === ref);
  const c = l ? null : all_('Certs').find(x => String(x.ref || '').toUpperCase() === ref && x.status === 'issued');
  const fileId = (l && l.fileId) || (c && c.fileId);
  need_(fileId, 'No document with reference ' + ref + '.');
  const f = DriveApp.getFileById(fileId), b = f.getBlob();
  return { ok: true, name: f.getName(), mime: b.getContentType() || 'application/pdf', data: Utilities.base64Encode(b.getBytes()), subject: l ? (l.subject || '') : (c.title || ref), email: c ? c.email || '' : '' };
}
