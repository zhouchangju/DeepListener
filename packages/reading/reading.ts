import type { Cue } from "@deeplistener/course-kit";

export function paragraphs(text: string) {
  return text.trim().split(/\r?\n\s*\r?\n/).map(part => part.trim()).filter(Boolean);
}

export function reviewSections(review: string) {
  const [intro, ...sections] = review.trim().split(/^###[ \t]+/m);
  const sentences = sections.map(section => {
    const [quote, ...notes] = paragraphs(section);
    return { quote, notes };
  });
  return { intro: paragraphs(intro), sentences };
}

const common = new Set(
  "about after again also another because before being between both could each first from have having here into just like make more most much only other over same should some than that their them then there these they this those through time very want what when where which will with would your".split(" "),
);

function terms(text: string) {
  return (text.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter(word => !common.has(word));
}

// The passage is an adaptation. Only offer audio when a cue shares a local
// cluster of distinct content words, including an ordered pair.
export function relatedCue(text: string, cues: Cue[]): Cue | undefined {
  const words = terms(text);
  if (words.length < 3) return;
  const vocabulary = new Set(words);
  let best: Cue | undefined;
  let bestScore = 0;
  for (const cue of cues) {
    const tokens = terms(cue.text);
    const shared = new Set(tokens.filter(token => vocabulary.has(token)));
    if (shared.size < 3) continue;
    const pairs = new Set(tokens.slice(1).map((token, i) => tokens[i] + " " + token));
    for (let i = 0; i < words.length - 1; i++) {
      if (!pairs.has(words[i] + " " + words[i + 1])) continue;
      const nearby = words.slice(Math.max(0, i - 6), i + 8);
      const hits = new Set(nearby.filter(word => shared.has(word))).size;
      if (hits < 3 || hits * 3 < new Set(tokens).size) continue;
      const score = hits + hits / tokens.length;
      if (score > bestScore) {
        bestScore = score;
        best = cue;
      }
    }
  }
  return best;
}
