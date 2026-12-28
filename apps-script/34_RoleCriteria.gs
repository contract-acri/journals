/** AES 2.6 — Role criteria (policy: /policies/roles-and-eligibility/).
 *
 *  What each listed member of an editorial team must show on the website, following the ISSN National Centre
 *  for India: designation, department, institution, complete institutional postal address, an official
 *  institutional email (not Gmail, Yahoo and the like) shown publicly, and a link to their profile on the
 *  institution's own website. Editorial Fellows are students: ISSN India does not accept students or research
 *  fellows as editorial board members, so fellows are listed separately and never counted towards the board.
 */
/** Roles that make up the editorial board in the ISSN India sense. */
const BOARD_SENSE = ['eic', 'senior', 'editor', 'board'];

/** The ISSN India essentials a listed editorial member is missing (empty = complete). */
function criteriaGaps_(a, u) {
  if (!a || BOARD_SENSE.indexOf(a.role) < 0 || !u) return [];
  const g = [], mail = u.instEmail || (PERSONAL_MAIL.test(u.email || '') ? '' : u.email);
  if (!String(u.designation || '').trim()) g.push('designation');
  if (!String(u.department || '').trim()) g.push('department');
  if (!String(u.affiliation || '').trim()) g.push('institution');
  if (String(u.instAddress || '').trim().length < 15) g.push('institutional postal address');
  if (!mail) g.push('institutional email');
  else if (String(u.showEmail) !== 'true') g.push('institutional email shown on the website');
  if (!/^https?:\/\//i.test(String(u.profileUrl || ''))) g.push('institutional profile link');
  if (a.role === 'eic' && !String(u.degrees || '').trim()) g.push('highest degree');
  return g;
}
/** Board check for a journal: complete members, international spread, no single institution dominating. */
function boardCriteria_(slug) {
  const j = journalRow_(slug) || {}, users = {}; all_('Users').forEach(x => users[x.id] = x);
  const act = activeAppointments_(slug).filter(a => BOARD_SENSE.indexOf(a.role) >= 0);
  const rows = act.map(a => ({ a: a, u: users[a.userId] || {}, gaps: criteriaGaps_(a, users[a.userId]) }));
  const complete = rows.filter(r => !r.gaps.length);
  const intl = /international/i.test(j.name || ''), abroad = complete.filter(r => r.u.country && !/^(india|in)$/i.test(String(r.u.country).trim())).length;
  const inst = {}; complete.forEach(r => { const k = String(r.u.affiliation || '').trim().toLowerCase(); if (k) inst[k] = (inst[k] || 0) + 1; });
  const top = Math.max(0, ...Object.values(inst));
  return { members: rows.length, complete: complete.length, intl: intl, abroad: abroad, topInstitution: top,
    incomplete: rows.filter(r => r.gaps.length).map(r => ({ name: ((r.u.given || '') + ' ' + (r.u.family || '')).trim() || r.u.email, role: roleLabel_(r.a), gaps: r.gaps })) };
}
