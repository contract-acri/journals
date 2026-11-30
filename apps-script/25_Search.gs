/** Search insights for the growth team (Admin, Controller of Journals, Strategist).
 *
 *  1. Google Search Console: what people typed into Google before landing on the website, which pages they landed on,
 *     from which countries and devices. AES reads it with the Google account that owns the script (it must be an owner
 *     or user of the property in Search Console) and the webmasters.readonly permission in appsscript.json.
 *  2. The website's own search box: what visitors searched for on the site, counted per term per month. No visitor data
 *     is stored (no IP address, no cookie, no time of day), and terms that look like an email address or phone number
 *     are dropped. Terms are kept for 13 months. */

function gscSite_() { return prop_('SEARCH_CONSOLE_SITE', '') || 'sc-domain:' + siteUrl_().replace(/^https?:\/\//, '').replace(/\/.*$/, ''); }
function gscQuery_(site, body) {
  const r = UrlFetchApp.fetch('https://www.googleapis.com/webmasters/v3/sites/' + encodeURIComponent(site) + '/searchAnalytics/query', { method: 'post', contentType: 'application/json', payload: JSON.stringify(body), headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  const code = r.getResponseCode(), t = r.getContentText();
  if (code === 200) return (JSON.parse(t).rows || []);
  if (code === 403 && /insufficient|scope/i.test(t)) throw new Error('Search Console: AES does not have the Search Console permission yet. Add "https://www.googleapis.com/auth/webmasters.readonly" to oauthScopes in appsscript.json, save, and run setup() once to approve it.');
  if (code === 403 || code === 404) throw new Error('Search Console: the Google account that runs AES cannot see the property "' + site + '". In Search Console, open the property → Settings → Users and permissions, and add that account (restricted access is enough). Or set the property name in Admin → Settings → Search.');
  throw new Error('Search Console ' + code + ': ' + t.slice(0, 200));
}
function search_insights(p, u) {
  need_(isGrowth_(u), 'Not allowed.');
  const out = { ok: true, site: gscSite_(), siteSearch: siteSearchSummary_() };
  const days = [7, 28, 90].indexOf(Number(p.days)) >= 0 ? Number(p.days) : 28;
  const end = addDaysTo_(today_(), -2), start = addDaysTo_(end, -(days - 1)), pStart = addDaysTo_(start, -days), pEnd = addDaysTo_(start, -1);
  out.range = { start: start, end: end, days: days };
  const key = 'gsc:' + out.site + ':' + start + ':' + days, cache = CacheService.getScriptCache(), hit = !p.fresh && cache.get(key);
  if (hit) { out.google = JSON.parse(hit); return out; }
  try {
    const q = (dims, n, s, e) => gscQuery_(out.site, { startDate: s || start, endDate: e || end, dimensions: dims, rowLimit: n || 25 });
    const row = (r) => ({ keys: r.keys, clicks: r.clicks, impressions: r.impressions, ctr: Math.round(r.ctr * 1000) / 10, position: Math.round(r.position * 10) / 10 });
    const tot = (rows) => rows.reduce((a, r) => ({ clicks: a.clicks + r.clicks, impressions: a.impressions + r.impressions }), { clicks: 0, impressions: 0 });
    const daily = q(['date'], 500), prev = q(['date'], 500, pStart, pEnd);
    const g = { totals: tot(daily), previous: tot(prev), daily: daily.map(r => ({ date: r.keys[0], clicks: r.clicks, impressions: r.impressions })),
      queries: q(['query'], 50).map(row), pages: q(['page'], 30).map(row), landing: q(['query', 'page'], 50).map(row), countries: q(['country'], 12).map(row), devices: q(['device'], 5).map(row) };
    const pos = daily.reduce((a, r) => a + r.position * r.impressions, 0); g.totals.position = g.totals.impressions ? Math.round(pos / g.totals.impressions * 10) / 10 : null;
    g.totals.ctr = g.totals.impressions ? Math.round(g.totals.clicks / g.totals.impressions * 1000) / 10 : 0;
    // Opportunities: queries seen often in Google but rarely clicked, or sitting just off the first page.
    g.opportunities = g.queries.filter(r => r.impressions >= 20 && (r.ctr < 2 || (r.position > 8 && r.position <= 20))).slice(0, 15);
    try { cache.put(key, JSON.stringify(g), 21600); } catch (e) { }
    out.google = g;
  } catch (e) { out.googleError = String(e.message || e); }
  return out;
}

// ------------------------------------------------------------ the website's own search box
function public_searchLog(p) {
  let t = String(p.q || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 60);
  if (t.length < 2 || /@|\d{6,}|https?:/.test(t)) return { ok: true };
  const m = today_().slice(0, 7), zero = Number(p.n) === 0;
  withLock_(() => {
    const id = m + '|' + t, r = find_('SearchTerms', 'id', id);
    if (r) update_('SearchTerms', 'id', id, { count: Number(r.count || 0) + 1, zero: Number(r.zero || 0) + (zero ? 1 : 0), last: today_() });
    else if (all_('SearchTerms').length < 20000) insert_('SearchTerms', { id: id, term: t, month: m, count: 1, zero: zero ? 1 : 0, last: today_() });
  });
  return { ok: true };
}
function siteSearchSummary_() {
  const m = today_().slice(0, 7), pm = addDaysTo_(m + '-01', -1).slice(0, 7), rows = all_('SearchTerms');
  const top = (mon) => rows.filter(r => r.month === mon).sort((a, b) => b.count - a.count).slice(0, 30).map(r => ({ term: r.term, count: Number(r.count), zero: Number(r.zero || 0) }));
  return { month: m, thisMonth: top(m), lastMonth: top(pm), lastMonthName: pm, noResults: rows.filter(r => r.month >= pm && Number(r.zero) > 0).sort((a, b) => b.zero - a.zero).slice(0, 20).map(r => ({ term: r.term, count: Number(r.zero) })) };
}
/** Daily: keep 13 months of search terms. */
function searchTermsTick() { const cut = addDaysTo_(today_(), -396).slice(0, 7); purgeRows_('SearchTerms', r => String(r.month) < cut); }
