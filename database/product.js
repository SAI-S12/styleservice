import mongoose from "mongoose"

// Products added from the admin page. The 52 that came with the shop live in data/products.js.
const productSchema = new mongoose.Schema({
  // only set on products imported from the shop's original 52
  oldId: { type: String, index: true, sparse: true },
  name: { type: String, required: true, maxlength: 100 },
  description: { type: String, default: "", maxlength: 1000 },
  price: { type: Number, required: true, min: 1, max: 100000 },
  category: { type: String, required: true, enum: ["Men", "Women", "Kids", "Unisex"] },
  subCategory: { type: String, required: true, enum: ["Topwear", "Bottomwear", "Winterwear", "Footwear", "Gadgets", "Accessories"] },
  type: { type: String, default: "", maxlength: 30 }, // e.g. Sneakers, Watches, Bags
  brand: { type: String, default: "", maxlength: 40 }, // the maker, used as a shop filter
  sizes: { type: [String], required: true },
  image: { type: [String], required: true }, // "/api/images/<id>"
  bestseller: { type: Boolean, default: false },
  // how many pieces are left in stock across all sizes.
  // 0 means the product shows as "Out of stock" and can't be ordered.
  // null/undefined means stock isn't tracked (unlimited).
  stock: { type: Number, default: null, min: 0 },
  // removing a product only hides it, so old orders keep their details
  active: { type: Boolean, default: true },
}, { timestamps: true })

export default mongoose.model("Product", productSchema)
