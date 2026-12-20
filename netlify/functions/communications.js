const { configureServices, response, allowedOrigin, requireApplicant, requireAdmin, methodGuard } = require("./utils");

const { sendBrandedEmail } = require("./email-template");
const clean = (value, max = 2000) => typeof value === "string" ? value.trim().slice(0, max) : "";
async function notify(to, subject, message, buttonUrl = "https://christmas-circle.netlify.app/#account") {
  return sendBrandedEmail(to, subject, { title: subject, message, buttonUrl, buttonLabel: "View secure account" });
}
async function getApplication(db, uid) {
  const ref = db.collection("applications").doc(uid);
  const snapshot = await ref.get();
  if (!snapshot.exists) {
    const error = new Error("Application not found.");
    error.statusCode = 404;
    throw error;
  }
  return { ref, data: snapshot.data() };
}
async function applicantEmail(admin, uid) {
  try { return (await admin.auth().getUser(uid)).email || ""; } catch { return ""; }
}

exports.handler = async event => {
  const origin = allowedOrigin(event);
  const guard = methodGuard(event, origin);
  if (guard) return guard;
  try {
    const body = JSON.parse(event.body || "{}");
    const isAdminAction = ["settings", "request_info", "appeal_decision", "admin_message", "admin_list_messages", "admin_account_event"].includes(body.action);
    const { admin, cloudinary } = configureServices();
    let user;
    if (body.action === "account_created") {
      const header = event.headers.authorization || event.headers.Authorization || "";
      if (!header.startsWith("Bearer ")) {
        const error = new Error("Sign in is required."); error.statusCode = 401; throw error;
      }
      user = await admin.auth().verifyIdToken(header.slice(7), true);
    } else {
      user = isAdminAction ? await requireAdmin(event) : await requireApplicant(event);
    }
    const db = admin.firestore();
    const settingsRef = db.collection("siteSettings").doc("communications");

    if (body.action === "account_created") {
      const noticeRef = db.collection("accountNotifications").doc(user.uid);
      const shouldNotify = await db.runTransaction(async transaction => {
        const snapshot = await transaction.get(noticeRef);
        if (snapshot.exists) return false;
        transaction.create(noticeRef, { createdAt: admin.firestore.FieldValue.serverTimestamp() });
        return true;
      });
      if (shouldNotify) {
        const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL || "";
        await notify(adminEmail, "New Christmas Circle account", "A new account has been created. Sign in to the private administrator area to review account activity. No applicant information is included in this email.", "https://christmas-circle.netlify.app/admin.html");
      }
      return response(200, { success: true }, origin);
    }

    if (body.action === "settings") {
      if (typeof body.chatEnabled === "boolean") {
        await settingsRef.set({ chatEnabled: body.chatEnabled, updatedAt: admin.firestore.FieldValue.serverTimestamp(), updatedBy: user.email || "" }, { merge: true });
      }
      const snapshot = await settingsRef.get();
      return response(200, { chatEnabled: snapshot.exists ? snapshot.data().chatEnabled !== false : true }, origin);
    }

    const id = clean(body.id, 128);
    const uid = isAdminAction ? id : user.uid;
    if (!uid) return response(400, { error: "Application reference is required." }, origin);
    const { ref, data } = await getApplication(db, uid);
    const applicantUid = data.applicantUid || uid;
    const applicantAddress = await applicantEmail(admin, applicantUid);
    const settings = await settingsRef.get();
    const chatEnabled = !settings.exists || settings.data().chatEnabled !== false;

    if (body.action === "list_messages" || body.action === "admin_list_messages") {
      if (!chatEnabled && !isAdminAction) return response(403, { error: "Messaging is currently disabled by the administrator." }, origin);
      const snapshot = await ref.collection("messages").orderBy("createdAt", "asc").limit(100).get();
      return response(200, { chatEnabled, messages: snapshot.docs.map(doc => ({ id: doc.id, ...doc.data(), createdAt: doc.data().createdAt?.toDate?.()?.toISOString?.() || null })) }, origin);
    }

    if (body.action === "send_message" || body.action === "admin_message") {
      if (!chatEnabled) return response(403, { error: "Messaging is currently disabled by the administrator." }, origin);
      const text = clean(body.message, 2000);
      if (!text) return response(400, { error: "Write a message before sending." }, origin);
      const fromAdmin = isAdminAction;
      const messageRef = ref.collection("messages").doc();
      await messageRef.create({
        text,
        sender: fromAdmin ? "admin" : "applicant",
        senderEmail: fromAdmin ? (user.email || "Administrator") : (applicantAddress || ""),
        createdAt: admin.firestore.FieldValue.serverTimestamp()
      });
      const destination = fromAdmin ? applicantAddress : (process.env.ADMIN_NOTIFICATION_EMAIL || "");
      await notify(destination, fromAdmin ? "A reply is waiting in your Christmas Circle account" : "New message from a Christmas Circle applicant",
        fromAdmin ? "The campaign administrator has replied. Sign in to your applicant account to read the message." : "A user has sent a message. Sign in to the private administrator area to reply.", fromAdmin ? "https://christmas-circle.netlify.app/#account" : "https://christmas-circle.netlify.app/admin.html");
      return response(201, { success: true }, origin);
    }

    if (body.action === "request_info") {
      const message = clean(body.message, 1500);
      const fields = Array.isArray(body.fields) ? body.fields.slice(0, 20).map((field, index) => ({
        id: "field_" + index,
        label: clean(field?.label, 120),
        required: field?.required === true,
        sourceKey: ["name","country","whatsapp","city","contact","since","howBecameFriends","howStayInTouch","memorableExperience","whyConsider","memoriesDescription","giftWish","giftReason","tripPreferences","payoutPreference","dateVaultAwareness","dateVaultDiscovery","dateVaultMembership"].includes(field?.sourceKey) ? field.sourceKey : "",
        type: ["text", "textarea", "file"].includes(field?.type) ? field.type : "text", mediaType: field?.mediaType === "video" ? "video" : "image"
      })).filter(field => field.label) : [];
      if (!message || !fields.length) return response(400, { error: "Provide an explanation and at least one requested detail." }, origin);
      await ref.update({
        status: "more_information_required",
        requestedInfo: { message, fields, requestedAt: admin.firestore.FieldValue.serverTimestamp(), response: null },
        latestUpdate: message,
        timeline: admin.firestore.FieldValue.arrayUnion({ title: "More information requested", message, dateLabel: new Date().toISOString(), actor: user.email || "Administrator" }),
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      });
      await notify(applicantAddress, "More information is needed for your Christmas Circle application", "The campaign administrator has requested additional information. Sign in to your account to read the request and submit your response.");
      return response(200, { success: true }, origin);
    }

    if (body.action === "submit_info") {
      const answers = body.answers && typeof body.answers === "object" ? body.answers : {};
      const request = data.requestedInfo;
      if (!request || data.status !== "more_information_required" || request.response) return response(409, { error: "There is no open information request for this application." }, origin);
      const cleanAnswers = {};
      const answerLabels = {};
      const applicantUpdates = {};
      for (const field of (request.fields || [])) {
        if (field.type === "file") continue;
        const answer = clean(answers[field.id], field.sourceKey ? 10000 : 2000);
        if (field.required && !answer) return response(400, { error: "Please complete: " + field.label }, origin);
        cleanAnswers[field.id] = answer;
        answerLabels[field.id] = field.label;
        if (field.sourceKey) applicantUpdates["applicant." + field.sourceKey] = answer;
      }
      const media = Array.isArray(body.media) ? body.media : [];
      if (media.length > 10) return response(400, { error: "Please upload no more than 10 additional files per request." }, origin);
      const verifiedMedia = [];
      for (const item of media) {
        const requestedField = (request.fields || []).find(field => field.id === clean(item?.fieldId, 80) && field.type === "file");
        if (!item || !requestedField || requestedField.mediaType !== item.resourceType || typeof item.publicId !== "string" || !["image", "video"].includes(item.resourceType) || !item.publicId.startsWith("christmas-circle/" + applicantUid + "/")) {
          return response(400, { error: "An uploaded file does not match a requested media field or does not belong to this account." }, origin);
        }
        const asset = await cloudinary.api.resource(item.publicId, { resource_type: item.resourceType, type: "authenticated" });
        const maxBytes = item.resourceType === "video" ? 50 * 1024 * 1024 : 10 * 1024 * 1024;
        const formats = item.resourceType === "video" ? ["mp4", "mov", "webm"] : ["jpg", "jpeg", "png", "webp"];
        if (asset.public_id !== item.publicId || asset.resource_type !== item.resourceType || asset.bytes > maxBytes || !formats.includes(String(asset.format).toLowerCase())) {
          return response(400, { error: "An uploaded file failed security validation." }, origin);
        }
        verifiedMedia.push({ fieldId: clean(item.fieldId, 80), publicId: asset.public_id, resourceType: item.resourceType, format: asset.format, bytes: asset.bytes, purpose: "additional-info" });
      }
      for (const field of (request.fields || []).filter(field => field.type === "file" && field.required)) {
        if (!verifiedMedia.some(item => item.fieldId === field.id && item.resourceType === field.mediaType)) return response(400, { error: "Please upload the requested " + field.mediaType + " for: " + field.label }, origin);
      }
      const hasOriginalAnswers = Object.keys(applicantUpdates).length > 0;
      const nextStatus = hasOriginalAnswers ? "submitted" : "information_received";
      const message = hasOriginalAnswers
        ? "The requested application answers have been completed and the application has been resubmitted."
        : "The requested additional information has been submitted.";
      const updates = {
        status: nextStatus,
        "requestedInfo.response": { answers: cleanAnswers, answerLabels, media: verifiedMedia, submittedAt: admin.firestore.FieldValue.serverTimestamp() },
        latestUpdate: message,
        timeline: admin.firestore.FieldValue.arrayUnion({ title: hasOriginalAnswers ? "Application resubmitted" : "Additional information received", message, dateLabel: new Date().toISOString() }),
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      };
      if (hasOriginalAnswers) updates.resubmittedAt = admin.firestore.FieldValue.serverTimestamp();
      for (const [path, value] of Object.entries(applicantUpdates)) updates[path] = value;
      if (verifiedMedia.length) updates.media = admin.firestore.FieldValue.arrayUnion(...verifiedMedia);
      let accepted = false;
      await db.runTransaction(async transaction => {
        const latest = await transaction.get(ref);
        const current = latest.data() || {};
        if (!latest.exists || current.status !== "more_information_required" || current.requestedInfo?.response) return;
        transaction.update(ref, updates);
        accepted = true;
      });
      if (!accepted) return response(409, { error: "This information request has already been completed or is no longer open." }, origin);
      await notify(process.env.ADMIN_NOTIFICATION_EMAIL || "", hasOriginalAnswers ? "A Christmas Circle application was resubmitted" : "Additional information submitted", "An applicant has submitted the requested information. Sign in to the private administrator area to review it.", "https://christmas-circle.netlify.app/admin.html");
      return response(200, { success: true }, origin);
    }

    if (body.action === "appeal") {
      const text = clean(body.message, 2000);
      if (!text) return response(400, { error: "Please explain why you are appealing the decision." }, origin);
      let submitted = false;
      await db.runTransaction(async transaction => {
        const snapshot = await transaction.get(ref);
        const current = snapshot.data() || {};
        if (!snapshot.exists || current.status !== "not_selected" || current.appeal?.submittedAt) return;
        transaction.update(ref, {
          status: "appeal_submitted",
          appeal: { message: text, submittedAt: admin.firestore.FieldValue.serverTimestamp(), decision: null },
          latestUpdate: "Your appeal has been received and is awaiting review.",
          timeline: admin.firestore.FieldValue.arrayUnion({ title: "Appeal submitted", message: "Your one-time appeal has been received.", dateLabel: new Date().toISOString() }),
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        submitted = true;
      });
      if (!submitted) return response(409, { error: "An appeal is available only once after a not-selected decision." }, origin);
      await notify(process.env.ADMIN_NOTIFICATION_EMAIL || "", "A Christmas Circle appeal was submitted", "An applicant has submitted their one permitted appeal. Sign in to the private administrator area to review it.", "https://christmas-circle.netlify.app/admin.html");
      return response(201, { success: true }, origin);
    }

    if (body.action === "appeal_decision") {
      const decision = body.decision === "accepted" ? "accepted" : body.decision === "declined" ? "declined" : "";
      const message = clean(body.message, 1000);
      if (!decision || !message || !data.appeal?.submittedAt || data.appeal?.decision) return response(400, { error: "A pending appeal and a decision message are required." }, origin);
      const status = decision === "accepted" ? "appeal_accepted" : "appeal_declined";
      await ref.update({
        status,
        "appeal.decision": decision,
        "appeal.decisionMessage": message,
        "appeal.decidedAt": admin.firestore.FieldValue.serverTimestamp(),
        latestUpdate: message,
        timeline: admin.firestore.FieldValue.arrayUnion({ title: decision === "accepted" ? "Appeal accepted" : "Appeal declined", message, dateLabel: new Date().toISOString(), actor: user.email || "Administrator" }),
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      });
      await notify(applicantAddress, "Your Christmas Circle appeal has been reviewed", "Sign in to your applicant account to read the administrator's appeal decision.");
      return response(200, { success: true }, origin);
    }

    return response(400, { error: "Unsupported communications action." }, origin);
  } catch (error) {
    console.error("Communications request error:", error.message);
    return response(error.statusCode || 500, { error: error.statusCode ? error.message : "The communications request could not be completed." }, origin);
  }
};
