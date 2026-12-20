
/* =========================================================
   FEEDBACK STUDIO — FACULTY MODULE
   Integrated with backend/facultyRoutes.js
========================================================= */

const FACULTY_API = "/api";

let facultyCommentPage = 1;
const FACULTY_COMMENT_LIMIT = 6;

let facultyCommentsData = [];
let facultyFilteredComments = [];
let facultyInsightSubjects = [];


/* ---------------------------------------------------------
   API HELPER
--------------------------------------------------------- */

async function facultyRequest(endpoint, options = {}) {
    const response = await fetch(`${FACULTY_API}${endpoint}`, {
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


/* ---------------------------------------------------------
   COMMON INITIALIZATION
--------------------------------------------------------- */

async function initializeFaculty() {
    try {
        const data = await facultyRequest("/auth/me");
        const user = data.user || data;

        if (user.role !== "faculty") {
            window.location.href = "../login.html";
            return;
        }

        const name = user.full_name || user.name || "Faculty Member";
        const initial = name.charAt(0).toUpperCase();

        const facultyName = document.getElementById("facultyName");
        const sidebarName = document.getElementById("sidebarName");
        const sidebarAvatar = document.getElementById("sidebarAvatar");
        const topbarAvatar = document.getElementById("topbarAvatar");

        if (facultyName) facultyName.textContent = name;
        if (sidebarName) sidebarName.textContent = name;
        if (sidebarAvatar) sidebarAvatar.textContent = initial;
        if (topbarAvatar) topbarAvatar.textContent = initial;

        const currentDate = document.getElementById("currentDate");

        if (currentDate) {
            currentDate.textContent = new Date().toLocaleDateString(
                "en-IN",
                {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    year: "numeric"
                }
            );
        }

        initializeFacultyLogout();

        if (document.getElementById("facultySubjectCount")) {
            await loadFacultyDashboard();
        }

        if (document.getElementById("insightOverallRating")) {
            await loadFacultyInsights();
        }

    } catch (error) {
        console.error("Faculty initialization:", error);

        window.location.href = "../login.html";
    }
}


/* ---------------------------------------------------------
   LOGOUT
--------------------------------------------------------- */

function initializeFacultyLogout() {
    const logoutButton = document.getElementById("logoutButton");

    if (!logoutButton || logoutButton.dataset.initialized) return;

    logoutButton.dataset.initialized = "true";

    logoutButton.addEventListener("click", async () => {
        try {
            await facultyRequest("/auth/logout", {
                method: "POST"
            });
        } catch (error) {
            console.error("Faculty logout:", error);
        } finally {
            window.location.href = "../login.html";
        }
    });
}


/* ---------------------------------------------------------
   SHARED DISPLAY HELPERS
--------------------------------------------------------- */

function setFacultyValue(id, value) {
    const element = document.getElementById(id);

    if (element) {
        element.textContent =
            value === null || value === undefined ? "—" : value;
    }
}

function formatFacultyRating(value) {
    const rating = Number(value);

    return Number.isFinite(rating) ? rating.toFixed(1) : "—";
}

function escapeFacultyHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}

function facultyRatingStars(value) {
    const rating = Math.max(
        0,
        Math.min(5, Math.round(Number(value) || 0))
    );

    return "★".repeat(rating) + "☆".repeat(5 - rating);
}

function showFacultyMessage(id, message, type = "success") {
    const element = document.getElementById(id);

    if (!element) return;

    element.textContent = message;
    element.className = `auth-message ${type}`;
}


/* ---------------------------------------------------------
   FACULTY DASHBOARD
--------------------------------------------------------- */

async function loadFacultyDashboard() {
    try {
        const data = await facultyRequest("/faculty/dashboard");

        const stats = data.stats || {};

        setFacultyValue("facultySubjectCount", stats.subjectCount ?? 0);

        setFacultyValue(
            "facultyAverageRating",
            formatFacultyRating(stats.averageRating)
        );

        setFacultyValue(
            "facultyResponseCount",
            stats.responseCount ?? 0
        );

        setFacultyValue(
            "facultyRecognition",
            stats.recognition || "—"
        );

        setFacultyValue(
            "facultyRatingDisplay",
            formatFacultyRating(stats.averageRating)
        );

        setFacultyValue(
            "facultyRatingDescription",
            "Your aggregated student feedback rating."
        );

        const stars = document.getElementById("facultyRatingStars");

        if (stars) {
            stars.textContent = facultyRatingStars(stats.averageRating);
        }

        const criteria = data.criteria || {};

        updateFacultyProgress(
            "facultyClarityProgress",
            "facultyClarityRating",
            criteria.teachingClarity
        );

        updateFacultyProgress(
            "facultySyllabusProgress",
            "facultySyllabusRating",
            criteria.syllabusCoverage
        );

        updateFacultyProgress(
            "facultyPunctualityProgress",
            "facultyPunctualityRating",
            criteria.punctuality
        );

        updateFacultyProgress(
            "facultyDoubtProgress",
            "facultyDoubtRating",
            criteria.doubtResolution
        );

        renderFacultySubjects(data.subjects || []);
        renderFacultyRecentFeedback(data.recentFeedback || []);

    } catch (error) {
        console.error("Faculty dashboard:", error);

        showFacultyMessage(
            "facultyDashboardMessage",
            error.message,
            "error"
        );
    }
}


function updateFacultyProgress(barId, valueId, value) {
    const bar = document.getElementById(barId);
    const numericValue = Number(value);

    if (bar) {
        const percentage = Number.isFinite(numericValue)
            ? Math.max(0, Math.min(100, numericValue * 20))
            : 0;

        bar.style.width = `${percentage}%`;
    }

    setFacultyValue(
        valueId,
        Number.isFinite(numericValue)
            ? numericValue.toFixed(1)
            : "—"
    );
}


/* ---------------------------------------------------------
   ASSIGNED SUBJECTS
--------------------------------------------------------- */

function renderFacultySubjects(subjects) {
    const container = document.getElementById("facultySubjectOverview");

    if (!container) return;

    if (!subjects.length) {
        container.innerHTML = `
            <div class="empty-state">
                <span>▤</span>
                <p>No assigned subjects are available yet.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = subjects.map(subject => `
        <div class="faculty-subject-item">
            <div>
                <h3>${escapeFacultyHTML(subject.subject_name)}</h3>

                <p>
                    ${escapeFacultyHTML(subject.subject_code || "")}
                    ${subject.semester
                        ? ` · Semester ${escapeFacultyHTML(subject.semester)}`
                        : ""}
                </p>
            </div>

            <div>
                <strong>
                    ${formatFacultyRating(subject.average_rating)}
                </strong>
                <p>${Number(subject.feedback_count || 0)} responses</p>
            </div>
        </div>
    `).join("");
}


/* ---------------------------------------------------------
   RECENT FEEDBACK
--------------------------------------------------------- */

function renderFacultyRecentFeedback(feedback) {
    const container = document.getElementById("facultyRecentFeedback");

    if (!container) return;

    if (!feedback.length) {
        container.innerHTML = `
            <div class="empty-state">
                <span>♡</span>
                <p>No feedback responses are available yet.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = feedback.map(item => {
        const comments = [
            item.positiveFeedback,
            item.improvementFeedback,
            item.additionalComments
        ].filter(Boolean);

        return `
            <div class="faculty-feedback-item">
                <div>
                    <strong>
                        ${escapeFacultyHTML(item.subject || "Subject")}
                    </strong>

                    <span>${facultyRatingStars(item.rating)}</span>
                </div>

                ${
                    comments.length
                        ? comments.map(comment => `
                            <p>${escapeFacultyHTML(comment)}</p>
                        `).join("")
                        : `<p>No written comment provided.</p>`
                }

                <span>
                    ${escapeFacultyHTML(item.createdAt || "")}
                    · Student feedback
                </span>
            </div>
        `;
    }).join("");
}


/* ---------------------------------------------------------
   FACULTY INSIGHTS PAGE
--------------------------------------------------------- */

async function loadFacultyInsights() {
    try {
        const data = await facultyRequest("/faculty/insights");

        renderFacultyInsights(data);

        facultyInsightSubjects = data.subjects || [];

        populateFacultyInsightFilters(
            facultyInsightSubjects
        );

        initializeFacultyInsightControls();
        initializeFacultyCommentControls();

    } catch (error) {
        console.error("Faculty insights:", error);

        showFacultyMessage(
            "facultyInsightsMessage",
            error.message,
            "error"
        );
    }
}


function renderFacultyInsights(data) {
    const summary = data.summary || {};

    setFacultyValue(
        "insightOverallRating",
        formatFacultyRating(summary.averageRating)
    );

    setFacultyValue(
        "insightResponseCount",
        summary.responseCount ?? 0
    );

    setFacultyValue(
        "insightSubjectsCount",
        summary.subjectCount ?? 0
    );

    setFacultyValue(
        "insightPositiveRate",
        `${Number(summary.positiveRate || 0).toFixed(1)}%`
    );

    const departmentAverage = Number(data.departmentAverage) || 0;

    setFacultyValue(
        "facultyPersonalAverage",
        formatFacultyRating(summary.averageRating)
    );

    setFacultyValue(
        "facultyDepartmentAverage",
        formatFacultyRating(departmentAverage)
    );

    updateComparisonBar(
        "facultyPersonalAverageBar",
        summary.averageRating
    );

    updateComparisonBar(
        "facultyDepartmentAverageBar",
        departmentAverage
    );

    const comparisonInsight =
        document.getElementById("facultyDepartmentInsight");

    if (comparisonInsight) {
        let message = "Your rating is being compared with the department average.";

        if (summary.averageRating > departmentAverage) {
            message = "Your average rating is currently above the department average.";
        } else if (summary.averageRating < departmentAverage) {
            message = "Your average rating is currently below the department average.";
        } else if (summary.averageRating > 0) {
            message = "Your average rating matches the department average.";
        }

        comparisonInsight.innerHTML = `
            <span>✦</span>
            <p>${escapeFacultyHTML(message)}</p>
        `;
    }

    renderFacultyCriteria(data.criteria || {});

    facultyCommentsData = data.comments || [];
    facultyCommentPage = 1;

    filterAndRenderFacultyComments();

    renderFacultyRatingTrend(data.ratingTrend || []);
    renderFacultySubjectComparison(data.subjectComparison || []);
}


/* ---------------------------------------------------------
   COMPARISON BARS
--------------------------------------------------------- */

function updateComparisonBar(id, value) {
    const element = document.getElementById(id);

    if (!element) return;

    const rating = Number(value);

    element.style.width = Number.isFinite(rating)
        ? `${Math.max(0, Math.min(100, rating * 20))}%`
        : "0%";
}


/* ---------------------------------------------------------
   INSIGHT FILTER OPTIONS
--------------------------------------------------------- */

function populateFacultyInsightFilters(subjects) {
    const subjectSelect =
        document.getElementById("facultyInsightSubject");

    const commentSubjectSelect =
        document.getElementById("facultyCommentSubjectFilter");

    const yearSelect =
        document.getElementById("facultyInsightAcademicYear");

    const previousSubject = subjectSelect?.value || "all";
    const previousCommentSubject = commentSubjectSelect?.value || "all";
    const previousYear = yearSelect?.value || "all";

    const uniqueSubjects = [
        ...new Map(subjects.map(subject => [
            String(subject.id),
            subject
        ])).values()
    ];

    if (subjectSelect) {
        subjectSelect.innerHTML = `
            <option value="all">All Assigned Subjects</option>
            ${uniqueSubjects.map(subject => `
                <option value="${subject.id}">
                    ${escapeFacultyHTML(subject.subject_name)}
                </option>
            `).join("")}
        `;

        subjectSelect.value = previousSubject;
    }

    if (commentSubjectSelect) {
        const names = [
            ...new Set(subjects.map(subject => subject.subject_name))
        ];

        commentSubjectSelect.innerHTML = `
            <option value="all">All Subjects</option>
            ${names.map(name => `
                <option value="${escapeFacultyHTML(name)}">
                    ${escapeFacultyHTML(name)}
                </option>
            `).join("")}
        `;

        commentSubjectSelect.value = previousCommentSubject;
    }

    const years = [
        ...new Set(
            subjects
                .map(subject => subject.academic_year)
                .filter(Boolean)
        )
    ];

    if (yearSelect) {
        yearSelect.innerHTML = `
            <option value="all">All Academic Years</option>
            ${years.map(year => `
                <option value="${escapeFacultyHTML(year)}">
                    ${escapeFacultyHTML(year)}
                </option>
            `).join("")}
        `;

        yearSelect.value = previousYear;
    }
}


/* ---------------------------------------------------------
   INSIGHT FILTER CONTROLS
--------------------------------------------------------- */

function initializeFacultyInsightControls() {
    const applyButton =
        document.getElementById("applyFacultyInsightFilters");

    if (!applyButton || applyButton.dataset.initialized) return;

    applyButton.dataset.initialized = "true";

    applyButton.addEventListener("click", async () => {
        const subject =
            document.getElementById("facultyInsightSubject")?.value || "all";

        const semester =
            document.getElementById("facultyInsightSemester")?.value || "all";

        const academicYear =
            document.getElementById("facultyInsightAcademicYear")?.value || "all";

        const query = new URLSearchParams();

        if (subject !== "all") query.set("subject", subject);
        if (semester !== "all") query.set("semester", semester);
        if (academicYear !== "all") {
            query.set("academic_year", academicYear);
        }

        try {
            applyButton.disabled = true;

            const data = await facultyRequest(
                `/faculty/insights?${query.toString()}`
            );

            renderFacultyInsights(data);

            showFacultyMessage(
                "facultyInsightsMessage",
                "Insights updated successfully.",
                "success"
            );

        } catch (error) {
            showFacultyMessage(
                "facultyInsightsMessage",
                error.message,
                "error"
            );
        } finally {
            applyButton.disabled = false;
        }
    });
}


/* ---------------------------------------------------------
   CRITERIA PERFORMANCE
--------------------------------------------------------- */

function renderFacultyCriteria(criteria) {
    const container =
        document.getElementById("facultyCriteriaPerformance");

    if (!container) return;

    const labels = {
        teaching_clarity: "Teaching Clarity",
        syllabus_coverage: "Syllabus Coverage",
        punctuality: "Punctuality",
        doubt_resolution: "Doubt Resolution"
    };

    container.innerHTML = Object.entries(labels).map(([key, label]) => {
        const value = Number(criteria[key]);
        const valid = Number.isFinite(value);

        const percentage = valid
            ? Math.max(0, Math.min(100, value * 20))
            : 0;

        return `
            <div class="criteria-analytics-item">
                <div>
                    <span>${label}</span>
                    <strong>
                        ${valid ? value.toFixed(1) + " / 5" : "—"}
                    </strong>
                </div>

                <div class="criteria-analytics-track">
                    <div
                        class="criteria-analytics-fill"
                        style="width: ${percentage}%"
                    ></div>
                </div>
            </div>
        `;
    }).join("");
}


/* ---------------------------------------------------------
   ANONYMOUS COMMENTS
--------------------------------------------------------- */

function filterAndRenderFacultyComments() {
    const search =
        document.getElementById("facultyCommentSearch");

    const subject =
        document.getElementById("facultyCommentSubjectFilter");

    const type =
        document.getElementById("facultyCommentTypeFilter");

    const searchTerm = (search?.value || "").trim().toLowerCase();
    const subjectValue = subject?.value || "all";
    const typeValue = type?.value || "all";

    facultyFilteredComments = facultyCommentsData.filter(comment => {
        const commentText = String(comment.comment || "").toLowerCase();
        const subjectName = String(comment.subject || "").toLowerCase();

        const matchesSearch =
            commentText.includes(searchTerm) ||
            subjectName.includes(searchTerm);

        const matchesSubject =
            subjectValue === "all" ||
            subjectName === subjectValue.toLowerCase();

        const matchesType =
            typeValue === "all" ||
            comment.type === typeValue;

        return matchesSearch && matchesSubject && matchesType;
    });

    const totalPages = Math.max(
        1,
        Math.ceil(facultyFilteredComments.length / FACULTY_COMMENT_LIMIT)
    );

    facultyCommentPage = Math.min(facultyCommentPage, totalPages);

    displayFacultyCommentPage();
}


function renderFacultyComments(comments) {
    facultyCommentsData = comments || [];
    facultyCommentPage = 1;
    filterAndRenderFacultyComments();
}


function displayFacultyCommentPage() {
    const container =
        document.getElementById("facultyAnonymousComments");

    if (!container) return;

    const total = facultyFilteredComments.length;

    if (!total) {
        container.innerHTML = `
            <div class="empty-state">
                <span>♡</span>
                <p>No anonymous comments match these filters.</p>
            </div>
        `;

        updateFacultyCommentPagination(0);
        return;
    }

    const start = (facultyCommentPage - 1) * FACULTY_COMMENT_LIMIT;

    const visible = facultyFilteredComments.slice(
        start,
        start + FACULTY_COMMENT_LIMIT
    );

    container.innerHTML = visible.map(comment => {
        const title = {
            positive: "Appreciation",
            improvement: "Suggestion",
            additional: "Additional Comment"
        }[comment.type] || "Feedback";

        return `
            <article class="faculty-comment-card">
                <h3>${title}</h3>

                <p>${escapeFacultyHTML(comment.comment)}</p>

                <span>
                    ${escapeFacultyHTML(comment.subject || "Academic Feedback")}
                    · Anonymous
                </span>
            </article>
        `;
    }).join("");

    updateFacultyCommentPagination(total);
}


function updateFacultyCommentPagination(total) {
    const info =
        document.getElementById("facultyCommentPaginationInfo");

    const previous =
        document.getElementById("facultyCommentPreviousPage");

    const next =
        document.getElementById("facultyCommentNextPage");

    const totalPages = Math.max(
        1,
        Math.ceil(total / FACULTY_COMMENT_LIMIT)
    );

    if (info) {
        info.textContent = total
            ? `Page ${facultyCommentPage} of ${totalPages} · ${total} comments`
            : "No comments available";
    }

    if (previous) {
        previous.disabled = facultyCommentPage <= 1;
    }

    if (next) {
        next.disabled = facultyCommentPage >= totalPages;
    }
}


/* ---------------------------------------------------------
   COMMENT SEARCH, FILTERS & PAGINATION
--------------------------------------------------------- */

function initializeFacultyCommentControls() {
    const search =
        document.getElementById("facultyCommentSearch");

    const subject =
        document.getElementById("facultyCommentSubjectFilter");

    const type =
        document.getElementById("facultyCommentTypeFilter");

    const previous =
        document.getElementById("facultyCommentPreviousPage");

    const next =
        document.getElementById("facultyCommentNextPage");

    [search, subject, type].forEach(element => {
        if (!element || element.dataset.initialized) return;

        element.dataset.initialized = "true";

        element.addEventListener(
            element === search ? "input" : "change",
            () => {
                facultyCommentPage = 1;
                filterAndRenderFacultyComments();
            }
        );
    });

    if (previous && !previous.dataset.initialized) {
        previous.dataset.initialized = "true";

        previous.addEventListener("click", () => {
            if (facultyCommentPage > 1) {
                facultyCommentPage--;
                displayFacultyCommentPage();
            }
        });
    }

    if (next && !next.dataset.initialized) {
        next.dataset.initialized = "true";

        next.addEventListener("click", () => {
            const totalPages = Math.ceil(
                facultyFilteredComments.length / FACULTY_COMMENT_LIMIT
            );

            if (facultyCommentPage < totalPages) {
                facultyCommentPage++;
                displayFacultyCommentPage();
            }
        });
    }

    filterAndRenderFacultyComments();
}


/* ---------------------------------------------------------
   RATING TREND CHART
--------------------------------------------------------- */

function renderFacultyRatingTrend(trend) {
    const canvas =
        document.getElementById("facultyRatingTrendChart");

    const empty =
        document.getElementById("facultyRatingTrendEmpty");

    if (!canvas) return;

    if (!trend.length) {
        if (empty) empty.style.display = "block";

        const context = canvas.getContext("2d");
        context.clearRect(0, 0, canvas.width, canvas.height);

        return;
    }

    if (empty) empty.style.display = "none";

    drawFacultyLineChart(
        canvas,
        trend.map(item => item.month || "—"),
        trend.map(item => Number(item.average_rating) || 0)
    );
}


/* ---------------------------------------------------------
   SUBJECT COMPARISON CHART
--------------------------------------------------------- */

function renderFacultySubjectComparison(subjects) {
    const canvas =
        document.getElementById("facultySubjectComparisonChart");

    const empty =
        document.getElementById("facultySubjectComparisonEmpty");

    if (!canvas) return;

    if (!subjects.length) {
        if (empty) empty.style.display = "block";

        const context = canvas.getContext("2d");
        context.clearRect(0, 0, canvas.width, canvas.height);

        return;
    }

    if (empty) empty.style.display = "none";

    drawFacultyBarChart(
        canvas,
        subjects.map(item => item.subject_name || "Subject"),
        subjects.map(item => Number(item.average_rating) || 0)
    );
}


/* ---------------------------------------------------------
   CANVAS SETUP
--------------------------------------------------------- */

function prepareFacultyCanvas(canvas) {
    const width = canvas.clientWidth;

    if (!width) return null;

    const height = 250;
    const ratio = window.devicePixelRatio || 1;

    canvas.width = width * ratio;
    canvas.height = height * ratio;
    canvas.style.height = `${height}px`;

    const context = canvas.getContext("2d");

    context.setTransform(ratio, 0, 0, ratio, 0, 0);

    return { context, width, height };
}


/* ---------------------------------------------------------
   LINE CHART
--------------------------------------------------------- */

function drawFacultyLineChart(canvas, labels, values) {
    const setup = prepareFacultyCanvas(canvas);

    if (!setup) return;

    const { context: ctx, width, height } = setup;

    ctx.clearRect(0, 0, width, height);

    const padding = { left: 38, right: 20, top: 20, bottom: 42 };

    const chartWidth = width - padding.left - padding.right;
    const chartHeight = height - padding.top - padding.bottom;

    ctx.font = "10px DM Sans, sans-serif";
    ctx.fillStyle = "#a08d9c";
    ctx.strokeStyle = "#f1e8ed";
    ctx.lineWidth = 1;

    for (let i = 0; i <= 5; i++) {
        const y = padding.top + chartHeight * i / 5;

        ctx.beginPath();
        ctx.moveTo(padding.left, y);
        ctx.lineTo(width - padding.right, y);
        ctx.stroke();

        ctx.textAlign = "right";
        ctx.fillText(
            (5 - i).toString(),
            padding.left - 9,
            y + 4
        );
    }

    if (!values.length) return;

    const points = values.map((value, index) => {
        const rating = Math.max(0, Math.min(5, Number(value) || 0));

        return {
            x: padding.left + (
                values.length === 1
                    ? chartWidth / 2
                    : chartWidth * index / (values.length - 1)
            ),
            y: padding.top + chartHeight * (1 - rating / 5)
        };
    });

    ctx.strokeStyle = "#a47791";
    ctx.lineWidth = 2.5;
    ctx.beginPath();

    points.forEach((point, index) => {
        if (index === 0) ctx.moveTo(point.x, point.y);
        else ctx.lineTo(point.x, point.y);
    });

    ctx.stroke();

    points.forEach((point, index) => {
        ctx.fillStyle = "#a47791";
        ctx.beginPath();
        ctx.arc(point.x, point.y, 4, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#927e8d";
        ctx.textAlign = "center";

        ctx.fillText(
            String(labels[index] || "").slice(0, 12),
            point.x,
            height - 10
        );
    });
}


/* ---------------------------------------------------------
   BAR CHART
--------------------------------------------------------- */

function drawFacultyBarChart(canvas, labels, values) {
    const setup = prepareFacultyCanvas(canvas);

    if (!setup) return;

    const { context: ctx, width, height } = setup;

    ctx.clearRect(0, 0, width, height);

    const padding = { left: 38, right: 20, top: 20, bottom: 42 };

    const chartWidth = width - padding.left - padding.right;
    const chartHeight = height - padding.top - padding.bottom;

    ctx.strokeStyle = "#f1e8ed";
    ctx.fillStyle = "#a08d9c";
    ctx.font = "10px DM Sans, sans-serif";

    for (let i = 0; i <= 5; i++) {
        const y = padding.top + chartHeight * i / 5;

        ctx.beginPath();
        ctx.moveTo(padding.left, y);
        ctx.lineTo(width - padding.right, y);
        ctx.stroke();

        ctx.textAlign = "right";
        ctx.fillText(
            (5 - i).toString(),
            padding.left - 9,
            y + 4
        );
    }

    if (!values.length) return;

    const slot = chartWidth / values.length;
    const barWidth = Math.min(40, slot * 0.55);

    values.forEach((value, index) => {
        const rating = Math.max(0, Math.min(5, Number(value) || 0));

        const barHeight = rating / 5 * chartHeight;

        const x = padding.left + slot * index + (slot - barWidth) / 2;
        const y = padding.top + chartHeight - barHeight;

        ctx.fillStyle = "#c28ba5";
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, 6);
        ctx.fill();

        ctx.fillStyle = "#76566c";
        ctx.textAlign = "center";

        ctx.fillText(
            rating.toFixed(1),
            x + barWidth / 2,
            y - 7
        );

        ctx.fillStyle = "#9b8997";

        ctx.fillText(
            String(labels[index] || "").slice(0, 10),
            x + barWidth / 2,
            height - 10
        );
    });
}


/* ---------------------------------------------------------
   START FACULTY MODULE
--------------------------------------------------------- */

document.addEventListener("DOMContentLoaded", initializeFaculty);
