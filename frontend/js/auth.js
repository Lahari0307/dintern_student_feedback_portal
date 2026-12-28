const AUTH_API = "/api";

const loginForm = document.getElementById("loginForm");

if (loginForm) {
    loginForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const identifier = document.getElementById("identifier").value.trim();
        const password = document.getElementById("password").value;
        const message = document.getElementById("authMessage");
        const button = document.getElementById("loginButton");

        message.className = "auth-message";
        message.textContent = "";

        button.disabled = true;
        button.textContent = "Signing in...";

        try {
            const response = await fetch("/api/auth/login", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                credentials: "include",
                body: JSON.stringify({ identifier, password })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Login failed.");
            }

            message.textContent = "Login successful! Redirecting...";
            message.className = "auth-message success";

            const destinations = {
                student: "/student/dashboard.html",
                admin: "/admin/dashboard.html",
                faculty: "/faculty/dashboard.html"
            };

            setTimeout(() => {
                window.location.href =
                    destinations[data.user.role] || "/";
            }, 700);

        } catch (error) {
            message.textContent = error.message;
            message.className = "auth-message error";
        } finally {
            button.disabled = false;
            button.textContent = "Sign In";
        }
    });
}

// =====================================
// REGISTRATION PAGE
// =====================================

const registerForm = document.getElementById("registerForm");

if (registerForm) {

    const roleSelect = document.getElementById("role");
    const studentFields = document.getElementById("studentFields");
    const facultyFields = document.getElementById("facultyFields");
    const departmentSelect = document.getElementById("department_id");

async function loadRegistrationDepartments() {
    try {
        const data = await authRequest("/auth/departments");

        departmentSelect.innerHTML =
            '<option value="">Select your department</option>';

        (data.departments || []).forEach(department => {
            const option = document.createElement("option");
            option.value = department.id;
            option.textContent = department.department_name;
            departmentSelect.appendChild(option);
        });

    } catch (error) {
        console.error("Department loading failed:", error);
    }
}

loadRegistrationDepartments();

    // Show fields according to selected role
    roleSelect.addEventListener("change", () => {

        const role = roleSelect.value;

        studentFields.hidden = role !== "student";
        facultyFields.hidden = role !== "faculty";

        document.getElementById("roll_number").required =
            role === "student";

        document.getElementById("semester").required =
            role === "student";

        document.getElementById("employee_id").required =
            role === "faculty";

        document.getElementById("designation").required =
            role === "faculty";
    });

    registerForm.addEventListener("submit", async (event) => {

        event.preventDefault();

        const message = document.getElementById("registerMessage");
        const button = document.getElementById("registerButton");

        const full_name =
            document.getElementById("full_name").value.trim();

        const email =
            document.getElementById("email").value.trim();

        const password =
            document.getElementById("password").value;

        const confirmPassword =
            document.getElementById("confirmPassword").value;

        const role = roleSelect.value;

        message.className = "auth-message";
        message.textContent = "";

        if (password !== confirmPassword) {
            message.textContent = "Passwords do not match.";
            message.className = "auth-message error";
            return;
        }

        const formData = {
    full_name,
    email,
    password,
    role,
    department_id: Number(departmentSelect.value)
};

if (!departmentSelect.value) {
    message.textContent = "Please select your department.";
    message.className = "auth-message error";
    return;
}

        if (role === "student") {
            formData.roll_number =
                document.getElementById("roll_number").value.trim();

            formData.semester =
                Number(document.getElementById("semester").value);
        }

        if (role === "faculty") {
            formData.employee_id =
                document.getElementById("employee_id").value.trim();

            formData.designation =
                document.getElementById("designation").value.trim();
        }

        button.disabled = true;
        button.textContent = "Creating Account...";

        try {

            const response = await fetch("/api/auth/register", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                credentials: "include",
                body: JSON.stringify(formData)
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.message || "Registration failed."
                );
            }

            sessionStorage.setItem("registrationEmail", email);

            message.textContent =
                data.message || "Verification code sent to your email.";

            message.className = "auth-message success";

            setTimeout(() => {
                window.location.href =
                    "verify-otp.html?email=" +
                    encodeURIComponent(email);
            }, 1000);

        } catch (error) {

            message.textContent = error.message;
            message.className = "auth-message error";

        } finally {

            button.disabled = false;
            button.textContent = "Create Account";
        }
    });
}

/* =========================================================
   FEEDBACK STUDIO — OTP & PASSWORD AUTHENTICATION
========================================================= */



async function authRequest(endpoint, options = {}) {
    const response = await fetch(`${AUTH_API}${endpoint}`, {
        ...options,
        credentials: "include",
        headers: {
            "Content-Type": "application/json",
            ...(options.headers || {})
        }
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(data.message || "Something went wrong.");
    }

    return data;
}

function showAuthMessage(id, message, type = "success") {
    const element = document.getElementById(id);

    if (!element) return;

    element.textContent = message;
    element.className = `auth-message ${type}`;
}

function getAuthEmail() {
    const params = new URLSearchParams(window.location.search);

    return (
        params.get("email") ||
        sessionStorage.getItem("registrationEmail") ||
        ""
    );
}

function isStrongAuthPassword(password) {
    return (
        password.length >= 8 &&
        /[A-Z]/.test(password) &&
        /[a-z]/.test(password) &&
        /[0-9]/.test(password) &&
        /[^A-Za-z0-9]/.test(password)
    );
}


/* ---------------------------------------------------------
   REGISTRATION OTP VERIFICATION
--------------------------------------------------------- */

document.addEventListener("DOMContentLoaded", () => {
    const verifyForm = document.getElementById("verifyOtpForm");

    if (!verifyForm) return;

    const email = getAuthEmail();
    const otpInput = document.getElementById("otp");

    if (email) {
        showAuthMessage(
            "otpMessage",
            `Enter the verification code sent to ${email}.`,
            "success"
        );
    }

    verifyForm.addEventListener("submit", async event => {
        event.preventDefault();

        const otp = otpInput?.value.trim() || "";

        if (!email) {
            showAuthMessage(
                "otpMessage",
                "Registration email is missing. Please register again.",
                "error"
            );
            return;
        }

        if (!/^\d{6}$/.test(otp)) {
            showAuthMessage(
                "otpMessage",
                "Please enter a valid 6-digit verification code.",
                "error"
            );
            return;
        }

        try {
            const data = await authRequest("/auth/verify-registration", {
                method: "POST",
                body: JSON.stringify({ email, otp })
            });

            showAuthMessage(
                "otpMessage",
                data.message || "Your account has been verified successfully!",
                "success"
            );

            sessionStorage.removeItem("registrationEmail");

            setTimeout(() => {
                window.location.href = "login.html";
            }, 1500);

        } catch (error) {
            showAuthMessage("otpMessage", error.message, "error");
        }
    });

    const resendButton = document.getElementById("resendOtpButton");

    if (resendButton) {
        resendButton.addEventListener("click", async () => {
            if (!email) {
                showAuthMessage(
                    "otpMessage",
                    "Registration email is missing.",
                    "error"
                );
                return;
            }

            try {
                const data = await authRequest("/auth/resend-otp", {
                    method: "POST",
                    body: JSON.stringify({ email })
                });

                showAuthMessage(
                    "otpMessage",
                    data.message || "A new verification code has been sent.",
                    "success"
                );

            } catch (error) {
                showAuthMessage("otpMessage", error.message, "error");
            }
        });
    }
});


/* ---------------------------------------------------------
   FORGOT PASSWORD
--------------------------------------------------------- */

document.addEventListener("DOMContentLoaded", () => {
    const form = document.getElementById("forgotPasswordForm");

    if (!form) return;

    form.addEventListener("submit", async event => {
        event.preventDefault();

        const email =
            document.getElementById("forgotEmail")?.value.trim();

        if (!email) {
            showAuthMessage(
                "forgotMessage",
                "Please enter your registered email address.",
                "error"
            );
            return;
        }

        try {
            const data = await authRequest("/auth/forgot-password", {
                method: "POST",
                body: JSON.stringify({ email })
            });

            sessionStorage.setItem("resetPasswordEmail", email);

            showAuthMessage(
                "forgotMessage",
                data.message || "If the account exists, a verification code will be sent.",
                "success"
            );

            setTimeout(() => {
                window.location.href =
                    `reset-password.html?email=${encodeURIComponent(email)}`;
            }, 1200);

        } catch (error) {
            showAuthMessage("forgotMessage", error.message, "error");
        }
    });
});


/* ---------------------------------------------------------
   RESET PASSWORD
--------------------------------------------------------- */

document.addEventListener("DOMContentLoaded", () => {
    const form = document.getElementById("resetPasswordForm");

    if (!form) return;

    const emailInput = document.getElementById("resetEmail");
    const email = getAuthEmail() ||
        sessionStorage.getItem("resetPasswordEmail") || "";

    if (emailInput && email) {
        emailInput.value = email;
    }

    form.addEventListener("submit", async event => {
        event.preventDefault();

        const emailValue = emailInput?.value.trim();
        const otp = document.getElementById("resetOtp")?.value.trim();
        const password = document.getElementById("newPassword")?.value;
        const confirmPassword =
            document.getElementById("confirmNewPassword")?.value;

        if (!emailValue || !otp || !password || !confirmPassword) {
            showAuthMessage(
                "resetMessage",
                "Please complete all the fields.",
                "error"
            );
            return;
        }

        if (!/^\d{6}$/.test(otp)) {
            showAuthMessage(
                "resetMessage",
                "Please enter a valid 6-digit verification code.",
                "error"
            );
            return;
        }

        if (!isStrongAuthPassword(password)) {
            showAuthMessage(
                "resetMessage",
                "Password must contain at least 8 characters, including uppercase, lowercase, a number and a special character.",
                "error"
            );
            return;
        }

        if (password !== confirmPassword) {
            showAuthMessage(
                "resetMessage",
                "Your passwords do not match.",
                "error"
            );
            return;
        }

        try {
            const data = await authRequest("/auth/reset-password", {
                method: "POST",
                body: JSON.stringify({
                    email: emailValue,
                    otp,
                    newPassword: password
                })
            });

            showAuthMessage(
                "resetMessage",
                data.message || "Your password has been reset successfully.",
                "success"
            );

            sessionStorage.removeItem("resetPasswordEmail");

            setTimeout(() => {
                window.location.href = "login.html";
            }, 1500);

        } catch (error) {
            showAuthMessage("resetMessage", error.message, "error");
        }
    });
});


/* ---------------------------------------------------------
   CHANGE PASSWORD — REQUEST OTP
--------------------------------------------------------- */

document.addEventListener("DOMContentLoaded", () => {
    const requestButton =
        document.getElementById("requestChangeOtpButton");

    if (!requestButton) return;

    requestButton.addEventListener("click", async () => {
        const currentPassword =
            document.getElementById("currentPassword")?.value;

        if (!currentPassword) {
            showAuthMessage(
                "changeMessage",
                "Please enter your current password first.",
                "error"
            );
            return;
        }

        try {
            const data = await authRequest(
                "/auth/request-password-change",
                {
                    method: "POST",
                    body: JSON.stringify({ currentPassword })
                }
            );

            showAuthMessage(
                "changeMessage",
                data.message || "A verification code has been sent to your email.",
                "success"
            );

        } catch (error) {
            showAuthMessage("changeMessage", error.message, "error");
        }
    });
});


/* ---------------------------------------------------------
   CHANGE PASSWORD — SUBMIT
--------------------------------------------------------- */

document.addEventListener("DOMContentLoaded", () => {
    const form = document.getElementById("changePasswordForm");

    if (!form) return;

    form.addEventListener("submit", async event => {
        event.preventDefault();

        const currentPassword =
            document.getElementById("currentPassword")?.value;

        const otp = document.getElementById("changeOtp")?.value.trim();

        const newPassword =
            document.getElementById("changeNewPassword")?.value;

        const confirmPassword =
            document.getElementById("changeConfirmPassword")?.value;

        if (!currentPassword || !otp || !newPassword || !confirmPassword) {
            showAuthMessage(
                "changeMessage",
                "Please complete all the fields.",
                "error"
            );
            return;
        }

        if (!/^\d{6}$/.test(otp)) {
            showAuthMessage(
                "changeMessage",
                "Please enter a valid 6-digit verification code.",
                "error"
            );
            return;
        }

        if (!isStrongAuthPassword(newPassword)) {
            showAuthMessage(
                "changeMessage",
                "Password must contain at least 8 characters, including uppercase, lowercase, a number and a special character.",
                "error"
            );
            return;
        }

        if (newPassword !== confirmPassword) {
            showAuthMessage(
                "changeMessage",
                "Your passwords do not match.",
                "error"
            );
            return;
        }

        try {
            const data = await authRequest("/auth/change-password", {
                method: "POST",
                body: JSON.stringify({
                    currentPassword,
                    otp,
                    newPassword
                })
            });

            showAuthMessage(
                "changeMessage",
                data.message || "Password changed successfully. Please sign in again.",
                "success"
            );

            setTimeout(() => {
                window.location.href = "../login.html";
            }, 1500);

        } catch (error) {
            showAuthMessage("changeMessage", error.message, "error");
        }
    });
});
