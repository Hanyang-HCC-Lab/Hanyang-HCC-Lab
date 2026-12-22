// Converts between stored news HTML and the visual editor.
// Only italic, bold, links, and line breaks are kept; everything else becomes text.
const TAGS = { I: "i", EM: "i", B: "b", STRONG: "b" };
const BLOCKS = new Set(["DIV", "P", "LI"]);

// Existing news stores a bare "&", so escape it only where it would read as an entity.
export const escapeText = (text) => text
  .replace(/\u00a0/g, " ")
  .replace(/&(?=#?\w+;)/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;");

export function toWebAddress(value) {
  const text = String(value || "").trim();
  if (!text || /\s/.test(text)) return "";
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`);
    if (url.protocol === "mailto:") return url.href;
    return ["http:", "https:"].includes(url.protocol) && url.hostname.includes(".") ? url.href : "";
  } catch {
    return "";
  }
}

export function serialize(root) {
  const walk = (node) => [...node.childNodes].map((child) => {
    if (child.nodeType === Node.TEXT_NODE) return escapeText(child.data).replace(/\n/g, "<br>");
    if (child.nodeType !== Node.ELEMENT_NODE || ["SCRIPT", "STYLE"].includes(child.tagName)) return "";
    if (child.tagName === "BR") return "<br>";
    const inner = walk(child);
    if (!inner) return "";
    if (BLOCKS.has(child.tagName) && child.previousSibling) return `<br>${inner}`;
    if (TAGS[child.tagName]) return `<${TAGS[child.tagName]}>${inner}</${TAGS[child.tagName]}>`;
    const href = child.tagName === "A" ? child.getAttribute("href") : "";
    if (toWebAddress(href)) {
      const safe = href.replace(/&(?=#?\w+;)/g, "&amp;").replace(/'/g, "%27").replace(/</g, "%3C");
      return `<a href='${safe}' target='_blank' rel='noopener noreferrer'>${inner}</a>`;
    }
    return inner;
  }).join("");
  return walk(root).replace(/(<br>|\s)+$/, "");
}

export const sanitize = (html) => serialize(new DOMParser().parseFromString((html || "").replace(/\s*\n\s*/g, " "), "text/html").body);

export function paperSentence(paper) {
  const title = escapeText(String(paper.title || "").trim().replace(/\.$/, ""));
  const venue = String(paper.venue || "").trim().replace(/\.$/, "");
  const short = venue.match(/\(([^()]+)\)$/)?.[1];
  return `Our paper <i>"${title}"</i> has been accepted to ${escapeText(short ? `${short} ${paper.year}` : venue)}.`;
}
