import { TOPICS } from "./topics";

// Every word must match somewhere in the title, authors, venue, date, year, or
// topic tags (so "VR 2024" also finds titles that say "Virtual Reality").
const labels = Object.fromEntries(TOPICS.map((topic) => [topic.key, topic.label]));
const textOf = (paper) =>
  [paper.title, paper.author, paper.venue, paper.date, paper.year, ...paper.tags.map((tag) => labels[tag])].filter(Boolean).join(" ").normalize("NFC").toLowerCase();

const cache = new WeakMap();
function searchable(paper) {
  if (!cache.has(paper)) cache.set(paper, textOf(paper));
  return cache.get(paper);
}

export const searchTerms = (query) => query.normalize("NFC").toLowerCase().split(/\s+/).filter(Boolean);

function includesTerm(text, term) {
  // Korean compounds are written without spaces, so match inside words too.
  if (/[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(term)) return text.includes(term);
  // Otherwise match from the start of a word: "chi" finds CHI, not "machine".
  for (let at = text.indexOf(term); at !== -1; at = text.indexOf(term, at + 1)) {
    if (at === 0 || !/[\p{L}\p{N}]/u.test(text[at - 1]) || !/[\p{L}\p{N}]/u.test(term[0])) return true;
  }
  return false;
}

export const matchesTerms = (paper, terms) => terms.every((term) => includesTerm(searchable(paper), term));
