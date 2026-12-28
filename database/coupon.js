import mongoose from "mongoose"

// Discount codes an admin creates and customers enter at checkout.
const couponSchema = new mongoose.Schema({
  // the code shown to customers, stored in uppercase so comparisons are case-free
  code: { type: String, required: true, uppercase: true, trim: true, maxlength: 30, unique: true, index: true },
  // percent off (1-80) OR fixed off in rupees
  percentOff: { type: Number, min: 1, max: 80 },
  fixedOff: { type: Number, min: 1, max: 100000 },
  // smallest order that can use this code
  minOrderValue: { type: Number, default: 0, min: 0 },
  // optional: a date after which the code stops working
  expiresAt: { type: Date, default: null },
  // optional: how many times total across all customers
  usageLimit: { type: Number, default: null, min: 1 },
  usedCount: { type: Number, default: 0 },
  active: { type: Boolean, default: true },
}, { timestamps: true })

export default mongoose.model("Coupon", couponSchema)
