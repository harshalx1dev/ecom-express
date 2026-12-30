// Sample catalogs a new store can start from. Every product name starts with "Sample" so owners and
// shoppers can tell these placeholders apart from real stock. Images are public dummyjson sample photos.
import { randomUUID } from 'crypto';

const IMAGE_BASE = 'https://cdn.dummyjson.com/product-images/';
const imageUrl = (path: string) => `${IMAGE_BASE}${path}/1.webp`;

type Pair = [name: string, value: string];
/** [size, color, stock]: size is an index into the category's sizes, color into the template's colors */
type Variant = [size: number, color: number, stock: number];

interface TemplateProduct {
  name: string;
  price: number;
  image: string;
  size: number;
  color: number;
  featured?: boolean;
  variants?: Variant[];
}

interface StarterTemplate {
  id: string;
  name: string;
  description: string;
  billboards: { label: string; image: string }[];
  colors: Pair[];
  categories: { name: string; billboard: number; sizes: Pair[]; products: TemplateProduct[] }[];
}

export const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    id: 'apparel',
    name: 'Apparel',
    description: 'Shirts, shoes, bags and dresses.',
    billboards: [
      { label: 'Sample collection', image: 'womens-dresses/black-women\'s-gown' },
      { label: 'Sample essentials', image: 'mens-shirts/man-plaid-shirt' },
    ],
    colors: [['Black', '#111111'], ['White', '#f4f4f1'], ['Navy', '#1f2a44'], ['Tan', '#b5835a'], ['Red', '#b83227']],
    categories: [
      {
        name: 'Shirts', billboard: 1, sizes: [['Small', 'S'], ['Medium', 'M'], ['Large', 'L']],
        products: [
          { name: 'Sample check shirt', price: 29.99, image: 'mens-shirts/blue-&-black-check-shirt', size: 1, color: 2, featured: true, variants: [[0, 2, 6], [1, 2, 8], [2, 2, 3], [1, 0, 0]] },
          { name: 'Sample plaid shirt', price: 34.99, image: 'mens-shirts/man-plaid-shirt', size: 1, color: 4, variants: [[0, 4, 5], [1, 4, 2], [2, 4, 4]] },
          { name: 'Sample short sleeve shirt', price: 19.99, image: 'mens-shirts/man-short-sleeve-shirt', size: 0, color: 1 },
        ],
      },
      {
        name: 'Shoes', billboard: 1, sizes: [['US 8', '8'], ['US 9', '9'], ['US 10', '10']],
        products: [
          { name: 'Sample running trainers', price: 89.99, image: 'mens-shoes/puma-future-rider-trainers', size: 1, color: 0, featured: true, variants: [[0, 0, 3], [1, 0, 5], [2, 0, 2]] },
          { name: 'Sample low-top sneakers', price: 119.99, image: 'mens-shoes/sports-sneakers-off-white-&-red', size: 1, color: 1, variants: [[1, 1, 4], [2, 1, 6]] },
          { name: 'Sample cleats', price: 79.99, image: 'mens-shoes/nike-baseball-cleats', size: 2, color: 0 },
        ],
      },
      {
        name: 'Bags', billboard: 0, sizes: [['One size', 'OS']],
        products: [
          { name: 'Sample handbag', price: 49.99, image: 'womens-bags/blue-women\'s-handbag', size: 0, color: 2, featured: true, variants: [[0, 2, 9]] },
          { name: 'Sample leather bag', price: 129.99, image: 'womens-bags/heshe-women\'s-leather-bag', size: 0, color: 3 },
          { name: 'Sample backpack', price: 39.99, image: 'womens-bags/white-faux-leather-backpack', size: 0, color: 1 },
        ],
      },
      {
        name: 'Dresses', billboard: 0, sizes: [['US 4', '4'], ['US 6', '6'], ['US 8', '8']],
        products: [
          { name: 'Sample evening gown', price: 129.99, image: 'womens-dresses/black-women\'s-gown', size: 1, color: 0, featured: true, variants: [[0, 0, 2], [1, 0, 3], [2, 0, 0]] },
          { name: 'Sample day dress', price: 49.99, image: 'womens-dresses/dress-pea', size: 1, color: 2 },
          { name: 'Sample corset and skirt set', price: 79.99, image: 'womens-dresses/corset-with-black-skirt', size: 0, color: 0 },
        ],
      },
    ],
  },
  {
    id: 'electronics',
    name: 'Electronics',
    description: 'Phones, laptops, audio and watches.',
    billboards: [
      { label: 'Sample new arrivals', image: 'laptops/apple-macbook-pro-14-inch-space-grey' },
      { label: 'Sample accessories', image: 'mobile-accessories/apple-airpods-max-silver' },
    ],
    colors: [['Black', '#111111'], ['Silver', '#c7c9cc'], ['White', '#f4f4f1'], ['Blue', '#2f5f9e'], ['Gold', '#c9a55c']],
    categories: [
      {
        name: 'Phones', billboard: 0, sizes: [['128 GB', '128GB'], ['256 GB', '256GB']],
        products: [
          { name: 'Sample smartphone', price: 699, image: 'smartphones/samsung-galaxy-s10', size: 0, color: 0, featured: true, variants: [[0, 0, 7], [1, 0, 4], [0, 3, 0]] },
          { name: 'Sample compact smartphone', price: 299, image: 'smartphones/oppo-k1', size: 0, color: 3, variants: [[0, 3, 10], [1, 3, 3]] },
          { name: 'Sample budget smartphone', price: 149.99, image: 'smartphones/realme-c35', size: 0, color: 0 },
        ],
      },
      {
        name: 'Laptops', billboard: 0, sizes: [['512 GB', '512GB'], ['1 TB', '1TB']],
        products: [
          { name: 'Sample 14 inch laptop', price: 1499, image: 'laptops/apple-macbook-pro-14-inch-space-grey', size: 0, color: 1, featured: true, variants: [[0, 1, 5], [1, 1, 2]] },
          { name: 'Sample ultrabook', price: 1099, image: 'laptops/huawei-matebook-x-pro', size: 0, color: 1 },
          { name: 'Sample convertible laptop', price: 999, image: 'laptops/lenovo-yoga-920', size: 1, color: 1 },
        ],
      },
      {
        name: 'Audio', billboard: 1, sizes: [['One size', 'OS']],
        products: [
          { name: 'Sample over-ear headphones', price: 249, image: 'mobile-accessories/apple-airpods-max-silver', size: 0, color: 1, featured: true, variants: [[0, 1, 8], [0, 0, 6]] },
          { name: 'Sample wireless earbuds', price: 99.99, image: 'mobile-accessories/apple-airpods', size: 0, color: 2, variants: [[0, 2, 15]] },
          { name: 'Sample smart speaker', price: 79.99, image: 'mobile-accessories/amazon-echo-plus', size: 0, color: 0 },
        ],
      },
      {
        name: 'Watches', billboard: 1, sizes: [['40 mm', '40MM'], ['44 mm', '44MM']],
        products: [
          { name: 'Sample smartwatch', price: 349, image: 'mobile-accessories/apple-watch-series-4-gold', size: 0, color: 4, featured: true, variants: [[0, 4, 4], [1, 4, 0]] },
          { name: 'Sample leather strap watch', price: 89.99, image: 'mens-watches/brown-leather-belt-watch', size: 0, color: 4 },
          { name: 'Sample dress watch', price: 199, image: 'mens-watches/longines-master-collection', size: 1, color: 1 },
        ],
      },
    ],
  },
  {
    id: 'home',
    name: 'Home',
    description: 'Furniture, appliances, cookware and decor.',
    billboards: [
      { label: 'Sample living spaces', image: 'furniture/annibale-colombo-sofa' },
      { label: 'Sample kitchen picks', image: 'kitchen-accessories/silver-pot-with-glass-cap' },
    ],
    colors: [['Oak', '#b98a54'], ['White', '#f4f4f1'], ['Black', '#111111'], ['Grey', '#8b8f94'], ['Green', '#4f7a52']],
    categories: [
      {
        name: 'Furniture', billboard: 0, sizes: [['Standard', 'STD'], ['Large', 'L']],
        products: [
          { name: 'Sample sofa', price: 1299, image: 'furniture/annibale-colombo-sofa', size: 0, color: 3, featured: true, variants: [[0, 3, 3], [1, 3, 1]] },
          { name: 'Sample bedside table', price: 199, image: 'furniture/bedside-table-african-cherry', size: 0, color: 0, variants: [[0, 0, 7]] },
          { name: 'Sample desk chair', price: 349, image: 'furniture/knoll-saarinen-executive-conference-chair', size: 0, color: 2 },
        ],
      },
      {
        name: 'Appliances', billboard: 1, sizes: [['Single unit', '1']],
        products: [
          { name: 'Sample blender', price: 39.99, image: 'kitchen-accessories/boxed-blender', size: 0, color: 2, featured: true, variants: [[0, 2, 12], [0, 1, 0]] },
          { name: 'Sample microwave oven', price: 89.99, image: 'kitchen-accessories/microwave-oven', size: 0, color: 2 },
          { name: 'Sample hand blender', price: 34.99, image: 'kitchen-accessories/hand-blender', size: 0, color: 3 },
        ],
      },
      {
        name: 'Cookware', billboard: 1, sizes: [['Regular', 'REG'], ['Family', 'FAM']],
        products: [
          { name: 'Sample wok', price: 29.99, image: 'kitchen-accessories/carbon-steel-wok', size: 0, color: 2, featured: true, variants: [[0, 2, 9], [1, 2, 5]] },
          { name: 'Sample frying pan', price: 24.99, image: 'kitchen-accessories/pan', size: 0, color: 2 },
          { name: 'Sample lidded pot', price: 39.99, image: 'kitchen-accessories/silver-pot-with-glass-cap', size: 1, color: 3 },
        ],
      },
      {
        name: 'Decor', billboard: 0, sizes: [['Small', 'S'], ['Medium', 'M']],
        products: [
          { name: 'Sample table lamp', price: 49.99, image: 'home-decoration/table-lamp', size: 1, color: 1, featured: true, variants: [[1, 1, 6], [0, 1, 4]] },
          { name: 'Sample plant pot', price: 14.99, image: 'home-decoration/plant-pot', size: 0, color: 4 },
          { name: 'Sample photo frame', price: 29.99, image: 'home-decoration/family-tree-photo-frame', size: 1, color: 0 },
        ],
      },
    ],
  },
];

export const findTemplate = (id: unknown) => STARTER_TEMPLATES.find((template) => template.id === id);

/** What the admin shows when offering a template. */
export function describeTemplate(template: StarterTemplate) {
  const products = template.categories.flatMap((category) => category.products);
  return {
    id: template.id,
    name: template.name,
    description: template.description,
    images: products.filter((product) => product.featured).map((product) => imageUrl(product.image)),
    counts: {
      billboards: template.billboards.length,
      categories: template.categories.length,
      sizes: template.categories.reduce((sum, category) => sum + category.sizes.length, 0),
      colors: template.colors.length,
      products: products.length,
    },
  };
}

/** The template as database rows for one store. Ids are made here so each table is a single insert. */
export function buildCatalog(template: StarterTemplate, storeId: string, now = Date.now()) {
  // Distinct, increasing times keep "newest first" lists in the order written above
  let tick = 0;
  const createdAt = () => new Date(now + tick++);

  const billboards = template.billboards.map(({ label, image }) => ({
    id: randomUUID(), label, imageUrl: imageUrl(image), labelColor: '#000000', storeId, createdAt: createdAt(),
  }));
  const colors = template.colors.map(([name, value]) => ({ id: randomUUID(), name, value, storeId, createdAt: createdAt() }));

  const categories: { id: string; name: string; billboardId: string; storeId: string; createdAt: Date }[] = [];
  const sizes: { id: string; name: string; value: string; categoryId: string; storeId: string; createdAt: Date }[] = [];
  const products: {
    id: string; name: string; price: number; isFeatured: boolean; isArchived: boolean;
    categoryId: string; sizeId: string; colorId: string; storeId: string; createdAt: Date;
  }[] = [];
  const images: { productId: string; url: string }[] = [];
  const variants: { productId: string; sizeId: string; colorId: string; stock: number; createdAt: Date }[] = [];

  for (const category of template.categories) {
    const categoryId = randomUUID();
    categories.push({ id: categoryId, name: category.name, billboardId: billboards[category.billboard].id, storeId, createdAt: createdAt() });

    const categorySizes = category.sizes.map(([name, value]) => ({ id: randomUUID(), name, value, categoryId, storeId, createdAt: createdAt() }));
    sizes.push(...categorySizes);

    for (const product of category.products) {
      const productId = randomUUID();
      products.push({
        id: productId,
        name: product.name,
        price: product.price,
        isFeatured: !!product.featured,
        isArchived: false,
        categoryId,
        sizeId: categorySizes[product.size].id,
        colorId: colors[product.color].id,
        storeId,
        createdAt: createdAt(),
      });
      images.push({ productId, url: imageUrl(product.image) });
      for (const [size, color, stock] of product.variants ?? []) {
        variants.push({ productId, sizeId: categorySizes[size].id, colorId: colors[color].id, stock, createdAt: createdAt() });
      }
    }
  }

  return { billboards, colors, categories, sizes, products, images, variants };
}
