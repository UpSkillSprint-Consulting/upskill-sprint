# Independent Phase 1.7 fixtures using base R statistics and fixed synthetic data.
# Run from the repository root:
# Rscript --vanilla scripts/pyplot-profile-reference/generate.R tests/fixtures/pyplot-reference/phase17-r.json

arguments <- commandArgs(trailingOnly = TRUE)
if (length(arguments) != 1L) stop("Pass the destination JSON file as the sole argument.")

# Stable ordering and round-trippable binary64 inputs without requiring packages.
json <- function(x) {
  if (is.list(x)) {
    if (is.null(names(x))) return(paste0("[", paste(vapply(x, json, ""), collapse = ","), "]"))
    values <- paste0(encodeString(names(x), quote = '"'), ":", vapply(x, json, ""))
    return(paste0("{", paste(values, collapse = ","), "}"))
  }
  if (is.null(x)) return("null")
  if (length(x) != 1L) return(json(as.list(x)))
  if (is.na(x)) return("null")
  if (is.character(x)) return(encodeString(x, quote = '"'))
  if (is.logical(x)) return(if (x) "true" else "false")
  if (!is.finite(x)) return("null")
  sprintf("%.17g", x)
}

percentiles <- c(.01, .05, .10, .25, .50, .75, .90, .95, .99)
base <- function(x, probabilities = percentiles, bins = NULL, ratio_scale = FALSE) {
  n <- length(x)
  mean_value <- if (n) mean(x) else NA_real_
  sample_variance <- if (n >= 2L) stats::var(x) else NA_real_
  population_variance <- if (n == 1L) 0 else sample_variance * (n - 1L) / n
  sample_sd <- if (n >= 2L) stats::sd(x) else NA_real_
  population_sd <- sqrt(population_variance)
  quantiles <- if (n) unname(stats::quantile(x, probabilities, type = 7L)) else numeric()
  base_quantiles <- if (n) unname(stats::quantile(x, c(.25, .5, .75), type = 7L)) else rep(NA_real_, 3L)
  iqr <- if (n) stats::IQR(x, type = 7L) else NA_real_
  if (n >= 2L && is.finite(population_sd) && population_sd > 0) {
    centered <- (x - mean_value) / population_sd
    g1 <- mean(centered^3)
    g2 <- mean(centered^4) - 3
  } else {
    g1 <- g2 <- NA_real_
  }
  metrics <- list(
    count = n, zeroCount = sum(x == 0), positiveCount = sum(x > 0), negativeCount = sum(x < 0),
    min = if (n) min(x) else NA_real_, max = if (n) max(x) else NA_real_,
    sum = if (n) sum(x) else NA_real_, sumOfSquares = if (n) sum(x^2) else NA_real_,
    range = if (n) diff(range(x)) else NA_real_, mean = mean_value, median = base_quantiles[2L],
    sampleVariance = sample_variance, populationVariance = population_variance,
    sampleStdDev = sample_sd, populationStdDev = population_sd, standardError = sample_sd / sqrt(n),
    coefficientOfVariation = if (ratio_scale && is.finite(mean_value) && mean_value != 0)
      100 * sample_sd / abs(mean_value) else NA_real_,
    meanAbsoluteDeviation = if (n) mean(abs(x - mean_value)) else NA_real_,
    medianAbsoluteDeviation = if (n) stats::mad(x, constant = 1) else NA_real_,
    geometricMean = if (n && all(x > 0)) exp(mean(log(x))) else NA_real_,
    harmonicMean = if (n && all(x > 0)) 1 / mean(1 / x) else NA_real_,
    populationSkewness = g1,
    sampleSkewness = if (n >= 3L) sqrt(n * (n - 1)) / (n - 2L) * g1 else NA_real_,
    populationExcessKurtosis = g2,
    sampleExcessKurtosis = if (n >= 4L)
      (n - 1L) / ((n - 2L) * (n - 3L)) * ((n + 1L) * g2 + 6) else NA_real_,
    iqr = iqr
  )
  fences <- c(base_quantiles[1L] - 1.5 * iqr, base_quantiles[3L] + 1.5 * iqr)
  inside <- if (n) x[x >= fences[1L] & x <= fences[2L]] else numeric()
  box <- if (n) list(q1 = base_quantiles[1L], median = base_quantiles[2L], q3 = base_quantiles[3L],
                      lowerFence = fences[1L], upperFence = fences[2L], lowerWhisker = min(inside),
                      upperWhisker = max(inside), below = sum(x < fences[1L]),
                      above = sum(x > fences[2L])) else NULL
  # tabulate's integer codes preserve round-trippable input identities, unlike table's printed labels.
  counts <- tabulate(match(x, unique(x)))
  duplicates <- list(distinct = length(counts), groups = sum(counts > 1L),
                     rows = sum(counts[counts > 1L]), extra = n - length(counts))
  histogram <- list()
  if (n) {
    if (min(x) == max(x)) {
      histogram <- list(list(lower = min(x), upper = max(x), count = n))
    } else {
      k <- if (is.null(bins)) grDevices::nclass.Sturges(x) else bins
      edges <- seq(min(x), max(x), length.out = k + 1L)
      membership <- findInterval(x, edges, rightmost.closed = TRUE)
      bucket_counts <- tabulate(membership, nbins = k)
      histogram <- lapply(seq_len(k), function(i)
        list(lower = edges[i], upper = edges[i + 1L], count = bucket_counts[i]))
    }
  }
  list(metrics = metrics, quantiles = as.list(quantiles), box = box,
       histogram = histogram, duplicates = duplicates)
}

# These parameters are language-independent and use integer arithmetic within
# binary64's exact integer range. The tests reconstruct the larger dataset.
generate_integers <- function(count, seed, modulo) {
  state <- seed
  values <- numeric(count)
  for (i in seq_len(count)) {
    state <- (state * 48271) %% 2147483647
    values[i] <- state %% modulo
  }
  values
}

case <- function(id, domain, x, options = list(), generator = NULL) {
  args <- c(list(x = x), options)
  rename <- c(ratio_scale = "ratioScale", probabilities = "percentiles")
  option_names <- names(options)
  if (length(option_names)) {
    for (i in seq_along(option_names))
      if (option_names[i] %in% names(rename)) names(options)[i] <- unname(rename[option_names[i]])
    if (!is.null(options$percentiles)) options$percentiles <- as.list(options$percentiles)
  }
  list(id = id, domain = domain, values = if (is.null(generator)) as.list(x) else NULL,
       generator = generator, options = if (length(options)) options else NULL,
       expected = do.call(base, args))
}

set.seed(740417L)
large <- list(count = 16384L, seed = 98317L, modulo = 1009L)
numeric_cases <- list(
  case("basic", "Manufacturing", 1:5, list(ratio_scale = TRUE)),
  case("constant", "Steel production", rep(7, 5), list(ratio_scale = TRUE)),
  case("singleton", "Mining", 10),
  case("empty", "Finance", numeric()),
  case("offset", "Engineering", 2^49 + c(-3, -2, 0, 2, 3)),
  case("small-representable", "Healthcare operations", 2^(-400) * c(1, 2, 3, 4, 5)),
  case("large-representable", "Engineering", 2^400 * c(1, 2, 3, 4, 5)),
  case("skewed", "Marketing", rexp(129)),
  case("heavy-tailed", "Finance", rt(257, df = 3)),
  case("multimodal", "Retail", c(rnorm(64, mean = 10), rnorm(64, mean = 20))),
  case("outlier", "Supply chain", c(0, 1, 2, 3, 4, 5, 75)),
  case("fixed-boundaries", "Education", 0:4, list(bins = 4L, probabilities = c(0, .125, .5, .875, 1))),
  case("ties-and-signs", "Manufacturing", c(-2, -1, -1, 0, 1, 1, 4)),
  case("large-seeded", "Steel production", do.call(generate_integers, large), generator = large)
)

pair <- function(id, x, y) {
  complete <- stats::complete.cases(x, y)
  xx <- x[complete]
  yy <- y[complete]
  n <- length(xx)
  sample_covariance <- if (n >= 2L) stats::cov(xx, yy) else NA_real_
  expected <- list(n = n, excluded = length(x) - n, sampleCovariance = sample_covariance,
                   populationCovariance = if (n == 1L) 0 else sample_covariance * (n - 1L) / n,
                   pearson = if (n >= 2L) suppressWarnings(stats::cor(xx, yy)) else NA_real_,
                   spearman = if (n >= 2L) suppressWarnings(stats::cor(xx, yy, method = "spearman")) else NA_real_)
  rows <- lapply(seq_along(x), function(i) list(x[i], y[i]))
  list(id = id, rows = rows, expected = expected)
}

pair_cases <- list(
  pair("positive-with-gap", c(10, NA, 30), c(20, 25, 40)),
  pair("negative", 1:5, 5:1),
  pair("zero", c(1, 2, 3), c(1, -2, 1)),
  pair("ties-and-paired-exclusion", c(1, 1, 2, 3, NA, 4, 4), c(10, 20, NA, 20, 90, 10, 40)),
  pair("constant", rep(1, 5L), 1:5)
)

# Signed zero, cancellation and out-of-range behavior are verified separately
# from these finite base-R cases by the hand-derived Node tests.
output <- list(generator = "Base R stats (seed 740417)", version = as.character(getRversion()),
               numeric = numeric_cases, pairs = pair_cases)
writeLines(json(output), con = arguments[1L], useBytes = TRUE)
