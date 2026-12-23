// ════════════════════════════════════════════════════════════════════════════
// START HERE: guided intake → roadmap → shortlist request
//
// The intake and the roadmap run entirely in the browser. Nothing is sent
// anywhere unless the visitor fills in the shortlist form and ticks consent;
// that request goes to the existing partner_leads table (anonymous inserts are
// already allowed by its RLS policy, reads are admin-only), with
// category = 'shortlist' and cta_id = 'intake-shortlist'.
//
// The loan logic deliberately mirrors the portal's Mortgage Engine
// (runMortgageAnalysis in portal.html) so the two never disagree.
// ════════════════════════════════════════════════════════════════════════════
const SUPABASE_URL = 'https://fumqbfxvtusnslkvacdz.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ1bXFiZnh2dHVzbnNsa3ZhY2R6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA4NTczNjQsImV4cCI6MjA5NjQzMzM2NH0.w-yfWcBiFZJnosq7PQPxBIqGS2JZKxpHE-MqmCGwegE';

// Created on first use, so it works whatever order the SDK script loads in.
let _lvClient;
function getClient() {
  if (_lvClient !== undefined) return _lvClient;
  _lvClient = null;
  try {
    if (window.supabase && window.supabase.createClient) {
      _lvClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    }
  } catch (e) { console.warn('Supabase client init failed; shortlist requests are saved locally only.', e); }
  return _lvClient;
}

const US_STATES = [
  ['AL','Alabama'],['AK','Alaska'],['AZ','Arizona'],['AR','Arkansas'],['CA','California'],['CO','Colorado'],
  ['CT','Connecticut'],['DE','Delaware'],['DC','District of Columbia'],['FL','Florida'],['GA','Georgia'],
  ['HI','Hawaii'],['ID','Idaho'],['IL','Illinois'],['IN','Indiana'],['IA','Iowa'],['KS','Kansas'],
  ['KY','Kentucky'],['LA','Louisiana'],['ME','Maine'],['MD','Maryland'],['MA','Massachusetts'],
  ['MI','Michigan'],['MN','Minnesota'],['MS','Mississippi'],['MO','Missouri'],['MT','Montana'],
  ['NE','Nebraska'],['NV','Nevada'],['NH','New Hampshire'],['NJ','New Jersey'],['NM','New Mexico'],
  ['NY','New York'],['NC','North Carolina'],['ND','North Dakota'],['OH','Ohio'],['OK','Oklahoma'],
  ['OR','Oregon'],['PA','Pennsylvania'],['RI','Rhode Island'],['SC','South Carolina'],['SD','South Dakota'],
  ['TN','Tennessee'],['TX','Texas'],['UT','Utah'],['VT','Vermont'],['VA','Virginia'],['WA','Washington'],
  ['WV','West Virginia'],['WI','Wisconsin'],['WY','Wyoming'],
];
const STATE_NAME = Object.fromEntries(US_STATES);

// Same language list as the partner application forms on index.html.
const LANGUAGES = ['English','Spanish','Hindi','Mandarin','Yoruba','Portuguese','Arabic','Tagalog','Vietnamese','Korean','French','Other'];

const QUESTIONS = [
  { id: 'status', q: 'What is your status in the US today?', hint: 'Pick the one a lender would see on your documents.', options: [
    { v: 'workvisa',  l: 'Work visa',               s: 'H-1B, L-1, O-1, TN, E-2 and similar' },
    { v: 'f1opt',     l: 'F-1 student or OPT',      s: 'Including STEM OPT' },
    { v: 'greencard', l: 'Green card holder',       s: 'Permanent resident' },
    { v: 'itin',      l: 'ITIN, no SSN',            s: 'You file taxes with an ITIN' },
    { v: 'foreign',   l: 'Living outside the US',   s: 'Foreign national buying from abroad' },
    { v: 'citizen',   l: 'US citizen',              s: 'Including naturalized citizens' },
  ]},
  { id: 'goal', q: 'What are you buying for?', hint: '', options: [
    { v: 'live',   l: 'A home to live in',     s: 'Your primary residence' },
    { v: 'invest', l: 'A rental property',     s: 'An investment you rent out' },
    { v: 'both',   l: 'Both',                  s: 'Live in part, rent out the rest, or one of each' },
  ]},
  { id: 'timeline', q: 'When do you hope to buy?', hint: '', options: [
    { v: 'soon',      l: 'In the next 3 months', s: '' },
    { v: 'year',      l: 'In 3 to 12 months',    s: '' },
    { v: 'later',     l: 'In a year or more',    s: '' },
    { v: 'exploring', l: 'Just exploring',       s: '' },
  ]},
  { id: 'down', q: 'How much could you put down?', hint: 'As a share of the price you have in mind. A rough guess is fine.', options: [
    { v: '3',  l: 'Under 5%',   s: '' },
    { v: '5',  l: '5 to 10%',   s: '' },
    { v: '10', l: '10 to 20%',  s: '' },
    { v: '20', l: '20 to 30%',  s: '' },
    { v: '30', l: '30% or more', s: '' },
  ]},
  { id: 'credit', q: 'How much US credit history do you have?', hint: 'Credit cards, car loans or other accounts reported in the US.', options: [
    { v: '2plus', l: '2 years or more',  s: '' },
    { v: 'some',  l: 'Less than 2 years', s: '' },
    { v: 'none',  l: 'None yet',          s: '' },
  ]},
  { id: 'state', q: 'Which state are you looking in?', hint: 'We use this to match your shortlist to people licensed there.', type: 'state' },
];

// Lower bound of each down-payment answer, as a percentage.
function downPct(a) { return parseInt(a.down, 10) || 0; }

// ── Pure roadmap logic. Exposed on window.LV for tests. ─────────────────────
function buildRoadmap(a) {
  const invest = a.goal === 'invest' || a.goal === 'both';
  const live = a.goal === 'live' || a.goal === 'both';
  const down = downPct(a);
  const loans = [];
  const add = (name, desc, minDown, downText) => loans.push({ name, desc, minDown, downText, fits: down >= minDown });

  if (a.status === 'citizen' || a.status === 'greencard') {
    add('Conventional loan', 'A standard 30-year mortgage. Lenders treat green card holders the same as citizens. Most want a credit score of 620 or more.',
        invest && !live ? 15 : 3, invest && !live ? 'Often 15 to 25% down on a rental' : 'Often 3 to 5% down on a home you live in');
    if (live) add('FHA loan', 'A government-backed loan for a home you live in, with a lower credit bar (often 580 or more).', 3, 'Often 3.5% down');
  } else if (a.status === 'workvisa') {
    if (a.credit === '2plus') {
      add('Conventional loan', 'Possible with 2 or more years of US credit and work history. The lender will check how long your visa has left.',
          invest && !live ? 15 : 5, invest && !live ? 'Often 15 to 25% down on a rental' : 'Often 5 to 10% down on a home you live in');
    }
    if (a.credit !== '2plus' || live) add('ITIN or non-QM mortgage', 'Offered by community banks and specialist lenders that accept shorter or alternative credit histories.', 10, 'Often 10 to 20% down');
    add('Portfolio loan', 'Held by the lender itself, with more flexible rules for visa holders.', 20, 'Usually 20% or more down');
  } else if (a.status === 'f1opt') {
    add('ITIN or non-QM mortgage', 'Some community banks lend to OPT workers with about 12 months of US income history.', 10, 'Often 10 to 20% down');
    add('Portfolio loan', 'Held by the lender itself. Fewer lenders offer this during OPT, so expect to ask around.', 20, 'Usually 20% or more down');
  } else if (a.status === 'itin') {
    add('ITIN mortgage', 'For buyers who file taxes with an ITIN. Lenders accept alternative credit such as rent and utility records.', 10, 'Often 10 to 20% down, sometimes more');
  } else if (a.status === 'foreign') {
    add('Foreign national mortgage', 'A specialist loan for buyers living outside the US. No US credit history needed.', 30, 'Often 30 to 40% down');
    add('Asset-based loan', 'Qualifies you on your savings and investments rather than US income.', 30, 'Often 30% or more down');
  }
  if (invest) add('DSCR loan', "An investment-property loan that qualifies on the property's expected rent instead of your personal income.",
                  a.status === 'foreign' ? 30 : 20, a.status === 'foreign' ? 'Often 30 to 40% down for foreign nationals' : 'Often 20 to 25% down');

  // Documents
  const docs = ['Passport or other government photo ID'];
  if (a.status === 'workvisa') docs.push('Your visa and I-797 approval notice', 'A letter from your employer confirming your job and salary');
  if (a.status === 'f1opt') docs.push('Your I-20 and OPT work permit (EAD card)', 'Your job offer or a letter from your employer');
  if (a.status === 'greencard') docs.push('Your green card, front and back');
  if (a.status === 'itin') docs.push('Your ITIN letter from the IRS', 'Tax returns you filed with your ITIN');
  if (a.status === 'foreign') docs.push('Bank statements from your home country, translated if needed', 'A reference letter from your bank at home', 'A record of how the money will move to the US');
  if (a.status !== 'foreign' && a.status !== 'itin') docs.push('Your last 2 years of tax returns and W-2s', 'Your most recent pay stubs');
  docs.push('Your last 2 to 3 months of bank statements, with a note on any large deposits or transfers from abroad');
  if (a.credit !== '2plus') docs.push('12 months of rent, phone and utility payments, to show credit without a long US history');
  if (a.down !== '30' && a.down !== '20') docs.push('A gift letter, if family is helping with the down payment');

  // Next steps, by timeline
  const steps = [];
  if (a.timeline === 'soon') {
    steps.push('Talk to 2 or 3 lenders this month and ask each one for a pre-approval. Checks within about two weeks count as one on your credit report.');
    steps.push('Ask each lender how many buyers on your status they have closed with this year.');
    steps.push('Line up an agent before you tour homes, so your offers are ready to go.');
  } else if (a.timeline === 'year') {
    steps.push('Pull your free credit report at annualcreditreport.com and fix any errors.');
    steps.push('Start gathering the documents in this roadmap now. Some, like a bank letter from abroad, take weeks.');
    steps.push('Talk to a lender for a pre-qualification, so you know your price range before you search.');
  } else {
    steps.push(a.credit === '2plus' ? 'Keep your credit clean: pay on time and keep card balances low.' : 'Build US credit now: one card paid in full every month is enough to start.');
    steps.push('Save toward the down payment shown for the loan types above.');
    steps.push('Use the Lanvivo tools below to learn what different prices and markets would mean for you.');
  }
  if (a.status === 'workvisa' || a.status === 'f1opt') steps.push('Check how long your visa or work permit has left. Many lenders want at least 12 months, or proof it is being renewed.');

  // Lanvivo tools
  const tools = [{ name: 'Mortgage Engine', why: 'See the loan products that fit your visa, income and credit in detail.', href: 'portal.html?tab=signup' }];
  if (invest) {
    tools.push({ name: 'Zipcode Rater', why: 'Score a rental market before you look at listings.', href: 'portal.html?tab=signup' });
    tools.push({ name: 'Zipcode ROI', why: 'Estimate yield and cash flow for a price in any zip code.', href: 'portal.html?tab=signup' });
    tools.push({ name: 'Cash Flow Analyzer', why: 'Run the full numbers on a specific property.', href: 'portal.html?tab=signup' });
    if (a.status === 'foreign') tools.push({ name: 'Rental Tax Withholding', why: 'See what the 30% default tax on rent would cost you, and how to elect out of it.', href: 'portal.html?tab=signup' });
  }
  tools.push({ name: 'Property Reports', why: 'Share the numbers with family, a lender or a CPA as a PDF or a link.', href: 'portal.html?tab=signup' });

  // Pros to put on the shortlist
  const pros = ['lender', 'agent'];
  if (invest || a.status === 'itin' || a.status === 'foreign') pros.push('cpa');

  const anyFits = loans.some(l => l.fits);
  let downNote = '';
  if (!anyFits && loans.length) {
    const lowest = Math.min(...loans.map(l => l.minDown));
    downNote = `The loan types above usually ask for about ${lowest}% down or more. Saving a little longer, looking at lower-priced areas, or a gift from family can close the gap.`;
  }

  return { loans, docs, steps, tools, pros, downNote, anyFits };
}

const STATUS_PHRASE = {
  workvisa: 'on a work visa', f1opt: 'on F-1 or OPT', greencard: 'with a green card',
  itin: 'with an ITIN', foreign: 'from outside the US', citizen: 'as a US citizen',
};
const GOAL_PHRASE = { live: 'a home to live in', invest: 'a rental property', both: 'a home and a rental' };
const TIME_PHRASE = { soon: 'in the next 3 months', year: 'in 3 to 12 months', later: 'in a year or more', exploring: 'when the time is right' };

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ── Quiz UI ─────────────────────────────────────────────────────────────────
const STORE_KEY = 'lv_intake';
let answers = {};
let step = 0;
try { answers = JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch (_) { answers = {}; }

function saveAnswers() { try { localStorage.setItem(STORE_KEY, JSON.stringify(answers)); } catch (_) {} }

function renderStep() {
  const q = QUESTIONS[step];
  document.getElementById('quiz-bar').style.width = `${Math.round((step / QUESTIONS.length) * 100)}%`;
  document.getElementById('quiz-step-label').textContent = `Question ${step + 1} of ${QUESTIONS.length}`;
  document.getElementById('quiz-q').textContent = q.q;
  document.getElementById('quiz-hint').textContent = q.hint || '';
  const box = document.getElementById('quiz-options');
  box.innerHTML = '';
  if (q.type === 'state') {
    const sel = document.createElement('select');
    sel.className = 'sh-select'; sel.id = 'quiz-state'; sel.setAttribute('aria-label', 'State');
    sel.innerHTML = '<option value="">Choose a state…</option><option value="unsure">Not sure yet</option>' +
      US_STATES.map(([c, n]) => `<option value="${c}">${n}</option>`).join('');
    sel.value = answers.state || '';
    sel.addEventListener('change', () => { answers.state = sel.value; saveAnswers(); updateNext(); });
    box.appendChild(sel);
  } else {
    q.options.forEach(o => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'sh-opt'; b.setAttribute('role', 'radio');
      b.dataset.value = o.v;
      b.setAttribute('aria-checked', answers[q.id] === o.v ? 'true' : 'false');
      b.innerHTML = `<span class="sh-opt-label">${o.l}</span>${o.s ? `<span class="sh-opt-sub">${o.s}</span>` : ''}`;
      b.addEventListener('click', () => {
        answers[q.id] = o.v; saveAnswers();
        box.querySelectorAll('.sh-opt').forEach(x => x.setAttribute('aria-checked', x === b ? 'true' : 'false'));
        updateNext();
      });
      box.appendChild(b);
    });
  }
  document.getElementById('quiz-back').disabled = step === 0;
  document.getElementById('quiz-next').textContent = step === QUESTIONS.length - 1 ? 'See my roadmap →' : 'Next →';
  updateNext();
}

function updateNext() {
  document.getElementById('quiz-next').disabled = !answers[QUESTIONS[step].id];
}

function showRoadmap() {
  const rm = buildRoadmap(answers);
  const where = answers.state && answers.state !== 'unsure' ? ` in ${STATE_NAME[answers.state]}` : '';
  document.getElementById('rm-title').textContent = `Buying ${GOAL_PHRASE[answers.goal]} ${STATUS_PHRASE[answers.status]}${where}.`;
  document.getElementById('rm-summary').textContent =
    `You hope to buy ${TIME_PHRASE[answers.timeline]}. ` +
    (rm.anyFits ? 'At least one of the loan types below fits the down payment you mentioned.'
                : 'Your down payment is below what these loan types usually ask for, so the steps below start there.');

  document.getElementById('rm-loans').innerHTML = rm.loans.map(l => `
    <div class="sh-loan">
      <div class="sh-loan-name">${escapeHtml(l.name)}</div>
      <span class="sh-badge ${l.fits ? 'fit' : 'gap'}">${l.fits ? 'Fits your down payment' : 'Usually needs more down'}</span>
      <div class="sh-loan-desc">${escapeHtml(l.desc)}</div>
      <div class="sh-loan-down">${escapeHtml(l.downText)}</div>
    </div>`).join('');
  document.getElementById('rm-down-note').textContent = rm.downNote;
  document.getElementById('rm-docs').innerHTML = rm.docs.map(d => `<li>${escapeHtml(d)}</li>`).join('');
  document.getElementById('rm-steps').innerHTML = rm.steps.map(d => `<li>${escapeHtml(d)}</li>`).join('');
  document.getElementById('rm-tools').innerHTML = rm.tools.map(t => `
    <a class="sh-tool" href="${t.href}"><div class="sh-tool-name">${escapeHtml(t.name)} →</div><div class="sh-tool-why">${escapeHtml(t.why)}</div></a>`).join('');

  // Pre-tick the pros this roadmap suggests (visitor can change them).
  document.querySelectorAll('#sl-pros input').forEach(i => { i.checked = rm.pros.includes(i.value); });

  document.getElementById('quiz').hidden = true;
  document.getElementById('roadmap').hidden = false;
  document.getElementById('roadmap').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function initQuiz() {
  document.getElementById('quiz-back').addEventListener('click', () => { if (step > 0) { step--; renderStep(); } });
  document.getElementById('quiz-next').addEventListener('click', () => {
    if (!answers[QUESTIONS[step].id]) return;
    if (step < QUESTIONS.length - 1) { step++; renderStep(); } else { showRoadmap(); }
  });
  document.getElementById('rm-edit').addEventListener('click', () => {
    step = 0;
    document.getElementById('roadmap').hidden = true;
    document.getElementById('quiz').hidden = false;
    renderStep();
    document.getElementById('intake').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  document.getElementById('sl-langs').innerHTML = LANGUAGES.map(l =>
    `<label class="sh-check"><input type="checkbox" name="langs" value="${l}"> ${l}</label>`).join('');
  document.getElementById('sl-form').addEventListener('submit', submitShortlist);
  renderStep();
}

// ── Shortlist request ───────────────────────────────────────────────────────
function showSlError(msg) {
  const el = document.getElementById('sl-error');
  el.textContent = msg; el.hidden = !msg;
}

async function submitShortlist(e) {
  e.preventDefault();
  const form = document.getElementById('sl-form');
  const pros = [...form.querySelectorAll('input[name="pros"]:checked')].map(i => i.value);
  const langs = [...form.querySelectorAll('input[name="langs"]:checked')].map(i => i.value);
  const name = form.elements.name.value.trim();
  const email = form.elements.email.value.trim();
  const phone = form.elements.phone.value.trim();
  if (!pros.length) return showSlError('Pick at least one: lender, agent or CPA.');
  if (!name) return showSlError('Please add your name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showSlError('Please check your email address.');
  if (!form.elements.consent.checked) return showSlError('Please tick the box so we can share your request with the pros on your shortlist.');
  showSlError('');

  const btn = document.getElementById('sl-submit');
  btn.disabled = true; btn.textContent = 'Sending…';

  const request = { pros, languages: langs, answers: { ...answers }, consent: true, submitted_at: new Date().toISOString() };
  const row = {
    user_id: null,
    category: 'shortlist',
    cta_id: 'intake-shortlist',
    name, email, phone: phone || null,
    note: JSON.stringify(request),
    saved_property_count: 0,
  };

  // Local backup first, same pattern as the other forms on the site.
  try {
    const list = JSON.parse(localStorage.getItem('lv_shortlist_requests') || '[]');
    list.push(row); localStorage.setItem('lv_shortlist_requests', JSON.stringify(list));
  } catch (_) {}

  let ok = false;
  const lvClient = getClient();
  if (lvClient) {
    try {
      const { data } = await lvClient.auth.getSession();
      if (data && data.session && data.session.user) row.user_id = data.session.user.id;
    } catch (_) {}
    try {
      const { error } = await lvClient.from('partner_leads').insert(row);
      if (error) console.error('Shortlist insert error:', error); else ok = true;
    } catch (err) { console.error('Shortlist insert error:', err); }
  }

  if (!ok) {
    btn.disabled = false; btn.textContent = 'Send me my shortlist →';
    return showSlError('Something went wrong sending your request. Please try again, or email hello@lanvivo.com.');
  }
  const proWords = pros.map(p => ({ lender: 'lenders', agent: 'agents', cpa: 'CPAs' }[p]));
  const list = proWords.length > 1 ? proWords.slice(0, -1).join(', ') + ' and ' + proWords.slice(-1) : proWords[0];
  form.hidden = true;
  const done = document.getElementById('sl-done');
  done.hidden = false;
  done.innerHTML = `<strong>Request received, ${escapeHtml(name.split(' ')[0])}.</strong><br>We'll email <strong>${escapeHtml(email)}</strong> with your shortlist of ${escapeHtml(list)}. Until then, the tools above are free to use.`;
}

window.LV = { buildRoadmap, QUESTIONS, submitShortlist, getAnswers: () => answers };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initQuiz); else initQuiz();
