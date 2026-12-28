
/* =========================================================
   FEEDBACK STUDIO — STUDENT API ROUTES
========================================================= */

const express = require("express");

module.exports = function createStudentRouter(
    db,
    authenticateToken,
    authorizeRole
) {
    const router = express.Router();

    router.use(authenticateToken);
    router.use(authorizeRole("student"));

    /* -----------------------------------------------------
       CUSTOM FEEDBACK ANSWER STORAGE
    ----------------------------------------------------- */

    db.exec(`
        CREATE TABLE IF NOT EXISTS feedback_custom_answers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            feedback_id INTEGER NOT NULL,
            field_id INTEGER NOT NULL,
            field_label TEXT NOT NULL,
            field_type TEXT NOT NULL,
            answer TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(feedback_id, field_id)
        );
    `);

    /* -----------------------------------------------------
       STUDENT SUBJECT ENROLLMENT
    ----------------------------------------------------- */

    db.exec(`
        CREATE TABLE IF NOT EXISTS student_subjects (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER NOT NULL,
            subject_id INTEGER NOT NULL,
            enrolled_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(student_id, subject_id),
            FOREIGN KEY (student_id) REFERENCES students(user_id) ON DELETE CASCADE,
            FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
        );

        INSERT OR IGNORE INTO student_subjects (student_id, subject_id)
        SELECT st.user_id, ca.subject_id
        FROM students st
        JOIN course_assignments ca ON ca.semester = st.semester
        JOIN subjects sub ON sub.id = ca.subject_id
                         AND sub.department_id = st.department_id;
    `);

    /* -----------------------------------------------------
       COMMON HELPERS
    ----------------------------------------------------- */

    function getStudent(userId) {
        return db.prepare(`
            SELECT
                s.id,
                s.user_id,
                s.roll_number,
                s.full_name,
                s.department_id,
                s.semester,
                u.email
            FROM students s
            JOIN users u ON u.id = s.user_id
            WHERE s.user_id = ?
        `).get(userId);
    }

    function getActivePeriod() {
        return db.prepare(`
            SELECT *
            FROM feedback_periods
            WHERE is_active = 1
              AND date('now') BETWEEN date(start_date) AND date(end_date)
            ORDER BY id DESC
            LIMIT 1
        `).get();
    }

    function getAssignedSubjects(student) {
        const period = getActivePeriod();

        return db.prepare(`
            SELECT
                s.id AS subject_id,
                s.subject_code,
                s.subject_name,
                s.semester,
                d.department_name,
                f.user_id AS faculty_id,
                f.full_name AS faculty_name,
                ca.academic_year,
                CASE
                    WHEN EXISTS (
                        SELECT 1
                        FROM feedback fb
                        WHERE fb.student_id = ?
                          AND fb.subject_id = s.id
                          AND fb.period_id = ?
                    ) THEN 'submitted'
                    ELSE 'pending'
                END AS feedback_status
            FROM course_assignments ca
            JOIN subjects s ON s.id = ca.subject_id
            JOIN faculty f ON f.id = ca.faculty_id
            JOIN student_subjects ss
              ON ss.subject_id = s.id
             AND ss.student_id = ?
            LEFT JOIN departments d ON d.id = s.department_id
            WHERE s.department_id = ?
              AND ca.semester = ?
            ORDER BY s.subject_name
        `).all(
            student.user_id,
            period?.id || -1,
            student.user_id,
            student.department_id,
            student.semester
        );
    }

    function getStudentOrRespond(req, res) {
        const student = getStudent(req.user.id);

        if (!student) {
            res.status(404).json({
                message: "Student profile not found."
            });

            return null;
        }

        return student;
    }

    function average(values) {
        if (!values.length) return 0;

        return values.reduce((sum, value) => sum + value, 0)
            / values.length;
    }

    /* -----------------------------------------------------
       STUDENT DASHBOARD
       GET /api/student/dashboard
    ----------------------------------------------------- */

    router.get("/dashboard", (req, res) => {
        try {
            const student = getStudentOrRespond(req, res);
            if (!student) return;

            const period = getActivePeriod();
            const subjects = getAssignedSubjects(student);

            const submitted = subjects.filter(
                subject => subject.feedback_status === "submitted"
            ).length;

            const pending = subjects.length - submitted;

            const recentFeedback = db.prepare(`
                SELECT
                    fb.id,
                    s.subject_name,
                    f.full_name AS faculty_name,
                    fb.overall_rating AS rating,
                    fb.created_at
                FROM feedback fb
                LEFT JOIN subjects s ON s.id = fb.subject_id
                LEFT JOIN faculty f ON f.user_id = fb.faculty_id
                WHERE fb.student_id = ?
                ORDER BY fb.created_at DESC
                LIMIT 5
            `).all(student.user_id);

            const participationRate = subjects.length
                ? (submitted / subjects.length) * 100
                : 0;

            res.json({
                student: {
                    fullName: student.full_name,
                    rollNumber: student.roll_number,
                    semester: student.semester,
                    email: student.email
                },
                period: period || null,
                stats: {
                    totalSubjects: subjects.length,
                    submittedFeedback: submitted,
                    pendingFeedback: pending,
                    participationRate: Number(
                        participationRate.toFixed(1)
                    )
                },
                subjects: subjects.slice(0, 5),
                recentFeedback
            });

        } catch (error) {
            console.error("Student dashboard error:", error);

            res.status(500).json({
                message: "Unable to load student dashboard."
            });
        }
    });

    /* -----------------------------------------------------
       STUDENT SUBJECTS
       GET /api/student/subjects
    ----------------------------------------------------- */

    router.get("/subjects", (req, res) => {
        try {
            const student = getStudentOrRespond(req, res);
            if (!student) return;

            const subjects = getAssignedSubjects(student);

            res.json({
                subjects,
                total: subjects.length
            });

        } catch (error) {
            console.error("Student subjects error:", error);

            res.status(500).json({
                message: "Unable to load assigned subjects."
            });
        }
    });

    /* -----------------------------------------------------
       EXPLORE AVAILABLE SUBJECTS
       GET /api/student/available-subjects
    ----------------------------------------------------- */

    router.get("/available-subjects", (req, res) => {
        try {
            const student = getStudentOrRespond(req, res);
            if (!student) return;

            const subjects = db.prepare(`
                SELECT
                    s.id AS subject_id,
                    s.subject_code,
                    s.subject_name,
                    s.semester,
                    d.department_name,
                    f.full_name AS faculty_name,
                    ca.academic_year
                FROM course_assignments ca
                JOIN subjects s ON s.id = ca.subject_id
                JOIN faculty f ON f.id = ca.faculty_id
                LEFT JOIN departments d ON d.id = s.department_id
                WHERE s.department_id = ?
                  AND ca.semester = ?
                  AND NOT EXISTS (
                      SELECT 1 FROM student_subjects ss
                      WHERE ss.student_id = ?
                        AND ss.subject_id = s.id
                  )
                ORDER BY s.subject_name
            `).all(
                student.department_id,
                student.semester,
                student.user_id
            );

            res.json({ subjects, total: subjects.length });
        } catch (error) {
            console.error("Available subjects error:", error);
            res.status(500).json({
                message: "Unable to load available subjects."
            });
        }
    });

    /* -----------------------------------------------------
       ENROLL IN A SUBJECT
       POST /api/student/enroll
    ----------------------------------------------------- */

    router.post("/enroll", (req, res) => {
        try {
            const student = getStudentOrRespond(req, res);
            if (!student) return;

            const subjectId = Number(req.body.subject_id);

            if (!Number.isInteger(subjectId) || subjectId <= 0) {
                return res.status(400).json({
                    message: "Please select a valid subject."
                });
            }

            const eligible = db.prepare(`
                SELECT s.id
                FROM subjects s
                JOIN course_assignments ca ON ca.subject_id = s.id
                WHERE s.id = ?
                  AND s.department_id = ?
                  AND ca.semester = ?
                LIMIT 1
            `).get(
                subjectId,
                student.department_id,
                student.semester
            );

            if (!eligible) {
                return res.status(403).json({
                    message: "This subject is not available for your department and semester."
                });
            }

            const result = db.prepare(`
                INSERT OR IGNORE INTO student_subjects
                    (student_id, subject_id)
                VALUES (?, ?)
            `).run(student.user_id, subjectId);

            res.status(result.changes ? 201 : 200).json({
                success: true,
                message: result.changes
                    ? "You are now enrolled in this subject!"
                    : "You are already enrolled in this subject."
            });
        } catch (error) {
            console.error("Subject enrollment error:", error);
            res.status(500).json({
                message: "Unable to enroll in this subject."
            });
        }
    });

    /* -----------------------------------------------------
       ACTIVE CUSTOM FEEDBACK QUESTIONS
       GET /api/student/form-fields
    ----------------------------------------------------- */

    router.get("/form-fields", (req, res) => {
        try {
            const fields = db.prepare(`
                SELECT
                    id,
                    label,
                    field_key,
                    field_type,
                    is_required,
                    options_json,
                    display_order
                FROM feedback_form_fields
                WHERE is_active = 1
                ORDER BY display_order ASC, id ASC
            `).all();

            res.json({
                fields: fields.map(field => ({
                    ...field,
                    is_required: Boolean(field.is_required),
                    options: field.options_json
                        ? JSON.parse(field.options_json)
                        : []
                }))
            });

        } catch (error) {
            console.error("Student custom fields error:", error);

            res.status(500).json({
                message: "Unable to load additional feedback questions."
            });
        }
    });

    /* -----------------------------------------------------
       SUBMIT FEEDBACK
       POST /api/student/feedback
    ----------------------------------------------------- */

    router.post("/feedback", (req, res) => {
        try {
            const student = getStudentOrRespond(req, res);
            if (!student) return;

            const period = getActivePeriod();

            if (!period) {
                return res.status(400).json({
                    message: "There is currently no active feedback period."
                });
            }

            const {
                subject_id,
                teachingClarity,
                syllabusCoverage,
                punctuality,
                doubtResolution,
                overallRating,
                positiveFeedback,
                improvementFeedback,
                additionalComments,
                anonymousFeedback,
                customAnswers = {}
            } = req.body;

            /* Validate custom answers object */

            if (
                !customAnswers ||
                typeof customAnswers !== "object" ||
                Array.isArray(customAnswers)
            ) {
                return res.status(400).json({
                    message: "Invalid custom feedback answers."
                });
            }

            /* Get active custom questions */

            const activeFields = db.prepare(`
                SELECT
                    id,
                    label,
                    field_type,
                    is_required,
                    options_json
                FROM feedback_form_fields
                WHERE is_active = 1
                ORDER BY display_order ASC, id ASC
            `).all();

            const validatedCustomAnswers = [];

            for (const field of activeFields) {
                const answer = customAnswers[field.id];

                const value = answer === undefined || answer === null
                    ? ""
                    : String(answer).trim();

                if (field.is_required && !value) {
                    return res.status(400).json({
                        message: `Please answer: ${field.label}`
                    });
                }

                if (!value) continue;

                if (field.field_type === "rating") {
                    const rating = Number(value);

                    if (
                        !Number.isInteger(rating) ||
                        rating < 1 ||
                        rating > 5
                    ) {
                        return res.status(400).json({
                            message: `Please provide a valid rating for ${field.label}.`
                        });
                    }
                }

                if (field.field_type === "select") {
                    let options = [];

                    try {
                        options = field.options_json
                            ? JSON.parse(field.options_json)
                            : [];
                    } catch {
                        options = [];
                    }

                    if (
                        !Array.isArray(options) ||
                        !options.includes(value)
                    ) {
                        return res.status(400).json({
                            message: `Please select a valid option for ${field.label}.`
                        });
                    }
                }

                if (value.length > 2000) {
                    return res.status(400).json({
                        message: `Your answer for ${field.label} is too long.`
                    });
                }

                validatedCustomAnswers.push({
                    fieldId: field.id,
                    label: field.label,
                    type: field.field_type,
                    answer: value
                });
            }

            /* Reject inactive or unknown custom question IDs */

            const activeFieldIds = new Set(
                activeFields.map(field => String(field.id))
            );

            for (const fieldId of Object.keys(customAnswers)) {
                if (!activeFieldIds.has(String(fieldId))) {
                    return res.status(400).json({
                        message: "One or more custom questions are no longer available. Please refresh the form."
                    });
                }
            }

            /* Validate subject */

            const subjectId = Number(subject_id);

            if (!Number.isInteger(subjectId) || subjectId <= 0) {
                return res.status(400).json({
                    message: "Please select a valid subject."
                });
            }

            /* Validate standard ratings */

            const ratings = [
                teachingClarity,
                syllabusCoverage,
                punctuality,
                doubtResolution,
                overallRating
            ].map(Number);

            if (ratings.some(rating =>
                !Number.isInteger(rating) ||
                rating < 1 ||
                rating > 5
            )) {
                return res.status(400).json({
                    message: "All ratings must be between 1 and 5."
                });
            }

            /* Verify subject assignment */

            const assignedSubject = db.prepare(`
                SELECT
                    s.id,
                    s.subject_name,
                    f.user_id AS faculty_id,
                    f.full_name AS faculty_name,
                    ca.academic_year
                FROM course_assignments ca
                JOIN subjects s ON s.id = ca.subject_id
                JOIN faculty f ON f.id = ca.faculty_id
                WHERE s.id = ?
                  AND s.department_id = ?
                  AND ca.semester = ?
                LIMIT 1
            `).get(
                subjectId,
                student.department_id,
                student.semester
            );

            if (!assignedSubject) {
                return res.status(403).json({
                    message: "This subject is not assigned to your semester."
                });
            }

            /* Verify the student is enrolled */

            const enrollment = db.prepare(`
                SELECT id
                FROM student_subjects
                WHERE student_id = ? AND subject_id = ?
            `).get(student.user_id, subjectId);

            if (!enrollment) {
                return res.status(403).json({
                    message: "Please enroll in this subject before submitting feedback."
                });
            }

            /* Prevent duplicate submissions */

            const existing = db.prepare(`
                SELECT id
                FROM feedback
                WHERE student_id = ?
                  AND subject_id = ?
                  AND period_id = ?
            `).get(
                student.user_id,
                subjectId,
                period.id
            );

            if (existing) {
                return res.status(409).json({
                    message: "You have already submitted feedback for this subject."
                });
            }

            /* Prepare feedback data */

            const isAnonymous = anonymousFeedback ? 1 : 0;

            const comments = [
                positiveFeedback,
                improvementFeedback,
                additionalComments
            ]
                .filter(value =>
                    typeof value === "string" && value.trim()
                )
                .join("\n\n");

            const insert = db.prepare(`
                INSERT INTO feedback (
                    student_id,
                    student_name,
                    email,
                    subject,
                    rating,
                    comments,
                    subject_id,
                    faculty_id,
                    period_id,
                    teaching_clarity,
                    syllabus_coverage,
                    punctuality,
                    doubt_resolution,
                    overall_rating,
                    positive_feedback,
                    improvement_feedback,
                    additional_comments,
                    is_anonymous,
                    academic_year,
                    semester
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `);

            /* Save feedback, custom answers and audit together */

            const submitFeedback = db.transaction(() => {
                const result = insert.run(
                    student.user_id,
                    isAnonymous ? "Anonymous" : student.full_name,
                    student.email,
                    assignedSubject.subject_name,
                    ratings[4],
                    comments,
                    subjectId,
                    assignedSubject.faculty_id,
                    period.id,
                    ratings[0],
                    ratings[1],
                    ratings[2],
                    ratings[3],
                    ratings[4],
                    positiveFeedback || "",
                    improvementFeedback || "",
                    additionalComments || "",
                    isAnonymous,
                    assignedSubject.academic_year || "",
                    student.semester
                );

                const saveCustomAnswer = db.prepare(`
                    INSERT INTO feedback_custom_answers (
                        feedback_id,
                        field_id,
                        field_label,
                        field_type,
                        answer
                    )
                    VALUES (?, ?, ?, ?, ?)
                `);

                for (const answer of validatedCustomAnswers) {
                    saveCustomAnswer.run(
                        result.lastInsertRowid,
                        answer.fieldId,
                        answer.label,
                        answer.type,
                        answer.answer
                    );
                }

                db.prepare(`
                    INSERT INTO feedback_audit (
                        feedback_id,
                        action,
                        performed_by
                    )
                    VALUES (?, 'submitted', ?)
                `).run(
                    result.lastInsertRowid,
                    student.user_id
                );

                return result.lastInsertRowid;
            });

            const feedbackId = submitFeedback();

            res.status(201).json({
                message: "Your feedback has been submitted successfully.",
                feedbackId
            });

        } catch (error) {
            console.error("Feedback submission error:", error);

            if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
                return res.status(409).json({
                    message: "Feedback for this subject has already been submitted."
                });
            }

            res.status(500).json({
                message: "Unable to submit feedback right now."
            });
        }
    });

    /* -----------------------------------------------------
       FEEDBACK LIBRARY
       GET /api/student/submissions
    ----------------------------------------------------- */

    
/* -----------------------------------------------------
   FEEDBACK LIBRARY
   GET /api/student/submissions
----------------------------------------------------- */

router.get("/submissions", (req, res) => {
    try {
        const student = getStudentOrRespond(req, res);
        if (!student) return;

        const submissions = db.prepare(`
            SELECT
                fb.id,
                fb.subject_id,
                fb.faculty_id,
                s.subject_name,
                s.subject_code,
                f.full_name AS faculty_name,
                fb.overall_rating AS rating,
                fb.teaching_clarity,
                fb.syllabus_coverage,
                fb.punctuality,
                fb.doubt_resolution,
                fb.positive_feedback,
                fb.improvement_feedback,
                fb.additional_comments,
                fb.is_anonymous,
                fb.academic_year,
                fb.semester,
                fb.created_at
            FROM feedback fb
            LEFT JOIN subjects s ON s.id = fb.subject_id
            LEFT JOIN faculty f ON f.user_id = fb.faculty_id
            WHERE fb.student_id = ?
            ORDER BY fb.created_at DESC
        `).all(student.user_id);

        const getCustomAnswers = db.prepare(`
            SELECT
                field_id,
                field_label,
                field_type,
                answer
            FROM feedback_custom_answers
            WHERE feedback_id = ?
            ORDER BY id ASC
        `);

        const submissionsWithAnswers = submissions.map(submission => ({
            ...submission,
            custom_answers: getCustomAnswers.all(submission.id)
        }));

        res.json({
            submissions: submissionsWithAnswers,
            total: submissionsWithAnswers.length
        });

    } catch (error) {
        console.error("Student submissions error:", error);

        res.status(500).json({
            message: "Unable to load your feedback library."
        });
    }
});


    /* -----------------------------------------------------
       EDIT OWN FEEDBACK
       PUT /api/student/submissions/:id
    ----------------------------------------------------- */


/* -----------------------------------------------------
   EDIT OWN FEEDBACK
   PUT /api/student/submissions/:id
----------------------------------------------------- */

router.put("/submissions/:id", (req, res) => {
    try {
        const student = getStudentOrRespond(req, res);
        if (!student) return;

        const feedbackId = Number(req.params.id);

        if (!Number.isInteger(feedbackId) || feedbackId <= 0) {
            return res.status(400).json({
                message: "Invalid feedback record."
            });
        }

        const period = getActivePeriod();

        if (!period) {
            return res.status(400).json({
                message: "There is currently no active feedback period."
            });
        }

        const feedback = db.prepare(`
            SELECT id, period_id
            FROM feedback
            WHERE id = ?
              AND student_id = ?
        `).get(feedbackId, student.user_id);

        if (!feedback) {
            return res.status(404).json({
                message: "Feedback record not found."
            });
        }

        if (feedback.period_id !== period.id) {
            return res.status(403).json({
                message: "This feedback can no longer be edited because its feedback period is closed."
            });
        }

        const {
            teachingClarity,
            syllabusCoverage,
            punctuality,
            doubtResolution,
            overallRating,
            positiveFeedback,
            improvementFeedback,
            additionalComments,
            anonymousFeedback,
            customAnswers
        } = req.body;

        const ratings = [
            teachingClarity,
            syllabusCoverage,
            punctuality,
            doubtResolution,
            overallRating
        ].map(Number);

        if (ratings.some(rating =>
            !Number.isInteger(rating) ||
            rating < 1 ||
            rating > 5
        )) {
            return res.status(400).json({
                message: "All ratings must be between 1 and 5."
            });
        }

        const commentFields = [
            positiveFeedback,
            improvementFeedback,
            additionalComments
        ];

        if (commentFields.some(value =>
            value !== undefined &&
            typeof value !== "string"
        )) {
            return res.status(400).json({
                message: "Feedback comments must be valid text."
            });
        }

        const positive = (positiveFeedback || "").trim();
        const improvement = (improvementFeedback || "").trim();
        const additional = (additionalComments || "").trim();

        const comments = [
            positive,
            improvement,
            additional
        ].filter(Boolean).join("\n\n");

        const isAnonymous = anonymousFeedback ? 1 : 0;

        /* Validate custom answers when supplied */

        let validatedCustomAnswers = null;

        if (customAnswers !== undefined) {
            if (
                !customAnswers ||
                typeof customAnswers !== "object" ||
                Array.isArray(customAnswers)
            ) {
                return res.status(400).json({
                    message: "Invalid custom feedback answers."
                });
            }

            const activeFields = db.prepare(`
                SELECT
                    id,
                    label,
                    field_type,
                    is_required,
                    options_json
                FROM feedback_form_fields
                WHERE is_active = 1
                ORDER BY display_order ASC, id ASC
            `).all();

            const activeFieldIds = new Set(
                activeFields.map(field => String(field.id))
            );

            for (const fieldId of Object.keys(customAnswers)) {
                if (!activeFieldIds.has(String(fieldId))) {
                    return res.status(400).json({
                        message: "One or more custom questions are no longer available. Please refresh the form."
                    });
                }
            }

            validatedCustomAnswers = [];

            for (const field of activeFields) {
                const answer = customAnswers[field.id];

                const value = answer === undefined || answer === null
                    ? ""
                    : String(answer).trim();

                if (field.is_required && !value) {
                    return res.status(400).json({
                        message: `Please answer: ${field.label}`
                    });
                }

                if (!value) continue;

                if (field.field_type === "rating") {
                    const rating = Number(value);

                    if (
                        !Number.isInteger(rating) ||
                        rating < 1 ||
                        rating > 5
                    ) {
                        return res.status(400).json({
                            message: `Please provide a valid rating for ${field.label}.`
                        });
                    }
                }

                if (field.field_type === "select") {
                    let options = [];

                    try {
                        options = field.options_json
                            ? JSON.parse(field.options_json)
                            : [];
                    } catch {
                        options = [];
                    }

                    if (
                        !Array.isArray(options) ||
                        !options.includes(value)
                    ) {
                        return res.status(400).json({
                            message: `Please select a valid option for ${field.label}.`
                        });
                    }
                }

                if (value.length > 2000) {
                    return res.status(400).json({
                        message: `Your answer for ${field.label} is too long.`
                    });
                }

                validatedCustomAnswers.push({
                    fieldId: field.id,
                    label: field.label,
                    type: field.field_type,
                    answer: value
                });
            }
        }

        /* Update feedback and custom answers together */

        const updateFeedback = db.transaction(() => {
            db.prepare(`
                UPDATE feedback
                SET
                    student_name = ?,
                    overall_rating = ?,
                    rating = ?,
                    teaching_clarity = ?,
                    syllabus_coverage = ?,
                    punctuality = ?,
                    doubt_resolution = ?,
                    positive_feedback = ?,
                    improvement_feedback = ?,
                    additional_comments = ?,
                    comments = ?,
                    is_anonymous = ?
                WHERE id = ?
                  AND student_id = ?
            `).run(
                isAnonymous ? "Anonymous" : student.full_name,
                ratings[4],
                ratings[4],
                ratings[0],
                ratings[1],
                ratings[2],
                ratings[3],
                positive,
                improvement,
                additional,
                comments,
                isAnonymous,
                feedbackId,
                student.user_id
            );

            /* Replace custom answers only when supplied */

            if (validatedCustomAnswers !== null) {
                db.prepare(`
                    DELETE FROM feedback_custom_answers
                    WHERE feedback_id = ?
                `).run(feedbackId);

                const saveCustomAnswer = db.prepare(`
                    INSERT INTO feedback_custom_answers (
                        feedback_id,
                        field_id,
                        field_label,
                        field_type,
                        answer
                    )
                    VALUES (?, ?, ?, ?, ?)
                `);

                for (const answer of validatedCustomAnswers) {
                    saveCustomAnswer.run(
                        feedbackId,
                        answer.fieldId,
                        answer.label,
                        answer.type,
                        answer.answer
                    );
                }
            }

            db.prepare(`
                INSERT INTO feedback_audit (
                    feedback_id,
                    action,
                    performed_by
                )
                VALUES (?, 'updated', ?)
            `).run(
                feedbackId,
                student.user_id
            );
        });

        updateFeedback();

        res.json({
            message: "Your feedback has been updated successfully."
        });

    } catch (error) {
        console.error("Edit feedback error:", error);

        res.status(500).json({
            message: "Unable to update this feedback submission."
        });
    }
});


    /* -----------------------------------------------------
       DELETE OWN FEEDBACK
       DELETE /api/student/submissions/:id
    ----------------------------------------------------- */

    router.delete("/submissions/:id", (req, res) => {
        try {
            const student = getStudentOrRespond(req, res);
            if (!student) return;

            const feedbackId = Number(req.params.id);

            if (!Number.isInteger(feedbackId) || feedbackId <= 0) {
                return res.status(400).json({
                    message: "Invalid feedback record."
                });
            }

            const feedback = db.prepare(`
                SELECT id
                FROM feedback
                WHERE id = ?
                  AND student_id = ?
            `).get(feedbackId, student.user_id);

            if (!feedback) {
                return res.status(404).json({
                    message: "Feedback record not found."
                });
            }

            const removeFeedback = db.transaction(() => {
                db.prepare(`
                    INSERT INTO feedback_audit (
                        feedback_id,
                        action,
                        performed_by
                    )
                    VALUES (?, 'deleted', ?)
                `).run(
                    feedbackId,
                    student.user_id
                );

                db.prepare(`
                    DELETE FROM feedback
                    WHERE id = ?
                      AND student_id = ?
                `).run(
                    feedbackId,
                    student.user_id
                );
            });

            removeFeedback();

            res.json({
                message: "Feedback submission deleted successfully."
            });

        } catch (error) {
            console.error("Delete feedback error:", error);

            res.status(500).json({
                message: "Unable to delete this feedback submission."
            });
        }
    });

    return router;
};
