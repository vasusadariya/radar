import { test } from "node:test";
import assert from "node:assert/strict";
import { safeEqual } from "../src/lib/auth";

test("safeEqual accepts identical strings, including empty strings", () => {
  assert.equal(safeEqual("", ""), true);
  assert.equal(safeEqual("radar", "radar"), true);
  assert.equal(safeEqual("café😀", "café\uD83D\uDE00"), true);
});

test("safeEqual rejects unequal strings regardless of mismatch position", () => {
  assert.equal(safeEqual("", "x"), false);
  assert.equal(safeEqual("radar", "radars"), false);
  assert.equal(safeEqual("radar", "Radar"), false);
  assert.equal(safeEqual("radar", "radAr"), false);
  assert.equal(safeEqual("radar", "radaR"), false);
  assert.equal(safeEqual("ab", "ba"), false);
});

test("safeEqual compares surrogate pairs and lone surrogates without replacing them", () => {
  assert.equal(safeEqual("\uD83D\uDE00", "\uD83D\uDE01"), false);
  assert.equal(safeEqual("\uD83D\uDE00", "\uD83E\uDE00"), false);
  assert.equal(safeEqual("\uD83D", "\uD83D"), true);
  assert.equal(safeEqual("\uD83D", "\uD83E"), false);
  assert.equal(safeEqual("\uDE00", "\uFFFD"), false);
});
