'use client';

import { useState } from 'react';
import { ChevronUp, ChevronDown } from 'lucide-react';
import styles from './Table.module.css';

interface Column<T> {
    key: string;
    label: string;
    sortable?: boolean;
    render?: (item: T) => React.ReactNode;
}

interface TableProps<T> {
    data: T[];
    columns: Column<T>[];
    onRowClick?: (item: T) => void;
    actions?: (item: T) => React.ReactNode;
    sortBy?: string;
    sortOrder?: 'ASC' | 'DESC';
    onSort?: (key: string, order: 'ASC' | 'DESC') => void;
}

export default function Table<T extends Record<string, any>>({
    data,
    columns,
    onRowClick,
    actions,
    sortBy,
    sortOrder,
    onSort
}: TableProps<T>) {
    const [localSortKey, setLocalSortKey] = useState<string>('');
    const [localSortDirection, setLocalSortDirection] = useState<'asc' | 'desc'>('asc');

    const handleSort = (key: string) => {
        if (onSort) {
            const nextOrder = sortBy === key && sortOrder === 'ASC' ? 'DESC' : 'ASC';
            onSort(key, nextOrder);
        } else {
            if (localSortKey === key) {
                setLocalSortDirection(localSortDirection === 'asc' ? 'desc' : 'asc');
            } else {
                setLocalSortKey(key);
                setLocalSortDirection('asc');
            }
        }
    };

    const isExternalSort = sortBy !== undefined && sortOrder !== undefined;
    const currentSortKey = isExternalSort ? sortBy : localSortKey;
    const currentSortDir = isExternalSort ? (sortOrder === 'ASC' ? 'asc' : 'desc') : localSortDirection;

    const sortedData = isExternalSort 
        ? data 
        : [...data].sort((a, b) => {
            if (!localSortKey) return 0;

            const aVal = a[localSortKey];
            const bVal = b[localSortKey];

            if (aVal < bVal) return localSortDirection === 'asc' ? -1 : 1;
            if (aVal > bVal) return localSortDirection === 'asc' ? 1 : -1;
            return 0;
        });

    return (
        <div className={styles.tableWrapper}>
            <table className={styles.table}>
                <thead>
                    <tr>
                        {columns.map((column) => (
                            <th
                                key={column.key}
                                className={column.sortable ? styles.sortable : ''}
                                onClick={() => column.sortable && handleSort(column.key)}
                            >
                                <div className={styles.headerContent}>
                                    {column.label}
                                    {column.sortable && currentSortKey === column.key && (
                                        <span className={styles.sortIcon}>
                                            {currentSortDir === 'asc' ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                        </span>
                                    )}
                                </div>
                            </th>
                        ))}
                        {actions && <th className={styles.actionsHeader}>Actions</th>}
                    </tr>
                </thead>
                <tbody>
                    {sortedData.map((item, index) => (
                        <tr
                            key={index}
                            onClick={() => onRowClick?.(item)}
                            className={onRowClick ? styles.clickable : ''}
                        >
                            {columns.map((column) => (
                                <td key={column.key}>
                                    {column.render ? column.render(item) : item[column.key]}
                                </td>
                            ))}
                            {actions && (
                                <td className={styles.actionsCell} onClick={(e) => e.stopPropagation()}>
                                    {actions(item)}
                                </td>
                            )}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
