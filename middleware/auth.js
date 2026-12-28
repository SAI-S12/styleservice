import { verifyAccessToken } from "../controller/tokens.js";

// Lets a request through only with a valid access token: "Authorization: Bearer <token>".
// The signed-in user's id is then available as req.userId.
export const requireAuth = (req, res, next) => {
  const header = req.get("authorization") || "";
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ message: "Please sign in" });
  }
  try {
    req.userId = verifyAccessToken(token).sub;
    next();
  } catch {
    // expired or tampered with: the front end then asks /api/refresh for a new one
    return res.status(401).json({ message: "Session expired, please sign in again" });
  }
};
