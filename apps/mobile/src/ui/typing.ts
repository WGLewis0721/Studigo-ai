import { useEffect, useState } from "react";
import { Keyboard } from "react-native";

/** The phone's own keyboard is up, so there is half a screen left. */
export function useTyping() {
  const [on, setOn] = useState(false);
  useEffect(() => { const up = Keyboard.addListener("keyboardDidShow", () => setOn(true)), down = Keyboard.addListener("keyboardDidHide", () => setOn(false)); return () => { up.remove(); down.remove(); }; }, []);
  return on;
}
