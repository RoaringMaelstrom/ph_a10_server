/**
 * Local / long-running entry point: `npm run dev` or `npm start`.
 */
import app from "./app.js"
import { closeDb, pingDb } from "./config/db.js"
import { env } from "./config/env.js"

const server = app.listen(env.PORT, async () => {
  console.log(`Bechedaw API listening on http://localhost:${env.PORT}`)
  const dbUp = await pingDb()
  console.log(
    dbUp
      ? `MongoDB connected (db: ${env.DB_NAME})`
      : "MongoDB is unreachable: check MONGODB_URI and Atlas network access"
  )
})

async function shutdown(signal: string) {
  console.log(`${signal} received, shutting down...`)
  server.close(async () => {
    await closeDb()
    process.exit(0)
  })
  // Force-exit if connections hang.
  setTimeout(() => process.exit(1), 10_000).unref()
}

process.on("SIGINT", () => void shutdown("SIGINT"))
process.on("SIGTERM", () => void shutdown("SIGTERM"))
