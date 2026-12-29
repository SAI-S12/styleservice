import { listProducts, getImage, uploadImage, createProduct, updateProduct, removeProduct } from "../controller/products.js"
import { listReviews, saveReview, deleteOwnReview, listAllReviews, deleteAnyReview } from "../controller/reviews.js"
import { checkCoupon, listPublicCoupons, listCoupons, createCoupon, updateCoupon, removeCoupon } from "../controller/coupons.js"
import express from "express"
import { rateLimit } from "express-rate-limit"
import { register, login, refresh, logout, me, deleteUser, updateUser } from "../controller/controller.js";
import { requestReset, resetPassword } from "../controller/passwordReset.js";
import { requireAuth } from "../middleware/auth.js";
import { requireAdmin } from "../middleware/admin.js";
import { stats, listAllOrders, updateOrder, updateReturn, listAllTickets, updateTicket, listCustomers, removeCustomer } from "../controller/admin.js";
import {
  listAddresses, addAddress, updateAddress, setDefaultAddress, deleteAddress,
  getCart, saveCart, placeOrder, listOrders, cancelOrder, requestReturn, createTicket, listTickets,
  updatePhoto, removePhoto,
} from "../controller/account.js";

const router=express.Router()

// slows down password guessing: 10 tries per 15 minutes from one address
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Too many attempts, please wait 15 minutes and try again" },
})

// @route   POST /api/register   { name, email, password }
// @access  Public
router.post('/register', authLimiter, register)
router.post('/forgot-password', authLimiter, requestReset)
router.post('/reset-password', authLimiter, resetPassword);

// @route   POST /api/login      { email, password }
// @access  Public
router.post('/login', authLimiter, login);

// @route   POST /api/refresh    new access token from the refresh cookie
// @route   POST /api/logout     ends this device's session
router.post('/refresh', refresh);
router.post('/logout', logout);

// @access  Signed in (Authorization: Bearer <accessToken>), own account only
router.get('/me', requireAuth, me)
router.put('/profile-photo', requireAuth, express.json({ limit: "1.5mb" }), updatePhoto)
router.delete('/profile-photo', requireAuth, removePhoto);
router.put('/update/:id', requireAuth, updateUser);
router.delete("/delete/:id", requireAuth, deleteUser);

// @access  Signed in: the account pages (addresses, orders, payments, help)
router.get('/addresses', requireAuth, listAddresses);
router.post('/addresses', requireAuth, addAddress);
router.put('/addresses/:addressId', requireAuth, updateAddress);
router.patch('/addresses/:addressId/default', requireAuth, setDefaultAddress);
router.delete('/addresses/:addressId', requireAuth, deleteAddress);

router.get('/cart', requireAuth, getCart);
router.put('/cart', requireAuth, saveCart);

router.get('/orders', requireAuth, listOrders);
router.post('/orders', requireAuth, placeOrder);
router.post('/orders/:orderId/cancel', requireAuth, cancelOrder);
router.post('/orders/:orderId/return', requireAuth, requestReturn);

router.get('/support', requireAuth, listTickets);
router.post('/support', requireAuth, createTicket);


// @access  Admins only (emails in ADMIN_EMAILS)
const admin = [requireAuth, requireAdmin];

router.get('/products', listProducts);
router.get('/products/:productId/reviews', listReviews);
router.post('/products/:productId/reviews', requireAuth, saveReview);
router.get('/coupons', listPublicCoupons);
router.post('/coupons/check', checkCoupon);
router.get('/admin/coupons', admin, listCoupons);
router.post('/admin/coupons', admin, createCoupon);
router.put('/admin/coupons/:couponId', admin, updateCoupon);
router.delete('/admin/coupons/:couponId', admin, removeCoupon);
router.delete('/products/:productId/reviews/mine', requireAuth, deleteOwnReview);
router.get('/admin/reviews', admin, listAllReviews);
router.delete('/admin/reviews/:reviewId', admin, deleteAnyReview);
router.get('/images/:id', getImage);
// photos are bigger than other requests; the large limit applies only after the admin check
router.post('/admin/images', admin, express.json({ limit: "800kb" }), uploadImage);
router.post('/admin/products', admin, createProduct);
router.put('/admin/products/:productId', admin, updateProduct);
router.delete('/admin/products/:productId', admin, removeProduct);
router.get('/admin/stats', admin, stats);
router.get('/admin/orders', admin, listAllOrders);
router.patch('/admin/orders/:orderId', admin, updateOrder);
router.patch('/admin/orders/:orderId/return', admin, updateReturn);
router.get('/admin/tickets', admin, listAllTickets);
router.patch('/admin/tickets/:ticketId', admin, updateTicket);
router.get('/admin/customers', admin, listCustomers);
router.delete('/admin/customers/:userId', admin, removeCustomer);


export default router
