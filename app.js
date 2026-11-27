const state = {
  business: null, records: [], assessments: [], record: null, selectedRecordId: null, assessment: null, mcdm: null,
  recommendations: null, schemes: [], schemeRecommendations: [], schemeFilter: { status: '', category: '', support: '' },
  schemeChatHistory: {}, role: 'user',
  loading: false,
  reset: { identifier: '', methods: [], token: '' },
  chat: []
};

function clearTenantState() {
  state.business = null;
  state.records = [];
  state.assessments = [];
  state.record = null;
  state.selectedRecordId = null;
  state.assessment = null;
  state.mcdm = null;
  state.recommendations = null;
  state.schemes = [];
  state.schemeRecommendations = [];
  state.schemeFilter = { status: '', category: '', support: '' };
  state.schemeChatHistory = {};
  state.role = 'user';
  state.historyYear = 'all';
  state.historyMonth = 'all';
  state.chat = [];
}

const routes = ['dashboard','business-profile','sustainability','assessment','mcdm','recommendations','government-schemes','ai-assistant'];
const steps = ['business-profile','sustainability','assessment','mcdm','recommendations'];
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const fmt = (value, fallback = '--') => value === null || value === undefined || Number.isNaN(Number(value)) ? fallback : typeof value === 'number' ? value.toLocaleString(undefined,{maximumFractionDigits:2}) : String(value);
const formValues = (form) => Object.fromEntries(new FormData(form).entries());
const $ = (selector) => document.querySelector(selector);

const api = {
  async request(path, options = {}) {
    const response = await fetch(path, { credentials:'same-origin', ...options, headers:{ ...(options.body ? {'Content-Type':'application/json'} : {}), ...(options.headers || {}) } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401) { state.business = null; location.hash = '#/login'; }
      const apiError = data.error || {};
      const details = apiError.details || {};
      const safeDetails = [
        apiError.code ? `Code: ${apiError.code}` : null,
        details.provider ? `Provider: ${String(details.provider).replace(/^./, (character) => character.toUpperCase())}` : null,
        Number.isFinite(details.httpStatus) ? `HTTP status: ${details.httpStatus}` : null,
        details.category ? `Category: ${details.category}` : null
      ].filter(Boolean);
      const message = data.message || apiError.message || 'Request failed.';
      throw new Error(safeDetails.length ? `${message}\n\n${safeDetails.join('\n')}` : message);
    }
    return data;
  },
  get(path) { return this.request(path); },
  post(path, body) { return this.request(path,{method:'POST',body:JSON.stringify(body)}); },
  put(path, body) { return this.request(path,{method:'PUT',body:JSON.stringify(body)}); }
};

function notice(message, error = false) { return message ? `<div class="notice ${error ? 'error' : ''}">${esc(message)}</div>` : ''; }
function pageHeading(eyebrow, title, subtitle, actions = '') { return `<div class="page-heading"><div><div class="eyebrow">${eyebrow}</div><h1>${title}</h1><p class="lede">${subtitle}</p></div>${actions}</div>`; }
function stepper(current) { const index = steps.indexOf(current); return `<div class="stepper">${steps.map((step, i) => `<div class="step ${i === index ? 'current' : ''} ${i < index ? 'done' : ''}"><span class="step-number">${i < index ? '✓' : i + 1}</span>${step.replace('-', ' ')}</div>`).join('')}</div>`; }
function button(label, href, cls='btn') { return href ? `<a class="${cls}" href="#/${href}">${label}</a>` : `<button class="${cls}" type="submit">${label}</button>`; }

function authView(mode = 'login', message = '') {
  const titles = {login:'Welcome back',register:'Create your account',forgot:'Recover your account',delivery:'Choose delivery method',verify:'Verify your OTP',reset:'Set a new password',success:'Password updated'};
  const body = {
    login:`<form data-action="login"><div class="form-grid"><label class="field">Email<input name="email" type="email" required autocomplete="email"></label><label class="field">Password<input name="password" type="password" required autocomplete="current-password"></label></div><div class="actions">${button('Sign in',null,'btn')}</div></form><div class="auth-footer"><button data-auth="forgot">Forgot password?</button><br><br>New to MSMEAssist? <button data-auth="register">Create an account</button></div>`,
    register:`<form data-action="register"><div class="form-section"><h3>Account</h3><div class="form-grid"><label class="field">Full name<input name="name" required></label><label class="field">Email<input name="email" type="email" required></label><label class="field">Mobile<input name="mobile" inputmode="numeric" required></label><label class="field">Password<input name="password" type="password" required><small>At least 8 characters with a letter and number.</small></label></div></div><div class="form-section"><h3>Business profile</h3><div class="form-grid"><label class="field">Business name<input name="businessName" required></label><label class="field">Business type<input name="businessType" required></label><label class="field">Industry<input name="industry" required></label><label class="field">Location<input name="location" required></label><label class="field">MSME category<select name="msmeCategory" required><option value="">Select category</option><option>Micro</option><option>Small</option><option>Medium</option></select></label><label class="field">Udyam number<input name="udyamNumber"></label></div></div><div class="actions">${button('Create account',null,'btn')}</div></form><div class="auth-footer">Already registered? <button data-auth="login">Sign in</button></div>`,
    forgot:`<form data-action="forgot"><label class="field">Email or mobile<input name="identifier" required autofocus><small>We will show available delivery options without revealing account details.</small></label><br>${button('Continue',null,'btn')}</form><div class="auth-footer"><button data-auth="login">Back to sign in</button></div>`,
    delivery:`<div class="lede">Choose where to receive your one-time password.</div><div class="actions" style="margin-top:22px">${state.reset.methods.map(method => `<button class="btn" data-delivery="${method}">Send OTP to ${method}</button>`).join('')}</div><div class="auth-footer"><button data-auth="forgot">Back</button></div>`,
    verify:`<form data-action="verify"><label class="field">6-digit OTP<input name="otp" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" required autofocus></label><br>${button('Verify OTP',null,'btn')}</form><div class="auth-footer"><button data-action="resend">Resend OTP</button> &nbsp; <button data-auth="login">Cancel</button></div>`,
    reset:`<form data-action="reset"><div class="form-grid"><label class="field">New password<input name="newPassword" type="password" required></label><label class="field">Confirm password<input name="confirmPassword" type="password" required></label></div><br>${button('Update password',null,'btn')}</form>`,
    success:`<div class="notice">Your password has been updated successfully.</div><a class="btn" href="#/login">Return to sign in</a>`
  }[mode];
  return `<main class="auth-layout"><section class="auth-card"><a class="brand" href="#/login"><span class="brand-mark">M</span>MSMEAssist</a><div class="eyebrow">Sustainability workspace</div><h1>${titles[mode]}</h1><p class="lede">${mode === 'register' ? 'Build a clearer, more sustainable operating plan for your business.' : 'A focused workspace for sustainability decisions, recommendations, and support.'}</p><div style="margin-top:22px">${notice(message)}${body}</div></section></main>`;
}

function header() {
  const path = currentRoute();
  const nav = [['dashboard','Dashboard'],['business-profile','Profile'],['sustainability','Sustainability'],['assessment','Assessment'],['mcdm','Decision support'],['recommendations','Recommendations'],['government-schemes','Schemes'],['ai-assistant','AI assistant']];
  const adminNav = state.role === 'admin' ? [['admin','⚙ Admin']] : [];
  return `<header class="site-header"><div class="header-inner"><a class="brand" href="#/dashboard"><span class="brand-mark">M</span>MSMEAssist</a><button class="menu-toggle" data-menu>Menu</button><nav class="nav">${[...nav,...adminNav].map(([href,label]) => `<a class="${path===href?'active':''}" href="#/${href}">${label}</a>`).join('')}</nav><div class="user-menu"><span class="avatar">${esc((state.business?.businessName || state.business?.name || '?').slice(0,1).toUpperCase())}</span><span class="user-label">${esc(state.business?.businessName || state.business?.name || 'Workspace')}</span>${state.role==='admin'?'<span class="badge eligible" style="font-size:10px;padding:3px 8px">Admin</span>':''}<button class="btn ghost" data-logout>Log out</button></div></div></header>`;
}
function shell(content) { return `${header()}<main class="page">${content}</main>`; }
function currentRoute() { const value = location.hash.replace(/^#\/?/,'').split('?')[0] || 'dashboard'; return value; }
function layout(content) { $('#app').innerHTML = content; bindGlobal(); }
function bindGlobal() { $('[data-menu]')?.addEventListener('click', () => $('.nav')?.classList.toggle('open')); $('[data-logout]')?.addEventListener('click', logout); document.querySelectorAll('[data-route]').forEach((el) => el.addEventListener('click', () => { location.hash = `#/${el.dataset.route}`; })); }

async function dashboard() {
  let data; try { data = await api.get('/api/dashboard/summary'); state.business=data.business; state.record=data.sustainability; state.assessment=data.assessment; state.mcdm=data.mcdm; state.recommendations=data.recommendations?.length ? {recommendations:data.recommendations} : null; state.schemes=data.schemeEligibility || []; } catch (error) { return shellPage(pageHeading('Workspace','Dashboard','Unable to load your workspace right now.') + notice(error.message,true)); }
  const score = state.assessment?.scores?.overall; const recs = state.recommendations?.recommendations || [];
  return shellPage(pageHeading('Workspace',`Welcome back, ${esc(state.business?.businessName || state.business?.name || 'there')}`, 'A concise view of the signals that matter most for your next sustainability decision.', `<a class="btn" href="#/sustainability">Add reporting data</a>`) + `<div class="grid grid-4"><div class="panel metric score-panel"><span class="metric-label">Sustainability score</span><span class="metric-value">${score == null ? '--' : `${fmt(score)} / 100`}</span><span class="metric-note">${esc(state.assessment?.status || 'Assessment pending')}</span></div><div class="panel metric"><span class="metric-label">Reporting period</span><span class="metric-value">${state.record ? `${state.record.reportingYear}-${String(state.record.reportingMonth).padStart(2,'0')}` : '--'}</span><span class="metric-note">Latest saved data</span></div><div class="panel metric"><span class="metric-label">Decision support</span><span class="metric-value">${state.mcdm ? `${fmt(state.mcdm.finalScore)}` : '--'}</span><span class="metric-note">MCDM final score</span></div><div class="panel metric"><span class="metric-label">Open priorities</span><span class="metric-value">${state.mcdm?.priorityAreas?.length || recs.length || '--'}</span><span class="metric-note">Areas to act on</span></div></div><div class="grid grid-2" style="margin-top:18px"><section class="panel"><div class="panel-title"><div><h2>Key sustainability metrics</h2><p>Latest calculated indicators from Model 2.</p></div><a class="btn secondary" href="#/assessment">View assessment</a></div>${state.assessment ? metricRows(state.assessment) : empty('No assessment yet','Save sustainability data to calculate your first assessment.','sustainability')}</section><section class="panel"><div class="panel-title"><div><h2>Top priorities</h2><p>Model 3 areas that deserve attention.</p></div><a class="btn secondary" href="#/mcdm">Decision support</a></div>${state.mcdm?.priorityAreas?.length ? `<div class="list">${state.mcdm.priorityAreas.slice(0,4).map(area=>`<div class="list-item"><h3>${esc(area)}</h3><p>Review the decision-support detail and recommended action.</p></div>`).join('')}</div>` : empty('No priorities yet','Complete the assessment workflow to see priorities.','assessment')}</section></div><section class="panel" style="margin-top:18px"><div class="panel-title"><div><h2>Recommended actions</h2><p>Prioritized from your latest decision-support result.</p></div><a class="btn" href="#/recommendations">View recommendations</a></div>${recs.length ? recommendationCards(recs.slice(0,3)) : empty('No recommendations yet','Run the decision-support workflow to generate actions.','mcdm')}</section><div class="grid grid-2" style="margin-top:18px"><section class="panel"><div class="panel-title"><div><h2>Government support</h2><p>Latest deterministic eligibility results.</p></div><a class="btn secondary" href="#/government-schemes">Explore schemes</a></div>${state.schemes.length ? schemeCards(state.schemes.slice(0,3)) : empty('No scheme results yet','Evaluate schemes after completing the workflow.','government-schemes')}</section><section class="panel"><div class="panel-title"><div><h2>Ask MSMEAssist AI</h2><p>Use verified connected knowledge sources.</p></div><a class="btn secondary" href="#/ai-assistant">Open assistant</a></div><p class="lede">Explore government schemes and sustainability guidance grounded in your saved context.</p></section></div>`);
}
function metricRows(a) { return `<div class="kv"><span>Carbon emissions</span><strong>${fmt(a.carbon?.totalEmissions)} kg CO₂e</strong></div><div class="kv"><span>Total energy</span><strong>${fmt(a.energy?.totalEnergy)} kWh</strong></div><div class="kv"><span>Water consumption</span><strong>${fmt(a.water?.consumption)} L</strong></div><div class="kv"><span>Waste generated</span><strong>${fmt(a.waste?.total)} kg</strong></div>`; }

// Compact scheme cards for dashboard — shows just name, status, explanation
function schemeCards(items) {
  if (!items || !items.length) return '';
  return '<div class="list">' + items.map(function(item) {
    var statusMap = { ELIGIBLE:'eligible', POTENTIAL_MATCH:'potential', NEEDS_INFORMATION:'needs-info', NOT_ELIGIBLE:'not-eligible', VERIFY:'verify' };
    var statusLabel = { ELIGIBLE:'Eligible', POTENTIAL_MATCH:'Potential match', NEEDS_INFORMATION:'Needs info', NOT_ELIGIBLE:'Not eligible', VERIFY:'Verify' };
    var status = item.status || 'VERIFY';
    return '<article class="list-item">' +
      '<div class="panel-title"><div>' +
        '<h3>' + esc(item.schemeName || item.schemeKey || 'Scheme') + '</h3>' +
        '<p>' + esc(item.ministry || 'Government scheme') + '</p>' +
      '</div>' +
      '<span class="badge ' + (statusMap[status]||'medium') + '">' + (statusLabel[status]||esc(status)) + '</span>' +
      '</div>' +
      '<p>' + esc(item.explanation || item.description || '') + '</p>' +
      (item.applicationUrl ? '<a href="' + esc(item.applicationUrl) + '" target="_blank" rel="noreferrer" class="btn ghost">Official source</a>' : '') +
    '</article>';
  }).join('') + '</div>';
}
function empty(title,text,route) { return `<div class="empty"><h3>${title}</h3><p>${text}</p>${route ? `<a class="btn secondary" href="#/${route}">Continue</a>` : ''}</div>`; }
function shellPage(content) { return shell(content); }

function profilePage() {
  const b = state.business || {};
  const intendedSupport = Array.isArray(b.intendedSupport) ? b.intendedSupport : [];
  const supportOptions = ['Loan','Subsidy','Credit Guarantee','Certification','Sustainability','Technology Upgrade','Marketing','Training','Other'];
  const indianStates = ['Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh','Goa','Gujarat','Haryana','Himachal Pradesh','Jharkhand','Karnataka','Kerala','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal','Delhi','Jammu & Kashmir','Ladakh','Puducherry','Chandigarh','Andaman & Nicobar Islands','Dadra & Nagar Haveli','Daman & Diu','Lakshadweep'];

  // Build checkbox HTML separately to avoid nested template literal issues
  const checkboxHtml = supportOptions.map(function(opt) {
    const checked = intendedSupport.includes(opt) ? 'checked' : '';
    return '<label class="check"><input type="checkbox" name="intendedSupport_' + opt + '" ' + checked + '>' + opt + '</label>';
  }).join('');

  const stateOptions = indianStates.map(function(s) {
    return '<option ' + (b.state === s ? 'selected' : '') + '>' + s + '</option>';
  }).join('');

  return shellPage(
    pageHeading('Step 1 of 5','Business profile','Tell us about your business so MSMEAssist can personalize your sustainability analysis and scheme recommendations.') +
    stepper('business-profile') +
    `<form class="panel" data-action="profile">
      <div class="form-section"><h3>Business information</h3><div class="form-grid">
        <label class="field">Business name<input name="businessName" value="${esc(b.businessName)}" required></label>
        <label class="field">Business type<input name="businessType" value="${esc(b.businessType)}" required></label>
        <label class="field">Industry / Sector<input name="industry" value="${esc(b.industry)}" required><small>e.g. Textile Manufacturing, Food Processing, Auto Components</small></label>
      </div></div>
      <div class="form-section"><h3>Contact information</h3><div class="form-grid">
        <label class="field">Name<input name="name" value="${esc(b.name)}" required></label>
        <label class="field">Email<input name="email" value="${esc(b.email)}" disabled><small>Email is managed by your account.</small></label>
        <label class="field">Mobile<input name="mobile" value="${esc(b.mobile)}" required></label>
      </div></div>
      <div class="form-section"><h3>Business classification</h3><div class="form-grid">
        <label class="field">MSME category<select name="msmeCategory" required><option value="">Select category</option>${['Micro','Small','Medium'].map(x=>'<option '+(b.msmeCategory===x?'selected':'')+'>'+x+'</option>').join('')}</select></label>
        <label class="field">Udyam number<input name="udyamNumber" value="${esc(b.udyamNumber)}"><small>Required for most central government schemes.</small></label>
        <label class="field">Business stage<select name="businessStage"><option value="">Select stage</option>${['New','Existing'].map(x=>'<option '+(b.businessStage===x?'selected':'')+'>'+x+'</option>').join('')}</select><small>New unit or existing enterprise?</small></label>
        <label class="field">Business constitution<select name="businessConstitution"><option value="">Select constitution</option>${['Proprietorship','Partnership','LLP','Private Limited','OPC','Society','Trust','Co-operative','Other'].map(x=>'<option '+(b.businessConstitution===x?'selected':'')+'>'+x+'</option>').join('')}</select></label>
      </div></div>
      <div class="form-section"><h3>Location</h3><div class="form-grid">
        <label class="field full">Location / Address<input name="location" value="${esc(b.location)}" required></label>
        <label class="field">State<select name="state"><option value="">Select state</option>${stateOptions}</select></label>
        <label class="field">District<input name="district" value="${esc(b.district)}" placeholder="Optional"></label>
        <label class="field">Area type<select name="ruralUrban"><option value="">Select type</option>${['Rural','Urban','Semi-Urban'].map(x=>'<option '+(b.ruralUrban===x?'selected':'')+'>'+x+'</option>').join('')}</select></label>
      </div></div>
      <div class="form-section"><h3>Scheme-matching details <span style="font-weight:400;color:#888;font-size:12px">(optional — improves scheme recommendations)</span></h3><div class="form-grid">
        <label class="field">Project cost (&#8377; lakhs)<input name="projectCost" type="number" min="0" step="0.01" value="${b.projectCost!=null?esc(b.projectCost):''}"><small>Required for PMEGP and CGTMSE eligibility checks.</small></label>
        <label class="field">Funding requirement (&#8377; lakhs)<input name="fundingRequirement" type="number" min="0" step="0.01" value="${b.fundingRequirement!=null?esc(b.fundingRequirement):''}"></label>
        <label class="field">Owner age<input name="ownerAge" type="number" min="18" max="100" value="${b.ownerAge!=null?esc(b.ownerAge):''}"><small>Required for PMEGP age eligibility.</small></label>
        <label class="field">Owner category<select name="ownerCategory"><option value="">Select category</option>${['General','SC','ST','OBC','Minority','Women','PwD'].map(x=>'<option '+(b.ownerCategory===x?'selected':'')+'>'+x+'</option>').join('')}</select></label>
        <label class="field">Owner gender<select name="ownerGender"><option value="">Select gender</option>${['Male','Female','Other'].map(x=>'<option '+(b.ownerGender===x?'selected':'')+'>'+x+'</option>').join('')}</select></label>
      </div>
      <div class="form-section" style="margin-top:14px"><h4 style="margin-bottom:8px;font-size:13px">Intended support type <span style="font-weight:400;color:#888">(select all that apply)</span></h4>
      <div class="checkbox-grid">${checkboxHtml}</div>
      </div></div>
      <div data-notice></div>
      <div class="actions"><button class="btn" type="submit">Save profile</button><a class="btn secondary" href="#/sustainability">Continue to sustainability data</a></div>
    </form>`
  );
}

function sustainabilityPage() { const r=state.record||{}; const v={...r.energy,...r.production,...r.water,...r.waste}; const checks=r.greenPractices||{}; return shellPage(pageHeading('Step 2 of 5','Sustainability data','Capture one reporting period. Calculations remain authoritative in the backend.',`<button class="btn secondary" data-refresh-records>Refresh records</button>`) + stepper('sustainability') + `<div class="grid grid-2"><form class="panel" data-action="sustainability"><div class="form-section"><h3>Reporting period</h3><div class="form-grid"><label class="field">Reporting month<select name="reportingMonth" required>${Array.from({length:12},(_,i)=>`<option value="${i+1}" ${(r.reportingMonth||new Date().getMonth()+1)==i+1?'selected':''}>${i+1}</option>`).join('')}</select></label><label class="field">Reporting year<input name="reportingYear" type="number" min="2000" max="2200" value="${r.reportingYear||new Date().getFullYear()}" required></label><label class="field">Production quantity<input name="productionQuantity" type="number" min="0" value="${esc(v.productionQuantity)}" required></label><label class="field">Revenue<input name="revenue" type="number" min="0" value="${esc(v.revenue)}" required></label></div></div><div class="form-section"><h3>Energy & activity</h3>${numberFields([['electricityConsumption','Electricity consumption'],['diesel','Diesel'],['petrol','Petrol'],['lpg','LPG'],['naturalGas','Natural gas'],['renewableElectricity','Renewable energy']],v)}</div><div class="form-section"><h3>Water</h3>${numberFields([['freshwater','Freshwater'],['recycledWater','Recycled water'],['waterConsumption','Water consumption'],['waterDischarge','Water discharge'],['rainwaterHarvesting','Rainwater harvesting']],v)}</div><div class="form-section"><h3>Waste</h3>${numberFields([['totalWaste','Total waste'],['recycled','Recycled'],['reused','Reused'],['composted','Composted'],['landfilled','Landfilled'],['incinerated','Incinerated'],['hazardousWaste','Hazardous waste'],['nonHazardousWaste','Non-hazardous waste']],v)}</div><div class="form-section"><h3>Green practices</h3><div class="checkbox-grid">${[['solarEnergy','Solar energy'],['energyEfficientEquipment','Energy-efficient equipment'],['wasteSegregation','Waste segregation'],['waterReuse','Water reuse'],['environmentalMonitoring','Environmental monitoring'],['greenCertification','Green certification']].map(([name,label])=>`<label class="check"><input type="checkbox" name="${name}" ${checks[name]?'checked':''}>${label}</label>`).join('')}</div></div><div data-notice></div><div class="actions"><button class="btn" type="submit">Save sustainability data</button><a class="btn secondary" href="#/assessment">Run assessment</a></div></form><section class="panel"><div class="panel-title"><div><h2>Saved periods</h2><p>Stored in MongoDB through the existing API.</p></div></div>${state.records.length ? `<div class="list">${state.records.map(record=>`<button class="list-item" data-record="${record._id}" style="text-align:left;background:#fff"><h3>${record.reportingYear}-${String(record.reportingMonth).padStart(2,'0')}</h3><p>Production: ${fmt(record.production?.productionQuantity)} · Revenue: ${fmt(record.production?.revenue)}</p></button>`).join('')}</div>` : empty('No reporting periods','Save your first sustainability record above.')}</section></div>`); }
function historyPeriodLabel(record) { return `${record.reportingYear}-${String(record.reportingMonth).padStart(2, '0')}`; }
function historyAssessment(record) { return state.assessments.find((assessment) => String(assessment.sustainabilityRecordId) === String(record._id) && Number(assessment.reportingYear) === Number(record.reportingYear) && Number(assessment.reportingMonth) === Number(record.reportingMonth)); }
function historyCards(records) {
  if (!records.length) return `<div class="empty"><h3>No sustainability records found for this period.</h3><p>Add a reporting period to begin building your history.</p><button class="btn secondary" type="button" data-new-record>Add reporting data</button></div>`;
  return `<div class="list">${records.map((record) => { const assessment = historyAssessment(record); const selected = String(state.record?._id) === String(record._id); return `<article class="list-item" style="background:${selected ? '#f0f8f1' : '#fff'}"><div class="panel-title"><div><h3>${new Date(2000, record.reportingMonth - 1).toLocaleString(undefined, { month: 'long' })} ${record.reportingYear}</h3><p>${selected ? 'Currently selected' : 'Saved reporting period'}</p></div>${assessment ? `<span class="badge">Assessed</span>` : '<span class="badge medium">Not assessed</span>'}</div><div class="kv"><span>Production</span><strong>${fmt(record.production?.productionQuantity)}</strong></div><div class="kv"><span>Revenue</span><strong>${fmt(record.production?.revenue)}</strong></div><div class="kv"><span>Energy</span><strong>${assessment ? `${fmt(assessment.energy?.totalEnergy)} kWh` : 'Not assessed'}</strong></div><div class="kv"><span>Carbon</span><strong>${assessment ? `${fmt(assessment.carbon?.totalEmissions)} kg CO₂e` : 'Not assessed'}</strong></div><div class="kv"><span>Waste</span><strong>${fmt(record.waste?.totalWaste)} kg</strong></div><div class="kv"><span>Overall score</span><strong>${assessment ? `${fmt(assessment.scores?.overall)} / 100` : 'Not assessed'}</strong></div><div class="actions" style="margin-top:14px"><button class="btn secondary" type="button" data-view-record="${record._id}">View / Edit</button><button class="btn danger" type="button" data-delete-record="${record._id}">Delete</button></div></article>`; }).join('')}</div>`;
}
function sustainabilityHistoryPage() { const record=state.record||{}; const values={...record.energy,...record.production,...record.water,...record.waste}; const checks=record.greenPractices||{}; const years=[...new Set(state.records.map((item)=>item.reportingYear))].sort((a,b)=>b-a); const yearFilter=state.historyYear||'all'; const monthFilter=state.historyMonth||'all'; const filtered=state.records.filter((item)=>(yearFilter==='all'||Number(item.reportingYear)===Number(yearFilter))&&(monthFilter==='all'||Number(item.reportingMonth)===Number(monthFilter))); return shellPage(pageHeading('Step 2 of 5','Sustainability data','Capture one reporting period. Calculations remain authoritative in the backend.',`<button class="btn secondary" data-refresh-records>Refresh records</button>`) + stepper('sustainability') + `<div class="grid grid-2"><form class="panel" data-action="sustainability"><div class="form-section"><h3>Reporting period</h3><div class="form-grid"><label class="field">Reporting month<select name="reportingMonth" required>${Array.from({length:12},(_,i)=>`<option value="${i+1}" ${(record.reportingMonth||new Date().getMonth()+1)==i+1?'selected':''}>${i+1}</option>`).join('')}</select></label><label class="field">Reporting year<input name="reportingYear" type="number" min="2000" max="2200" value="${record.reportingYear||new Date().getFullYear()}" required></label><label class="field">Production quantity<input name="productionQuantity" type="number" min="0" value="${esc(values.productionQuantity)}" required></label><label class="field">Revenue<input name="revenue" type="number" min="0" value="${esc(values.revenue)}" required></label></div></div><div class="form-section"><h3>Energy & activity</h3>${numberFields([['electricityConsumption','Electricity consumption'],['diesel','Diesel'],['petrol','Petrol'],['lpg','LPG'],['naturalGas','Natural gas'],['renewableElectricity','Renewable energy']],values)}</div><div class="form-section"><h3>Water</h3>${numberFields([['freshwater','Freshwater'],['recycledWater','Recycled water'],['waterConsumption','Water consumption'],['waterDischarge','Water discharge'],['rainwaterHarvesting','Rainwater harvesting']],values)}</div><div class="form-section"><h3>Waste</h3>${numberFields([['totalWaste','Total waste'],['recycled','Recycled'],['reused','Reused'],['composted','Composted'],['landfilled','Landfilled'],['incinerated','Incinerated'],['hazardousWaste','Hazardous waste'],['nonHazardousWaste','Non-hazardous waste']],values)}</div><div class="form-section"><h3>Green practices</h3><div class="checkbox-grid">${[['solarEnergy','Solar energy'],['energyEfficientEquipment','Energy-efficient equipment'],['wasteSegregation','Waste segregation'],['waterReuse','Water reuse'],['environmentalMonitoring','Environmental monitoring'],['greenCertification','Green certification']].map(([name,label])=>`<label class="check"><input type="checkbox" name="${name}" ${checks[name]?'checked':''}>${label}</label>`).join('')}</div></div><div data-notice></div><div class="actions"><button class="btn" type="submit">Save sustainability data</button><a class="btn secondary" href="#/assessment">Run assessment</a></div></form><section class="panel"><div class="panel-title"><div><h2>Sustainability History</h2><p>Historical periods for this authenticated business.</p></div></div><div class="form-grid" style="margin-bottom:18px"><label class="field">Year<select data-history-year><option value="all">All Years</option>${years.map((year)=>`<option value="${year}" ${String(yearFilter)===String(year)?'selected':''}>${year}</option>`).join('')}</select></label><label class="field">Month<select data-history-month><option value="all">All Months</option>${Array.from({length:12},(_,i)=>`<option value="${i+1}" ${String(monthFilter)===String(i+1)?'selected':''}>${new Date(2000,i,1).toLocaleString(undefined,{month:'long'})}</option>`).join('')}</select></label></div>${historyCards(filtered)}</section></div>`); }
function numberFields(fields,v) { return `<div class="form-grid">${fields.map(([name,label])=>`<label class="field">${label}<input name="${name}" type="number" min="0" value="${esc(v[name])}" required></label>`).join('')}</div>`; }

function assessmentPage() {
  const a = state.assessment;
  const isPartial = a && (a.status === 'partial' || a.status === 'incomplete');
  const partialNote = isPartial
    ? '<div class="notice" style="margin-bottom:16px">\u2139\uFE0F <strong>Partial assessment.</strong> Some metrics need a non-zero production quantity. You can still continue to decision support.</div>'
    : '';

  if (!a) return shellPage(
    pageHeading('Step 3 of 5','Sustainability assessment','Review the calculated Model 2 result. No scores are recalculated in the browser.','<button class="btn" data-action="calculate-assessment">Calculate assessment</button>') +
    stepper('assessment') +
    empty('No assessment yet','Save sustainability data, then click Calculate assessment above.','sustainability')
  );

  const scoreCards = [['Carbon', a.scores?.pollution ?? a.carbon?.totalEmissions],['Energy',a.scores?.energy],['Water',a.scores?.water],['Waste',a.scores?.waste]]
    .map(function(pair) { return '<div class="panel metric"><span class="metric-label">'+pair[0]+'</span><span class="metric-value">'+(pair[1]!=null?fmt(pair[1]):'--')+'</span><span class="metric-note">Model 2 result</span></div>'; }).join('');

  const scoreBreakdown = [['Energy',a.scores?.energy],['Renewable energy',a.scores?.renewableEnergy],['Water',a.scores?.water],['Waste',a.scores?.waste],['Pollution',a.scores?.pollution],['Sustainable operations',a.scores?.sustainableOperations]]
    .map(function(pair) { return '<div class="kv"><span>'+pair[0]+'</span><strong>'+(pair[1]!=null?(fmt(pair[1])+' / 100'):'--')+'</strong></div>'; }).join('');

  return shellPage(
    pageHeading('Step 3 of 5','Sustainability assessment','Review the calculated Model 2 result. No scores are recalculated in the browser.','<button class="btn" data-action="calculate-assessment">Calculate assessment</button>') +
    stepper('assessment') +
    partialNote +
    '<div class="grid grid-4">' +
      '<div class="panel metric score-panel"><span class="metric-label">Overall score</span><span class="metric-value">'+(a.scores?.overall!=null?(fmt(a.scores.overall)+' / 100'):'--')+'</span><span class="metric-note">'+esc(a.status)+'</span></div>' +
      scoreCards +
    '</div>' +
    '<div class="grid grid-2" style="margin-top:18px">' +
      '<section class="panel"><div class="panel-title"><div><h2>Key metrics</h2><p>Calculated values for the latest period.</p></div></div>'+metricRows(a)+'</section>' +
      '<section class="panel"><div class="panel-title"><div><h2>Score breakdown</h2><p>Backend-provided component scores.</p></div></div>'+scoreBreakdown+'</section>' +
    '</div>' +
    '<div class="actions" style="margin-top:20px"><a class="btn" href="#/mcdm">Continue to decision support</a></div>'
  );
}

function mcdmPage() {
  const m = state.mcdm;
  if (!m) return shellPage(
    pageHeading('Step 4 of 5','Decision support','Evaluate sustainability priorities using multi-criteria decision analysis.','<button class="btn" data-action="calculate-mcdm">Calculate decision support</button>') +
    stepper('mcdm') +
    empty('Decision support is not ready','Calculate your sustainability assessment first, then run decision support.','assessment')
  );

  const singleNote = m.singlePeriod ? '<div class="notice" style="margin-bottom:16px">&#128202; <strong>First reporting period.</strong> Decision support is running on expert (BWM) weights. Add more monthly data to enable full hybrid weighting.</div>' : '';
  const warnHtml  = (Array.isArray(m.warnings) && m.warnings.length) ? '<div class="notice" style="margin-bottom:12px">'+m.warnings.map(esc).join('<br>')+'</div>' : '';

  const strengthsHtml = m.singlePeriod
    ? '<span class="metric-note">Strengths identified after your second reporting period.</span>'
    : ((m.strengths||[]).map(function(x){return '<div>'+esc(x)+'</div>';}).join('') || '<span class="metric-note">None identified</span>');

  const priorityHtml = (m.priorityAreas||[]).map(function(x){return '<div>'+esc(x)+'</div>';}).join('') || '<span class="metric-note">None identified</span>';

  const weightsHtml = Object.entries(m.weights||{}).map(function(e){
    return '<div class="kv"><span>'+esc(e[0])+'</span><strong>'+fmt(Number(e[1])*100)+'%</strong></div>';
  }).join('');

  const perfHtml = (m.criterionPerformance||[]).map(function(item){
    return '<div class="kv"><span>'+esc(item.criterion)+'</span><strong>'+esc(String(item.currentValue??'--'))+'</strong></div>';
  }).join('') || '<span class="metric-note">No detail available.</span>';

  const focusTitle = m.singlePeriod ? 'Top focus areas for your first period' : 'Weaknesses and next priorities';
  const focusDesc  = m.singlePeriod ? 'Based on expert criterion importance weights.' : 'Use these backend insights to guide your next action.';
  const focusHtml  = m.singlePeriod
    ? ((m.priorityAreas||[]).map(function(a){return '<div class="list-item"><h3>'+esc(a)+'</h3><p>High-weight criterion — focus here for most impact in your first period.</p></div>';}).join('') || '<p class="metric-note">No priority areas identified.</p>')
    : ((m.weaknesses||[]).map(function(x){return '<div class="list-item"><p>'+esc(x)+'</p></div>';}).join('') || '<p class="metric-note">No weaknesses identified.</p>');

  const weightLabel = m.singlePeriod ? 'Expert (BWM) weights — will blend with data-driven weights after a second period.' : 'Hybrid BWM + Entropy weights from the backend MCDM engine.';
  const perfLabel   = m.singlePeriod ? 'Your first-period baseline values.' : 'Normalized values and weighted contribution.';

  return shellPage(
    pageHeading('Step 4 of 5','Decision support','Evaluate sustainability priorities using multi-criteria decision analysis.','<button class="btn" data-action="calculate-mcdm">Calculate decision support</button>') +
    stepper('mcdm') +
    singleNote + warnHtml +
    '<div class="grid grid-3">' +
      '<div class="panel metric score-panel"><span class="metric-label">Final sustainability score</span><span class="metric-value">'+fmt(m.finalScore)+' / 100</span><span class="metric-note">'+(m.singlePeriod?'First-period baseline':esc(m.status))+'</span></div>' +
      '<div class="panel"><div class="metric-label">Strengths</div><div class="list" style="margin-top:18px">'+strengthsHtml+'</div></div>' +
      '<div class="panel"><div class="metric-label">Priority areas</div><div class="list" style="margin-top:18px">'+priorityHtml+'</div></div>' +
    '</div>' +
    '<div class="grid grid-2" style="margin-top:18px">' +
      '<section class="panel"><div class="panel-title"><div><h2>Criterion weights</h2><p>'+weightLabel+'</p></div></div>'+weightsHtml+'</section>' +
      '<section class="panel"><div class="panel-title"><div><h2>Criterion performance</h2><p>'+perfLabel+'</p></div></div>'+perfHtml+'</section>' +
    '</div>' +
    '<section class="panel" style="margin-top:18px">' +
      '<div class="panel-title"><div><h2>'+focusTitle+'</h2><p>'+focusDesc+'</p></div></div>' +
      focusHtml +
      '<div class="actions" style="margin-top:20px"><a class="btn" href="#/recommendations">View recommendations</a></div>' +
    '</section>'
  );
}


function recommendationCards(items) {
  if (!items || !items.length) return "";
  return "<div class=\"list\">" + items.map(function(item) {
    return "<article class=\"list-item\">" +
      "<div class=\"panel-title\"><div>" +
        "<h3>" + esc(item.title||item.name||"Recommendation") + "</h3>" +
        "<p>" + esc(item.category||"Sustainability action") + "</p>" +
      "</div>" +
      "<span class=\"badge " + (item.priority||"").toLowerCase() + "\">" + esc(item.priority||"Priority") + "</span></div>" +
      "<p><strong>Reason:</strong> " + esc(item.reason) + "</p>" +
      "<p><strong>Suggested action:</strong> " + esc(item.action) + "</p>" +
      "<p><strong>Expected improvement:</strong> " + esc(item.expectedImprovement) + "</p>" +
    "</article>";
  }).join("") + "</div>";
}
function recommendationsPage() {
  var items = state.recommendations && state.recommendations.recommendations ? state.recommendations.recommendations : [];
  return shellPage(
    pageHeading("Step 5 of 5","Recommendations","Practical actions generated from your saved assessment and decision-support results.",
      "<button class=\"btn\" data-action=\"generate-recommendations\">Refresh recommendations</button>") +
    stepper("recommendations") +
    (items.length
      ? recommendationCards(items) + "<div class=\"actions\" style=\"margin-top:22px\"><a class=\"btn\" href=\"#/government-schemes\">Explore government schemes</a></div>"
      : empty("No recommendations yet","Complete decision support to generate prioritized actions.","mcdm"))
  );
}

function schemeStatusBadge(status) {
  var map   = { ELIGIBLE:"eligible", POTENTIAL_MATCH:"potential", NEEDS_INFORMATION:"needs-info", NOT_ELIGIBLE:"not-eligible", VERIFY:"verify" };
  var label = { ELIGIBLE:"Eligible", POTENTIAL_MATCH:"Potential match", NEEDS_INFORMATION:"Needs information", NOT_ELIGIBLE:"Not eligible", VERIFY:"Verify" };
  var why   = {
    ELIGIBLE:"All known eligibility conditions matched your profile.",
    POTENTIAL_MATCH:"Your profile likely matches � verify remaining conditions before applying.",
    NEEDS_INFORMATION:"Some required profile information is missing. Complete your profile to get a firm answer.",
    NOT_ELIGIBLE:"At least one mandatory eligibility condition was not met.",
    VERIFY:"Eligibility requires manual verification against the current official programme details."
  };
  return "<div class=\"status-badge-wrap\">" +
    "<span class=\"badge " + (map[status]||"medium") + "\">" + (label[status]||esc(status)) + "</span>" +
    "<span class=\"status-why\">" + (why[status]||"") + "</span>" +
  "</div>";
}

function schemeRagCitations(sources) {
  if (!Array.isArray(sources) || !sources.length) return "";
  return "<div class=\"scheme-sources\"><strong>Sources:</strong> " +
    sources.map(function(s) {
      return "<span class=\"source-chip\">" + esc(s.documentTitle||s.source) +
        (s.page ? " p."+s.page : "") +
        (s.sourceUrl ? " <a href=\""+esc(s.sourceUrl)+"\" target=\"_blank\" rel=\"noreferrer\">Link</a>" : "") +
      "</span>";
    }).join(" ") + "</div>";
}

function schemeBenefitList(benefits) {
  if (!Array.isArray(benefits) || !benefits.length) return "";
  return "<ul class=\"scheme-benefits\">" + benefits.map(function(b) {
    return "<li><strong>" + esc(b.type||"Benefit") + ":</strong> " + esc(b.description||"") +
      (b.amount ? " - " + esc(b.amount) : "") +
      (b.verificationStatus === "unverified" ? " <em>(verify current terms)</em>" : "") + "</li>";
  }).join("") + "</ul>";
}

function schemeWhyEligible(item) {
  var matched    = Array.isArray(item.matchedRules)       ? item.matchedRules       : [];
  var failed     = Array.isArray(item.failedRules)        ? item.failedRules        : [];
  var unresolved = Array.isArray(item.unresolvableRules)  ? item.unresolvableRules  : [];
  var missing    = Array.isArray(item.requiredInformation)? item.requiredInformation: [];
  if (!matched.length && !failed.length && !unresolved.length) return "";

  var body = "<div class=\"scheme-why-body\">";
  if (matched.length)    body += "<div class=\"why-section why-pass\"><strong>Conditions your profile meets:</strong><ul>" + matched.map(function(r){return "<li>"+esc(r)+"</li>";}).join("") + "</ul></div>";
  if (failed.length)     body += "<div class=\"why-section why-fail\"><strong>Conditions not met:</strong><ul>" + failed.map(function(r){return "<li>"+esc(r)+"</li>";}).join("") + "</ul></div>";
  if (unresolved.length) body += "<div class=\"why-section why-verify\"><strong>Needs verification:</strong><ul>" + unresolved.slice(0,4).map(function(r){return "<li>"+esc(r)+"</li>";}).join("") + "</ul></div>";
  if (missing.length)    body += "<div class=\"why-section why-missing\"><strong>Profile fields needed:</strong> " + missing.map(esc).join(", ") + " - <a href=\"#/business-profile\">Complete profile</a></div>";
  body += "</div>";
  return "<details class=\"scheme-why\" open><summary><strong>Why this status?</strong></summary>" + body + "</details>";
}

function schemeChat(schemeKey, schemeName) {
  var existing = (state.schemeChatHistory || {})[schemeKey] || [];
  var chatHtml = existing.length
    ? existing.map(function(m){return "<div class=\"bubble "+m.role+"\">"+esc(m.text).replace(/\n/g,"<br>")+"</div>";}).join("")
    : "<div class=\"scheme-chat-hint\">Ask about eligibility, benefits, application process, or required documents.</div>";
  return "<div class=\"scheme-chat-widget\" id=\"scheme-chat-" + schemeKey + "\">" +
    "<div class=\"scheme-chat-header\">Ask about <strong>" + esc(schemeName) + "</strong></div>" +
    "<div class=\"scheme-chat-log\" id=\"scheme-log-" + schemeKey + "\">" + chatHtml + "</div>" +
    "<div class=\"scheme-chat-compose\">" +
      "<input class=\"scheme-chat-input\" data-scheme-chat=\"" + schemeKey + "\" data-scheme-name=\"" + esc(schemeName) + "\" placeholder=\"e.g. Am I eligible? What documents do I need?\">" +
      "<button class=\"btn scheme-chat-send\" data-scheme-ask=\"" + schemeKey + "\">Ask</button>" +
    "</div>" +
  "</div>";
}

function schemeRecommendationCard(item) {
  var isNotEligible = item.status === "NOT_ELIGIBLE";
  var schemeKey  = item.schemeKey  || item.schemeId || "";
  var schemeName = item.schemeName || schemeKey;

  var scoreBar = item.combinedScore != null
    ? "<div class=\"scheme-score-bar\"><span>Relevance</span><div class=\"score-bar\"><div class=\"score-fill\" style=\"width:" + item.combinedScore + "%\"></div></div><span>" + item.combinedScore + "/100</span><small>(ranking only)</small></div>"
    : "";

  var docsHtml = "";
  if (Array.isArray(item.requiredDocuments) && item.requiredDocuments.length) {
    docsHtml = "<details class=\"scheme-docs\"><summary>Required documents (" + item.requiredDocuments.length + ")</summary><ul>" +
      item.requiredDocuments.map(function(d){return "<li>"+esc(d)+"</li>";}).join("") + "</ul></details>";
  }

  var conflictHtml = Array.isArray(item.conflictNotes) && item.conflictNotes.length
    ? "<div class=\"scheme-conflict\"><strong>Verification note:</strong> " + item.conflictNotes.map(esc).join(" ") + "</div>" : "";

  var actions = "";
  if (item.applicationUrl) actions += "<a class=\"btn\" href=\"" + esc(item.applicationUrl) + "\" target=\"_blank\" rel=\"noreferrer\">Apply / Official portal</a> ";
  if (item.lastVerifiedAt) actions += "<span style=\"font-size:11px;color:#888\">Last verified: " + new Date(item.lastVerifiedAt).toLocaleDateString() + "</span> ";
  if (item.verificationStatus === "unverified") actions += "<span style=\"font-size:11px;color:#b87200\">Verify current terms at official source</span>";

  return "<article class=\"list-item scheme-card " + (isNotEligible?"scheme-not-eligible":"") + "\">" +
    "<div class=\"panel-title\"><div>" +
      "<h3>" + esc(schemeName) + "</h3>" +
      "<p>" + esc(item.ministry||item.schemeCategory||"Government scheme") + "</p>" +
    "</div>" + schemeStatusBadge(item.status) + "</div>" +
    (item.objective ? "<p class=\"scheme-objective\">" + esc(item.objective) + "</p>" : "") +
    scoreBar +
    schemeWhyEligible(item) +
    "<div class=\"scheme-detail\">" + schemeBenefitList(item.applicableBenefits) + docsHtml + schemeRagCitations(item.ragSources) + conflictHtml + "</div>" +
    "<div class=\"actions\" style=\"margin-top:14px;flex-wrap:wrap;gap:8px\">" + actions + "</div>" +
    schemeChat(schemeKey, schemeName) +
  "</article>";
}

function schemesPage() {
  var all = state.schemeRecommendations.length ? state.schemeRecommendations : state.schemes;
  var sf  = state.schemeFilter || {};
  var allStatuses   = [...new Set(all.map(function(s){return s.status;}).filter(Boolean))];
  var allCategories = [...new Set(all.map(function(s){return s.schemeCategory;}).filter(Boolean))];
  var allSupport    = [...new Set(all.flatMap(function(s){return s.supportTypes||[];}).filter(Boolean))];

  var filtered = all.filter(function(item) {
    if (sf.status   && item.status !== sf.status) return false;
    if (sf.category && (item.schemeCategory||"").toLowerCase() !== sf.category.toLowerCase()) return false;
    if (sf.support  && !(item.supportTypes||[]).map(function(t){return t.toLowerCase();}).includes(sf.support.toLowerCase())) return false;
    return true;
  });

  var b = state.business || {};
  var missingFields = [];
  if (!b.state)                   missingFields.push("State");
  if (!b.businessStage)           missingFields.push("Business stage");
  if (!b.udyamNumber)             missingFields.push("Udyam number");
  if (!b.intendedSupport||!b.intendedSupport.length) missingFields.push("Intended support type");
  if (b.projectCost == null)      missingFields.push("Project cost");
  if (b.ownerAge == null)         missingFields.push("Owner age");

  var profileTip = missingFields.length
    ? "<div class=\"notice\" style=\"margin-bottom:16px\">Complete your profile to improve scheme matching: " + missingFields.join(", ") + ". <a href=\"#/business-profile\">Update profile</a></div>"
    : "";

  var statusOpts   = allStatuses.map(function(s){return "<option value=\""+esc(s)+"\"" + (sf.status===s?" selected":"") + ">"+esc(s.replace(/_/g," "))+"</option>";}).join("");
  var categoryOpts = allCategories.map(function(c){return "<option value=\""+esc(c)+"\"" + (sf.category===c?" selected":"") + ">"+esc(c)+"</option>";}).join("");
  var supportOpts  = allSupport.map(function(s){return "<option value=\""+esc(s)+"\"" + (sf.support===s?" selected":"") + ">"+esc(s)+"</option>";}).join("");
  var clearBtn = (sf.status||sf.category||sf.support) ? "<button class=\"btn ghost\" data-scheme-filter-clear>Clear filters</button>" : "";

  var filterBar = "<div class=\"scheme-filters\">" +
    "<label class=\"field\" style=\"min-width:160px\">Status<select data-scheme-filter=\"status\"><option value=\"\">All statuses</option>" + statusOpts + "</select></label>" +
    "<label class=\"field\" style=\"min-width:160px\">Category<select data-scheme-filter=\"category\"><option value=\"\">All categories</option>" + categoryOpts + "</select></label>" +
    "<label class=\"field\" style=\"min-width:160px\">Support type<select data-scheme-filter=\"support\"><option value=\"\">All types</option>" + supportOpts + "</select></label>" +
    clearBtn + "</div>";

  var statusCounts = [{l:"Eligible",s:"ELIGIBLE"},{l:"Potential",s:"POTENTIAL_MATCH"},{l:"Needs info",s:"NEEDS_INFORMATION"},{l:"Not eligible",s:"NOT_ELIGIBLE"}];
  var summary = all.length
    ? "<div class=\"scheme-summary\"><span>Showing " + filtered.length + " of " + all.length + " schemes</span>" +
      statusCounts.map(function(x){var n=all.filter(function(i){return i.status===x.s;}).length; return n?"<span class=\"badge "+x.s.toLowerCase().replace(/_/g,"-")+"\">"+x.l+": "+n+"</span>":"";}).join("") +
      "</div>" : "";

  var content;
  if (!all.length) {
    content = empty("No scheme results yet","Click Find Government Schemes to evaluate your profile against the scheme catalog.",null);
  } else if (!filtered.length) {
    content = "<div class=\"empty\"><h3>No schemes match the current filters.</h3><p>Try clearing the filters to see all results.</p><button class=\"btn secondary\" data-scheme-filter-clear>Clear filters</button></div>";
  } else {
    content = "<div class=\"list\">" + filtered.map(schemeRecommendationCard).join("") + "</div>";
  }

  return shellPage(
    pageHeading("Support","Government Scheme Recommendations",
      "Ranked scheme recommendations based on your business profile. Always verify current terms at the official portal.",
      "<button class=\"btn\" data-action=\"evaluate-schemes\">Find Government Schemes</button>") +
    profileTip +
    (all.length ? filterBar + summary : "") +
    content +
    (all.length ? "<div class=\"actions\" style=\"margin-top:22px\"><a class=\"btn secondary\" href=\"#/ai-assistant\">Ask AI about schemes</a></div>" : "")
  );
}

function assistantPage() {
  var chatHtml = state.chat.length
    ? state.chat.map(function(item){return "<div class=\"bubble "+item.role+"\">"+esc(item.text).replace(/\n/g,"<br>")+"</div>";}).join("")
    : "<div class=\"empty\"><h3>What would you like to explore?</h3><p>Try a question about renewable energy, sustainability practices, or scheme eligibility.</p></div>";
  return shellPage(
    pageHeading("Verified knowledge","MSMEAssist AI","Ask questions about government schemes and sustainability using connected, verified knowledge sources.") +
    "<section class=\"panel chat\">" +
      "<div class=\"chat-log\">" + chatHtml + "</div>" +
      "<div class=\"chat-compose\"><input data-question placeholder=\"Ask about verified guidance or schemes...\"><button class=\"btn\" data-action=\"ask\">Ask assistant</button></div>" +
      "<div data-sources style=\"margin-top:18px\"></div>" +
    "</section>"
  );
}

function adminPage() {
  if (state.role !== "admin") {
    return shellPage(
      "<div class=\"panel\" style=\"max-width:500px;margin:40px auto;text-align:center\">" +
        "<h2>Admin Access Required</h2>" +
        "<p style=\"margin:16px 0;color:var(--muted)\">Enter the admin secret to unlock admin features.</p>" +
        "<form data-action=\"make-admin\">" +
          "<label class=\"field\" style=\"text-align:left\">Admin secret" +
            "<input name=\"secret\" type=\"password\" required placeholder=\"Enter admin secret\">" +
          "</label><br><div data-notice></div>" +
          "<button class=\"btn\" type=\"submit\" style=\"margin-top:12px\">Unlock Admin</button>" +
        "</form>" +
      "</div>"
    );
  }
  return shellPage(
    pageHeading("Admin","RAG Document Manager","Upload and manage knowledge base documents. Only admins can modify the RAG knowledge base.",
      "<span class=\"badge eligible\" style=\"font-size:13px;padding:6px 14px\">Admin Mode</span>") +
    "<div class=\"grid grid-2\" style=\"gap:20px\">" +
      "<section class=\"panel\">" +
        "<div class=\"panel-title\"><div><h2>Ingest RAG Directory</h2><p>Re-process all PDFs in the RAG folders. Unchanged files are skipped automatically.</p></div></div>" +
        "<div style=\"margin:14px 0;font-size:13px;color:var(--muted)\"><strong>Folders scanned:</strong><br>RAG/pmegp/ - PMEGP guidelines<br>RAG/government/documents/ - Startup India<br>RAG/sustainability/documents/ - BEE guidelines</div>" +
        "<div class=\"actions\" style=\"gap:10px;flex-wrap:wrap\">" +
          "<button class=\"btn\" data-action=\"ingest-dir\">Ingest (skip unchanged)</button>" +
          "<button class=\"btn secondary\" data-action=\"ingest-dir-force\">Force re-ingest all</button>" +
        "</div>" +
        "<div id=\"ingest-dir-result\" style=\"margin-top:14px\"></div>" +
      "</section>" +
      "<section class=\"panel\">" +
        "<div class=\"panel-title\"><div><h2>Upload New PDF</h2><p>Upload a government scheme or sustainability PDF to add to the knowledge base.</p></div></div>" +
        "<form data-action=\"upload-pdf\" style=\"margin-top:14px\">" +
          "<div class=\"form-grid\">" +
            "<label class=\"field\">Document title<input name=\"documentTitle\" required placeholder=\"e.g. PMEGP Guidelines 2025\"></label>" +
            "<label class=\"field\">Domain<select name=\"domain\" required><option value=\"government_schemes\">Government Schemes</option><option value=\"sustainability\">Sustainability</option></select></label>" +
            "<label class=\"field full\">Source URL<input name=\"source\" required placeholder=\"e.g. https://kvic.gov.in/...\"></label>" +
            "<label class=\"field\">Issuing authority<input name=\"issuingAuthority\" placeholder=\"e.g. Ministry of MSME\"></label>" +
          "</div>" +
          "<label class=\"field\" style=\"margin-top:10px\">PDF file<input name=\"document\" type=\"file\" accept=\"application/pdf\" required></label>" +
          "<div data-notice style=\"margin-top:10px\"></div>" +
          "<button class=\"btn\" type=\"submit\" style=\"margin-top:12px\">Upload PDF</button>" +
        "</form>" +
      "</section>" +
    "</div>" +
    "<section class=\"panel\" style=\"margin-top:20px\">" +
      "<h2 style=\"margin-bottom:12px\">Admin Notes</h2>" +
      "<ul style=\"font-size:13px;color:var(--muted);margin:0 0 0 20px;line-height:2\">" +
        "<li>Uploaded PDFs are chunked and stored in MongoDB for Atlas Vector Search.</li>" +
        "<li>If Atlas Vector Search is not configured, the AI chatbot uses local scheme data as fallback.</li>" +
        "<li>Always verify scheme information against official government portals before uploading.</li>" +
        "<li>Admin access is controlled by the ADMIN_SECRET environment variable on the server.</li>" +
      "</ul>" +
    "</section>"
  );
}

async function makeAdmin(form) {
  var values = formValues(form);
  var result = await api.post("/api/auth/make-admin", { secret: values.secret });
  state.role = result.role || "admin";
  await render();
}

async function ingestDirectory(force) {
  var resultEl = document.getElementById("ingest-dir-result");
  if (resultEl) resultEl.innerHTML = "<p style=\"color:var(--muted);font-size:13px\">Scanning and ingesting PDFs...</p>";
  var result = await api.post("/api/rag/ingest-directory" + (force ? "?force=true" : ""), {});
  if (resultEl) {
    var s = result.summary || {};
    var failed = (result.details||[]).filter(function(d){return d.status==="error";}).map(function(d){return "<br>" + esc(d.fileName) + ": " + esc(d.error&&d.error.message||"");}).join("");
    resultEl.innerHTML = "<div class=\"notice\">Done - <strong>" + (s.ingested||0) + "</strong> ingested, <strong>" + (s.skipped||0) + "</strong> skipped, <strong>" + (s.failed||0) + "</strong> failed." + failed + "</div>";
  }
}

async function uploadPdf(form) {
  var values    = formValues(form);
  var fileInput = form.elements["document"];
  if (!fileInput || !fileInput.files || !fileInput.files[0]) throw new Error("Select a PDF file to upload.");
  var fd = new FormData();
  fd.append("document", fileInput.files[0]);
  fd.append("documentTitle", values.documentTitle);
  fd.append("domain", values.domain);
  fd.append("pipeline", values.domain === "government_schemes" ? "government_scheme" : "sustainability_guidance");
  fd.append("source", values.source);
  if (values.issuingAuthority) fd.append("issuingAuthority", values.issuingAuthority);
  var response = await fetch("/api/rag/ingest", { method:"POST", credentials:"same-origin", body:fd });
  var data = await response.json().catch(function(){return {};});
  if (!response.ok) throw new Error(data.error&&data.error.message || data.message || "Upload failed.");
  return data;
}

async function loadContext() {
  try {
    const summary = await api.get('/api/dashboard/summary');
    state.business = summary.business;
    state.record = summary.sustainability;
    state.assessment = summary.assessment;
    state.mcdm = summary.mcdm;
    state.recommendations = summary.recommendations?.length ? { recommendations: summary.recommendations } : null;
    state.schemes = summary.schemeEligibility || [];
  } catch(_e) {}
  try {
    // Load role separately so a role check failure doesn't break the whole context
    const roleData = await api.get('/api/auth/role');
    state.role = roleData.role || 'user';
  } catch(_e) { state.role = 'user'; }
  try {
    const [records, assessments] = await Promise.all([api.get('/api/sustainability'), api.get('/api/assessments')]);
    state.records = records.records || [];
    state.assessments = assessments.assessments || [];
    if (!state.record) state.record = state.records[0] || null;
  } catch(_e) {}
}
async function render() { const route=currentRoute(); const publicRoutes=['login','register','forgot','delivery','verify','reset','success']; if (!state.business && !publicRoutes.includes(route)) { location.hash='#/login'; return; } if (publicRoutes.includes(route)) { layout(authView(route)); return; } let content; try { if(route==='dashboard') content=await dashboard(); else if(route==='business-profile') content=profilePage(); else if(route==='sustainability') content=sustainabilityHistoryPage(); else if(route==='assessment') content=assessmentPage(); else if(route==='mcdm') content=mcdmPage(); else if(route==='recommendations') content=recommendationsPage(); else if(route==='government-schemes') content=schemesPage(); else if(route==='ai-assistant') content=assistantPage(); else if(route==='admin') content=adminPage(); else { location.hash='#/dashboard'; return; } layout(content); } catch(error) { layout(shellPage(notice(error.message || 'Unable to load this page.',true))); } }

async function login(form) { const result=await api.post('/api/auth/login',formValues(form)); clearTenantState(); state.business=result.business; await loadContext(); location.hash='#/dashboard'; }
async function register(form) { const result=await api.post('/api/auth/register',formValues(form)); clearTenantState(); state.business=result.business; await loadContext(); location.hash='#/business-profile'; }
async function saveProfile(form) {
  const values = formValues(form);
  delete values.email;
  // Collect intendedSupport checkboxes
  const supportOptions = ['Loan','Subsidy','Credit Guarantee','Certification','Sustainability','Technology Upgrade','Marketing','Training','Other'];
  const intendedSupport = supportOptions.filter(opt => form.elements[`intendedSupport_${opt}`]?.checked);
  // Numeric fields — send null if blank
  const numericFields = ['projectCost','fundingRequirement','ownerAge'];
  for (const f of numericFields) {
    if (values[f] === '' || values[f] === undefined) values[f] = null;
    else values[f] = Number(values[f]);
  }
  // Remove checkbox keys from values (they were read directly)
  for (const opt of supportOptions) delete values[`intendedSupport_${opt}`];
  const result = await api.put('/api/business/profile', { ...values, intendedSupport });
  state.business = result.business;
  await render();
}
function sustainabilityPayload(values,form) { const payload={reportingMonth:values.reportingMonth,reportingYear:values.reportingYear,energy:{},production:{productionQuantity:values.productionQuantity,revenue:values.revenue},water:{},waste:{},greenPractices:{}}; ['electricityConsumption','diesel','petrol','lpg','naturalGas','renewableElectricity'].forEach(n=>payload.energy[n]=values[n]||0); ['freshwater','recycledWater','waterConsumption','waterDischarge','rainwaterHarvesting'].forEach(n=>payload.water[n]=values[n]||0); ['totalWaste','recycled','reused','composted','landfilled','incinerated','hazardousWaste','nonHazardousWaste'].forEach(n=>payload.waste[n]=values[n]||0); ['solarEnergy','energyEfficientEquipment','wasteSegregation','waterReuse','environmentalMonitoring','greenCertification'].forEach(n=>payload.greenPractices[n]=form.elements[n].checked); return payload; }
async function saveSustainability(form) { const payload=sustainabilityPayload(formValues(form),form); const existing=state.selectedRecordId ? state.records.find((item)=>String(item._id)===String(state.selectedRecordId)) : state.records.find(x=>Number(x.reportingMonth)===Number(payload.reportingMonth)&&Number(x.reportingYear)===Number(payload.reportingYear)); const result=existing?await api.put(`/api/sustainability/${existing._id}`,payload):await api.post('/api/sustainability',payload); state.record=result.record; state.selectedRecordId=result.record._id; const [records, assessments] = await Promise.all([api.get('/api/sustainability'), api.get('/api/assessments')]); state.records=records.records||[]; state.assessments=assessments.assessments||[]; await render(); }
async function calculateAssessment() { if(!state.record) throw new Error('Save a sustainability record first.'); const result=await api.post(`/api/assessments/${state.record._id}/calculate`,{}); state.assessment=result.assessment; await render(); }
async function calculateMcdm() { if(!state.record) throw new Error('Save a sustainability record first.'); const result=await api.post('/api/workflow/assessment',{sustainabilityRecordId:state.record._id}); state.assessment=result.assessment; state.mcdm=result.mcdm; state.recommendations=result.recommendations; await render(); }
async function generateRecommendations() { if(!state.mcdm) throw new Error('Calculate decision support first.'); const result=await api.post('/api/recommendations/generate',{mcdmAssessmentId:state.mcdm._id}); state.recommendations=result.result; location.hash='#/recommendations'; }
async function evaluateSchemes() {
  const result = await api.post('/api/schemes/evaluate', {});
  state.schemeRecommendations = result.results || [];
  state.schemes = result.results || [];
  state.schemeFilter = { status: '', category: '', support: '' };
  location.hash = '#/government-schemes';
}
async function askAssistant() {
  const input = $('[data-question]');
  const question = input?.value.trim();
  if (!question) throw new Error('Enter a question first.');
  input.value = '';
  state.chat.push({ role: 'user', text: question });
  await render();
  try {
    const result = await api.post('/api/rag/query', { question });
    const answer = result.answer || 'I could not find sufficient verified information in the connected knowledge sources.';
    state.chat.push({ role: 'assistant', text: answer });
    await render();
    const sources = $('[data-sources]');
    if (sources && result.sources?.length) {
      sources.innerHTML = '<strong>Sources:</strong> ' + result.sources.map(function(x) {
        return '<a href="' + esc(x.sourceUrl || x.source) + '" target="_blank" rel="noreferrer">' + esc(x.documentTitle) + '</a>';
      }).join(' · ');
    }
  } catch (error) {
    // Show a friendly message instead of raw technical error
    let friendlyMsg = 'The AI assistant is not available right now.';
    if (error.message && error.message.includes('401')) {
      friendlyMsg = 'The AI assistant needs a valid API key. Please configure LLM_PROVIDER and the corresponding API key in the server .env file. For a free option, get a Groq API key at console.groq.com';
    } else if (error.message && error.message.includes('503')) {
      friendlyMsg = 'The AI service is temporarily unavailable. Please try again in a moment.';
    } else if (error.message && error.message.includes('not configured')) {
      friendlyMsg = 'The AI assistant is not configured. Add a GROQ_API_KEY to the server .env file. Get a free key at console.groq.com';
    }
    state.chat.push({ role: 'assistant', text: friendlyMsg });
    await render();
  }
}

async function askSchemeChat(schemeKey, schemeName) {
  const input = document.querySelector(`[data-scheme-chat="${schemeKey}"]`);
  const question = input?.value?.trim();
  if (!question) return;
  input.value = '';

  if (!state.schemeChatHistory[schemeKey]) state.schemeChatHistory[schemeKey] = [];
  state.schemeChatHistory[schemeKey].push({ role: 'user', text: question });

  const logEl = document.getElementById(`scheme-log-${schemeKey}`);
  if (logEl) {
    const userBubble = document.createElement('div');
    userBubble.className = 'bubble user';
    userBubble.textContent = question;
    logEl.appendChild(userBubble);
    logEl.scrollTop = logEl.scrollHeight;
  }

  const typingId = `typing-${schemeKey}`;
  if (logEl) {
    const typing = document.createElement('div');
    typing.id = typingId;
    typing.className = 'bubble assistant typing';
    typing.textContent = '...';
    logEl.appendChild(typing);
    logEl.scrollTop = logEl.scrollHeight;
  }

  // Find the scheme data from state for local fallback
  const schemeData = (state.schemeRecommendations.length ? state.schemeRecommendations : state.schemes)
    .find(s => (s.schemeKey || s.schemeId) === schemeKey);

  let answer = null;

  // Try RAG/LLM first — if it fails for any reason, fall back to local scheme data
  try {
    const contextualQuestion = `About the ${schemeName} government scheme: ${question}`;
    const result = await api.post('/api/rag/query', {
      question: contextualQuestion,
      domain: 'government_schemes'
    });
    // Use LLM answer if available, otherwise use local fallback
    if (result.answer && result.llmStatus !== 'insufficient_evidence') {
      answer = result.answer;
    }
  } catch(_e) {
    // RAG/LLM unavailable (Atlas not configured, API key wrong, etc.)
    // Silently fall through to local fallback below
  }

  // Local fallback — always works, uses scheme catalog data already on page
  if (!answer && schemeData) {
    answer = buildSchemeAnswerFromData(question, schemeData);
  }

  // Last resort message
  if (!answer) {
    answer = `I don't have detailed information about ${schemeName} right now. Please visit the official portal for current details.`;
  }

  state.schemeChatHistory[schemeKey].push({ role: 'assistant', text: answer });

  const typingEl = document.getElementById(typingId);
  if (typingEl) {
    typingEl.id = '';
    typingEl.classList.remove('typing');
    typingEl.innerHTML = esc(answer).replace(/\n/g, '<br>');
  } else if (logEl) {
    const botBubble = document.createElement('div');
    botBubble.className = 'bubble assistant';
    botBubble.innerHTML = esc(answer).replace(/\n/g, '<br>');
    logEl.appendChild(botBubble);
  }
  if (logEl) logEl.scrollTop = logEl.scrollHeight;
}

// ── Fallback: build a helpful answer from the scheme card data already on screen ──
function buildSchemeAnswerFromData(question, scheme) {
  const q = question.toLowerCase();
  const name = scheme.schemeName || scheme.schemeKey;

  // Eligibility question
  if (/eligible|qualify|can i apply|am i/.test(q)) {
    const status = scheme.status || 'POTENTIAL_MATCH';
    const matched = (scheme.matchedRules || []).slice(0, 3).join('; ');
    const failed  = (scheme.failedRules  || []).slice(0, 3).join('; ');
    const missing = (scheme.requiredInformation || []).join(', ');
    let answer = `Your eligibility status for ${name} is: ${status.replace(/_/g, ' ')}.\n`;
    if (matched) answer += `\nConditions you meet: ${matched}.`;
    if (failed)  answer += `\nConditions not met: ${failed}.`;
    if (missing) answer += `\nMissing profile information: ${missing}. Update your profile for a better result.`;
    answer += `\n\nAlways verify current eligibility requirements at the official portal before applying.`;
    if (scheme.applicationUrl) answer += ` Official portal: ${scheme.applicationUrl}`;
    return answer;
  }

  // Benefits question
  if (/benefit|subsid|loan|grant|fund|support|money|amount/.test(q)) {
    const benefits = (scheme.applicableBenefits || []);
    if (!benefits.length) return `${name} provides government support — check the official portal for current benefit details: ${scheme.applicationUrl || 'not available'}.`;
    const list = benefits.map(b => `${b.type}: ${b.description}${b.amount ? ' — ' + b.amount : ''}`).join('\n');
    return `Benefits of ${name}:\n${list}\n\nVerify current terms at the official portal before applying.`;
  }

  // Documents question
  if (/document|paper|require|need to submit|proof/.test(q)) {
    const docs = scheme.requiredDocuments || [];
    if (!docs.length) return `Required documents for ${name} are not confirmed in the catalog. Please check the official portal: ${scheme.applicationUrl || 'not available'}.`;
    return `Required documents for ${name}:\n${docs.map((d, i) => `${i + 1}. ${d}`).join('\n')}\n\nVerify the current list at the official portal.`;
  }

  // Apply/how to apply question
  if (/how to apply|application|apply|process|portal|link|website/.test(q)) {
    const url = scheme.applicationUrl;
    return `To apply for ${name}:\n${scheme.applicationInformation || 'Visit the official portal for the application process.'}\n${url ? `\nOfficial portal: ${url}` : ''}`;
  }

  // Ministry/who runs it
  if (/ministry|department|who|government|run|manage/.test(q)) {
    return `${name} is managed by: ${scheme.ministry || 'Ministry of Micro, Small and Medium Enterprises'}.\n${scheme.objective || ''}`;
  }

  // Generic fallback — summarize the scheme
  return `${name}: ${scheme.objective || scheme.description || 'A government support scheme for MSMEs.'}\n\nStatus: ${(scheme.status||'').replace(/_/g,' ')}\n${scheme.applicationUrl ? `Apply at: ${scheme.applicationUrl}` : 'Check the official portal for application details.'}\n\nFor verified and current information, always refer to the official source.`;
}
async function runCalculationAction(button, task) {
  if (button.disabled) return;
  const label = button.textContent;
  button.disabled = true;
  button.textContent = 'Working...';
  try { await task(); } catch (error) { layout(shellPage(notice(error.message,true))); } finally { button.disabled = false; button.textContent = label; }
}
async function logout() { try { await api.post('/api/auth/logout',{}); } finally { clearTenantState(); location.hash='#/login'; } }
async function authAction(form, action) { if(action==='login') await login(form); if(action==='register') await register(form); if(action==='forgot') { const result=await api.post('/api/auth/forgot-password',{identifier:formValues(form).identifier}); state.reset.identifier=formValues(form).identifier; state.reset.methods=result.deliveryMethods||[]; location.hash=state.reset.methods.length>1?'#/delivery':state.reset.methods.length===1?'#/verify':'#/forgot'; if(state.reset.methods.length===1) await api.post('/api/auth/send-reset-otp',{identifier:state.reset.identifier,deliveryMethod:state.reset.methods[0]}); } if(action==='verify') { const result=await api.post('/api/auth/verify-reset-otp',{identifier:state.reset.identifier,otp:formValues(form).otp}); state.reset.token=result.resetToken; location.hash='#/reset'; } if(action==='reset') { await api.post('/api/auth/reset-password',{resetToken:state.reset.token,...formValues(form)}); location.hash='#/success'; } }

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
document.addEventListener('click', async (event) => { const auth=event.target.closest('[data-auth]'); if(auth){ location.hash=`#/${auth.dataset.auth}`; return; } const delivery=event.target.closest('[data-delivery]'); if(delivery){ try { await api.post('/api/auth/send-reset-otp',{identifier:state.reset.identifier,deliveryMethod:delivery.dataset.delivery}); location.hash='#/verify'; } catch(error){ layout(authView('delivery',error.message)); } return; } const action=event.target.closest('[data-action]'); if(!action || action.tagName==='FORM') return; if(action.dataset.action==='calculate-assessment'){ await runCalculationAction(action, calculateAssessment); return; } if(action.dataset.action==='calculate-mcdm'){ await runCalculationAction(action, calculateMcdm); return; } try { if(action.dataset.action==='resend'){ await api.post('/api/auth/send-reset-otp',{identifier:state.reset.identifier,deliveryMethod:state.reset.methods[0]||'email'}); location.hash='#/verify'; } if(action.dataset.action==='generate-recommendations') await generateRecommendations(); if(action.dataset.action==='evaluate-schemes') await evaluateSchemes(); if(action.dataset.action==='ask') await askAssistant(); if(action.dataset.action==='ingest-dir') await ingestDirectory(false); if(action.dataset.action==='ingest-dir-force') await ingestDirectory(true); } catch(error) { layout(shellPage(notice(error.message,true))); } if(event.target.closest('[data-refresh-records]')) { await loadContext(); await render(); } const record=event.target.closest('[data-record]'); if(record){ state.record=state.records.find(x=>x._id===record.dataset.record)||state.record; await render(); } });
document.addEventListener('click', async (event) => {
  // Scheme filter clear button
  const clearFilter = event.target.closest('[data-scheme-filter-clear]');
  if (clearFilter) {
    state.schemeFilter = { status: '', category: '', support: '' };
    await render();
    return;
  }
  // Per-scheme chatbot send button
  const schemeAsk = event.target.closest('[data-scheme-ask]');
  if (schemeAsk) {
    const key  = schemeAsk.dataset.schemeAsk;
    const input = document.querySelector(`[data-scheme-chat="${key}"]`);
    const name  = input?.dataset.schemeName || key;
    await askSchemeChat(key, name);
    return;
  }
  const refresh = event.target.closest('[data-refresh-records]');
  if (refresh) {
    refresh.disabled = true;
    try { await loadContext(); await render(); } catch (error) { refresh.disabled = false; const message = document.createElement('div'); message.innerHTML = notice(error.message || 'Unable to load sustainability history.', true); document.querySelector('.page')?.prepend(message.firstElementChild); }
    return;
  }
  const view = event.target.closest('[data-view-record]');
  if (view) {
    state.selectedRecordId = view.dataset.viewRecord;
    state.record = state.records.find((item) => String(item._id) === String(state.selectedRecordId)) || state.record;
    await render();
    return;
  }
  const add = event.target.closest('[data-new-record]');
  if (add) {
    state.selectedRecordId = null;
    state.record = null;
    state.historyYear = 'all';
    state.historyMonth = 'all';
    await render();
    return;
  }
  const remove = event.target.closest('[data-delete-record]');
  if (!remove) return;
  if (!window.confirm('Delete this sustainability reporting period?\n\nThis will remove the sustainability data for this reporting period and any assessment results associated with it.')) return;
  remove.disabled = true;
  try {
    await api.request(`/api/sustainability/${remove.dataset.deleteRecord}`, { method: 'DELETE' });
    if (String(state.record?._id) === String(remove.dataset.deleteRecord)) {
      state.record = null;
      state.selectedRecordId = null;
    }
    await loadContext();
    await render();
  } catch (error) {
    const message = document.createElement('div');
    message.innerHTML = notice(error.message || 'Unable to delete this reporting period.', true);
    document.querySelector('.page')?.prepend(message.firstElementChild);
    remove.disabled = false;
  }
});
document.addEventListener('change', async (event) => {
  if (event.target.matches('[data-history-year]')) state.historyYear = event.target.value;
  if (event.target.matches('[data-history-month]')) state.historyMonth = event.target.value;
  if (event.target.matches('[data-history-year], [data-history-month]')) await render();
  // Scheme filter dropdowns
  const schemeFilter = event.target.closest('[data-scheme-filter]');
  if (schemeFilter) {
    const key = schemeFilter.dataset.schemeFilter;
    if (key && state.schemeFilter) {
      state.schemeFilter[key] = event.target.value;
      await render();
    }
  }
});
document.addEventListener('submit', async (event) => { const form=event.target; const action=form.dataset.action; if(!action) return; event.preventDefault(); const submit=form.querySelector('button[type=submit]'); if(submit){ submit.disabled=true; submit.textContent='Working...'; } try { if(['login','register','forgot','verify','reset'].includes(action)) await authAction(form,action); if(action==='profile') await saveProfile(form); if(action==='sustainability') await saveSustainability(form); if(action==='make-admin') await makeAdmin(form); if(action==='upload-pdf') { const result = await uploadPdf(form); const target=form.querySelector('[data-notice]')||form.parentElement; const box=document.createElement('div'); box.innerHTML=notice(`✅ Uploaded successfully. ${result.chunkCount||0} chunks created for "${esc(result.documentId||'')}".`); target.prepend(box.firstElementChild); form.reset(); } } catch(error) { const target=form.querySelector('[data-notice]')||form.parentElement; const box=document.createElement('div'); box.innerHTML=notice(error.message,true); target.prepend(box.firstElementChild); } finally { if(submit){ submit.disabled=false; submit.textContent='Continue'; } } });
document.addEventListener('keydown', async (event) => {
  if (event.key !== 'Enter') return;
  const input = event.target.closest('[data-scheme-chat]');
  if (!input) return;
  event.preventDefault();
  const key  = input.dataset.schemeChat;
  const name = input.dataset.schemeName || key;
  await askSchemeChat(key, name);
});
} // end: typeof window !== 'undefined' && typeof document !== 'undefined'

// ── Pure helper functions (testable in Node.js via vm) ────────────────────────

/**
 * Given a list of sustainability records, their linked assessments, and a
 * selected record ID, returns { record, assessment } for the selected period.
 * Returns { record: null, assessment: null } when the selected ID is not found.
 */
function assessmentContext(records, assessments, selectedRecordId) {
  const record = records.find((r) => String(r._id) === String(selectedRecordId)) || null;
  if (!record) return { record: null, assessment: null };
  const assessment = assessments.find((a) => String(a.sustainabilityRecordId) === String(record._id)) || null;
  return { record, assessment };
}

/**
 * Decides whether saving sustainability data should POST (create) or PUT (update).
 * Returns { method: 'POST'|'PUT', record: existingRecord|null }.
 */
function sustainabilitySaveTarget(records, selectedRecordId, payload) {
  const payloadMonth = Number(payload.reportingMonth);
  const payloadYear  = Number(payload.reportingYear);
  if (selectedRecordId) {
    const selected = records.find((r) => String(r._id) === String(selectedRecordId));
    if (selected && Number(selected.reportingMonth) === payloadMonth && Number(selected.reportingYear) === payloadYear) {
      return { method: 'PUT', record: selected };
    }
  }
  return { method: 'POST', record: null };
}

/**
 * Builds a hash route that preserves the selected record ID as a query param.
 * e.g. contextRoute('mcdm', 'abc123') => '#/mcdm?recordId=abc123'
 */
function contextRoute(route, recordId) {
  return recordId ? `#/${route}?recordId=${recordId}` : `#/${route}`;
}

/**
 * Maps a structured backend error response to a user-readable message for the
 * AI assistant frontend. Pure function — safe to test in Node.js.
 */
function mapAssistantErrorMessage(error) {
  if (!error) return 'Something went wrong in the AI Assistant. Please try again.';
  if (error.type === 'network') return 'Cannot connect to the AI Assistant service. Please check that the backend is running.';
  const { code, status } = error;
  if (code === 'AUTHENTICATION_REQUIRED' || status === 401) return 'Your session has expired. Please log in again.';
  if (code === 'FORBIDDEN' || status === 403) return 'You are not authorized to use this request.';
  if (code === 'INVALID_REQUEST' || status === 400) return 'Please check your question and try again.';
  if (code === 'ENDPOINT_NOT_FOUND' || status === 404) return 'AI Assistant service endpoint is unavailable.';
  if (code === 'QWEN_NOT_AVAILABLE') return 'AI service is not running. Please start the Qwen/Ollama service.';
  if (code === 'QWEN_TIMEOUT') return 'AI service took too long to respond. Please try again.';
  if (code === 'QWEN_MODEL_NOT_FOUND') return 'Configured AI model is not available.';
  if (code === 'ATLAS_VECTOR_SEARCH_FAILED') return 'Knowledge retrieval is temporarily unavailable.';
  if (code === 'ATLAS_EMBEDDING_RATE_LIMITED' || code === 'ATLAS_VECTOR_SEARCH_RATE_LIMITED') return 'Knowledge retrieval is temporarily busy. Please try again shortly.';
  if (code === 'INSUFFICIENT_EVIDENCE' || status === 422) return "I couldn't find enough verified information to answer that question.";
  return 'Something went wrong in the AI Assistant. Please try again.';
}

// ── Browser-only bootstrap (not executed in Node.js / test environments) ──────
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('hashchange', render);
  (async function init(){ try { const result=await api.get('/api/auth/me'); state.business=result.business; await loadContext(); if(!location.hash) location.hash='#/dashboard'; else await render(); } catch(_e) { if(!location.hash || !['login','register','forgot','verify','reset','success'].includes(currentRoute())) location.hash='#/login'; else await render(); } })();
}

// ── Node.js exports (used by tests only) ─────────────────────────────────────
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { mapAssistantErrorMessage };
}
