
const Database = require("better-sqlite3");
const path = require("path");

// Connect to existing database
const db = new Database(
    path.join(__dirname, "feedback.db")
);

// Enable foreign keys
db.pragma("foreign_keys = ON");

// =====================================
// USERS TABLE — LOGIN & AUTHENTICATION
// =====================================

db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        login_id TEXT NOT NULL UNIQUE,
        email TEXT NOT NULL UNIQUE,
        password TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('student', 'admin', 'faculty')),
        is_active INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
`);

// =====================================
// DEPARTMENTS TABLE
// =====================================

db.exec(`
    CREATE TABLE IF NOT EXISTS departments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        department_name TEXT NOT NULL UNIQUE,
        department_code TEXT UNIQUE
    );
`);

// =====================================
// STUDENTS TABLE
// =====================================

db.exec(`
    CREATE TABLE IF NOT EXISTS students (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL UNIQUE,
        roll_number TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL,
        department_id INTEGER,
        semester INTEGER,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (department_id) REFERENCES departments(id)
    );
`);

// =====================================
// FACULTY TABLE
// =====================================

db.exec(`
    CREATE TABLE IF NOT EXISTS faculty (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL UNIQUE,
        employee_id TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL,
        department_id INTEGER,
        designation TEXT,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (department_id) REFERENCES departments(id)
    );
`);

// =====================================
// SUBJECTS TABLE
// =====================================

db.exec(`
    CREATE TABLE IF NOT EXISTS subjects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        subject_code TEXT UNIQUE,
        subject_name TEXT NOT NULL,
        department_id INTEGER,
        semester INTEGER,
        FOREIGN KEY (department_id) REFERENCES departments(id)
    );
`);

// =====================================
// COURSE-FACULTY MAPPING
// =====================================

db.exec(`
    CREATE TABLE IF NOT EXISTS course_assignments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        subject_id INTEGER NOT NULL,
        faculty_id INTEGER NOT NULL,
        semester INTEGER,
        academic_year TEXT,
        FOREIGN KEY (subject_id) REFERENCES subjects(id),
        FOREIGN KEY (faculty_id) REFERENCES faculty(id),
        UNIQUE(subject_id, faculty_id, semester, academic_year)
    );
`);

// =====================================
// FEEDBACK PERIODS
// =====================================

db.exec(`
    CREATE TABLE IF NOT EXISTS feedback_periods (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        start_date DATETIME NOT NULL,
        end_date DATETIME NOT NULL,
        is_active INTEGER DEFAULT 1
    );
`);

// =====================================
// EXISTING FEEDBACK TABLE
// PRESERVED — NO EXISTING DATA DELETED
// =====================================

db.exec(`
    CREATE TABLE IF NOT EXISTS feedback (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_name TEXT NOT NULL,
        email TEXT NOT NULL,
        subject TEXT NOT NULL,
        rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
        comments TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
`);

console.log("SQLite database connected successfully!");
console.log("Authentication and academic tables are ready!");
console.log("Existing feedback table is preserved!");

// Export database
module.exports = db;

// =====================================
// PENDING REGISTRATIONS
// =====================================

db.exec(`
    CREATE TABLE IF NOT EXISTS pending_registrations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        login_id TEXT NOT NULL UNIQUE,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('student', 'faculty')),
        full_name TEXT NOT NULL,
        roll_number TEXT,
        employee_id TEXT,
        department_id INTEGER,
        semester INTEGER,
        designation TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (department_id) REFERENCES departments(id)
    );
`);

// =====================================
// EMAIL OTP VERIFICATION
// =====================================

db.exec(`
    CREATE TABLE IF NOT EXISTS email_otps (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL,
        purpose TEXT NOT NULL CHECK(
            purpose IN ('register', 'reset_password', 'change_password')
        ),
        otp_hash TEXT NOT NULL,
        expires_at DATETIME NOT NULL,
        attempts INTEGER DEFAULT 0,
        consumed_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_email_otps_lookup
    ON email_otps(email, purpose);
`);

console.log("OTP verification and registration tables are ready!");
