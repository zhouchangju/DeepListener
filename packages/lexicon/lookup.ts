import type { CourseId } from "@deeplistener/course-kit";
import dictionary from "./dictionary.json";
import supplement from "./supplement.json";

type Detail = { ipa: string; zh: string; parent: string };
const buckets = new Map<string, Map<string, Detail>>();
function detail(word: string) {
  const initial = word.charAt(0);
  if (!/^[a-z]$/.test(initial)) return;
  let bucket = buckets.get(initial);
  if (!bucket) {
    bucket = new Map();
    const data: Record<string, string> = supplement;
    for (const line of data[initial].split("\n")) {
      const [term, ipa, zh, parent] = line.split("\t");
      bucket.set(term, { ipa, zh, parent });
    }
    buckets.set(initial, bucket);
  }
  return bucket.get(word);
}
function supplementalEntry(query: string): Entry | undefined {
  const item = detail(query);
  const word = item?.parent || query;
  const raw = detail(word)?.zh;
  if (!raw) return;
  const match = raw.match(/^([a-z]+\.)\s*(.*)$/i);
  return { word, forms: query === word ? [] : [query], pos: match?.[1] ?? "", zh: match?.[2] || raw };
}

type Gloss = (typeof dictionary.families)[number][number];
type Entry = Gloss & { forms: string[]; course?: CourseId; phrase?: string };

export function normalize(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[‐‑–]/g, "-")
    .replace(/^[^a-z0-9\u3400-\u9fff]+|[^a-z0-9\u3400-\u9fff]+$/g, "")
    .replace(/\s+/g, " ");
}

const families = new Map<string, Map<string, Gloss>>();
for (const group of dictionary.families) {
  for (const member of group) {
    const key = normalize(member.word);
    const relatives = families.get(key) ?? new Map<string, Gloss>();
    for (const other of group) {
      if (other.word !== member.word) relatives.set(other.word, other);
    }
    families.set(key, relatives);
  }
}

const general = new Map(dictionary.general.map((entry) => [entry.word, entry]));
function buildIndex(course: CourseId) {
  const entries: Entry[] = [
    ...dictionary.terms[course].map((item) => ({
      ...item,
      course,
      forms: [...new Set([...item.forms, ...(general.get(item.word)?.forms ?? [])])],
    })),
    ...dictionary.general,
    ...dictionary.families.flat().map((item) => ({ ...item, forms: [] })),
  ];
  const index = new Map<string, Entry>();
  // Course headwords such as “computing” also occur as forms of another entry.
  const heads = new Map<string, Entry>();
  for (const item of entries) {
    const word = normalize(item.word);
    if (heads.has(word)) continue;
    heads.set(word, item);
    if (item.course || !index.get(word)?.course) index.set(word, item);
    for (const alias of [...item.forms, item.phrase ?? ""]) {
      const key = normalize(alias);
      if (key && !index.has(key)) index.set(key, item);
    }
  }
  return { index, heads };
}

const courses = { CS6750: buildIndex("CS6750"), CS7646: buildIndex("CS7646") };

export function lookup(
  course: CourseId,
  input: string,
): {
  entry: Entry | undefined;
  ipa?: string;
  pronounced?: string;
  relatives: Gloss[];
  suggestions: string[];
} {
  const query = normalize(input);
  const { index, heads } = courses[course];
  const parent = detail(query)?.parent;
  const entry =
    index.get(query) ??
    ((parent && index.get(parent)) || undefined) ??
    supplementalEntry(query) ??
    (query.endsWith("'s")
      ? (index.get(query.slice(0, -2)) ?? supplementalEntry(query.slice(0, -2)))
      : undefined);
  const pronounced = detail(query)?.ipa ? query : entry?.word;
  const ipa = pronounced ? detail(pronounced)?.ipa : undefined;
  if (entry) {
    const relatives = Array.from(families.get(normalize(entry.word))?.values() ?? []);
    return { entry, ipa, pronounced, relatives, suggestions: [] };
  }

  const suggestions = new Set<string>();
  if (query && query.length <= 120) {
    for (const [word, item] of heads) {
      if (word.startsWith(query) || item.zh.includes(query)) {
        suggestions.add(item.word);
        if (suggestions.size === 5) break;
      }
    }
    if (/[ -]/.test(query) && suggestions.size < 5) {
      for (const token of query.split(/[ -]/)) {
        const match = index.get(normalize(token)) ?? supplementalEntry(normalize(token));
        if (match) suggestions.add(match.word);
        if (suggestions.size === 5) break;
      }
    }
  }
  return { entry, ipa, pronounced, relatives: [], suggestions: [...suggestions] };
}
