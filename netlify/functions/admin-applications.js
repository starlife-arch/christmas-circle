const { configureServices, response, allowedOrigin, requireAdmin, methodGuard } = require("./utils");

const statuses = new Set(["submitted", "under_review", "more_information_required", "information_received", "shortlisted", "selected", "not_selected", "appeal_submitted", "appeal_accepted", "appeal_declined"]);
const clean = (value, max = 500) => typeof value === "string" ? value.trim().slice(0, max) : "";
const { sendBrandedEmail } = require("./email-template");
async function notifyApplicant(email, reference, status) {
  const label = status.replaceAll("_", " ");
  return sendBrandedEmail(email, "Your Christmas Circle application has been updated", {
    title: "There is an update to your application",
    message: "The status of your application is now: " + label + ". Sign in to your account to read the latest update.",
    reference,
    buttonLabel: "View application dashboard"
  });
}
