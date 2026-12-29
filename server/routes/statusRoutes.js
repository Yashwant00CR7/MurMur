// server/routes/statusRoutes.js
import { Router } from "express";
import protect from "../middleware/auth.js";
import { route } from "../utils/route.js";
import * as status from "../controllers/statusController.js";

const router = Router();
router.use(protect);

router.get("/",            route(status.listStatus));
router.post("/",           route(status.postStatus));
router.post("/:id/view",   route(status.viewStatus));
router.get("/:id/viewers", route(status.statusViewers));
router.delete("/:id",      route(status.deleteStatus));

export default router;
