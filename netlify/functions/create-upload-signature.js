const { configureServices, response, allowedOrigin, requireApplicant, methodGuard } = require("./utils");

exports.handler = async event => {
  const origin = allowedOrigin(event);
  const guard = methodGuard(event, origin);
  if (guard) return guard;
  if (process.env.APPLICATIONS_ENABLED !== "true") return response(503, { error: "Applications are not open yet." }, origin);
  try {
    const user = await requireApplicant(event);
    const body = JSON.parse(event.body || "{}");
    const resourceType = body.resourceType === "video" ? "video" : "image";
    const isRequiredPhoto = body.purpose === "required-photo";
    if (!["required-photo", "optional", "additional-info"].includes(body.purpose)) {
      return response(400, { error: "Unsupported upload purpose." }, origin);
    }
    if (body.resourceType && !["image", "video"].includes(body.resourceType)) {
      return response(400, { error: "Unsupported media type." }, origin);
    }
    if (isRequiredPhoto && resourceType !== "image") {
      return response(400, { error: "Required photographs must be images." }, origin);
    }
    const maxBytes = resourceType === "video" ? 50 * 1024 * 1024 : 10 * 1024 * 1024;
    const folder = `christmas-circle/${user.uid}`;
    const timestamp = Math.floor(Date.now() / 1000);
    const allowedFormats = resourceType === "video" ? ["mp4", "mov", "webm"] : ["jpg", "jpeg", "png", "webp"];
    const params = { timestamp, folder, type: "authenticated", allowed_formats: allowedFormats.join(",") };
    const { admin, cloudinary } = configureServices();
    const limitRef = admin.firestore().collection("uploadLimits").doc(user.uid);
    const today = new Date().toISOString().slice(0, 10);
    await admin.firestore().runTransaction(async transaction => {
      const snapshot = await transaction.get(limitRef);
      const current = snapshot.exists && snapshot.data().date === today ? Number(snapshot.data().count || 0) : 0;
      if (current >= 25) {
        const error = new Error("Daily upload limit reached. Please try again tomorrow.");
        error.statusCode = 429;
        throw error;
      }
      transaction.set(limitRef, { date: today, count: current + 1, updatedAt: admin.firestore.FieldValue.serverTimestamp() });
    });
    const signature = cloudinary.utils.api_sign_request(params, process.env.CLOUDINARY_API_SECRET);
    return response(200, {
      signature,
      timestamp,
      folder,
      type: "authenticated",
      apiKey: process.env.CLOUDINARY_API_KEY,
      cloudName: process.env.CLOUDINARY_CLOUD_NAME,
      resourceType,
      allowedFormats,
      maxBytes
    }, origin);
  } catch (error) {
    console.error("Upload signature error:", error.message);
    return response(error.statusCode || 500, { error: error.statusCode ? error.message : "Secure upload could not be prepared." }, origin);
  }
};
