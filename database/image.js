import mongoose from "mongoose"

// Product photos are kept in the database because Render deletes uploaded files on every deploy.
const imageSchema = new mongoose.Schema({
  type: { type: String, required: true },
  data: { type: Buffer, required: true },
}, { timestamps: true })

export default mongoose.model("Image", imageSchema)
