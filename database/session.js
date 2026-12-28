import mongoose from "mongoose";

// One row per signed-in device. The browser keeps the refresh token in an httpOnly cookie;
// here we keep only its SHA-256 hash, so a leaked database can't be used to sign in.
const sessionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    // every refresh token from one sign-in shares a family; if an old one is reused,
    // someone copied it, so the whole family is ended
    family: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date },
    userAgent: { type: String },
  },
  { timestamps: true }
);

// MongoDB deletes a session by itself once it has expired
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const Session = mongoose.model("Session", sessionSchema);
export default Session;
