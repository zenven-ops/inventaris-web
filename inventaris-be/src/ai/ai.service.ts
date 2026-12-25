import {
  BadGatewayException,
  GatewayTimeoutException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  ScannedReceiptItem,
  ScanReceiptResult,
  UploadedReceiptImage,
} from './ai.types.js';

interface CategoryReference {
  id: string;
  name: string;
}

interface ProductReference {
  id: string;
  name: string;
  sku: string;
  stock: number;
  price: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  async scanReceipt(file: UploadedReceiptImage): Promise<ScanReceiptResult> {
    const apiKey = this.normalizeEnvValue(
      this.configService.get<string>('GEMINI_API_KEY'),
      'GEMINI_API_KEY',
    );
    const model = this.normalizeEnvValue(
      this.configService.get<string>('GEMINI_MODEL'),
      'GEMINI_MODEL',
    ).replace(/^models\//i, '');

    if (!apiKey || !model) {
      throw new ServiceUnavailableException(
        'Fitur scan nota belum dikonfigurasi (GEMINI_API_KEY atau GEMINI_MODEL kosong)',
      );
    }

    const [categories, products] = await Promise.all([
      this.prisma.category.findMany({
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.product.findMany({
        select: { id: true, name: true, sku: true, stock: true, price: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    const prompt = this.buildPrompt(categories, products);
    const payload = await this.callGemini(apiKey, model, prompt, file);
    const rawText = this.extractText(payload);
    const parsed = this.parseJson(rawText);

    const categoryIds = new Set(categories.map((category) => category.id));
    const productIds = new Set(products.map((product) => product.id));

    return this.sanitizeResult(parsed, categoryIds, productIds);
  }

  private buildPrompt(
    categories: CategoryReference[],
    products: ProductReference[],
  ): string {
    return [
      'Kamu adalah asisten pembaca nota belanja untuk sistem inventaris toko.',
      'Tugasmu membaca gambar nota yang diberikan dan mengekstrak daftar barang yang dibeli ke dalam format JSON valid.',
      'Aturan wajib:',
      '1. Abaikan baris non-barang seperti SUBTOTAL, TOTAL, DISKON, PPN, PAJAK, TUNAI, KEMBALIAN, biaya admin, atau kantong plastik kecuali tertulis sebagai produk.',
      '2. Semua nilai qty, unitPrice, dan lineTotal harus berupa angka bulat non-negatif (Rupiah tanpa titik atau koma pemisah ribuan). Jika lineTotal tidak tertera, isi null.',
      '3. Jika suatu nama barang disingkat pada nota, simpan teks aslinya di rawName dan tuliskan nama yang lebih mudah dibaca di name.',
      '4. Untuk suggestedCategoryId, pilih hanya ID dari daftar kategori referensi yang paling cocok, atau isi null jika tidak ada yang cocok.',
      '5. Untuk matchedProductId, pilih hanya ID dari daftar produk referensi jika barangnya jelas merupakan produk yang sama untuk restock, atau isi null jika merupakan produk baru.',
      '6. Jika nama toko atau tanggal tidak terbaca, isi null.',
      '7. Kembalikan hanya objek JSON dengan struktur tepat berikut:',
      '{"storeName": string|null, "receiptDate": string|null, "items": [{"rawName": string, "name": string, "qty": number, "unitPrice": number, "lineTotal": number|null, "suggestedCategoryId": string|null, "matchedProductId": string|null}]}',
      `Daftar kategori referensi: ${JSON.stringify(categories)}`,
      `Daftar produk referensi: ${JSON.stringify(products)}`,
    ].join('\n');
  }

  private async callGemini(
    apiKey: string,
    model: string,
    prompt: string,
    file: UploadedReceiptImage,
  ): Promise<unknown> {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

const requestBody = {
      contents: [
        {
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType: file.mimetype,
                data: file.buffer.toString('base64'),
              },
            },
          ],
        },
      ],
    };

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(requestBody),
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === 'TimeoutError' || error.name === 'AbortError')
      ) {
        throw new GatewayTimeoutException(
          'Waktu koneksi ke layanan AI habis, silakan coba lagi',
        );
      }
      throw new BadGatewayException('Gagal menghubungi layanan AI');
    }

if (!response.ok) {
      const errorBody = await response.text().catch(() => '');
      this.logger.error(
        `Gemini API gagal (${model}) -> HTTP ${response.status}: ${errorBody.slice(0, 500)}`,
      );

      if (response.status === 429) {
        throw new HttpException(
          'Kuota layanan AI sedang penuh, coba beberapa saat lagi',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      if (
        response.status === 401 ||
        response.status === 403 ||
        (response.status === 400 && errorBody.includes('API_KEY_INVALID'))
      ) {
        throw new ServiceUnavailableException(
          'Konfigurasi GEMINI_API_KEY tidak valid atau tidak memiliki izin',
        );
      }
      throw new BadGatewayException('Layanan AI gagal memproses gambar nota');
    }

    try {
      const payload: unknown = await response.json();
      return payload;
    } catch {
      throw new BadGatewayException('Respons layanan AI tidak dapat dibaca');
    }
  }

  private extractText(payload: unknown): string {
    if (!isRecord(payload)) {
      throw new BadGatewayException('Format respons dari layanan AI tidak valid');
    }

    const candidates = payload.candidates;
    if (!Array.isArray(candidates) || candidates.length === 0) {
      throw new BadGatewayException(
        'AI tidak mengembalikan hasil pembacaan nota',
      );
    }

    const firstCandidate = candidates[0];
    if (!isRecord(firstCandidate) || !isRecord(firstCandidate.content)) {
      throw new BadGatewayException('Struktur konten dari AI tidak valid');
    }

    const parts = firstCandidate.content.parts;
    if (!Array.isArray(parts)) {
      throw new BadGatewayException('Bagian teks dari AI tidak ditemukan');
    }

    const textParts: string[] = [];
    for (const part of parts) {
      if (
        isRecord(part) &&
        part.thought !== true &&
        typeof part.text === 'string'
      ) {
        textParts.push(part.text);
      }
    }

    const combined = textParts.join('').trim();
    if (!combined) {
      throw new BadGatewayException('AI mengembalikan teks kosong');
    }

    return combined;
  }

private parseJson(rawText: string): unknown {
    const trimmed = rawText.trim();
    const fenceMatch = /```(?:json)?\s*([\s\S]*?)\s*```/i.exec(trimmed);
    const fenced = fenceMatch?.[1];
    const unwrapped = fenced ? fenced.trim() : trimmed;
    const start = unwrapped.indexOf('{');
    const end = unwrapped.lastIndexOf('}');
    const candidate =
      start !== -1 && end > start ? unwrapped.slice(start, end + 1) : unwrapped;

    try {
      const parsed: unknown = JSON.parse(candidate);
      return parsed;
    } catch {
      throw new BadGatewayException('Hasil pembacaan AI bukan JSON yang valid');
    }
  }

  private sanitizeResult(
    parsed: unknown,
    categoryIds: Set<string>,
    productIds: Set<string>,
  ): ScanReceiptResult {
    if (!isRecord(parsed)) {
      throw new BadGatewayException(
        'Struktur JSON hasil scan nota tidak sesuai',
      );
    }

    const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
    const items: ScannedReceiptItem[] = [];

    for (const rawItem of rawItems) {
      const sanitized = this.sanitizeItem(rawItem, categoryIds, productIds);
      if (sanitized !== null) {
        items.push(sanitized);
      }
    }

    return {
      storeName: this.parseNullableString(parsed.storeName),
      receiptDate: this.parseNullableString(parsed.receiptDate),
      items,
    };
  }

  private sanitizeItem(
    rawItem: unknown,
    categoryIds: Set<string>,
    productIds: Set<string>,
  ): ScannedReceiptItem | null {
    if (!isRecord(rawItem)) {
      return null;
    }

    const rawName = this.parseNullableString(rawItem.rawName);
    const name = this.parseNullableString(rawItem.name) ?? rawName;
    const qty = this.parseNonNegativeInt(rawItem.qty);
    const unitPrice = this.parseNonNegativeInt(rawItem.unitPrice);

    if (!name || qty === null || qty <= 0 || unitPrice === null) {
      return null;
    }

    const lineTotal = this.parseNonNegativeInt(rawItem.lineTotal);
    const rawCategoryId = this.parseNullableString(rawItem.suggestedCategoryId);
    const rawProductId = this.parseNullableString(rawItem.matchedProductId);

    const suggestedCategoryId =
      rawCategoryId !== null && categoryIds.has(rawCategoryId)
        ? rawCategoryId
        : null;
    const matchedProductId =
      rawProductId !== null && productIds.has(rawProductId)
        ? rawProductId
        : null;

    const priceCheckMismatch =
      lineTotal !== null && qty * unitPrice !== lineTotal;

    return {
      rawName: rawName ?? name,
      name,
      qty,
      unitPrice,
      lineTotal,
      suggestedCategoryId,
      matchedProductId,
      priceCheckMismatch,
    };
  }

  private parseNonNegativeInt(value: unknown): number | null {
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      return Math.round(value);
    }
    return null;
  }

  private parseNullableString(value: unknown): string | null {
    if (typeof value !== 'string') {
      return null;
    }
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  private normalizeEnvValue(raw: string | undefined, envKey: string): string {
    if (!raw) {
      return '';
    }
    const prefix = new RegExp(`^${envKey}\\s*=\\s*`, 'i');
    return raw
      .trim()
      .replace(/^['"]|['"]$/g, '')
      .replace(prefix, '')
      .trim()
      .replace(/^['"]|['"]$/g, '');
  }
}