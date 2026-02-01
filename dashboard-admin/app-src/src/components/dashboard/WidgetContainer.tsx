'use client';

import { X } from 'lucide-react';
import styles from './WidgetContainer.module.css';

interface WidgetContainerProps {
    id: string;
    title: string;
    isEditMode: boolean;
    onRemove?: () => void;
    children: React.ReactNode;
}

export default function WidgetContainer({
    id,
    title,
    isEditMode,
    onRemove,
    children
}: WidgetContainerProps) {
    return (
        <div className={`${styles.container} ${isEditMode ? styles.editMode : ''}`}>
            {isEditMode && (
                <div className={styles.header}>
                    <span className={styles.title}>{title}</span>
                    {onRemove && (
                        <button
                            className={styles.removeBtn}
                            onClick={onRemove}
                            title="Remove widget"
                        >
                            <X size={14} />
                        </button>
                    )}
                </div>
            )}
            <div className={styles.content}>
                {children}
            </div>
        </div>
    );
}
