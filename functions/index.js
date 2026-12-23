// Fortunately – push notifications.
//  • notifyOnActivity: a friend added a photo, film or calendar event → everyone else
//  • notifyOnComment: a comment on a photo or film → its owner + earlier commenters
//  • announce: a text pushed to /broadcast from the Firebase CLI (site users can't write there) → everyone
//  • quizDaily (00:00 Turkey time): new questions, yesterday's results, the leader, today's bonus question → everyone
//  • quizReminder (19:00 Turkey time): today's questions not answered yet → only those people
// Safety limits: at most DAILY_CAP notifications per day, photo bursts merged into one,
// at most 2 copies of a function at once.
const { onValueCreated } = require("firebase-functions/v2/database");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { setGlobalOptions } = require("firebase-functions/v2");
const logger = require("firebase-functions/logger");
const { initializeApp } = require("firebase-admin/app");
const { getDatabase } = require("firebase-admin/database");
const { getMessaging } = require("firebase-admin/messaging");
const L = require("./lib");

initializeApp();
setGlobalOptions({ region: "europe-west1", maxInstances: 2, memory: "256MiB", timeoutSeconds: 60 });
const DB_INSTANCE = "unfortunately-8bbc7-default-rtdb";
const TZ = "Europe/Istanbul";
const root = () => getDatabase().ref();
const loadQuiz = () => import("./quiz/quiz-core.mjs");   // same quiz rules as the website; answers are in the database

// Count against the shared daily cap; false when the cap is reached.
async function takeQuota(n = 1) {
  const r = await root().child(`notify_meta/${L.trDay(Date.now())}`)
    .transaction(c => ((c || 0) + n > L.DAILY_CAP ? undefined : (c || 0) + n));
  if (!r.committed) logger.warn("daily notification cap reached");
  return r.committed;
}

// Send multicast messages and remove tokens of devices that are gone.
async function deliver(sends, label) {
  sends = sends.filter(s => s && s.message && s.targets.length);
  if (!sends.length) { logger.info(`${label}: no devices to notify`); return; }
  const dead = {};
  let ok = 0, failed = 0;
  for (const s of sends) {
    const res = await getMessaging().sendEachForMulticast(s.message);
    ok += res.successCount; failed += res.failureCount;
    res.responses.forEach((r, i) => {
      if (r.success) return;
      const code = (r.error && r.error.code) || "";
      if (/registration-token-not-registered|invalid-registration-token|invalid-argument/.test(code)) {
        dead[`push_tokens/${s.targets[i].name}/${s.targets[i].key}`] = null;
      } else logger.warn(`${label}: send failed`, { code, name: s.targets[i].name });
    });
  }
  if (Object.keys(dead).length) await root().update(dead);
  logger.info(`${label}: sent`, { ok, failed, removed: Object.keys(dead).length });
}

exports.notifyOnActivity = onValueCreated({ ref: "/activity/{id}", instance: DB_INSTANCE }, async event => {
  const a = event.data.val(), id = event.params.id, now = Date.now();
  if (!a || !Object.prototype.hasOwnProperty.call(L.PANEL, a.type)) return;
  if (typeof a.t === "number" && now - a.t > 15 * 60e3) return;          // stale retry: don't notify late
  if (a.type === "test") await root().child(`activity/${id}`).remove();  // tests don't stay in the feed
  if (!(await takeQuota())) return;

  const [tokSnap, recentSnap] = await Promise.all([
    root().child("push_tokens").get(),
    a.type === "food" || a.type === "drink"
      ? root().child("activity").orderByChild("t").startAt(now - L.GROUP_MIN * 60e3).get()
      : Promise.resolve(null),
  ]);
  await deliver([L.buildSend(a, id, tokSnap.val(), recentSnap ? recentSnap.val() : null)], `activity ${a.type}`);

  // Housekeeping: drop activity older than KEEP_DAYS.
  const old = (await root().child("activity").orderByChild("t").endAt(now - L.KEEP_DAYS * 864e5).limitToFirst(50).get()).val();
  if (old) await root().update(Object.fromEntries(Object.keys(old).map(k => [`activity/${k}`, null])));
});

exports.notifyOnComment = onValueCreated({ ref: "/comments/{photo}/{cid}", instance: DB_INSTANCE }, async event => {
  const c = event.data.val(), { photo, cid } = event.params;
  if (!c || (typeof c.t === "number" && Date.now() - c.t > 15 * 60e3)) return;
  const [food, drink, film, song, thread, tokSnap] = await Promise.all([
    root().child(`foods/${photo}/uploader`).get(),
    root().child(`drinks/${photo}/uploader`).get(),
    root().child(`films/${photo}`).get(),
    root().child(`song_days/${photo}`).get(),
    root().child(`comments/${photo}`).get(),
    root().child("push_tokens").get(),
  ]);
  const f = film.val(), sg = song.val();
  const target = food.exists() ? { type: "food", uploader: food.val() } : drink.exists() ? { type: "drink", uploader: drink.val() }
    : f ? { type: "film", uploader: f.uploader, title: f.title } : sg ? { type: "song", uploader: sg.by, title: sg.title } : null;
  if (!target) return;
  const sends = L.buildCommentSends(c, cid, { id: photo, ...target }, thread.val(), tokSnap.val());
  if (!sends.length || !(await takeQuota())) return;
  await deliver(sends, "comment");
});

exports.announce = onValueCreated({ ref: "/broadcast/{id}", instance: DB_INSTANCE }, async event => {
  const v = event.data.val(), text = String((v && v.text) || "").trim().slice(0, 400);
  await event.data.ref.remove();                                          // sent once, nothing stays behind
  if (!text) return;
  const tokens = (await root().child("push_tokens").get()).val() || {};
  const targets = L.tokensOf(tokens, Object.keys(tokens));
  if (!targets.length || !(await takeQuota())) return;
  await deliver([{ targets, message: L.webpushMessage(targets, text, { tag: `announce-${event.params.id}` }) }], "announce");
});

exports.quizDaily = onSchedule({ schedule: "0 0 * * *", timeZone: TZ }, async () => {
  const quiz = await loadQuiz();
  const now = Date.now(), yesterday = quiz.trKeyFor(now - 3600e3);
  const [trivia, keys, slots, bonusAns, bonusKeys, tokSnap] = await Promise.all(
    ["trivia", "quiz_keys", "bonus_slots", "bonus_ans", "bonus_keys", "push_tokens"].map(p => root().child(p).get()));
  const tokens = tokSnap.val() || {};
  const targets = L.tokensOf(tokens, Object.keys(tokens));
  if (!targets.length || !(await takeQuota())) return;
  const ctx = { trivia: trivia.val(), keys: keys.val(), slots: slots.val(), bonusAns: bonusAns.val(), bonusKeys: bonusKeys.val() };
  const body = L.quizDailyText(ctx, yesterday, quiz);
  await deliver([{ targets, message: L.webpushMessage(targets, body, { tag: "quiz-daily", link: L.SITE + "#quiz" }) }], "quiz daily");
});

exports.quizReminder = onSchedule({ schedule: "0 19 * * *", timeZone: TZ }, async () => {
  const quiz = await loadQuiz();
  const today = quiz.trKeyFor(Date.now());
  const [trivia, tokSnap] = await Promise.all([root().child(`trivia/${today}`).get(), root().child("push_tokens").get()]);
  const tokens = tokSnap.val() || {};
  const names = L.quizPendingNames({ [today]: trivia.val() || {} }, today, Object.keys(tokens), quiz);
  const targets = L.tokensOf(tokens, names);
  if (!targets.length || !(await takeQuota())) return;
  const hours = Math.max(1, Math.round((quiz.dayEnd(today) - Date.now()) / 3600e3));
  await deliver([{ targets, message: L.webpushMessage(targets,
    `🧠 Bugünün soruları seni bekliyor! Yeni sorulara ${hours} saat kaldı.`, { tag: "quiz-reminder", link: L.SITE + "#quiz" }) }], "quiz reminder");
});
