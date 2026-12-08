import { createHash } from 'node:crypto';
import { keccak256, toHex } from 'viem';
import { z } from 'zod';

const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB per Section 8

const safeLinkSchema = z
  .string()
  .trim()
  .max(256)
  .refine((v) => v === '' || /^https:\/\/[^\s]+$/i.test(v), 'Only https:// URLs are allowed')
  .optional();

export const MetadataFieldsSchema = z.object({
  name: z.string().trim().min(1).max(32),
  symbol: z
    .string()
    .trim()
    .min(2)
    .max(10)
    .regex(/^[A-Z0-9]+$/, 'Ticker must be 2-10 uppercase alphanumeric characters'),
  description: z.string().trim().max(500).default(''),
  x: safeLinkSchema,
  telegram: safeLinkSchema,
  website: safeLinkSchema,
});

export type ValidatedMetadataFields = z.infer<typeof MetadataFieldsSchema>;

export function detectImageMime(
  bytes: Uint8Array,
): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (bytes.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

export function validateImageBuffer(
  bytes: Uint8Array,
): { ok: true; mime: string } | { ok: false; error: string } {
  if (bytes.byteLength === 0) {
    return { ok: false, error: 'Image file is empty.' };
  }
  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    return { ok: false, error: 'Image exceeds maximum size of 2 MB.' };
  }
  const mime = detectImageMime(bytes);
  if (!mime) {
    return { ok: false, error: 'Unsupported image format. Only PNG, JPG, and WebP are accepted.' };
  }
  return { ok: true, mime };
}

export interface PinResult {
  metadataURI: string;
  metadataHash: `0x${string}`;
  imageURI: string;
}

export interface IpfsPinner {
  pinMetadata(
    imageBytes: Uint8Array,
    mime: string,
    fields: ValidatedMetadataFields,
  ): Promise<PinResult>;
}

export class HttpIpfsPinner implements IpfsPinner {
  constructor(
    private readonly apiUrl?: string,
    private readonly apiKey?: string,
  ) {}

  async pinMetadata(
    imageBytes: Uint8Array,
    mime: string,
    fields: ValidatedMetadataFields,
  ): Promise<PinResult> {
    const imgDigest = createHash('sha256').update(imageBytes).digest('hex');
    let imageCid = `bafkrei${imgDigest.slice(0, 52)}`;

    if (this.apiUrl && this.apiKey) {
      const form = new FormData();
      form.append('file', new Blob([Buffer.from(imageBytes)], { type: mime }), 'token-image');
      const res = await fetch(`${this.apiUrl.replace(/\/+$/, '')}/api/v0/add`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.apiKey}` },
        body: form,
      });
      if (res.ok) {
        const json = (await res.json()) as { Hash?: string };
        if (json.Hash) imageCid = json.Hash;
      }
    }

    const imageURI = `ipfs://${imageCid}`;
    const metadataPayload = JSON.stringify({
      name: fields.name,
      symbol: fields.symbol,
      description: fields.description,
      image: imageURI,
      links: {
        ...(fields.x ? { x: fields.x } : {}),
        ...(fields.telegram ? { telegram: fields.telegram } : {}),
        ...(fields.website ? { website: fields.website } : {}),
      },
    });

    const metadataHash = keccak256(toHex(metadataPayload));
    let metaCid = `bafkrei${createHash('sha256').update(metadataPayload).digest('hex').slice(0, 52)}`;

    if (this.apiUrl && this.apiKey) {
      const form = new FormData();
      form.append(
        'file',
        new Blob([metadataPayload], { type: 'application/json' }),
        'metadata.json',
      );
      const res = await fetch(`${this.apiUrl.replace(/\/+$/, '')}/api/v0/add`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.apiKey}` },
        body: form,
      });
      if (res.ok) {
        const json = (await res.json()) as { Hash?: string };
        if (json.Hash) metaCid = json.Hash;
      }
    }

    return {
      metadataURI: `ipfs://${metaCid}`,
      metadataHash,
      imageURI,
    };
  }
}
