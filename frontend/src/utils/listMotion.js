// 필터를 바꿀 때 목록이 한 덩어리처럼 이어지도록 하는 전환 효과.
// - 전후 모두 화면에 보이는 항목: 원래 자리에서 새 자리로 미끄러짐
// - 화면 밖에서 들어오거나 밖으로 밀려나는 항목: 실제로 움직인 방향으로 짧게 미끄러지며 나타나거나 사라짐
// - 새로 생긴 항목은 차례로 떠오르고, 없어진 항목은 제자리에서 흐려짐
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const MOVE = 520;
const ENTER = 420;
const EXIT = 120;
// 글자가 겹쳐 보이지 않도록, 없어지는 항목이 거의 흐려진 뒤에 이동하고 나타남
const MOVE_DELAY = 70;
const ENTER_DELAY = 105;
const STAGGER = 28;
// 화면 밖을 오가는 항목이 멀리서 날아오지 않도록 이동 거리를 제한
const MAX_TRAVEL = 96;

const running = new WeakMap();
const rowsIn = (list) => [...list.querySelectorAll("[data-row]")];
const isVisible = (rect) => rect.bottom > 0 && rect.top < window.innerHeight;
const limit = (distance) => Math.max(-MAX_TRAVEL, Math.min(MAX_TRAVEL, distance));
const shift = (y) => `translateY(${y}px)`;

function play(el, from, options) {
  running.set(el, el.animate([from, { opacity: 1, transform: "none" }], { easing: EASE, fill: "backwards", ...options }));
}

// 없어진 항목은 자리를 차지하지 않는 복사본으로 짧게 흐려짐
function fadeOut(list, { el, rect, opacity }, origin, travel) {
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
  ghost
    .animate([{ opacity, transform: "none" }, { opacity: 0, transform: shift(travel) }], {
      duration: EXIT,
      easing: "ease-out",
      fill: "forwards",
    })
    .finished.then(remove, remove);
}

// 목록이 바뀌기 직전에 호출. 반환된 함수를 화면이 갱신된 직후에 호출하면 전환이 시작됨.
// follower: 목록 바로 아래에서 함께 움직일 요소 (푸터)
export function captureList(list, follower) {
  if (!list || !list.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};

  // 이전 전환이 진행 중이면 지금 보이는 위치와 투명도에서 이어감
  const measure = (el) => ({ el, rect: el.getBoundingClientRect() });
  const before = new Map();
  for (const el of rowsIn(list)) {
    const row = measure(el);
    if (isVisible(row.rect)) row.opacity = Number(getComputedStyle(el).opacity);
    before.set(el.dataset.row, row);
  }
  const followerBefore = follower && follower.getBoundingClientRect();

  return () => {
    const rows = rowsIn(list);
    [...rows, follower].forEach((el) => el && running.get(el)?.cancel());
    const origin = list.getBoundingClientRect();
    const after = new Map(rows.map((el) => [el.dataset.row, measure(el)]));

    let entering = 0;
    for (const [key, { el, rect }] of after) {
      if (!isVisible(rect)) continue;
      const old = before.get(key);
      const distance = old ? old.rect.top - rect.top : 0;
      // 태그를 눌러 맨 위로 이동한 경우 필터 영역 위를 지나가지 않게 함
      if (old && isVisible(old.rect) && old.rect.top >= origin.top - 1) {
        if (Math.abs(distance) >= 1 || old.opacity < 1) {
          play(el, { opacity: old.opacity, transform: shift(distance) }, { duration: MOVE, delay: MOVE_DELAY });
        }
      } else {
        const delay = ENTER_DELAY + Math.min(entering++, 8) * STAGGER;
        play(el, { opacity: 0, transform: shift(old ? limit(distance) : 14) }, { duration: old ? MOVE : ENTER, delay });
      }
    }

    for (const [key, row] of before) {
      if (!isVisible(row.rect) || row.rect.top < origin.top - 1) continue;
      const now = after.get(key);
      if (now && isVisible(now.rect)) continue;
      fadeOut(list, row, origin, now ? limit(now.rect.top - row.rect.top) : 0);
    }

    if (followerBefore) {
      const rect = follower.getBoundingClientRect();
      const wasVisible = isVisible(followerBefore);
      if (isVisible(rect) && Math.abs(followerBefore.top - rect.top) >= 1) {
        const distance = followerBefore.top - rect.top;
        play(follower, { opacity: wasVisible ? 1 : 0, transform: shift(wasVisible ? distance : limit(distance)) }, { duration: MOVE, delay: MOVE_DELAY });
      }
    }
  };
}
