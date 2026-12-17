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
Open `index.html` in a browser. The application flow is a design preview; submissions remain disabled until Firebase, signed Cloudinary uploads, anti-abuse controls, and published campaign terms are configured.
