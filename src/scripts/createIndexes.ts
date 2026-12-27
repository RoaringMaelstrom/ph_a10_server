import { closeDb } from "../config/db.js"
import { createIndexes } from "./indexes.js"

try {
  await createIndexes()
  console.log("Indexes are up to date")
} finally {
  await closeDb()
}
