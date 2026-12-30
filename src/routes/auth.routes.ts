import { Router } from "express";
import { loginRouteController, registerRouteController, sessionRouteController } from "../controllers/auth.controller";
import { authenticate } from "../middlewares/auth";
import { loginRateLimit, registerRateLimit } from "../middlewares/rate-limit";

const authRouter = Router();

authRouter.get('/session', authenticate, sessionRouteController);

authRouter.post('/register', registerRateLimit, registerRouteController);

authRouter.post('/login', loginRateLimit, loginRouteController);

export default authRouter;