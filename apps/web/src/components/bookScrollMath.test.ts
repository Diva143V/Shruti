import assert from "node:assert/strict";
import test from "node:test";
import { computeBookFrame, leafZ } from "./bookScrollMath.js";

const numericValue = (cssValue: string): number => {
  const parsed = Number.parseFloat(cssValue);
  assert.ok(Number.isFinite(parsed), `Expected finite CSS number, got "${cssValue}"`);
  return parsed;
};

test("leafZ switches cleanly from right stack to left stack at -90deg", () => {
  assert.equal(leafZ(0, 20, 3), 20);
  assert.equal(leafZ(-89.9, 20, 3), 20);
  assert.equal(leafZ(-90, 20, 3), 3);
  assert.equal(leafZ(-180, 20, 3), 3);
});

test("computeBookFrame returns finite bounded values across full scroll and extreme pointer", () => {
  for (const px of [-3, -1, 0, 1, 3]) {
    for (const py of [-3, -1, 0, 1, 3]) {
      for (let i = 0; i <= 20; i += 1) {
        const progress = i / 20;
        const vars = computeBookFrame(progress, px, py);
        for (const [key, value] of Object.entries(vars)) {
          assert.ok(
            !value.includes("NaN") && !value.includes("Infinity"),
            `${key} at p=${progress} produced invalid value "${value}"`,
          );
          numericValue(value);
        }

        for (const clampedKey of [
          "--quote-ink",
          "--voice-wave",
          "--guide-step-1",
          "--guide-step-2",
          "--guide-step-3",
          "--mote-glow",
          "--paper-burst",
          "--reading-light",
          "--spine-shadow",
        ]) {
          const v = numericValue(vars[clampedKey]);
          assert.ok(
            v >= 0 && v <= 1,
            `${clampedKey} out of [0,1] at p=${progress}: ${v}`,
          );
        }
      }
    }
  }
});

test("cover angle turns monotonically from 0deg to -180deg", () => {
  let prev = 0;
  for (let i = 0; i <= 40; i += 1) {
    const vars = computeBookFrame(i / 40, 0, 0);
    const angle = numericValue(vars["--book-cover-angle"]);
    assert.ok(angle <= prev + 1e-6, `Cover moved backwards at step ${i}: ${angle} > ${prev}`);
    assert.ok(angle >= -180 && angle <= 0);
    prev = angle;
  }
  assert.equal(numericValue(computeBookFrame(0, 0, 0)["--book-cover-angle"]), 0);
  assert.equal(numericValue(computeBookFrame(1, 0, 0)["--book-cover-angle"]), -180);
});

test("turning leaves maintain strict Z order on both stacks with zero collisions", () => {
  const leafKeys = [
    ["--book-cover-angle", "--cover-z"],
    ["--book-leaf-angle", "--intro-z"],
    ["--book-gita-angle", "--gita-z"],
    ["--book-voice-angle", "--voice-z"],
    ["--book-fan1-angle", "--fan1-z"],
    ["--book-fan2-angle", "--fan2-z"],
    ["--book-fan3-angle", "--fan3-z"],
    ["--book-last-angle", "--last-z"],
  ] as const;

  for (let i = 0; i <= 50; i += 1) {
    const vars = computeBookFrame(i / 50, 0, 0);
    const rightZs: number[] = [];
    const leftZs: number[] = [];
    for (const [angleKey, zKey] of leafKeys) {
      const angle = numericValue(vars[angleKey]);
      const z = numericValue(vars[zKey]);
      if (angle > -90) rightZs.push(z);
      else leftZs.push(z);
    }
    // Right stack must strictly descend (frontmost earlier leaf on top).
    for (let j = 1; j < rightZs.length; j += 1) {
      assert.ok(rightZs[j - 1] > rightZs[j], `Right stack Z collision at p=${i / 50}: ${rightZs}`);
    }
    // Left stack must strictly ascend (latest turned leaf on top).
    for (let j = 1; j < leftZs.length; j += 1) {
      assert.ok(leftZs[j - 1] < leftZs[j], `Left stack Z collision at p=${i / 50}: ${leftZs}`);
    }
  }
});

test("chapter anchor stops land on settled spreads with expected reveals", () => {
  const openBook = computeBookFrame(0.25, 0, 0);
  assert.equal(numericValue(openBook["--book-cover-angle"]), -180);
  assert.equal(numericValue(openBook["--book-leaf-angle"]), -180);
  assert.equal(numericValue(openBook["--book-gita-angle"]), 0);
  assert.equal(numericValue(openBook["--quote-ink"]), 1);

  const voices = computeBookFrame(0.5, 0, 0);
  assert.equal(numericValue(voices["--book-gita-angle"]), -180);
  assert.equal(numericValue(voices["--book-voice-angle"]), 0);
  assert.equal(numericValue(voices["--voice-wave"]), 1);

  // Mobile has a shorter sticky stage (43svh), so anchor stops occur slightly earlier.
  const mobileOpenBook = computeBookFrame(0.219, 0, 0);
  assert.equal(numericValue(mobileOpenBook["--quote-ink"]), 1);
  const mobileVoices = computeBookFrame(0.438, 0, 0);
  assert.equal(numericValue(mobileVoices["--voice-wave"]), 1);

  const howItWorks = computeBookFrame(0.75, 0, 0);
  assert.equal(numericValue(howItWorks["--book-last-angle"]), -180);
  assert.equal(numericValue(howItWorks["--guide-step-1"]), 1);
  assert.ok(numericValue(howItWorks["--guide-step-2"]) > 0.7);
});

test("dynamic paper stacks shift weight from right to left as book opens", () => {
  const start = computeBookFrame(0, 0, 0);
  const mid = computeBookFrame(0.5, 0, 0);
  const end = computeBookFrame(1, 0, 0);

  assert.ok(numericValue(start["--stack-right"]) > numericValue(mid["--stack-right"]));
  assert.ok(numericValue(mid["--stack-right"]) > numericValue(end["--stack-right"]));
  assert.ok(numericValue(start["--stack-left"]) < numericValue(mid["--stack-left"]));
  assert.ok(numericValue(mid["--stack-left"]) < numericValue(end["--stack-left"]));
});
