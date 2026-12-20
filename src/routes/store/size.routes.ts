import { Router } from "express";
import { createSizeController, deleteSizeController, getSizeController, getSizesController, updateSizeController } from "../../controllers/size.controller";
import { authenticate } from "../../middlewares/auth";

const sizeRouter = Router({ mergeParams: true });

sizeRouter.get('/sizes', getSizesController);
sizeRouter.get('/sizes/:sizeId', getSizeController);
sizeRouter.post('/sizes', authenticate, createSizeController);
sizeRouter.patch('/sizes/:sizeId', authenticate, updateSizeController);
sizeRouter.delete('/sizes/:sizeId', authenticate, deleteSizeController);

export default sizeRouter;