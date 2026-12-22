import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { api } from "./api";
import type {
  Category,
  Product,
  ProductInput,
  ReceiptDraftItem,
  ReceiptDraftMode,
  ScannedReceiptItem,
  ScanReceiptResult,
} from "./types";

interface ReceiptScannerProps {
  categories: Category[];
  onSaved: () => Promise<void>;
}

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_FILE_SIZE = 5 * 1024 * 1024;

const rupiah = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

function toMessage(e: unknown): string {
  return e instanceof Error ? e.message : "Terjadi kesalahan";
}

function buildDraftItems(
  items: ScannedReceiptItem[],
  productMap: Map<string, Product>,
): ReceiptDraftItem[] {
  const stamp = Date.now();
  return items.map((item, index) => {
    const matchedProduct = item.matchedProductId
      ? productMap.get(item.matchedProductId)
      : undefined;
    const mode: ReceiptDraftMode = matchedProduct ? "restock" : "new";

    return {
      draftId: `draft-${stamp}-${index}`,
      selected: true,
      mode,
      matchedProductId: matchedProduct?.id ?? "",
      categoryId: item.suggestedCategoryId ?? matchedProduct?.categoryId ?? "",
      rawName: item.rawName,
      name: item.name,
      sku: "",
      qty: item.qty,
      unitPrice: item.unitPrice,
      lineTotal: item.lineTotal,
      priceCheckMismatch: item.priceCheckMismatch,
      minStock: 5,
      updatePrice: false,
    };
  });
}

function parseNonNegativeNumber(raw: string): number {
  if (raw === "") return 0;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

function ReceiptScanner({ categories, onSaved }: ReceiptScannerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [scanMeta, setScanMeta] = useState<Pick<
    ScanReceiptResult,
    "storeName" | "receiptDate"
  > | null>(null);
  const [catalogProducts, setCatalogProducts] = useState<Product[]>([]);
  const [drafts, setDrafts] = useState<ReceiptDraftItem[]>([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  function replacePreviewUrl(nextUrl: string | null) {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    previewUrlRef.current = nextUrl;
    setPreviewUrl(nextUrl);
  }

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  function resetAll() {
    setSelectedFile(null);
    replacePreviewUrl(null);
    setScanMeta(null);
    setDrafts([]);
    setError("");
    setSuccess("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setError("");
    setSuccess("");
    setScanMeta(null);
    setDrafts([]);

    if (!file) {
      setSelectedFile(null);
      replacePreviewUrl(null);
      return;
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      setSelectedFile(null);
      replacePreviewUrl(null);
      e.target.value = "";
      setError("Format file harus JPG, PNG, atau WebP.");
      return;
    }

    if (file.size > MAX_FILE_SIZE) {
      setSelectedFile(null);
      replacePreviewUrl(null);
      e.target.value = "";
      setError("Ukuran file maksimal 5 MB.");
      return;
    }

    setSelectedFile(file);
    replacePreviewUrl(URL.createObjectURL(file));
  }

  async function handleScan() {
    if (!selectedFile) return;
    setScanning(true);
    setError("");
    setSuccess("");
    setScanMeta(null);
    setDrafts([]);

    try {
      const [result, freshProducts] = await Promise.all([
        api.scanReceipt(selectedFile),
        api.getProducts({}),
      ]);
      const productMap = new Map(freshProducts.map((p) => [p.id, p]));
      setCatalogProducts(freshProducts);
      setScanMeta({
        storeName: result.storeName,
        receiptDate: result.receiptDate,
      });

      const nextDrafts = buildDraftItems(result.items, productMap);
      setDrafts(nextDrafts);
      if (nextDrafts.length === 0) {
        setError(
          "Tidak ada item barang yang terdeteksi dari nota ini. Coba foto yang lebih jelas.",
        );
      }
    } catch (err) {
      setError(toMessage(err));
    } finally {
      setScanning(false);
    }
  }

  function updateDraft(draftId: string, patch: Partial<ReceiptDraftItem>) {
    setDrafts((prev) =>
      prev.map((item) =>
        item.draftId === draftId ? { ...item, ...patch } : item,
      ),
    );
  }

  function handleModeChange(row: ReceiptDraftItem, nextMode: ReceiptDraftMode) {
    if (nextMode === "restock") {
      updateDraft(row.draftId, { mode: "restock" });
      return;
    }
    const existing = catalogProducts.find((p) => p.id === row.matchedProductId);
    updateDraft(row.draftId, {
      mode: "new",
      categoryId: row.categoryId || existing?.categoryId || "",
      updatePrice: false,
    });
  }

  function removeDraft(draftId: string) {
    setDrafts((prev) => prev.filter((item) => item.draftId !== draftId));
  }

  function toggleAll(checked: boolean) {
    setDrafts((prev) => prev.map((item) => ({ ...item, selected: checked })));
  }

  function validateSelected(
    selectedRows: ReceiptDraftItem[],
    productMap: Map<string, Product>,
  ): string | null {
    const seenNewSkus = new Set<string>();

    for (const row of selectedRows) {
      const label = row.name.trim() || row.rawName;

      if (!Number.isInteger(row.qty) || row.qty < 1) {
        return `Qty untuk "${label}" harus bilangan bulat minimal 1.`;
      }
      if (!Number.isFinite(row.unitPrice) || row.unitPrice < 0) {
        return `Harga untuk "${label}" tidak boleh negatif.`;
      }

      if (row.mode === "restock") {
        if (!row.matchedProductId || !productMap.has(row.matchedProductId)) {
          return `Pilih produk lama tujuan restock untuk "${label}".`;
        }
        continue;
      }

      if (!row.name.trim()) {
        return `Nama produk baru untuk "${row.rawName}" wajib diisi.`;
      }
      const normalizedSku = row.sku.trim().toLowerCase();
      if (!normalizedSku) {
        return `SKU wajib diisi untuk produk baru "${label}".`;
      }
      if (seenNewSkus.has(normalizedSku)) {
        return `SKU "${row.sku.trim()}" duplikat di daftar preview.`;
      }
      seenNewSkus.add(normalizedSku);

      if (!row.categoryId) {
        return `Pilih kategori untuk produk baru "${label}".`;
      }
      if (!Number.isInteger(row.minStock) || row.minStock < 0) {
        return `Batas stok menipis untuk "${label}" harus bilangan bulat minimal 0.`;
      }
    }

    return null;
  }

  async function handleSaveSelected() {
    const selectedRows = drafts.filter((item) => item.selected);
    if (selectedRows.length === 0) {
      setError("Pilih minimal satu item untuk disimpan.");
      return;
    }

    const workingProducts = new Map(catalogProducts.map((p) => [p.id, p]));
    const validationError = validateSelected(selectedRows, workingProducts);
    if (validationError) {
      setError(validationError);
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    const succeededIds = new Set<string>();
    const failures: string[] = [];

    try {
      for (const row of selectedRows) {
        try {
          if (row.mode === "restock") {
            const existing = workingProducts.get(row.matchedProductId);
            if (!existing) {
              throw new Error("Produk tujuan tidak ditemukan.");
            }
            const payload: ProductInput = {
              name: existing.name,
              sku: existing.sku,
              description: existing.description ?? "",
              price: row.updatePrice ? row.unitPrice : existing.price,
              stock: existing.stock + row.qty,
              minStock: existing.minStock,
              categoryId: existing.categoryId,
            };
            const updated = await api.updateProduct(existing.id, payload);
            workingProducts.set(updated.id, updated);
          } else {
            const payload: ProductInput = {
              name: row.name.trim(),
              sku: row.sku.trim(),
              description: "",
              price: row.unitPrice,
              stock: row.qty,
              minStock: row.minStock,
              categoryId: row.categoryId,
            };
            const created = await api.createProduct(payload);
            workingProducts.set(created.id, created);
          }
          succeededIds.add(row.draftId);
        } catch (err) {
          failures.push(`${row.name.trim() || row.rawName}: ${toMessage(err)}`);
        }
      }

      setCatalogProducts(Array.from(workingProducts.values()));

      if (succeededIds.size > 0) {
        setDrafts((prev) =>
          prev.filter((item) => !succeededIds.has(item.draftId)),
        );
        setSuccess(`${succeededIds.size} item berhasil disimpan ke inventaris.`);
        try {
          await onSaved();
        } catch (err) {
          failures.push(`Gagal memuat ulang daftar: ${toMessage(err)}`);
        }
      }

      if (failures.length > 0) {
        setError(`Sebagian item gagal disimpan: ${failures.join(" | ")}`);
      }
    } finally {
      setSaving(false);
    }
  }

  const productMap = new Map(catalogProducts.map((p) => [p.id, p]));
  const selectedCount = drafts.filter((item) => item.selected).length;
  const allSelected = drafts.length > 0 && selectedCount === drafts.length;
  const busy = scanning || saving;

  return (
    <section className="card">
      <h2>Scan Nota (AI)</h2>
      <p className="muted receipt-desc">
        Unggah foto nota belanja (JPG, PNG, WebP, maks 5 MB). Periksa dan ubah
        hasilnya sebelum disimpan ke inventaris.
      </p>

      <div className="row receipt-controls">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleFileChange}
          disabled={busy}
        />
        <button
          type="button"
          onClick={handleScan}
          disabled={!selectedFile || busy}
        >
          {scanning ? "Memindai..." : "Scan Nota"}
        </button>
        {(selectedFile || drafts.length > 0) && (
          <button
            type="button"
            className="secondary"
            onClick={resetAll}
            disabled={busy}
          >
            Reset
          </button>
        )}
      </div>

      {previewUrl && (
        <div className="receipt-preview">
          <img src={previewUrl} alt="Preview foto nota" />
          <div className="receipt-meta">
            <div>
              <strong>File:</strong> {selectedFile?.name}
            </div>
            {scanMeta && (
              <>
                <div>
                  <strong>Toko:</strong>{" "}
                  {scanMeta.storeName ?? "Tidak terdeteksi"}
                </div>
                <div>
                  <strong>Tanggal:</strong>{" "}
                  {scanMeta.receiptDate ?? "Tidak terdeteksi"}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="error receipt-alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError("")}>
            ×
          </button>
        </div>
      )}

      {success && (
        <div className="receipt-success">
          <span>{success}</span>
          <button type="button" onClick={() => setSuccess("")}>
            ×
          </button>
        </div>
      )}

      {drafts.length > 0 && (
        <>
          <div className="receipt-table-wrap">
            <table className="receipt-table">
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={(e) => toggleAll(e.target.checked)}
                      disabled={saving}
                      aria-label="Pilih semua item"
                    />
                  </th>
                  <th>Aksi / Produk Tujuan</th>
                  <th>Nama Barang</th>
                  <th>Detail Tambahan</th>
                  <th>Qty</th>
                  <th>Harga Satuan</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {drafts.map((row) => {
                  const matched = productMap.get(row.matchedProductId);
                  const computedTotal = row.qty * row.unitPrice;
                  return (
                    <tr key={row.draftId}>
                      <td>
                        <input
                          type="checkbox"
                          checked={row.selected}
                          onChange={(e) =>
                            updateDraft(row.draftId, {
                              selected: e.target.checked,
                            })
                          }
                          disabled={saving}
                          aria-label={`Pilih ${row.name || row.rawName}`}
                        />
                      </td>
                      <td className="receipt-col-mode">
                        <select
                          value={row.mode}
                          onChange={(e) =>
                            handleModeChange(
                              row,
                              e.target.value as ReceiptDraftMode,
                            )
                          }
                          disabled={saving}
                        >
                          <option value="new">Produk Baru</option>
                          <option value="restock">Restock Lama</option>
                        </select>
                        {row.mode === "restock" && (
                          <>
                            <select
                              value={row.matchedProductId}
                              onChange={(e) =>
                                updateDraft(row.draftId, {
                                  matchedProductId: e.target.value,
                                })
                              }
                              disabled={saving}
                            >
                              <option value="">Pilih produk lama</option>
                              {catalogProducts.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name} ({p.sku})
                                </option>
                              ))}
                            </select>
                            {matched && (
                              <span className="receipt-hint">
                                Stok: {matched.stock} →{" "}
                                {matched.stock + row.qty}
                              </span>
                            )}
                          </>
                        )}
                      </td>
                      <td className="receipt-col-name">
                        <input
                          value={row.name}
                          onChange={(e) =>
                            updateDraft(row.draftId, { name: e.target.value })
                          }
                          disabled={saving || row.mode === "restock"}
                          placeholder="Nama produk"
                        />
                        <span className="receipt-hint">
                          Nota: {row.rawName}
                        </span>
                        {row.priceCheckMismatch && (
                          <span className="badge receipt-warn">
                            Cek hitung nota
                            {row.lineTotal !== null
                              ? ` (${rupiah.format(row.lineTotal)})`
                              : ""}
                          </span>
                        )}
                      </td>
                      <td className="receipt-col-detail">
                        {row.mode === "new" ? (
                          <>
                            <input
                              value={row.sku}
                              onChange={(e) =>
                                updateDraft(row.draftId, {
                                  sku: e.target.value,
                                })
                              }
                              disabled={saving}
                              placeholder="SKU wajib"
                            />
                            <select
                              value={row.categoryId}
                              onChange={(e) =>
                                updateDraft(row.draftId, {
                                  categoryId: e.target.value,
                                })
                              }
                              disabled={saving}
                            >
                              <option value="">Pilih kategori</option>
                              {categories.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                            <label className="receipt-mini-field">
                              Min. stok
                              <input
                                type="number"
                                min={0}
                                value={row.minStock}
                                onChange={(e) =>
                                  updateDraft(row.draftId, {
                                    minStock: Math.trunc(
                                      parseNonNegativeNumber(e.target.value),
                                    ),
                                  })
                                }
                                disabled={saving}
                              />
                            </label>
                          </>
                        ) : (
                          <>
                            <span className="receipt-hint">
                              {matched
                                ? `${matched.sku} • ${matched.category.name}`
                                : "Belum memilih produk"}
                            </span>
                            {matched && (
                              <span className="receipt-hint">
                                Harga lama: {rupiah.format(matched.price)}
                              </span>
                            )}
                            <label className="check receipt-hint">
                              <input
                                type="checkbox"
                                checked={row.updatePrice}
                                onChange={(e) =>
                                  updateDraft(row.draftId, {
                                    updatePrice: e.target.checked,
                                  })
                                }
                                disabled={saving}
                              />
                              Perbarui harga
                            </label>
                          </>
                        )}
                      </td>
                      <td className="receipt-col-num">
                        <input
                          type="number"
                          min={1}
                          value={row.qty}
                          onChange={(e) =>
                            updateDraft(row.draftId, {
                              qty: Math.trunc(
                                parseNonNegativeNumber(e.target.value),
                              ),
                            })
                          }
                          disabled={saving}
                        />
                      </td>
                      <td className="receipt-col-num">
                        <input
                          type="number"
                          min={0}
                          value={row.unitPrice}
                          onChange={(e) =>
                            updateDraft(row.draftId, {
                              unitPrice: parseNonNegativeNumber(e.target.value),
                            })
                          }
                          disabled={saving}
                        />
                        <span className="receipt-hint">
                          Subtotal: {rupiah.format(computedTotal)}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="danger"
                          onClick={() => removeDraft(row.draftId)}
                          disabled={saving}
                        >
                          Hapus
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="row receipt-footer">
            <span className="muted">
              {selectedCount} dari {drafts.length} item dipilih
            </span>
            <button
              type="button"
              onClick={handleSaveSelected}
              disabled={selectedCount === 0 || busy}
            >
              {saving ? "Menyimpan..." : `Simpan Terpilih (${selectedCount})`}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

export default ReceiptScanner;