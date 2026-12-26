/** AES 2.6 — Signatures: who signs which document, set by the admin in Settings.
 *
 *  The two office signatures, the President of ACRI and the Controller of Journals, ACRI, are uploaded in
 *  Admin → Settings → Signatures (or by the office holder in Profile → My signature; their own upload wins).
 *  For each kind of document the admin chooses: Controller, President, both, or no signature (rule stored in the
 *  script property SIGN_RULES). Certificates record who signed them; one issued while a signature was missing can be
 *  re-issued, keeping its reference number, so /verify/ still finds it.
 */
const SIGN_DOCS = {
  cert_publication: { label: 'Certificate of Publication', def: 'controller' },
  cert_review: { label: 'Certificate of Peer Review', def: 'controller' },
  cert_conf: { label: 'Conference certificates (participation, presentation)', def: 'both' },
  cert_service: { label: 'Certificate of Editorial Service', def: 'controller' },
  appointment: { label: 'Letter of Appointment (editorial board, editors, fellows)', def: 'controller' },
  appointment_senior: { label: 'Letter of Appointment (Editors-in-Chief and management team)', def: 'both' },
  resignation: { label: 'Acceptance of resignation', def: 'controller' },
  jsam: { label: 'JSAM decisions and notices', def: 'both' },
};
const SIGN_CHOICES = { controller: 'Controller of Journals', president: 'President of ACRI', both: 'Both', none: 'No signature' };

function signRules_() {
  let r = {}; try { r = JSON.parse(prop_('SIGN_RULES', '{}') || '{}'); } catch (e) { r = {}; }
  const out = {}; Object.keys(SIGN_DOCS).forEach(k => out[k] = SIGN_CHOICES[r[k]] ? r[k] : SIGN_DOCS[k].def);
  return out;
}
/** The signatories for a kind of document, in order (Controller first, then President). */
function sigsFor_(doc) {
  const rule = signRules_()[doc] || 'controller';
  if (rule === 'none') return [];
  return (rule === 'both' ? ['controller', 'president'] : [rule]).map(officeSignatory_).filter(Boolean);
}
/** For a certificate: which signatures it carries, and whether any image was missing. */
function sigSummary_(sigs) { return { signedBy: sigs.map(s => s.name + ' (' + (s.office ? OFFICES[s.office].label : s.designation) + ')' + (s.fileId ? '' : ' [no image]')), unsigned: !sigs.length ? false : sigs.some(s => !s.fileId) }; }
/** A row of signatures for documents that are not on the letterhead (the certificate of service). */
function sigRowHtml_(sigs) {
  if (!sigs.length) return '';
  return '<table cellspacing="0" cellpadding="0" style="margin:30px auto 0"><tr>' + sigs.map(x => { const im = imgFromFile_(x.fileId); return '<td style="vertical-align:bottom;padding:0 26px;text-align:center"><div style="height:58px">' + (im ? '<img src="' + im + '" style="height:56px;max-width:200px">' : '') + '</div><div style="border-top:1px solid #9AA3AE;width:200px;padding-top:6px;font-family:Arial,sans-serif;font-size:11px;line-height:1.45"><b>' + esc_(x.name) + '</b><br>' + esc_(x.designation) + (x.org ? '<br>' + esc_(x.org) : '') + '</div></td>'; }).join('') + '</tr></table>';
}

// ------------------------------------------------------------ Settings → Signatures
function sign_get(p, u) {
  need_(isAdmin_(u), 'Admins only.');
  const off = {};
  Object.keys(OFFICES).forEach(k => {
    const s = officeSignatory_(k), row = signatories_().find(x => x.office === k) || null;
    const holder = s && s.userId ? find_('Users', 'id', s.userId) : null;
    off[k] = { label: OFFICES[k].label, name: s ? s.name : '', designation: s ? s.designation : OFFICES[k].designation, org: s ? s.org : OFFICES[k].org, hasImage: !!(s && s.fileId), image: s && s.fileId ? imgFromFile_(s.fileId) : '', rowId: row ? row.id : '', email: holder ? holder.email : '', ownUpload: !!(holder && holder.signatureFileId), fromAppointment: !!(s && !row) };
  });
  const counts = { unsigned: 0, unknown: 0 };
  all_('Certs').forEach(c => { if (c.status !== 'issued') return; const d = c.details || {}; if (d.unsigned) counts.unsigned++; else if (!d.signedBy) counts.unknown++; });
  return { ok: true, offices: off, docs: Object.keys(SIGN_DOCS).map(k => ({ key: k, label: SIGN_DOCS[k].label, def: SIGN_DOCS[k].def })), rules: signRules_(), choices: SIGN_CHOICES, certs: counts };
}
function sign_save(p, u) {
  need_(isAdmin_(u), 'Admins only.');
  if (p.rules) {
    const r = {}; Object.keys(SIGN_DOCS).forEach(k => { if (SIGN_CHOICES[p.rules[k]]) r[k] = p.rules[k]; });
    PropertiesService.getScriptProperties().setProperty('SIGN_RULES', JSON.stringify(r));
  }
  if (p.office) {
    need_(OFFICES[p.office], 'Unknown office.');
    const cur = signatories_().find(x => x.office === p.office), s = officeSignatory_(p.office) || {};
    const name = String(p.name || (cur && cur.name) || s.name || '').trim();
    need_(name, 'Enter the name of the ' + OFFICES[p.office].label + '.');
    const sig = { id: cur ? cur.id : '', office: p.office, name: name, designation: String(p.designation || (cur && cur.designation) || OFFICES[p.office].designation).trim(), org: String(p.org || (cur && cur.org) || OFFICES[p.office].org).trim(), email: p.email !== undefined ? p.email : (s.userId ? (find_('Users', 'id', s.userId) || {}).email || '' : ''), order: p.office === 'controller' ? 1 : 2, active: true };
    if (p.image) { sig.image = p.image; sig.mime = p.mime; }
    if (p.removeImage) sig.removeImage = true;
    sig_save({ signatory: sig }, u);
    try { insert_('Activity', { ts: now_(), subId: '', userId: u.id, action: 'signature_set', detail: OFFICES[p.office].label + ': ' + (p.image ? 'signature uploaded' : p.removeImage ? 'signature removed' : 'details updated') + ' by ' + nameOf_(u), author: '' }); } catch (e) { }
  }
  return Object.assign(sign_get(p, u), { message: 'Saved. New documents use these signatures.' });
}
/** Re-issue issued certificates with the current signatures: same reference number, new PDF, optionally emailed again.
 *  which: 'unsigned' (issued while a signature image was missing), 'unknown' (issued before AES recorded signatures), or ids. */
function cert_reissue(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  let list;
  if (p.ids) list = [].concat(p.ids).map(id => find_('Certs', 'id', id)).filter(c => c && c.status === 'issued');
  else list = all_('Certs').filter(c => c.status === 'issued' && ((p.which === 'unsigned' && (c.details || {}).unsigned) || (p.which === 'unknown' && !(c.details || {}).signedBy) || (p.which === 'both' && ((c.details || {}).unsigned || !(c.details || {}).signedBy))));
  const out = [], start = Date.now();
  for (const c of list) {
    if (Date.now() - start > 240e3) { out.push({ id: c.id, ok: false, error: 'Time limit: run again for the rest.' }); break; }
    try {
      const x = Object.assign({}, c), sigs = certSigs_(c), sum = sigSummary_(sigs);
      const pdf = htmlToPdf_(certHtml_(x, false), certFileName_(x), lettersFolder_('Certificates'));
      const det = Object.assign({}, c.details || {}, { signedBy: sum.signedBy, unsigned: sum.unsigned, reissuedAt: now_(), reissuedBy: u.email, previousFileId: c.fileId });
      update_('Certs', 'id', c.id, { fileId: pdf.id, details: det });
      const L = all_('Letters').find(l => l.ref === c.ref); if (L) update_('Letters', 'id', L.id, { fileId: pdf.id });
      if (p.email && c.email) certMail_(Object.assign({}, x, { details: det }), pdf);
      out.push({ id: c.id, ok: true, ref: c.ref, unsigned: sum.unsigned });
    } catch (e) { out.push({ id: c.id, ok: false, error: String(e.message || e) }); }
  }
  const done = out.filter(x => x.ok).length;
  return { ok: true, results: out, message: done + ' certificate' + (done === 1 ? '' : 's') + ' re-issued with the current signatures (same reference numbers)' + (p.email ? ' and emailed again' : '') + '.' + (out.some(x => x.ok && x.unsigned) ? ' Some signatures are still missing: upload them in Settings → Signatures.' : '') };
}
function certSigs_(c) { return sigsFor_(c.kind === 'publication' ? 'cert_publication' : c.kind === 'review' ? 'cert_review' : 'cert_conf'); }
