
const API_URL = "http://localhost:5003/api/feedback";

// ======================================
// DOM ELEMENTS
// ======================================

const feedbackForm = document.getElementById("feedback-form");
const feedbackContainer = document.getElementById("feedback-container");
const subjectFilter = document.getElementById("subject-filter");
const formMessage = document.getElementById("form-message");

const totalFeedback = document.getElementById("total-feedback");
const averageRating = document.getElementById("average-rating");
const totalSubjects = document.getElementById("total-subjects");

const ratingHint = document.getElementById("rating-hint");

let allFeedback = [];
let editingFeedbackId = null;


// ======================================
// HELPER FUNCTIONS
// ======================================

// Safely display user-submitted text
function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

// Format date
function formatDate(dateValue) {
    const date = new Date(dateValue + " UTC");

    if (Number.isNaN(date.getTime())) {
        return "Recently";
    }

    return date.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric"
    });
}

// Display form messages
function showMessage(message, type) {
    formMessage.textContent = message;
    formMessage.className = `form-message ${type}`;
}

// Get selected rating
function getSelectedRating() {
    const selected = document.querySelector(
        'input[name="rating"]:checked'
    );

    return selected ? Number(selected.value) : 0;
}


// ======================================
// RATING HINT
// ======================================

document.querySelectorAll('input[name="rating"]').forEach(input => {

    input.addEventListener("change", () => {

        const messages = {
            1: "We'll work harder to improve. ♡",
            2: "Thank you for your honest feedback.",
            3: "We're glad you shared your experience.",
            4: "We're happy you had a good experience!",
            5: "Wonderful! Thank you for the love. ♡"
        };

        if (ratingHint) {
            ratingHint.textContent = messages[input.value];
        }
    });

});


// ======================================
// LOAD FEEDBACK
// ======================================

async function loadFeedback() {

    try {

        const response = await fetch(API_URL);

        if (!response.ok) {
            throw new Error("Could not fetch feedback.");
        }

        allFeedback = await response.json();

        updateStatistics();
        updateSubjectFilter();
        displayFeedback();

    } catch (error) {

        console.error("Loading error:", error);

        feedbackContainer.innerHTML = `
            <div class="empty-state">
                <h3>Unable to load feedback</h3>
                <p>Please check whether the backend server is running.</p>
            </div>
        `;
    }
}


// ======================================
// DASHBOARD STATISTICS
// ======================================

function updateStatistics() {

    const total = allFeedback.length;

    const average = total
        ? allFeedback.reduce(
            (sum, item) => sum + Number(item.rating), 0
        ) / total
        : 0;

    const subjects = new Set(
        allFeedback.map(item => item.subject)
    );

    totalFeedback.textContent = total;
    averageRating.textContent = average.toFixed(1);
    totalSubjects.textContent = subjects.size;
}


// ======================================
// SUBJECT FILTER
// ======================================

function updateSubjectFilter() {

    const selectedValue = subjectFilter.value;

    const subjects = [
        ...new Set(allFeedback.map(item => item.subject))
    ].sort();

    subjectFilter.innerHTML = `
        <option value="all">All Subjects</option>

        ${subjects.map(subject => `
            <option value="${escapeHTML(subject)}">
                ${escapeHTML(subject)}
            </option>
        `).join("")}
    `;

    if (subjects.includes(selectedValue)) {
        subjectFilter.value = selectedValue;
    } else {
        subjectFilter.value = "all";
    }
}


// ======================================
// DISPLAY FEEDBACK CARDS
// ======================================

function displayFeedback() {

    const selectedSubject = subjectFilter.value;

    const filteredFeedback = selectedSubject === "all"
        ? allFeedback
        : allFeedback.filter(
            item => item.subject === selectedSubject
        );

    if (filteredFeedback.length === 0) {

        feedbackContainer.innerHTML = `
            <div class="empty-state">
                <h3>No feedback yet</h3>
                <p>Your feedback collection will appear here. ♡</p>
            </div>
        `;

        return;
    }

    feedbackContainer.innerHTML = filteredFeedback.map(item => {

        const name = escapeHTML(item.student_name);

        const initials = name
            .split(" ")
            .filter(Boolean)
            .map(part => part[0])
            .join("")
            .slice(0, 2)
            .toUpperCase();

        const rating = Math.max(
            1,
            Math.min(5, Number(item.rating) || 1)
        );

        return `
            <article class="feedback-card">

                <div class="feedback-card-top">

                    <div class="feedback-student">

                        <div class="feedback-avatar">
                            ${initials}
                        </div>

                        <div>
                            <h4>${name}</h4>

                            <span class="feedback-date">
                                ${formatDate(item.created_at)}
                            </span>
                        </div>

                    </div>

                    <div class="feedback-actions">

                        <button
                            class="edit-button"
                            data-id="${Number(item.id)}"
                            title="Edit feedback"
                            type="button"
                        >
                            Edit
                        </button>

                        <button
                            class="delete-button"
                            data-id="${Number(item.id)}"
                            aria-label="Delete feedback"
                            title="Delete feedback"
                            type="button"
                        >
                            &times;
                        </button>

                    </div>

                </div>

                <div class="feedback-stars">
                    ${"★".repeat(rating)}${"☆".repeat(5 - rating)}
                </div>

                <div class="feedback-subject">
                    ${escapeHTML(item.subject)}
                </div>

                <p class="feedback-comment">
                    ${escapeHTML(item.comments)}
                </p>

                <div class="feedback-card-bottom">
                    <span>${rating}/5 rating</span>
                </div>

            </article>
        `;

    }).join("");
}


// ======================================
// SUBMIT NEW FEEDBACK
// ======================================

feedbackForm.addEventListener("submit", async event => {

    event.preventDefault();

    const studentName = document
        .getElementById("student-name").value.trim();

    const email = document
        .getElementById("student-email").value.trim();

    const subject = document
        .getElementById("subject").value.trim();

    const comments = document
        .getElementById("comments").value.trim();

    const rating = getSelectedRating();

    if (!rating) {
        showMessage("Please select a star rating.", "error");
        return;
    }

    const feedbackData = {
        student_name: studentName,
        email,
        subject,
        rating,
        comments
    };

    const submitButton = feedbackForm.querySelector(
        'button[type="submit"]'
    );

    const originalButtonText = submitButton.textContent;

    submitButton.disabled = true;
    submitButton.textContent = "Submitting...";

    try {

        const response = await fetch(API_URL, {
            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify(feedbackData)
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(
                result.message || "Submission failed."
            );
        }

        showMessage(
            "Your feedback has been submitted successfully! ♡",
            "success"
        );

        feedbackForm.reset();

        if (ratingHint) {
            ratingHint.textContent =
                "Choose a rating that feels right.";
        }

        await loadFeedback();

    } catch (error) {

        console.error("Submission error:", error);

        showMessage(error.message, "error");

    } finally {

        submitButton.disabled = false;
        submitButton.textContent = originalButtonText;

    }
});


// ======================================
// FILTER FEEDBACK
// ======================================

subjectFilter.addEventListener("change", displayFeedback);


// ======================================
// EDIT FEEDBACK MODAL
// ======================================

// Create modal
const editModal = document.createElement("div");

editModal.className = "edit-modal hidden";

editModal.innerHTML = `
    <div class="edit-modal-content">

        <button
            type="button"
            class="edit-modal-close"
            aria-label="Close"
        >
            &times;
        </button>

        <h2>Edit Your Feedback</h2>

        <p>Make changes to your feedback below. ♡</p>

        <form id="edit-feedback-form">

            <label for="edit-name">Student Name</label>
            <input
                type="text"
                id="edit-name"
                required
            >

            <label for="edit-email">Email Address</label>
            <input
                type="email"
                id="edit-email"
                required
            >

            <label for="edit-subject">Subject</label>
            <input
                type="text"
                id="edit-subject"
                required
            >

            <label for="edit-rating">Rating</label>

            <select id="edit-rating" required>
                <option value="5">★★★★★ - Excellent</option>
                <option value="4">★★★★ - Very Good</option>
                <option value="3">★★★ - Good</option>
                <option value="2">★★ - Fair</option>
                <option value="1">★ - Needs Improvement</option>
            </select>

            <label for="edit-comments">Your Comments</label>

            <textarea
                id="edit-comments"
                required
            ></textarea>

            <p
                class="edit-modal-message"
                id="edit-modal-message"
                role="alert"
            ></p>

            <div class="edit-modal-buttons">

                <button
                    type="button"
                    class="edit-cancel-button"
                >
                    Cancel
                </button>

                <button
                    type="submit"
                    class="edit-save-button"
                >
                    Save Changes
                </button>

            </div>

        </form>

    </div>
`;

document.body.appendChild(editModal);


// Modal elements
const editForm = document.getElementById("edit-feedback-form");
const editMessage = document.getElementById("edit-modal-message");


// ======================================
// OPEN EDIT MODAL
// ======================================

function openEditModal(feedbackId) {

    editingFeedbackId = feedbackId;

    const feedback = allFeedback.find(
        item => String(item.id) === String(feedbackId)
    );

    if (!feedback) return;

    document.getElementById("edit-name").value =
        feedback.student_name;

    document.getElementById("edit-email").value =
        feedback.email;

    document.getElementById("edit-subject").value =
        feedback.subject;

    document.getElementById("edit-rating").value =
        feedback.rating;

    document.getElementById("edit-comments").value =
        feedback.comments;

    editMessage.textContent = "";

    editModal.classList.remove("hidden");
}


// ======================================
// CLOSE EDIT MODAL
// ======================================

function closeEditModal() {

    editModal.classList.add("hidden");

    editingFeedbackId = null;

    editForm.reset();
    editMessage.textContent = "";
}

editModal.querySelector(".edit-modal-close")
    .addEventListener("click", closeEditModal);

editModal.querySelector(".edit-cancel-button")
    .addEventListener("click", closeEditModal);

editModal.addEventListener("click", event => {

    if (event.target === editModal) {
        closeEditModal();
    }

});


// ======================================
// SAVE UPDATED FEEDBACK
// ======================================

editForm.addEventListener("submit", async event => {

    event.preventDefault();

    if (!editingFeedbackId) return;

    const updatedFeedback = {

        student_name: document
            .getElementById("edit-name").value.trim(),

        email: document
            .getElementById("edit-email").value.trim(),

        subject: document
            .getElementById("edit-subject").value.trim(),

        rating: Number(
            document.getElementById("edit-rating").value
        ),

        comments: document
            .getElementById("edit-comments").value.trim()

    };

    const saveButton = editForm.querySelector(
        ".edit-save-button"
    );

    saveButton.disabled = true;
    saveButton.textContent = "Saving...";

    try {

        const response = await fetch(
            `${API_URL}/${editingFeedbackId}`,
            {
                method: "PUT",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify(updatedFeedback)
            }
        );

        const result = await response.json();

        if (!response.ok) {
            throw new Error(
                result.message || "Unable to update feedback."
            );
        }

        closeEditModal();

        await loadFeedback();

    } catch (error) {

        console.error("Update error:", error);

        editMessage.textContent = error.message;

    } finally {

        saveButton.disabled = false;
        saveButton.textContent = "Save Changes";

    }

});


// ======================================
// FEEDBACK CARD ACTIONS
// EDIT + DELETE
// ======================================

feedbackContainer.addEventListener("click", async event => {

    // EDIT BUTTON
    const editButton = event.target.closest(".edit-button");

    if (editButton) {

        openEditModal(editButton.dataset.id);

        return;
    }

    // DELETE BUTTON
    const deleteButton = event.target.closest(".delete-button");

    if (!deleteButton) return;

    const feedbackId = deleteButton.dataset.id;

    const confirmed = confirm(
        "Are you sure you want to delete this feedback?"
    );

    if (!confirmed) return;

    try {

        const response = await fetch(
            `${API_URL}/${feedbackId}`,
            {
                method: "DELETE"
            }
        );

        const result = await response.json();

        if (!response.ok) {
            throw new Error(
                result.message || "Unable to delete feedback."
            );
        }

        await loadFeedback();

    } catch (error) {

        console.error("Delete error:", error);

        alert(error.message);

    }

});


// ======================================
// LOAD FEEDBACK WHEN PAGE OPENS
// ======================================

document.addEventListener("DOMContentLoaded", loadFeedback);

// ==========================================
// PAGE NAVIGATION
// ==========================================

function showPage(pageName) {

    // Hide all page views
    document.querySelectorAll(".page-view").forEach(page => {
        page.classList.remove("active");
    });

    // Show the selected page
    const selectedPage = document.querySelector(
        `.page-view[data-view="${pageName}"]`
    );

    if (selectedPage) {
        selectedPage.classList.add("active");
    }

    // Update active sidebar link
    document.querySelectorAll(".nav-link").forEach(link => {
        link.classList.remove("active");

        if (link.dataset.page === pageName) {
            link.classList.add("active");
        }
    });

    // Start the selected page from the top
    window.scrollTo({
        top: 0,
        behavior: "smooth"
    });
}


// Sidebar navigation
document.querySelectorAll(".nav-link").forEach(link => {

    link.addEventListener("click", function(event) {

        event.preventDefault();

        const pageName = this.dataset.page;

        showPage(pageName);

    });

});


// Navigation from buttons and internal links
document.querySelectorAll('a[href="#submit-feedback"], a[href="#feedback-list"], a[href="#overview"]').forEach(link => {

    link.addEventListener("click", function(event) {

        event.preventDefault();

        const pageMap = {
            "#overview": "overview",
            "#submit-feedback": "share-feedback",
            "#feedback-list": "feedback-library"
        };

        showPage(pageMap[this.getAttribute("href")]);

    });

});
