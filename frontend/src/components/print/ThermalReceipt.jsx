import React, { forwardRef, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { SHOP_PHONES } from "@/config/shopConfig";

const FONT =
  "Tahoma, 'Segoe UI', 'Noto Naskh Arabic', 'Noto Sans Arabic', Arial, sans-serif";

const DEFAULT_ADDRESS =
  "دهن باغ زنانه، عقب مرکز تجارتی پنجشیر، غفار تاور، منزل تحتانی";

/** Absolute logo URL so thermal print windows can load the image. */
export function shopLogoUrl() {
  const base = import.meta.env.BASE_URL || "/";
  const path = `${base}image/logo.jpeg`.replace(/\/{2,}/g, "/");
  if (typeof window === "undefined") return path;
  try {
    return new URL(path, window.location.origin).href;
  } catch {
    return path;
  }
}

export function formatMoney(num) {
  return Number(num || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatQty(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return "—";
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

/**
 * POS-80 thermal receipt (80mm roll, 72mm printable width).
 * Pass `forceLang` (e.g. "da") to lock labels to that language.
 */
const ThermalReceipt = forwardRef(function ThermalReceipt(
  {
    docTitle,
    docId,
    dateLabel,
    partyLabel,
    partyName,
    partyContact,
    lines = [],
    totals = [],
    footer,
    policy,
    forceLang,
  },
  ref
) {
  const { t: tUi, i18n } = useTranslation();
  const t = useMemo(
    () => (forceLang ? i18n.getFixedT(forceLang) : tUi),
    [forceLang, i18n, tUi]
  );
  const rtl = forceLang
    ? ["da", "ps"].includes(forceLang)
    : ["da", "ps"].includes(i18n.language);

  const shopName = t("common.shortName");
  const billPhones = SHOP_PHONES.filter((p) => p !== "0777110890");
  const phone =
    billPhones.length > 0
      ? `${t("receipt.phoneLabel")}: ${billPhones.join(" — ")}`
      : "";
  const address = `${t("receipt.addressLabel")}: ${t(
    "receipt.address",
    DEFAULT_ADDRESS
  )}`;
  const itemCount = lines.length;
  const totalQty = lines.reduce((sum, r) => sum + (Number(r.qty) || 0), 0);
  const grand = totals.find((r) => r.strong);
  const restTotals = totals.filter((r) => !r.strong);

  return (
    <div
      ref={ref}
      style={{
        ...s.page,
        direction: rtl ? "rtl" : "ltr",
      }}
      lang={forceLang || i18n.language || "en"}
    >
      <header style={s.header}>
        <img
          src={shopLogoUrl()}
          alt={shopName}
          style={s.logo}
        />
        {phone ? <div style={s.shopPhone}>{phone}</div> : null}
        <div style={s.shopAddress}>{address}</div>
      </header>

      <div style={s.titleRow}>
        <span style={s.titleLine} />
        <span style={{ ...s.titleText, ...(rtl ? s.titleTextRtl : null) }}>
          {docTitle}
        </span>
        <span style={s.titleLine} />
      </div>

      <div style={s.metaGrid}>
        <MetaRow label={t("receipt.number")} value={`#${docId}`} />
        <MetaRow label={t("receipt.date")} value={dateLabel} />
      </div>
      <div style={s.metaBlock}>
        <MetaRow label={partyLabel} value={partyName} strong />
        {partyContact ? (
          <MetaRow label={t("receipt.contact")} value={partyContact} />
        ) : null}
      </div>

      <div style={{ ...s.tableHead, ...(rtl ? s.tableHeadRtl : null) }}>
        <span style={s.cIdx}>#</span>
        <span style={s.cItem}>{t("receipt.item")}</span>
        <span style={s.cQty}>{t("receipt.qty")}</span>
        <span style={s.cPrice}>{t("receipt.price")}</span>
        <span style={s.cAmt}>{t("receipt.amount")}</span>
      </div>

      {itemCount === 0 ? (
        <div style={s.empty}>—</div>
      ) : (
        lines.map((row, idx) => (
          <div
            key={row.index}
            style={{
              ...s.lineRow,
              ...(idx === itemCount - 1 ? { borderBottom: "none" } : null),
            }}
          >
            <span style={s.cIdx}>{row.index}</span>
            <span style={s.cItemName}>{row.productName}</span>
            <span style={{ ...s.cQty, ...s.num }}>{formatQty(row.qty)}</span>
            <span style={{ ...s.cPrice, ...s.num }}>{formatMoney(row.unitPrice)}</span>
            <span style={{ ...s.cAmt, ...s.num, ...s.lineTotal }}>
              {formatMoney(row.lineTotal)}
            </span>
          </div>
        ))
      )}

      <div style={s.summaryMeta}>
        <span>
          {t("receipt.items")}: <b style={s.num}>{itemCount}</b>
        </span>
        <span>
          {t("receipt.qty")}: <b style={s.num}>{formatQty(totalQty)}</b>
        </span>
      </div>

      <div style={s.totalsBox}>
        {restTotals.map((row) => (
          <div key={row.label} style={s.totalRow}>
            <span>{row.label}</span>
            <span style={s.num}>{formatMoney(row.value)}</span>
          </div>
        ))}
        {grand ? (
          <div style={s.grandTotal}>
            <span>{grand.label}</span>
            <span style={s.num}>{formatMoney(grand.value)}</span>
          </div>
        ) : null}
      </div>

      <footer style={s.footer}>
        <div style={s.thanks}>{footer || t("receipt.thankYou")}</div>
        {policy ? <div style={s.policy}>{policy}</div> : null}
        <div style={s.poweredBy} dir="ltr">
          Made with ♥ by Urooj Technology
        </div>
      </footer>

      <div style={s.cutLine}>
        <span style={s.scissors}>✂</span>
      </div>
    </div>
  );
});

function MetaRow({ label, value, strong }) {
  return (
    <div style={s.metaRow}>
      <span style={s.metaLabel}>{label}</span>
      <span style={{ ...s.metaValue, ...(strong ? s.metaValueStrong : null) }}>
        {value}
      </span>
    </div>
  );
}

/* Safe 68mm content width fits inside XP-80 (~72mm printable) in both LTR and RTL. */
const s = {
  page: {
    width: "100%",
    maxWidth: "68mm",
    margin: "0 auto",
    padding: "3mm 2mm 3mm",
    background: "#fff",
    color: "#000",
    fontFamily: FONT,
    fontSize: "10.5px",
    fontWeight: 600,
    lineHeight: 1.35,
    direction: "inherit",
    boxSizing: "border-box",
    overflow: "hidden",
  },

  /* Header */
  header: { textAlign: "center" },
  logo: {
    display: "block",
    width: "22mm",
    height: "22mm",
    maxWidth: "28mm",
    maxHeight: "28mm",
    objectFit: "contain",
    margin: "0 auto 1.5mm",
    WebkitPrintColorAdjust: "exact",
    printColorAdjust: "exact",
  },
  shopPhone: {
    marginTop: "1mm",
    fontSize: "11px",
    fontWeight: 800,
    unicodeBidi: "plaintext",
    letterSpacing: "0.04em",
  },
  shopAddress: { marginTop: "0.5mm", fontSize: "9.5px", fontWeight: 600, lineHeight: 1.3 },

  /* Title */
  titleRow: {
    display: "flex",
    alignItems: "center",
    gap: "2mm",
    margin: "3mm 0 2mm",
  },
  titleLine: { flex: 1, borderTop: "2px solid #000" },
  titleText: {
    fontSize: "13px",
    fontWeight: 900,
    textTransform: "uppercase",
    letterSpacing: "0.06em",
    whiteSpace: "nowrap",
  },
  titleTextRtl: {
    textTransform: "none",
    letterSpacing: "0",
  },

  /* Meta */
  metaGrid: {
    display: "flex",
    gap: "4mm",
  },
  metaBlock: { marginTop: "0.8mm" },
  metaRow: {
    flex: 1,
    display: "flex",
    justifyContent: "space-between",
    gap: "2mm",
    alignItems: "baseline",
    minWidth: 0,
  },
  metaLabel: {
    fontSize: "9.5px",
    fontWeight: 700,
    letterSpacing: "0.02em",
    whiteSpace: "nowrap",
  },
  metaValue: {
    fontSize: "11px",
    fontWeight: 800,
    textAlign: "end",
    wordBreak: "break-word",
    unicodeBidi: "plaintext",
  },
  metaValueStrong: { fontSize: "12px", fontWeight: 900 },

  /* Items table */
  tableHead: {
    display: "flex",
    alignItems: "center",
    gap: "0.8mm",
    background: "#000",
    color: "#fff",
    fontSize: "9px",
    fontWeight: 800,
    textTransform: "uppercase",
    letterSpacing: "0.04em",
    padding: "1.2mm 1mm",
    marginTop: "2.5mm",
    borderRadius: "0.8mm",
  },
  tableHeadRtl: {
    textTransform: "none",
    letterSpacing: "0",
  },
  cIdx: { width: "4.5mm", flexShrink: 0, textAlign: "center" },
  cItem: { flex: "1 1 auto", minWidth: 0, textAlign: "start" },
  cItemName: {
    flex: "1 1 auto",
    minWidth: 0,
    textAlign: "start",
    fontSize: "10.5px",
    fontWeight: 800,
    lineHeight: 1.25,
    wordBreak: "break-word",
  },
  cQty: { width: "7.5mm", flexShrink: 0, textAlign: "center" },
  cPrice: { width: "14mm", flexShrink: 0, textAlign: "end", fontSize: "10px" },
  cAmt: { width: "15.5mm", flexShrink: 0, textAlign: "end", fontSize: "10px" },
  lineRow: {
    display: "flex",
    alignItems: "flex-start",
    gap: "0.8mm",
    padding: "1.4mm 1mm",
    borderBottom: "1px dashed #888",
    fontVariantNumeric: "tabular-nums",
  },
  lineTotal: { fontSize: "10.5px", fontWeight: 900 },
  empty: { textAlign: "center", padding: "3mm 0", fontSize: "11px" },

  /* Summary */
  summaryMeta: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: "10px",
    fontWeight: 700,
    padding: "1.5mm 1mm 0",
  },
  totalsBox: {
    marginTop: "1.5mm",
    borderTop: "2px solid #000",
    paddingTop: "1.5mm",
  },
  totalRow: {
    display: "flex",
    justifyContent: "space-between",
    gap: "2mm",
    fontSize: "11.5px",
    fontWeight: 700,
    padding: "0.4mm 1mm",
  },
  grandTotal: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "2mm",
    background: "#000",
    color: "#fff",
    fontSize: "14px",
    fontWeight: 900,
    padding: "1.6mm 2mm",
    marginTop: "1.5mm",
    borderRadius: "0.8mm",
  },

  /* Helpers + footer */
  num: {
    fontVariantNumeric: "tabular-nums",
    fontWeight: 800,
    direction: "ltr",
    unicodeBidi: "isolate",
  },
  footer: { textAlign: "center", marginTop: "3mm" },
  thanks: { fontSize: "12px", fontWeight: 900 },
  policy: {
    marginTop: "1.2mm",
    fontSize: "9.5px",
    fontWeight: 800,
    lineHeight: 1.35,
  },
  poweredBy: {
    marginTop: "1mm",
    fontSize: "8.5px",
    fontWeight: 700,
    letterSpacing: "0.02em",
    direction: "ltr",
  },
  footMeta: {
    marginTop: "0.8mm",
    fontSize: "9px",
    fontWeight: 600,
    unicodeBidi: "plaintext",
  },
  cutLine: {
    borderTop: "1.5px dashed #000",
    marginTop: "3mm",
    position: "relative",
    height: 0,
  },
  scissors: {
    position: "absolute",
    top: "-3.2mm",
    insetInlineStart: 0,
    background: "#fff",
    paddingInlineEnd: "1mm",
    fontSize: "10px",
    lineHeight: 1,
  },
};

export default ThermalReceipt;
