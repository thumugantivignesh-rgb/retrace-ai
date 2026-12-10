# RETRACE

A campus lost-and-found archive with guided reporting, private photos, ranked matches, ownership verification and administrator-reviewed handover. The existing HTML/CSS layout now uses a TypeScript browser entry point. Vite builds the frontend and Express serves it alongside the API from one origin.

## Run the campus demo

Use Node.js 24 and npm. From the repository root run:

```sh
npm ci
npm run build
npm test
npm run demo
```

Open http://localhost:8080. The demo uses a one-hour, HTTP-only session cookie and an isolated, in-memory archive. A new browser profile starts a separate campus scenario. Restarting the process resets demo data. Production mode never seeds demo records or enables persona switching.

1. Open **My matches** as the demo student. Compare the lost earbuds with the pair found at Central Library.
2. Select **Start ownership verification**. For this fictional scenario, the student remembers a blue comet sticker inside the case lid. Submit the detail.
3. Close the dialog and select **Switch to demo administrator**. Open **Review evidence**, compare the two accounts, and approve handover or decline the answer.
4. After the simulated handover, select **Confirm item returned**. Switch back to the student to see the case status and notifications.

To run browser checks, install Python Playwright and Chromium, then run `python tests/check.py` against the running demo. Set `CHROMIUM` or `RETRACE_URL` to override the browser executable or URL. The browser test uses its own session. Earlier browser-local reports remain readable under **My reports** on their original origin.

## Production configuration

Copy `.env.example` to `.env` for local use. Set `APP_MODE=cloud` and start the built server with `node --env-file=.env dist/server/server.js`. Cloud Run injects the variables directly. The server refuses to start with missing Firebase or storage configuration in cloud mode.

| Variable | Purpose |
| --- | --- |
| APP_MODE | Only the literal value `demo` enables in-memory services. |
| PORT | HTTP listener, defaults to 8080. Cloud Run sets this. |
| GOOGLE_CLOUD_PROJECT | Project shared by Firebase Auth and the default Firestore database. |
| FIREBASE_WEB_API_KEY, FIREBASE_AUTH_DOMAIN | Public Firebase web application settings used for Google sign-in. |
| GCS_BUCKET | Private bucket name for server-validated report photos. |
| GEMINI_API_KEY | Server-side Gemini Developer API credential, supplied through Secret Manager. |
| GEMINI_MODEL | Gemini model supporting structured output and inline images. Defaults to `gemini-2.5-flash`. |

Production uses Application Default Credentials from the runtime service account. For local cloud testing use developer ADC. Restrict the public Firebase web key to Firebase Authentication services. Keep the separate Gemini key server-side.

## Data and access

Firebase verifies the bearer ID token and checks revocation on every protected request. The trusted Firebase custom claim `admin: true` controls administrator access. Set the claim with the Firebase Admin SDK in a trusted operator environment, preserving existing claims. Sign out and in again to refresh the ID token. The runtime itself only needs permission to read Firebase users.

Firestore stores `users`, `reports` (Lost/Found discriminator), `matches`, `verification`, `cases`, `notifications`, `audit`, `claimAttempts`, and hourly `quotas`. Documents that change a case, record a transition and notify participants commit in a transaction. Report creation accepts a client-generated UUID for safe retries. A retried creation with the same payload resumes analysis or matching. In a dedicated project, deny direct client reads/writes in Firestore and Cloud Storage for Firebase rules. Use uniform bucket-level access and public access prevention in GCS. All app access goes through Express.

Signed-in users can search open reports. The API removes private notes, image access and account identifiers from public report projections. Report owners and administrators can view private photos through an authenticated route. Administrators review finder evidence and submitted answers during a pending claim. Lost-item reporters can claim matching found reports. Only an administrator can approve handover and confirm return. Each claimant can submit up to three answers for a found item, including across duplicate lost reports. The final decline locks it. Manual archive/reopen is available outside a recovery case.

Gemini extracts structured attributes from descriptions and optional images, selects a safe verification question category, and provides an on-demand match explanation with discrepancies. Fixed question wording prevents generated questions from revealing private answers. The API validates model output and bounds request time. On analysis failure the record shows the reason and matching uses supplied facts. Demo scoring is deterministic and never calls Gemini. Ranking points combine text overlap, brand, color, visual features, location, category and time. They measure similarity, not probability of ownership.

The archive reads the current report collection and synchronously compares opposite-type reports. This is intended for a small hackathon archive. For larger deployments, paginate the archive, index candidate retrieval, and move analysis and matching to a durable job queue. Notifications are in-app.

## Cloud Run deployment after project approval

1. Choose a Google Cloud project, billing account and region. In the approved project enable Cloud Run, Cloud Build, Artifact Registry, Firebase Authentication/Identity Toolkit, Firestore, Cloud Storage and Secret Manager. Enable Gemini API access for the project that owns the Gemini key.
2. Add Firebase to the project, register a Web app, and enable the **Google** sign-in provider. Record the web API key and auth domain. Create the default Firestore Native mode database and a dedicated private bucket. Use the intended service region for data residency.
3. Create a dedicated runtime service account. Grant it **Cloud Datastore User** on the database project, **Storage Object User** on the dedicated bucket, **Firebase Authentication Viewer** on the project, and **Secret Manager Secret Accessor** on the specific Gemini secret. Store the Gemini key as a secret named `retrace-gemini`. Grant the deployer permission to deploy from source and act as the runtime account. The build identity needs the Cloud Run Builder role for source deployments.
4. In Cloud Shell, clone this repository, check out the reviewed commit, and set the shell variables below to the real values. Run the command only when ready to deploy. Source deployment builds the checked-in Dockerfile. Public ingress allows visitors to reach the frontend and sign-in screen. Protected API operations still require Firebase authentication.

```sh
gcloud run deploy retrace \
  --source . --project "$PROJECT_ID" --region "$REGION" \
  --service-account "$RUNTIME_SERVICE_ACCOUNT" \
  --allow-unauthenticated --port 8080 --memory 512Mi \
  --min-instances 0 --max-instances 2 --concurrency 10 --timeout 120 \
  --set-env-vars "APP_MODE=cloud,GOOGLE_CLOUD_PROJECT=$PROJECT_ID,GCS_BUCKET=$BUCKET,FIREBASE_WEB_API_KEY=$WEB_KEY,FIREBASE_AUTH_DOMAIN=$AUTH_DOMAIN,GEMINI_MODEL=$MODEL" \
  --set-secrets "GEMINI_API_KEY=retrace-gemini:1"
```

5. Add the resulting Cloud Run hostname to **Firebase Authentication → Settings → Authorized domains**. Open `/healthz` and check for `{"status":"ok"}`. Verify Google sign-in with two different accounts, file opposite reports and test approval using a separately authorized administrator. Review Firestore records and private bucket access. Cloud logs include request identifiers, timing and status without request bodies or credentials.

For a local container smoke test:

```sh
docker build -t retrace .
docker run --rm -e APP_MODE=demo -p 8080:8080 retrace
```

## API entry points

| Route | Access and purpose |
| --- | --- |
| GET /healthz, GET /api/config | Liveness and public client configuration |
| GET /api/workspace | Authorized archive, own matches, cases and notifications |
| GET/PATCH /api/me | Read or update the signed-in user's profile |
| POST /api/reports, PATCH /api/reports/:id | File a report or archive/reopen an owned report |
| GET /api/reports/:id/photo | Stream a private image |
| POST /api/matches/:id/explanation | Ask Gemini to explain a participant’s match |
| POST /api/cases | Lost-item owner starts verification |
| POST /api/cases/:id/action | Submit an answer, approve, retry or confirm return |
| GET /api/cases/:id/review | Administrator reviews private evidence |
| PATCH /api/notifications/:id | Owner marks notification read |
| GET /api/audit/:subject | Administrator inspects the transition history |
| POST /api/demo/persona | Switch roles inside the current demo sandbox only |

## Vercel

Use the repository root, Vite preset, `npm ci --include=dev`, `npm run build` and `dist/public`. The connected frontend calls the Express Function under `/api`. Open `/api/health` to check liveness. Without cloud settings Vercel starts the labeled in-memory demo; demo sessions can reset on cold starts or instance changes. For persistent reports set `APP_MODE=cloud`, supply the Firebase and bucket settings above, and configure server credentials (ADC or a sensitive `FIREBASE_SERVICE_ACCOUNT_JSON` environment variable). Add the Vercel host to Firebase authorized domains. Supply Gemini credentials only in the server environment. Redeploy after changing settings.

### Firebase sign-in on Vercel

Set `APP_MODE=cloud` for real sign-in. Add `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, and `VITE_FIREBASE_APP_ID` to the deployment environment and redeploy so Vite can embed the public web configuration. The project ID must match `GOOGLE_CLOUD_PROJECT`. Enable Google sign-in and add the deployed hostname to Firebase Authentication's authorized domains. Set `GCS_BUCKET` and supply server credentials separately. Keep server credentials and Gemini keys outside the `VITE_` namespace. The older server-provided public Firebase web key and auth domain still work as fallbacks.

Set `APP_MODE=demo` and redeploy to use the isolated archive and its student/administrator switch. If `APP_MODE` is unset, Vercel uses demo mode when server cloud settings are absent. Cloud Run defaults to cloud mode. Public Vite variables alone do not switch the server to cloud mode.
