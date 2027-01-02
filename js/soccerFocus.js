/* ==========================================
   Southbound — Soccer page: "tap a focus" examples (pure data)

   Four example sessions for soccer.html. Each has a drill drawn on a small pitch, an example note
   and example homework. They show what a session feels like and are not a promise or a client's words.
   A drill is a list of pieces: `mark` (cone or wall, fixed), `line` (dashed path), and `move`s
   (a circle that travels from one point to the next between two moments in 0..1).
========================================== */

export const FOCUSES = [
    { id: "touch", label: "First touch", title: "Wall passes, weak foot",
      note: "Good feet today. The left foot is catching up. Next time we add a turn.",
      homework: "Wall passes, left foot. Three times this week.",
      marks: [{ kind: "wall", x: 270, y: 40, w: 10, h: 110 }],
      lines: [[[80, 110], [266, 80]], [[266, 80], [110, 60]]],
      pieces: [
          { id: "ball", r: 6, fill: "#ffffff", at: [80, 110], moves: [[[80, 110], [264, 80], 0, 0.4], [[264, 80], [112, 60], 0.4, 0.85]] },
          { id: "player", r: 12, fill: "#D2AD62", at: [66, 110], moves: [[[66, 110], [96, 60], 0.3, 0.75]] },
      ] },
    { id: "finish", label: "Finishing", title: "Lay-off and shoot",
      note: "Hit the target more often once you looked up first. Keep that.",
      homework: "Ten shots with each foot at a marked corner.",
      marks: [{ kind: "wall", x: 296, y: 50, w: 6, h: 90 }],
      lines: [[[60, 140], [190, 120]], [[190, 120], [298, 64]]],
      pieces: [
          { id: "ball", r: 6, fill: "#ffffff", at: [60, 140], moves: [[[60, 140], [190, 120], 0, 0.45], [[190, 120], [298, 64], 0.55, 0.8]] },
          { id: "server", r: 12, fill: "#8FC3EE", at: [48, 140], moves: [] },
          { id: "player", r: 12, fill: "#D2AD62", at: [110, 60], moves: [[[110, 60], [178, 114], 0.05, 0.45]] },
      ] },
    { id: "speed", label: "Speed", title: "Cone to cone, then go",
      note: "The first three steps were quicker by the end. Rest fully between runs.",
      homework: "Six short sprints with full rest. Twice this week.",
      marks: [{ kind: "cone", x: 90, y: 140 }, { kind: "cone", x: 150, y: 60 }, { kind: "cone", x: 290, y: 60 }],
      lines: [[[40, 90], [90, 130]], [[90, 130], [150, 50]], [[150, 50], [290, 50]]],
      pieces: [
          { id: "player", r: 12, fill: "#8FD0B2", at: [40, 90], moves: [[[40, 90], [90, 130], 0, 0.3], [[90, 130], [150, 50], 0.32, 0.62], [[150, 50], [290, 50], 0.64, 0.9]] },
      ] },
    { id: "decide", label: "Decisions", title: "Two against one",
      note: "You waited for the defender to commit. That is the whole idea.",
      homework: "Watch ten minutes of a match. Count how often the passer waits.",
      marks: [],
      lines: [[[60, 130], [150, 110]], [[150, 110], [250, 50]]],
      pieces: [
          { id: "ball", r: 6, fill: "#ffffff", at: [62, 130], moves: [[[62, 130], [152, 110], 0, 0.45], [[152, 110], [250, 50], 0.5, 0.8]] },
          { id: "player", r: 12, fill: "#D2AD62", at: [48, 132], moves: [[[48, 132], [138, 114], 0, 0.45]] },
          { id: "mate", r: 12, fill: "#D2AD62", at: [110, 40], moves: [[[110, 40], [238, 48], 0.1, 0.8]] },
          { id: "defender", r: 12, fill: "#C7D6E4", at: [220, 90], moves: [[[220, 90], [172, 106], 0.15, 0.5]] },
      ] },
];

const clamp = (v) => Math.min(1, Math.max(0, v));
/* Where a piece is at moment t (0..1): the end of every move already finished, partway along the one under way. */
export function pieceAt(piece, t) {
    let pos = piece.at;
    for (const [a, b, s, e] of piece.moves) {
        if (t <= s) break;
        const k = clamp((t - s) / (e - s)), q = k * k * (3 - 2 * k);
        pos = [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q];
    }
    return pos;
}
export const focusById = (id) => FOCUSES.find((f) => f.id === id) || FOCUSES[0];
