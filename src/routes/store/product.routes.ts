import { Router } from "express";
import { createProductController, deleteProductController, getProductController, getProductsController, getProductsCountController, updateProductController } from "../../controllers/product.controller";
import { authenticate } from "../../middlewares/auth";

const productRouter = Router({ mergeParams: true });

productRouter.get('/products', getProductsController);
productRouter.get('/products/count', getProductsCountController);
productRouter.get('/products/:productId', getProductController);
productRouter.post('/products', authenticate, createProductController);
productRouter.patch('/products/:productId', authenticate, updateProductController);
productRouter.delete('/products/:productId', authenticate, deleteProductController);

export default productRouter;