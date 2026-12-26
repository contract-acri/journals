/** AES 2.6 — My documents.
 *
 *  Everyone keeps a copy of what they agreed to and what they received, on their dashboard:
 *  - Authors: the Certificate of Publication (issued automatically once the DOI is registered on Zenodo, or at
 *    publication when Zenodo is not connected) and the Publishing Licence and Author Agreement for each article:
 *    the CC BY 4.0 licence, copyright, the rights given to ACRI Journals, the declarations made at submission, and
 *    the permanence of the version of record (a published article with a registered DOI is not unpublished).
 *  - Reviewers: their Certificates of Peer Review once issued.
 *  - Editorial team (board, editors, EICs, fellows, management): their signed agreement and Letter of Appointment.
 *  Licence copies are made on request from the AES record (nothing extra is stored); signed agreements and
 *  certificates are the stored originals.
 */

// ------------------------------------------------------------ automatic certificates of publication
/** Issue the article's Certificates of Publication now (one per author) and email them. Idempotent. */
function certAutoIssue_(s) {
  if (String(prop_('CERT_AUTO_PUBLICATION', 'true')) !== 'true') return { ok: true, skipped: true };
  let drafts = [];
  try { drafts = certDraftsForArticle_(s.journal, s.id) || []; } catch (e) { console.error('cert drafts', e); return { ok: false, error: String(e.message || e) }; }
  const ids = drafts.filter(c => c && c.status === 'draft').map(c => c.id);
  if (!ids.length) return { ok: true, issued: 0 };
  const r = certIssueIds_(ids, 'system');
  try { log_(s.id, 'system', 'certificates_issued', r.results.filter(x => x.ok).length + ' Certificate(s) of Publication issued and emailed to the authors', true); } catch (e) { }
  return { ok: true, issued: r.results.filter(x => x.ok).length };
}

// ------------------------------------------------------------ the dashboard list
function my_docs(p, u) {
  const e = normEmail_(u.email), out = { ok: true, certificates: [], licences: [], appointments: [] };
  out.certificates = where_('Certs', c => c.email === e && c.status === 'issued').map(certView_).reverse();
  out.licences = myArticles_(u).map(s => ({ id: s.id, journal: s.journal, title: String(s.title || '').replace(/<[^>]+>/g, ''), published: s.published || '', doi: s.doi || '', registered: !!(s.flags || {}).doiRegistered }));
  out.appointments = where_('Appointments', a => a.userId === u.id && (a.status === 'active' || (['ended', 'expired'].indexOf(a.status) >= 0 && (a.agreementFileId || a.letterFileId || a.certificateFileId)))).map(a => ({
    id: a.id, journal: a.journal, journalName: a.journal === NETWORK ? 'ACRI Journals' : ((journalRow_(a.journal) || {}).name || a.journal), role: (ROLES[a.role] || {}).label || a.role, title: a.title || '',
    start: a.start, end: a.end, status: a.status, signedAt: a.signedAt || '', agreement: !!a.agreementFileId, letter: !!a.letterFileId, letterRef: a.letterRef || '',
    service: !!a.certificateFileId, resignLetter: !!((a.resignation || {}).letterFileId), resignation: resignView_(a), notice: RESIGN_NOTICE[a.role] || 0, endReason: a.endReason || '' })).reverse();
  return out;
}
/** Published articles this person wrote: the submitter, or an author with the same email. */
function myArticles_(u) {
  const e = normEmail_(u.email);
  return where_('Submissions', s => s.status === 'published' && (s.submitterId === u.id || (s.authors || []).some(a => normEmail_(a.email) === e)));
}
function my_appointmentFile(p, u) {
  const a = find_('Appointments', 'id', p.id); need_(a && (a.userId === u.id || isOffice_(u)), 'Not allowed.');
  const fid = p.kind === 'letter' ? a.letterFileId : p.kind === 'service' ? a.certificateFileId : p.kind === 'resignation' ? (a.resignation || {}).letterFileId : a.agreementFileId; need_(fid, 'This document is not available.');
  const b = DriveApp.getFileById(fid).getBlob();
  return { ok: true, name: b.getName(), mime: 'application/pdf', data: Utilities.base64Encode(b.getBytes()) };
}

// ------------------------------------------------------------ Publishing Licence and Author Agreement
const LIC_DECL = [
  ['original', 'The manuscript is original, has not been published before and is not under consideration elsewhere.'],
  ['ethics', 'The research complies with the ACRI Journals ethics policy, including ethics approval and informed consent where applicable.'],
  ['consent', 'All authors have approved the manuscript and agreed to its submission.'],
  ['guardian', 'A parent or guardian of every author under 18 has given written consent to the submission and to publication of the author\'s name, school and class.'],
  ['license', 'If accepted, the article will be published open access under the Creative Commons Attribution 4.0 International licence (CC BY 4.0), and the authors keep copyright.'],
];
function my_licence(p, u) {
  const s = sub_(p.id);
  need_(s.status === 'published', 'The licence copy is available once the article is published.');
  need_(isOffice_(u) || myArticles_(u).some(x => x.id === s.id), 'Not allowed.');
  const html = licenceHtml_(s, u);
  const blob = Utilities.newBlob(html, 'text/html', 'licence.html').getAs('application/pdf');
  const name = 'Publishing Licence - ' + s.id + '.pdf';
  return { ok: true, name: name, mime: 'application/pdf', data: Utilities.base64Encode(blob.getBytes()) };
}
function licenceHtml_(s, u) {
  const j = journalRow_(s.journal) || {}, a = (function () { try { return articleJson_(s.journal, s.id); } catch (e) { return null; } })() || {};
  const title = String(a.title || s.title || '').replace(/<[^>]+>/g, ''), year = String(a.published || s.published || today_()).slice(0, 4);
  const authors = (a.authors || s.authors || []).map(x => ((x.given || '') + ' ' + (x.family || '')).trim()).filter(String);
  const d = s.declarations || {}, sm = find_('Users', 'id', s.submitterId), doi = s.doi || a.doi || '';
  const reg = !!(s.flags || {}).doiRegistered, site = siteUrl_(), pub = (function () { try { return siteConfig_().publisherName || CFG.LEGAL_ENTITY; } catch (e) { return CFG.LEGAL_ENTITY; } })();
  const row = (k, v) => v ? '<tr><td style="padding:4px 12px 4px 0;color:#5E6875;white-space:nowrap;vertical-align:top;font-family:Arial,sans-serif;font-size:11px">' + k + '</td><td style="padding:4px 0">' + v + '</td></tr>' : '';
  const H = (t) => '<h3 style="font-family:Arial,sans-serif;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:' + (j.accent || '#0B2545') + ';margin:20px 0 6px">' + t + '</h3>';
  const declared = LIC_DECL.filter(x => d[x[0]]).map(x => '<li>' + esc_(x[1]) + '</li>').join('');
  const body =
    '<p>This document records the terms on which the article below is published in <i>' + esc_(j.name || s.journal) + '</i>. It is a copy for the authors\' records, made from the AES record of the article.</p>' +
    H('The article') + '<table cellspacing="0" cellpadding="0" style="font-size:12px;line-height:1.5">' +
      row('Title', '<b>' + esc_(title) + '</b>') + row('Authors', esc_(authors.join(', '))) + row('Journal', esc_(j.name || '') + (j.issnOnline || j.issn ? ' · e-ISSN ' + esc_(j.issnOnline || j.issn) : '')) +
      row('Article ID', esc_(s.id)) + row('Volume and issue', s.volume || a.volume ? 'Vol ' + esc_(a.volume || s.volume) + (a.issue || s.issue ? ', Issue ' + esc_(a.issue || s.issue) : '') : 'Published online ahead of an issue') +
      row('Published', esc_(a.published || s.published || '')) + row('DOI', doi ? '<a href="https://doi.org/' + esc_(doi) + '">https://doi.org/' + esc_(doi) + '</a>' + (reg ? ' (registered with DataCite through Zenodo)' : ' (reserved; registration in progress)') : '') +
      row('Version of record', '<a href="' + esc_(articleUrl_(s)) + '">' + esc_(articleUrl_(s)) + '</a>') + '</table>' +
    H('1. Licence') + '<p>The article is published open access under the <b>Creative Commons Attribution 4.0 International licence (CC BY 4.0)</b>, <a href="https://creativecommons.org/licenses/by/4.0/legalcode">creativecommons.org/licenses/by/4.0/legalcode</a>. Anyone may read, download, copy, share and adapt the article, for any purpose including commercial use, provided they give appropriate credit (authors, title, journal and DOI), link to the licence and indicate if changes were made. The licence cannot be withdrawn once given.</p>' +
    H('2. Copyright') + '<p><b>Copyright © ' + esc_(year) + ' The Authors.</b> The authors keep the copyright in the article. Material by others (for example a reproduced figure) remains under the terms stated with it.</p>' +
    H('3. What the authors gave ACRI Journals') + '<p>A non-exclusive right to publish the article as the version of record; to distribute, archive and preserve it (including on Zenodo and in long-term archives); to register and maintain its DOI and metadata; to send its metadata and full text to indexes and databases; and to make formats such as HTML, PDF and XML. ' + esc_(pub) + ' publishes ACRI Journals. No fee for this licence is paid in either direction.</p>' +
    H('4. Declarations made at submission') + (declared ? '<p>' + (sm ? esc_(nameOf_(sm)) : 'The submitting author') + ' made these declarations for all authors' + (s.submittedAt ? ' on ' + esc_(String(s.submittedAt).slice(0, 10)) : '') + ':</p><ul>' + declared + '</ul>' : '<p>No declarations are recorded for this article (for example, an article imported from an earlier system).</p>') +
    H('5. Permanence of the version of record') + '<p>Once published with a registered DOI, the article is part of the permanent scholarly record. <b>It is not unpublished or removed</b>, and the published text and PDF are not changed. Errors are handled openly by a correction, an expression of concern or a retraction, each linked to the article and its DOI, under the ACRI Journals policies on <a href="' + site + '/policies/corrections/">corrections</a>, <a href="' + site + '/policies/post-publication/">post-publication changes</a> and <a href="' + site + '/policies/withdrawal/">withdrawal</a>. In rare legal cases the full text may be hidden, but the DOI, the metadata and a notice remain.</p>' +
    H('6. Authors\' responsibilities') + '<p>The authors remain responsible for the accuracy, originality and integrity of the work and the declarations above, and agree to cooperate with the journal if questions are raised after publication.</p>' +
    '<p style="margin-top:18px;font-family:Arial,sans-serif;font-size:10.5px;color:#5E6875">Copy made for ' + esc_(nameOf_(u)) + ' on ' + esc_(today_()) + ' from the AES record. The terms of the open-access licence are those at <a href="' + site + '/policies/open-access/">' + site.replace(/^https?:\/\//, '') + '/policies/open-access/</a> and <a href="' + site + '/policies/copyright/">/policies/copyright/</a>.</p>';
  return letterheadHtml_({ journal: s.journal, docTitle: 'PUBLISHING LICENCE AND AUTHOR AGREEMENT', refLabel: s.id, bodyHtml: body, signatory: 'none', address: true });
}
