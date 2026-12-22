"use client";

import { useRef } from "react";
import "./math-coach.css";

type Key = { label: string; name: string; insert: string; back?: number };

const KEYS: Key[] = [
  { label: "+", name: "plus", insert: " + " },
  { label: "−", name: "minus", insert: " − " },
  { label: "×", name: "times", insert: " × " },
  { label: "÷", name: "divided by", insert: " ÷ " },
  { label: "a⁄b", name: "fraction bar", insert: "/" },
  { label: "( )", name: "parentheses", insert: "()", back: 1 },
  { label: "=", name: "equals", insert: " = " }
];

/** Where a student types their steps: one line or many, with the math keys phones hide. */
export function MathStepEntry({ value, onChange, onSubmit, disabled, variable, placeholder, ariaLabel }: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  disabled: boolean;
  variable: string | null;
  placeholder: string;
  ariaLabel: string;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const canSend = !disabled && Boolean(value.trim());

  function press(key: Key) {
    const input = field.current;
    if (!input) return;
    // A minus at the start of a line is a sign, not a subtraction, so it gets no space.
    const before = value.slice(0, input.selectionStart);
    const text = key.name === "minus" && /(^|[\n(=+−×÷]\s*)$/.test(before) ? "−" : key.insert;
    const spaced = /\s$/.test(before) ? text.replace(/^ /, "") : text;
    input.setRangeText(spaced, input.selectionStart, input.selectionEnd, "end");
    if (key.back) input.setSelectionRange(input.selectionEnd - key.back, input.selectionEnd - key.back);
    onChange(input.value);
    input.focus();
  }

  // Equations get their letter in place of ÷, so the keys stay wide enough for small fingers on a small phone.
  const keys: Key[] = variable
    ? [{ label: variable, name: `the letter ${variable}`, insert: variable }, ...KEYS.filter((key) => key.name !== "divided by")]
    : KEYS;
  return (
    <form
      className="chatComposer mathEntry"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSend) onSubmit();
      }}
    >
      {/* Keeping the pointer from taking focus stops a phone keyboard from closing between keys. */}
      <div className="mathKeys" role="group" aria-label="Math keys" onPointerDown={(event) => event.preventDefault()}>
        {keys.map((key) => (
          <button key={key.name} type="button" disabled={disabled} aria-label={key.name} data-letter={key.insert === variable || undefined} onClick={() => press(key)}>{key.label}</button>
        ))}
        <button type="button" disabled={disabled} aria-label="new line" onClick={() => press({ label: "", name: "new line", insert: "\n" })}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M19 6v5a3 3 0 0 1-3 3H6m4-4-4 4 4 4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      </div>
      <div className="chatRow">
        <textarea
          ref={field}
          value={value}
          rows={Math.min(5, value.split("\n").length)}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (canSend) onSubmit();
          }}
          placeholder={placeholder}
          aria-label={ariaLabel}
          disabled={disabled}
          enterKeyHint="send"
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
        />
        <button className="chatSend" type="submit" aria-label="Send to Studigo" disabled={!canSend}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
    </form>
  );
}
