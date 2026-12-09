/**
 * POS-80 thermal receipt printing (80mm roll, ~72mm printable width).
 */

export const THERMAL_PAPER_WIDTH_MM = 80;
export const THERMAL_PRINTABLE_WIDTH_MM = 68;

export const THERMAL_PRINT_CSS = `
  @page { size: ${THERMAL_PAPER_WIDTH_MM}mm auto; margin: 0; }
  html, body {
    margin: 0;
    padding: 0;
    background: #fff;
    color: #000;
    width: 100%;
    max-width: ${THERMAL_PAPER_WIDTH_MM}mm;
    overflow: visible;
  }
  * {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  img {
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
`;

function waitForImages(doc, timeoutMs = 2500) {
  const images = Array.from(doc.images || []);
  if (!images.length) return Promise.resolve();
  return Promise.race([
    Promise.all(
      images.map(
        (img) =>
          new Promise((resolve) => {
            if (img.complete && img.naturalWidth > 0) {
              resolve();
              return;
            }
            img.onload = () => resolve();
            img.onerror = () => resolve();
          })
      )
    ),
    new Promise((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

export function openThermalPrint(innerHtml, title = "Print", { dir, lang } = {}) {
  const printWindow = window.open("", "_blank");
  if (!printWindow) return false;
  const htmlDir =
    dir ||
    (typeof document !== "undefined" ? document.documentElement.dir : "ltr") ||
    "ltr";
  const htmlLang =
    lang ||
    (typeof document !== "undefined" ? document.documentElement.lang : "en") ||
    "en";
  printWindow.document.open();
  printWindow.document.write(`<!DOCTYPE html>
<html dir="${htmlDir}" lang="${htmlLang}">
<head>
  <meta charset="utf-8" />
  <title>${String(title).replace(/</g, "")}</title>
  <style>${THERMAL_PRINT_CSS}</style>
</head>
<body>${innerHtml}</body>
</html>`);
  printWindow.document.close();
  printWindow.focus();

  waitForImages(printWindow.document).then(() => {
    printWindow.print();
    printWindow.close();
  });
  return true;
}
