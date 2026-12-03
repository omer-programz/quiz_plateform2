# Live Quiz Platform — Revised Semester Project Proposal

## Problem

Classroom quizzes need an easy way to admit students, keep time, score responses, and tell teachers which questions need review. Teachers also need two ways to deliver the same kind of assessment. Students can take a quiz individually or progress through it together as a class.

## Objective

Develop a responsive browser-based platform that gives a teacher control over quiz creation, session start and results, while allowing a student to join using a six-digit code and their name.

## Scope and acceptance criteria

| Area | Acceptance criteria |
| --- | --- |
| Teacher workspace | Teachers register, sign in, create and edit quizzes before hosting them, and see only their own quizzes and results. |
| Exam mode | Students receive shuffled questions and options, work under a server-controlled deadline, save answers, and receive a score after submission. |
| Live mode | Students join a waiting room. A teacher starts a timed question for the whole class, advances the room, and finishes the session to submit the remaining attempts. |
| Integrity controls | The browser can submit on focus loss, page reload, and fullscreen exit where available. The API authorizes attempt requests and enforces question deadlines server-side. |
| Assessment results | The teacher can choose automatic grading or mark an answer key after submissions. Results show grades, question-level accuracy, per-answer feedback and CSV export. |
| Administration | An authorized administrator can search and sort a read-only account table and view platform totals. |
| Verification and delivery | Source includes API and UI tests, browser scenarios, a local setup guide and deployment configuration. |

## Technology

React and Vite provide the student and teacher interfaces. React Router handles navigation, Redux Toolkit maintains teacher sign-in state, and TanStack Table powers the admin account list. Express exposes the API, TypeORM maps the PostgreSQL schema, and Socket.IO tells connected classroom browsers to refresh their server state. JWTs authorize teacher and student requests. PostgreSQL can run locally or on Neon.

## Expected outcome

A teacher can create a quiz, share its code and review the class’s performance. A student can participate in a timed assessment on a phone or computer. The repository can be demonstrated locally and configured for Render and Vercel.
