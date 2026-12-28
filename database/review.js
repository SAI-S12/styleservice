import mongoose from "mongoose"

// One review per person per product. Ratings are whole stars, 1 to 5.
const reviewSchema = new mongoose.Schema({
  // string so it matches both database products and the built-in 52
  productId: { type: String, required: true, index: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  username: { type: String, required: true }, // kept so a review still shows after an account is deleted
  rating: { type: Number, required: true, min: 1, max: 5 },
  text: { type: String, default: "", maxlength: 500 },
  verified: { type: Boolean, default: false }, // true if they bought it
}, { timestamps: true })

reviewSchema.index({ productId: 1, user: 1 }, { unique: true })

export default mongoose.model("Review", reviewSchema)
