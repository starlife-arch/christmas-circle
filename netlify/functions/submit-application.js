const crypto = require("crypto");
const { configureServices, response, allowedOrigin, requireApplicant, methodGuard } = require("./utils");

const clean = (value, max = 3000) => typeof value === "string" ? value.trim().slice(0, max) : "";
const validEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

async function notifyEmail(to, subject, text) {
  if (!to || !process.env.BREVO_API_KEY || !process.env.EMAIL_FROM_ADDRESS) return false;
  try {
    const result = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "accept": "application/json", "api-key": process.env.BREVO_API_KEY, "content-type": "application/json" },
      body: JSON.stringify({ sender: { name: process.env.EMAIL_FROM_NAME || "The Christmas Circle", email: process.env.EMAIL_FROM_ADDRESS }, to: [{ email: to }], subject, textContent: text })
    });
    if (!result.ok) console.error("Application notification email failed:", result.status);
    return result.ok;
  } catch (error) { console.error("Application notification email error:", error.message); return false; }
}

exports.handler = async event => {
  const origin = allowedOrigin(event);
  const guard = methodGuard(event, origin);
  if (guard) return guard;
  if (process.env.APPLICATIONS_ENABLED !== "true") return response(503, { error: "Applications are not open yet." }, origin);
  try {
    const user = await requireApplicant(event);
    const body = JSON.parse(event.body || "{}");
    if (body.adultConfirmed !== true || body.mediaPermissionConfirmed !== true || body.privacyAccepted !== true) {
      return response(400, { error: "Please confirm the eligibility, media permissions and privacy statements." }, origin);
    }
    const applicant = {
      name: clean(body.name, 160),
      email: clean(body.email, 254).toLowerCase(),
      country: clean(body.country, 100),
      whatsapp: clean(body.whatsapp, 40),
      city: clean(body.city, 100),
      contact: clean(body.contact, 30),
      since: clean(body.since, 300),
      howBecameFriends: clean(body.howBecameFriends, 3000),
      howStayInTouch: clean(body.howStayInTouch, 2000),
      memorableExperience: clean(body.memorableExperience, 3000),
      whyConsider: clean(body.whyConsider, 3000),
      memoriesDescription: clean(body.memoriesDescription, 1500),
      giftWish: clean(body.giftWish, 100),
      giftReason: clean(body.giftReason, 2000),
      tripPreferences: clean(body.tripPreferences, 1500),
      payoutPreference: clean(body.payoutPreference, 100),
      dateVaultAwareness: clean(body.dateVaultAwareness, 40),
      dateVaultDiscovery: clean(body.dateVaultDiscovery, 80),
      dateVaultMembership: clean(body.dateVaultMembership, 40)
    };
    if (!applicant.name || !applicant.email || !applicant.country || !applicant.whatsapp || !applicant.city || !applicant.contact || !applicant.howBecameFriends || !applicant.memorableExperience || !applicant.whyConsider || !validEmail(applicant.email) || applicant.email !== String(user.email || "").toLowerCase()) {
      return response(400, { error: "Complete all required fields and use the email address on your verified account." }, origin);
    }
    if (!/^\+[1-9]\d{7,14}$/.test(applicant.whatsapp.replace(/[\s()-]/g, ""))) {
      return response(400, { error: "Enter a valid WhatsApp number including its country code." }, origin);
    }
    const media = Array.isArray(body.media) ? body.media : [];
    const requiredPhotos = media.filter(item => item && item.purpose === "required-photo" && item.resourceType === "image");
    const distinctRequiredPhotos = new Set(requiredPhotos.map(item => item.publicId));
    if (distinctRequiredPhotos.size < 3 || distinctRequiredPhotos.size > 12 || media.length > 20) {
      return response(400, { error: "Upload at least three required photographs. The total media limit is 20 files." }, origin);
    }
    const { admin, cloudinary } = configureServices();
    const verifiedMedia = [];
    const seenPublicIds = new Set();
    for (const item of media) {
      if (!item || typeof item.publicId !== "string" || !["image", "video"].includes(item.resourceType) || !["required-photo", "optional"].includes(item.purpose) || (item.purpose === "required-photo" && item.resourceType !== "image")) {
        return response(400, { error: "One or more uploaded files are invalid." }, origin);
      }
      if (seenPublicIds.has(item.publicId)) return response(400, { error: "Duplicate media files are not allowed." }, origin);
      seenPublicIds.add(item.publicId);
      const expectedPrefix = `christmas-circle/${user.uid}/`;
      if (!item.publicId.startsWith(expectedPrefix) || item.publicId.length > 400) {
        return response(400, { error: "One or more uploaded files do not belong to your account." }, origin);
      }
      const asset = await cloudinary.api.resource(item.publicId, {
        resource_type: item.resourceType,
        type: "authenticated"
      });
      const maxBytes = item.resourceType === "video" ? 50 * 1024 * 1024 : 10 * 1024 * 1024;
      const allowedFormats = item.resourceType === "video" ? ["mp4", "mov", "webm"] : ["jpg", "jpeg", "png", "webp"];
      const expectedFolder = `christmas-circle/${user.uid}`;
      const reportedFolder = asset.asset_folder || asset.folder;
      const belongsToApplicant = asset.public_id.startsWith(expectedPrefix) && (!reportedFolder || reportedFolder === expectedFolder);
      if (asset.bytes > maxBytes || !belongsToApplicant || asset.resource_type !== item.resourceType || !allowedFormats.includes(String(asset.format || "").toLowerCase())) {
        return response(400, { error: "An uploaded file exceeds the allowed size or folder restrictions." }, origin);
      }
      verifiedMedia.push({
        publicId: asset.public_id,
        resourceType: item.resourceType,
        format: asset.format,
        bytes: asset.bytes,
        purpose: item.purpose === "required-photo" ? "required-photo" : "optional"
      });
    }
    if (new Set(verifiedMedia.filter(item => item.purpose === "required-photo" && item.resourceType === "image").map(item => item.publicId)).size < 3) {
      return response(400, { error: "At least three verified photographs are required." }, origin);
    }
    const db = admin.firestore();
    const doc = db.collection("applications").doc(user.uid);
    const existing = await doc.get();
    if (existing.exists) {
      return response(409, { error: "An application is already linked to this account. Check your applicant dashboard for its progress." }, origin);
    }
    const reference = "CC-" + crypto.randomBytes(5).toString("hex").toUpperCase();
    await doc.create({
      applicantUid: user.uid,
      reference,
      applicant,
      media: verifiedMedia,
      status: "submitted",
      timeline: [{
        title: "Application received",
        message: "Your application has been received and is awaiting review.",
        dateLabel: new Date().toISOString()
      }],
      latestUpdate: "Your application has been received and is awaiting review.",
      submittedAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });
    await Promise.all([
      notifyEmail(applicant.email, "Your Christmas Circle application was received", "Your application "+reference+" has been received. Sign in to your account to follow its progress. No payment is required."),
      notifyEmail(process.env.ADMIN_NOTIFICATION_EMAIL || "", "New Christmas Circle application", "A new application has been submitted. Sign in to the private administrator area to review it. Applicant details and uploaded media are not included in this email.")
    ]);
    return response(201, { success: true, reference, status: "submitted" }, origin);
  } catch (error) {
    console.error("Application submission error:", error.message);
    return response(error.statusCode || 500, { error: error.statusCode ? error.message : "We could not submit your application. Please check your uploads and try again." }, origin);
  }
};
