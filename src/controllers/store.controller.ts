import { NextFunction, Request, Response } from "express";
import { getUserIdFromToken } from "../libs/utils";
import db from "../libs/prisma-client";
import { checkText, LIMIT } from "../libs/validate";

export async function getStoresController(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = getUserIdFromToken(req);

    if (!userId)
      return res.status(401).json({ status: 'error', message: `Unauthorized` });

    const allStoresById = await db.store.findMany({ where: { userId } });

    return res.status(200).json({ status: 'success', message: `${allStoresById?.length} stores found!`, data: allStoresById })
  } catch (error) {
    console.error(`[ERROR_GET] [STORES_CONTROLLER]`, error);
    next(error);
  }
}

export async function getStoreByIdController(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = getUserIdFromToken(req);

    if (!userId)
      return res.status(401).json({ status: 'error', message: `Unauthorized` });

    const { storeId } = req.params;

    const store = await db.store.findUnique({ where: { userId, id: storeId } });

    return res.status(200).json({ status: 'success', message: `Store Found!`, data: store })
  } catch (error) {
    console.error(`[ERROR_GET] [STORES_BY_ID_CONTROLLER]`, error);
    next(error);
  }
}

export async function createStoreController(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = getUserIdFromToken(req);

    if (!userId)
      return res.status(401).json({ status: 'error', message: `Unauthorized` });

    const { name } = req.body ?? {};

    const invalid = checkText({ 'Store name': [name, LIMIT.name] });
    if (invalid)
      return res.status(400).json({ status: 'error', message: invalid });

    if (!name)
      return res.status(400).json({ status: 'error', message: `Store name is required!` });

    const base = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'store';
    let slug = base;
    for (let i = 2; await db.store.findUnique({ where: { slug } }); i++) slug = `${base}-${i}`;

    const newStore = await db.store.create({
      data: {
        name,
        slug,
        userId
      }
    });

    return res.status(200).json({ status: 'success', message: `Store created successfully!`, data: newStore })
  } catch (error) {
    console.error(`[ERROR_POST] [CREATE_STORE_CONTROLLER]`, error);
    next(error);
  }
}

export async function updateStoreController(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = getUserIdFromToken(req);
    const { storeId } = req.params;

    if (!userId)
      return res.status(401).json({ status: 'error', message: `Unauthorized` });

    const currentStore = await db.store.findUnique({ where: { id: storeId, userId: userId } });

    if (!currentStore)
      return res.status(404).json({ status: 'error', message: `Store not found!` });

    const { name } = req.body ?? {};

    const invalid = checkText({ 'Store name': [name, LIMIT.name] });
    if (invalid)
      return res.status(400).json({ status: 'error', message: invalid });

    if (!name)
      return res.status(400).json({ status: 'error', message: `Store name is required!` });

    const newStore = await db.store.update({
      where: { id: storeId, userId },
      data: {
        name
      }
    });

    return res.status(200).json({ status: 'success', message: `Store updated successfully!`, data: newStore })
  } catch (error) {
    console.error(`[ERROR_PATCH] [UPDATE_STORE_CONTROLLER]`, error);
    next(error);
  }
}

export async function deleteStoreController(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = getUserIdFromToken(req);
    const { storeId } = req.params;

    if (!userId)
      return res.status(401).json({ status: 'error', message: `Unauthorized` });

    const currentStore = await db.store.findUnique({ where: { id: storeId, userId: userId } });

    if (!currentStore)
      return res.status(404).json({ status: 'error', message: `Store not found!` });

    const deletedStore = await db.store.delete({
      where: { id: storeId, userId }
    });

    return res.status(200).json({ status: 'success', message: `Store deleted successfully!`, data: deletedStore })
  } catch (error) {
    // Nothing cascades from a store: the database refuses while anything still belongs to it
    if ((error as { code?: string }).code === 'P2003')
      return res.status(409).json({ status: 'error', message: 'This store still has billboards, categories, sizes, colors, products or orders, so it cannot be deleted.' });

    console.error(`[ERROR_DELETE] [DELETE_STORE_CONTROLLER]`, error);
    next(error);
  }
}

// Public: stores shown in the storefront directory (only stores that have something to sell).
export async function getPublicStoresController(req: Request, res: Response, next: NextFunction) {
  try {
    const stores = await db.store.findMany({
      where: { slug: { not: null }, products: { some: { isArchived: false } } },
      select: {
        id: true,
        name: true,
        slug: true,
        billboards: { select: { imageUrl: true }, take: 1, orderBy: { createdAt: 'asc' } },
        _count: { select: { products: { where: { isArchived: false } }, categories: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    return res.status(200).json({ status: 'success', message: 'Stores fetched successfully', data: stores });
  } catch (error) {
    console.error(`[ERROR_GET] [GET_PUBLIC_STORES_CONTROLLER]`, error);
    next(error);
  }
}

// Public: resolve a storefront slug to its store.
export async function getPublicStoreBySlugController(req: Request, res: Response, next: NextFunction) {
  try {
    const { slug } = req.params;

    const store = await db.store.findUnique({
      where: { slug },
      select: { id: true, name: true, slug: true },
    });

    if (!store)
      return res.status(404).json({ status: 'error', message: 'Store not found' });

    return res.status(200).json({ status: 'success', message: 'Store found', data: store });
  } catch (error) {
    console.error(`[ERROR_GET] [GET_PUBLIC_STORE_BY_SLUG_CONTROLLER]`, error);
    next(error);
  }
}
