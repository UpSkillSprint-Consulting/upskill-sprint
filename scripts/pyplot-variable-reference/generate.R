# Independent Base R oracle for Phase 1.9. No production module is loaded.
args <- commandArgs(trailingOnly = TRUE)
if (length(args) != 1L) stop("Supply an output JSON path")
options(OutDec = ".")
source_json <- function(value) {
  if (is.null(value)) return("null")
  if (is.list(value)) {
    contents <- vapply(value, source_json, "")
    if (is.null(names(value))) return(paste0("[", paste(contents, collapse = ","), "]"))
    return(paste0("{", paste0(encodeString(names(value), quote = '"'), ":", contents, collapse = ","), "}"))
  }
  if (length(value) != 1L) return(source_json(as.list(value)))
  if (is.na(value)) return("null")
  if (is.character(value)) return(encodeString(enc2utf8(value), quote = '"'))
  if (is.logical(value)) return(if (value) "true" else "false")
  sprintf("%.17g", value)
}
identifier <- function(prefix, n) sprintf("%s%02d", prefix, seq_len(n))
pair <- function(x, y) list(x = x, y = y)
emit_pairs <- function(frame) unname(Map(pair, frame$x, frame$y))
oracle_pairs <- function(x, y, mode, custom = NULL, limit = 256L) {
  if (!length(x) || !length(y)) return(list(error = "empty"))
  if (anyDuplicated(x) || anyDuplicated(y)) return(list(error = "duplicate-role"))
  if (mode == "one-to-one" && (length(x) != 1L || length(y) != 1L)) return(list(error = "cardinality"))
  if (mode == "one-to-many" && length(x) != 1L) return(list(error = "cardinality"))
  if (mode == "many-to-one" && length(y) != 1L) return(list(error = "cardinality"))
  if (mode == "corresponding" && length(x) != length(y)) return(list(error = "cardinality"))
  if (mode == "custom") {
    frame <- data.frame(x = vapply(custom, `[[`, "", "x"), y = vapply(custom, `[[`, "", "y"))
    if (!nrow(frame) || any(!frame$x %in% x) || any(!frame$y %in% y)) return(list(error = "custom-reference"))
    if (anyDuplicated(frame)) return(list(error = "duplicate-pair"))
  } else if (mode == "corresponding") {
    frame <- data.frame(x, y, stringsAsFactors = FALSE)
  } else {
    expected_count <- length(x) * length(y)
    if (expected_count > limit) return(list(error = "limit", expectedCount = expected_count))
    # Base R cycles the first factor fastest. Reverse the supplied factors to obtain X-major order.
    frame <- expand.grid(y = y, x = x, KEEP.OUT.ATTRS = FALSE, stringsAsFactors = FALSE)
  }
  if (nrow(frame) > limit) return(list(error = "limit", expectedCount = nrow(frame)))
  if (any(frame$x == frame$y)) return(list(error = "same-column"))
  list(pairCount = nrow(frame), pairs = emit_pairs(frame))
}
xs <- identifier("x", 24L)
ys <- identifier("y", 24L)
pair_case <- function(id, mode, x, y, custom = NULL) {
  case <- list(id = id, mode = mode, x = as.list(x), y = as.list(y))
  if (!is.null(custom)) case$custom <- custom
  case$expected <- oracle_pairs(x, y, mode, custom)
  case
}
pairing <- list(
  pair_case("one-one", "one-to-one", xs[1], ys[1]),
  pair_case("one-five", "one-to-many", xs[1], ys[1:5]),
  pair_case("five-one", "many-to-one", xs[1:5], ys[1]),
  pair_case("three-two", "all-combinations", xs[1:3], ys[1:2]),
  pair_case("five-five", "all-combinations", xs[1:5], ys[1:5]),
  pair_case("corresponding-order", "corresponding", xs[c(3, 1, 2)], ys[c(2, 3, 1)]),
  pair_case("corresponding-mismatch", "corresponding", xs[1:3], ys[1:2]),
  pair_case("empty-x", "one-to-one", character(), ys[1]),
  pair_case("empty-y", "all-combinations", xs[1:3], character()),
  pair_case("duplicate-role", "all-combinations", xs[c(1, 1)], ys[1:2]),
  pair_case("custom-order", "custom", xs[1:3], ys[1:2], list(pair(xs[3], ys[2]), pair(xs[1], ys[1]), pair(xs[2], ys[2]))),
  pair_case("custom-unknown-role", "custom", xs[1:2], ys[1:2], list(pair(xs[3], ys[1]))),
  pair_case("custom-duplicate-relation", "custom", xs[1:2], ys[1:2], rep(list(pair(xs[1], ys[1])), 2L)),
  pair_case("self-pair", "one-to-one", xs[1], xs[1]),
  pair_case("seventeen-by-sixteen-limit", "all-combinations", xs[1:17], ys[1:16]),
  pair_case("sixteen-square-cap", "all-combinations", xs[1:16], ys[1:16]),
  pair_case("case-sensitive-identities", "all-combinations", c("East", "east"), c("001", "1")),
  pair_case("unicode-identities", "corresponding", c("\u00e9", "e\u0301"), c("pipeline-a", "pipeline-b"))
)
set.seed(190162L, kind = "Mersenne-Twister", sample.kind = "Rejection")
pairing <- c(pairing, lapply(seq_len(36L), function(index) {
  size <- sample(1:12, 2L, replace = TRUE)
  pair_case(sprintf("permuted-cross-%02d", index), "all-combinations", sample(xs, size[1]), sample(ys, size[2]))
}))
pairing <- c(pairing, lapply(c(2L, 3L, 10L, 23L, 24L), function(size) {
  ordered <- rev(xs[seq_len(size)])
  pair_count <- choose(size, 2L)
  expected <- if (pair_count > 256L) list(error = "limit", expectedCount = pair_count) else
    list(pairCount = pair_count, pairs = combn(ordered, 2L, simplify = FALSE) |> lapply(function(row) pair(row[1], row[2])))
  list(id = sprintf("symmetric-%02d", size), mode = "symmetric", measurement = as.list(ordered), expected = expected)
}))

column <- function(key, name, type, roles = NULL, unit = NULL) {
  result <- list(key = key, name = name, type = type)
  if (!is.null(roles)) result$roles <- as.list(roles)
  if (!is.null(unit)) result$unit <- unit
  result
}
data_fixture <- function(id, domain, columns, rows, overrides = list()) {
  keys <- vapply(columns, `[[`, "", "key")
  stopifnot(all(lengths(rows) == length(keys)))
  status <- lapply(seq_along(keys), function(j) {
    if (!is.null(overrides[[keys[j]]])) return(overrides[[keys[j]]])
    vapply(rows, function(row) if (is.null(row[[j]])) "missing" else "valid", "")
  })
  names(status) <- keys
  list(id = id, domain = domain, columns = columns, rows = rows, states = status)
}
fixtures <- list(
  data_fixture("marketing", "Marketing", list(column("cost", "Advertising cost", "number"), column("visits", "Website visits", "integer"),
    column("revenue", "Revenue", "number"), column("region", "Channel", "text")), list(
    list(10, 20L, 30, "Search"), list(11, NULL, 31, "Search"), list(NULL, 22L, 32, "Email"),
    list(12, 25L, 42, NULL), list(18, 37L, 62, "<img onerror=x>"), list(14, 28L, NULL, "Other"))),
  data_fixture("finance", "Finance", list(column("account", "Account", "text", "identifier"), column("forecast", "Budget", "number"),
    column("actual", "Actual cost", "number"), column("time", "Transaction date", "date")), list(
    list("001", 20, 21, 20000L), list("1", 21, 20, 20000L), list("002", NULL, 25, 20002L),
    list(NULL, 23, 22, 19999L), list("03", 19, 20, "01/04/2025"), list("4", 40, 39, NULL)),
    overrides = list(time = c("valid", "valid", "valid", "valid", "unresolved", "missing"))),
  data_fixture("manufacturing", "Manufacturing", list(column("subgroup", "Lot", "text", "subgroup"), column("measurement", "Diameter", "number", unit = "mm"),
    column("sample", "Sample size", "integer"), column("defective", "Defective units", "integer"),
    column("defect", "Defects", "integer"), column("exposure", "Inspection hours", "number")), list(
    list("A", 1.2, 8L, 1L, 12L, 1.5), list("B", 1.1, 5L, 7L, 8L, 2.5), list("A", 1.5, 0L, 0L, 0L, 0),
    list(NULL, 1.8, NULL, NULL, -1L, -0.5), list("C", NULL, 4L, 4L, 6L, NULL), list("D", 1.9, 4L, -1L, 0L, 2))),
  data_fixture("mining", "Mining", list(column("equipment", "Equipment", "text"), column("grade", "Ore grade", "number"),
    column("recovery", "Recovery", "number"), column("flow", "Throughput", "number"), column("yield", "Ore yield", "number")), list(
    list("E-01", 0.12, 79, 101, 0.6), list("E-02", 0.16, 81, 104, 0.7), list("E-01", 0.14, NULL, 109, 0.5),
    list("E-02", NULL, 82, 110, 0.66), list("E-01", 0.10, 78, NULL, NULL))),
  data_fixture("healthcare", "Synthetic healthcare operations", list(column("unit", "Department", "text"),
    column("wait", "Wait time", "number"), column("load", "Daily volume", "integer"), column("weight", "Survey weight", "number")), list(
    list("Imaging", 30, 40L, 1), list("Imaging", NULL, 50L, 2), list("Clinic", 31, 42L, -1),
    list("Clinic", 17, 39L, NULL), list("Clinic", 8, 40L, 0), list("Lab", 12, 20L, 0.5))),
  data_fixture("retail", "Retail", list(column("item", "Item", "text", "identifier"), column("sales", "Revenue", "number"),
    column("quantity", "Quantity", "number"), column("frequency", "Represented observations", "number")), list(
    list("001", 24, 2L, 2), list("002", 10, 1L, 0), list("006", 33, 3L, 1.5),
    list("007", NULL, 4L, -1), list("009", 19, NULL, NULL), list("010", 27, 4L, 3))),
  data_fixture("engineering", "Engineering projects", list(column("duration", "Planned hours", "number"),
    column("actual", "Actual hours", "number"), column("stage", "Stage", "text"), column("done", "Complete", "boolean")), list(
    list(20, 25, "Build", TRUE), list(17, 17, "Review", TRUE), list(10, NULL, "Design", FALSE),
    list(NULL, 37, "Build", NULL), list(9, 10, NULL, TRUE))),
  data_fixture("environment", "Environmental monitoring", list(column("temp", "Temperature", "number"),
    column("assay", "Concentration", "number"), column("station", "Station", "text"), column("time", "Observed at", "datetime")), list(
    list(18, 0.01, "A", 1720000000000), list(19, "<0.02", "A", 1720000000000),
    list(20, "bad", "B", 1720000100000), list(NULL, 0.2, "B", 1719999999999),
    list(20, "001", "A", 1720000200000), list(20, NULL, NULL, NULL),
    list(NULL, "bad", NULL, 1720000300000), list(NULL, "<0.01", NULL, "01/04/2025")),
    overrides = list(assay = c("valid", "censored", "invalid", "valid", "unresolved", "missing", "invalid", "censored"),
      time = c("valid", "valid", "valid", "valid", "valid", "missing", "valid", "invalid"))),
  data_fixture("labels", "Adversarial metadata", list(column("a", "Duplicate visual label", "number"),
    column("b", "Duplicate visual label", "number"), column("label", paste0("<img onerror=x> \u00e9 ", paste(rep("q", 300), collapse = "")), "text"),
    column("group", "\u0394 e\u0301", "text")), list(list(1, 2, "001", "\u00e9"), list(3, 4, "1", "e\u0301"))),
  data_fixture("wide", "Adversarial wide schema", lapply(seq_len(2000L), function(i) column(sprintf("field-%04d", i), sprintf("Column %04d", i), "number")),
    list(as.list(seq_len(2000L)), as.list(seq_len(2000L) + 1L))),
  data_fixture("high-cardinality", "Adversarial categorical schema",
    list(column("x", "Measure X", "number"), column("y", "Measure Y", "number"), column("group", "Category", "text")),
    lapply(seq_len(512L), function(i) list(i, i * 3L, sprintf("Category %04d", i)))),
  data_fixture("empty", "Empty observations", list(column("x", "X", "number"), column("y", "Y", "number")), list()),
  data_fixture("all-missing", "Unavailable observations", list(column("x", "X", "number"), column("y", "Y", "number")),
    list(list(NULL, 1), list(NULL, 2), list(NULL, NULL))),
  data_fixture("historical", "Historical schema", list(column("x", "Before rename", "number"), column("y", "Result", "number")),
    list(list(1, 2), list(NULL, 4))),
  data_fixture("derived", "Derived schema", list(column("x", "Distance", "number"), column("y", "Duration", "number")),
    list(list(1, 2), list(2, 4)))
)
fixture_map <- setNames(fixtures, vapply(fixtures, `[[`, "", "id"))
count_state <- function(dataset, variables, pair_spec) {
  status <- dataset$states[variables]
  rows <- length(dataset$rows)
  # Matrix reductions classify aligned source rows and resolve overlaps by the documented priority.
  bad <- setNames(lapply(c("censored", "invalid", "unresolved", "missing"), function(kind) {
    if (!rows) return(logical())
    rowSums(vapply(status, function(vector) vector == kind, logical(rows))
             |> matrix(nrow = rows)) > 0
  }), c("censored", "invalid", "unresolved", "missing"))
  eligible <- rep(TRUE, rows)
  counts <- lapply(names(bad), function(kind) {
    mask <- eligible & bad[[kind]]
    eligible <<- eligible & !mask
    sum(mask)
  })
  names(counts) <- names(bad)
  c(pair_spec, list(eligible = sum(eligible), excluded = sum(!eligible), counts = counts,
                    rowIndices = as.list(which(eligible) - 1L)))
}
eligibility_case <- function(id, dataset, x, y, policy, selections = list(), mode = "all-combinations") {
  d <- fixture_map[[dataset]]
  roles <- c(list(x = as.list(x), y = as.list(y)), lapply(selections, as.list))
  companions <- selections[intersect(names(selections), c("group", "size", "facet", "facetRow", "facetColumn"))]
  pairs <- oracle_pairs(x, y, mode)$pairs
  results <- lapply(pairs, function(p) {
    variables <- if (policy == "listwise") unique(unlist(roles)) else unique(c(p$x, p$y, unlist(companions)))
    count_state(d, variables, p)
  })
  list(id = id, dataset = dataset, policy = policy, mode = mode, roles = roles,
       expected = list(mode = "exact", examinedRows = length(d$rows), totalRows = length(d$rows), pairs = results))
}
eligibility <- list(
  eligibility_case("marketing-pairwise", "marketing", c("cost", "visits"), "revenue", "pairwise"),
  eligibility_case("marketing-listwise", "marketing", c("cost", "visits"), "revenue", "listwise"),
  eligibility_case("marketing-companion", "marketing", c("cost", "visits"), "revenue", "pairwise", list(group = "region")),
  eligibility_case("finance-accounts", "finance", "forecast", "actual", "pairwise", list(tooltip = "account")),
  eligibility_case("finance-accounts-listwise", "finance", "forecast", "actual", "listwise", list(tooltip = "account")),
  eligibility_case("mining-corresponding", "mining", c("grade", "flow"), c("recovery", "yield"), "pairwise", list(), "corresponding"),
  eligibility_case("healthcare-volume", "healthcare", "wait", "load", "listwise", list(group = "unit")),
  eligibility_case("retail-key", "retail", "quantity", "sales", "pairwise", list(label = "item")),
  eligibility_case("engineering-status", "engineering", "duration", "actual", "pairwise", list(symbol = "stage")),
  eligibility_case("environment-phase-1.5", "environment", "temp", "assay", "pairwise"),
  eligibility_case("environment-group", "environment", "temp", "assay", "pairwise", list(group = "station")),
  eligibility_case("label-identity", "labels", "a", "b", "pairwise"),
  eligibility_case("wide-pinned-columns", "wide", "field-1999", "field-2000", "pairwise"),
  eligibility_case("high-cardinality-groups", "high-cardinality", "x", "y", "pairwise", list(group = "group")),
  eligibility_case("empty-dataset", "empty", "x", "y", "pairwise"),
  eligibility_case("all-missing-eligible", "all-missing", "x", "y", "pairwise"),
  eligibility_case("historical-pinned", "historical", "x", "y", "pairwise"),
  eligibility_case("derived-pinned", "derived", "x", "y", "pairwise")
)
values <- function(dataset, key) {
  d <- fixture_map[[dataset]]
  offset <- match(key, vapply(d$columns, `[[`, "", "key"))
  vapply(d$rows, function(row) {
    value <- row[[offset]]
    if (is.numeric(value)) value else NA_real_
  }, numeric(1L))
}
off <- function(mask) as.list(which(mask) - 1L)
weights <- values("healthcare", "weight")
frequencies <- values("retail", "frequency")
sizes <- values("manufacturing", "sample")
defective <- values("manufacturing", "defective")
defect <- values("manufacturing", "defect")
exposure <- values("manufacturing", "exposure")
times <- values("finance", "time")
complete_times <- times[!is.na(times)]
constraints <- list(
  list(id = "analytic-weight", dataset = "healthcare", role = "weight", column = "weight", violations = off(weights < 0), missing = off(is.na(weights))),
  list(id = "frequency", dataset = "retail", role = "frequency", column = "frequency", violations = off(frequencies < 0 | frequencies != trunc(frequencies)), missing = off(is.na(frequencies))),
  list(id = "sample-size", dataset = "manufacturing", role = "sampleSize", column = "sample", violations = off(sizes <= 0), missing = off(is.na(sizes))),
  list(id = "defective-over-size", dataset = "manufacturing", role = "defectiveCount", column = "defective", companion = "sample",
       violations = off(defective < 0), exceedsSampleSize = off(defective > sizes), missing = off(is.na(defective) | is.na(sizes))),
  list(id = "defects-can-exceed-size", dataset = "manufacturing", role = "defectCount", column = "defect", companion = "sample",
       violations = off(defect < 0), legitimateAboveSample = off(defect > sizes)),
  list(id = "positive-exposure", dataset = "manufacturing", role = "exposure", column = "exposure", violations = off(exposure <= 0), missing = off(is.na(exposure))),
  list(id = "temporal-order", dataset = "finance", role = "time", column = "time",
       duplicateCount = sum(duplicated(complete_times)), decreases = sum(diff(complete_times) < 0),
       unresolved = off(fixture_map$finance$states$time == "unresolved"), missing = off(fixture_map$finance$states$time == "missing"))
)
result <- list(schemaVersion = 1L, reference = paste("Base R", getRversion()), seed = 190162L,
  pairingCases = pairing, datasets = fixtures, eligibilityCases = eligibility, constraintCases = constraints)
writeBin(charToRaw(paste0(enc2utf8(source_json(result)), "\n")), args[1L])
