import assert from "node:assert/strict";
import { once } from "node:events";
import { execFileSync, spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";

const production = process.argv.includes("--production");
const output = resolve(".tmp/design-visual", production ? "production" : "development");
const root = mkdtempSync(join(tmpdir(), "deeplistener-design-"));
const db = join(root, "database", "deeplistener.db");
const env = {
  ...process.env,
  DEEPLISTENER_DATA_DIR: root,
  DEEPLISTENER_COURSE_PACK: root,
  DATABASE_URL: "file:" + db,
  NEXT_TELEMETRY_DISABLED: "1",
};
const unit = {
  title: "Design and feedback",
  body: "Clear feedback helps learners.\n\nTry another example.",
  prompt: "Describe one example.",
  review: "Check your example.",
};
const lessons = [
  { id: "h01", code: "2.2", title: "人机交互的基本原则", course: "CS6750" },
  { id: "m09", code: "03-03", title: "如何评估一个模型", course: "CS7646" },
].map((row) => ({
  ...row,
  duration: 1080,
  timed: false,
  cues: [],
  transcript: unit.body,
  reading: unit,
  writing: unit,
  workshop: 1,
}));
const errors = [];
let browser, server;

async function smoke(page, base) {
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem("deeplistener:onboarding-completed", "true");
    // No cached routes or background updates in the isolated test profile.
    delete Navigator.prototype.serviceWorker;
  });
  await page.route("**/api/symphony/state", (route) =>
    route.fulfill({ json: { status: "offline", last_poll: null, active_agents: [] } }),
  );
  await page.route("**/api/courses/tutor**", (route) => route.fulfill({ json: [] }));
  const button = (name) => page.getByRole("button", { name, exact: true });
  const main = page.locator("main").first();
  const snap = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(output, name + ".png"), animations: "disabled" });
    const layout = await main.evaluate((el) => ({
      overflow: el.scrollWidth - el.clientWidth,
      primary: getComputedStyle(el).getPropertyValue("--primary"),
      font: getComputedStyle(el).fontFamily,
    }));
    assert.ok(layout.primary && layout.overflow <= 1, name + " " + JSON.stringify(layout));
    console.log("checked", name);
  };
  const visit = async (path) => {
    const response = await page.goto(base + path, { waitUntil: "domcontentloaded", timeout: 60000 });
    assert.equal(response.status(), 200, path);
    await main.waitFor();
  };
  const style = (el) =>
    el.evaluate((node) => {
      const cs = getComputedStyle(node);
      return [cs.backgroundColor, cs.borderRadius, cs.transitionDuration];
    });
  async function assertDefaultAction(control, expected) {
    await control.evaluate(async (node) => {
      await Promise.all(node.getAnimations().map((animation) => animation.finished));
    });
    assert.deepEqual(await style(control), expected);
  }
  if (!production) {
    await visit("/dev/design-system");
    const sample = button("继续学习");
    const normal = await style(sample);
    await button("试调主色、圆角和动效").click();
    await delay(450);
    const custom = await style(sample);
    assert.notEqual(custom[0], normal[0]);
    assert.deepEqual(custom.slice(1), ["14px", "0.4s"]);
    await button("还原默认值").click();
    await button("查看对话框").click();
    await page.getByRole("dialog").waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await button("查看对话框").and(page.locator(":focus")).waitFor({ timeout: 3000 });
    await snap("gallery");
    await page.getByRole("tab").first().press("ArrowRight");
    await button("保存失败，点击重试").click();
    await button("本机已保存").waitFor();
  } else {
    assert.equal((await page.request.get(base + "/dev/design-system")).status(), 404);
  }
  const seed = await page.request.post(base + "/api/demo");
  assert.ok(seed.ok(), "Demo requires isolated database");
  const { trackId } = await seed.json();
  for (const route of [
    "/",
    "/setup",
    "/library",
    "/practice/" + trackId,
    "/vault",
    "/review",
    "/dashboard",
    "/dashboard/symphony",
  ]) {
    await visit(route);
    if (route === "/dashboard/symphony") await main.locator("h1").waitFor();
    if (route === "/dashboard") await page.locator("article").first().waitFor();
    if (route === "/library")
      await main
        .getByText(/离线 Demo|Offline demo/)
        .first()
        .waitFor();
    await snap(route.startsWith("/practice") ? "practice" : route.slice(1).replace("/", "-") || "home");
  }
  const libraryTitle = async () =>
    main
      .locator("h1")
      .first()
      .evaluate((el) => {
        const cs = getComputedStyle(el);
        return [cs.fontFamily, cs.fontWeight, cs.fontSize, el.getBoundingClientRect().left];
      });
  await visit("/library");
  const reference = await libraryTitle();
  const libraryPrimary = main.locator('button[data-variant="default"]').first();
  await libraryPrimary.waitFor();
  const baseline = await style(libraryPrimary);
  await visit("/courses#catalog");
  const plan = button("学习计划");
  await plan.waitFor();
  assert.deepEqual(await libraryTitle(), reference);
  assert.deepEqual(await style(plan), baseline);
  await snap("catalog");
  await button("HCI").click();
  const search = page.getByRole("searchbox", { name: "查找课节或主题" });
  await search.fill("absent");
  await main.getByText("没有匹配的课节。").waitFor();
  await search.fill("");
  await button("全部").click();
  await button("手机互传").click();
  await page.getByRole("dialog").waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await plan.click();
  await button("新目标").waitFor();
  await page.mouse.move(0, 0);
  await assertDefaultAction(button("新目标"), baseline);
  await snap("plan");
  await button("新目标").click();
  await page.getByRole("dialog").waitFor();
  await page.keyboard.press("Escape");
  await button("学习数据").click();
  await snap("insights");
  await button("课程目录").click();
  await main.locator("button.dl-card").first().click();
  await page.getByLabel("课程精听").waitFor();
  await snap("lesson");
  await button("本机已保存").waitFor();
  await page.route("**/api/courses/progress", (route) => route.fulfill({ status: 503 }), { times: 1 });
  await page.getByLabel("本课笔记").fill("Example note");
  await button("保存失败，点击重试").click();
  await button("本机已保存").waitFor();
  await button("精读").click();
  await main.getByText(unit.title).first().waitFor();
  await snap("reading");
  await button("写作").click();
  await page.getByLabel("课程写作").waitFor();
  await snap("writing");
  await button("课程导师").click();
  await button("关闭导师").waitFor();
  await snap("coach");
  await page.keyboard.press("Escape");
  await button("关闭导师").waitFor({ state: "hidden" });
  await main.getByRole("button", { name: /^复习/ }).first().click();
  await main.getByText("本课复习").waitFor();
  await page.getByLabel("切换课节").selectOption("m09");
  await main.getByRole("heading", { name: lessons[1].title }).waitFor();
  await button("课程目录").click();
  await page.locator('nav button[title*="深色"],nav button[title*="dark" i]').first().click();
  await page.locator("html.dark").waitFor();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await snap("catalog-dark-mobile");
  for (const width of [320, 375, 768]) {
    await page.setViewportSize({ width, height: 812 });
    assert.ok(
      await page
        .locator("nav")
        .first()
        .evaluate((nav) => {
          const brand = nav.querySelector("a");
          const menu = nav.querySelector("button[aria-haspopup=menu]");
          return (
            nav.scrollWidth <= nav.clientWidth &&
            (!menu?.offsetWidth ||
              brand.getBoundingClientRect().right <= menu.getBoundingClientRect().left)
          );
        }),
      "navigation overlap at " + width,
    );
  }
  await page.setViewportSize({ width: 375, height: 812 });
  assert.notEqual((await style(plan))[0], baseline[0]);
  assert.ok(parseFloat((await style(plan))[2]) < 0.001);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const override = () =>
    page.addStyleTag({
      content:
        ":root, :root.dark { --primary: rgb(105 61 173); --radius: 16px; --duration-fast: 320ms; }",
    });
  await override();
  await delay(400);
  assert.deepEqual(await style(plan), ["rgb(105, 61, 173)", "14px", "0.32s"]);
  await visit("/library");
  await override();
  await delay(400);
  assert.deepEqual(await style(libraryPrimary), ["rgb(105, 61, 173)", "14px", "0.32s"]);
  await snap("library-custom");

  const pocket = "http://127.0.0.1:40881";
  await page.route(pocket + "/**", (route) => {
    const asset = new URL(route.request().url()).pathname.slice(1);
    if (!["index.html", "app.css", "app.js", "icon-192.png", "manifest.webmanifest"].includes(asset))
      return route.abort();
    return route.fulfill({ path: resolve("apps/pocket/dist", asset) });
  });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(pocket + "/index.html");
  await button("导入文件").waitFor();
  const portable = await style(button("导入文件"));
  assert.deepEqual(portable.slice(1), baseline.slice(1));
  await snap("pocket");
  const pack = {
    kind: "deeplistener.lessons",
    version: 1,
    lessons: lessons.map((content) => ({ content, excerpt: null, sourceVersion: "test" })),
  };
  await page.locator('input[type="file"]').setInputFiles({
    name: "sample.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(pack)),
  });
  await main.getByText(lessons[0].title).click();
  await button("精读").click();
  await main.getByText(unit.title).first().waitFor();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.locator("html.dark").waitFor();
  await snap("pocket-reading-dark");
  await override();
  await delay(400);
  assert.equal((await style(button("精读")))[1], "14px");
  assert.equal(await button("精读").evaluate((el) => getComputedStyle(el).color), "rgb(105, 61, 173)");
  assert.deepEqual(errors, []);
}

try {
  mkdirSync(output, { recursive: true });
  mkdirSync(join(root, "database"));
  for (const lesson of lessons) writeFileSync(join(root, lesson.id + ".json"), JSON.stringify(lesson));
  writeFileSync(join(root, "index.json"), JSON.stringify(lessons));
  execFileSync("npm", ["run", "pocket:build"], { env });
  const listener = createServer().listen(0, "127.0.0.1");
  await once(listener, "listening");
  const port = listener.address().port;
  listener.close();
  await once(listener, "close");
  if (production) {
    const bundle = join(root, "bundle");
    cpSync(".next/standalone", bundle, { recursive: true, verbatimSymlinks: true });
    cpSync(".next/static", join(bundle, ".next/static"), { recursive: true });
    cpSync("prisma/migrations", join(bundle, "prisma/migrations"), { recursive: true });
    for (const asset of ["demo", "manifest.json", "icon-192.png", "icon-512.png"]) {
      cpSync(join("public", asset), join(bundle, "public", asset), { recursive: true });
    }
    server = spawn(process.execPath, [join(bundle, "server.js")], {
      env: { ...env, PORT: String(port), HOSTNAME: "127.0.0.1" },
      stdio: "inherit",
    });
  } else {
    server = spawn(
      process.execPath,
      ["node_modules/next/dist/bin/next", "dev", "-H", "127.0.0.1", "-p", String(port)],
      { env, stdio: "inherit" },
    );
  }
  const base = "http://127.0.0.1:" + port;
  for (let i = 0; i < 100; i++) {
    assert.equal(server.exitCode, null, "Next failed to start");
    if (
      await fetch(base + "/api/courses", { signal: AbortSignal.timeout(30000) })
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await delay(200);
  }
  assert.equal((await (await fetch(base + "/api/courses")).json())[0].title, lessons[0].title);
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({
    locale: "zh-CN",
    viewport: { width: 1280, height: 880 },
    serviceWorkers: "block",
  });
  try {
    await smoke(page, base);
  } catch (error) {
    await page.screenshot({ path: join(output, "failure.png") }).catch(() => {});
    console.error(errors);
    throw error;
  }
} finally {
  await browser?.close();
  if (server && server.exitCode === null) {
    server.kill("SIGTERM");
    await once(server, "exit");
  }
  rmSync(root, { recursive: true, force: true });
}
