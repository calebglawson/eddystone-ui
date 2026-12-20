import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import "./index.css";
import App from "./App";
import { SignInGate } from "./components/SignIn";
import { recoverRecordings } from "./voice/recorder";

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
