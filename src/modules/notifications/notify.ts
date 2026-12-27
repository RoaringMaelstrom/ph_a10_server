import { ObjectId } from "mongodb"

import { collection } from "../../config/collections.js"

type NewNotification = {
  type: string
  title: string
  message: string
  /** An in-app path starting with "/", or null. */
  link?: string | null
}

const cut = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text

/**
 * Tells a user something happened. A failure is logged and swallowed: the
 * change it reports has already been saved.
 */
export async function notify(
  userId: ObjectId,
  { type, title, message, link = null }: NewNotification
): Promise<void> {
  try {
    await (
      await collection("notifications")
    ).insertOne({
      _id: new ObjectId(),
      userId,
      type,
      title: cut(title, 80),
      message: cut(message, 300),
      link,
      isRead: false,
      createdAt: new Date(),
    })
  } catch (error) {
    console.error(`[notify] could not save "${type}":`, error)
  }
}
