import { NextFunction, Request, Response } from "express";
import type { Prisma } from "@prisma/client";
import db from "../libs/prisma-client";
import { getUserIdFromToken } from "../libs/utils";
import { buildCatalog, describeTemplate, findTemplate, STARTER_TEMPLATES } from "../libs/starter-catalog";

// A starter catalog is only offered while the store has none of its own.
async function isCatalogEmpty(client: Prisma.TransactionClient, storeId: string) {
  const where = { storeId };
  const counts = await Promise.all([
    client.billboard.count({ where }),
    client.category.count({ where }),
    client.size.count({ where }),
    client.color.count({ where }),
    client.product.count({ where }),
  ]);
  return counts.every((count) => count === 0);
}

const findOwnStore = async (req: Request) => {
  const userId = getUserIdFromToken(req);
  if (!userId) return null;
  return db.store.findUnique({ where: { id: String(req.params.storeId), userId } });
};

export async function getStarterController(req: Request, res: Response, next: NextFunction) {
  try {
    const store = await findOwnStore(req);
    if (!store) return res.status(404).json({ status: 'error', message: 'Store does not exist!' });

    return res.status(200).json({
      status: 'success',
      message: 'Starter catalogs fetched successfully',
      data: { empty: await isCatalogEmpty(db, store.id), templates: STARTER_TEMPLATES.map(describeTemplate) },
    });
  } catch (error) {
    console.error('[ERROR_GET] [GET_STARTER_CONTROLLER]', error);
    next(error);
  }
}

export async function createStarterController(req: Request, res: Response, next: NextFunction) {
  try {
    const store = await findOwnStore(req);
    if (!store) return res.status(404).json({ status: 'error', message: 'Store does not exist!' });

    const template = findTemplate(req.body?.template);
    if (!template) {
      const ids = STARTER_TEMPLATES.map((item) => item.id).join(', ');
      return res.status(400).json({ status: 'error', message: `Choose a starter catalog: ${ids}` });
    }

    const rows = buildCatalog(template, store.id);

    const added = await db.$transaction(async (tx) => {
      // Touching the store locks its row, so two requests cannot both find an empty catalog
      await tx.store.update({ where: { id: store.id }, data: { updatedAt: new Date() } });
      if (!(await isCatalogEmpty(tx, store.id))) return false;

      await tx.billboard.createMany({ data: rows.billboards });
      await tx.category.createMany({ data: rows.categories });
      await tx.size.createMany({ data: rows.sizes });
      await tx.color.createMany({ data: rows.colors });
      await tx.product.createMany({ data: rows.products });
      await tx.image.createMany({ data: rows.images });
      await tx.productVariant.createMany({ data: rows.variants });
      return true;
    }, { maxWait: 10_000, timeout: 20_000 });

    if (!added)
      return res.status(409).json({ status: 'error', message: 'This store already has a catalog. Sample products can only be added to an empty store.' });

    return res.status(200).json({
      status: 'success',
      message: 'Sample catalog added',
      data: { template: template.id, counts: describeTemplate(template).counts },
    });
  } catch (error) {
    console.error('[ERROR_POST] [CREATE_STARTER_CONTROLLER]', error);
    next(error);
  }
}
