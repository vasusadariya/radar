import assert from "node:assert/strict";
import { test } from "node:test";
import type { DraftInput, ThreadMessage } from "../src/lib/gmail";
import type { ReplyDeps } from "../src/pipeline/replies";

function threadMessage(id: string, label: string, messageId: string | null, internalDate: number): ThreadMessage {
  return { id, labelIds: [label], messageId, internalDate, snippet: "Earlier note", from: "sender@example.test", subject: "Backend help" };
}

const cleanFollowUp = "Hi Maya,\nHappy to try a small async task.";
const blankSignature = { fullName: "", portfolioUrl: "", githubUrl: "", linkedinUrl: "" };

const cases = [
  {
    name: "cleans the model's sign-off and appends the full signature to a threaded draft",
    title: "Engineering Lead",
    subject: "Backend help",
    signature: {
      fullName: "Sam Rivera",
      portfolioUrl: "https://portfolio.example.test/sam",
      githubUrl: "https://github.example.test/sam",
      linkedinUrl: "https://linkedin.example.test/sam",
    },
    thread: [
      threadMessage("sent", "SENT", "<sent@mail.example.test>", 1),
      threadMessage("draft", "DRAFT", "<draft@mail.example.test>", 2),
      threadMessage("inbox", "INBOX", "<inbox@mail.example.test>", 3),
    ],
    expectedRecipientLine: "ORIGINAL EMAIL (to Maya Chen, Engineering Lead):",
    expectedSubject: "Re: Backend help",
    expectedReplyTo: "<draft@mail.example.test>",
    expectedBody: "Hi Maya,\nHappy to try a small async task.\n\nSam Rivera\nhttps://portfolio.example.test/sam\nhttps://github.example.test/sam\nhttps://linkedin.example.test/sam",
  },
  {
    name: "includes a link-only signature and falls back to the last thread header",
    title: null,
    subject: "rE: Backend help",
    signature: { ...blankSignature, githubUrl: "https://github.example.test/sam" },
    thread: [
      threadMessage("sent", "SENT", "<sent@mail.example.test>", 1),
      threadMessage("draft", "DRAFT", null, 2),
      threadMessage("inbox", "INBOX", "<fallback@mail.example.test>", 3),
    ],
    expectedRecipientLine: "ORIGINAL EMAIL (to Maya Chen):",
    expectedSubject: "rE: Backend help",
    expectedReplyTo: "<fallback@mail.example.test>",
    expectedBody: "Hi Maya,\nHappy to try a small async task.\n\nhttps://github.example.test/sam",
  },
  {
    name: "leaves no signature separator when the profile is blank or reply header when the thread is empty",
    title: null,
    subject: "Backend help",
    signature: blankSignature,
    thread: [],
    expectedRecipientLine: "ORIGINAL EMAIL (to Maya Chen):",
    expectedSubject: "Re: Backend help",
    expectedReplyTo: null,
    expectedBody: cleanFollowUp,
  },
];

for (const scenario of cases) {
  test(`draftFollowUp ${scenario.name}`, async (t) => {
    // A placeholder satisfies DB module initialization; all reply-check queries are stubbed.
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      process.env.DATABASE_URL = "postgresql://unused";
      t.after(() => {
        if (databaseUrl === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = databaseUrl;
      });
    }
    const { db, contacts, events, messages, settings } = await import("../src/db");
    const { checkReplies, FOLLOW_UP_DAYS } = await import("../src/pipeline/replies");
    const now = new Date("2026-12-18T12:00:00Z");
    const first: typeof messages.$inferSelect = {
      id: "original-message",
      leadId: "original-lead",
      contactId: "original-contact",
      direction: "OUT",
      gmailThreadId: "original-thread",
      gmailDraftId: null,
      subject: scenario.subject,
      body: "I can help with your Postgres migration.",
      resumeId: null,
      attachOrLink: "NONE",
      isFollowUp: false,
      inReplyTo: null,
      sentAt: new Date(now.getTime() - (FOLLOW_UP_DAYS + 1) * 86_400_000),
      createdAt: now,
    };
    const recipient = { name: "Maya Chen", title: scenario.title, email: "maya@example.test" };
    const savedMessages: unknown[] = [];
    const savedEvents: unknown[] = [];

    t.mock.method(db, "select", ((fields?: unknown) => ({
      from: (table: unknown) => {
        if (table === contacts) return { where: async () => [recipient] };
        assert.equal(table, messages);
        if (!fields) return { where: async () => [first] };
        return {
          innerJoin: () => ({ where: () => ({ orderBy: async () => [{ msg: first, leadStatus: "SENT" }] }) }),
        };
      },
    })) as unknown as typeof db.select);
    t.mock.method(db, "insert", ((table: unknown) => ({
      values: (row: unknown) => {
        if (table === settings) return { onConflictDoUpdate: async () => {} };
        if (table === messages) savedMessages.push(row);
        else if (table === events) savedEvents.push(row);
        else assert.fail("unexpected insert table");
        return Promise.resolve();
      },
    })) as unknown as typeof db.insert);

    const drafts: DraftInput[] = [];
    const prompts: string[] = [];
    const deps: ReplyDeps = {
      now,
      profile: scenario.signature as ReplyDeps["profile"],
      getThread: async (id) => {
        assert.equal(id, "original-thread");
        return scenario.thread;
      },
      deleteDraft: async () => assert.fail("no existing draft to delete"),
      llm: async (prompt, schema) => {
        prompts.push(prompt);
        return schema.parse({ body: "  Hi Maya,\r\nHappy to try a small async task.\r\n\r\nBest,\r\nModel Name  " });
      },
      createDraft: async (draft) => {
        drafts.push(draft);
        return { draftId: "new-draft", threadId: "returned-thread" };
      },
    };

    assert.deepEqual(await checkReplies(deps), { threads: 1, replies: 0, followUps: 1, errors: [] });
    assert.equal(prompts.length, 1);
    assert.ok(prompts[0].includes(`no reply after ${FOLLOW_UP_DAYS} days.`));
    assert.ok(prompts[0].includes(`${scenario.expectedRecipientLine}\nSubject: ${scenario.subject}\nI can help with your Postgres migration.\n`));
    assert.ok(prompts[0].includes('Start with "Hi Maya,".'));
    assert.deepEqual(drafts, [{
      to: "maya@example.test",
      subject: scenario.expectedSubject,
      body: scenario.expectedBody,
      threadId: "original-thread",
      inReplyTo: scenario.expectedReplyTo,
    }]);
    assert.deepEqual(savedMessages, [{
      leadId: "original-lead",
      contactId: "original-contact",
      direction: "OUT",
      subject: scenario.expectedSubject,
      body: scenario.expectedBody,
      isFollowUp: true,
      attachOrLink: "NONE",
      gmailDraftId: "new-draft",
      gmailThreadId: "returned-thread",
      inReplyTo: scenario.expectedReplyTo,
    }]);
    assert.deepEqual(savedEvents, [{ leadId: "original-lead", type: "FOLLOWUP_DRAFTED", meta: { to: "Maya Chen" } }]);
  });
}
