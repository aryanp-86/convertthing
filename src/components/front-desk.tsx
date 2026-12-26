"use client";

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { detect, formatBytes, KIND_NOUN, kindTargets, ownFormat, targetsFor, type FileKind } from "@/lib/formats";
import { FormatSelect } from "./format-select";
import { BUBBLE, DESK_PANEL, LOOK, OfficeScene, SCREEN, SIGN, VIEW_W, type Pose, type Spot } from "./office-scene";

type Item = { id: string; file: File; ext: string; kind: FileKind; targets: string[]; target: string };
type Gaze = readonly [number, number] | null;

const VIEW_Y = -170;
const VIEW_H = 820;
const MAX_SHEETS = 3;
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const hasFiles = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes("Files"));
const plural = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;
const noun = (kind: FileKind, n: number) => `${n} ${KIND_NOUN[kind][n === 1 ? 0 : 1]}`;

function sharedKindOf(list: Item[]): FileKind | null {
  return list.length > 0 && list.every((i) => i.kind === list[0].kind) ? list[0].kind : null;
}

function sharedTargetsOf(list: Item[], kind: FileKind | null): string[] {
  if (!kind) return [];
  return kindTargets(kind).filter((t) => !list.every((i) => ownFormat(i.ext) === t));
}

const box = (prefix: string, r: { x: number; y: number; w: number; h: number }) => ({
  [`--${prefix}x`]: `${(r.x / VIEW_W) * 100}%`,
  [`--${prefix}y`]: `${((r.y - VIEW_Y) / VIEW_H) * 100}%`,
  [`--${prefix}w`]: `${(r.w / VIEW_W) * 100}%`,
  [`--${prefix}h`]: `${(r.h / VIEW_H) * 100}%`,
});

const sceneBox = { ...box("p", SCREEN), ...box("d", DESK_PANEL), ...box("s", SIGN), ...box("b", BUBBLE) } as CSSProperties;

export function FrontDesk({ title, lead }: { title: string; lead: string }) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const run = useRef(0);
  const seq = useRef(0);
  const depth = useRef(0);
  const frame = useRef(0);
  const reduced = useRef(false);
  const spotRef = useRef<Spot>("desk");
  const pending = useRef<Item[]>([]);
  const itemsRef = useRef<Item[]>([]);
  const focusId = useRef<string | null>(null);

  const [spot, setSpot] = useState<Spot>("desk");
  const [moveMs, setMoveMs] = useState(0);
  const [walking, setWalking] = useState(false);
  const [pose, setPose] = useState<Pose>("rest");
  const [look, setLook] = useState<Gaze>(null);
  const [pointer, setPointer] = useState<Gaze>(null);
  const [tray, setTray] = useState(0);
  const [held, setHeld] = useState(0);
  const [flying, setFlying] = useState(0);
  const [flightKey, setFlightKey] = useState(0);
  const [hopKey, setHopKey] = useState(0);
  const [shakeKey, setShakeKey] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [leverDown, setLeverDown] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [status, setStatus] = useState("");
  const [chosen, setChosen] = useState("");

  const ms = (n: number) => (reduced.current ? 0 : n);

  const walk = useCallback(async (to: Spot, duration: number, token: number) => {
    const d = reduced.current ? 0 : duration;
    spotRef.current = to;
    setMoveMs(d);
    setWalking(d > 0);
    setSpot(to);
    await wait(d);
    if (run.current !== token) return false;
    setWalking(false);
    return true;
  }, []);

  const toView = useCallback((clientX: number, clientY: number): Gaze => {
    const m = svgRef.current?.getScreenCTM();
    if (!m) return null;
    const pt = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
    return [pt.x, pt.y];
  }, []);

  const deliver = useCallback(
    async (list: FileList | null | undefined) => {
      if (!list?.length) return;
      const added = Array.from(list, (file): Item => {
        const { ext, kind } = detect(file);
        const targets = targetsFor(kind, ext);
        return { id: `f${seq.current++}`, file, ext, kind, targets, target: targets[0] ?? "" };
      });
      pending.current.push(...added);
      setStatus(`${plural(added.length)} handed to Gon at the front desk.`);
      const token = ++run.current;
      const sheets = Math.min(pending.current.length, MAX_SHEETS);
      const alive = () => run.current === token;
      const pause = async (n: number) => {
        await wait(reduced.current ? 0 : n);
        return alive();
      };

      setBusy(true);
      setLeverDown(false);
      setHeld(0);
      setFlying(0);
      setTray(sheets);
      setLook(LOOK.tray);
      setHopKey((k) => k + 1);
      if (spotRef.current !== "desk") {
        setPose("rest");
        if (spotRef.current === "machine" && !(await walk("out", 480, token))) return;
        if (!(await walk("desk", 360, token))) return;
      }
      if (!(await pause(220))) return;
      setPose("reach");
      if (!(await pause(260))) return;
      setTray(0);
      setHeld(sheets);
      setPose("carry");
      setLook(LOOK.hopper);
      if (!(await walk("out", 420, token))) return;
      if (!(await walk("machine", 520, token))) return;
      setPose("toss");
      if (!(await pause(280))) return;
      setHeld(0);
      setFlying(sheets);
      setFlightKey((k) => k + 1);
      if (!(await pause(620))) return;
      const arrived = pending.current;
      pending.current = [];
      setFlying(0);
      setItems((prev) => [...prev, ...arrived]);
      setPose("rest");
      setLook(LOOK.screen);
      setBusy(false);
      const all = [...itemsRef.current, ...arrived];
      const kind = sharedKindOf(all);
      setStatus(
        kind
          ? `Gon put ${noun(kind, arrived.length)} on the converter. Pick a format.`
          : `Gon put ${plural(arrived.length)} on the converter. Pick a format for each.`,
      );
      if (!(await pause(1400))) return;
      setLook(null);
    },
    [walk],
  );

  const pull = async () => {
    const token = ++run.current;
    const alive = () => run.current === token;
    setBusy(true);
    setLook(LOOK.knob);
    setPose("lever");
    await wait(ms(280));
    if (!alive()) return;
    setPose("pull");
    setLeverDown(true);
    await wait(ms(460));
    if (!alive()) return;
    setShakeKey((k) => k + 1);
    await wait(ms(440));
    if (!alive()) return;
    setLeverDown(false);
    setPose("rest");
    setLook(LOOK.screen);
    await wait(ms(320));
    if (!alive()) return;
    setBusy(false);
    setLook(null);
  };

  const remove = async (item: Item) => {
    const left = items.filter((i) => i.id !== item.id);
    setItems(left);
    setStatus(`${item.file.name} removed.`);
    if (left.length) {
      const at = items.findIndex((i) => i.id === item.id);
      focusId.current = (left[at] ?? left[at - 1]).id;
      return;
    }
    inputRef.current?.focus();
    const token = ++run.current;
    setBusy(true);
    setPose("rest");
    if (!(await walk("out", 520, token))) return;
    if (!(await walk("desk", 380, token))) return;
    setBusy(false);
  };

  useEffect(() => {
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => (reduced.current = mq.matches);
    sync();
    mq.addEventListener("change", sync);

    const aim = (e: DragEvent) => {
      cancelAnimationFrame(frame.current);
      const { clientX, clientY } = e;
      frame.current = requestAnimationFrame(() => setPointer(toView(clientX, clientY)));
    };
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current += 1;
      setDragging(true);
    };
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
      aim(e);
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current) return;
      setDragging(false);
      setPointer(null);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current = 0;
      setDragging(false);
      setPointer(null);
      deliver(e.dataTransfer?.files);
    };
    const events = [
      ["dragenter", enter],
      ["dragover", over],
      ["dragleave", leave],
      ["drop", drop],
    ] as const;
    events.forEach(([type, fn]) => window.addEventListener(type, fn));

    const scene = sceneRef.current;
    const io = new IntersectionObserver(([entry]) => scene?.toggleAttribute("data-offscreen", !entry.isIntersecting));
    if (scene) io.observe(scene);

    return () => {
      mq.removeEventListener("change", sync);
      events.forEach(([type, fn]) => window.removeEventListener(type, fn));
      io.disconnect();
      cancelAnimationFrame(frame.current);
    };
  }, [deliver, toView]);

  useEffect(() => {
    itemsRef.current = items;
    if (!focusId.current) return;
    document.querySelector<HTMLElement>(`[data-remove="${focusId.current}"]`)?.focus();
    focusId.current = null;
  }, [items]);

  const gaze = pointer ?? look;
  const screenOn = items.length > 0;
  const sharedKind = sharedKindOf(items);
  const sharedTargets = sharedTargetsOf(items, sharedKind);
  const sharedTarget = sharedTargets.includes(chosen) ? chosen : (sharedTargets[0] ?? "");
  const allDone = sharedKind !== null && items.every((i) => ownFormat(i.ext) === sharedTarget);
  const canConvert = sharedKind
    ? sharedTargets.length > 0 && !allDone
    : items.some((i) => i.targets.length > 0);

  const pickShared = (value: string) => {
    setChosen(value);
    setItems((prev) => prev.map((i) => (i.targets.includes(value) ? { ...i, target: value } : i)));
  };

  const removeButton = (item: Item) => (
    <button
      type="button"
      className="row__remove"
      data-remove={item.id}
      aria-label={`Remove ${item.file.name}`}
      onClick={() => remove(item)}
    >
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
        <path d="M3 3l8 8M11 3l-8 8" />
      </svg>
    </button>
  );

  return (
    <section className="hero container" aria-labelledby={`${inputId}-title`}>
      <div
        ref={sceneRef}
        className="scene"
        data-dragging={dragging || undefined}
        style={sceneBox}
        onPointerMove={(e) => {
          if (busy || dragging || e.pointerType !== "mouse") return;
          const { clientX, clientY } = e;
          cancelAnimationFrame(frame.current);
          frame.current = requestAnimationFrame(() => setPointer(toView(clientX, clientY)));
        }}
        onPointerLeave={() => {
          if (!dragging) setPointer(null);
        }}
      >
        <div className="sign">
          <h1 id={`${inputId}-title`}>{title}</h1>
          <p className="lead">{lead}</p>
        </div>

        <svg
          ref={svgRef}
          viewBox={`0 ${VIEW_Y} ${VIEW_W} ${VIEW_H}`}
          role="img"
          aria-label="Gon, a teddy bear receptionist with a headset, at the file collector desk beside a converter machine with a lever and a screen"
        >
          <OfficeScene
            spot={spot}
            moveMs={moveMs}
            walking={walking}
            pose={pose}
            gaze={gaze}
            idle={!gaze && !walking && !busy}
            tray={tray}
            held={held}
            flying={flying}
            flightKey={flightKey}
            hopKey={hopKey}
            shakeKey={shakeKey}
            target={dragging}
            screenOn={screenOn}
            leverDown={leverDown}
          />
        </svg>

        <div className="desk-front">
          <p className="desk-front__hint">
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M9 2v8M5.5 6.5 9 10l3.5-3.5M2.5 11v3.5h13V11" />
            </svg>
            {dragging ? "Let go to hand it over" : "Drop files anywhere"}
          </p>
          <input
            ref={inputRef}
            id={inputId}
            className="visually-hidden picker"
            type="file"
            multiple
            onChange={(e) => {
              deliver(e.currentTarget.files);
              e.currentTarget.value = "";
            }}
          />
          <label htmlFor={inputId} className={screenOn ? "stamp" : "stamp stamp--ink"}>
            {screenOn ? "Add more files" : "Choose files"}
          </label>
        </div>

        {spot === "desk" && !busy && (
          <p key={dragging ? "drag" : "idle"} className="bubble" aria-hidden="true">
            {dragging ? "Let go, I'll grab it." : "Drop files anywhere, I'll grab them."}
          </p>
        )}

        {screenOn && (
          <div className="panel">
            <ol className="panel__list" aria-label="Files on the converter">
              {items.map((item) => {
                const done = sharedKind !== null && ownFormat(item.ext) === sharedTarget;
                return (
                  <li key={item.id} className={sharedKind ? "row row--shared" : "row"}>
                    <span className="ext-tag" data-kind={item.kind} aria-hidden="true">
                      {item.ext || "file"}
                    </span>
                    <p className={done ? "row__name row__name--done" : "row__name"} title={item.file.name}>
                      <span className="row__text">{item.file.name}</span>
                      {done && <span className="row__note">already {sharedTarget}</span>}
                    </p>
                    <span className="row__size">{formatBytes(item.file.size)}</span>
                    {!sharedKind &&
                      (item.targets.length > 0 ? (
                        <FormatSelect
                          label={`Convert ${item.file.name} to`}
                          value={item.target}
                          options={item.targets}
                          onChange={(target) => setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, target } : i)))}
                        />
                      ) : (
                        <p className="row__none">No formats yet</p>
                      ))}
                    {removeButton(item)}
                  </li>
                );
              })}
            </ol>
            <div className="panel__foot">
              <p className="panel__count">{sharedKind ? noun(sharedKind, items.length) : plural(items.length)}</p>
              <div className="panel__act">
                {sharedKind &&
                  (sharedTargets.length > 0 ? (
                    <FormatSelect
                      label="Convert all files to"
                      value={sharedTarget}
                      options={sharedTargets}
                      onChange={pickShared}
                    />
                  ) : (
                    <p className="row__none">No formats yet</p>
                  ))}
                <button type="button" className="btn btn--primary btn--small" onClick={pull} disabled={busy || !canConvert}>
                  Convert
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <p className="visually-hidden" role="status" aria-live="polite">
        {status}
      </p>
    </section>
  );
}
