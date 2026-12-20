import { Router } from "express";
import { getOrderLookupController, getOrdersController, getOrdersCountController } from "../../controllers/order.controller";
import { authenticate } from "../../middlewares/auth";

const orderRouter = Router({ mergeParams: true });

orderRouter.get('/orders', authenticate, getOrdersController);
orderRouter.get('/orders/count', authenticate, getOrdersCountController);
orderRouter.get('/orders/:orderId', getOrderLookupController);

export default orderRouter;
