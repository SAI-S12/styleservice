// Gives generic brand names to the 13 sample products, so the brand filter has choices.
// These are made-up names, not real brands. Rename or clear them in Admin -> Products.
// Run from the styleservice folder:  node scripts/set-sample-brands.js
import dotenv from "dotenv"
import mongoose from "mongoose"
import Product from "../database/product.js"

dotenv.config()

const brands = {
  // footwear: a casual line and a smart line
  "Men Everyday Sneakers": "Treadlight",
  "Kids Play Sneakers": "Treadlight",
  "Kids Summer Sandals": "Treadlight",
  "Men Strap Sandals": "Treadlight",
  "Men Ankle Boots": "Hearthwood",
  "Kids School Shoes": "Hearthwood",
  // gadgets: one audio brand, one accessories brand
  "Over-Ear Headphones": "Aurox Sound",
  "Wireless Earbuds": "Aurox Sound",
  "Portable Speaker": "Aurox Sound",
  "Classic Round Watch": "North Peak",
  // accessories: in-house line
  "Everyday Backpack": "Shopper Basics",
  "Cotton Cap": "Shopper Basics",
  "Rounded Sunglasses": "Shopper Basics",
}

try {
  await mongoose.connect(process.env.MONGOURI)
  let set = 0
  for (const [name, brand] of Object.entries(brands)) {
    const r = await Product.updateOne({ name }, { brand })
    if (r.matchedCount) set += 1
    else console.log(`skipped: no product called "${name}"`)
  }
  console.log(`Set brand on ${set} products`)
} catch (err) {
  console.error("Couldn't set brands:", err.message)
  process.exitCode = 1
} finally {
  await mongoose.disconnect()
}
