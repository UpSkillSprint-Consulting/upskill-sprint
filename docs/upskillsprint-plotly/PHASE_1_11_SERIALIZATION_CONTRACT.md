# Serialization contract

Shared stores and typed arrays receive stable frame references in a single capture. Unsigned byte, unsigned 32-bit, and binary64 frames use little-endian order. Binary64 frames carry the original bits, including signed zero. Manifest scalars use an explicit representation for negative zero where JSON would alter it. Categorical dictionaries and separate cell state arrays preserve the distinction among valid, missing, and special observations. Date/time values retain the existing temporal representation and associated column metadata.

The worker bounds and digests the manifest and each frame. Reconstruction validates types, dimensions, indexes, reference integrity, ordered segments, and configured pins before publishing. The current archive uses bounded uncompressed frames. The compression comparison is recorded in the [performance qualification](PHASE_1_11_PERFORMANCE_QUALIFICATION.md).

[Portable format](PHASE_1_11_PORTABLE_WORKSPACE_FORMAT.md)
