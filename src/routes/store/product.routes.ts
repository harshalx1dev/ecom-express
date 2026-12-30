import { RequestHandler, Router } from "express";
import { createProductController, deleteProductController, getProductController, getProductsController, getProductsCountController, updateProductController } from "../../controllers/product.controller";
import { authenticate } from "../../middlewares/auth";

const productRouter = Router({ mergeParams: true });

// Archived products are the owner's business only: asking for them needs a session
const authenticateForArchived: RequestHandler = (req, res, next) =>
  req.query.includeArchived === 'true' ? authenticate(req, res, next) : next();

productRouter.get('/products', authenticateForArchived, getProductsController);
productRouter.get('/products/count', getProductsCountController);
productRouter.get('/products/:productId', getProductController);
productRouter.post('/products', authenticate, createProductController);
productRouter.patch('/products/:productId', authenticate, updateProductController);
productRouter.delete('/products/:productId', authenticate, deleteProductController);

export default productRouter;