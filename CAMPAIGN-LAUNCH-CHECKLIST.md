# Campaign launch checklist

This repository currently contains a frontend preview only. Do not advertise applications as open until every item below is completed.

## Organizer and campaign clarity
- [ ] Confirm authorization to use the organizer name and portrait.
- [ ] Publish genuine organizer contact details and a privacy contact.
- [ ] Publish eligibility, geographic restrictions, opening/closing dates and time zone.
- [ ] Publish exact prize quantities, cash currency, device model/condition, trip inclusions, travel restrictions, taxes/fees and delivery process.
- [ ] Publish objective selection criteria, judging process, tie-break rules and winner notification method.
- [ ] Do not imply a prize is guaranteed until secured. Get legal review in the countries where promoted.

## Privacy and safeguarding
- [ ] Adult-only participation (18+) for this initial version; do not accept applications from minors.
- [ ] Collect only necessary data; keep phone number optional unless genuinely required.
- [ ] Publish retention/deletion periods and an access/deletion request process.
- [ ] Never request bank credentials, card numbers, passwords, one-time codes, crypto seed phrases or private keys.
- [ ] Never charge an application, processing, release or prize-claim fee.
- [ ] Keep application data and evidence private by default.
- [ ] Require applicants to share only media they own or have permission to share, with third-party private details redacted.

## Technical launch
- [ ] Configure a dedicated Firebase project, Authentication and App Check.
- [ ] Implement trusted server-side application validation and abuse/rate limiting.
- [ ] Replace deny-all Firestore rules only with reviewed, least-privilege rules.
- [ ] Implement signed Cloudinary uploads with file type/size limits, moderation and deletion controls.
- [ ] Configure admin access with MFA and role-based authorization.
- [ ] Configure and verify transactional email.
- [ ] Test privacy, access controls, upload failures, abuse controls and deletion workflow.
- [ ] Add the approved Dave portrait at assets/dave-photo.jpg after confirming permission to publish it.
- [ ] Run a complete test application before opening the campaign.

## Applicant accounts and progress dashboard
- [ ] Add Firebase web app settings to `firebase-config.js` (web config only; never add service-account secrets).
- [ ] Enable Email/Password and email verification in Firebase Authentication.
- [ ] Add the deployed Netlify domain to Firebase Authentication authorized domains.
- [ ] Deploy the reviewed Firestore rules.
- [ ] Create administrator accounts and assign the `admin: true` custom claim using a trusted Admin SDK environment; never let the browser assign admin roles.
- [ ] Build and test trusted application submission, validation, reference generation and private media upload before accepting entries.
- [ ] Test account creation, email verification, sign-in, sign-out, password reset, applicant-only reads and admin-only status changes.
