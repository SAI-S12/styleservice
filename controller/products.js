import mongoose from "mongoose"
import Product from "../database/product.js"
import Image from "../database/image.js"

const MAX_IMAGE_BYTES = 500 * 1024
const MAX_IMAGES = 4

// the first bytes of each allowed picture format, so a renamed file can't pass as a picture
const SIGNATURES = {
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  "image/webp": (b) => b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP",
}

const fail = (res, err, what) => {
  console.error(`${what} failed:`, err)
  res.status(500).json({ message: "Something went wrong, please try again" })
}

const text = (v) => (typeof v === "string" ? v.trim() : "")

// checks a product from the admin form; returns [clean, null] or [null, message]
const readProduct = (body = {}) => {
  const product = {
    name: text(body.name),
    description: text(body.description),
    price: Number(body.price),
    category: body.category,
    subCategory: body.subCategory,
    type: text(body.type),
    brand: text(body.brand),
    bestseller: body.bestseller === true,
    // "" means not tracked, otherwise a whole number
    stock: body.stock === "" || body.stock === null || body.stock === undefined ? null : Number(body.stock),
  }
  if (product.name.length < 3 || product.name.length > 100) return [null, "Name must be 3 to 100 characters"]
  if (product.description.length > 1000) return [null, "Description can be up to 1000 characters"]
  if (!Number.isInteger(product.price) || product.price < 1 || product.price > 100000) {
    return [null, "Price must be a whole number from 1 to 100000"]
  }
  if (!Product.schema.path("category").enumValues.includes(product.category)) return [null, "Choose who it's for"]
  if (!Product.schema.path("subCategory").enumValues.includes(product.subCategory)) return [null, "Choose a category"]
  if (product.type.length > 30) return [null, "Type can be up to 30 characters"]
  if (product.brand.length > 40) return [null, "Brand can be up to 40 characters"]
  if (product.stock !== null && (!Number.isInteger(product.stock) || product.stock < 0 || product.stock > 100000)) {
    return [null, "Stock must be a whole number from 0 to 100000, or empty"]
  }

  const sizes = Array.isArray(body.sizes) ? [...new Set(body.sizes.map(text).filter(Boolean))] : []
  if (sizes.length === 0 || sizes.length > 15 || sizes.some((s) => !/^[A-Za-z0-9 .+-]{1,12}$/.test(s))) {
    return [null, "Pick at least one size"]
  }
  const image = Array.isArray(body.image) ? body.image : []
  if (image.length === 0 || image.length > MAX_IMAGES || image.some((u) => !/^\/api\/images\/[a-f0-9]{24}$/.test(u))) {
    return [null, `Add 1 to ${MAX_IMAGES} photos`]
  }
  return [{ ...product, sizes, image }, null]
}

// GET /api/products  (public) the products added by an admin, newest first
export const listProducts = async (req, res) => {
  try {
    const products = await Product.find({ active: true }).sort({ createdAt: -1 }).select("-active -__v").lean()
    res.json({ products: products.map((p) => ({ ...p, date: p.createdAt.getTime() })) })
  } catch (err) {
    fail(res, err, "list products")
  }
}

// GET /api/images/:id  (public)
export const getImage = async (req, res) => {
  try {
    const image = mongoose.isValidObjectId(req.params.id) && (await Image.findById(req.params.id))
    if (!image) return res.status(404).json({ message: "Image not found" })
    // a picture never changes once saved, so browsers may keep it for a year
    res.set("Cache-Control", "public, max-age=31536000, immutable")
    res.set("Cross-Origin-Resource-Policy", "cross-origin")
    res.type(image.type).send(image.data)
  } catch (err) {
    fail(res, err, "get image")
  }
}

// POST /api/admin/images  { data: "data:image/jpeg;base64,..." }
export const uploadImage = async (req, res) => {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(req.body?.data || "")
  if (!match) return res.status(400).json({ message: "Choose a JPG, PNG or WebP picture" })
  const data = Buffer.from(match[2], "base64")
  if (!SIGNATURES[match[1]](data)) return res.status(400).json({ message: "That file isn't a picture" })
  if (data.length > MAX_IMAGE_BYTES) return res.status(413).json({ message: "Picture is too large" })
  try {
    const image = await Image.create({ type: match[1], data })
    res.status(201).json({ url: `/api/images/${image._id}` })
  } catch (err) {
    fail(res, err, "upload image")
  }
}

// POST /api/admin/products
export const createProduct = async (req, res) => {
  const [product, problem] = readProduct(req.body)
  if (problem) return res.status(400).json({ message: problem })
  try {
    res.status(201).json({ product: await Product.create(product) })
  } catch (err) {
    fail(res, err, "create product")
  }
}

// PUT /api/admin/products/:productId
export const updateProduct = async (req, res) => {
  const [product, problem] = readProduct(req.body)
  if (problem) return res.status(400).json({ message: problem })
  try {
    const saved = mongoose.isValidObjectId(req.params.productId) &&
      (await Product.findOneAndUpdate({ _id: req.params.productId, active: true }, product, { new: true }))
    if (!saved) return res.status(404).json({ message: "Product not found" })
    res.json({ product: saved })
  } catch (err) {
    fail(res, err, "update product")
  }
}

// DELETE /api/admin/products/:productId
export const removeProduct = async (req, res) => {
  try {
    const removed = mongoose.isValidObjectId(req.params.productId) &&
      (await Product.findByIdAndUpdate(req.params.productId, { active: false }))
    if (!removed) return res.status(404).json({ message: "Product not found" })
    res.json({ message: "Product removed" })
  } catch (err) {
    fail(res, err, "remove product")
  }
}
