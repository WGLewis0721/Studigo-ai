import "./play.css";
import { PlayStudigo } from "./studigo";

export function PlayLoading() {
  return (
    <main className="play pWorld pWait" aria-busy="true">
      <div className="pSky" aria-hidden="true" />
      <PlayStudigo pose="center" size={150} />
      <p className="srOnly" role="status">Loading</p>
    </main>
  );
}
