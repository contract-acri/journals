/** AES 2.6 — Act as someone (admins only).
 *
 *  An admin can open the portal as another person (an author, a reviewer, an editor, a JSAM or Ethics Committee
 *  member) to see exactly what they see, or to do a task for them when asked, e.g. upload a file they emailed in.
 *
 *  Rules
 *  - Only admins. Not as another admin, not as yourself, not as a disabled account, and not one act-as inside another.
 *  - The act-as session is a separate session that ends after 2 hours, or when the admin presses "Return to admin".
 *  - It never signs for the person: no signatures, no letters of appointment, no password or email changes.
 *  - It is recorded: the start, the end and every change made are written to the Activity log with the admin's name,
 *    and each manuscript history entry made while acting reads "… [by <admin>, acting as this person]".
 *  The session row stores scope "as:<admin id>", so no new sheet or column is needed.
 */
const ACT_HOURS = 2;
/** While a request runs under act-as: { by: <admin row>, as: <user row> }. Read by log_ (01_Db). */
let ACT_ = null;
/** Actions that would sign, authorise or change someone's sign-in. Never done on another person's behalf. */
const ACT_BLOCKED = { 'me.signature': 1, 'sig.save': 1, 'office.sig': 1, 'adm.actAs': 1, 'set.save': 1, 'adm.roles': 1 };
/** Reads are not logged one by one (the start of the session is); everything else is. */
const ACT_QUIET = /^(auth\.(me|logout)|dash|adm\.actAsEnd)$|\.(list|get|dash|stats|overview|preview|lists|contacts|campaigns|audience|readiness|sent|members|info|file|forSub|source|tools)$/;

function adm_actAs(p, u) {
  need_(isAdmin_(u), 'Only an admin can act as someone.');
  need_(!u._actor, 'You are already acting as someone. Return to admin first.');
  const t = p.userId ? find_('Users', 'id', p.userId) : find_('Users', 'email', normEmail_(p.email));
  need_(t, 'Person not found.');
  need_(t.id !== u.id, 'This is your own account.');
  t.roles = effectiveRoles_(t);
  need_(!isAdmin_(t), 'You cannot act as another admin.');
  need_(t.status !== 'disabled', 'This account is disabled.');
  const reason = String(p.reason || '').trim().slice(0, 300);
  const tok = token_(), exp = new Date(Date.now() + ACT_HOURS * 3600e3).toISOString(), scope = 'as:' + u.id;
  insert_('Sessions', { token: tok, userId: t.id, expires: exp, created: now_(), scope: scope });
  CacheService.getScriptCache().put('S:' + tok, t.id + '|' + scope, ACT_HOURS * 3600);
  insert_('Activity', { ts: now_(), subId: '', userId: u.id, action: 'act_as_start', detail: nameOf_(u) + ' started acting as ' + nameOf_(t) + ' <' + t.email + '>' + (reason ? '. Reason: ' + reason : ''), author: '' });
  const out = publicUser_(t);
  out.actingAs = { by: nameOf_(u), byEmail: u.email, until: exp };
  try { const er = ethicsRoleOf_(t); out.ethics = er ? er.role : ''; out.jsam = jsamRoleOf_(t); } catch (e) { }
  return { ok: true, token: tok, user: out, message: 'You are now acting as ' + nameOf_(t) + '. Everything you change is recorded under your name.' };
}
function adm_actAsEnd(p, u) {
  need_(u._actor, 'You are not acting as anyone.');
  const by = find_('Users', 'id', u._actor);
  insert_('Activity', { ts: now_(), subId: '', userId: u._actor, action: 'act_as_end', detail: nameOf_(by) + ' stopped acting as ' + nameOf_(u) + ' <' + u.email + '>', author: '' });
  auth_logout(p);
  return { ok: true };
}
/** Recent act-as sessions (for Admin → People). */
function adm_actAsLog(p, u) {
  need_(isAdmin_(u), 'Not allowed.');
  const items = where_('Activity', a => /^act_as/.test(a.action)).slice(-200).reverse().map(a => ({ ts: a.ts, action: a.action, detail: a.detail, subId: a.subId }));
  return { ok: true, items: items };
}
/** Called from doPost for every request made in an act-as session. */
function actAsGuard_(action, p, u) {
  const by = find_('Users', 'id', u._actor);
  if (!by) throw new Error('AUTH');
  by.roles = effectiveRoles_(by);
  if (!isAdmin_(by) || by.status === 'disabled') throw new Error('AUTH'); // the admin lost admin rights: the session ends
  need_(!ACT_BLOCKED[action], 'Not while acting as someone: signatures, letters of appointment, settings and sign-in details are only changed by the person themselves.');
  if (action === 'auth.profile') need_(!p.newPassword && p.email === undefined, 'Not while acting as someone: only the person can change their password or email.');
  ACT_ = { by: by, as: u };
  if (!ACT_QUIET.test(action)) insert_('Activity', { ts: now_(), subId: String(p.id || p.subId || ''), userId: by.id, action: 'act_as', detail: nameOf_(by) + ' as ' + nameOf_(u) + ': ' + action, author: '' });
}
