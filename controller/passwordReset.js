import crypto from "crypto"
import bcrypt from "bcrypt"
import User from "../database/database.js"
import PasswordReset from "../database/passwordReset.js"
import { sendMail } from "./email.js"
import { revokeAllForUser, clearRefreshCookie } from "./tokens.js"
import { passwordProblem, cleanEmail, EMAIL_RE, BCRYPT_ROUNDS } from "./controller.js"

// time a reset link is good for (1 hour matches what big sites use)
const EXPIRES_MIN = 60

const sha256 = (v) => crypto.createHash("sha256").update(v).digest("hex")

// used both for "no such email" and the real success, so nobody can discover which
// addresses have accounts
const GENERIC_SUCCESS = {
  message: "If an account uses that email, we've sent a link to reset the password.",
}

// POST /api/forgot-password  { email }
export const requestReset = async (req, res) => {
  const email = cleanEmail(req.body?.email)
  if (!EMAIL_RE.test(email)) return res.status(400).json({ message: "Enter a valid email address" })

  const base = (process.env.CLIENT_URL || "http://localhost:5173").split(",")[0].trim().replace(/\/$/, "")

  try {
    const user = await User.findOne({ email }).select("_id username email")
    if (user) {
      // one-time token: 48 random bytes, base64url-encoded
      const token = crypto.randomBytes(48).toString("base64url")
      await PasswordReset.create({
        user: user._id,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + EXPIRES_MIN * 60 * 1000),
      })
      const link = `${base}/reset-password?token=${token}`
      await sendMail({
        to: user.email,
        subject: "Reset your Shopper password",
        text: [
          `Hi ${user.username},`,
          "",
          "We got a request to reset your password. Open the link below within an hour to set a new one:",
          link,
          "",
          "If you didn't ask for this, you can ignore this email.",
          "",
          "— Shopper",
        ].join("\n"),
      })
    }
    // the answer is the same whether or not an account was found
    res.json(GENERIC_SUCCESS)
  } catch (err) {
    console.error("forgot password failed:", err)
    res.status(500).json({ message: "Something went wrong, please try again" })
  }
}

// POST /api/reset-password  { token, password }
export const resetPassword = async (req, res) => {
  const token = typeof req.body?.token === "string" ? req.body.token : ""
  const password = req.body?.password
  const problem = passwordProblem(password)
  if (problem) return res.status(400).json({ message: problem })
  if (!/^[A-Za-z0-9_-]{30,200}$/.test(token)) return res.status(400).json({ message: "This link is not valid. Ask for a new one." })

  try {
    const ticket = await PasswordReset.findOne({ tokenHash: sha256(token) })
    if (!ticket || ticket.usedAt || ticket.expiresAt < new Date()) {
      return res.status(400).json({ message: "This link has expired or been used. Ask for a new one." })
    }
    const user = await User.findById(ticket.user)
    if (!user) return res.status(400).json({ message: "Account not found" })

    user.password = await bcrypt.hash(password, BCRYPT_ROUNDS)
    await user.save()
    ticket.usedAt = new Date()
    await ticket.save()

    // sign out everywhere, so a thief with an old session loses it too
    await revokeAllForUser(user._id)
    clearRefreshCookie(res)
    res.json({ message: "Password reset. Please sign in with your new password." })
  } catch (err) {
    console.error("reset password failed:", err)
    res.status(500).json({ message: "Something went wrong, please try again" })
  }
}
