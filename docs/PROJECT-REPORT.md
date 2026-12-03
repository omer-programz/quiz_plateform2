# Live Quiz Platform — Implementation Report

## Abstract

The Live Quiz Platform gives a teacher two ways to run multiple-choice quizzes. Exam mode gives students separate timers and randomized question order. Live mode synchronizes a class around the teacher’s current question. PostgreSQL stores answers, attempts and grades. Teachers can export results for offline review.

## Work completed

| Component | Implementation |
| --- | --- |
| Quiz management | Teacher accounts, quiz creation, draft editing, random six-digit join codes and ownership checks. |
| Exam delivery | Shuffled questions and answers, server deadline, answer saving, timed submission and scores. |
| Live delivery | Waiting room, teacher controls, one active question, per-question countdown, synchronized progression and final submission. |
| Assessment integrity | Attempt-scoped JWTs, quiz access checks, optional fullscreen and focus monitoring, and transactional answer saving and submission. |
| Reporting | Score, grade, reason, answer review, question accuracy and CSV download. |
| Teacher evaluation | The teacher can publish or correct the answer key after submissions. The application grades all submitted attempts and releases selected and correct options to students. |
| Administration | Searchable, sortable TanStack account table and platform totals, guarded by a server-assigned admin role. |
| Deployment preparation | Environment templates, local PostgreSQL configuration, Render setup and Vercel SPA routing. |

## Data model

A teacher account owns quizzes. Each quiz contains four-option questions and may have multiple sessions. Each student attempt belongs to one session and stores the question order, option order, answers, timestamps, state and score. Live session rows also store the current question and its server deadline. Quiz questions are locked once the first session opens to keep scoring consistent across sessions.

## How a live session runs

1. The teacher opens a live lobby and shares the join code.
2. The server creates a waiting attempt for each student and rejects duplicate names in the session. Students receive the first question after the teacher starts.
3. The server accepts answers up to the current question deadline. Socket.IO signals browsers to reload current state, and periodic HTTP refreshes help them recover when the connection drops.
4. The teacher advances to the next question after the timer or finishes the session to submit any remaining attempts. Automatic grades are available on submission. Deferred grades are available after the teacher publishes the answer key.

## Verification

Eight Supertest integration tests passed against local PostgreSQL. Three React Testing Library component tests passed. The Vite production build and lint checks passed.

A separate Chromium run verified draft editing, exam submission, correct scoring, results and CSV download. It also exercised a timed live quiz in three independent browser sessions, including two mobile student viewports, and verified focus-change auto-submission. The grading flow was tested from quiz creation through publishing and per-answer review. A database upgrade test preserved a previously recorded quiz, answer key, submission and score. The included Cypress specifications could not run because the Cypress binary download was blocked in the verification environment. Actual phone hardware has not been tested.

## Deployment status

The package includes instructions for private GitHub repositories and for hosting the API on Render, the frontend on Vercel, and the database on Neon. The hosted services and physical phone smoke test are pending.
