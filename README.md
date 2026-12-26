# allthesheets!
A responsive HSC program operations workspace, built for Shawana Maliha / 10 Minute School. Vercel-ready Node.js API and dependency-free HTML/CSS/JS dashboard.

## Run it on your computer
1. Extract the project ZIP. Open the `allthesheets` folder in VS Code (the folder containing package.json).
2. Install Node.js 20 or later.
3. Copy `.env.example` to `.env` (PowerShell: `Copy-Item .env.example .env`). Set ADMIN_PASSWORD to a new private password, plus SESSION_SECRET to a random string (generate: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`). Never put these in a git repository. The password supplied in chat is not embedded in code and should be rotated before public deployment.
4. Run `npm test`, then `npm run dev`.
5. Go to http://localhost:3000. The dashboard shows the actual exported planner snapshot captured December 26, 2026. NAS/file-delivery paths are masked in the snapshot. Requests in this local preview are saved in an ignored local file, not shared between devices.

## Connect live Google Sheets
The app reads the exact live planner spreadsheet and preserves the source tabs. No source sheet is modified by this app. The teacher request/notification log is a separate private spreadsheet.
1. In Google Cloud, enable Google Sheets API and create a service account. Create a private JSON key for that service account. Never upload this JSON file to a public repo or chat; enter the values into the environment variables on your own machine or Vercel dashboard.
2. Give the service account **Viewer** access to the existing HSC 27+HSC 28 Planner spreadsheet, ID already supplied in `.env.example`.
3. Make a new private Google spreadsheet named **allthesheets Workspace**. Add a sheet tab named exactly **Events**, with A1:D1 = Timestamp | Type | ID | Payload. Share this only with the service account and authorized admins; give the service account **Editor** access. Set WORKSPACE_SPREADSHEET_ID to this new file’s ID (the part between /d/ and /edit).
4. Set GOOGLE_SERVICE_ACCOUNT_EMAIL to the key's client_email, and GOOGLE_PRIVATE_KEY to the private_key (newlines preserved or escaped as \n). Set all required environment variables, then refresh the application. The backend uses server-side authentication; visitors never receive the Google credentials.
5. Admin > Compare sheets initializes the baseline. Subsequent comparisons record added, removed and changed upcoming classes, changes of shoot state, CF input and ready-to-upload changes. While the admin page is open, comparisons run every 2 minutes. Regular dashboard data refreshes every 2 minutes while open, and the Refresh button forces a fresh fetch.
6. Optional unattended check: add a `crons` property to vercel.json such as `"crons":[{"path":"/api/workspace?op=cron","schedule":"0 2 * * *"}]` (08:00 Dhaka daily), and set a strong CRON_SECRET in Vercel. The endpoint checks the authorization header. Confirm the plan supports the chosen schedule. It writes inbox change records, not external emails. Without configuring cron, sheet notifications update only when admin compares or leaves the page open.

## Deploy on Vercel
1. Create a **private GitHub repository** called `allthesheets`. Do not commit .env, Google JSON keys, or the local event log. Source includes a sanitized but internal schedule snapshot; keep the repository private.
2. In the extracted folder:
   ```
   git init
   git add .
   git commit -m "Initial allthesheets workspace"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/allthesheets.git
   git push -u origin main
   ```
3. Import that repository as a new Vercel project. Use the included vercel.json (Other framework, `public` output folder, no custom build). Add production environment variables from the example; deploy. Keep ALLOW_SNAPSHOT false in production unless you explicitly authorize team access to the dated snapshot. Without live credentials, production shows a connection-setup screen.
4. Share the deployed address only with the intended program team. Teacher selection is by name as requested: it is NOT proof of teacher identity. For a broader/public audience, enable access controls or SSO, and consider per-teacher accounts and additional rate limiting. The password protects admin APIs using an HTTP-only signed session cookie; never embed a password in public JavaScript. The simple login attempt limiter is per runtime and not a replacement for production-grade rate limits.
5. Teachers can use the workspace directly. Requests do not change the Google Planner automatically; admin reviews and applies them manually to avoid unapproved schedule edits. The shared event log must be connected to receive submissions across devices.

## Verified source mapping
- HSC 27: A:J (OB; included in teacher confirmation, not capacity).
- HSC 27 SMP: A:K. HSC 28: A:L. Demo class: B date, C time, E subject, F teacher, H topic.
- Q&A: A program B subject C assigned teacher E date F time G topic; personal email not sent to the browser.
- One Shot- STEM: A subject, B chapter, C teacher, D status, triples from E onwards.
- One Shot-NonSTEM: A subject, B chapter, C teacher, F video status, triples from G onwards.
- OPS Record Shoot S / NS: A subject B topic/part C teacher D date E start F end G NAS link.
- CF input & Content Factory: project A, batch B, subject C, teacher D, upload date F, upload time G, title I, chapter J/K, raw footage NAS AB, edit AM, delivery AQ, app upload AF. CF row is 46 columns A:AT.
- Changes: previous A:H, change type I, updated J:Q, stakeholder R (Shawana Maliha), email S blank, reason T, confirmation U, other ops V:AD blank. Topic mapping changes are added to reason/remarks because the source template has no dedicated mapping field. Rows are copyable as tab-separated values.

## Decisions / limits to review
- HSC 27 SMP and HSC 28 independently use 1/3/2 capacities at 4:30/6:30/8:30 PM. Demo has exactly **1 slot at 8:30 PM**; shared totals are 2/6/5 (13 slots per day).
- The snapshot contains 58 HSC 27 SMP rows (54 unique sessions), 130 actual HSC 28 classes (one additional dated blank entry omitted), 21 Demo classes in Jan 2027. Q&A January has not been added. Empty months are unverified rather than guaranteed free. Identical class codes on the same program/date/start time count once; combined courses are retained in the routine. Total free = max(0, pooled capacity − unique booked sessions). A program can use another program’s unused place, including an unused Demo place at 8:30 PM; a Demo class can only use the single 8:30 PM Demo allocation. Teacher selection affects only the monthly routine, not overall free capacity. Teacher conflicts are checked separately when a change is submitted. Date-wise availability and Teacher-wise routine have independent views. Empty dates in a populated month mean no rows were recorded, not proof of an operating day. This is a slot checker, not a complete duration-overlap or room scheduling engine.
- A valid nonempty NAS link is needed to classify edit pending; literal N/A, blank, and Pending are not valid. CF delivery is matched by normalized subject/paper and chapter text. Human review is essential for unmatched/multi-part rows; OPS Record Shoot S and NS currently have nearly identical contents in the export, so check the STEM feed. No automated edit or upload is made.
- The "new CF input" queue excludes chapters already found with NAS in CF and chapters admin marks entered. Use Copy CF row, paste in CF input, then mark entered. Actual upload date is left empty until provided; default upload time 19:00 can be changed per row.
- Caption maker lets you save four reusable templates (SOTM, Top Contributor, Class routine, Q&A routine); replace {month}, {batch}, {details}. Your existing official captions were not supplied, so no arbitrary approved copy was invented. Templates are browser-local until a shared template feature is added.
- Admin notifications and requests are server-side; first comparison establishes a baseline, not historical notifications. Snapshot is dated and masked. Live Google API and deployed multi-device behavior require the credentials/storage setup and must be verified on Vercel.

## Tests
`npm test` checks date/time normalization, January schedule parsing, independent capacities, NAS status classification, and both sheet export widths.
