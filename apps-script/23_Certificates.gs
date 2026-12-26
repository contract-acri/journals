/** Certificates on the ACRI Journals letterhead, made as DRAFTS and issued by the journal office.
 *
 *  Drafts are made automatically:
 *   - Certificate of Peer Review: when a reviewer submits their report (one per review).
 *   - Certificate of Publication: when an article is published (one per author). Also for any older article, on request.
 *   - Certificate of Participation / Presentation: after a conference ends (attendees marked as present / accepted papers).
 *  Nothing is sent automatically. The office opens Admin → Letters & email → Certificates, previews a draft (on screen or
 *  as a PDF marked PREVIEW), corrects the name or email if needed, and clicks Issue: the certificate gets its ACRIJ
 *  reference number, is saved as a PDF, registered for /verify/ and emailed to the recipient as an attachment. */

const CERT_KINDS = {
  review: { label: 'Certificate of Peer Review', code: 'RVC', doc: 'cert_review' },
  publication: { label: 'Certificate of Publication', code: 'COP', doc: 'cop' },
  participation: { label: 'Certificate of Participation', code: 'CPC', doc: 'cert_conf' },
  presentation: { label: 'Certificate of Presentation', code: 'CPP', doc: 'cert_conf' },
};
Object.assign(DOC_TYPES, { cert_review: 'Certificate of peer review', cert_conf: 'Conference certificate' });

/** Make a draft unless one already exists for the same thing and person. Returns the row. */
function certDraft_(o) {
  const key = (x) => [x.kind, x.subjectId, normEmail_(x.email) || String(x.name || '').toLowerCase()].join('|');
  const k = key(o), have = where_('Certs', c => c.status !== 'void' && key(c) === k)[0];
  if (have) return have;
  return insert_('Certs', { id: uid_('CT'), kind: o.kind, status: 'draft', journal: o.journal || '', confId: o.confId || '', subjectId: o.subjectId || '', name: String(o.name || '').trim(), email: normEmail_(o.email), title: o.title || '', details: o.details || {}, created: now_() });
}

// ------------------------------------------------------------ automatic drafts
/** Reviewer submitted a report. */
function certDraftReview_(r, s) {
  const rv = find_('Users', 'id', r.reviewerId); if (!rv) return null;
  return certDraft_({ kind: 'review', journal: s.journal, subjectId: r.id, name: nameOf_(rv) + (rv.degrees ? ', ' + rv.degrees : ''), email: rv.email, details: { subId: s.id, affiliation: rv.affiliation || '', reviewedOn: today_() } });
}
/** An article is published: one draft per author (emails come from the submission, when there is one). */
function certDraftsForArticle_(journal, id) {
  const a = articleJson_(journal, id); need_(a && a.status === 'published', 'Article ' + id + ' is not published yet.');
  const s = find_('Submissions', 'id', id), subAuthors = (s && s.authors) || [];
  return (a.authors || []).map((au, n) => {
    const nm = ((au.given || '') + ' ' + (au.family || '')).trim() + (au.degrees ? ', ' + au.degrees : '');
    const affs = (au.affiliations || []).map(x => ((a.affiliations || []).find(f => String(f.id) === String(x)) || {}).name).filter(String);
    const em = au.email || (subAuthors[n] && subAuthors[n].email) || '';
    return certDraft_({ kind: 'publication', journal: journal, subjectId: id + '#' + n, name: nm, email: em, title: String(a.title || '').replace(/<[^>]+>/g, ''),
      details: { articleId: id, author: n, authors: (a.authors || []).length, affiliation: affs.join('; '), type: a.type || 'article', volume: a.volume || '', issue: a.issue || '', published: a.published || '', firstPage: a.firstPage || '', lastPage: a.lastPage || '', elocator: a.elocator || '', doi: a.doi || '' } });
  });
}

// ------------------------------------------------------------ the certificate (on the letterhead)
function certBody_(c) {
  const d = c.details || {}, j = c.journal ? journalRow_(c.journal) : null, cf = c.confId ? find_('Conferences', 'id', c.confId) : null;
  const big = (t) => '<div style="font-size:27px;line-height:1.25;color:#0B2545;margin:10px 0 4px">' + esc_(t) + '</div>';
  const small = (t) => t ? '<div style="font-family:Arial,sans-serif;font-size:11px;color:#5E6875">' + esc_(t) + '</div>' : '';
  const em = (t) => '<div style="font-size:18px;font-style:italic;line-height:1.4;margin:6px 24px 10px">“' + esc_(t) + '”</div>';
  const month = (iso) => iso ? Utilities.formatDate(new Date(String(iso).slice(0, 10) + 'T12:00:00Z'), 'Asia/Kolkata', 'MMMM yyyy') : '';
  let html = '<div style="text-align:center;font-size:14.5px;line-height:1.65;margin:26px 0 8px"><div>This is to certify that</div>' + big(c.name) + small(d.affiliation || d.institution);
  if (c.kind === 'review') {
    html += '<div style="margin-top:16px">has served as a peer reviewer for</div><div style="font-size:18px;color:' + ((j && j.accent) || '#0B2545') + ';margin:4px 0"><b>' + esc_(j ? j.name : '') + '</b></div>' +
      '<div>and completed the review of a manuscript in ' + esc_(month(d.reviewedOn || c.created)) + '.</div>' +
      '<div style="font-family:Arial,sans-serif;font-size:10.5px;color:#5E6875;margin-top:12px">Peer review at ' + esc_(j ? j.code : 'the journal') + ' is double-blind, so the manuscript is not named on this certificate.</div>' +
      '<div style="margin-top:16px">We thank them for the time, expertise and care they have given to the research community.</div>';
  } else if (c.kind === 'publication') {
    const pages = d.firstPage ? 'pp. ' + d.firstPage + (d.lastPage ? '–' + d.lastPage : '') : (d.elocator || '');
    const where = (d.volume ? 'Volume ' + d.volume + (d.issue ? ', Issue ' + d.issue : '') + ' (' + month(d.published) + ')' : 'published online ' + fmtD_(d.published)) + (pages ? ', ' + pages : '');
    html += '<div style="margin-top:14px">has ' + (Number(d.authors) > 1 ? 'co-authored' : 'authored') + ' the ' + esc_(String(d.type || 'article').toLowerCase()) + '</div>' + em(c.title) +
      '<div>published after peer review in</div><div style="font-size:18px;color:' + ((j && j.accent) || '#0B2545') + ';margin:4px 0"><b>' + esc_(j ? j.name : '') + '</b>' + (j && j.issnOnline ? '<span style="font-size:13px;color:#5E6875"> (e-ISSN ' + esc_(j.issnOnline) + ')</span>' : '') + '</div>' +
      '<div>' + esc_(where) + '</div>' + (d.doi ? '<div style="font-family:Arial,sans-serif;font-size:11.5px;margin-top:6px">DOI: <b>' + esc_(d.doi) + '</b></div>' : '');
  } else {
    const when = cf ? confDates_(cf) : '', place = cf ? (cf.mode === 'online' ? 'online' : 'at ' + [cf.venue, cf.city].filter(String).join(', ')) : '';
    html += '<div style="margin-top:14px">' + (c.kind === 'presentation' ? 'presented the paper' : 'participated in') + '</div>' +
      (c.kind === 'presentation' ? em(c.title) + '<div>at</div>' : '') +
      '<div style="font-size:19px;color:#0B2545;margin:4px 0"><b>' + esc_(cf ? cf.name : c.title) + '</b></div>' +
      (cf && cf.theme ? '<div style="font-style:italic;color:#2F3742">' + esc_(cf.theme) + '</div>' : '') +
      '<div>held ' + esc_(place) + (when ? ' on ' + esc_(when) : '') + '.</div>';
  }
  return html + '</div>';
}
function certHtml_(c, preview) {
  const K = CERT_KINDS[c.kind], conf = c.kind === 'participation' || c.kind === 'presentation';
  let html = letterheadHtml_({ journal: conf ? '' : c.journal, ref: c.ref || '', refLabel: preview ? 'given when issued' : '', date: c.issuedAt || today_(), docTitle: K.label, bodyHtml: certBody_(c), sigs: certSigs_(c) }); // who signs: Settings → Signatures
  if (preview) html = html.replace('<body>', '<body><div style="background:#FDECEA;color:#B42318;border:1px solid #F4B5AE;font-family:Arial,sans-serif;font-size:11px;font-weight:bold;letter-spacing:2px;text-align:center;padding:6px;margin-bottom:10px">PREVIEW · NOT A VALID CERTIFICATE UNTIL ISSUED</div>');
  return html;
}
function pdfBlob_(html, name) { const b = Utilities.newBlob(html, 'text/html', 'doc.html').getAs('application/pdf'); b.setName(name); return b; }
function certFileName_(c) { return CERT_KINDS[c.kind].label + ' - ' + String(c.name).replace(/[^\w\- ]+/g, '').slice(0, 60) + (c.ref ? ' - ' + c.ref.replace(/\//g, '-') : '') + '.pdf'; }

// ------------------------------------------------------------ the office: list, preview, correct, issue
function certView_(c) {
  const d = c.details || {}, cf = c.confId ? find_('Conferences', 'id', c.confId) : null;
  let about = '';
  if (c.kind === 'review') about = 'Review of ' + (d.subId || '');
  if (c.kind === 'publication') about = d.articleId + (c.title ? ' · ' + c.title : '');
  if (cf) about = (cf.short || cf.name) + (c.kind === 'presentation' ? ' · ' + c.title : '');
  return { id: c.id, kind: c.kind, label: CERT_KINDS[c.kind].label, status: c.status, journal: c.journal, conf: cf ? (cf.short || cf.name) : '', name: c.name, email: c.email, title: c.title, about: about, ref: c.ref || '', created: c.created, issuedAt: c.issuedAt || '', sentTo: c.sentTo || '' };
}
function cert_list(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const items = all_('Certs').filter(c => (!p.kind || c.kind === p.kind) && (!p.status || c.status === p.status) && c.status !== 'void').map(certView_).reverse();
  const n = {}; all_('Certs').forEach(c => { if (c.status === 'draft') n[c.kind] = (n[c.kind] || 0) + 1; });
  return { ok: true, items: items.slice(0, 500), drafts: n, kinds: Object.keys(CERT_KINDS).map(k => ({ key: k, label: CERT_KINDS[k].label })) };
}
function certRow_(id) { const c = find_('Certs', 'id', id); need_(c && c.status !== 'void', 'Certificate not found.'); return c; }
function cert_preview(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const c = certRow_(p.id);
  if (p.pdf) { const b = pdfBlob_(certHtml_(c, c.status === 'draft'), (c.status === 'draft' ? 'PREVIEW ' : '') + certFileName_(c)); return { ok: true, name: b.getName(), mime: 'application/pdf', data: Utilities.base64Encode(b.getBytes()) }; }
  return { ok: true, html: certHtml_(c, c.status === 'draft') };
}
function cert_update(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const c = certRow_(p.id); need_(c.status === 'draft', 'Only drafts can be changed. Revoke the issued certificate and make a new draft instead.');
  const patch = {};
  if (p.name !== undefined) { need_(String(p.name).trim().length > 1, 'Enter the name as it should appear.'); patch.name = String(p.name).trim(); }
  if (p.email !== undefined) patch.email = normEmail_(p.email);
  if (p.title !== undefined && c.kind !== 'review') patch.title = String(p.title).trim();
  if (p.affiliation !== undefined) patch.details = Object.assign({}, c.details || {}, { affiliation: String(p.affiliation).trim() });
  update_('Certs', 'id', c.id, patch);
  return { ok: true };
}
function cert_discard(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const c = certRow_(p.id); need_(c.status === 'draft', 'Only drafts can be discarded.');
  update_('Certs', 'id', c.id, { status: 'void' });
  return { ok: true };
}
/** Issue one or more drafts: reference number, PDF, register (for /verify/) and email with the PDF attached. */
function cert_issue(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const ids = [].concat(p.ids || p.id || []).slice(0, 15);
  need_(ids.length, 'Choose at least one certificate.');
  return certIssueIds_(ids, u.email);
}
/** Issue drafts: reference number, PDF on the letterhead, register, email. by = the issuer's email or 'system'. */
function certIssueIds_(ids, by) {
  const out = [], u = { email: by };
  ids.forEach(id => {
    try {
      const c = certRow_(id); if (c.status !== 'draft') { out.push({ id: id, ok: false, error: 'Already issued.' }); return; }
      const K = CERT_KINDS[c.kind], ref = nextRef_(K.code), when = today_();
      const x = Object.assign({}, c, { ref: ref, issuedAt: when });
      const pdf = htmlToPdf_(certHtml_(x, false), certFileName_(x), lettersFolder_('Certificates'));
      const sum = sigSummary_(certSigs_(c)), det = Object.assign({}, c.details || {}, { signedBy: sum.signedBy, unsigned: sum.unsigned });
      update_('Certs', 'id', c.id, { status: 'issued', ref: ref, fileId: pdf.id, issuedAt: when, issuedBy: u.email, sentTo: c.email || '', details: det });
      const cf = c.confId ? find_('Conferences', 'id', c.confId) : null;
      registerDoc_({ ref: ref, type: K.doc, journal: c.journal, to: c.name, subject: K.label + ' issued to ' + c.name + (cf ? ' · ' + cf.name : c.journal ? ' · ' + journalRow_(c.journal).code : ''), fileId: pdf.id, by: u.email });
      if (c.email) certMail_(x, pdf);
      out.push({ id: id, ok: true, ref: ref, emailed: !!c.email });
    } catch (e) { out.push({ id: id, ok: false, error: String(e.message || e) }); }
  });
  const done = out.filter(x => x.ok).length;
  return { ok: true, results: out, message: done + ' certificate' + (done === 1 ? '' : 's') + ' issued' + (out.some(x => x.ok && !x.emailed) ? ' (those without an email address were not sent: download them instead)' : '') + '.' };
}
function certMail_(c, pdf) {
  const cf = c.confId ? find_('Conferences', 'id', c.confId) : null, j = c.journal && !cf ? journalRow_(c.journal) : null;
  mailTemplate_('cert_issued', c.email, { name: String(c.name).replace(/,.*$/, ''), label: CERT_KINDS[c.kind].label, what: cf ? cf.name : j ? j.name : 'ACRI Journals', ref: c.ref, verify: verifyUrl_(c.ref) }, { journal: j ? c.journal : '', attachments: [{ name: pdf.name, b64: pdf.b64 }] });
}
function cert_resend(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const c = certRow_(p.id); need_(c.status === 'issued', 'Issue the certificate first.');
  if (p.email) { update_('Certs', 'id', c.id, { email: normEmail_(p.email), sentTo: normEmail_(p.email) }); c.email = normEmail_(p.email); }
  need_(c.email, 'Add an email address.');
  const f = DriveApp.getFileById(c.fileId), b = f.getBlob();
  certMail_(c, { name: f.getName(), b64: Utilities.base64Encode(b.getBytes()) });
  return { ok: true, message: 'Sent to ' + c.email + '.' };
}
function cert_revoke(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const c = certRow_(p.id); need_(c.status === 'issued', 'Only issued certificates can be revoked.');
  update_('Certs', 'id', c.id, { status: 'revoked' });
  return { ok: true, message: 'Revoked. /verify/ now shows ' + c.ref + ' as revoked.' };
}
function cert_file(p, u) {
  const c = certRow_(p.id);
  need_(isOffice_(u) || (c.email && c.email === normEmail_(u.email)), 'Not allowed.');
  need_(c.status === 'issued' || c.status === 'revoked', 'This certificate has not been issued yet.');
  const f = DriveApp.getFileById(c.fileId);
  return { ok: true, name: f.getName(), mime: 'application/pdf', data: Utilities.base64Encode(f.getBlob().getBytes()) };
}
/** Make publication drafts for any published article (for example back issues). */
function cert_make(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  need_(p.journal && p.articleId, 'Choose the journal and enter the article ID.');
  const made = certDraftsForArticle_(p.journal, String(p.articleId).trim().toUpperCase());
  return { ok: true, message: made.length + ' draft' + (made.length === 1 ? '' : 's') + ' ready (one per author).' };
}
/** Anyone signed in: the certificates issued to their email address. */
function cert_mine(p, u) {
  const e = normEmail_(u.email);
  return { ok: true, items: where_('Certs', c => c.email === e && c.status === 'issued').map(certView_).reverse() };
}
/** /verify/: an issued certificate that was later revoked shows as revoked. */
function certVerifyStatus_(ref) { const c = all_('Certs').find(x => x.ref === ref); return c && c.status === 'revoked' ? 'Revoked' : ''; }

Object.assign(TEMPLATES, {
  cert_issued: d => [`Your ${d.label}`, `<p>Dear ${esc_(d.name)},</p><p>Please find attached your <b>${esc_(d.label)}</b> from <b>${esc_(d.what)}</b>.</p><p>Reference number: <b>${esc_(d.ref)}</b>. Anyone can check that it is genuine at <a href="${d.verify}">${esc_(d.verify.replace(/^https?:\/\//, ''))}</a>.</p><p>With our thanks,<br>ACRI Journals</p>`],
});
