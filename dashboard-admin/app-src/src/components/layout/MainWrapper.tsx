'use client';

import { useEffect, useState } from 'react';
import styles from './MainWrapper.module.css';

export default function MainWrapper({ children }: { children: React.ReactNode }) {
    const [sidebarVisible, setSidebarVisible] = useState(false);

    useEffect(() => {
        const handleScroll = () => {
            setSidebarVisible(window.scrollY > 100);
        };

        window.addEventListener('scroll', handleScroll);
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    return (
        <div className={`${styles.mainWrapper} ${sidebarVisible ? styles.shifted : ''}`}>
            {children}
        </div>
    );
}
