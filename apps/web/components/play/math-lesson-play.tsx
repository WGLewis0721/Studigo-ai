"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { MathText } from "@/components/room/math-text";
import type { MathLesson } from "@/lib/math-lesson";
import { MATH_START, mathNext, mathNow, mathTap } from "@/lib/math-lesson-run";
import { playSound } from "@/lib/play-sound";
import { PlayKey, Says } from "./kit";
import { ListenKey } from "./quiz-play";
import { PlayStudigo } from "./studigo";

/** His words, with the math in them drawn as math. */
const Words = ({ text }: { text: string }) => text.split(/(`[^`]+`)/).map((part, at) => part.startsWith("`") ? <MathText key={at} source={part.slice(1, -1)} /> : <Fragment key={at}>{part}</Fragment>);

/** His bubble here is about the math, so he reacts without a second one. */
const hush = () => undefined;

/** He works one while the student watches, then they do one like it together. */
export function MathLessonPlay({ math, busy, onDone }: { math: MathLesson; busy: boolean; onDone: () => void }) {
  const [place, setPlace] = useState(MATH_START);
  const head = useRef<HTMLHeadingElement>(null), scroll = useRef<HTMLDivElement>(null);
  const now = mathNow(math, place), watching = place.part === "watch";

  useEffect(() => { head.current?.focus(); }, [place.part]);
  useEffect(() => { scroll.current?.scrollTo({ top: scroll.current.scrollHeight }); }, [place]);

  function next() {
    const after = mathNext(math, place);
    if (!after) { onDone(); return; }
    playSound("next");
    setPlace(after);
  }

  function tap(index: number) {
    const after = mathTap(math, place, index);
    if (after === place) return;
    playSound(after.last === "right" ? "right" : "notYet");
    setPlace(after);
  }

  return (
    <div className="pLessonRead pMath" data-part={place.part}>
      <div className="pQuizHost" data-mood={place.last === "right" ? "right" : undefined}>
        <PlayStudigo key={place.part} pose={now.over ? "celebrate" : "read"} size={220} behind working={!now.over} company={!now.key} news={place.last === "right" ? "correct" : place.last === "wrong" ? "wrong" : null} onSays={hush} />
        <Says tail={false}><Words text={now.bubble} /></Says>
      </div>
      <article className="pTablet pLessonPage pMathPage">
        <div className="pLessonScroll" ref={scroll} role="region" tabIndex={0} aria-labelledby="pmHead">
          <h2 id="pmHead" className="pLessonFrom" ref={head} tabIndex={-1}>{watching ? `Like number ${math.like.number} on ${math.like.page ? `page ${math.like.page}` : "your page"}` : "Your turn"}</h2>
          <ol className="pMathLines" aria-live="polite">
            {[now.start, ...now.lines].map((line, at, all) => (
              <Fragment key={`${place.part}${at}`}>
                {watching && now.move && at === all.length - 1 && <li className="pMathMove"><Words text={now.move} /></li>}
                <li data-new={(at > 0 && at === all.length - 1) || undefined} data-old={at < all.length - (watching && at ? 2 : 1) || undefined}><MathText source={line} /></li>
              </Fragment>
            ))}
            {!watching && now.move && <li className="pMathMove"><Words text={now.move} /></li>}
            {now.check && <li className="pMathCheck"><span>Check it:</span> <MathText source={now.check} /></li>}
          </ol>
        </div>
      </article>
      <div className="pLessonKeys">
        {now.choices.length > 0 && (
          <div className="pQuizChoices pMathChoices" role="group" aria-label="Which line comes next?">
            {now.choices.map((choice, index) => (
              <button key={`${place.done}${index}`} type="button" className="pQuizChoice" data-crossed={place.crossed.includes(index) || undefined} disabled={place.crossed.includes(index)} onClick={() => tap(index)}>
                <span className="pQuizText"><MathText source={choice.line} /></span>
              </button>
            ))}
          </div>
        )}
        {now.key && <PlayKey className="pLessonGo" tone="ember" size="big" slant disabled={busy} onClick={next}>{now.key}</PlayKey>}
        <div className="pLessonHelp"><ListenKey key={`${place.part}${place.done}${place.crossed.length}`} text={`${now.move ?? ""} ${now.bubble}`.replace(/`/g, "")} /></div>
      </div>
    </div>
  );
}
