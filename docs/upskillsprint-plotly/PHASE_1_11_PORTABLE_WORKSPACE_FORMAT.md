# Portable workspace format

A .ppw archive starts with the ten bytes of PYPLOTWS1 followed by a newline as the tenth byte. The header continues with a big-endian unsigned 32-bit manifest length and its 32-byte SHA-256 digest. A UTF-8 JSON manifest precedes the ordered binary frames. Frames contain little-endian scalar data and each has a declared length and digest.

The complete archive limit is 160 MiB. The manifest limit is 24 MiB, each frame limit is 4 MiB, and there can be at most 120,000 frames. SHA-256 detects corruption. It does not authenticate the person who prepared a file.

Complete export captures the workspace. Configuration-only export saves dependency pins and analyst settings. Selected export includes selected data and the dependencies needed for lineage and configured views. Production import is disabled. The test worker can exercise validation and import.
