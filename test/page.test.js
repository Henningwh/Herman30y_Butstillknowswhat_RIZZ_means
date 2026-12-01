import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync("public/index.html", "utf8");
const rizz = readFileSync("public/rizz.html", "utf8");

test("main page has all sections", () => {
  for (const id of ["agenda", "music", "committees", "info"]) {
    assert.match(html, new RegExp(`<section id="${id}"`));
  }
  assert.match(html, /Studenterhytta/);
  assert.match(html, /<section id="info"[\s\S]*?<section id="luggage" class="info-block"/);
  assert.doesNotMatch(html, /<nav[\s\S]*?href="#luggage"[\s\S]*?<\/nav>/);
});

test("pages have titles and are not indexed", () => {
  assert.match(html, /<title>[^<]+<\/title>/);
  assert.match(rizz, /<title>[^<]+<\/title>/);
  assert.match(readFileSync("public/_headers", "utf8"), /noindex/);
});

test("Cabin Cinema references local video and poster files", () => {
  const films = html.match(/<section class="info-block" aria-labelledby="films-title">([\s\S]*?)<\/section>/);
  assert.ok(films);
  assert.match(films[1], /<video controls playsinline/);
  for (const attribute of ["src", "poster"]) {
    const assets = [...films[1].matchAll(new RegExp(`\\b${attribute}="(videos/[^"]+)"`, "g"))];
    assert.ok(assets.length > 0);
    for (const [, path] of assets) {
      const file = readFileSync(`public/${path}`);
      assert.ok(file.length > 0 && file.length <= 25 * 1024 * 1024, path);
    }
  }
});

test("easter egg links to the Hard Rizz page", () => {
  assert.match(html, /rizz\.html/);
  assert.match(rizz, /Hard Rizz coming up\.\.\./);
});

test("the NO RAGRETS photo the easter egg references exists", () => {
  assert.match(rizz, /norag\.jpg/);
  assert.ok(readFileSync("public/norag.jpg").length > 1000);
});

test("Home warns about the five-click easter egg and has no idle trigger", () => {
  const home = html.match(/<section id="home"[\s\S]*?<\/section>/)?.[0];
  assert.ok(home);
  assert.match(home, /<button[^>]*id="egg"[^>]*>30<\/button>/);
  assert.match(home, /<footer[^>]*>Please do not click the number 30 five times\.<\/footer>/);
  assert.match(html, /if \(\+\+taps === 5\)[\s\S]*?location\.href = "rizz\.html"/);
  assert.doesNotMatch(html, /rizz-pop|armIdle|IDLE_MS/);
});

test("music transition uses the cut-out photo head", () => {
  assert.match(html, /thief-top\.png/);
  assert.match(html, /thief-jaw\.png/);
  assert.ok(readFileSync("public/thief-top.png").length > 1000);
  assert.ok(readFileSync("public/thief-jaw.png").length > 1000);
});

test("rizz page has the chicken game to escape", () => {
  assert.match(rizz, /const NEED = 3/);
  assert.match(rizz, /rizz-escaped/);
  assert.match(rizz, /ESCAPE THE RIZZ/);
});

test("Henrik's name in the lunch committee plays the grill scene", () => {
  const henrik = JSON.parse(readFileSync("public/committee-data.json", "utf8")).lunch.members.find(m => m.name === "Henrik Buck Christoffersen");
  assert.equal(henrik.scene, "grill");
  assert.match(readFileSync("public/committee.js", "utf8"), /grill-scene\.js/);
  for (const f of ["henrik-top", "henrik-jaw", "herman-top", "herman-jaw", "sondre-top", "sondre-jaw"]) {
    assert.ok(readFileSync(`public/crew/${f}.png`).length > 1000, f);
  }
  assert.match(readFileSync("public/grill-scene.js", "utf8"), /export async function playGrillScene/);
});

test("home transition is Herman with gatling guns", () => {
  assert.match(html, /gatling\.js/);
  assert.match(readFileSync("public/gatling.js", "utf8"), /export async function playGatling/);
});

test("music pane has the Spotify-style playlist widget", () => {
  assert.match(html, /class="spot r" id="tracklist"/);
  assert.match(html, /\/api\/songs\/list/);
});

test("card payment box ships hidden and the toggle page exists", () => {
  assert.match(html, /<div class="card pay r" id="pay" hidden>/);
  assert.match(readFileSync("public/features.html", "utf8"), /card-payments/);
});
