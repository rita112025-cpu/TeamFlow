// =============================================================================
// 取得 textarea 內某個字元位置的座標（用來把 / 指令選單貼在游標旁）
// 做法：建立一個樣式相同的隱藏 div，把游標前的文字放進去，再量尾端 span 的位置。
// =============================================================================
const COPIED_STYLES = [
  "boxSizing",
  "width",
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "letterSpacing",
  "lineHeight",
  "textTransform",
  "wordSpacing",
  "textIndent",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "borderTopWidth",
  "borderRightWidth",
  "borderBottomWidth",
  "borderLeftWidth",
  "tabSize",
] as const;

export interface CaretCoordinates {
  top: number;
  left: number;
  height: number;
}

export function getCaretCoordinates(textarea: HTMLTextAreaElement, position: number): CaretCoordinates {
  const computed = window.getComputedStyle(textarea);
  const mirror = document.createElement("div");
  const mirrorStyle = mirror.style as unknown as Record<string, string>;
  for (const property of COPIED_STYLES) mirrorStyle[property] = computed[property];
  mirror.style.position = "absolute";
  mirror.style.visibility = "hidden";
  mirror.style.top = "0";
  mirror.style.left = "-9999px";
  mirror.style.whiteSpace = "pre-wrap";
  mirror.style.overflowWrap = "break-word";

  mirror.textContent = textarea.value.slice(0, position);
  const marker = document.createElement("span");
  marker.textContent = textarea.value.slice(position) || ".";
  mirror.appendChild(marker);
  document.body.appendChild(mirror);

  const lineHeight = Number.parseFloat(computed.lineHeight);
  const coordinates: CaretCoordinates = {
    top: marker.offsetTop + Number.parseFloat(computed.borderTopWidth) - textarea.scrollTop,
    left: marker.offsetLeft + Number.parseFloat(computed.borderLeftWidth) - textarea.scrollLeft,
    height: Number.isFinite(lineHeight) ? lineHeight : 24,
  };
  document.body.removeChild(mirror);
  return coordinates;
}
