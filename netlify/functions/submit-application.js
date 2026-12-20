const crypto = require("crypto");
const { configureServices, response, allowedOrigin, requireApplicant, methodGuard } = require("./utils");
const { sendBrandedEmail } = require("./email-template");

const clean = (value, max = 3000) => typeof value === "string" ? value.trim().slice(0, max) : "";
const validEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

async function notifyEmail(to, subject, text, reference = "", buttonUrl = "https://christmas-circle.netlify.app/#account") {
  if (!to) return false;
  return sendBrandedEmail(to, subject, {
    title: subject,
    message: text,
    reference,
    buttonUrl,
    buttonLabel: "View application dashboard"
  });
}

exports.handler = async event => {
  const origin = allowedOrigin(event);
  const guard = methodGuard(event, origin);
  if (guard) return guard;

  if (process.env.APPLICATIONS_ENABLED !== "true") {
    return response(503, { error: "Applications are not open yet. Please check back soon." }, origin);
  }

  try {
    const user = await requireApplicant(event);
    const body = JSON.parse(event.body || "{}");

    if (body.adultConfirmed !== true) {
      return response(400, { error: "You must confirm that you are at least 18 years old to apply." }, origin);
    }
    if (body.privacyAccepted !== true || body.mediaPermissionConfirmed !== true) {
      return response(400, { error: "Please accept the privacy notice and confirm the photograph permissions before submitting." }, origin);
    }

    // The verified Firebase token is the source of truth for the applicant email.
    // Do not reject a valid signed-in applicant because a stale form field differs.
    const applicantEmail = clean(user.email, 254).toLowerCase();
    if (!validEmail(applicantEmail)) {
      return response(400, { error: "Your verified account does not contain a valid email address. Please sign in again." }, origin);
    }

    const applicant = {
      name: clean(body.name, 160),
      email: applicantEmail,
      country: clean(body.country, 100),
      whatsapp: clean(body.whatsapp, 40),
      city: clean(body.city, 120),
      contact: clean(body.contact, 500),
      since: clean(body.since, 10000),
      howBecameFriends: clean(body.howBecameFriends, 10000),
      howStayInTouch: clean(body.howStayInTouch, 10000),
      memorableExperience: clean(body.memorableExperience, 10000),
      whyConsider: clean(body.whyConsider, 10000),
      memoriesDescription: clean(body.memoriesDescription, 10000),
      giftWish: clean(body.giftWish, 10000),
      giftReason: clean(body.giftReason, 10000),
      tripPreferences: clean(body.tripPreferences, 10000),
      payoutPreference: clean(body.payoutPreference, 300),
      dateVaultAwareness: clean(body.dateVaultAwareness, 10000),
      dateVaultDiscovery: clean(body.dateVaultDiscovery, 10000),
      dateVaultMembership: clean(body.dateVaultMembership, 10000)
    };

    const requiredAnswers = [
      ["Full legal names", applicant.name],
      ["Country of residence", applicant.country],
      ["WhatsApp number", applicant.whatsapp],
      ["City or town", applicant.city],
      ["Preferred contact method", applicant.contact],
      ["When and where the friendship began", applicant.since],
      ["How they became friends", applicant.howBecameFriends],
      ["How they stay in touch", applicant.howStayInTouch],
      ["Most memorable experience", applicant.memorableExperience],
      ["Why the friendship should be considered", applicant.whyConsider],
      ["Description of memories", applicant.memoriesDescription],
      ["Gift choice", applicant.giftWish],
      ["Details about the Christmas wish", applicant.giftReason],
      ["Travel preferences", applicant.tripPreferences],
      ["Preferred payout channel", applicant.payoutPreference],
      ["DateVault awareness response", applicant.dateVaultAwareness],
      ["DateVault discovery response", applicant.dateVaultDiscovery],
      ["DateVault membership response", applicant.dateVaultMembership]
    ];
    const missingAnswer = requiredAnswers.find(([, value]) => !value || !value.trim());
    if (missingAnswer) {
      return response(400, { error: "Please complete every application question. Missing: " + missingAnswer[0] + "." }, origin);
    }

    const media = Array.isArray(body.media) ? body.media : [];
    const requiredPhotos = media.filter(item => item && item.purpose === "required-photo" && item.resourceType === "image");
    if (requiredPhotos.length < 3 || requiredPhotos.length > 12 || media.length > 20) {
      return response(400, { error: "Please provide between three and twelve required photographs, with no more than twenty files in total." }, origin);
    }

    const { admin, cloudinary } = configureServices();
    const verifiedMedia = [];
    for (const item of media) {
      if (!item || !["image", "video"].includes(item.resourceType) ||
          !["required-photo", "optional"].includes(item.purpose) ||
          typeof item.publicId !== "string" ||
          !item.publicId.startsWith("christmas-circle/" + user.uid + "/")) {
        return response(400, { error: "An uploaded file is invalid or does not belong to this account." }, origin);
      }
      if (item.purpose === "required-photo" && item.resourceType !== "image") {
        return response(400, { error: "Required photographs must be images." }, origin);
      }
      const asset = await cloudinary.api.resource(item.publicId, {
        resource_type: item.resourceType,
        type: "authenticated"
      });
      const maxBytes = item.resourceType === "video" ? 50 * 1024 * 1024 : 10 * 1024 * 1024;
      const formats = item.resourceType === "video"
        ? ["mp4", "mov", "webm"]
        : ["jpg", "jpeg", "png", "webp"];
      if (asset.public_id !== item.publicId ||
          asset.resource_type !== item.resourceType ||
          asset.bytes > maxBytes ||
          !formats.includes(String(asset.format || "").toLowerCase())) {
        return response(400, { error: "An uploaded file failed security validation. Please upload it again." }, origin);
      }
      verifiedMedia.push({
        publicId: asset.public_id,
        resourceType: item.resourceType,
        format: String(asset.format).toLowerCase(),
        bytes: asset.bytes,
        purpose: item.purpose
      });
    }

    const db = admin.firestore();
    const applicationRef = db.collection("applications").doc(user.uid);
    const reference = "CC-" + crypto.randomBytes(5).toString("hex").toUpperCase();
    const submitted = await db.runTransaction(async transaction => {
      const existing = await transaction.get(applicationRef);
      if (existing.exists) return false;
      transaction.create(applicationRef, {
        applicantUid: user.uid,
        applicant,
        reference,
        status: "submitted",
        timeline: [{
          title: "Application submitted",
          message: "Your application has been received and is awaiting review.",
          dateLabel: new Date().toISOString()
        }],
        latestUpdate: "Your application has been received and is awaiting review.",
        media: verifiedMedia,
        submittedAt: admin.firestore.FieldValue.serverTimestamp(),
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      });
      return true;
    });

    if (!submitted) {
      return response(409, { error: "An application is already on file for this account. Please sign in to view its progress." }, origin);
    }

    try {
      await Promise.all([
        notifyEmail(applicantEmail, "Your Christmas Circle application has been received",
          "Thank you for applying. Your application has been received successfully. Sign in to your account to follow its progress.", reference),
        notifyEmail(process.env.ADMIN_NOTIFICATION_EMAIL || "", "A new Christmas Circle application has been received",
          "A new application is ready for review. Sign in to the private administrator area to review it.",
          reference, "https://christmas-circle.netlify.app/admin.html")
      ]);
    } catch (emailError) {
      console.error("Application notification could not be sent:", emailError.message);
    }

    return response(201, { success: true, reference }, origin);
  } catch (error) {
    console.error("Application submission error:", error.message);
    return response(error.statusCode || 500, {
      error: error.statusCode ? error.message : "Your application could not be submitted. Please try again."
    }, origin);
  }
};
