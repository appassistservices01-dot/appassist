import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Link as LinkIcon,
  Receipt,
  Palette,
  CreditCard,
  Webhook,
  BarChart3,
  ShieldAlert,
  TestTube2,
  BookOpen,
  LogOut,
  Menu,
  X,
  Settings,
  Bell,
  Zap,
  Sliders,
  MessageSquare,
  Bot,
  ChevronDown,
  ChevronRight,
  PlugZap,
  Cpu,
  ShieldCheck,
  Layout,
} from 'lucide-react';
import { AdminUser } from '../types/index.js';

interface AdminLayoutProps {
  user: AdminUser;
  activeTab: string;
  onSelectTab: (tab: string) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  perm?: string;
  adminOnly?: boolean;
}

interface NavSection {
  id: string;
  title: string;
  items: NavItem[];
}

const NAV_SECTIONS: NavSection[] = [
  {
    id: 'overview',
    title: 'Overview',
    items: [
      { id: 'dashboard', label: 'Dashboard Overview', icon: LayoutDashboard },
      { id: 'reports', label: 'Reports & Targets', icon: BarChart3, perm: 'analytics:view' },
    ],
  },
  {
    id: 'collections',
    title: 'Collections',
    items: [
      { id: 'payment-links', label: 'Payment Links & OTS', icon: LinkIcon, perm: 'links:view' },
      { id: 'customers', label: 'Customers & Risk', icon: Users, perm: 'customers:view' },
      { id: 'transactions', label: 'Transactions Ledger', icon: Receipt, perm: 'links:view' },
    ],
  },
  {
    id: 'manual-gateway-pro',
    title: 'Manual Gateway Pro',
    items: [
      { id: 'manual-gateway', label: 'Gateway Control Hub', icon: Cpu, perm: 'gateways:manage' },
      { id: 'manual-verification', label: 'UTR Proof Queue', icon: ShieldCheck, perm: 'links:view' },
      { id: 'manual-studio', label: 'Checkout Page Studio', icon: Layout, perm: 'gateways:manage' },
    ],
  },
  {
    id: 'channels',
    title: 'WhatsApp & Bots',
    items: [
      { id: 'whatsapp-crm', label: 'WhatsApp Web CRM', icon: MessageSquare, perm: 'links:view' },
      { id: 'telegram-bot', label: 'Telegram Admin Bot', icon: Bot, adminOnly: true },
      { id: 'alerts-hub', label: 'Alerts & Templates', icon: Bell, perm: 'links:view' },
    ],
  },
  {
    id: 'platform',
    title: 'Platform Setup',
    items: [
      { id: 'gateway-accounts', label: 'Gateways & UPI Pool', icon: CreditCard, perm: 'gateways:manage' },
      { id: 'brands', label: 'Brands & Checkout UI', icon: Palette, perm: 'templates:manage' },
      { id: 'feature-control', label: 'Feature Control (ON/OFF)', icon: Sliders, adminOnly: true },
      { id: 'crm-integrations', label: 'CRM & API Connect', icon: PlugZap, adminOnly: true },
      { id: 'settings', label: 'Settings & Backups', icon: Settings, adminOnly: true },
      { id: 'bank-utr-sync', label: 'Bank UTR Sync', icon: Zap, adminOnly: true },
      { id: 'webhooks', label: 'Webhooks', icon: Webhook, perm: 'gateways:manage' },
      { id: 'audit-logs', label: 'Audit Logs', icon: ShieldAlert, perm: 'audit_logs:view' },
      { id: 'tests', label: 'Automated Tests', icon: TestTube2, adminOnly: true },
      { id: 'docs', label: 'Guides', icon: BookOpen },
    ],
  },
];

export const AdminLayout: React.FC<AdminLayoutProps> = ({
  user,
  activeTab,
  onSelectTab,
  onLogout,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    overview: true,
    collections: true,
    'manual-gateway-pro': true,
    channels: true,
    platform: true,
  });

  const isFullAdmin = user?.role === 'super_admin' || user?.role === 'admin';
  const perms = new Set(user?.permissions || []);

  const visibleSections = NAV_SECTIONS.map((sec) => ({
    ...sec,
    items: sec.items.filter((item) => {
      if (isFullAdmin) return true;
      if (item.adminOnly && !isFullAdmin) return false;
      if (item.perm && !perms.has(item.perm) && !perms.has(item.id)) return false;
      return true;
    }),
  })).filter((sec) => sec.items.length > 0);

  const activeSection =
    visibleSections.find((sec) => sec.items.some((i) => i.id === activeTab)) ||
    visibleSections[0];
  const activeItem =
    activeSection?.items.find((i) => i.id === activeTab) || activeSection?.items[0];

  useEffect(() => {
    if (activeSection) {
      setOpenSections((prev) =>
        prev[activeSection.id] ? prev : { ...prev, [activeSection.id]: true }
      );
    }
  }, [activeTab]);

  const toggleSection = (sectionId: string) => {
    setOpenSections((prev) => ({ ...prev, [sectionId]: !prev[sectionId] }));
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row text-slate-900 font-sans antialiased">
      {/* Mobile Header */}
      <div className="md:hidden bg-slate-950 text-white px-4 py-3 flex items-center justify-between sticky top-0 z-40 border-b border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-teal-500 flex items-center justify-center font-bold text-slate-950 text-xs tracking-tight">
            AS
          </div>
          <span className="font-semibold tracking-tight text-sm whitespace-nowrap">AppAssistServices</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="p-1.5 rounded-lg text-slate-300 hover:text-white cursor-pointer"
          aria-label="Toggle Menu"
        >
          {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      {/* Sidebar */}
      <aside
        className={`fixed md:sticky top-0 h-screen w-64 bg-slate-950 text-slate-300 flex flex-col z-30 transition-transform md:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        } border-r border-slate-800 shrink-0`}
      >
        {/* Brand Wordmark */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-teal-500 flex items-center justify-center font-bold text-slate-950 text-xs tracking-tight shrink-0">
            AS
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-sm text-white tracking-tight leading-tight truncate">
              AppAssistServices
            </div>
            <div className="text-[11px] text-slate-400 truncate mt-0.5">
              Collections Console
            </div>
          </div>
        </div>

        {/* Navigation Sections */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-4 custom-scrollbar">
          {visibleSections.map((section) => {
            const isOpen = openSections[section.id] !== false;
            const sectionHasActive = section.items.some((i) => i.id === activeTab);
            return (
              <div key={section.id} className="space-y-1">
                <button
                  type="button"
                  onClick={() => toggleSection(section.id)}
                  className={`w-full flex items-center justify-between px-2.5 py-1 text-[11px] font-semibold tracking-wide rounded-md transition cursor-pointer ${
                    sectionHasActive
                      ? 'text-teal-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span className="truncate">{section.title}</span>
                  {isOpen ? (
                    <ChevronDown size={13} className="shrink-0 opacity-75" />
                  ) : (
                    <ChevronRight size={13} className="shrink-0 opacity-75" />
                  )}
                </button>

                {isOpen && (
                  <div className="space-y-0.5 pl-1 border-l border-slate-800/80 ml-2">
                    {section.items.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            onSelectTab(item.id);
                            setMobileMenuOpen(false);
                          }}
                          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition whitespace-nowrap cursor-pointer ${
                            isActive
                              ? 'bg-teal-500/15 text-teal-300 border border-teal-500/30'
                              : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900 border border-transparent'
                          }`}
                        >
                          <Icon
                            size={15}
                            className={`shrink-0 ${isActive ? 'text-teal-400' : 'text-slate-400'}`}
                          />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* User Footer */}
        <div className="p-3 border-t border-slate-800">
          <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-slate-800 text-teal-300 border border-slate-700 flex items-center justify-center font-semibold text-xs uppercase shrink-0">
                {user.username.slice(0, 2)}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">
                  {user.name || user.username}
                </div>
                <div className="text-[11px] text-slate-400 capitalize truncate">
                  {user.role.replace(/_/g, ' ')}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              title="Sign Out"
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-950/30 transition cursor-pointer shrink-0"
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 flex flex-col min-h-screen">
        <header className="h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-6 sticky top-0 z-20">
          <div className="flex items-center gap-2 text-sm min-w-0">
            <span className="hidden sm:inline text-xs font-medium text-slate-400 whitespace-nowrap shrink-0">
              {activeSection?.title || 'Overview'}
            </span>
            <span className="hidden sm:inline text-slate-300 shrink-0">/</span>
            <h2 className="text-sm font-semibold text-slate-900 truncate whitespace-nowrap">
              {activeItem?.label || 'Dashboard Overview'}
            </h2>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs text-slate-500 font-medium whitespace-nowrap">
              {user.name || user.username}
            </span>
          </div>
        </header>

        <div className="flex-1 p-4 md:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</div>
      </main>
    </div>
  );
};
