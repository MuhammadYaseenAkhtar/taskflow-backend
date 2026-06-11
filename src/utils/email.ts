import { Resend } from "resend";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";

/**
 * Result of an email send attempt.
 */
export type EmailResult =
  | { sent: true; id: string }
  | { sent: false; error: string };

let _resend: Resend | null = null;

function getClient(): Resend | null {
  if (!env.RESEND_API_KEY) return null;
  if (!_resend) {
    _resend = new Resend(env.RESEND_API_KEY);
  }
  return _resend;
}

/**
 * Build the full invite acceptance URL from the token.
 */
function buildInviteUrl(token: string): string {
  const base = env.INVITE_BASE_URL.replace(/\/+$/, "");
  return `${base}/${token}`;
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(str: string): string {
  return str.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]!);
}

function buildInviteHtml(
  inviterName: string,
  workspaceName: string,
  inviteUrl: string,
): string {
  const safeName = escapeHtml(inviterName);
  const safeWorkspace = escapeHtml(workspaceName);

  return `
<!DOCTYPE html>
<html>
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 24px;">
    <div style="max-width: 480px; margin: 0 auto;">
      <h2 style="color: #1a1a2e;">You're invited to join ${safeWorkspace}</h2>
      <p style="color: #555; line-height: 1.6;">
        <strong>${safeName}</strong> has invited you to collaborate on
        <strong>${safeWorkspace}</strong>.
      </p>
      <a href="${inviteUrl}"
         style="display: inline-block; background: #1a1a2e; color: #fff;
                text-decoration: none; padding: 12px 24px; border-radius: 6px;
                margin: 16px 0;">
        Accept Invitation
      </a>
      <p style="color: #999; font-size: 13px;">
        This link expires in 48 hours. If you didn't expect this invitation,
        you can safely ignore this email.
      </p>
    </div>
  </body>
</html>`.trim();
}

/**
 * Send an invite email via Resend.
 *
 * Returns `{ sent: true, id }` on success, or `{ sent: false, error }` on
 * failure. This is intentionally non-throwing so callers can decide how to
 * handle failures without try/catch boilerplate.
 */
export async function sendInviteEmail(
  to: string,
  inviterName: string,
  workspaceName: string,
  token: string,
): Promise<EmailResult> {
  const client = getClient();

  if (!client) {
    logger.warn(
      { to },
      "RESEND_API_KEY not configured — skipping invite email. Token available in API response as fallback.",
    );
    return { sent: false, error: "Email service not configured" };
  }

  const inviteUrl = buildInviteUrl(token);
  const html = buildInviteHtml(inviterName, workspaceName, inviteUrl);

  try {
    const { data, error } = await client.emails.send({
      from: "TaskFlow <noreply@taskflow.app>",
      to,
      subject: `You're invited to join ${workspaceName}`,
      html,
    });

    if (error) {
      logger.error({ error, to }, "Resend API returned an error");
      return { sent: false, error: error.message };
    }

    logger.info({ emailId: data?.id, to }, "Invite email sent successfully");
    return { sent: true, id: data?.id ?? "unknown" };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown email error";
    logger.error({ error, to }, "Failed to send invite email");
    return { sent: false, error: message };
  }
}
