/** AES 2.6 — ACRI Plagiarism Report and ACRI AI Check (our own, run inside AES; page: /tools/integrity/).
 *
 *  ACRI Plagiarism Report
 *  1. Text: the anonymised manuscript is converted to plain text (Google Docs conversion; OCR for PDFs). The reference
 *     list, text in quotation marks and short common phrases are left out of the score.
 *  2. Fingerprints: the text is cut into overlapping 8-word sequences (shingles), each hashed. A match is a run of at
 *     least 12 words that appears in a source.
 *  3. Sources: (a) every article ACRI Journals has published, (b) every manuscript ever submitted to AES (duplicate and
 *     re-submissions; earlier versions of the same manuscript are ignored), (c) open scholarly databases: the most
 *     distinctive sentences are searched in OpenAlex (titles and abstracts of 250M+ works) and, if a CORE key is set,
 *     in CORE (full texts of open-access papers). Candidates are compared word for word.
 *  4. Score: the share of the manuscript's words (outside quotations and references) that match a source. Each matched
 *     word is counted once, for the source that matches the most.
 *  ACRI AI Check (signals for the editor, never a verdict or an "AI %": detectors that give one are unreliable and
 *  flag non-native English writers far more often):
 *  - references that cannot be found in Crossref or OpenAlex, or DOIs that do not exist;
 *  - text left by chatbots ("as an AI language model", "regenerate response", …);
 *  - "tortured phrases" left by paraphrasing tools ("counterfeit consciousness" for "artificial intelligence");
 *  - consistency with the authors' declaration on AI use;
 *  - writing-style measures, shown as context only.
 *  Runs automatically after each submission (in productionTick, one manuscript per run) and on request. Results are
 *  kept in flags.integrity; the reports are PDFs in Drive. Editors see them; the office can share them with authors.
 */
const IC = { K: 8, MIN_RUN: 12, VERSION: '1.0', SKETCH: 200, CANDIDATES: 25, QUERIES: 12 };

// ------------------------------------------------------------ text
function icText_(fileRec) { return icTextOf_(DriveApp.getFileById(fileRec.driveId).getBlob(), fileRec.name, fileRec.mime); }
/** Plain text of a Word, PDF, PowerPoint, OpenDocument, RTF or text file (Google conversion; OCR for scanned PDFs). */
function icTextOf_(blob, name, mime) {
  name = String(name || ''); mime = String(mime || blob.getContentType() || '');
  if (/^text\/plain/.test(mime) || /\.txt$/i.test(name)) return blob.getDataAsString('UTF-8');
  const slides = /presentation|powerpoint/i.test(mime) || /\.(pptx?|odp)$/i.test(name), pdf = /pdf/i.test(mime) || /\.pdf$/i.test(name);
  const g = Drive.Files.create({ name: 'ic-' + Utilities.getUuid(), mimeType: slides ? MimeType.GOOGLE_SLIDES : MimeType.GOOGLE_DOCS }, blob, Object.assign({ supportsAllDrives: true }, pdf ? { ocrLanguage: 'en' } : {}));
  try {
    const r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + g.id + '/export?mimeType=text%2Fplain', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (r.getResponseCode() === 200) return r.getContentText('UTF-8');
    throw new Error('The file could not be converted to text (Drive export ' + r.getResponseCode() + ').');
  } finally { try { DriveApp.getFileById(g.id).setTrashed(true); } catch (e) { } }
}
function icHtmlText_(html) { return String(html || '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/(p|div|h\d|li|tr|br)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&rsquo;|&lsquo;/g, "'").replace(/&[a-z]+;/g, ' '); }
/** Split into body and references; tokenise; mark words inside quotation marks. */
function icPrepare_(raw) {
  let t = String(raw || '').replace(/\r/g, '');
  const m = t.match(/\n\s*(references|reference list|bibliography|works cited|literature cited|sources)\s*:?\s*\n/i);
  let body = t, refs = '';
  if (m) { const i = t.lastIndexOf(m[0]); if (i > t.length * 0.3) { body = t.slice(0, i); refs = t.slice(i + m[0].length); } }
  const words = [], quoted = [];
  let inQ = false;
  const re = /[“”"]|[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu; let x;
  while ((x = re.exec(body))) {
    if (/^[“”"]$/.test(x[0])) { inQ = x[0] === '“' ? true : x[0] === '”' ? false : !inQ; continue; }
    words.push({ w: x[0].toLowerCase().replace(/[’']/g, "'"), s: x.index, e: x.index + x[0].length }); quoted.push(inQ);
  }
  return { raw: t, body: body, refs: refs, words: words, quoted: quoted };
}
function icHash_(str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); }
function icShingles_(words) { const out = []; for (let i = 0; i + IC.K <= words.length; i++) out.push(icHash_(words.slice(i, i + IC.K).map(w => w.w || w).join(' '))); return out; }
function icSketch_(sh) { const u = Array.from(new Set(sh)).sort(); return u.slice(0, IC.SKETCH); }
function icWordsOf_(text) { return (String(text || '').toLowerCase().replace(/[’']/g, "'").match(/[\p{L}\p{N}][\p{L}\p{N}'-]*/gu) || []); }

// ------------------------------------------------------------ index (Drive): one text file per document + a JSON index of sketches
function icFolder_() { return subFolder_(rootFolder_(), 'AES Integrity Index'); }
function icIndex_() {
  const it = icFolder_().getFilesByName('integrity-index.json');
  if (!it.hasNext()) return { file: null, docs: {} };
  const f = it.next(); let d = {}; try { d = JSON.parse(f.getBlob().getDataAsString('UTF-8')) || {}; } catch (e) { d = {}; }
  return { file: f, docs: d };
}
function icIndexSave_(ix) { const s = JSON.stringify(ix.docs); if (ix.file) ix.file.setContent(s); else ix.file = icFolder_().createFile('integrity-index.json', s, 'application/json'); }
/** Add a document to the ACRI index. The index is permanent: an entry, once added, is never changed or removed
 *  (there is no delete). Each manuscript version is its own entry ("<id>#v<n>"). Returns false if already there. */
function icAdd_(ix, key, meta, text) {
  if (ix.docs[key]) return false;
  const folder = icFolder_(), name = key.replace(/[^\w.-]/g, '_') + '.txt';
  const it = folder.getFilesByName(name); if (it.hasNext()) it.next().setContent(text); else folder.createFile(name, text, 'text/plain');
  const sh = icShingles_(icWordsOf_(text));
  ix.docs[key] = Object.assign({}, meta, { file: name, sketch: icSketch_(sh), words: icWordsOf_(text).length, at: now_(), permanent: true });
  return true;
}
function icLoadText_(doc) { const it = icFolder_().getFilesByName(doc.file); return it.hasNext() ? it.next().getBlob().getDataAsString('UTF-8') : ''; }

// ------------------------------------------------------------ matching
/** Words of the manuscript (indices) matched by a source text, as runs of at least MIN_RUN words. */
function icMatch_(P, srcText) {
  const sw = icWordsOf_(srcText); if (sw.length < IC.K) return { idx: [], runs: [] };
  const set = {}; icShingles_(sw).forEach(h => set[h] = 1);
  const W = P.words, hit = new Uint8Array(W.length);
  for (let i = 0; i + IC.K <= W.length; i++) if (set[icHash_(W.slice(i, i + IC.K).map(w => w.w).join(' '))]) for (let k = i; k < i + IC.K; k++) hit[k] = 1;
  const runs = []; let a = -1;
  for (let i = 0; i <= W.length; i++) { if (i < W.length && hit[i]) { if (a < 0) a = i; } else if (a >= 0) { if (i - a >= IC.MIN_RUN) runs.push([a, i]); a = -1; } }
  const idx = []; runs.forEach(r => { for (let k = r[0]; k < r[1]; k++) if (!P.quoted[k]) idx.push(k); });
  return { idx: idx, runs: runs };
}
/** Distinctive sentences to search in the open databases. */
function icProbes_(P) {
  const S = P.body.split(/(?<=[.!?])\s+/).map(s => s.replace(/\s+/g, ' ').trim()).filter(s => s.length > 90 && s.length < 400 && !/\(\s*\d{4}|\[\d+\]|et al\.|https?:/i.test(s) && !/[“”"]/.test(s));
  const score = s => { const w = icWordsOf_(s); return w.filter(x => x.length > 7).length / Math.max(1, w.length) + Math.min(w.length, 30) / 60; };
  const picked = S.map((s, i) => ({ s, i, v: score(s) })).sort((a, b) => b.v - a.v).slice(0, IC.QUERIES * 2);
  // spread across the paper
  picked.sort((a, b) => a.i - b.i);
  const step = Math.max(1, Math.floor(picked.length / IC.QUERIES)); const out = [];
  for (let i = 0; i < picked.length && out.length < IC.QUERIES; i += step) out.push(icWordsOf_(picked[i].s).slice(0, 18).join(' '));
  return out;
}
function icMailto_() { return encodeURIComponent(controllerEmail_() || prop_('ADMIN_EMAILS', '').split(',')[0] || 'journals@acriindia.org.in'); }
function icFetchAll_(reqs) {
  if (!reqs.length) return [];
  try { return UrlFetchApp.fetchAll(reqs.map(r => Object.assign({ muteHttpExceptions: true }, r))).map(x => { try { return x.getResponseCode() === 200 ? JSON.parse(x.getContentText()) : null; } catch (e) { return null; } }); }
  catch (e) { return reqs.map(() => null); }
}
function icAbstract_(inv) { if (!inv) return ''; const a = []; Object.keys(inv).forEach(w => inv[w].forEach(p => a[p] = w)); return a.join(' '); }
/** Open sources: OpenAlex (titles + abstracts) and, with a key, CORE (open-access full texts). */
function icOpen_(P) {
  const probes = icProbes_(P), seen = {}, cands = [];
  const oa = icFetchAll_(probes.map(q => ({ url: 'https://api.openalex.org/works?search=' + encodeURIComponent('"' + q.split(' ').slice(0, 12).join(' ') + '"') + '&per-page=3&select=id,doi,title,publication_year,abstract_inverted_index,primary_location&mailto=' + icMailto_() })));
  oa.forEach(r => ((r && r.results) || []).forEach(w => { if (seen[w.id]) return; seen[w.id] = 1; cands.push({ kind: 'openalex', title: w.title || 'Untitled', year: w.publication_year || '', url: w.doi || w.id, text: (w.title || '') + '. ' + icAbstract_(w.abstract_inverted_index), coverage: 'title and abstract' }); }));
  const key = prop_('CORE_API_KEY', '');
  if (key) {
    const co = icFetchAll_(probes.slice(0, 8).map(q => ({ url: 'https://api.core.ac.uk/v3/search/works?limit=2&q=' + encodeURIComponent('"' + q.split(' ').slice(0, 12).join(' ') + '"'), headers: { Authorization: 'Bearer ' + key } })));
    co.forEach(r => ((r && r.results) || []).forEach(w => { const k = 'core' + w.id; if (seen[k]) return; seen[k] = 1; cands.push({ kind: 'core', title: w.title || 'Untitled', year: w.yearPublished || '', url: w.doi ? 'https://doi.org/' + w.doi : (w.downloadUrl || ('https://core.ac.uk/works/' + w.id)), text: String(w.fullText || w.abstract || '').slice(0, 300000), coverage: w.fullText ? 'full text' : 'abstract' }); }));
  }
  return { probes: probes.length, candidates: cands };
}

// ------------------------------------------------------------ the plagiarism check
/** opt.before (YYYY-MM-DD): count only sources that existed before this date. Used for papers checked after the fact
 *  (published articles, old issues), so later papers that copied FROM them are not reported as their sources. */
function icPlagiarism_(s, P, ix, opt) {
  opt = opt || {}; const before = opt.before ? String(opt.before).slice(0, 10) : '', beforeY = before ? Number(before.slice(0, 4)) : 0;
  const W = P.words, counted = W.map((w, i) => !P.quoted[i]), denom = counted.filter(Boolean).length || 1;
  const mine = {}; icShingles_(W).forEach(h => mine[h] = 1);
  // (a)+(b) ACRI articles and AES submissions, through the sketches
  const published = {}; Object.keys(ix.docs).forEach(k => { if (ix.docs[k].kind === 'article') published[ix.docs[k].subId || k] = 1; });
  const best = {};
  Object.keys(ix.docs).filter(k => k !== s.id && ix.docs[k].subId !== s.id).forEach(k => {
    const d = ix.docs[k]; if (d.kind === 'submission' && published[d.subId]) return; // the published article stands for its manuscripts
    if (before && (!d.date || String(d.date).slice(0, 10) >= before)) return; // only what existed before this paper
    const hits = (d.sketch || []).filter(h => mine[h]).length; if (!hits) return;
    const g = d.subId || k; if (!best[g] || hits > best[g].hits) best[g] = { k: k, d: d, hits: hits }; // one entry per paper (its closest version)
  });
  const internal = Object.values(best).sort((a, b) => b.hits - a.hits).slice(0, IC.CANDIDATES);
  const sources = [];
  internal.forEach(x => { const m = icMatch_(P, icLoadText_(x.d)); if (m.idx.length) sources.push({ kind: x.d.kind, key: x.k, title: x.d.title || x.k, year: String(x.d.date || '').slice(0, 4), url: x.d.url || '', journal: x.d.journal || '', sameAuthor: !!(x.d.submitterId && x.d.submitterId === s.submitterId), m: m, coverage: 'full text' }); });
  // (c) open databases
  let open = { probes: 0, candidates: [] }, openErr = '';
  try { open = icOpen_(P); } catch (e) { openErr = String(e.message || e); }
  open.candidates.forEach(c => { if (beforeY && (!c.year || Number(c.year) > beforeY)) return; const m = icMatch_(P, c.text); if (m.idx.length) sources.push(Object.assign({}, c, { text: undefined, m: m })); });
  // Each word counted once, for the source matching the most.
  sources.sort((a, b) => b.m.idx.length - a.m.idx.length);
  const owner = new Int16Array(W.length).fill(-1);
  sources.forEach((src, si) => src.m.idx.forEach(i => { if (owner[i] < 0) owner[i] = si; }));
  sources.forEach((src, si) => { src.words = 0; for (let i = 0; i < W.length; i++) if (owner[i] === si) src.words++; src.pct = Math.round(1000 * src.words / denom) / 10; });
  const matched = Array.from(owner).filter(o => o >= 0).length, score = Math.round(1000 * matched / denom) / 10;
  const list = sources.filter(x => x.words > 0);
  const quotedWords = P.quoted.filter(Boolean).length;
  return { before: before, score: score, sources: list, owner: owner, denom: denom, quotedWords: quotedWords, refsExcluded: !!P.refs, openProbes: open.probes, openErr: openErr, core: !!prop_('CORE_API_KEY', ''), indexSize: Object.keys(ix.docs).length };
}

// ------------------------------------------------------------ the AI check
const IC_LEFTOVERS = ['as an ai language model', 'as a large language model', 'i am an ai', "i'm an ai", 'regenerate response', 'as of my knowledge cutoff', 'as of my last knowledge update', 'certainly, here is', 'certainly! here is', 'here is a revised version', "i hope this helps", 'i cannot fulfill', 'i apologize for the confusion', 'insert citation', '[citation needed]', 'add relevant references', 'your name here', 'chatgpt', 'openai', 'gpt-4', 'gpt-3'];
const IC_TORTURED = { 'counterfeit consciousness': 'artificial intelligence', 'man-made consciousness': 'artificial intelligence', 'profound learning': 'deep learning', 'profound neural organization': 'deep neural network', 'counterfeit neural organization': 'artificial neural network', 'fake neural organization': 'artificial neural network', 'irregular woodland': 'random forest', 'arbitrary woodland': 'random forest', 'haphazard backwoods': 'random forest', 'choice tree': 'decision tree', 'colossal information': 'big data', 'huge information': 'big data', 'enormous information': 'big data', 'bosom peril': 'breast cancer', 'bosom malignancy': 'breast cancer', 'flag to commotion': 'signal to noise', 'mean square blunder': 'mean squared error', 'subterranean insect state': 'ant colony', 'cloud figuring': 'cloud computing', 'web of things': 'internet of things', 'irregular access memory': 'random access memory', 'straight relapse': 'linear regression', 'calculated relapse': 'logistic regression', 'backing vector machine': 'support vector machine', 'bolster vector machine': 'support vector machine', 'information mining': 'data mining', 'picture handling': 'image processing', 'common language preparing': 'natural language processing', 'characteristic language handling': 'natural language processing', 'gullible bayes': 'naive bayes', 'k-closest neighbor': 'k-nearest neighbour', 'remote sensor organize': 'wireless sensor network', 'remote sensor organization': 'wireless sensor network', 'portable organization': 'mobile network', 'store network the board': 'supply chain management', 'production network the executives': 'supply chain management', 'client relationship the executives': 'customer relationship management', 'monetary development': 'economic growth', 'gross homegrown item': 'gross domestic product', 'securities exchange': 'stock market', 'unfamiliar direct venture': 'foreign direct investment', 'corporate social obligation': 'corporate social responsibility', 'human asset the executives': 'human resource management', 'surveys': 'questionnaires', 'factual investigation': 'statistical analysis', 'relapse examination': 'regression analysis', 'speculation testing': 'hypothesis testing', 'invalid speculation': 'null hypothesis', 'standard deviation of the mean square': 'root mean square' };
const IC_FAVOURED = ['delve', 'delves', 'delving', 'tapestry', 'intricate', 'multifaceted', 'pivotal', 'underscore', 'underscores', 'realm', 'showcase', 'showcasing', 'meticulous', 'meticulously', 'commendable', 'testament', 'navigating', 'navigate', 'holistic', 'seamless', 'seamlessly', 'nuanced', 'paramount', 'leverage', 'leveraging', 'foster', 'fostering', 'bolster', 'endeavor', 'endeavour', 'groundbreaking', 'transformative', 'unwavering', 'landscape', 'notably'];

function icRefs_(refsText) {
  let lines = String(refsText || '').split(/\n+/).map(x => x.replace(/\s+/g, ' ').trim()).filter(x => x.length > 25);
  if (lines.length < 3) lines = String(refsText || '').split(/(?=\[\d+\]|\b\d{1,3}\.\s+[A-Z])/).map(x => x.replace(/\s+/g, ' ').trim()).filter(x => x.length > 25);
  return lines.slice(0, 80);
}
function icTitleSim_(a, b) { const A = icWordsOf_(a).filter(w => w.length > 3), B = {}; icWordsOf_(b).forEach(w => B[w] = 1); if (!A.length) return 0; return A.filter(w => B[w]).length / A.length; }
function icCheckRefs_(refs) {
  const out = refs.map(r => ({ ref: r.slice(0, 400), doi: ((r.match(/10\.\d{4,9}\/[^\s"<>]+/) || [])[0] || '').replace(/[.,;)\]]+$/, ''), web: /https?:\/\//i.test(r) && !/doi\.org/i.test(r), status: '' }));
  const cr = icFetchAll_(out.map(o => o.doi ? { url: 'https://api.crossref.org/works/' + encodeURIComponent(o.doi) + '?mailto=' + icMailto_() } : { url: 'https://api.crossref.org/works?rows=1&select=DOI,title,score&query.bibliographic=' + encodeURIComponent(o.ref.slice(0, 300)) + '&mailto=' + icMailto_() }));
  const retry = [];
  out.forEach((o, i) => {
    const r = cr[i];
    if (o.doi) {
      if (r && r.message) { const t = (r.message.title || [''])[0]; o.status = icTitleSim_(t, o.ref) >= 0.5 || !t ? 'found' : 'doi_mismatch'; o.found = t; }
      else o.status = 'doi_missing';
      return;
    }
    const it = r && r.message && r.message.items && r.message.items[0];
    if (it && icTitleSim_((it.title || [''])[0], o.ref) >= 0.6) { o.status = 'found'; o.found = (it.title || [''])[0]; o.doi = it.DOI; }
    else retry.push(i);
  });
  const oa = icFetchAll_(retry.map(i => ({ url: 'https://api.openalex.org/works?per-page=1&select=title,doi&search=' + encodeURIComponent(out[i].ref.replace(/\b(19|20)\d{2}\b|\d+/g, ' ').slice(0, 200)) + '&mailto=' + icMailto_() })));
  retry.forEach((i, k) => { const it = oa[k] && oa[k].results && oa[k].results[0]; if (it && icTitleSim_(it.title || '', out[i].ref) >= 0.6) { out[i].status = 'found'; out[i].found = it.title; } else out[i].status = out[i].web ? 'web' : 'not_found'; });
  return out;
}
function icAi_(s, P) {
  const text = P.body.toLowerCase(), words = P.words.map(w => w.w), n = words.length || 1, sig = [];
  const left = IC_LEFTOVERS.filter(p => text.indexOf(p) >= 0);
  if (left.length) sig.push({ level: 'red', k: 'leftovers', text: 'Text typical of chatbot output: ' + left.map(x => '"' + x + '"').join(', ') + '.' });
  const tort = Object.keys(IC_TORTURED).filter(p => p.split(' ').length > 1 && new RegExp('\\b' + p.replace(/[-]/g, '\\-') + '\\b').test(text));
  if (tort.length) sig.push({ level: tort.length > 1 ? 'red' : 'amber', k: 'tortured', text: '"Tortured phrases" left by paraphrasing tools: ' + tort.map(p => '"' + p + '" (for "' + IC_TORTURED[p] + '")').join(', ') + '.' });
  const refs = icCheckRefs_(icRefs_(P.refs));
  const bad = refs.filter(r => r.status === 'not_found' || r.status === 'doi_missing' || r.status === 'doi_mismatch');
  if (refs.length) {
    const share = bad.length / refs.length;
    if (bad.length) sig.push({ level: share >= 0.2 || refs.filter(r => r.status === 'doi_missing').length >= 2 ? 'red' : 'amber', k: 'refs', text: bad.length + ' of ' + refs.length + ' references could not be found in Crossref or OpenAlex' + (refs.filter(r => r.status === 'doi_missing').length ? ', including ' + refs.filter(r => r.status === 'doi_missing').length + ' DOI(s) that do not exist' : '') + '. Invented references are the clearest sign of careless AI use; books, reports and local sources are often simply not in these databases, so the editor should look at the list.' });
  } else sig.push({ level: 'info', k: 'refs', text: 'No reference list was found, so references could not be checked.' });
  // style, context only
  const sents = P.body.split(/(?<=[.!?])\s+/).map(x => icWordsOf_(x).length).filter(x => x > 2);
  const mean = sents.reduce((a, b) => a + b, 0) / Math.max(1, sents.length), sd = Math.sqrt(sents.reduce((a, b) => a + (b - mean) * (b - mean), 0) / Math.max(1, sents.length));
  let ttr = 0, win = 0; for (let i = 0; i + 100 <= n; i += 50) { ttr += new Set(words.slice(i, i + 100)).size / 100; win++; }
  const fav = {}; words.forEach(w => { if (IC_FAVOURED.indexOf(w) >= 0) fav[w] = (fav[w] || 0) + 1; });
  const favN = Object.values(fav).reduce((a, b) => a + b, 0), favRate = Math.round(10000 * favN / n) / 10;
  const style = { sentences: sents.length, meanLen: Math.round(mean * 10) / 10, variation: Math.round(100 * sd / Math.max(1, mean)) / 100, diversity: win ? Math.round(100 * ttr / win) / 100 : 0, favouredPer1000: favRate, favoured: Object.keys(fav).sort((a, b) => fav[b] - fav[a]).slice(0, 8).map(w => w + ' ×' + fav[w]) };
  if (favRate >= 3 && style.variation < 0.45) sig.push({ level: 'info', k: 'style', text: 'Writing style: very even sentence lengths and frequent words that AI tools favour (' + style.favoured.join(', ') + '). This is common in edited and in non-native writing too, so it is context only, never evidence.' });
  // declaration
  const d = s.declarations || {}, decl = String(d.aiUse || '').trim();
  const saysNone = !decl || /^(no|none|nil|not used|n\/a|na|we did not|the authors did not)/i.test(decl);
  if (saysNone && sig.some(x => x.level === 'red')) sig.push({ level: 'red', k: 'declaration', text: 'The authors declared ' + (decl ? '"' + decl.slice(0, 120) + '"' : 'no use of AI') + ', but the signals above suggest AI tools were used. The editor may ask the authors to explain.' });
  else if (decl && !saysNone) sig.push({ level: 'info', k: 'declaration', text: 'The authors declared use of AI: "' + decl.slice(0, 200) + '".' });
  const level = sig.some(x => x.level === 'red') ? 'red' : sig.some(x => x.level === 'amber') ? 'amber' : 'none';
  return { level: level, signals: sig, refs: refs, style: style };
}

// ------------------------------------------------------------ running
function icManuscript_(s) {
  const files = where_('Files', f => f.subId === s.id && String(f.version) === String(s.version) && String(f.active) !== 'false');
  return files.filter(f => f.kind === 'manuscript').pop() || files.filter(f => f.kind === 'full' || f.kind === 'main').pop() || null;
}
function icQueue_(id) {
  const s = find_('Submissions', 'id', id); if (!s) return;
  const f = Object.assign({}, s.flags || {}); f.integrity = Object.assign({}, f.integrity || {}, { status: 'queued', queuedAt: now_(), version: s.version });
  update_('Submissions', 'id', id, { flags: f });
}
/** productionTick: one queued manuscript per run. */
function integrityTick() {
  if (String(prop_('INTEGRITY_AUTO', 'true')) !== 'true') return;
  const start = Date.now();
  // Several per run (new versions first, then checks started from Settings), within the time limit.
  for (let n = 0; n < 4 && Date.now() - start < 150e3; n++) {
    const q = where_('Submissions', s => s.flags && s.flags.integrity && s.flags.integrity.status === 'queued').sort((a, b) => (a.flags.integrity.bulk ? 1 : 0) - (b.flags.integrity.bulk ? 1 : 0) || String(a.flags.integrity.queuedAt).localeCompare(String(b.flags.integrity.queuedAt)))[0];
    if (!q) break;
    icRun_(q, 'system');
  }
  if (Date.now() - start < 150e3) icArchiveTick_(start);
}
function icRun_(s, by) {
  const f0 = Object.assign({}, s.flags || {}), quiet = !!(f0.integrity && f0.integrity.quiet), after = s.status === 'published' || !!(f0.integrity && f0.integrity.bulk);
  f0.integrity = Object.assign({}, f0.integrity || {}, { status: 'running', startedAt: now_() });
  update_('Submissions', 'id', s.id, { flags: f0 });
  try {
    const fr = icManuscript_(s); need_(fr, 'No manuscript file in version ' + s.version + '.');
    const raw = icText_(fr); need_(icWordsOf_(raw).length > 200, 'The manuscript text could not be read (fewer than 200 words). If it is a scanned PDF, ask for a Word file.');
    const P = icPrepare_(raw), ix = icIndex_();
    // Papers checked after the fact are compared only with what existed when they were submitted.
    const plag = icPlagiarism_(s, P, ix, after ? { before: dateIst_(s.submittedAt || s.created) } : {}), ai = icAi_(s, P);
    const n = (Number((f0.integrity || {}).runs) || 0) + 1, rid = 'APR-' + s.id + '-V' + s.version + (n > 1 ? '-' + n : ''), aid = rid.replace(/^APR/, 'AAC');
    const j = journalRow_(s.journal), folder = subFolder_(icFolder_(), 'Reports');
    const pr = htmlToPdf_(icPlagHtml_(s, j, P, plag, rid), 'ACRI Plagiarism Report - ' + s.id + ' v' + s.version + '.pdf', folder);
    const ar = htmlToPdf_(icAiHtml_(s, j, ai, aid), 'ACRI AI Check - ' + s.id + ' v' + s.version + '.pdf', folder);
    const tTot = Number(prop_('INTEGRITY_FLAG_TOTAL', '20')), tOne = Number(prop_('INTEGRITY_FLAG_SOURCE', '10'));
    const flagged = plag.score >= tTot || plag.sources.some(x => x.pct >= tOne && !x.sameAuthor) || ai.level === 'red';
    // Add this manuscript to the index, so later submissions are compared with it.
    icAdd_(ix, s.id + '#v' + s.version, { kind: 'submission', subId: s.id, version: s.version, title: s.title, journal: s.journal, submitterId: s.submitterId, date: s.submittedAt || s.created, url: '' }, P.raw);
    icIndexSave_(ix);
    const cur = find_('Submissions', 'id', s.id), f = Object.assign({}, cur.flags || {});
    f.integrity = { status: 'done', ranAt: now_(), by: by, runs: n, version: s.version, engine: IC.VERSION, reportId: rid, aiId: aid, plagFileId: pr.id, aiFileId: ar.id, score: plag.score, flagged: flagged,
      sources: plag.sources.slice(0, 10).map(x => ({ kind: x.kind, title: x.title, year: x.year, url: x.url, journal: x.journal || '', pct: x.pct, sameAuthor: !!x.sameAuthor, key: x.key || '' })),
      ai: { level: ai.level, signals: ai.signals.map(x => ({ level: x.level, text: x.text })), refs: ai.refs.length, refsNotFound: ai.refs.filter(r => /not_found|doi_/.test(r.status)).length },
      words: plag.denom, shared: (f0.integrity || {}).shared || [], before: plag.before || '', afterTheFact: after };
    update_('Submissions', 'id', s.id, { flags: f });
    log_(s.id, by === 'system' ? 'system' : by, 'integrity_checked', 'ACRI Plagiarism Report ' + plag.score + '% · ACRI AI Check: ' + (ai.level === 'none' ? 'no signals' : ai.signals.filter(x => x.level !== 'info').length + ' signal(s)') + (flagged ? ' · flagged for the editor' : ''));
    if (flagged && !quiet && s.status !== 'published') { try { const to = s.editorId ? [(find_('Users', 'id', s.editorId) || {}).email] : officeEmails_(s.journal); sendMail_(to.filter(Boolean), '[' + j.code + '] Integrity check needs a look: ' + s.id, emailShell_(j.accent, j.name, '<p>The ACRI integrity checks on <b>' + esc_(s.id) + '</b> (version ' + s.version + ') need an editor to look:</p><ul>' + (plag.score >= tTot || plag.sources.some(x => x.pct >= tOne && !x.sameAuthor) ? '<li>ACRI Plagiarism Report: <b>' + plag.score + '%</b> similarity' + (plag.sources[0] ? ' (largest source ' + plag.sources[0].pct + '%: ' + esc_(plag.sources[0].title) + ')' : '') + '</li>' : '') + (ai.level === 'red' ? '<li>ACRI AI Check: ' + ai.signals.filter(x => x.level === 'red').map(x => esc_(x.text)).join('<br>') + '</li>' : '') + '</ul><p>These are signals, not decisions. ' + btn_(link_(s.id), 'Open the manuscript', j.accent) + '</p>')); } catch (e) { } }
    return f.integrity;
  } catch (e) {
    const cur = find_('Submissions', 'id', s.id), f = Object.assign({}, cur.flags || {});
    f.integrity = Object.assign({}, f.integrity || {}, { status: 'error', error: String(e.message || e).slice(0, 300), ranAt: now_() });
    update_('Submissions', 'id', s.id, { flags: f });
    log_(s.id, 'system', 'integrity_error', String(e.message || e).slice(0, 300));
    return f.integrity;
  }
}

// ------------------------------------------------------------ checking what came before ACRI Integrity
const IC_ACTIVE = ['submitted', 'returned', 'with_editor', 'under_review', 'reviews_complete', 'revision', 'accepted', 'production', 'proof', 'proof_approved'];
/** Office: queue the checks for manuscripts that have no report for their current version.
 *  scope 'active' = every manuscript still in progress (technical check onwards); 'published' = AES articles already
 *  published (reports saved for the record, no emails). Old issues not in AES get archive reports (icArchiveTick_). */
function integrity_bulk(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const scope = p.scope === 'published' ? 'published' : 'active', t = now_();
  const list = where_('Submissions', s => (scope === 'published' ? s.status === 'published' : IC_ACTIVE.indexOf(s.status) >= 0) && s.version && !((s.flags || {}).integrity && (s.flags.integrity.status === 'done' && String(s.flags.integrity.version) === String(s.version) || /queued|running/.test(s.flags.integrity.status))));
  list.forEach(s => { const f = Object.assign({}, s.flags || {}); f.integrity = Object.assign({}, f.integrity || {}, { status: 'queued', queuedAt: t, version: s.version, bulk: true, quiet: scope === 'published' }); update_('Submissions', 'id', s.id, { flags: f }); });
  let archive = 0;
  if (scope === 'published') { PropertiesService.getScriptProperties().setProperty('INTEGRITY_ARCHIVE_ON', 'true'); archive = icArchivePending_().length; }
  try { insert_('Activity', { ts: t, subId: '', userId: u.id, action: 'integrity_bulk', detail: nameOf_(u) + ' started ACRI Integrity checks for ' + list.length + (scope === 'published' ? ' published AES article(s) and ' + archive + ' older published article(s)' : ' manuscript(s) in progress'), author: '' }); } catch (e) { }
  const total = list.length + archive, hours = Math.ceil(total / 24 * 10) / 10;
  return { ok: true, queued: list.length, archive: archive, message: total ? total + ' paper(s) queued. AES checks about 4 every 10 minutes, so this takes about ' + (hours < 1 ? Math.max(10, Math.round(hours * 60)) + ' minutes' : hours + ' hours') + '.' + (scope === 'active' ? ' Editors are emailed only about manuscripts flagged for a look.' : ' Reports are saved for the record; nobody is emailed.') : 'Every paper already has its reports.' };
}
function icArchive_() {
  const it = icFolder_().getFilesByName('archive.json');
  if (!it.hasNext()) return { file: null, list: [] };
  const f = it.next(); let l = []; try { l = JSON.parse(f.getBlob().getDataAsString('UTF-8')) || []; } catch (e) { l = []; }
  return { file: f, list: l };
}
function icArchiveSave_(a) { const s = JSON.stringify(a.list); if (a.file) a.file.setContent(s); else a.file = icFolder_().createFile('archive.json', s, 'application/json'); }
/** Published articles in the index (old issues) that are not in AES and have no archive report yet. */
function icArchivePending_() {
  const ix = icIndex_(), done = {}; icArchive_().list.forEach(x => done[x.key] = 1);
  return Object.keys(ix.docs).filter(k => ix.docs[k].kind === 'article' && !done[k] && !find_('Submissions', 'id', ix.docs[k].subId || k)).map(k => Object.assign({ key: k }, ix.docs[k]));
}
/** Archive reports for old issues: same reports, saved for the record, comparing only with what came before. */
function icArchiveTick_(start) {
  if (String(prop_('INTEGRITY_ARCHIVE_ON', '')) !== 'true') return;
  const todo = icArchivePending_(); if (!todo.length) return;
  const ix = icIndex_(), folder = subFolder_(icFolder_(), 'Archive reports');
  for (const d of todo.slice(0, 3)) {
    if (Date.now() - start > 200e3) break;
    const a = icArchive_(), rec = { key: d.key, title: d.title, journal: d.journal, published: d.date || '', url: d.url || '', ranAt: now_() };
    try {
      const P = icPrepare_(icLoadText_(d)), s = { id: d.key, title: d.title, version: '', journal: d.journal, submitterId: d.submitterId || '', declarations: {}, submittedAt: d.date };
      const plag = icPlagiarism_(s, P, ix, { before: dateIst_(d.date) || today_() }), ai = icAi_(s, P), j = journalRow_(d.journal) || journalRow_(NETWORK);
      const pr = htmlToPdf_(icPlagHtml_(s, j, P, plag, 'APR-' + d.key + '-A'), 'ACRI Plagiarism Report - ' + d.key + ' (archive).pdf', folder);
      const ar = htmlToPdf_(icAiHtml_(s, j, ai, 'AAC-' + d.key + '-A'), 'ACRI AI Check - ' + d.key + ' (archive).pdf', folder);
      Object.assign(rec, { status: 'done', score: plag.score, sources: plag.sources.slice(0, 5).map(x => ({ title: x.title, pct: x.pct, kind: x.kind, url: x.url || '' })), aiLevel: ai.level, refs: ai.refs.length, refsNotFound: ai.refs.filter(r => /not_found|doi_/.test(r.status)).length, plagFileId: pr.id, aiFileId: ar.id });
    } catch (e) { Object.assign(rec, { status: 'error', error: String(e.message || e).slice(0, 200) }); }
    a.list.push(rec); icArchiveSave_(a);
  }
}
function integrity_archive(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const a = icArchive_().list, aes = where_('Submissions', s => s.status === 'published').map(s => { const it = (s.flags || {}).integrity || {}; return { key: s.id, title: String(s.title || '').replace(/<[^>]+>/g, ''), journal: s.journal, published: s.published || '', status: it.status || 'none', score: it.score, aiLevel: (it.ai || {}).level || '', inAes: true, ranAt: it.ranAt || '', plag: !!it.plagFileId, ai: !!it.aiFileId }; });
  const old = a.map(x => ({ key: x.key, title: x.title, journal: x.journal, published: x.published, status: x.status, score: x.score, aiLevel: x.aiLevel || '', error: x.error || '', inAes: false, ranAt: x.ranAt, plag: !!x.plagFileId, ai: !!x.aiFileId }));
  const pend = icArchivePending_().length, active = where_('Submissions', s => IC_ACTIVE.indexOf(s.status) >= 0), activeDone = active.filter(s => (s.flags || {}).integrity && s.flags.integrity.status === 'done' && String(s.flags.integrity.version) === String(s.version)).length;
  return { ok: true, items: aes.concat(old).sort((x, y) => String(y.published).localeCompare(String(x.published))), pending: pend, queued: where_('Submissions', s => s.flags && s.flags.integrity && s.flags.integrity.status === 'queued').length, active: active.length, activeDone: activeDone, archiveOn: String(prop_('INTEGRITY_ARCHIVE_ON', '')) === 'true' };
}
function integrity_archiveFile(p, u) {
  need_(isOffice_(u) || (u.roles && u.roles.admin), 'Not allowed.');
  const r = icArchive_().list.find(x => x.key === p.key); need_(r, 'No archive report for ' + p.key + '.');
  const fid = p.kind === 'ai' ? r.aiFileId : r.plagFileId; need_(fid, 'Not ready.');
  const b = DriveApp.getFileById(fid).getBlob();
  return { ok: true, name: b.getName(), mime: 'application/pdf', data: Utilities.base64Encode(b.getBytes()) };
}

// ------------------------------------------------------------ API
function icCanSee_(u, s) { return isOffice_(u) || isEic_(u, s.journal) || isSenior_(u, s.journal) || s.editorId === u.id; }
function integrity_run(p, u) {
  const s = sub_(p.id); need_(icCanSee_(u, s), 'Not allowed.');
  return { ok: true, integrity: icRun_(s, u.id) };
}
function integrity_file(p, u) {
  const s = sub_(p.id), it = (s.flags || {}).integrity || {};
  const shared = (it.shared || []).indexOf(p.kind) >= 0 && (s.submitterId === u.id || (s.authors || []).some(a => normEmail_(a.email) === normEmail_(u.email)));
  need_(icCanSee_(u, s) || shared, 'Not allowed.');
  const fid = p.kind === 'ai' ? it.aiFileId : it.plagFileId; need_(fid, 'The report is not ready yet.');
  const b = DriveApp.getFileById(fid).getBlob();
  return { ok: true, name: b.getName(), mime: 'application/pdf', data: Utilities.base64Encode(b.getBytes()) };
}
/** Share a report with the authors (dashboard + email). */
/** Which reports editors may share with authors (Settings → ACRI Integrity): both, plag, ai or none. */
function icShareAllowed_() { const v = String(prop_('INTEGRITY_SHARE', 'both')); return v === 'none' ? [] : v === 'plag' ? ['plag'] : v === 'ai' ? ['ai'] : ['plag', 'ai']; }
function integrity_share(p, u) {
  const s = sub_(p.id); need_(isOffice_(u) || isEic_(u, s.journal) || s.editorId === u.id, 'Not allowed.');
  const it = (s.flags || {}).integrity || {}; need_(it.status === 'done', 'Run the checks first.');
  const allowed = icShareAllowed_(); need_(allowed.length, 'Sharing integrity reports with authors is switched off in Settings.');
  const kinds = [].concat(p.kinds || ['plag']).filter(k => k === 'plag' || k === 'ai'); need_(kinds.length, 'Choose a report.');
  need_(kinds.every(k => allowed.indexOf(k) >= 0), 'Only the ' + allowed.map(k => k === 'ai' ? 'ACRI AI Check' : 'ACRI Plagiarism Report').join(' and ') + ' may be shared with authors (Settings).');
  const f = Object.assign({}, s.flags || {}); f.integrity = Object.assign({}, it, { shared: Array.from(new Set((it.shared || []).concat(kinds))), sharedAt: now_() });
  update_('Submissions', 'id', s.id, { flags: f });
  const j = journalRow_(s.journal), atts = kinds.map(k => { const b = DriveApp.getFileById(k === 'ai' ? it.aiFileId : it.plagFileId).getBlob(); return { name: b.getName(), b64: Utilities.base64Encode(b.getBytes()) }; });
  sendMail_(authorEmails_(s), '[' + j.code + '] ' + (kinds.length > 1 ? 'Integrity reports' : kinds[0] === 'ai' ? 'ACRI AI Check' : 'ACRI Plagiarism Report') + ' for ' + s.id, emailShell_(j.accent, j.name, '<p>Dear author,</p><p>The editor has shared the ' + kinds.map(k => k === 'ai' ? '<b>ACRI AI Check</b>' : '<b>ACRI Plagiarism Report</b>').join(' and ') + ' for your manuscript <b>' + esc_(s.id) + '</b>' + (p.note ? ', with this note:</p><blockquote style="border-left:3px solid #C9CED5;margin:0 0 12px;padding:4px 12px;color:#3A4350">' + esc_(p.note) + '</blockquote>' : '.</p>') + '<p>The report' + (kinds.length > 1 ? 's are' : ' is') + ' attached and in your dashboard. <a href="' + siteUrl_() + '/tools/integrity/">How these checks work</a>.</p>'), { from: j.noReplyEmail, fromName: j.code + ' Editorial Office', replyTo: j.officeEmail, attachments: atts });
  log_(s.id, u.id, 'integrity_shared', 'Shared with the authors: ' + kinds.map(k => k === 'ai' ? 'ACRI AI Check' : 'ACRI Plagiarism Report').join(', ') + (p.note ? ' · ' + p.note : ''), true);
  return { ok: true, message: 'Shared with the authors.' };
}
/** Admin: add ACRI's published articles (back issues included) to the index now, instead of waiting for the automatic job. */
function integrity_backfill(p, u) {
  need_(isAdmin_(u), 'Admins only.');
  return icBackfillArticles_(240e3);
}
/** Automatic (productionTick): keep the ACRI index complete without anyone pressing a button.
 *  1. Every published ACRI article, back issues included (from the website's source in GitHub), once a day.
 *  2. Every manuscript version already in AES that is not yet in the index (older manuscripts, from before these
 *     checks existed), a few per run, added to the index only: no report, no email. */
function integrityIndexTick() {
  const start = Date.now();
  if (String(prop_('INTEGRITY_ARTICLES_DAY', '')) !== today_()) {
    const r = icBackfillArticles_(90e3);
    if (!r.more) PropertiesService.getScriptProperties().setProperty('INTEGRITY_ARTICLES_DAY', today_());
  }
  if (Date.now() - start > 120e3) return;
  const ix = icIndex_(); let n = 0;
  const todo = where_('Submissions', s => s.status !== 'draft' && s.version && !ix.docs[s.id + '#v' + s.version] && !((s.flags || {}).integrity && /queued|running/.test(s.flags.integrity.status)) && !((s.flags || {}).integrityIndexError));
  for (const s of todo) {
    if (n >= 3 || Date.now() - start > 150e3) break;
    try {
      const fr = icManuscript_(s); if (!fr) continue;
      const raw = icText_(fr); if (icWordsOf_(raw).length < 200) throw new Error('fewer than 200 words could be read');
      icAdd_(ix, s.id + '#v' + s.version, { kind: 'submission', subId: s.id, version: s.version, title: s.title, journal: s.journal, submitterId: s.submitterId, date: s.submittedAt || s.created, url: '', backfilled: true }, raw);
      n++;
    } catch (e) { const f = Object.assign({}, s.flags || {}); f.integrityIndexError = String(e.message || e).slice(0, 200); update_('Submissions', 'id', s.id, { flags: f }); }
  }
  if (n) icIndexSave_(ix);
}
function icBackfillArticles_(budget) {
  const ix = icIndex_(), done = [], start = Date.now(), skipped = [];
  const journals = all_('Journals').map(j => j.slug).filter(Boolean);
  for (const js of journals) {
    const dirs = gh_('get', '/contents/content/articles/' + js + '?ref=' + prop_('GITHUB_BRANCH', 'main')) || [];
    for (const d of (Array.isArray(dirs) ? dirs : [])) {
      if (Date.now() - start > budget) { if (done.length) icIndexSave_(ix); return { ok: true, added: done.length, more: true, message: done.length + ' articles added. Press again for the rest (AES also continues on its own).' }; }
      if (d.type !== 'dir' || ix.docs[d.name]) continue;
      try {
        const body = ghRead_('content/articles/' + js + '/' + d.name + '/body.html'), a = JSON.parse(ghRead_('content/articles/' + js + '/' + d.name + '/article.json') || '{}');
        if (!body) { skipped.push(d.name); continue; }
        const absTxt = typeof a.abstract === 'object' ? Object.values(a.abstract || {}).join(' ') : String(a.abstract || '');
        const sub = find_('Submissions', 'id', d.name);
        icAdd_(ix, d.name, { kind: 'article', subId: d.name, title: String(a.title || '').replace(/<[^>]+>/g, ''), journal: js, submitterId: sub ? sub.submitterId : '', date: a.published || '', url: siteUrl_() + '/journals/' + js + '/fullarticle/' + d.name.toLowerCase() + '/' }, icHtmlText_(String(a.title || '') + '\n' + absTxt + '\n' + body));
        done.push(d.name);
      } catch (e) { skipped.push(d.name); }
    }
  }
  icIndexSave_(ix);
  return { ok: true, added: done.length, skipped: skipped, more: false, total: Object.keys(ix.docs).length, message: done.length + ' articles added to the index (' + Object.keys(ix.docs).length + ' documents in all).' };
}
/** The ACRI index, listed (office): every document in it, newest first. Entries cannot be removed. */
function integrity_index(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const ix = icIndex_(), q = String(p.q || '').toLowerCase().trim(), kind = p.kind || '';
  let list = Object.keys(ix.docs).map(k => Object.assign({ key: k }, ix.docs[k]));
  if (kind) list = list.filter(d => d.kind === kind);
  if (q) list = list.filter(d => (d.key + ' ' + (d.title || '') + ' ' + (d.journal || '')).toLowerCase().indexOf(q) >= 0);
  list.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const page = Math.max(0, Number(p.page) || 0), per = 50;
  return { ok: true, total: list.length, page: page, pages: Math.ceil(list.length / per), items: list.slice(page * per, page * per + per).map(d => ({ key: d.key, kind: d.kind, title: String(d.title || '').replace(/<[^>]+>/g, ''), journal: d.journal || '', version: d.version || '', words: d.words, date: d.date || '', added: d.at, url: d.url || '', backfilled: !!d.backfilled })) };
}
function integrity_status(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const ix = icIndex_(), k = Object.values(ix.docs);
  return { ok: true, documents: k.length, articles: k.filter(d => d.kind === 'article').length, submissions: k.filter(d => d.kind === 'submission').length, queued: where_('Submissions', s => s.flags && s.flags.integrity && s.flags.integrity.status === 'queued').length, core: !!prop_('CORE_API_KEY', ''), auto: String(prop_('INTEGRITY_AUTO', 'true')) === 'true' };
}
/** The view for the manuscript page (editors) and for authors (only what was shared). */
function icView_(s, role) {
  const it = (s.flags || {}).integrity; if (!it) return null;
  if (['admin', 'office', 'eic', 'editor', 'senior'].indexOf(role) >= 0) return Object.assign({}, it, { shareAllowed: icShareAllowed_() });
  const sh = it.shared || []; if (!sh.length) return null;
  return { shared: sh, status: it.status, sharedAt: it.sharedAt, score: sh.indexOf('plag') >= 0 ? it.score : undefined };
}
