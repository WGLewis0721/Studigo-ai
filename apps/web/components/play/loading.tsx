import "./play.css";
import { StudigoFigure } from "@/components/companion/figure";

export function PlayLoading() {
  return (
    <main className="play pWorld pWait" aria-busy="true">
      <div className="pSky" aria-hidden="true" />
      <StudigoFigure pose="center" size={150} />
      <p className="srOnly" role="status">Loading</p>
    </main>
  );
}
