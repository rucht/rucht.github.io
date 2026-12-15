// Fortunately – push notifications.
// When the site writes activity/<id> (a friend added a photo, film or calendar event),
// this function sends a notification to every other member's devices.
// Safety limits: at most DAILY_CAP notifications per day, bursts of photos are merged into one,
// and at most 2 copies of the function run at once.
const { onValueCreated } = require("firebase-functions/v2/database");
const { setGlobalOptions } = require("firebase-functions/v2");
const logger = require("firebase-functions/logger");
const { initializeApp } = require("firebase-admin/app");
const { getDatabase } = require("firebase-admin/database");
const { getMessaging } = require("firebase-admin/messaging");

initializeApp();
setGlobalOptions({ region: "europe-west1", maxInstances: 2, memory: "256MiB", timeoutSeconds: 60 });

const { DAILY_CAP, GROUP_MIN, KEEP_DAYS, PANEL, trDay, buildSend } = require("./lib");

exports.notifyOnActivity = onValueCreated(
  { ref: "/activity/{id}", instance: "unfortunately-8bbc7-default-rtdb" },
  async event => {
    const a = event.data.val(), id = event.params.id, root = getDatabase().ref(), now = Date.now();
    if (!a || !PANEL.hasOwnProperty(a.type)) return;
    if (typeof a.t === "number" && now - a.t > 15 * 60e3) return;          // stale retry: don't notify late

    if (a.type === "test") await root.child(`activity/${id}`).remove();   // tests don't stay in the feed

    const cap = await root.child(`notify_meta/${trDay(now)}`).transaction(c => ((c || 0) >= DAILY_CAP ? undefined : (c || 0) + 1));
    if (!cap.committed) { logger.warn("daily notification cap reached"); return; }

    const [tokSnap, recentSnap] = await Promise.all([
      root.child("push_tokens").get(),
      a.type === "food" || a.type === "drink"
        ? root.child("activity").orderByChild("t").startAt(now - GROUP_MIN * 60e3).get()
        : Promise.resolve(null),
    ]);
    const plan = buildSend(a, id, tokSnap.val(), recentSnap ? recentSnap.val() : null);
    if (!plan || !plan.message) { logger.info("no devices to notify", { type: a.type, by: a.by }); return; }

    const res = await getMessaging().sendEachForMulticast(plan.message);
    const dead = {};
    res.responses.forEach((r, i) => {
      if (r.success) return;
      const code = (r.error && r.error.code) || "";
      if (/registration-token-not-registered|invalid-registration-token|invalid-argument/.test(code)) {
        dead[`push_tokens/${plan.targets[i].name}/${plan.targets[i].key}`] = null;
      } else logger.warn("send failed", { code, name: plan.targets[i].name });
    });
    if (Object.keys(dead).length) await root.update(dead);
    logger.info("sent", { type: a.type, by: a.by, ok: res.successCount, failed: res.failureCount, removed: Object.keys(dead).length });

    // Housekeeping: drop activity older than KEEP_DAYS and old daily counters.
    const old = (await root.child("activity").orderByChild("t").endAt(now - KEEP_DAYS * 864e5).limitToFirst(50).get()).val();
    if (old) await root.update(Object.fromEntries(Object.keys(old).map(k => [`activity/${k}`, null])));
  }
);

