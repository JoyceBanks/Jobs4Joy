# Jobs4Joy ✿ — v1
A single-user, mobile-first Y2K job radar. The browser demo uses clearly labeled fictional examples. Live search, daily email and Web Push require your own credentials and a published Netlify deployment. No AI API is required: fit scores use explainable keyword rules and are not hiring probabilities.

## Start here
1. Unzip this folder.. To try the demo on a computer, run `python -m http.server 8080 --directory public` from the project root and open http://localhost:8080. The demo is not a source of real jobs.
2. Put the project folder (including netlify.toml, public, netlify and package.json) into a **private GitHub repository**. In Netlify choose Add new project > Import an existing project and connect the repository. Publish directory is `public`; no build command is required. Do not drag-and-drop only the public directory if you want live functions.
3. In Netlify project configuration, add environment variables (Functions scope, production context) from the table below. Redeploy after changing them. Keep secrets out of GitHub and out of public files.
4. Visit the deployed site, open Me, enter APP_PASSWORD, save, and choose Find jobs. Password stays in sessionStorage until the session closes. This is a single-user app, not full multi-user authentication. The public shell/profile is visible to anyone with the link; do not add private personal data to profile.js unless you implement site-level access controls.
5. On iPhone (iOS 16.4+), open the HTTPS site in Safari, tap Share > Add to Home Screen, then open the installed icon, sign in with your password and tap Me > Enable phone notifications. Allow the permission prompt. Email does not require installation.

## Environment variables
| Variable | Value / source |
|---|---|
| APP_PASSWORD | Generate a unique random password, at least 16 characters. |
| ADZUNA_APP_ID | https://developer.adzuna.com/ — create an API account |
| ADZUNA_APP_KEY | Adzuna API key |
| MINIMUM_SALARY | 60000 (server digest threshold; separate from local UI preference) |
| BREVO_API_KEY | https://developers.brevo.com/docs/send-a-transactional-email |
| BREVO_FROM | Verified sender email in Brevo |
| DIGEST_TO | Your recipient email |
| VAPID_PUBLIC_KEY | Run `npm install` then `npm run keys` locally |
| VAPID_PRIVATE_KEY | Private half of that same keypair; never expose |
| VAPID_SUBJECT | `mailto:your-email@example.com` with your real email |

Netlify Blobs stores the live feed, subscription endpoints and digest history. Netlify's URL environment variable supplies the app link. Scheduled functions run twice at 13:00/14:00 UTC but only send when local Chicago time is 08:00, accounting for daylight saving. See Netlify's scheduled functions docs: https://docs.netlify.com/build/functions/scheduled-functions/. The scheduled function is designed for the published production deploy. Use the Netlify function logs to review email/push results; the hour guard means a manual invocation outside 8 AM will skip. Browser storage is local, so saved/tracked jobs are not synced across devices and clearing site data erases them. The server avoids repeat IDs in recent digests. Email and push may fail independently; the digest records delivery attempts, not guaranteed delivery, and does not retry failed channels that day.

## Search and matching
Adzuna US search (https://developer.adzuna.com/docs/search) runs six role queries around Houston plus six remote-keyword queries, capped at 20 results each, within the last seven days. Provider results are not independently verified; remote keywords are a heuristic, not proof of Texas eligibility. Known maximum salary below $60k is excluded by default; unknown or estimated pay is retained and labeled. Provider links may redirect to a job board, not directly to the employer. Match scores use title, skills and seniority signals; read the original job requirements. API quotas and pricing can change; check provider terms before deploying and ensure you have permission to use this data. The project uses Adzuna, Brevo, Netlify Blobs and standards-based Web Push; no OpenAI API key is needed. Review any usage limits or costs first.

## Tests
`npm test` runs pure matching tests without credentials. `npm install` installs backend dependencies. `npm run dev` launches Netlify Dev (requires network and may require Netlify login). Production live API, email, push, scheduling and iPhone installation must be tested with your own deployment; they have not been tested end-to-end here.
