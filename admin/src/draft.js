// Draft handling without any UI: what changed, how to merge, and what to publish.
export const SECTIONS = ["news", "international", "domestic", "members", "alumni", "gallery"];

export const copy = (value) => JSON.parse(JSON.stringify(value));

function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stable(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

const blank = (value) => value === "" || value === null || value === undefined;

// Clearing an input leaves "" behind. The public site expects the key to be absent.
export function cleanItem(item) {
  const next = copy(item);
  if (next.link && typeof next.link === "object") {
    Object.keys(next.link).forEach((key) => blank(next.link[key]) && delete next.link[key]);
  }
  ["acceptance_rate", "oral_acceptance_rate", "additional"].forEach((key) => {
    if (next[key] && "AR" in next[key] && blank(next[key].AR)) next[key] = {};
  });
  ["note", "description", "link", "image", "email"].forEach((key) => {
    if (next[key] === "") delete next[key];
  });
  return next;
}

export const sameItem = (a, b) => stable(cleanItem(a)) === stable(cleanItem(b));

export function listOf(state, section) {
  if (section === "members") return state.members.people;
  if (section === "alumni") return state.members.alumni;
  return state[section];
}

function setList(state, section, list) {
  if (section === "members") state.members.people = list;
  else if (section === "alumni") state.members.alumni = list;
  else state[section] = list;
}

export function isContent(state) {
  return Boolean(state?.members) && SECTIONS.every((section) => Array.isArray(listOf(state, section)));
}

const byIndex = (list) => new Map(list.map((item) => [item.index, item]));
const hasDuplicates = (list) => byIndex(list).size !== list.length;

export function diffSection(base, state, section) {
  const before = byIndex(listOf(base, section));
  const seen = new Set();
  const changes = [];
  listOf(state, section).forEach((item) => {
    const original = seen.has(item.index) ? undefined : before.get(item.index);
    seen.add(item.index);
    if (!original) changes.push({ section, kind: "added", index: item.index, item, fields: [] });
    else if (!sameItem(original, item)) {
      const [a, b] = [cleanItem(original), cleanItem(item)];
      const fields = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((key) => stable(a[key]) !== stable(b[key]));
      changes.push({ section, kind: "changed", index: item.index, item, fields });
    }
  });
  before.forEach((item, index) => {
    if (!seen.has(index)) changes.push({ section, kind: "deleted", index, item, fields: [] });
  });
  return changes;
}

export const diff = (base, state) => SECTIONS.flatMap((section) => diffSection(base, state, section));

// Insert `item` before the first following neighbour that exists in `target`.
function insertLike(target, item, source) {
  const following = source.slice(source.indexOf(item) + 1);
  const next = following.map((other) => target.findIndex((entry) => entry.index === other.index)).find((at) => at !== -1);
  if (next === undefined) target.push(item);
  else target.splice(next, 0, item);
}

function mergeSection(base, mine, theirs) {
  const conflicts = [];
  if ([base, mine, theirs].some(hasDuplicates)) return { list: mine, conflicts: [null] };
  const [baseMap, mineMap, theirMap] = [base, mine, theirs].map(byIndex);
  const list = [];
  theirs.forEach((item) => {
    const original = baseMap.get(item.index);
    const own = mineMap.get(item.index);
    if (!original) list.push(item);
    else if (!own) {
      if (sameItem(original, item)) return; // deleted here, untouched there
      conflicts.push(item.index);
      list.push(item);
    } else if (sameItem(original, own)) list.push(item);
    else {
      if (!sameItem(original, item) && !sameItem(own, item)) conflicts.push(item.index);
      list.push(own);
    }
  });
  // Edited here but deleted there: keep the edit and ask for a check.
  mine.forEach((item) => {
    const original = baseMap.get(item.index);
    if (original && !theirMap.has(item.index) && !sameItem(original, item)) {
      conflicts.push(item.index);
      insertLike(list, item, mine);
    }
  });
  // New here. If the number was also taken there, move to the next free number.
  const firstExisting = mine.findIndex((item) => baseMap.has(item.index));
  for (let at = mine.length - 1; at >= 0; at -= 1) {
    const item = mine[at];
    if (baseMap.has(item.index)) continue;
    const taken = theirMap.get(item.index);
    if (taken && sameItem(taken, item)) continue;
    if (taken) item.index = nextIndex([...list, ...mine]);
    if (at < firstExisting) list.unshift(item);
    else insertLike(list, item, mine);
  }
  return { list, conflicts };
}

export function nextIndex(list) {
  return Math.max(0, ...list.map((item) => Number(item.index) || 0)) + 1;
}

// Three-way merge: repository updates never disappear, local edits stay.
export function merge(base, mine, theirs) {
  const state = copy(theirs);
  const conflicts = [];
  SECTIONS.forEach((section) => {
    const result = mergeSection(...[base, mine, theirs].map((source) => copy(listOf(source, section))));
    if (!diffSection(base, mine, section).length) return;
    setList(state, section, result.list);
    result.conflicts.forEach((index) => conflicts.push({ section, index }));
  });
  return { state, conflicts };
}

// Publish payload: untouched items keep their exact original form.
export function finalize(base, state) {
  const next = copy(state);
  SECTIONS.forEach((section) => {
    const before = byIndex(listOf(base, section));
    setList(next, section, listOf(next, section).map((item) => {
      const original = before.get(item.index);
      return original && sameItem(original, item) ? copy(original) : cleanItem(item);
    }));
  });
  return next;
}

export function revert(base, state, change) {
  const list = listOf(state, change.section);
  const source = listOf(base, change.section);
  const original = source.find((item) => item.index === change.index);
  const at = list.findIndex((item) => item === change.item || item.index === change.index);
  if (change.kind === "added") list.splice(list.findLastIndex((item) => item.index === change.index), 1);
  else if (change.kind === "changed") list.splice(at, 1, copy(original));
  else {
    const following = source.slice(source.indexOf(original) + 1);
    const next = following.map((other) => list.findIndex((item) => item.index === other.index)).find((i) => i !== -1);
    list.splice(next ?? list.length, 0, copy(original));
  }
}
