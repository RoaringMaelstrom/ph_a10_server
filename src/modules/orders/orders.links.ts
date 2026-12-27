import type { ObjectId } from "mongodb"

import { collection } from "../../config/collections.js"

/** Dashboard paths used in notifications. */

export function saleLink(orderId: ObjectId): string {
  return `/dashboard/seller/sales/${orderId.toHexString()}`
}

export const SALES_LINK = "/dashboard/seller/sales"

/** Sellers find what they bought under "purchases", buyers under "orders". */
export async function purchaseLink(
  buyerId: ObjectId,
  orderId: ObjectId
): Promise<string> {
  const buyer = await (
    await collection("users")
  ).findOne({ _id: buyerId }, { projection: { role: 1 } })
  const base =
    buyer?.role === "seller"
      ? "/dashboard/seller/purchases"
      : "/dashboard/user/orders"
  return `${base}/${orderId.toHexString()}`
}
