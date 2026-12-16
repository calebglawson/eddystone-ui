import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import "./index.css";
import App from "./App";
import { SignInGate } from "./components/SignIn";
import { recoverRecordings } from "./voice/recorder";

// The app was renamed from eddy: carry saved preferences and drafts over to the new key prefix once.
for (const key of Object.keys(localStorage)) {
  if (!key.startsWith("eddy.")) continue;
  const next = `eddystone.${key.slice(5)}`;
  if (localStorage.getItem(next) === null) localStorage.setItem(next, localStorage.getItem(key)!);
  localStorage.removeItem(key);
}

// Sends audio a reload or a dropped connection left unsent, and offers an interrupted recording.
void recoverRecordings();

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30 * 1000, retry: 1, refetchOnWindowFocus: false } },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <SignInGate>
          <App />
        </SignInGate>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
