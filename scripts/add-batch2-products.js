// Adds a second batch of 24 products with real photos. Safe to run twice.
// Run from the styleservice folder:  node scripts/add-batch2-products.js
import fs from "fs"
import dotenv from "dotenv"
import mongoose from "mongoose"
import Product from "../database/product.js"
import Image from "../database/image.js"

dotenv.config()

const items = JSON.parse(fs.readFileSync(new URL("./batch2-products.json", import.meta.url), "utf8"))

try {
  await mongoose.connect(process.env.MONGOURI)
  let added = 0, skipped = 0
  for (const p of items) {
    if (await Product.exists({ name: p.name })) { skipped += 1; continue }
    const file = new URL(`./batch2-photos/${p.key}.jpg`, import.meta.url)
    if (!fs.existsSync(file)) { console.warn(`skipped ${p.key}: photo missing`); continue }
    const image = await Image.create({ type: "image/jpeg", data: fs.readFileSync(file) })
    await Product.create({
      name: p.name,
      description: p.description,
      price: p.price,
      category: p.category,
      subCategory: p.subCategory,
      type: p.type || "",
      brand: p.brand || "",
      sizes: p.sizes,
      image: [`/api/images/${image._id}`],
      bestseller: false,
    })
    added += 1
  }
  console.log(`Added ${added} products, skipped ${skipped} already in the database`)
} catch (err) {
  console.error("Couldn't add products:", err.message)
  process.exitCode = 1
} finally {
  await mongoose.disconnect()
}
