import nodemailer from "nodemailer";
import { SMTP_HOST, SMTP_PORT } from "../config/env";

const transport = nodemailer.createTransport({
  host: SMTP_HOST,
  port: SMTP_PORT,
  secure: false,
  // Sem isso, um SMTP que não responde prende a mensagem por minutos
  connectionTimeout: 3000,
  greetingTimeout: 3000,
  socketTimeout: 5000,
});

export async function sendEmail(
  to: { name: string; email: string },
  subject: string,
  text: string,
) {
  await transport.sendMail({
    from: '"Shop Lab" <loja@shop.local>',
    to: `"${to.name}" <${to.email}>`,
    subject,
    text,
  });
}
