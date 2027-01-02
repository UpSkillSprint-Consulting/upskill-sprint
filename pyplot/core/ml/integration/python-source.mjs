// The Python that every export shares. It is fixed text: nothing from a project is ever put into it. Project settings go into one dictionary,
// written as plain values. The rules here follow the data, repeat and split code of ML Studio, and tests compare the two on the same data.
const text=(strings)=>strings.raw[0].replace(/^\n/,'').trimEnd()+'\n';

/**
 * The end of the first cell. A cell with a missing quote or bracket never starts, so nothing in it can end the run before it. Jupyter still tells
 * afterwards that such a cell failed, whichever cell it was. In the script this does nothing: Python does not start a file that it cannot read.
 */
export const WATCH=text`
# A notebook keeps what it made. A cell that Python cannot read, such as one with a missing quote, ends the run too.
if "get_ipython" in globals() and "end_run" not in globals():
    def end_run(result):
        if result.error_before_exec is not None:
            COMPLETED.clear()
            if "forget_from" in globals():
                forget_from(0)

    get_ipython().events.register("post_run_cell", end_run)
`;
export const CHECK=text`
import base64
import csv
import hashlib
import io
import json
import math
import re
import struct
import sys
from datetime import date, datetime, time, timezone
from decimal import Decimal
from importlib.metadata import PackageNotFoundError, version
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


class DataProblem(SystemExit):
    """The analysis stops with a plain message. Nothing is guessed or repaired."""


def check_environment():
    missing, other = [], []
    for name, wanted in ANALYSIS["packages"].items():
        try:
            found = version(name)
        except PackageNotFoundError:
            missing.append(name)
            continue
        if found != wanted:
            other.append(f"{name} {found} (tested with {wanted})")
    if missing:
        raise DataProblem("These packages are not installed: " + ", ".join(missing) + ". Run: python -m pip install -r requirements.txt")
    if other:
        message = "Other package versions than the tested ones: " + ", ".join(other)
        if ANALYSIS["mode"] == "replay" and not ALLOW_OTHER_VERSIONS:
            raise DataProblem(message + ". An exact replay needs the versions in requirements.txt. Set ALLOW_OTHER_VERSIONS = True to try anyway.")
        print("Note:", message)


# What each step makes. It is thrown away when the step, or one before it, starts again.
MADE = {"Read the data": ["SOURCE", "HEADER", "ROWS", "PLACES", "VALUES"],
        "Choose the rows": ["ROLES", "POLICIES", "CELLS", "HIDDEN", "USED", "LEFT_OUT", "SETS", "REMOVED", "TARGET", "TABLE", "NUMERIC", "CATEGORY", "saved"],
        "Final test and folds": ["SPLIT", "plan", "units"],
        "Compare the combinations": ["TRIALS", "GUESSES", "RESULT", "FINAL_MODEL", "RECORDED", "DIFFERENCES", "model", "guesses", "scores"],
        "Final test": ["guess", "repeated"],
        "Charts": ["CHARTS"],
        "Save the results": ["SNAPSHOT", "FIGURES", "MISSING_CHARTS", "COMPARED", "made", "saved_text"]}


def settings_now():
    """Everything in the first cell, as one hash."""
    return hashlib.sha256(repr([ANALYSIS, DATA_PATH, INPUT_FORMAT, SHEET_NAME, CSV_DELIMITER, CSV_ENCODING, NUMBER_FORMAT, HEADER_ROW, OUTPUT_DIR,
                                RUN_FINAL_TEST, ALLOW_OTHER_VERSIONS, HIDDEN_ROWS_REMOVED]).encode("utf-8", "surrogatepass")).hexdigest()


def source_now():
    try:
        return hashlib.sha256(Path(DATA_PATH).read_bytes()).hexdigest()
    except OSError:
        return None


def remove_saved():
    """Results of an earlier run would look like those of this one if it stops halfway."""
    for name in ["results.json"] + [f"chart-{entry['id']}{kind}" for entry in ANALYSIS["charts"] for kind in (".json", ".html")]:
        (FOLDER / name).unlink(missing_ok=True)


def forget_from(place):
    """Throws away what this step and all later ones made, and the saved results."""
    del COMPLETED[place:]
    for later in STEPS[place:]:
        for name in MADE.get(later, []):
            globals().pop(name, None)
    remove_saved()


def begin_step(step):
    """Starts a step only if every step before it has finished in this run, with the same settings and the same file. A notebook keeps what earlier
    runs made, so this step and all later ones first lose what they made before."""
    place = STEPS.index(step)
    forget_from(place)
    problem = None
    if COMPLETED != STEPS[:place]:
        problem = f"The step {STEPS[len(COMPLETED)]!r} has not finished in this run"
    elif settings_now() != RUN_SETTINGS:
        problem = "The settings have changed since this run started"
        COMPLETED.clear()
    elif "Read the data" in COMPLETED and source_now() != SOURCE:
        problem = "The data file has changed since it was read"
        COMPLETED.clear()
    if problem:
        raise DataProblem(problem + ". Nothing was worked out or saved. Run all cells again from the top.")


def end_step(step):
    COMPLETED.append(step)


FOLDER = Path(OUTPUT_DIR)
RUN_SETTINGS = settings_now()
begin_step("Packages")
check_environment()

import numpy as np
import pandas as pd
import plotly.graph_objects as go
from openpyxl import load_workbook

print(ANALYSIS["label"])
`;

export const READ=text`
DAY = 86400000
VALUE, MISSING, INVALID, BELOW, ABOVE = range(5)
SAFE = 2 ** 53 - 1
DECIMAL = re.compile(r"[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?", re.ASCII)
# What counts as missing or as a limit. A column names only what is different for it.
RULES = {"missingTokens": [], "nonDetectTokens": [], "ignoreCase": False, "trimTokens": False, "blankIsMissing": True, "whitespaceIsMissing": False,
         "numericLocale": "strict", "dateFormat": "iso", "booleanWords": False, "booleanBinary": False, "recognizeCensoring": True, "detectionLimit": None}
GROUPS = {"en": ",", "eu": ".", "space": " \u00a0\u202f"}


def read_table():
    """Returns the header row and the rows below it, as they are in the file."""
    path = Path(DATA_PATH)
    if not path.is_file():
        raise DataProblem(f"There is no file at DATA_PATH: {path}")
    global DATES_FROM_1904, FROM_CSV, SOURCE
    # Read once, so that the check of the file and its cells are about the same bytes.
    data = path.read_bytes()
    SOURCE = hashlib.sha256(data).hexdigest()
    kind = INPUT_FORMAT if INPUT_FORMAT != "auto" else {".csv": "csv", ".xlsx": "excel"}.get(path.suffix.lower())
    FROM_CSV = kind == "csv"
    if kind == "csv":
        with io.TextIOWrapper(io.BytesIO(data), encoding=CSV_ENCODING, newline="") as file:
            lines = [[cell if cell != "" else None for cell in line] for line in csv.reader(file, delimiter=CSV_DELIMITER)]
    elif kind == "excel":
        book = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
        if SHEET_NAME is not None and SHEET_NAME not in book.sheetnames:
            raise DataProblem("SHEET_NAME is not in this workbook. It has: " + ", ".join(book.sheetnames))
        DATES_FROM_1904 = book.epoch.year == 1904
        sheet = book[SHEET_NAME] if SHEET_NAME is not None else book.worksheets[0]
        lines = [list(line) for line in sheet.iter_rows(values_only=True)]
        book.close()
    else:
        raise DataProblem('Set INPUT_FORMAT to "csv" or "excel"')
    if NUMBER_FORMAT not in ("plain", "en", "eu", "space"):
        raise DataProblem('Set NUMBER_FORMAT to "plain", "en", "eu" or "space"')
    if len(lines) < HEADER_ROW + 1:
        raise DataProblem("The file has no rows below its header")
    header, rows = lines[HEADER_ROW - 1], lines[HEADER_ROW:]
    # Empty lines at the end are not rows of the worksheet. An empty line in the middle is one.
    while rows and all(cell is None for cell in rows[-1]):
        rows.pop()
    width = len(header)
    for number, row in enumerate(rows, HEADER_ROW + 1):
        if any(cell is not None for cell in row[width:]):
            raise DataProblem(f"Line {number} has more cells than the header")
        row.extend([None] * (width - len(row)))
    return ["" if name is None else str(name) for name in header], rows


def place_columns(header):
    """Finds each column by its header. Columns with the same header are told apart by their order."""
    places, problems = {}, []
    for key, column in ANALYSIS["columns"].items():
        found = [place for place, name in enumerate(header) if name == column["header"]]
        if len(found) != column["same_header"]:
            problems.append(f"{column['header']!r}: expected {column['same_header']}, found {len(found)}")
        else:
            places[key] = found[column["occurrence"]]
    if problems:
        raise DataProblem("These columns do not match the header of the file. " + "; ".join(problems))
    return places


def number_text(value):
    """A number written the way PyPlot writes it, so that 3.0 and 3 are the same category."""
    value = float(value)
    if value == 0:
        return "0"
    sign, digits, exponent = Decimal(repr(value)).as_tuple()
    digits = "".join(map(str, digits))
    exponent += len(digits) - len(digits.rstrip("0"))
    digits = digits.rstrip("0")
    point = len(digits) + exponent
    if 0 < point <= 21:
        shown = digits + "0" * (point - len(digits)) if len(digits) <= point else digits[:point] + "." + digits[point:]
    elif -6 < point <= 0:
        shown = "0." + "0" * -point + digits
    else:
        shown = digits[0] + ("." + digits[1:] if len(digits) > 1 else "") + "e" + ("+" if point > 0 else "-") + str(abs(point - 1))
    return ("-" if sign else "") + shown


def plain_number(token, locale):
    if locale == "strict":
        return token
    parts = re.split("[eE]", token)
    if len(parts) > 2 or len(parts) == 2 and not re.fullmatch(r"[+-]?\d+", parts[1], re.ASCII):
        return None
    sign = parts[0][:1] if parts[0][:1] in ("+", "-") else ""
    pieces = parts[0][len(sign):].split("." if locale == "en" else ",")
    if len(pieces) > 2:
        return None
    marked = "".join("|" if char in GROUPS[locale] else char for char in pieces[0])
    if "|" in marked and ("|" in pieces[0] or not re.fullmatch(r"\d{1,3}(?:\|\d{3})+", marked, re.ASCII)):
        return None
    return sign + marked.replace("|", "") + ("." + pieces[1] if len(pieces) == 2 else "") + ("e" + parts[1] if len(parts) == 2 else "")


def digits_of(token):
    return re.split("[eE]", token.lstrip("+-"))[0].replace(".", "").lstrip("0").rstrip("0")


def read_number(token, locale):
    """Returns the number, or None when the text is not one that can be kept exactly."""
    if len(token) > 256 or token != token.rstrip():
        return None
    plain = plain_number(token, locale)
    if plain is None or not DECIMAL.fullmatch(plain):
        return None
    value = float(plain)
    if not math.isfinite(value) or value == 0 and re.search("[1-9]", re.split("[eE]", plain)[0]):
        return None
    parts = re.split("[eE]", plain)
    scientific = len(parts) == 2 and int(parts[1]) >= 16 and abs(float(parts[0])) < 1e15
    if value.is_integer() and abs(value) > SAFE and not scientific:
        return None
    digits = digits_of(plain)
    if len(digits) > 15 and value != 0 and digits_of(f"{Decimal(value):.{min(100, len(digits)) - 1}e}") != digits:
        return None
    return value


def read_limit(value, policy):
    """Reads a value such as "<0.001". Returns (below, inclusive, limit) or None."""
    match = re.fullmatch(r"(<=|>=|[<>\u2264\u2265])[ \t]*(\S(?:.*\S)?)", value)
    limit = read_number(match[2], policy["numericLocale"]) if match else None
    if limit is None:
        return None
    return match[1][0] in "<\u2264", len(match[1]) == 2 or match[1] in "\u2264\u2265", limit


def read_date(value, style):
    regional = re.fullmatch(r"(\d{2})/(\d{2})/(\d{4})", value, re.ASCII)
    if regional:
        if style == "iso":
            return None
        first, second, year = regional.groups()
        value = f"{year}-{second}-{first}" if style == "dmy" else f"{year}-{first}-{second}"
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value, re.ASCII):
        return None
    try:
        return (date.fromisoformat(value) - date(1970, 1, 1)).days
    except ValueError:
        return None


def read_moment(value):
    match = re.fullmatch(r"(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(?:Z|([+-])(\d{2}):(\d{2}))", value, re.ASCII)
    day = read_date(match[1], "iso") if match else None
    if day is None:
        return None
    hour, minute, second = int(match[2]), int(match[3]), int(match[4] or 0)
    away = (int(match[7]), int(match[8])) if match[6] else (0, 0)
    if hour > 23 or minute > 59 or second > 59 or away[0] > 23 or away[1] > 59:
        return None
    offset = (away[0] * 60 + away[1]) * 60000 * (-1 if match[6] == "-" else 1)
    return day * DAY + ((hour * 60 + minute) * 60 + second) * 1000 + int((match[5] or "").ljust(3, "0")) - offset


def to_moment(wall, zone):
    """A local date and time as PyPlot reads it: in the time zone of the column. A time that the clocks skip or repeat there is refused."""
    try:
        place = timezone.utc if zone == "UTC" else ZoneInfo(zone)
        found = {wall.replace(tzinfo=place, fold=fold).astimezone(timezone.utc) for fold in (0, 1)}
        found = [moment for moment in found if moment.astimezone(place).replace(tzinfo=None, fold=0) == wall]
    except ZoneInfoNotFoundError:
        raise DataProblem(f"This computer does not know the time zone {zone}. Run: python -m pip install tzdata") from None
    except OverflowError:
        raise DataProblem(f"The date {wall} is too far away to be read in the time zone {zone}") from None
    return found[0].replace(tzinfo=None).isoformat(timespec="milliseconds") + "Z" if len(found) == 1 else None


def read_cell(value, column, line):
    """Turns date cells of Excel into the text that PyPlot understands, as its import does. What it cannot take is refused, and never left out quietly."""
    kind = column["type"]

    def stop(why):
        raise DataProblem(f"Line {line}, column {column['header']!r}: {why}")

    if isinstance(value, datetime):
        if kind not in ("date", "datetime"):
            stop(f"a date cell of Excel in a column of the type {kind}. Write it as {kind}, or change the column in PyPlot")
        if value < datetime(1900, 3, 1) and not DATES_FROM_1904:
            stop("Excel counts days before 1 March 1900 differently. Write this date as text, such as 1900-02-28")
        if kind == "date":
            if value.time() != time():
                stop("a date with a time in a column that holds only dates. Remove the time, or change the column in PyPlot")
            return value.strftime("%Y-%m-%d")
        return to_moment(value, column["timezone"]) or stop(f"the clocks in {column['timezone']} skip or repeat this time. Write it with its time zone, such as 2026-12-31T08:30-06:00")
    if value is not None and not isinstance(value, (str, bool, int, float)):
        stop("a time of day or a duration, which this analysis cannot read. Write a full date and time")
    if kind in ("date", "datetime") and value is not None and not isinstance(value, str) and judge_cell(value, column, "key")[0] != MISSING:
        stop("a plain number in a date column. Format it as a date in Excel, or write it as text, such as 2026-12-31")
    if kind == "datetime" and value and re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?", value, re.ASCII) and read_moment(value + "Z") is not None:
        return to_moment(datetime.fromisoformat(value), column["timezone"]) or stop(f"the clocks in {column['timezone']} skip or repeat this time. Write it with its time zone")
    return value


def held_value(value, kind):
    """PyPlot holds a number in a number column and not its text, so 3.0 in the file is the same as 3. Other text stays text, as in PyPlot."""
    if kind in ("number", "integer") and isinstance(value, str) and not (re.match(r"[+-]?0\d", value, re.ASCII) and DECIMAL.fullmatch(value)):
        number = read_number(value, "strict" if NUMBER_FORMAT == "plain" else NUMBER_FORMAT)
        return value if number is None else number
    return value


def judge_cell(value, column, use):
    """Returns (state, value) by the same rules as PyPlot: what is missing, invalid, a detection limit or usable."""
    kind, policy = column["type"], {**RULES, **column["policy"]}
    numeric = kind in ("number", "integer")
    value = held_value(value, kind)
    if value is None:
        return MISSING, None
    if isinstance(value, str):
        if value == "" and policy["blankIsMissing"] or value != "" and policy["whitespaceIsMissing"] and not value.strip():
            return MISSING, None
    elif isinstance(value, bool):
        value = value if kind == "boolean" else str(value).lower()
    elif isinstance(value, (int, float)):
        value = float(value)
        if not math.isfinite(value):
            return INVALID, None
        if kind not in ("number", "integer"):
            value = number_text(value)
    else:
        return INVALID, None
    token = value if isinstance(value, str) else number_text(value) if isinstance(value, float) else str(value).lower()
    same = lambda item: (item.strip() if policy["trimTokens"] else item).lower() if policy["ignoreCase"] else item.strip() if policy["trimTokens"] else item
    limit = None
    if same(token) in {same(item) for item in policy["missingTokens"]}:
        return MISSING, None
    if same(token) in {same(item) for item in policy["nonDetectTokens"]}:
        if policy["detectionLimit"] is None:
            return INVALID, None
        limit = (True, False, float(policy["detectionLimit"]))
    levels = column["levels"]
    if limit is None and isinstance(value, str) and policy["recognizeCensoring"] and levels is None and len(value) <= 256 and value[:1] in tuple("<>\u2264\u2265"):
        limit = read_limit(value, policy)
        if limit is None and numeric:
            return INVALID, None
    if limit is not None and kind not in ("date", "datetime"):
        below, inclusive, amount = limit
        return BELOW if below else ABOVE, number_text(amount) + (" inclusive" if inclusive else "") if use == "key" else amount
    if limit is not None:
        return INVALID, None
    if numeric:
        if isinstance(value, str) or kind == "integer" and not (value.is_integer() and abs(value) <= SAFE):
            return INVALID, None
        value += 0.0
        if levels is not None and value not in levels:
            return INVALID, None
        return VALUE, number_text(value) if use in ("category", "label") else value
    if levels is not None and value not in levels:
        return INVALID, None
    if kind == "date":
        day = read_date(value, policy["dateFormat"])
        return (INVALID, None) if day is None else (VALUE, day * DAY if use == "time" else day)
    if kind == "datetime":
        moment = read_moment(value)
        return (INVALID, None) if moment is None else (VALUE, moment)
    if kind == "boolean":
        word = str(value).lower()
        if word == "true" or policy["booleanWords"] and word == "yes" or policy["booleanBinary"] and word == "1":
            return VALUE, "true"
        if word == "false" or policy["booleanWords"] and word == "no" or policy["booleanBinary"] and word == "0":
            return VALUE, "false"
        return INVALID, None
    return VALUE, value


def read_column(key, use):
    return [judge_cell(value, ANALYSIS["columns"][key], use) for value in VALUES[key]]


DATES_FROM_1904, FROM_CSV = False, False
HEADER, ROWS = read_table()
PLACES = place_columns(HEADER)
VALUES = {key: [read_cell(row[PLACES[key]], column, line) for line, row in enumerate(ROWS, HEADER_ROW + 1)] for key, column in ANALYSIS["columns"].items()}
print(f"{len(ROWS)} rows read")
`;

export const ROWS=text`
ROLES, POLICIES = ANALYSIS["roles"], ANALYSIS["policies"]


def unpack(packed, count):
    bits = base64.b64decode(packed)
    return [row for row in range(count) if bits[row >> 3] >> (row & 7) & 1]


def choose_rows(cells, hidden=()):
    """Decides which rows can be used, and counts every other row with its reason. A policy that says "reject" stops the analysis."""
    reasons, problems = {}, {}
    used = []

    def reject(name, row):
        problems.setdefault(name, []).append(row + HEADER_ROW + 1)

    def reason_for(row):
        if row in hidden:
            return "filtered"
        state = cells["target"][row][0]
        if state in (BELOW, ABOVE):
            return "censored" if POLICIES["censored"] == "exclude-row" else reject("the target has a detection limit", row)
        if state != VALUE:
            if POLICIES["missingTarget"] == "exclude":
                return "missing-target" if state == MISSING else "invalid-target"
            return reject("the target has no usable value", row)
        for role in ("group", "time"):
            if role in cells and cells[role][row][0] != VALUE:
                return f"missing-{role}" if POLICIES["missingRole"] == "exclude" else reject(f"the {role} has no usable value", row)
        limited = False
        for item in ROLES["predictors"]:
            state, value = cells[item["key"]][row]
            if item["as"] == "category" and state == VALUE and not value.strip():
                reject("a category has no visible name", row)
            if state in (BELOW, ABOVE):
                if POLICIES["censored"] == "exclude-row":
                    limited = True
                elif item["as"] == "category" or POLICIES["censored"] == "reject" or state == ABOVE and POLICIES["censored"] == "use-half-limit":
                    reject("a predictor has a detection limit that the settings do not allow", row)
            if state == INVALID and POLICIES["invalidPredictor"] == "reject":
                reject("a predictor has a value that cannot be read", row)
        return "censored" if limited else None

    for row in range(len(ROWS)):
        reason = reason_for(row)
        if reason is None:
            used.append(row)
        else:
            reasons[reason] = reasons.get(reason, 0) + 1
    if problems:
        raise DataProblem("The data was refused. " + "; ".join(f"{name}: {len(rows)} rows, first in line {rows[0]}" for name, rows in problems.items()))
    return used, reasons


def find_repeats(used, times):
    """Finds rows that repeat by the chosen keys. The target is never a key."""
    rule = ANALYSIS["repeats"]
    columns, sets = [read_column(key, "key") for key in rule["keys"]], {}
    for row in used:
        cells = [column[row] for column in columns]
        if any(state == INVALID or state == MISSING and rule["blanks"] == "differ" for state, _ in cells):
            continue
        sets.setdefault(tuple(cells), []).append(row)
    sets = [rows for rows in sets.values() if len(rows) > 1]
    if rule["mode"] != "remove":
        return sets, set()
    choose = {"first": lambda rows: rows[0], "last": lambda rows: rows[-1],
              "earliest": lambda rows: min(rows, key=lambda row: times[row]), "latest": lambda rows: max(reversed(rows), key=lambda row: times[row])}[rule["keep"]]
    return sets, {row for rows in sets for row in rows if row != choose(rows)}


def stored_cells(key, stored):
    """The cells of a filter column as PyPlot stores them, with their kind. A filter compares these and not their meaning: "NA" is not "N/A" for it."""
    column = ANALYSIS["columns"][key]
    for row, value in zip(ROWS, VALUES[key]):
        raw = row[PLACES[key]]
        if raw is None or raw == "":
            yield None
            continue
        if stored == "values" and column["type"] in ("date", "datetime"):
            state, moment = judge_cell(value, column, "key")
            yield ["n", number_text(moment)] if state == VALUE else ["s", str(raw)]
            continue
        # A CSV file has only text. An Excel file knows the kind of each cell.
        if FROM_CSV:
            raw = held_value(raw, column["type"])
            if stored == "values" and column["type"] == "boolean" and raw.lower() in ("true", "false"):
                raw = raw.lower() == "true"
        if isinstance(raw, str):
            yield ["s", raw]
        elif isinstance(raw, bool):
            yield ["b", str(raw).lower()]
        else:
            yield ["n", number_text(raw)] if isinstance(raw, (int, float)) else ["d", str(raw)]


def source_digest():
    """One hash over every row, also the left-out ones, and every column that the analysis or its filter used. PyPlot works it out in the same way."""
    sha = hashlib.sha256()
    for place, key in enumerate(ANALYSIS["identity_order"]):
        column = ANALYSIS["columns"][key]
        numeric = column["type"] in ("number", "integer")
        cells = []
        for raw, (state, value) in zip(VALUES[key], read_column(key, "number" if numeric else "key")):
            if state != VALUE:
                value = held_value(raw, column["type"])
            shown = None if state == MISSING else value if isinstance(value, str) else str(value).lower() if isinstance(value, bool) else number_text(value)
            cells.append(json.dumps([state, shown], ensure_ascii=False, separators=(",", ":")) + ",")
        sha.update((f"|{place}|{len(ROWS)}|" + "".join(cells)).encode("utf-8", "surrogatepass"))
    for place, item in enumerate(ANALYSIS["filter_order"]):
        cells = [json.dumps(cell, ensure_ascii=False, separators=(",", ":")) + "," for cell in stored_cells(**item)]
        sha.update((f"|filter|{place}|{len(ROWS)}|" + "".join(cells)).encode("utf-8", "surrogatepass"))
    return sha.hexdigest()


def lists_digest(saved):
    parts = [str(saved["count"]), saved["used"], saved["hidden"], saved["train"], saved["test"]] + [fold[part] for fold in saved["folds"] for part in ("train", "check")]
    return hashlib.sha256("|".join(parts).encode()).hexdigest()


CELLS = {"target": read_column(ROLES["target"], "number")}
for item in ROLES["predictors"]:
    CELLS[item["key"]] = read_column(item["key"], item["as"])
for role in ("group", "time"):
    if ROLES[role] is not None:
        CELLS[role] = read_column(ROLES[role], role)
REPLAY = ANALYSIS["mode"] == "replay"
HIDDEN = set()
if REPLAY:
    saved = ANALYSIS["rows"]
    if lists_digest(saved) != saved["lists"]:
        raise DataProblem("The rows or the split in this file were changed. Make the export again.")
    if len(ROWS) != saved["count"]:
        raise DataProblem(f"This is not the data of the original analysis: it had {saved['count']} rows, and this file has {len(ROWS)}. Use the file that holds the whole worksheet, or export a template for new data.")
    if source_digest() != saved["digest"]:
        raise DataProblem("This is not the data of the original analysis: at least one value, or the order of the rows, is different. Left-out and hidden rows count too, and in a column of the filter also how a cell is written. Export a template for new data.")
    # The cells of the filter columns are proved to be the same above, so the filter hides the same rows.
    HIDDEN = set(unpack(saved["hidden"], len(ROWS)))
elif ANALYSIS["filtered"] and not HIDDEN_ROWS_REMOVED:
    raise DataProblem("The worksheet had a filter, which this file cannot repeat. Save only the rows that were shown, then set HIDDEN_ROWS_REMOVED = True.")
USED, LEFT_OUT = choose_rows(CELLS, HIDDEN)
SETS, REMOVED = [], set()
if ANALYSIS["repeats"] is not None:
    SETS, REMOVED = find_repeats(USED, [value for _, value in CELLS.get("time", [])])
    if REMOVED:
        LEFT_OUT["duplicate"] = len(REMOVED)
        USED = [row for row in USED if row not in REMOVED]
    print(f"{len(SETS)} sets of repeated rows, {len(REMOVED)} rows removed")
if not USED:
    raise DataProblem("No row can be used")
if REPLAY:
    repeats = None if ANALYSIS["repeats"] is None else {"sets": len(SETS), "rows": sum(map(len, SETS)), "removed": len(REMOVED)}
    if USED != unpack(saved["used"], len(ROWS)) or LEFT_OUT != saved["excluded"] or repeats != saved["repeats"]:
        raise DataProblem("The rules for rows do not give the rows of the original analysis. Make the export again.")
    print("The data is the same as in the original analysis: every row, also the left-out ones, in every column that it used")
print(f"{len(USED)} rows used, left out: {LEFT_OUT or 'none'}")


def as_number(cell):
    state, value = cell
    if state in (MISSING, INVALID):
        return np.nan
    return value / 2 if state == BELOW and POLICIES["censored"] == "use-half-limit" else value


TARGET = np.array([CELLS["target"][row][1] for row in USED], dtype=float)
TABLE = pd.DataFrame({item["key"]: np.array([as_number(CELLS[item["key"]][row]) for row in USED], dtype=float) if item["as"] == "numeric"
                      else pd.Series([np.nan if CELLS[item["key"]][row][1] is None else CELLS[item["key"]][row][1] for row in USED], dtype=object)
                      for item in ROLES["predictors"]})
NUMERIC = [item["key"] for item in ROLES["predictors"] if item["as"] == "numeric"]
CATEGORY = [item["key"] for item in ROLES["predictors"] if item["as"] == "category"]
`;

export const SPLIT=text`
TOLERANCE = 10


def random_numbers(seed):
    """The same random numbers as PyPlot, so that the same data and seed give the same split."""
    state, full = seed, 0xFFFFFFFF
    while True:
        state = (state + 0x6D2B79F5) & full
        bits = (state ^ state >> 15) * (state | 1) & full
        bits ^= (bits + ((bits ^ bits >> 7) * (bits | 61) & full)) & full
        yield (bits ^ bits >> 14) / 0x100000000


def shuffle(items, random):
    items = list(items)
    for last in range(len(items) - 1, 0, -1):
        other = int(next(random) * (last + 1))
        items[last], items[other] = items[other], items[last]
    return items


def size_of(units):
    return sum(len(unit) for unit in units)


def rows_of(units):
    return sorted(row for unit in units for row in unit)


def make_units(count):
    """Rows that must stay on one side of every split: one group, and repeats that are kept together."""
    keys = [list(range(count))]
    if "group" in CELLS and ANALYSIS["split"]["method"].startswith("grouped"):
        keys.append([("group", CELLS["group"][row][1]) for row in USED])
    if ANALYSIS["repeats"] is not None and ANALYSIS["repeats"]["mode"] == "keep-together":
        linked = {row: ("set", place) for place, rows in enumerate(SETS) for row in rows}
        keys.append([linked.get(row) for row in USED])
    parent = list(range(count))

    def root(row):
        while parent[row] != row:
            parent[row] = parent[parent[row]]
            row = parent[row]
        return row

    for labels in keys[1:]:
        first = {}
        for row, label in enumerate(labels):
            if label is not None:
                parent[root(row)] = root(first.setdefault(label, row))
    units = {}
    for row in range(count):
        units.setdefault(root(row), []).append(row)
    return list(units.values())


def take_units(units, wanted, total):
    """Whole units that together come as close to the wanted size as they can."""
    quick, held = [], 0
    for unit in units:
        if held + len(unit) <= wanted:
            quick.append(unit)
            held += len(unit)
    if held and wanted - held <= max(1, total * TOLERANCE / 100):
        return quick
    source = [-1] * (total + 1)
    source[0] = len(units)
    for index, unit in enumerate(units):
        for size in range(total, len(unit) - 1, -1):
            if source[size] < 0 <= source[size - len(unit)]:
                source[size] = index
    sizes = [size for size in range(1, total) if source[size] >= 0]
    if not sizes:
        raise DataProblem("All rows belong together, so none can be held back for a final test")
    size, taken = min(sizes, key=lambda item: abs(item - wanted)), []
    while size > 0:
        taken.append(units[source[size]])
        size -= len(taken[-1])
    return taken


def split_shuffled(units, percent, folds, seed):
    random, total = random_numbers(seed), size_of(units)
    wanted = total * percent / 100
    held = {unit[0] for unit in take_units(shuffle(units, random), wanted, total)}
    train, test = [unit for unit in units if unit[0] not in held], [unit for unit in units if unit[0] in held]
    short = size_of(test) - wanted
    if abs(short) > max(1, total * TOLERANCE / 100) or short < 0 and train and min(map(len, train)) <= -short or short > 0 and min(map(len, test)) <= short:
        raise DataProblem("Whole groups cannot give a final test of about the size that was asked for")
    if len(train) < folds:
        raise DataProblem("There are too few separate groups or rows for this many folds")
    parts, sizes = [[] for _ in range(folds)], [0] * folds
    for unit in sorted(shuffle(train, random), key=lambda item: -len(item)):
        place = sizes.index(min(sizes))
        parts[place].append(unit)
        sizes[place] += len(unit)
    return {"train": rows_of(train), "test": rows_of(test),
            "folds": [{"train": rows_of([unit for other in parts if other is not part for unit in other]), "check": rows_of(part)} for part in parts]}


def split_ordered(units, times, percent, folds, gap_days):
    """Trains on the past and scores the future. Whole groups that run across a cut, and rows in the gap, are left out."""
    total, gap = size_of(units), gap_days * DAY
    wanted, first, last = total * percent / 100, {}, {}
    for unit in units:
        first[unit[0]], last[unit[0]] = min(times[row] for row in unit), max(times[row] for row in unit)

    def before(items, cut):
        return [unit for unit in items if last[unit[0]] + gap < cut]

    def starts_of(items):
        starts, begun = [], 0
        for unit in sorted(items, key=lambda item: first[item[0]]):
            if not starts or starts[-1][0] != first[unit[0]]:
                starts.append((first[unit[0]], begun))
            begun += len(unit)
        return starts

    cuts = [{"start": start, "held": total - begun, "learned": size_of(before(units, start))} for start, begun in starts_of(units)[1:]]
    if not cuts:
        raise DataProblem("All rows have the same time, so there is no later part to hold back")

    def fits(cut):
        return (cut["learned"] and abs(cut["held"] - wanted) <= max(1, total * TOLERANCE / 100)
                and abs(cut["held"] / (cut["held"] + cut["learned"]) * 100 - percent) <= TOLERANCE)

    near = [max((cut for cut in cuts if cut["held"] <= wanted), key=lambda cut: cut["held"], default=None),
            min((cut for cut in cuts if cut["held"] >= wanted), key=lambda cut: cut["held"], default=None)]
    near = sorted((cut for cut in near if cut), key=lambda cut: abs(cut["held"] - wanted))
    chosen = next((cut for cut in near if fits(cut)), None)
    if chosen is None:
        raise DataProblem("No cut in time order gives a final test of about the size that was asked for. Use another share, a shorter gap or smaller groups")
    cut = chosen["start"]
    test, train = [unit for unit in units if first[unit[0]] >= cut], before(units, cut)
    own, block = starts_of(train), size_of(train) / (folds + 1)
    if len(own) <= folds:
        raise DataProblem("The training rows start at too few different times for this many folds")
    points, at = [], 0
    for fold in range(1, folds + 1):
        at = min(range(at + 1, len(own) - (folds - fold)), key=lambda index: abs(own[index][1] - block * fold))
        points.append(own[at][0])

    def scored(index):
        end = points[index + 1] if index + 1 < folds else math.inf
        return [unit for unit in train if first[unit[0]] >= points[index] and last[unit[0]] < end]

    moved = True
    while moved:
        moved = False
        for index, start in enumerate(points):
            begin = min((first[unit[0]] for unit in scored(index)), default=math.inf)
            if start < begin < math.inf:
                points[index], moved = begin, True
    parts = [{"train": rows_of(before(train, start)), "check": rows_of(scored(index))} for index, start in enumerate(points)]
    if any(not part["train"] or len(part["check"]) < block / 2 for part in parts):
        raise DataProblem("A fold would have too few rows. Use a shorter gap, fewer folds or smaller groups")
    return {"train": rows_of(train), "test": rows_of(test), "folds": parts}


if REPLAY:
    SPLIT = {"train": unpack(saved["train"], len(USED)), "test": unpack(saved["test"], len(USED)),
             "folds": [{part: unpack(fold[part], len(USED)) for part in ("train", "check")} for fold in saved["folds"]]}
else:
    plan = ANALYSIS["split"]
    units = make_units(len(USED))
    if plan["method"] in ("ordered", "grouped-ordered"):
        SPLIT = split_ordered(units, [CELLS["time"][row][1] for row in USED], plan["test_percent"], plan["folds"], plan["gap_days"])
    else:
        SPLIT = split_shuffled(units, plan["test_percent"], plan["folds"], plan["seed"])
for name, rows in [("The final test", SPLIT["train"])] + [(f"Fold {place}", fold["train"]) for place, fold in enumerate(SPLIT["folds"], 1)]:
    if TABLE.iloc[rows].isna().all().any():
        raise DataProblem(f"{name} has a predictor with no usable training values")
print(f"{len(SPLIT['train'])} rows for training, {len(SPLIT['test'])} held back for a final test, {len(SPLIT['folds'])} folds")
`;

export const TRAIN=text`
def score(measure, actual, predicted):
    """Returns the score, or the reason why there is none. A missing score is never zero."""
    try:
        value = float(MEASURES[measure](actual, predicted))
    except Exception as error:
        return {"value": None, "reason": str(error)[:300]}
    return {"value": value, "reason": None} if math.isfinite(value) else {"value": None, "reason": "The score is not a finite number"}


TRIALS, GUESSES = [], []
for number, settings in enumerate(ANALYSIS["candidates"], 1):
    # Every step is fitted again inside each fold, on its training rows only.
    guesses, scores = np.full(len(USED), np.nan), []
    for fold in SPLIT["folds"]:
        try:
            model = build_model(settings).fit(TABLE.iloc[fold["train"]], TARGET[fold["train"]])
            guesses[fold["check"]] = model.predict(TABLE.iloc[fold["check"]])
        except Exception as error:
            scores.append({"value": None, "reason": str(error)[:300]})
            continue
        scores.append(score(ANALYSIS["measure"]["id"], TARGET[fold["check"]], guesses[fold["check"]]))
    complete = all(item["value"] is not None for item in scores)
    mean = {"value": sum(item["value"] / len(scores) for item in scores), "reason": None} if complete else {"value": None, "reason": "A fold has no score"}
    TRIALS.append({"id": f"trial-{number}", "settings": settings, "folds": scores, "mean": mean})
    GUESSES.append(guesses)
    print(f"Combination {number} of {len(ANALYSIS['candidates'])}: {ANALYSIS['measure']['id']} {mean['value']} {settings}")

RESULT = {"state": "partial", "task": ANALYSIS["task"], "model": ANALYSIS["model"], "measure": ANALYSIS["measure"], "trials": TRIALS,
          "trials_planned": ANALYSIS["trials_planned"], "selected": None, "features": [], "fold_predictions": None, "final_test": None}
FINAL_MODEL = None
if ANALYSIS["state"] == "partial":
    print("The original run stopped early, so no model is chosen")
else:
    # Chosen by the fold scores alone. The held-back rows have no part in it.
    direction = 1 if ANALYSIS["measure"]["better"] == "lower" else -1
    usable = [place for place, trial in enumerate(TRIALS) if trial["mean"]["value"] is not None]
    if not usable:
        raise DataProblem("No combination has a score")
    best = min(usable, key=lambda place: direction * TRIALS[place]["mean"]["value"])
    checked = sorted(row for fold in SPLIT["folds"] for row in fold["check"])
    FINAL_MODEL = build_model(TRIALS[best]["settings"]).fit(TABLE.iloc[SPLIT["train"]], TARGET[SPLIT["train"]])
    RESULT.update(state="selected", selected=TRIALS[best]["id"], features=feature_names(FINAL_MODEL),
                  fold_predictions={"rows": checked, "actual": TARGET[checked].tolist(), "predicted": GUESSES[best][checked].tolist()})
    print("Chosen:", TRIALS[best]["id"], TRIALS[best]["settings"])
`;

/** Only in a replay. It comes before the final test, so a run that is not the same never reaches the held-back rows and saves nothing. */
export const VERIFY=text`
RECORDED = ANALYSIS["recorded"]
DIFFERENCES = []


def rounding(measure, actual, predicted):
    """The size on which rounding shows. R2 has no unit, so that is 1. Any other score is an error in the unit of the target: in a nearly perfect fit only
    rounding is left of it, a tiny part of the largest number that was scored. Rows that were not scored do not count, however large their numbers are."""
    return 1.0 if measure == "r2" else min(1.0, 1e-5 * max(float(np.abs(actual).max()), float(np.abs(predicted).max())))


def compare(name, measure, original, repeated, rows, guesses):
    """Within the tolerance of its own size, or of what rounding explains. The second case is said aloud, so that a 0 never stands in for an error quietly."""
    if original is None and repeated is None:
        return
    if original is not None and repeated is not None:
        apart = abs(original - repeated)
        if apart <= ANALYSIS["tolerance"] * abs(original):
            return
        if apart <= ANALYSIS["tolerance"] * rounding(measure, TARGET[rows], guesses):
            if measure != "r2":
                print(f"{name}: {original} in PyPlot, {repeated} here. Only rounding is left of this error, so the two count as the same.")
            return
    DIFFERENCES.append(f"{name}: {original} in PyPlot, {repeated} here")


def stop_if_different(what):
    if DIFFERENCES:
        raise DataProblem(f"{what} do NOT match the original analysis, so nothing was saved: " + "; ".join(DIFFERENCES[:10]))


if len(TRIALS) != len(RECORDED["trials"]) or ANALYSIS["state"] != "partial" and len(TRIALS) != ANALYSIS["trials_planned"]:
    DIFFERENCES.append("The number of combinations is different")
checked_rows = sorted(row for fold in SPLIT["folds"] for row in fold["check"])
for place, (original, repeated, guesses) in enumerate(zip(RECORDED["trials"], TRIALS, GUESSES), 1):
    if len(original["folds"]) != len(repeated["folds"]):
        DIFFERENCES.append(f"Combination {place} has another number of folds")
    for fold, (before, after) in enumerate(zip(original["folds"], repeated["folds"]), 1):
        compare(f"Combination {place}, fold {fold}", ANALYSIS["measure"]["id"], before, after["value"], SPLIT["folds"][fold - 1]["check"], guesses[SPLIT["folds"][fold - 1]["check"]])
    compare(f"Combination {place}, average", ANALYSIS["measure"]["id"], original["mean"], repeated["mean"]["value"], checked_rows, guesses[checked_rows])
if RESULT["selected"] != (None if RECORDED["selected"] is None else TRIALS[RECORDED["selected"]]["id"] if RECORDED["selected"] < len(TRIALS) else "missing"):
    DIFFERENCES.append("Another combination was chosen")
stop_if_different("The fold scores")
print("Every recorded fold score and average" + (" was repeated" if RECORDED["selected"] is None else ", and the chosen combination, were repeated") + " within the stated tolerance")
`;

export const FINAL=text`
# Also if only this cell runs again: nothing of a final test before it is left.
RESULT.update(state=RESULT["state"] if FINAL_MODEL is None else "selected", final_test=None)
if not RUN_FINAL_TEST:
    print("The final test was not run. The held-back rows were not scored.")
elif ANALYSIS["mode"] == "replay" and ANALYSIS["recorded"]["final_test"] is None:
    raise DataProblem("The original analysis had no final test, so there is none to repeat. Set RUN_FINAL_TEST = False. PyPlot must open that test itself, or you can export a template.")
elif FINAL_MODEL is not None:
    print("Running the final test. PyPlot does not know about it: this does not change the record of final tests there.")
    guess = FINAL_MODEL.predict(TABLE.iloc[SPLIT["test"]])
    RESULT.update(state="evaluated", final_test={"scores": [{"measure": name, "score": score(name, TARGET[SPLIT["test"]], guess)} for name in ANALYSIS["final_measures"]],
                  "predictions": {"rows": SPLIT["test"], "actual": TARGET[SPLIT["test"]].tolist(), "predicted": guess.tolist()}})
    if ANALYSIS["mode"] == "replay":
        repeated = {item["measure"]: item["score"]["value"] for item in RESULT["final_test"]["scores"]}
        if set(repeated) != set(RECORDED["final_test"]):
            DIFFERENCES.append("Other measures were scored")
        for name, original in RECORDED["final_test"].items():
            compare(f"Final test, {name}", name, original, repeated.get(name), SPLIT["test"], guess)
        stop_if_different("The final test scores")
    for item in RESULT["final_test"]["scores"]:
        print("Final test:", item["measure"], item["score"]["value"])
`;

export const CHARTS_START=text`
NEEDS = {"fold-scores": lambda run: bool(run["trials"]), "selected-model": lambda run: run["selected"] is not None,
         "fold-predictions": lambda run: run["fold_predictions"] is not None, "final-test": lambda run: run["final_test"] is not None,
         "final-test-predictions": lambda run: run["final_test"] is not None, "several-trials": lambda run: len(run["trials"]) > 1}


def axis(title, kind="number"):
    return {"title": title, "type": kind}


def series(name, kind, role, x, y):
    return {"name": name, "type": kind, "role": role, "x": list(x), "y": list(y)}


def chart(x, y, items, notes=()):
    return {"x": x, "y": y, "series": items, "notes": list(notes)}


def plain(value):
    return value.replace("&", "&amp;").replace("<", "&lt;") if isinstance(value, str) else value


def limits(low, high):
    if low is not None and high is not None and low >= high:
        return {"range": [low, high], "autorange": "max"}
    return {"range": [low, high], "autorange": "min" if low is None else "max" if high is None else False}


def make_figure(made, look):
    """Draws the numbers with the theme and graph options that were chosen in PyPlot."""
    panel, traces = look["panel"], []
    for role in ("data", "reference"):
        for item in (item for item in made["series"] if item["role"] == role):
            trace = {"name": plain(item["name"]), "x": [plain(value) for value in item["x"]], "y": item["y"]}
            if item["type"] == "bars":
                trace["type"] = "bar"
            else:
                trace.update(type="scatter", mode="lines" if item["type"] == "line" else "markers", connectgaps=False)
                if role == "data":
                    trace.update({"line": look["line"]} if item["type"] == "line" and look["line"] else {"marker": look["marker"]} if item["type"] == "points" and look["marker"] else {})
            if role == "reference":
                color = look["layout"]["font"]["color"]
                trace["marker"] = {"color": color}
                if item["type"] != "bars":
                    trace["line"] = {"color": color, "width": 1.5, "dash": "dash"}
            traces.append(trace)
    layout = dict(look["layout"])
    for key in ("x", "y"):
        entry = {**layout[key + "axis"], "title": {"text": plain(panel.get(key + "Label", made[key]["title"]))}, "automargin": True}
        if made[key]["type"] == "category":
            entry["type"] = "category"
        values = [value for item in made["series"] for value in item[key] if value is not None]
        scale, low, high = panel.get(key + "Scale"), panel.get(key + "Min"), panel.get(key + "Max")
        numeric = bool(values) and all(isinstance(value, (int, float)) for value in values)
        if numeric and not (scale == "log" and any(value <= 0 for value in values)):
            if scale == "log":
                entry["type"] = "log"
            elif scale in ("linear", "reversed"):
                entry["type"] = "linear"
            if low is not None or high is not None:
                low, high = (None if value is None else math.log10(value) if scale == "log" else value for value in (low, high))
                entry.update(limits(low, high))
                if scale == "reversed":
                    entry["range"] = [high, low]
                    if entry["autorange"]:
                        entry["autorange"] += " reversed"
            elif scale == "reversed":
                entry["autorange"] = "reversed"
        layout[key + "axis"] = entry
    shown = layout["showlegend"] if layout.get("showlegend") is not None else len(traces) > 1
    lines = 0 if not shown else min(len(traces), 6) if sum(len(trace["name"]) + 6 for trace in traces) > 36 else 1
    layout.update(title={**layout["title"], "text": plain(panel.get("title", look["title"])), "yref": "container", "y": 0.97, "yanchor": "top"}, showlegend=shown,
                  legend={**layout.get("legend", {}), "orientation": "h", "x": 0, "y": 1.02, "yanchor": "bottom"}, autosize=True, height=380 + lines * 24,
                  margin={"l": 64, "r": 24, "t": 52 + lines * 24, "b": 56})
    return go.Figure(data=traces, layout=layout)
`;

export const FINISH=text`
# From here on the numbers are fixed. Each chart gets a fresh copy, so none of them can change the results or another chart.
SNAPSHOT = json.dumps(RESULT, allow_nan=False)
FOLDER.mkdir(parents=True, exist_ok=True)
FIGURES, MISSING_CHARTS = {}, {}
for entry in ANALYSIS["charts"]:
    if not all(NEEDS[need](json.loads(SNAPSHOT)) for need in entry["needs"]):
        MISSING_CHARTS[entry["id"]] = "This run does not have the numbers for it"
        continue
    try:
        made = json.loads(json.dumps(CHARTS[entry["id"]](json.loads(SNAPSHOT)), allow_nan=False))
        FIGURES[entry["id"]] = make_figure(made, json.loads(json.dumps(entry["look"])))
    except Exception as error:
        MISSING_CHARTS[entry["id"]] = f"It could not be made: {error}"
        continue
    FIGURES[entry["id"]] = (made, FIGURES[entry["id"]])
for name, reason in MISSING_CHARTS.items():
    print(f"Chart {name} was not drawn. {reason}")

if ANALYSIS["mode"] != "replay":
    COMPARED = "Nothing was compared with PyPlot: this is a new analysis"
elif ANALYSIS["recorded"]["final_test"] is None:
    COMPARED = "All recorded scores were repeated. The original analysis had no final test"
elif RESULT["final_test"] is not None:
    COMPARED = "All recorded scores were repeated, also those of the final test"
else:
    COMPARED = "The recorded fold scores were repeated. The recorded final test was NOT run here, so its scores were not compared"
saved_text = json.dumps({"label": ANALYSIS["label"], "compared": COMPARED, "result": json.loads(SNAPSHOT), "split": SPLIT, "used": USED, "left_out": LEFT_OUT,
                         "charts": list(FIGURES), "missing_charts": MISSING_CHARTS}, allow_nan=False)
try:
    for name, (made, figure) in FIGURES.items():
        (FOLDER / f"chart-{name}.json").write_text(json.dumps(made), encoding="utf-8")
        figure.write_html(FOLDER / f"chart-{name}.html", include_plotlyjs=True)
    # Last, so that this file exists only if everything else does.
    (FOLDER / "results.json").write_text(saved_text, encoding="utf-8")
except BaseException:
    remove_saved()
    raise
print(f"Saved in {FOLDER.resolve()}")
if "get_ipython" in globals():
    from IPython.display import HTML, display
    for place, (_, figure) in enumerate(FIGURES.values()):
        display(HTML(figure.to_html(full_html=False, include_plotlyjs=place == 0)))
print(COMPARED)
`;
