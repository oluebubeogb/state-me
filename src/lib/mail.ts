/** Email via SMTP when configured; otherwise written to MEDIA_DIR/mail-outbox so nothing is lost. */
import nodemailer from "nodemailer";
import { promises as fs } from "fs";
import path from "path";
import { loadSettings } from "./settings";

export async function sendMail(m: { to?: string | null; subject: string; text: string }) {
  if (!m.to) return "skipped";
  const s = await loadSettings();
  const from = process.env.MAIL_FROM || `${s.profile.officialName || s.profile.name || "M&E"} <no-reply@localhost>`;
  if (process.env.SMTP_HOST) {
    const t = nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT ?? 587), secure: process.env.SMTP_SECURE === "true", auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined });
    await t.sendMail({ from, to: m.to, subject: m.subject, text: m.text });
    return "sent";
  }
  const dir = path.join(/*turbopackIgnore: true*/ process.env.MEDIA_DIR ?? "media-data", "mail-outbox");
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, `${Date.now()}.txt`), `From: ${from}\nTo: ${m.to}\nSubject: ${m.subject}\n\n${m.text}\n`);
  return "outbox";
}
