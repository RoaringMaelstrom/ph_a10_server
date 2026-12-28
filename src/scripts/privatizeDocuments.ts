/**
 * One-off: makes ID documents uploaded before documents were private
 * private too, and swaps their saved links for references.
 *
 *   npm run documents:privatize             lists what would change
 *   npm run documents:privatize -- --apply  makes the changes
 *
 * Nothing is deleted and it is safe to run again. Run it after both apps are
 * deployed: older versions can't open a private document.
 */
import { cloudinary } from "../config/cloudinary.js"
import { collection } from "../config/collections.js"
import { closeDb } from "../config/db.js"
import { env } from "../config/env.js"
import {
  DOCUMENT_DELIVERY,
  sellerDocumentFolder,
} from "../modules/sellerApplications/sellerDocuments.js"
import { cloudinaryFolder } from "../utils/cloudinaryUrl.js"

type Resource = { public_id: string; format: string }

const apply = process.argv.includes("--apply")
const root = `${cloudinaryFolder("seller-documents")}/`

async function documents(type: string): Promise<Resource[]> {
  const found: Resource[] = []
  let cursor: string | undefined
  do {
    const page = await cloudinary.api.resources({
      resource_type: "image",
      type,
      prefix: root,
      max_results: 500,
      next_cursor: cursor,
    })
    found.push(...page.resources)
    cursor = page.next_cursor
  } while (cursor)
  return found
}

async function main() {
  const applications = await collection("sellerApplications")
  const [publicFiles, privateFiles, linked] = await Promise.all([
    documents("upload"),
    documents(DOCUMENT_DELIVERY),
    applications
      .find({
        nidOrDocument: {
          $regex: `^https://res\\.cloudinary\\.com/${env.CLOUDINARY_CLOUD_NAME}/.*/${root}`,
        },
      })
      .toArray(),
  ])
  const alreadyPrivate = new Set(privateFiles.map((file) => file.public_id))

  // Where each file goes: its applicant's folder, or, for uploads that were
  // never submitted, the same place.
  const owned = linked.map((application) => {
    const path = new URL(application.nidOrDocument!).pathname
    const from = decodeURIComponent(path.slice(path.indexOf(root))).replace(
      /\.\w+$/,
      ""
    )
    const name = from.slice(from.lastIndexOf("/") + 1)
    return {
      application,
      from,
      to: `${sellerDocumentFolder(application.userId)}/${name}`,
    }
  })

  console.log(
    `${publicFiles.length} public document(s), ${linked.length} application(s) to update`
  )
  if (!apply) {
    console.log("Nothing changed. Run again with --apply to make them private.")
    return
  }

  for (const file of publicFiles) {
    const to =
      owned.find((item) => item.from === file.public_id)?.to ?? file.public_id
    // `invalidate` also clears the copies cached at the public address.
    await cloudinary.uploader.rename(file.public_id, to, {
      resource_type: "image",
      type: "upload",
      to_type: DOCUMENT_DELIVERY,
      invalidate: true,
    })
    alreadyPrivate.add(to)
  }

  let missing = 0
  for (const { application, to } of owned) {
    if (!alreadyPrivate.has(to)) {
      missing++
      console.warn(`Application ${application._id}: file not found, skipped`)
      continue
    }
    const format = /\.(\w+)$/.exec(application.nidOrDocument!)?.[1] ?? "jpg"
    await applications.updateOne(
      { _id: application._id, nidOrDocument: application.nidOrDocument },
      { $set: { nidOrDocument: `${to}.${format}` } }
    )
  }
  console.log(
    `Done: ${publicFiles.length} file(s) made private, ${owned.length - missing} application(s) updated`
  )
}

try {
  await main()
} catch (error) {
  console.error("Could not finish:", error)
  process.exitCode = 1
} finally {
  await closeDb()
}
