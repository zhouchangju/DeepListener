"""Build a compact, letter-indexed offline supplement from public dictionaries."""
import csv
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

root = Path(__file__).parent
sources = Path(sys.argv[1])
pattern = re.compile("[a-z]+(?:[-'][a-z]+)*")
ipa = {}
for line in (sources / "en_US.txt").read_text().splitlines():
    word, sound = line.split("\t", 1)
    if pattern.fullmatch(word):
        ipa[word] = sound.split(",")[0].strip("/").replace("ɫ", "l")

# Preserve the difference between a surface pronunciation and a lemma.
glosses = {}
parents = {}
with (sources / "ecdict.csv").open(newline="") as file:
    for row in csv.DictReader(file):
        word = row["word"]
        if not pattern.fullmatch(word) or len(word) > 35:
            continue
        ranks = [int(row[name] or 0) for name in ("bnc", "frq")]
        if word not in ipa and not any(0 < r <= 40000 for r in ranks) and not row["tag"]:
            continue
        parent = re.search(r"(?:^|/)0:([a-z]+)(?:/|$)", row["exchange"])
        if parent and word != parent[1]:
            parents[word] = parent[1]
        sense = re.split(r"\\n|\n", row["translation"])[0].strip()
        if re.search("[一-鿿]", sense) and not re.search(r"人名|姓氏|^\[网络\]|https?://|@", sense):
            glosses[word] = sense[:100].strip()

# Broad US IPA and teaching senses for ambiguous and specialist vocabulary.
for word, (sense, sound) in json.loads((root / "teaching.json").read_text()).items():
    glosses[word] = sense
    ipa[word] = sound

buckets = defaultdict(list)
for word in sorted(glosses.keys() | ipa.keys()):
    parent = parents.get(word)
    ref = parent if parent in glosses and parent not in parents else ""
    gloss = "" if ref else glosses.get(word, "")
    sound = ipa.get(word, "")
    if gloss or sound or ref:
        buckets[word[0]].append("\t".join((word, sound, gloss, ref)))
output = {key: "\n".join(rows) for key, rows in buckets.items()}
(root / "supplement.json").write_text(json.dumps(output, ensure_ascii=False) + "\n")
