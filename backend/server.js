const createFacultyRouter = require("./facultyRoutes");
const createAdminRouter = require("./adminRoutes");
const createStudentRouter = require("./studentRoutes");
const initializeAcademicSchema = require("./academicSchema");
const crypto = require("crypto");
const { sendOTPEmail } = require("./emailService");
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const path = require("path");
const cookieParser = require("cookie-parser");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { rateLimit } = require("express-rate-limit");
const db = require("./database");
initializeAcademicSchema(db);
const app = express();
const PORT = 5003;

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
    throw new Error("JWT_SECRET is missing. Add it to your .env file.");
}

// =====================================
// MIDDLEWARE
// =====================================

app.use(cors({
    origin: true,
    credentials: true
}));

app.use(express.json());
app.use(cookieParser());

app.use(express.static(path.join(__dirname, "../frontend")));

// Login rate limiter
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: {
        message: "Too many login attempts. Please try again later."
    }
});

// =====================================
// AUTHENTICATION MIDDLEWARE
// =====================================

function authenticateToken(req, res, next) {
    const token = req.cookies.token;

    if (!token) {
        return res.status(401).json({
            message: "Please log in to continue."
        });
    }

    try {
        req.user = jwt.verify(token, JWT_SECRET);
        next();
    } catch (error) {
        return res.status(401).json({
            message: "Your session has expired. Please log in again."
        });
    }
}


// Role permission middleware
function authorizeRole(...allowedRoles) {
    return (req, res, next) => {
        if (!req.user || !allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                message: "You do not have permission to access this resource."
            });
        }

        next();
    };
}

// =====================================
// STUDENT MODULE ROUTES
// =====================================

app.use(
    "/api/student",
    createStudentRouter(db, authenticateToken, authorizeRole)
);

// =====================================
// ADMIN MODULE ROUTES
// =====================================

app.use(
    "/api/admin",
    createAdminRouter(db, authenticateToken, authorizeRole)
);

// =====================================
// FACULTY MODULE ROUTES
// =====================================

app.use(
    "/api/faculty",
    createFacultyRouter(db, authenticateToken, authorizeRole)
);


// =====================================
// OTP SECURITY HELPERS
// =====================================

const otpLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: {
        message: "Too many OTP requests. Please try again later."
    }
});

const passwordIsStrong = (password) => {
    return typeof password === "string" &&
        password.length >= 8 &&
        /[A-Z]/.test(password) &&
        /[a-z]/.test(password) &&
        /[0-9]/.test(password) &&
        /[^A-Za-z0-9]/.test(password);
};

// Generate, hash and email a six-digit OTP
async function createAndSendOTP(email, purpose) {
    const recentOTP = db.prepare(`
        SELECT id FROM email_otps
        WHERE email = ?
          AND purpose = ?
          AND consumed_at IS NULL
          AND datetime(created_at, '+60 seconds') > CURRENT_TIMESTAMP
        ORDER BY id DESC
        LIMIT 1
    `).get(email, purpose);

    if (recentOTP) {
        return {
            success: false,
            message: "Please wait 60 seconds before requesting another OTP."
        };
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    const otpHash = await bcrypt.hash(otp, 10);

    // Invalidate previous unused OTPs
    db.prepare(`
        UPDATE email_otps
        SET consumed_at = CURRENT_TIMESTAMP
        WHERE email = ? AND purpose = ? AND consumed_at IS NULL
    `).run(email, purpose);

    const result = db.prepare(`
        INSERT INTO email_otps
        (email, purpose, otp_hash, expires_at)
        VALUES (?, ?, ?, datetime('now', '+5 minutes'))
    `).run(email, purpose, otpHash);

    try {
        const descriptions = {
            register: "verify your Feedback Studio account",
            reset_password: "reset your password",
            change_password: "change your password"
        };

        await sendOTPEmail(
            email,
            otp,
            descriptions[purpose]
        );

        return { success: true };

    } catch (error) {
        // Remove OTP if email delivery fails
        db.prepare(`
            DELETE FROM email_otps WHERE id = ?
        `).run(result.lastInsertRowid);

        console.error("OTP email delivery failed:", error.message);

        return {
            success: false,
            message: "Unable to send verification email. Please try again."
        };
    }
}

// Verify an OTP securely
async function verifyOTP(email, purpose, enteredOTP) {
    const record = db.prepare(`
        SELECT * FROM email_otps
        WHERE email = ?
          AND purpose = ?
          AND consumed_at IS NULL
        ORDER BY id DESC
        LIMIT 1
    `).get(email, purpose);

    if (!record) {
        return {
            success: false,
            message: "Invalid or expired OTP. Please request a new one."
        };
    }

    if (new Date(record.expires_at.replace(" ", "T") + "Z") <= new Date()) {
        return {
            success: false,
            message: "OTP has expired. Please request a new one."
        };
    }

    if (record.attempts >= 5) {
        return {
            success: false,
            message: "Too many incorrect attempts. Please request a new OTP."
        };
    }

    db.prepare(`
        UPDATE email_otps
        SET attempts = attempts + 1
        WHERE id = ?
    `).run(record.id);

    const matches = await bcrypt.compare(
        enteredOTP,
        record.otp_hash
    );

    if (!matches) {
        return {
            success: false,
            message: "Incorrect OTP. Please try again."
        };
    }

    db.prepare(`
        UPDATE email_otps
        SET consumed_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `).run(record.id);

    return { success: true };
}

// =====================================
// HOME ROUTE
// =====================================

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "../frontend/index.html"));
});

// =====================================
// LOGIN
// Students: email or roll number
// Admin / Faculty: email or login ID
// =====================================

app.post("/api/auth/login", loginLimiter, async (req, res) => {
    try {
        const { identifier, password } = req.body;

        if (
            typeof identifier !== "string" ||
            typeof password !== "string" ||
            !identifier.trim() ||
            !password
        ) {
            return res.status(400).json({
                message: "Please enter your email/roll number and password."
            });
        }

        const account = db.prepare(`
            SELECT
                u.id,
                u.login_id,
                u.email,
                u.password,
                u.role,
                u.is_active,
                s.roll_number
            FROM users u
            LEFT JOIN students s ON s.user_id = u.id
            WHERE LOWER(u.login_id) = LOWER(?)
               OR LOWER(u.email) = LOWER(?)
               OR LOWER(s.roll_number) = LOWER(?)
            LIMIT 1
        `).get(
            identifier.trim(),
            identifier.trim(),
            identifier.trim()
        );

        if (!account || !account.is_active) {
            return res.status(401).json({
                message: "Invalid login details."
            });
        }

        const passwordMatches = await bcrypt.compare(
            password,
            account.password
        );

        if (!passwordMatches) {
            return res.status(401).json({
                message: "Invalid login details."
            });
        }

        const user = {
            id: account.id,
            login_id: account.login_id,
            email: account.email,
            role: account.role
        };

        const token = jwt.sign(
            user,
            JWT_SECRET,
            { expiresIn: "8h" }
        );

        res.cookie("token", token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "strict",
            maxAge: 8 * 60 * 60 * 1000
        });

        res.json({
            message: "Login successful!",
            user
        });

    } catch (error) {
        console.error("Login error:", error);

        res.status(500).json({
            message: "Unable to log in. Please try again."
        });
    }
});

// =====================================
// STUDENT & FACULTY REGISTRATION
// =====================================

app.post("/api/auth/register", otpLimiter, async (req, res) => {
    try {
        const {
            full_name,
            email,
            password,
            role,
            roll_number,
            employee_id,
            department_id,
            semester,
            designation
        } = req.body;

        if (
            !full_name?.trim() ||
            !email?.trim() ||
            !password ||
            !["student", "faculty"].includes(role)
        ) {
            return res.status(400).json({
                message: "Please provide all required registration details."
            });
        }

        const cleanEmail = email.trim().toLowerCase();

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            return res.status(400).json({
                message: "Please enter a valid email address."
            });
        }

        if (!passwordIsStrong(password)) {
            return res.status(400).json({
                message: "Password must contain at least 8 characters, including uppercase, lowercase, number and special character."
            });
        }

        let loginId;

        if (role === "student") {
            if (!roll_number?.trim()) {
                return res.status(400).json({
                    message: "Roll number is required."
                });
            }
            loginId = roll_number.trim();
        } else {
            if (!employee_id?.trim()) {
                return res.status(400).json({
                    message: "Employee ID is required."
                });
            }
            loginId = employee_id.trim();
        }

        // Validate department
        const departmentId = Number(department_id);

        if (
            !Number.isInteger(departmentId) ||
            departmentId <= 0
        ) {
            return res.status(400).json({
                message: "Please select a valid department."
            });
        }

        const departmentExists = db.prepare(`
            SELECT id FROM departments WHERE id = ?
        `).get(departmentId);

        if (!departmentExists) {
            return res.status(400).json({
                message: "The selected department does not exist."
            });
        }

        // Validate student semester
        if (role === "student") {
            const studentSemester = Number(semester);

            if (
                !Number.isInteger(studentSemester) ||
                studentSemester < 1 ||
                studentSemester > 8
            ) {
                return res.status(400).json({
                    message: "Please select a valid semester between 1 and 8."
                });
            }
        }

        // Validate faculty designation
        if (role === "faculty" && !designation?.trim()) {
            return res.status(400).json({
                message: "Please enter your faculty designation."
            });
        }


        const existingAccount = db.prepare(`
            SELECT id FROM users
            WHERE LOWER(email) = LOWER(?)
               OR LOWER(login_id) = LOWER(?)
        `).get(cleanEmail, loginId);

        if (existingAccount) {
            return res.status(409).json({
                message: "An account with this email or login ID already exists."
            });
        }

        const existingPending = db.prepare(`
            SELECT id, email FROM pending_registrations
            WHERE LOWER(email) = LOWER(?)
               OR LOWER(login_id) = LOWER(?)
        `).get(cleanEmail, loginId);

        if (existingPending && existingPending.email.toLowerCase() !== cleanEmail) {
            return res.status(409).json({
                message: "This login ID is already being used for another registration."
            });
        }

        // Replace an earlier unfinished registration for this email.
        db.prepare(`
            DELETE FROM pending_registrations
            WHERE LOWER(email) = LOWER(?)
        `).run(cleanEmail);

        const passwordHash = await bcrypt.hash(password, 12);

        db.prepare(`
            INSERT INTO pending_registrations (
                login_id,
                email,
                password_hash,
                role,
                full_name,
                roll_number,
                employee_id,
                department_id,
                semester,
                designation
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
            loginId,
            cleanEmail,
            passwordHash,
            role,
            full_name.trim(),
            role === "student" ? roll_number.trim() : null,
            role === "faculty" ? employee_id.trim() : null,
            department_id ? Number(department_id) : null,
            semester ? Number(semester) : null,
            designation?.trim() || null
        );

        const emailResult = await createAndSendOTP(
            cleanEmail,
            "register"
        );

        if (!emailResult.success) {
            db.prepare(`
                DELETE FROM pending_registrations WHERE email = ?
            `).run(cleanEmail);

            return res.status(429).json({
                message: emailResult.message
            });
        }

        res.status(201).json({
            message: "Registration started! Check your email for the OTP.",
            email: cleanEmail
        });

    } catch (error) {
        console.error("Registration error:", error);

        res.status(500).json({
            message: "Unable to start registration. Please try again."
        });
    }
});

// =====================================
// VERIFY REGISTRATION OTP
// =====================================

app.post("/api/auth/verify-registration", otpLimiter, async (req, res) => {
    try {
        const { email, otp } = req.body;

        if (
            typeof email !== "string" ||
            typeof otp !== "string" ||
            !/^\d{6}$/.test(otp)
        ) {
            return res.status(400).json({
                message: "Please enter your email and six-digit OTP."
            });
        }

        const cleanEmail = email.trim().toLowerCase();

        const pending = db.prepare(`
            SELECT * FROM pending_registrations
            WHERE email = ?
        `).get(cleanEmail);

        if (!pending) {
            return res.status(404).json({
                message: "Registration not found. Please register again."
            });
        }

        const verification = await verifyOTP(
            cleanEmail,
            "register",
            otp
        );

        if (!verification.success) {
            return res.status(400).json({
                message: verification.message
            });
        }

        const createAccount = db.transaction(() => {
            const result = db.prepare(`
                INSERT INTO users (
                    login_id,
                    email,
                    password,
                    role,
                    is_active
                )
                VALUES (?, ?, ?, ?, 1)
            `).run(
                pending.login_id,
                pending.email,
                pending.password_hash,
                pending.role
            );

            const userId = result.lastInsertRowid;

            if (pending.role === "student") {
                db.prepare(`
                    INSERT INTO students (
                        user_id,
                        roll_number,
                        full_name,
                        department_id,
                        semester
                    )
                    VALUES (?, ?, ?, ?, ?)
                `).run(
                    userId,
                    pending.roll_number,
                    pending.full_name,
                    pending.department_id,
                    pending.semester
                );
            } else {
                db.prepare(`
                    INSERT INTO faculty (
                        user_id,
                        employee_id,
                        full_name,
                        department_id,
                        designation
                    )
                    VALUES (?, ?, ?, ?, ?)
                `).run(
                    userId,
                    pending.employee_id,
                    pending.full_name,
                    pending.department_id,
                    pending.designation
                );
            }

            db.prepare(`
                DELETE FROM pending_registrations WHERE id = ?
            `).run(pending.id);

            return userId;
        });

        createAccount();

        res.json({
            message: "Email verified! Your account has been created. You can now log in."
        });

    } catch (error) {
        console.error("OTP verification error:", error);

        res.status(500).json({
            message: "Unable to verify registration. Please try again."
        });
    }
});

// =====================================
// RESEND REGISTRATION OTP
// =====================================

app.post("/api/auth/resend-otp", otpLimiter, async (req, res) => {
    try {
        const { email } = req.body;

        if (typeof email !== "string" || !email.trim()) {
            return res.status(400).json({
                message: "Please provide your registered email."
            });
        }

        const cleanEmail = email.trim().toLowerCase();

        const pending = db.prepare(`
            SELECT id FROM pending_registrations
            WHERE email = ?
        `).get(cleanEmail);

        if (!pending) {
            return res.status(404).json({
                message: "No pending registration found for this email."
            });
        }

        const result = await createAndSendOTP(
            cleanEmail,
            "register"
        );

        if (!result.success) {
            return res.status(429).json({
                message: result.message
            });
        }

        res.json({
            message: "A new verification code has been sent to your email."
        });

    } catch (error) {
        console.error("Resend OTP error:", error);

        res.status(500).json({
            message: "Unable to resend OTP. Please try again."
        });
    }
});


// =====================================
// FORGOT PASSWORD — REQUEST OTP
// =====================================

app.post("/api/auth/forgot-password", otpLimiter, async (req, res) => {
    try {
        const { email } = req.body;

        if (typeof email !== "string" || !email.trim()) {
            return res.status(400).json({
                message: "Please enter your registered email."
            });
        }

        const cleanEmail = email.trim().toLowerCase();

        const account = db.prepare(`
            SELECT id FROM users WHERE LOWER(email) = LOWER(?)
        `).get(cleanEmail);

        // Use the same response whether the account exists or not.
        if (account) {
            const result = await createAndSendOTP(
                cleanEmail,
                "reset_password"
            );

            if (!result.success) {
                return res.status(429).json({
                    message: result.message
                });
            }
        }

        res.json({
            message: "If an account exists with that email, a verification code has been sent."
        });

    } catch (error) {
        console.error("Forgot password error:", error);

        res.status(500).json({
            message: "Unable to process your request. Please try again."
        });
    }
});
app.get("/api/auth/departments", (req, res) => {
    try {
        const departments = db.prepare(`
            SELECT id, department_name
            FROM departments
            ORDER BY department_name ASC
        `).all();

        res.json({ departments });
    } catch (error) {
        console.error("Department loading error:", error);
        res.status(500).json({
            message: "Unable to load departments."
        });
    }
});
// =====================================
// RESET PASSWORD — VERIFY OTP
// =====================================

app.post("/api/auth/reset-password", otpLimiter, async (req, res) => {
    try {
        const { email, otp, newPassword } = req.body;

        if (
            typeof email !== "string" ||
            typeof otp !== "string" ||
            !/^\d{6}$/.test(otp) ||
            !passwordIsStrong(newPassword)
        ) {
            return res.status(400).json({
                message: "Enter a valid email, six-digit OTP and strong new password."
            });
        }

        const cleanEmail = email.trim().toLowerCase();

        const account = db.prepare(`
            SELECT id FROM users WHERE LOWER(email) = LOWER(?)
        `).get(cleanEmail);

        if (!account) {
            return res.status(400).json({
                message: "Unable to reset password. Please try again."
            });
        }

        const verification = await verifyOTP(
            cleanEmail,
            "reset_password",
            otp
        );

        if (!verification.success) {
            return res.status(400).json({
                message: verification.message
            });
        }

        const passwordHash = await bcrypt.hash(newPassword, 12);

        db.prepare(`
            UPDATE users SET password = ? WHERE id = ?
        `).run(passwordHash, account.id);

// End the existing login session after password reset.
        res.clearCookie("token", {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "strict"
        });
        res.json({
            message: "Password reset successfully! You can now log in."
        });

    } catch (error) {
        console.error("Password reset error:", error);

        res.status(500).json({
            message: "Unable to reset password. Please try again."
        });
    }
});

// =====================================
// CHANGE PASSWORD — REQUEST OTP
// =====================================

app.post(
    "/api/auth/request-password-change",
    authenticateToken,
    otpLimiter,
    async (req, res) => {
        try {
if (!["student", "faculty", "admin"].includes(req.user.role)) {                return res.status(403).json({
                    message: "This password-change route is for student and faculty accounts."
                });
            }

            const { currentPassword } = req.body;

            if (typeof currentPassword !== "string" || !currentPassword) {
                return res.status(400).json({
                    message: "Please enter your current password."
                });
            }

            const account = db.prepare(`
                SELECT password, email FROM users WHERE id = ?
            `).get(req.user.id);

            if (!account || !await bcrypt.compare(
                currentPassword,
                account.password
            )) {
                return res.status(401).json({
                    message: "Your current password is incorrect."
                });
            }

            const result = await createAndSendOTP(
                account.email,
                "change_password"
            );

            if (!result.success) {
                return res.status(429).json({
                    message: result.message
                });
            }

            res.json({
                message: "A password-change verification code has been sent to your email."
            });

        } catch (error) {
            console.error("Change password OTP error:", error);

            res.status(500).json({
                message: "Unable to send verification code."
            });
        }
    }
);

// =====================================
// CHANGE PASSWORD — VERIFY OTP
// =====================================

app.post(
    "/api/auth/change-password",
    authenticateToken,
    otpLimiter,
    async (req, res) => {
        try {
if (!["student", "faculty", "admin"].includes(req.user.role)) {
                    return res.status(403).json({
message: "You do not have permission to change this password."
                });
            }

            const { otp, newPassword } = req.body;

            if (
                typeof otp !== "string" ||
                !/^\d{6}$/.test(otp) ||
                !passwordIsStrong(newPassword)
            ) {
                return res.status(400).json({
                    message: "Enter a valid six-digit OTP and a strong new password."
                });
            }

            const account = db.prepare(`
                SELECT email FROM users WHERE id = ?
            `).get(req.user.id);

            if (!account) {
                return res.status(404).json({
                    message: "Account not found."
                });
            }

            const verification = await verifyOTP(
                account.email,
                "change_password",
                otp
            );

            if (!verification.success) {
                return res.status(400).json({
                    message: verification.message
                });
            }

            const passwordHash = await bcrypt.hash(newPassword, 12);

            db.prepare(`
                UPDATE users SET password = ? WHERE id = ?
            `).run(passwordHash, req.user.id);

            // End the existing login session after password change.
            res.clearCookie("token", {
                httpOnly: true,
                secure: process.env.NODE_ENV === "production",
                sameSite: "strict"
            });

            res.json({
                message: "Password changed successfully! Please log in again."
            });

        } catch (error) {
            console.error("Change password error:", error);

            res.status(500).json({
                message: "Unable to change password. Please try again."
            });
        }
    }
);

// =====================================
// CHECK CURRENT LOGIN
// =====================================


app.get("/api/auth/me", authenticateToken, (req, res) => {
    try {
        const user = req.user;
        let profile = {};

        if (user.role === "student") {
            profile = db.prepare(`
                SELECT
                    s.full_name,
                    s.roll_number,
                    s.semester,
                    d.department_name
                FROM students s
                LEFT JOIN departments d
                    ON d.id = s.department_id
                WHERE s.user_id = ?
            `).get(user.id) || {};

        } else if (user.role === "faculty") {
            profile = db.prepare(`
                SELECT
                    f.full_name,
                    f.employee_id,
                    f.designation,
                    d.department_name
                FROM faculty f
                LEFT JOIN departments d
                    ON d.id = f.department_id
                WHERE f.user_id = ?
            `).get(user.id) || {};
        }

        res.json({
            authenticated: true,
            user: {
                ...user,
                ...profile,
                name: profile.full_name || user.login_id
            }
        });

    } catch (error) {
        console.error("Auth profile error:", error);

        res.status(500).json({
            message: "Unable to retrieve user profile."
        });
    }
});


// =====================================
// LOGOUT
// =====================================

app.post("/api/auth/logout", (req, res) => {
    res.clearCookie("token", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict"
    });

    res.json({
        message: "Logged out successfully!"
    });
});

// =====================================
// ROLE-PROTECTED TEST ROUTES
// =====================================





// =====================================
// START SERVER
// =====================================

app.listen(PORT, () => {
    console.log(`Student Feedback Portal running at http://localhost:${PORT}`);
    console.log("Authentication routes are ready!");
});
