import mongoose from "mongoose"

// Short-lived tickets used to reset a forgotten password. We save only the hash
// of the token, so even someone who sees the database can't use it.
const passwordResetSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  tokenHash: { type: String, required: true },
  expiresAt: { type: Date, required: true },
  usedAt: { type: Date, default: null },
}, { timestamps: true })

// MongoDB drops documents on its own when expiresAt passes
passwordResetSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

export default mongoose.model("PasswordReset", passwordResetSchema)
