import { Fragment } from "react";
import { choicePlace, type MathLine, type MathView } from "@/lib/math-view";
import { MathSides, MathText } from "./math-text";
import "./math-coach.css";

const MARK_WORDS: Record<MathLine["mark"], string> = {
  ok: "This line works.",
  wrong: "Fix this line.",
  unclear: "I couldn't check this line.",
  shown: "Studigo's line."
};

function Mark({ mark }: { mark: MathLine["mark"] }) {
  return (
    <svg className="mathMark" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <circle cx="12" cy="12" r="11" />
      {mark === "ok" ? <path d="M6.8 12.6 10.4 16l6.8-7.6" />
        : mark === "wrong" ? <path d="M15.8 6.4 8 14.2l-.8 3 3-.8 7.8-7.8z" />
          : mark === "unclear" ? <path d="M9.3 9.6a2.8 2.8 0 1 1 3.9 2.6c-.8.4-1.2.9-1.2 1.8M12 17.3v.1" />
            : <path d="M12 5.6l1.7 4.1 4.4.4-3.4 2.9 1 4.3L12 15l-3.7 2.3 1-4.3L5.9 10.1l4.4-.4z" />}
    </svg>
  );
}

/** The coach's words. Backticks are math, [n] is a page citation. */
function Words({ text }: { text: string }) {
  return text.split(/\n+/).filter(Boolean).map((line, index) => (
    <p key={index}>
      {line.split(/(`[^`]+`|\[\d+\])/).map((part, at) =>
        part.startsWith("`") ? <MathText source={part.slice(1, -1)} key={at} />
          : /^\[\d+\]$/.test(part) ? <sup className="richCite" key={at} aria-label={`Source ${part.slice(1, -1)}`}>{part.slice(1, -1)}</sup>
            : <Fragment key={at}>{part}</Fragment>
      )}
    </p>
  ));
}

/** A reply taller than the chat opens at the problem, not at its last words, and always shows the newest line of work. True when it did. */
export function showMathFromTop(thread: HTMLElement): boolean {
  const reply = [...thread.querySelectorAll<HTMLElement>(".answerBubble")].at(-1);
  if (!reply?.querySelector(".mathReply") || reply.offsetHeight <= thread.clientHeight) return false;
  const view = thread.getBoundingClientRect();
  const newest = [...reply.querySelectorAll(".mathLines li")].at(-1)?.getBoundingClientRect().bottom ?? 0;
  const toReply = reply.getBoundingClientRect().top - view.top;
  thread.scrollTop += Math.max(toReply - 8, newest - view.bottom + 8);
  return true;
}

/** One math reply: the problem, the work so far with the first wrong line marked, and what to do next. */
export function MathReply({ view, words, onSend, disabled, current }: {
  view: MathView;
  words: string;
  onSend: (text: string) => void;
  disabled: boolean;
  /** Only the newest reply can be answered with its buttons. */
  current: boolean;
}) {
  const place = view.practice ? "Made by Studigo" : view.source;
  const buttons = current && view.stage !== "work" && view.chips.length > 0;
  // The choices are written out in the words too, for the saved chat. While the buttons show, once is enough.
  const said = buttons && view.stage === "choose" ? words.split("\n").filter((line) => !/^[A-D]\) /.test(line)).join("\n") : words;
  return (
    <div className="mathReply" data-stage={view.stage}>
      {view.problem ? (
        <section className="mathPaper" aria-label={view.label ?? "Math problem"}>
          {view.label || place ? (
            <p className="mathPlace">{view.label ? <b>{view.label}</b> : null}{place ? <span>{place}</span> : null}</p>
          ) : null}
          <p className="mathProblem"><MathText source={view.problem} /></p>
          {view.lines.length ? (
            <ol className="mathLines" aria-label="Work so far">
              {view.lines.map((line, index) => (
                <li key={`${index}-${line.text}`} data-mark={line.mark}>
                  <Mark mark={line.mark} />
                  <span className="srOnly">{MARK_WORDS[line.mark]}</span>
                  <MathSides source={line.text} />
                  {line.note ? <small className="mathNote"><Words text={line.note} /></small> : null}
                </li>
              ))}
            </ol>
          ) : null}
        </section>
      ) : null}
      <div className="answerText mathWords"><Words text={said} /></div>
      {buttons ? (
        <div className="mathChoices">
          {view.chips.map((chip) => (
            <button key={chip.label} type="button" disabled={disabled} onClick={() => onSend(chip.send)}>
              {view.stage === "choose" ? <><b>{chip.label.slice(0, 1)}</b><span>{choicePlace(words, chip.send) ? <small>{choicePlace(words, chip.send)}</small> : null}<MathText source={chip.label.slice(3)} /></span></> : chip.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
