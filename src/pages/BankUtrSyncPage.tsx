import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
import { FeatureControlPanel } from '../components/FeatureControlPanel';
import { RefreshCw } from 'lucide-react';

export const BankUtrSyncPage: React.FC = () => {
  const [settings, setSettings] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const loadSettings = async () => {
    setLoading(true);
    try {
      const res = await api.getSettings();
      if (res.success && res.settings) {
        setSettings(res.settings);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSettings();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Bank / UPI UTR Auto-Match Sync</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Automatically parse bank credit SMS or email alerts to match customer UTR numbers and approve valid proofs.
          </p>
        </div>
        <button
          type="button"
          onClick={loadSettings}
          disabled={loading}
          className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      <FeatureControlPanel
        section="bank_sync"
        initialFeatureFlags={settings?.featureFlags}
        initialAlertsConfig={settings?.alertsConfig}
        initialAutoApproveUtr={settings?.autoApproveBankUtrMatch ?? true}
        onSettingsUpdated={loadSettings}
      />
    </div>
  );
};
