import { Router } from "express";
import { loginRouteController, registerRouteController, sessionRouteController } from "../controllers/auth.controller";
import { authenticate } from "../middlewares/auth";

const authRouter = Router();

authRouter.get('/session', authenticate, sessionRouteController);

authRouter.post('/register', registerRouteController);

authRouter.post('/login', loginRouteController);

export default authRouter;