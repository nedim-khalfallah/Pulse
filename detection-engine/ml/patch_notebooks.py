"""
Patches all four ML notebooks with improved settings:
  01_network_eda.ipynb      — correlation threshold 0.97 → 0.99 (keeps ~50 features vs 18)
  03_network_training.ipynb — BAYES_ITER 30 → 50
  04_host_training.ipynb    — BAYES_ITER 30 → 50
"""
import json
from pathlib import Path

BASE = Path(".")

# ── 1. Network EDA — loosen correlation threshold ────────────────────────────
nb_path = BASE / "01_network_eda.ipynb"
with open(nb_path, encoding="utf-8") as f:
    nb = json.load(f)

changed = 0
for cell in nb["cells"]:
    if cell["cell_type"] != "code":
        continue
    new_src = []
    for line in cell["source"]:
        if "threshold=0.97" in line:
            line = line.replace("threshold=0.97", "threshold=0.99")
            changed += 1
        new_src.append(line)
    cell["source"] = new_src
    # clear old outputs so stale results don't confuse things
    cell["outputs"] = []
    cell["execution_count"] = None

with open(nb_path, "w", encoding="utf-8") as f:
    json.dump(nb, f, indent=1)
print(f"01_network_eda.ipynb        : {changed} change(s)  (threshold 0.97 -> 0.99)")

# ── 2. Training notebooks — more Bayesian iterations ─────────────────────────
for nb_name in ["03_network_training.ipynb", "04_host_training.ipynb"]:
    nb_path = BASE / nb_name
    with open(nb_path, encoding="utf-8") as f:
        nb = json.load(f)

    changed = 0
    for cell in nb["cells"]:
        if cell["cell_type"] != "code":
            continue
        new_src = []
        for line in cell["source"]:
            if "BAYES_ITER = 30" in line:
                line = line.replace("BAYES_ITER = 30", "BAYES_ITER = 50")
                changed += 1
            new_src.append(line)
        cell["source"] = new_src
        cell["outputs"] = []
        cell["execution_count"] = None

    with open(nb_path, "w", encoding="utf-8") as f:
        json.dump(nb, f, indent=1)
    print(f"{nb_name:35s}: {changed} change(s)  (BAYES_ITER 30 -> 50)")

# ── 3. Verify JSON is still valid ────────────────────────────────────────────
print()
for nb_name in ["01_network_eda.ipynb", "03_network_training.ipynb", "04_host_training.ipynb"]:
    try:
        with open(BASE / nb_name, encoding="utf-8") as f:
            json.load(f)
        print(f"  JSON valid : {nb_name}")
    except Exception as e:
        print(f"  JSON ERROR : {nb_name} — {e}")

print("\nDone. Re-run notebooks in this order:")
print("  1. 01_network_eda.ipynb      (from feature-selection cell onward)")
print("  2. 03_network_training.ipynb (full)")
print("  3. 04_host_training.ipynb    (full, BAYES_ITER increase only)")
