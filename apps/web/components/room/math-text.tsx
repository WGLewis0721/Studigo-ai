import { Fragment } from "react";
import { mathPieces, spokenMath } from "@/lib/math-view";
import "./math-text.css";

/** Letters are slanted so `x` never looks like a times sign. */
function Run({ text }: { text: string }) {
  return text.split(/([a-z])/i).map((part, index) => (index % 2 ? <i key={index}>{part}</i> : <Fragment key={index}>{part}</Fragment>));
}

function Pieces({ source }: { source: string }) {
  return mathPieces(source).map((piece, index) =>
    piece.kind === "fraction" ? (
      <span className="mathFrac" key={index}><span><Run text={piece.top} /></span><span><Run text={piece.bottom} /></span></span>
    ) : (
      <Run text={piece.text} key={index} />
    )
  );
}

/** Math drawn as math, and read aloud in words. */
export function MathText({ source, className = "" }: { source: string; className?: string }) {
  return <span className={`mathText ${className}`.trim()} role="img" aria-label={spokenMath(source)}><Pieces source={source} /></span>;
}

/** The two sides as grid cells, so a stack of lines lines up on the equals sign. */
export function MathSides({ source }: { source: string }) {
  const at = source.indexOf("=");
  if (at < 0) return <span className="mathText mathWhole" role="img" aria-label={spokenMath(source)}><Pieces source={source} /></span>;
  return (
    <>
      <span className="srOnly">{spokenMath(source)}</span>
      <span className="mathText mathLeft" aria-hidden="true"><Pieces source={source.slice(0, at).trim()} /></span>
      <span className="mathText mathEquals" aria-hidden="true">=</span>
      <span className="mathText mathRight" aria-hidden="true"><Pieces source={source.slice(at + 1).trim()} /></span>
    </>
  );
}
