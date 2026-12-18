import assert from "node:assert/strict";
import { test } from "node:test";
import { safeEqual } from "../src/lib/auth";

test("safeEqual accepts identical strings, including supplementary characters", () => {
  assert.equal(safeEqual("", ""), true);
  assert.equal(safeEqual("radar", "radar"), true);
  assert.equal(safeEqual("a😀z", "a😀z"), true);
});

test("safeEqual rejects unequal lengths even when one string is a prefix", () => {
  assert.equal(safeEqual("radar", "radar\0"), false);
  assert.equal(safeEqual("radar\0", "radar"), false);
});

test("safeEqual rejects differences anywhere in equal-length strings", () => {
  assert.equal(safeEqual("radar", "Radar"), false);
  assert.equal(safeEqual("radar", "radaR"), false);
  assert.equal(safeEqual("ab", "ba"), false);
  assert.equal(safeEqual("a😀z", "a😁z"), false);
});
