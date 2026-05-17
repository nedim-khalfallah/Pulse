/**
 * GeoIpBadge — displays country flag emoji, ISO country code, and ASN
 * for network alerts enriched by the MaxMind GeoLite2 pipeline.
 *
 * Renders nothing when geo-IP data is absent (graceful degradation).
 */

import styles from './GeoIpBadge.module.css';

interface GeoIpBadgeProps {
    countryCode?: string | null;
    country?: string | null;
    asn?: number | null;
    asnOrg?: string | null;
}

/** Map ISO 3166-1 alpha-2 code to regional indicator emoji flag. */
function countryFlag(isoCode: string): string {
    if (!isoCode || isoCode.length !== 2) return '🌐';
    const offset = 0x1F1E6 - 0x41; // regional indicator A starts at 0x1F1E6
    return Array.from(isoCode.toUpperCase())
        .map((c) => String.fromCodePoint(c.codePointAt(0)! + offset))
        .join('');
}

export default function GeoIpBadge({ countryCode, country, asn, asnOrg }: GeoIpBadgeProps) {
    const hasGeo = countryCode && countryCode !== 'XX';
    const hasAsn = asn != null;

    if (!hasGeo && !hasAsn) return null;

    return (
        <div className={styles.wrapper} title={`${country ?? 'Unknown'} | AS${asn ?? '?'} ${asnOrg ?? ''}`}>
            {hasGeo && (
                <span className={styles.flagBadge} aria-label={country ?? countryCode ?? 'Unknown country'}>
                    <span className={styles.flag}>{countryFlag(countryCode!)}</span>
                    <span className={styles.code}>{countryCode}</span>
                </span>
            )}
            {hasAsn && (
                <span className={styles.asnBadge}>
                    AS{asn}
                    {asnOrg ? <span className={styles.asnOrg}> {asnOrg}</span> : null}
                </span>
            )}
        </div>
    );
}
