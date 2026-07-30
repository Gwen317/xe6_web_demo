"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";

import {
  initialSession,
  sampleTurns,
  sessionReducer,
} from "../model/session";

const ACTIVE_DELAY = 2200;
const FIRST_TURN_DELAY = 3200;
const TURN_INTERVAL = 1500;

export function useVoiceSession() {
  const [state, dispatch] = useReducer(sessionReducer, initialSession);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearTimers = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);

  const start = useCallback(() => {
    clearTimers();
    dispatch({ type: "START" });
    timers.current.push(
      setTimeout(() => dispatch({ type: "ACTIVATE" }), ACTIVE_DELAY),
      ...sampleTurns.map((turn, index) =>
        setTimeout(
          () => dispatch({ type: "ADD_TURN", turn }),
          FIRST_TURN_DELAY + index * TURN_INTERVAL,
        ),
      ),
    );
  }, [clearTimers]);

  const end = useCallback(() => {
    clearTimers();
    dispatch({ type: "END" });
  }, [clearTimers]);

  const toggle = useCallback(() => {
    if (state.phase === "idle") start();
    else end();
  }, [end, start, state.phase]);

  useEffect(() => clearTimers, [clearTimers]);

  return useMemo(
    () => ({
      state,
      latestTurn: state.turns.at(-1),
      toggle,
    }),
    [state, toggle],
  );
}
