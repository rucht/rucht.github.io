// Copies the site's quiz logic (js/quiz-core.js + question banks) into functions/quiz/ as ES modules,
// so the nightly results use exactly the same questions and scoring as the website.
// Runs automatically before every functions deploy (see firebase.json "predeploy").
const fs = require("fs"), path = require("path");
const src = path.join(__dirname, "..", "js"), out = path.join(__dirname, "quiz");
fs.mkdirSync(out, { recursive: true });
for (const f of ["quiz-core.js", "quiz-data.js", "quiz-data-v1.js"]) {
  const code = fs.readFileSync(path.join(src, f), "utf8")
    .replace(/from "\.\/([\w-]+)\.js(\?v=\d+)?"/g, 'from "./$1.mjs"');
  fs.writeFileSync(path.join(out, f.replace(/\.js$/, ".mjs")), "// AUTO-COPIED from js/" + f + " by sync-quiz.cjs; edit the original.\n" + code);
}
console.log("quiz logic synced to functions/quiz/");
