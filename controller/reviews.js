import mongoose from "mongoose"
import Review from "../database/review.js"
import Order from "../database/order.js"

const text = (v) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "")
const fail = (res, err, what) => {
  console.error(`${what} failed:`, err)
  res.status(500).json({ message: "Something went wrong, please try again" })
}

// trims to size and leaves only a user's first name initial, so reviews look friendly
const publicReview = (r) => ({
  _id: r._id,
  username: r.username,
  rating: r.rating,
  text: r.text,
  verified: r.verified,
  createdAt: r.createdAt,
  user: r.user,
})

// GET /api/products/:productId/reviews  (public)
export const listReviews = async (req, res) => {
  try {
    const list = await Review.find({ productId: req.params.productId }).sort({ createdAt: -1 }).lean()
    const count = list.length
    const average = count ? list.reduce((s, r) => s + r.rating, 0) / count : 0
    res.json({ reviews: list.map(publicReview), count, average })
  } catch (err) {
    fail(res, err, "list reviews")
  }
}

// POST /api/products/:productId/reviews  (requireAuth)
// One review per person per product: reviews can't be changed later, only removed
// by the writer or by an admin.
export const saveReview = async (req, res) => {
  const productId = req.params.productId
  const rating = Number(req.body?.rating)
  const body = text(req.body?.text)
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return res.status(400).json({ message: "Pick a rating from 1 to 5 stars" })
  if (body.length > 500) return res.status(400).json({ message: "Review can be up to 500 characters" })
  try {
    // only one review allowed per person per product
    if (await Review.exists({ productId, user: req.userId })) {
      return res.status(409).json({ message: "You've already reviewed this product" })
    }
    // verified if they have a Placed/Shipped/Delivered order with this product
    const verified = !!(await Order.exists({ user: req.userId, "items.productId": productId, status: { $ne: "Cancelled" } }))
    // the username at the time of the review (we cache it)
    const { default: User } = await import("../database/database.js")
    const user = await User.findById(req.userId).select("username")
    if (!user) return res.status(404).json({ message: "User not found" })
    const saved = await Review.create({ productId, user: req.userId, username: user.username, rating, text: body, verified })
    res.status(201).json({ review: publicReview(saved) })
  } catch (err) {
    fail(res, err, "save review")
  }
}

// --- admin ---
// GET /api/admin/reviews  (requireAuth + requireAdmin)
export const listAllReviews = async (req, res) => {
  try {
    const pageNum = Math.max(1, Number(req.query.page) || 1)
    const PAGE_SIZE = 20
    const total = await Review.countDocuments()
    const reviews = await Review.find().sort({ createdAt: -1 })
      .skip((pageNum - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean()
    res.json({ reviews, page: pageNum, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), total })
  } catch (err) {
    fail(res, err, "list reviews (admin)")
  }
}

// DELETE /api/admin/reviews/:reviewId  (requireAuth + requireAdmin)
export const deleteAnyReview = async (req, res) => {
  try {
    const mongoose = (await import("mongoose")).default
    const ok = mongoose.isValidObjectId(req.params.reviewId) &&
      (await Review.findByIdAndDelete(req.params.reviewId))
    if (!ok) return res.status(404).json({ message: "Review not found" })
    res.json({ message: "Review deleted" })
  } catch (err) {
    fail(res, err, "delete review (admin)")
  }
}

// DELETE /api/products/:productId/reviews/mine  (requireAuth)
export const deleteOwnReview = async (req, res) => {
  try {
    const removed = await Review.findOneAndDelete({ productId: req.params.productId, user: req.userId })
    if (!removed) return res.status(404).json({ message: "No review to delete" })
    res.json({ message: "Review deleted" })
  } catch (err) {
    fail(res, err, "delete review")
  }
}
