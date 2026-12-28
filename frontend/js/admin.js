
/* =========================================================
   FEEDBACK STUDIO — ADMIN MODULE
========================================================= */

const ADMIN_API = "/api";

async function adminRequest(endpoint, options = {}) {
    const response = await fetch(`${ADMIN_API}${endpoint}`, {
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
   COMMON ADMIN INITIALIZATION
--------------------------------------------------------- */

async function initializeAdmin() {
    try {
        const data = await adminRequest("/auth/me");
        const user = data.user || data;

        if (user.role !== "admin") {
            window.location.href = "../login.html";
            return;
        }

        const name =
            user.full_name ||
            user.name ||
            "Administrator";

        const avatar = name.charAt(0).toUpperCase();

        const sidebarName = document.getElementById("sidebarName");
        const sidebarAvatar = document.getElementById("sidebarAvatar");
        const topbarAvatar = document.getElementById("topbarAvatar");

        if (sidebarName) sidebarName.textContent = name;
        if (sidebarAvatar) sidebarAvatar.textContent = avatar;
        if (topbarAvatar) topbarAvatar.textContent = avatar;

        const currentDate = document.getElementById("currentDate");

        if (currentDate) {
            currentDate.textContent =
                new Date().toLocaleDateString("en-IN", {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    year: "numeric"
                });
        }

        initializeAdminLogout();

        if (document.getElementById("adminTotalStudents")) {
            await loadAdminDashboard();
        }

    } catch (error) {
        console.error("Admin initialization:", error);

        if (error.message.toLowerCase().includes("unauthorized")) {
            window.location.href = "../login.html";
        }
    }
}


/* ---------------------------------------------------------
   ADMIN LOGOUT
--------------------------------------------------------- */

function initializeAdminLogout() {
    const logoutButton = document.getElementById("logoutButton");

    if (!logoutButton) return;

    logoutButton.addEventListener("click", async () => {
        try {
            await adminRequest("/auth/logout", {
                method: "POST"
            });
        } catch (error) {
            console.error("Logout error:", error);
        } finally {
            window.location.href = "../login.html";
        }
    });
}


/* ---------------------------------------------------------
   ADMIN DASHBOARD
--------------------------------------------------------- */

async function loadAdminDashboard() {
    try {
        const data = await adminRequest("/admin/dashboard");

        const stats = data.stats || {};

        setAdminValue("adminTotalStudents", stats.totalStudents);
        setAdminValue("adminTotalFaculty", stats.totalFaculty);
        setAdminValue("adminTotalSubjects", stats.totalSubjects);
        setAdminValue("adminTotalFeedback", stats.totalFeedback);

        setAdminValue(
            "adminParticipationRate",
            formatAdminPercentage(stats.participationRate)
        );

        setAdminValue("adminSubmittedCount", stats.submittedFeedback);
        setAdminValue("adminPendingCount", stats.pendingFeedback);

        setAdminValue(
            "adminAverageRating",
            formatAdminRating(stats.averageRating)
        );

        const progress = document.getElementById("adminRatingProgress");

        if (progress) {
            const rating = Number(stats.averageRating) || 0;
            progress.style.width =
                `${Math.min(100, Math.max(0, rating / 5 * 100))}%`;
        }

        renderAdminRecentFeedback(data.recentFeedback || []);
        renderAdminDepartmentInsights(data.departmentInsights || []);

    } catch (error) {
        console.error("Admin dashboard:", error);
    }
}


/* ---------------------------------------------------------
   SHARED DISPLAY HELPERS
--------------------------------------------------------- */

function setAdminValue(id, value) {
    const element = document.getElementById(id);

    if (element) {
        element.textContent =
            value === null || value === undefined ? "—" : value;
    }
}

function formatAdminPercentage(value) {
    if (value === null || value === undefined) return "—";

    return `${Number(value).toFixed(1)}%`;
}

function formatAdminRating(value) {
    if (value === null || value === undefined) return "—";

    return `${Number(value).toFixed(1)} / 5`;
}

function escapeAdminHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}


/* ---------------------------------------------------------
   RECENT FEEDBACK
--------------------------------------------------------- */

function renderAdminRecentFeedback(feedback) {
    const container = document.getElementById("adminRecentFeedback");

    if (!container) return;

    if (!feedback.length) {
        container.innerHTML = `
            <tr>
                <td colspan="5">
                    No feedback submissions available yet.
                </td>
            </tr>
        `;
        return;
    }

    container.innerHTML = feedback.map(item => `
        <tr>
            <td>${escapeAdminHTML(item.student_name || "Anonymous")}</td>
            <td>${escapeAdminHTML(item.subject_name || item.subject || "—")}</td>
            <td>${escapeAdminHTML(item.faculty_name || "—")}</td>
            <td>${escapeAdminHTML(item.rating ?? "—")} / 5</td>
            <td>${escapeAdminHTML(item.created_at || "—")}</td>
        </tr>
    `).join("");
}


/* ---------------------------------------------------------
   DEPARTMENT INSIGHTS
--------------------------------------------------------- */

function renderAdminDepartmentInsights(departments) {
    const container = document.getElementById("adminDepartmentInsights");

    if (!container) return;

    if (!departments.length) {
        container.innerHTML = `
            <div class="empty-state">
                <span>✦</span>
                <p>Department insights will appear here.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = departments.map(department => {
        const rating = Number(department.averageRating) || 0;
        const width = Math.max(0, Math.min(100, rating * 20));

        return `
            <div class="department-insight-item">
                <div>
                    <strong>${escapeAdminHTML(department.department_name)}</strong>
                    <span>${rating.toFixed(1)} / 5</span>
                </div>

                <div class="progress-track">
                    <div class="progress-fill" style="width: ${width}%"></div>
                </div>
            </div>
        `;
    }).join("");
}


/* ---------------------------------------------------------
   PAGE INITIALIZATION
--------------------------------------------------------- */

document.addEventListener("DOMContentLoaded", initializeAdmin);

// =============================================
// ADMIN STUDENT MANAGEMENT
// =============================================

const studentManagementAPI = "/api/admin";

let managedStudents = [];
let studentCurrentPage = 1;
let studentTotalPages = 1;
let studentDepartments = [];

async function studentManagementRequest(endpoint, options = {}) {
    const response = await fetch(`${studentManagementAPI}${endpoint}`, {
        credentials: "include",
        headers: {
            "Content-Type": "application/json",
            ...(options.headers || {})
        },
        ...options
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(data.message || "Something went wrong.");
    }

    return data;
}

function studentManagementMessage(message, isError = false) {
    const element = document.getElementById("studentFormMessage");

    if (!element) return;

    element.textContent = message;
    element.className = isError
        ? "form-message error"
        : "form-message success";
}

function openStudentModal() {
    const modal = document.getElementById("studentModal");
    if (modal) modal.classList.add("active");
}

function closeStudentModal() {
    const modal = document.getElementById("studentModal");
    if (modal) modal.classList.remove("active");

    document.getElementById("studentForm")?.reset();

    const editId = document.getElementById("editStudentId");
    if (editId) editId.value = "";

    studentManagementMessage("");
}

function closeStudentDetailsModal() {
    document.getElementById("studentDetailsModal")
        ?.classList.remove("active");
}

function escapeStudentHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

function populateStudentDepartmentOptions() {
    const departmentSelect = document.getElementById("studentDepartment");
    const filterSelect = document.getElementById("studentDepartmentFilter");

    if (departmentSelect) {
        departmentSelect.innerHTML = `
            <option value="">Select department</option>
            ${studentDepartments.map(department => `
                <option value="${department.id}">
                    ${escapeStudentHTML(department.department_name)}
                </option>
            `).join("")}
        `;
    }

    if (filterSelect) {
        const selectedValue = filterSelect.value;

        filterSelect.innerHTML = `
            <option value="">All Departments</option>
            ${studentDepartments.map(department => `
                <option value="${department.id}">
                    ${escapeStudentHTML(department.department_name)}
                </option>
            `).join("")}
        `;

        filterSelect.value = selectedValue;
    }
}

async function loadAdminStudents() {
    const tableBody = document.getElementById("studentsTableBody");

    if (!tableBody) return;

    tableBody.innerHTML = `
        <tr>
            <td colspan="7">Loading students...</td>
        </tr>
    `;

    try {
        const search = document.getElementById("studentSearch")?.value || "";
        const department = document.getElementById("studentDepartmentFilter")?.value || "";
        const semester = document.getElementById("studentSemesterFilter")?.value || "";
        const status = document.getElementById("studentStatusFilter")?.value || "";

        const query = new URLSearchParams({
            page: studentCurrentPage,
            limit: 10,
            search,
            department,
            semester,
            status
        });

        const data = await studentManagementRequest(
            `/students?${query.toString()}`
        );

        managedStudents = data.students || [];
        studentTotalPages = data.totalPages || 1;
        studentDepartments = data.departments || studentDepartments;

        populateStudentDepartmentOptions();
        renderAdminStudents(managedStudents);
        updateStudentManagementStats(data);

    } catch (error) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="7">${escapeStudentHTML(error.message)}</td>
            </tr>
        `;
    }
}

function renderAdminStudents(students) {
    const tableBody = document.getElementById("studentsTableBody");

    if (!tableBody) return;

    if (!students.length) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="7">No students found.</td>
            </tr>
        `;
        updateStudentPagination(0);
        return;
    }

    tableBody.innerHTML = students.map(student => {
        const id = student.user_id ?? student.id;
        const active = Number(student.is_active) === 1;

        return `
            <tr>
                <td>
                    <div class="table-person">
                        <strong>${escapeStudentHTML(student.full_name)}</strong>
                        <span>${escapeStudentHTML(student.email)}</span>
                    </div>
                </td>
                <td>${escapeStudentHTML(student.roll_number)}</td>
                <td>${escapeStudentHTML(student.department_name || "—")}</td>
                <td>${escapeStudentHTML(student.semester || "—")}</td>
                <td>
                    <span class="status-badge ${active ? "active" : "inactive"}">
                        ${active ? "Active" : "Inactive"}
                    </span>
                </td>
                <td>
                    <div class="table-actions">
                        <button type="button" data-student-action="details"
                            data-id="${id}" title="View details">View</button>
                        <button type="button" data-student-action="edit"
                            data-id="${id}" title="Edit student">Edit</button>
                        <button type="button" data-student-action="status"
                            data-id="${id}" data-active="${active ? "1" : "0"}">
                            ${active ? "Deactivate" : "Activate"}
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join("");

    updateStudentPagination(managedStudents.length);
}

function updateStudentManagementStats(data) {
    const total = data.total ?? 0;
    const active = managedStudents.filter(
        student => Number(student.is_active) === 1
    ).length;
    const inactive = managedStudents.filter(
        student => Number(student.is_active) !== 1
    ).length;

    const totalElement = document.getElementById("studentTotalCount");
    const activeElement = document.getElementById("studentActiveCount");
    const inactiveElement = document.getElementById("studentInactiveCount");
    const departmentElement = document.getElementById("studentDepartmentCount");

    if (totalElement) totalElement.textContent = total;
    if (activeElement) activeElement.textContent = active;
    if (inactiveElement) inactiveElement.textContent = inactive;
    if (departmentElement) {
        departmentElement.textContent = studentDepartments.length;
    }
}

function updateStudentPagination(count) {
    const info = document.getElementById("studentPaginationInfo");
    const previous = document.getElementById("studentPreviousPage");
    const next = document.getElementById("studentNextPage");

    if (info) {
        info.textContent = `Page ${studentCurrentPage} of ${studentTotalPages}`;
    }

    if (previous) previous.disabled = studentCurrentPage <= 1;
    if (next) next.disabled = studentCurrentPage >= studentTotalPages;
}

async function openStudentDetails(id) {
    const modal = document.getElementById("studentDetailsModal");
    const content = document.getElementById("studentDetailsContent");

    if (!modal || !content) return;

    content.innerHTML = "Loading student details...";
    modal.classList.add("active");

    try {
        const data = await studentManagementRequest(`/students/${id}`);
        const student = data.student || data;

        content.innerHTML = `
            <div class="details-grid">
                <div><span>Full Name</span><strong>${escapeStudentHTML(student.full_name)}</strong></div>
                <div><span>Roll Number</span><strong>${escapeStudentHTML(student.roll_number)}</strong></div>
                <div><span>Email</span><strong>${escapeStudentHTML(student.email)}</strong></div>
                <div><span>Department</span><strong>${escapeStudentHTML(student.department_name || "—")}</strong></div>
                <div><span>Semester</span><strong>${escapeStudentHTML(student.semester || "—")}</strong></div>
                <div><span>Status</span><strong>${Number(student.is_active) === 1 ? "Active" : "Inactive"}</strong></div>
                <div><span>Feedback Submitted</span><strong>${escapeStudentHTML(student.feedback_count ?? 0)}</strong></div>
                <div><span>Average Rating</span><strong>${escapeStudentHTML(student.average_rating ?? "—")}</strong></div>
            </div>
        `;

    } catch (error) {
        content.textContent = error.message;
    }
}

async function editAdminStudent(id) {
    try {
        const data = await studentManagementRequest(`/students/${id}`);
        const student = data.student || data;

        document.getElementById("editStudentId").value =
            student.user_id ?? student.id;

        document.getElementById("studentFullName").value =
            student.full_name || "";

        document.getElementById("studentRollNumber").value =
            student.roll_number || "";

        document.getElementById("studentEmail").value =
            student.email || "";

        document.getElementById("studentDepartment").value =
            student.department_id || "";

        document.getElementById("studentSemester").value =
            student.semester || "";

        const title = document.querySelector("#studentModal .modal-title");
        if (title) title.textContent = "Edit Student";

        studentManagementMessage("");
        openStudentModal();

    } catch (error) {
        alert(error.message);
    }
}

async function saveAdminStudent(event) {
    event.preventDefault();

    const id = document.getElementById("editStudentId")?.value;

    const studentData = {
        full_name: document.getElementById("studentFullName").value.trim(),
        roll_number: document.getElementById("studentRollNumber").value.trim(),
        email: document.getElementById("studentEmail").value.trim(),
        department_id: Number(document.getElementById("studentDepartment").value),
        semester: Number(document.getElementById("studentSemester").value)
    };

    if (
        !studentData.full_name ||
        !studentData.roll_number ||
        !studentData.email ||
        !studentData.department_id ||
        !studentData.semester
    ) {
        studentManagementMessage("Please complete all student details.", true);
        return;
    }

    const saveButton = document.getElementById("saveStudentButton");
    if (saveButton) saveButton.disabled = true;

    try {
        await studentManagementRequest(
            id ? `/students/${id}` : "/students",
            {
                method: id ? "PUT" : "POST",
                body: JSON.stringify(studentData)
            }
        );

        studentManagementMessage(
            id ? "Student updated successfully." : "Student added successfully."
        );

        await loadAdminStudents();

        setTimeout(closeStudentModal, 700);

    } catch (error) {
        studentManagementMessage(error.message, true);
    } finally {
        if (saveButton) saveButton.disabled = false;
    }
}

async function changeAdminStudentStatus(id, currentlyActive) {
    const action = currentlyActive ? "deactivate" : "activate";

    if (!confirm(`Are you sure you want to ${action} this student?`)) {
        return;
    }

    try {
        await studentManagementRequest(`/students/${id}/status`, {
            method: "PATCH",
            body: JSON.stringify({
                is_active: currentlyActive ? 0 : 1
            })
        });

        await loadAdminStudents();

    } catch (error) {
        alert(error.message);
    }
}

document.addEventListener("DOMContentLoaded", () => {
    if (!document.getElementById("studentsTableBody")) return;

    loadAdminStudents();

    document.getElementById("addStudentButton")
        ?.addEventListener("click", () => {
            document.getElementById("studentForm")?.reset();
            document.getElementById("editStudentId").value = "";

            const title = document.querySelector("#studentModal .modal-title");
            if (title) title.textContent = "Add New Student";

            studentManagementMessage("");
            openStudentModal();
        });

    document.getElementById("studentForm")
        ?.addEventListener("submit", saveAdminStudent);

    document.getElementById("studentSearch")
        ?.addEventListener("input", () => {
            studentCurrentPage = 1;
            loadAdminStudents();
        });

    [
        "studentDepartmentFilter",
        "studentSemesterFilter",
        "studentStatusFilter"
    ].forEach(id => {
        document.getElementById(id)?.addEventListener("change", () => {
            studentCurrentPage = 1;
            loadAdminStudents();
        });
    });

    document.getElementById("studentPreviousPage")
        ?.addEventListener("click", () => {
            if (studentCurrentPage > 1) {
                studentCurrentPage--;
                loadAdminStudents();
            }
        });

    document.getElementById("studentNextPage")
        ?.addEventListener("click", () => {
            if (studentCurrentPage < studentTotalPages) {
                studentCurrentPage++;
                loadAdminStudents();
            }
        });

    document.getElementById("closeStudentModal")
        ?.addEventListener("click", closeStudentModal);

    document.getElementById("cancelStudentModal")
        ?.addEventListener("click", closeStudentModal);

    document.getElementById("closeStudentDetailsModal")
        ?.addEventListener("click", closeStudentDetailsModal);

    document.getElementById("studentsTableBody")
        ?.addEventListener("click", event => {
            const button = event.target.closest("[data-student-action]");
            if (!button) return;

            const id = button.dataset.id;
            const action = button.dataset.studentAction;

            if (action === "details") openStudentDetails(id);
            if (action === "edit") editAdminStudent(id);

            if (action === "status") {
                changeAdminStudentStatus(
                    id,
                    button.dataset.active === "1"
                );
            }
        });
});

// =============================================
// ADMIN FACULTY MANAGEMENT
// =============================================

let managedFaculty = [];
let facultyCurrentPage = 1;
let facultyTotalPages = 1;
let facultyDepartments = [];

async function facultyManagementRequest(endpoint, options = {}) {
    const response = await fetch(`/api/admin${endpoint}`, {
        credentials: "include",
        headers: {
            "Content-Type": "application/json",
            ...(options.headers || {})
        },
        ...options
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(data.message || "Something went wrong.");
    }

    return data;
}

function facultyManagementMessage(message, isError = false) {
    const element = document.getElementById("facultyFormMessage");

    if (!element) return;

    element.textContent = message;
    element.className = isError
        ? "form-message error"
        : "form-message success";
}

function openFacultyModal() {
    document.getElementById("facultyModal")
        ?.classList.add("active");
}

function closeFacultyModal() {
    document.getElementById("facultyModal")
        ?.classList.remove("active");

    document.getElementById("facultyForm")?.reset();

    const editId = document.getElementById("editFacultyId");
    if (editId) editId.value = "";

    facultyManagementMessage("");
}

function closeFacultyDetailsModal() {
    document.getElementById("facultyDetailsModal")
        ?.classList.remove("active");
}

function populateFacultyDepartmentOptions() {
    const departmentSelect =
        document.getElementById("facultyDepartment");

    const filterSelect =
        document.getElementById("facultyDepartmentFilter");

    if (departmentSelect) {
        departmentSelect.innerHTML = `
            <option value="">Select department</option>
            ${facultyDepartments.map(department => `
                <option value="${department.id}">
                    ${escapeAdminHTML(department.department_name)}
                </option>
            `).join("")}
        `;
    }

    if (filterSelect) {
        const selected = filterSelect.value;

        filterSelect.innerHTML = `
            <option value="">All Departments</option>
            ${facultyDepartments.map(department => `
                <option value="${department.id}">
                    ${escapeAdminHTML(department.department_name)}
                </option>
            `).join("")}
        `;

        filterSelect.value = selected;
    }
}

async function loadAdminFaculty() {
    const tableBody = document.getElementById("facultyTableBody");

    if (!tableBody) return;

    tableBody.innerHTML = `
        <tr><td colspan="7">Loading faculty members...</td></tr>
    `;

    try {
        const search =
            document.getElementById("facultySearch")?.value || "";

        const department =
            document.getElementById("facultyDepartmentFilter")?.value || "";

        const designation =
            document.getElementById("facultyDesignationFilter")?.value || "";

        const status =
            document.getElementById("facultyStatusFilter")?.value || "";

        const query = new URLSearchParams({
            page: facultyCurrentPage,
            limit: 10,
            search,
            department,
            designation,
            status
        });

        const data = await facultyManagementRequest(
            `/faculty?${query.toString()}`
        );

        managedFaculty = data.faculty || [];
        facultyTotalPages = data.totalPages || 1;
        facultyDepartments = data.departments || facultyDepartments;

        populateFacultyDepartmentOptions();
        renderAdminFaculty(managedFaculty);
        updateFacultyManagementStats(data);

    } catch (error) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="7">
                    ${escapeAdminHTML(error.message)}
                </td>
            </tr>
        `;
    }
}

function renderAdminFaculty(facultyList) {
    const tableBody = document.getElementById("facultyTableBody");

    if (!tableBody) return;

    if (!facultyList.length) {
        tableBody.innerHTML = `
            <tr><td colspan="7">No faculty members found.</td></tr>
        `;

        updateFacultyPagination();
        return;
    }

    tableBody.innerHTML = facultyList.map(faculty => {
        const id = faculty.user_id ?? faculty.id;
        const active = Number(faculty.is_active) === 1;

        return `
            <tr>
                <td>
                    <div class="table-person">
                        <strong>${escapeAdminHTML(faculty.full_name)}</strong>
                        <span>${escapeAdminHTML(faculty.employee_id)}</span>
                    </div>
                </td>

                <td>${escapeAdminHTML(faculty.employee_id)}</td>

                <td>${escapeAdminHTML(faculty.department_name || "—")}</td>

                <td>${escapeAdminHTML(faculty.designation || "—")}</td>

                <td>${escapeAdminHTML(faculty.email || "—")}</td>

                <td>
                    <span class="status-badge ${active ? "active" : "inactive"}">
                        ${active ? "Active" : "Inactive"}
                    </span>
                </td>

                <td>
                    <div class="table-actions">
                        <button type="button"
                            data-faculty-action="details"
                            data-id="${id}">View</button>

                        <button type="button"
                            data-faculty-action="edit"
                            data-id="${id}">Edit</button>

                        <button type="button"
                            data-faculty-action="status"
                            data-id="${id}"
                            data-active="${active ? "1" : "0"}">
                            ${active ? "Deactivate" : "Activate"}
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join("");

    updateFacultyPagination();
}

function updateFacultyManagementStats(data) {
    const total = data.total ?? 0;

    const active = managedFaculty.filter(
        faculty => Number(faculty.is_active) === 1
    ).length;

    const inactive = managedFaculty.filter(
        faculty => Number(faculty.is_active) !== 1
    ).length;

    setAdminValue("facultyTotalCount", total);
    setAdminValue("facultyActiveCount", active);
    setAdminValue("facultyInactiveCount", inactive);
    setAdminValue("facultyDepartmentCount", facultyDepartments.length);
}

function updateFacultyPagination() {
    const info = document.getElementById("facultyPaginationInfo");
    const previous = document.getElementById("facultyPreviousPage");
    const next = document.getElementById("facultyNextPage");

    if (info) {
        info.textContent =
            `Page ${facultyCurrentPage} of ${facultyTotalPages}`;
    }

    if (previous) {
        previous.disabled = facultyCurrentPage <= 1;
    }

    if (next) {
        next.disabled = facultyCurrentPage >= facultyTotalPages;
    }
}

async function openFacultyDetails(id) {
    const modal = document.getElementById("facultyDetailsModal");
    const content = document.getElementById("facultyDetailsContent");

    if (!modal || !content) return;

    content.innerHTML = "Loading faculty details...";
    modal.classList.add("active");

    try {
        const data = await facultyManagementRequest(`/faculty/${id}`);
        const faculty = data.faculty || data;

        content.innerHTML = `
            <div class="details-grid">
                <div>
                    <span>Full Name</span>
                    <strong>${escapeAdminHTML(faculty.full_name)}</strong>
                </div>

                <div>
                    <span>Employee ID</span>
                    <strong>${escapeAdminHTML(faculty.employee_id)}</strong>
                </div>

                <div>
                    <span>Email</span>
                    <strong>${escapeAdminHTML(faculty.email)}</strong>
                </div>

                <div>
                    <span>Department</span>
                    <strong>${escapeAdminHTML(faculty.department_name || "—")}</strong>
                </div>

                <div>
                    <span>Designation</span>
                    <strong>${escapeAdminHTML(faculty.designation || "—")}</strong>
                </div>

                <div>
                    <span>Status</span>
                    <strong>${Number(faculty.is_active) === 1 ? "Active" : "Inactive"}</strong>
                </div>

                <div>
                    <span>Feedback Responses</span>
                    <strong>${escapeAdminHTML(faculty.feedback_count ?? 0)}</strong>
                </div>

                <div>
                    <span>Average Rating</span>
                    <strong>${escapeAdminHTML(faculty.average_rating ?? "—")}</strong>
                </div>
            </div>
        `;

    } catch (error) {
        content.textContent = error.message;
    }
}

async function editAdminFaculty(id) {
    try {
        const data = await facultyManagementRequest(`/faculty/${id}`);
        const faculty = data.faculty || data;

        document.getElementById("editFacultyId").value =
            faculty.user_id ?? faculty.id;

        document.getElementById("facultyFullName").value =
            faculty.full_name || "";

        document.getElementById("facultyEmployeeId").value =
            faculty.employee_id || "";

        document.getElementById("facultyEmail").value =
            faculty.email || "";

        document.getElementById("facultyDepartment").value =
            faculty.department_id || "";

        document.getElementById("facultyDesignation").value =
            faculty.designation || "";

        const title = document.getElementById("facultyModalTitle");

        if (title) title.textContent = "Edit Faculty";

        facultyManagementMessage("");
        openFacultyModal();

    } catch (error) {
        alert(error.message);
    }
}

async function saveAdminFaculty(event) {
    event.preventDefault();

    const id = document.getElementById("editFacultyId")?.value;

    const facultyData = {
        full_name: document.getElementById("facultyFullName").value.trim(),
        employee_id: document.getElementById("facultyEmployeeId").value.trim(),
        email: document.getElementById("facultyEmail").value.trim(),
        department_id: Number(
            document.getElementById("facultyDepartment").value
        ),
        designation: document.getElementById("facultyDesignation").value
    };

    if (
        !facultyData.full_name ||
        !facultyData.employee_id ||
        !facultyData.email ||
        !facultyData.department_id ||
        !facultyData.designation
    ) {
        facultyManagementMessage(
            "Please complete all faculty details.",
            true
        );
        return;
    }

    const saveButton = document.getElementById("saveFacultyButton");

    if (saveButton) saveButton.disabled = true;

    try {
        const result = await facultyManagementRequest(
            id ? `/faculty/${id}` : "/faculty",
            {
                method: id ? "PUT" : "POST",
                body: JSON.stringify(facultyData)
            }
        );

        facultyManagementMessage(
            id
                ? "Faculty details updated successfully."
                : "Faculty member added successfully."
        );

        // Keep the temporary password available for later display.
        if (!id && result.temporaryPassword) {
            console.info("Temporary faculty password was generated.");
        }

        await loadAdminFaculty();

        setTimeout(closeFacultyModal, 700);

    } catch (error) {
        facultyManagementMessage(error.message, true);
    } finally {
        if (saveButton) saveButton.disabled = false;
    }
}

async function changeAdminFacultyStatus(id, currentlyActive) {
    const action = currentlyActive ? "deactivate" : "activate";

    if (!confirm(`Are you sure you want to ${action} this faculty account?`)) {
        return;
    }

    try {
        await facultyManagementRequest(`/faculty/${id}/status`, {
            method: "PATCH",
            body: JSON.stringify({
                is_active: currentlyActive ? 0 : 1
            })
        });

        await loadAdminFaculty();

    } catch (error) {
        alert(error.message);
    }
}


// =============================================
// FACULTY PAGE EVENT LISTENERS
// =============================================

document.addEventListener("DOMContentLoaded", () => {
    if (!document.getElementById("facultyTableBody")) return;

    loadAdminFaculty();

    document.getElementById("addFacultyButton")
        ?.addEventListener("click", () => {
            document.getElementById("facultyForm")?.reset();
            document.getElementById("editFacultyId").value = "";

            const title = document.getElementById("facultyModalTitle");

            if (title) title.textContent = "Add New Faculty";

            facultyManagementMessage("");
            openFacultyModal();
        });

    document.getElementById("facultyForm")
        ?.addEventListener("submit", saveAdminFaculty);

    document.getElementById("facultySearch")
        ?.addEventListener("input", () => {
            facultyCurrentPage = 1;
            loadAdminFaculty();
        });

    [
        "facultyDepartmentFilter",
        "facultyDesignationFilter",
        "facultyStatusFilter"
    ].forEach(id => {
        document.getElementById(id)?.addEventListener("change", () => {
            facultyCurrentPage = 1;
            loadAdminFaculty();
        });
    });

    document.getElementById("facultyPreviousPage")
        ?.addEventListener("click", () => {
            if (facultyCurrentPage > 1) {
                facultyCurrentPage--;
                loadAdminFaculty();
            }
        });

    document.getElementById("facultyNextPage")
        ?.addEventListener("click", () => {
            if (facultyCurrentPage < facultyTotalPages) {
                facultyCurrentPage++;
                loadAdminFaculty();
            }
        });

    document.getElementById("closeFacultyModal")
        ?.addEventListener("click", closeFacultyModal);

    document.getElementById("cancelFacultyModal")
        ?.addEventListener("click", closeFacultyModal);

    document.getElementById("closeFacultyDetailsModal")
        ?.addEventListener("click", closeFacultyDetailsModal);

    document.getElementById("facultyTableBody")
        ?.addEventListener("click", event => {
            const button = event.target.closest("[data-faculty-action]");

            if (!button) return;

            const id = button.dataset.id;
            const action = button.dataset.facultyAction;

            if (action === "details") {
                openFacultyDetails(id);
            }

            if (action === "edit") {
                editAdminFaculty(id);
            }

            if (action === "status") {
                changeAdminFacultyStatus(
                    id,
                    button.dataset.active === "1"
                );
            }
        });
});

// =============================================
// ADMIN DEPARTMENT MANAGEMENT
// =============================================

let managedDepartments = [];

async function loadAdminDepartments() {
    const grid = document.getElementById("departmentGrid");
    if (!grid) return;

    grid.innerHTML = `
        <div class="admin-loading-state">
            <span>✦</span>
            <p>Loading departments...</p>
        </div>
    `;

    try {
        const data = await adminRequest("/admin/departments");
        managedDepartments = data.departments || [];
        renderAdminDepartments(managedDepartments);
    } catch (error) {
        grid.innerHTML = `
            <div class="empty-state">
                <span>✦</span>
                <p>${escapeAdminHTML(error.message)}</p>
            </div>
        `;
    }
}

function renderAdminDepartments(departments) {
    const grid = document.getElementById("departmentGrid");
    if (!grid) return;

    if (!departments.length) {
        grid.innerHTML = `
            <div class="empty-state">
                <span>✦</span>
                <p>No departments available yet.</p>
                <small>Add your first department to get started.</small>
            </div>
        `;
        return;
    }

    grid.innerHTML = departments.map(department => `
        <article class="department-management-card">
            <div class="department-card-heading">
                <div>
                    <h3>${escapeAdminHTML(department.department_name)}</h3>
                    <span class="department-card-code">
                        ${escapeAdminHTML(department.department_code)}
                    </span>
                </div>
                <span class="department-card-symbol">✦</span>
            </div>

            <div class="department-card-stats">
                <div>
                    <strong>${department.student_count ?? 0}</strong>
                    <span>Students</span>
                </div>
                <div>
                    <strong>${department.faculty_count ?? 0}</strong>
                    <span>Faculty</span>
                </div>
                <div>
                    <strong>${department.subject_count ?? 0}</strong>
                    <span>Subjects</span>
                </div>
            </div>

            <div class="department-card-actions">
                <button type="button"
                    data-department-action="edit"
                    data-id="${department.id}">Edit</button>

                <button type="button"
                    data-department-action="delete"
                    data-id="${department.id}">Delete</button>
            </div>
        </article>
    `).join("");
}

function openDepartmentModal() {
    document.getElementById("departmentModal")
        ?.classList.add("active");
}

function closeDepartmentModal() {
    document.getElementById("departmentModal")
        ?.classList.remove("active");

    document.getElementById("departmentForm")?.reset();

    const editId = document.getElementById("editDepartmentId");
    if (editId) editId.value = "";

    const message = document.getElementById("departmentFormMessage");
    if (message) message.textContent = "";
}

async function saveAdminDepartment(event) {
    event.preventDefault();

    const id = document.getElementById("editDepartmentId")?.value;

    const departmentData = {
        department_name: document
            .getElementById("departmentName").value.trim(),

        department_code: document
            .getElementById("departmentCode").value.trim().toUpperCase()
    };

    if (!departmentData.department_name || !departmentData.department_code) {
        setAdminValue("departmentFormMessage", "Complete all department details.");
        return;
    }

    const button = document.getElementById("saveDepartmentButton");
    if (button) button.disabled = true;

    try {
        await adminRequest(
            id ? `/admin/departments/${id}` : "/admin/departments",
            {
                method: id ? "PUT" : "POST",
                body: JSON.stringify(departmentData)
            }
        );

        setAdminValue("departmentFormMessage", "Department saved successfully.");

        await loadAdminDepartments();

        setTimeout(closeDepartmentModal, 700);
    } catch (error) {
        setAdminValue("departmentFormMessage", error.message);
    } finally {
        if (button) button.disabled = false;
    }
}

function editAdminDepartment(id) {
    const department = managedDepartments.find(
        item => Number(item.id) === Number(id)
    );

    if (!department) return;

    document.getElementById("editDepartmentId").value = department.id;
    document.getElementById("departmentName").value =
        department.department_name || "";
    document.getElementById("departmentCode").value =
        department.department_code || "";

    const title = document.getElementById("departmentModalTitle");
    if (title) title.textContent = "Edit Department";

    openDepartmentModal();
}

async function deleteAdminDepartment(id) {
    const department = managedDepartments.find(
        item => Number(item.id) === Number(id)
    );

    if (!department) return;

    if (!confirm(`Delete the department "${department.department_name}"?`)) {
        return;
    }

    try {
        await adminRequest(`/admin/departments/${id}`, {
            method: "DELETE"
        });

        await loadAdminDepartments();
    } catch (error) {
        alert(error.message);
    }
}


// =============================================
// ADMIN SUBJECT MANAGEMENT
// =============================================

let managedSubjects = [];
let subjectCurrentPage = 1;
let subjectTotalPages = 1;
let subjectDepartments = [];

async function loadAdminSubjects() {
    const tableBody = document.getElementById("academicSubjectsTableBody");

    if (!tableBody) return;

    tableBody.innerHTML = `
        <tr><td colspan="6">Loading subjects...</td></tr>
    `;

    try {
        const search =
            document.getElementById("academicSubjectSearch")?.value || "";

        const department =
            document.getElementById("subjectDepartmentFilter")?.value || "";

        const semester =
            document.getElementById("subjectSemesterFilter")?.value || "";

        const query = new URLSearchParams({
            page: subjectCurrentPage,
            limit: 10,
            search,
            department,
            semester
        });

        const data = await adminRequest(
            `/admin/subjects?${query.toString()}`
        );

        managedSubjects = data.subjects || [];
        subjectTotalPages = data.totalPages || 1;
        subjectDepartments = data.departments || subjectDepartments;

        populateSubjectDepartmentOptions();
        renderAdminSubjects(managedSubjects);
        updateSubjectManagementStats(data);

    } catch (error) {
        tableBody.innerHTML = `
            <tr><td colspan="6">${escapeAdminHTML(error.message)}</td></tr>
        `;
    }
}

function populateSubjectDepartmentOptions() {
    const formSelect = document.getElementById("academicSubjectDepartment");
    const filterSelect = document.getElementById("subjectDepartmentFilter");

    if (formSelect) {
        formSelect.innerHTML = `
            <option value="">Select department</option>
            ${subjectDepartments.map(department => `
                <option value="${department.id}">
                    ${escapeAdminHTML(department.department_name)}
                </option>
            `).join("")}
        `;
    }

    if (filterSelect) {
        const selected = filterSelect.value;

        filterSelect.innerHTML = `
            <option value="">All Departments</option>
            ${subjectDepartments.map(department => `
                <option value="${department.id}">
                    ${escapeAdminHTML(department.department_name)}
                </option>
            `).join("")}
        `;

        filterSelect.value = selected;
    }
}

function renderAdminSubjects(subjects) {
    const tableBody = document.getElementById("academicSubjectsTableBody");

    if (!tableBody) return;

    if (!subjects.length) {
        tableBody.innerHTML = `
            <tr><td colspan="6">No subjects found.</td></tr>
        `;
        updateSubjectPagination();
        return;
    }

    tableBody.innerHTML = subjects.map(subject => `
        <tr>
            <td>${escapeAdminHTML(subject.subject_name)}</td>
            <td>${escapeAdminHTML(subject.subject_code)}</td>
            <td>${escapeAdminHTML(subject.department_name || "—")}</td>
            <td>${escapeAdminHTML(subject.semester || "—")}</td>
            <td>
                ${escapeAdminHTML(subject.assigned_faculty || "Not assigned")}
                <small>(${subject.assignment_count ?? 0} assignments)</small>
            </td>
            <td>
                <div class="table-actions">
                    <button type="button"
                        data-subject-action="edit"
                        data-id="${subject.id}">Edit</button>

                    <button type="button"
                        data-subject-action="delete"
                        data-id="${subject.id}">Delete</button>
                </div>
            </td>
        </tr>
    `).join("");

    updateSubjectPagination();
}

function updateSubjectManagementStats(data) {
    setAdminValue("subjectTotalCount", data.total ?? 0);
    setAdminValue("subjectDepartmentCount", subjectDepartments.length);
}

function updateSubjectPagination() {
    const info = document.getElementById("academicSubjectPaginationInfo");
    const previous = document.getElementById("academicSubjectPreviousPage");
    const next = document.getElementById("academicSubjectNextPage");

    if (info) {
        info.textContent =
            `Page ${subjectCurrentPage} of ${subjectTotalPages}`;
    }

    if (previous) previous.disabled = subjectCurrentPage <= 1;
    if (next) next.disabled = subjectCurrentPage >= subjectTotalPages;
}

function openSubjectModal() {
    document.getElementById("academicSubjectModal")
        ?.classList.add("active");
}

function closeSubjectModal() {
    document.getElementById("academicSubjectModal")
        ?.classList.remove("active");

    document.getElementById("academicSubjectForm")?.reset();

    const editId = document.getElementById("editAcademicSubjectId");
    if (editId) editId.value = "";

    setAdminValue("academicSubjectFormMessage", "");
}

async function saveAdminSubject(event) {
    event.preventDefault();

    const id = document.getElementById("editAcademicSubjectId")?.value;

    const subjectData = {
        subject_code: document
            .getElementById("academicSubjectCode").value.trim().toUpperCase(),

        subject_name: document
            .getElementById("academicSubjectName").value.trim(),

        department_id: Number(
            document.getElementById("academicSubjectDepartment").value
        ),

        semester: Number(
            document.getElementById("academicSubjectSemester").value
        )
    };

    if (
        !subjectData.subject_code ||
        !subjectData.subject_name ||
        !subjectData.department_id ||
        !subjectData.semester
    ) {
        setAdminValue("academicSubjectFormMessage", "Complete all subject details.");
        return;
    }

    const button = document.getElementById("saveAcademicSubjectButton");
    if (button) button.disabled = true;

    try {
        await adminRequest(
            id ? `/admin/subjects/${id}` : "/admin/subjects",
            {
                method: id ? "PUT" : "POST",
                body: JSON.stringify(subjectData)
            }
        );

        setAdminValue("academicSubjectFormMessage", "Subject saved successfully.");

        await loadAdminSubjects();

        setTimeout(closeSubjectModal, 700);
    } catch (error) {
        setAdminValue("academicSubjectFormMessage", error.message);
    } finally {
        if (button) button.disabled = false;
    }
}

async function editAdminSubject(id) {
    try {
        const data = await adminRequest(`/admin/subjects/${id}`);
        const subject = data.subject || data;

        document.getElementById("editAcademicSubjectId").value = subject.id;
        document.getElementById("academicSubjectCode").value =
            subject.subject_code || "";
        document.getElementById("academicSubjectName").value =
            subject.subject_name || "";
        document.getElementById("academicSubjectDepartment").value =
            subject.department_id || "";
        document.getElementById("academicSubjectSemester").value =
            subject.semester || "";

        const title = document.getElementById("academicSubjectModalTitle");
        if (title) title.textContent = "Edit Subject";

        openSubjectModal();
    } catch (error) {
        alert(error.message);
    }
}

async function deleteAdminSubject(id) {
    const subject = managedSubjects.find(
        item => Number(item.id) === Number(id)
    );

    if (!subject) return;

    if (!confirm(`Delete "${subject.subject_name}"?`)) return;

    try {
        await adminRequest(`/admin/subjects/${id}`, {
            method: "DELETE"
        });

        await loadAdminSubjects();
    } catch (error) {
        alert(error.message);
    }
}


// =============================================
// DEPARTMENT AND SUBJECT PAGE INITIALIZATION
// =============================================

document.addEventListener("DOMContentLoaded", () => {
if (document.getElementById("departmentGrid")) {        loadAdminDepartments();

        document.getElementById("addDepartmentButton")
            ?.addEventListener("click", () => {
                document.getElementById("departmentForm")?.reset();
                document.getElementById("editDepartmentId").value = "";

                const title = document.getElementById("departmentModalTitle");
                if (title) title.textContent = "Add Department";

                openDepartmentModal();
            });

        document.getElementById("departmentForm")
            ?.addEventListener("submit", saveAdminDepartment);

        document.getElementById("closeDepartmentModal")
            ?.addEventListener("click", closeDepartmentModal);

        document.getElementById("cancelDepartmentModal")
    ?.addEventListener("click", closeDepartmentModal);

        document.getElementById("departmentGrid")
            ?.addEventListener("click", event => {
                const button = event.target.closest("[data-department-action]");
                if (!button) return;

                const id = button.dataset.id;

                if (button.dataset.departmentAction === "edit") {
                    editAdminDepartment(id);
                }

                if (button.dataset.departmentAction === "delete") {
                    deleteAdminDepartment(id);
                }
            });
    }

if (document.getElementById("academicSubjectsTableBody")) {        loadAdminSubjects();

        document.getElementById("addSubjectButton")
            ?.addEventListener("click", () => {
                document.getElementById("academicSubjectForm")?.reset();
                document.getElementById("editAcademicSubjectId").value = "";

                const title = document.getElementById("academicSubjectModalTitle");
                if (title) title.textContent = "Add Subject";

                openSubjectModal();
            });

        document.getElementById("academicSubjectForm")
            ?.addEventListener("submit", saveAdminSubject);

        document.getElementById("academicSubjectSearch")
            ?.addEventListener("input", () => {
                subjectCurrentPage = 1;
                loadAdminSubjects();
            });

        ["subjectDepartmentFilter", "subjectSemesterFilter"]
            .forEach(id => {
                document.getElementById(id)?.addEventListener("change", () => {
                    subjectCurrentPage = 1;
                    loadAdminSubjects();
                });
            });

        document.getElementById("academicSubjectPreviousPage")
            ?.addEventListener("click", () => {
                if (subjectCurrentPage > 1) {
                    subjectCurrentPage--;
                    loadAdminSubjects();
                }
            });

        document.getElementById("academicSubjectNextPage")
            ?.addEventListener("click", () => {
                if (subjectCurrentPage < subjectTotalPages) {
                    subjectCurrentPage++;
                    loadAdminSubjects();
                }
            });

        document.getElementById("closeAcademicSubjectModal")
            ?.addEventListener("click", closeSubjectModal);

        document.getElementById("cancelAcademicSubjectModal")
            ?.addEventListener("click", closeSubjectModal);

        document.getElementById("academicSubjectsTableBody")
            ?.addEventListener("click", event => {
                const button = event.target.closest("[data-subject-action]");
                if (!button) return;

                const id = button.dataset.id;

                if (button.dataset.subjectAction === "edit") {
                    editAdminSubject(id);
                }

                if (button.dataset.subjectAction === "delete") {
                    deleteAdminSubject(id);
                }
            });
    }
});

// =============================================
// ADMIN COURSE & FACULTY ASSIGNMENTS
// =============================================

let managedAssignments = [];
let assignmentSubjects = [];
let assignmentFaculty = [];
let assignmentDepartments = [];

async function loadAdminAssignments() {
    const tableBody = document.getElementById("assignmentsTableBody");

    if (!tableBody) return;

    tableBody.innerHTML = `
        <tr><td colspan="7">Loading assignments...</td></tr>
    `;

    try {
        const department =
            document.getElementById("assignmentDepartmentFilter")?.value || "";

        const semester =
            document.getElementById("assignmentSemesterFilter")?.value || "";

        const academicYear =
            document.getElementById("assignmentYearFilter")?.value || "";

        const query = new URLSearchParams({
            department,
            semester,
            academic_year: academicYear
        });

        const data = await adminRequest(
            `/admin/assignments?${query.toString()}`
        );

        managedAssignments = data.assignments || [];
        assignmentSubjects = data.subjects || [];
        assignmentFaculty = data.faculty || [];
        assignmentDepartments = data.departments || [];

        populateAssignmentOptions();
        renderAdminAssignments(managedAssignments);
        updateAssignmentStats(data);

    } catch (error) {
        tableBody.innerHTML = `
            <tr><td colspan="6">${escapeAdminHTML(error.message)}</td></tr>
        `;
    }
}

function populateAssignmentOptions() {
    const departmentSelect = document.getElementById("assignmentDepartment");
    const departmentFilter = document.getElementById("assignmentDepartmentFilter");

    if (departmentSelect) {
        const selected = departmentSelect.value;

        departmentSelect.innerHTML = `
            <option value="">Select department</option>
            ${assignmentDepartments.map(d => `
                <option value="${d.id}">${escapeAdminHTML(d.department_name)}</option>
            `).join("")}
        `;

        departmentSelect.value = selected;
    }

    if (departmentFilter) {
        const selected = departmentFilter.value || "all";

        departmentFilter.innerHTML = `
            <option value="all">All Departments</option>
            ${assignmentDepartments.map(d => `
                <option value="${d.id}">${escapeAdminHTML(d.department_name)}</option>
            `).join("")}
        `;

        departmentFilter.value = selected;
    }

    updateAssignmentDependentOptions();
}

function updateAssignmentDependentOptions() {
    const departmentId = document.getElementById("assignmentDepartment")?.value || "";
    const subjectSelect = document.getElementById("assignmentSubject");
    const facultySelect = document.getElementById("assignmentFaculty");

    const subjectsHaveDepartment = assignmentSubjects.some(
        item => item.department_id !== undefined && item.department_id !== null
    );

    const facultyHaveDepartment = assignmentFaculty.some(
        item => item.department_id !== undefined && item.department_id !== null
    );

    const subjects = departmentId
        ? (subjectsHaveDepartment
            ? assignmentSubjects.filter(item => String(item.department_id) === String(departmentId))
            : assignmentSubjects)
        : [];

    const faculty = departmentId
        ? (facultyHaveDepartment
            ? assignmentFaculty.filter(item => String(item.department_id) === String(departmentId))
            : assignmentFaculty)
        : [];

    if (subjectSelect) {
        subjectSelect.innerHTML = `
            <option value="">${departmentId ? "Select subject" : "Select department first"}</option>
            ${subjects.map(item => `
                <option value="${item.id}">
                    ${escapeAdminHTML(item.subject_code || "")} —
                    ${escapeAdminHTML(item.subject_name || "")}
                </option>
            `).join("")}
        `;
    }

    if (facultySelect) {
        facultySelect.innerHTML = `
            <option value="">${departmentId ? "Select faculty" : "Select department first"}</option>
            ${faculty.map(item => `
                <option value="${item.id}">
                    ${escapeAdminHTML(item.full_name || "")} —
                    ${escapeAdminHTML(item.employee_id || "")}
                </option>
            `).join("")}
        `;
    }
}

function renderAdminAssignments(assignments) {
    const tableBody = document.getElementById("assignmentsTableBody");

    if (!tableBody) return;

    if (!assignments.length) {
        tableBody.innerHTML = `
            <tr><td colspan="7">No course assignments found.</td></tr>
        `;
        return;
    }

    tableBody.innerHTML = assignments.map(assignment => `
        <tr>
            <td>${escapeAdminHTML(assignment.subject_code || "—")}</td>
            <td>${escapeAdminHTML(assignment.subject_name || "—")}</td>
            <td>${escapeAdminHTML(assignment.faculty_name || "—")}</td>
            <td>${escapeAdminHTML(assignment.department_name || "—")}</td>
            <td>${escapeAdminHTML(assignment.semester || "—")}</td>
            <td>${escapeAdminHTML(assignment.academic_year || "—")}</td>
            <td>
                <div class="table-actions">
                    <button type="button"
                        data-assignment-action="edit"
                        data-id="${assignment.id}">Edit</button>

                    <button type="button"
                        data-assignment-action="delete"
                        data-id="${assignment.id}">Remove</button>
                </div>
            </td>
        </tr>
    `).join("");
}

function updateAssignmentStats(data) {
    setAdminValue(
        "assignmentTotalCount",
        data.total ?? managedAssignments.length
    );

    setAdminValue(
        "assignmentSubjectCount",
        assignmentSubjects.length
    );

    setAdminValue(
        "assignmentFacultyCount",
        assignmentFaculty.length
    );
}

function openAssignmentModal() {
    document.getElementById("assignmentModal")
        ?.classList.add("active");
}

function closeAssignmentModal() {
    document.getElementById("assignmentModal")
        ?.classList.remove("active");

    document.getElementById("assignmentForm")?.reset();

    const editId = document.getElementById("editAssignmentId");
    if (editId) editId.value = "";

    setAdminValue("assignmentFormMessage", "");
}

async function saveAdminAssignment(event) {
    event.preventDefault();

    const id = document.getElementById("editAssignmentId")?.value;

    const assignmentData = {
        subject_id: Number(
            document.getElementById("assignmentSubject").value
        ),

        faculty_id: Number(
            document.getElementById("assignmentFaculty").value
        ),

        semester: Number(
            document.getElementById("assignmentSemester").value
        ),

        academic_year: document
            .getElementById("assignmentAcademicYear")
            .value.trim()
    };

    if (
        !assignmentData.subject_id ||
        !assignmentData.faculty_id ||
        !assignmentData.semester ||
        !assignmentData.academic_year
    ) {
        setAdminValue(
            "assignmentFormMessage",
            "Please complete all assignment details."
        );
        return;
    }

    const button = document.getElementById("saveAssignmentButton");
    if (button) button.disabled = true;

    try {
        await adminRequest(
            id ? `/admin/assignments/${id}` : "/admin/assignments",
            {
                method: id ? "PUT" : "POST",
                body: JSON.stringify(assignmentData)
            }
        );

        setAdminValue(
            "assignmentFormMessage",
            "Course assignment saved successfully."
        );

        await loadAdminAssignments();

        setTimeout(closeAssignmentModal, 700);

    } catch (error) {
        setAdminValue("assignmentFormMessage", error.message);
    } finally {
        if (button) button.disabled = false;
    }
}

function editAdminAssignment(id) {
    const assignment = managedAssignments.find(
        item => Number(item.id) === Number(id)
    );

    if (!assignment) return;

    document.getElementById("editAssignmentId").value = assignment.id;

    const departmentSelect = document.getElementById("assignmentDepartment");
    if (departmentSelect) {
        departmentSelect.value = assignment.department_id || "";
        populateAssignmentOptions();
    }

    document.getElementById("assignmentSubject").value =
        assignment.subject_id || "";

    document.getElementById("assignmentFaculty").value =
        assignment.faculty_id || "";

    document.getElementById("assignmentSemester").value =
        assignment.semester || "";

    document.getElementById("assignmentAcademicYear").value =
        assignment.academic_year || "";

    const title = document.getElementById("assignmentModalTitle");

    if (title) title.textContent = "Edit Course Assignment";

    openAssignmentModal();
}

async function deleteAdminAssignment(id) {
    const assignment = managedAssignments.find(
        item => Number(item.id) === Number(id)
    );

    if (!assignment) return;

    if (!confirm(
        `Remove the assignment for "${assignment.subject_name}"?`
    )) {
        return;
    }

    try {
        await adminRequest(`/admin/assignments/${id}`, {
            method: "DELETE"
        });

        await loadAdminAssignments();

    } catch (error) {
        alert(error.message);
    }
}


// =============================================
// ASSIGNMENT PAGE INITIALIZATION
// =============================================

document.addEventListener("DOMContentLoaded", () => {
    if (!document.getElementById("assignmentsTableBody")) return;

    loadAdminAssignments();

    document.getElementById("addAssignmentButton")
        ?.addEventListener("click", () => {
            document.getElementById("assignmentForm")?.reset();

            const departmentSelect = document.getElementById("assignmentDepartment");
            if (departmentSelect) {
                departmentSelect.value = "";
                populateAssignmentOptions();
            }

            document.getElementById("editAssignmentId").value = "";

            const title = document.getElementById("assignmentModalTitle");

            if (title) title.textContent = "Create Course Assignment";

            openAssignmentModal();
        });

    document.getElementById("assignmentForm")
        ?.addEventListener("submit", saveAdminAssignment);

    document.getElementById("assignmentDepartment")
        ?.addEventListener("change", updateAssignmentDependentOptions);

    [
        "assignmentDepartmentFilter",
        "assignmentSemesterFilter",
        "assignmentYearFilter"
    ].forEach(id => {
        document.getElementById(id)?.addEventListener("change", loadAdminAssignments);
    });

    document.getElementById("closeAssignmentModal")
        ?.addEventListener("click", closeAssignmentModal);

    document.getElementById("cancelAssignmentModal")
        ?.addEventListener("click", closeAssignmentModal);

    document.getElementById("assignmentsTableBody")
        ?.addEventListener("click", event => {
            const button = event.target.closest("[data-assignment-action]");

            if (!button) return;

            const id = button.dataset.id;

            if (button.dataset.assignmentAction === "edit") {
                editAdminAssignment(id);
            }

            if (button.dataset.assignmentAction === "delete") {
                deleteAdminAssignment(id);
            }
        });
});

// =============================================
// ADMIN FEEDBACK PERIODS
// =============================================

let managedFeedbackPeriods = [];

async function loadFeedbackPeriods() {
const container = document.getElementById("periodsTableBody");
    if (!container) return;

    container.innerHTML = `<p>Loading feedback periods...</p>`;

    try {
        const data = await adminRequest("/admin/feedback-periods");

        managedFeedbackPeriods = data.periods || [];

        renderFeedbackPeriods(managedFeedbackPeriods);
    } catch (error) {
        container.innerHTML = `
            <p class="form-message error">${escapeAdminHTML(error.message)}</p>
        `;
    }
}


function renderFeedbackPeriods(periods) {
    const container = document.getElementById("periodsTableBody");

    if (!container) return;

    if (!periods.length) {
        container.innerHTML = `
            <tr>
                <td colspan="5" class="empty-state">
                    No feedback periods created yet.
                </td>
            </tr>
        `;
        return;
    }

    container.innerHTML = periods.map(period => {
        const active = Number(period.is_active) === 1;

        return `
            <tr>
                <td>
                    <strong>${escapeAdminHTML(period.title)}</strong>
                </td>
                <td>${escapeAdminHTML(period.start_date)}</td>
                <td>${escapeAdminHTML(period.end_date)}</td>
                <td>
                    <span class="status-badge ${active ? "active" : "inactive"}">
                        ${active ? "Active" : "Inactive"}
                    </span>
                </td>
                <td>
                    <div class="table-actions">
                        <button type="button"
                            class="table-action-button"
                            data-period-action="edit"
                            data-id="${period.id}">Edit</button>

                        <button type="button"
                            class="table-action-button"
                            data-period-action="${active ? "deactivate" : "activate"}"
                            data-id="${period.id}">
                            ${active ? "Deactivate" : "Activate"}
                        </button>

                        <button type="button"
                            class="table-action-button"
                            data-period-action="delete"
                            data-id="${period.id}">Delete</button>
                    </div>
                </td>
            </tr>
        `;
    }).join("");
}


function openPeriodModal() {
    document.getElementById("periodModal")
        ?.classList.add("active");
}

function closePeriodModal() {
    document.getElementById("periodModal")
        ?.classList.remove("active");

    document.getElementById("periodForm")?.reset();

    const editId = document.getElementById("editPeriodId");
    if (editId) editId.value = "";

    setAdminValue("periodFormMessage", "");
}

function editFeedbackPeriod(id) {
    const period = managedFeedbackPeriods.find(
        item => Number(item.id) === Number(id)
    );

    if (!period) return;

    document.getElementById("editPeriodId").value = period.id;
    document.getElementById("periodTitle").value = period.title || "";
    document.getElementById("periodStartDate").value = period.start_date || "";
    document.getElementById("periodEndDate").value = period.end_date || "";

    const title = document.getElementById("periodModalTitle");

    if (title) title.textContent = "Edit Feedback Period";

    openPeriodModal();
}

async function saveFeedbackPeriod(event) {
    event.preventDefault();

    const id = document.getElementById("editPeriodId")?.value;

    const periodData = {
        title: document.getElementById("periodTitle").value.trim(),
        start_date: document.getElementById("periodStartDate").value,
        end_date: document.getElementById("periodEndDate").value
    };

    if (
        !periodData.title ||
        !periodData.start_date ||
        !periodData.end_date
    ) {
        setAdminValue("periodFormMessage", "Complete all feedback period details.");
        return;
    }

    if (periodData.end_date < periodData.start_date) {
        setAdminValue("periodFormMessage", "End date must be after start date.");
        return;
    }

    const button = document.getElementById("savePeriodButton");
    if (button) button.disabled = true;

    try {
        await adminRequest(
            id ? `/admin/feedback-periods/${id}` : "/admin/feedback-periods",
            {
                method: id ? "PUT" : "POST",
                body: JSON.stringify(periodData)
            }
        );

        setAdminValue("periodFormMessage", "Feedback period saved successfully.");

        await loadFeedbackPeriods();

        setTimeout(closePeriodModal, 700);
    } catch (error) {
        setAdminValue("periodFormMessage", error.message);
    } finally {
        if (button) button.disabled = false;
    }
}

async function changeFeedbackPeriodStatus(id, action) {
    try {
        await adminRequest(`/admin/feedback-periods/${id}/${action}`, {
            method: "PATCH"
        });

        await loadFeedbackPeriods();
    } catch (error) {
        alert(error.message);
    }
}

async function deleteFeedbackPeriod(id) {
    const period = managedFeedbackPeriods.find(
        item => Number(item.id) === Number(id)
    );

    if (!period) return;

    if (!confirm(`Delete feedback period "${period.title}"?`)) return;

    try {
        await adminRequest(`/admin/feedback-periods/${id}`, {
            method: "DELETE"
        });

        await loadFeedbackPeriods();
    } catch (error) {
        alert(error.message);
    }
}


// =============================================
// ADMIN CUSTOM FORM BUILDER
// =============================================

let managedFormFields = [];

async function loadFeedbackFormFields() {
    const container = document.getElementById("formFieldsList");

    if (!container) return;

    container.innerHTML = `<p>Loading feedback questions...</p>`;

    try {
        const data = await adminRequest("/admin/form-fields");

        managedFormFields = data.fields || [];

        renderFeedbackFormFields(managedFormFields);
    } catch (error) {
        container.innerHTML = `
            <p class="form-message error">${escapeAdminHTML(error.message)}</p>
        `;
    }
}

function renderFeedbackFormFields(fields) {
    const container = document.getElementById("formFieldsList");

    if (!container) return;

    if (!fields.length) {
        container.innerHTML = `
            <div class="empty-state">
                <span>✦</span>
                <p>Your custom feedback questions will appear here.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = fields.map(field => {
        const active = Number(field.is_active) === 1;

        return `
            <div class="form-field-card">
                <div class="form-field-info">
                    <h3>${escapeAdminHTML(field.label)}</h3>
                    <p>${escapeAdminHTML(field.field_type)}</p>

                    <span class="status-badge ${active ? "active" : "inactive"}">
                        ${active ? "Enabled" : "Disabled"}
                    </span>
                </div>

                <div class="table-actions">
                    <button type="button"
                        data-field-action="edit"
                        data-id="${field.id}">Edit</button>

                    <button type="button"
                        data-field-action="status"
                        data-id="${field.id}"
                        data-active="${active ? "1" : "0"}">
                        ${active ? "Disable" : "Enable"}
                    </button>

                    <button type="button"
                        data-field-action="delete"
                        data-id="${field.id}">Delete</button>
                </div>
            </div>
        `;
    }).join("");
}

function openFormFieldModal() {
    document.getElementById("formFieldModal")
        ?.classList.add("active");
}

function closeFormFieldModal() {
    document.getElementById("formFieldModal")
        ?.classList.remove("active");

    document.getElementById("formFieldForm")?.reset();

    const editId = document.getElementById("editFormFieldId");
    if (editId) editId.value = "";

    const optionsGroup = document.getElementById("fieldOptionsGroup");

    if (optionsGroup) optionsGroup.style.display = "none";

    setAdminValue("formFieldMessage", "");
}

function toggleFormFieldOptions() {
    const type = document.getElementById("formFieldType")?.value;
    const optionsGroup = document.getElementById("fieldOptionsGroup");

    if (optionsGroup) {
        optionsGroup.style.display = type === "select" ? "block" : "none";
    }
}

function editFeedbackFormField(id) {
    const field = managedFormFields.find(
        item => Number(item.id) === Number(id)
    );

    if (!field) return;

    document.getElementById("editFormFieldId").value = field.id;
    document.getElementById("formFieldLabel").value = field.label || "";
    document.getElementById("formFieldType").value = field.field_type || "rating";
    document.getElementById("formFieldRequired").checked =
        Number(field.is_required) === 1;

    let options = [];

    try {
        options = typeof field.options === "string"
            ? JSON.parse(field.options || "[]")
            : field.options || [];
    } catch {
        options = [];
    }

    document.getElementById("formFieldOptions").value =
        Array.isArray(options) ? options.join(", ") : "";

    toggleFormFieldOptions();

    const title = document.getElementById("formFieldModalTitle");

    if (title) title.textContent = "Edit Feedback Question";

    openFormFieldModal();
}

async function saveFeedbackFormField(event) {
    event.preventDefault();

    const id = document.getElementById("editFormFieldId")?.value;
    const type = document.getElementById("formFieldType").value;

    const optionsText =
        document.getElementById("formFieldOptions")?.value || "";

    const fieldData = {
        label: document.getElementById("formFieldLabel").value.trim(),
        field_type: type,
        is_required: document.getElementById("formFieldRequired").checked ? 1 : 0,
        options: type === "select"
            ? optionsText.split(",").map(item => item.trim()).filter(Boolean)
            : []
    };

    if (!fieldData.label) {
        setAdminValue("formFieldMessage", "Please enter a question label.");
        return;
    }

    if (type === "select" && !fieldData.options.length) {
        setAdminValue("formFieldMessage", "Add at least one select option.");
        return;
    }

    const button = document.getElementById("saveFormFieldButton");
    if (button) button.disabled = true;

    try {
        await adminRequest(
            id ? `/admin/form-fields/${id}` : "/admin/form-fields",
            {
                method: id ? "PUT" : "POST",
                body: JSON.stringify(fieldData)
            }
        );

        setAdminValue("formFieldMessage", "Feedback question saved successfully.");

        await loadFeedbackFormFields();

        setTimeout(closeFormFieldModal, 700);
    } catch (error) {
        setAdminValue("formFieldMessage", error.message);
    } finally {
        if (button) button.disabled = false;
    }
}

async function changeFeedbackFormFieldStatus(id, currentlyActive) {
    try {
        await adminRequest(`/admin/form-fields/${id}/status`, {
            method: "PATCH",
            body: JSON.stringify({
                is_active: currentlyActive ? 0 : 1
            })
        });

        await loadFeedbackFormFields();
    } catch (error) {
        alert(error.message);
    }
}

async function deleteFeedbackFormField(id) {
    const field = managedFormFields.find(
        item => Number(item.id) === Number(id)
    );

    if (!field) return;

    if (!confirm(`Delete question "${field.label}"?`)) return;

    try {
        await adminRequest(`/admin/form-fields/${id}`, {
            method: "DELETE"
        });

        await loadFeedbackFormFields();
    } catch (error) {
        alert(error.message);
    }
}


// =============================================
// ADMIN ANALYTICS
// =============================================

let adminAnalyticsData = {};
let adminAnalyticsFaculty = [];

async function loadAdminAnalytics() {
    const message = document.getElementById("analyticsMessage");

    if (message) message.textContent = "Loading analytics...";

    try {
        const academicYear =
            document.getElementById("analyticsAcademicYear")?.value || "";

        const department =
            document.getElementById("analyticsDepartment")?.value || "";

        const semester =
            document.getElementById("analyticsSemester")?.value || "";

        const query = new URLSearchParams();

        if (academicYear && academicYear !== "all") {
            query.set("academic_year", academicYear);
        }

        if (department && department !== "all") {
            query.set("department", department);
        }

        if (semester && semester !== "all") {
            query.set("semester", semester);
        }

        const data = await adminRequest(
            `/admin/analytics?${query.toString()}`
        );

        adminAnalyticsData = data;
        adminAnalyticsFaculty = data.facultyPerformance || [];

        renderAdminAnalytics(data);
        populateAnalyticsDepartmentFilter(data.departments || []);
        populateAnalyticsAcademicYears(data.academicYears || []);
        populateFacultyAnalyticsDepartmentFilter(data.departments || []);

        if (message) message.textContent = "";

    } catch (error) {
        console.error("Admin analytics:", error);

        if (message) {
            message.textContent = error.message;
        }
    }
}

function renderAdminAnalytics(data) {
    const summary = data.summary || {};

    setAdminValue(
        "analyticsTotalFeedback",
        summary.totalFeedback ?? 0
    );

    setAdminValue(
        "analyticsAverageRating",
        formatAdminRating(summary.averageRating ?? 0)
    );

    setAdminValue(
        "analyticsParticipationRate",
        formatAdminPercentage(summary.participationRate ?? 0)
    );

    setAdminValue(
        "analyticsFacultyCount",
        summary.facultyCount ?? 0
    );

    renderAnalyticsTrend(data.feedbackTrend || []);
    renderAnalyticsRatingDistribution(data.ratingDistribution || []);
    renderAnalyticsDepartmentPerformance(data.departmentPerformance || []);
    renderAnalyticsCriteria(
        Object.entries(data.criteriaPerformance || {})
            .filter(([key, value]) => value !== null && value !== undefined)
            .map(([key, value]) => ({
                criterion: ({
                    teaching_clarity: "Teaching Clarity",
                    syllabus_coverage: "Syllabus Coverage",
                    punctuality: "Punctuality",
                    doubt_resolution: "Doubt Resolution"
                })[key] || key,
                average_rating: value
            }))
    );
    renderAnalyticsDepartmentTable(data.departmentPerformance || []);
    renderAnalyticsFacultyTable(adminAnalyticsFaculty);
}

function populateAnalyticsDepartmentFilter(departments) {
    const select = document.getElementById("analyticsDepartment");
    if (!select) return;

    const selected = select.value || "all";
    select.innerHTML = `
        <option value="all">All Departments</option>
        ${departments.map(department => `
            <option value="${department.id}">
                ${escapeAdminHTML(department.department_name)}
            </option>
        `).join("")}
    `;
    select.value = selected;
}

function populateFacultyAnalyticsDepartmentFilter(departments) {
    const select = document.getElementById("facultyAnalyticsDepartment");
    if (!select) return;

    const selected = select.value || "all";
    select.innerHTML = `
        <option value="all">All Departments</option>
        ${departments.map(department => `
            <option value="${department.id}">
                ${escapeAdminHTML(department.department_name)}
            </option>
        `).join("")}
    `;
    select.value = selected;
}

function populateAnalyticsAcademicYears(years) {
    const select = document.getElementById("analyticsAcademicYear");
    if (!select) return;

    const selected = select.value || "all";
    select.innerHTML = `
        <option value="all">All Academic Years</option>
        ${years.map(year => `
            <option value="${escapeAdminHTML(String(year))}">
                ${escapeAdminHTML(String(year))}
            </option>
        `).join("")}
    `;
    select.value = selected;
}


// =============================================
// ANALYTICS CANVAS CHART HELPERS
// =============================================

function drawAdminBarChart(canvasId, labels, values, maxValue = 5) {
    const canvas = document.getElementById(canvasId);

    if (!canvas) return;

    const context = canvas.getContext("2d");
    const width = canvas.clientWidth || 500;
    const height = 260;
    const ratio = window.devicePixelRatio || 1;

    canvas.width = width * ratio;
    canvas.height = height * ratio;
    canvas.style.height = `${height}px`;

    context.scale(ratio, ratio);
    context.clearRect(0, 0, width, height);

    const left = 42;
    const right = 16;
    const top = 20;
    const bottom = 55;

    const chartWidth = width - left - right;
    const chartHeight = height - top - bottom;

    context.font = "11px DM Sans, sans-serif";
    context.fillStyle = "#817381";
    context.strokeStyle = "#eadfe8";
    context.lineWidth = 1;

    for (let i = 0; i <= 5; i++) {
        const y = top + chartHeight - (i / 5) * chartHeight;

        context.beginPath();
        context.moveTo(left, y);
        context.lineTo(width - right, y);
        context.stroke();

        context.textAlign = "right";
        context.fillText(
            String((maxValue * i / 5).toFixed(maxValue === 100 ? 0 : 1)),
            left - 9,
            y + 4
        );
    }

    if (!labels.length) return;

    const slot = chartWidth / labels.length;
    const barWidth = Math.min(42, slot * 0.55);

    labels.forEach((label, index) => {
        const value = Math.max(0, Number(values[index]) || 0);
        const barHeight = Math.min(
            chartHeight,
            (value / maxValue) * chartHeight
        );

        const x = left + slot * index + (slot - barWidth) / 2;
        const y = top + chartHeight - barHeight;

        const gradient = context.createLinearGradient(
            0, y, 0, top + chartHeight
        );

        gradient.addColorStop(0, "#c77ca7");
        gradient.addColorStop(1, "#8b557f");

        context.fillStyle = gradient;
        context.beginPath();
        context.roundRect(x, y, barWidth, barHeight, 6);
        context.fill();

        context.fillStyle = "#594b5a";
        context.textAlign = "center";
        context.font = "11px DM Sans, sans-serif";

        context.fillText(
            String(value),
            x + barWidth / 2,
            Math.max(top + 11, y - 7)
        );

        context.fillStyle = "#817381";

        const shortLabel = String(label).length > 11
            ? `${String(label).slice(0, 10)}…`
            : String(label);

        context.fillText(
            shortLabel,
            x + barWidth / 2,
            height - 24
        );
    });
}

function renderAnalyticsTrend(trend) {
    const empty = document.getElementById("feedbackTrendEmpty");

    if (!trend.length) {
        if (empty) empty.style.display = "block";
        return;
    }

    if (empty) empty.style.display = "none";

    drawAdminBarChart(
        "feedbackTrendChart",
        trend.map(item => item.month || item.period || item.academic_year || "—"),
        trend.map(item => item.feedback_count ?? item.total_feedback ?? item.count ?? 0),
        Math.max(
            5,
            ...trend.map(item =>
                Number(item.feedback_count ?? item.total_feedback ?? item.count) || 0
            )
        )
    );
}

function renderAnalyticsRatingDistribution(distribution) {
    const empty = document.getElementById("ratingDistributionEmpty");

    if (!distribution.length) {
        if (empty) empty.style.display = "block";
        return;
    }

    if (empty) empty.style.display = "none";

    drawAdminBarChart(
        "ratingDistributionChart",
        distribution.map(item => `${item.rating} Stars`),
        distribution.map(item => item.count ?? item.feedback_count ?? 0),
        Math.max(
            5,
            ...distribution.map(item =>
                Number(item.count ?? item.feedback_count) || 0
            )
        )
    );
}

function renderAnalyticsDepartmentPerformance(departments) {
    const empty = document.getElementById("departmentPerformanceEmpty");

    if (!departments.length) {
        if (empty) empty.style.display = "block";
        return;
    }

    if (empty) empty.style.display = "none";

    drawAdminBarChart(
        "departmentPerformanceChart",
        departments.map(item => item.department_name || item.name || "Department"),
        departments.map(item => item.average_rating ?? item.averageRating ?? 0),
        5
    );
}


// =============================================
// ANALYTICS CRITERIA
// =============================================

function renderAnalyticsCriteria(criteria) {
    const container = document.getElementById("criteriaAnalyticsList");

    if (!container) return;

    if (!criteria.length) {
        container.innerHTML = `
            <div class="empty-state">
                <p>Criteria analytics will appear here.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = criteria.map(item => {
        const label = item.criterion ||
            item.criteria ||
            item.criteria_name ||
            item.name ||
            "Criterion";

        const rating = Number(
            item.average_rating ?? item.average ?? item.rating ?? 0
        );

        const width = Math.min(100, Math.max(0, rating * 20));

        return `
            <div class="department-insight-item">
                <div>
                    <strong>${escapeAdminHTML(label)}</strong>
                    <span>${rating.toFixed(1)} / 5</span>
                </div>

                <div class="progress-track">
                    <div class="progress-fill" style="width: ${width}%"></div>
                </div>
            </div>
        `;
    }).join("");
}


// =============================================
// ANALYTICS DEPARTMENT TABLE
// =============================================

function renderAnalyticsDepartmentTable(departments) {
    const container = document.getElementById("departmentAnalyticsTable");
    if (!container) return;

    if (!departments.length) {
        container.innerHTML = `
            <tr><td colspan="6">No department analytics available.</td></tr>
        `;
        return;
    }

    container.innerHTML = departments.map(item => {
        const participation = Number(item.participation_rate) || 0;
        const rating = Number(item.average_rating) || 0;

        let performance = "Needs Attention";
        if (rating >= 4.5) performance = "Excellent";
        else if (rating >= 3.5) performance = "Good";
        else if (rating >= 2.5) performance = "Average";
        else if (rating === 0) performance = "No ratings yet";

        return `
            <tr>
                <td>${escapeAdminHTML(item.department_name || "—")}</td>
                <td>${item.student_count ?? 0}</td>
                <td>${item.feedback_count ?? 0}</td>
                <td>${participation.toFixed(1)}%</td>
                <td>${rating.toFixed(1)} / 5</td>
                <td>${performance}</td>
            </tr>
        `;
    }).join("");
}


// =============================================
// ANALYTICS FACULTY TABLE AND FILTERS
// =============================================

function renderAnalyticsFacultyTable(faculty) {
    const container = document.getElementById("facultyAnalyticsTable");
    if (!container) return;

    const search =
        document.getElementById("facultyAnalyticsSearch")?.value
            .trim().toLowerCase() || "";

    const department =
        document.getElementById("facultyAnalyticsDepartment")?.value || "all";

    const ratingFilter =
        document.getElementById("facultyAnalyticsRating")?.value || "all";

    const filtered = faculty.filter(item => {
        const name = String(item.faculty_name || item.full_name || "")
            .toLowerCase();

        const matchesSearch = name.includes(search);
        const matchesDepartment =
            department === "all" ||
            String(item.department_id) === String(department);

        const rating = Number(item.average_rating) || 0;

        const matchesRating =
            ratingFilter === "all" ||
            (ratingFilter === "excellent" && rating >= 4.5) ||
            (ratingFilter === "good" && rating >= 3.5 && rating < 4.5) ||
            (ratingFilter === "average" && rating >= 2.5 && rating < 3.5) ||
            (ratingFilter === "low" && rating > 0 && rating < 2.5);

        return matchesSearch && matchesDepartment && matchesRating;
    });

    if (!filtered.length) {
        container.innerHTML = `
            <tr><td colspan="6">No matching faculty analytics found.</td></tr>
        `;
        return;
    }

    container.innerHTML = filtered.map(item => `
        <tr>
            <td>${escapeAdminHTML(item.faculty_name || "—")}</td>
            <td>${escapeAdminHTML(item.department_name || "—")}</td>
            <td>${item.subject_count ?? 0}</td>
            <td>${item.feedback_count ?? 0}</td>
            <td>${Number(item.average_rating ?? 0).toFixed(1)} / 5</td>
            <td>${Number(item.positive_rate ?? 0).toFixed(1)}%</td>
        </tr>
    `).join("");
}


// =============================================
// ANALYTICS CSV EXPORT
// =============================================

async function exportAdminAnalyticsCSV() {
    try {
        const academicYear =
            document.getElementById("analyticsAcademicYear")?.value || "";

        const department =
            document.getElementById("analyticsDepartment")?.value || "";

        const semester =
            document.getElementById("analyticsSemester")?.value || "";

        const query = new URLSearchParams({
            academic_year: academicYear,
            department,
            semester
        });

        const response = await fetch(
            `/api/admin/analytics/export.csv?${query.toString()}`,
            { credentials: "include" }
        );

        if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            throw new Error(error.message || "Unable to export analytics.");
        }

        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = url;
        link.download = "feedback-studio-analytics.csv";

        document.body.appendChild(link);
        link.click();
        link.remove();

        URL.revokeObjectURL(url);

    } catch (error) {
        alert(error.message);
    }
}


// =============================================
// ANALYTICS PAGE INITIALIZATION
// =============================================

document.addEventListener("DOMContentLoaded", () => {
    if (!document.getElementById("analyticsTotalFeedback")) return;

    loadAdminAnalytics();

    document.getElementById("applyAnalyticsFilters")
        ?.addEventListener("click", loadAdminAnalytics);

    document.getElementById("facultyAnalyticsSearch")
        ?.addEventListener("input", () => {
            renderAnalyticsFacultyTable(adminAnalyticsFaculty);
        });

    document.getElementById("facultyAnalyticsDepartment")
        ?.addEventListener("change", () => {
            renderAnalyticsFacultyTable(adminAnalyticsFaculty);
        });

    document.getElementById("facultyAnalyticsRating")
        ?.addEventListener("change", () => {
            renderAnalyticsFacultyTable(adminAnalyticsFaculty);
        });

    document.getElementById("exportCSVButton")
        ?.addEventListener("click", exportAdminAnalyticsCSV);
});

/* =========================================================
   FEEDBACK PERIOD MANAGEMENT
   ========================================================= */


async function loadFeedbackPeriods() {
    const tableBody = document.getElementById("periodsTableBody");
    if (!tableBody) return;

    try {
        const data = await adminRequest("/admin/feedback-periods");
        managedFeedbackPeriods = data.periods || [];

        renderFeedbackPeriods();
        updateFeedbackPeriodStats();

    } catch (error) {
        console.error("Feedback periods loading error:", error);
        tableBody.innerHTML = `
            <tr>
                <td colspan="5" class="table-empty-state">
                    Unable to load feedback periods.
                </td>
            </tr>
        `;
        showPeriodMessage(error.message || "Could not load feedback periods.", "error");
    }
}

function getFeedbackPeriodStatus(period) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const start = new Date(`${period.start_date}T00:00:00`);
    const end = new Date(`${period.end_date}T00:00:00`);

    if (Number(period.is_active) === 1) {
        return { label: "Active", className: "status-active" };
    }

    if (start > today) {
        return { label: "Upcoming", className: "status-pending" };
    }

    if (end < today) {
        return { label: "Closed", className: "status-inactive" };
    }

    return { label: "Inactive", className: "status-inactive" };
}

function formatPeriodDate(dateString) {
    if (!dateString) return "—";

    const date = new Date(`${dateString}T00:00:00`);

    return date.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function renderFeedbackPeriods() {
    const tableBody = document.getElementById("periodsTableBody");
    if (!tableBody) return;

    if (!managedFeedbackPeriods.length) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="5" class="table-empty-state">
                    No feedback periods created yet.
                    Create your first feedback period to get started.
                </td>
            </tr>
        `;
        return;
    }

    tableBody.innerHTML = managedFeedbackPeriods.map(period => {
        const status = getFeedbackPeriodStatus(period);
        const isActive = Number(period.is_active) === 1;

        return `
            <tr>
                <td>
                    <div class="table-primary-text">
                        ${escapeAdminHTML(period.title)}
                    </div>
                    <small class="table-secondary-text">
                        Feedback cycle #${period.id}
                    </small>
                </td>

                <td>${formatPeriodDate(period.start_date)}</td>

                <td>${formatPeriodDate(period.end_date)}</td>

                <td>
                    <span class="status-badge ${status.className}">
                        ${status.label}
                    </span>
                </td>

                <td>
                    <div class="table-actions">
                        <button
                            type="button"
                            class="table-action-button"
                            data-period-action="edit"
                            data-id="${period.id}"
                            title="Edit period"
                        >Edit</button>

                        ${
                            isActive
                            ? `
                                <button
                                    type="button"
                                    class="table-action-button"
                                    data-period-action="deactivate"
                                    data-id="${period.id}"
                                >Deactivate</button>
                            `
                            : `
                                <button
                                    type="button"
                                    class="table-action-button"
                                    data-period-action="activate"
                                    data-id="${period.id}"
                                >Activate</button>
                            `
                        }

                        <button
                            type="button"
                            class="table-action-button danger"
                            data-period-action="delete"
                            data-id="${period.id}"
                            title="Delete period"
                        >Delete</button>
                    </div>
                </td>
            </tr>
        `;
    }).join("");
}

function updateFeedbackPeriodStats() {
    const total = managedFeedbackPeriods.length;

    let active = 0;
    let upcoming = 0;
    let closed = 0;

    managedFeedbackPeriods.forEach(period => {
        const status = getFeedbackPeriodStatus(period);

        if (status.label === "Active") active++;
        if (status.label === "Upcoming") upcoming++;
        if (status.label === "Closed") closed++;
    });

    setAdminValue("periodTotalCount", total);
    setAdminValue("periodActiveCount", active);
    setAdminValue("periodUpcomingCount", upcoming);
    setAdminValue("periodClosedCount", closed);
}

function showPeriodMessage(message, type = "success") {
    const element = document.getElementById("periodsMessage");
    if (!element) return;

    element.textContent = message;
    element.className = `form-message ${type}`;
    element.style.display = "block";
}

function showPeriodFormMessage(message, type = "error") {
    const element = document.getElementById("periodFormMessage");
    if (!element) return;

    element.textContent = message;
    element.className = `form-message ${type}`;
    element.style.display = "block";
}

function openPeriodModal(period = null) {
    const modal = document.getElementById("periodModal");
    const form = document.getElementById("periodForm");

    if (!modal || !form) return;

    form.reset();

    document.getElementById("editPeriodId").value = period?.id || "";
    document.getElementById("periodTitle").value = period?.title || "";
    document.getElementById("periodStartDate").value = period?.start_date || "";
    document.getElementById("periodEndDate").value = period?.end_date || "";

    document.getElementById("periodModalTitle").textContent =
        period ? "Edit Feedback Period" : "Create Feedback Period";

    document.getElementById("savePeriodButton").textContent =
        period ? "Update Period" : "Save Period";

    const message = document.getElementById("periodFormMessage");
    if (message) {
        message.textContent = "";
        message.style.display = "none";
    }

    modal.classList.add("active");
}

function closePeriodModal() {
    const modal = document.getElementById("periodModal");
    if (modal) modal.classList.remove("active");
}

async function saveFeedbackPeriod(event) {
    event.preventDefault();

    const id = document.getElementById("editPeriodId").value;

    const title = document.getElementById("periodTitle").value.trim();
    const start_date = document.getElementById("periodStartDate").value;
    const end_date = document.getElementById("periodEndDate").value;

    if (!title || !start_date || !end_date) {
        showPeriodFormMessage("Please complete all required fields.");
        return;
    }

    if (end_date < start_date) {
        showPeriodFormMessage("The end date cannot be earlier than the start date.");
        return;
    }

    const button = document.getElementById("savePeriodButton");
    button.disabled = true;
    button.textContent = "Saving...";

    try {
        const endpoint = id
            ? `/admin/feedback-periods/${id}`
            : "/admin/feedback-periods";

        const data = await adminRequest(endpoint, {
            method: id ? "PUT" : "POST",
            body: JSON.stringify({ title, start_date, end_date })
        });

        closePeriodModal();
        showPeriodMessage(data.message || "Feedback period saved successfully.");
        await loadFeedbackPeriods();

    } catch (error) {
        showPeriodFormMessage(error.message || "Unable to save feedback period.");
    } finally {
        button.disabled = false;
        button.textContent = id ? "Update Period" : "Save Period";
    }
}

async function performFeedbackPeriodAction(action, id) {
    const period = managedFeedbackPeriods.find(item => String(item.id) === String(id));
    if (!period) return;

    if (action === "edit") {
        openPeriodModal(period);
        return;
    }

    if (action === "delete") {
        const confirmed = confirm(
            `Delete "${period.title}"? This action cannot be undone.`
        );

        if (!confirmed) return;
    }

    if (action === "activate" || action === "deactivate") {
        const confirmed = confirm(
            action === "activate"
                ? `Activate "${period.title}"? Any other active feedback period will be deactivated.`
                : `Deactivate "${period.title}"?`
        );

        if (!confirmed) return;
    }

    try {
        let endpoint = `/admin/feedback-periods/${id}`;
        let method = "DELETE";

        if (action === "activate") {
            endpoint += "/activate";
            method = "PATCH";
        } else if (action === "deactivate") {
            endpoint += "/deactivate";
            method = "PATCH";
        }

        const data = await adminRequest(endpoint, { method });

        showPeriodMessage(data.message || "Feedback period updated successfully.");
        await loadFeedbackPeriods();

    } catch (error) {
        showPeriodMessage(
            error.message || "Unable to complete this action.",
            "error"
        );
    }
}

function initializeFeedbackPeriodManagement() {
    if (!document.getElementById("periodsTableBody")) return;

    loadFeedbackPeriods();

    document.getElementById("addPeriodButton")?.addEventListener("click", () => {
        openPeriodModal();
    });

    document.getElementById("periodForm")?.addEventListener("submit", saveFeedbackPeriod);

    document.getElementById("closePeriodModal")?.addEventListener("click", closePeriodModal);
    document.getElementById("cancelPeriodButton")?.addEventListener("click", closePeriodModal);

    document.getElementById("periodModal")?.addEventListener("click", event => {
        if (event.target.id === "periodModal") {
            closePeriodModal();
        }
    });

    document.getElementById("periodsTableBody")?.addEventListener("click", event => {
        const button = event.target.closest("[data-period-action]");
        if (!button) return;

        const action = button.dataset.periodAction;
        const id = button.dataset.id;

        performFeedbackPeriodAction(action, id);
    });
}

document.addEventListener("DOMContentLoaded", initializeFeedbackPeriodManagement);

/* =========================================================
   EXCEL AND PDF ANALYTICS EXPORTS
   ========================================================= */

async function downloadAdminAnalyticsReport(format) {
    const message = document.getElementById("analyticsMessage");

    try {
        const academicYear =
            document.getElementById("analyticsAcademicYear")?.value || "";

        const department =
            document.getElementById("analyticsDepartment")?.value || "";

        const semester =
            document.getElementById("analyticsSemester")?.value || "";

        const params = new URLSearchParams();

        if (academicYear && academicYear !== "all") {
            params.set("academic_year", academicYear);
        }

        if (department && department !== "all") {
            params.set("department", department);
        }

        if (semester && semester !== "all") {
            params.set("semester", semester);
        }

        const url = `/api/admin/analytics/export.${format}?${params.toString()}`;

        const response = await fetch(url, {
            method: "GET",
            credentials: "include"
        });

        if (!response.ok) {
            let errorMessage = "Unable to download the report.";

            try {
                const errorData = await response.json();
                errorMessage = errorData.message || errorMessage;
            } catch (_) {}

            throw new Error(errorMessage);
        }

        const blob = await response.blob();

        const extension = format === "xlsx" ? "xlsx" : "pdf";

        const downloadUrl = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = downloadUrl;
        link.download = `feedback-analytics.${extension}`;

        document.body.appendChild(link);
        link.click();
        link.remove();

        URL.revokeObjectURL(downloadUrl);

        if (message) {
            message.textContent = `${format.toUpperCase()} report prepared successfully.`;
            message.className = "form-message success";
            message.style.display = "block";
        }

    } catch (error) {
        console.error(`${format.toUpperCase()} export error:`, error);

        if (message) {
            message.textContent = error.message || "Report download failed.";
            message.className = "form-message error";
            message.style.display = "block";
        }
    }
}

document.addEventListener("DOMContentLoaded", () => {
    document.getElementById("exportExcelButton")
        ?.addEventListener("click", () => {
            downloadAdminAnalyticsReport("xlsx");
        });

    document.getElementById("exportPDFButton")
        ?.addEventListener("click", () => {
            downloadAdminAnalyticsReport("pdf");
        });
});

/* =========================================================
   FEEDBACK FORM BUILDER
   ========================================================= */

let builderQuestions = [];
let builderPeriods = [];

const BUILDER_API = "/api/admin";

async function builderRequest(endpoint, options = {}) {
    const response = await fetch(`${BUILDER_API}${endpoint}`, {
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

function builderMessage(elementId, message, type = "success") {
    const element = document.getElementById(elementId);
    if (!element) return;

    element.textContent = message;
    element.className = `auth-message ${type}`;
    element.style.display = "block";
}

function builderEscape(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function openBuilderModal(id) {
    document.getElementById(id)?.classList.add("active");
}

function closeBuilderModal(id) {
    document.getElementById(id)?.classList.remove("active");
}

async function loadBuilderQuestions() {
    const data = await builderRequest("/form-fields");
    builderQuestions = data.fields || data.formFields || [];

    renderBuilderQuestions();
    updateBuilderStats();
}

function renderBuilderQuestions() {
    const container = document.getElementById("customQuestionList");
    if (!container) return;

    if (!builderQuestions.length) {
        container.innerHTML = `
            <div class="empty-state">
                No additional questions have been added yet.
            </div>`;
        return;
    }

    container.innerHTML = builderQuestions.map((question, index) => `
        <div class="builder-list-item">
            <div class="builder-item-number">
                ${String(index + 1).padStart(2, "0")}
            </div>

            <div class="builder-item-content">
                <strong>${builderEscape(question.label)}</strong>
                <p>${builderEscape(question.type)} response</p>
            </div>

            <span class="builder-item-type">
                ${question.is_required ? "Required" : "Optional"}
            </span>

            <button
                type="button"
                class="builder-remove-btn"
                data-delete-question="${question.id}"
                aria-label="Delete question"
            >×</button>
        </div>
    `).join("");
}

function updateBuilderStats() {
    const questionCount = document.getElementById("formQuestionCount");
    const criteriaCount = document.getElementById("formCriteriaCount");
    const savedFormCount = document.getElementById("savedFormCount");

    if (questionCount) {
        questionCount.textContent = builderQuestions.length;
    }

    if (criteriaCount) {
        criteriaCount.textContent = 4;
    }

    // The backend currently stores individual questions,
    // not separate reusable form templates.
    if (savedFormCount) {
        savedFormCount.textContent = "1";
    }
}

async function addBuilderQuestion(event) {
    event.preventDefault();

    const label = document.getElementById("customQuestionText")?.value.trim();
    let type = document.getElementById("customQuestionType")?.value;
    const required =
        document.getElementById("customQuestionRequired")?.value === "required";

    if (!label) {
        builderMessage("questionFormMessage", "Please enter a question.", "error");
        return;
    }

    let options = [];

    // Yes/No is stored using the backend's select field type.
    if (type === "yes_no") {
        type = "select";
        options = ["Yes", "No"];
    }

    try {
        await builderRequest("/form-fields", {
            method: "POST",
            body: JSON.stringify({
                label,
                type,
                is_required: required,
                options,
                display_order: builderQuestions.length + 1
            })
        });

        closeBuilderModal("questionModal");
        document.getElementById("questionForm")?.reset();

        await loadBuilderQuestions();

        builderMessage(
            "formBuilderMessage",
            "Your question has been added successfully."
        );

    } catch (error) {
        builderMessage("questionFormMessage", error.message, "error");
    }
}

async function deleteBuilderQuestion(id) {
    if (!confirm("Delete this question?")) return;

    try {
        await builderRequest(`/form-fields/${id}`, {
            method: "DELETE"
        });

        await loadBuilderQuestions();

        builderMessage(
            "formBuilderMessage",
            "Question deleted successfully."
        );

    } catch (error) {
        builderMessage("formBuilderMessage", error.message, "error");
    }
}

function previewBuilderForm() {
    const title =
        document.getElementById("feedbackFormTitle")?.value.trim()
        || "Academic Experience Feedback";

    const description =
        document.getElementById("feedbackFormDescription")?.value.trim()
        || "";

    const previewTitle = document.getElementById("previewFormTitle");
    const previewDescription =
        document.getElementById("previewFormDescription");
    const previewContent =
        document.getElementById("feedbackPreviewContent");

    if (previewTitle) previewTitle.textContent = title;
    if (previewDescription) previewDescription.textContent = description;

    if (!previewContent) return;

    const ratingScale =
        Number(document.getElementById("ratingScale")?.value || 5);

    previewContent.innerHTML = `
        <div class="form-group">
            <label>Overall Rating</label>
            <div class="rating-preview-stars">
                ${Array.from(
                    { length: ratingScale },
                    () => "☆"
                ).join(" ")}
            </div>
        </div>

        ${builderQuestions.map(question => `
            <div class="form-group">
                <label>
                    ${builderEscape(question.label)}
                    ${question.is_required ? "*" : ""}
                </label>

                ${
                    question.type === "rating"
                        ? `<select disabled>
                            <option>Choose a rating</option>
                            ${[1, 2, 3, 4, 5].map(n =>
                                `<option>${n}</option>`
                            ).join("")}
                           </select>`
                        : question.type === "select"
                            ? `<select disabled>
                                <option>Select an answer</option>
                                ${(question.options || []).map(option =>
                                    `<option>${builderEscape(option)}</option>`
                                ).join("")}
                               </select>`
                            : question.type === "textarea"
                                ? `<textarea rows="3" disabled></textarea>`
                                : `<input type="text" disabled>`
                }
            </div>
        `).join("")}
    `;

    openBuilderModal("feedbackPreviewModal");
}

async function loadBuilderPeriods() {
    const data = await builderRequest("/feedback-periods");
    builderPeriods = data.periods || [];

    const activeCount = builderPeriods.filter(period =>
        period.is_active
    ).length;

    const countElement = document.getElementById("activePeriodCount");

    if (countElement) {
        countElement.textContent = activeCount;
    }
}

async function saveBuilderPeriod() {
    const title =
        document.getElementById("feedbackPeriodTitle")?.value.trim();

    const startDate =
        document.getElementById("feedbackStartDate")?.value;

    const endDate =
        document.getElementById("feedbackEndDate")?.value;

    const shouldActivate =
        document.getElementById("feedbackPeriodActive")?.checked;

    if (!title || !startDate || !endDate) {
        builderMessage(
            "formBuilderMessage",
            "Please enter the period name and both dates.",
            "error"
        );
        return;
    }

    if (endDate < startDate) {
        builderMessage(
            "formBuilderMessage",
            "The end date must be after the start date.",
            "error"
        );
        return;
    }

    try {
        const result = await builderRequest("/feedback-periods", {
            method: "POST",
            body: JSON.stringify({
                title,
                start_date: startDate,
                end_date: endDate,
                is_active: false
            })
        });

        const newPeriod = result.period || result;

        if (shouldActivate && newPeriod.id) {
            await builderRequest(
                `/feedback-periods/${newPeriod.id}/activate`,
                { method: "PATCH" }
            );
        }

        await loadBuilderPeriods();

        builderMessage(
            "formBuilderMessage",
            "Feedback period saved successfully."
        );

    } catch (error) {
        builderMessage("formBuilderMessage", error.message, "error");
    }
}



/* =========================================================
   FEEDBACK STUDIO - CURRENT FORM BUILDER INTEGRATION
   ========================================================= */

let visualBuilderEditingId = null;
let visualBuilderEditingKey = null;
let visualBuilderFields = [];

async function initializeVisualFormBuilder() {
    const questionList = document.getElementById("customQuestionList");
    if (!questionList) return;

    await loadVisualBuilderFields();
    await loadVisualBuilderPeriodCount();

    document.getElementById("addQuestionButton")
        ?.addEventListener("click", () => {
            visualBuilderEditingId = null;
            visualBuilderEditingKey = null;
            document.getElementById("questionForm")?.reset();

            const heading = document.querySelector("#questionModal h2");
            if (heading) heading.textContent = "Add Feedback Question";

            document.getElementById("questionModal")
                ?.classList.add("active");
        });

    document.getElementById("closeQuestionModal")
        ?.addEventListener("click", closeVisualQuestionModal);

    document.getElementById("cancelQuestionModal")
        ?.addEventListener("click", closeVisualQuestionModal);

    document.getElementById("questionForm")
        ?.addEventListener("submit", saveVisualBuilderQuestion);

    questionList.addEventListener("click", async event => {
        const button = event.target.closest("[data-visual-question-action]");
        if (!button) return;

        const id = Number(button.dataset.id);
        const action = button.dataset.visualQuestionAction;

        if (action === "edit") {
            editVisualBuilderQuestion(id);
        }

        if (action === "status") {
            await toggleVisualBuilderQuestion(id);
        }

        if (action === "delete") {
            await deleteVisualBuilderQuestion(id);
        }
    });

    // Standard academic criteria are fixed to the existing
    // feedback database columns.
    document.getElementById("addCriteriaButton")
        ?.addEventListener("click", () => {
            const message = document.getElementById("formBuilderMessage");

            if (message) {
                message.textContent =
                    "The four standard academic criteria are maintained as fixed evaluation fields. Use Additional Questions to add more criteria or questions.";
                message.className = "auth-message";
            }
        });

    document.getElementById("saveFeedbackPeriodButton")
    ?.addEventListener("click", saveVisualBuilderPeriod);

    document.getElementById("previewFeedbackFormButton")
        ?.addEventListener("click", showVisualBuilderPreview);

    document.getElementById("closeFeedbackPreviewModal")
        ?.addEventListener("click", () => {
            document.getElementById("feedbackPreviewModal")
                ?.classList.remove("active");
        });


    // The existing backend currently stores custom questions,
    // not the general form title and rating preferences.
    const ratingScale = document.getElementById("ratingScale");

    ratingScale?.addEventListener("change", () => {
        const preview = document.getElementById("ratingPreviewStars");

        if (preview) {
            preview.textContent = Number(ratingScale.value) === 10
                ? "1  2  3  4  5  6  7  8  9  10"
                : "☆ ☆ ☆ ☆ ☆";
        }
    });

    document.getElementById("saveFeedbackFormButton")
        ?.addEventListener("click", () => {
            const message = document.getElementById("formBuilderMessage");

            if (message) {
                message.textContent =
                    "Your custom questions are saved automatically. Form title, description and rating settings are preview-only.";
                message.className = "auth-message success";
            }
        });
}


async function loadVisualBuilderFields() {
    const container = document.getElementById("customQuestionList");

    if (!container) return;

    container.innerHTML = "<p>Loading saved questions...</p>";

    try {
        const data = await adminRequest("/admin/form-fields");

        visualBuilderFields = data.fields || [];

        renderVisualBuilderFields();
        updateVisualBuilderCounts();

    } catch (error) {
        console.error("Form Builder loading error:", error);
        container.innerHTML = `
            <p class="form-message error">
                ${escapeAdminHTML(error.message)}
            </p>
        `;
    }
}

function renderVisualBuilderFields() {
    const container = document.getElementById("customQuestionList");
    if (!container) return;

    if (!visualBuilderFields.length) {
        container.innerHTML = `
            <div class="empty-state">
                <span>✦</span>
                <p>No additional questions have been created yet.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = visualBuilderFields.map((field, index) => {
        const active = Number(field.is_active) === 1;

        const typeLabels = {
            text: "Short text response",
            textarea: "Long text response",
            rating: "Rating response",
            select: "Selection response"
        };

        return `
            <div class="builder-list-item">
                <div class="builder-item-number">
                    ${String(index + 1).padStart(2, "0")}
                </div>

                <div class="builder-item-content">
                    <strong>${escapeAdminHTML(field.label)}</strong>
                    <p>${typeLabels[field.field_type] || escapeAdminHTML(field.field_type)}</p>
                </div>

                <span class="builder-item-type">
                    ${Number(field.is_required) === 1 ? "Required" : "Optional"}
                    · ${active ? "Enabled" : "Disabled"}
                </span>

                <div class="table-actions">
                    <button type="button"
                        data-visual-question-action="edit"
                        data-id="${field.id}">
                        Edit
                    </button>

                    <button type="button"
                        data-visual-question-action="status"
                        data-id="${field.id}">
                        ${active ? "Disable" : "Enable"}
                    </button>

                    <button type="button"
                        data-visual-question-action="delete"
                        data-id="${field.id}">
                        Delete
                    </button>
                </div>
            </div>
        `;
    }).join("");
}

function updateVisualBuilderCounts() {
    const activeFields = visualBuilderFields.filter(
        field => Number(field.is_active) === 1
    );

    setAdminValue("formQuestionCount", visualBuilderFields.length);
    setAdminValue("formCriteriaCount", 4);
}

async function loadVisualBuilderPeriodCount() {
    try {
        const data = await adminRequest("/admin/feedback-periods");
        const periods = data.periods || [];

        const activeCount = periods.filter(
            period => Number(period.is_active) === 1
        ).length;

        setAdminValue("activePeriodCount", activeCount);

    } catch (error) {
        console.error("Feedback period count:", error);
    }

    // General form configurations are not yet stored separately.
    setAdminValue("savedFormCount", "—");
}

function editVisualBuilderQuestion(id) {
    const field = visualBuilderFields.find(
        item => Number(item.id) === Number(id)
    );

    if (!field) return;

    visualBuilderEditingId = field.id;
    visualBuilderEditingKey = field.field_key || "";

    const label = document.getElementById("customQuestionText");
    const type = document.getElementById("customQuestionType");
    const required = document.getElementById("customQuestionRequired");

    if (label) label.value = field.label || "";

    if (type) {
        const fieldType = field.field_type === "select"
            ? "yes_no"
            : field.field_type;

        type.value = fieldType;
    }

    if (required) {
        required.value = Number(field.is_required) === 1
            ? "required"
            : "optional";
    }

    const heading = document.querySelector("#questionModal h2");
    if (heading) heading.textContent = "Edit Feedback Question";

    document.getElementById("questionModal")
        ?.classList.add("active");
}

async function saveVisualBuilderQuestion(event) {
    event.preventDefault();

    const message = document.getElementById("questionFormMessage");
    const saveButton = event.submitter;

    const label = document.getElementById("customQuestionText")
        ?.value.trim();

    const selectedType = document.getElementById("customQuestionType")
        ?.value;

    const required =
        document.getElementById("customQuestionRequired")?.value === "required";

    if (!label || !selectedType) {
        if (message) message.textContent = "Please complete all required fields.";
        return;
    }

    const fieldType = selectedType === "yes_no"
        ? "select"
        : selectedType;

    const generatedKey = label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .replace(/^[^a-z]+/, "");

    const fieldKey = visualBuilderEditingId
        ? (visualBuilderEditingKey || generatedKey)
        : generatedKey;

    if (!fieldKey) {
        if (message) message.textContent =
            "Please use a question label containing English letters or numbers.";
        return;
    }

    const payload = {
        label,
        field_key: fieldKey,
        field_type: fieldType,
        is_required: required,
        options: selectedType === "yes_no" ? ["Yes", "No"] : []
    };

    try {
        if (saveButton) saveButton.disabled = true;

        const endpoint = visualBuilderEditingId
            ? `/admin/form-fields/${visualBuilderEditingId}`
            : "/admin/form-fields";

        await adminRequest(endpoint, {
            method: visualBuilderEditingId ? "PUT" : "POST",
            body: JSON.stringify(payload)
        });

        closeVisualQuestionModal();
        await loadVisualBuilderFields();

        const builderMessage = document.getElementById("formBuilderMessage");

        if (builderMessage) {
            builderMessage.textContent = "Feedback question saved successfully.";
            builderMessage.className = "auth-message success";
        }

    } catch (error) {
        if (message) {
            message.textContent = error.message || "Unable to save the question.";
        }
    } finally {
        if (saveButton) saveButton.disabled = false;
    }
}

async function toggleVisualBuilderQuestion(id) {
    const field = visualBuilderFields.find(
        item => Number(item.id) === Number(id)
    );

    if (!field) return;

    try {
        await adminRequest(`/admin/form-fields/${id}/status`, {
            method: "PATCH",
            body: JSON.stringify({
                is_active: Number(field.is_active) === 1 ? false : true
            })
        });

        await loadVisualBuilderFields();

    } catch (error) {
        alert(error.message || "Unable to update question status.");
    }
}

async function deleteVisualBuilderQuestion(id) {
    if (!confirm("Delete this feedback question?")) return;

    try {
        await adminRequest(`/admin/form-fields/${id}`, {
            method: "DELETE"
        });

        await loadVisualBuilderFields();

    } catch (error) {
        alert(error.message || "Unable to delete this question.");
    }
}

function closeVisualQuestionModal() {
    document.getElementById("questionModal")
        ?.classList.remove("active");

    document.getElementById("questionForm")?.reset();

    visualBuilderEditingId = null;
    visualBuilderEditingKey = null;

    const heading = document.querySelector("#questionModal h2");
    if (heading) heading.textContent = "Add Feedback Question";

    const message = document.getElementById("questionFormMessage");
    if (message) message.textContent = "";
}

function showVisualBuilderPreview() {
    const title = document.getElementById("feedbackFormTitle")?.value
        || "Academic Experience Feedback";

    const description = document.getElementById("feedbackFormDescription")?.value
        || "Share your academic experience.";

    setAdminValue("previewFormTitle", title);
    setAdminValue("previewFormDescription", description);

    const content = document.getElementById("feedbackPreviewContent");

    if (content) {
        const questions = visualBuilderFields
            .filter(field => Number(field.is_active) === 1);

        content.innerHTML = `
            <div class="form-builder-card">
                <h3>Standard Evaluation Criteria</h3>
                <p>Teaching Clarity · Syllabus Coverage · Punctuality · Doubt Resolution</p>
            </div>

            ${questions.map(field => `
                <div class="form-builder-card">
                    <strong>${escapeAdminHTML(field.label)}</strong>
                    <p>${escapeAdminHTML(field.field_type)} response
                    ${Number(field.is_required) === 1 ? " · Required" : " · Optional"}</p>
                </div>
            `).join("")}
        `;
    }

    document.getElementById("feedbackPreviewModal")
        ?.classList.add("active");
}

document.addEventListener("DOMContentLoaded", initializeVisualFormBuilder);
async function saveVisualBuilderPeriod() {
    const title = document.getElementById("feedbackPeriodTitle")?.value.trim();
    const startDate = document.getElementById("feedbackStartDate")?.value;
    const endDate = document.getElementById("feedbackEndDate")?.value;

    const message = document.getElementById("formBuilderMessage");

    if (!title || !startDate || !endDate) {
        message.textContent = "Please complete all feedback period details.";
        return;
    }

    if (endDate < startDate) {
        message.textContent = "End date must be after the start date.";
        return;
    }

    try {
        await adminRequest("/admin/feedback-periods", {
            method: "POST",
            body: JSON.stringify({
                title,
                start_date: startDate,
                end_date: endDate
            })
        });

        message.textContent =
            "Feedback period saved! You can activate it from Feedback Periods.";

        await loadVisualBuilderPeriodCount();

    } catch (error) {
        message.textContent = error.message;
    }
}