/** Production: send to GitHub → automatic conversion → proofs → publish → Zenodo DOI registration. */

function artPath_(s) { return 'content/articles/' + s.journal + '/' + s.id; }

/** Build the article metadata the converter needs (everything except the body). */
function articleMeta_(s) {
  const d = s.declarations || {};
  return {
    id: s.id, journal: s.journal, type: s.type, subject: s.subject || [], title: s.title, subtitle: s.subtitle || undefined,
    authors: (s.authors || []).map(a => ({ given: a.given, family: a.family, degrees: a.degrees || '', orcid: a.orcid || '', email: a.corresponding ? a.email : undefined, affiliations: a.affiliations || [], corresponding: !!a.corresponding })),
    affiliations: s.affiliations || [], abstract: tryJson_(s.abstract) || undefined, keywords: s.keywords || [],
    received: dateIst_(s.submittedAt), accepted: s.acceptedAt ? dateIst_(s.acceptedAt) : '', doi: s.doi || '', zenodo: s.zenodoId || '',
    volume: s.volume || '', issue: s.issue || '', license: d.licenseType || 'CC-BY-4.0', previewToken: s.previewToken,
    info: { contributions: d.contributions || '', conflicts: d.conflicts || 'None reported.', funding: d.funding || 'None reported.', ethics: d.ethicsStatement || '', dataSharing: d.dataSharing || '', aiUse: d.aiUse || '', acknowledgments: d.acknowledgments || '' },
  };
}

function prod_send(p, u) {
  need_(isOffice_(u), 'Production is handled by the editorial office.');
  const s = sub_(p.id); need_(['accepted', 'production', 'proof'].indexOf(s.status) >= 0, 'Only accepted manuscripts can go to production.');
  ethicsGate_(s, 'sent to production');
  const files = where_('Files', f => f.subId === s.id && String(f.active) !== 'false');
  const ms = files.filter(f => f.kind === 'final').pop() || files.filter(f => f.kind === 'manuscript').pop();
  need_(ms && /\.docx$/i.test(ms.name), 'No final .docx manuscript found.');
  const figs = files.filter(f => f.kind === 'final_figure');
  const useFigs = figs.length ? figs : files.filter(f => f.kind === 'figure' && String(f.version) === String(s.version));
  const token = s.previewToken || token_().slice(0, 24).toLowerCase().replace(/[^a-z0-9]/g, 'x');
  s.previewToken = token;
  const meta = Object.assign(articleMeta_(s), p.meta || {});
  const base = 'content/incoming/' + s.id + '/';
  const commit = [
    { path: base + 'meta.json', text: JSON.stringify(meta, null, 2) },
    { path: base + 'manuscript.docx', bytes: DriveApp.getFileById(ms.driveId).getBlob().getBytes() },
  ].concat(useFigs.map(f => ({ path: base + 'figures/' + f.name, bytes: DriveApp.getFileById(f.driveId).getBlob().getBytes() })));
  ghCommit_(commit, 'Production: ' + s.id + ' (' + s.title.slice(0, 60) + ')');
  update_('Submissions', 'id', s.id, { status: 'production', previewToken: token, updated: now_() });
  log_(s.id, u.id, 'sent_to_production', ms.name + ', ' + useFigs.length + ' figures', true);
  return { ok: true, message: 'Sent. The site will build the proof in about 2–4 minutes.' };
}

/** Called by the portal (and a 10-minute trigger): when the converted article exists in the repo, notify the author. */
function prod_check(p, u) {
  if (u) need_(isOffice_(u), 'Not allowed.');
  const list = p && p.id ? [sub_(p.id)] : where_('Submissions', s => s.status === 'production');
  const out = [];
  list.forEach(s => {
    if (s.status !== 'production') return;
    const a = ghRead_(artPath_(s) + '/article.json');
    if (!a) { out.push({ id: s.id, ready: false, stage: ghRead_('content/incoming/' + s.id + '/meta.json') ? 'Waiting for GitHub to convert the manuscript (check GitHub → Actions).' : 'The manuscript is not in GitHub. Click "Send to production" again.' }); return; }
    // Make sure the proof page is live before emailing.
    const live = UrlFetchApp.fetch(siteUrl_() + '/proofs/' + s.previewToken + '/', { muteHttpExceptions: true, followRedirects: true }).getResponseCode() === 200;
    if (!live) { out.push({ id: s.id, ready: false, building: true, stage: 'Converted. Waiting for the website to publish the proof page.' }); return; }
    update_('Submissions', 'id', s.id, { status: 'proof', updated: now_() });
    log_(s.id, 'system', 'proof_ready', 'Proofs sent to author', true);
    const sm = submitter_(s);
    mailTemplate_('proof', authorEmails_(s), { name: sm ? sm.given : '', id: s.id, title: s.title, link: link_(s.id) }, { journal: s.journal });
    out.push({ id: s.id, ready: true });
  });
  return { ok: true, items: out, build: u ? ghLatestRun_() : null };
}
function productionTick() { try { prod_check({}, null); } catch (e) { console.error(e); } try { doiTick_(); } catch (e) { console.error('doi', e); } try { integrityTick(); icDocTick_(); } catch (e) { console.error('integrity', e); } try { integrityIndexTick(); } catch (e) { console.error('integrity index', e); } }

/** Read / edit the converted article directly (fix a typo, a caption, an affiliation). */
function prod_source(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const s = sub_(p.id);
  return { ok: true, article: ghRead_(artPath_(s) + '/article.json'), body: ghRead_(artPath_(s) + '/body.html') };
}
function prod_saveSource(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const s = sub_(p.id);
  JSON.parse(p.article); // validate
  ghCommit_([{ path: artPath_(s) + '/article.json', text: p.article }, { path: artPath_(s) + '/body.html', text: p.body }], 'Edit: ' + s.id);
  log_(s.id, u.id, 'source_edited', p.note || 'Article source edited');
  return { ok: true };
}

function prod_publish(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const s = sub_(p.id);
  // Our own rules. An admin may go ahead against one only with a written reason, recorded and shown to JSAM (31_Integrity.gs).
  policyCheck_(u, p, s, 'JSAM standing', () => jsamGate_(s.journal, 'publish'));
  policyCheck_(u, p, s, 'Ethics Committee clearance', () => ethicsGate_(s, 'published'));
  if ((journalRow_(s.journal) || {}).partner) policyCheck_(u, p, s, 'ISSN India requirements for hosted journals', () => { const rd = hostReadiness_(s.journal); need_(rd.ready, 'This hosted journal does not yet meet the ISSN India requirements. Still needed: ' + rd.items.filter(x => x.required && !x.ok).map(x => x.label).join('; ') + '.'); });
  policyCheck_(u, p, s, 'Author approval of the proofs', () => need_(['proof', 'proof_approved'].indexOf(s.status) >= 0, 'Publish after the proofs have been sent to the author.'));
  const raw = ghRead_(artPath_(s) + '/article.json'); need_(raw, 'Converted article not found in the repository.');
  const a = JSON.parse(raw);
  a.status = 'published';
  a.published = dateIst_(p.published) || today_();
  // Every published article carries its received and accepted dates (shown on the page and at the top of the PDF).
  a.received = dateIst_(a.received) || dateIst_(s.submittedAt) || dateIst_(s.created) || a.published;
  a.accepted = dateIst_(a.accepted) || acceptedDate_(s);
  if (a.accepted > a.published) a.accepted = a.published;
  if (a.received > a.accepted) a.received = a.accepted;
  a.volume = String(p.volume || ''); a.issue = String(p.issue || '');
  if (p.elocator) a.elocator = p.elocator;
  if (p.featured !== undefined) a.featured = !!p.featured;
  a.doi = s.doi || a.doi || ''; a.zenodo = s.zenodoId || a.zenodo || '';
  delete a.previewToken;
  ghCommit_([{ path: artPath_(s) + '/article.json', text: JSON.stringify(a, null, 2) }], 'Publish: ' + s.id);
  // The DOI is registered on Zenodo automatically once the article is live (doiTick_, every 10 minutes).
  const fl = Object.assign({}, (find_('Submissions', 'id', s.id) || s).flags || {}); if (!fl.doiRegistered) Object.assign(fl, { doiPending: true, doiTries: 0, doiError: '', doiNext: new Date(Date.now() + 5 * 60e3).toISOString() });
  update_('Submissions', 'id', s.id, { status: 'published', published: a.published, volume: a.volume, issue: a.issue, updated: now_(), flags: fl });
  log_(s.id, u.id, 'published', 'Published ' + a.published + (a.volume ? ' in Vol ' + a.volume + '(' + a.issue + ')' : ' (New Online)'), true);
  const sm = submitter_(s), j = journalRow_(s.journal);
  // Certificates of Publication (AES 2.6): issued and emailed automatically once the DOI is registered on Zenodo
  // (doiRegister_), or now if Zenodo is not connected. The office can still preview, resend or revoke them.
  try { if (prop_('ZENODO_TOKEN')) certDraftsForArticle_(s.journal, s.id); else certAutoIssue_(s); } catch (e) { console.error('certificates', e); }
  mailTemplate_('published', authorEmails_(s), { name: sm ? sm.given : '', title: s.title, journal: j.name, doi: s.doi, url: articleUrl_(s), certSoon: true }, { journal: s.journal });
  try { onArticlePublished_(s); } catch (e) { console.error(e); }
  try { confOnPublished_(s); } catch (e) { console.error(e); }
  return { ok: true, message: prop_('ZENODO_TOKEN') ? 'Published. The article will be live in about 2–4 minutes, and AES registers the DOI on Zenodo automatically within about 15 minutes.' : 'Published. The article will be live in about 2–4 minutes. Zenodo is not connected, so no DOI is registered.' };
}

function prod_registerDoi(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const s = sub_(p.id); need_(s.status === 'published', 'Publish the article first.');
  const r = doiRegister_(s, u.id);
  if (!r.ok) throw new Error('Zenodo did not publish the DOI: ' + r.error);
  return { ok: true, doi: r.doi, url: r.url };
}
/** Register one article's DOI on Zenodo and record the outcome on the submission (flags.doi*).
 *  Used by the "Register DOI" button and by the automatic retry (doiTick_). Never throws. */
function doiRegister_(s, actor) {
  const f = Object.assign({}, s.flags || {});
  try {
    if (!s.zenodoId) {
      // No DOI was reserved at acceptance (e.g. Zenodo was not connected then): reserve one now.
      const z = zenodoReserve_(Object.assign({}, s, { abstract: tryJson_(s.abstract) }), journalRow_(s.journal));
      update_('Submissions', 'id', s.id, { zenodoId: z.id, doi: z.doi }); s = Object.assign({}, s, { zenodoId: z.id, doi: z.doi });
      log_(s.id, actor, 'doi_reserved', z.doi);
    }
    const r = zenodoRegister_(Object.assign({}, s, { abstract: tryJson_(s.abstract) }), journalRow_(s.journal));
    Object.assign(f, { doiRegistered: true, zenodoUrl: r.url, doiPending: false, doiError: '', doiNext: '', doiAt: now_() });
    update_('Submissions', 'id', s.id, { doi: r.doi || s.doi, flags: f });
    try { certAutoIssue_(s); } catch (e) { console.error('certificates', e); }
    log_(s.id, actor, 'doi_registered', (r.doi || s.doi) + ' ' + r.url + (r.community && r.community !== 'included' ? ' (community: ' + r.community + ')' : ''));
    // Make sure the website shows the registered DOI.
    try { const raw = ghRead_(artPath_(s) + '/article.json'); if (raw) { const a = JSON.parse(raw); if (a.doi !== (r.doi || s.doi) || String(a.zenodo || '') !== String(s.zenodoId)) { a.doi = r.doi || s.doi; a.zenodo = s.zenodoId; ghCommit_([{ path: artPath_(s) + '/article.json', text: JSON.stringify(a, null, 2) }], 'DOI registered: ' + s.id); } } } catch (e) { console.error(e); }
    return { ok: true, doi: r.doi || s.doi, url: r.url };
  } catch (e) {
    const msg = String(e.message || e).slice(0, 400), n = (Number(f.doiTries) || 0) + 1;
    // Back off: 10 min, 20, 40, 80 … up to 6 hours between tries; stop after 12 failed tries (about 2 days).
    Object.assign(f, { doiPending: n < 12, doiTries: n, doiError: msg, doiNext: new Date(Date.now() + Math.min(6 * 3600e3, 600e3 * Math.pow(2, n - 1))).toISOString() });
    update_('Submissions', 'id', s.id, { flags: f });
    log_(s.id, actor, 'doi_error', msg);
    if (n === 3 || n === 12) { try { doiAlert_(s, msg, n); } catch (x) { } }
    if (n === 12) { try { certAutoIssue_(s); } catch (x) { } } // the authors are not kept waiting for ever: certificates go out with the reserved DOI
    return { ok: false, error: msg };
  }
}
/** Runs with the production watcher (every 10 minutes): registers DOIs for published articles that are still drafts on Zenodo. */
function doiTick_() {
  if (!prop_('ZENODO_TOKEN')) return;
  const t = Date.now();
  where_('Submissions', s => s.status === 'published' && !(s.flags || {}).doiRegistered && (s.flags || {}).doiPending !== false && (s.zenodoId || (s.flags || {}).doiPending))
    .filter(s => !(s.flags || {}).doiNext || new Date(s.flags.doiNext).getTime() <= t)
    .slice(0, 3) // a few per run keeps each run well inside Apps Script's time limit
    .forEach(s => doiRegister_(s, 'system'));
}
function doiAlert_(s, msg, n) {
  const to = prop_('ADMIN_EMAILS', '').split(',').map(normEmail_).filter(Boolean).concat(networkStaffEmails_(['controller'])).filter((e, i, a) => a.indexOf(e) === i);
  if (!to.length) return;
  sendMail_(to, 'DOI not registered yet: ' + s.id, '<p>AES has tried ' + n + ' times to publish the DOI for <b>' + s.id + '</b> (' + String(s.title || '').replace(/</g, '&lt;') + ') on Zenodo.</p><p><b>Zenodo said:</b> ' + msg.replace(/</g, '&lt;') + '</p>' +
    (n >= 12 ? '<p>Automatic retries have stopped. Fix the cause, then press <b>Register DOI on Zenodo</b> on the manuscript page.</p>' : '<p>AES keeps trying automatically. You can also press <b>Register DOI on Zenodo</b> on the manuscript page.</p>') +
    '<p><a href="' + portalUrl_('ms/' + s.id) + '">Open the manuscript</a></p>');
}
function prod_reserveDoi(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const s = sub_(p.id); need_(!s.zenodoId, 'A DOI is already reserved: ' + s.doi);
  const z = zenodoReserve_(Object.assign({}, s, { abstract: tryJson_(s.abstract) }), journalRow_(s.journal));
  update_('Submissions', 'id', s.id, { zenodoId: z.id, doi: z.doi });
  log_(s.id, u.id, 'doi_reserved', z.doi);
  return { ok: true, doi: z.doi };
}
