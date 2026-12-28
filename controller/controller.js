import User from "../database/database.js"
import bcrypt from "bcrypt"
import {
  signAccessToken,
  startSession,
  findSession,
  clearRefreshCookie,
  revokeFamily,
  revokeAllForUser,
  REFRESH_COOKIE,
} from "./tokens.js"
import { isAdmin, checkAdminCode } from "../middleware/admin.js"

export const BCRYPT_ROUNDS = 12
// compared against when the email doesn't exist, so a wrong email takes as long as a
// wrong password and attackers can't tell which emails have accounts
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", BCRYPT_ROUNDS)

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export const cleanEmail = (email) => (typeof email === "string" ? email.trim().toLowerCase() : "")
const cleanName = (name) => (typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "")

// returns a message for the first problem, or null if the password is fine
export const passwordProblem = (password) => {
  if (typeof password !== "string" || password.length < 8) return "Password must be at least 8 characters"
  if (password.length > 72) return "Password must be at most 72 characters"
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return "Password must contain a letter and a number"
  return null
}

const publicUser = (user) => ({
  id: user._id,
  username: user.username,
  email: user.email,
  photoUrl: user.photoUrl || "",
  isAdmin: isAdmin(user), // only decides what the shop shows; the server checks again on every admin request
})

// what both sign-up and sign-in send back: the user and a 15-minute access token
const signedIn = async (req, res, user, status) => {
  await startSession(res, user, req)
  res.status(status).json({ user: publicUser(user), accessToken: signAccessToken(user) })
}

// 📝 Register: POST /api/register  { name, email, password }
export const register = async (req, res) => {
  const username = cleanName(req.body.name ?? req.body.username)
  const email = cleanEmail(req.body.email)
  const password = req.body.password

  if (username.length < 2 || username.length > 50) {
    return res.status(400).json({ message: "Name must be 2 to 50 characters" })
  }
  if (!EMAIL_RE.test(email)) {
    return res.status(400).json({ message: "Enter a valid email address" })
  }
  const problem = passwordProblem(password)
  if (problem) return res.status(400).json({ message: problem })

  // signing up as an admin needs the admin code
  const asAdmin = req.body.adminCode !== undefined
  if (asAdmin) {
    const code = checkAdminCode(req.body.adminCode)
    if (code === "off") return res.status(403).json({ message: "Admin sign-up is switched off" })
    if (code === "wrong") return res.status(403).json({ message: "The admin code is incorrect" })
  }

  try {
    if (await User.exists({ email })) {
      return res.status(409).json({ message: "An account with this email already exists" })
    }
    const user = await User.create({
      username,
      email,
      password: await bcrypt.hash(password, BCRYPT_ROUNDS),
      role: asAdmin ? "admin" : "customer",
    })
    await signedIn(req, res, user, 201)
  } catch (err) {
    // the database also refuses duplicates (two sign-ups at the same moment, or a taken name)
    if (err.code === 11000) {
      const field = Object.keys(err.keyPattern || {})[0]
      return res.status(409).json({
        message: field === "username" ? "This name is already taken, try another" : "An account with this email already exists",
      })
    }
    console.error("register failed:", err)
    res.status(500).json({ message: "Something went wrong, please try again" })
  }
}

// 🔐 Login: POST /api/login  { email, password }
export const login = async (req, res) => {
  const email = cleanEmail(req.body.email)
  const password = typeof req.body.password === "string" ? req.body.password : ""

  try {
    const user = await User.findOne({ email })
    const ok = await bcrypt.compare(password, user ? user.password : DUMMY_HASH)
    if (!user || !ok) {
      // the same message either way, so nobody can find out which emails are registered
      return res.status(401).json({ message: "Email or password is incorrect" })
    }
    // "Admin" on the login page: the code is checked only after the password,
    // so a wrong code never tells anyone whether an email has an account
    if (req.body.adminCode !== undefined) {
      const code = checkAdminCode(req.body.adminCode)
      if (code === "off" && !isAdmin(user)) return res.status(403).json({ message: "Admin sign-in is switched off" })
      if (code === "wrong") return res.status(403).json({ message: "The admin code is incorrect" })
      if (code === "ok" && user.role !== "admin") {
        user.role = "admin"
        await user.save()
      }
    }
    await signedIn(req, res, user, 200)
  } catch (err) {
    console.error("login failed:", err)
    res.status(500).json({ message: "Something went wrong, please try again" })
  }
}

// 🔄 Refresh: POST /api/refresh  (uses the httpOnly cookie, no body)
// Swaps the refresh token for a new one each time (rotation) and returns a new access token.
export const refresh = async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE]
  if (!token) return res.status(401).json({ message: "Not signed in" })

  try {
    const session = await findSession(token)
    if (!session || session.expiresAt < new Date()) {
      clearRefreshCookie(res)
      return res.status(401).json({ message: "Not signed in" })
    }
    if (session.revokedAt) {
      // an old token came back: it was copied by someone else, so end that whole sign-in
      await revokeFamily(session.family)
      clearRefreshCookie(res)
      return res.status(401).json({ message: "Session ended, please sign in again" })
    }
    const user = await User.findById(session.user)
    if (!user) {
      await revokeFamily(session.family)
      clearRefreshCookie(res)
      return res.status(401).json({ message: "Not signed in" })
    }
    session.revokedAt = new Date()
    await session.save()
    await startSession(res, user, req, session.family)
    res.json({ user: publicUser(user), accessToken: signAccessToken(user) })
  } catch (err) {
    console.error("refresh failed:", err)
    res.status(500).json({ message: "Something went wrong, please try again" })
  }
}

// 🚪 Logout: POST /api/logout  (ends this device's session on the server too)
export const logout = async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE]
  try {
    if (token) {
      const session = await findSession(token)
      if (session) await revokeFamily(session.family)
    }
  } catch (err) {
    console.error("logout failed:", err)
  }
  clearRefreshCookie(res)
  res.json({ message: "Signed out" })
}

// 👤 Me: GET /api/me  (signed in only)
export const me = async (req, res) => {
  const user = await User.findById(req.userId)
  if (!user) return res.status(404).json({ message: "User not found" })
  res.json({ user: publicUser(user) })
}

// ✏️ Update: PUT /api/update/:id  (signed in, own account only)
// Changing the email or password needs the current password.
export const updateUser = async (req, res) => {
  if (req.params.id !== req.userId) {
    return res.status(403).json({ message: "You can only change your own account" })
  }
  try {
    const user = await User.findById(req.userId)
    if (!user) return res.status(404).json({ message: "User not found" })

    const { currentPassword } = req.body
    const newName = req.body.username !== undefined ? cleanName(req.body.username) : undefined
    const newEmail = req.body.email !== undefined ? cleanEmail(req.body.email) : undefined
    const newPassword = req.body.password

    if (newName !== undefined && (newName.length < 2 || newName.length > 50)) {
      return res.status(400).json({ message: "Name must be 2 to 50 characters" })
    }
    if (newEmail !== undefined && !EMAIL_RE.test(newEmail)) {
      return res.status(400).json({ message: "Enter a valid email address" })
    }
    if (newPassword !== undefined) {
      const problem = passwordProblem(newPassword)
      if (problem) return res.status(400).json({ message: problem })
    }
    const sensitive = (newEmail !== undefined && newEmail !== user.email) || newPassword !== undefined
    if (sensitive && !(typeof currentPassword === "string" && (await bcrypt.compare(currentPassword, user.password)))) {
      return res.status(401).json({ message: "Current password is incorrect" })
    }

    if (newName !== undefined) user.username = newName
    if (newEmail !== undefined) user.email = newEmail
    if (newPassword !== undefined) user.password = await bcrypt.hash(newPassword, BCRYPT_ROUNDS)
    await user.save()

    if (newPassword !== undefined) {
      // a new password signs out every device, then signs this one back in
      await revokeAllForUser(user._id)
      await startSession(res, user, req)
    }
    res.json({ message: "Account updated", user: publicUser(user), accessToken: signAccessToken(user) })
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: "That email or name is already in use" })
    console.error("update failed:", err)
    res.status(500).json({ message: "Something went wrong, please try again" })
  }
}

// 🗑️ Delete: DELETE /api/delete/:id  { currentPassword }  (signed in, own account only)
export const deleteUser = async (req, res) => {
  if (req.params.id !== req.userId) {
    return res.status(403).json({ message: "You can only delete your own account" })
  }
  try {
    const user = await User.findById(req.userId)
    if (!user) return res.status(404).json({ message: "User not found" })
    const { currentPassword } = req.body || {}
    if (!(typeof currentPassword === "string" && (await bcrypt.compare(currentPassword, user.password)))) {
      return res.status(401).json({ message: "Current password is incorrect" })
    }
    await revokeAllForUser(user._id)
    await user.deleteOne()
    clearRefreshCookie(res)
    res.json({ message: "Account deleted" })
  } catch (err) {
    console.error("delete failed:", err)
    res.status(500).json({ message: "Something went wrong, please try again" })
  }
}
