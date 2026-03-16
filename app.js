// Almacenamiento simple en localStorage
const STORAGE_KEYS = {
  PRODUCTS: "pharmacy_products_v1",
  SALES: "pharmacy_sales_v1",
  SESSION: "pharmacy_session_v1",
};

// Usuarios de ejemplo (NUNCA usar así en producción)
const USERS = [
  { username: "admin", password: "admin123", role: "admin" },
  { username: "venta", password: "venta123", role: "seller" },
];

const MIN_STOCK_ALERT = 5;
const DAYS_BEFORE_EXPIRY_WARNING = 30;

const state = {
  user: null,
  products: [],
  cart: [],
  ticket: null,
  sales: [],
  inventoryFilter: "all",
  newItemDirty: false,
};

// Utilidades
function loadFromStorage(key, defaultValue) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return defaultValue;
    return JSON.parse(raw);
  } catch {
    return defaultValue;
  }
}

function saveToStorage(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function showToast(message, type = "info") {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.className = "toast show";
  if (type === "danger") toast.classList.add("toast-danger");
  if (type === "success") toast.classList.add("toast-success");
  setTimeout(() => {
    toast.className = "toast";
  }, 2500);
}

function formatCurrency(value) {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    minimumFractionDigits: 0,
  }).format(value);
}

function isNearExpiry(dateStr) {
  if (!dateStr) return false;
  const today = new Date();
  const expiry = new Date(dateStr);
  const diffMs = expiry - today;
  const diffDays = diffMs / (1000 * 60 * 60 * 24);
  return diffDays <= DAYS_BEFORE_EXPIRY_WARNING;
}

function isExpired(dateStr) {
  if (!dateStr) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const expiry = new Date(dateStr);
  expiry.setHours(0, 0, 0, 0);
  return expiry < today;
}

function getTodayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// Control de acceso
function hasPermission(action) {
  if (!state.user) return false;
  if (state.user.role === "admin") return true;
  // Vendedor solo puede facturar
  if (state.user.role === "seller") {
    return action === "sell";
  }
  return false;
}

function enforcePermission(action) {
  if (!hasPermission(action)) {
    showToast("No tienes permiso para realizar esta acción.", "danger");
    return false;
  }
  return true;
}

// Inicialización
function initState() {
  state.products = loadFromStorage(STORAGE_KEYS.PRODUCTS, []);
  state.sales = loadFromStorage(STORAGE_KEYS.SALES, []);
  const sessionUser = loadFromStorage(STORAGE_KEYS.SESSION, null);
  if (sessionUser) {
    state.user = sessionUser;
  }
}

function persistState() {
  saveToStorage(STORAGE_KEYS.PRODUCTS, state.products);
  saveToStorage(STORAGE_KEYS.SALES, state.sales);
  if (state.user) saveToStorage(STORAGE_KEYS.SESSION, state.user);
  else localStorage.removeItem(STORAGE_KEYS.SESSION);
}

// Login
function setupLogin() {
  const loginPanel = document.getElementById("login-panel");
  const mainContent = document.getElementById("main-content");
  const currentUser = document.getElementById("current-user");
  const logoutBtn = document.getElementById("logout-btn");
  const form = document.getElementById("login-form");

  function renderUser() {
    if (state.user) {
      loginPanel.style.display = "none";
      mainContent.style.display = "";
      currentUser.textContent = `${state.user.username} (${state.user.role === "admin" ? "Administrador" : "Vendedor"})`;
      logoutBtn.style.display = "";
      const productForm = document.getElementById("product-form");
      productForm.querySelectorAll("input, button").forEach((el) => {
        if (el.id === "inventory-search") return;
        if (!hasPermission("inventory")) {
          if (el.tagName === "BUTTON" || el.type === "submit") {
            el.disabled = true;
          } else {
            el.disabled = true;
          }
        } else {
          el.disabled = false;
        }
      });
    } else {
      loginPanel.style.display = "";
      mainContent.style.display = "none";
      currentUser.textContent = "No autenticado";
      logoutBtn.style.display = "none";
    }
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const username = document.getElementById("username").value.trim();
    const password = document.getElementById("password").value;

    const user = USERS.find((u) => u.username === username && u.password === password);
    if (!user) {
      showToast("Usuario o contraseña incorrectos.", "danger");
      return;
    }
    state.user = { username: user.username, role: user.role };
    persistState();
    renderUser();
    showToast("Sesión iniciada.", "success");
    const posInput = document.getElementById("pos-barcode-input");
    posInput.focus();
  });

  logoutBtn.addEventListener("click", () => {
    state.user = null;
    persistState();
    renderUser();
    showToast("Sesión cerrada.", "info");
  });

  renderUser();
}

// Inventario
function validateProductForm() {
  const name = document.getElementById("product-name").value.trim();
  const barcode = document.getElementById("product-barcode").value.trim();
  const salePrice = parseFloat(document.getElementById("product-sale-price").value);
  const costPrice = parseFloat(document.getElementById("product-cost-price").value);
  const stock = parseInt(document.getElementById("product-stock").value, 10);

  let isValid = true;
  const fields = [
    { id: "product-name", value: name, errorId: "error-product-name", message: "El nombre es obligatorio." },
    {
      id: "product-barcode",
      value: barcode,
      errorId: "error-product-barcode",
      message: "El código de barras es obligatorio.",
    },
  ];

  fields.forEach((f) => {
    const fieldContainer = document.getElementById(f.id).closest(".form-field");
    const errorEl = document.getElementById(f.errorId);
    if (!f.value) {
      isValid = false;
      fieldContainer.classList.add("field-error-visible");
      errorEl.textContent = f.message;
    } else {
      fieldContainer.classList.remove("field-error-visible");
      errorEl.textContent = "";
    }
  });

  if (isNaN(salePrice) || salePrice < 0) {
    isValid = false;
    const fieldContainer = document.getElementById("product-sale-price").closest(".form-field");
    const errorEl = document.getElementById("error-product-sale-price");
    fieldContainer.classList.add("field-error-visible");
    errorEl.textContent = "Precio de venta inválido.";
  } else {
    document.getElementById("product-sale-price").closest(".form-field").classList.remove("field-error-visible");
    document.getElementById("error-product-sale-price").textContent = "";
  }

  if (isNaN(costPrice) || costPrice < 0) {
    isValid = false;
    const fieldContainer = document.getElementById("product-cost-price").closest(".form-field");
    const errorEl = document.getElementById("error-product-cost-price");
    fieldContainer.classList.add("field-error-visible");
    errorEl.textContent = "Precio de costo inválido.";
  } else {
    document.getElementById("product-cost-price").closest(".form-field").classList.remove("field-error-visible");
    document.getElementById("error-product-cost-price").textContent = "";
  }

  if (isNaN(stock) || stock < 0) {
    isValid = false;
    const fieldContainer = document.getElementById("product-stock").closest(".form-field");
    const errorEl = document.getElementById("error-product-stock");
    fieldContainer.classList.add("field-error-visible");
    errorEl.textContent = "Stock inválido.";
  } else {
    document.getElementById("product-stock").closest(".form-field").classList.remove("field-error-visible");
    document.getElementById("error-product-stock").textContent = "";
  }

  return isValid;
}

function clearProductForm() {
  document.getElementById("product-id").value = "";
  document.getElementById("product-name").value = "";
  document.getElementById("product-barcode").value = "";
  document.getElementById("product-sale-price").value = "";
  document.getElementById("product-cost-price").value = "";
  document.getElementById("product-stock").value = "";
  document.getElementById("product-batch").value = "";
  document.getElementById("product-expiry").value = "";
  state.newItemDirty = false;
}

function renderInventoryTable() {
  const tbody = document.querySelector("#inventory-table tbody");
  tbody.innerHTML = "";

  const search = document.getElementById("inventory-search").value.trim().toLowerCase();
  const filtered = state.products.filter((p) => {
    if (!search) return true;
    const nameMatch = p.name.toLowerCase().includes(search);
    const barcodeMatch = p.barcode.toLowerCase().includes(search);
    return nameMatch || barcodeMatch;
  });

  filtered
    .filter((p) => {
      if (state.inventoryFilter === "out-of-stock") return p.stock === 0;
      if (state.inventoryFilter === "expiring") return isNearExpiry(p.expiryDate) || isExpired(p.expiryDate);
      return true;
    })
    .forEach((p) => {
      const tr = document.createElement("tr");
      const nearExpiry = isNearExpiry(p.expiryDate);
      const expired = isExpired(p.expiryDate);
      const lowStock = p.stock < MIN_STOCK_ALERT;

      if (expired || p.stock === 0) {
        tr.classList.add("row-critical");
      } else if (nearExpiry || lowStock) {
        tr.classList.add("row-warning");
      }

      tr.innerHTML = `
      <td>${p.id.slice(0, 6)}</td>
      <td>${p.name}</td>
      <td>${p.barcode}</td>
      <td>${p.batch || "-"}</td>
      <td>${p.expiryDate || "-"}</td>
      <td>${p.stock} ${
        p.stock === 0
          ? '<span class="badge-stock-low">(agotado)</span>'
          : lowStock
          ? '<span class="badge-stock-low">(bajo)</span>'
          : ""
      }</td>
      <td>${formatCurrency(p.salePrice)}</td>
      <td>
        <button class="btn btn-ghost btn-sm" data-edit="${p.id}">Editar</button>
        <button class="btn btn-ghost btn-sm" data-delete="${p.id}">Eliminar</button>
      </td>
    `;

      tbody.appendChild(tr);
    });

  tbody.querySelectorAll("button[data-edit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!enforcePermission("inventory")) return;
      const id = btn.getAttribute("data-edit");
      const product = state.products.find((p) => p.id === id);
      if (!product) return;
      document.getElementById("product-id").value = product.id;
      document.getElementById("product-name").value = product.name;
      document.getElementById("product-barcode").value = product.barcode;
      document.getElementById("product-sale-price").value = product.salePrice;
      document.getElementById("product-cost-price").value = product.costPrice;
      document.getElementById("product-stock").value = product.stock;
      document.getElementById("product-batch").value = product.batch || "";
      document.getElementById("product-expiry").value = product.expiryDate || "";
      // Ir al módulo de "Nuevo ítem" para editar cómodamente
      const newItemBtn = document.querySelector('.sidebar-item[data-section="new-item"]');
      if (newItemBtn) {
        newItemBtn.click();
      }
    });
  });

  tbody.querySelectorAll("button[data-delete]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!enforcePermission("inventory")) return;
      const id = btn.getAttribute("data-delete");
      state.products = state.products.filter((p) => p.id !== id);
      persistState();
      renderInventoryTable();
      showToast("Producto eliminado.", "success");
    });
  });
}

function setupInventory() {
  const form = document.getElementById("product-form");
  const clearBtn = document.getElementById("product-clear-btn");
  const searchInput = document.getElementById("inventory-search");
  const filterAllBtn = document.getElementById("filter-all");
  const filterOutBtn = document.getElementById("filter-out-of-stock");
  const filterExpiringBtn = document.getElementById("filter-expiring");
  const quickAddBtn = document.getElementById("quick-add-product");

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!enforcePermission("inventory")) return;
    if (!validateProductForm()) return;

    const id = document.getElementById("product-id").value || crypto.randomUUID();
    const name = document.getElementById("product-name").value.trim();
    const barcode = document.getElementById("product-barcode").value.trim();
    const salePrice = parseFloat(document.getElementById("product-sale-price").value);
    const costPrice = parseFloat(document.getElementById("product-cost-price").value);
    const stock = parseInt(document.getElementById("product-stock").value, 10);
    const batch = document.getElementById("product-batch").value.trim();
    const expiryDate = document.getElementById("product-expiry").value || null;

    const existingIndex = state.products.findIndex((p) => p.id === id);
    const product = { id, name, barcode, salePrice, costPrice, stock, batch, expiryDate };

    if (existingIndex >= 0) {
      state.products[existingIndex] = product;
      showToast("Producto actualizado.", "success");
    } else {
      state.products.push(product);
      showToast("Producto creado.", "success");
    }

    persistState();
    renderInventoryTable();
    clearProductForm();
  });

  clearBtn.addEventListener("click", () => {
    clearProductForm();
  });

  searchInput.addEventListener("input", () => {
    renderInventoryTable();
  });

  function setFilter(filter) {
    state.inventoryFilter = filter;
    [filterAllBtn, filterOutBtn, filterExpiringBtn].forEach((btn) => btn.classList.remove("btn-primary"));
    if (filter === "all") filterAllBtn.classList.add("btn-primary");
    if (filter === "out-of-stock") filterOutBtn.classList.add("btn-primary");
    if (filter === "expiring") filterExpiringBtn.classList.add("btn-primary");
    renderInventoryTable();
  }

  filterAllBtn.addEventListener("click", () => setFilter("all"));
  filterOutBtn.addEventListener("click", () => setFilter("out-of-stock"));
  filterExpiringBtn.addEventListener("click", () => setFilter("expiring"));

  quickAddBtn.addEventListener("click", () => {
    // Limpiar el formulario y navegar al módulo de "Nuevo ítem"
    clearProductForm();
    const newItemBtn = document.querySelector('.sidebar-item[data-section="new-item"]');
    if (newItemBtn) {
      newItemBtn.click();
    }
  });

  setFilter("all");

  renderInventoryTable();
}

// POS
function findProductByBarcode(barcode) {
  return state.products.find((p) => p.barcode === barcode);
}

function addProductToCart(product) {
  if (!product) return;
  if (product.stock <= 0) {
    showToast("No hay stock disponible para este producto.", "danger");
    return;
  }
  const existing = state.cart.find((item) => item.productId === product.id);
  if (existing) {
    if (existing.quantity + 1 > product.stock) {
      showToast("No hay suficiente stock para aumentar la cantidad.", "danger");
      return;
    }
    existing.quantity += 1;
  } else {
    state.cart.push({ productId: product.id, quantity: 1 });
  }
  renderCart();
}

function renderCart() {
  const tbody = document.querySelector("#pos-table tbody");
  tbody.innerHTML = "";
  let total = 0;

  state.cart.forEach((item) => {
    const product = state.products.find((p) => p.id === item.productId);
    if (!product) return;
    const subtotal = item.quantity * product.salePrice;
    total += subtotal;

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${product.name}</td>
      <td>
        <input type="number" min="1" max="${product.stock}" value="${item.quantity}" data-qty="${product.id}" style="width:60px;border-radius:999px;border:1px solid #cbd5e1;padding:0.15rem 0.35rem;font-size:0.8rem;" />
      </td>
      <td>${formatCurrency(product.salePrice)}</td>
      <td>${formatCurrency(subtotal)}</td>
      <td><button class="btn btn-ghost btn-sm" data-remove="${product.id}">Quitar</button></td>
    `;
    tbody.appendChild(tr);
  });

  document.getElementById("pos-total").textContent = formatCurrency(total);

  tbody.querySelectorAll("input[data-qty]").forEach((input) => {
    input.addEventListener("change", () => {
      const productId = input.getAttribute("data-qty");
      const product = state.products.find((p) => p.id === productId);
      if (!product) return;
      let q = parseInt(input.value, 10);
      if (isNaN(q) || q < 1) q = 1;
      if (q > product.stock) {
        showToast("Cantidad supera el stock disponible.", "danger");
        q = product.stock;
      }
      input.value = q;
      const item = state.cart.find((i) => i.productId === productId);
      if (item) {
        item.quantity = q;
      }
      renderCart();
    });
  });

  tbody.querySelectorAll("button[data-remove]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const productId = btn.getAttribute("data-remove");
      state.cart = state.cart.filter((i) => i.productId !== productId);
      renderCart();
    });
  });
}

function clearCart() {
  state.cart = [];
  renderCart();
}

function generateTicket(sale) {
  const lines = [];
  lines.push("        FARMACIA LA TORRE");
  lines.push("      Cel: 301 711 97 11");
  lines.push("-------------------------------");
  lines.push(`Fecha: ${sale.dateTime}`);
  lines.push("-------------------------------");
  sale.items.forEach((item) => {
    lines.push(item.name);
    lines.push(`  ${item.quantity} x ${formatCurrency(item.price)} = ${formatCurrency(item.subtotal)}`);
  });
  lines.push("-------------------------------");
  lines.push(`TOTAL: ${formatCurrency(sale.total)}`);
  lines.push("-------------------------------");
  return lines.join("\n");
}

function renderTicket() {
  const ticketText = document.getElementById("ticket-text");
  if (!state.ticket) {
    ticketText.textContent = "No hay ventas aún.";
    return;
  }
  ticketText.textContent = generateTicket(state.ticket);
}

function completeSale() {
  if (!enforcePermission("sell")) return;
  if (state.cart.length === 0) {
    showToast("No hay productos en la venta.", "danger");
    return;
  }

  let total = 0;
  const items = [];

  for (const item of state.cart) {
    const product = state.products.find((p) => p.id === item.productId);
    if (!product) continue;
    if (item.quantity > product.stock) {
      showToast("Cantidad supera el stock disponible.", "danger");
      return;
    }
    const subtotal = item.quantity * product.salePrice;
    total += subtotal;
    items.push({
      productId: product.id,
      name: product.name,
      quantity: item.quantity,
      price: product.salePrice,
      subtotal,
    });
  }

  items.forEach((item) => {
    const product = state.products.find((p) => p.id === item.productId);
    if (product) {
      product.stock -= item.quantity;
      if (product.stock < 0) product.stock = 0;
    }
  });

  const now = new Date();
  const dateStr = getTodayStr();
  const timeStr = now.toTimeString().slice(0, 8);

  const sale = {
    id: crypto.randomUUID(),
    date: dateStr,
    dateTime: `${dateStr} ${timeStr}`,
    total,
    items,
  };

  state.sales.push(sale);
  state.ticket = sale;
  persistState();
  renderInventoryTable();
  clearCart();
  renderTicket();
  showToast("Venta registrada.", "success");
}

function setupPOS() {
  const barcodeInput = document.getElementById("pos-barcode-input");
  const manualSearch = document.getElementById("pos-manual-search");
  const searchResultsContainer = document.getElementById("pos-search-results");
  const clearBtn = document.getElementById("pos-clear-btn");
  const completeBtn = document.getElementById("pos-complete-btn");
  const ticketPrintBtn = document.getElementById("ticket-print-btn");
  const scannerStatus = document.getElementById("scanner-status");

  barcodeInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const code = barcodeInput.value.trim();
      if (!code) return;
      const product = findProductByBarcode(code);
      if (!product) {
        showToast("Producto no encontrado en inventario.", "danger");
        barcodeInput.select();
        return;
      }
      addProductToCart(product);
      barcodeInput.value = "";
    }
  });

  barcodeInput.addEventListener("focus", () => {
    if (scannerStatus) scannerStatus.classList.remove("inactive");
  });

  barcodeInput.addEventListener("blur", () => {
    if (scannerStatus) scannerStatus.classList.add("inactive");
  });

  manualSearch.addEventListener("input", () => {
    const term = manualSearch.value.trim().toLowerCase();
    searchResultsContainer.innerHTML = "";
    if (!term) return;

    const results = state.products
      .filter((p) => {
        const normalizedName = p.name.toLowerCase();
        const normalizedTerm = term;
        return (
          normalizedName.includes(normalizedTerm) ||
          normalizedName.replace(/\s+/g, "").includes(normalizedTerm.replace(/\s+/g, ""))
        );
      })
      .slice(0, 8);

    if (!results.length) return;

    const list = document.createElement("div");
    list.className = "search-results-list";

    results.forEach((p) => {
      const item = document.createElement("div");
      item.className = "search-result-item";
      item.innerHTML = `
        <div>
          <div class="search-result-name">${p.name}</div>
          <div class="search-result-meta">Stock: ${p.stock} · ${p.barcode}</div>
        </div>
        <div>${formatCurrency(p.salePrice)}</div>
      `;
      item.addEventListener("click", () => {
        addProductToCart(p);
        searchResultsContainer.innerHTML = "";
        manualSearch.value = "";
        barcodeInput.focus();
      });
      list.appendChild(item);
    });

    searchResultsContainer.appendChild(list);
  });

  manualSearch.addEventListener("blur", () => {
    setTimeout(() => {
      searchResultsContainer.innerHTML = "";
    }, 200);
  });

  clearBtn.addEventListener("click", () => {
    clearCart();
  });

  completeBtn.addEventListener("click", () => {
    completeSale();
    const overlay = document.getElementById("print-confirmation");
    if (overlay) {
      overlay.classList.add("show");
      setTimeout(() => {
        overlay.classList.remove("show");
      }, 900);
    }
  });

  ticketPrintBtn.addEventListener("click", () => {
    window.print();
  });

  renderCart();
  renderTicket();

  window.addEventListener("load", () => {
    barcodeInput.focus();
    if (scannerStatus) scannerStatus.classList.remove("inactive");
  });
}

// Reportes
function generateDailyReport(dateStr) {
  const sales = state.sales.filter((s) => s.date === dateStr);
  const totalDay = sales.reduce((sum, s) => sum + s.total, 0);

  const productTotals = new Map();

  for (const sale of sales) {
    for (const item of sale.items) {
      const key = item.productId;
      const current = productTotals.get(key) || { name: item.name, quantity: 0, total: 0 };
      current.quantity += item.quantity;
      current.total += item.subtotal;
      productTotals.set(key, current);
    }
  }

  return {
    totalDay,
    productTotals: Array.from(productTotals.values()).sort((a, b) => b.quantity - a.quantity),
  };
}

function renderDailyReport(dateStr) {
  const { totalDay, productTotals } = generateDailyReport(dateStr);
  const summary = document.getElementById("report-summary");
  const tbody = document.querySelector("#report-table tbody");

  summary.textContent = `Fecha: ${dateStr} · Total vendido: ${formatCurrency(totalDay)} · Productos distintos: ${productTotals.length}`;

  tbody.innerHTML = "";
  productTotals.forEach((p) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${p.name}</td>
      <td>${p.quantity}</td>
      <td>${formatCurrency(p.total)}</td>
    `;
    tbody.appendChild(tr);
  });
}

function setupReports() {
  const reportDate = document.getElementById("report-date");
  const reportBtn = document.getElementById("report-generate-btn");

  reportDate.value = getTodayStr();

  reportBtn.addEventListener("click", () => {
    const date = reportDate.value;
    if (!date) {
      showToast("Selecciona una fecha para el reporte.", "danger");
      return;
    }
    renderDailyReport(date);
  });

  renderDailyReport(reportDate.value);
}

// Dashboard
function renderDashboard() {
  const productsCountEl = document.getElementById("dash-products-count");
  const todayTotalEl = document.getElementById("dash-today-total");
  const lowStockEl = document.getElementById("dash-low-stock");
  if (!productsCountEl || !todayTotalEl || !lowStockEl) return;

  productsCountEl.textContent = state.products.length;

  const { totalDay } = generateDailyReport(getTodayStr());
  todayTotalEl.textContent = formatCurrency(totalDay);

  const lowStockCount = state.products.filter((p) => p.stock < MIN_STOCK_ALERT).length;
  lowStockEl.textContent = lowStockCount;
}

// Inicio
document.addEventListener("DOMContentLoaded", () => {
  initState();
  setupLogin();
  setupInventory();
  setupPOS();
  setupReports();

  const sidebarButtons = document.querySelectorAll(".sidebar-item");
  const sections = document.querySelectorAll(".app-section");

  function showSection(sectionName) {
    sections.forEach((sec) => {
      const name = sec.getAttribute("data-section");
      sec.style.display = name === sectionName ? "" : "none";
    });

    if (sectionName === "pos") {
      const scanner = document.getElementById("pos-barcode-input");
      if (scanner) {
        scanner.focus();
        scanner.select();
      }
    }

    if (sectionName === "new-item") {
      const barcode = document.getElementById("product-barcode");
      if (barcode) {
        barcode.focus();
        barcode.select();
      }
    }

    if (sectionName === "inventory") {
      const search = document.getElementById("inventory-search");
      if (search) {
        search.focus();
        search.select();
      }
    }

    if (sectionName === "dashboard") {
      renderDashboard();
    }
  }

  sidebarButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetSection = btn.getAttribute("data-section");

      // Confirmación si hay cambios sin guardar en nuevo ítem
      if (state.newItemDirty && targetSection !== "new-item") {
        const leave = window.confirm("Tienes cambios sin guardar en el formulario. ¿Salir de todos modos?");
        if (!leave) return;
        clearProductForm();
      }

      sidebarButtons.forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      showSection(targetSection);
    });
  });

  // Marcar formulario de nuevo ítem como "dirty" al escribir
  const newItemInputs = document.querySelectorAll("#product-form input");
  newItemInputs.forEach((input) => {
    input.addEventListener("input", () => {
      state.newItemDirty = true;
    });
  });

  // Botón cancelar en nuevo ítem limpia y marca como no-dirty
  const clearBtn = document.getElementById("product-clear-btn");
  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      clearProductForm();
      state.newItemDirty = false;
    });
  }

  // Sección inicial
  showSection("dashboard");
});

