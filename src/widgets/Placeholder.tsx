import type { WidgetProps } from "./registry";
export default function Placeholder({ widget: w, showDescription }: WidgetProps) {
  return (
    <div className="placeholder">
      <w.icon size={25} />
      <strong>{w.sample}</strong>
      {showDescription && <small>{w.description}</small>}
    </div>
  );
}
