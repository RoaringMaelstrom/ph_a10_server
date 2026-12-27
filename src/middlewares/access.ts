import { loadUser } from "./loadUser.js"
import { requireApprovedSeller } from "./requireApprovedSeller.js"
import { requireRole } from "./requireRole.js"
import { verifyJWT } from "./verifyJWT.js"

/** The middleware chain for each access level. */
export const authenticated = [verifyJWT, loadUser]
/** Buying is open to buyers and sellers (any seller status), not admins. */
export const buyerOnly = [...authenticated, requireRole("user", "seller")]
export const sellerOnly = [
  ...authenticated,
  requireRole("seller"),
  requireApprovedSeller,
]
export const adminOnly = [...authenticated, requireRole("admin")]
