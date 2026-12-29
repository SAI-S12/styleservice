import mongoose from "mongoose";

const orderItemSchema = new mongoose.Schema(
  {
    productId: { type: String, required: true },
    name: { type: String, required: true },
    size: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    price: { type: Number, required: true }, // price of one, when ordered
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    items: { type: [orderItemSchema], required: true },
    // a copy of the address, so later edits to saved addresses don't change old orders
    address: {
      fullName: String,
      phone: String,
      line1: String,
      line2: String,
      city: String,
      state: String,
      pincode: String,
    },
    subtotal: { type: Number, required: true },
    deliveryFee: { type: Number, required: true },
    // discount applied from a coupon code (0 when none was used)
    discount: { type: Number, default: 0 },
    couponCode: { type: String, default: "" },
    total: { type: Number, required: true },
    paymentMethod: { type: String, enum: ["cod"], default: "cod" },
    // Pending until the cash is collected on delivery
    paymentStatus: { type: String, enum: ["Pending", "Paid", "Cancelled"], default: "Pending" },
    status: { type: String, enum: ["Placed", "Shipped", "Delivered", "Cancelled"], default: "Placed" },
    cancelledAt: { type: Date },
    // null, "requested", "approved", "rejected" or "returned"
    returnStatus: { type: String, enum: [null, "requested", "approved", "rejected", "returned"], default: null },
    returnReason: { type: String, default: "", maxlength: 500 },
    returnAt: { type: Date },
  },
  { timestamps: true }
);

const Order = mongoose.model("Order", orderSchema);
export default Order;
