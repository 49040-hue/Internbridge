// university.js — University portal

// University page navigation calls this without arguments; it loads review statistics and outstanding complaints, then renders the university administrative overview.
async function initUniDashboard() {
  try {
    const [stats, companies, complaints] = await Promise.all([api.getAdminStats(), api.getCompanies(), api.getComplaints()]);
    const pending = companies.filter(c=>c.status==='pending');
    const openC   = complaints.filter(c=>c.status==='open');
    document.getElementById('page-uni-dashboard').innerHTML = `
      <div class="page-header">
        <div><div class="page-title">University Panel</div>
          <div class="page-subtitle">Riphah International University · Faculty of Computing</div>
        </div>
      </div>
      ${openC.length?`<div class="alert alert-danger"><span class="alert-icon">🚨</span>
        <div><strong>${openC.length} open complaint(s)</strong> need your attention.
          <a style="color:var(--red);cursor:pointer;text-decoration:underline;margin-left:6px" onclick="navigateTo('complaints')">Review →</a>
        </div></div>`:''}
      ${stats.pendingStudents?`<div class="alert alert-info"><span class="alert-icon">👤</span>
        <div><strong>${stats.pendingStudents} student(s)</strong> pending verification.
          <a style="color:var(--teal);cursor:pointer;text-decoration:underline;margin-left:6px" onclick="navigateTo('verify-students')">Verify →</a>
        </div></div>`:''}
      ${pending.length?`<div class="alert alert-warning"><span class="alert-icon">⏳</span>
        <div><strong>${pending.length} company(ies)</strong> awaiting verification.
          <a style="color:var(--gold);cursor:pointer;text-decoration:underline;margin-left:6px" onclick="navigateTo('verify-companies')">Verify →</a>
        </div></div>`:''}
      ${stats.pendingApproval?`<div class="alert alert-info"><span class="alert-icon">📌</span>
        <div><strong>${stats.pendingApproval} internship post(s)</strong> awaiting Riphah approval.
          <a style="color:var(--teal);cursor:pointer;text-decoration:underline;margin-left:6px" onclick="navigateTo('approve-internships')">Approve →</a>
        </div></div>`:''}
      ${(stats.pendingSelfFound ?? 0)?`<div class="alert alert-info"><span class="alert-icon">📋</span>
        <div><strong>${stats.pendingSelfFound ?? 0} self-found internship(s)</strong> pending review.
          <a style="color:var(--teal);cursor:pointer;text-decoration:underline;margin-left:6px" onclick="navigateTo('self-found-review')">Review →</a>
        </div></div>`:''}
      <div class="stat-grid">
        <div class="stat-card green"><div class="stat-num">${stats.verifiedCompanies}</div><div class="stat-label">Verified Companies</div></div>
        <div class="stat-card gold"><div class="stat-num">${stats.pendingCompanies}</div><div class="stat-label">Pending Verification</div></div>
        <div class="stat-card"><div class="stat-num">${stats.sysadminApproved}</div><div class="stat-label">Approved Posts</div></div>
        <div class="stat-card muted"><div class="stat-num">${stats.openInternships}</div><div class="stat-label">Open Internships</div></div>
      </div>
      <div class="stat-grid">
        <div class="stat-card"><div class="stat-num">${stats.verifiedStudents}</div><div class="stat-label">Verified Students</div></div>
        <div class="stat-card gold"><div class="stat-num">${stats.pendingStudents}</div><div class="stat-label">Students Pending</div></div>
        <div class="stat-card green"><div class="stat-num">${stats.confirmedApplications}</div><div class="stat-label">Confirmed Interns</div></div>
        <div class="stat-card red"><div class="stat-num">${openC.length}</div><div class="stat-label">Open Complaints</div></div>
      </div>`;
  } catch(e) { showPageError(document.getElementById('page-uni-dashboard'), e.message); }
}

// ── PROFILE PAGE ───────────────────────────────────────────────
async function initUniProfile() {
  try {
    const profile = await api.getProfile(authToken);
    const websitePrefill = profile.website || 'www.riphah.edu.pk';
    document.getElementById('page-uni-profile').innerHTML = `
      <div class="page-header"><div><div class="page-title">University Profile</div></div></div>
      <div class="card" style="max-width:720px;margin:auto">
        <div class="card-title">University Information</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px">
          <div class="form-group"><label>University Name</label><input id="uni-name" type="text" value="Riphah International University" readonly /></div>
          <div class="form-group"><label>Admin Name</label><input id="uni-admin-name" type="text" value="${profile.name || ''}" /></div>
          <div class="form-group"><label>Email</label><input id="uni-email" type="email" value="${profile.email || ''}" readonly /></div>
          <div class="form-group"><label>Phone Number</label><input id="uni-phone" type="text" value="${profile.phone || ''}" /></div>
          <div class="form-group" style="grid-column:1 / -1"><label>Office Address</label><input id="uni-address" type="text" value="${profile.address || ''}" /></div>
          <div class="form-group"><label>Website</label><input id="uni-website" type="text" value="${websitePrefill}" /></div>
          <div class="form-group" style="grid-column:1 / -1"><label>Description</label><textarea id="uni-description" rows="4">${profile.description || ''}</textarea></div>
        </div>
        <div style="display:flex;justify-content:flex-end;margin-top:14px">
          <button class="btn btn-primary" id="uni-save-btn">Save Changes</button>
        </div>
      </div>`;

    document.getElementById('uni-save-btn').addEventListener('click', async () => {
      const payload = {
        name: document.getElementById('uni-admin-name').value.trim(),
        email: document.getElementById('uni-email').value.trim(),
        phone: document.getElementById('uni-phone').value.trim(),
        address: document.getElementById('uni-address').value.trim(),
        website: document.getElementById('uni-website').value.trim(),
        description: document.getElementById('uni-description').value.trim(),
      };
      try {
        const tok = await _getLatestToken();
        const headers = { 'Content-Type': 'application/json' };
        if (tok) headers['Authorization'] = 'Bearer ' + tok;
        const res = await fetch('/api/admin/uni-profile', { method: 'PUT', headers, body: JSON.stringify(payload) });
        if (!res.ok) {
          const b = await res.json().catch(() => ({}));
          throw new Error(b.error || b.message || 'Failed to save profile.');
        }
        const updated = await res.json();
        showToast('Profile updated successfully.','success');
        // refresh the page content with updated values
        initUniProfile();
      } catch (err) {
        showToast(err.message || 'Failed to save profile.','error');
      }
    });
  } catch(e) {
    showPageError(document.getElementById('page-uni-profile'), e.message);
  }
}

// ── VERIFY STUDENTS ─────────────────────────────────────────────
async function initVerifyStudents() {
  try {
    const students = await api.getPendingStudents();
    document.getElementById('page-verify-students').innerHTML = `
      <div class="page-header"><div>
        <div class="page-title">Student Verification</div>
        <div class="page-subtitle">Verify student eligibility against Riphah criteria based on their uploaded transcript</div>
      </div></div>
      ${!students.length?`<div class="empty-state card"><div class="icon">✅</div><p>No students pending verification.</p></div>`:''}
      ${students.map(s=>{
        const issues=[];
        if((s.creditHours||0)<60) issues.push('Credit hours: '+(s.creditHours||0)+'/60 required');
        if((s.cgpa||0)<2.0)       issues.push('CGPA: '+(s.cgpa||0)+' (minimum 2.0)');
        const ok = true;
        return `<div class="card" style="border-top:3px solid ${ok?'var(--green)':'var(--gold)'}">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px">
            <div>
              <div style="font-weight:700;font-size:15px">${s.name}</div>
              <div style="font-size:12px;color:var(--muted)">${s.email} · ${s.program||'—'} · Semester ${s.semester||'—'}</div>
              <div style="margin-top:8px;display:flex;gap:16px;font-size:13px">
                <span style="color:${(s.cgpa||0)>=2.0?'var(--green)':'var(--red)'}"><strong>CGPA:</strong> ${s.cgpa||'—'}</span>
                <span style="color:${(s.creditHours||0)>=60?'var(--green)':'var(--red)'}"><strong>Credits:</strong> ${s.creditHours||'—'}/60</span>
              </div>
              <div style="margin-top:6px;font-size:12px">
                <strong>Documents:</strong>
                ${s.transcriptDoc?'<span class="text-green">✓ Transcript</span>':'<span class="text-red">✗ No Transcript</span>'}
              </div>
              ${s.transcriptDoc?`<div style="margin-top:6px"><button class="btn btn-outline btn-sm" onclick="openBase64('${encodeURIComponent(s.transcriptDoc)}','Transcript — ${s.name}')">📄 View Transcript</button></div>`:''}
            </div>
            <div>
              ${ok?'<span class="chip-ok">✓ Meets all criteria</span>':issues.map(i=>`<div class="chip-warn" style="margin-bottom:4px">⚠ ${i}</div>`).join('')}
            </div>
          </div>
          <div style="margin-top:14px;display:flex;gap:10px;flex-wrap:wrap">
            <button class="btn btn-success" onclick="verifyStudentAction(${s.id},'approved','')">✓ Approve Account</button>
            <button class="btn btn-danger"  onclick="openRejectStudentModal(${s.id},'${s.name}')">✗ Reject</button>
          </div>
        </div>`;
      }).join('')}`;
  } catch(e) { showPageError(document.getElementById('page-verify-students'), e.message); }
}

function openRejectStudentModal(id, name) {
  openModal(`
    <h3>Reject Student: ${name}</h3>
    <div class="form-group"><label>Reason for Rejection *</label>
      <textarea id="rej-note" placeholder="e.g. Transcript does not show minimum 60 credit hours. Please provide updated official transcript."></textarea>
    </div>
    <div class="modal-actions">
      <button class="btn btn-outline" onclick="closeModal()">Cancel</button>
      <button class="btn btn-danger"  onclick="verifyStudentAction(${id},'rejected',document.getElementById('rej-note').value)">Reject Account</button>
    </div>`);
}

// The university review UI supplies a student id, decision, and optional note; this submits the decision and refreshes the queue so verification status stays visible.
async function verifyStudentAction(id, status, note) {
  if (!note && status==='rejected') return showToast('Please provide a rejection reason.','error');
  try {
    await api.verifyStudent(id, status, note);
    closeModal();
    showToast('Student ' + status, status==='approved'?'success':'info');
    initVerifyStudents();
    updateSidebarBadges();
  } catch(e) { showToast(e.message,'error'); }
}

// ── VERIFY COMPANIES ─────────────────────────────────────────────
async function initVerifyCompanies() {
  try {
    const companies = await api.getCompanies();
    console.log('DEBUG pending companies (raw):', companies);
    document.getElementById('page-verify-companies').innerHTML = `
      <div class="page-header"><div>
        <div class="page-title">Company Verification</div>
        <div class="page-subtitle">Check each company against Riphah criteria: P@SHA/PSEB/SECP registration, CMMI Level 2+, IT company, 3+ years operational</div>
      </div></div>
      ${!companies.length?`<div class="empty-state card"><div class="icon">🏢</div><p>No companies registered yet.</p></div>`:''}
      ${companies.map(c=>{
        // Prefer explicit provider fields; fall back to unified registrationType/registrationId
        const regProviders = [c.pasha, c.pseb, c.secp].filter(v => v !== undefined && v !== null && String(v).trim() !== '');
        let regId = regProviders.join(', ');
        if (!regId) {
          // older/newer records might use registrationType + registrationId
          if (c.registrationType && c.registrationId) regId = c.registrationType + ' — ' + c.registrationId;
          else regId = null;
        }
        const criteriaChecks=[
          {label:'Registration ID (P@SHA/PSEB/SECP)', ok:!!regId, val:regId||'Not provided'},
          {label:'CMMI / ISO Certification',          ok:!!c.cmmi, val:c.cmmi||'Not provided'},
          {label:'Year of Registration',              ok:!!c.operational, val: c.operational || 'Not stated'},
          {label:'Registration Certificate',          ok:!!c.regCertDoc, val:c.regCertDoc?'Uploaded':'Missing'},
          {label:'CMMI/ISO Certificate Doc',          ok:!!c.cmmiDoc, val:c.cmmiDoc?'Uploaded':'Missing'},
        ];
        const allOk = criteriaChecks.every(x=>x.ok);
        return `<div class="card" style="border-top:3px solid ${c.status==='verified'?'var(--green)':c.status==='rejected'?'var(--red)':'var(--gold)'}">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px;margin-bottom:14px">
            <div>
              <div style="font-weight:700;font-size:15px">${c.name}</div>
              <div style="font-size:12px;color:var(--muted)">${c.email} · ${c.city||'—'} · Registered: ${c.registeredAt?new Date(c.registeredAt).toLocaleDateString():'—'}</div>
            </div>
            <div>${badge(c.status)}</div>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:8px;margin-bottom:14px">
            ${criteriaChecks.map(ch=>`
              <div style="font-size:12px;padding:8px 10px;background:${ch.ok?'var(--green-lite)':'var(--red-lite)'};border-radius:6px;border:1px solid ${ch.ok?'#86EFAC':'#FCA5A5'}">
                <span style="color:${ch.ok?'var(--green)':'var(--red)'};font-weight:700">${ch.ok?'✓':'✗'}</span>
                <strong style="margin-left:4px">${ch.label}</strong><br>
                <span style="color:var(--muted)">${ch.val}</span>
              </div>`).join('')}
          </div>
          ${c.regCertDoc?`<div style="margin-bottom:10px"><button class="btn btn-outline btn-sm" onclick="openBase64('${encodeURIComponent(c.regCertDoc)}','Registration Certificate — ${c.name}')">📄 View Registration Certificate</button> `:''}
          ${c.cmmiDoc?`<button class="btn btn-outline btn-sm" onclick="openBase64('${encodeURIComponent(c.cmmiDoc)}','CMMI/ISO Certificate — ${c.name}')">📄 View CMMI/ISO Certificate</button></div>`:''}
          ${c.status==='pending'?`
            <div style="display:flex;gap:10px;flex-wrap:wrap">
              <button class="btn btn-success" onclick="verifyCompany(${c.id},'verified','')">✓ Approve Company</button>
              <button class="btn btn-danger"  onclick="openRejectCompanyModal(${c.id},'${c.name}')">✗ Reject</button>
            </div>`:`<span style="font-size:12px;color:var(--muted)">Already reviewed — ${c.rejectionNote?'Reason: '+c.rejectionNote:''}</span>`}
        </div>`;
      }).join('')}`;
  } catch(e) { showPageError(document.getElementById('page-verify-companies'), e.message); }
}

function openRejectCompanyModal(id, name) {
  openModal(`
    <h3>Reject Company: ${name}</h3>
    <div class="form-group"><label>Reason for Rejection *</label>
      <textarea id="rco-note" placeholder="e.g. CMMI certification document not uploaded. Please resubmit with valid CMMI Level 2 certificate."></textarea>
    </div>
    <div class="modal-actions">
      <button class="btn btn-outline" onclick="closeModal()">Cancel</button>
      <button class="btn btn-danger"  onclick="verifyCompany(${id},'rejected',document.getElementById('rco-note').value)">Reject Company</button>
    </div>`);
}

async function verifyCompany(id, status, note) {
  if (!note && status==='rejected') return showToast('Please provide a rejection reason.','error');
  try {
    await api.updateCompany(id, status, note);
    closeModal();
    showToast('Company ' + status, status==='verified'?'success':'info');
    initVerifyCompanies();
    updateSidebarBadges();
  } catch(e) { showToast(e.message,'error'); }
}

// ── APPROVE INTERNSHIPS ──────────────────────────────────────────
async function initApproveInternships() {
  try {
    const internships = await api.getAllInternshipsForAdmin();
    const categories = {
      pending: internships.filter(i => !i.riphahApproved && i.status === 'open'),
      approved: internships.filter(i => i.riphahApproved),
      rejected: internships.filter(i => i.status === 'closed' && i.rejectionNote),
      closed: internships.filter(i => i.status === 'closed' && !i.rejectionNote),
    };
    Object.values(categories).forEach(list => list.sort((a, b) => Number(b.id) - Number(a.id)));
    const formatDate = value => {
      if (!value) return '—';
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-GB', { day:'numeric', month:'short', year:'numeric' });
    };
    const hasPossibleDuplicate = internship => internships.some(other =>
      other.id !== internship.id &&
      String(other.company || '').trim().toLowerCase() === String(internship.company || '').trim().toLowerCase() &&
      String(other.title || '').trim().toLowerCase() === String(internship.title || '').trim().toLowerCase());
    const isDeadlineFarAway = internship => {
      if (!internship.deadline) return false;
      const deadline = new Date(internship.deadline);
      if (Number.isNaN(deadline.getTime())) return false;
      const twelveMonthsFromNow = new Date();
      twelveMonthsFromNow.setMonth(twelveMonthsFromNow.getMonth() + 12);
      return deadline > twelveMonthsFromNow;
    };
    const renderInternships = (list, filterText) => {
      const query = filterText.trim().toLowerCase();
      const filtered = list.filter(i =>
        `${i.title || ''} ${i.company || ''}`.toLowerCase().includes(query));
      if (!filtered.length) {
        const message = query ? 'No matching internship posts.' : 'No posts in this category.';
        return `<div class="empty-state card"><p>${message}</p></div>`;
      }
      return filtered.map(i => {
        const issues = i.eligibilityIssues || [];
        const ok = issues.length === 0;
        const issuesEncoded = encodeURIComponent(JSON.stringify(issues));
        const statusLabel = i.riphahApproved
          ? '<span class="chip-ok">✓ Approved</span>'
          : i.status === 'closed' && i.rejectionNote
            ? '<span style="color:var(--red);font-size:11px">✗ Rejected</span>'
            : i.status === 'closed'
              ? '<span class="chip-warn">Closed</span>'
              : '<span class="chip-warn">⏳ Pending Approval</span>';
        return `<div class="internship-card" data-intern-id="${i.id}" data-issues="${issuesEncoded}" style="flex-direction:column;align-items:stretch">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:8px">
            <div>
              <div class="title">${i.title} ${statusLabel}
                ${hasPossibleDuplicate(i) ? '<span class="chip-warn">Possible duplicate</span>' : ''}
                ${isDeadlineFarAway(i) ? '<span class="chip-warn">Deadline is more than 12 months away</span>' : ''}
              </div>
              <div class="company-name">${i.company} — ${i.city}</div>
              <div class="meta">
                <span>⏰ Deadline: ${formatDate(i.deadline)}</span>
                <span>⏳ ${i.duration || '—'}</span>
                <span>💰 ${i.stipend || '—'}</span>
                <span>👥 ${i.applicantsCount} applied</span>
                <span>Posted on ${formatDate(i.createdAt)}</span>
              </div>
            </div>
          </div>
          ${i.description?`<p style="font-size:12px;color:var(--muted);margin-bottom:8px">${i.description}</p>`:''}
          ${ok?`<div style="margin-bottom:8px"><span class="chip-ok">✓ Meets all Riphah criteria</span></div>`:
            `<div style="margin-bottom:8px">${issues.map(x=>`<div class="alert alert-danger" style="margin-bottom:6px"><span class="alert-icon">✗</span> ${x}</div>`).join('')}</div>`}
          ${i.rejectionNote?`<div style="font-size:12px;color:var(--red);margin-bottom:8px">Rejection reason: ${i.rejectionNote}</div>`:''}
          ${!i.riphahApproved && i.status === 'open' ? `
            <div style="display:flex;gap:10px">
              <button class="btn btn-success btn-sm" onclick="${ok?`approveInternship(${i.id})`:`openApproveOverrideModal(${i.id})`}">✓ Approve Post</button>
              <button class="btn btn-danger btn-sm" onclick="openRejectInternshipModal(${i.id})">✗ Reject Post</button>
            </div>` : ''}
        </div>`;
      }).join('');
    };
    document.getElementById('page-approve-internships').innerHTML = `
      <div class="page-header"><div>
        <div class="page-title">Approve Internship Posts</div>
        <div class="page-subtitle">Validate each posting against Riphah criteria before students can apply</div>
      </div></div>
      <div class="alert alert-info"><span class="alert-icon">ℹ️</span>
        <div>Each internship must meet: software/IT company, P@SHA/PSEB/SECP registered, CMMI Level 2+, 8+ weeks duration, on-site only.</div>
      </div>
      <div class="tabs" style="display:flex;gap:4px;border-bottom:1px solid var(--border);margin-bottom:14px;overflow-x:auto">
        <button class="tab-btn active" type="button" data-tab="pending">Pending (${categories.pending.length})</button>
        <button class="tab-btn" type="button" data-tab="approved">Approved (${categories.approved.length})</button>
        <button class="tab-btn" type="button" data-tab="rejected">Rejected (${categories.rejected.length})</button>
        <button class="tab-btn" type="button" data-tab="closed">Closed (${categories.closed.length})</button>
      </div>
      <input id="ai-search" type="search" placeholder="Search by internship title or company..." style="margin-bottom:14px" />
      ${Object.entries(categories).map(([key, list]) => `
        <div id="ai-tab-${key}" class="tab-panel${key === 'pending' ? ' active' : ''}">
          <div id="ai-list-${key}">${renderInternships(list, '')}</div>
        </div>`).join('')}`;
    const page = document.getElementById('page-approve-internships');
    page.querySelectorAll('.tab-btn').forEach(button => button.addEventListener('click', () => {
      page.querySelectorAll('.tab-btn').forEach(tab => tab.classList.toggle('active', tab === button));
      page.querySelectorAll('.tab-panel').forEach(panel => panel.classList.toggle('active', panel.id === `ai-tab-${button.dataset.tab}`));
    }));
    document.getElementById('ai-search').addEventListener('input', event => {
      Object.entries(categories).forEach(([key, list]) => {
        document.getElementById(`ai-list-${key}`).innerHTML = renderInternships(list, event.target.value);
      });
    });
  } catch(e) { showPageError(document.getElementById('page-approve-internships'), e.message); }
}

function openRejectInternshipModal(id) {
  openModal(`
    <h3>Reject Internship Post</h3>
    <div class="form-group"><label>Reason for Rejection *</label>
      <textarea id="ri-note" placeholder="e.g. Duration is less than 8 weeks. Please resubmit with correct duration."></textarea>
    </div>
    <div class="modal-actions">
      <button class="btn btn-outline" onclick="closeModal()">Cancel</button>
      <button class="btn btn-danger"  onclick="rejectInternshipAction(${id})">Reject Post</button>
    </div>`);
}

async function rejectInternshipAction(id) {
  const note = document.getElementById('ri-note').value.trim();
  if (!note) return showToast('Please provide a rejection reason.','error');
  try {
    await api.rejectInternship(id, note);
    closeModal();
    showToast('Internship post rejected.','info');
    initApproveInternships();
  } catch(e) { showToast(e.message,'error'); }
}

async function approveInternship(id, overrideReason) {
  try {
    await api.approveInternship(id, overrideReason);
    showToast('Internship approved! Students can now apply.','success');
    initApproveInternships();
  } catch(e) { showToast(e.message,'error'); }
}

function openApproveOverrideModal(id) {
  const el = document.querySelector(`[data-intern-id="${id}"]`);
  let issues = [];
  if (el && el.dataset && el.dataset.issues) {
    try { issues = JSON.parse(decodeURIComponent(el.dataset.issues)); } catch(e) { issues = []; }
  }
  openModal(`
    <h3>Approve Internship — Potential Issues</h3>
    ${issues.length ? issues.map(x=>`<div class="alert alert-danger" style="margin-bottom:6px"><span class="alert-icon">✗</span> ${x}</div>`).join('') : '<div class="alert alert-info">No issues listed.</div>'}
    <div style="margin-top:12px">Are you sure you want to approve this post despite the issues? Optionally provide a short reason for the override.</div>
    <div class="form-group" style="margin-top:8px"><label>Override Reason (optional)</label>
      <textarea id="override-reason" placeholder="e.g. Company provided CMMI certification during call; admin verified manually."></textarea>
    </div>
    <div class="modal-actions">
      <button class="btn btn-outline" onclick="closeModal()">Cancel</button>
      <button class="btn btn-success" onclick="approveWithOverride(${id})">Approve Anyway</button>
    </div>`);
}

async function approveWithOverride(id) {
  try {
    const reasonEl = document.getElementById('override-reason');
    const reason = reasonEl ? reasonEl.value.trim() : '';
    closeModal();
    await approveInternship(id, reason || null);
  } catch(e) { showToast(e.message || 'Failed to approve.','error'); }
}

// ── SELF-FOUND REVIEW ────────────────────────────────────────────
async function initSelfFoundReview() {
  try {
    const sfsRaw = await api.getAllSelfFoundInternships();
    // Normalize keys: accept both camelCase (from mapped API) and snake_case (raw DB rows)
    const sfs = (sfsRaw || []).map(sf => ({
      id: sf.id || sf.id,
      studentName: sf.studentName || sf.student_name || sf.student_name || '—',
      studentEmail: sf.studentEmail || sf.student_email || '',
      companyName: sf.companyName || sf.company_name || '—',
      companyWebsite: sf.companyWebsite || sf.company_website || '',
      supervisorName: sf.supervisorName || sf.supervisor_name || '—',
      supervisorEmail: sf.supervisorEmail || sf.supervisor_email || '—',
      startDate: sf.startDate || sf.start_date || sf.start_date || null,
      endDate: sf.endDate || sf.end_date || sf.end_date || null,
      stipend: sf.stipend || sf.stipend || '—',
      workDescription: sf.workDescription || sf.work_description || '—',
      offerLetterDoc: sf.offerLetterDoc || sf.offer_letter_doc || null,
      status: sf.status || sf.status || 'pending',
      adminNote: sf.adminNote || sf.admin_note || '',
      submittedAt: sf.submittedAt || sf.submitted_at || sf.submitted_at || null,
      reviewedAt: sf.reviewedAt || sf.reviewed_at || null,
    }));
    document.getElementById('page-self-found-review').innerHTML = `
      <div class="page-header"><div>
        <div class="page-title">Self-Found Internship Review</div>
        <div class="page-subtitle">Review and approve/reject self-declared internships from students</div>
      </div></div>
      ${!sfs.length?`<div class="empty-state card"><div class="icon">📋</div><p>No self-found internship declarations.</p></div>`:''}
      ${sfs.map(sf=>`
        <div class="card" style="border-top:3px solid ${sf.status==='approved'?'var(--green)':sf.status==='rejected'?'var(--red)':'var(--gold)'}">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:12px">
            <div>
              <div style="font-weight:700;font-size:15px">${sf.studentName}</div>
              <div style="font-size:12px;color:var(--muted)">${sf.studentEmail}</div>
              <div style="font-size:12px;color:var(--muted)">Submitted: ${sf.submittedAt ? (new Date(sf.submittedAt).toLocaleDateString() || 'Invalid Date') : '—'}</div>
            </div>
            ${badge(sf.status)}
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;font-size:13px;margin-bottom:12px">
            <div><strong>Company:</strong> ${sf.companyName}</div>
            <div><strong>Website:</strong> ${sf.companyWebsite||'—'}</div>
            <div><strong>Supervisor:</strong> ${sf.supervisorName}</div>
            <div><strong>Supervisor Email:</strong> ${sf.supervisorEmail}</div>
            <div><strong>Start Date:</strong> ${sf.startDate ? (new Date(sf.startDate).toLocaleDateString()||sf.startDate) : 'undefined'}</div>
            <div><strong>End Date:</strong> ${sf.endDate ? (new Date(sf.endDate).toLocaleDateString()||sf.endDate) : 'undefined'}</div>
            <div><strong>Stipend:</strong> ${sf.stipend}</div>
          </div>
          <div style="font-size:13px;margin-bottom:12px"><strong>Work Description:</strong><br>${sf.workDescription}</div>
          ${sf.offerLetterDoc?`<div style="margin-bottom:12px"><button class="btn btn-outline btn-sm" onclick="openBase64('${encodeURIComponent(sf.offerLetterDoc)}','Offer Letter — ${sf.studentName}')">📄 View Offer Letter</button></div>`:'<div style="margin-bottom:12px;font-size:12px;color:var(--red)">⚠ No offer letter uploaded</div>'}
          ${sf.adminNote?`<div class="alert alert-info" style="margin-bottom:10px"><span class="alert-icon">💬</span> <strong>Admin Note:</strong> ${sf.adminNote}</div>`:''}
          ${sf.status==='pending'?`
            <div style="display:flex;gap:10px;flex-wrap:wrap">
              <button class="btn btn-success" onclick="reviewSelfFound(${sf.id},'approved')">✓ Approve</button>
              <button class="btn btn-danger"  onclick="openRejectSelfFoundModal(${sf.id},'${sf.studentName}')">✗ Reject</button>
            </div>`:'<span style="font-size:12px;color:var(--muted)">Already reviewed.</span>'}
        </div>`).join('')}`;
  } catch(e) { showPageError(document.getElementById('page-self-found-review'), e.message); }
}

function openRejectSelfFoundModal(id, name) {
  openModal(`
    <h3>Reject Self-Found Internship — ${name}</h3>
    <div class="form-group"><label>Reason *</label>
      <textarea id="rsf-note" placeholder="e.g. Company does not appear to meet P@SHA/PSEB/SECP registration requirement."></textarea>
    </div>
    <div class="modal-actions">
      <button class="btn btn-outline" onclick="closeModal()">Cancel</button>
      <button class="btn btn-danger"  onclick="reviewSelfFound(${id},'rejected',document.getElementById('rsf-note').value)">Reject</button>
    </div>`);
}

async function reviewSelfFound(id, status, note) {
  if (!note && status==='rejected') return showToast('Please provide a rejection reason.','error');
  try {
    await api.reviewSelfFoundInternship(id, status, note||'');
    closeModal();
    showToast('Self-found internship ' + status,'success');
    initSelfFoundReview();
    updateSidebarBadges();
  } catch(e) { showToast(e.message,'error'); }
}

// ── ALL APPLICATIONS ─────────────────────────────────────────────
async function initAllApplications() {
  try {
    const apps = (await api.getAllApplications()).slice().sort((a, b) => Number(b.id) - Number(a.id));
    const companies = [...new Set(apps.map(a => a.companyDetails?.name || a.company).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b));
    const page = document.getElementById('page-all-applications');
    page.innerHTML = `
      <div class="page-header"><div>
        <div class="page-title">All Applications</div>
        <div class="page-subtitle">Monitor all applications and give final university approval for confirmed internships</div>
      </div></div>
      <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:12px">
        <input id="aa-search" type="search" placeholder="Search student, email, internship or company..." aria-label="Search applications"
          style="flex:2 1 280px;min-width:220px;height:40px;background:var(--bg);border:1.5px solid var(--border);border-radius:8px;padding:9px 12px;color:var(--text);font-size:14px;font-family:'Inter',sans-serif" />
        <select id="aa-status" aria-label="Filter by status"
          style="flex:1 1 170px;min-width:150px;height:40px;background:var(--bg);border:1.5px solid var(--border);border-radius:8px;padding:9px 12px;color:var(--text);font-size:14px;font-family:'Inter',sans-serif">
          <option value="">All statuses</option>
          <option value="pending">Pending</option>
          <option value="company_accepted">Offer Received</option>
          <option value="student_confirmed">Confirmed</option>
          <option value="sysadmin_approved">Approved</option>
          <option value="student_declined">Declined</option>
          <option value="company_rejected">Rejected</option>
          <option value="completed">Completed</option>
        </select>
        <select id="aa-company" aria-label="Filter by company"
          style="flex:1 1 180px;min-width:160px;height:40px;background:var(--bg);border:1.5px solid var(--border);border-radius:8px;padding:9px 12px;color:var(--text);font-size:14px;font-family:'Inter',sans-serif">
          <option value="">All companies</option>
        </select>
      </div>
      <div id="aa-count" class="text-muted" style="font-size:12px;margin-bottom:8px"></div>
      <div class="card"><div class="table-wrap"><table>
        <thead><tr><th>Student</th><th>Internship</th><th>Company</th><th>Applied</th><th>Status</th><th>University Approval</th><th>Action</th></tr></thead>
        <tbody id="aa-rows"></tbody>
      </table></div></div>
      <div id="aa-pagination" style="display:none;align-items:center;justify-content:flex-end;gap:12px;margin-top:12px">
        <button id="aa-previous" class="btn btn-outline btn-sm" type="button">Previous</button>
        <span id="aa-page-label" class="text-muted" style="font-size:12px"></span>
        <button id="aa-next" class="btn btn-outline btn-sm" type="button">Next</button>
      </div>`;

    const companySelect = document.getElementById('aa-company');
    companies.forEach(company => {
      const option = document.createElement('option');
      option.value = company;
      option.textContent = company;
      companySelect.appendChild(option);
    });

    const pageSize = 25;
    let currentPage = 1;
    const renderRows = () => {
      const query = document.getElementById('aa-search').value.trim().toLowerCase();
      const selectedStatus = document.getElementById('aa-status').value;
      const selectedCompany = document.getElementById('aa-company').value;
      const filtered = apps.filter(a => {
        const studentName = a.studentDetails?.name || a.studentName || '';
        const studentEmail = a.studentDetails?.email || '';
        const internshipTitle = a.internshipDetails?.title || a.internshipTitle || '';
        const company = a.companyDetails?.name || a.company || '';
        const searchable = `${studentName} ${studentEmail} ${internshipTitle} ${company}`.toLowerCase();
        const statusMatches = !selectedStatus
          || (selectedStatus === 'completed' ? ['completed', 'company_completed'].includes(a.status) : a.status === selectedStatus);
        return searchable.includes(query) && statusMatches && (!selectedCompany || company === selectedCompany);
      });
      const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
      currentPage = Math.min(currentPage, pageCount);
      const start = (currentPage - 1) * pageSize;
      const visible = filtered.slice(start, start + pageSize);
      document.getElementById('aa-count').textContent = `${filtered.length} applications found`;
      document.getElementById('aa-rows').innerHTML = visible.length ? visible.map(a => {
        const studentName = a.studentDetails?.name || a.studentName || '';
        const email = a.studentDetails?.email || '';
        const program = a.studentDetails?.program || '';
        const internshipTitle = a.internshipDetails?.title || a.internshipTitle || '';
        const company = a.companyDetails?.name || a.company || '';
        const appliedDate = String(a.appliedAt || '').slice(0, 10);
        const approved = !!a.sysadminApproved || a.status === 'sysadmin_approved';
        return `<tr>
          <td><a style="color:var(--teal);cursor:pointer;font-weight:600" onclick="viewStudentDetails(${a.studentId})">${studentName}</a>
            <div style="font-size:12px;color:var(--muted)">${email}${program ? ' · ' + program : ''}</div>
          </td>
          <td>${internshipTitle}</td>
          <td>${company}</td>
          <td style="white-space:nowrap;min-width:110px">${appliedDate}</td>
          <td>${badge(a.status)}</td>
          <td>${approved?'<span class="text-green font-bold">✓ Approved</span>':'<span class="text-muted">—</span>'}</td>
          <td>${a.status==='student_confirmed'&&!approved?
            `<button class="btn btn-success btn-sm" onclick="universityApprove(${a.id})">Final Approve</button>`:'—'}
          </td>
        </tr>`;
      }).join('') : '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:40px">No applications match your search.</td></tr>';

      const pagination = document.getElementById('aa-pagination');
      pagination.style.display = pageCount > 1 ? 'flex' : 'none';
      document.getElementById('aa-page-label').textContent = `Page ${currentPage} of ${pageCount}`;
      document.getElementById('aa-previous').disabled = currentPage <= 1;
      document.getElementById('aa-next').disabled = currentPage >= pageCount;
    };

    document.getElementById('aa-search').addEventListener('input', () => { currentPage = 1; renderRows(); });
    document.getElementById('aa-status').addEventListener('change', () => { currentPage = 1; renderRows(); });
    document.getElementById('aa-company').addEventListener('change', () => { currentPage = 1; renderRows(); });
    document.getElementById('aa-previous').addEventListener('click', () => { currentPage -= 1; renderRows(); });
    document.getElementById('aa-next').addEventListener('click', () => { currentPage += 1; renderRows(); });
    renderRows();
  } catch(e) { showPageError(document.getElementById('page-all-applications'), e.message); }
}

async function universityApprove(id) {
  try {
    await api.universityApproveApplication(id);
    showToast('University approval granted!','success');
    initAllApplications();
  } catch(e) { showToast(e.message,'error'); }
}

// ── STUDENT DETAILS ──────────────────────────────────────────────
async function viewStudentDetails(studentId) {
  navigateTo('student-details');
  try {
    const d = await api.getStudentDetails(studentId);
    const elig = d.eligibilityIssues||[];
    document.getElementById('page-student-details').innerHTML = `
      <div class="page-header">       
        <div><div class="page-title">Student Details</div></div>
        <button class="btn btn-outline btn-sm" onclick="navigateTo('all-applications')">← Back</button>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:18px;margin-bottom:18px">
        <div class="card">
          <div class="card-title">👤 Personal Information</div>
          ${[['Full Name',d.name],['Email',d.email],['University',d.university||'—'],['Program',d.program||'—'],['Semester',d.semester||'—']].map(([l,v])=>`<div class="detail-row"><div class="detail-label">${l}</div><div class="detail-value">${v}</div></div>`).join('')}
        </div>
        <div class="card">
          <div class="card-title">🎓 Academic Information</div>
          <div class="detail-row"><div class="detail-label">CGPA</div><div class="detail-value"><strong style="color:${(d.cgpa||0)>=2.0?'var(--green)':'var(--red)'}">${d.cgpa||'—'}</strong></div></div>
          <div class="detail-row"><div class="detail-label">Credit Hours</div><div class="detail-value"><strong style="color:${(d.creditHours||0)>=60?'var(--green)':'var(--red)'}">${d.creditHours||'—'} / 60 required</strong></div></div>
          <div class="detail-row"><div class="detail-label">Elective Course</div><div class="detail-value">${d.electiveCourse||'—'}</div></div>
          <div class="detail-row"><div class="detail-label">Skills</div><div class="detail-value">${d.skills||'—'}</div></div>
          <div class="detail-row"><div class="detail-label">Transcript</div><div class="detail-value">${d.transcriptDoc?`<button onclick="openBase64('${encodeURIComponent(d.transcriptDoc)}','Transcript — ${d.name}')" class="btn btn-outline btn-sm">📄 View</button>`:'<span class="text-red">Not uploaded</span>'}</div></div>
          <div class="detail-row"><div class="detail-label">Enrollment Letter</div><div class="detail-value">${d.enrollmentDoc?`<button onclick="openBase64('${encodeURIComponent(d.enrollmentDoc)}','Enrollment Letter — ${d.name}')" class="btn btn-outline btn-sm">📄 View</button>`:'<span class="text-red">Not uploaded</span>'}</div></div>
        </div>
      </div>
      <div class="card" style="border-top:3px solid ${elig.length?'var(--red)':'var(--green)'}">
        <div class="card-title">${elig.length?'⚠️ Eligibility Issues':'✅ Eligibility Status'}</div>
        ${elig.length?elig.map(x=>`<div class="alert alert-danger" style="margin-bottom:6px"><span class="alert-icon">✗</span> ${x}</div>`).join(''):
          '<div class="alert alert-success"><span class="alert-icon">✓</span> Student meets all Riphah internship eligibility criteria.</div>'}
      </div>
      <div class="card">
        <div class="card-title">📋 Applications (${d.applications.length})</div>
        ${!d.applications.length?'<p class="text-muted">No applications.</p>':
        `<div class="table-wrap"><table>
          <thead><tr><th>Internship</th><th>Company</th><th>Applied</th><th>Status</th></tr></thead>
          <tbody>${d.applications.map(a=>`<tr><td>${a.internshipTitle}</td><td>${a.company}</td><td>${a.appliedAt}</td><td>${badge(a.status)}</td></tr>`).join('')}</tbody>
        </table></div>`}
      </div>
      <div class="card">
        <div class="card-title">📩 Feedback Sent (${d.feedback.length})</div>
        ${!d.feedback.length?'<p class="text-muted">No feedback sent yet.</p>':
          d.feedback.map(f=>`<div style="padding:10px 0;border-bottom:1px solid var(--border)">
            <strong style="font-size:13px">${f.subject}</strong>
            <span style="font-size:11px;color:var(--muted);margin-left:8px">${new Date(f.sentAt).toLocaleDateString()}</span>
            <p style="font-size:12px;color:var(--text2);margin-top:4px">${f.message}</p>
            <div style="margin-top:6px">
              <button class="btn btn-outline btn-sm" onclick="(async()=>{ if (!confirm('Delete this feedback?')) return; try{ await api.deleteFeedback(${f.id}); showToast('Feedback deleted.','info'); viewStudentDetails(${studentId}); } catch(e){ showToast(e.message,'error'); } })()">Delete</button>
            </div>
          </div>`).join('')}
        <div style="margin-top:16px">
          <button class="btn btn-primary btn-sm" onclick="openSendFeedbackModal(${studentId},'${d.name}')">Send Feedback</button>
        </div>
      </div>`;
  } catch(e) { showToast(e.message,'error'); }
}

function openSendFeedbackModal(studentId, studentName) {
  openModal(`
    <h3>Send Feedback — ${studentName}</h3>
    <div class="form-group"><label>Category</label>
      <select id="fb-cat"><option>Performance Review</option><option>Warning</option><option>Encouragement</option><option>Document Reminder</option><option>General</option></select>
    </div>
    <div class="form-group"><label>Subject *</label>
      <input id="fb-subj" type="text" placeholder="e.g. Mid-Internship Performance Review" />
    </div>
    <div class="form-group"><label>Message *</label>
      <textarea id="fb-msg" placeholder="Write your feedback message..."></textarea>
    </div>
    <div class="modal-actions">
      <button class="btn btn-outline" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="sendFeedbackToStudent(${studentId},'${studentName}')">Send Feedback</button>
    </div>`);
}

async function sendFeedbackToStudent(studentId, studentName) {
  const d = { studentId, studentName, subject:document.getElementById('fb-subj').value, message:document.getElementById('fb-msg').value, category:document.getElementById('fb-cat').value, sentByName:currentUser.name };
  if (!d.subject||!d.message) return showToast('Subject and message are required.','error');
  try { await api.sendFeedback(d); closeModal(); showToast('Feedback sent to '+studentName,'success'); viewStudentDetails(studentId); }
  catch(e) { showToast(e.message,'error'); }
}

// ── STUDENT DETAILS ───────────────────────────────────────────────
async function initStudentDetails() {
  try {
    const students = await api.getAllStudents();
    document.getElementById('page-student-details').innerHTML = `
      <div class="page-header"><div>
        <div class="page-title">Student Details</div>
        <div class="page-subtitle">View all registered students and their information</div>
      </div></div>
      <div class="form-group"><input id="sd-search" type="text" placeholder="Search by name or email..." /></div>
      <div id="sd-results"></div>`;
    const renderStudents = (searchText = '') => {
      const query = searchText.trim().toLowerCase();
      const filteredStudents = students.filter(s => String(s.name || '').toLowerCase().includes(query)
        || String(s.email || '').toLowerCase().includes(query));
      document.getElementById('sd-results').innerHTML = !filteredStudents.length
        ? `<div class="empty-state card"><div class="icon">👤</div><p>${students.length ? 'No students match your search.' : 'No students registered.'}</p></div>`
        : filteredStudents.map(s=>{
        const issues = [];
        if ((s.creditHours||0) < 60) issues.push('Credit hours below 60');
        if ((s.cgpa||0) < 2.0) issues.push('CGPA below 2.0');
        if (!s.electiveCourse) issues.push('No elective course');
        const accountStatus = s.accountStatus === 'verified' ? 'verified' : s.accountStatus === 'rejected' ? 'rejected' : 'pending';
        return `<div class="card">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px">
            <div>
              <div style="font-weight:700;font-size:15px">${s.name}</div>
              <div style="font-size:12px;color:var(--muted)">${s.email} · ${s.program||'—'} · Semester ${s.semester||'—'}</div>
              <div style="margin-top:8px;display:flex;gap:16px;font-size:13px">
                <span><strong>CGPA:</strong> ${s.cgpa||'—'}</span>
                <span><strong>Credits:</strong> ${s.creditHours||'—'}</span>
                <span><strong>Elective:</strong> ${s.electiveCourse||'—'}</span>
                <span><strong>Skills:</strong> ${s.skills||'—'}</span>
              </div>
              <div style="margin-top:6px;font-size:12px">
                <strong>Status:</strong> ${badge(accountStatus)}
              </div>
              <div style="margin-top:6px;font-size:12px;color:var(--muted)">Applications: ${s.applicationCount || 0}, confirmed: ${s.confirmedCount || 0}</div>
              <button class="btn btn-outline btn-sm" style="margin-top:10px" onclick="viewStudentDetails(${s.id})">View details</button>
            </div>
            <div>
              ${issues.length ? issues.map(i => `<div class="chip-warn" style="margin-bottom:4px">⚠ ${i}</div>`).join('') : '<span class="chip-ok">✓ Eligible</span>'}
            </div>
          </div>
        </div>`;
      }).join('');
    };
    renderStudents();
    document.getElementById('sd-search').addEventListener('input', event => renderStudents(event.target.value));
  } catch(e) { showPageError(document.getElementById('page-student-details'), e.message); }
}

// ── COMPLAINTS ────────────────────────────────────────────────────
async function initComplaints() {
  try {
    const complaints = await api.getComplaints();
    document.getElementById('page-complaints').innerHTML = `
      <div class="page-header"><div>
        <div class="page-title">Complaints</div>
        <div class="page-subtitle">Complaints filed by companies about interns</div>
      </div></div>
      ${!complaints.length?`<div class="empty-state card"><div class="icon">✅</div><p>No complaints filed.</p></div>`:''}
      ${complaints.map(c=>`
        <div class="card" style="border-left:4px solid ${c.status==='open'?'var(--red)':'var(--green)'}">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:12px">
            <div>
              <div style="font-weight:700;font-size:14px">${c.subject}</div>
              <div style="font-size:12px;color:var(--muted);margin-top:3px">
                From: <strong>${c.fromName}</strong> about intern
                <div><strong>${c.studentName}</strong><br><span style="font-size:12px;color:var(--muted)">${c.studentEmail || ''}</span></div>
                ${c.internshipTitle||''}
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:8px">
              ${badge(c.status)}
              <span style="font-size:11px;color:var(--muted)">${new Date(c.submittedAt).toLocaleDateString()}</span>
            </div>
          </div>
          <div style="font-size:13px;color:var(--text2);margin-bottom:12px">${c.description}</div>
          ${c.adminResponse?`<div class="alert alert-success" style="margin-bottom:8px"><span class="alert-icon">✓</span><div><strong>Admin Response:</strong> ${c.adminResponse}</div></div>`:''}
          ${c.status==='open'?`
            <div style="display:flex;gap:10px;align-items:center">
              <input type="text" id="resp-${c.id}" placeholder="Type your response to the company..." style="flex:1" />
              <button class="btn btn-primary btn-sm" onclick="resolveComplaint(${c.id})">Respond & Resolve</button>
              ${c.studentId?`<button class="btn btn-outline btn-sm" onclick="viewStudentDetails(${c.studentId})">View Student</button>`:''}
            </div>`:''}
        </div>`).join('')}`;
  } catch(e) { showPageError(document.getElementById('page-complaints'), e.message); }
}

async function resolveComplaint(id) {
  const resp = document.getElementById('resp-'+id).value.trim();
  if (!resp) return showToast('Please enter a response.','error');
  try { await api.respondComplaint(id,resp); showToast('Complaint resolved.','success'); initComplaints(); }
  catch(e) { showToast(e.message,'error'); }
}

// ── SEND FEEDBACK ────────────────────────────────────────────────
async function initSendFeedback() {
  try {
    const allStudents = await api.getStudentsList();
    allStudents.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' })
      || String(a.email || '').localeCompare(String(b.email || ''), undefined, { sensitivity: 'base' }));
    console.log('feedback students loaded:', allStudents.length);
    document.getElementById('page-send-feedback').innerHTML = `
      <div class="page-header"><div>
        <div class="page-title">Send Feedback to Students</div>
        <div class="page-subtitle">Send academic guidance, warnings, or messages to students</div>
      </div></div>
      <div class="card">
        <div class="form-group"><label>Select Student *</label>
          <input id="sf-search" type="text" placeholder="Search by name or email..." style="margin-bottom:8px" />
          <div id="sf-student-count" style="font-size:12px;color:var(--text-muted);margin-bottom:8px"></div>
          <select id="sf-student">
            <option value="">— Select student —</option>
          </select>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Category</label>
            <select id="sf-cat"><option>Performance Review</option><option>Warning</option><option>Encouragement</option><option>Document Reminder</option><option>General</option></select>
          </div>
          <div class="form-group"><label>Subject *</label>
            <input id="sf-subj" type="text" placeholder="e.g. Mid-Internship Performance" />
          </div>
        </div>
        <div class="form-group"><label>Message *</label>
          <textarea id="sf-msg" placeholder="Write your message to the student..."></textarea>
        </div>
        <button class="btn btn-primary" onclick="sendFeedbackPage()">Send Feedback</button>
      </div>`;
    const renderOptions = filterText => {
      const query = filterText.trim().toLowerCase();
      const filteredStudents = allStudents.filter(s =>
        `${s.name || ''} ${s.email || ''}`.toLowerCase().includes(query));
      const studentSelect = document.getElementById('sf-student');
      const selectedValue = studentSelect.value;
      studentSelect.innerHTML = `<option value="">— Select student —</option>${filteredStudents.map(s=>`<option value="${s.id}|${s.name}">${s.name} — ${s.email}</option>`).join('')}`;
      if (filteredStudents.some(s => `${s.id}|${s.name}` === selectedValue)) studentSelect.value = selectedValue;

      const count = document.getElementById('sf-student-count');
      if (allStudents.length === 0) {
        count.textContent = 'No verified students found.';
      } else if (query && filteredStudents.length === 0) {
        count.textContent = 'No matching verified student';
      } else if (query) {
        count.textContent = `${filteredStudents.length} student${filteredStudents.length === 1 ? '' : 's'} found`;
      } else {
        count.textContent = `${allStudents.length} verified students`;
      }
    };
    document.getElementById('sf-search').addEventListener('input', event => {
      renderOptions(event.target.value);
    });
    renderOptions('');
  } catch(e) { showPageError(document.getElementById('page-send-feedback'), e.message); }
}

async function sendFeedbackPage() {
  const sel = document.getElementById('sf-student').value;
  if (!sel) return showToast('Please select a student.','error');
  const [studentId, studentName] = sel.split('|');
  const d = { studentId:parseInt(studentId), studentName, subject:document.getElementById('sf-subj').value, message:document.getElementById('sf-msg').value, category:document.getElementById('sf-cat').value, sentByName:currentUser.name };
  if (!d.subject||!d.message) return showToast('Subject and message are required.','error');
  try { await api.sendFeedback(d); showToast('Feedback sent!','success'); document.getElementById('sf-subj').value=''; document.getElementById('sf-msg').value=''; }
  catch(e) { showToast(e.message,'error'); }
}

// ── CRITERIA ──────────────────────────────────────────────────────
async function initCriteria() {
  try {
    const c = await api.getCriteria() || {};
    document.getElementById('page-criteria').innerHTML = `
      <div class="page-header"><div>
        <div class="page-title">Manage Internship Criteria</div>
        <div class="page-subtitle">Riphah Faculty of Computing · Internship Registration Guidelines</div>
      </div></div>
      <div class="tab-bar">
        <button class="tab-btn active" onclick="switchTab(this,'tab-se')">Student Eligibility</button>
        <button class="tab-btn" onclick="switchTab(this,'tab-ce')">Company Criteria</button>
        <button class="tab-btn" onclick="switchTab(this,'tab-notes')">Important Notes</button>
        <button class="tab-btn" onclick="switchTab(this,'tab-docs')">Required Docs</button>
        <button class="tab-btn" onclick="switchTab(this,'tab-partners')">Partner Companies</button>
      </div>
      <div id="tab-se" class="tab-panel active">${renderCriteriaSection('studentEligibility',Array.isArray(c.studentEligibility)?c.studentEligibility:[])}</div>
      <div id="tab-ce" class="tab-panel">${renderCriteriaSection('companyRequirements',Array.isArray(c.companyRequirements)?c.companyRequirements:[])}</div>
      <div id="tab-notes" class="tab-panel">${renderCriteriaSection('importantNotes',Array.isArray(c.importantNotes)?c.importantNotes:[])}</div>
      <div id="tab-docs" class="tab-panel">${renderCriteriaSection('requiredDocs',Array.isArray(c.requiredDocs)?c.requiredDocs:[])}</div>
      <div id="tab-partners" class="tab-panel">
        <div class="card">
          <div class="card-title">Partner Companies</div>
          <div id="partner-list">${(Array.isArray(c.partnerCompanies)?c.partnerCompanies:[]).map((x,i)=>`
            <div style="display:flex;align-items:center;gap:10px;padding:7px 0;border-bottom:1px solid var(--border)">
              <span style="flex:1;font-size:13px">${x.text?x.text:x}</span>
              <button class="btn btn-danger btn-sm" onclick="removePartner(${i})">Remove</button>
            </div>`).join('')}</div>
          <div style="display:flex;gap:10px;margin-top:14px">
            <input id="new-partner" type="text" placeholder="Add new partner company name" />
            <button class="btn btn-primary btn-sm" onclick="addPartner()">+ Add</button>
          </div>
        </div>
      </div>`;
    window._criteria = {
      studentEligibility: Array.isArray(c.studentEligibility)?c.studentEligibility:[],
        companyRequirements: Array.isArray(c.companyRequirements)?c.companyRequirements:[],
        importantNotes: Array.isArray(c.importantNotes)?c.importantNotes:[],
        requiredDocs: Array.isArray(c.requiredDocs)?c.requiredDocs:[],
        partnerCompanies: Array.isArray(c.partnerCompanies)?c.partnerCompanies:[],
    };
  } catch(e) { showPageError(document.getElementById('page-criteria'), e.message); }
}

function renderCriteriaSection(section, items) {
  return `<div class="card">
    <div id="cl-${section}">${items.map(x=>`
      <div class="criteria-item" id="ci-${section}-${x.id}">
        <span class="criteria-check">✓</span>
        <input type="text" value="${x.text}" id="ci-text-${section}-${x.id}" style="flex:1" />
        <button class="btn btn-success btn-sm" onclick="saveCriteriaItem('${section}',${x.id})">Save</button>
        <button class="btn btn-danger btn-sm" onclick="deleteCriteriaItem('${section}',${x.id})">✕</button>
      </div>`).join('')}
    </div>
    <div style="display:flex;gap:10px;margin-top:14px">
      <input id="new-${section}" type="text" placeholder="Add new item..." />
      <button class="btn btn-primary btn-sm" onclick="addCriteriaItem('${section}')">+ Add</button>
    </div>
  </div>`;
}

async function saveCriteriaItem(section, id) {
  const text = document.getElementById('ci-text-'+section+'-'+id).value;
  window._criteria[section] = window._criteria[section].map(x=>x.id===id?{...x,text}:x);
  await api.updateCriteria(section, window._criteria[section]);
  showToast('Saved.','success');
}

async function deleteCriteriaItem(section, id) {
  await api.deleteCriteriaItem(section, id);
  window._criteria[section] = window._criteria[section].filter(x=>x.id!==id);
  document.getElementById('ci-'+section+'-'+id).remove();
  showToast('Deleted.','info');
}

async function addCriteriaItem(section) {
  const text = document.getElementById('new-'+section).value.trim();
  if (!text) return showToast('Enter criteria text.','error');
  const r = await api.addCriteriaItem(section, text);
  window._criteria[section].push({ id:r.id, text, editable:true });
  const list = document.getElementById('cl-'+section);
  const div  = document.createElement('div');
  div.className = 'criteria-item'; div.id = 'ci-'+section+'-'+r.id;
  div.innerHTML = `<span class="criteria-check">✓</span>
    <input type="text" value="${text}" id="ci-text-${section}-${r.id}" style="flex:1" />
    <button class="btn btn-success btn-sm" onclick="saveCriteriaItem('${section}',${r.id})">Save</button>
    <button class="btn btn-danger btn-sm"  onclick="deleteCriteriaItem('${section}',${r.id})">✕</button>`;
  list.appendChild(div);
  document.getElementById('new-'+section).value = '';
  showToast('Added.','success');
}

async function addPartner() {
  const name = document.getElementById('new-partner').value.trim();
  if (!name) return;
  window._criteria.partnerCompanies.push(name);
  await api.updateCriteria('partnerCompanies', window._criteria.partnerCompanies);
  document.getElementById('new-partner').value = '';
  showToast('Partner added.','success');
  initCriteria();
}

async function removePartner(idx) {
  window._criteria.partnerCompanies.splice(idx,1);
  await api.updateCriteria('partnerCompanies', window._criteria.partnerCompanies);
  showToast('Removed.','info');
  initCriteria();
}

async function initCompletions() {
  try {
    const completions = (await api.getCompletedApplications()).slice().sort((a, b) =>
      new Date(b.completedAt || 0) - new Date(a.completedAt || 0) || Number(b.id) - Number(a.id));
    const page = document.getElementById('page-completions');
    page.innerHTML = `
      <div class="page-header"><div>
        <div class="page-title">Internship Completions</div>
        <div class="page-subtitle">Review company evaluations and verified internship completions</div>
      </div></div>
      <div class="form-group"><label for="completion-search">Search student, company, or internship</label>
        <input id="completion-search" type="search" placeholder="Search..." style="width:100%;box-sizing:border-box" />
      </div>
      <div id="completion-list"></div>`;
    const render = () => {
      const query = document.getElementById('completion-search').value.trim().toLowerCase();
      const rows = completions.filter(item => {
        const searchable = `${item.studentDetails?.name || item.studentName || ''} ${item.companyDetails?.name || item.company || ''} ${item.internshipDetails?.title || item.internshipTitle || ''}`.toLowerCase();
        return searchable.includes(query);
      });
      document.getElementById('completion-list').innerHTML = rows.length ? rows.map(item => `
        <div class="card" style="margin-bottom:12px">
          <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start">
            <div>
              <div class="card-title">${item.studentDetails?.name || item.studentName} — ${item.internshipDetails?.title || item.internshipTitle}</div>
              <div class="text-muted">${item.companyDetails?.name || item.company}</div>
            </div>
            ${badge(item.status)}
          </div>
          <div class="meta" style="margin-top:8px">
            <span>📅 ${item.startDate || '—'} to ${item.endDate || '—'}</span>
            <span>⏱ ${item.hoursCompleted ?? '—'} hours</span>
            <span>⭐ ${item.performanceRating ?? '—'} / 5</span>
            <span>Recommended: ${item.recommendIntern ? 'Yes' : 'No'}</span>
          </div>
          ${item.supervisorFeedback ? `<p style="font-size:13px;margin:8px 0">${item.supervisorFeedback}</p>` : ''}
          ${item.completionNote ? `<div class="alert alert-warning">${item.completionNote}</div>` : ''}
          ${item.status === 'company_completed' ? `<div style="display:flex;gap:8px;margin-top:10px">
            <button class="btn btn-success btn-sm" onclick="reviewCompletion(${item.id},'verify')">Verify</button>
            <button class="btn btn-outline btn-sm" onclick="openCompletionQueryModal(${item.id})">Query</button>
          </div>` : ''}
        </div>`).join('') : '<div class="empty-state card"><p>No matching completions.</p></div>';
    };
    document.getElementById('completion-search').addEventListener('input', render);
    render();
  } catch (e) { showPageError(document.getElementById('page-completions'), e.message); }
}

async function reviewCompletion(id, action, note = '') {
  try {
    await api.verifyApplicationCompletion(id, action, note);
    closeModal();
    showToast(action === 'verify' ? 'Internship completion verified.' : 'Completion query sent to the company.', 'success');
    await initCompletions();
    updateSidebarBadges();
  } catch (e) { showToast(e.message, 'error'); }
}

function openCompletionQueryModal(id) {
  openModal(`
    <h3>Query Completion Evaluation</h3>
    <div class="form-group"><label for="completion-query-note">Note to company *</label><textarea id="completion-query-note" maxlength="2000" placeholder="Explain what needs to be corrected or clarified."></textarea></div>
    <div class="modal-actions"><button type="button" class="btn btn-outline" id="completion-query-cancel">Cancel</button><button type="button" class="btn btn-warning" id="completion-query-submit">Send Query</button></div>`);
  document.getElementById('completion-query-cancel').addEventListener('click', closeModal);
  document.getElementById('completion-query-submit').addEventListener('click', () => {
    const note = document.getElementById('completion-query-note').value.trim();
    if (!note) return showToast('Please enter a note for the company.', 'error');
    reviewCompletion(id, 'query', note);
  });
}

    // ── MONITOR POSTS ─────────────────────────────────────────────────
         async function initMonitorPosts() {
         try {
               const internships = await api.getAllInternshipsForAdmin();
                document.getElementById('page-monitor-posts').innerHTML = `
             <div class="page-header"><div><div class="page-title">Monitor Internship Posts</div></div></div>
      <div class="card"><div class="table-wrap"><table>
        <thead><tr><th>Title</th><th>Company</th><th>City</th><th>Deadline</th><th>Duration</th><th>Applicants</th><th>Riphah</th><th>Status</th></tr></thead>
        <tbody>${!internships.length?`<tr><td colspan="8" style="text-align:center;color:var(--muted);padding:40px">No internships posted yet.</td></tr>`:
          internships.map(i=>`<tr>
            <td>${i.title}</td>
            <td class="text-teal">${i.company}</td>
            <td>📍 ${i.city}</td>
            <td>${i.deadline}</td>
            <td style="font-size:12px">${i.duration}</td>
            <td>${i.applicantsCount}</td>
     <td>${i.riphahApproved === true?'<span class="text-green">✓</span>':'<span class="text-gold">⏳</span>'}</td>
      <td>${badge(i.status)}</td>
          </tr>`).join('')}
        </tbody>
      </table></div></div>`;
  } catch(e) { showPageError(document.getElementById('page-monitor-posts'), e.message); }
}

// ── REPORTS ───────────────────────────────────────────────────────
async function initReports() {
  try {
    const [stats, internships, completions] = await Promise.all([
      api.getAdminStats(),
      api.getAllInternshipsForAdmin(),
      api.getCompletedApplications(),
    ]);
    const verifiedCompletions = completions.filter(item => item.status === 'completed');
    const averageRating = verifiedCompletions.length
      ? (verifiedCompletions.reduce((total, item) => total + Number(item.performanceRating || 0), 0) / verifiedCompletions.length).toFixed(1)
      : '—';
    const cityMap = {};
    internships.forEach(i=>{ cityMap[i.city]=(cityMap[i.city]||0)+1; });
    document.getElementById('page-reports').innerHTML = `
      <div class="page-header"><div><div class="page-title">Reports & Analytics</div></div></div>
      <div class="stat-grid">
        <div class="stat-card"><div class="stat-num">${stats.totalInternships ?? 0}</div><div class="stat-label">Total Postings</div></div>
        <div class="stat-card gold"><div class="stat-num">${stats.verifiedStudents ?? 0}</div><div class="stat-label">Verified Students</div></div>
        <div class="stat-card green"><div class="stat-num">${stats.verifiedCompanies ?? 0}</div><div class="stat-label">Verified Companies</div></div>
        <div class="stat-card purple"><div class="stat-num">${stats.sysadminApproved ?? 0}</div><div class="stat-label">Riphah Approved Posts</div></div>
        <div class="stat-card green"><div class="stat-num">${verifiedCompletions.length}</div><div class="stat-label">Completed Internships</div></div>
        <div class="stat-card gold"><div class="stat-num">${averageRating}</div><div class="stat-label">Average Completion Rating</div></div>
      </div>
      <div class="card">
        <div class="card-title">City Distribution</div>
        ${Object.entries(cityMap).length?Object.entries(cityMap).map(([city,count])=>`
          <div style="margin-bottom:14px">
            <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:5px">
              <span>${city}</span><span class="text-teal font-bold">${count} internship${count>1?'s':''}</span>
            </div>
            <div class="progress-wrap"><div class="progress-bar" style="width:${Math.round(count/internships.length*100)}%"></div></div>
          </div>`).join(''):'<p class="text-muted">No data yet.</p>'}
      </div>
      <div class="card">
        <div class="card-title">Application Pipeline</div>
        ${[['Pending',stats.pendingApplications ?? 0,'var(--gold)'],['Confirmed',stats.confirmedApplications ?? 0,'var(--green)']].map(([l,v,c])=>`
          <div style="margin-bottom:14px">
            <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:5px">
              <span>${l}</span><span style="font-weight:700;color:${c}">${v}</span>
            </div>
            <div class="progress-wrap"><div class="progress-bar" style="width:${(stats.totalApplications ?? 0)?Math.round(v/(stats.totalApplications ?? 0)*100):0}%;background:${c}"></div></div>
          </div>`).join('')}
      </div>`;
  } catch(e) { showPageError(document.getElementById('page-reports'), e.message); }
}
