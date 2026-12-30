// 필터를 바꿀 때 목록이 자연스럽게 이어지도록 하는 전환 효과.
// 전후 모두 화면에 보이는 항목은 새 자리로 미끄러지고, 나머지는 제자리에서 나타나거나 사라짐.
// 화면 밖 항목은 움직이지 않으므로 목록이 길어도 멀리서 날아오는 항목이 없음.
const EASE = "cubic-bezier(0.2, 0, 0, 1)";
const running = new WeakMap();

const rowsIn = (list) => [...list.querySelectorAll("[data-row]")];
const isVisible = (rect) => rect.bottom > 0 && rect.top < window.innerHeight;

function play(el, from, options) {
  const animation = el.animate([from, { opacity: 1, transform: "none" }], { easing: EASE, fill: "backwards", ...options });
  running.set(el, animation);
}

// 목록이 바뀌기 직전에 호출. 반환된 함수를 화면이 갱신된 직후에 호출하면 전환이 시작됨
export function captureList(list) {
  if (!list || !list.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};

  // 이전 전환이 진행 중이면 지금 보이는 위치와 투명도에서 이어감
  const before = new Map();
  for (const el of rowsIn(list)) {
    const rect = el.getBoundingClientRect();
    if (isVisible(rect)) before.set(el.dataset.row, { el, rect, opacity: Number(getComputedStyle(el).opacity) });
  }

  return () => {
    const rows = rowsIn(list);
    rows.forEach((el) => running.get(el)?.cancel());
    const origin = list.getBoundingClientRect();
    const after = rows.map((el) => ({ el, rect: el.getBoundingClientRect() }));
    const kept = new Set(rows.map((el) => el.dataset.row));

    let entering = 0;
    for (const { el, rect } of after) {
      if (!isVisible(rect)) continue;
      const old = before.get(el.dataset.row);
      if (old) {
        const distance = old.rect.top - rect.top;
        if (Math.abs(distance) < 1 && old.opacity === 1) continue;
        play(el, { opacity: old.opacity, transform: `translateY(${distance}px)` }, { duration: 380 });
      } else {
        play(el, { opacity: 0, transform: "translateY(10px)" }, { duration: 300, delay: 70 + Math.min(entering++, 8) * 25 });
      }
    }

    // 사라진 항목은 자리를 차지하지 않는 복사본으로 짧게 흐려짐
    for (const [key, { el, rect, opacity }] of before) {
      if (kept.has(key)) continue;
      const ghost = el.cloneNode(true);
      ghost.removeAttribute("data-row");
      ghost.setAttribute("aria-hidden", "true");
      ghost.inert = true;
      Object.assign(ghost.style, {
        position: "absolute",
        top: `${rect.top - origin.top}px`,
        left: `${rect.left - origin.left}px`,
        width: `${rect.width}px`,
        pointerEvents: "none",
      });
      ghost.style.setProperty("margin", "0", "important");
      list.append(ghost);
      const remove = () => ghost.remove();
      ghost.animate([{ opacity }, { opacity: 0 }], { duration: 130, easing: "ease-out", fill: "forwards" }).finished.then(remove, remove);
    }
  };
}
