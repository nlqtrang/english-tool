import "../../zod-config";
import { render } from "preact";
import "@english-tool/ui/tokens.css";
import { applyTheme } from "@english-tool/ui";
import { App } from "./App";
import "../../ui/page.css";

// Themed from the first paint; App re-applies the stored theme once settings load.
applyTheme(document.documentElement, "system");

const root = document.getElementById("app");
if (root) render(<App />, root);
