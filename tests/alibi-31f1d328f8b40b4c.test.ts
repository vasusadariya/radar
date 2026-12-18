import { test } from "node:test";
import assert from "node:assert/strict";
import { safeEqual } from "../src/lib/auth";

test("safeEqual accepts identical strings, including empty strings", () => {
  assert.equal(safeEqual("", ""), true);
  assert.equal(safeEqual("Gate-123", "Gate-123"), true);
  assert.equal(safeEqual("x\u{1F600}y", "x\u{1F600}y"), true);
});

test("safeEqual rejects strings with different UTF-16 lengths", () => {
  assert.equal(safeEqual("key", "key\0"), false);
  assert.equal(safeEqual("key\0", "key"), false);
  assert.equal(safeEqual("x", "\u{1F600}"), false);
});

test("safeEqual rejects equal-length strings with a mismatch anywhere", () => {
  assert.equal(safeEqual("key", "Key"), false);
  assert.equal(safeEqual("key", "kEy"), false);
  assert.equal(safeEqual("key", "keY"), false);
  assert.equal(safeEqual("ab", "ba"), false);
});

test("safeEqual distinguishes supplementary characters and compares past them", () => {
  assert.equal(safeEqual("\u{1F600}x", "\u{1F601}x"), false);
  assert.equal(safeEqual("\u{1F600}x", "\u{1F600}y"), false);
});

test("safeEqual compares lone surrogates without replacing them", () => {
  assert.equal(safeEqual("\uD83D", "\uD83D"), true);
  assert.equal(safeEqual("\uD83D", "\uD83E"), false);
  assert.equal(safeEqual("\uD83D", "\uFFFD"), false);
});
