/* A module worker: works out the made-up mountain (js/runGround.js) off the main thread, so the run-complete globe
   keeps turning while it is made. Sends the numbers back; nothing is read from or sent to anywhere else. */
import { buildGround, buildMesh } from "./runGround.js";

self.onmessage = () => {
    try {
        const g = buildGround(), m = buildMesh(g);
        const out = { ok: true, H: g.H, T: g.T, V: m.V, I: m.I, TR: g.TR, OUT: g.OUT, HT: g.HT, HO: g.HO };
        self.postMessage(out, [g.H.buffer, g.T.buffer, m.V.buffer, m.I.buffer]);
    } catch (e) {
        self.postMessage({ ok: false, error: String(e && e.message || e) });
    }
};
