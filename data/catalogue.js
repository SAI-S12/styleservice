import mongoose from "mongoose"
import Product from "../database/product.js"
import { findProduct } from "./products.js"

// Looks products up in both places: the built-in list and the ones added by an admin.
// Returns a function: find(id) -> product or undefined.
export const loadCatalogue = async (ids) => {
  const dbIds = ids.filter((id) => typeof id === "string" && mongoose.isValidObjectId(id))
  const added = dbIds.length ? await Product.find({ _id: { $in: dbIds }, active: true }).lean() : []
  const byId = new Map(added.map((p) => [String(p._id), { ...p, _id: String(p._id) }]))
  return (id) => findProduct(id) || byId.get(id)
}
