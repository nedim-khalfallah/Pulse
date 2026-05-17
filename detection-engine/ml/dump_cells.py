import json
with open('01_network_eda.ipynb', encoding='utf-8') as f:
    nb = json.load(f)
for i, cell in enumerate(nb['cells']):
    src = ''.join(cell['source'])
    if src.strip():
        ctype = cell['cell_type']
        print(f"=== Cell {i+1} ({ctype}) ===")
        print(src[:500])
        print()
