import React from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { DropMenu } from '../ui/menu';
import { setTheme, useTheme } from '../../utils/theme';

const OPTIONS = [['day', 'Day', Sun], ['night', 'Night', Moon], ['system', 'System default', Monitor]];

// Header button: shows the theme in use, and opens the three choices.
export const ThemeMenu = () => {
  const { choice, night } = useTheme();
  const Icon = night ? Moon : Sun;
  return (
    <DropMenu label="Theme" width="w-48"
      trigger={<button type="button" className="btn-icon" title="Theme" aria-label={`Theme: ${OPTIONS.find(([id]) => id === choice)[1]}`}><Icon className="w-[19px] h-[19px]" aria-hidden="true" /></button>}
      items={OPTIONS.map(([id, label, icon]) => ({ label, icon, checked: choice === id, onClick: () => setTheme(id) }))} />
  );
};

export default ThemeMenu;
