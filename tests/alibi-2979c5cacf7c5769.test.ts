import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { hunter } from "../src/lib/finders";

const input = { first: "Jo Anne", last: "O’Neil", domain: "example.test", company: "R&D Labs" };
const key = "hunter-test-key";

function setHunterKey(t: TestContext, value: string | undefined) {
  const previous = process.env.HUNTER_API_KEY;
  t.after(() => {
    if (previous === undefined) delete process.env.HUNTER_API_KEY;
    else process.env.HUNTER_API_KEY = previous;
  });
  if (value === undefined) delete process.env.HUNTER_API_KEY;
  else process.env.HUNTER_API_KEY = value;
}

test("hunter searches by name and domain and returns a verified, normalized email object", async (t) => {
  setHunterKey(t, key);
  const signal = new AbortController().signal;
  const timeout = t.mock.method(AbortSignal, "timeout", () => signal);
  const fetch = t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    const request = new URL(url);
    assert.equal(request.origin, "https://api.hunter.io");
    assert.equal(request.pathname, "/v2/email-finder");
    assert.deepEqual(Object.fromEntries(request.searchParams), {
      first_name: "Jo Anne",
      last_name: "O’Neil",
      api_key: key,
      domain: "example.test",
    });
    assert.equal(options.signal, signal);
    return Response.json({ data: {
      email: "Jo@EXAMPLE.TEST",
      domain: "EXAMPLE.TEST",
      score: 97,
      verification: { status: "valid" },
    } });
  });

  assert.deepEqual(await hunter(input), {
    email: "jo@example.test",
    domain: "example.test",
    source: "HUNTER",
    verified: true,
    note: "Hunter score 97, valid",
  });
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(timeout.mock.callCount(), 1);
  assert.deepEqual(timeout.mock.calls[0].arguments, [15_000]);
});

test("hunter searches by company without a domain and keeps a zero score without a status suffix", async (t) => {
  setHunterKey(t, key);
  const fetch = t.mock.method(globalThis, "fetch", async (url: string) => {
    assert.deepEqual(Object.fromEntries(new URL(url).searchParams), {
      first_name: "Jo Anne",
      last_name: "O’Neil",
      api_key: key,
      company: "R&D Labs",
    });
    return Response.json({ data: { email: "Jo@RESOLVED.TEST", domain: "RESOLVED.TEST", score: 0 } });
  });

  assert.deepEqual(await hunter({ ...input, domain: null }), {
    email: "jo@resolved.test",
    domain: "resolved.test",
    source: "HUNTER",
    verified: false,
    note: "Hunter score 0",
  });
  assert.equal(fetch.mock.callCount(), 1);
});

test("hunter uses a question mark for a missing score and keeps a non-valid status", async (t) => {
  setHunterKey(t, key);
  t.mock.method(globalThis, "fetch", async () => Response.json({ data: {
    email: "Jo@EXAMPLE.TEST",
    verification: { status: "accept_all" },
  } }));

  assert.deepEqual(await hunter(input), {
    email: "jo@example.test",
    domain: undefined,
    source: "HUNTER",
    verified: false,
    note: "Hunter score ?, accept_all",
  });
});

test("hunter returns null without fetching when the API key or last name is missing", async (t) => {
  setHunterKey(t, undefined);
  const fetch = t.mock.method(globalThis, "fetch", async () => assert.fail("hunter should not fetch"));

  assert.equal(await hunter(input), null);
  process.env.HUNTER_API_KEY = key;
  assert.equal(await hunter({ ...input, last: "" }), null);
  assert.equal(fetch.mock.callCount(), 0);
});

test("hunter returns null on a non-OK response even when the body contains an email", async (t) => {
  setHunterKey(t, key);
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json(
    { data: { email: "Jo@EXAMPLE.TEST" } },
    { status: 429 },
  ));

  assert.equal(await hunter(input), null);
  assert.equal(fetch.mock.callCount(), 1);
});
