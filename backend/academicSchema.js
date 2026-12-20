
/* =========================================================
   FEEDBACK STUDIO — ACADEMIC DATABASE MIGRATIONS
========================================================= */

function initializeAcademicSchema(db) {
    const feedbackColumns = [
        ["student_id", "INTEGER"],
        ["subject_id", "INTEGER"],
        ["faculty_id", "INTEGER"],
        ["period_id", "INTEGER"],
        ["teaching_clarity", "INTEGER"],
        ["syllabus_coverage", "INTEGER"],
        ["punctuality", "INTEGER"],
        ["doubt_resolution", "INTEGER"],
        ["overall_rating", "INTEGER"],
        ["positive_feedback", "TEXT"],
        ["improvement_feedback", "TEXT"],
        ["additional_comments", "TEXT"],
        ["is_anonymous", "INTEGER NOT NULL DEFAULT 0"],
        ["academic_year", "TEXT"],
        ["semester", "INTEGER"]
    ];

    const existingColumns = db
        .prepare("PRAGMA table_info(feedback)")
        .all()
        .map(column => column.name);

    const migrate = db.transaction(() => {
        feedbackColumns.forEach(([column, type]) => {
            if (!existingColumns.includes(column)) {
                db.exec(
                    `ALTER TABLE feedback ADD COLUMN "${column}" ${type}`
                );
            }
        });

        db.exec(`
            CREATE INDEX IF NOT EXISTS idx_feedback_student
            ON feedback(student_id);

            CREATE INDEX IF NOT EXISTS idx_feedback_subject
            ON feedback(subject_id);

            CREATE INDEX IF NOT EXISTS idx_feedback_faculty
            ON feedback(faculty_id);

            CREATE INDEX IF NOT EXISTS idx_feedback_period
            ON feedback(period_id);

            CREATE INDEX IF NOT EXISTS idx_feedback_academic_year
            ON feedback(academic_year);
        `);

        /*
         * Prevent a student from submitting duplicate feedback
         * for the same subject and feedback period.
         *
         * Anonymous feedback still retains its student_id
         * privately for duplicate prevention.
         */
        db.exec(`
            CREATE UNIQUE INDEX IF NOT EXISTS
            idx_unique_student_subject_period
            ON feedback(student_id, subject_id, period_id)
            WHERE student_id IS NOT NULL
              AND subject_id IS NOT NULL
              AND period_id IS NOT NULL;
        `);

        /*
         * Store additional feedback submission metadata.
         */
        db.exec(`
            CREATE TABLE IF NOT EXISTS feedback_audit (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                feedback_id INTEGER NOT NULL,
                action TEXT NOT NULL,
                performed_by INTEGER,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );
        `);

        db.exec(`
            CREATE INDEX IF NOT EXISTS idx_feedback_audit_feedback
            ON feedback_audit(feedback_id);
        `);
    });

    migrate();

    console.log("Academic feedback database migrations completed!");
}

module.exports = initializeAcademicSchema;
