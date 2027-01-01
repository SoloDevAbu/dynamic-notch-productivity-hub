import { useEffect, useState } from "react";
import "./puppy.css";

// One timeout for the next expression, never a polling or animation loop.
const expressions = [
  [0, "awake"],
  [3500, "blink"],
  [3700, "awake"],
  [7500, "smile"],
  [9800, "awake"],
  [15000, "curious"],
  [17600, "awake"],
  [22200, "blink"],
  [22400, "awake"],
  [29000, "drowsy"],
  [33000, "yawn"],
  [35400, "drowsy"],
  [42000, "awake"],
  [47500, "drowsy"],
  [54000, "yawn"],
  [56600, "drowsy"],
  [60000, "asleep"],
] as const;

export function Puppy({ alert, reduced }: { alert: boolean; reduced: boolean }) {
  const [index, set] = useState(0);
  useEffect(() => {
    const start = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    function update() {
      clearTimeout(timer);
      if (document.hidden) return;
      const elapsed = Math.max(0, Date.now() - start);
      const next = expressions.findIndex(([at]) => at > elapsed);
      set(next === -1 ? expressions.length - 1 : next - 1);
      if (next !== -1) timer = setTimeout(update, expressions[next][0] - elapsed);
    }
    if (alert || reduced) {
      set(0);
      return;
    }
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [alert, reduced]);
  const mood = alert ? "smile" : expressions[index][1];
  const sleeping = mood === "asleep";
  const yawning = mood === "yawn";
  const sleepy = mood === "drowsy" || sleeping;
  const smiling = mood === "smile";
  return (
    <div className="idle" data-mood={mood} data-motion={!reduced} aria-hidden="true">
      <svg viewBox="0 0 100 32" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <title>Notch puppy</title>
        <g className="pup">
          {[-1, 1].map((side) => (
            <g key={side} transform={`translate(50 0) scale(${side} 1)`}>
              <path
                className="ear"
                d="M26 6 Q32 3 36 11 C41 20 31 22 30 16 Q29 10 26 6Z"
                fill="#bc8541"
              />
              <ellipse cx="22" cy="22" rx="2.9" ry="1.9" fill="#d69649" opacity=".87" />
              {sleepy || smiling || yawning ? (
                <path
                  stroke="currentColor"
                  strokeWidth="2.7"
                  d={
                    yawning
                      ? "M20 11L11 15L20 19"
                      : smiling
                        ? "M10 16Q15 7 20 16"
                        : "M10 15Q15 21 20 15"
                  }
                />
              ) : (
                <g className="pupil">
                  <ellipse cx="15" cy="14" rx="5.5" ry="6" fill="currentColor" />
                  <circle
                    cx={side * (mood === "curious" ? 2 : 0) + 14}
                    cy="14.5"
                    r="3.35"
                    fill="#171c18"
                  />
                  <circle cx="13" cy="12.5" r="1.5" fill="white" />
                </g>
              )}
            </g>
          ))}
          {mood === "curious" && (
            <path d="M30 6 Q35 2 40 5" stroke="currentColor" strokeWidth="1.8" />
          )}
          {yawning ? (
            <ellipse className="yawn" cx="50" cy="20" rx="4.4" ry="6" fill="#cb8d40" />
          ) : (
            <>
              <path
                d="M46.4 16 Q50 14.4 53.6 16 Q54.8 18 50 20.3 Q45.2 18 46.4 16"
                fill="#dfa254"
              />
              {smiling && <path d="M46.7 22 Q50 29 53.3 22" fill="#ffa19a" stroke="#ffa19a" />}
              <path
                d="M42 20Q45.8 25 50 20Q54.2 25 58 20"
                stroke="currentColor"
                strokeWidth="1.9"
              />
            </>
          )}
        </g>
        {sleeping && (
          <g className="snooze" stroke="currentColor" strokeWidth="1.7">
            <path d="M89 11h4l-4 4h4" />
            <path d="M96 4h6l-6 6h6" opacity=".65" />
          </g>
        )}
      </svg>
    </div>
  );
}
