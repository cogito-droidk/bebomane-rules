#!/usr/bin/env python3
"""
bebomane-rules animation & schema validator.
Run after every rules.json / app.js edit before building bebomane-rules.zip.
"""
import json
import math
import re
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
RULES_PATH = BASE_DIR / "rules.json"
APP_JS_PATH = BASE_DIR / "app.js"
MANIFEST_PATH = BASE_DIR / "manifest.json"

# Cases where scenes intentionally jump between distinct examples or camera views
SCENE_CHANGE_WHITELIST = {
    ("dead_ball_basics", "dead_ball_types"),
    ("substitution_rules", "pinch_hitter_runner"),
    ("tball_game_flow", "tball_carryover"),
    ("toss_court_and_10", "toss_setup"),
    ("count_mistake_continue", "count_fix_before_next"),
    ("count_mistake_continue", "count_too_late"),
    ("umpire_check_swing_appeal", "check_swing_right"),
    ("umpire_check_swing_appeal", "check_swing_left"),
    ("base_running_speed", "br_banana_curve"),
    ("base_running_speed", "br_first_base_types"),
    ("positions_numbers", "positions_9"),
}

# Intentional wild-throw / interference / out-of-bounds throw endpoints without receiver
THROW_NO_RECEIVER_WHITELIST = {
    ("three_foot_lane_first", "lane_interference"),
    ("second_to_home_baserunning", "r2_error_overthrow"),
    ("bench_touch_before_dead_line", "bench_pickup_wild_throw"),
    ("umpire_check_swing_appeal", "check_swing_right"),
    ("umpire_check_swing_appeal", "check_swing_left"),
    ("rundown_rotation", "rundown_basic"),
}


def dist(a, b):
    return math.hypot(a["x"] - b["x"], a["y"] - b["y"])


def main():
    errors = []
    warnings = []

    # 1. JSON syntax
    try:
        rules = json.loads(RULES_PATH.read_text(encoding="utf-8"))
        json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    except Exception as e:
        print(f"[FATAL] JSON parse error: {e}")
        return 1

    app_js = APP_JS_PATH.read_text(encoding="utf-8")
    topic_ids = {t["id"] for t in rules.get("topics", [])}

    # 2. Quiz topicId integrity
    quiz_ids = re.findall(r"topicId:\s*'([^']+)'", app_js)
    for qid in quiz_ids:
        if qid not in topic_ids:
            errors.append(f"[QUIZ] Missing topicId referenced in QUIZ_BANK: {qid}")

    # 3. Topic / Case / Step animation checks
    circled_nums = ["①", "②", "③", "④", "⑤", "⑥", "⑦"]

    for t in rules.get("topics", []):
        tid = t["id"]
        for c in t.get("cases", []):
            cid = c["id"]
            if c.get("canvasType", "FIELD") == "SCORE_CELL":
                for idx, s in enumerate(c.get("steps", [])):
                    sc = s.get("scoreCell")
                    if not isinstance(sc, dict) or not isinstance(sc.get("cells"), list) or len(sc["cells"]) == 0:
                        errors.append(f"[{tid}/{cid} Step{idx + 1}] SCORE_CELL missing non-empty scoreCell.cells")
                continue
            if c.get("canvasType", "FIELD") != "FIELD":
                continue
            steps = c.get("steps", [])
            is_scene_change = (tid, cid) in SCENE_CHANGE_WHITELIST or c.get("sceneChange")

            prev_fielders = None
            seen_runners = set()

            for idx, s in enumerate(steps):
                step_tag = f"[{tid}/{cid} Step{idx + 1}]"
                actors = s.get("actors", [])
                fielders = [a for a in actors if a.get("role") in ("FIELDER", "PITCHER")]
                runners = [a for a in actors if a.get("role") in ("RUNNER", "BATTER")]
                bp = s.get("ballPath") or []
                bstyle = s.get("ballStyle", "NONE")

                # 3a. BSO schema keys
                bso = s.get("bso")
                if isinstance(bso, dict):
                    bad_keys = [k for k in bso.keys() if k not in ("balls", "strikes", "outs")]
                    if bad_keys:
                        errors.append(f"{step_tag} Invalid bso keys: {bad_keys}")

                # 3b. Step title circled numbering check
                title = s.get("title", "")
                if idx < len(circled_nums) and title and title[0] in circled_nums:
                    if title[0] != circled_nums[idx]:
                        warnings.append(f"{step_tag} Title starts with {title[0]} instead of {circled_nums[idx]}: {title}")

                # 3c. Batted ball at Step 1 must have a batter near home
                if idx == 0 and not is_scene_change:
                    if bstyle in ("GROUND", "FLY", "LINE") and len(bp) >= 2 and dist(bp[0], {"x": 0.5, "y": 0.84}) < 0.08:
                        near_home = [
                            a for a in actors
                            if a.get("role") in ("BATTER", "RUNNER") and dist(a["position"], {"x": 0.5, "y": 0.84}) < 0.13
                        ]
                        if not near_home:
                            errors.append(f"{step_tag} Batted ball ({bstyle}) starts near home without batter at home box")

                # 3d. PITCH must have pitcher and catcher
                if bstyle == "PITCH" and len(bp) >= 2 and not is_scene_change:
                    has_p = any(a.get("role") == "PITCHER" or "投" in a.get("label", "") for a in fielders)
                    has_c = any("捕" in a.get("label", "") or a["id"] == "c" for a in fielders)
                    if not (has_p and has_c):
                        errors.append(f"{step_tag} PITCH missing battery (pitcher={has_p}, catcher={has_c})")

                # 3e. THROW start/end must have fielders (unless whitelisted wild throw)
                if bstyle == "THROW" and len(bp) >= 2 and (tid, cid) not in THROW_NO_RECEIVER_WHITELIST:
                    start_pt, end_pt = bp[0], bp[-1]
                    min_thrw = min((dist(start_pt, f["position"]) for f in fielders), default=999)
                    if min_thrw > 0.10:
                        errors.append(f"{step_tag} THROW start {start_pt} has no fielder nearby (minDist={min_thrw:.3f})")
                    in_play_end = 0.15 <= end_pt["x"] <= 0.85 and 0.15 <= end_pt["y"] <= 0.92
                    if in_play_end:
                        min_recv = min((dist(end_pt, f["position"]) for f in fielders), default=999)
                        if min_recv > 0.085:
                            errors.append(f"{step_tag} THROW end {end_pt} has no receiver nearby (minDist={min_recv:.3f})")

                # 3f. Throw-before-safe timing contradiction
                if bstyle == "THROW" and len(bp) >= 2 and idx + 1 < len(steps):
                    end_pt = bp[-1]
                    next_s = steps[idx + 1]
                    next_txt = (next_s.get("title", "") + " " + next_s.get("statusBadge", "") + " " + next_s.get("description", ""))
                    if any(w in next_txt for w in ("セーフ", "成功", "生還", "間に合")):
                        for r in runners:
                            if dist(r["position"], end_pt) > 0.06:
                                nr = next((a for a in next_s.get("actors", []) if a["id"] == r["id"]), None)
                                if nr and dist(nr["position"], end_pt) <= 0.06 and not nr.get("isOut"):
                                    errors.append(
                                        f"{step_tag} -> Step{idx + 2} Throw arrives before runner {r['label']} reaches base for SAFE/SCORE"
                                    )

                # 3g. Fielder disappearing / runner suddenly appearing
                if not is_scene_change:
                    cur_f_ids = {f["id"] for f in fielders}
                    if prev_fielders is not None:
                        for pid, plabel in prev_fielders.items():
                            if pid not in cur_f_ids:
                                errors.append(f"{step_tag} Fielder {plabel}({pid}) disappeared mid-play")
                    prev_fielders = {f["id"]: f["label"] for f in fielders}

                    if idx > 0:
                        for r in runners:
                            if r["id"] not in seen_runners:
                                errors.append(f"{step_tag} Runner/Batter {r['label']}({r['id']}) suddenly appeared mid-play")
                    seen_runners.update(r["id"] for r in runners)


    valid_ball_styles = {"NONE", "PITCH", "GROUND", "FLY", "THROW"}
    for t in rules.get("topics", []):
        for c in t.get("cases", []):
            for idx, s in enumerate(c.get("steps", [])):
                bs = s.get("ballStyle", "NONE")
                if bs not in valid_ball_styles:
                    errors.append(f"{t.get('id')}/{c.get('id')}/Step{idx+1} invalid ballStyle: {bs}")

    # 4. Stray English position abbreviations in Japanese prose
    import re as _re
    _pos_pat = _re.compile(r'(?<![A-Za-z0-9_])(SS|CF|LF|RF|1B|2B|3B)(?![A-Za-z0-9_])')
    def _scan_pos(obj, path):
        if isinstance(obj, dict):
            for k, v in obj.items():
                if k in ('id', 'category', 'role', 'canvasType', 'ballStyle', 'highlight', 'verdictTone', 'statusTone', 'filterTags'):
                    continue
                _scan_pos(v, f"{path}.{k}")
        elif isinstance(obj, list):
            for i, v in enumerate(obj):
                _scan_pos(v, f"{path}[{i}]")
        elif isinstance(obj, str):
            cleaned = obj.replace('カウント 3B', '').replace('3B-2S', '').replace('二塁打（2B）', '')
            hits = _pos_pat.findall(cleaned)
            if hits:
                errors.append(f"{path} contains English position abbreviation(s): {hits}")
    for t in rules.get("topics", []):
        _scan_pos(t, t.get('id', '?'))

    # 5. Runner cutting straight across infield center without curvePath
    def _pt_seg_dist(px, py, x1, y1, x2, y2):
        dx, dy = x2 - x1, y2 - y1
        if dx == 0 and dy == 0:
            return math.hypot(px - x1, py - y1)
        t_val = max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)))
        return math.hypot(px - (x1 + t_val * dx), py - (y1 + t_val * dy))

    for t in rules.get("topics", []):
        for c in t.get("cases", []):
            if c.get("canvasType", "FIELD") != "FIELD":
                continue
            steps_list = c.get("steps", [])
            for idx in range(1, len(steps_list)):
                prev_map = {a["id"]: a for a in steps_list[idx - 1].get("actors", [])}
                for a in steps_list[idx].get("actors", []):
                    if a.get("role") not in ("RUNNER", "BATTER") or a.get("curvePath"):
                        continue
                    pa = prev_map.get(a["id"])
                    if not pa:
                        continue
                    p1, p2 = pa["position"], a["position"]
                    if math.hypot(p2["x"] - p1["x"], p2["y"] - p1["y"]) < 0.15:
                        continue
                    if _pt_seg_dist(0.50, 0.58, p1["x"], p1["y"], p2["x"], p2["y"]) < 0.11:
                        errors.append(
                            f"{t.get('id')}/{c.get('id')}/Step{idx+1} Runner {a.get('label')}({a.get('id')}) cuts across infield without curvePath"
                        )

    # 6. Covering map schema check (rules.json["covering"])
    covering = rules.get("covering")
    if covering is not None:
        role_meta = covering.get("roleMeta") if isinstance(covering, dict) else None
        home_pos = covering.get("homePos") if isinstance(covering, dict) else None
        presets = covering.get("presets") if isinstance(covering, dict) else None
        if not isinstance(role_meta, dict) or not isinstance(home_pos, dict) or not isinstance(presets, list):
            errors.append("[COVERING] covering must contain roleMeta (dict), homePos (dict), and presets (list)")
        else:
            if len(home_pos) != 9:
                errors.append(f"[COVERING] homePos should have 9 positions, found {len(home_pos)}")
            for pr in presets:
                pid = pr.get("id", "<unknown>")
                moves = pr.get("moves", {})
                for pos_id in home_pos.keys():
                    mv = moves.get(pos_id)
                    if not isinstance(mv, dict):
                        errors.append(f"[COVERING/{pid}] Missing move for position '{pos_id}'")
                        continue
                    if mv.get("role") not in role_meta:
                        errors.append(f"[COVERING/{pid}/{pos_id}] Invalid role: {mv.get('role')}")
                    to = mv.get("to") or {}
                    if not (0.0 <= to.get("x", -1) <= 1.0 and 0.0 <= to.get("y", -1) <= 1.0):
                        errors.append(f"[COVERING/{pid}/{pos_id}] Out-of-range coordinate: {to}")

    # 7. Version sync check across index.html (chip & query) and sw.js
    _app_dir = Path(__file__).resolve().parent.parent
    _html_txt = (_app_dir / "index.html").read_text(encoding="utf-8")
    _sw_txt = (_app_dir / "sw.js").read_text(encoding="utf-8")
    _m_chip = _re.search(r'class="app-version-chip"[^>]*>v(\d+)<', _html_txt)
    _m_sw = _re.search(r'bebomane-rules-v(\d+)', _sw_txt)
    if _m_chip and _m_sw and _m_chip.group(1) != _m_sw.group(1):
        errors.append(f"Version mismatch: index.html chip v{_m_chip.group(1)} != sw.js v{_m_sw.group(1)}")

    print(f"Validated {len(topic_ids)} topics & {len(quiz_ids)} quiz items.")
    if warnings:
        print(f"Warnings ({len(warnings)}):")
        for w in warnings:
            print("  WARN:", w)
    if errors:
        print(f"Errors ({len(errors)}):")
        for e in errors:
            print("  ERR :", e)
        return 1
    print("ALL CHECKS PASSED (0 errors)!")
    return 0


if __name__ == "__main__":
    sys.exit(main())
