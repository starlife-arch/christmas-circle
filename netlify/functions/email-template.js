const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));

function brandedEmail({ eyebrow = "THE CHRISTMAS CIRCLE · WITH DAVE", title, message, reference = "", buttonLabel = "Open your account", buttonUrl = "https://christmas-circle.netlify.app/#account" }) {
  const safeTitle = escapeHtml(title);
  const safeMessage = escapeHtml(message).replace(/\n/g, "<br>");
  const safeReference = reference ? '<div style="margin:18px 0;padding:12px 16px;background:#f4f1e8;border-left:3px solid #c6a45a;color:#244638;font-size:14px"><strong>Application reference:</strong> ' + escapeHtml(reference) + '</div>' : "";
  const safeUrl = /^https:\/\//i.test(buttonUrl) ? buttonUrl : "https://christmas-circle.netlify.app/#account";
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background:#f3f4ef;font-family:Arial,Helvetica,sans-serif;color:#263b32"><div style="display:none;max-height:0;overflow:hidden;opacity:0">An update from The Christmas Circle with Dave.</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f4ef;padding:28px 12px"><tr><td align="center"><table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:10px;overflow:hidden"><tr><td style="background:#073b2e;padding:30px 34px;text-align:center"><div style="font-size:12px;letter-spacing:3px;color:#d9c58f">✳ THE CHRISTMAS <strong>CIRCLE</strong></div><div style="font-size:10px;letter-spacing:4px;color:#ffffff;margin-top:7px">WITH DAVE</div></td></tr><tr><td style="padding:38px 36px 30px"><div style="font-size:10px;letter-spacing:2px;color:#9b8148;font-weight:bold;margin-bottom:14px">' + escapeHtml(eyebrow) + '</div><h1 style="font-family:Georgia,serif;font-size:29px;line-height:1.25;font-weight:normal;color:#073b2e;margin:0 0 18px">' + safeTitle + '</h1><p style="font-size:15px;line-height:1.8;color:#52645a;margin:0">' + safeMessage + '</p>' + safeReference + '<div style="text-align:center;margin:30px 0 10px"><a href="' + escapeHtml(safeUrl) + '" style="display:inline-block;background:#073b2e;color:#ffffff;text-decoration:none;padding:14px 24px;border-radius:4px;font-size:13px;font-weight:bold">' + escapeHtml(buttonLabel) + ' &rarr;</a></div><p style="font-size:12px;line-height:1.7;color:#7a877e;margin:24px 0 0">For your privacy, this email does not include your application answers, private messages or uploaded photos and videos. Sign in to your account to view the details securely.</p></td></tr><tr><td style="background:#f8f7f2;padding:22px 30px;text-align:center;border-top:1px solid #e9e7df"><div style="font-family:Georgia,serif;color:#073b2e;font-size:15px">A season of friendship &amp; giving</div><p style="font-size:11px;color:#7a877e;line-height:1.7;margin:8px 0 0">The Christmas Circle — With Dave<br>17–24 December 2026 · No fee to participate<br><a href="https://christmas-circle.netlify.app/privacy.html" style="color:#52645a">Privacy Notice</a> · <a href="mailto:support@elysiandate.site" style="color:#52645a">Contact support</a></p></td></tr></table></td></tr></table></body></html>';
}

async function sendBrandedEmail(to, subject, details) {
  if (!to || !process.env.BREVO_API_KEY || !process.env.EMAIL_FROM_ADDRESS) return false;
  try {
    const htmlContent = brandedEmail(details);
    const textContent = [details.title, details.message, details.reference ? "Application reference: " + details.reference : "", "Sign in: " + (details.buttonUrl || "https://christmas-circle.netlify.app/#account")].filter(Boolean).join("\n\n");
    const result = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "accept": "application/json", "api-key": process.env.BREVO_API_KEY, "content-type": "application/json" },
      body: JSON.stringify({
        sender: { name: process.env.EMAIL_FROM_NAME || "The Christmas Circle with Dave", email: process.env.EMAIL_FROM_ADDRESS },
        to: [{ email: to }],
        subject,
        htmlContent,
        textContent
      })
    });
    if (!result.ok) console.error("Branded notification email failed:", result.status);
    return result.ok;
  } catch (error) {
    console.error("Branded notification email error:", error.message);
    return false;
  }
}

module.exports = { sendBrandedEmail };
