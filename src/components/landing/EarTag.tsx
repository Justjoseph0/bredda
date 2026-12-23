// A yellow plastic ear tag, like the ones on a pig's ear. Plain SVG: a few KB, sharp at any size.
// Matte, flat colour; its thickness shows as a darker edge on the lower right.
// It can swing on its stud once when the page loads, and swings when hovered, touched,
// or when `swingKey` changes (the calculator changes it when the date changes).
// All of it sits behind motion-safe:, so nothing moves for people who turn motion off.

import { TagNudge } from "./TagNudge";

const W = 300;
const H = 360;
const STUD = { x: 150, y: 64 };
// The stud's centre, as a share of the drawing, is the point it swings from.
const PIVOT = `${(STUD.x / W) * 100}% ${(STUD.y / H) * 100}%`;

// Colours come from the theme: accent-400 is the tag's yellow, accent-500 the side of the plastic.

// Round head, a short wide neck, then the flag.
const OUTLINE =
  "M150 12 C179 12 202 35 202 64 C202 74 200 82 197 89 C204 104 222 115 248 121 " +
  "C267 126 278 139 278 158 L280 316 C280 334 266 348 248 348 L52 348 C34 348 20 334 20 316 " +
  "L22 158 C22 139 33 126 52 121 C78 115 96 104 103 89 C100 82 98 74 98 64 C98 35 121 12 150 12 Z";

// Stamped print: each letter a touch off straight, so it reads as pressed in, not typeset.
const WOBBLE = [-1.2, 0.8, 0, 1, -0.6, 1.4, -0.8, 0.6, 1.1, -1, 0.4, -0.5];
const tilt = (text: string, from = 0) => Array.from(text, (_, i) => WOBBLE[(i + from) % WOBBLE.length]).join(" ");

type Props = {
  /** Printed small at the top left, e.g. "MAMA PIG". */
  name?: string;
  /** Printed small at the top right. */
  number?: string;
  /** The big line under "DUE", e.g. "15 APR". Longer text ("NOT CROSSED YET") is printed smaller, on two lines. */
  due?: string;
  /** The small word over the date. null leaves it out. */
  dueLabel?: string | null;
  /** Spoken by screen readers. */
  label?: string;
  /** Makes the SVG filter id unique when there is more than one tag on the page. */
  id?: string;
  swingOnLoad?: boolean;
  swingKey?: string;
  /** Fades the date in each time it changes (the calculator, together with its photo). */
  fadeDue?: boolean;
  className?: string;
};

export function EarTag({
  name = "MAMA PIG",
  number = "014",
  due = "15 APR",
  dueLabel = "DUE",
  label = "A yellow ear tag: Mama Pig, tag 014, due 15 April",
  id = "tag",
  swingOnLoad = true,
  swingKey,
  fadeDue = false,
  className = "",
}: Props) {
  const stamp = `${id}-stamp`;
  // "15 SEPT" is still a date; anything longer is words.
  const lines = due.length > 7 ? splitLines(due) : null;
  const top = nameLines(name, number);
  return (
    <div className={className}>
      <div className="-rotate-6">
        <div
          className={swingOnLoad ? "motion-safe:animate-[tag-swing_2.6s_ease-in-out_backwards]" : ""}
          style={{ transformOrigin: PIVOT }}
        >
          <TagNudge origin={PIVOT} trigger={swingKey}>
            <svg
              viewBox={`0 0 ${W} ${H}`}
              role="img"
              aria-label={label}
              className="h-auto w-full overflow-visible drop-shadow-tag"
            >
              <defs>
                {/* Ink that wobbles a little at the edges and misses in a few specks */}
                <filter id={stamp} x="-4%" y="-10%" width="108%" height="120%">
                  <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="2" seed="4" result="warp" />
                  <feDisplacementMap in="SourceGraphic" in2="warp" scale="2.6" xChannelSelector="R" yChannelSelector="G" result="wobbly" />
                  <feTurbulence type="fractalNoise" baseFrequency="0.38" numOctaves="2" seed="11" result="grain" />
                  <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -14 10.4" result="specks" />
                  <feComposite in="wobbly" in2="specks" operator="in" />
                </filter>
              </defs>

              {/* Thickness, then the face */}
              <path d={OUTLINE} transform="translate(3 5)" className="fill-accent-500" />
              <path d={OUTLINE} className="fill-accent-400" />

              {/* Plain round plastic stud, same yellow */}
              <circle cx={STUD.x + 1.2} cy={STUD.y + 2.4} r="27" className="fill-accent-500" />
              <circle cx={STUD.x} cy={STUD.y} r="27" className="fill-accent-400" />

              <g
                className="fill-ink"
                opacity="0.92"
                filter={`url(#${stamp})`}
                fontFamily="'Arial Narrow', 'sans-serif-condensed', 'Roboto Condensed', Arial, sans-serif"
                fontWeight="700"
              >
                {top.map((line, i) => (
                  <text
                    key={i}
                    x="46"
                    y={170 + i * 26}
                    fontSize="23"
                    letterSpacing="1.5"
                    rotate={tilt(line.text, 2 + i)}
                    textLength={line.squeeze}
                    lengthAdjust={line.squeeze ? "spacingAndGlyphs" : undefined}
                  >
                    {line.text}
                  </text>
                ))}
                <text x="254" y="171" fontSize="23" letterSpacing="1.5" textAnchor="end" rotate={tilt(number, 5)}>
                  {number}
                </text>
                {dueLabel && (
                  <text x="150" y={top.length > 1 ? 232 : 226} fontSize="27" letterSpacing="4" textAnchor="middle" rotate={tilt(dueLabel, 7)}>
                    {dueLabel}
                  </text>
                )}
                {lines ? (
                  lines.map((line, i) => (
                    <text
                      key={i}
                      x="150"
                      // Two lines sit in the space of the big date; one line sits in the middle of it.
                      y={(lines.length === 1 ? 290 : 262) + i * 58}
                      fontSize="54"
                      textAnchor="middle"
                      textLength={Math.min(232, line.length * 24)}
                      lengthAdjust="spacingAndGlyphs"
                      rotate={tilt(line, i * 3)}
                    >
                      {line}
                    </text>
                  ))
                ) : (
                  <text
                    key={fadeDue ? due : undefined}
                    className={fadeDue ? "animate-[tag-date-in_200ms_ease-out]" : undefined}
                    x="150"
                    y="312"
                    fontSize="88"
                    textAnchor="middle"
                    // "15 APR" fills the tag; "1 APR" is a little narrower rather than stretched.
                    textLength={Math.round((232 * Math.min(due.length, 6)) / 6)}
                    lengthAdjust="spacingAndGlyphs"
                    rotate={tilt(due)}
                  >
                    {due}
                  </text>
                )}
              </g>
            </svg>
          </TagNudge>
        </div>
      </div>
    </div>
  );
}

/** "NOT CROSSED YET" -> ["NOT CROSSED", "YET"]: words on at most two lines of up to 11 letters. */
function splitLines(text: string): string[] {
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const last = lines.length - 1;
    if (last >= 0 && (lines[last] + " " + word).length <= 11) lines[last] += " " + word;
    else lines.push(word);
  }
  return lines.length > 2 ? [lines[0], lines.slice(1).join(" ")] : lines;
}

// About 12.5 units a letter at the name's size; 208 units between the tag's two edges.
const LETTER = 12.5;
const ROW = 208;

/**
 * The name on one line beside the number, or on two lines when it is long (the second line
 * has the whole width). Never cut short: a line that is still too long is squeezed to fit.
 */
function nameLines(name: string, number: string): { text: string; squeeze?: number }[] {
  const first = ROW - (number ? number.length * LETTER + 14 : 0);
  const fit = (text: string, room: number) =>
    text.length * LETTER > room ? { text, squeeze: room } : { text };
  if (name.length * LETTER <= first) return [{ text: name }];
  const words = name.split(" ");
  let one = words[0];
  let i = 1;
  while (i < words.length && (one + " " + words[i]).length * LETTER <= first) one += " " + words[i++];
  const two = words.slice(i).join(" ");
  return two ? [fit(one, first), fit(two, ROW)] : [fit(one, first)];
}
