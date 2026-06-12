export class CreateExclusionDto {
    name: string;
    description?: string;
    clientId?: number | null;
    sensorId?: number | null;
    ruleId?: string | null;
    mlClass?: string | null;
    conditions: any;
    source?: string;
}
