// server/routes/extrasRoutes.js
import { Router } from "express";
import protect from "../middleware/auth.js";
import { route } from "../utils/route.js";
import * as extras from "../controllers/extrasController.js";

const router = Router();
router.use(protect);

router.get("/scheduled",         route(extras.listScheduled));
router.post("/scheduled",        route(extras.schedule));
router.patch("/scheduled/:id",   route(extras.reschedule));
router.delete("/scheduled/:id",  route(extras.unschedule));
router.post("/open/:messageId",  route(extras.openOnce));
router.get("/info/:messageId",   route(extras.messageInfo));
router.post("/self",             route(extras.selfChat));
router.get("/blocked",           route(extras.listBlocked));
router.put("/blocked/:userId",   route(extras.setBlocked));
router.post("/report",           route(extras.report));
router.get("/prefs",             route(extras.readPrefs));
router.put("/prefs",             route(extras.writePrefs));
router.post("/call-links",       route(extras.makeCallLink));
router.get("/call-links/:code",  route(extras.readCallLink));

export default router;
