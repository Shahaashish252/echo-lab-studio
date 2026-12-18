"""Echo Lab 3D channel manager: runs the channel day to day.

With "autopilot": true in schedule.json (set 2026-10-17, the owner handed the channel over) new videos are
scheduled straight into the postAt slots and comment replies are sent automatically; comments about money,
deals, legal issues or complaints are flagged for the owner instead. Set it to false to approve everything again.

    python -m uv run --with google-api-python-client --with google-auth-oauthlib --with requests python channel/manager.py <command>

Commands
    daily        (scheduled, every morning) make the next topic's video and upload it to YouTube as private,
                 draft replies to new comments, refresh the dashboard, then notify you
    review       (you) approve / publish now / reject new videos, and send / edit / skip reply drafts
    post-due     (scheduled, every 30 min) publish approved videos whose time has come: YouTube public + Instagram Reel
    comments     fetch new YouTube + Instagram comments and draft replies
    dashboard    refresh channel/dashboard.html (YouTube + Instagram numbers) and open it
    topics       show the topic queue
    usage        (laptop, every 30 min + when the dashboard shortcut opens) read the real Claude usage with this PC's
                 login and put it on the online dashboard (the cloud's video token may not read usage: 403)

Files: topics.json (queue), schedule.json (times), uploads.json (videos and their status),
manager.json (comment drafts, seen comments), analytics/history.json (daily totals), logs/.
"""
import json
import re
import os
import shutil
import subprocess
import sys
import tempfile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import requests

if sys.stdout:  # None when imported by the windowless dashboard server (pythonw)
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
sys.path.insert(0, str(Path(__file__).resolve().parent))
import instagram  # noqa: E402
import youtube  # noqa: E402

HERE = youtube.HERE
ROOT = youtube.ROOT
APP = ROOT / "app"
UPLOADS = HERE / "uploads.json"
TOPICS = HERE / "topics.json"
SCHEDULE = HERE / "schedule.json"
STATE = HERE / "manager.json"
HISTORY = HERE / "analytics" / "history.json"
DASHBOARD = HERE / "dashboard.html"


def read(p: Path, default):
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else default


def write(p: Path, data):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")


def toast(title: str, text: str):
    """Windows notification, so the scheduled jobs can tell you something is waiting (just printed in the cloud)."""
    if os.name != "nt":
        print(f"[notify] {title}: {text}")
        return
    ps = (
        "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null;"
        "$t = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02);"
        "$x = $t.GetElementsByTagName('text');"
        f"$x.Item(0).AppendChild($t.CreateTextNode({json.dumps(title)})) > $null;"
        f"$x.Item(1).AppendChild($t.CreateTextNode({json.dumps(text)})) > $null;"
        "[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier("
        "'{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe').Show([Windows.UI.Notifications.ToastNotification]::new($t))"
    )
    subprocess.run(["powershell", "-NoProfile", "-Command", ps], capture_output=True)
    print(f"[notify] {title}: {text}")


def ai(prompt: str, model: str = "haiku") -> str:
    """One answer from Claude Code (your subscription). Small jobs (comment replies, topics, cover text) use Haiku,
    the cheapest model; pass model="sonnet" for work where quality matters more."""
    cli = shutil.which("claude")
    if not cli:
        raise RuntimeError("claude CLI not found")
    env = {k: v for k, v in os.environ.items() if not k.startswith("ANTHROPIC_") and not k.startswith("CLAUDE_CODE_USE_")}
    r = subprocess.run([cli, "-p", "--model", model, "--output-format", "text", "--tools", "", "--safe-mode"], input=prompt, text=True,
                       encoding="utf-8", capture_output=True, cwd=tempfile.gettempdir(), env=env, timeout=300)
    if r.returncode:
        raise RuntimeError(f"claude failed: {(r.stderr or r.stdout)[:300]}")
    return r.stdout


def ai_json(prompt: str, model: str = "haiku"):
    out = ai(prompt, model)
    a, b = min((i for i in (out.find("{"), out.find("[")) if i >= 0), default=-1), max(out.rfind("}"), out.rfind("]"))
    return json.loads(out[a:b + 1])


def schedule() -> dict:
    return read(SCHEDULE, {"makeAt": "09:00", "postAt": "18:00", "niche": "how everyday tech works"})


# ---- topics -------------------------------------------------------------------------------------

# the 3D modules the studio format can film (app/src/scenes/auto/studio.ts MODULE_KINDS) and what each one GENUINELY
# explains - a topic only gets a module when the device in it really works on that module's principle
STUDIO_MODULES = {
    "ir": "FC-51 IR obstacle sensor: an IR LED and a photodiode notice a NEARBY object by reflected infrared "
          "(robots avoiding walls, automatic taps and sanitizer dispensers, smart dustbins, object counters, line followers)",
    "ldr": "LDR light sensor module: a photoresistor whose resistance falls in light (automatic street lights, night lamps, "
           "solar garden lights, auto-brightness)",
    "flame": "flame sensor module: a black IR receiver that sees the infrared of a flame (fire alarms, candle detectors, gas-stove flame checks)",
    "sound": "KY-038 sound sensor: an electret MICROPHONE that hears loud sounds (clap switches, noise alarms, sound-activated lights)",
    "gas": "MQ-2 gas/smoke sensor: a heated tin-oxide element that smells LPG, methane and smoke (kitchen gas-leak alarms, smoke detectors)",
    "soil": "soil-moisture sensor: a fork probe whose resistance falls in wet soil (automatic plant watering, garden moisture checks)",
    "ultrasonic": "HC-SR04 ultrasonic sensor: 40 kHz sound pings and echoes measure distance (car parking sensors, water-tank level, robot distance)",
    "pir": "HC-SR501 PIR motion sensor: feels the infrared HEAT of a moving person (automatic room/stair lights, intruder alarms, motion cameras)",
    "dht": "DHT11 temperature and humidity sensor (room thermometers, weather stations, automatic fans and humidifiers)",
}


def studio_modules() -> dict:
    """The modules the 3D stage can film right now. teardown3 has 100 (teardown/modules.json); studio has STUDIO_MODULES."""
    if schedule().get("format") == "teardown3":
        mods = read(ROOT / "teardown" / "modules.json", {})
        if mods:
            return {k: f"{v[0]}: {v[1]}" for k, v in mods.items()}
    return STUDIO_MODULES


def classify_topics(queue: list) -> None:
    """Asks Haiku once per topic which module (if any) really explains it, and saves the answer on the topic.
    A keyword match put a self-balancing (gyro) robot and an infrared thermometer on the IR obstacle sensor."""
    todo = [q for q in queue if "module" not in q]
    if not todo:
        return
    mods = studio_modules()
    try:
        out = ai_json(
            "For each topic, pick the hobby sensor module whose working principle the topic's device REALLY uses, or "
            '"none". Be strict: a gyro robot is none, an infrared (non-contact) thermometer is none (thermopile), a '
            "Bluetooth car is none, a speaker is none (it is not a microphone); only pick a module if a correct video "
            "about the topic would explain THAT module.\nModules:\n"
            + "\n".join(f"- {k}: {v}" for k, v in mods.items())
            + f"\nTopics: {json.dumps([q['topic'] for q in todo], ensure_ascii=False)}\n"
            'Reply with ONLY a JSON array of {"topic": "...", "module": "<one of the module ids, or none>"}, same order.'
        )
        got = {str(o.get("topic", "")): str(o.get("module", "none")) for o in out if isinstance(o, dict)}
    except Exception as e:  # noqa: BLE001
        print(f"topic check failed ({e}); trying again next time")
        return
    for q in todo:
        m = got.get(q["topic"], "none")
        q["module"] = m if m in mods else ""


def recent_modules(n: int = 2) -> list:
    """The modules of the last n studio videos (so the next one films a different sensor)."""
    jobs = sorted((read(j, None) or {} for j in JOBS.glob("*.json")), key=lambda j: j.get("started", ""), reverse=True)
    return [j["module"] for j in jobs if j.get("module") and j.get("status") != "failed"][:n]


def studio_module(topic: dict) -> str | None:
    """Which 3D module a topic is explained with (checked by classify_topics), or None."""
    m = topic.get("module")
    return m if m in studio_modules() else None


def _words(text: str) -> set:
    stop = {"the", "a", "an", "how", "and", "or", "of", "to", "in", "on", "with", "your", "you", "sensor", "works", "work", "kaise", "ka", "ki", "ke", "hai"}
    return {w for w in re.findall(r"[a-z0-9]+", text.lower()) if w not in stop and len(w) > 2}


def too_similar(topic: str, others: list) -> bool:
    """A topic that mostly repeats one already made (or queued earlier) - viewers and YouTube see the same video again."""
    a = _words(topic)
    return any(a and len(a & _words(o)) / max(1, min(len(a), len(_words(o)))) >= 0.5 for o in others)


def recent_ideas(days: int = 60) -> list:
    """What we posted in the last `days` days: topics from uploads plus the Instagram titles (the same idea in other words)."""
    cut = (datetime.now() - timedelta(days=days)).strftime("%Y-%m-%d")
    out = [u.get("topic", "") for u in uploads() if (u.get("date") or "") >= cut and u.get("status") in ("published", "approved")]
    ig = (read(HERE / "analytics" / "latest.json", {}) or {}).get("instagram", {}) or {}
    out += [p.get("title", "")[:80] for p in ig.get("posts", []) if str(p.get("published", ""))[:10] >= cut]
    return [o for o in out if o]


def drop_repeats(cands: list) -> list:
    """Keep only candidates that are not the same device or the same idea/angle as something from the last 60 days.
    (2026-12-18 analysis: parking x3, UV x2, breathalyzer x2, clap switch x3 all fell to ~120-340 views.)"""
    todo = [q for q in cands if "fresh60" not in q]
    if todo:
        past = recent_ideas(60)
        try:
            verdict = ai_json(
                "We post short sensor explainers. Videos from the last 60 days:\n" + json.dumps(past, ensure_ascii=False) +
                "\n\nCandidates:\n" + json.dumps([q["topic"] for q in todo], ensure_ascii=False) +
                "\n\nA candidate is a REPEAT if it shows the same everyday device or product (e.g. car parking sensor, sunburn/UV, "
                "breathalyzer, clap switch) or the same surprising fact as any past video, even in other words. "
                'Reply with ONLY a JSON array of booleans, one per candidate, true = repeat.')
            for q, rep_ in zip(todo, verdict):
                q["fresh60"] = not bool(rep_)
        except Exception as e:  # noqa: BLE001
            print(f"  repeat check unavailable ({e}); using the word check only")
            for q in todo:
                q["fresh60"] = not too_similar(q["topic"], past)
    return [q for q in cands if q.get("fresh60")]


OWNED = r"phone|mobile|smartwatch|watch|earphone|earbud|headphone|controller|joystick|game|remote|tv|laptop|mouse|keyboard|charger|power ?bank|" \
        r"fridge|microwave|kitchen|mixer|induction|geyser|fan|ac\b|cooler|bike|scooter|car\b|helmet|toy|drone|robot|camera|speaker|torch|lock|door ?bell|" \
        r"fitness|step|heart|thermometer|scale|weighing|bulb|light|switch|calculator|card|pen|knob|volume"
ABSTRACT = r"humidity|thermistor|encoder|lighter|tank|parking|industrial|factory|soil|pressure transducer|ky-|fc-|mq-|module code"


def next_topic() -> dict:
    t = read(TOPICS, {"queue": [], "done": []})
    # drop queued topics that repeat something already made or queued before them
    seen, kept = list(t["done"]), []
    for q in t["queue"]:
        if not too_similar(q["topic"], seen):
            kept.append(q)
            seen.append(q["topic"])
    if len(kept) != len(t["queue"]):
        t["queue"] = kept
        write(TOPICS, t)
    studio = schedule().get("format") in ("studio", "teardown3")

    def pick():
        """studio: a topic with a module, a different sensor from the last two videos when possible"""
        classify_topics(t["queue"])
        write(TOPICS, t)
        fits = drop_repeats([q for q in t["queue"] if studio_module(q)])
        t["queue"] = [q for q in t["queue"] if q.get("fresh60", True)]   # repeats leave the queue for good
        recent = recent_modules(14 if schedule().get("format") == "teardown3" else 2)   # teardown3: no sensor twice in 2 weeks
        fresh = [q for q in fits if q["module"] not in recent]
        # the analysis (2026-11-04): robot / Arduino-project topics win, public-place gadgets (lift, mall, tap) lose
        def appeal(q):   # 2026-12-18: objects people own (joystick 1,208 views, gyro 1,197, compass 933) win; abstract parts lose
            x = q["topic"].lower()
            return (-2 if re.search(OWNED, x) else 0) + (-1 if re.search(r"robot|arduino|project|build|banao|diy", x) else 0) \
                + (2 if re.search(ABSTRACT, x) else 0) + (1 if re.search(r"lift|elevator|mall|tap|street|public", x) else 0)
        fresh.sort(key=appeal)
        fits.sort(key=appeal)
        return (fresh or fits or [None])[0], len(fresh)

    if studio:
        got, fresh = pick()
        if got and fresh:
            return got
    if len(t["queue"]) < 3 or studio:
        # top up the queue with fresh ideas that fit the channel and haven't been done,
        # steered by what has actually performed (saved by the dashboard)
        perf = read(HERE / "analytics" / "videos.json", [])
        igp = ((read(HERE / "analytics" / "latest.json", {}) or {}).get("instagram", {}) or {}).get("posts", [])
        perf_txt = ""
        if igp:   # Instagram is where the audience is (10-30x YouTube): steer by it
            perf_txt += ("Our Instagram Reels, best first (title / views / saves / shares): "
                         + json.dumps([[p.get("title", "")[:60], p.get("views", 0), p.get("saved", 0), p.get("shares", 0)]
                                       for p in sorted(igp, key=lambda p: -(p.get("views") or 0))[:25]], ensure_ascii=False) + "\n")
        if perf:
            ranked = sorted(perf, key=lambda v: v.get("views", 0), reverse=True)
            perf_txt = ("Our videos so far, best first (title / views / likes / comments): "
                        + json.dumps([[v["title"], v.get("views", 0), v.get("likes", 0), v.get("comments", 0)] for v in ranked[:25]], ensure_ascii=False)
                        + "\nThink like a top Shorts creator: lean into the subjects and hook styles of the winners, drop what flopped, "
                          "and mix in a few broader everyday-tech topics with big search demand to reach new viewers.\n")
        mods = studio_modules()
        many = len(mods) > 20
        recent = recent_modules(14 if many else 2)
        ideas = ai_json(
            f"Suggest 10 new topics for 25-35 second vertical explainer videos on a channel where {schedule()['niche']}. "
            + ("The videos are narrated in Hindi for viewers in India: favour gadgets, appliances and electronics Indian students "
               "and makers use and search for. Write the topic and hook in simple English.\n" if video_language() == "hi"
               else "The videos are in English for a global audience.\n") +
            f"{perf_txt}"
            + ("Each topic must be an everyday device or project that REALLY works with one of these hobby modules"
               + (", and EVERY topic must use a DIFFERENT module, spread across categories (distance, light, sound, temperature, gas, "
                  "water, motion, touch/force, electrical, health, identity/position)" if many else
                  ", and the topics must be SPREAD EVENLY over all of them (at least 2 per module")
               + (f"; do NOT use these recently used modules: {recent}" if recent else "") + ("" if many else ")") + ":\n"
               + "\n".join(f"- {k}: {v}" for k, v in mods.items()) + "\n" if studio else "") +
            "THE OBJECT RULE (most important): every topic is about an EVERYDAY OBJECT the viewer owns or touches daily - phone, "
            "smartwatch, earphones, game controller, TV remote, laptop, charger, kitchen appliance, fan, geyser, bike, car, helmet, toy, "
            "door lock, bulb - with the sensor/module hidden inside it. Title it by the object, not the part code (no 'KY-038', 'FC-51', "
            "'encoder', 'thermistor'). The hook is a myth-flip about the object with a visible surprise you could film in one second "
            "(e.g. 'Joystick mein camera nahi, sirf 2 resistor!', 'Magnet paas laao, compass pagal!').\n"
            f"Already done or queued (don't repeat): {json.dumps(t['done'] + [q['topic'] for q in t['queue']])}\n"
            f"Posted in the last 60 days (do not repeat the same device OR the same surprising fact): {json.dumps(recent_ideas(60), ensure_ascii=False)}\n"
            'Every topic must be clearly DIFFERENT from all of those (not the same device in other words). Prefer everyday '
            '"why does this happen?" mysteries people search for (our best: PIR motion sensor 534 views, street light 355).\n'
            'Reply with ONLY a JSON array of {"topic": "short topic", "hook": "the first line on screen, max 12 words, '
            'a curiosity hook"' + (', "module": "<module id>"' if studio else "") + '}. Concrete, visual, popular search topics.'
        )
        for i in ideas:
            if not i.get("topic") or too_similar(str(i["topic"]), t["done"] + [q["topic"] for q in t["queue"]]):
                continue
            q = {"topic": str(i["topic"])[:80], "hook": str(i.get("hook", ""))[:120]}
            if studio and i.get("module") in mods:
                q["module"] = i["module"]
            t["queue"].append(q)
        write(TOPICS, t)
    if studio:
        got, _ = pick()
        if got:
            return got
    return t["queue"][0]


def finish_topic(topic: str):
    t = read(TOPICS, {"queue": [], "done": []})
    t["queue"] = [q for q in t["queue"] if q["topic"] != topic]
    t["done"].append(topic)
    write(TOPICS, t)


def cmd_topics():
    t = read(TOPICS, {"queue": [], "done": []})
    for i, q in enumerate(t["queue"], 1):
        print(f"{i:3d}. {q['topic']}  ({q['hook']})")
    print(f"\n{len(t['done'])} done")


# ---- videos -------------------------------------------------------------------------------------

def uploads() -> list:
    return read(UPLOADS, [])


def meta(entry: dict) -> dict:
    return json.loads(youtube.rel(entry["meta"]).read_text(encoding="utf-8"))


def post_times() -> list:
    """schedule.json postAt: one "HH:MM" or a list of them (one video per time per day)."""
    at = schedule()["postAt"]
    return sorted(at if isinstance(at, list) else [at])


def next_slot(taken: list) -> str:
    """The earliest upcoming post time that no other approved video has."""
    soon = datetime.now() + timedelta(minutes=10)
    day = datetime.now().replace(second=0, microsecond=0)
    for d in range(60):
        for hm in post_times():
            hh, mm = map(int, hm.split(":"))
            slot = (day + timedelta(days=d)).replace(hour=hh, minute=mm)
            if slot > soon and slot.isoformat(timespec="minutes") not in taken:
                return slot.isoformat(timespec="minutes")
    raise RuntimeError("no free post slot in the next 60 days")


def followers() -> int:
    """The bigger of YouTube subscribers and Instagram followers, from the latest dashboard refresh."""
    hist = read(HISTORY, [])
    last = hist[-1] if hist else {}
    return max(last.get("ytSubs") or 0, last.get("igFollowers") or 0)


def video_language() -> str:
    """schedule.json language: "hi", "en", or "auto" = Hindi until switchToEnglishAt followers (owner's plan, 2026-10-17)."""
    s = schedule()
    lang = s.get("language", "en")
    if lang == "auto":
        lang = "en" if followers() >= int(s.get("switchToEnglishAt", 10000)) else "hi"
    return lang


def taken_slots() -> list:
    return [u.get("postAt") for u in uploads() if u.get("status") == "approved"]


JOBS = HERE / "jobs"


def save_job(job: dict):
    write(JOBS / f"{job['id']}.json", job)


def push_progress(job: dict):
    """Show a cloud job's progress on the online dashboard. Uploads only channel/jobs/<id>.json + .log through the
    GitHub contents API (no git: the video maker has files open/modified, and git syncing mid-render once reverted
    them), then rebuilds the dashboard. Never fails the job."""
    repo, tok = os.environ.get("GITHUB_REPOSITORY"), os.environ.get("GH_TOKEN")
    if not (repo and tok):
        return
    import base64
    h = {"Authorization": f"Bearer {tok}", "Accept": "application/vnd.github+json"}
    try:
        for ext in (".json", ".log"):
            rel_path = f"channel/jobs/{job['id']}{ext}"
            f = JOBS / f"{job['id']}{ext}"
            if not f.exists():
                continue
            api = f"https://api.github.com/repos/{repo}/contents/{rel_path}"
            cur = requests.get(api, headers=h, params={"ref": "main"}, timeout=30)
            body = {"message": f"making: {job['stages'][-1]['name'][:40] if job['stages'] else 'start'}",
                    "content": base64.b64encode(f.read_bytes()[-200000:]).decode(), "branch": "main",
                    "committer": {"name": "echo-lab-bot", "email": "echo-lab-bot@users.noreply.github.com"}}
            if cur.ok:
                body["sha"] = cur.json()["sha"]
            requests.put(api, headers=h, json=body, timeout=60)
        subprocess.run(["gh", "workflow", "run", "pages.yml"], cwd=ROOT, capture_output=True, timeout=60)
    except Exception as e:  # noqa: BLE001
        print(f"(progress not shown online: {e})")


def run_tracked(cmd: list, job: dict) -> int:
    """Runs the video maker, mirroring its output to jobs/<id>.log and its "== step" lines to the job's stages,
    so the web dashboard can show the making live."""
    JOBS.mkdir(parents=True, exist_ok=True)
    log = open(JOBS / f"{job['id']}.log", "a", encoding="utf-8")
    p = subprocess.Popen(cmd, cwd=APP, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    for line in p.stdout:
        print(line, end="")
        log.write(line)
        log.flush()
        if line.startswith("== "):
            now = datetime.now().isoformat(timespec="seconds")
            job["stages"].append({"name": line[3:].strip(), "at": now})
            save_job(job)
            if os.environ.get("GITHUB_ACTIONS"):
                push_progress(job)
    log.close()
    return p.wait()


def make_video(topic: dict | None = None) -> dict | None:
    topic = topic or next_topic()
    before = len(uploads())
    prompt = f"{topic['topic']}" + (f' (open with this hook: "{topic["hook"]}")' if topic.get("hook") else "")
    lang = video_language()
    print(f"making ({lang}): {prompt}")
    job = {"id": datetime.now().strftime("%Y%m%d-%H%M%S"), "topic": topic["topic"], "hook": topic.get("hook", ""), "lang": lang,
           "started": datetime.now().isoformat(timespec="seconds"), "status": "running", "stages": []}
    save_job(job)
    fmt = schedule().get("format", "story")
    if fmt in ("studio", "teardown3") and "module" not in topic:
        classify_topics([topic])  # a topic typed in by hand: check which module (if any) really explains it
    if fmt == "teardown3":
        # three styles in one Short (owner's choice 2026-11-09): 3D exploded teardown -> blueprint -> isometric infographic
        # (teardown/make.py; Claude writes one JSON spec, a curated spec can be given per topic; renders in parallel cloud parts)
        job["format"] = "teardown3"
        job["module"] = studio_module(topic) or "generic"
        cmd = [sys.executable, "-u", str(ROOT / "teardown" / "make.py"), prompt, "--kind", job["module"], "--upload", "--lang", lang]
        if topic.get("spec"):
            cmd += ["--spec", str(ROOT / topic["spec"])]
        code = run_tracked(cmd, job)
    elif fmt == "story":
        # animated story like the PIR short (owner's choice 2026-10-21): hand-made animation library, Claude writes
        # only a JSON plan (app/src/scenes/auto/story-lib.js + auto.ts --story)
        job["format"] = "story"
        code = run_tracked(["bun", "scripts/auto.ts", prompt, "--upload", "--story", "--lang", lang], job)
    elif fmt == "studio" and studio_module(topic):
        # premium 3D product explainer (owner's reference reel, approved 2026-10-24): app/src/scenes/auto/studio.ts
        # films a photoreal module from Claude's shot list (auto.ts --studio); ends on a "follow" line
        job["format"] = "studio"
        job["module"] = studio_module(topic)
        code = run_tracked(["bun", "scripts/auto.ts", prompt, "--upload", "--studio", "--module", job["module"], "--lang", lang], job)
    elif fmt == "studio":
        # no 3D module fits this topic: the animated story format instead
        job["format"] = "story"
        code = run_tracked(["bun", "scripts/auto.ts", prompt, "--upload", "--story", "--lang", lang], job)
    elif fmt == "cinematic":
        # the viral-reference style: photoreal shots + word captions (channel/cinematic.py), far less Claude than "sim"
        job["format"] = "cinematic"
        code = run_tracked([sys.executable, "-u", str(HERE / "cinematic.py"), prompt, "--upload", "--lang", lang], job)
    else:
        code = run_tracked(["bun", "scripts/auto.ts", prompt, "--upload", "--lang", lang], job)
    ups = uploads()
    job["finished"] = datetime.now().isoformat(timespec="seconds")
    if code or len(ups) <= before:
        job["status"] = "failed"
        save_job(job)
        toast("Echo Lab: video failed", f"Couldn't make \"{topic['topic']}\". See the dashboard.")
        return None
    job.update({"status": "done", "uploadId": ups[-1]["id"]})
    save_job(job)
    store_video(ups[-1])
    ups[-1].update({"status": "pending", "topic": topic["topic"], "job": job["id"]})
    sb = read(ROOT / "app" / "src" / "scenes" / "auto" / "storyboard.json", {})
    photo_real = fmt == "studio" and bool(sb.get("blenderFrames"))
    if (photo_real and schedule().get("holdPhotoReal", True)) or os.environ.get("ECHO_HOLD") == "1":
        # the first photo-real (Blender) videos wait for the owner's OK on the dashboard (preview) before posting
        ups[-1].update({"status": "held", "heldPostAt": next_slot([u.get("postAt") for u in ups if u.get("status") == "approved"])})
        print("photo-real video held for the owner's review (dashboard preview)")
    elif schedule().get("autopilot"):
        # the owner handed the channel over (2026-10-17): schedule straight into the next free slot
        ups[-1].update({"status": "approved", "postAt": next_slot([u.get("postAt") for u in ups if u.get("status") == "approved"])})
        print(f"autopilot: scheduled for {ups[-1]['postAt'].replace('T', ' ')}")
    write(UPLOADS, ups)
    finish_topic(topic["topic"])
    return ups[-1]


CLOUD = bool(os.environ.get("GITHUB_ACTIONS"))
RELEASE = "videos"  # GitHub release that holds the cloud-made video files between making and posting


def store_video(entry: dict):
    """Cloud runs forget their files: keep the finished video in the repo's 'videos' release."""
    if not CLOUD:
        return
    f = youtube.rel(meta(entry)["file"])
    if subprocess.run(["gh", "release", "view", RELEASE], capture_output=True).returncode:
        subprocess.run(["gh", "release", "create", RELEASE, "--title", "Video files", "--notes",
                        "Finished videos waiting to be posted (kept by the cloud jobs)."], check=False)
    r = subprocess.run(["gh", "release", "upload", RELEASE, str(f), "--clobber"], capture_output=True, text=True)
    print(f"stored {f.name} in release '{RELEASE}'" if r.returncode == 0 else f"store failed: {r.stderr[:200]}")


def public_video_url(entry: dict) -> str | None:
    """The video's public link in the 'videos' release (Instagram fetches it from there), if it is stored there."""
    name = youtube.rel(meta(entry)["file"]).name
    url = f"https://github.com/Shahaashish252/echo-lab-studio/releases/download/{RELEASE}/{name}"
    try:
        return url if requests.head(url, allow_redirects=True, timeout=30).status_code == 200 else None
    except Exception:  # noqa: BLE001
        return None


def ensure_video(entry: dict) -> bool:
    """Make sure the video file is on this machine, fetching it from the 'videos' release in the cloud."""
    f = youtube.rel(meta(entry)["file"])
    if f.exists():
        return True
    if CLOUD:
        f.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(["gh", "release", "download", RELEASE, "-p", f.name, "-D", str(f.parent), "--clobber"], check=False)
    return f.exists()


def add_cover(entry: dict):
    """Make the video's click-worthy cover (thumbnail.py), note it in the metadata, and set it as the YouTube thumbnail."""
    mp = youtube.rel(entry["meta"])
    m = json.loads(mp.read_text(encoding="utf-8"))
    if m.get("cover") and youtube.rel(m["cover"]).exists():
        return
    try:
        import thumbnail
        cover = thumbnail.make(entry["meta"])
        m["cover"] = str(cover)
        mp.write_text(json.dumps(m, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"cover: {cover}")
    except Exception as e:  # noqa: BLE001
        print(f"cover not made: {e}")
        return
    try:
        from googleapiclient.http import MediaFileUpload
        youtube.yt().thumbnails().set(videoId=entry["id"], media_body=MediaFileUpload(str(cover), mimetype="image/jpeg")).execute()
        print("youtube: thumbnail set")
    except Exception as e:  # noqa: BLE001
        print(f"youtube: thumbnail not set ({str(e)[:160]})")


def publish_entry(entry: dict):
    """YouTube public + Instagram Reel + Facebook Reel, each with our designed cover, recorded on the entry."""
    pub = entry.setdefault("published", {})
    if not ensure_video(entry):
        print(f"video file missing for {entry['id']}: posting YouTube only")
    add_cover(entry)
    if "youtube" not in pub:
        youtube.cmd_publish(entry["id"])
        pub["youtube"] = date.today().isoformat()
    if "instagram" not in pub and instagram.TOKEN_FILE.exists():
        try:
            pub["instagram"] = instagram.post(entry["meta"], video_url=public_video_url(entry)) or date.today().isoformat()
        except (Exception, SystemExit) as e:  # noqa: BLE001  one platform failing must not stop the others
            print(f"instagram: {e}")
    # the same video on the Instagram Story too (owner's request 2026-10-25); never blocks the other platforms
    if "instagram" in pub and "instagram_story" not in pub and instagram.TOKEN_FILE.exists():
        try:
            url = public_video_url(entry)
            if url:
                pub["instagram_story"] = instagram.post_story(url)
        except (Exception, SystemExit) as e:  # noqa: BLE001
            print(f"instagram story: {e}")
    if "facebook" not in pub and instagram.TOKEN_FILE.exists():
        try:
            import facebook
            pub["facebook"] = facebook.post(entry["meta"])
        except (Exception, SystemExit) as e:  # noqa: BLE001
            print(f"facebook: {e}")
    entry["status"] = "published"
    entry.setdefault("postedAt", datetime.now().isoformat(timespec="minutes"))  # first post time; retries keep it
    if CLOUD and all(k in pub for k in ("youtube", "instagram", "facebook")):
        # posted everywhere: YouTube keeps the original, so free the GitHub storage copy
        name = youtube.rel(meta(entry)["file"]).name
        subprocess.run(["gh", "release", "delete-asset", RELEASE, name, "-y"], capture_output=True)
        print(f"removed {name} from release storage (posted everywhere)")


def cmd_post_due(*args):
    """post-due [--wait MINUTES]: with --wait, if the next post is due within MINUTES, sleep until its time first.
    GitHub's free scheduler only wakes this job every 2-3 hours, so waiting is what makes posts go out on time."""
    if args[:1] == ("--wait",):
        import time
        limit = timedelta(minutes=int(args[1]))
        nxt = sorted(u["postAt"] for u in uploads() if u.get("status") == "approved")
        if nxt:
            at = datetime.fromisoformat(nxt[0])
            if datetime.now() < at <= datetime.now() + limit:
                print(f"next post at {nxt[0]}: waiting {round((at - datetime.now()).total_seconds() / 60)} min", flush=True)
                time.sleep(max(0.0, (at - datetime.now()).total_seconds()) + 5)
    ups = uploads()
    now = datetime.now().isoformat(timespec="minutes")
    due = sorted((u for u in ups if u.get("status") == "approved" and u.get("postAt", "9") <= now), key=lambda u: u["postAt"])
    # the PC isn't on every day: after a gap, catch up one video at a time, at least 3 hours apart, instead of dumping them all
    last = max((u.get("postedAt", "") for u in ups), default="")
    if due and last and datetime.fromisoformat(last) > datetime.now() - timedelta(hours=3):
        print(f"{len(due)} due, but the last post was at {last}; waiting so posts stay 3 h apart")
        due = []
    if not due:
        # catch-up: a platform that failed (Instagram throttling, a dropped connection) is retried for 2 days
        cutoff = (datetime.now() - timedelta(days=2)).isoformat(timespec="minutes")
        missed = [u for u in ups if u.get("status") == "published" and u.get("postedAt", "") >= cutoff
                  and not all(k in u.get("published", {}) for k in ("youtube", "instagram", "facebook"))
                  and u.get("retryAfter", "") <= now]
        for u in missed[:1]:
            have = sorted(u.get("published", {}))
            print(f"retrying missing platforms for {meta(u)['title']} (has {have})")
            publish_entry(u)
            if not all(k in u["published"] for k in ("youtube", "instagram", "facebook")):
                u["retryAfter"] = (datetime.now() + timedelta(hours=1)).isoformat(timespec="minutes")
            write(UPLOADS, ups)
    for u in due[:1]:
        m = meta(u)
        print(f"publishing {m['title']}")
        publish_entry(u)
        write(UPLOADS, ups)
        # TikTok has no free posting API: leave the caption ready and say so
        m_file = youtube.rel(m["file"])
        sys.path.insert(0, str(HERE))
        import publish
        m_file.with_suffix(".tiktok.txt").write_text(publish.tiktok_caption(m), encoding="utf-8")
        toast("Echo Lab: posted", f"\"{m['title'][:60]}\" is live on YouTube + Instagram. Run tiktok.bat to post it on TikTok.")


# ---- comments -----------------------------------------------------------------------------------

def yt_comments(state: dict) -> list:
    y = youtube.yt()
    ch = youtube.my_channel(y)
    seen = set(state.setdefault("seen", []))
    since = (datetime.now(timezone.utc) - timedelta(days=7)).strftime("%Y-%m-%dT%H:%M:%S")
    out = []
    res = y.commentThreads().list(part="snippet,replies", allThreadsRelatedToChannelId=ch["id"], maxResults=50,
                                  order="time", textFormat="plainText").execute()
    titles = {}
    for th in res.get("items", []):
        top = th["snippet"]["topLevelComment"]
        s = top["snippet"]
        replied = any(r["snippet"].get("authorChannelId", {}).get("value") == ch["id"] for r in th.get("replies", {}).get("comments", []))
        if top["id"] in seen or replied or s.get("authorChannelId", {}).get("value") == ch["id"] or s["publishedAt"] < since:
            continue
        vid = th["snippet"].get("videoId", "")
        if vid not in titles:
            items = y.videos().list(part="snippet", id=vid).execute().get("items", [])
            titles[vid] = items[0]["snippet"]["title"] if items else ""
        out.append({"key": f"yt:{top['id']}", "platform": "youtube", "id": top["id"], "video": titles[vid],
                    "author": s["authorDisplayName"], "text": s["textDisplay"]})
    return out


def ig_comments(state: dict) -> list:
    cfg = instagram.load()
    g = instagram.GRAPH_FB if cfg.get("mode") == "facebook" else instagram.GRAPH_IG
    seen = set(state.setdefault("seen", []))
    media = instagram._check(requests.get(f"{g}/{cfg['userId']}/media", params={
        "fields": "id,caption,comments_count", "limit": 20, "access_token": cfg["token"]}, timeout=30)).get("data", [])
    out = []
    for md in media:
        if not md.get("comments_count"):
            continue
        cs = instagram._check(requests.get(f"{g}/{md['id']}/comments", params={
            "fields": "id,text,username,replies{username}", "limit": 50, "access_token": cfg["token"]}, timeout=30)).get("data", [])
        for c in cs:
            replied = any(r.get("username") == cfg.get("username") for r in c.get("replies", {}).get("data", []))
            if c["id"] in seen or replied or c.get("username") == cfg.get("username"):
                continue
            out.append({"key": f"ig:{c['id']}", "platform": "instagram", "id": c["id"],
                        "video": (md.get("caption") or "").split("\n")[0][:80], "author": c.get("username", ""), "text": c.get("text", "")})
    return out


def claude_usage():
    """How much of the Claude subscription is used (5-hour window and week), saved for the dashboard.
    Uses the cloud's CLAUDE_CODE_OAUTH_TOKEN, or this PC's Claude login."""
    tok = os.environ.get("CLAUDE_CODE_OAUTH_TOKEN")
    if not tok:
        try:
            tok = json.loads((Path.home() / ".claude" / ".credentials.json").read_text())["claudeAiOauth"]["accessToken"]
        except Exception:  # noqa: BLE001
            return None
    try:
        r = requests.get("https://api.anthropic.com/api/oauth/usage", timeout=30,
                         headers={"Authorization": f"Bearer {tok}", "anthropic-beta": "oauth-2025-04-20"})
        if not r.ok:
            print(f"claude usage: {r.status_code}")
            return None
        d = r.json()
        out = {"updated": datetime.now(timezone.utc).isoformat(timespec="minutes")}
        for k in ("five_hour", "seven_day"):
            if d.get(k):
                out[k] = {"pct": d[k].get("utilization"), "resets": d[k].get("resets_at")}
        write(HERE / "analytics" / "claude_usage.json", out)
        return out
    except Exception as e:  # noqa: BLE001
        print(f"claude usage: {e}")
        return None


def fb_comments(state: dict) -> list:
    """New comments on the Page's Facebook Reels."""
    cfg = instagram.load()
    g, t = instagram.GRAPH_FB, cfg["token"]
    seen = set(state.setdefault("seen", []))
    pid = instagram._check(requests.get(f"{g}/me", params={"fields": "id", "access_token": t}, timeout=30))["id"]
    reels = instagram._check(requests.get(f"{g}/{pid}/video_reels", params={"fields": "id,description", "limit": 20, "access_token": t}, timeout=30)).get("data", [])
    out = []
    for rl in reels:
        cs = instagram._check(requests.get(f"{g}/{rl['id']}/comments", params={
            "fields": "id,message,from,comments{from}", "limit": 50, "access_token": t}, timeout=30)).get("data", [])
        for c in cs:
            mine = (c.get("from") or {}).get("id") == pid
            replied = any((r.get("from") or {}).get("id") == pid for r in (c.get("comments") or {}).get("data", []))
            if c["id"] in seen or mine or replied:
                continue
            out.append({"key": f"fb:{c['id']}", "platform": "facebook", "id": c["id"],
                        "video": (rl.get("description") or "").split("\n")[0][:80], "author": (c.get("from") or {}).get("name", ""),
                        "text": c.get("message", "")})
    return out


def cmd_comments():
    claude_usage()  # cheap; keeps the dashboard's Claude-usage bars fresh (this job runs every 5 minutes)
    state = read(STATE, {"drafts": [], "seen": []})
    new = []
    for name, fetch in (("youtube", yt_comments), ("instagram", ig_comments), ("facebook", fb_comments)):
        try:
            got = fetch(state)
            print(f"{name}: {len(got)} new comments")
            new += got
        except (Exception, SystemExit) as e:
            print(f"{name} comments skipped: {e}")
    queued = {d["key"] for d in state["drafts"]}
    new = [c for c in new if c["key"] not in queued]
    auto = bool(schedule().get("autopilot"))
    flagged = []
    if new:
        replies = ai_json(
            "You run the Echo Lab 3D channel (short animated explainers of sensors, circuits and everyday tech). "
            "Draft a reply to each comment below: friendly, natural, like a real creator, max 200 characters, "
            "reply in the commenter's language, answer questions correctly and simply, thank compliments in a varied way, "
            "invite a follow-up question now and then, at most one emoji, no links, no hashtags. Use SKIP for spam, scams, "
            "abuse or self-promo. Use FLAG (no reply) for anything the owner should handle personally: money, payments, "
            "sponsorships, collaborations or business offers, legal or copyright claims, serious complaints, safety or "
            "medical risk, personal information, or anything you are unsure is correct.\n"
            f"Comments: {json.dumps([{k: c[k] for k in ('key', 'video', 'author', 'text')} for c in new], ensure_ascii=False)}\n"
            'Reply with ONLY a JSON object {"<key>": "<reply, SKIP or FLAG>"}.'
        )
        sent = 0
        for c in new:
            draft = str(replies.get(c["key"], "")).strip()
            state["seen"].append(c["id"])
            if not draft or draft.upper() == "SKIP":
                continue
            if draft.upper() == "FLAG":
                flagged.append(c)
                continue
            if auto:
                try:
                    send_reply(c, draft)
                    sent += 1
                    continue
                except (Exception, SystemExit) as e:
                    print(f"  auto-reply failed ({e}); kept as a draft")
            state["drafts"].append({**c, "draft": draft})
        if auto:
            print(f"autopilot: sent {sent} replies")
    if flagged:
        state.setdefault("flagged", []).extend(flagged)
        toast("Echo Lab: comments for you", f"{len(flagged)} comment(s) need you personally (deals, money or complaints). "
              "See flagged in channel/manager.json.")
    state["seen"] = state["seen"][-2000:]
    write(STATE, state)
    print(f"{len(state['drafts'])} reply drafts waiting, {len(flagged)} flagged for you")
    return len(state["drafts"])


def send_reply(d: dict, text: str):
    if d["platform"] == "youtube":
        youtube.yt().comments().insert(part="snippet", body={"snippet": {"parentId": d["id"], "textOriginal": text}}).execute()
    elif d["platform"] == "facebook":
        cfg = instagram.load()
        instagram._check(requests.post(f"{instagram.GRAPH_FB}/{d['id']}/comments", data={"message": text, "access_token": cfg["token"]}, timeout=30))
    else:
        cfg = instagram.load()
        g = instagram.GRAPH_FB if cfg.get("mode") == "facebook" else instagram.GRAPH_IG
        instagram._check(requests.post(f"{g}/{d['id']}/replies", data={"message": text, "access_token": cfg["token"]}, timeout=30))


# ---- review -------------------------------------------------------------------------------------

def ask(q: str) -> str:
    try:
        return input(q).strip()
    except EOFError:
        return ""


def cmd_review():
    ups = uploads()
    pending = [u for u in ups if u.get("status") == "pending"]
    print(f"== {len(pending)} video(s) waiting for your OK\n")
    for u in pending:
        m = meta(u)
        print(f"{m['title']}\n  watch: https://youtu.be/{u['id']}  (private: open it while signed in)")
        while True:
            a = ask("  [w]atch  [a]pprove for next post time  [n]ow  [r]eject  [Enter] later: ").lower()
            if a == "w":
                subprocess.run(["cmd", "/c", "start", "", f"https://youtu.be/{u['id']}"])
                continue
            break
        if a == "a":
            u["postAt"] = next_slot([x.get("postAt") for x in ups if x.get("status") == "approved"])
            u["status"] = "approved"
            print(f"  scheduled for {u['postAt'].replace('T', ' ')}")
        elif a == "n":
            publish_entry(u)
            print("  published")
        elif a == "r":
            u["status"] = "rejected"
            print("  rejected (stays private)")
        write(UPLOADS, ups)

    state = read(STATE, {"drafts": [], "seen": []})
    drafts = state["drafts"]
    print(f"\n== {len(drafts)} comment repl{'y' if len(drafts) == 1 else 'ies'} drafted\n")
    keep = []
    for d in drafts:
        print(f"[{d['platform']}] {d['video'][:50]}\n  {d['author']}: {d['text']}\n  reply: {d['draft']}")
        a = ask("  [y] send  [e]dit  [n] discard  [Enter] later: ").lower()
        if a in ("y", "e"):
            text = d["draft"] if a == "y" else ask("  your reply: ") or d["draft"]
            try:
                send_reply(d, text)
                print("  sent")
            except (Exception, SystemExit) as e:
                print(f"  not sent: {e}")
                keep.append(d)
        elif a != "n":
            keep.append(d)
        print()
    state["drafts"] = keep
    write(STATE, state)
    cmd_dashboard()


# ---- dashboard ----------------------------------------------------------------------------------

def yt_numbers() -> dict:
    y = youtube.yt()
    ch = youtube.my_channel(y)
    ids = youtube.uploads(y)
    vids = []
    for i in range(0, len(ids), 50):
        for v in y.videos().list(part="snippet,statistics,status", id=",".join(ids[i:i + 50])).execute()["items"]:
            s = v["statistics"]
            vids.append({"title": v["snippet"]["title"], "id": v["id"], "status": v["status"]["privacyStatus"],
                         "published": v["snippet"]["publishedAt"][:10], "views": int(s.get("viewCount", 0)),
                         "likes": int(s.get("likeCount", 0)), "comments": int(s.get("commentCount", 0))})
    daily = []
    try:
        end = date.today()
        r = youtube.yta().reports().query(ids="channel==MINE", startDate=(end - timedelta(days=28)).isoformat(), endDate=end.isoformat(),
                                          dimensions="day", metrics="views,estimatedMinutesWatched,subscribersGained", sort="day").execute()
        daily = [{"day": d, "views": v, "minutes": m, "subs": s} for d, v, m, s in r.get("rows", [])]
    except Exception as e:
        print(f"youtube analytics: {e}")
    s = ch["statistics"]
    return {"subs": int(s.get("subscriberCount", 0)), "views": int(s.get("viewCount", 0)), "videos": vids, "daily": daily}


def ig_numbers() -> dict:
    cfg = instagram.load()
    g = instagram.GRAPH_FB if cfg.get("mode") == "facebook" else instagram.GRAPH_IG
    acct = instagram._check(requests.get(f"{g}/{cfg['userId']}", params={"fields": "username,followers_count,media_count", "access_token": cfg["token"]}, timeout=30))
    media = instagram._check(requests.get(f"{g}/{cfg['userId']}/media", params={
        "fields": "id,caption,permalink,timestamp,like_count,comments_count", "limit": 25, "access_token": cfg["token"]}, timeout=30)).get("data", [])
    posts = []
    for md in media:
        p = {"title": (md.get("caption") or "").split("\n")[0][:70], "url": md.get("permalink"), "published": md.get("timestamp", "")[:10],
             "likes": md.get("like_count", 0), "comments": md.get("comments_count", 0)}
        # reach / views / saves / shares need instagram_manage_insights; skipped without it
        r = requests.get(f"{g}/{md['id']}/insights", params={"metric": "reach,views,saved,shares", "access_token": cfg["token"]}, timeout=30)
        if r.ok:
            for item in r.json().get("data", []):
                p[item["name"]] = item["values"][0]["value"]
        posts.append(p)
    return {"username": acct.get("username"), "followers": acct.get("followers_count", 0), "posts": posts}


def cmd_dashboard(open_it: bool = True):
    data = {"updated": datetime.now().strftime("%d %b %Y, %H:%M")}
    previous = read(LATEST, {})
    fresh = 0
    for name, fn in (("youtube", yt_numbers), ("instagram", ig_numbers)):
        try:
            data[name] = fn()
            fresh += 1
        except (Exception, SystemExit) as e:
            # no internet / API hiccup: keep the last good numbers instead of wiping them
            print(f"{name} numbers skipped: {str(e)[:160]}")
            data[name] = previous.get(name)
    if not fresh:
        data["updated"] = previous.get("updated", data["updated"])
    hist = read(HISTORY, [])
    today = date.today().isoformat()
    hist = [h for h in hist if h["day"] != today] + [{
        "day": today,
        "ytSubs": (data["youtube"] or {}).get("subs"), "ytViews": (data["youtube"] or {}).get("views"),
        "igFollowers": (data["instagram"] or {}).get("followers"),
    }]
    write(HISTORY, hist)
    if data["youtube"]:
        write(HERE / "analytics" / "videos.json", [v for v in data["youtube"]["videos"] if v["status"] == "public"])
    write(LATEST, data)
    data["history"] = hist
    data["queue"] = {
        "pending": [meta(u)["title"] for u in uploads() if u.get("status") == "pending"],
        "approved": [[meta(u)["title"], u["postAt"]] for u in uploads() if u.get("status") == "approved"],
        "drafts": len(read(STATE, {"drafts": []})["drafts"]),
        "next": [q["topic"] for q in read(TOPICS, {"queue": []})["queue"][:5]],
    }
    html = (HERE / "dashboard.template.html").read_text(encoding="utf-8")
    DASHBOARD.write_text(html.replace("/*DATA*/null", json.dumps(data, ensure_ascii=False)), encoding="utf-8")
    print(f"dashboard: {DASHBOARD}")
    if open_it:
        os.startfile(DASHBOARD)  # noqa: S606 (Windows)


# ---- daily --------------------------------------------------------------------------------------

def cmd_daily():
    print(f"== Echo Lab daily run {datetime.now():%Y-%m-%d %H:%M}")
    waiting = [u for u in uploads() if u.get("status") == "pending"]
    made = None
    if schedule().get("autopilot"):
        try:
            cmd_analyze()  # learn from the latest numbers before choosing what to make
        except (Exception, SystemExit) as e:
            print(f"analyze: {e}")
        # one new video per daily post time, unless two days of posts are already queued
        queued = [u for u in uploads() if u.get("status") == "approved"]
        want = max(0, min(len(post_times()), 2 * len(post_times()) - len(queued)))
        print(f"autopilot: {len(queued)} queued, making {want}")
        for _ in range(want):
            made = make_video() or made
    # don't pile up videos nobody has reviewed
    elif len(waiting) >= 3:
        print(f"{len(waiting)} videos already waiting for review; not making another today")
    else:
        made = make_video()
    drafts = 0
    try:
        if not CLOUD:  # in the cloud the comments job runs on its own every few minutes
            drafts = cmd_comments()
    except (Exception, SystemExit) as e:
        print(f"comments: {e}")
    try:
        cmd_dashboard(open_it=False)
    except (Exception, SystemExit) as e:
        print(f"dashboard: {e}")
    pending = len([u for u in uploads() if u.get("status") == "pending"])
    if schedule().get("autopilot"):
        ahead = sorted(u["postAt"] for u in uploads() if u.get("status") == "approved")
        toast("Echo Lab autopilot", f"{len(ahead)} video(s) scheduled" + (f", next at {ahead[0].replace('T', ' ')}" if ahead else "")
              + ". Comments answered. Dashboard updated.")
    elif pending or drafts:
        what = []
        if made:
            what.append(f"new video \"{meta(made)['title'][:40]}\"")
        if pending:
            what.append(f"{pending} video(s) to approve")
        if drafts:
            what.append(f"{drafts} reply drafts")
        toast("Echo Lab: ready for you", ", ".join(what) + ". Run review.bat")


# ---- analysis: what goes viral, and when to post ----------------------------------------------------

INSIGHTS = HERE / "analytics" / "insights.json"
LATEST = HERE / "analytics" / "latest.json"


def local_from_ist(hm: str) -> str:
    """'HH:MM' India time -> this PC's clock (it may be set to another zone, e.g. Nepal)."""
    import time
    hh, mm = map(int, hm.split(":"))
    shift = time.localtime().tm_gmtoff // 60 - 330  # minutes this PC is ahead of IST
    t = (hh * 60 + mm + shift) % 1440
    return f"{t // 60:02d}:{t % 60:02d}"


def video_table() -> list:
    """Every published video with its YouTube and Instagram numbers joined by title, from the last refresh."""
    data = read(LATEST, {})
    yt = {v["title"]: v for v in (data.get("youtube") or {}).get("videos", [])}
    ig = (data.get("instagram") or {}).get("posts", [])
    posted = {meta(u)["title"]: u for u in uploads() if u.get("status") == "published"}
    rows = []
    for title, v in yt.items():
        if v.get("status") != "public":
            continue
        m = posted.get(title)
        cap = (m and (meta(m).get("social", {}).get("instagram") or "").split("\n")[0][:40]) or ""
        p = next((x for x in ig if cap and x.get("title", "").startswith(cap[:25])), None)
        rows.append({"title": title, "ytId": v["id"], "ytViews": v.get("views", 0), "ytLikes": v.get("likes", 0),
                     "ytComments": v.get("comments", 0), "published": v.get("published"),
                     "igUrl": p and p.get("url"), "igViews": (p or {}).get("views", 0), "igReach": (p or {}).get("reach", 0),
                     "igLikes": (p or {}).get("likes", 0), "igShares": (p or {}).get("shares", 0), "igSaves": (p or {}).get("saved", 0),
                     "postedAt": m and m.get("postedAt"), "language": (m and meta(m).get("language")) or "en"})
    for r in rows:
        r["score"] = r["ytViews"] + r["igViews"] + 20 * (r["ytLikes"] + r["igLikes"] + r["igShares"] * 3 + r["igSaves"] * 3)
    return sorted(rows, key=lambda r: -r["score"])


def two_slots(ranked_hours: list) -> list:
    """The best hour and the best one at least 5 hours from it, both while people are awake (09-22 local); best first."""
    awake = [h for h in ranked_hours if 9 <= h <= 22]
    if not awake:
        return []
    first = awake[0]
    second = next((h for h in awake[1:] if abs(h - first) >= 5), None)
    if second is None:
        second = first + 7 if first + 7 <= 22 else first - 7
    return [first, second]


def best_times(rows: list) -> dict:
    """Two daily post times: Instagram's 'when your followers are online' if it has enough data, else the hours
    our own posts did best at, else proven prime times for the audience (India for Hindi)."""
    reason = ""
    try:
        cfg = instagram.load()
        g = instagram.GRAPH_FB if cfg.get("mode") == "facebook" else instagram.GRAPH_IG
        r = requests.get(f"{g}/{cfg['userId']}/insights", params={"metric": "online_followers", "period": "lifetime",
                                                                  "access_token": cfg["token"]}, timeout=30).json()
        vals = (r.get("data") or [{}])[0].get("values", [{}])[-1].get("value") or {}
        if sum(vals.values()) >= 50:
            # Instagram reports hours in Pacific time; convert to UTC then to this PC's clock
            import time
            off = time.localtime().tm_gmtoff // 3600
            ranked = sorted(vals.items(), key=lambda kv: -kv[1])
            pick = two_slots([(int(h) + 7 + off) % 24 for h, _ in ranked])
            if pick:
                reason = "from Instagram: the waking hours most of your followers are online"
                return {"times": [f"{h:02d}:00" for h in pick], "reason": reason}
    except Exception as e:  # noqa: BLE001
        reason = f"(Instagram online-followers unavailable: {str(e)[:60]})"
    timed = [r for r in rows if r.get("postedAt")]
    if len(timed) >= 8:
        by_hour = {}
        for r in timed:
            by_hour.setdefault(int(r["postedAt"][11:13]), []).append(r["score"])
        ranked = sorted(by_hour, key=lambda h: -sum(by_hour[h]) / len(by_hour[h]))
        pick = two_slots(ranked)
        if pick:
            return {"times": [f"{h:02d}:00" for h in pick], "reason": f"from our own posts: these hours averaged the most views ({len(timed)} posts)"}
    if video_language() == "hi":
        return {"times": [local_from_ist("19:30"), local_from_ist("12:30")],
                "reason": "Indian Shorts/Reels prime time (lunch 12:30 and evening 19:30 IST) until we have enough of our own data"}
    return {"times": [local_from_ist("07:30"), local_from_ist("19:30")],
            "reason": "US evening (07:30 IST) and India/Europe evening (19:30 IST) until we have enough of our own data"}


def cmd_analyze():
    """Fresh numbers -> what is working and why -> new topics in the winning pattern -> best post times."""
    print("== analysing the channel")
    cmd_dashboard(open_it=False)
    rows = video_table()
    print(f"{len(rows)} published videos")
    insights = {"updated": datetime.now().isoformat(timespec="minutes"), "videos": len(rows)}
    if rows:
        out = ai_json(
            "You are the strategist for a faceless Shorts/Reels channel where " + schedule()["niche"] + ". "
            f"Current narration language: {'Hindi' if video_language() == 'hi' else 'English'}.\n"
            "Here is every video with its numbers (score weights views, likes, shares and saves):\n"
            + json.dumps([{k: r[k] for k in ("title", "ytViews", "igViews", "igReach", "ytLikes", "igLikes", "igShares", "igSaves", "language", "published")}
                          for r in rows], ensure_ascii=False)
            + "\nThink like a top creator. Reply with ONLY JSON: {"
              '"summary": "2-3 plain sentences a non-expert understands: what is working and what is not", '
              '"winningPattern": "the repeatable formula of the best videos: subject type, hook style, title style, platform", '
              '"doMore": ["3-5 short concrete actions"], "stopDoing": ["1-3 short items"], '
              '"nextTopics": [{"topic": "short topic", "hook": "first line on screen, max 12 words"} x5 that follow the winning pattern]}',
            model="sonnet",
        )
        insights.update({k: out.get(k) for k in ("summary", "winningPattern", "doMore", "stopDoing")})
        new = [{"topic": str(t["topic"])[:80], "hook": str(t.get("hook", ""))[:120]} for t in out.get("nextTopics", []) if t.get("topic")]
        t = read(TOPICS, {"queue": [], "done": []})
        have = {q["topic"].lower() for q in t["queue"]} | {d.lower() for d in t["done"]}
        t["queue"] = [n for n in new if n["topic"].lower() not in have] + t["queue"]
        write(TOPICS, t)
        insights["nextTopics"] = [n["topic"] for n in new]
        print("pattern:", insights.get("winningPattern"))
    bt = best_times(rows)
    insights["bestTimes"] = bt
    s = read(SCHEDULE, {})
    # schedule.json perDay: how many videos a day (owner chose 1 strong one a day, 2026-10-25); the best slots first
    times = sorted(bt["times"][: int(s.get("perDay", 2))])
    if s.get("autoTimes", True) and times != post_times():
        s["postAt"] = times
        write(SCHEDULE, s)
        # move videos that are waiting to the new times
        ups = uploads()
        waiting = sorted((u for u in ups if u.get("status") == "approved"), key=lambda u: u["postAt"])
        for u in waiting:
            u.pop("postAt")
        for u in waiting:
            u["postAt"] = next_slot([x.get("postAt") for x in ups if x.get("postAt") and x.get("status") == "approved"])
        write(UPLOADS, ups)
    print("post times:", times, "-", bt["reason"])
    write(INSIGHTS, insights)
    return insights


def cmd_make(*words):
    """Dashboard 'make a video': analyse first, then make one in the winning pattern (or on the given topic)."""
    cmd_analyze()
    topic = " ".join(words).strip()
    queued = next((q for q in read(TOPICS, {"queue": []})["queue"] if q["topic"].lower() == topic.lower()), None) if topic else None
    made = make_video(dict(queued) if queued else {"topic": topic, "hook": ""} if topic else None)
    print("made" if made else "failed")


def cmd_post_now():
    """Publish the next scheduled video right away."""
    ups = uploads()
    nxt = sorted((u for u in ups if u.get("status") == "approved"), key=lambda u: u["postAt"])
    if not nxt:
        print("nothing scheduled")
        return
    publish_entry(nxt[0])
    write(UPLOADS, ups)
    print(f"published {meta(nxt[0])['title']}")


def cmd_usage(*_):
    """Reads the real Claude usage here and uploads analytics/claude_usage.json to the repo (contents API, no git),
    then rebuilds the online dashboard."""
    out = claude_usage()
    if not out:
        return
    import base64
    try:
        tok = subprocess.run(["gh", "auth", "token"], capture_output=True, text=True, timeout=30).stdout.strip()
        repo = "Shahaashish252/echo-lab-studio"
        api = f"https://api.github.com/repos/{repo}/contents/channel/analytics/claude_usage.json"
        h = {"Authorization": f"Bearer {tok}", "Accept": "application/vnd.github+json"}
        cur = requests.get(api, headers=h, params={"ref": "main"}, timeout=30)
        body = {"message": "claude usage", "branch": "main",
                "content": base64.b64encode((HERE / "analytics" / "claude_usage.json").read_bytes()).decode(),
                "committer": {"name": "echo-lab-bot", "email": "echo-lab-bot@users.noreply.github.com"}}
        if cur.ok:
            body["sha"] = cur.json()["sha"]
        requests.put(api, headers=h, json=body, timeout=60).raise_for_status()
        subprocess.run(["gh", "workflow", "run", "pages.yml", "-R", repo], capture_output=True, timeout=60)
        print(f"claude usage on the dashboard: 5 h {out.get('five_hour', {}).get('pct')}%, week {out.get('seven_day', {}).get('pct')}%")
    except Exception as e:  # noqa: BLE001
        print(f"claude usage not uploaded: {e}")


COMMANDS = {"daily": cmd_daily, "review": cmd_review, "post-due": cmd_post_due, "comments": cmd_comments,
            "dashboard": cmd_dashboard, "topics": cmd_topics, "analyze": cmd_analyze, "make": cmd_make,
            "post-now": cmd_post_now, "usage": cmd_usage}

if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[1] not in COMMANDS:
        sys.exit(__doc__)
    COMMANDS[sys.argv[1]](*sys.argv[2:])
