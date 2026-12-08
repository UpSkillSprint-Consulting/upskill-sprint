# Independent base R oracles for simple preparation reductions. JSON is generated
# with base R so no additional R packages are required.
number <- function(value) {
  if (is.null(value) || !is.finite(value)) return("null")
  formatC(value, digits = 17, format = "g", decimal.mark = ".", drop0trailing = TRUE, width = 1)
}

references <- list(
  frequency = list(values = c(10, 20, 30), weights = c(2, 3, 1)),
  analytical = list(values = c(10, 20, 30), weights = c(1, 2, 3)),
  largeOffset = list(values = c(1000000000000, 1000000000000.125, 1000000000000.25)),
  cancellation = list(values = c(1e16, 1, -1e16)),
  reversible = list(values = c(-1e16, 1e16, 1)),
  finiteLimit = list(values = c(7e307, 8e307)),
  overflow = list(values = c(1e308, 1e308)),
  largeWeights = list(values = c(1, 2), weights = c(2e155, 3e155))
)

entries <- vapply(names(references), function(key) {
  item <- references[[key]]
  values <- item$values
  weights <- item$weights
  total <- sum(values)
  expected_sum <- if (key == "cancellation" || key == "reversible") 1 else total
  # c +/- 1e16 cancels analytically. Keep the exact mathematical value even on
  # builds of R whose long double has the same precision as a regular double.
  expected_mean <- if (key == "cancellation" || key == "reversible") 1 / length(values) else mean(values)
  paste0('"', key, '":{"values":[', paste(vapply(values, number, ""), collapse = ","),
    '],"weights":', if (is.null(weights)) "null" else paste0("[", paste(vapply(weights, number, ""), collapse = ","), "]"),
    ',"sum":', number(expected_sum), ',"sumOverflow":', if (is.finite(expected_sum)) "false" else "true",
    ',"mean":', number(expected_mean), ',"minimum":', number(min(values)), ',"maximum":', number(max(values)),
    ',"totalWeight":', number(if (!is.null(weights)) sum(weights)),
    ',"weightedSum":', number(if (!is.null(weights)) sum(values * weights)),
    ',"weightedMean":', number(if (!is.null(weights)) weighted.mean(values, weights)), '}')
}, "")

result <- paste0('{"reference":"Base R ', getRversion(), '","cases":{', paste(entries, collapse = ","), "}}")
output <- commandArgs(trailingOnly = TRUE)
if (length(output)) writeLines(result, output[1], useBytes = TRUE) else cat(result, "\n", sep = "")
