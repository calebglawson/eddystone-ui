import { createContext, useContext } from "react";

/** Something the user just did on a card; the server reads what from the card's current state. */
export type CardEvent = {
  kind:
    "rating" | "commitment" | "goal" | "suggestion" | "voice" | "questionnaire";
  id?: number;
  code?: string;
};

const CardActions = createContext<(e: CardEvent) => void>(() => {});

/** The session page provides this so Eddy replies to card actions; elsewhere telling does nothing. */
export const CardActionsProvider = CardActions.Provider;

/**
 * Tells the open session about a card action once its save succeeds, even if the card has unmounted
 * by then. A failed save tells nothing; its error shows on the card.
 */
export function useTell() {
  const notify = useContext(CardActions);
  return <T>(saved: Promise<T>, e: CardEvent | ((saved: T) => CardEvent)) =>
    void saved.then(
      (r) => notify(typeof e === "function" ? e(r) : e),
      () => {},
    );
}
