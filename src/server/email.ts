import nodemailer from "nodemailer";

export async function sendPasswordResetEmail(email: string, resetUrl: string): Promise<void> {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT ?? 587);
  const user = process.env.SMTP_USER;
  const password = process.env.SMTP_PASSWORD;
  const from = process.env.SMTP_FROM;
  if (!host || !user || !password || !from) {
    throw new Error("SMTP is not configured.");
  }

  const transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass: password },
  });

  await transport.sendMail({
    from,
    to: email,
    subject: "Reset your COP Agona Ahanta password",
    text: `Reset your password: ${resetUrl}\n\nThis link expires in 30 minutes.`,
    html: `<p>Reset your password by <a href="${resetUrl}">opening this link</a>.</p><p>This link expires in 30 minutes.</p>`,
  });
}
