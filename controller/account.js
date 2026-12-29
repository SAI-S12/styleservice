import mongoose from "mongoose"
import User from "../database/database.js"
import Order from "../database/order.js"
import Ticket from "../database/ticket.js"
import { DELIVERY_FEE } from "../data/products.js"
import { loadCatalogue } from "../data/catalogue.js"

// Everything here runs after requireAuth, so req.userId is the signed-in user
// and every query is limited to that user's own data.

const MAX_ADDRESSES = 10
const text = (v) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "")
const fail = (res, err, what) => {
  console.error(`${what} failed:`, err)
  res.status(500).json({ message: "Something went wrong, please try again" })
}

// ---------- Addresses ----------

// checks an address from the form; returns [cleanAddress, null] or [null, message]
const readAddress = (body = {}) => {
  const a = {
    fullName: text(body.fullName),
    phone: text(body.phone).replace(/[\s-]/g, ""),
    line1: text(body.line1),
    line2: text(body.line2),
    city: text(body.city),
    state: text(body.state),
    pincode: text(body.pincode),
  }
  if (a.fullName.length < 2 || a.fullName.length > 80) return [null, "Enter the full name (2 to 80 characters)"]
  if (!/^\+?\d{10,13}$/.test(a.phone)) return [null, "Enter a valid phone number (10 digits)"]
  if (a.line1.length < 3 || a.line1.length > 120) return [null, "Enter the house number and street"]
  if (a.line2.length > 120) return [null, "Address line 2 is too long"]
  if (a.city.length < 2 || a.city.length > 60) return [null, "Enter the city"]
  if (a.state.length < 2 || a.state.length > 60) return [null, "Enter the state"]
  if (!/^\d{6}$/.test(a.pincode)) return [null, "Enter a 6-digit PIN code"]
  // optional map pin
  if (body.lat !== undefined && body.lat !== null && body.lat !== "") {
    const lat = Number(body.lat)
    const lng = Number(body.lng)
    if (!isFinite(lat) || lat < -90 || lat > 90 || !isFinite(lng) || lng < -180 || lng > 180) {
      return [null, "The map location isn't valid"]
    }
    a.lat = lat
    a.lng = lng
  }
  return [a, null]
}

const sortedAddresses = (user) =>
  [...user.addresses].sort((x, y) => Number(y.isDefault) - Number(x.isDefault))

// GET /api/addresses
export const listAddresses = async (req, res) => {
  try {
    const user = await User.findById(req.userId)
    if (!user) return res.status(404).json({ message: "User not found" })
    res.json({ addresses: sortedAddresses(user) })
  } catch (err) {
    fail(res, err, "list addresses")
  }
}

// POST /api/addresses
export const addAddress = async (req, res) => {
  const [address, problem] = readAddress(req.body)
  if (problem) return res.status(400).json({ message: problem })
  try {
    const user = await User.findById(req.userId)
    if (!user) return res.status(404).json({ message: "User not found" })
    if (user.addresses.length >= MAX_ADDRESSES) {
      return res.status(400).json({ message: `You can save up to ${MAX_ADDRESSES} addresses` })
    }
    // the first address, or one marked default, becomes the default
    const makeDefault = user.addresses.length === 0 || req.body.isDefault === true
    if (makeDefault) user.addresses.forEach((a) => { a.isDefault = false })
    user.addresses.push({ ...address, isDefault: makeDefault })
    await user.save()
    res.status(201).json({ addresses: sortedAddresses(user) })
  } catch (err) {
    fail(res, err, "add address")
  }
}

// PUT /api/addresses/:addressId
export const updateAddress = async (req, res) => {
  const [address, problem] = readAddress(req.body)
  if (problem) return res.status(400).json({ message: problem })
  try {
    const user = await User.findById(req.userId)
    const existing = user?.addresses.id(req.params.addressId)
    if (!existing) return res.status(404).json({ message: "Address not found" })
    Object.assign(existing, address)
    if (req.body.isDefault === true) {
      user.addresses.forEach((a) => { a.isDefault = a._id.equals(existing._id) })
    }
    await user.save()
    res.json({ addresses: sortedAddresses(user) })
  } catch (err) {
    fail(res, err, "update address")
  }
}

// PATCH /api/addresses/:addressId/default
export const setDefaultAddress = async (req, res) => {
  try {
    const user = await User.findById(req.userId)
    const existing = user?.addresses.id(req.params.addressId)
    if (!existing) return res.status(404).json({ message: "Address not found" })
    user.addresses.forEach((a) => { a.isDefault = a._id.equals(existing._id) })
    await user.save()
    res.json({ addresses: sortedAddresses(user) })
  } catch (err) {
    fail(res, err, "set default address")
  }
}

// DELETE /api/addresses/:addressId
export const deleteAddress = async (req, res) => {
  try {
    const user = await User.findById(req.userId)
    const existing = user?.addresses.id(req.params.addressId)
    if (!existing) return res.status(404).json({ message: "Address not found" })
    const wasDefault = existing.isDefault
    existing.deleteOne()
    // keep one default while any address is left
    if (wasDefault && user.addresses.length > 0) user.addresses[0].isDefault = true
    await user.save()
    res.json({ addresses: sortedAddresses(user) })
  } catch (err) {
    fail(res, err, "delete address")
  }
}

// ---------- Cart ----------

const MAX_CART_LINES = 50

// checks a cart from the shop; returns [cleanItems, null] or [null, message]
const readCart = async (items) => {
  if (!Array.isArray(items)) return [null, "Invalid cart"]
  if (items.length > MAX_CART_LINES) return [null, `Your cart can hold up to ${MAX_CART_LINES} items`]
  const findProduct = await loadCatalogue(items.map((i) => i?.productId))
  const merged = new Map()
  for (const item of items) {
    const product = findProduct(item?.productId)
    const quantity = Number(item?.quantity)
    if (!product || !product.sizes.includes(item.size)) continue // skip products or sizes that no longer exist
    if (!Number.isInteger(quantity) || quantity < 1) continue
    const key = `${product._id}|${item.size}`
    merged.set(key, Math.min(20, (merged.get(key) || 0) + quantity))
  }
  return [[...merged].map(([key, quantity]) => {
    const [productId, size] = key.split("|")
    return { productId, size, quantity }
  }), null]
}

// GET /api/cart
export const getCart = async (req, res) => {
  try {
    const user = await User.findById(req.userId)
    if (!user) return res.status(404).json({ message: "User not found" })
    res.json({ items: user.cart })
  } catch (err) {
    fail(res, err, "get cart")
  }
}

// PUT /api/cart  { items: [{ productId, size, quantity }] }  (replaces the whole cart)
export const saveCart = async (req, res) => {
  try {
    const [items, problem] = await readCart(req.body?.items)
    if (problem) return res.status(400).json({ message: problem })
    const user = await User.findByIdAndUpdate(req.userId, { cart: items }, { new: true })
    if (!user) return res.status(404).json({ message: "User not found" })
    res.json({ items: user.cart })
  } catch (err) {
    fail(res, err, "save cart")
  }
}

// ---------- Orders ----------

// POST /api/orders  { items: [{ productId, size, quantity }], addressId, paymentMethod: "cod", couponCode }
// Prices come from the server's own product list, never from the browser.
export const placeOrder = async (req, res) => {
  const { items, addressId, paymentMethod = "cod", couponCode } = req.body || {}
  if (paymentMethod !== "cod") {
    return res.status(400).json({ message: "Only cash on delivery is available right now" })
  }
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: "Your cart is empty" })
  }
  if (items.length > 50) return res.status(400).json({ message: "Too many items in one order" })

  let findProduct
  try {
    findProduct = await loadCatalogue(items.map((i) => i?.productId))
  } catch (err) {
    return fail(res, err, "place order")
  }

  const lines = []
  for (const item of items) {
    const product = findProduct(item?.productId)
    const quantity = Number(item?.quantity)
    if (!product) return res.status(400).json({ message: "A product in your cart is no longer available" })
    if (!product.sizes.includes(item.size)) {
      return res.status(400).json({ message: `Size ${item.size} isn't available for ${product.name}` })
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      return res.status(400).json({ message: "Quantity must be between 1 and 20" })
    }
    // when the product has a stock count, make sure there's enough of it
    if (product.stock !== null && product.stock !== undefined) {
      if (product.stock <= 0) return res.status(400).json({ message: `${product.name} is out of stock` })
      if (product.stock < quantity) return res.status(400).json({ message: `Only ${product.stock} of ${product.name} left in stock` })
    }
    lines.push({ productId: product._id, name: product.name, size: item.size, quantity, price: product.price })
  }

  try {
    const user = await User.findById(req.userId)
    const address = user?.addresses.id(addressId)
    if (!address) return res.status(400).json({ message: "Choose a delivery address" })

    const subtotal = lines.reduce((sum, l) => sum + l.price * l.quantity, 0)
    // check the coupon the customer entered
    const { resolveCoupon } = await import("./coupons.js")
    const Coupon = (await import("../database/coupon.js")).default
    const result = await resolveCoupon(couponCode, subtotal)
    if (!result.ok) return res.status(400).json({ message: result.message })
    const discount = result.discount
    const { _id, isDefault, ...addressCopy } = address.toObject()
    const order = await Order.create({
      user: user._id,
      items: lines,
      address: addressCopy,
      subtotal,
      deliveryFee: DELIVERY_FEE,
      discount,
      couponCode: result.coupon?.code || "",
      total: subtotal + DELIVERY_FEE - discount,
      paymentMethod,
    })
    // mark the coupon as used
    if (result.coupon) await Coupon.updateOne({ _id: result.coupon._id }, { $inc: { usedCount: 1 } })
    user.cart = []
    await user.save()
    // reduce stock for every product that tracks it (built-in ones have no DB row)
    const Product = (await import("../database/product.js")).default
    const mongooseMod = (await import("mongoose")).default
    for (const line of lines) {
      if (mongooseMod.isValidObjectId(line.productId)) {
        await Product.updateOne(
          { _id: line.productId, stock: { $ne: null } },
          { $inc: { stock: -line.quantity } },
        )
      }
    }
    res.status(201).json({ order })
  } catch (err) {
    fail(res, err, "place order")
  }
}

// GET /api/orders  (newest first)
export const listOrders = async (req, res) => {
  try {
    const orders = await Order.find({ user: req.userId }).sort({ createdAt: -1 }).limit(100)
    res.json({ orders })
  } catch (err) {
    fail(res, err, "list orders")
  }
}

// POST /api/orders/:orderId/cancel  (only before it ships)
export const cancelOrder = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.orderId)) return res.status(404).json({ message: "Order not found" })
  try {
    const order = await Order.findOne({ _id: req.params.orderId, user: req.userId })
    if (!order) return res.status(404).json({ message: "Order not found" })
    if (order.status !== "Placed") {
      return res.status(400).json({ message: `This order is already ${order.status.toLowerCase()} and can't be cancelled` })
    }
    order.status = "Cancelled"
    order.paymentStatus = "Cancelled"
    order.cancelledAt = new Date()
    await order.save()
    res.json({ order })
  } catch (err) {
    fail(res, err, "cancel order")
  }
}

// POST /api/orders/:orderId/return  { reason }
// A customer asks to return a delivered order within 7 days.
export const requestReturn = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.orderId)) return res.status(404).json({ message: "Order not found" })
  const reason = text(req.body?.reason)
  if (reason.length < 3 || reason.length > 500) return res.status(400).json({ message: "Tell us in a line or two why you'd like to return it" })
  try {
    const order = await Order.findOne({ _id: req.params.orderId, user: req.userId })
    if (!order) return res.status(404).json({ message: "Order not found" })
    if (order.status !== "Delivered") return res.status(400).json({ message: "Only delivered orders can be returned" })
    if (order.returnStatus === "requested" || order.returnStatus === "approved") {
      return res.status(400).json({ message: "A return is already in progress for this order" })
    }
    if (order.returnStatus === "returned") return res.status(400).json({ message: "This order was already returned" })
    // 7-day window from delivery (we don't track the delivery date, so use the latest update)
    const since = order.updatedAt || order.createdAt
    const days = (Date.now() - new Date(since).getTime()) / 86400000
    if (days > 7) return res.status(400).json({ message: "The 7-day return window has passed" })
    order.returnStatus = "requested"
    order.returnReason = reason
    order.returnAt = new Date()
    await order.save()
    res.json({ order })
  } catch (err) {
    fail(res, err, "request return")
  }
}

// ---------- Help & Contact ----------

const TOPICS = ["Order", "Payment", "Account", "Other"]

// POST /api/support  { topic, message, orderId? }
export const createTicket = async (req, res) => {
  const topic = text(req.body?.topic)
  const message = typeof req.body?.message === "string" ? req.body.message.trim() : ""
  const orderId = req.body?.orderId || undefined
  if (!TOPICS.includes(topic)) return res.status(400).json({ message: "Choose what your question is about" })
  if (message.length < 10) return res.status(400).json({ message: "Please describe the problem (at least 10 characters)" })
  if (message.length > 2000) return res.status(400).json({ message: "Message is too long (2000 characters at most)" })
  try {
    if (orderId) {
      const owns = mongoose.isValidObjectId(orderId) && (await Order.exists({ _id: orderId, user: req.userId }))
      if (!owns) return res.status(400).json({ message: "That order wasn't found on your account" })
    }
    // a simple guard against floods: 5 messages a day
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
    if ((await Ticket.countDocuments({ user: req.userId, createdAt: { $gte: since } })) >= 5) {
      return res.status(429).json({ message: "You've sent 5 messages today. We'll reply soon." })
    }
    const ticket = await Ticket.create({ user: req.userId, topic, message, order: orderId })
    res.status(201).json({ ticket })
  } catch (err) {
    fail(res, err, "create ticket")
  }
}

// GET /api/support
export const listTickets = async (req, res) => {
  try {
    const tickets = await Ticket.find({ user: req.userId }).sort({ createdAt: -1 }).limit(50)
    res.json({ tickets })
  } catch (err) {
    fail(res, err, "list tickets")
  }
}


// ---------- Profile photo ----------
import Image from "../database/image.js"
import crypto from "crypto"

const MAX_PHOTO_BYTES = 1024 * 1024
const PHOTO_SIGNATURES = {
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  "image/webp": (b) => b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP",
}

const deleteOldPhoto = async (user) => {
  const match = /^\/api\/images\/([a-f0-9]{24})$/.exec(user.photoUrl || "")
  if (match) await Image.deleteOne({ _id: match[1] }).catch(() => {})
}

// PUT /api/profile-photo  { data: "data:image/jpeg;base64,..." }
export const updatePhoto = async (req, res) => {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(req.body?.data || "")
  if (!match) return res.status(400).json({ message: "Choose a JPG, PNG or WebP picture" })
  const data = Buffer.from(match[2], "base64")
  if (!PHOTO_SIGNATURES[match[1]](data)) return res.status(400).json({ message: "That file isn\'t a picture" })
  if (data.length > MAX_PHOTO_BYTES) return res.status(413).json({ message: "Picture is too large" })
  try {
    const user = await User.findById(req.userId)
    if (!user) return res.status(404).json({ message: "User not found" })
    await deleteOldPhoto(user)
    const image = await Image.create({ type: match[1], data })
    user.photoUrl = `/api/images/${image._id}`
    await user.save()
    res.json({ photoUrl: user.photoUrl })
  } catch (err) {
    fail(res, err, "update photo")
  }
}

// DELETE /api/profile-photo
export const removePhoto = async (req, res) => {
  try {
    const user = await User.findById(req.userId)
    if (!user) return res.status(404).json({ message: "User not found" })
    await deleteOldPhoto(user)
    user.photoUrl = ""
    await user.save()
    res.json({ message: "Photo removed" })
  } catch (err) {
    fail(res, err, "remove photo")
  }
}
