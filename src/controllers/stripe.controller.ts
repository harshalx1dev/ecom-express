import { NextFunction, Request, Response } from "express";
import Stripe from "stripe";
import db from "../libs/prisma-client";
import { stripe } from "../libs/stripe";
import { Decimal } from "@prisma/client/runtime/library";

// router.post('/webhooks', express.raw({ type: 'application/json' }), stripeWebhookController);

export async function stripeWebhookController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const body = req.body.toString();
  const signature = req.headers["stripe-signature"] as string;

  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(
      body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET!
    );
  } catch (error: unknown) {
    const err = error as Error;
    console.error("WEBHOOK_ERROR: ", err);
    return res.status(400).send(`WEBHOOK_ERROR: ${err.message}`);
  }

  const session = event.data.object as Stripe.Checkout.Session;
  const address = session?.customer_details?.address;

  const addressComponents = [
    address?.line1,
    address?.line2,
    address?.city,
    address?.state,
    address?.postal_code,
    address?.country,
  ];

  const addressString = addressComponents.filter(Boolean).join(", ");

  // An abandoned or expired checkout leaves an unpaid order behind: remove it (paid orders are never touched)
  if (event.type === "checkout.session.expired") {
    try {
      const orderId = session?.metadata?.orderId;
      if (orderId) {
        const unpaid = await db.order.findFirst({ where: { id: orderId, isPaid: false }, select: { id: true } });
        if (unpaid) {
          await db.$transaction([
            db.orderItem.deleteMany({ where: { orderId } }),
            db.order.deleteMany({ where: { id: orderId, isPaid: false } }),
          ]);
        }
      }
    } catch (dbError) {
      console.error("DATABASE_EXPIRE_ERROR: ", dbError);
    }
  }

  if (event.type === "checkout.session.completed") {
    try {
      const orderId = session?.metadata?.orderId;

      // Flip unpaid -> paid exactly once, so a re-delivered webhook cannot take stock twice
      const flipped = await db.order.updateMany({
        where: { id: orderId, isPaid: false },
        data: {
          isPaid: true,
          address: addressString,
          phone: session?.customer_details?.phone || "",
        },
      });

      if (flipped.count) {
        const items = await db.orderItem.findMany({
          where: { orderId, variantId: { not: null } },
          select: { variantId: true, quantity: true },
        });

        // Paid is paid: stock never goes below zero even if it sold out in the meantime
        for (const item of items) {
          await db.$executeRaw`UPDATE "ProductVariant" SET "stock" = GREATEST("stock" - ${Number(item.quantity)}, 0) WHERE "id" = ${item.variantId}`;
        }
      }
    } catch (dbError) {
      console.error("DATABASE_UPDATE_ERROR: ", dbError);
    }
  }

  return res.status(200).json({ received: true });
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

interface CheckoutItem {
  productId: string;
  variantId?: string;
  quantity: number;
}

export async function optionsCheckoutController(req: Request, res: Response) {
  return res.status(200).set(corsHeaders).json({});
}

export async function stripeCheckoutController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const { storeId } = req.params;
    const { items }: { items: CheckoutItem[] } = req.body ?? {};

    if (!storeId) {
      return res.status(400).json({ message: "Store ID is required!" });
    }

    if (!items || !items.length) {
      return res.status(400).json({ message: "Product IDs are required!" });
    }

    if (!Array.isArray(items) || items.length > 50) {
      return res.status(400).json({ message: "Invalid items!" });
    }

    // Validate quantities and merge duplicate product + variant lines
    const lines = new Map<string, { productId: string; variantId?: string; quantity: number }>();

    for (const item of items) {
      const quantity = Number(item?.quantity);
      if (
        typeof item?.productId !== "string" ||
        (item.variantId !== undefined && typeof item.variantId !== "string") ||
        !Number.isInteger(quantity) || quantity < 1 || quantity > 99
      ) {
        return res.status(400).json({ message: "Each item needs a product ID and a quantity from 1 to 99!" });
      }
      const key = `${item.productId}:${item.variantId ?? ""}`;
      const line = lines.get(key);
      if (line) line.quantity += quantity;
      else lines.set(key, { productId: item.productId, variantId: item.variantId, quantity });
    }

    const productIds = [...new Set([...lines.values()].map((line) => line.productId))];

    // Only products of this store that are not archived can be sold
    const products = await db.product.findMany({
      where: {
        storeId,
        isArchived: false,
        id: {
          in: productIds,
        },
      },
      include: { variants: { include: { size: true, color: true } } },
    });

    if (products.length !== productIds.length) {
      return res.status(400).json({ message: "Some products are unavailable!" });
    }

    const line_items: Stripe.Checkout.SessionCreateParams.LineItem[] = [];
    const orderLines: { productId: string; variantId: string | null; quantity: number; unitPrice: Decimal }[] = [];
    // Stock needed per variant across every line of this cart
    const needed = new Map<string, number>();

    for (const line of lines.values()) {
      const prd = products.find((p) => p.id === line.productId)!;
      let variantLabel = "";
      let variantId: string | null = null;

      if (prd.variants.length) {
        // A product with variants can only be bought as one of them
        const variant = prd.variants.find((v) => v.id === line.variantId);
        if (!variant) return res.status(400).json({ message: `Choose a size and color for ${prd.name}.` });
        const total = (needed.get(variant.id) ?? 0) + line.quantity;
        if (total > variant.stock)
          return res.status(409).json({
            message: variant.stock > 0
              ? `Only ${variant.stock} left of ${prd.name} (${variant.size.name}, ${variant.color.name}).`
              : `${prd.name} (${variant.size.name}, ${variant.color.name}) is out of stock.`,
          });
        needed.set(variant.id, total);
        variantId = variant.id;
        variantLabel = ` (${variant.size.name}, ${variant.color.name})`;
      } else if (line.variantId) {
        return res.status(400).json({ message: "Some products are unavailable!" });
      }

      const priceInNumber = (prd.price as unknown as Decimal).toNumber();
      orderLines.push({ productId: prd.id, variantId, quantity: line.quantity, unitPrice: prd.price });
      line_items.push({
        quantity: line.quantity,
        price_data: {
          currency: "USD",
          product_data: {
            name: `${prd.name}${variantLabel}`,
          },
          unit_amount: Math.round(priceInNumber * 100),
        },
      });
    }

    // --- Order Creation ---
    const order = await db.order.create({
      data: {
        storeId,
        isPaid: false,
        orderItems: {
          create: orderLines.map((line) => ({
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            product: { connect: { id: line.productId } },
            ...(line.variantId ? { variant: { connect: { id: line.variantId } } } : {}),
          })),
        },
      },
    });

    // Return to this store's own storefront path
    const store = await db.store.findUnique({ where: { id: storeId }, select: { slug: true } });
    const storePath = store?.slug ? `/${store.slug}` : '';

    // --- Stripe Session Creation ---
    const session = await stripe.checkout.sessions.create({
      line_items,
      mode: "payment",
      billing_address_collection: "required",
      phone_number_collection: {
        enabled: true,
      },
      success_url: `${process.env.FRONTEND_STORE_URL}${storePath}/cart?success=1&order=${order.id}`,
      cancel_url: `${process.env.FRONTEND_STORE_URL}${storePath}/cart?canceled=1`,
      metadata: {
        orderId: order.id,
      },
    });

    return res.status(200).set(corsHeaders).json({ url: session.url });
  } catch (error) {
    console.error("[ERROR_POST] [STRIPE_CHECKOUT_CONTROLLER]", error);
    next(error);
  }
}
