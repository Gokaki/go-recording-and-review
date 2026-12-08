"""Reviewed board observations and genuine game records to KataGo analysis JSON.

Coordinates: logical top-left, row-major; 0 empty, 1 black, 2 white,
-1 unresolved. The command writes one JSON request per line.
"""
from __future__ import annotations

import argparse
import json
import math
import os
from pathlib import Path

COLUMNS = "ABCDEFGHJKLMNOPQRST"
KO_RULES = {"chinese": "simple", "japanese": "simple", "korean": "simple",
            "chinese-kgs": "positional", "chinese-ogs": "positional",
            "aga": "situational"}


def _integer(value, label):
    if type(value) is not int:
        raise ValueError(f"{label} must be an integer")
    return value


def board_size(value):
    if _integer(value, "board_size") not in (9, 13, 19):
        raise ValueError("This prototype supports 9, 13 and 19 lines")
    return value


def gtp(row, col, size):
    board_size(size)
    _integer(row, "row"); _integer(col, "col")
    if not (0 <= row < size and 0 <= col < size):
        raise ValueError("Point lies outside the board")
    return COLUMNS[col] + str(size - row)


def point(location, size):
    board_size(size)
    if location == "pass":
        return None
    if not isinstance(location, str) or len(location) < 2:
        raise ValueError("Expected a GTP point or pass")
    if location[0] not in COLUMNS[:size] or not location[1:].isascii() or not location[1:].isdigit():
        raise ValueError("Invalid GTP point")
    row = size - int(location[1:])
    col = COLUMNS.index(location[0])
    if gtp(row, col, size) != location:
        raise ValueError("Use a canonical GTP point")
    return row * size + col


def flat_board(values, size):
    if not isinstance(values, list) or len(values) != size * size:
        raise ValueError("Expected one state for every intersection")
    if any(type(v) is not int or v not in (0, 1, 2) for v in values):
        raise ValueError("Review unresolved intersections before analysis")
    return tuple(values)


def neighbours(index, size):
    row, col = divmod(index, size)
    return [r * size + c for r, c in ((row-1, col), (row+1, col),
                                     (row, col-1), (row, col+1))
            if 0 <= r < size and 0 <= c < size]


def group(board, index, size):
    stones, liberties, todo = set(), set(), [index]
    color = board[index]
    while todo:
        p = todo.pop()
        if p in stones:
            continue
        stones.add(p)
        for q in neighbours(p, size):
            if board[q] == 0:
                liberties.add(q)
            elif board[q] == color and q not in stones:
                todo.append(q)
    return stones, liberties


def check_setup(board, size):
    checked = set()
    for i, color in enumerate(board):
        if color and i not in checked:
            stones, liberties = group(board, i, size)
            if not liberties:
                raise ValueError("Initial setup contains a group without liberties")
            checked.update(stones)


def base_request(query_id, size, rules, komi, player, reviewed):
    board_size(size)
    if reviewed is not True:
        raise ValueError("Confirm the board or game record before exporting analysis")
    if not isinstance(query_id, str) or not query_id:
        raise ValueError("query_id must be a nonempty string")
    if not isinstance(rules, str) or rules not in KO_RULES:
        raise ValueError("Select a rule set supported by this prototype")
    if type(komi) not in (int, float) or not -400 <= komi <= 400 or not math.isfinite(komi) or (2 * komi) % 1:
        raise ValueError("komi must be an integer or half-integer in [-400, 400]")
    if player not in ("B", "W"):
        raise ValueError("Confirm which player moves next")
    return {"id": query_id, "boardXSize": size, "boardYSize": size,
            "rules": rules, "komi": komi, "initialPlayer": player}


def setup_pairs(board, size):
    return [["B" if color == 1 else "W", gtp(*divmod(i, size), size)]
            for i, color in enumerate(board) if color]


def snapshot_request(observation, query_id="position"):
    if not isinstance(observation, dict):
        raise ValueError("Observation must be an object")
    size = board_size(observation.get("board_size"))
    if observation.get("coordinate_system") != "top-left-row-major":
        raise ValueError("Confirm the logical board orientation")
    board = flat_board(observation.get("states"), size)
    known = observation.get("known")
    if "known" in observation and (not isinstance(known, list) or len(known) != size*size or any(v is not True for v in known)):
        raise ValueError("All intersections must be known for a complete-position request")
    check_setup(board, size)
    request = base_request(query_id, size, observation.get("rules"), observation.get("komi"),
                           observation.get("player_to_move"), observation.get("reviewed"))
    request.update(initialStones=setup_pairs(board, size), moves=[])
    return request


def replay(initial, moves, size, initial_player, rules):
    """Replay placements, captures, passes and the selected ko restriction."""
    board, expected, simple_ko = tuple(initial), initial_player, None
    positions = {board}
    situations = {(board, expected)}
    boards = [board]
    if not isinstance(moves, list):
        raise ValueError("moves must be an ordered list")
    for number, move in enumerate(moves, 1):
        if not isinstance(move, list) or len(move) != 2:
            raise ValueError(f"Move {number}: expected [player, location]")
        color, location = move
        if color != expected:
            raise ValueError(f"Move {number}: wrong player; check passes and setup")
        index = point(location, size)
        next_player = "W" if color == "B" else "B"
        if index is None:
            simple_ko = None
        else:
            if board[index]:
                raise ValueError(f"Move {number}: occupied intersection")
            if KO_RULES[rules] == "simple" and index == simple_ko:
                raise ValueError(f"Move {number}: immediate ko recapture")
            changed = list(board)
            stone = 1 if color == "B" else 2
            changed[index] = stone
            captured = set()
            for other in neighbours(index, size):
                if changed[other] == 3 - stone:
                    stones, liberties = group(changed, other, size)
                    if not liberties:
                        captured.update(stones)
            for other in captured:
                changed[other] = 0
            own, liberties = group(changed, index, size)
            if not liberties:
                raise ValueError(f"Move {number}: suicide is illegal under selected rules")
            result = tuple(changed)
            if KO_RULES[rules] == "positional" and result in positions:
                raise ValueError(f"Move {number}: positional superko")
            if KO_RULES[rules] == "situational" and (result, next_player) in situations:
                raise ValueError(f"Move {number}: situational superko")
            simple_ko = next(iter(captured)) if len(captured) == len(own) == len(liberties) == 1 else None
            board = result
        expected = next_player
        positions.add(board); situations.add((board, expected)); boards.append(board)
    return board, expected, boards


def history_request(record, query_id="game", analyze_turns=None):
    if not isinstance(record, dict):
        raise ValueError("Game record must be an object")
    size = board_size(record.get("board_size"))
    if record.get("coordinate_system") != "top-left-row-major":
        raise ValueError("Confirm the logical board orientation")
    initial = flat_board(record.get("initial_states"), size)
    check_setup(initial, size)
    request = base_request(query_id, size, record.get("rules"), record.get("komi"),
                           record.get("initial_player"), record.get("reviewed"))
    moves = record.get("moves")
    final, next_player, _ = replay(initial, moves, size, request["initialPlayer"], request["rules"])
    if "current_states" in record and flat_board(record["current_states"], size) != final:
        raise ValueError("Move history does not reproduce the recorded final position")
    if "player_to_move" in record and record["player_to_move"] != next_player:
        raise ValueError("Move history and player_to_move disagree")
    request.update(initialStones=setup_pairs(initial, size), moves=[list(m) for m in moves])
    if analyze_turns is not None:
        if not isinstance(analyze_turns, list) or not analyze_turns or any(type(t) is not int or not 0 <= t <= len(moves) for t in analyze_turns):
            raise ValueError("analyze_turns must list existing positions in the game")
        request["analyzeTurns"] = sorted(set(analyze_turns))
    return request


def json_line(request):
    return json.dumps(request, ensure_ascii=True, allow_nan=False, separators=(",", ":")) + "\n"


def history_sgf(record):
    """Write SGF FF[4] after validating the supplied chronological record."""
    q = history_request(record)
    n = q["boardXSize"]
    def sgf_point(location):
        i = point(location, n)
        if i is None:
            return ""
        row, col = divmod(i, n)
        return chr(97+col) + chr(97+row)
    text = f'(;GM[1]FF[4]CA[UTF-8]SZ[{n}]KM[{q["komi"]}]RU[{q["rules"]}]PL[{q["initialPlayer"]}]'
    for color, prop in (("B", "AB"), ("W", "AW")):
        stones = [f'[{sgf_point(loc)}]' for c, loc in q["initialStones"] if c == color]
        if stones:
            text += prop + "".join(stones)
    for color, loc in q["moves"]:
        text += f';{color}[{sgf_point(loc)}]'
    return text + ')\n'


def read_json(path):
    def pairs(items):
        result = {}
        for key, value in items:
            if key in result:
                raise ValueError(f"Duplicate JSON key: {key}")
            result[key] = value
        return result
    def constant(value):
        raise ValueError(f"Invalid JSON number: {value}")
    return json.loads(Path(path).read_text(encoding="utf-8"), object_pairs_hook=pairs,
                      parse_constant=constant)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("snapshot", "history"))
    parser.add_argument("input", type=Path)
    parser.add_argument("--id", default="reviewed-position")
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    if args.out and (args.out.resolve() == args.input.resolve() or
                     (args.out.exists() and args.input.exists() and os.path.samefile(args.out, args.input))):
        parser.error("Choose an output file separate from the source observation")
    record = read_json(args.input)
    request = snapshot_request(record, args.id) if args.mode == "snapshot" else history_request(record, args.id)
    text = json_line(request)
    if args.out:
        args.out.write_text(text, encoding="utf-8")
    else:
        print(text, end="")


if __name__ == "__main__":
    main()
