const { configureServices, response, allowedOrigin, requireApplicant, methodGuard } = require("./utils");

exports.handler = async event => {
  const origin = allowedOrigin(event);
  const guard = methodGuard(event, origin);
  if (guard) return guard;
  try {
    const user = await requireApplicant(event);
    const body = JSON.parse(event.body || "{}");
    const resourceType = body.resourceType === "video" ? "video" : "image";
    const isRequiredPhoto = body.purpose === "required-photo";
    if (!["required-photo", "optional"].includes(body.purpose)) {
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
    const params = { timestamp, folder, type: "authenticated" };
    const { cloudinary } = configureServices();
    const signature = cloudinary.utils.api_sign_request(params, process.env.CLOUDINARY_API_SECRET);
    return response(200, {
      signature,
      timestamp,
      folder,
      type: "authenticated",
      apiKey: process.env.CLOUDINARY_API_KEY,
      cloudName: process.env.CLOUDINARY_CLOUD_NAME,
      resourceType,
      allowedFormats: resourceType === "video" ? ["mp4", "mov", "webm"] : ["jpg", "jpeg", "png", "webp"],
      maxBytes
    }, origin);
  } catch (error) {
    console.error("Upload signature error:", error.message);
    return response(error.statusCode || 500, { error: error.statusCode ? error.message : "Secure upload could not be prepared." }, origin);
  }
};
