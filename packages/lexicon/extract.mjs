import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const source = process.argv[2];
assert(source, "Usage: node extract.mjs <english-root-map directory>");
const read = (file) => readFileSync(join(source, file), "utf8");
const data = (name) => JSON.parse(read(`data/${name}.json`));
const write = (name, content) => writeFileSync(new URL(name, import.meta.url), content);

const ids = ["CS6750", "CS7646"];
const { courses } = data("courses");
const discipline = data("discipline");
const posLabels = { noun: "n.", verb: "v.", adjective: "adj.", adverb: "adv.", preposition: "prep." };

function gloss({ word, pos, zh }) {
  assert([word, pos, zh].every((field) => typeof field === "string" && field.trim()));
  return { word, pos: posLabels[pos] ?? pos, zh };
}

function entry(item) {
  assert(item.forms.every((form) => typeof form === "string" && form.trim()));
  return { ...gloss(item), forms: item.forms.filter((form) => form !== item.word) };
}

const terms = {};
for (const id of ids) {
  const course = courses.find((item) => item.id === id);
  assert(course?.terms.length && discipline[id]?.length, `Missing terms for ${id}`);
  terms[id] = [
    ...course.terms.map((item) => ({ ...entry(item), phrase: item.phrase })),
    ...discipline[id].map(([word, zh, phrase]) => ({
      ...gloss({ word, zh, pos: "术语" }), forms: [], phrase,
    })),
  ];
  assert(terms[id].every(({ phrase }) => typeof phrase === "string" && phrase.trim()));
}

const families = data("root-extra").families.map(({ members }) => members.map(gloss));
const keep = new Set(read("scripts/general-glosses.txt").split(/\r?\n/).map((line) => line.split("|")[0]));
for (const item of [...Object.values(terms).flat(), ...families.flat()]) keep.add(item.word);
for (const word of ["hello", "thanks", "welcome", "please", "goodbye"]) keep.add(word);
const general = data("general").words
  .filter(({ word, rank }) => keep.has(word) || (rank > 0 && rank <= 1000))
  .map(entry);

const dictionary = JSON.stringify({ terms, families, general });
assert(!/\/Users\/|https?:|@|"(?:example|lesson|transcript|freq|rank)":/.test(dictionary));
const licenses = [read("docs/general.md"), read("docs/roots-extra.md")].map((text, i) => {
  const start = text.indexOf(i === 0 ? "## 来源与授权" : "## WordNet 3.0 许可");
  assert(start >= 0, "Missing source notice");
  return text.slice(start).trim();
});
write("dictionary.json", dictionary + "\n");
write("NOTICES.md", "# English Root Map 数据署名\n\n" + licenses.join("\n\n") + "\n");
