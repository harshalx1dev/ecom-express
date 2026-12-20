-- Additive only: two nullable columns and one unique index. No existing data is changed except the backfills below.

-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "slug" TEXT;

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "unitPrice" DECIMAL(65,30);

-- Backfill: freeze existing order lines at the product's current price (best available; earlier orders stored none)
UPDATE "OrderItem" oi SET "unitPrice" = p."price" FROM "Product" p WHERE oi."productId" = p."id" AND oi."unitPrice" IS NULL;

-- Backfill: slug from the store name, with the first 6 characters of the id appended so it is always unique
UPDATE "Store" SET "slug" = COALESCE(NULLIF(trim(both '-' from regexp_replace(lower("name"), '[^a-z0-9]+', '-', 'g')), ''), 'store') || '-' || substr("id", 1, 6) WHERE "slug" IS NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Store_slug_key" ON "Store"("slug");
