import { NextRequest, NextResponse } from 'next/server';
import { Resend } from 'resend';
import { isValidDate, TIME_SLOTS } from '@/lib/validation';
import {
  escapeHtml as e, isValidEmail, tooLongField,
  clientIp, rateLimited, TEN_MINUTES, ONE_HOUR,
} from '@/lib/security';

const SENDER = 'Accugen Dental Lab <orders@accugendental.com>';
const LAB_EMAIL = 'orders@accugendental.com';

interface ScanRequestBody {
  clinicName: string;
  clinicEmail: string;
  contactName: string;
  contactNumber: string;
  preferredDate: string;
  preferredTime: string;
  website?: string; // honeypot: must stay empty
}

const FIELD_LIMITS = { clinicName: 200, clinicEmail: 254, contactName: 200, contactNumber: 50 };

function row(label: string, value: string) {
  return `
    <tr>
      <td style="padding:9px 14px;border:1px solid #e5e7eb;font-weight:600;background:#f9fafb;color:#374151;width:160px;white-space:nowrap">${label}</td>
      <td style="padding:9px 14px;border:1px solid #e5e7eb;color:#111827">${value}</td>
    </tr>`;
}

function section(title: string, rows: string) {
  return `
    <p style="margin:24px 0 6px;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#9ca3af">${title}</p>
    <table style="border-collapse:collapse;width:100%;font-size:14px;line-height:1.5">${rows}</table>`;
}

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.RESEND_API_KEY;
    console.log('[scan-request] RESEND_API_KEY present:', !!apiKey);
    if (!apiKey) return NextResponse.json({ success: false, error: 'Submission is temporarily unavailable. Please try again later.' }, { status: 503 });

    const resend = new Resend(apiKey);
    const body: ScanRequestBody = await req.json();

    const { clinicName, clinicEmail, contactName, contactNumber, preferredDate, preferredTime, website } = body;

    if (website) return NextResponse.json({ success: false, error: 'Submission rejected.' }, { status: 400 });

    if (rateLimited(`scan:ip:${clientIp(req)}`, 5, TEN_MINUTES)) {
      return NextResponse.json({ success: false, error: 'Too many submissions. Please wait a few minutes and try again.' }, { status: 429 });
    }

    if (!clinicName || !clinicEmail || !preferredDate || !preferredTime) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 });
    }

    if (!isValidEmail(clinicEmail)) return NextResponse.json({ success: false, error: 'Enter a valid email address.' }, { status: 400 });
    if (tooLongField(body as unknown as Record<string, unknown>, FIELD_LIMITS)) return NextResponse.json({ success: false, error: 'One of the fields is too long.' }, { status: 400 });
    if (!TIME_SLOTS.includes(preferredTime)) return NextResponse.json({ success: false, error: 'Select a valid time slot.' }, { status: 400 });
    if (!isValidDate(preferredDate)) return NextResponse.json({ success: false, error: 'Select today or a future date.' }, { status: 400 });

    if (rateLimited(`scan:to:${clinicEmail.toLowerCase()}`, 10, ONE_HOUR)) {
      return NextResponse.json({ success: false, error: 'Too many submissions for this email. Please try again later.' }, { status: 429 });
    }

    const labSubject = `New Scan Request — ${clinicName}`;
    const clientSubject = 'New Scan Request Received';

    // ── Lab email ──
    const labHtml = `
<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,sans-serif">
<div style="max-width:640px;margin:32px auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden">

  <div style="background:#1d4ed8;padding:20px 28px">
    <p style="margin:0;font-size:18px;font-weight:700;color:#ffffff">New Scan Request Received</p>
  </div>

  <div style="padding:24px 28px">

    ${section('Clinic Details',
      row('Clinic', e(clinicName)) +
      row('Contact', e(contactName) || '—') +
      row('Phone', e(contactNumber) || '—') +
      row('Email', `<a href="mailto:${e(clinicEmail)}" style="color:#2563eb">${e(clinicEmail)}</a>`)
    )}

    ${section('Requested Slot',
      row('Date', e(preferredDate)) +
      row('Time', e(preferredTime))
    )}

    <p style="margin:20px 0 0;font-size:12px;color:#9ca3af">— Accugen Order System</p>
  </div>
</div>
</body></html>`;

    // ── Client confirmation email ──
    const clientHtml = `
<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,sans-serif">
<div style="max-width:640px;margin:32px auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden">

  <div style="background:#1d4ed8;padding:20px 28px">
    <p style="margin:0;font-size:18px;font-weight:700;color:#ffffff">New Scan Request Received</p>
  </div>

  <div style="padding:24px 28px">
    <p style="margin:0 0 20px;font-size:15px;color:#111827">Hi <strong>${e(clinicName)}</strong>,</p>
    <p style="margin:0 0 20px;font-size:14px;color:#374151">Your intraoral scan request has been received.</p>
    <p style="margin:0 0 20px;font-size:14px;color:#374151">We will confirm slot availability shortly.</p>

    ${section('Request Details',
      row('Date', e(preferredDate)) +
      row('Time', e(preferredTime))
    )}

    <div style="margin-top:24px;padding:14px 16px;background:#f0f9ff;border:1px solid #bae6fd;border-radius:6px;font-size:13px;color:#0369a1">
      <strong>For support:</strong><br>
      <a href="mailto:orders@accugendental.com" style="color:#0369a1">orders@accugendental.com</a><br>
      +91 7075488757
    </div>

    <p style="margin:20px 0 0;font-size:12px;color:#9ca3af">— Accugen Digital Dental Lab</p>
  </div>
</div>
</body></html>`;

    let labEmailError: string | null = null;
    let clientEmailError: string | null = null;

    try {
      console.log('[scan-request] Sending lab email to', LAB_EMAIL);
      const result = await resend.emails.send({ from: SENDER, to: LAB_EMAIL, reply_to: clinicEmail, subject: labSubject, html: labHtml });
      if (result.error || !result.data?.id) throw new Error(result.error?.message || 'Email service did not accept the message.');
    } catch (err: unknown) {
      labEmailError = err instanceof Error ? err.message : String(err);
      console.error('[scan-request] Lab email FAILED:', labEmailError);
    }

    if (labEmailError) return NextResponse.json({ success: false, error: 'The lab notification could not be sent. Your form has been kept; please try again.' }, { status: 502 });

    try {
      console.log('[scan-request] Sending client email to', clinicEmail);
      const result = await resend.emails.send({ from: SENDER, to: clinicEmail, subject: clientSubject, html: clientHtml });
      if (result.error || !result.data?.id) throw new Error(result.error?.message || 'Email service did not accept the message.');
    } catch (err: unknown) {
      clientEmailError = err instanceof Error ? err.message : String(err);
      console.error('[scan-request] Client email FAILED:', clientEmailError);
    }

    return NextResponse.json({
      success: true,
      emailStatus: {
        lab:    'sent',
        client: clientEmailError ? 'failed' : 'sent',
      },
    });
  } catch (err) {
    console.error('[scan-request] Unexpected error:', err);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
