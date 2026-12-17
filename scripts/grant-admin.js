const admin = require("firebase-admin");

const projectId = process.env.FIREBASE_PROJECT_ID;
const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();

if (!projectId || !clientEmail || !privateKey || !email) {
  throw new Error("Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY and ADMIN_EMAIL in your local environment.");
}

admin.initializeApp({ credential: admin.credential.cert({ projectId, clientEmail, privateKey }) });

(async () => {
  const user = await admin.auth().getUserByEmail(email);
  const claims = { ...(user.customClaims || {}), admin: true };
  await admin.auth().setCustomUserClaims(user.uid, claims);
  console.log("Administrator access granted to the existing account:", email);
  console.log("The user must sign out and sign in again for the new claim to appear.");
  await admin.app().delete();
})().catch(async error => {
  console.error("Could not grant administrator access:", error.message);
  try { await admin.app().delete(); } catch {}
  process.exitCode = 1;
});
