import crypto from "crypto";
import User from "../database/database.js";

// Admins are the emails listed in the ADMIN_EMAILS setting (.env locally, Environment on Render),
// separated by commas. Nobody can make themselves an admin from the shop.
const adminEmails = () =>
  (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)

export const isAdminEmail = (email) => !!email && adminEmails().includes(email.toLowerCase())

// an admin is someone with the admin role, or an email listed in ADMIN_EMAILS
export const isAdmin = (user) => !!user && (user.role === "admin" || isAdminEmail(user.email))

// The admin code typed on the login page, checked against ADMIN_SIGNUP_CODE.
// Returns "ok", "wrong", or "off" (no code set, so admin sign-up is switched off).
export const checkAdminCode = (code) => {
  const expected = process.env.ADMIN_SIGNUP_CODE || ""
  if (!expected) return "off"
  if (typeof code !== "string" || !code) return "wrong"
  // compare hashes in constant time, so the code can't be guessed from how long the check takes
  const a = crypto.createHash("sha256").update(code).digest()
  const b = crypto.createHash("sha256").update(expected).digest()
  return crypto.timingSafeEqual(a, b) ? "ok" : "wrong"
}

// use after requireAuth: lets the request through only for an admin
export const requireAdmin = async (req, res, next) => {
  try {
    const user = await User.findById(req.userId).select("email role")
    if (!isAdmin(user)) {
      return res.status(403).json({ message: "Only admins can do this" })
    }
    next()
  } catch (err) {
    console.error("admin check failed:", err)
    res.status(500).json({ message: "Something went wrong, please try again" })
  }
}
