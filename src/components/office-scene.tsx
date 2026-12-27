import type { CSSProperties } from "react";

export type Spot = "desk" | "out" | "machine";
export type Pose = "rest" | "reach" | "carry" | "toss" | "lever" | "pull";

export const VIEW_W = 1340;
const DX = VIEW_W - 1200;

export const SPOTS: Record<Spot, [number, number]> = {
  desk: [300, 442],
  out: [592, 458],
  machine: [722 + DX, 482],
};

export const LOOK = {
  tray: [412, 300],
  hopper: [880 + DX, 240],
  screen: [915 + DX, 57],
  knob: [792 + DX, 314],
} as const;

const ARMS: Record<Pose, [number, number]> = {
  rest: [10, -10],
  reach: [-60, -120],
  carry: [-14, 14],
  toss: [150, -150],
  lever: [10, -143],
  pull: [10, 16],
};

export const SCREEN = { x: 654 + DX, y: -100, w: 522, h: 314 };
export const DESK_PANEL = { x: 142, y: 370, w: 306, h: 104 };
export const SIGN = { x: 82, y: -30, w: 506, h: 194 };
export const BUBBLE = { x: 368, y: 204, w: 236, h: 62 };
export const ALERT_BUBBLE = { x: 500, y: 296, w: 252, h: 120 };
const HEAD_Y = -194;

type Props = {
  spot: Spot;
  moveMs: number;
  walking: boolean;
  pose: Pose;
  gaze: readonly [number, number] | null;
  onTeddy?: (el: SVGGElement | null) => void;
  idle: boolean;
  tray: number;
  held: number;
  flying: number;
  flightKey: number;
  hopKey: number;
  shakeKey: number;
  target: boolean;
  screenOn: boolean;
  leverDown: boolean;
};

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function Sheet({ x = 0, y = 0 }: { x?: number; y?: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path className="s-paper" d="M0 0H42L52 10V64H0Z" />
      <path className="s-paper-in" d="M42 0V10H52M8 18H40M8 27H44M8 36H34" />
    </g>
  );
}

function Stack({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <Sheet key={i} x={(count - 1 - i) * 6} y={-(count - 1 - i) * 5} />
      ))}
    </>
  );
}

const GLASS = { x0: 162, x1: 1224, y0: -30, y1: 426 };
const FRAME = { x0: GLASS.x0 - 12, x1: GLASS.x1 + 12 };
const MID = (GLASS.x0 + GLASS.x1) / 2;
const TOWERS: [number, number, number][] = [
  [170, 70, 230],
  [244, 52, 160],
  [300, 64, 290],
  [368, 46, 196],
  [418, 72, 256],
  [494, 40, 178],
  [538, 34, 276],
  [576, 58, 214],
  [638, 66, 306],
  [708, 48, 172],
  [760, 78, 244],
  [842, 52, 188],
  [898, 50, 266],
  [956, 62, 212],
  [1026, 70, 284],
  [1104, 54, 196],
  [1166, 62, 254],
];

const folds = (from: number, to: number, y: number) => {
  const xs: number[] = [];
  for (let x = from; x < to; x += 66) xs.push(x);
  return xs.map((x, i) => `M${x} -44V${y + (i % 3)}`).join("");
};

function Window() {
  return (
    <g className="window">
      <rect x={FRAME.x0} y="-42" width={FRAME.x1 - FRAME.x0} height="480" rx="6" />
      <g clipPath="url(#window-glass)">
        <rect className="window__sky" x={GLASS.x0} y={GLASS.y0} width={GLASS.x1 - GLASS.x0} height={GLASS.y1 - GLASS.y0} />
        <g className="window__sun">
          <circle cx="648" cy="30" r="18" />
          <path className="s-nf" d="M648 2v-7M648 58v7M620 30h-7M676 30h7M628 10l-5-5M668 50l5 5M628 50l-5 5M668 10l5-5" />
        </g>
        {TOWERS.map(([x, w, h], i) => (
          <g key={x}>
            <rect className="window__tower" x={x} y={GLASS.y1 - h} width={w} height={h + 4} rx="2" />
            {Array.from({ length: Math.floor((h - 24) / 26) }, (_, r) => (
              <g key={r}>
                {[0, 1].map((c) => (
                  <rect
                    key={c}
                    className={(i * 3 + r * 2 + c) % 5 === 0 ? "window__pane is-lit" : "window__pane"}
                    x={x + 10 + c * (w / 2 - 6)}
                    y={GLASS.y1 - h + 14 + r * 26}
                    width={Math.max(6, w / 2 - 16)}
                    height="9"
                    rx="1"
                  />
                ))}
              </g>
            ))}
          </g>
        ))}
      </g>
      <path className="s-in s-nf" d={`M${GLASS.x0} ${GLASS.y0}H${GLASS.x1}V${GLASS.y1}H${GLASS.x0}ZM516 ${GLASS.y0}V${GLASS.y1}M870 ${GLASS.y0}V${GLASS.y1}M${GLASS.x0} 196H${GLASS.x1}`} />
      <rect x={FRAME.x0 - 10} y="434" width={FRAME.x1 - FRAME.x0} height="10" rx="3" />
      <path className="s-nf window__rod" d={`M${FRAME.x0 - 14} -50H${FRAME.x1 + 14}`} />
      <circle cx={FRAME.x0 - 14} cy="-50" r="5" />
      <circle cx={FRAME.x1 + 14} cy="-50" r="5" />
      <g className="curtain curtain--l">
        <path d={`M${FRAME.x0} -46H${MID - 8}V436Q${(FRAME.x0 + MID) / 2} 428 ${FRAME.x0} 436Z`} />
        <path className="s-in s-nf" d={folds(FRAME.x0 + 60, MID - 30, 430)} />
      </g>
      <g className="curtain curtain--r">
        <path d={`M${MID + 8} -46H${FRAME.x1}V436Q${(MID + FRAME.x1) / 2} 428 ${MID + 8} 436Z`} />
        <path className="s-in s-nf" d={folds(MID + 50, FRAME.x1 - 30, 430)} />
      </g>
    </g>
  );
}

export function gazeVars(spot: Spot, gaze: readonly [number, number] | null) {
  const [x, y] = SPOTS[spot];
  if (!gaze) return { gx: 0, gy: 0, hr: 0 };
  const dx = gaze[0] - x;
  const dy = gaze[1] - (y + HEAD_Y);
  return {
    gx: clamp(dx / 60, -1, 1) * 5,
    gy: clamp(dy / 60, -1, 1) * 4,
    hr: clamp(dx / 300, -1, 1) * 7,
  };
}

export function OfficeScene({ onTeddy, ...p }: Props) {
  const [x, y] = SPOTS[p.spot];
  const [armL, armR] = ARMS[p.pose];
  const { gx, gy, hr } = gazeVars(p.spot, p.gaze);
  const teddyStyle = {
    transform: `translate(${x}px, ${y}px)`,
    transitionDuration: `${p.moveMs}ms`,
    "--gx": gx,
    "--gy": gy,
    "--hr": `${hr}deg`,
    "--arm-l": `${armL}deg`,
    "--arm-r": `${armR}deg`,
  } as CSSProperties;

  return (
    <>
      <path className="s-in s-nf" d={`M0 -150H${VIEW_W}M0 -142H${VIEW_W}`} />
      <path className="s-in s-nf" d={`M0 455H${VIEW_W}M0 463H${VIEW_W}`} />
      <path className="s-lo s-nf" d={`M0 528H${VIEW_W}M0 590H${VIEW_W}`} />

      <Window />

      <g className="lamp" transform="translate(52 0)">
        <circle className="lamp__halo" cx="690" cy="78" r="120" />
        <path className="s-in s-nf" d="M690 -142V26" />
        <rect x="682" y="24" width="16" height="16" rx="3" />
        <path className="s-in s-nf" d="M682 44h16M683 48h14" />
        <path className="lamp__bulb" d="M681 52h18c0 3 1 5 3 8 3 4 8 9 8 17 0 11-8 20-20 20s-20-9-20-20c0-8 5-13 8-17 2-3 3-5 3-8Z" />
      </g>

      <g className="wall-sign">
        <path className="s-in s-nf" d="M335 -70L118 -42M335 -70L552 -42" />
        <circle className="s-ink" cx="335" cy="-70" r="4" />
        <rect x="70" y="-42" width="530" height="218" rx="10" />
        <rect className="s-in" x={SIGN.x} y={SIGN.y} width={SIGN.w} height={SIGN.h} rx="4" />
      </g>

      <g className="machine" transform={`translate(${DX} 0)`}>
        <g key={p.shakeKey} className={p.shakeKey ? "machine__body is-shaking" : "machine__body"}>
          <rect x="992" y="200" width="16" height="84" rx="4" />
          <path d="M800 300L1040 300L1092 270L852 270Z" />
          <path d="M1040 300L1092 270L1092 460L1040 490Z" />
          <path className="s-in" d="M1058 318L1076 308M1058 330L1076 320M1058 342L1076 332" />
          <rect x="800" y="300" width="240" height="190" rx="6" />
          <rect className="s-accent" x="840" y="326" width="160" height="40" rx="8" />
          <text className="s-text s-text--accent" x="920" y="352" textAnchor="middle">
            Converter
          </text>
          <circle className={p.screenOn ? "s-ink" : undefined} cx="1012" cy="318" r="6" />
          <rect className="s-well" x="846" y="440" width="148" height="14" rx="4" />
          <path className="s-well" d="M816 256L916 256L942 241L842 241Z" />
        </g>
        <g transform="translate(830 395)">
          <g className="lever" style={{ "--lever": p.leverDown ? "-105deg" : "-25deg" } as CSSProperties}>
            <rect x="-4" y="-89" width="8" height="89" rx="4" />
            <circle className="s-accent" cx="0" cy="-89" r="11" />
          </g>
          <circle r="10" />
        </g>
        <g className={p.screenOn ? "monitor is-on" : "monitor"}>
          <rect x="640" y="-112" width="550" height="338" rx="16" />
          <rect className="monitor__glass" x={SCREEN.x - DX} y={SCREEN.y} width={SCREEN.w} height={SCREEN.h} rx="8" />
        </g>
      </g>

      <g className={p.target ? "teddy is-target" : "teddy"}>
        <g
          className={`t${p.walking ? " is-walking" : ""}${p.idle ? " is-idle" : ""}`}
          data-pose={p.pose}
          ref={onTeddy}
          style={teddyStyle}
        >
          <g key={p.hopKey} className={p.hopKey ? "t-bob is-hopping" : "t-bob"}>
            <g transform="translate(-22 -46)">
              <g className="t-leg t-leg--l">
                <ellipse cx="0" cy="22" rx="18" ry="25" />
                <ellipse className="s-in" cx="0" cy="36" rx="9" ry="5" />
              </g>
            </g>
            <g transform="translate(22 -46)">
              <g className="t-leg t-leg--r">
                <ellipse cx="0" cy="22" rx="18" ry="25" />
                <ellipse className="s-in" cx="0" cy="36" rx="9" ry="5" />
              </g>
            </g>
            <ellipse cx="0" cy="-94" rx="50" ry="60" />
            <ellipse className="s-in" cx="0" cy="-86" rx="30" ry="34" />
            {p.held > 0 && (
              <g transform="translate(-26 -130)">
                <g className="t-held">
                  <Stack count={p.held} />
                </g>
              </g>
            )}
            <g transform="translate(-40 -128)">
              <g className="t-arm t-arm--l">
                <path d="M-12 0a12 12 0 0 1 24 0v58a12 12 0 0 1-24 0Z" />
                <ellipse className="s-in" cx="0" cy="60" rx="6" ry="4" />
              </g>
            </g>
            <g transform="translate(40 -128)">
              <g className="t-arm t-arm--r">
                <path d="M-12 0a12 12 0 0 1 24 0v58a12 12 0 0 1-24 0Z" />
                <ellipse className="s-in" cx="0" cy="60" rx="6" ry="4" />
              </g>
            </g>
            <path d="M0 -150L-14 -158V-142ZM0 -150L14 -158V-142Z" />
            <circle className="s-ink" cx="0" cy="-150" r="3" />
            <g transform="translate(0 -150)">
              <g className="t-head">
                <circle cx="-34" cy="-82" r="17" />
                <circle className="s-in" cx="-34" cy="-82" r="8" />
                <circle cx="34" cy="-82" r="17" />
                <circle className="s-in" cx="34" cy="-82" r="8" />
                <circle cx="0" cy="-44" r="48" />
                <path className="s-nf" d="M-50 -50A50 52 0 0 1 50 -50" />
                <rect x="-55" y="-62" width="12" height="24" rx="6" />
                <rect x="43" y="-62" width="12" height="24" rx="6" />
                <ellipse className="s-blush" cx="-30" cy="-28" rx="7" ry="4.5" />
                <ellipse className="s-blush" cx="30" cy="-28" rx="7" ry="4.5" />
                <ellipse cx="0" cy="-26" rx="20" ry="15" />
                <ellipse className="s-ink" cx="0" cy="-34" rx="6.5" ry="4.5" />
                <path className="s-nf" d="M0 -29.5V-22M-7 -18Q0 -14 0 -22Q0 -14 7 -18" />
                <path className="s-nf" d="M-49 -42Q-44 -18 -18 -18" />
                <circle className="s-ink" cx="-16" cy="-18" r="3" />
                <g className="t-eyes">
                  <circle className="s-ink" cx="-17" cy="-50" r="4.5" />
                  <circle className="s-ink" cx="17" cy="-50" r="4.5" />
                  <circle className="s-shine" cx="-15.5" cy="-51.5" r="1.4" />
                  <circle className="s-shine" cx="18.5" cy="-51.5" r="1.4" />
                </g>
              </g>
            </g>
          </g>
        </g>
      </g>

      <g className="desk">
        <path d="M120 340L470 340L513 315L163 315Z" />
        <path d="M470 340L513 315L513 465L470 490Z" />
        <rect x="120" y="340" width="350" height="150" rx="4" />
        <path className="s-in" d="M130 354H460" />
        <rect
          className="s-nf desk__drop"
          x={DESK_PANEL.x}
          y={DESK_PANEL.y}
          width={DESK_PANEL.w}
          height={DESK_PANEL.h}
          rx="6"
        />
        <ellipse cx="190" cy="331" rx="18" ry="5" />
        <path d="M174 330A16 16 0 0 1 206 330Z" />
        <circle className="s-ink" cx="190" cy="311" r="3" />
        <g className="plate">
          <path className="s-accent" d="M226 304L346 304L354 299L234 299Z" />
          <path className="s-accent" d="M346 304L354 299L358 329L350 335Z" />
          <path className="s-accent" d="M226 304H346L350 335H222Z" />
          <path className="s-in" d="M229 309H345" />
          <text className="s-text s-text--accent plate__text" x="286" y="326" textAnchor="middle">
            File collector
          </text>
        </g>
        <g className={p.target ? "tray is-target" : "tray"}>
          <path className="s-well tray__rim" d="M372 324L452 324L478 309L398 309Z" />
          <g key={p.tray} className="tray__sheets">
            {p.tray > 0 && (
              <g transform="translate(390 262)">
                <g className="tray__drop">
                  <Stack count={p.tray} />
                </g>
              </g>
            )}
          </g>
          <rect className="tray__edge" x="372" y="324" width="80" height="12" rx="2" />
          <path className="tray__edge" d="M452 324L478 309L478 321L452 336Z" />
        </g>
      </g>

      <g key={p.flightKey} transform={`translate(${DX} 0)`} clipPath="url(#hopper-mouth)">
        {Array.from({ length: p.flying }, (_, i) => (
          <g key={i} transform={`translate(${696 + (p.flying - 1 - i) * 6} ${242 - (p.flying - 1 - i) * 5})`}>
            <g className="flight" style={{ "--i": i } as CSSProperties}>
              <Sheet />
            </g>
          </g>
        ))}
      </g>
      <g className="machine" transform={`translate(${DX} 0)`}>
        <path d="M816 256L916 256L898 296L834 296Z" />
        <path d="M916 256L942 241L924 281L898 296Z" />
      </g>
      <defs>
        <radialGradient id="bulb-glow">
          <stop className="lamp__stop" offset="0" stopOpacity="0.55" />
          <stop className="lamp__stop" offset="0.45" stopOpacity="0.18" />
          <stop className="lamp__stop" offset="1" stopOpacity="0" />
        </radialGradient>
        <clipPath id="window-glass">
          <rect x={GLASS.x0} y={GLASS.y0} width={GLASS.x1 - GLASS.x0} height={GLASS.y1 - GLASS.y0} />
        </clipPath>
        <clipPath id="hopper-mouth">
          <path clipRule="evenodd" d="M-200 -100H1400V600H-200ZM816 256L916 256L942 241L942 520L816 520Z" />
        </clipPath>
      </defs>
    </>
  );
}
