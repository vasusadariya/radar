import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { hunter } from "../src/lib/finders";

const person = {
  first: "Priya",
  last: "Sharma",
  domain: "acme.example",
  company: "Acme & Co",
};
const apiKey = "test-hunter-key";

function setHunterKey(t: TestContext, key: string | undefined) {
  const previous = process.env.HUNTER_API_KEY;
  t.after(() => {
    if (previous === undefined) delete process.env.HUNTER_API_KEY;
    else process.env.HUNTER_API_KEY = previous;
  });
  if (key === undefined) delete process.env.HUNTER_API_KEY;
  else process.env.HUNTER_API_KEY = key;
}

test("hunter skips the request when only the API key is missing", async (t) => {
  setHunterKey(t, undefined);
  const fetchMock = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 401 }));

  assert.equal(await hunter(person), null);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test("hunter skips the request when only the last name is missing", async (t) => {
  setHunterKey(t, apiKey);
  const fetchMock = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 400 }));

  assert.equal(await hunter({ ...person, last: "" }), null);
  assert.equal(fetchMock.mock.callCount(), 0);
});

for (const { label, domain, data, result, lookup } of [
  {
    label: "searches by domain and reports a valid result with its score and status",
    domain: person.domain,
    data: { email: "Priya@ACME.EXAMPLE", domain: "ACME.EXAMPLE", score: 98, verification: { status: "valid" } },
    result: { email: "priya@acme.example", domain: "acme.example", verified: true, note: "Hunter score 98, valid" },
    lookup: { domain: person.domain },
  },
  {
    label: "searches by company when the domain is absent and preserves a zero score",
    domain: null,
    data: { email: "Priya@ACME.EXAMPLE", domain: "ACME.EXAMPLE", score: 0, verification: { status: "accept_all" } },
    result: { email: "priya@acme.example", domain: "acme.example", verified: false, note: "Hunter score 0, accept_all" },
    lookup: { company: person.company },
  },
  {
    label: "uses a question mark for a missing score and omits the missing status",
    domain: person.domain,
    data: { email: "Priya@ACME.EXAMPLE" },
    result: { email: "priya@acme.example", domain: undefined, verified: false, note: "Hunter score ?" },
    lookup: { domain: person.domain },
  },
]) {
  test(`hunter ${label}`, async (t) => {
    setHunterKey(t, apiKey);
    const fetchMock = t.mock.method(globalThis, "fetch", async (input: Parameters<typeof fetch>[0]) => {
      const url = new URL(String(input));
      assert.equal(url.origin + url.pathname, "https://api.hunter.io/v2/email-finder");
      assert.deepEqual(Object.fromEntries(url.searchParams), {
        first_name: person.first,
        last_name: person.last,
        api_key: apiKey,
        ...lookup,
      });
      return Response.json({ data });
    });

    assert.deepEqual(await hunter({ ...person, domain }), { ...result, source: "HUNTER" });
    assert.equal(fetchMock.mock.callCount(), 1);
  });
}

test("hunter returns null for a failed response or a successful response without an email", async (t) => {
  setHunterKey(t, apiKey);
  const fetchMock = t.mock.method(globalThis, "fetch", async () => new Response("out of credits", { status: 429 }));
  fetchMock.mock.mockImplementationOnce(async () => Response.json({ data: { score: 98 } }), 1);

  assert.equal(await hunter(person), null);
  assert.equal(await hunter(person), null);
  assert.equal(fetchMock.mock.callCount(), 2);
});
