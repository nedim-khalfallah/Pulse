"""Smoke test — V3 MLDetector end-to-end."""
import sys
import logging
import warnings
warnings.filterwarnings('ignore')
logging.basicConfig(level=logging.INFO, format='%(levelname)s %(message)s')

sys.path.insert(0, 'src')
sys.path.insert(0, 'ml_v3/network')
sys.path.insert(0, 'ml_v3/host')

from ml_detector import MLDetector

det = MLDetector(enabled=True)
det.load()

assert det.is_network_loaded, "Network model did not load"
assert det.is_host_loaded,    "Host model did not load"
print("PASS: both models loaded")
print("  network metadata:", det.network_metadata.get('pipeline_version'), "macro_f1=", det.network_metadata.get('macro_f1'))
print("  host classes:", det.host_metadata['classes'])

EVENTS = [
    # Strong LSASS access — expect Stage-1 pass + Stage-2 classification
    {
        'sensor_type':   'host',
        'event_id':      10,
        'process_image': r'C:\Windows\Temp\mimikatz.exe',
        'parent_image':  r'C:\Windows\System32\cmd.exe',
        'target_image':  r'C:\Windows\System32\lsass.exe',
        'cmdline':       'mimikatz.exe sekurlsa::logonpasswords',
        'granted_access': '0x1f3fff',
        'user_sid':      'S-1-5-18',
    },
    # PowerShell with encoded command
    {
        'sensor_type':   'host',
        'event_id':      1,
        'process_image': r'C:\Windows\System32\powershell.exe',
        'parent_image':  r'C:\Windows\System32\cmd.exe',
        'target_image':  '',
        'cmdline':       'powershell.exe -EncodedCommand SQBuAHYAbwBrAGUALQBXAGUAYgBSAGUAcQB1AGUAcwB0',
        'granted_access': '0x0',
        'user_sid':      'S-1-5-21-1234',
    },
    # Network with canonical field names (zeros — likely below threshold)
    {
        'sensor_type': 'network',
        'duration': 0.0, 'src_bytes': 0.0, 'dst_bytes': 0.0,
        'pkt_len_mean': 0.0, 'iat_mean': 0.0, 'rate': 0.0,
    },
]

errors = 0
for i, ev in enumerate(EVENTS):
    result = det.predict(ev)
    label = f"Event {i+1} ({ev['sensor_type']})"
    if result is None:
        print(f"{label}: None (below threshold or benign) -- OK")
    else:
        assert 'ml_class'            in result, "missing ml_class"
        assert 'ml_confidence'       in result, "missing ml_confidence"
        assert 'ml_attack_confidence' in result, "missing ml_attack_confidence"
        assert result['detection_source'] == 'ml', "wrong detection_source"
        assert result['sensor_type'] == ev['sensor_type'], "wrong sensor_type"
        print(f"{label}: PASS  class={result['ml_class']}  "
              f"conf={result['ml_confidence']:.3f}  "
              f"attack_conf={result['ml_attack_confidence']:.3f}  "
              f"top3={result['ml_probabilities']}")

if errors == 0:
    print("\nALL SMOKE TESTS PASSED")
else:
    print(f"\n{errors} TESTS FAILED")
    sys.exit(1)
