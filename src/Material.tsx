import { contour } from "./engine/animation";
import "./material.css";

// The moving shell provides the clip. The bevel follows the settled path
// without querying layout or resampling the desktop.
export function Material({
  width,
  height,
  radius,
  external,
}: {
  width: number;
  height: number;
  radius: number;
  external: boolean;
}) {
  const path = contour(width, height, radius, external);
  return (
    <div className="finish" aria-hidden="true">
      <svg width={width} height={height} fill="none">
        <title>Notch finish</title>
        <path className="bloom" d={path} />
        <path className="rim" d={path} />
      </svg>
    </div>
  );
}
