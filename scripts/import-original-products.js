// One-time move of the shop's 52 built-in products into the database.
// Run from the styleservice folder:  node scripts/import-original-products.js
// Uses MONGOURI from .env. Running it twice doesn't add duplicates:
// it skips products whose name is already in the database.
import fs from "fs"
import dotenv from "dotenv"
import mongoose from "mongoose"
import Product from "../database/product.js"
import Image from "../database/image.js"

dotenv.config()

const products = JSON.parse(fs.readFileSync(new URL("./original-products.json", import.meta.url), "utf8"))

try {
  await mongoose.connect(process.env.MONGOURI)
  let added = 0
  let skipped = 0
  for (const p of products) {
    // dedup by the old id we tag each imported product with
    if (await Product.exists({ oldId: p._id })) { skipped += 1; continue }
    // one or more photos: upload each and keep their URLs
    const urls = []
    let missing = false
    for (const name of p.images) {
      const file = new URL(`./original-photos/${name}.jpg`, import.meta.url)
      if (!fs.existsSync(file)) { missing = true; break }
      const image = await Image.create({ type: "image/jpeg", data: fs.readFileSync(file) })
      urls.push(`/api/images/${image._id}`)
    }
    if (missing || urls.length === 0) {
      console.warn(`skipped ${p.name}: photo missing`)
      continue
    }
    await Product.create({
      oldId: p._id,
      name: p.name,
      description: p.description,
      price: p.price,
      category: p.category,
      subCategory: p.subCategory,
      sizes: p.sizes,
      image: urls,
      bestseller: p.bestseller || false,
    })
    added += 1
  }
  console.log(`Added ${added} products, skipped ${skipped} already in the database`)
} catch (err) {
  console.error("Couldn't import products:", err.message)
  process.exitCode = 1
} finally {
  await mongoose.disconnect()
}
