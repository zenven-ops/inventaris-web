export interface Category {
  id: string;
  name: string;
  _count?: { products: number };
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  description: string | null;
  price: number;
  stock: number;
  minStock: number;
  categoryId: string;
  category: Category;
}

export interface ProductInput {
  name: string;
  sku: string;
  description: string;
  price: number;
  stock: number;
  minStock: number;
  categoryId: string;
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

export type ReceiptDraftMode = 'restock' | 'new';

export interface ReceiptDraftItem {
  draftId: string;
  selected: boolean;
  mode: ReceiptDraftMode;
  matchedProductId: string;
  categoryId: string;
  rawName: string;
  name: string;
  sku: string;
  qty: number;
  unitPrice: number;
  lineTotal: number | null;
  priceCheckMismatch: boolean;
  minStock: number;
  updatePrice: boolean;
}