import { createRoot } from "react-dom/client";
import { LazyMotion, domAnimation } from "motion/react";
import { App } from "./App";
import "./index.css";
import "./utilities/utilities.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing app root");
createRoot(root).render(
  <LazyMotion features={domAnimation} strict>
    <App />
  </LazyMotion>,
);
