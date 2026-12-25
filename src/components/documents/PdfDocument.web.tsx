import { createElement } from "react";

/** Embed the browser's PDF viewer inside the Peyren modal; no navigation or third-party proxy. */
export default function PdfDocument({ url, title }: { url: string; title: string }) {
  return createElement("iframe", {
    src: url,
    title,
    style: { width: "100%", height: "100%", border: "none", backgroundColor: "white" },
  });
}
