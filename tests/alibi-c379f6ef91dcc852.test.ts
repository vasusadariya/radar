import assert from "node:assert/strict";
import { test } from "node:test";
import { htmlToText } from "../src/lib/web";

test("htmlToText extracts the title and returns cleaned text with line breaks", () => {
  const html = '<title>Acme Labs</title><p>Meet<!-- internal note\nsecond line -->the' +
    '<SCRIPT type="text/javascript">console.log("hidden");</SCRIPT>team&nbsp;&amp;&nbsp;friends.' +
    '<br><br>Say &quot;hi&quot; &lt;now&gt;.</p>';

  assert.deepEqual(htmlToText(html), {
    title: "Acme Labs",
    text: 'Acme Labs Meet the team & friends.\nSay "hi" <now>.',
  });
});

test("htmlToText trims and collapses whitespace in a multiline title", () => {
  const { title } = htmlToText('<TITLE lang="en"> \t Acme\n  Labs\t Careers  </TITLE>');

  assert.equal(title, "Acme Labs Careers");
});

test("htmlToText returns an empty title when only body markup is present", () => {
  assert.deepEqual(htmlToText("<p>First</p><p>Second</p>"), {
    title: "",
    text: "First\n Second",
  });
});
