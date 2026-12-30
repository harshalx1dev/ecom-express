import { Router } from "express";
import { signUploadController } from "../controllers/cloudinary.controller";
import { authenticate } from "../middlewares/auth";

const cloudinaryRouter = Router();

cloudinaryRouter.post('/sign', authenticate, signUploadController);

export default cloudinaryRouter;
