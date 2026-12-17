import React, { forwardRef, useMemo } from "react";
import { useTranslation } from "react-i18next";
import ThermalReceipt from "@/components/print/ThermalReceipt";
import {
  calculateSaleLineTotal,
  getLineQuantity,
  resolveLineProduct,
} from "../../../utils/measurementConversion";

/** POS-80 thermal sale receipt — always printed in Dari for shop customers. */
const BILL_LANG = "da";

const SalesPrint = forwardRef(({ sale }, ref) => {
  const { i18n } = useTranslation();
  const t = useMemo(() => i18n.getFixedT(BILL_LANG), [i18n]);

  const bill = useMemo(() => {
    if (!sale) return null;

    const items = Array.isArray(sale.sale_items) ? sale.sale_items : [];
    const lines = items.map((item, index) => {
      const product = resolveLineProduct(item);
      const productName =
        item.inventory_details?.product_name ||
        product.name ||
        item.inventory_details?.product_details?.name ||
        t("common.product");
      return {
        index: index + 1,
        productName,
        qty: getLineQuantity(item),
        unitPrice: Number.parseFloat(item.sale_price) || 0,
        lineTotal: calculateSaleLineTotal(item),
      };
    });

    const linesSubtotal = lines.reduce((sum, row) => sum + row.lineTotal, 0);
    const discountAmount = Math.max(
      0,
      Number.parseFloat(sale.discount_amount) || 0
    );
    const discountPercent = Math.max(
      0,
      Number.parseFloat(sale.discount_percent) || 0
    );
    const storedTotal = Number.parseFloat(sale.total_amount);
    const invoiceTotal =
      lines.length > 0
        ? Math.max(0, linesSubtotal - discountAmount)
        : Number.isFinite(storedTotal)
          ? storedTotal
          : 0;
    const receivedAmount = Math.max(
      0,
      Number.parseFloat(sale.received_amount) || 0
    );
    const remainingAmount = invoiceTotal - receivedAmount;

    const dateSource = sale.created_at || sale.sale_date;
    const date = dateSource ? new Date(dateSource) : new Date();
    const datePart = date.toLocaleDateString("fa-AF");
    const timePart = date.toLocaleTimeString("fa-AF", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const currentDate = `${datePart}  ${timePart}`;

    return {
      lines,
      linesSubtotal,
      discountAmount,
      discountPercent,
      invoiceTotal,
      receivedAmount,
      remainingAmount,
      currentDate,
      customerName:
        sale.customer_details?.name || t("sales.walkInCustomer"),
      customerContact: sale.customer_details?.contact || "",
      id: sale.id || "#",
    };
  }, [sale, t]);

  if (!sale || !bill) {
    return (
      <div
        ref={ref}
        style={{
          padding: 12,
          textAlign: "center",
          fontFamily: "Tahoma, sans-serif",
          direction: "rtl",
        }}
      >
        {t("common.error")}: {t("sales.noDataToDisplay")}
      </div>
    );
  }

  const totals = [
    ...(bill.linesSubtotal > 0
      ? [{ label: t("receipt.subtotal"), value: bill.linesSubtotal }]
      : []),
    ...(bill.discountAmount > 0
      ? [
          {
            label:
              bill.discountPercent > 0
                ? `${t("receipt.discount")} (${bill.discountPercent}%)`
                : t("receipt.discount"),
            value: -bill.discountAmount,
          },
        ]
      : []),
    {
      label: t("receipt.total"),
      value: bill.invoiceTotal,
      strong: true,
    },
    {
      label: t("receipt.paid"),
      value: bill.receivedAmount,
    },
    {
      label: t("receipt.remaining"),
      value: bill.remainingAmount,
    },
  ];

  return (
    <ThermalReceipt
      ref={ref}
      forceLang={BILL_LANG}
      docTitle={t("receipt.saleBill")}
      docId={bill.id}
      dateLabel={bill.currentDate}
      partyLabel={t("receipt.customer")}
      partyName={bill.customerName}
      partyContact={bill.customerContact}
      lines={bill.lines}
      totals={totals}
      footer={t("receipt.thankYouSale")}
      policy={t("receipt.exchangePolicy")}
    />
  );
});

SalesPrint.displayName = "SalesPrint";

export default SalesPrint;
