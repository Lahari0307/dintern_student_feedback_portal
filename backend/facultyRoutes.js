
const express = require("express");

module.exports = function createFacultyRouter(
    db,
    authenticateToken,
    authorizeRole
) {
    const router = express.Router();

    router.use(authenticateToken);
    router.use(authorizeRole("faculty"));

    // =====================================
    // GET FACULTY PROFILE
    // =====================================

    function getFacultyProfile(userId) {
        return db.prepare(`
            SELECT
                f.id,
                f.user_id,
                f.full_name,
                f.employee_id,
                f.designation,
                f.department_id,
                d.department_name
            FROM faculty f
            LEFT JOIN departments d ON d.id = f.department_id
            WHERE f.user_id = ?
        `).get(userId);
    }


    // =====================================
    // FACULTY DASHBOARD
    // =====================================

    router.get("/dashboard", (req, res) => {
        try {
            const faculty = getFacultyProfile(req.user.id);

            if (!faculty) {
                return res.status(404).json({
                    message: "Faculty profile not found."
                });
            }

            const stats = db.prepare(`
                SELECT
                    COUNT(*) AS response_count,
                    ROUND(AVG(
                        COALESCE(overall_rating, rating)
                    ), 2) AS average_rating,
                    ROUND(AVG(teaching_clarity), 2) AS clarity,
                    ROUND(AVG(syllabus_coverage), 2) AS syllabus,
                    ROUND(AVG(punctuality), 2) AS punctuality,
                    ROUND(AVG(doubt_resolution), 2) AS doubt_resolution
                FROM feedback
                WHERE faculty_id = ?
                  AND student_id IS NOT NULL
            `).get(faculty.user_id);

            const subjects = db.prepare(`
                SELECT
                    s.id,
                    s.subject_code,
                    s.subject_name,
                    ca.semester,
                    ca.academic_year,
                    COUNT(fb.id) AS feedback_count,
                    ROUND(AVG(
                        COALESCE(fb.overall_rating, fb.rating)
                    ), 2) AS average_rating
                FROM course_assignments ca
                JOIN subjects s ON s.id = ca.subject_id
                LEFT JOIN feedback fb
                    ON fb.subject_id = s.id
                    AND fb.faculty_id = ?
                    AND fb.semester = ca.semester
                    AND fb.academic_year = ca.academic_year
                    AND fb.student_id IS NOT NULL
                WHERE ca.faculty_id = ?
                GROUP BY ca.id
                ORDER BY ca.academic_year DESC, ca.semester
            `).all(faculty.user_id, faculty.id);

            const recentFeedback = db.prepare(`
                SELECT
                    fb.id,
                    s.subject_name,
                    fb.semester,
                    COALESCE(fb.overall_rating, fb.rating) AS rating,
                    fb.positive_feedback,
                    fb.improvement_feedback,
                    fb.additional_comments,
                    fb.created_at
                FROM feedback fb
                LEFT JOIN subjects s ON s.id = fb.subject_id
                WHERE fb.faculty_id = ?
                  AND fb.student_id IS NOT NULL
                ORDER BY fb.created_at DESC
                LIMIT 6
            `).all(faculty.user_id).map(item => ({
                id: item.id,
                subject: item.subject_name || "Subject",
                semester: item.semester,
                rating: item.rating,
                positiveFeedback: item.positive_feedback || "",
                improvementFeedback: item.improvement_feedback || "",
                additionalComments: item.additional_comments || "",
                createdAt: item.created_at
            }));

            const departmentAverage = db.prepare(`
                SELECT ROUND(AVG(
                    COALESCE(fb.overall_rating, fb.rating)
                ), 2) AS average
                FROM feedback fb
                JOIN faculty f ON f.user_id = fb.faculty_id
                WHERE f.department_id = ?
                  AND fb.student_id IS NOT NULL
            `).get(faculty.department_id).average || 0;

            const recognition = stats.average_rating >= 4.5
                ? "Excellent"
                : stats.average_rating >= 4
                    ? "Outstanding"
                    : stats.average_rating >= 3
                        ? "Growing"
                        : "Keep improving";

            res.json({
                faculty,
                stats: {
                    subjectCount: subjects.length,
                    responseCount: stats.response_count || 0,
                    averageRating: stats.average_rating || 0,
                    recognition,
                    departmentAverage
                },
                criteria: {
                    teachingClarity: stats.clarity || 0,
                    syllabusCoverage: stats.syllabus || 0,
                    punctuality: stats.punctuality || 0,
                    doubtResolution: stats.doubt_resolution || 0
                },
                subjects,
                recentFeedback
            });

        } catch (error) {
            console.error("Faculty dashboard error:", error);

            res.status(500).json({
                message: "Unable to load faculty dashboard."
            });
        }
    });


    // =====================================
    // FACULTY FEEDBACK INSIGHTS
    // =====================================

    router.get("/insights", (req, res) => {
        try {
            const faculty = getFacultyProfile(req.user.id);

            if (!faculty) {
                return res.status(404).json({
                    message: "Faculty profile not found."
                });
            }

            const conditions = [
                "fb.faculty_id = ?",
                "fb.student_id IS NOT NULL"
            ];

            const params = [faculty.user_id];

            if (req.query.subject) {
                conditions.push("fb.subject_id = ?");
                params.push(Number(req.query.subject));
            }

            if (req.query.semester) {
                conditions.push("fb.semester = ?");
                params.push(Number(req.query.semester));
            }

            if (req.query.academic_year) {
                conditions.push("fb.academic_year = ?");
                params.push(req.query.academic_year);
            }

            const whereClause = conditions.join(" AND ");

            const summary = db.prepare(`
                SELECT
                    COUNT(*) AS response_count,
                    ROUND(AVG(
                        COALESCE(fb.overall_rating, fb.rating)
                    ), 2) AS average_rating,
                    ROUND(AVG(
                        CASE
                            WHEN COALESCE(fb.overall_rating, fb.rating) >= 4
                            THEN 1.0 ELSE 0.0
                        END
                    ) * 100, 1) AS positive_rate
                FROM feedback fb
                WHERE ${whereClause}
            `).get(...params);

            const subjects = db.prepare(`
                SELECT DISTINCT
                    s.id,
                    s.subject_name,
                    s.subject_code,
                    ca.semester,
                    ca.academic_year
                FROM course_assignments ca
                JOIN subjects s ON s.id = ca.subject_id
                WHERE ca.faculty_id = ?
                ORDER BY ca.academic_year DESC, ca.semester
            `).all(faculty.id);

            const ratingTrend = db.prepare(`
                SELECT
                    strftime('%Y-%m', fb.created_at) AS month,
                    ROUND(AVG(
                        COALESCE(fb.overall_rating, fb.rating)
                    ), 2) AS average_rating,
                    COUNT(*) AS response_count
                FROM feedback fb
                WHERE ${whereClause}
                GROUP BY strftime('%Y-%m', fb.created_at)
                ORDER BY month
            `).all(...params);

            const subjectComparison = db.prepare(`
                SELECT
                    s.id AS subject_id,
                    s.subject_name,
                    s.subject_code,
                    COUNT(fb.id) AS response_count,
                    ROUND(AVG(
                        COALESCE(fb.overall_rating, fb.rating)
                    ), 2) AS average_rating
                FROM course_assignments ca
                JOIN subjects s ON s.id = ca.subject_id
                LEFT JOIN feedback fb
                    ON fb.subject_id = s.id
                    AND fb.faculty_id = ?
                    AND fb.student_id IS NOT NULL
                    ${req.query.subject
                        ? "AND fb.subject_id = ?"
                        : ""}
                    ${req.query.semester
                        ? "AND fb.semester = ?"
                        : ""}
                    ${req.query.academic_year
                        ? "AND fb.academic_year = ?"
                        : ""}
                WHERE ca.faculty_id = ?
                GROUP BY s.id
                ORDER BY average_rating DESC
            `).all(
                faculty.user_id,
                ...(req.query.subject
                    ? [Number(req.query.subject)]
                    : []),
                ...(req.query.semester
                    ? [Number(req.query.semester)]
                    : []),
                ...(req.query.academic_year
                    ? [req.query.academic_year]
                    : []),
                faculty.id
            );

            const criteria = db.prepare(`
                SELECT
                    ROUND(AVG(fb.teaching_clarity), 2) AS teaching_clarity,
                    ROUND(AVG(fb.syllabus_coverage), 2) AS syllabus_coverage,
                    ROUND(AVG(fb.punctuality), 2) AS punctuality,
                    ROUND(AVG(fb.doubt_resolution), 2) AS doubt_resolution
                FROM feedback fb
                WHERE ${whereClause}
            `).get(...params);

            const departmentAverage = db.prepare(`
                SELECT ROUND(AVG(
                    COALESCE(fb.overall_rating, fb.rating)
                ), 2) AS average
                FROM feedback fb
                JOIN faculty f ON f.user_id = fb.faculty_id
                WHERE f.department_id = ?
                  AND fb.student_id IS NOT NULL
            `).get(faculty.department_id).average || 0;

            // Only feedback text is returned.
            // Student names, emails and IDs are never exposed.

            const comments = db.prepare(`
                SELECT
                    fb.id,
                    s.subject_name,
                    fb.semester,
                    fb.positive_feedback,
                    fb.improvement_feedback,
                    fb.additional_comments,
                    fb.created_at
                FROM feedback fb
                LEFT JOIN subjects s ON s.id = fb.subject_id
                WHERE ${whereClause}
                  AND (
                    COALESCE(fb.positive_feedback, '') != ''
                    OR COALESCE(fb.improvement_feedback, '') != ''
                    OR COALESCE(fb.additional_comments, '') != ''
                  )
                ORDER BY fb.created_at DESC
                LIMIT 500
            `).all(...params).flatMap(item => {
                const entries = [];

                if (item.positive_feedback) {
                    entries.push({
                        id: `${item.id}-positive`,
                        subject: item.subject_name || "Subject",
                        semester: item.semester,
                        type: "positive",
                        comment: item.positive_feedback,
                        createdAt: item.created_at
                    });
                }

                if (item.improvement_feedback) {
                    entries.push({
                        id: `${item.id}-improvement`,
                        subject: item.subject_name || "Subject",
                        semester: item.semester,
                        type: "improvement",
                        comment: item.improvement_feedback,
                        createdAt: item.created_at
                    });
                }

                if (item.additional_comments) {
                    entries.push({
                        id: `${item.id}-additional`,
                        subject: item.subject_name || "Subject",
                        semester: item.semester,
                        type: "additional",
                        comment: item.additional_comments,
                        createdAt: item.created_at
                    });
                }

                return entries;
            });

            res.json({
                faculty,
                summary: {
                    responseCount: summary.response_count || 0,
                    averageRating: summary.average_rating || 0,
                    positiveRate: summary.positive_rate || 0,
                    subjectCount: subjects.length
                },
                subjects,
                ratingTrend,
                subjectComparison,
                criteria,
                departmentAverage,
                comments
            });

        } catch (error) {
            console.error("Faculty insights error:", error);

            res.status(500).json({
                message: "Unable to load faculty insights."
            });
        }
    });

    return router;
};
