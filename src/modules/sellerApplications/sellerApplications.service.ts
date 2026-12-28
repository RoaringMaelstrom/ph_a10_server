import { MongoServerError, ObjectId } from "mongodb"

import {
  collection,
  type SellerApplicationDoc,
  type UserDoc,
} from "../../config/collections.js"
import { ApiError } from "../../utils/ApiError.js"
import { notify } from "../notifications/notify.js"
import { documentLink, isOwnDocument } from "./sellerDocuments.js"
import type {
  ApplicationInput,
  ApplicationReview,
} from "./sellerApplications.validation.js"

const IN_REVIEW = "Your application is already in review"

export function toApplication(doc: SellerApplicationDoc) {
  const { userId: _userId, reviewedBy: _reviewedBy, ...rest } = doc
  return rest
}

async function latestFor(userId: ObjectId) {
  return (await collection("sellerApplications")).findOne(
    { userId },
    { sort: { createdAt: -1, _id: -1 } }
  )
}

export async function getMine(user: UserDoc) {
  const latest = await latestFor(user._id)
  return latest ? toApplication(latest) : null
}

/** A short-lived link to the ID document, for the applicant and admins. */
export async function getDocumentLink(viewer: UserDoc, id: ObjectId) {
  const application = await (
    await collection("sellerApplications")
  ).findOne({ _id: id })
  const allowed =
    viewer.role === "admin" || application?.userId.equals(viewer._id)
  if (!application?.nidOrDocument || !allowed) {
    throw ApiError.notFound("Document not found")
  }
  return { url: documentLink(application.nidOrDocument) }
}

export async function submit(user: UserDoc, input: ApplicationInput) {
  if (!isOwnDocument(input.nidOrDocument, user._id)) {
    throw ApiError.badRequest("Validation failed", [
      { path: "nidOrDocument", message: "Upload the document again" },
    ])
  }
  if (user.role === "seller" && user.sellerStatus === "approved") {
    throw ApiError.conflict("You’re already an approved seller")
  }
  const applications = await collection("sellerApplications")
  const latest = await latestFor(user._id)
  if (latest?.status === "approved") {
    throw ApiError.conflict("Your application was already approved")
  }
  if (latest?.status === "pending" && latest.submittedAt) {
    throw ApiError.conflict(IN_REVIEW)
  }

  const now = new Date()
  let saved: SellerApplicationDoc | null
  if (latest?.status === "pending") {
    // The draft a Sell sign-up created: fill it in.
    saved = await applications.findOneAndUpdate(
      { _id: latest._id, status: "pending", submittedAt: null },
      { $set: { ...input, submittedAt: now, updatedAt: now } },
      { returnDocument: "after" }
    )
    if (!saved) throw ApiError.conflict(IN_REVIEW)
  } else {
    saved = {
      _id: new ObjectId(),
      userId: user._id,
      ...input,
      status: "pending",
      reviewedBy: null,
      reviewedAt: null,
      rejectionReason: null,
      source: "application",
      submittedAt: now,
      createdAt: now,
      updatedAt: now,
    }
    try {
      await applications.insertOne(saved)
    } catch (error) {
      // One pending application per user (unique index): a double submit.
      if (error instanceof MongoServerError && error.code === 11000) {
        throw ApiError.conflict(IN_REVIEW)
      }
      throw error
    }
  }

  await (
    await collection("users")
  ).updateOne(
    { _id: user._id },
    {
      $set: {
        phone: input.phone,
        businessName: input.businessName,
        businessDescription: input.businessDescription,
        ...(user.role === "seller" ? { sellerStatus: "pending" as const } : {}),
        updatedAt: now,
      },
    }
  )
  return toApplication(saved)
}

export async function review(
  admin: UserDoc,
  id: ObjectId,
  input: ApplicationReview
) {
  const applications = await collection("sellerApplications")
  const now = new Date()
  const approved = input.status === "approved"

  const saved = await applications.findOneAndUpdate(
    { _id: id, status: "pending", submittedAt: { $ne: null } },
    {
      $set: {
        status: input.status,
        rejectionReason: approved ? null : input.rejectionReason,
        reviewedBy: admin._id,
        reviewedAt: now,
        updatedAt: now,
      },
    },
    { returnDocument: "after" }
  )
  if (!saved) {
    const exists = await applications.findOne({ _id: id })
    throw exists
      ? ApiError.conflict("This application was already reviewed")
      : ApiError.notFound("Application not found")
  }

  const users = await collection("users")
  if (approved) {
    await users.updateOne(
      { _id: saved.userId },
      {
        $set: {
          role: "seller",
          sellerStatus: "approved",
          isSuspended: false,
          suspendReason: null,
          businessName: saved.businessName,
          businessDescription: saved.businessDescription,
          phone: saved.phone,
          updatedAt: now,
        },
      }
    )
    await notify(saved.userId, {
      type: "seller_application_approved",
      title: "You’re approved to sell",
      message: "Your seller application was approved. Create your first listing.",
      link: "/dashboard/seller",
    })
  } else {
    // A buyer who applied stays a buyer; a Sell sign-up is marked rejected.
    await users.updateOne(
      { _id: saved.userId, role: "seller" },
      { $set: { sellerStatus: "rejected", updatedAt: now } }
    )
    await notify(saved.userId, {
      type: "seller_application_rejected",
      title: "Your seller application wasn’t approved",
      message: input.rejectionReason,
      link: "/dashboard/become-seller",
    })
  }
  return toApplication(saved)
}
