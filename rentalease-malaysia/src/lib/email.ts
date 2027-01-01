// src/lib/email.ts
// Centralised transactional email sending via Resend.
// Never throws — a failed email must not fail the primary action.
import { Resend } from 'resend';
import { tenantTenancyHref } from './tenantLinks';

let _resend: Resend | null = null;
function getResend(): Resend {
  if (!_resend) _resend = new Resend(process.env.RESEND_API_KEY!);
  return _resend;
}

const FROM = process.env.EMAIL_FROM ?? 'RentalEase <onboarding@resend.dev>';

const appBaseUrl = () => (process.env.NEXTAUTH_URL ?? '').replace(/\/+$/, '');
const sanitizeSubject = (s: string) => s.replace(/[\r\n]+/g, ' ').trim().slice(0, 200);
const isSafeHttpUrl = (url: string) => /^https?:\/\//i.test(url);
const h = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const p = (html: string) =>
  `<p style="margin:0 0 12px;font-size:15px;color:#374151;line-height:1.6;">${html}</p>`;

const dangerBox = (text: string) =>
  `<div style="background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:12px 16px;margin:12px 0;"><p style="margin:0;font-size:14px;color:#dc2626;">${h(text)}</p></div>`;

async function sendTemplatedEmail(opts: {
  to: string;
  subject: string;
  title: string;
  bodyHtml: string;
  cta?: { label: string; url: string };
}) {
  const cleanSubject = sanitizeSubject(opts.subject);
  const safeCta =
    opts.cta && isSafeHttpUrl(opts.cta.url)
      ? `<div style="margin-top:24px;"><a href="${h(opts.cta.url)}" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;padding:11px 22px;border-radius:8px;font-size:14px;font-weight:600;">${h(opts.cta.label)}</a></div>`
      : '';
  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${opts.title}</title></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#f4f4f5;margin:0;padding:0;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;border:1px solid #e5e7eb;overflow:hidden;">
        <tr><td style="background:#2563eb;padding:20px 32px;">
          <span style="color:#fff;font-size:18px;font-weight:700;letter-spacing:-0.3px;">RentalEase</span>
        </td></tr>
        <tr><td style="padding:28px 32px;">
          <h2 style="margin:0 0 12px;font-size:20px;color:#111827;">${opts.title}</h2>
          ${opts.bodyHtml}
          ${safeCta}
        </td></tr>
        <tr><td style="padding:16px 32px;border-top:1px solid #f3f4f6;">
          <p style="margin:0;font-size:12px;color:#9ca3af;">This email was sent by RentalEase Malaysia. Do not reply to this email.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;

  try {
    const { error } = await getResend().emails.send({
      from: FROM,
      to: opts.to,
      subject: cleanSubject,
      html,
    });
    if (error) {
      console.error('[email] Resend API error:', {
        subject: cleanSubject,
        name: error.name,
        message: error.message,
      });
    }
  } catch (err) {
    console.error('[email] Failed to send:', { subject: cleanSubject, err });
  }
}

// ── Email senders ────────────────────────────────────────────────────────────

export const sendPasswordResetEmail = (to: string, resetUrl: string) =>
  sendTemplatedEmail({
    to,
    subject: 'Reset your RentalEase password',
    title: 'Password Reset Request',
    bodyHtml:
      p('We received a request to reset your password. Click the button below to choose a new one. The link expires in 1 hour.') +
      p('If you did not request this, you can safely ignore this email.'),
    cta: { label: 'Reset Password', url: resetUrl },
  });

export const sendWelcomeEmail = (to: string, name: string, role: 'LANDLORD' | 'TENANT') => {
  const roleLabel = role === 'LANDLORD' ? 'landlord' : 'tenant';
  return sendTemplatedEmail({
    to,
    subject: 'Welcome to RentalEase!',
    title: `Welcome, ${h(name)}!`,
    bodyHtml:
      p(`Your ${roleLabel} account has been created. Complete identity verification from your dashboard to unlock restricted features.`) +
      p('You can still sign in, explore your dashboard, and set up your profile.'),
    cta: { label: 'Go to Dashboard', url: `${appBaseUrl()}/dashboard/${roleLabel}` },
  });
};

export const sendKycApprovedEmail = (to: string, name: string) =>
  sendTemplatedEmail({
    to,
    subject: 'Your identity has been verified',
    title: 'Identity Verified',
    bodyHtml:
      p(`Hi ${h(name)}, your identity documents have been reviewed and approved.`) +
      p('You can now use all features of RentalEase.'),
    cta: { label: 'Go to Dashboard', url: `${appBaseUrl()}/dashboard` },
  });

export const sendKycRejectedEmail = (to: string, name: string, reason: string) =>
  sendTemplatedEmail({
    to,
    subject: 'Action required: identity verification',
    title: 'Identity Verification Rejected',
    bodyHtml:
      p(`Hi ${h(name)}, your identity documents were not approved for the following reason:`) +
      dangerBox(reason) +
      p('Please resubmit your identity verification with clearer photos.'),
    cta: { label: 'Resubmit Verification', url: `${appBaseUrl()}/dashboard/kyc` },
  });

export const sendInvitationEmail = (
  to: string,
  tenantName: string,
  propertyAddress: string,
  landlordName: string,
  tenancyId: string,
) =>
  sendTemplatedEmail({
    to,
    subject: 'You have a new tenancy invitation',
    title: 'Tenancy Invitation',
    bodyHtml:
      p(`Hi ${h(tenantName)}, ${h(landlordName)} has invited you to a tenancy at <strong>${h(propertyAddress)}</strong>.`) +
      p('Log in to your dashboard to review the details and accept or decline.'),
    cta: { label: 'View Invitation', url: `${appBaseUrl()}${tenantTenancyHref(tenancyId)}` },
  });

export const sendAgreementReadyEmail = (
  to: string,
  tenantName: string,
  propertyAddress: string,
  tenancyId: string,
) =>
  sendTemplatedEmail({
    to,
    subject: 'Your tenancy agreement is ready to review',
    title: 'Agreement Ready for Review',
    bodyHtml:
      p(`Hi ${h(tenantName)}, your landlord has finalised the tenancy agreement for <strong>${h(propertyAddress)}</strong>.`) +
      p('Please review and sign at your earliest convenience.'),
    cta: { label: 'Review Agreement', url: `${appBaseUrl()}${tenantTenancyHref(tenancyId)}` },
  });

export const sendAgreementSignedEmail = (
  to: string,
  landlordName: string,
  tenantName: string,
  propertyAddress: string,
  tenancyId: string,
  tenancyIsActive: boolean,
) =>
  sendTemplatedEmail({
    to,
    subject: `${tenantName} signed the tenancy agreement`,
    title: 'Agreement Signed',
    bodyHtml:
      p(`Hi ${h(landlordName)}, ${h(tenantName)} has signed the tenancy agreement for <strong>${h(propertyAddress)}</strong>.`) +
      p(
        tenancyIsActive
          ? 'The tenancy is now active and rent payments have been scheduled.'
          : 'The tenancy will become active, and rent payments will be scheduled, once you confirm the security deposit.',
      ),
    cta: { label: 'View Tenancy', url: `${appBaseUrl()}/dashboard/landlord/tenancies/${tenancyId}` },
  });

export const sendAgreementApprovedToTenantEmail = (
  to: string,
  tenantName: string,
  propertyAddress: string,
  tenancyId: string,
  tenancyIsActive: boolean,
) =>
  sendTemplatedEmail({
    to,
    subject: tenancyIsActive
      ? 'Your tenancy agreement is approved — tenancy is now active'
      : 'Your signed agreement has been approved',
    title: tenancyIsActive ? 'Tenancy Now Active' : 'Signed Agreement Approved',
    bodyHtml:
      p(`Hi ${h(tenantName)}, your landlord has approved your signed tenancy agreement for <strong>${h(propertyAddress)}</strong>.`) +
      p(
        tenancyIsActive
          ? 'Your tenancy is now active and your rent payment schedule has been created. Move-in condition photos can now begin.'
          : 'Please upload your security deposit proof and wait for landlord confirmation to activate your tenancy.',
      ),
    cta: { label: 'View Tenancy', url: `${appBaseUrl()}${tenantTenancyHref(tenancyId)}` },
  });

export const sendPaymentApprovedEmail = (
  to: string,
  tenantName: string,
  amount: string,
  month: string,
) =>
  sendTemplatedEmail({
    to,
    subject: 'Your rent payment has been confirmed',
    title: 'Payment Confirmed',
    bodyHtml: p(
      `Hi ${h(tenantName)}, your rent payment of <strong>RM ${h(amount)}</strong> for ${h(month)} has been approved by your landlord.`,
    ),
    cta: { label: 'View Payments', url: `${appBaseUrl()}/dashboard/tenant/payments` },
  });

export const sendPaymentRejectedEmail = (
  to: string,
  tenantName: string,
  amount: string,
  month: string,
  reason: string,
) =>
  sendTemplatedEmail({
    to,
    subject: 'Action required: rent payment rejected',
    title: 'Payment Proof Rejected',
    bodyHtml:
      p(`Hi ${h(tenantName)}, your rent payment proof of <strong>RM ${h(amount)}</strong> for ${h(month)} was rejected.`) +
      dangerBox(reason) +
      p('Please upload a new proof from your payments page.'),
    cta: { label: 'View Payments', url: `${appBaseUrl()}/dashboard/tenant/payments` },
  });

export const sendDepositSettlementEmail = (
  to: string,
  tenantName: string,
  propertyAddress: string,
  tenancyId: string,
) =>
  sendTemplatedEmail({
    to,
    subject: 'Your landlord has initiated deposit settlement',
    title: 'Deposit Settlement Started',
    bodyHtml:
      p(`Hi ${h(tenantName)}, your landlord has initiated the deposit settlement process for <strong>${h(propertyAddress)}</strong>.`) +
      p('Please review the proposed deductions and respond to each one.'),
    cta: { label: 'Review Settlement', url: `${appBaseUrl()}${tenantTenancyHref(tenancyId)}` },
  });

export const sendDepositRefundPaidEmail = (
  to: string,
  tenantName: string,
  amount: string,
  tenancyId: string,
) =>
  sendTemplatedEmail({
    to,
    subject: 'Your deposit refund has been paid',
    title: 'Deposit Refund Paid',
    bodyHtml:
      p(`Hi ${h(tenantName)}, your landlord has transferred your deposit refund of <strong>RM ${h(amount)}</strong>.`) +
      p('Proof of payment has been uploaded to your tenancy page.'),
    cta: { label: 'View Tenancy', url: `${appBaseUrl()}${tenantTenancyHref(tenancyId)}` },
  });

export const sendTenancyEndingSoonEmail = (
  to: string,
  recipientName: string,
  propertyAddress: string,
  daysLeft: number,
  dashboardUrl: string,
) =>
  sendTemplatedEmail({
    to,
    subject: `Tenancy ending in ${daysLeft} days`,
    title: `Tenancy Ending in ${daysLeft} Days`,
    bodyHtml:
      p(`Hi ${h(recipientName)}, the tenancy for <strong>${h(propertyAddress)}</strong> ends in <strong>${daysLeft} days</strong>.`) +
      p(
        daysLeft <= 7
          ? 'Please prepare for the upcoming move-out and ensure all keys are returned.'
          : 'Please plan ahead and discuss renewal or move-out arrangements with the other party.',
      ),
    cta: { label: 'View Tenancy', url: dashboardUrl },
  });

export const sendRentDueSoonEmail = (
  to: string,
  tenantName: string,
  propertyAddress: string,
  monthLabel: string,
  amount: string,
  dueDateIso: string,
) =>
  sendTemplatedEmail({
    to,
    subject: `Reminder: ${monthLabel} rent due in 3 days`,
    title: 'Rent Due Soon',
    bodyHtml:
      p(`Hi ${h(tenantName)}, your rent of <strong>RM ${h(amount)}</strong> for <strong>${h(propertyAddress)}</strong> (${h(monthLabel)}) is due on <strong>${h(dueDateIso)}</strong>.`) +
      p('Please upload your DuitNow or bank transfer slip on your payments page once paid.'),
    cta: { label: 'View Payments', url: `${appBaseUrl()}/dashboard/tenant/payments` },
  });

export const sendRentOverdueEmail = (
  to: string,
  recipientName: string,
  propertyAddress: string,
  monthLabel: string,
  amount: string,
  overdueDays: number,
  role: 'LANDLORD' | 'TENANT',
) => {
  const path = role === 'LANDLORD' ? '/dashboard/landlord/payments' : '/dashboard/tenant/payments';
  const bodyText =
    role === 'LANDLORD'
      ? `Rent of <strong>RM ${h(amount)}</strong> for <strong>${h(propertyAddress)}</strong> (${h(monthLabel)}) is now <strong>${overdueDays} day(s) overdue</strong> (past grace period).`
      : `Your rent payment of <strong>RM ${h(amount)}</strong> for <strong>${h(propertyAddress)}</strong> (${h(monthLabel)}) is now <strong>${overdueDays} day(s) overdue</strong>. Please upload your payment proof as soon as possible.`;
  return sendTemplatedEmail({
    to,
    subject: `Overdue rent notice (${monthLabel} — ${overdueDays} day(s))`,
    title: 'Overdue Rent Reminder',
    bodyHtml: p(`Hi ${h(recipientName)},`) + p(bodyText),
    cta: { label: 'Open Payments', url: `${appBaseUrl()}${path}` },
  });
};

export const sendStampDutyDeadlineEmail = (
  to: string,
  recipientName: string,
  propertyAddress: string,
  deadlineIso: string,
  daysRemaining: number,
  linkPath: string,
) => {
  const subject =
    daysRemaining < 0
      ? 'Action needed: LHDN stamp duty deadline has passed'
      : `Reminder: LHDN stamp duty due in ${daysRemaining} days`;
  const detail =
    daysRemaining < 0
      ? `The 30-day statutory stamping deadline (<strong>${h(deadlineIso)}</strong>) under Stamp Act 1949 s.47 for <strong>${h(propertyAddress)}</strong> has passed. Late penalties under s.47A may apply. Please complete stamping via LHDN MyTax (e-Duti Setem) and upload your certificate.`
      : `Your tenancy agreement for <strong>${h(propertyAddress)}</strong> must be stamped within 30 days of execution (deadline: <strong>${h(deadlineIso)}</strong>, ${daysRemaining} days left) via LHDN MyTax (e-Duti Setem) to avoid s.47A late penalties.`;
  return sendTemplatedEmail({
    to,
    subject,
    title: 'LHDN Stamp Duty Reminder',
    bodyHtml: p(`Hi ${h(recipientName)},`) + p(detail),
    cta: { label: 'View Agreement & Upload Certificate', url: `${appBaseUrl()}${linkPath}` },
  });
};

export const sendEmailVerificationEmail = (
  to: string,
  name: string,
  verifyUrl: string,
  role: 'LANDLORD' | 'TENANT',
) => {
  const roleLabel = role === 'LANDLORD' ? 'landlord' : 'tenant';
  return sendTemplatedEmail({
    to,
    subject: 'Verify your RentalEase Malaysia email address',
    title: 'Verify Your Email Address',
    bodyHtml:
      p(`Hi ${h(name)},`) +
      p(`Welcome to RentalEase Malaysia! Please confirm your email address to activate notifications, rent reminders, and password recovery for your ${roleLabel} account.`) +
      p('This verification link expires in <strong>24 hours</strong>. If you did not create this account, you can safely ignore this email.'),
    cta: { label: 'Verify Email Address', url: verifyUrl },
  });
};

export const sendMaintenanceTicketEmail = (
  to: string,
  recipientName: string,
  propertyAddress: string,
  ticketTitle: string,
  priority: string,
  category: string,
  linkPath: string,
) =>
  sendTemplatedEmail({
    to,
    subject: `New maintenance request (${priority}): ${ticketTitle}`,
    title: 'New Maintenance Request',
    bodyHtml:
      p(`Hi ${h(recipientName)},`) +
      p(`A new <strong>${h(priority)}</strong> maintenance request under <strong>${h(category)}</strong> has been logged for <strong>${h(propertyAddress)}</strong>.`) +
      p(`<strong>Issue:</strong> ${h(ticketTitle)}`),
    cta: { label: 'View Maintenance Ticket', url: `${appBaseUrl()}${linkPath}` },
  });

export const sendMaintenanceUpdateEmail = (
  to: string,
  recipientName: string,
  propertyAddress: string,
  ticketTitle: string,
  newStatus: string,
  note: string | null,
  linkPath: string,
) =>
  sendTemplatedEmail({
    to,
    subject: `Maintenance update (${newStatus}): ${ticketTitle}`,
    title: 'Maintenance Request Updated',
    bodyHtml:
      p(`Hi ${h(recipientName)},`) +
      p(`The maintenance request <strong>${h(ticketTitle)}</strong> for <strong>${h(propertyAddress)}</strong> is now <strong>${h(newStatus)}</strong>.`) +
      (note ? p(`<strong>Note:</strong> ${h(note)}`) : ''),
    cta: { label: 'Open Maintenance Board', url: `${appBaseUrl()}${linkPath}` },
  });
