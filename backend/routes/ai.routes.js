import { Router } from "express";
import * as aiController from "../controllers/ai.controller.js";
import * as authMiddleware from "../middleware/auth.middleware.js";

const router = Router();

/**
 * Authenticated: this route spends your Gemini quota, and without the guard it
 * was an open proxy that anyone on the internet could call with your API key.
 */
router.get('/get-result', authMiddleware.authUser, aiController.getResult);

export default router;
