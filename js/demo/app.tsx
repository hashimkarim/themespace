import { createRoot } from "react-dom/client";
import { AppearancePanel, ThemeSpaceProvider } from "@themespace/react";

// ?server= tries another ThemeSpace, such as one running on this computer.
const server = new URLSearchParams(location.search).get("server") ?? undefined;
createRoot(document.getElementById("app")!).render(
  <ThemeSpaceProvider>
    <h1>Settings</h1>
    <AppearancePanel server={server} />
  </ThemeSpaceProvider>,
);
