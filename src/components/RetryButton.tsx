"use client";

import { useEffect } from "react";
import { primaryButton } from "./styles";

/**
 * Reloads the page the farmer was trying to open. Also reloads by itself as soon as the
 * phone is back online. Without JavaScript the form still reloads the page.
 */
export function RetryButton() {
  useEffect(() => {
    const reload = () => window.location.reload();
    window.addEventListener("online", reload);
    return () => window.removeEventListener("online", reload);
  }, []);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        window.location.reload();
      }}
    >
      <button type="submit" className={primaryButton}>
        Try again
      </button>
    </form>
  );
}
