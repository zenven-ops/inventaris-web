import {
  BadGatewayException,
  GatewayTimeoutException,
  HttpStatus,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { AiService } from './ai.service.js';

function buildGeminiResponse(
  parts: Array<{ text: string; thought?: boolean }>,
  status = 200,
): Response {
  const payload = {
    candidates: [
      {
        content: {
          parts,
        },
      },
    ],
  };

  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('AiService', () => {
  let service: AiService;
  let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;
  let configMap: Map<string, string>;
  let mockPrisma: {
    category: { findMany: ReturnType<typeof vi.fn> };
    product: { findMany: ReturnType<typeof vi.fn> };
  };

  const sampleFile = {
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    mimetype: 'image/jpeg',
  };

  const mockCategories = [
    { id: 'cat-makanan', name: 'Makanan' },
    { id: 'cat-minuman', name: 'Minuman' },
  ];

  const mockProducts = [
    {
      id: 'prod-indomie',
      name: 'Indomie Goreng',
      sku: 'MKN-001',
      stock: 10,
      price: 3500,
    },
  ];

  beforeEach(async () => {
    configMap = new Map<string, string>([
      ['GEMINI_API_KEY', 'test-api-key'],
      ['GEMINI_MODEL', 'gemini-flash-test'],
    ]);

    mockPrisma = {
      category: {
        findMany: vi.fn().mockResolvedValue(mockCategories),
      },
      product: {
        findMany: vi.fn().mockResolvedValue(mockProducts),
      },
    };

    const mockConfig = {
      get: vi.fn((key: string) => configMap.get(key)),
    };

    fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ConfigService, useValue: mockConfig },
      ],
    }).compile();

    service = module.get<AiService>(AiService);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('berhasil memparsing nota valid dan memvalidasi ID dari database', async () => {
    const aiOutput = {
      storeName: 'Toko Sumber Rezeki',
      receiptDate: '2026-12-21',
      items: [
        {
          rawName: 'INDM GRG 85G',
          name: 'Indomie Goreng 85g',
          qty: 4,
          unitPrice: 3500,
          lineTotal: 14000,
          suggestedCategoryId: 'cat-makanan',
          matchedProductId: 'prod-indomie',
        },
      ],
    };

    fetchMock.mockResolvedValue(
      buildGeminiResponse([
        { text: 'catatan penalaran internal', thought: true },
        { text: '```json\n' + JSON.stringify(aiOutput) + '\n```' },
      ]),
    );

    const result = await service.scanReceipt(sampleFile);

    expect(result).toEqual({
      storeName: 'Toko Sumber Rezeki',
      receiptDate: '2026-12-21',
      items: [
        {
          rawName: 'INDM GRG 85G',
          name: 'Indomie Goreng 85g',
          qty: 4,
          unitPrice: 3500,
          lineTotal: 14000,
          suggestedCategoryId: 'cat-makanan',
          matchedProductId: 'prod-indomie',
          priceCheckMismatch: false,
        },
      ],
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const firstCall = fetchMock.mock.calls.at(0);
    expect(firstCall).toBeDefined();
    if (firstCall) {
      expect(firstCall[0]).toBe(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-test:generateContent',
      );
      expect(firstCall[1]?.method).toBe('POST');
      expect(new Headers(firstCall[1]?.headers).get('x-goog-api-key')).toBe(
        'test-api-key',
      );
    }
  });

  it('menyanitasi output AI: buang ID palsu, baris tidak valid, dan tandai selisih harga', async () => {
    const aiOutput = {
      storeName: '   ',
      receiptDate: null,
      items: [
        {
          rawName: 'TEH BOTOL',
          name: 'Teh Botol',
          qty: 3,
          unitPrice: 5000,
          lineTotal: 20000,
          suggestedCategoryId: 'cat-ngarang',
          matchedProductId: 'prod-ngarang',
        },
        {
          rawName: 'BARIS NOL',
          name: 'Baris Qty Nol',
          qty: 0,
          unitPrice: 5000,
          lineTotal: 0,
          suggestedCategoryId: null,
          matchedProductId: null,
        },
        {
          rawName: 'HARGA STRING',
          name: 'Harga Format Salah',
          qty: 2,
          unitPrice: '3.500',
          lineTotal: 7000,
          suggestedCategoryId: null,
          matchedProductId: null,
        },
      ],
    };

    fetchMock.mockResolvedValue(
      buildGeminiResponse([{ text: JSON.stringify(aiOutput) }]),
    );

    const result = await service.scanReceipt(sampleFile);

    expect(result).toEqual({
      storeName: null,
      receiptDate: null,
      items: [
        {
          rawName: 'TEH BOTOL',
          name: 'Teh Botol',
          qty: 3,
          unitPrice: 5000,
          lineTotal: 20000,
          suggestedCategoryId: null,
          matchedProductId: null,
          priceCheckMismatch: true,
        },
      ],
    });
  });

  it('melempar ServiceUnavailableException jika GEMINI_API_KEY kosong tanpa memanggil DB atau API', async () => {
    configMap.delete('GEMINI_API_KEY');

    await expect(service.scanReceipt(sampleFile)).rejects.toThrow(
      ServiceUnavailableException,
    );
    expect(mockPrisma.category.findMany).not.toHaveBeenCalled();
    expect(mockPrisma.product.findMany).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('melempar status 429 jika kuota layanan AI penuh', async () => {
    fetchMock.mockResolvedValue(new Response('rate limited', { status: 429 }));

    await expect(service.scanReceipt(sampleFile)).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    });
  });

  it('melempar GatewayTimeoutException jika koneksi ke layanan AI timeout', async () => {
    const timeoutError = new Error('The operation timed out.');
    timeoutError.name = 'TimeoutError';
    fetchMock.mockRejectedValue(timeoutError);

    await expect(service.scanReceipt(sampleFile)).rejects.toThrow(
      GatewayTimeoutException,
    );
  });

  it('melempar BadGatewayException jika teks dari AI bukan JSON valid', async () => {
    fetchMock.mockResolvedValue(
      buildGeminiResponse([{ text: 'ini bukan format json' }]),
    );

    await expect(service.scanReceipt(sampleFile)).rejects.toThrow(
      BadGatewayException,
    );
  });

  it('menormalisasi GEMINI_API_KEY dan GEMINI_MODEL dari kutip, prefix KEY=, dan models/', async () => {
    configMap.set('GEMINI_API_KEY', '"GEMINI_API_KEY=clean-key"');
    configMap.set('GEMINI_MODEL', 'GEMINI_MODEL=models/gemini-3.5-flash-lite');

    fetchMock.mockResolvedValue(
      buildGeminiResponse([
        {
          text: JSON.stringify({
            storeName: null,
            receiptDate: null,
            items: [],
          }),
        },
      ]),
    );

    await service.scanReceipt(sampleFile);

    const firstCall = fetchMock.mock.calls.at(0);
    expect(firstCall?.[0]).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
    );
    expect(new Headers(firstCall?.[1]?.headers).get('x-goog-api-key')).toBe(
      'clean-key',
    );
  });

  it('melempar ServiceUnavailableException jika Gemini membalas 400 API_KEY_INVALID', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: 400,
            message: 'API key not valid.',
            details: [{ reason: 'API_KEY_INVALID' }],
          },
        }),
        { status: 400 },
      ),
    );

    await expect(service.scanReceipt(sampleFile)).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});