// Adds sample footwear, gadgets and accessories to the shop's database.
// Run from the styleservice folder:  node scripts/add-sample-products.js
// Uses MONGOURI from .env. Running it twice doesn't add duplicates.
// The pictures are simple drawings: replace them with real photos in Admin -> Products.
import fs from "fs"
import dotenv from "dotenv"
import mongoose from "mongoose"
import Product from "../database/product.js"
import Image from "../database/image.js"

dotenv.config()

const adult = ["UK 6", "UK 7", "UK 8", "UK 9", "UK 10"]
const kids = ["UK 10K", "UK 11K", "UK 12K", "UK 13K", "UK 1"]
const one = ["Free size"]

// [picture, name, price, category, group, type, sizes, description]
const samples = [
  ["mens-sneakers", "Men Everyday Sneakers", 160, "Men", "Footwear", "Sneakers", adult, "Lace-up sneakers for daily wear."],
  ["mens-boots", "Men Ankle Boots", 210, "Men", "Footwear", "Boots", adult, "Ankle-high boots with a sturdy sole."],
  ["mens-sandals", "Men Strap Sandals", 110, "Men", "Footwear", "Sandals", adult, "Open sandals with two straps."],
  ["kids-sneakers", "Kids Play Sneakers", 120, "Kids", "Footwear", "Sneakers", kids, "Bright sneakers for play."],
  ["school-shoes", "Kids School Shoes", 130, "Kids", "Footwear", "Formal shoes", kids, "Plain black shoes for school."],
  ["kids-sandals", "Kids Summer Sandals", 100, "Kids", "Footwear", "Sandals", kids, "Light sandals for warm days."],
  ["watch", "Classic Round Watch", 180, "Unisex", "Gadgets", "Watches", one, "Round dial watch with a dark strap."],
  ["headphones", "Over-Ear Headphones", 190, "Unisex", "Gadgets", "Headphones", one, "Padded over-ear headphones."],
  ["earbuds", "Wireless Earbuds", 150, "Unisex", "Gadgets", "Earbuds", one, "Earbuds with a charging case."],
  ["speaker", "Portable Speaker", 140, "Unisex", "Gadgets", "Speakers", one, "Small speaker you can carry."],
  ["backpack", "Everyday Backpack", 130, "Unisex", "Accessories", "Bags", one, "Backpack with a front pocket."],
  ["cap", "Cotton Cap", 100, "Unisex", "Accessories", "Caps", one, "Adjustable cap."],
  ["sunglasses", "Rounded Sunglasses", 110, "Unisex", "Accessories", "Sunglasses", one, "Sunglasses with a dark frame."],
]

try {
  await mongoose.connect(process.env.MONGOURI)
  let added = 0
  for (const [file, name, price, category, subCategory, type, sizes, description] of samples) {
    if (await Product.exists({ name })) continue
    const data = fs.readFileSync(new URL(`./sample-products/${file}.jpg`, import.meta.url))
    const image = await Image.create({ type: "image/jpeg", data })
    await Product.create({ name, description, price, category, subCategory, type, sizes, image: [`/api/images/${image._id}`] })
    added += 1
  }
  console.log(`Added ${added} products (${samples.length - added} were already there)`)
} catch (err) {
  console.error("Couldn't add products:", err.message)
  process.exitCode = 1
} finally {
  await mongoose.disconnect()
}
