import { prisma } from "@/lib/prisma";
import { sendEmail, esc, rupee, appUrl } from "@/lib/email";

async function load(id: string) {
  return prisma.booking.findUnique({
    where: { id },
    include: { patient: true, lab: true, items: true },
  });
}
type B = NonNullable<Awaited<ReturnType<typeof load>>>;

const when = (d: Date) =>
  d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "full", timeStyle: "short" });

async function safe(fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (e) {
    console.error("Notification error:", e);
  }
}

function html(heading: string, intro: string, b: B, linkPath: string, linkLabel: string, extra = "") {
  const rows = b.items
    .map(
      (i) =>
        `<tr><td style="padding:4px 0">${esc(i.testName)}</td><td style="padding:4px 0;text-align:right">${rupee(i.amount)}</td></tr>`
    )
    .join("");

  return `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#111827">
<h2 style="color:#0f766e">${esc(heading)}</h2>
<p>${intro}</p>
<table style="width:100%;border-collapse:collapse">${rows}
<tr><td style="padding-top:8px;border-top:1px solid #e5e7eb"><strong>Total</strong></td><td style="padding-top:8px;border-top:1px solid #e5e7eb;text-align:right"><strong>${rupee(b.totalAmount)}</strong></td></tr></table>
<p style="font-size:14px;color:#374151">${esc(b.lab.name)}, ${esc(b.lab.city)}<br>${esc(when(b.bookingDate))}<br>${b.type === "HOME_VISIT" ? "Home sample collection" : "Visit the lab"}</p>
${extra}
<p><a href="${appUrl()}${linkPath}" style="color:#0f766e">${esc(linkLabel)}</a></p>
<p style="font-size:12px;color:#6b7280">LabsRadar</p>
</div>`;
}

const hello = (b: B) => "Hi " + esc(b.patient.name) + ",";

export async function notifyBookingCreated(id: string) {
  await safe(async () => {
    const b = await load(id);
    if (!b) return;
    await sendEmail({
      to: b.patient.email,
      subject: "We received your LabsRadar booking",
      html: html(
        "Booking received",
        hello(b) + " we have received your booking. Please complete the payment to confirm it.",
        b,
        "/booking/confirm?id=" + b.id,
        "Complete your booking"
      ),
    });
  });
}

export async function notifyPaymentConfirmed(id: string) {
  await safe(async () => {
    const b = await load(id);
    if (!b) return;

    await sendEmail({
      to: b.patient.email,
      subject: "Your LabsRadar booking is confirmed",
      html: html(
        "Booking confirmed",
        hello(b) + " your payment was received and your booking is confirmed.",
        b,
        "/booking/confirm?id=" + b.id,
        "View your booking"
      ),
    });

    const patientInfo =
      `<p style="font-size:14px"><strong>Patient:</strong> ${esc(b.patient.name)}` +
      (b.patient.phone ? " &middot; " + esc(b.patient.phone) : "") +
      (b.type === "HOME_VISIT" && b.address ? "<br><strong>Collect from:</strong> " + esc(b.address) : "") +
      "</p>";

    await sendEmail({
      to: b.lab.email,
      subject: "New confirmed booking on LabsRadar",
      html: html(
        "New confirmed booking",
        "A paid booking was just made at " + esc(b.lab.name) + ".",
        b,
        "/lab/bookings",
        "Open your bookings",
        patientInfo
      ),
    });
  });
}

export async function notifyCompleted(id: string) {
  await safe(async () => {
    const b = await load(id);
    if (!b) return;
    await sendEmail({
      to: b.patient.email,
      subject: "Your LabsRadar test is marked completed",
      html: html(
        "Test completed",
        hello(b) + " the lab has marked your booking as completed.",
        b,
        "/dashboard",
        "View your bookings"
      ),
    });
  });
}

export async function notifyCancelled(id: string, refunded: boolean) {
  await safe(async () => {
    const b = await load(id);
    if (!b) return;
    const refundText = refunded
      ? " A full refund of " +
        rupee(b.totalAmount) +
        " has been issued. It typically reaches your original payment method in 5 to 7 working days, depending on your bank."
      : "";
    await sendEmail({
      to: b.patient.email,
      subject: "Your LabsRadar booking was cancelled",
      html: html(
        "Booking cancelled",
        hello(b) + " your booking was cancelled." + refundText,
        b,
        "/tests",
        "Book another test"
      ),
    });
  });
}
