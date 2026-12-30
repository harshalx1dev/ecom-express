import { NextFunction, Request, Response } from "express";
import db from "../libs/prisma-client";
import { getUserIdFromToken } from "../libs/utils";
import { checkFlags, checkImages, checkPrice, checkText, LIMIT } from "../libs/validate";

// Category, color and size ids sent by a client must belong to the store being edited.
async function refsBelongToStore(
  storeId: string,
  refs: { categoryId?: string; colorId?: string; sizeId?: string }
) {
  const counts = await Promise.all([
    refs.categoryId ? db.category.count({ where: { id: refs.categoryId, storeId } }) : 1,
    refs.colorId ? db.color.count({ where: { id: refs.colorId, storeId } }) : 1,
    refs.sizeId ? db.size.count({ where: { id: refs.sizeId, storeId } }) : 1,
  ]);
  return counts.every((count) => count > 0);
}

interface VariantInput { sizeId: string; colorId: string; stock: number }

// Types and ranges of the product fields that were sent. Runs before any id reaches a query.
function checkProduct(body: Record<string, unknown>) {
  return (
    checkText({ Name: [body.name, LIMIT.name], Category: [body.categoryId, LIMIT.id], Color: [body.colorId, LIMIT.id], Size: [body.sizeId, LIMIT.id] }) ??
    checkPrice(body.price) ??
    checkImages(body.images) ??
    checkFlags({ isFeatured: body.isFeatured, isArchived: body.isArchived })
  );
}

// Validates the variants a client sent: unique size x color pairs of this store, whole non-negative stock.
async function parseVariants(storeId: string, input: unknown): Promise<{ error: string } | { variants: VariantInput[] }> {
  if (!Array.isArray(input)) return { error: 'Variants must be a list' };
  if (input.length > 100) return { error: 'Too many variants' };

  const seen = new Set<string>();
  const variants: VariantInput[] = [];

  for (const item of input) {
    const sizeId = typeof item?.sizeId === 'string' && item.sizeId.length <= LIMIT.id ? item.sizeId : '';
    const colorId = typeof item?.colorId === 'string' && item.colorId.length <= LIMIT.id ? item.colorId : '';
    const stock = Number(item?.stock);
    if (!sizeId || !colorId) return { error: 'Each variant needs a size and a color' };
    if (!Number.isInteger(stock) || stock < 0 || stock > 100000) return { error: 'Stock must be a whole number of 0 or more' };
    const key = `${sizeId}:${colorId}`;
    if (seen.has(key)) return { error: 'Each size and color pair can only appear once' };
    seen.add(key);
    if (!(await refsBelongToStore(storeId, { sizeId, colorId })))
      return { error: 'A variant size or color does not belong to this store' };
    variants.push({ sizeId, colorId, stock });
  }

  return { variants };
}

const variantInclude = { include: { size: true, color: true }, orderBy: { createdAt: 'asc' as const } };

export async function createProductController(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = getUserIdFromToken(req);
    const { storeId } = req.params;
    const { name, images, price, categoryId, colorId, sizeId, isFeatured, isArchived, variants } = req.body ?? {};

    if (!userId)
      return res.status(401).json({ status: 'error', message: 'Unauthorized' });

    const currentStore = await db.store.findUnique({
      where: { id: storeId, userId },
    });

    if (!currentStore)
      return res.status(404).json({ status: 'error', message: 'Store does not exist!' });

    const invalid = checkProduct(req.body ?? {});
    if (invalid) return res.status(400).json({ status: 'error', message: invalid });

    if (!name) return res.status(400).json({ status: 'error', message: 'Name is required' });
    if (!price) return res.status(400).json({ status: 'error', message: 'Price is required' });
    if (!categoryId) return res.status(400).json({ status: 'error', message: 'Category ID is required' });
    if (!colorId) return res.status(400).json({ status: 'error', message: 'Color ID is required' });
    if (!sizeId) return res.status(400).json({ status: 'error', message: 'Size ID is required' });
    if (!images || !images.length) return res.status(400).json({ status: 'error', message: 'Images are required' });
    if (!(await refsBelongToStore(storeId, { categoryId, colorId, sizeId })))
      return res.status(400).json({ status: 'error', message: 'Category, color or size does not belong to this store' });

    let parsedVariants: VariantInput[] = [];
    if (variants !== undefined) {
      const parsed = await parseVariants(storeId, variants);
      if ('error' in parsed) return res.status(400).json({ status: 'error', message: parsed.error });
      parsedVariants = parsed.variants;
    }

    const newProduct = await db.product.create({
      data: {
        variants: parsedVariants.length ? { createMany: { data: parsedVariants } } : undefined,
        name,
        images: {
          createMany: { data: images.map((image: { url: string }) => ({ url: image.url })) },
        },
        price: Number(price),
        categoryId,
        colorId,
        sizeId,
        isFeatured: isFeatured ?? undefined,
        isArchived: isArchived ?? undefined,
        storeId,
      },
    });

    return res.status(200).json({ status: 'success', message: 'Product created successfully', data: newProduct });

  } catch (error) {
    console.error(`[ERROR_POST] [CREATE_PRODUCT_CONTROLLER]`, error);
    next(error);
  }
}

export async function getProductsController(req: Request, res: Response, next: NextFunction) {
  try {
    const { storeId } = req.params;
    const { categoryId, sizeId, colorId, isFeatured } = req.query;
    // ?includeArchived=true is for the store's owner; everyone else gets the public list
    const includeArchived = req.query.includeArchived === 'true';

    const currentStore = await db.store.findUnique({ where: { id: storeId } });

    if (!currentStore || (includeArchived && currentStore.userId !== getUserIdFromToken(req))) {
      return res.status(404).json({ status: 'error', message: 'Store does not exist!' });
    }

    if (includeArchived) res.set('Cache-Control', 'private, no-store');

    const parsedCategoryId = categoryId ? String(categoryId) : undefined;
    const parsedSizeId = sizeId ? String(sizeId) : undefined;
    const parsedColorId = colorId ? String(colorId) : undefined;
    const parsedIsFeatured = isFeatured === 'true' ? true : isFeatured === 'false' ? false : undefined;

    const products = await db.product.findMany({
      where: {
        storeId,
        categoryId: parsedCategoryId,
        isFeatured: parsedIsFeatured,
        isArchived: includeArchived ? undefined : false,
        // A product matches a size or color if it is its own or one of its variants
        AND: [
          ...(parsedSizeId ? [{ OR: [{ sizeId: parsedSizeId }, { variants: { some: { sizeId: parsedSizeId } } }] }] : []),
          ...(parsedColorId ? [{ OR: [{ colorId: parsedColorId }, { variants: { some: { colorId: parsedColorId } } }] }] : []),
        ],
      },
      include: {
        category: true,
        color: true,
        size: true,
        images: true,
        variants: variantInclude,
      },
      orderBy: { createdAt: "desc" },
    });

    // Return successful response
    return res.status(200).json({
      status: 'success',
      message: 'Products fetched successfully',
      data: products,
    });

  } catch (error) {
    console.error(`[ERROR_GET] [GET_PRODUCTS_CONTROLLER]`, error);
    next(error);
  }
}

export async function getProductsCountController(req: Request, res: Response, next: NextFunction) {
  try {
    const { storeId } = req.params;
    const { categoryId, sizeId, colorId, isFeatured, isArchived } = req.query;

    const currentStore = await db.store.findUnique({ where: { id: storeId } });

    if (!currentStore) {
      return res.status(404).json({ status: 'error', message: 'Store does not exist!' });
    }

    const parsedCategoryId = categoryId ? String(categoryId) : undefined;
    const parsedSizeId = sizeId ? String(sizeId) : undefined;
    const parsedColorId = colorId ? String(colorId) : undefined;
    const parsedIsFeatured = isFeatured === 'true' ? true : isFeatured === 'false' ? false : undefined;
    const parsedIsArchived = isArchived === 'true' ? true : isArchived === 'false' ? false : undefined;

    const products = await db.product.count({
      where: {
        storeId,
        categoryId: parsedCategoryId,
        sizeId: parsedSizeId,
        colorId: parsedColorId,
        isFeatured: parsedIsFeatured,
        isArchived: parsedIsArchived,
      }
    });

    // Return successful response
    return res.status(200).json({
      status: 'success',
      message: 'Products fetched successfully',
      data: products,
    });

  } catch (error) {
    console.error(`[ERROR_GET] [GET_PRODUCTS_CONTROLLER]`, error);
    next(error);
  }
}

export async function getProductController(req: Request, res: Response, next: NextFunction) {
  try {
    const { productId } = req.params;

    if (!productId)
      return res.status(400).json({ status: 'error', message: 'Product ID is required!' });

    const product = await db.product.findUnique({
      where: { id: productId },
      include: { category: true, color: true, size: true, images: true, variants: variantInclude },
    });

    if (product) {
      return res.status(200).json({
        status: 'success',
        message: 'Product found!',
        data: product,
      });
    } else {
      return res.status(404).json({
        status: 'error',
        message: 'Product does not exist!',
      });
    }

  } catch (error) {
    console.error(`[ERROR_GET] [GET_PRODUCT_CONTROLLER]`, error);
    next(error);
  }
}

export async function updateProductController(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = getUserIdFromToken(req);
    const { storeId, productId } = req.params;
    const { name, images, price, categoryId, colorId, sizeId, isFeatured, isArchived, variants } = req.body ?? {};

    if (!userId)
      return res.status(401).json({ status: 'error', message: 'Unauthorized' });

    const currentStore = await db.store.findUnique({ where: { id: storeId, userId } });

    if (!currentStore)
      return res.status(404).json({ status: 'error', message: 'Store does not exist!' });

    const currentProduct = await db.product.findUnique({ where: { id: productId, storeId } });

    if (!currentProduct)
      return res.status(404).json({ status: 'error', message: 'Product does not exist!' });

    const invalid = checkProduct(req.body ?? {});
    if (invalid)
      return res.status(400).json({ status: 'error', message: invalid });

    if (name !== undefined && name !== null && !name.trim())
      return res.status(400).json({ status: 'error', message: 'Name cannot be empty' });
    if (!(await refsBelongToStore(storeId, { categoryId, colorId, sizeId })))
      return res.status(400).json({ status: 'error', message: 'Category, color or size does not belong to this store' });

    let parsedVariants: VariantInput[] | undefined;
    if (variants !== undefined) {
      const parsed = await parseVariants(storeId, variants);
      if ('error' in parsed) return res.status(400).json({ status: 'error', message: parsed.error });
      parsedVariants = parsed.variants;
    }

    // Only fields that were sent change; booleans can now be switched off.
    const updatedProduct = await db.$transaction(async (tx) => {
    if (parsedVariants) {
      // Keep existing variants (and their order history) when the size x color pair is unchanged
      const keep = parsedVariants.map((v) => ({ sizeId: v.sizeId, colorId: v.colorId }));
      await tx.productVariant.deleteMany({
        where: { productId, NOT: keep.length ? { OR: keep } : undefined },
      });
      for (const v of parsedVariants) {
        await tx.productVariant.upsert({
          where: { productId_sizeId_colorId: { productId, sizeId: v.sizeId, colorId: v.colorId } },
          update: { stock: v.stock },
          create: { productId, ...v },
        });
      }
    }
    return tx.product.update({
      where: { id: productId },
      data: {
        name: name ?? undefined,
        price: price === undefined || price === null ? undefined : Number(price),
        categoryId: categoryId || undefined,
        colorId: colorId || undefined,
        sizeId: sizeId || undefined,
        isFeatured: typeof isFeatured === 'boolean' ? isFeatured : undefined,
        isArchived: typeof isArchived === 'boolean' ? isArchived : undefined,
        // Replace the image set instead of appending a duplicate on every save
        images: images
          ? { deleteMany: {}, createMany: { data: images.map((image: { url: string }) => ({ url: image.url })) } }
          : undefined,
      },
    });
    });

    return res.status(200).json({
      status: 'success',
      message: 'Product updated successfully',
      data: updatedProduct,
    });

  } catch (error) {
    console.error(`[ERROR_PATCH] [UPDATE_PRODUCT_CONTROLLER]`, error);
    next(error);
  }
}

export async function deleteProductController(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = getUserIdFromToken(req);
    const { productId, storeId } = req.params;

    if (!userId)
      return res.status(401).json({ status: 'error', message: 'Unauthorized' });

    const currentStore = await db.store.findUnique({ where: { id: storeId, userId } });

    if (!currentStore)
      return res.status(403).json({ status: 'error', message: 'Access denied' });

    const currentProduct = await db.product.findUnique({
      where: { id: productId, storeId },
    });

    if (!currentProduct)
      return res.status(404).json({ status: 'error', message: 'Product does not exist!' });

    // Order history must stay intact: a product that was ever ordered can only be archived
    if (await db.orderItem.count({ where: { productId } }))
      return res.status(409).json({ status: 'error', message: 'This product appears in orders, so it cannot be deleted. Archive it instead to hide it from the store.' });

    const deletedProduct = await db.product.delete({
      where: { id: productId, storeId },
    });

    return res.status(200).json({
      status: 'success',
      message: 'Product deleted successfully!',
      data: deletedProduct,
    });

  } catch (error) {
    console.error(`[ERROR_DELETE] [DELETE_PRODUCT_CONTROLLER]`, error);
    next(error);
  }
}
