import { Router } from "express"

import { healthRoutes } from "../modules/health/health.routes.js"
import { usersRoutes } from "../modules/users/users.routes.js"
import {
  adminCategoriesRoutes,
  categoriesRoutes,
} from "../modules/categories/categories.routes.js"
import {
  adminListingsRoutes,
  listingsRoutes,
} from "../modules/listings/listings.routes.js"
import { uploadsRoutes } from "../modules/uploads/uploads.routes.js"
import {
  adminSellerApplicationsRoutes,
  sellerApplicationsRoutes,
} from "../modules/sellerApplications/sellerApplications.routes.js"
import { adminSellersRoutes } from "../modules/sellers/sellers.routes.js"
import {
  notificationsRoutes,
} from "../modules/notifications/notifications.routes.js"
import { adminUsersRoutes } from "../modules/users/adminUsers.routes.js"
import {
  adminOrdersRoutes,
  ordersRoutes,
} from "../modules/orders/orders.routes.js"
import {
  adminPaymentsRoutes,
  paymentsRoutes,
} from "../modules/payments/payments.routes.js"
import {
  adminReviewsRoutes,
  reviewsRoutes,
} from "../modules/reviews/reviews.routes.js"
import { statsRoutes } from "../modules/stats/stats.routes.js"
import { aiRoutes } from "../modules/ai/ai.routes.js"

/**
 * Mounts every feature module under /api/v1.
 * Add each new module's router here as it is built.
 */
const router = Router()

const moduleRoutes: { path: string; route: Router }[] = [
  { path: "/health", route: healthRoutes },
  { path: "/users", route: usersRoutes },
  { path: "/categories", route: categoriesRoutes },
  { path: "/admin/categories", route: adminCategoriesRoutes },
  { path: "/listings", route: listingsRoutes },
  { path: "/admin/listings", route: adminListingsRoutes },
  { path: "/uploads", route: uploadsRoutes },
  { path: "/seller-applications", route: sellerApplicationsRoutes },
  { path: "/admin/seller-applications", route: adminSellerApplicationsRoutes },
  { path: "/admin/sellers", route: adminSellersRoutes },
  { path: "/notifications", route: notificationsRoutes },
  { path: "/admin/users", route: adminUsersRoutes },
  { path: "/orders", route: ordersRoutes },
  { path: "/admin/orders", route: adminOrdersRoutes },
  { path: "/payments", route: paymentsRoutes },
  { path: "/admin/payments", route: adminPaymentsRoutes },
  { path: "/reviews", route: reviewsRoutes },
  { path: "/admin/reviews", route: adminReviewsRoutes },
  { path: "/stats", route: statsRoutes },
  { path: "/ai", route: aiRoutes },
]

for (const { path, route } of moduleRoutes) {
  router.use(path, route)
}

export const apiRoutes = router
