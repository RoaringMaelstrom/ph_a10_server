import { Router } from "express"

import { healthRoutes } from "../modules/health/health.routes.js"
import { usersRoutes } from "../modules/users/users.routes.js"

/**
 * Mounts every feature module under /api/v1.
 * Add each new module's router here as it is built.
 */
const router = Router()

const moduleRoutes: { path: string; route: Router }[] = [
  { path: "/health", route: healthRoutes },
  { path: "/users", route: usersRoutes },
]

for (const { path, route } of moduleRoutes) {
  router.use(path, route)
}

export const apiRoutes = router
