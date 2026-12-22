# Rscript scripts/generate-pyplot-quantile-qr11-reference.R <output path>
# Reference runtime recorded in the generated fixture.
args <- commandArgs(trailingOnly = TRUE)
if (length(args) != 1L) stop("Supply the output fixture path.")

i <- 0:13
x <- (((i * 17) %% 29) - 14) / 4
z <- (((i * 11) %% 19) - 9) / 5
group <- as.numeric(i %% 3 == 0)
design <- cbind(1, x, z, x^2, group, x * group)
y <- 5 + 0.9 * x - 0.4 * z + 0.07 * x^2 + 0.8 * group - 0.2 * x * group +
  sin(1.87 * (i + 1)) * (1 + 0.2 * abs(z))
taus <- c(0.001, 0.05, 0.2, 0.5, 0.8, 0.95, 0.999)
format_num <- function(x) sprintf("%.17g", x)
# With full column rank the check loss has a minimum at a vertex. Enumerate
# intersections where six residuals vanish, independently of simplex or HiGHS.
vertices <- combn(seq_along(y), ncol(design))
losses <- rep(Inf, length(taus))
for (column in seq_len(ncol(vertices))) {
  rows <- vertices[, column]
  square <- qr(design[rows, , drop = FALSE])
  if (square$rank < ncol(design)) next
  residual <- y - drop(design %*% qr.coef(square, y[rows]))
  positive <- mean(pmax(residual, 0))
  negative <- mean(pmax(-residual, 0))
  losses <- pmin(losses, taus * positive + (1 - taus) * negative)
}
stopifnot(all(is.finite(losses)))
records <- sprintf('    {"q": %s, "meanLoss": %s}', format_num(taus), format_num(losses))
writeLines(c(
  "{",
  sprintf('  "r": "%s",', getRversion()),
  '  "method": "base-r-residual-vertex-enumeration",',
  '  "rows": 14,',
  '  "terms": 6,',
  '  "models": [',
  paste(records, collapse = ",\n"),
  "  ]",
  "}"
), args[[1L]], useBytes = TRUE)
