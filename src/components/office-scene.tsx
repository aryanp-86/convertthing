import type { CSSProperties } from "react";

export type Spot = "desk" | "out" | "machine";
export type Pose = "rest" | "reach" | "carry" | "toss" | "lever" | "pull";

export const SPOTS: Record<Spot, [number, number]> = {
  desk: [300, 442],
  out: [592, 458],
  machine: [722, 482],
};

export const LOOK = {
  tray: [412, 300],
  hopper: [880, 240],
  screen: [915, 110],
  knob: [792, 314],
} as const;

const ARMS: Record<Pose, [number, number]> = {
  rest: [10, -10],
  reach: [-60, -120],
  carry: [-14, 14],
  toss: [150, -150],
  lever: [10, -143],
  pull: [10, 16],
};

export const SCREEN = { x: 654, y: 18, w: 522, h: 196 };
export const DESK_PANEL = { x: 142, y: 370, w: 306, h: 104 };
export const SIGN = { x: 82, y: -30, w: 506, h: 194 };
const HEAD_Y = -194;

type Props = {
  spot: Spot;
  moveMs: number;
  walking: boolean;
  pose: Pose;
  gaze: readonly [number, number] | null;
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

export function OfficeScene(p: Props) {
  const [x, y] = SPOTS[p.spot];
  const [armL, armR] = ARMS[p.pose];
  let gx = 0;
  let gy = 0;
  let hr = 0;
  if (p.gaze) {
    const dx = p.gaze[0] - x;
    const dy = p.gaze[1] - (y + HEAD_Y);
    gx = clamp(dx / 60, -1, 1) * 5;
    gy = clamp(dy / 60, -1, 1) * 4;
    hr = clamp(dx / 300, -1, 1) * 7;
  }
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
      <path className="s-lo s-nf" d="M0 508H1200M78 463H1200M0 508L78 463" />

      <g className="wall-sign">
        <path className="s-in s-nf" d="M335 -70L118 -42M335 -70L552 -42" />
        <circle className="s-ink" cx="335" cy="-70" r="4" />
        <rect x="70" y="-42" width="530" height="218" rx="10" />
        <rect className="s-in" x={SIGN.x} y={SIGN.y} width={SIGN.w} height={SIGN.h} rx="4" />
      </g>

      <g className="machine">
        <g key={p.shakeKey} className={p.shakeKey ? "machine__body is-shaking" : "machine__body"}>
          <rect x="992" y="200" width="16" height="84" rx="4" />
          <path d="M800 300L1040 300L1092 270L852 270Z" />
          <path d="M1040 300L1092 270L1092 460L1040 490Z" />
          <path className="s-in" d="M1058 318L1076 308M1058 330L1076 320M1058 342L1076 332" />
          <rect x="800" y="300" width="240" height="190" rx="6" />
          <rect className="s-in" x="840" y="326" width="160" height="40" rx="8" />
          <text className="s-text" x="920" y="352" textAnchor="middle">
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
          <rect x="640" y="6" width="550" height="220" rx="16" />
          <rect className="monitor__glass" x={SCREEN.x} y={SCREEN.y} width={SCREEN.w} height={SCREEN.h} rx="8" />
        </g>
      </g>

      <g className={p.target ? "teddy is-target" : "teddy"}>
        <g
          className={`t${p.walking ? " is-walking" : ""}${p.idle ? " is-idle" : ""}`}
          data-pose={p.pose}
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
          className="s-lo s-nf"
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
          <path d="M226 304L346 304L354 299L234 299Z" />
          <path d="M346 304L354 299L358 329L350 335Z" />
          <path d="M226 304H346L350 335H222Z" />
          <path className="s-in" d="M229 309H345" />
          <text className="s-text plate__text" x="286" y="326" textAnchor="middle">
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

      <g key={p.flightKey} clipPath="url(#hopper-mouth)">
        {Array.from({ length: p.flying }, (_, i) => (
          <g key={i} transform={`translate(${696 + (p.flying - 1 - i) * 6} ${242 - (p.flying - 1 - i) * 5})`}>
            <g className="flight" style={{ "--i": i } as CSSProperties}>
              <Sheet />
            </g>
          </g>
        ))}
      </g>
      <g className="machine">
        <path d="M816 256L916 256L898 296L834 296Z" />
        <path d="M916 256L942 241L924 281L898 296Z" />
      </g>
      <defs>
        <clipPath id="hopper-mouth">
          <path clipRule="evenodd" d="M0 0H1200V520H0ZM816 256L916 256L942 241L942 520L816 520Z" />
        </clipPath>
      </defs>
    </>
  );
}
