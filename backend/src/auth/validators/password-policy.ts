import { BadRequestException } from '@nestjs/common';

/**
 * Password Policy Configuration
 */
export const PASSWORD_POLICY = {
    minLength: 8,
    requireUppercase: true,
    requireLowercase: true,
    requireNumbers: true,
    requireSpecialChars: true,
    specialChars: '!@#$%^&*()_+-=[]{}|;:,.<>?',
};

/**
 * Common weak passwords to reject
 */
const COMMON_PASSWORDS = [
    'password', 'Password1!', 'Admin123!', 'Welcome1!',
    '12345678', 'qwerty', 'abc123', 'password123',
    'admin', 'letmein', 'monkey', '1234567890',
];

/**
 * Validates password against security policy
 * @param password - Password to validate
 * @throws BadRequestException if password doesn't meet requirements
 */
export function validatePasswordPolicy(password: string): void {
    const errors: string[] = [];

    // Check minimum length
    if (password.length < PASSWORD_POLICY.minLength) {
        errors.push(`Password must be at least ${PASSWORD_POLICY.minLength} characters long`);
    }

    // Check for uppercase letter
    if (PASSWORD_POLICY.requireUppercase && !/[A-Z]/.test(password)) {
        errors.push('Password must contain at least one uppercase letter');
    }

    // Check for lowercase letter
    if (PASSWORD_POLICY.requireLowercase && !/[a-z]/.test(password)) {
        errors.push('Password must contain at least one lowercase letter');
    }

    // Check for number
    if (PASSWORD_POLICY.requireNumbers && !/\d/.test(password)) {
        errors.push('Password must contain at least one number');
    }

    // Check for special character
    if (PASSWORD_POLICY.requireSpecialChars) {
        const specialCharRegex = new RegExp(`[${PASSWORD_POLICY.specialChars.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&')}]`);
        if (!specialCharRegex.test(password)) {
            errors.push('Password must contain at least one special character');
        }
    }

    // Check against common passwords (case-insensitive)
    if (COMMON_PASSWORDS.some(common => password.toLowerCase().includes(common.toLowerCase()))) {
        errors.push('Password is too common or weak');
    }

    // If there are any errors, throw exception
    if (errors.length > 0) {
        throw new BadRequestException({
            message: 'Password does not meet security requirements',
            errors,
        });
    }
}

/**
 * Get password policy requirements as a readable string
 */
export function getPasswordPolicyDescription(): string {
    const requirements: string[] = [];

    requirements.push(`At least ${PASSWORD_POLICY.minLength} characters`);
    if (PASSWORD_POLICY.requireUppercase) requirements.push('One uppercase letter');
    if (PASSWORD_POLICY.requireLowercase) requirements.push('One lowercase letter');
    if (PASSWORD_POLICY.requireNumbers) requirements.push('One number');
    if (PASSWORD_POLICY.requireSpecialChars) requirements.push('One special character');

    return requirements.join(', ');
}
