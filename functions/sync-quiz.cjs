// Copies the site's quiz rules (js/quiz-core.js; no questions or answers in there) into functions/quiz/,
// so the nightly results are scored exactly like on the website. Runs before every functions deploy.
const fs = require("fs"), path = require("path");
const out = path.join(__dirname, "quiz");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, "quiz-core.mjs"), "// AUTO-COPIED from js/quiz-core.js by sync-quiz.cjs; edit the original.\n" +
  fs.readFileSync(path.join(__dirname, "..", "js", "quiz-core.js"), "utf8"));
console.log("quiz rules synced to functions/quiz/");
