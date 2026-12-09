#!/usr/bin/env python3
"""Fix verify-logistics-prod marine regex to accept waves >= 1 m (e.g. 1.08 m),
not only 0.x and whole-meter values."""
import sys

PATH = "/tmp/my-project/ec-source/scripts/verify-logistics-prod.mjs"
OLD = "/wave 0\\.\\d+ m|wave \\d+ m/"
NEW = "/wave \\d+(\\.\\d+)? m/"

src = open(PATH).read()
if src.count(OLD) != 1:
    print(f"FATAL: expected exactly 1 occurrence, found {src.count(OLD)}")
    sys.exit(1)
open(PATH, "w").write(src.replace(OLD, NEW))
print("patched OK")
