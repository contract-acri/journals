/** AES 2.6 — The branded documents of ACRI Integrity: ACRI Plagiarism Report, ACRI AI Check and the submission
 *  receipt. And "Check a document": editors and editorial board members can submit any Word, PDF or PowerPoint file
 *  (a draft, a chapter, slides for a talk) and receive a receipt at once and both reports by email when ready.
 *  The HTML here is turned into PDF by Google (tables and plain CSS only).
 */
const ICB = { navy: '#0B2545', plag: '#0F766E', ai: '#6D28D9', rec: '#15803D', ink: '#15191E', mute: '#5E6875', line: '#E2E5E9' };
const IC_SRC_COL = ['#FDE68A', '#BFDBFE', '#FBCFE8', '#BBF7D0', '#DDD6FE', '#FED7AA', '#A5F3FC', '#FECACA', '#E9D5FF', '#D9F99D'];

function icShell_(accent, product, docTitle, body, footer) {
  return '<html><head><meta charset="utf-8"><style>body{font-family:Arial,Helvetica,sans-serif;color:' + ICB.ink + ';font-size:10.5pt;margin:0}' +
    'body{-webkit-print-color-adjust:exact;print-color-adjust:exact}h2{font-family:Georgia,serif;font-size:14pt;margin:18px 0 6px;color:' + ICB.navy + '}table{border-collapse:collapse}td,th{vertical-align:top}.m{color:' + ICB.mute + '}.chip{display:inline-block;padding:1px 7px;border-radius:9px;font-size:8.5pt;font-weight:bold}</style></head><body>' +
    '<table width="100%" cellpadding="0" cellspacing="0"><tr><td style="background:' + ICB.navy + ';padding:16px 22px;color:#fff">' +
    '<table width="100%"><tr><td style="color:#fff"><span style="font-family:Georgia,serif;font-size:17pt;font-weight:bold">ACRI</span><span style="color:#6FCF97;font-size:15pt"> | </span><span style="font-size:9pt;letter-spacing:3px">INTEGRITY</span><br>' +
    '<span style="font-family:Georgia,serif;font-size:20pt;font-weight:bold">' + esc_(product) + '</span></td>' +
    '<td align="right" style="color:#C9D3E0;font-size:9pt;line-height:1.5">' + docTitle + '</td></tr></table></td></tr>' +
    '<tr><td style="height:5px;background:' + accent + '"></td></tr></table>' +
    '<div style="padding:6px 22px 0">' + body + '</div>' +
    '<div style="margin:22px 22px 0;padding-top:8px;border-top:1px solid ' + ICB.line + ';font-size:8pt;color:' + ICB.mute + '">' + footer + '</div></body></html>';
}
function icBox_(rows) { return '<table width="100%" cellpadding="5" style="margin:12px 0;border:1px solid ' + ICB.line + ';background:#F7F9FB">' + rows.filter(r => r[1] !== '' && r[1] !== undefined && r[1] !== null).map(r => '<tr><td width="130" class="m" style="font-size:9pt">' + r[0] + '</td><td>' + r[1] + '</td></tr>').join('') + '</table>'; }
function icKindLabel_(k) { return { article: 'ACRI Journals article', submission: 'Manuscript submitted to AES', openalex: 'OpenAlex (title and abstract)', core: 'CORE (open-access full text)', check: 'Document checked in AES' }[k] || k; }
function icScoreCol_(v) { return v >= 25 ? '#B42318' : v >= 15 ? '#B7791F' : v >= 8 ? '#CA8A04' : '#15803D'; }

/** ACRI Plagiarism Report. */
function icPlagHtml_(s, j, P, plag, rid) {
  const W = P.words, bySrc = { article: 0, submission: 0, open: 0 };
  plag.sources.forEach(x => { if (x.kind === 'article') bySrc.article += x.pct; else if (x.kind === 'submission' || x.kind === 'check') bySrc.submission += x.pct; else bySrc.open += x.pct; });
  const r1 = (v) => Math.round(v * 10) / 10, col = icScoreCol_(plag.score);
  let body = icBox_([['Document', '<b>' + esc_(String(s.title || '').replace(/<[^>]+>/g, '')) + '</b>'], [s.version ? 'Manuscript' : 'Check', esc_(s.id) + (s.version ? ' · version ' + s.version : '')], ['Journal', j && !j.network ? esc_(j.name) : ''], ['Words checked', plag.denom.toLocaleString('en-IN') + (plag.quotedWords ? ' (plus ' + plag.quotedWords.toLocaleString('en-IN') + ' in quotation marks, not counted)' : '')], ['Checked on', aesT_(now_())]]);
  body += '<table width="100%" cellpadding="0" style="margin:6px 0 4px"><tr>' +
    '<td width="190" style="border:2px solid ' + col + ';padding:14px;text-align:center"><div style="font-size:30pt;font-weight:bold;color:' + col + '">' + plag.score + '%</div><div class="m" style="font-size:9pt">SIMILARITY INDEX</div></td><td width="16"></td>' +
    '<td><table width="100%" cellpadding="6" style="border:1px solid ' + ICB.line + '">' +
    '<tr><td>ACRI Journals articles</td><td align="right"><b>' + r1(bySrc.article) + '%</b></td></tr>' +
    '<tr><td>Manuscripts submitted to AES</td><td align="right"><b>' + r1(bySrc.submission) + '%</b></td></tr>' +
    '<tr><td>Open scholarly sources (OpenAlex' + (plag.core ? ', CORE' : '') + ')</td><td align="right"><b>' + r1(bySrc.open) + '%</b></td></tr>' +
    '<tr><td class="m" colspan="2" style="font-size:8.5pt">Each matched word counts once, for the source that matches most. References, quotations and matches of fewer than ' + IC.MIN_RUN + ' words are left out.</td></tr></table></td></tr></table>';
  body += '<h2>Sources</h2>' + (plag.sources.length ? '<table width="100%" cellpadding="6" style="border:1px solid ' + ICB.line + '">' + '<tr style="background:#F1F3F5"><th align="left" width="22">#</th><th align="left">Source</th><th align="left" width="150">Where</th><th align="right" width="55">Share</th></tr>' +
    plag.sources.slice(0, 20).map((x, i) => '<tr style="border-top:1px solid ' + ICB.line + '"><td><span style="background:' + IC_SRC_COL[i % 10] + ';padding:1px 6px;font-weight:bold">' + (i + 1) + '</span></td><td><b>' + esc_(x.title) + '</b>' + (x.year ? ' (' + esc_(String(x.year)) + ')' : '') + (x.sameAuthor ? ' <span class="chip" style="background:#E0E7FF;color:#3730A3">same submitting author</span>' : '') + (x.url ? '<br><a href="' + esc_(x.url) + '" style="color:' + ICB.plag + ';font-size:9pt">' + esc_(String(x.url).slice(0, 90)) + '</a>' : (x.key ? '<br><span class="m" style="font-size:9pt">' + esc_(x.key) + ' (confidential, editors only)</span>' : '')) + '</td><td class="m" style="font-size:9pt">' + icKindLabel_(x.kind) + '</td><td align="right"><b>' + x.pct + '%</b></td></tr>').join('') + '</table>' : '<p>No matching text was found in the sources searched.</p>');
  // Matched passages
  const owner = plag.owner, passages = [];
  plag.sources.slice(0, 10).forEach((x, si) => { let n = 0; (x.m.runs || []).forEach(r => { if (n >= 3) return; let a = r[0], b = r[1]; while (a < b && owner[a] !== si) a++; while (b > a && owner[b - 1] !== si) b--; if (b - a < IC.MIN_RUN) return; n++; passages.push({ si: si, a: a, b: b }); }); });
  if (passages.length) {
    body += '<h2>Matched passages</h2><p class="m" style="font-size:9pt;margin-top:0">Text from this document that matches a source, highlighted in the source\'s colour. Up to three passages per source.</p>';
    passages.forEach(p => { const st = W[p.a].s, en = W[p.b - 1].e, ctxA = Math.max(0, st - 80), ctxB = Math.min(P.body.length, en + 80); let mid = P.body.slice(st, en); if (mid.length > 700) mid = mid.slice(0, 700) + ' …';
      body += '<table width="100%" cellpadding="8" style="margin:6px 0;border-left:4px solid ' + IC_SRC_COL[p.si % 10].replace('#', '#') + ';background:#FAFAFA"><tr><td style="font-size:9.5pt;line-height:1.55"><span class="m">' + (ctxA > 0 ? '… ' : '') + esc_(P.body.slice(ctxA, st)) + '</span><span style="background:' + IC_SRC_COL[p.si % 10] + '">' + esc_(mid) + '</span><span class="m">' + esc_(P.body.slice(en, ctxB)) + ' …</span><br><span style="font-size:8.5pt;font-weight:bold">Source ' + (p.si + 1) + ': ' + esc_(plag.sources[p.si].title).slice(0, 120) + ' · ' + (p.b - p.a) + ' words</span></td></tr></table>'; });
  }
  body += '<h2>What was searched</h2>' + (plag.before ? '<p style="font-size:9.5pt;background:#F1F5F9;padding:8px 10px"><b>Checked after the fact.</b> This document was checked after it was submitted or published, so only sources that existed before ' + fmtD_(plag.before) + ' are counted. Later papers that may have copied from it are not listed as its sources.</p>' : '') + '<table width="100%" cellpadding="5" style="font-size:9.5pt">' +
    '<tr><td width="18">•</td><td>All articles published by ACRI Journals, and every manuscript submitted to AES (' + plag.indexSize.toLocaleString('en-IN') + ' documents), compared word for word. Earlier versions of this manuscript are not counted.</td></tr>' +
    '<tr><td>•</td><td>OpenAlex, the open catalogue of more than 250 million scholarly works: titles and abstracts of works found by searching ' + plag.openProbes + ' of this document\'s most distinctive sentences.' + (plag.openErr ? ' <b>OpenAlex could not be reached this time</b> (' + esc_(plag.openErr.slice(0, 80)) + ').' : '') + '</td></tr>' +
    (plag.core ? '<tr><td>•</td><td>CORE, the aggregator of open-access full texts, searched with the same sentences.</td></tr>' : '') +
    '<tr><td>•</td><td><b>Not covered:</b> subscription-only content, most books, websites and content not indexed by these sources. A low score is not proof of originality, and a high score is not proof of plagiarism: matches can be properly cited, quoted, or the authors\' own earlier work.</td></tr></table>';
  body += '<h2>How editors use this report</h2><p style="font-size:9.5pt">There is no "acceptable" percentage. The editor reads the matched passages and decides, under the ACRI Journals <a href="' + siteUrl_() + '/policies/plagiarism/">plagiarism policy</a>, whether anything needs the authors\' attention. AES only flags documents for a closer look (at ' + prop_('INTEGRITY_FLAG_TOTAL', '20') + '% overall or ' + prop_('INTEGRITY_FLAG_SOURCE', '10') + '% from one source).</p>';
  return icShell_(ICB.plag, 'ACRI Plagiarism Report', 'Report ' + esc_(rid) + '<br>' + aesT_(now_()), body, 'ACRI Plagiarism Report · engine ' + IC.VERSION + ' · ' + esc_(rid) + ' · Confidential: prepared for the editorial assessment of this document. · How it works: ' + siteUrl_().replace(/^https?:\/\//, '') + '/tools/integrity/');
}

/** ACRI AI Check. */
function icAiHtml_(s, j, ai, aid) {
  const C = { red: ['#FEE2E2', '#991B1B', 'Look at this'], amber: ['#FEF3C7', '#92400E', 'Worth a look'], info: ['#E0F2FE', '#075985', 'For context'] };
  const st = { found: ['Found', '#15803D'], not_found: ['Not found', '#B42318'], doi_missing: ['DOI does not exist', '#B42318'], doi_mismatch: ['DOI is a different work', '#B7791F'], web: ['Web source (not checked)', ICB.mute] };
  const reds = ai.signals.filter(x => x.level === 'red').length, ambers = ai.signals.filter(x => x.level === 'amber').length;
  let body = icBox_([['Document', '<b>' + esc_(String(s.title || '').replace(/<[^>]+>/g, '')) + '</b>'], [s.version ? 'Manuscript' : 'Check', esc_(s.id) + (s.version ? ' · version ' + s.version : '')], ['Journal', j && !j.network ? esc_(j.name) : ''], ['Checked on', aesT_(now_())]]);
  body += '<table width="100%" cellpadding="12" style="margin:4px 0;border:2px solid ' + (reds ? '#B42318' : ambers ? '#B7791F' : '#15803D') + '"><tr><td><div style="font-size:15pt;font-weight:bold;color:' + (reds ? '#B42318' : ambers ? '#B7791F' : '#15803D') + '">' + (reds ? reds + ' signal' + (reds > 1 ? 's' : '') + ' to look at' : ambers ? 'Something worth a look' : 'No signals of AI misuse found') + '</div>' +
    '<div class="m" style="font-size:9pt;margin-top:4px">ACRI AI Check gives signals for the editor, not a verdict. It does not give an "AI score": tools that claim to tell AI writing from human writing are unreliable, and they flag non-native English writers far more often than others.</div></td></tr></table>';
  body += '<h2>Signals</h2>' + (ai.signals.length ? ai.signals.map(x => '<table width="100%" cellpadding="7" style="margin:5px 0;background:' + C[x.level][0] + '"><tr><td width="95"><span class="chip" style="background:#fff;color:' + C[x.level][1] + '">' + C[x.level][2] + '</span></td><td style="font-size:9.5pt;color:' + C[x.level][1] + '">' + esc_(x.text) + '</td></tr></table>').join('') : '<p>None.</p>');
  if (ai.refs.length) {
    const nf = ai.refs.filter(r => r.status !== 'found' && r.status !== 'web').length;
    body += '<h2>References checked</h2><p class="m" style="font-size:9pt;margin-top:0">' + ai.refs.length + ' references checked against Crossref and OpenAlex · ' + (ai.refs.length - nf) + ' found or web sources · ' + nf + ' to check by hand.</p><table width="100%" cellpadding="5" style="font-size:8.5pt;border:1px solid ' + ICB.line + '">' +
      ai.refs.map((r, i) => '<tr style="border-top:1px solid ' + ICB.line + '"><td width="20" class="m">' + (i + 1) + '</td><td>' + esc_(r.ref.slice(0, 260)) + (r.found && r.status !== 'found' ? '<br><span class="m">Found instead: ' + esc_(String(r.found).slice(0, 140)) + '</span>' : '') + '</td><td width="120" style="color:' + st[r.status][1] + ';font-weight:bold">' + st[r.status][0] + '</td></tr>').join('') + '</table>';
  }
  const y = ai.style;
  body += '<h2>Writing style (context only)</h2><table width="100%" cellpadding="5" style="font-size:9.5pt;border:1px solid ' + ICB.line + '">' +
    '<tr><td>Sentences</td><td align="right">' + y.sentences + '</td><td class="m">Average ' + y.meanLen + ' words</td></tr>' +
    '<tr><td>Variation in sentence length</td><td align="right">' + y.variation + '</td><td class="m">Human writing usually varies more (often above 0.5)</td></tr>' +
    '<tr><td>Word variety</td><td align="right">' + y.diversity + '</td><td class="m">Different words per 100</td></tr>' +
    '<tr><td>Words AI tools favour, per 1,000</td><td align="right">' + y.favouredPer1000 + '</td><td class="m">' + esc_(y.favoured.join(', ') || 'none') + '</td></tr></table>' +
    '<p class="m" style="font-size:8.5pt">These measures describe the writing; they cannot show who or what wrote it. Careful editing, translation and non-native English produce the same patterns.</p>';
  body += '<h2>What this check does not do</h2><p style="font-size:9.5pt">It does not decide whether AI was used, and AI use declared under the <a href="' + siteUrl_() + '/policies/ai/">ACRI Journals AI policy</a> is allowed. The editor weighs these signals, may ask the authors, and decides.</p>';
  return icShell_(ICB.ai, 'ACRI AI Check', 'Report ' + esc_(aid) + '<br>' + aesT_(now_()), body, 'ACRI AI Check · engine ' + IC.VERSION + ' · ' + esc_(aid) + ' · Confidential: prepared for the editorial assessment of this document. · How it works: ' + siteUrl_().replace(/^https?:\/\//, '') + '/tools/integrity/');
}

// ------------------------------------------------------------ Check a document (editors and board members)
function icMayRequest_(u) {
  if (isOffice_(u)) return true;
  const r = u.roles || {}; return ['eic', 'senior', 'editor', 'board'].some(k => (r[k] || []).length);
}
function icChecks_() {
  const it = icFolder_().getFilesByName('checks.json');
  if (!it.hasNext()) return { file: null, list: [] };
  const f = it.next(); let l = []; try { l = JSON.parse(f.getBlob().getDataAsString('UTF-8')) || []; } catch (e) { l = []; }
  return { file: f, list: l };
}
function icChecksSave_(c) { const s = JSON.stringify(c.list); if (c.file) c.file.setContent(s); else c.file = icFolder_().createFile('checks.json', s, 'application/json'); }
const IC_TYPES = /\.(docx?|odt|rtf|txt|pdf|pptx?|odp)$/i;
function integrity_submitDoc(p, u) {
  need_(icMayRequest_(u), 'This is for editors and editorial board members.');
  need_(!u._actor, 'Not while acting as someone.');
  const name = String(p.name || '').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 140); need_(IC_TYPES.test(name), 'Upload a Word (.docx, .doc), PDF, PowerPoint (.pptx, .ppt), OpenDocument, RTF or text file.');
  const bytes = Utilities.base64Decode(String(p.data || '')); need_(bytes.length > 100, 'The file is empty.'); need_(bytes.length <= 20 * 1024 * 1024, 'Files up to 20 MB.');
  const kinds = [].concat(p.checks || ['plag', 'ai']).filter(k => k === 'plag' || k === 'ai'); need_(kinds.length, 'Choose at least one check.');
  const title = String(p.title || name.replace(/\.\w+$/, '')).trim().slice(0, 300);
  const blob = Utilities.newBlob(bytes, p.mime || 'application/octet-stream', name);
  const text = icTextOf_(blob, name, p.mime), wc = icWordsOf_(text).length;
  need_(wc >= 100, 'Only ' + wc + ' words could be read from this file. If it is a scanned document, upload a clearer copy or a Word file.');
  const sha = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes).map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
  const c = icChecks_(), n = c.list.filter(x => String(x.submittedAt).slice(0, 4) === today_().slice(0, 4)).length + 1;
  const id = 'ACK-' + today_().replace(/-/g, '') + '-' + String(n).padStart(4, '0');
  const folder = subFolder_(icFolder_(), 'Document checks');
  const src = folder.createFile(blob.setName(id + ' - ' + name)), txt = folder.createFile(id + '.txt', text, 'text/plain');
  const rec = { id: id, by: u.id, email: u.email, name: nameOf_(u), title: title, file: name, size: bytes.length, sha256: sha, words: wc, checks: kinds, purpose: String(p.purpose || '').slice(0, 300), index: p.addToIndex === true, srcId: src.getId(), txtId: txt.getId(), submittedAt: now_(), status: 'queued' };
  const rc = htmlToPdf_(icReceiptHtml_(rec), 'ACRI Integrity Receipt - ' + id + '.pdf', folder);
  rec.receiptId = rc.id;
  c.list.push(rec); icChecksSave_(c);
  sendMail_(u.email, 'Your ACRI Integrity receipt: ' + id, emailShell_(ICB.navy, 'ACRI Integrity', '<p>Dear ' + esc_(u.given || nameOf_(u)) + ',</p><p>We have received your document for checking. Your receipt is attached.</p>' + icMailBox_(rec) + '<p>Your ' + kinds.map(k => k === 'ai' ? 'ACRI AI Check' : 'ACRI Plagiarism Report').join(' and ') + ' will be emailed to you when ready, usually within 20 minutes. You can also find ' + (kinds.length > 1 ? 'them' : 'it') + ' in AES under Integrity.</p>'), { fromName: 'ACRI Integrity', attachments: [{ name: rc.name, b64: rc.b64 }] });
  try { insert_('Activity', { ts: now_(), subId: '', userId: u.id, action: 'integrity_doc', detail: 'Document check ' + id + ': ' + title + ' (' + name + ')', author: '' }); } catch (e) { }
  return { ok: true, id: id, words: wc, receipt: { name: rc.name, mime: 'application/pdf', data: rc.b64 }, message: 'Received. Receipt ' + id + ' is in your email; the reports follow when ready.' };
}
function icMailBox_(r) { return '<table cellpadding="6" style="border:1px solid #E2E5E9;background:#F7F9FB;font-size:14px;margin:10px 0"><tr><td style="color:#5E6875">Receipt</td><td><b>' + esc_(r.id) + '</b></td></tr><tr><td style="color:#5E6875">Document</td><td>' + esc_(r.title) + '</td></tr><tr><td style="color:#5E6875">File</td><td>' + esc_(r.file) + '</td></tr><tr><td style="color:#5E6875">Submitted</td><td>' + aesT_(r.submittedAt) + '</td></tr></table>'; }
function icReceiptHtml_(r) {
  const body = '<p style="font-size:11pt;margin:14px 0 6px">This receipt confirms that the document below was received by ACRI Integrity for checking.</p>' +
    icBox_([['Receipt ID', '<b style="font-size:13pt">' + esc_(r.id) + '</b>'], ['Submitted by', esc_(r.name) + ' &lt;' + esc_(r.email) + '&gt;'], ['Submitted on', aesT_(r.submittedAt)], ['Document title', '<b>' + esc_(r.title) + '</b>'], ['File name', esc_(r.file)], ['File size', (r.size / 1024 < 1024 ? Math.round(r.size / 1024) + ' KB' : (Math.round(r.size / 1048576 * 10) / 10) + ' MB')], ['Words read', r.words.toLocaleString('en-IN')], ['Checks requested', r.checks.map(k => k === 'ai' ? 'ACRI AI Check' : 'ACRI Plagiarism Report').join(' · ')], ['Purpose', esc_(r.purpose)], ['Kept in the ACRI index', r.index ? '<b>Yes, permanently.</b> Later documents are compared with this one. Once added, a document cannot be removed from the ACRI index.' : 'No: used only for this check']]) +
    '<table width="100%" cellpadding="8" style="margin:8px 0;border:1px dashed #9AA3AE"><tr><td><div class="m" style="font-size:8.5pt;letter-spacing:1px">FILE FINGERPRINT (SHA-256)</div><div style="font-family:Courier New,monospace;font-size:9pt;word-break:break-all">' + r.sha256 + '</div><div class="m" style="font-size:8.5pt;margin-top:4px">Any change to the file, however small, gives a different fingerprint. It shows exactly which file was checked.</div></td></tr></table>' +
    '<h2>What happens next</h2><p style="font-size:10pt">The reports are emailed to you when ready, usually within 20 minutes, and are in AES under <b>Integrity</b>. The uploaded file is deleted 30 days after the check; the reports and this receipt are kept.</p>';
  return icShell_(ICB.rec, 'Submission receipt', 'Receipt ' + esc_(r.id) + '<br>' + aesT_(r.submittedAt), body, 'ACRI Integrity · Submission receipt ' + esc_(r.id) + ' · ACRI Plagiarism Report and ACRI AI Check are ACRI\'s own services for its editors and editorial boards. · ' + siteUrl_().replace(/^https?:\/\//, '') + '/tools/integrity/');
}
/** Run one queued document check (integrityTick). */
function icDocTick_() {
  const c = icChecks_(), rec = c.list.filter(x => x.status === 'queued').sort((a, b) => String(a.submittedAt).localeCompare(String(b.submittedAt)))[0];
  // housekeeping: delete uploaded files 30 days after their check
  const cut = new Date(Date.now() - 30 * 864e5).toISOString(); let changed = false;
  c.list.forEach(x => { if (x.srcId && x.doneAt && x.doneAt < cut) { try { DriveApp.getFileById(x.srcId).setTrashed(true); } catch (e) { } x.srcId = ''; x.srcDeleted = now_(); changed = true; } });
  if (!rec) { if (changed) icChecksSave_(c); return false; }
  rec.status = 'running'; icChecksSave_(c);
  try {
    const text = DriveApp.getFileById(rec.txtId).getBlob().getDataAsString('UTF-8'), P = icPrepare_(text), ix = icIndex_();
    const s = { id: rec.id, title: rec.title, version: '', journal: NETWORK, submitterId: rec.by, declarations: {} }, j = journalRow_(NETWORK), folder = subFolder_(icFolder_(), 'Document checks');
    const out = [];
    let plag = null, ai = null;
    if (rec.checks.indexOf('plag') >= 0) { plag = icPlagiarism_(s, P, ix); out.push(htmlToPdf_(icPlagHtml_(s, j, P, plag, 'APR-' + rec.id), 'ACRI Plagiarism Report - ' + rec.id + '.pdf', folder)); rec.score = plag.score; rec.plagFileId = out[out.length - 1].id; }
    if (rec.checks.indexOf('ai') >= 0) { ai = icAi_(s, P); out.push(htmlToPdf_(icAiHtml_(s, j, ai, 'AAC-' + rec.id), 'ACRI AI Check - ' + rec.id + '.pdf', folder)); rec.aiLevel = ai.level; rec.aiFileId = out[out.length - 1].id; }
    if (rec.index) { icAdd_(ix, rec.id, { kind: 'check', subId: rec.id, title: rec.title, journal: '', submitterId: rec.by, date: rec.submittedAt, url: '' }, text); icIndexSave_(ix); }
    const cur = icChecks_(), r2 = cur.list.find(x => x.id === rec.id); Object.assign(r2, rec, { status: 'done', doneAt: now_() }); icChecksSave_(cur);
    sendMail_(rec.email, 'Your ACRI Integrity reports: ' + rec.id, emailShell_(ICB.navy, 'ACRI Integrity', '<p>Your reports for <b>' + esc_(rec.title) + '</b> are ready and attached.</p>' + icMailBox_(rec) + '<table cellpadding="6" style="font-size:14px">' + (plag ? '<tr><td>ACRI Plagiarism Report</td><td><b>' + plag.score + '%</b> similarity' + (plag.sources[0] ? ' · largest source ' + plag.sources[0].pct + '%' : '') + '</td></tr>' : '') + (ai ? '<tr><td>ACRI AI Check</td><td><b>' + (ai.level === 'red' ? 'signals to look at' : ai.level === 'amber' ? 'something worth a look' : 'no signals found') + '</b></td></tr>' : '') + '</table><p style="color:#5E6875;font-size:13px">The reports are signals for your judgement, not verdicts. <a href="' + siteUrl_() + '/tools/integrity/">How the checks work</a>.</p>'), { fromName: 'ACRI Integrity', attachments: out.map(o => ({ name: o.name, b64: o.b64 })) });
    return true;
  } catch (e) {
    const cur = icChecks_(), r2 = cur.list.find(x => x.id === rec.id); Object.assign(r2, { status: 'error', error: String(e.message || e).slice(0, 300), doneAt: now_() }); icChecksSave_(cur);
    try { sendMail_(rec.email, 'Your ACRI Integrity check could not be completed: ' + rec.id, emailShell_(ICB.navy, 'ACRI Integrity', '<p>We could not complete the check of <b>' + esc_(rec.title) + '</b> (' + esc_(rec.id) + '): ' + esc_(String(e.message || e).slice(0, 200)) + '</p><p>Please try again in AES, or reply to this email.</p>'), { fromName: 'ACRI Integrity' }); } catch (x) { }
    return true;
  }
}
function integrity_myDocs(p, u) {
  need_(icMayRequest_(u), 'This is for editors and editorial board members.');
  const all = icChecks_().list, mine = isOffice_(u) && p.all ? all : all.filter(x => x.by === u.id);
  return { ok: true, items: mine.slice(-100).reverse().map(x => ({ id: x.id, title: x.title, file: x.file, words: x.words, checks: x.checks, status: x.status, error: x.error || '', submittedAt: x.submittedAt, doneAt: x.doneAt || '', score: x.score, aiLevel: x.aiLevel || '', name: x.by === u.id ? '' : x.name, plag: !!x.plagFileId, ai: !!x.aiFileId })) };
}
function integrity_docFile(p, u) {
  const r = icChecks_().list.find(x => x.id === p.id); need_(r && (r.by === u.id || isOffice_(u)), 'Not allowed.');
  const fid = p.kind === 'receipt' ? r.receiptId : p.kind === 'ai' ? r.aiFileId : r.plagFileId; need_(fid, 'Not ready yet.');
  const b = DriveApp.getFileById(fid).getBlob();
  return { ok: true, name: b.getName(), mime: 'application/pdf', data: Utilities.base64Encode(b.getBytes()) };
}
