const admin = require("firebase-admin");
const { v2: cloudinary } = require("cloudinary");

let firebaseReady = false;
function configureServices() {
  if (!firebaseReady) {
    const projectId = process.env.FIREBASE_PROJECT_ID;
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
    if (!projectId || !clientEmail || !privateKey) {
      throw new Error("Firebase Admin environment variables are not configured.");
    }
    admin.initializeApp({ credential: admin.credential.cert({ projectId, clientEmail, privateKey }) });
    firebaseReady = true;
  }
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
    throw new Error("Cloudinary environment variables are not configured.");
  }
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true
  });
  return { admin, cloudinary };
}

function response(statusCode, payload, origin) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": origin || "null",
      "Vary": "Origin",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Allow-Methods": "POST, OPTIONS"
    },
    body: JSON.stringify(payload)
  };
}

function allowedOrigin(event) {
  const configured = (process.env.ALLOWED_ORIGINS || "").split(",").map(v => v.trim()).filter(Boolean);
  const origin = event.headers.origin || event.headers.Origin || "";
  return configured.includes(origin) ? origin : "";
}

async function requireAdmin(event) {
  const header = event.headers.authorization || event.headers.Authorization || "";
  if (!header.startsWith("Bearer ")) {
    const error = new Error("Administrator sign-in is required.");
    error.statusCode = 401;
    throw error;
  }
  const { admin } = configureServices();
  const decoded = await admin.auth().verifyIdToken(header.slice(7), true);
  if (!decoded.email_verified || decoded.admin !== true) {
    const error = new Error("This account is not authorized to access the administrator area.");
    error.statusCode = 403;
    throw error;
  }
  return decoded;
}

async function requireApplicant(event) {
  const header = event.headers.authorization || event.headers.Authorization || "";
  if (!header.startsWith("Bearer ")) {
    const error = new Error("Sign in is required.");
    error.statusCode = 401;
    throw error;
  }
  const { admin } = configureServices();
  const decoded = await admin.auth().verifyIdToken(header.slice(7), true);
  if (!decoded.email_verified) {
    const error = new Error("Verify your email address before continuing.");
    error.statusCode = 403;
    throw error;
  }
  return decoded;
}

function methodGuard(event, origin) {
  if (!origin) return response(403, { error: "This website is not allowed to use this endpoint." }, "null");
  if (event.httpMethod === "OPTIONS") return response(204, {}, origin);
  if (event.httpMethod !== "POST") return response(405, { error: "Method not allowed." }, origin);
  return null;
}

module.exports = { configureServices, response, allowedOrigin, requireApplicant, requireAdmin, methodGuard };
