"""
detection-engine/scripts/benchmark_latency.py
==============================================
QA-06 Latency Benchmark — ML Scoring Latency Measurement

Measures per-event inference latency for both the network and host ML pipelines.
Runs 500 events through each pipeline and reports mean, std-dev, p50, p95, p99, max.

Usage (from detection-engine/ directory):
    python scripts/benchmark_latency.py

Requirements:
    - pip install -r requirements.txt must have been run
    - ml_v3/models/network/*.joblib and ml_v3/models/host/stage*/*.joblib must exist
    - Run from the detection-engine/ directory (or PYTHONPATH must include src/)

Output:
    Prints a summary table; also writes results to
    scripts/benchmark_latency_results.json for use in the report.
"""

from __future__ import annotations

import json
import sys
import time
import pathlib
import statistics
import warnings

# Suppress sklearn feature-name UserWarnings (benchmark uses synthetic arrays)
warnings.filterwarnings("ignore", category=UserWarning, module="sklearn")

# --- path setup so we can import from src/ without installing ----------------
_SCRIPT_DIR = pathlib.Path(__file__).resolve().parent
_ENGINE_ROOT = _SCRIPT_DIR.parent
sys.path.insert(0, str(_ENGINE_ROOT / "src"))
# -----------------------------------------------------------------------------

import numpy as np


def _make_network_event(rng: np.random.Generator) -> dict:
    return {
        "duration":             float(rng.uniform(0, 100)),
        "src_bytes":            float(rng.integers(0, 50000)),
        "dst_bytes":            float(rng.integers(0, 50000)),
        "src_pkts":             float(rng.integers(1, 500)),
        "dst_pkts":             float(rng.integers(1, 500)),
        "pkt_len_mean":         float(rng.uniform(60, 1500)),
        "pkt_len_std":          float(rng.uniform(0, 500)),
        "flow_iat_mean":        float(rng.uniform(0, 5000)),
        "flow_iat_std":         float(rng.uniform(0, 5000)),
        "fwd_iat_mean":         float(rng.uniform(0, 5000)),
        "bwd_iat_mean":         float(rng.uniform(0, 5000)),
        "flag_syn":             float(rng.integers(0, 2)),
        "flag_ack":             float(rng.integers(0, 2)),
        "flag_fin":             float(rng.integers(0, 2)),
        "flag_rst":             float(rng.integers(0, 2)),
        "flag_psh":             float(rng.integers(0, 2)),
        "flag_urg":             float(rng.integers(0, 2)),
        "active_mean":          float(rng.uniform(0, 10000)),
        "idle_mean":            float(rng.uniform(0, 10000)),
        "http_method_enc":      float(rng.integers(0, 2)),
        "uri_length":           float(rng.integers(0, 512)),
        "query_string_entropy": float(rng.uniform(0, 4)),
        "sensor_type":          "network",
    }


def _make_host_event(rng: np.random.Generator) -> dict:
    procs = ["explorer.exe", "svchost.exe", "cmd.exe", "powershell.exe", "python.exe"]
    return {
        "sensor_type":    "host",
        "event_id":       int(rng.choice([1, 3, 7, 8, 10, 11, 13])),
        "process_name":   str(rng.choice(procs)),
        "parent_name":    str(rng.choice(procs)),
        "target_name":    str(rng.choice(procs)),
        "process_image":  f"C:\\Windows\\System32\\{rng.choice(procs)}",
        "parent_image":   f"C:\\Windows\\System32\\{rng.choice(procs)}",
        "target_image":   f"C:\\Windows\\System32\\{rng.choice(procs)}",
        "command_line":   "cmd.exe /c whoami",
        "granted_access": int(rng.integers(0, 0xFFFF)),
        "is_lsass_target": int(rng.integers(0, 2)),
        "user_sid":       "S-1-5-18",
        "ancestry":       "explorer.exe|svchost.exe",
        "timestamp":      "2026-01-01T00:00:00",
    }


def _time_calls(detector, events: list) -> list:
    latencies = []
    for i, ev in enumerate(events):
        t0 = time.perf_counter()
        detector.predict(ev)
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        if i == 0:
            continue  # discard warm-up call
        latencies.append(elapsed_ms)
    return latencies


def _summarise(latencies: list, label: str) -> dict:
    s = sorted(latencies)
    n = len(s)
    mean = statistics.mean(s)
    return {
        "pipeline":       label,
        "n":              n,
        "mean_ms":        round(mean, 3),
        "std_ms":         round(statistics.stdev(s), 3) if n > 1 else 0.0,
        "min_ms":         round(s[0], 3),
        "p50_ms":         round(s[int(n * 0.50)], 3),
        "p95_ms":         round(s[int(n * 0.95)], 3),
        "p99_ms":         round(s[int(n * 0.99)], 3),
        "max_ms":         round(s[-1], 3),
        "qa06_target_ms": 50.0,
        "qa06_met":       mean <= 50.0,
    }


def main():
    print("=" * 60)
    print("QA-06 ML Latency Benchmark")
    print("=" * 60)

    from ml_detector import MLDetector

    detector = MLDetector()
    print("\n[1/4] Loading model artefacts...")
    detector.load()
    print("      Done.\n")

    rng = np.random.default_rng(seed=42)
    N = 500

    print(f"[2/4] Running {N} network events (first discarded as warm-up)...")
    net_events = [_make_network_event(rng) for _ in range(N + 1)]
    net_latencies = _time_calls(detector, net_events)
    net_summary = _summarise(net_latencies, "network")

    print(f"[3/4] Running {N} host events (first discarded as warm-up)...")
    host_events = [_make_host_event(rng) for _ in range(N + 1)]
    host_latencies = _time_calls(detector, host_events)
    host_summary = _summarise(host_latencies, "host")

    # Save JSON first
    out_path = _SCRIPT_DIR / "benchmark_latency_results.json"
    with open(out_path, "w") as f:
        json.dump({"network": net_summary, "host": host_summary}, f, indent=2)

    print(f"\nResults saved to: {out_path}\n")
    print("[4/4] Results\n")
    print(f"{'Metric':<18} {'Network':>12} {'Host':>12}")
    print("-" * 44)
    for key in ["n", "mean_ms", "std_ms", "p50_ms", "p95_ms", "p99_ms", "max_ms"]:
        print(f"{key:<18} {net_summary[key]:>12} {host_summary[key]:>12}")
    print("-" * 44)
    print(f"{'QA-06 target':<18} {'<= 50 ms':>12} {'<= 50 ms':>12}")
    net_status  = "Met"     if net_summary["qa06_met"]  else "NOT MET"
    host_status = "Met"     if host_summary["qa06_met"] else "NOT MET"
    print(f"{'Status':<18} {net_status:>12} {host_status:>12}")

    net_ms   = net_summary["mean_ms"]
    net_p95  = net_summary["p95_ms"]
    host_ms  = host_summary["mean_ms"]
    host_p95 = host_summary["p95_ms"]
    overall_met = net_summary["qa06_met"] and host_summary["qa06_met"]
    status_str  = r"\textbf{Met}" if overall_met else "Not met"

    print("\nLaTeX cell to paste into QA-06 row:")
    print("-" * 60)
    print(
        f"Network mean {net_ms:.1f}\\,ms (p95: {net_p95:.1f}\\,ms); "
        f"Host mean {host_ms:.1f}\\,ms (p95: {host_p95:.1f}\\,ms)."
    )
    print("-" * 60)


if __name__ == "__main__":
    main()
