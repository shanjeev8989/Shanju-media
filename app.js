// =====================================================
// APP.JS — All the functionality of Shanju Media Ops
//
// HOW THIS FILE IS ORGANISED:
//   1. Setup & state
//   2. Sync / toast helpers
//   3. Database functions (load, insert, update, delete)
//   4. Navigation
//   5. Dashboard
//   6. My Tasks
//   7. All Tasks
//   8. Kanban Board
//   9. Team View
//  10. Shoot Calendar
//  11. Post Calendar
//  12. Pipeline
//  13. Payments
//  14. Invoices
//  15. Modal save functions
//  16. Realtime + init
// =====================================================


// ---- 1. SETUP & STATE ----
// SUPABASE_URL and SUPABASE_KEY come from config.js (loaded first)
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let tasks = [], shoots = [], posts = [], pipeline = [], payments = [], invoices = [];
let clientFollowups = [], clientReviews = [];
let dailyUpdates = [];
let expenses = [];
let ideas = [];
let clients = []; // master client list — managed on the Clients page
let clientsLoaded = false; // true once the clients table loaded OK
let archivedTasks = []; // tasks whose client is no longer on the Clients list
let clientFollowers = []; // weekly follower counts per client
let clientReels = [];     // reels per client with their views
let auditClient = '';     // client open on the Client Audit page
let teamDailyViewDate   = new Date().toISOString().split('T')[0];
let dailyMonthView      = new Date().toISOString().slice(0, 7); // "YYYY-MM"
let teamProfiles = []; // all approved profiles — used for editor dropdown
let currentUser = 'Shanju';
let currentProfile = null; // { id, name, role }  — set after login
let shootCalMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let postCalMonth  = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let pipelineMonth = new Date().toISOString().slice(0, 7);
const TODAY = new Date(); TODAY.setHours(0, 0, 0, 0);

// Video task types — creating one of these auto-adds to the pipeline
const VIDEO_TYPES = ['Reel','Promo Video','Talking Head Video','Ad Video','Content Video','YouTube Video','Short Video'];

// Content pipeline status flow
const CONTENT_STATUSES = ['Planned','Script Ready','Shot Pending','Shot Done','Edit Pending','Edit Done','QC Pending','QC Done','Approval Pending','Approved','Caption Ready','Scheduled','Posted'];

// Team colours, roles, emojis — edit these to customise known members
const PAL     = { Shanju:'#f5f3ff', Bharath:'#dbeafe', Minhaaj:'#d1fae5', Gowtham:'#fef3c7', Bava:'#fce7f3' };
const PALTEXT = { Shanju:'#6d28d9', Bharath:'#1e40af', Minhaaj:'#065f46', Gowtham:'#92400e', Bava:'#9d174d' };
const ROLES   = { Shanju:'Founder & CEO', Bharath:'Chief Editor / QC', Minhaaj:'Editor', Gowtham:'Videographer & Editor', Bava:'Post Production Head' };
const EMOJIS  = { Shanju:'👑', Bharath:'🎬', Minhaaj:'✂️', Gowtham:'📸', Bava:'📦' };
const INITS   = { Shanju:'SJ', Bharath:'BH', Minhaaj:'MH', Gowtham:'GW', Bava:'BV' };

// Fallback palette for dynamic members not in the hardcoded lists above
const FALLBACK_BKGS  = ['#ede9fe','#dbeafe','#d1fae5','#fef3c7','#fce7f3','#ffedd5','#e0f2fe'];
const FALLBACK_FKGS  = ['#6d28d9','#1e40af','#065f46','#92400e','#9d174d','#c2410c','#0369a1'];

function memberBg(name)    { return PAL[name]     || FALLBACK_BKGS[name.charCodeAt(0) % FALLBACK_BKGS.length]; }
function memberFg(name)    { return PALTEXT[name] || FALLBACK_FKGS[name.charCodeAt(0) % FALLBACK_FKGS.length]; }
function memberEmoji(name) { return EMOJIS[name]  || '👤'; }
function memberInits(name) {
  if (INITS[name]) return INITS[name];
  const parts = name.trim().split(' ');
  return parts.length >= 2 ? (parts[0][0] + parts[1][0]).toUpperCase() : name.slice(0, 2).toUpperCase();
}


// ---- 2. SYNC STATUS & TOAST ----
function setSyncing() { document.getElementById('sync-dot').className = 'sync-dot syncing'; document.getElementById('sync-label').textContent = 'Saving...'; }
function setSynced()  { document.getElementById('sync-dot').className = 'sync-dot'; document.getElementById('sync-label').textContent = 'Synced'; }
function setSyncError(){ document.getElementById('sync-dot').className = 'sync-dot error'; document.getElementById('sync-label').textContent = 'Sync error'; }

function toast(msg, dur = 2500) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), dur);
}


// ---- 3. DATABASE FUNCTIONS ----
let _loadLock = false;
async function loadAll(silent = false) {
  if (_loadLock) return;
  _loadLock = true;
  try {
    const queries = [
      sb.from('tasks').select('*').order('created_at', { ascending: false }),
      sb.from('shoots').select('*').order('date'),
      sb.from('posts').select('*').order('date'),
      sb.from('pipeline').select('*'),
      sb.from('payments').select('*').order('created_at', { ascending: false }),
      sb.from('invoices').select('*').order('created_at', { ascending: false }),
      sb.from('profiles').select('*').eq('status', 'approved'),
    ];
    const [t, s, p, pl, pay, inv, prof] = await Promise.all(queries);
    if (!t.error)  { tasks        = t.data    || []; archivedTasks = []; }
    if (!s.error)    shoots       = s.data    || [];
    if (!p.error)    posts        = p.data    || [];
    if (!pl.error)   pipeline     = pl.data   || [];
    if (!pay.error)  payments     = pay.data  || [];
    if (!inv.error)  invoices     = inv.data  || [];
    if (!prof.error) teamProfiles = prof.data || [];

    // Follow-up tables may not exist yet — fail gracefully if SQL Step 8 not run
    try {
      const [cf, cr] = await Promise.all([
        sb.from('client_followups').select('*').order('shoot_date'),
        sb.from('client_reviews').select('*').order('review_date', { ascending: false }),
      ]);
      if (!cf.error) clientFollowups = cf.data || [];
      if (!cr.error) clientReviews   = cr.data || [];
    } catch (e2) {
      // tables not created yet — silently skip
    }

    // Daily updates — last 31 days (the Performance page looks back 30 days)
    try {
      const monthAgo = new Date(Date.now() - 31 * 86400000).toISOString().split('T')[0];
      const { data: du, error: duErr } = await sb.from('daily_updates').select('*').gte('update_date', monthAgo);
      if (!duErr) dailyUpdates = du || [];
    } catch (e3) {
      dailyUpdates = [];
    }
    // Expenses — all records
    try {
      const { data: expData, error: expErr } = await sb.from('expenses').select('*').order('date', { ascending: false });
      if (!expErr) expenses = expData || [];
    } catch (e4) {
      expenses = [];
    }
    // Ideas
    try {
      const { data: ideasData, error: ideasErr } = await sb.from('ideas').select('*').order('created_at', { ascending: false });
      if (!ideasErr) ideas = ideasData || [];
    } catch (e5) { ideas = []; }
    // Clients (master list)
    try {
      const { data: clData, error: clErr } = await sb.from('clients').select('*').order('name');
      if (!clErr) { clients = clData || []; clientsLoaded = true; }
    } catch (e6) { clients = []; }
    splitTasksByClient();
    // Client audit — weekly followers + reel views
    try {
      const [cfw, crl] = await Promise.all([
        sb.from('client_followers').select('*').order('week_date'),
        sb.from('client_reels').select('*').order('posted_date', { ascending: false }),
      ]);
      if (!cfw.error) clientFollowers = cfw.data || [];
      if (!crl.error) clientReels     = crl.data || [];
    } catch (e7) { /* tables not created yet */ }
    // Only rebuild dropdowns and check pending users on full loads (not silent background refreshes)
    if (!silent) {
      populateEditorDropdown();
      populateTeamDropdowns();
      await loadPendingUsers();
    }

    setSynced();
    updateStageBadges();
    if (!silent) {
      renderPage(document.querySelector('.page.active')?.id.replace('page-', ''));
      updatePayNotif();
    } else {
      // Silent background reload: refresh dashboard counts + active page if it needs live data
      renderDash();
      const silentActivePage = document.querySelector('.page.active')?.id.replace('page-', '');
      if (silentActivePage === 'expenses')  renderExpenses();
      if (silentActivePage === 'pipeline')  renderPipeline();
      if (silentActivePage === 'uploads')   renderUploads();
      if (silentActivePage === 'completed-tasks') renderCompletedTasks();
      if (silentActivePage === 'client-audit')    renderClientAudit();
      if (silentActivePage === 'ideas')     renderIdeas();
      if (['reel-pool','founder-approval','my-tasks','shoot-cal','post-cal','clients','all-tasks','kanban'].includes(silentActivePage)) renderPage(silentActivePage);
      if (silentActivePage === 'daily-perf' && perfView === 'day') renderDailyPerf();
    }
  } catch (e) {
    setSyncError();
    console.error(e);
  } finally {
    _loadLock = false;
  }
}

function populateEditorDropdown() {
  const sel = document.getElementById('po-editor');
  if (!sel) return;
  const current = sel.value;
  sel.innerHTML = '<option value="">— Unassigned —</option>' +
    teamProfiles.map(e => `<option value="${e.name}" ${e.name === current ? 'selected' : ''}>${e.name}</option>`).join('');
}

function populateTeamDropdowns() {
  const members = teamProfiles.map(p => p.name);

  // Task modal — client dropdown, only clients from the Clients page
  const tClient = document.getElementById('t-client');
  if (tClient) {
    tClient.innerHTML = clients.length
      ? '<option value="">— Select client —</option>' + clients.map(c => `<option value="${c.name}">${c.name}</option>`).join('')
      : '<option value="">No clients yet — add them on the Clients page</option>';
  }

  // Task modal — owner dropdown, default to current user
  const tOwner = document.getElementById('t-owner');
  if (tOwner) {
    tOwner.innerHTML = members.map(n =>
      `<option value="${n}" ${n === currentUser ? 'selected' : ''}>${n}</option>`
    ).join('');
  }

  // All Tasks — owner filter dropdown
  const atOwner = document.getElementById('at-owner');
  if (atOwner) {
    const cur = atOwner.value;
    atOwner.innerHTML = '<option value="">All team</option>' +
      members.map(n => `<option value="${n}" ${n === cur ? 'selected' : ''}>${n}</option>`).join('');
  }
}

// Parse advance amount stored in notes field as [ADV:5000]
function parseAdvance(p) {
  const m = (p.notes || '').match(/^\[ADV:(\d+(?:\.\d+)?)\]/);
  return m ? Number(m[1]) : (Number(p.advance) || 0);
}
function parseNotes(p) {
  return (p.notes || '').replace(/^\[ADV:\d+(?:\.\d+)?\]\s*/, '');
}

// Set this flag before any local write — realtime will skip its reload for 4s
let _localWriteTs = 0;
function _markLocalWrite() { _localWriteTs = Date.now(); }
function _wasLocalWrite() { return (Date.now() - _localWriteTs) < 4000; }

async function dbInsert(table, row, silent = false) {
  _markLocalWrite();
  setSyncing();
  const { data, error } = await sb.from(table).insert([row]).select();
  if (error) { setSyncError(); toast('Save failed: ' + error.message); return null; }
  setSynced();
  if (!silent) toast('Saved!');
  return data[0];
}

async function dbUpdate(table, id, row) {
  _markLocalWrite();
  setSyncing();
  const { error } = await sb.from(table).update(row).eq('id', id);
  if (error) { setSyncError(); toast('Update failed: ' + error.message); return false; }
  setSynced(); return true;
}

async function dbDelete(table, id) {
  _markLocalWrite();
  setSyncing();
  const { error } = await sb.from(table).delete().eq('id', id);
  if (error) { setSyncError(); toast('Delete failed: ' + error.message); return false; }
  setSynced(); toast('Deleted.'); return true;
}


// ---- 4. NAVIGATION ----
// Content Team: only these pages (no payments, invoices, expenses or team management)
const CONTENT_PAGES = ['dashboard','my-tasks','kanban','daily-update','shoot-cal','post-cal','pipeline','ideas','client-audit'];

const OWNER_PAGES   = ['payments','invoices','client-followup','performance','founder-panel','members'];
const WORK_PAGES    = ['team','team-daily','completed-tasks','client-audit']; // owner, manager (+ content where listed above)

// Who can open which page. The menu and the step bar both follow this.
function canOpen(id) {
  const role = currentProfile?.role;
  if (role === 'content') return CONTENT_PAGES.includes(id);
  if (OWNER_PAGES.includes(id) || id === 'ideas') return role === 'owner';
  if (WORK_PAGES.includes(id)) return role !== 'editor';
  return true;
}

// Editors can look at every workflow step, but only the owner and managers run the client steps
function isManager() { return ['owner', 'manager'].includes(currentProfile?.role); }

// The workflow, in order. The numbered menu, the bar on top and the dashboard are all built from this list.
//   count = how many things are waiting at that step, todo = the line shown on the dashboard
const WORKFLOW_STEPS = [
  { page: 'clients',          icon: '🏢', label: 'Clients',           button: 'Schedule',  todo: n => `${n} client${n > 1 ? 's need' : ' needs'} a shoot`,
    count: () => clients.filter(c => !clientShoots(c).length && !clientVideos(c).length).length },
  { page: 'shoot-cal',        icon: '📷', label: 'Shoots',            button: 'Open',      todo: n => `${n} shoot${n > 1 ? 's' : ''} to confirm or complete`,
    count: () => shoots.filter(isOpenShoot).length },
  { page: 'reel-pool',        icon: '🎬', label: 'Reels to Edit',     button: 'Assign',      todo: n => `${n} reel${n > 1 ? 's' : ''} waiting for an editor`,
    count: () => reelsToPick().length },
  { page: 'all-tasks',        icon: '✂️', label: 'Editing',           button: 'Open',      todo: n => `${n} task${n > 1 ? 's' : ''} in editing`,
    count: () => editingItems().length },
  { page: 'founder-approval', icon: '✅', label: 'Shanjeev Approval', button: 'Review',    todo: n => `${n} video${n > 1 ? 's' : ''} waiting for your approval`,
    count: () => getUploadItems().filter(i => i.stage === 'Shanjeev Approval').length },
  { page: 'uploads',          icon: '🤝', label: 'Client Panel',      button: 'Open',      todo: n => `${n} video${n > 1 ? 's' : ''} waiting for the client's answer`,
    count: () => getUploadItems().filter(i => i.stage === 'Client Approval').length },
  { page: 'post-cal',         icon: '📅', label: 'Post Calendar',     button: 'Open',      todo: n => `${n} approved video${n > 1 ? 's' : ''} to schedule or publish`,
    count: () => getUploadItems().filter(i => i.stage === 'Posting Schedule').length },
  { page: 'daily-perf',       icon: '🏆', label: 'Performance',       button: 'Open',      todo: () => '',
    count: () => 0 }, // a report, so nothing ever waits here
];

// The dashboard only lists steps this person can do something about
function canAct(page) {
  if (page === 'founder-approval') return currentProfile?.role === 'owner';
  if (['clients', 'uploads', 'post-cal', 'all-tasks'].includes(page)) return isManager() || (page === 'post-cal' && canOpen(page) && currentProfile?.role === 'content');
  return canOpen(page);
}

// Everything this person still has to finish: reels, scripts and post days
function myPendingItems() { return pendingItems().filter(t => sameName(t.owner, currentUser)); }

// Draws the numbered menu, the bar on top and the dashboard's "What to do next"
function renderWorkflow() {
  const activePage = document.querySelector('.page.active')?.id.replace('page-', '');
  const steps = WORKFLOW_STEPS.map((s, i) => ({ ...s, no: i + 1, n: s.count() }));

  document.getElementById('workflow-menu').innerHTML = steps.filter(s => canOpen(s.page)).map(s => `
    <div class="nav-item ${s.page === activePage ? 'active' : ''}" onclick="nav('${s.page}')">
      <span class="step-no">${s.no}</span> ${s.label}
      ${s.n ? `<span class="nav-count">${s.n}</span>` : ''}
    </div>`).join('');

  const bar = document.getElementById('step-bar');
  bar.style.display = activePage === 'dashboard' || steps.some(s => s.page === activePage) ? 'flex' : 'none';
  bar.innerHTML = steps.map(s => `
    <button class="step ${s.page === activePage ? 'current' : ''}" ${canOpen(s.page) ? `onclick="nav('${s.page}')"` : 'disabled'}>
      <span class="step-icon">${s.icon}${s.n ? `<span class="step-count">${s.n}</span>` : ''}</span>
      <span class="step-label">${s.no}. ${s.label}</span>
    </button>`).join('<span class="step-arrow">›</span>');

  // On a phone the bar scrolls sideways — keep the current step in view
  const current = bar.querySelector('.current');
  if (current) bar.scrollLeft = current.offsetLeft - bar.offsetLeft - (bar.clientWidth - current.offsetWidth) / 2;

  // My Pending Tasks: always there for editors and writers, for others only when something is assigned to them
  const mine = myPendingItems().length;
  const myItem = document.querySelector('.nav-item[data-page="my-tasks"]');
  myItem.style.display = !isManager() || mine ? '' : 'none';
  myItem.querySelector('.nav-count').textContent   = mine;
  myItem.querySelector('.nav-count').style.display = mine ? '' : 'none';

  const todo = steps.filter(s => s.n && canAct(s.page));
  const myDay = todayPlan(currentUser);
  if (currentProfile && currentProfile.role !== 'owner' && !myDay?.morning_done) {
    todo.unshift({ icon: '📝', page: 'daily-update', button: 'Start', n: 1, todo: () => "Mark attendance and pick today's reels" });
  }
  if (mine) todo.unshift({ icon: '📌', page: 'my-tasks', button: 'Start', n: mine, todo: n => `${n} pending task${n > 1 ? 's' : ''} assigned to ${isManager() ? esc(currentUser) : 'you'}` });
  document.getElementById('do-next-body').innerHTML = todo.map(s => `
    <div class="alert-row" style="align-items:center;">
      <span style="font-size:18px;">${s.icon}</span>
      <div style="flex:1;font-size:13px;font-weight:600;">${s.todo(s.n)}</div>
      <button class="btn btn-sm btn-primary" onclick="nav('${s.page}')">${s.button} →</button>
    </div>`).join('') || '<div class="empty-state">All clear — nothing is waiting 🎉</div>';
}

// Shows only the menu items this person can open
function buildMenu() {
  document.querySelectorAll('.nav-item[data-page]').forEach(el => {
    el.style.display = canOpen(el.dataset.page) ? '' : 'none';
  });
  document.querySelectorAll('.nav-group').forEach(g => {
    g.style.display = [...g.querySelectorAll('.nav-item')].some(el => el.style.display !== 'none') ? '' : 'none';
  });
  renderWorkflow();
}

function nav(id) {
  if (!canOpen(id)) { toast('Access restricted.'); return; }
  // All Tasks always opens on everything still being edited
  if (id === 'all-tasks') document.getElementById('at-status').value = 'In Editing';
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.getElementById('page-' + id).classList.add('active');
  const item = document.querySelector(`.nav-item[data-page="${id}"]`);
  if (item) {
    item.classList.add('active');
    if (item.closest('details')) item.closest('details').open = true;
  }
  closeSidebar();
  renderWorkflow();
  renderPage(id);
  window.scrollTo(0, 0);
}

function renderPage(id) {
  if (!id) return;
  if (id === 'dashboard') renderDash();
  else if (id === 'my-tasks')  renderMyTasks();
  else if (id === 'all-tasks') renderAllTasks();
  else if (id === 'kanban')    renderKanban();
  else if (id === 'uploads')   renderUploads();
  else if (id === 'reel-pool')        renderReelPool();
  else if (id === 'founder-approval') renderFounderApproval();
  else if (id === 'clients')   renderClients();
  else if (id === 'completed-tasks') renderCompletedTasks();
  else if (id === 'client-audit')    renderClientAudit();
  else if (id === 'team')      renderTeam();
  else if (id === 'shoot-cal') renderShootCal();
  else if (id === 'post-cal')  renderPostCal();
  else if (id === 'pipeline')  renderPipeline();
  else if (id === 'payments')        renderPayments();
  else if (id === 'invoices')        renderInvoices();
  else if (id === 'client-followup') renderClientFollowup();
  else if (id === 'daily-update')    renderDailyUpdate();
  else if (id === 'team-daily')      renderTeamDaily();
  else if (id === 'performance')     renderPerformance();
  else if (id === 'daily-perf')      renderDailyPerf();
  else if (id === 'founder-panel')   renderFounderPanel();
  else if (id === 'members')         renderMembers();
  else if (id === 'ideas')           renderIdeas();
  else if (id === 'expenses')        renderExpenses();
}

function switchUser() {
  currentUser = document.getElementById('current-user').value;
  renderWorkflow();
  renderPage(document.querySelector('.page.active')?.id.replace('page-', ''));
}

function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('open');
  document.getElementById('sidebar-backdrop').classList.toggle('open');
}
function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebar-backdrop').classList.remove('open');
}


// ---- HELPER FUNCTIONS ----
function daysDiff(d) { if (!d) return 9999; const t = new Date(d); t.setHours(0,0,0,0); return Math.round((t - TODAY) / 86400000); }
function fmt(d)      { if (!d) return '—'; return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); }
function fmtMoney(n) { return '₹' + Number(n || 0).toLocaleString('en-IN'); }
function expDate(item) { return item.status_updated_at || item.created_at || ''; }
function arrAvg(arr)   { return arr.length ? arr.reduce((a,b) => a+b, 0) / arr.length : 0; }

function avBadge(n) {
  if (!n || n === '—') return '—';
  return `<span style="display:inline-flex;align-items:center;gap:5px;">
    <span style="width:24px;height:24px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;background:${memberBg(n)};color:${memberFg(n)};">${memberInits(n)}</span>${n}
  </span>`;
}

function statusPill(s) {
  const m = {
    'Active':            'pill-info',
    'Sent for Caption':  'pill-warning',
    'Exported':          'pill-success',
    // legacy mappings so old data still renders
    'Started':           'pill-info',
    'Currently Working': 'pill-info',
    'Not Started':       'pill-neutral',
    'On Progress':       'pill-info',
    'Not started':       'pill-neutral',
    'In progress':       'pill-info',
  };
  return `<span class="pill ${m[s] || 'pill-info'}">${s || 'Active'}</span>`;
}

function priPill(p) {
  const m = { High: 'pill-danger', Medium: 'pill-warning', Low: 'pill-success' };
  return `<span class="pill ${m[p] || 'pill-neutral'}">${p}</span>`;
}

function ddPill(d) {
  const diff = daysDiff(d);
  if (!d) return '—';
  if (diff < 0)  return `<span class="pill pill-danger">Overdue ${Math.abs(diff)}d</span>`;
  if (diff === 0) return `<span class="pill pill-warning">Today</span>`;
  if (diff === 1) return `<span class="pill pill-warning">Tomorrow</span>`;
  return `<span style="font-size:12px;color:var(--muted);">${fmt(d)}</span>`;
}


// ---- 5. AUTH ----

// Role permissions:
//   owner   → everything including Finance
//   manager → everything EXCEPT Finance (no payments/invoices, no money metrics)
//   editor  → My Tasks only (+ limited Kanban)

let _appBooted = false;
async function initAuth() {
  const { data: { session } } = await sb.auth.getSession();
  if (session) {
    _appBooted = true;
    await loadProfile(session.user);
  }
  // Listen for future sign-in / sign-out events
  // Supabase v2 fires SIGNED_IN immediately on registration if already logged in —
  // skip it if we already handled the session above (prevents double loadProfile call)
  sb.auth.onAuthStateChange(async (event, session) => {
    if (event === 'SIGNED_IN') {
      if (_appBooted) return;
      _appBooted = true;
      await loadProfile(session.user);
    }
    if (event === 'SIGNED_OUT') { _appBooted = false; showLoginScreen(); }
  });
}

async function loadProfile(user) {
  const { data: profile, error } = await sb.from('profiles').select('*').eq('id', user.id).single();
  if (error || !profile) {
    showLoginError('Profile not found. Ask Shanju to create your account.');
    await sb.auth.signOut();
    return;
  }

  // Account not yet approved — show waiting screen
  if (profile.status === 'pending') {
    showPendingScreen();
    return;
  }

  currentProfile = profile;
  currentUser    = profile.name;

  // Update sidebar user info
  document.getElementById('auth-user-name').textContent = profile.name;
  document.getElementById('auth-user-role').textContent = profile.role;

  // Show view-as switcher only for owner
  if (profile.role === 'owner') {
    document.getElementById('user-switcher-wrap').style.display = 'block';
    document.getElementById('current-user').value = profile.name;
  }

  // Show only the pages this role can open
  buildMenu();

  // Set today's date in all date fields
  const todayStr = new Date().toISOString().split('T')[0];
  ['t-deadline','sh-date','po-date','pay-due','inv-date','inv-due'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = todayStr;
  });

  showApp();
  loadAll();
  setupRealtime();
}

function showLoginScreen() {
  currentProfile = null;
  document.getElementById('login-screen').style.display   = 'flex';
  document.getElementById('pending-screen').style.display = 'none';
  document.getElementById('app-shell').style.display      = 'none';
}

function showPendingScreen() {
  document.getElementById('login-screen').style.display   = 'none';
  document.getElementById('pending-screen').style.display = 'flex';
  document.getElementById('app-shell').style.display      = 'none';
}

function showApp() {
  document.getElementById('login-screen').style.display   = 'none';
  document.getElementById('pending-screen').style.display = 'none';
  document.getElementById('app-shell').style.display      = 'flex';
}

function showLoginError(msg) {
  const el = document.getElementById('login-error');
  el.textContent    = msg;
  el.style.display  = 'block';
}

async function doLogin() {
  const email    = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;
  const errEl    = document.getElementById('login-error');
  errEl.style.display = 'none';

  if (!email || !password) { errEl.textContent = 'Email and password are required.'; errEl.style.display = 'block'; return; }

  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) { errEl.textContent = error.message; errEl.style.display = 'block'; }
}

async function doSignup() {
  const name     = document.getElementById('signup-name').value;
  const role     = document.getElementById('signup-role-select').value;
  const email    = document.getElementById('signup-email').value.trim();
  const password = document.getElementById('signup-password').value;
  const errEl    = document.getElementById('signup-error');
  errEl.style.display = 'none';

  if (!name)            { errEl.textContent = 'Please enter your name.'; errEl.style.display = 'block'; return; }
  if (!email || !password) { errEl.textContent = 'All fields are required.'; errEl.style.display = 'block'; return; }
  if (password.length < 6) { errEl.textContent = 'Password must be at least 6 characters.'; errEl.style.display = 'block'; return; }

  // Pass name + role as metadata — DB trigger creates the profile (status = pending)
  const { error } = await sb.auth.signUp({
    email,
    password,
    options: { data: { name, role } },
  });
  if (error) { errEl.textContent = error.message; errEl.style.display = 'block'; return; }

  toast('Request sent! Waiting for Shanju to approve your account.');
  switchLoginTab('login');
}

// ---- APPROVAL FUNCTIONS (owner only) ----
let pendingUsers = [];

async function loadPendingUsers() {
  if (currentProfile?.role !== 'owner') return;
  const { data } = await sb.from('profiles').select('*').eq('status', 'pending');
  pendingUsers = data || [];
}

async function approveUser(id) {
  await dbUpdate('profiles', id, { status: 'approved' });
  pendingUsers = pendingUsers.filter(u => u.id !== id);
  toast('User approved!');
  renderDash();
}

async function rejectUser(id) {
  if (!confirm('Remove this access request?')) return;
  await dbDelete('profiles', id);
  pendingUsers = pendingUsers.filter(u => u.id !== id);
  renderDash();
}

// ---- TEAM MEMBERS (owner only) ----
// Removing a member deletes their profile, so they can no longer log in.
// Their past tasks, posts and daily updates are kept.
function renderMembers() {
  const list = teamProfiles.slice().sort((a, b) => a.name.localeCompare(b.name));
  document.getElementById('members-body').innerHTML = list.map(u => `
    <div class="alert-row">
      <div style="flex:1;">
        <div style="font-size:13px;font-weight:600;">${avBadge(u.name)}</div>
        <div style="font-size:12px;color:var(--muted);margin-top:2px;">Role:
          ${u.id === currentProfile?.id ? `<strong>${u.role}</strong>` : `<select onchange="changeMemberRole('${u.id}', this.value)" style="font-size:12px;padding:2px 6px;border-radius:6px;border:1px solid var(--border);">
            ${[['manager','Manager'],['editor','Editor'],['content','Content Team']].map(([v, l]) => `<option value="${v}" ${u.role === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select>`}
        </div>
      </div>
      ${u.id === currentProfile?.id
        ? '<span class="pill pill-neutral">You</span>'
        : `<button class="btn btn-sm btn-danger" onclick="removeMember('${u.id}')">✕ Remove</button>`}
    </div>`).join('') || '<div class="empty-state">No team members.</div>';
}

async function changeMemberRole(id, role) {
  const u = teamProfiles.find(p => p.id === id);
  if (!u || !(await dbUpdate('profiles', id, { role }))) { renderMembers(); return; }
  teamProfiles = teamProfiles.map(p => p.id === id ? { ...p, role } : p);
  toast(`${u.name} is now ${role === 'content' ? 'Content Team' : role}. They need to log out and back in to see the change.`);
  renderMembers();
}

async function removeMember(id) {
  const u = teamProfiles.find(p => p.id === id);
  if (!u || id === currentProfile?.id) return;
  if (!confirm(`Remove ${u.name} from the team?\n\nThey will no longer be able to log in. Their past work stays in the app.`)) return;
  const ok = await dbDelete('profiles', id);
  if (!ok) return;
  teamProfiles = teamProfiles.filter(p => p.id !== id);
  populateEditorDropdown();
  populateTeamDropdowns();
  renderMembers();
}

function switchLoginTab(tab) {
  document.getElementById('login-form').style.display  = tab === 'login'  ? 'block' : 'none';
  document.getElementById('signup-form').style.display = tab === 'signup' ? 'block' : 'none';
  document.querySelectorAll('.login-tab').forEach((t, i) =>
    t.classList.toggle('active', i === (tab === 'login' ? 0 : 1))
  );
}

async function doLogout() {
  await sb.auth.signOut();
}


// ---- 6. DASHBOARD ----
function renderDash() {
  // Pending approvals card (owner only)
  const approvalCard = document.getElementById('pending-approvals-card');
  if (currentProfile?.role === 'owner' && pendingUsers.length > 0) {
    approvalCard.style.display = 'block';
    document.getElementById('pending-count').textContent = `${pendingUsers.length} pending`;
    document.getElementById('pending-approvals-list').innerHTML = pendingUsers.map(u => `
      <div class="alert-row">
        <div class="adot adot-yellow"></div>
        <div style="flex:1;">
          <div style="font-size:13px;font-weight:600;">${u.name}</div>
          <div style="font-size:12px;color:var(--muted);">Requested role: <strong>${u.role}</strong></div>
        </div>
        <div style="display:flex;gap:6px;">
          <button class="btn btn-sm btn-primary" onclick="approveUser('${u.id}')">✓ Approve</button>
          <button class="btn btn-sm btn-danger"  onclick="rejectUser('${u.id}')">✕ Reject</button>
        </div>
      </div>`).join('');
  } else {
    approvalCard.style.display = 'none';
  }

  // Late attendance reminder (founder only) — after 10:45 AM
  const lateCard = document.getElementById('late-attendance-card');
  if (lateCard) {
    const now = new Date();
    const pastCutoff = now.getHours() * 60 + now.getMinutes() > ATTENDANCE_LATE_AFTER;
    const todayDu = now.toISOString().split('T')[0];
    const rows = [];
    if (currentProfile?.role === 'owner') {
      teamProfiles.filter(p => p.role !== 'owner').forEach(p => {
        const rec = dailyUpdates.find(d => d.member_name === p.name && d.update_date === todayDu);
        if (rec?.checked_in_at && isLateCheckIn(rec.checked_in_at)) {
          rows.push(`<div class="alert-row"><div class="adot adot-red"></div><div style="flex:1;font-size:13px;"><strong>${p.name}</strong> marked attendance late at ${fmtTime(rec.checked_in_at)}</div></div>`);
        } else if (!rec?.checked_in_at && !rec?.morning_done && pastCutoff) {
          rows.push(`<div class="alert-row"><div class="adot adot-yellow"></div><div style="flex:1;font-size:13px;"><strong>${p.name}</strong> has not marked attendance yet</div></div>`);
        }
        const od = overdueUpdates(rec);
        if (od.before) rows.push(`<div class="alert-row"><div class="adot adot-red"></div><div style="flex:1;font-size:13px;"><strong>${p.name}</strong> has not updated before-lunch tasks (due 2:30 PM)</div></div>`);
        if (od.after)  rows.push(`<div class="alert-row"><div class="adot adot-red"></div><div style="flex:1;font-size:13px;"><strong>${p.name}</strong> has not updated after-lunch tasks (due 6:00 PM)</div></div>`);
      });
    }
    lateCard.style.display = rows.length ? 'block' : 'none';
    document.getElementById('late-attendance-list').innerHTML = rows.join('');
  }

  const role    = currentProfile?.role;
  const isOwner = role === 'owner';

  const todoCard = document.getElementById('founder-todo-card');
  if (todoCard) todoCard.style.display = isOwner ? 'block' : 'none';
  if (isOwner) renderTodos();

  const followupCard = document.getElementById('followup-dash-card');
  if (followupCard) followupCard.style.display = isOwner ? 'block' : 'none';
  if (isOwner) { try { renderFollowupDash(); } catch(e) { console.error('renderFollowupDash error:', e); } }

  document.getElementById('dash-title').textContent = isOwner ? 'Founder Dashboard' : `${currentUser}'s Dashboard`;
  document.getElementById('dash-sub').textContent   = isOwner ? 'Full company overview' : 'Your personal workspace';
  document.getElementById('focus-title').textContent = isOwner ? '🎯 Founder Focus Today' : '🎯 My Focus Today';

  // Active tasks for current user scope
  const allActive = tasks.filter(t => t.status !== 'Exported' && !t.done);
  const cuLower   = currentUser.trim().toLowerCase();
  const myActive  = allActive.filter(t => t.owner && t.owner.trim().toLowerCase() === cuLower);
  const myPosts   = posts.filter(p => p.assigned_editor === currentUser && p.caption_status !== 'Exported');
  const overdue   = myActive.filter(t => daysDiff(t.deadline) < 0);
  const dueToday  = myActive.filter(t => daysDiff(t.deadline) === 0);
  const review    = myActive.filter(t => t.status === 'Sent for Caption');
  const pendingPay = payments.filter(p => p.status === 'Pending' || p.status === 'Partially Paid');
  const pendingAmt = pendingPay.reduce((s, p) => s + Math.max(0, Number(p.amount) - parseAdvance(p)), 0);

  let m = '';
  if (isOwner) {
    m = '';
  } else if (role === 'manager') {
    // For manager: Active Tasks excludes caption queue items (those are a separate workflow)
    const mgrActive   = allActive.filter(t => t.status !== 'Sent for Caption');
    const captionQueue = allActive.filter(t => t.status === 'Sent for Caption').length
                       + posts.filter(p => p.caption_status === 'Sent for Caption').length;
    m = `<div class="mcard purple"><div class="mcard-label">Active Tasks</div><div class="mcard-val">${mgrActive.length}</div><div class="mcard-sub">All clients</div></div>
    <div class="mcard danger"><div class="mcard-label">Overdue</div><div class="mcard-val">${mgrActive.filter(t => daysDiff(t.deadline) < 0).length}</div></div>
    <div class="mcard warning"><div class="mcard-label">Due Today</div><div class="mcard-val">${mgrActive.filter(t => daysDiff(t.deadline) === 0).length}</div></div>
    <div class="mcard info" style="${captionQueue ? 'border:2px solid var(--warning);' : ''}"><div class="mcard-label">Caption Queue</div><div class="mcard-val">${captionQueue}</div><div class="mcard-sub">awaiting captions</div></div>
    <div class="mcard success"><div class="mcard-label">Clients</div><div class="mcard-val">${[...new Set(tasks.map(t => t.client))].length}</div></div>`;
  } else {
    // Editor: my tasks + assigned posts combined
    const totalAssigned = myActive.length + myPosts.length;
    const postsOverdue  = myPosts.filter(p => daysDiff(p.date) < 0).length;
    m = `<div class="mcard purple"><div class="mcard-label">Assigned Tasks</div><div class="mcard-val">${totalAssigned}</div></div>
    <div class="mcard danger"><div class="mcard-label">Overdue</div><div class="mcard-val">${overdue.length + postsOverdue}</div></div>
    <div class="mcard warning"><div class="mcard-label">Due Today</div><div class="mcard-val">${dueToday.length}</div></div>
    <div class="mcard info"><div class="mcard-label">Sent for Caption</div><div class="mcard-val">${review.length}</div></div>`;
  }
  document.getElementById('dash-metrics').innerHTML = m;

  renderTodayWork();

  // ---- Founder Today Overview ----
  const founderTodaySection = document.getElementById('founder-today-section');
  if (founderTodaySection) founderTodaySection.style.display = isOwner ? 'block' : 'none';

  if (isOwner) {
    const todayStr = new Date().toISOString().split('T')[0];
    // Today's posts — from Post Calendar, show export status
    const todayPostsAll = posts.filter(p => p.date === todayStr);
    const todayPostsEl    = document.getElementById('dash-today-posts');
    const todayPostsCount = document.getElementById('dash-today-posts-count');
    if (todayPostsCount) todayPostsCount.textContent = todayPostsAll.length ? `${todayPostsAll.length} posts` : '';
    if (todayPostsEl) todayPostsEl.innerHTML = todayPostsAll.length
      ? todayPostsAll.map(p => {
          const exported = p.caption_status === 'Exported';
          const dot = exported ? 'adot-green' : 'adot-yellow';
          const badge = exported
            ? '<span class="pill pill-success" style="font-size:10px;">Exported ✓</span>'
            : `<span class="pill pill-warning" style="font-size:10px;">${p.caption_status || 'Not Started'}</span>`;
          return `<div style="padding:9px 14px;border-bottom:1px solid var(--border);display:flex;align-items:center;gap:8px;">
            <div class="adot ${dot}" style="flex-shrink:0;"></div>
            <div style="flex:1;min-width:0;">
              <div style="font-size:13px;font-weight:600;">${p.client}</div>
              <div style="font-size:11px;color:var(--muted);margin-top:2px;">${p.platform || '—'} · ${p.content_type || '—'}${p.assigned_editor ? ' · ' + p.assigned_editor : ''}</div>
            </div>
            ${badge}
          </div>`;
        }).join('')
      : '<div class="empty-state" style="padding:14px;">No posts scheduled today.</div>';
  }

  // Build combined items (tasks + posts) for urgent/focus sections
  const dashTaskSrc = isOwner ? allActive : myActive;
  const dashPostSrc = isOwner ? posts.filter(p => p.caption_status !== 'Exported') : myPosts;

  // Normalise posts into same shape as tasks for display
  const dashItems = [
    ...dashTaskSrc.map(t => ({
      _kind:    'task',
      _days:    daysDiff(t.deadline),
      client:   t.client,
      name:     t.name,
      meta:     `${t.owner || 'Not picked by an editor yet'} · ${t.status}`,
      next:     t.next_step || '',
    })),
    ...dashPostSrc
      .filter(p => p.assigned_editor)
      .map(p => ({
        _kind:  'post',
        _days:  daysDiff(p.date),
        client: p.client,
        name:   p.content_type || 'Post',
        meta:   `${p.assigned_editor} · ${p.platform || ''} · Caption: ${p.caption_status || '—'}`,
        next:   p.notes || '',
      })),
  ];

  // Immediate Action: overdue + due today + due tomorrow
  const urgent = dashItems
    .filter(i => i._days <= 1)
    .sort((a, b) => a._days - b._days)
    .slice(0, 8);
  document.getElementById('dash-urgent').innerHTML = urgent.length
    ? urgent.map(i => {
        const d = i._days;
        const label = d < 0 ? `Overdue ${Math.abs(d)}d` : d === 0 ? 'Due Today' : 'Due Tomorrow';
        const dot   = d < 0 ? 'adot-red' : d === 0 ? 'adot-yellow' : 'adot-blue';
        const tag   = i._kind === 'post' ? ' 📅' : '';
        return `<div class="alert-row"><div class="adot ${dot}"></div>
          <div style="flex:1;">
            <div style="font-size:13px;font-weight:600;">${i.client} — ${i.name}${tag}</div>
            <div style="font-size:12px;color:var(--muted);">${i.meta} · <strong>${label}</strong></div>
            ${i.next ? `<div style="font-size:12px;color:#7c3aed;margin-top:2px;">→ ${i.next}</div>` : ''}
          </div></div>`;
      }).join('')
    : `<div class="empty-state">No urgent items 🎉</div>`;

  const bottleneckCard = document.getElementById('dash-bottlenecks').closest('.card');
  const workloadCard   = document.getElementById('dash-workload').closest('.card');

  if (isOwner) {
    bottleneckCard.style.display = 'block';
    const bn = [];
    const bQC = tasks.filter(t => t.owner === 'Bharath' && t.status === 'Sent for Caption');
    if (bQC.length) bn.push({ dot: 'adot-red',    text: `Bharath has ${bQC.length} tasks sent for caption.` });
    const bBava = tasks.filter(t => t.owner === 'Bava' && t.status === 'Not Started');
    if (bBava.length) bn.push({ dot: 'adot-yellow', text: `Bava has ${bBava.length} unstarted tasks.` });
    if (!bn.length) bn.push({ dot: 'adot-green', text: 'No major bottlenecks. Operations running smoothly.' });
    document.getElementById('dash-bottlenecks').innerHTML = bn.map(b =>
      `<div class="alert-row"><div class="adot ${b.dot}"></div><div style="font-size:13px;">${b.text}</div></div>`
    ).join('');
  } else {
    bottleneckCard.style.display = 'none';
  }

  // My Focus: due in 2–3 days
  const focus = dashItems
    .filter(i => i._days >= 2 && i._days < 4)
    .sort((a, b) => a._days - b._days)
    .slice(0, 5);
  document.getElementById('dash-focus').innerHTML = focus.length
    ? focus.map(i => {
        const tag = i._kind === 'post' ? ' 📅' : '';
        return `<div class="alert-row"><div class="adot adot-purple"></div>
          <div style="flex:1;">
            <div style="font-size:13px;font-weight:600;">${i.client} — ${i.name}${tag}</div>
            <div style="font-size:12px;color:var(--muted);">${i.meta} · due in ${i._days} day${i._days !== 1 ? 's' : ''}</div>
          </div></div>`;
      }).join('')
    : `<div class="empty-state">Nothing coming up in the next 4 days.</div>`;

  if (isOwner) {
    workloadCard.style.display = 'block';
    const todayStrW = new Date().toISOString().split('T')[0];
    const members = teamProfiles.filter(p => p.role === 'editor').map(p => p.name);
    document.getElementById('dash-workload').innerHTML = members.map(m => {
      // Daily plan tasks for today
      const duRec       = dailyUpdates.find(d => d.member_name === m && d.update_date === todayStrW);
      const dailyTasks  = duRec?.is_shoot_day ? [] : [...(duRec?.before_lunch||[]), ...(duRec?.after_lunch||[])];
      const dailyDone   = dailyTasks.filter(t => t.status === 'completed').length;
      const dailyTotal  = dailyTasks.length;
      // Posts assigned to this member
      const memberPosts = posts.filter(p => p.assigned_editor === m && p.caption_status !== 'Exported');
      const isShootDay  = !!duRec?.is_shoot_day;
      const noplan      = !duRec || !duRec.morning_done;

      const label = isShootDay
        ? `<span style="color:#15803d;font-size:11px;">🎬 Shoot Day</span>`
        : noplan
          ? `<span style="color:var(--danger);font-size:11px;">No plan</span>`
          : `<span style="color:var(--muted);font-size:11px;">${dailyDone}/${dailyTotal} done · ${memberPosts.length} post${memberPosts.length !== 1 ? 's' : ''} pending</span>`;

      const pct = isShootDay ? 100 : dailyTotal ? Math.round(dailyDone / dailyTotal * 100) : 0;
      const barColor = pct === 100 ? 'var(--success)' : pct > 50 ? 'var(--warning)' : 'var(--p400)';

      return `<div style="margin-bottom:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;margin-bottom:3px;">
          ${avBadge(m)} ${label}
        </div>
        <div class="progress-bar"><div class="progress-fill" style="width:${pct}%;background:${barColor};"></div></div>
      </div>`;
    }).join('');
  } else {
    workloadCard.style.display = 'none';
  }

  // ---- Caption Queue (manager + owner) ----
  const captionQueueCard = document.getElementById('caption-queue-card');
  const captionReadyCard = document.getElementById('caption-ready-card');
  if (role !== 'editor') {
    // Tasks sent for caption (not yet done)
    const inCaptionTasks = tasks.filter(t => t.status === 'Sent for Caption' && !t.caption_done);
    // Posts sent for caption
    const inCaptionPosts = posts.filter(p => p.caption_status === 'Sent for Caption');
    const total = inCaptionTasks.length + inCaptionPosts.length;
    if (total) {
      captionQueueCard.style.display = 'block';
      document.getElementById('caption-queue-count').textContent = total;
      document.getElementById('caption-queue-body').innerHTML = [
        ...inCaptionTasks.map(t => `
          <div class="alert-row">
            <div class="adot adot-yellow"></div>
            <div style="flex:1;">
              <div style="font-size:13px;font-weight:600;">${t.client} — ${t.name}</div>
              <div style="font-size:12px;color:var(--muted);">Editor: <strong>${t.owner}</strong></div>
            </div>
            <button class="btn btn-sm btn-primary" onclick="markCaptionDone('${t.id}')">✓ Caption Done</button>
          </div>`),
        ...inCaptionPosts.map(p => `
          <div class="alert-row">
            <div class="adot adot-yellow"></div>
            <div style="flex:1;">
              <div style="font-size:13px;font-weight:600;">${p.client} — ${p.content_type || 'Post'} 📅</div>
              <div style="font-size:12px;color:var(--muted);">Editor: <strong>${p.assigned_editor}</strong> · ${p.platform || ''}</div>
            </div>
            <button class="btn btn-sm btn-primary" onclick="markPostCaptionDone('${p.id}')">✓ Caption Done</button>
          </div>`),
      ].join('');
    } else {
      captionQueueCard.style.display = 'none';
    }
    captionReadyCard.style.display = 'none';
  } else {
    // ---- Caption Ready (editor) ----
    captionQueueCard.style.display = 'none';
    const meLow = currentUser.trim().toLowerCase();
    const readyTasks = tasks.filter(t => t.owner && t.owner.trim().toLowerCase() === meLow && t.caption_done && t.status !== 'Exported' && !changesAsked(t));
    const readyPosts = posts.filter(p => p.assigned_editor && p.assigned_editor.trim().toLowerCase() === meLow && p.caption_status === 'Caption Ready');
    const totalReady = readyTasks.length + readyPosts.length;
    if (totalReady) {
      captionReadyCard.style.display = 'block';
      document.getElementById('caption-ready-body').innerHTML = [
        ...readyTasks.map(t => `
          <div class="alert-row">
            <div class="adot adot-green"></div>
            <div style="flex:1;">
              <div style="font-size:13px;font-weight:600;">${t.client} — ${t.name}</div>
              <div style="font-size:12px;color:var(--muted);">Caption is ready — add it and mark as Exported</div>
            </div>
            <button class="btn btn-sm btn-primary" onclick="updateTaskStatus('${t.id}','Exported')">Mark Exported</button>
          </div>`),
        ...readyPosts.map(p => `
          <div class="alert-row">
            <div class="adot adot-green"></div>
            <div style="flex:1;">
              <div style="font-size:13px;font-weight:600;">${p.client} — ${p.content_type || 'Post'} 📅</div>
              <div style="font-size:12px;color:var(--muted);">Caption is ready — add it and mark as Exported</div>
            </div>
            <button class="btn btn-sm btn-primary" onclick="updatePostStatus('${p.id}','Exported')">Mark Exported</button>
          </div>`),
      ].join('');
    } else {
      captionReadyCard.style.display = 'none';
    }
  }
}


// ---- FOUNDER TO-DO LIST ----
function getTodos() {
  try { return JSON.parse(localStorage.getItem('founder_todos') || '[]'); } catch { return []; }
}
function saveTodos(todos) {
  localStorage.setItem('founder_todos', JSON.stringify(todos));
}
function renderTodos() {
  const todos = getTodos();
  const pending = todos.filter(t => !t.done);
  document.getElementById('todo-count').textContent = pending.length || '';
  document.getElementById('todo-list').innerHTML = todos.length
    ? todos.map((t, i) => `
      <div style="display:flex;align-items:center;gap:10px;padding:7px 0;border-bottom:1px solid var(--border);">
        <input type="checkbox" ${t.done ? 'checked' : ''} onchange="toggleTodo(${i})"
          style="width:16px;height:16px;cursor:pointer;accent-color:#7c3aed;">
        <span style="flex:1;font-size:13px;${t.done ? 'text-decoration:line-through;color:var(--muted);' : ''}">${t.text}</span>
        <button onclick="deleteTodo(${i})" style="background:none;border:none;cursor:pointer;color:var(--muted);font-size:14px;padding:0 4px;">✕</button>
      </div>`).join('')
    : `<div style="font-size:13px;color:var(--muted);padding:4px 0;">No to-dos yet — add one below.</div>`;
}
function addTodo() {
  const input = document.getElementById('todo-input');
  const text = input.value.trim();
  if (!text) return;
  const todos = getTodos();
  todos.unshift({ text, done: false });
  saveTodos(todos);
  input.value = '';
  renderTodos();
}
function toggleTodo(i) {
  const todos = getTodos();
  todos[i].done = !todos[i].done;
  saveTodos(todos);
  renderTodos();
}
function deleteTodo(i) {
  const todos = getTodos();
  todos.splice(i, 1);
  saveTodos(todos);
  renderTodos();
}


// ---- 6. MY TASKS ----
function renderMyTasks() {
  const me = currentUser;
  document.getElementById('my-tasks-title').textContent = isManager() ? `📌 ${me}'s Pending Tasks` : '📌 My Pending Tasks';

  const filter = document.getElementById('my-tasks-filter')?.value || 'active';

  const meLower = me.trim().toLowerCase();
  const myTasks = tasks.filter(t => t.owner && t.owner.trim().toLowerCase() === meLower);
  const myPosts = posts.filter(p => p.assigned_editor && p.assigned_editor.trim().toLowerCase() === meLower);

  const titleEl = document.getElementById('my-tasks-card-title');
  const countEl = document.getElementById('my-assigned-count');

  // ---- DONE view ----
  if (filter === 'done') {
    if (titleEl) titleEl.textContent = 'Completed Tasks';
    const done = myTasks.filter(t => t.done || t.status === 'Exported');
    if (countEl) countEl.textContent = done.length || '';
    document.getElementById('my-task-body').innerHTML = done.length
      ? done.map(t => `<tr>
          <td style="font-weight:600;">${t.client}</td>
          <td>${t.name}</td>
          <td><span style="font-size:11px;color:var(--muted);">${t.type || '—'}</span></td>
          <td>${fmt(t.deadline)}</td>
          <td>${stagePill(t)}</td>
          <td><span style="font-size:11px;color:var(--muted);">${t.next_step || ''}</span></td>
          <td></td>
        </tr>`).join('')
      : `<tr><td colspan="7" class="empty-state">Nothing completed yet.</td></tr>`;
    return;
  }

  // ---- Build active + post rows ----
  const activeTasks = myTasks.filter(t => t.status !== 'Exported' && !t.done);
  const taskRows = activeTasks.map(t => ({
    _isHigh: t.priority === 'High',
    _date:   t.deadline ? new Date(t.deadline) : new Date('9999-12-31'),
    client:  t.client,
    name:    t.name,
    type:    t.type || '—',
    date:    ddPill(t.deadline),
    status:  `${editStatusPill(t, t.caption_done)}<div style="margin-top:5px;">${statusSelect(t)}</div>`,
    note:    changesAsked(t) ? changeNoteHtml(t) : t.blocker && t.blocker !== 'None'
               ? `<span style="color:var(--warning);font-size:11px;">⚠ ${t.blocker}</span>`
               : `<span style="font-size:11px;color:var(--muted);">${t.next_step || ''}</span>`,
    actions: currentProfile?.role === 'owner'
      ? `${nextEditButtons(t, t.caption_done, 'updateTaskStatus')}${putBackButton(t)}<button class="btn btn-sm btn-danger" onclick="deleteTask('${t.id}')">✕</button>`
      : nextEditButtons(t, t.caption_done, 'updateTaskStatus') + putBackButton(t),
  }));

  const postRows = myPosts.filter(p => captionToStatus(p.caption_status) !== 'Exported').map(p => ({
    _isHigh: false,
    _date:   p.date ? new Date(p.date) : new Date('9999-12-31'),
    client:  p.client,
    name:    (p.content_type || 'Post') + ' 📅',
    type:    p.platform || '—',
    date:    ddPill(p.date),
    status:  `${editStatusPill(postAsTask(p), p.caption_status === 'Caption Ready')}<div style="margin-top:5px;">${statusSelect(postAsTask(p))}</div>`,
    note:    changesAsked(p) ? changeNoteHtml(p) : `<span style="font-size:11px;color:var(--muted);">${p.notes || ''}</span>`,
    actions: nextEditButtons(postAsTask(p), p.caption_status === 'Caption Ready', 'updatePostStatus'),
  }));

  let combined = [...taskRows, ...postRows].sort((a, b) => a._date - b._date);

  // ---- HIGH PRIORITY view ----
  if (filter === 'high') {
    if (titleEl) titleEl.textContent = 'High Priority Tasks';
    combined = combined.filter(r => r._isHigh);
  } else {
    if (titleEl) titleEl.textContent = 'Pending';
  }

  if (countEl) countEl.textContent = combined.length || '';

  document.getElementById('my-task-body').innerHTML = combined.length
    ? combined.map(r => `<tr>
        <td style="font-weight:600;">${r.client}</td>
        <td>${r.name}</td>
        <td><span style="font-size:11px;color:var(--muted);">${r.type}</span></td>
        <td>${r.date}</td>
        <td>${r.status}</td>
        <td>${r.note}</td>
        <td><div class="btn-row" style="gap:4px;">${r.actions}</div></td>
      </tr>`).join('')
    : `<tr><td colspan="7" class="empty-state">${filter === 'high' ? 'No high priority tasks.' : `Nothing pending 🎉`}</td></tr>`;

  // ---- Daily Done section (always shown, regardless of filter) ----
  const todayStr = new Date().toISOString().split('T')[0];
  const doneToday = [
    ...myTasks
      .filter(t => t.status === 'Exported' && t.status_updated_at?.startsWith(todayStr))
      .map(t => ({ client: t.client, name: t.name, type: t.type || '—', at: t.status_updated_at })),
    ...myPosts
      .filter(p => p.caption_status === 'Exported' && p.status_updated_at?.startsWith(todayStr))
      .map(p => ({ client: p.client, name: (p.content_type || 'Post') + ' 📅', type: p.platform || '—', at: p.status_updated_at })),
  ];
  const dailyDoneCard = document.getElementById('daily-done-card');
  if (doneToday.length) {
    dailyDoneCard.style.display = 'block';
    document.getElementById('daily-done-count').textContent = doneToday.length;
    document.getElementById('daily-done-body').innerHTML = doneToday.map(d => `<tr>
      <td style="font-weight:600;">${d.client}</td>
      <td>${d.name}</td>
      <td><span style="font-size:11px;color:var(--muted);">${d.type}</span></td>
      <td style="font-size:12px;color:var(--success);font-weight:600;">${new Date(d.at).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})}</td>
    </tr>`).join('');
  } else {
    dailyDoneCard.style.display = 'none';
  }
}

// Where the edit is right now
function editStatusPill(t, captionReady) {
  if (changesAsked(t))                return '<span class="pill pill-danger">Changes needed</span>';
  if (t.status !== 'Sent for Caption') return `<span class="pill pill-info">${isScript(t) ? 'Writing' : 'Editing'}</span>`;
  return captionReady ? '<span class="pill pill-success">Caption ready</span>' : '<span class="pill pill-warning">Waiting for caption</span>';
}

// Dropdown to change the status of a reel, script or post day
function statusSelect(t) {
  const opts = isScript(t) ? [['Active', 'Writing'], ['Exported', 'Finished → Shanjeev']]
    : [['Active', 'Editing'], ['Sent for Caption', 'Sent for Caption'], ['Exported', 'Finished → Shanjeev']];
  return `<select class="status-sel" onchange="${t._isPost ? 'updatePostStatus' : 'updateTaskStatus'}('${t.id}', this.value)">
    ${opts.map(([val, label]) => `<option value="${val}" ${val === t.status ? 'selected' : ''}>${label}</option>`).join('')}
  </select>`;
}

// Buttons that move an edit forward. The purple one is the usual next step.
function nextEditButtons(t, captionReady, fn) {
  const btn = (label, status, main) => `<button class="btn btn-sm ${main ? 'btn-primary' : ''}" onclick="${fn}('${t.id}','${status}')">${label}</button>`;
  const finish = main => btn('Finish → Shanjeev', 'Exported', main);
  if (isScript(t)) return finish(true); // scripts don't need a caption
  if (t.status === 'Sent for Caption') return finish(captionReady) + btn('↩ Back to editing', 'Active', false);
  if (changesAsked(t)) return finish(true);
  return btn('Send for Caption →', 'Sent for Caption', true) + finish(false);
}

async function updateTaskStatus(id, status) {
  const updates = { status, status_updated_at: new Date().toISOString() };
  // Finished editing → goes to Shanjeev for approval
  if (status === 'Exported') {
    const extra = sendForApprovalFields(tasks.find(t => t.id === id));
    if (!extra) { renderPage(document.querySelector('.page.active')?.id.replace('page-', '')); return; } // cancelled
    Object.assign(updates, extra);
  }
  if (await dbUpdate('tasks', id, updates)) {
    tasks = tasks.map(t => t.id === id ? { ...t, ...updates } : t);
    await updatePlanFor(id, status !== 'Active');
    if (status === 'Exported') toast('Sent to Shanjeev for approval.');
    if (status === 'Sent for Caption') toast('Sent for caption.');
  }
  updateStageBadges();
  const activePage = document.querySelector('.page.active')?.id.replace('page-', '');
  if (activePage !== 'dashboard') renderPage(activePage);
  renderDash();
}

async function updatePostStatus(id, status) {
  const updates = { caption_status: status, status_updated_at: new Date().toISOString() };
  // Finished editing → goes to Shanjeev for approval
  if (status === 'Exported') {
    const extra = sendForApprovalFields(posts.find(p => p.id === id));
    if (!extra) { renderPage(document.querySelector('.page.active')?.id.replace('page-', '')); return; } // cancelled
    Object.assign(updates, extra);
  }
  if (await dbUpdate('posts', id, updates)) {
    posts = posts.map(p => p.id === id ? { ...p, ...updates } : p);
    await updatePlanFor(id, status !== 'Active');
    if (status === 'Exported') toast('Sent to Shanjeev for approval.');
    if (status === 'Sent for Caption') toast('Sent for caption.');
  }
  updateStageBadges();
  const activePage = document.querySelector('.page.active')?.id.replace('page-', '');
  if (activePage !== 'dashboard') renderPage(activePage);
  renderDash();
}

async function markDone(id) {
  const now = new Date().toISOString();
  await dbUpdate('tasks', id, { done: true, status: 'Exported', status_updated_at: now });
  tasks = tasks.map(t => t.id === id ? { ...t, done: true, status: 'Exported', status_updated_at: now } : t);
  renderMyTasks(); renderDash();
}

async function markCaptionDone(id) {
  await dbUpdate('tasks', id, { caption_done: true });
  tasks = tasks.map(t => t.id === id ? { ...t, caption_done: true } : t);
  toast('Caption marked as done — editor will be notified.');
  renderDash();
}

async function markPostCaptionDone(id) {
  await dbUpdate('posts', id, { caption_status: 'Caption Ready' });
  posts = posts.map(p => p.id === id ? { ...p, caption_status: 'Caption Ready' } : p);
  toast('Caption marked as done — editor will be notified.');
  renderDash();
}


// ---- 7. ALL TASKS ----

// Map post caption status → task-style status for display
function captionToStatus(cs) {
  // Pass through new workflow statuses directly
  if (cs === 'Active' || cs === 'Sent for Caption' || cs === 'Exported') return cs;
  // Caption Ready = manager done, waiting for editor to export
  if (cs === 'Caption Ready') return 'Sent for Caption';
  // Map legacy caption_status values
  if (cs === 'Approved') return 'Exported';
  return 'Active';
}

// Normalise a post into a task-shaped row for All Tasks / Kanban
function postAsTask(p) {
  return {
    _isPost:   true,
    id:        p.id,
    client:    p.client,
    name:      (p.content_type || 'Post') + ' 📅',
    type:      p.platform || '—',
    owner:     p.assigned_editor || '—',
    deadline:  p.date,
    status:    captionToStatus(p.caption_status),
    priority:  '—',
    blocker:   '—',
    next_step: p.notes || '',
    done:      false,
    client_approval: p.client_approval,
    upload_status:   p.upload_status,
    founder_approval: p.founder_approval,
    change_note:      p.change_note,
    caption_done:     p.caption_status === 'Caption Ready',
    created_at:        p.created_at,
    status_updated_at: p.status_updated_at,
  };
}

function renderAllTasks() {
  renderPendingByPerson();
  // The full list under it is for the owner and managers
  document.getElementById('all-tasks-list').style.display = isManager() ? '' : 'none';
  const of = document.getElementById('at-owner').value;
  const sf = document.getElementById('at-status').value;

  const allItems = [
    ...tasks,
    ...posts.filter(p => p.assigned_editor).map(postAsTask),
  ];
  // "Active" also covers tasks with no status or an old-style status (anything not yet sent for caption or exported)
  const matchStatus = t => !sf || (sf === 'In Editing' ? isInEditing(t) : sf === 'Active'
    ? !['Sent for Caption', 'Exported'].includes(t.status) && !t.done
    : t.status === sf);
  const f = allItems.filter(t => (!of || t.owner === of) && matchStatus(t));

  const STATUS_OPTS = ['Active','Sent for Caption','Exported'];
  const isOwner   = currentProfile?.role === 'owner';
  const cuLower   = currentUser.trim().toLowerCase();

  function statusCell(t) {
    const isMine = t.owner && t.owner.trim().toLowerCase() === cuLower;
    if (!isOwner && !isMine) return statusPill(t.status || 'Active');
    const fn = t._isPost ? `updatePostStatus` : `updateTaskStatus`;
    return `<select onchange="${fn}('${t.id}',this.value)"
        style="font-size:12px;padding:4px 8px;border-radius:6px;border:1px solid var(--border);background:var(--w);cursor:pointer;font-weight:500;">
        ${STATUS_OPTS.map(s => `<option value="${s}" ${s === (t.status||'Active') ? 'selected' : ''}>${s}</option>`).join('')}
      </select>`;
  }

  document.getElementById('all-task-body').innerHTML = f.length
    ? f.map(t => `<tr>
        <td style="font-weight:600;">${t.client}</td><td>${t.name}</td>
        <td><span style="font-size:11px;color:var(--muted);">${t.type || ''}</span></td>
        <td>${avBadge(t.owner)}</td><td>${t.status === 'Exported' ? '—' : ddPill(t.deadline)}</td>
        <td>${statusCell(t)}</td>
        <td>${t._isPost ? '<span style="font-size:11px;color:var(--muted);">—</span>' : priPill(t.priority)}</td>
        <td style="font-size:11px;color:${t.blocker && t.blocker !== 'None' ? 'var(--warning)' : 'var(--muted)'};">${t.blocker || '—'}</td>
        <td style="font-size:11px;color:var(--muted);">${t.next_step || ''}</td>
        <td>${isOwner && !t._isPost ? `<button class="btn btn-sm btn-danger" onclick="deleteTask('${t.id}')">✕</button>` : ''}</td>
      </tr>`).join('')
    : `<tr><td colspan="10" class="empty-state">No tasks match filters.</td></tr>`;
}

async function deleteTask(id) {
  if (!confirm('Delete this task?')) return;
  await dbDelete('tasks', id);
  tasks = tasks.filter(t => t.id !== id);
  renderAllTasks();
}


// ---- 8. KANBAN ----
// Belongs to the current month: exported this month, or (if not exported) created or due this month
function currentMonthPfx() { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,'0')}`; }
function inCurrentMonth(item) {
  const m = currentMonthPfx();
  if (item.status === 'Exported' || item.done) return expDate(item).startsWith(m);
  return (item.created_at || '').startsWith(m) || (item.deadline || '').startsWith(m);
}

// Two boards: videos (editors) and scripts (writers).
// One column per stage. Cards move by themselves as each step is done.
const VIDEO_COLUMNS  = ['To Assign', 'Editing', 'Sent for Caption', 'Shanjeev Approval', 'Client Approval', 'Posting Schedule'];
const SCRIPT_COLUMNS = ['To Assign', 'Writing', 'Shanjeev Approval', 'Script Approved'];

function renderKanban() {
  document.getElementById('add-script-btn').style.display = currentProfile?.role === 'editor' ? 'none' : '';
  // Current month only
  const allItems = [
    ...tasks,
    ...posts.filter(p => p.assigned_editor).map(postAsTask),
  ].filter(inCurrentMonth);
  drawBoard('kanban-board',  VIDEO_COLUMNS,  allItems.filter(t => !isScript(t)));
  drawBoard('kanban-scripts', SCRIPT_COLUMNS, allItems.filter(isScript));
}

function drawBoard(boardId, cols, items) {
  document.getElementById(boardId).innerHTML = cols.map(col => {
    const cards = items.filter(t => videoStage(t) === col);
    return `<div class="kanban-col">
      <div class="kanban-col-title">${col}<span class="kanban-count">${cards.length}</span></div>
      ${cards.map(t => taskCard(t, true)).join('') || '<div style="font-size:11px;color:var(--muted);text-align:center;padding:12px 0;">Empty</div>'}
    </div>`;
  }).join('');
}

// One card, used on the Kanban boards and on the Editing page.
// It shows the buttons for the next step to whoever can do it.
function taskCard(t, onBoard) {
  const stage   = videoStage(t);
  const pending = isInEditing(t);
  const mine    = pending && sameName(t.owner, currentUser);
  const status  = pending && (!onBoard || changesAsked(t)) ? editStatusPill(t, t.caption_done) : '';
  let actions = '';
  if (!t._isPost && (stage === 'To Assign' || (pending && isManager()))) actions += assignSelect(t);
  if (mine || (pending && isManager())) actions += statusSelect(t);
  if (stage === 'Shanjeev Approval' && currentProfile?.role === 'owner') actions += approvalButtons({ table: t._isPost ? 'posts' : 'tasks', id: t.id }, 'founderDecision');
  if (isScript(t) && t.review_link) actions += openLink(t.review_link);
  return `<div class="kanban-card">
    <div class="kanban-card-title">${esc(t.name)}</div>
    <div class="kanban-card-client">${esc(t.client)}</div>
    <div class="kanban-card-meta">${onBoard && t.owner ? avBadge(t.owner) : ''}${status}<span>${pending || stage === 'To Assign' ? ddPill(t.deadline) : fmt(t.deadline)}</span></div>
    ${changesAsked(t) && pending ? `<div style="margin-top:5px;">${changeNoteHtml(t)}</div>` : ''}
    ${actions ? `<div class="btn-row card-actions">${actions}</div>` : ''}
  </div>`;
}

// -- Editing page: what each person still has to finish --
function pendingItems() {
  return [...tasks, ...posts.filter(p => p.assigned_editor).map(postAsTask)].filter(isInEditing);
}

function renderPendingByPerson() {
  let all = pendingItems();

  // Brand + person dropdowns
  const fill = (id, first, names) => {
    const el = document.getElementById(id), cur = el.value;
    el.innerHTML = `<option value="">${first}</option>` + names.map(n => `<option value="${esc(n)}" ${n === cur ? 'selected' : ''}>${esc(n)}</option>`).join('');
    return el.value;
  };
  const unique = list => [...new Set(list.map(n => (n || '').trim()).filter(Boolean))].sort();
  const brand  = fill('ed-brand',  'All brands', unique(all.map(t => t.client)));
  const person = fill('ed-person', 'All people', unique([...peopleFor('editor'), ...peopleFor('content'), ...all.map(t => t.owner)]));
  if (brand)  all = all.filter(t => sameName(t.client, brand));
  if (person) all = all.filter(t => sameName(t.owner, person));

  const draw = (boardId, names, items) => {
    // Also show anyone else who has been given something
    // (when searching, only people with a match are shown)
    const people = person ? names.filter(n => sameName(n, person)) : brand ? [] : [...names];
    items.forEach(t => { if (!people.some(n => sameName(n, t.owner))) people.push(t.owner); });
    document.getElementById(boardId).innerHTML = people.map(name => {
      const list = items.filter(t => sameName(t.owner, name)).sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'));
      const late = list.filter(t => daysDiff(t.deadline) < 0).length;
      return `<div class="kanban-col">
        <div class="kanban-col-title">${avBadge(name)}<span class="kanban-count">${list.length} pending</span></div>
        ${late ? `<div style="margin-bottom:8px;"><span class="pill pill-danger">${late} overdue</span></div>` : ''}
        ${list.map(t => taskCard(t, false)).join('') || '<div style="font-size:11px;color:var(--muted);text-align:center;padding:12px 0;">Nothing pending 🎉</div>'}
      </div>`;
    }).join('') || `<div class="empty-state">${brand || person ? 'Nothing pending for this search.' : 'Nobody here yet.'}</div>`;
  };
  draw('pending-editors', peopleFor('editor'),  all.filter(t => !isScript(t)));
  draw('pending-writers', peopleFor('content'), all.filter(isScript));
}

// -- Assigning a reel to an editor, or a script to a writer --
function peopleFor(role) { return teamProfiles.filter(p => p.role === role).map(p => p.name); }

function assignSelect(t) {
  let names = peopleFor(isScript(t) ? 'content' : 'editor');
  if (!names.length) names = teamProfiles.map(p => p.name); // nobody has that role yet — show the whole team
  if (t.owner && !names.some(n => sameName(n, t.owner))) names = [t.owner, ...names];
  return `<select class="assign-sel" onchange="assignTask('${t.id}', this.value)">
    ${t.owner ? '' : '<option value="">Assign to…</option>'}
    ${names.map(n => `<option value="${esc(n)}" ${sameName(n, t.owner) ? 'selected' : ''}>${esc(n)}</option>`).join('')}
  </select>`;
}

async function assignTask(id, name) {
  const t = tasks.find(x => x.id === id);
  if (!t || !name) return;
  if (t.owner) { // already with someone: move it to another person
    const from = t.owner;
    if (await saveVideo('tasks', id, { owner: name })) { await removeFromPlan(from, id); toast(`Moved to ${name}.`); }
    return;
  }
  _markLocalWrite();
  // Only succeeds if nobody else assigned it a moment earlier
  const { data, error } = await sb.from('tasks').update({ owner: name }).eq('id', id).is('owner', null).select();
  if (error) { toast('Update failed: ' + error.message); return; }
  if (!data.length) { toast('Someone else just assigned this one.'); await loadAll(); return; }
  tasks = tasks.map(x => x.id === id ? { ...x, owner: name } : x);
  toast(`Assigned to ${name} — it's in their pending tasks.`);
  updateStageBadges();
  renderPage(document.querySelector('.page.active')?.id.replace('page-', ''));
}

// -- Scripts: add → writer writes → Shanjeev approves --
function isScript(t) { return t.type === 'Script writing'; }

function openAddScript() {
  const pick = (id, first, names) => {
    document.getElementById(id).innerHTML = `<option value="">${first}</option>` + names.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
  };
  const writers = peopleFor('content');
  pick('sc-client', '— Select client —', clients.map(c => c.name));
  pick('sc-writer', 'Assign later', writers.length ? writers : teamProfiles.map(p => p.name));
  document.getElementById('sc-title').value    = '';
  document.getElementById('sc-deadline').value = '';
  openModal('modal-script');
}

async function saveScript() {
  const val = id => document.getElementById(id).value.trim();
  if (!val('sc-client') || !val('sc-title')) { toast('Pick a client and add a title.'); return; }
  if (!val('sc-deadline')) { toast('Set a deadline.'); return; }
  const btn = document.getElementById('sc-save-btn');
  btn.disabled = true;
  const saved = await dbInsert('tasks', {
    client: val('sc-client'), name: val('sc-title'), type: 'Script writing', owner: val('sc-writer') || null,
    deadline: val('sc-deadline'), status: 'Active', priority: 'Medium', blocker: 'None', done: false,
  });
  btn.disabled = false;
  if (!saved) return;
  tasks.unshift(saved);
  closeModal('modal-script');
  updateStageBadges();
  renderKanban();
}


// ---- 8b. VIDEO WORKFLOW ----
// Add client → schedule shoot → complete shoot & add reels → editor picks a reel
// → editing → Shanjeev approval → client approval → posting schedule → published.
// A video's stage is worked out from its saved statuses, so it moves by itself.

// Makes typed text safe to show on the page
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function openLink(url) {
  return /^https?:\/\//i.test(url || '') ? `<a href="${esc(url)}" target="_blank" rel="noopener" style="font-size:12px;">▶ Open</a>` : esc(url) || '—';
}

// Which step is this video on? (works for tasks, and for posts after postAsTask)
function videoStage(t) {
  if (isScript(t)) {
    if (t.status !== 'Exported') return t.done ? '' : t.owner ? 'Writing' : 'To Assign';
    return t.founder_approval !== undefined && t.founder_approval !== 'Approved' ? 'Shanjeev Approval' : 'Script Approved';
  }
  if (t.status === 'Sent for Caption') return 'Sent for Caption';
  if (t.status !== 'Exported') {
    if (t.status !== 'Active' || t.done) return '';
    return t.owner ? 'Editing' : 'To Assign';
  }
  if (t.upload_status === 'Published') return 'Published';
  // founder_approval is undefined only if SQL Step 21 hasn't been run yet
  if (t.founder_approval !== undefined && t.founder_approval !== 'Approved') return 'Shanjeev Approval';
  if (t.client_approval !== 'Approved') return 'Client Approval';
  return 'Posting Schedule';
}

function stagePill(t) {
  const s = videoStage(t);
  const m = { 'Published': 'pill-success', 'Script Approved': 'pill-success', 'Posting Schedule': 'pill-info' };
  return `<span class="pill ${m[s] || 'pill-warning'}">${s || 'Done'}</span>`;
}

// Was this video sent back to the editor?
function changesAsked(v) { return v.founder_approval === 'Changes Required' || v.client_approval === 'Changes Required'; }
function changeNoteHtml(v) {
  return `<span style="color:var(--danger);font-size:11px;font-weight:600;">✏️ ${esc(v.change_note || 'Changes required')}</span>`;
}

// Extra fields saved when an editor marks a video Exported. Returns null if they press Cancel.
function sendForApprovalFields(v) {
  if (!v || v.founder_approval === undefined) return {};
  const link = prompt(isScript(v) ? 'Paste the script link for Shanjeev to review (you can leave it blank):' : 'Paste the video link for Shanjeev and the client to review (you can leave it blank):', v.review_link || '');
  if (link === null) return null;
  return { founder_approval: 'Pending', client_approval: 'Pending', upload_status: 'Pending', review_link: link.trim() || null };
}

// All finished tasks + posts, in one shape
function getUploadItems() {
  const shape = (v, table, row) => ({
    table, id: v.id, client: v.client, name: isScript(v) ? '✍️ Script: ' + v.name : v.name, isScript: isScript(v), owner: row.assigned_editor || row.owner,
    stage: videoStage(v), exported: expDate(row), approvedAt: row.founder_approved_at || expDate(row),
    schedDate: row.scheduled_upload_date || (table === 'posts' ? row.date : '') || '',
    reviewLink: row.review_link || '', link: row.upload_link || '', note: row.change_note || '',
  });
  return [
    ...tasks.map(t => shape(t, 'tasks', t)),
    ...posts.map(p => shape(postAsTask(p), 'posts', p)),
  ].filter(i => ['Shanjeev Approval', 'Client Approval', 'Posting Schedule', 'Published'].includes(i.stage));
}

// Refreshes the counts on every step
function updateStageBadges() { renderWorkflow(); }

// -- What is waiting at each step --
function sameName(a, b) { return (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase(); }
function clientShoots(c)  { return shoots.filter(s => s.type === 'shoot' && sameName(s.client, c.name)); }
function clientVideos(c)  { return [...tasks, ...posts.map(postAsTask)].filter(t => !isScript(t) && sameName(t.client, c.name)); }
function isOpenShoot(s)   { return s.type === 'shoot' && s.status !== 'Completed'; }

// Videos being edited right now (scripts are counted on the Kanban board)
function editingItems() { return pendingItems().filter(t => !isScript(t)); }
function isInEditing(t) { return !!t.owner && t.status !== 'Exported' && !t.done; }

// Save changes to a task or post, then refresh the open page
async function saveVideo(table, id, updates) {
  const ok = await dbUpdate(table, id, updates);
  if (ok && table === 'tasks') tasks = tasks.map(t => t.id === id ? { ...t, ...updates } : t);
  if (ok && table === 'posts') posts = posts.map(p => p.id === id ? { ...p, ...updates } : p);
  updateStageBadges();
  renderPage(document.querySelector('.page.active')?.id.replace('page-', ''));
  return ok;
}

// -- Shoots: confirm the date, complete the shoot, add its reels --
function shootStatusPill(s) {
  const m = { 'Confirmed': 'pill-info', 'Completed': 'pill-success' };
  return `<span class="pill ${m[s.status] || 'pill-warning'}">${m[s.status] ? s.status : 'Date not confirmed'}</span>`;
}

function shootStepButton(s) {
  const btn = (label, action) => `<button class="btn btn-sm ${s.status === 'Completed' ? '' : 'btn-primary'}" onclick="${action}('${s.id}')">${label}</button>`;
  if (s.status === 'Completed') return btn('+ Add Reels', 'openAddReels');
  if (s.status === 'Confirmed') return btn('🎬 Complete Shoot', 'openAddReels');
  return btn('✓ Confirm Date', 'confirmShoot');
}

async function confirmShoot(id) {
  if (!(await dbUpdate('shoots', id, { status: 'Confirmed' }))) return;
  shoots = shoots.map(s => s.id === id ? { ...s, status: 'Confirmed' } : s);
  toast('Shoot date confirmed.');
  updateStageBadges();
  renderShootCal();
}

function openAddReels(shootId) {
  const s = shoots.find(x => x.id === shootId);
  if (!s) return;
  document.getElementById('modal-reels-title').textContent = `🎬 ${s.client} — reels from the shoot`;
  document.getElementById('rl-shoot-id').value = shootId;
  document.getElementById('rl-rows').innerHTML = '';
  openModal('modal-reels');
  addReelRow();
}

// One line per reel: title, its own deadline, and who edits it
function addReelRow() {
  const row = document.createElement('div');
  row.className = 'reel-row';
  row.innerHTML = `
    <input class="rl-title" placeholder="Reel title" onkeydown="if(event.key==='Enter')addReelRow()">
    <input class="rl-deadline" type="date" title="Deadline for this reel">
    <select class="rl-editor"><option value="">Assign later</option>${peopleFor('editor').map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}</select>
    <button class="btn btn-sm btn-danger" title="Remove" onclick="this.parentElement.remove()">✕</button>`;
  document.getElementById('rl-rows').appendChild(row);
  row.querySelector('.rl-title').focus();
}

// Marks the shoot completed and puts every reel on the "Reels to Edit" page
async function saveShootReels() {
  const s = shoots.find(x => x.id === document.getElementById('rl-shoot-id').value);
  const type = document.getElementById('rl-type').value;
  const reels = [...document.querySelectorAll('#rl-rows .reel-row')].map(r => ({
    name:     r.querySelector('.rl-title').value.trim(),
    deadline: r.querySelector('.rl-deadline').value,
    owner:    r.querySelector('.rl-editor').value || null,
  })).filter(r => r.name);
  if (!s) return;
  if (!reels.length) { toast('Add at least one reel title.'); return; }
  const noDate = reels.find(r => !r.deadline);
  if (noDate) { toast(`Set a deadline for "${noDate.name}".`); return; }
  const client = clients.find(c => c.name.trim().toLowerCase() === (s.client || '').trim().toLowerCase());
  if (!client) { toast('Add this client on the Clients page first.'); return; }

  const btn = document.getElementById('rl-save-btn');
  btn.disabled = true; // stops double-clicks from adding the reels twice
  try {
    if (s.status !== 'Completed') {
      if (!(await dbUpdate('shoots', s.id, { status: 'Completed' }))) return;
      shoots = shoots.map(x => x.id === s.id ? { ...x, status: 'Completed' } : x);
    }
    _markLocalWrite();
    const { data, error } = await sb.from('tasks').insert(reels.map(r => ({
      client: client.name, name: r.name, deadline: r.deadline, owner: r.owner, type, shoot_id: s.id,
      status: 'Active', priority: 'Medium', blocker: 'None', done: false,
    }))).select();
    if (error) { setSyncError(); toast('Save failed: ' + error.message); return; }
    tasks.unshift(...data);
    closeModal('modal-reels');
    toast(`${data.length} reel${data.length > 1 ? 's' : ''} added.`);
  } finally {
    btn.disabled = false;
    updateStageBadges();
    renderShootCal();
  }
}

// -- Reels to Edit: reels that don't have an editor yet --
function reelsToPick() {
  return tasks.filter(t => t.owner === null && VIDEO_TYPES.includes(t.type) && videoStage(t) === 'To Assign');
}

function renderReelPool() {
  const list = reelsToPick().sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'));
  document.getElementById('reel-pool-body').innerHTML = list.map(t => `<tr>
      <td style="font-weight:600;">${esc(t.name)}</td>
      <td>${esc(t.client)}</td>
      <td>${esc(t.type)}</td>
      <td>${fmt(shoots.find(s => s.id === t.shoot_id)?.date)}</td>
      <td>${ddPill(t.deadline)}</td>
      <td>${assignSelect(t)}</td>
    </tr>`).join('') || '<tr><td colspan="6" class="empty-state">No reels waiting. They appear here when a shoot is completed.</td></tr>';
}

// Given to the wrong person? Put it back on the Reels to Edit page.
function putBackButton(t) {
  return t.shoot_id && videoStage(t) === 'Editing' && !changesAsked(t)
    ? `<button class="btn btn-sm" onclick="putReelBack('${t.id}')">↩ Put back</button>` : '';
}

async function putReelBack(id) {
  const from = tasks.find(t => t.id === id)?.owner;
  if (await saveVideo('tasks', id, { owner: null })) await removeFromPlan(from, id);
}

// -- Approvals: Shanjeev first, then the client --
function approvalButtons(i, fn) {
  const allowed = fn === 'founderDecision' ? currentProfile?.role === 'owner' : isManager();
  if (!allowed) return `<span class="pill pill-warning">Waiting for ${fn === 'founderDecision' ? 'Shanjeev' : 'the client'}</span>`;
  return `<div class="btn-row" style="flex-wrap:nowrap;">
    <button class="btn btn-sm btn-primary" onclick="${fn}('${i.table}','${i.id}',true)">✓ Approve</button>
    <button class="btn btn-sm btn-danger"  onclick="${fn}('${i.table}','${i.id}',false)">✏️ Request Changes</button>
  </div>`;
}

function videoNameCell(i) {
  return `<div style="font-weight:600;">${esc(i.name)}</div>
    <div style="font-size:11px;color:var(--muted);">${esc(i.client || '—')}${i.owner ? ' · ' + esc(i.owner) : ''}</div>`;
}

function renderFounderApproval() {
  const items = getUploadItems().filter(i => i.stage === 'Shanjeev Approval').sort((a, b) => a.exported.localeCompare(b.exported));
  document.getElementById('founder-approval-body').innerHTML = items.map(i => `<tr>
      <td>${videoNameCell(i)}${i.note ? `<div style="font-size:11px;margin-top:3px;">Last changes asked — ${esc(i.note)}</div>` : ''}</td>
      <td>${avBadge(i.owner)}</td>
      <td>${fmt(i.exported)}</td>
      <td>${openLink(i.reviewLink)}</td>
      <td>${approvalButtons(i, 'founderDecision')}</td>
    </tr>`).join('') || '<tr><td colspan="5" class="empty-state">Nothing waiting for approval 🎉</td></tr>';
}

async function founderDecision(table, id, approved) {
  if (currentProfile?.role !== 'owner') { toast('Only Shanjeev can approve here.'); return; }
  if (!approved) { await sendBackToEditor(table, id, 'Shanjeev'); return; }
  const script = getUploadItems().find(i => i.id === id)?.isScript;
  const ok = await saveVideo(table, id, { founder_approval: 'Approved', founder_approved_at: new Date().toISOString(), client_approval: 'Pending' });
  if (ok) toast(script ? 'Script approved.' : 'Approved — moved to the Client Panel.');
}

async function clientDecision(table, id, approved) {
  if (!approved) { await sendBackToEditor(table, id, 'Client'); return; }
  const ok = await saveVideo(table, id, { client_approval: 'Approved' });
  if (ok) toast('Client approved — set its publish date on the Post Calendar.');
}

// Back to editing. Once fixed and exported again, it goes through Shanjeev and the client again.
async function sendBackToEditor(table, id, who) {
  const note = prompt('What needs to change?');
  if (note === null) return;
  if (!note.trim()) { toast('Write what needs to change.'); return; }
  const ok = await saveVideo(table, id, {
    [table === 'tasks' ? 'status' : 'caption_status']: 'Active',
    status_updated_at: new Date().toISOString(),
    founder_approval:  who === 'Shanjeev' ? 'Changes Required' : 'Pending',
    client_approval:   who === 'Client'   ? 'Changes Required' : 'Pending',
    change_note:       `${who}: ${note.trim()}`,
  });
  if (ok) toast('Sent back with your note.');
}

// -- Client Panel --
function renderUploads() {
  const showPublished = document.getElementById('up-show-published')?.checked;
  const all      = getUploadItems();
  const todayStr = localDateStr();
  const waiting  = all.filter(i => i.stage === 'Client Approval');
  const ready    = all.filter(i => i.stage === 'Posting Schedule');
  const waitDays = i => i.approvedAt ? Math.floor((Date.now() - new Date(i.approvedAt)) / 86400000) : 0;

  document.getElementById('up-metrics').innerHTML = `
    <div class="mcard warning"><div class="mcard-label">Awaiting Client</div><div class="mcard-val">${waiting.length}</div></div>
    <div class="mcard danger"><div class="mcard-label">Waiting 2+ Days</div><div class="mcard-val">${waiting.filter(i => waitDays(i) >= 2).length}</div></div>
    <div class="mcard purple"><div class="mcard-label">Approved — No Date</div><div class="mcard-val">${ready.filter(i => !i.schedDate).length}</div></div>
    <div class="mcard info"><div class="mcard-label">Scheduled</div><div class="mcard-val">${ready.filter(i => i.schedDate >= todayStr).length}</div></div>
    <div class="mcard danger"><div class="mcard-label">Overdue to Publish</div><div class="mcard-val">${ready.filter(i => i.schedDate && i.schedDate < todayStr).length}</div></div>`;

  let items = showPublished ? [...waiting, ...all.filter(i => i.stage === 'Published')] : waiting;

  // Client dropdown
  const clientSel = document.getElementById('up-client');
  const upClients = [...new Set(items.map(i => (i.client || '—').trim()))].sort();
  const chosen    = upClients.includes(clientSel.value) ? clientSel.value : '';
  clientSel.innerHTML = '<option value="">All clients</option>'
    + upClients.map(c => `<option value="${esc(c)}" ${c === chosen ? 'selected' : ''}>${esc(c)}</option>`).join('');
  if (chosen) items = items.filter(i => (i.client || '—').trim() === chosen);

  const rows = items.map(i => {
    const late = i.stage === 'Client Approval' && waitDays(i) >= 2;
    return `<tr style="${late ? 'background:#fef2f2;' : ''}">
      <td>${videoNameCell(i)}${late ? `<div style="font-size:11px;color:var(--danger);font-weight:600;">➜ Follow up with client — waiting ${waitDays(i)} days</div>` : ''}</td>
      <td>${fmt(i.approvedAt)}</td>
      <td>${openLink(i.stage === 'Published' ? i.link || i.reviewLink : i.reviewLink)}</td>
      <td>${i.stage === 'Published' ? '<span class="pill pill-success">Published</span>' : approvalButtons(i, 'clientDecision')}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="4" class="empty-state">No videos waiting for client approval.</td></tr>';

  document.getElementById('uploads-body').innerHTML = `
    <div style="overflow-x:auto;">
      <table>
        <thead><tr><th>Video</th><th>Shanjeev Approved</th><th>Review Link</th><th>Client's Answer</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

// -- Posting schedule: the client-approved list on the Post Calendar page --
function renderReadyToPost(filterClient) {
  const todayStr = localDateStr();
  const canEdit  = currentProfile?.role !== 'editor'; // editors can look, not change
  const items = getUploadItems()
    .filter(i => i.stage === 'Posting Schedule' && (!filterClient || i.client === filterClient))
    .sort((a, b) => a.schedDate.localeCompare(b.schedDate)); // videos without a date come first
  document.getElementById('ready-to-post-count').textContent = items.length || '';
  const box = 'font-size:12px;padding:4px 8px;border-radius:6px;border:1px solid var(--border);';
  document.getElementById('ready-to-post-body').innerHTML = items.map(i => {
    const status = !i.schedDate ? '<span class="pill pill-warning">Set a date</span>'
      : i.schedDate < todayStr  ? '<span class="pill pill-danger">Date passed</span>'
      : '<span class="pill pill-info">Scheduled</span>';
    return `<tr>
      <td>${videoNameCell(i)}</td>
      <td>${canEdit ? `<input type="date" value="${i.schedDate}" style="${box}" onchange="setPublishDate('${i.table}','${i.id}',this.value)">` : fmt(i.schedDate)}</td>
      <td>${status}</td>
      <td>${canEdit ? `<input type="url" value="${esc(i.link)}" placeholder="Paste link" style="${box}width:150px;" onchange="saveVideo('${i.table}','${i.id}',{ upload_link: this.value.trim() || null })">` : openLink(i.link)}</td>
      <td>${canEdit ? `<button class="btn btn-sm btn-primary" onclick="markPublished('${i.table}','${i.id}')">✓ Mark Published</button>` : ''}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="5" class="empty-state">No videos yet. They appear here as soon as the client approves.</td></tr>';
}

async function setPublishDate(table, id, date) {
  if (table === 'posts' && !date) { toast('A post day needs a date.'); renderPostCal(); return; }
  const updates = { scheduled_upload_date: date || null, upload_status: date ? 'Scheduled' : 'Pending' };
  if (table === 'posts') updates.date = date; // keep the post day on the same date
  if (!(await saveVideo(table, id, updates))) return;
  if (table === 'tasks') await syncPipeline(id);
  if (date) toast('Scheduled for ' + fmt(date) + '.');
}

async function markPublished(table, id) {
  const item = getUploadItems().find(i => i.id === id);
  if (!item || item.stage !== 'Posting Schedule') return;
  if (!item.schedDate) { toast('Set a publish date first.'); return; }
  if (!confirm(`Mark "${item.name}" as published?`)) return;
  if (!(await saveVideo(table, id, { upload_status: 'Published' }))) return;
  if (table === 'tasks') await syncPipeline(id);
  toast('Published!');
  await addPublishedReelToAudit(table, id);
}

// Keeps the Post Pipeline page matching the calendar
async function syncPipeline(taskId) {
  const t = tasks.find(x => x.id === taskId);
  const row = pipeline.find(p => p.task_id === taskId);
  if (!t || (!row && !t.scheduled_upload_date)) return;
  const posted = t.upload_status === 'Published';
  const fields = {
    planned_date: t.scheduled_upload_date, is_exported: true, client_approved: true, is_posted: posted,
    posted_date: posted ? localDateStr() : null,
    content_status: posted ? 'Posted' : t.scheduled_upload_date ? 'Scheduled' : 'Approved',
  };
  if (row) {
    if (await dbUpdate('pipeline', row.id, fields)) pipeline = pipeline.map(p => p.id === row.id ? { ...p, ...fields } : p);
  } else {
    const saved = await dbInsert('pipeline', { client: t.client, content_title: t.name, task_id: t.id, ...fields }, true);
    if (saved) pipeline.push(saved);
  }
}

// When a reel is marked Published, add it to that client's Client Audit reel list (once)
async function addPublishedReelToAudit(table, id) {
  const src = table === 'tasks' ? tasks.find(t => t.id === id) : posts.find(p => p.id === id);
  if (!src) return;
  const isReel = /reel|short/i.test([src.type, src.name, src.content_type].filter(Boolean).join(' '));
  if (!isReel || clientReels.some(r => r.source_id === id)) return;
  const today = localDateStr();
  const sched = src.scheduled_upload_date || (table === 'posts' ? src.date : '');
  const saved = await dbInsert('client_reels', {
    client_name: src.client,
    title:       table === 'tasks' ? src.name : (src.content_type || 'Reel'),
    posted_date: sched && sched <= today ? sched : today,
    link:        src.upload_link || null,
    views:       0,
    source_id:   id,
  }, true);
  if (saved) { clientReels.unshift(saved); toast('Added to Client Audit — add its views & engagement there.'); }
}


// ---- 8c. CLIENTS (owner + manager) ----

// Tasks for clients not on the Clients list move out of every task view
// and into the Completed Tasks page. Re-adding the client brings them back.
function splitTasksByClient() {
  const all = [...tasks, ...archivedTasks];
  if (!clientsLoaded) { tasks = all; archivedTasks = []; return; } // clients table missing — keep everything visible
  const names = new Set(clients.map(c => c.name.trim().toLowerCase()));
  const keep = t => names.has((t.client || '').trim().toLowerCase());
  tasks         = all.filter(keep);
  archivedTasks = all.filter(t => !keep(t));
}

function renderCompletedTasks() {
  const byClient = {};
  archivedTasks.forEach(t => { const c = (t.client || '—').trim(); (byClient[c] = byClient[c] || []).push(t); });
  const names = Object.keys(byClient).sort();
  document.getElementById('completed-body').innerHTML = names.map(c => `
    <div class="card" style="padding:0;margin-bottom:16px;">
      <div class="card-header">
        <span class="card-title">${c}</span>
        <span class="pill pill-neutral">${byClient[c].length} task${byClient[c].length > 1 ? 's' : ''}</span>
      </div>
      <div style="overflow-x:auto;">
        <table>
          <thead><tr><th>Task</th><th>Type</th><th>Owner</th><th>Status</th><th>Created</th></tr></thead>
          <tbody>${byClient[c]
            .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
            .map(t => `<tr>
              <td style="font-weight:600;">${t.name}</td>
              <td>${t.type || '—'}</td>
              <td>${avBadge(t.owner)}</td>
              <td>${statusPill(t.status || 'Active')}</td>
              <td>${fmt(t.created_at)}</td>
            </tr>`).join('')}</tbody>
        </table>
      </div>
    </div>`).join('') || '<div class="card"><div class="card-body"><div class="empty-state">No completed tasks yet. When you remove a client from the Clients page, their tasks appear here.</div></div></div>';
}

// The only place clients are added. Task forms pick from this list.
function renderClients() {
  document.getElementById('cl-add').style.display = isManager() ? 'flex' : 'none';
  document.getElementById('clients-body').innerHTML = clients.map(c => {
    const videos     = clientVideos(c);
    const openShoots = clientShoots(c).filter(isOpenShoot).length;
    // One chip per step that has something for this client. Click it to go there.
    const chip = (n, label, page) => !n ? '' : canOpen(page)
      ? `<button class="chip" onclick="nav('${page}')">${label} <b>${n}</b></button>` : `<span class="chip">${label} <b>${n}</b></span>`;
    const at = stage => videos.filter(t => videoStage(t) === stage).length;
    const scripts = tasks.filter(t => isScript(t) && sameName(t.client, c.name) && !['', 'Script Approved'].includes(videoStage(t))).length;
    const chips = chip(scripts, '✍️ Script', 'kanban') + chip(openShoots, '📷 Shoot', 'shoot-cal')
      + chip(at('To Assign'), '🎬 To assign', 'reel-pool')
      + chip(videos.filter(isInEditing).length, '✂️ Editing', 'all-tasks')
      + chip(at('Shanjeev Approval'), '✅ Shanjeev', 'founder-approval')
      + chip(at('Client Approval'), '🤝 Client', 'uploads')
      + chip(at('Posting Schedule'), '📅 To post', 'post-cal');
    const published = at('Published');
    return `<div class="alert-row" style="align-items:center;flex-wrap:wrap;">
      <div style="flex:1;min-width:220px;">
        <div style="font-size:14px;font-weight:600;">${esc(c.name)}</div>
        <div class="btn-row" style="gap:6px;margin-top:6px;">${chips || '<span style="font-size:12px;color:var(--muted);">Nothing in progress — schedule the next shoot</span>'}</div>
        ${published ? `<div style="font-size:11px;color:var(--muted);margin-top:5px;">${published} published</div>` : ''}
      </div>
      ${isManager() ? `<button class="btn btn-sm ${chips ? '' : 'btn-primary'}" onclick="openAddShoot('${c.id}')">📷 Schedule Shoot</button>
      <button class="btn btn-sm" onclick="openClientAudit('${c.id}')">📊 Audit</button>
      <button class="btn btn-sm btn-danger" onclick="deleteClient('${c.id}')">✕</button>` : ''}
    </div>`;
  }).join('') || '<div class="empty-state">No clients yet. Add your first one above.</div>';
}

async function addClient() {
  const input = document.getElementById('cl-name');
  const name = input.value.trim();
  if (!name) { toast('Enter a client name.'); return; }
  if (clients.some(c => c.name.toLowerCase() === name.toLowerCase())) { toast('That client already exists.'); return; }
  const saved = await dbInsert('clients', { name });
  if (!saved) return;
  clients.push(saved);
  clients.sort((a, b) => a.name.localeCompare(b.name));
  input.value = '';
  splitTasksByClient();
  populateTeamDropdowns();
  renderClients();
  openAddShoot(saved.id); // next step: schedule the shoot
}

async function deleteClient(id) {
  const c = clients.find(x => x.id === id);
  if (!c || !confirm(`Remove ${c.name} from the client list?\n\nTheir tasks will move to the Completed Tasks page.`)) return;
  if (!(await dbDelete('clients', id))) return;
  clients = clients.filter(x => x.id !== id);
  splitTasksByClient();
  populateTeamDropdowns();
  renderClients();
}

// ---- 8d. CLIENT AUDIT (weekly followers, reel views, monthly report) ----

// Today's date in local (India) time as YYYY-MM-DD
function localDateStr(d = new Date()) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function fmtNum(n) { return Number(n || 0).toLocaleString('en-IN'); }

// ---- Attendance helpers ----
// Attendance = the time someone first submits their morning plan. After 10:45 AM = late.
const ATTENDANCE_LATE_AFTER = 10 * 60 + 45; // minutes past midnight
function fmtTime(ts) { return ts ? new Date(ts).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }) : '—'; }
function isLateCheckIn(ts) { if (!ts) return false; const d = new Date(ts); return d.getHours() * 60 + d.getMinutes() > ATTENDANCE_LATE_AFTER; }
// Task update deadlines: before-lunch tasks by 2:30 PM, after-lunch tasks by 6:00 PM
const BEFORE_LUNCH_DUE = 14 * 60 + 30;
const AFTER_LUNCH_DUE  = 18 * 60;
function minutesNow() { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
// A section is "missing" if it has tasks and any of them has no status yet, and its deadline has passed
function overdueUpdates(rec) {
  const pending = list => (list || []).some(t => !t.status);
  const out = { before: false, after: false };
  if (!rec || !rec.morning_done || rec.is_shoot_day) return out;
  out.before = minutesNow() > BEFORE_LUNCH_DUE && pending(rec.before_lunch);
  out.after  = minutesNow() > AFTER_LUNCH_DUE  && pending(rec.after_lunch);
  return out;
}

// Saves the time a section (before/after lunch) first had every task updated
function sectionDoneStamps(rec, before, after) {
  const now = new Date().toISOString();
  const out = {};
  if (!rec.before_lunch_done_at && before.length && before.every(t => t.status)) out.before_lunch_done_at = now;
  if (!rec.after_lunch_done_at  && after.length  && after.every(t => t.status))  out.after_lunch_done_at  = now;
  return out;
}

function checkInPill(ts) {
  if (!ts) return '';
  return isLateCheckIn(ts)
    ? `<span class="pill pill-danger">⏰ Late · ${fmtTime(ts)}</span>`
    : `<span class="pill pill-success">🕘 ${fmtTime(ts)}</span>`;
}
function changeTag(n) {
  if (n === null || n === undefined) return '<span style="color:var(--muted);">—</span>';
  const col = n > 0 ? 'var(--success)' : n < 0 ? 'var(--danger)' : 'var(--muted)';
  return `<span style="color:${col};font-weight:600;">${n > 0 ? '+' : ''}${fmtNum(n)}</span>`;
}

function openClientAudit(clientId) {
  const c = clients.find(x => x.id === clientId);
  if (!c) return;
  auditClient = c.name;
  nav('client-audit', null);
}

function renderClientAudit() {
  // Client picker
  const sel = document.getElementById('ca-client');
  if (!auditClient && clients.length) auditClient = clients[0].name;
  sel.innerHTML = clients.map(c => `<option value="${c.name}" ${c.name === auditClient ? 'selected' : ''}>${c.name}</option>`).join('');
  const monthEl = document.getElementById('ca-month');
  if (!monthEl.value) monthEl.value = localDateStr().slice(0, 7);
  ['ca-f-date', 'ca-r-date'].forEach(id => { const el = document.getElementById(id); if (!el.value) el.value = localDateStr(); });

  if (!auditClient) {
    document.getElementById('ca-weekly').innerHTML = '<div class="empty-state">Add a client on the Clients page first.</div>';
    document.getElementById('ca-reels').innerHTML = '';
    document.getElementById('ca-report').innerHTML = '';
    return;
  }

  const todayStr = localDateStr();
  const weekAgo  = localDateStr(new Date(Date.now() - 7 * 86400000));
  const fol   = clientFollowers.filter(f => f.client_name === auditClient).sort((a, b) => a.week_date.localeCompare(b.week_date));
  const reels = clientReels.filter(r => r.client_name === auditClient);

  // ---- Weekly audit ----
  const last = fol[fol.length - 1];
  const prev = fol[fol.length - 2];
  const due  = !last || last.week_date <= weekAgo;
  const weekReels = reels.filter(r => r.posted_date > weekAgo && r.posted_date <= todayStr);
  const weekViews = weekReels.reduce((s, r) => s + Number(r.views || 0), 0);

  document.getElementById('ca-weekly').innerHTML = `
    ${due ? '<div class="alert-row" style="background:#fef3c7;border-radius:8px;margin-bottom:12px;"><div class="adot adot-yellow"></div><div style="font-size:13px;font-weight:600;">Weekly update due — enter this week\'s follower count below.</div></div>' : ''}
    <div class="metric-grid" style="margin-bottom:14px;">
      <div class="mcard purple"><div class="mcard-label">Followers now</div><div class="mcard-val">${last ? fmtNum(last.followers) : '—'}</div><div class="mcard-sub">${last ? 'as of ' + fmt(last.week_date) : 'no entries yet'}</div></div>
      <div class="mcard success"><div class="mcard-label">Change vs last week</div><div class="mcard-val">${last && prev ? changeTag(last.followers - prev.followers) : '—'}</div></div>
      <div class="mcard info"><div class="mcard-label">Reels — last 7 days</div><div class="mcard-val">${weekReels.length}</div><div class="mcard-sub">${fmtNum(weekViews)} views</div></div>
    </div>
    <div style="overflow-x:auto;">
      <table>
        <thead><tr><th>Week of</th><th>Followers</th><th>Change</th><th></th></tr></thead>
        <tbody>${fol.slice().reverse().map((f, i, arr) => `<tr>
          <td>${fmt(f.week_date)}</td>
          <td style="font-weight:600;">${fmtNum(f.followers)}</td>
          <td>${arr[i + 1] ? changeTag(f.followers - arr[i + 1].followers) : '—'}</td>
          <td><button class="btn btn-sm btn-danger" onclick="deleteFollowerEntry('${f.id}')">✕</button></td>
        </tr>`).join('') || '<tr><td colspan="4" class="empty-state">No follower counts yet.</td></tr>'}</tbody>
      </table>
    </div>`;

  // ---- Reels + views ----
  document.getElementById('ca-reels').innerHTML = `
    <div style="overflow-x:auto;">
      <table>
        <thead><tr><th>Posted</th><th>Reel</th><th>Views</th><th>Likes</th><th>Comments</th><th>Shares</th><th>Saves</th><th>Engagement</th><th>Updated</th><th></th></tr></thead>
        <tbody>${reels.map(r => `<tr>
          <td>${fmt(r.posted_date)}</td>
          <td style="font-weight:600;">${r.link ? `<a href="${r.link}" target="_blank" rel="noopener">${r.title || 'Reel'} ↗</a>` : (r.title || 'Reel')}</td>
          ${['views', 'likes', 'comments', 'shares', 'saves'].map(f => `<td><input type="number" min="0" value="${r[f] || 0}" onchange="updateReelField('${r.id}', '${f}', this.value)"
                style="width:${f === 'views' ? 100 : 70}px;font-size:12px;padding:4px 8px;border-radius:6px;border:1px solid var(--border);"></td>`).join('')}
          <td style="font-weight:600;">${fmtNum(reelEngagement(r))}<div style="font-size:10px;color:var(--muted);">${engagementRate(r)}</div></td>
          <td style="font-size:12px;color:${r.views_updated_at && r.views_updated_at.slice(0, 10) > weekAgo ? 'var(--muted)' : 'var(--danger)'};">${r.views_updated_at ? fmt(r.views_updated_at) : 'never'}</td>
          <td><button class="btn btn-sm btn-danger" onclick="deleteReel('${r.id}')">✕</button></td>
        </tr>`).join('') || '<tr><td colspan="10" class="empty-state">No reels added yet.</td></tr>'}</tbody>
      </table>
    </div>`;

  renderClientMonthlyReport();
}

function renderClientMonthlyReport() {
  const month = document.getElementById('ca-month').value;
  if (!auditClient || !month) return;
  const fol   = clientFollowers.filter(f => f.client_name === auditClient).sort((a, b) => a.week_date.localeCompare(b.week_date));
  const before = fol.filter(f => f.week_date < month + '-01');
  const inMonth = fol.filter(f => f.week_date.startsWith(month));
  const start = before.length ? before[before.length - 1] : inMonth[0];
  const end   = inMonth[inMonth.length - 1];
  const gain  = start && end && start !== end ? end.followers - start.followers : null;

  const reels = clientReels.filter(r => r.client_name === auditClient && (r.posted_date || '').startsWith(month))
    .sort((a, b) => Number(b.views || 0) - Number(a.views || 0));
  const totalViews = reels.reduce((s, r) => s + Number(r.views || 0), 0);
  const avgViews   = reels.length ? Math.round(totalViews / reels.length) : 0;
  const totalEng   = reels.reduce((s, r) => s + reelEngagement(r), 0);
  const engRate    = totalViews ? (totalEng / totalViews * 100).toFixed(1) + '%' : '—';
  const [y, m] = month.split('-').map(Number);
  const monthLabel = new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

  document.getElementById('ca-report').innerHTML = `
    <div style="font-size:15px;font-weight:700;margin-bottom:12px;">${auditClient} — ${monthLabel}</div>
    <div class="metric-grid" style="margin-bottom:14px;">
      <div class="mcard purple"><div class="mcard-label">Followers at end</div><div class="mcard-val">${end ? fmtNum(end.followers) : '—'}</div></div>
      <div class="mcard success"><div class="mcard-label">Followers gained</div><div class="mcard-val">${gain !== null ? changeTag(gain) : '—'}</div><div class="mcard-sub">${start && end && start !== end ? fmtNum(start.followers) + ' → ' + fmtNum(end.followers) : 'need 2+ weekly entries'}</div></div>
      <div class="mcard info"><div class="mcard-label">Reels posted</div><div class="mcard-val">${reels.length}</div></div>
      <div class="mcard warning"><div class="mcard-label">Total views</div><div class="mcard-val">${fmtNum(totalViews)}</div><div class="mcard-sub">avg ${fmtNum(avgViews)} per reel</div></div>
      <div class="mcard success"><div class="mcard-label">Total engagement</div><div class="mcard-val">${fmtNum(totalEng)}</div><div class="mcard-sub">${engRate} engagement rate</div></div>
    </div>
    <div style="font-size:13px;font-weight:600;margin-bottom:6px;">Reels this month (most viewed first)</div>
    <div style="overflow-x:auto;">
      <table>
        <thead><tr><th>#</th><th>Reel</th><th>Posted</th><th>Views</th><th>Likes</th><th>Comments</th><th>Shares</th><th>Saves</th><th>Eng. Rate</th></tr></thead>
        <tbody>${reels.map((r, i) => `<tr>
          <td>${i === 0 ? '🏆' : i + 1}</td><td style="font-weight:600;">${r.title || 'Reel'}</td><td>${fmt(r.posted_date)}</td><td>${fmtNum(r.views)}</td>
          <td>${fmtNum(r.likes)}</td><td>${fmtNum(r.comments)}</td><td>${fmtNum(r.shares)}</td><td>${fmtNum(r.saves)}</td><td>${engagementRate(r).replace(' rate', '') || '—'}</td>
        </tr>`).join('') || '<tr><td colspan="9" class="empty-state">No reels posted this month.</td></tr>'}</tbody>
      </table>
    </div>`;
}

function changeAuditClient(name) { auditClient = name; renderClientAudit(); }

function printClientReport() {
  const w = window.open('', '_blank');
  w.document.write(`<html><head><title>${auditClient} — Monthly Report</title><link rel="stylesheet" href="${location.origin}/styles.css">
    <style>body{padding:24px;background:#fff;}</style></head><body>${document.getElementById('ca-report').innerHTML}</body></html>`);
  w.document.close();
  setTimeout(() => w.print(), 400);
}

async function addFollowerEntry() {
  const week_date = document.getElementById('ca-f-date').value;
  const followers = document.getElementById('ca-f-count').value;
  if (!week_date || followers === '') { toast('Enter the date and follower count.'); return; }
  const saved = await dbInsert('client_followers', { client_name: auditClient, week_date, followers: Number(followers) });
  if (!saved) return;
  clientFollowers.push(saved);
  document.getElementById('ca-f-count').value = '';
  renderClientAudit();
}

async function deleteFollowerEntry(id) {
  if (!confirm('Delete this follower entry?')) return;
  if (!(await dbDelete('client_followers', id))) return;
  clientFollowers = clientFollowers.filter(f => f.id !== id);
  renderClientAudit();
}

async function addReel() {
  const title       = document.getElementById('ca-r-title').value.trim();
  const link        = document.getElementById('ca-r-link').value.trim();
  const posted_date = document.getElementById('ca-r-date').value;
  const views       = document.getElementById('ca-r-views').value;
  if (!title || !posted_date) { toast('Enter the reel name and posted date.'); return; }
  const saved = await dbInsert('client_reels', {
    client_name: auditClient, title, link: link || null, posted_date,
    views: Number(views || 0), views_updated_at: new Date().toISOString(),
  });
  if (!saved) return;
  clientReels.unshift(saved);
  clientReels.sort((a, b) => (b.posted_date || '').localeCompare(a.posted_date || ''));
  ['ca-r-title', 'ca-r-link', 'ca-r-views'].forEach(id => document.getElementById(id).value = '');
  renderClientAudit();
}

// Engagement = likes + comments + shares + saves; rate = engagement ÷ views
function reelEngagement(r) { return ['likes', 'comments', 'shares', 'saves'].reduce((s, f) => s + Number(r[f] || 0), 0); }
function engagementRate(r) { return Number(r.views) ? (reelEngagement(r) / Number(r.views) * 100).toFixed(1) + '% rate' : ''; }

async function updateReelField(id, field, value) {
  const updates = { [field]: Number(value || 0), views_updated_at: new Date().toISOString() };
  if (!(await dbUpdate('client_reels', id, updates))) return;
  clientReels = clientReels.map(r => r.id === id ? { ...r, ...updates } : r);
  toast('Saved.');
  renderClientAudit();
}

async function deleteReel(id) {
  if (!confirm('Delete this reel?')) return;
  if (!(await dbDelete('client_reels', id))) return;
  clientReels = clientReels.filter(r => r.id !== id);
  renderClientAudit();
}

// ---- 9. TEAM ----
function renderTeam() {
  const members = teamProfiles.filter(p => p.role !== 'owner').map(p => p.name);
  if (!members.length) {
    document.getElementById('person-grid').innerHTML = '<div class="empty-state">No team members yet.</div>';
    document.getElementById('team-monthly-summary').innerHTML = '';
    document.getElementById('team-daily-output').innerHTML = '';
    return;
  }

  // ---- Monthly Summary ----
  const now      = new Date();
  const monthPfx = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
  const todayStr = now.toISOString().split('T')[0];
  const monthLabel = now.toLocaleDateString('en-IN', { month: 'long' });

  const teamMonthExp = tasks.filter(t => t.status === 'Exported' && expDate(t).startsWith(monthPfx)).length
    + posts.filter(p => p.caption_status === 'Exported' && expDate(p).startsWith(monthPfx)).length;
  const teamMonthCap = tasks.filter(t => (t.status === 'Sent for Caption' || t.status === 'Exported') && expDate(t).startsWith(monthPfx)).length;

  document.getElementById('team-monthly-summary').innerHTML = `
    <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:16px;align-items:stretch;">
      <div class="mcard success" style="min-width:130px;">
        <div class="mcard-label">Team Exported (${monthLabel})</div>
        <div class="mcard-val">${teamMonthExp}</div>
        <div class="mcard-sub">${teamMonthCap} sent for caption</div>
      </div>
      ${members.map(m => {
        const mLow = m.trim().toLowerCase();
        const exp  = tasks.filter(t => t.owner?.trim().toLowerCase() === mLow && t.status === 'Exported' && expDate(t).startsWith(monthPfx)).length
                   + posts.filter(p => p.assigned_editor?.trim().toLowerCase() === mLow && p.caption_status === 'Exported' && expDate(p).startsWith(monthPfx)).length;
        const cap  = tasks.filter(t => t.owner?.trim().toLowerCase() === mLow && (t.status === 'Sent for Caption' || t.status === 'Exported') && expDate(t).startsWith(monthPfx)).length;
        return `<div class="mcard info" style="min-width:130px;">
          <div class="mcard-label">${memberEmoji(m)} ${m}</div>
          <div class="mcard-val">${exp}</div>
          <div class="mcard-sub">${cap ? `${cap} for caption` : 'exported this month'}</div>
        </div>`;
      }).join('')}
    </div>`;

  // ---- Daily Output ----
  document.getElementById('team-daily-output').innerHTML = `
    <div class="card" style="margin-bottom:16px;">
      <div class="card-header"><span class="card-title">📊 Daily Output — Today</span></div>
      <div class="card-body" style="padding:0;">
        <table style="width:100%;border-collapse:collapse;">
          <thead><tr>
            <th style="text-align:left;padding:10px 14px;font-size:12px;color:var(--muted);font-weight:600;border-bottom:1px solid var(--border);">Editor</th>
            <th style="text-align:center;padding:10px 14px;font-size:12px;color:var(--muted);font-weight:600;border-bottom:1px solid var(--border);">Exported Today</th>
            <th style="text-align:center;padding:10px 14px;font-size:12px;color:var(--muted);font-weight:600;border-bottom:1px solid var(--border);">Sent for Caption</th>
            <th style="text-align:center;padding:10px 14px;font-size:12px;color:var(--muted);font-weight:600;border-bottom:1px solid var(--border);">Active</th>
          </tr></thead>
          <tbody>
            ${members.map(m => {
              const mLow     = m.trim().toLowerCase();
              const expToday = tasks.filter(t => t.owner?.trim().toLowerCase() === mLow && t.status === 'Exported' && expDate(t).startsWith(todayStr)).length
                             + posts.filter(p => p.assigned_editor?.trim().toLowerCase() === mLow && p.caption_status === 'Exported' && expDate(p).startsWith(todayStr)).length;
              const capToday = tasks.filter(t => t.owner?.trim().toLowerCase() === mLow && t.status === 'Sent for Caption' && expDate(t).startsWith(todayStr)).length
                             + posts.filter(p => p.assigned_editor?.trim().toLowerCase() === mLow && p.caption_status === 'Sent for Caption' && expDate(p).startsWith(todayStr)).length;
              const active   = tasks.filter(t => t.owner?.trim().toLowerCase() === mLow && t.status !== 'Exported' && !t.done).length
                             + posts.filter(p => p.assigned_editor?.trim().toLowerCase() === mLow && captionToStatus(p.caption_status) !== 'Exported').length;
              return `<tr style="border-top:1px solid var(--border);">
                <td style="padding:10px 14px;">${avBadge(m)}</td>
                <td style="text-align:center;padding:10px 14px;font-size:16px;font-weight:700;color:${expToday ? '#10b981' : 'var(--muted)'};">${expToday}</td>
                <td style="text-align:center;padding:10px 14px;font-size:16px;font-weight:700;color:${capToday ? 'var(--warning)' : 'var(--muted)'};">${capToday}</td>
                <td style="text-align:center;padding:10px 14px;font-size:16px;font-weight:700;">${active}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>`;

  document.getElementById('person-grid').innerHTML = members.map(m => {
    const mLow     = m.trim().toLowerCase();
    const mt       = tasks.filter(t => t.owner && t.owner.trim().toLowerCase() === mLow && t.status !== 'Exported' && !t.done);
    const mp       = posts.filter(p => p.assigned_editor && p.assigned_editor.trim().toLowerCase() === mLow && captionToStatus(p.caption_status) !== 'Exported');
    const active   = mt.length + mp.length;
    const ov       = mt.filter(t => daysDiff(t.deadline) < 0).length
                   + mp.filter(p => daysDiff(p.date) < 0).length;
    // Exported count — this month only
    const done     = tasks.filter(t => t.owner && t.owner.trim().toLowerCase() === mLow && (t.done || t.status === 'Exported') && expDate(t).startsWith(monthPfx)).length
                   + posts.filter(p => p.assigned_editor && p.assigned_editor.trim().toLowerCase() === mLow && captionToStatus(p.caption_status) === 'Exported' && expDate(p).startsWith(monthPfx)).length;
    const caption  = mt.filter(t => t.status === 'Sent for Caption').length
                   + mp.filter(p => captionToStatus(p.caption_status) === 'Sent for Caption').length;
    return `<div class="person-card" onclick="showTeamDetail('${m}')">
      <div class="person-header">
        <div class="person-avatar" style="background:${memberBg(m)};color:${memberFg(m)};">${memberEmoji(m)}</div>
        <div><div class="person-name">${m}</div><div class="person-role">${ROLES[m] || (teamProfiles.find(p => p.name === m)?.role || '')}</div></div>
      </div>
      <div class="person-stats">
        <div class="pstat"><div class="pstat-val">${active}</div><div class="pstat-label">Active</div></div>
        <div class="pstat"><div class="pstat-val" style="${ov ? 'color:var(--danger)' : ''}">${ov}</div><div class="pstat-label">Overdue</div></div>
        <div class="pstat"><div class="pstat-val" style="color:var(--success);">${done}</div><div class="pstat-label">Exported (${monthLabel})</div></div>
        <div class="pstat"><div class="pstat-val" style="${caption ? 'color:var(--warning)' : ''}">${caption}</div><div class="pstat-label">For Caption</div></div>
      </div></div>`;
  }).join('');
}

function showTeamDetail(m) {
  const card = document.getElementById('team-detail-card');
  card.style.display = 'block';
  const now      = new Date();
  const monthPfx = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
  const monthLabel = now.toLocaleDateString('en-IN', { month: 'long' });
  document.getElementById('team-detail-name').textContent = `${memberEmoji(m)} ${m} — ${monthLabel}`;

  // This month only: unfinished work + work exported this month (older exported work is hidden)
  const thisMonth = item => item.status === 'Exported' || item.done ? expDate(item).startsWith(monthPfx) : true;
  const mLow = m.trim().toLowerCase();
  const taskRows = tasks.filter(t => t.owner && t.owner.trim().toLowerCase() === mLow && thisMonth(t)).map(t =>
    `<tr>
      <td style="font-weight:600;">${t.client}</td>
      <td>${t.name}</td>
      <td>${statusPill(t.status || 'Active')}</td>
      <td>${t.status === 'Exported' ? '—' : ddPill(t.deadline)}</td>
      <td style="font-size:11px;color:var(--muted);">${t.next_step || ''}</td>
    </tr>`
  );
  const postRows = posts.filter(p => p.assigned_editor && p.assigned_editor.trim().toLowerCase() === mLow
      && thisMonth({ status: captionToStatus(p.caption_status), status_updated_at: p.status_updated_at, created_at: p.created_at })).map(p =>
    `<tr>
      <td style="font-weight:600;">${p.client}</td>
      <td>${(p.content_type || 'Post') + ' 📅'}</td>
      <td>${statusPill(captionToStatus(p.caption_status))}</td>
      <td>${p.caption_status === 'Exported' ? '—' : ddPill(p.date)}</td>
      <td style="font-size:11px;color:var(--muted);">${p.platform || ''}</td>
    </tr>`
  );
  const allRows = [...taskRows, ...postRows];

  document.getElementById('team-detail-body').innerHTML = allRows.join('') ||
    `<tr><td colspan="5" class="empty-state">No tasks this month.</td></tr>`;
  card.scrollIntoView({ behavior: 'smooth' });
}


// ---- 10. SHOOT CALENDAR ----
function buildCal(calType, month, events, dotKeyFn) {
  const yr = month.getFullYear(), mo = month.getMonth();
  document.getElementById(calType + '-cal-title').textContent = month.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const firstDay    = new Date(yr, mo, 1).getDay();
  const daysInMonth = new Date(yr, mo + 1, 0).getDate();
  let html = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d => `<div class="cal-dow">${d}</div>`).join('');
  for (let i = 0; i < firstDay; i++) html += `<div class="cal-day empty"></div>`;
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr   = `${yr}-${String(mo + 1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const dayEvents = events.filter(e => (e.date || '').startsWith(dateStr));
    const isToday   = new Date(yr, mo, d).toDateString() === TODAY.toDateString();
    html += `<div class="cal-day${isToday ? ' today' : ''}">
      <div class="cal-day-num">${d}</div>
      <div class="cal-dots">${dayEvents.map(e => `<span class="cal-dot ${dotKeyFn(e)}"></span>`).join('')}</div>
      ${dayEvents.map(e => `<div class="cal-events">${e.client}</div>`).join('')}
    </div>`;
  }
  document.getElementById(calType + '-cal-grid').innerHTML = html;
}

function renderShootCal() {
  buildCal('shoot', shootCalMonth, shoots, e => e.type === 'meeting' ? 'meeting' : 'shoot');
  const todayStr = localDateStr();
  const row = s => {
    const late = isOpenShoot(s) && s.date < todayStr;
    return `<div class="alert-row" style="align-items:center;flex-wrap:wrap;">
      <div class="adot ${late ? 'adot-red' : s.type === 'shoot' ? 'adot-purple' : 'adot-blue'}" style="margin-top:0;"></div>
      <div style="flex:1;min-width:200px;">
        <div style="font-size:13px;font-weight:600;">${esc(s.client)} — ${s.type === 'shoot' ? 'Shoot' : 'Meeting'} ${s.type === 'shoot' ? shootStatusPill(s) : ''}</div>
        <div style="font-size:12px;color:var(--muted);">${[fmt(s.date), esc(s.owner), esc(s.notes)].filter(Boolean).join(' · ')}${late ? ' · <strong style="color:var(--danger);">Shoot day has passed</strong>' : ''}</div>
      </div>
      ${s.type === 'shoot' ? shootStepButton(s) : ''}
      <button class="btn btn-sm" onclick="openEditShoot('${s.id}')">Edit</button>
      <button class="btn btn-sm btn-danger" onclick="deleteShoot('${s.id}')">✕</button>
    </div>`;
  };
  // Shoots that still need something come first. Finished ones are tucked away below.
  const sorted = [...shoots].sort((a, b) => new Date(a.date) - new Date(b.date));
  const isOpen = s => s.type === 'shoot' ? isOpenShoot(s) : s.date >= todayStr;
  const open = sorted.filter(isOpen), done = sorted.filter(s => !isOpen(s)).reverse();
  const doneIsOpen = document.querySelector('#shoot-list details')?.open;
  document.getElementById('shoot-list').innerHTML =
    (open.map(row).join('') || '<div class="empty-state">No upcoming shoots. Click "+ Add Shoot" to schedule one.</div>')
    + (done.length ? `<details class="fold" ${doneIsOpen ? 'open' : ''}><summary>Finished (${done.length})</summary>${done.map(row).join('')}</details>` : '');
}

function renderPostCal() {
  // Populate client filter dropdown
  const clientFilter = document.getElementById('post-cal-client-filter');
  if (clientFilter) {
    const clients = [...new Set([...posts, ...getUploadItems().filter(i => i.stage === 'Posting Schedule')].map(p => p.client))].sort();
    const current = clientFilter.value;
    clientFilter.innerHTML = '<option value="">All Clients</option>' +
      clients.map(c => `<option value="${c}" ${c === current ? 'selected' : ''}>${c}</option>`).join('');
  }

  const filterClient = clientFilter ? clientFilter.value : '';
  const filtered = filterClient ? posts.filter(p => p.client === filterClient) : posts;

  // Client-approved videos: list at the top + shown on the calendar once they have a date
  renderReadyToPost(filterClient);
  const videoDays = getUploadItems()
    .filter(i => i.table === 'tasks' && i.schedDate && ['Posting Schedule', 'Published'].includes(i.stage) && (!filterClient || i.client === filterClient))
    .map(i => ({ date: i.schedDate, client: `${i.stage === 'Published' ? '✓ ' : ''}${esc(i.client)} — ${esc(i.name)}` }));
  buildCal('post', postCalMonth, [...filtered, ...videoDays], () => 'post');
  document.getElementById('post-list').innerHTML = filtered.length
    ? filtered.sort((a, b) => new Date(a.date) - new Date(b.date)).map(p => `
        <div class="alert-row">
          <div class="adot adot-green"></div>
          <div style="flex:1;">
            <div style="font-size:13px;font-weight:600;">${p.client} — ${p.content_type || ''}</div>
            <div style="font-size:12px;color:var(--muted);">${fmt(p.date)} · ${p.platform || ''} · Caption:
              <span style="color:${p.caption_status === 'Approved' ? 'var(--success)' : p.caption_status === 'Pending' ? 'var(--danger)' : 'var(--warning)'};">${p.caption_status || ''}</span>
              · <span style="background:var(--p100);color:var(--p900);font-size:11px;padding:1px 7px;border-radius:20px;font-weight:600;">${p.assigned_editor || 'Unassigned'}</span>
            </div>
          </div>
          <button class="btn btn-sm btn-primary" style="font-size:11px;" onclick="openEditPost('${p.id}')">Edit</button>
          <button class="btn btn-sm btn-danger" onclick="deletePost('${p.id}')">✕</button>
        </div>`).join('')
    : '<div class="empty-state">No posts scheduled.</div>';
}

function prevMonth(t) {
  if (t === 'shoot') { shootCalMonth = new Date(shootCalMonth.getFullYear(), shootCalMonth.getMonth() - 1, 1); renderShootCal(); }
  else               { postCalMonth  = new Date(postCalMonth.getFullYear(),  postCalMonth.getMonth()  - 1, 1); renderPostCal(); }
}
function nextMonth(t) {
  if (t === 'shoot') { shootCalMonth = new Date(shootCalMonth.getFullYear(), shootCalMonth.getMonth() + 1, 1); renderShootCal(); }
  else               { postCalMonth  = new Date(postCalMonth.getFullYear(),  postCalMonth.getMonth()  + 1, 1); renderPostCal(); }
}

async function deleteShoot(id) { await dbDelete('shoots', id); shoots = shoots.filter(s => s.id !== id); updateStageBadges(); renderShootCal(); }
async function deletePost(id)  { await dbDelete('posts',  id); posts  = posts.filter(p  => p.id !== id); renderPostCal(); }


// ---- 12. PIPELINE ----

// Derive status from old boolean columns if content_status isn't set
function getContentStatus(p) {
  if (p.content_status) return p.content_status;
  if (p.scheduled) return 'Scheduled';
  if (p.caption)   return 'Caption Ready';
  if (p.approved)  return 'Approved';
  if (p.qc)        return 'QC Done';
  if (p.edit)      return 'Edit Done';
  if (p.shot)      return 'Shot Done';
  return 'Planned';
}

function contentStatusPill(s) {
  const map = {
    'Planned':          'pill-neutral',
    'Script Ready':     'pill-info',
    'Shot Pending':     'pill-warning',
    'Shot Done':        'pill-info',
    'Edit Pending':     'pill-warning',
    'Edit Done':        'pill-info',
    'QC Pending':       'pill-warning',
    'QC Done':          'pill-info',
    'Approval Pending': 'pill-warning',
    'Approved':         'pill-success',
    'Caption Ready':    'pill-info',
    'Scheduled':        'pill-success',
    'Posted':           'pill-success',
  };
  return `<span class="pill ${map[s] || 'pill-neutral'}">${s || 'Planned'}</span>`;
}

async function updateContentStatus(id, status) {
  const updates = { content_status: status };
  if (status === 'Posted') updates.posted_date = new Date().toISOString().split('T')[0];
  await dbUpdate('pipeline', id, updates);
  pipeline = pipeline.map(p => p.id === id ? { ...p, ...updates } : p);
  renderPipeline();
}

function showClientPipeline(client) {
  const items = pipeline.filter(p => p.client === client);
  document.getElementById('client-pipeline-name').textContent = client + ' — Content Pipeline';
  const rows = items.map(p => {
    const status = getContentStatus(p);
    return `<tr>
      <td style="font-weight:600;">${p.content_title || '—'}</td>
      <td>${contentStatusPill(status)}</td>
      <td>${p.platform || '—'}</td>
      <td>${fmt(p.planned_date)}</td>
      <td>${fmt(p.posted_date)}</td>
      <td>
        <select onchange="updateContentStatus('${p.id}', this.value)" style="font-size:11px;padding:3px 6px;border-radius:6px;border:1px solid var(--border);">
          ${CONTENT_STATUSES.map(s => `<option value="${s}" ${s === status ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
      </td>
      <td><button class="btn btn-sm btn-danger" onclick="deletePL('${p.id}')">✕</button></td>
    </tr>`;
  }).join('') || `<tr><td colspan="7" class="empty-state">No items for this client.</td></tr>`;
  document.getElementById('client-pipeline-body').innerHTML = `
    <div style="overflow-x:auto;">
      <table>
        <thead><tr><th>Content</th><th>Status</th><th>Platform</th><th>Planned</th><th>Posted</th><th>Update</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
  document.getElementById('pipeline-client-detail').style.display = 'block';
  document.getElementById('pipeline-client-detail').scrollIntoView({ behavior: 'smooth' });
}

function plMonthPrev() {
  const [y, m] = pipelineMonth.split('-').map(Number);
  pipelineMonth = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  renderPipeline();
}
function plMonthNext() {
  const [y, m] = pipelineMonth.split('-').map(Number);
  pipelineMonth = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
  renderPipeline();
}

function renderPipeline() {
  const todayStr = new Date().toISOString().split('T')[0];

  // Month label
  const [my, mm] = pipelineMonth.split('-').map(Number);
  const monthLabel = new Date(Date.UTC(my, mm - 1, 1)).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const mlEl = document.getElementById('pl-month-label');
  if (mlEl) mlEl.textContent = monthLabel;

  // Client filter
  const clientFilter = document.getElementById('pl-filter-client');
  if (clientFilter) {
    // Only clients that have posts in the month being viewed
    const clients = [...new Set(pipeline.filter(p => (p.planned_date || '').startsWith(pipelineMonth)).map(p => p.client))].sort();
    const cur = clientFilter.value;
    clientFilter.innerHTML = '<option value="">All Clients</option>' +
      clients.map(c => `<option value="${c}" ${c === cur ? 'selected' : ''}>${c}</option>`).join('');
  }
  const filterClient = clientFilter ? clientFilter.value : '';

  // Filter to month + client
  let items = pipeline.filter(p => (p.planned_date || '').startsWith(pipelineMonth));
  if (filterClient) items = items.filter(p => p.client === filterClient);

  const isReel = p => /reel|short/i.test(p.content_title || '') || /reel|short/i.test(p.platform || '') || /reel|short/i.test(p.content_type || '');

  // Split today vs rest
  const todayItems = items.filter(p => p.planned_date === todayStr)
    .sort((a, b) => (isReel(b) ? 1 : 0) - (isReel(a) ? 1 : 0) || (a.client || '').localeCompare(b.client || ''));

  const restItems = items.filter(p => p.planned_date !== todayStr)
    .sort((a, b) => {
      if (!a.is_posted && b.is_posted) return -1;
      if (a.is_posted && !b.is_posted) return 1;
      return (a.planned_date || '').localeCompare(b.planned_date || '');
    });

  const toggleBtn = (p, field, label, icon, col) => {
    const on = !!p[field];
    return `<button onclick="togglePipelineFlag('${p.id}','${field}')"
      style="padding:5px 11px;border-radius:20px;border:1.5px solid ${on ? col : 'var(--border)'};
      background:${on ? col : 'transparent'};color:${on ? '#fff' : 'var(--muted)'};
      font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap;transition:all 0.15s;">
      ${icon} ${label}</button>`;
  };

  const renderRow = (p, isToday) => {
    const isPast = p.planned_date && p.planned_date < todayStr && !p.is_posted;
    const dateLabel = p.planned_date
      ? new Date(p.planned_date + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
      : '—';
    const dateBg   = isToday ? '#ede9fe' : isPast ? '#fef2f2' : '#f9fafb';
    const dateTxt  = isToday ? 'var(--p700)' : isPast ? 'var(--danger)' : 'var(--muted)';
    const rowBg    = isToday ? '#faf8ff' : p.is_posted ? '#f0fdf4' : 'transparent';

    return `<div style="display:flex;align-items:center;gap:12px;padding:11px 16px;border-bottom:1px solid var(--border);background:${rowBg};flex-wrap:wrap;">
      <div style="flex-shrink:0;width:52px;text-align:center;padding:4px 6px;border-radius:8px;background:${dateBg};">
        <div style="font-size:11px;font-weight:700;color:${dateTxt};">${isToday ? 'TODAY' : dateLabel}</div>
        ${isReel(p) ? '<div style="font-size:9px;background:#ede9fe;color:var(--p700);padding:1px 5px;border-radius:10px;margin-top:2px;font-weight:700;">REEL</div>' : ''}
      </div>
      <div style="flex:1;min-width:100px;">
        <div style="font-size:13px;font-weight:600;">${p.client}</div>
        <div style="font-size:11px;color:var(--muted);">${p.content_title || '—'} · ${p.platform || '—'}</div>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        ${toggleBtn(p, 'is_exported',    'Exported',   '🎬', '#10b981')}
        ${toggleBtn(p, 'client_approved','Client OK',  '✅', '#7c3aed')}
        ${toggleBtn(p, 'is_posted',      'Posted',     '📤', '#2563eb')}
      </div>
      ${currentProfile?.role === 'owner'
        ? `<button onclick="deletePL('${p.id}')" style="color:var(--muted);background:none;border:none;cursor:pointer;font-size:18px;line-height:1;padding:0 2px;">×</button>`
        : ''}
    </div>`;
  };

  let html = '';

  if (todayItems.length) {
    const todayHeading = new Date(todayStr + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
    html += `<div class="card" style="margin-bottom:16px;border:2px solid var(--p300);">
      <div class="card-header" style="background:var(--p50);">
        <span class="card-title" style="color:var(--p700);">📅 Today — ${todayHeading}</span>
        <span class="pill pill-neutral">${todayItems.length} post${todayItems.length > 1 ? 's' : ''}</span>
      </div>
      ${todayItems.map(p => renderRow(p, true)).join('')}
    </div>`;
  }

  if (restItems.length) {
    html += `<div class="card" style="padding:0;">
      <div class="card-header">
        <span class="card-title">📆 ${monthLabel}</span>
        <span class="pill pill-neutral">${restItems.length} post${restItems.length > 1 ? 's' : ''}</span>
      </div>
      ${restItems.map(p => renderRow(p, false)).join('')}
    </div>`;
  }

  if (!html) {
    html = `<div class="card"><div class="card-body"><div class="empty-state">No content scheduled for ${monthLabel}.</div></div></div>`;
  }

  document.getElementById('pipeline-body').innerHTML = html;
}

async function togglePipelineFlag(id, field) {
  const item = pipeline.find(p => p.id === id);
  if (!item) return;
  // Reels that came from a shoot update here by themselves
  if (item.task_id && tasks.some(t => t.id === item.task_id && t.shoot_id)) { toast('This updates automatically from the Post Calendar.'); return; }
  const newVal = !item[field];
  const updates = { [field]: newVal };
  if (field === 'is_posted') updates.posted_date = newVal ? new Date().toISOString().split('T')[0] : null;
  await dbUpdate('pipeline', id, updates);
  pipeline = pipeline.map(p => p.id === id ? { ...p, ...updates } : p);
  renderPipeline();
}

async function deletePL(id) { await dbDelete('pipeline', id); pipeline = pipeline.filter(p => p.id !== id); renderPipeline(); }


// ---- 13. PAYMENTS ----
function updatePayNotif() {
  const n = payments.filter(p => p.status === 'Pending' || p.status === 'Partially Paid').length;
  document.getElementById('pay-notif').style.display = n ? 'inline-block' : 'none';
}

function renderPayments() {
  const pending  = payments.filter(p => p.status === 'Pending' || p.status === 'Partially Paid');
  const advances = payments.filter(p => p.status === 'Advance Received');
  const totalPending   = pending.reduce((s, p) => s + Math.max(0, Number(p.amount) - parseAdvance(p)), 0);
  const totalAdvances  = payments.reduce((s, p) => s + parseAdvance(p), 0);
  const totalCollected = payments.filter(p => p.status === 'Paid').reduce((s, p) => s + Number(p.amount), 0);

  document.getElementById('pay-metrics').innerHTML = `
    <div class="mcard danger"><div class="mcard-label">Pending (Balance Due)</div><div class="mcard-val">${fmtMoney(totalPending)}</div><div class="mcard-sub">${pending.length} clients</div></div>
    <div class="mcard info"><div class="mcard-label">Advances Received</div><div class="mcard-val">${fmtMoney(totalAdvances)}</div><div class="mcard-sub">${advances.length + pending.filter(p => p.advance > 0).length} payments</div></div>
    <div class="mcard success"><div class="mcard-label">Total Collected</div><div class="mcard-val">${fmtMoney(totalCollected)}</div></div>
    <div class="mcard purple"><div class="mcard-label">Total Invoiced</div><div class="mcard-val">${fmtMoney(payments.reduce((s, p) => s + Number(p.amount), 0))}</div></div>`;

  const payBadge = s => {
    const m = { 'Paid':'pay-paid', 'Partially Paid':'pay-partial', 'Pending':'pay-pending', 'Advance Received':'pay-advance' };
    return `<span class="pay-badge ${m[s] || 'pay-pending'}">${s}</span>`;
  };

  document.getElementById('pay-pending-list').innerHTML = pending.length
    ? pending.map(p => {
        const adv = parseAdvance(p);
        const bal = Math.max(0, Number(p.amount) - adv);
        return `
        <div class="alert-row"><div class="adot adot-red"></div>
        <div style="flex:1;"><div style="font-size:13px;font-weight:600;">${p.client}</div>
        <div style="font-size:12px;color:var(--muted);">${p.project || ''} · Due ${fmt(p.due_date)}</div>
        <div style="font-size:12px;margin-top:2px;">
          Total: ${fmtMoney(p.amount)}${adv ? ` · Advance: <span style="color:var(--success);">${fmtMoney(adv)}</span> · Balance: <span style="color:var(--danger);font-weight:600;">${fmtMoney(bal)}</span>` : ''}
          · ${payBadge(p.status)}
        </div></div></div>`;
      }).join('')
    : '<div class="empty-state">No pending payments 🎉</div>';

  document.getElementById('pay-advance-list').innerHTML = advances.length
    ? advances.map(p => `
        <div class="alert-row"><div class="adot adot-blue"></div>
        <div style="flex:1;"><div style="font-size:13px;font-weight:600;">${p.client}</div>
        <div style="font-size:12px;color:var(--muted);">${p.project || ''}</div>
        <div style="font-size:12px;">${fmtMoney(p.amount)} advance received</div></div></div>`).join('')
    : '<div class="empty-state">No advance records.</div>';

  document.getElementById('pay-body').innerHTML = payments.map(p => {
    const adv       = parseAdvance(p);
    const remaining = Math.max(0, Number(p.amount) - adv);
    return `<tr>
    <td style="font-weight:600;">${p.client}</td>
    <td style="font-weight:700;color:var(--p700);">${fmtMoney(p.amount)}</td>
    <td style="color:var(--success);font-weight:600;">${adv ? fmtMoney(adv) : '—'}</td>
    <td style="color:${adv && remaining > 0 ? 'var(--danger)' : 'var(--muted)'};font-weight:${adv && remaining > 0 ? '600' : '400'};">${adv ? fmtMoney(remaining) : '—'}</td>
    <td><span style="font-size:11px;color:var(--muted);">${p.type || ''}</span></td>
    <td>${payBadge(p.status)}</td>
    <td>${fmt(p.due_date)}</td>
    <td style="font-size:12px;color:var(--muted);">${parseNotes(p)}</td>
    <td><button class="btn btn-sm btn-danger" onclick="deletePayment('${p.id}')">✕</button></td>
  </tr>`;
  }).join('');
  updatePayNotif();
}

async function deletePayment(id) {
  if (!confirm('Delete this payment?')) return;
  await dbDelete('payments', id);
  payments = payments.filter(p => p.id !== id);
  renderPayments();
}


// ---- 14. INVOICES ----
function renderInvoices() {
  document.getElementById('invoice-list').innerHTML = invoices.length
    ? invoices.map(inv => {
        const balance = (inv.total || 0) - (inv.advance || 0);
        const sc = { Paid: 'var(--success)', Unpaid: 'var(--danger)', 'Partially Paid': 'var(--warning)' };
        return `<div class="invoice-card">
          <div class="invoice-top">
            <div>
              <div class="invoice-id">${inv.invoice_num || ''}</div>
              <div class="invoice-client">${inv.client}</div>
              <div style="font-size:12px;color:var(--muted);">Issued: ${fmt(inv.invoice_date)} · Due: ${fmt(inv.due_date)}</div>
            </div>
            <div style="text-align:right;">
              <div class="invoice-amount">${fmtMoney(inv.total)}</div>
              <div style="margin-top:4px;"><span class="pill" style="background:${sc[inv.status]}22;color:${sc[inv.status]};">${inv.status}</span></div>
            </div>
          </div>
          <div class="invoice-row"><span style="color:var(--muted);">Services</span><span style="font-size:12px;">${inv.services || ''}</span></div>
          <div class="invoice-row"><span style="color:var(--muted);">Total</span><span style="font-weight:700;">${fmtMoney(inv.total)}</span></div>
          <div class="invoice-row"><span style="color:var(--muted);">Advance Paid</span><span style="color:var(--success);font-weight:600;">${fmtMoney(inv.advance)}</span></div>
          <div class="invoice-row"><span style="color:var(--muted);">Balance Due</span><span style="color:${balance > 0 ? 'var(--danger)' : 'var(--success)'};font-weight:700;">${fmtMoney(balance)}</span></div>
          <div style="margin-top:12px;display:flex;gap:8px;">
            <button class="btn btn-sm" onclick="markInvPaid('${inv.id}')">✓ Mark Paid</button>
            <button class="btn btn-sm btn-danger" onclick="deleteInv('${inv.id}')">Delete</button>
          </div>
        </div>`;
      }).join('')
    : '<div class="empty-state" style="padding:40px;">No invoices yet. Click + New Invoice.</div>';
}

async function markInvPaid(id) {
  const inv = invoices.find(i => i.id === id); if (!inv) return;
  await dbUpdate('invoices', id, { status: 'Paid', advance: inv.total });
  invoices = invoices.map(i => i.id === id ? { ...i, status: 'Paid', advance: i.total } : i);
  renderInvoices();
}

async function deleteInv(id) {
  if (!confirm('Delete this invoice?')) return;
  await dbDelete('invoices', id);
  invoices = invoices.filter(i => i.id !== id);
  renderInvoices();
}


// ---- 15. MODAL SAVE FUNCTIONS ----
function openModal(id)  { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

// Close modal when clicking outside it
document.querySelectorAll('.modal-overlay').forEach(m =>
  m.addEventListener('click', e => { if (e.target === m) m.classList.remove('open'); })
);

async function saveTask() {
  const client = document.getElementById('t-client').value.trim();
  const name   = document.getElementById('t-name').value.trim();
  if (!client || !name) { toast('Client and task name required.'); return; }

  // Immediate feedback — disable button to prevent double-clicks
  const btn = document.querySelector('#modal-task .btn-primary');
  if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }

  const row = {
    client, name,
    type:      document.getElementById('t-type').value,
    owner:     document.getElementById('t-owner').value,
    deadline:  document.getElementById('t-deadline').value || null,
    status:    document.getElementById('t-status').value,
    priority:  document.getElementById('t-priority').value,
    blocker:   document.getElementById('t-blocker').value || 'None',
    next_step: document.getElementById('t-next').value,
    done: false,
  };
  const saved = await dbInsert('tasks', row);

  if (btn) { btn.disabled = false; btn.textContent = 'Save Task'; }

  if (saved) {
    tasks.unshift(saved);

    // Auto-link video tasks to the pipeline
    if (VIDEO_TYPES.includes(row.type)) {
      const plRow = {
        client:         row.client,
        content_title:  row.name,
        content_status: 'Planned',
        platform:       null,
        planned_date:   row.deadline || null,
        task_id:        saved.id,
      };
      const plSaved = await dbInsert('pipeline', plRow, true);
      if (plSaved) { pipeline.push(plSaved); toast('Task saved & added to pipeline!'); }
    }

    closeModal('modal-task');
    ['t-client','t-name','t-blocker','t-next','t-deadline'].forEach(i => document.getElementById(i).value = '');
    // Use setTimeout to let modal close animation finish before re-rendering
    setTimeout(() => renderPage(document.querySelector('.page.active')?.id.replace('page-', '')), 50);
  }
}

// Client suggestions in the shoot form come from the Clients page
function fillShootClientList() {
  document.getElementById('sh-client-list').innerHTML = clients.map(c => `<option value="${esc(c.name)}"></option>`).join('');
}

// Opens a blank shoot form. Pass a client's id to fill in their name.
function openAddShoot(clientId = '') {
  fillShootClientList();
  document.getElementById('modal-shoot-title').textContent = '📷 Add Shoot Day';
  document.getElementById('sh-edit-id').value = '';
  document.getElementById('sh-client').value  = clients.find(c => c.id === clientId)?.name || '';
  document.getElementById('sh-type').value    = 'shoot';
  document.getElementById('sh-notes').value   = '';
  openModal('modal-shoot');
}

function openEditShoot(id) {
  const s = shoots.find(s => s.id === id);
  if (!s) return;
  fillShootClientList();
  document.getElementById('modal-shoot-title').textContent = '✏️ Edit Shoot Day';
  document.getElementById('sh-edit-id').value  = id;
  document.getElementById('sh-client').value   = s.client || '';
  document.getElementById('sh-date').value     = s.date || '';
  document.getElementById('sh-type').value     = s.type || 'shoot';
  document.getElementById('sh-owner').value    = s.owner || '';
  document.getElementById('sh-notes').value    = s.notes || '';
  openModal('modal-shoot');
}

async function saveShoot() {
  const editId = document.getElementById('sh-edit-id').value;
  let client   = document.getElementById('sh-client').value.trim();
  const date   = document.getElementById('sh-date').value;
  if (!client || !date) { toast('Client and date required.'); return; }
  // A new shoot needs a client from the Clients page (meetings can be with anyone)
  const listed = clients.find(c => c.name.trim().toLowerCase() === client.toLowerCase());
  if (listed) client = listed.name;
  else if (!editId && clientsLoaded && document.getElementById('sh-type').value === 'shoot') { toast('Add this client on the Clients page first.'); return; }
  const row = {
    client, date,
    type:  document.getElementById('sh-type').value,
    owner: document.getElementById('sh-owner').value,
    notes: document.getElementById('sh-notes').value,
  };
  if (editId) {
    await dbUpdate('shoots', editId, row);
    shoots = shoots.map(s => s.id === editId ? { ...s, ...row } : s);
    closeModal('modal-shoot');
    renderShootCal();
  } else {
    const saved = await dbInsert('shoots', row);
    if (saved) { shoots.push(saved); closeModal('modal-shoot'); nav('shoot-cal'); }
  }
}

function openEditPost(id) {
  const p = posts.find(p => p.id === id);
  if (!p) return;
  populateEditorDropdown();
  document.getElementById('modal-post-title').textContent = '✏️ Edit Post Day';
  document.getElementById('po-edit-id').value   = id;
  document.getElementById('po-client').value    = p.client || '';
  document.getElementById('po-date').value      = p.date || '';
  document.getElementById('po-platform').value  = p.platform || 'Instagram';
  document.getElementById('po-ctype').value     = p.content_type || 'Storytelling Reel';
  document.getElementById('po-cap').value       = p.caption_status || 'Pending';
  document.getElementById('po-editor').value    = p.assigned_editor || '';
  document.getElementById('po-notes').value     = p.notes || '';
  openModal('modal-post');
}

async function savePost() {
  const editId = document.getElementById('po-edit-id').value;
  const client = document.getElementById('po-client').value.trim();
  const date   = document.getElementById('po-date').value;
  if (!client || !date) { toast('Client and date required.'); return; }
  const btn = document.querySelector('#modal-post .btn-primary');
  if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
  const row = {
    client, date,
    platform:         document.getElementById('po-platform').value,
    content_type:     document.getElementById('po-ctype').value,
    caption_status:   document.getElementById('po-cap').value,
    assigned_editor:  document.getElementById('po-editor').value || null,
    notes:            document.getElementById('po-notes').value,
  };
  if (editId) {
    // Edit mode — keep the current stage if the Caption box has no matching option (e.g. Exported)
    if (!row.caption_status) row.caption_status = posts.find(p => p.id === editId)?.caption_status || 'Pending';
    await dbUpdate('posts', editId, row);
    posts = posts.map(p => p.id === editId ? { ...p, ...row } : p);
    if (btn) { btn.disabled = false; btn.textContent = 'Save'; }
    closeModal('modal-post');
    renderPostCal();
  } else {
    // Add mode
    const saved = await dbInsert('posts', row);
    if (btn) { btn.disabled = false; btn.textContent = 'Save'; }
    if (saved) { posts.push(saved); closeModal('modal-post'); renderPostCal(); }
  }
}

async function savePipeline() {
  const client       = document.getElementById('pl-client').value.trim();
  const contentTitle = document.getElementById('pl-content-title').value.trim();
  if (!client || !contentTitle) { toast('Client and content title required.'); return; }
  const row = {
    client,
    content_title:  contentTitle,
    platform:       document.getElementById('pl-platform').value,
    planned_date:   document.getElementById('pl-planned-date').value || null,
    content_status: document.getElementById('pl-content-status').value || 'Planned',
  };
  const saved = await dbInsert('pipeline', row);
  if (saved) { pipeline.push(saved); closeModal('modal-pipeline'); renderPipeline(); }
}

async function savePayment() {
  const client  = document.getElementById('pay-client').value.trim();
  const amount  = document.getElementById('pay-amount').value;
  const advance = Number(document.getElementById('pay-advance').value) || 0;
  if (!client || !amount) { toast('Client and amount required.'); return; }
  // Encode advance in notes so it works without a DB column change
  // Format: [ADV:5000] rest of notes
  const rawNotes = document.getElementById('pay-notes').value;
  const notes    = advance > 0 ? `[ADV:${advance}] ${rawNotes}`.trim() : rawNotes;
  const row = {
    client,
    amount:   Number(amount),
    type:     document.getElementById('pay-type').value,
    status:   document.getElementById('pay-status').value,
    due_date: document.getElementById('pay-due').value || null,
    project:  document.getElementById('pay-project').value,
    notes,
  };
  const saved = await dbInsert('payments', row);
  if (saved) { payments.unshift(saved); closeModal('modal-payment'); renderPayments(); }
}

async function saveInvoice() {
  const client = document.getElementById('inv-client').value.trim();
  const total  = document.getElementById('inv-total').value;
  if (!client || !total) { toast('Client and total required.'); return; }
  const row = {
    client,
    invoice_num:  document.getElementById('inv-num').value,
    total:        Number(total),
    advance:      Number(document.getElementById('inv-advance').value) || 0,
    invoice_date: document.getElementById('inv-date').value || null,
    due_date:     document.getElementById('inv-due').value || null,
    services:     document.getElementById('inv-services').value,
    status:       document.getElementById('inv-status').value,
  };
  const saved = await dbInsert('invoices', row);
  if (saved) { invoices.unshift(saved); closeModal('modal-invoice'); renderInvoices(); }
}


// ---- CLIENT FOLLOW-UP ----

function getNextReminder(shootDate) {
  if (!shootDate) return null;
  const shoot = new Date(shootDate + 'T00:00:00');
  if (isNaN(shoot.getTime())) return null;
  const today = new Date(); today.setHours(0,0,0,0);
  // O(1): calculate the smallest n≥1 where shoot+6n ≥ today
  const daysSince = Math.ceil((today - shoot) / 86400000);
  const n = Math.max(1, Math.ceil(daysSince / 6));
  const result = new Date(shoot);
  result.setDate(result.getDate() + 6 * n);
  return result;
}

function sentimentPill(s) {
  const m = { positive:'pill-success', neutral:'pill-info', negative:'pill-danger' };
  return `<span class="pill ${m[s] || 'pill-neutral'}">${s || 'positive'}</span>`;
}

function renderClientFollowup() {
  const today = new Date(); today.setHours(0,0,0,0);

  // ---- Reminders table ----
  const rows = clientFollowups
    .map(f => ({ ...f, next: f.shoot_date ? getNextReminder(f.shoot_date) : null }))
    .sort((a, b) => (a.next || new Date('9999-12-31')) - (b.next || new Date('9999-12-31')));

  document.getElementById('fu-reminders-body').innerHTML = rows.length
    ? rows.map(f => {
        let autoCell = '<span style="color:var(--muted);">—</span>';
        let dueCell  = '<span style="color:var(--muted);">—</span>';
        if (f.next) {
          const days = Math.round((f.next - today) / 86400000);
          const col  = days < 0 ? 'var(--danger)' : days === 0 ? 'var(--warning)' : days <= 3 ? '#f59e0b' : 'var(--muted)';
          autoCell   = fmt(f.next.toISOString().split('T')[0]);
          dueCell    = `<span style="color:${col};font-weight:600;">${days < 0 ? `${Math.abs(days)}d overdue` : days === 0 ? 'Today' : `in ${days}d`}</span>`;
        }
        const manualStr = f.manual_date
          ? `<span style="font-weight:600;">${fmt(f.manual_date)}</span>${f.manual_note ? `<br><span style="font-size:11px;color:var(--muted);">${f.manual_note}</span>` : ''}`
          : `<span style="color:var(--muted);">—</span>`;
        return `<tr>
          <td style="font-weight:600;">${f.client_name}</td>
          <td>${f.shoot_date ? fmt(f.shoot_date) : '<span style="color:var(--muted);">—</span>'}</td>
          <td>${autoCell}</td>
          <td>${dueCell}</td>
          <td style="font-size:12px;">${manualStr}</td>
          <td style="font-size:11px;color:var(--muted);">${f.notes || ''}</td>
          <td style="display:flex;gap:4px;">
            <button class="btn btn-sm btn-primary" onclick="openReviewModal('${f.id}','${f.client_name}')">+ Review</button>
            <button class="btn btn-sm btn-danger"  onclick="deleteFollowup('${f.id}')">✕</button>
          </td>
        </tr>`;
      }).join('')
    : `<tr><td colspan="7" class="empty-state">No clients added yet. Click "+ Add Client" to start.</td></tr>`;

  // ---- Populate filter dropdowns ----
  const clients = [...new Set(clientFollowups.map(f => f.client_name))];
  const rvCl = document.getElementById('rv-filter-client');
  if (rvCl) {
    const cur = rvCl.value;
    rvCl.innerHTML = '<option value="">All clients</option>' +
      clients.map(c => `<option${c === cur ? ' selected' : ''}>${c}</option>`).join('');
  }
  const months = [];
  const now = new Date();
  for (let i = 0; i < 12; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`);
  }
  const rvMo = document.getElementById('rv-filter-month');
  if (rvMo) {
    const cur = rvMo.value;
    rvMo.innerHTML = '<option value="">All months</option>' +
      months.map(m => `<option value="${m}"${m === cur ? ' selected' : ''}>${new Date(m+'-01').toLocaleDateString('en-IN',{month:'long',year:'numeric'})}</option>`).join('');
  }

  // ---- Reviews table ----
  const filterClient    = rvCl?.value || '';
  const filterMonth     = rvMo?.value || '';
  const filterSentiment = document.getElementById('rv-filter-sentiment')?.value || '';

  let filtered = clientReviews;
  if (filterClient)    filtered = filtered.filter(r => r.client_name === filterClient);
  if (filterMonth)     filtered = filtered.filter(r => (r.review_date || '').startsWith(filterMonth));
  if (filterSentiment) filtered = filtered.filter(r => r.sentiment === filterSentiment);

  document.getElementById('rv-body').innerHTML = filtered.length
    ? filtered.map(r => `<tr>
        <td style="font-weight:600;">${r.client_name}</td>
        <td style="font-size:12px;max-width:260px;">${r.review_text || '—'}</td>
        <td>${sentimentPill(r.sentiment)}</td>
        <td>${fmt(r.review_date)}</td>
        <td><button class="btn btn-sm btn-danger" onclick="deleteReview('${r.id}')">✕</button></td>
      </tr>`).join('')
    : `<tr><td colspan="5" class="empty-state">No reviews yet.</td></tr>`;
}

function renderFollowupDash() {
  const today    = new Date(); today.setHours(0,0,0,0);
  const todayStr = today.toISOString().split('T')[0];

  if (!clientFollowups.length) {
    document.getElementById('followup-dash-body').innerHTML =
      `<div class="empty-state">No clients yet. <span style="color:var(--p700);cursor:pointer;" onclick="nav('client-followup',null)">Add clients →</span></div>`;
    return;
  }

  // Build a map of latest review per followup
  const lastReview = {};
  clientReviews.forEach(r => {
    if (r.followup_id && !lastReview[r.followup_id]) lastReview[r.followup_id] = r;
  });

  // Annotate each client with their next due date
  const clients = clientFollowups.map(f => {
    let nextDate = null, nextLabel = '', isManual = false;
    if (f.manual_date) {
      nextDate  = new Date(f.manual_date + 'T00:00:00');
      nextLabel = f.manual_note || 'Manual follow-up';
      isManual  = true;
    } else {
      nextDate  = getNextReminder(f.shoot_date);
      nextLabel = nextDate ? 'Auto checkup' : '—';
    }
    const daysUntil = nextDate ? Math.round((nextDate - today) / 86400000) : null;
    return { ...f, nextDate, nextLabel, isManual, daysUntil };
  }).sort((a, b) => {
    // Sort: overdue/today first, then by days ascending, then no-date last
    if (a.daysUntil === null && b.daysUntil === null) return 0;
    if (a.daysUntil === null) return 1;
    if (b.daysUntil === null) return -1;
    return a.daysUntil - b.daysUntil;
  });

  const sentColor = s => s === 'positive' ? 'var(--success)' : s === 'negative' ? 'var(--danger)' : 'var(--muted)';

  const html = clients.map(f => {
    const isOverdue = f.daysUntil !== null && f.daysUntil < 0;
    const isToday   = f.daysUntil === 0;
    const isSoon    = f.daysUntil !== null && f.daysUntil <= 3 && f.daysUntil > 0;

    let dotClass = 'adot-blue';
    if (isOverdue || isToday) dotClass = 'adot-yellow';
    if (f.isManual && (isOverdue || isToday)) dotClass = 'adot-yellow';

    let dueLine = '';
    if (f.daysUntil === null)   dueLine = '<span style="color:var(--muted);">No date set</span>';
    else if (isOverdue)         dueLine = `<span style="color:var(--danger);font-weight:600;">${Math.abs(f.daysUntil)}d overdue</span>`;
    else if (isToday)           dueLine = `<span style="color:var(--warning);font-weight:600;">Due today</span>`;
    else if (isSoon)            dueLine = `<span style="color:var(--p700);font-weight:600;">in ${f.daysUntil}d</span>`;
    else                        dueLine = `<span style="color:var(--muted);">in ${f.daysUntil}d</span>`;

    const rev = lastReview[f.id];
    const revLine = rev
      ? `<span style="color:${sentColor(rev.sentiment)};font-size:11px;font-weight:600;">${rev.sentiment || 'positive'} · ${fmt(rev.review_date)}</span>`
      : `<span style="color:var(--muted);font-size:11px;">No review yet</span>`;

    const border = (isOverdue || isToday) ? 'border-left:3px solid var(--warning);padding-left:10px;' : '';

    return `<div class="alert-row" style="${border}">
      <div class="adot ${dotClass}"></div>
      <div style="flex:1;min-width:0;">
        <div style="font-size:13px;font-weight:600;">${f.client_name} ${f.isManual ? '📌' : ''}</div>
        <div style="font-size:12px;color:var(--muted);">${f.nextLabel} · ${dueLine} · ${revLine}</div>
      </div>
      <button class="btn btn-sm btn-primary" onclick="openReviewModal('${f.id}','${f.client_name}')">+ Review</button>
    </div>`;
  }).join('');

  document.getElementById('followup-dash-body').innerHTML = html;
}

function openReviewModal(followupId, clientName) {
  document.getElementById('rv-followup-id').value = followupId || '';
  document.getElementById('rv-client').value      = clientName || '';
  document.getElementById('rv-date').value        = new Date().toISOString().split('T')[0];
  document.getElementById('rv-text').value        = '';
  document.getElementById('rv-sentiment').value   = 'positive';
  openModal('modal-review');
}

async function saveFollowup() {
  const name = document.getElementById('fu-client-name').value.trim();
  const date = document.getElementById('fu-shoot-date').value;
  if (!name) { toast('Client name is required.'); return; }
  const row = {
    client_name:  name,
    shoot_date:   date || null,
    notes:        document.getElementById('fu-notes').value,
    manual_date:  document.getElementById('fu-manual-date').value || null,
    manual_note:  document.getElementById('fu-manual-note').value.trim() || null,
  };
  const saved = await dbInsert('client_followups', row);
  if (saved) {
    clientFollowups.push(saved);
    clientFollowups.sort((a, b) => new Date(a.shoot_date) - new Date(b.shoot_date));
    // clear fields
    ['fu-client-name','fu-shoot-date','fu-manual-date','fu-manual-note','fu-notes'].forEach(id => {
      const el = document.getElementById(id); if (el) el.value = '';
    });
    closeModal('modal-followup');
    renderClientFollowup();
    renderDash();
  }
}

async function saveReview() {
  const client    = document.getElementById('rv-client').value.trim();
  const text      = document.getElementById('rv-text').value.trim();
  const sentiment = document.getElementById('rv-sentiment').value;
  const date      = document.getElementById('rv-date').value;
  const fid       = document.getElementById('rv-followup-id').value || null;
  if (!client) { toast('Client name is required.'); return; }
  const row = { client_name: client, review_text: text, sentiment, review_date: date, followup_id: fid };
  const saved = await dbInsert('client_reviews', row);
  if (saved) {
    clientReviews.unshift(saved);
    closeModal('modal-review');
    const activePage = document.querySelector('.page.active')?.id.replace('page-', '');
    if (activePage === 'client-followup') renderClientFollowup();
    renderDash();
  }
}

async function deleteFollowup(id) {
  if (!confirm('Delete this client follow-up and all its reminders?')) return;
  await dbDelete('client_followups', id);
  clientFollowups = clientFollowups.filter(f => f.id !== id);
  renderClientFollowup();
  renderDash();
}

async function deleteReview(id) {
  if (!confirm('Delete this review?')) return;
  await dbDelete('client_reviews', id);
  clientReviews = clientReviews.filter(r => r.id !== id);
  renderClientFollowup();
  renderDash();
}


// ---- 17. FOUNDER COMMAND PANEL ----

// localStorage helpers
const FP = {
  today:    () => new Date().toISOString().split('T')[0],
  monthKey: () => new Date().toISOString().slice(0,7),
  uid:      () => Date.now().toString(36) + Math.random().toString(36).slice(2,6),
  get:      k  => JSON.parse(localStorage.getItem('fp_'+k) || '[]'),
  set:      (k,v) => localStorage.setItem('fp_'+k, JSON.stringify(v)),
  getObj:   k  => JSON.parse(localStorage.getItem('fp_'+k) || 'null'),
  setObj:   (k,v) => localStorage.setItem('fp_'+k, JSON.stringify(v)),
};

function renderFounderPanel() {
  const today     = FP.today();
  const monthKey  = FP.monthKey();
  const dateLabel = new Date(today+'T00:00:00').toLocaleDateString('en-IN',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  const el = document.getElementById('fp-date-sub');
  if (el) el.textContent = dateLabel;

  // ── Auto carry-forward: yesterday's unfinished daily todos
  const yest = new Date(Date.now()-86400000).toISOString().split('T')[0];
  const yesterTodos = FP.get('daily_'+yest).filter(t => t.status !== 'done');
  const existCarry  = FP.get('carry');
  yesterTodos.forEach(t => {
    if (!existCarry.find(c => c.ref === t.id)) {
      existCarry.push({ id: FP.uid(), text: t.text, from: yest, done: false, ref: t.id });
    }
  });
  FP.set('carry', existCarry);

  document.getElementById('fp-body').innerHTML =
    fpCalls() + fpMessages() + fpDailyTodo() + fpCarryForward() + fpMonthlyTodo() + fpGoals() + fpDeals();
}

// ── CALLS ──────────────────────────────────────────
function fpCalls() {
  const calls = FP.get('calls_' + FP.today());
  const rows = calls.map((c,i) => `
    <div style="display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid var(--border);">
      <button onclick="fpCallToggle(${i})" style="flex-shrink:0;width:24px;height:24px;border-radius:50%;border:2px solid ${c.done?'var(--success)':'var(--border)'};background:${c.done?'var(--success)':'transparent'};color:white;font-size:11px;cursor:pointer;">${c.done?'✓':''}</button>
      <div style="flex:1;min-width:0;">
        <div style="font-size:13px;font-weight:600;${c.done?'text-decoration:line-through;color:var(--muted);':''}">${c.name}</div>
        ${c.note?`<div style="font-size:11px;color:var(--muted);">${c.note}</div>`:''}
      </div>
      <button onclick="fpCallDel(${i})" style="color:var(--muted);background:none;border:none;cursor:pointer;font-size:16px;padding:0 4px;">×</button>
    </div>`).join('');
  return `<div class="card" style="margin-bottom:14px;">
    <div class="card-header"><span class="card-title">📞 Calls Today</span><span class="pill pill-neutral">${calls.filter(c=>c.done).length}/${calls.length}</span></div>
    <div class="card-body" style="padding-bottom:10px;">
      ${rows||'<div class="empty-state" style="padding:8px 0;">No calls added yet.</div>'}
      <div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap;">
        <input id="fp-call-name" placeholder="Person / Company" style="flex:1;min-width:100px;padding:7px 10px;border-radius:7px;border:1px solid var(--border);font-size:13px;">
        <input id="fp-call-note" placeholder="What to discuss (optional)" style="flex:2;min-width:140px;padding:7px 10px;border-radius:7px;border:1px solid var(--border);font-size:13px;">
        <button class="btn btn-primary btn-sm" onclick="fpCallAdd()">+ Add</button>
      </div>
    </div>
  </div>`;
}
function fpCallAdd() {
  const name = document.getElementById('fp-call-name')?.value.trim();
  if (!name) return;
  const calls = FP.get('calls_'+FP.today());
  calls.push({ id: FP.uid(), name, note: document.getElementById('fp-call-note')?.value.trim()||'', done: false });
  FP.set('calls_'+FP.today(), calls);
  renderFounderPanel();
}
function fpCallToggle(i) { const k='calls_'+FP.today(); const a=FP.get(k); a[i].done=!a[i].done; FP.set(k,a); renderFounderPanel(); }
function fpCallDel(i)    { const k='calls_'+FP.today(); const a=FP.get(k); a.splice(i,1); FP.set(k,a); renderFounderPanel(); }

// ── MESSAGES ───────────────────────────────────────
function fpMessages() {
  const msgs = FP.get('msgs_' + FP.today());
  const rows = msgs.map((m,i) => `
    <div style="display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid var(--border);">
      <button onclick="fpMsgToggle(${i})" style="flex-shrink:0;width:24px;height:24px;border-radius:50%;border:2px solid ${m.done?'var(--success)':'var(--border)'};background:${m.done?'var(--success)':'transparent'};color:white;font-size:11px;cursor:pointer;">${m.done?'✓':''}</button>
      <div style="flex:1;min-width:0;">
        <div style="font-size:13px;font-weight:600;${m.done?'text-decoration:line-through;color:var(--muted);':''}">${m.person}</div>
        ${m.note?`<div style="font-size:11px;color:var(--muted);">${m.note}</div>`:''}
      </div>
      <button onclick="fpMsgDel(${i})" style="color:var(--muted);background:none;border:none;cursor:pointer;font-size:16px;padding:0 4px;">×</button>
    </div>`).join('');
  return `<div class="card" style="margin-bottom:14px;">
    <div class="card-header"><span class="card-title">💬 Messages / Follow-Ups</span><span class="pill pill-neutral">${msgs.filter(m=>m.done).length}/${msgs.length}</span></div>
    <div class="card-body" style="padding-bottom:10px;">
      ${rows||'<div class="empty-state" style="padding:8px 0;">No messages added yet.</div>'}
      <div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap;">
        <input id="fp-msg-person" placeholder="Person / Platform" style="flex:1;min-width:100px;padding:7px 10px;border-radius:7px;border:1px solid var(--border);font-size:13px;">
        <input id="fp-msg-note" placeholder="What to send / follow up on" style="flex:2;min-width:140px;padding:7px 10px;border-radius:7px;border:1px solid var(--border);font-size:13px;">
        <button class="btn btn-primary btn-sm" onclick="fpMsgAdd()">+ Add</button>
      </div>
    </div>
  </div>`;
}
function fpMsgAdd() {
  const person = document.getElementById('fp-msg-person')?.value.trim();
  if (!person) return;
  const msgs = FP.get('msgs_'+FP.today());
  msgs.push({ id: FP.uid(), person, note: document.getElementById('fp-msg-note')?.value.trim()||'', done: false });
  FP.set('msgs_'+FP.today(), msgs);
  renderFounderPanel();
}
function fpMsgToggle(i) { const k='msgs_'+FP.today(); const a=FP.get(k); a[i].done=!a[i].done; FP.set(k,a); renderFounderPanel(); }
function fpMsgDel(i)    { const k='msgs_'+FP.today(); const a=FP.get(k); a.splice(i,1); FP.set(k,a); renderFounderPanel(); }

// ── DAILY TO-DO ────────────────────────────────────
function fpDailyTodo() {
  const todos = FP.get('daily_'+FP.today());
  const rows = todos.map((t,i) => `
    <div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--border);">
      <input type="checkbox" ${t.status==='done'?'checked':''} onchange="fpTodoCycle(${i})"
        style="flex-shrink:0;width:18px;height:18px;cursor:pointer;accent-color:var(--success);">
      <div style="flex:1;font-size:13px;${t.status==='done'?'text-decoration:line-through;color:var(--muted);':''}">${t.text}</div>
      ${t.status==='skip'?'<span style="font-size:10px;color:var(--muted);">skipped</span>':''}
      <button onclick="fpTodoDel(${i})" style="color:var(--muted);background:none;border:none;cursor:pointer;font-size:16px;padding:0 4px;">×</button>
    </div>`).join('');
  const done = todos.filter(t=>t.status==='done').length;
  return `<div class="card" style="margin-bottom:14px;">
    <div class="card-header"><span class="card-title">✅ Daily To-Do</span><span class="pill ${done===todos.length&&todos.length?'pill-success':'pill-neutral'}">${done}/${todos.length} done</span></div>
    <div class="card-body" style="padding-bottom:10px;">
      ${rows||'<div class="empty-state" style="padding:8px 0;">Add your tasks for today.</div>'}
      <div style="display:flex;gap:6px;margin-top:10px;">
        <input id="fp-todo-text" placeholder="Task for today..." style="flex:1;padding:7px 10px;border-radius:7px;border:1px solid var(--border);font-size:13px;"
          onkeydown="if(event.key==='Enter') fpTodoAdd()">
        <button class="btn btn-primary btn-sm" onclick="fpTodoAdd()">+ Add</button>
      </div>
    </div>
  </div>`;
}
function fpTodoAdd() {
  const text = document.getElementById('fp-todo-text')?.value.trim();
  if (!text) return;
  const todos = FP.get('daily_'+FP.today());
  todos.push({ id: FP.uid(), text, status: 'todo' });
  FP.set('daily_'+FP.today(), todos);
  renderFounderPanel();
}
function fpTodoCycle(i) {
  const k='daily_'+FP.today(); const a=FP.get(k);
  a[i].status = (a[i].status === 'done') ? 'todo' : 'done';
  FP.set(k,a); renderFounderPanel();
}
function fpTodoDel(i) { const k='daily_'+FP.today(); const a=FP.get(k); a.splice(i,1); FP.set(k,a); renderFounderPanel(); }

// ── CARRY FORWARD ──────────────────────────────────
function fpCarryForward() {
  const items = FP.get('carry');
  const rows = items.map((c,i) => `
    <div style="display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid var(--border);">
      <button onclick="fpCarryToggle(${i})" style="flex-shrink:0;width:24px;height:24px;border-radius:50%;border:2px solid ${c.done?'var(--success)':'var(--warning)'};background:${c.done?'var(--success)':'transparent'};color:white;font-size:11px;cursor:pointer;">${c.done?'✓':''}</button>
      <div style="flex:1;min-width:0;">
        <div style="font-size:13px;${c.done?'text-decoration:line-through;color:var(--muted);':''}">${c.text}</div>
        <div style="font-size:10px;color:var(--muted);">From ${c.from||'previous day'}</div>
      </div>
      <button onclick="fpCarryTodo(${i})" class="btn btn-sm" style="font-size:11px;" title="Move to today's to-do">→ Today</button>
      <button onclick="fpCarryDel(${i})" style="color:var(--muted);background:none;border:none;cursor:pointer;font-size:16px;padding:0 4px;">×</button>
    </div>`).join('');
  return `<div class="card" style="margin-bottom:14px;${items.filter(c=>!c.done).length?'border-left:3px solid var(--warning);':''}">
    <div class="card-header"><span class="card-title">🔁 Carry Forward</span><span class="pill pill-warning">${items.filter(c=>!c.done).length} pending</span></div>
    <div class="card-body" style="padding-bottom:10px;">
      ${rows||'<div class="empty-state" style="padding:8px 0;">No carry-forward tasks. Good job! 🎉</div>'}
      <div style="display:flex;gap:6px;margin-top:10px;">
        <input id="fp-carry-text" placeholder="Add manually..." style="flex:1;padding:7px 10px;border-radius:7px;border:1px solid var(--border);font-size:13px;"
          onkeydown="if(event.key==='Enter') fpCarryAdd()">
        <button class="btn btn-sm" onclick="fpCarryAdd()">+ Add</button>
      </div>
    </div>
  </div>`;
}
function fpCarryAdd() {
  const text = document.getElementById('fp-carry-text')?.value.trim();
  if (!text) return;
  const items = FP.get('carry');
  items.push({ id: FP.uid(), text, from: 'manual', done: false, ref: null });
  FP.set('carry', items); renderFounderPanel();
}
function fpCarryToggle(i) { const a=FP.get('carry'); a[i].done=!a[i].done; FP.set('carry',a); renderFounderPanel(); }
function fpCarryDel(i)    { const a=FP.get('carry'); a.splice(i,1); FP.set('carry',a); renderFounderPanel(); }
function fpCarryTodo(i) {
  const items = FP.get('carry');
  const todos  = FP.get('daily_'+FP.today());
  todos.push({ id: FP.uid(), text: items[i].text, status: 'todo' });
  items.splice(i,1);
  FP.set('carry', items); FP.set('daily_'+FP.today(), todos);
  renderFounderPanel();
}

// ── MONTHLY TO-DO ──────────────────────────────────
function fpMonthlyTodo() {
  const mk    = FP.monthKey();
  const todos = FP.get('mtodo_'+mk);
  const rows  = todos.map((t,i) => `
    <div style="display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid var(--border);">
      <button onclick="fpMTodoToggle(${i})" style="flex-shrink:0;width:24px;height:24px;border-radius:50%;border:2px solid ${t.done?'var(--success)':'var(--border)'};background:${t.done?'var(--success)':'transparent'};color:white;font-size:11px;cursor:pointer;">${t.done?'✓':''}</button>
      <div style="flex:1;font-size:13px;${t.done?'text-decoration:line-through;color:var(--muted);':''}">${t.text}</div>
      <button onclick="fpMTodoDel(${i})" style="color:var(--muted);background:none;border:none;cursor:pointer;font-size:16px;padding:0 4px;">×</button>
    </div>`).join('');
  const done = todos.filter(t=>t.done).length;
  const pct  = todos.length ? Math.round(done/todos.length*100) : 0;
  return `<div class="card" style="margin-bottom:14px;">
    <div class="card-header">
      <span class="card-title">📅 Monthly To-Do</span>
      <span style="font-size:12px;color:var(--muted);">${done}/${todos.length} · ${pct}%</span>
    </div>
    <div class="card-body" style="padding-bottom:10px;">
      ${todos.length?`<div style="height:5px;background:var(--border);border-radius:3px;margin-bottom:12px;"><div style="width:${pct}%;height:5px;background:var(--success);border-radius:3px;"></div></div>`:''}
      ${rows||'<div class="empty-state" style="padding:8px 0;">Add strategic tasks for this month.</div>'}
      <div style="display:flex;gap:6px;margin-top:10px;">
        <input id="fp-mtodo-text" placeholder="Strategic task for this month..." style="flex:1;padding:7px 10px;border-radius:7px;border:1px solid var(--border);font-size:13px;"
          onkeydown="if(event.key==='Enter') fpMTodoAdd()">
        <button class="btn btn-primary btn-sm" onclick="fpMTodoAdd()">+ Add</button>
      </div>
    </div>
  </div>`;
}
function fpMTodoAdd() {
  const text = document.getElementById('fp-mtodo-text')?.value.trim();
  if (!text) return;
  const k = 'mtodo_'+FP.monthKey();
  const todos = FP.get(k);
  todos.push({ id: FP.uid(), text, done: false });
  FP.set(k, todos); renderFounderPanel();
}
function fpMTodoToggle(i) { const k='mtodo_'+FP.monthKey(); const a=FP.get(k); a[i].done=!a[i].done; FP.set(k,a); renderFounderPanel(); }
function fpMTodoDel(i)    { const k='mtodo_'+FP.monthKey(); const a=FP.get(k); a.splice(i,1); FP.set(k,a); renderFounderPanel(); }

// ── MONTHLY GOALS ──────────────────────────────────
function fpGoals() {
  const mk = FP.monthKey();
  const g  = FP.getObj('goals_'+mk) || { revenue_t:0, revenue_a:0, clients_t:0, clients_a:0, content_t:0, content_a:0 };
  const monthLabel = new Date(mk+'-01').toLocaleDateString('en-IN',{month:'long',year:'numeric'});

  function goalRow(label, icon, tKey, aKey) {
    const t = g[tKey]||0, a = g[aKey]||0;
    const pct = t ? Math.min(100, Math.round(a/t*100)) : 0;
    const col = pct>=100?'var(--success)':pct>=60?'var(--warning)':'var(--danger)';
    return `<div style="margin-bottom:14px;">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
        <span style="font-size:13px;font-weight:600;">${icon} ${label}</span>
        <span style="font-size:12px;color:${col};font-weight:700;">${a} / ${t||'—'} ${pct?'('+pct+'%)':''}</span>
      </div>
      <div style="height:7px;background:var(--border);border-radius:4px;margin-bottom:6px;">
        <div style="width:${pct}%;height:7px;background:${col};border-radius:4px;"></div>
      </div>
      <div style="display:flex;gap:8px;">
        <div style="flex:1;"><label style="font-size:10px;color:var(--muted);font-weight:700;text-transform:uppercase;">Target</label>
          <input type="number" value="${t}" onchange="fpGoalSet('${tKey}',this.value)"
            style="width:100%;padding:5px 8px;border-radius:6px;border:1px solid var(--border);font-size:13px;margin-top:2px;"></div>
        <div style="flex:1;"><label style="font-size:10px;color:var(--muted);font-weight:700;text-transform:uppercase;">Actual</label>
          <input type="number" value="${a}" onchange="fpGoalSet('${aKey}',this.value)"
            style="width:100%;padding:5px 8px;border-radius:6px;border:1px solid var(--border);font-size:13px;margin-top:2px;"></div>
      </div>
    </div>`;
  }

  return `<div class="card" style="margin-bottom:14px;">
    <div class="card-header"><span class="card-title">🎯 Monthly Goals</span><span style="font-size:12px;color:var(--muted);">${monthLabel}</span></div>
    <div class="card-body">
      ${goalRow('Revenue (₹)', '💰', 'revenue_t', 'revenue_a')}
      ${goalRow('Clients', '🤝', 'clients_t', 'clients_a')}
      ${goalRow('Content Pieces', '🎬', 'content_t', 'content_a')}
    </div>
  </div>`;
}
function fpGoalSet(key, val) {
  const mk = FP.monthKey();
  const g  = FP.getObj('goals_'+mk) || {};
  g[key] = Number(val)||0;
  FP.setObj('goals_'+mk, g);
  // No full re-render to avoid losing focus — just update progress bars
  renderFounderPanel();
}

// ── EXPECTED BUSINESS (DEALS) ──────────────────────
const FP_STAGES = ['Prospect','Contacted','Proposal Sent','Negotiation','Closed Won','Closed Lost'];
function fpDeals() {
  const deals = FP.get('deals');
  const stageColor = s => s==='Closed Won'?'var(--success)':s==='Closed Lost'?'var(--danger)':s==='Negotiation'?'var(--warning)':'var(--p700)';
  const totalPotential = deals.filter(d=>d.stage!=='Closed Lost').reduce((s,d)=>s+Number(d.value||0),0);
  const totalWon       = deals.filter(d=>d.stage==='Closed Won').reduce((s,d)=>s+Number(d.value||0),0);

  const rows = deals.map((d,i) => `
    <tr>
      <td style="font-weight:600;font-size:13px;">${d.name}</td>
      <td style="font-size:13px;">₹${Number(d.value||0).toLocaleString('en-IN')}</td>
      <td>
        <select onchange="fpDealStage(${i},this.value)" style="font-size:11px;padding:3px 6px;border-radius:5px;border:1px solid var(--border);color:${stageColor(d.stage)};">
          ${FP_STAGES.map(s=>`<option value="${s}" ${s===d.stage?'selected':''}>${s}</option>`).join('')}
        </select>
      </td>
      <td style="font-size:11px;color:var(--muted);max-width:140px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${d.notes||'—'}</td>
      <td><button onclick="fpDealDel(${i})" style="color:var(--muted);background:none;border:none;cursor:pointer;font-size:16px;">×</button></td>
    </tr>`).join('');

  return `<div class="card" style="margin-bottom:14px;">
    <div class="card-header">
      <span class="card-title">💼 Expected Business</span>
      <span style="font-size:12px;color:var(--muted);">Won: <strong style="color:var(--success);">₹${totalWon.toLocaleString('en-IN')}</strong> &nbsp;|&nbsp; Pipeline: <strong>₹${totalPotential.toLocaleString('en-IN')}</strong></span>
    </div>
    <div class="card-body" style="padding:0;">
      ${deals.length ? `<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;">
        <thead><tr style="border-bottom:2px solid var(--border);">
          <th style="text-align:left;padding:8px 14px;font-size:11px;color:var(--muted);">Client / Deal</th>
          <th style="text-align:left;padding:8px 14px;font-size:11px;color:var(--muted);">Value</th>
          <th style="text-align:left;padding:8px 14px;font-size:11px;color:var(--muted);">Stage</th>
          <th style="text-align:left;padding:8px 14px;font-size:11px;color:var(--muted);">Notes</th>
          <th style="padding:8px 14px;"></th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table></div>` : '<div class="empty-state" style="padding:16px;">No deals yet. Add your first prospect.</div>'}
      <div style="padding:12px 16px;border-top:1px solid var(--border);display:flex;gap:6px;flex-wrap:wrap;">
        <input id="fp-deal-name"  placeholder="Client / Deal name" style="flex:2;min-width:120px;padding:7px 10px;border-radius:7px;border:1px solid var(--border);font-size:13px;">
        <input id="fp-deal-value" placeholder="₹ Value" type="number" style="flex:1;min-width:80px;padding:7px 10px;border-radius:7px;border:1px solid var(--border);font-size:13px;">
        <select id="fp-deal-stage" style="flex:1;min-width:110px;padding:7px 10px;border-radius:7px;border:1px solid var(--border);font-size:13px;">
          ${FP_STAGES.map(s=>`<option>${s}</option>`).join('')}
        </select>
        <input id="fp-deal-notes" placeholder="Notes (optional)" style="flex:2;min-width:120px;padding:7px 10px;border-radius:7px;border:1px solid var(--border);font-size:13px;">
        <button class="btn btn-primary btn-sm" onclick="fpDealAdd()">+ Add</button>
      </div>
    </div>
  </div>`;
}
function fpDealAdd() {
  const name = document.getElementById('fp-deal-name')?.value.trim();
  if (!name) return;
  const deals = FP.get('deals');
  deals.push({ id: FP.uid(), name, value: document.getElementById('fp-deal-value')?.value||0, stage: document.getElementById('fp-deal-stage')?.value||'Prospect', notes: document.getElementById('fp-deal-notes')?.value.trim()||'' });
  FP.set('deals', deals); renderFounderPanel();
}
function fpDealStage(i, stage) { const a=FP.get('deals'); a[i].stage=stage; FP.set('deals',a); renderFounderPanel(); }
function fpDealDel(i)          { const a=FP.get('deals'); a.splice(i,1); FP.set('deals',a); renderFounderPanel(); }


// ---- 17b. TODAY'S REEL PLAN ----
// In the morning each person picks which reels to finish before and after lunch.
// A picked reel is saved in their daily update with the reel's id (task_id), so it
// ticks itself off when the reel is sent for caption or finished.

function todayPlan(name) {
  const todayStr = new Date().toISOString().split('T')[0];
  return dailyUpdates.find(d => d.member_name === name && d.update_date === todayStr);
}

function planIcon(status) {
  return status === 'completed' ? '✅' : status === 'in_progress' ? '🔄' : status === 'not_done' ? '❌' : '⏳';
}

// The plan as it is on screen now (keeps dropdowns not saved yet)
function readPlanStatus(list, section) {
  return (list || []).map((t, i) => ({
    ...t,
    status: document.getElementById(`eod-status-${section}-${i}`)?.value || t.status || '',
    reason: document.getElementById(`eod-reason-${section}-${i}`)?.value || t.reason || '',
  }));
}

async function savePlan(rec, before, after, extra = {}) {
  const updates = { before_lunch: before, after_lunch: after, ...extra };
  if (!(await dbUpdate('daily_updates', rec.id, updates))) return false;
  dailyUpdates = dailyUpdates.map(d => d.id === rec.id ? { ...d, ...updates } : d);
  return true;
}

// A reel changed status: tick it (or un-tick it) in its editor's plan for today
async function updatePlanFor(id, finished) {
  const work = tasks.find(t => t.id === id) || posts.find(p => p.id === id);
  const name = work?.owner || work?.assigned_editor;
  const rec = todayPlan(teamProfiles.find(p => sameName(p.name, name))?.name || name);
  if (!rec || ![...(rec.before_lunch || []), ...(rec.after_lunch || [])].some(t => t.task_id === id)) return;
  const onScreen = document.getElementById('page-daily-update').classList.contains('active') && rec.member_name === currentUser;
  const change = (list, section) => (onScreen ? readPlanStatus(list, section) : list || []).map(t => {
    if (t.task_id !== id) return t;
    if (finished) return { ...t, status: 'completed', reason: '', done_at: t.done_at || new Date().toISOString() };
    return { ...t, status: '', done_at: null };
  });
  const before = change(rec.before_lunch, 'before'), after = change(rec.after_lunch, 'after');
  await savePlan(rec, before, after, sectionDoneStamps(rec, before, after));
}

// A reel was given to someone else: take it out of the first person's plan for today
async function removeFromPlan(name, id) {
  const rec = todayPlan(teamProfiles.find(p => sameName(p.name, name))?.name || name);
  const has = list => (list || []).some(t => t.task_id === id && t.status !== 'completed');
  if (!rec || (!has(rec.before_lunch) && !has(rec.after_lunch))) return;
  const keep = list => (list || []).filter(t => t.task_id !== id || t.status === 'completed');
  await savePlan(rec, keep(rec.before_lunch), keep(rec.after_lunch));
}

// How did one planned reel go? ontime / late / missed, or open if there is still time
function planResult(item, section, day) {
  const due = section === 'before' ? BEFORE_LUNCH_DUE : AFTER_LUNCH_DUE;
  if (item.status === 'completed') {
    if (!item.done_at) return 'ontime';
    const d = new Date(item.done_at);
    return localDateStr(d) === day && d.getHours() * 60 + d.getMinutes() > due ? 'late' : 'ontime';
  }
  return day === localDateStr() && minutesNow() <= due ? 'open' : 'missed';
}

// Every reel in one day's plan, with its result
function plannedReels(rec) {
  if (!rec || !rec.morning_done || rec.is_shoot_day) return [];
  return [['before', rec.before_lunch], ['after', rec.after_lunch]].flatMap(([section, list]) =>
    (list || []).filter(t => t.task_id).map(t => ({ section, result: planResult(t, section, rec.update_date) })));
}

// On time = full marks, late = half, not finished = nothing
function reelPoints(list) {
  return list.reduce((sum, r) => sum + (r.result === 'ontime' ? 1 : r.result === 'late' ? 0.5 : 0), 0);
}

function perfCategory(score) {
  return score >= 90 ? { label: 'Elite', pill: 'pill-success' } : score >= 75 ? { label: 'Good', pill: 'pill-purple' }
    : score >= 60 ? { label: 'Average', pill: 'pill-warning' } : { label: 'Poor', pill: 'pill-danger' };
}

// Dashboard card for the founder and managers: what each person is doing today
function renderTodayWork() {
  const card = document.getElementById('today-work-card');
  card.style.display = isManager() ? 'block' : 'none';
  if (!isManager()) return;
  // Editors and writers, plus anyone else who filed a plan today
  const people = teamProfiles.filter(p => p.role !== 'owner' && (['editor', 'content'].includes(p.role) || todayPlan(p.name)?.morning_done)).map(p => p.name);
  const filed  = people.filter(n => todayPlan(n)?.morning_done).length;
  document.getElementById('today-work-count').textContent = `${filed}/${people.length} plans in`;
  const list = (title, items, late) => `
    <div class="plan-head" style="${late ? 'color:var(--danger);' : ''}">${title}${late ? ' · overdue' : ''}</div>
    ${(items || []).map(t => `<div class="plan-line ${t.status === 'completed' ? 'done' : ''}">${planIcon(t.status)}<span>${esc(t.task)}${t.reason ? ` <i>— ${esc(t.reason)}</i>` : ''}</span></div>`).join('') || '<div class="plan-line" style="color:var(--muted);">Nothing planned</div>'}`;
  document.getElementById('today-work-body').innerHTML = people.map(name => {
    const rec = todayPlan(name), late = overdueUpdates(rec);
    const all = rec ? [...(rec.before_lunch || []), ...(rec.after_lunch || [])] : [];
    const count = !rec?.morning_done ? '' : rec.is_shoot_day ? '' : `<span class="kanban-count">${all.filter(t => t.status === 'completed').length}/${all.length} done</span>`;
    const body = !rec?.morning_done
      ? `<span class="pill pill-danger">No plan yet</span><div class="plan-line" style="color:var(--muted);">${pendingItems().filter(t => sameName(t.owner, name)).length} pending</div>`
      : rec.is_shoot_day ? '<span class="pill pill-success">🎬 Shoot day</span>'
      : checkInPill(rec.checked_in_at) + list('Before lunch', rec.before_lunch, late.before) + list('After lunch', rec.after_lunch, late.after);
    return `<div class="kanban-col"><div class="kanban-col-title">${avBadge(name)}${count}</div>${body}</div>`;
  }).join('') || '<div class="empty-state">No team members yet.</div>';
}


// ---- 17c. DAILY PERFORMANCE (step 8) — what each editor did in a day or a month ----
// Owner and managers see every editor. An editor sees only their own work.
let perfView  = 'day'; // 'day' or 'month'
let perfDay   = '';    // YYYY-MM-DD, empty = today
let perfMonth = '';    // YYYY-MM, empty = this month

function setPerfView(view) { perfView = view; renderDailyPerf(); }
function movePerf(step) {
  if (perfView === 'day') {
    const [y, m, d] = (perfDay || localDateStr()).split('-').map(Number);
    perfDay = localDateStr(new Date(y, m - 1, d + step));
  } else {
    const [y, m] = (perfMonth || localDateStr().slice(0, 7)).split('-').map(Number);
    perfMonth = localDateStr(new Date(y, m - 1 + step, 1)).slice(0, 7);
  }
  renderDailyPerf();
}

// Everything one person did on one day: the reels they picked + any others they finished
function dayWork(name, day, rec) {
  const picked = !rec?.morning_done || rec.is_shoot_day ? [] : [['before', rec.before_lunch], ['after', rec.after_lunch]].flatMap(([section, list]) =>
    (list || []).map(t => ({ id: t.task_id, name: t.task, section, time: t.done_at, reason: t.reason, status: t.status, result: t.task_id ? planResult(t, section, day) : 'other' })));
  const extra = [...tasks, ...archivedTasks, ...posts.map(postAsTask)]
    .filter(t => sameName(t.owner, name) && ['Sent for Caption', 'Exported'].includes(t.status) && t.status_updated_at
      && localDateStr(new Date(t.status_updated_at)) === day && !picked.some(p => p.id === t.id))
    .map(t => ({ id: t.id, name: `${t.client} — ${t.name}`, time: t.status_updated_at, result: 'extra',
      note: t.status === 'Exported' ? 'Sent to Shanjeev' : 'Sent for caption' }));
  return [...picked, ...extra];
}

// Turns a list of work into counts, a score and a category
function workSummary(list) {
  const count  = result => list.filter(w => w.result === result).length;
  const judged = list.filter(w => ['ontime', 'late', 'missed'].includes(w.result));
  const score  = judged.length ? Math.round(100 * reelPoints(judged) / judged.length) : null;
  const finished = new Set(list.filter(w => ['ontime', 'late', 'extra'].includes(w.result)).map(w => w.id)).size;
  return { finished, ontime: count('ontime'), late: count('late'), missed: count('missed'), extra: count('extra'), score,
    pill: score === null ? '<span class="pill pill-neutral">No score yet</span>' : `<span class="pill ${perfCategory(score).pill}">${perfCategory(score).label} · ${score}%</span>` };
}

function workLine(w) {
  const m = {
    ontime: ['✅', 'On time',      'pill-success'],
    late:   ['🕒', 'Late',         'pill-warning'],
    missed: ['❌', 'Not finished', 'pill-danger'],
    open:   ['⏳', 'Still to do',  'pill-neutral'],
    extra:  ['➕', w.note,         'pill-info'],
    other:  [planIcon(w.status), 'Other work', 'pill-neutral'],
  }[w.result];
  const time = w.time && w.result !== 'missed' && w.result !== 'open' ? ' · ' + fmtTime(w.time) : '';
  return `<div class="work-line"><span>${m[0]}</span>
    <div style="flex:1;min-width:0;">${esc(w.name)}${w.reason ? `<div style="font-size:11px;color:var(--muted);">${esc(w.reason)}</div>` : ''}</div>
    <span class="pill ${m[2]}">${m[1]}${time}</span></div>`;
}

async function renderDailyPerf() {
  const today = localDateStr();
  const day   = perfDay || today;
  const month = perfMonth || today.slice(0, 7);
  const isDay = perfView === 'day';
  const body  = document.getElementById('daily-perf-body');

  document.getElementById('dp-day').className   = `btn btn-sm ${isDay ? 'btn-primary' : ''}`;
  document.getElementById('dp-month').className = `btn btn-sm ${isDay ? '' : 'btn-primary'}`;
  document.getElementById('dp-label').textContent = !isDay ? fmtMonth(month) : (day === today ? 'Today, ' : '') + fmt(day);
  document.getElementById('dp-next').disabled = isDay ? day >= today : month >= today.slice(0, 7);

  // Load that day or month from the database (older days aren't kept in memory)
  const [y, m] = month.split('-').map(Number);
  const from = isDay ? day : `${month}-01`;
  const to   = isDay ? day : `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
  const wanted = perfView + from;
  body.dataset.wanted = wanted;
  const { data, error } = await sb.from('daily_updates').select('*').gte('update_date', from).lte('update_date', to);
  if (body.dataset.wanted !== wanted) return; // they clicked something else while this was loading
  if (error) { body.innerHTML = `<div class="empty-state">Could not load: ${esc(error.message)}</div>`; return; }

  const people = isManager() ? peopleFor('editor') : [currentUser];
  const recOf  = (name, d) => data.find(r => r.member_name === name && r.update_date === d);
  if (!people.length) { body.innerHTML = '<div class="empty-state">No editors yet.</div>'; return; }
  body.innerHTML = isDay ? dayPerfHtml(people, day, recOf) : monthPerfHtml(people, month, today, recOf);
}

function dayPerfHtml(people, day, recOf) {
  return `<div class="perf-grid">${people.map(name => {
    const rec = recOf(name, day), work = dayWork(name, day, rec), sum = workSummary(work);
    const group = (title, list) => list.length ? `<div class="plan-head">${title}</div>${list.map(workLine).join('')}` : '';
    return `<div class="card" style="margin:0;">
      <div class="card-header"><span style="font-size:14px;font-weight:700;">${avBadge(name)}</span>${rec?.is_shoot_day ? '<span class="pill pill-success">🎬 Shoot day</span>' : sum.pill}</div>
      <div class="card-body">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:13px;">
          <strong>${sum.finished} reel${sum.finished === 1 ? '' : 's'} finished</strong>
          ${rec?.morning_done ? checkInPill(rec.checked_in_at) : '<span class="pill pill-danger">No morning plan</span>'}
        </div>
        ${group('Before lunch', work.filter(w => w.section === 'before'))}
        ${group('After lunch',  work.filter(w => w.section === 'after'))}
        ${group('Also finished (not in the plan)', work.filter(w => w.result === 'extra'))}
        ${work.length || rec?.is_shoot_day ? '' : '<div class="plan-line" style="color:var(--muted);margin-top:8px;">Nothing recorded for this day.</div>'}
      </div>
    </div>`;
  }).join('')}</div>`;
}

function monthPerfHtml(people, month, today, recOf) {
  const [y, m] = month.split('-').map(Number);
  const days = Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`).filter(d => d <= today);
  const all = people.map(name => {
    const byDay = days.map(d => ({ d, rec: recOf(name, d), work: dayWork(name, d, recOf(name, d)) }));
    return { name, byDay, sum: workSummary(byDay.flatMap(x => x.work)), plans: byDay.filter(x => x.rec?.morning_done).length };
  }).sort((a, b) => (b.sum.score ?? -1) - (a.sum.score ?? -1));

  const rows = all.map(p => `<tr>
    <td style="font-weight:600;">${avBadge(p.name)}</td><td>${p.sum.pill}</td>
    <td style="font-weight:800;font-size:15px;">${p.sum.finished}</td>
    <td style="color:var(--success);font-weight:700;">${p.sum.ontime}</td>
    <td style="color:var(--warning);font-weight:700;">${p.sum.late}</td>
    <td style="color:var(--danger);font-weight:700;">${p.sum.missed}</td>
    <td>${p.sum.extra}</td><td>${p.plans}</td></tr>`).join('');

  // Day-by-day list for each person, newest first
  const details = all.map(p => {
    const list = p.byDay.filter(x => x.work.length || x.rec?.is_shoot_day).reverse();
    return `<details class="card fold" style="padding:0 18px;" ${all.length === 1 ? 'open' : ''}>
      <summary>${esc(p.name)} — day by day</summary>
      ${list.map(x => `<div style="padding-bottom:12px;">
        <div class="plan-head">${new Date(x.d + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</div>
        ${x.rec?.is_shoot_day ? '<div class="work-line">🎬 Shoot day</div>' : ''}${x.work.map(workLine).join('')}
      </div>`).join('') || '<div class="empty-state">Nothing recorded this month.</div>'}
    </details>`;
  }).join('');

  return `<div class="card"><div class="tbl-wrap"><table>
      <thead><tr><th>Editor</th><th>Category</th><th>Reels Finished</th><th>On Time</th><th>Late</th><th>Not Finished</th><th>Not In Plan</th><th>Days With Plan</th></tr></thead>
      <tbody>${rows}</tbody></table></div></div>${details}`;
}


// ---- 18. PERFORMANCE TRACKING (owner only) ----

// Days with reels picked in the morning plan:
//   10 pts for the plan + 90 pts shared between the picked reels (on time = full, late = half, not finished = 0)
// Days without picked reels (older days) keep the earlier rule:
//   each reel = 30pts (15 sent for caption + 15 exported), max 3 reels = 90pts + 10pts daily update
function calcDayScore(name, dayStr) {
  // Shoot day = automatic 100 points
  if (dailyUpdates.some(d => d.member_name === name && d.update_date === dayStr && d.is_shoot_day)) return 100;
  const reels = plannedReels(dailyUpdates.find(d => d.member_name === name && d.update_date === dayStr));
  if (reels.length) return Math.round(10 + 90 * reelPoints(reels) / reels.length);
  const mLow    = name.trim().toLowerCase();
  const exported = tasks.filter(t => t.owner?.trim().toLowerCase() === mLow && t.status === 'Exported' && expDate(t).startsWith(dayStr)).length
                 + posts.filter(p => p.assigned_editor?.trim().toLowerCase() === mLow && p.caption_status === 'Exported' && expDate(p).startsWith(dayStr)).length;
  const caption  = tasks.filter(t => t.owner?.trim().toLowerCase() === mLow && t.status === 'Sent for Caption' && expDate(t).startsWith(dayStr)).length
                 + posts.filter(p => p.assigned_editor?.trim().toLowerCase() === mLow && p.caption_status === 'Sent for Caption' && expDate(p).startsWith(dayStr)).length;
  const duDone   = dailyUpdates.some(d => d.member_name === name && d.update_date === dayStr && d.morning_done);
  return Math.min(100, (caption * 15) + (exported * 15) + (duDone ? 10 : 0));
}

function getMemberStats(name) {
  const now       = new Date();
  const todayStr  = now.toISOString().split('T')[0];
  const monthPfx  = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
  const lmDate    = new Date(now.getFullYear(), now.getMonth()-1, 1);
  const lastMPfx  = `${lmDate.getFullYear()}-${String(lmDate.getMonth()+1).padStart(2,'0')}`;
  const mLow      = name.trim().toLowerCase();

  // Build 30-day score array
  const days = Array.from({length:30}, (_,i) => {
    const d = new Date(Date.now() - i * 86400000);
    return d.toISOString().split('T')[0];
  });
  const scores = days.map(d => ({ date: d, score: calcDayScore(name, d) }));

  const todayScore   = scores[0].score;
  const weekScore    = Math.round(arrAvg(scores.slice(0,7).map(s=>s.score)));
  const lastWeekScore= Math.round(arrAvg(scores.slice(7,14).map(s=>s.score)));
  const monthScores  = scores.filter(s => s.date.startsWith(monthPfx));
  const lastMScores  = scores.filter(s => s.date.startsWith(lastMPfx));
  const monthScore   = Math.round(arrAvg(monthScores.map(s=>s.score)));
  const lastMScore   = Math.round(arrAvg(lastMScores.map(s=>s.score)));

  const weekImprove  = lastWeekScore ? Math.round(((weekScore - lastWeekScore) / lastWeekScore) * 100) : null;
  const monthImprove = lastMScore    ? Math.round(((monthScore - lastMScore)   / lastMScore)    * 100) : null;

  const todayExported = tasks.filter(t => t.owner?.trim().toLowerCase() === mLow && t.status === 'Exported' && expDate(t).startsWith(todayStr)).length
                      + posts.filter(p => p.assigned_editor?.trim().toLowerCase() === mLow && p.caption_status === 'Exported' && expDate(p).startsWith(todayStr)).length;
  const monthExported = tasks.filter(t => t.owner?.trim().toLowerCase() === mLow && t.status === 'Exported' && expDate(t).startsWith(monthPfx)).length
                      + posts.filter(p => p.assigned_editor?.trim().toLowerCase() === mLow && p.caption_status === 'Exported' && expDate(p).startsWith(monthPfx)).length;
  // Current month only
  const overdue  = tasks.filter(t => t.owner?.trim().toLowerCase() === mLow && t.status !== 'Exported' && !t.done && t.deadline && t.deadline < todayStr && inCurrentMonth(t)).length;
  const active   = tasks.filter(t => t.owner?.trim().toLowerCase() === mLow && t.status !== 'Exported' && !t.done && inCurrentMonth(t)).length;
  const duToday  = dailyUpdates.some(d => d.member_name === name && d.update_date === todayStr && d.morning_done);

  // Flags
  const flags = [];
  if (!duToday) flags.push({ label:'No Update', type:'warning' });
  const noExpLast2 = [0,1].every(i => {
    const d = days[i];
    return tasks.filter(t => t.owner?.trim().toLowerCase() === mLow && t.status === 'Exported' && expDate(t).startsWith(d)).length
         + posts.filter(p => p.assigned_editor?.trim().toLowerCase() === mLow && p.caption_status === 'Exported' && expDate(p).startsWith(d)).length === 0;
  });
  if (noExpLast2) flags.push({ label:'Low Output', type:'danger' });
  if (overdue > 2) flags.push({ label:'At Risk', type:'danger' });
  if (weekImprove !== null && weekImprove < 0) flags.push({ label:'Declining', type:'warning' });

  const label      = todayScore >= 90 ? 'Elite' : todayScore >= 75 ? 'Good' : todayScore >= 60 ? 'Average' : 'Poor';
  const labelColor = todayScore >= 90 ? 'var(--success)' : todayScore >= 75 ? 'var(--p700)' : todayScore >= 60 ? 'var(--warning)' : 'var(--danger)';
  const scoreColor = s => s >= 90 ? 'var(--success)' : s >= 75 ? 'var(--p700)' : s >= 60 ? 'var(--warning)' : 'var(--danger)';

  return { name, todayScore, weekScore, lastWeekScore, monthScore, weekImprove, monthImprove,
    todayExported, monthExported, overdue, active, duToday, flags, label, labelColor, scoreColor,
    last7: scores.slice(0,7).reverse() };
}

function renderPerformance() {
  const members = teamProfiles.filter(p => p.role === 'editor').map(p => p.name);
  if (!members.length) {
    document.getElementById('performance-body').innerHTML = '<div class="empty-state">No team members yet.</div>';
    return;
  }

  const all = members.map(getMemberStats);

  function impBadge(pct) {
    if (pct === null) return '<span style="color:var(--muted);">—</span>';
    const col = pct >= 0 ? 'var(--success)' : 'var(--danger)';
    return `<span style="color:${col};font-weight:700;">${pct >= 0 ? '↑' : '↓'} ${Math.abs(pct)}%</span>`;
  }
  function flagBadges(flags) {
    return flags.map(f => `<span class="pill ${f.type==='danger'?'pill-danger':'pill-warning'}" style="font-size:10px;">${f.label}</span>`).join(' ');
  }
  function scoreBar(score, sc) {
    return `<div style="display:flex;align-items:center;gap:6px;">
      <div style="flex:1;height:6px;background:var(--border);border-radius:3px;">
        <div style="width:${score}%;height:6px;background:${sc(score)};border-radius:3px;"></div>
      </div>
      <span style="font-size:12px;font-weight:700;color:${sc(score)};min-width:24px;">${score}</span>
    </div>`;
  }

  // Score cards
  const cards = all.map(s => `
    <div class="card" style="flex:1;min-width:190px;cursor:pointer;" onclick="showPerfDetail('${s.name}')">
      <div class="card-body" style="padding:14px;">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px;">
          <div style="width:38px;height:38px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:16px;background:${memberBg(s.name)};color:${memberFg(s.name)};">${memberEmoji(s.name)}</div>
          <div>
            <div style="font-weight:700;font-size:14px;">${s.name}</div>
            <div style="font-size:11px;color:${s.labelColor};font-weight:700;">Today: ${s.label}</div>
          </div>
          ${s.flags.length ? `<div style="margin-left:auto;">${flagBadges(s.flags)}</div>` : ''}
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:10px;">
          <div style="text-align:center;background:var(--bg);border-radius:6px;padding:8px 4px;">
            <div style="font-size:20px;font-weight:800;color:${s.scoreColor(s.todayScore)};">${s.todayScore}</div>
            <div style="font-size:9px;color:var(--muted);font-weight:700;text-transform:uppercase;">Today</div>
          </div>
          <div style="text-align:center;background:var(--bg);border-radius:6px;padding:8px 4px;">
            <div style="font-size:20px;font-weight:800;color:${s.scoreColor(s.weekScore)};">${s.weekScore}</div>
            <div style="font-size:9px;color:var(--muted);font-weight:700;text-transform:uppercase;">Week</div>
          </div>
          <div style="text-align:center;background:var(--bg);border-radius:6px;padding:8px 4px;">
            <div style="font-size:20px;font-weight:800;color:${s.scoreColor(s.monthScore)};">${s.monthScore}</div>
            <div style="font-size:9px;color:var(--muted);font-weight:700;text-transform:uppercase;">Month</div>
          </div>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--muted);">
          <span>Week ${impBadge(s.weekImprove)}</span>
          <span>${s.todayExported} exported today</span>
        </div>
      </div>
    </div>`).join('');

  // Table
  const tableRows = all.map(s => `<tr onclick="showPerfDetail('${s.name}')" style="cursor:pointer;">
    <td style="font-weight:600;">${memberEmoji(s.name)} ${s.name}</td>
    <td><span style="font-size:18px;font-weight:800;color:${s.scoreColor(s.todayScore)};">${s.todayScore}</span></td>
    <td><span style="font-size:18px;font-weight:800;color:${s.scoreColor(s.weekScore)};">${s.weekScore}</span></td>
    <td><span style="font-size:18px;font-weight:800;color:${s.scoreColor(s.monthScore)};">${s.monthScore}</span></td>
    <td>${impBadge(s.weekImprove)}</td>
    <td style="font-weight:700;font-size:15px;">${s.monthExported}</td>
    <td><span style="color:${s.labelColor};font-weight:700;">${s.label}</span>${s.flags.length ? ' ' + flagBadges(s.flags) : ''}</td>
  </tr>`).join('');

  const howPoints = `
    <div class="card" style="margin-bottom:16px;">
      <div class="card-header"><span class="card-title">💡 How Points Work</span></div>
      <div class="card-body" style="padding:14px 16px;">
        <div style="display:flex;flex-wrap:wrap;gap:24px;">
          <div>
            <div style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;margin-bottom:8px;">Reels picked in the morning (90 pts)</div>
            <div style="display:flex;flex-direction:column;gap:6px;font-size:13px;">
              <div><strong style="color:var(--success);">Full</strong> — finished on time (2:30 PM / 6:00 PM)</div>
              <div><strong style="color:var(--warning);">Half</strong> — finished late</div>
              <div><strong style="color:var(--danger);">Zero</strong> — not finished that day</div>
              <div style="margin-top:4px;padding:8px 10px;background:var(--bg);border-radius:6px;font-size:12px;color:var(--muted);">
                The 90 pts are shared equally between the picked reels.<br>Editors must pick at least ${MIN_REELS_PER_DAY} a day (or all they have, if fewer).<br>Finished = sent for caption or sent to Shanjeev.<br>
                Days with no reels picked: 30 pts per reel done, as before.
              </div>
            </div>
          </div>
          <div>
            <div style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;margin-bottom:8px;">Daily Update</div>
            <div style="display:flex;flex-direction:column;gap:6px;">
              <div style="display:flex;align-items:center;gap:10px;font-size:13px;"><span style="display:inline-block;width:36px;text-align:right;font-weight:800;color:var(--p700);">+10</span> Morning plan submitted</div>
              <div style="margin-top:4px;padding:8px 10px;background:var(--bg);border-radius:6px;font-size:12px;color:var(--muted);">
                90 + 10 = <strong style="color:var(--success);">100 pts max</strong>
              </div>
            </div>
          </div>
          <div>
            <div style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;margin-bottom:8px;">Labels</div>
            <div style="display:flex;flex-direction:column;gap:5px;">
              <div style="font-size:13px;"><span style="color:var(--success);font-weight:700;">Elite</span> &nbsp;— 90–100</div>
              <div style="font-size:13px;"><span style="color:var(--p700);font-weight:700;">Good</span> &nbsp;&nbsp;— 75–89</div>
              <div style="font-size:13px;"><span style="color:var(--warning);font-weight:700;">Average</span> — 60–74</div>
              <div style="font-size:13px;"><span style="color:var(--danger);font-weight:700;">Poor</span> &nbsp;&nbsp;— below 60</div>
            </div>
          </div>
          <div>
            <div style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;margin-bottom:8px;">Auto Flags</div>
            <div style="display:flex;flex-direction:column;gap:5px;">
              <div style="font-size:13px;"><span class="pill pill-warning" style="font-size:10px;">No Update</span> &nbsp;daily plan not submitted</div>
              <div style="font-size:13px;"><span class="pill pill-danger"  style="font-size:10px;">Low Output</span> &nbsp;0 exports for 2 days</div>
              <div style="font-size:13px;"><span class="pill pill-danger"  style="font-size:10px;">At Risk</span> &nbsp;&nbsp;&nbsp;more than 2 overdue</div>
              <div style="font-size:13px;"><span class="pill pill-warning" style="font-size:10px;">Declining</span> &nbsp;week score below last week</div>
            </div>
          </div>
        </div>
      </div>
    </div>`;

  // Reels picked vs finished, with each person's category
  const planRows = members.map(name => {
    const reels = dailyUpdates.filter(d => d.member_name === name).flatMap(plannedReels).filter(r => r.result !== 'open');
    const count = result => reels.filter(r => r.result === result).length;
    const pct   = list => list.length ? Math.round(100 * reelPoints(list) / list.length) : null;
    const show  = n => n === null ? '—' : n + '%';
    const score = pct(reels), cat = score === null ? null : perfCategory(score);
    return { score, html: `<tr>
      <td style="font-weight:600;">${avBadge(name)}</td>
      <td>${cat ? `<span class="pill ${cat.pill}">${cat.label}</span>` : '<span class="pill pill-neutral">No plans yet</span>'}</td>
      <td style="font-weight:800;font-size:15px;">${show(score)}</td>
      <td>${reels.length}</td>
      <td style="color:var(--success);font-weight:700;">${count('ontime')}</td>
      <td style="color:var(--warning);font-weight:700;">${count('late')}</td>
      <td style="color:var(--danger);font-weight:700;">${count('missed')}</td>
      <td>${show(pct(reels.filter(r => r.section === 'before')))}</td>
      <td>${show(pct(reels.filter(r => r.section === 'after')))}</td>
    </tr>` };
  }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1)).map(r => r.html).join('');
  const planCard = `
    <div class="card" style="margin-bottom:16px;">
      <div class="card-header"><span class="card-title">🎯 Category — reels picked vs finished (last 30 days)</span></div>
      <div class="tbl-wrap"><table>
        <thead><tr><th>Editor</th><th>Category</th><th>Score</th><th>Reels Picked</th><th>On Time</th><th>Late</th><th>Not Finished</th><th>Before Lunch</th><th>After Lunch</th></tr></thead>
        <tbody>${planRows}</tbody>
      </table></div>
    </div>`;

  document.getElementById('performance-body').innerHTML = `
    ${planCard}
    <div style="display:flex;flex-wrap:wrap;gap:16px;margin-bottom:20px;">${cards}</div>
    ${howPoints}
    <div class="card" style="margin-bottom:16px;">
      <div class="card-header"><span class="card-title">📊 Performance Table</span></div>
      <div class="card-body" style="padding:0;overflow-x:auto;">
        <table class="tbl">
          <thead><tr>
            <th>Member</th><th>Today</th><th>Week Avg</th><th>Month Avg</th><th>Improvement</th><th>Exported (Month)</th><th>Today's Status</th>
          </tr></thead>
          <tbody>${tableRows}</tbody>
        </table>
      </div>
    </div>
    <div id="perf-detail-card" style="display:none;"></div>`;
}

function showPerfDetail(name) {
  const s = getMemberStats(name);

  function scoreBar(score) {
    return `<div style="display:flex;align-items:center;gap:8px;">
      <div style="flex:1;height:8px;background:var(--border);border-radius:4px;">
        <div style="width:${score}%;height:8px;background:${s.scoreColor(score)};border-radius:4px;"></div>
      </div>
      <span style="font-size:13px;font-weight:800;color:${s.scoreColor(score)};min-width:28px;">${score}</span>
    </div>`;
  }

  const barH = 56;
  const miniChart = `<div style="display:flex;align-items:flex-end;gap:3px;height:${barH}px;">
    ${s.last7.map(d => {
      const h = Math.max(3, Math.round((d.score / 100) * barH));
      const dayName = new Date(d.date + 'T00:00:00').toLocaleDateString('en-IN', { weekday:'short' });
      const isToday = d.date === new Date().toISOString().split('T')[0];
      return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:2px;">
        <div style="font-size:9px;font-weight:${isToday?'700':'400'};color:${isToday?'var(--p700)':'var(--muted)'};">${d.score}</div>
        <div style="width:100%;height:${h}px;background:${s.scoreColor(d.score)};border-radius:3px 3px 0 0;" title="${d.score}"></div>
        <div style="font-size:9px;color:var(--muted);">${dayName}</div>
      </div>`;
    }).join('')}
  </div>`;

  const card = document.getElementById('perf-detail-card');
  card.style.display = 'block';
  card.innerHTML = `<div class="card">
    <div class="card-header">
      <span class="card-title">${memberEmoji(name)} ${name} — Detail</span>
      <button class="btn btn-sm" onclick="document.getElementById('perf-detail-card').style.display='none'">✕</button>
    </div>
    <div class="card-body">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:24px;flex-wrap:wrap;">
        <div>
          <div style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;margin-bottom:10px;">Score Breakdown</div>
          <div style="margin-bottom:10px;"><div style="font-size:11px;color:var(--muted);margin-bottom:4px;">Today</div>${scoreBar(s.todayScore)}</div>
          <div style="margin-bottom:10px;"><div style="font-size:11px;color:var(--muted);margin-bottom:4px;">This Week (avg)</div>${scoreBar(s.weekScore)}</div>
          <div style="margin-bottom:10px;"><div style="font-size:11px;color:var(--muted);margin-bottom:4px;">This Month (avg)</div>${scoreBar(s.monthScore)}</div>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-top:16px;">
            <div style="text-align:center;background:var(--bg);border-radius:8px;padding:10px;">
              <div style="font-size:18px;font-weight:800;">${s.active}</div>
              <div style="font-size:10px;color:var(--muted);">Active</div>
            </div>
            <div style="text-align:center;background:var(--bg);border-radius:8px;padding:10px;">
              <div style="font-size:18px;font-weight:800;color:var(--success);">${s.monthExported}</div>
              <div style="font-size:10px;color:var(--muted);">Exported</div>
            </div>
            <div style="text-align:center;background:var(--bg);border-radius:8px;padding:10px;">
              <div style="font-size:18px;font-weight:800;${s.overdue?'color:var(--danger)':''}">${s.overdue}</div>
              <div style="font-size:10px;color:var(--muted);">Overdue</div>
            </div>
          </div>
        </div>
        <div>
          <div style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;margin-bottom:10px;">Last 7 Days</div>
          ${miniChart}
          <div style="margin-top:14px;">
            <div style="font-size:12px;color:var(--muted);margin-bottom:4px;">Daily update today: <strong>${s.duToday?'✅ Submitted':'❌ Not submitted'}</strong></div>
            <div style="font-size:12px;color:var(--muted);margin-bottom:4px;">Week vs last week: <strong>${s.weekImprove!==null?(s.weekImprove>=0?'+':'')+s.weekImprove+'%':'—'}</strong></div>
            <div style="font-size:12px;color:var(--muted);">Month improvement: <strong>${s.monthImprove!==null?(s.monthImprove>=0?'+':'')+s.monthImprove+'%':'—'}</strong></div>
          </div>
          ${s.flags.length ? `<div style="margin-top:14px;"><div style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;margin-bottom:6px;">Flags</div><div style="display:flex;flex-wrap:wrap;gap:6px;">${s.flags.map(f=>`<span class="pill ${f.type==='danger'?'pill-danger':'pill-warning'}">${f.label}</span>`).join('')}</div></div>` : `<div style="margin-top:14px;"><span class="pill pill-success">No issues ✓</span></div>`}
        </div>
      </div>
    </div>
  </div>`;
  card.scrollIntoView({ behavior:'smooth', block:'nearest' });
}


// ---- 18. DAILY UPDATE ----

let _duEditMode = false;

// Fewest reels an editor must pick each morning (change this number to change the rule)
const MIN_REELS_PER_DAY = 3;

// How many this person must pick: 3 reels, or all they have if fewer than 3.
// Reels waiting for a caption don't count, and reels already finished today do.
// Writers only need to pick one script.
function reelTarget(doneReels) {
  const free   = myPendingItems().filter(t => t.status !== 'Sent for Caption' || t.caption_done);
  const videos = free.filter(t => !isScript(t)).length;
  return videos ? Math.min(MIN_REELS_PER_DAY, videos + doneReels) : free.length && !doneReels ? 1 : 0;
}

// -- Morning form: "+ Add reel" (brand → reel) and "+ Add separate task", before and after lunch --

// Reels this person can choose: their own pending ones + ones nobody has been given yet
function choosableReels() {
  const free = currentProfile?.role === 'content' ? tasks.filter(t => isScript(t) && videoStage(t) === 'To Assign') : reelsToPick();
  const done = planDoneIds(todayPlan(currentUser));
  return [...myPendingItems(), ...free].filter(t => !done.includes(t.id))
    .sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'));
}
function planDoneIds(rec) {
  return [...(rec?.before_lunch || []), ...(rec?.after_lunch || [])].filter(t => t.task_id && t.status === 'completed').map(t => t.task_id);
}
function waitingForCaption(t) { return t.status === 'Sent for Caption' && !t.caption_done; }

function planFormHtml(todayRec) {
  const done   = planDoneIds(todayRec).length;
  const target = reelTarget(done);
  const box = (when, title) => `
    <div class="plan-box">
      <div class="plan-box-title">${title}</div>
      <div id="plan-${when}"></div>
      <div class="btn-row">
        <button class="btn btn-sm btn-primary" onclick="addPlanReel('${when}')">+ Add reel</button>
        <button class="btn btn-sm" onclick="addPlanTask('${when}')">+ Add separate task</button>
      </div>
    </div>`;
  return `
    <div style="font-size:13px;font-weight:600;color:var(--p800);margin-bottom:8px;">What will you finish today?
      ${target ? `<span style="color:var(--danger);">Pick at least ${target} reel${target > 1 ? 's' : ''}</span>` : ''}
      ${done ? `<span style="color:var(--success);"> · ✅ ${done} already finished today</span>` : ''}
    </div>
    <div class="plan-boxes">${box('before', '☀️ Before Lunch')}${box('after', '🌤️ After Lunch')}</div>`;
}

// Puts a saved plan or draft back into the form
function fillPlanForm(todayRec) {
  if (!document.getElementById('plan-before')) return; // the form isn't on screen
  const reels = choosableReels();
  [['before', todayRec?.before_lunch], ['after', todayRec?.after_lunch]].forEach(([when, list]) => {
    (list || []).forEach(t => {
      if (!t.task_id) addPlanTask(when, t.task);
      else if (reels.some(r => r.id === t.task_id)) addPlanReel(when, t.task_id);
    });
    if (!document.getElementById('plan-' + when).children.length && reels.length) addPlanReel(when); // start with one empty line
  });
}

function addPlanReel(when, reelId = '') {
  const reels = choosableReels();
  if (!reels.length) { toast('No reels to choose right now — add a separate task.'); return; }
  const brands = [...new Set(reels.map(t => (t.client || '').trim()))].sort();
  const chosen = reels.find(t => t.id === reelId);
  const brand  = chosen ? chosen.client.trim() : brands.length === 1 ? brands[0] : '';
  const row = document.createElement('div');
  row.className = 'plan-row';
  row.innerHTML = `
    <select class="plan-brand" onchange="fillPlanReels(this.parentElement)">
      <option value="">Choose brand</option>
      ${brands.map(b => `<option value="${esc(b)}" ${b === brand ? 'selected' : ''}>${esc(b)}</option>`).join('')}
    </select>
    <select class="plan-reel"></select>
    <button class="btn btn-sm btn-danger" title="Remove" onclick="this.parentElement.remove()">✕</button>`;
  document.getElementById('plan-' + when).appendChild(row);
  fillPlanReels(row, reelId);
}

// The second dropdown only shows reels of the chosen brand
function fillPlanReels(row, reelId = '') {
  const brand = row.querySelector('.plan-brand').value;
  const note  = t => !t.owner ? 'not assigned yet' : changesAsked(t) ? 'changes needed' : waitingForCaption(t) ? 'waiting for caption' : '';
  row.querySelector('.plan-reel').innerHTML = `<option value="">${brand ? 'Choose reel' : 'Choose brand first'}</option>`
    + choosableReels().filter(t => brand && (t.client || '').trim() === brand).map(t =>
      `<option value="${t.id}" ${t.id === reelId ? 'selected' : ''}>${esc([t.name, t.deadline ? 'due ' + fmt(t.deadline) : '', note(t)].filter(Boolean).join(' · '))}</option>`).join('');
}

function addPlanTask(when, text = '') {
  const row = document.createElement('div');
  row.className = 'plan-row';
  row.innerHTML = `
    <input class="plan-task" placeholder="Type the task" value="${esc(text)}">
    <button class="btn btn-sm btn-danger" title="Remove" onclick="this.parentElement.remove()">✕</button>`;
  document.getElementById('plan-' + when).appendChild(row);
  if (!text) row.querySelector('input').focus();
}

// Reads the morning form. Anything already in today's plan keeps its status.
function readMorningForm() {
  const rec  = todayPlan(currentUser);
  const old  = [...(rec?.before_lunch || []), ...(rec?.after_lunch || [])];
  const work = choosableReels();
  const section = (when, oldList) => {
    const items = (oldList || []).filter(t => t.task_id && t.status === 'completed');
    document.querySelectorAll(`#plan-${when} .plan-row`).forEach(row => {
      const id   = row.querySelector('.plan-reel')?.value;
      const text = row.querySelector('.plan-task')?.value.trim();
      if (id) {
        const t = work.find(x => x.id === id);
        items.push(old.find(x => x.task_id === id) || { task: t ? `${t.client} — ${t.name}` : 'Reel', task_id: id, status: '', reason: '' });
      } else if (text) {
        items.push(old.find(x => !x.task_id && x.task === text) || { task: text, status: '', reason: '' });
      }
    });
    return items;
  };
  return { before: section('before', rec?.before_lunch), after: section('after', rec?.after_lunch) };
}

// Reels nobody had yet become this person's when they submit their plan
async function takeChosenReels(ids) {
  for (const id of ids) {
    const t = tasks.find(x => x.id === id);
    if (!t || sameName(t.owner, currentUser)) continue;
    let taken = !!t.owner;
    if (!taken) {
      _markLocalWrite();
      // Only succeeds if nobody else was given it a moment earlier
      const { data, error } = await sb.from('tasks').update({ owner: currentUser }).eq('id', id).is('owner', null).select();
      if (error) { toast('Update failed: ' + error.message); return false; }
      taken = !data.length;
      if (!taken) tasks = tasks.map(x => x.id === id ? { ...x, owner: currentUser } : x);
    }
    if (taken) { toast(`"${t.name}" was just given to someone else — choose another reel.`); return false; }
  }
  updateStageBadges();
  return true;
}

function renderDailyUpdate() {
  const todayStr  = new Date().toISOString().split('T')[0];
  const yesterStr = new Date(Date.now() - 86400000).toISOString().split('T')[0];

  const todayRec  = dailyUpdates.find(d => d.member_name === currentUser && d.update_date === todayStr);
  const yesterRec = dailyUpdates.find(d => d.member_name === currentUser && d.update_date === yesterStr);

  const dateLabel = new Date(todayStr + 'T00:00:00').toLocaleDateString('en-IN', { weekday:'long', day:'numeric', month:'long' });
  document.getElementById('daily-sub').textContent = dateLabel;

  // Founder doesn't file attendance — show the team's attendance and work instead
  if (currentProfile?.role === 'owner') { renderAttendanceOverview(todayStr); return; }

  // Carry-overs: tasks from yesterday that weren't completed
  const carryovers = [];
  if (yesterRec) {
    [...(yesterRec.before_lunch||[]), ...(yesterRec.after_lunch||[])].forEach(t => {
      if (t.status !== 'completed' && (!t.task_id || myPendingItems().some(x => x.id === t.task_id))) carryovers.push(t.task);
    });
  }

  let html = '';

  if (!todayRec || !todayRec.morning_done || _duEditMode) {
    // Morning plan form
    const carryHtml = carryovers.length ? `
      <div style="margin-bottom:16px;background:#fef9c3;border:1px solid #fde047;border-radius:8px;padding:12px;">
        <div style="font-size:11px;font-weight:700;color:#92400e;text-transform:uppercase;margin-bottom:8px;">⚠ Carry-Over from Yesterday — Include if still pending</div>
        ${carryovers.map(t => `<div style="font-size:13px;padding:3px 0;color:#78350f;">• ${esc(t)}</div>`).join('')}
      </div>` : '';

    const hasDraft = !!(todayRec?.before_lunch?.length || todayRec?.after_lunch?.length);

    html = `
      <div class="card" style="border:2px solid var(--p400);">
        <div class="card-header">
          <span class="card-title">🌅 ${_duEditMode ? 'Edit Morning Plan' : 'Morning Plan'} <span style="font-size:12px;color:var(--muted);font-weight:400;">${_duEditMode ? '' : '(fill within 5 minutes of starting work)'}</span></span>
          ${_duEditMode ? '<span class="pill pill-warning">Editing</span>' : hasDraft ? '<span class="pill pill-neutral">Draft saved</span>' : '<span class="pill pill-warning">Not submitted</span>'}
        </div>
        <div class="card-body">
          ${carryHtml}
          <div class="fg" style="margin-bottom:14px;">
            <label>Day Type</label>
            <select id="du-day-type" onchange="toggleShootDay()" style="font-size:13px;padding:8px 12px;border-radius:8px;border:1px solid var(--border);background:var(--surface);width:100%;max-width:260px;">
              <option value="regular">Regular Day</option>
              <option value="shoot">🎬 Shoot Day</option>
            </select>
          </div>
          <div id="du-task-section">
            ${planFormHtml(todayRec)}
          </div>
          <div id="du-shoot-notice" style="display:none;background:#ecfdf5;border:1px solid #6ee7b7;border-radius:8px;padding:14px;margin-bottom:8px;">
            <div style="font-size:14px;font-weight:600;color:#065f46;">🎬 Shoot Day — 100 points will be awarded automatically</div>
            <div style="font-size:12px;color:#047857;margin-top:4px;">No tasks needed. Just submit to mark your attendance.</div>
          </div>
          <div style="display:flex;gap:10px;margin-top:8px;flex-wrap:wrap;">
            <button class="btn btn-primary" onclick="saveMorningPlan()">${_duEditMode ? 'Save Changes' : 'Mark Attendance & Submit Plan'}</button>
            ${_duEditMode ? '<button class="btn" onclick="_duEditMode=false;renderDailyUpdate()">Cancel</button>' : '<button class="btn" onclick="saveMorningDraft()">Save for Now</button>'}
          </div>
        </div>
      </div>`;
  } else if (todayRec.is_shoot_day) {
    // Shoot day — no task list needed
    html = `
      <div class="card" style="border:2px solid #6ee7b7;">
        <div class="card-header">
          <span class="card-title">🎬 Shoot Day</span>
          <span class="pill pill-success">Morning submitted ✓</span>
        </div>
        <div class="card-body">
          <div style="background:#ecfdf5;border-radius:8px;padding:16px;text-align:center;">
            <div style="font-size:24px;margin-bottom:6px;">🎬</div>
            <div style="font-size:15px;font-weight:700;color:#065f46;">Shoot Day — 100 Points</div>
            <div style="font-size:13px;color:#047857;margin-top:4px;">Great work on the shoot! No EOD tasks required.</div>
          </div>
        </div>
      </div>`;
  } else {
    // Plan submitted — show tasks with EOD dropdowns
    const before = todayRec.before_lunch || [];
    const after  = todayRec.after_lunch  || [];

    const eodDoneComp  = [...before,...after].filter(t => t.status === 'completed').length;
    const eodDoneTotal = before.length + after.length;

    const taskRow = (t, section, idx) => {
      // A picked reel: finished ones are ticked, others can be moved on from here
      const work = t.task_id && myPendingItems().find(x => x.id === t.task_id);
      if (t.task_id && t.status === 'completed') {
        return `<div style="padding:8px 0;border-bottom:1px solid var(--border);display:flex;align-items:center;gap:8px;">
          <div style="flex:1;font-size:13px;font-weight:500;">🎬 ${esc(t.task)}</div>
          <span class="pill pill-success">✅ Finished${t.done_at ? ' ' + fmtTime(t.done_at) : ''}</span>
        </div>`;
      }
      const showReason = t.status === 'not_done' || t.status === 'in_progress';
      return `<div style="padding:8px 0;border-bottom:1px solid var(--border);">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <div style="flex:1;font-size:13px;font-weight:500;min-width:120px;">${t.task_id ? '🎬 ' : ''}${esc(t.task)}</div>
          ${work ? nextEditButtons(work, work.caption_done, work._isPost ? 'updatePostStatus' : 'updateTaskStatus') : ''}
          <select id="eod-status-${section}-${idx}" onchange="onEodStatusChange('${section}',${idx})"
            style="font-size:12px;padding:5px 8px;border-radius:6px;border:1px solid var(--border);">
            <option value="">— Status —</option>
            ${work ? '' : `<option value="completed"  ${t.status==='completed' ?'selected':''}>✅ Completed</option>`}
            <option value="in_progress"${t.status==='in_progress'?'selected':''}>🔄 In Progress</option>
            <option value="not_done"   ${t.status==='not_done'  ?'selected':''}>❌ Not Done</option>
          </select>
        </div>
        <div id="eod-reason-wrap-${section}-${idx}" style="display:${showReason?'block':'none'};margin-top:6px;">
          <input type="text" id="eod-reason-${section}-${idx}" value="${t.reason||''}"
            placeholder="Reason (required if not done / in progress)"
            style="width:100%;font-size:12px;padding:6px 10px;border-radius:6px;border:1px solid var(--border);box-sizing:border-box;">
        </div>
      </div>`;
    };

    html = `
      <div class="card">
        <div class="card-header">
          <span class="card-title">🌅 Today's Plan</span>
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="pill pill-success">Morning plan submitted ✓</span>
            <button class="btn btn-sm" onclick="_duEditMode=true;renderDailyUpdate()" style="font-size:11px;">Edit Plan</button>
          </div>
        </div>
        <div class="card-body">
          <div style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;margin-bottom:4px;">Before Lunch</div>
          ${before.length ? before.map((t,i) => taskRow(t,'before',i)).join('') : '<div class="empty-state" style="margin:8px 0;">No tasks added</div>'}
          <div style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;margin:16px 0 4px;">After Lunch</div>
          ${after.length ? after.map((t,i) => taskRow(t,'after',i)).join('') : '<div class="empty-state" style="margin:8px 0;">No tasks added</div>'}
          <div style="margin-top:16px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <button class="btn btn-primary" onclick="saveEodUpdate()">Submit EOD Update</button>
            <button class="btn" onclick="saveEodProgress()">Save for Now</button>
            ${todayRec.eod_done ? `<span class="pill pill-success">EOD submitted — ${eodDoneComp}/${eodDoneTotal} completed</span>` : ''}
          </div>
        </div>
      </div>`;
  }

  // Monthly history section (always shown below the daily form)
  html += `
    <div class="card" style="margin-top:16px;">
      <div class="card-header">
        <span class="card-title">📅 Monthly History</span>
        <div style="display:flex;align-items:center;gap:6px;">
          <button class="btn btn-sm" onclick="dailyMonthPrev()">&#9664;</button>
          <span id="daily-month-label" style="font-size:13px;font-weight:600;min-width:100px;text-align:center;">${fmtMonth(dailyMonthView)}</span>
          <button class="btn btn-sm" onclick="dailyMonthNext()">&#9654;</button>
        </div>
      </div>
      <div class="card-body" style="padding:0;overflow-x:auto;" id="daily-month-body">
        <div class="loading"><div class="spinner"></div>Loading...</div>
      </div>
    </div>`;

  // Attendance time banner
  const myRec = dailyUpdates.find(d => d.member_name === currentUser && d.update_date === new Date().toISOString().split('T')[0]);
  if (myRec?.checked_in_at) {
    const late = isLateCheckIn(myRec.checked_in_at);
    html = `<div class="alert-row" style="background:${late ? '#fee2e2' : '#ecfdf5'};border-radius:8px;margin-bottom:12px;">
      <div style="font-size:13px;font-weight:600;color:${late ? '#b91c1c' : '#065f46'};">
        ${late ? '⏰ Attendance marked late' : '✅ Attendance marked'} at ${fmtTime(myRec.checked_in_at)}${late ? ' (after 10:45 AM)' : ''}
      </div></div>` + html;
  }
  const myOd = overdueUpdates(myRec);
  if (myOd.before || myOd.after) {
    html = `<div class="alert-row" style="background:#fee2e2;border-radius:8px;margin-bottom:12px;">
      <div style="font-size:13px;font-weight:600;color:#b91c1c;">
        ⚠ ${[myOd.before ? 'Before-lunch tasks were due by 2:30 PM' : '', myOd.after ? 'After-lunch tasks were due by 6:00 PM' : ''].filter(Boolean).join(' · ')} — update their status below and click Save.
      </div></div>` + html;
  }
  document.getElementById('daily-update-body').innerHTML = html;
  fillPlanForm(todayRec);
  loadDailyMonthData();
}

function fmtMonth(ym) {
  const [y, m] = ym.split('-');
  return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('en-IN', { month:'long', year:'numeric' });
}

function dailyMonthPrev() {
  const [y, m] = dailyMonthView.split('-').map(Number);
  const d = new Date(y, m - 2, 1);
  dailyMonthView = d.toISOString().slice(0, 7);
  document.getElementById('daily-month-label').textContent = fmtMonth(dailyMonthView);
  loadDailyMonthData();
}
function dailyMonthNext() {
  const [y, m] = dailyMonthView.split('-').map(Number);
  const d = new Date(y, m, 1);
  dailyMonthView = d.toISOString().slice(0, 7);
  document.getElementById('daily-month-label').textContent = fmtMonth(dailyMonthView);
  loadDailyMonthData();
}

async function loadDailyMonthData() {
  const [y, m] = dailyMonthView.split('-').map(Number);
  const from = `${dailyMonthView}-01`;
  const lastDay = new Date(y, m, 0).getDate();
  const to   = `${dailyMonthView}-${String(lastDay).padStart(2,'0')}`;

  const { data } = await sb.from('daily_updates').select('*')
    .eq('member_name', currentUser).gte('update_date', from).lte('update_date', to)
    .order('update_date', { ascending: false });

  const records = data || [];
  const body = document.getElementById('daily-month-body');
  if (!body) return;

  if (!records.length) {
    body.innerHTML = `<div class="empty-state" style="padding:20px;">No entries for ${fmtMonth(dailyMonthView)}.</div>`;
    return;
  }

  const rows = records.map(rec => {
    const isShoot = !!rec.is_shoot_day;
    const before = rec.before_lunch || [];
    const after  = rec.after_lunch  || [];
    const all    = [...before, ...after];
    const comp   = all.filter(t => t.status === 'completed').length;
    const inprog = all.filter(t => t.status === 'in_progress').length;
    const notdone= all.filter(t => t.status === 'not_done').length;
    const total  = all.length;
    const pct    = total ? Math.round(comp / total * 100) : 0;

    const dayLabel = new Date(rec.update_date + 'T00:00:00').toLocaleDateString('en-IN', { weekday:'short', day:'numeric', month:'short' });
    const safeId   = rec.update_date.replace(/-/g,'');

    if (isShoot) {
      return `<tr style="background:#f0fdf4;">
        <td style="font-weight:600;">${dayLabel}</td>
        <td colspan="6"><span style="background:#6ee7b7;color:#065f46;font-size:11px;padding:2px 10px;border-radius:20px;font-weight:700;">🎬 Shoot Day</span></td>
        <td><span class="pill pill-success">100 pts</span></td>
      </tr>`;
    }

    const detailHtml = `<tr id="mdetail-${safeId}" style="display:none;background:var(--bg);">
      <td colspan="8" style="padding:12px 16px;">
        <div style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;margin-bottom:6px;">Before Lunch</div>
        ${before.map(t => `<div style="display:flex;gap:8px;padding:3px 0;font-size:13px;">
          <span>${t.status==='completed'?'✅':t.status==='in_progress'?'🔄':t.status==='not_done'?'❌':'⏳'}</span>
          <span style="flex:1;">${t.task}</span>
          ${t.reason?`<span style="font-size:11px;color:var(--muted);font-style:italic;">← ${t.reason}</span>`:''}
        </div>`).join('') || '<div style="color:var(--muted);font-size:12px;">None</div>'}
        <div style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;margin:10px 0 6px;">After Lunch</div>
        ${after.map(t => `<div style="display:flex;gap:8px;padding:3px 0;font-size:13px;">
          <span>${t.status==='completed'?'✅':t.status==='in_progress'?'🔄':t.status==='not_done'?'❌':'⏳'}</span>
          <span style="flex:1;">${t.task}</span>
          ${t.reason?`<span style="font-size:11px;color:var(--muted);font-style:italic;">← ${t.reason}</span>`:''}
        </div>`).join('') || '<div style="color:var(--muted);font-size:12px;">None</div>'}
      </td>
    </tr>`;

    return `<tr onclick="toggleMDetail('${safeId}')" style="cursor:pointer;">
      <td style="font-weight:600;">${dayLabel}</td>
      <td>${before.length}</td>
      <td>${after.length}</td>
      <td style="color:var(--success);font-weight:700;">${comp}</td>
      <td style="color:var(--warning);font-weight:700;">${inprog}</td>
      <td style="color:var(--danger);font-weight:700;">${notdone}</td>
      <td>
        <div style="display:flex;align-items:center;gap:6px;">
          <div style="flex:1;height:6px;background:var(--border);border-radius:3px;min-width:60px;">
            <div style="width:${pct}%;height:6px;background:var(--success);border-radius:3px;"></div>
          </div>
          <span style="font-size:12px;color:var(--muted);">${pct}%</span>
        </div>
      </td>
      <td>${rec.eod_done?'<span class="pill pill-success">Done</span>':'<span class="pill pill-neutral">Pending</span>'}</td>
    </tr>${detailHtml}`;
  }).join('');

  body.innerHTML = `<table class="tbl">
    <thead><tr>
      <th>Day</th><th>Before Lunch</th><th>After Lunch</th>
      <th>✅ Done</th><th>🔄 Progress</th><th>❌ Not Done</th><th>Completion</th><th>EOD</th>
    </tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

function toggleMDetail(safeId) {
  const row = document.getElementById('mdetail-' + safeId);
  if (row) row.style.display = row.style.display === 'none' ? 'table-row' : 'none';
}

function onEodStatusChange(section, idx) {
  const val  = document.getElementById(`eod-status-${section}-${idx}`)?.value;
  const wrap = document.getElementById(`eod-reason-wrap-${section}-${idx}`);
  if (wrap) wrap.style.display = (val === 'not_done' || val === 'in_progress') ? 'block' : 'none';
}

function toggleShootDay() {
  const isShoot = document.getElementById('du-day-type')?.value === 'shoot';
  const taskSec = document.getElementById('du-task-section');
  const notice  = document.getElementById('du-shoot-notice');
  if (taskSec) taskSec.style.display = isShoot ? 'none' : 'block';
  if (notice)  notice.style.display  = isShoot ? 'block' : 'none';
}

async function saveMorningDraft() {
  const todayStr = new Date().toISOString().split('T')[0];
  const { before, after } = readMorningForm();
  if (!before.length && !after.length) { toast('Nothing to save yet.'); return; }
  setSyncing(); _markLocalWrite();
  const { data, error } = await sb.from('daily_updates')
    .upsert([{ member_name: currentUser, update_date: todayStr, before_lunch: before, after_lunch: after, morning_done: false, eod_done: false }],
      { onConflict: 'member_name,update_date' }).select();
  if (error) { setSyncError(); toast('Save failed: ' + error.message); return; }
  setSynced();
  const idx = dailyUpdates.findIndex(d => d.member_name === currentUser && d.update_date === todayStr);
  if (idx >= 0) dailyUpdates[idx] = data[0]; else dailyUpdates.push(data[0]);
  toast('Draft saved — come back anytime to submit.');
  // Refresh pill to show "Draft saved"
  renderDailyUpdate();
}

async function saveMorningPlan() {
  const isShoot = document.getElementById('du-day-type')?.value === 'shoot';
  const { before, after } = isShoot ? { before: [], after: [] } : readMorningForm();

  if (!isShoot) {
    const all = [...before, ...after].filter(t => t.task_id);
    const ids = all.filter(t => t.status !== 'completed').map(t => t.task_id);
    if (new Set(ids).size !== ids.length) { toast('You picked the same reel twice.'); return; }
    // Enough reels picked? (reels still waiting for a caption don't count)
    const done   = all.length - ids.length;
    const picked = choosableReels().filter(t => ids.includes(t.id) && !waitingForCaption(t)).length;
    const target = reelTarget(done);
    if (picked + done < target) { toast(`Pick at least ${target} reel${target > 1 ? 's' : ''} for today — you have picked ${picked + done}.`); return; }
  }
  if (!isShoot && !before.length && !after.length) { toast('Add at least one reel or task.'); return; }
  if (!(await takeChosenReels([...before, ...after].filter(t => t.status !== 'completed').map(t => t.task_id).filter(Boolean)))) return;

  const todayStr = new Date().toISOString().split('T')[0];
  const row = { member_name: currentUser, update_date: todayStr, before_lunch: before, after_lunch: after, morning_done: true, eod_done: isShoot, is_shoot_day: isShoot };
  // Attendance time — only set the first time, so editing the plan later doesn't change it
  const existingRec = dailyUpdates.find(d => d.member_name === currentUser && d.update_date === todayStr);
  if (!existingRec?.checked_in_at) row.checked_in_at = new Date().toISOString();

  setSyncing(); _markLocalWrite();
  const { data, error } = await sb.from('daily_updates').upsert([row], { onConflict: 'member_name,update_date' }).select();
  if (error) { setSyncError(); toast('Save failed: ' + error.message); return; }
  setSynced(); toast(_duEditMode ? 'Plan updated!' : 'Morning plan submitted!');
  _duEditMode = false;

  const idx = dailyUpdates.findIndex(d => d.member_name === currentUser && d.update_date === todayStr);
  if (idx >= 0) dailyUpdates[idx] = data[0]; else dailyUpdates.push(data[0]);
  renderDailyUpdate();
}

async function saveEodProgress() {
  const todayStr = new Date().toISOString().split('T')[0];
  const rec = dailyUpdates.find(d => d.member_name === currentUser && d.update_date === todayStr);
  if (!rec) return;

  const before = readPlanStatus(rec.before_lunch, 'before');
  const after  = readPlanStatus(rec.after_lunch, 'after');
  const stamps = sectionDoneStamps(rec, before, after);

  const ok = await dbUpdate('daily_updates', rec.id, { before_lunch: before, after_lunch: after, ...stamps });
  if (ok) {
    const idx = dailyUpdates.findIndex(d => d.id === rec.id);
    dailyUpdates[idx] = { ...rec, before_lunch: before, after_lunch: after, ...stamps };
    toast('Progress saved — submit when all done.');
  }
}

async function saveEodUpdate() {
  const todayStr = new Date().toISOString().split('T')[0];
  const rec = dailyUpdates.find(d => d.member_name === currentUser && d.update_date === todayStr);
  if (!rec) return;


  const before = readPlanStatus(rec.before_lunch, 'before');
  const after  = readPlanStatus(rec.after_lunch, 'after');
  const stamps = sectionDoneStamps(rec, before, after);

  const ok = await dbUpdate('daily_updates', rec.id, { before_lunch: before, after_lunch: after, eod_done: true, ...stamps });
  if (ok) {
    const idx = dailyUpdates.findIndex(d => d.id === rec.id);
    dailyUpdates[idx] = { ...rec, before_lunch: before, after_lunch: after, eod_done: true, ...stamps };
    toast('EOD update saved!');
    renderDailyUpdate();
  }
}

// Founder view of the Attendance page: everyone's check-in time and today's tasks
let attendanceTab = 'today';
let attendanceReportMonth = '';

function attendanceTabs() {
  const b = (id, label) => `<button class="btn btn-sm ${attendanceTab === id ? 'btn-primary' : ''}" onclick="attendanceTab='${id}';renderDailyUpdate()">${label}</button>`;
  return `<div class="btn-row" style="gap:6px;margin-bottom:14px;">${b('today', '📅 Today')}${b('report', '📈 Report')}</div>`;
}

function renderAttendanceOverview(todayStr) {
  if (attendanceTab === 'report') { renderAttendanceReport(); return; }
  const icon = st => st === 'completed' ? '✅' : st === 'in_progress' ? '🔄' : st === 'not_done' ? '❌' : '⏳';
  const section = (label, list, overdue, due) => `
    <div style="font-size:11px;font-weight:700;color:${overdue ? 'var(--danger)' : 'var(--muted)'};text-transform:uppercase;margin:8px 0 4px;">
      ${label} ${overdue ? `· not updated (due ${due})` : ''}</div>
    ${(list || []).map(t => `<div style="font-size:13px;padding:2px 0;display:flex;gap:6px;">
      <span>${icon(t.status)}</span><span style="flex:1;">${t.task}</span>
      ${t.reason ? `<span style="font-size:11px;color:var(--muted);font-style:italic;">${t.reason}</span>` : ''}
    </div>`).join('') || '<div style="font-size:12px;color:var(--muted);">None</div>'}`;

  const members = teamProfiles.filter(p => p.role !== 'owner').map(p => p.name);
  document.getElementById('daily-update-body').innerHTML = attendanceTabs() + `
    <div style="font-size:12px;color:var(--muted);margin-bottom:12px;">
      Attendance due by 10:45 AM · Before-lunch tasks updated by 2:30 PM · After-lunch tasks updated by 6:00 PM
    </div>` + members.map(name => {
    const rec = dailyUpdates.find(d => d.member_name === name && d.update_date === todayStr);
    if (!rec || !rec.morning_done) {
      return `<div class="card" style="margin-bottom:12px;"><div class="card-header">
        <span class="card-title">${name}</span><span class="pill pill-danger">Not marked</span></div></div>`;
    }
    const od = overdueUpdates(rec);
    return `<div class="card" style="margin-bottom:12px;${od.before || od.after ? 'border:2px solid var(--danger);' : ''}">
      <div class="card-header"><span class="card-title">${name}</span>${checkInPill(rec.checked_in_at) || '<span class="pill pill-success">Marked</span>'}</div>
      <div class="card-body">
        ${rec.is_shoot_day ? '<div style="font-size:13px;color:#15803d;font-weight:600;">🎬 Shoot Day</div>'
          : section('Before Lunch', rec.before_lunch, od.before, '2:30 PM') + section('After Lunch', rec.after_lunch, od.after, '6:00 PM')}
      </div></div>`;
  }).join('') || '<div class="empty-state">No team members yet.</div>';
}

// Founder report: per person, for a month — attendance and task updates, on time or late
async function renderAttendanceReport() {
  const body = document.getElementById('daily-update-body');
  if (!attendanceReportMonth) attendanceReportMonth = localDateStr().slice(0, 7);
  const month = attendanceReportMonth;
  body.innerHTML = attendanceTabs() + '<div class="loading"><div class="spinner"></div>Loading report...</div>';

  // Daily updates normally only load the last 7 days — fetch the whole month here
  const [y, m] = month.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const { data, error } = await sb.from('daily_updates').select('*')
    .gte('update_date', month + '-01').lte('update_date', `${month}-${String(lastDay).padStart(2, '0')}`);
  if (error) { body.innerHTML = attendanceTabs() + `<div class="empty-state">Could not load report: ${error.message}</div>`; return; }
  if (attendanceTab !== 'report' || attendanceReportMonth !== month) return; // user switched away while loading

  // Working days so far (Mon–Sat), up to yesterday; today counts only if someone filed
  const today = localDateStr();
  const workDays = [];
  for (let d = 1; d <= lastDay; d++) {
    const ds = `${month}-${String(d).padStart(2, '0')}`;
    if (ds >= today) break;
    if (new Date(y, m - 1, d).getDay() !== 0) workDays.push(ds);
  }

  // On time = done on the same day before the deadline. Old records without a time count as on time if filled.
  const minsOf = ts => { const d = new Date(ts); return d.getHours() * 60 + d.getMinutes(); };
  const sectionResult = (list, doneAt, due, day) => {
    if (!list || !list.length) return 'none';
    if (!list.every(t => t.status)) return 'missed';
    if (!doneAt) return 'ontime';
    const doneDay = localDateStr(new Date(doneAt));
    return doneDay < day || (doneDay === day && minsOf(doneAt) <= due) ? 'ontime' : 'late';
  };
  const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '—';
  const cell = (on, late, miss) => `<span style="color:var(--success);font-weight:700;">${on}</span> / <span style="color:var(--warning);font-weight:700;">${late}</span> / <span style="color:var(--danger);font-weight:700;">${miss}</span>`;

  const members = teamProfiles.filter(p => p.role !== 'owner').map(p => p.name);
  const rows = members.map(name => {
    const recs = (data || []).filter(r => r.member_name === name && r.morning_done);
    const dates = new Set(recs.map(r => r.update_date));
    const present = recs.length;
    const daysCounted = workDays.length + (dates.has(today) ? 1 : 0);
    const absent  = Math.max(0, workDays.filter(d => !dates.has(d)).length);
    const late    = recs.filter(r => r.checked_in_at && isLateCheckIn(r.checked_in_at)).length;
    const onTime  = present - late;
    const b = { ontime: 0, late: 0, missed: 0 }, a = { ontime: 0, late: 0, missed: 0 };
    recs.filter(r => !r.is_shoot_day).forEach(r => {
      const br = sectionResult(r.before_lunch, r.before_lunch_done_at, BEFORE_LUNCH_DUE, r.update_date);
      const ar = sectionResult(r.after_lunch,  r.after_lunch_done_at,  AFTER_LUNCH_DUE, r.update_date);
      if (b[br] !== undefined && !(r.update_date === today && br === 'missed')) b[br]++;
      if (a[ar] !== undefined && !(r.update_date === today && ar === 'missed')) a[ar]++;
    });
    const score = pct(onTime, daysCounted);
    return `<tr>
      <td style="font-weight:600;">${avBadge(name)}</td>
      <td>${present} / ${daysCounted}</td>
      <td>${cell(onTime, late, absent)}</td>
      <td>${cell(b.ontime, b.late, b.missed)}</td>
      <td>${cell(a.ontime, a.late, a.missed)}</td>
      <td style="font-weight:700;">${score}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="6" class="empty-state">No team members yet.</td></tr>';

  body.innerHTML = attendanceTabs() + `
    <div class="card" style="padding:0;">
      <div class="card-header">
        <span class="card-title">📈 Attendance &amp; Daily Update Report</span>
        <input type="month" value="${month}" onchange="attendanceReportMonth=this.value;renderAttendanceReport()"
          style="padding:6px 10px;border-radius:8px;border:1px solid var(--border);font-size:12px;">
      </div>
      <div style="overflow-x:auto;">
        <table>
          <thead><tr>
            <th>Name</th><th>Days Present</th>
            <th>Attendance<br><span style="font-weight:400;font-size:10px;">on time / late / absent</span></th>
            <th>Before Lunch (2:30 PM)<br><span style="font-weight:400;font-size:10px;">on time / late / not updated</span></th>
            <th>After Lunch (6:00 PM)<br><span style="font-weight:400;font-size:10px;">on time / late / not updated</span></th>
            <th>On-time Attendance</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <div style="padding:10px 16px;font-size:11px;color:var(--muted);border-top:1px solid var(--border);">
        Working days = Monday to Saturday up to yesterday (today counts once filed). Shoot days count as present; task updates are skipped for them.
        Days before this report was added have no update times, so filled updates from those days count as on time.
      </div>
    </div>`;
}

// ---- TEAM DAILY ----

function teamDailyPrev() {
  const [y, mo, day] = teamDailyViewDate.split('-').map(Number);
  teamDailyViewDate = new Date(Date.UTC(y, mo - 1, day - 1)).toISOString().split('T')[0];
  renderTeamDaily();
}
function teamDailyNext() {
  const [y, mo, day] = teamDailyViewDate.split('-').map(Number);
  teamDailyViewDate = new Date(Date.UTC(y, mo - 1, day + 1)).toISOString().split('T')[0];
  renderTeamDaily();
}

async function renderTeamDaily() {
  const label = new Date(teamDailyViewDate + 'T00:00:00').toLocaleDateString('en-IN', { weekday:'long', day:'numeric', month:'long', year:'numeric' });
  document.getElementById('team-daily-label').textContent = label;

  // Fetch records for this date fresh from DB
  const { data } = await sb.from('daily_updates').select('*').eq('update_date', teamDailyViewDate);
  const records = data || [];

  const members = teamProfiles.filter(p => p.role !== 'owner').map(p => p.name);
  if (!members.length) {
    document.getElementById('team-daily-body').innerHTML = '<div class="empty-state">No team members yet.</div>';
    return;
  }

  function statusIcon(s) {
    if (s === 'completed')  return '✅';
    if (s === 'in_progress') return '🔄';
    if (s === 'not_done')   return '❌';
    return '<span style="color:var(--muted);">⏳</span>';
  }

  const rows = members.map(name => {
    const rec = records.find(r => r.member_name === name);
    const safeId = name.replace(/\s+/g,'_');

    if (!rec || !rec.morning_done) {
      return `<tr>
        <td style="font-weight:600;">${name}</td>
        <td><span class="pill pill-danger">Not filed</span></td>
        <td colspan="6" style="color:var(--muted);font-size:12px;">No morning plan submitted</td>
      </tr>`;
    }

    const before = rec.before_lunch || [];
    const after  = rec.after_lunch  || [];
    const all    = [...before, ...after];
    const comp   = all.filter(t => t.status === 'completed').length;
    const inprog = all.filter(t => t.status === 'in_progress').length;
    const notdone= all.filter(t => t.status === 'not_done').length;

    const detailHtml = `
      <tr id="detail-${safeId}" style="display:none;background:var(--bg);">
        <td colspan="8" style="padding:12px 16px;">
          <div style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;margin-bottom:6px;">Before Lunch</div>
          ${before.map(t => `<div style="display:flex;gap:8px;align-items:flex-start;padding:4px 0;font-size:13px;">
            <span>${statusIcon(t.status)}</span>
            <span style="flex:1;">${t.task}</span>
            ${t.reason ? `<span style="font-size:11px;color:var(--muted);font-style:italic;">← ${t.reason}</span>` : ''}
          </div>`).join('') || '<div style="color:var(--muted);font-size:12px;">None</div>'}
          <div style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;margin:12px 0 6px;">After Lunch</div>
          ${after.map(t => `<div style="display:flex;gap:8px;align-items:flex-start;padding:4px 0;font-size:13px;">
            <span>${statusIcon(t.status)}</span>
            <span style="flex:1;">${t.task}</span>
            ${t.reason ? `<span style="font-size:11px;color:var(--muted);font-style:italic;">← ${t.reason}</span>` : ''}
          </div>`).join('') || '<div style="color:var(--muted);font-size:12px;">None</div>'}
        </td>
      </tr>`;

    return `<tr onclick="toggleDailyDetail('${safeId}')" style="cursor:pointer;">
      <td style="font-weight:600;">${name}<div style="margin-top:3px;">${checkInPill(rec.checked_in_at)}</div></td>
      <td><span class="pill pill-success">Filed ✓</span></td>
      <td>${before.length}</td>
      <td>${after.length}</td>
      <td style="color:var(--success);font-weight:700;">${comp}</td>
      <td style="color:var(--warning);font-weight:700;">${inprog}</td>
      <td style="color:var(--danger);font-weight:700;">${notdone}</td>
      <td>${rec.eod_done ? '<span class="pill pill-success">Done</span>' : '<span class="pill pill-neutral">Pending</span>'}</td>
    </tr>${detailHtml}`;
  }).join('');

  document.getElementById('team-daily-body').innerHTML = `
    <div class="card">
      <div class="card-body" style="padding:0;overflow-x:auto;">
        <table class="tbl">
          <thead><tr>
            <th>Member</th><th>Filed?</th><th>Before Lunch</th><th>After Lunch</th>
            <th>✅ Done</th><th>🔄 In Progress</th><th>❌ Not Done</th><th>EOD</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <div style="padding:10px 16px;font-size:12px;color:var(--muted);">Click a row to see task details.</div>
    </div>`;
}

function toggleDailyDetail(safeId) {
  const row = document.getElementById('detail-' + safeId);
  if (row) row.style.display = row.style.display === 'none' ? 'table-row' : 'none';
}


// ---- 18. EXPENSES ----

function toggleShootFields() {
  const isShoot = document.getElementById('exp-is-shoot').value === 'yes';
  document.getElementById('exp-shoot-section').style.display = isShoot ? 'block' : 'none';
  if (isShoot) calcShootTotal();
}

function calcShootTotal() {
  const t = Number(document.getElementById('exp-transport').value) || 0;
  const f = Number(document.getElementById('exp-food').value)      || 0;
  const s = Number(document.getElementById('exp-stay').value)      || 0;
  const o = Number(document.getElementById('exp-other').value)     || 0;
  const total = t + f + s + o;
  document.getElementById('exp-shoot-auto-total').textContent = '₹' + total.toLocaleString('en-IN');
  document.getElementById('exp-amount').value = total || '';
}

function _expPopulateMember(selectedName) {
  const sel = document.getElementById('exp-member');
  sel.innerHTML = '<option value="">— Select member —</option>' +
    teamProfiles.map(p => `<option value="${p.name}" ${p.name === selectedName ? 'selected' : ''}>${p.name}</option>`).join('');
}

function openAddExpense() {
  document.getElementById('modal-expense-title').textContent = '💸 Add Expense';
  document.getElementById('exp-edit-id').value   = '';
  document.getElementById('exp-date').value      = new Date().toISOString().split('T')[0];
  document.getElementById('exp-client').value    = '';
  document.getElementById('exp-category').value  = 'Food & Beverage';
  document.getElementById('exp-amount').value    = '';
  document.getElementById('exp-payment').value   = 'Cash';
  document.getElementById('exp-desc').value      = '';
  document.getElementById('exp-is-shoot').value  = 'no';
  document.getElementById('exp-shoot-name').value = '';
  document.getElementById('exp-location').value  = '';
  document.getElementById('exp-transport').value = '';
  document.getElementById('exp-food').value      = '';
  document.getElementById('exp-stay').value      = '';
  document.getElementById('exp-other').value     = '';
  document.getElementById('exp-shoot-section').style.display = 'none';
  _expPopulateMember(currentUser);
  openModal('modal-expense');
}

function openEditExpense(id) {
  const e = expenses.find(e => e.id === id);
  if (!e) return;
  document.getElementById('modal-expense-title').textContent  = '✏️ Edit Expense';
  document.getElementById('exp-edit-id').value    = id;
  document.getElementById('exp-date').value       = e.date || '';
  document.getElementById('exp-client').value     = e.client_name || '';
  document.getElementById('exp-category').value   = e.category || 'Food & Beverage';
  document.getElementById('exp-amount').value     = e.amount || '';
  document.getElementById('exp-payment').value    = e.payment_method || 'Cash';
  document.getElementById('exp-desc').value       = e.description || '';
  document.getElementById('exp-is-shoot').value   = e.is_shoot ? 'yes' : 'no';
  document.getElementById('exp-shoot-name').value = e.shoot_name || '';
  document.getElementById('exp-location').value   = e.location || '';
  document.getElementById('exp-transport').value  = e.transport_expense || '';
  document.getElementById('exp-food').value       = e.food_expense || '';
  document.getElementById('exp-stay').value       = e.stay_expense || '';
  document.getElementById('exp-other').value      = e.other_expense || '';
  document.getElementById('exp-shoot-section').style.display = e.is_shoot ? 'block' : 'none';
  if (e.is_shoot) calcShootTotal();
  _expPopulateMember(e.member_name);
  openModal('modal-expense');
}

async function saveExpense() {
  const editId  = document.getElementById('exp-edit-id').value;
  const isShoot = document.getElementById('exp-is-shoot').value === 'yes';
  const amount  = isShoot
    ? (Number(document.getElementById('exp-transport').value) || 0)
    + (Number(document.getElementById('exp-food').value)      || 0)
    + (Number(document.getElementById('exp-stay').value)      || 0)
    + (Number(document.getElementById('exp-other').value)     || 0)
    : Number(document.getElementById('exp-amount').value) || 0;

  const date = document.getElementById('exp-date').value;
  if (!date) { toast('Date is required.'); return; }

  const row = {
    date,
    member_name:       document.getElementById('exp-member').value   || null,
    client_name:       document.getElementById('exp-client').value   || null,
    category:          document.getElementById('exp-category').value,
    amount,
    description:       document.getElementById('exp-desc').value     || null,
    payment_method:    document.getElementById('exp-payment').value,
    is_shoot:          isShoot,
    shoot_name:        isShoot ? (document.getElementById('exp-shoot-name').value || null) : null,
    location:          isShoot ? (document.getElementById('exp-location').value   || null) : null,
    transport_expense: isShoot ? (Number(document.getElementById('exp-transport').value) || 0) : 0,
    food_expense:      isShoot ? (Number(document.getElementById('exp-food').value)      || 0) : 0,
    stay_expense:      isShoot ? (Number(document.getElementById('exp-stay').value)      || 0) : 0,
    other_expense:     isShoot ? (Number(document.getElementById('exp-other').value)     || 0) : 0,
  };

  const btn = document.getElementById('exp-save-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }

  if (editId) {
    await dbUpdate('expenses', editId, row);
    expenses = expenses.map(e => e.id === editId ? { ...e, ...row } : e);
  } else {
    const saved = await dbInsert('expenses', row);
    if (saved) expenses.unshift(saved);
  }

  if (btn) { btn.disabled = false; btn.textContent = 'Save Expense'; }
  closeModal('modal-expense');
  renderExpenses();
}

async function deleteExpense(id) {
  if (!confirm('Delete this expense?')) return;
  await dbDelete('expenses', id);
  expenses = expenses.filter(e => e.id !== id);
  renderExpenses();
}

function clearExpFilters() {
  document.getElementById('exp-filter-date').value     = '';
  document.getElementById('exp-filter-month').value    = new Date().toISOString().slice(0, 7);
  document.getElementById('exp-filter-member').value   = '';
  document.getElementById('exp-filter-client').value   = '';
  document.getElementById('exp-filter-category').value = '';
  document.getElementById('exp-filter-type').value     = '';
  renderExpenses();
}

function renderExpenses() {
  const today     = new Date().toISOString().split('T')[0];
  const thisMonth = today.slice(0, 7);
  // Default month filter to current month on first render
  const mfEl = document.getElementById('exp-filter-month');
  if (mfEl && !mfEl.value) mfEl.value = thisMonth;

  // Summary uses the selected month filter (or current month if none selected)
  const selectedMonth = document.getElementById('exp-filter-month')?.value || thisMonth;
  const selectedDate  = document.getElementById('exp-filter-date')?.value;
  const isToday       = !selectedDate || selectedDate === today;
  const monthLabel    = selectedMonth === thisMonth ? 'This Month' :
    new Date(selectedMonth + '-01').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

  const todayExp    = expenses.filter(e => e.date === today);
  const monthExp    = expenses.filter(e => e.date?.startsWith(selectedMonth));
  const todayTotal  = todayExp.reduce((s, e) => s + Number(e.amount || 0), 0);
  const monthTotal  = monthExp.reduce((s, e) => s + Number(e.amount || 0), 0);
  const monthShoot  = monthExp.filter(e => e.is_shoot).reduce((s, e) => s + Number(e.amount || 0), 0);
  const monthOffice = monthExp.filter(e => !e.is_shoot).reduce((s, e) => s + Number(e.amount || 0), 0);

  document.getElementById('exp-summary').innerHTML = `
    <div class="mcard warning"><div class="mcard-label">Today's Expenses</div><div class="mcard-val">₹${todayTotal.toLocaleString('en-IN')}</div><div class="mcard-sub">${todayExp.length} entr${todayExp.length === 1 ? 'y' : 'ies'}</div></div>
    <div class="mcard danger"><div class="mcard-label">${monthLabel} Total</div><div class="mcard-val">₹${monthTotal.toLocaleString('en-IN')}</div><div class="mcard-sub">${monthExp.length} entries</div></div>
    <div class="mcard purple"><div class="mcard-label">Shoot Expenses</div><div class="mcard-val">₹${monthShoot.toLocaleString('en-IN')}</div><div class="mcard-sub">${monthLabel.toLowerCase()}</div></div>
    <div class="mcard info"><div class="mcard-label">Office / General</div><div class="mcard-val">₹${monthOffice.toLocaleString('en-IN')}</div><div class="mcard-sub">${monthLabel.toLowerCase()}</div></div>`;

  // Update filter dropdowns
  const members    = [...new Set(expenses.map(e => e.member_name).filter(Boolean))].sort();
  const clients    = [...new Set(expenses.map(e => e.client_name).filter(Boolean))].sort();
  const mSel = document.getElementById('exp-filter-member');
  const cSel = document.getElementById('exp-filter-client');
  if (mSel) { const cv = mSel.value; mSel.innerHTML = '<option value="">All Members</option>' + members.map(m => `<option value="${m}" ${m===cv?'selected':''}>${m}</option>`).join(''); }
  if (cSel) { const cv = cSel.value; cSel.innerHTML = '<option value="">All Clients</option>'  + clients.map(c => `<option value="${c}" ${c===cv?'selected':''}>${c}</option>`).join(''); }

  // Apply filters
  const dateFilter   = document.getElementById('exp-filter-date')?.value;
  const monthFilter  = document.getElementById('exp-filter-month')?.value;
  const memberFilter = document.getElementById('exp-filter-member')?.value;
  const clientFilter = document.getElementById('exp-filter-client')?.value;
  const catFilter    = document.getElementById('exp-filter-category')?.value;
  const typeFilter   = document.getElementById('exp-filter-type')?.value;

  let filtered = [...expenses];
  if (dateFilter)             filtered = filtered.filter(e => e.date === dateFilter);
  else if (monthFilter)       filtered = filtered.filter(e => e.date?.startsWith(monthFilter));
  if (memberFilter)           filtered = filtered.filter(e => e.member_name === memberFilter);
  if (clientFilter)           filtered = filtered.filter(e => e.client_name === clientFilter);
  if (catFilter)              filtered = filtered.filter(e => e.category === catFilter);
  if (typeFilter === 'shoot')  filtered = filtered.filter(e => e.is_shoot);
  if (typeFilter === 'office') filtered = filtered.filter(e => !e.is_shoot);

  const filteredTotal = filtered.reduce((s, e) => s + Number(e.amount || 0), 0);
  const totEl = document.getElementById('exp-filtered-total');
  if (totEl) totEl.textContent = filtered.length ? `Total: ₹${filteredTotal.toLocaleString('en-IN')}` : '';

  document.getElementById('exp-list').innerHTML = filtered.length
    ? filtered.map(e => {
        const amt = Number(e.amount || 0);
        return `<div class="alert-row">
          <div class="adot ${e.is_shoot ? 'adot-purple' : 'adot-blue'}"></div>
          <div style="flex:1;min-width:0;">
            <div style="font-size:13px;font-weight:600;">${e.member_name || '—'} · ${e.client_name || 'No client'} · ${e.category || '—'}
              ${e.is_shoot ? '<span class="pill pill-info" style="font-size:10px;margin-left:4px;">🎬 Shoot</span>' : ''}
            </div>
            <div style="font-size:12px;color:var(--muted);">${fmt(e.date)} · ${e.payment_method || ''} · ${e.description || '—'}</div>
            ${e.is_shoot && e.shoot_name ? `<div style="font-size:11px;color:var(--p700);margin-top:2px;">📍 ${e.shoot_name}${e.location ? ' · '+e.location : ''}${e.transport_expense ? ' · 🚗 ₹'+e.transport_expense : ''}${e.food_expense ? ' · 🍱 ₹'+e.food_expense : ''}${e.stay_expense ? ' · 🏨 ₹'+e.stay_expense : ''}${e.other_expense ? ' · Other ₹'+e.other_expense : ''}</div>` : ''}
          </div>
          <div style="font-size:15px;font-weight:700;color:var(--danger);white-space:nowrap;margin-right:8px;">₹${amt.toLocaleString('en-IN')}</div>
          <button class="btn btn-sm btn-primary" style="font-size:11px;" onclick="openEditExpense('${e.id}')">Edit</button>
          <button class="btn btn-sm btn-danger" onclick="deleteExpense('${e.id}')">✕</button>
        </div>`;
      }).join('')
    : '<div class="empty-state">No expenses found.</div>';
}


// ---- 20. IDEAS ----

const IDEA_STATUSES   = ['Not Started','In Progress','Shot Planned','Shot Done','Editing','Completed'];
const IDEA_PRIORITIES = ['High','Medium','Low'];
const IDEA_STATUS_COLORS = {
  'Not Started':'#94a3b8','In Progress':'#f59e0b','Shot Planned':'#3b82f6',
  'Shot Done':'#8b5cf6','Editing':'#ec4899','Completed':'#10b981'
};
let _ideaView = 'all';

function getIdeaBrands() {
  try { return JSON.parse(localStorage.getItem('ideaBrands')) || ['Athigai','Shas','Archana','Vivaash']; }
  catch(e) { return ['Athigai','Shas','Archana','Vivaash']; }
}
function saveIdeaBrands(arr) { localStorage.setItem('ideaBrands', JSON.stringify(arr)); }
function getIdeaCategories() {
  try { return JSON.parse(localStorage.getItem('ideaCategories')) || ['Storytelling','Product-based','Emotional','Comedy','Trend-based','Educational']; }
  catch(e) { return ['Storytelling','Product-based','Emotional','Comedy','Trend-based','Educational']; }
}
function saveIdeaCategories(arr) { localStorage.setItem('ideaCategories', JSON.stringify(arr)); }

function setIdeaView(view, el) {
  _ideaView = view;
  document.querySelectorAll('#idea-tabs .btn').forEach(b => b.classList.remove('btn-primary'));
  if (el) el.classList.add('btn-primary');
  renderIdeas();
}

function renderIdeas() {
  const brands     = getIdeaBrands();
  const categories = getIdeaCategories();

  // Populate filter dropdowns
  const bFilter = document.getElementById('idea-filter-brand');
  if (bFilter) { const c=bFilter.value; bFilter.innerHTML='<option value="">All Brands</option>'+brands.map(b=>`<option ${b===c?'selected':''}>${b}</option>`).join(''); }
  const cFilter = document.getElementById('idea-filter-category');
  if (cFilter) { const c=cFilter.value; cFilter.innerHTML='<option value="">All Categories</option>'+categories.map(x=>`<option ${x===c?'selected':''}>${x}</option>`).join(''); }
  const sFilter = document.getElementById('idea-filter-status');
  if (sFilter) { const c=sFilter.value; sFilter.innerHTML='<option value="">All Status</option>'+IDEA_STATUSES.map(s=>`<option ${s===c?'selected':''}>${s}</option>`).join(''); }

  // Apply filters
  const fBrand    = document.getElementById('idea-filter-brand')?.value    || '';
  const fType     = document.getElementById('idea-filter-type')?.value     || '';
  const fCat      = document.getElementById('idea-filter-category')?.value || '';
  const fStatus   = document.getElementById('idea-filter-status')?.value   || '';
  const fPriority = document.getElementById('idea-filter-priority')?.value || '';
  const fExec     = document.getElementById('idea-filter-exec')?.value     || '';

  const filtered = ideas.filter(i =>
    (!fBrand    || i.brand        === fBrand)    &&
    (!fType     || i.content_type === fType)     &&
    (!fCat      || i.category     === fCat)      &&
    (!fStatus   || i.status       === fStatus)   &&
    (!fPriority || i.priority     === fPriority) &&
    (!fExec     || i.execution_flag === fExec)
  );

  // Metrics
  const mEl = document.getElementById('idea-metrics');
  if (mEl) {
    const thisWeek = ideas.filter(i=>i.execution_flag==='Execute This Week').length;
    const brandsM  = [...new Set(ideas.map(i=>i.brand).filter(Boolean))];
    mEl.innerHTML = `
      <div class="mcard purple"><div class="mcard-label">Total Ideas</div><div class="mcard-val">${ideas.length}</div></div>
      <div class="mcard info"><div class="mcard-label">Active</div><div class="mcard-val">${ideas.filter(i=>i.status!=='Completed').length}</div></div>
      <div class="mcard warning"><div class="mcard-label">This Week</div><div class="mcard-val">${thisWeek}</div></div>
      <div class="mcard success"><div class="mcard-label">Completed</div><div class="mcard-val">${ideas.filter(i=>i.status==='Completed').length}</div></div>
      ${brandsM.slice(0,4).map(b=>`<div class="mcard"><div class="mcard-label">${b}</div><div class="mcard-val">${ideas.filter(i=>i.brand===b).length}</div></div>`).join('')}`;
  }

  const body = document.getElementById('ideas-body');
  if (!body) return;
  if (_ideaView === 'kanban')   body.innerHTML = _renderIdeaKanban(filtered);
  else if (_ideaView === 'brand')    body.innerHTML = _renderIdeaGrouped(filtered, 'brand');
  else if (_ideaView === 'type')     body.innerHTML = _renderIdeaGrouped(filtered, 'content_type');
  else if (_ideaView === 'category') body.innerHTML = _renderIdeaGrouped(filtered, 'category');
  else                               body.innerHTML = _renderIdeaGrid(filtered);
}

function _ideaCard(idea) {
  const pc = IDEA_STATUS_COLORS[idea.status] || '#94a3b8';
  const priC = {High:'#ef4444',Medium:'#f59e0b',Low:'#6b7280'}[idea.priority] || '#6b7280';
  const execBadge = idea.execution_flag==='Execute This Week' ? '<span style="background:#fef9c3;color:#92400e;font-size:10px;padding:1px 6px;border-radius:10px;font-weight:600;">🔥 This Week</span>' : '';
  const convBadge = idea.converted_to_task ? '<span style="background:#d1fae5;color:#065f46;font-size:10px;padding:1px 6px;border-radius:10px;">✅ Task Created</span>' : '';
  return `<div draggable="true" ondragstart="onIdeaDragStart(event,'${idea.id}')" ondragover="event.preventDefault()"
    style="background:var(--w);border:1px solid var(--border);border-left:3px solid ${pc};border-radius:10px;padding:12px;margin-bottom:10px;cursor:grab;">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:6px;">
      <div style="font-size:13px;font-weight:700;flex:1;">${idea.title}</div>
      <div style="display:flex;gap:4px;flex-shrink:0;">
        <button class="btn btn-sm" onclick="openEditIdea('${idea.id}')" style="font-size:11px;padding:2px 7px;">Edit</button>
        <button class="btn btn-sm btn-danger" onclick="deleteIdea('${idea.id}')" style="font-size:11px;padding:2px 7px;">✕</button>
      </div>
    </div>
    ${idea.description?`<div style="font-size:12px;color:var(--muted);margin-bottom:6px;">${idea.description}</div>`:''}
    <div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px;">
      ${idea.brand?`<span style="background:var(--p100);color:var(--p700);font-size:10px;padding:1px 7px;border-radius:10px;font-weight:600;">${idea.brand}</span>`:''}
      ${idea.content_type?`<span style="background:#e0e7ff;color:#3730a3;font-size:10px;padding:1px 7px;border-radius:10px;">${idea.content_type}</span>`:''}
      ${idea.category?`<span style="background:#f3f4f6;color:#374151;font-size:10px;padding:1px 7px;border-radius:10px;">${idea.category}</span>`:''}
      <span style="background:${priC}22;color:${priC};font-size:10px;padding:1px 7px;border-radius:10px;font-weight:600;">${idea.priority||'Medium'}</span>
      ${execBadge}${convBadge}
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <span style="background:${pc}22;color:${pc};font-size:11px;padding:2px 8px;border-radius:10px;font-weight:600;">${idea.status}</span>
      <div style="display:flex;align-items:center;gap:6px;">
        ${idea.assigned_to?`<span style="font-size:11px;color:var(--muted);">👤 ${idea.assigned_to}</span>`:''}
        ${!idea.converted_to_task?`<button class="btn btn-sm" onclick="convertIdeaToTask('${idea.id}')" style="font-size:10px;padding:2px 7px;">→ Task</button>`:''}
      </div>
    </div>
  </div>`;
}

function _renderIdeaGrid(filtered) {
  if (!filtered.length) return '<div class="empty-state" style="padding:30px;text-align:center;">No ideas yet — add your first one!</div>';
  return `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px;">${filtered.map(_ideaCard).join('')}</div>`;
}

function _renderIdeaKanban(filtered) {
  const cols = IDEA_STATUSES.map(status => {
    const col = filtered.filter(i=>i.status===status);
    const c   = IDEA_STATUS_COLORS[status];
    return `<div style="min-width:220px;flex:1;">
      <div style="font-size:12px;font-weight:700;color:${c};padding:6px 10px;background:${c}18;border:1px solid ${c}30;border-bottom:none;border-radius:8px 8px 0 0;display:flex;justify-content:space-between;">
        <span>${status}</span><span>${col.length}</span>
      </div>
      <div ondragover="onIdeaDragOver(event)" ondrop="onIdeaDrop(event,'${status}')"
        style="min-height:220px;padding:8px;border:1px solid ${c}30;border-radius:0 0 8px 8px;background:var(--bg);">
        ${col.map(_ideaCard).join('')}
      </div>
    </div>`;
  }).join('');
  return `<div style="display:flex;gap:12px;overflow-x:auto;padding-bottom:8px;">${cols}</div>`;
}

function _renderIdeaGrouped(filtered, field) {
  const groups = {};
  filtered.forEach(i => { const k=i[field]||'Uncategorized'; if(!groups[k]) groups[k]=[]; groups[k].push(i); });
  if (!Object.keys(groups).length) return '<div class="empty-state" style="padding:30px;">No ideas.</div>';
  return Object.entries(groups).map(([key,items])=>`
    <div class="card" style="margin-bottom:16px;">
      <div class="card-header">
        <span class="card-title">${key}</span>
        <span class="pill pill-neutral">${items.length} idea${items.length!==1?'s':''}</span>
      </div>
      <div class="card-body" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px;">
        ${items.map(_ideaCard).join('')}
      </div>
    </div>`).join('');
}

// Drag & drop
let _dragIdeaId = null;
function onIdeaDragStart(e, id) { _dragIdeaId = id; e.dataTransfer.setData('text/plain', id); }
function onIdeaDragOver(e) { e.preventDefault(); }
async function onIdeaDrop(e, status) {
  e.preventDefault();
  const id = _dragIdeaId || e.dataTransfer.getData('text/plain');
  if (!id) return;
  await dbUpdate('ideas', id, { status });
  ideas = ideas.map(i => i.id===id ? {...i, status} : i);
  renderIdeas();
}

function _populateIdeaModal(idea) {
  const brands = getIdeaBrands(), cats = getIdeaCategories();
  document.getElementById('idea-brand').innerHTML    = '<option value="">— No Brand —</option>'+brands.map(b=>`<option value="${b}" ${b===(idea?.brand||'')?'selected':''}>${b}</option>`).join('');
  document.getElementById('idea-category').innerHTML = '<option value="">— No Category —</option>'+cats.map(c=>`<option value="${c}" ${c===(idea?.category||'')?'selected':''}>${c}</option>`).join('');
  document.getElementById('idea-status').innerHTML   = IDEA_STATUSES.map(s=>`<option value="${s}" ${s===(idea?.status||'Not Started')?'selected':''}>${s}</option>`).join('');
  document.getElementById('idea-assign-to').innerHTML = '<option value="">— Unassigned —</option>'+teamProfiles.map(p=>`<option value="${p.name}" ${p.name===(idea?.assigned_to||'')?'selected':''}>${p.name}</option>`).join('');
}

function openAddIdea() {
  document.getElementById('idea-edit-id').value = '';
  document.getElementById('modal-idea-title').textContent = 'New Idea';
  ['idea-title','idea-desc','idea-script','idea-shotlist','idea-refs'].forEach(id => { const el=document.getElementById(id); if(el) el.value=''; });
  document.getElementById('idea-content-type').value = 'Short Form';
  document.getElementById('idea-priority').value     = 'Medium';
  document.getElementById('idea-execution').value    = 'Park for Later';
  _populateIdeaModal(null);
  switchIdeaTab('script');
  openModal('modal-idea');
}

function openEditIdea(id) {
  const idea = ideas.find(i=>i.id===id);
  if (!idea) return;
  document.getElementById('idea-edit-id').value          = id;
  document.getElementById('modal-idea-title').textContent = 'Edit Idea';
  document.getElementById('idea-title').value            = idea.title        || '';
  document.getElementById('idea-desc').value             = idea.description  || '';
  document.getElementById('idea-content-type').value     = idea.content_type || 'Short Form';
  document.getElementById('idea-priority').value         = idea.priority     || 'Medium';
  document.getElementById('idea-execution').value        = idea.execution_flag || 'Park for Later';
  document.getElementById('idea-script').value           = idea.script       || '';
  document.getElementById('idea-shotlist').value         = idea.shot_list    || '';
  document.getElementById('idea-refs').value             = idea.references_text || '';
  _populateIdeaModal(idea);
  switchIdeaTab('script');
  openModal('modal-idea');
}

async function saveIdea() {
  const title = document.getElementById('idea-title')?.value.trim();
  if (!title) { toast('Title is required.'); return; }
  const row = {
    title,
    description:     document.getElementById('idea-desc')?.value.trim()     || null,
    content_type:    document.getElementById('idea-content-type')?.value    || 'Short Form',
    brand:           document.getElementById('idea-brand')?.value           || null,
    category:        document.getElementById('idea-category')?.value        || null,
    status:          document.getElementById('idea-status')?.value          || 'Not Started',
    priority:        document.getElementById('idea-priority')?.value        || 'Medium',
    execution_flag:  document.getElementById('idea-execution')?.value       || 'Park for Later',
    assigned_to:     document.getElementById('idea-assign-to')?.value       || null,
    script:          document.getElementById('idea-script')?.value.trim()   || null,
    shot_list:       document.getElementById('idea-shotlist')?.value.trim() || null,
    references_text: document.getElementById('idea-refs')?.value.trim()     || null,
  };
  const editId = document.getElementById('idea-edit-id')?.value;
  if (editId) {
    const ok = await dbUpdate('ideas', editId, row);
    if (ok) { ideas = ideas.map(i=>i.id===editId ? {...i,...row} : i); toast('Idea updated!'); }
  } else {
    const saved = await dbInsert('ideas', row);
    if (saved) ideas.unshift(saved);
  }
  closeModal('modal-idea');
  renderIdeas();
}

async function deleteIdea(id) {
  if (!confirm('Delete this idea?')) return;
  await dbDelete('ideas', id);
  ideas = ideas.filter(i=>i.id!==id);
  renderIdeas();
}

async function quickAddIdea() {
  const input = document.getElementById('idea-quick-title');
  const title = input?.value.trim();
  if (!title) return;
  const saved = await dbInsert('ideas', { title, status:'Not Started', priority:'Medium', execution_flag:'Park for Later', content_type:'Short Form' });
  if (saved) { ideas.unshift(saved); input.value=''; renderIdeas(); }
}

async function convertIdeaToTask(id) {
  const idea = ideas.find(i=>i.id===id);
  if (!idea) return;
  const saved = await dbInsert('tasks', { name:idea.title, client:idea.brand||'General', type:idea.content_type||'Reel', owner:idea.assigned_to||'', status:'Not Started', priority:idea.priority||'Medium' });
  if (saved) {
    tasks.unshift(saved);
    await dbUpdate('ideas', id, { converted_to_task: true });
    ideas = ideas.map(i=>i.id===id ? {...i, converted_to_task:true} : i);
    toast('Converted to task!');
    renderIdeas();
  }
}

function addNewIdeaBrand() {
  const name = prompt('New brand name:');
  if (!name?.trim()) return;
  const brands = getIdeaBrands();
  if (!brands.includes(name.trim())) { brands.push(name.trim()); saveIdeaBrands(brands); }
  _populateIdeaModal(null);
  document.getElementById('idea-brand').value = name.trim();
}

function addNewIdeaCategory() {
  const name = prompt('New category name:');
  if (!name?.trim()) return;
  const cats = getIdeaCategories();
  if (!cats.includes(name.trim())) { cats.push(name.trim()); saveIdeaCategories(cats); }
  _populateIdeaModal(null);
  document.getElementById('idea-category').value = name.trim();
}

function switchIdeaTab(tab) {
  ['script','shotlist','refs'].forEach(t => {
    const el = document.getElementById('idea-'+t);
    if (el) el.style.display = t===tab ? 'block' : 'none';
  });
  document.querySelectorAll('#idea-attach-tabs .btn').forEach(b => b.classList.remove('btn-primary'));
  const active = document.getElementById('idea-attach-tab-'+tab);
  if (active) active.classList.add('btn-primary');
}


// ---- 19. REALTIME + INIT ----
let _realtimeTimer  = null;
let _tabWasHidden   = false;
let _realtimeSetup  = false;

function setupRealtime() {
  if (_realtimeSetup) return;   // prevent duplicate listeners on re-login
  _realtimeSetup = true;
  sb.channel('db-changes')
    .on('postgres_changes', { event: '*', schema: 'public' }, () => {
      // Own writes: skip entirely — local state already updated
      if (_wasLocalWrite()) return;
      // Tab hidden: just flag, don't queue work
      if (document.hidden) { _tabWasHidden = true; return; }
      // Someone else changed data: debounce, reload silently (no re-render freeze)
      clearTimeout(_realtimeTimer);
      _realtimeTimer = setTimeout(() => { if (!_loadLock) loadAll(true); }, 3000);
    })
    .subscribe();

  // Tab becomes visible: close sidebar (defensive), then silently reload if data changed
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && currentProfile) {
      closeSidebar();
      if (_tabWasHidden) {
        _tabWasHidden = false;
        clearTimeout(_realtimeTimer);
        // 400ms delay — lets the browser fully restore the tab before we hit the network
        setTimeout(() => { if (!_loadLock) loadAll(true); }, 400);
      }
    }
  });
}

// Start by checking if the user is already logged in
initAuth();
