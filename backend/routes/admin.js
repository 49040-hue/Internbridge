const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { authMiddleware, requireRole } = require('../middleware/auth');
const { sendMail } = require('../utils/email');
const { createNotification } = require('./notifications');
const { parseJson } = require('../utils/json');

// ── UNIVERSITY ADMIN ──────────────────────────────────────────────────

// GET /api/admin/stats
// University reviewers and system administrators can read stats using path parameters and any query filters supported by this endpoint; it returns the requested data or a not-found/error response. Keeping this read in the router applies its access and record-scoping rules consistently.
router.get('/stats', authMiddleware, requireRole('university', 'sysadmin'), async (req, res) => {
  try {
    const [studentsTotal] = await db.execute("SELECT COUNT(*) as c FROM users WHERE role = 'student'");
    const [studentsVerified] = await db.execute("SELECT COUNT(*) as c FROM users WHERE role = 'student' AND accountStatus = 'verified'");
    const [studentsPending] = await db.execute("SELECT COUNT(*) as c FROM users WHERE role = 'student' AND accountStatus = 'pending_verification'");
    const [companiesTotal] = await db.execute("SELECT COUNT(*) as c FROM users WHERE role = 'company'");
    const [companiesVerified] = await db.execute("SELECT COUNT(*) as c FROM users WHERE role = 'company' AND status = 'verified'");
    const [companiesPending] = await db.execute("SELECT COUNT(*) as c FROM users WHERE role = 'company' AND status = 'pending'");
    const [internshipsTotal] = await db.execute('SELECT COUNT(*) as c FROM internships');
    const [openInternships] = await db.execute("SELECT COUNT(*) as c FROM internships WHERE status = 'open'");
    const [sysadminApproved] = await db.execute('SELECT COUNT(*) as c FROM internships WHERE sysadminApproved = 1');
    const [pendingApproval] = await db.execute("SELECT COUNT(*) as c FROM internships WHERE COALESCE(sysadminApproved, 0) = 0 AND status = 'open'");
    const [applicationsTotal] = await db.execute('SELECT COUNT(*) as c FROM applications');
    const [applicationsPending] = await db.execute("SELECT COUNT(*) as c FROM applications WHERE status = 'pending'");
    const [applicationsAccepted] = await db.execute("SELECT COUNT(*) as c FROM applications WHERE status = 'company_accepted'");
    const [applicationsConfirmed] = await db.execute("SELECT COUNT(*) as c FROM applications WHERE status IN ('student_confirmed','sysadmin_approved')");
    const [openComplaints] = await db.execute("SELECT COUNT(*) as c FROM complaints WHERE status = 'open'");

    res.json({
      totalStudents: studentsTotal[0].c,
      verifiedStudents: studentsVerified[0].c,
      pendingStudents: studentsPending[0].c,
      totalCompanies: companiesTotal[0].c,
      verifiedCompanies: companiesVerified[0].c,
      pendingCompanies: companiesPending[0].c,
      totalInternships: internshipsTotal[0].c,
      openInternships: openInternships[0].c,
      sysadminApproved: sysadminApproved[0].c,
      pendingApproval: pendingApproval[0].c,
      totalApplications: applicationsTotal[0].c,
      pendingApplications: applicationsPending[0].c,
      acceptedApplications: applicationsAccepted[0].c,
      confirmedApplications: applicationsConfirmed[0].c,
      openComplaints: openComplaints[0].c,
    });
  } catch (err) {
    console.error('Stats error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/admin/students/pending
// University reviewers and system administrators can read students pending using path parameters and any query filters supported by this endpoint; it returns the requested data or a not-found/error response. Keeping this read in the router applies its access and record-scoping rules consistently.
router.get('/students/pending', authMiddleware, requireRole('university', 'sysadmin'), async (req, res) => {
  try {
    const [rows] = await db.execute("SELECT * FROM users WHERE role = 'student' AND accountStatus = 'pending_verification'");
    const pending = rows.map(s => {
      const { password, ...safe } = s;
      const issues = [];
      if ((s.creditHours||0) < 60) issues.push(`Credit hours below 60 (${s.creditHours||0}/60)`);
      if ((s.cgpa||0) < 2.0) issues.push(`CGPA below 2.0 (current: ${s.cgpa||0})`);
      if (!s.enrolled) issues.push('Not marked as enrolled');
      return { ...safe, eligibilityIssues: issues };
    });
    res.json(pending);
  } catch (err) {
    console.error('Pending students error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// PATCH /api/admin/students/:id — verify or reject student
// University reviewers and system administrators can update students using path parameters and the JSON request body; it returns the updated result or a validation/error response. The route keeps updates subject to its authorization and workflow checks.
router.patch('/students/:id', authMiddleware, requireRole('university', 'sysadmin'), async (req, res) => {
  const { decision, reason } = req.body;
  if (!['approve', 'reject'].includes(decision))
    return res.status(400).json({ error: 'Decision must be approve or reject.' });
  try {
    const [rows] = await db.execute('SELECT * FROM users WHERE id = ? AND role = ? LIMIT 1', [parseInt(req.params.id), 'student']);
    const student = rows[0];
    if (!student) return res.status(404).json({ error: 'Student not found.' });
    if (decision === 'approve') {
        await db.execute('UPDATE users SET accountStatus = ?, verifiedAt = ?, rejectionReason = NULL WHERE id = ?', ['verified', new Date().toISOString(), student.id]);
        console.log(`Student account verified: ${student.name}`);
        // Send approval email (do not block response)
        try {
          const from = `InternBridge <${process.env.EMAIL_USER}>`;
          const subject = 'InternBridge — Account Approved';
          const html = `
            <p>Hi ${student.name || ''},</p>
            <p>Congratulations! Your InternBridge account has been approved by the university admin. You can now log in and start applying for internships.</p>
            <p>— InternBridge</p>`;
          await sendMail({ from, to: student.email, subject, html });
        } catch (e) {
          console.error('Failed to send student approval email:', e);
        }
        // Create in-app notification (non-blocking)
        try { await createNotification(student.id, 'Account Approved', 'Your account has been approved!', 'success'); } catch (e) { console.error('createNotification error:', e); }
    } else {
      await db.execute('UPDATE users SET accountStatus = ?, rejectionReason = ? WHERE id = ?', ['rejected', reason || 'Does not meet eligibility criteria.', student.id]);
      console.warn(`Student verification rejected: ${student.name}`);
      // Send rejection email (do not block response)
        try {
        const from = `InternBridge <${process.env.EMAIL_USER}>`;
        const subject = 'InternBridge — Account Not Approved';
        const html = `
          <p>Hi ${student.name || ''},</p>
          <p>Unfortunately your InternBridge registration was not approved.</p>
          <p>Reason: ${reason || 'Does not meet eligibility criteria.'}</p>
          <p>Please contact your university admin for more information.</p>
          <p>— InternBridge</p>`;
        await sendMail({ from, to: student.email, subject, html });
      } catch (e) {
        console.error('Failed to send student rejection email:', e);
      }
      // Create in-app notification (non-blocking)
      try { await createNotification(student.id, 'Account Rejected', reason || 'Does not meet eligibility criteria.', 'error'); } catch (e) { console.error('createNotification error:', e); }
    }
    res.json({ message: `Student ${decision}d.` });
  } catch (err) {
    console.error('Patch student error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/admin/students — all students with details
// University reviewers and system administrators can read students using path parameters and any query filters supported by this endpoint; it returns the requested data or a not-found/error response. Keeping this read in the router applies its access and record-scoping rules consistently.
router.get('/students', authMiddleware, requireRole('university', 'sysadmin'), async (req, res) => {
  try {
    const [studentsRows] = await db.execute("SELECT id, name, email, university, department, program, semester, cgpa, creditHours, electiveCourse, skills, enrolled, accountStatus, status, registeredAt FROM users WHERE role = 'student'");
    const [applicationCounts] = await db.execute("SELECT studentId, COUNT(*) AS total, SUM(status IN ('student_confirmed','sysadmin_approved')) AS confirmed FROM applications GROUP BY studentId");
    const countsByStudentId = new Map(applicationCounts.map(row => [row.studentId, row]));
    const students = studentsRows.map(student => {
      const counts = countsByStudentId.get(student.id);
      return {
        ...student,
        applicationCount: Number(counts && counts.total) || 0,
        confirmedCount: Number(counts && counts.confirmed) || 0,
      };
    }).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' })
      || String(a.email || '').localeCompare(String(b.email || ''), undefined, { sensitivity: 'base' }));
    res.json(students);
  } catch (err) {
    console.error('Get students error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/admin/students-list — lightweight list of verified students for university dropdowns
// University reviewers and system administrators can read students list using path parameters and any query filters supported by this endpoint; it returns the requested data or a not-found/error response. Keeping this read in the router applies its access and record-scoping rules consistently.
router.get('/students-list', authMiddleware, requireRole('university', 'sysadmin'), async (req, res) => {
  try {
    const [rows] = await db.execute("SELECT id, name, email, university, program, semester, accountStatus FROM users WHERE role = 'student' AND accountStatus = 'verified' ORDER BY name");
    res.json(rows);
  } catch (err) {
    console.error('Get students-list error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/admin/students/:id — full student details
// University reviewers and system administrators can read students using path parameters and any query filters supported by this endpoint; it returns the requested data or a not-found/error response. Keeping this read in the router applies its access and record-scoping rules consistently.
router.get('/students/:id', authMiddleware, requireRole('university', 'sysadmin'), async (req, res) => {
  try {
    const [rows] = await db.execute('SELECT * FROM users WHERE id = ? AND role = ? LIMIT 1', [parseInt(req.params.id), 'student']);
    const student = rows[0];
    if (!student) return res.status(404).json({ error: 'Student not found.' });
    const { password, ...safe } = student;
    const issues = [];
    if ((student.creditHours||0) < 60) issues.push(`Credit hours below 60`);
    if ((student.cgpa||0) < 2.0) issues.push(`CGPA below 2.0`);
    if (!student.electiveCourse) issues.push('No elective course listed');
    const [applications] = await db.execute('SELECT * FROM applications WHERE studentId = ?', [student.id]);
    const [feedback] = await db.execute('SELECT * FROM universityFeedback WHERE studentId = ?', [student.id]);
    const [complaints] = await db.execute('SELECT * FROM complaints WHERE studentId = ?', [student.id]);
    res.json({ ...safe, eligibilityIssues: issues, applications, feedback, complaints });
  } catch (err) {
    console.error('Get student error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/admin/companies
// University reviewers and system administrators can read companies using path parameters and any query filters supported by this endpoint; it returns the requested data or a not-found/error response. Keeping this read in the router applies its access and record-scoping rules consistently.
router.get('/companies', authMiddleware, requireRole('university', 'sysadmin'), async (req, res) => {
  try {
    const [companiesRows] = await db.execute("SELECT id, name, email, role, city, status, registeredAt, pasha, pseb, secp, cmmi, operational, rejectionReason FROM users WHERE role = 'company'");
    const companyIds = companiesRows.map(c => c.id);
    const [countRows] = companyIds.length
      ? await db.execute(`SELECT companyId, COUNT(*) AS c FROM internships WHERE companyId IN (${companyIds.map(() => '?').join(',')}) GROUP BY companyId`, companyIds)
      : [[]];
    const countsByCompanyId = new Map(countRows.map(row => [row.companyId, row.c]));
    let filesByCompanyId = new Map();
    if (companyIds.length) {
      try {
        const [files] = await db.execute(`SELECT id, ownerId, fileName FROM uploadedFiles WHERE ownerId IN (${companyIds.map(() => '?').join(',')})`, companyIds);
        filesByCompanyId = new Map();
        for (const file of files) {
          if (!filesByCompanyId.has(file.ownerId)) filesByCompanyId.set(file.ownerId, []);
          filesByCompanyId.get(file.ownerId).push(file);
        }
      } catch (e) {
        console.error('Failed to fetch uploaded files for companies:', e);
      }
    }
    const companies = companiesRows.map(c => {
      const { password, ...safe } = c;
      let regCertDoc = null;
      let cmmiDoc = null;
      for (const file of filesByCompanyId.get(c.id) || []) {
        if (file.fileName && file.fileName.startsWith('reg-cert_')) regCertDoc = `/api/profile/file/${file.id}`;
        if (file.fileName && file.fileName.startsWith('cmmi_cert_')) cmmiDoc = `/api/profile/file/${file.id}`;
      }
      return { ...safe, internshipsCount: countsByCompanyId.get(c.id) || 0, regCertDoc, cmmiDoc };
    });
    res.json(companies);
  } catch (err) {
    console.error('Get companies error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// PATCH /api/admin/companies/:id — verify or reject company
// University reviewers and system administrators can update companies using path parameters and the JSON request body; it returns the updated result or a validation/error response. The route keeps updates subject to its authorization and workflow checks.
router.patch('/companies/:id', authMiddleware, requireRole('university', 'sysadmin'), async (req, res) => {
  const { status, reason } = req.body;
  if (!['verified', 'rejected'].includes(status))
    return res.status(400).json({ error: 'Status must be verified or rejected.' });
  try {
    const [rows] = await db.execute('SELECT * FROM users WHERE id = ? AND role = ? LIMIT 1', [parseInt(req.params.id), 'company']);
    const company = rows[0];
    if (!company) return res.status(404).json({ error: 'Company not found.' });
    await db.execute('UPDATE users SET status = ?, rejectionReason = ? WHERE id = ?', [status, reason || null, company.id]);
    console.log(`Company ${company.name} ${status} by ${req.user.role}`);

    // Send email notification to company
    try {
      const from = `InternBridge <${process.env.EMAIL_USER}>`;
      if (status === 'verified') {
        const subject = 'InternBridge — Company registration approved';
        const html = `
          <p>Dear ${company.name || 'Company'},</p>
          <p>Congratulations! Your company <strong>${company.name}</strong> has been approved by the university administrator.</p>
          <p>You can now log in using the email <strong>${company.email}</strong> to post internship listings and manage applications on InternBridge.</p>
          <p>If you have any questions, please reply to this email or contact the university administration.</p>
          <p>Best regards,<br/>InternBridge Team</p>`;
        await sendMail({ from, to: company.email, subject, html });
      } else if (status === 'rejected') {
        const subject = 'InternBridge — Company registration rejected';
        const html = `
          <p>Dear ${company.name || 'Company'},</p>
          <p>We regret to inform you that your company registration on InternBridge has been <strong>rejected</strong>.</p>
          <p>Reason: ${reason || 'Does not meet the university criteria.'}</p>
          <p>You may re-register after addressing the issues mentioned above.</p>
          <p>If you believe this decision is in error, please contact the university administration with supporting documentation.</p>
          <p>Best regards,<br/>InternBridge Team</p>`;
        await sendMail({ from, to: company.email, subject, html });
      }
    } catch (e) {
      console.error('Failed to send company notification email:', e);
    }

    res.json({ message: `Company ${status}.` });
  } catch (err) {
    console.error('Patch company error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/admin/complaints
// University reviewers and system administrators can read complaints using path parameters and any query filters supported by this endpoint; it returns the requested data or a not-found/error response. Keeping this read in the router applies its access and record-scoping rules consistently.
router.get('/complaints', authMiddleware, requireRole('university', 'sysadmin'), async (req, res) => {
  try {
    const [rows] = await db.execute('SELECT c.*, u.email AS studentEmail FROM complaints c LEFT JOIN users u ON u.id = c.studentId');
    res.json(rows);
  } catch (err) {
    console.error('Get complaints error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/admin/complaints/mine — student-facing complaints (only their own)
// Authenticated users can read complaints mine using path parameters and any query filters supported by this endpoint; it returns the requested data or a not-found/error response. Keeping this read in the router applies its access and record-scoping rules consistently.
router.get('/complaints/mine', authMiddleware, async (req, res) => {
  try {
    const [rows] = await db.execute('SELECT * FROM complaints WHERE studentId = ? ORDER BY submittedAt DESC', [req.user.id]);
    res.json(rows);
  } catch (err) {
    console.error('Get my complaints error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// PATCH /api/admin/complaints/:id — respond to complaint
// University reviewers and system administrators can update complaints using path parameters and the JSON request body; it returns the updated result or a validation/error response. The route keeps updates subject to its authorization and workflow checks.
router.patch('/complaints/:id', authMiddleware, requireRole('university', 'sysadmin'), async (req, res) => {
  const { response } = req.body;
  if (!response) return res.status(400).json({ error: 'Response is required.' });
  try {
    const [rows] = await db.execute('SELECT * FROM complaints WHERE id = ? LIMIT 1', [parseInt(req.params.id)]);
    const complaint = rows[0];
    if (!complaint) return res.status(404).json({ error: 'Complaint not found.' });
    const respondedAt = new Date().toISOString();
    await db.execute('UPDATE complaints SET adminResponse = ?, status = ?, respondedAt = ? WHERE id = ?', [response, 'resolved', respondedAt, complaint.id]);
    console.log(`Complaint #${complaint.id} resolved by ${req.user.name}`);
    const [updated] = await db.execute('SELECT * FROM complaints WHERE id = ? LIMIT 1', [complaint.id]);
    res.json(updated[0]);
  } catch (err) {
    console.error('Patch complaint error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// POST /api/admin/complaints — company files complaint
// Require either applicationId OR studentId+studentName to create an actionable complaint
// Companies can submit complaints using any path parameters and the JSON request body; it returns the operation result or a validation/error response. Keeping this operation in the router preserves its validation and workflow checks.
router.post('/complaints', authMiddleware, requireRole('company'), async (req, res) => {
  const { applicationId, studentId, studentName, subject, description } = req.body;
  if (!subject || !description) return res.status(400).json({ error: 'Subject and description are required.' });
  try {
    let targetStudentId = null, targetStudentName = 'Unknown', internshipTitle = '';
    if (applicationId) {
      const [appRows] = await db.execute('SELECT * FROM applications WHERE id = ? LIMIT 1', [applicationId]);
      const app = appRows[0];
      if (app) {
        if (String(app.companyId) !== String(req.user.id)) {
          return res.status(403).json({ error: 'This application does not belong to your company.' });
        }
        if (app.status !== 'student_confirmed' && app.status !== 'sysadmin_approved') {
          return res.status(400).json({ error: 'Complaints can only be filed for confirmed applications.' });
        }
        targetStudentId = app.studentId; targetStudentName = app.studentName; internshipTitle = app.internshipTitle;
      } else {
        return res.status(404).json({ error: 'Application not found.' });
      }
    } else if (studentId) {
      // If company provides a studentId, verify existence
      const [sRows] = await db.execute('SELECT id, name FROM users WHERE id = ? AND role = ? LIMIT 1', [parseInt(studentId), 'student']);
      if (!sRows.length) return res.status(404).json({ error: 'Student not found.' });
      targetStudentId = sRows[0].id; targetStudentName = studentName || sRows[0].name;
    } else {
      return res.status(400).json({ error: 'Provide applicationId or studentId to identify the complaint target.' });
    }

    const submittedAt = new Date().toISOString();
    const insertSQL = `INSERT INTO complaints (fromId,fromName,studentId,studentName,internshipTitle,applicationId,subject,description,submittedAt,status,adminResponse,respondedAt)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`;
    const params = [req.user.id, req.user.name, targetStudentId, targetStudentName, internshipTitle, applicationId || null, subject, description, submittedAt, 'open', null, null];
    const [result] = await db.execute(insertSQL, params);
    const [newRows] = await db.execute('SELECT * FROM complaints WHERE id = ? LIMIT 1', [result.insertId]);
    console.log(`Complaint filed by ${req.user.name}: ${subject}`);
    res.status(201).json(newRows[0]);
  } catch (err) {
    console.error('Create complaint error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/admin/feedback
// University reviewers and system administrators can read feedback using path parameters and any query filters supported by this endpoint; it returns the requested data or a not-found/error response. Keeping this read in the router applies its access and record-scoping rules consistently.
router.get('/feedback', authMiddleware, requireRole('university', 'sysadmin'), async (req, res) => {
  try {
    const [rows] = await db.execute('SELECT * FROM universityFeedback');
    res.json(rows);
  } catch (err) {
    console.error('Get feedback error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// POST /api/admin/feedback — send feedback to student
// University reviewers and system administrators can submit feedback using any path parameters and the JSON request body; it returns the operation result or a validation/error response. Keeping this operation in the router preserves its validation and workflow checks.
router.post('/feedback', authMiddleware, requireRole('university', 'sysadmin'), async (req, res) => {
  const { studentId, studentName, subject, message, category } = req.body;
  if (!studentId || !subject || !message) return res.status(400).json({ error: 'Student, subject and message are required.' });
  try {
    const sentAt = new Date().toISOString();
    const insertSQL = `INSERT INTO universityFeedback (studentId,studentName,subject,message,category,sentByName,sentAt,\`read\`)
      VALUES (?,?,?,?,?,?,?,?)`;
    const params = [studentId, studentName||'Student', subject, message, category||'General', req.user.name, sentAt, 0];
    const [result] = await db.execute(insertSQL, params);
    const [newRows] = await db.execute('SELECT * FROM universityFeedback WHERE id = ? LIMIT 1', [result.insertId]);
    console.log(`Feedback sent to ${studentName} by ${req.user.name}`);
    // Send email to the student (non-blocking)
    try {
      const [sRows] = await db.execute('SELECT email, name FROM users WHERE id = ? LIMIT 1', [studentId]);
      const s = sRows[0];
      if (s && s.email) {
        const from = `InternBridge <${process.env.EMAIL_USER}>`;
        const subjectMail = 'New Feedback from University — InternBridge';
        const html = `
          <p>Dear ${s.name || studentName || 'Student'},</p>
          <p>Your university coordinator has sent you a <strong>${category||'General'}</strong> message regarding: <strong>${subject}</strong>.</p>
          <p><strong>Message:</strong><br/>${message}</p>
          <p>Please log in to InternBridge to view and respond.</p>
          <p>— InternBridge</p>`;
        try { await sendMail({ from, to: s.email, subject: subjectMail, html }); } catch (e) { console.error('Failed to send feedback email to student:', e); }
      }
    } catch (e) {
      console.error('Error fetching student email for feedback notification:', e);
    }
    res.status(201).json(newRows[0]);
  } catch (err) {
    console.error('Create feedback error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// PATCH /api/admin/feedback/:id/read — mark feedback as read by student
// Authenticated users can update feedback read using path parameters and the JSON request body; it returns the updated result or a validation/error response. The route keeps updates subject to its authorization and workflow checks.
router.patch('/feedback/:id/read', authMiddleware, async (req, res) => {
  try {
    await db.execute('UPDATE universityFeedback SET `read` = 1 WHERE id = ? AND studentId = ?', [parseInt(req.params.id), req.user.id]);
    res.json({ message: 'Marked as read.' });
  } catch (e) {
    console.error('Mark feedback read error:', e);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// DELETE /api/admin/feedback/:id — delete feedback (university/sysadmin only)
// University reviewers and system administrators can remove feedback using path parameters identifying the target record; it returns a success result or a not-found/error response. The route keeps this destructive operation subject to its authorization and ownership checks.
router.delete('/feedback/:id', authMiddleware, requireRole('university','sysadmin'), async (req, res) => {
  try {
    await db.execute('DELETE FROM universityFeedback WHERE id = ?', [parseInt(req.params.id)]);
    res.json({ message: 'Feedback deleted.' });
  } catch (e) {
    console.error('Delete feedback error:', e);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/admin/activity
// University reviewers and system administrators can read activity using path parameters and any query filters supported by this endpoint; it returns the requested data or a not-found/error response. Keeping this read in the router applies its access and record-scoping rules consistently.
router.get('/activity', authMiddleware, requireRole('university', 'sysadmin'), async (req, res) => {
  try {
    const [rows] = await db.execute('SELECT * FROM activityLog ORDER BY timestamp DESC LIMIT 50');
    res.json(rows);
  } catch (err) {
    console.error('Get activity error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/admin/uni-profile — get current university admin profile
// University reviewers can read uni profile using path parameters and any query filters supported by this endpoint; it returns the requested data or a not-found/error response. Keeping this read in the router applies its access and record-scoping rules consistently.
router.get('/uni-profile', authMiddleware, requireRole('university'), async (req, res) => {
  try {
    const [rows] = await db.execute('SELECT * FROM users WHERE id = ? AND role = ? LIMIT 1', [req.user.id, 'university']);
    const user = rows[0];
    if (!user) return res.status(404).json({ error: 'University admin profile not found.' });
    const { password, ...safe } = user;
    res.json(safe);
  } catch (err) {
    console.error('Get uni profile error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// PUT /api/admin/uni-profile — update university admin profile fields
// University reviewers can update uni profile using path parameters and the JSON request body; it returns the updated result or a validation/error response. The route keeps updates subject to its authorization and workflow checks.
router.put('/uni-profile', authMiddleware, requireRole('university'), async (req, res) => {
  const { name, email, phone, address, website, description } = req.body;
  try {
    const [rows] = await db.execute('SELECT * FROM users WHERE id = ? AND role = ? LIMIT 1', [req.user.id, 'university']);
    const user = rows[0];
    if (!user) return res.status(404).json({ error: 'University admin profile not found.' });

    if (email && email.toLowerCase() !== (user.email || '').toLowerCase()) {
      const [exists] = await db.execute('SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND id != ? LIMIT 1', [email, req.user.id]);
      if (exists.length) return res.status(409).json({ error: 'This email address is already registered.' });
    }

    const updatedName = name || user.name;
    const updatedEmail = email || user.email;
    const updatedPhone = typeof phone !== 'undefined' ? phone : user.phone || null;
    const updatedAddress = typeof address !== 'undefined' ? address : user.address || null;
    const updatedWebsite = typeof website !== 'undefined' ? website : user.website || null;
    const updatedDescription = typeof description !== 'undefined' ? description : user.description || null;

    await db.execute('UPDATE users SET name = ?, email = ?, phone = ?, address = ?, website = ?, description = ? WHERE id = ?', [updatedName, updatedEmail, updatedPhone, updatedAddress, updatedWebsite, updatedDescription, req.user.id]);

    const [updatedRows] = await db.execute('SELECT * FROM users WHERE id = ? LIMIT 1', [req.user.id]);
    const { password, ...safe } = updatedRows[0];
    console.log(`University profile updated by ${req.user.name}`);
    res.json(safe);
  } catch (err) {
    console.error('Update uni profile error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// ── CRITERIA ──────────────────────────────────────────────────────────
// GET /api/admin/criteria
// Public callers can read criteria using path parameters and any query filters supported by this endpoint; it returns the requested data or a not-found/error response. Keeping this read in the router applies its access and record-scoping rules consistently.
router.get('/criteria', async (req, res) => {
  try {
    const [rows] = await db.execute('SELECT section, items FROM criteria');
    const obj = {};
    for (const r of rows) obj[r.section] = parseJson(r.items, []);
    res.json(obj);
  } catch (err) {
    console.error('Get criteria error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// PUT /api/admin/criteria/:section
// University reviewers and system administrators can update criteria using path parameters and the JSON request body; it returns the updated result or a validation/error response. The route keeps updates subject to its authorization and workflow checks.
router.put('/criteria/:section', authMiddleware, requireRole('university', 'sysadmin'), async (req, res) => {
  const { section } = req.params;
  try {
    const [rows] = await db.execute('SELECT * FROM criteria WHERE section = ? LIMIT 1', [section]);
    if (!rows.length) return res.status(404).json({ error: 'Section not found.' });
    await db.execute('UPDATE criteria SET items = ? WHERE section = ?', [JSON.stringify(req.body.items || []), section]);
    console.log(`Criteria updated: ${section} by ${req.user.name}`);
    const [updated] = await db.execute('SELECT section, items FROM criteria');
    const obj = {};
    for (const r of updated) obj[r.section] = parseJson(r.items, []);
    res.json(obj);
  } catch (err) {
    console.error('Put criteria error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// POST /api/admin/criteria/:section/item
// University reviewers and system administrators can submit criteria item using any path parameters and the JSON request body; it returns the operation result or a validation/error response. Keeping this operation in the router preserves its validation and workflow checks.
router.post('/criteria/:section/item', authMiddleware, requireRole('university', 'sysadmin'), async (req, res) => {
  const { section } = req.params;
  try {
    const [rows] = await db.execute('SELECT * FROM criteria WHERE section = ? LIMIT 1', [section]);
    if (!rows.length) return res.status(404).json({ error: 'Section not found.' });
    const items = parseJson(rows[0].items, []);
    const id = Date.now();
    items.push({ id, text: req.body.text });
    await db.execute('UPDATE criteria SET items = ? WHERE section = ?', [JSON.stringify(items), section]);
    console.log(`Criteria item added to ${section}`);
    res.status(201).json({ id, text: req.body.text });
  } catch (err) {
    console.error('Post criteria item error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// DELETE /api/admin/criteria/:section/item/:id
// University reviewers and system administrators can remove criteria item using path parameters identifying the target record; it returns a success result or a not-found/error response. The route keeps this destructive operation subject to its authorization and ownership checks.
router.delete('/criteria/:section/item/:id', authMiddleware, requireRole('university', 'sysadmin'), async (req, res) => {
  const { section, id } = req.params;
  try {
    const [rows] = await db.execute('SELECT * FROM criteria WHERE section = ? LIMIT 1', [section]);
    if (!rows.length) return res.status(404).json({ error: 'Section not found.' });
    const items = parseJson(rows[0].items, []);
    const filtered = items.filter(x => x.id.toString() !== id.toString());
    await db.execute('UPDATE criteria SET items = ? WHERE section = ?', [JSON.stringify(filtered), section]);
    res.json({ message: 'Item deleted.' });
  } catch (err) {
    console.error('Delete criteria item error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// ── SYSTEM ADMIN ONLY ─────────────────────────────────────────────────

// GET /api/admin/users
// System administrators can read users using path parameters and any query filters supported by this endpoint; it returns the requested data or a not-found/error response. Keeping this read in the router applies its access and record-scoping rules consistently.
router.get('/users', authMiddleware, requireRole('sysadmin'), async (req, res) => {
  try {
    const [rows] = await db.execute('SELECT id, name, email, role, program, cgpa, creditHours, accountStatus, COALESCE(accountStatus, status) AS verificationStatus, pasha, pseb, secp, cmmi, status FROM users');
    const result = rows.map(u => {
      const { password, ...safe } = u;
      return safe;
    });
    res.json(result);
  } catch (err) {
    console.error('Get users error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// DELETE /api/admin/users/:id
// System administrators can remove users using path parameters identifying the target record; it returns a success result or a not-found/error response. The route keeps this destructive operation subject to its authorization and ownership checks.
router.delete('/users/:id', authMiddleware, requireRole('sysadmin'), async (req, res) => {
  try {
    const [rows] = await db.execute('SELECT * FROM users WHERE id = ? LIMIT 1', [parseInt(req.params.id)]);
    const user = rows[0];
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (user.role === 'sysadmin' && user.id === req.user.id) return res.status(403).json({ error: 'Cannot delete your own system admin account.' });
    await db.execute('DELETE FROM users WHERE id = ?', [user.id]);
    console.log(`User deleted: ${user.name} by ${req.user.name}`);
    res.json({ message: 'User deleted.' });
  } catch (err) {
    console.error('Delete user error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// POST /api/admin/users/reset-password
// System administrators can submit users reset password using any path parameters and the JSON request body; it returns the operation result or a validation/error response. Keeping this operation in the router preserves its validation and workflow checks.
router.post('/users/reset-password', authMiddleware, requireRole('sysadmin'), async (req, res) => {
  const { userId, newPassword } = req.body;
  if (!newPassword || newPassword.length < 6)
    return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  try {
    const [rows] = await db.execute('SELECT * FROM users WHERE id = ? LIMIT 1', [parseInt(userId)]);
    const user = rows[0];
    if (!user) return res.status(404).json({ error: 'User not found.' });
    const hashed = bcrypt.hashSync(newPassword, 10);
    await db.execute('UPDATE users SET password = ? WHERE id = ?', [hashed, user.id]);
    console.log(`Password reset for ${user.name} by System Admin`);
    res.json({ message: 'Password reset successfully.' });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// POST /api/admin/users/create-admin
// System administrators can submit users create admin using any path parameters and the JSON request body; it returns the operation result or a validation/error response. Keeping this operation in the router preserves its validation and workflow checks.
router.post('/users/create-admin', authMiddleware, requireRole('sysadmin'), async (req, res) => {
  const { name, email, password, role, department } = req.body;
  if (!name || !email || !password || !role) return res.status(400).json({ error: 'All fields are required.' });
  if (!['university', 'sysadmin'].includes(role)) return res.status(400).json({ error: 'Role must be university or sysadmin.' });
  try {
    const [exists] = await db.execute('SELECT id FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1', [email]);
    if (exists.length) return res.status(409).json({ error: 'This email is already registered.' });
    if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    const hashed = bcrypt.hashSync(password, 10);
    const createdAt = new Date().toISOString();
    await db.execute('INSERT INTO users (name,email,password,role,university,department,createdAt) VALUES (?,?,?,?,?,?,?)', [name, email, hashed, role, 'Riphah International University', department||'Faculty of Computing', createdAt]);
    console.log(`Admin account created: ${name} (${role}) by ${req.user.name}`);
    res.status(201).json({ message: 'Admin account created.' });
  } catch (err) {
    console.error('Create admin error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// PATCH /api/admin/users/:id/suspend — suspend or unsuspend student
// System administrators can update users suspend using path parameters and the JSON request body; it returns the updated result or a validation/error response. The route keeps updates subject to its authorization and workflow checks.
router.patch('/users/:id/suspend', authMiddleware, requireRole('sysadmin'), async (req, res) => {
  try {
    const [rows] = await db.execute('SELECT * FROM users WHERE id = ? LIMIT 1', [parseInt(req.params.id)]);
    const user = rows[0];
    if (!user) return res.status(404).json({ error: 'User not found.' });
    const status = req.body.suspend ? 'suspended' : 'verified';
    await db.execute('UPDATE users SET accountStatus = ? WHERE id = ?', [status, user.id]);
    console.log(`User ${user.name} ${req.body.suspend ? 'suspended' : 'unsuspended'} by System Admin`);
    res.json({ message: `User ${req.body.suspend ? 'suspended' : 'unsuspended'}.` });
  } catch (err) {
    console.error('Suspend user error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/admin/system-stats
// System administrators can read system stats using path parameters and any query filters supported by this endpoint; it returns the requested data or a not-found/error response. Keeping this read in the router applies its access and record-scoping rules consistently.
router.get('/system-stats', authMiddleware, requireRole('sysadmin'), async (req, res) => {
  try {
    const [usersCount] = await db.execute('SELECT COUNT(*) as c FROM users');
    const [internshipsCount] = await db.execute('SELECT COUNT(*) as c FROM internships');
    const [applicationsCount] = await db.execute('SELECT COUNT(*) as c FROM applications');
    const [filesCount] = await db.execute('SELECT COUNT(*) as c FROM uploadedFiles');
    const [alerts] = await db.execute("SELECT COUNT(*) as c FROM activityLog WHERE type = 'warning'");
    res.json({
      totalUsers: usersCount[0].c,
      uptime: process.uptime(),
      memoryMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
      nodeVersion: process.version,
      dbRecords: usersCount[0].c + internshipsCount[0].c + applicationsCount[0].c,
      storedFiles: filesCount[0].c,
      lastBackup: 'Not configured',
      securityAlerts: alerts[0].c,
    });
  } catch (err) {
    console.error('System stats error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

module.exports = router;
