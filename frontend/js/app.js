// app.js — Core app logic, navigation, sidebar

function badge(status) {
  if (!status) return '';
  const label = {
    open:'Open', verified:'Verified', accepted:'Accepted',
    student_confirmed:'Confirmed', university_approved:'Uni Approved',
    sysadmin_approved:'Approved',
    completed:'Completed', company_completed:'Needs Verification', terminated:'Terminated', withdrawn:'Withdrawn',
    pending:'Pending', company_accepted:'Offer Received',
    rejected:'Rejected', closed:'Closed', student_declined:'Closed - another offer accepted',
    company_rejected:'Not Selected', info:'Info', resolved:'Resolved', approved:'Approved',
  };
  return `<span class="badge badge-${status.toLowerCase().replace(/\s/g,'_')}">${label[status]||status}</span>`;
}

let _toastTimer;
function showToast(msg, type='info') {
  const t = document.getElementById('toast');
  const icons = { success:'✓', error:'✗', info:'ℹ', warning:'⚠' };
  t.textContent = (icons[type]||'') + ' ' + msg;
  t.className = 'show ' + type;
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => { t.className = ''; }, 3500);
}

function openModal(html) {
  document.getElementById('modal-content').innerHTML = html;
  document.getElementById('modal-overlay').classList.add('show');
}
function closeModal() {
  document.getElementById('modal-overlay').classList.remove('show');
}
document.getElementById('modal-overlay').addEventListener('click', e => {
  if (e.target === e.currentTarget) closeModal();
});

function switchTab(btn, tabId) {
  btn.closest('.page, .card, #page-criteria, #page-manage-users')
     .querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  btn.closest('.page, .card, #page-criteria, #page-manage-users')
     .querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById(tabId).classList.add('active');
}

async function viewFile(fileId) {
  try {
    const tok = authToken || localStorage.getItem('ib_token');
    const headers = {};
    if (tok) headers['Authorization'] = 'Bearer ' + tok;
    const res = await fetch('/api/profile/file/' + fileId, { headers });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || 'Could not load file.');
    }
    const data = await res.json();
    if (!data.base64) throw new Error('File not available.');

    let src = data.base64;
    if (!src.startsWith('data:')) {
      src = `data:${data.fileType || 'application/octet-stream'};base64,${src}`;
    }
    openDocumentPreview(src, data.fileName || 'Document');
  } catch (e) {
    showToast('Error loading file: ' + e.message, 'error');
  }
}

function openBase64(encoded, fileName) {
  try {
    if (!encoded) return showToast('File not available.', 'error');
    let src = encoded;
    if (typeof src === 'string') {
      try { src = decodeURIComponent(src); } catch (e) {}
      const fileRoute = src.match(/\/api\/profile\/file\/(\d+)(?:\/[^/?#]+)?(?:[?#]|$)/);
      if (fileRoute) return viewFile(Number(fileRoute[1]));
      if (!/^(data:|https?:\/\/|\/|blob:)/i.test(src)) src = 'data:application/pdf;base64,' + src;
    }
    openDocumentPreview(src, fileName || 'Document');
  } catch (e) {
    showToast('Cannot open file: ' + (e.message || ''), 'error');
  }
}

function openDocumentPreview(src, title) {
  const overlay = document.createElement('div');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', title || 'Document preview');
  overlay.style.cssText = 'position:fixed;inset:0;z-index:1100;background:rgba(17,24,39,.72);display:flex;align-items:center;justify-content:center;padding:20px';

  const panel = document.createElement('div');
  panel.style.cssText = 'display:flex;flex-direction:column;width:min(1100px,100%);height:min(90vh,900px);background:var(--card,#fff);border-radius:12px;box-shadow:0 20px 60px rgba(0,0,0,.3);overflow:hidden';

  const header = document.createElement('div');
  header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:16px;padding:12px 16px;border-bottom:1px solid var(--border,#ddd)';
  const heading = document.createElement('strong');
  heading.textContent = title || 'Document preview';
  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'btn btn-outline btn-sm';
  closeButton.textContent = 'Close';
  closeButton.setAttribute('aria-label', 'Close document preview');
  closeButton.onclick = () => overlay.remove();
  header.append(heading, closeButton);

  const content = document.createElement('div');
  content.style.cssText = 'display:flex;align-items:center;justify-content:center;flex:1;min-height:0;background:#f3f4f6';
  const isImage = /^data:image\//i.test(src) || /\.(png|jpe?g|gif|webp)(?:[?#]|$)/i.test(src);
  const viewer = document.createElement(isImage ? 'img' : 'iframe');
  viewer.src = src;
  viewer.style.cssText = isImage
    ? 'display:block;max-width:100%;max-height:100%;object-fit:contain'
    : 'width:100%;height:100%;border:0;background:#fff';
  if (isImage) viewer.alt = title || 'Document preview';
  else viewer.title = title || 'Document preview';
  content.appendChild(viewer);
  panel.append(header, content);
  overlay.appendChild(panel);
  overlay.addEventListener('click', event => {
    if (event.target === overlay) overlay.remove();
  });
  document.body.appendChild(overlay);
  closeButton.focus();
}

// ── SIDEBAR CONFIG ────────────────────────────────────────────
const sidebarConfig = {
  student: [
    { id:'dashboard',       label:'Dashboard',             icon:'📊' },
    { id:'search',          label:'Search Internships',    icon:'🔍' },
    { id:'my-applications', label:'My Applications',       icon:'📋', badge:true },
    { id:'my-complaints',   label:'Complaints',            icon:'🚨' },
    { id:'decisions',       label:'Pending Decisions',     icon:'🎯', badge:true },
    { id:'my-feedback',     label:'University Feedback',   icon:'📩', badge:true },
    { id:'self-found',      label:'Self-Found Internship', icon:'🏢' },
    { id:'criteria-view',   label:'Riphah Criteria',       icon:'📜' },
    { id:'profile',         label:'My Profile',            icon:'👤' },
  ],
  company: [
    { id:'company-dashboard', label:'Dashboard',       icon:'📊' },
    { id:'my-internships',    label:'My Internships',  icon:'📌' },
    { id:'post-internship',   label:'Post Internship', icon:'➕' },
    { id:'applicants',        label:'Applications',    icon:'📋' },
    { id:'file-complaint',    label:'File Complaint',  icon:'🚨' },
    { id:'company-profile',   label:'Company Profile', icon:'🏢' },
  ],
  university: [
    { id:'uni-dashboard',       label:'Dashboard',            icon:'📊' },
    { id:'verify-students',     label:'Verify Students',      icon:'👤', badge:true },
    { id:'verify-companies',    label:'Verify Companies',     icon:'✅', badge:true },
    { id:'approve-internships', label:'Approve Internships',  icon:'📋', badge:true },
    { id:'completions',         label:'Completions',           icon:'🎓', badge:true },
    { id:'self-found-review',   label:'Self-Found Review',    icon:'🏢', badge:true },
    { id:'all-applications',    label:'All Applications',     icon:'📂' },
    { id:'student-details',     label:'Student Details',      icon:'👤' },
    { id:'complaints',          label:'Complaints',           icon:'🚨', badge:true },
    { id:'send-feedback',       label:'Send Feedback',        icon:'📩' },
    { id:'monitor-posts',       label:'Monitor Posts',        icon:'📌' },
    { id:'criteria',            label:'Manage Criteria',      icon:'📜' },
    { id:'reports',             label:'Reports',              icon:'📈' },
    { id:'uni-profile',         label:'My Profile',           icon:'👤' },
  ],
  sysadmin: [
    { id:'sys-dashboard', label:'Dashboard',    icon:'📊' },
    { id:'manage-users',  label:'Manage Users', icon:'👥' },
    { id:'security',      label:'Security',     icon:'🔒' },
    { id:'backup',        label:'Backup & DB',  icon:'💾' },
    { id:'activity',      label:'Activity Log', icon:'📡' },
    { id:'sys-profile',   label:'My Profile',   icon:'👤' },
  ],
};

// lazy initializer map so that handlers defined in other modules are available
function getPageInit(pageId) {
  // store initializer names (resolve to actual functions at call-time)
  const map = {
    'dashboard':            'initStudentDashboard',
    'search':               'initSearchPage',
    'my-applications':      'initMyApplications',
    'decisions':            'initDecisionsPage',
    'my-feedback':          'initMyFeedback',
    'self-found':           'initSelfFoundPage',
    'criteria-view':        'initCriteriaView',
    'profile':              'initStudentProfile',
    'my-complaints':        'initMyComplaints',
    'company-dashboard':    'initCompanyDashboard',
    'my-internships':       'initMyInternships',
    'post-internship':      'initPostInternship',
    'applicants':           'initApplicants',
    'file-complaint':       'initFileComplaint',
    'company-profile':      'initCompanyProfile',
    'uni-dashboard':        'initUniDashboard',
    'verify-students':      'initVerifyStudents',
    'verify-companies':     'initVerifyCompanies',
    'approve-internships':  'initApproveInternships',
    'completions':          'initCompletions',
    'self-found-review':    'initSelfFoundReview',
    'all-applications':     'initAllApplications',
    'student-details':      'initStudentDetails',
    'complaints':           'initComplaints',
    'send-feedback':        'initSendFeedback',
    'criteria':             'initCriteria',
    'monitor-posts':        'initMonitorPosts',
    'reports':              'initReports',
    'sys-dashboard':        'initSysDashboard',
    'manage-users':         'initManageUsers',
    'security':             'initSecurity',
    'backup':               'initBackup',
    'activity':             'initActivityLog',
    'uni-profile':          'initUniProfile',
    'sys-profile':          'initSysProfile',
  };
  const fnName = map[pageId];
  if (!fnName) return null;
  // prefer globalThis for widest compatibility
  const fn = (typeof globalThis !== 'undefined' && typeof globalThis[fnName] === 'function') ? globalThis[fnName] : (typeof window !== 'undefined' && typeof window[fnName] === 'function' ? window[fnName] : null);
  return fn;
}  

let currentPage = null;
let appPageHistory = [];
let appHistoryReady = false;

function updateBackButton() {
  const button = document.getElementById('app-back-btn');
  if (button) button.disabled = appPageHistory.length === 0;
}

function goBackPage() {
  if (!appPageHistory.length) return;
  history.back();
}

function showPageSpinner(pageEl) {
  pageEl.innerHTML = `<div style="display:flex;justify-content:center;padding:80px"><div class="spinner"></div></div>`;
}

function showPageError(pageEl, msg) {
  pageEl.innerHTML = `
    <div style="text-align:center;padding:80px 20px">
      <div style="font-size:36px;margin-bottom:12px">⚠️</div>
      <div style="font-size:15px;font-weight:700;color:var(--red);margin-bottom:8px">Failed to load page</div>
      <div style="font-size:13px;color:var(--muted);margin-bottom:20px">${msg}</div>
      <button class="btn btn-primary" onclick="navigateTo('${currentPage}')">Try Again</button>
    </div>`;
}

// Navigation callers provide a page identifier and optional history setting; this updates active UI/history, runs that page initializer, and renders a visible error if loading fails.
async function navigateTo(pageId, options = {}) {
  // assign early so errors inside init or showPageError have a valid value
  if (options.addHistory !== false && pageId !== currentPage) {
    appPageHistory.push(currentPage);
    history.pushState({ internBridgePage: pageId }, '', `#${pageId}`);
  }
  currentPage = pageId;
  updateBackButton();

  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

  const pageEl = document.getElementById('page-' + pageId);
  if (pageEl) {
    pageEl.classList.add('active');
    showPageSpinner(pageEl);
  }
  const navEl = document.querySelector(`.nav-item[data-page="${pageId}"]`);
  if (navEl) navEl.classList.add('active');

  const initFn = getPageInit(pageId);
  if (initFn) {
    try {
      await Promise.race([
        initFn(),
        new Promise((_, rej) => setTimeout(() => rej(new Error('Request timed out. Please try again.')), 10000)),
      ]);
      // If init ran but never replaced spinner, show fallback
      if (pageEl && pageEl.querySelector('.spinner')) {
        showPageError(pageEl, 'Page initialiser did not return content.');
      }
    } catch(e) {
      if (pageEl) showPageError(pageEl, e.message);
    }
  }
}

// Signed-in dashboard navigation calls this without arguments; it fetches role-relevant counts and updates badges so pending work is visible in the sidebar.
async function updateSidebarBadges() {
  if (!authToken || !currentUser) return;
  try {
    if (currentUser.role === 'student') {
      const [apps, fb] = await Promise.all([api.getMyApplications(authToken), api.getMyFeedback(authToken)]);
      setBadge('decisions',       apps.filter(a => a.status === 'company_accepted').length);
      setBadge('my-feedback',     fb.filter(f => !f.read).length);
      setBadge('my-applications', apps.filter(a => a.status === 'pending').length);
    }
    if (currentUser.role === 'university') {
      const [stats, completions] = await Promise.all([api.getAdminStats(), api.getCompletedApplications()]);
      setBadge('verify-students',     stats.pendingStudents);
      setBadge('verify-companies',    stats.pendingCompanies);
      setBadge('approve-internships', stats.pendingApproval);
      setBadge('completions',         completions.filter(application => application.status === 'company_completed').length);
      setBadge('self-found-review',   stats.pendingSelfFound);
      setBadge('complaints',          stats.openComplaints);
    }
  } catch {}
}

function setBadge(pageId, count) {
  const el = document.querySelector(`.nav-item[data-page="${pageId}"] .badge-dot`);
  if (!el) return;
  if (count > 0) { el.textContent = count; el.style.display = ''; }
  else el.style.display = 'none';
}

function initApp() {
  const role = currentUser.role;
  document.getElementById('nav-username').textContent = currentUser.name;
  document.getElementById('nav-role').textContent = {
    student:'Student', company:'Company', university:'University', sysadmin:'System Admin',
  }[role] || role;

  const sidebar = document.getElementById('sidebar');
  sidebar.innerHTML = (sidebarConfig[role]||[]).map(item => `
    <div class="nav-item" data-page="${item.id}" onclick="navigateTo('${item.id}')">
      <span class="icon">${item.icon}</span>
      ${item.label}
      ${item.badge !== undefined ? `<span class="badge-dot" style="display:none">0</span>` : ''}
    </div>`).join('');

  document.getElementById('login-page').style.display    = 'none';
  document.getElementById('register-page').style.display = 'none';
  document.getElementById('register-page').classList.remove('visible');
  document.getElementById('app').classList.add('visible');

  const defaults = { student:'dashboard', company:'company-dashboard', university:'uni-dashboard', sysadmin:'sys-dashboard' };
  const defaultPage = defaults[role] || 'dashboard';
  appPageHistory = [];
  appHistoryReady = true;
  history.replaceState({ internBridgePage: defaultPage }, '', `#${defaultPage}`);
  navigateTo(defaultPage, { addHistory: false });

  window.addEventListener('popstate', event => {
    const pageId = event.state && event.state.internBridgePage;
    if (!appHistoryReady || !pageId) return;
    appPageHistory.pop();
    updateBackButton();
    navigateTo(pageId, { addHistory: false });
  });
  setTimeout(updateSidebarBadges, 600);
  setInterval(updateSidebarBadges, 30000);
  // Notifications: initial load and polling
  try {
    api.loadNotifications().then(() => {});
    setInterval(() => { api.loadNotifications().catch(()=>{}); }, 30000);
  } catch (e) {}

  // Bell click handler and dropdown renderer
  const notifBtn = document.getElementById('notif-btn');
  const notifDropdown = document.getElementById('notif-dropdown');
  if (notifBtn && notifDropdown) {
    notifBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (notifDropdown.style.display === 'none' || !notifDropdown.style.display) {
        // open and load notifications
        notifDropdown.style.display = 'block';
        notifDropdown.innerHTML = '<div style="padding:12px;text-align:center;color:var(--muted)">Loading…</div>';
        try {
          const rows = await api.loadNotifications();
          renderNotifications(rows || []);
          // mark all read button
          const markAllBtn = document.createElement('div');
          markAllBtn.style.padding = '8px'; markAllBtn.style.textAlign = 'center';
          markAllBtn.innerHTML = '<button class="btn btn-outline" onclick="(async function(){ await api.markAllRead(); document.getElementById(\'notif-dropdown\').style.display=\'none\'; })()">Mark all read</button>';
          notifDropdown.appendChild(markAllBtn);
        } catch (err) { notifDropdown.innerHTML = '<div style="padding:12px;color:var(--muted)">Failed to load notifications.</div>'; }
      } else {
        notifDropdown.style.display = 'none';
      }
    });
    // close dropdown when clicking outside
    document.addEventListener('click', (e) => { if (notifDropdown && !notifDropdown.contains(e.target) && e.target !== notifBtn) notifDropdown.style.display = 'none'; });
  }

  function renderNotifications(rows) {
    const list = (rows || []).map(r => `
      <div class="notif-item" data-id="${r.id}" style="padding:10px 12px;border-bottom:1px solid var(--border);background:${r.isRead ? 'transparent' : 'rgba(37,99,235,0.04)'};cursor:pointer">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <div style="font-weight:700">${r.title}</div>
          <div style="font-size:12px;color:var(--muted)">${new Date(r.created_at).toLocaleString()}</div>
        </div>
        <div style="font-size:13px;color:var(--muted);margin-top:6px">${r.message || ''}</div>
      </div>`).join('');
    notifDropdown.innerHTML = `<div style="max-height:360px;overflow:auto">${list || '<div style="padding:12px;color:var(--muted)">No notifications.</div>'}</div>`;
    // attach click handlers to mark read and optionally navigate
    notifDropdown.querySelectorAll('.notif-item').forEach(el => {
      el.addEventListener('click', async () => {
        const id = el.getAttribute('data-id');
        try { await api.markNotificationRead(id); el.style.background = 'transparent'; api.loadNotifications(); } catch(e){}
      });
    });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  if (!tryAutoLogin()) showRoleSelectScreen();
});
