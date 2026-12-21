import { useState, useRef, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useSocket } from '../../context/SocketContext';
import {
  LayoutDashboard, Truck, Settings, Building2, LogOut, MapPin,
  Activity, Route, FileText, Menu, X, Sun, Moon,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

const navItems = [
  { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/plans', label: 'Trip Plans', icon: Truck },
  { path: '/settings', label: 'Settings', icon: Settings },
  { path: '/clients', label: 'Clients', icon: Building2 },
  { path: '/locations', label: 'Locations', icon: MapPin },
  { path: '/billing-lanes', label: 'Billing Lanes', icon: Activity },
  { path: '/routes', label: 'Routes', icon: Route },
  { path: '/audit', label: 'Audit Log', icon: FileText },
];

export function Navbar({ mobileOpen = false, onClose }) {
  const { user, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const { connected } = useSocket();
  const location = useLocation();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const sidebarContent = (
    <nav className="w-64 h-full bg-dark-surface border-r border-dark-border flex flex-col">
      <div className="flex items-center justify-between px-5 py-4 border-b border-dark-border flex-shrink-0">
        <Link to="/dashboard" onClick={onClose} className="flex items-center gap-3">
          <div className="w-8 h-8 bg-dark-accent rounded-lg flex items-center justify-center shadow-lg shadow-dark-accent/20">
            <Truck className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="font-display font-bold text-lg text-dark-text tracking-tight leading-tight">LPG Planner</h1>
            <p className="text-[11px] text-dark-muted">Net Contribution</p>
          </div>
        </Link>
        {onClose && (
          <button
            onClick={onClose}
            className="lg:hidden p-1.5 rounded hover:bg-dark-elevated text-dark-muted"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = location.pathname === item.path || location.pathname.startsWith(`${item.path}/`);
          return (
            <Link
              key={item.path}
              to={item.path}
              onClick={onClose}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-dark-accent/10 text-dark-accent border border-dark-accent/30'
                  : 'text-dark-muted hover:bg-dark-elevated hover:text-dark-text border border-transparent'
              }`}
            >
              <Icon className="w-4 h-4 flex-shrink-0" />
              {item.label}
            </Link>
          );
        })}
      </div>

      <div className="p-4 border-t border-dark-border flex-shrink-0 space-y-2">
        <div className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-dark-elevated/40 border border-dark-border/50">
          <div className={`w-2 h-2 rounded-full ${connected ? 'bg-dark-success' : 'bg-dark-danger'}`} />
          <span className="text-xs font-medium text-dark-text">{connected ? 'Live Sync' : 'Offline'}</span>
        </div>
        <div className="flex items-center justify-between px-2 py-1">
          <button
            type="button"
            onClick={toggle}
            className="flex items-center gap-2 text-xs text-dark-muted hover:text-dark-text transition-colors px-2 py-1.5 rounded hover:bg-dark-elevated"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            {theme === 'dark' ? 'Light mode' : 'Dark mode'}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="text-xs text-dark-danger hover:bg-dark-danger/10 px-2 py-1.5 rounded flex items-center gap-1.5"
            title="Logout"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="flex items-center gap-2.5 px-3 pt-1">
          <div className="w-7 h-7 rounded-full bg-dark-accent flex items-center justify-center text-[11px] font-bold text-white flex-shrink-0">
            {user?.username?.charAt(0).toUpperCase() || 'U'}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-dark-text truncate">{user?.username || 'User'}</p>
            <p className="text-[11px] text-dark-muted truncate">{user?.role || 'member'}</p>
          </div>
        </div>
      </div>
    </nav>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden lg:block fixed top-0 left-0 z-40 w-64 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.2 }}
              className="relative z-10 h-full"
            >
              {sidebarContent}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

export function TopBar({ onMenuClick }) {
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = async () => {
    setMenuOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="sticky top-0 z-30 bg-dark-bg/80 backdrop-blur-md border-b border-dark-border flex items-center justify-between px-5 py-3">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onMenuClick}
          className="-ml-1 mr-1 p-1.5 rounded hover:bg-dark-elevated text-dark-muted lg:hidden"
          aria-label="Toggle navigation"
        >
          <Menu className="w-5 h-5" />
        </button>
        <Link to="/dashboard" className="lg:hidden flex items-center gap-2">
          <span className="font-display font-bold text-lg text-dark-text">LPG Planner</span>
        </Link>
      </div>

      <div className="relative" ref={menuRef}>
        <button
          type="button"
          onClick={() => setMenuOpen((p) => !p)}
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-dark-elevated text-dark-text transition-colors"
          aria-label="User menu"
        >
          <span className="hidden sm:inline text-sm font-medium">{user?.username || 'User'}</span>
          <div className="w-7 h-7 rounded-full bg-dark-accent flex items-center justify-center text-[11px] font-bold text-white">
            {user?.username?.charAt(0).toUpperCase() || 'U'}
          </div>
        </button>

        <AnimatePresence>
          {menuOpen && (
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.96 }}
              transition={{ duration: 0.15 }}
              className="absolute right-0 top-full mt-2 w-48 bg-dark-surface border border-dark-border rounded-lg shadow-xl p-1.5 z-50"
            >
              <div className="px-3 py-2 border-b border-dark-border mb-1">
                <p className="text-xs font-medium text-dark-text truncate">{user?.username}</p>
                <p className="text-[11px] text-dark-muted truncate">{user?.email}</p>
              </div>
              <button
                type="button"
                onClick={() => { setMenuOpen(false); navigate('/settings'); }}
                className="w-full text-left px-3 py-2 text-sm rounded hover:bg-dark-elevated text-dark-text flex items-center gap-2"
              >
                <Settings className="w-4 h-4" /> Settings
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full text-left px-3 py-2 text-sm rounded hover:bg-dark-danger/10 text-dark-danger flex items-center gap-2"
              >
                <LogOut className="w-4 h-4" /> Logout
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </header>
  );
}
