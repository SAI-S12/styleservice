import nodemailer from "nodemailer"

// Set these in Render (and in your local .env) to send real email:
//   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM
// For Gmail: SMTP_HOST=smtp.gmail.com, SMTP_PORT=587, SMTP_USER=you@gmail.com,
// SMTP_PASS=<a 16-character App Password from your Google account>.
// With nothing set, the server logs the email so you can still test it on your Mac.

let transporter = null

const configured = () =>
  !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS)

const getTransporter = () => {
  if (!configured()) return null
  if (transporter) return transporter
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  })
  return transporter
}

export const sendMail = async ({ to, subject, text, html }) => {
  const from = process.env.MAIL_FROM || process.env.SMTP_USER
  const t = getTransporter()
  if (!t) {
    // no SMTP set: write the email to the console. Keeps "forgot password" working
    // while you're testing locally without an email account set up.
    console.log("---- email (not sent: no SMTP set) ----")
    console.log(`To: ${to}\nSubject: ${subject}\n${text}`)
    console.log("---------------------------------------")
    return { logged: true }
  }
  await t.sendMail({ from, to, subject, text, html })
  return { sent: true }
}
