import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

// Never distribute runtime state. This is evaluated before copying a standalone
// tree, including when an existing tree is packaged with --no-build.
export function assertCleanBundle(root) {
  for (const sub of ["", "prisma", "public"]) {
    const dir = path.join(root, sub);
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir)) {
      const key = sub ? sub + "/" + name : name;
      if (
        /^(?:public\/(uploads|videos)|runtime|backups|settings|database|var|\.env(?:\..*)?)$/.test(
          key,
        ) ||
        /\.(?:db|sqlite)(?:$|[-.])/i.test(name)
      ) {
        throw new Error("Private runtime artifact in standalone bundle: " + key);
      }
    }
  }
}
