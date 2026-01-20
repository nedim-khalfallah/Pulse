// VetraGuard Admin Dashboard - FilterBar Component

'use client';

import React from 'react';
import styles from './FilterBar.module.css';

interface FilterOption {
    value: string;
    label: string;
}

interface FilterBarProps {
    filters: {
        key: string;
        label: string;
        options: FilterOption[];
        value: string;
        onChange: (value: string) => void;
    }[];
    children?: React.ReactNode;
}

export default function FilterBar({ filters, children }: FilterBarProps) {
    return (
        <div className={styles.filterBar}>
            {filters.map((filter) => (
                <div key={filter.key} className={styles.filterGroup}>
                    <label className={styles.filterLabel}>{filter.label}</label>
                    <select
                        className={styles.filterSelect}
                        value={filter.value}
                        onChange={(e) => filter.onChange(e.target.value)}
                    >
                        {filter.options.map((option) => (
                            <option key={option.value} value={option.value}>
                                {option.label}
                            </option>
                        ))}
                    </select>
                </div>
            ))}
            {children}
        </div>
    );
}
