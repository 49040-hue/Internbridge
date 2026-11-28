const express = require('express');
const router = express.Router();
const db = require('../config/db');
const { authMiddleware, requireRole } = require('../middleware/auth');
const { sendMail } = require('../utils/email');
const { parseJson } = require('../utils/json');

function fullStudentDetails(student) {
  const { password, transcriptDoc, cvDoc, hasTranscriptDoc, hasCvDoc, ...safe } = student;
  return {
    ...safe,
    hasTranscript: !!(student.transcriptFileId || transcriptDoc || hasTranscriptDoc),
    hasCv: !!(student.cvFileId || cvDoc || hasCvDoc),
  };
}

// POST /api/applications — student applies
// Students can submit applications using any path parameters and the JSON request body; it returns the operation result or a validation/error response. Keeping this operation in the router preserves its validation and workflow checks.
router.post('/', authMiddleware, requireRole('student'), async (req, res) => {
  const { internshipId } = req.body;
  if (!internshipId) return res.status(400).json({ error: 'Internship ID is required.' });
  try {
    const [studentRows] = await db.execute('SELECT * FROM users WHERE id = ? LIMIT 1', [req.user.id]);
    const student = studentRows[0];
    if (!student || student.accountStatus !== 'verified')
      return res.status(403).json({ error: 'Your account is not yet verified by the university. You cannot apply until verified.' });

    const [internRows] = await db.execute('SELECT * FROM internships WHERE id = ? LIMIT 1', [parseInt(internshipId)]);
    const internship = internRows[0];
    if (!internship) return res.status(404).json({ error: 'Internship not found.' });
    if (internship.status !== 'open') return res.status(400).json({ error: 'This internship is no longer open.' });
    if (!internship.sysadminApproved) return res.status(403).json({ error: 'This internship has not been approved by the system admin yet.' });
    if (new Date(internship.deadline) < new Date()) return res.status(400).json({ error: 'The application deadline has passed.' });

    // Eligibility checks
    const issues = [];
    if ((student.creditHours || 0) < 60) issues.push(`Credit hours below 60 (currently ${student.creditHours || 0})`);
    if ((student.cgpa || 0) < 2.0) issues.push(`CGPA below 2.0 (currently ${student.cgpa || 0})`);
    if (!student.electiveCourse) issues.push('No elective course listed for substitution');
    if (!student.enrolled) issues.push('Not marked as currently enrolled');
    if (issues.length > 0) return res.status(403).json({ error: 'Eligibility check failed.', issues });

    const [dup] = await db.execute('SELECT id FROM applications WHERE studentId = ? AND internshipId = ? LIMIT 1', [req.user.id, parseInt(internshipId)]);
    if (dup.length) return res.status(409).json({ error: 'You have already applied to this internship.' });

    const [confirmedRows] = await db.execute("SELECT id FROM applications WHERE studentId = ? AND status IN ('student_confirmed','sysadmin_approved') LIMIT 1", [req.user.id]);
    if (confirmedRows.length) return res.status(400).json({ error: 'You already have a confirmed internship this semester. Only one per semester is allowed.' });

    const appliedAt = new Date().toISOString().split('T')[0];
    const insertSQL = `INSERT INTO applications (studentId,internshipId,studentName,internshipTitle,company,companyId,appliedAt,status,companyFeedback,sysadminApproved,slotId)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`;
    const params = [req.user.id, parseInt(internshipId), student.name, internship.title, internship.company, internship.companyId, appliedAt, 'pending', null, 0, null];
    const [result] = await db.execute(insertSQL, params);
    const appId = result.insertId;
    console.log(`${req.user.name} applied for "${internship.title}"`);

    const [newAppRows] = await db.execute('SELECT * FROM applications WHERE id = ? LIMIT 1', [appId]);
    const [companyRows] = await db.execute('SELECT * FROM users WHERE id = ? LIMIT 1', [internship.companyId]);
    const company = companyRows[0];
    res.status(201).json({
      ...newAppRows[0],
      internshipDetails: {
        ...internship,
        companyEmail: company ? company.email : null,
        companyCmmi: company ? company.cmmi : null,
      },
    });
  } catch (err) {
    console.error('Apply error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/applications/mine — student sees their applications with full details
// Students can read mine using path parameters and any query filters supported by this endpoint; it returns the requested data or a not-found/error response. Keeping this read in the router applies its access and record-scoping rules consistently.
router.get('/mine', authMiddleware, requireRole('student'), async (req, res) => {
  try {
    const [apps] = await db.execute('SELECT * FROM applications WHERE studentId = ?', [req.user.id]);
    const internshipIds = [...new Set(apps.map(a => a.internshipId))];
    const [internships] = internshipIds.length
      ? await db.execute(`SELECT * FROM internships WHERE id IN (${internshipIds.map(() => '?').join(',')})`, internshipIds)
      : [[]];
    const internshipsById = new Map(internships.map(i => [i.id, i]));
    const companyIds = [...new Set(internships.map(i => i.companyId).filter(Boolean))];
    const [companies] = companyIds.length
      ? await db.execute(`SELECT id, name, city, email, cmmi FROM users WHERE id IN (${companyIds.map(() => '?').join(',')})`, companyIds)
      : [[]];
    const companiesById = new Map(companies.map(c => [c.id, c]));
    const enriched = [];
    for (const a of apps) {
      const internship = internshipsById.get(a.internshipId);
      const company = internship ? companiesById.get(internship.companyId) : null;
      const timeSlots = internship ? parseJson(internship.timeSlots, []) : [];
      const availableSlots = timeSlots.filter(s => (s.bookedBy ? s.bookedBy.length : 0) < s.capacity).length;
      const slot = internship && a.slotId ? timeSlots.find(s => s.id === a.slotId) : null;
      enriched.push({
        ...a,
        internshipDetails: internship ? {
          id: internship.id, title: internship.title, description: internship.description,
          city: internship.city, deadline: internship.deadline, stipend: internship.stipend,
          type: internship.type, durationWeeks: internship.durationWeeks, isRemote: internship.isRemote,
          availableSlots, timeSlots,
          companyName: company ? company.name : internship.company,
          companyCity: company ? company.city : null,
          companyEmail: company ? company.email : null,
          companyCmmi: company ? company.cmmi : null,
        } : null,
        bookedSlot: slot,
      });
    }
    res.json(enriched);
  } catch (err) {
    console.error('Get mine error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/applications/company — company sees all applicants with full student details
// Companies can read company using path parameters and any query filters supported by this endpoint; it returns the requested data or a not-found/error response. Keeping this read in the router applies its access and record-scoping rules consistently.
router.get('/company', authMiddleware, requireRole('company'), async (req, res) => {
  try {
    const [internRows] = await db.execute('SELECT id FROM internships WHERE companyId = ?', [req.user.id]);
    const myIds = (internRows || []).map(r => r.id);
    if (!myIds.length) return res.json([]);
    const [apps] = await db.execute(`SELECT * FROM applications WHERE internshipId IN (${myIds.map(() => '?').join(',')})`, myIds);
    const studentIds = [...new Set(apps.map(a => a.studentId))];
    const [students] = studentIds.length
      ? await db.execute(`SELECT id, name, email, university, program, semester, electiveCourse, cgpa, skills, transcriptFileId, cvFileId, (transcriptDoc IS NOT NULL AND transcriptDoc <> '') AS hasTranscriptDoc, (cvDoc IS NOT NULL AND cvDoc <> '') AS hasCvDoc FROM users WHERE id IN (${studentIds.map(() => '?').join(',')})`, studentIds)
      : [[]];
    const studentsById = new Map(students.map(s => [s.id, s]));
    const appInternshipIds = [...new Set(apps.map(a => a.internshipId))];
    const [internships] = appInternshipIds.length
      ? await db.execute(`SELECT * FROM internships WHERE id IN (${appInternshipIds.map(() => '?').join(',')})`, appInternshipIds)
      : [[]];
    const internshipsById = new Map(internships.map(i => [i.id, i]));
    const result = [];
    for (const a of apps) {
      const student = studentsById.get(a.studentId);
      const internship = internshipsById.get(a.internshipId);
      const timeSlots = internship ? parseJson(internship.timeSlots, []) : [];
      const slot = internship && a.slotId ? timeSlots.find(s => s.id === a.slotId) : null;
      result.push({
        ...a,
        studentDetails: student ? fullStudentDetails(student) : null,
        internshipDetails: internship || null,
        bookedSlot: slot,
      });
    }
    res.json(result);
  } catch (err) {
    console.error('Company apps error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/applications/all — university/sysadmin sees all with full details
// University reviewers and system administrators can read all using path parameters and any query filters supported by this endpoint; it returns the requested data or a not-found/error response. Keeping this read in the router applies its access and record-scoping rules consistently.
router.get('/all', authMiddleware, requireRole('university', 'sysadmin'), async (req, res) => {
  try {
    const [apps] = await db.execute('SELECT * FROM applications');
    const studentIds = [...new Set(apps.map(a => a.studentId))];
    const [students] = studentIds.length
      ? await db.execute(`SELECT id, name, email, university, program, semester, cgpa, creditHours, electiveCourse, skills, accountStatus, status, transcriptFileId, cvFileId, (transcriptDoc IS NOT NULL AND transcriptDoc <> '') AS hasTranscriptDoc, (cvDoc IS NOT NULL AND cvDoc <> '') AS hasCvDoc FROM users WHERE id IN (${studentIds.map(() => '?').join(',')})`, studentIds)
      : [[]];
    const studentsById = new Map(students.map(s => [s.id, s]));
    const internshipIds = [...new Set(apps.map(a => a.internshipId))];
    const [internships] = internshipIds.length
      ? await db.execute(`SELECT * FROM internships WHERE id IN (${internshipIds.map(() => '?').join(',')})`, internshipIds)
      : [[]];
    const internshipsById = new Map(internships.map(i => [i.id, i]));
    const companyIds = [...new Set(internships.map(i => i.companyId).filter(Boolean))];
    const [companies] = companyIds.length
      ? await db.execute(`SELECT id, name, email, city, status FROM users WHERE id IN (${companyIds.map(() => '?').join(',')})`, companyIds)
      : [[]];
    const companiesById = new Map(companies.map(c => [c.id, c]));
    const result = [];
    for (const a of apps) {
      const student = studentsById.get(a.studentId);
      const internship = internshipsById.get(a.internshipId);
      const company = internship ? companiesById.get(internship.companyId) : null;
      result.push({
        ...a,
        studentDetails: student ? fullStudentDetails(student) : null,
        internshipDetails: internship || null,
        companyDetails: company ? { id: company.id, name: company.name, email: company.email, city: company.city, status: company.status } : null,
      });
    }
    res.json(result);
  } catch (err) {
    console.error('All apps error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/applications/completed — university completion queue and verified completions.
router.get('/completed', authMiddleware, requireRole('university', 'sysadmin'), async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT a.*, s.name AS studentFullName, s.email AS studentEmail,
              s.program AS studentProgram, s.semester AS studentSemester,
              c.name AS companyName, i.title AS internshipTitleActual
       FROM applications a
       JOIN users s ON s.id = a.studentId
       LEFT JOIN users c ON c.id = a.companyId
       LEFT JOIN internships i ON i.id = a.internshipId
       WHERE a.status IN ('company_completed', 'completed')
       ORDER BY a.completedAt DESC, a.id DESC`
    );
    res.json(rows.map(row => ({
      ...row,
      studentDetails: {
        id: row.studentId,
        name: row.studentFullName,
        email: row.studentEmail,
        program: row.studentProgram,
        semester: row.studentSemester,
      },
      companyDetails: { id: row.companyId, name: row.companyName },
      internshipDetails: { id: row.internshipId, title: row.internshipTitleActual || row.internshipTitle },
    })));
  } catch (err) {
    console.error('Get completed applications error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// POST /api/applications/:id/complete — company submits its completion evaluation.
router.post('/:id/complete', authMiddleware, requireRole('company'), async (req, res) => {
  const hoursCompleted = Number(req.body.hoursCompleted);
  const performanceRating = Number(req.body.performanceRating);
  const supervisorFeedback = typeof req.body.supervisorFeedback === 'string' ? req.body.supervisorFeedback.trim() : '';
  if (!Number.isInteger(hoursCompleted) || hoursCompleted < 0) {
    return res.status(400).json({ error: 'Hours completed must be a non-negative whole number.' });
  }
  if (!Number.isInteger(performanceRating) || performanceRating < 1 || performanceRating > 5) {
    return res.status(400).json({ error: 'Performance rating must be an integer from 1 to 5.' });
  }
  if (!supervisorFeedback) return res.status(400).json({ error: 'Supervisor feedback is required.' });
  try {
    const [rows] = await db.execute('SELECT * FROM applications WHERE id = ? AND companyId = ? LIMIT 1', [parseInt(req.params.id, 10), req.user.id]);
    const application = rows[0];
    if (!application) return res.status(404).json({ error: 'Application not found for this company.' });
    if (application.status !== 'sysadmin_approved') {
      return res.status(400).json({ error: 'Only ongoing, university-approved internships can be marked completed.' });
    }
    const today = new Date().toISOString().slice(0, 10);
    if (process.env.ALLOW_EARLY_COMPLETION !== 'true' && (!application.endDate || today < String(application.endDate).slice(0, 10))) {
      return res.status(400).json({
        error: application.endDate
          ? `This internship cannot be completed before ${String(application.endDate).slice(0, 10)}.`
          : 'This internship has no scheduled end date.',
      });
    }
    const completedAt = new Date().toISOString();
    await db.execute(
      `UPDATE applications
       SET status = 'company_completed', hoursCompleted = ?, performanceRating = ?,
           supervisorFeedback = ?, recommendIntern = ?, completedAt = ?
       WHERE id = ?`,
      [hoursCompleted, performanceRating, supervisorFeedback, req.body.recommendIntern ? 1 : 0, completedAt, application.id]
    );
    const { createNotification } = require('./notifications');
    await createNotification(application.studentId, 'Internship Completion Submitted', `${application.company} submitted a completion evaluation for ${application.internshipTitle}.`, 'info');
    const [reviewers] = await db.execute("SELECT id FROM users WHERE role IN ('university', 'sysadmin')");
    for (const reviewer of reviewers) {
      await createNotification(reviewer.id, 'Internship Completion Needs Verification', `${application.studentName} completed ${application.internshipTitle} at ${application.company}. Application #${application.id}.`, 'info');
    }
    const [updated] = await db.execute('SELECT * FROM applications WHERE id = ? LIMIT 1', [application.id]);
    res.json(updated[0]);
  } catch (err) {
    console.error('Submit completion error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// PATCH /api/applications/:id/verify-completion — university verifies or queries an evaluation.
router.patch('/:id/verify-completion', authMiddleware, requireRole('university', 'sysadmin'), async (req, res) => {
  const { action } = req.body;
  const note = typeof req.body.note === 'string' ? req.body.note.trim() : '';
  if (!['verify', 'query'].includes(action)) return res.status(400).json({ error: 'Action must be verify or query.' });
  if (action === 'query' && !note) return res.status(400).json({ error: 'A note is required when querying a completion.' });
  try {
    const [rows] = await db.execute('SELECT * FROM applications WHERE id = ? LIMIT 1', [parseInt(req.params.id, 10)]);
    const application = rows[0];
    if (!application) return res.status(404).json({ error: 'Application not found.' });
    if (application.status !== 'company_completed') return res.status(400).json({ error: 'Only company-submitted completions can be verified or queried.' });
    const { createNotification } = require('./notifications');
    if (action === 'verify') {
      const verifiedAt = new Date().toISOString();
      await db.execute(
        "UPDATE applications SET status = 'completed', completionVerifiedAt = ?, completionVerifiedBy = ?, completionNote = NULL WHERE id = ?",
        [verifiedAt, req.user.id, application.id]
      );
      await createNotification(application.studentId, 'Internship Completion Verified', `Riphah verified your completion of ${application.internshipTitle}.`, 'success');
      await createNotification(application.companyId, 'Internship Completion Verified', `Riphah verified the completion for ${application.studentName} in ${application.internshipTitle}.`, 'success');
    } else {
      await db.execute(
        "UPDATE applications SET status = 'sysadmin_approved', completionNote = ? WHERE id = ?",
        [note, application.id]
      );
      await createNotification(application.companyId, 'Completion Evaluation Queried', `Riphah requested changes to the completion evaluation for ${application.studentName} in ${application.internshipTitle}: ${note}`, 'warning');
    }
    const [updated] = await db.execute('SELECT * FROM applications WHERE id = ? LIMIT 1', [application.id]);
    res.json(updated[0]);
  } catch (err) {
    console.error('Verify completion error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// PATCH /api/applications/:id/terminate — company ends an ongoing internship early.
router.patch('/:id/terminate', authMiddleware, requireRole('company'), async (req, res) => {
  const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
  if (!reason) return res.status(400).json({ error: 'A reason is required to end an internship early.' });
  try {
    const [rows] = await db.execute('SELECT * FROM applications WHERE id = ? AND companyId = ? LIMIT 1', [parseInt(req.params.id, 10), req.user.id]);
    const application = rows[0];
    if (!application) return res.status(404).json({ error: 'Application not found for this company.' });
    if (application.status !== 'sysadmin_approved') return res.status(400).json({ error: 'Only ongoing internships can be ended early.' });
    await db.execute("UPDATE applications SET status = 'terminated', completionNote = ? WHERE id = ?", [reason, application.id]);
    const { createNotification } = require('./notifications');
    await createNotification(application.studentId, 'Internship Ended Early', `${application.company} ended your internship ${application.internshipTitle} early: ${reason}`, 'warning');
    const [reviewers] = await db.execute("SELECT id FROM users WHERE role IN ('university', 'sysadmin')");
    for (const reviewer of reviewers) {
      await createNotification(reviewer.id, 'Internship Ended Early', `${application.company} ended ${application.studentName}'s internship ${application.internshipTitle}: ${reason}. Application #${application.id}.`, 'warning');
    }
    const [updated] = await db.execute('SELECT * FROM applications WHERE id = ? LIMIT 1', [application.id]);
    res.json(updated[0]);
  } catch (err) {
    console.error('Terminate internship error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// PATCH /api/applications/:id/withdraw — student withdraws from a confirmed internship.
router.patch('/:id/withdraw', authMiddleware, requireRole('student'), async (req, res) => {
  const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
  if (!reason) return res.status(400).json({ error: 'A reason is required to withdraw.' });
  try {
    const [rows] = await db.execute('SELECT * FROM applications WHERE id = ? AND studentId = ? LIMIT 1', [parseInt(req.params.id, 10), req.user.id]);
    const application = rows[0];
    if (!application) return res.status(404).json({ error: 'Application not found.' });
    if (!['student_confirmed', 'sysadmin_approved'].includes(application.status)) {
      return res.status(400).json({ error: 'Only confirmed or approved internships can be withdrawn.' });
    }
    await db.execute("UPDATE applications SET status = 'withdrawn', completionNote = ? WHERE id = ?", [reason, application.id]);
    const { createNotification } = require('./notifications');
    await createNotification(application.companyId, 'Internship Withdrawn', `${application.studentName} withdrew from ${application.internshipTitle}: ${reason}`, 'warning');
    const [reviewers] = await db.execute("SELECT id FROM users WHERE role IN ('university', 'sysadmin')");
    for (const reviewer of reviewers) {
      await createNotification(reviewer.id, 'Internship Withdrawn', `${application.studentName} withdrew from ${application.internshipTitle} at ${application.company}: ${reason}. Application #${application.id}.`, 'warning');
    }
    const [updated] = await db.execute('SELECT * FROM applications WHERE id = ? LIMIT 1', [application.id]);
    res.json(updated[0]);
  } catch (err) {
    console.error('Withdraw internship error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/applications/:id/document/:type — return a student's transcript or CV to authorized application participants.
router.get('/:id/document/:type', authMiddleware, async (req, res) => {
  const { type } = req.params;
  if (!['transcript', 'cv'].includes(type)) {
    return res.status(400).json({ error: 'Document type must be transcript or cv.' });
  }
  try {
    const [appRows] = await db.execute('SELECT id, studentId, companyId FROM applications WHERE id = ? LIMIT 1', [parseInt(req.params.id, 10)]);
    const application = appRows[0];
    if (!application) return res.status(404).json({ error: 'Application not found.' });

    const allowed = ['university', 'sysadmin'].includes(req.user.role) ||
      (req.user.role === 'company' && Number(application.companyId) === Number(req.user.id)) ||
      (req.user.role === 'student' && Number(application.studentId) === Number(req.user.id));
    if (!allowed) return res.status(403).json({ error: 'You do not have permission to access this document.' });

    const [studentRows] = await db.execute(
      'SELECT transcriptFileId, cvFileId, transcriptDoc, cvDoc FROM users WHERE id = ? AND role = ? LIMIT 1',
      [application.studentId, 'student']
    );
    const student = studentRows[0];
    if (!student) return res.status(404).json({ error: 'Student not found for this application.' });

    const fileId = type === 'transcript' ? student.transcriptFileId : student.cvFileId;
    if (fileId) {
      const [fileRows] = await db.execute(
        'SELECT fileName, fileType, base64 FROM uploadedFiles WHERE id = ? AND ownerId = ? LIMIT 1',
        [fileId, application.studentId]
      );
      const file = fileRows[0];
      if (!file || !file.base64) return res.status(404).json({ error: `Student ${type} file was not found.` });
      return res.json({ fileName: file.fileName, fileType: file.fileType, base64: file.base64 });
    }

    const document = type === 'transcript' ? student.transcriptDoc : student.cvDoc;
    if (!document) return res.status(404).json({ error: `Student has not uploaded a ${type === 'cv' ? 'CV' : 'transcript'}.` });
    const dataUrlMatch = String(document).match(/^data:([^;,]+);base64,([\s\S]*)$/);
    return res.json({
      fileName: `${type}.pdf`,
      fileType: dataUrlMatch ? dataUrlMatch[1] : 'application/octet-stream',
      base64: dataUrlMatch ? dataUrlMatch[2] : document,
    });
  } catch (err) {
    console.error('Get application document error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// PATCH /api/applications/:id — company accepts/rejects
// Companies can update applications using path parameters and the JSON request body; it returns the updated result or a validation/error response. The route keeps updates subject to its authorization and workflow checks.
router.patch('/:id', authMiddleware, requireRole('company'), async (req, res) => {
  const { status } = req.body;
  const feedback = typeof req.body.feedback === 'string' ? req.body.feedback.trim() : '';
  if (!['company_accepted', 'company_rejected'].includes(status))
    return res.status(400).json({ error: 'Status must be company_accepted or company_rejected.' });
  if (status === 'company_rejected' && !feedback)
    return res.status(400).json({ error: 'Please provide a reason for rejecting this application.' });
  try {
    const [appRows] = await db.execute('SELECT * FROM applications WHERE id = ? LIMIT 1', [parseInt(req.params.id)]);
    const app = appRows[0];
    if (!app) return res.status(404).json({ error: 'Application not found.' });
    // Only allow company to change applications that are pending or previously rejected by company
    const allowedCurrent = ['pending', 'company_rejected'];
    if (!allowedCurrent.includes(app.status)) {
      return res.status(400).json({ error: 'Application cannot be modified in its current state.' });
    }
    const [internRows] = await db.execute('SELECT id FROM internships WHERE companyId = ? AND id = ? LIMIT 1', [req.user.id, app.internshipId]);
    if (!internRows.length) return res.status(403).json({ error: 'This application is not for your internship.' });
    if (status === 'company_accepted') {
      const [confirmedRows] = await db.execute(
        "SELECT id FROM applications WHERE studentId = ? AND status IN ('student_confirmed', 'sysadmin_approved') LIMIT 1",
        [app.studentId]
      );
      if (confirmedRows.length) {
        return res.status(400).json({ error: 'This student has already confirmed another internship.' });
      }
    }
    await db.execute('UPDATE applications SET status = ?, companyFeedback = ? WHERE id = ?', [status, feedback || null, app.id]);
    console.log(`Application for "${app.internshipTitle}" ${status} by ${req.user.name}`);

    // Notify student by email and in-app if company accepted
    if (status === 'company_accepted') {
      try {
        const [studentRows] = await db.execute('SELECT id, name, email FROM users WHERE id = ? LIMIT 1', [app.studentId]);
        const student = studentRows[0];
        if (student && student.email) {
          const mailOptions = {
            from: `InternBridge <${process.env.EMAIL_USER}>`,
            to: student.email,
            subject: 'InternBridge — Your application was accepted by the company',
            html: `
              <p>Hi ${student.name || ''},</p>
              <p>Good news — the company <strong>${req.user.name}</strong> has accepted your application for the internship <strong>${app.internshipTitle}</strong>.</p>
              <p>Please review the offer and confirm or decline it in your InternBridge dashboard.</p>
              <p>— InternBridge</p>`
          };
          try {
            const sent = await sendMail(mailOptions);
            if (!sent.ok) console.error('Failed to send company_accepted email to student:', sent.error);
          } catch (e) {
            console.error('Error sending company_accepted email to student:', e);
          }
        }
      } catch (e) {
        console.error('Error sending student notification for company_accepted:', e);
      }

      // Create in-app notification for student
      try {
        const { createNotification } = require('./notifications');
        await createNotification(app.studentId, 'Application Accepted', `${req.user.name} accepted your application for ${app.internshipTitle}!`, 'success');
      } catch (e) {
        console.error('createNotification error (company_accepted):', e);
      }
    }

    // Notify student in-app when company rejects (info)
    if (status === 'company_rejected') {
      try {
        const { createNotification } = require('./notifications');
        await createNotification(app.studentId, 'Application Update', feedback || `${req.user.name} updated your application.`, 'info');
      } catch (e) {
        console.error('createNotification error (company_rejected):', e);
      }
      // Also email student about rejection
      try {
        const [studentRows2] = await db.execute('SELECT id, name, email FROM users WHERE id = ? LIMIT 1', [app.studentId]);
        const student2 = studentRows2[0];
        if (student2 && student2.email) {
          const mailOptions2 = {
            from: `InternBridge <${process.env.EMAIL_USER}>`,
            to: student2.email,
            subject: 'Application Update — InternBridge',
            html: `
              <p>Dear ${student2.name || ''},</p>
              <p>We regret to inform you that your application for <strong>${app.internshipTitle}</strong> at <strong>${app.company}</strong> was not selected at this time. Keep applying — new opportunities are added regularly on InternBridge.</p>
              <p>— InternBridge</p>`
          };
          try {
            const sent2 = await sendMail(mailOptions2);
            if (!sent2.ok) console.error('Failed to send company_rejected email to student:', sent2.error);
          } catch (e) {
            console.error('Error sending company_rejected email to student:', e);
          }
        }
      } catch (e) {
        console.error('Error looking up student for company_rejected email:', e);
      }
    }

    const [updated] = await db.execute('SELECT * FROM applications WHERE id = ? LIMIT 1', [app.id]);
    res.json(updated[0]);
  } catch (err) {
    console.error('Company patch error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// PATCH /api/applications/:id/student-decision — student confirms or declines offer
// Students can update student decision using path parameters and the JSON request body; it returns the updated result or a validation/error response. The route keeps updates subject to its authorization and workflow checks.
router.patch('/:id/student-decision', authMiddleware, requireRole('student'), async (req, res) => {
  const { decision } = req.body; // 'confirm' | 'decline'
  if (!['confirm', 'decline'].includes(decision)) return res.status(400).json({ error: 'Decision must be confirm or decline.' });
  try {
    const [appRows] = await db.execute('SELECT * FROM applications WHERE id = ? AND studentId = ? LIMIT 1', [parseInt(req.params.id), req.user.id]);
    const app = appRows[0];
    if (!app) return res.status(404).json({ error: 'Application not found.' });
    if (app.status !== 'company_accepted') return res.status(400).json({ error: 'You can only decide on offers that a company has accepted.' });
    if (decision === 'confirm') {
      const [confirmedRows] = await db.execute(
        "SELECT id FROM applications WHERE studentId = ? AND id != ? AND status IN ('student_confirmed', 'sysadmin_approved') LIMIT 1",
        [req.user.id, app.id]
      );
      if (confirmedRows.length) return res.status(400).json({ error: 'You have already confirmed an internship.' });

      const [otherApplications] = await db.execute(
        "SELECT id, companyId, internshipTitle FROM applications WHERE studentId = ? AND id != ? AND status IN ('pending', 'company_accepted')",
        [req.user.id, app.id]
      );
      await db.execute("UPDATE applications SET status = 'student_confirmed' WHERE id = ?", [app.id]);
      await db.execute(
        "UPDATE applications SET status = 'student_declined' WHERE studentId = ? AND id != ? AND status IN ('pending', 'company_accepted')",
        [req.user.id, app.id]
      );
      const { createNotification } = require('./notifications');
      for (const other of otherApplications) {
        await createNotification(
          other.companyId,
          'Application Closed',
          `${req.user.name} accepted another offer. The application for ${other.internshipTitle} is now closed.`,
          'info'
        );
      }
      console.log(`${req.user.name} confirmed internship at ${app.company}`);
      // Notify sysadmin about student's confirmation
      try {
        const [sysRows] = await db.execute("SELECT name,email FROM users WHERE role = 'sysadmin'");
        const sysadmins = sysRows || [];
        if (sysadmins.length) {
          const [companyRows] = await db.execute('SELECT name FROM users WHERE id = ? LIMIT 1', [app.companyId]);
          const company = companyRows[0];
          const subject = 'InternBridge — Student confirmed an internship offer';
          const html = `
            <p>Dear Admin,</p>
            <p>Student <strong>${req.user.name}</strong> has confirmed an internship offer at <strong>${company ? company.name : app.company}</strong> for <strong>${app.internshipTitle}</strong>.</p>
            <p>Please review and perform any necessary system administration steps.</p>
            <p>— InternBridge</p>`;
          for (const sa of sysadmins) {
            if (!sa.email) continue;
            const mailOptions = { from: `InternBridge <${process.env.EMAIL_USER}>`, to: sa.email, subject, html };
            const sent = await sendMail(mailOptions);
            if (!sent.ok) console.error('Failed to send student_confirmed email to sysadmin:', sent.error);
          }
        } else {
          console.warn('No sysadmin accounts found to notify about student confirmation.');
        }
      } catch (e) { console.error('Error notifying sysadmin of student confirmation:', e); }
    } else {
      await db.execute("UPDATE applications SET status = 'student_declined' WHERE id = ?", [app.id]);
      console.log(`${req.user.name} declined offer from ${app.company}`);
    }
    const [updated] = await db.execute('SELECT * FROM applications WHERE id = ? LIMIT 1', [app.id]);
    res.json(updated[0]);
  } catch (err) {
    console.error('Student decision error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// PATCH /api/applications/:id/sysadmin-approve — sysadmin or university gives final approval
// System administrators and university reviewers can update sysadmin approve using path parameters and the JSON request body; it returns the updated result or a validation/error response. The route keeps updates subject to its authorization and workflow checks.
router.patch('/:id/sysadmin-approve', authMiddleware, requireRole('sysadmin', 'university'), async (req, res) => {
  try {
    const [appRows] = await db.execute('SELECT * FROM applications WHERE id = ? LIMIT 1', [parseInt(req.params.id)]);
    const app = appRows[0];
    if (!app) return res.status(404).json({ error: 'Application not found.' });
    if (app.status !== 'student_confirmed') return res.status(400).json({ error: 'Application must be student-confirmed before system admin approval.' });
    // If university role is performing approval, ensure the student belongs to the same university
    if (req.user.role === 'university') {
      try {
        const [sRows] = await db.execute('SELECT university FROM users WHERE id = ? LIMIT 1', [app.studentId]);
        const student = sRows[0];
        if (!student) return res.status(404).json({ error: 'Student not found for this application.' });
        if ((req.user.university || '').trim() && (student.university || '').trim() && req.user.university !== student.university) {
          return res.status(403).json({ error: 'You are not authorized to approve applications for students of other universities.' });
        }
      } catch (e) {
        console.error('University ownership check error:', e);
        return res.status(500).json({ error: 'Internal server error.' });
      }
    }
    const [internshipRows] = await db.execute('SELECT durationWeeks FROM internships WHERE id = ? LIMIT 1', [app.internshipId]);
    const startDate = new Date().toISOString().slice(0, 10);
    const endDateValue = new Date(`${startDate}T00:00:00.000Z`);
    endDateValue.setUTCDate(endDateValue.getUTCDate() + (Number(internshipRows[0] && internshipRows[0].durationWeeks) || 0) * 7);
    const endDate = endDateValue.toISOString().slice(0, 10);
    await db.execute(
      "UPDATE applications SET status = 'sysadmin_approved', sysadminApproved = 1, startDate = ?, endDate = ? WHERE id = ?",
      [startDate, endDate, app.id]
    );
    console.log(`System Admin gave final approval: ${app.studentName} at ${app.company}`);
    // Send email to student notifying final approval
    try {
      const [studentRows3] = await db.execute('SELECT id, name, email FROM users WHERE id = ? LIMIT 1', [app.studentId]);
      const student3 = studentRows3[0];
      if (student3 && student3.email) {
        const mailOptions3 = {
          from: `InternBridge <${process.env.EMAIL_USER}>`,
          to: student3.email,
          subject: 'Internship Officially Confirmed — InternBridge',
          html: `
            <p>Congratulations ${student3.name || app.studentName},</p>
            <p>Your internship at <strong>${app.company}</strong> for the position of <strong>${app.internshipTitle}</strong> has been officially confirmed by the university. Please check your dashboard for next steps.</p>
            <p>— InternBridge</p>`
        };
        try {
          const sent3 = await sendMail(mailOptions3);
          if (!sent3.ok) console.error('Failed to send sysadmin_approved email to student:', sent3.error);
        } catch (e) { console.error('Error sending sysadmin_approved email to student:', e); }
      }
    } catch (e) { console.error('Error looking up student for sysadmin_approved email:', e); }

    const [updated] = await db.execute('SELECT * FROM applications WHERE id = ? LIMIT 1', [app.id]);
    res.json(updated[0]);
  } catch (err) {
    console.error('Sysadmin approve error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

module.exports = router;
