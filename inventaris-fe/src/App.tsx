import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api } from "./api";
import AuthPage from "./AuthPage";
import ReceiptScanner from "./ReceiptScanner";
import { clearSession, getEmail, getToken, UNAUTHORIZED_EVENT } from "./auth";
import type { Category, Product, ProductInput } from "./types";
import "./App.css";
import "./auth.css";

type ProductForm = Omit<ProductInput, "price" | "stock" | "minStock"> & {
  price: string;
  stock: string;
  minStock: string;
};

const emptyForm: ProductForm = {
  name: "",
  sku: "",
  description: "",
  price: "",
  stock: "",
  minStock: "3",
  categoryId: "",
};

const rupiah = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

function toMessage(e: unknown) {
  return e instanceof Error ? e.message : "Terjadi kesalahan";
}

function toNonNegativeNumber(raw: string): number {
  const value = Number(raw);
  return raw === "" || !Number.isFinite(value) || value < 0 ? 0 : value;
}

function Inventory({
  email,
  onLogout,
}: {
  email: string | null;
  onLogout: () => void;
}) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [form, setForm] = useState<ProductForm>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [newCategory, setNewCategory] = useState("");
  const [error, setError] = useState("");

  async function loadCategories() {
    setCategories(await api.getCategories());
  }

  async function loadProducts() {
    setProducts(
      await api.getProducts({
        search,
        categoryId: filterCategory,
        lowStock: lowOnly,
      }),
    );
  }

  async function handleReceiptSaved() {
    await Promise.all([loadProducts(), loadCategories()]);
  }

  useEffect(() => {
    api
      .getCategories()
      .then(setCategories)
      .catch((e) => setError(toMessage(e)));
  }, []);

  useEffect(() => {
    api
      .getProducts({ search, categoryId: filterCategory, lowStock: lowOnly })
      .then(setProducts)
      .catch((e) => setError(toMessage(e)));
  }, [search, filterCategory, lowOnly]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    const payload: ProductInput = {
      name: form.name,
      sku: form.sku,
      description: form.description,
      price: toNonNegativeNumber(form.price),
      stock: toNonNegativeNumber(form.stock),
      minStock: toNonNegativeNumber(form.minStock),
      categoryId: form.categoryId,
    };
    try {
      if (editingId) await api.updateProduct(editingId, payload);
      else await api.createProduct(payload);
      setForm(emptyForm);
      setEditingId(null);
      await Promise.all([loadProducts(), loadCategories()]);
    } catch (err) {
      setError(toMessage(err));
    }
  }

  function startEdit(p: Product) {
    setEditingId(p.id);
    setForm({
      name: p.name,
      sku: p.sku,
      description: p.description ?? "",
      price: String(p.price),
      stock: String(p.stock),
      minStock: String(p.minStock),
      categoryId: p.categoryId,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelEdit() {
    setEditingId(null);
    setForm(emptyForm);
  }

  async function handleDeleteProduct(p: Product) {
    if (!confirm(`Hapus produk "${p.name}"?`)) return;
    setError("");
    try {
      await api.deleteProduct(p.id);
      await Promise.all([loadProducts(), loadCategories()]);
    } catch (err) {
      setError(toMessage(err));
    }
  }

  async function handleAddCategory(e: FormEvent) {
    e.preventDefault();
    if (!newCategory.trim()) return;
    setError("");
    try {
      await api.createCategory(newCategory.trim());
      setNewCategory("");
      await loadCategories();
    } catch (err) {
      setError(toMessage(err));
    }
  }

  async function handleDeleteCategory(c: Category) {
    if (!confirm(`Hapus kategori "${c.name}"?`)) return;
    setError("");
    try {
      await api.deleteCategory(c.id);
      if (filterCategory === c.id) setFilterCategory("");
      await loadCategories();
    } catch (err) {
      setError(toMessage(err));
    }
  }

  return (
    <div className="container">
      <div className="topbar">
        <h1>Inventaris Toko</h1>
        <div className="row">
          {email && <span className="muted">{email}</span>}
          <button className="secondary" onClick={onLogout}>
            Logout
          </button>
        </div>
      </div>

      {error && (
        <div className="error">
          {error}
          <button onClick={() => setError("")}>×</button>
        </div>
      )}

      <ReceiptScanner categories={categories} onSaved={handleReceiptSaved} />

      <section className="card">
        <h2>Kategori</h2>
        <form className="row" onSubmit={handleAddCategory}>
          <input
            placeholder="Nama kategori baru"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
          />
          <button type="submit">Tambah</button>
        </form>
        <div className="chips">
          {categories.map((c) => (
            <span className="chip" key={c.id}>
              {c.name} ({c._count?.products ?? 0})
              <button
                title="Hapus kategori"
                onClick={() => handleDeleteCategory(c)}
              >
                ×
              </button>
            </span>
          ))}
          {categories.length === 0 && <em>Belum ada kategori.</em>}
        </div>
      </section>

      <section className="card">
        <h2>{editingId ? "Edit Produk" : "Tambah Produk"}</h2>
        <form className="grid" onSubmit={handleSubmit}>
          <label>
            Nama
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <label>
            SKU
            <input
              required
              value={form.sku}
              onChange={(e) => setForm({ ...form, sku: e.target.value })}
            />
          </label>
          <label>
            Kategori
            <select
              required
              value={form.categoryId}
              onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
            >
              <option value="">Pilih kategori</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Harga (Rp)
            <input
              type="number"
              min={0}
              placeholder="0"
              value={form.price}
              onWheel={(e) => e.currentTarget.blur()}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
            />
          </label>
          <label>
            Stok
            <input
              type="number"
              min={0}
              placeholder="0"
              value={form.stock}
              onWheel={(e) => e.currentTarget.blur()}
              onChange={(e) => setForm({ ...form, stock: e.target.value })}
            />
          </label>
          <label>
            Batas stok menipis
            <input
              type="number"
              min={0}
              placeholder="0"
              value={form.minStock}
              onWheel={(e) => e.currentTarget.blur()}
              onChange={(e) => setForm({ ...form, minStock: e.target.value })}
            />
          </label>
          <label className="full">
            Deskripsi
            <input
              value={form.description}
              onChange={(e) =>
                setForm({ ...form, description: e.target.value })
              }
            />
          </label>
          <div className="full row">
            <button type="submit">
              {editingId ? "Simpan Perubahan" : "Tambah Produk"}
            </button>
            {editingId && (
              <button type="button" className="secondary" onClick={cancelEdit}>
                Batal
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="card">
        <h2>Daftar Produk</h2>
        <div className="row filters">
          <input
            placeholder="Cari nama produk..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
          >
            <option value="">Semua kategori</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <label className="check">
            <input
              type="checkbox"
              checked={lowOnly}
              onChange={(e) => setLowOnly(e.target.checked)}
            />
            Stok menipis saja
          </label>
        </div>

        <table>
          <thead>
            <tr>
              <th>Nama</th>
              <th>SKU</th>
              <th>Kategori</th>
              <th>Harga</th>
              <th>Stok</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td>
                <td>{p.sku}</td>
                <td>{p.category.name}</td>
                <td>{rupiah.format(p.price)}</td>
                <td>
                  {p.stock}
                  {p.stock <= p.minStock && (
                    <span className="badge">Menipis</span>
                  )}
                </td>
                <td className="actions">
                  <button className="secondary" onClick={() => startEdit(p)}>
                    Edit
                  </button>
                  <button
                    className="danger"
                    onClick={() => handleDeleteProduct(p)}
                  >
                    Hapus
                  </button>
                </td>
              </tr>
            ))}
            {products.length === 0 && (
              <tr>
                <td colSpan={6}>
                  <em>Tidak ada produk.</em>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function App() {
  const [token, setToken] = useState<string | null>(getToken);
  const [email, setEmail] = useState<string | null>(getEmail);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    function handleUnauthorized(e: Event) {
      setToken(null);
      setEmail(null);
      setNotice((e as CustomEvent<string>).detail);
    }
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () =>
      window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
  }, []);

  function handleAuthenticated(newToken: string, newEmail: string) {
    setToken(newToken);
    setEmail(newEmail);
    setNotice("");
  }

  function handleLogout() {
    clearSession();
    setToken(null);
    setEmail(null);
    setNotice("");
  }

  if (!token) {
    return <AuthPage notice={notice} onAuthenticated={handleAuthenticated} />;
  }

  return <Inventory email={email} onLogout={handleLogout} />;
}

export default App;