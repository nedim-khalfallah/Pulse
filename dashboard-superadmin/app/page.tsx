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
        <h1 className="text-3xl font-bold text-text-primary">Organization Overview</h1>
        <p className="text-text-secondary mt-2">Global health monitoring across all clients</p>
      </div>

      {/* Global Stats Grid - now 5 columns or wrap nicely */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6">
        {/* Total Clients */}
        <div className="card p-6 flex items-center justify-between">
          <div>
            <p className="text-text-secondary text-sm font-medium">Organizations</p>
            <p className="text-3xl font-bold text-text-primary mt-1">{stats?.clients?.length || 0}</p>
          </div>
          <div className="p-3 bg-bg-elevated rounded-lg border border-border-medium">
            <Users className="w-6 h-6 text-text-primary" />
          </div>
        </div>

        {/* Global Sensors */}
        <div className="card p-6 flex items-center justify-between">
          <div>
            <p className="text-text-secondary text-sm font-medium">Total Sensors</p>
            <p className="text-3xl font-bold text-text-primary mt-1">{stats?.sensors.total || 0}</p>
            <p className="text-xs text-status-success mt-1">{stats?.sensors.online} Online</p>
          </div>
          <div className="p-3 bg-bg-elevated rounded-lg border border-border-medium">
            <Radio className="w-6 h-6 text-text-primary" />
          </div>
        </div>

        {/* Global Alerts */}
        <div className="card p-6 flex items-center justify-between">
          <div>
            <p className="text-text-secondary text-sm font-medium">Active Alerts</p>
            <p className="text-3xl font-bold text-text-primary mt-1">{stats?.alerts.total || 0}</p>
            <p className="text-xs text-status-critical mt-1">{stats?.alerts.critical} Critical</p>
          </div>
          <div className="p-3 bg-bg-elevated rounded-lg border border-border-medium">
            <AlertTriangle className="w-6 h-6 text-text-primary" />
          </div>
        </div>

        {/* Financial Health */}
        <div className="card p-6 flex items-center justify-between">
          <div>
            <p className="text-text-secondary text-sm font-medium">Total ARR</p>
            <p className="text-3xl font-bold text-text-primary mt-1">{stats?.finance?.totalRevenue.toLocaleString()}</p>
            <p className="text-xs text-text-tertiary mt-1">{stats?.finance?.currency}</p>
          </div>
          <div className="p-3 bg-bg-elevated rounded-lg border border-border-medium">
            <DollarSign className="w-6 h-6 text-status-success" />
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
          <h2 className="text-xl font-bold text-text-primary">Client Health Overview</h2>
          <Link href="/sensors" className="text-sm text-text-secondary hover:text-text-primary flex items-center">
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
                      <div style={{ width: `${(client.online / client.total) * 100}%` }} className="bg-status-success h-full" />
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

                  <Link href={`/sensors?clientId=${client.clientId}`} className="btn btn-secondary w-full justify-center mt-2 group-hover:border-text-primary">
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
