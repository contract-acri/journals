/** AES 2.6 — Integrity: policy exemptions, the authors' own account of publication, and correct article dates.
 *
 *  Policy exemptions. When an admin goes ahead against one of ACRI Journals' own rules (publishing while a manuscript
 *  is with the Ethics Committee, while a journal is suspended by JSAM, before a hosted journal meets the ISSN India
 *  requirements, or inviting a reviewer who asked not to be invited), AES asks for the reason. The rule that was set
 *  aside, the reason, who and when are kept on the manuscript (flags.exemptions), in its history, in the JSAM log,
 *  emailed to JSAM, and shown in JSAM's article record.
 *
 *  Authors' account. After publication (setting AUTHOR_SURVEY_DAYS, default 3 days; 0 = off), and whenever JSAM
 *  asks from the article record, each author is emailed a short confidential questionnaire: was the paper peer
 *  reviewed, how many reports, are the dates right, were they charged, were they asked to cite anything, how was it.
 *  Answers go only to JSAM (flags.feedback) and are checked against the record.
 */

// ------------------------------------------------------------ dates
/** Any date or timestamp → the calendar date in India (YYYY-MM-DD). '2026-12-14T18:30:00.000Z' → '2026-12-15'. */
function dateIst_(v) {
  const x = String(v || '').trim(); if (!x) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(x)) return x;
  const d = new Date(x); if (isNaN(d)) return x.slice(0, 10);
  return Utilities.formatDate(d, 'Asia/Kolkata', 'yyyy-MM-dd');
}
/** The acceptance date: the stored one, else the accept decision, else the 'accepted' history entry, else today. */
function acceptedDate_(s) {
  if (s.acceptedAt) return dateIst_(s.acceptedAt);
  if (s.decision === 'accept' && s.decisionAt) return dateIst_(s.decisionAt);
  const a = where_('Activity', x => x.subId === s.id && /^(accepted|decision)$/.test(x.action) && /accept/i.test(x.action + ' ' + x.detail)).pop();
  return a ? dateIst_(a.ts) : today_();
}

// ------------------------------------------------------------ policy exemptions
const EXEMPT_MIN = 20;
/** Run a policy check. If it fails, an admin may still go ahead with a written reason (p.exemption), which is recorded. */
function policyCheck_(u, p, s, rule, fn) {
  try { fn(); return null; }
  catch (e) {
    const msg = String(e.message || e), reason = String(p.exemption || '').trim();
    if (!isAdmin_(u)) throw e;
    if (reason.length < EXEMPT_MIN) throw new Error(msg + ' POLICY EXEMPTION: an admin can go ahead only by giving the reason (at least ' + EXEMPT_MIN + ' characters). It is recorded and shown to JSAM.');
    return recordExemption_(s, u, rule + ': ' + msg, reason);
  }
}
function recordExemption_(s, u, rule, reason) {
  const x = { ts: now_(), rule: String(rule).slice(0, 500), reason: String(reason).slice(0, 1500), by: u.id, byName: nameOf_(u) + (u._actor ? ' (acting)' : '') };
  if (s && s.id) {
    const cur = find_('Submissions', 'id', s.id) || s, f = Object.assign({}, cur.flags || {});
    f.exemptions = (Array.isArray(f.exemptions) ? f.exemptions : []).concat([x]);
    update_('Submissions', 'id', s.id, { flags: f });
    log_(s.id, u.id, 'policy_exemption', 'Rule set aside: ' + x.rule + ' · Reason: ' + x.reason);
  }
  try { insert_('JsamLog', { ref: 'EXEMPTION', ts: x.ts, caseId: '', journal: s ? s.journal : '', action: 'policy_exemption', reason: (s ? s.id + ': ' : '') + x.rule + ' · Reason: ' + x.reason, by: x.byName, byEmail: u.email, prevStatus: '', newStatus: '', letterFileId: '', notified: '' }); } catch (e) { }
  try { sendMail_(jsamEmail_(), '[JSAM] Policy exemption' + (s ? ': ' + s.id : ''), emailShell_('', 'JSAM', '<p><b>' + esc_(x.byName) + '</b> went ahead against an ACRI Journals rule' + (s ? ' on <b>' + esc_(s.id) + '</b>' : '') + '.</p><p><b>Rule:</b> ' + esc_(x.rule) + '</p><p><b>Reason given:</b> ' + esc_(x.reason) + '</p>' + (s ? '<p><a href="' + jsamUrl_('record?q=' + encodeURIComponent(s.id)) + '">Open the article record in JSAM</a></p>' : '')), { together: true }); } catch (e) { }
  return x;
}

// ------------------------------------------------------------ the authors' account (questionnaire)
const EXP_Q = {
  reviewed: { q: 'Was your manuscript sent out for peer review?', a: { yes: 'Yes', no: 'No', unsure: 'I am not sure' } },
  reports: { q: 'How many reviewer reports did you receive?', a: { '0': 'None', '1': 'One', '2': 'Two', '3': 'Three or more', unsure: 'I am not sure' } },
  dates: { q: 'Are the received, accepted and published dates on your article correct?', a: { yes: 'Yes', no: 'No', unsure: 'I am not sure' } },
  paid: { q: 'Were you asked to pay anything (a fee, a "processing charge" or a donation)?', a: { no: 'No', yes: 'Yes' } },
  cite: { q: 'Were you asked to cite particular papers that you did not think were needed?', a: { no: 'No', yes: 'Yes' } },
  rating: { q: 'Overall, how was your experience with the journal?', a: { '5': 'Excellent', '4': 'Good', '3': 'Fair', '2': 'Poor', '1': 'Very poor' } },
};
/** Email each author of a published article a personal questionnaire link. Returns how many were sent. */
function expSend_(s, byName) {
  const j = journalRow_(s.journal), f = Object.assign({}, s.flags || {}), tokens = Object.assign({}, f.expTokens || {});
  const emails = {}; (s.authors || []).forEach(a => { const e = normEmail_(a.email); if (e) emails[e] = ((a.given || '') + ' ' + (a.family || '')).trim(); });
  const sm = find_('Users', 'id', s.submitterId); if (sm) emails[normEmail_(sm.email)] = emails[normEmail_(sm.email)] || nameOf_(sm);
  let n = 0;
  Object.keys(emails).forEach(e => {
    let t = Object.keys(tokens).find(k => tokens[k].email === e && !tokens[k].done);
    if (!t) { t = token_(); tokens[t] = { email: e, name: emails[e], sent: now_() }; } else tokens[t].sent = now_();
    sendMail_(e, 'Your article in ' + j.name + ': a short confidential question from JSAM', emailShell_(j.accent, j.name,
      '<p>Dear ' + esc_(emails[e] || 'author') + ',</p><p>Your article <b>' + esc_(String(s.title || '').replace(/<[^>]+>/g, '')) + '</b> (' + esc_(s.id) + ') was published in ' + esc_(j.name) + '.</p>' +
      '<p>JSAM, the committee that keeps the standards of every ACRI journal, asks each author six short questions about how the article was handled (peer review, dates, fees). It takes about a minute. <b>Your answers go only to JSAM, not to the editors of the journal.</b></p>' +
      '<p><a href="' + portalUrl_('experience?t=' + t) + '" style="display:inline-block;background:#0B2545;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">Answer the questions</a></p>' +
      '<p style="color:#5E6875;font-size:13px">Thank you. If anything did not go as our policies describe, please tell us: it helps keep every ACRI journal trustworthy.</p>'),
      { from: systemFrom_(), fromName: 'JSAM · ACRI Journals', replyTo: jsamEmail_() });
    n++;
  });
  f.expTokens = tokens; f.expAskedAt = now_(); f.expAskedBy = byName || 'AES (automatic)';
  update_('Submissions', 'id', s.id, { flags: f });
  log_(s.id, 'system', 'jsam_author_questionnaire', 'Questionnaire emailed to ' + n + ' author(s)' + (byName ? ' at the request of ' + byName : ''));
  return n;
}
/** Daily: ask the authors of articles published AUTHOR_SURVEY_DAYS ago (once). */
function experienceTick() {
  const days = Number(prop_('AUTHOR_SURVEY_DAYS', '3'));
  if (!(days > 0)) return;
  const cut = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10), since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  where_('Submissions', s => s.status === 'published' && !(s.flags || {}).expAskedAt && dateIst_(s.published) <= cut && dateIst_(s.published) >= since)
    .slice(0, 20).forEach(s => { try { expSend_(s, ''); } catch (e) { console.error('experience', s.id, e); } });
}
function expFind_(t) {
  need_(t && /^[A-Za-z0-9_-]{10,}$/.test(String(t)), 'This link is not valid.');
  const s = all_('Submissions').find(x => x.flags && x.flags.expTokens && x.flags.expTokens[t]);
  need_(s, 'This link is not valid or has been replaced by a newer one.');
  return { s: s, me: s.flags.expTokens[t] };
}
function public_experience(p) {
  const r = expFind_(p.t), s = r.s, j = journalRow_(s.journal);
  if (p.op !== 'submit') return { ok: true, id: s.id, title: String(s.title || '').replace(/<[^>]+>/g, ''), journal: j.name, name: r.me.name, done: !!r.me.done, questions: EXP_Q };
  need_(!r.me.done, 'You have already answered. Thank you.');
  const ans = {}; Object.keys(EXP_Q).forEach(k => { const v = String((p.answers || {})[k] || ''); need_(EXP_Q[k].a[v], 'Please answer: ' + EXP_Q[k].q); ans[k] = v; });
  const fb = { ts: now_(), email: r.me.email, name: r.me.name, answers: ans, comment: String(p.comment || '').trim().slice(0, 3000) };
  const cur = find_('Submissions', 'id', s.id), f = Object.assign({}, cur.flags || {});
  f.feedback = (Array.isArray(f.feedback) ? f.feedback : []).concat([fb]);
  f.expTokens = Object.assign({}, f.expTokens); f.expTokens[p.t] = Object.assign({}, f.expTokens[p.t], { done: fb.ts });
  update_('Submissions', 'id', s.id, { flags: f });
  const worry = expConcerns_(fb, cur);
  if (worry.length) { try { sendMail_(jsamEmail_(), '[JSAM] An author raised a concern: ' + s.id, emailShell_('', 'JSAM', '<p>' + esc_(fb.name || 'An author') + ' answered the JSAM questionnaire for <b>' + esc_(s.id) + '</b>:</p><ul>' + worry.map(w => '<li>' + esc_(w) + '</li>').join('') + '</ul>' + (fb.comment ? '<p><b>Comment:</b> ' + esc_(fb.comment) + '</p>' : '') + '<p><a href="' + jsamUrl_('record?q=' + encodeURIComponent(s.id)) + '">Open the article record in JSAM</a></p>'), { together: true }); } catch (e) { } }
  return { ok: true, message: 'Thank you. Your answers have been sent to JSAM.' };
}
/** What in an author's answers contradicts the record or the policies. */
function expConcerns_(fb, s) {
  const a = fb.answers || {}, out = [], reviewed = where_('Reviews', r => r.subId === s.id && r.status === 'submitted').length;
  if (a.reviewed === 'no') out.push('Says the manuscript was not sent for peer review' + (reviewed ? ' (AES has ' + reviewed + ' submitted report(s))' : '') + '.');
  if (a.reports && a.reports !== 'unsure' && Number(a.reports) !== Math.min(3, reviewed) && !(a.reports === '3' && reviewed >= 3)) out.push('Says they received ' + EXP_Q.reports.a[a.reports].toLowerCase() + ' reviewer report(s); AES has ' + reviewed + '.');
  if (a.dates === 'no') out.push('Says the dates on the article are not correct.');
  if (a.paid === 'yes') out.push('Says they were asked to pay (ACRI Journals charges no fees).');
  if (a.cite === 'yes') out.push('Says they were asked to cite particular papers.');
  if (Number(a.rating) <= 2) out.push('Rates the experience ' + EXP_Q.rating.a[a.rating].toLowerCase() + '.');
  return out;
}
/** JSAM: email the authors of this article the questionnaire now. */
function jsam_askAuthors(p, u) {
  const role = needJsam_(u, true);
  const s = sub_(p.id); need_(s.status === 'published', 'Only published articles.');
  const n = expSend_(s, nameOf_(u));
  insert_('JsamLog', { ref: 'RECORD', ts: now_(), caseId: p.caseId || '', journal: s.journal, action: 'authors_asked', reason: 'Authors of ' + s.id + ' asked about the handling of their article (' + n + ' email(s)).', by: nameOf_(u), byEmail: u.email, prevStatus: '', newStatus: '', letterFileId: '', notified: '' });
  return { ok: true, sent: n, message: 'Questionnaire emailed to ' + n + ' author(s). Their answers will appear in this record.' };
}

// ------------------------------------------------------------ extra detail for JSAM's article record
function jsamRecordExtra_(out, s, role) {
  if (!s) return;
  const f = s.flags || {}, users = {}; all_('Users').forEach(x => users[x.id] = x);
  out.exemptions = (f.exemptions || []).map(x => ({ ts: x.ts, rule: x.rule, reason: x.reason, by: x.byName }));
  const d = s.declarations || {};
  out.authorShared = {
    declarations: (typeof LIC_DECL !== 'undefined' ? LIC_DECL : []).filter(x => x[0] !== 'guardian' || d.guardian !== undefined).map(x => ({ text: x[1], given: !!d[x[0]] })),
    statements: ['contributions', 'conflicts', 'funding', 'dataSharing', 'ethicsStatement', 'aiUse', 'acknowledgments', 'preprint', 'supervisor'].filter(k => d[k]).map(k => ({ k: k, text: String(d[k]).slice(0, 2000) })),
    ethicsFlag: d.ethics && typeof d.ethics === 'object' ? d.ethics : null,
    proof: where_('Activity', a => a.subId === s.id && /proof_(approved|corrections)|proof_response/.test(a.action)).map(a => ({ ts: a.ts, text: a.detail })),
  };
  out.ethicsDetail = where_('EthicsCases', e => e.subId === s.id).map(e => ({
    ref: e.ref, status: EC_STATUS[e.status] || e.status, raised: e.created, raisedRole: e.raisedRole || '', reason: e.reason || '',
    decision: EC_DECIDED[e.decision] || e.decision || '', conditions: e.conditions || '', decidedBy: e.decidedBy ? (users[e.decidedBy] ? nameOf_(users[e.decidedBy]) : e.decidedBy) : '', decidedAt: e.decidedAt || '', letterRef: e.letterRef || '',
    authorNote: e.authorNote || '',
    comments: (Array.isArray(e.comments) ? e.comments : []).map(c => ({ ts: c.ts, name: c.name || (users[c.by] ? nameOf_(users[c.by]) : ''), text: String(c.text || '').slice(0, 2000), toAuthor: !!c.toAuthor })),
    votes: Object.keys(e.votes || {}).map(k => ({ name: e.votes[k].name, rec: EC_DECISIONS[e.votes[k].rec] || e.votes[k].rec, ts: e.votes[k].ts })),
  }));
  out.feedback = (f.feedback || []).map(x => ({ ts: x.ts, name: x.name, email: role === 'admin' ? x.email : '', answers: Object.keys(x.answers || {}).map(k => ({ q: EXP_Q[k] ? EXP_Q[k].q : k, a: EXP_Q[k] && EXP_Q[k].a[x.answers[k]] || x.answers[k] })), comment: x.comment, concerns: expConcerns_(x, s) }));
  out.askedAt = f.expAskedAt || ''; out.askedBy = f.expAskedBy || '';
  out.canAsk = s.status === 'published' && role === 'admin';
  // Findings from these
  out.exemptions.forEach(x => out.findings.push({ level: 'amber', text: 'Policy exemption on ' + fmtD_(dateIst_(x.ts)) + ' by ' + x.by + ': ' + x.rule + ' Reason: ' + x.reason }));
  out.feedback.forEach(x => x.concerns.forEach(c => out.findings.push({ level: /pay|not sent for peer review|cite/.test(c) ? 'red' : 'amber', text: (x.name || 'An author') + ': ' + c })));
  if (out.feedback.length && !out.feedback.some(x => x.concerns.length)) out.findings.push({ level: 'ok', text: out.feedback.length + ' author answer(s) to the JSAM questionnaire agree with the record.' });
  if (!out.feedback.length && out.askedAt) out.findings.push({ level: 'amber', text: 'Authors were asked on ' + fmtD_(dateIst_(out.askedAt)) + '; no answers yet.' });
  if (out.ethicsDetail.some(e => !EC_CLEAR[Object.keys(EC_STATUS).find(k => EC_STATUS[k] === e.status)]) && s.status === 'published') out.findings.push({ level: 'red', text: 'Published while an Ethics Committee case was not cleared.' });
  const tops = { red: 0, amber: 1, ok: 2 };
  // "No inconsistencies" is no longer true if something was added above.
  if (out.findings.some(x => x.level !== 'ok')) out.findings = out.findings.filter(x => !/^No inconsistencies found/.test(x.text));
  out.findings.sort((a, b) => tops[a.level] - tops[b.level]);
}
