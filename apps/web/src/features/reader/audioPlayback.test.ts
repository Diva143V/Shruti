import assert from "node:assert/strict";
import test from "node:test";
import { pickNaturalBrowserVoice } from "./audioPlayback.js";

function mockVoice(
  name: string,
  lang: string,
  localService = true,
  isDefault = false
): SpeechSynthesisVoice {
  return {
    name,
    lang,
    localService,
    default: isDefault,
    voiceURI: name,
  };
}

test("pickNaturalBrowserVoice prefers Online/Natural neural voices over legacy SAPI voices", () => {
  const voices = [
    mockVoice("Microsoft Ravi - English (India)", "en-IN", true, true),
    mockVoice("Microsoft David - English (United States)", "en-US", true, false),
    mockVoice("Microsoft Neerja Online (Natural) - English (India)", "en-IN", false, false),
    mockVoice("Google UK English Female", "en-GB", false, false),
  ];

  const chosen = pickNaturalBrowserVoice(voices, "en-IN");
  assert.ok(chosen);
  assert.equal(chosen.name, "Microsoft Neerja Online (Natural) - English (India)");
});

test("pickNaturalBrowserVoice falls back gracefully to any natural English voice", () => {
  const voices = [
    mockVoice("Microsoft David - English (United States)", "en-US", true, true),
    mockVoice("Google UK English Female", "en-GB", false, false),
  ];

  const chosen = pickNaturalBrowserVoice(voices, "en-IN");
  assert.ok(chosen);
  assert.equal(chosen.name, "Google UK English Female");
});
