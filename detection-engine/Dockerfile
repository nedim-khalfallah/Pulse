# =============================================================
# Pulse Detection Engine — Python 3.11
# NOTE: ML model artefacts are NOT copied into this image.
#       They are bind-mounted at runtime via Docker Compose:
#         ./detection-engine/ml_v3/models:/app/models:ro
# =============================================================

FROM python:3.11-slim AS production
WORKDIR /app

# Install system deps needed by psycopg2 and scikit-learn
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      libpq-dev \
      gcc \
 && rm -rf /var/lib/apt/lists/*

# Create a dedicated non-root user
RUN addgroup --system --gid 1001 pulse \
 && adduser  --system --uid 1001 --ingroup pulse pulse

# Install Python dependencies
# runtime requirements (MQTT, DB, YAML, dateutil)
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# Install ML inference dependencies separately
# (not in the root requirements.txt which is kept minimal for the engine)
RUN pip install --no-cache-dir \
      scikit-learn>=1.3 \
      xgboost>=2.0 \
      joblib>=1.3 \
      numpy>=1.24 \
      pandas>=2.0 \
      pytorch-tabnet>=4.0

# Copy application source and config
COPY src/     ./src/
COPY config/  ./config/

# The models directory will be bind-mounted here at runtime (read-only)
# Creating the mount point so Docker knows where to attach the volume
RUN mkdir -p /app/models \
 && chown -R pulse:pulse /app

USER pulse

# Use the Docker-specific config that references pulse-broker / pulse-db
ENV CONFIG_PATH=/app/config/engine_config.docker.yaml

CMD ["python", "src/main.py"]
