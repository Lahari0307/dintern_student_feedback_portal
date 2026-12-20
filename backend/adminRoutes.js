
const express = require("express");
const ExcelJS = require("exceljs");
const PDFDocument = require("pdfkit");

module.exports = function createAdminRouter(
    db,
    authenticateToken,
    authorizeRole
) {
    const router = express.Router();

    // =====================================
// ANALYTICS FILTER HELPER
// =====================================

function getAnalyticsFilters(query = {}) {
    const conditions = ["fb.student_id IS NOT NULL"];
    const params = [];

    if (query.academic_year && query.academic_year !== "all") {
        conditions.push("fb.academic_year = ?");
        params.push(String(query.academic_year).trim());
    }

    if (query.department && query.department !== "all") {
        const departmentId = Number(query.department);
        if (Number.isInteger(departmentId) && departmentId > 0) {
            conditions.push("s.department_id = ?");
            params.push(departmentId);
        }
    }

    if (query.semester && query.semester !== "all") {
        const semester = Number(query.semester);
        if (Number.isInteger(semester) && semester >= 1 && semester <= 8) {
            conditions.push("fb.semester = ?");
            params.push(semester);
        }
    }

    return {
        whereClause: conditions.join(" AND "),
        params
    };
}

    // =====================================
    // ADMIN DASHBOARD
    // =====================================

router.get("/dashboard", (req, res) => {
    try {
        const totalStudents = db.prepare(`
            SELECT COUNT(*) AS count
            FROM students s
            JOIN users u ON u.id = s.user_id
            WHERE u.is_active = 1
        `).get().count;

        const totalFaculty = db.prepare(`
            SELECT COUNT(*) AS count
            FROM faculty f
            JOIN users u ON u.id = f.user_id
            WHERE u.is_active = 1
        `).get().count;

        const totalSubjects = db.prepare(`
            SELECT COUNT(*) AS count
            FROM subjects
        `).get().count;

        const totalFeedback = db.prepare(`
            SELECT COUNT(*) AS count
            FROM feedback
            WHERE student_id IS NOT NULL
        `).get().count;

        const submittedStudents = db.prepare(`
            SELECT COUNT(DISTINCT fb.student_id) AS count
            FROM feedback fb
            JOIN users u ON u.id = fb.student_id
            WHERE fb.student_id IS NOT NULL
              AND u.is_active = 1
        `).get().count;

        const averageRating = db.prepare(`
            SELECT ROUND(
                AVG(COALESCE(overall_rating, rating)),
                2
            ) AS average
            FROM feedback
            WHERE student_id IS NOT NULL
        `).get().average || 0;

        const participationRate = totalStudents > 0
            ? Math.min(
                100,
                Math.round((submittedStudents / totalStudents) * 100)
            )
            : 0;

        const recentFeedback = db.prepare(`
            SELECT
                fb.id,
                COALESCE(s.subject_name, fb.subject) AS subject,
                COALESCE(fb.overall_rating, fb.rating) AS rating,
                fb.created_at
            FROM feedback fb
            LEFT JOIN subjects s ON s.id = fb.subject_id
            WHERE fb.student_id IS NOT NULL
            ORDER BY fb.created_at DESC
            LIMIT 6
        `).all();

        const departmentInsights = db.prepare(`
            SELECT
                d.id AS department_id,
                d.department_name,

                (
                    SELECT COUNT(*)
                    FROM students st
                    JOIN users u ON u.id = st.user_id
                    WHERE st.department_id = d.id
                      AND u.is_active = 1
                ) AS student_count,

                (
                    SELECT COUNT(*)
                    FROM feedback fb
                    JOIN subjects sub ON sub.id = fb.subject_id
                    WHERE sub.department_id = d.id
                      AND fb.student_id IS NOT NULL
                ) AS feedback_count,

                (
                    SELECT ROUND(
                        AVG(COALESCE(fb.overall_rating, fb.rating)),
                        2
                    )
                    FROM feedback fb
                    JOIN subjects sub ON sub.id = fb.subject_id
                    WHERE sub.department_id = d.id
                      AND fb.student_id IS NOT NULL
                ) AS average_rating

            FROM departments d
            ORDER BY d.department_name
        `).all();

        res.json({
            stats: {
                totalStudents,
                totalFaculty,
                totalSubjects,
                totalFeedback,
                submittedStudents,
                pendingStudents: Math.max(
                    totalStudents - submittedStudents,
                    0
                ),
                participationRate,
                averageRating
            },
            recentFeedback,
            departmentInsights
        });

    } catch (error) {
        console.error("Admin dashboard error:", error);

        res.status(500).json({
            message: "Unable to load the admin dashboard."
        });
    }
});


    // =====================================
    // GET ALL STUDENTS
    // Search, filters and pagination
    // =====================================

    router.get("/students", (req, res) => {
        try {
            const search = (req.query.search || "").trim();
            const department = req.query.department || "";
            const semester = req.query.semester || "";
            const status = req.query.status || "";

            const page = Math.max(
                1,
                parseInt(req.query.page, 10) || 1
            );

            const limit = Math.min(
                100,
                Math.max(1, parseInt(req.query.limit, 10) || 10)
            );

            const offset = (page - 1) * limit;

            let conditions = [];
            let params = [];

            if (search) {
                conditions.push(`
                    (
                        st.full_name LIKE ?
                        OR st.roll_number LIKE ?
                        OR u.email LIKE ?
                    )
                `);

                const term = `%${search}%`;
                params.push(term, term, term);
            }

            if (department) {
                conditions.push("st.department_id = ?");
                params.push(Number(department));
            }

            if (semester) {
                conditions.push("st.semester = ?");
                params.push(Number(semester));
            }

            if (status === "active") {
                conditions.push("u.is_active = 1");
            } else if (status === "inactive") {
                conditions.push("u.is_active = 0");
            }

            const whereClause = conditions.length
                ? `WHERE ${conditions.join(" AND ")}`
                : "";

            const total = db.prepare(`
                SELECT COUNT(*) AS count
                FROM students st
                JOIN users u ON u.id = st.user_id
                LEFT JOIN departments d ON d.id = st.department_id
                ${whereClause}
            `).get(...params).count;

            const students = db.prepare(`
                SELECT
                    st.id,
                    st.user_id,
                    st.full_name,
                    st.roll_number,
                    st.semester,
                    st.department_id,
                    d.department_name,
                    u.email,
                    u.is_active,
                    u.created_at
                FROM students st
                JOIN users u ON u.id = st.user_id
                LEFT JOIN departments d ON d.id = st.department_id
                ${whereClause}
                ORDER BY st.full_name ASC
                LIMIT ? OFFSET ?
            `).all(...params, limit, offset);

            const departments = db.prepare(`
                SELECT id, department_name
                FROM departments
                ORDER BY department_name
            `).all();

            const semesterCounts = db.prepare(`
                SELECT semester, COUNT(*) AS count
                FROM students
                GROUP BY semester
                ORDER BY semester
            `).all();

            res.json({
                students,
                total,
                page,
                limit,
                totalPages: Math.ceil(total / limit),
                departments,
                semesterCounts
            });

        } catch (error) {
            console.error("Student listing error:", error);

            res.status(500).json({
                message: "Unable to retrieve students."
            });
        }
    });


    // =====================================
    // GET INDIVIDUAL STUDENT DETAILS
    // =====================================

    router.get("/students/:id", (req, res) => {
        try {
            const studentId = Number(req.params.id);

            if (!Number.isInteger(studentId) || studentId <= 0) {
                return res.status(400).json({
                    message: "Invalid student ID."
                });
            }

            const student = db.prepare(`
                SELECT
                    st.id,
                    st.user_id,
                    st.full_name,
                    st.roll_number,
                    st.semester,
                    st.department_id,
                    d.department_name,
                    u.email,
                    u.is_active,
                    u.created_at
                FROM students st
                JOIN users u ON u.id = st.user_id
                LEFT JOIN departments d ON d.id = st.department_id
                WHERE st.id = ?
            `).get(studentId);

            if (!student) {
                return res.status(404).json({
                    message: "Student not found."
                });
            }

            const feedbackStats = db.prepare(`
                SELECT
                    COUNT(*) AS total_feedback,
                    ROUND(AVG(
                        COALESCE(overall_rating, rating)
                    ), 2) AS average_rating
                FROM feedback
                WHERE student_id = ?
            `).get(student.user_id);

            res.json({
                student,
                feedbackStats
            });

        } catch (error) {
            console.error("Student details error:", error);

            res.status(500).json({
                message: "Unable to retrieve student details."
            });
        }
    });

    // =====================================
    // CREATE NEW STUDENT
    // =====================================

    router.post("/students", (req, res) => {
        try {
            const {
                full_name,
                roll_number,
                email,
                department_id,
                semester
            } = req.body;

            if (
                !full_name?.trim() ||
                !roll_number?.trim() ||
                !email?.trim() ||
                !department_id ||
                !semester
            ) {
                return res.status(400).json({
                    message: "Please provide all required student details."
                });
            }

            const normalizedEmail = email.trim().toLowerCase();
            const normalizedRoll = roll_number.trim();

            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
                return res.status(400).json({
                    message: "Please enter a valid email address."
                });
            }

            const department = db.prepare(`
                SELECT id FROM departments WHERE id = ?
            `).get(Number(department_id));

            if (!department) {
                return res.status(400).json({
                    message: "Selected department does not exist."
                });
            }

            if (!Number.isInteger(Number(semester)) ||
                Number(semester) < 1 ||
                Number(semester) > 8) {
                return res.status(400).json({
                    message: "Semester must be between 1 and 8."
                });
            }

            const existing = db.prepare(`
                SELECT id FROM users
                WHERE login_id = ? OR email = ?
            `).get(normalizedRoll, normalizedEmail);

            if (existing) {
                return res.status(409).json({
                    message: "A student with this roll number or email already exists."
                });
            }

            const temporaryPassword = require("crypto")
                .randomBytes(12)
                .toString("base64url");

            const bcrypt = require("bcryptjs");
            const passwordHash = bcrypt.hashSync(temporaryPassword, 12);

            const createStudent = db.transaction(() => {
                const userResult = db.prepare(`
                    INSERT INTO users
                    (login_id, email, password, role, is_active)
                    VALUES (?, ?, ?, 'student', 1)
                `).run(normalizedRoll, normalizedEmail, passwordHash);

                const studentResult = db.prepare(`
                    INSERT INTO students
                    (user_id, roll_number, full_name, department_id, semester)
                    VALUES (?, ?, ?, ?, ?)
                `).run(
                    userResult.lastInsertRowid,
                    normalizedRoll,
                    full_name.trim(),
                    Number(department_id),
                    Number(semester)
                );

                return {
                    userId: userResult.lastInsertRowid,
                    studentId: studentResult.lastInsertRowid
                };
            });

            const result = createStudent();

            res.status(201).json({
                message: "Student created successfully.",
                studentId: result.studentId,
                temporaryPassword
            });

        } catch (error) {
            console.error("Create student error:", error);

            res.status(500).json({
                message: "Unable to create student. Please check for duplicate details."
            });
        }
    });


    // =====================================
    // UPDATE STUDENT DETAILS
    // =====================================

    router.put("/students/:id", (req, res) => {
        try {
            const studentId = Number(req.params.id);

            const {
                full_name,
                roll_number,
                email,
                department_id,
                semester
            } = req.body;

            if (!Number.isInteger(studentId) || studentId <= 0) {
                return res.status(400).json({
                    message: "Invalid student ID."
                });
            }

            const student = db.prepare(`
                SELECT user_id FROM students WHERE id = ?
            `).get(studentId);

            if (!student) {
                return res.status(404).json({
                    message: "Student not found."
                });
            }

            if (
                !full_name?.trim() ||
                !roll_number?.trim() ||
                !email?.trim() ||
                !department_id ||
                !semester
            ) {
                return res.status(400).json({
                    message: "Please provide all required student details."
                });
            }

            const normalizedEmail = email.trim().toLowerCase();
            const normalizedRoll = roll_number.trim();

            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
                return res.status(400).json({
                    message: "Please enter a valid email address."
                });
            }

            if (!Number.isInteger(Number(semester)) ||
                Number(semester) < 1 ||
                Number(semester) > 8) {
                return res.status(400).json({
                    message: "Semester must be between 1 and 8."
                });
            }

            const department = db.prepare(`
                SELECT id FROM departments WHERE id = ?
            `).get(Number(department_id));

            if (!department) {
                return res.status(400).json({
                    message: "Selected department does not exist."
                });
            }

            const duplicate = db.prepare(`
                SELECT id FROM users
                WHERE (login_id = ? OR email = ?)
                AND id != ?
            `).get(normalizedRoll, normalizedEmail, student.user_id);

            if (duplicate) {
                return res.status(409).json({
                    message: "Another account already uses this roll number or email."
                });
            }

            const updateStudent = db.transaction(() => {
                db.prepare(`
                    UPDATE students
                    SET full_name = ?,
                        roll_number = ?,
                        department_id = ?,
                        semester = ?
                    WHERE id = ?
                `).run(
                    full_name.trim(),
                    normalizedRoll,
                    Number(department_id),
                    Number(semester),
                    studentId
                );

                db.prepare(`
                    UPDATE users
                    SET login_id = ?, email = ?
                    WHERE id = ?
                `).run(
                    normalizedRoll,
                    normalizedEmail,
                    student.user_id
                );
            });

            updateStudent();

            res.json({
                message: "Student details updated successfully."
            });

        } catch (error) {
            console.error("Update student error:", error);

            res.status(500).json({
                message: "Unable to update student details."
            });
        }
    });


    // =====================================
    // ACTIVATE / DEACTIVATE STUDENT
    // =====================================

    router.patch("/students/:id/status", (req, res) => {
        try {
            const studentId = Number(req.params.id);
            const { is_active } = req.body;

            if (!Number.isInteger(studentId) || studentId <= 0) {
                return res.status(400).json({
                    message: "Invalid student ID."
                });
            }

            if (typeof is_active !== "boolean") {
                return res.status(400).json({
                    message: "Please provide a valid account status."
                });
            }

            const student = db.prepare(`
                SELECT user_id FROM students WHERE id = ?
            `).get(studentId);

            if (!student) {
                return res.status(404).json({
                    message: "Student not found."
                });
            }

            db.prepare(`
                UPDATE users
                SET is_active = ?
                WHERE id = ?
            `).run(is_active ? 1 : 0, student.user_id);

            res.json({
                message: is_active
                    ? "Student account activated successfully."
                    : "Student account deactivated successfully."
            });

        } catch (error) {
            console.error("Student status update error:", error);

            res.status(500).json({
                message: "Unable to update student account status."
            });
        }
    });

    // =====================================
    // GET ALL FACULTY
    // =====================================

    router.get("/faculty", (req, res) => {
        try {
            const search = (req.query.search || "").trim();
            const department = req.query.department || "";
            const status = req.query.status || "";

            const page = Math.max(1, Number(req.query.page) || 1);
            const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
            const offset = (page - 1) * limit;

            const conditions = [];
            const params = [];

            if (search) {
                conditions.push(`
                    (
                        f.full_name LIKE ?
                        OR f.employee_id LIKE ?
                        OR u.email LIKE ?
                        OR f.designation LIKE ?
                    )
                `);

                const term = `%${search}%`;
                params.push(term, term, term, term);
            }

            if (department) {
                conditions.push("f.department_id = ?");
                params.push(Number(department));
            }

            if (status === "active") {
                conditions.push("u.is_active = 1");
            } else if (status === "inactive") {
                conditions.push("u.is_active = 0");
            }

            const whereClause = conditions.length
                ? `WHERE ${conditions.join(" AND ")}`
                : "";

            const total = db.prepare(`
                SELECT COUNT(*) AS count
                FROM faculty f
                JOIN users u ON u.id = f.user_id
                ${whereClause}
            `).get(...params).count;

            const faculty = db.prepare(`
                SELECT
                    f.id,
                    f.user_id,
                    f.full_name,
                    f.employee_id,
                    f.designation,
                    f.department_id,
                    d.department_name,
                    u.email,
                    u.is_active,
                    u.created_at
                FROM faculty f
                JOIN users u ON u.id = f.user_id
                LEFT JOIN departments d ON d.id = f.department_id
                ${whereClause}
                ORDER BY f.full_name ASC
                LIMIT ? OFFSET ?
            `).all(...params, limit, offset);

            const departments = db.prepare(`
                SELECT id, department_name
                FROM departments
                ORDER BY department_name
            `).all();

            res.json({
                faculty,
                total,
                page,
                limit,
                totalPages: Math.ceil(total / limit),
                departments
            });

        } catch (error) {
            console.error("Faculty listing error:", error);

            res.status(500).json({
                message: "Unable to retrieve faculty."
            });
        }
    });


    // =====================================
    // GET INDIVIDUAL FACULTY DETAILS
    // =====================================

    router.get("/faculty/:id", (req, res) => {
        try {
            const facultyId = Number(req.params.id);

            if (!Number.isInteger(facultyId) || facultyId <= 0) {
                return res.status(400).json({
                    message: "Invalid faculty ID."
                });
            }

            const member = db.prepare(`
                SELECT
                    f.id,
                    f.user_id,
                    f.full_name,
                    f.employee_id,
                    f.designation,
                    f.department_id,
                    d.department_name,
                    u.email,
                    u.is_active,
                    u.created_at
                FROM faculty f
                JOIN users u ON u.id = f.user_id
                LEFT JOIN departments d ON d.id = f.department_id
                WHERE f.id = ?
            `).get(facultyId);

            if (!member) {
                return res.status(404).json({
                    message: "Faculty member not found."
                });
            }

            const stats = db.prepare(`
                SELECT
                    COUNT(*) AS total_feedback,
                    ROUND(AVG(
                        COALESCE(overall_rating, rating)
                    ), 2) AS average_rating
                FROM feedback
                WHERE faculty_id = ?
            `).get(member.user_id);

            const assignments = db.prepare(`
                SELECT
                    s.id AS subject_id,
                    s.subject_code,
                    s.subject_name,
                    ca.semester,
                    ca.academic_year
                FROM course_assignments ca
                JOIN subjects s ON s.id = ca.subject_id
                WHERE ca.faculty_id = ?
                ORDER BY ca.academic_year DESC, ca.semester
            `).all(member.id);

            res.json({
                faculty: member,
                stats,
                assignments
            });

        } catch (error) {
            console.error("Faculty details error:", error);

            res.status(500).json({
                message: "Unable to retrieve faculty details."
            });
        }
    });


    // =====================================
    // CREATE FACULTY ACCOUNT
    // =====================================

    router.post("/faculty", (req, res) => {
        try {
            const {
                full_name,
                employee_id,
                email,
                department_id,
                designation
            } = req.body;

            if (
                !full_name?.trim() ||
                !employee_id?.trim() ||
                !email?.trim() ||
                !department_id ||
                !designation?.trim()
            ) {
                return res.status(400).json({
                    message: "Please provide all required faculty details."
                });
            }

            const normalizedEmail = email.trim().toLowerCase();
            const normalizedEmployeeId = employee_id.trim();

            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
                return res.status(400).json({
                    message: "Please enter a valid email address."
                });
            }

            const department = db.prepare(`
                SELECT id FROM departments WHERE id = ?
            `).get(Number(department_id));

            if (!department) {
                return res.status(400).json({
                    message: "Selected department does not exist."
                });
            }

            const existing = db.prepare(`
                SELECT id FROM users
                WHERE login_id = ? OR email = ?
            `).get(normalizedEmployeeId, normalizedEmail);

            if (existing) {
                return res.status(409).json({
                    message: "An account with this employee ID or email already exists."
                });
            }

            const temporaryPassword = require("crypto")
                .randomBytes(12)
                .toString("base64url");

            const bcrypt = require("bcryptjs");
            const passwordHash = bcrypt.hashSync(temporaryPassword, 12);

            const createFaculty = db.transaction(() => {
                const userResult = db.prepare(`
                    INSERT INTO users
                    (login_id, email, password, role, is_active)
                    VALUES (?, ?, ?, 'faculty', 1)
                `).run(
                    normalizedEmployeeId,
                    normalizedEmail,
                    passwordHash
                );

                const facultyResult = db.prepare(`
                    INSERT INTO faculty
                    (user_id, employee_id, full_name, department_id, designation)
                    VALUES (?, ?, ?, ?, ?)
                `).run(
                    userResult.lastInsertRowid,
                    normalizedEmployeeId,
                    full_name.trim(),
                    Number(department_id),
                    designation.trim()
                );

                return facultyResult.lastInsertRowid;
            });

            const facultyId = createFaculty();

            res.status(201).json({
                message: "Faculty account created successfully.",
                facultyId,
                temporaryPassword
            });

        } catch (error) {
            console.error("Create faculty error:", error);

            res.status(500).json({
                message: "Unable to create faculty account. Check for duplicate details."
            });
        }
    });


    // =====================================
    // UPDATE FACULTY DETAILS
    // =====================================

    router.put("/faculty/:id", (req, res) => {
        try {
            const facultyId = Number(req.params.id);

            const {
                full_name,
                employee_id,
                email,
                department_id,
                designation
            } = req.body;

            if (!Number.isInteger(facultyId) || facultyId <= 0) {
                return res.status(400).json({
                    message: "Invalid faculty ID."
                });
            }

            const member = db.prepare(`
                SELECT user_id FROM faculty WHERE id = ?
            `).get(facultyId);

            if (!member) {
                return res.status(404).json({
                    message: "Faculty member not found."
                });
            }

            if (
                !full_name?.trim() ||
                !employee_id?.trim() ||
                !email?.trim() ||
                !department_id ||
                !designation?.trim()
            ) {
                return res.status(400).json({
                    message: "Please provide all required faculty details."
                });
            }

            const normalizedEmail = email.trim().toLowerCase();
            const normalizedEmployeeId = employee_id.trim();

            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
                return res.status(400).json({
                    message: "Please enter a valid email address."
                });
            }

            const department = db.prepare(`
                SELECT id FROM departments WHERE id = ?
            `).get(Number(department_id));

            if (!department) {
                return res.status(400).json({
                    message: "Selected department does not exist."
                });
            }

            const duplicate = db.prepare(`
                SELECT id FROM users
                WHERE (login_id = ? OR email = ?)
                AND id != ?
            `).get(
                normalizedEmployeeId,
                normalizedEmail,
                member.user_id
            );

            if (duplicate) {
                return res.status(409).json({
                    message: "Another account already uses this employee ID or email."
                });
            }

            const updateFaculty = db.transaction(() => {
                db.prepare(`
                    UPDATE faculty
                    SET full_name = ?,
                        employee_id = ?,
                        department_id = ?,
                        designation = ?
                    WHERE id = ?
                `).run(
                    full_name.trim(),
                    normalizedEmployeeId,
                    Number(department_id),
                    designation.trim(),
                    facultyId
                );

                db.prepare(`
                    UPDATE users
                    SET login_id = ?, email = ?
                    WHERE id = ?
                `).run(
                    normalizedEmployeeId,
                    normalizedEmail,
                    member.user_id
                );
            });

            updateFaculty();

            res.json({
                message: "Faculty details updated successfully."
            });

        } catch (error) {
            console.error("Update faculty error:", error);

            res.status(500).json({
                message: "Unable to update faculty details."
            });
        }
    });


    // =====================================
    // ACTIVATE / DEACTIVATE FACULTY
    // =====================================

    router.patch("/faculty/:id/status", (req, res) => {
        try {
            const facultyId = Number(req.params.id);
            const { is_active } = req.body;

            if (!Number.isInteger(facultyId) || facultyId <= 0) {
                return res.status(400).json({
                    message: "Invalid faculty ID."
                });
            }

            if (typeof is_active !== "boolean") {
                return res.status(400).json({
                    message: "Please provide a valid account status."
                });
            }

            const member = db.prepare(`
                SELECT user_id FROM faculty WHERE id = ?
            `).get(facultyId);

            if (!member) {
                return res.status(404).json({
                    message: "Faculty member not found."
                });
            }

            db.prepare(`
                UPDATE users
                SET is_active = ?
                WHERE id = ?
            `).run(is_active ? 1 : 0, member.user_id);

            res.json({
                message: is_active
                    ? "Faculty account activated successfully."
                    : "Faculty account deactivated successfully."
            });

        } catch (error) {
            console.error("Faculty status update error:", error);

            res.status(500).json({
                message: "Unable to update faculty account status."
            });
        }
    });

    // =====================================
    // GET ALL DEPARTMENTS
    // =====================================

    router.get("/departments", (req, res) => {
        try {
            const departments = db.prepare(`
                SELECT
                    d.id,
                    d.department_name,
                    d.department_code,
                    COUNT(DISTINCT s.user_id) AS student_count,
                    COUNT(DISTINCT f.user_id) AS faculty_count,
                    COUNT(DISTINCT sub.id) AS subject_count
                FROM departments d
                LEFT JOIN students s ON s.department_id = d.id
                LEFT JOIN faculty f ON f.department_id = d.id
                LEFT JOIN subjects sub ON sub.department_id = d.id
                GROUP BY d.id
                ORDER BY d.department_name
            `).all();

            res.json({ departments });

        } catch (error) {
            console.error("Department listing error:", error);
            res.status(500).json({
                message: "Unable to retrieve departments."
            });
        }
    });


    // =====================================
    // CREATE DEPARTMENT
    // =====================================

    router.post("/departments", (req, res) => {
        try {
            const { department_name, department_code } = req.body;

            if (!department_name?.trim() || !department_code?.trim()) {
                return res.status(400).json({
                    message: "Department name and code are required."
                });
            }

            const name = department_name.trim();
            const code = department_code.trim().toUpperCase();

            const result = db.prepare(`
                INSERT INTO departments (department_name, department_code)
                VALUES (?, ?)
            `).run(name, code);

            res.status(201).json({
                message: "Department created successfully.",
                departmentId: result.lastInsertRowid
            });

        } catch (error) {
            if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
                return res.status(409).json({
                    message: "This department name or code already exists."
                });
            }

            console.error("Create department error:", error);
            res.status(500).json({
                message: "Unable to create department."
            });
        }
    });


    // =====================================
    // UPDATE DEPARTMENT
    // =====================================

    router.put("/departments/:id", (req, res) => {
        try {
            const id = Number(req.params.id);
            const { department_name, department_code } = req.body;

            if (!Number.isInteger(id) || id <= 0) {
                return res.status(400).json({
                    message: "Invalid department ID."
                });
            }

            if (!department_name?.trim() || !department_code?.trim()) {
                return res.status(400).json({
                    message: "Department name and code are required."
                });
            }

            const result = db.prepare(`
                UPDATE departments
                SET department_name = ?, department_code = ?
                WHERE id = ?
            `).run(
                department_name.trim(),
                department_code.trim().toUpperCase(),
                id
            );

            if (!result.changes) {
                return res.status(404).json({
                    message: "Department not found."
                });
            }

            res.json({
                message: "Department updated successfully."
            });

        } catch (error) {
            if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
                return res.status(409).json({
                    message: "This department name or code already exists."
                });
            }

            console.error("Update department error:", error);
            res.status(500).json({
                message: "Unable to update department."
            });
        }
    });


    // =====================================
    // DELETE DEPARTMENT
    // =====================================

    router.delete("/departments/:id", (req, res) => {
        try {
            const id = Number(req.params.id);

            if (!Number.isInteger(id) || id <= 0) {
                return res.status(400).json({
                    message: "Invalid department ID."
                });
            }

            const department = db.prepare(`
                SELECT id FROM departments WHERE id = ?
            `).get(id);

            if (!department) {
                return res.status(404).json({
                    message: "Department not found."
                });
            }

            const usage = db.prepare(`
                SELECT
                    (SELECT COUNT(*) FROM students WHERE department_id = ?) +
                    (SELECT COUNT(*) FROM faculty WHERE department_id = ?) +
                    (SELECT COUNT(*) FROM subjects WHERE department_id = ?)
                    AS total
            `).get(id, id, id).total;

            if (usage > 0) {
                return res.status(409).json({
                    message: "This department is in use. Reassign its students, faculty and subjects before deleting it."
                });
            }

            db.prepare(`
                DELETE FROM departments WHERE id = ?
            `).run(id);

            res.json({
                message: "Department deleted successfully."
            });

        } catch (error) {
            console.error("Delete department error:", error);
            res.status(500).json({
                message: "Unable to delete department."
            });
        }
    });

    // =====================================
    // GET ALL SUBJECTS
    // Search and filters
    // =====================================

    router.get("/subjects", (req, res) => {
        try {
            const search = (req.query.search || "").trim();
            const department = req.query.department || "";
            const semester = req.query.semester || "";

            const conditions = [];
            const params = [];

            if (search) {
                conditions.push(`
                    (
                        s.subject_name LIKE ?
                        OR s.subject_code LIKE ?
                    )
                `);

                const term = `%${search}%`;
                params.push(term, term);
            }

            if (department) {
                conditions.push("s.department_id = ?");
                params.push(Number(department));
            }

            if (semester) {
                conditions.push("s.semester = ?");
                params.push(Number(semester));
            }

            const whereClause = conditions.length
                ? `WHERE ${conditions.join(" AND ")}`
                : "";

            const subjects = db.prepare(`
                SELECT
                    s.id,
                    s.subject_code,
                    s.subject_name,
                    s.department_id,
                    s.semester,
                    d.department_name,
                    COUNT(DISTINCT ca.faculty_id) AS assigned_faculty_count
                FROM subjects s
                LEFT JOIN departments d ON d.id = s.department_id
                LEFT JOIN course_assignments ca ON ca.subject_id = s.id
                ${whereClause}
                GROUP BY s.id
                ORDER BY d.department_name, s.semester, s.subject_name
            `).all(...params);

            const departments = db.prepare(`
                SELECT id, department_name
                FROM departments
                ORDER BY department_name
            `).all();

            res.json({
                subjects,
                total: subjects.length,
                departments
            });

        } catch (error) {
            console.error("Subject listing error:", error);
            res.status(500).json({
                message: "Unable to retrieve subjects."
            });
        }
    });


    // =====================================
    // GET INDIVIDUAL SUBJECT
    // =====================================

    router.get("/subjects/:id", (req, res) => {
        try {
            const id = Number(req.params.id);

            if (!Number.isInteger(id) || id <= 0) {
                return res.status(400).json({
                    message: "Invalid subject ID."
                });
            }

            const subject = db.prepare(`
                SELECT
                    s.id,
                    s.subject_code,
                    s.subject_name,
                    s.department_id,
                    s.semester,
                    d.department_name
                FROM subjects s
                LEFT JOIN departments d ON d.id = s.department_id
                WHERE s.id = ?
            `).get(id);

            if (!subject) {
                return res.status(404).json({
                    message: "Subject not found."
                });
            }

            const assignments = db.prepare(`
                SELECT
                    ca.id,
                    ca.semester,
                    ca.academic_year,
                    f.id AS faculty_id,
                    f.full_name,
                    f.employee_id
                FROM course_assignments ca
                JOIN faculty f ON f.id = ca.faculty_id
                WHERE ca.subject_id = ?
                ORDER BY ca.academic_year DESC, ca.semester
            `).all(id);

            res.json({ subject, assignments });

        } catch (error) {
            console.error("Subject details error:", error);
            res.status(500).json({
                message: "Unable to retrieve subject details."
            });
        }
    });


    // =====================================
    // CREATE SUBJECT
    // =====================================

    router.post("/subjects", (req, res) => {
        try {
            const {
                subject_code,
                subject_name,
                department_id,
                semester
            } = req.body;

            if (
                !subject_code?.trim() ||
                !subject_name?.trim() ||
                !department_id ||
                !semester
            ) {
                return res.status(400).json({
                    message: "All subject details are required."
                });
            }

            if (
                !Number.isInteger(Number(semester)) ||
                Number(semester) < 1 ||
                Number(semester) > 8
            ) {
                return res.status(400).json({
                    message: "Semester must be between 1 and 8."
                });
            }

            const department = db.prepare(`
                SELECT id FROM departments WHERE id = ?
            `).get(Number(department_id));

            if (!department) {
                return res.status(400).json({
                    message: "Selected department does not exist."
                });
            }

            const result = db.prepare(`
                INSERT INTO subjects
                (subject_code, subject_name, department_id, semester)
                VALUES (?, ?, ?, ?)
            `).run(
                subject_code.trim().toUpperCase(),
                subject_name.trim(),
                Number(department_id),
                Number(semester)
            );

            res.status(201).json({
                message: "Subject created successfully.",
                subjectId: result.lastInsertRowid
            });

        } catch (error) {
            if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
                return res.status(409).json({
                    message: "This subject code already exists."
                });
            }

            console.error("Create subject error:", error);
            res.status(500).json({
                message: "Unable to create subject."
            });
        }
    });


    // =====================================
    // UPDATE SUBJECT
    // =====================================

    router.put("/subjects/:id", (req, res) => {
        try {
            const id = Number(req.params.id);

            const {
                subject_code,
                subject_name,
                department_id,
                semester
            } = req.body;

            if (!Number.isInteger(id) || id <= 0) {
                return res.status(400).json({
                    message: "Invalid subject ID."
                });
            }

            if (
                !subject_code?.trim() ||
                !subject_name?.trim() ||
                !department_id ||
                !semester
            ) {
                return res.status(400).json({
                    message: "All subject details are required."
                });
            }

            if (
                !Number.isInteger(Number(semester)) ||
                Number(semester) < 1 ||
                Number(semester) > 8
            ) {
                return res.status(400).json({
                    message: "Semester must be between 1 and 8."
                });
            }

            const department = db.prepare(`
                SELECT id FROM departments WHERE id = ?
            `).get(Number(department_id));

            if (!department) {
                return res.status(400).json({
                    message: "Selected department does not exist."
                });
            }

            const result = db.prepare(`
                UPDATE subjects
                SET subject_code = ?,
                    subject_name = ?,
                    department_id = ?,
                    semester = ?
                WHERE id = ?
            `).run(
                subject_code.trim().toUpperCase(),
                subject_name.trim(),
                Number(department_id),
                Number(semester),
                id
            );

            if (!result.changes) {
                return res.status(404).json({
                    message: "Subject not found."
                });
            }

            res.json({
                message: "Subject updated successfully."
            });

        } catch (error) {
            if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
                return res.status(409).json({
                    message: "This subject code already exists."
                });
            }

            console.error("Update subject error:", error);
            res.status(500).json({
                message: "Unable to update subject."
            });
        }
    });


    // =====================================
    // DELETE SUBJECT
    // =====================================

    router.delete("/subjects/:id", (req, res) => {
        try {
            const id = Number(req.params.id);

            if (!Number.isInteger(id) || id <= 0) {
                return res.status(400).json({
                    message: "Invalid subject ID."
                });
            }

            const subject = db.prepare(`
                SELECT id FROM subjects WHERE id = ?
            `).get(id);

            if (!subject) {
                return res.status(404).json({
                    message: "Subject not found."
                });
            }

            const usage = db.prepare(`
                SELECT
                    (SELECT COUNT(*) FROM course_assignments WHERE subject_id = ?) +
                    (SELECT COUNT(*) FROM feedback WHERE subject_id = ?)
                    AS total
            `).get(id, id).total;

            if (usage > 0) {
                return res.status(409).json({
                    message: "This subject has assignments or feedback. Remove those records before deleting it."
                });
            }

            db.prepare(`
                DELETE FROM subjects WHERE id = ?
            `).run(id);

            res.json({
                message: "Subject deleted successfully."
            });

        } catch (error) {
            console.error("Delete subject error:", error);
            res.status(500).json({
                message: "Unable to delete subject."
            });
        }
    });

    // =====================================
    // GET ALL COURSE ASSIGNMENTS
    // =====================================

    router.get("/assignments", (req, res) => {
        try {
            const department = req.query.department || "";
            const semester = req.query.semester || "";
            const academicYear = req.query.academic_year || "";

            const conditions = [];
            const params = [];

            if (department) {
                conditions.push("s.department_id = ?");
                params.push(Number(department));
            }

            if (semester) {
                conditions.push("ca.semester = ?");
                params.push(Number(semester));
            }

            if (academicYear) {
                conditions.push("ca.academic_year = ?");
                params.push(academicYear);
            }

            const whereClause = conditions.length
                ? `WHERE ${conditions.join(" AND ")}`
                : "";

            const assignments = db.prepare(`
                SELECT
                    ca.id,
                    ca.subject_id,
                    ca.faculty_id,
                    ca.semester,
                    ca.academic_year,
                    s.subject_code,
                    s.subject_name,
                    s.department_id,
                    d.department_name,
                    f.full_name AS faculty_name,
                    f.employee_id,
                    u.is_active AS faculty_active
                FROM course_assignments ca
                JOIN subjects s ON s.id = ca.subject_id
                JOIN departments d ON d.id = s.department_id
                JOIN faculty f ON f.id = ca.faculty_id
                JOIN users u ON u.id = f.user_id
                ${whereClause}
                ORDER BY ca.academic_year DESC,
                         ca.semester,
                         s.subject_name
            `).all(...params);

            const subjects = db.prepare(`
                SELECT
                    s.id,
                    s.subject_code,
                    s.subject_name,
                    s.department_id,
                    s.semester,
                    d.department_name
                FROM subjects s
                JOIN departments d ON d.id = s.department_id
                ORDER BY d.department_name, s.semester, s.subject_name
            `).all();

            const faculty = db.prepare(`
                SELECT
                    f.id,
                    f.full_name,
                    f.employee_id,
                    f.department_id,
                    d.department_name
                FROM faculty f
                JOIN users u ON u.id = f.user_id
                LEFT JOIN departments d ON d.id = f.department_id
                WHERE u.is_active = 1
                ORDER BY f.full_name
            `).all();

            const departments = db.prepare(`
                SELECT id, department_name
                FROM departments
                ORDER BY department_name
            `).all();

            res.json({
                assignments,
                total: assignments.length,
                subjects,
                faculty,
                departments
            });

        } catch (error) {
            console.error("Assignment listing error:", error);

            res.status(500).json({
                message: "Unable to retrieve course assignments."
            });
        }
    });


    // =====================================
    // CREATE COURSE ASSIGNMENT
    // =====================================

    router.post("/assignments", (req, res) => {
        try {
            const {
                subject_id,
                faculty_id,
                semester,
                academic_year
            } = req.body;

            if (
                !subject_id ||
                !faculty_id ||
                !semester ||
                !academic_year?.trim()
            ) {
                return res.status(400).json({
                    message: "Subject, faculty, semester and academic year are required."
                });
            }

            const subject = db.prepare(`
                SELECT id, department_id, semester
                FROM subjects
                WHERE id = ?
            `).get(Number(subject_id));

            if (!subject) {
                return res.status(404).json({
                    message: "Selected subject does not exist."
                });
            }

            const facultyMember = db.prepare(`
                SELECT f.id, f.department_id, u.is_active
                FROM faculty f
                JOIN users u ON u.id = f.user_id
                WHERE f.id = ?
            `).get(Number(faculty_id));

            if (!facultyMember) {
                return res.status(404).json({
                    message: "Selected faculty member does not exist."
                });
            }

            if (!facultyMember.is_active) {
                return res.status(400).json({
                    message: "Cannot assign an inactive faculty account."
                });
            }

            if (
                !Number.isInteger(Number(semester)) ||
                Number(semester) < 1 ||
                Number(semester) > 8
            ) {
                return res.status(400).json({
                    message: "Semester must be between 1 and 8."
                });
            }

            if (Number(semester) !== Number(subject.semester)) {
                return res.status(400).json({
                    message: "The assignment semester must match the subject semester."
                });
            }

            if (
                Number(facultyMember.department_id) !==
                Number(subject.department_id)
            ) {
                return res.status(400).json({
                    message: "Faculty member and subject must belong to the same department."
                });
            }

            const result = db.prepare(`
                INSERT INTO course_assignments
                (subject_id, faculty_id, semester, academic_year)
                VALUES (?, ?, ?, ?)
            `).run(
                Number(subject_id),
                Number(faculty_id),
                Number(semester),
                academic_year.trim()
            );

            res.status(201).json({
                message: "Faculty assigned to subject successfully.",
                assignmentId: result.lastInsertRowid
            });

        } catch (error) {
            if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
                return res.status(409).json({
                    message: "This faculty assignment already exists."
                });
            }

            console.error("Create assignment error:", error);

            res.status(500).json({
                message: "Unable to create course assignment."
            });
        }
    });


    // =====================================
    // UPDATE COURSE ASSIGNMENT
    // =====================================

    router.put("/assignments/:id", (req, res) => {
        try {
            const id = Number(req.params.id);

            const {
                subject_id,
                faculty_id,
                semester,
                academic_year
            } = req.body;

            if (!Number.isInteger(id) || id <= 0) {
                return res.status(400).json({
                    message: "Invalid assignment ID."
                });
            }

            if (
                !subject_id ||
                !faculty_id ||
                !semester ||
                !academic_year?.trim()
            ) {
                return res.status(400).json({
                    message: "All assignment details are required."
                });
            }

            const existing = db.prepare(`
                SELECT id FROM course_assignments WHERE id = ?
            `).get(id);

            if (!existing) {
                return res.status(404).json({
                    message: "Assignment not found."
                });
            }

            const subject = db.prepare(`
                SELECT id, department_id, semester
                FROM subjects WHERE id = ?
            `).get(Number(subject_id));

            const facultyMember = db.prepare(`
                SELECT f.id, f.department_id, u.is_active
                FROM faculty f
                JOIN users u ON u.id = f.user_id
                WHERE f.id = ?
            `).get(Number(faculty_id));

            if (!subject || !facultyMember) {
                return res.status(400).json({
                    message: "Please select a valid subject and faculty member."
                });
            }

            if (!facultyMember.is_active) {
                return res.status(400).json({
                    message: "Cannot assign an inactive faculty account."
                });
            }

            if (
                !Number.isInteger(Number(semester)) ||
                Number(semester) < 1 ||
                Number(semester) > 8
            ) {
                return res.status(400).json({
                    message: "Semester must be between 1 and 8."
                });
            }

            if (Number(semester) !== Number(subject.semester)) {
                return res.status(400).json({
                    message: "The assignment semester must match the subject semester."
                });
            }

            if (
                Number(facultyMember.department_id) !==
                Number(subject.department_id)
            ) {
                return res.status(400).json({
                    message: "Faculty member and subject must belong to the same department."
                });
            }

            db.prepare(`
                UPDATE course_assignments
                SET subject_id = ?,
                    faculty_id = ?,
                    semester = ?,
                    academic_year = ?
                WHERE id = ?
            `).run(
                Number(subject_id),
                Number(faculty_id),
                Number(semester),
                academic_year.trim(),
                id
            );

            res.json({
                message: "Course assignment updated successfully."
            });

        } catch (error) {
            if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
                return res.status(409).json({
                    message: "This faculty assignment already exists."
                });
            }

            console.error("Update assignment error:", error);

            res.status(500).json({
                message: "Unable to update course assignment."
            });
        }
    });


    // =====================================
    // DELETE COURSE ASSIGNMENT
    // =====================================

    router.delete("/assignments/:id", (req, res) => {
        try {
            const id = Number(req.params.id);

            if (!Number.isInteger(id) || id <= 0) {
                return res.status(400).json({
                    message: "Invalid assignment ID."
                });
            }

            const assignment = db.prepare(`
                SELECT id FROM course_assignments WHERE id = ?
            `).get(id);

            if (!assignment) {
                return res.status(404).json({
                    message: "Assignment not found."
                });
            }

            const linkedFeedback = db.prepare(`
    SELECT COUNT(*) AS count
    FROM feedback f
    JOIN course_assignments ca
        ON ca.subject_id = f.subject_id
       AND ca.faculty_id = f.faculty_id
       AND ca.semester = f.semester
       AND ca.academic_year = f.academic_year
    WHERE ca.id = ?
`).get(id).count;

            if (linkedFeedback > 0) {
                return res.status(409).json({
                    message: "This assignment has linked feedback and cannot be deleted."
                });
            }

            db.prepare(`
                DELETE FROM course_assignments WHERE id = ?
            `).run(id);

            res.json({
                message: "Course assignment removed successfully."
            });

        } catch (error) {
            console.error("Delete assignment error:", error);

            res.status(500).json({
                message: "Unable to remove course assignment."
            });
        }
    });

    // =====================================
    // FEEDBACK FORM FIELD TABLE
    // =====================================

    db.exec(`
        CREATE TABLE IF NOT EXISTS feedback_form_fields (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            label TEXT NOT NULL,
            field_key TEXT NOT NULL UNIQUE,
            field_type TEXT NOT NULL DEFAULT 'rating',
            is_required INTEGER NOT NULL DEFAULT 1,
            is_active INTEGER NOT NULL DEFAULT 1,
            display_order INTEGER NOT NULL DEFAULT 0,
            options_json TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
    `);


    // =====================================
    // GET ALL FEEDBACK PERIODS
    // =====================================

    router.get("/feedback-periods", (req, res) => {
        try {
            const periods = db.prepare(`
                SELECT *
                FROM feedback_periods
                ORDER BY start_date DESC
            `).all();

            res.json({ periods });

        } catch (error) {
            console.error("Feedback periods error:", error);
            res.status(500).json({
                message: "Unable to retrieve feedback periods."
            });
        }
    });


    // =====================================
    // CREATE FEEDBACK PERIOD
    // =====================================

    router.post("/feedback-periods", (req, res) => {
        try {
            const { title, start_date, end_date } = req.body;

            if (!title?.trim() || !start_date || !end_date) {
                return res.status(400).json({
                    message: "Title, start date and end date are required."
                });
            }

            const validDate = value => {
                if (typeof value !== "string" ||
                    !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
                    return false;
                }

                const date = new Date(`${value}T00:00:00.000Z`);

                return !Number.isNaN(date.getTime()) &&
                    date.toISOString().slice(0, 10) === value;
            };

            if (!validDate(start_date) || !validDate(end_date)) {
                return res.status(400).json({
                    message: "Please provide valid dates in YYYY-MM-DD format."
                });
            }

            if (end_date < start_date) {
                return res.status(400).json({
                    message: "End date cannot be earlier than the start date."
                });
            }

            const result = db.prepare(`
                INSERT INTO feedback_periods
                (title, start_date, end_date, is_active)
                VALUES (?, ?, ?, 0)
            `).run(title.trim(), start_date, end_date);

            res.status(201).json({
                message: "Feedback period created successfully.",
                periodId: result.lastInsertRowid
            });

        } catch (error) {
            console.error("Create feedback period error:", error);
            res.status(500).json({
                message: "Unable to create feedback period."
            });
        }
    });


    // =====================================
    // UPDATE FEEDBACK PERIOD
    // =====================================

    router.put("/feedback-periods/:id", (req, res) => {
        try {
            const id = Number(req.params.id);
            const { title, start_date, end_date } = req.body;

            if (!Number.isInteger(id) || id <= 0) {
                return res.status(400).json({
                    message: "Invalid feedback period ID."
                });
            }

            if (!title?.trim() || !start_date || !end_date) {
                return res.status(400).json({
                    message: "All feedback period details are required."
                });
            }

            const validDate = value => {
                if (typeof value !== "string" ||
                    !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
                    return false;
                }

                const date = new Date(`${value}T00:00:00.000Z`);

                return !Number.isNaN(date.getTime()) &&
                    date.toISOString().slice(0, 10) === value;
            };

            if (!validDate(start_date) || !validDate(end_date)) {
                return res.status(400).json({
                    message: "Please provide valid dates in YYYY-MM-DD format."
                });
            }

            if (end_date < start_date) {
                return res.status(400).json({
                    message: "End date cannot be earlier than the start date."
                });
            }

            const result = db.prepare(`
                UPDATE feedback_periods
                SET title = ?, start_date = ?, end_date = ?
                WHERE id = ?
            `).run(title.trim(), start_date, end_date, id);

            if (!result.changes) {
                return res.status(404).json({
                    message: "Feedback period not found."
                });
            }

            res.json({
                message: "Feedback period updated successfully."
            });

        } catch (error) {
            console.error("Update feedback period error:", error);
            res.status(500).json({
                message: "Unable to update feedback period."
            });
        }
    });


    // =====================================
    // ACTIVATE FEEDBACK PERIOD
    // Only one period can be active
    // =====================================

    router.patch("/feedback-periods/:id/activate", (req, res) => {
        try {
            const id = Number(req.params.id);

            if (!Number.isInteger(id) || id <= 0) {
                return res.status(400).json({
                    message: "Invalid feedback period ID."
                });
            }

            const period = db.prepare(`
                SELECT * FROM feedback_periods WHERE id = ?
            `).get(id);

            if (!period) {
                return res.status(404).json({
                    message: "Feedback period not found."
                });
            }

            const today = new Date().toISOString().slice(0, 10);

            if (today < period.start_date || today > period.end_date) {
                return res.status(400).json({
                    message: "This feedback period is outside its scheduled dates."
                });
            }

            const activatePeriod = db.transaction(() => {
                db.prepare(`
                    UPDATE feedback_periods SET is_active = 0
                `).run();

                db.prepare(`
                    UPDATE feedback_periods
                    SET is_active = 1
                    WHERE id = ?
                `).run(id);
            });

            activatePeriod();

            res.json({
                message: "Feedback period activated successfully."
            });

        } catch (error) {
            console.error("Activate feedback period error:", error);
            res.status(500).json({
                message: "Unable to activate feedback period."
            });
        }
    });


    // =====================================
    // DEACTIVATE FEEDBACK PERIOD
    // =====================================

    router.patch("/feedback-periods/:id/deactivate", (req, res) => {
        try {
            const id = Number(req.params.id);

            const result = db.prepare(`
                UPDATE feedback_periods
                SET is_active = 0
                WHERE id = ?
            `).run(id);

            if (!result.changes) {
                return res.status(404).json({
                    message: "Feedback period not found."
                });
            }

            res.json({
                message: "Feedback period deactivated successfully."
            });

        } catch (error) {
            console.error("Deactivate feedback period error:", error);
            res.status(500).json({
                message: "Unable to deactivate feedback period."
            });
        }
    });


    // =====================================
    // DELETE FEEDBACK PERIOD
    // =====================================

    router.delete("/feedback-periods/:id", (req, res) => {
        try {
            const id = Number(req.params.id);

            const period = db.prepare(`
                SELECT id FROM feedback_periods WHERE id = ?
            `).get(id);

            if (!period) {
                return res.status(404).json({
                    message: "Feedback period not found."
                });
            }

            const feedbackCount = db.prepare(`
                SELECT COUNT(*) AS count
                FROM feedback
                WHERE period_id = ?
            `).get(id).count;

            if (feedbackCount > 0) {
                return res.status(409).json({
                    message: "This period contains feedback submissions and cannot be deleted."
                });
            }

            db.prepare(`
                DELETE FROM feedback_periods WHERE id = ?
            `).run(id);

            res.json({
                message: "Feedback period deleted successfully."
            });

        } catch (error) {
            console.error("Delete feedback period error:", error);
            res.status(500).json({
                message: "Unable to delete feedback period."
            });
        }
    });

    // =====================================
    // GET FEEDBACK FORM FIELDS
    // =====================================

    router.get("/form-fields", (req, res) => {
        try {
            const fields = db.prepare(`
                SELECT *
                FROM feedback_form_fields
                ORDER BY display_order, id
            `).all().map(field => ({
                ...field,
                options: field.options_json
                    ? JSON.parse(field.options_json)
                    : []
            }));

            res.json({ fields });

        } catch (error) {
            console.error("Form fields error:", error);
            res.status(500).json({
                message: "Unable to retrieve feedback form fields."
            });
        }
    });


    // =====================================
    // CREATE FEEDBACK FORM FIELD
    // =====================================

    router.post("/form-fields", (req, res) => {
        try {
            const {
                label,
                field_key,
                field_type,
                is_required,
                options,
                display_order
            } = req.body;

            const allowedTypes = [
                "rating",
                "text",
                "textarea",
                "select"
            ];

            if (!label?.trim() || !field_key?.trim()) {
                return res.status(400).json({
                    message: "Field label and key are required."
                });
            }

            if (!/^[a-z][a-z0-9_]*$/.test(field_key)) {
                return res.status(400).json({
                    message: "Field key must use lowercase letters, numbers and underscores, starting with a letter."
                });
            }

            const type = field_type || "rating";

            if (!allowedTypes.includes(type)) {
                return res.status(400).json({
                    message: "Invalid feedback field type."
                });
            }

            if (
                type === "select" &&
                (!Array.isArray(options) || options.length === 0)
            ) {
                return res.status(400).json({
                    message: "Select fields require at least one option."
                });
            }

            const result = db.prepare(`
                INSERT INTO feedback_form_fields
                (
                    label,
                    field_key,
                    field_type,
                    is_required,
                    display_order,
                    options_json
                )
                VALUES (?, ?, ?, ?, ?, ?)
            `).run(
                label.trim(),
                field_key.trim(),
                type,
                is_required === false ? 0 : 1,
                Number(display_order) || 0,
                options ? JSON.stringify(options) : null
            );

            res.status(201).json({
                message: "Feedback field created successfully.",
                fieldId: result.lastInsertRowid
            });

        } catch (error) {
            if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
                return res.status(409).json({
                    message: "This field key already exists."
                });
            }

            console.error("Create form field error:", error);
            res.status(500).json({
                message: "Unable to create feedback field."
            });
        }
    });


    // =====================================
    // UPDATE FEEDBACK FORM FIELD
    // =====================================

    
// =====================================
// UPDATE FEEDBACK FORM FIELD
// =====================================

router.put("/form-fields/:id", (req, res) => {
    try {
        const id = Number(req.params.id);

        const {
            label,
            field_key,
            field_type,
            is_required,
            options,
            display_order
        } = req.body;

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                message: "Invalid field ID."
            });
        }

        if (!label?.trim() || !field_key?.trim()) {
            return res.status(400).json({
                message: "Field label and key are required."
            });
        }

        if (!/^[a-z][a-z0-9_]*$/.test(field_key)) {
            return res.status(400).json({
                message: "Invalid field key."
            });
        }

        const allowedTypes = ["rating", "text", "textarea", "select"];
        const type = field_type || "rating";

        if (!allowedTypes.includes(type)) {
            return res.status(400).json({
                message: "Invalid feedback field type."
            });
        }

        let cleanOptions = [];

        if (type === "select") {
            if (!Array.isArray(options) || options.length === 0) {
                return res.status(400).json({
                    message: "Select fields require at least one option."
                });
            }

            cleanOptions = options.map(option =>
                typeof option === "string" ? option.trim() : ""
            );

            if (
                cleanOptions.some(option => !option) ||
                new Set(cleanOptions).size !== cleanOptions.length
            ) {
                return res.status(400).json({
                    message: "Options must be non-empty and unique."
                });
            }
        }

        const existingField = db.prepare(`
            SELECT *
            FROM feedback_form_fields
            WHERE id = ?
        `).get(id);

        if (!existingField) {
            return res.status(404).json({
                message: "Feedback field not found."
            });
        }

        const answerCount = db.prepare(`
            SELECT COUNT(*) AS count
            FROM feedback_custom_answers
            WHERE field_id = ?
        `).get(id).count;

        const oldOptions = existingField.options_json
            ? JSON.parse(existingField.options_json)
            : [];

        const optionsChanged =
            JSON.stringify(oldOptions) !== JSON.stringify(cleanOptions);

        if (
            answerCount > 0 &&
            (
                existingField.field_key !== field_key.trim() ||
                existingField.field_type !== type ||
                optionsChanged
            )
        ) {
            return res.status(409).json({
                message:
                    "This field already has student responses. Its key, type and options cannot be changed. Create a new field instead."
            });
        }

        db.prepare(`
            UPDATE feedback_form_fields
            SET label = ?,
                field_key = ?,
                field_type = ?,
                is_required = ?,
                display_order = ?,
                options_json = ?
            WHERE id = ?
        `).run(
            label.trim(),
            field_key.trim(),
            type,
            is_required === false ? 0 : 1,
            Number(display_order) || 0,
            type === "select" ? JSON.stringify(cleanOptions) : null,
            id
        );

        res.json({
            message: "Feedback field updated successfully."
        });

    } catch (error) {
        if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
            return res.status(409).json({
                message: "This field key is already in use."
            });
        }

        console.error("Update form field error:", error);

        res.status(500).json({
            message: "Unable to update feedback field."
        });
    }
});



    // =====================================
    // TOGGLE FEEDBACK FIELD VISIBILITY
    // =====================================

    router.patch("/form-fields/:id/status", (req, res) => {
        try {
            const id = Number(req.params.id);
            const { is_active } = req.body;

            if (typeof is_active !== "boolean") {
                return res.status(400).json({
                    message: "A valid field status is required."
                });
            }

            const result = db.prepare(`
                UPDATE feedback_form_fields
                SET is_active = ?
                WHERE id = ?
            `).run(is_active ? 1 : 0, id);

            if (!result.changes) {
                return res.status(404).json({
                    message: "Feedback field not found."
                });
            }

            res.json({
                message: "Feedback field status updated successfully."
            });

        } catch (error) {
            console.error("Form field status error:", error);
            res.status(500).json({
                message: "Unable to update feedback field status."
            });
        }
    });


    // =====================================
    // DELETE FEEDBACK FORM FIELD
    // =====================================

    
// =====================================
// DELETE FEEDBACK FORM FIELD
// =====================================

router.delete("/form-fields/:id", (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                message: "Invalid field ID."
            });
        }

        const field = db.prepare(`
            SELECT id
            FROM feedback_form_fields
            WHERE id = ?
        `).get(id);

        if (!field) {
            return res.status(404).json({
                message: "Feedback field not found."
            });
        }

        const answerCount = db.prepare(`
            SELECT COUNT(*) AS count
            FROM feedback_custom_answers
            WHERE field_id = ?
        `).get(id).count;

        if (answerCount > 0) {
            return res.status(409).json({
                message:
                    "Students have already answered this field. Deactivate it instead of deleting it to preserve historical feedback."
            });
        }

        db.prepare(`
            DELETE FROM feedback_form_fields
            WHERE id = ?
        `).run(id);

        res.json({
            message: "Feedback field deleted successfully."
        });

    } catch (error) {
        console.error("Delete form field error:", error);

        res.status(500).json({
            message: "Unable to delete feedback field."
        });
    }
});



    // =====================================
    // COMPLETE ADMIN ANALYTICS
    // =====================================

    router.get("/analytics", (req, res) => {
        try {
            const { whereClause, params } =
                getAnalyticsFilters(req.query);

            const summary = db.prepare(`
                SELECT
                    COUNT(*) AS total_feedback,
                    ROUND(AVG(
                        COALESCE(fb.overall_rating, fb.rating)
                    ), 2) AS average_rating,
                    COUNT(DISTINCT fb.student_id) AS participating_students,
                    COUNT(DISTINCT fb.faculty_id) AS faculty_count
                FROM feedback fb
                LEFT JOIN subjects s ON s.id = fb.subject_id
                WHERE ${whereClause}
            `).get(...params);

            let studentConditions = [];
            let studentParams = [];

            if (req.query.department && req.query.department !== "all") {
                const departmentId = Number(req.query.department);
                if (Number.isInteger(departmentId) && departmentId > 0) {
                    studentConditions.push("department_id = ?");
                    studentParams.push(departmentId);
                }
            }

            if (req.query.semester && req.query.semester !== "all") {
                const semester = Number(req.query.semester);
                if (Number.isInteger(semester) && semester >= 1 && semester <= 8) {
                    studentConditions.push("semester = ?");
                    studentParams.push(semester);
                }
            }

            const studentWhere = studentConditions.length
                ? `WHERE ${studentConditions.join(" AND ")}`
                : "";

            const totalStudents = db.prepare(`
                SELECT COUNT(*) AS count
                FROM students
                ${studentWhere}
            `).get(...studentParams).count;

            const participationRate = totalStudents > 0
                ? Math.round(
                    (summary.participating_students / totalStudents) * 100
                )
                : 0;

            const ratingDistribution = db.prepare(`
                SELECT
                    COALESCE(fb.overall_rating, fb.rating) AS rating,
                    COUNT(*) AS count
                FROM feedback fb
                LEFT JOIN subjects s ON s.id = fb.subject_id
                WHERE ${whereClause}
                GROUP BY COALESCE(fb.overall_rating, fb.rating)
                ORDER BY rating
            `).all(...params);

            const feedbackTrend = db.prepare(`
                SELECT
                    strftime('%Y-%m', fb.created_at) AS month,
                    COUNT(*) AS count,
                    ROUND(AVG(
                        COALESCE(fb.overall_rating, fb.rating)
                    ), 2) AS average_rating
                FROM feedback fb
                LEFT JOIN subjects s ON s.id = fb.subject_id
                WHERE ${whereClause}
                GROUP BY strftime('%Y-%m', fb.created_at)
                ORDER BY month
            `).all(...params);



const departmentStudentSemesterCondition =
    req.query.semester && req.query.semester !== "all" &&
    Number.isInteger(Number(req.query.semester)) &&
    Number(req.query.semester) >= 1 && Number(req.query.semester) <= 8
        ? `AND st.semester = ${Number(req.query.semester)}`
        : "";

const departmentPerformance = db.prepare(`
    SELECT
        d.id AS department_id,
        d.department_name,
        (
            SELECT COUNT(*)
            FROM students st
            WHERE st.department_id = d.id
              ${departmentStudentSemesterCondition}
        ) AS student_count,
        COUNT(fb.id) AS feedback_count,
        COUNT(DISTINCT fb.student_id) AS participating_students,
        CASE
            WHEN (
                SELECT COUNT(*)
                FROM students st
                WHERE st.department_id = d.id
              ${departmentStudentSemesterCondition}
            ) = 0 THEN 0
            ELSE ROUND(
                COUNT(DISTINCT fb.student_id) * 100.0 /
                (
                    SELECT COUNT(*)
                    FROM students st
                    WHERE st.department_id = d.id
              ${departmentStudentSemesterCondition}
                ),
                1
            )
        END AS participation_rate,
        ROUND(
            AVG(COALESCE(fb.overall_rating, fb.rating)),
            2
        ) AS average_rating
    FROM departments d
    LEFT JOIN subjects s
        ON s.department_id = d.id
    LEFT JOIN feedback fb
        ON fb.subject_id = s.id
        AND fb.student_id IS NOT NULL
        ${req.query.academic_year && req.query.academic_year !== "all"
            ? "AND fb.academic_year = ?"
            : ""}
        ${req.query.semester && req.query.semester !== "all"
            ? "AND fb.semester = ?"
            : ""}
    ${req.query.department && req.query.department !== "all"
        ? "WHERE d.id = ?"
        : ""}
    GROUP BY d.id, d.department_name
    ORDER BY average_rating DESC
`).all(
    ...(req.query.academic_year && req.query.academic_year !== "all"
        ? [req.query.academic_year]
        : []),
    ...(req.query.semester && req.query.semester !== "all"
        ? [Number(req.query.semester)]
        : []),
    ...(req.query.department && req.query.department !== "all"
        ? [Number(req.query.department)]
        : [])
);


const criteriaPerformance = db.prepare(`
                SELECT
                    ROUND(AVG(teaching_clarity), 2) AS teaching_clarity,
                    ROUND(AVG(syllabus_coverage), 2) AS syllabus_coverage,
                    ROUND(AVG(punctuality), 2) AS punctuality,
                    ROUND(AVG(doubt_resolution), 2) AS doubt_resolution
                FROM feedback fb
                LEFT JOIN subjects s ON s.id = fb.subject_id
                WHERE ${whereClause}
            `).get(...params);

// Faculty performance
const facultyPerformance = db.prepare(`
    SELECT
        f.id AS faculty_id,
        f.user_id,
        f.full_name AS faculty_name,
        f.employee_id,
        f.department_id,
        d.department_name,
        COUNT(DISTINCT fb.subject_id) AS subject_count,
        COUNT(fb.id) AS feedback_count,
        ROUND(
            AVG(COALESCE(fb.overall_rating, fb.rating)),
            2
        ) AS average_rating,
        CASE
            WHEN COUNT(fb.id) = 0 THEN 0
            ELSE ROUND(
                SUM(
                    CASE
                        WHEN COALESCE(fb.overall_rating, fb.rating) >= 4
                        THEN 1 ELSE 0
                    END
                ) * 100.0 / COUNT(fb.id),
                1
            )
        END AS positive_rate
    FROM faculty f
    JOIN departments d
        ON d.id = f.department_id
    LEFT JOIN feedback fb
        ON fb.faculty_id = f.user_id
        AND fb.student_id IS NOT NULL
        ${req.query.academic_year && req.query.academic_year !== "all"
            ? "AND fb.academic_year = ?"
            : ""}
        ${req.query.semester && req.query.semester !== "all"
            ? "AND fb.semester = ?"
            : ""}
    ${req.query.department && req.query.department !== "all"
        ? "WHERE f.department_id = ?"
        : ""}
    GROUP BY
        f.id,
        f.user_id,
        f.full_name,
        f.employee_id,
        f.department_id,
        d.department_name
    ORDER BY average_rating DESC
`).all(
    ...(req.query.academic_year && req.query.academic_year !== "all"
        ? [req.query.academic_year]
        : []),
    ...(req.query.semester && req.query.semester !== "all"
        ? [Number(req.query.semester)]
        : []),
    ...(req.query.department && req.query.department !== "all"
        ? [Number(req.query.department)]
        : [])
);

const departments = db.prepare(`
    SELECT
        id,
        department_name
    FROM departments
    ORDER BY department_name ASC
`).all();

const academicYears = db.prepare(`
    SELECT DISTINCT academic_year
    FROM feedback
    WHERE academic_year IS NOT NULL
      AND TRIM(academic_year) <> ''
    ORDER BY academic_year DESC
`).all().map(row => row.academic_year);

            res.json({
                summary: {
                    totalFeedback: summary.total_feedback || 0,
                    averageRating: summary.average_rating || 0,
                    participatingStudents:
                        summary.participating_students || 0,
                    totalStudents,
                    participationRate,
                    facultyCount: summary.faculty_count || 0
                },
                ratingDistribution,
                feedbackTrend,
                departmentPerformance,
                criteriaPerformance,
                facultyPerformance,
                departments,
                academicYears
            });

        } catch (error) {
            console.error("Admin analytics error:", error);

            res.status(500).json({
                message: "Unable to generate analytics."
            });
        }
    });


    // =====================================
    // EXPORT ANALYTICS AS CSV
    // =====================================

    router.get("/analytics/export.csv", (req, res) => {
        try {
            const { whereClause, params } =
                getAnalyticsFilters(req.query);

            const records = db.prepare(`
                SELECT
                    s.subject_code,
                    s.subject_name,
                    d.department_name,
                    fb.semester,
                    fb.academic_year,
                    COALESCE(fb.overall_rating, fb.rating) AS rating,
                    fb.teaching_clarity,
                    fb.syllabus_coverage,
                    fb.punctuality,
                    fb.doubt_resolution,
                    fb.created_at
                FROM feedback fb
                LEFT JOIN subjects s ON s.id = fb.subject_id
                LEFT JOIN departments d ON d.id = s.department_id
                WHERE ${whereClause}
                ORDER BY fb.created_at DESC
            `).all(...params);

            const columns = [
                "Subject Code",
                "Subject Name",
                "Department",
                "Semester",
                "Academic Year",
                "Overall Rating",
                "Teaching Clarity",
                "Syllabus Coverage",
                "Punctuality",
                "Doubt Resolution",
                "Submitted At"
            ];

            const escapeCSV = value => {
                if (value === null || value === undefined) {
                    return "";
                }

                const text = String(value);
                return `"${text.replace(/"/g, '""')}"`;
            };

            const rows = records.map(record => [
                record.subject_code,
                record.subject_name,
                record.department_name,
                record.semester,
                record.academic_year,
                record.rating,
                record.teaching_clarity,
                record.syllabus_coverage,
                record.punctuality,
                record.doubt_resolution,
                record.created_at
            ]);

            const csv = [
                columns.map(escapeCSV).join(","),
                ...rows.map(row => row.map(escapeCSV).join(","))
            ].join("\n");

            res.setHeader("Content-Type", "text/csv; charset=utf-8");
            res.setHeader(
                "Content-Disposition",
                'attachment; filename="feedback-analytics.csv"'
            );

            res.send("\uFEFF" + csv);

        } catch (error) {
            console.error("Analytics CSV export error:", error);

            res.status(500).json({
                message: "Unable to export analytics."
            });
        }
    });

    // =====================================
    // EXPORT ANALYTICS AS EXCEL
    // =====================================

    router.get("/analytics/export.xlsx", async (req, res) => {
        try {
            const { whereClause, params } =
                getAnalyticsFilters(req.query);

            const records = db.prepare(`
                SELECT
                    s.subject_code,
                    s.subject_name,
                    d.department_name,
                    fb.semester,
                    fb.academic_year,
                    COALESCE(fb.overall_rating, fb.rating) AS rating,
                    fb.teaching_clarity,
                    fb.syllabus_coverage,
                    fb.punctuality,
                    fb.doubt_resolution,
                    fb.created_at
                FROM feedback fb
                LEFT JOIN subjects s ON s.id = fb.subject_id
                LEFT JOIN departments d ON d.id = s.department_id
                WHERE ${whereClause}
                ORDER BY fb.created_at DESC
            `).all(...params);

            const workbook = new ExcelJS.Workbook();
            workbook.creator = "Feedback Studio";
            workbook.created = new Date();

            const sheet = workbook.addWorksheet("Feedback Analytics");

            sheet.columns = [
                { header: "Subject Code", key: "subject_code", width: 17 },
                { header: "Subject Name", key: "subject_name", width: 28 },
                { header: "Department", key: "department_name", width: 24 },
                { header: "Semester", key: "semester", width: 12 },
                { header: "Academic Year", key: "academic_year", width: 17 },
                { header: "Overall Rating", key: "rating", width: 16 },
                { header: "Teaching Clarity", key: "teaching_clarity", width: 18 },
                { header: "Syllabus Coverage", key: "syllabus_coverage", width: 19 },
                { header: "Punctuality", key: "punctuality", width: 15 },
                { header: "Doubt Resolution", key: "doubt_resolution", width: 19 },
                { header: "Submitted At", key: "created_at", width: 23 }
            ];

            sheet.addRows(records);

            const header = sheet.getRow(1);
            header.height = 30;

            header.eachCell(cell => {
                cell.font = {
                    bold: true,
                    color: { argb: "FFFFFFFF" },
                    size: 11
                };

                cell.fill = {
                    type: "pattern",
                    pattern: "solid",
                    fgColor: { argb: "FF874F70" }
                };

                cell.alignment = {
                    vertical: "middle",
                    horizontal: "center",
                    wrapText: true
                };
            });

            sheet.eachRow((row, rowNumber) => {
                if (rowNumber > 1) {
                    row.height = 23;

                    row.eachCell(cell => {
                        cell.alignment = {
                            vertical: "middle",
                            wrapText: true
                        };

                        cell.border = {
                            bottom: {
                                style: "thin",
                                color: { argb: "FFEADDE6" }
                            }
                        };
                    });

                    if (rowNumber % 2 === 0) {
                        row.eachCell(cell => {
                            cell.fill = {
                                type: "pattern",
                                pattern: "solid",
                                fgColor: { argb: "FFFFF7FB" }
                            };
                        });
                    }
                }
            });

            sheet.views = [
                { state: "frozen", ySplit: 1 }
            ];

            sheet.autoFilter = {
                from: "A1",
                to: "K1"
            };

            const buffer = await workbook.xlsx.writeBuffer();

            res.setHeader(
                "Content-Type",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            );

            res.setHeader(
                "Content-Disposition",
                'attachment; filename="feedback-analytics.xlsx"'
            );

            res.send(Buffer.from(buffer));

        } catch (error) {
            console.error("Analytics Excel export error:", error);

            res.status(500).json({
                message: "Unable to export Excel report."
            });
        }
    });


    // =====================================
    // EXPORT ANALYTICS AS PDF
    // =====================================

    router.get("/analytics/export.pdf", (req, res) => {
        try {
            const { whereClause, params } =
                getAnalyticsFilters(req.query);

            const records = db.prepare(`
                SELECT
                    s.subject_code,
                    s.subject_name,
                    d.department_name,
                    fb.semester,
                    fb.academic_year,
                    COALESCE(fb.overall_rating, fb.rating) AS rating,
                    fb.teaching_clarity,
                    fb.syllabus_coverage,
                    fb.punctuality,
                    fb.doubt_resolution,
                    fb.created_at
                FROM feedback fb
                LEFT JOIN subjects s ON s.id = fb.subject_id
                LEFT JOIN departments d ON d.id = s.department_id
                WHERE ${whereClause}
                ORDER BY fb.created_at DESC
            `).all(...params);

            const doc = new PDFDocument({
                size: "A4",
                margin: 45,
                bufferPages: false,
                info: {
                    Title: "Feedback Studio - Analytics Report",
                    Author: "Feedback Studio"
                }
            });

            res.setHeader("Content-Type", "application/pdf");

            res.setHeader(
                "Content-Disposition",
                'attachment; filename="feedback-analytics.pdf"'
            );

            doc.pipe(res);

            // Report heading
            doc.fillColor("#68465e")
                .fontSize(24)
                .font("Helvetica-Bold")
                .text("Feedback Studio", { align: "center" });

            doc.moveDown(0.3);

            doc.fillColor("#a47791")
                .fontSize(16)
                .text("Academic Feedback Analytics Report", {
                    align: "center"
                });

            doc.moveDown(0.5);

            doc.fillColor("#777777")
                .fontSize(9)
                .font("Helvetica")
                .text(`Generated: ${new Date().toLocaleString("en-IN")}`, {
                    align: "center"
                });

            doc.moveDown();

            doc.strokeColor("#e9bdcd")
                .lineWidth(1)
                .moveTo(45, doc.y)
                .lineTo(550, doc.y)
                .stroke();

            doc.moveDown();

            doc.fillColor("#68465e")
                .font("Helvetica-Bold")
                .fontSize(12)
                .text(`Total Feedback Records: ${records.length}`);

            doc.moveDown();

            if (!records.length) {
                doc.font("Helvetica")
                    .fontSize(11)
                    .fillColor("#777777")
                    .text("No feedback records found for the selected filters.");
            }

            records.forEach((record, index) => {
                if (doc.y > 675) {
                    doc.addPage();
                }

                doc.fillColor("#874f70")
                    .font("Helvetica-Bold")
                    .fontSize(11)
                    .text(`Feedback Record ${index + 1}`);

                doc.moveDown(0.3);

                const details = [
                    ["Subject Code", record.subject_code],
                    ["Subject", record.subject_name],
                    ["Department", record.department_name],
                    ["Semester", record.semester],
                    ["Academic Year", record.academic_year],
                    ["Overall Rating", record.rating],
                    ["Teaching Clarity", record.teaching_clarity],
                    ["Syllabus Coverage", record.syllabus_coverage],
                    ["Punctuality", record.punctuality],
                    ["Doubt Resolution", record.doubt_resolution],
                    ["Submitted At", record.created_at]
                ];

                details.forEach(([label, value]) => {
                    doc.fillColor("#51384c")
                        .font("Helvetica-Bold")
                        .fontSize(9)
                        .text(`${label}: `, {
                            continued: true
                        });

                    doc.fillColor("#666666")
                        .font("Helvetica")
                        .text(
                            value === null || value === undefined
                                ? "—"
                                : String(value)
                        );
                });

                doc.moveDown(0.5);

                doc.strokeColor("#eadde6")
                    .lineWidth(0.6)
                    .moveTo(45, doc.y)
                    .lineTo(550, doc.y)
                    .stroke();

                doc.moveDown();
            });

            doc.end();

        } catch (error) {
            console.error("Analytics PDF export error:", error);

            if (!res.headersSent) {
                res.status(500).json({
                    message: "Unable to export PDF report."
                });
            }
        }
    });

    return router;
};
