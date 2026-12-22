// Drawings of a phone screen for the install guide: what the farmer will see, with a finger
// showing where to tap. Plain SVG drawn in code: a few kilobytes in total, nothing to download
// on a slow network, and sharp on any screen. The finger's movement is in globals.css
// (.install-finger, .install-ring) and stops when the phone is set to reduce motion.

type Shot = { className?: string };

// The phone is 240 × 480. The screen inside runs from (9, 9) to (231, 471).
const W = 240;
const H = 480;

function Phone({ className, label, children }: Shot & { label: string; children: React.ReactNode }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={className} role="img" aria-label={label}>
      <rect width={W} height={H} rx="36" className="fill-ink" />
      <clipPath id="install-screen">
        <rect x="9" y="9" width="222" height="462" rx="28" />
      </clipPath>
      <g clipPath="url(#install-screen)">
        <rect x="9" y="9" width="222" height="462" className="fill-white" />
        {children}
      </g>
    </svg>
  );
}

function StatusBar({ light = false }: { light?: boolean }) {
  const c = light ? "fill-white" : "fill-ink";
  return (
    <g>
      <text x="30" y="29" fontSize="12" fontWeight="700" className={c}>
        12:30
      </text>
      <rect x="186" y="20" width="22" height="11" rx="3" className={c} opacity="0.85" />
      <rect x="170" y="23" width="3" height="8" rx="1" className={c} />
      <rect x="175" y="21" width="3" height="10" rx="1" className={c} />
    </g>
  );
}

/** The Bredda app icon: the same mark as the logo (src/components/Logo.tsx). */
function BreddaIcon({ x, y, size }: { x: number; y: number; size: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size / 40})`}>
      <rect width="40" height="40" rx="11" className="fill-brand-800" />
      <path d="M13 8.5v23" className="stroke-white" strokeWidth="4.2" strokeLinecap="round" />
      <circle cx="21.5" cy="23" r="7.4" fill="none" className="stroke-white" strokeWidth="4.2" />
      <circle cx="21.5" cy="23" r="2.6" className="fill-accent-400" />
    </g>
  );
}

/**
 * A finger tapping at (x, y): it slides in, presses, and a yellow ring shows the tap.
 * The hand comes from below right, or `from` below left or above, so it never hides the words.
 */
function Finger({ x, y, from = "right" }: { x: number; y: number; from?: "right" | "left" | "above" }) {
  const turn = from === "left" ? " scale(-1 1)" : from === "above" ? " rotate(180)" : "";
  return (
    <g transform={`translate(${x} ${y})`} aria-hidden>
      <circle r="14" className="install-ring fill-none stroke-accent-400" strokeWidth="5" />
      <g transform={turn.trim() || undefined}>
        <g className="install-finger">
          <path
            d="M-5 3a5 5 0 0 1 10 0v19l1.5-1a5 5 0 0 1 8.5 2.6l1-.4a5 5 0 0 1 8 3l.8-.2a5 5 0 0 1 6.2 4.6V44c0 11-7.5 19-18 19h-6c-6.5 0-10.5-2.6-14-8L-17 39a5 5 0 0 1 7.6-6.3L-5 37Z"
            className="fill-[#e3a878] stroke-ink"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          <path d="M6 23v8M15 27v6M24 31v4" className="stroke-ink" strokeWidth="2" strokeLinecap="round" />
        </g>
      </g>
    </g>
  );
}

/** Grey bars standing in for text. */
function Bars({
  x,
  y,
  widths,
  gap = 14,
  h = 7,
}: {
  x: number;
  y: number;
  widths: number[];
  gap?: number;
  h?: number;
}) {
  return (
    <g className="fill-line">
      {widths.map((w, i) => (
        <rect key={i} x={x} y={y + i * gap} width={w} height={h} rx={h / 2} />
      ))}
    </g>
  );
}

/** A sketch of a Bredda page, behind the browser's bars. */
function BreddaPage({ top }: { top: number }) {
  return (
    <g>
      <BreddaIcon x={24} y={top + 10} size={26} />
      <rect x="58" y={top + 18} width="58" height="10" rx="5" className="fill-brand-800" />
      <rect x="24" y={top + 54} width="150" height="16" rx="8" className="fill-ink" opacity="0.85" />
      <rect x="20" y={top + 86} width="200" height="78" rx="16" className="fill-brand-800" />
      <rect x="34" y={top + 102} width="110" height="10" rx="5" className="fill-white" opacity="0.9" />
      <rect x="34" y={top + 120} width="80" height="8" rx="4" className="fill-white" opacity="0.6" />
      <rect x="34" y={top + 138} width="172" height="16" rx="8" className="fill-accent-400" />
      <Bars x={24} y={top + 184} widths={[150, 120, 170, 90, 140]} gap={18} h={9} />
    </g>
  );
}

function Dim() {
  return <rect x="0" y="0" width={W} height={H} className="fill-ink" opacity="0.45" />;
}

/** Three dots, upright (Chrome) or lying down (iPhone and app browsers). */
function Dots({ x, y, flat = false }: { x: number; y: number; flat?: boolean }) {
  return (
    <g className="fill-ink">
      {[-8, 0, 8].map((d) => (
        <circle key={d} cx={flat ? x + d : x} cy={flat ? y : y + d} r="3" />
      ))}
    </g>
  );
}

// ---- Chrome on Android ----------------------------------------------------------------------

function ChromeBar() {
  return (
    <g>
      <rect x="9" y="38" width="222" height="44" className="fill-[#f1ebe6]" />
      <rect
        x="20"
        y="46"
        width="168"
        height="28"
        rx="14"
        className="fill-white stroke-line"
        strokeWidth="1.5"
      />
      <path d="M33 57v-3a4 4 0 0 1 8 0v3" className="fill-none stroke-muted" strokeWidth="1.8" />
      <rect x="31" y="57" width="12" height="9" rx="2" className="fill-muted" />
      <rect x="50" y="56" width="70" height="8" rx="4" className="fill-line" />
    </g>
  );
}

export function ChromeDots(p: Shot) {
  return (
    <Phone {...p} label="Chrome, with the three dots at the top right">
      <StatusBar />
      <ChromeBar />
      <Dots x={212} y={60} />
      <BreddaPage top={96} />
      <Finger x={212} y={64} from="left" />
    </Phone>
  );
}

function MenuRow({
  y,
  text,
  on = false,
  icon,
}: {
  y: number;
  text?: string;
  on?: boolean;
  icon?: React.ReactNode;
}) {
  return (
    <g>
      {on && <rect x="86" y={y - 2} width="140" height="34" className="fill-accent-100" />}
      {icon ?? <rect x="98" y={y + 9} width="12" height="12" rx="3" className="fill-line" />}
      {text ? (
        <text x="118" y={y + 20} fontSize="10.5" fontWeight="800" className="fill-ink">
          {text}
        </text>
      ) : (
        <rect x="118" y={y + 11} width={70 + ((y * 7) % 30)} height="8" rx="4" className="fill-line" />
      )}
    </g>
  );
}

/** A phone with a "+" on it: the icon Chrome shows next to "Add to home screen". */
function AddPhoneIcon({ x, y }: { x: number; y: number }) {
  return (
    <g
      transform={`translate(${x} ${y})`}
      className="fill-none stroke-ink"
      strokeWidth="1.8"
      strokeLinecap="round"
    >
      <rect x="0" y="-1" width="10" height="16" rx="2" />
      <path d="M12 7h6M15 4v6" />
    </g>
  );
}

export function ChromeMenu(p: Shot) {
  return (
    <Phone {...p} label="Chrome's menu, with Add to home screen">
      <StatusBar />
      <ChromeBar />
      <BreddaPage top={96} />
      <Dim />
      <rect x="86" y="40" width="140" height="300" rx="12" className="fill-white" />
      <g className="fill-line">
        {[104, 128, 152, 176].map((x) => (
          <rect key={x} x={x} y="54" width="14" height="14" rx="3" />
        ))}
      </g>
      {[84, 118, 152, 186].map((y) => (
        <MenuRow key={y} y={y} />
      ))}
      <MenuRow y={220} text="Add to home screen" on icon={<AddPhoneIcon x={97} y={228} />} />
      {[256, 290].map((y) => (
        <MenuRow key={y} y={y} />
      ))}
      <Finger x={104} y={241} />
    </Phone>
  );
}

export function ChromeInstall(p: Shot) {
  return (
    <Phone {...p} label="The Install box, with the Install button">
      <StatusBar />
      <ChromeBar />
      <BreddaPage top={96} />
      <Dim />
      <rect x="22" y="160" width="196" height="160" rx="20" className="fill-white" />
      <text x="40" y="192" fontSize="15" fontWeight="800" className="fill-ink">
        Install app
      </text>
      <BreddaIcon x={40} y={208} size={40} />
      <text x="92" y="226" fontSize="14" fontWeight="800" className="fill-ink">
        Bredda
      </text>
      <rect x="92" y="234" width="66" height="7" rx="3.5" className="fill-line" />
      <text x="80" y="298" fontSize="13" fontWeight="700" className="fill-muted">
        Cancel
      </text>
      <rect x="136" y="278" width="76" height="30" rx="15" className="fill-brand-800" />
      <text x="166" y="298" fontSize="13" fontWeight="800" textAnchor="middle" className="fill-white">
        Install
      </text>
      <Finger x={203} y={309} />
    </Phone>
  );
}

// ---- The home screen ------------------------------------------------------------------------

const APP_COLOURS = ["#d9cfc6", "#c9d7e3", "#d8e4cf", "#ead2c9", "#e5dcc0", "#d3cfe0"];

/** The phone's home screen with Bredda on it. `finger` shows a tap on Bredda. */
export function HomeScreen({ finger = true, ...p }: Shot & { finger?: boolean }) {
  // 4 columns × 4 rows of apps; Bredda takes the second row, second column.
  const cols = [30, 82, 134, 186];
  const rows = [70, 140, 210, 280];
  return (
    <Phone {...p} label="The home screen, with the Bredda app on it">
      <rect x="9" y="9" width="222" height="462" className="fill-[#3d5a6c]" />
      <circle cx="200" cy="420" r="140" className="fill-[#4a6b7d]" />
      <StatusBar light />
      {rows.map((y, r) =>
        cols.map((x, c) => {
          const bredda = r === 1 && c === 1;
          return (
            <g key={`${r}${c}`}>
              {bredda ? (
                <>
                  {!finger && (
                    <circle
                      cx={x + 20}
                      cy={y + 20}
                      r="29"
                      className="fill-none stroke-accent-400"
                      strokeWidth="4"
                    />
                  )}
                  <BreddaIcon x={x} y={y} size={40} />
                  <text
                    x={x + 20}
                    y={y + 56}
                    fontSize="11"
                    fontWeight="800"
                    textAnchor="middle"
                    className="fill-white"
                  >
                    Bredda
                  </text>
                </>
              ) : (
                <>
                  <rect x={x} y={y} width="40" height="40" rx="11" fill={APP_COLOURS[(r * 4 + c) % 6]} />
                  <rect
                    x={x + 6}
                    y={y + 49}
                    width="28"
                    height="6"
                    rx="3"
                    className="fill-white"
                    opacity="0.5"
                  />
                </>
              )}
            </g>
          );
        }),
      )}
      <rect x="20" y="398" width="200" height="60" rx="22" className="fill-white" opacity="0.25" />
      {[38, 90, 142, 194].map((x, i) => (
        <rect key={x} x={x - 4} y="408" width="40" height="40" rx="11" fill={APP_COLOURS[(i + 2) % 6]} />
      ))}
      {finger && <Finger x={98} y={139} from="above" />}
    </Phone>
  );
}

// ---- Safari on iPhone -----------------------------------------------------------------------

/** The Share button: a box with an arrow going up out of it. */
function ShareIcon({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g
      transform={`translate(${x} ${y}) scale(${s})`}
      className="fill-none stroke-[#1a6fd1]"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M-4 -3h-3v13h14V-3h-3" />
      <path d="M0 4V-10M-4.5 -5.5 0 -10l4.5 4.5" />
    </g>
  );
}

/** Safari before iOS 26: the address at the bottom and a toolbar with Share in the middle. */
export function SafariShare(p: Shot) {
  return (
    <Phone {...p} label="Safari, with the Share button at the bottom">
      <StatusBar />
      <BreddaPage top={44} />
      <rect x="9" y="384" width="222" height="87" className="fill-[#f4f2f0]" />
      <rect x="20" y="392" width="200" height="30" rx="10" className="fill-white" />
      <rect x="80" y="404" width="80" height="7" rx="3.5" className="fill-line" />
      <g
        className="fill-none stroke-[#1a6fd1]"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M36 438l-6 6 6 6M68 438l6 6-6 6" />
        <path d="M159 437c4-2 10-2 14 0v14c-4-2-10-2-14 0zM173 437c4-2 10-2 14 0v14c-4-2-10-2-14 0z" />
        <rect x="199" y="437" width="12" height="12" rx="2" />
        <path d="M203 434h10v10" />
      </g>
      <ShareIcon x={120} y={446} />
      <Finger x={120} y={438} from="above" />
    </Phone>
  );
}

/** Safari on iOS 26 and later: a round ⋯ button at the bottom right. */
export function SafariDots(p: Shot) {
  return (
    <Phone {...p} label="Safari, with the three dots at the bottom right">
      <StatusBar />
      <BreddaPage top={44} />
      <circle cx="38" cy="438" r="20" className="fill-[#f4f2f0] stroke-line" />
      <path d="M41 430l-7 8 7 8" className="fill-none stroke-ink" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="64" y="418" width="112" height="40" rx="20" className="fill-[#f4f2f0] stroke-line" />
      <rect x="88" y="434" width="64" height="8" rx="4" className="fill-line" />
      <circle cx="202" cy="438" r="20" className="fill-[#f4f2f0] stroke-line" />
      <Dots x={202} y={438} flat />
      <Finger x={202} y={432} from="above" />
    </Phone>
  );
}

/** iOS 26: the menu from the ⋯ button, with Share at the top. */
export function SafariMenuShare(p: Shot) {
  return (
    <Phone {...p} label="Safari's menu, with Share at the top">
      <StatusBar />
      <BreddaPage top={44} />
      <Dim />
      <rect x="76" y="250" width="150" height="190" rx="22" className="fill-white" />
      <rect x="84" y="260" width="134" height="38" rx="12" className="fill-accent-100" />
      <ShareIcon x={102} y={281} s={0.9} />
      <text x="120" y="284" fontSize="12" fontWeight="800" className="fill-ink">
        Share
      </text>
      {[308, 344, 380].map((y) => (
        <g key={y}>
          <rect x="96" y={y + 10} width="13" height="13" rx="3" className="fill-line" />
          <rect x="120" y={y + 13} width={60 + (y % 30)} height="8" rx="4" className="fill-line" />
        </g>
      ))}
      <Finger x={200} y={284} from="left" />
    </Phone>
  );
}

/** A square with a "+": the Add to Home Screen icon. */
function PlusSquare({ x, y }: { x: number; y: number }) {
  return (
    <g
      transform={`translate(${x} ${y})`}
      className="fill-none stroke-ink"
      strokeWidth="1.8"
      strokeLinecap="round"
    >
      <rect x="0" y="0" width="15" height="15" rx="3.5" />
      <path d="M7.5 4v7M4 7.5h7" />
    </g>
  );
}

export function SafariShareSheet(p: Shot) {
  return (
    <Phone {...p} label="The Share list, with Add to Home Screen">
      <StatusBar />
      <BreddaPage top={44} />
      <Dim />
      <rect x="9" y="130" width="222" height="360" rx="22" className="fill-[#f4f2f0]" />
      <BreddaIcon x={22} y={146} size={30} />
      <rect x="62" y="150" width="70" height="9" rx="4.5" className="fill-ink" opacity="0.7" />
      <rect x="62" y="165" width="100" height="7" rx="3.5" className="fill-line" />
      {[40, 90, 140, 190].map((x, i) => (
        <circle key={x} cx={x} cy="214" r="19" fill={APP_COLOURS[i]} />
      ))}
      <rect x="20" y="248" width="200" height="44" rx="12" className="fill-white" />
      <rect x="34" y="266" width="50" height="8" rx="4" className="fill-line" />
      <rect
        x="20"
        y="302"
        width="200"
        height="44"
        rx="12"
        className="fill-accent-100 stroke-accent-500"
        strokeWidth="1.5"
      />
      <text x="34" y="329" fontSize="12" fontWeight="800" className="fill-ink">
        Add to Home Screen
      </text>
      <PlusSquare x={193} y={316} />
      <rect x="20" y="356" width="200" height="44" rx="12" className="fill-white" />
      <rect x="34" y="374" width="80" height="8" rx="4" className="fill-line" />
      <Finger x={201} y={330} from="left" />
    </Phone>
  );
}

export function SafariAdd(p: Shot) {
  return (
    <Phone {...p} label="The Add to Home Screen page, with the Add button">
      <rect x="9" y="9" width="222" height="462" className="fill-[#f4f2f0]" />
      <StatusBar />
      <text x="22" y="66" fontSize="11" fontWeight="600" className="fill-[#1a6fd1]">
        Cancel
      </text>
      <text x="122" y="66" fontSize="9.5" fontWeight="800" textAnchor="middle" className="fill-ink">
        Add to Home Screen
      </text>
      <text x="216" y="66" fontSize="13" fontWeight="800" textAnchor="end" className="fill-[#1a6fd1]">
        Add
      </text>
      <rect x="20" y="88" width="200" height="74" rx="12" className="fill-white" />
      <BreddaIcon x={32} y={100} size={50} />
      <text x="96" y="122" fontSize="14" fontWeight="700" className="fill-ink">
        Bredda
      </text>
      <rect x="96" y="132" width="110" height="1.5" className="fill-line" />
      <rect x="96" y="141" width="80" height="6" rx="3" className="fill-line" />
      <Bars x={26} y={176} widths={[180, 140]} gap={13} h={6} />
      <Finger x={208} y={70} from="left" />
    </Phone>
  );
}

// ---- Opening Bredda in Chrome or Safari ----------------------------------------------------

/** Chrome's round icon, simplified. */
function ChromeIcon({ x, y, r }: { x: number; y: number; r: number }) {
  const at = (deg: number, rad = r) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return `${(x + rad * Math.cos(a)).toFixed(1)} ${(y + rad * Math.sin(a)).toFixed(1)}`;
  };
  const slice = (from: number, to: number) => `M${x} ${y}L${at(from)}A${r} ${r} 0 0 1 ${at(to)}Z`;
  return (
    <g>
      <path d={slice(-60, 60)} fill="#db4437" />
      <path d={slice(60, 180)} fill="#0f9d58" />
      <path d={slice(180, 300)} fill="#f4b400" />
      <circle cx={x} cy={y} r={r * 0.46} fill="white" />
      <circle cx={x} cy={y} r={r * 0.36} fill="#4285f4" />
    </g>
  );
}

/** Safari's compass icon, simplified. */
function SafariIcon({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill="#1a8cf0" />
      <circle cx={x} cy={y} r={r * 0.86} fill="none" stroke="white" strokeWidth="1.5" opacity="0.6" />
      <path
        d={`M${x + r * 0.5} ${y - r * 0.5}L${x - r * 0.1} ${y - r * 0.1}L${x + r * 0.1} ${y + r * 0.1}Z`}
        fill="#ff3b30"
      />
      <path
        d={`M${x - r * 0.5} ${y + r * 0.5}L${x - r * 0.1} ${y - r * 0.1}L${x + r * 0.1} ${y + r * 0.1}Z`}
        fill="white"
      />
    </g>
  );
}

export function BrowserIcon({ os, x, y, r }: { os: "android" | "ios"; x: number; y: number; r: number }) {
  return os === "ios" ? <SafariIcon x={x} y={y} r={r} /> : <ChromeIcon x={x} y={y} r={r} />;
}

/** Bredda moving across into Chrome or Safari. */
export function OpenInBrowser({ os, ...p }: Shot & { os: "android" | "ios" }) {
  const name = os === "ios" ? "Safari" : "Chrome";
  return (
    <Phone {...p} label={`Bredda opening in ${name}`}>
      <rect x="9" y="9" width="222" height="462" className="fill-cream" />
      <StatusBar />
      <BreddaIcon x={36} y={186} size={64} />
      <path
        d="M112 218h26M130 208l10 10-10 10"
        className="fill-none stroke-ink"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <BrowserIcon os={os} x={178} y={218} r={32} />
      <text x="178" y="276" fontSize="14" fontWeight="800" textAnchor="middle" className="fill-ink">
        {name}
      </text>
      {/* The yellow button below the picture, as it looks on Bredda's own screen. */}
      <rect x="28" y="388" width="184" height="46" rx="14" className="fill-accent-400" />
      <text x="120" y="416" fontSize="14" fontWeight="800" textAnchor="middle" className="fill-action">
        Open in {name}
      </text>
      <Finger x={192} y={424} from="left" />
    </Phone>
  );
}

/** An app's own browser (Facebook and others): ✕ on the left, ⋯ on the right. */
export function InAppDots(p: Shot) {
  return (
    <Phone {...p} label="The app's browser, with the three dots at the top right">
      <StatusBar />
      <rect x="9" y="38" width="222" height="44" className="fill-[#f1ebe6]" />
      <path d="M24 52l12 12M36 52 24 64" className="stroke-ink" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="62" y="50" width="96" height="8" rx="4" className="fill-ink" opacity="0.7" />
      <rect x="62" y="63" width="70" height="6" rx="3" className="fill-line" />
      <Dots x={208} y={60} flat />
      <BreddaPage top={96} />
      <Finger x={208} y={64} from="left" />
    </Phone>
  );
}

export function InAppMenu({ os, ...p }: Shot & { os: "android" | "ios" }) {
  const name = os === "ios" ? "Safari" : "Chrome";
  return (
    <Phone {...p} label={`The app's menu, with Open in ${name}`}>
      <StatusBar />
      <rect x="9" y="38" width="222" height="44" className="fill-[#f1ebe6]" />
      <BreddaPage top={96} />
      <Dim />
      <rect x="9" y="250" width="222" height="230" rx="22" className="fill-white" />
      {[268, 310].map((y) => (
        <g key={y}>
          <rect x="28" y={y + 8} width="16" height="16" rx="4" className="fill-line" />
          <rect x="56" y={y + 12} width={90 + (y % 40)} height="8" rx="4" className="fill-line" />
        </g>
      ))}
      <rect
        x="18"
        y="350"
        width="204"
        height="40"
        rx="12"
        className="fill-accent-100 stroke-accent-500"
        strokeWidth="1.5"
      />
      <BrowserIcon os={os} x={36} y={370} r={9} />
      <text x="56" y="375" fontSize="12.5" fontWeight="800" className="fill-ink">
        Open in {name}
      </text>
      {[400].map((y) => (
        <g key={y}>
          <rect x="28" y={y + 8} width="16" height="16" rx="4" className="fill-line" />
          <rect x="56" y={y + 12} width="100" height="8" rx="4" className="fill-line" />
        </g>
      ))}
      <Finger x={36} y={376} />
    </Phone>
  );
}
