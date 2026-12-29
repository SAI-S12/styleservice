import mongoose from "mongoose"
import User from "../database/database.js"
import Order from "../database/order.js"
import Ticket from "../database/ticket.js"
import Review from "../database/review.js"
import Session from "../database/session.js"
import PasswordReset from "../database/passwordReset.js"
import { isAdmin } from "../middleware/admin.js"

// Everything here runs after requireAuth + requireAdmin.

const fail = (res, err, what) => {
  console.error(`${what} failed:`, err)
  res.status(500).json({ message: "Something went wrong, please try again" })
}
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
const page = (q) => Math.max(1, Math.min(1000, parseInt(q, 10) || 1))
const PAGE_SIZE = 20

// GET /api/admin/stats
export const stats = async (req, res) => {
  try {
    const [byStatus, revenue, customers, openTickets] = await Promise.all([
      Order.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
      Order.aggregate([
        { $match: { status: { $ne: "Cancelled" } } },
        { $group: { _id: "$paymentStatus", total: { $sum: "$total" } } },
      ]),
      User.countDocuments(),
      Ticket.countDocuments({ status: "Open" }),
    ])
    const count = Object.fromEntries(byStatus.map((s) => [s._id, s.count]))
    const money = Object.fromEntries(revenue.map((r) => [r._id, r.total]))
    res.json({
      orders: {
        Placed: count.Placed || 0,
        Shipped: count.Shipped || 0,
        Delivered: count.Delivered || 0,
        Cancelled: count.Cancelled || 0,
      },
      paid: money.Paid || 0,
      due: money.Pending || 0,
      customers,
      openTickets,
    })
  } catch (err) {
    fail(res, err, "admin stats")
  }
}

// GET /api/admin/orders?status=Placed&q=search&page=1
// q matches the order number's last characters, or the customer's name, email, phone or PIN code
export const listAllOrders = async (req, res) => {
  try {
    const filter = {}
    if (["Placed", "Shipped", "Delivered", "Cancelled"].includes(req.query.status)) filter.status = req.query.status
    const q = typeof req.query.q === "string" ? req.query.q.trim().replace(/^#/, "").slice(0, 60) : ""
    if (q) {
      const re = new RegExp(escapeRegex(q), "i")
      const users = await User.find({ $or: [{ username: re }, { email: re }] }).select("_id").limit(200)
      const or = [{ user: { $in: users.map((u) => u._id) } }, { "address.fullName": re }, { "address.phone": re }, { "address.pincode": re }]
      // the order number shown in the shop is the last 8 characters of the id
      if (/^[0-9a-f]{4,24}$/i.test(q)) {
        or.push({ $expr: { $regexMatch: { input: { $toString: "$_id" }, regex: escapeRegex(q.toLowerCase()) + "$" } } })
      }
      filter.$or = or
    }
    const p = page(req.query.page)
    const [orders, total] = await Promise.all([
      Order.find(filter).sort({ createdAt: -1 }).skip((p - 1) * PAGE_SIZE).limit(PAGE_SIZE).populate("user", "username email"),
      Order.countDocuments(filter),
    ])
    res.json({ orders, total, page: p, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) })
  } catch (err) {
    fail(res, err, "admin list orders")
  }
}

// which status can follow which
const NEXT = {
  Placed: ["Shipped", "Cancelled"],
  Shipped: ["Delivered", "Cancelled"],
  Delivered: [],
  Cancelled: [],
}

// PATCH /api/admin/orders/:orderId  { status?, paymentStatus? }
export const updateOrder = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.orderId)) return res.status(404).json({ message: "Order not found" })
  const { status, paymentStatus } = req.body || {}
  try {
    const order = await Order.findById(req.params.orderId)
    if (!order) return res.status(404).json({ message: "Order not found" })

    if (status !== undefined) {
      if (!NEXT[order.status]?.includes(status)) {
        return res.status(400).json({ message: `A ${order.status.toLowerCase()} order can't be marked ${String(status).toLowerCase()}` })
      }
      order.status = status
      if (status === "Cancelled") {
        order.cancelledAt = new Date()
        if (order.paymentStatus === "Pending") order.paymentStatus = "Cancelled"
      }
      // cash on delivery: the money is collected when it's delivered
      if (status === "Delivered" && order.paymentStatus === "Pending") order.paymentStatus = "Paid"
    }

    if (paymentStatus !== undefined) {
      if (!["Pending", "Paid"].includes(paymentStatus)) return res.status(400).json({ message: "Invalid payment status" })
      if (order.status === "Cancelled") return res.status(400).json({ message: "This order is cancelled" })
      order.paymentStatus = paymentStatus
    }

    await order.save()
    await order.populate("user", "username email")
    res.json({ order })
  } catch (err) {
    fail(res, err, "admin update order")
  }
}

// GET /api/admin/tickets?status=Open&page=1
export const listAllTickets = async (req, res) => {
  try {
    const filter = {}
    if (["Open", "Answered", "Closed"].includes(req.query.status)) filter.status = req.query.status
    const p = page(req.query.page)
    const [tickets, total] = await Promise.all([
      Ticket.find(filter).sort({ createdAt: -1 }).skip((p - 1) * PAGE_SIZE).limit(PAGE_SIZE).populate("user", "username email"),
      Ticket.countDocuments(filter),
    ])
    res.json({ tickets, total, page: p, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) })
  } catch (err) {
    fail(res, err, "admin list tickets")
  }
}

// PATCH /api/admin/tickets/:ticketId  { reply?, status? }
export const updateTicket = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.ticketId)) return res.status(404).json({ message: "Message not found" })
  const reply = typeof req.body?.reply === "string" ? req.body.reply.trim() : undefined
  const status = req.body?.status
  if (reply !== undefined && (reply.length < 2 || reply.length > 2000)) {
    return res.status(400).json({ message: "The reply must be 2 to 2000 characters" })
  }
  if (status !== undefined && !["Open", "Answered", "Closed"].includes(status)) {
    return res.status(400).json({ message: "Invalid status" })
  }
  try {
    const ticket = await Ticket.findById(req.params.ticketId)
    if (!ticket) return res.status(404).json({ message: "Message not found" })
    if (reply !== undefined) {
      ticket.reply = reply
      ticket.repliedAt = new Date()
      ticket.status = "Answered"
    }
    if (status !== undefined) ticket.status = status
    await ticket.save()
    await ticket.populate("user", "username email")
    res.json({ ticket })
  } catch (err) {
    fail(res, err, "admin update ticket")
  }
}

// GET /api/admin/customers?q=search&page=1
export const listCustomers = async (req, res) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 60) : ""
    const filter = q ? { $or: [{ username: new RegExp(escapeRegex(q), "i") }, { email: new RegExp(escapeRegex(q), "i") }] } : {}
    const p = page(req.query.page)
    const [users, total] = await Promise.all([
      User.find(filter).select("username email addresses _id").sort({ _id: -1 }).skip((p - 1) * PAGE_SIZE).limit(PAGE_SIZE),
      User.countDocuments(filter),
    ])
    const totals = await Order.aggregate([
      { $match: { user: { $in: users.map((u) => u._id) }, status: { $ne: "Cancelled" } } },
      { $group: { _id: "$user", orders: { $sum: 1 }, spent: { $sum: "$total" } } },
    ])
    const byUser = Object.fromEntries(totals.map((t) => [String(t._id), t]))
    const customers = users.map((u) => ({
      id: u._id,
      username: u.username,
      email: u.email,
      joinedAt: u._id.getTimestamp(),
      city: (u.addresses.find((a) => a.isDefault) || u.addresses[0])?.city || "",
      orders: byUser[String(u._id)]?.orders || 0,
      spent: byUser[String(u._id)]?.spent || 0,
    }))
    res.json({ customers, total, page: p, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) })
  } catch (err) {
    fail(res, err, "admin list customers")
  }
}

// PATCH /api/admin/orders/:orderId/return  { returnStatus }
export const updateReturn = async (req, res) => {
  const { returnStatus } = req.body || {}
  if (!["approved", "rejected", "returned"].includes(returnStatus)) {
    return res.status(400).json({ message: "Status must be approved, rejected or returned" })
  }
  try {
    const order = mongoose.isValidObjectId(req.params.orderId) &&
      (await Order.findById(req.params.orderId))
    if (!order) return res.status(404).json({ message: "Order not found" })
    if (!order.returnStatus) return res.status(400).json({ message: "No return has been asked for this order" })
    order.returnStatus = returnStatus
    if (returnStatus === "returned") order.paymentStatus = "Cancelled"
    await order.save()
    res.json({ order })
  } catch (err) {
    fail(res, err, "admin update return")
  }
}

// DELETE /api/admin/customers/:userId
// Removes a customer's account, signs them out everywhere, and cleans up their
// reviews, saved addresses and password-reset tickets. Past orders and help
// messages stay as shop records, with the user link left as a dangling id.
export const removeCustomer = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.userId)) {
    return res.status(400).json({ message: "That id isn't valid" })
  }
  try {
    const user = await User.findById(req.params.userId)
    if (!user) return res.status(404).json({ message: "Customer not found" })
    if (String(user._id) === req.userId) {
      return res.status(400).json({ message: "You can't delete your own account from here" })
    }
    if (isAdmin(user)) {
      return res.status(400).json({ message: "Admin accounts can't be deleted from here" })
    }
    await Promise.all([
      Review.deleteMany({ user: user._id }),
      Session.deleteMany({ user: user._id }),
      PasswordReset.deleteMany({ user: user._id }),
    ])
    await user.deleteOne()
    res.json({ message: "Customer deleted" })
  } catch (err) {
    fail(res, err, "admin remove customer")
  }
}
