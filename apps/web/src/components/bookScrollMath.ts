export const clamp = (value: number, min = 0, max = 1): number =>
  Math.max(min, Math.min(max, value));

export function ease(value: number, start: number, end: number): number {
  const t = clamp((value - start) / (end - start));
  return t * t * (3 - 2 * t);
}

/**
 * Returns the Z plane (in px) for a turning leaf.
 * Switching instantaneously at -90deg (edge-on) keeps the right stack ordered
 * cover -> guide and mirrors the left stack guide -> cover with zero z-fighting.
 */
export function leafZ(angleDeg: number, rightZ: number, leftZ: number): number {
  return angleDeg > -90 ? rightZ : leftZ;
}

const fmt = (value: number, digits = 3): string => {
  const rounded = Number(value.toFixed(digits));
  return Object.is(rounded, -0) ? "0" : String(rounded);
};

export function computeBookFrame(
  rawProgress: number,
  rawPointerX = 0,
  rawPointerY = 0,
): Record<string, string> {
  const progress = clamp(rawProgress);
  const px = clamp(rawPointerX, -1, 1);
  const py = clamp(rawPointerY, -1, 1);

  // Leaf turn windows aligned so every chapter stop (0, .25, .50, .75, 1.0)
  // lands cleanly on a settled two-page spread:
  //   0.00 #cover        -> closed leather cover with foil sheen
  //   0.25 #open-book    -> quote (left) + Gita illustration (right)
  //   0.50 #voices       -> Socratic reply (left) + equalizer waveform (right)
  //   0.55–0.73          -> voice flips + 3-leaf parchment fan + guide lands
  //   0.75 #how-it-works -> Read / Listen / Debate (left) + "What would you ask?" (right)
  //   1.00 #your-turn    -> spread settles left beside CTA with curled paper burst
  const cover = ease(progress, 0.03, 0.15);
  const intro = ease(progress, 0.09, 0.21);
  const gita = ease(progress, 0.31, 0.44);
  const voice = ease(progress, 0.54, 0.65);
  const fan1 = ease(progress, 0.57, 0.67);
  const fan2 = ease(progress, 0.59, 0.69);
  const fan3 = ease(progress, 0.61, 0.71);
  const guide = ease(progress, 0.63, 0.73);

  const coverAngle = -180 * cover;
  const introAngle = -180 * intro;
  const gitaAngle = -180 * gita;
  const voiceAngle = -180 * voice;
  const fan1Angle = -180 * fan1;
  const fan2Angle = -180 * fan2;
  const fan3Angle = -180 * fan3;
  const guideAngle = -180 * guide;

  // Camera framing & exit lift into #sample-debate.
  const centered = ease(progress, 0.06, 0.22);
  const finale = ease(progress, 0.82, 0.99);
  const readingLight = ease(progress, 0.14, 0.26) * (1 - ease(progress, 0.84, 0.98));
  const spineShadow = ease(progress, 0.06, 0.22) * (1 - 0.28 * finale);

  // Dynamic page stack thickness shifting weight across the spine.
  const turnMass = (intro + gita + voice + fan1 + fan2 + fan3 + guide) / 7;
  const stackRight = clamp(1 - 0.78 * turnMass);
  const stackLeft = clamp(turnMass);

  // Two-wave atmosphere: warm dust motes while open, paper burst around #your-turn.
  const moteGlow = ease(progress, 0.18, 0.32) * (1 - ease(progress, 0.82, 0.96));
  const paperBurst = ease(progress, 0.74, 0.84) * (1 - ease(progress, 0.97, 1));

  // Scroll-synced ink & waveform reveals timed so both desktop (p=.25/.50)
  // and mobile shorter-stage travel (p≈.219/.438) arrive fully revealed.
  const quoteInk = ease(progress, 0.13, 0.215);
  const voiceWave = ease(progress, 0.35, 0.435) * (1 - 0.12 * ease(progress, 0.56, 0.66));
  const guideStep1 = ease(progress, 0.68, 0.74);
  const guideStep2 = ease(progress, 0.71, 0.77);
  const guideStep3 = ease(progress, 0.74, 0.8);

  // Diagonal foil highlight sweep across the Shruti cover + subtle pointer offset.
  const coverSheen = -35 + 170 * cover + px * 18;

  // Subtle pointer parallax composed cleanly with scroll camera angles.
  const tilt = 8 + 3.5 * cover + 4 * finale - py * 2.8;
  const yaw = px * 4.5;
  const roll = -3 + 3 * cover - 4 * finale + px * 1.1;
  const scale = 0.88 + 0.05 * cover - 0.23 * finale;
  const shift = 15 * (1 - centered) - 22 * finale;
  const exitLift = -22 * readingLight - 36 * finale;

  return {
    "--book-cover-angle": `${fmt(coverAngle, 2)}deg`,
    "--book-leaf-angle": `${fmt(introAngle, 2)}deg`,
    "--book-gita-angle": `${fmt(gitaAngle, 2)}deg`,
    "--book-voice-angle": `${fmt(voiceAngle, 2)}deg`,
    "--book-fan1-angle": `${fmt(fan1Angle, 2)}deg`,
    "--book-fan2-angle": `${fmt(fan2Angle, 2)}deg`,
    "--book-fan3-angle": `${fmt(fan3Angle, 2)}deg`,
    "--book-last-angle": `${fmt(guideAngle, 2)}deg`,

    "--cover-z": `${leafZ(coverAngle, 24, 2)}px`,
    "--intro-z": `${leafZ(introAngle, 20, 5)}px`,
    "--gita-z": `${leafZ(gitaAngle, 16, 8)}px`,
    "--voice-z": `${leafZ(voiceAngle, 13, 11)}px`,
    "--fan1-z": `${leafZ(fan1Angle, 11, 13)}px`,
    "--fan2-z": `${leafZ(fan2Angle, 9, 15)}px`,
    "--fan3-z": `${leafZ(fan3Angle, 7, 17)}px`,
    "--last-z": `${leafZ(guideAngle, 5, 20)}px`,

    "--intro-page-shade": fmt(Math.sin(intro * Math.PI)),
    "--gita-page-shade": fmt(Math.sin(gita * Math.PI)),
    "--voice-page-shade": fmt(Math.sin(voice * Math.PI)),
    "--fan-page-shade": fmt(Math.max(Math.sin(fan1 * Math.PI), Math.sin(fan2 * Math.PI), Math.sin(fan3 * Math.PI))),
    "--last-page-shade": fmt(Math.sin(guide * Math.PI)),

    "--intro-curl": fmt(Math.sin(intro * Math.PI)),
    "--gita-curl": fmt(Math.sin(gita * Math.PI)),
    "--voice-curl": fmt(Math.sin(voice * Math.PI)),
    "--fan1-curl": fmt(Math.sin(fan1 * Math.PI)),
    "--fan2-curl": fmt(Math.sin(fan2 * Math.PI)),
    "--fan3-curl": fmt(Math.sin(fan3 * Math.PI)),
    "--last-curl": fmt(Math.sin(guide * Math.PI)),

    "--ribbon-sway": `${fmt(Math.sin(cover * Math.PI) * -22 - 5 + px * 4, 2)}deg`,
    "--cover-sheen": `${fmt(coverSheen, 2)}%`,
    "--stack-right": fmt(stackRight),
    "--stack-left": fmt(stackLeft),
    "--spine-shadow": fmt(spineShadow),

    "--book-mobile-shift": `${fmt(-24 * (1 - centered), 2)}%`,
    "--book-shift": `${fmt(shift, 2)}%`,
    "--book-exit-lift": `${fmt(exitLift, 1)}px`,
    "--book-tilt": `${fmt(tilt, 2)}deg`,
    "--book-yaw": `${fmt(yaw, 2)}deg`,
    "--book-roll": `${fmt(roll, 2)}deg`,
    "--book-scale": fmt(scale),
    "--book-glow": fmt(0.48 + 0.44 * cover),
    "--shadow-x": `${fmt(-px * 18, 1)}px`,
    "--shadow-y": `${fmt(-py * 8, 1)}px`,

    "--reading-light": fmt(readingLight),
    "--mote-glow": fmt(moteGlow),
    "--paper-burst": fmt(paperBurst),
    "--paper-drift": `${fmt((progress - 0.85) * 190, 2)}vw`,
    "--scene-turn": `${fmt(progress * 42 - 18, 2)}deg`,

    "--quote-ink": fmt(quoteInk),
    "--voice-wave": fmt(voiceWave),
    "--guide-step-1": fmt(guideStep1),
    "--guide-step-2": fmt(guideStep2),
    "--guide-step-3": fmt(guideStep3),
  };
}
