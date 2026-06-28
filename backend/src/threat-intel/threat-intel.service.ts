import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import axios from 'axios';
import * as fs from 'fs';
import * as path from 'path';

// Bloom filter settings
const BLOOM_FILTER_SIZE_BITS = 1048576; // 128 KB (1,048,576 bits)
const HASH_FUNCTIONS_COUNT = 4;
const FNV_SEEDS = [0x811c9dc5, 0x811c9dc6, 0x811c9dc7, 0x811c9dc8];

@Injectable()
export class ThreatIntelService implements OnModuleInit {
  private readonly logger = new Logger(ThreatIntelService.name);
  private cacheDir = path.join(process.cwd(), 'data', 'threat-intel');
  private cacheFilePath = path.join(this.cacheDir, 'delta-cache.bin');
  private filterBuffer: Buffer | null = null;
  private lastUpdated: Date | null = null;
  private totalIocsCount = 0;

  // Domain and IP whitelist to prevent False Positives (FPs)
  private readonly whitelist = new Set<string>([
    'localhost',
    '127.0.0.1',
    '::1',
    'google.com',
    'www.google.com',
    'microsoft.com',
    'www.microsoft.com',
    'apple.com',
    'github.com',
    'mediterasec.com',
    'pulse.mediterasec.com',
    'superadmin.mediterasec.com',
    'gmail.com',
    'outlook.com',
    'amazonaws.com',
    'cloudflare.com',
  ]);

  async onModuleInit() {
    // Ensure cache directory exists
    if (!fs.existsSync(this.cacheDir)) {
      fs.mkdirSync(this.cacheDir, { recursive: true });
    }

    // Try loading existing compiled filter from disk
    if (fs.existsSync(this.cacheFilePath)) {
      try {
        const fileContent = fs.readFileSync(this.cacheFilePath);
        if (fileContent.length >= 12 + BLOOM_FILTER_SIZE_BITS / 8) {
          this.filterBuffer = fileContent;
          this.lastUpdated = fs.statSync(this.cacheFilePath).mtime;
          this.logger.log(`Loaded compiled threat-intel delta-cache from disk (${fileContent.length} bytes).`);
          return;
        }
      } catch (err) {
        this.logger.error(`Failed to load threat-intel cache from disk: ${err.message}`);
      }
    }

    // If cache not present or invalid, perform initial fetch
    this.logger.log('No valid delta-cache found on disk. Performing initial threat-intel fetch...');
    this.syncFeeds().catch((err) => {
      this.logger.error(`Initial threat-intel sync failed: ${err.message}`);
    });
  }

  getDeltaCache(): Buffer {
    if (!this.filterBuffer) {
      // Return an empty filter shell if not yet compiled
      const header = Buffer.alloc(12);
      header.write('PBF\0', 0, 'ascii'); // Magic
      header.writeUInt32LE(BLOOM_FILTER_SIZE_BITS, 4); // m
      header.writeUInt32LE(HASH_FUNCTIONS_COUNT, 8); // k
      const data = Buffer.alloc(BLOOM_FILTER_SIZE_BITS / 8);
      return Buffer.concat([header, data]);
    }
    return this.filterBuffer;
  }

  getStats() {
    return {
      lastUpdated: this.lastUpdated,
      totalIocsCount: this.totalIocsCount,
      filterSizeBytes: this.filterBuffer ? this.filterBuffer.length : 0,
    };
  }

  // Cron schedule to fetch and compile feeds every 12 hours
  @Cron(CronExpression.EVERY_12_HOURS)
  async syncFeeds() {
    this.logger.log('Starting background sync of threat intelligence feeds...');
    const iocs = new Set<string>();

    // 1. Fetch URLhaus
    try {
      this.logger.log('Fetching URLhaus active list...');
      const response = await axios.get('https://urlhaus.abuse.ch/downloads/text/', {
        timeout: 30000,
        responseType: 'text',
      });
      const lines = response.data.split('\n');
      let urlhausCount = 0;
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;

        const hostname = this.extractHostname(trimmed);
        if (hostname && !this.isWhitelisted(hostname)) {
          iocs.add(hostname);
          urlhausCount++;
        }
      }
      this.logger.log(`URLhaus fetch complete. Loaded ${urlhausCount} malicious hostnames/domains.`);
    } catch (err) {
      this.logger.error(`Failed to fetch URLhaus feed: ${err.message}`);
    }

    // 2. Fetch AbuseIPDB
    const abuseIpDbKey = process.env.ABUSEIPDB_API_KEY || '';
    try {
      let ipList: string[] = [];
      if (abuseIpDbKey) {
        this.logger.log('Fetching AbuseIPDB blacklist using API key...');
        const response = await axios.get('https://api.abuseipdb.com/api/v2/blacklist', {
          params: { confidenceMinimum: 90, limit: 10000, plaintext: true },
          headers: { Key: abuseIpDbKey, Accept: 'text/plain' },
          timeout: 30000,
          responseType: 'text',
        });
        ipList = response.data.split('\n');
      } else {
        this.logger.warn('No ABUSEIPDB_API_KEY set. Falling back to public GitHub AbuseIPDB mirror...');
        const response = await axios.get(
          'https://raw.githubusercontent.com/borestad/blocklist-abuseipdb/master/abuseipdb-s100-30d.ipv4',
          { timeout: 30000, responseType: 'text' },
        );
        ipList = response.data.split('\n');
      }

      let abuseCount = 0;
      for (const line of ipList) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        // Clean IP if it contains subnet masks or extra metadata
        const ip = trimmed.split('/')[0].split(' ')[0];
        if (this.isValidIp(ip) && !this.isWhitelisted(ip)) {
          iocs.add(ip);
          abuseCount++;
        }
      }
      this.logger.log(`AbuseIPDB fetch complete. Loaded ${abuseCount} malicious IPs.`);
    } catch (err) {
      this.logger.error(`Failed to fetch AbuseIPDB feed: ${err.message}`);
    }

    if (iocs.size === 0) {
      this.logger.warn('No IOCs loaded. Skipping compilation to prevent overwriting active cache.');
      return;
    }

    this.logger.log(`Total unique malicious indicators (domains + IPs) collected: ${iocs.size}`);
    this.totalIocsCount = iocs.size;

    // Compile into Bloom Filter
    this.compileBloomFilter(iocs);
  }

  private compileBloomFilter(iocs: Set<string>) {
    this.logger.log('Compiling threat intelligence indicators into Bloom Filter...');

    // 12-byte Header + Bit array (128 KB)
    const header = Buffer.alloc(12);
    header.write('PBF\0', 0, 'ascii'); // Magic bytes: Pulse Bloom Filter
    header.writeUInt32LE(BLOOM_FILTER_SIZE_BITS, 4);
    header.writeUInt32LE(HASH_FUNCTIONS_COUNT, 8);

    const bitArraySize = BLOOM_FILTER_SIZE_BITS / 8;
    const bitArray = Buffer.alloc(bitArraySize);

    for (const item of iocs) {
      const cleaned = item.toLowerCase().trim();
      for (let i = 0; i < HASH_FUNCTIONS_COUNT; i++) {
        const hash = this.fnv1a(cleaned, FNV_SEEDS[i]);
        const bitIndex = hash % BLOOM_FILTER_SIZE_BITS;
        const byteIndex = Math.floor(bitIndex / 8);
        const bitOffset = bitIndex % 8;
        bitArray[byteIndex] |= 1 << bitOffset;
      }
    }

    // Concatenate header and compiled bit array
    this.filterBuffer = Buffer.concat([header, bitArray]);
    this.lastUpdated = new Date();

    try {
      fs.writeFileSync(this.cacheFilePath, this.filterBuffer);
      this.logger.log(`Successfully compiled and wrote delta-cache to disk: ${this.cacheFilePath}`);
    } catch (err) {
      this.logger.error(`Failed to save delta-cache binary to disk: ${err.message}`);
    }
  }

  /**
   * FNV-1a 32-bit hash implementation
   */
  private fnv1a(str: string, seed: number): number {
    let hash = seed;
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  private extractHostname(urlStr: string): string | null {
    try {
      const parsed = new URL(urlStr);
      return parsed.hostname.toLowerCase();
    } catch {
      // Fallback regex
      const match = urlStr.match(/^(?:https?:\/\/)?([^/\s:]+)/i);
      return match ? match[1].toLowerCase() : null;
    }
  }

  private isWhitelisted(item: string): boolean {
    const cleaned = item.toLowerCase().trim();
    if (this.whitelist.has(cleaned)) return true;

    // Check parent domains
    for (const whitelisted of this.whitelist) {
      if (cleaned.endsWith('.' + whitelisted)) {
        return true;
      }
    }
    return false;
  }

  private isValidIp(ip: string): boolean {
    const ipv4Regex = /^((25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
    const ipv6Regex = /^(([0-9a-fA-F]{1,4}:){7,7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:)|fe80:(:[0-9a-fA-F]{0,4}){0,4}%[0-9a-zA-Z]{1,}|::(ffff(:0{1,4}){0,1}:){0,1}((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])|([0-9a-fA-F]{1,4}:){1,4}:((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9]))$/;
    return ipv4Regex.test(ip) || ipv6Regex.test(ip);
  }

  checkIndicator(indicator: string): boolean {
    if (!this.filterBuffer) return false;
    const cleaned = indicator.toLowerCase().trim();
    if (this.isWhitelisted(cleaned)) return false;

    const bitArray = this.filterBuffer.subarray(12);

    for (let i = 0; i < HASH_FUNCTIONS_COUNT; i++) {
      const hash = this.fnv1a(cleaned, FNV_SEEDS[i]);
      const bitIndex = hash % BLOOM_FILTER_SIZE_BITS;
      const byteIndex = Math.floor(bitIndex / 8);
      const bitOffset = bitIndex % 8;

      const byteValue = bitArray[byteIndex];
      if ((byteValue & (1 << bitOffset)) === 0) {
        return false;
      }
    }
    return true;
  }
}
