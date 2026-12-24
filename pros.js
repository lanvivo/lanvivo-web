// ════════════════════════════════════════════════════════════════════════════
// FIND A PRO: public directory of pros Lanvivo has approved.
//
// Reads public.pro_profiles with the anon key. RLS only returns rows where
// is_published = true, and the table has no email, phone or internal-notes
// columns at all, so nothing private can be shown here.
//
// "Ask for an intro" inserts into partner_leads (anon insert is allowed by its
// RLS policy, reads are admin-only) with category = 'intro' and
// cta_id = 'pros-directory'. Lanvivo then passes the note on by hand.
//
// Sample profiles: on preview hosts only (*.pages.dev, localhost) with
// ?sample=1, a few clearly labelled sample cards are shown so the layout can be
// reviewed before any real pro is approved. They never render on lanvivo.com.
// ════════════════════════════════════════════════════════════════════════════
const SUPABASE_URL = 'https://fumqbfxvtusnslkvacdz.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ1bXFiZnh2dHVzbnNsa3ZhY2R6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA4NTczNjQsImV4cCI6MjA5NjQzMzM2NH0.w-yfWcBiFZJnosq7PQPxBIqGS2JZKxpHE-MqmCGwegE';

const PUBLIC_COLUMNS = 'id,role,display_name,company,headline,bio,languages,states,markets,specialties,visa_experience,license_public,website,sort_order,published_at';
const ROLE_LABEL = { lender: 'Lender', agent: 'Agent', cpa: 'CPA', property_manager: 'Property manager', other: 'Pro' };
const SPECIALTY_LABEL = { lender: 'Loan types', agent: 'Focus', cpa: 'Specialties', property_manager: 'Services', other: 'Focus' };

const SAMPLE_PROS = [
  { id: 'sample-1', role: 'lender', display_name: 'Sample Lender', company: 'Example Home Loans', headline: 'Loan officer who helps H-1B and L-1 buyers compare DSCR and conventional options.', languages: ['English', 'Hindi'], states: ['TX', 'AR', 'FL'], specialties: ['DSCR', 'Conventional', 'Foreign National'], visa_experience: 'Significant experience (50+ deals)', license_public: 'NMLS #000000 (sample)', website: null, sample: true },
  { id: 'sample-2', role: 'agent', display_name: 'Sample Agent', company: 'Example Realty', headline: 'Buyer\u2019s agent for first-time buyers new to the US.', languages: ['English', 'Spanish', 'Portuguese'], states: ['AR'], markets: 'Little Rock, Conway, Bentonville', specialties: [], visa_experience: '2 to 5 years', license_public: 'AR license (sample)', website: null, sample: true },
  { id: 'sample-3', role: 'cpa', display_name: 'Sample CPA', company: 'Example Tax Partners', headline: 'Rental property and ITIN returns for investors with income in two countries.', languages: ['English', 'Yoruba'], states: ['AR', 'TX'], specialties: ['ITIN filings', 'Rental property tax', 'Cross-border / foreign income'], visa_experience: '5 to 10 years of practice', license_public: null, website: null, sample: true },
];

let _client;
function getClient() {
  if (_client !== undefined) return _client;
  _client = null;
  try {
    if (window.supabase && window.supabase.createClient) _client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  } catch (e) { console.warn('Supabase client init failed', e); }
  return _client;
}

function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function safeUrl(u) {
  if (!u) return null;
  try { const x = new URL(u); return x.protocol === 'https:' ? x.href : null; } catch (_) { return null; }
}
function listText(a) { return (a || []).filter(Boolean).join(', '); }

function sampleModeAllowed() {
  const h = location.hostname;
  const previewHost = h === 'localhost' || h === '127.0.0.1' || h.endsWith('.pages.dev');
  return previewHost && new URLSearchParams(location.search).get('sample') === '1';
}

const state = { pros: [], role: '', st: '', lang: '', sample: false };

async function loadPros() {
  if (sampleModeAllowed()) { state.sample = true; return SAMPLE_PROS.slice(); }
  const c = getClient();
  if (!c) throw new Error('no client');
  const { data, error } = await c.from('pro_profiles').select(PUBLIC_COLUMNS)
    .eq('is_published', true).order('sort_order', { ascending: true }).order('published_at', { ascending: true });
  if (error) throw error;
  return data || [];
}

function filtered() {
  return state.pros.filter(p =>
    (!state.role || p.role === state.role) &&
    (!state.st || (p.states || []).some(s => s === state.st || s === 'ALL')) &&
    (!state.lang || (p.languages || []).includes(state.lang)));
}

function cardHtml(p) {
  const facts = [];
  if ((p.states || []).length) facts.push(['Licensed in', (p.states || []).includes('ALL') ? 'All 50 states' : listText(p.states)]);
  if (p.markets) facts.push(['Markets', p.markets]);
  if ((p.languages || []).length) facts.push(['Languages', listText(p.languages)]);
  if (p.visa_experience) facts.push(['Experience', p.visa_experience]);
  if (p.license_public) facts.push(['License', p.license_public]);
  const tags = (p.specialties || []).map(t => `<span class="pr-tag">${esc(t)}</span>`).join('');
  const web = safeUrl(p.website);
  return `
    <article class="pr-card" data-id="${esc(p.id)}">
      <div class="pr-card-top">
        <div class="pr-role">${esc(ROLE_LABEL[p.role] || 'Pro')}</div>
        ${p.sample ? '<span class="pr-tag-sample">Sample</span>' : ''}
      </div>
      <div>
        <div class="pr-name">${esc(p.display_name)}</div>
        ${p.company ? `<div class="pr-company">${esc(p.company)}</div>` : ''}
      </div>
      ${p.headline ? `<p class="pr-headline">${esc(p.headline)}</p>` : ''}
      ${p.bio ? `<p class="pr-headline">${esc(p.bio)}</p>` : ''}
      ${facts.length ? `<dl class="pr-facts">${facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : ''}
      ${tags ? `<div><div class="pr-facts" style="display:block;color:var(--muted);margin-bottom:6px">${esc(SPECIALTY_LABEL[p.role] || 'Focus')}</div><div class="pr-tags">${tags}</div></div>` : ''}
      <div class="pr-card-actions">
        ${web ? `<a class="pr-web" href="${esc(web)}" target="_blank" rel="noopener nofollow ugc">Website</a>` : '<span></span>'}
        <button type="button" class="pr-intro-btn" data-intro="${esc(p.id)}">Ask for an intro</button>
      </div>
    </article>`;
}

function render() {
  const grid = document.getElementById('pr-grid');
  const count = document.getElementById('pr-count');
  const empty = document.getElementById('pr-empty');
  const nomatch = document.getElementById('pr-nomatch');
  document.getElementById('pr-sample').hidden = !state.sample;
  if (!state.pros.length) {
    grid.innerHTML = ''; count.textContent = '';
    document.getElementById('pr-filters').hidden = true;
    empty.hidden = false; nomatch.hidden = true;
    return;
  }
  document.getElementById('pr-filters').hidden = false;
  empty.hidden = true;
  const rows = filtered();
  nomatch.hidden = rows.length > 0;
  count.textContent = rows.length ? `${rows.length} ${rows.length === 1 ? 'pro' : 'pros'}` : '';
  grid.innerHTML = rows.map(cardHtml).join('');
}

function fillFilters() {
  const states = new Set(), langs = new Set();
  state.pros.forEach(p => { (p.states || []).forEach(s => s !== 'ALL' && states.add(s)); (p.languages || []).forEach(l => langs.add(l)); });
  const stSel = document.getElementById('pr-state'), lgSel = document.getElementById('pr-lang');
  stSel.innerHTML = '<option value="">Any state</option>' + [...states].sort().map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
  lgSel.innerHTML = '<option value="">Any language</option>' + [...langs].sort().map(l => `<option value="${esc(l)}">${esc(l)}</option>`).join('');
  // Hide role chips with no pros, except "All"
  document.querySelectorAll('.pr-chip').forEach(b => {
    const r = b.dataset.role;
    b.hidden = !!r && !state.pros.some(p => p.role === r);
  });
}

// ── Intro request ───────────────────────────────────────────────────────────
let _introPro = null;
function openIntro(id) {
  const p = state.pros.find(x => String(x.id) === String(id));
  if (!p) return;
  _introPro = p;
  const first = esc(p.display_name);
  document.getElementById('pr-modal-body').innerHTML = `
    <h3 id="pr-m-title">Ask for an intro to ${first}</h3>
    <p class="pr-m-sub">Lanvivo will pass your note to ${first}${p.company ? ' at ' + esc(p.company) : ''}, and they can reply to you by email. You don't have to work with them.</p>
    ${p.sample ? '<p class="pr-sample" style="margin-bottom:14px">This is a sample profile, so this request won\u2019t be sent anywhere.</p>' : ''}
    <form id="pr-form" novalidate>
      <div class="pr-row">
        <label class="pr-field"><span>Your name<span class="req">*</span></span><input type="text" name="name" autocomplete="name" required></label>
        <label class="pr-field"><span>Email<span class="req">*</span></span><input type="email" name="email" autocomplete="email" required></label>
      </div>
      <label class="pr-field"><span>Phone <span class="opt">(optional)</span></span><input type="tel" name="phone" autocomplete="tel"></label>
      <label class="pr-field"><span>What would you like help with? <span class="opt">(optional)</span></span><textarea name="message" rows="3" maxlength="600" placeholder="For example: I'm on an H-1B and want to buy in Little Rock next spring."></textarea></label>
      <label class="pr-consent"><input type="checkbox" name="consent" required> <span>I agree that Lanvivo can share my name, email, phone (if given) and my note with ${first}, as described in the <a href="/privacy.html" target="_blank" rel="noopener">Privacy Policy</a>.</span></label>
      <div class="pr-err" id="pr-err" role="alert" hidden></div>
      <div class="pr-m-actions">
        <button type="button" class="pr-cancel" data-close>Cancel</button>
        <button type="submit" class="pr-intro-btn" id="pr-send">Send my request</button>
      </div>
    </form>`;
  document.getElementById('pr-form').addEventListener('submit', submitIntro);
  const m = document.getElementById('pr-modal');
  m.classList.add('open'); m.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  setTimeout(() => { const f = m.querySelector('input[name="name"]'); if (f) f.focus(); }, 40);
}
function closeIntro() {
  const m = document.getElementById('pr-modal');
  m.classList.remove('open'); m.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  _introPro = null;
}
function introErr(msg) { const e = document.getElementById('pr-err'); e.textContent = msg; e.hidden = !msg; }

async function submitIntro(ev) {
  ev.preventDefault();
  const p = _introPro; if (!p) return;
  const form = ev.target;
  const name = form.elements.name.value.trim();
  const email = form.elements.email.value.trim();
  const phone = form.elements.phone.value.trim();
  const message = form.elements.message.value.trim().slice(0, 600);
  if (!name) return introErr('Please add your name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return introErr('Please check your email address.');
  if (!form.elements.consent.checked) return introErr('Please tick the box so we can pass your note on.');
  introErr('');
  const btn = document.getElementById('pr-send');
  btn.disabled = true; btn.textContent = 'Sending…';

  let ok = false;
  if (p.sample) {
    ok = true;
  } else {
    const row = {
      user_id: null, category: 'intro', cta_id: 'pros-directory',
      name, email, phone: phone || null,
      note: JSON.stringify({ pro_id: p.id, pro_name: p.display_name, pro_role: p.role, message, consent: true, submitted_at: new Date().toISOString() }),
      saved_property_count: 0,
    };
    try {
      const list = JSON.parse(localStorage.getItem('lv_intro_requests') || '[]');
      list.push(row); localStorage.setItem('lv_intro_requests', JSON.stringify(list));
    } catch (_) {}
    const c = getClient();
    if (c) {
      try { const { data } = await c.auth.getSession(); if (data && data.session && data.session.user) row.user_id = data.session.user.id; } catch (_) {}
      try { const { error } = await c.from('partner_leads').insert(row); if (error) console.error('Intro insert error:', error); else ok = true; }
      catch (err) { console.error('Intro insert error:', err); }
    }
  }
  if (!ok) {
    btn.disabled = false; btn.textContent = 'Send my request';
    return introErr('Something went wrong sending your request. Please try again, or email hello@lanvivo.com.');
  }
  document.getElementById('pr-modal-body').innerHTML = `
    <h3 id="pr-m-title">Request received, ${esc(name.split(' ')[0])}.</h3>
    <p class="pr-done">We'll pass your note to ${esc(p.display_name)}. They can reply to you at <strong>${esc(email)}</strong>.${p.sample ? ' (Sample profile: nothing was sent.)' : ''}</p>
    <div class="pr-m-actions" style="margin-top:18px"><button type="button" class="pr-cancel" data-close>Close</button></div>`;
}

async function init() {
  try {
    state.pros = await loadPros();
  } catch (e) {
    console.error('Could not load pros', e);
    document.getElementById('pr-grid').innerHTML = '<p class="pr-count">We couldn\u2019t load the list just now. Please refresh, or email hello@lanvivo.com.</p>';
    return;
  }
  fillFilters();
  render();
  document.querySelectorAll('.pr-chip').forEach(b => b.addEventListener('click', () => {
    state.role = b.dataset.role;
    document.querySelectorAll('.pr-chip').forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
    render();
  }));
  document.getElementById('pr-state').addEventListener('change', e => { state.st = e.target.value; render(); });
  document.getElementById('pr-lang').addEventListener('change', e => { state.lang = e.target.value; render(); });
  document.getElementById('pr-clear').addEventListener('click', () => {
    state.role = state.st = state.lang = '';
    document.getElementById('pr-state').value = ''; document.getElementById('pr-lang').value = '';
    document.querySelectorAll('.pr-chip').forEach(x => x.setAttribute('aria-pressed', x.dataset.role === '' ? 'true' : 'false'));
    render();
  });
  document.getElementById('pr-grid').addEventListener('click', e => {
    const b = e.target.closest('[data-intro]'); if (b) openIntro(b.dataset.intro);
  });
  const modal = document.getElementById('pr-modal');
  modal.addEventListener('click', e => { if (e.target === modal || e.target.closest('[data-close]')) closeIntro(); });
  document.getElementById('pr-modal-x').addEventListener('click', closeIntro);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && modal.classList.contains('open')) closeIntro(); });
}

window.LVPros = { state, filtered, cardHtml, openIntro, submitIntro, sampleModeAllowed, PUBLIC_COLUMNS };
function boot() {
  // The SDK is deferred; wait for it so the first query has a client.
  if (window.supabase || sampleModeAllowed()) init();
  else window.addEventListener('load', init, { once: true });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
