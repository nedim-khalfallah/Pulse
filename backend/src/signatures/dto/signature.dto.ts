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
    reviewStatus?: 'pending' | 'approved' | 'rejected';
}

export class ReviewSignatureDto {
    /** Optional review note stored as a log entry. */
    note?: string;
}
