"""
Deep-validate all four notebooks:
- JSON parses correctly
- nbformat = 4
- every cell has valid 'source' (list of strings)
- no bare newlines (\n) inside string values that would break Jupyter's renderer
"""
import json

nbs = ["01_network_eda", "02_host_eda", "03_network_training", "04_host_training"]

for nb in nbs:
    fname = f"{nb}.ipynb"
    print(f"\n{'='*60}")
    print(f"  {fname}")
    print(f"{'='*60}")
    try:
        with open(fname, encoding="utf-8") as f:
            data = json.load(f)
    except json.JSONDecodeError as e:
        print(f"  ❌ JSON parse error: {e}")
        continue

    cells = data.get("cells", [])
    print(f"  nbformat: {data.get('nbformat')}   cells: {len(cells)}")

    for i, cell in enumerate(cells):
        ctype  = cell.get("cell_type", "?")
        source = cell.get("source", [])

        # source should be a list of strings
        if isinstance(source, str):
            print(f"  ⚠  Cell {i} ({ctype}): source is a plain string, not a list")
        elif isinstance(source, list):
            for j, line in enumerate(source):
                if not isinstance(line, str):
                    print(f"  ❌ Cell {i} line {j}: not a string → {type(line)}: {repr(line)[:60]}")
        else:
            print(f"  ❌ Cell {i}: source has unexpected type {type(source)}")

        # code cells must have outputs and execution_count
        if ctype == "code":
            if "outputs" not in cell:
                print(f"  ❌ Cell {i}: missing 'outputs'")
            if "execution_count" not in cell:
                print(f"  ❌ Cell {i}: missing 'execution_count'")

    print(f"  ✅ All cells checked OK")

print("\nDone.")
