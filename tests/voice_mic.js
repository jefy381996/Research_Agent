/* Does it give the microphone back?
 *
 * A page that takes the microphone and does not give it back is not merely
 * untidy. The browser keeps showing the recording indicator, and on most
 * systems no other application can open the device until this one lets go -
 * so a voice toggle left on quietly breaks every other program that wants a
 * microphone, with nothing on screen to say why.
 *
 * Stopping on the button was already handled. The four ways a conversation
 * ends without anybody stopping it were not: switching tab, leaving the page,
 * the browser going to the background, and simply walking away.
 *
 * The microphone is faked at the level the code holds it - a stream of tracks
 * that record whether anything stopped them - because "is the device still
 * held" is the only question here and it is not one a screenshot can answer.
 *
 * Run against a served instance:  node tests/voice_mic.js [url]
 */
const { chromium } = require("playwright");
const URL = process.argv[2] || "http://127.0.0.1:8099/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, total = 0;
const fails = [];
function check(label, ok, detail) {
  total += 1;
  if (ok) { pass += 1; console.log("  PASS  " + label); }
  else { fails.push(label); console.log("  FAIL  " + label + (detail ? "\n        " + detail : "")); }
}

/* A microphone that keeps a record of what was done to it, and no browser
   recogniser at all, so the hosted path is the one being driven. */
const FAKE_MIC = () => {
  delete window.SpeechRecognition;
  delete window.webkitSpeechRecognition;
  window.__mic = { opened: 0, tracks: [] };

  function makeTrack() {
    const t = {
      kind: "audio", readyState: "live",
      stop() { t.readyState = "ended"; },
    };
    window.__mic.tracks.push(t);
    return t;
  }
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: () => {
        window.__mic.opened += 1;
        const t = makeTrack();
        return Promise.resolve({ getTracks: () => [t], getAudioTracks: () => [t] });
      },
    },
  });

  class FakeAnalyser {
    constructor() { this.fftSize = 512; this.smoothingTimeConstant = 0; }
    getByteTimeDomainData(buf) { buf.fill(128); }   // a silent room
  }
  class FakeCtx {
    constructor() { this.state = "running"; FakeCtx.closed = false; }
    createAnalyser() { return new FakeAnalyser(); }
    createMediaStreamSource() { return { connect() {} }; }
    resume() { return Promise.resolve(); }
    close() { FakeCtx.closed = true; this.state = "closed"; return Promise.resolve(); }
  }
  window.AudioContext = FakeCtx;
  window.webkitAudioContext = FakeCtx;
  window.__ctxClosed = () => !!FakeCtx.closed;

  class FakeRecorder {
    constructor() { this.state = "inactive"; window.__mic.recorder = this; }
    static isTypeSupported() { return true; }
    start() { this.state = "recording"; }
    stop() { this.state = "inactive"; if (this.onstop) this.onstop(); }
  }
  window.MediaRecorder = FakeRecorder;
};

const held = (page) => page.evaluate(
  () => window.__mic.tracks.filter((t) => t.readyState === "live").length);

async function conversation(page) {
  await page.evaluate(() => Voice.listen({ onHeard: () => {} }));
  await sleep(400);
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));

  // The service says it can hear, so the hosted path opens the device.
  await page.route("**/api/voice/status", (r) => r.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify({ listen: true, speak: false, listen_model: "x", speak_voice: "" }),
  }));
  await page.clock.install();
  await page.addInitScript(FAKE_MIC);
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.DATA && window.DATA.rows && window.DATA.rows.length > 0,
    null, { timeout: 90000 });
  await sleep(500);

  check("nothing holds the microphone before anybody asks", await held(page) === 0);

  /* ── pressing the button again ─────────────────────────────────────── */
  await conversation(page);
  check("starting a conversation opens the microphone", await held(page) === 1,
    `${await held(page)} live track(s)`);
  check("and the page says it is open",
    await page.evaluate(() => Voice.micIsOpen()) === true);

  await page.evaluate(() => Voice.stopListening());
  await sleep(200);
  check("pressing it again gives the device back", await held(page) === 0,
    `${await held(page)} live track(s) left`);
  check("and the page agrees it is closed",
    await page.evaluate(() => Voice.micIsOpen()) === false);
  check("the audio context is closed too, not just the tracks",
    await page.evaluate(() => window.__ctxClosed()) === true);

  /* ── switching away from the tab ───────────────────────────────────── */
  await conversation(page);
  check("a second conversation opens it again", await held(page) === 1);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await sleep(300);
  check("switching away from the tab gives the device back", await held(page) === 0,
    `${await held(page)} live track(s) left`);
  check("and the conversation is actually over, not paused",
    await page.evaluate(() => Voice.wantsToListen()) === false);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
  });

  /* ── leaving the page ──────────────────────────────────────────────── */
  await conversation(page);
  check("a third conversation opens it again", await held(page) === 1);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await sleep(300);
  check("leaving the page gives the device back", await held(page) === 0,
    `${await held(page)} live track(s) left`);

  /* ── walking away ──────────────────────────────────────────────────── */
  const states = [];
  await page.exposeFunction("__st", (s, d) => states.push(s + (d ? ":" + d : "")));
  await page.evaluate(() => Voice.listen({
    onHeard: () => {}, onState: (s, d) => window.__st(s, d),
  }));
  await sleep(400);
  check("a fourth conversation opens it again", await held(page) === 1);
  /* Ten minutes of nobody saying anything, without waiting ten minutes.

     It used to be ninety seconds, and ninety seconds is a pause in a
     conversation rather than the end of one: somebody asks, listens to half
     a minute of answer, thinks about it, and asks again. The conversation
     kept ending itself between questions, which is what made the microphone
     something to press again for every other question. The number that
     matters for holding the device is this one, and the three immediate
     ways out - the end button, switching tab, leaving the page - are each
     checked above. */
  await page.clock.fastForward("11:00");
  await sleep(400);
  check("a conversation nobody is having ends by itself", await held(page) === 0,
    `${await held(page)} live track(s) left after 95 seconds of silence`);
  check("and it says why rather than going quiet",
    states.some((s) => s.includes("went-quiet")), JSON.stringify(states.slice(-4)));

  check("no page errors", errors.length === 0, errors.slice(0, 2).join(" | "));

  console.log(`\nMicrophone: ${pass}/${total}`);
  if (fails.length) console.log("failed:\n  " + fails.join("\n  "));
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})();
