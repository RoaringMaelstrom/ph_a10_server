import { MongoClient, type Db } from "mongodb"

import { env } from "./env.js"

/**
 * One MongoClient per process. On Vercel, a warm function instance reuses
 * the cached client across requests, so cold starts don't open a new pool
 * every time. The promise is cached (not the client) so concurrent first
 * requests share a single connection attempt.
 */
type MongoCache = {
  client: MongoClient | null
  promise: Promise<MongoClient> | null
}

const globalForMongo = globalThis as typeof globalThis & {
  __bechedawMongo?: MongoCache
}

const cache: MongoCache = (globalForMongo.__bechedawMongo ??= {
  client: null,
  promise: null,
})

export async function getClient(): Promise<MongoClient> {
  if (cache.client) return cache.client

  if (!cache.promise) {
    const client = new MongoClient(env.MONGODB_URI, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 8000,
      appName: "bechedaw-server",
    })
    cache.promise = client
      .connect()
      .then((connected) => {
        cache.client = connected
        return connected
      })
      .catch((error: unknown) => {
        // Allow the next request to retry instead of caching the failure.
        cache.promise = null
        throw error
      })
  }

  return cache.promise
}

export async function getDb(): Promise<Db> {
  const client = await getClient()
  return client.db(env.DB_NAME)
}

/** Returns true when the database answers a ping. Never throws. */
export async function pingDb(): Promise<boolean> {
  try {
    const db = await getDb()
    await db.command({ ping: 1 })
    return true
  } catch {
    return false
  }
}

export async function closeDb(): Promise<void> {
  if (cache.client) {
    await cache.client.close()
  }
  cache.client = null
  cache.promise = null
}
