const crypto = require("crypto");
const { configureServices, response, allowedOrigin, requireApplicant, methodGuard } = require("./utils");
const { sendBrandedEmail } = require("./email-template");

const clean = (value, max = 3000) => typeof value === "string" ? value.trim().slice(0, max) : "";
const validEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

async function notifyEmail(to, subject, text, reference = "") {
  return sendBrandedEmail(to, subject, { title: subject, message: text, reference, buttonLabel: "View application dashboard" });
}
