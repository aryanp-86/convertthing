import type { CSSProperties } from "react";

export type Spot = "desk" | "out" | "machine";
export type Pose = "rest" | "reach" | "carry" | "toss" | "lever" | "pull";

export const BASE_W = 1340;
export const FLOOR_DY = 67;

const MONITOR_SHIFT = 268;

export function layout(w: number) {
  const dx = w - 1200;
  const grow = Math.max(0, w - BASE_W - MONITOR_SHIFT);
  const mx = dx - grow / 2;
  const spots: Record<Spot, [number, number]> = {
    desk: [300, 442 + FLOOR_DY],
    out: [592, 458 + FLOOR_DY],
    machine: [722 + mx, 482 + FLOOR_DY],
  };
  const screen = { x: 794 + (w - BASE_W - grow), y: -100, w: 522 + grow, h: 314 };
  const look = {
    tray: [412, 300 + FLOOR_DY],
    hopper: [880 + mx, 240 + FLOOR_DY],
    screen: [screen.x + screen.w / 2, 57],
    knob: [792 + mx, 314 + FLOOR_DY],
  } as const;
  return { w, dx, mx, spots, look, screen };
}

export type Layout = ReturnType<typeof layout>;

const ARMS: Record<Pose, [number, number]> = {
  rest: [10, -10],
  reach: [-60, -120],
  carry: [-14, 14],
  toss: [150, -150],
  lever: [10, -143],
  pull: [10, 16],
};

export const DESK_PANEL = { x: 142, y: 370 + FLOOR_DY, w: 306, h: 104 };
export const SIGN = { x: 82, y: -30, w: 506, h: 194 };
export const BUBBLE = { x: 368, y: 204 + FLOOR_DY, w: 236, h: 62 };
export const ALERT_BUBBLE = { x: 736, y: 333 + FLOOR_DY, w: 252, h: 120 };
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
  viewW: number;
};

const SCREEN_Y = -100;
const CONVERTER_SHIFT: CSSProperties = { transform: "translateX(calc(var(--mx-shift) * 1px))" };
const MONITOR_SHIFT_STYLE: CSSProperties = { transform: "translateX(calc(var(--d) * 1px))" };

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

const TOWER_PERIOD = 1058;
const W_MAX = 2200;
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

const ALL_TOWERS: [number, number, number][] = [];
for (let shift = 0; TOWERS[0][0] + shift < W_MAX - 116; shift += TOWER_PERIOD) {
  for (const [x, w, h] of TOWERS) if (x + shift < W_MAX - 116) ALL_TOWERS.push([x + shift, w, h]);
}

const GLASS = { x0: 162, y0: -30, y1: 426 + FLOOR_DY };
const FRAME_X0 = GLASS.x0 - 12;
const FRAME_X1 = 1236;
const CURTAIN_BOTTOM = 436 + FLOOR_DY;
const CURTAIN_SAG = 428 + FLOOR_DY;
const FOLD_Y = 430 + FLOOR_DY;
const FOLD_LIMIT = 1700;

const folds = (from: number) => {
  const xs: number[] = [];
  for (let x = from; x < FOLD_LIMIT; x += 66) xs.push(x);
  return xs.map((x, i) => `M${x} -44V${FOLD_Y + (i % 3)}`).join("");
};

const LEFT_FOLDS = folds(FRAME_X0 + 60);
const RIGHT_FOLDS = folds(743);

const wide = (base: number): CSSProperties => ({ width: `calc((${base} + var(--d)) * 1px)` });
const shifted = (expr: string): CSSProperties => ({ transform: `translateX(calc(${expr} * 1px))` });
const stretched = (x: number, base: number): CSSProperties => ({
  transformOrigin: `${x}px 0`,
  transform: `scaleX(calc((${base} + var(--d) / 2) / ${base}))`,
});

function Curtain({ side }: { side: "l" | "r" }) {
  const left = side === "l";
  const x0 = left ? FRAME_X0 : 701;
  const x1 = left ? 685 : FRAME_X1;
  const ctrl = left ? 421.5 : 964.5;
  const bodyStyle: CSSProperties = left
    ? stretched(x0, 535)
    : { transformOrigin: `${x0}px 0`, transform: `translateX(calc(var(--d) / 2 * 1px)) scaleX(calc((535 + var(--d) / 2) / 535))` };
  return (
    <g className={`curtain curtain--${side}`}>
      <g style={bodyStyle}>
        <path className="curtain__body" d={`M${x0} -46H${x1}V${CURTAIN_BOTTOM}Q${ctrl} ${CURTAIN_SAG} ${x0} ${CURTAIN_BOTTOM}Z`} />
        <path className="s-nf" d={`M${x0} -46H${x1}M${x1} ${CURTAIN_BOTTOM}Q${ctrl} ${CURTAIN_SAG} ${x0} ${CURTAIN_BOTTOM}`} />
      </g>
      <path className="s-nf" d={`M${x0} -46V${CURTAIN_BOTTOM}`} style={left ? undefined : shifted("var(--d) / 2")} />
      <path className="s-nf" d={`M${x1} -46V${CURTAIN_BOTTOM}`} style={shifted(left ? "var(--d) / 2" : "var(--d)")} />
      <g style={left ? undefined : shifted("var(--d) / 2")}>
        <g clipPath={`url(#fold-clip-${side})`}>
          <path className="s-in s-nf" d={left ? LEFT_FOLDS : RIGHT_FOLDS} />
        </g>
      </g>
    </g>
  );
}

function Window() {
  return (
    <g className="window">
      <rect x={FRAME_X0} y="-42" height={480 + FLOOR_DY} rx="6" style={wide(1086)} />
      <g clipPath="url(#window-glass)">
        <rect className="window__sky" x={GLASS.x0} y={GLASS.y0} height={GLASS.y1 - GLASS.y0} style={wide(1062)} />
        <g className="window__sun">
          <circle cx="648" cy="30" r="18" />
          <path className="s-nf" d="M648 2v-7M648 58v7M620 30h-7M676 30h7M628 10l-5-5M668 50l5 5M628 50l-5 5M668 10l5-5" />
        </g>
        {ALL_TOWERS.map(([x, w, h], i) => (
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
      <rect className="s-in s-nf" x={GLASS.x0} y={GLASS.y0} height={GLASS.y1 - GLASS.y0} style={wide(1062)} />
      <path className="s-in s-nf" d={`M516 ${GLASS.y0}V${GLASS.y1}`} style={shifted("var(--d) / 3")} />
      <path className="s-in s-nf" d={`M870 ${GLASS.y0}V${GLASS.y1}`} style={shifted("var(--d) * 2 / 3")} />
      <path
        className="s-in s-nf"
        d="M162 196H1224"
        style={{ transformOrigin: "162px 0", transform: "scaleX(calc((1062 + var(--d)) / 1062))" }}
      />
      <rect x={FRAME_X0 - 10} y={434 + FLOOR_DY} height="10" rx="3" style={wide(1086)} />
      <path
        className="s-nf window__rod"
        d="M136 -50H1250"
        style={{ transformOrigin: "136px 0", transform: "scaleX(calc((1114 + var(--d)) / 1114))" }}
      />
      <circle cx={FRAME_X0 - 14} cy="-50" r="5" />
      <circle cx={FRAME_X1 + 14} cy="-50" r="5" style={shifted("var(--d)")} />
      <Curtain side="l" />
      <Curtain side="r" />
    </g>
  );
}

export function gazeVars(spots: Layout["spots"], spot: Spot, gaze: readonly [number, number] | null) {
  const [x, y] = spots[spot];
  if (!gaze) return { gx: 0, gy: 0, hr: 0 };
  const dx = gaze[0] - x;
  const dy = gaze[1] - (y + HEAD_Y);
  return {
    gx: clamp(dx / 60, -1, 1) * 5,
    gy: clamp(dy / 60, -1, 1) * 4,
    hr: clamp(dx / 300, -1, 1) * 7,
  };
}

export function OfficeScene({ onTeddy, viewW, ...p }: Props) {
  const { spots } = layout(viewW);
  const [x, y] = spots[p.spot];
  const [armL, armR] = ARMS[p.pose];
  const { gx, gy, hr } = gazeVars(spots, p.spot, p.gaze);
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
      <g style={{ transformOrigin: "0 0", transform: "scaleX(calc(var(--view-w) / 1340))" }}>
        <path className="s-in s-nf" d="M0 -150H1340M0 -142H1340" />
        <g transform={`translate(0 ${FLOOR_DY})`}>
          <path className="s-in s-nf" d="M0 455H1340M0 463H1340" />
          <path className="s-lo s-nf" d="M0 528H1340M0 590H1340" />
        </g>
      </g>

      <Window />

      <g className="lamp" transform="translate(97 0)">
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

      <g style={CONVERTER_SHIFT}>
      <g className="machine" transform={`translate(140 ${FLOOR_DY})`}>
        <g key={p.shakeKey} className={p.shakeKey ? "machine__body is-shaking" : "machine__body"}>
          <rect x="992" y={200 - FLOOR_DY} width="16" height={84 + FLOOR_DY} rx="4" />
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
      </g>
      </g>
      <g style={MONITOR_SHIFT_STYLE}>
        <g className="machine" transform="translate(140 0)">
          <g className={p.screenOn ? "monitor is-on" : "monitor"}>
            <rect y="-112" height="338" rx="16" style={{ x: "calc((640 - var(--grow)) * 1px)", width: "calc((550 + var(--grow)) * 1px)" }} />
            <rect
              className="monitor__glass"
              y={SCREEN_Y}
              height="314"
              rx="8"
              style={{ x: "calc((654 - var(--grow)) * 1px)", width: "calc((522 + var(--grow)) * 1px)" }}
            />
          </g>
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

      <g className="desk" transform={`translate(0 ${FLOOR_DY})`}>
        <path d="M120 340L470 340L513 315L163 315Z" />
        <path d="M470 340L513 315L513 465L470 490Z" />
        <rect x="120" y="340" width="350" height="150" rx="4" />
        <path className="s-in" d="M130 354H460" />
        <rect
          className="s-nf desk__drop"
          x={DESK_PANEL.x}
          y={DESK_PANEL.y - FLOOR_DY}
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

      <g key={p.flightKey} style={CONVERTER_SHIFT}>
        <g transform={`translate(140 ${FLOOR_DY})`} clipPath="url(#hopper-mouth)">
          {Array.from({ length: p.flying }, (_, i) => (
            <g key={i} transform={`translate(${696 + (p.flying - 1 - i) * 6} ${242 - (p.flying - 1 - i) * 5})`}>
              <g className="flight" style={{ "--i": i } as CSSProperties}>
                <Sheet />
              </g>
            </g>
          ))}
        </g>
      </g>
      <g style={CONVERTER_SHIFT}>
        <g className="machine" transform={`translate(140 ${FLOOR_DY})`}>
          <path d="M816 256L916 256L898 296L834 296Z" />
          <path d="M916 256L942 241L924 281L898 296Z" />
        </g>
      </g>
      <defs>
        <radialGradient id="bulb-glow">
          <stop className="lamp__stop" offset="0" stopOpacity="0.55" />
          <stop className="lamp__stop" offset="0.45" stopOpacity="0.18" />
          <stop className="lamp__stop" offset="1" stopOpacity="0" />
        </radialGradient>
        <clipPath id="window-glass">
          <rect x={GLASS.x0} y={GLASS.y0} height={GLASS.y1 - GLASS.y0} style={wide(1062)} />
        </clipPath>
        <clipPath id="fold-clip-l">
          <rect x="0" y="-100" height="900" style={{ width: "calc((664 + var(--d) / 2) * 1px)" }} />
        </clipPath>
        <clipPath id="fold-clip-r">
          <rect x="0" y="-100" height="900" style={{ width: "calc((1207 + var(--d) / 2) * 1px)" }} />
        </clipPath>
        <clipPath id="hopper-mouth">
          <path clipRule="evenodd" d="M-200 -100H1400V600H-200ZM816 256L916 256L942 241L942 520L816 520Z" />
        </clipPath>
      </defs>
    </>
  );
}
