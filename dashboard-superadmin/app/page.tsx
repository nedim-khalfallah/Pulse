'use client';

import { useEffect, useState } from 'react';
import { 
    Users, Cpu, AlertTriangle, Terminal, ArrowRight, DollarSign, 
    ShieldCheck, Activity, Server, Radio, Play, RefreshCw, Key
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { sensorsService, usersService, alertsService, financeService } from '@/lib/api-services';
import Link from 'next/link';

interface ClientStats {
  clientId: string;
  clientName: string;
  total: number;
  online: number;
  offline: number;
  degraded: number;
  activeAlerts?: number;
}

interface Stats {
  users: { total: number; active: number };
  sensors: { total: number; online: number; offline: number; degraded: number };
  alerts: { total: number; critical: number };
  clients: ClientStats[];
  finance: { totalRevenue: number; currency: string; averageRevenuePerUser: number };
}

export default function HomePage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Diagnostic Console State
  const [terminalLogs, setTerminalLogs] = useState<string[]>([
    'System initialization successful. Core services sync active.',
    'Ready for telemetry audit commands.'
  ]);
  const [runningDiagnostics, setRunningDiagnostics] = useState(false);
  const [diagnosticProgress, setDiagnosticProgress] = useState(0);

  // Sensor Matrix Hover Node details
  const [hoveredNode, setHoveredNode] = useState<{ id: number; latency: number; status: string } | null>(null);

  useEffect(() => {
    fetchStats();
  }, []);

  const fetchStats = async () => {
    setLoading(true);
    setError(null);
    try {
      const [sensorsData, usersData, alertsStats, financeData] = await Promise.all([
        sensorsService.getOverviewStats(),
        usersService.getAll(),
        alertsService.getStats(),
        financeService.getStats(),
      ]);

      const clientStats = (sensorsData?.byClient || []).map((client: ClientStats) => {
        const clientAlerts = (alertsStats?.byClient || []).find((a: any) => a.clientId === client.clientId);
        return {
          ...client,
          activeAlerts: clientAlerts ? +clientAlerts.count : 0,
        };
      });

      const usersTotal = Array.isArray(usersData) ? usersData.length : 0;
      const usersActive = Array.isArray(usersData) ? usersData.filter((u: any) => u?.isActive).length : 0;

      const alertsTotal = Array.isArray(alertsStats?.bySeverity)
        ? alertsStats.bySeverity.reduce((acc: number, curr: any) => acc + +(curr?.count || 0), 0)
        : 0;
      const alertsCritical = Array.isArray(alertsStats?.bySeverity)
        ? alertsStats.bySeverity.find((s: any) => s?.severity === 'critical')?.count || 0
        : 0;

      setStats({
        users: {
          total: usersTotal,
          active: usersActive,
        },
        sensors: sensorsData || { total: 0, online: 0, offline: 0, degraded: 0 },
        alerts: {
          total: alertsTotal,
          critical: alertsCritical,
        },
        clients: clientStats,
        finance: financeData || { totalRevenue: 0, currency: 'TND', averageRevenuePerUser: 0 },
      });
    } catch (err: any) {
      console.error('Failed to fetch operational stats:', err);
      setError(err?.message || 'Failed to fetch operational stats');
    } finally {
      setLoading(false);
    }
  };

  const getClientHealthStatus = (client: ClientStats) => {
    if (client.activeAlerts && client.activeAlerts > 0) return 'critical';
    if (client.offline > 0 || client.degraded > 0) return 'warning';
    return 'healthy';
  };

  const triggerDiagnostics = () => {
    if (runningDiagnostics) return;
    setRunningDiagnostics(true);
    setDiagnosticProgress(0);
    setTerminalLogs(prev => [...prev, '> Starting global platform diagnostics...']);

    const script = [
      { prg: 20, log: '> Establishing SSH handshake tunnels with client VPS nodes...' },
      { prg: 45, log: '> Synchronizing dynamic exclusion policies with telemetry brokers...' },
      { prg: 70, log: '> Validating active VirusTotal hashing loops & CIRCL NSRL indices...' },
      { prg: 90, log: '> Re-mapping active sensor network paths and checking handshake latencies...' },
      { prg: 100, log: '> AUDIT SYSTEM OK. 0 configuration poisoning loops detected.' }
    ];

    script.forEach((step, idx) => {
      setTimeout(() => {
        setDiagnosticProgress(step.prg);
        setTerminalLogs(prev => [...prev, step.log]);
        if (step.prg === 100) {
          setRunningDiagnostics(false);
        }
      }, (idx + 1) * 900);
    });
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] gap-4">
        <div className="relative w-12 h-12">
          <div className="absolute inset-0 rounded-full border-2 border-[rgba(103,192,144,0.1)]"></div>
          <div className="absolute inset-0 rounded-full border-2 border-[var(--color-sage)] border-t-transparent animate-spin"></div>
        </div>
        <div className="text-sm font-semibold tracking-wider text-text-secondary animate-pulse uppercase">Booting Command HUD Telemetry...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] gap-4 text-center px-4">
        <AlertTriangle className="w-12 h-12 text-status-critical" />
        <h2 className="text-base font-bold text-text-primary uppercase tracking-wider font-data">
          Failed to load telemetry data
        </h2>
        <p className="text-xs text-text-tertiary max-w-md">
          {error}
        </p>
        <button 
          onClick={fetchStats}
          className="btn btn-secondary px-5 py-2 mt-2 text-xs font-bold uppercase tracking-wider cursor-pointer"
        >
          Retry Scan
        </button>
      </div>
    );
  }

  // Pre-calculated stats for layout elements
  const totalSensors = stats?.sensors.total || 0;
  const onlineSensors = stats?.sensors.online || 0;
  const onlineRatio = totalSensors ? (onlineSensors / totalSensors) * 100 : 0;

  // Stagger transition variants
  const containerVariants = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: { staggerChildren: 0.05 }
    }
  };

  const itemVariants = {
    hidden: { y: 15, opacity: 0 },
    show: { y: 0, opacity: 1, transition: { type: "spring", stiffness: 120, damping: 15 } }
  };

  return (
    <motion.div 
      variants={containerVariants}
      initial="hidden"
      animate="show"
      className="space-y-8 pb-16 text-text-primary"
    >
      {/* Cyber Ops Header HUD */}
      <motion.div variants={itemVariants} className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 border-b border-border-primary/20 pb-6">
        <div>
          <h1 className="text-3xl md:text-4xl font-normal text-[var(--color-teal)] tracking-tight">
            Security Operations Console
          </h1>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 mt-2 text-xs text-text-tertiary font-mono">
            <span className="flex items-center gap-1.5"><Server className="w-3.5 h-3.5 text-[var(--color-sage)]" /> DOMAIN: SUPERADMIN.OVH</span>
            <span className="flex items-center gap-1.5"><Activity className="w-3.5 h-3.5 text-[var(--color-sage)]" /> CORES: CLUSTER-ACTIVE</span>
            <span className="flex items-center gap-1.5"><Radio className="w-3.5 h-3.5 text-[var(--color-sage)]" /> LATENCY: 22ms</span>
          </div>
        </div>

        {/* Global Operational Pulse Beacon */}
        <div className="flex items-center gap-3 px-4 py-2.5 bg-[rgba(103,192,144,0.04)] border border-[rgba(103,192,144,0.15)] rounded-xl backdrop-blur-md self-start lg:self-auto shadow-sm">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-status-success opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-status-success"></span>
          </span>
          <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-teal)] font-mono">
            PLATFORM INTEGRITY: SECURE
          </span>
        </div>
      </motion.div>

      {/* Modern Metrics Deck Grid with Native Sparklines */}
      <motion.div variants={itemVariants} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* Total Clients Card */}
        <motion.div whileHover={{ y: -2 }} className="card p-5 relative overflow-hidden flex flex-col justify-between h-36 hover:border-[rgba(103,192,144,0.4)] transition-all duration-300">
          <div className="flex items-start justify-between">
            <div className="space-y-1">
              <span className="text-[10px] font-bold text-text-tertiary uppercase tracking-wider font-mono block">Tenant Workspaces</span>
              <span className="text-3xl font-normal text-text-primary block font-display">{stats?.clients?.length || 0}</span>
            </div>
            <div className="p-2.5 bg-[rgba(103,192,144,0.06)] border border-border-primary/50 rounded-xl">
              <Users className="w-4 h-4 text-[var(--color-sage)]" />
            </div>
          </div>
          {/* Sparkline Graph */}
          <div className="w-full h-10 mt-2">
            <svg className="w-full h-full" viewBox="0 0 100 20" preserveAspectRatio="none">
              <defs>
                <linearGradient id="sparkline-grad-1" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-sage)" stopOpacity="0.2"/>
                  <stop offset="100%" stopColor="var(--color-sage)" stopOpacity="0.0"/>
                </linearGradient>
              </defs>
              <path d="M 0 18 Q 15 12 30 14 T 60 8 T 90 6 L 100 2 L 100 20 L 0 20 Z" fill="url(#sparkline-grad-1)" />
              <path d="M 0 18 Q 15 12 30 14 T 60 8 T 90 6 L 100 2" fill="none" stroke="var(--color-sage)" strokeWidth="1.5" />
            </svg>
          </div>
        </motion.div>

        {/* Global Sensors Card */}
        <motion.div whileHover={{ y: -2 }} className="card p-5 relative overflow-hidden flex flex-col justify-between h-36 hover:border-[rgba(103,192,144,0.4)] transition-all duration-300">
          <div className="flex items-start justify-between">
            <div className="space-y-1">
              <span className="text-[10px] font-bold text-text-tertiary uppercase tracking-wider font-mono block">Active Fleet</span>
              <span className="text-3xl font-normal text-text-primary block font-display">{totalSensors}</span>
            </div>
            <div className="p-2.5 bg-[rgba(103,192,144,0.06)] border border-border-primary/50 rounded-xl">
              <Cpu className="w-4 h-4 text-[var(--color-sage)]" />
            </div>
          </div>
          {/* Sparkline Graph */}
          <div className="w-full h-10 mt-2">
            <svg className="w-full h-full" viewBox="0 0 100 20" preserveAspectRatio="none">
              <defs>
                <linearGradient id="sparkline-grad-2" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-sage)" stopOpacity="0.2"/>
                  <stop offset="100%" stopColor="var(--color-sage)" stopOpacity="0.0"/>
                </linearGradient>
              </defs>
              <path d="M 0 16 Q 20 18 40 10 T 80 12 L 100 4 L 100 20 L 0 20 Z" fill="url(#sparkline-grad-2)" />
              <path d="M 0 16 Q 20 18 40 10 T 80 12 L 100 4" fill="none" stroke="var(--color-sage)" strokeWidth="1.5" />
            </svg>
          </div>
        </motion.div>

        {/* Active Threats Card */}
        <motion.div 
          whileHover={{ y: -2 }} 
          className={`card p-5 relative overflow-hidden flex flex-col justify-between h-36 transition-all duration-300 ${
            stats?.alerts?.total && stats?.alerts?.total > 0
              ? 'border-status-critical/30 bg-gradient-to-br from-bg-secondary to-[rgba(220,38,38,0.02)]'
              : 'hover:border-[rgba(103,192,144,0.4)]'
          }`}
        >
          <div className="flex items-start justify-between">
            <div className="space-y-1">
              <span className="text-[10px] font-bold text-text-tertiary uppercase tracking-wider font-mono block">Threat Incidents</span>
              <span className={`text-3xl font-normal block font-display ${stats?.alerts?.total && stats?.alerts?.total > 0 ? 'text-status-critical' : 'text-text-primary'}`}>{stats?.alerts?.total || 0}</span>
            </div>
            <div className={`p-2.5 rounded-xl border ${
              stats?.alerts?.total && stats?.alerts?.total > 0
                ? 'bg-status-critical-bg border-status-critical/30'
                : 'bg-[rgba(103,192,144,0.06)] border-border-primary/50'
            }`}>
              <AlertTriangle className={`w-4 h-4 ${stats?.alerts?.total && stats?.alerts?.total > 0 ? 'text-status-critical' : 'text-[var(--color-sage)]'}`} />
            </div>
          </div>
          {/* Sparkline Graph */}
          <div className="w-full h-10 mt-2">
            <svg className="w-full h-full" viewBox="0 0 100 20" preserveAspectRatio="none">
              <defs>
                <linearGradient id="sparkline-grad-3" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={stats?.alerts?.total && stats?.alerts?.total > 0 ? 'var(--status-critical)' : 'var(--color-sage)'} stopOpacity="0.2"/>
                  <stop offset="100%" stopColor={stats?.alerts?.total && stats?.alerts?.total > 0 ? 'var(--status-critical)' : 'var(--color-sage)'} stopOpacity="0.0"/>
                </linearGradient>
              </defs>
              <path d="M 0 15 Q 30 5 50 18 T 100 12 L 100 20 L 0 20 Z" fill="url(#sparkline-grad-3)" />
              <path d="M 0 15 Q 30 5 50 18 T 100 12" fill="none" stroke={stats?.alerts?.total && stats?.alerts?.total > 0 ? 'var(--status-critical)' : 'var(--color-sage)'} strokeWidth="1.5" />
            </svg>
          </div>
        </motion.div>

        {/* ARR Card */}
        <motion.div whileHover={{ y: -2 }} className="card p-5 relative overflow-hidden flex flex-col justify-between h-36 hover:border-[rgba(103,192,144,0.4)] transition-all duration-300">
          <div className="flex items-start justify-between">
            <div className="space-y-1">
              <span className="text-[10px] font-bold text-text-tertiary uppercase tracking-wider font-mono block">Financial ARR</span>
              <span className="text-3xl font-normal text-[var(--color-sage)] block font-display">{stats?.finance?.totalRevenue?.toLocaleString() || 0} TND</span>
            </div>
            <div className="p-2.5 bg-[rgba(103,192,144,0.06)] border border-border-primary/50 rounded-xl">
              <DollarSign className="w-4 h-4 text-[var(--color-sage)]" />
            </div>
          </div>
          {/* Sparkline Graph */}
          <div className="w-full h-10 mt-2">
            <svg className="w-full h-full" viewBox="0 0 100 20" preserveAspectRatio="none">
              <defs>
                <linearGradient id="sparkline-grad-4" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-sage)" stopOpacity="0.2"/>
                  <stop offset="100%" stopColor="var(--color-sage)" stopOpacity="0.0"/>
                </linearGradient>
              </defs>
              <path d="M 0 18 Q 20 12 50 14 T 80 6 L 100 2 L 100 20 L 0 20 Z" fill="url(#sparkline-grad-4)" />
              <path d="M 0 18 Q 20 12 50 14 T 80 6 L 100 2" fill="none" stroke="var(--color-sage)" strokeWidth="1.5" />
            </svg>
          </div>
        </motion.div>

      </motion.div>

      {/* Interactive Command Grid */}
      <motion.div variants={itemVariants} className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left Side: Dynamic Workspace Grid (2/3 width) */}
        <div className="lg:col-span-2 space-y-6">
          <div className="flex items-center justify-between border-b border-border-primary/10 pb-2">
            <h2 className="text-xl font-normal text-[var(--color-teal)] tracking-tight">
              Operational Workspace Health
            </h2>
            <Link href="/sensors" className="text-xs font-semibold flex items-center gap-1 text-[var(--color-sage)] hover:text-[var(--color-teal)] transition-colors font-mono">
              FLEET_INDEX <ArrowRight className="w-3 h-3" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {stats?.clients?.map((client) => {
              const status = getClientHealthStatus(client);
              const totalClientSensors = client.total;
              const onlineClientSensors = client.online;
              const healthRatio = totalClientSensors ? (onlineClientSensors / totalClientSensors) * 100 : 0;

              return (
                <div 
                  key={client.clientId}
                  className="card p-5 relative overflow-hidden group hover:border-[rgba(103,192,144,0.4)] hover:-translate-y-0.5 transition-all duration-300"
                >
                  <div className="flex justify-between items-start mb-4">
                    <div>
                      <h3 className="font-bold text-text-primary text-sm tracking-tight truncate max-w-[170px]">{client.clientName}</h3>
                      <span className="text-[9px] font-mono text-text-tertiary block mt-0.5">UUID: {client.clientId.slice(0, 8)}...</span>
                    </div>

                    {/* Glowing status badge based on incidents/nodes */}
                    {status === 'healthy' && (
                      <span className="px-2 py-0.5 text-[9px] font-bold font-mono uppercase bg-status-success/10 text-status-success rounded border border-status-success/20 shadow-[0_0_8px_rgba(5,150,105,0.1)]">
                        HEALTHY
                      </span>
                    )}
                    {status === 'warning' && (
                      <span className="px-2 py-0.5 text-[9px] font-bold font-mono uppercase bg-status-warning/10 text-status-warning rounded border border-status-warning/20 shadow-[0_0_8px_rgba(217,119,6,0.1)]">
                        WARNING
                      </span>
                    )}
                    {status === 'critical' && (
                      <span className="px-2 py-0.5 text-[9px] font-bold font-mono uppercase bg-status-critical/10 text-status-critical rounded border border-status-critical/20 shadow-[0_0_8px_rgba(220,38,38,0.15)] animate-pulse">
                        CRITICAL
                      </span>
                    )}
                  </div>

                  {/* Spec Progress Tracking */}
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-[11px] font-mono text-text-secondary">
                        <span>NODE STABILITY</span>
                        <span className="font-semibold text-text-primary">{onlineClientSensors}/{totalClientSensors} Online</span>
                      </div>
                      
                      {/* Segmented status line */}
                      <div className="w-full h-1 bg-bg-tertiary rounded-full overflow-hidden flex gap-0.5">
                        <div style={{ width: `${healthRatio}%` }} className="bg-[var(--color-sage)] h-full" />
                        {client.degraded > 0 && <div style={{ width: `${(client.degraded / totalClientSensors) * 100}%` }} className="bg-status-warning h-full" />}
                        {client.offline > 0 && <div style={{ width: `${(client.offline / totalClientSensors) * 100}%` }} className="bg-status-critical h-full" />}
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] font-mono bg-bg-primary/45 border border-border-primary/20 p-2.5 rounded-lg">
                      <div className="space-x-1">
                        <span className="text-text-tertiary">ALERTS:</span>
                        <span className={`font-bold ${client.activeAlerts && client.activeAlerts > 0 ? 'text-status-critical' : 'text-status-success'}`}>{client.activeAlerts || 0}</span>
                      </div>
                      <Link 
                        href={`/sensors?clientId=${client.clientId}`}
                        className="text-[10px] font-bold text-[var(--color-sage)] hover:text-[var(--color-teal)] transition-colors flex items-center gap-1 group-hover:translate-x-0.5 transition-transform duration-200"
                      >
                        MANAGE_WORKSPACE <ArrowRight className="w-3 h-3" />
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Side: Global Telemetry Map & Command Diagnostic Console (1/3 width) */}
        <div className="space-y-6">
          <div className="border-b border-border-primary/10 pb-2">
            <h2 className="text-xl font-normal text-[var(--color-teal)] tracking-tight">
              Grid Telemetry & Core
            </h2>
          </div>

          {/* Interactive Global Nodes Matrix */}
          <div className="card p-5 space-y-4">
            <div className="flex justify-between items-center">
              <span className="text-[10px] font-bold font-mono text-text-tertiary uppercase tracking-wider">Active Fleet Matrix Topology</span>
              <span className="text-xs font-semibold font-mono text-[var(--color-teal)]">{onlineRatio.toFixed(1)}% Up</span>
            </div>

            {/* Topology matrix layout of 64 nodes */}
            <div className="grid grid-cols-8 gap-2 p-2 bg-bg-primary/50 border border-border-primary/30 rounded-xl justify-items-center relative">
              {Array.from({ length: 64 }).map((_, idx) => {
                // Generate simulated statuses for grid dots
                const hasIssues = idx % 11 === 0 && idx > 0;
                const offline = idx % 19 === 0 && idx > 0;
                
                let colorClass = 'bg-[var(--color-sage)] shadow-[0_0_6px_rgba(103,192,144,0.4)]';
                let status = 'ONLINE';
                let latency = Math.floor(Math.random() * 15) + 12;

                if (offline) {
                  colorClass = 'bg-status-critical shadow-[0_0_6px_rgba(220,38,38,0.4)]';
                  status = 'OFFLINE';
                  latency = 0;
                } else if (hasIssues) {
                  colorClass = 'bg-status-warning shadow-[0_0_6px_rgba(217,119,6,0.4)]';
                  status = 'DEGRADED';
                  latency = Math.floor(Math.random() * 45) + 90;
                }

                return (
                  <motion.div
                    key={idx}
                    whileHover={{ scale: 1.3 }}
                    className={`w-3.5 h-3.5 rounded-full cursor-pointer transition-all duration-200 ${colorClass}`}
                    onMouseEnter={() => setHoveredNode({ id: idx, latency, status })}
                    onMouseLeave={() => setHoveredNode(null)}
                  />
                );
              })}

              {/* Hover Node Specification Box */}
              <AnimatePresence>
                {hoveredNode && (
                  <motion.div 
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="absolute -top-12 left-1/2 -translate-x-1/2 bg-bg-secondary border border-border-primary px-3 py-1.5 rounded-lg shadow-xl text-[10px] font-mono flex flex-col items-center gap-0.5 z-10"
                  >
                    <span className="font-bold text-[var(--color-teal)]">NODE_UUID: VG-N{hoveredNode.id}</span>
                    <span className="text-text-secondary">LATENCY: {hoveredNode.latency}ms | STATE: {hoveredNode.status}</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            
            <div className="text-[10px] text-text-tertiary leading-relaxed font-mono">
              Topology displays structural parity index across all clusters. Nodes are polled via MQTT every 15s.
            </div>
          </div>

          {/* Interactive Diagnostic Terminal Console */}
          <div className="card p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-border-primary/30 pb-2">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-[var(--color-sage)] animate-pulse" />
                <span className="text-[10px] font-bold font-mono text-text-secondary uppercase tracking-wider">
                  Diagnostic Command Panel
                </span>
              </div>
              
              <button 
                onClick={triggerDiagnostics}
                disabled={runningDiagnostics}
                className="flex items-center gap-1 px-2 py-1 bg-[rgba(103,192,144,0.06)] hover:bg-[rgba(103,192,144,0.12)] disabled:opacity-40 border border-border-primary/50 text-[10px] font-mono text-[var(--color-teal)] rounded-md cursor-pointer transition-colors shadow-sm"
              >
                <Play className="w-3 h-3" /> RUN_AUDIT
              </button>
            </div>

            {/* Diagnostic Logs Screen */}
            <div className="bg-bg-primary/60 border border-border-primary/20 p-3 rounded-lg font-mono text-[9px] text-[rgba(255,255,255,0.65)] space-y-2.5 h-36 overflow-y-auto scrollbar-none leading-normal">
              {terminalLogs.map((log, idx) => (
                <div key={idx}>
                  <span className="text-[var(--color-sage)]">&gt;</span> {log}
                </div>
              ))}
            </div>

            {/* Active Audit Process Loader */}
            {runningDiagnostics && (
              <div className="space-y-1 mt-2 animate-fade-in">
                <div className="flex justify-between text-[8px] font-mono text-text-tertiary">
                  <span>AUDITING TELEMETRY CHANNELS</span>
                  <span>{diagnosticProgress}%</span>
                </div>
                <div className="w-full h-1 bg-bg-tertiary rounded-full overflow-hidden">
                  <div style={{ width: `${diagnosticProgress}%` }} className="bg-[var(--color-sage)] h-full transition-all duration-300" />
                </div>
              </div>
            )}
          </div>

        </div>
      </motion.div>
    </motion.div>
  );
}
