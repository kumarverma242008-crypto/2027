import { z } from 'zod';

export type EmailDeliveryStatus =
  | 'pending'
  | 'processing'
  | 'accepted'
  | 'delivered'
  | 'bounced'
  | 'failed'
  | 'cancelled';

export interface EmailSendResult {
  ok: boolean;
  status: 'accepted' | 'failed';
  provider: string;
  providerMessageId: string;
  retryable: boolean;
  error?: string;
}

const emailSchema = z.string().trim().email().max(254);

export function validateRecipientEmail(email: string): { valid: boolean; clean: string; error?: string } {
  const clean = email.replace(/[\r\n\0]/g, '').trim().toLowerCase();
  const parsed = emailSchema.safeParse(clean);
  if (!parsed.success) {
    return { valid: false, clean, error: 'Please enter a valid recipient email address.' };
  }
  return { valid: true, clean };
}

export function sanitizeEmailSubject(subject: string): string {
  return subject.replace(/[\r\n\0]+/g, ' ').trim().slice(0, 220);
}

export function resolveResendApiKey(): string {
  const explicit = process.env.RESEND_API_KEY?.trim();
  if (explicit) return explicit;
  for (const candidate of [
    process.env.email?.trim(),
    process.env.EMAIL?.trim(),
    process.env.key?.trim(),
    process.env.KEY?.trim(),
  ]) {
    if (candidate && candidate.startsWith('re_')) return candidate;
  }
  return '';
}

export function resolveBrevoApiKey(): string {
  const explicit = process.env.BREVO_API_KEY?.trim();
  if (explicit) return explicit;
  for (const candidate of [process.env.key?.trim(), process.env.email?.trim()]) {
    if (candidate && candidate.startsWith('xkeysib-')) return candidate;
  }
  return '';
}

export function getEmailProviderStatus() {
  const resendConfigured = Boolean(resolveResendApiKey());
  const brevoConfigured = Boolean(resolveBrevoApiKey());
  const misnamedEmail = Boolean(
    (process.env.email?.trim() || process.env.EMAIL?.trim()) && !resendConfigured && !brevoConfigured
  );
  return {
    resendConfigured,
    brevoConfigured,
    anyConfigured: resendConfigured || brevoConfigured,
    activeProvider: resendConfigured ? 'resend' : brevoConfigured ? 'brevo' : 'none',
    fromAddress: process.env.EMAIL_FROM?.trim() || 'NEXUS 2027 <onboarding@resend.dev>',
    misnamedEmail,
    requiredEnvVars: [
      { key: 'RESEND_API_KEY', label: 'Resend Free Tier API Key (re_..., 100 emails/day free, no credit card)' },
      { key: 'BREVO_API_KEY', label: 'Optional Brevo Free Tier Key (xkeysib-..., 300 emails/day free, no credit card)' },
    ],
  };
}

export function escapeEmailHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function wrapEmailBodyHtml(subject: string, bodyText: string, badge = 'NEXUS 2027'): string {
  const paragraphs = bodyText
    .split(/\n{2,}/)
    .map((block) => {
      const lines = block
        .split('\n')
        .map((l) => escapeEmailHtml(l))
        .join('<br/>');
      return `<p style="margin:0 0 14px 0;color:#e2e8f0;font-size:14px;line-height:1.65;">${lines}</p>`;
    })
    .join('');

  return `<!doctype html>
<html>
<body style="margin:0;padding:24px;background:#060913;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#f8fafc;">
  <div style="max-width:640px;margin:0 auto;background:#0b1120;border:1px solid #1e293b;border-radius:16px;padding:28px;">
    <div style="display:inline-block;padding:4px 10px;border-radius:999px;background:#083344;border:1px solid #06b6d4;color:#67e8f9;font-size:11px;font-weight:700;letter-spacing:0.08em;">
      ${escapeEmailHtml(badge)}
    </div>
    <h2 style="margin:14px 0 18px 0;font-size:19px;color:#ffffff;">${escapeEmailHtml(subject)}</h2>
    ${paragraphs}
    <hr style="border:none;border-top:1px solid #1e293b;margin:22px 0 14px 0;" />
    <p style="margin:0;font-size:11px;color:#64748b;text-align:center;">
      Sent securely via NEXUS 2027 Intelligent Email System · Manage or pause reminders anytime in Email Automation settings.
    </p>
  </div>
</body>
</html>`;
}

export async function sendViaFreeEmailProvider(params: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<EmailSendResult> {
  const recipientCheck = validateRecipientEmail(params.to);
  if (!recipientCheck.valid) {
    return {
      ok: false,
      status: 'failed',
      provider: 'validation',
      providerMessageId: '',
      retryable: false,
      error: recipientCheck.error,
    };
  }

  const subject = sanitizeEmailSubject(params.subject);
  if (!subject) {
    return {
      ok: false,
      status: 'failed',
      provider: 'validation',
      providerMessageId: '',
      retryable: false,
      error: 'Email subject cannot be empty.',
    };
  }

  const html = params.html || wrapEmailBodyHtml(subject, params.text);
  const resendKey = resolveResendApiKey();
  const brevoKey = resolveBrevoApiKey();

  if (!resendKey && !brevoKey) {
    const misnamedEmail = Boolean(process.env.email?.trim() || process.env.EMAIL?.trim());
    return {
      ok: false,
      status: 'failed',
      provider: 'not_configured',
      providerMessageId: '',
      retryable: false,
      error: misnamedEmail
        ? 'Found an "email" variable in Vercel, but it does not start with re_ (Resend) or xkeysib- (Brevo). Add your free RESEND_API_KEY in Vercel and redeploy.'
        : 'RESEND_API_KEY is not configured on the server; email was not sent externally.',
    };
  }

  if (resendKey) {
    const from = process.env.EMAIL_FROM?.trim() || 'NEXUS 2027 <onboarding@resend.dev>';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [recipientCheck.clean],
          subject,
          html,
          text: params.text,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      const raw = await res.text();
      let parsed: any = {};
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = { message: raw };
      }

      if (res.ok && parsed?.id) {
        return {
          ok: true,
          status: 'accepted',
          provider: 'resend',
          providerMessageId: String(parsed.id),
          retryable: false,
        };
      }

      const retryable = res.status === 429 || res.status >= 500;
      return {
        ok: false,
        status: 'failed',
        provider: 'resend',
        providerMessageId: '',
        retryable,
        error: `Resend (${res.status}): ${parsed?.message || raw.slice(0, 240)}`,
      };
    } catch (err: any) {
      clearTimeout(timer);
      if (!brevoKey) {
        return {
          ok: false,
          status: 'failed',
          provider: 'resend',
          providerMessageId: '',
          retryable: true,
          error: err?.name === 'AbortError' ? 'Resend API request timed out' : err?.message || 'Resend network error',
        };
      }
    }
  }

  if (brevoKey) {
    const fromEmail =
      process.env.EMAIL_FROM?.match(/<([^>]+)>/)?.[1] ||
      process.env.EMAIL_FROM?.trim() ||
      'noreply@nexus2027.app';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': brevoKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sender: { name: 'NEXUS 2027', email: fromEmail },
          to: [{ email: recipientCheck.clean }],
          subject,
          htmlContent: html,
          textContent: params.text,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      const raw = await res.text();
      let parsed: any = {};
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = {};
      }
      if (res.ok) {
        return {
          ok: true,
          status: 'accepted',
          provider: 'brevo',
          providerMessageId: String(parsed?.messageId || `brevo-${Date.now()}`),
          retryable: false,
        };
      }
      return {
        ok: false,
        status: 'failed',
        provider: 'brevo',
        providerMessageId: '',
        retryable: res.status === 429 || res.status >= 500,
        error: `Brevo (${res.status}): ${parsed?.message || raw.slice(0, 240)}`,
      };
    } catch (err: any) {
      clearTimeout(timer);
      return {
        ok: false,
        status: 'failed',
        provider: 'brevo',
        providerMessageId: '',
        retryable: true,
        error: err?.name === 'AbortError' ? 'Brevo API timed out' : err?.message || 'Brevo network error',
      };
    }
  }

  return {
    ok: false,
    status: 'failed',
    provider: 'none',
    providerMessageId: '',
    retryable: false,
    error: 'No email provider available.',
  };
}

/**
 * Checks real delivery / bounce state on Resend when provider_message_id exists.
 */
export async function syncResendMessageStatus(
  providerMessageId: string
): Promise<{ status: EmailDeliveryStatus; lastEvent?: string; error?: string }> {
  const resendKey = resolveResendApiKey();
  if (!resendKey || !providerMessageId) {
    return { status: 'accepted', error: 'Resend status check requires RESEND_API_KEY and message ID' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(`https://api.resend.com/emails/${encodeURIComponent(providerMessageId)}`, {
      headers: { Authorization: `Bearer ${resendKey}` },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      return { status: 'accepted', error: `Status check HTTP ${res.status}` };
    }
    const data = (await res.json()) as any;
    const evt = String(data?.last_event || '').toLowerCase();
    if (evt === 'delivered' || evt === 'opened' || evt === 'clicked') {
      return { status: 'delivered', lastEvent: evt };
    }
    if (evt === 'bounced' || evt === 'complained' || evt === 'canceled') {
      return { status: 'bounced', lastEvent: evt, error: `Provider event: ${evt}` };
    }
    if (evt === 'failed') {
      return { status: 'failed', lastEvent: evt, error: 'Provider marked delivery failed' };
    }
    return { status: 'accepted', lastEvent: evt || 'sent' };
  } catch (err: any) {
    clearTimeout(timer);
    return { status: 'accepted', error: err?.message || 'Status lookup error' };
  }
}
