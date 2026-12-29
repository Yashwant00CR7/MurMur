// server/routes/groupRoutes.js
import { Router } from "express";
import protect from "../middleware/auth.js";
import { route } from "../utils/route.js";
import * as groups from "../controllers/groupController.js";

const router = Router();
router.use(protect);

router.post("/",                               route(groups.createGroup));
router.get("/channels",                        route(groups.findChannels));
router.get("/invite/:code",                    route(groups.readInvite));
router.post("/invite/:code",                   route(groups.joinByInvite));
router.patch("/:id",                           route(groups.updateGroup));
router.post("/:id/invite",                     route(groups.resetInvite));
router.post("/:id/members",                    route(groups.addMembers));
router.patch("/:id/members/:userId",           route(groups.setRole));
router.delete("/:id/members/:userId",          route(groups.removeMember));
router.post("/:id/requests/:userId",           route(groups.answerRequest));
router.get("/:id/groups",                      route(groups.communityGroups));
router.post("/:id/groups",                     route(groups.linkGroup));
router.post("/:id/groups/:groupId/join",       route(groups.joinCommunityGroup));

export default router;
