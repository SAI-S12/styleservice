// Replaces the drawings on the sample products with real photos from scripts/sample-photos/.
// Run from the styleservice folder:  node scripts/update-sample-photos.js
// Safe to run twice: it only updates products whose photo is still one of the old drawings.
import fs from "fs"
import dotenv from "dotenv"
import mongoose from "mongoose"
import Product from "../database/product.js"
import Image from "../database/image.js"

dotenv.config()

// name on the shop -> photo filename
const map = {
  "Men Everyday Sneakers": "mens-sneakers",
  "Men Ankle Boots": "mens-boots",
  "Men Strap Sandals": "mens-sandals",
  "Kids Play Sneakers": "kids-sneakers",
  "Kids School Shoes": "school-shoes",
  "Kids Summer Sandals": "kids-sandals",
  "Classic Round Watch": "watch",
  "Over-Ear Headphones": "headphones",
  "Wireless Earbuds": "earbuds",
  "Portable Speaker": "speaker",
  "Everyday Backpack": "backpack",
  "Cotton Cap": "cap",
  "Rounded Sunglasses": "sunglasses",
}

try {
  await mongoose.connect(process.env.MONGOURI)
  let swapped = 0
  for (const [name, file] of Object.entries(map)) {
    const product = await Product.findOne({ name })
    if (!product) { console.log(`skipped: no product called "${name}"`); continue }
    const data = fs.readFileSync(new URL(`./sample-photos/${file}.jpg`, import.meta.url))
    const image = await Image.create({ type: "image/jpeg", data })
    const oldUrl = product.image[0]
    product.image = [`/api/images/${image._id}`]
    await product.save()
    // delete the drawing to save space
    const match = /^\/api\/images\/([a-f0-9]{24})$/.exec(oldUrl)
    if (match) await Image.deleteOne({ _id: match[1] })
    swapped += 1
  }
  console.log(`Updated ${swapped} products`)
} catch (err) {
  console.error("Couldn't update photos:", err.message)
  process.exitCode = 1
} finally {
  await mongoose.disconnect()
}
