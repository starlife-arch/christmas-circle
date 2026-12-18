const { configureServices, response, allowedOrigin, requireAdmin, methodGuard } = require("./utils");
const { sendBrandedEmail } = require("./email-template");

const statuses = new Set(["submitted", "under_review", "more_information_required", "information_received", "shortlisted", "selected", "not_selected", "appeal_submitted", "appeal_accepted", "appeal_declined"]);
const clean = (value, max = 500) => typeof value === "string" ? value.trim().slice(0, max) : "";

async function notifyApplicant(email, reference, status) {
  if (!email || !process.env.BREVO_API_KEY || !process.env.EMAIL_FROM_ADDRESS) return;
  try {
    await sendBrandedEmail(email, "Your Christmas Circle application has been updated", {
      title: "There is an update to your application",
      message: "The status of your application is now: " + status.replaceAll("_", " ") + ". Sign in to your account to read the latest update.",
      reference,
      buttonLabel: "View application dashboard"
    });
  } catch (error) {
    console.error("Status notification email error:", error.message);
  }
}

exports.handler = async event => {
  const origin = allowedOrigin(event);
  const guard = methodGuard(event, origin);
  if (guard) return guard;
  try {
    const user = await requireAdmin(event);
    const body = JSON.parse(event.body || "{}");
    const { admin, cloudinary } = configureServices();
    const db = admin.firestore();

    if (body.action === "users") {
      const pageToken = clean(body.pageToken, 2048) || undefined;
      const page = await admin.auth().listUsers(1000, pageToken);
      const users = page.users.map(account => ({
        name: account.displayName || "",
        email: account.email || "",
        emailVerified: account.emailVerified === true,
        createdAt: account.metadata?.creationTime || ""
      }));
      return response(200, { users, nextPageToken: page.pageToken || null }, origin);
    }

    if (body.action === "list") {
      const snapshot = await db.collection("applications").orderBy("submittedAt", "desc").limit(100).get();
      const applications = snapshot.docs.map(doc => {
        const data = doc.data();
        return {
          id: doc.id,
          reference: data.reference || doc.id,
          applicant: data.applicant || {},
          status: data.status || "submitted",
          timeline: Array.isArray(data.timeline) ? data.timeline : [],
          latestUpdate: data.latestUpdate || "",
          requestedInfo: data.requestedInfo || null,
          appeal: data.appeal || null,
          submittedAt: data.submittedAt?.toDate?.()?.toISOString?.() || null,
          media: Array.isArray(data.media) ? data.media.map(item => ({
            publicId: item.publicId,
            resourceType: item.resourceType,
            format: item.format,
            bytes: item.bytes,
            purpose: item.purpose
          })) : []
        };
      });
      return response(200, { applications, limit: 100, adminEmail: user.email || "" }, origin);
    }

    if (body.action === "update") {
      const id = clean(body.id, 128);
      const status = clean(body.status, 60);
      const message = clean(body.message, 500);
      if (!id || !statuses.has(status) || !message) {
        return response(400, { error: "Choose a valid status and enter a short update for the applicant." }, origin);
      }
      const ref = db.collection("applications").doc(id);
      const result = await db.runTransaction(async transaction => {
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists) return false;
        const data = snapshot.data();
        const timeline = Array.isArray(data.timeline) ? data.timeline.slice(-49) : [];
        const dateLabel = new Date().toISOString();
        const title = status.replaceAll("_", " ").replace(/\b\w/g, char => char.toUpperCase());
        timeline.push({ title, message, dateLabel, actor: user.email || "Authorised administrator" });
        transaction.update(ref, {
          status,
          timeline,
          latestUpdate: message,
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        return true;
      });
      if (!result) return response(404, { error: "Application not found." }, origin);
      try {
        const updated = (await ref.get()).data();
        const applicantUser = await admin.auth().getUser(updated.applicantUid);
        await notifyApplicant(applicantUser.email, updated.reference || id, status);
      } catch (emailError) {
        console.error("Applicant status notification skipped:", emailError.message);
      }
      return response(200, { success: true }, origin);
    }

    if (body.action === "media") {
      const id = clean(body.id, 128);
      const index = Number(body.index);
      if (!id || !Number.isInteger(index) || index < 0 || index > 29) {
        return response(400, { error: "Invalid media request." }, origin);
      }
      const snapshot = await db.collection("applications").doc(id).get();
      if (!snapshot.exists) return response(404, { error: "Application not found." }, origin);
      const data = snapshot.data();
      const item = Array.isArray(data.media) ? data.media[index] : null;
      if (!item || !["image", "video"].includes(item.resourceType) || typeof item.publicId !== "string" || !item.publicId.startsWith("christmas-circle/" + data.applicantUid + "/")) {
        return response(404, { error: "Media item not found." }, origin);
      }
      const asset = await cloudinary.api.resource(item.publicId, { resource_type: item.resourceType, type: "authenticated" });
      if (asset.resource_type !== item.resourceType || asset.public_id !== item.publicId || asset.format !== item.format) {
        return response(404, { error: "Media item could not be verified." }, origin);
      }
      const url = cloudinary.utils.private_download_url(item.publicId, item.format, {
        resource_type: item.resourceType,
        type: "authenticated",
        expires_at: Math.floor(Date.now() / 1000) + 300
      });
      return response(200, { url, expiresInSeconds: 300 }, origin);
    }

    return response(400, { error: "Unsupported administrator action." }, origin);
  } catch (error) {
    console.error("Administrator request error:", error.message);
    return response(error.statusCode || 500, { error: error.statusCode ? error.message : "The administrator request could not be completed." }, origin);
  }
};
