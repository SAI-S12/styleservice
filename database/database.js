import mongoose from "mongoose";


// a delivery address saved on the account
const addressSchema = new mongoose.Schema({
  fullName: { type: String, required: true, trim: true, maxlength: 80 },
  phone: { type: String, required: true, trim: true, maxlength: 15 },
  line1: { type: String, required: true, trim: true, maxlength: 120 },
  line2: { type: String, trim: true, maxlength: 120, default: "" },
  city: { type: String, required: true, trim: true, maxlength: 60 },
  state: { type: String, required: true, trim: true, maxlength: 60 },
  pincode: { type: String, required: true, trim: true, maxlength: 10 },
  // optional map pin the customer picked (-90..90 and -180..180)
  lat: { type: Number, default: null, min: -90, max: 90 },
  lng: { type: Number, default: null, min: -180, max: 180 },
  isDefault: { type: Boolean, default: false },
});

// one line in the cart: a product in one size
const cartItemSchema = new mongoose.Schema(
  {
    productId: { type: String, required: true },
    size: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1, max: 20 },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema({
  username: {
    type: String,
    required: true,
    unique: true,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
  },
  password: {
    type: String,
    required: true,
  },
  addresses: { type: [addressSchema], default: [] },
  cart: { type: [cartItemSchema], default: [] },
  // "admin" after signing up or in with the admin code (see ADMIN_SIGNUP_CODE)
  role: { type: String, enum: ["customer", "admin"], default: "customer" },
  // profile photo saved in Images collection; url like "/api/images/<id>"
  photoUrl: { type: String, default: "" },
});

const User = mongoose.model('User', userSchema);
export default User;
