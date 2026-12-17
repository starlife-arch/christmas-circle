# The Christmas Circle — With Dave

A temporary Christmas 2026 friendship-appreciation campaign website.

## Stack
- Netlify hosting
- Firebase (Firestore and Authentication)
- Cloudinary for media, using a signed-upload backend
- Vanilla HTML, CSS and JavaScript for the initial frontend

## Safety and launch requirements
- The public site must clearly publish the organizer's identity, eligibility, prize availability, selection criteria, closing date, and contact details before applications open.
- Adult applicants only for the initial launch. Do not collect information from anyone under 18.
- Never collect bank login details, card numbers, wallet private keys, recovery phrases, or payment credentials. Payment preference is optional and must not be treated as payout authorization.
- Do not accept applicant media until a signed upload endpoint, file limits, retention policy, and access controls are configured.
- Firestore rules deny access by default until the trusted submission/admin backend is implemented and reviewed.
- No prize, payout, device, or trip is guaranteed by submitting an application. Publish accurate terms before opening applications.

## Local preview
Open `index.html` in a browser. The application flow is connected to the secure Netlify Functions, but the server rejects all uploads and submissions by default. The campaign remains closed until the organizer has configured the services, published the official terms and privacy notice, completed administrator and security testing, and deliberately enables intake.

## Secure application backend (deployment configuration required)

This branch adds two Netlify Functions:
- `/.netlify/functions/create-upload-signature`: verifies a Firebase ID token and returns a short-lived Cloudinary signature for authenticated media uploads.
- `/.netlify/functions/submit-application`: verifies the applicant's Firebase ID token and verified email, validates the submission, checks that uploaded assets belong to that applicant's private Cloudinary folder, and creates one Firestore application per account.

### Required Netlify environment variables

Set these in **Netlify → Site configuration → Environment variables** for the site and deploy contexts. Never put the private values in frontend files or GitHub.

- `FIREBASE_PROJECT_ID`
- `FIREBASE_CLIENT_EMAIL`
- `FIREBASE_PRIVATE_KEY` (the service-account private key; preserve newlines or use escaped `\\n`)
- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`
- `ALLOWED_ORIGINS` (comma-separated exact origins, including the production site and any preview domain being tested)
- `APPLICATIONS_ENABLED` (leave unset or set to `false`; only set to `true` after all launch checks and published terms are complete)

Install dependencies with `npm install`; Netlify installs the root `package.json` dependencies during deployment. The Cloudinary account must support authenticated asset delivery. Configure retention/deletion and moderation policies before accepting real uploads.

### Important current limitation

The browser form now uses verified Firebase accounts, signed Cloudinary uploads and the submission function. Both endpoints are disabled unless `APPLICATIONS_ENABLED=true`; keep this flag unset while the administrator workflow, App Check or equivalent abuse controls, privacy/retention controls, and end-to-end tests are being completed. Signed uploads are capped per account per UTC day. The existing deny-by-default Firestore rules are intentionally unchanged.


## Private administrator review

- Open `/admin.html` on the deployed site. The page is not linked from the public navigation.
- Administrator sign-in uses Firebase Authentication, but the server grants access only when the verified ID token contains the trusted Firebase custom claim `admin: true`.
- Never add an administrator-creation form to the public site. A trusted project operator must assign the custom claim from a secure server-side Admin SDK environment. Do not share service-account keys or passwords in chat, source control, or frontend files.
- The administrator API lists up to 100 applications, allows status/timeline updates, and issues five-minute Cloudinary private-download links only after checking the administrator claim and the stored asset identity.
- Applicant media remains private in Cloudinary as authenticated assets. Do not switch these uploads to public delivery.

### Launch gate

Keep `APPLICATIONS_ENABLED` unset or `false`. Before changing it to `true`, verify all Firebase and Cloudinary secrets, the exact allowed origins, the administrator custom claim, the published campaign terms and privacy notice, media retention/deletion rules, abuse controls, and the full applicant/admin flows on a private deploy preview. The admin page being present does not mean the campaign is ready to launch.

### Granting the first administrator

1. Create the intended administrator account through the normal Firebase sign-up flow and verify its email.
2. On a trusted computer or private Cloud Shell session, set the four environment variables `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, and `ADMIN_EMAIL`. Use the service-account credentials privately; never commit them or paste them into a chat.
3. Install dependencies with `npm install`, then run `npm run grant-admin`. The script only grants the administrator claim to an existing account matching `ADMIN_EMAIL`; it does not create accounts.
4. Sign out of the website and sign in again so Firebase refreshes the account's custom claim.

Only a trusted project owner should run this command. Keep the administrator account secure and do not share its password. If administrator access must be revoked, remove the `admin` custom claim using a trusted Admin SDK environment.

## Applicant communications, follow-up requests and appeals

The communications feature adds:
- Email alerts for new accounts, submitted applications, status updates, information requests, applicant replies, and appeals.
- Private applicant-to-admin messaging, with a global administrator switch to disable or re-enable chat.
- Administrator-authored follow-up requests with written questions and requested photo/video uploads.
- A single appeal after a "Not selected" decision. The backend enforces the one-appeal limit transactionally.
- Private message storage under each application. Email alerts contain no application answers, personal contact details, or media.

### Additional Netlify environment variables

Set these in the Netlify site's production environment (never commit actual values):
- `BREVO_API_KEY`: Brevo transactional email API key.
- `EMAIL_FROM_ADDRESS`: a verified sender address in Brevo.
- `EMAIL_FROM_NAME`: optional sender display name; defaults to The Christmas Circle.
- `ADMIN_NOTIFICATION_EMAIL`: administrator inbox for account, application, reply, follow-up and appeal alerts.

If the Brevo variables are not configured, the application and messaging workflows still save to Firestore, but email alerts are skipped. Configure and test email delivery before opening applications.

The new endpoint is `/.netlify/functions/communications`. It verifies Firebase ID tokens and administrator custom claims server-side. Do not loosen Firestore rules to allow client-side writes to applications, messages, requests or appeals.

### Launch and testing

Keep `APPLICATIONS_ENABLED=false` until the administrator has tested account alerts, application-submission alerts, status emails, information requests (including private media), messaging, chat disable/enable, and the one-time appeal workflow. Verify that a second appeal is rejected. Confirm the published Privacy Notice explains retention and deletion of applicant media and messages.
