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
export const saveReview = async (req, res) => {
  const productId = req.params.productId
  const rating = Number(req.body?.rating)
  const body = text(req.body?.text)
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return res.status(400).json({ message: "Pick a rating from 1 to 5 stars" })
  if (body.length > 500) return res.status(400).json({ message: "Review can be up to 500 characters" })
  try {
    // verified if they have a Placed/Shipped/Delivered order with this product
    const verified = !!(await Order.exists({ user: req.userId, "items.productId": productId, status: { $ne: "Cancelled" } }))
    // the username at the time of the review (we cache it)
    const { default: User } = await import("../database/database.js")
    const user = await User.findById(req.userId).select("username")
    if (!user) return res.status(404).json({ message: "User not found" })
    const saved = await Review.findOneAndUpdate(
      { productId, user: req.userId },
      { productId, user: req.userId, username: user.username, rating, text: body, verified },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    )
    res.json({ review: publicReview(saved) })
  } catch (err) {
    fail(res, err, "save review")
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
