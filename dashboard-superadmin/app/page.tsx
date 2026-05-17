'use client';

import { useEffect, useState } from 'react';
import { Users, Radio, AlertTriangle, Activity, ShieldCheck, ShieldAlert, ArrowRight, DollarSign, Wallet } from 'lucide-react';
import { sensorsService, usersService, alertsService, financeService } from '@/lib/api-services';
import Link from 'next/link';

interface ClientStats {
  clientId: string;
  clientName: string;
  total: number;
  online: number;
  offline: number;
  degraded: number;
  activeAlerts?: number; // Fetched separately or merged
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

  useEffect(() => {
    fetchStats();
  }, []);

  const fetchStats = async () => {
    try {
      const [sensorsData, usersData, alertsStats, financeData] = await Promise.all([
        sensorsService.getOverviewStats(),
        usersService.getAll(),
        alertsService.getStats(),
        financeService.getStats(),
      ]);

      // Merge alerts count into client stats
      const clientStats = sensorsData.byClient?.map((client: ClientStats) => {
        const clientAlerts = alertsStats.byClient.find((a: any) => a.clientId === client.clientId);
        return {
          ...client,
          activeAlerts: clientAlerts ? +clientAlerts.count : 0,
        };
      }) || [];

      setStats({
        users: {
          total: usersData.length,
          active: usersData.filter((u: any) => u.isActive).length,
        },
        sensors: sensorsData,
        alerts: {
          total: alertsStats.bySeverity.reduce((acc: number, curr: any) => acc + +curr.count, 0),
          critical: alertsStats.bySeverity.find((s: any) => s.severity === 'critical')?.count || 0,
        },
        clients: clientStats,
        finance: financeData,
      });
    } catch (error) {
      console.error('Failed to fetch stats:', error);
    } finally {
      setLoading(false);
    }
  };

  const getClientHealthStatus = (client: ClientStats) => {
    if (client.activeAlerts && client.activeAlerts > 0) return 'critical';
    if (client.offline > 0 || client.degraded > 0) return 'warning';
    return 'healthy';
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-lg text-text-secondary animate-pulse">Loading organization overview...</div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '40px', fontWeight: 400, color: '#AAFFC7', marginBottom: '4px', lineHeight: 1.15 }}>Organization Overview</h1>
        <p style={{ fontFamily: 'var(--font-sans)', fontSize: '14px', color: 'var(--text-tertiary)', marginTop: '4px' }}>Global health monitoring across all clients</p>
      </div>

      {/* Global Stats Grid - now 5 columns or wrap nicely */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6">
        {/* Total Clients */}
        <div className="card p-6 flex items-center justify-between">
          <div>
            <p style={{ fontFamily: 'var(--font-data)', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-muted)' }}>Organizations</p>
            <p style={{ fontFamily: 'var(--font-display)', fontSize: '40px', fontWeight: 400, color: 'var(--text-primary)', lineHeight: 1, marginTop: '4px' }}>{stats?.clients?.length || 0}</p>
          </div>
          <div className="p-3 rounded-lg" style={{ background: 'rgba(103,192,144,0.1)', border: '1px solid var(--border-primary)' }}>
            <Users className="w-6 h-6" style={{ color: '#67C090' }} />
          </div>
        </div>

        {/* Global Sensors */}
        <div className="card p-6 flex items-center justify-between">
          <div>
            <p style={{ fontFamily: 'var(--font-data)', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-muted)' }}>Total Sensors</p>
            <p style={{ fontFamily: 'var(--font-display)', fontSize: '40px', fontWeight: 400, color: 'var(--text-primary)', lineHeight: 1, marginTop: '4px' }}>{stats?.sensors.total || 0}</p>
            <p className="text-xs mt-1" style={{ color: '#10b981' }}>{stats?.sensors.online} Online</p>
          </div>
          <div className="p-3 rounded-lg" style={{ background: 'rgba(103,192,144,0.1)', border: '1px solid var(--border-primary)' }}>
            <Radio className="w-6 h-6" style={{ color: '#67C090' }} />
          </div>
        </div>

        {/* Global Alerts */}
        <div className="card p-6 flex items-center justify-between">
          <div>
            <p style={{ fontFamily: 'var(--font-data)', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-muted)' }}>Active Alerts</p>
            <p style={{ fontFamily: 'var(--font-display)', fontSize: '40px', fontWeight: 400, color: 'var(--text-primary)', lineHeight: 1, marginTop: '4px' }}>{stats?.alerts.total || 0}</p>
            <p className="text-xs mt-1" style={{ color: '#ef4444' }}>{stats?.alerts.critical} Critical</p>
          </div>
          <div className="p-3 rounded-lg" style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)' }}>
            <AlertTriangle className="w-6 h-6" style={{ color: '#ef4444' }} />
          </div>
        </div>

        {/* Financial Health */}
        <div className="card p-6 flex items-center justify-between">
          <div>
            <p style={{ fontFamily: 'var(--font-data)', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-muted)' }}>Total ARR</p>
            <p style={{ fontFamily: 'var(--font-display)', fontSize: '40px', fontWeight: 400, color: '#67C090', lineHeight: 1, marginTop: '4px' }}>{stats?.finance?.totalRevenue.toLocaleString()}</p>
            <p className="text-xs text-text-tertiary mt-1">{stats?.finance?.currency}</p>
          </div>
          <div className="p-3 rounded-lg" style={{ background: 'rgba(103,192,144,0.1)', border: '1px solid var(--border-primary)' }}>
            <DollarSign className="w-6 h-6" style={{ color: '#67C090' }} />
          </div>
        </div>

        {/* System Health */}
        <div className="card p-6 flex items-center justify-between">
          <div>
            <p className="text-text-secondary text-sm font-medium">Platform Status</p>
            <p className="text-xl font-bold text-status-success mt-1">Operational</p>
          </div>
          <div className="p-3 bg-bg-elevated rounded-lg border border-border-medium">
            <Activity className="w-6 h-6 text-text-primary" />
          </div>
        </div>
      </div>

      {/* Client Health Grid */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '28px', fontWeight: 400, color: '#AAFFC7' }}>Client Health Overview</h2>
          <Link href="/sensors" className="text-sm flex items-center" style={{ color: 'var(--color-sage)', fontFamily: 'var(--font-sans)' }}>
            View All Sensors <ArrowRight className="w-4 h-4 ml-1" />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {stats?.clients.map((client) => {
            const status = getClientHealthStatus(client);
            return (
              <div key={client.clientId} className="card p-6 hover:border-text-secondary transition-all group">
                <div className="flex items-start justify-between mb-6">
                  <div>
                    <h3 className="text-lg font-bold text-text-primary">{client.clientName}</h3>
                    <p className="text-sm text-text-tertiary">ID: {client.clientId}</p>
                  </div>
                  {status === 'healthy' && <div className="p-2 bg-status-success/10 rounded-full"><ShieldCheck className="w-5 h-5 text-status-success" /></div>}
                  {status === 'warning' && <div className="p-2 bg-status-warning/10 rounded-full"><AlertTriangle className="w-5 h-5 text-status-warning" /></div>}
                  {status === 'critical' && <div className="p-2 bg-status-critical/10 rounded-full"><ShieldAlert className="w-5 h-5 text-status-critical" /></div>}
                </div>

                <div className="space-y-4">
                  {/* Sensor Health Bar */}
                  <div>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="text-text-secondary">Sensor Health</span>
                      <span className="font-medium text-text-primary">{client.online}/{client.total} Online</span>
                    </div>
                    <div className="w-full h-2 bg-bg-tertiary rounded-full overflow-hidden flex">
                      {/* Sensor bar: Online=Sage, Offline=red, Degraded=amber */}
                      <div style={{ width: `${(client.online / client.total) * 100}%` }} className="h-full" style={{ background: '#67C090' }} />
                      <div style={{ width: `${(client.offline / client.total) * 100}%` }} className="bg-status-critical h-full" />
                      <div style={{ width: `${(client.degraded / client.total) * 100}%` }} className="bg-status-warning h-full" />
                    </div>
                  </div>

                  {/* Alert Count */}
                  <div className="flex items-center justify-between p-3 bg-bg-tertiary rounded-lg">
                    <span className="text-sm text-text-secondary">Active Threats</span>
                    <span className={`font-bold ${client.activeAlerts && client.activeAlerts > 0 ? 'text-status-critical' : 'text-status-success'}`}>
                      {client.activeAlerts || 0} Alerts
                    </span>
                  </div>

                  <Link href={`/sensors?clientId=${client.clientId}`} className="btn btn-secondary w-full justify-center mt-2">
                    Manage Client
                  </Link>
                </div>
              </div>
            );
          })}
          {stats?.clients.length === 0 && (
            <div className="col-span-full p-8 text-center text-text-secondary bg-bg-elevated rounded-lg border border-border-subtle border-dashed">
              No clients found. Add a client to see health stats.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
