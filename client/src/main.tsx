import { spaceQueryClient } from "@hatch/space-sdk/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./theme.css";
// Daniel's chosen Lumière icon (768787_1_6nr8.png) is the app's icon
// everywhere: point the favicon and the Apple touch icon at it, so
// the browser tab and "Adicionar à Tela de Início" carry his art —
// the same file the welcome screen shows and the APK will use.
import lumiereIcon from "./assets/lumiere-icon.jpg";

for (const rel of ["icon", "apple-touch-icon"] as const) {
  const link = document.createElement("link");
  link.rel = rel;
  link.href = lumiereIcon;
  document.head.appendChild(link);
}

const rootEl = document.querySelector<HTMLElement>("[data-generated-space-root]");
if (!rootEl) {
  throw new Error("missing generated space root element");
}

// If you edit this file: keep `<QueryClientProvider client={spaceQueryClient}>`
// wrapping the app (every space shares the SDK's QueryClient), and keep
// BOTH the `hatch-space-root` class AND the `data-hatch-space-root`
// attribute on the outer div. The SDK styles select on
// `.hatch-space-root[data-hatch-space-root]` to apply mobile safe-area
// insets (notches, gesture bars, etc.), correct viewport sizing, and the
// hosting header/chrome offsets — dropping either breaks layout silently.
createRoot(rootEl).render(
  <StrictMode>
    <QueryClientProvider client={spaceQueryClient}>
      <div className="hatch-space-root" data-hatch-space-root>
        <App />
      </div>
    </QueryClientProvider>
  </StrictMode>,
);
