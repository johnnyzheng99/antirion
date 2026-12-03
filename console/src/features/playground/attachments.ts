/**
 * Chat-turn attachments in the playground: files read in the browser, kept as base64 in the
 * composer, and sent inline in the request body (data URLs / base64 parts), the same way the
 * speech and transcription tabs carry audio. Nothing is uploaded anywhere else.
 *
 * The allowed types mirror the gateway's `security.media_fetch.allowed_types` defaults (images,
 * PDF, audio), plus plain-text documents, which the Anthropic and OpenAI dialects both inline.
 * The size limits default to 5 MiB per file and 10 MiB per request and can be changed at build
 * time with NEXT_PUBLIC_PLAYGROUND_MAX_ATTACHMENT_BYTES and
 * NEXT_PUBLIC_PLAYGROUND_MAX_ATTACHMENT_TOTAL_BYTES. The admin API's own body limit
 * (`admin.api.max_document`, 10 MiB by default) is the hard ceiling underneath them.
 */

export type AttachmentKind = 'image' | 'document' | 'audio';

export interface Attachment {
  /** A stable id for keys and removal; not sent anywhere. */
  id: string;
  /** The file's name as it was picked. */
  name: string;
  /** The MIME type, lowercased (e.g. `image/png`). */
  mime: string;
  kind: AttachmentKind;
  /** Base64 payload, without a `data:` prefix. */
  data: string;
  /** Decoded size in bytes. */
  size: number;
}

const MiB = 1024 * 1024;

function envBytes(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

/** Largest single attachment, in bytes. */
export const MAX_ATTACHMENT_BYTES = envBytes('NEXT_PUBLIC_PLAYGROUND_MAX_ATTACHMENT_BYTES', 5 * MiB);
/** Largest combined size of every attachment in one request, in bytes. */
export const MAX_ATTACHMENT_TOTAL_BYTES = envBytes(
  'NEXT_PUBLIC_PLAYGROUND_MAX_ATTACHMENT_TOTAL_BYTES',
  10 * MiB,
);

const IMAGE = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const DOCUMENT = ['application/pdf', 'text/plain', 'text/markdown', 'text/csv'];
const AUDIO = ['audio/wav', 'audio/x-wav', 'audio/wave', 'audio/mpeg', 'audio/mp3'];

/** The value for a file input's `accept` attribute, matching {@link kindOf}. */
export const ATTACH_ACCEPT = [
  ...IMAGE,
  ...DOCUMENT,
  ...AUDIO,
  '.pdf',
  '.txt',
  '.md',
  '.csv',
  '.wav',
  '.mp3',
].join(',');

/** As {@link ATTACH_ACCEPT}, without audio (the Messages and Responses dialects have no audio part). */
export const ATTACH_ACCEPT_NO_AUDIO = [...IMAGE, ...DOCUMENT, '.pdf', '.txt', '.md', '.csv'].join(',');

const EXT_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
};

/** The media type of a file, falling back to its extension when the browser reports none. */
export function mimeOf(file: { name: string; type: string }): string {
  const t = file.type.trim().toLowerCase();
  if (t === 'image/jpg') return 'image/jpeg';
  if (t) return t;
  const ext = file.name.slice(file.name.lastIndexOf('.') + 1).toLowerCase();
  return EXT_MIME[ext] ?? '';
}

/** The kind of attachment a MIME type makes, or null when it is not one the playground sends. */
export function kindOf(mime: string): AttachmentKind | null {
  if (IMAGE.includes(mime)) return 'image';
  if (DOCUMENT.includes(mime)) return 'document';
  if (AUDIO.includes(mime)) return 'audio';
  return null;
}

/** The `format` the Chat Completions `input_audio` part wants for this audio MIME type. */
export function audioFormat(mime: string): 'wav' | 'mp3' {
  return mime === 'audio/mpeg' || mime === 'audio/mp3' ? 'mp3' : 'wav';
}

/** Decoded byte length of a base64 string, without decoding it. */
export function base64Bytes(data: string): number {
  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((data.length * 3) / 4) - padding);
}

/** A `data:` URL for an attachment. */
export function dataUrl(a: Attachment): string {
  return `data:${a.mime};base64,${a.data}`;
}

/** Splits a `data:` URL into its MIME type and base64 payload, or null when it is not one. */
export function parseDataUrl(url: string): { mime: string; data: string } | null {
  const match = /^data:([^;,]+);base64,(.*)$/is.exec(url.trim());
  const mime = match?.[1];
  const data = match?.[2];
  if (!mime || data === undefined) return null;
  return { mime: mime.toLowerCase(), data };
}

/** Bytes used by every attachment in a list of turns. */
export function attachmentsBytes(turns: readonly { attachments: readonly Attachment[] }[]): number {
  let total = 0;
  for (const t of turns) for (const a of t.attachments) total += a.size;
  return total;
}

/** Short human byte size for chips ("512 KB", "3.2 MB"). */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function newAttachmentId(): string {
  const crypto = globalThis.crypto as Partial<Crypto> | undefined;
  return crypto?.randomUUID?.() ?? `att-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

const EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'text/markdown': 'md',
  'text/csv': 'csv',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
};

/** A neutral file name of the right extension, for attachments read out of a body. */
export function fallbackAttachmentName(kind: AttachmentKind, mime: string): string {
  return `${kind}.${EXT[mime] ?? 'bin'}`;
}

/**
 * Builds an attachment from bytes already in memory (a picked file, or parts read back from a
 * body). Validates the type and the per-attachment size; the caller checks the running total.
 */
export function makeAttachment(name: string, mime: string, data: string): Attachment {
  const kind = kindOf(mime);
  if (!kind) throw new Error(`“${name}” is a ${mime || 'file type'}, which the playground cannot send.`);
  const size = base64Bytes(data);
  if (size > MAX_ATTACHMENT_BYTES)
    throw new Error(
      `“${name}” is ${formatBytes(size)}; the limit is ${formatBytes(MAX_ATTACHMENT_BYTES)} per file.`,
    );
  return {
    id: newAttachmentId(),
    name: name.trim() || fallbackAttachmentName(kind, mime),
    mime,
    kind,
    data,
    size,
  };
}

/** Reads a picked file as an {@link Attachment}; rejects with a friendly message when not sendable. */
export function readAttachment(file: File): Promise<Attachment> {
  return new Promise((resolve, reject) => {
    const mime = mimeOf(file);
    if (file.size > MAX_ATTACHMENT_BYTES) {
      reject(
        new Error(
          `“${file.name}” is ${formatBytes(file.size)}; the limit is ${formatBytes(MAX_ATTACHMENT_BYTES)} per file.`,
        ),
      );
      return;
    }
    if (!kindOf(mime)) {
      reject(
        new Error(
          `“${file.name}” is a ${mime || 'file'} — the playground sends images, PDFs, plain-text documents and WAV/MP3 audio.`,
        ),
      );
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`“${file.name}” could not be read.`));
    reader.onload = () => {
      const raw = typeof reader.result === 'string' ? reader.result : '';
      const data = raw.includes(',') ? raw.slice(raw.indexOf(',') + 1) : raw;
      try {
        resolve(makeAttachment(file.name, mime, data));
      } catch (e) {
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    };
    reader.readAsDataURL(file);
  });
}
