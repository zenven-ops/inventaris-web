export interface UploadedReceiptImage {
  buffer: Buffer;
  mimetype: string;
}

export interface ScannedReceiptItem {
  rawName: string;
  name: string;
  qty: number;
  unitPrice: number;
  lineTotal: number | null;
  suggestedCategoryId: string | null;
  matchedProductId: string | null;
  priceCheckMismatch: boolean;
}

export interface ScanReceiptResult {
  storeName: string | null;
  receiptDate: string | null;
  items: ScannedReceiptItem[];
}