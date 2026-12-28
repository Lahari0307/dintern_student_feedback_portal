# Feedback Studio — Student Feedback Portal

Feedback Studio is a full-stack academic feedback management system with dedicated Admin, Student, and Faculty modules.

## Features

### Admin Module
- Overview dashboard and feedback statistics
- Student and faculty management
- Department and subject management
- Faculty-subject assignments
- Feedback period management
- Custom feedback form builder
- Analytics and report exports (CSV, Excel, PDF)

### Student Module
- Student dashboard
- View assigned subjects and faculty
- Submit academic feedback
- Anonymous feedback
- Custom feedback questions
- Feedback library with search and filters
- View, edit, and delete eligible submissions

### Faculty Module
- Faculty dashboard
- Subject-wise feedback summaries
- Rating and criteria insights
- Feedback trends and comparisons
- Student feedback comments

### Authentication
- Role-based access
- Login and registration
- Email OTP verification
- Forgot-password and reset-password
- Change-password functionality
- Protected API routes

## Technology Stack

**Frontend:** HTML, CSS, JavaScript

**Backend:** Node.js, Express.js

**Database:** SQLite, better-sqlite3

**Libraries:** bcryptjs, jsonwebtoken, nodemailer, exceljs, pdfkit, dotenv, cors, cookie-parser, express-rate-limit

## Project Structure

- `backend/` — Server, database, API routes and email service
- `frontend/admin/` — Admin pages
- `frontend/student/` — Student pages
- `frontend/faculty/` — Faculty pages
- `frontend/css/` — Stylesheets
- `frontend/js/` — JavaScript files

## Installation

1. Clone the repository:

   `git clone https://github.com/Lahari0307/dintern_student_feedback_portal.git`

2. Open the project directory:

   `cd dintern_student_feedback_portal`

3. Install dependencies:

   `npm install`

4. Create a `.env` file in the project root using `.env.example` as a template.

5. Configure the environment variables:

   - `JWT_SECRET` — Authentication secret
   - `EMAIL_USER` — Email account for OTP delivery
   - `EMAIL_PASS` — Email app password or supported credential
   - `NODE_ENV` — Development or production

6. Start the development server:

   `npm run dev`

7. Open `http://localhost:5003` in your browser.

For a production-style local start, run `npm start`.

## API Route Groups

| Module | Base route |
|---|---|
| Authentication | `/api/auth` |
| Admin | `/api/admin` |
| Student | `/api/student` |
| Faculty | `/api/faculty` |

## Database

The application uses SQLite. Its local database is stored at `backend/feedback.db` and is excluded from Git.

For deployment, persistent storage must be configured for SQLite, or the application should be migrated to a managed database.

## Security

- Keep `.env` private.
- Never commit passwords, tokens, or database files.
- Use a strong, unique JWT secret.
- Configure production environment variables securely.

## Project Information

Developed as a Full Stack Development project for the DInterns internship programme.

**Feedback Studio — Making academic feedback meaningful.**
