"use client";
// Front and back outline of the human body, shown at the start of the physical assessment.
// Joints, limb segments, spine regions, whole limbs and the whole back can be selected; `recorded` holds the pain score of each part with findings, which gives its colour.

import { useId, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { REGIONS } from "@/lib/body-findings";

// One side of the body, from the crown to the groin; mirrored to draw the other side.
const HALF = [
  "M100 10",
  "C112 10 120 19 120 33", // skull
  "C120 37 119 40 118 42",
  "C122 41 122 50 117 53", // ear
  "C115 61 111 66 109 69", // jaw
  "L110 80",
  "C114 87 126 89 137 94", // shoulder
  "C147 99 150 109 151 122",
  "C153 138 154 150 157 166", // upper arm, outer
  "C160 176 161 184 163 194",
  "C166 210 170 224 171 236", // forearm, outer
  "C176 242 180 249 184 258", // hand
  "C186 263 182 265 179 261",
  "L174 253",
  "C176 262 178 272 177 278",
  "C176 283 172 282 171 277",
  "C171 283 167 285 165 280",
  "C164 284 160 283 160 278",
  "C158 280 155 278 156 273",
  "C155 262 155 250 159 237", // wrist, inner
  "C154 222 148 208 147 195", // forearm, inner
  "C144 183 142 175 141 165",
  "C137 150 135 138 132 126", // armpit
  "C131 145 126 160 125 176", // waist
  "C125 192 133 204 134 222", // hip
  "C136 248 131 280 126 305", // thigh, outer
  "C124 316 126 322 127 332", // knee
  "C130 350 128 372 119 398", // calf
  "C117 405 118 410 119 414",
  "C124 421 131 425 130 429", // foot
  "C128 434 112 433 108 430",
  "C105 425 108 417 108 411",
  "C109 390 104 370 105 350", // calf, inner
  "C106 340 105 332 106 322",
  "C107 312 105 300 104 288",
  "C102 265 101 245 100 232", // groin
].join(" ");

// inner contour lines for the right half of the figure (mirrored like the outline)
const FRONT_LINES = [
  "M103 90 C110 93 120 92 130 95", // collarbone
  "M101 134 C108 141 124 139 130 128", // chest
  "M132 126 C133 118 134 112 137 106", // shoulder crease
  "M128 196 C120 210 108 222 101 228", // groin line
  "M110 312 C112 305 121 305 122 312 C123 322 111 324 110 312", // kneecap
];

const BACK_LINES = [
  "M109 78 C112 88 122 92 132 95", // trapezius
  "M108 106 C114 112 126 116 128 126 C124 140 114 146 110 142 C108 130 107 118 108 106", // shoulder blade
  "M126 178 C118 184 108 190 100 200", // top of pelvis
  "M100 236 C108 246 126 244 133 228", // buttock
  "M108 320 C113 324 119 324 125 320", // back of knee
  "M114 406 L115 424", // heel
];

// clickable areas; those of the limbs are given for the right half of the drawing and mirrored
const JOINTS = [
  { part: "Shoulder", cx: 138, cy: 108, rx: 12, ry: 12 },
  { part: "Upper arm", cx: 144, cy: 140, rx: 9, ry: 17 },
  { part: "Elbow", cx: 150, cy: 172, rx: 11, ry: 12 },
  { part: "Forearm", cx: 159, cy: 210, rx: 9, ry: 20 },
  { part: "Wrist/Hand", cx: 168, cy: 256, rx: 14, ry: 24 },
  { part: "Hip", cx: 119, cy: 214, rx: 13, ry: 14 },
  { part: "Thigh", cx: 118, cy: 267, rx: 13, ry: 33 },
  { part: "Knee", cx: 116, cy: 317, rx: 11, ry: 14 },
  { part: "Lower leg", cx: 117, cy: 365, rx: 10, ry: 29 },
  { part: "Ankle/Foot", cx: 118, cy: 415, rx: 13, ry: 18 },
];
const SPINE = [
  { part: "Cervical spine", cx: 100, cy: 78, rx: 9, ry: 13 },
  { part: "Thoracic spine", cx: 100, cy: 128, rx: 11, ry: 35 },
  { part: "Lumbar spine", cx: 100, cy: 184, rx: 13, ry: 19 },
];

// whole regions, shaded inside the outline; limb shapes cover the right half of the drawing
const ARM = "134,90 200,90 200,295 148,295 148,232 144,205 136,165 132,126";
const LEG = "100,232 118,208 138,214 142,300 138,440 100,440";
const BACK = "66,94 100,80 134,94 132,126 134,170 138,226 100,236 62,226 66,170 68,126";

function regionShape(name: string, view: "Front" | "Back") {
  if (name === "Whole back") return view === "Back" ? { points: BACK, mirrored: false } : null;
  const [side, limb] = name.split(" ");
  // facing us, the patient's left is on the right of the drawing
  return { points: limb === "arm" ? ARM : LEG, mirrored: (side === "Left") !== (view === "Front") };
}

function hotspots(view: "Front" | "Back") {
  const joints = JOINTS.flatMap((j) => {
    // facing us, the patient's left is on the right of the drawing; from behind it is the other way round
    const [onRight, onLeft] = view === "Front" ? ["Left", "Right"] : ["Right", "Left"];
    return [
      { ...j, name: `${onRight} ${j.part.toLowerCase()}` },
      { ...j, cx: 200 - j.cx, name: `${onLeft} ${j.part.toLowerCase()}` },
    ];
  });
  return view === "Back" ? [...joints, ...SPINE.map((r) => ({ ...r, name: r.part }))] : joints;
}

// same scale as the pain slider, 0 to 10
const PAIN_FILLS = [
  "fill-emerald-500", "fill-emerald-500", "fill-lime-500", "fill-lime-500", "fill-yellow-500",
  "fill-amber-500", "fill-orange-500", "fill-orange-500", "fill-red-500", "fill-red-600", "fill-red-700",
];

interface Selection { active: string[]; recorded: Map<string, number | null>; onSelect: (name: string) => void; recordedOnly?: boolean }

function Figure({ view, active, recorded, onSelect, recordedOnly }: Selection & { view: "Front" | "Back" }) {
  const lines = view === "Front" ? FRONT_LINES : BACK_LINES;
  const clip = useId();
  return (
    <figure className="flex min-w-0 flex-col items-center gap-2">
      <svg viewBox="0 0 200 440" role="group" aria-label={`${view} of the human body`} className="h-auto w-full max-w-44 text-slate-500">
        {["", "matrix(-1 0 0 1 200 0)"].map((mirror) => (
          <g key={mirror} transform={mirror || undefined} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
            <path d={HALF} className="fill-slate-50" strokeWidth={1.6} />
            {lines.map((d) => <path key={d} d={d} fill="none" strokeWidth={1} opacity={0.55} />)}
          </g>
        ))}
        <clipPath id={clip}>
          <path d={HALF} />
          <path d={HALF} transform="matrix(-1 0 0 1 200 0)" />
        </clipPath>
        <g clipPath={`url(#${clip})`} opacity={0.55}>
          {REGIONS.map((name) => {
            const shape = regionShape(name, view);
            if (!shape || (!recorded.has(name) && !active.includes(name))) return null;
            const pain = recorded.get(name);
            return (
              <polygon
                key={name} points={shape.points} transform={shape.mirrored ? "matrix(-1 0 0 1 200 0)" : undefined}
                className={cn(
                  !recorded.has(name) ? "fill-navy-800/60" : pain == null ? "fill-slate-400" : PAIN_FILLS[pain],
                  // without the region buttons, the shaded area itself is what gets clicked
                  recordedOnly && "cursor-pointer outline-none hover:brightness-90 focus-visible:stroke-navy-800 focus-visible:[stroke-width:4]",
                  recordedOnly && active.includes(name) && "stroke-navy-800 [stroke-width:4]",
                )}
                {...(recordedOnly ? {
                  role: "button", tabIndex: 0, "aria-label": name, "aria-pressed": active.includes(name),
                  onClick: () => onSelect(name),
                  onKeyDown: (e: KeyboardEvent) => {
                    if (e.key !== "Enter" && e.key !== " ") return;
                    e.preventDefault();
                    onSelect(name);
                  },
                } : {})}
              >
                <title>{name}</title>
              </polygon>
            );
          })}
        </g>
        {view === "Back" ? (
          <path d="M100 70 L100 214" fill="none" stroke="currentColor" strokeWidth={1} strokeDasharray="4 3" opacity={0.55} />
        ) : (
          <circle cx={100} cy={185} r={1.8} fill="currentColor" opacity={0.55} />
        )}
        {hotspots(view).filter(({ name }) => !recordedOnly || recorded.has(name)).map(({ name, cx, cy, rx, ry }) => {
          const on = active.includes(name);
          const pain = recorded.get(name);
          return (
            <ellipse
              key={name} cx={cx} cy={cy} rx={rx} ry={ry}
              role="button" tabIndex={0} aria-label={name} aria-pressed={on}
              onClick={() => onSelect(name)}
              onKeyDown={(e: KeyboardEvent) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                onSelect(name);
              }}
              strokeWidth={1.2}
              className={cn(
                "cursor-pointer outline-none transition-colors focus-visible:stroke-navy-800 focus-visible:[stroke-width:2.5]",
                !recorded.has(name) ? "fill-navy-800/5 stroke-navy-800/25 hover:fill-navy-800/20"
                  : cn("stroke-slate-600 opacity-80", pain == null ? "fill-slate-400" : PAIN_FILLS[pain]),
                on && "stroke-navy-800 [stroke-width:3]",
                on && !recorded.has(name) && "fill-navy-800/40",
              )}
            >
              <title>{name}</title>
            </ellipse>
          );
        })}
      </svg>
      <figcaption className="text-xs font-medium text-muted-foreground">{view}</figcaption>
    </figure>
  );
}

export function BodyOutline(props: Selection) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <Figure view="Front" {...props} />
      <Figure view="Back" {...props} />
      {props.recordedOnly ? null : (
        <div className="col-span-2 flex flex-wrap justify-center gap-2" role="group" aria-label="Whole regions">
          {REGIONS.map((name) => (
            <Button key={name} type="button" size="sm" variant={props.active.includes(name) ? "secondary" : "outline"} aria-pressed={props.active.includes(name)} onClick={() => props.onSelect(name)}>
              {name}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
