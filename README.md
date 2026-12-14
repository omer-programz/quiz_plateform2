# Live Quiz Platform

A teacher creates a quiz, shares a six-digit code, and reviews student scores and question-level results. Students enter their name and code from a browser.

- **Exam mode** lets each student start when ready. The server shuffles questions and options, saves responses, and grades at submission or after the exam deadline.
- **Live mode** opens a classroom waiting room. The teacher starts the quiz and advances the class through one timed question at a time. Each student sees independently shuffled answer options. The teacher ends the session to submit remaining attempts.
- **Administration** provides a read-only account table with search, sorting and platform totals. Administrators are granted the role from the server.
- **Results** include marks, percentages, letter grades, answer review, question accuracy and CSV export.

## Run on your computer

Use Node.js 22.12+ on the 22.x line or Node.js 24.x, npm and PostgreSQL. The database can run locally, via Docker, or on a Neon branch.

1. From the extracted project folder, start the local database with Docker Desktop if you need one.

   ```sh
   docker compose up -d db
   ```

2. Copy `quiz-backend/.env.example` to `quiz-backend/.env`. For Docker, the example database settings already match. For Neon, replace `DATABASE_URL` and set `DATABASE_SSL=true`. Generate a new JWT secret and paste the output as `JWT_SECRET`.

   ```sh
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

3. Start the API and website in separate terminals opened at the project root.

   | Terminal | Commands |
   | --- | --- |
   | API | `cd quiz-backend`, then `npm ci`, then `npm run dev` |
   | Website | `cd quiz-frontend`, then `npm ci`, then `npm run dev` |

4. Open [the teacher sign-in page](http://localhost:5173/teacher/login), create an account, and build a quiz. Open [the student join page](http://localhost:5173/) in another browser window, private session, or device. Quiz content can be edited until its first session opens. Opening a session locks the questions that will be used for scoring.

For an admin demo, register an account first. From `quiz-backend`, run `npm run admin:grant -- you@example.com`. Sign out and sign in again to see **Admin panel** on the teacher dashboard.

## Grade after submissions

1. In **Create New Quiz**, select **Grade after submissions** under **Grading**. The quiz can be saved with no answer key. **Automatic** remains the default and requires a correct option for every question.
2. After students submit, open **Results → Evaluate & grade**. For a live quiz, finish the session first. Select one correct option for each question and click **Publish grades**.
3. Review the updated scores, percentages and letter grades in the results table. Click **View** next to a student for the selected and correct options in that student's original order. Students can click **Refresh result** in their current quiz tab after publication.

Each correct answer earns its configured marks. Wrong and unanswered questions earn zero points. The server automatically submits exam attempts when the overall timer expires. Blank short- and long-answer responses are recorded as automatic zero-mark grades and do not block publication; written responses containing an answer still require teacher grading. The final A/B/C/D/F grade is based on the student's percentage, so skipping one question does not automatically force an overall F. The grade cutoffs are A at 90%, B at 80%, C at 70%, D at 60%, and F below 60%. Publishing closes open exam join codes and applies the answer key to all submitted attempts for the quiz. You can also correct an existing automatic quiz's answer key from Results.

### Update an existing local installation

Stop the frontend and backend with Ctrl+C. Extract the grading update and copy the contents of its `live-quiz-platform` folder into your existing project folder, replacing matching source files. Keep your `quiz-backend/.env` and the existing PostgreSQL volume. Start the backend and frontend again. The backend updates the schema on startup.

## Test

Run API and browser tests against a dedicated local or staging database. They create accounts and quiz records.

| Check | Command and setup |
| --- | --- |
| API integration | Create a dedicated `live_quiz_test` database, set `TEST_DATABASE_URL` in the backend `.env`, then run `npm test` from `quiz-backend`. For the bundled Docker database, create it with `docker compose exec db createdb -U quiz live_quiz_test`. |
| React components | Run `npm test` from `quiz-frontend`. |
| Production build and lint | Run `npm run build` and `npm run lint` from `quiz-frontend`. |
| Cypress browser tests | Start both local services. Run `npx cypress install` if Cypress has no local binary, then `npm run test:e2e` from `quiz-frontend`. |
| Phone on Wi-Fi | Keep the API running and start Vite with `npm run dev -- --host 0.0.0.0`. Add `http://YOUR_PC_LAN_IP:5173` to the comma-separated backend `CLIENT_URL` values and restart the API. On the same Wi-Fi, open that URL on the phone, join a code, and check the result on the teacher screen. |

## Deploy on Render, Vercel and Neon

1. Create a private repository and push the extracted source. For a single repository, use the included `render.yaml` and set Vercel’s root directory to `quiz-frontend`. For the two private repositories described in the original handoff, push each service folder as its own repository and leave the host’s root directory at the corresponding repository root.
2. Create a Render Node web service. Use `npm ci --omit=dev` to build, `npm start` to start, and `/api/health` as the health check. Set `DATABASE_URL` to a Neon connection string with a rotated database password. Generate a fresh `JWT_SECRET` and set `CLIENT_URL` to the exact frontend origin. Keep a single Render instance for in-process Socket.IO rooms.
3. Import the frontend into Vercel as a Vite project. Set `VITE_API_URL` to the Render origin, such as `https://your-quiz-api.onrender.com`. The frontend’s `vercel.json` handles direct navigation to nested routes.
4. Open the deployed frontend on two devices. Verify registration, one exam, one live session, grading, and CSV download. Use `/api/health` on the Render domain to verify database readiness.

TypeORM initializes the database schema when the API starts. Test an existing Neon database on a branch before upgrading it. Fullscreen and focus checks depend on browser support, so test the deployed app on the phone browsers students will use.

[Render web services](https://render.com/docs/web-services) · [Render health checks](https://render.com/docs/health-checks) · [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite) · [Neon connection strings](https://neon.com/docs/connect/connect-from-any-app)

## Project documents

[Updated proposal](docs/PROJECT-PROPOSAL.md) · [Implementation and verification report](docs/PROJECT-REPORT.md)


## Assessment Studio V3

The assessment builder supports mixed question types:
- Multiple-choice questions with automatic or teacher-set answer keys.
- Short-answer and long-answer responses with optional word limits, marking guides, and per-question marks.
- Optional per-question timers and an optional overall exam duration.
- Teacher-controlled student result visibility and a setting to block clipboard paste in written-answer fields.
- Written responses can be graded individually by the teacher with marks and feedback.

New quiz and question fields are added by the existing TypeORM schema synchronization on backend startup. Existing quizzes remain multiple-choice by default, retain their current timing defaults, and continue using the existing teacher authentication and student join-code flow.

The teacher workspace uses a responsive navigation shell with a compact mobile navigation bar. Student entry, exam, live assessment, submission and result screens use the same responsive visual system.

For written-response questions, clipboard paste prevention is enforced in the browser interface. As with any browser-only restriction, it is a deterrent rather than a security boundary; submitted text is still validated and stored by the API.
