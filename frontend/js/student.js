
/* =========================================================
   FEEDBACK STUDIO — COMPLETE STUDENT MODULE
========================================================= */

const API_BASE = "/api";

let currentStudent = null;
let allSubjects = [];
let availableSubjects = [];
let allSubmissions = [];
let filteredSubmissions = [];
let currentLibraryPage = 1;
let editingFeedbackId = null;

const LIBRARY_PAGE_SIZE = 6;

/* =========================================================
   COMMON HELPERS
========================================================= */

function getElement(id) {
    return document.getElementById(id);
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

async function apiRequest(endpoint, options = {}) {
    const response = await fetch(`${API_BASE}${endpoint}`, {
        credentials: "include",
        ...options,
        headers: {
            ...(options.body ? {
                "Content-Type": "application/json"
            } : {}),
            ...options.headers
        }
    });

    let data = {};

    try {
        data = await response.json();
    } catch {
        data = {};
    }

    if (!response.ok) {
        throw new Error(
            data.message || "Something went wrong. Please try again."
        );
    }

    return data;
}

function showMessage(element, message, type = "error") {
    if (!element) return;

    element.textContent = message;
    element.className = `auth-message ${type}`;
    element.style.display = "block";
    element.setAttribute("role", type === "success" ? "status" : "alert");
    element.setAttribute("aria-live", "polite");
}

function formatDate(dateValue) {
    if (!dateValue) return "Date unavailable";

    const date = new Date(dateValue);

    if (Number.isNaN(date.getTime())) {
        return "Date unavailable";
    }

    return date.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric"
    });
}

function isAnonymous(item) {
    return item.is_anonymous === true ||
        item.is_anonymous === 1 ||
        item.is_anonymous === "1";
}

function isSubmitted(subject) {
    return subject.feedback_status === "submitted" ||
        subject.submitted === true ||
        subject.feedback_submitted === true;
}

function getSubjectId(subject) {
    return subject.subject_id ?? subject.id;
}

function setCurrentDate() {
    const element = getElement("currentDate");

    if (element) {
        element.textContent = new Date().toLocaleDateString("en-IN", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric"
        });
    }
}

function setStudentIdentity(user = {}) {
    const name =
        user.full_name ||
        user.fullName ||
        user.name ||
        user.login_id ||
        "Student";

    const initial = name.trim().charAt(0).toUpperCase() || "S";

    ["studentName", "sidebarName"].forEach(id => {
        const element = getElement(id);
        if (element) element.textContent = name;
    });

    ["sidebarAvatar", "topbarAvatar"].forEach(id => {
        const element = getElement(id);
        if (element) element.textContent = initial;
    });
}

function updateText(id, value) {
    const element = getElement(id);
    if (element) element.textContent = value;
}

/* =========================================================
   AUTHENTICATION & INITIALIZATION
========================================================= */

async function initializeStudentModule() {
    setCurrentDate();

    try {
        const data = await apiRequest("/auth/me");

        currentStudent = data.user || data;

        if (
            currentStudent.role &&
            currentStudent.role !== "student"
        ) {
            window.location.href =
                currentStudent.role === "admin"
                    ? "/admin/dashboard.html"
                    : "/faculty/dashboard.html";
            return;
        }

        setStudentIdentity(currentStudent);
        initializeLogout();

        if (getElement("totalSubjects")) {
            await loadStudentDashboard();
        }

        if (getElement("subjectsGrid")) {
            await loadSubjectsPage();
        }

        if (getElement("studentFeedbackForm")) {
            await initializeFeedbackPage();
        }

        if (getElement("feedbackLibraryList")) {
            await loadFeedbackLibrary();
        }

    } catch (error) {
        console.error("Student initialization:", error);
        window.location.href = "/login.html";
    }
}

function initializeLogout() {
    const button = getElement("logoutButton");
    if (!button) return;

    button.addEventListener("click", async () => {
        try {
            await apiRequest("/auth/logout", {
                method: "POST"
            });
        } catch (error) {
            console.error("Logout error:", error);
        } finally {
            window.location.href = "/login.html";
        }
    });
}

/* =========================================================
   STUDENT DASHBOARD
========================================================= */

async function loadStudentDashboard() {
    try {
        const data = await apiRequest("/student/dashboard");
        const stats = data.stats || {};

        updateText("totalSubjects", stats.totalSubjects ?? 0);
        updateText("pendingFeedback", stats.pendingFeedback ?? 0);
        updateText("submittedFeedback", stats.submittedFeedback ?? 0);
        updateText(
            "participationRate",
            `${stats.participationRate ?? 0}%`
        );

        renderDashboardSubjects(data.subjects || []);
        renderRecentFeedback(data.recentFeedback || []);

    } catch (error) {
        console.error("Dashboard loading:", error);

        const container = getElement("subjectOverview");

        if (container) {
            container.innerHTML = `
                <div class="subjects-loading">
                    <span>♡</span>
                    <p>Your subject information will appear here.</p>
                </div>
            `;
        }
    }
}

function renderDashboardSubjects(subjects) {
    const container = getElement("subjectOverview");
    if (!container) return;

    if (!subjects.length) {
        container.innerHTML = `
            <div class="subjects-loading">
                <span>✦</span>
                <p>No enrolled subjects are available yet.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = subjects.slice(0, 4).map(subject => `
        <div class="subject-item">
            <div>
                <h3>${escapeHTML(subject.subject_name)}</h3>
                <p>${escapeHTML(subject.subject_code || "")}</p>
            </div>
            <span>${isSubmitted(subject) ? "Submitted" : "Pending"}</span>
        </div>
    `).join("");
}

function renderRecentFeedback(submissions) {
    const container = getElement("recentFeedbackBody");
    if (!container) return;

    if (!submissions.length) {
        container.innerHTML = `
            <tr><td colspan="5">No recent feedback submissions.</td></tr>
        `;
        return;
    }

    container.innerHTML = submissions.slice(0, 5).map(item => `
        <tr>
            <td>${escapeHTML(item.subject_name || "Subject")}</td>
            <td>${escapeHTML(item.faculty_name || "—")}</td>
            <td>${escapeHTML(item.rating ?? "—")}/5</td>
            <td>${formatDate(item.created_at)}</td>
            <td>Submitted</td>
        </tr>
    `).join("");
}

/* =========================================================
   SUBJECTS PAGE
========================================================= */

async function loadSubjectsPage() {
    const container = getElement("subjectsGrid");

    try {
        const data = await apiRequest("/student/subjects");
        allSubjects = data.subjects || [];

        updateSubjectSummary(allSubjects);
        renderSubjects(allSubjects);
        initializeSubjectFilters();
        initializeSubjectViews();

        await loadAvailableSubjects();

    } catch (error) {
        console.error("Subjects loading:", error);

        if (container) {
            container.innerHTML = `
                <div class="subjects-loading">
                    <span>♡</span>
                    <p>Your enrolled subjects will appear here.</p>
                </div>
            `;
        }
    }
}

async function loadAvailableSubjects() {
    const container = getElement("availableSubjectsGrid");
    if (!container) return;

    try {
        const data = await apiRequest("/student/available-subjects");
        availableSubjects = data.subjects || [];
        renderAvailableSubjects();
    } catch (error) {
        console.error("Available subjects loading:", error);
        container.innerHTML = `
            <div class="subjects-loading">
                <span>♡</span>
                <p>Unable to load available subjects. Please try again later.</p>
            </div>
        `;
    }
}

function renderAvailableSubjects() {
    const container = getElement("availableSubjectsGrid");
    if (!container) return;

    if (!availableSubjects.length) {
        container.innerHTML = `
            <div class="subjects-loading">
                <span>✦</span>
                <p>You're all caught up! No additional subjects are currently available for your department and semester.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = availableSubjects.map(subject => `
        <article class="subject-card">
            <div class="subject-card-top">
                <div class="subject-card-icon">✧</div>
                <span class="subject-status pending">Available</span>
            </div>
            <h3>${escapeHTML(subject.subject_name)}</h3>
            <p>Subject Code: ${escapeHTML(subject.subject_code || "—")}</p>
            <p>Faculty: ${escapeHTML(subject.faculty_name || "Not assigned")}</p>
            <div class="subject-card-footer">
                <span>${subject.semester ? `Semester ${escapeHTML(subject.semester)}` : ""}</span>
                <button
                    type="button"
                    class="enroll-subject-btn"
                    data-enroll-subject="${Number(subject.subject_id)}"
                >Enroll Now ✧</button>
            </div>
        </article>
    `).join("");

    container.querySelectorAll("[data-enroll-subject]").forEach(button => {
        button.addEventListener("click", () => {
            enrollInSubject(Number(button.dataset.enrollSubject), button);
        });
    });
}

async function enrollInSubject(subjectId, button) {
    if (!subjectId || !button || button.disabled) return;

    button.disabled = true;
    button.textContent = "Enrolling...";

    try {
        const result = await apiRequest("/student/enroll", {
            method: "POST",
            body: JSON.stringify({ subject_id: subjectId })
        });

        button.textContent = "Enrolled ✓";

        await loadSubjectsPage();
        showSubjectView("enrolled");

        if (typeof showToast === "function") {
            showToast(result.message || "Subject enrolled successfully!");
        } else {
            alert(result.message || "Subject enrolled successfully!");
        }

    } catch (error) {
        console.error("Subject enrollment:", error);
        button.disabled = false;
        button.textContent = "Enroll Now ✧";
        alert(error.message || "Unable to enroll in this subject. Please try again.");
    }
}

function showSubjectView(view) {
    const enrolledView = getElement("enrolledSubjectsView");
    const exploreView = getElement("exploreSubjectsView");

    if (!enrolledView || !exploreView) return;

    enrolledView.hidden = view !== "enrolled";
    exploreView.hidden = view !== "explore";

    document.querySelectorAll("[data-subject-view]").forEach(tab => {
        const active = tab.dataset.subjectView === view;
        tab.classList.toggle("active", active);
        tab.setAttribute("aria-selected", String(active));
    });
}

function initializeSubjectViews() {
    const tabs = document.querySelectorAll("[data-subject-view]");

    tabs.forEach(tab => {
        if (tab.dataset.viewBound === "true") return;

        tab.dataset.viewBound = "true";
        tab.addEventListener("click", () => {
            showSubjectView(tab.dataset.subjectView);
        });
    });

    showSubjectView("enrolled");
}

function updateSubjectSummary(subjects) {
    const submitted = subjects.filter(isSubmitted).length;

    updateText("subjectCount", subjects.length);
    updateText("subjectPending", subjects.length - submitted);
    updateText("subjectSubmitted", submitted);
}

function renderSubjects(subjects) {
    const container = getElement("subjectsGrid");
    if (!container) return;

    if (!subjects.length) {
        container.innerHTML = `
            <div class="subjects-loading">
                <span>✦</span>
                <p>No subjects found.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = subjects.map(subject => {
        const submitted = isSubmitted(subject);
        const subjectId = getSubjectId(subject);

        return `
            <article class="subject-card">
                <div class="subject-card-top">
                    <div class="subject-card-icon">✧</div>
                    <span class="subject-status ${submitted ? "submitted" : "pending"}">
                        ${submitted ? "Submitted" : "Feedback Pending"}
                    </span>
                </div>

                <h3>${escapeHTML(subject.subject_name)}</h3>

                <p>Subject Code: ${escapeHTML(subject.subject_code || "—")}</p>
                <p>Faculty: ${escapeHTML(subject.faculty_name || "Not assigned")}</p>

                <div class="subject-card-footer">
                    <span>${subject.semester ? `Semester ${escapeHTML(subject.semester)}` : ""}</span>
                    <a href="feedback.html?subject=${encodeURIComponent(subjectId)}">
                        ${submitted ? "View Submission" : "Share Feedback →"}
                    </a>
                </div>
            </article>
        `;
    }).join("");
}

function initializeSubjectFilters() {
    const searchInput = getElement("subjectSearch");
    const filterButtons = document.querySelectorAll("[data-filter]");

    if (searchInput?.dataset.subjectFilterBound === "true") return;

    if (searchInput) searchInput.dataset.subjectFilterBound = "true";

    let activeFilter = "all";

    function applyFilters() {
        const search = (searchInput?.value || "").toLowerCase().trim();

        const filtered = allSubjects.filter(subject => {
            const submitted = isSubmitted(subject);

            const matchesFilter =
                activeFilter === "all" ||
                (activeFilter === "submitted" && submitted) ||
                (activeFilter === "pending" && !submitted);

            const searchableText = [
                subject.subject_name,
                subject.subject_code,
                subject.faculty_name,
                subject.department_name
            ].join(" ").toLowerCase();

            return matchesFilter && searchableText.includes(search);
        });

        renderSubjects(filtered);
    }

    searchInput?.addEventListener("input", applyFilters);

    filterButtons.forEach(button => {
        button.addEventListener("click", () => {
            activeFilter = button.dataset.filter;

            filterButtons.forEach(item => item.classList.remove("active"));
            button.classList.add("active");

            applyFilters();
        });
    });
}

/* =========================================================
   SHARE FEEDBACK PAGE
========================================================= */

async function initializeFeedbackPage() {
    await loadFeedbackSubjects();

    const form = getElement("studentFeedbackForm");
    form?.addEventListener("submit", submitStudentFeedback);

    getElement("feedbackSubject")
        ?.addEventListener("change", updateSelectedFaculty);

    const subjectId = new URLSearchParams(window.location.search)
        .get("subject");

    const subjectSelect = getElement("feedbackSubject");

    if (subjectId && subjectSelect) {
        subjectSelect.value = subjectId;
        updateSelectedFaculty();
    }
}

async function loadFeedbackSubjects() {
    const subjectSelect = getElement("feedbackSubject");
    if (!subjectSelect) return;

    try {
        const data = await apiRequest("/student/subjects");
        allSubjects = data.subjects || [];

        const available = allSubjects.filter(subject => !isSubmitted(subject));

        subjectSelect.innerHTML = `
            <option value="">Choose your subject</option>
            ${available.map(subject => `
                <option value="${escapeHTML(getSubjectId(subject))}">
                    ${escapeHTML(subject.subject_name)}
                </option>
            `).join("")}
        `;

        if (!available.length) {
            subjectSelect.innerHTML = `
                <option value="">No pending subjects available</option>
            `;
        }

        updateSelectedFaculty();

    } catch (error) {
        console.error("Feedback subjects loading:", error);

        subjectSelect.innerHTML = `
            <option value="">Subjects could not be loaded</option>
        `;
    }
}

function updateSelectedFaculty() {
    const subjectSelect = getElement("feedbackSubject");
    const facultySelect = getElement("feedbackFaculty");

    if (!subjectSelect || !facultySelect) return;

    const subject = allSubjects.find(item =>
        String(getSubjectId(item)) === String(subjectSelect.value)
    );

    facultySelect.innerHTML = subject?.faculty_name
        ? `<option value="${escapeHTML(subject.faculty_id || "")}">
                ${escapeHTML(subject.faculty_name)}
           </option>`
        : `<option value="">Faculty not available</option>`;
}

async function submitStudentFeedback(event) {
    event.preventDefault();

    const form = event.currentTarget;
    const message = getElement("feedbackMessage");
    const button = getElement("submitFeedbackButton");
    const subjectId = getElement("feedbackSubject")?.value;

    if (!subjectId) {
        showMessage(message, "Please select a subject.");
        return;
    }

    const customAnswers = {};

    form.querySelectorAll("[data-custom-field-id]").forEach(field => {
        customAnswers[field.dataset.customFieldId] = field.value.trim();
    });

    const payload = {
        subject_id: subjectId,
        teachingClarity: Number(getElement("teachingClarity")?.value),
        syllabusCoverage: Number(getElement("syllabusCoverage")?.value),
        punctuality: Number(getElement("punctuality")?.value),
        doubtResolution: Number(getElement("doubtResolution")?.value),
        overallRating: Number(getElement("overallRating")?.value),
        positiveFeedback: getElement("positiveFeedback")?.value.trim() || "",
        improvementFeedback: getElement("improvementFeedback")?.value.trim() || "",
        additionalComments: getElement("additionalComments")?.value.trim() || "",
        anonymousFeedback: getElement("anonymousFeedback")?.checked || false,
        customAnswers
    };

    const ratings = [
        payload.teachingClarity,
        payload.syllabusCoverage,
        payload.punctuality,
        payload.doubtResolution,
        payload.overallRating
    ];

    if (ratings.some(rating =>
        !Number.isInteger(rating) || rating < 1 || rating > 5
    )) {
        showMessage(message, "Please provide all ratings before submitting.");
        return;
    }

    if (button) {
        button.disabled = true;
        button.textContent = "Submitting...";
    }

    try {
        const data = await apiRequest("/student/feedback", {
            method: "POST",
            body: JSON.stringify(payload)
        });

        // Clear the completed form and refresh the available subjects.
        form.reset();

        await loadFeedbackSubjects();
        updateSelectedFaculty();

        // Refresh the visible confirmation after the subject list reloads.
        showMessage(
            message,
            data.message || "Your feedback has been submitted successfully!",
            "success"
        );

        updateSubjectSummary(allSubjects);

        message?.setAttribute("role", "status");
        message?.setAttribute("aria-live", "polite");

        message?.scrollIntoView({
            behavior: "smooth",
            block: "center"
        });

    } catch (error) {
        showMessage(message, error.message);
        message?.setAttribute("role", "alert");

    } finally {
        if (button) {
            button.disabled = false;
            button.textContent = "Submit Feedback";
        }
    }
}

/* =========================================================
   FEEDBACK PERIOD NOTICE
========================================================= */

async function loadStudentFeedbackPeriod() {
    const container = getElement("feedbackPeriodNotice");
    if (!container) return;

    try {
        const data = await apiRequest("/student/dashboard");
        const period = data.period;

        if (!period) {
            container.innerHTML = `
                <div class="period-notice closed">
                    <span>♡</span>
                    <div>
                        <strong>No active feedback period</strong>
                        <p>Feedback submissions are currently closed.</p>
                    </div>
                </div>
            `;
            return;
        }

        container.innerHTML = `
            <div class="period-notice active">
                <span>✦</span>
                <div>
                    <strong>${escapeHTML(period.title)}</strong>
                    <p>
                        Feedback is open until
                        ${formatDate(period.end_date)}.
                    </p>
                </div>
            </div>
        `;

    } catch (error) {
        console.error("Feedback period loading:", error);
    }
}

/* =========================================================
   ADMIN-CREATED CUSTOM QUESTIONS
========================================================= */

async function loadAdminCreatedFeedbackFields() {
    const container = getElement("customFeedbackFields");
    if (!container) return;

    try {
        const data = await apiRequest("/student/form-fields");
        const fields = data.fields || [];

        if (!fields.length) {
            container.innerHTML = "";
            return;
        }

        container.innerHTML = `
            <div class="form-section-card custom-question-card">
                <div class="form-section-heading">
                    <span>✧</span>
                    <div>
                        <h3>Additional Questions</h3>
                        <p>Please answer these questions as well.</p>
                    </div>
                </div>

                ${fields.map(field => renderCustomField(field)).join("")}
            </div>
        `;

    } catch (error) {
        console.error("Custom feedback fields:", error);
        container.innerHTML = "";
    }
}

function renderCustomField(field, value = "") {
    const id = escapeHTML(field.id);
    const label = escapeHTML(field.label || field.field_label);
    const required = field.is_required ? "required" : "";
    const type = field.field_type;

    let control = "";

    if (type === "rating") {
        control = `
            <select data-custom-field-id="${id}" ${required}>
                <option value="">Choose a rating</option>
                ${[1, 2, 3, 4, 5].map(number => `
                    <option value="${number}" ${String(value) === String(number) ? "selected" : ""}>
                        ${number} / 5
                    </option>
                `).join("")}
            </select>
        `;
    } else if (type === "select") {
        const options = Array.isArray(field.options)
            ? field.options
            : [];

        control = `
            <select data-custom-field-id="${id}" ${required}>
                <option value="">Choose an option</option>
                ${options.map(option => `
                    <option value="${escapeHTML(option)}"
                        ${String(value) === String(option) ? "selected" : ""}>
                        ${escapeHTML(option)}
                    </option>
                `).join("")}
            </select>
        `;
    } else if (type === "textarea") {
        control = `
            <textarea
                data-custom-field-id="${id}"
                rows="4"
                maxlength="2000"
                ${required}
            >${escapeHTML(value)}</textarea>
        `;
    } else {
        control = `
            <input
                type="text"
                data-custom-field-id="${id}"
                maxlength="2000"
                value="${escapeHTML(value)}"
                ${required}
            >
        `;
    }

    return `
        <div class="form-group custom-field">
            <label>
                ${label}
                ${field.is_required ? '<span class="required">*</span>' : ""}
            </label>
            ${control}
        </div>
    `;
}

/* =========================================================
   FEEDBACK LIBRARY
========================================================= */

async function loadFeedbackLibrary() {
    const container = getElement("feedbackLibraryList");
    if (!container) return;

    container.innerHTML = `
        <div class="subjects-loading">
            <span>✧</span>
            <p>Loading your feedback...</p>
        </div>
    `;

    try {
        const data = await apiRequest("/student/submissions");

        allSubmissions = data.submissions || [];
        filteredSubmissions = [...allSubmissions];

        currentLibraryPage = 1;

        updateLibrarySummary();
        renderFeedbackLibrary();
        initializeLibraryFilters();

    } catch (error) {
        console.error("Feedback library:", error);

        container.innerHTML = `
            <div class="subjects-loading">
                <p>Your feedback submissions could not be loaded.</p>
            </div>
        `;
    }
}

function updateLibrarySummary() {
    updateText("libraryTotal", allSubmissions.length);

    const rated = allSubmissions.filter(item =>
        Number(item.rating) >= 1 && Number(item.rating) <= 5
    );

    const average = rated.length
        ? rated.reduce((sum, item) => sum + Number(item.rating), 0) / rated.length
        : 0;

    const anonymous = allSubmissions.filter(item =>
        item.is_anonymous === true || Number(item.is_anonymous) === 1
    ).length;

    updateText("libraryAverage", average ? average.toFixed(1) : "—");
    updateText("libraryAnonymous", anonymous);
}

function initializeLibraryFilters() {
    const search = getElement("librarySearch");
    const status = getElement("libraryStatusFilter");
    const rating = getElement("libraryRatingFilter");

    function applyFilters() {
        const query = (search?.value || "").toLowerCase().trim();
        const selectedStatus = status?.value || "all";
        const selectedRating = rating?.value || "all";

        filteredSubmissions = allSubmissions.filter(item => {
            const searchableText = [
                item.subject_name,
                item.subject_code,
                item.faculty_name,
                item.positive_feedback,
                item.improvement_feedback,
                item.additional_comments,
                ...(item.custom_answers || []).map(answer => answer.answer)
            ].filter(Boolean).join(" ").toLowerCase();

            const isAnonymous =
                item.is_anonymous === true || Number(item.is_anonymous) === 1;

            const matchesSearch = searchableText.includes(query);

            const matchesStatus =
                selectedStatus === "all" ||
                (selectedStatus === "anonymous" && isAnonymous) ||
                (selectedStatus === "identified" && !isAnonymous) ||
                selectedStatus === "submitted";

            const matchesRating =
                selectedRating === "all" ||
                String(item.rating) === selectedRating;

            return matchesSearch && matchesStatus && matchesRating;
        });

        currentLibraryPage = 1;
        renderFeedbackLibrary();
    }

    if (search && !search.dataset.libraryFilterBound) {
        search.addEventListener("input", applyFilters);
        search.dataset.libraryFilterBound = "true";
    }

    if (status && !status.dataset.libraryFilterBound) {
        status.addEventListener("change", applyFilters);
        status.dataset.libraryFilterBound = "true";
    }

    if (rating && !rating.dataset.libraryFilterBound) {
        rating.addEventListener("change", applyFilters);
        rating.dataset.libraryFilterBound = "true";
    }
}

function renderFeedbackLibrary() {
    const container = getElement("feedbackLibraryList");
    if (!container) return;

    if (!filteredSubmissions.length) {
        container.innerHTML = `
            <div class="subjects-loading">
                <span>♡</span>
                <p>No feedback submissions match your search.</p>
            </div>
        `;

        updateLibraryPagination(0);
        return;
    }

    const start = (currentLibraryPage - 1) * LIBRARY_PAGE_SIZE;
    const pageItems = filteredSubmissions.slice(
        start,
        start + LIBRARY_PAGE_SIZE
    );

    container.innerHTML = pageItems.map(item => `
        <article class="library-card">
            <div class="library-card-top">
                <div>
                    <span class="library-label">SUBMITTED FEEDBACK</span>
                    <h3>${escapeHTML(item.subject_name || item.subject || "Subject")}</h3>
                    <p>${escapeHTML(item.subject_code || "")}</p>
                </div>

                <span class="library-rating">
                    ★ ${escapeHTML(item.rating ?? "—")}/5
                </span>
            </div>

            <div class="library-card-info">
                <span>Faculty: ${escapeHTML(item.faculty_name || "—")}</span>
                <span>${formatDate(item.created_at)}</span>
            </div>

            <div class="library-card-actions">
                <button type="button"
                    onclick="openFeedbackDetails(${Number(item.id)})">
                    View Details
                </button>

                <button type="button"
                    onclick="openFeedbackEditModal(${Number(item.id)})">
                    Edit
                </button>

                <button type="button"
                    class="delete-feedback-button"
                    onclick="deleteStudentFeedback(${Number(item.id)})">
                    Delete
                </button>
            </div>
        </article>
    `).join("");

    updateLibraryPagination(filteredSubmissions.length);
}

function updateLibraryPagination(total) {
    const totalPages = Math.max(
        1,
        Math.ceil(total / LIBRARY_PAGE_SIZE)
    );

    updateText(
        "libraryPaginationInfo",
        `Page ${currentLibraryPage} of ${totalPages}`
    );

    const previous = getElement("previousPage");
    const next = getElement("nextPage");

    if (previous) previous.disabled = currentLibraryPage <= 1;
    if (next) next.disabled = currentLibraryPage >= totalPages;

    if (previous) {
        previous.onclick = () => {
            if (currentLibraryPage > 1) {
                currentLibraryPage--;
                renderFeedbackLibrary();
            }
        };
    }

    if (next) {
        next.onclick = () => {
            if (currentLibraryPage < totalPages) {
                currentLibraryPage++;
                renderFeedbackLibrary();
            }
        };
    }
}

/* =========================================================
   FEEDBACK DETAILS MODAL
========================================================= */

function openFeedbackDetails(id) {
    const item = allSubmissions.find(
        submission => Number(submission.id) === Number(id)
    );

    if (!item) return;

    const modal = getElement("feedbackDetailModal");
    const content = getElement("feedbackDetailContent");

    updateText(
        "modalSubject",
        item.subject_name || item.subject || "Feedback Details"
    );

    if (content) {
        const customAnswers = item.custom_answers || [];

        content.innerHTML = `
            <div class="feedback-detail-section">
                <h4>Subject Information</h4>
                <p><strong>Subject:</strong> ${escapeHTML(item.subject_name || item.subject || "—")}</p>
                <p><strong>Faculty:</strong> ${escapeHTML(item.faculty_name || "—")}</p>
                <p><strong>Rating:</strong> ${escapeHTML(item.rating ?? "—")}/5</p>
                <p><strong>Date:</strong> ${formatDate(item.created_at)}</p>
                <p><strong>Anonymous:</strong> ${isAnonymous(item) ? "Yes" : "No"}</p>
            </div>

            <div class="feedback-detail-section">
                <h4>Rating Breakdown</h4>
                <p>Teaching Clarity: ${escapeHTML(item.teaching_clarity ?? "—")}/5</p>
                <p>Syllabus Coverage: ${escapeHTML(item.syllabus_coverage ?? "—")}/5</p>
                <p>Punctuality: ${escapeHTML(item.punctuality ?? "—")}/5</p>
                <p>Doubt Resolution: ${escapeHTML(item.doubt_resolution ?? "—")}/5</p>
            </div>

            <div class="feedback-detail-section">
                <h4>Your Comments</h4>
                <p><strong>What went well:</strong></p>
                <p>${escapeHTML(item.positive_feedback || "No response")}</p>

                <p><strong>What could improve:</strong></p>
                <p>${escapeHTML(item.improvement_feedback || "No response")}</p>

                <p><strong>Additional comments:</strong></p>
                <p>${escapeHTML(item.additional_comments || "No response")}</p>
            </div>

            ${customAnswers.length ? `
                <div class="feedback-detail-section">
                    <h4>Additional Questions</h4>
                    ${customAnswers.map(answer => `
                        <p>
                            <strong>${escapeHTML(answer.field_label)}:</strong>
                            ${escapeHTML(answer.answer || "No response")}
                        </p>
                    `).join("")}
                </div>
            ` : ""}
        `;
    }

    modal?.classList.add("active");
}

function closeFeedbackDetails() {
    getElement("feedbackDetailModal")?.classList.remove("active");
}

/* =========================================================
   FEEDBACK EDIT MODAL
========================================================= */

function createFeedbackEditModal() {
    if (getElement("feedbackEditModal")) return;

    const modal = document.createElement("div");
    modal.id = "feedbackEditModal";
    modal.className = "modal-overlay";

    modal.innerHTML = `
        <div class="modal-content feedback-edit-content">
            <button type="button"
                class="modal-close"
                id="closeFeedbackEditModal">×</button>

            <h2>Edit Your Feedback</h2>
            <p>Update your submitted feedback below.</p>

            <form id="feedbackEditForm">
                <div class="form-group">
                    <label>Teaching Clarity</label>
                    <select id="editTeachingClarity" required>
                        ${[1,2,3,4,5].map(n => `<option value="${n}">${n} / 5</option>`).join("")}
                    </select>
                </div>

                <div class="form-group">
                    <label>Syllabus Coverage</label>
                    <select id="editSyllabusCoverage" required>
                        ${[1,2,3,4,5].map(n => `<option value="${n}">${n} / 5</option>`).join("")}
                    </select>
                </div>

                <div class="form-group">
                    <label>Punctuality</label>
                    <select id="editPunctuality" required>
                        ${[1,2,3,4,5].map(n => `<option value="${n}">${n} / 5</option>`).join("")}
                    </select>
                </div>

                <div class="form-group">
                    <label>Doubt Resolution</label>
                    <select id="editDoubtResolution" required>
                        ${[1,2,3,4,5].map(n => `<option value="${n}">${n} / 5</option>`).join("")}
                    </select>
                </div>

                <div class="form-group">
                    <label>Overall Rating</label>
                    <select id="editOverallRating" required>
                        ${[1,2,3,4,5].map(n => `<option value="${n}">${n} / 5</option>`).join("")}
                    </select>
                </div>

                <div class="form-group">
                    <label>What went well?</label>
                    <textarea id="editPositiveFeedback" rows="3"></textarea>
                </div>

                <div class="form-group">
                    <label>What could improve?</label>
                    <textarea id="editImprovementFeedback" rows="3"></textarea>
                </div>

                <div class="form-group">
                    <label>Additional comments</label>
                    <textarea id="editAdditionalComments" rows="3"></textarea>
                </div>

                <div class="form-group">
                    <label class="checkbox-label">
                        <input type="checkbox" id="editAnonymousFeedback">
                        Submit this feedback anonymously
                    </label>
                </div>

                <div id="editCustomFeedbackFields"></div>

                <div id="feedbackEditMessage" class="auth-message"></div>

                <button type="submit" id="saveEditedFeedbackButton">
                    Save Changes
                </button>
            </form>
        </div>
    `;

    document.body.appendChild(modal);

    getElement("closeFeedbackEditModal")?.addEventListener(
        "click",
        closeFeedbackEditModal
    );

    getElement("feedbackEditForm")?.addEventListener(
        "submit",
        saveEditedFeedback
    );

    modal.addEventListener("click", event => {
        if (event.target === modal) closeFeedbackEditModal();
    });
}

async function openFeedbackEditModal(feedbackId) {
    const item = allSubmissions.find(
        submission => Number(submission.id) === Number(feedbackId)
    );

    if (!item) return;

    editingFeedbackId = feedbackId;
    createFeedbackEditModal();

    const modal = getElement("feedbackEditModal");

    const fields = {
        editTeachingClarity: item.teaching_clarity,
        editSyllabusCoverage: item.syllabus_coverage,
        editPunctuality: item.punctuality,
        editDoubtResolution: item.doubt_resolution,
        editOverallRating: item.rating,
        editPositiveFeedback: item.positive_feedback,
        editImprovementFeedback: item.improvement_feedback,
        editAdditionalComments: item.additional_comments
    };

    Object.entries(fields).forEach(([id, value]) => {
        const element = getElement(id);
        if (element && value !== undefined && value !== null) {
            element.value = value;
        }
    });

    const anonymousToggle = getElement("editAnonymousFeedback");
    if (anonymousToggle) anonymousToggle.checked = isAnonymous(item);

    const customContainer = getElement("editCustomFeedbackFields");

    if (customContainer) {
        try {
            const data = await apiRequest("/student/form-fields");
            const activeFields = data.fields || [];
            const savedAnswers = item.custom_answers || [];

            const savedMap = new Map(
                savedAnswers.map(answer => [
                    String(answer.field_id),
                    answer.answer
                ])
            );

            customContainer.innerHTML = activeFields.length
                ? `
                    <div class="form-section-card">
                        <h3>Additional Questions</h3>
                        ${activeFields.map(field =>
                            renderCustomField(
                                field,
                                savedMap.get(String(field.id)) || ""
                            )
                        ).join("")}
                    </div>
                `
                : "";

        } catch (error) {
            console.error("Edit custom fields:", error);
            customContainer.innerHTML = "";
        }
    }

    getElement("feedbackEditMessage").textContent = "";
    modal.classList.add("active");
}

function closeFeedbackEditModal() {
    getElement("feedbackEditModal")?.classList.remove("active");
    editingFeedbackId = null;
}

async function saveEditedFeedback(event) {
    event.preventDefault();

    if (!editingFeedbackId) return;

    const message = getElement("feedbackEditMessage");
    const button = getElement("saveEditedFeedbackButton");

    const customAnswers = {};

    getElement("feedbackEditForm")
        ?.querySelectorAll("[data-custom-field-id]")
        .forEach(field => {
            customAnswers[field.dataset.customFieldId] =
                field.value.trim();
        });

    const payload = {
        teachingClarity: Number(getElement("editTeachingClarity").value),
        syllabusCoverage: Number(getElement("editSyllabusCoverage").value),
        punctuality: Number(getElement("editPunctuality").value),
        doubtResolution: Number(getElement("editDoubtResolution").value),
        overallRating: Number(getElement("editOverallRating").value),
        positiveFeedback: getElement("editPositiveFeedback").value.trim(),
        improvementFeedback: getElement("editImprovementFeedback").value.trim(),
        additionalComments: getElement("editAdditionalComments").value.trim(),
        anonymousFeedback: getElement("editAnonymousFeedback")?.checked || false,
        customAnswers
    };

    if (button) {
        button.disabled = true;
        button.textContent = "Saving...";
    }

    try {
        const data = await apiRequest(
            `/student/submissions/${editingFeedbackId}`,
            {
                method: "PUT",
                body: JSON.stringify(payload)
            }
        );

        showMessage(
            message,
            data.message || "Feedback updated successfully!",
            "success"
        );

        await loadFeedbackLibrary();

        setTimeout(closeFeedbackEditModal, 700);

    } catch (error) {
        showMessage(message, error.message);

    } finally {
        if (button) {
            button.disabled = false;
            button.textContent = "Save Changes";
        }
    }
}

/* =========================================================
   DELETE FEEDBACK
========================================================= */

async function deleteStudentFeedback(id) {
    const confirmed = window.confirm(
        "Are you sure you want to delete this feedback submission?"
    );

    if (!confirmed) return;

    try {
        const data = await apiRequest(
            `/student/submissions/${id}`,
            { method: "DELETE" }
        );

        window.alert(
            data.message || "Feedback deleted successfully."
        );

        await loadFeedbackLibrary();

    } catch (error) {
        window.alert(error.message);
    }
}

/* =========================================================
   PAGE INITIALIZATION
========================================================= */

document.addEventListener("DOMContentLoaded", async () => {
    await initializeStudentModule();

    if (getElement("studentFeedbackForm")) {
        await loadStudentFeedbackPeriod();
        await loadAdminCreatedFeedbackFields();
    }

    getElement("closeFeedbackModal")
        ?.addEventListener("click", closeFeedbackDetails);

    getElement("feedbackDetailModal")
        ?.addEventListener("click", event => {
            if (event.target.id === "feedbackDetailModal") {
                closeFeedbackDetails();
            }
        });
});
