import { createHash } from "crypto";
import { Request, Response } from "express";

// Signs uploads made by the admin's Cloudinary widget (next-cloudinary `signatureEndpoint`).
// Only the parameters below can be signed: anything else (public_id, overwrite, eager, ...) is refused,
// so a signature cannot be used to replace or transform existing assets.
const SIGNABLE = ['source', 'timestamp', 'upload_preset'];
const DEFAULT_PRESET = 'next_ecom_admin_preset';
const MAX_CLOCK_SKEW_SECONDS = 60 * 60;

export async function signUploadController(req: Request, res: Response) {
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (!apiKey || !apiSecret)
    return res.status(501).json({ status: 'error', message: 'Signed uploads are not configured on the server: set CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET.' });

  const reject = (message: string) => res.status(400).json({ status: 'error', message });

  // The widget posts { paramsToSign: {...} }
  const params = req.body?.paramsToSign;
  if (!params || typeof params !== 'object' || Array.isArray(params)) return reject('paramsToSign is required');

  const unexpected = Object.keys(params).find((name) => !SIGNABLE.includes(name));
  if (unexpected) return reject(`This upload parameter cannot be signed: ${unexpected.slice(0, 50)}`);

  const { source, timestamp, upload_preset } = params;
  const preset = process.env.CLOUDINARY_UPLOAD_PRESET || DEFAULT_PRESET;
  if (upload_preset !== preset) return reject('Unknown upload preset');
  if (source !== undefined && source !== 'uw') return reject('Unknown upload source');
  if (!Number.isInteger(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > MAX_CLOCK_SKEW_SECONDS)
    return reject('timestamp must be the current time in seconds');

  // Cloudinary's scheme: sorted name=value pairs joined with &, followed by the secret, hashed with SHA-1
  const toSign = Object.keys(params).sort().map((name) => `${name}=${params[name]}`).join('&');
  const signature = createHash('sha1').update(toSign + apiSecret).digest('hex');

  // The widget reads `signature` from the top level of the response
  return res.status(200).json({ status: 'success', message: 'Upload signed', signature });
}
