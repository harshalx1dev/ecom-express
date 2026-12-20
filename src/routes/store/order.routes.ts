import { Router } from "express";
import { getOrdersController, getOrdersCountController } from "../../controllers/order.controller";
import { authenticate } from "../../middlewares/auth";

const orderRouter = Router({ mergeParams: true });

orderRouter.get('/orders', authenticate, getOrdersController);
orderRouter.get('/orders/count', authenticate, getOrdersCountController);

export default orderRouter;