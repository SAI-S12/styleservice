import mongoose from "mongoose";

// a message sent from Help & Contact
const ticketSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    topic: { type: String, enum: ["Order", "Payment", "Account", "Other"], required: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Order" },
    message: { type: String, required: true, trim: true, maxlength: 2000 },
    status: { type: String, enum: ["Open", "Answered", "Closed"], default: "Open" },
    reply: { type: String, trim: true, maxlength: 2000 },
    repliedAt: { type: Date },
  },
  { timestamps: true }
);

const Ticket = mongoose.model("Ticket", ticketSchema);
export default Ticket;
