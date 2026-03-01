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
}

export default function Table<T extends Record<string, any>>({
    data,
    columns,
    onRowClick,
    actions
}: TableProps<T>) {
    const [sortKey, setSortKey] = useState<string>('');
    const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');

    const handleSort = (key: string) => {
        if (sortKey === key) {
            setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
        } else {
            setSortKey(key);
            setSortDirection('asc');
        }
    };

    const sortedData = [...data].sort((a, b) => {
        if (!sortKey) return 0;

        const aVal = a[sortKey];
        const bVal = b[sortKey];

        if (aVal < bVal) return sortDirection === 'asc' ? -1 : 1;
        if (aVal > bVal) return sortDirection === 'asc' ? 1 : -1;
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
                                    {column.sortable && sortKey === column.key && (
                                        <span className={styles.sortIcon}>
                                            {sortDirection === 'asc' ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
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
