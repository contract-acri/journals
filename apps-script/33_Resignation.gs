/** AES 2.6 — Resigning from a position (policy: /policies/resignation/).
 *
 *  Anyone holding an appointment (editorial board, editors, Editors-in-Chief, fellows, Journal Admins, the
 *  management team) can resign from My documents on their dashboard. A resignation is a right: it cannot be
 *  refused. The person chooses the last day, respecting the notice period (none for board members, reviewers'
 *  roles and fellows; 30 days for Editors-in-Chief, Senior Editors, Journal Admins and the management team, which the
 *  office may shorten). Until that day they can withdraw it. On the last day AES ends the appointment, removes the
 *  name from the website, issues the Certificate of Editorial Service and an Acceptance of Resignation letter
 *  (signed as set in Settings → Signatures), and emails both. Manuscripts they handle are listed for the office to
 *  hand over; confidentiality continues after they leave.
 */
const RESIGN_NOTICE = { eic: 30, senior: 30, jadmin: 30, mgmt: 30, controller: 30, strategist: 30 };

function resignView_(a) { const r = a.resignation || {}; return r.status ? { status: r.status, lastDay: r.lastDay, reason: r.reason || '', requested: r.requested, withdrawnAt: r.withdrawnAt || '', letterRef: r.letterRef || '' } : null; }
function handling_(a) { return a.journal === NETWORK ? [] : where_('Submissions', s => s.journal === a.journal && s.editorId === a.userId && ['with_editor', 'under_review', 'reviews_complete', 'revision', 'submitted'].indexOf(s.status) >= 0).map(s => s.id); }

/** The person: resign (or change the date). */
function my_resign(p, u) {
  need_(!u._actor, 'Not while acting as someone: only the person can resign.');
  const a = find_('Appointments', 'id', p.id); need_(a && a.userId === u.id, 'Not allowed.');
  need_(a.status === 'active', 'Only an active appointment can be resigned from.');
  const notice = RESIGN_NOTICE[a.role] || 0, today = today_(), earliest = addDaysFrom_(today, notice);
  const lastDay = dateIst_(p.lastDay) || earliest;
  need_(/^\d{4}-\d{2}-\d{2}$/.test(lastDay), 'Choose your last day.');
  need_(lastDay >= earliest, notice ? 'As ' + roleLabel_(a) + ', please give at least ' + notice + ' days\' notice: your last day can be ' + fmtD_(earliest) + ' or later. The office can agree an earlier date.' : 'Your last day cannot be in the past.');
  need_(lastDay <= String(a.end).slice(0, 10), 'Your term already ends on ' + fmtD_(a.end) + '. You do not need to resign; it will end then.');
  need_(p.confirm === true, 'Please confirm that you understand the conditions.');
  const r = { status: 'pending', lastDay: lastDay, reason: String(p.reason || '').trim().slice(0, 2000), requested: now_(), notice: notice, handling: handling_(a) };
  update_('Appointments', 'id', a.id, { resignation: r });
  const j = journalRow_(a.journal), where = a.journal === NETWORK ? 'ACRI Journals' : j.name;
  try { insert_('Activity', { ts: now_(), subId: '', userId: u.id, action: 'resignation', detail: nameOf_(u) + ' resigned as ' + roleLabel_(a) + ', ' + where + '; last day ' + lastDay + (r.reason ? '. Reason: ' + r.reason : ''), author: '' }); } catch (e) { }
  const html = (inner) => emailShell_(j && j.accent, where, inner);
  sendMail_(u.email, 'Your resignation: ' + roleLabel_(a) + ', ' + where, html('<p>Dear ' + esc_(u.given || nameOf_(u)) + ',</p><p>We have received your resignation as <b>' + esc_(roleLabel_(a)) + '</b> of <b>' + esc_(where) + '</b>. Your last day is <b>' + fmtD_(lastDay) + '</b>.</p><p>On that day your access ends, your name is removed from the website, and you receive your Certificate of Editorial Service and a letter accepting your resignation. Until then you can change your mind in AES (My documents).</p><p>Thank you for everything you have done for the journal.</p>'), { from: j ? j.noReplyEmail : systemFrom_(), fromName: (a.journal === NETWORK ? 'ACRI Journals' : j.code) + ' Editorial Office', replyTo: j ? j.officeEmail : controllerEmail_() });
  const to = officeEmails_(a.journal === NETWORK ? NETWORK : a.journal).concat(a.journal !== NETWORK && a.role !== 'eic' ? journalStaff_(a.journal, 'eic').map(x => x.email) : []);
  sendMail_(to, 'Resignation: ' + nameOf_(u) + ', ' + roleLabel_(a) + ', ' + (a.journal === NETWORK ? 'ACRI Journals' : j.code), html('<p><b>' + esc_(nameOf_(u)) + '</b> has resigned as ' + esc_(roleLabel_(a)) + ' of ' + esc_(where) + '. Last day: <b>' + fmtD_(lastDay) + '</b>.</p>' + (r.reason ? '<p><b>Reason given:</b> ' + esc_(r.reason) + '</p>' : '') + (r.handling.length ? '<p><b>Manuscripts to hand over before then:</b> ' + r.handling.map(esc_).join(', ') + '</p>' : '') + '<p><a href="' + portalUrl_('admin/team') + '">Open the editorial team in AES</a></p>'));
  return { ok: true, resignation: resignView_(Object.assign({}, a, { resignation: r })), message: 'Your resignation is recorded. Your last day is ' + fmtD_(lastDay) + '. You can withdraw it until then.' };
}
function my_resignWithdraw(p, u) {
  need_(!u._actor, 'Not while acting as someone.');
  const a = find_('Appointments', 'id', p.id); need_(a && a.userId === u.id, 'Not allowed.');
  const r = a.resignation || {}; need_(r.status === 'pending' && a.status === 'active', 'There is no resignation to withdraw.');
  update_('Appointments', 'id', a.id, { resignation: Object.assign({}, r, { status: 'withdrawn', withdrawnAt: now_() }) });
  try { insert_('Activity', { ts: now_(), subId: '', userId: u.id, action: 'resignation_withdrawn', detail: nameOf_(u) + ' withdrew their resignation as ' + roleLabel_(a), author: '' }); } catch (e) { }
  sendMail_(officeEmails_(a.journal === NETWORK ? NETWORK : a.journal), 'Resignation withdrawn: ' + nameOf_(u) + ', ' + roleLabel_(a), emailShell_('', '', '<p>' + esc_(nameOf_(u)) + ' has withdrawn their resignation and continues as ' + esc_(roleLabel_(a)) + '.</p>'));
  return { ok: true, message: 'Your resignation is withdrawn. You continue in your role.' };
}
/** The office (whoever can appoint to this role): agree an earlier last day, or end it today. */
function team_resignation(p, u) {
  const a = find_('Appointments', 'id', p.id); need_(a && canAppoint_(u, a.journal, a.role), 'Not allowed.');
  const r = a.resignation || {}; need_(r.status === 'pending', 'No resignation is pending.');
  const day = dateIst_(p.lastDay); need_(/^\d{4}-\d{2}-\d{2}$/.test(day) && day >= today_(), 'Choose a date from today.');
  update_('Appointments', 'id', a.id, { resignation: Object.assign({}, r, { lastDay: day, agreedBy: u.email, agreedAt: now_() }) });
  if (day === today_()) { resignEnd_(find_('Appointments', 'id', a.id)); return { ok: true, message: 'The resignation has taken effect today.' }; }
  return { ok: true, message: 'Last day set to ' + fmtD_(day) + '.' };
}
/** Daily (termsTick): resignations whose last day has come. */
function resignTick() {
  const t = today_();
  all_('Appointments').filter(a => a.status === 'active' && a.resignation && a.resignation.status === 'pending' && a.resignation.lastDay <= t).forEach(a => { try { resignEnd_(a); } catch (e) { console.error('resign', a.id, e); } });
}
function resignEnd_(a) {
  const r = Object.assign({}, a.resignation), x = find_('Users', 'id', a.userId), j = journalRow_(a.journal);
  const letter = resignLetter_(a, x, j, r);
  update_('Appointments', 'id', a.id, { resignation: Object.assign(r, { status: 'done', doneAt: now_(), letterRef: letter.ref, letterFileId: letter.id }) });
  // Ends the appointment, removes the name from the website, issues the Certificate of Editorial Service and emails it.
  endAppointment_(Object.assign({}, a, { end: r.lastDay }), 'Resigned' + (r.reason ? ': ' + r.reason : ''), false);
  sendMail_(x.email, 'Acceptance of your resignation', emailShell_(j && j.accent, a.journal === NETWORK ? 'ACRI Journals' : j.name, '<p>Dear ' + esc_(x.given || nameOf_(x)) + ',</p><p>Your resignation as ' + esc_(roleLabel_(a)) + ' has taken effect. The letter accepting it is attached; it is also in My documents in AES, with your Certificate of Editorial Service.</p><p>Thank you.</p>'), { attachments: [{ name: letter.name, b64: letter.b64 }] });
  const left = handling_(a);
  if (left.length) sendMail_(officeEmails_(a.journal), 'Manuscripts to reassign: ' + nameOf_(x) + ' has left', emailShell_('', '', '<p>' + esc_(nameOf_(x)) + '\'s resignation has taken effect. They were still handling: <b>' + left.map(esc_).join(', ') + '</b>. Please assign another editor.</p>'));
}
function resignLetter_(a, x, j, r) {
  const ref = nextRef_('RSG'), where = a.journal === NETWORK ? 'ACRI Journals' : j.name + ' (' + j.code + ')', name = nameOf_(x) + (x.degrees ? ', ' + x.degrees : '');
  const P = (t) => '<p>' + t + '</p>';
  const body = P('Dear ' + esc_(x.given || name) + ',') +
    P('We acknowledge and accept your resignation as <b>' + esc_(roleLabel_(a)) + '</b> of <b>' + esc_(where) + '</b>, received on ' + fmtD_(dateIst_(r.requested)) + '. Your appointment, which began on ' + fmtD_(a.start) + ', ends on <b>' + fmtD_(r.lastDay) + '</b>.') +
    P('From that date your access to AES ends and your name is removed from the journal\'s editorial team page. Your name remains, as it should, on the records of the issues and articles you worked on.') +
    P('As set out in the Editorial Agreement and the <a href="' + siteUrl_() + '/policies/resignation/">resignation policy</a>, your duty of confidentiality about manuscripts, reviewers and editorial discussions continues after you leave, and any manuscripts still in your hands are handed over to the editorial office.') +
    P('Your Certificate of Editorial Service is issued with this letter. On behalf of ACRI Journals, thank you for your service and your contribution to the journal.');
  const html = letterheadHtml_({ journal: a.journal === NETWORK ? '' : a.journal, ref: ref, date: today_(), to: name + (x.affiliation ? '\n' + x.affiliation : ''), subject: 'Acceptance of resignation: ' + roleLabel_(a), bodyHtml: body, sigs: sigsFor_('resignation') });
  const pdf = htmlToPdf_(html, 'Acceptance of Resignation - ' + (x.family || x.email) + ' - ' + ref.replace(/\//g, '-') + '.pdf', lettersFolder_('Letters of Appointment'));
  registerDoc_({ ref: ref, type: 'letter', journal: a.journal === NETWORK ? '' : a.journal, to: x.email, subject: 'Acceptance of resignation: ' + roleLabel_(a) + ', ' + where, body: 'Last day ' + fmtD_(r.lastDay), fileId: pdf.id, by: 'system' });
  return { ref: ref, id: pdf.id, name: pdf.name, b64: pdf.b64 };
}
