// A yellow plastic ear tag, like the ones on a pig's ear. Plain SVG: a few KB, sharp at any size.
// Matte, flat colour; its thickness shows as a darker edge on the lower right.
// It swings on its stud once when the page loads and nudges when hovered or touched.
// Both use motion-safe:, so nothing moves for people who turn motion off.

import { TagNudge } from "./TagNudge";

const W = 300;
const H = 360;
const STUD = { x: 150, y: 64 };
// The stud's centre, as a share of the drawing, is the point it swings from.
const PIVOT = `${(STUD.x / W) * 100}% ${(STUD.y / H) * 100}%`;

const YELLOW = "#ffcc00";
const EDGE = "#d6a200"; // the side of the plastic
const INK = "#1d1b16";

// Round head, a short wide neck, then the flag.
const OUTLINE =
  "M150 12 C179 12 202 35 202 64 C202 74 200 82 197 89 C204 104 222 115 248 121 " +
  "C267 126 278 139 278 158 L280 316 C280 334 266 348 248 348 L52 348 C34 348 20 334 20 316 " +
  "L22 158 C22 139 33 126 52 121 C78 115 96 104 103 89 C100 82 98 74 98 64 C98 35 121 12 150 12 Z";

// Stamped print: each letter a touch off straight, so it reads as pressed in, not typeset.
const tilt = (...deg: number[]) => deg.join(" ");

export function EarTag({ className = "" }: { className?: string }) {
  return (
    <div className={className}>
      <div className="-rotate-6">
        <div className="motion-safe:animate-[tag-swing_2.6s_ease-in-out_backwards]" style={{ transformOrigin: PIVOT }}>
          <TagNudge origin={PIVOT}>
            <svg
              viewBox={`0 0 ${W} ${H}`}
              role="img"
              aria-label="A yellow ear tag: Mama Pig, tag 014, due 15 April"
              className="h-auto w-full overflow-visible [filter:drop-shadow(0_6px_6px_rgb(28_8_2/0.5))]"
            >
              <defs>
                {/* Ink that wobbles a little at the edges and misses in a few specks */}
                <filter id="tag-stamp" x="-4%" y="-10%" width="108%" height="120%">
                  <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="2" seed="4" result="warp" />
                  <feDisplacementMap in="SourceGraphic" in2="warp" scale="2.6" xChannelSelector="R" yChannelSelector="G" result="wobbly" />
                  <feTurbulence type="fractalNoise" baseFrequency="0.38" numOctaves="2" seed="11" result="grain" />
                  <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -14 10.4" result="specks" />
                  <feComposite in="wobbly" in2="specks" operator="in" />
                </filter>
              </defs>

              {/* Thickness, then the face */}
              <path d={OUTLINE} transform="translate(3 5)" fill={EDGE} />
              <path d={OUTLINE} fill={YELLOW} />

              {/* Plain round plastic stud, same yellow */}
              <circle cx={STUD.x + 1.2} cy={STUD.y + 2.4} r="27" fill={EDGE} />
              <circle cx={STUD.x} cy={STUD.y} r="27" fill={YELLOW} />

              <g
                fill={INK}
                opacity="0.92"
                filter="url(#tag-stamp)"
                fontFamily="'Arial Narrow', 'sans-serif-condensed', 'Roboto Condensed', Arial, sans-serif"
                fontWeight="700"
              >
                <text x="46" y="170" fontSize="23" letterSpacing="1.5" rotate={tilt(0, -1.5, 1, 0, 0, 1.5, -1, 0.5)}>
                  MAMA PIG
                </text>
                <text x="254" y="171" fontSize="23" letterSpacing="1.5" textAnchor="end" rotate={tilt(1, -1, 0.5)}>
                  014
                </text>
                <text x="150" y="226" fontSize="27" letterSpacing="4" textAnchor="middle" rotate={tilt(-1, 1.5, 0)}>
                  DUE
                </text>
                <text
                  x="150"
                  y="312"
                  fontSize="88"
                  textAnchor="middle"
                  textLength="232"
                  lengthAdjust="spacingAndGlyphs"
                  rotate={tilt(-1.2, 0.8, 0, 1, -0.6, 1.4)}
                >
                  15 APR
                </text>
              </g>
            </svg>
          </TagNudge>
        </div>
      </div>
    </div>
  );
}
