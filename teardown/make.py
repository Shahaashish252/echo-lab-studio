"""teardown3 format (2026-11-09): 3D exploded teardown -> blueprint (timing + maths) -> isometric infographic (range, uses,
limits), ~60 s vertical, Hindi voice + Hinglish subtitles. Claude writes one JSON spec; everything else is code.

    python teardown/make.py "topic (open with this hook: ...)" --kind ultrasonic [--lang hi] [--upload] [--spec file.json] [--parts 8]

--kind: ir ldr flame sound gas soil ultrasonic pir dht (anything else = generic board)
--spec: skip Claude and use this content JSON (same shape the prompt asks for)
--parts N: render in N parallel GitHub runs (teardown-part.yml); default: local, or 8 parts in the cloud
Prints "== step" lines (the dashboard progress bar).
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
PAGE = HERE / "page"
JOB = PAGE / "job"
sys.path.insert(0, str(ROOT / "channel"))
if sys.stdout:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
CLOUD = bool(os.environ.get("GITHUB_ACTIONS"))
PROPS = "car tank robot lamp light fan plant door person house phone bell stove dustbin tap candle speaker sun dust rough small wall water sensor"
TARGETS = "wall light flame hand gas water sound heat soil object"
MODULES = {k: v[0] for k, v in json.loads((Path(__file__).resolve().parent / "modules.json").read_text(encoding="utf-8")).items()}
KINDS = list(MODULES)
HDRI = "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/photo_studio_loft_hall_2k.hdr"


def step(s):
    print(f"\n== {s}", flush=True)


def run(cmd, **kw):
    print("  $ " + " ".join(str(c) for c in cmd)[:200], flush=True)
    r = subprocess.run([str(c) for c in cmd], **kw)
    if r.returncode:
        raise RuntimeError(f"failed ({r.returncode}): {cmd[0]} {cmd[1] if len(cmd) > 1 else ''}")
    return r


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:50] or "video"


# ---------- 0. research (Claude with web search: datasheets, physics, uses, failure cases) ----------
RESEARCH_PROMPT = """You are the researcher for a 60-second Hindi explainer Short about: "{topic}" (sensor module: {module}).
Use WebSearch and WebFetch. Read the module's DATASHEET (manufacturer or a datasheet mirror) and 2-4 reliable explainers
(SparkFun, Adafruit, Random Nerd Tutorials, Last Minute Engineers, electronics-tutorials, Wikipedia for the physics).
Collect only facts you actually read, with the source URL and the exact words.

Reply with ONLY a JSON object:
{{
 "facts": [10-18 objects {{"id": "f1", "claim": "one checkable fact in plain English", "value": "the number with unit, or empty", "source": "URL", "quote": "exact words from that page, max 30 words"}}],
 "how_it_works": "4-6 sentences: the physical principle and the signal path, step by step, as the sources describe it",
 "signal": "how the output pins behave over time (what goes HIGH/LOW, pulses, analog levels), from the sources",
 "formula": "the key formula or threshold rule if any, with source id",
 "misconceptions": ["2-4 common wrong beliefs people have about this device, each with why it is wrong"],
 "uses": [4-6 objects {{"use": "a real product or project that works on this principle", "source": "URL"}}],
 "limits": [3-5 objects {{"limit": "a real failure case or limitation", "why": "short reason", "source": "URL"}}],
 "tips": [2-4 objects {{"tip": "a practical wiring/usage tip with its number", "source": "URL"}}],
 "beginner_questions": ["3-5 questions beginners ask about it (forums, Q&A)"],
 "hook": "the single most surprising TRUE fact that flips what people assume (myth-flip), in one sentence"
}}"""


def research(topic, kind):
    cli = shutil.which("claude")
    if not cli:
        raise RuntimeError("claude CLI not found")
    prompt = RESEARCH_PROMPT.format(topic=topic, module=MODULES.get(kind, "the sensor module in the topic"))
    env = {k: v for k, v in os.environ.items() if not k.startswith("ANTHROPIC_") and not k.startswith("CLAUDE_CODE_USE_")}
    for attempt in range(2):
        r = subprocess.run([cli, "-p", "--model", "sonnet", "--output-format", "text", "--tools", "WebSearch,WebFetch",
                            "--allowedTools", "WebSearch,WebFetch", "--safe-mode"], input=prompt, text=True, encoding="utf-8",
                           capture_output=True, cwd=tempfile.gettempdir(), env=env, timeout=900)
        out = r.stdout or ""
        try:
            a, b = out.find("{"), out.rfind("}")
            d = json.loads(out[a:b + 1])
            if len(d.get("facts", [])) >= 5:
                srcs = sorted({f.get("source", "") for f in d["facts"] if str(f.get("source", "")).startswith("http")})
                print(f"  {len(d['facts'])} facts from {len(srcs)} sources")
                for u in srcs[:6]:
                    print(f"    {u}")
                return d
        except Exception as e:  # noqa: BLE001
            print(f"  research attempt {attempt + 1}: {e} {(r.stderr or '')[:200]}")
    raise RuntimeError("research failed")


NUM = re.compile(r"\d+(?:[.,]\d+)?")


def unsourced_numbers(spec, res, topic):
    """Numbers on screen or in subtitles that no researched fact contains (the worked example and its stamp may compute new ones)."""
    known = set(NUM.findall(json.dumps(res.get("facts", []), ensure_ascii=False) + " " + (res.get("formula") or "") + " " + topic))
    known |= {"0", "1", "2", "3"}
    if spec.get("style", "teardown") != "teardown":
        texts = [l["sub"] for l in spec["lines"]] + scene_texts(spec) + [spec.get("hook", "")]
        return sorted({n for t in texts for n in NUM.findall(str(t))} - known)
    texts = [l["sub"] for l in spec["lines"] if l["id"] != "b6"]
    A, B, C = spec.get("A", {}), spec.get("B", {}), spec.get("C", {})
    texts += [str((A.get(k) or {}).get(f) or "") for k in ("stop1", "stop1b", "stop2") for f in ("name", "spec")]
    texts += [r.get("label", "") for r in B.get("rows", [])] + (B.get("eqs") or [])[:2]
    rng = C.get("range", {}) or {}
    texts += [str(rng.get(k, "")) for k in ("min", "max")] + [p.get("text", "") for p in rng.get("pins", [])]
    texts += [str((C.get("iso") or {}).get("label", ""))] + ((C.get("card") or {}).get("lines") or [])
    return sorted({n for t in texts for n in NUM.findall(str(t))} - known)


# ---------- 1. the script spec (one Claude call) ----------
PROMPT = """RESEARCH (verified facts with sources, your ONLY source of numbers and claims):
{research}

WHAT WORKS ON THIS CHANNEL (from our own analytics): {insights}

Write a ~55 second vertical explainer (YouTube Short / Instagram Reel) about: "{topic}"
The sensor module shown in 3D is: {module} (kind "{kind}"). Channel: Echo Lab 3D, Hindi narration for Indian students and makers.

The film has three acts in fixed visual styles; you write the words and pick from fixed options.
Act A (3D teardown of the module, lines a1-a6): a1 = the hook about the EVERYDAY OBJECT the viewer owns (not the part code), using
one of the HOOK TYPES below - it must land in the first second, so make it short and visual,
a2 = what the module is + one headline spec, a3 = the main sensing part (camera dives into it), a4 = one surprising fact about that part,
a5 = the second part (second sensor element, or the comparator chip/pot), a6 = what is on the back / what the chip does.
Act B (blueprint drawing, lines b1-b6): b1-b3 = the signal, step by step (one row of a signal diagram per line),
b4 = the physics in one sentence (drawn as a cause -> effect sketch), b5 = the rule/formula/threshold, b6 = a worked example with a number.
Act C (isometric infographic, lines c1-c5): c1 = range / limits in numbers, c2 = three real uses, c3 = two things that break it,
c4 = one practical tip with a number, c5 = a SHARE prompt that names who to send it to, plus save ("Us dost ko bhejo jo
Arduino banata hai, aur save karo!" / "Ghar wale ko dikhao jo ye roz use karte hain!") - shares are what grow the channel.

{hooks}

Reply with ONLY a JSON object:
{{
 "title": "short English file title, max 28 chars",
 "moduleName": "module name as printed, e.g. HC-SR04",
 "lines": [17 objects in order a1..a6, b1..b6, c1..c5: {{"id": "a1", "say": "{say_rule}", "sub": "{sub_rule}"}}],
 "hook": "2-5 word on-screen hook for the first second, Roman Hinglish, the surprising word in *stars* (e.g. 'Camera *nahi*, sirf resistor!')",
 "A": {{"note": "short caps note for the top of the screen, e.g. HC-SR04 · 3D MODEL", "stop1": {{"name": "label for a3 (max 18 chars)", "spec": "one number or fact, max 18 chars"}},
        "stop1b": {{"name": "label for a4 (max 18 chars)", "spec": ""}}, "stop2": {{"name": "label for a5 (max 18 chars)", "spec": "max 18 chars"}}}},
 "B": {{"fig1": "{module}, upar se", "fig2": "TIMING or SIGNAL or OUTPUT (2 words max)", "fig3": "1-2 word title for the physics sketch",
        "rows": [3 objects for b1..b3: {{"name": "pin/signal name max 6 chars", "kind": "pulse|burst|high|ramp|step|wave|flat", "a": 0.05-0.9 start, "b": 0.1-0.95 end, "label": "max 16 chars, may use µ ÷ × °"}}],
        "sketch": {{"target": "one of: {targets}", "targetLabel": "max 12 chars", "out": "label on the arrow from sensor to target, max 18 chars (or empty)", "back": "label on the arrow back, max 22 chars (or empty)", "dim": "max 14 chars or empty"}},
        "eqs": ["b4 equation or rule, max 26 chars", "b5 the key formula/threshold, max 26 chars", "b6 worked example with numbers, max 26 chars"],
        "stamp": "the answer of the example, max 10 chars", "sheet": "2-4 word sheet name"}},
 "C": {{"range": {{"min": "min value or empty", "max": "max value or empty", "beam": "cone (ultrasonic/ir) | glow (light/flame) | none", "source": "for beam none: a prop that makes the thing sensed ({props}) or empty", "angle": 15,
                  "pins": [up to 2 objects {{"text": "max 14 chars", "sub": "max 14 chars"}}]}},
        "uses": [3 objects {{"prop": "one of: {props}", "label": "max 16 chars"}}],
        "limits": [2 objects {{"prop": "one of: {props}", "label": "max 14 chars", "sub": "max 18 chars"}}],
        "iso": {{"count": 3-6, "prop": "sensor or a prop name", "label": "the tip in max 14 chars, e.g. 60 ms", "sub": "max 20 chars", "gap": true or false}},
        "card": {{"tagline": "Kholke Dekho", "lines": [3 summary lines of key numbers, max 26 chars each, e.g. "5 V · 15 mA · 40 kHz"]}}}},
 "youtube": {{"title": "YouTube-only title: a SHORT curiosity QUESTION about the everyday object, max 50 chars before #shorts, worded differently from the Instagram caption (e.g. 'Joystick ke andar camera hai kya? 🕹️ #shorts'); this style reached 500-700 views on our YouTube", "description": "2 lines hook + 4 lines with emojis + subscribe line + 6-8 hashtags incl. #shorts", "tags": ["10-15 search phrases"]}},
 "social": {{"instagram": "Reel caption: first line = the myth-flip about the object with one emoji, 3-4 short lines, then a SHARE line naming who to send it to (e.g. 'Ye us dost ko bhejo jo robot banata hai 🤖'), a save prompt, a comment question, then exactly 5 hashtags", "tiktok": "short caption with 5 hashtags"}}
}}

Rules:
- Each say line max 9 words, short and spoken, total under 140 words: the voice is read at a natural pace, never sped up.
  Hook in the first line (use the research "hook" or a misconception), no slow intro.
- EVERY number and claim must come from the RESEARCH facts above (same value and unit). No other numbers anywhere.
  If a beat needs a number the research doesn't have, say it without a number.
- Explain the real mechanism from "how_it_works" and "signal": a viewer should understand WHY, not just WHAT.
- Answer one of the beginner_questions somewhere in the video.
- Labels, rows, equations and the card repeat the numbers the voice says, never new unsourced ones.
- The uses must be places the same principle is used, the limits real failure cases."""


def write_spec(topic, kind, lang, res):
    import manager
    hindi = lang == "hi"
    module = MODULES.get(kind, "the sensor module in the topic")
    ins = {}
    try:
        ins = json.loads((ROOT / "channel" / "analytics" / "insights.json").read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        pass
    insights = json.dumps({k: ins.get(k) for k in ("winningPattern", "doMore", "stopDoing")}, ensure_ascii=False)
    prompt = PROMPT.format(topic=topic, module=module, kind=kind, targets=TARGETS, props=PROPS, insights=insights,
                           research=json.dumps(res, ensure_ascii=False, indent=1), hooks=HOOKS.format(recent=json.dumps([p["hook"] for p in recent_posts(5)], ensure_ascii=False)),
                           say_rule=("natural spoken Hindi in Devanagari; English tech words as pronounced in Devanagari; letter abbreviations spelled letter by letter with spaces (LDR = एल डी आर, LED = एल ई डी, VCC = वी सी सी); numbers as words" if hindi else "spoken English, numbers as words"),
                           sub_rule=("the same line in Roman Hinglish, numbers as digits, max 44 chars" if hindi else "the same line, numbers as digits, max 44 chars"))
    for attempt in range(3):
        try:
            d = manager.ai_json(prompt, model="sonnet")
            ids = [l.get("id") for l in d.get("lines", [])]
            want = [f"a{i}" for i in range(1, 7)] + [f"b{i}" for i in range(1, 7)] + [f"c{i}" for i in range(1, 6)]
            if ids == want and all(l.get("say") and l.get("sub") for l in d["lines"]):
                bad = unsourced_numbers(d, res, topic)
                if not bad or attempt == 2:
                    if bad:
                        print(f"  warning: numbers not in the research: {bad}")
                    return d
                print(f"  spec attempt {attempt + 1}: numbers not in the research {bad}; asking again")
                prompt += f"\n\nYour last draft used numbers that are NOT in the research: {bad}. Remove them or use researched values."
                continue
            print(f"  spec attempt {attempt + 1}: wrong lines {ids}")
        except Exception as e:  # noqa: BLE001
            print(f"  spec attempt {attempt + 1} failed: {e}")
    raise RuntimeError("could not get a valid spec")


# ---------- 1b. style director (2026-12-31): every topic gets the visual style its idea needs ----------
STYLES = {
    "teardown": "3D EXPLODED TEARDOWN of a hobby sensor MODULE board, then a blueprint signal diagram, then an isometric infographic. "
                "Fits when the story is the HARDWARE itself: what parts sit on the board and what each one does (rain sensor board, flex sensor, TTP223, HC-SR04 board).",
    "signal": "SIGNAL LAB: a green-phosphor oscilloscope. Fits when the story is a WAVE or electrical SIGNAL changing over time: sound, noise "
              "cancelling, ultrasonic echo timing, heartbeat pulse, counting steps or vibrations from a signal, radio/RFID/NFC, PWM.",
    "light": "ROSHNI KA RAASTA: glowing light beams in a cross-section with an emitter, a surface/medium and a detector meter. Fits when the story is "
             "LIGHT going out and coming back or passing through: barcode, printer paper, oximeter, smartwatch heart rate, IR remote, "
             "washer turbidity, smoke alarm, auto-brightness, line follower, proximity sensor.",
    "motion": "PHYSICS MODE: a holographic HUD with the object moving, force arrows, a MEMS chip mechanism and live graphs. Fits when the "
              "story is MOVEMENT or FORCE: tilt, rotation, acceleration, falls, steps by motion, wheel speed with a magnet, balance "
              "(phone rotation, hoverboard, gyro, accelerometer, cycle speedometer, drone, airbag, Hall sensor counting).",
    "field": "CHUMBAK KI DUNIYA: animated magnetic field lines around coils and magnets. Fits when the story is an invisible MAGNETIC FIELD "
             "doing work: induction cooking, wireless charging, RFID/NFC/FASTag/metro card, anti-theft gates, Hall sensor or reed switch "
             "with a magnet (flip cover, door alarm), transformers, metal detectors.",
    "heat": "GARMI KA KHEL: a thermal-camera look (heat colours, thermometers). Fits when the story is TEMPERATURE: bimetal thermostats "
            "(kettle, iron, fridge, heater), thermistors and temperature sensors, fever guns, overheating protection.",
}
STYLE_REQ = ROOT / "channel" / "style_requests.json"


def recent_posts(n=6):
    """The last n made videos' style, look, hook line and title (to vary the look and the hook)."""
    out = []
    try:
        ups = json.loads((ROOT / "channel" / "uploads.json").read_text(encoding="utf-8"))
        for u in ups[-n:]:
            try:
                m = json.loads((ROOT / u["meta"]).read_text(encoding="utf-8"))
            except Exception:  # noqa: BLE001
                m = {}
            lk = m.get("look") or {}
            out.append({"topic": u.get("topic"), "style": m.get("style", "teardown"), "title": m.get("title", ""),
                        "look": {k: lk.get(k) for k in ("background", "font", "hookFont", "transition", "palette")} if lk else m.get("style", "teardown"),
                        "hook": ((m.get("social") or {}).get("instagram") or "").split("\n")[0]})
    except Exception:  # noqa: BLE001
        pass
    return out


LOOK_OPTIONS = {
    "background": "plain grid blueprint dots stars waves perspective hex rays aurora paper circuit rings stripes",
    "font": "Inter Jost Orbitron JBMono Bangers(comic) ArchDaughter(hand-drawn) PressStart(pixel)",
    "texture": "none scanlines grain vignette", "transition": "fade slide zoom wipe glitch flash rise",
    "music": "pulse(synth, minor) dreamy(soft vibes) drive(energetic beat) warm(gentle mallets) playful(bouncy) mystic(slow, deep)",
}

DIRECTOR = """You are the art director of Echo Lab 3D, a Hindi channel of ~50 s vertical explainers about the sensors inside everyday things.
Every video gets its OWN look, designed for what its topic needs. Never reuse a recent look.

Topic: "{topic}" (3D sensor-board model available: {module})
How it works (from research): {how}

STEP 1, the format:
- "teardown" (3D exploded sensor BOARD + blueprint + isometric) only if the story is that hobby board's hardware itself AND
  none of the last 2 videos was teardown (recent: {recent_styles}).
- otherwise "compose": a 2D motion-graphics film you design below.

STEP 2 (compose), pick 3-6 scene types that SHOW this topic's mechanism, from the scene library:
{library}
(object, formula, uses, limits, card are always available.)
If the topic needs an animation the library does not have (e.g. fluid flowing through a valve), still pick the closest scenes,
and describe the missing animation in one concrete line in "missing".

STEP 3 (compose), design the LOOK for this topic (its mood, its world: e.g. kitchen warmth, factory steel, hospital clean, night sky):
- palette: bg1 (centre), bg2 (edge), ink (text), acc (main accent), acc2 (second accent): hex colours, strong contrast
  (dark OR light backgrounds are both fine)
- background: one of {bgs}
- font (titles/labels), hookFont (first-second hook): {fonts}
- texture: {textures}; transition: {transitions}; music: {music}
- badge: on-screen series label for this video, max 22 chars, a symbol + Hinglish (e.g. "☕ KETTLE KA RAAZ")
The look must be clearly different from these recent looks: {recent_looks}
Do NOT use these backgrounds (used recently): {ban_bg}. Do NOT use these fonts (used recently): {ban_font}.
Inspiration for this one (adapt it to the topic, or beat it): {mood}

Reply with ONLY JSON:
{{"mode": "teardown" | "compose", "why": "one sentence", "scenes": ["scene types"], "missing": "empty or the missing animation",
 "look": {{"badge": "..", "palette": {{"bg1": "#..", "bg2": "#..", "ink": "#..", "acc": "#..", "acc2": "#.."}}, "background": "..", "gradient": "radial|linear",
          "font": "..", "hookFont": "..", "texture": "..", "transition": "..", "music": "..", "glow": true|false}}}}"""


def scene_library():
    """Every scene type the 2D runner can draw, with its one-line doc (parsed from the per-module scene documents)."""
    lib, notes = {}, []
    rename = {("light", "graph"): "detector", ("motion", "graph"): "hudgraph"}
    for mod, doc in SCENES.items():
        cur = None
        for ln in doc.split("\n")[1:]:
            m = re.match(r"^ (\w+)\s+\{", ln)
            if m:
                name = rename.get((mod, m.group(1)), m.group(1))
                cur = name
                lib.setdefault(name, f"({mod}) " + ln.strip().replace(m.group(1), name, 1))
            elif ln.startswith("  ") and cur:
                if not lib[cur].endswith(ln.strip()):
                    lib[cur] += " " + ln.strip()
            elif ln.strip() and not ln.startswith("  "):
                notes.append(ln.strip())
    return lib, sorted(set(notes))


def scenes_for(names):
    lib, notes = scene_library()
    keep = [n for n in names if n in lib] + [n for n in ("object", "formula", "uses", "limits", "card") if n not in names]
    return "SCENE TYPES you can use:\n" + "\n".join(" " + lib[n].split(") ", 1)[1] for n in keep) + "\n" + "\n".join(" " + x for x in notes)


def log_missing(topic, need, used):
    reqs = []
    try:
        reqs = json.loads(STYLE_REQ.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        pass
    reqs.append({"date": time.strftime("%Y-%m-%d"), "topic": topic, "need": need, "used": used})
    STYLE_REQ.write_text(json.dumps(reqs[-50:], ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"  NEW ANIMATION NEEDED: {need} (logged to channel/style_requests.json)")


MOODS = ["neon night market", "clean hospital white and teal", "retro 80s arcade", "warm Indian kitchen at dawn", "steel factory floor",
         "deep ocean blue", "chalkboard classroom", "comic book pop art", "sunset gradient poster", "space mission control",
         "minimal Swiss poster, one bold colour", "monsoon rain grey and green", "Diwali gold and deep purple", "lab notebook sketch",
         "cyberpunk magenta and cyan", "vintage engineering manual", "candy pastel toy box", "desert sand and terracotta",
         "black and gold luxury", "matrix green terminal", "ice and frost", "jungle green and orange", "newspaper print black and red"]


def choose_style(topic, kind, res):
    """The art director designs this video's look and picks its scene types. Returns {"style", "look", "scenes"}."""
    import manager
    lib, _ = scene_library()
    rec = recent_posts(5)
    import random
    rnd = random.Random(f"{topic}{time.strftime('%Y%m%d')}")
    looks = [p["look"] for p in rec if isinstance(p["look"], dict)]
    ban_bg = sorted({lk.get("background") for lk in looks if lk.get("background")})
    ban_font = sorted({f for lk in looks[-3:] for f in (lk.get("font"), lk.get("hookFont")) if f})
    prompt = DIRECTOR.format(ban_bg=ban_bg or "none", ban_font=ban_font or "none", mood=rnd.choice(MOODS),topic=topic, module=MODULES.get(kind, "none"), how=res.get("how_it_works", "")[:900],
                             recent_styles=[p["style"] for p in rec[-2:]] or "none",
                             library="\n".join(f" {n}: {d.split(') ', 1)[1][:170]}" for n, d in lib.items() if n not in ("object", "formula", "uses", "limits", "card")),
                             bgs=LOOK_OPTIONS["background"], fonts=LOOK_OPTIONS["font"], textures=LOOK_OPTIONS["texture"],
                             transitions=LOOK_OPTIONS["transition"], music=LOOK_OPTIONS["music"],
                             recent_looks=json.dumps([p["look"] for p in rec], ensure_ascii=False))
    try:
        d = manager.ai_json(prompt, model="sonnet")
    except Exception as e:  # noqa: BLE001
        print(f"  art director failed ({e}); using teardown")
        return {"style": "teardown"}
    if d.get("mode") == "teardown" and "teardown" not in [p["style"] for p in rec[-2:]]:
        print(f"  director: teardown - {d.get('why', '')}")
        return {"style": "teardown"}
    look = d.get("look") or {}
    allowed = [b for b in LOOK_OPTIONS["background"].split() if b not in ban_bg]
    if look.get("background") in ban_bg and allowed:   # enforce variety even if the model ignores it
        look["background"] = rnd.choice(allowed)
    scenes = [x for x in d.get("scenes", []) if x in lib][:6] or ["graph"]
    if "change" in scenes and "setup" not in scenes:
        scenes.insert(scenes.index("change"), "setup")
    print(f"  director: compose - {d.get('why', '')}\n  look: {json.dumps(look, ensure_ascii=False)}\n  scenes: {scenes}")
    if d.get("missing"):
        log_missing(topic, d["missing"], scenes)
    return {"style": "compose", "look": look, "scenes": scenes}


HOOKS = """HOOK TYPES (pick the one that fits this topic best, and NOT the type the recent hooks below used):
 1 myth-flip: "<object> mein <obvious thing> nahi, sirf <surprising thing>!"
 2 question: a direct curiosity question about the object in the viewer's hand ("Aapka phone kadam kaise ginta hai?")
 3 number shock: one researched number that sounds impossible ("Ye chip 1 second mein 1000 baar dekhti hai!")
 4 challenge: ask the viewer to guess ("Guess karo: is card mein battery kahan hai?")
 5 POV / today: tie it to something they did today ("Aaj aapne ye sensor 20 baar use kiya, pata bhi nahi chala")
 6 stakes: what would go wrong without it ("Ye sensor na ho toh washer kapde phaad de")
Recent hooks on the channel (do not repeat their construction): {recent}"""

SCENES = {
    "signal": """SCENE TYPES you can use (all drawn on an oscilloscope screen):
 object   {{"glyph": G, "spot": "what is hidden there, max 14 chars", "label": "object name, max 22 chars"}}  - the everyday object, its hidden sensor pulses
 wave     {{"traces": [1-2 objects {{"shape": S, "freq": 1-8, "amp": 0.3-1, "label": "max 16 chars"}}]}}  - live waveform(s)
 combine  {{"a": {{"shape": S, "freq": n, "label": ".."}}, "b": {{"invert": true, "label": ".."}} or {{"shape": S, "freq": n, "label": ".."}}, "result_label": "max 16 chars"}}  - a + b = result (noise cancelling, interference, mixing)
 measure  {{"shape": "echo|pulse|burst", "freq": 1, "a": 0.05-0.9, "b": 0.1-0.95, "label": "the measured time, e.g. 'Δt = 2.9 ms'"}}  - cursors measure a time between two moments
 threshold {{"shape": S, "freq": 2-8, "level": 0.3-0.9, "counter": "max 10 chars, e.g. STEPS", "level_label": "max 12 chars"}}  - every crossing is counted live
 formula  {{"text": "the rule, max 24 chars", "sub": "one line, max 50 chars"}}
 uses     {{"items": [3 objects {{"prop": G, "label": "max 18 chars"}}]}}
 limits   {{"items": [2 objects {{"prop": G, "label": "max 16 chars", "sub": "max 20 chars"}}]}}
 card     {{"lines": [2-3 summary lines max 26 chars], "share": "share prompt naming who to send it to, max 30 chars"}}
 S (shape) = sine square pulse burst echo noise ppg(heartbeat light) steps(walking accelerometer) ramp decay flat beat digital drop(on, then cut to zero) rise(warming up to a limit)
 Also give "scope": {{"volts": "e.g. 1 V", "time": "e.g. 10 ms"}} for the screen readout (plausible, no claims).""",
    "light": """SCENE TYPES you can use (glowing light beams in a cross-section):
 object   {{"glyph": G, "spot": "what is hidden there, max 14 chars", "label": "object name, max 22 chars"}}
 setup    {{"layout": "reflect|through|scatter", "emitter": "red|ir|green|laser|white|blue|uv|yellow", "medium": M, "emitterLabel": "max 12", "detectorLabel": "max 12", "reading": 0-1}}
          reflect = light bounces off a surface into the detector; through = light passes through the medium (finger, water); scatter = only particles send light into a side detector (smoke, dirty water)
 change   {{"to": M, "reading": 0-1, "label": "what changed, max 22 chars"}}  - same setup, the medium changes and the meter moves (put it right after a setup)
 graph    {{"shape": "ppg|bars|square|decay|steps|drop|rise", "freq": 1-8, "color": "red|ir|green|...", "label": "max 22 chars", "yLabel": "max 12", "xLabel": "max 12"}}  - what the detector reads over time
 spectrum {{"nm": wavelength number from the research, "label": "max 16 chars"}}  - where that light sits; IR is invisible
 formula  {{"text": "the rule, max 24 chars", "sub": "one line, max 50 chars"}}
 uses     {{"items": [3 objects {{"prop": G, "label": "max 18 chars"}}]}}
 limits   {{"items": [2 objects {{"prop": G, "label": "max 16 chars", "sub": "max 20 chars"}}]}}
 card     {{"lines": [2-3 summary lines max 26 chars], "share": "share prompt naming who to send it to, max 30 chars"}}
 M (medium) = paper white black barcode skin finger hand water dirty smoke glass object none air""",
    "motion": """SCENE TYPES you can use (holographic physics HUD):
 object   {{"glyph": G, "spot": "what is hidden there, max 14 chars", "label": "object name, max 22 chars"}}
 move     {{"glyph": G, "motion": "tilt|spin|shake|walk|roll|fall|slide", "amount": degrees or size number, "vectors": ["gravity","tilt","spin","accel" (1-2 of them)], "readout": "HUD label max 10 chars"}}
 inside   {{"mech": "mems-mass|mems-gyro|magnet-pass|spring", "label": "max 24 chars", "readout": "for magnet-pass: counter label"}}
          mems-mass = accelerometer proof mass on springs with capacitor fingers; mems-gyro = vibrating mass + Coriolis push; magnet-pass = wheel magnet passing a Hall sensor (pulse per turn)
 graph    {{"shape": "tilt|spin|shake|steps|pulses|sine|drop|rise", "freq": 1-8, "label": "max 22 chars", "level": 0.3-0.9 (optional threshold), "counter": "max 12 chars"}}
 formula  {{"text": "the rule, max 24 chars", "sub": "one line, max 50 chars"}}
 uses     {{"items": [3 objects {{"prop": G, "label": "max 18 chars"}}]}}
 limits   {{"items": [2 objects {{"prop": G, "label": "max 16 chars", "sub": "max 20 chars"}}]}}
 card     {{"lines": [2-3 summary lines max 26 chars], "share": "share prompt naming who to send it to, max 30 chars"}}""",
}
SCENES["field"] = """SCENE TYPES you can use (animated magnetic field lines):
 object   {{"glyph": G, "spot": "what is hidden there, max 14 chars", "label": "object name, max 22 chars"}}
 coil     {{"current": "ac|dc", "coilLabel": "max 14 chars", "label": "max 24 chars"}}  - a coil and the field it makes (AC: the field keeps flipping)
 induce   {{"target": "pan|phone|card|tag|coil", "txLabel": "max 14", "rxLabel": "max 18", "gapLabel": "distance, max 10 chars or empty", "label": "max 24 chars"}}
          - a transmit coil's field reaches the target: in a pan it swirls eddy currents that heat it; in a phone/card/tag a receiver coil gets current and powers it
 magnet   {{"motion": "pass|near", "sensor": "hall|reed|coil|tag", "label": "max 24 chars"}}  - a magnet moves past/near a sensor, which switches; the output pulses
 gate     {{"label": "max 24 chars"}}  - anti-theft gate pillars make a field; a tag walks through and the alarm rings
 graph    {{"shape": "drop|rise|sine|square|pulse|decay|ramp", "freq": 1-8, "label": "max 22 chars", "yLabel": "max 12", "level": 0.3-0.9 (optional), "level_label": "max 12"}}
 formula  {{"text": "the rule, max 24 chars", "sub": "one line, max 50 chars"}}
 uses     {{"items": [3 objects {{"prop": G, "label": "max 18 chars"}}]}}
 limits   {{"items": [2 objects {{"prop": G, "label": "max 16 chars", "sub": "max 20 chars"}}]}}
 card     {{"lines": [2-3 summary lines max 26 chars], "share": "share prompt naming who to send it to, max 30 chars"}}"""
SCENES["heat"] = """SCENE TYPES you can use (thermal-camera look):
 object   {{"glyph": G, "spot": "what is hidden there, max 14 chars", "label": "object name, max 22 chars"}}
 heatmap  {{"glyph": G, "hot": [x 0-1, y 0-1 where the heat is in the object], "from": "start temp from research e.g. 25°C", "to": "end temp from research", "label": "max 24 chars"}}  - the object heats up in thermal colours, a thermometer counts up
 bimetal  {{"top": "metal that expands more, max 20 chars", "bottom": "metal that expands less, max 20 chars", "from": "temp", "to": "temp", "snapAt": 0.5-0.9, "label": "max 24 chars"}}  - a two-metal strip bends as it heats and SNAPS, opening the circuit (CLICK)
 resistance {{"kind": "ntc|ptc", "tempLabel": "max 10 chars", "resLabel": "max 10 chars", "label": "max 24 chars"}}  - heat goes up, resistance goes down (ntc) or up (ptc)
 particles {{"from": "temp", "to": "temp", "label": "max 24 chars"}}  - molecules move faster as it heats (what heat is)
 graph    {{"shape": "rise|drop|ramp|decay|steps|sine", "freq": 1-4, "label": "max 22 chars", "yLabel": "max 12", "level": 0.3-0.9 (cut-off line, optional), "level_label": "max 12"}}
 formula  {{"text": "the rule, max 24 chars", "sub": "one line, max 50 chars"}}
 uses     {{"items": [3 objects {{"prop": G, "label": "max 18 chars"}}]}}
 limits   {{"items": [2 objects {{"prop": G, "label": "max 16 chars", "sub": "max 20 chars"}}]}}
 card     {{"lines": [2-3 summary lines max 26 chars], "share": "share prompt naming who to send it to, max 30 chars"}}
 Temperatures in from/to must be researched values; leave them empty if the research has none. Graph shapes: rise = warming up, drop = switched off / cut to zero, steps = walking only."""
SCENES = {k: v.replace("{{", "{").replace("}}", "}") for k, v in SCENES.items()}   # inserted as values, not format strings

PROMPT2D = """RESEARCH (verified facts with sources, your ONLY source of numbers and claims):
{research}

WHAT WORKS ON THIS CHANNEL (from our own analytics): {insights}

Write a ~50 second vertical explainer (YouTube Short / Instagram Reel) about: "{topic}"
Channel: Echo Lab 3D, Hindi narration for Indian students and makers. Visual style: {style_desc}

You write the narration as 11-15 short lines (ids s1, s2, ...) and direct 7-10 scenes; a scene starts with the line in its "at"
and lasts until the next scene. Each scene also gets a short on-screen "title" (max 22 chars, Roman Hinglish) for viewers watching
without sound. Build the story from what the topic needs, roughly: hook -> the object and where its sensor hides -> the mechanism
step by step (2-4 scenes, the heart of the video: show WHY it works) -> the rule/number -> real uses -> limits -> share card.
The first scene starts at s1 and must be "object" (or the most striking scene for the hook); the last scene must be "card".

{scenes}
 G (glyph) = {glyphs}

{hooks}

Reply with ONLY a JSON object:
{{
 "title": "short English file title, max 28 chars",
 "hook": "2-5 word on-screen hook for the first second, Roman Hinglish, the surprising word in *stars*",
 "lines": [11-15 objects {{"id": "s1", "say": "{say_rule}", "sub": "{sub_rule}"}}],
 "scenes": [7-10 objects {{"at": "s1", "do": "<scene type>", "title": "max 22 chars", ...that type's fields}}],
 "youtube": {{"title": "YouTube-only title: a SHORT curiosity QUESTION about the everyday object, max 50 chars before #shorts, worded differently from the Instagram caption", "description": "2 lines hook + 4 lines with emojis + subscribe line + 6-8 hashtags incl. #shorts", "tags": ["10-15 search phrases"]}},
 "social": {{"instagram": "Reel caption: first line = the hook with one emoji, 3-4 short lines, a SHARE line naming who to send it to, a save prompt, a comment question, then exactly 5 hashtags", "tiktok": "short caption with 5 hashtags"}}
}}

Rules:
- Each say line max 9 words, short and spoken, total under 125 words: the voice is read at a natural pace, never sped up.
- EVERY number and claim must come from the RESEARCH facts above (same value and unit). No other numbers anywhere
  (scene labels, formula, card). If a beat needs a number the research doesn't have, say it without a number.
- Explain the real mechanism from "how_it_works" and "signal": a viewer should understand WHY, not just WHAT.
- Answer one of the beginner_questions somewhere in the video.
- The last line is the share prompt (who to send it to) + save."""


def scene_texts(spec):
    out = []
    def walk(v):
        if isinstance(v, str):
            out.append(v)
        elif isinstance(v, dict):
            for k, x in v.items():
                if k not in ("do", "at", "shape", "glyph", "prop", "layout", "emitter", "medium", "to", "motion", "mech", "color", "vectors"):
                    walk(x)
        elif isinstance(v, list):
            for x in v:
                walk(x)
    walk(spec.get("scenes", []))
    out += [str(x["nm"]) for x in spec.get("scenes", []) if isinstance(x, dict) and x.get("nm") is not None]
    return out


def write_spec2d(topic, kind, lang, res, style, pick=None):
    import manager
    sys.path.insert(0, str(HERE))
    hindi = lang == "hi"
    ins = {}
    try:
        ins = json.loads((ROOT / "channel" / "analytics" / "insights.json").read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        pass
    glyphs = re.findall(r"'(\w+)'", (PAGE / "src" / "styles" / "glyphs.js").read_text(encoding="utf-8").split("];")[0])
    doc = scenes_for(pick["scenes"]) if style == "compose" else SCENES[style]
    desc = (f"designed for this video: {json.dumps(pick.get('look', {}), ensure_ascii=False)}" if style == "compose" else STYLES[style])
    prompt = PROMPT2D.format(topic=topic, style_desc=desc, scenes=doc, glyphs=" ".join(glyphs),
                             hooks=HOOKS.format(recent=json.dumps([p["hook"] for p in recent_posts(5)], ensure_ascii=False)),
                             insights=json.dumps({k: ins.get(k) for k in ("winningPattern", "doMore", "stopDoing")}, ensure_ascii=False),
                             research=json.dumps(res, ensure_ascii=False, indent=1),
                             say_rule=("natural spoken Hindi in Devanagari; English tech words as pronounced in Devanagari; letter abbreviations spelled letter by letter with spaces (LDR = एल डी आर, LED = एल ई डी); numbers as words" if hindi else "spoken English, numbers as words"),
                             sub_rule=("the same line in Roman Hinglish, numbers as digits, max 44 chars" if hindi else "the same line, numbers as digits, max 44 chars"))
    known = {"object", "card", "formula", "uses", "limits"} | set(re.findall(r"^ (\w+)\s+\{", doc, re.M))
    for attempt in range(3):
        try:
            d = manager.ai_json(prompt, model="sonnet")
            ids = [l.get("id") for l in d.get("lines", [])]
            sc = d.get("scenes", [])
            ok = (11 <= len(ids) <= 16 and ids == [f"s{i + 1}" for i in range(len(ids))] and all(l.get("say") and l.get("sub") for l in d["lines"])
                  and len(sc) >= 5 and sc[0].get("at") == "s1" and sc[-1].get("do") == "card" and all(x.get("at") in ids and x.get("do") in known for x in sc))
            if not ok:
                print(f"  spec attempt {attempt + 1}: bad shape ({len(ids)} lines, scenes {[x.get('do') for x in sc]})")
                continue
            d["style"] = style
            if style == "compose":
                d["look"] = pick.get("look", {})
            bad = unsourced_numbers(d, res, topic)
            if not bad or attempt == 2:
                if bad:
                    print(f"  warning: numbers not in the research: {bad}")
                return d
            print(f"  spec attempt {attempt + 1}: numbers not in the research {bad}; asking again")
            prompt += f"\n\nYour last draft used numbers that are NOT in the research: {bad}. Remove them or use researched values."
        except Exception as e:  # noqa: BLE001
            print(f"  spec attempt {attempt + 1} failed: {e}")
    raise RuntimeError("could not get a valid spec")


# ---------- 2. voice + timings ----------
def voice(spec, lang):
    """Hindi: local Piper "pratham" (offline). Backup / English: Microsoft neural voice through analysis/tts.py."""
    gen = None
    two_d = spec.get("style", "teardown") != "teardown"
    limit = 52 if two_d else 56
    vdir = JOB / "voice"
    vdir.mkdir(parents=True, exist_ok=True)
    if lang == "hi" and not os.environ.get("TD3_VOICE_EDGE"):
        try:
            lj = JOB / "lines.json"
            lj.write_text(json.dumps([{"id": l["id"], "say": l["say"]} for l in spec["lines"]], ensure_ascii=False), encoding="utf-8")
            for length in ("1.05", "1.0", "0.95"):
                run([sys.executable, "-m", "uv", "run", "--python", "3.12", "--with", "piper-tts", "--with", "soundfile", "--with", "soxr", "--with", "numpy",
                     "python", HERE / "tts_piper.py", lj, vdir, "--length", length], cwd=ROOT)
                gen = json.loads((vdir / "durations.json").read_text(encoding="utf-8"))
                total = sum(gen.values())
                print(f"  voice (Piper pratham, local) {total:.1f}s at length {length}")
                if total <= limit:
                    break
        except Exception as e:  # noqa: BLE001
            print(f"  local voice failed ({e}); using the Microsoft voice")
            gen = None
    if gen is None:
        gen = edge_voice(spec, lang)
    t, out = 0.35, []
    gaps = ({x["at"]: .3 for x in spec.get("scenes", []) if x.get("at") != "s1"} if two_d else {"b1": .55, "c1": .55})
    for l in spec["lines"]:
        t += gaps.get(l["id"], 0)
        out.append({"id": l["id"], "t": round(t, 3), "d": round(gen[l["id"]], 3), "sub": l["sub"]})
        t += gen[l["id"]] + 0.27
    return out


def edge_voice(spec, lang):
    scene = ROOT / "app" / "src" / "scenes" / "teardown3"
    scene.mkdir(parents=True, exist_ok=True)
    gen = None
    for rate in ["+6%", "+12%"]:
        cfg = {"engine": "kokoro", "kokoro": ({"voice": "hm_omega", "speed": 1.15, "lang": "hi", "edge": "hi-IN-MadhurNeural", "rate": rate} if lang == "hi"
                                              else {"voice": "am_michael", "speed": 1.1, "lang": "en-us", "edge": "en-US-AndrewNeural", "rate": rate}),
               "lines": {l["id"]: {"text": l["sub"], "say": l["say"]} for l in spec["lines"]}}
        (scene / "voice.json").write_text(json.dumps(cfg, ensure_ascii=False, indent=2), encoding="utf-8")
        run([sys.executable, "-m", "uv", "run", "--python", "3.12", "--with", "kokoro-onnx", "--with", "soundfile", "--with", "edge-tts", "python", "analysis/tts.py", "teardown3"], cwd=ROOT)
        gen = json.loads((scene / "voice.gen.json").read_text(encoding="utf-8"))["kokoro"]
        total = sum(gen.values())
        print(f"  voice (Microsoft) {total:.1f}s at {rate}")
        if total <= 56:
            break
    vdir = JOB / "voice"
    for l in spec["lines"]:
        shutil.copy(ROOT / "app" / "public" / "voice" / "teardown3" / "kokoro" / f"{l['id']}.wav", vdir / f"{l['id']}.wav")
    return gen


# ---------- 3. render ----------
def ensure_tools():
    if not (HERE / "node_modules" / "three").exists():
        run(["npm", "install", "--no-audit", "--no-fund", "--loglevel=error"], cwd=HERE, shell=os.name == "nt")
    run(["node", "node_modules/playwright-core/cli.js", "install", "chromium-headless-shell"], cwd=HERE)
    h = PAGE / "hdri" / "studio.hdr"
    if not h.exists():
        h.parent.mkdir(parents=True, exist_ok=True)
        run(["curl", "-sSL", "-o", h, HDRI])


def gh(args, ok=False):
    r = subprocess.run(["gh", *args], capture_output=True, text=True, cwd=ROOT)
    if r.returncode and not ok:
        raise RuntimeError(f"gh {' '.join(args[:3])}: {(r.stderr or r.stdout)[:300]}")
    return r.stdout if r.returncode == 0 else ""


def render_cloud(parts, out):
    """Split the frames over N parallel GitHub runs (teardown-part.yml), then join them."""
    job = str(int(time.time()))
    tgz = ROOT / "out" / f"td3-{job}.tgz"
    tgz.parent.mkdir(parents=True, exist_ok=True)
    with tarfile.open(tgz, "w:gz") as tf:
        tf.add(JOB, arcname="job")
    if not gh(["release", "view", "renders"], ok=True):
        gh(["release", "create", "renders", "--title", "Render parts (temporary)", "--notes", "Scratch space for split cloud renders.", "--prerelease"])
    gh(["release", "upload", "renders", str(tgz), "--clobber"])
    for k in range(parts):
        gh(["workflow", "run", "teardown-part.yml", "-f", f"job={job}", "-f", f"part={k}", "-f", f"parts={parts}"])
    print(f"  dispatched {parts} parts (job {job})", flush=True)
    names = [f"td3-{job}-part-{k}.mp4" for k in range(parts)]
    t0, retried = time.time(), False
    retried_parts, crash_count = set(), {}
    while True:
        have = set(a["name"] for a in json.loads(gh(["release", "view", "renders", "--json", "assets"], ok=True) or '{"assets":[]}')["assets"])
        got = [n for n in names if n in have]
        print(f"  {len(got)}/{parts} parts ({(time.time() - t0) / 60:.0f} min)", flush=True)
        if len(got) == parts:
            break
        # a part that crashed is retried once at once; a second crash stops the video (no 3-hour wait)
        runs = json.loads(gh(["run", "list", "--workflow", "teardown-part.yml", "-L", "60", "--json", "displayTitle,conclusion"], ok=True) or "[]")
        failed = {int(m.group(1)) for r in runs if r.get("conclusion") == "failure" and f"({job})" in r["displayTitle"]
                  for m in [re.search(r"part (\d+)/", r["displayTitle"])] if m}
        failed -= {k for k, n in enumerate(names) if n in have}
        for k in failed - retried_parts:
            print(f"  part {k} crashed; retrying it once", flush=True)
            gh(["workflow", "run", "teardown-part.yml", "-f", f"job={job}", "-f", f"part={k}", "-f", f"parts={parts}"])
            retried_parts.add(k)
            crash_count[k] = crash_count.get(k, 0) + 1
        if any(sum(1 for r in runs if r.get("conclusion") == "failure" and f"({job})" in r["displayTitle"] and f"part {k}/" in r["displayTitle"]) >= 2 for k in failed):
            raise RuntimeError("a render part crashed twice (see the Teardown part runs)")
        if time.time() - t0 > 110 * 60 and not retried:
            for k, n in enumerate(names):
                if n not in have:
                    gh(["workflow", "run", "teardown-part.yml", "-f", f"job={job}", "-f", f"part={k}", "-f", f"parts={parts}"])
            retried = True
        if time.time() - t0 > 200 * 60:
            raise RuntimeError("render parts did not arrive")
        time.sleep(60)
    tmp = ROOT / "out" / f"td3-{job}"
    tmp.mkdir(parents=True, exist_ok=True)
    for n in names:
        gh(["release", "download", "renders", "-p", n, "-D", str(tmp), "--clobber"])
    (tmp / "list.txt").write_text("\n".join(f"file '{(tmp / n).as_posix()}'" for n in names), encoding="utf-8")
    run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", tmp / "list.txt", "-c", "copy", out])
    for n in names + [tgz.name]:
        gh(["release", "delete-asset", "renders", n, "-y"], ok=True)


def main():
    argv = sys.argv[1:]
    get = lambda k, d=None: argv[argv.index(k) + 1] if k in argv else d
    lang, kind = get("--lang", "hi"), get("--kind", "generic")
    parts = int(get("--parts", os.environ.get("TD3_PARTS", "10") if CLOUD else "0"))
    skip = {get(k) for k in ("--lang", "--kind", "--spec", "--parts", "--style")}
    topic = " ".join(a for a in argv if not a.startswith("--") and a not in skip).strip()
    t0 = time.time()
    shutil.rmtree(JOB, ignore_errors=True)
    JOB.mkdir(parents=True)

    step(f"research & storyboard: \"{topic}\" ({kind}, Claude)")
    res = {}
    if get("--spec"):
        spec = json.loads(Path(get("--spec")).read_text(encoding="utf-8"))
    else:
        res = research(topic, kind)
        (JOB / "research.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
        forced = get("--style") or os.environ.get("TD3_STYLE")
        pick = {"style": forced} if forced else choose_style(topic, kind, res)
        style = pick["style"]
        step(f"storyboard (script from the research, {'look: ' + pick['look'].get('badge', '') if style == 'compose' else 'style: ' + style})")
        spec = write_spec2d(topic, kind, lang, res, style, pick) if style != "teardown" else write_spec(topic, kind, lang, res)
    spec.setdefault("style", "teardown")
    two_d = spec["style"] != "teardown"
    if two_d and parts:
        parts = min(parts, 3)   # 2D canvas frames are fast: fewer cloud runners
    spec["kind"] = kind if kind in KINDS else "generic"
    spec.setdefault("hook", "")
    print(f"  {spec.get('youtube', {}).get('title') or spec.get('title')}")

    step("voice (local Hindi: Piper pratham)")
    spec["lines"] = voice(spec, lang)
    (JOB / "spec.json").write_text(json.dumps(spec, ensure_ascii=False, indent=1), encoding="utf-8")

    step("3D model + drawings (render tools)" if not two_d else f"{spec['style']} scenes (render tools)")
    ensure_tools()
    run(["node", "core/render/events.mjs", "page", "--size", "1080x1920"], cwd=HERE)
    if "--stills" in argv:   # review frames only: page/stills/s_<t>.jpg
        ev = json.loads((PAGE / "events.json").read_text(encoding="utf-8"))
        L = {l["id"]: l["t"] for l in spec["lines"]}
        if two_d:
            ts = [1.0] + [round(L[x["at"]] + 1.6, 2) for x in spec["scenes"][1:]] + [round(ev["dur"] - .8, 2)]
            run(["node", "core/render/still.mjs", "page", *map(str, ts), "--size", "1080x1920", "--prefix", "s_"], cwd=HERE)
            return
        ts = [1.5] + [round(L[i] + 1.6, 2) for i in ("a2", "a3", "a5", "a6", "b1", "b3", "b5", "b6", "c1", "c2", "c3", "c4")] + [round(ev["dur"] - 1.2, 2)]
        run(["node", "core/render/still.mjs", "page", *map(str, ts), "--size", "1080x1920", "--prefix", "s_"], cwd=HERE)
        return
    name = slug(spec.get("title") or topic)
    out_dir = ROOT / "out" / "auto"
    out_dir.mkdir(parents=True, exist_ok=True)
    video = ROOT / "out" / f"td3-{name}.video.mp4"

    step(f"render ({'cloud, ' + str(parts) + ' parts' if parts else 'this machine'})")
    if parts:
        render_cloud(parts, video)
    else:
        run(["node", "render.mjs", "--workers", get("--workers", "3"), "--out", video], cwd=HERE)

    step("sound + master")
    run([sys.executable, "-m", "uv", "run", "--python", "3.12", "--with", "numpy", "--with", "scipy", "--with", "soundfile", "--with", "soxr", "python", HERE / "mix.py"], cwd=HERE)
    final = out_dir / f"{name}.mp4"
    run(["sh", "core/render/mux.sh", video, PAGE / "out" / "mix.wav", final, "24", "1"], cwd=HERE)
    cues = [{"t0": round(l["t"] - .05, 3), "t1": round(min(spec["lines"][i + 1]["t"] - .06 if i + 1 < len(spec["lines"]) else 99, max(l["t"] + l["d"] + .6, l["t"] + 1.8)), 3), "text": l["sub"]} for i, l in enumerate(spec["lines"])]
    (PAGE / "out" / "cues.json").write_text(json.dumps(cues, ensure_ascii=False), encoding="utf-8")
    run([sys.executable, "core/render/srt.py", PAGE / "out" / "cues.json", out_dir / f"{name}.srt"], cwd=HERE)

    step("youtube upload")
    yt = spec.get("youtube") or {}
    srcs = []
    for f in res.get("facts", []):
        u = str(f.get("source", ""))
        if u.startswith("http") and u not in srcs:
            srcs.append(u)
    desc = (yt.get("description") or "") + ("\n\nSources:\n" + "\n".join(srcs[:4]) if srcs else "")
    meta = {"file": f"out/auto/{name}.mp4", "title": (yt.get("title") or spec.get("title") or topic)[:100],
            "description": desc[:4900], "sources": srcs, "tags": yt.get("tags") or [topic], "categoryId": "28", "language": lang, "privacy": "private",
            "playlist": {"title": "Sensor Ki Kahani: Shorts", "description": "Quick animated explainers."},
            "coverMs": 9000, "thumbText": spec["lines"][0]["sub"], "format": "teardown3", "style": spec["style"], **({"look": spec["look"]} if spec.get("look") else {}), "captions": f"out/auto/{name}.srt",
            **({"social": spec["social"]} if spec.get("social") else {})}
    mp = ROOT / "channel" / "videos" / f"td3-{name}.json"
    mp.write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"  {meta['title']}\n  metadata: channel/videos/{mp.name}")
    if "--upload" in argv:
        import youtube
        youtube.cmd_upload(f"channel/videos/{mp.name}")
    print(f"\nDONE in {(time.time() - t0) / 60:.1f} min -> {final}")


if __name__ == "__main__":
    main()
