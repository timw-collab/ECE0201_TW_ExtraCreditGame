// export_questions.js -- generate many questions per stage with fixed seeds and
// write them as JSON lines for the independent Python checker.
require("../logic.js");
const L = globalThis.QLOGIC;
const N = +(process.argv[2] || 500);
const out = [];
for (let w = 0; w < 4; w++)
  for (let s = 0; s < 3; s++)
    for (let i = 0; i < N; i++) {
      const seed = 100000 * (w + 1) + 1000 * s + i;
      const q = L.makeQuestion(w, s, i, L.makeRng(seed));
      out.push(JSON.stringify({ seed, ...q }));
    }
require("fs").writeFileSync("questions.jsonl", out.join("\n"));
console.log("exported", out.length);
