'use client';

import styles from './MainWrapper.module.css';

export default function MainWrapper({ children }: { children: React.ReactNode }) {
    return (
        <div className={`${styles.mainWrapper} ${styles.shifted}`}>
            {children}
        </div>
    );
}
