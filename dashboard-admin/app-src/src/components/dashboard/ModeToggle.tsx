'use client';

import { Edit3, Eye } from 'lucide-react';
import styles from './ModeToggle.module.css';

interface ModeToggleProps {
    isEditMode: boolean;
    onChange: (isEditMode: boolean) => void;
}

export default function ModeToggle({ isEditMode, onChange }: ModeToggleProps) {
    return (
        <button
            className={`${styles.toggle} ${isEditMode ? styles.active : ''}`}
            onClick={() => onChange(!isEditMode)}
            title={isEditMode ? 'Exit Edit Mode' : 'Enter Edit Mode'}
        >
            {isEditMode ? (
                <>
                    <Eye size={16} />
                    <span>View Mode</span>
                </>
            ) : (
                <>
                    <Edit3 size={16} />
                    <span>Edit Dashboard</span>
                </>
            )}
        </button>
    );
}
