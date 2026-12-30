// Shared checks for write endpoints. Each returns a message for the first problem, or null.
// A missing value (undefined, null or '') passes: whether a field is required is up to the controller.

export const LIMIT = { id: 64, name: 200, value: 100, label: 500, url: 2048, email: 320, password: 1000 };
export const MAX_PRICE = 999999.99; // Stripe's largest charge in USD
const MAX_IMAGES = 100;

const isMissing = (value: unknown) => value === undefined || value === null || value === '';

/** checkText({ Name: [name, LIMIT.name] }) */
export function checkText(fields: Record<string, [unknown, number]>): string | null {
  for (const [field, [value, max]] of Object.entries(fields)) {
    if (isMissing(value)) continue;
    if (typeof value !== 'string') return `${field} must be text`;
    if (value.length > max) return `${field} is too long (at most ${max} characters)`;
  }
  return null;
}

export function checkFlags(fields: Record<string, unknown>): string | null {
  for (const [field, value] of Object.entries(fields)) {
    if (value !== undefined && value !== null && typeof value !== 'boolean') return `${field} must be true or false`;
  }
  return null;
}

/** A number, or a numeric string, above 0 and at most MAX_PRICE. */
export function checkPrice(price: unknown): string | null {
  if (price === undefined || price === null) return null;
  const amount = typeof price === 'number' || (typeof price === 'string' && price.trim()) ? Number(price) : NaN;
  if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_PRICE) return `Price must be a number above 0 and at most ${MAX_PRICE}`;
  return null;
}

/** A list of { url } objects. */
export function checkImages(images: unknown): string | null {
  if (images === undefined || images === null) return null;
  if (!Array.isArray(images) || !images.length) return 'At least one image is required';
  if (images.length > MAX_IMAGES) return `Too many images (at most ${MAX_IMAGES})`;
  const valid = images.every((image) => typeof image?.url === 'string' && image.url.length > 0 && image.url.length <= LIMIT.url);
  return valid ? null : 'Each image needs a URL';
}
