import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import axios from "axios";
import useAdd from "../../../../api/useAdd";
import useFetchObjects from "../../../../api/useFetchObjects";
import { API_BASE_URL } from "../../../../config/env";
import { useAuth } from "../../../../context/AuthContext";
import AddCustomerDialog from "../AddCustomerDialog";
import SalesPrint from "../SalesPrint";
import { openThermalPrint } from "../../../../utils/thermalPrint";
import { calculatePricedLineTotal, quantityPayload } from "../../../../utils/measurementConversion";
import { computeSaleTotals } from "../../../../utils/saleDiscount";
import { formatShopMoney } from "@/config/shopConfig";
import { shopLogoUrl } from "@/components/print/ThermalReceipt";
import "./pos.css";

const asList = (data) => (Array.isArray(data) ? data : data?.results || []);
const newLineId = () => Date.now() + Math.random();

const CAT_COLORS = [
  "#1d4f91",
  "#0f766e",
  "#b45309",
  "#7c3aed",
  "#be123c",
  "#0369a1",
  "#3f6212",
  "#9a3412",
  "#4338ca",
  "#0e7490",
  "#a16207",
  "#6d28d9",
];

const colorForCategory = (id) => {
  if (id == null || id === "all") return "#334155";
  const n = Math.abs(Number(id) || 0);
  return CAT_COLORS[n % CAT_COLORS.length];
};

export default function PosSalePage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const auth = useAuth();
  const token = auth?.user?.token;
  const barcodeRef = useRef(null);
  const printRef = useRef(null);
  const autoPrintRef = useRef(false);
  const barcodeBusyRef = useRef(false);

  const [now, setNow] = useState(() => new Date());
  const [categoryId, setCategoryId] = useState("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [barcode, setBarcode] = useState("");
  const [cart, setCart] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [keypad, setKeypad] = useState("");
  const [keyMode, setKeyMode] = useState("qty");
  const [customerId, setCustomerId] = useState("");
  const [paymentAccount, setPaymentAccount] = useState(null);
  const [discountAmount, setDiscountAmount] = useState("");
  const [discountPercent, setDiscountPercent] = useState("");
  const [discountSource, setDiscountSource] = useState("amount");
  const [receivedAmount, setReceivedAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [messages, setMessages] = useState([]);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [completedSale, setCompletedSale] = useState(null);

  const inventoryEndpoint = useMemo(() => {
    const params = new URLSearchParams();
    params.set("in_stock", "true");
    if (categoryId !== "all") params.set("category", String(categoryId));
    if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
    return `inventory/?${params.toString()}`;
  }, [categoryId, debouncedSearch]);

  const { data: inventoryData, isLoading: stockLoading, refetch: refetchInventory } =
    useFetchObjects(
      ["inventory", "pos", categoryId, debouncedSearch],
      inventoryEndpoint,
      token
    );
  const { data: categoryData } = useFetchObjects(["category"], "category/", token);
  const { data: customersData, refetch: refetchCustomers } = useFetchObjects(
    ["customers"],
    "customers/",
    token
  );
  const { data: accountsData } = useFetchObjects(
    ["accounting-accounts"],
    "accounting/accounts/?page_size=500",
    token
  );

  const stock = useMemo(() => asList(inventoryData), [inventoryData]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(timer);
  }, [search]);
  const categories = useMemo(() => asList(categoryData), [categoryData]);
  const customers = useMemo(() => asList(customersData), [customersData]);
  const cashBankAccounts = useMemo(() => {
    const cashBank = asList(accountsData).filter(
      (a) => a?.role === "CASH" || a?.role === "BANK"
    );
    const afn = cashBank.filter((a) => !a?.currency || a.currency === "AFN");
    return afn.length ? afn : cashBank;
  }, [accountsData]);

  const { handleAdd, reset: resetAddSale, loading, isSuccess, responseData: createdSale } =
    useAdd("sales", token, null, t("sales.addSuccess"), t("sales.addError"));
  const {
    handleAdd: handleAddCustomerApi,
    loading: customerLoading,
    isSuccess: customerSuccess,
    responseData: newCustomerData,
  } = useAdd("customers", token, "", t("customer.addSuccess"), t("customer.addError"));

  const notify = useCallback((message, severity = "info") => {
    const id = Date.now() + Math.random();
    setMessages((prev) => [...prev, { id, message, severity }]);
    setTimeout(() => {
      setMessages((prev) => prev.filter((m) => m.id !== id));
    }, 3500);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!cashBankAccounts.length) return;
    setPaymentAccount((prev) => {
      if (prev) return prev;
      return (
        cashBankAccounts.find((a) => String(a.code) === "1000") ||
        cashBankAccounts[0]
      );
    });
  }, [cashBankAccounts]);

  useEffect(() => {
    if (isSuccess && createdSale && typeof createdSale === "object" && createdSale.id) {
      setCompletedSale(createdSale);
      autoPrintRef.current = true;
    }
  }, [isSuccess, createdSale]);

  useEffect(() => {
    if (!completedSale || !autoPrintRef.current) return;
    const timer = setTimeout(() => {
      if (!printRef.current) return;
      openThermalPrint(
        printRef.current.innerHTML,
        `چاپ بل فروش - #${completedSale.id}`,
        { dir: "rtl", lang: "fa" }
      );
      autoPrintRef.current = false;
    }, 350);
    return () => clearTimeout(timer);
  }, [completedSale]);

  useEffect(() => {
    if (customerSuccess && newCustomerData?.id) {
      setCustomerOpen(false);
      setCustomerId(String(newCustomerData.id));
      refetchCustomers();
      notify(t("customer.createdSuccessfully"), "success");
    }
  }, [customerSuccess, newCustomerData, refetchCustomers, notify, t]);

  const selectedCustomer = customers.find((c) => String(c.id) === String(customerId));
  const walkIn = !customerId;
  const selectedLine = cart.find((line) => line.id === selectedId);

  const subtotal = useMemo(
    () =>
      cart.reduce(
        (sum, line) => sum + calculatePricedLineTotal(line, line.sale_price),
        0
      ),
    [cart]
  );
  const totals = useMemo(
    () => computeSaleTotals(subtotal, discountAmount, discountPercent, discountSource),
    [subtotal, discountAmount, discountPercent, discountSource]
  );

  useEffect(() => {
    if (walkIn) {
      setReceivedAmount(totals.total.toFixed(2));
      return;
    }
    setReceivedAmount((prev) => {
      if (prev === "" || Number.parseFloat(prev) === 0) return totals.total.toFixed(2);
      return prev;
    });
  }, [walkIn, totals.total]);

  const receivedNumeric = walkIn
    ? totals.total
    : Number.parseFloat(receivedAmount || 0) || 0;
  const remaining = totals.total - receivedNumeric;

  const addProduct = useCallback(
    (inv) => {
      const name = inv.product_details?.name || t("common.product");
      const available = Number.parseFloat(inv.quantity || 0) || 0;
      if (available <= 0) {
        notify(t("pos.outOfStock", { name }), "warning");
        return;
      }
      setCart((prev) => {
        const existing = prev.find((line) => line.inventory?.id === inv.id);
        if (existing) {
          const nextQty = (Number.parseFloat(existing.quantity) || 0) + 1;
          if (nextQty > available) {
            notify(t("itemEntry.stockLimit", { available, name }), "warning");
            return prev;
          }
          setSelectedId(existing.id);
          return prev.map((line) =>
            line.id === existing.id ? { ...line, quantity: String(nextQty) } : line
          );
        }
        const line = {
          id: newLineId(),
          inventory: inv,
          quantity: "1",
          sale_price: inv.sell_price ? String(Number.parseFloat(inv.sell_price)) : "0",
        };
        setSelectedId(line.id);
        return [...prev, line];
      });
      setKeyMode("qty");
      setKeypad("");
    },
    [notify, t]
  );

  const handleBarcode = useCallback(
    async (value, { silentMiss = false } = {}) => {
      const code = String(value || "").trim();
      if (!code || barcodeBusyRef.current) return false;
      barcodeBusyRef.current = true;
      try {
        const headers = token ? { Authorization: `Token ${token}` } : {};
        const res = await axios.get(`${API_BASE_URL}/inventory/`, {
          headers,
          params: { barcode: code, in_stock: true },
        });
        const rows = asList(res.data);
        const match = rows.find(
          (row) => String(row.product_details?.barcode || "").trim() === code
        ) || rows[0];
        if (!match || String(match.product_details?.barcode || "").trim() !== code) {
          if (!silentMiss) notify(t("pos.barcodeNotFound"), "error");
          return false;
        }
        addProduct(match);
        setBarcode("");
        setSearch("");
        barcodeRef.current?.focus();
        return true;
      } catch {
        if (!silentMiss) notify(t("pos.barcodeNotFound"), "error");
        return false;
      } finally {
        barcodeBusyRef.current = false;
      }
    },
    [addProduct, notify, t, token]
  );

  useEffect(() => {
    barcodeRef.current?.focus();
  }, []);

  useEffect(() => {
    const code = barcode.trim();
    if (code.length < 3) return undefined;
    const timer = setTimeout(() => {
      handleBarcode(code, { silentMiss: true });
    }, 280);
    return () => clearTimeout(timer);
  }, [barcode, handleBarcode]);

  useEffect(() => {
    const code = debouncedSearch.trim();
    if (!/^\d{3,}$/.test(code)) return;
    handleBarcode(code, { silentMiss: true });
  }, [debouncedSearch, handleBarcode]);

  const applyKeypad = () => {
    const value = Number.parseFloat(keypad);
    if (!Number.isFinite(value)) return;
    if (keyMode === "discAmt") {
      setDiscountSource("amount");
      setDiscountAmount(String(Math.max(0, value)));
      setKeypad("");
      return;
    }
    if (keyMode === "discPct") {
      setDiscountSource("percent");
      setDiscountPercent(String(Math.min(100, Math.max(0, value))));
      setKeypad("");
      return;
    }
    if (!selectedId) {
      notify(t("pos.selectLineFirst"), "warning");
      return;
    }
    setCart((prev) =>
      prev.map((line) => {
        if (line.id !== selectedId) return line;
        if (keyMode === "price") {
          return { ...line, sale_price: String(Math.max(0, value)) };
        }
        const available = Number.parseFloat(line.inventory?.quantity || 0) || 0;
        const qty = Math.max(0, value);
        if (qty > available) {
          notify(
            t("itemEntry.stockLimit", {
              available,
              name: line.inventory?.product_details?.name,
            }),
            "warning"
          );
          return line;
        }
        return { ...line, quantity: String(qty) };
      })
    );
    setKeypad("");
  };

  const pressKey = (key) => {
    if (key === "C") {
      setKeypad("");
      return;
    }
    if (key === "OK") {
      applyKeypad();
      return;
    }
    setKeypad((prev) => {
      if (key === "." && prev.includes(".")) return prev;
      if (key === "00") return `${prev}00`.replace(/^0+(?=\d)/, "");
      const next = `${prev}${key}`;
      return next.replace(/^0+(?=\d)/, "") || (key === "." ? "0." : next);
    });
  };

  const clearSale = () => {
    setCart([]);
    setSelectedId(null);
    setDiscountAmount("");
    setDiscountPercent("");
    setReceivedAmount("");
    setNotes("");
    setKeypad("");
    setCustomerId("");
  };

  const resetSale = () => {
    clearSale();
    setCompletedSale(null);
    resetAddSale();
    refetchInventory();
    barcodeRef.current?.focus();
  };

  const completeSale = () => {
    if (!cart.length) {
      notify(t("sales.validation.addCompleteItem"), "error");
      return;
    }
    if (walkIn && receivedNumeric < totals.total) {
      notify(t("sales.validation.walkInMustPayFull"), "error");
      return;
    }
    if (receivedNumeric > 0 && !paymentAccount) {
      notify(t("sales.validation.paymentAccountRequired"), "error");
      return;
    }
    const over = cart.find((line) => {
      const qty = Number.parseFloat(line.quantity || 0);
      const available = Number.parseFloat(line.inventory?.quantity || 0);
      return qty > available;
    });
    if (over) {
      notify(
        t("sales.messages.quantitiesExceedStockFor", {
          list: over.inventory?.product_details?.name,
        }),
        "error"
      );
      return;
    }

    handleAdd({
      customer: customerId || null,
      sale_date: new Date().toISOString().split("T")[0],
      total_amount: totals.total.toFixed(2),
      discount_amount: totals.discountAmount.toFixed(2),
      discount_percent: totals.discountPercent.toFixed(2),
      received_amount: (walkIn ? totals.total : receivedNumeric).toFixed(2),
      payment_account: paymentAccount?.id || null,
      notes,
      items: cart.map((line) => ({
        inventory: line.inventory.id,
        ...quantityPayload(line.quantity),
        sale_price: Number.parseFloat(line.sale_price).toFixed(2),
      })),
    });
  };

  const printLast = () => {
    if (!printRef.current || !completedSale) {
      notify(t("pos.noBillToPrint"), "warning");
      return;
    }
    openThermalPrint(
      printRef.current.innerHTML,
      `چاپ بل فروش - #${completedSale.id}`,
      { dir: "rtl", lang: "fa" }
    );
  };

  const inquire = () => {
    const line = cart.find((l) => l.id === selectedId);
    if (!line) {
      notify(t("pos.selectLineFirst"), "warning");
      return;
    }
    notify(
      t("pos.inquiry", {
        name: line.inventory?.product_details?.name,
        stock: line.inventory?.quantity,
        price: line.sale_price,
      }),
      "info"
    );
  };

  useEffect(() => {
    const onKey = (e) => {
      if (completedSale) return;
      if (e.target?.tagName === "INPUT" || e.target?.tagName === "TEXTAREA") return;
      if (/^[0-9.]$/.test(e.key)) {
        pressKey(e.key);
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        if (keypad) applyKeypad();
        else completeSale();
      }
      if (e.key === "Escape") setKeypad("");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const locale = i18n.language === "da" ? "fa-AF" : i18n.language === "ps" ? "ps-AF" : "en-GB";
  const clock = now.toLocaleString(locale);
  const activeCategory =
    categoryId === "all"
      ? t("common.all")
      : categories.find((cat) => String(cat.id) === String(categoryId))?.name || t("pos.products");

  return (
    <div className="pos-root">
      <header className="pos-topbar">
        <img className="pos-logo" src={shopLogoUrl()} alt="" />
        <div className="pos-brand">{t("common.shortName")}</div>
        <div>{t("pos.title")}</div>
        <div className="pos-clock">{clock}</div>
        <button type="button" className="pos-top-btn" onClick={() => setHelpOpen(true)}>
          {t("pos.help")}
        </button>
        <button
          type="button"
          className="pos-top-btn"
          onClick={() => navigate("/app/sales")}
        >
          {t("pos.salesList")}
        </button>
        <button
          type="button"
          className="pos-top-btn exit"
          onClick={() => navigate("/app/dashboard")}
        >
          {t("pos.exit")}
        </button>
      </header>

      <div className="pos-main">
        <aside className="pos-panel pos-menu">
          <button
            type="button"
            className={`pos-btn pos-cat ${categoryId === "all" ? "active" : ""}`}
            style={{ background: colorForCategory("all") }}
            onClick={() => setCategoryId("all")}
          >
            {t("common.all")}
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`pos-btn pos-cat ${String(categoryId) === String(cat.id) ? "active" : ""}`}
              style={{ background: colorForCategory(cat.id) }}
              onClick={() => setCategoryId(cat.id)}
            >
              {cat.name}
            </button>
          ))}
        </aside>

        <section className="pos-panel pos-ticket">
          <div className="pos-ticket-head">
            <span>
              {t("pos.ticket")}
              {cart.length ? ` · ${cart.length}` : ""}
            </span>
            <span>
              {walkIn ? t("sales.walkInCustomer") : selectedCustomer?.name}
            </span>
          </div>
          <div className="pos-scan">
            <input
              ref={barcodeRef}
              value={barcode}
              placeholder={t("pos.scanPlaceholder")}
              onChange={(e) => setBarcode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleBarcode(barcode);
                }
              }}
              autoComplete="off"
            />
            <button type="button" className="pos-btn yellow" onClick={() => handleBarcode(barcode)}>
              PLU
            </button>
          </div>
          <div className="pos-scan">
            <input
              value={search}
              placeholder={t("pos.findProduct")}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {selectedLine ? (
            <div className="pos-selected-meta">
              <strong>{selectedLine.inventory?.product_details?.name}</strong>
              <span dir="ltr">
                {t("itemEntry.barcode")}: {selectedLine.inventory?.product_details?.barcode || "—"}
              </span>
            </div>
          ) : null}
          <div className="pos-ticket-body">
            {cart.length === 0 ? (
              <div className="pos-empty">
                <strong>{t("sales.noItemsAdded")}</strong>
                <span>{t("pos.emptyHint")}</span>
              </div>
            ) : (
              <>
              <div className="pos-line pos-line-head">
                <div>{t("receipt.item")}</div>
                <div>{t("receipt.qty")}</div>
                <div>{t("receipt.price")}</div>
                <div>{t("receipt.amount")}</div>
                <div />
              </div>
              {cart.map((line) => (
                <div
                  key={line.id}
                  className={`pos-line ${selectedId === line.id ? "selected" : ""}`}
                  onClick={() => {
                    setSelectedId(line.id);
                    setKeyMode("qty");
                  }}
                >
                  <div>
                    <div className="pos-line-name">
                      {line.inventory?.product_details?.name}
                    </div>
                    <small className={selectedId === line.id ? "pos-line-barcode" : undefined} dir={selectedId === line.id ? "ltr" : undefined}>
                      {selectedId === line.id
                        ? `${t("itemEntry.barcode")}: ${line.inventory?.product_details?.barcode || "—"}`
                        : `${t("common.quantity")}: ${line.inventory?.quantity}`}
                    </small>
                  </div>
                  <div>{line.quantity}</div>
                  <div>{formatShopMoney(line.sale_price)}</div>
                  <div>
                    {formatShopMoney(calculatePricedLineTotal(line, line.sale_price))}
                  </div>
                  <button
                    type="button"
                    className="pos-line-del"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedId(line.id);
                      setCart((prev) => prev.filter((l) => l.id !== line.id));
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
              </>
            )}
          </div>
          <div className="pos-totals">
            <div className="pos-total-row pos-total-subtotal">
              <span>{t("sales.subtotal")}</span>
              <span>{formatShopMoney(totals.subtotal)}</span>
            </div>
            <div className="pos-total-row">
              <span>{t("sales.discount")}</span>
              <span>−{formatShopMoney(totals.discountAmount)}</span>
            </div>
            <div className="pos-total-row pos-total-extra">
              <span>{t("sales.received")}</span>
              <span>{formatShopMoney(receivedNumeric)}</span>
            </div>
            <div className="pos-total-row pos-total-extra">
              <span>{t("sales.remainingAmount")}</span>
              <span>{formatShopMoney(remaining)}</span>
            </div>
            <div className="pos-total-row grand">
              <span>{t("common.total")}</span>
              <span>{formatShopMoney(totals.total)}</span>
            </div>
          </div>
        </section>
        <div className="pos-panel pos-keypad-panel">
            <div className="pos-display">{keypad || "0"}</div>
            <div className="pos-mode">
              {t(`pos.mode.${keyMode}`)} · {paymentAccount ? `${paymentAccount.code} ${paymentAccount.name}` : t("sales.paymentAccount")}
            </div>
            <div className="pos-keypad">
              {["7", "8", "9", "4", "5", "6", "1", "2", "3", "0", "00", "."].map((k) => (
                <button key={k} type="button" className="pos-btn blue" onClick={() => pressKey(k)}>
                  {k}
                </button>
              ))}
              <button type="button" className="pos-btn red" onClick={() => pressKey("C")}>
                {t("pos.clearKey")}
              </button>
              <button type="button" className="pos-btn green" onClick={() => pressKey("OK")}>
                OK
              </button>
              <button
                type="button"
                className={`pos-btn white ${keyMode === "qty" ? "active" : ""}`}
                onClick={() => setKeyMode("qty")}
              >
                {t("common.quantity")}
              </button>
            </div>
        </div>

        <section className="pos-panel pos-products-panel">
          <div className="pos-products-head">
            <strong>{activeCategory}</strong>
            <span>
              {stockLoading ? t("common.loading") : `${stock.length} ${t("pos.products")}`}
            </span>
          </div>
          <div className="pos-products">
            {stockLoading ? (
              <p className="pos-empty">{t("common.loading")}</p>
            ) : stock.length === 0 ? (
              <p className="pos-empty">{t("common.noData")}</p>
            ) : (
              stock.map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  className="pos-product"
                  style={{
                    background: colorForCategory(inv.product_details?.category),
                  }}
                  onClick={() => addProduct(inv)}
                >
                  <strong>{inv.product_details?.name}</strong>
                  <span className="pos-product-price">{formatShopMoney(inv.sell_price)}</span>
                  <span>
                    {t("common.quantity")}: {inv.quantity}
                  </span>
                  {inv.product_details?.barcode ? (
                    <span className="pos-product-barcode" dir="ltr">
                      {inv.product_details.barcode}
                    </span>
                  ) : null}
                </button>
              ))
            )}
          </div>
        </section>

        <aside className="pos-panel pos-side">
          <button type="button" className="pos-btn gray" onClick={() => setCustomerOpen(true)}>
            {t("pos.addCustomer")}
          </button>
          <select
            className="pos-select"
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
          >
            <option value="">{t("sales.walkInCustomer")}</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={`pos-btn yellow ${keyMode === "price" ? "active" : ""}`}
            onClick={() => setKeyMode("price")}
          >
            {t("common.price")}
          </button>
          <button
            type="button"
            className={`pos-btn yellow ${keyMode === "discAmt" ? "active" : ""}`}
            onClick={() => setKeyMode("discAmt")}
          >
            {t("sales.discount")}
          </button>
          <button
            type="button"
            className={`pos-btn red ${keyMode === "discPct" ? "active" : ""}`}
            onClick={() => setKeyMode("discPct")}
          >
            % {t("sales.discount")}
          </button>
          <button type="button" className="pos-btn yellow" onClick={inquire}>
            {t("pos.inquiryBtn")}
          </button>
          <button type="button" className="pos-btn red" onClick={clearSale}>
            {t("pos.clear")}
          </button>
          <button type="button" className="pos-btn green" onClick={() => setAccountOpen(true)}>
            {t("sales.paymentAccount")}
          </button>
          <button type="button" className="pos-btn white" onClick={() => setNotesOpen(true)}>
            {t("common.notes")}
          </button>
          <button
            type="button"
            className="pos-btn green"
            onClick={printLast}
            disabled={!completedSale}
          >
            {t("common.print")}
          </button>
          <button
            type="button"
            className="pos-btn yellow"
            onClick={() => navigate("/app/sales/returns/add")}
          >
            {t("sales.return")}
          </button>
          <button
            type="button"
            className="pos-btn green pos-pay"
            onClick={completeSale}
            disabled={loading || cart.length === 0}
          >
            {loading ? t("common.saving") : t("pos.cashPay")}
          </button>
        </aside>
      </div>

      <div className="pos-toast">
        {messages.map((m) => (
          <div key={m.id} className={m.severity}>
            {m.message}
          </div>
        ))}
      </div>

      {helpOpen ? (
        <div className="pos-overlay" onClick={() => setHelpOpen(false)}>
          <div className="pos-modal" onClick={(e) => e.stopPropagation()}>
            <h2>{t("pos.help")}</h2>
            <p>{t("pos.helpBody")}</p>
            <div className="pos-modal-actions">
              <button type="button" className="pos-btn green" onClick={() => setHelpOpen(false)}>
                {t("common.close")}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {notesOpen ? (
        <div className="pos-overlay" onClick={() => setNotesOpen(false)}>
          <div className="pos-modal" onClick={(e) => e.stopPropagation()}>
            <h2>{t("common.notes")}</h2>
            <textarea
              rows={4}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              style={{ width: "100%" }}
            />
            <div className="pos-modal-actions">
              <button type="button" className="pos-btn green" onClick={() => setNotesOpen(false)}>
                {t("common.close")}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {accountOpen ? (
        <div className="pos-overlay" onClick={() => setAccountOpen(false)}>
          <div className="pos-modal" onClick={(e) => e.stopPropagation()}>
            <h2>{t("sales.paymentAccount")}</h2>
            {cashBankAccounts.map((acc) => (
              <button
                key={acc.id}
                type="button"
                className={`pos-btn ${paymentAccount?.id === acc.id ? "green" : "white"}`}
                style={{ width: "100%", marginBottom: 6 }}
                onClick={() => {
                  setPaymentAccount(acc);
                  setAccountOpen(false);
                }}
              >
                {acc.code} — {acc.name}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {completedSale ? (
        <div className="pos-overlay">
          <div className="pos-modal" style={{ maxWidth: 460 }}>
            <h2>
              {t("sales.addSuccess")} #{completedSale.id}
            </h2>
            <div className="pos-bill">
              <div ref={printRef}>
                <SalesPrint sale={completedSale} />
              </div>
            </div>
            <div className="pos-modal-actions">
              <button type="button" className="pos-btn green" onClick={printLast}>
                {t("common.print")}
              </button>
              <button type="button" className="pos-btn yellow" onClick={resetSale}>
                {t("pos.newSale")}
              </button>
              <button
                type="button"
                className="pos-btn gray"
                onClick={() => navigate("/app/sales")}
              >
                {t("pos.salesList")}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <AddCustomerDialog
        open={customerOpen}
        onClose={() => setCustomerOpen(false)}
        onAddCustomer={async (data) => {
          if (!data.name.trim()) {
            notify(t("sales.messages.customerNameRequired"), "error");
            return;
          }
          await handleAddCustomerApi(data);
        }}
        loading={customerLoading}
      />
    </div>
  );
}
