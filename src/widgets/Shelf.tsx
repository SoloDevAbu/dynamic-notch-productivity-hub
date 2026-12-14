import { FileText, FileArchive } from "lucide-react";
import type { WidgetProps } from "./registry";
import landscape from "../preview/alpine.webp";
export default function Shelf({ showDescription }: WidgetProps) {
  return (
    <div className="shelf">
      <div>
        <span className="paper pdf">
          <FileText />
          <b>PDF</b>
        </span>
        <strong>Project brief.pdf</strong>
        {showDescription && <small>2.4 MB</small>}
      </div>
      <div>
        <img className="photo" src={landscape} alt="" />
        <strong>Alpine.jpg</strong>
        {showDescription && <small>4.8 MB</small>}
      </div>
      <div>
        <span className="paper zip">
          <FileArchive />
          <b>ZIP</b>
        </span>
        <strong>Assets.zip</strong>
        {showDescription && <small>18.6 MB</small>}
      </div>
    </div>
  );
}
