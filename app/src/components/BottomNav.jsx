import { NavLink } from 'react-router-dom';
import { Home, Library, BarChart3, Settings } from 'lucide-react';

const TABS = [
  { to: '/', end: true, Icon: Home, label: 'Home' },
  { to: '/shelves', end: false, Icon: Library, label: 'Shelves' },
  { to: '/stats', end: false, Icon: BarChart3, label: 'Stats' },
  { to: '/settings', end: false, Icon: Settings, label: 'Settings' },
];

export default function BottomNav() {
  return (
    <nav className="bottom-nav">
      <div className="bottom-nav-inner">
        {TABS.map(({ to, end, Icon, label }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `bottom-nav-item${isActive ? ' active' : ''}`}>
            <Icon size={20} strokeWidth={2} />
            <span>{label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
