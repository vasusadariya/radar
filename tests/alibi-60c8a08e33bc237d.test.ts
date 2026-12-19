import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import React from "react";
import { toast } from "sonner";
import { TopProgress } from "../src/components/progress";
import { useAction } from "../src/lib/use-action";

type Run = ReturnType<typeof useAction>[1];

function setup(t: TestContext) {
  const calls: unknown[][] = [];
  t.mock.method(toast, "loading", (...args: unknown[]) => {
    calls.push(["loading", ...args]);
    return 0;
  });
  for (const method of ["success", "error", "dismiss"] as const) {
    t.mock.method(toast, method, (...args: unknown[]) => {
      calls.push([method, ...args]);
    });
  }

  // Supply a dispatcher so the real hooks can be called without a DOM renderer.
  const internals = (React as unknown as {
    __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown };
  }).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const previous = internals.H;
  t.after(() => { internals.H = previous; });
  const transitions: Promise<void>[] = [];
  let snapshot: (() => boolean) | undefined;
  const captured = new Error("progress snapshot captured");
  internals.H = {
    useTransition: () => [true, (work: () => Promise<void>) => { transitions.push(work()); }],
    useCallback: (callback: Run) => callback,
    useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => boolean) => {
      snapshot = getSnapshot;
      throw captured;
    },
  };
  assert.throws(() => TopProgress(), (err) => err === captured);
  assert.ok(snapshot);
  const isBusy = snapshot;
  const [pending, run] = useAction();
  assert.equal(pending, true);

  return {
    calls,
    isBusy,
    invoke(...args: Parameters<Run>) {
      calls.length = 0;
      assert.equal(isBusy(), false);
      const result = run(...args);
      assert.equal(transitions.length, 1, "action must execute through one transition");
      const work = transitions.shift();
      assert.ok(work);
      return { result, work };
    },
  };
}

const loading = ["loading", "Saving…"];
const loadingMessage = { loading: "Saving…" };

test("useAction wraps an in-flight action in progress feedback and returns its original result", async (t) => {
  const { calls, invoke, isBusy } = setup(t);
  const value = { error: null };
  let finish!: (result: typeof value) => void;
  const action = new Promise<typeof value>((resolve) => { finish = resolve; });
  let runs = 0;
  let successCalls = 0;
  const { result, work } = invoke(() => {
    runs++;
    assert.equal(isBusy(), true);
    assert.deepEqual(calls, [loading]);
    return action;
  }, {
    ...loadingMessage,
    success: (returned) => {
      successCalls++;
      assert.strictEqual(returned, value);
      return "Saved";
    },
  });
  assert.equal(isBusy(), true);
  assert.equal(successCalls, 0);
  finish(value);
  await work;
  assert.strictEqual(await result, value);
  assert.equal(runs, 1);
  assert.equal(successCalls, 1);
  assert.deepEqual(calls, [loading, ["success", "Saved", { id: 0 }]]);
  assert.equal(isBusy(), false);
});

test("useAction reports returned errors and only dismisses a loading toast when one exists", async (t) => {
  const { calls, invoke, isBusy } = setup(t);
  const failure = { error: "Already saved" };
  const cases: Array<[Awaited<ReturnType<Run>>, Parameters<Run>[1], unknown[][]]> = [
    [failure, { ...loadingMessage, success: () => assert.fail("not a success") },
      [loading, ["error", "Already saved", { id: 0 }]]],
    [{ error: "" }, { success: "Saved" }, [["success", "Saved", { id: undefined }]]],
    [null, loadingMessage, [loading, ["dismiss", 0]]],
    [undefined, { ...loadingMessage, success: () => "" }, [loading, ["dismiss", 0]]],
    [undefined, { success: () => null }, []],
    [undefined, undefined, []],
  ];
  for (const [value, messages, expected] of cases) {
    const { result, work } = invoke(async () => value, messages);
    await work;
    assert.strictEqual(await result, value);
    assert.deepEqual(calls, expected);
    assert.equal(isBusy(), false);
  }
});

test("useAction resolves ordinary exceptions as failures with the appropriate error toast", async (t) => {
  const { calls, invoke, isBusy } = setup(t);
  for (const [reason, message] of [
    [new Error("Request timed out"), "Request timed out"],
    ["NEXT_REDIRECT", "Something went wrong"],
    [null, "Something went wrong"],
    [{ digest: "unrelated;NEXT_REDIRECT" }, "Something went wrong"],
  ] as const) {
    const { result, work } = invoke(async () => { throw reason; }, loadingMessage);
    await work;
    assert.deepEqual(await result, { error: "failed" });
    assert.deepEqual(calls, [loading, ["error", message, { id: 0 }]]);
    assert.equal(isBusy(), false);
  }
});

test("useAction rethrows redirect signals unchanged through the transition and clears busy feedback", async (t) => {
  const { calls, invoke, isBusy } = setup(t);
  const redirect = Object.assign(new Error("redirect"), { digest: "NEXT_REDIRECT;replace;/jobs;303;" });
  const cases: Array<[unknown, Parameters<Run>[1], unknown[][]]> = [
    [redirect, { ...loadingMessage, success: "Saved before redirect" },
      [loading, ["success", "Saved before redirect", { id: 0 }]]],
    [redirect, { ...loadingMessage, success: "" }, [loading, ["success", "", { id: 0 }]]],
    [{ digest: { toString: () => redirect.digest } },
      { ...loadingMessage, success: () => assert.fail("redirect has no action result") },
      [loading, ["dismiss", 0]]],
    [redirect, undefined, []],
  ];
  for (const [signal, messages, expected] of cases) {
    const { result, work } = invoke(async () => { throw signal; }, messages);
    let settled = false;
    const onSettlement = () => { settled = true; };
    void result.then(onSettlement, onSettlement);
    await assert.rejects(work, (err) => err === signal);
    assert.equal(settled, false, "redirect is handled by the transition, not returned as an action result");
    assert.deepEqual(calls, expected);
    assert.equal(isBusy(), false);
  }
});
