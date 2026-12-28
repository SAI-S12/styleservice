import crypto from "crypto";
import jwt from "jsonwebtoken";
import Session from "../database/session.js";

// Short-lived access token: sent with each request in the Authorization header,
// kept only in the browser's memory (never in localStorage)
export const ACCESS_TOKEN_TTL = "15m";
// Long-lived refresh token: lives in an httpOnly cookie that page scripts can't read
const REFRESH_TOKEN_DAYS = 30;
export const REFRESH_COOKIE = "refresh_token";

const sha256 = (value) => crypto.createHash("sha256").update(value).digest("hex");

export const signAccessToken = (user) =>
  jwt.sign({ sub: user._id.toString() }, process.env.JWT_SECRET, {
    expiresIn: ACCESS_TOKEN_TTL,
    algorithm: "HS256",
  });

export const verifyAccessToken = (token) =>
  jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });

// Cookie settings. COOKIE_SAMESITE=none is only needed when the shop and this API sit on
// different sites (e.g. netlify.app and onrender.com) without a proxy.
const cookieOptions = () => {
  const sameSite = (process.env.COOKIE_SAMESITE || "lax").toLowerCase();
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" || sameSite === "none",
    sameSite,
    path: "/api", // sent only to this API, never to other pages
    maxAge: REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000,
  };
};

// Creates a session row and sets its refresh token as a cookie
export const startSession = async (res, user, req, family = crypto.randomUUID()) => {
  const refreshToken = crypto.randomBytes(48).toString("base64url");
  await Session.create({
    user: user._id,
    tokenHash: sha256(refreshToken),
    family,
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000),
    userAgent: req.get("user-agent")?.slice(0, 200),
  });
  res.cookie(REFRESH_COOKIE, refreshToken, cookieOptions());
};

export const clearRefreshCookie = (res) => {
  const { maxAge, ...options } = cookieOptions();
  res.clearCookie(REFRESH_COOKIE, options);
};

export const findSession = (refreshToken) => Session.findOne({ tokenHash: sha256(refreshToken) });

export const revokeFamily = (family) =>
  Session.updateMany({ family, revokedAt: null }, { revokedAt: new Date() });

export const revokeAllForUser = (userId) =>
  Session.updateMany({ user: userId, revokedAt: null }, { revokedAt: new Date() });
