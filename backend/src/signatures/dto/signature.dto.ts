export class CreateSignatureDto {
    signatureName: string;
    signatureVersion: string;
    severity: string;
    category: string;
    ruleDefinition: string;
    ruleFormat?: string;
    description?: string;
    mitreAttackIds?: string[];
}

export class UpdateSignatureDto {
    signatureName?: string;
    signatureVersion?: string;
    severity?: string;
    category?: string;
    ruleDefinition?: string;
    ruleFormat?: string;
    description?: string;
    mitreAttackIds?: string[];
    isEnabled?: boolean;
}
