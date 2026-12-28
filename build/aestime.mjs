// /aes/time/ — AES-T, AES Time: a live clock, what it is and why, and a converter. (AES 2.6)
export function aesTimePage({ layout, BASE }) {
  const body = `
<style>
.at-hero{background:linear-gradient(135deg,#0B2545 0%,#13315C 55%,#1B4D6B 100%);color:#fff;padding:54px 0 46px;position:relative;overflow:hidden}
.at-hero:after{content:"";position:absolute;right:-120px;top:-120px;width:420px;height:420px;border-radius:50%;border:1px solid rgba(111,207,151,.25);box-shadow:0 0 0 60px rgba(111,207,151,.05),0 0 0 120px rgba(111,207,151,.03)}
.at-k{font:600 12px/1 Inter,Arial,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#6FCF97}
.at-clock{font:600 clamp(56px,10vw,104px)/1 'Lora',Georgia,serif;letter-spacing:-.02em;margin:14px 0 6px;font-variant-numeric:tabular-nums}
.at-clock small{font:500 .34em Inter,Arial,sans-serif;color:#C9D3E0;margin-left:10px;letter-spacing:0}
.at-date{font:500 18px Inter,Arial,sans-serif;color:#E5ECF4}
.at-row{display:flex;gap:14px;flex-wrap:wrap;margin-top:26px;position:relative;z-index:1}
.at-chip{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);border-radius:12px;padding:12px 16px;min-width:210px}
.at-chip b{display:block;font:600 22px Inter,Arial,sans-serif;font-variant-numeric:tabular-nums}.at-chip span{font-size:13px;color:#C9D3E0}
.at-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:16px;margin:8px 0 10px}
.at-card{border:1px solid #E2E5E9;border-radius:12px;padding:18px 20px;background:#fff}.at-card h3{margin:0 0 6px;font:600 17px 'Lora',Georgia,serif}.at-card p{margin:0;font-size:15px;line-height:1.6;color:#3A4350}
.at-conv{border:1px solid #E2E5E9;border-radius:14px;padding:22px;background:#F7F9FB}
.at-conv .f{display:flex;flex-direction:column;gap:6px}.at-conv label{font-weight:600;font-size:14px}
.at-conv input,.at-conv select{font:15px Inter,Arial,sans-serif;padding:10px 12px;border:1px solid #C9CED5;border-radius:8px;background:#fff}
.at-in{display:grid;grid-template-columns:1fr 1fr;gap:14px}@media(max-width:640px){.at-in{grid-template-columns:1fr}}
.at-out{width:100%;border-collapse:collapse;margin-top:16px;background:#fff;border-radius:10px;overflow:hidden}
.at-out td{padding:11px 14px;border-top:1px solid #EEF0F3;font-size:15px}.at-out tr:first-child td{border-top:0}.at-out td:last-child{text-align:right;font-variant-numeric:tabular-nums;font-weight:600}
.at-out tr.aes td{background:#0B2545;color:#fff}.at-out .off{color:#5E6875;font-weight:400;font-size:13px;margin-left:6px}.at-out tr.aes .off{color:#C9D3E0}
.at-add{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap}.at-add select{flex:1;min-width:220px}
.at-btn{background:#0B2545;color:#fff;border:0;border-radius:8px;padding:10px 16px;font:600 14px Inter,Arial,sans-serif;cursor:pointer}
.at-world{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px}
.at-city{border:1px solid #E2E5E9;border-radius:10px;padding:10px 12px;background:#fff}.at-city b{display:block;font-size:18px;font-variant-numeric:tabular-nums}.at-city span{font-size:13px;color:#5E6875}
.at-dl{border-left:4px solid #6FCF97;background:#F2FBF6;padding:14px 18px;border-radius:0 10px 10px 0;margin:14px 0}
</style>
<section class="at-hero"><div class="wrap">
  <span class="at-k">AES-T · AES Time · UTC+05:30</span>
  <div class="at-clock" id="atc">--:--<small id="ats"></small></div>
  <div class="at-date" id="atd">&nbsp;</div>
  <div class="at-row"><div class="at-chip"><b id="atu">--:--</b><span>UTC (Coordinated Universal Time)</span></div><div class="at-chip"><b id="atl">--:--</b><span id="atln">Your time</span></div><div class="at-chip"><b id="atdiff">&nbsp;</b><span>Your time compared with AES-T</span></div></div>
</div></section>

<section class="sec"><div class="wrap" style="max-width:980px">
<div class="prose" style="font-size:16.5px">
<h2>What AES-T is</h2>
<p><b>AES-T (AES Time)</b> is the one clock that AES, the ACRI Editorial System, uses for everything: deadlines, the history of every manuscript, logs, emails, letters and certificates. AES-T is <b>UTC+05:30</b>, which is the same as Indian Standard Time, and it is the same all year: there is no daylight saving, so it never jumps forward or back.</p>
<p>Behind the scenes AES records every moment in UTC, the world's reference time. When it shows a time to you, it shows it in AES-T and says so, for example <b>27 Dec 2026, 16:30 AES-T</b>.</p>
</div>
<h2 style="font:600 26px 'Lora',Georgia,serif;margin:34px 0 14px">Why one clock</h2>
<div class="at-grid">
  <div class="at-card"><h3>Our people are everywhere</h3><p>Authors, reviewers, editors and committee members work from many countries and time zones. If everyone saw their own local time, "due on the 15th" could mean different moments to different people.</p></div>
  <div class="at-card"><h3>Deadlines mean one thing</h3><p>A deadline in AES is the <b>end of that day in AES-T</b> (23:59 AES-T). The same instant for an author in London, a reviewer in New York and an editor in Ahmedabad.</p></div>
  <div class="at-card"><h3>Records stay in order</h3><p>Every action is logged at the moment it happened, so the history of a manuscript reads in the right order for the editorial office, JSAM and the Ethics Committee, wherever they are.</p></div>
  <div class="at-card"><h3>Dates match the record</h3><p>Received, accepted and published dates, letters and certificates carry the AES-T date. It is the time of ACRI's registered home in Ahmedabad, India, so the dates on our documents match the legal record.</p></div>
</div>
<div class="at-dl"><b>Reading a deadline.</b> If AES says your review is due on a date, you have until <b>23:59 AES-T</b> on that date. Use the converter below to see what that is where you are.</div>

<h2 style="font:600 26px 'Lora',Georgia,serif;margin:34px 0 14px">Converter</h2>
<div class="at-conv">
  <div class="at-in">
    <div class="f"><label for="atx">Date and time</label><input type="datetime-local" id="atx"></div>
    <div class="f"><label for="atz">In</label><select id="atz"></select></div>
  </div>
  <table class="at-out" id="ato"></table>
  <div class="at-add"><select id="atadd" aria-label="Add a time zone"></select><button class="at-btn" id="atplus" type="button">Add time zone</button></div>
  <div class="at-in" style="margin-top:22px">
    <div class="f"><label for="atdd">A deadline in AES (a date)</label><input type="date" id="atdd"></div>
    <div class="f"><label>Ends for you at</label><div id="atdo" style="font:600 17px Inter,Arial,sans-serif;padding:10px 0"></div></div>
  </div>
</div>

<h2 style="font:600 26px 'Lora',Georgia,serif;margin:34px 0 14px">Around the world, now</h2>
<div class="at-world" id="atw"></div>
<p class="meta" style="margin-top:28px">AES-T is fixed at UTC+05:30. Times elsewhere follow each place's own rules, including daylight saving, as your browser knows them.</p>
</div></section>
<script>
(function(){
  var AEST = 'Asia/Kolkata', OFF = 330, $ = function(i){ return document.getElementById(i); };
  var mine = (Intl.DateTimeFormat().resolvedOptions().timeZone) || 'UTC';
  var CITIES = [['London','Europe/London'],['Paris','Europe/Paris'],['Dubai','Asia/Dubai'],['Nairobi','Africa/Nairobi'],['Singapore','Asia/Singapore'],['Tokyo','Asia/Tokyo'],['Sydney','Australia/Sydney'],['Auckland','Pacific/Auckland'],['New York','America/New_York'],['Chicago','America/Chicago'],['Los Angeles','America/Los_Angeles'],['São Paulo','America/Sao_Paulo'],['Kathmandu','Asia/Kathmandu'],['Dhaka','Asia/Dhaka'],['Karachi','Asia/Karachi'],['Johannesburg','Africa/Johannesburg']];
  var ALL = (Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : CITIES.map(function(c){ return c[1]; }));
  var t = function(d, tz, o){ return d.toLocaleString('en-GB', Object.assign({ timeZone: tz, hourCycle: 'h23' }, o)); };
  var HM = { hour: '2-digit', minute: '2-digit' }, FULL = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' };
  // Minutes ahead of UTC for a zone at an instant.
  function offOf(tz, d){ var p = {}; new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(d).forEach(function(x){ p[x.type] = x.value; }); var asUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second); return Math.round((asUTC - d.getTime()) / 60000); }
  function offTxt(m){ var s = m < 0 ? '−' : '+'; m = Math.abs(m); return 'UTC' + s + String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }
  function diffTxt(m){ if (!m) return 'Same as AES-T'; var a = Math.abs(m), h = Math.floor(a / 60), mm = a % 60; return (h ? h + ' h' : '') + (mm ? ' ' + mm + ' min' : '') + (m > 0 ? ' ahead' : ' behind'); }
  // A wall-clock time in a zone → the instant.
  function fromWall(v, tz){ var m = /^(\\d{4})-(\\d{2})-(\\d{2})T(\\d{2}):(\\d{2})/.exec(v); if (!m) return null; var guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]); var z = tz === 'AES-T' ? AEST : tz; var o = offOf(z, new Date(guess)); var d = new Date(guess - o * 60000); var o2 = offOf(z, d); return o2 === o ? d : new Date(guess - o2 * 60000); }
  function label(tz){ return tz === AEST ? 'AES-T' : tz === 'UTC' ? 'UTC' : tz.replace(/_/g, ' ').split('/').pop() + (tz === mine ? ' (your time)' : ''); }
  function tick(){ var d = new Date(); $('atc').firstChild.nodeValue = t(d, AEST, HM); $('ats').textContent = ':' + t(d, AEST, { second: '2-digit' }).padStart(2, '0') + ' AES-T'; $('atd').textContent = t(d, AEST, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    $('atu').textContent = t(d, 'UTC', HM); $('atl').textContent = t(d, mine, HM); $('atln').textContent = 'Your time · ' + mine.replace(/_/g, ' ') + ' · ' + offTxt(offOf(mine, d)); $('atdiff').textContent = diffTxt(offOf(mine, d) - OFF);
    $('atw').innerHTML = CITIES.map(function(c){ return '<div class="at-city"><b>' + t(d, c[1], HM) + '</b><span>' + c[0] + ' · ' + diffTxt(offOf(c[1], d) - OFF).replace('Same as AES-T', 'same as AES-T') + '</span></div>'; }).join(''); }
  var shown = ['AES-T', 'UTC', mine];
  try { var saved = JSON.parse(localStorage.getItem('aest_zones') || '[]'); saved.forEach(function(z){ if (shown.indexOf(z) < 0 && ALL.indexOf(z) >= 0) shown.push(z); }); } catch (e) {}
  var opts = ['AES-T', 'UTC'].concat(mine === 'UTC' ? [] : [mine]).concat(ALL.filter(function(z){ return z !== mine && z !== 'UTC'; }));
  $('atz').innerHTML = opts.map(function(z){ return '<option value="' + z + '">' + (z === 'AES-T' ? 'AES-T (UTC+05:30)' : z === mine ? 'My time (' + z.replace(/_/g, ' ') + ')' : z.replace(/_/g, ' ')) + '</option>'; }).join('');
  $('atadd').innerHTML = ALL.map(function(z){ return '<option value="' + z + '">' + z.replace(/_/g, ' ') + '</option>'; }).join('');
  var now = new Date(Date.now() + OFF * 60000); $('atx').value = now.toISOString().slice(0, 16); $('atdd').value = now.toISOString().slice(0, 10);
  function conv(){ var d = fromWall($('atx').value, $('atz').value); if (!d) { $('ato').innerHTML = ''; return; }
    $('ato').innerHTML = shown.map(function(z){ var tz = z === 'AES-T' ? AEST : z; return '<tr class="' + (z === 'AES-T' ? 'aes' : '') + '"><td>' + (z === 'AES-T' ? '<b>AES-T</b>' : label(z)) + '<span class="off">' + (z === 'AES-T' ? 'UTC+05:30' : offTxt(offOf(tz, d))) + '</span></td><td>' + t(d, tz, FULL) + '</td></tr>'; }).join(''); }
  function dl(){ var v = $('atdd').value; if (!v) return; var d = fromWall(v + 'T23:59', 'AES-T'); $('atdo').textContent = t(d, mine, FULL) + ' (' + mine.replace(/_/g, ' ') + ')'; }
  $('atx').oninput = conv; $('atz').onchange = conv; $('atdd').oninput = dl;
  $('atplus').onclick = function(){ var z = $('atadd').value; if (shown.indexOf(z) < 0) { shown.push(z); try { localStorage.setItem('aest_zones', JSON.stringify(shown.slice(3))); } catch (e) {} conv(); } };
  tick(); conv(); dl(); setInterval(tick, 1000);
})();
</script>`;
  return layout({ title: 'AES-T: AES Time (UTC+05:30) · live clock and converter', canonical: BASE + '/aes/time/', desc: 'AES-T, AES Time, is the one clock of AES, the ACRI Editorial System: UTC+05:30 all year. Live clock, why we use it, and a converter for your time zone.', body: body });
}
