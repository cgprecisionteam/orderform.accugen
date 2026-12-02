import { NextRequest, NextResponse } from 'next/server';
import { Resend } from 'resend';
import { isValidDate, locationError, uploadError } from '@/lib/validation';
import { generateRequestId } from '@/lib/counter';
import { getMaterialDisplay } from '@/lib/products';
import {
  escapeHtml as e, isValidEmail, isAllowedFileUrl, tooLongField,
  clientIp, rateLimited, TEN_MINUTES, ONE_HOUR,
} from '@/lib/security';

const SENDER = 'Accugen Dental Lab <orders@accugendental.com>';
const LAB_EMAIL = 'orders@accugendental.com';

interface OrderFile {
  url: string;
  name: string;
  size: number;
}

interface OrderItem {
  category: string;
  product: string;
  productType: string;
  material: string;
  zirconiaTier: string;
  variant: string;
  siteCount: string;
  thickness?: string;
  qty: number;
  unitType: 'per_tooth' | 'per_arch' | 'per_unit';
  toothNumbers: number[];
  arch: string;
  shade: string;
  implantNotes: string;
}

interface OrderBody {
  clinicName: string;
  email: string;
  contactName?: string;
  contactNumber?: string;
  patientName: string;
  items: OrderItem[];
  generalInstructions?: string;
  deliveryDate: string;
  isRush: boolean;
  requireTryIn: boolean;
  dataType: 'scan' | 'lab_scan' | 'pickup';
  files: OrderFile[];
  website?: string; // honeypot: must stay empty
}

const MAX_ITEMS = 30;
const FIELD_LIMITS = {
  clinicName: 200, email: 254, contactName: 200, contactNumber: 50,
  patientName: 200, generalInstructions: 5000,
};
const ITEM_LIMITS = {
  productType: 100, product: 200, material: 50, zirconiaTier: 50, variant: 100,
  siteCount: 50, thickness: 20, arch: 10, shade: 50, implantNotes: 500,
};

/* ── Email helpers ── */

function wrap(title: string, content: string): string {
  return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,sans-serif;">
<div style="max-width:640px;margin:24px auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden;">
  <div style="background-color:#2563eb;padding:14px 20px;color:white;font-weight:700;font-size:16px;">${title}</div>
  <div style="font-family:Arial,sans-serif;font-size:14px;color:#111;padding:20px 24px;line-height:1.6;">
    ${content}
  </div>
</div>
</body></html>`;
}

function tableSection(heading: string, rows: [string, string][]): string {
  const trs = rows.map(([label, value]) => `
    <tr>
      <td style="padding:8px 12px;border:1px solid #e5e7eb;background:#f9fafb;font-weight:600;color:#374151;width:38%;vertical-align:top;">${label}</td>
      <td style="padding:8px 12px;border:1px solid #e5e7eb;color:#111827;">${value || '—'}</td>
    </tr>`).join('');

  return `
    <p style="margin:20px 0 6px;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#9ca3af;">${heading}</p>
    <table style="border-collapse:collapse;width:100%;font-size:14px;">${trs}</table>`;
}

function itemsTable(items: OrderItem[]): string {
  const th = (t: string) =>
    `<th style="padding:8px 12px;border:1px solid #e5e7eb;background:#f3f4f6;font-weight:700;color:#374151;text-align:left;">${t}</th>`;

  function locationDisplay(item: OrderItem): string {
    if (item.unitType === 'per_tooth') {
      return item.toothNumbers?.length > 0 ? e([...item.toothNumbers].sort((a, b) => a - b).join(', ')) : '—';
    }
    if (item.unitType === 'per_arch') {
      return e(item.arch) || '—';
    }
    return e(item.qty ?? 1);
  }

  function materialDisplay(item: OrderItem): string {
    if (!item.material) return '—';
    return e(getMaterialDisplay(item.material));
  }

  function tierDisplay(item: OrderItem): string {
    if (item.zirconiaTier) return e(item.zirconiaTier);
    if (item.variant)      return e(item.variant);
    if (item.siteCount)    return e(item.siteCount);
    if (item.thickness)    return `Thickness: ${e(item.thickness)}`;
    return '—';
  }

  const rows = items.map((item, i) => `
    <tr>
      <td style="padding:8px 12px;border:1px solid #e5e7eb;color:#6b7280;text-align:center;">${i + 1}</td>
      <td style="padding:8px 12px;border:1px solid #e5e7eb;">${e(item.productType || item.product)}</td>
      <td style="padding:8px 12px;border:1px solid #e5e7eb;">${materialDisplay(item)}</td>
      <td style="padding:8px 12px;border:1px solid #e5e7eb;">${tierDisplay(item)}</td>
      <td style="padding:8px 12px;border:1px solid #e5e7eb;text-align:center;">${locationDisplay(item)}</td>
      <td style="padding:8px 12px;border:1px solid #e5e7eb;">${e(item.shade) || '—'}</td>
    </tr>`).join('');

  const implantNotes = items
    .map((item, i) => item.implantNotes ? `<p style="margin:4px 0;font-size:13px;color:#374151;">Restoration ${i + 1} — ${e(item.implantNotes)}</p>` : '')
    .filter(Boolean).join('');

  return `
    <p style="margin:20px 0 6px;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#9ca3af;">Restorations</p>
    <table style="border-collapse:collapse;width:100%;font-size:14px;">
      <thead><tr>${th('#')}${th('Product')}${th('Material')}${th('Tier / Option')}${th('Teeth / Arch')}${th('Shade')}</tr></thead>
      <tbody>${rows}</tbody>
    </table>
    ${implantNotes ? `<div style="margin-top:10px;padding:10px 12px;background:#fff7ed;border:1px solid #fed7aa;border-radius:4px;"><p style="margin:0 0 4px;font-size:12px;font-weight:700;color:#9a3412;">Implant Details</p>${implantNotes}</div>` : ''}`;
}

/* ── Route handler ── */

export async function POST(req: NextRequest) {
  try {
    // ── Env guard ──
    const apiKey = process.env.RESEND_API_KEY;
    console.log('[order] RESEND_API_KEY present:', !!apiKey);
    if (!apiKey) return NextResponse.json({ success: false, error: 'Submission is temporarily unavailable. Please try again later.' }, { status: 503 });

    const resend = new Resend(apiKey);
    const body: OrderBody = await req.json();

    const {
      clinicName, email, contactName, contactNumber,
      patientName, items, generalInstructions,
      deliveryDate, isRush, requireTryIn, dataType, files = [], website,
    } = body;

    // Bots fill the hidden honeypot field; real users never see it.
    if (website) return NextResponse.json({ success: false, error: 'Submission rejected.' }, { status: 400 });

    if (rateLimited(`order:ip:${clientIp(req)}`, 5, TEN_MINUTES)) {
      return NextResponse.json({ success: false, error: 'Too many submissions. Please wait a few minutes and try again.' }, { status: 429 });
    }

    if (!clinicName || !email || !patientName || !deliveryDate) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 });
    }
    if (!items || items.length === 0) {
      return NextResponse.json({ success: false, error: 'No items provided' }, { status: 400 });
    }

    if (!isValidEmail(email)) return NextResponse.json({ success: false, error: 'Enter a valid email address.' }, { status: 400 });
    if (tooLongField(body as unknown as Record<string, unknown>, FIELD_LIMITS)) return NextResponse.json({ success: false, error: 'One of the fields is too long.' }, { status: 400 });
    if (!Array.isArray(items) || items.length > MAX_ITEMS || items.some(item => !item || typeof item !== 'object' || tooLongField(item as unknown as Record<string, unknown>, ITEM_LIMITS))) {
      return NextResponse.json({ success: false, error: 'Invalid restorations.' }, { status: 400 });
    }
    if (!['scan', 'lab_scan', 'pickup'].includes(dataType)) return NextResponse.json({ success: false, error: 'Select a case submission method.' }, { status: 400 });

    if (!isValidDate(deliveryDate)) return NextResponse.json({ success: false, error: 'Select today or a future date.' }, { status: 400 });

    if (!Array.isArray(items) || items.some(item => !item || locationError(item))) return NextResponse.json({ success: false, error: 'Each product requires a valid tooth or arch selection.' }, { status: 400 });
    if (!Array.isArray(files) || files.some(file => !file || !isAllowedFileUrl(file.url) || typeof file.name !== 'string' || file.name.length > 255) || uploadError(files)) return NextResponse.json({ success: false, error: 'Invalid uploads. Please re-attach your files (maximum 20 files, 64 MB each, 200 MB total) and try again.' }, { status: 400 });

    // Limit confirmation emails per recipient so the form can't be used to flood one inbox.
    if (rateLimited(`order:to:${email.toLowerCase()}`, 10, ONE_HOUR)) {
      return NextResponse.json({ success: false, error: 'Too many submissions for this email. Please try again later.' }, { status: 429 });
    }

    const requestId = generateRequestId();
    const rushSuffix   = isRush ? ' (Rush)' : '';
    const dataInputLabel = dataType === 'pickup'
      ? 'Request Impression Pickup'
      : dataType === 'lab_scan'
        ? 'Accugen Digital Scan (Scanned by Accugen)'
        : 'Upload Digital Scan (Clinic Scanner)';
    const dataInputTag = dataType === 'pickup'
      ? 'Impression Pickup'
      : dataType === 'lab_scan'
        ? 'Accugen Scan'
        : 'Digital Scan';
    const dataSuffix   = ` (${dataInputTag})`;

    const labSubject    = `New Order: ${clinicName} - Pt. ${patientName}${dataSuffix}${rushSuffix}`;
    const clientSubject = `New Order Received for Pt. ${patientName}${dataSuffix}${rushSuffix} — Accugen Digital Dental Lab`;

    // File rows
    const fileRows: [string, string][] = files.length > 0
      ? files.map((f, i) => {
          const downloadUrl = f.url.includes('?') ? `${f.url}&download=1` : `${f.url}?download=1`;
          return [`File ${i + 1}`, `<a href="${e(downloadUrl)}" style="color:#2563eb;">${e(f.name)}</a>`];
        })
      : [];

    /* ── Lab email ── */
    const labBody = `
      ${tableSection('Clinic Details', [
        ['Clinic',  e(clinicName)],
        ['Doctor',  e(contactName) || '—'],
        ['Phone',   e(contactNumber) || '—'],
        ['Email',   `<a href="mailto:${e(email)}" style="color:#2563eb;">${e(email)}</a>`],
      ])}
      ${tableSection('Case Details', [
        ['Request ID',  `<span style="font-family:monospace;">${requestId}</span>`],
        ['Patient',     e(patientName)],
        ['Required By', e(deliveryDate)],
        ['Rush',        isRush ? '<span style="color:#dc2626;font-weight:600;">Yes</span>' : 'No'],
        ['Try-in',      requireTryIn ? '<span style="color:#2563eb;font-weight:600;">Required</span>' : 'No'],
        ['Data Input',  dataInputLabel],
      ])}
      ${itemsTable(items)}
      ${tableSection('Instructions', [['General Instructions', e(generalInstructions).replace(/\r?\n/g, '<br/>') || '—']])}
      ${fileRows.length > 0 ? tableSection('Files', fileRows) : ''}`;

    /* ── Client email ── */
    const clientBody = `
      <p style="margin:0 0 16px;">Hi <strong>${e(clinicName)}</strong>,</p>
      <p style="margin:0 0 16px;">Your lab order has been successfully received and is now being processed.</p>
      ${tableSection('Case Details', [
        ['Patient',     e(patientName)],
        ['Required By', e(deliveryDate)],
        ['Rush',        isRush ? '<span style="color:#dc2626;font-weight:600;">Yes</span>' : 'No'],
        ['Try-in',      requireTryIn ? '<span style="color:#2563eb;font-weight:600;">Required</span>' : 'No'],
        ['Data Input',  dataInputLabel],
      ])}
      ${itemsTable(items)}
      <div style="margin-top:20px;padding:12px 14px;background:#f0f9ff;border:1px solid #bae6fd;border-radius:4px;font-size:13px;color:#0369a1;">
        <strong>For support:</strong><br/>
        <a href="mailto:orders@accugendental.com" style="color:#0369a1;">orders@accugendental.com</a><br/>
        +91 7075488757
      </div>`;

    // Track email results so we can log them clearly
    let labEmailError: string | null = null;
    let clientEmailError: string | null = null;

    try {
      console.log('[order] Sending lab email to', LAB_EMAIL);
      const result = await resend.emails.send({
        from: SENDER, to: LAB_EMAIL, reply_to: email,
        subject: labSubject,
        html: wrap('New Order Received', labBody),
      });
      if (result.error || !result.data?.id) throw new Error(result.error?.message || 'Email service did not accept the message.');
    } catch (err: unknown) {
      labEmailError = err instanceof Error ? err.message : String(err);
      console.error('[order] Lab email FAILED:', labEmailError);
    }

    if (labEmailError) return NextResponse.json({ success: false, error: 'The lab notification could not be sent. Your form has been kept; please try again.' }, { status: 502 });

    try {
      console.log('[order] Sending client email to', email);
      const result = await resend.emails.send({
        from: SENDER, to: email,
        subject: clientSubject,
        html: wrap('New Order Received', clientBody),
      });
      if (result.error || !result.data?.id) throw new Error(result.error?.message || 'Email service did not accept the message.');
    } catch (err: unknown) {
      clientEmailError = err instanceof Error ? err.message : String(err);
      console.error('[order] Client email FAILED:', clientEmailError);
    }

    // Success requires the email provider to accept the lab notification.
    return NextResponse.json({
      success: true,
      requestId,
      emailStatus: {
        lab:    'sent',
        client: clientEmailError ? 'failed' : 'sent',
      },
    });

  } catch (err) {
    console.error('[order] Unexpected error:', err);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
