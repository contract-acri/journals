// Conferences on the website: /conferences/, /conferences/<slug>/ (with registration) and /conferences/my/ (a registrant's
// own page: cancel, and the feedback form). The data comes from content/conferences/<slug>.json, written by AES.
import fs from 'node:fs';
import path from 'node:path';

const fmtD = (iso) => iso ? new Date(String(iso).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';
const dates = (c) => { const a = String(c.start || '').slice(0, 10), b = String(c.end || a).slice(0, 10); return a === b ? fmtD(a) : fmtD(a) + ' – ' + fmtD(b); };
const MODES = { 'in-person': 'In person', online: 'Online', hybrid: 'In person and online' };

/** Small, safe Markdown: paragraphs, "- " bullets, **bold**, *italic*, [links](https://…). Input is escaped first. */
export function md(t, esc) {
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>').replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" rel="noopener">$1</a>');
  return String(t || '').trim().split(/\n\s*\n/).map(b => { const L = b.split('\n'); return L.every(l => /^\s*- /.test(l)) ? '<ul>' + L.map(l => '<li>' + inline(l.replace(/^\s*- /, '')) + '</li>').join('') + '</ul>' : '<p>' + L.map(inline).join('<br>') + '</p>'; }).join('');
}

export function loadConferences(ROOT) {
  const dir = path.join(ROOT, 'content/conferences');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (e) { return null; } })
    .filter(c => c && c.slug && c.status !== 'draft').sort((a, b) => String(b.start).localeCompare(String(a.start)));
}

export function conferencePages({ list, BASE, site, layout, esc, journals }) {
  const today = new Date().toISOString().slice(0, 10), out = [];
  const jOf = (slug) => journals.find(j => j.slug === slug);
  const upcoming = list.filter(c => c.status === 'published' && String(c.end || c.start).slice(0, 10) >= today).reverse();
  const past = list.filter(c => !upcoming.includes(c));
  const where = (c) => c.mode === 'online' ? 'Online' : [c.venue, c.city].filter(Boolean).join(', ');
  const card = (c) => `<a class="cf-card" href="/conferences/${esc(c.slug)}/"><span class="kicker">${esc(dates(c))}</span><h3>${esc(c.name)}</h3>${c.theme ? `<p class="cf-theme">${esc(c.theme)}</p>` : ''}<p class="meta">${esc(where(c))} · ${esc(MODES[c.mode] || '')}${c.status === 'cancelled' ? ' · <b>Cancelled</b>' : ''}</p>${c.stats ? `<p class="meta">${c.stats.registered} registered · ${c.stats.attended} attended${(c.stats.published || []).length ? ' · ' + c.stats.published.length + ' papers published' : ''}</p>` : ''}</a>`;

  out.push(['/conferences/', layout({ title: 'Conferences', canonical: BASE + '/conferences/', desc: 'Conferences hosted by ACRI Journals: dates, venues, programmes, registration and calls for papers, with selected papers published in ACRI journals.', body: `<div class="wrap page"><div class="page-h"><span class="kicker">ACRI Journals</span><h1>Conferences</h1><p>Conferences hosted by ACRI Journals. Register on each conference's page; papers are submitted through the ACRI Journals portal, and selected papers can go on to the peer review of an ACRI journal.</p></div>
    <h2 class="cf-h">Upcoming</h2>${upcoming.length ? `<div class="cf-grid">${upcoming.map(card).join('')}</div>` : '<p class="meta">No upcoming conferences at the moment. Subscribe to our updates at the bottom of the page to hear about the next one.</p>'}
    ${past.length ? `<h2 class="cf-h">Past</h2><div class="cf-grid">${past.map(card).join('')}</div>` : ''}</div>` }), true]);

  for (const c of list) {
    const j = c.journal ? jOf(c.journal) : null, open = c.status === 'published' && !c.stats;
    const ld = { '@context': 'https://schema.org', '@type': 'Event', name: c.name, description: c.theme || c.name, startDate: c.start, endDate: c.end || c.start,
      eventStatus: c.status === 'cancelled' ? 'https://schema.org/EventCancelled' : 'https://schema.org/EventScheduled',
      eventAttendanceMode: { online: 'https://schema.org/OnlineEventAttendanceMode', hybrid: 'https://schema.org/MixedEventAttendanceMode' }[c.mode] || 'https://schema.org/OfflineEventAttendanceMode',
      location: c.mode === 'online' ? { '@type': 'VirtualLocation', url: BASE + '/conferences/' + c.slug + '/' } : { '@type': 'Place', name: c.venue, address: c.city },
      organizer: { '@type': 'Organization', name: site.publisherName || 'ACRI Journals', url: BASE }, url: BASE + '/conferences/' + c.slug + '/' };
    if (/^free$/i.test(c.fee || '')) ld.isAccessibleForFree = true;
    const fact = (k, v) => v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : '';
    const reg = open ? `<section class="cf-reg" id="register"><h2>Register</h2><div id="cf-status" class="meta">Checking places…</div>
      <form id="cf-form" data-slug="${esc(c.slug)}" hidden><div class="cf-row"><label>Full name *<input name="name" required autocomplete="name"></label><label>Email *<input name="email" type="email" required autocomplete="email"></label></div>
      <div class="cf-row"><label>Phone <small>(optional)</small><input name="phone" autocomplete="tel"></label><label>School / institution / organisation<input name="institution" autocomplete="organization"></label></div>
      <label>I am attending as<select name="category">${(c.categories || []).map(x => `<option>${esc(x)}</option>`).join('')}</select></label>
      <label class="cf-consent"><input type="checkbox" name="consent" required> I agree that ACRI Journals uses these details only to run this conference. I understand that I will be asked for feedback 14 days after it ends, and that my registration, attendance and feedback are deleted 28 days after it ends (<a href="/policies/conferences/" target="_blank">Conferences and Events policy</a>).</label>
      <button class="btn btn-accent" type="submit">Register</button><div class="cf-msg" role="status"></div></form></section>` : '';
    const archived = c.stats ? `<section class="cf-box"><h2>After the conference</h2><dl class="cf-facts">${fact('Registered', c.stats.registered)}${fact('Attended', c.stats.attended)}${fact('Papers presented', c.stats.accepted)}${c.stats.nps != null ? fact('Net Promoter Score', c.stats.nps) : ''}</dl>
      ${(c.stats.published || []).length ? `<h3>Papers published</h3><ul>${c.stats.published.map(p => `<li><a href="${esc(String(p.url).replace(/^https?:\/\/[^/]+/, ''))}">${esc(p.title)}</a>${p.doi ? ` <span class="meta">doi:${esc(p.doi)}</span>` : ''}</li>`).join('')}</ul>` : ''}
      <p class="meta">As promised to participants, all registration, attendance and feedback details were deleted 28 days after the conference. Only these totals are kept.</p></section>` : '';
    const body = `<div class="wrap page cf">
      <div class="cf-hero"><span class="kicker">ACRI Journals · Conference</span><h1>${esc(c.name)}</h1>${c.theme ? `<p class="cf-theme">${esc(c.theme)}</p>` : ''}
      ${c.status === 'cancelled' ? '<div class="cf-cancel">This conference has been cancelled.</div>' : ''}
      <dl class="cf-facts">${fact('When', esc(dates(c)))}${fact('Where', esc(where(c)))}${fact('Format', esc(MODES[c.mode] || ''))}${fact('Fee', esc(c.fee || 'Free'))}${open && c.regClose ? fact('Registration closes', esc(fmtD(c.regClose))) : ''}${c.papers && c.paperDeadline ? fact('Papers due', esc(fmtD(c.paperDeadline))) : ''}</dl>
      ${open ? `<p><a class="btn btn-accent" href="#register">Register</a>${c.papers ? ` <a class="btn btn-ghost" id="cf-paperbtn" href="/portal/#/conferences?c=${esc(c.slug)}">Submit a paper</a>` : ''}</p>` : ''}</div>
      <div class="cf-cols"><div class="prose">
        ${c.description ? `<h2>About</h2>${md(c.description, esc)}` : ''}
        ${(c.tracks || []).length ? `<h2>Tracks</h2><ul>${c.tracks.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
        ${c.schedule ? `<h2>Programme</h2>${md(c.schedule, esc)}` : ''}
        ${(c.speakers || []).length ? `<h2>Speakers</h2><ul class="cf-spk">${c.speakers.map(s => `<li><b>${esc(s.name)}</b>${s.role ? `<span>${esc(s.role)}</span>` : ''}</li>`).join('')}</ul>` : ''}
        ${c.papers ? `<h2>Call for papers</h2><p>Submit your paper through the ACRI Journals portal with a free ACRI One account${c.paperDeadline ? ` by <b>${esc(fmtD(c.paperDeadline))}</b>` : ''}: title, abstract, authors and the paper as a Word or PDF file. The organisers will let you know whether it is accepted for presentation.</p>${j ? `<p>Accepted papers may be invited to <a href="/journals/${j.slug}/">${esc(j.name)}</a>. There they go through the journal's normal double-blind peer review: acceptance at the conference is not acceptance by the journal.</p>` : ''}<p><a class="btn btn-ghost" href="/portal/#/conferences?c=${esc(c.slug)}">Submit a paper →</a></p>` : ''}
        ${archived}
      </div><aside>${reg}<div class="cf-box"><h3>Contact</h3><p><a href="mailto:${esc(c.contactEmail || site.officeEmail || '')}">${esc(c.contactEmail || site.officeEmail || '')}</a></p><p class="meta">Your data: registration details are used only for this conference and deleted 28 days after it ends.</p></div></aside></div></div>
      <script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
      <script>(()=>{const f=document.getElementById('cf-form');if(!f)return;const api=window.ACRIJ_API||document.documentElement.dataset.api,st=document.getElementById('cf-status'),msg=f.querySelector('.cf-msg');
      const call=(a,p)=>fetch(api,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(Object.assign({action:a},p))}).then(r=>r.json());
      call('conf.info',{slug:f.dataset.slug}).then(r=>{if(!r.ok){st.textContent='Registration is not available right now.';return}if(!r.open){st.textContent=r.reason;const pb=document.getElementById('cf-paperbtn');if(pb&&!r.papersOpen)pb.remove();return}st.textContent=r.seatsLeft==null?'Registration is open.':r.waitlist?'All places are taken: you can join the waiting list.':r.seatsLeft+' place'+(r.seatsLeft===1?'':'s')+' left.';f.hidden=false}).catch(()=>{st.textContent='Could not reach the server. Please try again later.'});
      f.addEventListener('submit',e=>{e.preventDefault();const b=f.querySelector('button');b.disabled=true;msg.className='cf-msg';msg.textContent='Registering…';const d=Object.fromEntries(new FormData(f));d.consent=!!f.consent.checked;
      call('conf.register',Object.assign({slug:f.dataset.slug},d)).then(r=>{msg.className='cf-msg '+(r.ok?'ok':'err');msg.textContent=r.ok?r.message:(r.error||'Something went wrong.');if(r.ok)f.reset();b.disabled=false}).catch(()=>{msg.className='cf-msg err';msg.textContent='Could not reach the server. Please try again.';b.disabled=false})});})();</script>`;
    out.push([`/conferences/${c.slug}/`, layout({ title: c.name, canonical: BASE + `/conferences/${c.slug}/`, desc: `${c.name}${c.theme ? ': ' + c.theme : ''}. ${dates(c)}, ${where(c)}. ${open ? 'Registration and call for papers.' : ''}`, body }), true]);
  }

  // A registrant's own page, opened from their emails: view, cancel, and the feedback form.
  const my = `<div class="wrap page narrow cf"><div class="page-h"><span class="kicker">Conferences</span><h1 id="my-h">Your registration</h1></div><div id="my" class="prose"><p class="meta">Loading…</p></div></div>
  <script>(()=>{const api=window.ACRIJ_API||document.documentElement.dataset.api,t=new URLSearchParams(location.search).get('t')||'',box=document.getElementById('my');
  const e=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const call=(a,p)=>fetch(api,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(Object.assign({action:a,t},p))}).then(r=>r.json());
  const load=()=>call('conf.reg',{}).then(r=>{if(!r.ok){box.innerHTML='<div class="cf-cancel">'+e(r.error)+'</div>';return}
    document.getElementById('my-h').textContent=r.conf.name;
    let h='<p><b>'+e(r.name)+'</b> · registration '+e(r.id)+'<br>'+e(r.conf.when)+' · '+e(r.conf.where)+'<br>Status: <b>'+e({registered:'Registered',waitlist:'On the waiting list',cancelled:'Cancelled'}[r.status]||r.status)+'</b></p><p><a href="/conferences/'+e(r.conf.slug)+'/">Conference page →</a></p>';
    if(r.feedback.done)h+='<div class="cf-box"><b>Thank you for your feedback.</b></div>';
    else if(r.feedback.open){h+='<form id="fb" class="cf-box"><h2>How was it?</h2><p>How likely are you to recommend this conference to a friend or colleague?</p><div class="nps">'+[...Array(11).keys()].map(n=>'<label><input type="radio" name="nps" value="'+n+'" required><span>'+n+'</span></label>').join('')+'</div><div class="nps-l"><span>Not at all likely</span><span>Extremely likely</span></div><label>What did you like most? <small>(optional)</small><textarea name="liked" rows="3"></textarea></label><label>What should we improve? <small>(optional)</small><textarea name="improve" rows="3"></textarea></label><button class="btn btn-accent">Send feedback</button><div class="cf-msg"></div><p class="meta">Open until '+e(r.feedback.closes)+'. Your answers are deleted after that; only the overall score is kept.</p></form>'}
    if(r.canCancel)h+='<p><button class="btn btn-ghost" id="cx">Cancel my registration</button></p>';
    box.innerHTML=h;
    const fb=document.getElementById('fb');if(fb)fb.onsubmit=ev=>{ev.preventDefault();const d=Object.fromEntries(new FormData(fb)),m=fb.querySelector('.cf-msg');m.textContent='Sending…';call('conf.feedback',d).then(x=>{if(x.ok)load();else{m.className='cf-msg err';m.textContent=x.error}})};
    const cx=document.getElementById('cx');if(cx)cx.onclick=()=>{if(!confirm('Cancel your registration?'))return;call('conf.cancel',{}).then(x=>{alert(x.ok?x.message:x.error);load()})};
  }).catch(()=>{box.innerHTML='<div class="cf-cancel">Could not reach the server. Please try again later.</div>'});load();})();</script>`;
  out.push(['/conferences/my/', layout({ title: 'Your registration', canonical: BASE + '/conferences/my/', desc: 'Your conference registration.', noindex: true, body: my }), false]);
  return { pages: out, hasUpcoming: upcoming.length > 0 };
}
