import express from "express"
import mongoose from "mongoose"
import dotenv from "dotenv"
import cors from "cors"
import helmet from "helmet"
import cookieParser from "cookie-parser"
import router from "./router/Routerr.js"


dotenv.config();

// refuse to start without a strong secret: a missing or short one would let anyone forge tokens
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.error("JWT_SECRET is missing or shorter than 32 characters. Set it in .env (see .env.example).")
  process.exit(1)
}

const app=express();
// behind a host like Render or Railway, so rate limits see the visitor's address, not the proxy's
app.set("trust proxy", 1)
app.use(helmet())

// only the shop's own address may call this API with cookies. CLIENT_URL can list several,
// separated by commas, e.g. "https://shopperservice.netlify.app,http://localhost:5173"
const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:5173")
  .split(",")
  .map((o) => o.trim().replace(/\/$/, ""))
  .filter(Boolean)
app.use(cors({
  origin: (origin, done) => done(null, !origin || allowedOrigins.includes(origin)),
  credentials: true,
}))

// small requests only, except photo uploads, which have their own limit in the router
const smallJson = express.json({ limit: "10kb" })
const bigUploads = new Set(["/api/admin/images", "/api/profile-photo"])
app.use((req, res, next) => (bigUploads.has(req.path) ? next() : smallJson(req, res, next)))
app.use(cookieParser())
const port=process.env.PORT || 5050


mongoose.connect(process.env.MONGOURI)
.then(()=>{
    console.log("DATABSE CONNECTED ");
})
.catch((err)=>{
    console.log("DATABASE NOT CONNECTED:", err.message);
})

app.get('/', (req, res) => {
  res.send('🚀 Backend is running!');
});

app.use("/api",router)

// any other error: log it here, send the visitor a plain message (no internal details)
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") return res.status(400).json({ message: "Invalid request" })
  if (err.type === "entity.too.large") return res.status(413).json({ message: "Request is too large" })
  console.error(err)
  res.status(500).json({ message: "Something went wrong, please try again" })
})


app.listen(port,()=>{
    console.log(`connected on port:${port}`);
})
