import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { cn } from "@/lib/utils";

export interface FallingTextProps {
  text: string;
  highlightWords?: string[];
  trigger?: "auto" | "hover" | "click" | "scroll";
  fontSize?: string;
  gravity?: number;
  restoreDelay?: number;
  variant?: "text" | "pill";
  split?: "words" | "chars";
  order?: "random" | "sequential" | "center";
  bounciness?: number;
  scatter?: number;
  stagger?: number;
  cursorPush?: number;
  mouseConstraintStiffness?: number;
  accentColor?: string;
  draggable?: boolean;
  wireframes?: boolean;
  singleLine?: boolean;
  className?: string;
  textClassName?: string;
  align?: "left" | "center" | "right";
}

interface BodyState {
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  w: number;
  h: number;
  releaseAt: number;
  released: boolean;
  settled: boolean;
}

type Phase = "idle" | "falling" | "restoring";

function normalizeToken(token: string): string {
  return token.replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, "").toLowerCase();
}

function getReleaseOrder(
  count: number,
  order: "random" | "sequential" | "center"
): number[] {
  const indices = Array.from({ length: count }, (_, i) => i);
  if (order === "sequential") {
    return indices;
  }
  if (order === "center") {
    const mid = (count - 1) / 2;
    return indices.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
  }
  for (let i = indices.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  return indices;
}

function getRotatedBounds(w: number, h: number, angle: number) {
  const cos = Math.abs(Math.cos(angle));
  const sin = Math.abs(Math.sin(angle));
  return {
    rotW: w * cos + h * sin,
    rotH: w * sin + h * cos,
  };
}

function clampBodyToContainer(
  b: BodyState,
  width: number,
  height: number,
  padX: number,
  padTop: number,
  padBottom: number,
  bounciness: number,
  dt: number,
  applyImpulse: boolean
) {
  const { rotW, rotH } = getRotatedBounds(b.w, b.h, b.angle);
  const halfRotW = rotW / 2;
  const halfRotH = rotH / 2;

  let cx = b.x + b.w / 2;
  let cy = b.y + b.h / 2;

  const minCx = Math.min(width / 2, padX + halfRotW);
  const maxCx = Math.max(width / 2, width - padX - halfRotW);
  const minCy = Math.min(height / 2, padTop + halfRotH);
  const maxCy = Math.max(height / 2, height - padBottom - halfRotH);

  if (cx < minCx) {
    cx = minCx;
    if (applyImpulse) b.vx = Math.abs(b.vx) * bounciness;
  } else if (cx > maxCx) {
    cx = maxCx;
    if (applyImpulse) b.vx = -Math.abs(b.vx) * bounciness;
  }

  if (cy < minCy) {
    cy = minCy;
    if (applyImpulse) b.vy = Math.abs(b.vy) * bounciness;
  } else if (cy > maxCy) {
    cy = maxCy;
    if (applyImpulse) {
      if (Math.abs(b.vy) > 45) {
        b.vy = -Math.abs(b.vy) * bounciness;
        b.vAngle += (b.vx / 320) * bounciness;
      } else {
        b.vy = 0;
        b.vx *= Math.pow(0.05, dt);
        b.vAngle *= Math.pow(0.03, dt);
      }
    }
  }

  b.x = cx - b.w / 2;
  b.y = cy - b.h / 2;
}

export default function FallingText({
  text,
  highlightWords = [],
  trigger = "auto",
  fontSize = "2rem",
  gravity = 1,
  restoreDelay = 2,
  variant = "text",
  split = "words",
  order = "random",
  bounciness = 0.2,
  scatter = 0.5,
  stagger = 0.03,
  cursorPush = 0.5,
  mouseConstraintStiffness = 0.2,
  accentColor = "#DFB6B2",
  draggable = true,
  wireframes = false,
  singleLine = false,
  className,
  textClassName,
  align = "left",
}: FallingTextProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const tokenRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const bodiesRef = useRef<BodyState[]>([]);
  const rafRef = useRef<number | null>(null);
  const restoreTimerRef = useRef<number | null>(null);
  const finishRestoreTimerRef = useRef<number | null>(null);
  const phaseRef = useRef<Phase>("idle");

  const pointerRef = useRef<{
    x: number;
    y: number;
    prevX: number;
    prevY: number;
    inside: boolean;
    draggingIndex: number | null;
    dragOffsetX: number;
    dragOffsetY: number;
  }>({
    x: 0,
    y: 0,
    prevX: 0,
    prevY: 0,
    inside: false,
    draggingIndex: null,
    dragOffsetX: 0,
    dragOffsetY: 0,
  });

  const [phase, setPhase] = useState<Phase>("idle");

  const tokens = useMemo(() => {
    if (split === "chars") {
      return Array.from(text);
    }
    return text.trim().split(/\s+/).filter(Boolean);
  }, [text, split]);

  const highlightSet = useMemo(
    () => new Set(highlightWords.map((w) => normalizeToken(w))),
    [highlightWords]
  );

  const clearTimersAndRaf = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (restoreTimerRef.current !== null) {
      window.clearTimeout(restoreTimerRef.current);
      restoreTimerRef.current = null;
    }
    if (finishRestoreTimerRef.current !== null) {
      window.clearTimeout(finishRestoreTimerRef.current);
      finishRestoreTimerRef.current = null;
    }
  }, []);

  const resetTransforms = useCallback(() => {
    tokenRefs.current.forEach((el) => {
      if (!el) return;
      el.style.position = "";
      el.style.left = "";
      el.style.top = "";
      el.style.width = "";
      el.style.height = "";
      el.style.margin = "";
      el.style.transform = "";
      el.style.transition = "";
      el.style.zIndex = "";
      el.style.outline = "";
    });
  }, []);

  const beginRestore = useCallback(() => {
    if (phaseRef.current !== "falling") return;
    if (pointerRef.current.draggingIndex !== null) return;

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    phaseRef.current = "restoring";
    setPhase("restoring");

    const bodies = bodiesRef.current;
    tokenRefs.current.forEach((el, idx) => {
      const body = bodies[idx];
      if (!el || !body) return;
      el.style.transition =
        "transform 550ms cubic-bezier(0.22, 1, 0.36, 1), opacity 300ms ease";
      el.style.transform = `translate3d(${body.homeX}px, ${body.homeY}px, 0px) rotate(0deg)`;
      el.style.outline = "";
    });

    finishRestoreTimerRef.current = window.setTimeout(() => {
      resetTransforms();
      bodiesRef.current = [];
      phaseRef.current = "idle";
      setPhase("idle");
    }, 580);
  }, [resetTransforms]);

  const scheduleRestore = useCallback(() => {
    if (restoreDelay <= 0) return;
    if (restoreTimerRef.current !== null) {
      window.clearTimeout(restoreTimerRef.current);
    }
    restoreTimerRef.current = window.setTimeout(() => {
      beginRestore();
    }, restoreDelay * 1000);
  }, [beginRestore, restoreDelay]);

  const startDrop = useCallback(() => {
    if (phaseRef.current !== "idle") return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const container = containerRef.current;
    if (!container) return;

    const containerRect = container.getBoundingClientRect();
    if (containerRect.width <= 0 || containerRect.height <= 0) return;

    clearTimersAndRaf();

    const measured = tokenRefs.current.map((el) => {
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      return {
        el,
        homeX: rect.left - containerRect.left,
        homeY: rect.top - containerRect.top,
        w: rect.width,
        h: rect.height,
      };
    });

    if (measured.some((m) => m === null)) return;

    const releaseOrder = getReleaseOrder(tokens.length, order);
    const startTime = performance.now();
    const releaseTimes = new Array<number>(tokens.length).fill(startTime);
    releaseOrder.forEach((tokenIdx, stepIdx) => {
      releaseTimes[tokenIdx] = startTime + stepIdx * stagger * 1000;
    });

    const bodies: BodyState[] = measured.map((item, idx) => {
      const m = item!;
      return {
        homeX: m.homeX,
        homeY: m.homeY,
        x: m.homeX,
        y: m.homeY,
        vx: 0,
        vy: 0,
        angle: 0,
        vAngle: 0,
        w: m.w,
        h: m.h,
        releaseAt: releaseTimes[idx],
        released: false,
        settled: false,
      };
    });

    bodiesRef.current = bodies;
    phaseRef.current = "falling";
    setPhase("falling");

    measured.forEach((item, idx) => {
      const m = item!;
      m.el.style.transition = "none";
      m.el.style.position = "absolute";
      m.el.style.left = "0px";
      m.el.style.top = "0px";
      m.el.style.width = `${m.w}px`;
      m.el.style.height = `${m.h}px`;
      m.el.style.margin = "0px";
      m.el.style.zIndex = String(10 + idx);
      m.el.style.transform = `translate3d(${m.homeX}px, ${m.homeY}px, 0px) rotate(0deg)`;
      if (wireframes) {
        m.el.style.outline = "1px dashed rgba(223, 182, 178, 0.65)";
      }
    });

    const padX = 12;
    const padTop = 8;
    const padBottom = 16;
    const maxAngle = 0.35;

    let lastTime = startTime;
    let settledScheduled = false;

    const tick = (now: number) => {
      if (phaseRef.current !== "falling") return;
      const dt = Math.min(Math.max((now - lastTime) / 1000, 0.001), 0.032);
      lastTime = now;

      const bounds = container.getBoundingClientRect();
      const width = bounds.width;
      const height = bounds.height;
      const pointer = pointerRef.current;

      let allSettled = true;

      for (let i = 0; i < bodies.length; i += 1) {
        const b = bodies[i];
        if (!b.released) {
          if (now >= b.releaseAt) {
            b.released = true;
            b.vx = (Math.random() - 0.5) * scatter * 280;
            b.vy = -Math.random() * scatter * 75;
            b.vAngle = (Math.random() - 0.5) * scatter * 3.5;
          } else {
            allSettled = false;
            continue;
          }
        }

        if (pointer.draggingIndex === i) {
          allSettled = false;
          const targetX = pointer.x - pointer.dragOffsetX;
          const targetY = pointer.y - pointer.dragOffsetY;
          const stiffness = 12 + mouseConstraintStiffness * 45;
          const dx = targetX - b.x;
          const dy = targetY - b.y;
          b.vx = dx * stiffness;
          b.vy = dy * stiffness;
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.vAngle = (pointer.x - pointer.prevX) * 0.12;
          b.angle = Math.max(-maxAngle, Math.min(maxAngle, b.angle + b.vAngle * dt));
          b.settled = false;
        } else {
          b.vy += gravity * 1450 * dt;
          b.vx *= Math.max(0, 1 - 0.4 * dt);
          b.vAngle *= Math.max(0, 1 - 1.6 * dt);

          if (cursorPush > 0 && pointer.inside && pointer.draggingIndex === null) {
            const cx = b.x + b.w / 2;
            const cy = b.y + b.h / 2;
            const dx = cx - pointer.x;
            const dy = cy - pointer.y;
            const dist = Math.hypot(dx, dy);
            const pushRadius = 95;
            if (dist > 1 && dist < pushRadius) {
              const falloff = 1 - dist / pushRadius;
              const force = cursorPush * 1100 * falloff * dt;
              b.vx += (dx / dist) * force;
              b.vy += (dy / dist) * force - force * 0.25;
              b.vAngle += (dx >= 0 ? 1 : -1) * falloff * cursorPush * 2.5 * dt;
              b.settled = false;
            }
          }

          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.angle = Math.max(-maxAngle, Math.min(maxAngle, b.angle + b.vAngle * dt));
        }

        clampBodyToContainer(b, width, height, padX, padTop, padBottom, bounciness, dt, true);
      }

      // Rotated AABB collision solver with full boundary re-clamping so words never overlap or clip
      const wordGap = 8;
      for (let pass = 0; pass < 6; pass += 1) {
        for (let i = 0; i < bodies.length; i += 1) {
          const a = bodies[i];
          if (!a.released) continue;
          const boundsA = getRotatedBounds(a.w, a.h, a.angle);
          const aCx = a.x + a.w / 2;
          const aCy = a.y + a.h / 2;

          for (let j = i + 1; j < bodies.length; j += 1) {
            const b = bodies[j];
            if (!b.released) continue;
            const boundsB = getRotatedBounds(b.w, b.h, b.angle);
            const bCx = b.x + b.w / 2;
            const bCy = b.y + b.h / 2;

            const halfSumW = (boundsA.rotW + boundsB.rotW) / 2 + wordGap;
            const halfSumH = (boundsA.rotH + boundsB.rotH) / 2 + wordGap;
            const overlapX = halfSumW - Math.abs(aCx - bCx);
            const overlapY = halfSumH - Math.abs(aCy - bCy);
            if (overlapX <= 0 || overlapY <= 0) continue;

            if (overlapX < overlapY) {
              const dir = aCx <= bCx ? -1 : 1;
              const shift = overlapX * 0.5;
              if (pointer.draggingIndex !== i) a.x += dir * shift;
              if (pointer.draggingIndex !== j) b.x -= dir * shift;
              const relVx = a.vx - b.vx;
              const impulse = relVx * 0.5 * (1 + bounciness);
              if (pointer.draggingIndex !== i) a.vx -= impulse;
              if (pointer.draggingIndex !== j) b.vx += impulse;
            } else {
              const dir = aCy <= bCy ? -1 : 1;
              const shift = overlapY * 0.5;
              if (pointer.draggingIndex !== i) a.y += dir * shift;
              if (pointer.draggingIndex !== j) b.y -= dir * shift;
              const relVy = a.vy - b.vy;
              const impulse = relVy * 0.5 * (1 + bounciness);
              if (pointer.draggingIndex !== i) a.vy -= impulse;
              if (pointer.draggingIndex !== j) b.vy += impulse;
            }
          }
        }

        for (let i = 0; i < bodies.length; i += 1) {
          const b = bodies[i];
          if (!b.released) continue;
          clampBodyToContainer(b, width, height, padX, padTop, padBottom, bounciness, dt, false);
        }
      }

      for (let i = 0; i < bodies.length; i += 1) {
        const b = bodies[i];
        const { rotH } = getRotatedBounds(b.w, b.h, b.angle);
        const maxCy = Math.max(height / 2, height - padBottom - rotH / 2);
        const cy = b.y + b.h / 2;
        const speed = Math.hypot(b.vx, b.vy);
        b.settled = cy >= maxCy - 3 && speed < 18 && Math.abs(b.vAngle) < 0.2;
        if (!b.settled) {
          allSettled = false;
        }

        const el = tokenRefs.current[i];
        if (!el) continue;
        el.style.transform = `translate3d(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px, 0px) rotate(${b.angle.toFixed(3)}rad)`;
      }

      pointer.prevX = pointer.x;
      pointer.prevY = pointer.y;

      if (allSettled && !settledScheduled && restoreDelay > 0) {
        settledScheduled = true;
        scheduleRestore();
      } else if (!allSettled && settledScheduled && pointer.draggingIndex !== null) {
        settledScheduled = false;
        if (restoreTimerRef.current !== null) {
          window.clearTimeout(restoreTimerRef.current);
          restoreTimerRef.current = null;
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [
    bounciness,
    clearTimersAndRaf,
    cursorPush,
    gravity,
    mouseConstraintStiffness,
    order,
    restoreDelay,
    scatter,
    scheduleRestore,
    stagger,
    tokens.length,
    wireframes,
  ]);

  useEffect(() => {
    if (trigger === "auto") {
      let cancelled = false;
      let timerId: number | null = null;

      const scheduleAutoDrop = () => {
        if (cancelled) return;
        timerId = window.setTimeout(() => {
          if (!cancelled) startDrop();
        }, 350);
      };

      if ("fonts" in document && document.fonts?.ready) {
        Promise.race([
          document.fonts.ready,
          new Promise((resolve) => window.setTimeout(resolve, 450)),
        ]).then(scheduleAutoDrop);
      } else {
        scheduleAutoDrop();
      }

      return () => {
        cancelled = true;
        if (timerId !== null) window.clearTimeout(timerId);
      };
    }

    if (trigger === "scroll" && containerRef.current) {
      const el = containerRef.current;
      if (typeof IntersectionObserver === "undefined") {
        startDrop();
        return;
      }
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) {
            startDrop();
            observer.disconnect();
          }
        },
        { threshold: 0.25 }
      );
      observer.observe(el);
      return () => observer.disconnect();
    }
    return undefined;
  }, [startDrop, trigger]);

  useEffect(() => {
    return () => {
      clearTimersAndRaf();
      resetTransforms();
    };
  }, [clearTimersAndRaf, resetTransforms]);

  const handleContainerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    pointerRef.current.x = e.clientX - rect.left;
    pointerRef.current.y = e.clientY - rect.top;
    pointerRef.current.inside = true;
  };

  const handleContainerPointerLeave = () => {
    pointerRef.current.inside = false;
    if (pointerRef.current.draggingIndex !== null) {
      pointerRef.current.draggingIndex = null;
      scheduleRestore();
    }
  };

  const handleTokenPointerDown = (
    idx: number,
    e: React.PointerEvent<HTMLSpanElement>
  ) => {
    if (phaseRef.current === "idle") {
      startDrop();
      return;
    }
    if (!draggable || phaseRef.current !== "falling") return;

    const container = containerRef.current;
    const body = bodiesRef.current[idx];
    if (!container || !body) return;

    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const rect = container.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    pointerRef.current.x = px;
    pointerRef.current.y = py;
    pointerRef.current.prevX = px;
    pointerRef.current.prevY = py;
    pointerRef.current.draggingIndex = idx;
    pointerRef.current.dragOffsetX = px - body.x;
    pointerRef.current.dragOffsetY = py - body.y;

    if (restoreTimerRef.current !== null) {
      window.clearTimeout(restoreTimerRef.current);
      restoreTimerRef.current = null;
    }
  };

  const handleTokenPointerUp = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (pointerRef.current.draggingIndex !== null) {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
      pointerRef.current.draggingIndex = null;
      scheduleRestore();
    }
  };

  const alignClasses =
    align === "right"
      ? "justify-end text-right"
      : align === "center"
      ? "justify-center text-center"
      : "justify-start text-left";

  return (
    <div
      ref={containerRef}
      onPointerMove={handleContainerPointerMove}
      onPointerLeave={handleContainerPointerLeave}
      className={cn(
        "relative w-full h-full overflow-visible select-none",
        phase === "falling" ? "pointer-events-auto" : "pointer-events-none",
        phase === "falling" && draggable ? "cursor-grab active:cursor-grabbing" : "",
        className
      )}
      style={{ fontSize }}
    >
      <div
        onPointerEnter={() => {
          if (trigger === "hover" || trigger === "auto") startDrop();
        }}
        onPointerDown={(e) => {
          if ((trigger === "hover" || trigger === "auto") && e.pointerType === "touch") {
            startDrop();
          }
        }}
        onClick={() => {
          if (trigger === "click" || trigger === "auto") startDrop();
        }}
        className={cn(
          "pointer-events-auto relative flex gap-x-[0.32em] gap-y-[0.12em] cursor-pointer",
          singleLine ? "flex-nowrap whitespace-nowrap" : "flex-wrap",
          phase === "falling" && draggable && "cursor-grab active:cursor-grabbing",
          alignClasses,
          textClassName
        )}
      >
        {tokens.map((token, idx) => {
          const isHighlighted = highlightSet.has(normalizeToken(token));
          const displayToken = split === "chars" && token === " " ? "\u00A0" : token;

          return (
            <span
              key={`${idx}-${token}`}
              ref={(el) => {
                tokenRefs.current[idx] = el;
              }}
              onPointerDown={(e) => handleTokenPointerDown(idx, e)}
              onPointerUp={handleTokenPointerUp}
              onPointerCancel={handleTokenPointerUp}
              className={cn(
                "inline-block will-change-transform leading-[1.15]",
                variant === "pill" &&
                  "px-3 py-1 rounded-full bg-sponsa-800/70 border border-sponsa-700/50 backdrop-blur-sm",
                isHighlighted ? "font-semibold" : "font-medium"
              )}
              style={
                isHighlighted
                  ? {
                      color: accentColor,
                      textShadow: `0 0 20px ${accentColor}55`,
                    }
                  : undefined
              }
            >
              {displayToken}
            </span>
          );
        })}
      </div>
    </div>
  );
}
