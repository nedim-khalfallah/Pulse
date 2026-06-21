import sys
sys.path.insert(0, 'src')

# ── Test host_features_v3 ─────────────────────────────────────────────────────
from host_features_v3 import build_host_feature_vector_v3, V3_HOST_FEATURE_NAMES

print(f'[host_features_v3] Feature count : {len(V3_HOST_FEATURE_NAMES)}')
assert len(V3_HOST_FEATURE_NAMES) == 62, f"Expected 62, got {len(V3_HOST_FEATURE_NAMES)}"

test_event = {
    'sensor_type':    'host',
    'event_id':       10,
    'process_image':  'C:\\Windows\\System32\\mimikatz.exe',
    'parent_image':   'C:\\Windows\\System32\\cmd.exe',
    'target_image':   'C:\\Windows\\System32\\lsass.exe',
    'cmdline':        'mimikatz sekurlsa::logonpasswords',
    'granted_access': '0x1410',
    'user_sid':       'S-1-5-18',
}
vec = build_host_feature_vector_v3(test_event)
print(f'[host_features_v3] Vector shape  : {vec.shape}, dtype={vec.dtype}')

lsass_idx  = V3_HOST_FEATURE_NAMES.index('is_lsass_target')
eid10_idx  = V3_HOST_FEATURE_NAMES.index('is_eid_10')
vmread_idx = V3_HOST_FEATURE_NAMES.index('ga_vm_read')
sys32_idx  = V3_HOST_FEATURE_NAMES.index('is_system32_path')

print(f'[host_features_v3] is_lsass_target = {vec[lsass_idx]:.0f}  (expected 1)')
print(f'[host_features_v3] is_eid_10       = {vec[eid10_idx]:.0f}  (expected 1)')
print(f'[host_features_v3] ga_vm_read      = {vec[vmread_idx]:.0f}  (expected 1, 0x1410 has bit4)')
print(f'[host_features_v3] is_system32     = {vec[sys32_idx]:.0f}  (expected 1)')

assert vec[lsass_idx]  == 1.0, "is_lsass_target should be 1"
assert vec[eid10_idx]  == 1.0, "is_eid_10 should be 1"
assert vec[vmread_idx] == 1.0, "ga_vm_read should be 1 for 0x1410"
assert vec[sys32_idx]  == 1.0, "is_system32_path should be 1"
print('[host_features_v3] All assertions PASSED')

# ── Test MLDetector import & load ─────────────────────────────────────────────
from ml_detector import MLDetector
import logging
logging.basicConfig(level=logging.INFO, format='%(levelname)s %(message)s')

det = MLDetector(enabled=True)
print('\n[ml_detector] MLDetector instantiated OK')
det.load()
print(f'[ml_detector] network_loaded = {det.is_network_loaded}')
print(f'[ml_detector] host_loaded    = {det.is_host_loaded}')

# ── Run a synthetic host prediction ───────────────────────────────────────────
if det.is_host_loaded:
    result = det.predict(test_event)
    print(f'\n[ml_detector] Host prediction result: {result}')
    if result:
        assert result['sensor_type'] == 'host'
        assert result['detection_source'] == 'ml'
        assert 'ml_class' in result
        assert 'ml_confidence' in result
        assert 'ml_attack_confidence' in result
        print('[ml_detector] Host prediction assertions PASSED')
    else:
        print('[ml_detector] Host prediction returned None (event below threshold — OK)')
else:
    print('[ml_detector] Host not loaded — skipping prediction test')

# ── Run a synthetic network prediction (should log warning gracefully) ─────────
net_event = {
    'sensor_type': 'network',
    'some_unknown_field': 999,
}
net_result = det.predict(net_event)
print(f'\n[ml_detector] Network prediction (unknown fields) -> {net_result}  (None expected if feature mismatch)')
