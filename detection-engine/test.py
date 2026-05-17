import os, sys, psutil, joblib

sys.path.insert(0, r"C:\VetraGuard\detection-engine\ml_v3\host")

process = psutil.Process(os.getpid())
before = process.memory_info().rss

model = joblib.load(r"C:\VetraGuard\detection-engine\ml_v3\models\host\stage2\stage2_label_encoder.joblib")

after = process.memory_info().rss
print(f"Model RAM usage: {(after - before) / 1024**3:.2f} GB")