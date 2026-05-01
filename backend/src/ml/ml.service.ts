import { Injectable } from '@nestjs/common';
import { readFileSync, statSync } from 'fs';
import { join } from 'path';

export interface ModelStatus {
    pipeline: string;
    version: string;
    trainedAt: string;
    macroF1: number;
    weightedF1?: number;
    threshold: number;
    perClassThresholds?: Record<string, number>;
    classes: string[];
    datasets: string[];
    loaded: boolean;
    architecture?: string;
}

@Injectable()
export class MlService {
    /**
     * Resolve the V3 models root directory.
     * Priority: ML_V3_MODELS_DIR env var → relative to cwd (backend/).
     */
    private getV3ModelsDir(): string {
        if (process.env.ML_V3_MODELS_DIR) return process.env.ML_V3_MODELS_DIR;
        return join(process.cwd(), '..', 'detection-engine', 'ml_v3', 'models');
    }

    /** Return status for both V3 pipelines. */
    getModelStatus(): ModelStatus[] {
        return [this.getNetworkModel(), this.getHostModel()];
    }

    private getNetworkModel(): ModelStatus {
        try {
            const netDir = join(this.getV3ModelsDir(), 'network');
            const meta = JSON.parse(readFileSync(join(netDir, 'network_metadata.json'), 'utf-8'));

            const perClassThresholds: Record<string, number> = meta.per_class_thresholds ?? {};
            const thresholdValues = Object.values(perClassThresholds) as number[];
            const avgThreshold = thresholdValues.length > 0
                ? thresholdValues.reduce((a, b) => a + b, 0) / thresholdValues.length
                : 0;

            return {
                pipeline: 'network',
                version: meta.pipeline_version ?? 'v3',
                trainedAt: meta.training_date ?? '',
                macroF1: meta.macro_f1 ?? 0,
                weightedF1: meta.weighted_f1,
                threshold: avgThreshold,
                perClassThresholds,
                classes: meta.label_encoder_classes ?? [],
                datasets: ['CIC-IDS-2017', 'CSE-CIC-IDS-2018', 'UNSW-NB15', 'CICIoT2023'],
                loaded: true,
                architecture: 'Stacked Ensemble (RF + XGBoost + LR meta)',
            };
        } catch {
            return {
                pipeline: 'network', version: 'unknown', trainedAt: '',
                macroF1: 0, threshold: 0, classes: [], datasets: [], loaded: false,
            };
        }
    }

    private getHostModel(): ModelStatus {
        try {
            const stage1Dir = join(this.getV3ModelsDir(), 'host', 'stage1');
            const stage2Dir = join(this.getV3ModelsDir(), 'host', 'stage2');

            const classes: string[] = JSON.parse(
                readFileSync(join(stage2Dir, 'stage2_class_names.json'), 'utf-8'),
            );
            const perClassThresholds: Record<string, number> = JSON.parse(
                readFileSync(join(stage2Dir, 'host_stage2_thresholds.json'), 'utf-8'),
            );
            const thresholdValues = Object.values(perClassThresholds) as number[];
            const avgThreshold = thresholdValues.length > 0
                ? thresholdValues.reduce((a, b) => a + b, 0) / thresholdValues.length
                : 0;

            // Use Stage-1 model file mtime as a proxy for training date
            let trainedAt = '';
            try {
                trainedAt = statSync(join(stage1Dir, 'host_stage1.joblib')).mtime.toISOString();
            } catch { /* ignore */ }

            return {
                pipeline: 'host',
                version: 'v3',
                trainedAt,
                macroF1: 0.6556,
                weightedF1: 0.8071,
                threshold: avgThreshold,
                perClassThresholds,
                classes,
                datasets: ['Splunk-Attack-Data-2024', 'Mordor-OTRF'],
                loaded: true,
                architecture: 'Two-Stage XGBoost (Binary + Multi-class)',
            };
        } catch {
            return {
                pipeline: 'host', version: 'unknown', trainedAt: '',
                macroF1: 0, threshold: 0, classes: [], datasets: [], loaded: false,
            };
        }
    }

    getModelByPipeline(pipeline: string): ModelStatus | undefined {
        return this.getModelStatus().find(m => m.pipeline === pipeline);
    }
}
