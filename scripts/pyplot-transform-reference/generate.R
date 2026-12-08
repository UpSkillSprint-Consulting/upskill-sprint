# Generate a deterministic, package-free reference oracle for PyPlot Phase 1.8.
# Rscript --vanilla scripts/pyplot-transform-reference/generate.R tests/fixtures/pyplot-reference/phase18-r.json
args <- commandArgs(trailingOnly = TRUE)
if (length(args) != 1L) stop("Pass the destination JSON file as the sole argument.")
options(OutDec = ".")
seed <- 180132L
set.seed(seed, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")

json <- function(value) {
  if (is.list(value)) {
    encoded <- vapply(value, json, "")
    if (is.null(names(value))) return(paste0("[", paste(encoded, collapse = ","), "]"))
    return(paste0("{", paste0(encodeString(names(value), quote = '"'), ":",
                              encoded, collapse = ","), "}"))
  }
  if (is.null(value)) return("null")
  if (length(value) != 1L) return(json(as.list(value)))
  if (is.na(value)) return("null")
  if (is.character(value)) return(encodeString(enc2utf8(value), quote = '"'))
  if (is.logical(value)) return(if (value) "true" else "false")
  if (!is.finite(value)) return("null")
  sprintf("%.17g", value)
}

datasets <- list()
cases <- list()

dataset <- function(id, domain, data, types = NULL, units = NULL) {
  columns <- lapply(names(data), function(name) {
    values <- data[[name]]
    type <- if (is.integer(values)) "integer" else if (is.numeric(values)) "number" else
      if (is.logical(values)) "boolean" else "text"
    if (!is.null(types) && name %in% names(types)) type <- unname(types[[name]])
    entry <- list(name = name, type = type)
    if (!is.null(units) && name %in% names(units)) entry$unit <- unname(units[[name]])
    entry
  })
  rows <- lapply(seq_along(data[[1L]]), function(i) unname(lapply(data, "[[", i)))
  datasets[[id]] <<- list(id = id, domain = domain, columns = columns, rows = rows)
  data
}

case <- function(id, family, inputs, parameters, expected, comparison = "exact") {
  cases[[length(cases) + 1L]] <<- list(id = id, family = family, datasets = as.list(inputs),
                                      parameters = parameters, comparison = comparison, expected = expected)
}

positions <- function(x) as.list(as.integer(x) - 1L)
indices <- function(x) positions(which(x))
rows_from <- function(frame, row_indices = seq_len(nrow(frame))) {
  lapply(row_indices, function(i) unname(lapply(frame, "[[", i)))
}

marketing <- dataset("marketing", "Marketing", list(
  Campaign = c("Spring", "Referral", "Spring", "A/B", "Follow-up", "Spring"),
  Channel = c("Search", "Email", "Search", "Direct", "Email", "Search"),
  Department = c("Marketing", "Finance", "Marketing", "Engineering", "Marketing", "Marketing"),
  Impressions = c(10000L, 7000L, 11000L, 9000L, 6000L, 1000L),
  Clicks = c(145L, 102L, 130L, 77L, 90L, 21L),
  Conversions = c(17L, 15L, 20L, 8L, 9L, 1L),
  Cost = c(60, 150, 10, 30, 200, 50), Revenue = c(12000, 8000, 15000, 9000, 6000, NA_real_)))
finance <- dataset("finance", "Finance", list(
  Account = c("001", "002", "010", "011", "012", "013"),
  TransactionDate = unclass(as.Date("2025-01-01") + c(0, 0, 2, 3, 6, 8)),
  Department = c("A", "A", "A", "B", "B", NA_character_),
  Budget = c(9, 21, 18, 25, 70, 5), ActualCost = c(12, 19, 18, 31, 61, 4),
  Revenue = c(10, 20, NA_real_, 30, 50, 100),
  Profit = c(-2, 1, NA_real_, -1, -11, 96)),
  types = c(TransactionDate = "date"), units = c(Revenue = "CAD", ActualCost = "CAD"))
manufacturing <- dataset("manufacturing", "Manufacturing", list(
  Product = c("Bolt", "Nut", "Bolt", "Nut", "Tie", "Tie"),
  Machine = c("M1", "M2", "M1", "M2", "M2", "M2"),
  Shift = c("B", "A", "B", "B", "A", "A"),
  Measurement = c(2, 4, 4, NA_real_, 7, 9),
  DefectCount = c(0L, 2L, 1L, 0L, 2L, 1L),
  InspectionStatus = c(TRUE, FALSE, TRUE, NA, FALSE, TRUE)), units = c(Measurement = "mm"))
mining <- dataset("mining", "Mining", list(
  OreSource = c("North", "Nord", "Sud", "Étage", "North", "Sud", "Nord"),
  Grade = c(1, 2, 2, 4, 5, NA_real_, 8), Recovery = c(.77, .81, .79, .84, .89, .75, .92),
  Throughput = c(170, 190, 194, 185, 209, 205, 210),
  Equipment = c("E02", "E01", "E01", "E03", "E02", "E02", "E01"),
  OperatingDate = unclass(as.Date("2025-08-01") + 0:6)),
  types = c(OperatingDate = "date"), units = c(Grade = "g/t", Throughput = "t/h"))
healthcare <- dataset("healthcare", "Synthetic healthcare operations", list(
  ServiceCategory = c("Intake", "Intake", "Imaging", "Lab", "Lab", "Imaging"),
  WaitingTime = c(10, NA_real_, 25, 22, NA_real_, 30),
  AppointmentStatus = c("Booked", "Complete", "Booked", "Complete", "Booked", "Complete"),
  Department = c("A", "A", "B", "A", "A", "B"), DailyVolume = c(56L, 50L, 30L, 42L, 44L, 31L)),
  units = c(WaitingTime = "min"))
retail <- dataset("retail", "Retail", list(
  CustomerKey = c("001", "001", "004", NA_character_, "001|04", "A"),
  ProductKey = c("04", "04", "07", "04", "X", "B|C"),
  OrderKey = c("O001", "O002", "O003", "O004", "O005", "O006"),
  Quantity = c(3L, 4L, 1L, 2L, 1L, 5L), UnitPrice = c(12, 12, 45, 12, 3, 17),
  Region = c("North", "North", "South", "East", "West", "North")))
retail_lookup <- dataset("retail_lookup", "Retail composite lookup", list(
  CustomerKey = c("001", "001", "001", "001|04", "A|B", NA_character_, "A"),
  ProductKey = c("04", "04", "X", "X", "C", "04", "B|C"),
  Label = c("Primary", "Secondary", "Unmatched", "Exact delimiter", "Collision guard", "Missing key", "Exact composite")))
engineering <- dataset("engineering", "Engineering projects", list(
  Project = c("P1", "P1", "P2", "P2", "P2"), Activity = c("Design", "Build", "Design", "Build", "Review"),
  PlannedDuration = c(7, 24, 10, 23, 3), ActualDuration = c(8, 28, NA_real_, 20, 4),
  PlannedCost = c(100, 800, 220, 640, 45), ActualCost = c(122, 750, NA_real_, 711, 60),
  CompletionStatus = c(TRUE, TRUE, FALSE, TRUE, TRUE)))
environmental_elapsed <- seq(0, by = 15, length.out = 8L)
environmental <- dataset("environmental", "Environmental monitoring", list(
  Station = rep(c("S-01", "S-02"), each = 4L), ObservationTime = environmental_elapsed * 60000,
  Temperature = round(stats::rnorm(8L, 20, 2), 2L),
  Concentration = list(.2, "<0.10", .4, NA_real_, 0, "bad", .1, .08),
  DetectionLimitIndicator = c(FALSE, TRUE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE),
  MeasurementStatus = c("OK", "Censored", "OK", "Missing", "OK", "Invalid", "OK", "OK")),
  types = c(ObservationTime = "time", Concentration = "number"), units = c(Temperature = "C", Concentration = "mg/L"))

wide <- dataset("wide", "Retail monthly sales", list(
  Product = c("A", "B"), January = c(100, 80), February = c(120, 90), March = c(130, 95)))
long_frame <- reshape(as.data.frame(wide), direction = "long",
                      varying = c("January", "February", "March"), times = c("January", "February", "March"),
                      idvar = "Product", timevar = "Month", v.names = "Sales")
months <- names(wide)[-1L]
long_frame <- long_frame[order(match(long_frame$Product, wide$Product), match(long_frame$Month, months)), ]
long <- dataset("long", "Retail long sales", as.list(long_frame[c("Product", "Month", "Sales")]))
long_dups <- dataset("long_dups", "Retail duplicate pivot cells", list(
  Product = c("A", "A", "A", "B"), Month = c("Jan", "Jan", "Feb", "Feb"), Sales = c(3, 7, 9, 5)))
typed <- dataset("typed_keys", "Adversarial typed identities", list(
  Key = list(1, "1", TRUE, "001", 0, -0.0, "\u00E9", "e\u0301", "alpha|beta", NA_real_),
  ID = seq_len(10L)), types = c(Key = "mixed"))
tiny <- dataset("tiny", "Binary64 analytical edges", list(
  Values = c(0, .Machine$double.xmin * .Machine$double.eps, 2 * .Machine$double.xmin * .Machine$double.eps)))
offset <- dataset("offset", "Large baseline with exact integer deltas", list(Values = 2^48 + c(0, 8, 20, 36, 64)))
extreme <- dataset("extreme", "Opposite finite binary64 values", list(Values = c(-1e308, 0, 1e308)))
center_scale <- dataset("mixed_magnitude_center", "Cancellation across measurement scales",
                        list(Values = c(1e308, -1e308, 1e-20)))
minmax_scale <- dataset("mixed_magnitude_minmax", "Small and large positive measurements",
                        list(Values = c(0, 1e-20, 1e308)))
empty <- dataset("empty", "Retail empty append input", lapply(retail, "[", integer()))
one <- dataset("single", "Singleton and all-missing columns", list(A = 7, B = NA_real_, C = ""))
pivot_amplification <- list(rows = 10000L, groups = 5000L, categories = 2000L, cells = 10005000L)

# Each reference family uses an R primitive or an explicit mathematical definition.
eligible <- marketing$Department == "Marketing" & marketing$Revenue >= 1e4
case("filter_marketing_threshold", "filter", "marketing", list(department = "Marketing", minimum = 1e4),
     list(sourceRows = indices(eligible), rowCount = sum(eligible, na.rm = TRUE), unknown = sum(is.na(eligible))))
condition <- (marketing$Department == "Marketing" & marketing$Revenue >= 1e4) |
  (marketing$Department == "Engineering" & startsWith(marketing$Campaign, "A"))
case("filter_marketing_groups", "filter", "marketing", list(secondDepartment = "Engineering", prefix = "A"),
     list(sourceRows = indices(condition), unknown = sum(is.na(condition))))
missing <- is.na(healthcare$WaitingTime)
case("remove_missing_wait", "missing", "healthcare", list(column = "WaitingTime", method = "complete"),
     list(sourceRows = indices(!missing), removed = sum(missing)))
case("filter_censoring", "filter", "environmental",
     list(column = "Concentration", operator = "isCensored"),
     list(sourceRows = indices(environmental$DetectionLimitIndicator)))

stable <- order(-manufacturing$Measurement, manufacturing$Machine,
                seq_along(manufacturing$Machine), method = "radix", na.last = TRUE)
case("sort_multikey_null_last", "sort", "manufacturing",
     list(columns = list("Measurement", "Machine"), directions = list("descending", "ascending"), missing = "last"),
     list(sourceRows = positions(stable)))
for (method in c("min", "max", "average", "dense", "ordinal", "sequence")) {
  x <- manufacturing$Measurement
  ranks <- switch(method, dense = match(x, sort(unique(x))), ordinal = rank(x, na.last = "keep", ties.method = "first"),
                  sequence = seq_along(x), rank(x, na.last = "keep", ties.method = method))
  case(paste0("rank_", method), "rank", "manufacturing",
       list(column = "Measurement", method = method), list(values = as.list(unname(ranks))))
}
cols <- c("Account", "Revenue", "TransactionDate")
case("select_reorder", "select", "finance", list(columns = as.list(cols)),
     list(columns = as.list(cols), rows = rows_from(as.data.frame(finance[cols]))))
case("convert_integer_strict", "convert", "manufacturing", list(column = "DefectCount", outputType = "text"),
     list(values = as.list(as.character(manufacturing$DefectCount)), outputType = "text"))
case("calculate_net_margin", "calculate", "finance", list(numerator = "Profit", denominator = "Revenue"),
     list(values = as.list(finance$Profit / finance$Revenue)), "numerical")
case("calculate_conditional_budget", "calculate", "finance", list(actual = "ActualCost", planned = "Budget"),
     list(values = as.list(ifelse(finance$ActualCost > finance$Budget, "Over budget", "Within budget"))))
case("calculate_calendar_day", "calculate", "finance", list(column = "TransactionDate", functionName = "DAY"),
     list(values = as.list(as.integer(format(as.Date(finance$TransactionDate, origin = "1970-01-01"), "%d")))))

modes <- function(x) {
  x <- x[!is.na(x)]
  if (!length(x)) return(NA_real_)
  unique(x)[which.max(tabulate(match(x, unique(x))))]
}
for (method in c("constant", "mean", "median", "mode", "groupMean", "groupMedian", "groupMode")) {
  values <- healthcare$WaitingTime
  if (grepl("^group", method)) {
    estimator <- switch(method, groupMean = mean, groupMedian = stats::median, groupMode = modes)
    for (group in unique(healthcare$ServiceCategory)) {
      mask <- healthcare$ServiceCategory == group
      values[mask & missing] <- estimator(values[mask & !missing])
    }
  } else {
    replacement <- switch(method, constant = 18, mean = mean(values, na.rm = TRUE),
                          median = stats::median(values, na.rm = TRUE), mode = modes(values))
    values[missing] <- replacement
  }
  case(paste0("impute_", method), "impute", "healthcare",
       list(column = "WaitingTime", method = method, group = if (grepl("^group", method)) "ServiceCategory" else NULL,
            constant = if (method == "constant") 18 else NULL),
       list(values = as.list(values), indicator = as.list(missing & !is.na(values))), "numerical")
}
series <- dataset("ordered_missing", "Ordered environmental gap", list(
  Group = c("S1", "S1", "S1", "S1", "S2", "S2", "S2"),
  Tick = c(0, 1, 4, 9, 0, 2, 3), Value = c(10, NA_real_, 30, NA_real_, NA_real_, 7, 9)))
for (method in c("forward", "backward", "linear")) {
  values <- series$Value
  for (group in unique(series$Group)) {
    mask <- series$Group == group
    step <- series$Tick[mask]
    observations <- series$Value[mask]
    if (method == "linear") {
      values[mask] <- stats::approx(step, observations, xout = step, rule = 1)$y
    } else {
      used <- if (method == "forward") findInterval(step, step[!is.na(observations)]) else
        length(which(!is.na(observations))) + 1L - findInterval(-step, sort(-step[!is.na(observations)]))
      values[mask] <- c(NA_real_, observations[!is.na(observations)], NA_real_)[used + 1L]
    }
  }
  case(paste0("impute_", method), "impute", "ordered_missing",
       list(column = "Value", method = method, order = "Tick", group = "Group"),
       list(values = as.list(values), indicator = as.list(is.na(series$Value) & !is.na(values))), "numerical")
}

labels <- c("Search" = "Paid", "Email" = "Owned", "Direct" = "Owned")
case("recode_channel_mapping", "recode", "marketing", list(column = "Channel", map = as.list(labels)),
     list(values = as.list(unname(labels[marketing$Channel]))))
case("recode_typed_keys", "recode", "typed_keys", list(column = "Key", typed = TRUE),
     list(values = as.list(c("numeric", "text", "boolean", "identifier", "positive zero",
                             "negative zero", "\u00E9", "e\u0301", "alpha|beta", NA_character_))))
for (method in c("fixed", "width", "quantile")) {
  x <- mining$Grade
  bounds <- switch(method, fixed = c(1, 2, 4, 8), width = seq(min(x, na.rm = TRUE), max(x, na.rm = TRUE), length.out = 4),
                   quantile = unique(as.numeric(stats::quantile(x, c(0, 1/3, 2/3, 1), na.rm = TRUE, type = 7L))))
  membership <- findInterval(x, bounds, rightmost.closed = TRUE)
  case(paste0("bin_", method), "bin", "mining", list(column = "Grade", method = method, bins = 3L,
       boundaries = if (method == "fixed") as.list(bounds) else NULL),
       list(boundaries = as.list(bounds), membership = as.list(membership - 1L), actualBins = length(bounds) - 1L),
       "numerical")
}
for (method in c("sample", "population", "robust", "minMax")) {
  x <- manufacturing$Measurement
  n <- sum(!is.na(x))
  expected <- switch(method, sample = as.numeric(scale(x)),
                     population = as.numeric(scale(x)) / sqrt((n - 1L) / n),
                     robust = (x - stats::median(x, na.rm = TRUE)) / stats::IQR(x, na.rm = TRUE, type = 7L),
                     minMax = (x - min(x, na.rm = TRUE)) / diff(range(x, na.rm = TRUE)))
  case(paste0("scale_", method), "scale", "manufacturing",
       list(column = "Measurement", method = method), list(values = as.list(expected)), "numerical")
}
translated_offsets <- offset$Values - offset$Values[1L]
case("scale_large_offset", "scale", "offset", list(column = "Values", method = "sample"),
     list(values = as.list(as.numeric(scale(translated_offsets)))), "numerical")
case("scale_large_range", "scale", "extreme", list(column = "Values", method = "minMax"),
     list(values = as.list((extreme$Values / 1e308 + 1) / 2)), "numerical")
case("scale_subnormal", "scale", "tiny", list(column = "Values", method = "sample"),
     list(values = as.list(as.numeric(scale(tiny$Values / tiny$Values[2L])))), "numerical")
case("scale_mixed_magnitude_center", "scale", "mixed_magnitude_center", list(column = "Values", method = "center"),
     list(values = as.list(c(center_scale$Values[1:2], center_scale$Values[3L] * 2 / 3))), "numerical")
case("scale_mixed_magnitude_minmax", "scale", "mixed_magnitude_minmax",
     list(column = "Values", method = "minMax", lower = 0, upper = 1e308),
     list(values = as.list(minmax_scale$Values)), "numerical")

values <- mining$Grade
for (method in c("ln", "log10", "sqrt", "reciprocal", "abs", "power", "offset", "multiply", "center",
                 "boxCox", "boxCoxZero", "yeoJohnson", "yeoJohnsonTwo")) {
  input <- if (startsWith(method, "yeo")) "mixed_sign_math" else "mining"
  x <- if (input == "mixed_sign_math") c(-8, -1, 0, 1, 7, NA_real_) else values
  if (input == "mixed_sign_math" && is.null(datasets[[input]]))
    dataset(input, "Mixed-sign scale", list(Grade = x))
  lambda <- if (method == "yeoJohnsonTwo") 2 else if (method == "boxCoxZero") 0 else .25
  yeo <- function(z) {
    if (is.na(z)) return(NA_real_)
    if (z >= 0) return(((1 + z)^lambda - 1) / lambda)
    if (lambda == 2) return(-log1p(-z))
    -((1 - z)^(2 - lambda) - 1) / (2 - lambda)
  }
  expected <- switch(method, ln = log(x), log10 = log10(x), sqrt = sqrt(x), reciprocal = 1 / x,
                     abs = abs(x), power = x^2, offset = x + 7, multiply = x * 3, center = x - mean(x, na.rm = TRUE),
                     boxCox = (x^lambda - 1) / lambda, boxCoxZero = log(x),
                     yeoJohnson = vapply(x, yeo, 0.0), yeoJohnsonTwo = vapply(x, yeo, 0.0))
  case(paste0("math_", method), "math", input, list(column = "Grade", method = method, lambda = lambda,
       power = if (method == "power") 2 else NULL, offset = if (method == "offset") 7 else NULL,
       factor = if (method == "multiply") 3 else NULL), list(values = as.list(expected)), "numerical")
}
lambda_minimum <- .Machine$double.xmin * .Machine$double.eps
near_limiting_yj <- function(x, branch) {
  if (is.na(x)) return(NA_real_)
  if (branch == "zero")
    return(if (x >= 0) log1p(x) else -((1 - x)^2 - 1) / 2)
  if (x >= 0) return(((1 + x)^2 - 1) / 2)
  -log1p(-x)
}
signed <- c(-8, -1, 0, 1, 7, NA_real_)
case("math_boxCoxNearZero", "math", "mining", list(column = "Grade", method = "boxCox", lambda = lambda_minimum),
     list(values = as.list(log(mining$Grade))), "numerical")
case("math_yeoJohnsonNearZero", "math", "mixed_sign_math",
     list(column = "Grade", method = "yeoJohnson", lambda = lambda_minimum),
     list(values = as.list(vapply(signed, near_limiting_yj, 0.0, branch = "zero"))), "numerical")
case("math_yeoJohnsonNearTwo", "math", "mixed_sign_math",
     list(column = "Grade", method = "yeoJohnson", lambda = 2 - .Machine$double.eps),
     list(values = as.list(vapply(signed, near_limiting_yj, 0.0, branch = "two"))), "numerical")

for (method in c("lag", "lead", "diff", "pct", "cumSum", "cumCount")) {
  vals <- series$Value
  for (group in unique(series$Group)) {
    mask <- series$Group == group
    x <- series$Value[mask]
    prior <- c(NA_real_, head(x, -1L))
    vals[mask] <- switch(method, lag = prior, lead = c(tail(x, -1L), NA_real_),
                         diff = x - prior, pct = 100 * (x - prior) / prior,
                         cumSum = ifelse(is.na(x), NA_real_, cumsum(replace(x, is.na(x), 0))),
                         cumCount = cumsum(!is.na(x)))
  }
  case(paste0("ordered_", method), "ordered", "ordered_missing",
       list(column = "Value", method = method, order = "Tick", group = "Group"),
       list(values = as.list(vals)), "numerical")
}

for (method in c("stack", "unpivot")) {
  case(paste0("reshape_", method), "reshape", "wide",
       list(method = method, ids = list("Product"), values = as.list(months), header = "Month", value = "Sales"),
       list(columns = list("Product", "Month", "Sales"), rows = rows_from(long_frame[c("Product", "Month", "Sales")]),
            sourceRows = positions(match(long_frame$Product, wide$Product)),
            sourceColumns = as.list(match(long_frame$Month, names(wide)) - 1L)))
}
wide_again <- reshape(long_frame, direction = "wide", idvar = "Product", timevar = "Month", v.names = "Sales")
names(wide_again) <- sub("^Sales\\.", "", names(wide_again))
case("reshape_unstack", "reshape", "long", list(method = "unstack", ids = list("Product"), header = "Month", value = "Sales"),
     list(columns = as.list(names(wide)), rows = rows_from(wide_again[names(wide)])))
for (method in c("sum", "mean", "median", "count", "min", "max", "first", "last")) {
  combine <- switch(method, sum = sum, mean = mean, median = stats::median, count = length,
                    min = min, max = max, first = function(x) x[1L], last = function(x) tail(x, 1L))
  out <- with(long_dups, tapply(Sales, list(factor(Product, levels = unique(Product)),
                                           factor(Month, levels = unique(Month))), combine,
                                    default = if (method == "count") 0 else NA))
  expected <- rows_from(data.frame(Product = rownames(out), out, check.names = FALSE))
  case(paste0("pivot_", method), "reshape", "long_dups",
       list(method = "pivot", ids = list("Product"), header = "Month", value = "Sales", aggregation = method),
       list(columns = c(list("Product"), as.list(colnames(out))), rows = expected))
}
case("pivot_reject_duplicates", "rejection", "long_dups", list(family = "pivot", aggregation = "reject"),
     list(reason = "duplicate combinations"))
case("pivot_width_preflight", "rejection", "long_dups", list(family = "pivot", dimensions = pivot_amplification),
     list(reason = "predicted output exceeds existing registry ceilings"))
case("append_retail_empty", "append", c("retail", "empty"), list(match = "schema"),
     list(rows = rows_from(as.data.frame(retail)), rowCount = length(retail$OrderKey)))

# Base merge determines equivalences and multiplicity. Complete-case projections enforce
# the requested SQL-style missing-key rejection before merge and permit exact row mapping.
left <- as.data.frame(retail)
right <- as.data.frame(retail_lookup)
left$leftIndex <- seq_len(nrow(left))
right$rightIndex <- seq_len(nrow(right))
keys <- c("CustomerKey", "ProductKey")
matches <- merge(left[complete.cases(left[keys]), c(keys, "leftIndex")],
                 right[complete.cases(right[keys]), c(keys, "rightIndex")], by = keys)
lp <- matches$leftIndex
rp <- matches$rightIndex
lo <- setdiff(left$leftIndex, lp)
ro <- setdiff(right$rightIndex, rp)
for (method in c("inner", "left", "right", "full", "semi", "anti")) {
  main <- data.frame(l = lp, r = rp)
  left_only <- data.frame(l = lo, r = rep(NA_integer_, length(lo)))
  right_only <- data.frame(l = rep(NA_integer_, length(ro)), r = ro)
  pairs <- switch(method, inner = main, left = rbind(main, left_only), right = rbind(main, right_only),
                  full = rbind(main, left_only, right_only),
                  semi = data.frame(l = unique(lp), r = rep(NA_integer_, length(unique(lp)))), anti = left_only)
  ranks <- if (method == "right") order(pairs$r, pairs$l, na.last = TRUE) else order(pairs$l, pairs$r, na.last = TRUE)
  case(paste0("join_", method), "join", c("retail", "retail_lookup"),
       list(method = method, leftKeys = as.list(keys), rightKeys = as.list(keys), missingMatch = FALSE),
       list(rowCount = nrow(pairs), sourceRows = rows_from(pairs - 1L, ranks),
            unmatchedLeft = length(lo), unmatchedRight = length(ro),
            matchedKeyCount = nrow(unique(matches[keys])),
            cardinality = "many-to-many"))
}

group_names <- unique(finance$Department[!is.na(finance$Department)])
grouped <- lapply(group_names, function(group) {
  indices <- which(finance$Department == group)
  source <- finance$Revenue[indices]
  values <- source[!is.na(source)]
  n <- length(values)
  sample_sd <- stats::sd(values)
  q90 <- as.numeric(stats::quantile(values, .9, type = 7L))
  list(group = group, sourceRows = positions(indices), rowCount = length(source), validCount = n,
       missingCount = sum(is.na(source)), invalidCount = 0L, distinctCount = length(unique(values)),
       sum = sum(values), mean = mean(values), median = stats::median(values), min = min(values), max = max(values),
       range = diff(range(values)), sampleSD = sample_sd, populationSD = sample_sd * sqrt((n - 1L) / n),
       sampleVariance = stats::var(values), populationVariance = stats::var(values) * ((n - 1L) / n),
       standardError = sample_sd / sqrt(n), percentile90 = q90, iqr = stats::IQR(values, type = 7L))
})
case("aggregate_finance", "aggregate", "finance",
     list(by = list("Department"), value = "Revenue", missingGroup = "exclude", percentile = .9),
     list(groups = grouped), "numerical")

if (anyDuplicated(vapply(cases, "[[", "", "id"))) stop("Reference case IDs must be unique.")
indented_array <- function(values) paste0("[\n    ", paste(vapply(values, json, ""), collapse = ",\n    "), "\n  ]")
contents <- paste0("{\n  \"fixtureVersion\": 1,\n  \"generator\": ",
  json(list(environment = "base R", version = paste(R.version$major, R.version$minor, sep = "."), seed = seed,
            tolerance = list(relative = 2e-12, dimensionlessAbsolute = 2e-13, physicalAbsolute = 4e-323))),
  ",\n  \"datasets\": ", indented_array(unname(datasets)),
  ",\n  \"cases\": ", indented_array(cases), "\n}\n")
writeBin(charToRaw(enc2utf8(contents)), args[[1L]])
cat(length(datasets), "datasets and", length(cases), "cases written with", R.version.string, "\n")
