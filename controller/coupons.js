import mongoose from "mongoose"
import Coupon from "../database/coupon.js"

const text = (v) => (typeof v === "string" ? v.trim().replace(/\s+/g, "") : "")
const fail = (res, err, what) => {
  console.error(`${what} failed:`, err)
  res.status(500).json({ message: "Something went wrong, please try again" })
}

// reads the form; returns [clean, null] or [null, message]
const readCoupon = (body = {}) => {
  const code = text(body.code).toUpperCase()
  const percentOff = body.percentOff === "" || body.percentOff === null || body.percentOff === undefined ? null : Number(body.percentOff)
  const fixedOff = body.fixedOff === "" || body.fixedOff === null || body.fixedOff === undefined ? null : Number(body.fixedOff)
  const minOrderValue = Number(body.minOrderValue) || 0
  const usageLimit = body.usageLimit === "" || body.usageLimit === null || body.usageLimit === undefined ? null : Number(body.usageLimit)
  const expiresAt = body.expiresAt ? new Date(body.expiresAt) : null

  if (!/^[A-Z0-9]{3,30}$/.test(code)) return [null, "Code must be 3 to 30 letters or numbers, no spaces"]
  const hasPercent = percentOff !== null
  const hasFixed = fixedOff !== null
  if (hasPercent === hasFixed) return [null, "Choose either percent off OR a fixed amount, not both"]
  if (hasPercent && (!Number.isInteger(percentOff) || percentOff < 1 || percentOff > 80)) return [null, "Percent off must be 1 to 80"]
  if (hasFixed && (!Number.isInteger(fixedOff) || fixedOff < 1 || fixedOff > 100000)) return [null, "Fixed amount must be 1 to 100000"]
  if (!Number.isInteger(minOrderValue) || minOrderValue < 0) return [null, "Minimum order must be 0 or more"]
  if (usageLimit !== null && (!Number.isInteger(usageLimit) || usageLimit < 1)) return [null, "Usage limit must be 1 or more, or empty"]
  if (expiresAt && isNaN(expiresAt.getTime())) return [null, "That expiry date isn't valid"]

  return [{
    code, percentOff: hasPercent ? percentOff : undefined,
    fixedOff: hasFixed ? fixedOff : undefined,
    minOrderValue, usageLimit, expiresAt,
    active: body.active !== false,
  }, null]
}

// Works out the discount for one subtotal, in rupees. Never bigger than the subtotal.
export const discountFor = (coupon, subtotal) => {
  if (!coupon) return 0
  const d = coupon.percentOff
    ? Math.floor((subtotal * coupon.percentOff) / 100)
    : Math.min(coupon.fixedOff || 0, subtotal)
  return Math.max(0, Math.min(d, subtotal))
}

// returns {coupon, discount} if the code applies, or a 400 with a reason
export const resolveCoupon = async (code, subtotal) => {
  if (!code) return { ok: true, coupon: null, discount: 0 }
  const upper = String(code).trim().toUpperCase()
  const coupon = await Coupon.findOne({ code: upper, active: true })
  if (!coupon) return { ok: false, message: "This code isn't valid" }
  if (coupon.expiresAt && coupon.expiresAt < new Date()) return { ok: false, message: "This code has expired" }
  if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) return { ok: false, message: "This code has been used up" }
  if (subtotal < coupon.minOrderValue) return { ok: false, message: `Add ₹${coupon.minOrderValue - subtotal} more to use this code` }
  return { ok: true, coupon, discount: discountFor(coupon, subtotal) }
}

// GET /api/coupons  (public): offers a visitor can use
export const listPublicCoupons = async (req, res) => {
  try {
    const now = new Date()
    const coupons = await Coupon.find({
      active: true,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
    }).sort({ createdAt: -1 }).lean()
    const open = coupons.filter((c) => !c.usageLimit || c.usedCount < c.usageLimit)
    res.json({
      coupons: open.map((c) => ({
        code: c.code,
        percentOff: c.percentOff,
        fixedOff: c.fixedOff,
        minOrderValue: c.minOrderValue,
        expiresAt: c.expiresAt,
      })),
    })
  } catch (err) {
    console.error("public list coupons failed:", err)
    res.status(500).json({ message: "Something went wrong, please try again" })
  }
}

// POST /api/coupons/check  { code, subtotal }   (any visitor can call)
export const checkCoupon = async (req, res) => {
  const subtotal = Number(req.body?.subtotal) || 0
  const r = await resolveCoupon(req.body?.code, subtotal)
  if (!r.ok) return res.status(400).json({ message: r.message })
  res.json({ code: r.coupon?.code, discount: r.discount, percentOff: r.coupon?.percentOff, fixedOff: r.coupon?.fixedOff })
}

// --- admin ---
// GET /api/admin/coupons
export const listCoupons = async (req, res) => {
  try { res.json({ coupons: await Coupon.find().sort({ createdAt: -1 }).lean() }) }
  catch (err) { fail(res, err, "list coupons") }
}
// POST /api/admin/coupons
export const createCoupon = async (req, res) => {
  const [coupon, problem] = readCoupon(req.body)
  if (problem) return res.status(400).json({ message: problem })
  try {
    res.status(201).json({ coupon: await Coupon.create(coupon) })
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: "A code with that name already exists" })
    fail(res, err, "create coupon")
  }
}
// PUT /api/admin/coupons/:couponId
export const updateCoupon = async (req, res) => {
  const [coupon, problem] = readCoupon(req.body)
  if (problem) return res.status(400).json({ message: problem })
  try {
    const saved = mongoose.isValidObjectId(req.params.couponId) &&
      (await Coupon.findByIdAndUpdate(req.params.couponId, coupon, { new: true }))
    if (!saved) return res.status(404).json({ message: "Code not found" })
    res.json({ coupon: saved })
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: "A code with that name already exists" })
    fail(res, err, "update coupon")
  }
}
// DELETE /api/admin/coupons/:couponId
export const removeCoupon = async (req, res) => {
  try {
    const removed = mongoose.isValidObjectId(req.params.couponId) &&
      (await Coupon.findByIdAndDelete(req.params.couponId))
    if (!removed) return res.status(404).json({ message: "Code not found" })
    res.json({ message: "Code removed" })
  } catch (err) {
    fail(res, err, "remove coupon")
  }
}
