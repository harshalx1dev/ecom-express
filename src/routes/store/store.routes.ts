import { Router } from "express";
import { authenticate } from "../../middlewares/auth";
import { checkoutRateLimit } from "../../middlewares/rate-limit";
import {
  createStoreController,
  deleteStoreController,
  getPublicStoreBySlugController,
  getPublicStoresController,
  getStoreByIdController,
  getStoresController,
  updateStoreController,
} from "../../controllers/store.controller";
import billboardRouter from "./billboard.routes";
import categoryRouter from "./category.routes";
import colorRouter from "./color.routes";
import orderRouter from "./order.routes";
import productRouter from "./product.routes";
import sizeRouter from "./size.routes";
import {
  optionsCheckoutController,
  stripeCheckoutController,
} from "../../controllers/stripe.controller";

const storeRouter = Router({ mergeParams: true });

storeRouter.use(
  "/:storeId",
  billboardRouter,
  categoryRouter,
  colorRouter,
  orderRouter,
  productRouter,
  sizeRouter
);

storeRouter.get("/public/stores", getPublicStoresController);
storeRouter.get("/public/stores/:slug", getPublicStoreBySlugController);

storeRouter
  .route("/stores")
  .get(authenticate, getStoresController)
  .post(authenticate, createStoreController);

storeRouter
  .route("/stores/:storeId")
  .get(authenticate, getStoreByIdController)
  .patch(authenticate, updateStoreController)
  .delete(authenticate, deleteStoreController);

storeRouter
  .route("/:storeId/checkout")
  .post(checkoutRateLimit, stripeCheckoutController)
  .options(optionsCheckoutController);

export default storeRouter;
