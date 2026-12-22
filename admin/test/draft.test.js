import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { copy, diff, finalize, merge, revert } from "../src/draft.js";

const n = (index, content = `n${index}`) => ({ index, date: "Dec. 2026", content });
const make = (news) => ({ news, international: [], domestic: [], gallery: [], members: { people: [], alumni: [] } });
const ids = (state) => state.news.map((item) => item.index);

test("an untouched draft follows the repository", () => {
  const base = make([n(2), n(1)]);
  const theirs = make([n(3), n(2, "fixed"), n(1)]);
  assert.deepEqual(merge(base, copy(base), theirs), { state: theirs, conflicts: [] });
});

test("local edits and repository edits to different items are both kept", () => {
  const base = make([n(2), n(1)]);
  const { state, conflicts } = merge(base, make([n(2), n(1, "mine")]), make([n(3), n(2, "theirs"), n(1)]));
  assert.deepEqual(state.news, [n(3), n(2, "theirs"), n(1, "mine")]);
  assert.deepEqual(conflicts, []);
});

test("the same item edited on both sides is reported", () => {
  const { state, conflicts } = merge(make([n(1)]), make([n(1, "mine")]), make([n(1, "theirs")]));
  assert.equal(state.news[0].content, "mine");
  assert.deepEqual(conflicts, [{ section: "news", index: 1 }]);
});

test("two new items with the same number are both kept", () => {
  const { state } = merge(make([n(1)]), make([n(2, "mine"), n(1)]), make([n(2, "theirs"), n(1)]));
  assert.deepEqual(state.news, [n(3, "mine"), n(2, "theirs"), n(1)]);
});

test("several new items keep their order and get unique numbers", () => {
  const { state } = merge(make([n(1)]), make([n(3, "b"), n(2, "a"), n(1)]), make([n(3, "y"), n(2, "x"), n(1)]));
  assert.deepEqual(state.news.map((item) => item.content), ["b", "a", "y", "x", "n1"]);
  assert.equal(new Set(ids(state)).size, 5);
});

test("a local deletion survives, unless the repository changed that item", () => {
  const base = make([n(2), n(1)]);
  assert.deepEqual(ids(merge(base, make([n(1)]), make([n(3), n(2), n(1)])).state), [3, 1]);
  const changed = merge(base, make([n(1)]), make([n(2, "theirs"), n(1)]));
  assert.deepEqual(ids(changed.state), [2, 1]);
  assert.equal(changed.conflicts.length, 1);
});

test("each kind of change can be reverted in place", () => {
  const base = make([n(3), n(2), n(1)]);
  const state = make([n(4), n(3, "edit"), n(1)]);
  const changes = diff(base, state);
  assert.deepEqual(changes.map((change) => change.kind), ["added", "changed", "deleted"]);
  changes.forEach((change) => revert(base, state, change));
  assert.deepEqual(state, base);
});

test("cleared inputs are not published and do not count as changes", () => {
  const paper = { index: 1, title: "t", link: {}, acceptance_rate: {} };
  const base = { ...make([]), international: [paper] };
  const state = copy(base);
  state.international[0].link.paper = "";
  state.international[0].acceptance_rate.AR = "";
  assert.deepEqual(diff(base, state), []);
  assert.deepEqual(finalize(base, state), base);
  state.international[0].title = "new";
  assert.deepEqual(finalize(base, state).international[0], { ...paper, title: "new" });
});

test("the real site data round-trips without any change", () => {
  const load = (file) => JSON.parse(readFileSync(new URL(`../../frontend/src/${file}.json`, import.meta.url)));
  const base = { news: load("news"), international: load("publications"), domestic: load("publications_domestic"), members: load("members"), gallery: load("gallery") };
  assert.deepEqual(diff(base, copy(base)), []);
  assert.deepEqual(finalize(base, copy(base)), base);
  assert.deepEqual(merge(base, copy(base), base).state, base);
});
